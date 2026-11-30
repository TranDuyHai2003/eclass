/**
 * Hiển thị Bến Bình Lưu giai đoạn 1 (docs/ai-reviews/factory-map/PLAN.md §2.3): đất gộp, hình LOD xa, lô theo chunk + LOD.
 * Chạy trong Node (three không cần WebGL để dựng hình / ma trận).
 */
import fs from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { ITEM, KIND } from "../../lib/world/factory/defs";
import { ITEM_STRIDE, type FrameMsg } from "../../lib/world/factory/host";
import { beltCurveGeo, beltFarGeo, beltStraightGeo, famFarGeo, famGeo, landMergedGeo, type FamKey } from "../../components/world/factory/factoryGeo";
import { BLINK_HZ, FAMS, FAMS2, FactoryRender, RCFG, SC, SC_BADGE, blinkK, statusCode, type RenderSrc } from "../../components/world/factory/factoryRender";
import {
  FLAG,
  MODEL_OF,
  ROLE_NAMES,
  buildModelSet,
  extractModel,
  islandColors,
  keyAt,
  parseSpin,
  partXf,
  poseDynamic,
  poseValue,
  type ChannelDef,
  type Slot,
} from "../../components/world/factory/factoryModels";
import type { MirrorEnt } from "../../components/world/factory/factoryState";

const tri = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

test("đất gộp: mặt trên phủ đúng các ô đất, vách đúng mép đất / nước, pháp tuyến quay ra ngoài", () => {
  for (const seed of [1, 7, 42]) {
    const W = 13;
    const H = 9;
    const r = rng(seed);
    const land = new Uint8Array(W * H).map(() => (r() < 0.8 ? 1 : 0));
    const g = landMergedGeo(W, H, land, "#cfe3a0", "#a77f5c");
    const p = g.attributes.position;
    const n = g.attributes.normal;
    let topArea = 0;
    let wallLen = 0;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const cr = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1);
      c.fromBufferAttribute(p, i + 2);
      cr.subVectors(b, a).cross(c.clone().sub(a));
      const nn = new THREE.Vector3().fromBufferAttribute(n, i);
      // thứ tự đỉnh khớp pháp tuyến (mặt trước quay ra ngoài)
      assert.ok(cr.dot(nn) > 0, `tam giác ${i / 3} quay ngược`);
      const area = cr.length() / 2;
      const cx = (a.x + b.x + c.x) / 3 + W / 2;
      const cz = (a.z + b.z + c.z) / 3 + H / 2;
      if (nn.y > 0.5) {
        topArea += area;
        // trọng tâm nằm trên ô đất (hình chữ nhật chỉ gồm ô đất)
        assert.equal(land[Math.floor(cz) * W + Math.floor(cx)], 1);
      } else {
        wallLen += area / 0.7;
        // vách hướng ra ô nước / ngoài lưới
        const ox = Math.floor(cx + nn.x * 0.5);
        const oz = Math.floor(cz + nn.z * 0.5);
        const out = ox < 0 || oz < 0 || ox >= W || oz >= H || !land[oz * W + ox];
        assert.ok(out, "vách giữa hai ô đất");
      }
    }
    let cells = 0;
    let edges = 0;
    const isL = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && land[y * W + x] === 1;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (!isL(x, y)) continue;
        cells++;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!isL(x + dx, y + dy)) edges++;
      }
    assert.ok(Math.abs(topArea - cells) < 1e-3, `diện tích mặt trên ${topArea} ≠ ${cells} ô`);
    assert.ok(Math.abs(wallLen - edges) < 1e-3, `chiều dài vách ${wallLen} ≠ ${edges} cạnh`);
    // ít tam giác hơn hẳn hộp từng ô (12 tam giác / ô)
    assert.ok(tri(g) < cells * 12 * 0.5);
    g.dispose();
  }
  // đảo chữ nhật kín: 1 hình chữ nhật + 4 vách = 10 tam giác bất kể cỡ
  const full = landMergedGeo(144, 149, new Uint8Array(144 * 149).fill(1), "#fff", "#000");
  assert.equal(tri(full), 10);
});

