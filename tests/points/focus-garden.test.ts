/**
 * Xu tự học ở Vườn Tập Trung: giờ do máy chủ xác nhận, xu theo tổng phút trong ngày, không cộng dồn các mức, không cộng trùng (DB local).
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { POINTS, focusXuFor } from "@/lib/points/config";
import { vietnamDayStart } from "@/lib/points/engine";
import { claimFocusInTx, issueFocusToken, readFocusToken } from "@/lib/points/focus-garden";
import { createFixture, disconnect } from "../helpers/fixtures";

process.env.AUTH_SECRET ||= "test-secret";
const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});

const MIN = 60_000;
/** 10:00 sáng nay giờ VN: cả bài test nằm gọn trong một ngày dù chạy lúc nào */
const BASE = vietnamDayStart().getTime() + 10 * 60 * MIN;
const HOUR = 60 * MIN;

/** Nhận xu ở thời điểm `at` rồi dời giờ dòng sổ về đúng `at` (sổ tự ghi giờ thật của máy) */
async function claim(userId: string, token: unknown, minutes: unknown, at: number) {
  const r = await prisma.$transaction((tx) => claimFocusInTx(tx, { userId, token, minutes, now: new Date(at) }));
  const nonce = readFocusToken(token, userId, at)?.nonce;
  if (nonce) await prisma.pointLedger.updateMany({ where: { userId, key: `FOCUS:${nonce}` }, data: { createdAt: new Date(at) } });
  return r;
}

/** Học một phiên dài `min` phút, bắt đầu lúc `start` (ms), cất cây đúng lúc hết giờ */
const study = (userId: string, start: number, min: number) => claim(userId, issueFocusToken(userId, start), min, start + min * MIN);

describe("Xu Vườn Tập Trung", () => {
  test("mức thầy chốt: 1 giờ 30, 2 giờ 50, 3 giờ 80, treo lâu hơn vẫn 80", () => {
    assert.deepEqual(POINTS.focusGarden.tiers.map((t) => [t.minutes, t.xu]), [[60, 30], [120, 50], [180, 80]]);
    assert.deepEqual([0, 59, 60, 119, 120, 179, 180, 600].map(focusXuFor), [0, 0, 30, 30, 50, 50, 80, 80]);
  });

  test("một phiên 3 giờ được đúng 80, không phải 30 + 50 + 80, và không đẩy xu tích luỹ (Bảng Vàng)", async () => {
    const s = await fx.user();
    assert.deepEqual(await study(s.id, BASE, 180), { ok: true, earned: 80, today: 80, minutes: 180 });
    const w = await fx.wallet(s.id);
    assert.equal(w!.balance, 80);
    assert.equal(w!.lifetimeEarned, 0);
    assert.equal(w!.balance, await fx.ledgerSum(s.id));
  });

  test("nhiều phiên ngắn cộng tổng phút: chỉ cộng phần còn thiếu của từng mức, kịch 80 mỗi ngày", async () => {
    const s = await fx.user();
    const got: number[] = [];
    for (let i = 0; i < 8; i++) {
      const r = await study(s.id, BASE + i * 40 * MIN, 30);
      assert.ok(r.ok && r.minutes === (i + 1) * 30);
      got.push(r.ok ? r.earned : -1);
    }
    assert.deepEqual(got, [0, 30, 0, 20, 0, 30, 0, 0]);
    assert.equal(await fx.balance(s.id), 80);
  });

  test("sang ngày mới tính lại từ đầu", async () => {
    const s = await fx.user();
    await study(s.id, BASE, 120);
    assert.deepEqual(await study(s.id, BASE + 24 * HOUR, 60), { ok: true, earned: 30, today: 30, minutes: 60 });
    assert.equal(await fx.balance(s.id), 80);
  });

  test("trang khai khống số phút: chỉ tính giờ thật ở máy chủ, gửi nhiều vé liền nhau cũng không thêm phút", async () => {
    const s = await fx.user();
    const r = await claim(s.id, issueFocusToken(s.id, BASE), 600, BASE + 3 * MIN);
    assert.ok(r.ok && r.earned === 0 && r.minutes <= 4);
    for (let i = 1; i <= 100; i++) await claim(s.id, issueFocusToken(s.id, BASE + 3 * MIN + i), 600, BASE + 3 * MIN + i);
    const last = await claim(s.id, issueFocusToken(s.id, BASE + 4 * MIN), "abc", BASE + HOUR);
    assert.ok(last.ok && last.earned === 0 && last.minutes < 5);
    assert.equal(await fx.balance(s.id), 0);
  });

  test("gửi lại cùng vé không cộng thêm giờ và xu", async () => {
    const s = await fx.user();
    const t = issueFocusToken(s.id, BASE);
    assert.deepEqual(await claim(s.id, t, 60, BASE + HOUR), { ok: true, earned: 30, today: 30, minutes: 60 });
    assert.deepEqual(await claim(s.id, t, 180, BASE + 3 * HOUR), { ok: true, earned: 30, today: 30, minutes: 60 });
    assert.equal(await fx.balance(s.id), 30);
  });

  test("mở nhiều tab / bấm cùng lúc: cùng một quãng giờ chỉ tính một lần", async () => {
    const s = await fx.user();
    const now = Date.now();
    const tokens = Array.from({ length: 4 }, () => issueFocusToken(s.id, now - 60 * MIN));
    await Promise.all(tokens.map((t) => prisma.$transaction((tx) => claimFocusInTx(tx, { userId: s.id, token: t, minutes: 60 }), { timeout: 15000 })));
    assert.equal(await fx.balance(s.id), 30);
  });

  test("vé giả, vé của bạn khác, vé quá 12 giờ, tài khoản không tính xu: từ chối", async () => {
    const s = await fx.user();
    const other = await fx.user();
    const teacher = await fx.user({ role: "TEACHER" });
    const online = await fx.user({ studentType: "ONLINE" });
    const at = BASE + 30 * MIN;
    const good = issueFocusToken(s.id, BASE);
    assert.equal((await claim(s.id, good.slice(0, -2) + "xx", 30, at)).ok, false);
    assert.equal((await claim(s.id, null, 30, at)).ok, false);
    assert.equal((await claim(other.id, good, 30, at)).ok, false);
    assert.equal((await claim(s.id, good, 30, BASE + 13 * 60 * MIN)).ok, false);
    for (const u of [teacher, online]) assert.equal((await claim(u.id, issueFocusToken(u.id, BASE), 30, at)).ok, false);
    assert.equal(await fx.balance(s.id), 0);
  });
});
