/**
 * Màn Đăng nhập chung + thông báo đẩy cho học sinh (docs/ai-reviews/parent-app/PLAN-dang-nhap-chung.md).
 */
import { test, describe, after, before } from "node:test";
import assert from "node:assert/strict";
import { hash } from "bcryptjs";
import { decode } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { resetRateLimitsForTests } from "@/lib/parent-api/rate-limit";
import { webLogin, registerStudentDevice, removeStudentDevice } from "@/lib/student-app/auth";
import { consumeHandoff, createHandoff, HANDOFF_TTL_MS, readStudentKey, resetHandoffsForTests, sessionCookieName } from "@/lib/student-app/session";
import { attemptLink, notifyStudent } from "@/lib/student-app/notify";
import { configurePush, sweepStudentPush, STUDENT_PUSH_MAX_AGE_MS, type PushMessage } from "@/lib/parent-app/push";
import { registerDevice } from "@/lib/parent-app/devices";
import { notifyHomeworkGraded, notifyTestGraded } from "@/lib/parent-app/hooks";
import { sendDueSoonReminders } from "@/lib/parent-app/reminders";
import { createParent } from "@/lib/parent/account";
import { POST as webLoginPOST } from "@/app/api/m/v1/auth/web-login/route";
import { hashDeviceId } from "@/lib/parent-api/device";
import { POST as handoffPOST } from "@/app/api/m/v1/auth/web-handoff/route";
import { POST as devicePOST, DELETE as deviceDELETE } from "@/app/api/m/v1/student/devices/route";
import * as S from "@/shared/parent-api";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
const NOW = new Date("2026-12-09T13:00:00Z"); // 20:00 VN Thứ 4
const vn = (s: string) => new Date(`${s}+07:00`);
const meta = (now = NOW, ip = "9.9.9.9") => ({ ip, now, deviceHash: hashDeviceId(`test-student-app-${process.pid}`) });
let sent: PushMessage[][] = [];
const phones: string[] = [];

before(() => {
  configurePush({ transport: async (msgs) => (sent.push(msgs), msgs.map((m) => (m.to.includes("dead") ? { status: "error" as const, details: { error: "DeviceNotRegistered" } } : { status: "ok" as const }))), autoSweep: false });
});
after(async () => {
  configurePush({ transport: null, autoSweep: true });
  await prisma.parent.deleteMany({ where: { phone: { in: phones } } });
  await fx.cleanup();
  await disconnect();
});

async function student(password = "matkhau123", opts: { classId?: string } = {}) {
  const u = await fx.user({ classId: opts.classId ?? null });
  return prisma.user.update({ where: { id: u.id }, data: { password: await hash(password, 4), level: "ADVANCED" } });
}
const rejects = (p: Promise<unknown>, code: string, re?: RegExp) => assert.rejects(p, (e: unknown) => e instanceof ParentError && e.code === code && (!re || re.test(e.message)));
const token = (s: string) => `ExponentPushToken[${s}]`;
const req = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
  new Request(`http://localhost${path}`, { ...init, headers: { "content-type": "application/json", "x-device-id": `test-student-app-${process.pid}`, ...(init.headers ?? {}) } });

