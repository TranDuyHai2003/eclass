/**
 * App phụ huynh đợt 2–3 (docs/ai-reviews/parent-app/PLAN-dot2-3.md): giờ yên lặng, hàng đợi push, điểm móc
 * (điểm danh, chấm bài), xin nghỉ, nghỉ / học bù, thông báo thầy soạn, nhận xét, học phí, nhắn tin và các route mới.
 */
import { test, describe, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { createLinkCode } from "@/lib/parent/link-code";
import { linkByCode } from "@/lib/parent/links";
import { createParent } from "@/lib/parent/account";
import { createSession } from "@/lib/parent-api/session";
import { resetRateLimitsForTests } from "@/lib/parent-api/rate-limit";
import { requireChild } from "@/lib/parent-api/children";
import { childSummary } from "@/lib/parent-api/summary";
import { childAttendanceHistory, childSchedule } from "@/lib/parent-api/attendance";
import { saveAttendance, saveSchedule } from "@/lib/attendance/save";
import { inQuietHours, sendAfterFor } from "@/lib/parent-app/quiet";
import { notifyParents, notifyStudentParents, parentIdsOfClass } from "@/lib/parent-app/notify";
import { configurePush, sweepPush, type PushMessage } from "@/lib/parent-app/push";
import { listNotifications, markNotificationsRead, registerDevice, unreadCounts } from "@/lib/parent-app/devices";
import { notifyTestGraded, notifyHomeworkGraded } from "@/lib/parent-app/hooks";
import { allowedLeaveDays, cancelLeave, createLeave, decideLeave, leavesOnDay, listLeavesForTeacher } from "@/lib/parent-app/leaves";
import { createOverride, deleteOverride, listOverridesForTeacher } from "@/lib/parent-app/overrides";
import { createAnnouncement, deleteAnnouncement, listAnnouncementsForParent, listAnnouncementsForTeacher, markAnnouncementRead, updateAnnouncement } from "@/lib/parent-app/announcements";
import { listRemarksForChild, saveRemark } from "@/lib/parent-app/remarks";
import { feeStatus, listClassFees, listFeesForChild, markFeePaid, sendFeeReminders, setFees } from "@/lib/parent-app/fees";
import { listMessages, listThreadsForTeacher, markReadByParent, markReadByTeacher, sendFromParent, sendFromTeacher, ensureThread } from "@/lib/parent-app/messages";
import { sendDueSoonReminders } from "@/lib/parent-app/reminders";
import * as S from "@/shared/parent-api";
import { createFixture, disconnect } from "./helpers/fixtures";
import { POST as devicesPOST, DELETE as devicesDELETE } from "@/app/api/m/v1/devices/route";
import { GET as notificationsGET } from "@/app/api/m/v1/notifications/route";
import { POST as notificationsReadPOST } from "@/app/api/m/v1/notifications/read/route";
import { GET as announcementsGET } from "@/app/api/m/v1/announcements/route";
import { GET as leavesGET, POST as leavesPOST } from "@/app/api/m/v1/children/[id]/leaves/route";
import { DELETE as leaveDELETE } from "@/app/api/m/v1/children/[id]/leaves/[leaveId]/route";
import { GET as remarksGET } from "@/app/api/m/v1/children/[id]/remarks/route";
import { GET as feesGET } from "@/app/api/m/v1/children/[id]/fees/route";
import { GET as historyGET } from "@/app/api/m/v1/children/[id]/attendance/history/route";
import { GET as attendanceGET } from "@/app/api/m/v1/children/[id]/attendance/route";
import { GET as summaryGET } from "@/app/api/m/v1/children/[id]/summary/route";
import { GET as meGET } from "@/app/api/m/v1/me/route";
import { GET as messagesGET, POST as messagesPOST } from "@/app/api/m/v1/messages/route";
import { POST as messagesReadPOST } from "@/app/api/m/v1/messages/read/route";
import { GET as cronGET } from "@/app/api/cron/parent-push/route";

const fx = createFixture();
const phones: string[] = [];
let pn = 0;
const nextPhone = () => {
  const p = `07${String(Date.now() % 1_000_000).padStart(6, "0")}${String(++pn).padStart(2, "0")}`;
  phones.push(p);
  return p;
};
const startedAt = new Date();
let sent: PushMessage[][] = [];
before(async () => {
  await prisma.announcement.deleteMany({ where: { title: { startsWith: "ptest-" } } }); // rác của lần chạy dở
  configurePush({ transport: async (msgs) => (sent.push(msgs), msgs.map((m) => (m.to.includes("dead") ? { status: "error" as const, details: { error: "DeviceNotRegistered" } } : { status: "ok" as const }))), resetThrottle: true, autoSweep: false }); // test tự gọi sweepPush với đồng hồ giả
});
after(async () => {
  configurePush({ transport: null, autoSweep: true });
  await prisma.parent.deleteMany({ where: { phone: { in: phones } } });
  const teacherIds = (await prisma.user.findMany({ where: { email: { startsWith: fx.tag } }, select: { id: true } })).map((u) => u.id);
  await prisma.announcement.deleteMany({ where: { createdById: { in: teacherIds } } });
  await prisma.notification.deleteMany({ where: { createdAt: { gte: startedAt }, type: "SYSTEM", OR: [{ link: { startsWith: "/teacher/messages" } }, { link: { startsWith: "/teacher/attendance?tab=leaves" } }] } });
  await fx.cleanup();
  await disconnect();
});
const rejects = (p: Promise<unknown>, code: string, re?: RegExp) => assert.rejects(p, (e: unknown) => e instanceof ParentError && e.code === code && (!re || re.test(e.message)));
const NOW = new Date("2026-12-09T13:00:00Z"); // 20:00 VN Thứ 4
const vn = (s: string) => new Date(`${s}+07:00`);
async function family(opts: { classId?: string | null } = {}) {
  const t = await fx.user({ role: "TEACHER" });
  const s = await fx.user({ classId: opts.classId ?? null });
  // Khối ADVANCED: khoá chung khối BASIC do file test khác tạo / xoá song song không lọt vào bài của con (xem tests/parent-api.test.ts)
  await prisma.user.update({ where: { id: s.id }, data: { level: "ADVANCED" } });
  const p = await prisma.$transaction((tx) => createParent(tx, { name: "Phụ huynh", phone: nextPhone(), password: "matkhau123" }));
  await linkByCode(p.id, (await createLinkCode(s.id, t.id)).code, "Mẹ");
  const token = await createSession(p.id, {});
  return { parent: p, child: s, token, teacher: t };
}
const req = (path: string, init: RequestInit & { token?: string } = {}) =>
  new Request(`http://localhost${path}`, { ...init, headers: { "content-type": "application/json", ...(init.token ? { authorization: `Bearer ${init.token}` } : {}) } });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const params2 = (id: string, leaveId: string) => ({ params: Promise.resolve({ id, leaveId }) });
const notifs = (parentId: string) => prisma.parentNotification.findMany({ where: { parentId }, orderBy: { createdAt: "asc" } });
/** Lịch T2 · T4 · T6 19:00–21:00 tại lớp */
const schedule = (classId: string, userId: string) =>
  saveSchedule({ classId, userId, items: [1, 3, 5].map((weekday) => ({ weekday, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" as const })) });

describe("giờ yên lặng", () => {
  test("Đợt 4: 22:00–07:00 VN dồn tới 07:15; ngoài giờ gửi ngay", () => {
    assert.equal(inQuietHours(vn("2026-12-09T21:59:00")), false);
    assert.equal(inQuietHours(vn("2026-12-09T22:00:00")), true);
    assert.equal(inQuietHours(vn("2026-12-10T06:59:00")), true);
    assert.equal(inQuietHours(vn("2026-12-10T07:00:00")), false);
    assert.equal(sendAfterFor(vn("2026-12-09T20:00:00")).toISOString(), vn("2026-12-09T20:00:00").toISOString());
    assert.equal(sendAfterFor(vn("2026-12-09T22:00:00")).toISOString(), vn("2026-12-10T07:15:00").toISOString());
    assert.equal(sendAfterFor(vn("2026-12-10T05:00:00")).toISOString(), vn("2026-12-10T07:15:00").toISOString());
  });
});

describe("thông báo + push", () => {
  test("mỗi phụ huynh một dòng; dedupeKey chặn trùng; giờ yên lặng → sendAfter 07:15; immediate bỏ qua giờ yên lặng", async () => {
    const a = await family();
    const n1 = await notifyStudentParents(a.child.id, { type: "graded", title: "T", body: "B", dedupeKey: "k1", now: vn("2026-12-09T22:00:00") });
    assert.equal(n1, 1);
    assert.equal(await notifyStudentParents(a.child.id, { type: "graded", title: "T", body: "B", dedupeKey: "k1", now: vn("2026-12-09T22:05:00") }), 0);
    await notifyStudentParents(a.child.id, { type: "message", title: "Ngay", body: "B", immediate: true, now: vn("2026-12-09T22:00:00") });
    const rows = await notifs(a.parent.id);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].sendAfter.toISOString(), vn("2026-12-10T07:15:00").toISOString());
    assert.equal(rows[1].sendAfter.toISOString(), vn("2026-12-09T22:00:00").toISOString());
    // Học sinh không có phụ huynh → 0, không lỗi
    assert.equal(await notifyStudentParents((await fx.user()).id, { type: "graded", title: "T", body: "B" }), 0);
  });
  test("sweepPush: chỉ gửi mục đến hạn, mỗi máy một tin, badge = số chưa đọc, token hỏng bị xoá, đánh dấu sentAt", async () => {
    const a = await family();
    await registerDevice(a.parent.id, "ExponentPushToken[ok-1]", "android", "1.1.0");
    await registerDevice(a.parent.id, "ExponentPushToken[dead-1]", "ios", null);
    await rejects(registerDevice(a.parent.id, "abc", "ios", null), "VALIDATION");
    await notifyParents([a.parent.id], a.child.id, { type: "announcement", title: "Đến hạn", body: "B", now: vn("2026-12-09T20:00:00") });
    await notifyParents([a.parent.id], a.child.id, { type: "announcement", title: "Chưa đến", body: "B", now: vn("2026-12-09T22:00:00") });
    sent = [];
    const r = await sweepPush(vn("2026-12-09T20:30:00"), [a.parent.id]);
    assert.equal(r.notifications, 1); // chỉ quét thông báo của phụ huynh này (file test khác chạy song song)
    assert.equal(r.pushed, 1);
    assert.equal(r.removedDevices, 1);
    const msgs = sent.flat();
    assert.equal(msgs.length, 2); // một tin cho mỗi máy của phụ huynh này
    assert.equal(msgs[0].title, "Đến hạn");
    assert.equal(msgs[0].badge, 2); // cả 2 thông báo chưa đọc
    assert.equal(await prisma.parentDevice.count({ where: { parentId: a.parent.id } }), 1);
    const rows = await notifs(a.parent.id);
    assert.ok(rows[0].sentAt && !rows[1].sentAt);
    // Sáng hôm sau mục thứ hai được gửi
    sent = [];
    await sweepPush(vn("2026-12-10T07:16:00"), [a.parent.id]);
    assert.deepEqual(sent.flat().map((m) => m.title), ["Chưa đến"]);
    // Gửi lỗi mạng → không đánh dấu, ghi pushError, lần sau thử lại
    await notifyParents([a.parent.id], null, { type: "schedule", title: "Lỗi", body: "B", now: vn("2026-12-10T07:20:00") });
    configurePush({ transport: async () => { throw new Error("ECONNRESET"); } });
    await sweepPush(vn("2026-12-10T07:21:00"), [a.parent.id]);
    const failed = (await notifs(a.parent.id)).at(-1)!;
    assert.equal(failed.sentAt, null);
    assert.match(failed.pushError ?? "", /ECONNRESET/);
    sent = [];
    configurePush({ transport: async (msgs) => (sent.push(msgs), msgs.map(() => ({ status: "ok" as const }))) });
    await sweepPush(vn("2026-12-10T07:22:00"), [a.parent.id]);
    assert.deepEqual(sent.flat().map((m) => m.title), ["Lỗi"]);
  });
  test("trung tâm thông báo: phân trang, đánh dấu đã đọc theo id / tất cả, đếm chưa đọc", async () => {
    const a = await family();
    for (let i = 0; i < 5; i++) await notifyParents([a.parent.id], null, { type: "graded", title: `T${i}`, body: "B", now: new Date(NOW.getTime() + i * 1000) });
    const p1 = await listNotifications(a.parent.id, undefined, 2);
    assert.deepEqual(p1.items.map((i) => i.title), ["T4", "T3"]);
    const p2 = await listNotifications(a.parent.id, p1.nextBefore!, 2);
    assert.deepEqual(p2.items.map((i) => i.title), ["T2", "T1"]);
    const p3 = await listNotifications(a.parent.id, p2.nextBefore!, 2);
    assert.equal(p3.nextBefore, null);
    await markNotificationsRead(a.parent.id, [p1.items[0].id]);
    assert.equal((await unreadCounts(a.parent.id)).notifications, 4);
    await markNotificationsRead(a.parent.id, "all");
    assert.equal((await unreadCounts(a.parent.id)).notifications, 0);
    // Route
    const res = await notificationsGET(req("/api/m/v1/notifications", { token: a.token }));
    S.notificationsResponse.parse(await res.json());
    const rr = await notificationsReadPOST(req("/api/m/v1/notifications/read", { method: "POST", token: a.token, body: JSON.stringify({ ids: "all" }) }));
    assert.equal(rr.status, 200);
    const dv = await devicesPOST(req("/api/m/v1/devices", { method: "POST", token: a.token, body: JSON.stringify({ expoToken: "ExponentPushToken[r1]", platform: "android" }) }));
    assert.equal(dv.status, 200);
    assert.equal((await devicesPOST(req("/api/m/v1/devices", { method: "POST", token: a.token, body: JSON.stringify({ expoToken: "x", platform: "tv" }) }))).status, 400);
    assert.equal((await devicesDELETE(req("/api/m/v1/devices", { method: "DELETE", token: a.token, body: JSON.stringify({ expoToken: "ExponentPushToken[r1]" }) }))).status, 200);
    assert.equal(await prisma.parentDevice.count({ where: { parentId: a.parent.id } }), 0);
    // Token của phụ huynh khác trên cùng máy → chuyển sang tài khoản mới
    const b = await family();
    await registerDevice(a.parent.id, "ExponentPushToken[shared]", "ios", null);
    await registerDevice(b.parent.id, "ExponentPushToken[shared]", "ios", null);
    assert.equal((await prisma.parentDevice.findUnique({ where: { expoToken: "ExponentPushToken[shared]" } }))?.parentId, b.parent.id);
  });
});

describe("điểm móc nghiệp vụ", () => {
  test("điểm danh: chỉ báo dòng vừa đổi sang muộn / nghỉ; lưu lại y nguyên hay chỉ sửa ghi chú → không báo lại; có mặt → không báo", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id });
    const b = await family({ classId: cls.id });
    const t = a.teacher;
    const now = vn("2026-12-09T20:00:00");
    const save = (rows: { studentId: string; status: "PRESENT" | "LATE" | "ABSENT_EXCUSED" | "ABSENT_UNEXCUSED"; note?: string }[]) =>
      saveAttendance({ classId: cls.id, day: "2026-12-09", rows, userId: t.id }, now);
    await save([{ studentId: a.child.id, status: "LATE", note: "15 phút" }, { studentId: b.child.id, status: "PRESENT" }]);
    let ra = await notifs(a.parent.id);
    assert.equal(ra.length, 1);
    assert.match(ra[0].title, /đi muộn · Thứ 4, 09\/12/);
    assert.equal(ra[0].body, "Thầy ghi: 15 phút");
    assert.equal((await notifs(b.parent.id)).length, 0);
    await save([{ studentId: a.child.id, status: "LATE", note: "20 phút" }, { studentId: b.child.id, status: "PRESENT" }]);
    assert.equal((await notifs(a.parent.id)).length, 1);
    await save([{ studentId: a.child.id, status: "ABSENT_UNEXCUSED" }, { studentId: b.child.id, status: "PRESENT" }]);
    ra = await notifs(a.parent.id);
    assert.equal(ra.length, 2);
    // hai bản ghi có thể cùng mili-giây → tìm theo nội dung thay vì thứ tự
    const late = ra.find((r) => /đi muộn/.test(r.title))!;
    const absent = ra.find((r) => /chưa đến lớp/.test(r.title))!; // Đợt 4: lời hỏi ấm, 3 nút trong app
    assert.ok(late && absent, JSON.stringify(ra.map((r) => r.title)));
    assert.equal(absent.silent, false);
    assert.equal(late.silent, true); // đi muộn chỉ ghi trong app
  });
  test("bài web: báo điểm khi không còn tự luận chờ chấm; chấm lại đổi điểm → báo lại; chưa nộp → im", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id });
    const { test: tt } = await fx.homeworkTest({ classIds: [cls.id] }); // gắn lớp để không lọt sang bộ test khác chạy song song
    const at = await fx.attempt(tt.id, a.child.id, 8.5, NOW);
    await notifyTestGraded(at.id, NOW);
    let rows = await notifs(a.parent.id);
    assert.equal(rows.length, 1);
    assert.match(rows[0].title, /8,5 điểm/);
    await notifyTestGraded(at.id, NOW); // cùng điểm → không trùng
    assert.equal((await notifs(a.parent.id)).length, 1);
    await prisma.studentAttempt.update({ where: { id: at.id }, data: { score: 9 } });
    await notifyTestGraded(at.id, NOW);
    rows = await notifs(a.parent.id);
    assert.equal(rows.length, 2);
    assert.match(rows[1].title, /9 điểm/);
    const pending = await fx.attempt(tt.id, a.child.id, null, null);
    await notifyTestGraded(pending.id, NOW);
    assert.equal((await notifs(a.parent.id)).length, 2);
  });
  test("bài tập về nhà: đạt / chưa đạt kèm nhận xét", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id });
    const lesson = await fx.homeworkLesson({ classIds: [cls.id] });
    await notifyHomeworkGraded({ userId: a.child.id, lessonId: lesson.id, status: "UNSATISFACTORY", feedback: "Thiếu câu 3" }, NOW);
    const rows = await notifs(a.parent.id);
    assert.equal(rows.length, 1);
    assert.match(rows[0].title, /Chưa đạt/);
    assert.equal(rows[0].body, "Thầy nhận xét: Thiếu câu 3");
  });
  test("nhắc hạn: bài có hạn ngày mai, con chưa làm → một lần; bài đã làm → không", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id });
    const soon = await fx.homeworkTest({ classIds: [cls.id], dueDate: vn("2026-12-10T21:00:00") });
    await prisma.lesson.update({ where: { id: soon.lesson.id }, data: { hasHomework: false } });
    const done = await fx.homeworkTest({ classIds: [cls.id], dueDate: vn("2026-12-10T22:00:00") });
    await prisma.lesson.update({ where: { id: done.lesson.id }, data: { hasHomework: false } });
    await fx.attempt(done.test.id, a.child.id, 7, NOW);
    const n = await sendDueSoonReminders(NOW);
    assert.ok(n >= 1);
    const rows = (await notifs(a.parent.id)).filter((r) => r.type === "due_soon");
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].data, { screen: "test", id: soon.test.id });
    assert.match(rows[0].body, /21:00 ngày mai/);
    await sendDueSoonReminders(NOW);
    assert.equal((await notifs(a.parent.id)).filter((r) => r.type === "due_soon").length, 1);
  });
});

