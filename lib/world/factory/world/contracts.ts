/**
 * Hợp đồng trong thế giới sandbox (RESEARCH_SANDBOX_CODEX.md §1.1, §7.2): mục tiêu TỰ CHỌN, chấm bằng ĐO THẬT tại bến.
 *  • Bảng đơn làm mới mỗi BOARD_PERIOD tick (5 phút mô phỏng), 3 đơn / kỳ — hàm thuần của (seed, kỳ, bậc tiến trình, preset).
 *  • "Giao lượng": giao đủ N món X tới bến D trước hạn (đếm Δ bộ đếm nhận của bến từ lúc nhận đơn — hàng giao từng phần được).
 *  • "Giữ nhịp": X ≥ k món / phút tại bến D trong HAI cửa sổ đo liên tiếp 1 200 tick (60 s), xét cửa sổ yếu hơn — như bàn đo §1.1.
 *  • Nhiều lối giải: món trung gian (lõi, tấm, bộ lọc, màng) đi qua chuỗi máy người chơi tự thiết kế; mỏ nào, bao nhiêu máy khoan,
 *    đệm hay không là lựa chọn.
 * Thưởng = giá chuẩn × lượng × 2 + 20 xu; trễ hạn: Hoà bình / Lớp học không phạt, Chuẩn / Khắc nghiệt trừ 10 % thưởng (biên nợ).
 */
import { ITEM, TPS, type L2 } from "../defs";
import { hash4 } from "./hash";
import type { Preset } from "./gen";

export const BOARD_PERIOD = 5 * 60 * TPS;
export const RATE_WIN = 60 * TPS;
export const MAX_ACTIVE = 3;
export const OFFERS_PER_BOARD = 3;

/** giá chuẩn bán lẻ tại bến (xu / món) — mọi món giao tới bến đều được trả theo giá này */
export const PRICE: Record<number, number> = {
  [ITEM.CRATE]: 1,
  [ITEM.SAND]: 1,
  [ITEM.CORE]: 4,
  [ITEM.FILTER]: 9,
  [ITEM.SHELL]: 2,
  [ITEM.MEMBRANE]: 16,
  [ITEM.PLATE]: 6,
  [ITEM.SHARD]: 1,
};

export interface Offer {
  /** "kỳ:k" */
  key: string;
  kind: "qty" | "rate";
  item: number;
  /** giao lượng: số món; giữ nhịp: món / phút */
  n: number;
  /** nhãn bến (0 = A, 1 = B) */
  dock: number;
  /** hạn (phút mô phỏng từ lúc nhận) */
  minutes: number;
  reward: number;
  tier: number;
}
export interface Active extends Offer {
  /** tick nhận đơn / hạn chót */
  at: number;
  due: number;
  /** bộ đếm nhận món X của bến lúc nhận đơn (giao lượng) / lúc mở cửa sổ đo hiện tại (giữ nhịp) */
  base: number;
  /** giữ nhịp: cửa sổ đo hiện tại bắt đầu từ tick */
  winAt: number;
  /** giữ nhịp: số món của các cửa sổ đã đóng (mới nhất sau cùng, giữ 2) */
  wins: number[];
  /** tiến độ hiển thị: giao lượng = số đã giao; giữ nhịp = món / phút của cửa sổ gần nhất */
  got: number;
  state: "open" | "done" | "late";
  /** tick kết thúc */
  end?: number;
}

/** bậc mở theo số đơn đã xong */
export const tierOf = (done: number) => Math.min(3, Math.floor(done / 2));

const TIERS: { kind: "qty" | "rate"; item: number; lo: number; hi: number }[][] = [
  [
    { kind: "qty", item: ITEM.SAND, lo: 60, hi: 150 },
    { kind: "qty", item: ITEM.SHELL, lo: 40, hi: 100 },
    { kind: "rate", item: ITEM.SAND, lo: 20, hi: 40 },
  ],
  [
    { kind: "qty", item: ITEM.CORE, lo: 30, hi: 80 },
    { kind: "rate", item: ITEM.CORE, lo: 10, hi: 20 },
    { kind: "qty", item: ITEM.PLATE, lo: 20, hi: 50 },
  ],
  [
    { kind: "qty", item: ITEM.FILTER, lo: 20, hi: 60 },
    { kind: "rate", item: ITEM.FILTER, lo: 6, hi: 15 },
    { kind: "qty", item: ITEM.SHARD, lo: 30, hi: 80 },
  ],
  [
    { kind: "qty", item: ITEM.MEMBRANE, lo: 10, hi: 30 },
    { kind: "rate", item: ITEM.FILTER, lo: 15, hi: 30 },
    { kind: "rate", item: ITEM.MEMBRANE, lo: 4, hi: 8 },
  ],
];

