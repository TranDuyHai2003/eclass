/**
 * Nhãn bến trong cảnh (FactoryScene.WorldLabels) — chơi thử mù đợt 3 · F26: màn 19 nhãn ghi "Bến A · 36/ph" trong khi đề ghi L/phút.
 * Đơn vị theo LOẠI HÀNG của bến (cùng chữ với đề): nước đếm bằng lít → "L/ph" + số lớn có dấu nhóm (3 600 / 3,600); kiện → "kiện/ph";
 * món khác → "món/ph"; khí nóng (không có đơn vị riêng trong đề) → "/ph". Bản gọn (neo ra ngoài màn) bỏ chữ "kiện" / "món". Thuần.
 */
import { ITEM } from "@/lib/world/factory/defs";
import { placeTag, type Safe } from "@/lib/world/labelFit";

const nf = (v: number, vi: boolean) => Math.round(v).toLocaleString(vi ? "vi-VN" : "en-US");

/** đơn vị một phút của món `item` (0 = chưa rõ → như kiện) */
export function rateUnit(item: number, vi: boolean, short = false): string {
  if (item === ITEM.WATER) return vi ? " L/ph" : " L/min";
  if (short || item === ITEM.HEAT) return vi ? "/ph" : "/min";
  if (item === ITEM.CRATE || item === ITEM.NONE) return vi ? " kiện/ph" : " crates/min";
  return vi ? " món/ph" : " items/min";
}

/** chữ nhãn bến: đầy đủ + gọn */
export function sinkLabel(name: string, rate: number, total: number, item: number, vi: boolean): { text: string; short: string } {
  if (!total) return { text: `${name} · ${vi ? "đang chờ món đầu…" : "waiting for the first item…"}`, short: `${name} · ${vi ? "chờ…" : "waiting…"}` };
  const tot = item === ITEM.WATER ? `${nf(total, vi)} L` : nf(total, vi);
  return { text: `${name} · ${nf(rate, vi)}${rateUnit(item, vi)} · ${tot}`, short: `${name} · ${nf(rate, vi)}${rateUnit(item, vi, true)}` };
}

// ───────────── chỗ neo nhãn né ô cần chạm ─────────────

/** chỗ neo thử: điểm neo trên màn (px), tỉ lệ nhãn, phạt sẵn (xa nơi nhận → đắt hơn) */
export interface TagCand {
  ax: number;
  ay: number;
  s: number;
  cost: number;
}
/** ô cần thấy (luồng / bến / vòng gợi ý…): tâm trên màn (px), nửa cỡ ô (px), trọng số */
export interface AvoidPt {
  x: number;
  y: number;
  r: number;
  w: number;
}
/** thưởng giữ chỗ cũ (chống nhảy qua lại khi máy quay trượt) */
export const TAG_STAY = 0.6;

/**
 * Chọn chỗ neo nhãn nơi nhận hàng sao cho thẻ (labelFit.placeTag — cùng hình học với lớp nhãn: thẻ TRÊN neo, kẹp vào màn) đè ít ô
 * quan trọng nhất — chơi thử mù đợt 5, màn 22 / 24: "Bến A · đang chờ món đầu…" nằm đè đầu luồng / ô bến cần chạm. Trả chỉ số ứng viên.
 */
export function pickTagAnchor(cands: TagCand[], pts: AvoidPt[], w: number, h: number, W: number, H: number, safe: Safe, cur: number): number {
  let best = 0;
  let bestS = Infinity;
  cands.forEach((c, i) => {
    const b = placeTag(c.ax, c.ay, w, h, c.s, W, H, safe);
    let sc = c.cost - (i === cur ? TAG_STAY : 0);
    for (const p of pts) if (p.x + p.r > b.L - 4 && p.x - p.r < b.R + 4 && p.y + p.r > b.T - 4 && p.y - p.r < b.B + 4) sc += p.w;
    if (sc < bestS) {
      bestS = sc;
      best = i;
    }
  });
  return best;
}
