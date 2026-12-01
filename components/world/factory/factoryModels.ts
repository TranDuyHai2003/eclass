"use client";
/**
 * Model Blender của Bến Bình Lưu (giai đoạn 1 — docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 1 — model" / "lắp model").
 * public/world/factory/{factory_machines,factory_infra}.glb + models.json → mỗi mẫu thành:
 *  • `near` (LOD0): MỘT hình gộp gồm thân tĩnh + mọi bộ phận động + đèn glow + decal. Mỗi đỉnh mang `aMeta = (bộ phận, cờ)`:
 *    bộ phận 0 = thân (không động), 1…7 = pivot (đỉnh tính trong hệ toạ độ của pivot); cờ 0 sơn · 1 đèn · 2 decal · 3 lá.
 *    Shader (modelMaterial) dựng lại chuỗi pivot từ bảng hằng số (vị trí / quaternion nghỉ, cha, kiểu kênh, trục, ô) + thuộc tính
 *    theo bản sao `aAnim` (≤ 4 giá trị kênh) → cả máy có bộ phận chuyển động vẫn là MỘT lệnh vẽ instancing cho mọi bản sao.
 *  • `far` (LOD1): lưới tĩnh tư thế nghỉ; đỉnh vai trò `status` thành đèn (cờ 1) để LOD xa vẫn đọc được trạng thái.
 *  • đèn trạng thái = các đỉnh cờ 1: màu = instanceColor của bản sao (HDR, phát sáng), không còn quả cầu đèn bay riêng.
 * Màu đỉnh: RGB = bảng Bến Bình Lưu (tuyến tính), A = MÃ VAI TRÒ (không phải độ trong) → đổi đảo (Eo Bậc Đá) bằng tỉ lệ theo vai trò.
 * Lá lưới GLB mang ma trận giải lượng tử: đọc POSITION / NORMAL qua getX (ra số thực) RỒI mới nhân ma trận — không applyMatrix4 trên
 * mảng nguyên (làm tròn về 0).
 * Tải không qua Suspense, dùng chung cả phiên; lỗi (chưa có trên CDN, mạng hỏng, không giải được meshopt) → caller giữ hình thủ tục.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { worldAsset } from "@/lib/world/avatars";
import { GRADIENT } from "../fx/shaders";
import { hybridToon, lookU } from "./factoryLook";

// ───────────── manifest ─────────────

export type Pose = number | string | [number, number][];
export interface ChannelDef {
  node: string;
  kind: "pos" | "rot" | "scale";
  axis: "x" | "y" | "z";
  range: [number, number];
  poses: Record<string, Pose>;
}
export interface ManifestModel {
  root: string;
  lod1?: string;
  sizeCells?: { w: number; d: number; h: number };
  leaves?: Record<string, { kind: string; parent: string; material?: string }>;
  pivots?: Record<string, { node: string; parent: string }>;
  ports?: Record<string, { pos: [number, number, number]; dir: string }>;
  anchors?: Record<string, { pos: [number, number, number] }>;
  channels?: Record<string, ChannelDef>;
}
export interface Manifest {
  files: { machines: string; infra: string };
  roles: Record<string, number>;
  islands: Record<string, Record<string, string>>;
  textures?: Record<string, string>;
  models: Record<string, ManifestModel>;
}

export const FACTORY_DIR = "factory";
export const ISLAND_BASE = "binhLuu";
/** số bộ phận tối đa mỗi mẫu (0 = thân) — khớp kích thước mảng uniform trong shader */
export const MAX_PARTS = 8;
/** số kênh animation tối đa mỗi mẫu (aAnim là vec4) */
export const MAX_SLOTS = 4;
/** A1d: EMIT = tự phát sáng theo màu đỉnh (lửa trong lò, kính nóng) — không theo trạng thái, ẩn / hiện bằng kênh scale */
export const FLAG = { PAINT: 0, GLOW: 1, DECAL: 2, LEAF: 3, EMIT: 4, TRIM: 5 } as const;
/** decal nằm sát mặt sơn: đẩy ra theo pháp tuyến (thay polygonOffset — cùng một vật liệu với thân) */
const DECAL_LIFT = 0.004;

export type StateName = "idle" | "working" | "blocked" | "noPower";

/** bảng bộ phận (uniform): vị trí nghỉ (so với cha), quaternion nghỉ, [cha, kiểu kênh 0 không · 1 pos · 2 rot · 3 scale, trục, ô] */
export interface PartTable {
  n: number;
  restP: Float32Array;
  restQ: Float32Array;
  pk: Float32Array;
  names: string[];
}
export interface Slot {
  name: string;
  ch: ChannelDef;
  /** giá trị khi chưa có trạng thái (tư thế nghỉ) */
  rest: number;
  /** tốc độ quay (vòng / s, có dấu) theo trạng thái — kênh "spin …" */
  spin: Partial<Record<StateName, number>>;
}
export interface FactoryModel {
  id: string;
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  parts: PartTable;
  slots: Slot[];
  /** đỉnh cao nhất (ô) — huy hiệu trạng thái đặt trên đó */
  top: number;
  /** vai trò theo đỉnh (chỉ số trong ROLE_NAMES) + màu gốc → đổi đảo */
  roles: { near: Uint8Array; far: Uint8Array; baseNear: Float32Array; baseFar: Float32Array };
}

// ───────────── tư thế ─────────────

/** nội suy key pose [[t, v]…] (tuyến tính, kẹp hai đầu) */
export function keyAt(keys: [number, number][], t: number): number {
  if (!keys.length) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (t <= t1) {
      const [t0, v0] = keys[i - 1];
      return t1 > t0 ? v0 + ((v1 - v0) * (t - t0)) / (t1 - t0) : v1;
    }
  }
  return keys[keys.length - 1][1];
}

const num = (s: string) => parseFloat(s.replace(",", "."));
/** "spin 0,15 vòng/s" → 0,15 · "spin 1 vòng / 0,29 s" → 3,45 · khác → undefined */
export function parseSpin(s: string): number | undefined {
  let m = /spin\s*([\d.,]+)\s*vòng\s*\/\s*([\d.,]+)\s*s/i.exec(s);
  if (m) return num(m[1]) / Math.max(1e-3, num(m[2]));
  m = /spin\s*([\d.,]+)/i.exec(s);
  if (m) return num(m[1]);
  return undefined;
}