test("LOD xa rẻ hơn nhiều so với hình gần (công trình, băng)", () => {
  let sn = 0;
  let sf = 0;
  // họ A1d (FAMS2) chỉ có mẫu Blender — hình thủ tục của chúng là hình mượn / rỗng, không thuộc phép so này
  for (const k of FAMS.filter((f) => !(FAMS2 as string[]).includes(f)) as FamKey[]) {
    const n = tri(famGeo(k));
    const f = tri(famFarGeo(k));
    assert.ok(f * 2 <= n, `${k}: xa ${f} vs gần ${n}`);
    sn += n;
    sf += f;
  }
  assert.ok(sf * 4 <= sn, `tổng xa ${sf} vs gần ${sn}`);
  assert.ok(tri(beltFarGeo("s")) <= 6);
  assert.ok(tri(beltFarGeo("s")) * 8 <= tri(beltStraightGeo()));
  for (const k of ["l", "r"] as const) assert.ok(tri(beltFarGeo(k)) * 4 <= tri(beltCurveGeo(k === "l")));
  // cua trái xa = gương của cua phải xa (cùng quy ước với bản gần)
  const zs = (g: THREE.BufferGeometry) => {
    const b = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);
    return [b.min.z, b.max.z];
  };
  const [l0, l1] = zs(beltFarGeo("l"));
  const [r0, r1] = zs(beltFarGeo("r"));
  assert.ok(Math.abs(l0 + r1) < 1e-6 && Math.abs(l1 + r0) < 1e-6);
  const [nl0] = zs(beltCurveGeo(true));
  assert.ok(Math.abs(nl0 - l0) < 0.05, "cua trái xa cùng phía với cua trái gần");
});

// ───────────── lô theo chunk + LOD ─────────────

function src(W: number, H: number): RenderSrc {
  return { W, H, grid: new Map(), frame: null, frameAt: 0, tickDur: 50, entIx: new Map(), stats: null };
}
let nextId = 0;
function put(s: RenderSrc, x: number, y: number, kind: number, dir = 0, p0 = 0) {
  const e: MirrorEnt = { id: nextId++, kind, dir, x, y, p0, p1: 0, locked: false, entry: dir, seg: -1 };
  s.grid.set(y * s.W + x, e);
  return e;
}
/** máy quay nhìn xuống chéo như CameraRig (pitch 0,98) */
function camAt(tx: number, tz: number, dist: number) {
  const c = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 1000);
  const h = dist * Math.cos(0.98);
  c.position.set(tx, dist * Math.sin(0.98), tz + h);
  c.lookAt(tx, 0, tz);
  c.updateMatrixWorld();
  return c;
}
const drawn = (r: FactoryRender) => r.info.near + r.info.far;

