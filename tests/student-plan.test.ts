/**
 * Lịch riêng từng học sinh (docs/ai-reviews/parent-app/PLAN-lich-rieng.md): học chéo ca (Thứ 2 lớp B, Thứ 5 lớp A), chỉ học một buổi.
 * Lớp A và B cùng học Thứ 2 + Thứ 5. X (lớp B) học T2 ở B, T5 ở A. Y (lớp A) chỉ học T5. Z (lớp A), W (lớp B) theo lịch lớp.
 */
import { test, describe, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { createLinkCode } from "@/lib/parent/link-code";
import { linkByCode } from "@/lib/parent/links";
import { createParent } from "@/lib/parent/account";
import { AttendanceError, saveAttendance, saveSchedule } from "@/lib/attendance/save";
import { getRoster } from "@/lib/attendance/queries";
import { attendeesOf, clearPlan, planOf, plansForClass, setPlan, studentSchedule } from "@/lib/attendance/plan";
import { childSchedule } from "@/lib/parent-api/attendance";
import { allowedLeaveDays, createLeave, listLeavesForTeacher } from "@/lib/parent-app/leaves";
import { createOverride } from "@/lib/parent-app/overrides";
import { createPickupNotice, pickupForParent, pickupTodayForStudent, replyPickup, studentPickupState } from "@/lib/parent-app/pickup";
import { buildDigest } from "@/lib/parent-app/digest";
import { configurePush } from "@/lib/parent-app/push";
import * as S from "@/shared/parent-api";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
const phones: string[] = [];
let pn = 0;
const nextPhone = () => {
  const p = `05${String(Date.now() % 1_000_000).padStart(6, "0")}${String(++pn).padStart(2, "0")}`;
  phones.push(p);
  return p;
};
const startedAt = new Date();
before(() => {
  configurePush({ transport: async (msgs) => msgs.map(() => ({ status: "ok" as const })), resetThrottle: true, autoSweep: false });
});
after(async () => {
  configurePush({ transport: null, autoSweep: true });
  await prisma.parent.deleteMany({ where: { phone: { in: phones } } });
  await prisma.notification.deleteMany({ where: { createdAt: { gte: startedAt }, type: "SYSTEM", link: { startsWith: "/teacher/attendance" } } });
  await fx.cleanup();
  await disconnect();
});

const vn = (s: string) => new Date(`${s}+07:00`);
const NOW = vn("2026-12-09T20:00:00"); // Thứ 4
const MON = "2026-12-07";
const THU = "2026-12-03"; // Thứ 5 đã qua (điểm danh được)
const attErr = (code: AttendanceError["code"], re?: RegExp) => (e: unknown) => e instanceof AttendanceError && e.code === code && (!re || re.test(e.message));
const notifs = (parentId: string) => prisma.parentNotification.findMany({ where: { parentId }, orderBy: { createdAt: "asc" } });

async function withParent(classId: string) {
  const t = await fx.user({ role: "TEACHER" });
  const s = await fx.user({ classId });
  const p = await prisma.$transaction((tx) => createParent(tx, { name: "Phụ huynh", phone: nextPhone(), password: "matkhau123" }));
  await linkByCode(p.id, (await createLinkCode(s.id, t.id)).code, "Mẹ");
  return { child: s, parent: p, teacher: t };
}

/** A: T2 + T5 18:00–20:00; B: T2 + T5 19:00–21:00, đều tại lớp */
async function world() {
  const A = await fx.cls();
  const B = await fx.cls();
  const teacher = await fx.user({ role: "TEACHER" });
  await saveSchedule({ classId: A.id, userId: teacher.id, items: [1, 4].map((weekday) => ({ weekday, startTime: "18:00", endTime: "20:00", mode: "OFFLINE" as const })) });
  await saveSchedule({ classId: B.id, userId: teacher.id, items: [1, 4].map((weekday) => ({ weekday, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" as const })) });
  const X = await withParent(B.id);
  const Y = await withParent(A.id);
  const Z = await withParent(A.id);
  const W = await withParent(B.id);
  await setPlan(X.child.id, [{ classId: B.id, weekday: 1 }, { classId: A.id, weekday: 4 }], teacher.id);
  await setPlan(Y.child.id, [{ classId: A.id, weekday: 4 }], teacher.id);
  return { A, B, teacher, X, Y, Z, W };
}
const ids = (rows: { studentId?: string; id?: string }[]) => rows.map((r) => r.studentId ?? r.id).sort();

describe("danh sách điểm danh theo lịch riêng", () => {
  test("em chỉ hiện ở buổi em học; em lớp khác học ghép có nhãn lớp; học bù của lớp gồm cả em lịch riêng có buổi ở lớp đó", async () => {
    const w = await world();
    assert.deepEqual(ids((await getRoster(w.A.id, MON)).rows), [w.Z.child.id].sort(), "T2 lớp A: Y chỉ học T5, X học T2 ở B");
    assert.deepEqual(ids((await getRoster(w.B.id, MON)).rows), [w.X.child.id, w.W.child.id].sort());
    const thuA = await getRoster(w.A.id, THU);
    assert.deepEqual(ids(thuA.rows), [w.X.child.id, w.Y.child.id, w.Z.child.id].sort());
    assert.equal(thuA.rows.find((r) => r.studentId === w.X.child.id)?.fromClass, w.B.name);
    assert.equal(thuA.rows.find((r) => r.studentId === w.Y.child.id)?.fromClass, null);
    assert.deepEqual(ids((await getRoster(w.B.id, THU)).rows), [w.W.child.id]);
    // Học bù Thứ 7 05/12 của lớp A: em lớp A theo lịch + em có buổi ở A (X, Y); W (lớp B) không
    await createOverride({ classIds: [w.A.id], day: "2026-12-05", kind: "EXTRA", startTime: "14:00", endTime: "16:00", createdById: w.teacher.id }, NOW);
    assert.deepEqual(ids(await attendeesOf(w.A.id, "2026-12-05")), [w.X.child.id, w.Y.child.id, w.Z.child.id].sort());
  });

  test("lưu điểm danh em học ghép; thêm tay em khác vào một buổi; em không theo lịch hôm đó nhưng đã có bản ghi vẫn hiện", async () => {
    const w = await world();
    const rows = [w.X, w.Y, w.Z].map((f) => ({ studentId: f.child.id, status: "PRESENT" as const }));
    await saveAttendance({ classId: w.A.id, day: THU, rows, userId: w.teacher.id }, NOW);
    // W (lớp B) học bù một buổi T2 ở lớp A: thầy thêm tay
    await saveAttendance({ classId: w.A.id, day: MON, rows: [{ studentId: w.Z.child.id, status: "PRESENT" }, { studentId: w.W.child.id, status: "LATE" }], userId: w.teacher.id }, NOW);
    const mon = await getRoster(w.A.id, MON);
    const wRow = mon.rows.find((r) => r.studentId === w.W.child.id);
    assert.ok(wRow && !wRow.left && wRow.status === "LATE" && wRow.fromClass === w.B.name);
    // Đổi lịch X sau khi đã lưu: buổi T5 03/12 vẫn còn X (đã có bản ghi), buổi mới thì không
    await clearPlan(w.X.child.id);
    assert.ok((await getRoster(w.A.id, THU)).rows.some((r) => r.studentId === w.X.child.id));
    assert.ok(!(await getRoster(w.A.id, "2026-12-10")).rows.some((r) => r.studentId === w.X.child.id));
  });
});

describe("đặt lịch riêng", () => {
  test("kiểm tra đầu vào; tích đúng y lịch lớp = theo lịch lớp; thầy thấy em liên quan ở cả hai lớp", async () => {
    const w = await world();
    await assert.rejects(setPlan(w.Z.child.id, [], w.teacher.id), attErr("VALIDATION", /ít nhất một buổi/));
    await assert.rejects(setPlan(w.Z.child.id, [{ classId: w.A.id, weekday: 3 }], w.teacher.id), attErr("VALIDATION", /Thứ 4 không có trong lịch/));
    await assert.rejects(setPlan(w.Z.child.id, [{ classId: w.A.id, weekday: 9 }], w.teacher.id), attErr("VALIDATION"));
    const online = await fx.user({ classId: w.A.id, studentType: "ONLINE" });
    await assert.rejects(setPlan(online.id, [{ classId: w.A.id, weekday: 1 }], w.teacher.id), attErr("NOT_FOUND"));
    assert.deepEqual(await setPlan(w.Z.child.id, [{ classId: w.A.id, weekday: 1 }, { classId: w.A.id, weekday: 4 }, { classId: w.A.id, weekday: 1 }], w.teacher.id), { custom: false });
    assert.equal((await planOf(w.Z.child.id))?.slots, null);
    const forA = await plansForClass(w.A.id);
    assert.deepEqual(ids(forA.map((r) => ({ id: r.studentId }))), [w.X.child.id, w.Y.child.id].sort());
    const xRow = forA.find((r) => r.studentId === w.X.child.id)!;
    assert.equal(xRow.homeClassName, w.B.name);
    assert.deepEqual(xRow.slots.map((s) => [s.weekday, s.className, s.times[0]]), [[1, w.B.name, "19:00–21:00"], [4, w.A.name, "18:00–20:00"]]);
    assert.deepEqual(ids((await plansForClass(w.B.id)).map((r) => ({ id: r.studentId }))), [w.X.child.id]);
    // Lớp bỏ một thứ khỏi lịch → dòng lịch riêng còn, hiện "không có giờ" để thầy sửa
    await saveSchedule({ classId: w.A.id, userId: w.teacher.id, items: [{ weekday: 1, startTime: "18:00", endTime: "20:00", mode: "OFFLINE" }] });
    assert.deepEqual((await plansForClass(w.A.id)).find((r) => r.studentId === w.Y.child.id)!.slots[0].times, []);
  });
});

describe("app phụ huynh theo lịch riêng", () => {
  test("lịch của con: gom buổi từng lớp; nghỉ của lớp chỉ tính ngày con học lớp đó; hôm học hai lớp mà một lớp nghỉ thì không báo nghỉ cả ngày", async () => {
    const w = await world();
    const sx = await childSchedule(w.X.child.id, NOW, null);
    S.schedule.parse(sx);
    assert.deepEqual(sx.items.map((i) => [i.weekday, i.startTime]), [[1, "19:00"], [4, "18:00"]]);
    assert.equal(sx.next?.date, "2026-12-10");
    assert.equal(sx.next?.startTime, "18:00");
    await createOverride({ classIds: [w.B.id], day: "2026-12-10", kind: "CANCELLED", createdById: w.teacher.id }, NOW); // X học A hôm đó
    await createOverride({ classIds: [w.B.id], day: "2026-12-14", kind: "CANCELLED", createdById: w.teacher.id }, NOW); // X học B hôm đó
    const sx2 = await childSchedule(w.X.child.id, NOW, null);
    assert.deepEqual(sx2.overrides.map((o) => o.day), ["2026-12-14"]);
    assert.equal(sx2.next?.date, "2026-12-10", "lớp B nghỉ T5 không làm X nghỉ");
    // Y chỉ học T5: lịch chỉ một buổi; ngày xin nghỉ chỉ Thứ 5
    const sy = await childSchedule(w.Y.child.id, NOW, null);
    assert.deepEqual(sy.items.map((i) => i.weekday), [4]);
    const days = await allowedLeaveDays(w.Y.child.id, NOW);
    assert.ok(days.length >= 4 && days.every((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 4));
    await assert.rejects(
      createLeave({ parentId: w.Y.parent.id, studentId: w.Y.child.id, childName: "Y", day: "2026-12-14", reason: "Con ốm", note: null }, NOW),
      (e: unknown) => e instanceof ParentError && e.code === "VALIDATION",
    );
    // Hai lớp cùng một ngày, một lớp nghỉ → buổi lớp kia vẫn còn, không đánh dấu nghỉ
    const both = { studentId: "x", homeClassId: w.B.id, slots: [{ classId: w.A.id, weekday: 1 }, { classId: w.B.id, weekday: 1 }] };
    const r = await studentSchedule(both, "2026-12-14", "2026-12-14");
    assert.equal(r.overrides.length, 0);
    assert.equal(r.items.length, 2);
  });

  test("báo nghỉ / học bù chỉ tới phụ huynh của em học buổi đó; đơn xin nghỉ mở đúng lớp em học hôm đó", async () => {
    const w = await world();
    await createOverride({ classIds: [w.A.id], day: "2026-12-10", kind: "CANCELLED", note: "Thầy bận", createdById: w.teacher.id }, NOW); // T5
    const got = async (f: { parent: { id: string } }) => (await notifs(f.parent.id)).filter((n) => n.type === "schedule").length;
    assert.deepEqual([await got(w.X), await got(w.Y), await got(w.Z), await got(w.W)], [1, 1, 1, 0]);
    await createOverride({ classIds: [w.A.id], day: "2026-12-14", kind: "CANCELLED", createdById: w.teacher.id }, NOW); // T2
    assert.deepEqual([await got(w.X), await got(w.Y), await got(w.Z), await got(w.W)], [1, 1, 2, 0]);
    await createOverride({ classIds: [w.A.id], day: "2026-12-12", kind: "EXTRA", startTime: "14:00", endTime: "16:00", createdById: w.teacher.id }, NOW); // học bù T7
    assert.deepEqual([await got(w.X), await got(w.Y), await got(w.Z), await got(w.W)], [2, 2, 3, 0]);
    // X xin nghỉ T5 17/12 → thầy bấm đơn sẽ mở lớp A
    await createLeave({ parentId: w.X.parent.id, studentId: w.X.child.id, childName: "X", day: "2026-12-17", reason: "Con ốm", note: null }, NOW);
    const lv = (await listLeavesForTeacher(NOW)).find((l) => l.student.id === w.X.child.id)!;
    assert.equal(lv.student.classId, w.A.id);
    assert.equal(lv.student.className, w.A.name);
  });

  test("về muộn: báo cho em học buổi đó (gồm em lớp khác học ghép); phụ huynh em đó xem / trả lời được; thẻ 'Con đang ra cổng' theo lịch riêng", async () => {
    const w = await world();
    const at = vn("2026-12-10T19:30:00"); // T5, lớp A 18:00–20:00 đang học
    const n = await createPickupNotice({ classId: w.A.id, minutes: 10, note: null, teacherId: w.teacher.id }, at);
    const got = async (f: { parent: { id: string } }) => (await notifs(f.parent.id)).filter((x) => x.type === "pickup").length;
    assert.deepEqual([await got(w.X), await got(w.Y), await got(w.Z), await got(w.W)], [1, 1, 1, 0]);
    assert.equal((await pickupForParent(w.X.parent.id, n.id)).id, n.id);
    await replyPickup(w.X.parent.id, n.id, "OK", at);
    await assert.rejects(pickupForParent(w.W.parent.id, n.id), (e: unknown) => e instanceof ParentError && e.code === "NOT_FOUND");
    assert.equal((await pickupTodayForStudent(w.X.child.id, at))?.id, n.id);
    assert.equal(await pickupTodayForStudent(w.W.child.id, at), null);
    const st = await studentPickupState(w.X.child.id, vn("2026-12-10T20:00:00"));
    assert.equal(st.endTime, "20:10");
    assert.equal(st.canPing, true);
    // T2 X học lớp B 19:00–21:00
    assert.equal((await studentPickupState(w.X.child.id, vn("2026-12-14T20:50:00"))).endTime, "21:00");
    // Y không học T2
    assert.equal((await studentPickupState(w.Y.child.id, vn("2026-12-14T19:50:00"))).endTime, null);
  });

  test("bản tin tuần: lịch tuần sau theo lịch riêng", async () => {
    const w = await world();
    const d = await buildDigest(w.Y.child.id, w.Y.child.name, "2026-11-30", vn("2026-12-06T19:35:00"));
    assert.deepEqual(d?.nextWeek, ["T5 18:00"]);
    const dx = await buildDigest(w.X.child.id, w.X.child.name, "2026-11-30", vn("2026-12-06T19:35:00"));
    assert.deepEqual(dx?.nextWeek, ["T2 19:00", "T5 18:00"]);
  });
});
