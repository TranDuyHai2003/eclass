/**
 * B1 · Thị trường vùng định kỳ + gói thầu ký quỹ (RESEARCH_SANDBOX_CODEX.md §7.1, §7.2, §7.3, §11.1 biến 35–36, 38).
 *  • Mỗi MARKET_PERIOD = 120 tick khớp lệnh GỌI (call auction) từng món: lệnh mua có giá trần, lệnh bán có giá sàn. Chọn giá làm KHỐI
 *    LƯỢNG KHỚP lớn nhất; hoà → lệch cung–cầu chưa khớp nhỏ nhất → gần giá tham chiếu nhất → giá thấp hơn. Ưu tiên giá tốt hơn; cùng giá
 *    ở mép thiếu chia phần nguyên theo tỷ lệ + phần dư lớn nhất, hoà luân phiên ghế theo phiên.
 *  • Giá tính bằng HÀO (0,1 xu) để món rẻ (cát 1 xu) vẫn có bước giá. Phí sàn 1 % làm tròn lên, tối thiểu 1 hào trên giao dịch có phí,
 *    hiện trước (bảng thị trường).
 *  • Bến công: thang CẦU bậc đi xuống (150 % → 50 % giá gốc, lượng theo mùa ± độ nhạy seed) và thang CUNG nhập khẩu bậc đi lên (160 %,
 *    220 %) — người chơi bán hàng đã giao tới bến; phe AI bán sản phẩm và mua đầu vào. Giá tham chiếu = trung vị 15 phiên có giao.
 *  • Gói thầu: bến đăng gói (món, lượng, giá trần, hạn); ghế nộp giá KÍN (ký quỹ 10 % giá trị trần) trong cửa sổ thầu; giá thấp nhất
 *    thắng (hoà: nộp sớm hơn → ghế luân phiên). Thắng → giao đủ trước hạn nhận giá thầu × lượng + hoàn ký quỹ; trễ → trả theo phần đã
 *    giao, ký quỹ bị trừ tối đa 25 % giá trị phần chưa giao (force majeure: hạn lùi theo số tick bến bị đóng vì thời tiết).
 */
import { ITEM, ITEMS, TPS, type L2 } from "../defs";
import { hash4 } from "./hash";
import { COS64 } from "./gen";

export const MARKET_PERIOD = 120;
export const TENDER_PERIOD = 3 * 60 * TPS;
export const TENDER_WINDOW = 60 * TPS;
export const HIST_N = 15;
/** món giao dịch */
export const MKT_ITEMS = [ITEM.SAND, ITEM.SHELL, ITEM.CORE, ITEM.PLATE, ITEM.SHARD, ITEM.FILTER, ITEM.MEMBRANE] as const;
/** giá gốc (hào / món) = giá chuẩn × 10 */
export const REF0: Record<number, number> = {
  [ITEM.SAND]: 10,
  [ITEM.SHELL]: 20,
  [ITEM.CORE]: 40,
  [ITEM.PLATE]: 60,
  [ITEM.SHARD]: 10,
  [ITEM.FILTER]: 90,
  [ITEM.MEMBRANE]: 160,
};
/** lượng cầu mỗi bậc thang / phiên (trước mùa) */
const Q0: Record<number, number> = {
  [ITEM.SAND]: 2,
  [ITEM.SHELL]: 2,
  [ITEM.CORE]: 2,
  [ITEM.PLATE]: 1,
  [ITEM.SHARD]: 2,
  [ITEM.FILTER]: 1,
  [ITEM.MEMBRANE]: 1,
};
/** ghế: 0 bến công (cầu / nhập), 1 người chơi, 2 phe AI */
export const SEAT = { PORT: 0, PLAYER: 1, RIVAL: 2 } as const;

export interface Order {
  seat: number;
  /** giá (hào): mua = trần, bán = sàn */
  p: number;
  q: number;
}
export interface Fill {
  seat: number;
  q: number;
}
export interface Clearing {
  price: number;
  vol: number;
  /** lượng khớp từng lệnh, cùng thứ tự đầu vào */
  bidFill: number[];
  askFill: number[];
}

