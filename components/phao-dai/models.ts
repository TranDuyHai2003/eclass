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
        part(new THREE.BoxGeometry(0.46, 0.38, 0.3), "#3d4058", [0, 0.44, 0.18]),
        // bờm gai
        ...[-0.12, 0, 0.12].map((z, i) => part(new THREE.ConeGeometry(0.08, 0.22, 4), "#2e3044", [0, 0.6 + (i === 1 ? 0.03 : 0), z], [-0.4, 0, 0])),
        part(new THREE.BoxGeometry(0.32, 0.3, 0.34), "#5c6182", [0, 0.52, 0.42]),
        part(new THREE.BoxGeometry(0.2, 0.16, 0.2), "#6b7194", [0, 0.46, 0.64]),
        part(new THREE.BoxGeometry(0.07, 0.05, 0.04), "#1d1f2c", [0, 0.52, 0.75]),
        part(new THREE.ConeGeometry(0.1, 0.2, 4), "#3a3d55", [-0.1, 0.74, 0.38]),
        part(new THREE.ConeGeometry(0.1, 0.2, 4), "#3a3d55", [0.1, 0.74, 0.38]),
        part(new THREE.BoxGeometry(0.07, 0.06, 0.02), "#ffd94a", [-0.09, 0.57, 0.6]),
        part(new THREE.BoxGeometry(0.07, 0.06, 0.02), "#ffd94a", [0.09, 0.57, 0.6]),
        part(new THREE.ConeGeometry(0.03, 0.08, 3), "#f4f4f4", [-0.06, 0.37, 0.72], [Math.PI, 0, 0]),
        part(new THREE.ConeGeometry(0.03, 0.08, 3), "#f4f4f4", [0.06, 0.37, 0.72], [Math.PI, 0, 0]),
        part(new THREE.ConeGeometry(0.08, 0.42, 5), "#3a3d55", [0, 0.56, -0.5], [-0.9, 0, 0]),
        ...[-0.14, 0.14].flatMap((x) => [part(new THREE.BoxGeometry(0.1, 0.24, 0.1), "#2f3247", [x, 0.12, 0.22]), part(new THREE.BoxGeometry(0.1, 0.24, 0.1), "#2f3247", [x, 0.12, -0.22])]),
      ]);
    case "golem":
      return merge([
        part(new THREE.DodecahedronGeometry(0.42, 0), "#8d8577", [0, 0.62, 0]),
        part(new THREE.DodecahedronGeometry(0.24, 0), "#a39b8b", [0, 1.08, 0.08]),
        part(new THREE.BoxGeometry(0.09, 0.05, 0.02), "#7fe9ff", [-0.08, 1.1, 0.3]),
        part(new THREE.BoxGeometry(0.09, 0.05, 0.02), "#7fe9ff", [0.08, 1.1, 0.3]),
        // tay to, rêu, pha lê trên lưng
        part(new THREE.DodecahedronGeometry(0.2, 0), "#766f62", [-0.52, 0.66, 0.05]),
        part(new THREE.DodecahedronGeometry(0.2, 0), "#766f62", [0.52, 0.66, 0.05]),
        part(new THREE.DodecahedronGeometry(0.16, 0), "#6b6458", [-0.56, 0.36, 0.12]),
        part(new THREE.DodecahedronGeometry(0.16, 0), "#6b6458", [0.56, 0.36, 0.12]),
        part(new THREE.BoxGeometry(0.2, 0.3, 0.2), "#6b6458", [-0.2, 0.15, 0]),
        part(new THREE.BoxGeometry(0.2, 0.3, 0.2), "#6b6458", [0.2, 0.15, 0]),
        part(new THREE.DodecahedronGeometry(0.14, 0), "#6fae5c", [0.2, 0.96, -0.16], [0, 0, 0], [1.3, 0.5, 1.3]),
        part(new THREE.DodecahedronGeometry(0.1, 0), "#5e9a4e", [-0.26, 0.8, 0.22], [0, 0, 0], [1.3, 0.5, 1.3]),
        part(new THREE.OctahedronGeometry(0.12, 0), "#7fe9ff", [0, 0.95, -0.32], [0.4, 0, 0], [0.8, 1.6, 0.8]),
        part(new THREE.OctahedronGeometry(0.08, 0), "#8b6cff", [-0.16, 0.86, -0.34], [0.5, 0, 0.3], [0.8, 1.6, 0.8]),
        part(new THREE.OctahedronGeometry(0.08, 0), "#8b6cff", [0.16, 0.86, -0.34], [0.5, 0, -0.3], [0.8, 1.6, 0.8]),
      ]);
    case "bat":
      return merge([
        part(new THREE.OctahedronGeometry(0.2, 0), "#6a3d8f", [0, 0, 0], [0, 0, 0], [1, 1, 1.3]),
        part(new THREE.ConeGeometry(0.07, 0.2, 3), "#4b2a66", [-0.09, 0.22, 0.08]),
        part(new THREE.ConeGeometry(0.07, 0.2, 3), "#4b2a66", [0.09, 0.22, 0.08]),
        part(new THREE.BoxGeometry(0.06, 0.05, 0.02), "#ff5d73", [-0.07, 0.05, 0.26]),
        part(new THREE.BoxGeometry(0.06, 0.05, 0.02), "#ff5d73", [0.07, 0.05, 0.26]),
        part(new THREE.ConeGeometry(0.025, 0.07, 3), "#ffffff", [-0.04, -0.06, 0.24], [Math.PI, 0, 0]),
        part(new THREE.ConeGeometry(0.025, 0.07, 3), "#ffffff", [0.04, -0.06, 0.24], [Math.PI, 0, 0]),
        part(new THREE.ConeGeometry(0.32, 0.6, 3), "#3f2356", [-0.4, 0.02, -0.02], [0, 0, Math.PI / 2 + 0.25], [1, 1, 0.18]),
        part(new THREE.ConeGeometry(0.32, 0.6, 3), "#3f2356", [0.4, 0.02, -0.02], [0, 0, -Math.PI / 2 - 0.25], [1, 1, 0.18]),
        part(new THREE.ConeGeometry(0.18, 0.36, 3), "#7a4aa3", [-0.34, 0.0, -0.01], [0, 0, Math.PI / 2 + 0.3], [1, 1, 0.12]),
        part(new THREE.ConeGeometry(0.18, 0.36, 3), "#7a4aa3", [0.34, 0.0, -0.01], [0, 0, -Math.PI / 2 - 0.3], [1, 1, 0.12]),
      ]);
    case "boss":
      return merge([
        part(new THREE.DodecahedronGeometry(0.85, 0), "#5a3a30", [0, 1.15, 0]),
        // vết nứt dung nham
        part(new THREE.BoxGeometry(0.5, 0.06, 0.1), "#ff7a1a", [0.1, 1.4, 0.76], [0, 0, 0.5]),
        part(new THREE.BoxGeometry(0.4, 0.06, 0.1), "#ffb347", [-0.25, 0.95, 0.74], [0, 0, -0.6]),
        part(new THREE.BoxGeometry(0.1, 0.5, 0.06), "#ff7a1a", [0.55, 1.2, 0.55], [0, 0.8, 0.2]),
        part(new THREE.DodecahedronGeometry(0.45, 0), "#6e463a", [0, 2.05, 0.15]),
        part(new THREE.OctahedronGeometry(0.22, 0), "#ff7a1a", [0, 1.25, 0.72]),
        part(new THREE.BoxGeometry(0.16, 0.08, 0.04), "#ffcf3a", [-0.15, 2.1, 0.58]),
        part(new THREE.BoxGeometry(0.16, 0.08, 0.04), "#ffcf3a", [0.15, 2.1, 0.58]),
        part(new THREE.DodecahedronGeometry(0.4, 0), "#4a2f27", [-1.0, 1.25, 0.1]),
        part(new THREE.DodecahedronGeometry(0.4, 0), "#4a2f27", [1.0, 1.25, 0.1]),
        part(new THREE.DodecahedronGeometry(0.3, 0), "#3f2822", [-1.08, 0.72, 0.25]),
        part(new THREE.DodecahedronGeometry(0.3, 0), "#3f2822", [1.08, 0.72, 0.25]),
        part(new THREE.BoxGeometry(0.42, 0.6, 0.42), "#3f2822", [-0.42, 0.3, 0]),
        part(new THREE.BoxGeometry(0.42, 0.6, 0.42), "#3f2822", [0.42, 0.3, 0]),
        // sừng + gai pha lê đen trên vai
        part(new THREE.ConeGeometry(0.14, 0.55, 4), "#ffb347", [-0.34, 2.5, 0.05], [0.2, 0, 0.35]),
        part(new THREE.ConeGeometry(0.14, 0.55, 4), "#ffb347", [0.34, 2.5, 0.05], [0.2, 0, -0.35]),
        part(new THREE.ConeGeometry(0.16, 0.6, 4), "#2a1a2e", [-0.9, 1.7, -0.1], [0, 0, 0.5]),
        part(new THREE.ConeGeometry(0.16, 0.6, 4), "#2a1a2e", [0.9, 1.7, -0.1], [0, 0, -0.5]),
        part(new THREE.ConeGeometry(0.14, 0.5, 4), "#2a1a2e", [0, 1.9, -0.6], [-0.6, 0, 0]),
      ]);
  }
}

