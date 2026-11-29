import { test } from "node:test";
import assert from "node:assert/strict";
import { criticalPoints, f, fp } from "@/lib/world/cubic";
import {
  GRID,
  LEVELS,
  LEVEL_BY_ID,
  cubicFromHandles,
  energyLine,
  handleKinds,
  placeHandle,
  railBreak,
  simulate,
  starsFor,
  traceAt,
  varTable,
  type Handles,
} from "@/lib/world/valleyLevels";

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

test("cubicFromHandles: hai tay cầm đúng là hai điểm dừng (f′ = 0) và đúng độ cao", () => {
  for (const [ax, ay, bx, by] of [
    [-3, 2, 1, -1],
    [-1, -2, 2.5, 3],
    [-4.5, 0.5, 4, -3],
    [0.5, 1, -2, -1.5],
  ]) {
    const k = cubicFromHandles({ A: { x: ax, y: ay }, B: { x: bx, y: by } })!;
    assert.ok(near(fp(k, ax), 0) && near(fp(k, bx), 0), "f′ = 0 tại tay cầm");
    assert.ok(near(f(k, ax), ay) && near(f(k, bx), by), "đi qua tay cầm");
    const cp = criticalPoints(k);
    assert.equal(cp.kind, "two");
  }
});

test("chập hai tay cầm → thềm phẳng: f′ = 0 tại đó nhưng không đổi dấu (không phải cực trị)", () => {
  const k = cubicFromHandles({ A: { x: 1, y: 2 }, B: { x: 1, y: 2 } }, -0.05)!;
  assert.ok(near(fp(k, 1), 0) && near(f(k, 1), 2));
  assert.ok(fp(k, 0.5) < 0 && fp(k, 1.5) < 0, "nghịch biến cả hai phía");
  assert.equal(criticalPoints(k).kind, "double");
  assert.equal(cubicFromHandles({ A: { x: 1, y: 2 }, B: { x: 1, y: 2 } }), null, "màn không cho chập → null");
  assert.deepEqual(handleKinds({ A: { x: 1, y: 2 }, B: { x: 1, y: 2 } }), { A: "flat", B: "flat" });
});

test("handleKinds: điểm cao hơn bên trái là cực đại, không phụ thuộc tên tay cầm", () => {
  assert.deepEqual(handleKinds({ A: { x: -2, y: 3 }, B: { x: 2, y: -1 } }), { A: "max", B: "min" });
  assert.deepEqual(handleKinds({ A: { x: 2, y: 3 }, B: { x: -2, y: -1 } }), { A: "max", B: "min" });
  assert.deepEqual(handleKinds({ A: { x: -2, y: -3 }, B: { x: 2, y: 1 } }), { A: "min", B: "max" });
});

test("placeHandle: lưới 0,5 · kẹp trong vùng · không chập khi màn cấm · không cùng độ cao", () => {
  const lv = LEVEL_BY_ID.two;
  const h = lv.start;
  const a = placeHandle(lv, h, "A", { x: -2.26, y: 1.3 });
  assert.deepEqual(a.A, { x: -2.5, y: 1.5 });
  const far = placeHandle(lv, h, "A", { x: -40, y: 40 });
  assert.deepEqual(far.A, { x: lv.box.x0, y: lv.box.y1 });
  const onB = placeHandle(lv, h, "A", { x: h.B.x + 0.1, y: 0 });
  assert.notEqual(onB.A.x, h.B.x, "không chập");
  const sameY = placeHandle(lv, h, "A", { x: -1, y: h.B.y + 0.1 });
  assert.notEqual(sameY.A.y, h.B.y, "không cùng độ cao");
  assert.equal(Math.abs(sameY.A.y - h.B.y), GRID);
  // màn cho chập: chập thì cùng độ cao
  const sh = LEVEL_BY_ID.shelf;
  const m = placeHandle(sh, sh.start, "A", { x: sh.start.B.x, y: 3 });
  assert.deepEqual(m.A, sh.start.B);
});

test("mọi màn: thế ban đầu chưa qua, lời giải mẫu qua; tay cầm khoá giữ nguyên; lời giải nằm trong vùng kéo", () => {
  assert.ok(LEVELS.length >= 8);
  for (const lv of LEVELS) {
    const r0 = simulate(lv, lv.start);
    assert.equal(r0.ok, false, `${lv.id}: thế ban đầu không được thắng sẵn`);
    const r = simulate(lv, lv.solution);
    assert.equal(r.ok, true, `${lv.id}: lời giải mẫu phải qua (${JSON.stringify(r.fail)})`);
    for (const id of lv.lock ?? []) assert.deepEqual(lv.solution[id], lv.start[id], `${lv.id}: tay cầm khoá`);
    for (const p of [lv.solution.A, lv.solution.B, lv.start.A, lv.start.B]) {
      if (lv.lock?.length && (p === lv.start.A || p === lv.solution.A) && lv.lock.includes("A")) continue;
      assert.ok(p.x >= lv.box.x0 && p.x <= lv.box.x1 && p.y >= lv.box.y0 && p.y <= lv.box.y1, `${lv.id}: trong vùng kéo`);
    }
    assert.ok(r.duration < 16, `${lv.id}: không quá lâu (${r.duration.toFixed(1)} s)`);
  }
});

test("mô phỏng tất định và không bao giờ vượt mức đà (năng lượng chỉ giảm)", () => {
  for (const lv of LEVELS) {
    const a = simulate(lv, lv.solution);
    const b = simulate(lv, lv.solution);
    assert.deepEqual(a, b, lv.id);
    const k = cubicFromHandles(lv.solution, lv.merge)!;
    const E = energyLine(lv, k);
    for (const [, x] of a.trace) assert.ok(f(k, x) <= E + 1e-3, `${lv.id}: f(${x}) vượt mức đà ${E}`);
  }
});

