/**
 * Bản đồ: đường đá từ cổng quái (mép trái) tới Pha Lê (phải) + các bệ xây tháp.
 * Toạ độ thế giới (x, z), 1 đơn vị = 1 ô; trục y hướng lên (dùng ở phần vẽ).
 * GĐ 1: Thung Lũng Pha Lê. GĐ 2: thêm Đèo Sương Mù (đường dài), Cầu Dung Nham (đường ngắn, sông dung nham).
 * Thứ tự bệ: bệ tốt nhất (giữa đường) trước — bot cân bằng xây theo thứ tự này.
 */

export interface Vec2 {
  x: number;
  z: number;
}

export interface MapDef {
  id: string;
  name: string;
  /** Kích thước nền (rộng theo x, sâu theo z), tâm ở gốc toạ độ */
  width: number;
  depth: number;
  path: Vec2[];
  pads: Vec2[];
  /** Vị trí Pha Lê (cuối đường) */
  core: Vec2;
  /** Hệ số máu quái riêng bản đồ (cân bằng theo độ dài đường) */
  hpMul: number;
  /** Mô tả ngắn ở màn chọn */
  blurb: string;
  theme: MapTheme;
}

/** Bảng màu + trang trí của bản đồ (chỉ phần vẽ dùng) */
export interface MapTheme {
  grass: string;
  grassDark: string;
  path: string;
  pathEdge: string;
  cliff: string;
  skyTop: string;
  skyBottom: string;
  mountains: string;
  /** Sương mù (0 = không) */
  mist: number;
  trees: number;
  /** Sông (dung nham / nước) chạy dọc trục z tại x, có cầu chỗ đường cắt qua */
  river?: { x: number; width: number; color: string; glow: string };
}

export const VALLEY: MapDef = {
  id: "valley",
  name: "Thung Lũng Pha Lê",
  width: 24,
  depth: 16,
  path: [
    { x: -11, z: -4 },
    { x: -5, z: -4 },
    { x: -5, z: 3 },
    { x: 0, z: 3 },
    { x: 0, z: -3 },
    { x: 5, z: -3 },
    { x: 5, z: 2 },
    { x: 8.6, z: 2 },
  ],
  pads: [
    { x: -2.5, z: 0 },
    { x: 2.5, z: 0 },
    { x: -7.6, z: -1.8 },
    { x: 7.4, z: -0.4 },
    { x: 2.5, z: -5.4 },
    { x: -7.4, z: 1.6 },
    { x: -2.5, z: 5.3 },
    { x: 7.4, z: 4.4 },
  ],
  core: { x: 9.6, z: 2 },
  hpMul: 1,
  blurb: "Đường uốn khúc giữa thung lũng xanh. Bản đồ đầu tiên.",
  theme: {
    grass: "#9bd84e",
    grassDark: "#62b544",
    path: "#f3d79a",
    pathEdge: "#d3a75f",
    cliff: "#a8744a",
    skyTop: "#2f9df0",
    skyBottom: "#c9f0ff",
    mountains: "#8fb4d6",
    mist: 0,
    trees: 46,
  },
};

export const MIST_PASS: MapDef = {
  id: "mist",
  name: "Đèo Sương Mù",
  width: 24,
  depth: 16,
  path: [
    { x: -11, z: -5 },
    { x: -7, z: -5 },
    { x: -7, z: 5 },
    { x: -2, z: 5 },
    { x: -2, z: -5 },
    { x: 3, z: -5 },
    { x: 3, z: 5 },
    { x: 7, z: 5 },
    { x: 7, z: 0 },
    { x: 8.6, z: 0 },
  ],
  pads: [
    { x: -4.5, z: 0.5 },
    { x: 0.5, z: -0.5 },
    { x: -4.5, z: -3.2 },
    { x: 0.5, z: 3.2 },
    { x: 5, z: 2 },
    { x: -9, z: -2 },
    { x: 5, z: -2.5 },
    { x: -9.5, z: 2 },
    { x: 8.5, z: 3.5 },
  ],
  core: { x: 9.6, z: 0 },
  hpMul: 1.1,
  blurb: "Đường đèo dài ngoằn ngoèo trong sương. Quái trâu hơn nhưng đi lâu hơn.",
  theme: {
    grass: "#7fcf9c",
    grassDark: "#4fa585",
    path: "#e3dccb",
    pathEdge: "#b3a893",
    cliff: "#7d7590",
    skyTop: "#7f8fd6",
    skyBottom: "#dfe8fb",
    mountains: "#7d8ea3",
    mist: 0.55,
    trees: 40,
  },
};

export const LAVA_BRIDGE: MapDef = {
  id: "lava",
  name: "Cầu Dung Nham",
  width: 24,
  depth: 16,
  path: [
    { x: -11, z: 2 },
    { x: -4, z: 2 },
    { x: -4, z: -4 },
    { x: 2, z: -4 },
    { x: 2, z: 3 },
    { x: 8.6, z: 3 },
  ],
  pads: [
    { x: -1.8, z: -1.8 },
    { x: 4.4, z: 0.6 },
    { x: -6.5, z: -0.4 },
    { x: -0.6, z: -6.4 },
    { x: 4.4, z: 5.4 },
    { x: -8, z: 4.4 },
    { x: 8.6, z: 0.6 },
    { x: -9.5, z: -0.4 },
    { x: 8.6, z: 5.6 },
  ],
  core: { x: 9.6, z: 3 },
  hpMul: 0.8,
  blurb: "Đường ngắn qua sông dung nham — quái tới Pha Lê rất nhanh. Khó nhất.",
  theme: {
    grass: "#b58a5c",
    grassDark: "#8a6247",
    path: "#e0bd94",
    pathEdge: "#a87a58",
    cliff: "#5c3f3f",
    skyTop: "#7a2f6b",
    skyBottom: "#ff9d5c",
    mountains: "#8a5a4a",
    mist: 0,
    trees: 26,
    river: { x: 6.3, width: 1.4, color: "#ff6a1a", glow: "#ffb347" },
  },
};

export const MAPS: MapDef[] = [VALLEY, MIST_PASS, LAVA_BRIDGE];
export const mapById = (id: string) => MAPS.find((m) => m.id === id) ?? VALLEY;

/** Bảng độ dài tích luỹ để tra vị trí theo quãng đường đã đi */
export interface PathTable {
  points: Vec2[];
  /** cum[i] = độ dài từ điểm 0 tới điểm i */
  cum: number[];
  length: number;
}

export function pathTable(points: Vec2[]): PathTable {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  }
  return { points, cum, length: cum[cum.length - 1] };
}

/** Vị trí + hướng (radian, quanh trục y) tại quãng đường `d` */
export function pointAt(t: PathTable, d: number): { x: number; z: number; angle: number } {
  const dd = Math.max(0, Math.min(t.length, d));
  let i = 1;
  while (i < t.cum.length - 1 && t.cum[i] < dd) i++;
  const a = t.points[i - 1];
  const b = t.points[i];
  const seg = t.cum[i] - t.cum[i - 1] || 1;
  const k = (dd - t.cum[i - 1]) / seg;
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, angle: Math.atan2(b.x - a.x, b.z - a.z) };
}

/** Khoảng cách ngắn nhất từ một điểm tới đường đi (để kiểm bệ không nằm trên đường) */
export function distanceToPath(points: Vec2[], p: Vec2): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz || 1;
    const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
    best = Math.min(best, Math.hypot(p.x - (a.x + dx * k), p.z - (a.z + dz * k)));
  }
  return best;
}
