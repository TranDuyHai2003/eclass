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

/** Cụm lá to, ít mặt: các vòng đỉnh xếp chồng và một chóp, để hở gầm (máy quay luôn ở trên cao) */
function dome(seed: number, side = 8, rings = [0.72, 0.1, -0.62]) {
  const r = createRng(seed);
  const at: V3[] = [[0, 1, 0]];
  const faces: number[] = [];
  rings.forEach((y, j) => {
    for (let i = 0; i < side; i++) {
      const a = ((i + j * 0.5) / side) * Math.PI * 2;
      const k = 0.97 + r.next() * 0.12;
      const w = Math.sqrt(1 - y * y) * k;
      at.push([Math.sin(a) * w, y * k, Math.cos(a) * w]);
      const n = (i + 1) % side;
      const [p, q] = [1 + j * side + i, 1 + j * side + n];
      if (j === 0) faces.push(0, p, q);
      else faces.push(p - side, p, q - side, q - side, p, q);
    }
  });
  return { at, faces };
}
/** Cụm lá nhỏ: hai mươi mặt */
function knob(seed: number) {
  const g = lump(1, seed, 0.12, 0);
  const p = g.attributes.position;
  return { at: Array.from({ length: p.count }, (_, i): V3 => [p.getX(i), p.getY(i), p.getZ(i)]), faces: Array.from(g.index!.array) };
}

/** Dáng rừng xa theo bản đồ: cụm lá [x, y, z, bán kính, độ dẹt] (cụm đầu to nhất), tầng thông [bán kính, cao mép dưới, cao tầng, số cánh] */
type Clump = [number, number, number, number, number];
type Tier = [number, number, number, number];
const FAR_SHAPE: Record<string, { clumps: Clump[]; tiers: Tier[] }> = {
  // tán tròn mập, cụm to lệch một bên; thông xoè rộng
  valley: {
    clumps: [[0.04, 1.0, 0, 0.56, 0.86], [-0.4, 0.84, 0.16, 0.34, 0.85], [0.42, 0.86, 0.14, 0.31, 0.85], [-0.08, 1.38, 0.02, 0.36, 0.85]],
    tiers: [[0.6, 0.3, 0.85, 6], [0.46, 0.76, 0.75, 5], [0.31, 1.2, 0.75, 4]],
  },
  // rừng sương: tán nhiều tầng dẹt, thông cao gầy rủ cánh
  mist: {
    clumps: [[0, 0.82, 0, 0.6, 0.55], [0.1, 1.2, 0.02, 0.46, 0.62], [-0.08, 1.54, -0.02, 0.31, 0.75]],
    tiers: [[0.52, 0.3, 1.0, 6], [0.4, 0.86, 0.9, 5], [0.27, 1.4, 0.9, 4]],
  },
  // dung nham: tán lửa loe rộng trên cao; thông cháy khẳng khiu, tầng thưa
  lava: {
    clumps: [[0.02, 1.16, 0, 0.6, 0.55], [-0.42, 1.0, 0.1, 0.32, 0.62], [0.46, 1.08, 0.08, 0.28, 0.65], [0.1, 1.46, 0, 0.36, 0.7]],
    tiers: [[0.5, 0.42, 0.62, 6], [0.38, 0.9, 0.6, 5], [0.25, 1.34, 0.72, 4]],
  },
};
/** Cây gần thêm vài cụm con cho tán lồi lõm */
const NEAR_CLUMPS: Record<string, Clump[]> = {
  valley: [[0.2, 1.22, 0.26, 0.27, 0.85], [-0.36, 1.16, -0.12, 0.26, 0.85], [0.1, 0.8, 0.44, 0.25, 0.8]],
  mist: [[-0.34, 1.0, 0.2, 0.28, 0.6], [0.36, 0.98, -0.1, 0.27, 0.6]],
  lava: [[-0.18, 1.4, 0.16, 0.24, 0.7], [0.12, 1.02, 0.42, 0.26, 0.6]],
};
const SUN: V3 = [-0.45, 0.7, 0.55];

/**
 * Cây rừng ở xa, trồng hàng trăm cây nên dựng tay từng tam giác: tán nhiều cụm (bỏ mặt chìm trong cụm khác), thông mép tầng răng cưa.
 * Trên sáng dưới tối, kẽ giữa các cụm và gầm tầng sẫm lại, vẽ sẵn bằng màu đỉnh.
 */
export function farTree(pine: boolean, dark: string, light: string, mapId = "valley", near = 0) {
  const far = FAR_SHAPE[mapId] ?? FAR_SHAPE.valley;
  // cây gần (`near` = số gieo): cùng dáng với rừng xa, mịn hơn và nhiều cụm hơn
  const shape = near ? { clumps: [...far.clumps, ...(NEAR_CLUMPS[mapId] ?? NEAR_CLUMPS.valley)], tiers: far.tiers.map(([a, b, h, n]): Tier => [a, b, h, n + 2]) } : far;
  return grow(pine, dark, light, shape, near, mapId === "lava" ? ["#33202e", "#6b4450"] : ["#5f3b22", "#8a5a36"]);
}

