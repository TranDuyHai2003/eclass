/** Luật cả trận: đầu hiệp phát vàng, trả lời được Pha Lê nhỏ, kiểm lệnh ra quân, đánh một hiệp, tính sao. Thuần, chạy ở máy chủ lẫn máy người chơi. */
import { createRng } from "@/lib/world/rng";
import { createFight, runFight, unitCount } from "./fight";
import { COUNTER, coreHp, roundGold, RULES, SPELLS, TROOPS, TROOP_KINDS } from "./rules";
import type { Home, MatchEnd, MatchState, Orders, RoundResult, Side, SideState, TroopKind } from "./types";

const side = (home: Home): SideState => ({ home, gold: roundGold(1, false), crystals: 0, gear: 0, core: coreHp(home), coreMax: coreHp(home) });

/** `foeSkill`: tỉ lệ trả lời đúng của đối thủ (0…1) */
export function createMatch(mine: Home, theirs: Home, seed: number, foeSkill: number): MatchState {
  return { seed, round: 1, sides: [side(mine), side(theirs)], foeSkill, asked: 0, correct: 0, totalAsked: 0, totalCorrect: 0, winner: null };
}

export const matchOver = (m: MatchState) => m.winner !== null;

/** Ghi một câu trả lời của người chơi (máy chủ đã chấm). false = hiệp này hết lượt hỏi */
export function answer(m: MatchState, correct: boolean): boolean {
  if (matchOver(m) || m.asked >= RULES.questions) return false;
  m.asked++;
  m.totalAsked++;
  if (correct) {
    m.correct++;
    m.totalCorrect++;
    m.sides[0].crystals++;
  }
  return true;
}

/** Trinh sát: quân chủ lực đối thủ ra ở hiệp này (luôn đúng sự thật) */
export const scout = (m: MatchState): TroopKind => m.sides[1].home.defense[(m.round - 1) % 3];

export const ordersCost = (o: Orders) => TROOP_KINDS.reduce((n, k) => n + (o.squads[k] ?? 0) * TROOPS[k].gold, 0);
export const ordersCrystals = (s: SideState, o: Orders) => RULES.gearCost.slice(s.gear, s.gear + o.gear).reduce((a, b) => a + b, 0) + (o.spell ? SPELLS[o.spell].crystals : 0);

/** Lệnh có hợp lệ không; trả về câu báo lỗi hoặc null */
export function checkOrders(s: SideState, o: Orders): string | null {
  for (const k of TROOP_KINDS) {
    const n = o.squads[k] ?? 0;
    if (!Number.isInteger(n) || n < 0 || n > RULES.maxUnits) return "Lệnh ra quân không hợp lệ.";
  }
  if (unitCount(o.squads) > RULES.maxUnits) return `Tối đa ${RULES.maxUnits} quân mỗi hiệp.`;
  if (!Number.isInteger(o.gear) || o.gear < 0 || s.gear + o.gear > RULES.gearCost.length) return "Khí giới đã tối đa.";
  if (o.spell !== null && !Object.hasOwn(SPELLS, o.spell)) return "Phép không hợp lệ.";
  if (ordersCost(o) > s.gold) return `Cần ${ordersCost(o)} vàng.`;
  if (ordersCrystals(s, o) > s.crystals) return `Cần ${ordersCrystals(s, o)} Pha Lê nhỏ. Trả lời đúng câu hỏi để có.`;
  return null;
}

/**
 * Lệnh của phe do máy điều khiển (máy, hoặc nhà của bạn đang vắng): ít nhất nửa số vàng cho quân chủ lực `main`,
 * còn lại rải đều. Bot thử cân bằng cũng dùng.
 */
