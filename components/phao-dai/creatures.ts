/**
 * Đọc mô hình dựng bằng Blender (scripts/phao_dai_blender.py, docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md mục 8).
 * File GLB chỉ có một lưới khối cứng, mỗi đỉnh thuộc đúng một khớp, kèm danh sách khớp và các tư thế mẫu trong extras.
 * Vật đứng yên dùng poseGeometry; nhân vật cử động dùng actors.ts.
 */
import * as THREE from "three";
import { setOutlineHull } from "./outline";

/** Một tư thế: mỗi khớp [xoay x, y, z (rad), dời x, y, z] */
export type Pose = number[][];
export interface Clip {
  sec: number;
  keys: Pose[];
}
export interface Rig {
  /** Cha luôn đứng trước con; -1 = gốc */
  joints: { name: string; parent: number; at: [number, number, number] }[];
  clips: Record<string, Clip>;
  height: number;
  /** Hệ số giải nén vị trí */
  scale: number;
}

/** Tư thế tại k ∈ [0, 1]: `loop` thì tư thế cuối nối về tư thế đầu, không thì dừng ở tư thế cuối */
export function samplePose(clip: Clip, k: number, loop: boolean): Pose {
  const n = clip.keys.length;
  const x = loop ? (((k % 1) + 1) % 1) * n : Math.min(1, Math.max(0, k)) * (n - 1);
  const i = Math.min(n - 1, Math.floor(x));
  const j = loop ? (i + 1) % n : Math.min(n - 1, i + 1);
  const f = x - i;
  return clip.keys[i].map((a, q) => a.map((v, c) => v + (clip.keys[j][q][c] - v) * f));
}

/** Ma trận của từng khớp (đưa điểm ở tư thế gốc sang tư thế `pose`) */
export function jointMatrices(rig: Rig, pose: Pose): THREE.Matrix4[] {
  const out: THREE.Matrix4[] = [];
  const back = new THREE.Matrix4();
  const rot = new THREE.Euler();
  rig.joints.forEach((jt, i) => {
    const [rx, ry, rz, dx, dy, dz] = pose[i];
    const [x, y, z] = jt.at;
    // Blender "XYZ" = xoay quanh x trước, z sau cùng = three "ZYX"
    const m = new THREE.Matrix4().makeRotationFromEuler(rot.set(rx, ry, rz, "ZYX")).setPosition(x + dx, y + dy, z + dz).multiply(back.makeTranslation(-x, -y, -z));
    out.push(jt.parent < 0 ? m : m.premultiply(out[jt.parent]));
  });
  return out;
}

