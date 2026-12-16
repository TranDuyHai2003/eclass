/**
 * Engine mô phỏng "Pháo Đài Pha Lê": thuần TypeScript, bước cố định (DT), không phụ thuộc trình duyệt.
 * Phần vẽ (components/phao-dai) chỉ đọc trạng thái; mọi thay đổi đi qua các hàm ở đây.
 */
import { DIFFICULTIES, DT, ECONOMY, ENEMIES, SKILLS, SOLDIERS, TOWERS, WAVES, difficultyHp, isBoss, waveGroups, waveHpScale, type Difficulty, type EnemyKind, type SkillKind, type TowerKind } from "./config";
import { VALLEY, nearestOnRoad, pathTable, pointAt, type MapDef, type PathTable } from "./map";

export interface Enemy {
  id: number;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  /** Đang đi ngả đường nào (chỉ số trong `lanes`) */
  lane: number;
  /** Quãng đường đã đi trên ngả đó */
  dist: number;
  slowUntil: number;
  slow: number;
  /** Kỹ năng Đóng Băng: đứng im tới thời điểm này */
  frozenUntil: number;
  /** Lần cuối bị đánh (quái tự liền vết thương phải yên 2 giây) */
  hurtAt: number;
  /** Đang bị lính chặn: đứng lại đánh lính */
  held: boolean;
  hitCooldown: number;
  /** Lần cuối ra đòn (phần vẽ chạy động tác đánh) */
  hitAt: number;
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
  /** Trại Lính: chỗ tập kết trên đường gần trại nhất */
  rally?: { lane: number; dist: number; x: number; z: number };
}

export interface Soldier {
  id: number;
  tower: number;
  /** 0, 1, 2: chỗ đứng trong đội hình */
  slot: number;
  hp: number;
  x: number;
  z: number;
  angle: number;
  moving: boolean;
  /** Quái đang đánh (0 = rảnh) */
  target: number;
  fighting: boolean;
  cooldown: number;
  /** Lần cuối vung kiếm */
  hitAt: number;
  /** Đã ngã: đứng dậy lúc g.t ≥ respawnAt (0 = đang sống) */
  respawnAt: number;
}

/** Vũng độc trên mặt đường */
export interface Puddle {
  id: number;
  x: number;
  z: number;
  r: number;
  dps: number;
  until: number;
}

export interface Shot {
  id: number;
  kind: "ball" | "arrow" | "flask";
  /** Tháp bắn ra */
  tower: number;
  /** Chỗ bắt đầu bay (phần vẽ tính vòng cung) */
  sx: number;
  sz: number;
  /** Độ cao lúc bắn, khi người bắn không phải tháp (chỉ phần vẽ của chế độ đối kháng) */
  sy?: number;
  x: number;
  z: number;
  targetId: number;
  tx: number;
  tz: number;
  damage: number;
  splash: number;
  done: boolean;
}

export type GameEvent =
  | { type: "fire"; tower: number; kind: TowerKind }
  | { type: "boom"; x: number; z: number; r: number }
  | { type: "zap"; points: { x: number; z: number }[]; from: number }
  | { type: "frost"; x: number; z: number; from: number }
  | { type: "hit"; x: number; z: number; dmg: number; poison?: boolean }
  | { type: "splat"; x: number; z: number; r: number; until: number }
  | { type: "slash"; x: number; z: number; by: "soldier" | "enemy"; boss: boolean }
  | { type: "soldierDown"; id: number; level: number; x: number; z: number; angle: number }
  | { type: "kill"; x: number; z: number; kind: EnemyKind; gold: number }
  | { type: "leak"; kind: EnemyKind; lives: number }
  | { type: "meteorCast"; impacts: { x: number; z: number; at: number }[] }
  | { type: "meteor"; x: number; z: number; r: number }
  | { type: "freeze"; until: number; at?: { x: number; z: number } }
  | { type: "waveStart"; wave: number }
  | { type: "waveClear"; wave: number; bonus: number }
  | { type: "won" }
  | { type: "lost"; at?: { x: number; z: number } };

export type Phase = "build" | "wave" | "won" | "lost";

