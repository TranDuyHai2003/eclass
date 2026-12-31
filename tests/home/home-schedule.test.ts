/** Lịch trên trang chủ học sinh: buổi tới, bài sẽ học, bài kế tiếp (lib/home/schedule.ts) — DB local */
import { test, describe, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { getHomeSchedule, getNextLessons, whenText } from "@/lib/home/schedule";
import { saveTopic, upcomingTopics } from "@/lib/attendance/topics";
import { createFixture, disconnect } from "../helpers/fixtures";

const fx = createFixture();
// Thứ 2 04/01/2027, 10:00 giờ VN
const now = new Date("2027-01-04T03:00:00Z");
const classIds: string[] = [];
after(async () => {
  await fx.cleanup();
  await prisma.studyClass.deleteMany({ where: { id: { in: classIds } } });
  await disconnect();
});

before(async () => {
  for (const n of ["A", "B"]) classIds.push((await prisma.studyClass.create({ data: { name: `${fx.tag} ${n}`, grade: 12 } })).id);
  const slot = (classId: string, weekday: number) => ({ classId, weekday, startTime: "18:45", endTime: "21:45" });
  await prisma.classSchedule.createMany({ data: [slot(classIds[0], 3), slot(classIds[0], 7), slot(classIds[1], 1), slot(classIds[1], 4)] });
  await saveTopic(classIds[0], "2027-01-06", "  Nguyên hàm   buổi 1 ");
  await saveTopic(classIds[1], "2027-01-04", "Ôn tập");
});

test("cách gọi ngày", () => {
  assert.equal(whenText("2027-01-04", "2027-01-04", "18:45"), "Tối nay");
  assert.equal(whenText("2027-01-04", "2027-01-04", "09:00"), "Hôm nay");
  assert.equal(whenText("2027-01-05", "2027-01-04", "18:45"), "Ngày mai, Thứ 3");
  assert.equal(whenText("2027-01-06", "2027-01-04", "18:45"), "Thứ 4 tới");
  assert.equal(whenText("2027-01-10", "2027-01-04", "18:45"), "Chủ nhật tới");
  assert.equal(whenText("2027-01-11", "2027-01-09", "18:45"), "Thứ 2 tới");
  assert.equal(whenText("2027-01-13", "2027-01-05", "18:45"), "Thứ 4 tuần sau");
});

describe("buổi học tới", () => {
  test("theo lịch lớp, kèm tên bài thầy ghi; ngày nghỉ thì sang buổi sau", async () => {
    const s = await fx.user({ role: "STUDENT", classId: classIds[0] });
    const r = await getHomeSchedule(s.id, false, now);
    assert.deepEqual([r?.next.day, r?.next.when, r?.next.topic], ["2027-01-06", "Thứ 4 tới", "Nguyên hàm buổi 1"]);
    assert.deepEqual(r?.week.filter((d) => d.hasClass).map((d) => d.label), ["T4", "CN"]);
    await prisma.sessionOverride.create({ data: { classId: classIds[0], day: "2027-01-06", kind: "CANCELLED", createdById: s.id } });
    const after = await getHomeSchedule(s.id, false, now);
    assert.deepEqual([after?.next.day, after?.next.topic], ["2027-01-10", null]);
  });
  test("em học chéo lớp thấy bài của đúng lớp ngồi hôm đó", async () => {
    const s = await fx.user({ role: "STUDENT", classId: classIds[0] });
    await prisma.studentScheduleSlot.createMany({ data: [{ studentId: s.id, classId: classIds[1], weekday: 1 }, { studentId: s.id, classId: classIds[0], weekday: 7 }] });
    const r = await getHomeSchedule(s.id, false, now);
    assert.deepEqual([r?.next.day, r?.next.topic], ["2027-01-04", "Ôn tập"]);
  });
  test("chưa có lịch, hoặc em học online mà lớp chỉ có buổi tại lớp → không hiện", async () => {
    const s = await fx.user({ role: "STUDENT", classId: classIds[0] });
    assert.equal(await getHomeSchedule(s.id, true, now), null);
    assert.equal(await getHomeSchedule((await fx.user({ role: "STUDENT" })).id, false, now), null);
  });
  test("để trống tên bài là xoá; quá dài thì báo", async () => {
    await saveTopic(classIds[1], "2027-01-07", "Bài A");
    await saveTopic(classIds[1], "2027-01-07", " ");
    assert.deepEqual(await upcomingTopics(classIds[1], now), { "2027-01-04": "Ôn tập" });
    await assert.rejects(saveTopic(classIds[1], "2027-01-07", "a".repeat(121)));
  });
});

test("bài kế tiếp: ngay sau bài vừa xong; học hết thì mở lại bài vừa xong", async () => {
  const teacher = await fx.user({ role: "TEACHER" });
  const s = await fx.user({ role: "STUDENT" });
  const c = await prisma.course.create({ data: { title: `${fx.tag} khoá`, userId: teacher.id, chapters: { create: { title: "C1", position: 0, lessons: { create: [0, 1, 2].map((position) => ({ title: `Bài ${position + 1}`, position })) } } } }, include: { chapters: { include: { lessons: { orderBy: { position: "asc" } } } } } });
  const L = c.chapters[0].lessons;
  const title = async () => (await getNextLessons(s.id, [c.id]))[c.id]?.title;
  assert.equal(await title(), "Bài 1");
  await prisma.progress.create({ data: { userId: s.id, lessonId: L[1].id, isCompleted: true } });
  assert.equal(await title(), "Bài 3");
  await prisma.progress.create({ data: { userId: s.id, lessonId: L[2].id, isCompleted: true } });
  assert.equal(await title(), "Bài 3");
});
