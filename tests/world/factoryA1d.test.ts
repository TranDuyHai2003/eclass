/**
 * Giai đoạn 2 — A1d art + animation (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 2 — A1d art + animation"):
 * ống tự nối theo hàng xóm, họ hình bộ luật 3 / máy khoan / cửa lấy nước, tia nối đúng, "bật" khi đặt, mẫu GLB lượt 4 (hợp đồng
 * node / kênh / ngân sách / nằm gọn trong ô), trạng thái lưu chất / mạch → màu + kênh (không nhấp nháy).
 */
import fs from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { DX, DY, GATE, ITEM, KIND, RECIPE } from "../../lib/world/factory/defs";
import { ORE } from "../../lib/world/factory/world/gen";
import { FAMS, FAMS2, FactoryRender, RCFG, connectPath, famOf, fluidLink, pipeMask, pipeShape, type FamCtx, type RenderSrc } from "../../components/world/factory/factoryRender";
import { popScale } from "../../components/world/factory/factoryFx";
import { MODEL_OF, buildModelSet } from "../../components/world/factory/factoryModels";
import type { MirrorEnt } from "../../components/world/factory/factoryState";

const tri = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
let nextId = 1;
function ent(x: number, y: number, kind: number, dir = 0, p0 = 0, p1 = 0): MirrorEnt {
  return { id: nextId++, kind, dir, x, y, p0, p1, locked: false, entry: dir, seg: -1 };
}
function grid(W: number, H: number, es: MirrorEnt[]): FamCtx {
  const g = new Map<number, MirrorEnt>();
  for (const e of es) g.set(e.y * W + e.x, e);
  return { grid: g, W, H };
}
/** nhánh của hình ống sau khi quay d (mẫu: O {0}, I {0,2}, L {0,1}, T {0,1,2}, X {0..3}) */
const ARMS: Record<string, number[]> = { pipeO: [0], pipeI: [0, 2], pipeL: [0, 1], pipeT: [0, 1, 2], pipeX: [0, 1, 2, 3] };

test("ống tự nối: mọi mặt nạ 4 hàng xóm → đúng hình + hướng (nhánh sau khi quay = mặt nạ), như băng tự nối", () => {
  for (let m = 1; m < 16; m++) {
    const [k, d] = pipeShape(m);
    let got = 0;
    for (const a of ARMS[k]) got |= 1 << ((a + d) & 3);
    assert.equal(got, m, `mặt nạ ${m.toString(2)} → ${k} d=${d}`);
  }
  assert.deepEqual(pipeShape(0), ["pipeO", 0]);
  // hàng xóm thật: ống, bể nối 4 phía; bơm / van chỉ theo trục; máy chỉ khi có lưu chất vào / ra; bến chỉ bến lưu chất
  const c = ent(2, 2, KIND.PIPE);
  const es = [c, ent(3, 2, KIND.PIPE), ent(2, 3, KIND.PUMP, 0), ent(1, 2, KIND.MACHINE, 0, RECIPE.KILN), ent(2, 1, KIND.SINK, 0, ITEM.CRATE)];
  const ctx = grid(5, 5, es);
  assert.equal(pipeMask(c, ctx), 0b0101, "bơm hướng Đông ở ô Nam không nối ống phía Bắc của nó; bến kiện không nối");
  assert.ok(fluidLink(ent(0, 0, KIND.PUMP, 1), 1) && fluidLink(ent(0, 0, KIND.VALVE, 3), 1) && !fluidLink(ent(0, 0, KIND.VALVE, 0), 1));
  assert.ok(fluidLink(ent(0, 0, KIND.MACHINE, 0, RECIPE.RECYCLE), 0) && !fluidLink(ent(0, 0, KIND.MACHINE, 0, RECIPE.PRESS), 0));
  assert.ok(fluidLink(ent(0, 0, KIND.SINK, 0, ITEM.WATER), 2) && fluidLink(ent(0, 0, KIND.TANK), 2));
});

