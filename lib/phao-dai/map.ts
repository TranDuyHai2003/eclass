/**
 * Bản đồ: đường từ cổng quái (mép trái) tới Pha Lê + các bệ xây tháp + đàn quái riêng.
 * Toạ độ thế giới (x, z), 1 đơn vị = 1 ô; trục y hướng lên (dùng ở phần vẽ).
 * Mỗi bản đồ một kiểu đường: Thung Lũng uốn chữ S, Đèo Sương Mù xoắn ốc vào giữa đảo, Cầu Dung Nham hai ngả nhập một.
 * Thứ tự bệ: bệ tốt nhất (ôm nhiều đường) trước — bot cân bằng xây theo thứ tự này.
 */
import type { EnemyKind, EnemyRole, SpawnGroup } from "./config";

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
  /** Các ngả đường (đã làm cong, điểm cách nhau ~0,4 ô); ngả nào cũng kết thúc trước Pha Lê */
  paths: Vec2[][];
  /** Đàn quái riêng của bản đồ: mỗi vai một con */
  roster: Record<EnemyRole, EnemyKind>;
  /** Bộ đợt riêng (cùng số đợt với WAVES); bỏ trống = bộ của Thung Lũng */
  waves?: SpawnGroup[][];
  pads: Vec2[];
  /** Vị trí Pha Lê (cuối đường) */
  core: Vec2;
  /** Pha Lê của nhà thứ hai (chế độ đối kháng): có thì đầu đường là một ngôi nhà, không phải cổng quái */
  core2?: Vec2;
  /** Chỗ đặt lâu đài của từng Pha Lê; bỏ trống thì phần vẽ tự tìm chỗ trống cạnh Pha Lê */
  castles?: Vec2[];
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
  paths: [
    roadCurve([[-11, -3.6], [-8.2, -4.3], [-5.2, -2.6], [-5, 1.2], [-2.6, 3.7], [0.4, 2.4], [1.2, -1.6], [4, -4.2], [6.8, -2.6], [6.9, 0.9], [8.6, 2.2]]),
  ],
  roster: { runner: "wolf", tank: "golem", flyer: "bat", boss: "boar" },
  pads: [
    { x: 4, z: -1.8 },
    { x: -2.2, z: 1.2 },
    { x: -7.6, z: -2 },
    { x: -2.6, z: -2.2 },
    { x: 3, z: 1.4 },
    { x: 3.4, z: -6.2 },
    { x: 0.2, z: 4.6 },
    { x: -6.8, z: 2.2 },
    { x: 1.2, z: -4.8 },
  ],
  core: { x: 9.6, z: 2.2 },
  hpMul: 1.12,
  blurb: "Đường uốn lượn giữa đồng xanh. Sói chạy theo bầy, Heo Rừng Chúa húc ở đợt cuối.",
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
  paths: [
    roadCurve([[-11, -5.4], [-6, -5.6], [0, -5.2], [5.5, -5.6], [9.2, -3.8], [9.6, 0], [8.2, 3.9], [3, 5.4], [-2.5, 5.2], [-7, 4.6], [-8.2, 1.4], [-5.6, -0.9], [-2, -0.4], [-0.6, -0.2]]),
  ],
  roster: { runner: "shroom", tank: "treant", flyer: "wisp", boss: "stag" },
  waves: [
    [{ enemy: "runner", count: 8, gap: 1.1, delay: 0 }],
    [{ enemy: "runner", count: 8, gap: 0.9, delay: 0 }, { enemy: "flyer", count: 4, gap: 1.1, delay: 5 }],
    [{ enemy: "tank", count: 3, gap: 2.4, delay: 0 }, { enemy: "runner", count: 8, gap: 0.8, delay: 3 }],
    [{ enemy: "flyer", count: 11, gap: 0.8, delay: 0 }, { enemy: "runner", count: 6, gap: 0.7, delay: 5 }],
    [{ enemy: "tank", count: 4, gap: 1.8, delay: 0 }, { enemy: "tank", count: 1, gap: 1, delay: 3, elite: true }, { enemy: "runner", count: 8, gap: 0.6, delay: 5 }],
    [{ enemy: "flyer", count: 14, gap: 0.6, delay: 0 }, { enemy: "tank", count: 3, gap: 2, delay: 4 }],
    [{ enemy: "runner", count: 16, gap: 0.5, delay: 0 }, { enemy: "runner", count: 1, gap: 1, delay: 2, elite: true }, { enemy: "tank", count: 4, gap: 1.8, delay: 4 }],
    [{ enemy: "tank", count: 7, gap: 1.4, delay: 0 }, { enemy: "tank", count: 1, gap: 1, delay: 4, elite: true }, { enemy: "flyer", count: 8, gap: 0.7, delay: 5 }],
    [{ enemy: "flyer", count: 14, gap: 0.5, delay: 0 }, { enemy: "flyer", count: 1, gap: 1, delay: 3, elite: true }, { enemy: "tank", count: 6, gap: 1.3, delay: 3 }, { enemy: "runner", count: 14, gap: 0.5, delay: 9 }],
    [{ enemy: "boss", count: 1, gap: 1, delay: 0 }, { enemy: "tank", count: 4, gap: 2.2, delay: 2 }, { enemy: "runner", count: 12, gap: 0.7, delay: 5 }, { enemy: "flyer", count: 8, gap: 0.8, delay: 10 }],
  ],
  pads: [
    { x: -6.2, z: 2 },
    { x: -3.6, z: -3 },
    { x: 7.2, z: -3 },
    { x: -3.2, z: 1.8 },
    { x: -6.8, z: -3.2 },
    { x: 6.2, z: 3 },
    { x: 0.4, z: 3.4 },
    { x: -0.6, z: -3.2 },
    { x: 3.8, z: -3.6 },
    { x: 7.6, z: 0.2 },
  ],
  core: { x: 0.5, z: -0.1 },
  hpMul: 1.18,
  blurb: "Đường xoắn ốc vào giữa đảo. Cây Ma tự liền vết thương, Ma Trơi khó bị làm chậm.",
  theme: {
    grass: "#63c79a",
    grassDark: "#37947c",
    path: "#e9dcc0",
    pathEdge: "#a99a86",
    cliff: "#7d7590",
    skyTop: "#7f8fd6",
    skyBottom: "#dfe8fb",
    mountains: "#7d8ea3",
    mist: 0.34,
    trees: 40,
  },
};

