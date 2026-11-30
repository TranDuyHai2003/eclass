/**
 * Lõi mô phỏng bộ luật 2 (giai đoạn 1 — RESEARCH_PHASE1_CODEX.md §1): tay gắp, hầm / cầu + địa hình, điện + brownout + epoch,
 * bộ chia ưu tiên / lọc, kho, nguồn xung, bến theo vé, công thức hai đầu vào, đồng sản phẩm, băng nhanh, mô tả cổng, số liệu.
 * Mỗi luật kiểm bằng con số đúng của đặc tả.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { GEN_WIND, INS, INS_ST, ITEM, ITEM_COUNT, KIND, POWER_Q, RECIPE, SPLIT_MODE, SUB, TER, TPS, type Dir } from "@/lib/world/factory/defs";
import { FactorySim, REASON, type Command, type SimOptions } from "@/lib/world/factory/sim";
import { describePorts } from "@/lib/world/factory/ports";
import { pairTargets } from "@/lib/world/factory/crossing";

const B = KIND.BELT;
const perH = (perMin: number) => perMin * 60;
const FAST = perH(1200); // nguồn nhả mỗi tick (nhanh hơn mọi băng / tay)

function sim2(W: number, H: number, o: SimOptions = {}) {
  return new FactorySim(W, H, { ruleset: 2, ...o });
}
function put(sim: FactorySim, x: number, y: number, kind: number, dir: number, p0 = 0, p1 = 0, p2 = 0) {
  const r = sim.setup({ k: "place", x, y, kind: kind as never, dir: dir as Dir, p0, p1, p2 });
  assert.ok(r.ok, `đặt ${kind} ở ${x},${y}: ${r.err}`);
  return sim.entAt(x, y);
}
function line(sim: FactorySim, x0: number, x1: number, y: number, dir: Dir = 0, p0 = 0) {
  for (let x = x0; x <= x1; x++) put(sim, x, y, B, dir, p0);
}
const got = (sim: FactorySim, x: number, y: number) => sim.crafts[sim.entAt(x, y)];
/** món / phút giao tới các bến (x, y) trong cửa sổ `win` tick sau khởi động `warm` */
function rates(sim: FactorySim, sinks: [number, number][], warm: number, win: number) {
  sim.run(warm);
  const a = sinks.map(([x, y]) => got(sim, x, y));
  sim.run(win);
  return sinks.map(([x, y], i) => ((got(sim, x, y) - a[i]) * TPS * 60) / win);
}
const run1 = (sim: FactorySim, c: Command) => {
  sim.enqueue(c);
  sim.step();
  return sim.lastResults[0];
};

// ───────────── tay gắp ─────────────

test("tay gắp thường: trần 60 món/phút (10 + 10 tick) khi nguồn đầy, đích thoáng; tay lọc 60; tay dài 50 (12 + 12)", () => {
  for (const [variant, want] of [
    [INS.NORMAL, 60],
    [INS.FILTER, 60],
  ] as const) {
    const sim = sim2(8, 3);
    put(sim, 0, 1, KIND.SOURCE, 0, ITEM.CRATE, FAST);
    line(sim, 1, 2, 1);
    put(sim, 3, 1, KIND.INSERTER, 0, variant, ITEM.CRATE);
    put(sim, 4, 1, KIND.SINK, 0);
    const [r] = rates(sim, [[4, 1]], 200, 1200);
    assert.equal(r, want, `biến thể ${variant}`);
  }
  const sim = sim2(9, 3);
  put(sim, 0, 1, KIND.SOURCE, 0, ITEM.CRATE, FAST);
  line(sim, 1, 2, 1);
  put(sim, 4, 1, KIND.INSERTER, 0, INS.LONG);
  put(sim, 6, 1, KIND.SINK, 0);
  const [r] = rates(sim, [[6, 1]], 200, 1200);
  assert.equal(r, 50);
  // ô trung gian của tay dài: băng được, công trình chặn quét
  put(sim, 5, 1, B, 1);
  sim.run(60);
  assert.ok(sim.insValid[sim.entAt(4, 1)]);
  put(sim, 3, 1, KIND.CHEST, 1);
  sim.step();
  assert.equal(sim.insValid[sim.entAt(4, 1)], 0);
  const n0 = got(sim, 6, 1);
  sim.run(200);
  assert.equal(got(sim, 6, 1), n0, "tay dài bị chặn quét không làm việc");
});

test("tay gắp: máy trạng thái đúng nhịp — lấy ở t, thả ở t + 10, về ở t + 20 và lấy ngay; kho đầy → kho 60/phút", () => {
  const sim = sim2(6, 3);
  const src = put(sim, 0, 1, KIND.CHEST, 0, 24);
  for (let i = 0; i < 24; i++) sim.offer(sim.idx(0, 1), 0, ITEM.SAND, 0, 0);
  // kho xuất phía Đông vào ô tay (tay không nhận đẩy) → tay kéo đầu FIFO
  const ins = put(sim, 1, 1, KIND.INSERTER, 0, INS.NORMAL);
  put(sim, 2, 1, KIND.CHEST, 0, 100);
  void src;
  const picks: number[] = [];
  const drops: number[] = [];
  let st = sim.iSt[ins];
  for (let i = 0; i < 80; i++) {
    sim.step();
    const now = sim.iSt[ins];
    if (now === INS_ST.OUT && st !== INS_ST.OUT) picks.push(sim.tick);
    if (now === INS_ST.BACK && st !== INS_ST.BACK) drops.push(sim.tick);
    st = now;
  }
  assert.ok(picks.length >= 3);
  for (let i = 0; i < 3; i++) {
    assert.equal(drops[i] - picks[i], 10, "thả sau 10 tick");
    assert.equal(picks[i + 1] - picks[i], 20, "chu kỳ 20 tick (về rồi lấy ngay)");
  }
  sim.run(1200);
  assert.equal(sim.chestCount(sim.entAt(2, 1)), 24, "chuyển hết 24 món");
});

