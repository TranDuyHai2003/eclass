/**
 * Chuỗi tuần: nộp đủ bài về nhà tới hạn trong tuần thì +1 (lib/points/streak.ts).
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { lockWallet } from "@/lib/points/engine";
import { countWeekStreak, getHomeStreak, getWeekStreak, updateWeekStreak } from "@/lib/points/streak";
import { getVietnamWeekStart } from "@/lib/ranking/history-engine";
import { createFixture, disconnect, withPoints } from "../helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});

const DAY = 86_400_000;
const vn = (s: string) => new Date(`${s}+07:00`);
const now = vn("2027-01-01T10:00:00"); // thứ Sáu, tuần 28/12 tới 03/01
/** Bài tới hạn thứ Năm của tuần cách đây `ago` tuần; nộp lệch hạn `late` ngày, null = chưa nộp */
const w = (ago: number, late: number | null = 0) => {
  const due = new Date(vn("2026-12-31T20:00:00").getTime() - ago * 7 * DAY);
  return { due, submittedAt: late === null ? null : new Date(due.getTime() + late * DAY) };
};

describe("Luật chuỗi tuần", () => {
  test("nộp đủ mỗi tuần thì cộng dồn; tuần này chưa nộp đủ thì chưa cộng, chưa trừ", () => {
    assert.deepEqual(countWeekStreak([w(2), w(1), w(0)], now), { weeks: 3, best: 3, done: 1, total: 1, lit: true, lost: 0 });
    assert.deepEqual(countWeekStreak([w(2), w(1), w(0), w(0, null)], now), { weeks: 2, best: 2, done: 1, total: 2, lit: false, lost: 0 });
  });
  test("tuần đã qua thiếu một bài là đứt; giữ kỷ lục; nói được vừa mất mấy tuần", () => {
    assert.deepEqual(countWeekStreak([w(4), w(3), w(2), w(1), w(1, null)], now), { weeks: 0, best: 3, done: 0, total: 0, lit: false, lost: 3 });
    assert.equal(countWeekStreak([w(3), w(2, null), w(1), w(0)], now).weeks, 2);
  });
  test("tuần không có bài tới hạn thì chuỗi đứng yên; bài tuần sau chưa tính", () => {
    assert.equal(countWeekStreak([w(4), w(3), w(1)], now).weeks, 3);
    assert.deepEqual(countWeekStreak([w(1), w(-1, null)], now), { weeks: 1, best: 1, done: 0, total: 0, lit: false, lost: 0 });
  });
  test("nộp trễ trước hết Chủ nhật vẫn giữ; sang thứ Hai là muộn; nộp sớm từ tuần trước vẫn tính", () => {
    const due = vn("2026-12-24T20:00:00");
    const at = (s: string) => countWeekStreak([{ due, submittedAt: vn(s) }], now).weeks;
    assert.equal(at("2026-12-27T23:59:59"), 1);
    assert.equal(at("2026-12-28T00:00:00"), 0);
    assert.equal(at("2026-12-18T09:00:00"), 1);
  });
  test("hạn nửa đêm Chủ nhật tính theo giờ Việt Nam", () => {
    const s = countWeekStreak([{ due: vn("2027-01-03T23:59:00"), submittedAt: null }, { due: vn("2027-01-04T00:30:00"), submittedAt: null }], now);
    assert.equal(s.total, 1);
  });
});

describe("Chuỗi tuần từ dữ liệu thật", () => {
  const soon = () => new Date(getVietnamWeekStart().getTime() + 7 * DAY - 60_000);

  test("chỉ tính bài về nhà có hạn của khoá lớp mình; nộp ảnh hay làm trên web đều tính; lượt làm dở không tính", async () => {
    const c = await fx.cls();
    const s = await fx.user({ classId: c.id });
    const web = await fx.homeworkTest({ classIds: [c.id], dueDate: soon() });
    const photo = await fx.homeworkTest({ classIds: [c.id], dueDate: soon() });
    await fx.homeworkTest({ classIds: [c.id] }); // chưa đặt hạn
    await fx.homeworkTest({ classIds: [c.id], dueDate: soon(), type: "EXAM" });
    await fx.homeworkTest({ classIds: [(await fx.cls()).id], dueDate: soon() }); // lớp khác
    assert.deepEqual(await getWeekStreak(prisma, s.id), { weeks: 0, best: 0, done: 0, total: 2, lit: false, lost: 0 });
    await fx.attempt(web.test.id, s.id, null, null);
    assert.deepEqual((await getHomeStreak(prisma, s.id)).left.map((l) => l.lessonId).sort(), [web.lesson.id, photo.lesson.id].sort(), "trang chủ chỉ đúng hai bài còn thiếu");
    assert.equal((await getWeekStreak(prisma, s.id)).done, 0);
    await fx.attempt(web.test.id, s.id, 2);
    assert.deepEqual((await getHomeStreak(prisma, s.id)).left.map((l) => l.lessonId), [photo.lesson.id]);
    await prisma.homeworkSubmission.create({ data: { userId: s.id, lessonId: photo.lesson.id, attachments: [] } });
    assert.deepEqual(await getWeekStreak(prisma, s.id), { weeks: 1, best: 1, done: 2, total: 2, lit: true, lost: 0 });
  });

  test("hạn riêng của lớp thắng hạn chung; em chưa xếp lớp không lỗi; bài có hạn trước khi em vào lớp không tính", async () => {
    const c = await fx.cls();
    const s = await fx.user({ classId: c.id });
    const hw = await fx.homeworkTest({ classIds: [c.id], dueDate: new Date(Date.now() - 40 * DAY) });
    assert.equal((await getWeekStreak(prisma, s.id)).total, 0);
    await prisma.testDeadline.create({ data: { testId: hw.test.id, classId: c.id, dueDate: soon() } });
    assert.equal((await getWeekStreak(prisma, s.id)).total, 1);
    assert.equal((await getWeekStreak(prisma, (await fx.user()).id)).weeks, 0);
  });

  test("ghi ví khi tuần vừa đủ, thưởng mốc một lần mỗi tuần", async () => {
    const c = await fx.cls();
    const s = await fx.user({ classId: c.id });
    const hw = await fx.homeworkTest({ classIds: [c.id], dueDate: soon() });
    const run = () => prisma.$transaction(async (tx) => updateWeekStreak(tx, await lockWallet(tx, s.id)));
    await withPoints({ streak: { milestones: { 1: 50 }, every4WeeksAfter12: 0 } }, async () => {
      assert.equal(await run(), 0);
      await fx.attempt(hw.test.id, s.id, 5);
      assert.equal(await run(), 50);
      assert.equal(await run(), 0);
    });
    assert.equal((await fx.wallet(s.id))!.weekStreak, 1);
    assert.equal(await fx.balance(s.id), 50);
  });
});
