/**
 * Lõi mô phỏng nhà máy (lib/world/factory): thông lượng băng, áp lực ngược, bộ chia, tỉ lệ máy theo BCNN, ngủ / đánh thức,
 * tất định (nhật ký lệnh, ảnh chụp, so với chế độ không ngủ), thử tải 10k thực thể trong ngân sách thời gian.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { BELT_PER_MIN, GAP, ITEM, ITEM_COUNT, KIND, RECIPE, SUB, TPS, sourceGap, type Dir } from "@/lib/world/factory/defs";
import { FactorySim, type Command } from "@/lib/world/factory/sim";
import { measureNow } from "@/lib/world/factory/levels";
import { makeStressSim, stressCommands } from "@/lib/world/factory/stress";

const B = KIND.BELT;
const perH = (perMin: number) => perMin * 60;

function line(sim: FactorySim, x0: number, x1: number, y: number, dir: Dir = 0) {
  for (let x = x0; x <= x1; x++) sim.setup({ k: "place", x, y, kind: B, dir });
}
const got = (sim: FactorySim, x: number, y: number, item?: number) => {
  const e = sim.entAt(x, y);
  if (item) return sim.got[e * ITEM_COUNT + item];
  let n = 0;
  for (let i = 0; i < ITEM_COUNT; i++) n += sim.got[e * ITEM_COUNT + i];
  return n;
};
/** tổng món: đã nhả = đang trên băng + trong máy + đã giao + mất (bảo toàn) */
function conserved(sim: FactorySim) {
  let emitted = 0;
  let delivered = 0;
  let consumed = 0;
  let produced = 0;
  for (let e = 0; e < sim.maxId; e++) {
    if (sim.kind[e] === KIND.SOURCE) emitted += sim.crafts[e];
    if (sim.kind[e] === KIND.SINK) delivered += sim.crafts[e];
    if (sim.kind[e] === KIND.MACHINE) {
      consumed += sim.crafts[e] + (sim.finish[e] >= 0 ? 1 : 0);
      produced += sim.crafts[e];
    }
  }
  // mẻ đang chạy đã tiêu nguyên liệu nhưng chưa ra sản phẩm → không nằm ở đâu cả
  return emitted - consumed + produced === sim.itemsOnBelts() + sim.itemsInside() + delivered + sim.lost;
}

test("nguồn 12/phút qua băng dài tới bến: đúng 12 kiện mỗi phút", () => {
  const sim = new FactorySim(16, 3);
  sim.setup({ k: "place", x: 0, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: perH(12) });
  line(sim, 1, 13, 1);
  sim.setup({ k: "place", x: 14, y: 1, kind: KIND.SINK, dir: 0 });
  const m = measureNow(sim, 20 * TPS, 60 * TPS);
  assert.ok(Math.abs(m.sinks[0].perMin - 12) <= 1, String(m.sinks[0].perMin));
  assert.ok(conserved(sim));
});

test("băng đầy công suất: 240 món/phút (tốc độ / khoảng cách), không phụ thuộc thứ tự đoạn", () => {
  assert.equal(BELT_PER_MIN, 240);
  // nguồn nhả mỗi tick (nhanh hơn băng) → băng là giới hạn; tuyến có cua + nhiều đoạn (bộ chia 1 ngả ở giữa)
  const sim = new FactorySim(14, 6);
  sim.setup({ k: "place", x: 0, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: TPS * 3600 });
  line(sim, 1, 5, 1);
  sim.setup({ k: "place", x: 6, y: 1, kind: B, dir: 1 });
  sim.setup({ k: "place", x: 6, y: 2, kind: B, dir: 1 });
  sim.setup({ k: "place", x: 6, y: 3, kind: B, dir: 0 });
  line(sim, 7, 11, 3);
  sim.setup({ k: "place", x: 12, y: 3, kind: KIND.SINK, dir: 0 });
  const m = measureNow(sim, 30 * TPS, 60 * TPS);
  assert.ok(Math.abs(m.sinks[0].perMin - 240) <= 4, String(m.sinks[0].perMin));
});