describe("xin nghỉ", () => {
  test("ngày được xin: có buổi tại lớp, trong 30 ngày, hôm nay chỉ khi chưa vào học, không phải ngày nghỉ", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id });
    await schedule(cls.id, a.teacher.id);
    await createOverride({ classIds: [cls.id], day: "2026-12-11", kind: "CANCELLED", createdById: a.teacher.id }, NOW);
    const before = await allowedLeaveDays(a.child.id, vn("2026-12-09T18:00:00"));
    assert.equal(before[0], "2026-12-09"); // chưa vào học
    const after20 = await allowedLeaveDays(a.child.id, vn("2026-12-09T20:00:00"));
    assert.equal(after20[0], "2026-12-14"); // T6 11 nghỉ → T2 14
    assert.ok(!after20.includes("2026-12-11"));
    assert.ok(after20.every((d) => d <= "2027-01-08"));
    assert.deepEqual(await allowedLeaveDays(null, NOW), []);
  });
  test("gửi đơn → thầy có chuông; trùng ngày → từ chối; rút đơn; duyệt → phụ huynh được báo ngay; điền sẵn điểm danh", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id });
    await schedule(cls.id, a.teacher.id);
    const base = { parentId: a.parent.id, studentId: a.child.id, childName: a.child.name! };
    await rejects(createLeave({ ...base, day: "2026-12-13", reason: "Con ốm", note: null }, NOW), "VALIDATION", /không có buổi/); // CN
    await rejects(createLeave({ ...base, day: "2026-12-14", reason: "Khác lạ", note: null }, NOW), "VALIDATION");
    const l = await createLeave({ ...base, day: "2026-12-14", reason: "Con ốm", note: "Sốt" }, NOW);
    assert.equal(l.status, "PENDING");
    await rejects(createLeave({ ...base, day: "2026-12-14", reason: "Con ốm", note: null }, NOW), "VALIDATION", /đã có đơn/);
    const bell = await prisma.notification.findFirst({ where: { userId: a.teacher.id, link: "/teacher/attendance?tab=leaves" }, orderBy: { createdAt: "desc" } });
    assert.match(bell?.message ?? "", /xin nghỉ Thứ 2, 14\/12 \(Con ốm: Sốt\)/);
    assert.ok((await listLeavesForTeacher(NOW)).some((x) => x.id === l.id && x.parent.relation === "Mẹ"));
    await cancelLeave(a.parent.id, a.child.id, l.id);
    await rejects(cancelLeave(a.parent.id, a.child.id, l.id), "NOT_FOUND");
    // Gửi lại cùng ngày sau khi rút → dùng lại dòng cũ
    const l2 = await createLeave({ ...base, day: "2026-12-14", reason: "Việc gia đình", note: null }, NOW);
    assert.equal(l2.id, l.id);
    await decideLeave(l2.id, "APPROVED", "Nhớ xem bài ở nhà", a.teacher.id, vn("2026-12-09T22:00:00"));
    const rows = await notifs(a.parent.id);
    const leaveN = rows.find((r) => r.type === "leave")!;
    assert.match(leaveN.title, /đồng ý/);
    assert.equal(leaveN.sendAfter.toISOString(), vn("2026-12-09T22:00:00").toISOString()); // immediate
    await assert.rejects(decideLeave(l2.id, "REJECTED", null, a.teacher.id), /không còn chờ/);
    const pre = await leavesOnDay([a.child.id], "2026-12-14");
    assert.equal(pre.get(a.child.id)?.status, "APPROVED");
    // Route
    const g = await leavesGET(req(`/api/m/v1/children/${a.child.id}/leaves`, { token: a.token }), params(a.child.id));
    const gj = S.leavesResponse.parse(await g.json());
    assert.equal(gj.items.length, 1);
    assert.deepEqual(gj.reasons, ["Con ốm", "Việc gia đình", "Lý do khác"]);
    const bad = await leavesPOST(req(`/api/m/v1/children/${a.child.id}/leaves`, { method: "POST", token: a.token, body: JSON.stringify({ day: "2026-12-14", reason: "Con ốm" }) }), params(a.child.id));
    assert.equal(bad.status, 400); // đã có đơn duyệt
    const other = await family();
    const forbidden = await leavesPOST(req(`/api/m/v1/children/${a.child.id}/leaves`, { method: "POST", token: other.token, body: JSON.stringify({ day: "2026-12-16", reason: "Con ốm" }) }), params(a.child.id));
    assert.equal(forbidden.status, 404);
    const del = await leaveDELETE(req(`/api/m/v1/children/${a.child.id}/leaves/${l2.id}`, { method: "DELETE", token: a.token }), params2(a.child.id, l2.id));
    assert.equal(del.status, 404); // đã duyệt, không rút được
  });
});

