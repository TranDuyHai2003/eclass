/**
 * Engine mô phỏng "Pháo Đài Pha Lê": thuần TypeScript, bước cố định (DT), không phụ thuộc trình duyệt.
 * Phần vẽ (components/phao-dai) chỉ đọc trạng thái; mọi thay đổi đi qua các hàm ở đây.
 */
import { DIFFICULTIES, DT, ECONOMY, ENEMIES, SKILLS, TOWERS, WAVES, waveHpScale, type Difficulty, type EnemyKind, type SkillKind, type TowerKind } from "./config";
import { VALLEY, pathTable, pointAt, type MapDef, type PathTable } from "./map";

export interface Enemy {
  id: number;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  /** Quãng đường đã đi trên đường */
  dist: number;
  slowUntil: number;
  slow: number;
  /** Kỹ năng Đóng Băng: đứng im tới thời điểm này */
  frozenUntil: number;
  x: number;
  z: number;
  angle: number;
}

export interface Tower {
  id: number;
  pad: number;
  kind: TowerKind;
  /** 0, 1, 2 */
  level: number;
  cooldown: number;
  /** Hướng nòng (radian quanh trục y) */
  aim: number;
  /** Vàng đã bỏ vào (để tính tiền bán) */
  invested: number;
}

export interface Shot {
  id: number;
  x: number;
  z: number;
  targetId: number;
  tx: number;
  tz: number;
  damage: number;
  splash: number;
}

export type GameEvent =
  | { type: "fire"; tower: number; kind: TowerKind }
  | { type: "boom"; x: number; z: number; r: number }
  | { type: "zap"; points: { x: number; z: number }[]; from: number }
  | { type: "frost"; x: number; z: number; from: number }
  | { type: "hit"; x: number; z: number; dmg: number }
  | { type: "kill"; x: number; z: number; kind: EnemyKind; gold: number }
  | { type: "leak"; kind: EnemyKind; lives: number }
  | { type: "meteorCast"; impacts: { x: number; z: number; at: number }[] }
  | { type: "meteor"; x: number; z: number; r: number }
  | { type: "freeze"; until: number }
  | { type: "waveStart"; wave: number }
  | { type: "waveClear"; wave: number; bonus: number }
  | { type: "won" }
  | { type: "lost" };

export type Phase = "build" | "wave" | "won" | "lost";

export interface Game {
  difficulty: Difficulty;
  map: MapDef;
  path: PathTable;
  t: number;
  phase: Phase;
  /** Số đợt đã bắt đầu (đợt đang chạy = wave - 1 khi phase = "wave") */
  wave: number;
  waveTime: number;
  spawnQueue: { at: number; kind: EnemyKind }[];
  gold: number;
  crystals: number;
  lives: number;
  maxLives: number;
  enemies: Enemy[];
  towers: Tower[];
  shots: Shot[];
  nextId: number;
  streak: number;
  shieldWave: number;
  /** Thời điểm (g.t) kỹ năng dùng lại được */
  skillReady: Record<SkillKind, number>;
  /** Thiên thạch đang rơi (nổ khi g.t ≥ at) */
  meteors: { x: number; z: number; at: number }[];
  events: GameEvent[];
  stats: { kills: number; leaked: number; correct: number; wrong: number; crystalsEarned: number; goldEarned: number };
}

export function createGame(difficulty: Difficulty, map: MapDef = VALLEY): Game {
  const d = DIFFICULTIES[difficulty];
  return {
    difficulty,
    map,
    path: pathTable(map.path),
    t: 0,
    phase: "build",
    wave: 0,
    waveTime: 0,
    spawnQueue: [],
    gold: ECONOMY.startGold,
    crystals: 0,
    lives: d.lives,
    maxLives: d.lives,
    enemies: [],
    towers: [],
    shots: [],
    nextId: 1,
    streak: 0,
    shieldWave: -1,
    skillReady: { meteor: 0, freeze: 0 },
    meteors: [],
    events: [],
    stats: { kills: 0, leaked: 0, correct: 0, wrong: 0, crystalsEarned: 0, goldEarned: 0 },
  };
}

export const totalWaves = () => WAVES.length;

// ───────────── Hành động của người chơi ─────────────

export type ActionResult = { ok: true } | { ok: false; error: string };
const fail = (error: string): ActionResult => ({ ok: false, error });
const OK: ActionResult = { ok: true };
const over = (g: Game) => g.phase === "won" || g.phase === "lost";

