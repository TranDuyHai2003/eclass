/**
 * Bắt Ngỗng chạy trên cơ sở dữ liệu thật (DB local / CI): cộng xu một lần, gửi trùng, xếp hạng, đúng khối.
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { POINTS } from "@/lib/points/config";
import { finishBatNgongInTx, getBatNgongLeaderboard, issueBatNgongToken } from "@/lib/points/bat-ngong";
import { createFixture, disconnect } from "../helpers/fixtures";

process.env.AUTH_SECRET ||= "test-secret";
const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});

type Grade = 10 | 11 | 12;
const PRIZE = POINTS.batNgong.perStage;
const HARD = POINTS.batNgong.perStageHard;
const ago = () => Date.now() - 10 * 60_000;
const ticket = (userId: string, stage: 1 | 2 = 1, grade: Grade = 12, hard = false) => issueBatNgongToken({ userId, stage, grade, hard, now: ago() });
const finish = (userId: string, token: string, heartsLost: number, timeMs: number) =>
  prisma.$transaction((tx) => finishBatNgongInTx(tx, { userId, token, heartsLost, timeMs }), { timeout: 15000 });
async function student(classId: string) {
  return fx.user({ classId });
}
async function gradeClass(grade: Grade) {
  const c = await fx.cls();
  await prisma.studyClass.update({ where: { id: c.id }, data: { grade } });
  return c.id;
}

describe("Bắt Ngỗng trên DB thật", () => {
  test("Vừa sức 488, thắng Thử thách cộng bù đủ 588, mỗi ải một lần, không đẩy Bảng Vàng", async () => {
    const s = await student(await gradeClass(12));
    const first = await finish(s.id, ticket(s.id), 2, 140_000);
    assert.ok(first.ok && first.ranked && first.earned === PRIZE);
    const again = await finish(s.id, ticket(s.id, 1, 12, true), 1, 150_000);
    assert.ok(again.ok && again.earned === HARD - PRIZE);
    for (const hard of [true, false]) {
      const more = await finish(s.id, ticket(s.id, 1, 12, hard), 0, 150_000);
      assert.ok(more.ok && more.earned === 0);
    }
    const two = await finish(s.id, ticket(s.id, 2, 12, true), 3, 200_000);
    assert.ok(two.ok && two.earned === HARD);
    const easy = await finish(s.id, ticket(s.id, 2), 0, 200_000);
    assert.ok(easy.ok && easy.earned === 0);
    const w = await fx.wallet(s.id);
    assert.equal(w!.balance, 2 * HARD);
    assert.equal(w!.lifetimeEarned, 0);
    assert.equal(w!.balance, await fx.ledgerSum(s.id));
  });

  test("cùng lúc: một vé gửi 5 lần và 4 vé khác nhau vẫn chỉ cộng một lần", async () => {
    const s = await student(await gradeClass(12));
    const t = ticket(s.id);
    const same = await Promise.all(Array.from({ length: 5 }, () => finish(s.id, t, 1, 130_000)));
    assert.ok(same.every((r) => r.ok && r.earned === PRIZE));
    await Promise.all(Array.from({ length: 4 }, () => finish(s.id, ticket(s.id), 1, 131_000)));
    assert.equal(await fx.balance(s.id), PRIZE);
  });

  test("chọn khối thấp hơn lớp mình: không hạng, không xu", async () => {
    const s = await student(await gradeClass(12));
    const r = await finish(s.id, ticket(s.id, 1, 10), 0, 120_000);
    assert.ok(r.ok && !r.ranked && r.earned === 0);
    assert.equal(await fx.balance(s.id), 0);
  });

  test("ít mất tim đứng trên, rồi tới nhanh hơn; không lộ email và mã tài khoản", async () => {
    const classId = await gradeClass(11);
    const [a, b, c] = [await student(classId), await student(classId), await student(classId)];
    await finish(a.id, ticket(a.id, 2, 11), 3, 180_000);
    await finish(b.id, ticket(b.id, 2, 11), 2, 250_000);
    await finish(c.id, ticket(c.id, 2, 11), 3, 170_000);
    const rank = async (id: string) => (await getBatNgongLeaderboard(prisma, { userId: id, stage: 2, hard: false })).me!.rank;
    const [ra, rb, rc] = [await rank(a.id), await rank(b.id), await rank(c.id)];
    assert.ok(rb < rc && rc < ra);
    const raw = JSON.stringify(await getBatNgongLeaderboard(prisma, { userId: a.id, stage: 2, hard: false }));
    assert.ok(!raw.includes("@test.local") && !raw.includes(b.id));
  });
});
