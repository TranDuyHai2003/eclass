/**
 * Chấm nhiều trục (lib/world/factory/grading.ts — RESEARCH_PHASE1_CODEX.md §1.6) trên các ví dụ của chính đặc tả:
 * màn 8 lời giải hầm (C = 36, F = 18, 180/phút, T_first ≈ 22 s), màn 10 brownout (20/phút, 80 W → 240 J/lõi), độ trễ P95,
 * thời gian rảnh, giao thức chạy lạnh (không mang tồn thử).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { GEN_WIND, ITEM, KIND, POWER_Q, RECIPE, TPS, type Dir } from "@/lib/world/factory/defs";
import { FactorySim, type Command, type SimOptions } from "@/lib/world/factory/sim";
import { coldRun, costFootprint, grade, layoutCommands } from "@/lib/world/factory/grading";
import { makeSim, type LevelSpec } from "@/lib/world/factory/levels";

/** bản đồ khoá kiểu màn 8 "Qua Vai Đá" (28 × 15): bờ H1, vai đá H2 đào được, vịnh nước phía Bắc, bãi H0 phía Nam, dốc ở hàng 12 */
const VAI_DA: LevelSpec = {
  id: "t8",
  n: 8,
  name: { vi: "Qua Vai Đá", en: "Over the Rock Shoulder" },
  goal: { vi: "", en: "" },
  band: { vi: "", en: "" },
  W: 28,
  H: 15,
  ruleset: 2,
  terrain: [
    { x0: 0, y0: 0, x1: 27, y1: 14, h: 1 },
    { x0: 12, y0: 0, x1: 15, y1: 3, water: true, h: 0 },
    { x0: 12, y0: 4, x1: 15, y1: 10, h: 2, land: false },
    { x0: 12, y0: 11, x1: 15, y1: 14, h: 0 },
  ],
  ramps: [
    [11, 12, 0],
    [15, 12, 0],
  ],
  pre: [
    { kind: KIND.SOURCE, x: 2, y: 7, dir: 0, p0: ITEM.CRATE, p1: 180 * 60, locked: true },
    { kind: KIND.SINK, x: 25, y: 7, dir: 0, p0: ITEM.CRATE, locked: true },
  ],
  tools: ["belt"],
  warm: 90 * TPS,
  win: 60 * TPS,
  explain: { vi: "", en: "" },
  formula: "",
  hint: { vi: "", en: "" },
  star3: { vi: "", en: "" },
};
const base = (spec: LevelSpec) => (o: SimOptions) => makeSim(spec, o);
const belts = (x0: number, x1: number, y: number, dir: Dir = 0): Command[] => Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ k: "place", x: x0 + i, y, kind: KIND.BELT, dir }));

test("màn 8 · lời giải hầm: C = 36, F = 18, 180/phút ở cửa sổ thấp nhất, T_first ≈ 22 s; cấm khoan → hầm bị từ chối", () => {
  const layout: Command[] = [...belts(3, 10, 7), { k: "pair", x: 11, y: 7, kind: KIND.TUNNEL, dir: 0, len: 5 }, ...belts(17, 24, 7)];
  const g = coldRun(base(VAI_DA), layout, { warm: 90 * TPS });
  assert.equal(g.cost, 36);
  assert.equal(g.footprint, 18);
  assert.equal(g.underground, 4);
  assert.equal(g.sinks.length, 1);
  assert.deepEqual(g.sinks[0].perWindow, [180, 180]);
  assert.equal(g.minPerMin, 180);
  // 22 ô logic (8 băng + 6 của cặp + 8 băng) · 20 tick
  assert.ok(g.tFirst !== null && Math.abs(g.tFirst - 22 * 20) <= 20, String(g.tFirst));
  assert.ok(g.tFirst! <= 24 * TPS, "đạt mốc tối ưu T_first ≤ 24 s");
  // biến thể cấm khoan
  const nb: LevelSpec = { ...VAI_DA, terrain: [...VAI_DA.terrain!, { x0: 12, y0: 4, x1: 15, y1: 10, noBore: true }] };
  assert.throws(() => coldRun(base(nb), layout, { warm: 100 }), /terrain/);
});

test("màn 10 · brownout: hai lò ép chung 80 W → 20 lõi/phút, 4 800 J/phút → 240 J/lõi; máy chạy chậm (% công chuẩn 2/3), không rảnh", () => {
  const sim = new FactorySim(12, 8, { ruleset: 2, gridPower: true, trace: true });
  const P = (x: number, y: number, kind: number, dir: number, p0 = 0, p1 = 0) => assert.ok(sim.setup({ k: "place", x, y, kind: kind as never, dir: dir as Dir, p0, p1 }).ok);
  P(5, 4, KIND.POLE, 0);
  P(5, 2, KIND.GEN, 0, GEN_WIND);
  for (const x of [4, 6]) {
    P(x, 5, KIND.SOURCE, 3, ITEM.SAND, 30 * 60);
    P(x, 4, KIND.MACHINE, 3, RECIPE.PRESS);
    P(x, 3, KIND.SINK, 0, ITEM.CORE, x === 4 ? 0 : 1);
  }
  const g = grade(sim, { warm: 600, windows: 2 });
  assert.equal(g.sinks.reduce((a, s) => a + s.minPerMin, 0), 20);
  assert.equal(g.energyJ, 2 * 4800);
  assert.equal(g.avgW, 80);
  assert.equal(g.jPerItem, 240);
  assert.equal(g.installedW, 80);
  assert.equal(g.minRate, 800);
  for (const m of g.idle) {
    assert.equal(m.working + m.starved + m.outFull + m.noPower, g.ticks);
    assert.equal(m.working, g.ticks, "máy không rảnh — chỉ chậm");
    assert.ok(Math.abs(m.workPct - 800 / POWER_Q) < 0.02, String(m.workPct));
  }
});