const STATES: StateName[] = ["idle", "working", "blocked", "noPower"];
function mkSlot(name: string, ch: ChannelDef, all: Record<string, ChannelDef>): Slot {
  const idle = ch.poses.idle;
  const rest = typeof idle === "number" ? idle : ch.kind === "scale" ? 1 : 0;
  const sign = ch.range && ch.range[1] <= 0 && ch.range[0] < 0 ? -1 : 1;
  const spin: Slot["spin"] = {};
  for (const st of STATES) {
    const p = ch.poses[st];
    if (typeof p !== "string") continue;
    // "spin = rotor × 1,5" → theo kênh khác
    const ref = /spin\s*=\s*(\w+)\s*[×x*]\s*([\d.,]+)/i.exec(p);
    if (ref && all[ref[1]]) {
      const rp = all[ref[1]].poses[st] ?? all[ref[1]].poses.idle;
      const r = typeof rp === "string" ? parseSpin(rp) : undefined;
      if (r !== undefined) spin[st] = r * num(ref[2]) * sign;
      continue;
    }
    const r = parseSpin(p);
    if (r !== undefined) spin[st] = r * sign;
  }
  return { name, ch, rest, spin };
}

/**
 * Giá trị một kênh theo trạng thái + tiến độ chu kỳ p (0…1) + đồng hồ t (s).
 * calm (giảm chuyển động): không chuyển động liên tục — tư thế cố định theo trạng thái (đang chạy = khung giữa chu kỳ, không quay).
 * Trả null = giữ nguyên giá trị hiện có ("freeze" / "hold" / "stop" / mô tả không hiểu).
 */
export function poseValue(s: Slot, state: StateName, p: number, t: number, calm: boolean, lane?: "L" | "F" | "R"): number | null {
  const ch = s.ch;
  let pose = ch.poses[state];
  if (pose === undefined) pose = ch.poses.idle;
  if (pose === undefined) return s.rest;
  if (typeof pose === "number") return pose;
  if (Array.isArray(pose)) return keyAt(pose, calm ? 0.5 : p);
  if (pose === "fill") return ch.range[0] + (ch.range[1] - ch.range[0]) * Math.min(1, Math.max(0, p));
  if (pose === "lane") {
    const v = ch.poses[lane ?? "F"];
    return typeof v === "number" ? v : null;
  }
  const r = s.spin[state];
  if (r !== undefined) return calm ? null : ((t * r) % 1) * Math.PI * 2;
  return null;
}

/** tư thế có đổi theo thời gian / tiến độ không (không → bỏ qua cập nhật khi trạng thái không đổi) */
export function poseDynamic(s: Slot, state: StateName, calm: boolean): boolean {
  if (calm) return false;
  const pose = s.ch.poses[state] ?? s.ch.poses.idle;
  return Array.isArray(pose) || pose === "fill" || s.spin[state] !== undefined;
}

// ───────────── phép biến đổi bộ phận (bản CPU, khớp từng bước với GLSL trong modelMaterial) ─────────────

const _q = new THREE.Quaternion();
function rotAxis(v: THREE.Vector3, ax: number, c: number, s: number) {
  const { x, y, z } = v;
  if (ax === 0) v.set(x, y * c - z * s, y * s + z * c);
  else if (ax === 1) v.set(x * c + z * s, y, -x * s + z * c);
  else v.set(x * c - y * s, x * s + y * c, z);
}
/** đỉnh p (+ pháp tuyến n) của bộ phận `part` (toạ độ pivot) → toạ độ gốc mẫu, với giá trị kênh `anim` */
export function partXf(parts: PartTable, anim: ArrayLike<number>, part: number, p: THREE.Vector3, n?: THREE.Vector3) {
  let i = part;
  for (let k = 0; k < 4 && i > 0; k++) {
    const kind = Math.round(parts.pk[i * 4 + 1]);
    const ax = Math.round(parts.pk[i * 4 + 2]);
    const a = anim[Math.round(parts.pk[i * 4 + 3])] ?? 0;
    let ox = 0;
    let oy = 0;
    let oz = 0;
    if (kind === 1) {
      if (ax === 0) ox = a;
      else if (ax === 1) oy = a;
      else oz = a;
    } else if (kind === 2) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      rotAxis(p, ax, c, s);
      if (n) rotAxis(n, ax, c, s);
    } else if (kind === 3) {
      p.setComponent(ax, p.getComponent(ax) * a);
      if (n) n.setComponent(ax, n.getComponent(ax) / Math.max(Math.abs(a), 1e-3));
    }
    _q.fromArray(parts.restQ, i * 4);
    p.applyQuaternion(_q);
    p.x += parts.restP[i * 3] + ox;
    p.y += parts.restP[i * 3 + 1] + oy;
    p.z += parts.restP[i * 3 + 2] + oz;
    if (n) n.applyQuaternion(_q);
    i = Math.round(parts.pk[i * 4]);
  }
  n?.normalize();
  return p;
}

// ───────────── trích hình từ cây GLB ─────────────

const AX: Record<string, number> = { x: 0, y: 1, z: 2 };
const KINDN: Record<string, number> = { pos: 1, rot: 2, scale: 3 };
export const ROLE_NAMES = ["fixed", "housing", "panel", "wood", "stone", "status"] as const;