test("áp lực ngược: bến bị gỡ → băng dồn đầy đúng sức chứa, nguồn dừng, không mất món, cả tuyến ngủ", () => {
  const sim = new FactorySim(12, 3);
  sim.setup({ k: "place", x: 0, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: TPS * 3600 });
  line(sim, 1, 8, 1);
  // không có bến: món dồn ở mép ra
  sim.run(60 * TPS);
  const cap = 8 * (SUB / GAP) + 1;
  assert.ok(sim.itemsOnBelts() >= cap - 1 && sim.itemsOnBelts() <= cap, String(sim.itemsOnBelts()));
  assert.equal(sim.lost, 0);
  const src = sim.entAt(0, 1);
  assert.equal(sim.outN[src], 1, "nguồn giữ món, chờ chỗ");
  sim.step();
  assert.equal(sim.workE, 0, "nguồn ngủ");
  assert.equal(sim.workS, 0, "đoạn đã nén ngủ");
  // đặt bến → tuyến chạy lại
  sim.enqueue({ k: "place", x: 9, y: 1, kind: KIND.SINK, dir: 0 });
  sim.run(10 * TPS);
  assert.ok(got(sim, 9, 1) >= 30, String(got(sim, 9, 1)));
  assert.ok(conserved(sim));
});

test("bộ chia 3 ngả: mỗi ngả đúng ⅓; 2 ngả: ½; ngả bị chặn → các ngả còn lại nhận hết", () => {
  const sim = new FactorySim(9, 9);
  sim.setup({ k: "place", x: 0, y: 4, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: perH(12) });
  line(sim, 1, 2, 4);
  sim.setup({ k: "place", x: 3, y: 4, kind: KIND.SPLIT, dir: 0 });
  // trái (bắc), trước (đông), phải (nam)
  sim.setup({ k: "place", x: 3, y: 3, kind: B, dir: 3 });
  sim.setup({ k: "place", x: 3, y: 2, kind: KIND.SINK, dir: 0, p1: 0 });
  line(sim, 4, 5, 4);
  sim.setup({ k: "place", x: 6, y: 4, kind: KIND.SINK, dir: 0, p1: 1 });
  sim.setup({ k: "place", x: 3, y: 5, kind: B, dir: 1 });
  sim.setup({ k: "place", x: 3, y: 6, kind: KIND.SINK, dir: 0, p1: 2 });
  let m = measureNow(sim, 20 * TPS, 60 * TPS);
  for (const s of m.sinks) assert.ok(Math.abs(s.perMin - 4) <= 1, `ngả ${s.label}: ${s.perMin}`);
  // bỏ ngả trước → 2 ngả mỗi ngả 6
  sim.enqueue({ k: "remove", x: 4, y: 4 });
  m = measureNow(sim, 20 * TPS, 60 * TPS);
  assert.ok(Math.abs(m.sinks.find((s) => s.label === 0)!.perMin - 6) <= 1);
  assert.ok(Math.abs(m.sinks.find((s) => s.label === 2)!.perMin - 6) <= 1);
  // ngả phải dồn (bến bị gỡ, băng đầy) → ngả trái nhận cả 12
  sim.enqueue({ k: "remove", x: 3, y: 6 });
  m = measureNow(sim, 40 * TPS, 60 * TPS);
  assert.ok(Math.abs(m.sinks.find((s) => s.label === 0)!.perMin - 12) <= 1, String(m.sinks.map((s) => s.perMin)));
});

