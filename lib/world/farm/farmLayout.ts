/**
 * Làng Bến Mây · F0 — bố cục cảnh mẫu khoá phong cách (docs/ai-reviews/farm-map/PLAN.md, mục "F0 — cảnh mẫu").
 * Thuần (không three / React): cao độ mặt đất, va chạm, vùng (camera theo khu), danh sách đặt model, ô luống trưng bày.
 *
 * Toạ độ three: +X đông, +Z nam (phía máy quay mặc định), Y lên. Ba bậc:
 *   bậc trên (y 1,8)  z < W2 — nhà nông, cối gió, ruộng nước (mạ), rừng tre phía bắc;
 *   bậc giữa (y 0,9)  W2 < z < W1 — 3 luống trưng bày (mỗi luống đủ 7 trạng thái), kho thóc;
 *   bậc dưới (y 0)    z > W1 — góc làng (cổng, 2 sạp, cột đèn), ao, cầu, kênh đổ vào ao.
 * Tường đá xếp (fk_wall, mặt hướng +Z) chạy dọc z = W1 / W2; bậc đá (fk_stairs) ở x = 4. Kênh nước x = −24 chảy từ suối dưới
 * chân đồi xuống qua hai bậc (thác nhỏ ở khe tường) rồi vào ao.
 */
export const LV = { low: 0, mid: 0.9, top: 1.8 } as const;
/** tường bậc (tâm, theo z) và nửa bề dày */
export const W1 = -1.25;
export const W2 = -10.25;
export const WALL_HALF = 0.25;
/** vùng đi được */
export const BOUNDS = { x0: -26.5, x1: 26.5, z0: -21.8, z1: 20.5 };
/** lưới địa hình (gồm đồi bao quanh) */
export const TERRAIN = { x0: -50, x1: 50, z0: -54, z1: 46 };
export const STAIR_RUN = 2.05;
export const STAIR_HALF = 1.1;
export const STAIRS = [
  { x: 4, wall: W1, y0: LV.low, y1: LV.mid },
  { x: 4, wall: W2, y0: LV.mid, y1: LV.top },
] as const;
export const CHANNEL = { x: -24, half: 0.6, z0: -21.5, z1: 3.6, depth: 0.32, sink: 0.12 } as const;
export const POND = { x: -17.5, z: 8.6, rx: 6.4, rz: 4.7, water: -0.16 } as const;
export const PADDY = { x0: -21.8, x1: -9.2, z0: -20.6, z1: -12.6, water: 1.7, floor: 1.55 } as const;
/** ruộng rào (bậc giữa) + lối vào phía đông */
export const FIELD = { x0: -20.4, x1: -4.4, z0: -9.4, z1: -2.2, gateZ0: -6.4, gateZ1: -4.6 } as const;
export const BRIDGE = { x: -24, z: 1.4, half: 1.6 } as const;
export const HOUSE = { x: 3, z: -16.7 } as const;
export const BARN = { x: 13.2, z: -6 } as const;
export const WINDMILL = { x: 12.6, z: -16.2 } as const;
export const GATE = { x: 14, z: 17.2 } as const;
export const SPAWN = { x: 4, z: 9.5 } as const;
/** F1.5: Bảng Việc Làng (mặt bảng hướng ra sân chợ) + Hộp Thư Lá (cạnh ngã ba) — r = hướng mặt trước (0 = +z) */
export const BOARD = { x: 5.6, z: 7.4, r: 1.25 } as const;
export const MAILBOX = { x: 5.7, z: 1.9, r: 0.6 } as const;
/** Nhà Vá Gió (nhà Bà Gió Ngân, sườn đồi bắc — ngoài vùng chơi, nhìn thấy từ ruộng qua ruộng mạ) + nhà chắp vá nhỏ trong làng */
export const WINDHOUSE = { x: -12, z: -28.5, r: 0.25 } as const;
/** mốc model (toạ độ three so với gốc model, chưa xoay) — PHẢI khớp farm_kit.json `anchors` (test farmVillage): khói ống đồng,
 *  khói chồng đá (Nhà Vá Gió v2), trục guồng gió, khói nhà chắp vá */
export const KIT_ANCHOR = {
  whSmoke: [1.071, 8.376, -1.722],
  whSmoke2: [-1.93, 8.965, -2.284],
  whWheel: [-2.98, 3.02, 1.16],
  cotSmoke: [0.65, 5.05, -0.65],
} as const;
export const COTTAGES = [
  { x: -5.6, z: 16.2, r: Math.PI + 0.3 },
  { x: 20.8, z: -11.6, r: -1.25 },
] as const;
/**
 * F2 cộng đồng (1/12). Cầu Gom Gỗ: gốc model = mép mố phía làng (mặt ván y = 0), cầu chạy theo −X qua KHE NÚI phía tây (khe khoét
 * trong farmGround), ván theo cung y = GB_ARC.h · sin(π t) từ x = gốc − 1 tới gốc − 7 (khớp scripts/farm-community.py). Đứng ở đầu
 * cầu (GB_AT) để góp gỗ; bia đá khắc tên (GB_STELE) bên bắc. Trọn cầu → đi lên được tới đầu kia (Rừng Lặng còn đóng).
 */