function roleIndex(alpha: number, roles: Record<string, number>) {
  let best = 0;
  let bd = 1e9;
  ROLE_NAMES.forEach((r, i) => {
    const v = roles[r];
    if (v === undefined) return;
    const d = Math.abs(v - alpha);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

class Acc {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  role: number[] = [];
  meta: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  get count() {
    return this.pos.length / 3;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aMeta", new THREE.Float32BufferAttribute(this.meta, 2));
    g.setAttribute("aUv2", new THREE.Float32BufferAttribute(this.uv, 2));
    // vai trò vật liệu theo đỉnh (ROLE_NAMES) → độ nhám / độ bóng của toon lai (factoryLook.hybridToon)
    g.setAttribute("aRole", new THREE.Float32BufferAttribute(this.role, 1));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m3 = new THREE.Matrix3();
/** thêm một lá lưới (toạ độ lá → toạ độ chủ qua m) vào bộ gộp */
function emit(acc: Acc, geo: THREE.BufferGeometry, m: THREE.Matrix4, part: number, flag: number, roles: Record<string, number>, flagOf?: (role: number) => number) {
  const P = geo.getAttribute("position") as THREE.BufferAttribute;
  const N = geo.getAttribute("normal") as THREE.BufferAttribute | undefined;
  const C = geo.getAttribute("color") as THREE.BufferAttribute | undefined;
  const U = geo.getAttribute("uv") as THREE.BufferAttribute | undefined;
  _m3.getNormalMatrix(m);
  const base = acc.count;
  for (let i = 0; i < P.count; i++) {
    // getX = giá trị THỰC (đã giải chuẩn hoá) → rồi mới nhân ma trận lá (gồm hệ số giải lượng tử)
    _p.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(m);
    if (N) _n.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(_m3).normalize();
    else _n.set(0, 1, 0);
    if (flag === FLAG.DECAL || flag === FLAG.TRIM) _p.addScaledVector(_n, DECAL_LIFT);
    acc.pos.push(_p.x, _p.y, _p.z);
    acc.nor.push(_n.x, _n.y, _n.z);
    const r = C ? roleIndex(C.itemSize > 3 ? C.getW(i) : 1, roles) : 0;
    acc.col.push(C ? C.getX(i) : 1, C ? C.getY(i) : 1, C ? C.getZ(i) : 1);
    acc.role.push(r);
    acc.meta.push(part, flagOf ? flagOf(r) : flag);
    if (U && (flag === FLAG.DECAL || flag === FLAG.LEAF || flag === FLAG.TRIM)) acc.uv.push(U.getX(i), U.getY(i));
    else acc.uv.push(-1, -1);
  }
  const I = geo.index;
  const n = I ? I.count : P.count;
  const tri = (k: number) => (I ? I.getX(k) : k);
  for (let k = 0; k < n; k++) acc.idx.push(base + tri(k));
  // lá: hai mặt (thay DoubleSide — cùng vật liệu với thân): chép đỉnh, lật pháp tuyến, đảo thứ tự
  if (flag === FLAG.LEAF) {
    const b2 = acc.count;
    const cnt = P.count;
    for (let i = 0; i < cnt; i++) {
      const j = base + i;
      acc.pos.push(acc.pos[j * 3], acc.pos[j * 3 + 1], acc.pos[j * 3 + 2]);
      acc.nor.push(-acc.nor[j * 3], -acc.nor[j * 3 + 1], -acc.nor[j * 3 + 2]);
      acc.col.push(acc.col[j * 3], acc.col[j * 3 + 1], acc.col[j * 3 + 2]);
      acc.role.push(acc.role[j]);
      acc.meta.push(acc.meta[j * 2], acc.meta[j * 2 + 1]);
      acc.uv.push(acc.uv[j * 2], acc.uv[j * 2 + 1]);
    }
    for (let k = 0; k < n; k += 3) acc.idx.push(b2 + tri(k), b2 + tri(k + 2), b2 + tri(k + 1));
  }
}

const leafFlag = (kind: string | undefined, mat: string | undefined) => {
  const k = kind ?? "";
  const m = mat ?? "";
  if (k === "emit" || m.includes("emit")) return FLAG.EMIT;
  // art lượt 2: decal số hiệu / ký hiệu từ atlas trim (vật liệu decal_trim — xét TRƯỚC "decal")
  if (k === "tdecal" || m.includes("trim")) return FLAG.TRIM;
  if (k === "glow" || m.includes("glow")) return FLAG.GLOW;
  if (k === "decal" || m.includes("decal")) return FLAG.DECAL;
  if (k === "leaf" || m.includes("leaf")) return FLAG.LEAF;
  return FLAG.PAINT;
};

/**
 * Trích MỘT họ hình từ cây GLB (đã nạp): defs[0] = mẫu gốc (pivot + kênh), defs[1…] = lớp phủ (vd. tay lọc phủ lên tay gắp) — pivot
 * của lớp phủ ghép vào pivot cùng hậu tố của mẫu gốc (filterInserter_yawPivot → inserter_yawPivot).
 * Trả null nếu thiếu node gốc. Thuần (không WebGL) → test được bằng cây Object3D tự dựng.
 */
export function extractModel(scene: THREE.Object3D, id: string, defs: ManifestModel[], man: Pick<Manifest, "roles">): FactoryModel | null {
  const base = defs[0];
  scene.updateMatrixWorld(true);
  const root = scene.getObjectByName(base.root);
  if (!root) return null;
  const roles = man.roles;
  // bộ phận: cha trước con
  const piv = new Map<string, { node: string; parent: string }>();
  for (const p of Object.values(base.pivots ?? {})) piv.set(p.node, p);
  const order: string[] = [];
  const visit = (n: string, depth = 0) => {
    if (order.includes(n) || depth > 8) return;
    const par = piv.get(n)?.parent;
    if (par && piv.has(par)) visit(par, depth + 1);
    order.push(n);
  };
  for (const n of piv.keys()) visit(n);
  if (order.length + 1 > MAX_PARTS) throw new Error(`${id}: ${order.length} bộ phận > ${MAX_PARTS - 1}`);
  const partOf = new Map<string, number>(order.map((n, i) => [n, i + 1]));
  const chans = Object.entries(base.channels ?? {}).filter(([, c]) => partOf.has(c.node));
  if (chans.length > MAX_SLOTS) throw new Error(`${id}: ${chans.length} kênh > ${MAX_SLOTS}`);
  const slots = chans.map(([name, c]) => mkSlot(name, c, base.channels!));
  const parts: PartTable = {
    n: order.length + 1,
    restP: new Float32Array(MAX_PARTS * 3),
    restQ: new Float32Array(MAX_PARTS * 4),
    pk: new Float32Array(MAX_PARTS * 4),
    names: ["", ...order],
  };
  for (let i = 0; i < MAX_PARTS; i++) parts.restQ[i * 4 + 3] = 1;
  const rel = new THREE.Matrix4();
  const pp = new THREE.Vector3();
  const pq = new THREE.Quaternion();
  const ps = new THREE.Vector3();
  order.forEach((name, k) => {
    const i = k + 1;
    const node = scene.getObjectByName(name);
    const parName = piv.get(name)!.parent;
    const parent = partOf.has(parName) ? scene.getObjectByName(parName) : root;
    if (node && parent) {
      rel.copy(parent.matrixWorld).invert().multiply(node.matrixWorld).decompose(pp, pq, ps);
      pp.toArray(parts.restP, i * 3);
      pq.toArray(parts.restQ, i * 4);
    }
    const ci = chans.findIndex(([, c]) => c.node === name);
    const c = ci >= 0 ? chans[ci][1] : null;
    parts.pk.set([partOf.get(parName) ?? 0, c ? KINDN[c.kind] ?? 0 : 0, c ? AX[c.axis] ?? 1 : 1, Math.max(0, ci)], i * 4);
  });

  const near = new Acc();
  const far = new Acc();
  // đỉnh của đèn trạng thái (lá glow KHÔNG phải dải LED `*_led` của A1c) — chỗ đặt bát diện đèn xa
  const lampSpans: [number, number][] = [];
  const m = new THREE.Matrix4();
  const suffix = (n: string, r: string) => (n.startsWith(r + "_") ? n.slice(r.length + 1) : n);
  for (const def of defs) {
    const r = scene.getObjectByName(def.root);
    if (!r) continue;
    const isBase = def === base;
    // pivot của lớp phủ → bộ phận mẫu gốc cùng hậu tố
    const ownerOf = (o: THREE.Object3D): [number, THREE.Object3D] => {
      for (let a: THREE.Object3D | null = o.parent; a && a !== r; a = a.parent) {
        const nm = isBase ? a.name : `${base.root}_${suffix(a.name, def.root)}`;
        const i = partOf.get(nm);
        if (i) return [i, a];
      }
      return [0, r];
    };
    r.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const leaf = def.leaves?.[mesh.name];
      const mat = (mesh.material as THREE.Material | undefined)?.name;
      const [part, owner] = ownerOf(mesh);
      m.copy(owner.matrixWorld).invert().multiply(mesh.matrixWorld);
      const flag = leafFlag(leaf?.kind, mat);
      const n0 = near.count;
      emit(near, mesh.geometry, m, part, flag, roles);
      if (flag === FLAG.GLOW && !mesh.name.endsWith("_led")) lampSpans.push([n0, near.count]);
    });
    const l1 = def.lod1 ? scene.getObjectByName(def.lod1) : undefined;
    if (l1)
      l1.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        m.copy(r.matrixWorld).invert().multiply(mesh.matrixWorld);
        // LOD1: một vật liệu, đèn = vai trò status → cờ đèn
        emit(far, mesh.geometry, m, 0, FLAG.PAINT, roles, (ri) => (ROLE_NAMES[ri] === "status" ? FLAG.GLOW : FLAG.PAINT));
      });
  }
  if (!near.count) return null;
  // LOD1 phần lớn không giữ đỉnh vai trò status → thêm một bát diện (8 tam giác) ở chỗ đèn của LOD0 (tư thế nghỉ), to hơn chút
  // để từ xa vẫn đọc được trạng thái (như đèn xa cũ)
  if (far.count && !far.meta.some((v, i) => i % 2 === 1 && v === FLAG.GLOW)) {
    const rest = slots.map((s) => s.rest);
    const bb = new THREE.Box3();
    for (const [a, z] of lampSpans)
      for (let i = a; i < z; i++)
        if (near.meta[i * 2 + 1] === FLAG.GLOW) bb.expandByPoint(partXf(parts, rest, near.meta[i * 2], _p.set(near.pos[i * 3], near.pos[i * 3 + 1], near.pos[i * 3 + 2])));
    if (!bb.isEmpty()) {
      const c = bb.getCenter(new THREE.Vector3());
      const sz = bb.getSize(new THREE.Vector3());
      const r = Math.max(0.07, Math.max(sz.x, sz.y, sz.z) * 0.75);
      const oct = new THREE.OctahedronGeometry(r, 0).translate(c.x, c.y, c.z);
      const ri = ROLE_NAMES.indexOf("status");
      emit(far, oct, new THREE.Matrix4(), 0, FLAG.GLOW, roles);
      for (let i = far.role.length - oct.attributes.position.count; i < far.role.length; i++) far.role[i] = ri;
      oct.dispose();
    }
  }
  const nearG = near.build();
  const farG = far.count ? far.build() : nearG;
  const top = (far.count ? farG : nearG).boundingBox!.max.y;
  return {
    id,
    near: nearG,
    far: farG,
    parts,
    slots,
    top,
    roles: {
      near: Uint8Array.from(near.role),
      far: Uint8Array.from(far.count ? far.role : near.role),
      baseNear: Float32Array.from(near.col),
      baseFar: Float32Array.from(far.count ? far.col : near.col),
    },
  };
}

/** màu đỉnh cho đảo `island`: rgb × đảo[vai trò] / Bến Bình Lưu[vai trò] (fixed giữ nguyên; tỉ lệ theo màu tuyến tính) */
export function islandColors(base: Float32Array, roles: Uint8Array, man: Pick<Manifest, "islands">, island: string): Float32Array {
  const out = Float32Array.from(base);
  const a = man.islands[ISLAND_BASE];
  const b = man.islands[island];
  if (!a || !b || island === ISLAND_BASE) return out;
  const ratio = ROLE_NAMES.map((r) => {
    if (r === "fixed" || !a[r] || !b[r]) return [1, 1, 1];
    const ca = new THREE.Color(a[r]);
    const cb = new THREE.Color(b[r]);
    return [cb.r / Math.max(1e-4, ca.r), cb.g / Math.max(1e-4, ca.g), cb.b / Math.max(1e-4, ca.b)];
  });
  for (let i = 0; i < roles.length; i++) {
    const k = ratio[roles[i]] ?? [1, 1, 1];
    out[i * 3] *= k[0];
    out[i * 3 + 1] *= k[1];
    out[i * 3 + 2] *= k[2];
  }
  return out;
}

/** đặt màu đảo cho một mẫu (đổi tại chỗ thuộc tính color của near / far) */
export function applyIsland(md: FactoryModel, man: Pick<Manifest, "islands">, island: string) {
  for (const [g, roles, base] of [
    [md.near, md.roles.near, md.roles.baseNear],
    [md.far, md.roles.far, md.roles.baseFar],
  ] as const) {
    const c = g.getAttribute("color") as THREE.BufferAttribute;
    (c.array as Float32Array).set(islandColors(base, roles, man, island));
    c.needsUpdate = true;
    if (g === md.far && md.far === md.near) break;
  }
}

/**
 * Họ hình → mẫu (danh sách: gốc + lớp phủ). Họ của cảnh (factoryRender FAMS) tra ở đây; thêm loại công trình mới chỉ cần một dòng.
 */
export const MODEL_OF: Record<string, string[]> = {
  crateSrc: ["crateSrc"],
  sandSrc: ["sandSrc"],
  press: ["press"],
  assemble: ["assembler"],
  split: ["splitter"],
  chest: ["chest"],
  sink: ["sink"],
  fuser: ["fuser"],
  inserter: ["inserter"],
  filterInserter: ["inserter", "filterInserter"],
  longInserter: ["longInserter"],
  tunnel: ["tunnel"],
  bridgeHead: ["bridgeHead"],
  bridgeSpan: ["bridgeSpan"],
  windStation: ["windStation"],
  waterWheel: ["waterWheel"],
  pole: ["pole"],
  terraceWall: ["terraceWall"],
  terraceWallOuter: ["terraceWallOuter"],
  terraceWallInner: ["terraceWallInner"],
  mooringReeds: ["mooringReeds"],
  crack: ["cracker"],
  tunnelExit: ["tunnelExit"],
  // A1d: lưu chất / mạch / lò mẻ / tái chế / máy khoan (factoryRender.FAMS2)
  pipeO: ["pipeO"],
  pipeI: ["pipeI"],
  pipeL: ["pipeL"],
  pipeT: ["pipeT"],
  pipeX: ["pipeX"],
  tank: ["tank"],
  pump: ["pump"],
  intake: ["intake"],
  valve: ["valve"],
  sensor: ["sensor"],
  gate: ["gate"],
  kiln: ["kiln"],
  dryRack: ["dryRack"],
  dryer: ["dryer"],
  burner: ["burner"],
  recycler: ["recycler"],
  drill: ["drill"],
  oreSand: ["oreSand"],
  oreShell: ["oreShell"],
};

// ───────────── băng tải Blender (art lượt 2) ─────────────

/** bề rộng mặt cao su (khớp factoryGeo.RUBBER_W và BELT_W của scripts/factory-models.py) */
export const BELT_RUBBER_W = 0.76;
export interface BeltGeos {
  s: THREE.BufferGeometry;
  l: THREE.BufferGeometry;
  r: THREE.BufferGeometry;
}

/**
 * aBelt của một điểm trên mặt cao su (toạ độ ô, three) — y hệt factoryGeo: thẳng u = x + 0,5; cua (rẽ phải, tâm (−0,5; +0,5))
 * u = 10 + góc / (π/2); v = vị trí ngang 0…1.
 */
export function beltUv(curve: boolean, x: number, z: number): [number, number] {
  if (!curve) return [x + 0.5, (z + BELT_RUBBER_W / 2) / BELT_RUBBER_W];
  const dx = x + 0.5;
  const dz = 0.5 - z;
  return [10 + Math.atan2(dx, dz) / (Math.PI / 2), (Math.hypot(dx, dz) - (0.5 - BELT_RUBBER_W / 2)) / BELT_RUBBER_W];
}

/** gộp lưới của mẫu băng `id` (thân + lá `_belt`) về toạ độ gốc mẫu: position, normal, color (RGB), aBelt (−1 = khung) */
export function extractBelt(scene: THREE.Object3D, id: string, curve: boolean): THREE.BufferGeometry | null {
  const root = scene.getObjectByName(id);
  if (!root) return null;
  scene.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const bu: number[] = [];
  const idx: number[] = [];
  const m = new THREE.Matrix4();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    m.multiplyMatrices(inv, mesh.matrixWorld);
    _m3.getNormalMatrix(m);
    const g = mesh.geometry;
    const P = g.getAttribute("position") as THREE.BufferAttribute;
    const N = g.getAttribute("normal") as THREE.BufferAttribute | undefined;
    const C = g.getAttribute("color") as THREE.BufferAttribute | undefined;
    const rubber = mesh.name.endsWith("_belt");
    const base = pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      _p.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(m);
      if (N) _n.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(_m3).normalize();
      else _n.set(0, 1, 0);
      pos.push(_p.x, _p.y, _p.z);
      nor.push(_n.x, _n.y, _n.z);
      col.push(C ? C.getX(i) : 1, C ? C.getY(i) : 1, C ? C.getZ(i) : 1);
      if (rubber) bu.push(...beltUv(curve, _p.x, _p.z));
      else bu.push(-1, 0);
    }
    const I = g.index;
    const n = I ? I.count : P.count;
    for (let k = 0; k < n; k++) idx.push(base + (I ? I.getX(k) : k));
  });
  if (!pos.length) return null;
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute("aBelt", new THREE.Float32BufferAttribute(bu, 2));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