test("tay gắp lọc lấy được món thứ hai trong ô; tay thường chỉ xét món đầu (đích chỉ nhận kiện)", () => {
  for (const variant of [INS.NORMAL, INS.FILTER]) {
    const sim = sim2(5, 5);
    line(sim, 1, 2, 1);
    put(sim, 2, 2, KIND.INSERTER, 1, variant, ITEM.CRATE);
    put(sim, 2, 3, KIND.SINK, 0, ITEM.CRATE);
    sim.seed(2, 1, ITEM.SAND, 0);
    sim.seed(2, 1, ITEM.CRATE, 30);
    sim.run(40);
    assert.equal(got(sim, 2, 3), variant === INS.FILTER ? 1 : 0, `biến thể ${variant}`);
    assert.equal(sim.itemsOnBelts(), variant === INS.FILTER ? 1 : 2);
  }
});

test("hai tay tranh một món: tay có lượt trước (id nhỏ) lấy trước; cấp dư thì chia đều 60/60", () => {
  const build = (perMin: number) => {
    const sim = sim2(5, 5);
    put(sim, 0, 2, KIND.SOURCE, 0, ITEM.CRATE, perH(perMin));
    line(sim, 1, 2, 2);
    const a = put(sim, 2, 1, KIND.INSERTER, 3);
    const b = put(sim, 2, 3, KIND.INSERTER, 1);
    put(sim, 2, 0, KIND.SINK, 0);
    put(sim, 2, 4, KIND.SINK, 0);
    assert.ok(a < b);
    return sim;
  };
  const [ra, rb] = rates(build(30), [
    [2, 0],
    [2, 4],
  ], 400, 1200);
  assert.equal(ra, 30);
  assert.equal(rb, 0);
  const [ra2, rb2] = rates(build(240), [
    [2, 0],
    [2, 4],
  ], 400, 1200);
  assert.equal(ra2, 60);
  assert.equal(rb2, 60);
});

test("tay lấy giữa tuyến: ô lấy thành đuôi đoạn (tách đoạn), phần còn lại đi tiếp tới bến", () => {
  const s2 = sim2(9, 5);
  put(s2, 0, 1, KIND.SOURCE, 0, ITEM.CRATE, perH(120));
  line(s2, 1, 6, 1);
  put(s2, 7, 1, KIND.SINK, 0);
  put(s2, 3, 2, KIND.INSERTER, 1);
  put(s2, 3, 3, KIND.SINK, 0);
  s2.step();
  assert.notEqual(s2.segOf[s2.idx(3, 1)], s2.segOf[s2.idx(4, 1)], "ô lấy là đuôi đoạn");
  assert.equal(s2.segOf[s2.idx(1, 1)], s2.segOf[s2.idx(3, 1)]);
  const [main, side] = rates(s2, [
    [7, 1],
    [3, 3],
  ], 400, 1200);
  assert.equal(side, 60, "tay lấy đủ nhịp");
  assert.equal(main, 60, "phần còn lại đi tiếp");
});

test("tay giữ món khi đích đầy (HOLD) rồi thả khi có chỗ; gỡ tay đang mang → tính mất", () => {
  const sim = sim2(6, 3);
  put(sim, 0, 1, KIND.SOURCE, 0, ITEM.CRATE, FAST);
  line(sim, 1, 2, 1);
  const ins = put(sim, 3, 1, KIND.INSERTER, 0);
  const ch = put(sim, 4, 1, KIND.CHEST, 0, 3); // kho 3 chỗ, xuất về Đông (không có đích) → đầy
  sim.run(200);
  assert.equal(sim.chestCount(ch), 3);
  assert.equal(sim.iSt[ins], INS_ST.HOLD);
  assert.equal(sim.held[ins], ITEM.CRATE);
  sim.step();
  assert.equal(sim.workE, 0, "tay giữ hàng ngủ chờ đích");
  assert.equal(sim.reason[ins], REASON.OUTFULL);
  const lost = sim.lost;
  assert.equal(run1(sim, { k: "remove", x: 3, y: 1 }).ok, true);
  assert.equal(sim.lost, lost + 1);
});

test("bộ chia giao cho tay READY đặt ở một ngả (giao dịch), không kéo được; tay về lại → bộ chia thử lại", () => {
  const sim = sim2(7, 3);
  put(sim, 0, 1, KIND.SOURCE, 0, ITEM.CRATE, FAST);
  put(sim, 1, 1, B, 0);
  put(sim, 2, 1, KIND.SPLIT, 0);
  put(sim, 3, 1, KIND.INSERTER, 0);
  put(sim, 4, 1, KIND.SINK, 0);
  const [r] = rates(sim, [[4, 1]], 200, 1200);
  assert.equal(r, 60);
});