export function autoOrders(s: SideState, main: TroopKind, seed: number, spells = true): Orders {
  const rng = createRng(seed);
  const squads: Orders["squads"] = {};
  let gold = s.gold;
  let units = 0;
  const add = (k: TroopKind) => {
    const d = TROOPS[k];
    if (d.gold > gold || units + d.count > RULES.maxUnits) return false;
    gold -= d.gold;
    units += d.count;
    squads[k] = (squads[k] ?? 0) + 1;
    return true;
  };
  // quân chủ lực trước, ít nhất nửa số vàng: trinh sát không bao giờ nói sai
  while (s.gold - gold < s.gold / 2 && add(main));
  for (let i = 0; i < 24; i++) if (!add(rng.next() < 0.35 ? main : rng.pick(TROOP_KINDS)) && !TROOP_KINDS.some((k) => TROOPS[k].gold <= gold)) break;
  let crystals = s.crystals;
  let gear = 0;
  while (s.gear + gear < RULES.gearCost.length && crystals >= RULES.gearCost[s.gear + gear]) crystals -= RULES.gearCost[s.gear + gear++];
  const spell = spells && s.gear + gear >= 1 && crystals >= 2 ? (rng.chance(0.5) ? "meteor" : "freeze") : null;
  return { squads, gear, spell };
}

/** Quân nên ra khi thấy trinh sát (giao diện gợi ý cho người mới) */
export const advise = (m: MatchState): TroopKind => COUNTER[scout(m)];

const pay = (s: SideState, o: Orders): SideState => ({ ...s, gold: s.gold - ordersCost(o), crystals: s.crystals - ordersCrystals(s, o), gear: s.gear + o.gear });

/** Pha Lê nhỏ đối thủ có trong hiệp: như thể họ cũng trả lời `RULES.questions` câu */
function foeCrystals(m: MatchState) {
  const rng = createRng(m.seed * 31 + m.round * 977);
  let n = 0;
  for (let i = 0; i < RULES.questions; i++) if (rng.chance(m.foeSkill)) n++;
  return n;
}

/** Lệnh đối thủ của hiệp sắp đánh */
export function foeTurn(m: MatchState): { side: SideState; orders: Orders } {
  const s = { ...m.sides[1], crystals: m.sides[1].crystals + foeCrystals(m) };
  return { side: s, orders: autoOrders(s, scout(m), m.seed + m.round * 7919) };
}

/** Trạng thái hai phe đúng lúc giao tranh (đã trả vàng, Pha Lê nhỏ) và lệnh đối thủ: cả hai nơi dựng trận từ đây */
export function prepare(m: MatchState, mine: Orders): { ready: MatchState; orders: [Orders, Orders] } {
  const foe = foeTurn(m);
  return { ready: { ...m, sides: [pay(m.sides[0], mine), pay(foe.side, foe.orders)] }, orders: [mine, foe.orders] };
}

/** Đánh một hiệp và sang hiệp sau. Gọi `checkOrders` trước */
export function playRound(m: MatchState, mine: Orders): RoundResult {
  const { ready, orders } = prepare(m, mine);
  const f = runFight(createFight(ready, orders));
  const core: [number, number] = [f.core[0], f.core[1]];
  const ko = core[0] <= 0 || core[1] <= 0;
  const last = m.round >= RULES.rounds;
  // phần trăm còn lại: lâu đài cấp cao không mặc nhiên thắng khi hết hiệp
  const left = core.map((c, i) => c / m.sides[i].coreMax);
  const winner: Side | null = ko || last ? (left[0] > left[1] ? 0 : 1) : null;
  const next = m.round + 1;
  const sides = ready.sides.map((s, i) => ({ ...s, core: core[i], gold: s.gold + (winner === null ? roundGold(next, left[i] < left[1 - i]) : 0) })) as [SideState, SideState];
  return {
    state: { ...ready, sides, round: next, asked: 0, correct: 0, winner },
    foeOrders: orders[1],
    coreBefore: [m.sides[0].core, m.sides[1].core],
    coreAfter: core,
    kills: f.kills,
  };
}

/** 1 sao: phá từ nửa Pha Lê đối phương; 2 sao: phá vỡ; 3 sao: phá vỡ mà nhà mình còn từ nửa Pha Lê */
export function matchEnd(m: MatchState): MatchEnd {
  const [a, b] = m.sides;
  const damage = Math.round((1 - b.core / b.coreMax) * 100);
  const broke = b.core <= 0;
  const stars = broke ? (a.core >= a.coreMax / 2 ? 3 : 2) : damage >= 50 ? 1 : 0;
  return { won: m.winner === 0, stars, damage };
}
