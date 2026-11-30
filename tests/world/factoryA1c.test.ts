/**
 * A1c · mỹ thuật Endfield lượt 3 (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 2 — A1c mỹ thuật Endfield lượt 3"): sân đỗ bê tông +
 * kè khối đá thay bãi cát (hình vành + shader), khối chắn sóng, kiến trúc hậu cảnh, biến thể đạo cụ, bộ máy lượt 3 (dải LED tách lá
 * `*_led`, bát diện đèn xa chỉ theo đèn trạng thái). Chỉ phần thuần (không WebGL).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import { LEVELS2, buildSim } from "../../lib/world/factory/levels2";
import { LEVELS } from "../../lib/world/factory/levels";
import { A1C_PROPS, PROP_R, planArmor, planDress, planSkyline, type DressSrc } from "../../components/world/factory/dressPlan";
import { APRON, COPING, ISLANDS, WATERLINE, islandOf, lookU, shoreMaterial, shoreY } from "../../components/world/factory/factoryLook";
import { extractModel } from "../../components/world/factory/factoryModels";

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
const SEA_Y = -0.32;
const rectDist = (x: number, z: number, hw: number, hh: number) => Math.hypot(Math.max(Math.abs(x) - hw, 0), Math.max(Math.abs(z) - hh, 0));

test("vành sân đỗ: bê tông gần phẳng → mũ kè phẳng → kè dốc cắt mặt biển đúng đường nước, không bao giờ đi lên", () => {
  assert.ok(Math.abs(shoreY(0) - shoreY(APRON - 1e-6)) <= 0.021, "sân đỗ dốc thoát nước ≤ 2 cm");
  assert.equal(shoreY(APRON + COPING / 2), -0.07);
  assert.ok(Math.abs(shoreY(WATERLINE) - SEA_Y) < 1e-6, `y(đường nước) = ${shoreY(WATERLINE)}`);
  let prev = shoreY(0);
  for (let s = 0.02; s <= 3.6; s += 0.02) {
    const y = shoreY(s);
    assert.ok(y <= prev + 1e-9, `đi lên ở s = ${s.toFixed(2)}`);
    prev = y;
  }
  assert.ok(shoreY(3.6) < SEA_Y - 0.4, "chân kè chìm sâu");
});

test("shader vành: nhánh A1c (sân đỗ / mũ kè / kè khối đá / ướt) đọc uniform bật tắt + màu theo đảo", () => {
  const m = shoreMaterial();
  const sh = {
    fragmentShader: "#include <common>\nvoid main(){\n#include <color_fragment>\n}",
    vertexShader: "#include <common>\nvoid main(){\n#include <begin_vertex>\n}",
    uniforms: {},
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
  for (const k of ["uA1c", "uApron", "uRevet", "uPaintY"]) {
    assert.ok(sh.fragmentShader.includes(k), k);
    assert.ok(k in sh.uniforms, `uniform ${k}`);
  }
  assert.ok(/if \(uA1c > 0\.5\)/.test(sh.fragmentShader));
  assert.equal(lookU.uA1c.value, 1);
  for (const id of ["binhLuu", "eoBacDa"] as const) for (const k of ["apron", "revet", "paintY"] as const) assert.match(ISLANDS[id][k], /^#[0-9a-f]{6}$/i);
  // bê tông sáng hơn kè đá (đọc được ranh mũ kè từ góc xây)
  for (const id of ["binhLuu", "eoBacDa"] as const) assert.ok(new THREE.Color(ISLANDS[id].apron).getHSL({ h: 0, s: 0, l: 0 }).l > new THREE.Color(ISLANDS[id].revet).getHSL({ h: 0, s: 0, l: 0 }).l + 0.1);
});

test("khối chắn sóng: ngoài lưới quanh đường nước, thấp hơn sân, tránh cửa eo và cụm đá A1, bờ Nam thưa hơn, tất định", () => {
  let total = 0;
  for (const id of ALL) {
    const s = srcOf(id);
    const plan = planDress(s);
    const hw = s.W / 2;
    const hh = s.H / 2;
    const rocks = plan.props.filter((p) => p.id === "rockSet");
    for (const q of plan.armor) {
      assert.equal(q.id, "tetrapod");
      const d = rectDist(q.x, q.z, hw, hh);
      assert.ok(d >= 1.38 && d <= 2.0, `${id}: s = ${d}`);
      assert.ok(q.y < -0.2, `${id}: không nổi trên sân đỗ`);
      for (const r of rocks) assert.ok(Math.hypot(r.x - q.x, r.z - q.z) >= (PROP_R.rockSet ?? 0.85) * r.s + 0.3 - 1e-9, `${id}: chồng cụm đá`);
    }
    if (s.W >= 16) {
      const north = plan.armor.filter((q) => q.z < -hh).length;
      const south = plan.armor.filter((q) => q.z > hh).length;
      assert.ok(south < north, `${id}: Nam ${south} ≥ Bắc ${north}`);
    }
    total += plan.armor.length;
    assert.deepEqual(planArmor(s, plan.props), plan.armor);
  }
  assert.ok(total > ALL.length * 10, `tổng ${total}`);
});

test("kiến trúc hậu cảnh: chỉ phía Bắc (xa máy quay), cách lưới ≥ 6 m kể cả bán kính, nằm trên mặt biển, đảo đá đặt gương, tất định", () => {
  for (const id of ALL) {
    const s = srcOf(id);
    const sky = planSkyline(s);
    assert.deepEqual(planDress(s).skyline, sky);
    assert.ok(sky.length >= 4, id);
    for (const q of sky) {
      assert.ok(A1C_PROPS.has(q.id), q.id);
      assert.ok(q.z < -s.H / 2 - 4, `${id} ${q.id} không ở phía Bắc`);
      const R = (PROP_R[q.id] ?? 1) * q.s;
      assert.ok(rectDist(q.x, q.z, s.W / 2, s.H / 2) - R >= 4 - 1e-6 || q.z + R < -s.H / 2 - 4, `${id} ${q.id} sát sân`);
      assert.ok(q.y > SEA_Y - 0.01 && q.y < 0, `${id} ${q.id} y = ${q.y}`);
    }
  }
  const a = planSkyline(srcOf("rhythm"));
  const b = planSkyline(srcOf("brownout"));
  const hallA = a.find((q) => q.id === "warehouseHall")!;
  const hallB = b.find((q) => q.id === "warehouseHall")!;
  assert.ok(Math.sign(hallA.x) !== Math.sign(hallB.x), "Bậc Đá đặt gương");
});

test("biến thể đạo cụ: thêm (không thay) container / trạm biến áp B trên bản đồ vừa / lớn, ngoài lưới", () => {
  let nB = 0;
  for (const id of ALL) {
    const s = srcOf(id);
    const p = planDress(s);
    for (const q of p.props.filter((x) => x.id === "containerStackB" || x.id === "powerCabinetB")) {
      nB++;
      assert.ok(rectDist(q.x, q.z, s.W / 2, s.H / 2) >= (PROP_R[q.id] ?? 0.5) * q.s - 1e-6, `${id} ${q.id} lấn lưới`);
      if (q.id === "containerStackB") assert.ok(q.z < -s.H / 2, "container chỉ bờ Bắc");
    }
  }
  assert.ok(nB >= 4, `biến thể ${nB}`);
});

test("models.json + GLB lượt 3: mọi máy có dải LED lá `*_led` (glow), tam giác ≤ ngân sách; đạo cụ A1c có đủ; đèn xa không phình theo LED", async (t) => {
  const dir = "public/world/factory";
  if (!fs.existsSync(`${dir}/models.json`)) return t.skip("chưa có models.json");
  const man = JSON.parse(fs.readFileSync(`${dir}/models.json`, "utf8"));
  for (const id of ["crateSrc", "sandSrc", "press", "assembler", "fuser", "cracker", "inserter", "longInserter", "splitter", "chest", "sink", "bridgeHead", "windStation", "pole"]) {
    const md = man.models[id];
    assert.ok(md, id);
    assert.equal(md.leaves[`${id}_led`]?.kind, "glow", `${id}: thiếu lá LED`);
    assert.ok(md.tris.lod0 <= md.budget.lod0 && md.tris.lod1 <= md.budget.lod1, `${id}: ${JSON.stringify(md.tris)} > ${JSON.stringify(md.budget)}`);
  }
  for (const id of A1C_PROPS) {
    assert.ok(man.models[id], `thiếu đạo cụ ${id}`);
    assert.equal(man.models[id].family, "props");
  }
  // bát diện đèn xa: chỉ theo đèn trạng thái — lá `_led` không làm nó phình ra ngoài ô
  const scene = new THREE.Group();
  const root = new THREE.Object3D();
  root.name = "m";
  scene.add(root);
  const tri = (x: number, y: number, z: number, s: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([x, y, z, x + s, y, z, x, y + s, z], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute([1, 1, 1, 0.875, 1, 1, 1, 0.875, 1, 1, 1, 0.875], 4));
    return g;
  };
  const mk = (name: string, g: THREE.BufferGeometry) => {
    const ms = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    ms.name = name;
    root.add(ms);
  };
  mk("m_body", tri(-0.4, 0, -0.4, 0.8));
  mk("m_glow", tri(0, 0.8, 0, 0.05));
  mk("m_led", tri(-0.45, 0.1, 0.45, 0.9));
  const far = new THREE.Mesh(tri(-0.4, 0, -0.4, 0.8), new THREE.MeshBasicMaterial());
  far.name = "m_LOD1";
  root.add(far);
  const md = extractModel(scene, "m", [{ root: "m", lod1: "m_LOD1", leaves: { m_body: { kind: "paint", parent: "m" }, m_glow: { kind: "glow", parent: "m" }, m_led: { kind: "glow", parent: "m" } } }], {
    roles: { fixed: 1, housing: 0.875, panel: 0.75, wood: 0.625, stone: 0.5, status: 0.375 },
  })!;
  md.far.computeBoundingBox();
  const bb = md.far.boundingBox!;
  assert.ok(bb.max.y > 0.75, "có bát diện đèn ở chỗ đèn trạng thái");
  assert.ok(bb.max.x < 0.55 && bb.min.z > -0.55 && bb.max.z < 0.55, `bát diện phình theo LED: ${bb.min.toArray()} ${bb.max.toArray()}`);
});