test("tay thả lên chỗ gộp: luân phiên với băng nạp cạnh theo khoá cổng (hướng, loại cổng)", () => {
  const sim = sim2(8, 5);
  put(sim, 0, 2, KIND.SOURCE, 0, ITEM.CRATE, FAST);
  line(sim, 1, 6, 2);
  put(sim, 7, 2, KIND.SINK, 0);
  // tay từ phía Bắc thả vào (3, 2) — cấp từ một kho đầy
  put(sim, 3, 0, KIND.CHEST, 1, 200);
  for (let i = 0; i < 200; i++) sim.offer(sim.idx(3, 0), 1, ITEM.SAND, 0, 0);
  put(sim, 3, 1, KIND.INSERTER, 1);
  sim.run(400);
  const s = sim.entAt(7, 2);
  const c0 = sim.got[s * ITEM_COUNT + ITEM.CRATE];
  const s0 = sim.got[s * ITEM_COUNT + ITEM.SAND];
  sim.run(1200);
  const crate = ((sim.got[s * ITEM_COUNT + ITEM.CRATE] - c0) * 1200) / 1200;
  const sand = ((sim.got[s * ITEM_COUNT + ITEM.SAND] - s0) * 1200) / 1200;
  assert.equal(sand, 60, "tay vẫn thả đủ 60/phút (luân phiên, không đói)");
  assert.equal(crate + sand, 240, "băng đầy 240");
});

// ───────────── điện ─────────────

/** hai lò ép (60 W) quanh một cột, một Trạm Gió Vòm 80 W */
function powerRig(o: { gen?: number; second?: boolean } = {}) {
  const sim = sim2(12, 8, { gridPower: true });
  put(sim, 5, 4, KIND.POLE, 0);
  put(sim, 5, 2, KIND.GEN, 0, o.gen ?? GEN_WIND);
  put(sim, 4, 5, KIND.SOURCE, 3, ITEM.SAND, perH(60));
  put(sim, 4, 4, KIND.MACHINE, 3, RECIPE.PRESS);
  put(sim, 4, 3, KIND.SINK, 0);
  if (o.second !== false) {
    put(sim, 6, 5, KIND.SOURCE, 3, ITEM.SAND, perH(60));
    put(sim, 6, 4, KIND.MACHINE, 3, RECIPE.PRESS);
    put(sim, 6, 3, KIND.SINK, 0);
  }
  return sim;
}

test("điện: hai lò ép (120 W) trên 80 W → s = 800, mẻ 96 000 đơn vị công = 120 tick → tổng 20 lõi/phút; một lò → s = Q, 15/phút", () => {
  const sim = powerRig();
  sim.step();
  assert.equal(sim.compN, 1);
  assert.equal(sim.compS[0], 80);
  assert.equal(sim.compD[0], 120);
  assert.equal(sim.compRate[0], 800);
  const [a, b] = rates(sim, [
    [4, 3],
    [6, 3],
  ], 400, 1200);
  assert.equal(a + b, 20);
  assert.equal(a, 10);
  // năng lượng: Σ D·s = 120 · 800 mỗi tick → 4 J/tick = 80 W
  const j0 = sim.energyJ();
  sim.run(1200);
  assert.equal(sim.energyJ() - j0, 4800);
  const one = powerRig({ second: false });
  one.step();
  assert.equal(one.compRate[0], POWER_Q);
  assert.deepEqual(rates(one, [[4, 3]], 400, 1200), [15]);
});

test("điện: cột nối Manhattan ≤ 6 (chênh cao ≤ 1); máy bám cột Manhattan ≤ 2 cùng cao độ; không bám → s = 0, máy ghi 'mất điện'", () => {
  const sim = sim2(20, 6, { gridPower: true });
  put(sim, 1, 1, KIND.POLE, 0);
  put(sim, 7, 1, KIND.POLE, 0); // cách 6
  put(sim, 14, 1, KIND.POLE, 0); // cách 7
  sim.ensureTopo();
  assert.equal(sim.comp[sim.entAt(1, 1)], sim.comp[sim.entAt(7, 1)]);
  assert.notEqual(sim.comp[sim.entAt(7, 1)], sim.comp[sim.entAt(14, 1)]);
  // máy cách cột 3 ô → không bám
  put(sim, 2, 4, KIND.SOURCE, 0, ITEM.SAND, perH(60));
  const m = put(sim, 3, 4, KIND.MACHINE, 0, RECIPE.PRESS);
  put(sim, 4, 4, KIND.SINK, 0);
  put(sim, 1, 3, KIND.GEN, 0, 80);
  sim.run(200);
  assert.equal(sim.comp[m], -1);
  assert.equal(sim.wRate[m], 0);
  assert.equal(sim.reason[m], REASON.NOPOWER, "đủ nguyên liệu, bắt đầu mẻ nhưng không có điện");
  assert.equal(got(sim, 4, 4), 0);
  // cột thứ tư cách máy 1 ô và cách cột (1,1) đúng 6 → máy chạy
  put(sim, 3, 3, KIND.POLE, 0);
  sim.run(400);
  assert.ok(sim.comp[m] >= 0);
  assert.equal(sim.wRate[m], POWER_Q);
  assert.ok(got(sim, 4, 4) >= 4);
  // cao độ: cột chênh 2 bậc không nối; máy khác cao độ với cột không bám
  const t = sim2(10, 3, { gridPower: true });
  t.setTerrain(6, 1, { h: 2 });
  t.setTerrain(1, 1, { h: 0 });
  put(t, 1, 1, KIND.POLE, 0);
  put(t, 6, 1, KIND.POLE, 0);
  t.ensureTopo();
  assert.notEqual(t.comp[t.entAt(1, 1)], t.comp[t.entAt(6, 1)]);
  t.setTerrain(6, 1, { h: 1 });
  t.ensureTopo();
  assert.equal(t.comp[t.entAt(1, 1)], t.comp[t.entAt(6, 1)]);
});