test("chunk + LOD: đủ bản sao khi thấy hết; cắt khung nhìn; xa ↔ gần có trễ; số lô không đổi theo cỡ bản đồ", () => {
  Object.assign(RCFG, { chunk: 16, near: 15, far: 11, cull: true, lod: true });
  const W = 96;
  const H = 64;
  const s = src(W, H);
  // băng khắp bản đồ + một máy mỗi 8 ô
  let belts = 0;
  let mach = 0;
  for (let y = 1; y < H; y += 3)
    for (let x = 0; x < W; x++) {
      if (x % 8 === 4) {
        put(s, x, y, KIND.MACHINE, 0, 0);
        mach++;
      } else {
        put(s, x, y, KIND.BELT, 0);
        belts++;
      }
    }
  const r = new FactoryRender(s);
  r.setLayout();
  const meshes = () => {
    let n = 0;
    r.group.traverse((o) => void ((o as THREE.Mesh).isMesh && n++));
    return n;
  };
  const lots = meshes();
  // toàn cảnh, xa: mọi thứ thấy được, tất cả ở LOD xa
  r.update(camAt(0, 0, 140), 720, 0, true);
  assert.equal(r.info.visChunks, r.info.chunks);
  assert.equal(drawn(r), belts + mach + mach /* đèn */);
  assert.equal(r.info.near, 0);
  // phóng sát một góc: ít chunk hơn, phần thấy được ở LOD gần
  r.update(camAt(-W / 2 + 8, -H / 2 + 8, 10), 720, 0, true);
  assert.ok(r.info.visChunks < r.info.chunks / 2, `thấy ${r.info.visChunks}/${r.info.chunks}`);
  assert.ok(r.info.nearChunks >= 1);
  assert.ok(drawn(r) < (belts + mach * 2) / 2);
  // trễ: giữa hai ngưỡng thì giữ mức cũ (xa vẫn xa, gần vẫn gần)
  Object.assign(RCFG, { near: 60, far: 4 });
  const k = 720 / (2 * Math.tan(THREE.MathUtils.degToRad(22.5)));
  r.update(camAt(0, 0, 400), 720, 0, true); // < 4 px / ô → xa hết
  assert.equal(r.info.nearChunks, 0);
  r.update(camAt(0, 0, k / 15), 720, 0, true); // ~15 px / ô: giữa hai ngưỡng
  assert.equal(r.info.nearChunks, 0, "xa không nhảy lên gần khi chưa vượt ngưỡng trên");
  r.update(camAt(0, 0, 6), 720, 0, true); // rất gần → gần
  assert.ok(r.info.nearChunks > 0);
  const nearIds = r.info.nearChunks;
  r.update(camAt(0, 0, k / 15), 720, 0, true);
  assert.ok(r.info.nearChunks >= nearIds, "gần không rớt xuống xa khi chưa dưới ngưỡng dưới");
  Object.assign(RCFG, { near: 15, far: 11 });
  // số lô (InstancedMesh + món) cố định — không theo số chunk
  const s2 = src(W * 4, H * 4);
  for (let y = 1; y < H * 4; y += 3) for (let x = 0; x < W * 4; x++) put(s2, x, y, KIND.BELT, 0);
  const r2 = new FactoryRender(s2);
  r2.setLayout();
  r2.update(camAt(0, 0, 500), 720, 0, true);
  let lots2 = 0;
  r2.group.traverse((o) => void ((o as THREE.Mesh).isMesh && lots2++));
  assert.equal(lots2, lots);
  r.dispose();
  r2.dispose();
});

test("dựng lại theo chunk: đổi một ô chỉ dựng lại chunk chứa ô đó; lớp Quan sát tô màu theo đoạn", () => {
  Object.assign(RCFG, { chunk: 16, near: 15, far: 11, cull: true, lod: true });
  const s = src(64, 64);
  const es: MirrorEnt[] = [];
  for (let x = 0; x < 64; x++) es.push(put(s, x, 10, KIND.BELT, 0));
  const r = new FactoryRender(s);
  r.setLayout();
  assert.equal(r.info.rebuiltChunks, 16);
  r.setLayout();
  assert.equal(r.info.rebuiltChunks, 0);
  // xoay một ô ở chunk (2, 0)
  es[40].dir = 1;
  r.setLayout();
  assert.equal(r.info.rebuiltChunks, 1);
  // gỡ hẳn: chunk đó phải được dồn lại (không còn bản sao cũ)
  s.grid.delete(10 * 64 + 40);
  r.setLayout();
  r.update(camAt(0, 0, 200), 720, 0, true);
  assert.equal(drawn(r), 63);
  // lớp Quan sát: đoạn 0 dồn (đỏ)
  for (const e of s.grid.values()) e.seg = 0;
  s.stats = { t: "stats", tick: 0, sinks: [], segs: new Float32Array([0, 2, 4]), util: [], items: 0, lost: 0 };
  r.setColors(true);
  r.update(camAt(0, 0, 200), 720, 0, true);
  const meshes: THREE.InstancedMesh[] = [];
  r.group.traverse((o) => void ((o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).count > 0 && meshes.push(o as THREE.InstancedMesh)));
  const belt = meshes.find((m) => m.instanceColor && m.count === 63)!;
  assert.ok(belt, "lô băng đang vẽ");
  const red = new THREE.Color("#ff8f7d");
  assert.ok(Math.abs(belt.instanceColor!.array[0] - red.r) < 1e-6 && Math.abs(belt.instanceColor!.array[1] - red.g) < 1e-6);
  r.setColors(false);
  r.update(camAt(0, 0, 200), 720, 0, true);
  assert.equal(belt.instanceColor!.array[0], 1);
  r.dispose();
});