test("họ hình A1d: máy bộ luật 3 có mẫu riêng, cửa lấy nước = bơm có ô sau là nước, máy khoan = nguồn trên ô quặng", () => {
  const W = 6;
  const H = 4;
  const land = new Uint8Array(W * H).fill(1);
  land[1 * W + 0] = 0;
  const tflags = new Uint8Array(W * H);
  tflags[3 * W + 4] = ORE.SAND;
  const pumpW = ent(1, 1, KIND.PUMP, 0);
  const pumpL = ent(3, 1, KIND.PUMP, 0);
  const drill = ent(4, 3, KIND.SOURCE, 0, ITEM.SAND);
  const src = ent(2, 3, KIND.SOURCE, 0, ITEM.SAND);
  const ctx = { ...grid(W, H, [pumpW, pumpL, drill, src]), land, tflags };
  assert.equal(famOf(pumpW, ctx), "intake");
  assert.equal(famOf(pumpL, ctx), "pump");
  assert.equal(famOf(drill, ctx), "drill");
  assert.equal(famOf(src, ctx), "sandSrc");
  const m = (r: number) => famOf(ent(0, 0, KIND.MACHINE, 0, r));
  assert.deepEqual([RECIPE.KILN, RECIPE.DRY_AIR, RECIPE.DRY_HOT, RECIPE.BURNER, RECIPE.RECYCLE].map(m), ["kiln", "dryRack", "dryer", "burner", "recycler"]);
  assert.deepEqual([KIND.TANK, KIND.VALVE, KIND.SENSOR, KIND.GATE].map((k) => famOf(ent(0, 0, k))), ["tank", "valve", "sensor", "gate"]);
  // mọi họ mới đều có mẫu trong MODEL_OF và nằm cuối FAMS (giữ chỉ số họ cũ)
  for (const k of FAMS2) assert.ok(MODEL_OF[k], k);
  assert.deepEqual(FAMS.slice(FAMS.length - FAMS2.length), FAMS2);
});

test("tia nối đúng: băng đi xuôi tới công trình đầu tiên; ống loang theo mạng (≤ 24 ô); không nối → không có tia", () => {
  const W = 12;
  const H = 6;
  const belts = [0, 1, 2, 3].map((x) => ent(x + 2, 2, KIND.BELT, 0));
  const mach = ent(6, 2, KIND.MACHINE, 0, RECIPE.PRESS);
  const ctx = grid(W, H, [...belts, mach]);
  const p = connectPath(belts[0], ctx)!;
  assert.equal(p.length / 3, 5, "4 băng + máy");
  assert.ok(p[p.length - 3] > p[0], "đi về phía Đông");
  assert.equal(connectPath(ent(9, 4, KIND.BELT, 0), ctx), null, "băng lẻ: không tia");
  // ống: mạng chữ L 6 ô + bể; bơm chỉ nối theo trục
  const pipes = [ent(1, 1, KIND.PIPE), ent(2, 1, KIND.PIPE), ent(3, 1, KIND.PIPE), ent(3, 2, KIND.PIPE), ent(3, 3, KIND.TANK), ent(4, 3, KIND.PUMP, 1)];
  const c2 = grid(W, H, pipes);
  const q = connectPath(pipes[0], c2)!;
  assert.equal(q.length / 3, 5, "ống + bể, bơm hướng Nam không nối sang bể bên Tây");
  // thứ tự gần trước (BFS): khoảng cách Manhattan không giảm
  const dist = (i: number) => Math.abs(q[i * 3] - q[0]) + Math.abs(q[i * 3 + 2] - q[2]);
  for (let i = 1; i < q.length / 3; i++) assert.ok(dist(i) >= dist(i - 1) - 1e-9);
  assert.equal(connectPath(ent(8, 5, KIND.PIPE), c2), null);
  void DX;
  void DY;
});

test("bật khi đặt: 0,85 → vượt nhẹ (≤ 1,08) → đúng 1, liên tục; không lặp (một lần, ≪ 3 Hz)", () => {
  assert.ok(Math.abs(popScale(0) - 0.85) < 1e-9);
  assert.equal(popScale(1), 1);
  assert.equal(popScale(5), 1);
  let mx = 0;
  let prev = popScale(0);
  for (let i = 1; i <= 400; i++) {
    const v = popScale(i / 400);
    mx = Math.max(mx, v);
    assert.ok(Math.abs(v - prev) < 0.01, "liên tục");
    prev = v;
  }
  assert.ok(mx > 1 && mx <= 1.08, `vượt ${mx}`);
});

