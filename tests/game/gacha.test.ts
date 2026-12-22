/**
 * Rương bí ẩn: tỉ lệ (mô phỏng RNG giả), bảo hiểm lần 5, trùng → xu, bất biến sổ–ví, trần ngày, đồng thời, điều kiện — DB local.
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { CHESTS, GROUP_WEIGHTS, fallbackMoney, RARITY_ORDER, physicalRarity, poolFor, ratesTable, roll, rollRarity, type PhysicalPrize } from "@/lib/game/gacha-shared";
import { physicalPrizesFor, pullInTx, pullsToday } from "@/lib/game/gacha";
import { closeWithRefund, expireStaleRedemptions } from "@/lib/points/redemption";
import { DUPLICATE_REFUND, ITEMS } from "@/lib/game/items";
import { CHEST_LIMITS } from "@/lib/game/game-config-shared";
import { createFixture, disconnect } from "../helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});

/** RNG giả xác định (mulberry32) */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pull = (userId: string, chest: "xu" | "gem" = "xu", rng?: () => number, now?: Date) => prisma.$transaction((tx) => pullInTx(tx, userId, chest, rng, now));
const consistent = async (userId: string) => {
  const w = await fx.wallet(userId);
  assert.equal(w!.balance, await fx.ledgerSum(userId, "XU"), "xu khớp sổ");
  assert.equal(w!.gems, await fx.ledgerSum(userId, "GEM"), "ngọc khớp sổ");
};

/** Bộ quà hiện vật mẫu của tiệm (lib/points/templates.ts, giá = tiền thật ÷ 3,6) — để mô phỏng rương có quà hiện vật */
const SHOP_GIFTS: PhysicalPrize[] = [1400, 2300, 3400, 4200, 7000, 8400, 11200, 13900, 19500, 22300, 33400].map((price, i) => ({ rewardId: `g${i}`, title: `Quà ${i}`, price }));

/** Trung bình mỗi lượt khi đã có MỌI món: xu nhận lại (trùng đồ + gói xu) và giá trị quà hiện vật (theo giá tiệm) */
function average(chest: "xu" | "gem", gifts: PhysicalPrize[], n = 100_000) {
  const rng = seeded(20261222);
  const owned = new Set(ITEMS.map((i) => i.id));
  let pity = 0;
  let xu = 0;
  let gift = 0;
  let gifts_ = 0;
  for (let i = 0; i < n; i++) {
    const r = roll(chest, rng, pity, owned, gifts);
    pity = r.pityAfter;
    if (r.outcome.kind === "item") xu += r.outcome.refundXu;
    else if (r.outcome.kind === "xu") xu += r.outcome.amount;
    else if (r.outcome.kind === "physical") {
      gift += r.outcome.price;
      gifts_++;
    }
  }
  return { xu: xu / n, gift: gift / n, giftRate: gifts_ / n };
}