test("món: nội suy, bỏ món ở chunk khuất, chunk xa → một lô màu", () => {
  Object.assign(RCFG, { chunk: 16, near: 15, far: 11, cull: true, lod: true });
  const W = 128;
  const H = 32;
  const s = src(W, H);
  for (let x = 0; x < W; x++) put(s, x, 5, KIND.BELT, 0);
  const n = W;
  const items = new Float32Array(n * ITEM_STRIDE);
  for (let i = 0; i < n; i++) items.set([i + 0.5, 5.5, i + 0.25, 5.5, ITEM.CRATE], i * ITEM_STRIDE);
  s.frame = { t: "frame", tick: 1, speed: 5, n, items, ents: new Float32Array(4), nEnts: 0, tickMs: 0, work: 0, measure: -1 } as FrameMsg;
  const r = new FactoryRender(s);
  r.setLayout();
  // ~6 px / ô (dưới ngưỡng LOD xa, trên ngưỡng bỏ món 3 px thiết bị) → mọi món ở lô xa
  r.update(camAt(0, 0, 150), 720, 0, true);
  assert.equal(r.info.itemsNear + r.info.itemsFar, n);
  assert.equal(r.info.itemsFar, n);
  // ~2,2 px / ô: món < 1 px → bỏ hẳn (RCFG.dots, theo px THIẾT BỊ); cùng khoảng cách ở DPR 2 thì vẫn vẽ
  r.update(camAt(0, 0, 400), 720, 0, true);
  assert.equal(r.info.itemsNear + r.info.itemsFar, 0);
  r.update(camAt(0, 0, 400), 720, 0, true, 2);
  assert.equal(r.info.itemsFar, n);
  // sát mép tây: món phía đông bị cắt, món gần ở LOD gần
  r.update(camAt(-W / 2 + 6, -H / 2 + 5, 8), 720, 0, true);
  assert.ok(r.info.itemsNear > 0);
  assert.ok(r.info.itemsNear + r.info.itemsFar < n);
  // tốc độ > 2 → không nội suy: vị trí = tick hiện tại (x − W/2)
  const offs: Float32Array[] = [];
  r.group.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined;
    if (g?.isInstancedBufferGeometry && g.instanceCount > 0 && !g.getAttribute("aCol")) offs.push(g.getAttribute("aOff").array as Float32Array);
  });
  assert.equal(offs.length, 1);
  assert.equal(offs[0][0], 0.5 - W / 2);
  r.dispose();
});

// ───────────── model Blender: trích hình GLB → họ, toán animation ─────────────

