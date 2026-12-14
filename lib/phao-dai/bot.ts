/**
 * "Người chơi máy" cho test cân bằng: chơi một chiến thuật bình thường (không tối ưu) với tỉ lệ trả lời đúng cho trước.
 * Không dùng trong game; chỉ để giữ cho số liệu ở config.ts không vô lý (tests/phao-dai-balance.test.ts).
 */
import { createRng } from "@/lib/world/rng";
import type { Difficulty, TowerKind } from "./config";
import type { MapDef } from "./map";
import { applyAnswer, build, createGame, drainEvents, startWave, step, towerAt, upgrade, upgradeCost, raiseShield, type Game } from "./sim";

export interface BotOptions {
  difficulty: Difficulty;
  /** Tỉ lệ trả lời đúng (0..1) */
  correctRate: number;
  /** Số câu trả lời trước mỗi đợt */
  questionsPerWave: number;
  seed?: number;
  /** Bản đồ (mặc định Thung Lũng) */
  map?: MapDef;
}

export interface BotResult {
  won: boolean;
  /** Đợt cuối đã tới (1..10) */
  wave: number;
  lives: number;
  crystalsEarned: number;
  towers: number;
}

/** Thứ tự bệ + loại tháp bot xây (bệ giữa trước, xen kẽ 3 loại) */
const PLAN: [number, TowerKind][] = [
  [0, "cannon"],
  [1, "tesla"],
  [2, "frost"],
  [3, "cannon"],
  [4, "tesla"],
  [5, "cannon"],
  [6, "frost"],
  [7, "tesla"],
];

function spend(g: Game) {
  for (let guard = 0; guard < 50; guard++) {
    // Người chơi thường: đủ tháp cho đợt sắp tới trước (2 tháp + 1 mỗi đợt), rồi mới nâng cấp
    const want = Math.min(PLAN.length, 2 + g.wave);
    const next = PLAN.find(([pad]) => !towerAt(g, pad));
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

export function playBot(o: BotOptions): BotResult {
  const rng = createRng(o.seed ?? 1);
  const g = createGame(o.difficulty, o.map);
  // đọc qua hàm: TS không biết startWave / step đổi g.phase
  const phase = () => g.phase;
  while (phase() === "build") {
    for (let i = 0; i < o.questionsPerWave; i++) applyAnswer(g, rng.next() < o.correctRate);
    if (g.lives <= g.maxLives - 4) raiseShield(g);
    spend(g);
    startWave(g);
    while (phase() === "wave") {
      step(g);
      drainEvents(g);
    }
  }
  return { won: g.phase === "won", wave: g.wave, lives: g.lives, crystalsEarned: g.stats.crystalsEarned, towers: g.towers.length };
}