describe("đăng nhập tài khoản web từ app", () => {
  test("đúng mật khẩu → vé + khoá máy; email viết hoa chữ đầu vẫn nhận; sai → còn N lần, 5 lần → khoá; email sai dạng → VALIDATION", async () => {
    resetRateLimitsForTests();
    const u = await student();
    const r = await webLogin({ email: u.email!, password: "matkhau123" }, meta());
    assert.equal(r.account.role, "STUDENT");
    assert.equal(r.account.name, u.name);
    assert.equal(readStudentKey(r.studentKey)?.userId, u.id);
    assert.equal(consumeHandoff(r.handoff, NOW), u.id);
    const cap = u.email![0].toUpperCase() + u.email!.slice(1);
    assert.equal(consumeHandoff((await webLogin({ email: ` ${cap} `, password: "matkhau123" }, meta())).handoff, NOW), u.id);
    await rejects(webLogin({ email: u.email!, password: "sai" }, meta()), "AUTH_INVALID", /Còn 4 lần thử/);
    for (let i = 0; i < 3; i++) await rejects(webLogin({ email: u.email!, password: "sai" }, meta()), "AUTH_INVALID");
    await rejects(webLogin({ email: u.email!, password: "sai" }, meta()), "AUTH_INVALID", /sai 5 lần/);
    await rejects(webLogin({ email: u.email!, password: "matkhau123" }, meta()), "RATE_LIMITED", /15 phút/);
    await rejects(webLogin({ email: "khong-co@test.local", password: "x" }, meta(NOW, "8.8.8.8")), "AUTH_INVALID", /Email hoặc mật khẩu/);
    await rejects(webLogin({ email: "0912345678", password: "x" }, meta()), "VALIDATION");
    // Tài khoản không có mật khẩu (đăng nhập Google cũ) → sai như thường, không lỗi máy chủ
    const g = await fx.user();
    await rejects(webLogin({ email: g.email!, password: "x" }, meta(NOW, "7.7.7.7")), "AUTH_INVALID");
    resetRateLimitsForTests();
  });

  test("vé: dùng một lần, hết hạn sau 2 phút, sửa chữ ký → từ chối", () => {
    resetHandoffsForTests();
    const t = createHandoff("u1", NOW);
    assert.equal(consumeHandoff(t, new Date(NOW.getTime() + HANDOFF_TTL_MS - 1)), "u1");
    assert.equal(consumeHandoff(t, NOW), null, "dùng lại lần 2");
    assert.equal(consumeHandoff(createHandoff("u2", NOW), new Date(NOW.getTime() + HANDOFF_TTL_MS + 1)), null, "hết hạn");
    const [body, sig] = createHandoff("u3", NOW).split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), u: "admin" })).toString("base64url");
    assert.equal(consumeHandoff(`${forged}.${sig}`, NOW), null, "đổi người trong vé");
    assert.equal(consumeHandoff("rác", NOW), null);
    assert.equal(consumeHandoff(null, NOW), null);
  });

  test("route: web-login đúng hợp đồng; web-handoff đặt cookie phiên NextAuth đúng tên + đúng người, vé dùng lại → về /login", async () => {
    resetRateLimitsForTests();
    const u = await student();
    const res = await webLoginPOST(req("/api/m/v1/auth/web-login", { method: "POST", body: JSON.stringify({ email: u.email, password: "matkhau123" }) }));
    assert.equal(res.status, 200);
    const body = S.webLoginResponse.parse(await res.json());
    const form = (t: string, proto = "https") => new Request("http://localhost/api/m/v1/auth/web-handoff", { method: "POST", body: new URLSearchParams({ t }), headers: { "x-forwarded-proto": proto } });
    const h = await handoffPOST(form(body.handoff));
    assert.equal(h.status, 303);
    assert.equal(h.headers.get("location"), "/");
    const cookie = h.headers.get("set-cookie") ?? "";
    const name = sessionCookieName(true);
    assert.ok(cookie.startsWith(`${name}=`), cookie.slice(0, 40));
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.match(cookie, /Secure/);
    const jwt = await decode({ token: cookie.slice(name.length + 1).split(";")[0], secret: process.env.AUTH_SECRET!, salt: name });
    assert.equal(jwt?.sub, u.id);
    assert.equal(jwt?.role, "STUDENT");
    assert.equal(jwt?.isApproved, true);
    assert.ok((jwt?.exp as number) * 1000 - Date.now() > 29 * 86400_000, "phiên 30 ngày như web");
    const again = await handoffPOST(form(body.handoff));
    assert.equal(again.headers.get("location"), "/login");
    assert.equal(again.headers.get("set-cookie"), null);
    // http (máy local) → tên cookie không có tiền tố __Secure-
    const plain = await handoffPOST(form(S.webLoginResponse.parse(await (await webLoginPOST(req("/api/m/v1/auth/web-login", { method: "POST", body: JSON.stringify({ email: u.email, password: "matkhau123" }) }))).json()).handoff, "http"));
    assert.ok((plain.headers.get("set-cookie") ?? "").startsWith("authjs.session-token="));
    assert.doesNotMatch(plain.headers.get("set-cookie") ?? "", /Secure/);
    const bad = await webLoginPOST(req("/api/m/v1/auth/web-login", { method: "POST", body: JSON.stringify({ email: u.email, password: "sai" }) }));
    assert.equal(bad.status, 401);
    assert.equal((await bad.json()).error.code, "AUTH_INVALID");
    resetRateLimitsForTests();
  });
});