/** lá lưới kiểu GLB đã lượng tử: POSITION Int16 + ma trận lá mang hệ số giải lượng tử (như scripts/glb-meshopt.mjs --lit) */
function qLeaf(name: string, pts: number[][], at: [number, number, number], role: number, mat = "fac_paint") {
  const q = 1 / 4096;
  const pos = new Int16Array(pts.flatMap((p) => p.map((v) => Math.round(v / q))));
  const nor = new Int8Array(pts.flatMap(() => [0, 127, 0]));
  const col = new Uint16Array(pts.flatMap(() => [0.2, 0.4, 0.6, role].map((v) => Math.round(v * 65535))));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute("color", new THREE.BufferAttribute(col, 4, true));
  g.setIndex(pts.map((_, i) => i));
  const m = new THREE.Mesh(g, Object.assign(new THREE.MeshStandardMaterial(), { name: mat }));
  m.name = name;
  m.position.set(...at);
  m.scale.setScalar(q);
  return m;
}
const tri3 = (s: number) => [
  [-s, 0, -s],
  [s, 0, -s],
  [0, s, s],
];
/** cây giống factory_machines.glb: gốc "m" (thân + đèn), pivot m_arm (quay y) → m_hand (trượt x) → m_jaw (co z); LOD1 cạnh gốc */
function synthModel() {
  const scene = new THREE.Group();
  const root = new THREE.Object3D();
  root.name = "m";
  scene.add(root);
  root.add(qLeaf("m_body", tri3(0.4), [0, 0.3, 0], 0.875));
  root.add(qLeaf("m_glow", tri3(0.05), [0.3, 0.8, 0.2], 0.375, "glow_status"));
  const arm = new THREE.Object3D();
  arm.name = "m_arm";
  arm.position.set(0.2, 0.6, 0);
  root.add(arm);
  arm.add(qLeaf("m_arm_m", tri3(0.2), [0.1, 0.05, 0], 0.75));
  const hand = new THREE.Object3D();
  hand.name = "m_hand";
  hand.position.set(0.3, 0.1, 0);
  hand.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.3); // quaternion nghỉ khác đơn vị
  arm.add(hand);
  hand.add(qLeaf("m_hand_m", tri3(0.1), [0.05, 0, 0.02], 0.5));
  const jaw = new THREE.Object3D();
  jaw.name = "m_jaw";
  jaw.position.set(0.1, -0.1, 0);
  hand.add(jaw);
  jaw.add(qLeaf("m_jaw_m", tri3(0.05), [0, -0.02, 0.01], 1));
  const lod = qLeaf("m_LOD1", [...tri3(0.4), ...tri3(0.05).map((p) => [p[0] + 0.3, p[1] + 0.5, p[2]])], [0, 0.3, 0], 0.875);
  // đỉnh 3–5 của LOD1 = vai trò status (đèn)
  const c = lod.geometry.getAttribute("color") as THREE.BufferAttribute;
  for (let i = 3; i < 6; i++) c.setW(i, 0.375);
  scene.add(lod);
  const def = {
    root: "m",
    lod1: "m_LOD1",
    leaves: { m_glow: { kind: "glow", parent: "m" } },
    pivots: {
      arm: { node: "m_arm", parent: "m" },
      jaw: { node: "m_jaw", parent: "m_hand" },
      hand: { node: "m_hand", parent: "m_arm" },
    },
    channels: {
      arm: {
        node: "m_arm",
        kind: "rot" as const,
        axis: "y" as const,
        range: [0, 3.1416] as [number, number],
        poses: {
          idle: 3.1416,
          working: [
            [0, 3.1416],
            [0.5, 0],
            [1, 3.1416],
          ] as [number, number][],
          blocked: 0,
        },
      },
      hand: { node: "m_hand", kind: "pos" as const, axis: "x" as const, range: [0, 0.4] as [number, number], poses: { idle: 0.1, working: "fill" } },
      jaw: { node: "m_jaw", kind: "scale" as const, axis: "z" as const, range: [0.2, 1] as [number, number], poses: { idle: 1, noPower: "freeze" } },
    },
  };
  return { scene, root, arm, hand, jaw, def };
}
const MAN = {
  roles: { fixed: 1, housing: 0.875, panel: 0.75, wood: 0.625, stone: 0.5, status: 0.375 },
  islands: {
    binhLuu: { housing: "#345E58", panel: "#E8DDC5", wood: "#80604A", stone: "#8D99A2", status: "#7CF0C4" },
    eoBacDa: { housing: "#526574", panel: "#E8E0D2", wood: "#6E5644", stone: "#84929E", status: "#7CF0C4" },
  },
};

test("model GLB → họ: giải lượng tử trước khi nhân ma trận, bộ phận theo pivot, đèn / LOD1 / màu đảo", () => {
  const { scene, def } = synthModel();
  const md = extractModel(scene, "m", [def], MAN)!;
  assert.ok(md);
  // 5 lá × 3 đỉnh; LOD1 6 đỉnh
  assert.equal(md.near.attributes.position.count, 15);
  assert.equal(md.far.attributes.position.count, 6);
  // bộ phận: cha trước con (arm 1, hand 2, jaw 3); bảng cha
  assert.deepEqual(md.parts.names, ["", "m_arm", "m_hand", "m_jaw"]);
  assert.deepEqual([md.parts.pk[1 * 4], md.parts.pk[2 * 4], md.parts.pk[3 * 4]], [0, 1, 2]);
  // kênh: kiểu (rot 2, scale 3) + trục (y 1, z 2)
  assert.deepEqual([md.parts.pk[1 * 4 + 1], md.parts.pk[1 * 4 + 2]], [2, 1]);
  assert.deepEqual([md.parts.pk[3 * 4 + 1], md.parts.pk[3 * 4 + 2]], [3, 2]);
  const P = md.near.attributes.position;
  const M = md.near.getAttribute("aMeta");
  // thân: đỉnh 0 = (−0,4; 0; −0,4) + (0; 0,3; 0) — KHÔNG bị làm tròn về 0
  assert.ok(Math.abs(P.getX(0) + 0.4) < 1e-3 && Math.abs(P.getY(0) - 0.3) < 1e-3, `thân ${P.getX(0)},${P.getY(0)}`);
  const flags = Array.from({ length: P.count }, (_, i) => M.getY(i));
  const parts = Array.from({ length: P.count }, (_, i) => M.getX(i));
  assert.equal(flags.filter((f) => f === FLAG.GLOW).length, 3);
  assert.deepEqual([...new Set(parts)].sort(), [0, 1, 2, 3]);
  // LOD1: đỉnh vai trò status → cờ đèn
  const FM = md.far.getAttribute("aMeta");
  assert.deepEqual(
    Array.from({ length: 6 }, (_, i) => FM.getY(i)),
    [0, 0, 0, 1, 1, 1],
  );
  // đỉnh cao nhất của LOD1 (đặt huy hiệu)
  assert.ok(md.top > 0.8 && md.top < 0.9, `top ${md.top}`);
  // đổi đảo: housing nhân tỉ lệ (tuyến tính), fixed giữ nguyên
  const eo = islandColors(md.roles.baseNear, md.roles.near, MAN, "eoBacDa");
  const ri = (r: string) => ROLE_NAMES.indexOf(r as (typeof ROLE_NAMES)[number]);
  const iH = md.roles.near.indexOf(ri("housing"));
  const iF = md.roles.near.indexOf(ri("fixed"));
  const a = new THREE.Color("#345E58");
  const b = new THREE.Color("#526574");
  assert.ok(Math.abs(eo[iH * 3] - md.roles.baseNear[iH * 3] * (b.r / a.r)) < 1e-5);
  assert.equal(eo[iF * 3], md.roles.baseNear[iF * 3]);
});