describe("nghỉ / học bù", () => {
  test("tạo cho mọi lớp hoặc một lớp; học bù cần giờ hợp lệ; báo phụ huynh khi trong 14 ngày; app thấy trong schedule", async () => {
    const c1 = await fx.cls();
    const c2 = await fx.cls();
    const a = await family({ classId: c1.id });
    await schedule(c1.id, a.teacher.id);
    await assert.rejects(createOverride({ classIds: [c1.id], day: "2026-12-12", kind: "EXTRA", startTime: "14:00", endTime: "13:00", createdById: a.teacher.id }, NOW), /sau giờ bắt đầu/);
    await assert.rejects(createOverride({ classIds: [c1.id], day: "2026-12-1", kind: "CANCELLED", createdById: a.teacher.id }, NOW), /Ngày/);
    assert.equal(await createOverride({ classIds: [c1.id, c2.id], day: "2026-12-11", kind: "CANCELLED", note: "Thầy bận", createdById: a.teacher.id }, NOW), 2);
    await createOverride({ classIds: [c1.id], day: "2026-12-12", kind: "EXTRA", startTime: "14:00", endTime: "16:00", createdById: a.teacher.id }, NOW);
    await createOverride({ classIds: [c1.id], day: "2027-01-20", kind: "CANCELLED", createdById: a.teacher.id }, NOW); // xa → không báo
    const rows = (await notifs(a.parent.id)).filter((r) => r.type === "schedule");
    assert.equal(rows.length, 2);
    assert.match(rows[0].title, /Lớp nghỉ Thứ 6, 11\/12/);
    assert.match(rows[1].title, /Học bù Thứ 7, 12\/12, 14:00 đến 16:00/);
    const sch = await childSchedule(a.child.id, vn("2026-12-09T21:30:00"), null);
    assert.equal(sch.overrides.length, 3);
    assert.equal(sch.next?.date, "2026-12-12");
    S.schedule.parse(sch);
    const list = await listOverridesForTeacher(null, NOW);
    assert.ok(list.filter((o) => o.classId === c1.id).length >= 2);
    await deleteOverride(list.find((o) => o.classId === c2.id)!.id);
    assert.equal((await listOverridesForTeacher(c2.id, NOW)).length, 0);
  });
});