test("gộp hai tuyến (nạp cạnh): tổng = 12 + 12", () => {
  const sim = new FactorySim(10, 5);
  sim.setup({ k: "place", x: 0, y: 2, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: perH(12) });
  line(sim, 1, 6, 2);
  sim.setup({ k: "place", x: 3, y: 0, kind: KIND.SOURCE, dir: 1, p0: ITEM.SAND, p1: perH(12) });
  sim.setup({ k: "place", x: 3, y: 1, kind: B, dir: 1 });
  sim.setup({ k: "place", x: 7, y: 2, kind: KIND.SINK, dir: 0 });
  const m = measureNow(sim, 20 * TPS, 60 * TPS);
  assert.ok(Math.abs(m.sinks[0].perMin - 24) <= 1, String(m.sinks[0].perMin));
  const e = sim.entAt(7, 2);
  assert.ok(sim.got[e * ITEM_COUNT + ITEM.SAND] > 0 && sim.got[e * ITEM_COUNT + ITEM.CRATE] > 0);
});

/** dây chuyền BCNN: cát 30/phút → chia 2 → 2 lò ép (4 s) → gộp → chia 3 (hoặc nhánh tuỳ số máy lắp) → máy lắp (6 s) → gộp → bến */
function rhythmSim(assemblers: 2 | 3) {
  const sim = new FactorySim(16, 11);
  const P = (x: number, y: number, kind: number, dir: Dir, p0 = 0, p1 = 0) => sim.setup({ k: "place", x, y, kind: kind as never, dir, p0, p1 });
  P(1, 5, KIND.SOURCE, 0, ITEM.SAND, perH(30));
  P(2, 5, B, 0);
  P(3, 5, KIND.SPLIT, 0);
  P(3, 4, B, 3);
  P(3, 3, B, 0);
  P(4, 3, KIND.MACHINE, 0, RECIPE.PRESS);
  P(3, 6, B, 1);
  P(3, 7, B, 0);
  P(4, 7, KIND.MACHINE, 0, RECIPE.PRESS);
  P(5, 3, B, 1);
  P(5, 4, B, 1);
  P(5, 7, B, 3);
  P(5, 6, B, 3);
  P(5, 5, B, 0);
  P(6, 5, B, 0);
  P(7, 5, B, 0);
  P(8, 5, KIND.SPLIT, 0);
  // trái
  P(8, 4, B, 3);
  P(8, 3, B, 0);
  P(9, 3, KIND.MACHINE, 0, RECIPE.ASSEMBLE);
  P(10, 3, B, 0);
  P(11, 3, B, 1);
  P(11, 4, B, 1);
  // phải
  P(8, 6, B, 1);
  P(8, 7, B, 0);
  P(9, 7, KIND.MACHINE, 0, RECIPE.ASSEMBLE);
  P(10, 7, B, 0);
  P(11, 7, B, 3);
  P(11, 6, B, 3);
  if (assemblers === 3) {
    P(9, 5, B, 0);
    P(10, 5, KIND.MACHINE, 0, RECIPE.ASSEMBLE);
  }
  P(11, 5, B, 0);
  P(12, 5, B, 0);
  P(13, 5, B, 0);
  P(14, 5, KIND.SINK, 0, ITEM.FILTER);
  return sim;
}

test("hai nhịp máy (BCNN 12 s): 2 lò ép : 3 máy lắp = 30 bộ lọc/phút, mọi máy bận ≥ 95%", () => {
  const sim = rhythmSim(3);
  const m = measureNow(sim, 40 * TPS, 120 * TPS);
  assert.ok(Math.abs(m.sinks[0].perMin - 30) <= 1, String(m.sinks[0].perMin));
  assert.equal(m.machines.length, 5);
  for (const x of m.machines) assert.ok(x.util >= 0.95, `máy ${x.e} (${x.recipe}): ${x.util}`);
  assert.ok(conserved(sim));
});