test("model GLB: phép biến đổi bộ phận (bản CPU của shader) khớp cây Object3D đang chuyển động", () => {
  const { scene, root, arm, hand, jaw, def } = synthModel();
  const md = extractModel(scene, "m", [def], MAN)!;
  const restQ = arm.quaternion.clone();
  const restP = hand.position.clone();
  const r = rng(5);
  for (let it = 0; it < 20; it++) {
    const anim = [r() * 6 - 3, r() * 0.4, 0.2 + r() * 0.8, 0];
    // cây thật: arm quay quanh y (trục local), hand trượt x (theo cha), jaw co theo z
    arm.quaternion.copy(restQ).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), anim[0]));
    hand.position.copy(restP).add(new THREE.Vector3(anim[1], 0, 0));
    jaw.scale.set(1, 1, anim[2]);
    scene.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    // đỉnh mong đợi theo đúng thứ tự trích (traverse của gốc)
    const want: THREE.Vector3[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) want.push(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(m.matrixWorld).applyMatrix4(inv));
    });
    const P = md.near.attributes.position;
    const M = md.near.getAttribute("aMeta");
    for (let i = 0; i < P.count; i++) {
      const got = partXf(md.parts, anim, M.getX(i), new THREE.Vector3(P.getX(i), P.getY(i), P.getZ(i)));
      assert.ok(got.distanceTo(want[i]) < 1e-3, `đỉnh ${i} (bộ phận ${M.getX(i)}): ${got.toArray()} ≠ ${want[i].toArray()}`);
    }
  }
});