describe("thông báo thầy soạn", () => {
  test("phạm vi lớp / mọi lớp, một thông báo ghim mỗi phạm vi, đếm đã xem, xoá mềm", async () => {
    const c1 = await fx.cls();
    const c2 = await fx.cls();
    const a = await family({ classId: c1.id });
    const b = await family({ classId: c2.id });
    assert.deepEqual((await parentIdsOfClass(c1.id)).sort(), [a.parent.id]);
    await assert.rejects(createAnnouncement({ title: " ", body: "x", classId: null, pinned: false, createdById: a.teacher.id }), /tiêu đề/);
    const T = (x: string) => `${fx.tag} ${x}`;
    const all = await createAnnouncement({ title: T("Nghỉ Tết"), body: "Từ 25/01", classId: null, pinned: true, createdById: a.teacher.id }, NOW);
    const only1 = await createAnnouncement({ title: T("Lớp 1 thi"), body: "Thứ 6", classId: c1.id, pinned: false, createdById: a.teacher.id }, NOW);
    const all2 = await createAnnouncement({ title: T("Lịch mới"), body: "…", classId: null, pinned: true, createdById: a.teacher.id }, new Date(NOW.getTime() + 1000));
    assert.equal((await prisma.announcement.findUnique({ where: { id: all.id } }))?.pinned, false); // ghim mới thay ghim cũ
    assert.equal((await notifs(a.parent.id)).filter((r) => r.type === "announcement").length, 3);
    assert.equal((await notifs(b.parent.id)).filter((r) => r.type === "announcement").length, 2);
    const mine = (xs: { title: string }[]) => xs.filter((x) => x.title.startsWith(fx.tag)).map((x) => x.title.slice(fx.tag.length + 1));
    const forA = await listAnnouncementsForParent(a.parent.id);
    assert.deepEqual(mine(forA), ["Lịch mới", "Lớp 1 thi", "Nghỉ Tết"]);
    assert.ok(!(await listAnnouncementsForParent(b.parent.id)).some((x) => x.id === only1.id));
    await markAnnouncementRead(a.parent.id, only1.id);
    await markAnnouncementRead(a.parent.id, only1.id); // lần 2 không lỗi
    const teacherList = await listAnnouncementsForTeacher();
    const row = teacherList.find((x) => x.id === only1.id)!;
    assert.equal(row.readCount, 1);
    assert.equal(row.parentCount, 1);
    await updateAnnouncement(only1.id, { title: T("Lớp 1 thi (sửa)"), body: "Thứ 6", pinned: true });
    await deleteAnnouncement(all2.id);
    assert.ok(!(await listAnnouncementsForParent(a.parent.id)).some((x) => x.id === all2.id));
    await rejects(markAnnouncementRead(a.parent.id, all2.id), "NOT_FOUND");
    const res = await announcementsGET(req("/api/m/v1/announcements", { token: a.token }));
    const j = S.announcementsResponse.parse(await res.json());
    assert.equal(mine(j.items)[0], "Lớp 1 thi (sửa)"); // ghim của lớp lên đầu
  });
});