/** Chiều cao thanh máu theo loại quái */
export const HP_BAR_Y: Record<EnemyKind, number> = { wolf: 1.05, golem: 1.55, bat: 2.1, boss: 3.0 };
/** Độ cao bay của dơi */
export const BAT_Y = 1.3;

/** Cây thông + cây tròn trang trí (màu lá theo bản đồ) */
export function treeGeometry(round: boolean, leaf = PALETTE.leaf, leafLight = PALETTE.leafLight) {
  return round
    ? merge([
        part(new THREE.CylinderGeometry(0.08, 0.12, 0.5, 6), PALETTE.trunk, [0, 0.25, 0]),
        part(new THREE.IcosahedronGeometry(0.45, 0), leafLight, [0, 0.8, 0]),
        part(new THREE.IcosahedronGeometry(0.3, 0), leaf, [0.22, 0.66, 0.12]),
        part(new THREE.IcosahedronGeometry(0.26, 0), leafLight, [-0.18, 1.05, -0.08]),
      ])
    : merge([
        part(new THREE.CylinderGeometry(0.08, 0.12, 0.4, 6), PALETTE.trunk, [0, 0.2, 0]),
        part(new THREE.ConeGeometry(0.52, 0.75, 7), leaf, [0, 0.7, 0]),
        part(new THREE.ConeGeometry(0.4, 0.62, 7), leafLight, [0, 1.08, 0]),
        part(new THREE.ConeGeometry(0.26, 0.5, 7), leaf, [0, 1.42, 0]),
      ]);
}

/** Cây chết cháy đen (bản đồ dung nham) */
export function deadTreeGeometry() {
  return merge([
    part(new THREE.CylinderGeometry(0.06, 0.12, 1.1, 5), "#2b201c", [0, 0.55, 0]),
    part(new THREE.CylinderGeometry(0.03, 0.05, 0.5, 4), "#2b201c", [0.16, 0.85, 0], [0, 0, -0.8]),
    part(new THREE.CylinderGeometry(0.03, 0.05, 0.4, 4), "#2b201c", [-0.12, 0.7, 0.05], [0.2, 0, 0.9]),
  ]);
}

export function rockGeometry(color = PALETTE.rock) {
  return merge([
    part(new THREE.DodecahedronGeometry(0.3, 0), color, [0, 0.15, 0], [0.3, 0.6, 0], [1.2, 0.7, 1]),
    part(new THREE.DodecahedronGeometry(0.16, 0), color, [0.3, 0.08, 0.1], [0.5, 0.2, 0], [1.1, 0.7, 1]),
  ]);
}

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
