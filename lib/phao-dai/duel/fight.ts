/**
 * Giao tranh một hiệp: hai đạo quân xuất từ hai lâu đài, gặp nhau thì đánh, lọt tới nơi thì đập Pha Lê; tháp nhà bắn phụ.
 * Bước cố định, không ngẫu nhiên, chỉ phép tính cho kết quả giống nhau ở mọi máy: máy chủ tính kết quả, máy người chơi diễn lại y hệt.
 */
import { createRng } from "@/lib/world/rng";
import { DT, TOWERS } from "../config";
import { padOf, PADS, ROAD_LENGTH, roadAt } from "./field";
import { armyPower, BEATS, CALLS, RULES, TROOPS, TROOP_KINDS } from "./rules";
import type { CallKind, Command, HomeTower, MatchState, Orders, Side, SpellKind, TroopKind } from "./types";

export interface Unit {
  id: number;
  side: Side;
  kind: TroopKind;
  hp: number;
  maxHp: number;
  damage: number;
  /** Đã đi được bao xa tính từ nhà mình (hai phe đo như nhau nên không bên nào lệch số) */
  prog: number;
  /** Cách nhà xanh bao xa dọc đường */
  dist: number;
  /** Lệch ngang khỏi tim đường */
  off: number;
  x: number;
  z: number;
  cooldown: number;
  /** Lần cuối ra đòn / trúng đòn (phần vẽ chạy động tác) */
  hitAt: number;
  hurtAt: number;
  moving: boolean;
  /** Đang đập Pha Lê */
  siege: boolean;
  /** Đích đang đánh (0 = không) */
  target: number;
  frozenUntil: number;
  slowUntil: number;
  slow: number;
}

export interface DuelTower extends HomeTower {
  side: Side;
  /** Số bệ trên bản đồ (field.ts PADS) */
  pad: number;
  cooldown: number;
  /** Đang nhắm tới đâu (phần vẽ tự tính góc quay) */
  aimX: number;
  aimZ: number;
}

export type DuelEvent =
  | { type: "shoot"; from: number; to: number; x: number; z: number; tx: number; tz: number; strong: boolean }
  | { type: "strike"; x: number; z: number; by: number; strong: boolean }
  | { type: "fall"; id: number; side: Side; kind: TroopKind; x: number; z: number }
  | { type: "siege"; side: Side; damage: number; x: number; z: number }
  | { type: "tower"; pad: number; kind: HomeTower["kind"]; x: number; z: number; tx: number; tz: number; splash: number; chain?: { x: number; z: number }[] }
  | { type: "spell"; side: Side; kind: SpellKind; x: number; z: number; at: number }
  | { type: "meteor"; x: number; z: number; r: number }
  /** Giơ cờ: sắp hô; rồi hô */
  | { type: "warn"; side: Side; kind: CallKind }
  | { type: "call"; side: Side; kind: CallKind }
  | { type: "end" };

/** Sát thương một phe đã gây: từng loại quân, tháp nhà, phép; `strong` = phần do khắc chế */
export type Dealt = Record<TroopKind | "tower" | "spell" | "strong", number>;

/** Hiệu Lệnh của một phe trong hiệp */
export interface Caller {
  /** Còn mấy lượt */
  left: number;
  /** Lệnh đang có tác dụng tới lúc */
  kind: CallKind | null;
  until: number;
  /** Đang giơ cờ, hô lúc */
  warn: CallKind | null;
  warnAt: number;
  /** Sớm nhất lúc nào được hô tiếp */
  next: number;
  /** Phó tướng hô thay */
  auto: boolean;
  /** Hiệp này đã tự bấm lệnh nào chưa; lần đầu giáp mặt lúc (0 = chưa) */
  own: boolean;
  metAt: number;
  cmds: Command[];
}

