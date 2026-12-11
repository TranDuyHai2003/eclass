/**
 * App phụ huynh Đợt 4 (docs/ai-reviews/parent-app/PLAN-dot4.md): chính sách push 3 mức + hạn mức tuần, xưng hô,
 * vắng không phép → giải thích tự có phép, đón con (về muộn, trả lời, con tự bấm), bản tin tuần, học phí (CK, QR, báo đã chuyển,
 * ẩn theo phụ huynh), xu lần đầu liên kết, cấu hình tài khoản nhận.
 */
import { test, describe, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { createLinkCode } from "@/lib/parent/link-code";
import { linkByCode, setCanViewBilling } from "@/lib/parent/links";
import { createParent } from "@/lib/parent/account";
import { normalizeParentAppConfig, bankOf } from "@/lib/parent/app-config-shared";
import { createSession } from "@/lib/parent-api/session";
import { resetRateLimitsForTests } from "@/lib/parent-api/rate-limit";
import { requireChild } from "@/lib/parent-api/children";
import { childSummary } from "@/lib/parent-api/summary";
import { saveAttendance, saveSchedule } from "@/lib/attendance/save";
import { pronouns, cap } from "@/shared/pronouns";
import { DEFAULT_PUSH, WEEKLY_PUSH_QUOTA, notifyParents, notifyStudentParents, weekStartOf } from "@/lib/parent-app/notify";
import { configurePush, sweepPush, type PushMessage } from "@/lib/parent-app/push";
import { createLeave, decideLeave, explainAbsence } from "@/lib/parent-app/leaves";
import { createPickupNotice, deletePickupNotice, pickupForParent, pickupReplies, pickupToday, replyPickup, studentPickupPing, studentPickupState, todayOfflineSession } from "@/lib/parent-app/pickup";
import { buildDigest, composeDigest, isDigestTime, sendWeeklyDigests } from "@/lib/parent-app/digest";
import { claimFee, listFeesForChild, qrUrl, sendFeeReminders, setFees, transferContent } from "@/lib/parent-app/fees";
import { POINTS } from "@/lib/points/config";
import * as S from "@/shared/parent-api";
import { createFixture, disconnect } from "./helpers/fixtures";
import { vnDay } from "@/shared/vn-date";
import { POST as explainPOST } from "@/app/api/m/v1/children/[id]/attendance/explain/route";
import { GET as feesGET } from "@/app/api/m/v1/children/[id]/fees/route";
import { POST as claimPOST } from "@/app/api/m/v1/children/[id]/fees/[feeId]/claim/route";
import { GET as pickupGET } from "@/app/api/m/v1/pickup/[id]/route";
import { POST as pickupReplyPOST } from "@/app/api/m/v1/pickup/[id]/reply/route";
import { GET as summaryGET } from "@/app/api/m/v1/children/[id]/summary/route";

const fx = createFixture();
const phones: string[] = [];
let pn = 0;
const nextPhone = () => {
  const p = `09${String(Date.now() % 1_000_000).padStart(6, "0")}${String(++pn).padStart(2, "0")}`;
  phones.push(p);
  return p;
};
const startedAt = new Date();
let sent: PushMessage[][] = [];
before(async () => {
  configurePush({ transport: async (msgs) => (sent.push(msgs), msgs.map(() => ({ status: "ok" as const }))), resetThrottle: true, autoSweep: false });
});
after(async () => {
  configurePush({ transport: null, autoSweep: true });
  await prisma.parent.deleteMany({ where: { phone: { in: phones } } });
  await prisma.notification.deleteMany({ where: { createdAt: { gte: startedAt }, type: "SYSTEM", OR: [{ link: { startsWith: "/teacher/attendance" } }, { link: { startsWith: "/teacher/fees" } }] } });
  await fx.cleanup();
  await disconnect();
});
const rejects = (p: Promise<unknown>, code: string, re?: RegExp) => assert.rejects(p, (e: unknown) => e instanceof ParentError && e.code === code && (!re || re.test(e.message)));
const vn = (s: string) => new Date(`${s}+07:00`);
const NOW = vn("2026-12-09T20:00:00"); // Thứ 4, trong giờ học 19:00–21:00
async function family(opts: { classId?: string | null; relation?: S.Child["relation"]; name?: string } = {}) {
  const t = await fx.user({ role: "TEACHER" });
  const s = await fx.user({ classId: opts.classId ?? null });
  // Khối ADVANCED: khoá chung khối BASIC do file test khác tạo / xoá song song không lọt vào bài của con (xem tests/parent-api.test.ts)
  await prisma.user.update({ where: { id: s.id }, data: { level: "ADVANCED" } });
  if (opts.name) await prisma.user.update({ where: { id: s.id }, data: { name: opts.name } });
  const p = await prisma.$transaction((tx) => createParent(tx, { name: "Phụ huynh", phone: nextPhone(), password: "matkhau123" }));
  await linkByCode(p.id, (await createLinkCode(s.id, t.id)).code, (opts.relation ?? "Mẹ") as "Mẹ");
  const token = await createSession(p.id, {});
  return { parent: p, child: { ...s, name: opts.name ?? s.name }, token, teacher: t };
}
const req = (path: string, init: RequestInit & { token?: string } = {}) =>
  new Request(`http://localhost${path}`, { ...init, headers: { "content-type": "application/json", ...(init.token ? { authorization: `Bearer ${init.token}` } : {}) } });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const notifs = (parentId: string) => prisma.parentNotification.findMany({ where: { parentId }, orderBy: { createdAt: "asc" } });
const schedule = (classId: string, userId: string) =>
  saveSchedule({ classId, userId, items: [1, 3, 5].map((weekday) => ({ weekday, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" as const })) });

describe("xưng hô", () => {
  test("theo quan hệ; ông bà là senior", () => {
    assert.deepEqual(pronouns("Mẹ"), { you: "chị", me: "em", senior: false });
    assert.deepEqual(pronouns("Bố"), { you: "anh", me: "em", senior: false });
    assert.deepEqual(pronouns("Bà"), { you: "bà", me: "cháu", senior: true });
    assert.equal(pronouns("Ông").you, "ông");
    assert.equal(pronouns("Người giám hộ").you, "cô chú");
    assert.equal(pronouns(null).me, "cháu");
    assert.equal(cap("chị"), "Chị");
  });
});

describe("chính sách push (Luật 2)", () => {
  test("mức mặc định: thường ngày im lặng, thầy nhắn / đơn / đón con ngay, thông báo chung / lịch / phí / bản tin trong hạn mức", () => {
    assert.equal(DEFAULT_PUSH.graded, "silent");
    assert.equal(DEFAULT_PUSH.attendance, "silent");
    assert.equal(DEFAULT_PUSH.message, "immediate");
    assert.equal(DEFAULT_PUSH.pickup, "immediate");
    assert.equal(DEFAULT_PUSH.announcement, "quota");
    assert.equal(DEFAULT_PUSH.digest, "quota");
    assert.equal(WEEKLY_PUSH_QUOTA, 3);
    assert.equal(weekStartOf(vn("2026-12-13T23:59:00")).toISOString(), vn("2026-12-07T00:00:00").toISOString()); // CN vẫn thuộc tuần từ T2 07/12
    assert.equal(weekStartOf(vn("2026-12-14T00:00:00")).toISOString(), vn("2026-12-14T00:00:00").toISOString());
  });
  test("im lặng: có trong app nhưng sweep không đẩy; hạn mức 3/tuần/phụ huynh; immediate không tính hạn mức; tuần mới reset", async () => {
    const a = await family();
    await notifyStudentParents(a.child.id, { type: "graded", title: "Điểm", body: "B", now: NOW });
    for (let i = 0; i < 5; i++) await notifyParents([a.parent.id], null, { type: "announcement", title: `TB${i}`, body: "B", now: new Date(NOW.getTime() + i * 1000) });
    await notifyParents([a.parent.id], null, { type: "message", title: "Thầy nhắn", body: "B", now: new Date(NOW.getTime() + 9000) });
    const rows = await notifs(a.parent.id);
    assert.equal(rows.length, 7);
    assert.deepEqual(rows.map((r) => r.silent), [true, false, false, false, true, true, false]);
    // Sweep chỉ đẩy 3 thông báo chung + tin nhắn
    await prisma.parentDevice.create({ data: { parentId: a.parent.id, expoToken: `ExponentPushToken[v4-${a.parent.id}]`, platform: "android" } });
    sent = [];
    await sweepPush(new Date(NOW.getTime() + 60_000), [a.parent.id]);
    const mine = sent.flat().filter((m) => m.to.includes(a.parent.id));
    assert.deepEqual(mine.map((m) => m.title).sort(), ["TB0", "TB1", "TB2", "Thầy nhắn"].sort());
    // Tuần sau lại được 3
    await notifyParents([a.parent.id], null, { type: "announcement", title: "Tuần sau", body: "B", now: vn("2026-12-14T09:00:00") });
    assert.equal((await notifs(a.parent.id)).at(-1)!.silent, false);
    // Phụ huynh khác không bị ảnh hưởng bởi hạn mức của a
    const b = await family();
    await notifyParents([b.parent.id], null, { type: "announcement", title: "B1", body: "B", now: NOW });
    assert.equal((await notifs(b.parent.id))[0].silent, false);
  });
  test("tiêu đề / nội dung theo quan hệ từng phụ huynh (hàm)", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id, relation: "Bà" });
    await notifyParents([{ parentId: a.parent.id, relation: "Bà" }], a.child.id, { type: "pickup", title: "T", body: (p) => `${cap(pronouns(p.relation).you)} ơi`, now: NOW });
    assert.equal((await notifs(a.parent.id))[0].body, "Bà ơi");
  });
});

describe("vắng không phép → hỏi ấm → tự có phép (Luật 3)", () => {
  test("điểm danh Vắng → push ngay, lời theo quan hệ, data.screen=absence; muộn im lặng", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id, relation: "Bố", name: "Nguyễn Văn An" });
    const b = await family({ classId: cls.id });
    await saveAttendance({ classId: cls.id, day: "2026-12-09", rows: [{ studentId: a.child.id, status: "ABSENT_UNEXCUSED" }, { studentId: b.child.id, status: "LATE" }], userId: a.teacher.id }, NOW);
    const ra = (await notifs(a.parent.id))[0];
    assert.equal(ra.title, "An chưa đến lớp Thứ 4, 09/12");
    assert.match(ra.body, /^Anh ơi, hôm nay thầy chưa thấy An ở lớp/);
    assert.equal(ra.silent, false);
    assert.equal(ra.sendAfter.toISOString(), NOW.toISOString());
    assert.deepEqual(ra.data, { screen: "absence", day: "2026-12-09" });
    assert.equal((await notifs(b.parent.id))[0].silent, true);
  });
  test("phụ huynh chọn lý do → đơn APPROVED, điểm danh thành có phép, chuông thầy; sai ngày / quá 7 ngày / không vắng → lỗi; route", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id });
    await saveAttendance({ classId: cls.id, day: "2026-12-09", rows: [{ studentId: a.child.id, status: "ABSENT_UNEXCUSED", note: "không báo" }], userId: a.teacher.id }, NOW);
    await saveAttendance({ classId: cls.id, day: "2026-11-30", rows: [{ studentId: a.child.id, status: "ABSENT_UNEXCUSED" }], userId: a.teacher.id }, NOW);
    const base = { parentId: a.parent.id, studentId: a.child.id, childName: a.child.name! };
    await rejects(explainAbsence({ ...base, day: "2026-12-07", reason: "Con ốm", note: null }, NOW), "NOT_FOUND", /không ghi vắng/);
    await rejects(explainAbsence({ ...base, day: "2026-11-30", reason: "Con ốm", note: null }, NOW), "VALIDATION", /quá 7 ngày/);
    await rejects(explainAbsence({ ...base, day: "2026-12-09", reason: "Lý do khác", note: null }, NOW), "VALIDATION");
    const l = await explainAbsence({ ...base, day: "2026-12-09", reason: "Con ốm", note: "Sốt nhẹ" }, NOW);
    assert.equal(l.status, "APPROVED");
    assert.equal(l.teacherNote, "Phụ huynh báo lý do sau buổi vắng");
    const att = await prisma.attendance.findFirst({ where: { studentId: a.child.id, session: { day: "2026-12-09" } } });
    assert.equal(att?.status, "ABSENT_EXCUSED");
    assert.equal(att?.note, "không báo"); // ghi chú thầy giữ nguyên
    const bell = await prisma.notification.findFirst({ where: { userId: a.teacher.id, link: "/teacher/attendance?day=2026-12-09" } });
    assert.match(bell?.message ?? "", /Con ốm — Sốt nhẹ. Đã tự ghi Nghỉ có phép/);
    await rejects(explainAbsence({ ...base, day: "2026-12-09", reason: "Việc gia đình", note: null }, NOW), "VALIDATION", /đã được ghi/);
    // Route: con của người khác → 404; thiếu lý do → 400
    resetRateLimitsForTests();
    const other = await family();
    assert.equal((await explainPOST(req(`/api/m/v1/children/${a.child.id}/attendance/explain`, { method: "POST", token: other.token, body: JSON.stringify({ day: "2026-12-09", reason: "Con ốm" }) }), params(a.child.id))).status, 404);
    assert.equal((await explainPOST(req(`/api/m/v1/children/${a.child.id}/attendance/explain`, { method: "POST", token: a.token, body: JSON.stringify({ day: "2026-12-09" }) }), params(a.child.id))).status, 400);
  });
  test("thầy duyệt đơn SAU khi đã điểm danh Vắng → điểm danh thành có phép", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id });
    await schedule(cls.id, a.teacher.id);
    const l = await createLeave({ parentId: a.parent.id, studentId: a.child.id, classId: cls.id, childName: a.child.name!, day: "2026-12-11", reason: "Con ốm", note: null }, NOW);
    await saveAttendance({ classId: cls.id, day: "2026-12-11", rows: [{ studentId: a.child.id, status: "ABSENT_UNEXCUSED" }], userId: a.teacher.id }, vn("2026-12-11T20:00:00"));
    await decideLeave(l.id, "APPROVED", null, a.teacher.id, vn("2026-12-11T21:00:00"));
    assert.equal((await prisma.attendance.findFirst({ where: { studentId: a.child.id, session: { day: "2026-12-11" } } }))?.status, "ABSENT_EXCUSED");
  });
});