/** lật trục z (cua phải → cua trái): đổi dấu z của vị trí + pháp tuyến, đảo thứ tự tam giác; aBelt giữ nguyên (cùng tham số dọc cung) */
export function mirrorZ(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.clone();
  const p = out.getAttribute("position") as THREE.BufferAttribute;
  const n = out.getAttribute("normal") as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    p.setZ(i, -p.getZ(i));
    n.setZ(i, -n.getZ(i));
  }
  const a = out.index!.array as Uint16Array | Uint32Array;
  for (let k = 0; k < a.length; k += 3) {
    const t = a[k + 1];
    a[k + 1] = a[k + 2];
    a[k + 2] = t;
  }
  out.computeBoundingSphere();
  return out;
}

/** bộ băng từ các cây GLB (null nếu thiếu mẫu) */
export function extractBelts(scenes: THREE.Object3D[]): BeltGeos | null {
  const find = (id: string) => scenes.find((sc) => sc.getObjectByName(id));
  const ss = find("beltStraight");
  const sc = find("beltCurve");
  if (!ss || !sc) return null;
  const st = extractBelt(ss, "beltStraight", false);
  const r = extractBelt(sc, "beltCurve", true);
  if (!st || !r) return null;
  return { s: st, r, l: mirrorZ(r) };
}