/** Nhân mọi vectơ với ma trận của khớp tương ứng (w = 1: điểm, w = 0: hướng) */
function skin(src: ArrayLike<number>, bone: Uint8Array, ms: THREE.Matrix4[], w: 0 | 1): Float32Array {
  const out = new Float32Array(src.length);
  for (let i = 0, n = bone.length; i < n; i++) {
    const e = ms[bone[i]].elements;
    const x = src[i * 3];
    const y = src[i * 3 + 1];
    const z = src[i * 3 + 2];
    out[i * 3] = e[0] * x + e[4] * y + e[8] * z + w * e[12];
    out[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + w * e[13];
    out[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + w * e[14];
  }
  return out;
}

/** Hướng phồng viền: trung bình pháp tuyến của các đỉnh trùng chỗ trong cùng khớp (cạnh sắc không bị hở) */
function hullNormals(pos: ArrayLike<number>, nrm: ArrayLike<number>, bone: Uint8Array): Float32Array {
  const sum = new Map<string, number[]>();
  const keys: string[] = [];
  for (let i = 0; i < bone.length; i++) {
    const k = `${bone[i]},${Math.round(pos[i * 3] * 500)},${Math.round(pos[i * 3 + 1] * 500)},${Math.round(pos[i * 3 + 2] * 500)}`;
    keys.push(k);
    const s = sum.get(k) ?? [0, 0, 0];
    for (let c = 0; c < 3; c++) s[c] += nrm[i * 3 + c];
    sum.set(k, s);
  }
  const out = new Float32Array(bone.length * 3);
  keys.forEach((k, i) => {
    const s = sum.get(k)!;
    const l = Math.hypot(s[0], s[1], s[2]) || 1;
    out.set([s[0] / l, s[1] / l, s[2] / l], i * 3);
  });
  return out;
}

export interface Model {
  index: THREE.BufferAttribute;
  position: Float32Array;
  normal: Float32Array;
  hull: Float32Array;
  color: THREE.BufferAttribute;
  bone: Uint8Array;
}

const models = new WeakMap<THREE.BufferGeometry, Model>();

/** Đọc lưới của scripts/phao_dai_blender.py: vị trí 16 bit nhân `scale`, màu lưu căn bậc hai, pháp tuyến 8 bit; thiếu _bone = một khớp */
export function readModel(g: THREE.BufferGeometry, scale: number): Model {
  const hit = models.get(g);
  if (hit) return hit;
  const n = g.attributes.position.count;
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const color = new Float32Array(n * 4);
  const bone = new Uint8Array(n);
  const { position: p, _nrm: q, color: c, _bone: b } = g.attributes;
  for (let i = 0; i < n; i++) {
    position.set([p.getX(i) * scale, p.getY(i) * scale, p.getZ(i) * scale], i * 3);
    const l = Math.hypot(q.getX(i), q.getY(i), q.getZ(i)) || 1;
    normal.set([q.getX(i) / l, q.getY(i) / l, q.getZ(i) / l], i * 3);
    color.set([c.getX(i) ** 2, c.getY(i) ** 2, c.getZ(i) ** 2, c.getW(i)], i * 4);
    bone[i] = b ? b.getX(i) : 0;
  }
  const m: Model = { index: g.index as THREE.BufferAttribute, position, normal, hull: hullNormals(position, normal, bone), color: new THREE.BufferAttribute(color, 4), bone };
  models.set(g, m);
  return m;
}

/** Lưới tĩnh ở một tư thế (bỏ `pose` = tư thế gốc) kèm sẵn lưới viền */
export function poseGeometry(m: Model, ms?: THREE.Matrix4[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(ms ? skin(m.position, m.bone, ms, 1) : m.position, 3);
  g.setAttribute("position", pos);
  g.setAttribute("normal", new THREE.BufferAttribute(ms ? skin(m.normal, m.bone, ms, 0) : m.normal, 3));
  g.setAttribute("color", m.color);
  g.setIndex(m.index);
  g.computeBoundingSphere();
  const hull = new THREE.BufferGeometry();
  hull.setAttribute("position", pos);
  hull.setAttribute("normal", new THREE.BufferAttribute(ms ? skin(m.hull, m.bone, ms, 0) : m.hull, 3));
  hull.setIndex(m.index);
  hull.boundingSphere = g.boundingSphere;
  setOutlineHull(g, hull);
  return g;
}

const mats = new Map<boolean, THREE.Material>();

/**
 * Vật liệu chung: màu theo đỉnh, alpha của màu = 1 − độ tự phát sáng (mắt, vết nứt, pha lê).
 * Máy yếu dùng bản không có ánh bóng (Lambert): nhẹ hơn nhiều cho card hình, nhìn gần như nhau.
 */
export function glowMaterial(high = true) {
  const hit = mats.get(high);
  if (hit) return hit;
  const m = high ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }) : new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = glowPatch;
  m.customProgramCacheKey = () => `phao-dai-glow-${high}`;
  mats.set(high, m);
  return m;
}

/** Nét cọ sơn phủ lên mọi mô hình (ảnh xám lặp lại); chưa tải xong thì là một điểm xám trung tính */
const PAINT: { value: THREE.Texture } = { value: new THREE.DataTexture(new Uint8Array([153, 153, 153, 255]), 1, 1) };
PAINT.value.needsUpdate = true;
let asked = false;
export function loadPaint() {
  if (asked) return;
  asked = true;
  new THREE.TextureLoader().load("/games/phao-dai/nen/net-co.webp", (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    PAINT.value = t;
  });
}

/** Tự phát sáng theo alpha của màu, nét cọ theo hướng mặt, viền sáng phía trên cho tách khỏi nền */
export function glowPatch(s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) {
  s.uniforms.uPaint = PAINT;
  s.vertexShader = s.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec2 vPaint;")
    .replace("#include <project_vertex>", "#include <project_vertex>\n vec3 pn = abs(normal);\n vPaint = (pn.y > max(pn.x, pn.z) ? position.xz : pn.x > pn.z ? position.zy : position.xy) * 0.42;");
  s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uPaint;\nvarying vec2 vPaint;").replace(
    "#include <emissivemap_fragment>",
    `#include <emissivemap_fragment>
    float glowK = 1.0 - vColor.a;
    totalEmissiveRadiance += vColor.rgb * glowK * 1.15;
    diffuseColor.rgb *= 1.0 - glowK * 0.85;
    diffuseColor.a = 1.0;
    diffuseColor.rgb *= 1.0 + (texture2D(uPaint, vPaint).r - 0.6) * 1.1;
    float rim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
    totalEmissiveRadiance += (diffuseColor.rgb * 0.7 + 0.06) * rim * rim * smoothstep(-0.2, 0.7, normal.y) * 0.75;`,
  );
}
