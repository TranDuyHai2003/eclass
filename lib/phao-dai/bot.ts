/**
 * "Người chơi máy" cho test cân bằng: chơi một chiến thuật bình thường (không tối ưu) với tỉ lệ trả lời đúng cho trước.
 * Không dùng trong game; chỉ để giữ cho số liệu ở config.ts không vô lý (tests/phao-dai-balance.test.ts).
 */
import { createRng } from "@/lib/world/rng";
import { TOWERS, type Difficulty, type PerkId, type TowerKind } from "./config";
import type { MapDef } from "./map";
import { applyAnswer, build, callEarly, castFreeze, castMeteor, choosePerk, createGame, drainEvents, goEndless, perkNeed, rescue, specialize, startWave, step, towerAt, upgrade, upgradeCost, raiseShield, type Game } from "./sim";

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
  /** Hướng cấp 4 của từng loại (bỏ trống = xen kẽ); "none" = không lên cấp 4 */
  branch?: Partial<Record<TowerKind, 0 | 1>> | "none";
  /** Phước Lành: bỏ trống = chọn ngẫu nhiên; "none" = không lấy; hoặc luôn lấy lá này nếu có */
  perk?: PerkId | "none";
  /** Gọi sớm khi còn ít quái */
  early?: boolean;
  /** Đánh tiếp Vô Tận tới đợt này thì dừng */
  endlessTo?: number;
}

export interface BotResult {
  won: boolean;
  /** Đợt cuối đã tới (1..10) */
  wave: number;
  lives: number;
  crystalsEarned: number;
  towers: number;
  perks: PerkId[];
}

/** Còn ít hơn chừng này Pha Lê thì không dùng kỹ năng */
const RESERVE = 5;

/** Loại tháp bot xây, theo thứ tự bệ (bệ tốt trước, đủ sáu loại) */
const PLAN: TowerKind[] = ["cannon", "tesla", "archer", "cannon", "frost", "barracks", "alchemy", "tesla"];

function spend(g: Game, kinds: TowerKind[], branch: BotOptions["branch"]) {
  const plan = kinds.map((k, pad) => [pad, k] as const).slice(0, g.map.pads.length);
  for (let guard = 0; guard < 50; guard++) {
    // Người chơi thường: đủ tháp cho đợt sắp tới trước (2 tháp + 1 mỗi đợt), rồi mới nâng cấp
    const want = Math.min(plan.length, 2 + g.wave);
    const next = plan.find(([pad]) => !towerAt(g, pad));
    if (next && g.towers.length < want) {
      if (build(g, next[0], next[1]).ok) continue;
      break;
    }
    // Từ giữa trận: có tháp cấp 3 và đủ Pha Lê thì dồn cho cấp 4 trước, thiếu vàng thì để dành
    const way = branch === "none" ? undefined : branch;
    const top = branch !== "none" && g.wave >= 5 && g.crystals >= 3 ? g.towers.find((x) => x.level === 2 && x.branch == null) : undefined;
    if (top) {
      if (specialize(g, top.id, way?.[top.kind] ?? ((top.id % 2) as 0 | 1)).ok) continue;
      break;
    }
    // Có Pha Lê: nâng cấp tháp rẻ nhất trước; ngang giá thì bệ tốt trước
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
  for (const t of g.towers) if (t.stunUntil > g.t && t.stunUntil < g.t + 4) rescue(g, t.id);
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
  const g = createGame(o.difficulty, o.map, o.seed ?? 1);
  // đọc qua hàm: TS không biết startWave / step đổi g.phase
  const phase = () => g.phase;
  const answer = () => {
    for (let i = 0; i < o.questionsPerWave; i++) applyAnswer(g, rng.next() < o.correctRate);
  };
  while (phase() === "build") {
    answer();
    if (g.offer && o.perk !== "none") {
      const open = g.offer.slice(0, perkNeed(g) ? 2 : 3);
      const want = o.perk;
      choosePerk(g, want && open.includes(want) ? want : rng.pick(open));
    }
    if (g.lives <= g.maxLives - 4) raiseShield(g);
    spend(g, o.plan ?? PLAN, o.branch);
    startWave(g);
    for (let n = 1; phase() === "wave"; n++) {
      step(g);
      if (n % 15 === 0) defend(g);
      if (o.early && n % 30 === 0 && g.enemies.length < 5 && callEarly(g).ok) {
        answer();
        spend(g, o.plan ?? PLAN, o.branch);
      }
      drainEvents(g);
    }
    if (phase() === "won" && o.endlessTo && g.wave < o.endlessTo) goEndless(g);
    if (g.endless && g.wave >= (o.endlessTo ?? 0)) break;
  }
  return { won: g.phase === "won" || g.endless, wave: g.wave, lives: g.lives, crystalsEarned: g.stats.crystalsEarned, towers: g.towers.length, perks: g.perks };
}