export const GBRIDGE = { x: -26.3, z: 1.4 } as const;
export const GB_ARC = { x0: -1, x1: -7, h: 0.45, planks: 20, half: 0.62 } as const;
export const GB_AT = { x: -25.7, z: 1.4 } as const;
export const GB_STELE = { x: -25.5, z: 3.5, r: Math.PI / 2 } as const;
/** khe núi: tâm x, nửa bề rộng, sâu (m) */
export const GORGE = { x: -30.3, half: 3.0, depth: 2.9 } as const;
/** cầu đã trọn (cảnh đặt theo tiến độ góp gỗ) → mặt cầu đi được */
export const GB_OPEN = { on: false };
/** cao độ mặt cầu tại x (null = ngoài nhịp) — tính cả hai mố */
export function bridgeDeckY(x: number): number | null {
  const lx = x - GBRIDGE.x;
  if (lx > 0.35 || lx < GB_ARC.x1 - 1.3) return null;
  const t = (lx - GB_ARC.x0) / (GB_ARC.x1 - GB_ARC.x0);
  return t <= 0 || t >= 1 ? 0 : GB_ARC.h * Math.sin(Math.PI * t);
}
/** Bến Đèn Trôi: cầu tàu từ mép bờ ao (x, z) chìa theo −X `len` m, mặt ván cao `top` */
export const JETTY = { x: -10.4, z: 9.6, len: 4.2, half: 0.62, top: 0.16 } as const;
/** điểm đứng thả đèn (đầu bến) */
export const LAN_AT = { x: JETTY.x - JETTY.len + 0.5, z: JETTY.z } as const;
export const onJetty = (x: number, z: number) => x <= JETTY.x + 0.1 && x >= JETTY.x - JETTY.len + 0.15 && Math.abs(z - JETTY.z) <= JETTY.half;
/** Chợ Trải Khăn: chỗ trải khăn quanh mép sân chợ (r = hướng mặt trước, quay về sân) */
export const MAT_SPOTS = [
  { x: 8.4, z: 12.2, r: Math.PI },
  { x: 15.6, z: 11.7, r: Math.PI + 0.25 },
  { x: 11.7, z: 14.5, r: Math.PI - 0.12 },
] as const;
/** 0 … 1: bãi đất nện quanh chỗ trải khăn (vẽ như lối đất, không mọc cỏ — nhìn là biết chỗ bày hàng) */
export function matK(x: number, z: number): number {
  let k = 0;
  for (const s of MAT_SPOTS) k = Math.max(k, 1 - smooth(1.05, 1.5, Math.hypot((x - s.x) / 1.25, (z - s.z) / 1.0)));
  return k;
}
/** chỗ có thể có bó cành khô (mỗi ngày game 5 chỗ — lib/world/farm/farmCommunity.ts woodToday) */
export const WOOD_SPOTS: readonly (readonly [number, number])[] = [
  [-23.0, -13.6],
  [-25.4, -6.3],
  [-22.6, -2.9],
  [-0.4, -20.2],
  [7.2, -20.4],
  [23.2, -11.2],
  [23.6, 1.6],
  [-22.4, 12.8],
  [-7.9, 13.4],
  [21.8, 15.2],
  [17.4, -14.4],
  [-13.6, -0.6],
  [0.6, 15.8],
  [24.4, 7.6],
];

/** chỗ đứng để dùng (trước mặt đạo cụ) */
export const frontOf = (o: { x: number; z: number; r: number }, d = 1.2) => ({ x: o.x + Math.sin(o.r) * d, z: o.z + Math.cos(o.r) * d });
/** mặt luống (fk_plot cao 0,12) — cây trồng đặt gốc ở đây */
export const PLOT_TOP = 0.12;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** bậc theo z (có dốc 0,5 m nằm trong lòng tường đá) */
export function terraceLevel(z: number): number {
  if (z <= W2 - WALL_HALF) return LV.top;
  if (z < W2 + WALL_HALF) return lerp(LV.top, LV.mid, (z - (W2 - WALL_HALF)) / (2 * WALL_HALF));
  if (z <= W1 - WALL_HALF) return LV.mid;
  if (z < W1 + WALL_HALF) return lerp(LV.mid, LV.low, (z - (W1 - WALL_HALF)) / (2 * WALL_HALF));
  return LV.low;
}

/** bậc đá: trả cao độ nếu (x, z) trên bậc (kể cả đỉnh tường ngay sau bậc), không thì null */
export function stairAt(x: number, z: number): number | null {
  for (const s of STAIRS) {
    if (Math.abs(x - s.x) > STAIR_HALF) continue;
    const z0 = s.wall + WALL_HALF;
    if (z >= z0 && z <= z0 + STAIR_RUN) return s.y1 - ((z - z0) / STAIR_RUN) * (s.y1 - s.y0);
    if (z >= s.wall - WALL_HALF && z < z0) return s.y1;
  }
  return null;
}

export const pondE = (x: number, z: number) => ((x - POND.x) / POND.rx) ** 2 + ((z - POND.z) / POND.rz) ** 2;
const inPaddy = (x: number, z: number, m = 0) => x > PADDY.x0 - m && x < PADDY.x1 + m && z > PADDY.z0 - m && z < PADDY.z1 + m;

