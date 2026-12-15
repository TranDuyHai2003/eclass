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
export function puffTree(dark: string, light: string, seed = 5) {
  const mid = `#${new THREE.Color(dark).lerp(new THREE.Color(light), 0.45).getHexString()}`;
  return merge([
    paint(new THREE.CylinderGeometry(0.09, 0.16, 0.7, 7), "#6b4226", "#8f5f38", [0, 0.35, 0]),
    paint(lump(0.5, seed), dark, mid, [0.02, 0.92, 0.02], [0, 0, 0], [1.12, 0.85, 1.12]),
    paint(lump(0.34, seed + 1), dark, mid, [0.36, 0.84, 0.16]),
    paint(lump(0.33, seed + 2), dark, mid, [-0.33, 0.88, -0.1]),
    paint(lump(0.4, seed + 3), mid, light, [-0.04, 1.26, -0.03]),
    paint(lump(0.22, seed + 4), mid, light, [0.22, 1.2, 0.2]),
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

export function bushGeometry() {
  return merge([paint(lump(0.26, 21, 0.16, 1), "#3f8f35", "#9ddb55", [0, 0.17, 0], [0, 0, 0], [1.1, 0.85, 1]), paint(lump(0.19, 22, 0.16, 1), "#3f8f35", "#8fd04c", [0.24, 0.12, 0.07]), paint(lump(0.17, 23, 0.16, 1), "#3f8f35", "#8fd04c", [-0.2, 0.11, -0.05])]);
}

/** Nhà nhỏ mái dốc; `roof` màu mái (nhà nhìn về +z) */
export function houseGeometry(roof: string, roofLight: string) {
  const prism = new THREE.CylinderGeometry(0.78, 0.78, 1.5, 3, 1).toNonIndexed();
  return merge([
    paint(new THREE.BoxGeometry(1.2, 0.18, 1.1), "#8d8579", "#b3aa9b", [0, 0.09, 0], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.BoxGeometry(1.08, 0.66, 0.96), "#e9d3a6", "#fff0cf", [0, 0.48, 0], [0, 0, 0], [1, 1, 1], true),
    // khung gỗ
    ...([-0.5, 0.5] as const).flatMap((x) => [0.44, -0.44].map((z) => paint(new THREE.BoxGeometry(0.11, 0.68, 0.11), "#7a4a28", "#95602f", [x, 0.48, z], [0, 0, 0], [1, 1, 1], true))),
    // mái (lăng trụ tam giác nằm ngang)
    paint(prism, roof, roofLight, [0, 1.06, 0], [Math.PI / 2, 0, Math.PI / 2], [0.92, 0.9, 0.78], true),
    // ống khói, cửa, cửa sổ
    paint(new THREE.BoxGeometry(0.17, 0.5, 0.17), "#8a6f62", "#b89a8a", [0.3, 1.35, -0.18], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.BoxGeometry(0.28, 0.44, 0.05), "#6b3f22", "#8a5530", [-0.18, 0.4, 0.49], [0, 0, 0], [1, 1, 1], true),
    paint(new THREE.BoxGeometry(0.24, 0.22, 0.05), "#ffd56b", "#fff0a8", [0.24, 0.52, 0.49], [0, 0, 0], [1, 1, 1], true),
  ]);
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