test("điện: cột gần nhất thắng; hoà khoảng cách → ô nhỏ hơn", () => {
  const sim = sim2(10, 10, { gridPower: true });
  put(sim, 2, 4, KIND.POLE, 0); // cách máy 2 (ô 42)
  put(sim, 4, 2, KIND.POLE, 0); // cách máy 2 (ô 24 — nhỏ hơn)
  put(sim, 8, 8, KIND.POLE, 0);
  const m = put(sim, 4, 4, KIND.MACHINE, 0, RECIPE.PRESS);
  sim.ensureTopo();
  assert.equal(sim.comp[m], sim.comp[sim.entAt(4, 2)]);
  put(sim, 4, 5, KIND.POLE, 0); // cách 1 → thắng
  sim.ensureTopo();
  assert.equal(sim.comp[m], sim.comp[sim.entAt(4, 5)]);
});

test("điện: mất hết điện 40 tick giữ nguyên mẻ dở rồi chạy tiếp — mẻ xong trễ đúng 40 tick; brownout giữa mẻ hạch toán theo epoch", () => {
  const firstDone = (outage: [number, number] | null, half = false) => {
    const sim = powerRig({ second: false });
    const m = sim.entAt(4, 4);
    let start = -1;
    for (let i = 0; i < 400; i++) {
      sim.step();
      if (start < 0 && sim.finish[m] !== -1) {
        start = sim.tick;
        if (outage) {
          sim.script.push({ tick: start + outage[0], cmd: { k: "param", x: 5, y: 2, p0: half ? 40 : 0 } }, { tick: start + outage[1], cmd: { k: "param", x: 5, y: 2, p0: 80 } });
        }
      }
      if (sim.crafts[m] > 0) return { start, done: sim.tick, sim };
    }
    throw new Error("không xong");
  };
  const a = firstDone(null);
  assert.equal(a.done - a.start, 80);
  const b = firstDone([30, 70]);
  assert.equal(b.done - b.start, 120, "80 + 40 tick mất điện");
  // brownout: 40 W / 60 W → s = 800 trong 40 tick → bù 40 · 400 = 16 000 đơn vị = 13,3 tick → 14
  const c = firstDone([30, 70], true);
  assert.equal(c.done - c.start, 80 + Math.ceil((40 * 400) / POWER_Q));
});

test("điện: tỷ lệ máy đọc được qua mô tả cổng; nguồn chỉ có bán kính cấp / nối", () => {
  const sim = powerRig();
  sim.step();
  const p = sim.ports(sim.entAt(4, 4));
  assert.equal(p.rate, 800);
  assert.equal(p.comp, 0);
  const pole = describePorts(KIND.POLE, 0, 5, 4);
  assert.equal(pole.supplyR, 2);
  assert.equal(pole.linkR, 6);
});

// ───────────── hầm / cầu + địa hình ─────────────

/** nguồn → 3 băng → cặp (4,2)→(9,2) → 3 băng → bến */
function pairRig(kind: number, o: { noSink?: boolean; terrain?: (sim: FactorySim) => void; rate?: number } = {}) {
  const sim = sim2(15, 5, { checkTopo: true });
  o.terrain?.(sim);
  put(sim, 0, 2, KIND.SOURCE, 0, ITEM.CRATE, o.rate ?? FAST);
  line(sim, 1, 3, 2);
  const r = sim.setup({ k: "pair", x: 4, y: 2, kind: kind as never, dir: 0, len: 5 });
  assert.ok(r.ok, String(r.err));
  line(sim, 10, 12, 2);
  if (!o.noSink) put(sim, 13, 2, KIND.SINK, 0);
  return sim;
}

test("hầm đá d = 5: 6 ô logic = 720 đơn vị → 120 tick qua cặp; 240 món/phút; tích 24 vị trí nén", () => {
  const rock = (sim: FactorySim) => {
    for (let x = 5; x <= 8; x++) for (let y = 0; y < 5; y++) sim.setTerrain(x, y, { h: 2, land: false });
  };
  const sim = pairRig(KIND.TUNNEL, { terrain: rock });
  sim.step();
  const s = sim.segOf[sim.idx(1, 2)];
  assert.equal(s, sim.segOf[sim.idx(12, 2)], "cặp ghép thẳng với tuyến trước / sau thành một đoạn");
  assert.equal(sim.segTiles[s], 3 + 6 + 3);
  assert.deepEqual(rates(sim, [[13, 2]], 400, 1200), [240]);
  // một món truy dấu: thời gian từ biên vào (p = 9·120) tới biên ra (p = 3·120) của cặp
  const t = pairRig(KIND.TUNNEL, { terrain: rock, rate: 60 });
  let tin = -1;
  let tout = -1;
  for (let i = 0; i < 400 && tout < 0; i++) {
    t.step();
    const ss = t.segOf[t.idx(1, 2)];
    if (t.rbCnt[ss] === 0) continue;
    const p = t.gap[t.rbOff[ss] + t.rbHead[ss]];
    if (tin < 0 && p <= 9 * SUB) tin = t.tick;
    if (tin >= 0 && p <= 3 * SUB) tout = t.tick;
  }
  assert.equal(tout - tin, 120);
  // không có bến: dồn — trong lòng cặp (p ∈ [3·120, 9·120)) có đúng 24 món
  const z = pairRig(KIND.TUNNEL, { terrain: rock, noSink: true });
  z.run(600);
  const zs = z.segOf[z.idx(1, 2)];
  let p = 0;
  let inPair = 0;
  for (let i = 0; i < z.rbCnt[zs]; i++) {
    p += z.gap[z.rbOff[zs] + ((z.rbHead[zs] + i) % z.rbCap[zs])];
    if (p >= 3 * SUB && p < 9 * SUB) inPair++;
  }
  assert.equal(inPair, 24);
  // món trong lòng hầm không vẽ; trên cầu thì vẽ
  const buf = new Float32Array(5 * 200);
  const nTun = z.writeItems(buf);
  assert.equal(nTun, z.itemsOnBelts() - 16, "ẩn các món trong 4 ô lòng hầm (p ∈ [480, 960))");
});