export interface Game {
  difficulty: Difficulty;
  map: MapDef;
  /** Bảng độ dài từng ngả đường */
  lanes: PathTable[];
  t: number;
  phase: Phase;
  /** Số đợt đã bắt đầu (đợt đang chạy = wave - 1 khi phase = "wave") */
  wave: number;
  waveTime: number;
  spawnQueue: { at: number; kind: EnemyKind; lane: number }[];
  gold: number;
  crystals: number;
  lives: number;
  maxLives: number;
  enemies: Enemy[];
  towers: Tower[];
  shots: Shot[];
  soldiers: Soldier[];
  puddles: Puddle[];
  /** Nhịp độc kế tiếp (theo g.t) */
  poisonAt: number;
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
    lanes: map.paths.map(pathTable),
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
    soldiers: [],
    puddles: [],
    poisonAt: 0,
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
  // nhiều ngả đường: quái ra luân phiên từng cổng, nhóm sau bắt đầu ở cổng kế
  g.spawnQueue = waveGroups(g.map, g.wave)
    .flatMap((gr, k) => Array.from({ length: gr.count }, (_, i) => ({ at: gr.delay + i * gr.gap, kind: gr.kind, lane: (i + k) % g.lanes.length })))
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
  const t: Tower = { id: g.nextId++, pad, kind, level: 0, cooldown: 0, aim: 0, invested: cost };
  g.towers.push(t);
  if (kind === "barracks") {
    const near = nearestOnRoad(g.lanes, g.map.pads[pad]);
    const road = g.lanes[near.lane];
    const dist = Math.max(1.6, Math.min(road.length - 1.2, near.dist));
    const p = pointAt(road, dist);
    t.rally = { lane: near.lane, dist, x: p.x, z: p.z };
    t.aim = Math.atan2(p.x - g.map.pads[pad].x, p.z - g.map.pads[pad].z);
    for (let slot = 0; slot < SOLDIERS.perTower; slot++) g.soldiers.push(recruit(g, t, slot));
  }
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
  // lính lên cấp: đổi giáp mới, đầy máu
  for (const s of g.soldiers) if (s.tower === t.id) s.hp = soldierMaxHp(t);
  return OK;
}

export const sellValue = (t: Tower) => Math.floor(t.invested * ECONOMY.sellRefund);