test("hai nhịp máy: chỉ 2 máy lắp → 20/phút, máy lắp là nút thắt (bận 100%), lò ép phải chờ khi băng lõi đã dồn đầy", () => {
  const sim = rhythmSim(2);
  // dư 10 lõi/phút dồn lên băng (~40 chỗ) → vài phút sau lò ép mới bị chặn
  const m = measureNow(sim, 360 * TPS, 120 * TPS);
  assert.ok(Math.abs(m.sinks[0].perMin - 20) <= 1, String(m.sinks[0].perMin));
  const asm = m.machines.filter((x) => x.recipe === RECIPE.ASSEMBLE);
  const press = m.machines.filter((x) => x.recipe === RECIPE.PRESS);
  for (const a of asm) assert.ok(a.util >= 0.97, String(a.util));
  for (const p of press) assert.ok(p.util < 0.75, String(p.util));
});

test("nguồn 9/phút (chu kỳ 133⅓ tick) không trôi: 540 món trong 1 giờ mô phỏng", () => {
  let t = 0;
  for (let n = 0; n < 540; n++) t += sourceGap(540, n);
  assert.equal(t, TPS * 3600);
  assert.deepEqual([0, 1, 2].map((n) => sourceGap(540, n)), [133, 133, 134]);
});

test("cua: vị trí món liên tục, nằm trong ô; món dồn cách nhau ≥ 1/4 ô", () => {
  const sim = new FactorySim(6, 6);
  sim.setup({ k: "place", x: 0, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: TPS * 3600 });
  sim.setup({ k: "place", x: 1, y: 1, kind: B, dir: 0 });
  sim.setup({ k: "place", x: 2, y: 1, kind: B, dir: 1 });
  sim.setup({ k: "place", x: 2, y: 2, kind: B, dir: 1 });
  sim.setup({ k: "place", x: 2, y: 3, kind: B, dir: 2 });
  sim.setup({ k: "place", x: 1, y: 3, kind: B, dir: 2 });
  const buf = new Float32Array(5 * 200);
  for (let i = 0; i < 400; i++) {
    sim.step();
    const n = sim.writeItems(buf);
    for (let k = 0; k < n; k++) {
      const [x, y, px, py] = [buf[k * 5], buf[k * 5 + 1], buf[k * 5 + 2], buf[k * 5 + 3]];
      assert.ok(x >= 0.9 && x <= 3.1 && y >= 0.9 && y <= 4.1, `ngoài tuyến ${x},${y}`);
      // một tick đi ≤ 6/120 ô (+ sai số cung)
      assert.ok(Math.hypot(x - px, y - py) <= 0.06, `nhảy ${Math.hypot(x - px, y - py)}`);
    }
  }
  // tuyến kết thúc ở (1, 3) không có đích → dồn đầy 5 ô × 4 (+1)
  assert.ok(sim.itemsOnBelts() >= 20);
});

test("dựng lại cấu trúc giữ món: xoay một ô giữa tuyến, món trên các ô khác còn nguyên; gỡ ô có món → tính là mất", () => {
  const sim = new FactorySim(12, 3);
  line(sim, 0, 9, 1);
  for (let x = 0; x < 10; x++) sim.seed(x, 1, ITEM.CRATE, 60);
  assert.equal(sim.itemsOnBelts(), 10);
  const h0 = sim.itemsOnBelts();
  sim.enqueue({ k: "rotate", x: 5, y: 1, dir: 3 });
  sim.step();
  assert.equal(sim.itemsOnBelts(), h0);
  sim.enqueue({ k: "remove", x: 5, y: 1 });
  sim.step();
  assert.equal(sim.itemsOnBelts(), h0 - 1);
  assert.equal(sim.lost, 1);
});

