/** Làng Bến Mây · F2 cộng đồng (1/12): Cầu Gom Gỗ, Đèn Trôi Bến, Chợ Trải Khăn, gom gỗ — luật chung (farmNet), phần chơi một mình
 *  (farmCommunity), bố cục / va chạm (farmLayout), khớp model (scripts/farm-community.py + farm_kit.json) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { GB, LAN_REPS, MOTIFS, MKT, basePrice, bridgeView, lanDrop, lanExpect, lanGoal, lanNew, priceBand, stallTake, validChain, validItem, validStall, woodAccept } from "@/lib/world/farm/farmNet";
import { TUNG_HELP, WOOD_PER_DAY, buyChance, marketTick, marketWant, newCommunity, parseCommunity, pickWood, priceFactor, soloBridgeTotal, soloGive, woodLeft, woodToday } from "@/lib/world/farm/farmCommunity";
import { CROP_IDS, itemInfo, sellPrice } from "@/lib/world/farm/farmSim";
import { BOUNDS, GBRIDGE, GB_ARC, GB_AT, GB_OPEN, GB_STELE, GORGE, JETTY, LAN_AT, MAT_SPOTS, WOOD_SPOTS, bridgeDeckY, farmBlocked, farmGround, farmPlaces, farmStandY, waterAt } from "@/lib/world/farm/farmLayout";
import { NODES, route } from "@/lib/world/farm/farmNpc";

const ITEMS = ["compost", "wood", ...CROP_IDS.flatMap((c) => [`${c}:0`, `${c}:1`, `${c}:2`, `seed:${c}`])];

test("gỗ là món hợp lệ ở mọi nơi; giá gốc chợ khớp giá sạp farmSim", () => {
  for (const k of ITEMS) {
    assert.ok(validItem(k), k);
    assert.ok(itemInfo(k), k);
    assert.equal(basePrice(k), sellPrice(k), `giá ${k}`);
    const [lo, hi] = priceBand(k);
    assert.ok(lo >= 1 && lo <= basePrice(k) && hi >= basePrice(k), `dải ${k}`);
  }
  assert.equal(itemInfo("wood")?.kind, "wood");
  assert.equal(validItem("gold"), false);
});

test("Cầu Gom Gỗ: mốc khung → 20 ván (2 gỗ / thanh) → lan can → cổng đèn; hạn mức góp", () => {
  assert.deepEqual(bridgeView(0), { stage: 0, planks: 0, total: 0, next: GB.FRAME });
  assert.equal(bridgeView(GB.FRAME - 1).stage, 0);
  assert.deepEqual(bridgeView(GB.FRAME), { stage: 1, planks: 0, total: GB.FRAME, next: GB.FRAME + 2 });
  assert.equal(bridgeView(GB.FRAME + 7).planks, 3);
  const deck = GB.FRAME + GB.PLANKS * GB.PER_PLANK;
  assert.deepEqual(bridgeView(deck), { stage: 2, planks: 20, total: deck, next: deck + GB.RAIL });
  assert.equal(bridgeView(deck + GB.RAIL).stage, 3);
  assert.deepEqual(bridgeView(GB.GOAL + 50), { stage: 4, planks: 20, total: GB.GOAL, next: null });
  assert.equal(GB.GOAL, GB.FRAME + GB.PLANKS * GB.PER_PLANK + GB.RAIL + GB.ROOF);
  // góp: 1…20 một lần, ≤ 40 / ngày, không vượt mục tiêu; dữ liệu lạ → 0
  assert.equal(woodAccept(0, 0, 12), 12);
  assert.equal(woodAccept(0, 0, 21), 0);
  assert.equal(woodAccept(0, 32, 20), 8);
  assert.equal(woodAccept(GB.GOAL - 3, 0, 20), 3);
  assert.equal(woodAccept(0, 0, "5"), 0);
  assert.equal(woodAccept(0, 0, 1.5), 0);
});

test("Đèn Trôi Bến: đúng nhịp nối dòng, sai thì dòng tan (không mất bậc), đủ lượt thì lên quy luật mới", () => {
  const c = lanNew(0);
  assert.equal(c.n, MOTIFS[0].length, "Bà Gió thả sẵn một lượt mẫu");
  assert.equal(lanExpect(c), MOTIFS[0][0]);
  assert.deepEqual(lanDrop(c, MOTIFS[0][0]), { ok: true, complete: false, valid: true });
  assert.equal(c.n, MOTIFS[0].length + 1);
  const wrong = (lanExpect(c) + 1) % 4;
  assert.deepEqual(lanDrop(c, wrong), { ok: false, complete: false, valid: true });
  assert.equal(c.n, MOTIFS[0].length);
  assert.equal(c.lv, 0);
  assert.equal(lanDrop(c, 7).valid, false);
  // đi trọn dòng
  let done = false;
  for (let i = 0; i < 100 && !done; i++) done = lanDrop(c, lanExpect(c)).complete;
  assert.ok(done);
  assert.equal(c.lv, 1);
  assert.equal(c.done, 1);
  assert.equal(c.n, MOTIFS[1].length);
  assert.equal(lanGoal(c), MOTIFS[1].length * LAN_REPS);
  // bậc cuối không vượt
  const last = lanNew(MOTIFS.length - 1);
  for (let i = 0; i < 200; i++) lanDrop(last, lanExpect(last));
  assert.equal(last.lv, MOTIFS.length - 1);
  assert.ok(MOTIFS.every((m) => m.every((x) => x >= 0 && x < 4)));
  assert.equal(validChain({ lv: 9, n: 1, done: 0, best: 0 }), null);
  assert.deepEqual(validChain({ lv: 1, n: 4, done: 2, best: 6 }), { lv: 1, n: 4, done: 2, best: 6 });
});

test("Chợ Trải Khăn: khăn ≤ 3 món khác nhau, 1…5 món, giá nguyên trong dải; khách mua bớt từng món", () => {
  const [lo, hi] = priceBand("radish:1");
  assert.deepEqual(validStall([{ k: "radish:1", n: 2, p: lo }]), [{ k: "radish:1", n: 2, p: lo }]);
  assert.equal(validStall([{ k: "radish:1", n: 2, p: hi + 1 }]), null);
  assert.equal(validStall([{ k: "radish:1", n: 6, p: 30 }]), null);
  assert.equal(validStall([{ k: "radish:1", n: 1, p: 30 }, { k: "radish:1", n: 1, p: 30 }]), null);
  assert.equal(validStall(Array.from({ length: MKT.SLOTS + 1 }, (_, i) => ({ k: ITEMS[i], n: 1, p: basePrice(ITEMS[i]) }))), null);
  assert.equal(validStall([{ k: "gold", n: 1, p: 1 }]), null);
  assert.deepEqual(validStall([]), []);
  const items = [{ k: "wood", n: 2, p: 7 }];
  assert.equal(stallTake(items, "wood"), 7);
  assert.equal(stallTake(items, "wood"), 7);
  assert.equal(items.length, 0);
  assert.equal(stallTake(items, "wood"), 0);
});

test("khách bến: rẻ bán nhanh, đắt bán chậm, món được chuộng đắt khách, khăn cùng món chia khách; tất định", () => {
  assert.equal(priceFactor("cabbage:1", 75), 1);
  assert.ok(priceFactor("cabbage:1", 120) < 0.1);
  const day = 4;
  const want = marketWant(day);
  const other = CROP_IDS.find((c) => c !== want)!;
  assert.ok(buyChance(`${want}:1`, basePrice(`${want}:1`), day) > buyChance(`${other}:1`, basePrice(`${other}:1`), day));
  assert.ok(buyChance("radish:1", 30, day, 2) < buyChance("radish:1", 30, day, 0));
  // bán thử cả ngày chợ (7:00–19:00) nhiều lần: giá gốc bán gần hết, giá trần bán rất ít
  const sim = (p: number) => {
    let sold = 0;
    for (let d = 0; d < 20; d++) {
      const it = [{ k: "radish:1", n: 5, p }];
      sold += marketTick(it, d, 7 * 60, 19 * 60).length;
    }
    return sold;
  };
  const cheap = sim(30);
  const dear = sim(priceBand("radish:1")[1]);
  assert.ok(cheap >= 80, `giá gốc bán ${cheap}/100`);
  assert.ok(dear < cheap / 3, `giá trần bán ${dear}`);
  const a = [{ k: "tomato:2", n: 5, p: 24 }];
  const b = [{ k: "tomato:2", n: 5, p: 24 }];
  assert.deepEqual(marketTick(a, 3, 420, 600), marketTick(b, 3, 420, 600));
});

test("gom gỗ: 5 bó / ngày, tất định, nhặt một lần; chơi một mình Chú Tùng góp thêm ngày đầu mình góp", () => {
  const w = woodToday(9);
  assert.equal(w.length, WOOD_PER_DAY);
  assert.equal(new Set(w.map((x) => x.i)).size, WOOD_PER_DAY);
  assert.deepEqual(woodToday(9), w);
  assert.notDeepEqual(woodToday(10).map((x) => x.i), w.map((x) => x.i));
  const c = newCommunity();
  const n = pickWood(c, 9, w[0].i);
  assert.ok(n === 1 || n === 2);
  assert.equal(pickWood(c, 9, w[0].i), 0, "đã nhặt");
  assert.equal(woodLeft(c, 9).length, WOOD_PER_DAY - 1);
  assert.equal(woodLeft(c, 10).length, WOOD_PER_DAY, "ngày mới đủ bó");
  assert.equal(pickWood(c, 9, 999), 0);
  assert.deepEqual(soloGive(c, 9, 5), { taken: 5, tung: TUNG_HELP });
  assert.deepEqual(soloGive(c, 9, 3), { taken: 3, tung: 0 });
  assert.equal(soloBridgeTotal(c), 5 + 3 + TUNG_HELP);
  c.bridge.mine = GB.GOAL;
  assert.deepEqual(soloGive(c, 11, 5), { taken: 0, tung: 0 });
  // lưu / tải + dữ liệu hỏng
  const back = parseCommunity(JSON.stringify(c));
  assert.deepEqual(back, c);
  assert.equal(parseCommunity("{bad"), null);
  assert.equal(parseCommunity(JSON.stringify({ v: 1, wood: { day: 2, picked: [1, 1, 99, "x"] }, bridge: { mine: -5 } }))?.wood.picked.length, 1);
});

test("bố cục: chỗ gỗ / khăn / bến / đầu cầu đi tới được; khăn tránh lối NPC; khe núi sâu", () => {
  for (const [x, z] of WOOD_SPOTS) {
    assert.equal(farmBlocked(x, z), false, `bó cành ${x},${z} bị chặn`);
    assert.equal(waterAt(x, z), null, `bó cành ${x},${z} dưới nước`);
    assert.ok(x > BOUNDS.x0 && x < BOUNDS.x1 && z > BOUNDS.z0 && z < BOUNDS.z1);
  }
  // cạnh mạng lối mòn (cặp điểm kề nhau trên mọi đường ngắn nhất)
  const ids = Object.keys(NODES) as (keyof typeof NODES)[];
  const edges = new Set<string>();
  for (const a of ids) for (const b of ids) route(a, b).forEach((n, i, r) => i && edges.add([r[i - 1], n].sort().join("|")));
  const segDist = (px: number, pz: number, a: readonly [number, number], b: readonly [number, number]) => {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
  };
  for (const s of MAT_SPOTS) {
    assert.equal(farmBlocked(s.x, s.z), false, `chỗ khăn ${s.x},${s.z} bị chặn`);
    for (const e of edges) {
      const [a, b] = e.split("|") as (keyof typeof NODES)[];
      assert.ok(segDist(s.x, s.z, NODES[a], NODES[b]) > 1.15, `khăn ${s.x},${s.z} chắn lối NPC ${e}`);
    }
  }
  // cầu tàu: đi được, đứng trên mặt ván; nước hai bên vẫn chặn
  assert.equal(farmBlocked(LAN_AT.x, LAN_AT.z), false);
  assert.equal(farmStandY(LAN_AT.x, LAN_AT.z), JETTY.top);
  assert.equal(farmBlocked(LAN_AT.x, LAN_AT.z + 1.2), true);
  // đầu cầu + bia đá
  assert.equal(farmBlocked(GB_AT.x, GB_AT.z), false);
  assert.equal(farmBlocked(GB_STELE.x, GB_STELE.z), true);
  // khe núi: sâu ở giữa, mép làng còn mặt đất
  assert.ok(farmGround(GORGE.x, GBRIDGE.z) < -2.4, "khe núi sâu");
  assert.ok(Math.abs(farmGround(BOUNDS.x0, GBRIDGE.z)) < 0.05, "mép làng phẳng");
  assert.ok(Math.abs(farmGround(GBRIDGE.x + GB_ARC.x1 - 0.8, GBRIDGE.z)) < 0.35, "bãi đầu cầu bên kia san phẳng");
  // tường bậc không treo trên khe
  assert.ok(!farmPlaces().some((p) => p.m === "fk_wall" && Math.abs(p.x - GORGE.x) < GORGE.half));
});

test("Cầu Gom Gỗ đã trọn: đi được trên mặt cầu (theo cung) tới mố bên kia, không ra ngoài", () => {
  const mid = GBRIDGE.x + (GB_ARC.x0 + GB_ARC.x1) / 2;
  GB_OPEN.on = false;
  assert.equal(farmBlocked(mid, GBRIDGE.z), true);
  GB_OPEN.on = true;
  try {
    assert.equal(farmBlocked(mid, GBRIDGE.z), false);
    assert.ok(Math.abs(farmStandY(mid, GBRIDGE.z) - GB_ARC.h) < 1e-6);
    assert.equal(bridgeDeckY(GBRIDGE.x + 2), null);
    assert.equal(farmBlocked(mid, GBRIDGE.z + 1.2), true, "ra ngoài lan can");
    assert.equal(farmBlocked(GBRIDGE.x + GB_ARC.x1 - 1.5, GBRIDGE.z), true, "Rừng Lặng chưa mở");
  } finally {
    GB_OPEN.on = false;
  }
});

test("model: cung ván / số thanh khớp scripts/farm-community.py; kit có đủ model cộng đồng, trong ngân sách, đèn có phần phát sáng", () => {
  const py = readFileSync("scripts/farm-community.py", "utf8");
  const num = (k: string) => Number(py.match(new RegExp(`^${k}\\s*=\\s*([-\\d.]+)`, "m"))?.[1]);
  assert.equal(num("GB_H"), GB_ARC.h);
  assert.equal(num("GB_PLANKS"), GB_ARC.planks);
  assert.equal(GB_ARC.planks, GB.PLANKS);
  const m = py.match(/^GB_X0, GB_X1 = ([-\d.]+), ([-\d.]+)/m);
  assert.deepEqual([Number(m?.[1]), Number(m?.[2])], [GB_ARC.x0, GB_ARC.x1]);
  const f = "public/world/farm/farm_kit.json";
  if (!existsSync(f)) return;
  const kit = JSON.parse(readFileSync(f, "utf8")) as { models: Record<string, { tris: number }> };
  const budget: Record<string, number> = { fk_gb_base: 6000, fk_gb_frame: 1500, fk_gb_plank: 200, fk_gb_rail: 2500, fk_gb_roof: 5000, fk_gb_stele: 1500, fk_jetty: 3500, fk_flantern: 700, fk_mat: 2500, fk_twigs: 600 };
  for (const [k, b] of Object.entries(budget)) {
    assert.ok(kit.models[k], `thiếu ${k}`);
    assert.ok(kit.models[k].tris <= b, `${k}: ${kit.models[k].tris} > ${b}`);
  }
});