const dir = "public/world/factory";
const NEW = ["pipeO", "pipeI", "pipeL", "pipeT", "pipeX", "tank", "pump", "intake", "valve", "sensor", "gate", "kiln", "dryRack", "dryer", "burner", "recycler", "drill", "oreSand", "oreShell"];

test("models.json lượt 4: mẫu mới đủ, ≤ ngân sách, ≤ 7 pivot / 4 kênh, cổng ra chuẩn, lửa = lá emit; máy dựng lại có mái phẳng sáng", (t) => {
  if (!fs.existsSync(`${dir}/models.json`)) return t.skip("chưa có models.json");
  const man = JSON.parse(fs.readFileSync(`${dir}/models.json`, "utf8"));
  for (const id of NEW) {
    const md = man.models[id];
    assert.ok(md, `thiếu ${id}`);
    assert.ok(md.tris.lod0 <= md.budget.lod0 && md.tris.lod1 <= md.budget.lod1, `${id} ${JSON.stringify(md.tris)}`);
    assert.ok(Object.keys(md.pivots).length <= 7 && Object.keys(md.channels).length <= 4, `${id} pivot / kênh`);
    if (md.ports.port_out) assert.deepEqual(md.ports.port_out.pos, [0.5, 0.1, 0], `${id} cổng ra`);
  }
  for (const id of ["kiln", "burner", "dryer"]) {
    const fx = Object.entries(man.models[id].leaves as Record<string, { kind: string; material: string }>).filter(([, l]) => l.kind === "emit");
    assert.ok(fx.length && fx.every(([, l]) => l.material === "emit_fire"), `${id}: lửa / kính nóng phải là lá emit`);
    assert.ok(man.models[id].anchors.smokeAnchor, `${id}: neo khói`);
  }
  assert.ok(man.models.drill.anchors.dustAnchor && man.models.recycler.anchors.dustAnchor);
  assert.equal(man.models.gate.channels.drum.kind, "rot");
  assert.equal(man.models.tank.channels.level.kind, "scale");
  // nút pivot / kênh của máy cũ GIỮ NGUYÊN (hợp đồng renderer + test cũ)
  const keep: Record<string, string[]> = { press: ["ram", "diePlate", "outShutter"], crateSrc: ["doorRoll", "feedPusher"], assembler: ["clampL", "clampR", "carriage"], cracker: ["jaw", "flywheel", "sideGate"], fuser: ["pressDisc", "inValveCore", "inValveShell"] };
  for (const [id, ch] of Object.entries(keep)) for (const c of ch) assert.ok(man.models[id].channels[c], `${id}.${c}`);
});

