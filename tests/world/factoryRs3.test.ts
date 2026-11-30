/**
 * Bộ luật 3 (rs3 — Giai đoạn 2 · B3, lib/world/factory/rs3.ts): ống / bơm / bể / van tràn, cửa lấy nước theo triều, máy mẻ / nhiệt /
 * lưu chất, mạch logic. Mỗi luật kiểm bằng con số; bảo toàn lưu chất MỌI tick; ngủ = không ngủ từng tick; ảnh chụp giữa chừng chạy tiếp
 * y hệt; bộ luật 2 từ chối mọi loại / công thức mới.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { GATE, ITEM, ITEM_COUNT, KIND, PIPE_CAP, PUMP_RATE, RECIPE, SENSE, TER, TPS, type Dir } from "@/lib/world/factory/defs";
import { FactorySim, type Command, type SimOptions } from "@/lib/world/factory/sim";
import { fluidStored, levelAt, shareOut } from "@/lib/world/factory/rs3";
import { belt, gate, machine, pipeRoute, place, pump, route, sensor, tank, valve } from "@/lib/world/factory/layoutKit";

const sim3 = (W: number, H: number, o: SimOptions = {}) => new FactorySim(W, H, { ruleset: 2, rs3: true, ...o });
function apply(sim: FactorySim, cmds: Command[]) {
  for (const c of cmds) {
    const r = sim.setup(c);
    assert.ok(r.ok, `${JSON.stringify(c)}: ${r.err}`);
  }
}
/** nước dưới đáy cao độ h ở cột x (cả cột) */
function sea(sim: FactorySim, x: number, h = 0) {
  for (let y = 0; y < sim.H; y++) sim.setTerrain(x, y, { water: true, land: false, h });
}
const fl = (sim: FactorySim) => sim.x3!;
const balance = (sim: FactorySim) => {
  const x = fl(sim);
  return x.fIn - (fluidStored(sim) + x.fOut + x.fLost + x.fVent);
};
const gotAt = (sim: FactorySim, x: number, y: number, it: number) => sim.got[sim.entAt(x, y) * ITEM_COUNT + it];
const waterSink = (x: number, y: number): Command => place(x, y, KIND.SINK, 0, ITEM.WATER);

test("bộ luật 2 từ chối loại / công thức / bến lưu chất của bộ luật 3; băm bộ luật 2 không đổi khi cờ tắt", () => {
  const s = new FactorySim(8, 4, { ruleset: 2 });
  assert.equal(s.x3, null);
  for (const c of [place(1, 1, KIND.PIPE, 0), place(1, 1, KIND.PUMP, 0), tank(1, 1, 100), place(1, 1, KIND.GATE, 0), place(1, 1, KIND.SENSOR, 0)]) assert.equal(s.check(c).err, "ruleset", JSON.stringify(c));
  assert.equal(s.check(place(1, 1, KIND.PIPE, 0)).err, "ruleset");
  assert.equal(s.check(machine(1, 1, 0, RECIPE.KILN)).err, "param");
  assert.equal(s.check(waterSink(1, 1)).err, "param");
  // cùng bố cục bộ luật 2: có cờ rs3 thì băm khác (đánh dấu), không cờ thì như cũ
  const a = new FactorySim(8, 4, { ruleset: 2 });
  const b = new FactorySim(8, 4, { ruleset: 2 });
  for (const q of [a, b]) apply(q, [place(0, 1, KIND.SOURCE, 0, ITEM.CRATE, 3600), ...route([[1, 1], [6, 1]]), place(7, 1, KIND.SINK, 0)]);
  a.run(300);
  b.run(300);
  assert.equal(a.hash(), b.hash());
  assert.equal(a.snapshot().got[0][1].length, 9, "ảnh chụp bộ luật 2 giữ 9 ô got");
});

test("chia theo tỷ lệ: Σ = min(tổng, Σ phần), phần dư lớn nhất", () => {
  assert.deepEqual(shareOut(10, [5, 5]), [5, 5]);
  assert.deepEqual(shareOut(5, [5, 5]), [3, 2]);
  assert.deepEqual(shareOut(7, [10, 5, 5]), [3, 2, 2]);
  assert.deepEqual(shareOut(0, [5]), [0]);
  for (let t = 0; t < 40; t++) {
    const p = [3, 7, 11, 2];
    const s = shareOut(t, p);
    assert.equal(s.reduce((a, b) => a + b, 0), Math.min(t, 23));
    s.forEach((v, i) => assert.ok(v <= p[i]));
  }
});

