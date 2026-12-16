/**
 * Engine mô phỏng "Pháo Đài Pha Lê": thuần TypeScript, bước cố định (DT), không phụ thuộc trình duyệt.
 * Phần vẽ (components/phao-dai) chỉ đọc trạng thái; mọi thay đổi đi qua các hàm ở đây.
 */
import { createRng } from "@/lib/world/rng";
import {
  BOSS_SKILLS, DIFFICULTIES, DT, ECONOMY, ELITE, ENEMIES, PERKS, PERK_IDS, PERK_NEED, SKILLS, SOLDIERS, TOWERS, WAVES, bossSkill, difficultyHp, isBoss, perkAfter, waveGroups, waveHpScale,
  type BossCast, type Difficulty, type EnemyKind, type PerkId, type SkillKind, type TowerKind, type TowerLevel,
} from "./config";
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
  /** Tinh Anh (ELITE) */
  elite: boolean;
  /** Khiên Đá: còn chặn được mấy phát */
  ward: number;
  /** Trùm đang gồng chiêu tới thời điểm này (0 = không) */
  castUntil: number;
  /** Chiêu kế tiếp: thời điểm (theo g.t), hoặc với cú húc là mốc máu thứ mấy */
  castNext: number;
  /** Đang húc tới thời điểm này */
  chargeUntil: number;
  /** Axit: mất giáp và yếu đi tới thời điểm này, thêm bao nhiêu phần sát thương */
  weakUntil: number;
  weak: number;
}

/** Chọn mục tiêu: con gần Pha Lê nhất / con nhiều máu nhất */
export type Focus = "first" | "strong";

export interface Tower {
  id: number;
  pad: number;
  kind: TowerKind;
  /** 0, 1, 2 */
  level: number;
  /** Cấp 4: hướng đã chọn (level vẫn là 2); null = chưa */
  branch: 0 | 1 | null;
  focus: Focus;
  /** Trùm ném đá lửa trúng: ngừng bắn tới thời điểm này */
  stunUntil: number;
  /** Số phát đã bắn (Tim Băng đếm phát thứ tư) */
  shots: number;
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
  /** Lửa của Hoả Long (không có = độc) */
  fire?: boolean;
  weaken?: number;
  loot?: number;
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
  pierce?: number;
  done: boolean;
}

export type GameEvent =
  | { type: "fire"; tower: number; kind: TowerKind }
  | { type: "boom"; x: number; z: number; r: number }
  | { type: "zap"; points: { x: number; z: number }[]; from: number }
  | { type: "frost"; x: number; z: number; from: number }
  | { type: "hit"; x: number; z: number; dmg: number; poison?: boolean }
  | { type: "splat"; x: number; z: number; r: number; until: number; fire?: boolean; gold?: boolean }
  | { type: "slash"; x: number; z: number; by: "soldier" | "enemy"; boss: boolean }
  | { type: "soldierDown"; id: number; level: number; x: number; z: number; angle: number }
  | { type: "kill"; x: number; z: number; kind: EnemyKind; gold: number; elite?: boolean }
  | { type: "block"; x: number; z: number; left: number }
  | { type: "split"; x: number; z: number }
  | { type: "stun"; x: number; z: number; id: number; until: number }
  | { type: "chill"; x: number; z: number; r: number }
  | { type: "bossCast"; id: number; cast: BossCast; x: number; z: number; until: number }
  | { type: "bossBreak"; id: number; x: number; z: number }
  | { type: "bossCharge"; id: number; x: number; z: number; until: number }
  | { type: "bossHeal"; id: number; x: number; z: number; r: number; healed: { x: number; z: number }[] }
  | { type: "hurl"; id: number; x: number; z: number; tower: number; tx: number; tz: number; at: number }
  | { type: "towerStun"; tower: number; x: number; z: number; until: number }
  | { type: "rescue"; tower: number; x: number; z: number }
  | { type: "perk"; perk: PerkId }
  | { type: "leak"; kind: EnemyKind; lives: number }
  | { type: "meteorCast"; impacts: { x: number; z: number; at: number }[] }
  | { type: "meteor"; x: number; z: number; r: number }
  | { type: "freeze"; until: number; at?: { x: number; z: number } }
  | { type: "waveStart"; wave: number; early?: number }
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
  spawnQueue: { at: number; kind: EnemyKind; lane: number; elite?: boolean }[];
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
  /** Đá lửa đang bay tới tháp */
  hurls: { tower: number; at: number }[];
  seed: number;
  perks: PerkId[];
  /** Phước Lành đang chờ chọn (lá cuối bị khoá tới khi đúng đủ PERK_NEED câu) */
  offer: PerkId[] | null;
  /** Số câu đúng lúc chọn Phước Lành lần trước */
  perkMark: number;
  endless: boolean;
  events: GameEvent[];
  stats: { kills: number; leaked: number; correct: number; wrong: number; crystalsEarned: number; goldEarned: number };
}

