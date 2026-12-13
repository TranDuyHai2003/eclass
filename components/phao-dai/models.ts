/**
 * Mô hình low-poly dựng bằng code (không tải file): gộp nhiều khối thành một BufferGeometry có màu theo đỉnh,
 * để mỗi loại quái chỉ cần một InstancedMesh. Bảng màu theo ảnh concept: đá xanh lam, viền vàng, Pha Lê xanh ngọc – tím.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { EnemyKind } from "@/lib/phao-dai/config";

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

/** Quái: trục +z là hướng đi, gốc ở mặt đất (dơi tự nâng khi vẽ) */
export function enemyGeometry(kind: EnemyKind): THREE.BufferGeometry {
  switch (kind) {
    case "wolf":
      return merge([
        part(new THREE.BoxGeometry(0.42, 0.34, 0.7), "#4b4f6b", [0, 0.38, 0]),
        part(new THREE.BoxGeometry(0.32, 0.3, 0.34), "#5c6182", [0, 0.52, 0.42]),
        part(new THREE.ConeGeometry(0.1, 0.2, 4), "#3a3d55", [-0.1, 0.74, 0.38]),
        part(new THREE.ConeGeometry(0.1, 0.2, 4), "#3a3d55", [0.1, 0.74, 0.38]),
        part(new THREE.BoxGeometry(0.06, 0.06, 0.02), "#ffd94a", [-0.08, 0.56, 0.6]),
        part(new THREE.BoxGeometry(0.06, 0.06, 0.02), "#ffd94a", [0.08, 0.56, 0.6]),
        part(new THREE.BoxGeometry(0.1, 0.1, 0.34), "#3a3d55", [0, 0.46, -0.48], [0.5, 0, 0]),
        ...[-0.14, 0.14].flatMap((x) => [part(new THREE.BoxGeometry(0.1, 0.24, 0.1), "#3a3d55", [x, 0.12, 0.22]), part(new THREE.BoxGeometry(0.1, 0.24, 0.1), "#3a3d55", [x, 0.12, -0.22])]),
      ]);
    case "golem":
      return merge([
        part(new THREE.DodecahedronGeometry(0.42, 0), "#8d8577", [0, 0.62, 0]),
        part(new THREE.DodecahedronGeometry(0.24, 0), "#a39b8b", [0, 1.08, 0.08]),
        part(new THREE.BoxGeometry(0.08, 0.05, 0.02), "#7fe9ff", [-0.08, 1.1, 0.3]),
        part(new THREE.BoxGeometry(0.08, 0.05, 0.02), "#7fe9ff", [0.08, 1.1, 0.3]),
        part(new THREE.DodecahedronGeometry(0.17, 0), "#766f62", [-0.5, 0.62, 0.05]),
        part(new THREE.DodecahedronGeometry(0.17, 0), "#766f62", [0.5, 0.62, 0.05]),
        part(new THREE.BoxGeometry(0.2, 0.3, 0.2), "#6b6458", [-0.2, 0.15, 0]),
        part(new THREE.BoxGeometry(0.2, 0.3, 0.2), "#6b6458", [0.2, 0.15, 0]),
        part(new THREE.OctahedronGeometry(0.09, 0), "#7cc46a", [0.18, 0.95, -0.2]),
      ]);
    case "bat":
      return merge([
        part(new THREE.OctahedronGeometry(0.2, 0), "#6a3d8f", [0, 0, 0], [0, 0, 0], [1, 1, 1.3]),
        part(new THREE.ConeGeometry(0.06, 0.16, 3), "#4b2a66", [-0.08, 0.2, 0.08]),
        part(new THREE.ConeGeometry(0.06, 0.16, 3), "#4b2a66", [0.08, 0.2, 0.08]),
        part(new THREE.BoxGeometry(0.05, 0.05, 0.02), "#ff5d73", [-0.07, 0.04, 0.26]),
        part(new THREE.BoxGeometry(0.05, 0.05, 0.02), "#ff5d73", [0.07, 0.04, 0.26]),
        part(new THREE.ConeGeometry(0.3, 0.55, 3), "#3f2356", [-0.38, 0.02, -0.02], [0, 0, Math.PI / 2 + 0.25], [1, 1, 0.18]),
        part(new THREE.ConeGeometry(0.3, 0.55, 3), "#3f2356", [0.38, 0.02, -0.02], [0, 0, -Math.PI / 2 - 0.25], [1, 1, 0.18]),
      ]);
    case "boss":
      return merge([
        part(new THREE.DodecahedronGeometry(0.85, 0), "#5a3a30", [0, 1.15, 0]),
        part(new THREE.DodecahedronGeometry(0.45, 0), "#6e463a", [0, 2.05, 0.15]),
        part(new THREE.OctahedronGeometry(0.22, 0), "#ff7a1a", [0, 1.25, 0.72]),
        part(new THREE.BoxGeometry(0.14, 0.08, 0.04), "#ffcf3a", [-0.15, 2.1, 0.58]),
        part(new THREE.BoxGeometry(0.14, 0.08, 0.04), "#ffcf3a", [0.15, 2.1, 0.58]),
        part(new THREE.DodecahedronGeometry(0.36, 0), "#4a2f27", [-1.0, 1.2, 0.1]),
        part(new THREE.DodecahedronGeometry(0.36, 0), "#4a2f27", [1.0, 1.2, 0.1]),
        part(new THREE.BoxGeometry(0.4, 0.6, 0.4), "#3f2822", [-0.42, 0.3, 0]),
        part(new THREE.BoxGeometry(0.4, 0.6, 0.4), "#3f2822", [0.42, 0.3, 0]),
        part(new THREE.ConeGeometry(0.16, 0.45, 4), "#ff7a1a", [-0.3, 2.45, 0]),
        part(new THREE.ConeGeometry(0.16, 0.45, 4), "#ff7a1a", [0.3, 2.45, 0]),
      ]);
  }
}

/** Chiều cao thanh máu theo loại quái */
export const HP_BAR_Y: Record<EnemyKind, number> = { wolf: 1.05, golem: 1.55, bat: 2.1, boss: 3.0 };
/** Độ cao bay của dơi */
export const BAT_Y = 1.3;

/** Cây thông + cây tròn trang trí */
export function treeGeometry(round: boolean) {
  return round
    ? merge([part(new THREE.CylinderGeometry(0.08, 0.12, 0.5, 6), PALETTE.trunk, [0, 0.25, 0]), part(new THREE.IcosahedronGeometry(0.45, 0), PALETTE.leafLight, [0, 0.8, 0])])
    : merge([
        part(new THREE.CylinderGeometry(0.08, 0.12, 0.4, 6), PALETTE.trunk, [0, 0.2, 0]),
        part(new THREE.ConeGeometry(0.5, 0.8, 7), PALETTE.leaf, [0, 0.75, 0]),
        part(new THREE.ConeGeometry(0.36, 0.65, 7), PALETTE.leafLight, [0, 1.15, 0]),
      ]);
}

export function rockGeometry() {
  return merge([part(new THREE.DodecahedronGeometry(0.3, 0), PALETTE.rock, [0, 0.15, 0], [0.3, 0.6, 0], [1.2, 0.7, 1])]);
}
