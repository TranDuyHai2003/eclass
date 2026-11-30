import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  BLINK_PERIOD,
  BRIDGE,
  CRANK,
  DOOR,
  GATE_TOP,
  GEAR,
  LINE,
  OPEN_FULL,
  OPEN_START,
  PIVOT,
  TROLLEY_REST,
  blinkOn,
  bridgeCrate,
  craneMotion,
  crank,
  doorStep,
  doorTarget,
  gearAngles,
  lineCrate,
  lineCycle,
} from "../../components/world/factory/factoryGateRig";
import { DOOR_TRIGGER_R, FACTORY_COLLIDERS, FACTORY_DOOR, HUB_WALK_R, factoryLocal, hubBlocked } from "../../lib/world/hubLayout";

const GLB = join(process.cwd(), "public/world/props/hub_factory_gate.glb");
type Node = { name?: string; mesh?: number; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] };
type Gltf = { nodes: Node[]; meshes: { name: string; primitives: { indices: number; material: number }[] }[]; accessors: { count: number }[]; materials: { name: string }[] };
function gltf(): Gltf {
  const b = readFileSync(GLB);
  const len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString("utf8"));
}

test("bánh răng ăn khớp: cùng mô-đun, khoảng tâm = tổng bán kính lăn, vận tốc dài trên vòng lăn bằng nhau (ngược chiều)", () => {
  const rp = (z: number) => (GEAR.module * z) / 2;
  const d = (p: readonly number[], q: readonly number[]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  assert.ok(Math.abs(d(PIVOT.gearA, PIVOT.gearB) - (rp(GEAR.zA) + rp(GEAR.zB))) < 1e-3);
  assert.ok(Math.abs(d(PIVOT.gearA, PIVOT.gearC) - (rp(GEAR.zA) + rp(GEAR.zC))) < 1e-3);
  for (const a of [0.3, 1.7, 12.9]) {
    const g = gearAngles(a);
    assert.ok(Math.abs(g.a * rp(GEAR.zA) + g.b * rp(GEAR.zB)) < 1e-9, "A–B");
    assert.ok(Math.abs(g.a * rp(GEAR.zA) + g.c * rp(GEAR.zC)) < 1e-9, "A–C");
    assert.ok(Math.sign(g.b) === -Math.sign(g.a) && Math.sign(g.c) === -Math.sign(g.a));
  }
});

test("tay quay – con trượt: thanh truyền giữ đúng chiều dài, con trượt chỉ chạy trong ray dẫn, góc thanh khớp hai đầu", () => {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i <= 360; i++) {
    const a = (i / 360) * Math.PI * 2;
    const k = crank(a);
    // đầu trên của thanh (gốc ở chốt con trượt, quay rodAngle) phải trùng chốt tay quay
    const top = [CRANK.slideX - Math.sin(k.rodAngle) * CRANK.rod, k.slideY + Math.cos(k.rodAngle) * CRANK.rod];
    assert.ok(Math.hypot(top[0] - k.pin[0], top[1] - k.pin[1]) < 1e-9, `a=${a}`);
    lo = Math.min(lo, k.slideY);
    hi = Math.max(hi, k.slideY);
  }
  // ray dẫn trong model: z 3,55 … 5,6 (khối con trượt cao 0,32) — xi-lanh dưới tới 3,5
  assert.ok(lo > 3.55 + 0.16 - 0.25 && hi < 5.6 - 0.16 + 0.01, `${lo} … ${hi}`);
  assert.ok(Math.abs(crank(0).slideDy) < 1e-3, "tư thế nghỉ = góc 0");
});

test("cửa cuốn: đóng khi xa ≥ 30 m, mở hết ≤ 17 m, mở dần đều; giảm chuyển động thì tới đích ngay", () => {
  assert.equal(doorTarget(OPEN_START + 5), 0);
  assert.equal(doorTarget(OPEN_FULL - 1), 1);
  let prev = -1;
  for (let d = 40; d >= 0; d -= 0.5) {
    const t = doorTarget(d);
    assert.ok(t >= prev - 1e-12);
    prev = t;
  }
  // tốc độ cửa thật: không nhảy quá 0,16 hành trình / giây
  assert.ok(Math.abs(doorStep(0, 1, 0.1, false) - 0.016) < 1e-9);
  assert.equal(doorStep(0, 1, 0.1, true), 1);
  assert.equal(doorStep(1, 0.2, 0.016, true), 0.2);
});

test("đèn chớp ≤ 1 lần / giây (an toàn ánh sáng), sáng ngắn", () => {
  let flips = 0;
  let last = blinkOn(0);
  for (let t = 0; t < 30; t += 0.01) {
    const on = blinkOn(t);
    if (on && !last) flips++;
    last = on;
  }
  assert.ok(flips / 30 <= 1, `${flips} lần / 30 s`);
  assert.ok(BLINK_PERIOD >= 1);
});

test("cẩu tháp: cần chỉ quay ra phía sau mép đảo, mút cần / móc không bao giờ ở trên vùng đi được", () => {
  for (let t = 0; t < 120; t += 0.25) {
    const m = craneMotion(t);
    assert.ok(m.slew >= -1e-9 && m.slew <= Math.PI / 2, `slew ${m.slew}`);
    // mút cần (dài 7,8) và móc (xe con) trong khung cục bộ three → thế giới; bán kính ngang phải ngoài HUB_WALK_R
    for (const along of [7.8, TROLLEY_REST[0] + m.trolley]) {
      const lx = PIVOT.slew[0] + Math.cos(m.slew) * along;
      const lz = PIVOT.slew[2] - Math.sin(m.slew) * along; // quay quanh +Y: +X → −Z (ra sau)
      const w = factoryLocal(lx, -lz);
      assert.ok(Math.hypot(w.x, w.z) > HUB_WALK_R + 1, `t=${t} along=${along}`);
    }
    assert.ok(TROLLEY_REST[0] + m.trolley > 1.2 && TROLLEY_REST[0] + m.trolley < 7.6, "xe con trên cần");
  }
});