describe("đón con êm ái", () => {
  test("buổi hôm nay: trong giờ hoặc ≤ 30 phút sau; báo về muộn một lần, trần 22:00; push ngay theo quan hệ; trả lời; xem; huỷ", async () => {
    const cls = await fx.cls(`${fx.tag} 12A`);
    const a = await family({ classId: cls.id, relation: "Mẹ", name: "Trần Thị Bình" });
    const b = await family({ classId: cls.id, relation: "Ông" });
    await schedule(cls.id, a.teacher.id);
    assert.equal(await todayOfflineSession(cls.id, vn("2026-12-09T18:59:00")), null);
    assert.ok(await todayOfflineSession(cls.id, vn("2026-12-09T21:29:00")));
    assert.equal(await todayOfflineSession(cls.id, vn("2026-12-09T21:31:00")), null);
    assert.equal(await todayOfflineSession(cls.id, vn("2026-12-10T20:00:00")), null); // T5 không có buổi
    const base = { classId: cls.id, note: null, teacherId: a.teacher.id };
    await assert.rejects(createPickupNotice({ ...base, minutes: 20 }, NOW), /10 hoặc 15/);
    await assert.rejects(createPickupNotice({ ...base, minutes: 10 }, vn("2026-12-10T20:00:00")), /không có buổi/);
    // Lớp tan 21:50 → +15 quá 22:00
    const late = await fx.cls();
    await saveSchedule({ classId: late.id, userId: a.teacher.id, items: [{ weekday: 3, startTime: "19:50", endTime: "21:50", mode: "OFFLINE" }] });
    await assert.rejects(createPickupNotice({ classId: late.id, minutes: 15, note: null, teacherId: a.teacher.id }, NOW), /quá 22:00/);
    const n = await createPickupNotice({ ...base, minutes: 10, note: "chữa nốt đề 12" }, NOW);
    assert.equal(n.endTime, "21:10");
    assert.equal(n.originalEndTime, "21:00");
    await assert.rejects(createPickupNotice({ ...base, minutes: 15 }, NOW), /một lần/);
    const ra = (await notifs(a.parent.id)).find((r) => r.type === "pickup")!;
    assert.equal(ra.title, `Lớp ${cls.name} về muộn 10 phút · tan 21:10`.slice(0, 120));
    assert.match(ra.body, /^Chị ơi, thầy chữa nốt bài .* tan lúc 21:10 thay vì 21:00\. Bình sẽ ra cổng ngay sau đó\. Thầy ghi: chữa nốt đề 12\./);
    assert.equal(ra.silent, false);
    assert.deepEqual(ra.data, { screen: "pickup", id: n.id });
    assert.match((await notifs(b.parent.id)).find((r) => r.type === "pickup")!.body, /^Ông ơi/);
    // Trả lời
    await replyPickup(a.parent.id, n.id, "WAITING", NOW);
    await replyPickup(b.parent.id, n.id, "OK", NOW);
    await replyPickup(a.parent.id, n.id, "OK", NOW); // bấm lại → đổi
    const rs = await pickupReplies(n.id);
    assert.deepEqual(rs.map((r) => [r.studentName, r.reply, r.relation]).sort(), [["Trần Thị Bình", "OK", "Mẹ"], [b.child.name, "OK", "Ông"]].sort());
    await rejects(replyPickup(a.parent.id, n.id, "OK", vn("2026-12-10T08:00:00")), "VALIDATION", /đã qua/);
    const other = await family();
    await rejects(replyPickup(other.parent.id, n.id, "OK", NOW), "NOT_FOUND");
    const v = await pickupForParent(a.parent.id, n.id);
    assert.equal(v.myReply, "OK");
    assert.equal(v.childFirstName, "Bình");
    assert.equal((await pickupToday(cls.id, NOW))?.id, n.id);
    assert.equal(await pickupToday(cls.id, vn("2026-12-10T20:00:00")), null);
    // Summary có pickup
    const sum = await childSummary(await requireChild(a.parent.id, a.child.id), NOW, null, a.parent.id);
    assert.equal(sum.pickup?.id, n.id);
    assert.equal(sum.pickup?.myReply, "OK");
    S.summaryResponse.parse({ ...sum, serverTime: NOW.toISOString() });
    // Route
    resetRateLimitsForTests();
    const g = await pickupGET(req(`/api/m/v1/pickup/${n.id}`, { token: a.token }), params(n.id));
    const gt = await g.text();
    assert.equal(g.status, 200, gt);
    S.pickupResponse.parse(JSON.parse(gt));
    assert.equal((await pickupGET(req(`/api/m/v1/pickup/${n.id}`, { token: other.token }), params(n.id))).status, 404);
    // Route trả lời dùng đồng hồ thật → buổi 09/12 đã qua → 400; tạo thông báo của HÔM NAY (giờ thật) để thử
    assert.equal((await pickupReplyPOST(req(`/api/m/v1/pickup/${n.id}/reply`, { method: "POST", token: a.token, body: JSON.stringify({ reply: "WAITING" }) }), params(n.id))).status, 400);
    const todayN = await prisma.pickupNotice.create({ data: { classId: cls.id, day: vnDay(new Date()), slot: 2, minutes: 15, endTime: "21:15", createdById: a.teacher.id } });
    const rp = await pickupReplyPOST(req(`/api/m/v1/pickup/${todayN.id}/reply`, { method: "POST", token: a.token, body: JSON.stringify({ reply: "WAITING" }) }), params(todayN.id));
    assert.equal(rp.status, 200, await rp.clone().text());
    assert.equal(S.pickupResponse.parse(await rp.json()).pickup.myReply, "WAITING");
    assert.equal((await pickupReplyPOST(req(`/api/m/v1/pickup/${todayN.id}/reply`, { method: "POST", token: a.token, body: JSON.stringify({ reply: "LATER" }) }), params(todayN.id))).status, 400);
    // Huỷ → báo lại
    await deletePickupNotice(n.id, NOW);
    assert.equal(await pickupToday(cls.id, NOW), null);
    assert.match((await notifs(a.parent.id)).find((r) => r.dedupeKey === `pickup:${n.id}:cancel`)!.title, /tan đúng giờ 21:00/);
  });
  test("học sinh bấm 'Con đang ra cổng': cửa sổ 15 phút cuối → 30 phút sau; một lần mỗi buổi; không có phụ huynh thì không hiện", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id, relation: "Mẹ", name: "Lê Văn Cường" });
    await schedule(cls.id, a.teacher.id);
    const lonely = await fx.user({ classId: cls.id });
    assert.equal((await studentPickupState(lonely.id, NOW)).hasParents, false);
    assert.equal((await studentPickupState(a.child.id, vn("2026-12-09T20:30:00"))).canPing, false);
    const st = await studentPickupState(a.child.id, vn("2026-12-09T20:45:00"));
    assert.deepEqual(st, { canPing: true, sent: false, endTime: "21:00", hasParents: true });
    assert.equal((await studentPickupPing(a.child.id, vn("2026-12-09T20:30:00"))).sent, false);
    const r = await studentPickupPing(a.child.id, vn("2026-12-09T20:50:00"));
    assert.equal(r.sent, true);
    const row = (await notifs(a.parent.id)).find((x) => x.type === "pickup")!;
    assert.equal(row.title, "Cường đang ra cổng");
    assert.match(row.body, /^Chị ơi, Cường vừa bấm báo/);
    assert.equal((await studentPickupPing(a.child.id, vn("2026-12-09T20:55:00"))).sent, false);
    assert.equal((await studentPickupState(a.child.id, vn("2026-12-09T21:20:00"))).sent, true);
    // Có báo về muộn → cửa sổ dời theo giờ tan mới
    await createPickupNotice({ classId: cls.id, minutes: 15, note: null, teacherId: a.teacher.id }, vn("2026-12-09T20:00:00"));
    assert.equal((await studentPickupState(a.child.id, vn("2026-12-09T21:40:00"))).canPing, true);
    assert.equal((await studentPickupState(a.child.id, vn("2026-12-09T21:46:00"))).canPing, false);
  });
});