/** độ nhô đồi bao quanh (0 trong vùng chơi) */
function hill(x: number, z: number): number {
  const n = Math.max(0, -z - 23);
  const w = Math.max(0, -x - 28.5);
  const e = Math.max(0, x - 28.5);
  const s = Math.max(0, z - 22.5);
  const d = Math.max(n, w, e, s * 0.8);
  if (d <= 0) return 0;
  // đồi thoai thoải (tầm mắt vẫn thấy trời + dãy núi vẽ trên trời phía sau)
  const rise = 0.16 * n + 0.007 * n * n + 0.16 * w + 0.007 * w * w + 0.16 * e + 0.007 * e * e + 0.08 * s + 0.005 * s * s;
  const bump = (0.6 * Math.sin(x * 0.19 + Math.sin(z * 0.11) * 2) * Math.cos(z * 0.16 + x * 0.05) + 0.4 * Math.sin(x * 0.43 - z * 0.37)) * smooth(0, 8, d);
  return rise + bump * (0.8 + 0.04 * d);
}

/** cao độ mặt đất (bỏ qua mặt nước) — dùng cho cả lưới địa hình lẫn nhân vật */
export function farmGround(x: number, z: number): number {
  const st = stairAt(x, z);
  if (st !== null) return st;
  let y = terraceLevel(z) + hill(x, z);
  // ao: lòng chảo
  const e = pondE(x, z);
  if (e < 1.6) y = Math.min(y, -0.95 * (1 - smooth(0.35, 1.25, e)));
  // kênh: rãnh lòng máng
  const dx = Math.abs(x - CHANNEL.x);
  if (z > CHANNEL.z0 - 0.6 && z < CHANNEL.z1 + 1.2 && dx < CHANNEL.half + 0.35) {
    const k = 1 - smooth(CHANNEL.half - 0.15, CHANNEL.half + 0.35, dx);
    const end = smooth(CHANNEL.z0 - 0.6, CHANNEL.z0, z) * (1 - smooth(CHANNEL.z1 + 0.4, CHANNEL.z1 + 1.2, z));
    y -= CHANNEL.depth * k * end;
  }
  // ruộng nước: lòng ruộng thấp, bờ đất quanh
  if (inPaddy(x, z, 0.4)) {
    const m = Math.min(x - PADDY.x0, PADDY.x1 - x, z - PADDY.z0, PADDY.z1 - z);
    y -= (LV.top - PADDY.floor) * smooth(-0.1, 0.35, m);
  }
  return y - gorgeCut(x, z, y);
}

/** khe núi phía tây (Cầu Gom Gỗ bắc qua): độ khoét (m) — bãi đầu cầu bên kia được san phẳng ngang mặt mố cầu */
function gorgeCut(x: number, z: number, y: number): number {
  if (x > GORGE.x + GORGE.half + 0.6 || x < GORGE.x - GORGE.half - 5) return 0;
  const ex = Math.max(0, -36.2 - x, x - (GBRIDGE.x + GB_ARC.x1 - 1.3));
  const ez = Math.max(0, Math.abs(z - GBRIDGE.z) - 1.6);
  const land = 1 - smooth(0.4, 3.2, Math.hypot(ex, ez));
  const flat = y * land;
  const zk = 1 - smooth(8, 14, Math.abs(z - GBRIDGE.z));
  const wob = 0.25 * Math.sin(z * 0.9) + 0.15 * Math.sin(z * 2.3 + 1);
  const inner = 1 - smooth(GORGE.half - 0.9 + wob, GORGE.half + 0.15 + wob, Math.abs(x - GORGE.x));
  return flat + (y - flat + GORGE.depth) * inner * zk;
}
export const gorgeAt = (x: number, z: number) => gorgeCut(x, z, 0) > 0.3;

/** cao độ chỗ ĐỨNG (nhân vật): mặt ván cầu tàu / mặt cầu Gom Gỗ đã trọn, không thì mặt đất */
export function farmStandY(x: number, z: number): number {
  if (onJetty(x, z)) return JETTY.top;
  if (GB_OPEN.on && Math.abs(z - GBRIDGE.z) < GB_ARC.half + 0.1) {
    const d = bridgeDeckY(x);
    if (d !== null) return d;
  }
  return farmGround(x, z);
}

/** mặt nước tại (x, z) (null = không có nước) */
export function waterAt(x: number, z: number): number | null {
  if (pondE(x, z) < 1.02) return POND.water;
  if (Math.abs(x - CHANNEL.x) < CHANNEL.half && z > CHANNEL.z0 && z < CHANNEL.z1) return terraceLevel(z) - CHANNEL.sink;
  if (inPaddy(x, z)) return PADDY.water;
  return null;
}

// ───────── lối đất (vẽ vào màu địa hình) ─────────
export const PATHS: { pts: [number, number][]; w: number }[] = [
  { pts: [[14, 21], [14, 15.5], [12.6, 9.5], [8.5, 4.4], [4, 3.4]], w: 1.5 },
  { pts: [[4, 3.4], [4, -1]], w: 1.4 },
  { pts: [[4, -1.6], [4, -8.1]], w: 1.4 },
  { pts: [[4, -10.6], [3.6, -13]], w: 1.4 },
  { pts: [[4, -5.5], [-4.4, -5.5]], w: 1.2 },
  { pts: [[4, -6.2], [11, -6.6]], w: 1.1 },
  { pts: [[4, -11.5], [10.6, -13.6]], w: 1.0 },
  { pts: [[8.5, 4.4], [-2, 3.2], [-9.5, 4.6], [-12, 6.6]], w: 1.2 },
  { pts: [[-12, 6.6], [-20, 1.6], [-26, 1.4]], w: 1.0 },
  { pts: [[12.6, 9.5], [20, 8.4]], w: 1.1 },
];
function segDist(px: number, pz: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
}
/** 0 … 1: độ "lối đất" (mép mềm) */
export function pathK(x: number, z: number): number {
  let k = 0;
  for (const p of PATHS)
    for (let i = 0; i < p.pts.length - 1; i++) {
      const d = segDist(x, z, p.pts[i], p.pts[i + 1]);
      // mép lượn nhẹ (không thẳng như kẻ chỉ)
      const wob = 0.12 * Math.sin(x * 1.7 + z * 1.3) + 0.08 * Math.sin(x * 3.1 - z * 2.3);
      k = Math.max(k, 1 - smooth(p.w * 0.5 - 0.2 + wob, p.w * 0.5 + 0.25 + wob, d));
    }
  return k;
}

