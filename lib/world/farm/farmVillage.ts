/**
 * Làng Bến Mây · F1.5 — tình bạn với người làng + Bảng Việc Làng (việc nhỏ hằng ngày) (thuần, tất định, có test:
 * tests/world/farmVillage.test.ts). Lưu riêng khoá `world.farm.village.v1` (không đụng bản lưu vòng chơi F1).
 *
 * Luật:
 *  • nói chuyện lần đầu trong ngày +15 điểm; tặng quà 1 lần / ngày / người: thích nhất +80, thích +45, thường +20, ghét −20
 *    (+10 / sao chất lượng); xong việc của ai +40 điểm với người đó. 200 điểm = 1 tim, tối đa 5 tim. Chỉ là TÌNH BẠN.
 *  • Bảng việc: mỗi sáng 3 tờ việc mới (tất định theo ngày + mùa), nhận tối đa 2 việc cùng lúc. Việc hết hạn cuối ngày (game thật:
 *    nhận rồi bỏ thì mất thưởng — không phạt thêm). Thưởng xu game hoặc hạt giống (không tiền thật, không quay may rủi).
 *  • Bộ đếm trong ngày (tưới / thu / bán) chỉ tính TỪ LÚC nhận việc (không "ăn sẵn" việc đã làm trước khi nhận).
 */
import { CROP_DEFS, CROP_IDS, sellPrice, type CropId, type FarmState } from "./farmSim";
import { HEART, MAX_FRIEND, NPC_IDS, QUEST_POINTS, TALK_POINTS, giftPoints, giftTaste, hearts, type GiftTaste, type NpcId } from "./farmNpc";

export type QuestKind = "deliver" | "water" | "harvest" | "sell" | "talk";
export type Quest = {
  id: string;
  kind: QuestKind;
  /** người nhờ */
  npc: NpcId;
  /** deliver / harvest: loại nông sản; q = sao tối thiểu (0…2) khi giao */
  crop?: CropId;
  q?: number;
  n: number;
  /** talk: người cần gặp */
  to?: NpcId;
  reward: { coins: number; seed?: CropId; seeds?: number };
};
export type Friend = { p: number; talk: number; gift: number };
export type VillageState = {
  v: 1;
  fr: Record<NpcId, Friend>;
  board: { day: number; q: Quest[]; taken: string[]; done: string[]; base: Record<string, number> };
  cnt: { day: number; water: number; harvest: number; sold: number };
  /** đã chào lần đầu (lời giới thiệu) */
  met: NpcId[];
  /** tổng việc đã xong (sổ thành tích) */
  total: number;
};

export const MAX_TAKEN = 2;
const emptyFriends = (): Record<NpcId, Friend> => Object.fromEntries(NPC_IDS.map((id) => [id, { p: 0, talk: -1, gift: -1 }])) as Record<NpcId, Friend>;
export function newVillage(): VillageState {
  return { v: 1, fr: emptyFriends(), board: { day: -1, q: [], taken: [], done: [], base: {} }, cnt: { day: -1, water: 0, harvest: 0, sold: 0 }, met: [], total: 0 };
}