describe("Rương không phải máy in xu (26/11/2026)", () => {
  test("22/12: rương có quà hiện vật + gói 1 000 / 2 000 / 5 000 xu — Rương Xu vẫn không lãi xu, tổng giá trị (cả quà) dưới giá mở", () => {
    const cost = (CHESTS.xu.cost as { xu: number }).xu;
    const a = average("xu", SHOP_GIFTS);
    assert.ok(a.xu < CHEST_LIMITS.xuMin, `xu trung bình ${a.xu.toFixed(0)} ≥ ${CHEST_LIMITS.xuMin}`);
    assert.ok(a.xu + a.gift < cost, `xu + quà ${(a.xu + a.gift).toFixed(0)} ≥ giá ${cost}`);
    assert.ok(a.giftRate > 0.005 && a.giftRate < 0.05, `tỉ lệ ra quà hiện vật ${(a.giftRate * 100).toFixed(2)}%`);
    // học sinh online (không có quà hiện vật): phần trọng số dồn sang nhóm khác mà vẫn không lãi xu
    const online = average("xu", []);
    assert.ok(online.xu < CHEST_LIMITS.xuMin, `online: xu trung bình ${online.xu.toFixed(0)}`);
    assert.equal(online.giftRate, 0);
    // Rương Ngọc (ngọc chỉ thầy phát) ra quà hiện vật nhiều hơn hẳn Rương Xu
    assert.ok(average("gem", SHOP_GIFTS, 30_000).giftRate > a.giftRate * 3);
  });

  test("22/12: mỗi bậc có trọng số nhóm, quà hiện vật xếp bậc theo giá tiệm, bảng tỉ lệ hiện phần trăm nhóm", () => {
    for (const chest of Object.values(CHESTS))
      for (const rr of RARITY_ORDER) if ((chest.rates[rr] ?? 0) > 0) assert.ok(GROUP_WEIGHTS[chest.id][rr], `${chest.id}/${rr} thiếu trọng số`);
    assert.deepEqual([1400, 2300, 4200, 8400].map(physicalRarity), ["common", "rare", "epic", "legendary"]);
    const rows = ratesTable("xu", SHOP_GIFTS);
    const leg = rows.find((x) => x.rarity === "legendary")!;
    assert.ok(leg.groups.some((g) => g.group === "physical") && leg.prizes.some((p) => p.startsWith("🎁")));
    assert.ok(leg.prizes.includes("5.000 xu"));
    assert.ok(rows.every((x) => Math.abs(x.groups.reduce((s2, g) => s2 + g.percent, 0) - 100) <= 2));
    assert.ok(!ratesTable("xu").some((x) => x.groups.some((g) => g.group === "physical")), "không có quà hiện vật thì không hiện nhóm đó");
  });

  test("đã sở hữu MỌI món: trung bình xu nhận lại mỗi lượt Rương Xu vẫn thấp hơn giá mở", () => {
    const rng = seeded(20261126);
    const owned = new Set(ITEMS.map((i) => i.id));
    const cost = (CHESTS.xu.cost as { xu: number }).xu;
    let pity = 0;
    let xu = 0;
    const N = 100_000;
    for (let i = 0; i < N; i++) {
      const r = roll("xu", rng, pity, owned);
      pity = r.pityAfter;
      if (r.outcome.kind === "item") xu += r.outcome.refundXu;
      else if (r.outcome.kind === "xu") xu += r.outcome.amount;
    }
    const avg = xu / N;
    assert.ok(avg < cost * 0.85, `trung bình ${avg.toFixed(0)} xu/lượt, giá ${cost}`);
    // Rà soát 28/11: thầy sửa được giá rương — kể cả hạ xuống giá thấp nhất cho phép vẫn không lãi
    assert.ok(avg < CHEST_LIMITS.xuMin, `trung bình ${avg.toFixed(0)} xu/lượt ≥ giá thấp nhất ${CHEST_LIMITS.xuMin}`);
  });
});

describe("Tỉ lệ và bể quà (thuần)", () => {
  test("tổng tỉ lệ mỗi rương = 100; mỗi bậc có ít nhất 1 quà; Rương Ngọc không có Phổ thông", () => {
    for (const chest of Object.values(CHESTS)) {
      assert.equal(Object.values(chest.rates).reduce((s, v) => s + (v ?? 0), 0), 100, chest.id);
      for (const r of RARITY_ORDER) if ((chest.rates[r] ?? 0) > 0) assert.ok(poolFor(chest.id, r).length >= 1, `${chest.id}/${r}`);
    }
    assert.equal(CHESTS.gem.rates.common ?? 0, 0);
    assert.equal(CHESTS.xu.dailyLimit, 3, "review Gemini: Rương Xu 3 lượt/ngày");
    assert.ok(ITEMS.filter((i) => i.gachaOnly).every((i) => poolFor(i.rarity === "common" ? "xu" : "gem", i.rarity).some((p) => p.kind === "item" && p.item.id === i.id)), "mọi món chỉ-rương đều nằm trong bể");
    assert.ok(ratesTable("xu").every((row) => row.prizes.length > 0));
  });

  test("mô phỏng 20 000 lượt Rương Xu (không bảo hiểm): tần suất sát tỉ lệ công bố ±1,5 điểm %", () => {
    const rng = seeded(42);
    const n = 20000;
    const count: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const r = rollRarity(CHESTS.xu, rng);
      count[r] = (count[r] ?? 0) + 1;
    }
    for (const r of RARITY_ORDER) {
      const pct = ((count[r] ?? 0) / n) * 100;
      assert.ok(Math.abs(pct - (CHESTS.xu.rates[r] ?? 0)) <= 1.5, `${r}: ${pct.toFixed(2)}% vs ${CHESTS.xu.rates[r]}%`);
    }
  });

  test("bảo hiểm: 4 lượt liên tiếp không Sử thi → lượt 5 chắc chắn Sử thi+; trúng Sử thi+ thì đếm về 0", () => {
    const alwaysCommon = () => 0.001; // rng nhỏ → bậc đầu tiên (common) và quà đầu tiên
    let pity = 0;
    for (let i = 0; i < 4; i++) {
      const r = roll("xu", alwaysCommon, pity, new Set());
      assert.equal(r.outcome.rarity, "common");
      assert.equal(r.guaranteed, false);
      pity = r.pityAfter;
    }
    assert.equal(pity, 4);
    const fifth = roll("xu", alwaysCommon, pity, new Set());
    assert.equal(fifth.guaranteed, true);
    assert.ok(fifth.outcome.rarity === "epic" || fifth.outcome.rarity === "legendary");
    assert.equal(fifth.pityAfter, 0);
    // Rương Ngọc không dùng bảo hiểm
    assert.equal(roll("gem", alwaysCommon, 9, new Set()).pityAfter, 9);
  });

  test("07/12: trúng món đã có mà cùng bậc còn món chưa có → đổi sang món chưa có (không trùng)", () => {
    const rngItemFirst = () => 0.001;
    const first = roll("xu", rngItemFirst, 0, new Set());
    assert.equal(first.outcome.kind, "item");
    const id = first.outcome.kind === "item" ? first.outcome.itemId : "";
    const again = roll("xu", rngItemFirst, 0, new Set([id]));
    assert.ok(again.outcome.kind === "item" && !again.outcome.duplicate && again.outcome.itemId !== id);
  });

  test("đã có đủ cả bậc → đồ trùng, đánh dấu duplicate và trả xu theo bậc", () => {
    const rngItemFirst = () => 0.001;
    const allCommon = new Set(poolFor("xu", "common").flatMap((p) => (p.kind === "item" ? [p.item.id] : [])));
    const again = roll("xu", rngItemFirst, 0, allCommon);
    assert.ok(again.outcome.kind === "item" && again.outcome.duplicate && again.outcome.refundXu === DUPLICATE_REFUND.common);
  });
});

