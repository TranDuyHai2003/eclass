/**
 * Nhãn bến trong cảnh (FactoryScene.WorldLabels) — chơi thử mù đợt 3 · F26: màn 19 nhãn ghi "Bến A · 36/ph" trong khi đề ghi L/phút.
 * Đơn vị theo LOẠI HÀNG của bến (cùng chữ với đề): nước đếm bằng lít → "L/ph" + số lớn có dấu nhóm (3 600 / 3,600); kiện → "kiện/ph";
 * món khác → "món/ph"; khí nóng (không có đơn vị riêng trong đề) → "/ph". Bản gọn (neo ra ngoài màn) bỏ chữ "kiện" / "món". Thuần.
 */
import { ITEM } from "@/lib/world/factory/defs";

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