describe("bản tin tuần", () => {
  test("soạn thuần: tiêu đề, các dòng, xưng hô, ẩn học phí khi không được xem, cắt nhận xét dài", () => {
    const d = { first: "An", attendance: { attended: 2, total: 3, late: 1, unexcused: 0 }, scores: [{ title: "Đề 12", score: 8.5 }], homework: { submitted: 2, passed: 1, failed: 0 }, remark: "Con tiến bộ", nextWeek: ["T2 19:00", "T4 19:00"], fee: { month: "2026-12", remaining: 1_500_000, dueDay: "2026-12-10" } };
    const m = composeDigest(d, "Mẹ", true);
    assert.equal(m.title, "Tuần này của An: đi học 2/3 buổi");
    assert.deepEqual(m.body.split("\n"), ["Đi học: 2/3 buổi (1 buổi muộn).", "Điểm: Đề 12 8,5.", "Bài tập về nhà: nộp 2, đạt 1.", 'Thầy nhận xét: "Con tiến bộ"', "Tuần sau: T2 19:00, T4 19:00.", "Học phí tháng 12/2026: còn 1.500.000 ₫, hạn 10/12/2026.", "Em cảm ơn chị đã đồng hành cùng An."]);
    const g = composeDigest(d, "Bà", false);
    assert.ok(!g.body.includes("Học phí"));
    assert.match(g.body, /Cháu cảm ơn bà/);
    const long = composeDigest({ ...d, remark: "x".repeat(600) }, "Mẹ", true);
    assert.ok(long.body.length <= 500);
    assert.match(long.body, /…"/);
    assert.equal(composeDigest({ ...d, attendance: { attended: 0, total: 0, late: 0, unexcused: 0 } }, "Mẹ", true).title, "Tuần này của An");
  });
  test("gửi CN ≥ 19:30: mỗi con một lần / tuần, trong hạn mức, phụ huynh không xem phí không có dòng phí", async () => {
    assert.equal(isDigestTime(vn("2026-12-13T19:29:00")), false);
    assert.equal(isDigestTime(vn("2026-12-13T19:30:00")), true);
    assert.equal(isDigestTime(vn("2026-12-12T20:00:00")), false);
    const cls = await fx.cls();
    const a = await family({ classId: cls.id, relation: "Mẹ", name: "Phạm Thu Hà" });
    const t = a.teacher;
    await schedule(cls.id, t.id);
    // Ông theo dõi cùng con, không xem phí
    const ong = await prisma.$transaction((tx) => createParent(tx, { name: "Ông nội", phone: nextPhone(), password: "matkhau123" }));
    await linkByCode(ong.id, (await createLinkCode(a.child.id, t.id)).code, "Ông");
    await setCanViewBilling(ong.id, a.child.id, false);
    await saveAttendance({ classId: cls.id, day: "2026-12-07", rows: [{ studentId: a.child.id, status: "PRESENT" }], userId: t.id }, vn("2026-12-07T20:00:00"));
    await saveAttendance({ classId: cls.id, day: "2026-12-09", rows: [{ studentId: a.child.id, status: "LATE" }], userId: t.id }, NOW);
    await setFees({ studentIds: [a.child.id], month: "2026-12", amount: 1_000_000, dueDay: "2026-12-15", note: null, teacherId: t.id }, NOW);
    const sunday = vn("2026-12-13T19:35:00");
    assert.equal(await sendWeeklyDigests(vn("2026-12-13T19:00:00")), 0);
    const n = await sendWeeklyDigests(sunday);
    assert.ok(n >= 2);
    const mine = (await notifs(a.parent.id)).find((r) => r.type === "digest")!;
    assert.equal(mine.title, "Tuần này của Hà: đi học 2/2 buổi");
    assert.match(mine.body, /Đi học: 2\/2 buổi \(1 buổi muộn\)\./);
    assert.match(mine.body, /Tuần sau: T2 19:00, T4 19:00, T6 19:00\./);
    assert.ok(!mine.body.includes("Học phí")); // 13/12 không phải tuần đầu tháng → không nhắc phí
    // Tuần đầu tháng (CN 06/12, thứ Hai 30/11) → có dòng học phí cho mẹ, không cho ông
    const first = (await buildDigest(a.child.id, a.child.name, cls.id, "2026-11-30", vn("2026-12-06T19:35:00")))!;
    assert.deepEqual(first.fee, { month: "2026-12", remaining: 1_000_000, dueDay: "2026-12-15" });
    assert.match(composeDigest(first, "Mẹ", true).body, /Học phí tháng 12\/2026: còn 1\.000\.000 ₫, hạn 15\/12\/2026\./);
    assert.equal(mine.silent, false);
    assert.equal(mine.sendAfter.toISOString(), sunday.toISOString());
    const his = (await notifs(ong.id)).find((r) => r.type === "digest")!;
    assert.ok(!his.body.includes("Học phí"));
    assert.match(his.body, /Cháu cảm ơn ông/);
    await sendWeeklyDigests(vn("2026-12-13T20:35:00")); // đã gửi tuần này → không gửi lại (học sinh của file test khác chạy song song có thể được gửi)
    assert.equal((await notifs(a.parent.id)).filter((r) => r.type === "digest").length, 1);
    assert.equal((await notifs(ong.id)).filter((r) => r.type === "digest").length, 1);
  });
});

describe("học phí Đợt 4", () => {
  test("nội dung CK + VietQR thuần", () => {
    assert.equal(transferContent("2026-12", "Nguyễn Văn Đạt", "clx12345K7Mx"), "TDHT1226 DAT K7MX");
    assert.equal(transferContent("2027-01", null, "abcd"), "TDHT0127 HS ABCD");
    assert.equal(qrUrl(null, 1, "x"), null);
    const u = qrUrl({ bankCode: "MB", account: "0123456789", holder: "TRAN DUY HAI" }, 1_500_000, "TDHT1226 AN K7MX")!;
    assert.match(u, /^https:\/\/img\.vietqr\.io\/image\/MB-0123456789-compact2\.png\?amount=1500000&addInfo=TDHT1226\+AN\+K7MX&accountName=TRAN\+DUY\+HAI$/);
  });
  test("cấu hình tài khoản nhận: đủ ba ô hoặc trống cả ba; chuẩn hoá", () => {
    const base = { contactPhone: "024 8999 8668", minVersion: "1.0.0", latestVersion: "1.0.0" };
    const ok = normalizeParentAppConfig({ ...base, bankCode: " mb ", bankAccount: "0123 456-789", accountHolder: "Trần Duy Hải" });
    assert.ok(ok.ok && ok.data.bankCode === "MB" && ok.data.bankAccount === "0123456789" && ok.data.accountHolder === "TRẦN DUY HẢI");
    assert.deepEqual(bankOf(ok.ok ? ok.data : (null as never)), { bankCode: "MB", account: "0123456789", holder: "TRẦN DUY HẢI" });
    const half = normalizeParentAppConfig({ ...base, bankCode: "MB" });
    assert.ok(!half.ok && /đủ ba ô/.test(half.error));
    const none = normalizeParentAppConfig(base);
    assert.ok(none.ok && bankOf(none.data) === null);
    assert.ok(!normalizeParentAppConfig({ ...base, bankCode: "MB", bankAccount: "ab", accountHolder: "X" }).ok);
  });
  test("danh sách của con: số buổi theo tháng, nội dung CK, QR khi có tài khoản; báo đã chuyển: khoá 24h, chuông thầy, đã đóng → lỗi; nhắc quá hạn một lần, không nhắc khi đã báo", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id, name: "Vũ Minh Khôi" });
    const t = a.teacher;
    await saveAttendance({ classId: cls.id, day: "2026-12-07", rows: [{ studentId: a.child.id, status: "PRESENT" }], userId: t.id }, vn("2026-12-07T20:00:00"));
    await saveAttendance({ classId: cls.id, day: "2026-12-09", rows: [{ studentId: a.child.id, status: "ABSENT_EXCUSED" }], userId: t.id }, NOW);
    await setFees({ studentIds: [a.child.id], month: "2026-12", amount: 1_500_000, dueDay: "2026-12-05", note: null, teacherId: t.id }, NOW);
    const fees = await listFeesForChild(a.child.id, NOW, { bankCode: "MB", account: "0123456789", holder: "TRAN DUY HAI" });
    assert.equal(fees[0].status, "overdue");
    assert.equal(fees[0].attended, 1);
    assert.equal(fees[0].sessions, 2);
    assert.equal(fees[0].transferContent, `TDHT1226 KHOI ${a.child.id.slice(-4).toUpperCase()}`);
    assert.match(fees[0].qrUrl ?? "", /amount=1500000/);
    assert.equal((await listFeesForChild(a.child.id, NOW))[0].qrUrl, null);
    // Nhắc quá hạn một lần (hạn 05/12, hôm nay 09/12)
    await sendFeeReminders(NOW);
    const over = (await notifs(a.parent.id)).filter((r) => r.type === "fee" && r.dedupeKey?.endsWith(":overdue"));
    assert.equal(over.length, 1);
    assert.equal(over[0].silent, false);
    assert.equal(await sendFeeReminders(NOW), 0);
    // Báo đã chuyển
    const claim = { parentId: a.parent.id, parentName: "Mẹ Khôi", studentId: a.child.id, childName: "Vũ Minh Khôi", feeId: fees[0].id };
    const c1 = await claimFee(claim, NOW);
    assert.equal(c1.claimedAt, NOW.toISOString());
    await rejects(claimFee(claim, new Date(NOW.getTime() + 3_600_000)), "VALIDATION", /đã báo rồi/);
    const bell = await prisma.notification.findFirst({ where: { userId: t.id, link: "/teacher/fees?month=2026-12" } });
    assert.match(bell?.message ?? "", /Mẹ Khôi báo đã chuyển học phí tháng 12\/2026 của Vũ Minh Khôi \(1\.500\.000 ₫\)/);
    await claimFee(claim, new Date(NOW.getTime() + 25 * 3_600_000)); // hết khoá 24h
    await prisma.tuitionFee.update({ where: { id: fees[0].id }, data: { paidAmount: 1_500_000, paidAt: NOW } });
    await rejects(claimFee(claim, new Date(NOW.getTime() + 50 * 3_600_000)), "VALIDATION", /đóng đủ/);
    // Route claim: con của người khác → 404
    resetRateLimitsForTests();
    const other = await family();
    assert.equal((await claimPOST(req(`/api/m/v1/children/${a.child.id}/fees/${fees[0].id}/claim`, { method: "POST", token: other.token }), { params: Promise.resolve({ id: a.child.id, feeId: fees[0].id }) })).status, 404);
  });
  test("thầy tắt xem học phí: fees route hidden, summary.fee null, child.canViewBilling=false; bật lại", async () => {
    const cls = await fx.cls();
    const a = await family({ classId: cls.id });
    await setFees({ studentIds: [a.child.id], month: "2026-12", amount: 500_000, dueDay: null, note: null, teacherId: a.teacher.id }, NOW);
    assert.equal(await setCanViewBilling(a.parent.id, a.child.id, false), true);
    assert.equal(await setCanViewBilling(a.parent.id, "khong-co", false), false);
    resetRateLimitsForTests();
    const r = await feesGET(req(`/api/m/v1/children/${a.child.id}/fees`, { token: a.token }), params(a.child.id));
    const j = S.feesResponse.parse(await r.json());
    assert.deepEqual([j.hidden, j.items.length, j.unpaidTotal], [true, 0, 0]);
    const sum = S.summaryResponse.parse(await (await summaryGET(req(`/api/m/v1/children/${a.child.id}/summary`, { token: a.token }), params(a.child.id))).json());
    assert.equal(sum.fee, null);
    assert.equal(sum.child.canViewBilling, false);
    assert.equal((await claimPOST(req(`/api/m/v1/children/${a.child.id}/fees/x/claim`, { method: "POST", token: a.token }), { params: Promise.resolve({ id: a.child.id, feeId: "x" }) })).status, 404);
    await setCanViewBilling(a.parent.id, a.child.id, true);
    const j2 = S.feesResponse.parse(await (await feesGET(req(`/api/m/v1/children/${a.child.id}/fees`, { token: a.token }), params(a.child.id))).json());
    assert.equal(j2.items.length, 1);
    assert.equal(j2.hidden, false);
    assert.equal(j2.bank, null);
  });
});

describe("xu lần đầu liên kết", () => {
  test("liên kết đầu tiên của học sinh → +xu một lần; phụ huynh thứ hai không cộng", async () => {
    const t = await fx.user({ role: "TEACHER" });
    const s = await fx.user();
    const p1 = await prisma.$transaction((tx) => createParent(tx, { name: "Mẹ", phone: nextPhone(), password: "matkhau123" }));
    const c = await linkByCode(p1.id, (await createLinkCode(s.id, t.id)).code, "Mẹ");
    assert.equal(c.firstLink, true);
    const rows = await prisma.pointLedger.findMany({ where: { userId: s.id, source: "PARENT_LINK" } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].amount, POINTS.parentLink);
    const p2 = await prisma.$transaction((tx) => createParent(tx, { name: "Bố", phone: nextPhone(), password: "matkhau123" }));
    const c2 = await linkByCode(p2.id, (await createLinkCode(s.id, t.id)).code, "Bố");
    assert.equal(c2.firstLink, false);
    assert.equal(await prisma.pointLedger.count({ where: { userId: s.id, source: "PARENT_LINK" } }), 1);
    assert.equal((await prisma.pointWallet.findUnique({ where: { userId: s.id } }))?.balance, POINTS.parentLink);
  });
});
