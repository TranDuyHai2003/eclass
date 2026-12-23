/**
 * Xu tự học ở Vườn Tập Trung: giờ do máy chủ xác nhận, trần mỗi cây / mỗi ngày, không cộng trùng (DB local).
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { POINTS } from "@/lib/points/config";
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
const { perBlock, dailyCap, blockMinutes } = POINTS.focusGarden;

/** Nhận xu ở thời điểm `at` rồi dời giờ dòng sổ về đúng `at` (sổ tự ghi giờ thật của máy) */
async function claim(userId: string, token: unknown, minutes: unknown, at: number) {
  const r = await prisma.$transaction((tx) => claimFocusInTx(tx, { userId, token, minutes, now: new Date(at) }));
  const nonce = readFocusToken(token, userId, at)?.nonce;
  if (nonce) await prisma.pointLedger.updateMany({ where: { userId, key: `FOCUS:${nonce}` }, data: { createdAt: new Date(at) } });
  return r;
}

describe("Xu Vườn Tập Trung", () => {
  test("mức vừa phải: kịch trần cả tuần không hơn một lần được duyệt chữa bài", () => {
    assert.ok(dailyCap * 7 <= POINTS.homeworkReview.partial);
    assert.ok(dailyCap < POINTS.homeworkSubmit);
  });

  test("học đủ 25 phút +10, chưa đủ thì 0, và không đẩy xu tích luỹ (Bảng Vàng)", async () => {
    const s = await fx.user();
    const t = issueFocusToken(s.id, BASE);
    assert.deepEqual(await claim(s.id, t, 24, BASE + 24 * MIN - 1), { ok: true, earned: 0, today: 0 });
    assert.deepEqual(await claim(s.id, t, blockMinutes, BASE + 25 * MIN), { ok: true, earned: perBlock, today: perBlock });
    const w = await fx.wallet(s.id);
    assert.equal(w!.balance, perBlock);
    assert.equal(w!.lifetimeEarned, 0);
    assert.equal(w!.balance, await fx.ledgerSum(s.id));
  });

  test("trang khai khống số phút: chỉ tính giờ thật ở máy chủ", async () => {
    const s = await fx.user();
    const r = await claim(s.id, issueFocusToken(s.id, BASE), 600, BASE + 3 * MIN);
    assert.deepEqual(r, { ok: true, earned: 0, today: 0 });
    assert.equal((await claim(s.id, issueFocusToken(s.id, BASE), "abc", BASE + 60 * MIN)).ok && (await fx.balance(s.id)), 0);
  });

  test("một cây tối đa 2 khối; gửi lại cùng vé không cộng thêm", async () => {
    const s = await fx.user();
    const t = issueFocusToken(s.id, BASE);
    assert.deepEqual(await claim(s.id, t, 180, BASE + 180 * MIN), { ok: true, earned: 2 * perBlock, today: 2 * perBlock });
    assert.deepEqual(await claim(s.id, t, 300, BASE + 300 * MIN), { ok: true, earned: 2 * perBlock, today: 2 * perBlock });
    assert.equal(await fx.balance(s.id), 2 * perBlock);
  });

  test("mở nhiều tab / bấm cùng lúc: cùng một quãng giờ chỉ tính một lần", async () => {
    const s = await fx.user();
    const now = Date.now();
    const tokens = Array.from({ length: 4 }, () => issueFocusToken(s.id, now - 50 * MIN));
    await Promise.all(tokens.map((t) => prisma.$transaction((tx) => claimFocusInTx(tx, { userId: s.id, token: t, minutes: 50 }))));
    assert.equal(await fx.balance(s.id), 2 * perBlock);
  });

  test("trần mỗi ngày, sang ngày mới tính lại", async () => {
    const s = await fx.user();
    let got = 0;
    for (let i = 0; i < 4; i++) {
      const at = BASE + i * 60 * MIN;
      const r = await claim(s.id, issueFocusToken(s.id, at), 50, at + 50 * MIN);
      if (r.ok) got += r.earned;
    }
    assert.equal(got, dailyCap);
    const next = BASE + 24 * 60 * MIN;
    assert.deepEqual(await claim(s.id, issueFocusToken(s.id, next), 25, next + 25 * MIN), { ok: true, earned: perBlock, today: perBlock });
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