export function createGame(difficulty: Difficulty, map: MapDef = VALLEY, seed = 1): Game {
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
    hurls: [],
    seed,
    perks: [],
    offer: null,
    perkMark: 0,
    endless: false,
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

/** Còn đợt nữa không (Vô Tận: luôn còn) */
export const hasNextWave = (g: Game) => g.endless || g.wave < WAVES.length;

function queueWave(g: Game, early?: number) {
  // nhiều ngả đường: quái ra luân phiên từng cổng, nhóm sau bắt đầu ở cổng kế
  g.spawnQueue = waveGroups(g.map, g.wave)
    .flatMap((gr, k) => Array.from({ length: gr.count }, (_, i) => ({ at: gr.delay + i * gr.gap, kind: gr.kind, lane: (i + k) % g.lanes.length, ...(gr.elite && { elite: true }) })))
    .sort((a, b) => a.at - b.at);
  g.wave += 1;
  g.waveTime = 0;
  g.phase = "wave";
  g.events.push(early == null ? { type: "waveStart", wave: g.wave } : { type: "waveStart", wave: g.wave, early });
}

/** Bắt đầu đợt kế; Phước Lành chưa chọn thì bỏ qua (giao diện bắt chọn trước) */
export function startWave(g: Game): ActionResult {
  if (g.phase !== "build") return fail("Đợt quái đang diễn ra.");
  if (!hasNextWave(g)) return fail("Đã hết đợt.");
  g.offer = null;
  queueWave(g);
  return OK;
}

const waveBonus = (g: Game) => ECONOMY.waveBonusBase + ECONOMY.waveBonusPer * Math.min(g.wave - 1, 15);
/** Vàng nhận được nếu gọi sớm ngay lúc này; null = chưa gọi được */
export function earlyBonus(g: Game): number | null {
  if (g.phase !== "wave" || g.spawnQueue.length || !g.enemies.length || !hasNextWave(g) || perkAfter(g.wave)) return null;
  // trùm phải đánh riêng: không gọi đợt trùm chồng lên, cũng không gọi khi trùm còn sống
  if (g.enemies.some((e) => isBoss(e.kind)) || waveGroups(g.map, g.wave).some((x) => isBoss(x.kind))) return null;
  return Math.max(ECONOMY.earlyMin, Math.min(ECONOMY.earlyMax, g.enemies.length * ECONOMY.earlyPer));
}
/** Gọi sớm đợt kế khi đợt này đã ra hết quái: nhận luôn thưởng qua đợt và vàng gọi sớm */
export function callEarly(g: Game): ActionResult {
  const bonus = earlyBonus(g);
  if (bonus == null) return fail("Chưa gọi sớm được.");
  const total = bonus + waveBonus(g);
  g.gold += total;
  g.stats.goldEarned += total;
  queueWave(g, total);
  return OK;
}

/** Thắng đợt cuối rồi đánh tiếp không giới hạn */
export function goEndless(g: Game): ActionResult {
  if (g.phase !== "won") return fail("Phải thắng đủ các đợt đã.");
  g.endless = true;
  g.phase = "build";
  return OK;
}

// ───────────── Phước Lành ─────────────

export const hasPerk = (g: Game, id: PerkId) => g.perks.includes(id);
const perkV = (g: Game, id: PerkId) => (hasPerk(g, id) ? PERKS[id].v : 0);
/** Còn phải đúng mấy câu nữa mới mở lá thứ ba */
export const perkNeed = (g: Game) => Math.max(0, PERK_NEED - (g.stats.correct - g.perkMark));

/** Ba lá cho lần này: lấy theo seed của trận, không trùng lá đã có; bỏ lá vô dụng với đội hình hiện tại */
function drawPerks(g: Game): PerkId[] | null {
  const own = (...k: TowerKind[]) => g.towers.some((t) => k.includes(t.kind));
  const ok = PERK_IDS.filter(
    (id) =>
      !hasPerk(g, id) &&
      (id !== "powder" || own("cannon", "alchemy")) &&
      (id !== "sight" || own("archer", "tesla")) &&
      (id !== "chill" || own("frost")) &&
      (id !== "steel" || own("barracks")),
  );
  const pick = createRng(g.seed * 7919 + g.wave * 31).shuffle(ok).slice(0, 3);
  return pick.length ? pick : null;
}

export function choosePerk(g: Game, id: PerkId): ActionResult {
  if (over(g)) return fail("Trận đã kết thúc.");
  const i = g.offer?.indexOf(id) ?? -1;
  if (i < 0) return fail("Lá này không có trong lượt chọn.");
  if (i === 2 && perkNeed(g) > 0) return fail(`Trả lời đúng thêm ${perkNeed(g)} câu để mở lá này.`);
  g.perks.push(id);
  g.offer = null;
  g.perkMark = g.stats.correct;
  if (id === "gold") {
    g.gold += PERKS.gold.v;
    g.stats.goldEarned += PERKS.gold.v;
  } else if (id === "heart") {
    g.maxLives += PERKS.heart.v;
    g.lives += PERKS.heart.v;
  } else if (id === "steel") for (const s of g.soldiers) s.hp *= 1 + PERKS.steel.v;
  g.events.push({ type: "perk", perk: id });
  return OK;
}

/** Số liệu gốc của tháp theo cấp / hướng (chưa tính Phước Lành) */
export const baseStats = (t: Pick<Tower, "kind" | "level" | "branch">): TowerLevel => (t.branch == null ? TOWERS[t.kind].levels[t.level] : TOWERS[t.kind].branches[t.branch].stats);

/** Số liệu đang có hiệu lực: cấp, hướng, Phước Lành. Nhớ lại theo từng tháp vì engine hỏi mỗi phát bắn */
const statCache = new WeakMap<Tower, { key: string; v: TowerLevel }>();
export function statsOf(g: Game, t: Tower): TowerLevel {
  const key = `${t.level}:${t.branch}:${g.perks.length}`;
  const hit = statCache.get(t);
  if (hit?.key === key) return hit.v;
  const b = baseStats(t);
  const dmg = 1 + (t.kind === "cannon" || t.kind === "alchemy" ? perkV(g, "powder") : t.kind === "archer" || t.kind === "tesla" ? perkV(g, "sight") : t.kind === "barracks" ? perkV(g, "steel") : 0);
  const v: TowerLevel = { ...b, damage: b.damage * dmg, range: b.range * (1 + perkV(g, "range")), rate: b.rate * (1 + (t.kind === "barracks" ? 0 : perkV(g, "haste"))) };
  if (b.poison) v.poison = b.poison * dmg;
  if (b.soldierHp) v.soldierHp = Math.round(b.soldierHp * dmg);
  if (b.slowTime && hasPerk(g, "chill")) v.slowTime = b.slowTime * 1.5;
  statCache.set(t, { key, v });
  return v;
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
  const t: Tower = { id: g.nextId++, pad, kind, level: 0, branch: null, focus: "first", stunUntil: 0, shots: 0, cooldown: 0, aim: 0, invested: cost };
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
  if (!c) return fail(t.level === 2 && t.branch == null ? "Chọn hướng cho cấp 4." : "Tháp đã cấp tối đa.");
  if (g.crystals < c.crystals) return fail(`Cần ${c.crystals} Pha Lê — trả lời đúng câu hỏi để có.`);
  if (g.gold < c.gold) return fail(`Cần ${c.gold} vàng.`);
  g.gold -= c.gold;
  g.crystals -= c.crystals;
  t.level += 1;
  t.invested += c.gold;
  // lính lên cấp: đổi giáp mới, đầy máu
  for (const s of g.soldiers) if (s.tower === t.id) s.hp = soldierMaxHp(g, t);
  return OK;
}

/** Cấp 4: chọn hướng `branch`, không đổi lại được */
export function specialize(g: Game, towerId: number, branch: 0 | 1): ActionResult {
  if (over(g)) return fail("Trận đã kết thúc.");
  const t = g.towers.find((x) => x.id === towerId);
  if (!t) return fail("Không có tháp.");
  if (t.branch != null) return fail("Tháp đã chọn hướng rồi.");
  if (t.level < 2) return fail("Tháp phải lên cấp 3 trước.");
  const c = TOWERS[t.kind].branches[branch].stats;
  if (g.crystals < c.crystals) return fail(`Cần ${c.crystals} Pha Lê — trả lời đúng câu hỏi để có.`);
  if (g.gold < c.gold) return fail(`Cần ${c.gold} vàng.`);
  g.gold -= c.gold;
  g.crystals -= c.crystals;
  t.branch = branch;
  t.invested += c.gold;
  for (const s of g.soldiers) if (s.tower === t.id) s.hp = soldierMaxHp(g, t);
  return OK;
}

export function setFocus(g: Game, towerId: number, focus: Focus): ActionResult {
  const t = g.towers.find((x) => x.id === towerId);
  if (!t) return fail("Không có tháp.");
  t.focus = focus;
  return OK;
}

export const isStunned = (g: Game, t: Tower) => t.stunUntil > g.t;
/** Chạm vào tháp đang cháy: dập lửa, tháp bắn lại ngay */
export function rescue(g: Game, towerId: number): ActionResult {
  const t = g.towers.find((x) => x.id === towerId);
  if (!t || !isStunned(g, t)) return fail("Tháp vẫn ổn.");
  t.stunUntil = 0;
  g.events.push({ type: "rescue", tower: t.id, ...padPos(g, t) });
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

/** Giây hồi chiêu đầy của kỹ năng (đã tính Phước Lành) */
export const skillCooldown = (g: Game, k: SkillKind) => SKILLS[k].cooldown * (1 - perkV(g, "hourglass"));

export const skillCost = (g: Game, k: SkillKind) => SKILLS[k].cost - (hasPerk(g, "hourglass") ? 1 : 0);

function skillCheck(g: Game, k: SkillKind): ActionResult | null {
  if (over(g)) return fail("Trận đã kết thúc.");
  if (g.phase !== "wave") return fail("Chỉ dùng kỹ năng khi đợt quái đang diễn ra.");
  const wait = skillWait(g, k);
  if (wait > 0) return fail(`${SKILLS[k].name} hồi chiêu, còn ${Math.ceil(wait)} giây.`);
  if (g.crystals < skillCost(g, k)) return fail(`Cần ${skillCost(g, k)} Pha Lê — trả lời đúng câu hỏi để có.`);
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
  const count = m.count + perkV(g, "meteor");
  const impacts = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 + 0.6;
    const r = i === 0 ? 0 : m.spread;
    return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, at: g.t + m.delay + i * m.gap };
  });
  g.crystals -= skillCost(g, "meteor");
  g.skillReady.meteor = g.t + skillCooldown(g, "meteor");
  g.meteors.push(...impacts);
  g.events.push({ type: "meteorCast", impacts });
  return OK;
}