export interface ModelSet {
  man: Manifest;
  fams: Record<string, FactoryModel>;
  island: string;
  /** art lượt 2: băng tải Blender (bản gần) — thẳng / cua trái / cua phải; thiếu → giữ hình thủ tục factoryGeo */
  belts?: BeltGeos | null;
}

/** dựng bộ họ hình từ các cây GLB đã nạp (thuần — test được) */
export function buildModelSet(man: Manifest, scenes: THREE.Object3D[], island = ISLAND_BASE): ModelSet {
  const fams: Record<string, FactoryModel> = {};
  for (const [fam, ids] of Object.entries(MODEL_OF)) {
    const defs = ids.map((i) => man.models[i]).filter(Boolean);
    if (defs.length !== ids.length) continue;
    const sc = scenes.find((s) => s.getObjectByName(defs[0].root));
    if (!sc) continue;
    try {
      const md = extractModel(sc, fam, defs, man);
      if (md) fams[fam] = md;
    } catch (e) {
      console.warn("[factory] bỏ mẫu", fam, e);
    }
  }
  const set: ModelSet = { man, fams, island: ISLAND_BASE, belts: null };
  try {
    set.belts = extractBelts(scenes);
  } catch (e) {
    console.warn("[factory] bỏ băng Blender", e);
  }
  if (island !== ISLAND_BASE) setIsland(set, island);
  return set;
}
export function setIsland(set: ModelSet, island: string) {
  if (set.island === island) return;
  set.island = island;
  for (const md of Object.values(set.fams)) applyIsland(md, set.man, island);
}