test("cửa lấy nước → ống → bến: đúng công suất bơm 100 / s = 6 000 / phút, bảo toàn mỗi tick", () => {
  const s = sim3(10, 3);
  sea(s, 0);
  apply(s, [pump(1, 1, 0), ...pipeRoute([[2, 1], [7, 1]]), waterSink(8, 1)]);
  for (let t = 0; t < 600; t++) {
    s.step();
    assert.equal(balance(s), 0, `tick ${t}`);
  }
  const a = gotAt(s, 8, 1, ITEM.WATER);
  s.run(1200);
  assert.equal(gotAt(s, 8, 1, ITEM.WATER) - a, PUMP_RATE * 1200);
  assert.equal(PUMP_RATE * TPS * 60, 6000);
});

test("bơm đổ thẳng vào bến; ống không nối (bơm không có đích) thì không hút", () => {
  const s = sim3(6, 3);
  sea(s, 0);
  apply(s, [pump(1, 1, 0), waterSink(2, 1)]);
  s.run(100);
  assert.equal(gotAt(s, 2, 1, ITEM.WATER), 100 * PUMP_RATE);
  const t = sim3(6, 3);
  sea(t, 0);
  apply(t, [pump(1, 1, 0), waterSink(4, 1)]);
  t.run(100);
  assert.equal(t.x3!.fIn, 0);
});

test("triều: cửa lấy trên bãi cạn (đáy 2) chỉ hút khi triều ≥ 3; cửa ở lạch sâu (đáy 0) hút cả lúc triều thấp", () => {
  // chu kỳ 400 tick: 200 tick triều 3, 200 tick triều 1
  const tide = { period: 400, levels: [3, 1] };
  const mk = (h: number) => {
    const s = sim3(8, 3, { tide });
    sea(s, 0, h);
    apply(s, [pump(1, 1, 0), waterSink(2, 1)]);
    s.run(800);
    return gotAt(s, 2, 1, ITEM.WATER);
  };
  assert.equal(mk(0), 800 * PUMP_RATE);
  assert.equal(mk(2), 400 * PUMP_RATE);
  assert.equal(mk(3), 0);
});

test("bể đệm qua triều thấp: tích lúc triều cao, xả đều lúc triều thấp (mức bể đúng S(t) = S0 + (vào − ra)·t)", () => {
  // lạch đáy 2: triều cao 600 tick / thấp 600 tick; hai bơm vào (10 / tick) → bể 6 000 → một bơm ra (5 / tick) → bến
  const tide = { period: 1200, levels: [3, 1] };
  const s = sim3(10, 4, { tide });
  sea(s, 0, 2);
  apply(s, [pump(1, 1, 0), pump(1, 2, 0), ...pipeRoute([[2, 1], [2, 2]]), place(3, 1, KIND.TANK, 0, 6000), pump(4, 1, 0), waterSink(5, 1)]);
  const lv: number[] = [];
  for (let t = 0; t < 2400; t++) {
    s.step();
    if (t % 100 === 99) lv.push(fluidStored(s));
    assert.equal(balance(s), 0);
  }
  // triều cao: tăng (10 − 5) = 5 / tick → +500 mỗi 100 tick; triều thấp: giảm 5 / tick
  assert.ok(lv[1] - lv[0] === 500, `${lv}`);
  assert.ok(lv[7] - lv[6] === -500, `${lv}`);
  // bến nhận ĐỀU 5 / tick cả chu kỳ sau khởi động (bể không cạn)
  const a = gotAt(s, 5, 1, ITEM.WATER);
  s.run(1200);
  assert.equal(gotAt(s, 5, 1, ITEM.WATER) - a, 1200 * PUMP_RATE);
});

test("hai bơm hút chung một mạng thiếu nước: chia theo tỷ lệ công suất (mỗi bên 2,5 / tick)", () => {
  const s = sim3(10, 5);
  sea(s, 0);
  // một cửa lấy 5 / tick → ống → hai bơm ra hai bến
  apply(s, [pump(1, 2, 0), ...pipeRoute([[2, 2], [4, 2]]), ...pipeRoute([[4, 1], [4, 1]]), ...pipeRoute([[4, 3], [4, 3]]), pump(5, 1, 0), pump(5, 3, 0), waterSink(6, 1), waterSink(6, 3)]);
  s.run(400);
  const a = [gotAt(s, 6, 1, ITEM.WATER), gotAt(s, 6, 3, ITEM.WATER)];
  s.run(1200);
  const d = [gotAt(s, 6, 1, ITEM.WATER) - a[0], gotAt(s, 6, 3, ITEM.WATER) - a[1]];
  assert.equal(d[0] + d[1], 1200 * PUMP_RATE);
  assert.ok(Math.abs(d[0] - d[1]) <= 1200, `${d}`);
  assert.ok(d[0] >= 2400 && d[1] >= 2400, `${d}`);
});

