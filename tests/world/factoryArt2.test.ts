/**
 * Art lượt 2 — kho / bộ chia / bến / tay gắp / băng + atlas trim + thế giới sống bổ sung (docs/ai-reviews/factory-map/PLAN.md
 * "Art lượt 2"): logic robot công nhân (đường qua ô trống, chỗ đứng sửa máy), neo cờ gió / đèn hiệu theo hướng bến, nhịp sáng an toàn,
 * bậc thấp tự giảm; tham số mặt cao su + lật cua; hợp đồng models.json lượt 5 (kênh / pivot cũ giữ nguyên, mẫu mới, decal trim,
 * ngân sách); GLB thật: băng Blender thay bản gần của 3 họ băng, kẹp tay gắp mở / đóng theo trạng thái.
 */
import fs from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { KIND } from "../../lib/world/factory/defs";
import { BEACON_LOCAL, beaconOffset, beaconPulse, crewBudget, crewPath, freeCellNear, repairSpots, walkable, weldFlicker, type CrewEnt, type CrewWorld } from "../../components/world/factory/factoryCrew";
import { BELT_RUBBER_W, FLAG, beltUv, buildModelSet, extractBelt, mirrorZ, poseValue } from "../../components/world/factory/factoryModels";
import { FactoryRender, RCFG, type RenderSrc } from "../../components/world/factory/factoryRender";
import type { MirrorEnt } from "../../components/world/factory/factoryState";

function world(W: number, H: number, ents: [number, number, number][], water: [number, number][] = []): CrewWorld {
  const grid = new Map<number, CrewEnt>();
  for (const [x, y, kind] of ents) grid.set(y * W + x, { kind, x, y, dir: 0 });
  const land = new Uint8Array(W * H).fill(1);
  for (const [x, y] of water) land[y * W + x] = 0;
  return { W, H, land, grid };
}

test("robot công nhân: đường BFS chỉ qua ô trống (không giẫm băng / máy / nước), không leo bậc; chỗ đứng sửa kề máy, ưu tiên phía Nam", () => {
  // tường băng dọc x = 3 (trừ y = 4) + máy ở (6, 1)
  const ents: [number, number, number][] = [];
  for (let y = 0; y < 4; y++) ents.push([3, y, KIND.BELT]);
  ents.push([6, 1, KIND.MACHINE]);
  const w = world(8, 6, ents, [[4, 4]]);
  const p = crewPath(w, [0, 0], [6, 2])!;
  assert.ok(p, "có đường");
  assert.deepEqual(p[0], [0, 0]);
  assert.deepEqual(p[p.length - 1], [6, 2]);
  for (const [x, y] of p) assert.ok(walkable(w, x, y), `ô (${x},${y}) không đi được`);
  for (let i = 1; i < p.length; i++) assert.equal(Math.abs(p[i][0] - p[i - 1][0]) + Math.abs(p[i][1] - p[i - 1][1]), 1, "bước 4 hướng");
  assert.ok(p.some(([x, y]) => x === 3 && y === 4), "vòng qua khe của tường băng");
  assert.equal(crewPath(w, [0, 0], [6, 1]), null, "đích là máy → không");
  // bậc: chênh > 0,4 m thì không đi
  const tall = { ...w, elev: (x: number) => (x >= 5 ? 0.65 : 0) };
  assert.equal(crewPath(tall, [0, 0], [6, 2]), null, "không leo bậc");
  const spots = repairSpots(w, 4, 2, 6);
  assert.equal(spots.length, 1, "chỉ máy (băng không phải chỗ sửa)");
  assert.deepEqual([spots[0].mx, spots[0].my, spots[0].x, spots[0].y], [6, 1, 6, 2], "đứng phía Nam của máy");
  assert.deepEqual(freeCellNear(w, 3, 1, 3), [2, 0]);
});

test("cờ gió / đèn hiệu: neo theo hướng bến (yaw = −dir·π/2); nhịp đèn ≤ 1 Hz, tia hàn ≤ 2,5 Hz, mềm; giảm chuyển động đứng; bậc thấp giảm", () => {
  assert.deepEqual(beaconOffset(0).map((v) => +v.toFixed(4)), [...BEACON_LOCAL]);
  const o1 = beaconOffset(1);
  // quay −π/2 quanh Y: (x, z) = (0,37; −0,37) → (0,37; 0,37)
  assert.ok(Math.abs(o1[0] - 0.37) < 1e-9 && Math.abs(o1[2] - 0.37) < 1e-9, `${o1}`);
  const peaks = (f: (t: number) => number) => {
    let n = 0;
    let maxStep = 0;
    const dt = 1 / 240;
    for (let t = dt; t < 10 - dt; t += dt) {
      const a = f(t - dt);
      const b = f(t);
      const c = f(t + dt);
      if (b > a && b >= c) n++;
      maxStep = Math.max(maxStep, Math.abs(b - a));
    }
    return { n, maxStep };
  };
  const bp = peaks((t) => beaconPulse(t, 0.3, false));
  assert.ok(bp.n <= 10, `đèn hiệu ${bp.n} đỉnh / 10 s`);
  assert.ok(bp.maxStep < 0.05, "đèn hiệu đổi mềm");
  const wf = peaks((t) => weldFlicker(t, 1.7, false));
  assert.ok(wf.n <= 25, `tia hàn ${wf.n} đỉnh / 10 s`);
  assert.ok(wf.maxStep < 0.1, "tia hàn đổi mềm");
  assert.equal(beaconPulse(1, 0, true), beaconPulse(7.3, 0.5, true), "giảm chuyển động: sáng đứng");
  assert.equal(weldFlicker(2, 0, true), 0);
  const lo = crewBudget("low");
  const mid = crewBudget("mid");
  assert.ok(lo.workers < mid.workers && lo.pennants < mid.pennants && !lo.wave && mid.wave);
});