/** bảng đơn của kỳ `epoch` (tất định) */
export function boardOffers(seed: number, epoch: number, tier: number, preset: Preset): Offer[] {
  const out: Offer[] = [];
  for (let k = 0; k < OFFERS_PER_BOARD; k++) {
    const h = (s: number) => hash4(seed, epoch, k, 500 + s);
    // 60 %: bậc hiện tại; còn lại bậc thấp hơn (đơn dễ để kiếm xu khảo sát)
    const t = tier > 0 && h(0) % 100 >= 60 ? h(1) % tier : tier;
    const opts = TIERS[t];
    const o = opts[h(2) % opts.length];
    let n = o.lo + (h(3) % (o.hi - o.lo + 1));
    // lệch nhu cầu ± preset.demand %
    const dev = (h(4) % (2 * preset.demand + 1)) - preset.demand;
    n = Math.max(1, Math.round((n * (100 + dev)) / 100));
    const price = PRICE[o.item] ?? 1;
    // hạn: giao lượng ~ 2,5× thời gian ở nhịp cơ bản + 4 phút; giữ nhịp 8–14 phút
    const base = o.kind === "qty" ? Math.ceil(n / Math.max(4, 24 / Math.max(1, price))) * 2.5 + 4 : 8 + (h(5) % 7);
    const minutes = Math.max(4, Math.round((base * preset.deadline) / 1000));
    const reward = o.kind === "qty" ? n * price * 2 + 20 : n * price * 6 + 40;
    out.push({ key: `${epoch}:${k}`, kind: o.kind, item: o.item, n, dock: h(6) % 2, minutes, reward, tier: t });
  }
  return out;
}

/** mở đơn đã nhận */
export function acceptOffer(o: Offer, tick: number, gotNow: number): Active {
  return { ...o, at: tick, due: tick + o.minutes * 60 * TPS, base: gotNow, winAt: tick, wins: [], got: 0, state: "open" };
}

/**
 * Cập nhật đơn đang mở theo bộ đếm nhận hiện tại của bến (món X). Trả "done" / "late" khi đơn vừa kết thúc.
 * Giữ nhịp: cửa sổ đóng mỗi RATE_WIN tick; đạt khi 2 cửa sổ liên tiếp gần nhất đều ≥ n (món / phút · 1 phút).
 */
export function updateActive(a: Active, tick: number, gotNow: number): "done" | "late" | null {
  if (a.state !== "open") return null;
  if (a.kind === "qty") {
    a.got = gotNow - a.base;
    if (a.got >= a.n) {
      a.got = a.n;
      a.state = "done";
      a.end = tick;
      return "done";
    }
  } else {
    if (tick - a.winAt >= RATE_WIN) {
      const c = gotNow - a.base;
      a.wins.push(c);
      if (a.wins.length > 2) a.wins.shift();
      a.base = gotNow;
      a.winAt = tick;
      a.got = c;
      if (a.wins.length === 2 && Math.min(a.wins[0], a.wins[1]) >= a.n) {
        a.state = "done";
        a.end = tick;
        return "done";
      }
    }
  }
  if (tick >= a.due) {
    a.state = "late";
    a.end = tick;
    return "late";
  }
  return null;
}

export const offerText = (o: Offer, itemName: L2, dockName: string): L2 =>
  o.kind === "qty"
    ? { vi: `Giao ${o.n} ${itemName.vi} tới bến ${dockName} trong ${o.minutes} phút`, en: `Deliver ${o.n} ${itemName.en} to dock ${dockName} within ${o.minutes} min` }
    : { vi: `Giữ ≥ ${o.n} ${itemName.vi}/phút ở bến ${dockName} trong 2 phút liền (hạn ${o.minutes} phút)`, en: `Hold ≥ ${o.n} ${itemName.en}/min at dock ${dockName} for 2 minutes straight (within ${o.minutes} min)` };
