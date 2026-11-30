/**
 * Làng Bến Mây · F2 cộng đồng (1/12) — phần CHƠI MỘT MÌNH được của ba hoạt động chung (thuần, tất định; test:
 * tests/world/farmCommunity.test.ts). Luật chung với máy chủ ở lib/world/farm/farmNet.ts (GB, lanDrop, validStall…).
 *
 *  • Gom gỗ: mỗi ngày game có 5 bó cành khô ở 5 trong 14 chỗ (WOOD_SPOTS) — chọn tất định theo ngày; nhặt tốn 2 sức, được 1–2 gỗ.
 *  • Cầu Gom Gỗ (không có máy chủ): tiến độ = gỗ mình góp + gỗ Chú Tùng góp thêm (4 gỗ vào ngày đầu tiên mình góp mỗi ngày) —
 *    có máy chủ thì dùng tổng chung của cả làng (realtime/farm.mjs).
 *  • Chợ Trải Khăn — khách bến (NPC): cứ 15 phút game, mỗi món trên khăn có xác suất được mua = nhu cầu × hệ số giá. Giá gốc =
 *    giá sạp; đặt rẻ bán nhanh, đặt đắt bán chậm (1,6 × giá gốc gần như không ai mua). Mỗi ngày có MỘT món "được chuộng" (nhu cầu
 *    × 1,6); nhiều khăn cùng bán một món thì khách chia nhau (cạnh tranh thật).
 */
import { GB, basePrice, bridgeView, type StallItem } from "./farmNet";
import { WOOD_SPOTS } from "./farmLayout";

export const COMMUNITY_KEY = "world.farm.community.v1";
export const WOOD_PER_DAY = 5;
export const WOOD_COST = 2;
export const TUNG_HELP = 4;

export type CommunityState = {
  v: 1;
  /** bó cành đã nhặt hôm nay (chỉ số trong WOOD_SPOTS) */
  wood: { day: number; picked: number[] };
  /** Cầu Gom Gỗ chơi một mình: gỗ mình góp, gỗ Chú Tùng góp, ngày gần nhất mình góp */
  bridge: { mine: number; npc: number; gaveDay: number };
  /** Đèn Trôi Bến: số dòng đèn trọn (thành tích) */
  lanDone: number;
};
export function newCommunity(): CommunityState {
  return { v: 1, wood: { day: -1, picked: [] }, bridge: { mine: 0, npc: 0, gaveDay: -1 }, lanDone: 0 };
}

const int = (v: unknown, a: number, b: number, d: number) => (typeof v === "number" && Number.isInteger(v) && v >= a && v <= b ? v : d);
export function parseCommunity(raw: string | null): CommunityState | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || o.v !== 1) return null;
    const c = newCommunity();
    const w = (o.wood ?? {}) as Record<string, unknown>;
    c.wood.day = int(w.day, -1, 1e6, -1);
    c.wood.picked = Array.isArray(w.picked) ? [...new Set((w.picked as unknown[]).filter((x): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0 && x < WOOD_SPOTS.length))] : [];
    const b = (o.bridge ?? {}) as Record<string, unknown>;
    c.bridge.mine = int(b.mine, 0, GB.GOAL, 0);
    c.bridge.npc = int(b.npc, 0, GB.GOAL, 0);
    c.bridge.gaveDay = int(b.gaveDay, -1, 1e6, -1);
    c.lanDone = int(o.lanDone, 0, 1e6, 0);
    return c;
  } catch {
    return null;
  }
}

/** PRNG nhỏ tất định */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ───────── gom gỗ ─────────
export type WoodSpot = { i: number; x: number; z: number; n: number };
/** 5 bó cành của ngày `day` (chỉ số chỗ + số gỗ 1…2) */
export function woodToday(day: number): WoodSpot[] {
  const r = rng(day * 7919 + 13);
  const idx = WOOD_SPOTS.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, WOOD_PER_DAY).map((i) => ({ i, x: WOOD_SPOTS[i][0], z: WOOD_SPOTS[i][1], n: r() < 0.4 ? 2 : 1 }));
}
/** bó cành còn nằm đó (chưa nhặt) hôm nay */
export function woodLeft(c: CommunityState, day: number): WoodSpot[] {
  const picked = c.wood.day === day ? c.wood.picked : [];
  return woodToday(day).filter((w) => !picked.includes(w.i));
}
/** nhặt bó cành ở chỗ i: trả số gỗ (0 = không có / đã nhặt) — trừ sức + cộng túi do người gọi làm */
export function pickWood(c: CommunityState, day: number, i: number): number {
  const w = woodToday(day).find((x) => x.i === i);
  if (!w) return 0;
  if (c.wood.day !== day) c.wood = { day, picked: [] };
  if (c.wood.picked.includes(i)) return 0;
  c.wood.picked.push(i);
  return w.n;
}