/** rng tất định nhỏ (mulberry32) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 3 tờ việc của ngày `day` — chỉ nhờ nông sản HỢP MÙA (trồng được), số lượng tăng dần theo ngày */
export function rollBoard(day: number, season: string): Quest[] {
  const r = rng(day * 7919 + 13);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length) % a.length];
  const crops = CROP_IDS.filter((id) => (CROP_DEFS[id].seasons as string[]).includes(season));
  const pool = crops.length ? crops : CROP_IDS;
  const lvl = Math.min(3, Math.floor(day / 7));
  const out: Quest[] = [];
  const kinds: QuestKind[] = ["deliver", "water", "harvest", "sell", "talk"];
  // luôn có 1 việc giao hàng (kiểu Stardew); 2 việc còn lại khác loại nhau
  const order: QuestKind[] = ["deliver"];
  while (order.length < 3) {
    const k = pick(kinds.slice(1));
    if (!order.includes(k)) order.push(k);
  }
  const givers = [...NPC_IDS];
  for (let i = 0; i < 3; i++) {
    const kind = order[i];
    const npc = givers.splice(Math.floor(r() * givers.length) % givers.length, 1)[0];
    const id = `${day}-${i}`;
    if (kind === "deliver") {
      const crop = pick(pool);
      const n = CROP_DEFS[crop].yield > 1 ? 3 + lvl * 2 : 1 + Math.floor(r() * 2) + lvl;
      const q = lvl >= 2 && r() < 0.4 ? 1 : 0;
      const coins = Math.round(sellPrice(`${crop}:${q}`) * n * 1.6 + 10);
      out.push({ id, kind, npc, crop, q, n, reward: r() < 0.3 ? { coins: Math.round(coins * 0.6), seed: pick(pool), seeds: 3 } : { coins } });
    } else if (kind === "water") {
      const n = 6 + lvl * 3;
      out.push({ id, kind, npc, n, reward: { coins: 30 + lvl * 15 } });
    } else if (kind === "harvest") {
      const n = 3 + lvl * 2;
      out.push({ id, kind, npc, n, reward: { coins: 20 + lvl * 10, seed: pick(pool), seeds: 2 + lvl } });
    } else if (kind === "sell") {
      const n = 4 + lvl * 3;
      out.push({ id, kind, npc, n, reward: { coins: 35 + lvl * 15 } });
    } else {
      const to = pick(NPC_IDS.filter((x) => x !== npc));
      out.push({ id, kind, npc, to, n: 1, reward: { coins: 15 + lvl * 5 } });
    }
  }
  return out;
}

/** sang ngày mới: bảng mới, bộ đếm về 0; trả số việc đã nhận mà bỏ dở (hết hạn) */
export function ensureDay(v: VillageState, day: number, season: string): number {
  let expired = 0;
  if (v.board.day !== day) {
    if (v.board.day >= 0) expired = v.board.taken.filter((id) => !v.board.done.includes(id)).length;
    v.board = { day, q: rollBoard(day, season), taken: [], done: [], base: {} };
  }
  if (v.cnt.day !== day) v.cnt = { day, water: 0, harvest: 0, sold: 0 };
  return expired;
}

/** ghi một việc vừa làm (tưới / thu / bán) vào bộ đếm ngày */
export function countAct(v: VillageState, kind: "water" | "harvest" | "sold", n = 1) {
  v.cnt[kind] += Math.max(0, Math.floor(n));
}
const counterOf = (k: QuestKind): "water" | "harvest" | "sold" | null => (k === "water" ? "water" : k === "harvest" ? "harvest" : k === "sell" ? "sold" : null);

export function questById(v: VillageState, id: string) {
  return v.board.q.find((q) => q.id === id) ?? null;
}
export type TakeWhy = "full" | "done" | "taken" | "none" | null;
export function takeQuest(v: VillageState, id: string): { ok: boolean; why: TakeWhy } {
  const q = questById(v, id);
  if (!q) return { ok: false, why: "none" };
  if (v.board.done.includes(id)) return { ok: false, why: "done" };
  if (v.board.taken.includes(id)) return { ok: false, why: "taken" };
  if (v.board.taken.filter((x) => !v.board.done.includes(x)).length >= MAX_TAKEN) return { ok: false, why: "full" };
  v.board.taken.push(id);
  const c = counterOf(q.kind);
  if (c) v.board.base[id] = v.cnt[c];
  return { ok: true, why: null };
}
export const activeQuests = (v: VillageState) => v.board.q.filter((q) => v.board.taken.includes(q.id) && !v.board.done.includes(q.id));

/** tiến độ: deliver = số món đạt chuẩn đang có trong giỏ; bộ đếm = số đã làm từ lúc nhận; talk = 0 / 1 */
export function questProgress(v: VillageState, s: FarmState, q: Quest): { have: number; need: number; ready: boolean } {
  let have = 0;
  if (q.kind === "deliver") {
    for (let k = q.q ?? 0; k <= 2; k++) have += s.bag[`${q.crop}:${k}`] ?? 0;
  } else if (q.kind === "talk") have = 0;
  else {
    const c = counterOf(q.kind)!;
    have = Math.max(0, v.cnt[c] - (v.board.base[q.id] ?? v.cnt[c]));
  }
  return { have: Math.min(have, q.n), need: q.n, ready: have >= q.n };
}