test("cầu guồng: vượt nước, chênh ≤ 1 bậc; món trên cầu vẫn vẽ; luật lỗi có lý do", () => {
  const water = (sim: FactorySim) => {
    for (let x = 5; x <= 8; x++) for (let y = 0; y < 5; y++) sim.setTerrain(x, y, { water: true });
  };
  const sim = pairRig(KIND.BRIDGE, { terrain: water });
  assert.deepEqual(rates(sim, [[13, 2]], 400, 1200), [240]);
  const buf = new Float32Array(5 * 400);
  assert.equal(sim.writeItems(buf), sim.itemsOnBelts(), "món trên cầu đều vẽ");
  // lỗi
  const t = sim2(16, 6);
  for (let x = 3; x <= 6; x++) t.setTerrain(x, 1, { water: true });
  const chk = (c: Partial<Command> & { x: number; y: number; len: number; kind: number }) =>
    t.check({ k: "pair", dir: 0, ...c } as Command).err;
  assert.equal(chk({ kind: KIND.BRIDGE, x: 2, y: 1, len: 5 }), undefined);
  assert.equal(chk({ kind: KIND.BRIDGE, x: 2, y: 1, len: 7 }), "range");
  assert.equal(chk({ kind: KIND.BRIDGE, x: 2, y: 1, len: 1 }), "range");
  assert.equal(chk({ kind: KIND.TUNNEL, x: 2, y: 1, len: 5 }), "terrain", "hầm không qua nước");
  assert.equal(chk({ kind: KIND.BRIDGE, x: 2, y: 3, len: 5 }), "terrain", "cầu phải vượt nước / chỗ thấp");
  t.setTerrain(7, 1, { h: 2 });
  assert.equal(chk({ kind: KIND.BRIDGE, x: 2, y: 1, len: 5 }), "height", "chênh 2 bậc");
  t.setTerrain(7, 1, { h: 1 });
  assert.equal(chk({ kind: KIND.BRIDGE, x: 2, y: 1, len: 5 }), undefined, "chênh 1 bậc");
  t.setTerrain(4, 1, { h: 3, water: false, land: false });
  assert.equal(chk({ kind: KIND.BRIDGE, x: 2, y: 1, len: 5 }), "clearance", "vách cao hơn mặt cầu");
  // hầm: cấm khoan, cùng trục chồng nhau, khác trục giao được
  const u = sim2(12, 12);
  u.setTerrain(5, 2, { noBore: true });
  assert.equal(u.check({ k: "pair", x: 2, y: 2, kind: KIND.TUNNEL, dir: 0, len: 5 }).err, "terrain");
  assert.ok(u.setup({ k: "pair", x: 2, y: 5, kind: KIND.TUNNEL, dir: 0, len: 5 }).ok);
  assert.equal(u.check({ k: "pair", x: 1, y: 5, kind: KIND.TUNNEL, dir: 0, len: 6 }).err, "occupied");
  assert.equal(u.check({ k: "pair", x: 3, y: 4, kind: KIND.TUNNEL, dir: 0, len: 2 }).err, undefined);
  assert.ok(u.setup({ k: "pair", x: 0, y: 6, kind: KIND.TUNNEL, dir: 0, len: 2 }).ok);
  assert.equal(u.check({ k: "pair", x: 4, y: 3, kind: KIND.TUNNEL, dir: 1, len: 4 }).err, undefined, "khác trục giao nhau");
  const v = sim2(12, 12);
  assert.ok(v.setup({ k: "pair", x: 1, y: 5, kind: KIND.TUNNEL, dir: 0, len: 6 }).ok);
  assert.equal(v.check({ k: "pair", x: 3, y: 4, kind: KIND.TUNNEL, dir: 0, len: 2 }).err, undefined, "khác hàng");
  v.setTerrain(0, 0, {});
  // cùng hàng, lồng trong dải ngầm của hầm kia
  const w = sim2(14, 3);
  assert.ok(w.setup({ k: "pair", x: 1, y: 1, kind: KIND.TUNNEL, dir: 0, len: 6 }).ok);
  put(w, 8, 1, B, 0);
  assert.equal(w.check({ k: "pair", x: 9, y: 1, kind: KIND.TUNNEL, dir: 2, len: 6 }).err, "cross", "cùng trục chung ô ngầm");
  // bóng ma: danh sách ô ra + lý do
  const g = pairTargets(t, KIND.BRIDGE, 2, 1, 0);
  assert.equal(g.length, 7);
  assert.equal(g[6].err, "range");
  // cặp nguyên tử: gỡ một miệng gỡ cả hai, món trong lòng tính mất (thu hồi)
  const z = pairRig(KIND.BRIDGE, { terrain: water, noSink: true });
  z.run(300);
  const before = z.itemsOnBelts();
  assert.equal(run1(z, { k: "remove", x: 9, y: 2 }).applied, 2);
  assert.equal(z.entAt(4, 2), -1);
  assert.ok(z.lost > 0 && z.lost + z.itemsOnBelts() === before);
  assert.equal(run1(z, { k: "rotate", x: 3, y: 2 }).ok, true);
});