test("lệnh sai: ngoài lưới / nước / chiếm chỗ / khoá / vượt giới hạn", () => {
  const sim = new FactorySim(5, 5);
  sim.land[sim.idx(2, 2)] = 0;
  sim.limits = { split: 1 };
  sim.setup({ k: "place", x: 0, y: 0, kind: KIND.SINK, dir: 0, locked: true });
  const run = (c: Command) => {
    sim.enqueue(c);
    sim.step();
    return sim.lastResults[0];
  };
  assert.equal(run({ k: "place", x: 9, y: 0, kind: B, dir: 0 }).err, "bounds");
  assert.equal(run({ k: "place", x: 2, y: 2, kind: B, dir: 0 }).err, "water");
  assert.equal(run({ k: "place", x: 0, y: 0, kind: B, dir: 0 }).err, "occupied");
  assert.equal(run({ k: "remove", x: 0, y: 0 }).err, "locked");
  assert.equal(run({ k: "place", x: 1, y: 1, kind: KIND.SPLIT, dir: 0 }).ok, true);
  assert.equal(run({ k: "place", x: 3, y: 1, kind: KIND.SPLIT, dir: 0 }).err, "limit");
  // băng đè băng = đổi hướng
  run({ k: "place", x: 1, y: 3, kind: B, dir: 0 });
  assert.equal(run({ k: "place", x: 1, y: 3, kind: B, dir: 1 }).ok, true);
  assert.equal(sim.dir[sim.entAt(1, 3)], 1);
});

// ───────────── tất định ─────────────

/** bố cục ngẫu nhiên có hạt giống + lệnh ngẫu nhiên theo thời gian */
function fuzz(seed: number) {
  let s = seed >>> 0;
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296);
  const W = 14;
  const H = 10;
  const cmds: { tick: number; cmd: Command }[] = [];
  const kinds = [B, B, B, B, B, KIND.SPLIT, KIND.MACHINE, KIND.CHEST, KIND.SINK];
  for (let t = 1; t < 1500; t += 1 + Math.floor(rnd() * 25)) {
    const x = Math.floor(rnd() * W);
    const y = Math.floor(rnd() * H);
    const r = rnd();
    const cmd: Command =
      r < 0.75
        ? { k: "place", x, y, kind: kinds[Math.floor(rnd() * kinds.length)] as never, dir: Math.floor(rnd() * 4) as Dir, p0: rnd() < 0.5 ? RECIPE.PRESS : RECIPE.ASSEMBLE }
        : r < 0.88
          ? { k: "rotate", x, y }
          : { k: "remove", x, y };
    cmds.push({ tick: t, cmd });
  }
  const init = (opts: { noSleep?: boolean } = {}) => {
    const sim = new FactorySim(W, H, opts);
    sim.setup({ k: "place", x: 0, y: 2, kind: KIND.SOURCE, dir: 0, p0: ITEM.SAND, p1: perH(40), locked: true });
    sim.setup({ k: "place", x: 0, y: 7, kind: KIND.SOURCE, dir: 0, p0: ITEM.CORE, p1: perH(25), locked: true });
    sim.setup({ k: "place", x: 13, y: 5, kind: KIND.SINK, dir: 0, locked: true });
    // xương sống băng để có dòng chảy thật
    for (let x = 1; x < 13; x++) sim.setup({ k: "place", x, y: 5, kind: B, dir: 0 });
    for (let y = 2; y < 5; y++) sim.setup({ k: "place", x: 1, y, kind: B, dir: 1 });
    for (let y = 7; y > 5; y--) sim.setup({ k: "place", x: 1, y, kind: B, dir: 3 });
    sim.setup({ k: "place", x: 6, y: 5, kind: KIND.MACHINE, dir: 0, p0: RECIPE.PRESS });
    sim.setup({ k: "place", x: 9, y: 5, kind: KIND.SPLIT, dir: 0 });
    return sim;
  };
  return { cmds, init };
}
function runFuzz(sim: FactorySim, cmds: { tick: number; cmd: Command }[], until: number, check?: (sim: FactorySim) => void) {
  let i = 0;
  while (i < cmds.length && cmds[i].tick <= sim.tick) i++;
  while (sim.tick < until) {
    while (i < cmds.length && cmds[i].tick === sim.tick + 1) sim.enqueue(cmds[i++].cmd);
    sim.step();
    check?.(sim);
  }
}