export type Done = { ok: boolean; quest?: Quest; coins?: number; seeds?: { crop: CropId; n: number }; points?: number };
function reward(v: VillageState, s: FarmState, q: Quest, who: NpcId): Done {
  v.board.done.push(q.id);
  v.total += 1;
  s.coins += q.reward.coins;
  if (q.reward.seed && q.reward.seeds) s.bag[`seed:${q.reward.seed}`] = (s.bag[`seed:${q.reward.seed}`] ?? 0) + q.reward.seeds;
  const f = v.fr[who];
  f.p = Math.min(MAX_FRIEND, f.p + QUEST_POINTS);
  return { ok: true, quest: q, coins: q.reward.coins, seeds: q.reward.seed && q.reward.seeds ? { crop: q.reward.seed, n: q.reward.seeds } : undefined, points: QUEST_POINTS };
}
/**
 * Báo xong việc với người nhờ (deliver: lấy món ĐẠT CHUẨN có sao thấp nhất trước, giữ đồ tốt cho người chơi).
 * talk: gọi khi nói chuyện với người cần gặp (`npc` = người đó).
 */
export function completeQuest(v: VillageState, s: FarmState, id: string, npc: NpcId): Done {
  const q = questById(v, id);
  if (!q || !v.board.taken.includes(id) || v.board.done.includes(id)) return { ok: false };
  if (q.kind === "talk") {
    if (npc !== q.to) return { ok: false };
    return reward(v, s, q, q.npc);
  }
  if (npc !== q.npc) return { ok: false };
  const p = questProgress(v, s, q);
  if (!p.ready) return { ok: false };
  if (q.kind === "deliver") {
    let left = q.n;
    for (let k = q.q ?? 0; k <= 2 && left > 0; k++) {
      const key = `${q.crop}:${k}`;
      const take = Math.min(left, s.bag[key] ?? 0);
      if (take > 0) {
        s.bag[key] -= take;
        if (s.bag[key] <= 0) delete s.bag[key];
        left -= take;
      }
    }
  }
  return reward(v, s, q, q.npc);
}
/** việc có thể báo / giao cho `npc` ngay bây giờ (để hiện lựa chọn trong hộp thoại) */
export function questsFor(v: VillageState, s: FarmState, npc: NpcId): { q: Quest; ready: boolean }[] {
  return activeQuests(v)
    .filter((q) => (q.kind === "talk" ? q.to === npc : q.npc === npc))
    .map((q) => ({ q, ready: q.kind === "talk" ? true : questProgress(v, s, q).ready }));
}

// ───────── tình bạn ─────────
/** nói chuyện: lần đầu trong ngày cộng điểm */
export function talkTo(v: VillageState, id: NpcId, day: number): { gain: number; first: boolean; met: boolean } {
  const f = v.fr[id];
  const met = v.met.includes(id);
  if (!met) v.met.push(id);
  if (f.talk === day) return { gain: 0, first: false, met };
  f.talk = day;
  const before = f.p;
  f.p = Math.min(MAX_FRIEND, f.p + TALK_POINTS);
  return { gain: f.p - before, first: true, met };
}
export type GiftResult = { ok: boolean; why?: "already" | "none" | "bad"; taste?: GiftTaste; gain?: number; heartUp?: boolean };
/** tặng 1 món trong giỏ (1 lần / ngày / người) */
export function giveGift(v: VillageState, s: FarmState, id: NpcId, item: string, day: number): GiftResult {
  const f = v.fr[id];
  if (f.gift === day) return { ok: false, why: "already" };
  if ((s.bag[item] ?? 0) <= 0) return { ok: false, why: "none" };
  if (!/^(radish|cabbage|tomato):[012]$|^seed:(radish|cabbage|tomato)$|^compost$/.test(item)) return { ok: false, why: "bad" };
  s.bag[item] -= 1;
  if (s.bag[item] <= 0) delete s.bag[item];
  f.gift = day;
  const before = f.p;
  f.p = Math.max(0, Math.min(MAX_FRIEND, f.p + giftPoints(id, item)));
  return { ok: true, taste: giftTaste(id, item), gain: f.p - before, heartUp: hearts(f.p) > hearts(before) };
}
export const heartsOf = (v: VillageState, id: NpcId) => hearts(v.fr[id].p);
export const heartFrac = (v: VillageState, id: NpcId) => (v.fr[id].p % HEART) / HEART;