test("mặt cao su: aBelt khớp factoryGeo (thẳng u = x + 0,5; cua u = 10 + góc); lật cua giữ aBelt, đảo thứ tự tam giác + dấu z", () => {
  assert.deepEqual(beltUv(false, -0.5, -BELT_RUBBER_W / 2), [0, 0]);
  assert.deepEqual(beltUv(false, 0.5, BELT_RUBBER_W / 2), [1, 1]);
  const [u0, v0] = beltUv(true, -0.5, 0); // vào ở mép Tây, giữa làn
  assert.ok(Math.abs(u0 - 10) < 1e-9 && Math.abs(v0 - 0.5) < 1e-9);
  const [u1] = beltUv(true, 0, 0.5); // ra ở mép Nam
  assert.ok(Math.abs(u1 - 11) < 1e-9);
  // lưới giả: gốc mẫu + lá cao su + lá khung
  const root = new THREE.Group();
  root.name = "beltCurve";
  const sc = new THREE.Group();
  sc.add(root);
  const quad = (name: string, y: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, y, 0, -0.2, y, 0.2, -0.5, y, 0.4], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2]);
    const m = new THREE.Mesh(g);
    m.name = name;
    root.add(m);
  };
  quad("beltCurve_belt", 0.1);
  quad("beltCurve_body", 0.15);
  const g = extractBelt(sc, "beltCurve", true)!;
  const ab = g.getAttribute("aBelt");
  assert.ok(ab.getX(0) >= 10 && ab.getX(3) === -1, "cao su có tham số, khung = −1");
  const m = mirrorZ(g);
  assert.equal(m.getAttribute("position").getZ(1), -g.getAttribute("position").getZ(1));
  assert.deepEqual(Array.from(m.index!.array).slice(0, 3), [0, 2, 1]);
  assert.equal(m.getAttribute("aBelt").getX(1), ab.getX(1));
});

const dir = "public/world/factory";

test("models.json lượt 5: kho / bộ chia / bến / tay gắp dựng lại — hợp đồng cũ giữ nguyên, decal trim, băng Blender, ngân sách", (t) => {
  if (!fs.existsSync(`${dir}/models.json`)) return t.skip("chưa có models.json");
  const man = JSON.parse(fs.readFileSync(`${dir}/models.json`, "utf8"));
  if (!man.models.beltStraight) return t.skip("models.json chưa có lượt 5");
  const keep: Record<string, string[]> = {
    inserter: ["yawPivot", "elbow", "jawL", "jawR"],
    longInserter: ["yawPivot", "boomSlide", "jawL", "jawR"],
    splitter: ["selector"],
    chest: ["fillGauge", "outFlap"],
    sink: ["scanBlade", "flag"],
  };
  for (const [id, ch] of Object.entries(keep)) {
    const md = man.models[id];
    for (const c of ch) assert.ok(md.channels[c], `${id}.${c}`);
    assert.ok(md.tris.lod0 <= md.budget.lod0 && md.tris.lod1 <= md.budget.lod1, `${id} ${JSON.stringify(md.tris)}`);
    assert.ok(Object.keys(md.pivots).length <= 7 && Object.keys(md.channels).length <= 4, `${id} pivot / kênh`);
    assert.ok(md.leaves[`${id}_led`], `${id}: lá LED`);
  }
  // Blender +Y → three −Z: kênh kẹp đổi dấu khi xuất (độ mở vẫn 0,025)
  assert.deepEqual(man.models.inserter.channels.jawL.range.map(Math.abs).sort(), [0, 0.025]);
  assert.deepEqual(man.models.inserter.anchors.handAnchor.pos, [0.68, 0.25, 0]);
  assert.deepEqual(man.models.chest.channels.fillGauge.range, [0, 0.62]);
  for (const r of ["rollL", "rollF", "rollR"]) assert.equal(man.models.splitter.channels[r].kind, "rot", r);
  for (const id of ["inserter", "longInserter", "splitter", "chest", "sink"])
    assert.equal(man.models[id].leaves[`${id}_tdecal`]?.material, "decal_trim", `${id}: decal trim`);
  assert.deepEqual(man.models.sink.anchors.beaconAnchor.pos, [...BEACON_LOCAL], "neo đèn hiệu khớp factoryCrew");
  assert.ok(man.models.beltStraight.leaves.beltStraight_belt && man.models.beltCurve.leaves.beltCurve_belt, "lá cao su");
  assert.equal(man.textures.trim_atlas, "tex/trim_atlas.webp");
  assert.equal(man.trimCells.n01, 8);
  // đạo cụ (factory-props.py) vẫn còn sau khi dựng lại máy
  assert.ok(Object.values(man.models as Record<string, { family: string }>).filter((m) => m.family === "props").length >= 20, "giữ đạo cụ");
});