test("băng trong xưởng: chạy bước — mỗi lần dừng có đúng một kiện nằm dưới búa dập; kiện mọc / chìm trong phạm vi băng", () => {
  for (let k = 0; k < 6; k++) {
    const t = k * 3.2 + 2.6; // giữa pha dập
    const c = lineCycle(t);
    assert.ok(Math.abs(c.advance - Math.round(c.advance)) < 1e-9, "băng đứng yên khi dập");
    assert.ok(c.ram > 0.5);
    const under = Array.from({ length: LINE.count }, (_, i) => lineCrate(i, c.advance)).filter((q) => Math.abs(q.z - LINE.pressZ) < 1e-6 && q.s > 0.5);
    assert.equal(under.length, 1);
  }
  for (let a = 0; a < 20; a += 0.13)
    for (let i = 0; i < LINE.count; i++) {
      const q = lineCrate(i, a);
      assert.ok(q.z <= LINE.z0 + 1e-9 && q.z >= LINE.z0 - LINE.count * LINE.pitch - 1e-9);
      if (q.z < LINE.exitZ) assert.equal(q.s, 0, "đã chìm vào cửa cuối");
    }
  // búa không dập khi băng đang chạy
  for (let t = 0.1; t < 2; t += 0.1) assert.equal(lineCycle(t).ram, 0);
});

test("kiện trên cầu băng tải trong phạm vi cầu", () => {
  for (let t = 0; t < 40; t += 0.37)
    for (let i = 0; i < 6; i++) {
      const c = bridgeCrate(i, t, 6);
      assert.ok(c.x >= BRIDGE.x0 - 1e-9 && c.x <= BRIDGE.x1 + 1e-9);
      assert.ok(c.s >= 0 && c.s <= 1);
    }
});

test("GLB: đủ node pivot đúng vị trí, không quay / co giãn ở tư thế nghỉ; ngân sách tam giác + dung lượng", () => {
  const j = gltf();
  const by = new Map(j.nodes.map((n) => [n.name, n]));
  assert.ok(by.has("hx_factory_gate"));
  for (const n of ["hfg_static", "hfg_inside", "hfg_blink", "hfg_lod1", "hfg_crate"]) assert.ok(by.get(n)?.mesh !== undefined, n);
  for (const [k, p] of Object.entries(PIVOT)) {
    const n = by.get(`hfg_${k}`);
    assert.ok(n, k);
    assert.ok(!n.rotation && !n.scale, `${k} không quay / co giãn`);
    const t = n.translation ?? [0, 0, 0];
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(t[i] - p[i]) < 2e-3, `${k}[${i}] ${t[i]} ≠ ${p[i]}`);
    const m = by.get(`hfg_${k}_m`);
    assert.ok(m?.mesh !== undefined, `${k}_m`);
  }
  const tro = by.get("hfg_trolley")!.translation!;
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(tro[i] - TROLLEY_REST[i]) < 2e-3, "xe con là con của mâm quay");
  // tam giác: LOD0 (mọi thứ trừ LOD1 + kiện mẫu) ≤ 25 nghìn, LOD1 ≤ 3 nghìn
  const tris = (mesh: number) => j.meshes[mesh].primitives.reduce((a, p) => a + j.accessors[p.indices].count / 3, 0);
  let lod0 = 0;
  for (const n of j.nodes) if (n.mesh !== undefined && n.name !== "hfg_lod1" && n.name !== "hfg_crate") lod0 += tris(n.mesh);
  assert.ok(lod0 <= 25000, `LOD0 ${lod0}`);
  assert.ok(tris(by.get("hfg_lod1")!.mesh!) <= 3000);
  // vật liệu: sơn + phát sáng (toonize) + ánh sáng nướng của xưởng trong + đèn chớp riêng
  const names = new Set(j.materials.map((m) => m.name));
  for (const n of ["hfg_paint", "glow_hfg", "bake_hfg", "glow_hfg_in", "glow_blink"]) assert.ok(names.has(n), n);
  assert.ok(statSync(GLB).size <= 490 * 1024, `${statSync(GLB).size} B`);
});

test("vật cản cổng Nhà máy: chặn hai trụ, chừa ô cửa; vùng bấm F không đổi", () => {
  // giữa ô cửa trước khung vẫn đứng được, sát trụ thì không
  const mid = factoryLocal(0, -0.6);
  assert.ok(!hubBlocked(mid.x, mid.z));
  const py = factoryLocal(2.7, -0.55);
  assert.ok(hubBlocked(py.x, py.z));
  for (const c of FACTORY_COLLIDERS) assert.ok(Math.hypot(c.x - FACTORY_DOOR.x, c.z - FACTORY_DOOR.z) > DOOR_TRIGGER_R - 0.2, "không phủ điểm F");
  assert.ok(!hubBlocked(FACTORY_DOOR.x, FACTORY_DOOR.z));
  // kim cương dẫn đường / nhãn đặt trên đỉnh khối, cửa 3,6 m vừa vòng phép
  assert.ok(GATE_TOP > 9 && DOOR.w >= 3.6);
});