export interface Fight {
  t: number;
  /** Số bước đã chạy: mốc thời gian của lệnh giữa trận */
  n: number;
  round: number;
  units: Unit[];
  towers: DuelTower[];
  /** Máu hai Pha Lê */
  core: [number, number];
  kills: [number, number];
  spells: [SpellKind | null, SpellKind | null];
  meteors: { side: Side; x: number; z: number; at: number }[];
  callers: [Caller, Caller];
  dealt: [Dealt, Dealt];
  /** Lúc mỗi phe bắt đầu đập Pha Lê đối phương (0 = chưa) */
  siegeAt: [number, number];
  over: boolean;
  events: DuelEvent[];
}

/** Hàng ngang trên đường: quân đứng so le, đánh nhau không chồng lên nhau */
const OFFSETS = [0, 0.48, -0.48, 0.24, -0.24];
/** Đứng cách Pha Lê bấy nhiêu thì đập được */
const GATE = 0.5;

function place(u: Unit) {
  u.dist = u.side ? ROAD_LENGTH - u.prog : u.prog;
  const p = roadAt(u.dist);
  // vuông góc với đường
  u.x = p.x + p.dz * u.off;
  u.z = p.z - p.dx * u.off;
}

/** Đối thủ trả lời đúng mấy câu trong hiệp này: như thể họ cũng được hỏi `RULES.questions` câu */
export function foeCorrect(m: Pick<MatchState, "seed" | "round" | "foeSkill">) {
  const rng = createRng(m.seed * 31 + m.round * 977);
  let n = 0;
  for (let i = 0; i < RULES.questions; i++) if (rng.chance(m.foeSkill)) n++;
  return n;
}
/** Lượt Hiệu Lệnh mỗi phe trong hiệp: một lượt sẵn, mỗi câu đúng thêm một */
export const callsOf = (m: MatchState): [number, number] => [RULES.call.base + m.correct, RULES.call.base + foeCorrect(m)];

const noDamage = (): Dealt => ({ guard: 0, wolf: 0, archer: 0, bat: 0, golem: 0, tower: 0, spell: 0, strong: 0 });

export function createFight(m: MatchState, orders: [Orders, Orders]): Fight {
  const calls = callsOf(m);
  const caller = (s: Side): Caller => ({ left: calls[s], kind: null, until: 0, warn: null, warnAt: 0, next: 0, auto: orders[s].auto ?? true, own: false, metAt: 0, cmds: orders[s].cmds ?? [] });
  const f: Fight = {
    t: 0, n: 0, round: m.round, units: [], towers: [], core: [m.sides[0].core, m.sides[1].core], kills: [0, 0], spells: [orders[0].spell, orders[1].spell], meteors: [],
    callers: [caller(0), caller(1)], dealt: [noDamage(), noDamage()], siegeAt: [0, 0], over: false, events: [],
  };
  let id = 1;
  const queue: [Unit[], Unit[]] = [[], []];
  for (const side of [0, 1] as Side[]) {
    const power = armyPower(m.sides[side]);
    // quân trâu đi đầu, quân bắn xa đi sau
    const order: TroopKind[] = ["golem", "guard", "wolf", "bat", "archer"];
    let n = 0;
    for (const kind of order) {
      const d = TROOPS[kind];
      for (let s = 0; s < (orders[side].squads[kind] ?? 0); s++)
        for (let k = 0; k < d.count && n < RULES.maxUnits; k++, n++) {
          // con chậm đứng trước, con nhanh đứng sau: tới chỗ chạm trán cùng lúc, đúng thứ tự hàng
          const start = RULES.march.at - d.speed * RULES.march.sec - Math.floor(n / 3) * 0.75;
          const u: Unit = {
            id: 0, side, kind, hp: d.hp * power, maxHp: d.hp * power, damage: d.damage * power,
            prog: start, dist: 0, off: OFFSETS[n % OFFSETS.length] * (side ? -1 : 1), x: 0, z: 0,
            cooldown: (n % 3) * 0.12, hitAt: -9, hurtAt: -9, moving: true, siege: false, target: 0, frozenUntil: 0, slowUntil: 0, slow: 0,
          };
          place(u);
          queue[side].push(u);
        }
    }
    for (const t of m.sides[side].home.towers) {
      const pad = padOf(side, t.slot);
      const p = roadAt(side ? ROAD_LENGTH - 5 : 5);
      f.towers.push({ ...t, side, pad, cooldown: 0.4 + t.slot * 0.2, aimX: p.x, aimZ: p.z });
    }
  }
  // xen kẽ hai phe: không phe nào luôn được tính trước
  for (let i = 0; i < Math.max(queue[0].length, queue[1].length); i++)
    for (const side of (i % 2 ? [1, 0] : [0, 1]) as Side[]) {
      const u = queue[side][i];
      if (u) f.units.push(Object.assign(u, { id: id++ }));
    }
  return f;
}