test("địa hình: băng mặt đất khác cao độ không nối, trừ cạnh dốc do màn đặt", () => {
  const mk = (ramp: boolean) => {
    const sim = sim2(8, 3);
    for (let x = 4; x < 8; x++) for (let y = 0; y < 3; y++) sim.setTerrain(x, y, { h: 1 });
    if (ramp) sim.setRamp(3, 1, 0);
    put(sim, 0, 1, KIND.SOURCE, 0, ITEM.CRATE, perH(60));
    line(sim, 1, 6, 1);
    put(sim, 7, 1, KIND.SINK, 0);
    return sim;
  };
  assert.deepEqual(rates(mk(false), [[7, 1]], 300, 1200), [0]);
  assert.deepEqual(rates(mk(true), [[7, 1]], 300, 1200), [60]);
  // tay gắp phải cùng cao độ ba ô
  const t = mk(false);
  assert.equal(t.check({ k: "place", x: 3, y: 2, kind: KIND.INSERTER, dir: 0 }).err, "height");
  assert.equal(t.check({ k: "place", x: 2, y: 2, kind: KIND.INSERTER, dir: 0 }).err, undefined);
});

// ───────────── bộ chia, kho, lịch ─────────────

test("bộ chia ưu tiên: nguồn 42 cát → máy ép (ngả ưu tiên) 15 lõi, phần dư 27 cát sang bến", () => {
  const sim = sim2(8, 5);
  put(sim, 0, 2, KIND.SOURCE, 0, ITEM.SAND, perH(42));
  put(sim, 1, 2, B, 0);
  put(sim, 2, 2, KIND.SPLIT, 0, SPLIT_MODE.PRIORITY, 1);
  put(sim, 3, 2, KIND.MACHINE, 0, RECIPE.PRESS);
  put(sim, 4, 2, KIND.SINK, 0, ITEM.CORE);
  put(sim, 2, 1, B, 3);
  put(sim, 2, 0, KIND.SINK, 0, ITEM.SAND);
  const [core, sand] = rates(sim, [
    [4, 2],
    [2, 0],
  ], 2400, 1200);
  assert.equal(core, 15);
  assert.equal(sand, 27);
});

test("bộ chia ưu tiên: ngả ưu tiên tắc → luân phiên hai ngả còn lại; con trỏ fallback chỉ tiến khi fallback thành công", () => {
  const sim = sim2(5, 5);
  put(sim, 0, 2, KIND.SOURCE, 0, ITEM.CRATE, perH(60));
  put(sim, 1, 2, B, 0);
  const sp = put(sim, 2, 2, KIND.SPLIT, 0, SPLIT_MODE.PRIORITY, 1); // trước = Đông: trống → luôn từ chối
  put(sim, 2, 1, KIND.SINK, 0);
  put(sim, 2, 3, KIND.SINK, 0);
  const [l, r] = rates(sim, [
    [2, 1],
    [2, 3],
  ], 200, 1200);
  assert.equal(l, 30);
  assert.equal(r, 30);
  // phải tắc (gỡ bến) → mọi món sang trái, con trỏ đứng ở "phải trước"
  assert.equal(run1(sim, { k: "remove", x: 2, y: 3 }).ok, true);
  const [l2] = rates(sim, [[2, 1]], 100, 1200);
  assert.equal(l2, 60);
  assert.equal(sim.rr[sp], 1, "fallback sang trái thành công → lần sau thử phải trước");
  // cấu hình bởi người chơi: đổi ngả ưu tiên sang trái
  assert.equal(run1(sim, { k: "config", x: 2, y: 2, p0: SPLIT_MODE.PRIORITY, p1: 0 }).ok, true);
  assert.equal(run1(sim, { k: "config", x: 2, y: 2, p0: SPLIT_MODE.PRIORITY, p1: 5 }).err, "param");
});

test("bộ chia lọc: món khớp CHỈ đi ngả chỉ định (chặn đầu hàng khi ngả đó tắc); món khác luân phiên hai ngả còn lại", () => {
  const sim = sim2(6, 5);
  put(sim, 0, 1, KIND.SOURCE, 1, ITEM.CRATE, perH(60));
  put(sim, 0, 3, KIND.SOURCE, 3, ITEM.SAND, perH(30));
  put(sim, 0, 2, B, 0);
  put(sim, 1, 2, B, 0);
  put(sim, 2, 2, KIND.SPLIT, 0, SPLIT_MODE.FILTER, ITEM.SAND * 4 + 1);
  put(sim, 3, 2, KIND.SINK, 0);
  put(sim, 2, 1, KIND.SINK, 0);
  put(sim, 2, 3, KIND.SINK, 0);
  sim.run(600);
  const S = (x: number, y: number, it: number) => sim.got[sim.entAt(x, y) * ITEM_COUNT + it];
  assert.equal(S(3, 2, ITEM.CRATE), 0, "kiện không đi ngả lọc");
  assert.ok(S(3, 2, ITEM.SAND) > 0);
  assert.equal(S(2, 1, ITEM.SAND) + S(2, 3, ITEM.SAND), 0, "cát chỉ đi ngả lọc");
  assert.ok(Math.abs(S(2, 1, ITEM.CRATE) - S(2, 3, ITEM.CRATE)) <= 1, "kiện luân phiên trái / phải");
  // ngả lọc tắc → cát kẹt trong bộ chia, kiện phía sau cũng đứng (chặn đầu hàng)
  assert.equal(run1(sim, { k: "remove", x: 3, y: 2 }).ok, true);
  sim.run(300);
  const c1 = S(2, 1, ITEM.CRATE) + S(2, 3, ITEM.CRATE);
  sim.run(300);
  assert.equal(S(2, 1, ITEM.CRATE) + S(2, 3, ITEM.CRATE), c1);
  assert.equal(sim.held[sim.entAt(2, 2)], ITEM.SAND);
});

