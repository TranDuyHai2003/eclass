/**
 * Mô hình low-poly dựng bằng code (không tải file): gộp nhiều khối thành một BufferGeometry có màu theo đỉnh,
 * để mỗi loại vật trang trí chỉ cần một InstancedMesh (quái là nhân vật KayKit, chars.tsx). Bảng màu theo ảnh concept: đá xanh lam, viền vàng, Pha Lê xanh ngọc – tím.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const PALETTE = {
  grass: "#7cc46a",
  grassDark: "#5ea552",
  cliff: "#8a6a4a",
  cliffDark: "#6b4f37",
  path: "#e2c88f",
  pathEdge: "#c9a86a",
  stone: "#6f8fbf",
  stoneDark: "#4a6694",
  stoneLight: "#a9c1e6",
  gold: "#f2c14e",
  crystal: "#7fe9ff",
  crystalDeep: "#8b6cff",
  leaf: "#3f9b4f",
  leafLight: "#58b85c",
  trunk: "#7a5232",
  rock: "#9aa3b5",
};

type Part = THREE.BufferGeometry;

/** Đặt màu cho cả khối + biến đổi (vị trí, xoay, tỉ lệ) */
function part(g: Part, color: string, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]) {
  const geo = g.index ? g.toNonIndexed() : g;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));
  geo.applyMatrix4(m);
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  // chỉ giữ position / normal / color để gộp được
  for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal" && k !== "color") geo.deleteAttribute(k);
  return geo;
}

function merge(parts: Part[]) {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error("mergeGeometries lỗi");
  g.computeBoundingSphere();
  return g;
}

/** Quái giờ là nhân vật KayKit (chars.tsx). */
/** Độ cao bay của dơi */
export const BAT_Y = 1.3;

/** Cụm pha lê mọc từ đất (trang trí, phát sáng nhẹ) */
export function crystalClusterGeometry() {
  return merge([
    part(new THREE.DodecahedronGeometry(0.18, 0), "#7a8096", [0, 0.06, 0], [0, 0, 0], [1.4, 0.5, 1.2]),
    part(new THREE.OctahedronGeometry(0.14, 0), PALETTE.crystal, [0, 0.3, 0], [0, 0, 0], [0.7, 2.2, 0.7]),
    part(new THREE.OctahedronGeometry(0.1, 0), PALETTE.crystalDeep, [0.14, 0.2, 0.04], [0, 0, -0.5], [0.7, 2, 0.7]),
    part(new THREE.OctahedronGeometry(0.09, 0), PALETTE.crystal, [-0.12, 0.18, -0.06], [0.2, 0, 0.5], [0.7, 2, 0.7]),
  ]);
}

/** Cột đuốc (ngọn lửa vẽ riêng để nhấp nháy) */
export function torchGeometry() {
  return merge([
    part(new THREE.CylinderGeometry(0.05, 0.07, 0.8, 6), "#5b3a20", [0, 0.4, 0]),
    part(new THREE.CylinderGeometry(0.11, 0.07, 0.12, 6), "#3a3f4f", [0, 0.82, 0]),
    part(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 6), PALETTE.gold, [0, 0.89, 0]),
  ]);
}