export const LAVA_BRIDGE: MapDef = {
  id: "lava",
  name: "Cầu Dung Nham",
  width: 24,
  depth: 16,
  paths: [
    roadCurve([[-11, -5.6], [-9.2, -5.9], [-7.6, -5.6], [-6.6, -4.2], [-6, -2.3], [-4.7, -1.5], [-3.3, -2.3], [-2.1, -3.4], [-0.6, -3.6], [1, -3.8], [2.3, -5.3], [4, -6], [5.6, -5], [5.7, -3.1], [5.5, -1.3], [6.8, 0.1], [8.6, 0.2]]),
    roadCurve([[-11, 5.4], [-9.2, 5.9], [-7.6, 5.6], [-6.6, 4.2], [-6, 2.3], [-4.7, 1.5], [-3.3, 2.3], [-2.1, 3.4], [-0.6, 3.6], [1, 3.8], [2.3, 5.3], [4, 6], [5.6, 5], [5.7, 3.4], [5.5, 1.7], [6.8, 0.3], [8.6, 0.2]]),
  ],
  roster: { runner: "imp", tank: "beetle", flyer: "crow", boss: "lavaGolem" },
  waves: [
    [{ enemy: "runner", count: 9, gap: 1, delay: 0 }],
    [{ enemy: "runner", count: 14, gap: 0.7, delay: 0 }],
    [{ enemy: "flyer", count: 8, gap: 1, delay: 0 }, { enemy: "tank", count: 2, gap: 2.4, delay: 4 }],
    [{ enemy: "runner", count: 10, gap: 0.6, delay: 0 }, { enemy: "tank", count: 3, gap: 2, delay: 5 }, { enemy: "runner", count: 8, gap: 0.5, delay: 11 }],
    [{ enemy: "flyer", count: 10, gap: 0.6, delay: 0 }, { enemy: "flyer", count: 1, gap: 1, delay: 2.5, elite: true }, { enemy: "runner", count: 8, gap: 0.6, delay: 5 }],
    [{ enemy: "tank", count: 6, gap: 1.5, delay: 0 }, { enemy: "runner", count: 12, gap: 0.5, delay: 5 }],
    [{ enemy: "runner", count: 18, gap: 0.4, delay: 0 }, { enemy: "runner", count: 2, gap: 4, delay: 1.5, elite: true }, { enemy: "flyer", count: 8, gap: 0.7, delay: 6 }],
    [{ enemy: "tank", count: 6, gap: 1.3, delay: 0 }, { enemy: "tank", count: 1, gap: 1, delay: 3, elite: true }, { enemy: "flyer", count: 12, gap: 0.6, delay: 4 }],
    [{ enemy: "flyer", count: 12, gap: 0.5, delay: 0 }, { enemy: "tank", count: 7, gap: 1.2, delay: 3 }, { enemy: "runner", count: 20, gap: 0.4, delay: 8 }, { enemy: "runner", count: 1, gap: 1, delay: 9, elite: true }],
    [{ enemy: "boss", count: 1, gap: 1, delay: 0 }, { enemy: "runner", count: 16, gap: 0.6, delay: 2 }, { enemy: "flyer", count: 10, gap: 0.8, delay: 8 }],
  ],
  pads: [
    { x: 3.4, z: 0 },
    { x: -2.7, z: 0 },
    { x: 7.9, z: -2.3 },
    { x: 7.9, z: 2.7 },
    { x: 3.7, z: -3.6 },
    { x: 3.7, z: 3.6 },
    { x: -4.5, z: -3.9 },
    { x: -4.5, z: 3.9 },
    { x: 1.2, z: -1.8 },
    { x: 1.2, z: 1.8 },
    { x: -8.4, z: -3.6 },
    { x: -8.4, z: 3.6 },
  ],
  core: { x: 9.6, z: 0.2 },
  hpMul: 0.6,
  blurb: "Quái tràn qua hai cây cầu rồi nhập một đường. Bọ Giáp rất cứng, Quỷ Lửa chạy rất nhanh.",
  theme: {
    grass: "#8f6a72",
    grassDark: "#644858",
    path: "#e6c3a4",
    pathEdge: "#a6766a",
    cliff: "#54394a",
    skyTop: "#7a2f6b",
    skyBottom: "#ff9d5c",
    mountains: "#8a5a4a",
    mist: 0,
    trees: 26,
    river: { x: -0.6, width: 1.5, color: "#ff6a1a", glow: "#ffb347" },
  },
};