describe("nhận xét", () => {
  test("trong 7 ngày thì sửa bản cũ, sau đó tạo bản mới; báo phụ huynh; route", async () => {
    const a = await family();
    await assert.rejects(saveRemark({ studentId: a.child.id, period: "2026-13", content: "x", teacherId: a.teacher.id }), /Tháng/);
    const r1 = await saveRemark({ studentId: a.child.id, period: "2026-12", content: "Tiến bộ", teacherId: a.teacher.id }, NOW);
    const r2 = await saveRemark({ studentId: a.child.id, period: "2026-12", content: "Tiến bộ rõ", teacherId: a.teacher.id }, new Date(NOW.getTime() + 86_400_000));
    assert.equal(r2.id, r1.id);
    const r3 = await saveRemark({ studentId: a.child.id, period: "2026-12", content: "Cuối tháng", teacherId: a.teacher.id }, new Date(NOW.getTime() + 10 * 86_400_000));
    assert.notEqual(r3.id, r1.id);
    const list = await listRemarksForChild(a.child.id);
    assert.deepEqual(list.map((x) => x.content), ["Cuối tháng", "Tiến bộ rõ"]);
    assert.equal((await notifs(a.parent.id)).filter((r) => r.type === "remark").length, 3);
    const res = await remarksGET(req(`/api/m/v1/children/${a.child.id}/remarks`, { token: a.token }), params(a.child.id));
    assert.equal(S.remarksResponse.parse(await res.json()).items.length, 2);
  });
});

