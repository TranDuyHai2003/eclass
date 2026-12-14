/**
 * API app phụ huynh /api/m/v1 (PLAN mục 11.1): phân quyền từng route, phiên, giới hạn, đối chiếu số liệu với web,
 * định dạng phản hồi qua schema dùng chung, cấu hình / bảo trì / bắt cập nhật.
 */
import { test, describe, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { createLinkCode } from "@/lib/parent/link-code";
import { linkByCode } from "@/lib/parent/links";
import { createParent } from "@/lib/parent/account";
import { DEFAULT_PARENT_APP_CONFIG, PARENT_APP_CONFIG_KEY, invalidateParentAppConfigCache, readParentAppConfig, writeParentAppConfig } from "@/lib/parent/app-config";
import { authenticate, createSession, hashToken, SESSION_DAYS } from "@/lib/parent-api/session";
import { LIMITS, hit, remaining, resetRateLimitsForTests } from "@/lib/parent-api/rate-limit";
import { addChild, changePassword, deleteMe, login, logout, me, preview, register, removeChild } from "@/lib/parent-api/auth";
import { listChildren, requireChild } from "@/lib/parent-api/children";
import { childGrades } from "@/lib/parent-api/grades";
import { childHomework } from "@/lib/parent-api/homework";
import { childAttendanceMonth, countStatuses } from "@/lib/parent-api/attendance";
import { buildActivity, childActivity, childSummary, parseCursor } from "@/lib/parent-api/summary";
import { handle } from "@/lib/parent-api/route";
import { effectiveDueDate } from "@/lib/deadline";
import { lessonDue } from "@/lib/points/homework";
import { saveAttendance, saveSchedule } from "@/lib/attendance/save";
import * as S from "@/shared/parent-api";
import { vnMonth } from "@/shared/vn-date";
import { createFixture, disconnect } from "./helpers/fixtures";
import { GET as configGET } from "@/app/api/m/v1/config/route";
import { GET as childrenGET } from "@/app/api/m/v1/children/route";
import { GET as summaryGET } from "@/app/api/m/v1/children/[id]/summary/route";
import { GET as gradesGET } from "@/app/api/m/v1/children/[id]/grades/route";
import { GET as homeworkGET } from "@/app/api/m/v1/children/[id]/homework/route";
import { GET as attendanceGET } from "@/app/api/m/v1/children/[id]/attendance/route";
import { GET as activityGET } from "@/app/api/m/v1/children/[id]/activity/route";
import { POST as loginPOST } from "@/app/api/m/v1/auth/login/route";
import { hashDeviceId } from "@/lib/parent-api/device";
import { POST as previewPOST } from "@/app/api/m/v1/links/preview/route";

const fx = createFixture();
const phones: string[] = [];
let pn = 0;
const nextPhone = () => {
  const p = `08${String(Date.now() % 1_000_000).padStart(6, "0")}${String(++pn).padStart(2, "0")}`;
  phones.push(p);
  return p;
};
let savedConfig: unknown = null;
before(async () => {
  savedConfig = (await prisma.gameConfig.findUnique({ where: { key: PARENT_APP_CONFIG_KEY } }))?.value ?? null;
  await prisma.gameConfig.deleteMany({ where: { key: PARENT_APP_CONFIG_KEY } });
  invalidateParentAppConfigCache();
});
after(async () => {
  await prisma.parent.deleteMany({ where: { phone: { in: phones } } });
  await prisma.gameConfig.deleteMany({ where: { key: PARENT_APP_CONFIG_KEY } });
  invalidateParentAppConfigCache();
  if (savedConfig) await prisma.gameConfig.create({ data: { key: PARENT_APP_CONFIG_KEY, value: savedConfig as object } });
  await fx.cleanup();
  await disconnect();
});
const rejects = (p: Promise<unknown>, code: string, re?: RegExp) => assert.rejects(p, (e: unknown) => e instanceof ParentError && e.code === code && (!re || re.test(e.message)));
const NOW = new Date("2026-12-09T13:00:00Z"); // 20:00 VN Thứ 4
// Mỗi lần gọi một máy riêng (đăng nhập cùng máy thì phiên cũ trên máy đó bị thu hồi — PLAN-dang-nhap-sdt mục 7.2)
let devN = 0;
const meta = (ip = "1.1.1.1", now = NOW) => ({ ip, now, deviceHash: hashDeviceId(`test-parent-api-${process.pid}-${++devN}`) });
async function parentWithChild(child?: { id: string }) {
  const t = await fx.user({ role: "TEACHER" });
  const s = child ?? (await fx.user());
  const p = await prisma.$transaction((tx) => createParent(tx, { name: "Phụ huynh", phone: nextPhone(), password: "matkhau123" }));
  await linkByCode(p.id, (await createLinkCode(s.id, t.id)).code, "Mẹ");
  const token = await createSession(p.id, {});
  return { parent: p, child: s, token, teacher: t };
}
const req = (path: string, init: RequestInit & { token?: string; headers?: Record<string, string> } = {}) =>
  new Request(`http://localhost${path}`, { ...init, headers: { "content-type": "application/json", ...(init.token ? { authorization: `Bearer ${init.token}` } : {}), ...(init.headers ?? {}) } });
const params = (id: string) => ({ params: Promise.resolve({ id, childId: id }) });
// Khoá không gắn lớp hiện cho mọi học sinh cùng khối (getVisibleCourseIds). Fixture của các file test khác chạy song song tạo
// khoá như vậy ở khối BASIC (mặc định) → lọt vào số liệu của con. Học sinh khối ADVANCED: không test nào tạo khoá chung khối đó.
async function isolatedStudent(classId: string) {
  const s = await fx.user({ classId });
  await prisma.user.update({ where: { id: s.id }, data: { level: "ADVANCED" } });
  return s;
}

describe("phiên", () => {
  test("token tdp_ chỉ lưu băm; thiếu / sai / thu hồi / hết hạn / phụ huynh đã xoá → SESSION_EXPIRED; hạn 10 năm, tự gia hạn khi dùng", async () => {
    const { parent, token } = await parentWithChild();
    assert.ok(token.startsWith("tdp_") && token.length > 40);
    const row = await prisma.parentSession.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
    assert.ok(!JSON.stringify(row).includes(token.slice(4)));
    const ctx = await authenticate(`Bearer ${token}`);
    assert.equal(ctx.parentId, parent.id);
    await rejects(authenticate(undefined), "SESSION_EXPIRED");
    await rejects(authenticate(`Bearer ${token}x`), "SESSION_EXPIRED");
    await rejects(authenticate(`Bearer abc`), "SESSION_EXPIRED");
    // Gia hạn: giả còn 10 ngày → sau khi dùng còn ~10 năm (PLAN-dang-nhap-sdt: giữ đăng nhập tới khi đăng xuất)
    await prisma.parentSession.update({ where: { id: row.id }, data: { expiresAt: new Date(Date.now() + 10 * 86_400_000) } });
    await authenticate(`Bearer ${token}`);
    const renewed = await prisma.parentSession.findUniqueOrThrow({ where: { id: row.id } });
    assert.ok(renewed.expiresAt.getTime() > Date.now() + (SESSION_DAYS - 1) * 86_400_000);
    assert.equal(SESSION_DAYS, 3650);
    await authenticate(`Bearer ${token}`, null, new Date(Date.now() + 400 * 86_400_000)); // hơn một năm không mở app vẫn còn phiên
    await rejects(authenticate(`Bearer ${token}`, null, new Date(Date.now() + (SESSION_DAYS + 1) * 86_400_000)), "SESSION_EXPIRED");
    await logout(row.id, new Date());
    await rejects(authenticate(`Bearer ${token}`), "SESSION_EXPIRED");
    const t2 = await createSession(parent.id, {});
    await prisma.parent.delete({ where: { id: parent.id } });
    await rejects(authenticate(`Bearer ${t2}`), "SESSION_EXPIRED");
  });
});

describe("giới hạn tốc độ và đăng nhập", () => {
  test("đếm theo cửa sổ; đăng nhập chỉ bằng số điện thoại; số lạ đếm theo IP (20 lần / 15 phút), lần đúng không bị đếm", async () => {
    resetRateLimitsForTests();
    const k = `t-${Date.now()}`;
    for (let i = 0; i < 3; i++) hit(k, { max: 3, windowMs: 1000 }, 1000);
    assert.equal(remaining(k, { max: 3, windowMs: 1000 }, 1000), 0);
    assert.throws(() => hit(k, { max: 3, windowMs: 1000 }, 1500), (e: unknown) => e instanceof ParentError && e.code === "RATE_LIMITED");
    hit(k, { max: 3, windowMs: 1000 }, 2100); // sang cửa sổ sau
    const { parent } = await parentWithChild();
    // Chỉ số điện thoại (bản app cũ gửi kèm mật khẩu sai cũng vào); SĐT dạng +84 cũng nhận
    const later = new Date(NOW.getTime() + 16 * 60_000);
    const r = await login({ phone: `+84${parent.phone.slice(1)}` }, meta("1.1.1.1", later));
    assert.ok(r.token.startsWith("tdp_") && !r.mustChangePassword);
    await login({ phone: parent.phone, password: "sai-tu-ban-cu" }, meta("1.1.1.1", later));
    await rejects(login({ phone: "0899999999" }, meta("7.7.7.7")), "AUTH_INVALID", /chưa có trong danh sách/);
    await rejects(login({ phone: "123" }, meta()), "VALIDATION");
    // Theo IP: 20 lần / 15 phút
    resetRateLimitsForTests();
    for (let i = 0; i < 20; i++) await rejects(preview("ABCDEFGH", meta("9.9.9.9")), "LINK_CODE_INVALID");
    await rejects(preview("ABCDEFGH", meta("9.9.9.9")), "RATE_LIMITED");
    assert.equal(LIMITS.ip.max, 20);
    resetRateLimitsForTests();
    // Chỉ đếm lần SAI: 25 lần đăng nhập đúng cùng IP (họp phụ huynh chung Wi-Fi) vẫn không bị chặn; đăng nhập sai sau đó báo AUTH_INVALID chứ không RATE_LIMITED
    for (let i = 0; i < 25; i++) await login({ phone: parent.phone }, meta("8.8.8.8", later));
    // Dò số hàng loạt: 20 số lạ / IP → chặn, kể cả số đúng sau đó
    for (let i = 0; i < 20; i++) await rejects(login({ phone: `08990000${String(i).padStart(2, "0")}` }, meta("6.6.6.6", later)), "AUTH_INVALID");
    await rejects(login({ phone: parent.phone }, meta("6.6.6.6", later)), "RATE_LIMITED");
    resetRateLimitsForTests();
  });
});

describe("đăng ký / liên kết / tài khoản qua API", () => {
  test("đăng ký: tạo tài khoản + liên kết + tiêu mã trong một giao dịch; mã đã dùng → không tạo tài khoản; SĐT trùng → mã KHÔNG bị tiêu", async () => {
    resetRateLimitsForTests();
    const t = await fx.user({ role: "TEACHER" });
    const s = await fx.user({ classId: (await fx.cls()).id });
    const c = await createLinkCode(s.id, t.id);
    const pv = await preview(c.code, meta());
    assert.equal(pv.childName, s.name);
    const phone = nextPhone();
    const r = await register({ name: "Mẹ An", phone, password: "matkhau123", linkCode: c.code, relation: "Mẹ" }, meta());
    S.authResponse.parse({ ...r, serverTime: NOW.toISOString() });
    assert.equal(r.child.id, s.id);
    assert.equal(r.child.relation, "Mẹ");
    const ctx = await authenticate(`Bearer ${r.token}`);
    assert.equal(ctx.parentId, r.parent.id);
    // Mã đã dùng → LINK_CODE_INVALID, không có tài khoản mới
    const p2 = nextPhone();
    await rejects(register({ name: "Bố An", phone: p2, password: "matkhau123", linkCode: c.code, relation: "Bố" }, meta()), "LINK_CODE_INVALID");
    assert.equal(await prisma.parent.count({ where: { phone: p2 } }), 0);
    // SĐT trùng → PHONE_TAKEN và mã mới vẫn còn dùng được
    const c2 = await createLinkCode(s.id, t.id);
    await rejects(register({ name: "Mẹ An", phone, password: "matkhau123", linkCode: c2.code, relation: "Mẹ" }, meta()), "PHONE_TAKEN");
    await preview(c2.code, meta());
    // Thêm con khi đã đăng nhập: cùng con → ALREADY_LINKED (không tính là nhập sai); sai mã 5 lần → RATE_LIMITED theo tài khoản
    await rejects(addChild(r.parent.id, c2.code, "Mẹ", meta()), "ALREADY_LINKED");
    const s2 = await fx.user();
    const c3 = await createLinkCode(s2.id, t.id);
    const added = await addChild(r.parent.id, c3.code, "Mẹ", meta());
    assert.equal(added.id, s2.id);
    assert.equal((await listChildren(r.parent.id)).length, 2);
    for (let i = 0; i < 5; i++) await rejects(addChild(r.parent.id, "ZZZZZZZZ", "Mẹ", meta()), "LINK_CODE_INVALID");
    await rejects(addChild(r.parent.id, "ZZZZZZZZ", "Mẹ", meta()), "RATE_LIMITED");
    await removeChild(r.parent.id, s2.id);
    await rejects(removeChild(r.parent.id, s2.id), "CHILD_NOT_FOUND");
    // Đổi mật khẩu giữ phiên này, phiên khác mất; me; xoá tài khoản
    const other = await createSession(r.parent.id, {});
    await changePassword(r.parent.id, ctx.sessionId, "matkhau123", "matkhaumoi1");
    await authenticate(`Bearer ${r.token}`);
    await rejects(authenticate(`Bearer ${other}`), "SESSION_EXPIRED");
    assert.equal((await me(r.parent.id)).phone, phone);
    await deleteMe(r.parent.id); // từ 13/12/2026 không cần mật khẩu
    await rejects(me(r.parent.id), "SESSION_EXPIRED");
    resetRateLimitsForTests();
  });
});

describe("phân quyền: mọi route children/{id}/* qua requireChild", () => {
  test("phụ huynh A gọi id con của B → 404; id không tồn tại → 404 cùng thông báo; sau khi gỡ → 404; token thu hồi → 401", async () => {
    resetRateLimitsForTests();
    const a = await parentWithChild();
    const b = await parentWithChild();
    await requireChild(a.parent.id, a.child.id);
    const e1 = await requireChild(a.parent.id, b.child.id).catch((e) => e);
    const e2 = await requireChild(a.parent.id, "khong-co").catch((e) => e);
    assert.ok(e1 instanceof ParentError && e1.code === "CHILD_NOT_FOUND" && e2 instanceof ParentError && e2.message === e1.message);
    const routes: [string, (r: Request, p: { params: Promise<{ id: string; childId: string }> }) => Promise<Response>][] = [
      ["summary", summaryGET],
      ["grades", gradesGET],
      ["homework", homeworkGET],
      ["attendance", attendanceGET],
      ["activity", activityGET],
    ];
    for (const [name, fn] of routes) {
      const ok = await fn(req(`/api/m/v1/children/${a.child.id}/${name}`, { token: a.token }), params(a.child.id));
      assert.equal(ok.status, 200, name);
      assert.equal(ok.headers.get("cache-control"), "no-store");
      const wrong = await fn(req(`/api/m/v1/children/${b.child.id}/${name}`, { token: a.token }), params(b.child.id));
      assert.equal(wrong.status, 404, `${name}: con của B`);
      const body = await wrong.json();
      assert.equal(body.error.code, "CHILD_NOT_FOUND");
      S.errorResponse.parse(body);
      const none = await fn(req(`/api/m/v1/children/x/${name}`, { token: a.token }), params("x"));
      assert.equal(none.status, 404, `${name}: không tồn tại`);
      const noTok = await fn(req(`/api/m/v1/children/${a.child.id}/${name}`), params(a.child.id));
      assert.equal(noTok.status, 401, `${name}: không token`);
      assert.equal((await noTok.json()).error.code, "SESSION_EXPIRED");
    }
    await prisma.parentLink.deleteMany({ where: { parentId: a.parent.id, studentId: a.child.id } });
    assert.equal((await summaryGET(req(`/api/m/v1/children/${a.child.id}/summary`, { token: a.token }), params(a.child.id))).status, 404);
    await prisma.parentSession.updateMany({ where: { parentId: a.parent.id }, data: { revokedAt: new Date() } });
    assert.equal((await childrenGET(req("/api/m/v1/children", { token: a.token }))).status, 401);
    resetRateLimitsForTests();
  });
});

describe("đối chiếu số liệu với web", () => {
  test("điểm chính = điểm cao nhất lượt có điểm (analytics); chờ chấm; mở lại bài bị bỏ; hạn = effectiveDueDate; trung bình bỏ chờ chấm; sắp xếp", async () => {
    const cls = await fx.cls();
    const s = await isolatedStudent(cls.id);
    const { lesson: l1, test: t1 } = await fx.homeworkTest({ classIds: [cls.id], dueDate: new Date("2026-12-12T12:00:00Z") });
    const { lesson: l2, test: t2 } = await fx.homeworkTest({ classIds: [cls.id], dueDate: new Date("2026-12-01T12:00:00Z"), type: "EXAM" });
    const { lesson: l3, test: t3 } = await fx.homeworkTest({ classIds: [cls.id], dueDate: null });
    const { lesson: l4, test: t4 } = await fx.homeworkTest({ classIds: [cls.id], dueDate: new Date("2026-12-05T12:00:00Z") });
    await prisma.lesson.updateMany({ where: { id: { in: [l1.id, l2.id, l3.id, l4.id] } }, data: { hasHomework: false } });
    // Hạn riêng của lớp cho t1: 10/12 (hạn chung 12/12 không dùng)
    await prisma.testDeadline.create({ data: { testId: t1.id, classId: cls.id, dueDate: new Date("2026-12-10T12:00:00Z") } });
    // t1: 3 lượt: 6, 9 (trước hạn), rồi lượt mới chưa chấm; t2: lượt 7 nộp trễ; lượt mở lại (completedAt null) bị bỏ; t3: chỉ lượt chờ chấm; t4: chưa làm, quá hạn
    await fx.attempt(t1.id, s.id, 6, new Date("2026-12-08T10:00:00Z"));
    await fx.attempt(t1.id, s.id, 9, new Date("2026-12-09T10:00:00Z"));
    await fx.attempt(t1.id, s.id, null, new Date("2026-12-09T11:00:00Z"));
    await fx.attempt(t2.id, s.id, 7, new Date("2026-12-02T10:00:00Z"));
    await fx.attempt(t2.id, s.id, 10, null);
    await fx.attempt(t3.id, s.id, null, new Date("2026-12-03T10:00:00Z"));
    const g = await childGrades(s.id, NOW);
    S.gradesResponse.parse({ ...g, serverTime: NOW.toISOString() });
    const by = Object.fromEntries(g.items.map((i) => [i.testId, i]));
    // Đúng như analytics: max của các lượt có điểm, lượt chưa nộp không tính
    const best = async (testId: string) => {
      const rows = await prisma.studentAttempt.findMany({ where: { testId, userId: s.id, completedAt: { not: null }, score: { not: null } } });
      return rows.length ? Math.max(...rows.map((r) => r.score!)) : null;
    };
    for (const t of [t1, t2, t3, t4]) assert.equal(by[t.id].bestScore, await best(t.id), `điểm chính ${t.id}`);
    assert.equal(by[t1.id].state, "graded");
    assert.ok(by[t1.id].pendingNew, "lần nộp mới đang chờ chấm");
    assert.equal(by[t1.id].attempts, 3);
    assert.equal(by[t1.id].latestScore, null);
    assert.equal(by[t1.id].onTime, true);
    assert.equal(by[t1.id].dueAt, effectiveDueDate({ dueDate: t1.dueDate, deadlines: [{ classId: cls.id, dueDate: new Date("2026-12-10T12:00:00Z") }] }, cls.id)!.toISOString());
    assert.equal(by[t2.id].state, "graded");
    assert.equal(by[t2.id].attempts, 1, "lượt mở lại không tính");
    assert.equal(by[t2.id].onTime, false, "nộp trễ");
    assert.equal(by[t3.id].state, "pending");
    assert.equal(by[t3.id].dueAt, null);
    assert.equal(by[t4.id].state, "overdue");
    assert.equal(g.average, 8, "trung bình (9 + 7) / 2, bỏ chờ chấm");
    assert.deepEqual([g.gradedCount, g.pendingCount, g.notDoneCount], [2, 1, 1]);
    assert.deepEqual(g.items.map((i) => i.state), ["overdue", "pending", "graded", "graded"]);
    assert.equal(g.items[2].testId, t1.id, "đã chấm: mới nộp trước");
    // Con chưa xếp lớp: chỉ đề đã làm, không đếm chưa làm
    await prisma.user.update({ where: { id: s.id }, data: { classId: null } });
    const g2 = await childGrades(s.id, NOW);
    assert.deepEqual(g2.items.map((i) => i.testId).sort(), [t1.id, t2.id, t3.id].sort());
    assert.equal(g2.notDoneCount, 0);
    // Chuyển sang lớp khác (khoá không gắn lớp đó, nhưng đề đã làm vẫn hiện; hạn chung 12/12 vì lớp mới không có hạn riêng)
    const cls2 = await fx.cls();
    await prisma.user.update({ where: { id: s.id }, data: { classId: cls2.id } });
    const g3 = await childGrades(s.id, NOW);
    assert.equal(g3.items.find((i) => i.testId === t1.id)?.dueAt, t1.dueDate!.toISOString());
  });

  test("BTVN nộp ảnh: hạn = lessonDue (hạn lớp → hạn đề BTVN); trạng thái; nhận xét; chữa bài; chưa xếp lớp chỉ bài đã nộp", async () => {
    const cls = await fx.cls();
    const s = await isolatedStudent(cls.id);
    const l1 = await fx.homeworkLesson({ classIds: [cls.id] }); // hạn riêng lớp 06/12 → quá hạn, chưa nộp
    const l2 = await fx.homeworkLesson({ classIds: [cls.id] }); // không hạn, nộp PENDING
    const { lesson: l3 } = await fx.homeworkTest({ classIds: [cls.id], dueDate: new Date("2026-12-20T12:00:00Z") }); // hạn từ đề BTVN
    const l4 = await fx.homeworkLesson({ classIds: [cls.id] }); // đã chấm Đạt + nhận xét + chữa bài
    await prisma.homeworkDeadline.create({ data: { lessonId: l1.id, classId: cls.id, dueDate: new Date("2026-12-06T12:00:00Z") } });
    await prisma.homeworkSubmission.create({ data: { userId: s.id, lessonId: l2.id, attachments: [{ url: "a.jpg" }, { url: "b.jpg" }], status: "PENDING" } });
    await prisma.homeworkSubmission.create({ data: { userId: s.id, lessonId: l4.id, attachments: [{ url: "c.jpg" }], status: "SATISFACTORY", feedback: "  Làm tốt  " } });
    await prisma.homeworkReview.create({ data: { userId: s.id, lessonId: l4.id, level: "FULL" } });
    const h = await childHomework(s.id, NOW);
    S.homeworkResponse.parse({ ...h, serverTime: NOW.toISOString() });
    const by = Object.fromEntries(h.items.map((i) => [i.lessonId, i]));
    const expectDue = async (lessonId: string) => {
      const l = await prisma.lesson.findUniqueOrThrow({ where: { id: lessonId }, select: { homeworkDeadlines: { where: { classId: cls.id } }, test: { select: { type: true, dueDate: true, deadlines: { where: { classId: cls.id } } } } } });
      return lessonDue(l)?.toISOString() ?? null;
    };
    for (const l of [l1, l2, l3, l4]) assert.equal(by[l.id].dueAt, await expectDue(l.id), `hạn ${l.id}`);
    assert.equal(by[l1.id].state, "overdue");
    assert.equal(by[l2.id].state, "pending");
    assert.equal(by[l2.id].attachmentCount, 2);
    assert.equal(by[l3.id].state, "not_submitted");
    assert.equal(by[l4.id].state, "passed");
    assert.equal(by[l4.id].feedback, "Làm tốt");
    assert.equal(by[l4.id].review, "FULL");
    assert.equal(by[l4.id].onTime, null, "không hạn → không nhãn");
    assert.deepEqual(h.items.map((i) => i.state), ["overdue", "not_submitted", "pending", "passed"]);
    assert.deepEqual([h.notSubmittedCount, h.pendingCount], [2, 1]);
    await prisma.user.update({ where: { id: s.id }, data: { classId: null } });
    const h2 = await childHomework(s.id, NOW);
    assert.deepEqual(h2.items.map((i) => i.lessonId).sort(), [l2.id, l4.id].sort());
  });

  test("điểm danh của con: tỉ lệ tháng, chưa có buổi → null, chỉ tháng được hỏi; tổng quan + cần chú ý + hoạt động; con online không có điểm danh", async () => {
    const cls = await fx.cls();
    const t = await fx.user({ role: "TEACHER" });
    const s = await isolatedStudent(cls.id);
    const { parent } = await parentWithChild(s);
    await saveSchedule({ classId: cls.id, userId: t.id, items: [{ weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" }, { weekday: 5, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" }] });
    const mark = (day: string, status: "PRESENT" | "LATE" | "ABSENT_EXCUSED" | "ABSENT_UNEXCUSED", note?: string) => saveAttendance({ classId: cls.id, day, rows: [{ studentId: s.id, status, note }], userId: t.id }, NOW);
    await mark("2026-11-27", "PRESENT");
    await mark("2026-12-02", "PRESENT");
    await mark("2026-12-04", "ABSENT_UNEXCUSED", "Không báo");
    await mark("2026-12-07", "LATE");
    await mark("2026-12-09", "LATE", "Muộn 10 phút");
    await prisma.attendance.updateMany({ where: { studentId: s.id }, data: { updatedAt: new Date("2026-12-09T12:05:00Z") } }); // 19:05 VN, trước NOW
    const days = await childAttendanceMonth(s.id, "2026-12");
    assert.deepEqual(days.map((d) => d.day), ["2026-12-09", "2026-12-07", "2026-12-04", "2026-12-02"]);
    const { counts, rate } = countStatuses(days);
    assert.deepEqual(counts, { present: 1, late: 2, excused: 0, unexcused: 1 });
    assert.equal(rate, 75);
    assert.equal(countStatuses([]).rate, null);
    assert.equal((await childAttendanceMonth(s.id, "2026-10")).length, 0);
    // Tổng quan
    const { lesson, test: tt } = await fx.homeworkTest({ classIds: [cls.id], dueDate: new Date("2026-12-05T12:00:00Z") });
    await prisma.lesson.update({ where: { id: lesson.id }, data: { hasHomework: false } });
    const child = await requireChild(parent.id, s.id);
    const sum = await childSummary(child, NOW, "Nghỉ Tết 25/01–02/02", parent.id);
    S.summaryResponse.parse({ ...sum, serverTime: NOW.toISOString() });
    assert.equal(sum.today, "2026-12-09");
    assert.equal(sum.attendance?.today?.status, "LATE");
    assert.equal(sum.attendance?.today?.note, "Muộn 10 phút");
    assert.equal(sum.attendance?.rate, 75);
    assert.equal(sum.attendance?.markedCount, 4);
    assert.equal(sum.schedule.next?.ongoing, true, "20:00 Thứ 4 đang trong buổi 19:00–21:00");
    assert.equal(sum.schedule.notice, "Nghỉ Tết 25/01–02/02");
    const types = sum.attention.map((a) => a.type);
    assert.deepEqual(types, ["overdue_test", "absent", "late_today"]);
    assert.equal(sum.attention[0].ref.id, tt.id);
    assert.equal(sum.attention[0].detail, "Đã quá hạn từ 05/12");
    // Sắp hết hạn: nói "hôm nay"/"ngày mai" kèm giờ
    const soon = await fx.homeworkTest({ classIds: [cls.id], dueDate: new Date("2026-12-10T14:30:00Z") }); // 21:30 VN ngày mai
    await prisma.lesson.update({ where: { id: soon.lesson.id }, data: { hasHomework: false } });
    const sumSoon = await childSummary(child, NOW, null, parent.id);
    const dueSoon = sumSoon.attention.find((a) => a.type === "due_soon_test");
    assert.equal(dueSoon?.ref.id, soon.test.id);
    assert.equal(dueSoon?.detail, "Hạn nộp ngày mai, 21:30");
    assert.ok(sum.activity.length > 0 && sum.activity.every((a, i, arr) => i === 0 || arr[i - 1].at >= a.at), "hoạt động mới nhất trước");
    const act = await childActivity(child, NOW);
    S.activityResponse.parse({ ...act, serverTime: NOW.toISOString() });
    assert.ok(act.items.some((a) => a.type === "overdue" && a.ref?.id === tt.id));
    assert.ok(act.items.some((a) => a.type === "attendance" && a.detail === "Thầy ghi: Không báo"));
    // Không lộ dữ liệu cấm
    const blob = JSON.stringify(sum) + JSON.stringify(await childGrades(s.id, NOW));
    // Tên trường so cả dấu ngoặc kép: id ngẫu nhiên (cuid) đôi khi chứa "xu" → so chuỗi thô báo nhầm
    assert.ok(!blob.includes(s.email!), "lộ email");
    for (const bad of ["answers", "correctAnswer", "balance", "xu", "pdfUrl"]) assert.ok(!blob.includes(`"${bad}":`), `lộ ${bad}`);
    // Con online: không điểm danh
    await prisma.user.update({ where: { id: s.id }, data: { studentType: "ONLINE" } });
    const sum2 = await childSummary(await requireChild(parent.id, s.id), NOW, null, parent.id);
    assert.equal(sum2.attendance, null);
    assert.ok(!sum2.attention.some((a) => a.type === "absent"));
  });
});

describe("hoạt động: phân trang", () => {
  test("35 đề cùng hạn quá hạn → trang 1 có 30, con trỏ gồm cả ref, trang 2 có 5 còn lại, không trùng không sót; con trỏ dạng cũ (chỉ ISO) vẫn nhận", () => {
    const dueAt = "2026-12-01T12:00:00.000Z";
    const grades = Array.from({ length: 35 }, (_, i) => ({
      testId: `t${String(i).padStart(2, "0")}`, lessonId: null, title: `Đề ${i}`, courseTitle: "Toán", kind: "HOMEWORK" as const, dueAt, state: "overdue" as const,
      bestScore: null, latestScore: null, attempts: 0, firstSubmittedAt: null, latestSubmittedAt: null, onTime: null, pendingNew: false, submissions: [],
    }));
    const p1 = buildActivity(grades, [], [], NOW);
    assert.equal(p1.items.length, 30);
    assert.ok(p1.nextBefore?.startsWith(`${dueAt}|test:`), p1.nextBefore ?? "null");
    const p2 = buildActivity(grades, [], [], NOW, parseCursor(p1.nextBefore));
    assert.equal(p2.items.length, 5);
    assert.equal(p2.nextBefore, null);
    const ids = [...p1.items, ...p2.items].map((i) => i.ref!.id);
    assert.equal(new Set(ids).size, 35, "không trùng, không sót");
    assert.equal(parseCursor("rác"), undefined);
    assert.deepEqual(parseCursor(dueAt), { at: dueAt, key: null });
    assert.equal(buildActivity(grades, [], [], NOW, parseCursor(dueAt)).items.length, 0, "con trỏ cũ: mọi mục cùng mốc bị bỏ (hành vi cũ, chấp nhận)");
  });
});

describe("route: tên máy trong header", () => {
  test("app gửi encodeURIComponent (header chỉ ASCII, OkHttp Android từ chối chữ có dấu) → giải mã; chữ thô / chuỗi hỏng giữ nguyên", async () => {
    const seen: (string | null)[] = [];
    for (const v of [encodeURIComponent("Điện thoại của Hải · Android 34"), "Pixel 8 · Android 34", "%E0%A4%A", null]) {
      const headers: Record<string, string> = v === null ? {} : { "x-device-name": v };
      await handle(req("/api/m/v1/x", { headers }), { auth: false }, async (ctx) => (seen.push(ctx.deviceName), { ok: true }));
    }
    assert.deepEqual(seen, ["Điện thoại của Hải · Android 34", "Pixel 8 · Android 34", "%E0%A4%A", null]);
  });
});

describe("route: cấu hình, bảo trì, bắt cập nhật, kiểm dữ liệu vào", () => {
  test("GET /config không cần đăng nhập, đúng schema, không lộ gì thêm; bảo trì → 503 (config vẫn trả); app cũ → 426; body sai → 400", async () => {
    resetRateLimitsForTests();
    const admin = await fx.user({ role: "ADMIN" });
    await prisma.gameConfig.deleteMany({ where: { key: PARENT_APP_CONFIG_KEY } });
  invalidateParentAppConfigCache();
    assert.deepEqual(await readParentAppConfig(), DEFAULT_PARENT_APP_CONFIG);
    let res = await configGET(req("/api/m/v1/config"));
    assert.equal(res.status, 200);
    const body = await res.json();
    S.configResponse.strict().parse(body);
    assert.equal(body.contact.phone, DEFAULT_PARENT_APP_CONFIG.contactPhone);
    // Dòng hỏng trong DB → mặc định
    await prisma.gameConfig.create({ data: { key: PARENT_APP_CONFIG_KEY, value: { minVersion: "x" } } });
    invalidateParentAppConfigCache();
    assert.deepEqual(await readParentAppConfig(), DEFAULT_PARENT_APP_CONFIG);
    // Cache 15 giây: sửa DB trực tiếp chưa thấy, ghi qua writeParentAppConfig thì thấy ngay
    await prisma.gameConfig.update({ where: { key: PARENT_APP_CONFIG_KEY }, data: { value: { ...DEFAULT_PARENT_APP_CONFIG, contactPhone: "0999999999" } } });
    assert.equal((await readParentAppConfig()).contactPhone, DEFAULT_PARENT_APP_CONFIG.contactPhone, "còn cache");
    invalidateParentAppConfigCache();
    assert.equal((await readParentAppConfig()).contactPhone, "0999999999");
    await writeParentAppConfig({ ...DEFAULT_PARENT_APP_CONFIG, minVersion: "1.2.0", latestVersion: "1.3.0", maintenance: true, maintenanceMessage: "Đang nâng cấp" }, admin.id);
    const { token, child } = await parentWithChild();
    res = await summaryGET(req(`/api/m/v1/children/${child.id}/summary`, { token }), params(child.id));
    assert.equal(res.status, 503);
    assert.deepEqual((await res.json()).error, { code: "MAINTENANCE", message: "Đang nâng cấp" });
    res = await configGET(req("/api/m/v1/config"));
    assert.equal(res.status, 200);
    assert.equal((await res.json()).maintenance, true);
    await writeParentAppConfig({ ...DEFAULT_PARENT_APP_CONFIG, minVersion: "1.2.0", latestVersion: "1.3.0" }, admin.id);
    res = await summaryGET(req(`/api/m/v1/children/${child.id}/summary`, { token, headers: { "x-app-version": "1.1.9" } }), params(child.id));
    assert.equal(res.status, 426);
    assert.equal((await res.json()).error.code, "UPDATE_REQUIRED");
    res = await summaryGET(req(`/api/m/v1/children/${child.id}/summary`, { token, headers: { "x-app-version": "1.2.0" } }), params(child.id));
    assert.equal(res.status, 200);
    S.summaryResponse.parse(await res.json());
    res = await loginPOST(req("/api/m/v1/auth/login", { method: "POST", body: "{bad" }));
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "VALIDATION");
    // Điểm danh: thiếu hoặc rỗng `month` → tháng hiện tại; sai dạng / tương lai → 400 (hồi quy: app gửi ?month= rỗng bị 400)
    for (const qs of ["", "?month=", `?month=${vnMonth()}`]) {
      res = await attendanceGET(req(`/api/m/v1/children/${child.id}/attendance${qs}`, { token }), params(child.id));
      assert.equal(res.status, 200, `qs=${JSON.stringify(qs)}`);
      assert.equal(S.attendanceResponse.parse(await res.json()).month, vnMonth());
    }
    for (const qs of ["?month=2026-13", "?month=12/2026", "?month=2099-01"]) {
      res = await attendanceGET(req(`/api/m/v1/children/${child.id}/attendance${qs}`, { token }), params(child.id));
      assert.equal(res.status, 400, qs);
      assert.equal((await res.json()).error.code, "VALIDATION");
    }
    res = await loginPOST(req("/api/m/v1/auth/login", { method: "POST", body: JSON.stringify({ password: "x" }) }));
    assert.equal(res.status, 400);
    res = await previewPOST(req("/api/m/v1/links/preview", { method: "POST", body: JSON.stringify({ code: "ZZZZ-ZZZZ" }) }));
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "LINK_CODE_INVALID");
    // Giới hạn 60 yêu cầu / phút mỗi phiên
    resetRateLimitsForTests();
    const r = await handle(req("/api/m/v1/x", { token }), {}, async () => ({ ok: true }));
    assert.equal(r.status, 200);
    for (let i = 0; i < 59; i++) await handle(req("/api/m/v1/x", { token }), {}, async () => ({ ok: true }));
    assert.equal((await handle(req("/api/m/v1/x", { token }), {}, async () => ({ ok: true }))).status, 429);
    await prisma.gameConfig.deleteMany({ where: { key: PARENT_APP_CONFIG_KEY } });
  invalidateParentAppConfigCache();
    resetRateLimitsForTests();
  });
});