/** `bark` = null: bụi cây, không có thân */
function grow(pine: boolean, dark: string, light: string, shape: { clumps: Clump[]; tiers: Tier[] }, near: number, bark: [string, string] | null) {
  const lo = new THREE.Color(dark);
  const hi = new THREE.Color(light);
  const c = new THREE.Color();
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  /** `k` = 0 tối … 1 sáng, `dim` = bóng khuất */
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, k: number, dim: number, from = lo, to = hi) => {
    const l = Math.hypot(nx, ny, nz) || 1;
    const sun = (nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) / l;
    c.copy(from).lerp(to, Math.min(1, Math.max(0, k + sun * 0.22))).multiplyScalar(dim);
    pos.push(x, y, z);
    nrm.push(nx / l, ny / l, nz / l);
    col.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  };
  // thân: nón bốn cạnh, ngọn giấu trong tán
  if (bark) {
    const [b0, b1] = bark.map((k) => new THREE.Color(k));
    const legs = near ? 7 : 4;
    const foot = Array.from({ length: legs }, (_, i) => {
      const [x, z] = [Math.sin((i / legs) * Math.PI * 2), Math.cos((i / legs) * Math.PI * 2)];
      const r = near && i % 2 ? 0.12 : 0.15 + (near ? 0.03 : 0);
      return put(x * r, 0, z * r, x, 0.2, z, 0.2, 1, b0, b1);
    });
    const tip = put(0, 1.15, 0, 0, 1, 0, 0.6, 0.8, b0, b1);
    for (let i = 0; i < legs; i++) index.push(foot[i], foot[(i + 1) % legs], tip);
  }

  if (pine) {
    const top = shape.tiers[2][1] + shape.tiers[2][2];
    shape.tiers.forEach(([rad, y, h, points], t) => {
      const n = points * 2;
      const k = (y - 0.2) / top;
      // đầu tầng nằm dưới gầm tầng trên nên tối, mũi cánh bắt sáng
      const peak = put(0, y + h, 0, 0, 1, 0.15, t === 2 ? 1 : k * 0.6, t === 2 ? 1.08 : 0.5);
      const hem = Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2 + t * 0.9;
        const out = i % 2 === 0;
        const r = rad * (out ? 1.08 : 0.8);
        return put(Math.sin(a) * r, y + (out ? -0.05 : 0.07), Math.cos(a) * r, Math.sin(a), 0.55, Math.cos(a), out ? 0.45 + k * 0.6 : 0.15 + k * 0.5, out ? 1 : 0.78);
      });
      if (!near) {
        for (let i = 0; i < n; i++) index.push(hem[i], hem[(i + 1) % n], peak);
        return;
      }
      // cây gần: thêm một vòng giữa thót vào để tầng lá cong xoè như váy
      const waist = Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2 + t * 0.9;
        const r = rad * (i % 2 === 0 ? 0.56 : 0.46);
        return put(Math.sin(a) * r, y + h * 0.36, Math.cos(a) * r, Math.sin(a), 0.7, Math.cos(a), 0.3 + k * 0.6, i % 2 === 0 ? 0.96 : 0.82);
      });
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        index.push(hem[i], hem[j], waist[i], waist[i], hem[j], waist[j], waist[i], waist[j], peak);
      }
    });
  } else {
    const min = Math.min(...shape.clumps.map((m) => m[1] - m[3] * m[4]));
    const max = Math.max(...shape.clumps.map((m) => m[1] + m[3] * m[4]));
    /** Khoảng cách tới tâm cụm tính theo bán kính: < 1 là nằm trong */
    const depth = (m: Clump, x: number, y: number, z: number) => Math.hypot((x - m[0]) / m[3], (y - m[1]) / (m[3] * m[4]), (z - m[2]) / m[3]);
    shape.clumps.forEach((m, j) => {
      const [cx, cy, cz, r, flat] = m;
      const ball = near ? dome(near * 17 + j, j === 0 ? 12 : 9, [0.86, 0.45, -0.05, -0.6]) : j === 0 ? dome(41) : knob(41 + j);
      const others = shape.clumps.filter((o) => o !== m);
      const at = ball.at.map(([x, y, z]): V3 => [cx + x * r, cy + y * r * flat, cz + z * r]);
      const ids = new Map<number, number>();
      const vert = (i: number) => {
        const hit = ids.get(i);
        if (hit != null) return hit;
        const [x, y, z] = at[i];
        const [nx, ny, nz] = ball.at[i];
        const open = Math.min(1, Math.max(0, (Math.min(...others.map((o) => depth(o, x, y, z))) - 0.85) / 0.5));
        const id = put(x, y, z, nx, ny / flat, nz, ((y - min) / (max - min)) * 1.15 - 0.2 + ny * 0.12, 0.5 + 0.54 * open);
        ids.set(i, id);
        return id;
      };
      for (let i = 0; i < ball.faces.length; i += 3) {
        const f = ball.faces.slice(i, i + 3);
        // bỏ mặt chìm trong cụm khác và mặt gầm tán
        if (!others.some((o) => f.every((v) => depth(o, ...at[v]) < 0.96)) && f.reduce((h, v) => h + ball.at[v][1], 0) > -2.1) index.push(...f.map(vert));
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

export function bushGeometry() {
  return grow(false, "#3a8a33", "#b2e45c", { clumps: [[0, 0.17, 0, 0.29, 0.85], [0.26, 0.1, 0.08, 0.2, 0.85], [-0.22, 0.1, -0.04, 0.18, 0.85], [0.03, 0.09, 0.22, 0.17, 0.8]], tiers: [] }, 21, null);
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
  // đường có hàng trăm viên: bỏ những mặt chìm hẳn dưới đất
  const g = paint(lump(0.22, 88, 0.2, 1), "#8e8577", "#ffffff", [0, 0.07, 0], [0, 0, 0], [0.75, 0.7, 1.15], true);
  const p = g.attributes.position;
  const keep = Array.from({ length: p.count / 3 }, (_, i) => i * 3).filter((i) => Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2)) > 0.015);
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k].array as Float32Array;
    g.setAttribute(k, new THREE.BufferAttribute(Float32Array.from(keep.flatMap((i) => [...a.slice(i * 3, i * 3 + 9)])), 3));
  }
  return merge([g]);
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