const far2 = (ax: number, az: number, bx: number, bz: number) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

interface Hit {
  to: Unit;
  damage: number;
  by: TroopKind | "tower" | "spell";
  strong?: boolean;
}

/** Tầm bắn của tháp nhà */
export const towerRange = (t: Pick<HomeTower, "kind" | "level">) => TOWERS[t.kind].levels[0].range + 0.2 * t.level;

/** Tháp nhà chọn kẻ địch gần nhà nhất trong tầm */
function towerFire(f: Fight, t: DuelTower, hits: Hit[]) {
  const def = TOWERS[t.kind];
  // lên cấp mạnh thêm vừa phải: nhà cấp cao có lợi thế nhưng vẫn công được
  const lv = def.levels[0];
  const p = PADS[t.pad];
  const range = towerRange(t);
  const r2 = range * range;
  let best: Unit | null = null;
  for (const u of f.units) {
    if (u.side === t.side || u.hp <= 0 || (TROOPS[u.kind].flying && !def.air) || far2(u.x, u.z, p.x, p.z) > r2) continue;
    if (!best || u.prog > best.prog) best = u;
  }
  if (!best) return;
  t.cooldown = 1 / lv.rate;
  t.aimX = best.x;
  t.aimZ = best.z;
  const ev: DuelEvent = { type: "tower", pad: t.pad, kind: t.kind, x: p.x, z: p.z, tx: best.x, tz: best.z, splash: lv.splash ?? 0 };
  f.events.push(ev);
  const power = RULES.tower * RULES.towerKind[t.kind] * (1 + RULES.towerLevel * t.level);
  const dmg = lv.damage * power;
  if (t.kind === "tesla") {
    const hit = [best];
    while (hit.length < (lv.chain ?? 1)) {
      const last = hit[hit.length - 1];
      const next = f.units.find((u) => u.side !== t.side && u.hp > 0 && !hit.includes(u) && far2(u.x, u.z, last.x, last.z) < 3.24);
      if (!next) break;
      hit.push(next);
    }
    ev.chain = hit.map((u) => ({ x: u.x, z: u.z }));
    for (const to of hit) hits.push({ to, damage: dmg, by: "tower" });
  } else if (lv.splash) {
    const poison = (lv.poison ?? 0) * (lv.poisonTime ?? 0) * 0.35 * power;
    for (const u of f.units) {
      if (u.side === t.side || u.hp <= 0 || (!def.air && TROOPS[u.kind].flying) || far2(u.x, u.z, best.x, best.z) > lv.splash * lv.splash) continue;
      hits.push({ to: u, damage: dmg + poison, by: "tower" });
      if (!lv.slow) continue;
      u.slow = lv.slow * RULES.towerSlow;
      u.slowUntil = f.t + (lv.slowTime ?? 1);
    }
  } else hits.push({ to: best, damage: dmg, by: "tower" });
}