/**
 * Khớp lệnh gọi một món. `rot` = chỉ số phiên (luân phiên ghế khi hoà phần dư).
 * Trả giá = 0 / khối lượng 0 nếu không có giao cắt.
 */
export function clearAuction(bids: Order[], asks: Order[], ref: number, rot = 0): Clearing {
  const bidFill = bids.map(() => 0);
  const askFill = asks.map(() => 0);
  const cand = [...new Set([...bids.map((b) => b.p), ...asks.map((a) => a.p)])].sort((a, b) => a - b);
  let best = -1;
  let bv = 0;
  let bImb = 0;
  for (const p of cand) {
    let D = 0;
    let S = 0;
    for (const b of bids) if (b.p >= p) D += b.q;
    for (const a of asks) if (a.p <= p) S += a.q;
    const v = Math.min(D, S);
    const imb = Math.abs(D - S);
    if (v <= 0) continue;
    if (best < 0 || v > bv || (v === bv && (imb < bImb || (imb === bImb && (Math.abs(p - ref) < Math.abs(best - ref) || (Math.abs(p - ref) === Math.abs(best - ref) && p < best)))))) {
      best = p;
      bv = v;
      bImb = imb;
    }
  }
  if (best < 0) return { price: 0, vol: 0, bidFill, askFill };
  allocate(bids, bidFill, bv, best, true, rot);
  allocate(asks, askFill, bv, best, false, rot);
  return { price: best, vol: bv, bidFill, askFill };
}

/** phân bổ khối lượng V cho một phía: giá tốt hơn trước, mép cùng giá chia theo tỷ lệ + phần dư lớn nhất (hoà → ghế luân phiên) */
function allocate(os: Order[], fill: number[], V: number, P: number, buy: boolean, rot: number) {
  const ok = (o: Order) => (buy ? o.p >= P : o.p <= P);
  const idx = os.map((_, i) => i).filter((i) => ok(os[i]) && os[i].q > 0);
  idx.sort((a, b) => (buy ? os[b].p - os[a].p : os[a].p - os[b].p) || a - b);
  let left = V;
  let k = 0;
  while (k < idx.length && left > 0) {
    const p = os[idx[k]].p;
    const lvl: number[] = [];
    while (k < idx.length && os[idx[k]].p === p) lvl.push(idx[k++]);
    const tot = lvl.reduce((s, i) => s + os[i].q, 0);
    if (tot <= left) {
      for (const i of lvl) fill[i] = os[i].q;
      left -= tot;
      continue;
    }
    // mép: tỷ lệ + phần dư lớn nhất
    let given = 0;
    const rems: [number, number][] = [];
    for (const i of lvl) {
      const num = os[i].q * left;
      const f = Math.floor(num / tot);
      fill[i] = f;
      given += f;
      rems.push([num - f * tot, i]);
    }
    const nSeats = 3;
    rems.sort((a, b) => b[0] - a[0] || ((os[a[1]].seat - rot + 30) % nSeats) - ((os[b[1]].seat - rot + 30) % nSeats) || a[1] - b[1]);
    for (let r = 0; r < left - given; r++) fill[rems[r][1]]++;
    left = 0;
  }
}

/** phí sàn (hào): 1 % làm tròn lên, tối thiểu 1 hào khi có giao dịch */
export const fee = (value: number) => (value > 0 ? Math.max(1, Math.ceil(value / 100)) : 0);

/** hệ số mùa cầu (‰): 1 000 ± biên độ % theo pha mùa (LUT cos nguyên) */
export function seasonMult(tick: number, period: number, phase: number, amp: number, item: number): number {
  const off = (hash4(item, 0x5ea, 0, 0) % period) >>> 0;
  const ph = Math.floor((((tick + phase + off) % period) * 64) / period);
  return 1000 + Math.trunc((amp * 10 * COS64[ph & 63]) / 1024);
}

