/**
 * Chỗ đặt bong bóng lời người làng trên màn (chơi thử mù 1/12: bong bóng bị mép màn hoặc nút HUD che — "Sương sớm chẳng đủ cho cây.",
 * "Rau sớm được … nhất." bị nút ⊞ che). Thuần (test: tests/world/farmQaFix.test.ts).
 *  1. placeTag (lib/world/labelFit.ts): đặt trên đầu NPC, kẹp vào trong màn trừ lề an toàn (tai thỏ), sát mép trên thì lật xuống.
 *  2. Còn đè một ô HUD (nút, cụm vòng công cụ, bảng giờ…) → thử né sang trái / phải / xuống dưới ô ấy, chọn chỗ gần nhất không đè gì.
 *  3. Không có chỗ nào trống → ẩn (mờ dần) thay vì nằm dưới nút.
 * Mũi nhọn (`tx`, px chưa nhân tỉ lệ) luôn trỏ về phía đầu NPC.
 */
import { overlaps, placeTag, type Box, type Safe, type TagPlace } from "../labelFit";

export type BubblePlace = TagPlace & { hid: boolean };

export function placeBubble(ax: number, ay: number, w: number, h: number, s: number, W: number, H: number, safe: Safe, avoid: Box[]): BubblePlace {
  const base = placeTag(ax, ay, w, h, s, W, H, safe);
  const hit = (b: Box) => avoid.some((a) => overlaps(b, a, 2));
  if (!hit(base)) return { ...base, hid: false };
  const hw = (w * s) / 2;
  const hh = (h * s) / 2;
  const clampX = (x: number) => Math.min(W - safe.r - hw, Math.max(safe.l + hw, x));
  const clampY = (y: number) => Math.min(H - safe.b - hh, Math.max(safe.t + hh, y));
  const cands: { x: number; y: number }[] = [];
  for (const a of avoid) {
    if (!overlaps(base, a, 2)) continue;
    cands.push({ x: a.L - hw - 4, y: base.y }, { x: a.R + hw + 4, y: base.y }, { x: base.x, y: a.B + hh + 4 }, { x: base.x, y: a.T - hh - 4 });
    cands.push({ x: a.L - hw - 4, y: a.B + hh + 4 }, { x: a.R + hw + 4, y: a.B + hh + 4 });
  }
  let best: BubblePlace | null = null;
  let bd = Infinity;
  for (const c of cands) {
    const x = clampX(c.x);
    const y = clampY(c.y);
    const box = { L: x - hw, T: y - hh, R: x + hw, B: y + hh };
    if (hit(box)) continue;
    const d = Math.hypot(x - base.x, y - base.y);
    if (d < bd) {
      bd = d;
      const tx = Math.max(-w / 2 + 10, Math.min(w / 2 - 10, (ax - x) / s));
      best = { ...box, x, y, tx, side: y > ay ? (base.side === "t" ? "t" : "b") : base.side === "b" ? "" : base.side, hid: false };
    }
  }
  return best ?? { ...base, hid: true };
}

/**
 * Xếp một dải HUD ngang (thẻ hướng dẫn / cột thông báo) vào khoảng trống giữa các ô HUD khác (bản đồ nhỏ, nhiệm vụ đang ghim, nút góc
 * phải…): ở độ cao `top0`, tìm khe ngang rộng nhất (ưu tiên gần giữa màn); khe hẹp hơn `minW` thì tụt xuống dưới ô đang chắn rồi thử
 * lại. Trả { x, w, top } (px trong khung W). Chơi thử mù 1/12: thẻ hướng dẫn / thông báo đè nhiệm vụ ghim + nút ⊞ ở điện thoại dọc.
 */
export function fitBand(W: number, top0: number, h: number, avoid: Box[], minW: number, maxW: number, margin: number, gap = 6): { x: number; w: number; top: number } {
  let top = top0;
  for (let i = 0; i < 8; i++) {
    const blocks = avoid.filter((b) => b.T < top + h + gap && b.B > top - gap).sort((a, b) => a.L - b.L);
    let best: { l: number; r: number } | null = null;
    let cur = margin;
    const consider = (l: number, r: number) => {
      if (r - l <= 0) return;
      const mid = W / 2;
      const score = (g: { l: number; r: number }) => Math.min(g.r - g.l, maxW) * 1000 - Math.abs((g.l + g.r) / 2 - mid);
      if (!best || score({ l, r }) > score(best)) best = { l, r };
    };
    for (const b of blocks) {
      consider(cur, b.L - gap);
      cur = Math.max(cur, b.R + gap);
    }
    consider(cur, W - margin);
    const g = best as { l: number; r: number } | null;
    if (g && g.r - g.l >= minW) {
      const w = Math.min(maxW, g.r - g.l);
      const x = Math.min(g.r - w, Math.max(g.l, W / 2 - w / 2));
      return { x, w, top };
    }
    if (!blocks.length) break;
    top = Math.min(...blocks.map((b) => b.B)) + gap;
  }
  return { x: margin, w: Math.min(maxW, W - 2 * margin), top };
}