describe("học phí", () => {
  test("trạng thái thuần", () => {
    assert.equal(feeStatus({ amount: 100, paidAmount: 100, dueDay: "2026-12-01" }, "2026-12-09"), "paid");
    assert.equal(feeStatus({ amount: 100, paidAmount: 0, dueDay: "2026-12-08" }, "2026-12-09"), "overdue");
    assert.equal(feeStatus({ amount: 100, paidAmount: 0, dueDay: "2026-12-12" }, "2026-12-09"), "due_soon");
    assert.equal(feeStatus({ amount: 100, paidAmount: 0, dueDay: "2026-12-13" }, "2026-12-09"), "unpaid");
    assert.equal(feeStatus({ amount: 100, paidAmount: 0, dueDay: null }, "2026-12-09"), "unpaid");
  });
  test("đặt phí cả lớp → báo; đổi số tiền → báo lại; chỉ sửa ghi chú → im; đã đóng → cảm ơn; nhắc trước hạn một lần", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id });
    const b = await family({ classId: cls.id });
    const ids = [a.child.id, b.child.id];
    await assert.rejects(setFees({ studentIds: ids, month: "2026-12", amount: 0, dueDay: null, note: null, teacherId: a.teacher.id }), /Số tiền/);
    assert.equal(await setFees({ studentIds: ids, month: "2026-12", amount: 1_500_000, dueDay: "2026-12-12", note: null, teacherId: a.teacher.id }, NOW), 2);
    assert.equal(await setFees({ studentIds: ids, month: "2026-12", amount: 1_500_000, dueDay: "2026-12-12", note: "Chuyển khoản", teacherId: a.teacher.id }, NOW), 0);
    assert.equal(await setFees({ studentIds: [a.child.id], month: "2026-12", amount: 1_200_000, dueDay: "2026-12-12", note: null, teacherId: a.teacher.id }, new Date(NOW.getTime() + 1000)), 1);
    let fa = (await notifs(a.parent.id)).filter((r) => r.type === "fee");
    assert.equal(fa.length, 2);
    assert.match(fa[1].title, /1\.200\.000 ₫/);
    const table = await listClassFees(cls.id, "2026-12", NOW);
    assert.equal(table.length, 2);
    assert.equal(table.find((r) => r.studentId === a.child.id)?.fee?.status, "due_soon");
    assert.equal(await sendFeeReminders(NOW), 2);
    assert.equal(await sendFeeReminders(NOW), 0);
    const feeA = table.find((r) => r.studentId === a.child.id)!.fee!;
    await markFeePaid(feeA.id, true, a.teacher.id, new Date(NOW.getTime() + 2000));
    const mine = await listFeesForChild(a.child.id, NOW);
    assert.equal(mine[0].status, "paid");
    fa = (await notifs(a.parent.id)).filter((r) => r.type === "fee");
    assert.match(fa.at(-1)!.title, /Đã nhận học phí/);
    await markFeePaid(feeA.id, false, a.teacher.id, NOW);
    assert.equal((await listFeesForChild(a.child.id, NOW))[0].status, "due_soon");
    const res = await feesGET(req(`/api/m/v1/children/${a.child.id}/fees`, { token: a.token }), params(a.child.id));
    const j = S.feesResponse.parse(await res.json());
    assert.equal(j.unpaidTotal, 1_200_000);
  });
});