/** Đóng Băng: mọi quái đang có mặt đứng im (trùm ngắn hơn) */
export function castFreeze(g: Game): ActionResult {
  const bad = skillCheck(g, "freeze");
  if (bad) return bad;
  const f = SKILLS.freeze;
  g.crystals -= skillCost(g, "freeze");
  g.skillReady.freeze = g.t + skillCooldown(g, "freeze");
  for (const e of g.enemies) {
    e.frozenUntil = Math.max(e.frozenUntil, g.t + (isBoss(e.kind) ? f.bossDuration : f.duration));
    // trùm đang gồng hoặc đang húc: hỏng chiêu
    if (e.castUntil > g.t || e.chargeUntil > g.t) {
      e.castUntil = e.chargeUntil = 0;
      g.events.push({ type: "bossBreak", id: e.id, x: e.x, z: e.z });
    }
  }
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
  if (g.streak % (perkV(g, "streak") || ECONOMY.streakEvery) === 0) gain += ECONOMY.streakBonus;
  g.crystals += gain;
  g.stats.crystalsEarned += gain;
  return gain;
}

// ───────────── Mô phỏng ─────────────

const padPos = (g: Game, t: Tower) => g.map.pads[t.pad];

export const soldierMaxHp = (g: Game, t: Tower) => statsOf(g, t).soldierHp ?? 1;