export type Surface = "grass" | "path" | "field" | "mud" | "bed" | "plaza";
/** loại bề mặt (màu đỉnh địa hình) */
export function surfaceAt(x: number, z: number): Surface {
  if (pondE(x, z) < 1.05) return "bed";
  if (Math.abs(x - CHANNEL.x) < CHANNEL.half + 0.1 && z > CHANNEL.z0 - 0.3 && z < CHANNEL.z1 + 0.6) return "mud";
  if (inPaddy(x, z, -0.15)) return "mud";
  if (x > FIELD.x0 + 0.3 && x < FIELD.x1 - 0.3 && z > FIELD.z0 + 0.3 && z < FIELD.z1 - 0.3) return "field";
  // sân chợ trước hai sạp: đất nện sáng
  if (((x - 11.5) / 5.2) ** 2 + ((z - 8.8) / 3.4) ** 2 < 1) return "plaza";
  if (pathK(x, z) > 0.5) return "path";
  return "grass";
}

// ───────── trưng bày cây trồng (3 luống × 7 trạng thái + nối dài bằng cây khoẻ) ─────────
export const CROPS = ["radish", "cabbage", "tomato"] as const;
export type CropId = (typeof CROPS)[number];
export const CROP_STATES = ["1", "2", "3", "4", "5", "wilt", "dead"] as const;
export type CropState = (typeof CROP_STATES)[number];
export const CROP_NAMES: Record<CropId, { vi: string; en: string }> = {
  radish: { vi: "Củ cải", en: "Radish" },
  cabbage: { vi: "Bắp cải", en: "Cabbage" },
  tomato: { vi: "Cà chua", en: "Tomato" },
};
export const STATE_NAMES: Record<CropState, { vi: string; en: string }> = {
  "1": { vi: "Hạt", en: "Seed" },
  "2": { vi: "Mầm", en: "Sprout" },
  "3": { vi: "Cây non", en: "Young" },
  "4": { vi: "Lớn", en: "Growing" },
  "5": { vi: "Chín", en: "Ripe" },
  wilt: { vi: "Héo", en: "Wilted" },
  dead: { vi: "Chết", en: "Dead" },
};
/** đất đã tưới? (giai đoạn 2–5 đang được chăm; hạt vừa gieo, héo, chết = đất khô) */
export const wetFor = (s: CropState) => s === "2" || s === "3" || s === "4" || s === "5";
/** ô luống để vẽ (F1: crop / state null = đất đã xới, chưa gieo; moist 0…1 = độ ẩm còn lại → đất sẫm dần khi tưới, nhạt dần khi khô) */
export type CropTile = { crop: CropId | null; state: CropState | null; x: number; z: number; wet: boolean; moist?: number; fert?: boolean };
/** lưới ô ruộng 1 m: tâm ô ở (k + 0,5) — con trỏ ô (góc thứ ba) khoá theo lưới này */
export const ROW_Z = [-7.5, -5.5, -3.5] as const;
export const COL_X0 = -19.5;
export const COL_STEP = 1;
export const cellOf = (v: number) => Math.floor(v) + 0.5;
/** ô trước mặt nhân vật (yaw: hướng nhìn, tiến = (sin, cos)) — khoá lưới 1 m */
export function frontCell(x: number, z: number, yaw: number, reach = 0.85): { x: number; z: number } {
  return { x: cellOf(x + Math.sin(yaw) * reach), z: cellOf(z + Math.cos(yaw) * reach) };
}
/** ô có trồng được (trong ruộng rào) */
export const tillable = (x: number, z: number) => surfaceAt(x, z) === "field";
export function showcaseTiles(): CropTile[] {
  const out: CropTile[] = [];
  CROPS.forEach((crop, r) => {
    const z = ROW_Z[r];
    CROP_STATES.forEach((state, c) => out.push({ crop, state, x: COL_X0 + c * COL_STEP, z, wet: wetFor(state) }));
    // nối dài luống bằng cây khoẻ (giai đoạn 4 / 5 xen kẽ) — thành một ruộng thật, không chỉ là bảng mẫu
    for (let c = 7; c < 12; c++) {
      const state: CropState = (c + r) % 3 === 0 ? "4" : "5";
      out.push({ crop, state, x: COL_X0 + c * COL_STEP, z, wet: true });
    }
  });
  return out;
}

// ───────── đặt model ─────────
export type Place = { m: string; x: number; z: number; y?: number; r?: number; s?: number };

