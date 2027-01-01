/**
 * Web tự đặt hạn nộp BTVN theo lịch lớp (lib/auto-deadline*.ts). Thầy 02/01/2027: bài dạy Chủ nhật thì Chủ nhật lần sau phải nộp.
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { autoDueDate } from "@/lib/auto-deadline-rule";
import { setAutoDeadlines, suggestDeadlines } from "@/lib/auto-deadline";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});

const vn = (s: string) => new Date(`${s}:00+07:00`);
const s = (weekday: number, startTime = "18:00", endTime = "20:00") => ({ weekday, startTime, endTime, mode: "OFFLINE" as const });
const off = (day: string) => ({ day, kind: "CANCELLED" as const });
const extra = (day: string, startTime = "18:00", endTime = "20:00") => ({ day, kind: "EXTRA" as const, startTime, endTime, mode: "OFFLINE" as const });
/** 03/01/2027 là Chủ nhật */
const due = (items: ReturnType<typeof s>[], now: string, ov: Parameters<typeof autoDueDate>[1] = []) => autoDueDate(items, ov, vn(now)).toISOString();
const is = (s: string) => vn(s).toISOString();

describe("Luật: dạy hôm nào, cùng thứ tuần sau nộp, đúng giờ vào học", () => {
  test("lớp học Chủ nhật: đăng tối trước, trong buổi, tối sau, hai hôm sau đều nộp Chủ nhật tuần sau", () => {
    for (const now of ["2027-01-02T22:00", "2027-01-03T17:00", "2027-01-03T19:00", "2027-01-03T23:30", "2027-01-05T21:00"])
      assert.equal(due([s(7)], now), is("2027-01-10T18:00"), now);
  });
  test("lớp hai buổi (T2, T5): bài gắn với buổi gần lúc đăng nhất", () => {
    const c = [s(1), s(4)];
    assert.equal(due(c, "2027-01-04T21:00"), is("2027-01-11T18:00"), "tối T2 → T2 sau");
    assert.equal(due(c, "2027-01-05T21:00"), is("2027-01-11T18:00"), "tối T3 → vẫn bài T2");
    assert.equal(due(c, "2027-01-06T22:00"), is("2027-01-14T18:00"), "tối T4 → bài T5");
    assert.equal(due(c, "2027-01-08T08:00"), is("2027-01-14T18:00"), "sáng T6 → bài T5");
  });
  test("không bao giờ cho dưới 3 ngày để làm, dù đăng lúc nào trong tuần", () => {
    for (const c of [[s(7)], [s(1), s(4)], [s(2), s(4), s(6)]])
      for (let h = 0; h < 168; h++) {
        const now = new Date(vn("2027-01-04T00:00").getTime() + h * 3_600_000);
        const days = (autoDueDate(c, [], now).getTime() - now.getTime()) / 86_400_000;
        assert.ok(days > 3 && days < 11, `${now.toISOString()} → ${days} ngày`);
      }
  });
  test("tuần sau nghỉ → buổi kế tiếp của lớp; có học bù thì nộp buổi bù", () => {
    assert.equal(due([s(7)], "2027-01-03T21:00", [off("2027-01-10")]), is("2027-01-17T18:00"));
    assert.equal(due([s(7)], "2027-01-03T21:00", [off("2027-01-10"), extra("2027-01-12", "19:00", "21:00")]), is("2027-01-12T19:00"));
    assert.equal(due([s(1), s(4)], "2027-01-04T21:00", [off("2027-01-11")]), is("2027-01-14T18:00"));
  });
  test("hôm nay nghỉ thì không coi là ngày dạy; dạy buổi bù thì tính từ buổi bù", () => {
    assert.equal(due([s(1), s(4)], "2027-01-04T21:00", [off("2027-01-04")]), is("2027-01-14T18:00"), "T2 nghỉ → gần nhất là T5");
    assert.equal(due([s(7)], "2027-01-06T21:00", [off("2027-01-03"), extra("2027-01-06")]), is("2027-01-17T18:00"), "bù T4, T4 sau không học → Chủ nhật kế tiếp");
  });
  test("hai ca một ngày: nộp vào đúng ca đã học", () => {
    assert.equal(due([s(7, "08:00", "10:00"), s(7, "14:00", "16:00")], "2027-01-03T16:30"), is("2027-01-10T14:00"));
  });
  test("lớp chưa có lịch, hoặc nghỉ dài không thấy buổi nào → 7 ngày sau, 23:59", () => {
    assert.equal(due([], "2027-01-03T21:00"), is("2027-01-10T23:59"));
    assert.equal(due([s(7)], "2027-01-03T21:00", ["03", "10", "17", "24", "31"].map((d) => off(`2027-01-${d}`)).concat(off("2027-02-07"))), is("2027-01-10T23:59"));
  });
  test("qua năm mới, gần nửa đêm vẫn đúng ngày giờ Việt Nam", () => {
    assert.equal(due([s(4)], "2026-12-31T23:50"), is("2027-01-07T18:00"));
  });
});

