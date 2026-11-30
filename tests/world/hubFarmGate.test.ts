import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CHIME, FARM_GATE_NODES, TRI_BUDGET, WHEEL, chimeSwing, cloudDrift, lanternGlow, wheelAngle } from "../../components/world/scene/farmgate/farmGateRig";
import {
  BAZAAR_DOOR,
  CAMPFIRE,
  COAST_DOOR,
  DOOR_TRIGGER_R,
  FACTORY_DOOR,
  FARM_COLLIDERS,
  FARM_DOOR,
  FARM_RETURN,
  GATES,
  HUB_WALK_R,
  INTERACT,
  MUSEUM,
  PAVILION,
  PROPS,
  STUDY_DOOR,
  TORUS_DOOR,
  VAULT_DOOR,
  YARD,
  farmLocal,
  hubBlocked,
} from "../../lib/world/hubLayout";
import { HUB_DEST_BY_ID, destCompass, destForScene } from "../../lib/world/hubMap";

const GLB = join(process.cwd(), "public/world/props/hub_farm_gate.glb");
const ATLAS = join(process.cwd(), "public/world/props/hub_farm_gate.webp");
type Node = { name?: string; mesh?: number; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] };
type Gltf = { nodes: Node[]; meshes: { name: string; primitives: { indices: number; material: number }[] }[]; accessors: { count: number }[]; materials: { name: string }[] };
function gltf(): Gltf {
  const b = readFileSync(GLB);
  const len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString("utf8"));
}

test("Cổng Mây đứng ở mép đông vòng dạo, không đè cửa / cổng / bảo tàng / đình / bãi tập / lửa trại", () => {
  const r = Math.hypot(FARM_DOOR.x, FARM_DOOR.z);
  assert.ok(r < HUB_WALK_R && Math.hypot(FARM_DOOR.dx, FARM_DOOR.dz) > HUB_WALK_R, "điểm đứng trong sân, chân cổng ngoài dải đi được");
  assert.equal(destCompass("farm", "vi"), "đông");
  const doors = [STUDY_DOOR, VAULT_DOOR, TORUS_DOOR, COAST_DOOR, BAZAAR_DOOR, FACTORY_DOOR];
  for (const d of doors) assert.ok(Math.hypot(d.x - FARM_DOOR.x, d.z - FARM_DOOR.z) > DOOR_TRIGGER_R * 2, "chồng vùng bấm F cửa khác");
  for (const g of GATES) assert.ok(Math.hypot(g.x - FARM_DOOR.x, g.z - FARM_DOOR.z) > DOOR_TRIGGER_R + g.r + 1);
  for (const f of [MUSEUM, PAVILION, YARD]) assert.ok(Math.hypot(f.x - FARM_DOOR.x, f.z - FARM_DOOR.z) > f.r + DOOR_TRIGGER_R);
  assert.ok(Math.hypot(CAMPFIRE.x - FARM_DOOR.x, CAMPFIRE.z - FARM_DOOR.z) > DOOR_TRIGGER_R + 0.8, "lửa trại trong vùng bấm F");
  // không cây / đèn / ghế nào đứng chắn ngay trước cổng (đèn 11,25° đã bỏ)
  for (const p of PROPS) assert.ok(Math.hypot(p.x - FARM_DOOR.x, p.z - FARM_DOOR.z) > 4, `${p.kind} chắn trước cổng`);
});

test("Cổng Mây: điểm bấm F + đường về đứng được, vùng F phủ khe cổng, trụ đá có vật cản", () => {
  assert.ok(!hubBlocked(FARM_DOOR.x, FARM_DOOR.z), "điểm bấm F bị chặn");
  assert.ok(!hubBlocked(FARM_RETURN.x, FARM_RETURN.z), "chỗ xuất hiện khi về bị chặn");
  assert.ok(Math.hypot(FARM_RETURN.x - FARM_DOOR.x, FARM_RETURN.z - FARM_DOOR.z) > DOOR_TRIGGER_R, "về tới nơi không bị nhắc F ngay");
  for (const c of FARM_COLLIDERS) assert.ok(hubBlocked(c.x, c.z), "trụ không chặn");
  // mọi ô đứng được trước khe cổng (ngang ±1,2 m, tới tận mép sân) đều trong vùng bấm F
  let n = 0;
  for (let out = -2.6; out <= 0; out += 0.2)
    for (let x = -1.2; x <= 1.2; x += 0.2) {
      const p = farmLocal(x, out);
      if (hubBlocked(p.x, p.z)) continue;
      n++;
      assert.ok(Math.hypot(p.x - FARM_DOOR.x, p.z - FARM_DOOR.z) < DOOR_TRIGGER_R, `(${x.toFixed(1)}, ${out.toFixed(1)})`);
    }
  assert.ok(n > 40);
  assert.deepEqual(INTERACT.farm, { x: FARM_DOOR.x, z: FARM_DOOR.z });
});