test("nguồn xung + kho + bến theo vé (màn 7): 24 kiện / chu kỳ 480 tick, tồn giữa chu kỳ = 12, không phát hụt, không vé trống thừa", () => {
  const phases = Array.from({ length: 24 }, (_, i) => 1 + 10 * i);
  const tickets = Array.from({ length: 24 }, (_, i) => 5 + 20 * i);
  const sim = sim2(6, 3);
  sim.setSchedules([
    { period: 480, phases },
    { period: 480, phases: tickets },
  ]);
  const src = put(sim, 1, 1, KIND.SOURCE, 0, ITEM.CRATE, 0, 1);
  const ch = put(sim, 2, 1, KIND.CHEST, 0, 24);
  const snk = put(sim, 3, 1, KIND.SINK, 0, 0, 0, 2);
  sim.run(480 * 2);
  const d0 = sim.crafts[snk];
  let mid = -1;
  for (let i = 0; i < 480; i++) {
    sim.step();
    if (sim.tick % 480 === 240) mid = sim.chestCount(ch);
  }
  assert.equal(sim.crafts[snk] - d0, 24);
  assert.equal(mid, 12);
  assert.equal(sim.cnt2[src], 0, "missedRelease = 0");
  // nguồn tắc → phát hụt được đếm, món không sinh ra
  const t = sim2(4, 3);
  t.setSchedules([{ period: 480, phases }]);
  const s2 = put(t, 0, 1, KIND.SOURCE, 0, ITEM.CRATE, 0, 1);
  put(t, 1, 1, B, 0); // không có đích → 4 món + 1 rồi tắc
  t.run(480);
  assert.equal(t.crafts[s2] + t.cnt2[s2], 24);
  assert.equal(t.crafts[s2], t.itemsOnBelts());
  assert.ok(t.cnt2[s2] > 0);
  // bến theo vé không có hàng → vé trống
  const u = sim2(3, 3);
  u.setSchedules([{ period: 100, phases: [10, 60] }]);
  const k = put(u, 1, 1, KIND.SINK, 0, 0, 0, 1);
  u.run(250); // vé ở 10, 60, 110, 160, 210 → 4 đã chốt (vé 210 chốt ở lần kế)
  assert.equal(u.cnt2[k], 4);
});

test("bến theo vé: tối đa một món mỗi tick vé, đúng tick định trước (kẻ chờ tới lượt trước hay sau bến đều thấy vé)", () => {
  const empties: number[] = [];
  for (const order of ["srcFirst", "sinkFirst"]) {
    const sim = sim2(6, 3);
    sim.setSchedules([{ period: 40, phases: [7] }]);
    let snk = -1;
    if (order === "sinkFirst") snk = put(sim, 4, 1, KIND.SINK, 0, 0, 0, 1);
    put(sim, 0, 1, KIND.SOURCE, 0, ITEM.CRATE, FAST);
    line(sim, 1, 3, 1);
    if (order === "srcFirst") snk = put(sim, 4, 1, KIND.SINK, 0, 0, 0, 1);
    const ticks: number[] = [];
    let n = 0;
    for (let i = 0; i < 400; i++) {
      sim.step();
      if (sim.crafts[snk] !== n) {
        n = sim.crafts[snk];
        ticks.push(sim.tick);
      }
    }
    assert.ok(ticks.length >= 8);
    for (const t of ticks) assert.equal(t % 40, 7, order);
    // hồi quy: vé đã dùng không bị tính "trống" khi kẻ đưa hàng chạy trước bến trong cùng tick
    empties.push(sim.cnt2[snk]);
  }
  assert.equal(empties[0], empties[1]);
  assert.ok(empties[0] <= 2, String(empties[0]));
});

// ───────────── công thức ─────────────

test("SEAL 2 lõi + 1 vỏ → 1 màng: nguồn 30 lõi + 12 vỏ → 12 màng/phút; chỉ có lõi → không bắt đầu (trừ nguyên tử), kho lõi 4", () => {
  const mk = (core: number, shell: number) => {
    const sim = sim2(5, 4);
    put(sim, 0, 2, KIND.SOURCE, 0, ITEM.CORE, perH(core));
    if (shell) put(sim, 1, 1, KIND.SOURCE, 1, ITEM.SHELL, perH(shell));
    put(sim, 1, 2, KIND.MACHINE, 0, RECIPE.SEAL);
    put(sim, 2, 2, KIND.SINK, 0, ITEM.MEMBRANE);
    return sim;
  };
  assert.deepEqual(rates(mk(30, 12), [[2, 2]], 600, 1200), [12]);
  assert.deepEqual(rates(mk(22, 18), [[2, 2]], 600, 2400), [11]);
  const only = mk(30, 0);
  only.run(600);
  const m = only.entAt(1, 2);
  assert.equal(only.bufA[m], 4);
  assert.equal(only.bufB[m], 0);
  assert.equal(only.crafts[m], 0);
  assert.equal(only.reason[m], REASON.STARVED);
  // vỏ tới → trừ 2 lõi + 1 vỏ cùng lúc
  put(only, 1, 1, KIND.SOURCE, 1, ITEM.SHELL, perH(1));
  for (let i = 0; i < 200 && only.finish[m] === -1; i++) only.step();
  assert.notEqual(only.finish[m], -1);
  assert.equal(only.bufA[m], 2);
  assert.equal(only.bufB[m], 0);
});