/** Phép: người chơi bấm lúc nào phát lúc đó. Phó tướng thì thả thiên thạch khi địch đã ra đông, đóng băng khi địch áp sát nhà mình */
function castSpells(f: Fight, asked: [boolean, boolean]) {
  for (const side of [0, 1] as Side[]) {
    const s = f.spells[side];
    if (!s) continue;
    const foes = f.units.filter((u) => u.side !== side && u.hp > 0);
    if (!foes.length) continue;
    const near = foes.some((u) => ROAD_LENGTH - u.prog < RULES.freeze.near);
    if (!asked[side]) {
      // tự bấm mà quên thì vẫn phát khi địch đã tới cửa: phép mua rồi không bao giờ phí
      if (!led(f, side) ? !near : s === "freeze" ? !near && f.t < RULES.freeze.after : f.t < RULES.meteor.after) continue;
    }
    if (s === "freeze") {
      for (const u of foes) u.frozenUntil = f.t + RULES.freeze.sec;
      const c = foes[0];
      f.events.push({ type: "spell", side, kind: s, x: c.x, z: c.z, at: f.t });
    } else {
      let best = foes[0];
      let most = -1;
      for (const u of foes) {
        let n = 0;
        for (const o of foes) if (far2(u.x, u.z, o.x, o.z) < RULES.meteor.radius * RULES.meteor.radius) n += o.hp;
        if (n > most) {
          most = n;
          best = u;
        }
      }
      f.events.push({ type: "spell", side, kind: s, x: best.x, z: best.z, at: f.t });
      // nhà đã hết quân: địch đang chạy nhanh tới, rơi đón đầu
      const lead = best.moving && foes.length === f.units.length ? TROOPS[best.kind].speed * RULES.rush * 0.8 * (best.side ? -1 : 1) : 0;
      for (let i = 0; i < RULES.meteor.count; i++) {
        const p = roadAt(best.dist + lead + (i - 1) * RULES.meteor.step);
        f.meteors.push({ side, x: p.x, z: p.z, at: f.t + 0.5 + i * RULES.meteor.gap });
      }
    }
    f.spells[side] = null;
  }
}

const calling = (f: Fight, side: Side, kind: CallKind) => f.callers[side].kind === kind && f.callers[side].until > f.t;
/** Lúc này phe đó hô được không (nút bấm và luật dùng chung) */
export const canCall = (f: Fight, side: Side) => !f.over && f.callers[side].left > 0 && f.t >= f.callers[side].next && !f.callers[side].warn;

/** Phó tướng đang cầm quân: được giao, hoặc người chơi bỏ quên chưa bấm gì */
const led = (f: Fight, side: Side) => {
  const c = f.callers[side];
  return c.auto || (!c.own && c.metAt > 0 && f.t - c.metAt >= RULES.call.idle);
};

/** Phó tướng chọn lệnh: địch đang Xung Phong thì đỡ, quân mình đang đập Pha Lê hoặc quá nửa đã giáp mặt thì xông lên */
function lieutenant(f: Fight, side: Side): CallKind | null {
  if (!led(f, side) || !canCall(f, side)) return null;
  let all = 0;
  let busy = 0;
  let siege = 0;
  for (const u of f.units) {
    if (u.side !== side) continue;
    all++;
    if (u.target) busy++;
    if (u.siege) siege++;
  }
  if (busy && calling(f, (1 - side) as Side, "charge")) return "guard";
  return siege || (busy && busy * 2 >= all) ? "charge" : null;
}

