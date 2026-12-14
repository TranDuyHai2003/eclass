/** Điểm danh — ghi / đọc với DB local (lib/attendance/save.ts, queries.ts), PLAN mục 11.1 "Điểm danh" */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { AttendanceError, saveAttendance, saveSchedule } from "@/lib/attendance/save";
import { getAttendanceClasses, getClassMonth, getDaySaved, getRoster, getSchedule } from "@/lib/attendance/queries";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});

const NOW = new Date("2026-12-09T13:00:00Z"); // 20:00 VN Thứ 4 09/12
const rejects = async (p: Promise<unknown>, code: AttendanceError["code"], re?: RegExp) =>
  assert.rejects(p, (e: unknown) => e instanceof AttendanceError && e.code === code && (!re || re.test(e.message)));

async function classWith(n: number) {
  const cls = await fx.cls();
  const teacher = await fx.user({ role: "TEACHER" });
  const students = [];
  for (let i = 0; i < n; i++) students.push(await fx.user({ classId: cls.id, studentType: "OFFLINE" }));
  return { cls, teacher, students };
}

describe("saveAttendance", () => {
  test("lưu mới → mọi bạn có bản ghi; sửa → ghi đè, cùng một buổi (lớp, ngày, ca)", async () => {
    const { cls, teacher, students } = await classWith(3);
    const [a, b, c] = students;
    const r1 = await saveAttendance(
      { classId: cls.id, day: "2026-12-09", rows: [{ studentId: a.id, status: "PRESENT" }, { studentId: b.id, status: "ABSENT_UNEXCUSED", note: "  Không báo trước " }, { studentId: c.id, status: "LATE" }], userId: teacher.id },
      NOW,
    );
    const roster = await getRoster(cls.id, "2026-12-09");
    assert.equal(roster.session?.id, r1.sessionId);
    assert.equal(roster.session?.savedBy, teacher.name);
    assert.deepEqual(
      roster.rows.map((r) => [r.studentId, r.status, r.note]).sort(),
      [[a.id, "PRESENT", ""], [b.id, "ABSENT_UNEXCUSED", "Không báo trước"], [c.id, "LATE", ""]].sort(),
    );
    // Sửa lại: b thành có phép, ghi chú xoá
    const r2 = await saveAttendance({ classId: cls.id, day: "2026-12-09", rows: [{ studentId: b.id, status: "ABSENT_EXCUSED", note: "" }], userId: teacher.id }, NOW);
    assert.equal(r2.sessionId, r1.sessionId, "cùng buổi");
    assert.equal(await prisma.classSession.count({ where: { classId: cls.id, day: "2026-12-09" } }), 1);
    const row = await prisma.attendance.findUnique({ where: { sessionId_studentId: { sessionId: r1.sessionId, studentId: b.id } } });
    assert.equal(row?.status, "ABSENT_EXCUSED");
    assert.equal(row?.note, null);
    assert.equal((await getRoster(cls.id, "2026-12-09")).rows.find((r) => r.studentId === a.id)?.status, "PRESENT", "bạn không gửi lại vẫn giữ");
    assert.ok(await getDaySaved(cls.id, "2026-12-09"));
    assert.equal(await getDaySaved(cls.id, "2026-12-08"), null);
    // Lưu lại y nguyên → updatedAt (mốc "thầy điểm danh lúc" phụ huynh thấy) KHÔNG nhảy; chỉ dòng đổi mới được ghi
    const before = await prisma.attendance.findMany({ where: { sessionId: r1.sessionId }, select: { studentId: true, updatedAt: true } });
    await new Promise((r) => setTimeout(r, 5));
    await saveAttendance({ classId: cls.id, day: "2026-12-09", rows: [{ studentId: a.id, status: "PRESENT" }, { studentId: b.id, status: "ABSENT_EXCUSED" }, { studentId: c.id, status: "LATE", note: "Muộn" }], userId: teacher.id }, NOW);
    const after = await prisma.attendance.findMany({ where: { sessionId: r1.sessionId }, select: { studentId: true, updatedAt: true } });
    const at = (xs: typeof before, id: string) => xs.find((x) => x.studentId === id)!.updatedAt.getTime();
    assert.equal(at(after, a.id), at(before, a.id), "a không đổi → giữ updatedAt");
    assert.equal(at(after, b.id), at(before, b.id), "b không đổi → giữ updatedAt");
    assert.ok(at(after, c.id) > at(before, c.id), "c thêm ghi chú → updatedAt mới");
  });

  test("ngày chưa lưu: danh sách chỉ học sinh OFFLINE đã duyệt của lớp, trạng thái null", async () => {
    const { cls, students } = await classWith(2);
    await fx.user({ classId: cls.id, studentType: "ONLINE" });
    await fx.user({ classId: cls.id, studentType: "OFFLINE", isApproved: false });
    await fx.user({ classId: cls.id, studentType: "OFFLINE", isDemo: true });
    const roster = await getRoster(cls.id, "2026-12-08");
    assert.equal(roster.session, null);
    assert.deepEqual(roster.rows.map((r) => r.studentId).sort(), students.map((s) => s.id).sort());
    assert.ok(roster.rows.every((r) => r.status === null && !r.left));
    const classes = await getAttendanceClasses();
    assert.equal(classes.find((c) => c.id === cls.id)?.offlineCount, 2);
  });

  test("từ chối: học sinh online gửi kèm, ngày tương lai, ngày sai, ghi chú dài, trạng thái lạ, trùng học sinh", async () => {
    const { cls, teacher, students } = await classWith(1);
    const online = await fx.user({ classId: cls.id, studentType: "ONLINE" });
    const pending = await fx.user({ classId: cls.id, isApproved: false });
    const base = { classId: cls.id, userId: teacher.id, day: "2026-12-09" };
    const ok = { studentId: students[0].id, status: "PRESENT" as const };
    await rejects(saveAttendance({ ...base, rows: [ok, { studentId: online.id, status: "PRESENT" }] }, NOW), "VALIDATION", /không còn học tại lớp/);
    await rejects(saveAttendance({ ...base, rows: [ok, { studentId: pending.id, status: "PRESENT" }] }, NOW), "VALIDATION", /không còn học tại lớp/);
    await rejects(saveAttendance({ ...base, day: "2026-12-10", rows: [ok] }, NOW), "VALIDATION", /Chưa tới ngày/);
    await rejects(saveAttendance({ ...base, day: "2026-12-9", rows: [ok] }, NOW), "VALIDATION", /Ngày/);
    await rejects(saveAttendance({ ...base, rows: [{ ...ok, note: "x".repeat(201) }] }, NOW), "VALIDATION", /200/);
    await rejects(saveAttendance({ ...base, rows: [{ ...ok, status: "SICK" as never }] }, NOW), "VALIDATION", /Trạng thái/);
    await rejects(saveAttendance({ ...base, rows: [ok, ok] }, NOW), "VALIDATION", /hai lần/);
    await rejects(saveAttendance({ ...base, rows: [] }, NOW), "VALIDATION");
    await rejects(saveAttendance({ ...base, classId: "khong-co", rows: [ok] }, NOW), "NOT_FOUND");
    assert.equal(await prisma.classSession.count({ where: { classId: cls.id } }), 0, "không lưu gì khi bị từ chối");
    // 23:30 giờ VN (16:30Z) ngày 09/12 vẫn lưu được ngày 09/12; 00:30 VN ngày 10/12 lưu được ngày 10/12
    await saveAttendance({ ...base, rows: [ok] }, new Date("2026-12-09T16:30:00Z"));
    await saveAttendance({ ...base, day: "2026-12-10", rows: [ok] }, new Date("2026-12-09T17:30:00Z"));
  });

  test("hai thầy cùng sửa: lưu sau với dữ liệu cũ bị từ chối (CONFLICT), nêu người và giờ", async () => {
    const { cls, teacher, students } = await classWith(1);
    const t2 = await fx.user({ role: "TEACHER" });
    const rows = [{ studentId: students[0].id, status: "PRESENT" as const }];
    // Cả hai mở trang khi chưa có buổi (expectedUpdatedAt = null)
    await saveAttendance({ classId: cls.id, day: "2026-12-09", rows, userId: teacher.id, expectedUpdatedAt: null }, NOW);
    await rejects(saveAttendance({ classId: cls.id, day: "2026-12-09", rows, userId: t2.id, expectedUpdatedAt: null }, NOW), "CONFLICT", new RegExp(teacher.name!));
    const cur = (await getRoster(cls.id, "2026-12-09")).session!.updatedAt;
    const r = await saveAttendance({ classId: cls.id, day: "2026-12-09", rows, userId: t2.id, expectedUpdatedAt: cur }, NOW);
    assert.notEqual(r.updatedAt, cur, "updatedAt đổi sau mỗi lần lưu");
    await rejects(saveAttendance({ classId: cls.id, day: "2026-12-09", rows, userId: teacher.id, expectedUpdatedAt: cur }, NOW), "CONFLICT", new RegExp(t2.name!));
    assert.equal((await getRoster(cls.id, "2026-12-09")).session?.savedBy, t2.name);
  });

  test("chuyển lớp vẫn giữ lịch sử: buổi cũ hiện bạn đó kèm tên lớp mới, sửa được; chuyển online thì 'đã rời lớp' chỉ xem, lưu lại không nhận", async () => {
    const { cls, teacher, students } = await classWith(2);
    const other = await fx.cls();
    await saveAttendance({ classId: cls.id, day: "2026-12-09", rows: students.map((s) => ({ studentId: s.id, status: "PRESENT" as const })), userId: teacher.id }, NOW);
    await prisma.user.update({ where: { id: students[0].id }, data: { classId: other.id } });
    const moved = (await getRoster(cls.id, "2026-12-09")).rows.find((r) => r.studentId === students[0].id);
    assert.ok(moved && !moved.left && moved.status === "PRESENT");
    assert.equal(moved.fromClass, other.name);
    assert.ok(!(await getRoster(cls.id, "2026-12-14")).rows.some((r) => r.studentId === students[0].id), "buổi mới không còn bạn đó");
    await saveAttendance({ classId: cls.id, day: "2026-12-09", rows: [{ studentId: students[0].id, status: "LATE" }], userId: teacher.id }, NOW);
    await prisma.user.update({ where: { id: students[1].id }, data: { studentType: "ONLINE" } });
    const gone = (await getRoster(cls.id, "2026-12-09")).rows.find((r) => r.studentId === students[1].id);
    assert.ok(gone?.left && gone.status === "PRESENT");
    assert.equal(await prisma.attendance.count({ where: { studentId: students[1].id } }), 1);
    await rejects(saveAttendance({ classId: cls.id, day: "2026-12-09", rows: [{ studentId: students[1].id, status: "LATE" }], userId: teacher.id }, NOW), "VALIDATION");
  });

  test("lịch tháng: từng buổi kèm số lượng theo trạng thái, chỉ trong tháng", async () => {
    const { cls, teacher, students } = await classWith(3);
    const mk = (day: string, st: ("PRESENT" | "LATE" | "ABSENT_EXCUSED" | "ABSENT_UNEXCUSED")[]) =>
      saveAttendance({ classId: cls.id, day, rows: students.map((s, i) => ({ studentId: s.id, status: st[i] })), userId: teacher.id }, NOW);
    await mk("2026-11-30", ["PRESENT", "PRESENT", "PRESENT"]);
    await mk("2026-12-02", ["PRESENT", "LATE", "ABSENT_UNEXCUSED"]);
    await mk("2026-12-07", ["PRESENT", "ABSENT_EXCUSED", "PRESENT"]);
    const m = await getClassMonth(cls.id, "2026-12");
    assert.deepEqual(m.map((d) => d.day), ["2026-12-02", "2026-12-07"]);
    assert.deepEqual(m[0].counts, { PRESENT: 1, LATE: 1, ABSENT_EXCUSED: 0, ABSENT_UNEXCUSED: 1 });
    assert.deepEqual((await getClassMonth(cls.id, "2026-11")).map((d) => d.day), ["2026-11-30"]);
  });
});

describe("saveSchedule", () => {
  test("thay toàn bộ lịch của lớp; sai thì không đụng lịch cũ", async () => {
    const { cls, teacher } = await classWith(0);
    const items = await saveSchedule({
      classId: cls.id,
      userId: teacher.id,
      items: [
        { weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
        { weekday: 1, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
      ],
    });
    assert.deepEqual(items.map((i) => i.weekday), [1, 3]);
    assert.deepEqual((await getSchedule(cls.id)).map((i) => i.weekday), [1, 3]);
    await rejects(saveSchedule({ classId: cls.id, userId: teacher.id, items: [{ weekday: 1, startTime: "21:00", endTime: "19:00", mode: "OFFLINE" }] }), "VALIDATION");
    assert.equal((await getSchedule(cls.id)).length, 2, "lịch cũ còn nguyên");
    await saveSchedule({ classId: cls.id, userId: teacher.id, items: [] });
    assert.equal((await getSchedule(cls.id)).length, 0);
    await rejects(saveSchedule({ classId: "khong-co", userId: teacher.id, items: [] }), "NOT_FOUND");
  });
});