test("van tràn: mạng sau đầy tới ngưỡng rồi mới cho qua (ưu tiên làm đầy bể chính)", () => {
  const s = sim3(12, 4);
  sea(s, 0);
  // cửa lấy → bể A (1 000) —van 80 %→ ống → bến B
  apply(s, [pump(1, 1, 0), place(2, 1, KIND.TANK, 0, 1000), valve(3, 1, 0, 80), ...pipeRoute([[4, 1], [5, 1]]), waterSink(6, 1)]);
  s.run(100);
  assert.equal(gotAt(s, 6, 1, ITEM.WATER), 0);
  assert.equal(levelAt(s, s.idx(2, 1)), 50);
  s.run(400);
  assert.ok(gotAt(s, 6, 1, ITEM.WATER) > 0);
  assert.equal(levelAt(s, s.idx(2, 1)), 80);
});

test("ống cắt đôi mạng: gỡ một ô giữa → hai mạng; lưu chất trong ô gỡ tính mất; bảo toàn", () => {
  const s = sim3(12, 3);
  sea(s, 0);
  apply(s, [pump(1, 1, 0), ...pipeRoute([[2, 1], [9, 1]])]);
  s.run(100);
  assert.equal(fl(s).nets.length, 1);
  assert.equal(fluidStored(s), 8 * PIPE_CAP);
  s.enqueue({ k: "remove", x: 5, y: 1 });
  s.step();
  assert.equal(fl(s).nets.length, 2);
  assert.equal(fl(s).fLost, PIPE_CAP);
  assert.equal(balance(s), 0);
});

test("lò mẻ: đốt 240 khí nóng / mẻ, chạy liên tục 4 phôi / 12 s; để nguội (rảnh > 6 s) thêm 12 s + 240 khí nóng; khói thải ra cổng xả (trái)", () => {
  const run = (perMin: number, exhaust = false) => {
    const s = sim3(10, 6);
    apply(s, [
      place(0, 1, KIND.SOURCE, 0, ITEM.BLANK, perMin * 60),
      ...route([[1, 1], [2, 1]]),
      machine(3, 1, 0, RECIPE.KILN),
      ...route([[4, 1], [6, 1]]),
      place(7, 1, KIND.SINK, 0, ITEM.SHELL),
      // nhiên liệu: mảnh → lò đốt (4,3) hướng Đông, cổng xả (trái) = (4,2) → ống → bể (3,2) sát lò
      place(3, 2, KIND.TANK, 0, 2400),
      ...pipeRoute([[4, 2], [4, 2]]),
      place(2, 3, KIND.SOURCE, 0, ITEM.SHARD, 3600),
      belt(3, 3, 0),
      machine(4, 3, 0, RECIPE.BURNER),
    ]);
    if (exhaust) apply(s, pipeRoute([[3, 0], [5, 0]]));
    s.run(1200);
    const a = gotAt(s, 7, 1, ITEM.SHELL);
    const b0 = s.crafts[s.entAt(4, 3)];
    s.run(2400);
    return { rate: ((gotAt(s, 7, 1, ITEM.SHELL) - a) * 1200) / 2400, shards: s.crafts[s.entAt(4, 3)] - b0, s };
  };
  // nhiên liệu lò = khí nóng đã trừ (fOut — lò là nơi tiêu thụ duy nhất) trong cửa sổ
  const heatOf = (perMin: number) => {
    const s = run(perMin).s;
    const h0 = s.x3!.fOut;
    s.run(2400);
    return s.x3!.fOut - h0;
  };
  // cấp dư (60 / phút) → mẻ liền nhau: 4 vỏ / 12 s = 20 / phút; nhiên liệu 240 / 4 vỏ = 60 khí nóng = ½ mảnh / vỏ
  const fast = run(60);
  assert.equal(fast.rate, 20);
  assert.equal(heatOf(60), 2400, "10 mẻ ấm × 240");
  // cấp 8 phôi / phút: mẻ nguội dài 24 s, mẻ kế đủ phôi sau đúng 6 s (không "quá" 6 s) → ấm; xen kẽ nguội / ấm, vẫn theo kịp nguồn
  const slow = run(8);
  assert.equal(slow.rate, 8);
  assert.equal(heatOf(8), 1440, "2 mẻ nguội × 480 + 2 mẻ ấm × 240");
  // lò đốt chỉ đốt khi mạng còn chỗ: phần xả ra trời chỉ là khói lò nung (bội của 120 / mẻ)
  assert.equal(slow.s.x3!.fVent % 120, 0);
  assert.equal(balance(slow.s), 0);
  // cổng xả nối ống → khói vào mạng (không xả ra trời)
  const ex = run(60, true);
  assert.ok(fluidStored(ex.s) > 0 && ex.s.x3!.fVent < fast.s.x3!.fVent);
});