test("độ trễ đầu–cuối: tuyến 10 ô thoáng → mọi món 199 tick (P50 = P95), tick xuất phát truyền qua máy (mẻ lấy tick nguyên liệu)", () => {
  const sim = new FactorySim(14, 3, { ruleset: 2, trace: true });
  sim.setup({ k: "place", x: 0, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: 30 * 60 });
  for (let x = 1; x <= 10; x++) sim.setup({ k: "place", x, y: 1, kind: KIND.BELT, dir: 0 });
  sim.setup({ k: "place", x: 11, y: 1, kind: KIND.SINK, dir: 0 });
  const g = grade(sim, { warm: 400, windows: 2 });
  assert.ok(g.latency.n >= 55);
  assert.equal(g.latency.p50, 199);
  assert.equal(g.latency.p95, 199);
  // qua một lò ép: + thời gian chờ trong máy + mẻ 80 tick
  const m = new FactorySim(8, 3, { ruleset: 2, trace: true });
  m.setup({ k: "place", x: 0, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.SAND, p1: 10 * 60 });
  m.setup({ k: "place", x: 1, y: 1, kind: KIND.BELT, dir: 0 });
  m.setup({ k: "place", x: 2, y: 1, kind: KIND.MACHINE, dir: 0, p0: RECIPE.PRESS });
  m.setup({ k: "place", x: 3, y: 1, kind: KIND.BELT, dir: 0 });
  m.setup({ k: "place", x: 4, y: 1, kind: KIND.SINK, dir: 0 });
  const gm = grade(m, { warm: 400, windows: 1 });
  // băng (1 ô) 19 tick + mẻ 80 tick + băng 1 ô 20 tick → ~119–121
  assert.ok(gm.latency.p95! >= 115 && gm.latency.p95! <= 125, String(gm.latency.p95));
});

test("giao thức chạy lạnh: bố cục trích từ bản người chơi đang có tồn thử cho cùng kết quả với dựng mới; lệnh theo thứ tự ô", () => {
  const layout: Command[] = [...belts(3, 10, 7), { k: "pair", x: 11, y: 7, kind: KIND.TUNNEL, dir: 0, len: 5 }, ...belts(17, 24, 7)];
  const player = makeSim(VAI_DA);
  // xây theo thứ tự lộn xộn + chạy thử + gỡ / đặt lại (tồn thử, món mất)
  for (const c of [...layout].reverse()) player.enqueue(c);
  player.run(900);
  player.enqueue({ k: "remove", x: 20, y: 7 });
  player.run(30);
  player.enqueue({ k: "place", x: 20, y: 7, kind: KIND.BELT, dir: 0 });
  player.run(10);
  const extracted = layoutCommands(player);
  assert.equal(extracted.length, 17, "16 băng + 1 cặp");
  assert.equal(extracted[0].k === "place" && extracted[0].x, 3);
  const a = coldRun(base(VAI_DA), extracted, { warm: 90 * TPS });
  const b = coldRun(base(VAI_DA), layout, { warm: 90 * TPS });
  assert.deepEqual({ ...a, idle: 0 }, { ...b, idle: 0 });
  assert.deepEqual(costFootprint(player), { cost: 36, footprint: 18, underground: 4, bridgeSpan: 0, bboxArea: 22 });
});

test("thông lượng nhiều bến: mỗi bến một kết quả, chỉ tiêu = cửa sổ thấp nhất của bến thấp nhất (không cộng bù)", () => {
  const sim = new FactorySim(10, 5, { ruleset: 2 });
  sim.setup({ k: "place", x: 0, y: 2, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: 90 * 60 });
  sim.setup({ k: "place", x: 1, y: 2, kind: KIND.SPLIT, dir: 0 });
  sim.setup({ k: "place", x: 1, y: 1, kind: KIND.SINK, dir: 0, p1: 0 });
  sim.setup({ k: "place", x: 2, y: 2, kind: KIND.SINK, dir: 0, p1: 1 });
  sim.setup({ k: "place", x: 1, y: 3, kind: KIND.SINK, dir: 0, p0: ITEM.SAND, p1: 2 });
  const g = grade(sim, { warm: 200, targets: [{ label: 0, item: ITEM.CRATE }, { label: 1, item: ITEM.CRATE }] });
  assert.equal(g.sinks.length, 2);
  assert.deepEqual(g.sinks.map((s) => s.minPerMin), [45, 45]);
  assert.equal(g.minPerMin, 45);
});