test("Cổng Mây trên bản đồ lớn + dẫn đường + nhiệm vụ 'vào farm'", () => {
  const d = HUB_DEST_BY_ID.farm;
  assert.ok(d && d.kind === "realm" && d.name.vi.startsWith("Làng Bến Mây"));
  assert.equal(d.x, FARM_DOOR.x);
  assert.equal(d.mx, FARM_DOOR.dx);
  assert.equal(destForScene("farm"), "farm");
});

test("trigger F ở Quảng trường dẫn tới cảnh 'farm' (Hub.tsx + WorldClient.tsx)", () => {
  const hub = readFileSync(join(process.cwd(), "components/world/scene/Hub.tsx"), "utf8");
  assert.match(hub, /kind: "portal", id: "farm", label: tt\(lang, "enterFarm"\), pos: V3\(INTERACT\.farm\), r: DOOR_R/);
  assert.match(hub, /<FarmGate \/>/);
  const wc = readFileSync(join(process.cwd(), "components/world/WorldClient.tsx"), "utf8");
  assert.match(wc, /n\.id === "farm" \? "farm"/);
  assert.match(wc, /fromFarm \? new THREE\.Vector3\(FARM_RETURN\.x, 0, FARM_RETURN\.z\)/);
  // farm có đường về (cổng làng, bấm F → "hub")
  const farm = readFileSync(join(process.cwd(), "components/world/scene/farm/FarmScene.tsx"), "utf8");
  assert.match(farm, /kind: "portal", id: "hub"/);
});

test("GLB Cổng Mây: đủ node, pivot khớp số đo code, ≤ 9k tam giác, một vật liệu sơn + glow, atlas ≤ 1,5 MB", () => {
  assert.ok(existsSync(GLB) && existsSync(ATLAS));
  const j = gltf();
  const byName = new Map(j.nodes.map((n) => [n.name, n]));
  for (const n of FARM_GATE_NODES) assert.ok(byName.has(n), n);
  const close = (a: readonly number[] | undefined, b: readonly number[]) => !!a && a.every((v, i) => Math.abs(v - b[i]) < 2e-3);
  assert.ok(close(byName.get("hfm_wheel")?.translation, WHEEL.pivot), "trục bánh xe");
  assert.ok(close(byName.get("hfm_chime")?.translation, CHIME), "điểm treo chuông");
  for (const n of ["hfm_wheel", "hfm_chime"]) assert.ok(!byName.get(n)?.rotation && !byName.get(n)?.scale, `${n} không quay / co giãn`);
  let tris = 0;
  for (const m of j.meshes) for (const p of m.primitives) tris += j.accessors[p.indices].count / 3;
  assert.ok(tris <= TRI_BUDGET, `${tris} tam giác`);
  const mats = j.materials.map((m) => m.name).sort();
  assert.deepEqual(mats, ["fk_paint", "glow_fk"]);
  assert.ok(statSync(ATLAS).size <= 1.5 * 1024 * 1024, "atlas quá nặng");
});

test("chuyển động Cổng Mây: bánh xe quay đều, chuông lắc có giới hạn, mây nhích nhẹ, đèn sáng hơn về đêm", () => {
  assert.ok(Math.abs(Math.hypot(...WHEEL.axis) - 1) < 1e-4);
  assert.ok(Math.abs(wheelAngle(2) - 2 * wheelAngle(1)) < 1e-9);
  for (let t = 0; t < 60; t += 0.37) {
    const c = chimeSwing(t, 1.5);
    assert.ok(Math.abs(c.x) < 0.25 && Math.abs(c.z) < 0.25);
    const d = cloudDrift(t);
    assert.ok(Math.abs(d.x) <= 0.35 && Math.abs(d.y) <= 0.14);
  }
  assert.ok(lanternGlow(1) > lanternGlow(0) && lanternGlow(2) === lanternGlow(1));
});