/** PRNG nhỏ, tất định */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** đoạn rào quanh ruộng (mỗi đoạn 2 m: tâm + góc quay), chừa lối vào phía đông */
export function fenceRuns(): Place[] {
  const out: Place[] = [];
  const run = (x0: number, z0: number, x1: number, z1: number, skip?: (x: number, z: number) => boolean) => {
    const L = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.round(L / 2);
    const dx = (x1 - x0) / n;
    const dz = (z1 - z0) / n;
    const r = Math.atan2(-dz, dx);
    for (let i = 0; i < n; i++) {
      const cx = x0 + dx * (i + 0.5);
      const cz = z0 + dz * (i + 0.5);
      if (skip?.(cx, cz)) continue;
      out.push({ m: "fk_fence", x: cx, z: cz, r });
      if (i === n - 1 || skip?.(cx + dx, cz + dz)) out.push({ m: "fk_post", x: x0 + dx * (i + 1), z: z0 + dz * (i + 1) });
    }
  };
  const f = FIELD;
  run(f.x0, f.z1, f.x1, f.z1);
  run(f.x1, f.z0, f.x0, f.z0);
  run(f.x0, f.z0, f.x0, f.z1);
  run(f.x1, f.z1, f.x1, f.z0, (_x, z) => z > f.gateZ0 - 0.9 && z < f.gateZ1 + 0.9);
  return out;
}

/** ô ruộng mạ trên bậc trên */
export function riceTufts(step = 0.62): Place[] {
  const out: Place[] = [];
  const r = rng(91);
  for (let z = PADDY.z0 + 0.6; z < PADDY.z1 - 0.4; z += step)
    for (let x = PADDY.x0 + 0.6; x < PADDY.x1 - 0.4; x += step) out.push({ m: "fk_rice", x: x + (r() - 0.5) * 0.08, z: z + (r() - 0.5) * 0.08, y: PADDY.floor, r: r() * 6.28, s: 0.9 + r() * 0.25 });
  return out;
}