test("ngủ / đánh thức không đổi luật: chế độ ngủ và chế độ xử lý-mọi-thứ cho cùng băm ở mọi tick (5 hạt giống)", () => {
  for (const seed of [1, 7, 42, 2026, 99991]) {
    const { cmds, init } = fuzz(seed);
    const a = init();
    const b = init({ noSleep: true });
    let i = 0;
    while (a.tick < 2400) {
      while (i < cmds.length && cmds[i].tick === a.tick + 1) {
        a.enqueue(cmds[i].cmd);
        b.enqueue(cmds[i].cmd);
        i++;
      }
      a.step();
      b.step();
      if (a.tick % 20 === 0) assert.equal(a.hash(), b.hash(), `hạt ${seed} lệch ở tick ${a.tick}`);
    }
    assert.equal(a.hash(), b.hash());
    assert.ok(a.itemsOnBelts() > 0, "có hàng chạy thật");
  }
});

test("phát lại: cùng trạng thái đầu + nhật ký lệnh → cùng băm; ảnh chụp giữa chừng tiếp tục y hệt", () => {
  for (const seed of [3, 11, 777]) {
    const { cmds, init } = fuzz(seed);
    const a = init();
    runFuzz(a, cmds, 1000);
    const snap = JSON.parse(JSON.stringify(a.snapshot()));
    runFuzz(a, cmds, 2400);
    // phát lại từ nhật ký lệnh đã ghi
    const r = init();
    let i = 0;
    while (r.tick < 2400) {
      while (i < a.log.length && a.log[i].tick === r.tick + 1) r.enqueue(a.log[i++].cmd);
      r.step();
    }
    assert.equal(r.hash(), a.hash(), `phát lại hạt ${seed}`);
    // khôi phục ảnh chụp ở tick 1000 rồi chạy tiếp cùng lệnh
    const c = FactorySim.fromSnapshot(snap);
    assert.equal(c.tick, 1000);
    runFuzz(c, cmds.filter((x) => x.tick > 1000), 2400);
    assert.equal(c.hash(), a.hash(), `ảnh chụp hạt ${seed}`);
  }
});

test("bảo toàn món trong bố cục ngẫu nhiên (nhả − tiêu + sinh = trên băng + bên trong + giao + mất)", () => {
  const { cmds, init } = fuzz(5);
  const sim = init();
  runFuzz(sim, cmds, 2000, (s) => {
    if (s.tick % 100 === 0) assert.ok(conserved(s), `tick ${s.tick}`);
  });
});

// ───────────── thử tải ─────────────

test("thử tải: ~5 000 ô băng, 500 máy, ≥ 3 000 món — tick trung bình trong ngân sách", () => {
  const { cmds } = stressCommands();
  const belts = cmds.filter((c) => c.k === "place" && c.kind === B).length;
  const machines = cmds.filter((c) => c.k === "place" && c.kind === KIND.MACHINE).length;
  assert.ok(belts >= 4800, String(belts));
  assert.equal(machines, 500);
  const t0 = performance.now();
  const sim = makeStressSim();
  const build = performance.now() - t0;
  sim.run(40 * TPS); // làm đầy
  assert.ok(sim.itemsOnBelts() >= 3000, String(sim.itemsOnBelts()));
  const N = 200;
  const t1 = performance.now();
  sim.run(N);
  const per = (performance.now() - t1) / N;
  // ngân sách tick 50 ms ở 20 tick/s; mục tiêu lõi ≤ 5 ms trên máy yếu (test để biên an toàn 12 ms)
  assert.ok(per < 12, `tick ${per.toFixed(2)} ms`);
  assert.ok(build < 2000, `dựng ${build.toFixed(0)} ms`);
  const live = sim.itemsOnBelts();
  console.log(`  thử tải: ${belts} băng, ${machines} máy, ${sim.segN} đoạn, ${live} món trên băng, tick ${per.toFixed(3)} ms, dựng ${build.toFixed(0)} ms, việc/tick ${sim.workE}+${sim.workS}`);
});