/** thang cầu của bến công cho một phiên */
export function portBids(item: number, mult: number): Order[] {
  const r = REF0[item];
  const q = Math.max(1, Math.round((Q0[item] * mult) / 1000));
  const out: Order[] = [];
  for (let k = 0; k < 6; k++) out.push({ seat: SEAT.PORT, p: Math.max(1, Math.floor((r * (150 - 20 * k)) / 100)), q });
  return out;
}
/** thang cung nhập khẩu của bến công (đắt — chặn giá trần thực tế) */
export function portAsks(item: number): Order[] {
  const r = REF0[item];
  return [
    { seat: SEAT.PORT, p: Math.floor((r * 160) / 100), q: 4 },
    { seat: SEAT.PORT, p: Math.floor((r * 220) / 100), q: 8 },
  ];
}

/** trung vị (số nguyên, chọn phần tử dưới khi chẵn) */
export function median(a: number[]): number {
  if (!a.length) return 0;
  const s = a.slice().sort((x, y) => x - y);
  return s[(s.length - 1) >> 1];
}

// ───────────── gói thầu ─────────────

export interface Tender {
  id: number;
  item: number;
  qty: number;
  /** nhãn bến nhận của người chơi (0 = A, 1 = B) */
  dock: number;
  /** giá trần (hào / món) */
  ceil: number;
  /** tick mở / đóng nhận giá */
  open: number;
  close: number;
  /** thời gian giao sau khi trao (tick) */
  span: number;
  /** đã trao cho ghế (−1 chưa / không ai) */
  winner: number;
  /** giá thắng (hào / món) */
  price: number;
}
export interface Bid {
  tender: number;
  seat: number;
  p: number;
  at: number;
  /** ký quỹ đã khoá (hào) */
  bond: number;
}
export interface Award {
  tender: number;
  seat: number;
  item: number;
  qty: number;
  price: number;
  dock: number;
  bond: number;
  at: number;
  due: number;
  got: number;
  /** bộ đếm nhận của bến lúc trao (người chơi) */
  base: number;
  state: "open" | "done" | "late";
  end?: number;
  /** số tick hạn đã lùi do bến đóng (force majeure) */
  fm: number;
}

/** gói thầu kỳ k (thuần theo seed + kỳ) */
export function tenderOf(seed: number, k: number, tier: number): Tender {
  const h = (s: number) => hash4(seed, k, 0x7e4, s);
  const pool = tier <= 0 ? [ITEM.SAND, ITEM.SHELL, ITEM.CORE] : tier === 1 ? [ITEM.CORE, ITEM.PLATE, ITEM.SAND] : [ITEM.FILTER, ITEM.CORE, ITEM.PLATE, ITEM.SHARD];
  const item = pool[h(0) % pool.length];
  const r = REF0[item];
  const qty = Math.max(10, Math.round(((20 + (h(1) % 41)) * 40) / r));
  const open = k * TENDER_PERIOD;
  return { id: k, item, qty, dock: h(2) % 2, ceil: Math.floor((r * (130 + (h(3) % 31))) / 100), open, close: open + TENDER_WINDOW, span: (4 + Math.ceil(qty / 12)) * 60 * TPS, winner: -1, price: 0 };
}
/** ký quỹ của một giá thầu (hào): 10 % giá trị theo giá trần */
export const bondOf = (t: Tender) => Math.ceil((t.ceil * t.qty) / 10);

/** chọn người thắng: giá thấp nhất → nộp sớm hơn → ghế luân phiên theo id gói */
export function pickWinner(bids: Bid[], t: Tender): Bid | null {
  const ok = bids.filter((b) => b.tender === t.id && b.p > 0 && b.p <= t.ceil);
  if (!ok.length) return null;
  ok.sort((a, b) => a.p - b.p || a.at - b.at || ((a.seat + t.id) % 3) - ((b.seat + t.id) % 3));
  return ok[0];
}

export const itemName = (i: number): L2 => ITEMS[i]?.name ?? { vi: "?", en: "?" };