export function farmPlaces(): Place[] {
  const P: Place[] = [];
  const add = (m: string, x: number, z: number, r = 0, s = 1, y?: number) => P.push({ m, x, z, r, s, y });
  // công trình
  add("fk_house", HOUSE.x, HOUSE.z);
  add("fk_windmill", WINDMILL.x, WINDMILL.z);
  add("fk_barn", BARN.x, BARN.z, 0);
  add("fk_gate", GATE.x, GATE.z);
  add("fk_stall_a", 9.4, 7.2, 0.12);
  add("fk_stall_b", 14.6, 6.8, -0.28);
  for (const c of COTTAGES) add("fk_cottage", c.x, c.z, c.r);
  for (const [x, z] of [[6.6, 10.6], [11.2, 12.8], [17.4, 10.4], [2.4, 2.0], [5.6, -9.2], [1.6, -12.4]] as const) add("fk_lamp", x, z, 0);
  // bậc + tường
  for (const s of STAIRS) add("fk_stairs", s.x, s.wall + WALL_HALF + STAIR_RUN, 0, 1, s.y0);
  for (const w of [W1, W2]) {
    const yLow = w === W1 ? LV.low : LV.mid;
    // chỉ trong vùng nhìn thấy (ngoài ±31 m: đồi che) — mỗi mô-đun ≈ 1,1k tam giác
    for (let x = -30; x <= 30; x += 2) {
      // khe tường cho thác của kênh
      if (Math.abs(x - CHANNEL.x) < 1.01) continue;
      // khe núi tây: tường dừng ở mép khe
      if (Math.abs(x - GORGE.x) < GORGE.half + 1.1) continue;
      add("fk_wall", x, w, 0, 1, yLow + hill(x, w + 0.5));
    }
  }
  // ruộng
  P.push(...fenceRuns());
  add("fk_scarecrow", -7.6, -6.6, 0.4);
  add("fk_shipbox", -3.0, -8.4, -0.15);
  add("fk_basket", -3.4, -2.9, 0);
  add("fk_basket", 6.2, 8.6, 0.6);
  add("fk_bridge", BRIDGE.x, BRIDGE.z, 0, 1, -0.02);
  P.push(...riceTufts());
  // cây quanh nhà / làng (đặt tay)
  const T: [string, number, number, number?][] = [
    ["fk_tree_sakura", -3.4, -18.6, 1.0],
    ["fk_tree_sakura", 9.0, -19.6, 0.9],
    ["fk_tree_sakura", 8.2, 1.4, 1.05],
    ["fk_tree_sakura", 20.5, 3.4, 0.95],
    ["fk_tree_sakura", -9.0, 11.6, 0.9],
    ["fk_tree_round", 21.5, -4.0, 1.1],
    ["fk_tree_round", 19.0, -17.0, 1.0],
    ["fk_tree_round", -1.2, 13.4, 0.95],
    ["fk_tree_round", 23.5, 13.0, 1.05],
    ["fk_tree_round", -24.5, 13.5, 1.0],
    ["fk_tree_round", 1.0, -7.6, 0.75],
  ];
  for (const [m, x, z, s] of T) add(m, x, z, x * 0.7, s ?? 1);
  for (const [x, z, s] of [[-1.5, -21.3, 1], [5.5, -21.6, 1.1], [-25.4, -16, 1], [-25.6, -8, 0.95], [-25.2, -4.5, 0.9], [25.5, -12, 1.05], [25.2, 0.5, 0.9], [-16.5, -21.7, 1]] as const) add("fk_bamboo", x, z, x, s);
  for (const [x, z] of [[-1.4, -0.4], [6.2, -0.5], [9.6, -0.6], [-6, -9.6], [10, -9.8], [0.6, -14.2], [17.4, 14.6], [10.6, 16.0], [-3.6, 6.0], [22.6, 6.6]] as const) add("fk_bush", x, z, x * 1.3, 0.9 + ((x * 7) % 3) * 0.08);
  for (const [x, z] of [[1.4, 5.8], [7.6, 13.4], [-6.4, 8.2], [5.4, -14.0], [-0.4, -11.6], [16.6, 2.6], [-12.6, 3.4], [19.4, 12.6], [-2.8, -0.2], [12.4, -2.8], [-14.6, -0.6], [8.6, -11.8]] as const) add("fk_flowers", x, z, x, 1);
  // đá ven ao + kênh + thác
  const pr = rng(7);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + pr() * 0.2;
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a)) - Math.atan2(-0.95, -0.3)) < 0.25) continue; // chỗ kênh đổ vào
    const k = 1.02 + pr() * 0.06;
    const rr = pr() * 6;
    const rs = 0.7 + pr() * 0.5;
    // chân Bến Đèn Trôi: bỏ đá (rút đủ số ngẫu nhiên trước khi bỏ → các đá khác giữ nguyên chỗ cũ)
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a)) - Math.atan2((JETTY.z - POND.z) / POND.rz, (JETTY.x - POND.x) / POND.rx)) < 0.3) continue;
    add(i % 3 ? "fk_rock_b" : "fk_rock_a", POND.x + Math.cos(a) * POND.rx * k, POND.z + Math.sin(a) * POND.rz * k, rr, rs, -0.12);
  }
  for (const w of [W1, W2]) {
    add("fk_rock_a", CHANNEL.x - 1.15, w + 0.55, 0.4, 0.65);
    add("fk_rock_b", CHANNEL.x + 1.1, w + 0.5, 1.3, 1.0);
  }
  add("fk_rock_a", CHANNEL.x + 0.2, CHANNEL.z0 - 0.9, 0.3, 1.2);
  add("fk_rock_b", CHANNEL.x - 1.0, CHANNEL.z0 - 0.4, 2.3, 1.3);
  for (const [x, z, s] of [[-7.0, -0.4, 0.8], [22.8, 9.8, 1.1], [17.6, -9.0, 0.9], [-22, -9.6, 0.8]] as const) add("fk_rock_a", x, z, x, s);
  // súng trên ao
  for (const [x, z] of [[-16.4, 7.2], [-19.6, 10.2], [-15.4, 11.7]] as const) add("fk_lily", x, z, x, 1, POND.water + 0.01);
  // F2 cộng đồng: Cầu Gom Gỗ (mố + cọc gãy luôn có; khung / ván / lan can / cổng do farmCommunity.tsx vẽ theo tiến độ), bia đá,
  // Bến Đèn Trôi; đá rải hai vách khe núi
  add("fk_gb_base", GBRIDGE.x, GBRIDGE.z, 0, 1, 0);
  add("fk_gb_stele", GB_STELE.x, GB_STELE.z, GB_STELE.r, 1);
  add("fk_jetty", JETTY.x, JETTY.z, 0, 1, 0);
  const gr = rng(1717);
  // vách khe: đá lớn xếp lởm chởm hai bên (đọc là vách đá, không phải dốc cỏ trơn) + vài tảng nhỏ dưới lòng khe
  for (let i = 0; i < 40; i++) {
    const side = i % 2 ? 1 : -1;
    const z = GBRIDGE.z + (gr() - 0.5) * 24;
    const depth = gr();
    const sc = 1.1 + gr() * 1.4;
    const rot = gr() * 6.28;
    if (Math.abs(z - GBRIDGE.z) < 1.9) continue;
    const x = i % 5 === 4 ? GORGE.x + (depth - 0.5) * 2.4 : GORGE.x + side * (GORGE.half - 0.4 - depth * 1.5);
    add(i % 3 ? "fk_rock_b" : "fk_rock_a", x, z, rot, i % 5 === 4 ? sc * 0.6 : sc);
  }
  // hoa dại + bụi rải trên cỏ (thiên nhiên dày, lốm đốm trắng / vàng / hồng) — tránh lối, nước, chỗ chặn
  const fr = rng(404);
  let nf = 0;
  for (let i = 0; i < 400 && nf < 70; i++) {
    const x = BOUNDS.x0 + 1 + fr() * (BOUNDS.x1 - BOUNDS.x0 - 2);
    const z = BOUNDS.z0 + 1 + fr() * (BOUNDS.z1 - BOUNDS.z0 - 2);
    if (surfaceAt(x, z) !== "grass" || pathK(x, z) > 0.05 || waterAt(x, z) !== null || blockedBase(x, z)) continue;
    if (Math.abs(z - W1) < 1 || Math.abs(z - W2) < 1) continue;
    if (COTTAGES.some((c) => Math.hypot(x - c.x, z - c.z) < 2.6)) continue;
    nf++;
    const rr = fr() * 6.28;
    const sc = nf % 5 === 0 ? 0.7 + fr() * 0.4 : 0.8 + fr() * 0.5;
    // F2: chừa chỗ trải khăn + bó cành khô (bỏ SAU khi rút số ngẫu nhiên → hoa / bụi khác giữ nguyên chỗ, không chắn lối NPC mới)
    if (MAT_SPOTS.some((c) => Math.hypot(x - c.x, z - c.z) < 1.6) || WOOD_SPOTS.some(([wx, wz]) => Math.hypot(x - wx, z - wz) < 1)) continue;
    add(nf % 4 === 0 ? "fk_bush" : "fk_flowers", x, z, rr, sc);
  }
  // đồi bao quanh: tùng + cây tròn + tre, không đè vùng chơi
  const r = rng(2026);
  for (let i = 0; i < 170; i++) {
    const x = TERRAIN.x0 + 4 + r() * (TERRAIN.x1 - TERRAIN.x0 - 8);
    const z = TERRAIN.z0 + 4 + r() * (TERRAIN.z1 - TERRAIN.z0 - 8);
    if (x > BOUNDS.x0 - 1.5 && x < BOUNDS.x1 + 1.5 && z > BOUNDS.z0 - 1.2 && z < BOUNDS.z1 + 1.5) continue;
    if (Math.hypot(x - WINDHOUSE.x, z - WINDHOUSE.z) < 7) continue;
    if (gorgeAt(x, z) || (x < GBRIDGE.x && x > -40 && Math.abs(z - GBRIDGE.z) < 3.2)) continue;
    const far = Math.max(-z - 23, -x - 28, x - 28, z - 22);
    const kind = r();
    add(kind < 0.84 ? "fk_tree_cone" : kind < 0.96 ? "fk_tree_round" : "fk_tree_sakura", x, z, r() * 6.28, 0.85 + r() * 0.5 + Math.min(0.5, Math.max(0, far) * 0.02));
  }
  return P;
}