describe("Đặt vào bài thật", () => {
  const now = vn("2027-01-03T21:00");
  const two = async () => {
    const [a, b] = [await fx.cls(`${fx.tag}-A${Math.random()}`), await fx.cls(`${fx.tag}-B${Math.random()}`)];
    await prisma.classSchedule.createMany({ data: [{ classId: a.id, ...s(7) }, { classId: b.id, ...s(6, "08:00", "10:00") }] });
    return { a, b };
  };
  const dues = async (lessonId: string) => {
    const t = await prisma.testDeadline.findMany({ where: { test: { lessonId } } });
    const h = await prisma.homeworkDeadline.findMany({ where: { lessonId } });
    const f = (r: { classId: string; dueDate: Date }[]) => Object.fromEntries(r.map((d) => [d.classId, d.dueDate.toISOString()]));
    return { test: f(t), photo: f(h) };
  };

  test("một bài hai lớp: mỗi lớp một hạn theo lịch mình, đề online và nộp ảnh cùng hạn", async () => {
    const { a, b } = await two();
    const { lesson } = await fx.homeworkTest({ classIds: [a.id, b.id] });
    const list = await setAutoDeadlines(lesson.id, now);
    assert.equal(list.length, 2);
    const want = { [a.id]: is("2027-01-10T18:00"), [b.id]: is("2027-01-09T08:00") };
    assert.deepEqual(await dues(lesson.id), { test: want, photo: want });
  });

  test("bài chỉ nộp ảnh cũng có hạn; đề thi thì không đụng", async () => {
    const { a } = await two();
    const photo = await fx.homeworkLesson({ classIds: [a.id] });
    await setAutoDeadlines(photo.id, now);
    assert.deepEqual(await dues(photo.id), { test: {}, photo: { [a.id]: is("2027-01-10T18:00") } });
    const { lesson } = await fx.homeworkTest({ classIds: [a.id], type: "EXAM" });
    await setAutoDeadlines(lesson.id, now);
    assert.deepEqual((await dues(lesson.id)).test, {});
  });

  test("hạn thầy đặt luôn thắng: giữ hạn lớp đã có (chép sang đề mới gắn), đề có hạn chung thì không đặt gì", async () => {
    const { a, b } = await two();
    const mine = vn("2027-01-20T20:00");
    const x = await fx.homeworkTest({ classIds: [a.id, b.id] });
    await prisma.homeworkDeadline.create({ data: { lessonId: x.lesson.id, classId: a.id, dueDate: mine } });
    await setAutoDeadlines(x.lesson.id, now);
    assert.deepEqual((await dues(x.lesson.id)).test, { [a.id]: mine.toISOString(), [b.id]: is("2027-01-09T08:00") });
    const y = await fx.homeworkTest({ classIds: [a.id], dueDate: mine });
    assert.deepEqual(await setAutoDeadlines(y.lesson.id, now), []);
    assert.deepEqual(await dues(y.lesson.id), { test: {}, photo: {} });
  });

  test("khoá không gắn lớp, chương ẩn, bài không tồn tại → không đặt", async () => {
    const { a } = await two();
    assert.deepEqual(await setAutoDeadlines((await fx.homeworkTest({})).lesson.id, now), []);
    const hidden = await fx.homeworkLesson({ classIds: [a.id] });
    await prisma.chapter.update({ where: { id: hidden.chapterId }, data: { isHidden: true } });
    assert.deepEqual(await suggestDeadlines(hidden.id, now), []);
    assert.deepEqual(await setAutoDeadlines("khong-co", now), []);
  });
});