test("GLB thật lượt 5: băng Blender thay bản gần của 3 họ băng (khung + cao su có aBelt), decal trim cờ TRIM, kẹp mở / đóng theo trạng thái", async (t) => {
  if (!fs.existsSync(`${dir}/models.json`) || !fs.existsSync(`${dir}/factory_infra.glb`)) return t.skip("chưa có GLB");
  const man = JSON.parse(fs.readFileSync(`${dir}/models.json`, "utf8"));
  if (!man.models.beltStraight) return t.skip("models.json chưa có lượt 5");
  (globalThis as Record<string, unknown>).self ??= globalThis;
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const scenes: THREE.Object3D[] = [];
  for (const f of [man.files.machines, man.files.infra]) {
    const buf = fs.readFileSync(`${dir}/${f}`);
    scenes.push((await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "")).scene);
  }
  const set = buildModelSet(man, scenes);
  assert.ok(set.belts, "có băng Blender");
  for (const k of ["s", "l", "r"] as const) {
    const g = set.belts![k];
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    assert.ok(bb.min.x >= -0.51 && bb.max.x <= 0.51 && bb.min.z >= -0.51 && bb.max.z <= 0.51 && bb.min.y > -0.01 && bb.max.y < 0.2, `${k} bbox ${bb.min.toArray()} ${bb.max.toArray()}`);
    const ab = g.getAttribute("aBelt");
    let rub = 0;
    for (let i = 0; i < ab.count; i++)
      if (ab.getX(i) >= 0) {
        rub++;
        assert.ok(Math.abs(g.getAttribute("position").getY(i) - 0.1) < 0.003, "mặt cao su ở y = 0,1");
        assert.ok(ab.getY(i) > -0.02 && ab.getY(i) < 1.02, `v ${ab.getY(i)}`);
      }
    assert.ok(rub >= 4, `${k}: có mặt cao su`);
  }
  // decal trim → cờ TRIM có UV
  const ins = set.fams.inserter;
  const meta = ins.near.getAttribute("aMeta");
  let trim = 0;
  for (let i = 0; i < meta.count; i++) if (meta.getY(i) === FLAG.TRIM) trim++;
  assert.ok(trim >= 4, "tay gắp có decal trim");
  // kẹp: nghỉ mở, đang gắp (giữa chu kỳ) đóng, bị chặn đóng
  const jaw = ins.slots.find((s) => s.name === "jawL")!;
  const open = (st: "idle" | "working" | "blocked", p: number) => Math.abs(poseValue(jaw, st, p, 0, false) ?? NaN);
  assert.equal(open("idle", 0), 0.025);
  assert.equal(open("working", 0.3), 0);
  assert.equal(open("blocked", 0), 0);
  // FactoryRender: bản gần của họ băng dùng hình Blender (có lá cao su), bỏ mẫu → quay về thủ tục
  Object.assign(RCFG, { chunk: 16, near: 15, far: 11, cull: true, lod: true });
  const W = 8;
  const H = 8;
  const s: RenderSrc = { W, H, grid: new Map(), frame: null, frameAt: 0, tickDur: 50, entIx: new Map(), stats: null, layout: null };
  const e: MirrorEnt = { id: 1, kind: KIND.BELT, dir: 0, x: 3, y: 3, p0: 0, p1: 0, locked: false, entry: 0, seg: -1 };
  s.grid.set(3 * W + 3, e);
  const r = new FactoryRender(s);
  const nearOf = () => {
    let g: THREE.BufferGeometry | null = null;
    r.group.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (m.isInstancedMesh && !g && m.parent?.name === "perf:belts") g = m.geometry;
    });
    return g as unknown as THREE.BufferGeometry;
  };
  const proc = nearOf();
  r.setModels(set);
  const blend = nearOf();
  assert.notEqual(blend, proc);
  assert.equal(blend.getAttribute("position"), set.belts!.s.getAttribute("position"), "chung thuộc tính với ModelSet");
  r.setModels(null);
  assert.equal(nearOf(), proc, "bỏ mẫu → thủ tục");
  r.dispose();
});