test("mẫu GLB lượt 4 trong lô: ống / bể / bơm / cổng / cảm biến lấy trạng thái từ stats.rs3 (màu + kênh), không nhấp nháy", async (t) => {
  if (!fs.existsSync(`${dir}/models.json`) || !fs.existsSync(`${dir}/factory_infra.glb`)) return t.skip("chưa có GLB");
  (globalThis as Record<string, unknown>).self ??= globalThis;
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
  const man = JSON.parse(fs.readFileSync(`${dir}/models.json`, "utf8"));
  if (!man.models.pipeI) return t.skip("models.json chưa có mẫu lượt 4");
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const scenes: THREE.Object3D[] = [];
  for (const f of [man.files.machines, man.files.infra]) {
    const buf = fs.readFileSync(`${dir}/${f}`);
    scenes.push((await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "")).scene);
  }
  const set = buildModelSet(man, scenes);
  for (const k of FAMS2) {
    const md = set.fams[k];
    assert.ok(md, `thiếu họ ${k}`);
    const bb = md.far.boundingBox!;
    assert.ok(bb.min.x >= -0.53 && bb.max.x <= 0.53 && bb.min.z >= -0.53 && bb.max.z <= 0.53 && bb.min.y > -0.05, `${k} bbox`);
  }
  Object.assign(RCFG, { chunk: 16, near: 15, far: 11, cull: true, lod: true });
  const W = 16;
  const H = 16;
  // ô quặng (sandbox): (2, 2) trống → cụm quặng ảo; (3, 2) có máy khoan → không vẽ quặng chồng
  const tflags = new Uint8Array(W * H);
  tflags[2 * W + 2] = ORE.SAND;
  tflags[2 * W + 3] = ORE.SAND;
  const s: RenderSrc = { W, H, grid: new Map(), frame: null, frameAt: 0, tickDur: 50, entIx: new Map(), stats: null, layout: { tflags } };
  const put = (e: MirrorEnt) => (s.grid.set(e.y * W + e.x, e), e);
  const p1 = put(ent(4, 4, KIND.PIPE));
  put(ent(5, 4, KIND.PIPE));
  const tank = put(ent(6, 4, KIND.TANK));
  const pump = put(ent(4, 6, KIND.PUMP, 0));
  const gate = put(ent(8, 8, KIND.GATE, 0, GATE.XOR));
  const sen = put(ent(9, 9, KIND.SENSOR, 0));
  put(ent(3, 2, KIND.SOURCE, 0, ITEM.SAND));
  s.stats = { rs3: { tide: 0, ent: [p1.id, 300, 600, ITEM.WATER, tank.id, 300, 600, ITEM.WATER, pump.id, 5, 1, 0, gate.id, 1, 1, 0, sen.id, 0, 0, 0] } } as unknown as RenderSrc["stats"];
  const r = new FactoryRender(s);
  r.setModels(set);
  r.setLayout();
  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 1000);
  cam.position.set(0, 8 * Math.sin(0.98), 8 * Math.cos(0.98));
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  const meshOf = (k: string) => {
    let out: THREE.InstancedMesh | null = null;
    const n = tri(set.fams[k].near);
    r.group.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (m.isInstancedMesh && m.count > 0 && m.geometry.index && m.geometry.index.count / 3 === n) out = m;
    });
    return out as THREE.InstancedMesh | null;
  };
  r.update(cam, 720, 1, false);
  const tm = meshOf("tank")!;
  const gm = meshOf("gate")!;
  const pm = meshOf("pump")!;
  assert.ok(tm && gm && pm, "lô tank / gate / pump");
  assert.equal(meshOf("oreSand")?.count, 1, "một cụm quặng (ô có máy khoan không vẽ quặng)");
  assert.equal(meshOf("drill")?.count, 1, "nguồn trên ô quặng = máy khoan");
  const anim = (m: THREE.InstancedMesh) => m.geometry.getAttribute("aAnim").array as Float32Array;
  const slot = (k: string, n: string) => set.fams[k].slots.findIndex((x) => x.name === n);
  // trống cổng quay tới mặt XOR (3 · 60°); cột lưu chất trong bể theo mức 50 % (tức thì ở khung đầu)
  assert.ok(Math.abs(anim(gm)[slot("gate", "drum")] - Math.PI) < 1e-6);
  const lv = anim(tm)[slot("tank", "level")];
  assert.ok(Math.abs(lv - (0.02 + 0.98 * 0.5)) < 1e-6, `mức ${lv}`);
  // màu: bể = nước (lam trội), bơm chạy = xanh lục; cổng bật sáng
  const c = (m: THREE.InstancedMesh) => Array.from(m.instanceColor!.array.slice(0, 3));
  const [tr, , tb] = c(tm);
  assert.ok(tb > tr, "nước lam");
  const [pr, pg] = c(pm);
  assert.ok(pg > pr, "bơm chạy xanh");
  const g0 = c(gm);
  // không nhấp nháy: cùng số liệu, thời điểm khác → cùng màu
  r.update(cam, 720, 1.37, false);
  assert.deepEqual(c(gm), g0);
  assert.deepEqual(c(tm), [tr, c(tm)[1], tb]);
  // piston bơm chạy theo đồng hồ (động), bánh đà quay
  const piston = anim(pm)[slot("pump", "piston")];
  r.update(cam, 720, 1.8, false);
  assert.notEqual(anim(pm)[slot("pump", "piston")], piston);
  // bơm bị mạch tắt → đỏ
  s.stats = { rs3: { tide: 0, ent: [pump.id, 0, 0, 0] } } as unknown as RenderSrc["stats"];
  r.update(cam, 720, 2, false);
  const [qr, qg] = c(pm);
  assert.ok(qr > qg, "mạch tắt → đỏ");
  r.dispose();
});
