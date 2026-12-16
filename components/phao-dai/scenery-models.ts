/**
 * Mô hình cảnh vật tự dựng bằng code (PLAN-do-hoa-moi GĐ 3b): cây tán tròn, thông tầng, bụi, nhà mái dốc, cối xay gió, đống
 * rơm, viên đá bờ đường. Màu theo đỉnh có sẵn chuyển sắc (gốc tối → ngọn sáng) nên đẹp cả khi tắt bóng đổ.
 */
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createRng } from "@/lib/world/rng";

type V3 = [number, number, number];

/** Tô màu theo độ cao (bottom → top) + biến đổi; giữ position / normal / color */
function paint(g0: THREE.BufferGeometry, bottom: string, top: string, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1], flat = false) {
  let g = g0;
  for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
  if (g.index) g = g.toNonIndexed();
  if (flat) g.computeVertexNormals();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const a = new THREE.Color(bottom);
  const b = new THREE.Color(top);
  const c = new THREE.Color();
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const h = Math.max(0.001, max.y - min.y);
  for (let i = 0; i < p.count; i++) {
    c.copy(a).lerp(b, (p.getY(i) - min.y) / h);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

function merge(parts: THREE.BufferGeometry[]) {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error("mergeGeometries lỗi");
  g.computeBoundingSphere();
  return g;
}

/** Quả cầu hơi sần (tán lá), pháp tuyến mịn */
function lump(rad: number, seed: number, amount = 0.14, detail = 2) {
  const src = new THREE.IcosahedronGeometry(rad, detail);
  src.deleteAttribute("uv");
  src.deleteAttribute("normal");
  const g = mergeVertices(src, 1e-4);
  const r = createRng(seed);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiplyScalar(1 - amount / 2 + r.next() * amount);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Cây tán tròn 4 cụm. `dark` chân tán, `light` ngọn tán */
export function puffTree(dark: string, light: string, seed = 5, rich = true) {
  const mid = `#${new THREE.Color(dark).lerp(new THREE.Color(light), 0.45).getHexString()}`;
  // máy yếu: khối lá ít mặt hơn, nhìn từ máy quay vẫn tròn
  const leaf = (r: number, n: number) => lump(r, n, 0.14, rich ? 2 : 1);
  return merge([
    paint(new THREE.CylinderGeometry(0.09, 0.16, 0.7, 7), "#6b4226", "#8f5f38", [0, 0.35, 0]),
    paint(leaf(0.5, seed), dark, mid, [0.02, 0.92, 0.02], [0, 0, 0], [1.12, 0.85, 1.12]),
    paint(leaf(0.34, seed + 1), dark, mid, [0.36, 0.84, 0.16]),
    paint(leaf(0.33, seed + 2), dark, mid, [-0.33, 0.88, -0.1]),
    paint(leaf(0.4, seed + 3), mid, light, [-0.04, 1.26, -0.03]),
    paint(leaf(0.22, seed + 4), mid, light, [0.22, 1.2, 0.2]),
  ]);
}

/** Thông ba tầng, mép tầng xoè */
export function pineTree(dark: string, light: string) {
  const tier = (rad: number, h: number, y: number, k: number) => {
    const g = new THREE.ConeGeometry(rad, h, 9, 1);
    return paint(g, dark, light, [0, y, 0], [0, k, 0], [1, 1, 1], true);
  };
  return merge([paint(new THREE.CylinderGeometry(0.08, 0.13, 0.4, 6), "#5f3b22", "#80532f", [0, 0.2, 0]), tier(0.56, 0.8, 0.68, 0), tier(0.45, 0.7, 1.08, 0.35), tier(0.31, 0.62, 1.46, 0.7)]);
}

/** Cây rừng ở xa: ít mặt, vẫn đủ khối */
export function farTree(pine: boolean, dark: string, light: string) {
  const trunk = paint(new THREE.CylinderGeometry(0.08, 0.13, 0.5, 5, 1, true), "#5f3b22", "#80532f", [0, 0.25, 0]);
  if (!pine) return merge([trunk, paint(lump(0.62, 41, 0.16, 1), dark, light, [0, 1.02, 0], [0, 0, 0], [1.05, 0.95, 1.05])]);
  const tier = (rad: number, h: number, y: number) => paint(new THREE.ConeGeometry(rad, h, 7, 1, true), dark, light, [0, y, 0], [0, y, 0], [1, 1, 1], true);
  return merge([trunk, tier(0.56, 0.95, 0.75), tier(0.38, 0.95, 1.35)]);
}

export function bushGeometry() {
  return merge([paint(lump(0.26, 21, 0.16, 1), "#3f8f35", "#9ddb55", [0, 0.17, 0], [0, 0, 0], [1.1, 0.85, 1]), paint(lump(0.19, 22, 0.16, 1), "#3f8f35", "#8fd04c", [0.24, 0.12, 0.07]), paint(lump(0.17, 23, 0.16, 1), "#3f8f35", "#8fd04c", [-0.2, 0.11, -0.05])]);
}

/** Thân cối xay gió (cánh quạt vẽ riêng để quay, tâm ở MILL_HUB) */
export const MILL_HUB: V3 = [0, 1.95, 0.62];
export function millGeometry() {
  return merge([
    paint(new THREE.CylinderGeometry(0.78, 0.88, 0.3, 8), "#857d72", "#aaa196", [0, 0.15, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.46, 0.72, 1.7, 8), "#e2cb9c", "#fff3d8", [0, 1.12, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 8), "#7a4a28", "#95602f", [0, 1.3, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.ConeGeometry(0.66, 0.8, 8), "#b8402f", "#f2735a", [0, 2.36, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.BoxGeometry(0.34, 0.56, 0.08), "#6b3f22", "#8a5530", [0, 0.58, 0.7], [-0.15, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 6), "#5b3a20", "#7a5232", [0, 1.95, 0.5], [Math.PI / 2, 0, 0], [1, 1, 1], true),
  ]);
}
export function millSailGeometry() {
  const arms = [0, 1, 2, 3].flatMap((i) => {
    const a = (i * Math.PI) / 2;
    const rot = (x: number, y: number): V3 => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), 0];
    return [
      paint(new THREE.BoxGeometry(0.07, 1.25, 0.06), "#6b3f22", "#8a5530", rot(0, 0.62), [0, 0, a], [1, 1, 1], true),
      paint(new THREE.BoxGeometry(0.34, 0.9, 0.03), "#f3e6c8", "#fffaf0", rot(0.19, 0.76), [0, 0, a], [1, 1, 1], true),
    ];
  });
  return merge([...arms, paint(new THREE.SphereGeometry(0.12, 8, 6), "#d99a2b", "#ffd86b", [0, 0, 0.04])]);
}

export function hayGeometry() {
  return merge([paint(new THREE.CylinderGeometry(0.26, 0.26, 0.5, 10), "#d69a35", "#ffdc7a", [0, 0.26, 0], [0, 0, Math.PI / 2], [1, 1, 1], true), paint(new THREE.CylinderGeometry(0.275, 0.275, 0.07, 10), "#a8632c", "#c9813c", [0.1, 0.26, 0], [0, 0, Math.PI / 2], [1, 1, 1], true)]);
}

/** Viên đá bờ đường: khối bo tròn, dài theo z */
export function curbGeometry() {
  return merge([paint(lump(0.22, 88, 0.2, 1), "#8e8577", "#ffffff", [0, 0.07, 0], [0, 0, 0], [0.75, 0.7, 1.15], true)]);
}

/** Cây khô phủ tàn lửa (bản đồ dung nham) */
export function burntTree() {
  return merge([
    paint(new THREE.CylinderGeometry(0.06, 0.15, 1.1, 6), "#4a2a20", "#2e2022", [0, 0.55, 0], [0, 0, 0.06], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.03, 0.06, 0.6, 5), "#3a2523", "#5a3a34", [0.2, 0.92, 0], [0, 0, -0.8], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.03, 0.05, 0.5, 5), "#3a2523", "#5a3a34", [-0.16, 0.76, 0.06], [0.25, 0, 0.85], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.02, 0.04, 0.4, 5), "#3a2523", "#6a4238", [0.02, 1.22, -0.06], [-0.35, 0, 0.25], [1, 1, 1], true),
  ]);
}

