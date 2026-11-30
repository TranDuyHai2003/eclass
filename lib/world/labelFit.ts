/**
 * Hình học thuần của nhãn kiểu thẻ bám cảnh 3D (components/world/ui/Labels.tsx `fit` — UI lượt 3 nhà máy):
 *  • placeTag: thẻ nằm TRÊN điểm neo (mũi nhọn dưới thẻ chạm neo), bị KẸP vào trong màn trừ lề an toàn; sát mép trên thì lật xuống
 *    dưới neo; neo ra khỏi màn → `side` = phía của neo (l / r / t / d) để vẽ mũi tên chỉ hướng; `tx` = chỗ mũi nhọn trong thẻ
 *    (px, chưa nhân tỉ lệ) để mũi nhọn vẫn trỏ đúng neo khi thẻ bị đẩy vào.
 *  • wantShort: có trễ 14 px để chữ không nhấp nháy đầy đủ ↔ thu gọn khi neo lượn ở mép.
 *  • declutter: nhãn ưu tiên cao (rồi gần máy quay hơn) giữ chỗ; nhãn đè lên nhãn đã giữ / vùng HUD cần tránh thì ẩn; nhãn đang ẩn
 *    cần thêm 6 px trống mới hiện lại (trễ chống nhấp nháy khi máy quay trượt).
 */
export type Box = { L: number; T: number; R: number; B: number };
export type Safe = { l: number; t: number; r: number; b: number };
export type Side = "" | "l" | "r" | "t" | "b" | "d";

export interface TagPlace extends Box {
  /** tâm thẻ (px màn hình) */
  x: number;
  y: number;
  side: Side;
  /** vị trí mũi nhọn so với tâm thẻ (px, chưa nhân tỉ lệ) */
  tx: number;
}

/** khe giữa đáy thẻ và điểm neo (px, chưa nhân tỉ lệ) — đúng chiều cao mũi nhọn */
export const TAG_GAP = 7;

export function placeTag(ax: number, ay: number, w: number, h: number, s: number, W: number, H: number, safe: Safe): TagPlace {
  const hw = (w * s) / 2;
  const hh = (h * s) / 2;
  let x = ax;
  let y = ay - hh - TAG_GAP * s;
  let side: Side = "";
  if (x - hw < safe.l) {
    x = safe.l + hw;
    if (ax < safe.l) side = "l";
  } else if (x + hw > W - safe.r) {
    x = W - safe.r - hw;
    if (ax > W - safe.r) side = "r";
  }
  if (y - hh < safe.t) {
    // sát mép trên: lật xuống dưới neo (mũi nhọn ở trên thẻ)
    y = Math.max(safe.t + hh, ay + hh + TAG_GAP * s);
    side ||= ay < safe.t ? "t" : "b";
  }
  if (y + hh > H - safe.b) {
    y = H - safe.b - hh;
    side ||= "d";
  }
  const tx = Math.max(-w / 2 + 10, Math.min(w / 2 - 10, (ax - x) / s));
  return { x, y, side, tx, L: x - hw, T: y - hh, R: x + hw, B: y + hh };
}

/** chữ thu gọn? (đang gọn: chỉ về đầy đủ khi neo vào trong màn ≥ 14 px) */
export function wantShort(ax: number, ay: number, W: number, H: number, safe: Safe, short: boolean): boolean {
  if (short) return !(ax > safe.l + 14 && ax < W - safe.r - 14 && ay > safe.t + 14 && ay < H - safe.b - 14);
  return ax < safe.l || ax > W - safe.r || ay < safe.t || ay > H - safe.b;
}

export const overlaps = (a: Box, b: Box, pad: number) => a.L < b.R + pad && b.L < a.R + pad && a.T < b.B + pad && b.T < a.B + pad;

/** trả mảng "ẩn?" theo đúng thứ tự `items` (không đổi thứ tự đầu vào) */
export function declutter(items: (Box & { prio: number; d: number; hid: boolean })[], avoid: Box[]): boolean[] {
  const order = items.map((_, i) => i).sort((a, b) => items[b].prio - items[a].prio || items[a].d - items[b].d);
  const placed: Box[] = [];
  const out = new Array<boolean>(items.length).fill(false);
  for (const i of order) {
    const it = items[i];
    const pad = it.hid ? 6 : 1;
    const blocked = placed.some((p) => overlaps(it, p, pad)) || avoid.some((a) => overlaps(it, a, pad - 1));
    out[i] = blocked;
    if (!blocked) placed.push(it);
  }
  return out;
}
