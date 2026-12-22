import { BODIES } from "./painted-data";

/**
 * Thân vẽ tay của trang phục thêm sau (22/12/2026): mỗi trang phục một file public/outfits/<id>.webp (+ -skin.webp, vùng da),
 * Heroku phục vụ cùng bản deploy — không dựa vào kho CDN (char-bodies.webp phải tải tay lên CDN, quên là mất hình).
 * Sinh bởi scripts/studio/gen-outfit-bodies.py từ scripts/studio/outfit-src/<id>.png. Mốc = [tâm x, đường cằm y] trong ô 332×312.
 * Trang phục chưa có tranh thì không ghi ở đây → nhân vật vẽ SVG (Chibi.tsx) như cũ.
 */
export const OUTFIT_BODIES: Record<string, [number, number]> = {
  "outfit-idol": [162, 173],
  "outfit-diva": [162, 173],
  "outfit-hero": [162, 173],
  // 22/12: siêu anh hùng nam / nữ
  "outfit-hero-thunder": [162, 173],
  "outfit-hero-forest": [162, 173],
  "outfit-hero-flame": [162, 173],
  "outfit-heroine-sakura": [162, 173],
  "outfit-heroine-ice": [162, 173],
  "outfit-heroine-moon": [162, 173],
  // 22/12: vẽ lại trang phục cũ — ô cũ trong char-bodies.webp cụt chân, kimono / váy hoa khuyết vai (tóc tranh gốc che)
  "outfit-uniform": [162, 173],
  "outfit-tee": [162, 173],
  "outfit-hoodie": [162, 173],
  "outfit-dress": [162, 173],
  "outfit-sport": [162, 173],
  "outfit-scientist": [162, 173],
  "outfit-ninja": [162, 173],
  "outfit-royal": [162, 173],
  "outfit-kimono": [162, 173],
  "outfit-gamer": [162, 173],
  "outfit-wizard": [162, 173],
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

export function bodyAt(i: number): { outfit: string; anchor: [number, number]; own: boolean } {
  if (i < BODIES.length) return { ...BODIES[i], own: false };
  const outfit = Object.keys(OUTFIT_BODIES)[i - BODIES.length];
  return { outfit, anchor: OUTFIT_BODIES[outfit], own: true };
}
