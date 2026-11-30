/**
 * A1 · mỹ thuật Endfield (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 2 — A1 mỹ thuật Endfield"): decal sàn (lối đi, mã khoang),
 * lan can mép bậc, đá chắn sóng GLB, LUT 3D theo đảo, mờ bóng theo điểm ảnh. Chỉ phần thuần (không WebGL).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { LEVELS2, buildSim } from "../../lib/world/factory/levels2";
import { LEVELS } from "../../lib/world/factory/levels";
import { GLYPH, LANE_STEP, STEP, bayCodes, cellKit, planDress, type DressSrc } from "../../components/world/factory/dressPlan";
import { ISLANDS, islandOf, shadowFade } from "../../components/world/factory/factoryLook";
import { LUT_HI, LUT_LO, LUT_N, gradeParam, islandGrade, lutData } from "../../components/world/factory/factoryLut";
import { shaftPlan } from "../../components/world/factory/FactoryShafts";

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
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

test("lối đi vành sân: mũi tên chỉ ở ô vành (đúng một cạnh biên), cách đều, theo chiều kim đồng hồ, không trên công trình dựng sẵn", () => {
  let total = 0;
  for (const id of ALL) {
    const s = srcOf(id);
    const p = planDress(s);
    const TW = s.W + 2;
    const at = (x: number, y: number) => ((y + 1) * TW + x + 1) * 4;
    const occ = new Set(s.ents.map((e) => e.y * s.W + e.x));
    for (let y = 0; y < s.H; y++)
      for (let x = 0; x < s.W; x++) {
        const a = p.paint[at(x, y) + 3];
        if (!(a & 16)) continue;
        total++;
        const r = p.paint[at(x, y)] & 15;
        assert.ok([1, 2, 4, 8].includes(r), `${id} (${x},${y}) không phải ô vành thẳng`);
        assert.ok(p.paint[at(x, y) + 1] & 32, "ô vành có bit lối đi");
        assert.ok(s.land[y * s.W + x] && !occ.has(y * s.W + x));
        const d = Math.log2(r);
        assert.equal((a >> 5) & 3, (d + 1) & 3, "chiều kim đồng hồ");
        assert.equal((d === 1 || d === 3 ? x : y) % LANE_STEP, 2);
      }
    // bản đồ nhỏ (màn 1) giữ sàn gọn
    if (s.W * s.H < 120) for (let i = 3; i < p.paint.length; i += 4) assert.equal(p.paint[i] & 16, 0, id);
  }
  assert.ok(total > 20, `tổng mũi tên ${total}`);
});

test("mã khoang: chữ stencil A1…A4 ở hàng đầu ô nền, trên ô xây được trống; không trùng biển mã", () => {
  assert.deepEqual(
    bayCodes([
      { x0: 10, y0: 1, x1: 14, y1: 4 },
      { x0: 2, y0: 2, x1: 6, y1: 5 },
      { x0: 3, y0: 9, x1: 8, y1: 12 },
    ]),
    ["A2", "A1", "A3"],
  );
  assert.equal(GLYPH("A"), 10);
  assert.equal(GLYPH("7"), 7);
  let glyphs = 0;
  for (const id of ["seaways", "brownout", "priority", "shoulder", "slots"]) {
    const s = srcOf(id);
    const p = planDress(s);
    const TW = s.W + 2;
    const at = (x: number, y: number) => ((y + 1) * TW + x + 1) * 4;
    const occ = new Set(s.ents.map((e) => e.y * s.W + e.x));
    for (const q of p.pads) {
      if (q.x1 - q.x0 < 3) continue;
      const b0 = p.paint[at(q.x0 + 1, q.y0) + 2];
      const b1 = p.paint[at(q.x0 + 2, q.y0) + 2];
      assert.ok(b0 & 128 && b1 & 128, `${id}: khoang có mã`);
      assert.equal(b0 & 15, GLYPH("A"));
      assert.equal(b1 & 64, 64, "ký tự thứ hai");
      assert.equal(b0 & 16, 0, "không lẫn bit biển mã");
      glyphs += 2;
    }
    for (let y = 0; y < s.H; y++)
      for (let x = 0; x < s.W; x++) if (p.paint[at(x, y) + 2] & 128) assert.ok(s.land[y * s.W + x] && !occ.has(y * s.W + x));
  }
  assert.ok(glyphs >= 4);
});

test("lan can: chỉ ở mép tụt ≥ 1 bậc của ô đất (không ở dốc), hướng ra ô thấp; bản đồ phẳng không có", () => {
  let n = 0;
  for (const id of ALL) {
    const s = srcOf(id);
    const p = planDress(s);
    const k = cellKit(s);
    if (!k.terrain) assert.equal(p.rails.length, 0, id);
    for (const r of p.rails) {
      n++;
      const cx = Math.floor(r.x + s.W / 2);
      const cy = Math.floor(r.z + s.H / 2);
      const c = cy * s.W + cx;
      assert.ok(s.land[c], `${id}: lan can trên ô đất`);
      const d = (((Math.round((-r.yaw * 2) / Math.PI) % 4) + 4) % 4) as number;
      const nx = cx + DX[d];
      const ny = cy + DY[d];
      const nb = ny * s.W + nx;
      assert.ok(!k.rampAt(c, d, nb), "không ở cạnh dốc");
      const lo = k.isWater(nb) ? -1 : k.top(nb)!;
      assert.ok(k.top(c)! - Math.max(lo, 0) >= STEP - 0.06, `${id}: tụt ≥ 1 bậc`);
      assert.ok(Math.abs(r.y - k.top(c)!) < 1e-6);
    }
  }
  assert.ok(n > 0, "có màn bậc thật có lan can");
});

test("đá chắn sóng GLB + thông Bậc Đá: đá nằm ngoài lưới, chìm dưới mặt nước; đảo đá dùng pineB, Bình Lưu dùng treeA", () => {
  for (const id of ["rhythm", "seaways", "brownout"]) {
    const s = srcOf(id);
    const p = planDress(s);
    const rocks = p.props.filter((q) => q.id === "rockSet");
    assert.ok(rocks.length >= 4, `${id}: ${rocks.length} cụm đá`);
    for (const r of rocks) {
      assert.ok(Math.abs(r.x) > s.W / 2 + 1.5, "ngoài lưới (Đông / Tây)");
      assert.ok(r.y < -0.5, "chìm nửa trong nước");
    }
    const trees = new Set(p.props.filter((q) => q.id === "treeA" || q.id === "pineB").map((q) => q.id));
    assert.deepEqual([...trees], [s.island === "eoBacDa" ? "pineB" : "treeA"], id);
  }
});

test("LUT 3D: khớp hàm chỉnh màu tại nút lưới, giữ xám trung tính gần xám, đơn điệu theo độ sáng", () => {
  const L = ISLANDS.binhLuu;
  const d = lutData(L, "binhLuu", 8);
  const dec = (t: number) => 2 ** (LUT_LO + t * (LUT_HI - LUT_LO));
  const enc = (v: number) => (Math.log2(Math.max(v, 2 ** LUT_LO)) - LUT_LO) / (LUT_HI - LUT_LO);
  // nút (r, g, b) = (5, 3, 6) / 7
  const o = ((6 * 8 + 3) * 8 + 5) * 4;
  const want = islandGrade([dec(5 / 7), dec(3 / 7), dec(6 / 7)], L, "binhLuu");
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(d[o + i] - enc(want[i])) < 1e-6);
  // xám: dải chọn màu gần như không nhuộm (màu sau tách tông chỉ hơi lệch xám → tác dụng giảm theo độ bão hoà, < 2 %)
  for (const v of [0.02, 0.18, 0.6]) {
    const a = gradeParam([v, v, v], L.grade);
    const b = islandGrade([v, v, v], L, "binhLuu");
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[i] - b[i]) < 0.02 * a[i], `${v}: ${a} → ${b}`);
  }
  let last = -1;
  for (let i = 0; i < 40; i++) {
    const v = 0.005 * 1.2 ** i;
    const c = islandGrade([v, v * 0.9, v * 0.7], ISLANDS.eoBacDa, "eoBacDa");
    const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    assert.ok(y > last, "đơn điệu");
    last = y;
  }
  assert.equal(LUT_N, 32);
});

test("mờ bóng theo điểm ảnh: vá chunk ánh sáng bọc getShadow của đèn hướng", () => {
  const sh = {
    fragmentShader: "#include <shadowmap_pars_fragment>\nvoid main(){\n#include <lights_fragment_begin>\n}",
    vertexShader: "",
    uniforms: {},
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  shadowFade(sh);
  assert.ok(sh.fragmentShader.includes("float flShFade("));
  assert.ok(/flShFade\( getShadow\( directionalShadowMap\[ i \]/.test(sh.fragmentShader), "bọc getShadow");
  assert.ok(!sh.fragmentShader.includes("#include <lights_fragment_begin>"));
});

test("tia nắng: tất định, phần lớn chân tia ngoài sân", () => {
  const a = shaftPlan(26, 17);
  assert.deepEqual(a, shaftPlan(26, 17));
  const outside = a.filter((p) => Math.abs(p.x) > 13 || Math.abs(p.z) > 8.5).length;
  assert.ok(outside >= a.length - 3);
});
