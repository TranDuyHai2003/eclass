/**
 * "Người chơi máy" cho test cân bằng: chơi một chiến thuật bình thường (không tối ưu) với tỉ lệ trả lời đúng cho trước.
 * Không dùng trong game; chỉ để giữ cho số liệu ở config.ts không vô lý (tests/phao-dai-balance.test.ts).
 */
import { createRng } from "@/lib/world/rng";
import type { Difficulty, TowerKind } from "./config";
import type { MapDef } from "./map";
import { applyAnswer, build, castFreeze, castMeteor, createGame, drainEvents, startWave, step, towerAt, upgrade, upgradeCost, raiseShield, type Game } from "./sim";

export interface BotOptions {
  difficulty: Difficulty;
  /** Tỉ lệ trả lời đúng (0..1) */
  correctRate: number;
  /** Số câu trả lời trước mỗi đợt */
  questionsPerWave: number;
  seed?: number;
  /** Bản đồ (mặc định Thung Lũng) */
  map?: MapDef;
  /** Loại tháp theo thứ tự bệ (để so các cách chơi) */
  plan?: TowerKind[];
}

export interface BotResult {
  won: boolean;
  /** Đợt cuối đã tới (1..10) */
  wave: number;
  lives: number;
  crystalsEarned: number;
  towers: number;
}

/** Còn ít hơn chừng này Pha Lê thì không dùng kỹ năng */
const RESERVE = 5;

/** Loại tháp bot xây, theo thứ tự bệ (bệ tốt trước, đủ sáu loại) */
const PLAN: TowerKind[] = ["cannon", "tesla", "archer", "cannon", "frost", "barracks", "alchemy", "tesla"];

function spend(g: Game, kinds: TowerKind[]) {
  const plan = kinds.map((k, pad) => [pad, k] as const).slice(0, g.map.pads.length);
  for (let guard = 0; guard < 50; guard++) {
    // Người chơi thường: đủ tháp cho đợt sắp tới trước (2 tháp + 1 mỗi đợt), rồi mới nâng cấp
    const want = Math.min(plan.length, 2 + g.wave);
    const next = plan.find(([pad]) => !towerAt(g, pad));
    if (next && g.towers.length < want) {
      if (build(g, next[0], next[1]).ok) continue;
      break;
    }
    // Có Pha Lê: nâng cấp tháp rẻ nhất trước (nâng cấp là chỗ Pha Lê có giá trị nhất)
    const ups = g.towers
      .map((t) => ({ t, c: upgradeCost(t) }))
      .filter((x) => x.c && x.c.crystals <= g.crystals)
      .sort((a, b) => a.c!.gold - b.c!.gold);
    if (ups.length && g.gold >= ups[0].c!.gold) {
      upgrade(g, ups[0].t.id);
      continue;
    }
    if (next && build(g, next[0], next[1]).ok) continue;
    break;
  }
}

/** Trong đợt: quái sắp tới Pha Lê thì gọi kỹ năng, như người chơi thường làm khi thấy nguy; luôn chừa Pha Lê để nâng cấp tháp */
function defend(g: Game) {
  if (g.crystals < RESERVE) return;
  let front: Game["enemies"][number] | null = null;
  let k = 0;
  for (const e of g.enemies) {
    const p = e.dist / g.lanes[e.lane].length;
    if (p > k) [k, front] = [p, e];
  }
  if (!front || k < 0.62) return;
  const near = g.enemies.filter((e) => Math.hypot(e.x - front.x, e.z - front.z) < 2).length;
  if ((near >= 3 || front.hp > 150) && castMeteor(g, front.x, front.z).ok) return;
  if (k > 0.8 && g.enemies.length > 3) castFreeze(g);
}

export function playBot(o: BotOptions): BotResult {
  const rng = createRng(o.seed ?? 1);
  const g = createGame(o.difficulty, o.map);
  // đọc qua hàm: TS không biết startWave / step đổi g.phase
  const phase = () => g.phase;
  while (phase() === "build") {
    for (let i = 0; i < o.questionsPerWave; i++) applyAnswer(g, rng.next() < o.correctRate);
    if (g.lives <= g.maxLives - 4) raiseShield(g);
    spend(g, o.plan ?? PLAN);
    startWave(g);
    for (let n = 1; phase() === "wave"; n++) {
      step(g);
      if (n % 15 === 0) defend(g);
      drainEvents(g);
    }
  }
  return { won: g.phase === "won", wave: g.wave, lives: g.lives, crystalsEarned: g.stats.crystalsEarned, towers: g.towers.length };
}