export function sell(g: Game, towerId: number): ActionResult {
  if (over(g)) return fail("Trận đã kết thúc.");
  const i = g.towers.findIndex((x) => x.id === towerId);
  if (i < 0) return fail("Không có tháp.");
  g.gold += sellValue(g.towers[i]);
  g.soldiers = g.soldiers.filter((s) => s.tower !== towerId);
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
  for (const e of g.enemies) e.frozenUntil = Math.max(e.frozenUntil, g.t + (isBoss(e.kind) ? f.bossDuration : f.duration));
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

export const soldierMaxHp = (t: Tower) => TOWERS.barracks.levels[t.level].soldierHp ?? 1;

/** Lính mới bước ra từ cửa trại */
function recruit(g: Game, t: Tower, slot: number): Soldier {
  const p = padPos(g, t);
  return {
    id: g.nextId++,
    tower: t.id,
    slot,
    hp: soldierMaxHp(t),
    x: p.x + Math.sin(t.aim) * 0.5,
    z: p.z + Math.cos(t.aim) * 0.5,
    angle: t.aim,
    moving: false,
    target: 0,
    fighting: false,
    cooldown: slot * 0.15,
    hitAt: -9,
    respawnAt: 0,
  };
}

/** Chỗ đứng trong đội hình: một người giữa đường, hai người hai bên lùi sau (phía Pha Lê) */
const FORMATION: [number, number][] = [
  [-0.2, 0],
  [0.25, 0.42],
  [0.25, -0.42],
];
function postOf(g: Game, t: Tower, slot: number) {
  const r = t.rally!;
  const [along, side] = FORMATION[slot];
  const p = pointAt(g.lanes[r.lane], r.dist + along);
  return { x: p.x + Math.cos(p.angle) * side, z: p.z - Math.sin(p.angle) * side, angle: p.angle + Math.PI };
}

function spawn(g: Game, kind: EnemyKind, lane: number) {
  const def = ENEMIES[kind];
  const hp = Math.round(def.hp * waveHpScale(g.wave - 1) * difficultyHp(g.difficulty, g.wave - 1) * g.map.hpMul);
  const p = pointAt(g.lanes[lane], 0);
  g.enemies.push({
    id: g.nextId++, kind, hp, maxHp: hp, lane, dist: 0, slowUntil: 0, slow: 0, frozenUntil: 0, hurtAt: -9,
    held: false, hitCooldown: 0, hitAt: -9, x: p.x, z: p.z, angle: p.angle,
  });
}

function damage(g: Game, e: Enemy, raw: number, pierce = 0, poison = false) {
  if (e.hp <= 0) return;
  const dmg = Math.max(1, Math.round(raw - ENEMIES[e.kind].armor * (1 - pierce)));
  e.hp -= dmg;
  e.hurtAt = g.t;
  g.events.push(poison ? { type: "hit", x: e.x, z: e.z, dmg, poison } : { type: "hit", x: e.x, z: e.z, dmg });
  if (e.hp <= 0) {
    const gold = ENEMIES[e.kind].gold;
    g.gold += gold;
    g.stats.goldEarned += gold;
    g.stats.kills++;
    g.events.push({ type: "kill", x: e.x, z: e.z, kind: e.kind, gold });
  }
}

/** Đường còn lại tới Pha Lê (so được giữa các ngả dài ngắn khác nhau) */
const toGo = (g: Game, e: Enemy) => g.lanes[e.lane].length - e.dist;

/** Quái trong tầm, ưu tiên con gần Pha Lê nhất */
function pickTarget(g: Game, x: number, z: number, range: number, air: boolean): Enemy | null {
  let best: Enemy | null = null;
  for (const e of g.enemies) {
    if (e.hp <= 0) continue;
    if (!air && ENEMIES[e.kind].flying) continue;
    if (Math.hypot(e.x - x, e.z - z) > range) continue;
    if (!best || toGo(g, e) < toGo(g, best)) best = e;
  }
  return best;
}

const SHOT_SPEED = { ball: 10, arrow: 17, flask: 7.5 };

function fire(g: Game, t: Tower) {
  const def = TOWERS[t.kind];
  const lv = def.levels[t.level];
  const p = padPos(g, t);
  const target = pickTarget(g, p.x, p.z, lv.range, def.air);
  if (!target) return;
  t.aim = Math.atan2(target.x - p.x, target.z - p.z);
  t.cooldown = 1 / lv.rate;
  g.events.push({ type: "fire", tower: t.id, kind: t.kind });
  const shoot = (kind: Shot["kind"], tx: number, tz: number, splash: number) =>
    g.shots.push({ id: g.nextId++, kind, tower: t.id, sx: p.x, sz: p.z, x: p.x, z: p.z, targetId: kind === "flask" ? 0 : target.id, tx, tz, damage: lv.damage, splash, done: false });
  if (t.kind === "cannon") {
    shoot("ball", target.x, target.z, lv.splash ?? 1);
  } else if (t.kind === "archer") {
    shoot("arrow", target.x, target.z, 0);
  } else if (t.kind === "alchemy") {
    // bình không đuổi theo quái: ném đón đầu chỗ nó sắp tới
    const fly = Math.hypot(target.x - p.x, target.z - p.z) / SHOT_SPEED.flask;
    const ahead = target.held || target.frozenUntil > g.t ? 0 : ENEMIES[target.kind].speed * (1 - slowOf(g, target)) * fly;
    const q = pointAt(g.lanes[target.lane], target.dist + ahead);
    shoot("flask", q.x, q.z, lv.splash ?? 1);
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
    // hơi lạnh lan ra quanh mục tiêu: một phát chậm cả tốp, nếu không thì xây Băng luôn thiệt hơn xây tháp sát thương
    const slow = lv.slow ?? 0;
    for (const e of g.enemies) {
      if (e.hp <= 0 || Math.hypot(e.x - target.x, e.z - target.z) > (lv.splash ?? 0)) continue;
      damage(g, e, lv.damage);
      if (e.slowUntil <= g.t || slow >= e.slow) e.slow = slow;
      e.slowUntil = Math.max(e.slowUntil, g.t + (lv.slowTime ?? 1));
    }
  }
}

/** Phần tốc độ đang bị giảm của quái (đã trừ phần nó chống lại được) */
const slowOf = (g: Game, e: Enemy) => (e.slowUntil > g.t ? e.slow * (1 - (ENEMIES[e.kind].slowResist ?? 0)) : 0);

function stepShots(g: Game, dt: number) {
  for (const s of g.shots) {
    const target = s.targetId ? g.enemies.find((e) => e.id === s.targetId && e.hp > 0) : undefined;
    if (target) {
      s.tx = target.x;
      s.tz = target.z;
    }
    const dx = s.tx - s.x;
    const dz = s.tz - s.z;
    const d = Math.hypot(dx, dz);
    const move = SHOT_SPEED[s.kind] * dt;
    if (d > move) {
      s.x += (dx / d) * move;
      s.z += (dz / d) * move;
      continue;
    }
    s.x = s.tx;
    s.z = s.tz;
    s.done = true;
    if (s.kind === "arrow") {
      if (target) damage(g, target, s.damage);
      continue;
    }
    if (s.kind === "ball") g.events.push({ type: "boom", x: s.x, z: s.z, r: s.splash });
    else {
      const t = g.towers.find((x) => x.id === s.tower);
      const lv = TOWERS.alchemy.levels[t?.level ?? 0];
      const until = g.t + (lv.poisonTime ?? 3);
      g.puddles.push({ id: g.nextId++, x: s.x, z: s.z, r: s.splash, dps: lv.poison ?? 0, until });
      g.events.push({ type: "splat", x: s.x, z: s.z, r: s.splash, until });
    }
    for (const e of g.enemies) {
      if (e.hp > 0 && !ENEMIES[e.kind].flying && Math.hypot(e.x - s.x, e.z - s.z) <= s.splash) damage(g, e, s.damage, s.kind === "flask" ? 1 : 0);
    }
  }
  if (g.shots.some((s) => s.done)) g.shots = g.shots.filter((s) => !s.done);
}

/** Vũng độc cắn theo nhịp nửa giây, nhiều vũng chồng nhau chỉ tính vũng mạnh nhất */
const POISON_TICK = 0.5;
function stepPoison(g: Game) {
  if (!g.puddles.length) return;
  if (g.t >= g.poisonAt) {
    g.poisonAt = g.t + POISON_TICK;
    for (const e of g.enemies) {
      if (e.hp <= 0 || ENEMIES[e.kind].flying) continue;
      let dps = 0;
      for (const p of g.puddles) if (p.dps > dps && Math.hypot(e.x - p.x, e.z - p.z) <= p.r) dps = p.dps;
      if (dps) damage(g, e, dps * POISON_TICK, 1, true);
    }
  }
  if (g.puddles.some((p) => p.until <= g.t)) g.puddles = g.puddles.filter((p) => p.until > g.t);
}

/** Lính: về chỗ đứng, xông ra chặn quái trong tầm, đánh nhau, ngã rồi có lính mới */
function stepSoldiers(g: Game, dt: number) {
  for (const e of g.enemies) e.held = false;
  for (const s of g.soldiers) {
    const t = g.towers.find((x) => x.id === s.tower);
    if (!t?.rally) continue;
    const lv = TOWERS.barracks.levels[t.level];
    if (s.respawnAt) {
      if (g.t < s.respawnAt && g.phase === "wave") continue;
      Object.assign(s, recruit(g, t, s.slot), { id: s.id });
    }
    const rally = t.rally;
    // giữ con đang đánh tới khi nó chết hoặc đi khuất; rảnh thì tìm con chưa ai chặn, gần Pha Lê nhất
    let foe = s.target ? g.enemies.find((e) => e.id === s.target && e.hp > 0) : undefined;
    if (foe && Math.hypot(foe.x - rally.x, foe.z - rally.z) > SOLDIERS.reach + 0.6) foe = undefined;
    if (!foe) {
      let busy = 99;
      for (const e of g.enemies) {
        if (e.hp <= 0 || ENEMIES[e.kind].flying || Math.hypot(e.x - rally.x, e.z - rally.z) > SOLDIERS.reach) continue;
        const n = g.soldiers.reduce((k, o) => k + (o !== s && !o.respawnAt && o.target === e.id ? 1 : 0), 0);
        if (n < busy || (n === busy && foe && toGo(g, e) < toGo(g, foe))) {
          busy = n;
          foe = e;
        }
      }
    }
    s.target = foe?.id ?? 0;
    s.fighting = false;
    const post = postOf(g, t, s.slot);
    let goal = post;
    if (foe) {
      const contact = isBoss(foe.kind) ? SOLDIERS.contactBoss : SOLDIERS.contact;
      const side = (s.slot - 1) * 0.5;
      // đứng chắn trước mặt quái, hơi toả ra hai bên
      const fx = Math.sin(foe.angle + side);
      const fz = Math.cos(foe.angle + side);
      goal = { x: foe.x + fx * contact * 0.9, z: foe.z + fz * contact * 0.9, angle: 0 };
      if (Math.hypot(foe.x - s.x, foe.z - s.z) <= contact) {
        s.fighting = true;
        foe.held = true;
      }
    }
    const dx = goal.x - s.x;
    const dz = goal.z - s.z;
    const d = Math.hypot(dx, dz);
    const move = SOLDIERS.speed * dt;
    s.moving = d > 0.04 && !s.fighting;
    if (s.moving) {
      const k = Math.min(1, move / d);
      s.x += dx * k;
      s.z += dz * k;
      s.angle = Math.atan2(dx, dz);
    } else s.angle = foe ? Math.atan2(foe.x - s.x, foe.z - s.z) : post.angle;
    s.cooldown = Math.max(0, s.cooldown - dt);
    if (s.fighting && foe && s.cooldown <= 0) {
      s.cooldown = 1 / lv.rate;
      s.hitAt = g.t;
      g.events.push({ type: "slash", x: foe.x, z: foe.z, by: "soldier", boss: false });
      damage(g, foe, lv.damage, SOLDIERS.pierce);
    }
    if (!foe) s.hp = Math.min(soldierMaxHp(t), s.hp + soldierMaxHp(t) * SOLDIERS.regen * dt);
  }
}

/** Quái bị chặn đánh lại lính: quái thường đánh một người, trùm quét cả đám đứng gần */
function strike(g: Game, e: Enemy, dt: number) {
  e.hitCooldown -= dt;
  const def = ENEMIES[e.kind];
  if (!e.held || e.hitCooldown > 0 || !def.hitRate) return;
  const boss = isBoss(e.kind);
  const near = g.soldiers.filter((s) => !s.respawnAt && (boss ? Math.hypot(s.x - e.x, s.z - e.z) <= SOLDIERS.contactBoss + 0.3 : s.target === e.id && s.fighting));
  if (!near.length) return;
  e.hitCooldown = 1 / def.hitRate;
  e.hitAt = g.t;
  for (const s of boss ? near : near.slice(0, 1)) {
    s.hp -= def.hit;
    g.events.push({ type: "slash", x: s.x, z: s.z, by: "enemy", boss });
    if (s.hp > 0) continue;
    const t = g.towers.find((x) => x.id === s.tower);
    s.respawnAt = g.t + (TOWERS.barracks.levels[t?.level ?? 0].respawn ?? 10);
    s.target = 0;
    s.fighting = false;
    g.events.push({ type: "soldierDown", id: s.id, level: t?.level ?? 0, x: s.x, z: s.z, angle: s.angle });
  }
}

export function step(g: Game, dt = DT) {
  // giữa hai đợt: thời gian trận đứng yên, chỉ có lính đi về chỗ đứng
  if (g.phase === "build" && g.soldiers.length) stepSoldiers(g, dt);
  if (g.phase !== "wave") return;
  g.t += dt;
  g.waveTime += dt;

  while (g.spawnQueue.length && g.spawnQueue[0].at <= g.waveTime) {
    const q = g.spawnQueue.shift()!;
    spawn(g, q.kind, q.lane);
  }

  stepSoldiers(g, dt);
  for (const e of g.enemies) {
    if (e.hp <= 0) continue;
    if (e.frozenUntil > g.t) continue;
    const def = ENEMIES[e.kind];
    if (def.regen && g.t - e.hurtAt > 2) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * def.regen * dt);
    strike(g, e, dt);
    if (e.held) continue;
    const road = g.lanes[e.lane];
    e.dist += def.speed * (1 - slowOf(g, e)) * dt;
    const p = pointAt(road, e.dist);
    e.x = p.x;
    e.z = p.z;
    e.angle = p.angle;
    if (e.dist >= road.length) {
      e.hp = 0;
      g.lives = Math.max(0, g.lives - def.leak);
      g.stats.leaked++;
      g.events.push({ type: "leak", kind: e.kind, lives: def.leak });
    }
  }

  for (const t of g.towers) {
    if (t.kind === "barracks") continue;
    t.cooldown -= dt;
    if (t.cooldown <= 0) fire(g, t);
    if (t.cooldown < 0) t.cooldown = 0;
  }
  stepShots(g, dt);
  stepPoison(g);

  // thiên thạch tới lượt rơi: trúng cả quái bay, xuyên một phần giáp
  if (g.meteors.length) {
    const m = SKILLS.meteor;
    for (const s of g.meteors.filter((x) => x.at <= g.t)) {
      g.events.push({ type: "meteor", x: s.x, z: s.z, r: m.radius });
      for (const e of g.enemies) if (e.hp > 0 && Math.hypot(e.x - s.x, e.z - s.z) <= m.radius) damage(g, e, m.damage, m.pierce);
    }
    g.meteors = g.meteors.filter((x) => x.at > g.t);
  }
  if (g.enemies.some((e) => e.hp <= 0)) g.enemies = g.enemies.filter((e) => e.hp > 0);

  if (g.lives <= 0) {
    g.phase = "lost";
    g.events.push({ type: "lost" });
    return;
  }
  if (!g.spawnQueue.length && !g.enemies.length) {
    g.shots = [];
    g.meteors = [];
    g.puddles = [];
    g.poisonAt = 0;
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