test("tư thế theo trạng thái: key pose, fill, freeze, quay, giảm chuyển động; mã trạng thái + nhấp nháy an toàn", () => {
  const ram: [number, number][] = [
    [0, 0],
    [0.12, -0.04],
    [0.5, -0.3],
    [0.62, -0.3],
    [0.9, 0.03],
    [1, 0],
  ];
  assert.equal(keyAt(ram, -1), 0);
  assert.equal(keyAt(ram, 0.56), -0.3);
  assert.ok(Math.abs(keyAt(ram, 0.31) - -0.17) < 1e-9);
  assert.equal(keyAt(ram, 2), 0);
  assert.ok(Math.abs(parseSpin("spin 1 vòng / 0,29 s")! - 1 / 0.29) < 1e-9);
  assert.equal(parseSpin("spin 0,15–0,8 vòng/s theo mức tải"), 0.15);
  assert.equal(parseSpin("spin 0,15 vòng/s"), 0.15);
  const slot = (ch: object, spin: Record<string, number> = {}): Slot => ({ name: "c", ch: { node: "n", kind: "pos", axis: "y", range: [0, 0.62], poses: {}, ...ch } as ChannelDef, rest: 0, spin });
  const sRam = slot({ poses: { idle: 0, working: ram, blocked: 0, noPower: "freeze" } });
  assert.equal(poseValue(sRam, "working", 0.5, 0, false), -0.3);
  assert.equal(poseValue(sRam, "working", 0.1, 0, true), -0.3, "giảm chuyển động: tư thế cố định giữa chu kỳ");
  assert.equal(poseValue(sRam, "noPower", 0.3, 0, false), null, "mất điện: giữ nguyên");
  assert.equal(poseValue(sRam, "blocked", 0.3, 0, false), 0);
  assert.ok(poseDynamic(sRam, "working", false) && !poseDynamic(sRam, "working", true) && !poseDynamic(sRam, "idle", false));
  const fill = slot({ poses: { idle: "fill", working: "fill" } });
  assert.ok(Math.abs(poseValue(fill, "idle", 0.5, 0, false)! - 0.31) < 1e-9);
  const sel = slot({ kind: "rot", poses: { idle: "hold", L: 1.5708, F: 0, R: -1.5708, working: "lane" } });
  assert.equal(poseValue(sel, "working", 0, 0, false, "R"), -1.5708);
  assert.equal(poseValue(sel, "idle", 0, 0, false), null);
  const spin = slot({ kind: "rot", poses: { idle: "spin 0,25 vòng/s" } }, { idle: 0.25 });
  assert.ok(Math.abs(poseValue(spin, "idle", 0, 1, false)! - Math.PI / 2) < 1e-9);
  assert.equal(poseValue(spin, "idle", 0, 1, true), null, "giảm chuyển động: không quay");
  // trạng thái: máy tắc đầu ra (tiến độ 1) ≠ mất điện giữa mẻ (tiến độ < 1); mỗi trạng thái xấu có HÌNH huy hiệu riêng
  assert.equal(statusCode(KIND.MACHINE, 2, 1), SC.BLOCK);
  assert.equal(statusCode(KIND.MACHINE, 2, 0.4), SC.NOPOW);
  assert.equal(statusCode(KIND.MACHINE, 0, 0), SC.STARVE);
  assert.equal(statusCode(KIND.SPLIT, 0, 0), SC.NEUTRAL);
  assert.equal(statusCode(KIND.SPLIT, 2, 0), SC.IDLE, "bộ chia giữ món vì phía sau dồn = chờ, không đỏ");
  const bad = [SC.BLOCK, SC.NOPOW, SC.STARVE].map((c) => SC_BADGE[c]);
  assert.ok(bad.every((b) => b >= 0) && new Set(bad).size === 3);
  // nhấp nháy: ≤ 3 Hz, độ sáng giữ ≥ 0,65 (tương phản thấp)
  assert.ok(BLINK_HZ <= 3);
  let lo = 1;
  let hi = 0;
  for (let t = 0; t < 2; t += 0.01) {
    lo = Math.min(lo, blinkK(t));
    hi = Math.max(hi, blinkK(t));
  }
  assert.ok(lo >= 0.64 && hi <= 1.0001);
});