describe("nhắn tin", () => {
  test("phụ huynh gửi → thầy có chuông + chưa đọc; thầy trả lời → push ngay; đọc xoá đếm; phân trang; route + giới hạn", async () => {
    resetRateLimitsForTests();
    const a = await family();
    await rejects(sendFromParent(a.parent.id, "Mẹ An", "   ", NOW), "VALIDATION");
    await sendFromParent(a.parent.id, "Mẹ An", "Thầy ơi, mai con nghỉ được không?", NOW);
    const threads = await listThreadsForTeacher();
    const th = threads.find((t) => t.parentId === a.parent.id)!;
    assert.equal(th.unread, 1);
    assert.equal(th.children[0].relation, "Mẹ");
    assert.ok(await prisma.notification.findFirst({ where: { userId: a.teacher.id, link: `/teacher/messages?thread=${th.id}` } }));
    await sendFromTeacher(th.id, a.teacher.id, "Được em nhé", vn("2026-12-09T23:00:00"));
    const un = await unreadCounts(a.parent.id);
    assert.equal(un.messages, 1);
    const pushRow = (await notifs(a.parent.id)).find((r) => r.type === "message")!;
    assert.equal(pushRow.sendAfter.toISOString(), vn("2026-12-09T23:00:00").toISOString());
    await markReadByParent(a.parent.id);
    assert.equal((await unreadCounts(a.parent.id)).messages, 0);
    await markReadByTeacher(th.id);
    assert.equal((await listThreadsForTeacher()).find((t) => t.id === th.id)?.unread, 0);
    for (let i = 0; i < 3; i++) await sendFromParent(a.parent.id, "Mẹ An", `Tin ${i}`, new Date(NOW.getTime() + 4 * 3_600_000 + i * 1000));
    const p1 = await listMessages(th.id, undefined, 2);
    assert.deepEqual(p1.items.map((m) => m.text), ["Tin 2", "Tin 1"]);
    const p2 = await listMessages(th.id, p1.nextBefore!, 10);
    assert.equal(p2.items[0].text, "Tin 0");
    assert.equal(p2.nextBefore, null);
    // Route
    const g = await messagesGET(req("/api/m/v1/messages", { token: a.token }));
    S.messagesResponse.parse(await g.json());
    const s = await messagesPOST(req("/api/m/v1/messages", { method: "POST", token: a.token, body: JSON.stringify({ text: "Qua route" }) }));
    assert.equal(s.status, 201);
    S.messageSendResponse.parse(await s.json());
    const rd = await messagesReadPOST(req("/api/m/v1/messages/read", { method: "POST", token: a.token }));
    assert.equal(rd.status, 200);
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await messagesPOST(req("/api/m/v1/messages", { method: "POST", token: a.token, body: JSON.stringify({ text: `spam ${i}` }) }))).status;
    assert.equal(last, 429);
    resetRateLimitsForTests();
    // Phụ huynh chưa nhắn gì vẫn có luồng rỗng
    const b = await family();
    const th2 = await ensureThread(b.parent.id);
    assert.equal((await listMessages(th2.id, undefined)).items.length, 0);
  });
});