// ───────── Cầu Gom Gỗ (một mình) ─────────
export const soloBridgeTotal = (c: CommunityState) => Math.min(GB.GOAL, c.bridge.mine + c.bridge.npc);
/** góp n gỗ khi chơi một mình: trả { taken, tung } (tung = gỗ Chú Tùng góp thêm lần đầu trong ngày) */
export function soloGive(c: CommunityState, day: number, n: number): { taken: number; tung: number } {
  const room = GB.GOAL - soloBridgeTotal(c);
  const taken = Math.max(0, Math.min(Math.floor(n), room));
  if (!taken) return { taken: 0, tung: 0 };
  c.bridge.mine += taken;
  let tung = 0;
  if (c.bridge.gaveDay !== day) {
    c.bridge.gaveDay = day;
    tung = Math.min(TUNG_HELP, GB.GOAL - soloBridgeTotal(c));
    c.bridge.npc += tung;
  }
  return { taken, tung };
}
export { bridgeView };

// ───────── Chợ Trải Khăn: khách bến ─────────
const CROPS = ["radish", "cabbage", "tomato"] as const;
/** món được chuộng hôm nay (nhu cầu × 1,6) */
export const marketWant = (day: number) => CROPS[(day * 5 + 2) % 3];
/** hệ số giá: ≤ giá gốc → 1; đắt dần → giảm tuyến tính tới 0,08 ở 1,6 × giá gốc */
export function priceFactor(k: string, p: number): number {
  const b = basePrice(k);
  if (b <= 0) return 0;
  const r = p / b;
  if (r <= 1) return 1;
  return Math.max(0.08, 1 - ((r - 1) / 0.6) * 0.92);
}
/** xác suất một khách bến mua 1 món `k` giá `p` trong một lượt 15 phút game; `rivals` = số khăn KHÁC cũng đang bán món cùng loại */
export function buyChance(k: string, p: number, day: number, rivals = 0): number {
  const crop = k.split(":")[0];
  const want = crop === marketWant(day) ? 1.6 : CROPS.includes(crop as (typeof CROPS)[number]) ? 1 : 0.55;
  return Math.min(0.9, 0.42 * want * priceFactor(k, p)) / (1 + 0.6 * Math.max(0, rivals));
}
export const MARKET_STEP = 15;
/**
 * Khách bến ghé khăn trong khoảng thời gian game [from, to) (phút): mỗi mốc 15 phút, mỗi món một lần gieo xúc xắc tất định theo
 * (ngày, phút, món). Sửa khăn tại chỗ (bớt món đã bán); trả danh sách món đã bán (giá).
 */
export function marketTick(items: StallItem[], day: number, from: number, to: number, rivals: (k: string) => number = () => 0): { k: string; p: number }[] {
  const sold: { k: string; p: number }[] = [];
  const t0 = Math.ceil(from / MARKET_STEP) * MARKET_STEP;
  for (let t = t0; t < to; t += MARKET_STEP) {
    for (const it of [...items]) {
      if (it.n <= 0) continue;
      let h = day * 1009 + t * 31;
      for (let i = 0; i < it.k.length; i++) h = (h * 33 + it.k.charCodeAt(i)) >>> 0;
      if (rng(h)() < buyChance(it.k, it.p, day, rivals(it.k))) {
        it.n--;
        sold.push({ k: it.k, p: it.p });
      }
    }
    for (let i = items.length - 1; i >= 0; i--) if (items[i].n <= 0) items.splice(i, 1);
  }
  return sold;
}
