/**
 * Bộ giải đối chiếu (lib/world/factory/solver.ts): luồng cực đại chi phí nhỏ nhất + lát cắt cực tiểu, đơn hình + giá bóng — kiểm bằng
 * các bài mẫu có đáp án biết trước (RESEARCH_CODEX §4 bài 12–14) và bất biến (luồng = sức chứa lát cắt; đối ngẫu mạnh bᵀy = cᵀx).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { minCostFlow, pctOf, simplex } from "@/lib/world/factory/solver";

test("max-flow / min-cut: hai cổng ra tải 3 và 2 → luồng 5, lát cắt 5 (bài 13)", () => {
  // s → a (4), s → b (4), a → t (3), b → t (2), a → b (1)
  const edges = [
    { from: 0, to: 1, cap: 4 },
    { from: 0, to: 2, cap: 4 },
    { from: 1, to: 3, cap: 3 },
    { from: 2, to: 3, cap: 2 },
    { from: 1, to: 2, cap: 1 },
  ];
  const r = minCostFlow(4, edges, 0, 3);
  assert.equal(r.flow, 5);
  assert.equal(r.cutCap, 5);
  assert.deepEqual(r.cut.sort(), [2, 3]);
  // bảo toàn tại đỉnh trung gian
  for (const v of [1, 2]) {
    const inn = edges.reduce((a, e, i) => a + (e.to === v ? r.edgeFlow[i] : 0), 0);
    const out = edges.reduce((a, e, i) => a + (e.from === v ? r.edgeFlow[i] : 0), 0);
    assert.equal(inn, out);
  }
});

test("min-cost flow: bài vận tải hai xưởng ba bến (bài 14) — chi phí nhỏ nhất, đường rẻ nhất của một bến bị chiếm", () => {
  // s=0, xưởng X=1 (cấp 5), Y=2 (cấp 5); bến A=3 (cần 4), B=4 (cần 3), C=5 (cần 3); t=6
  const cost: [number, number, number][] = [
    [1, 3, 1],
    [1, 4, 3],
    [1, 5, 5],
    [2, 3, 2],
    [2, 4, 1],
    [2, 5, 4],
  ];
  const edges = [
    { from: 0, to: 1, cap: 5 },
    { from: 0, to: 2, cap: 5 },
    ...cost.map(([a, b, c]) => ({ from: a, to: b, cap: 99, cost: c })),
    { from: 3, to: 6, cap: 4 },
    { from: 4, to: 6, cap: 3 },
    { from: 5, to: 6, cap: 3 },
  ];
  const r = minCostFlow(7, edges, 0, 6);
  assert.equal(r.flow, 10);
  // tối ưu (kiểm bằng vét cạn nhỏ bên dưới)
  let best = Infinity;
  for (let xa = 0; xa <= 4; xa++)
    for (let xb = 0; xb <= 3; xb++)
      for (let xc = 0; xc <= 3; xc++) {
        if (xa + xb + xc > 5) continue;
        const ya = 4 - xa;
        const yb = 3 - xb;
        const yc = 3 - xc;
        if (ya + yb + yc > 5) continue;
        best = Math.min(best, xa * 1 + xb * 3 + xc * 5 + ya * 2 + yb * 1 + yc * 4);
      }
  assert.equal(r.cost, best);
});

test("đơn hình: max 3x + 2y, 2x + y ≤ 12, x + 2y ≤ 12 → (4, 4) = 20, giá bóng (4/3, 1/3) (bài 12)", () => {
  const r = simplex([3, 2], [[2, 1], [1, 2]], [12, 12]);
  assert.equal(r.status, "optimal");
  assert.ok(Math.abs(r.x[0] - 4) < 1e-9 && Math.abs(r.x[1] - 4) < 1e-9);
  assert.ok(Math.abs(r.value - 20) < 1e-9);
  assert.ok(Math.abs(r.dual[0] - 4 / 3) < 1e-9 && Math.abs(r.dual[1] - 1 / 3) < 1e-9);
  // đối ngẫu mạnh
  assert.ok(Math.abs(12 * r.dual[0] + 12 * r.dual[1] - r.value) < 1e-9);
  // giá bóng đúng nghĩa: tăng b₁ một chút → tối ưu tăng đúng y₁ (trong miền giữ cơ sở)
  const r2 = simplex([3, 2], [[2, 1], [1, 2]], [13, 12]);
  assert.ok(Math.abs(r2.value - r.value - r.dual[0]) < 1e-9);
});

test("đơn hình: suy biến / không bị chặn / màn 21 (4M + F, lõi 12, vỏ 4) → (4, 4), giá bóng (1, 2)", () => {
  assert.equal(simplex([1, 1], [[1, -1]], [1]).status, "unbounded");
  const deg = simplex([1, 1], [[1, 0], [0, 1], [1, 1]], [1, 1, 2]);
  assert.ok(Math.abs(deg.value - 2) < 1e-9);
  const l21 = simplex([4, 1], [[2, 1], [1, 0]], [12, 4]);
  assert.deepEqual(l21.x.map((v) => Math.round(v * 1e6) / 1e6), [4, 4]);
  assert.deepEqual(l21.dual.map((v) => Math.round(v * 1e6) / 1e6), [1, 2]);
  assert.equal(pctOf(18, 20), 90);
  assert.equal(pctOf(5, 0), 0);
});