test("tổ chim: dừng đúng ở điểm cực tiểu (x của đáy, không phải y)", () => {
  const lv = LEVEL_BY_ID.nest;
  const r = simulate(lv, lv.solution);
  assert.ok(r.ok && r.rest !== undefined && near(r.rest, lv.solution.B.x, 1e-9));
  assert.ok(r.trapAt !== undefined && r.trapAt < r.duration);
  // đáy lệch tổ → "wrong-nest"; đáy quá xa bên phải → lao khỏi cuối đoạn
  assert.equal(simulate(lv, { ...lv.solution, B: { x: 0.5, y: -1.5 } }).fail?.kind, "wrong-nest");
  assert.equal(simulate(lv, { ...lv.solution, B: { x: 2, y: -1.5 } }).fail?.kind, "overshoot");
  assert.equal(simulate(lv, lv.start).fail?.kind, "overshoot");
});

test("ngọc xanh chỉ tính nơi f′ > 0: đi qua đúng điểm nhưng đang xuống dốc thì trượt", () => {
  const lv = LEVEL_BY_ID.up;
  const r = simulate(lv, lv.start);
  assert.equal(r.gems[0], false);
  const ok = simulate(lv, lv.solution);
  assert.equal(ok.gems[0], true);
  assert.ok(ok.events.some((e) => e.kind === "gem" && e.i === 0));
});

test("ván không leo dốc: gặp đoạn f′ > 0 là gãy; đặt cả hai điểm dừng ra ngoài đoạn thì qua", () => {
  const lv = LEVEL_BY_ID.sled;
  assert.equal(simulate(lv, lv.start).fail?.kind, "uphill");
  const k = cubicFromHandles(lv.solution)!;
  for (let x = lv.xa; x <= lv.xb; x += 0.05) assert.ok(fp(k, x) <= 0, "nghịch biến trên đoạn");
});

test("thềm phẳng (bẫy nghiệm kép): mọi cặp tay cầm tách rời trên lưới đều thua — chỉ chập mới qua", () => {
  const lv = LEVEL_BY_ID.shelf;
  let wins = 0;
  for (let ax = lv.box.x0; ax <= lv.box.x1; ax += GRID)
    for (let bx = ax + GRID; bx <= lv.box.x1; bx += GRID)
      for (let ay = lv.box.y0; ay <= lv.box.y1; ay += GRID)
        for (let by = lv.box.y0; by <= lv.box.y1; by += GRID) {
          if (ay === by) continue;
          const h: Handles = { A: { x: ax, y: ay }, B: { x: bx, y: by } };
          const k = cubicFromHandles(h)!;
          // lọc nhanh bằng giải tích (cổng cần f′(0) = 0) trước khi mô phỏng
          if (Math.abs(fp(k, lv.flatGate!)) > 1e-6) continue;
          if (simulate(lv, h).ok) wins++;
        }
  assert.equal(wins, 0);
  assert.equal(simulate(lv, lv.solution).ok, true);
});

test("mây gai: GTLN trên đoạn tính cả đầu mút (quên đầu mút là hỏng)", () => {
  const lv = LEVEL_BY_ID.thorns;
  // cực đại, cực tiểu đều trong khoảng an toàn, nhưng đầu mút phải vọt lên quá trần
  const h: Handles = { A: { x: -3, y: 0 }, B: { x: 0, y: -2 } };
  const k = cubicFromHandles(h)!;
  assert.ok(f(k, -3) < lv.ceil && f(k, 0) > lv.floor && f(k, lv.xb) > lv.ceil);
  const br = railBreak(lv, k);
  assert.deepEqual(br, { kind: "crash-ceil", x: lv.xb });
  assert.equal(simulate(lv, h).fail?.kind, "crash-ceil");
});

test("bảng biến thiên trên đoạn: mốc = đầu mút + điểm dừng bên trong, dấu f′ xen kẽ", () => {
  const k = cubicFromHandles({ A: { x: -1, y: 1 }, B: { x: 1, y: -1 } })!; // (x³ − 3x)/2
  const t = varTable(k, -3, 3);
  assert.deepEqual(t.xs, [-3, -1, 1, 3]);
  assert.deepEqual(t.signs, ["+", "-", "+"]);
  assert.deepEqual(t.zero, [false, true, true, false]);
  assert.ok(near(t.ys[1], 1) && near(t.ys[2], -1) && near(t.ys[0], -9));
  // điểm dừng ngoài đoạn không vào bảng
  assert.deepEqual(varTable(k, 0, 3).xs, [0, 1, 3]);
  // thềm phẳng: f′ = 0 tại mốc giữa nhưng hai bên cùng dấu
  const s = varTable(cubicFromHandles({ A: { x: 0, y: 0 }, B: { x: 0, y: 0 } }, -0.05)!, -2, 2);
  assert.deepEqual(s.signs, ["-", "-"]);
  assert.deepEqual(s.zero, [false, true, false]);
});

test("traceAt nội suy; starsFor: 1 lần thả = 3 sao", () => {
  const tr: [number, number, number][] = [
    [0, 0, 1],
    [1, 2, 3],
  ];
  assert.deepEqual(traceAt(tr, 0.5), { x: 1, v: 2 });
  assert.deepEqual(traceAt(tr, 5), { x: 2, v: 3 });
  assert.equal(starsFor(1), 3);
  assert.equal(starsFor(3), 2);
  assert.equal(starsFor(7), 1);
});