export const MAPS: MapDef[] = [VALLEY, MIST_PASS, LAVA_BRIDGE];
export const mapById = (id: string) => MAPS.find((m) => m.id === id) ?? VALLEY;

/**
 * Đường cong mềm đi qua các điểm mốc (Catmull-Rom hướng tâm, không tạo nút thắt), chia thành đoạn ngắn ~0,4 ô.
 * Hai điểm mốc cùng z liền nhau ở giữa thì đoạn đó gần thẳng (chỗ qua cầu).
 */
export function roadCurve(marks: [number, number][]): Vec2[] {
  const p = marks.map(([x, z]) => ({ x, z }));
  const ghost = (a: Vec2, b: Vec2) => ({ x: 2 * a.x - b.x, z: 2 * a.z - b.z });
  const all = [ghost(p[0], p[1]), ...p, ghost(p[p.length - 1], p[p.length - 2])];
  const out: Vec2[] = [p[0]];
  for (let i = 1; i < all.length - 2; i++) {
    const q = all.slice(i - 1, i + 3);
    const t = [0];
    for (let k = 1; k < 4; k++) t.push(t[k - 1] + Math.sqrt(Math.hypot(q[k].x - q[k - 1].x, q[k].z - q[k - 1].z)));
    const mix = (a: Vec2, b: Vec2, ta: number, tb: number, u: number): Vec2 => {
      const k = (u - ta) / (tb - ta);
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
    };
    const n = Math.max(1, Math.round(Math.hypot(q[2].x - q[1].x, q[2].z - q[1].z) / 0.4));
    for (let s = 1; s <= n; s++) {
      const u = t[1] + ((t[2] - t[1]) * s) / n;
      const a1 = mix(q[0], q[1], t[0], t[1], u);
      const a2 = mix(q[1], q[2], t[1], t[2], u);
      const a3 = mix(q[2], q[3], t[2], t[3], u);
      const c = mix(mix(a1, a2, t[0], t[2], u), mix(a2, a3, t[1], t[3], u), t[1], t[2], u);
      out.push({ x: Math.round(c.x * 1000) / 1000, z: Math.round(c.z * 1000) / 1000 });
    }
  }
  return out;
}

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
  // tìm nhị phân: đường cong có hơn trăm điểm, gọi cho từng con quái mỗi bước
  let i = 1;
  for (let hi = t.cum.length - 1; i < hi; ) {
    const mid = (i + hi) >> 1;
    if (t.cum[mid] < dd) i = mid + 1;
    else hi = mid;
  }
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

/** Khoảng cách tới ngả đường gần nhất của bản đồ */
export const distanceToRoad = (map: Pick<MapDef, "paths">, p: Vec2) => Math.min(...map.paths.map((r) => distanceToPath(r, p)));

/** Điểm trên đường gần `p` nhất: ngả nào, đi được bao xa */
export function nearestOnRoad(lanes: PathTable[], p: Vec2): { lane: number; dist: number } {
  let best = { lane: 0, dist: 0 };
  let bd = Infinity;
  lanes.forEach((t, lane) => {
    for (let i = 1; i < t.points.length; i++) {
      const a = t.points[i - 1];
      const b = t.points[i];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(p.x - (a.x + dx * k), p.z - (a.z + dz * k));
      if (d < bd - 1e-9) {
        bd = d;
        best = { lane, dist: t.cum[i - 1] + (t.cum[i] - t.cum[i - 1]) * k };
      }
    }
  });
  return best;
}