/** Lính mới bước ra từ cửa trại */
function recruit(g: Game, t: Tower, slot: number): Soldier {
  const p = padPos(g, t);
  return {
    id: g.nextId++,
    tower: t.id,
    slot,
    hp: soldierMaxHp(g, t),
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

function spawn(g: Game, kind: EnemyKind, lane: number, elite = false, dist = 0, part = 1) {
  const def = ENEMIES[kind];
  const hp = Math.round(def.hp * waveHpScale(g.wave - 1) * difficultyHp(g.difficulty, g.wave - 1) * g.map.hpMul * (elite ? ELITE.hp : 1) * part);
  const p = pointAt(g.lanes[lane], dist);
  const sk = bossSkill(kind);
  g.enemies.push({
    id: g.nextId++, kind, hp, maxHp: hp, lane, dist, slowUntil: 0, slow: 0, frozenUntil: 0, hurtAt: -9,
    held: false, hitCooldown: 0, hitAt: -9, x: p.x, z: p.z, angle: p.angle,
    elite, ward: elite && def.role === "tank" ? ELITE.ward : 0,
    castUntil: 0, castNext: sk && sk.cast !== "charge" ? g.t + sk.every * 0.6 : 0, chargeUntil: 0, weakUntil: 0, weak: 0,
  });
}

function damage(g: Game, e: Enemy, raw: number, pierce = 0, poison = false) {
  if (e.hp <= 0) return;
  e.hurtAt = g.t;
  // Khiên Đá: mỗi phát bắn mất một lớp khiên thay vì mất máu; độc, lửa thì len qua được
  if (e.ward > 0 && !poison) {
    e.ward--;
    g.events.push({ type: "block", x: e.x, z: e.z, left: e.ward });
    return;
  }
  const weak = e.weakUntil > g.t;
  const more = (1 + (weak ? e.weak : 0)) * (1 + (e.slowUntil > g.t ? perkV(g, "chill") : 0));
  const dmg = Math.max(1, Math.round((raw - (weak ? 0 : ENEMIES[e.kind].armor * (1 - pierce))) * more));
  e.hp -= dmg;
  if (e.hp > 0 && !isBoss(e.kind) && e.hp < e.maxHp * perkV(g, "execute")) e.hp = 0;
  g.events.push(poison ? { type: "hit", x: e.x, z: e.z, dmg, poison } : { type: "hit", x: e.x, z: e.z, dmg });
  if (e.hp > 0) return;
  const loot = g.puddles.reduce((m, p) => (p.loot && p.loot > m && !ENEMIES[e.kind].flying && Math.hypot(e.x - p.x, e.z - p.z) <= p.r ? p.loot : m), 0);
  const gold = Math.round(ENEMIES[e.kind].gold * (e.elite ? ELITE.gold : 1) * (1 + loot + perkV(g, "bounty")));
  g.gold += gold;
  g.stats.goldEarned += gold;
  g.stats.kills++;
  g.events.push(e.elite ? { type: "kill", x: e.x, z: e.z, kind: e.kind, gold, elite: true } : { type: "kill", x: e.x, z: e.z, kind: e.kind, gold });
  if (e.elite && ENEMIES[e.kind].role === "flyer") {
    g.events.push({ type: "split", x: e.x, z: e.z });
    for (let i = 0; i < ELITE.split; i++) spawn(g, e.kind, e.lane, false, Math.max(0, e.dist - 0.35 * i), 0.7);
  }
}

/** Đường còn lại tới Pha Lê (so được giữa các ngả dài ngắn khác nhau) */
const toGo = (g: Game, e: Enemy) => g.lanes[e.lane].length - e.dist;

/** Quái trong tầm, ưu tiên con gần Pha Lê nhất hoặc con nhiều máu nhất; bỏ qua các con trong `skip` */
function pickTarget(g: Game, x: number, z: number, range: number, air: boolean, focus: Focus = "first", skip: Enemy[] = []): Enemy | null {
  let best: Enemy | null = null;
  for (const e of g.enemies) {
    if (e.hp <= 0 || skip.includes(e)) continue;
    if (!air && ENEMIES[e.kind].flying) continue;
    if (Math.hypot(e.x - x, e.z - z) > range) continue;
    if (!best || (focus === "strong" && e.hp !== best.hp ? e.hp > best.hp : toGo(g, e) < toGo(g, best))) best = e;
  }
  return best;
}

const SHOT_SPEED = { ball: 10, arrow: 17, flask: 7.5 };

function fire(g: Game, t: Tower) {
  const def = TOWERS[t.kind];
  const lv = statsOf(g, t);
  const p = padPos(g, t);
  const target = pickTarget(g, p.x, p.z, lv.range, def.air, t.focus);
  if (!target) return;
  t.shots++;
  t.aim = Math.atan2(target.x - p.x, target.z - p.z);
  t.cooldown = 1 / lv.rate;
  g.events.push({ type: "fire", tower: t.id, kind: t.kind });
  const shoot = (kind: Shot["kind"], tx: number, tz: number, splash: number, to = target) =>
    g.shots.push({ id: g.nextId++, kind, tower: t.id, sx: p.x, sz: p.z, x: p.x, z: p.z, targetId: kind === "flask" ? 0 : to.id, tx, tz, damage: lv.damage, splash, pierce: lv.pierce, done: false });
  if (t.kind === "cannon") {
    shoot("ball", target.x, target.z, lv.splash ?? 1);
  } else if (t.kind === "archer") {
    const aimed = [target];
    while (aimed.length < (lv.multi ?? 1)) {
      const next = pickTarget(g, p.x, p.z, lv.range, def.air, t.focus, aimed);
      if (!next) break;
      aimed.push(next);
    }
    for (const e of aimed) shoot("arrow", e.x, e.z, 0, e);
  } else if (t.kind === "alchemy") {
    // bình không đuổi theo quái: ném đón đầu chỗ nó sắp tới
    const fly = Math.hypot(target.x - p.x, target.z - p.z) / SHOT_SPEED.flask;
    const ahead = target.held || target.frozenUntil > g.t || target.castUntil > g.t ? 0 : ENEMIES[target.kind].speed * (1 - slowOf(g, target)) * fly;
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
    for (const e of hit) damage(g, e, lv.damage, lv.pierce);
    if (lv.stun && target.hp > 0) {
      target.frozenUntil = Math.max(target.frozenUntil, g.t + lv.stun / (isBoss(target.kind) ? 3 : 1));
      g.events.push({ type: "stun", x: target.x, z: target.z, id: target.id, until: target.frozenUntil });
    }
  } else {
    g.events.push({ type: "frost", from: t.id, x: target.x, z: target.z });
    // hơi lạnh lan ra quanh mục tiêu: một phát chậm cả tốp, nếu không thì xây Băng luôn thiệt hơn xây tháp sát thương
    const slow = lv.slow ?? 0;
    const c = lv.aura ? { x: p.x, z: p.z, r: lv.range } : { x: target.x, z: target.z, r: lv.splash ?? 0 };
    const ice = lv.freezeEvery && t.shots % lv.freezeEvery === 0 ? (lv.freezeTime ?? 1) : 0;
    if (lv.aura || ice) g.events.push({ type: "chill", x: c.x, z: c.z, r: c.r });
    // duyệt bản chụp: Tách Bầy chết giữa chừng thì đẻ thêm con mới vào g.enemies
    for (const e of [...g.enemies]) {
      if (e.hp <= 0 || Math.hypot(e.x - c.x, e.z - c.z) > c.r) continue;
      if (ice) e.frozenUntil = Math.max(e.frozenUntil, g.t + ice / (isBoss(e.kind) ? 3 : 1));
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
      if (target) damage(g, target, s.damage, s.pierce);
      continue;
    }
    const ball = s.kind === "ball";
    if (ball) g.events.push({ type: "boom", x: s.x, z: s.z, r: s.splash });
    const t = g.towers.find((x) => x.id === s.tower);
    const lv = t ? statsOf(g, t) : TOWERS.alchemy.levels[0];
    if (!ball || (t?.kind === "cannon" && lv.poison)) {
      const until = g.t + (lv.poisonTime ?? 3);
      const r = ball ? s.splash * 0.8 : s.splash;
      g.puddles.push({ id: g.nextId++, x: s.x, z: s.z, r, dps: lv.poison ?? 0, until, ...(ball && { fire: true }), ...(lv.weaken && { weaken: lv.weaken }), ...(lv.loot && { loot: lv.loot }) });
      g.events.push({ type: "splat", x: s.x, z: s.z, r, until, ...(ball && { fire: true }), ...(lv.loot && { gold: true }) });
    }
    for (const e of [...g.enemies]) {
      if (e.hp > 0 && !ENEMIES[e.kind].flying && Math.hypot(e.x - s.x, e.z - s.z) <= s.splash) damage(g, e, s.damage, ball ? s.pierce : 1);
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
      for (const p of g.puddles) {
        if (Math.hypot(e.x - p.x, e.z - p.z) > p.r) continue;
        if (p.dps > dps) dps = p.dps;
        if (p.weaken) Object.assign(e, { weakUntil: g.t + POISON_TICK * 1.5, weak: p.weaken });
      }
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
    const lv = statsOf(g, t);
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
      let more = lv.sweep ?? 0;
      for (const e of more ? g.enemies.filter((x) => x !== foe && x.hp > 0 && !ENEMIES[x.kind].flying && Math.hypot(x.x - s.x, x.z - s.z) <= SOLDIERS.contact + 0.35) : []) {
        if (more-- <= 0) break;
        damage(g, e, lv.damage, SOLDIERS.pierce);
      }
      damage(g, foe, lv.damage, SOLDIERS.pierce);
    }
    const max = soldierMaxHp(g, t);
    if (!foe || lv.mend) s.hp = Math.min(max, s.hp + max * (foe ? (lv.mend ?? 0) : SOLDIERS.regen) * dt);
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
    hurtSoldier(g, s, def.hit * (e.elite ? 1.6 : 1), boss);
  }
}

function hurtSoldier(g: Game, s: Soldier, hit: number, boss: boolean) {
  s.hp -= hit;
  g.events.push({ type: "slash", x: s.x, z: s.z, by: "enemy", boss });
  if (s.hp > 0) return;
  const t = g.towers.find((x) => x.id === s.tower);
  s.respawnAt = g.t + (t ? (statsOf(g, t).respawn ?? 10) : 10);
  s.target = 0;
  s.fighting = false;
  g.events.push({ type: "soldierDown", id: s.id, level: t?.level ?? 0, x: s.x, z: s.z, angle: s.angle });
}

/** Chiêu của trùm; trả về true khi trùm đứng lại gồng (không đi bước này) */
function bossAct(g: Game, e: Enemy): boolean {
  const sk = bossSkill(e.kind);
  if (!sk) return false;
  if (e.castUntil) {
    if (e.castUntil > g.t) return true;
    e.castUntil = 0;
    if (sk.cast === "charge") {
      e.chargeUntil = g.t + sk.dur;
      g.events.push({ type: "bossCharge", id: e.id, x: e.x, z: e.z, until: e.chargeUntil });
    } else if (sk.cast === "heal") {
      const healed: { x: number; z: number }[] = [];
      for (const o of g.enemies) {
        if (o.hp <= 0 || Math.hypot(o.x - e.x, o.z - e.z) > sk.radius || o.hp >= o.maxHp) continue;
        o.hp = Math.min(o.maxHp, o.hp + o.maxHp * (o === e ? sk.self : sk.heal));
        healed.push({ x: o.x, z: o.z });
      }
      g.events.push({ type: "bossHeal", id: e.id, x: e.x, z: e.z, r: sk.radius, healed });
    } else {
      // tháp đáng giá nhất trong tầm, chưa bị khống chế
      const t = hurlTarget(g, e, sk.radius);
      if (t) {
        const p = padPos(g, t);
        g.hurls.push({ tower: t.id, at: g.t + sk.fly });
        g.events.push({ type: "hurl", id: e.id, x: e.x, z: e.z, tower: t.id, tx: p.x, tz: p.z, at: g.t + sk.fly });
      }
    }
    return false;
  }
  const ready = sk.cast === "charge" ? e.castNext < sk.at.length && e.hp <= e.maxHp * sk.at[e.castNext] : g.t >= e.castNext;
  if (!ready) return false;
  if (sk.cast === "hurl" && !hurlTarget(g, e, sk.radius)) return false;
  e.castNext = sk.cast === "charge" ? e.castNext + 1 : g.t + sk.windup + sk.every;
  e.castUntil = g.t + sk.windup;
  g.events.push({ type: "bossCast", id: e.id, cast: sk.cast, x: e.x, z: e.z, until: e.castUntil });
  return true;
}
function hurlTarget(g: Game, e: Enemy, r: number): Tower | undefined {
  let best: Tower | undefined;
  for (const t of g.towers) {
    const p = padPos(g, t);
    if (t.kind === "barracks" || isStunned(g, t) || Math.hypot(p.x - e.x, p.z - e.z) > r) continue;
    if (!best || t.invested > best.invested) best = t;
  }
  return best;
}

/** Cú húc: hất văng lính đứng trên đường */
function trample(g: Game, e: Enemy) {
  for (const s of g.soldiers)
    if (!s.respawnAt && Math.hypot(s.x - e.x, s.z - e.z) < 0.9 && g.t - s.hitAt > 0.4) {
      s.hitAt = g.t;
      hurtSoldier(g, s, BOSS_SKILLS.boar.trample, true);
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
    spawn(g, q.kind, q.lane, q.elite);
  }

  stepSoldiers(g, dt);
  const chiefs = g.enemies.filter((e) => e.elite && e.hp > 0 && ENEMIES[e.kind].role === "runner");
  for (const e of g.enemies) {
    if (e.hp <= 0) continue;
    if (e.frozenUntil > g.t) continue;
    const def = ENEMIES[e.kind];
    if (def.regen && g.t - e.hurtAt > 2) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * def.regen * dt);
    if (bossAct(g, e)) continue;
    const charging = e.chargeUntil > g.t;
    if (charging) trample(g, e);
    else strike(g, e, dt);
    if (e.held && !charging) continue;
    const road = g.lanes[e.lane];
    const led = chiefs.length > 0 && def.role === "runner" && chiefs.some((c) => c !== e && Math.hypot(c.x - e.x, c.z - e.z) <= ELITE.hasteRadius);
    e.dist += def.speed * (charging ? BOSS_SKILLS.boar.speed : (1 - slowOf(g, e)) * (led ? 1 + ELITE.haste : 1)) * dt;
    const p = pointAt(road, e.dist);
    e.x = p.x;
    e.z = p.z;
    e.angle = p.angle;
    if (e.dist >= road.length) {
      e.hp = 0;
      const lives = def.leak + (e.elite ? 1 : 0);
      g.lives = Math.max(0, g.lives - lives);
      g.stats.leaked++;
      g.events.push({ type: "leak", kind: e.kind, lives });
    }
  }

  for (const h of g.hurls.filter((x) => x.at <= g.t)) {
    const t = g.towers.find((x) => x.id === h.tower);
    if (!t) continue;
    t.stunUntil = g.t + BOSS_SKILLS.lavaGolem.stun;
    g.events.push({ type: "towerStun", tower: t.id, ...padPos(g, t), until: t.stunUntil });
  }
  if (g.hurls.length) g.hurls = g.hurls.filter((x) => x.at > g.t);
  for (const t of g.towers) {
    if (t.kind === "barracks" || isStunned(g, t)) continue;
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
      for (const e of [...g.enemies]) if (e.hp > 0 && Math.hypot(e.x - s.x, e.z - s.z) <= m.radius) damage(g, e, m.damage, m.pierce);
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
    g.hurls = [];
    g.poisonAt = 0;
    for (const t of g.towers) t.stunUntil = 0;
    const bonus = waveBonus(g) + Math.min(45, Math.round(g.gold * perkV(g, "interest")));
    g.gold += bonus;
    g.stats.goldEarned += bonus;
    g.events.push({ type: "waveClear", wave: g.wave, bonus });
    if (!hasNextWave(g)) {
      g.phase = "won";
      g.events.push({ type: "won" });
    } else {
      g.phase = "build";
      if (perkAfter(g.wave)) g.offer = drawPerks(g);
    }
  }
}

/** Lấy và xoá các sự kiện (phần vẽ / âm thanh dùng) */
export function drainEvents(g: Game): GameEvent[] {
  const ev = g.events;
  g.events = [];
  return ev;
}
