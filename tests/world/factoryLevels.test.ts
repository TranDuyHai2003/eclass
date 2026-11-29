/**
 * Bến Bình Lưu — 3 thử thách giai đoạn 0 (lib/world/factory/levels.ts): trạng thái đầu KHÔNG đạt, lời giải mẫu đạt đúng số
 * (12/phút; 8 : 4 rồi 6 : 3; 30/phút với 2 : 3 máy), sao, giới hạn, đường kéo băng.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { KIND, TPS, type Dir } from "@/lib/world/factory/defs";
import type { Command } from "@/lib/world/factory/sim";
import { CHALLENGES, LEVELS, LEVEL_BY_ID, Measurer, beltPath, judge, makeSim, measureNow, starsOf, toolCmd } from "@/lib/world/factory/levels";

const belt = (x: number, y: number, dir: Dir): Command => ({ k: "place", x, y, kind: KIND.BELT, dir });
const path = (pts: [number, number, Dir][]) => pts.map(([x, y, d]) => belt(x, y, d));
function solve(id: string, cmds: Command[]) {
  const spec = LEVEL_BY_ID[id];
  const sim = makeSim(spec);
  sim.enqueue({ k: "batch", cmds });
  sim.step();
  assert.ok(sim.lastResults.every((r) => r.ok), JSON.stringify(sim.lastResults));
  return { spec, sim, m: measureNow(sim, spec.warm, spec.win) };
}

test("mọi màn hợp lệ: thực thể dựng sẵn đặt được, có dự đoán đúng một đáp án trong lựa chọn, cửa sổ đo > 0", () => {
  for (const l of LEVELS) {
    const sim = makeSim(l);
    let n = 0;
    for (let e = 0; e < sim.maxId; e++) if (sim.kind[e]) n++;
    assert.equal(n, l.pre.length, l.id);
    assert.ok(l.win > 0);
    if (l.predict) assert.equal(l.predict.options.filter((o) => o.id === l.predict!.answer).length, 1, l.id);
    if (l.quiz) assert.ok(l.quiz.options.some((o) => o.id === l.quiz!.answer));
    if (l.variant) assert.ok(l.variant.predict.options.some((o) => o.id === l.variant!.predict.answer));
  }
  assert.deepEqual(CHALLENGES.map((c) => c.id), ["first", "split", "rhythm"]);
});

test("1 · Kiện hàng đầu tiên: ban đầu 3 kiện bị giữ, bến không nhận gì; xoay ô ngược + 2 ô băng → 12/phút, ★★★", () => {
  const spec = LEVEL_BY_ID.first;
  const sim = makeSim(spec);
  assert.equal(sim.itemsOnBelts(), 3);
  const m0 = measureNow(sim, spec.warm, spec.win);
  assert.equal(m0.sinks[0].count, 0);
  assert.equal(judge(spec, m0).pass, false);
  const { m } = solve("first", [{ k: "rotate", x: 4, y: 3, dir: 0 }, belt(6, 3, 0), belt(7, 3, 0)]);
  const v = judge(spec, m, { newBelts: 2 });
  assert.ok(v.pass, JSON.stringify(m.sinks));
  assert.ok(Math.abs(m.sinks[0].perMin - 12) <= 1);
  assert.equal(starsOf(v.pass, true, v.star3), 3);
  // làm lại cả tuyến bằng băng mới: vẫn đạt nhưng không có sao 3
  assert.equal(judge(spec, m, { newBelts: 8 }).star3, false);
});

const SPLIT_SOLUTION: Command[] = [
  { k: "place", x: 4, y: 4, kind: KIND.SPLIT, dir: 0 },
  // trái → bến A
  ...path([
    [4, 3, 3],
    [4, 2, 3],
    [4, 1, 0],
    [5, 1, 0],
    [6, 1, 0],
    [7, 1, 0],
    [8, 1, 0],
    [9, 1, 0],
    [10, 1, 0],
    [11, 1, 0],
  ]),
  // trước → gộp vào tuyến bến A
  ...path([
    [5, 4, 0],
    [6, 4, 0],
    [7, 4, 3],
    [7, 3, 3],
    [7, 2, 3],
  ]),
  // phải → bến B
  ...path([
    [4, 5, 1],
    [4, 6, 1],
    [4, 7, 0],
    [5, 7, 0],
    [6, 7, 0],
    [7, 7, 0],
    [8, 7, 0],
    [9, 7, 0],
    [10, 7, 0],
    [11, 7, 0],
  ]),
];

test("2 · Hai bến, ba phần: 1 ngả mỗi bến → 6 : 6 (sai); 3 ngả → 8 : 4; biến thể nguồn 9/phút → 6 : 3 (★3)", () => {
  const spec = LEVEL_BY_ID.split;
  // chỉ dùng trái + phải: 6 và 6 → không đạt
  const two = solve(
    "split",
    SPLIT_SOLUTION.filter((c) => !(c.k === "place" && c.y === 4 && c.x >= 5) && !(c.k === "place" && c.x === 7 && c.y >= 2 && c.y <= 3)),
  );
  assert.equal(judge(spec, two.m).pass, false);
  const { sim, m } = solve("split", SPLIT_SOLUTION);
  const v = judge(spec, m);
  assert.ok(v.pass, JSON.stringify(m.sinks.map((s) => s.perMin)));
  assert.equal(v.star3, false, "sao 3 cần biến thể");
  // biến thể: đổi tốc độ nguồn, đo lại
  for (const c of spec.variant!.cmds) sim.enqueue(c);
  const m2 = measureNow(sim, spec.warm, spec.win);
  const v2 = judge(spec, m2, { variant: true });
  assert.ok(v2.pass, JSON.stringify(m2.sinks.map((s) => s.perMin)));
  assert.ok(Math.abs(m2.sinks[0].perMin - 6) <= 1 && Math.abs(m2.sinks[1].perMin - 3) <= 1);
  assert.equal(v2.star3, true);
  // chỉ 1 bộ chia
  sim.enqueue({ k: "place", x: 9, y: 4, kind: KIND.SPLIT, dir: 0 });
  sim.step();
  assert.equal(sim.lastResults[0].err, "limit");
});

/** phần người chơi xây ở màn 3 (sau đoạn lõi dựng sẵn kết thúc ở (7, 5)) */
function rhythmSolution(assemblers: 2 | 3): Command[] {
  const c: Command[] = [
    { k: "place", x: 8, y: 5, kind: KIND.SPLIT, dir: 0 },
    ...path([
      [8, 4, 3],
      [8, 3, 0],
    ]),
    toolCmd("assemble", 9, 3, 0),
    ...path([
      [10, 3, 0],
      [11, 3, 1],
      [11, 4, 1],
      [8, 6, 1],
      [8, 7, 0],
    ]),
    toolCmd("assemble", 9, 7, 0),
    ...path([
      [10, 7, 0],
      [11, 7, 3],
      [11, 6, 3],
      [11, 5, 0],
      [12, 5, 0],
      [13, 5, 0],
    ]),
  ];
  if (assemblers === 3) c.push(belt(9, 5, 0), toolCmd("assemble", 10, 5, 0));
  return c;
}

