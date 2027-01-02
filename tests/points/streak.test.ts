/**
 * Chuỗi buổi: nộp đủ bài trước hạn của buổi thì +1, lỡ thì lửa đóng băng, nộp bù kịp thì cháy lại, mỗi chuỗi một lượt (lib/points/streak.ts).
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { lockWallet } from "@/lib/points/engine";
import { getHomeStreak, getStreak, readStreak, updateStreak, type StreakWork } from "@/lib/points/streak";
import { vnDay } from "@/shared/vn-date";
import { createFixture, disconnect, withPoints } from "../helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const vn = (s: string) => new Date(`${s}:00+07:00`);
/** Buổi thứ n, mỗi tuần một buổi, 18:00 Chủ nhật, buổi 1 = 10/01/2027 */
const end = (n: number) => new Date(vn("2027-01-10T18:00").getTime() + (n - 1) * 7 * DAY);
/** Bài của buổi n, nộp lệch hạn ngần này ngày (âm = sớm), null = chưa nộp */
const w = (n: number, late: number | null = -1): StreakWork => ({ due: end(n), submittedAt: late === null ? null : new Date(end(n).getTime() + late * DAY) });
/** Lúc này = `days` ngày sau hạn buổi n */
const at = (n: number, days = 1) => new Date(end(n).getTime() + days * DAY);
const read = (work: StreakWork[], now: Date, off: string[] = []) => readStreak(work, now, new Set(off)).streak;
const pick = (work: StreakWork[], now: Date, off: string[] = []) => {
  const { count, frozen, revived, lost } = read(work, now, off);
  return { count, frozen, revived, lost };
};
const on = (count: number, revived = false) => ({ count, frozen: false, revived, lost: 0 });
const ice = (count: number) => ({ count, frozen: true, revived: false, lost: 0 });
const dead = (lost: number) => ({ count: 0, frozen: false, revived: false, lost });

describe("Giữ chuỗi", () => {
  test("mỗi buổi nộp đủ thì +1, nộp sớm +1 ngay; đúng giờ hạn vẫn kịp", () => {
    assert.deepEqual(read([w(1), w(2), w(3)], at(2)), { count: 3, best: 3, done: 1, total: 1, due: end(3), lit: true, frozen: false, revived: false, lost: 0 });
    assert.equal(read([w(1, 0)], at(1)).count, 1);
  });
  test("buổi tới chưa đủ: chưa cộng, chưa đứt, nói đúng còn mấy bài và hạn", () => {
    assert.deepEqual(read([w(1), w(2), w(3), w(3, null)], at(2)), { count: 2, best: 2, done: 1, total: 2, due: end(3), lit: false, frozen: false, revived: false, lost: 0 });
  });
  test("hai bài khác giờ cùng ngày là một buổi; hai ngày là hai buổi; hạn 0:00 thuộc ngày hôm trước", () => {
    const on10 = { due: vn("2027-01-10T23:59"), submittedAt: end(1) };
    const midnight = { due: vn("2027-01-11T00:00"), submittedAt: end(1) };
    assert.equal(read([w(1), on10, midnight], at(1)).count, 1);
    assert.equal(read([w(1), { due: vn("2027-01-14T18:00"), submittedAt: end(1) }], at(1)).count, 2);
  });
  test("không có bài mới thì đứng yên bao lâu cũng được", () => {
    assert.deepEqual(read([w(1), w(2)], at(9)), { count: 2, best: 2, done: 0, total: 0, due: null, lit: false, frozen: false, revived: false, lost: 0 });
  });
  test("nộp trước bài của buổi sau không nhảy qua buổi đang thiếu", () => {
    assert.equal(read([w(1), w(2, null), w(3, -8)], at(1)).count, 1);
    assert.equal(read([w(1), w(2), w(3, -8)], at(1)).count, 3);
  });
  test("lớp báo nghỉ đúng hôm tới hạn: chưa nộp không đứt, nộp đủ vẫn +1", () => {
    const off = [vnDay(end(2))];
    assert.deepEqual(pick([w(1), w(2, null), w(3)], at(3), off), on(2));
    assert.deepEqual(pick([w(1), w(2), w(3)], at(3), off), on(3));
  });
  test("chưa từng nộp bài nào: không có gì để đóng băng", () => {
    assert.deepEqual(pick([w(1, null), w(2, null)], at(2)), dead(0));
  });
});

