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
};

export const outfitBodySrc = (id: string) => `/outfits/${id}.webp`;
export const outfitBodySkinSrc = (id: string) => `/outfits/${id}-skin.webp`;

/**
 * Chỉ số thân của PaintedLook: 0…BODIES.length-1 = ô trong char-bodies.webp (CDN), tiếp theo = OUTFIT_BODIES theo thứ tự khai báo.
 */
export function bodyIndexOf(outfit: string | null): number {
  if (!outfit) return -1;
  const i = BODIES.findIndex((b) => b.outfit === outfit);
  if (i >= 0) return i;
  const j = Object.keys(OUTFIT_BODIES).indexOf(outfit);
  return j < 0 ? -1 : BODIES.length + j;
}

export function bodyAt(i: number): { outfit: string; anchor: [number, number]; own: boolean } {
  if (i < BODIES.length) return { ...BODIES[i], own: false };
  const outfit = Object.keys(OUTFIT_BODIES)[i - BODIES.length];
  return { outfit, anchor: OUTFIT_BODIES[outfit], own: true };
}