describe("tổng quan + route gộp", () => {
  test("summary có remark / announcement / fee / unread / cần chú ý học phí & đơn chờ; /me có unread; attendance có leaves + overrides; history 6 tháng; cron cần khoá", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id });
    await schedule(cls.id, a.teacher.id);
    await saveRemark({ studentId: a.child.id, period: "2026-12", content: "Chăm", teacherId: a.teacher.id }, NOW);
    const ann = await createAnnouncement({ title: `${fx.tag} Chung`, body: "…", classId: null, pinned: true, createdById: a.teacher.id }, new Date(NOW.getTime() + 5000));
    await setFees({ studentIds: [a.child.id], month: "2026-12", amount: 1_000_000, dueDay: "2026-12-05", note: null, teacherId: a.teacher.id }, NOW);
    await createLeave({ parentId: a.parent.id, studentId: a.child.id, childName: a.child.name!, day: "2026-12-14", reason: "Con ốm", note: null }, NOW);
    await createOverride({ classIds: [cls.id], day: "2026-12-16", kind: "CANCELLED", createdById: a.teacher.id }, NOW);
    const child = await requireChild(a.parent.id, a.child.id);
    const sum = await childSummary(child, NOW, null, a.parent.id);
    S.summaryResponse.parse({ ...sum, serverTime: NOW.toISOString() });
    assert.equal(sum.remark?.content, "Chăm");
    assert.equal(sum.announcement?.id, ann.id);
    assert.equal(sum.fee?.status, "overdue");
    assert.ok(sum.unread.notifications >= 3);
    assert.ok(sum.attention.some((x) => x.type === "fee_overdue" && x.level === "red"));
    assert.ok(sum.attention.some((x) => x.type === "leave_pending"));
    const sres = await summaryGET(req(`/api/m/v1/children/${a.child.id}/summary`, { token: a.token }), params(a.child.id));
    assert.equal(sres.status, 200);
    const me = S.meResponse.parse(await (await meGET(req("/api/m/v1/me", { token: a.token }))).json());
    assert.ok((me.unread?.notifications ?? 0) >= 3);
    const att = S.attendanceResponse.parse(await (await attendanceGET(req(`/api/m/v1/children/${a.child.id}/attendance?month=2026-12`, { token: a.token }), params(a.child.id))).json());
    assert.equal(att.leaves.length, 1);
    assert.equal(att.schedule.overrides.length, 1);
    // Tháng sau xem được (lịch), tháng sau nữa thì không
    const vn = new Date(Date.now() + 7 * 3600_000);
    const ahead = (n: number) => new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth() + n, 1)).toISOString().slice(0, 7);
    assert.equal((await attendanceGET(req(`/api/m/v1/children/${a.child.id}/attendance?month=${ahead(1)}`, { token: a.token }), params(a.child.id))).status, 200);
    assert.equal((await attendanceGET(req(`/api/m/v1/children/${a.child.id}/attendance?month=${ahead(2)}`, { token: a.token }), params(a.child.id))).status, 400);
    const hist = await childAttendanceHistory(a.child.id, NOW);
    assert.deepEqual(hist.map((m) => m.month), ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    S.attendanceHistoryResponse.parse(await (await historyGET(req(`/api/m/v1/children/${a.child.id}/attendance/history`, { token: a.token }), params(a.child.id))).json());
    const prev = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "s3cret";
    assert.equal((await cronGET(new Request("http://localhost/api/cron/parent-push?key=wrong"))).status, 403);
    const ok = await cronGET(new Request("http://localhost/api/cron/parent-push?key=s3cret"));
    assert.equal(ok.status, 200);
    delete process.env.CRON_SECRET;
    assert.equal((await cronGET(new Request("http://localhost/api/cron/parent-push?key=s3cret"))).status, 403);
    if (prev !== undefined) process.env.CRON_SECRET = prev;
  });
});
