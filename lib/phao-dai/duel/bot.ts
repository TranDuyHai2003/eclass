/** "Người chơi máy" cho test cân bằng: trả lời đúng theo tỉ lệ cho trước, chọn quân khắc chế theo độ khéo. Không dùng trong game. */
import { createRng } from "@/lib/world/rng";
import { advise, answer, autoOrders, createMatch, matchEnd, matchOver, playRound } from "./match";
import { coreHp, RULES, TROOP_KINDS } from "./rules";
import type { Home, MatchEnd } from "./types";

export interface DuelBot {
  /** Tỉ lệ trả lời đúng 0…1 */
  math: number;
  /** Tỉ lệ chọn đúng quân khắc chế 0…1 */
  wit: number;
}

export function playDuel(mine: Home, theirs: Home, me: DuelBot, foeMath: number, seed: number): MatchEnd & { rounds: number; maxUnits: number; lead2: number } {
  const rng = createRng(seed ^ 0x5bd1);
  let m = createMatch(mine, theirs, seed, foeMath);
  let maxUnits = 0;
  let lead2 = 0;
  while (!matchOver(m)) {
    for (let i = 0; i < RULES.questions; i++) answer(m, rng.next() < me.math);
    const main = rng.next() < me.wit ? advise(m) : rng.pick(TROOP_KINDS);
    const orders = autoOrders(m.sides[0], main, rng.int(1, 1e9));
    const r = playRound(m, orders);
    m = r.state;
    maxUnits = Math.max(maxUnits, r.kills[0] + r.kills[1]);
    if (m.round === 3) lead2 = Math.sign(m.sides[0].core / coreHp(mine) - m.sides[1].core / coreHp(theirs));
  }
  return { ...matchEnd(m), rounds: m.round - 1, maxUnits, lead2 };
}