// ───────── va chạm ─────────
type Circle = { x: number; z: number; r: number };
type Rect = { x0: number; x1: number; z0: number; z1: number };
export const SOLID_RECTS: Rect[] = [
  { x0: HOUSE.x - 3.75, x1: HOUSE.x + 3.75, z0: HOUSE.z - 2.55, z1: HOUSE.z + 3.5 },
  { x0: BARN.x - 2.3, x1: BARN.x + 2.3, z0: BARN.z - 1.9, z1: BARN.z + 1.9 },
  { x0: 9.4 - 1.25, x1: 9.4 + 1.25, z0: 7.2 - 0.55, z1: 7.2 + 0.5 },
  { x0: 14.6 - 1.25, x1: 14.6 + 1.25, z0: 6.8 - 0.6, z1: 6.8 + 0.55 },
  { x0: -3.55, x1: -2.45, z0: -8.8, z1: -8.0 },
];
export function solidCircles(places = farmPlaces()): Circle[] {
  const R: Record<string, number> = { fk_cottage: 1.75, fk_tree_sakura: 0.4, fk_tree_round: 0.4, fk_tree_cone: 0.3, fk_bamboo: 0.75, fk_windmill: 1.1, fk_lamp: 0.28, fk_rock_a: 0.65, fk_scarecrow: 0.2, fk_basket: 0.3, fk_bush: 0.55 };
  const out: Circle[] = [];
  for (const p of places) {
    const r = R[p.m];
    if (r && p.x > BOUNDS.x0 - 2 && p.x < BOUNDS.x1 + 2 && p.z > BOUNDS.z0 - 2 && p.z < BOUNDS.z1 + 2) out.push({ x: p.x, z: p.z, r: r * (p.s ?? 1) });
  }
  for (const s of [-1, 1]) out.push({ x: GATE.x + s * 1.9, z: GATE.z, r: 0.38 });
  // Bảng Việc Làng: hai cột + mặt bảng; Hộp Thư Lá: một cột
  for (const k of [-0.78, 0, 0.78]) out.push({ x: BOARD.x + Math.cos(BOARD.r) * k, z: BOARD.z - Math.sin(BOARD.r) * k, r: 0.3 });
  out.push({ x: MAILBOX.x, z: MAILBOX.z, r: 0.3 });
  out.push({ x: GB_STELE.x, z: GB_STELE.z, r: 0.45 });
  return out;
}
let CIRCLES: Circle[] | null = null;