export function startWave(g: Game): ActionResult {
  if (g.phase !== "build") return fail("Đợt quái đang diễn ra.");
  if (g.wave >= WAVES.length) return fail("Đã hết đợt.");
  const groups = WAVES[g.wave];
  g.spawnQueue = groups
    .flatMap((gr) => Array.from({ length: gr.count }, (_, i) => ({ at: gr.delay + i * gr.gap, kind: gr.enemy })))
    .sort((a, b) => a.at - b.at);
  g.wave += 1;
  g.waveTime = 0;
  g.phase = "wave";
  g.events.push({ type: "waveStart", wave: g.wave });
  return OK;
}

export function towerAt(g: Game, pad: number) {
  return g.towers.find((t) => t.pad === pad);
}

export function build(g: Game, pad: number, kind: TowerKind): ActionResult {
  if (over(g)) return fail("Trận đã kết thúc.");
  if (pad < 0 || pad >= g.map.pads.length) return fail("Bệ không tồn tại.");
  if (towerAt(g, pad)) return fail("Bệ đã có tháp.");
  const cost = TOWERS[kind].levels[0].gold;
  if (g.gold < cost) return fail(`Cần ${cost} vàng.`);
  g.gold -= cost;
  g.towers.push({ id: g.nextId++, pad, kind, level: 0, cooldown: 0, aim: 0, invested: cost });
  return OK;
}

export function upgradeCost(t: Tower) {
  const next = TOWERS[t.kind].levels[t.level + 1];
  return next ? { gold: next.gold, crystals: next.crystals } : null;
}

export function upgrade(g: Game, towerId: number): ActionResult {
  if (over(g)) return fail("Trận đã kết thúc.");
  const t = g.towers.find((x) => x.id === towerId);
  if (!t) return fail("Không có tháp.");
  const c = upgradeCost(t);
  if (!c) return fail("Tháp đã cấp tối đa.");
  if (g.crystals < c.crystals) return fail(`Cần ${c.crystals} Pha Lê — trả lời đúng câu hỏi để có.`);
  if (g.gold < c.gold) return fail(`Cần ${c.gold} vàng.`);
  g.gold -= c.gold;
  g.crystals -= c.crystals;
  t.level += 1;
  t.invested += c.gold;
  return OK;
}

export const sellValue = (t: Tower) => Math.floor(t.invested * ECONOMY.sellRefund);

export function sell(g: Game, towerId: number): ActionResult {
  if (over(g)) return fail("Trận đã kết thúc.");
  const i = g.towers.findIndex((x) => x.id === towerId);
  if (i < 0) return fail("Không có tháp.");
  g.gold += sellValue(g.towers[i]);
  g.towers.splice(i, 1);
  return OK;
}

/** Khiên Pha Lê: +mạng (không vượt mạng ban đầu), mỗi đợt một lần */
export function raiseShield(g: Game): ActionResult {
  if (over(g)) return fail("Trận đã kết thúc.");
  if (g.shieldWave === g.wave) return fail("Đợt này đã dùng Khiên rồi.");
  if (g.crystals < ECONOMY.shieldCost) return fail(`Cần ${ECONOMY.shieldCost} Pha Lê.`);
  if (g.lives >= g.maxLives) return fail("Pha Lê còn đủ mạng.");
  g.crystals -= ECONOMY.shieldCost;
  g.lives = Math.min(g.maxLives, g.lives + ECONOMY.shieldLives);
  g.shieldWave = g.wave;
  return OK;
}

/** Giây còn lại tới khi kỹ năng dùng lại được (0 = sẵn sàng) */
export const skillWait = (g: Game, k: SkillKind) => Math.max(0, g.skillReady[k] - g.t);

function skillCheck(g: Game, k: SkillKind): ActionResult | null {
  if (over(g)) return fail("Trận đã kết thúc.");
  if (g.phase !== "wave") return fail("Chỉ dùng kỹ năng khi đợt quái đang diễn ra.");
  const wait = skillWait(g, k);
  if (wait > 0) return fail(`${SKILLS[k].name} hồi chiêu, còn ${Math.ceil(wait)} giây.`);
  if (g.crystals < SKILLS[k].cost) return fail(`Cần ${SKILLS[k].cost} Pha Lê — trả lời đúng câu hỏi để có.`);
  return null;
}

