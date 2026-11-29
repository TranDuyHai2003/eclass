/**
 * Quần đảo Mạch Nguồn — hằng số, vật phẩm, công thức của lõi mô phỏng nhà máy (docs/ai-reviews/factory-map/PLAN.md).
 * Thuần TypeScript, không phụ thuộc three / React: dùng chung cho Web Worker, luồng chính (dự phòng), test và sau này máy chủ phòng.
 * Mọi đại lượng là SỐ NGUYÊN (tick, đơn vị con của ô, số món) → tất định, phát lại được.
 */

/** nhịp mô phỏng cố định (tick / giây) — độc lập FPS hiển thị */
export const TPS = 20;
export const TICK_MS = 1000 / TPS;
/** một ô băng dài SUB đơn vị con */
export const SUB = 120;
/** khoảng cách tối thiểu giữa hai món trên băng (đơn vị con) → SUB / GAP = 4 món mỗi ô */
export const GAP = 30;
/** tốc độ băng (đơn vị con / tick) → 1 ô / giây */
export const BELT_SPEED = 6;
/** công suất băng (món / phút) = tốc độ / khoảng cách */
export const BELT_PER_MIN = (BELT_SPEED * TPS * 60) / GAP;
/** đầu ra tối đa máy giữ trước khi dừng (đầu ra đầy) */
export const OUT_CAP = 2;
/** đầu vào tối đa máy giữ cho mỗi nguyên liệu = IN_MULT × lượng cần mỗi mẻ */
export const IN_MULT = 2;
/** kho đệm mặc định */
export const CHEST_CAP = 24;

/** hướng: 0 Đông (+x), 1 Nam (+y), 2 Tây (−x), 3 Bắc (−y) — lưới y hướng xuống (khớp trục z của thế giới 3D) */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [1, 0, -1, 0] as const;
export const DY = [0, 1, 0, -1] as const;
export const opposite = (d: number) => ((d + 2) & 3) as Dir;
export const rotCW = (d: number) => ((d + 1) & 3) as Dir;
/** hướng từ ô a tới ô kề b (−1 nếu không kề) */
export function dirBetween(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  for (let d = 0; d < 4; d++) if (DX[d] === dx && DY[d] === dy) return d;
  return -1;
}

/** loại thực thể (một ô mỗi thực thể ở giai đoạn 0) */
export const KIND = {
  EMPTY: 0,
  BELT: 1,
  /** bộ chia: nhận từ phía sau, chia lần lượt cho trái / trước / phải (chỉ các ngả đang nhận) */
  SPLIT: 2,
  /** nguồn: mỗi p1 tick nhả một món p0 ra phía trước */
  SOURCE: 3,
  /** máy theo công thức p0 */
  MACHINE: 4,
  /** kho đệm (FIFO, sức chứa p0), nhả ra phía trước */
  CHEST: 5,
  /** bến / hợp đồng: nhận mọi phía, đếm theo món */
  SINK: 6,
} as const;
export type Kind = (typeof KIND)[keyof typeof KIND];

export const ITEM = { NONE: 0, CRATE: 1, SAND: 2, CORE: 3, FILTER: 4 } as const;
export type ItemId = (typeof ITEM)[keyof typeof ITEM];
export const ITEM_COUNT = 5;

export interface L2 {
  vi: string;
  en: string;
}
export interface ItemDef {
  id: ItemId;
  key: string;
  name: L2;
  color: string;
}
export const ITEMS: Record<number, ItemDef> = {
  [ITEM.CRATE]: { id: ITEM.CRATE, key: "crate", name: { vi: "Kiện hàng", en: "Crate" }, color: "#c98a4b" },
  [ITEM.SAND]: { id: ITEM.SAND, key: "sand", name: { vi: "Cát thạch anh", en: "Quartz sand" }, color: "#f1d98a" },
  [ITEM.CORE]: { id: ITEM.CORE, key: "core", name: { vi: "Lõi lọc", en: "Filter core" }, color: "#7fd6ff" },
  [ITEM.FILTER]: { id: ITEM.FILTER, key: "filter", name: { vi: "Bộ lọc nước", en: "Water filter" }, color: "#5ce0a4" },
};

export interface Recipe {
  id: number;
  key: "press" | "assemble";
  name: L2;
  /** nguyên liệu mỗi mẻ (tối đa 2 loại) */
  inputs: readonly (readonly [ItemId, number])[];
  out: ItemId;
  outN: number;
  /** thời gian một mẻ (tick) */
  ticks: number;
}
export const RECIPES: readonly Recipe[] = [
  { id: 0, key: "press", name: { vi: "Lò ép lõi", en: "Core press" }, inputs: [[ITEM.SAND, 1]], out: ITEM.CORE, outN: 1, ticks: 80 },
  { id: 1, key: "assemble", name: { vi: "Máy lắp bộ lọc", en: "Filter assembler" }, inputs: [[ITEM.CORE, 1]], out: ITEM.FILTER, outN: 1, ticks: 120 },
];
export const RECIPE = { PRESS: 0, ASSEMBLE: 1 } as const;

/** sản lượng lý thuyết của một máy (món / phút) */
export const recipePerMin = (r: Recipe) => (r.outN * TPS * 60) / r.ticks;
/** tick mỗi giờ — tốc độ nguồn lưu theo món / GIỜ (số nguyên) để 9 món / phút (chu kỳ 133⅓ tick) vẫn chính xác */
export const TICKS_PER_HOUR = TPS * 3600;
/**
 * Khoảng chờ (tick) trước lần nhả thứ n + 1 của nguồn tốc độ `perHour`: ⌊(n+1)·T/r⌋ − ⌊n·T/r⌋ → trung bình đúng T/r,
 * vd. 540 món/giờ (9/phút) → 133, 133, 134, … (không trôi).
 */
export function sourceGap(perHour: number, n: number): number {
  const r = Math.max(1, perHour);
  return Math.max(1, Math.floor(((n + 1) * TICKS_PER_HOUR) / r) - Math.floor((n * TICKS_PER_HOUR) / r));
}
