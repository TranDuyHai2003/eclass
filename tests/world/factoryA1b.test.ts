/**
 * A1b · mỹ thuật Endfield lượt 2 (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 2 — A1b mỹ thuật Endfield lượt 2"): gờ thép mép
 * sân, khung cảnh công nghiệp dọc chu vi, mốc ven bờ Blender, sàn AIC (uniform), AO rẻ trong SceneAtmos (cấu hình), bảng sáng A1b
 * (móc so sánh). Chỉ phần thuần (không WebGL).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEVELS2, buildSim } from "../../lib/world/factory/levels2";
import { LEVELS } from "../../lib/world/factory/levels";
import { PROP_R, cellKit, kerbGeo, planDress, planKerbs, planLandmarks, planPiers, type DressSrc } from "../../components/world/factory/dressPlan";
import { A1B_RIM, ISLANDS, islandOf, lookU, setA1bLook } from "../../components/world/factory/factoryLook";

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
const NEW = ["lightMast", "cableTray", "powerCabinet", "pipeRun", "antennaMast", "containerStack", "lighthouse", "waterTower", "navBuoy"];

test("gờ mép sân: đúng mọi cạnh ô đất kề nước / ngoài lưới, cao theo mặt ô, không trùng", () => {
  for (const id of ALL) {
    const s = srcOf(id);
    const k = cellKit(s);
    const ks = planKerbs(s);
    const seen = new Set<string>();
    for (const e of ks) {
      const key = `${e.cx},${e.cy},${e.d}`;
      assert.ok(!seen.has(key), `${id} trùng ${key}`);
      seen.add(key);
      const c = e.cy * s.W + e.cx;
      assert.ok(s.land[c], `${id} gờ trên ô không phải đất`);
      assert.equal(e.y, k.top(c));
      const nx = e.cx + DX[e.d];
      const ny = e.cy + DY[e.d];
      assert.ok(!k.inside(nx, ny) || k.isWater(ny * s.W + nx), `${id} gờ giữa hai ô đất`);
    }
    // đủ: đếm lại mọi cạnh mép (trừ ô cầu tàu — sàn gỗ + dầm mép riêng, chơi thử mù đợt 4)
    const piers = new Set(planPiers(s).map((p) => p.y * s.W + p.x));
    let n = 0;
    for (let y = 0; y < s.H; y++)
      for (let x = 0; x < s.W; x++)
        if (s.land[y * s.W + x] && !piers.has(y * s.W + x))
          for (let d = 0; d < 4; d++) {
            const nx = x + DX[d];
            const ny = y + DY[d];
            if (!k.inside(nx, ny) || k.isWater(ny * s.W + nx)) n++;
          }
    assert.equal(ks.length, n, id);
    // bản đồ phẳng chữ nhật: ít nhất cả chu vi
    if (!k.terrain && s.land.every((v) => v)) assert.equal(ks.length, 2 * (s.W + s.H), id);
  }
});

test("gờ mép sân: hình gộp mặt trước quay đúng pháp tuyến (không bị loại mặt sau)", () => {
  const s = srcOf("rhythm");
  const g = kerbGeo(planKerbs(s), s.W, s.H)!;
  const P = g.getAttribute("position");
  const N = g.getAttribute("normal");
  for (let t = 0; t < P.count; t += 3) {
    const a = [P.getX(t), P.getY(t), P.getZ(t)];
    const b = [P.getX(t + 1) - a[0], P.getY(t + 1) - a[1], P.getZ(t + 1) - a[2]];
    const c = [P.getX(t + 2) - a[0], P.getY(t + 2) - a[1], P.getZ(t + 2) - a[2]];
    const cr = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
    assert.ok(cr[0] * N.getX(t) + cr[1] * N.getY(t) + cr[2] * N.getZ(t) > 0, `tam giác ${t / 3} ngược chiều`);
  }
  assert.equal(kerbGeo([], 4, 4), null);
});

test("khung cảnh công nghiệp: ngoài lưới (cả bán kính), bờ Nam không có vật cao, có trên bản đồ vừa / lớn", () => {
  let count = 0;
  for (const id of ALL) {
    const s = srcOf(id);
    const p = planDress(s);
    const hw = s.W / 2;
    const hh = s.H / 2;
    for (const q of p.props) {
      if (!NEW.includes(q.id)) continue;
      count++;
      const R = (PROP_R[q.id] ?? 0.5) * q.s;
      const dx = Math.max(Math.abs(q.x) - hw, 0);
      const dz = Math.max(Math.abs(q.z) - hh, 0);
      assert.ok(Math.hypot(dx, dz) >= R - 1e-6, `${id} ${q.id} lấn lưới`);
      // bờ Nam (gần máy quay, z > hh): không vật cao
      if (q.z > hh) assert.ok(!["lightMast", "antennaMast", "containerStack", "lighthouse", "waterTower"].includes(q.id), `${id} ${q.id} che sân`);
      // vật cao chỉ ở bờ Bắc
      if (q.id === "containerStack") assert.ok(q.z < -hh, `${id} container không ở bờ Bắc`);
    }
  }
  assert.ok(count > ALL.length * 3, `tổng ${count}`);
});

test("mốc ven bờ: hải đăng góc Tây Bắc, tháp nước (Bình Lưu) / giàn ăng-ten (Bậc Đá) góc Đông Bắc, 2 phao ngoài nước", () => {
  for (const id of ["rhythm", "seaways", "shoulder"]) {
    const s = srcOf(id);
    const m = planLandmarks(s);
    const lh = m.find((q) => q.id === "lighthouse")!;
    assert.ok(lh.x < -s.W / 2 && lh.z < -s.H / 2);
    const ne = m.find((q) => q.id === (s.island === "binhLuu" ? "waterTower" : "antennaMast"))!;
    assert.ok(ne.x > s.W / 2 && ne.z < -s.H / 2, id);
    assert.equal(m.filter((q) => q.id === "navBuoy").length, 2);
    for (const q of m) assert.ok(Math.abs(q.x) > s.W / 2 + 1 || Math.abs(q.z) > s.H / 2 + 1, `${id} ${q.id} sát lưới`);
    assert.deepEqual(planDress(s).landmarks, m);
  }
});

test("bảng sáng A1b: bật / tắt khôi phục đúng giá trị, viền sáng theo bảng", () => {
  const now = JSON.stringify(ISLANDS);
  setA1bLook(false);
  assert.equal(lookU.uRimK.value, 1);
  assert.notEqual(JSON.stringify(ISLANDS), now);
  assert.equal(ISLANDS.binhLuu.key, 2.05);
  setA1bLook(true);
  assert.equal(JSON.stringify(ISLANDS), now);
  assert.equal(lookU.uRimK.value, A1B_RIM);
  // sàn AIC: màu tấm sáng hơn sàn A1 (sân "sạch") nhưng không loá — độ sáng sRGB trong [0,6; 0,85]
  for (const L of Object.values(ISLANDS)) {
    const h = L.deck.replace("#", "");
    const lum = (0.2126 * parseInt(h.slice(0, 2), 16) + 0.7152 * parseInt(h.slice(2, 4), 16) + 0.0722 * parseInt(h.slice(4, 6), 16)) / 255;
    assert.ok(lum > 0.6 && lum < 0.85, `${L.deck} ${lum}`);
  }
});