// ───────────── vật liệu ─────────────

/** uniform dùng chung (texture nạp sau, tắt được) */
export const modelU = {
  uDecal: { value: null as THREE.Texture | null },
  uLeaf: { value: null as THREE.Texture | null },
  uGrain: { value: null as THREE.Texture | null },
  uDecalOn: { value: 0 },
  uLeafOn: { value: 0 },
  /** độ hạt sơn (0 = tắt) — chỉ thấy khi phóng gần (xa thì mipmap về trung tính) */
  uGrainK: { value: 0 },
  /** cường độ đèn trạng thái (HDR) */
  uGlow: { value: 1.25 },
  /** cường độ lá EMIT (lửa / kính nóng, HDR — bloom bắt nhẹ) */
  uEmit: { value: 2.2 },
  /**
   * A1d: texture chi tiết tấm ốp vẽ tay (Codex — đường ghép tấm, đinh tán, mép sơn mòn, vết xước; xám trung tính lát liền) chiếu phẳng
   * theo pháp tuyến như hạt sơn → điều biến màu sơn (0 = tắt). Xa thì mipmap về xám 50 % = không đổi màu.
   */
  uPanel: { value: null as THREE.Texture | null },
  uPanelK: { value: 0 },
  /**
   * art lượt 2: atlas trim vẽ tay (Codex) `tex/trim_atlas.webp` 4×4 ô 256²: hàng 0 = kim loại sơn mòn mép · thép trần chải · lưới thép
   * sàn · thép chống trượt; hàng 1 = cao su băng · sọc cảnh báo; hàng 2–3 = decal số hiệu / ký hiệu (cờ TRIM, qua UV). Ô vân chiếu phẳng
   * theo pháp tuyến (như tấm ốp) và chọn theo vai trò + màu đỉnh: sơn (panel / housing / màu nhấn) → sơn mòn; thép xám → thép chải;
   * thép tối mặt ngửa (bệ, sàn máy) → lưới thép; tối mặt đứng → thép chải nhạt. 0 lệnh vẽ, 0 UV mới; mờ dần theo cỡ điểm ảnh.
   */
  uTrim: { value: null as THREE.Texture | null },
  uTrimOn: { value: 0 },
  uTrimK: { value: 0 },
  /**
   * lượt "Sống động": dùng thêm hai ô atlas trim còn trống — ô 5 "sọc cảnh báo" thay ảnh dải cảnh báo cũ của decal_atlas (ô 2) bằng
   * sọc vẽ tay lát theo chiều dài dải; ô 3 "chống trượt" cho mặt NGỬA thép tối vừa (tấm mặt bệ `darkLt`, sàn cầu) — thép rất tối giữ lưới.
   * 0 = như art lượt 2 (móc so sánh).
   */
  uTrim2: { value: 1 },
  /** đêm 0…1 (dùng chung uniform với sàn / trời — factoryLook.lookU.uNight): cửa sổ kính sáng ấm */
  uNight: lookU.uNight,
};
export const GRAIN_K = 0.14;
/** độ đậm texture tấm ốp (A1d) */
export const PANEL_K = 0.55;
/** độ đậm vân trim (art lượt 2) — khi có trim thì tấm ốp A1d giảm còn TRIM_PANEL_K để không chồng hai lớp vân */
export const TRIM_K = 0.75;
export const TRIM_PANEL_K = 0.2;

/**
 * Chọn + đọc ô vân của atlas trim (4×4, ô 256²): trả hệ số nhân màu (quanh 1). textureGrad theo toạ độ CHƯA fract → mipmap đúng, không
 * đường nối ở mép ô lát; lùi 1,5 % mép ô (tránh lấn ô bên ở mip thấp); mờ về 1 khi một ô lát < ~24 điểm ảnh (xa: không lấp lánh, không
 * đổi màu). Ô: 0 sơn mòn · 1 thép chải · 2 lưới thép · 3 chống trượt.
 */
export const TRIM_GLSL = /* glsl */ `
vec3 facTrimCell(vec2 p, float cell) {
  vec2 c = vec2(mod(cell, 4.0), floor(cell / 4.0));
  vec2 f = clamp(fract(p), 0.015, 0.985);
  vec2 dx = dFdx(p) * 0.25;
  vec2 dy = dFdy(p) * 0.25;
  return textureGrad(uTrim, (c + f) * 0.25, dx, dy).rgb;
}
float facTrim(vec2 p, vec3 col, float role, float up) {
  if (uTrimOn < 0.5) return 1.0;
  float fw = max(length(fwidth(p)), 1e-5);
  float near = 1.0 - smoothstep(0.035, 0.09, fw);
  if (near <= 0.0) return 1.0;
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float sat = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
  int ri = int(role + 0.5);
  float cell = -1.0;
  float k = uTrimK;
  if (ri == 1 || ri == 2) cell = 0.0;
  else if (ri == 0) {
    if (sat > 0.12) cell = 0.0;
    else if (lum < 0.09) {
      // mặt ngửa: thép tối vừa (tấm mặt bệ, sàn cầu) → tấm chống trượt (ô 3); rất tối (khối đế, khung) → lưới thép (ô 2)
      bool tread = uTrim2 > 0.5 && up > 0.7 && lum > 0.045;
      cell = up > 0.7 ? (tread ? 3.0 : 2.0) : 1.0;
      k *= up > 0.7 ? (tread ? 0.85 : 1.0) : 0.6;
    }
    else cell = 1.0;
  }
  if (cell < 0.0) return 1.0;
  float t = dot(facTrimCell(p * (cell == 2.0 ? 1.4 : cell == 3.0 ? 1.8 : 1.0), cell), vec3(0.3333));
  return mix(1.0, max(0.15, 1.0 + (t - 0.5) * 2.0 * k), near);
}`;