test("buồng sấy cần khí nóng (nguyên tử); lò đốt mảnh cấp khí nóng qua ống; thiếu nhiệt → chờ", () => {
  const s = sim3(12, 5);
  // mảnh → lò đốt (6,3) đẩy khí nóng vào ống (6,2)…(4,2) → buồng sấy (3,2) cạnh ống; đất sét → buồng sấy → bến phôi
  apply(s, [
    place(0, 1, KIND.SOURCE, 0, ITEM.CLAY, 3600),
    ...route([[1, 1], [2, 1]]),
    machine(3, 1, 0, RECIPE.DRY_HOT),
    ...route([[4, 1], [5, 1]]),
    place(6, 1, KIND.SINK, 0, ITEM.BLANK),
    ...pipeRoute([[3, 2], [5, 2]]),
  ]);
  s.run(600);
  assert.equal(gotAt(s, 6, 1, ITEM.BLANK), 0, "không có nhiệt → buồng sấy chờ");
  // lò đốt (6,3) hướng Bắc: cổng xả = mặt trái = Tây (5,3) → ống nối vào mạng (5,2)
  apply(s, [place(9, 3, KIND.SOURCE, 2, ITEM.SHARD, 1800), ...route([[8, 3], [7, 3]], 2), machine(6, 3, 3, RECIPE.BURNER), ...pipeRoute([[5, 3], [5, 3]])]);
  s.run(1200);
  const a = gotAt(s, 6, 1, ITEM.BLANK);
  s.run(1200);
  // 30 mảnh / phút × 120 = 3 600 nhiệt / phút → 60 phôi / phút về nhiệt, máy 20 / phút (3 s / mẻ) → 20
  assert.equal(gotAt(s, 6, 1, ITEM.BLANK) - a, 20);
  assert.equal(balance(s), 0);
});

test("mạch logic: cảm biến mức đọc ô SAU; chốt SR theo triều (đặt khi triều ≥ 3, xoá khi triều < 1, GIỮ ở giữa — trễ)", () => {
  const t = sim3(10, 6);
  sea(t, 0);
  apply(t, [pump(1, 2, 0), place(2, 2, KIND.TANK, 0, 1000), sensor(2, 3, 1, SENSE.LEVEL, 50)]);
  t.run(60);
  assert.equal(t.x3!.lv[t.entAt(2, 3)], 0);
  t.run(60);
  assert.equal(t.x3!.lv[t.entAt(2, 3)], 1);
  // chốt (5,5) hướng Đông: trái = Bắc (đặt), phải = Nam (xoá)
  const s = sim3(10, 9, { tide: { period: 400, levels: [0, 3, 2, 0] } });
  apply(s, [gate(5, 5, 0, GATE.LATCH), sensor(5, 4, 1, SENSE.TIDE, 3), gate(5, 6, 3, GATE.NOT), sensor(5, 7, 3, SENSE.TIDE, 1)]);
  const L = s.entAt(5, 5);
  const at: Record<number, number> = {};
  for (let k = 0; k < 800; k++) {
    s.step();
    at[s.tick] = s.x3!.lv[L];
  }
  assert.deepEqual([at[450], at[550], at[650], at[750]], [0, 1, 1, 0]);
});

test("mạch logic điều khiển bơm: NOT(mức ≥ 90 %) → bơm cấp tự tắt khi bể đầy; cổng trễ đúng 1 tick mỗi tầng", () => {
  const s = sim3(10, 6);
  sea(s, 0);
  // cửa lấy (1,2) → bể (2,2) 1 000; cảm biến (2,3) hướng Nam đọc (2,2) → xuất (2,4); NOT (2,4) hướng Tây → (1,4); OR (1,4) hướng Bắc → (1,3); OR (1,3) Bắc → bơm (1,2)
  apply(s, [pump(1, 2, 0), place(2, 2, KIND.TANK, 0, 1000), sensor(2, 3, 1, SENSE.LEVEL, 90), gate(2, 4, 2, GATE.NOT), gate(1, 4, 3, GATE.OR), gate(1, 3, 3, GATE.OR)]);
  s.run(400);
  const lv = levelAt(s, s.idx(2, 2));
  // bơm tắt sau khi mức ≥ 90 %: trễ cảm biến 1 + NOT 1 + 2 tiếp sức = 4 tick × 5 = 20 đơn vị = 2 %
  assert.ok(lv >= 90 && lv <= 93, `mức ${lv}`);
  assert.equal(s.x3!.ctl[s.entAt(1, 2)], 0);
});

