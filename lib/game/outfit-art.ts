import { BODIES } from "./painted-data";

/**
 * Thân vẽ tay của trang phục thêm sau (22/12/2026): mỗi trang phục một file public/outfits/<id>.webp (+ -skin.webp, vùng da),
 * Heroku phục vụ cùng bản deploy — không dựa vào kho CDN (char-bodies.webp phải tải tay lên CDN, quên là mất hình).
 * Sinh bởi scripts/studio/gen-outfit-bodies.py từ scripts/studio/outfit-src/<id>.png. Mốc = [tâm x, đường cằm y, đáy bàn chân y] trong ô 332×312 (script in ra).
 * Trang phục chưa có tranh thì không ghi ở đây → nhân vật vẽ SVG (Chibi.tsx) như cũ.
 */
export const OUTFIT_BODIES: Record<string, [number, number, number]> = {
  "outfit-idol": [162, 173, 294],
  "outfit-diva": [162, 173, 292],
  "outfit-hero": [162, 173, 293],
  // 22/12: siêu anh hùng nam / nữ
  "outfit-hero-thunder": [162, 173, 298],
  "outfit-hero-forest": [162, 173, 299],
  "outfit-hero-flame": [162, 173, 300],
  "outfit-heroine-sakura": [162, 173, 302],
  "outfit-heroine-ice": [162, 173, 300],
  "outfit-heroine-moon": [162, 173, 301],
  // 22/12: vẽ lại trang phục cũ — ô cũ trong char-bodies.webp cụt chân, kimono / váy hoa khuyết vai (tóc tranh gốc che)
  "outfit-uniform": [162, 173, 295],
  "outfit-tee": [162, 173, 301],
  "outfit-hoodie": [162, 173, 302],
  "outfit-dress": [162, 173, 302],
  "outfit-sport": [162, 173, 297],
  "outfit-scientist": [162, 173, 295],
  "outfit-ninja": [162, 173, 300],
  "outfit-royal": [162, 173, 299],
  "outfit-kimono": [162, 173, 298],
  "outfit-gamer": [162, 173, 301],
  "outfit-wizard": [162, 173, 298],
};

export const outfitBodySrc = (id: string) => `/outfits/${id}.webp`;
export const outfitBodySkinSrc = (id: string) => `/outfits/${id}-skin.webp`;

/**
 * Chỉ số thân của PaintedLook: 0…BODIES.length-1 = ô trong char-bodies.webp (CDN), tiếp theo = OUTFIT_BODIES theo thứ tự khai báo.
 */
export function bodyIndexOf(outfit: string | null): number {
  if (!outfit) return -1;
  // thân vẽ lại (đủ vai, có chân, 22/12) ưu tiên hơn ô cũ trong char-bodies.webp
  const j = Object.keys(OUTFIT_BODIES).indexOf(outfit);
  if (j >= 0) return BODIES.length + j;
  return BODIES.findIndex((b) => b.outfit === outfit);
}

/** `foot`: đáy bàn chân trong ô thân (thân cũ cụt ở mép khung tranh → null) */
export function bodyAt(i: number): { outfit: string; anchor: [number, number]; own: boolean; foot: number | null } {
  if (i < BODIES.length) return { ...BODIES[i], own: false, foot: null };
  const outfit = Object.keys(OUTFIT_BODIES)[i - BODIES.length];
  const [x, chin, foot] = OUTFIT_BODIES[outfit];
  return { outfit, anchor: [x, chin], own: true, foot };
}

/** Khung tranh 332×272 + chỗ tóc trên đầu; thêm chỗ dưới chân cho thân vẽ lại (chân dài quá mép 272 của tranh gốc) */
export const PAINT_TOP = 40; // = HAIR_BACK_TOP
export const PAINT_FEET = 38;
/**
 * viewBox dọc [y, cao] của tranh nhân vật: cao cố định (mọi nhân vật cùng cỡ), đáy = bàn chân (hoặc mép 272 của tranh nguyên)
 * → đứng sát đất, không cắt chân. Đầu ở ô `headChin` = đường cằm của đầu đang dùng.
 */
export function paintViewY(headChin: number | null, body: number | null): [number, number] {
  const h = 272 + PAINT_TOP + PAINT_FEET;
  const b = body === null || headChin === null ? null : bodyAt(body);
  const bottom = b && b.foot !== null ? Math.max(272, headChin! - b.anchor[1] + b.foot + 2) : 272;
  return [bottom - h, h];
}