/** Phần phát sáng: kênh màu thứ tư = 1 − độ sáng. Hình không phát sáng giữ 3 kênh */
function glowing(g: THREE.BufferGeometry, glow: number) {
  const c = g.attributes.color;
  const out = new Float32Array(c.count * 4);
  for (let i = 0; i < c.count; i++) out.set([c.getX(i), c.getY(i), c.getZ(i), 1 - glow], i * 4);
  g.setAttribute("color", new THREE.BufferAttribute(out, 4));
  return g;
}
const mixed = (parts: THREE.BufferGeometry[]) => merge(parts.map((p) => (p.attributes.color.itemSize === 4 ? p : glowing(p, 0))));

/** Bệ xây tháp: hai bậc đá ghép viên, mặt lát sáng, vòng vàng. Mặt trên ở độ cao 0,2 */
export function padGeometry() {
  const r = createRng(404);
  const parts = [
    paint(new THREE.CylinderGeometry(0.86, 0.94, 0.16, 16), "#5d6b8c", "#8fa3c9", [0, 0.08, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.68, 0.68, 0.02, 20), "#b9c9e8", "#b9c9e8", [0, 0.195, 0], [0, 0, 0], [1, 1, 1], true),
    glowing(paint(new THREE.TorusGeometry(0.74, 0.035, 5, 28), "#e0a52c", "#ffd86a", [0, 0.19, 0], [Math.PI / 2, 0, 0], [1, 1, 1], true), 0.25),
  ];
  const N = 12;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const k = 0.9 + r.next() * 0.2;
    const tone = r.pick([["#6a7a9f", "#a3b6da"], ["#7283aa", "#b4c5e6"], ["#61708f", "#98abd0"]]);
    parts.push(paint(new THREE.BoxGeometry(0.42, 0.17 * k, 0.2), tone[0], tone[1], [Math.sin(a) * 0.9, 0.085 * k, Math.cos(a) * 0.9], [0, a, 0], [1, 1, 1], true));
  }
  return mixed(parts);
}