describe("máy nhận thông báo của học sinh", () => {
  test("đăng ký bằng khoá máy; đổi mật khẩu → khoá cũ hết hiệu lực; token đang là máy phụ huynh → chuyển sang học sinh và ngược lại; gỡ", async () => {
    resetRateLimitsForTests();
    const u = await student();
    const { studentKey } = await webLogin({ email: u.email!, password: "matkhau123" }, meta());
    const t = token(`stu-${u.id}`);
    const p = await prisma.$transaction((tx) => createParent(tx, { name: "Phụ huynh", phone: nextPhone(), password: "matkhau123" }));
    await registerDevice(p.id, t, "android", "1.0.0");
    let res = await devicePOST(req("/api/m/v1/student/devices", { method: "POST", body: JSON.stringify({ studentKey, expoToken: t, platform: "android", appVersion: "1.0.1" }) }));
    assert.equal(res.status, 200);
    assert.equal((await prisma.studentDevice.findUnique({ where: { expoToken: t } }))?.userId, u.id);
    assert.equal(await prisma.parentDevice.count({ where: { expoToken: t } }), 0, "máy không nhận cả hai loại");
    res = await devicePOST(req("/api/m/v1/student/devices", { method: "POST", body: JSON.stringify({ studentKey, expoToken: "abc", platform: "android" }) }));
    assert.equal(res.status, 400);
    await registerDevice(p.id, t, "android", "1.0.0");
    assert.equal(await prisma.studentDevice.count({ where: { expoToken: t } }), 0, "về phụ huynh → thôi nhận của học sinh");
    await registerStudentDevice({ studentKey, expoToken: t, platform: "android" });
    await prisma.user.update({ where: { id: u.id }, data: { password: await hash("matkhaumoi", 4) } });
    await rejects(registerStudentDevice({ studentKey, expoToken: token("khac"), platform: "ios" }), "SESSION_EXPIRED");
    await rejects(registerStudentDevice({ studentKey: "rác", expoToken: token("khac"), platform: "ios" }), "SESSION_EXPIRED");
    res = await deviceDELETE(req("/api/m/v1/student/devices", { method: "DELETE", body: JSON.stringify({ expoToken: t }) }));
    assert.equal(res.status, 200);
    assert.equal(await prisma.studentDevice.count({ where: { expoToken: t } }), 0);
    await removeStudentDevice(t); // gỡ lần nữa không lỗi
    resetRateLimitsForTests();
  });
});

let pn = 0;
function nextPhone() {
  const p = `07${String(Date.now() % 1_000_000).padStart(6, "0")}${String(++pn).padStart(2, "0")}`;
  phones.push(p);
  return p;
}

async function withDevice(u: { id: string }, name = u.id) {
  await prisma.studentDevice.create({ data: { userId: u.id, expoToken: token(name), platform: "android" } });
}
const notes = (userId: string) => prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });

describe("thông báo cho học sinh", () => {
  test("giờ yên lặng → 07:15; trùng dedupeKey → không tạo; quét đẩy đúng máy kèm url, đánh dấu đã gửi; máy hỏng bị xoá; quá 24 giờ → không đẩy", async () => {
    const u = await student();
    await withDevice(u, `ok-${u.id}`);
    await withDevice(u, `dead-${u.id}`);
    assert.equal(await notifyStudent(u.id, { title: "Đêm", message: "M", link: "/watch/x", dedupeKey: "k1", now: vn("2026-12-09T23:00:00") }), true);
    assert.equal(await notifyStudent(u.id, { title: "Đêm", message: "M", link: "/watch/x", dedupeKey: "k1", now: vn("2026-12-09T23:05:00") }), false);
    await notifyStudent(u.id, { title: "Ngay", message: "M2", link: "/tests/t", now: vn("2026-12-09T20:00:00") });
    const rows = await notes(u.id);
    assert.equal(rows.length, 2);
    const by = Object.fromEntries(rows.map((n) => [n.title, n]));
    assert.equal(by["Đêm"].pushAfter?.toISOString(), vn("2026-12-10T07:15:00").toISOString());
    assert.equal(by["Ngay"].pushAfter?.toISOString(), vn("2026-12-09T20:00:00").toISOString());
    sent = [];
    let r = await sweepStudentPush(vn("2026-12-09T20:01:00"), [u.id]);
    assert.equal(r.notifications, 1);
    assert.equal(r.pushed, 1);
    assert.equal(r.removedDevices, 1);
    const msgs = sent.flat();
    assert.deepEqual(msgs.map((m) => [m.title, m.data]), [["Ngay", { url: "/tests/t" }], ["Ngay", { url: "/tests/t" }]]);
    assert.equal(await prisma.studentDevice.count({ where: { userId: u.id } }), 1);
    sent = [];
    r = await sweepStudentPush(vn("2026-12-10T07:16:00"), [u.id]);
    assert.deepEqual(sent.flat().map((m) => m.title), ["Đêm"]);
    assert.ok((await notes(u.id)).every((n) => n.pushedAt));
    // Hàng đợi bỏ quên lâu: đánh dấu nhưng không đẩy tin cũ
    await notifyStudent(u.id, { title: "Cũ", message: "M", link: "/", now: vn("2026-12-10T08:00:00") });
    sent = [];
    r = await sweepStudentPush(new Date(vn("2026-12-10T08:00:00").getTime() + STUDENT_PUSH_MAX_AGE_MS + 60_000), [u.id]);
    assert.equal(r.notifications, 1);
    assert.equal(sent.flat().length, 0);
    assert.ok((await notes(u.id)).every((n) => n.pushedAt));
  });

  test("điểm móc: thầy chấm tự luận xong → báo học sinh kèm trang kết quả; đề trắc nghiệm (điểm ngay lúc nộp) → không; chấm BTVN → báo kèm nhận xét", async () => {
    const cls = await fx.cls();
    const u = await student("matkhau123", { classId: cls.id });
    const { lesson, test: tt } = await fx.homeworkTest({ classIds: [cls.id] });
    const mc = await fx.attempt(tt.id, u.id, 7, NOW);
    await notifyTestGraded(mc.id, NOW);
    assert.equal((await notes(u.id)).length, 0, "trắc nghiệm: em vừa thấy điểm lúc nộp");
    const section = await prisma.testSection.create({ data: { testId: tt.id, name: "Tự luận" } });
    const q = await prisma.question.create({ data: { sectionId: section.id, type: "ESSAY" } });
    const essay = await fx.attempt(tt.id, u.id, 8.5, NOW);
    const ans = await prisma.studentAnswer.create({ data: { attemptId: essay.id, questionId: q.id, isCorrect: null } });
    await notifyTestGraded(essay.id, NOW);
    assert.equal((await notes(u.id)).length, 0, "còn câu tự luận chưa chấm");
    await prisma.studentAnswer.update({ where: { id: ans.id }, data: { isCorrect: true } });
    await notifyTestGraded(essay.id, NOW);
    await notifyTestGraded(essay.id, NOW); // gọi lại cùng điểm → không trùng
    let rows = await notes(u.id);
    assert.equal(rows.length, 1);
    assert.match(rows[0].title, /Thầy đã chấm .*: 8,5 điểm/);
    assert.equal(rows[0].link, `/watch/${lesson.id}/results/${essay.id}`);
    assert.ok(rows[0].pushAfter);
    await notifyHomeworkGraded({ userId: u.id, lessonId: lesson.id, status: "UNSATISFACTORY", feedback: "  Thiếu bước 2  " }, NOW);
    rows = await notes(u.id);
    assert.equal(rows.length, 2);
    assert.match(rows[1].title, /Chưa đạt/);
    assert.equal(rows[1].message, "Thầy nhận xét: Thiếu bước 2");
    assert.equal(rows[1].link, `/watch/${lesson.id}`);
    assert.equal(attemptLink({ id: "a", test: { id: "t", lessonId: null, courseId: "c" } }), "/courses/c/final-test/results/a");
    assert.equal(attemptLink({ id: "a", test: { id: "t", lessonId: null, courseId: null } }), "/tests/t");
  });

  test("nhắc hạn: học sinh có cài app (kể cả chưa có phụ huynh) được nhắc bài và BTVN hạn ngày mai, mỗi bài một lần; không cài app → không", async () => {
    const cls = await fx.cls();
    const u = await student("matkhau123", { classId: cls.id });
    const other = await student("matkhau123", { classId: cls.id });
    await withDevice(u);
    const { lesson: tl, test: tt } = await fx.homeworkTest({ classIds: [cls.id], dueDate: vn("2026-12-10T21:00:00") });
    await prisma.lesson.update({ where: { id: tl.id }, data: { hasHomework: false } });
    const hw = await fx.homeworkLesson({ classIds: [cls.id] });
    await prisma.homeworkDeadline.create({ data: { lessonId: hw.id, classId: cls.id, dueDate: vn("2026-12-10T22:00:00") } });
    await sendDueSoonReminders(NOW);
    await sendDueSoonReminders(NOW);
    const rows = await notes(u.id);
    const byLink = Object.fromEntries(rows.map((r) => [r.link, r]));
    assert.equal(rows.length, 2, JSON.stringify(rows.map((r) => r.title)));
    assert.match(byLink[`/watch/${tl.id}`].title, /Ngày mai hết hạn/);
    assert.match(byLink[`/watch/${tl.id}`].message, /21:00 ngày mai/);
    assert.match(byLink[`/watch/${hw.id}`].title, /nộp bài tập/);
    assert.equal(tt.lessonId, tl.id);
    assert.equal((await notes(other.id)).length, 0);
  });
});