describe("Đóng băng, hồi sinh, tắt", () => {
  test("vừa qua hạn một phút mà thiếu bài: đóng băng, giữ nguyên số buổi, chỉ ra bài phải nộp bù và hạn bù", () => {
    const miss = w(3, null);
    const r = readStreak([w(1), w(2), w(3), miss, w(4, null)], new Date(end(3).getTime() + 60_000));
    assert.deepEqual(r.streak, { count: 2, best: 2, done: 1, total: 2, due: end(4), lit: false, frozen: true, revived: false, lost: 0 });
    assert.deepEqual(r.left, [miss]);
  });
  test("chưa có buổi kế tiếp thì đóng băng chờ, không tắt", () => {
    assert.deepEqual(pick([w(1), w(2, null)], at(8)), ice(1));
    assert.equal(read([w(1), w(2, null)], at(8)).due, null);
  });
  test("nộp bù trước buổi kế tiếp: cháy lại, số buổi giữ nguyên, rồi lên tiếp", () => {
    assert.deepEqual(pick([w(1), w(2), w(3, 2), w(4, null)], at(3, 3)), on(2, true));
    assert.deepEqual(pick([w(1), w(2), w(3, 2), w(4)], at(4)), on(3, true));
  });
  test("nộp bù mới được một trong hai bài thì vẫn đóng băng", () => {
    assert.deepEqual(pick([w(1), w(2, 1), w(2, null)], at(2, 2)), ice(1));
  });
  test("không nộp bù kịp: tới hạn buổi kế tiếp thì tắt; buổi đó nộp đủ thì thắp chuỗi mới", () => {
    assert.deepEqual(pick([w(1), w(2), w(3, null), w(4, null)], at(4)), dead(2));
    assert.deepEqual(pick([w(1), w(2), w(3, null), w(4)], at(4)), on(1));
    assert.deepEqual(pick([w(1), w(2), w(3, 8), w(4)], at(4, 2)), on(1), "bù sau hạn buổi kế tiếp là muộn");
  });
  test("nộp trước buổi kế tiếp trong lúc đóng băng: vẫn đóng băng tới khi bù đủ, bù xong tính luôn", () => {
    assert.deepEqual(pick([w(1), w(2, null), w(3, -6)], at(2, 2)), ice(1));
    assert.deepEqual(pick([w(1), w(2, 2), w(3, -6)], at(2, 2)), on(2, true));
  });
  test("mỗi chuỗi một lượt: lỡ lần hai là tắt ngay; chuỗi mới có lượt mới", () => {
    assert.deepEqual(pick([w(1), w(2, 1), w(3), w(4, null)], at(4)), dead(2));
    assert.deepEqual(pick([w(1), w(2, 1), w(3), w(4, null), w(5), w(6, null)], at(6)), ice(1));
  });
  test("lửa tắt thì vẫn nói là tắt cho tới khi thắp lại; kỷ lục giữ nguyên", () => {
    const s = read([w(1), w(2), w(3), w(4, null), w(5, null), w(6, null)], at(6));
    assert.deepEqual([s.count, s.lost, s.best], [0, 3, 3]);
  });
  test("buổi kế tiếp mà lớp nghỉ thì hạn nộp bù lùi sang buổi sau nữa", () => {
    const work = [w(1), w(2, null), w(3, null), w(4, null)];
    assert.deepEqual(read(work, at(3), [vnDay(end(3))]).due, end(4));
    assert.deepEqual(pick(work, at(3), [vnDay(end(3))]), ice(1));
  });
});

describe("Đổi từ chuỗi tuần: em đang có chuỗi không bị mất", () => {
  const old = (day: string, submitted: string | null) => ({ due: vn(`${day}T20:00`), submittedAt: submitted ? vn(submitted) : null });
  const now = vn("2027-01-02T14:00");
  test("bài hạn trước 04/01 nộp trễ trong tuần vẫn tính; sang tuần sau là lỡ, lỡ thì về 0 như cũ, không tốn lượt", () => {
    assert.deepEqual(pick([old("2026-12-17", "2026-12-20T23:59"), old("2026-12-24", "2026-12-24T19:00")], now), on(2));
    assert.deepEqual(pick([old("2026-12-17", "2026-12-21T00:00"), old("2026-12-24", "2026-12-24T19:00")], now), on(1));
    assert.deepEqual(pick([old("2026-12-10", "2026-12-10T19:00"), old("2026-12-17", null)], now), dead(1));
  });
  test("bài hạn trong tuần đổi luật còn nộp được tới hết Chủ nhật 03/01", () => {
    const work = [old("2026-12-24", "2026-12-24T19:00"), old("2026-12-31", null)];
    assert.deepEqual(pick(work, now), on(1));
    assert.deepEqual(pick(work, vn("2027-01-04T00:01")), dead(1));
  });
  test("chuỗi cũ nối thẳng sang luật mới", () => {
    assert.deepEqual(pick([old("2026-12-24", "2026-12-24T19:00"), w(1, null)], at(1)), ice(1));
  });
});