/** Mưa Thiên Thạch tại (x, z): các viên rơi lệch quanh điểm chọn (cố định, không ngẫu nhiên) */
export function castMeteor(g: Game, x: number, z: number): ActionResult {
  const bad = skillCheck(g, "meteor");
  if (bad) return bad;
  const m = SKILLS.meteor;
  const hw = g.map.width / 2;
  const hd = g.map.depth / 2;
  const cx = Math.max(-hw, Math.min(hw, x));
  const cz = Math.max(-hd, Math.min(hd, z));
  const impacts = Array.from({ length: m.count }, (_, i) => {
    const a = (i / m.count) * Math.PI * 2 + 0.6;
    const r = i === 0 ? 0 : m.spread;
    return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, at: g.t + m.delay + i * m.gap };
  });
  g.crystals -= m.cost;
  g.skillReady.meteor = g.t + m.cooldown;
  g.meteors.push(...impacts);
  g.events.push({ type: "meteorCast", impacts });
  return OK;
}

/** Đóng Băng: mọi quái đang có mặt đứng im (trùm ngắn hơn) */
export function castFreeze(g: Game): ActionResult {
  const bad = skillCheck(g, "freeze");
  if (bad) return bad;
  const f = SKILLS.freeze;
  g.crystals -= f.cost;
  g.skillReady.freeze = g.t + f.cooldown;
  for (const e of g.enemies) e.frozenUntil = Math.max(e.frozenUntil, g.t + (e.kind === "boss" ? f.bossDuration : f.duration));
  g.events.push({ type: "freeze", until: g.t + f.duration });
  return OK;
}

/** Ghi kết quả một câu hỏi; trả về số Pha Lê nhận được */
export function applyAnswer(g: Game, correct: boolean): number {
  if (!correct) {
    g.streak = 0;
    g.stats.wrong++;
    return 0;
  }
  g.stats.correct++;
  g.streak++;
  let gain = ECONOMY.crystalPerCorrect;
  if (g.streak % ECONOMY.streakEvery === 0) gain += ECONOMY.streakBonus;
  g.crystals += gain;
  g.stats.crystalsEarned += gain;
  return gain;
}

// ───────────── Mô phỏng ─────────────

const padPos = (g: Game, t: Tower) => g.map.pads[t.pad];

function spawn(g: Game, kind: EnemyKind) {
  const def = ENEMIES[kind];
  const hp = Math.round(def.hp * waveHpScale(g.wave - 1) * DIFFICULTIES[g.difficulty].hp * g.map.hpMul);
  const p = pointAt(g.path, 0);
  g.enemies.push({ id: g.nextId++, kind, hp, maxHp: hp, dist: 0, slowUntil: 0, slow: 0, frozenUntil: 0, x: p.x, z: p.z, angle: p.angle });
}

function damage(g: Game, e: Enemy, raw: number, pierce = 0) {
  if (e.hp <= 0) return;
  const dmg = Math.max(1, Math.round(raw - ENEMIES[e.kind].armor * (1 - pierce)));
  e.hp -= dmg;
  g.events.push({ type: "hit", x: e.x, z: e.z, dmg });
  if (e.hp <= 0) {
    const gold = ENEMIES[e.kind].gold;
    g.gold += gold;
    g.stats.goldEarned += gold;
    g.stats.kills++;
    g.events.push({ type: "kill", x: e.x, z: e.z, kind: e.kind, gold });
  }
}

/** Quái trong tầm, ưu tiên con đi xa nhất (gần Pha Lê nhất) */
function pickTarget(g: Game, x: number, z: number, range: number, air: boolean): Enemy | null {
  let best: Enemy | null = null;
  for (const e of g.enemies) {
    if (e.hp <= 0) continue;
    if (!air && ENEMIES[e.kind].flying) continue;
    if (Math.hypot(e.x - x, e.z - z) > range) continue;
    if (!best || e.dist > best.dist) best = e;
  }
  return best;
}

function fire(g: Game, t: Tower) {
  const def = TOWERS[t.kind];
  const lv = def.levels[t.level];
  const p = padPos(g, t);
  const target = pickTarget(g, p.x, p.z, lv.range, def.air);
  if (!target) return;
  t.aim = Math.atan2(target.x - p.x, target.z - p.z);
  t.cooldown = 1 / lv.rate;
  g.events.push({ type: "fire", tower: t.id, kind: t.kind });
  if (t.kind === "cannon") {
    g.shots.push({ id: g.nextId++, x: p.x, z: p.z, targetId: target.id, tx: target.x, tz: target.z, damage: lv.damage, splash: lv.splash ?? 1 });
  } else if (t.kind === "tesla") {
    const hit = [target];
    while (hit.length < (lv.chain ?? 1)) {
      const last = hit[hit.length - 1];
      let next: Enemy | null = null;
      let nd = 1.8;
      for (const e of g.enemies) {
        if (e.hp <= 0 || hit.includes(e)) continue;
        const d = Math.hypot(e.x - last.x, e.z - last.z);
        if (d < nd) {
          nd = d;
          next = e;
        }
      }
      if (!next) break;
      hit.push(next);
    }
    g.events.push({ type: "zap", from: t.id, points: [{ x: p.x, z: p.z }, ...hit.map((e) => ({ x: e.x, z: e.z }))] });
    for (const e of hit) damage(g, e, lv.damage);
  } else {
    g.events.push({ type: "frost", from: t.id, x: target.x, z: target.z });
    damage(g, target, lv.damage);
    const slow = lv.slow ?? 0;
    if (target.hp > 0 && (target.slowUntil <= g.t || slow >= target.slow)) target.slow = slow;
    target.slowUntil = Math.max(target.slowUntil, g.t + (lv.slowTime ?? 1));
  }
}