test("3 · Hai nhịp máy: 2 máy lắp → 20/phút (chưa đạt); 3 máy lắp → 30/phút, mọi máy bận ≥ 90% (★3)", () => {
  const spec = LEVEL_BY_ID.rhythm;
  const a = solve("rhythm", rhythmSolution(2));
  const va = judge(spec, a.m);
  assert.equal(va.pass, false, JSON.stringify(a.m.sinks));
  assert.ok(Math.abs(a.m.sinks[0].perMin - 20) <= 1);
  const b = solve("rhythm", rhythmSolution(3));
  const vb = judge(spec, b.m);
  assert.ok(vb.pass, JSON.stringify(b.m.sinks));
  assert.ok(Math.abs(b.m.sinks[0].perMin - 30) <= 1);
  assert.equal(vb.star3, true, JSON.stringify(b.m.machines));
  assert.equal(b.m.placed.assemble, 3);
  // thực thể dựng sẵn bị khoá
  b.sim.enqueue({ k: "remove", x: 4, y: 3 });
  b.sim.step();
  assert.equal(b.sim.lastResults[0].err, "locked");
});

test("đo giữa lúc đang chạy: Measurer báo tiến độ 0 → 1 và chỉ trả kết quả khi hết cửa sổ", () => {
  const spec = LEVEL_BY_ID.first;
  const sim = makeSim(spec);
  sim.run(50);
  const m = new Measurer(sim, 2 * TPS, 3 * TPS);
  let res = null;
  let steps = 0;
  while (!res) {
    sim.step();
    steps++;
    res = m.update(sim);
    if (!res) assert.ok(m.progress(sim) < 1);
  }
  assert.equal(steps, 5 * TPS);
  assert.equal(res.seconds, 3);
});

