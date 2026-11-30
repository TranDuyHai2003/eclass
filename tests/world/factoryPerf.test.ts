/**
 * Hiệu năng lõi (RESEARCH_PHASE1_CODEX.md §5): tick trung vị / p95 của thử tải giai đoạn 0 (ngân sách ≤ 2 ms trung vị) và thử tải
 * bộ luật 2 ≥ 20 000 thực thể có tay gắp + lưới điện + hầm + bộ chia ưu tiên; thang theo kích cỡ; chi phí dựng lại cục bộ (nét 16 ô)
 * và tính lại lưới điện. In số đo để ghi vào PLAN.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { KIND, TPS } from "@/lib/world/factory/defs";
import type { FactorySim } from "@/lib/world/factory/sim";
import { makeStressSim } from "@/lib/world/factory/stress";

function ticks(sim: FactorySim, n: number) {
  const ts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = performance.now();
    sim.step();
    ts.push(performance.now() - a);
  }
  ts.sort((a, b) => a - b);
  return { med: ts[n >> 1], p95: ts[Math.floor(n * 0.95)] };
}
const count = (sim: FactorySim) => {
  let n = 0;
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e]) n++;
  return n;
};

test("thử tải giai đoạn 0 (bộ luật 1, ~5 900 băng + 500 máy): tick trung vị ≤ 2 ms", () => {
  const sim = makeStressSim();
  sim.run(40 * TPS);
  const r = ticks(sim, 400);
  console.log(`  bộ luật 1: ${count(sim)} thực thể, ${sim.itemsOnBelts()} món — tick trung vị ${r.med.toFixed(3)} ms, p95 ${r.p95.toFixed(3)} ms`);
  assert.ok(r.med <= 2, `trung vị ${r.med}`);
});

test("thử tải bộ luật 2 ≥ 20 000 thực thể (tay, điện, hầm, chia ưu tiên): tick trung vị ≤ 2 ms, p95 ≤ 8 ms; thang theo kích cỡ; dựng lại cục bộ ≤ 8 ms", () => {
  const rows: string[] = [];
  let big: FactorySim | null = null;
  for (const modules of [150, 300, 600, 1200]) {
    const t0 = performance.now();
    const sim = makeStressSim({ ruleset: 2, modules });
    sim.step();
    const build = performance.now() - t0;
    sim.run(60 * TPS);
    const r = ticks(sim, 400);
    rows.push(`${modules} mô-đun · ${count(sim)} thực thể · ${sim.itemsOnBelts()} món · dựng ${build.toFixed(0)} ms · tick ${r.med.toFixed(3)} / p95 ${r.p95.toFixed(3)} ms · việc/tick ${sim.workE + sim.workS}`);
    if (modules === 600) {
      assert.ok(count(sim) >= 20000);
      assert.ok(r.med <= 2, `trung vị ${r.med}`);
      assert.ok(r.p95 <= 8, `p95 ${r.p95}`);
      big = sim;
    }
  }
  console.log("  bộ luật 2:\n    " + rows.join("\n    "));
  const sim = big!;
  // nét 16 ô trên ô trống (hàng dưới của dãy mô-đun đầu): đặt rồi gỡ — mỗi lần là một lần dựng lại tăng dần
  const edit: number[] = [];
  const cellsN: number[] = [];
  for (const k of ["place", "remove"] as const) {
    for (let x = 1; x <= 16; x++) sim.enqueue(k === "place" ? { k, x, y: 2 + 3 * 20, kind: KIND.BELT, dir: 0 } : { k, x, y: 2 + 3 * 20 });
    sim.step();
    assert.ok(sim.lastResults.every((r) => r.ok), JSON.stringify(sim.lastResults[0]));
    edit.push(sim.topoMs);
    cellsN.push(sim.topoCells);
  }
  // cột điện đặt / gỡ nối vào lưới (tính lại toàn bộ thành phần điện + epoch) — phân vị 25 % của 11 lần (lần đầu gồm JIT).
  // Phân vị thấp thay trung vị: chạy cả bộ test song song thì máy tranh CPU làm trung vị nhảy 2 → 8 ms; một lần đo không thể
  // nhanh hơn khối việc thật nên phân vị thấp vẫn đo đúng chi phí, chỉ bớt nhiễu tải.
  const pw: number[] = [];
  for (let i = 0; i < 11; i++) {
    sim.enqueue(i % 2 ? { k: "remove", x: 9, y: 2 + 3 * 20 } : { k: "place", x: 9, y: 2 + 3 * 20, kind: KIND.POLE, dir: 0 });
    const a = performance.now();
    sim.step();
    pw.push(performance.now() - a);
  }
  const first = pw[0];
  pw.sort((x, y) => x - y);
  const powMs = pw[2];
  console.log(`  dựng lại cục bộ (nét 16 ô): ${edit.map((x) => x.toFixed(2)).join(" / ")} ms (${cellsN.join(" / ")} ô đi lại); tick có tính lại lưới điện: p25 ${powMs.toFixed(2)} ms (lần đầu ${first.toFixed(2)} ms)`);
  assert.ok(powMs <= 8, `lưới điện ${powMs}`);
  for (const m of edit) assert.ok(m <= 8, `dựng lại ${m}`);
});