const SHOT_SPEED = 10;

export function step(g: Game, dt = DT) {
  if (g.phase !== "wave") return;
  g.t += dt;
  g.waveTime += dt;

  while (g.spawnQueue.length && g.spawnQueue[0].at <= g.waveTime) spawn(g, g.spawnQueue.shift()!.kind);

  for (const e of g.enemies) {
    if (e.hp <= 0) continue;
    if (e.frozenUntil > g.t) continue;
    const slowed = e.slowUntil > g.t ? e.slow : 0;
    e.dist += ENEMIES[e.kind].speed * (1 - slowed) * dt;
    const p = pointAt(g.path, e.dist);
    e.x = p.x;
    e.z = p.z;
    e.angle = p.angle;
    if (e.dist >= g.path.length) {
      const leak = ENEMIES[e.kind].leak;
      e.hp = 0;
      g.lives = Math.max(0, g.lives - leak);
      g.stats.leaked++;
      g.events.push({ type: "leak", kind: e.kind, lives: leak });
    }
  }

  for (const t of g.towers) {
    t.cooldown -= dt;
    if (t.cooldown <= 0) fire(g, t);
    if (t.cooldown < 0) t.cooldown = 0;
  }

  for (const s of g.shots) {
    const target = g.enemies.find((e) => e.id === s.targetId && e.hp > 0);
    if (target) {
      s.tx = target.x;
      s.tz = target.z;
    }
    const dx = s.tx - s.x;
    const dz = s.tz - s.z;
    const d = Math.hypot(dx, dz);
    const move = SHOT_SPEED * dt;
    if (d <= move) {
      s.x = s.tx;
      s.z = s.tz;
      s.damage = -s.damage; // đánh dấu đã nổ
      g.events.push({ type: "boom", x: s.x, z: s.z, r: s.splash });
      for (const e of g.enemies) {
        if (e.hp > 0 && !ENEMIES[e.kind].flying && Math.hypot(e.x - s.x, e.z - s.z) <= s.splash) damage(g, e, -s.damage);
      }
    } else {
      s.x += (dx / d) * move;
      s.z += (dz / d) * move;
    }
  }
  g.shots = g.shots.filter((s) => s.damage > 0);

  // thiên thạch tới lượt rơi: trúng cả quái bay, xuyên một phần giáp
  if (g.meteors.length) {
    const m = SKILLS.meteor;
    for (const s of g.meteors.filter((x) => x.at <= g.t)) {
      g.events.push({ type: "meteor", x: s.x, z: s.z, r: m.radius });
      for (const e of g.enemies) if (e.hp > 0 && Math.hypot(e.x - s.x, e.z - s.z) <= m.radius) damage(g, e, m.damage, m.pierce);
    }
    g.meteors = g.meteors.filter((x) => x.at > g.t);
  }
  g.enemies = g.enemies.filter((e) => e.hp > 0);

  if (g.lives <= 0) {
    g.phase = "lost";
    g.events.push({ type: "lost" });
    return;
  }
  if (!g.spawnQueue.length && !g.enemies.length) {
    g.shots = [];
    g.meteors = [];
    const bonus = ECONOMY.waveBonusBase + ECONOMY.waveBonusPer * (g.wave - 1);
    g.gold += bonus;
    g.stats.goldEarned += bonus;
    g.events.push({ type: "waveClear", wave: g.wave, bonus });
    if (g.wave >= WAVES.length) {
      g.phase = "won";
      g.events.push({ type: "won" });
    } else {
      g.phase = "build";
    }
  }
}

/** Lấy và xoá các sự kiện (phần vẽ / âm thanh dùng) */
export function drainEvents(g: Game): GameEvent[] {
  const ev = g.events;
  g.events = [];
  return ev;
}