describe("Từ dữ liệu thật", () => {
  const soon = () => new Date(Date.now() + 2 * DAY);

  test("chỉ tính bài về nhà có hạn của khoá lớp mình; nộp ảnh hay làm trên web đều tính; lượt làm dở không tính", async () => {
    const due = soon();
    const c = await fx.cls();
    const s = await fx.user({ classId: c.id });
    const web = await fx.homeworkTest({ classIds: [c.id], dueDate: due });
    const photo = await fx.homeworkTest({ classIds: [c.id], dueDate: due });
    await fx.homeworkTest({ classIds: [c.id] }); // chưa đặt hạn
    await fx.homeworkTest({ classIds: [c.id], dueDate: due, type: "EXAM" });
    await fx.homeworkTest({ classIds: [(await fx.cls()).id], dueDate: due }); // lớp khác
    assert.deepEqual(await getStreak(prisma, s.id), { count: 0, best: 0, done: 0, total: 2, due, lit: false, frozen: false, revived: false, lost: 0 });
    await fx.attempt(web.test.id, s.id, null, null);
    assert.deepEqual((await getHomeStreak(prisma, s.id)).left.map((l) => l.lessonId).sort(), [web.lesson.id, photo.lesson.id].sort(), "trang chủ chỉ đúng hai bài còn thiếu");
    assert.equal((await getStreak(prisma, s.id)).done, 0);
    await fx.attempt(web.test.id, s.id, 2);
    assert.deepEqual((await getHomeStreak(prisma, s.id)).left.map((l) => l.lessonId), [photo.lesson.id]);
    await prisma.homeworkSubmission.create({ data: { userId: s.id, lessonId: photo.lesson.id, attachments: [] } });
    const full = await getStreak(prisma, s.id);
    assert.deepEqual([full.count, full.done, full.lit], [1, 2, true]);
  });

  test("hạn riêng của lớp thắng hạn chung; em chưa xếp lớp không lỗi; bài có hạn trước khi em vào lớp không tính", async () => {
    const c = await fx.cls();
    const s = await fx.user({ classId: c.id });
    const hw = await fx.homeworkTest({ classIds: [c.id], dueDate: new Date(Date.now() - 40 * DAY) });
    assert.equal((await getStreak(prisma, s.id)).total, 0);
    await prisma.testDeadline.create({ data: { testId: hw.test.id, classId: c.id, dueDate: soon() } });
    assert.equal((await getStreak(prisma, s.id)).total, 1);
    assert.equal((await getStreak(prisma, (await fx.user()).id)).count, 0);
  });

  test("trang chủ lúc đóng băng chỉ đúng bài phải nộp bù; lớp báo nghỉ hôm đó thì không đóng băng, học bù trong ngày thì vẫn tính", async () => {
    const c = await fx.cls();
    const s = await fx.user({ classId: c.id });
    await prisma.user.update({ where: { id: s.id }, data: { createdAt: vn("2027-01-05T08:00") } });
    const [a, b] = [await fx.homeworkTest({ classIds: [c.id], dueDate: end(1) }), await fx.homeworkTest({ classIds: [c.id], dueDate: end(2) })];
    await prisma.homeworkSubmission.create({ data: { userId: s.id, lessonId: a.lesson.id, attachments: [], createdAt: at(1, -1) } });
    const ice = await getHomeStreak(prisma, s.id, at(2));
    assert.equal(ice.streak.frozen, true);
    assert.deepEqual(ice.left.map((l) => l.lessonId), [b.lesson.id]);
    const day = vnDay(end(2));
    await prisma.sessionOverride.create({ data: { classId: c.id, day, kind: "CANCELLED", createdById: s.id } });
    assert.equal((await getStreak(prisma, s.id, at(2))).frozen, false);
    await prisma.sessionOverride.create({ data: { classId: c.id, day, kind: "EXTRA", startTime: "20:00", endTime: "21:00", createdById: s.id } });
    assert.equal((await getStreak(prisma, s.id, at(2))).frozen, true);
  });

  test("ghi ví khi buổi vừa đủ, thưởng mốc một lần mỗi buổi; nộp đủ hai buổi cùng lúc thì nhận cả hai mốc", async () => {
    const c = await fx.cls();
    const s = await fx.user({ classId: c.id });
    const hw = await fx.homeworkTest({ classIds: [c.id], dueDate: soon() });
    const later = await fx.homeworkTest({ classIds: [c.id], dueDate: new Date(Date.now() + 5 * DAY) });
    const run = () => prisma.$transaction(async (tx) => updateStreak(tx, await lockWallet(tx, s.id)));
    await withPoints({ streak: { milestones: { 1: 50, 2: 70 }, every4WeeksAfter12: 0 } }, async () => {
      await fx.attempt(later.test.id, s.id, 5);
      assert.equal(await run(), 0);
      await fx.attempt(hw.test.id, s.id, 5);
      assert.equal(await run(), 120);
      assert.equal(await run(), 0);
    });
    assert.equal((await fx.wallet(s.id))!.weekStreak, 2);
    assert.equal(await fx.balance(s.id), 120);
  });
});
