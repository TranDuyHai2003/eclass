/**
 * Bản đồ "Thung Lũng Pha Lê" (GĐ 1): đường đá uốn khúc từ cổng quái (trái trên) tới Pha Lê (phải),
 * 8 bệ xây tháp. Toạ độ thế giới (x, z), 1 đơn vị = 1 ô; trục y hướng lên (dùng ở phần vẽ).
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
};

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
