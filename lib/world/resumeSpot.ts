/**
 * "Tiếp tục" về đúng CHỖ ĐỨNG lần trước (logic thuần — có test): mỗi khu nhớ một chỗ an toàn gần nhất.
 *
 *  • Chỉ ghi khi chắc chắn an toàn: đang đứng trên mặt đất, không bơi, không gục, không chuyển cảnh, không mở bảng /
 *    lời thoại / thử thách — và nằm trong vùng an toàn của khu (SPOT_RULES: khoảng cao + bán kính).
 *  • Khu không có trong SPOT_RULES → luôn về điểm xuất phát (vd. Vùng Kỳ quan: voxel chưa dựng xong khi vừa vào → rơi;
 *    Quần đảo Xuyến: trọng lực kỳ dị; Bờ Sóng: thuỷ triều dâng; Siren: đấu trường boss; Nghịch lý: câu đố dịch chuyển;
 *    Thư khố: bố cục đang đổi).
 *  • Chỗ quá cũ (SPOT_MAX_AGE) hoặc sát điểm xuất phát → bỏ (dùng điểm xuất phát như cũ).
 * Lưu: localStorage "world.spots" (components/world/resumeSpot.ts đọc / ghi).
 */

export interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** lúc ghi (ms, Date.now) */
  at: number;
}
export type Spots = Readonly<Record<string, Spot>>;

export interface SpotRule {
  /** khoảng cao chấp nhận [thấp, cao] */
  y: readonly [number, number];
  /** bán kính ngang tối đa tính từ gốc toạ độ của khu */
  r: number;
}

/** khu được nhớ chỗ đứng + vùng an toàn */
export const SPOT_RULES: Readonly<Record<string, SpotRule>> = {
  study: { y: [-1, 4], r: 40 },
  bazaar: { y: [-1, 8], r: 80 },
  babel: { y: [-60, 60], r: 60 },
  impossible: { y: [-2, 120], r: 220 },
};

export const SPOT_MAX_AGE = 14 * 24 * 3600 * 1000;
/** gần điểm xuất phát hơn ngần này → không cần nhớ */
export const SPOT_MIN_FROM_SPAWN = 2;
/** đi xa hơn ngần này mới ghi lại (đỡ ghi liên tục khi đứng yên) */
export const SPOT_MIN_MOVE = 0.75;

export interface SpotCtx {
  grounded: boolean;
  swimming?: boolean;
  /** đang gục / chuyển cảnh / có bảng / lời thoại / thử thách */
  busy?: boolean;
}

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** chỗ đang đứng có an toàn để nhớ không */
export function spotOk(scene: string, p: { x: number; y: number; z: number }, ctx: SpotCtx): boolean {
  const rule = SPOT_RULES[scene];
  if (!rule || !ctx.grounded || ctx.swimming || ctx.busy) return false;
  if (!fin(p.x) || !fin(p.y) || !fin(p.z)) return false;
  if (p.y < rule.y[0] || p.y > rule.y[1]) return false;
  return Math.hypot(p.x, p.z) <= rule.r;
}

/** ghi chỗ mới cho khu; trả lại đúng `spots` nếu chưa đi đủ xa (không cần lưu) */
export function recordSpot(spots: Spots, scene: string, s: Spot): Spots {
  const old = spots[scene];
  if (old && Math.hypot(old.x - s.x, old.y - s.y, old.z - s.z) < SPOT_MIN_MOVE) return spots;
  const r = (v: number) => Math.round(v * 100) / 100;
  return { ...spots, [scene]: { x: r(s.x), y: r(s.y), z: r(s.z), yaw: r(s.yaw), at: s.at } };
}

/** đọc dữ liệu đã lưu: bỏ khu lạ, số hỏng, chỗ ngoài vùng an toàn, chỗ quá cũ */
export function sanitizeSpots(raw: unknown, now: number): Record<string, Spot> {
  const out: Record<string, Spot> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!SPOT_RULES[k] || !v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    if (!fin(o.x) || !fin(o.y) || !fin(o.z) || !fin(o.at)) continue;
    const yaw = fin(o.yaw) ? o.yaw : 0;
    if (now - o.at > SPOT_MAX_AGE || o.at > now + 60_000) continue;
    if (!spotOk(k, { x: o.x, y: o.y, z: o.z }, { grounded: true })) continue;
    out[k] = { x: o.x, y: o.y, z: o.z, yaw, at: o.at };
  }
  return out;
}

/** chỗ để "Tiếp tục" ở khu `scene` (null = về điểm xuất phát) */
export function resumeSpot(spots: Spots, scene: string, now: number, spawn?: { x: number; z: number }): Spot | null {
  const s = sanitizeSpots({ [scene]: spots[scene] }, now)[scene];
  if (!s) return null;
  if (spawn && Math.hypot(s.x - spawn.x, s.z - spawn.z) < SPOT_MIN_FROM_SPAWN) return null;
  return s;
}