/** Hiệu Lệnh ở bước này; trả về phe nào vừa bấm phép */
function takeCommands(f: Fight): [boolean, boolean] {
  const spell: [boolean, boolean] = [false, false];
  // cả hai phe quyết theo cùng một cảnh rồi mới cùng hô
  const want = ([0, 1] as Side[]).map((side) => lieutenant(f, side));
  for (const side of [0, 1] as Side[]) {
    const c = f.callers[side];
    const call = (kind: CallKind) => {
      c.left--;
      c.kind = kind;
      c.until = f.t + RULES.call.sec;
      c.next = f.t + RULES.call.gap;
      c.warn = null;
      f.events.push({ type: "call", side, kind });
    };
    for (const o of c.cmds) {
      if (o.at !== f.n) continue;
      if (o.kind !== "auto") c.own = true;
      if (o.kind === "meteor" || o.kind === "freeze") spell[side] ||= f.spells[side] === o.kind;
      else if (o.kind === "auto" || o.kind === "manual") c.auto = o.kind === "auto";
      else if (canCall(f, side)) call(o.kind);
    }
    if (c.warn && f.t >= c.warnAt) call(c.warn);
    else if (want[side] && led(f, side) && canCall(f, side)) {
      c.warn = want[side];
      c.warnAt = f.t + RULES.call.lead;
      f.events.push({ type: "warn", side, kind: c.warn });
    }
  }
  return spell;
}