/** true nếu (x, z) bị chặn (tường bậc ngoài chỗ bậc đá, công trình, nước sâu, rào, ngoài biên) */
export function farmBlocked(x: number, z: number): boolean {
  if (blockedBase(x, z)) return true;
  for (const c of (CIRCLES ??= solidCircles())) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) return true;
  return false;
}
/** va chạm trừ vật tròn (cây, cột…) — dùng được khi đang dựng danh sách đặt model */
function blockedBase(x: number, z: number): boolean {
  // cầu Gom Gỗ đã trọn: đi trên mặt cầu tới mố bên kia (Rừng Lặng chưa mở)
  if (GB_OPEN.on && Math.abs(z - GBRIDGE.z) < GB_ARC.half && x <= BOUNDS.x0 + 0.2 && x > GBRIDGE.x + GB_ARC.x1 - 0.8) return false;
  if (x < BOUNDS.x0 || x > BOUNDS.x1 || z < BOUNDS.z0 || z > BOUNDS.z1) return true;
  // cầu tàu Bến Đèn Trôi: đi được trên mặt ván (nước hai bên chặn)
  if (onJetty(x, z)) return false;
  // tường bậc: chặn trừ đúng bậc đá (kể cả dải 12 cm ngay sau đỉnh tường phía trên — trước đây NPC / người chơi kẹt ở mép bậc trên)
  for (const w of [W1, W2]) if (Math.abs(z - w) < WALL_HALF + 0.12 && stairAt(x, z) === null && stairAt(x, z + 0.15) === null) return true;
  // bậc đá: không bước ngang ra khỏi má bậc (chỉ lên / xuống theo z)
  for (const s of STAIRS) {
    const z0 = s.wall + WALL_HALF;
    if (z > z0 && z < z0 + STAIR_RUN - 0.3 && Math.abs(x - s.x) > STAIR_HALF - 0.05 && Math.abs(x - s.x) < STAIR_HALF + 0.35) return true;
  }
  if (pondE(x, z) < 0.86) return true;
  if (Math.abs(x - CHANNEL.x) < CHANNEL.half + 0.15 && z > CHANNEL.z0 - 0.8 && z < CHANNEL.z1 + 0.4 && Math.abs(z - BRIDGE.z) > 0.55) return true;
  if (inPaddy(x, z, -0.2)) return true;
  for (const r of SOLID_RECTS) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return true;
  // rào ruộng (đường viền chữ nhật, chừa lối vào phía đông)
  const f = FIELD;
  const nearX = (xx: number) => Math.abs(x - xx) < 0.18 && z > f.z0 - 0.1 && z < f.z1 + 0.1;
  const nearZ = (zz: number) => Math.abs(z - zz) < 0.18 && x > f.x0 - 0.1 && x < f.x1 + 0.1;
  if (nearX(f.x0) || nearZ(f.z0) || nearZ(f.z1)) return true;
  if (nearX(f.x1) && !(z > f.gateZ0 && z < f.gateZ1)) return true;
  return false;
}

// ───────── khu (máy quay theo khu) ─────────
export type FarmZone = "home" | "field" | "village";
export function zoneAt(x: number, z: number): FarmZone {
  if (z < W2 + 0.5) return "home";
  if (z < W1 + 1.5 || x < -8) return "field";
  return "village";
}

/**
 * Chỉ đường tới ruộng rào cho người mới (chơi thử mù 1/12: từ chỗ xuất hiện, ruộng ở bậc giữa sau tường đá, lối lên duy nhất là bậc
 * đá hẹp x = 4 — đi chéo là kẹt dọc tường, gợi ý chỉ ghi "Đến gần ô ruộng"). Trả điểm tới KẾ TIẾP theo bậc: bậc dưới → chân bậc đá W1;
 * bậc trên → đầu bậc xuống W2; bậc giữa (hoặc đang trên bậc) → cổng đông của ruộng. null = đã ở trong ruộng.
 */
export function wayToField(x: number, z: number): { x: number; z: number; via: "stairs" | "gate" } | null {
  if (x >= FIELD.x0 && x <= FIELD.x1 && z >= FIELD.z0 && z <= FIELD.z1) return null;
  const [s1, s2] = STAIRS;
  const on = (s: (typeof STAIRS)[number]) => Math.abs(x - s.x) <= STAIR_HALF && z >= s.wall - WALL_HALF && z <= s.wall + WALL_HALF + STAIR_RUN;
  // bậc đá nằm phía +z của tường: chân bậc = mép +z, đỉnh = sau tường (−z)
  const foot = (s: (typeof STAIRS)[number]) => ({ x: s.x, z: s.wall + WALL_HALF + STAIR_RUN + 0.6 });
  const top = (s: (typeof STAIRS)[number]) => ({ x: s.x, z: s.wall - WALL_HALF - 0.8 });
  const near = (p: { x: number; z: number }) => Math.hypot(x - p.x, z - p.z) <= 1.2;
  // bậc dưới (hoặc đang leo bậc W1): tới chân bậc rồi leo thẳng lên
  if (on(s1)) return { ...top(s1), via: "stairs" };
  if (z > s1.wall + WALL_HALF) return { ...(near(foot(s1)) ? top(s1) : foot(s1)), via: "stairs" };
  // bậc trên (hoặc đang xuống bậc W2): tới đầu bậc rồi xuống thẳng
  if (on(s2)) return { ...foot(s2), via: "stairs" };
  if (z < s2.wall - WALL_HALF) return { ...(near(top(s2)) ? foot(s2) : top(s2)), via: "stairs" };
  // bậc giữa: cổng phía đông của ruộng, tới cổng rồi bước thẳng vào trong
  const gz = (FIELD.gateZ0 + FIELD.gateZ1) / 2;
  return near({ x: FIELD.x1 + 0.8, z: gz }) ? { x: FIELD.x1 - 1.2, z: gz, via: "gate" } : { x: FIELD.x1 + 0.8, z: gz, via: "gate" };
}
const WAY_ARROWS = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"] as const;
/** mũi tên theo MÀN HÌNH (máy quay: yaw 0 nhìn về −z, như store `camYaw`) + khoảng cách (m) từ (x, z) tới điểm (tx, tz) */
export function wayArrow(x: number, z: number, tx: number, tz: number, camYaw: number): { arrow: string; m: number } {
  const dx = tx - x;
  const dz = tz - z;
  const fwd = dx * -Math.sin(camYaw) + dz * -Math.cos(camYaw);
  const right = dx * Math.cos(camYaw) + dz * -Math.sin(camYaw);
  const k = (((Math.round(Math.atan2(right, fwd) / (Math.PI / 4)) % 8) + 8) % 8) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  return { arrow: WAY_ARROWS[k], m: Math.max(1, Math.round(Math.hypot(dx, dz))) };
}