test("đồng sản phẩm: 2 vỏ → tấm (trước) + mảnh (phải); đầu ra phụ đầy → máy dừng dù đầu ra chính thoáng", () => {
  const mk = (side: boolean) => {
    const sim = sim2(5, 5);
    put(sim, 0, 2, KIND.SOURCE, 0, ITEM.SHELL, perH(60));
    put(sim, 1, 2, KIND.MACHINE, 0, RECIPE.CRACK);
    put(sim, 2, 2, KIND.SINK, 0, ITEM.PLATE);
    if (side) put(sim, 1, 3, KIND.SINK, 0, ITEM.SHARD);
    return sim;
  };
  const [plate, shard] = rates(mk(true), [
    [2, 2],
    [1, 3],
  ], 400, 1200);
  assert.equal(plate, 15);
  assert.equal(shard, 15);
  const sim = mk(false);
  sim.run(1200);
  const m = sim.entAt(1, 2);
  assert.equal(got(sim, 2, 2), 2, "2 mẻ rồi dừng (kho phụ 2)");
  assert.equal(sim.outB[m], 2);
  assert.equal(sim.reason[m], REASON.OUTFULL);
  // không nhận nguyên liệu qua mặt phụ
  assert.equal(describePorts(KIND.MACHINE, 0, 1, 2, RECIPE.CRACK).inDirs.includes(3), false);
});

// ───────────── băng nhanh ─────────────

test("băng nhanh: 12 tick / ô, 400 món/phút; ranh giới tốc độ: nhanh → thường 240, thường → nhanh 240", () => {
  const mk = (a: number, b: number) => {
    const sim = sim2(10, 3);
    put(sim, 0, 1, KIND.SOURCE, 0, ITEM.CRATE, FAST);
    line(sim, 1, 4, 1, 0, a);
    line(sim, 5, 8, 1, 0, b);
    put(sim, 9, 1, KIND.SINK, 0);
    return sim;
  };
  const f = mk(1, 1);
  assert.deepEqual(rates(f, [[9, 1]], 300, 1200), [400]);
  assert.equal(f.segOf[f.idx(1, 1)], f.segOf[f.idx(8, 1)]);
  const fs = mk(1, 0);
  fs.ensureTopo();
  assert.notEqual(fs.segOf[fs.idx(4, 1)], fs.segOf[fs.idx(5, 1)], "đổi tốc độ = ranh giới đoạn");
  assert.deepEqual(rates(fs, [[9, 1]], 300, 1200), [240]);
  assert.deepEqual(rates(mk(0, 1), [[9, 1]], 300, 1200), [240]);
  // một món trên băng nhanh: 12 tick mỗi ô
  const one = mk(1, 1);
  one.seed(1, 1, ITEM.SAND, SUB);
  one.setup({ k: "remove", x: 0, y: 1 });
  one.step();
  const s = one.segOf[one.idx(1, 1)];
  const p0 = one.gap[one.rbOff[s] + one.rbHead[s]];
  one.run(12);
  assert.equal(p0 - one.gap[one.rbOff[s] + one.rbHead[s]], SUB);
  // đè băng thường bằng băng nhanh = nâng cấp
  assert.equal(run1(one, { k: "place", x: 8, y: 1, kind: B, dir: 0, p0: 0 }).ok, true);
  assert.equal(one.p0[one.entAt(8, 1)], 0);
});

// ───────────── cổng + lệnh ─────────────

test("mô tả cổng: tay (lấy / thả / quét), cặp (đầu kia / ô giữa), máy (mặt nhận / xuất, món nhận), bộ chia lọc", () => {
  const ins = describePorts(KIND.INSERTER, 0, 5, 5, INS.LONG);
  assert.deepEqual(ins.pick, { x: 3, y: 5 });
  assert.deepEqual(ins.drop, { x: 7, y: 5 });
  assert.equal(ins.sweep!.length, 2);
  const t = describePorts(KIND.TUNNEL, 1, 2, 2, 0, 0, 4);
  assert.deepEqual(t.partner, { x: 2, y: 6 });
  assert.equal(t.span!.length, 3);
  // miệng vào hướng Nam: nhận từ sau + nạp cạnh, không nhận từ phía trước (chơi thử C: B3)
  assert.deepEqual(t.inDirs, [0, 1, 2]);
  const m = describePorts(KIND.MACHINE, 0, 0, 0, RECIPE.SEAL);
  assert.deepEqual(m.accepts, [ITEM.CORE, ITEM.SHELL]);
  assert.deepEqual(m.inDirs, [0, 1, 3]);
  const sp = describePorts(KIND.SPLIT, 0, 4, 4, SPLIT_MODE.FILTER, ITEM.SAND * 4 + 2);
  assert.equal(sp.outs[2].only, ITEM.SAND);
  assert.equal(sp.outs[0].only, 0);
  // bộ luật 1 từ chối loại / lệnh mới
  const old = new FactorySim(4, 4);
  assert.equal(old.check({ k: "place", x: 1, y: 1, kind: KIND.INSERTER, dir: 0 }).err, "ruleset");
  assert.equal(old.check({ k: "pair", x: 1, y: 1, kind: KIND.TUNNEL, dir: 0, len: 2 }).err, "ruleset");
  // lệnh lẻ cho miệng cặp
  const s = sim2(8, 3);
  assert.equal(s.check({ k: "place", x: 1, y: 1, kind: KIND.TUNNEL, dir: 0 }).err, "pair");
  assert.equal(s.check({ k: "place", x: 1, y: 1, kind: KIND.INSERTER, dir: 0, p0: 5 }).err, "param");
  // ô dưới mặt cầu (cùng cao độ) bị giữ chỗ
  const b = sim2(10, 3);
  for (let x = 3; x <= 4; x++) b.setTerrain(x, 1, { water: true });
  assert.ok(b.setup({ k: "pair", x: 1, y: 1, kind: KIND.BRIDGE, dir: 0, len: 5 }).ok);
  assert.equal(b.check({ k: "place", x: 2, y: 1, kind: B, dir: 0 }).err, "clearance");
  assert.equal(b.check({ k: "place", x: 2, y: 2, kind: B, dir: 0 }).err, undefined);
  void TER;
});