describe("Mở rương (DB)", () => {
  test("trừ xu, ghi GachaPull, trao đồ hoặc xu; lifetimeEarned không đổi; ví khớp sổ", async () => {
    const s = await fx.user();
    await fx.give(s.id, 3000);
    const r = await pull(s.id, "xu", seeded(7));
    assert.equal(r.success, true, JSON.stringify(r));
    assert.ok(r.outcome);
    const pulls = await prisma.gachaPull.findMany({ where: { userId: s.id } });
    assert.equal(pulls.length, 1);
    const w = await fx.wallet(s.id);
    assert.equal(w!.lifetimeEarned, 3000, "xu từ rương không tính danh hiệu");
    if (r.outcome!.kind === "item" && !r.outcome!.duplicate) {
      assert.equal(await prisma.userItem.count({ where: { userId: s.id, itemId: r.outcome!.itemId, source: "GACHA" } }), 1);
      assert.equal(w!.balance, 3000 - 600);
    } else if (r.outcome!.kind === "xu") {
      assert.equal(w!.balance, 3000 - 600 + r.outcome!.amount);
    }
    await consistent(s.id);
    assert.equal(await pullsToday(s.id), 1);
  });

  test("trùng đồ ở DB (đã có đủ đồ cùng bậc) → không tạo thêm UserItem, nhận lại xu", async () => {
    const s = await fx.user();
    await fx.give(s.id, 3000);
    const rng = () => 0.001;
    const r1 = await pull(s.id, "xu", rng);
    assert.ok(r1.success && r1.outcome?.kind === "item" && !r1.outcome.duplicate);
    // có đủ mọi đồ Phổ thông → lượt sau trúng Phổ thông chắc chắn là đồ trùng
    const commons = poolFor("xu", "common").flatMap((p) => (p.kind === "item" ? [p.item.id] : []));
    await prisma.userItem.createMany({ data: commons.map((itemId) => ({ userId: s.id, itemId })), skipDuplicates: true });
    const before = await prisma.userItem.count({ where: { userId: s.id } });
    const r2 = await pull(s.id, "xu", rng);
    assert.ok(r2.success && r2.outcome?.kind === "item" && r2.outcome.duplicate);
    assert.equal(await prisma.userItem.count({ where: { userId: s.id } }), before);
    assert.equal(await fx.balance(s.id), 3000 - 1200 + DUPLICATE_REFUND.common);
    await consistent(s.id);
  });

  test("trần 3 lượt/ngày: lượt 4 bị từ chối, sang ngày mới mở lại được; Rương Ngọc không có trần", async () => {
    const s = await fx.user();
    await fx.give(s.id, 10000);
    const rng = seeded(3);
    for (let i = 0; i < 3; i++) assert.equal((await pull(s.id, "xu", rng)).success, true, `lượt ${i + 1}`);
    const r4 = await pull(s.id, "xu", rng);
    assert.equal(r4.success, false);
    assert.match((r4 as { error: string }).error, /Mỗi ngày chỉ mở được 3/);
    assert.equal(await pullsToday(s.id), 3);
    const tomorrow = new Date(Date.now() + 86400000);
    assert.equal((await pull(s.id, "xu", rng, tomorrow)).success, true, "ngày mai mở được");
    await prisma.pointLedger.create({ data: { userId: s.id, amount: 20, source: "GIFTCODE", currency: "GEM" } });
    await prisma.pointWallet.update({ where: { userId: s.id }, data: { gems: 20 } });
    for (let i = 0; i < 5; i++) assert.equal((await pull(s.id, "gem", rng)).success, true, `ngọc ${i + 1}`);
    await consistent(s.id);
  });

  test("thiếu tiền → từ chối, không ghi gì; hai lượt cùng lúc khi chỉ đủ 1 → đúng 1 thành công", async () => {
    const s = await fx.user();
    await fx.give(s.id, 500);
    const r = await pull(s.id, "xu", seeded(1));
    assert.equal(r.success, false);
    assert.match((r as { error: string }).error, /thêm 100 xu/);
    assert.equal(await prisma.gachaPull.count({ where: { userId: s.id } }), 0);
    await fx.give(s.id, 400); // 900: đủ 1 lượt 600
    const rs = await Promise.all([pull(s.id, "xu", () => 0.5), pull(s.id, "xu", () => 0.5)]);
    assert.equal(rs.filter((x) => x.success).length, 1);
    assert.equal(await prisma.gachaPull.count({ where: { userId: s.id } }), 1);
    await consistent(s.id);
  });

  test("đang ở lượt 3/3: hai lượt cùng lúc → chỉ 1 qua", async () => {
    const s = await fx.user();
    await fx.give(s.id, 10000);
    const rng = seeded(9);
    await pull(s.id, "xu", rng);
    await pull(s.id, "xu", rng);
    const rs = await Promise.all([pull(s.id, "xu", rng), pull(s.id, "xu", rng)]);
    assert.equal(rs.filter((x) => x.success).length, 1);
    assert.equal(await pullsToday(s.id), 3);
  });

  test("bảo hiểm lưu trong ví: 4 lượt thường → lượt 5 Sử thi+ và gachaPity về 0", async () => {
    const s = await fx.user();
    await fx.give(s.id, 10000);
    const rng = () => 0.001;
    const days = [0, 0, 0, 1, 1].map((d) => new Date(Date.now() + d * 86400000));
    const results = [];
    for (const now of days) results.push(await pull(s.id, "xu", rng, now));
    assert.ok(results.every((r) => r.success), JSON.stringify(results.find((r) => !r.success)));
    assert.deepEqual(results.map((r) => r.guaranteed), [false, false, false, false, true]);
    assert.ok(["epic", "legendary"].includes(results[4].outcome!.rarity));
    assert.equal((await fx.wallet(s.id))!.gachaPity, 0);
  });

  test("chưa duyệt / demo / giáo viên không mở được; GACHA_ENABLED=off chặn", async () => {
    for (const opts of [{ isApproved: false }, { isDemo: true }, { role: "TEACHER" as const }]) {
      const u = await fx.user(opts);
      await fx.give(u.id, 5000);
      assert.equal((await pull(u.id)).success, false, JSON.stringify(opts));
    }
    const s = await fx.user();
    await fx.give(s.id, 5000);
    process.env.GACHA_ENABLED = "off";
    try {
      assert.equal((await pull(s.id)).success, false);
    } finally {
      delete process.env.GACHA_ENABLED;
    }
  });
});