/** Chạy một bước. Đòn của mọi người tính cùng lúc rồi mới trừ máu: hai phe không ai được đánh trước */
export function stepFight(f: Fight, dt = DT) {
  if (f.over) return;
  f.t += dt;
  f.n++;
  const hits: Hit[] = [];
  castSpells(f, takeCommands(f));
  const force = ([0, 1] as Side[]).map((s) => (calling(f, s, "charge") ? CALLS.charge.mul : 1));

  for (const u of f.units) {
    if (u.hp <= 0) continue;
    if (u.cooldown > 0) u.cooldown -= dt;
    u.moving = false;
    if (u.frozenUntil > f.t) continue;
    const d = TROOPS[u.kind];
    let best: Unit | null = null;
    let bd = d.range;
    for (const o of f.units) {
      if (o.side === u.side || o.hp <= 0 || (TROOPS[o.kind].flying && !d.air)) continue;
      const gap = Math.abs(ROAD_LENGTH - (o.prog + u.prog));
      // đối thủ mình khắc chế được ưu tiên khi đều trong tầm
      const near = BEATS[u.kind] === o.kind ? gap - 0.35 : gap;
      if (gap <= d.range && near < bd) {
        bd = near;
        best = o;
      } else if (gap <= d.range && !best) best = o;
    }
    u.target = best?.id ?? 0;
    u.siege = false;
    if (best) {
      f.callers[u.side].metAt ||= f.t;
      if (u.cooldown <= 0) {
        u.cooldown += 1 / d.rate;
        u.hitAt = f.t;
        const strong = BEATS[u.kind] === best.kind;
        const damage = u.damage * force[u.side];
        hits.push({ to: best, damage: damage * (strong ? RULES.counter : 1), by: u.kind, strong });
        // đòn quét: trúng thêm những kẻ đứng sát đích
        let more = d.sweep;
        for (const o of f.units) {
          if (more <= 0) break;
          if (o === best || o.side === u.side || o.hp <= 0 || (TROOPS[o.kind].flying && !d.air) || Math.abs(o.prog - best.prog) > 0.9) continue;
          const hard = BEATS[u.kind] === o.kind;
          hits.push({ to: o, damage: damage * (hard ? RULES.counter : 1), by: u.kind, strong: hard });
          more--;
        }
        f.events.push(d.range > 2 ? { type: "shoot", from: u.id, to: best.id, x: u.x, z: u.z, tx: best.x, tz: best.z, strong } : { type: "strike", x: best.x, z: best.z, by: u.id, strong });
      }
      continue;
    }
    const left = ROAD_LENGTH - u.prog;
    if (left <= GATE + (d.range > 2 ? 2 : 0)) {
      u.siege = true;
      f.siegeAt[u.side] ||= f.t;
      if (u.cooldown <= 0) {
        u.cooldown += 1 / d.rate;
        u.hitAt = f.t;
        const dmg = u.damage * force[u.side] * d.siege * RULES.siege * (f.round >= RULES.sudden ? 2 : 1);
        const foe = (1 - u.side) as Side;
        f.core[foe] = Math.max(0, f.core[foe] - dmg);
        f.events.push({ type: "siege", side: foe, damage: dmg, x: u.x, z: u.z });
      }
      continue;
    }
    // đồng đội cùng hàng đang đứng ngay trước mặt thì chờ sau lưng
    const blocked = !d.flying && f.units.some((o) => o !== u && o.side === u.side && o.hp > 0 && !TROOPS[o.kind].flying && o.off === u.off && o.prog > u.prog && o.prog - u.prog < 0.6 && (o.target || o.siege || o.frozenUntil > f.t));
    if (blocked) continue;
    u.moving = true;
  }
  // mọi người quyết xong rồi mới cùng bước: phe nào xếp trước trong danh sách cũng không được lợi
  const alone = ([0, 1] as Side[]).map((s) => (f.units.some((u) => u.side !== s && u.hp > 0) ? 1 : RULES.rush));
  for (const u of f.units) {
    if (!u.moving) continue;
    u.prog += TROOPS[u.kind].speed * alone[u.side] * (u.slowUntil > f.t ? 1 - u.slow : 1) * dt;
    place(u);
  }

  for (const t of f.towers) {
    t.cooldown -= dt;
    if (t.cooldown <= 0) {
      t.cooldown = 0;
      towerFire(f, t, hits);
    }
  }
  for (const m of f.meteors) {
    if (m.at > f.t) continue;
    f.events.push({ type: "meteor", x: m.x, z: m.z, r: RULES.meteor.radius });
    for (const u of f.units) if (u.side !== m.side && u.hp > 0 && far2(u.x, u.z, m.x, m.z) <= RULES.meteor.radius * RULES.meteor.radius) hits.push({ to: u, damage: RULES.meteor.damage, by: "spell" });
  }
  if (f.meteors.length) f.meteors = f.meteors.filter((m) => m.at > f.t);

  const shield = ([0, 1] as Side[]).map((s) => (!calling(f, s, "guard") ? 1 : calling(f, (1 - s) as Side, "charge") ? RULES.call.parry : CALLS.guard.mul));
  for (const h of hits) {
    if (h.to.hp <= 0) continue;
    const damage = h.damage * shield[h.to.side];
    const d = f.dealt[1 - h.to.side];
    const real = Math.min(h.to.hp, damage);
    d[h.by] += real;
    if (h.strong) d.strong += real;
    h.to.hp -= damage;
    h.to.hurtAt = f.t;
    if (h.to.hp > 0) continue;
    h.to.hp = 0;
    f.kills[1 - h.to.side]++;
    f.events.push({ type: "fall", id: h.to.id, side: h.to.side, kind: h.to.kind, x: h.to.x, z: h.to.z });
  }
  if (f.units.some((u) => u.hp <= 0)) f.units = f.units.filter((u) => u.hp > 0);
  if (f.core[0] <= 0 || f.core[1] <= 0 || f.t >= RULES.fightTime || (!f.units.length && !f.meteors.length) || ([0, 1] as Side[]).some((s) => sacked(f, s))) {
    f.over = true;
    f.events.push({ type: "end" });
  }
}

/** Đối phương hết quân mà mình đã đập Pha Lê đủ lâu: thu quân, khỏi bắt ai ngồi xem đập đá */
const sacked = (f: Fight, side: Side) => f.siegeAt[side] > 0 && f.t - f.siegeAt[side] >= RULES.siegeTime && f.units.every((u) => u.side === side);

/** Chạy liền tới hết hiệp (máy chủ, test) */
export function runFight(f: Fight) {
  while (!f.over) {
    stepFight(f);
    f.events.length = 0;
  }
  return f;
}

/** Số quân của một lệnh */
export const unitCount = (squads: Orders["squads"]) => TROOP_KINDS.reduce((n, k) => n + (squads[k] ?? 0) * TROOPS[k].count, 0);