const VERT_PARS = /* glsl */ `
uniform vec3 uRP[${MAX_PARTS}];
uniform vec4 uRQ[${MAX_PARTS}];
uniform vec4 uPK[${MAX_PARTS}];
attribute vec2 aMeta;
attribute vec2 aUv2;
attribute vec4 aAnim;
varying vec2 vFac;
varying vec2 vUv2;
varying vec3 vStat;
varying vec2 vGrain;
varying float vUp;
vec3 facQ(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 facRot(vec3 v, int ax, float c, float s) {
  if (ax == 0) return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
  if (ax == 1) return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
  return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
}
// chuỗi pivot: bộ phận → cha → … → gốc mẫu (khớp partXf bản CPU)
void facPart(inout vec3 p, inout vec3 n) {
  int i = int(aMeta.x + 0.5);
  for (int k = 0; k < 4; k++) {
    if (i <= 0) break;
    vec4 pk = uPK[i];
    int kind = int(pk.y + 0.5);
    int ax = int(pk.z + 0.5);
    float a = aAnim[int(pk.w + 0.5)];
    vec3 off = vec3(0.0);
    if (kind == 1) {
      off[ax] = a;
    } else if (kind == 2) {
      float c = cos(a);
      float s = sin(a);
      p = facRot(p, ax, c, s);
      n = facRot(n, ax, c, s);
    } else if (kind == 3) {
      p[ax] *= a;
      n[ax] /= max(abs(a), 1e-3);
    }
    p = uRP[i] + off + facQ(uRQ[i], p);
    n = facQ(uRQ[i], n);
    i = int(pk.x + 0.5);
  }
}
`;

/**
 * Vật liệu toon của mẫu (dùng chung dải sáng GRADIENT như mọi map → hợp viền mực Ink: viền tính từ độ sâu nên bộ phận động cũng có viền).
 * Một chương trình shader cho mọi mẫu (customProgramCacheKey), bảng bộ phận là uniform riêng của từng vật liệu.
 */
export function modelMaterial(parts: PartTable) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, modelU, { uRP: { value: parts.restP }, uRQ: { value: parts.restQ }, uPK: { value: parts.pk } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
      .replace(
        "#include <color_vertex>",
        `// như color_vertex nhưng KHÔNG nhân instanceColor vào màu thân (instanceColor = màu đèn trạng thái, chỉ dùng cho đỉnh đèn)
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
vColor = vec4(1.0);
#endif
#ifdef USE_COLOR
vColor.rgb *= color.rgb;
#endif
vStat = vec3(0.0);
#ifdef USE_INSTANCING_COLOR
vStat = instanceColor.xyz;
#endif
vFac = aMeta;
vUv2 = aUv2;`,
      )
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvec3 facP = position;\nfacPart(facP, objectNormal);")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
transformed = facP;
{
  vec3 an = abs(objectNormal);
  vGrain = (an.y > max(an.x, an.z) ? facP.xz : an.x > an.z ? facP.zy : facP.xy) * 1.6;
  vUp = objectNormal.y;
}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uDecal;
uniform sampler2D uLeaf;
uniform sampler2D uGrain;
uniform float uDecalOn;
uniform float uLeafOn;
uniform float uGrainK;
uniform sampler2D uPanel;
uniform float uPanelK;
uniform float uGlow;
uniform float uEmit;
uniform sampler2D uTrim;
uniform float uTrimOn;
uniform float uTrimK;
uniform float uTrim2;
uniform float uNight;
varying vec2 vFac;
varying vec2 vUv2;
varying vec3 vStat;
varying vec2 vGrain;
varying float vUp;
${TRIM_GLSL}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float facFl = vFac.y;
if (facFl > 4.5) {
  // decal số hiệu / ký hiệu (atlas trim, alpha cắt)
  if (uTrimOn < 0.5) discard;
  vec4 d = texture2D(uTrim, vUv2);
  if (d.a < 0.5) discard;
  diffuseColor.rgb = d.rgb;
} else if (facFl > 3.5) {
  // lửa / kính nóng: tối phần khuếch tán, ánh sáng đến từ phát xạ
  diffuseColor.rgb *= 0.35;
} else if (facFl > 1.5) {
  // decal / lá: alpha cắt (atlas), tắt nếu chưa nạp được ảnh
  bool isLeaf = facFl > 2.5;
  if ((isLeaf ? uLeafOn : uDecalOn) < 0.5) discard;
  vec4 d = isLeaf ? texture2D(uLeaf, vUv2) : texture2D(uDecal, vUv2);
  if (d.a < 0.5) discard;
  diffuseColor.rgb = isLeaf ? d.rgb * vColor.rgb : d.rgb;
  // dải cảnh báo (ô 2 của decal_atlas: u 0,5–0,75, v 0–0,25 theo UV glTF) → sọc vẽ tay ô 5 của atlas trim, lát theo chiều dài dải
  if (!isLeaf && uTrim2 > 0.5 && uTrimOn > 0.5 && vUv2.x > 0.5 && vUv2.x < 0.75 && vUv2.y < 0.25) diffuseColor.rgb = facTrimCell((vUv2 - vec2(0.625, 0.125)) * 3.6, 5.0);
} else if (facFl > 0.5) {
  diffuseColor.rgb *= 0.3;
} else {
  if (uGrainK > 0.0) diffuseColor.rgb *= 1.0 + (texture2D(uGrain, vGrain).r - 0.5) * uGrainK;
  // tấm ốp: ô 1,1 m (vGrain = toạ độ phẳng × 1,6)
  if (uPanelK > 0.0) diffuseColor.rgb *= 1.0 + (texture2D(uPanel, vGrain * 0.5625).r - 0.5) * uPanelK;
  if (uTrimK > 0.0) diffuseColor.rgb *= facTrim(vGrain * 0.5625, diffuseColor.rgb, vRole, vUp);
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
if (facFl > 0.5 && facFl < 1.5) totalEmissiveRadiance += vStat * uGlow;
if (facFl > 3.5) totalEmissiveRadiance += vColor.rgb * uEmit;
// đêm: kính (cửa sổ cabin / phòng đèn / dải cửa sổ nhà xưởng) sáng ấm — nhận theo màu đỉnh vai trò "fixed": kính sáng #8ECFC8 hoặc kính
// tối #24323D (tỉ lệ kênh giữ nguyên dưới AO đỉnh); ô kính sáng / tắt theo hạt giống vị trí (không nhấp nháy)
if (uNight > 0.01 && facFl < 0.5 && vRole < 0.5) {
  vec3 vc = vColor.rgb;
  bool gl1 = vc.g > 0.33 && vc.r > vc.g * 0.25 && vc.r < vc.g * 0.62 && vc.b > vc.g * 0.78 && vc.b < vc.g * 1.08;
  bool gl2 = max(vc.r, max(vc.g, vc.b)) < 0.07 && vc.b > vc.r * 2.2 && vc.b > 0.008;
  if (gl1 || gl2) {
    vec2 wc = floor(vGrain * 1.3);
    float hw = fract(sin(dot(wc, vec2(12.9898, 78.233))) * 43758.5453);
    vec3 win = hw > 0.82 ? vec3(0.75, 0.88, 1.0) : vec3(1.0, 0.74, 0.42);
    totalEmissiveRadiance += win * step(0.28, hw) * (gl2 ? 1.6 : 0.9) * uNight;
  }
}`,
      );
    // toon lai: dải specular + viền theo vai trò (sơn lì / gốm bóng / gỗ, đá nhám), decal như sơn, lá nhám; tiêu điểm theo bản sao
    hybridToon(sh, { pbr: "facFl > 4.5 ? vec2(0.6, 0.25) : facFl > 3.5 ? vec2(1.0, 0.0) : facFl > 2.5 ? vec2(0.9, 0.08) : facFl > 1.5 ? vec2(0.6, 0.25) : facFl > 0.5 ? vec2(1.0, 0.0) : flRolePbr(vRole)", focus: "inst", role: true });
  };
  m.customProgramCacheKey = () => "factory-model-v6";
  return m;
}

/**
 * Vật liệu độ sâu cho shadow map (Giai đoạn 1 — hình ảnh): dựng lại đúng chuỗi pivot như modelMaterial → bóng của búa ép, kẹp, rô-to…
 * đi theo tư thế thật. Decal / lá không đổ bóng (lá vuông sẽ ra bóng ô vuông).
 */
export function modelDepthMaterial(parts: PartTable) {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uRP: { value: parts.restP }, uRQ: { value: parts.restQ }, uPK: { value: parts.pk } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
${VERT_PARS}`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vec3 facN = vec3(0.0, 1.0, 0.0);
facPart(transformed, facN);
vFac = aMeta;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec2 vFac;`)
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
if (vFac.y > 1.5) discard;`,
      );
  };
  m.customProgramCacheKey = () => "factory-model-depth";
  return m;
}