// ───────── lưu / tải ─────────
export const VILLAGE_KEY = "world.farm.village.v1";
const num = (x: unknown, d: number, a: number, b: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : d);
const QK: QuestKind[] = ["deliver", "water", "harvest", "sell", "talk"];
function parseQuest(o: unknown): Quest | null {
  if (!o || typeof o !== "object") return null;
  const q = o as Record<string, unknown>;
  if (typeof q.id !== "string" || q.id.length > 16 || !QK.includes(q.kind as QuestKind) || !NPC_IDS.includes(q.npc as NpcId)) return null;
  const rw = (q.reward ?? {}) as Record<string, unknown>;
  const out: Quest = { id: q.id, kind: q.kind as QuestKind, npc: q.npc as NpcId, n: Math.floor(num(q.n, 1, 1, 99)), reward: { coins: Math.floor(num(rw.coins, 0, 0, 5000)) } };
  if (CROP_IDS.includes(q.crop as CropId)) out.crop = q.crop as CropId;
  if (q.q !== undefined) out.q = Math.round(num(q.q, 0, 0, 2));
  if (NPC_IDS.includes(q.to as NpcId)) out.to = q.to as NpcId;
  if (CROP_IDS.includes(rw.seed as CropId)) {
    out.reward.seed = rw.seed as CropId;
    out.reward.seeds = Math.floor(num(rw.seeds, 1, 1, 20));
  }
  if (out.kind === "deliver" && !out.crop) return null;
  if (out.kind === "talk" && !out.to) return null;
  return out;
}
export function parseVillage(raw: string | null): VillageState | null {
  if (!raw) return null;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!o || typeof o !== "object" || o.v !== 1) return null;
  const v = newVillage();
  const fr = (o.fr ?? {}) as Record<string, Record<string, unknown>>;
  for (const id of NPC_IDS) {
    const f = fr[id];
    if (f && typeof f === "object") v.fr[id] = { p: Math.floor(num(f.p, 0, 0, MAX_FRIEND)), talk: Math.floor(num(f.talk, -1, -1, 1e5)), gift: Math.floor(num(f.gift, -1, -1, 1e5)) };
  }
  const b = (o.board ?? {}) as Record<string, unknown>;
  const qs = Array.isArray(b.q) ? (b.q as unknown[]).slice(0, 3).map(parseQuest).filter((q): q is Quest => !!q) : [];
  const ids = new Set(qs.map((q) => q.id));
  const strs = (a: unknown) => (Array.isArray(a) ? (a as unknown[]).filter((x): x is string => typeof x === "string" && ids.has(x)).slice(0, 3) : []);
  const base: Record<string, number> = {};
  if (b.base && typeof b.base === "object") for (const [k, x] of Object.entries(b.base as Record<string, unknown>)) if (ids.has(k)) base[k] = Math.floor(num(x, 0, 0, 1e6));
  v.board = { day: Math.floor(num(b.day, -1, -1, 1e5)), q: qs, taken: strs(b.taken), done: strs(b.done), base };
  const c = (o.cnt ?? {}) as Record<string, unknown>;
  v.cnt = { day: Math.floor(num(c.day, -1, -1, 1e5)), water: Math.floor(num(c.water, 0, 0, 1e6)), harvest: Math.floor(num(c.harvest, 0, 0, 1e6)), sold: Math.floor(num(c.sold, 0, 0, 1e6)) };
  v.met = Array.isArray(o.met) ? NPC_IDS.filter((id) => (o.met as unknown[]).includes(id)) : [];
  v.total = Math.floor(num(o.total, 0, 0, 1e6));
  return v;
}