test("model GLB thật: mọi họ trích được, nằm gọn trong ô, cổng ra ở +x; lắp vào lô (kênh theo trạng thái, đèn, huy hiệu, quay về thủ tục)", async (t) => {
  const dir = "public/world/factory";
  if (!fs.existsSync(`${dir}/models.json`) || !fs.existsSync(`${dir}/factory_machines.glb`)) return t.skip("chưa có GLB");
  (globalThis as Record<string, unknown>).self ??= globalThis;
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
  const man = JSON.parse(fs.readFileSync(`${dir}/models.json`, "utf8"));
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const scenes: THREE.Object3D[] = [];
  for (const f of [man.files.machines, man.files.infra]) {
    const buf = fs.readFileSync(`${dir}/${f}`);
    scenes.push((await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "")).scene);
  }
  const set = buildModelSet(man, scenes);
  for (const k of FAMS) assert.ok(set.fams[k], `thiếu họ ${k}`);
  for (const k of FAMS) {
    const md = set.fams[k];
    const ids = MODEL_OF[k];
    // tam giác LOD1 = manifest (+ 8 nếu thêm bát diện đèn); LOD0 = manifest (+ mặt sau của lá cây hai mặt)
    const want1 = ids.reduce((s, i) => s + man.models[i].tris.lod1, 0);
    const want0 = ids.reduce((s, i) => s + man.models[i].tris.lod0, 0);
    assert.ok(tri(md.far) === want1 || tri(md.far) === want1 + 8, `${k} LOD1 ${tri(md.far)} vs ${want1}`);
    assert.ok(tri(md.near) >= want0 && tri(md.near) <= want0 + 12, `${k} LOD0 ${tri(md.near)} vs ${want0}`);
    // nằm gọn trong ô ở tư thế nghỉ, không chìm dưới mặt đất (miệng hầm: lòng hầm xuống −0,4); tay gắp với sang ô bên (bỏ qua)
    const bb = md.far.boundingBox!;
    const ok = k.endsWith("nserter") || bb.min.x >= -0.53 && bb.max.x <= 0.53 && bb.min.z >= -0.53 && bb.max.z <= 0.53 && bb.min.y > (k === "tunnel" || k === "tunnelExit" ? -0.5 : -0.05);
    assert.ok(ok, `${k} bbox ${bb.min.toArray()} ${bb.max.toArray()}`);
    const ports = man.models[ids[0]].ports ?? {};
    const out = ports.port_out ?? ports.port_F;
    // miệng ra hầm dựng cùng khung với miệng vào (cửa ở −x), renderer quay 180° (yawEnt)
    if (out && k !== "tunnel" && k !== "tunnelExit" && k !== "bridgeHead") assert.deepEqual(out.pos, [0.5, 0.1, 0], `${k} cổng ra`);
    // có đèn trạng thái ở bản gần (trừ mẫu không có đèn)
    const glow = (g: THREE.BufferGeometry) => Array.from({ length: g.attributes.position.count }, (_, i) => g.getAttribute("aMeta").getY(i)).includes(1);
    if (["crateSrc", "sandSrc", "press", "assemble", "split", "chest", "sink", "inserter", "fuser"].includes(k)) assert.ok(glow(md.near) && glow(md.far), `${k} thiếu đèn`);
  }
  // lắp vào lô: một lò ép đang chạy giữa mẻ + một máy lắp chờ nguyên liệu
  Object.assign(RCFG, { chunk: 16, near: 15, far: 11, cull: true, lod: true });
  const s = src(16, 16);
  const press = put(s, 4, 4, KIND.MACHINE, 0, 0);
  const asm = put(s, 6, 4, KIND.MACHINE, 0, 1);
  s.frame = { t: "frame", tick: 1, speed: 1, n: 0, items: new Float32Array(5), ents: new Float32Array([press.id, 1, 0.5, 0, asm.id, 0, 0, 0]), nEnts: 2, tickMs: 0, work: 0, measure: -1 } as FrameMsg;
  s.frameAt = -1e9;
  s.entIx.set(press.id, 0).set(asm.id, 4);
  const r = new FactoryRender(s);
  r.setModels(set);
  r.setLayout();
  r.update(camAt(0, 0, 8), 720, 0, false);
  assert.equal(r.info.near, 2, "không còn đèn rời");
  const meshes: THREE.InstancedMesh[] = [];
  r.group.traverse((o) => void ((o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).count > 0 && meshes.push(o as THREE.InstancedMesh)));
  assert.equal(meshes.length, 2);
  const pm = meshes.find((m) => m.geometry.index!.count / 3 === tri(set.fams.press.near))!;
  assert.ok(pm, "lô lò ép gần");
  const ram = set.fams.press.slots.findIndex((x) => x.name === "ram");
  const an = pm.geometry.getAttribute("aAnim").array as Float32Array;
  assert.ok(Math.abs(an[ram] - -0.3) < 1e-6, `ram ${an[ram]}`);
  // đèn lò ép = xanh (đang chạy); máy lắp chờ nguyên liệu → một huy hiệu
  assert.ok(pm.instanceColor!.array[1] > pm.instanceColor!.array[0]);
  assert.equal(r.info.badges, 1);
  // tắt model → về hình thủ tục + đèn rời (2 máy + 2 đèn)
  r.setModels(null);
  r.update(camAt(0, 0, 8), 720, 0, false);
  assert.equal(r.info.near, 4);
  r.dispose();
});
