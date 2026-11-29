/**
 * Giai đoạn 1 — cảnh quan (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 1 — cảnh quan"): kế hoạch trang trí CHỈ đọc địa hình
 * của lõi; không gì chiếm ô xây được (cột chỉ trên đá, đạo cụ ngoài lưới / trên đá), kè đúng cạnh tụt bậc, sơn sàn đúng bit, tất định.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { KIND } from "../../lib/world/factory/defs";
import { LEVELS2 } from "../../lib/world/factory/levels2";
import { buildSim } from "../../lib/world/factory/levels2";
import { LEVELS } from "../../lib/world/factory/levels";
import { PROP_R, cellKit, dressBase, planDress, type DressSrc } from "../../components/world/factory/dressPlan";
import { islandOf } from "../../components/world/factory/factoryLook";

function srcOf(id: string): DressSrc {
  const spec = LEVELS2.find((l) => l.id === id) ?? LEVELS.find((l) => l.id === id)!;
  const sim = buildSim(spec);
  const r2 = (spec.ruleset ?? 1) === 2;
  return {
    W: spec.W,
    H: spec.H,
    land: sim.land,
    height: r2 ? sim.height : null,
    tflags: r2 ? sim.tflags : null,
    ramp: r2 ? sim.ramp : null,
    ents: spec.pre.filter((p) => p.locked).map((p) => ({ x: p.x, y: p.y, kind: p.kind, dir: p.dir, p1: p.p1 })),
    island: islandOf(spec),
    level: id,
  };
}
const ALL = ["first", "split", "rhythm", ...LEVELS2.map((l) => l.id)];

test("bậc nền = bậc thấp nhất của đất → mọi mặt đất ≥ 0 (không chìm dưới mặt biển)", () => {
  for (const id of ALL) {
    const s = srcOf(id);
    const k = cellKit(s);
    for (let c = 0; c < s.W * s.H; c++) if (s.land[c]) assert.ok(k.top(c)! >= 0, `${id} ô ${c}`);
    if (id === "shoulder" || id === "wires") assert.equal(dressBase(s), 0);
  }
});

test("đạo cụ quanh đảo nằm NGOÀI lưới (cả bán kính chiếm chỗ); đạo cụ trên khối chắn chỉ ở ô đá", () => {
  for (const id of ALL) {
    const s = srcOf(id);
    const p = planDress(s);
    assert.ok(p.props.length >= 8, `${id}: ${p.props.length} đạo cụ`);
    for (const q of p.props) {
      const r = (PROP_R[q.id] ?? 0.5) * q.s;
      const dx = Math.max(Math.abs(q.x) - s.W / 2, 0);
      const dz = Math.max(Math.abs(q.z) - s.H / 2, 0);
      assert.ok(Math.hypot(dx, dz) >= r, `${id}: ${q.id} chạm lưới`);
    }
    const k = cellKit(s);
    for (const q of p.blockProps) {
      const x = Math.floor(q.x + s.W / 2);
      const y = Math.floor(q.z + s.H / 2);
      assert.ok(k.isRock(y * s.W + x), `${id}: ${q.id} không ở ô đá`);
    }
  }
});

test("cột basalt chỉ ở Eo Bậc Đá và nằm trọn trong ô đá", () => {
  for (const id of ALL) {
    const s = srcOf(id);
    const p = planDress(s);
    const k = cellKit(s);
    if (s.island !== "eoBacDa") assert.equal(p.columns.length, 0);
    for (const c of p.columns.filter((q) => q.shore)) {
      const dx = Math.max(Math.abs(c.x) - s.W / 2, 0);
      const dz = Math.max(Math.abs(c.z) - s.H / 2, 0);
      assert.ok(Math.hypot(dx, dz) >= c.r, `${id}: cột bờ chạm lưới`);
    }
    for (const c of p.columns.filter((q) => !q.shore))
      for (let a = 0; a < 6; a++) {
        // đỉnh lục giác (hình thật của cột)
        const t = Math.PI / 6 + (a * Math.PI) / 3;
        const gx = c.x + s.W / 2 + Math.cos(t) * c.r;
        const gy = c.z + s.H / 2 + Math.sin(t) * c.r;
        assert.ok(k.isRock(Math.floor(gy) * s.W + Math.floor(gx)), `${id}: cột chìa ra ô không phải đá`);
      }
  }
  assert.ok(planDress(srcOf("shoulder")).columns.length > 60);
});

test("kè: đúng ở cạnh tụt bậc / giáp nước của ô đất, không ở cạnh dốc, không ở bản đồ phẳng", () => {
  assert.equal(planDress(srcOf("rhythm")).walls.length, 0);
  const s = srcOf("shoulder");
  const k = cellKit(s);
  const p = planDress(s);
  assert.ok(p.walls.length > 0);
  const DX = [1, 0, -1, 0];
  const DY = [0, 1, 0, -1];
  for (const w of p.walls) {
    const c = w.cy * s.W + w.cx;
    assert.ok(s.land[c], "kè trên ô đất");
    for (const d of w.kind === 1 ? [w.d, (w.d + 1) & 3] : [w.d]) {
      const nx = w.cx + DX[d];
      const ny = w.cy + DY[d];
      if (!k.inside(nx, ny)) continue;
      const n = ny * s.W + nx;
      assert.ok(!k.rampAt(c, d, n), "không có kè ở cạnh dốc");
      assert.ok(k.isWater(n) || k.top(n)! < k.top(c)! - 0.1, "ô kề thấp hơn / nước");
    }
    assert.ok(w.y1 > w.y0);
  }
  // dốc của màn 8 có gờ
  assert.ok(p.ramps.length > 0 && p.ramps.every((r) => r.yHi > r.yLo));
});

test("sơn sàn: vạch biên ở ô sát nước / đá / mép lưới; biển mã cạnh nguồn và bến, trên ô trống xây được", () => {
  for (const id of ALL) {
    const s = srcOf(id);
    const p = planDress(s);
    const TW = s.W + 2;
    assert.equal(p.paint.length, TW * (s.H + 2) * 4);
    const at = (x: number, y: number) => ((y + 1) * TW + x + 1) * 4;
    // ô góc (0,0) xây được → có vạch biên cạnh Tây + Bắc
    if (s.land[0]) assert.equal(p.paint[at(0, 0)] & 12, 12, id);
    let plates = 0;
    const occ = new Set(s.ents.map((e) => e.y * s.W + e.x));
    for (let y = 0; y < s.H; y++)
      for (let x = 0; x < s.W; x++)
        if (p.paint[at(x, y) + 2] & 16) {
          plates++;
          assert.ok(s.land[y * s.W + x] && !occ.has(y * s.W + x), `${id}: biển mã trên ô không xây được`);
        }
    // màn có ô trống cạnh nguồn / bến → có biển mã (màn 5: nguồn nằm trong khu khoá kín, không có chỗ)
    if (["first", "rhythm", "shoulder", "seaways", "brownout"].includes(id)) assert.ok(plates >= 1 && s.ents.some((e) => e.kind === KIND.SOURCE), `${id}: ${plates} biển mã`);
    // ô nền gợi ý: nằm trên ô xây được, không đè công trình dựng sẵn
    for (const q of p.pads)
      for (let y = q.y0; y <= q.y1; y++) for (let x = q.x0; x <= q.x1; x++) assert.ok(s.land[y * s.W + x] && !occ.has(y * s.W + x), `${id}: ô nền`);
  }
});

test("kế hoạch tất định (cùng màn → cùng kết quả)", () => {
  for (const id of ["slots", "seaways"]) {
    const a = planDress(srcOf(id));
    const b = planDress(srcOf(id));
    assert.deepEqual(a.props, b.props);
    assert.deepEqual([...a.paint], [...b.paint]);
    assert.equal(a.columns.length, b.columns.length);
  }
});