describe("Quà hiện vật trong rương (DB, 22/12/2026)", () => {
  test("chỉ quà hiện vật học sinh đổi được: đúng lớp, đúng loại học sinh, còn hàng, chưa chạm giới hạn tháng", async () => {
    const c1 = await fx.cls();
    const c2 = await fx.cls();
    const s = await fx.user({ classId: c1.id });
    const online = await fx.user({ classId: c1.id, studentType: "ONLINE" });
    const ok = await fx.reward({ price: 9000, classIds: [c1.id] });
    const otherClass = await fx.reward({ price: 9000, classIds: [c2.id] });
    const empty = await fx.reward({ price: 9000, stock: 0, classIds: [c1.id] });
    const virtual = await fx.reward({ price: 9000, kind: "VIRTUAL", classIds: [c1.id] });
    const limited = await fx.reward({ price: 9000, perStudentMonthlyLimit: 1, classIds: [c1.id] });
    const shipped = await fx.reward({ price: 9000, offlineOnly: false, classIds: [c1.id] });
    await prisma.redemption.create({ data: { userId: s.id, rewardId: limited.id, price: 0 } });
    const ids = (await physicalPrizesFor(prisma, s.id)).map((p) => p.rewardId);
    assert.ok(ids.includes(ok.id) && ids.includes(shipped.id));
    for (const r of [otherClass, empty, virtual, limited]) assert.ok(!ids.includes(r.id), r.title);
    const onlineIds = (await physicalPrizesFor(prisma, online.id)).map((p) => p.rewardId);
    assert.ok(!onlineIds.includes(ok.id), "học sinh online không trúng quà chỉ trao tại lớp");
    assert.ok(onlineIds.includes(shipped.id));
  });

  test("trúng quà hiện vật: tạo yêu cầu giá 0 chờ trao, trừ kho; hết kho thì không ra nữa; không tự hết hạn, học sinh không tự huỷ được", async (t) => {
    const c = await fx.cls();
    // học sinh online chỉ thấy quà offlineOnly=false → bể quà hiện vật chỉ gồm quà của test (trừ khi DB local có quà gửi tận nhà không gắn lớp)
    const s = await fx.user({ classId: c.id, studentType: "ONLINE" });
    await prisma.user.update({ where: { id: s.id }, data: { xuEnabled: true } }); // online được admin bật "Nhận xu" mới mở rương
    const gift = await fx.reward({ price: 9000, stock: 1, offlineOnly: false, classIds: [c.id] });
    const visible = await physicalPrizesFor(prisma, s.id);
    if (visible.length !== 1) return t.skip("DB local có quà hiện vật gửi tận nhà dùng chung — bỏ qua");
    await prisma.pointLedger.create({ data: { userId: s.id, amount: 300, source: "GIFTCODE", currency: "GEM" } });
    await prisma.pointWallet.upsert({ where: { userId: s.id }, create: { userId: s.id, gems: 300 }, update: { gems: 300 } });
    const rng = seeded(2212);
    let won = null;
    for (let i = 0; i < 80 && !won; i++) {
      const r = await pull(s.id, "gem", rng);
      assert.equal(r.success, true, JSON.stringify(r));
      if (r.outcome!.kind === "physical") won = r.outcome!;
    }
    assert.ok(won && won.kind === "physical", "80 lượt Rương Ngọc phải trúng quà hiện vật ít nhất 1 lần");
    assert.equal(won.rewardId, gift.id);
    assert.equal(won.rarity, "legendary");
    const red = await prisma.redemption.findMany({ where: { userId: s.id } });
    assert.equal(red.length, 1);
    assert.equal(red[0].price, 0);
    assert.equal(red[0].status, "PENDING");
    assert.equal((await prisma.reward.findUnique({ where: { id: gift.id } }))!.stock, 0);
    assert.deepEqual(await physicalPrizesFor(prisma, s.id), [], "hết kho thì bể quà hiện vật trống");
    for (let i = 0; i < 20; i++) assert.notEqual((await pull(s.id, "gem", rng)).outcome!.kind, "physical");
    await consistent(s.id);

    // quá hạn chờ vẫn giữ nguyên (không mất quà)
    await prisma.redemption.update({ where: { id: red[0].id }, data: { createdAt: new Date(Date.now() - 90 * 86400000) } });
    await expireStaleRedemptions();
    assert.equal((await prisma.redemption.findUnique({ where: { id: red[0].id } }))!.status, "PENDING");

    // thầy từ chối/huỷ: hoàn kho, không ghi sổ xu (giá 0)
    const ledger = await prisma.pointLedger.count({ where: { userId: s.id } });
    assert.equal(await prisma.$transaction((tx) => closeWithRefund(tx, red[0].id, "REJECTED")), true);
    assert.equal(await prisma.pointLedger.count({ where: { userId: s.id } }), ledger);
    assert.equal((await prisma.reward.findUnique({ where: { id: gift.id } }))!.stock, 1);
    await consistent(s.id);
  });

  test("quà vừa hết hàng lúc trao → gói xu lớn nhất cùng bậc", () => {
    assert.deepEqual(fallbackMoney("xu", "legendary"), { kind: "xu", amount: 5000, rarity: "legendary" });
    assert.deepEqual(fallbackMoney("gem", "rare"), { kind: "xu", amount: 2000, rarity: "rare" });
    assert.equal(fallbackMoney("xu", "rare").kind, "xu");
  });
});