// ───────────── tải ─────────────

let pending: Promise<ModelSet> | null = null;
let texStarted = false;

function loadTextures(man: Manifest) {
  if (texStarted) return;
  texStarted = true;
  const tl = new THREE.TextureLoader();
  const t = man.textures ?? {};
  const get = (key: string, srgb: boolean, ok: (tx: THREE.Texture) => void) => {
    const rel = t[key];
    if (!rel) return;
    tl.load(
      worldAsset(`${FACTORY_DIR}/${rel}`),
      (tx) => {
        // UV glTF gốc trên-trái
        tx.flipY = false;
        tx.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tx.anisotropy = 4;
        tx.needsUpdate = true;
        ok(tx);
      },
      undefined,
      () => console.warn("[factory] chưa tải được", rel),
    );
  };
  get("decal_atlas", true, (tx) => {
    modelU.uDecal.value = tx;
    modelU.uDecalOn.value = 1;
  });
  get("leaf_atlas", true, (tx) => {
    modelU.uLeaf.value = tx;
    modelU.uLeafOn.value = 1;
  });
  get("paint_grain", false, (tx) => {
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    modelU.uGrain.value = tx;
    modelU.uGrainK.value = GRAIN_K;
  });
  get("panel_detail", false, (tx) => {
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    modelU.uPanel.value = tx;
    modelU.uPanelK.value = modelU.uTrimOn.value > 0.5 ? TRIM_PANEL_K : PANEL_K;
  });
  get("trim_atlas", true, (tx) => {
    // ô lát đọc bằng textureGrad + fract trong shader → ClampToEdge (không lặp ngoài atlas)
    tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping;
    modelU.uTrim.value = tx;
    modelU.uTrimOn.value = 1;
    modelU.uTrimK.value = TRIM_K;
    if (modelU.uPanel.value) modelU.uPanelK.value = TRIM_PANEL_K;
    trimTex.value = tx;
  });
}

/** nạp manifest + 2 GLB một lần cho cả phiên (lỗi → lần sau thử lại) */
export function loadFactoryModels(): Promise<ModelSet> {
  if (!pending) {
    pending = (async () => {
      const res = await fetch(worldAsset(`${FACTORY_DIR}/models.json`));
      if (!res.ok) throw new Error(`models.json ${res.status}`);
      const man = (await res.json()) as Manifest;
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      const gl = await Promise.all([man.files.machines, man.files.infra].map((f) => loader.loadAsync(worldAsset(`${FACTORY_DIR}/${f}`))));
      const set = buildModelSet(
        man,
        gl.map((g) => g.scene),
      );
      if (!Object.keys(set.fams).length) throw new Error("GLB không có mẫu nào");
      loadTextures(man);
      return set;
    })().catch((e) => {
      pending = null;
      throw e;
    });
  }
  return pending;
}

/** atlas trim (art lượt 2) dùng chung cho vật liệu băng (factoryGeo.beltMaterial) — null khi chưa nạp */
export const trimTex = { value: null as THREE.Texture | null };

/** mẫu đã nạp xong (đọc trong useFrame — bóng ma xây) */
export const factoryModels = { set: null as ModelSet | null, enabled: true };