test("mạch logic ghi đường bộ chia (1 → trái, 0 → phải) và đếm chia tần", () => {
  const s = sim3(12, 7);
  // nguồn → bộ chia (4,3) hướng Đông; trái = Bắc (4,2), phải = Nam (4,4); hai bến
  apply(s, [place(0, 3, KIND.SOURCE, 0, ITEM.CRATE, 3600), ...route([[1, 3], [3, 3]]), place(4, 3, KIND.SPLIT, 0), ...route([[4, 2], [4, 1]], 3), place(4, 0, KIND.SINK, 0), ...route([[4, 4], [4, 5]], 1), place(4, 6, KIND.SINK, 0)]);
  // cổng OR không đầu vào → 0 → mọi món sang phải; trỏ vào bộ chia từ (5,3) hướng Tây
  apply(s, [gate(5, 3, 2, GATE.OR)]);
  s.run(1200);
  assert.equal(s.crafts[s.entAt(4, 0)], 0);
  assert.ok(s.crafts[s.entAt(4, 6)] > 30);
  // đổi sang NOT (1) → mọi món sang trái
  s.enqueue({ k: "config", x: 5, y: 3, p0: GATE.NOT });
  s.run(10);
  const a = s.crafts[s.entAt(4, 6)];
  s.run(1200);
  assert.ok(s.crafts[s.entAt(4, 6)] - a <= 10, "chỉ hàng đang trên băng phải");
  assert.ok(s.crafts[s.entAt(4, 0)] > 30);
});

test("ngủ = không ngủ từng tick; ảnh chụp giữa chừng (mạng đang chảy, lò đang nung, chốt đang giữ) chạy tiếp y hệt", () => {
  const build = (o: SimOptions) => {
    const s = sim3(16, 8, { tide: { period: 600, levels: [3, 1, 2] }, ...o });
    sea(s, 0, 1);
    apply(s, [
      pump(1, 1, 0),
      pump(1, 2, 0),
      ...pipeRoute([[2, 1], [2, 2]]),
      place(3, 1, KIND.TANK, 0, 3000),
      valve(4, 1, 0, 40),
      ...pipeRoute([[5, 1], [6, 1]]),
      pump(7, 1, 0),
      waterSink(8, 1),
      sensor(3, 0, 0, SENSE.LEVEL, 30),
      gate(4, 0, 1, GATE.NOT),
      place(1, 5, KIND.SOURCE, 0, ITEM.BLANK, 900),
      ...route([[2, 5], [2, 5]], 0),
      machine(3, 5, 0, RECIPE.KILN),
      ...route([[4, 5], [6, 5]]),
      place(7, 5, KIND.SINK, 0, ITEM.SHELL),
      ...pipeRoute([[3, 6], [6, 6]]),
      place(2, 6, KIND.TANK, 0, 2400),
      ...pipeRoute([[3, 4], [4, 4]]),
      place(1, 7, KIND.SOURCE, 0, ITEM.SHARD, 1800),
      machine(2, 7, 0, RECIPE.BURNER),
      machine(7, 6, 0, RECIPE.DRY_HOT),
      place(9, 4, KIND.SOURCE, 1, ITEM.CLAY, 600),
      ...route([[9, 5], [9, 5]], 2),
      belt(8, 5, 2),
    ]);
    return s;
  };
  const a = build({});
  const b = build({ noSleep: true });
  for (let t = 0; t < 3000; t++) {
    a.step();
    b.step();
    if (t % 7 === 0) assert.equal(a.hash(), b.hash(), `tick ${t}`);
    if (t === 1500) {
      const c = FactorySim.fromSnapshot(JSON.parse(JSON.stringify(a.snapshot())));
      assert.equal(c.hash(), a.hash(), "nạp lại cùng băm");
      for (let k = 0; k < 900; k++) {
        a.step();
        c.step();
        b.step();
      }
      assert.equal(c.hash(), a.hash(), "chạy tiếp y hệt");
      assert.equal(b.hash(), a.hash());
      t += 900;
    }
    assert.equal(balance(a), 0);
  }
  void TER;
  void ([0, 1, 2, 3] as Dir[]);
});