test("đường kéo băng: chữ L theo trục dài trước, hướng theo bước kế tiếp, ô đơn giữ hướng đang chọn", () => {
  const p = beltPath(1, 1, 4, 3, 0);
  assert.deepEqual(
    p.map((q) => [q.x, q.y, q.dir]),
    [
      [1, 1, 0],
      [2, 1, 0],
      [3, 1, 0],
      [4, 1, 1],
      [4, 2, 1],
      [4, 3, 1],
    ],
  );
  const v = beltPath(2, 5, 2, 1, 0);
  assert.ok(v.every((q) => q.dir === 3));
  assert.deepEqual(beltPath(3, 3, 3, 3, 2), [{ x: 3, y: 3, dir: 2 }]);
});

test("sao: chưa đạt = 0; đạt = 1; + dự đoán đúng; + tiêu chí sao 3", () => {
  assert.equal(starsOf(false, true, true), 0);
  assert.equal(starsOf(true, false, false), 1);
  assert.equal(starsOf(true, true, false), 2);
  assert.equal(starsOf(true, true, true), 3);
});

test("cổng Bến Bình Lưu ở Quảng trường: chỗ đứng đi tới được, khung ngoài lan can, quay vào tâm, không đè cổng / cửa khác", async () => {
  const { INTERACT, FACTORY_DOOR, STUDY_DOOR, VAULT_DOOR, TORUS_DOOR, COAST_DOOR, BAZAAR_DOOR, GATES, HUB_WALK_R, PAVILION, hubBlocked } = await import("@/lib/world/hubLayout");
  assert.ok(!hubBlocked(FACTORY_DOOR.x, FACTORY_DOOR.z));
  assert.deepEqual(INTERACT.factory, { x: FACTORY_DOOR.x, z: FACTORY_DOOR.z });
  assert.ok(Math.hypot(FACTORY_DOOR.dx, FACTORY_DOOR.dz) > HUB_WALK_R);
  const fx = Math.sin(FACTORY_DOOR.yaw);
  const fz = Math.cos(FACTORY_DOOR.yaw);
  assert.ok(fx * -FACTORY_DOOR.dx + fz * -FACTORY_DOOR.dz > 0.99 * Math.hypot(FACTORY_DOOR.dx, FACTORY_DOOR.dz));
  for (const d of [STUDY_DOOR, VAULT_DOOR, TORUS_DOOR, COAST_DOOR, BAZAAR_DOOR]) assert.ok(Math.hypot(d.x - FACTORY_DOOR.x, d.z - FACTORY_DOOR.z) > 8);
  for (const g of GATES) assert.ok(Math.hypot(g.x - FACTORY_DOOR.x, g.z - FACTORY_DOOR.z) > g.r + 4, g.id);
  assert.ok(Math.hypot(PAVILION.x - FACTORY_DOOR.x, PAVILION.z - FACTORY_DOOR.z) > PAVILION.r + 4);
});