/** Cột đuốc; ngọn lửa do Fx vẽ để nhấp nháy */
export function torchGeometry() {
  return mixed([
    paint(new THREE.CylinderGeometry(0.1, 0.14, 0.14, 6), "#6c6a78", "#9b99a8", [0, 0.07, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.05, 0.07, 0.75, 6), "#4a2e18", "#7b5230", [0, 0.45, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.15, 0.07, 0.16, 6), "#33384a", "#59607a", [0, 0.86, 0], [0, 0, 0], [1, 1, 1], true),
    glowing(paint(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 6), "#ff8a2a", "#ffb347", [0, 0.945, 0]), 1),
  ]);
}

/** Cầu gỗ bắc qua sông: dài theo x (chiều sông rộng), đường đi dọc trục x */
export function bridgeGeometry(len: number, width = 2) {
  const r = createRng(66);
  const parts: THREE.BufferGeometry[] = [];
  const n = Math.round(len / 0.24);
  // ván lát ngang, hơi vồng ở giữa
  const arch = (x: number) => 0.1 + 0.14 * Math.cos((x / len) * Math.PI);
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * len;
    const c = r.pick([["#8a5a30", "#c08a4e"], ["#7d4f29", "#b27c43"], ["#94632f", "#cd9756"]]);
    parts.push(paint(new THREE.BoxGeometry((len / n) * 0.9, 0.08, width + (r.next() - 0.5) * 0.12), c[0], c[1], [x, arch(x), 0], [0, (r.next() - 0.5) * 0.05, 0], [1, 1, 1], true));
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 4; i++) {
      const x = (i / 4 - 0.5) * (len - 0.2);
      parts.push(paint(new THREE.CylinderGeometry(0.06, 0.075, 0.58, 6), "#4a2c16", "#7a4d28", [x, arch(x) + 0.26, s * (width / 2 - 0.04)], [0, 0, 0], [1, 1, 1], true));
      if (i < 4) {
        const x2 = ((i + 1) / 4 - 0.5) * (len - 0.2);
        const dx = x2 - x;
        const dy = arch(x2) - arch(x);
        parts.push(paint(new THREE.BoxGeometry(Math.hypot(dx, dy), 0.06, 0.06), "#6b4223", "#9a6837", [(x + x2) / 2, (arch(x) + arch(x2)) / 2 + 0.46, s * (width / 2 - 0.04)], [0, 0, Math.atan2(dy, dx)], [1, 1, 1], true));
      }
    }
  }
  return mixed(parts);
}

/** Bệ đặt Pha Lê: ba bậc đá tám cạnh viền vàng */
export function pedestalGeometry() {
  return mixed([
    paint(new THREE.CylinderGeometry(0.98, 1.08, 0.18, 8), "#63759c", "#9db2da", [0, 0.09, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.8, 0.88, 0.2, 8), "#7d90ba", "#bdcff0", [0, 0.28, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.83, 0.83, 0.06, 8), "#d99a2b", "#ffd86b", [0, 0.4, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.28, 0.46, 0.62, 8), "#c98a22", "#ffd35a", [0, 0.72, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.42, 0.26, 0.14, 8), "#e0a52c", "#ffe08a", [0, 1.08, 0], [0, 0, 0], [1, 1, 1], true),
    ...[0, 1, 2, 3].map((i) => glowing(paint(new THREE.OctahedronGeometry(0.1, 0), "#4fd8ff", "#c8f6ff", [Math.sin((i * Math.PI) / 2 + Math.PI / 4) * 0.8, 0.5, Math.cos((i * Math.PI) / 2 + Math.PI / 4) * 0.8], [0, 0, 0], [1, 1.5, 1], true), 0.6)),
  ]);
}

/** Thùng gỗ đai sắt, hòm gỗ (cao ~0,5) */
export function barrelGeometry() {
  return merge([
    paint(new THREE.CylinderGeometry(0.19, 0.15, 0.24, 10), "#7a4a24", "#b87b42", [0, 0.12, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.15, 0.19, 0.24, 10), "#9a6433", "#cf9455", [0, 0.36, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 10), "#4b5064", "#7a8199", [0, 0.24, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 10), "#4b5064", "#7a8199", [0, 0.43, 0], [0, 0, 0], [1, 1, 1], true),
  ]);
}
export function crateGeometry() {
  const b = (w: number, h: number, d: number, x: number, y: number, z: number, lo = "#6f4521", hi = "#a06b36") => paint(new THREE.BoxGeometry(w, h, d), lo, hi, [x, y, z], [0, 0, 0], [1, 1, 1], true);
  return merge([b(0.4, 0.38, 0.4, 0, 0.2, 0, "#9b6a35", "#d8a35c"), ...[-1, 1].flatMap((s) => [b(0.05, 0.42, 0.44, s * 0.2, 0.21, 0), b(0.44, 0.05, 0.44, 0, 0.21 + s * 0.19, 0)])]);
}
