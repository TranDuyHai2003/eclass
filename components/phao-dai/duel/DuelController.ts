/**
 * Bộ điều khiển cảnh đối kháng: chạy lại đúng hiệp máy chủ đã tính (lib/phao-dai/duel/fight.ts) theo nhịp vẽ, rồi đổi sự kiện của hiệp
 * sang thứ tiếng mà tháp, đạn và hiệu ứng của chế độ thủ thành đã hiểu. Nhờ vậy hai chế độ dùng chung toàn bộ phần vẽ.
 */
import { DT } from "@/lib/phao-dai/config";
import { CORES, DUEL_MAP, PADS, ROAD_LENGTH, roadAt } from "@/lib/phao-dai/duel/field";
import { canCall, createFight, stepFight, type DuelEvent, type Fight } from "@/lib/phao-dai/duel/fight";
import { prepare } from "@/lib/phao-dai/duel/match";
import { RULES } from "@/lib/phao-dai/duel/rules";
import { Narrator } from "@/lib/phao-dai/duel/story";
import type { Command, Home, MatchState, Orders, Side } from "@/lib/phao-dai/duel/types";
import { createGame, type GameEvent, type Shot } from "@/lib/phao-dai/sim";
import { Controller } from "../controller";
import type { StageTick } from "./stage-types";

const MAX_STEPS = 24;
/**
 * Nhịp diễn so với đồng hồ của luật (kết quả không đổi): hành quân thì nhanh cho khỏi chờ, giáp mặt thì gần bằng thật để kịp xem và bấm lệnh,
 * địch giơ cờ thì chậm lại cho kịp đỡ, Golem ngã hay Pha Lê vỡ thì chậm hẳn một nhịp.
 */
const TEMPO = { march: 2.5, fight: 1.2, siege: 1.6, warn: 0.75, slow: 0.4 };
/** Hết hiệp còn nán lại bấy nhiêu giây cho quân ngã xong, đá vỡ xong */
const AFTER = { plain: 1.1, broken: 2.8 };
/** Một câu tường thuật đứng bấy lâu; chuyện lớn hơn thì chen ngang được */
const LINE_SEC = 2.6;
const FLY = { ball: 12, arrow: 15, flask: 9 };

/** Viên đạn chỉ để nhìn: sát thương đã tính ngay lúc bắn */
type Flying = Shot & { hit: GameEvent | null };

export class DuelController extends Controller {
  fight: Fight | null = null;
  /** Lần cuối Pha Lê mỗi nhà bị đập (theo clock) */
  readonly coreHit: [number, number] = [-9, -9];
  private coreMax: [number, number] = [1, 1];
  private readonly boomAt: [number, number] = [-9, -9];
  /** Máy quay bám theo chỗ hai quân gặp nhau (tắt khi máy đặt "giảm chuyển động") */
  follow = false;
  private readonly eye = { x: 0, z: 0, k: 1 };
  private overAt = 0;
  private told = true;
  /** Sự kiện của hiệp từ khung hình trước (âm thanh) */
  duelEvents: DuelEvent[] = [];
  private cmds: Command[] = [];
  private narrator: Narrator | null = null;
  private line: (NonNullable<StageTick["line"]> & { weight: number; at: number }) | null = null;
  private tempo = TEMPO.march;
  private slowUntil = -9;
  /** Vừa khắc chế ở đâu (phần vẽ cho chữ nổi lên) */
  readonly hits: { x: number; z: number; side: Side; at: number }[] = [];
  private hitNext: [number, number] = [0, 0];

  constructor() {
    super("easy");
    this.game = createGame("easy", DUEL_MAP);
  }

  get running() {
    return !!this.fight && !this.userPaused;
  }

  /** Dựng tháp của hai nhà lên bản đồ; tháp cũ giữ nguyên nên không nháy */
  setHomes(homes: (Home | null)[]) {
    const g = this.game;
    const want = homes.flatMap((h, side) => (h?.towers ?? []).map((t) => ({ pad: side * 4 + t.slot, kind: t.kind, level: t.level })));
    const old = new Map(g.towers.map((t) => [t.pad, t]));
    g.towers = want.map((w) => {
      const had = old.get(w.pad);
      const p = PADS[w.pad];
      return { id: w.pad + 1, ...w, branch: null, focus: "first" as const, stunUntil: 0, shots: 0, cooldown: 0, invested: 0, aim: had?.aim ?? Math.atan2(-p.x, -p.z) };
    });
    for (const t of g.towers) {
      const had = old.get(t.pad);
      const p = PADS[t.pad];
      if (old.size && (!had || had.kind !== t.kind)) this.puff(p.x, p.z);
      else if (had && had.level < t.level) this.shine(p.x, p.z);
    }
  }

  begin(match: MatchState, mine: Orders) {
    this.cmds = [...(mine.cmds ?? [])];
    const { ready: state, orders } = prepare(match, { ...mine, cmds: this.cmds });
    this.fight = createFight(state, orders);
    this.narrator = new Narrator(this.fight);
    this.line = null;
    this.tempo = TEMPO.march;
    this.slowUntil = -9;
    this.hits.length = 0;
    this.hitNext = [0, 0];
    // hiệp mở màn: nhìn sang nhà đối thủ rồi lia về toàn sân
    if (match.round === 1 && this.follow) Object.assign(this.eye, { x: CORES[1].x, z: CORES[1].z, k: 1.75 });
    this.coreMax = [state.sides[0].coreMax, state.sides[1].coreMax];
    this.game.shots = [];
    this.game.meteors = [];
    this.game.puddles = [];
    this.overAt = 0;
    this.told = false;
    this.acc = 0;
    this.gestureMoved = false;
  }

  clear() {
    this.fight = null;
    this.told = true;
    this.game.shots = [];
    this.game.meteors = [];
    this.game.puddles = [];
  }

  /** Bấm một lệnh: có hiệu lực ở bước kế tiếp. false = lúc này chưa bấm được */
  command(kind: Command["kind"]) {
    const f = this.fight;
    if (!f || f.over || this.cmds.some((c) => c.at > f.n && c.kind === kind)) return false;
    if (kind === "meteor" || kind === "freeze") {
      if (f.spells[0] !== kind) return false;
    } else if (kind !== "auto" && kind !== "manual" && (!canCall(f, 0) || this.cmds.some((c) => c.at > f.n))) return false;
    this.cmds.push({ at: f.n + 1, kind });
    return true;
  }
  /** Các lệnh đã bấm trong hiệp, gửi máy chủ để đánh lại y hệt */
  get commands(): Command[] {
    return this.cmds;
  }

  /** Ảnh chụp cho giao diện */
  snapshot(): StageTick | null {
    const f = this.fight;
    if (!f) return null;
    const units: [number, number] = [0, 0];
    for (const u of f.units) units[u.side]++;
    const [me, foe] = f.callers;
    const on = (c: typeof me) => (c.until > f.t ? c.kind : null);
    return {
      t: f.t, core: [f.core[0], f.core[1]], units,
      call: { left: me.left, ready: canCall(f, 0), mine: on(me), mineLeft: Math.max(0, (me.until - f.t) / RULES.call.sec), foe: on(foe), foeWarn: foe.warn, spell: f.spells[0], met: me.metAt > 0, own: me.own, auto: me.auto },
      line: this.line && this.clock - this.line.at < LINE_SEC ? this.line : null,
    };
  }

  /** Nút xoay: người chơi đã tự chọn góc nhìn thì máy quay thôi bám theo trận */
  turnBy(steps: number) {
    this.gestureMoved = true;
    this.turnView?.(steps);
  }

  /** Máy quay ôm đám đang đánh, phóng tới `zoom` lần; lúc hành quân thì lùi ra thấy cả hai đạo. Người chơi đã tự kéo, xoay trong hiệp này thì thôi */
  chase(dt: number, zoom: number) {
    const f = this.fight;
    if (!this.follow || this.gestureMoved) return;
    const e = this.eye;
    if (!f && e.k < 1.002) return;
    let [x, z, k, pace] = [0, 0, 1, 2.6];
    if (f) {
      const broken = f.core[0] <= 0 ? CORES[0] : f.core[1] <= 0 ? CORES[1] : null;
      if (broken) [x, z, k, pace] = [broken.x, broken.z, zoom * 1.3, 3.2];
      else {
        let [x0, x1, z0, z1, n] = [99, -99, 99, -99, 0];
        for (const u of f.units) {
          if (!u.target && !u.siege) continue;
          const at = u.siege ? CORES[1 - u.side] : u;
          x0 = Math.min(x0, u.x, at.x);
          x1 = Math.max(x1, u.x, at.x);
          z0 = Math.min(z0, u.z, at.z);
          z1 = Math.max(z1, u.z, at.z);
          n++;
        }
        if (n) {
          [x, z, pace] = [(x0 + x1) / 2, (z0 + z1) / 2, 1.5];
          k = Math.max(1.08, Math.min(zoom, (zoom * 7) / Math.max(7, x1 - x0, (z1 - z0) * 1.3)));
        } else {
          // chưa ai đánh ai: nhìn khoảng giữa hai mũi quân; một bên hết quân thì theo mũi còn lại
          const lead = [0, 0];
          for (const u of f.units) lead[u.side] = Math.max(lead[u.side], u.prog);
          const p = roadAt(lead[0] && lead[1] ? (lead[0] + ROAD_LENGTH - lead[1]) / 2 : lead[1] ? ROAD_LENGTH - lead[1] : lead[0] || ROAD_LENGTH / 2);
          [x, z, k, pace] = [p.x, p.z, lead[0] && lead[1] ? 1.06 : 1 + (zoom - 1) * 0.6, 1.2];
        }
      }
    }
    const m = 1 - Math.exp(-dt * pace * (f ? Math.sqrt(this.speed) : 1));
    e.x += (x - e.x) * m;
    e.z += (z - e.z) * m;
    e.k += (k - e.k) * m;
    this.lookAt?.(e.x, e.z, e.k);
  }

  /** Nhịp diễn nên có lúc này (xem TEMPO) */
  private pace(f: Fight) {
    if (this.clock < this.slowUntil) return TEMPO.slow;
    const foe = f.callers[1];
    if (foe.warn && f.callers[0].left > 0 && !f.callers[0].auto) return TEMPO.warn;
    let siege = false;
    for (const u of f.units) {
      if (u.target) return TEMPO.fight;
      siege ||= u.siege;
    }
    return siege ? TEMPO.siege : TEMPO.march;
  }

  /** Máu còn lại 0…1 của Pha Lê đang diễn; null = không có hiệp nào */
  left(side: Side) {
    return this.fight ? this.fight.core[side] / this.coreMax[side] : null;
  }

  private readonly looks = [0, 1].map(() => ({ broken: false, flash: 0, left: 1 }));
  /** Dáng vẻ viên Pha Lê của một nhà ngay lúc này; `rest` = máu còn lại khi không giao tranh */
  look(side: Side, rest: number) {
    const at = this.looks[side];
    at.left = this.left(side) ?? rest;
    at.broken = at.left <= 0;
    at.flash = Math.max(0, 1 - (this.clock - this.coreHit[side]) / 0.5);
    return at;
  }

  /** Đúng một lần cho mỗi hiệp, khi đã diễn xong */
  finished() {
    const f = this.fight;
    if (!f || this.told || !f.over || this.clock - this.overAt < (Math.min(...f.core) <= 0 ? AFTER.broken : AFTER.plain)) return false;
    return (this.told = true);
  }

  tick(dtReal: number): GameEvent[] {
    const dt = Math.min(dtReal, 0.1);
    this.clock += dt;
    if (dtReal > 0) this.fps += (Math.min(120, 1 / dtReal) - this.fps) * 0.05;
    this.duelEvents = [];
    const f = this.fight;
    if (f && !this.userPaused) {
      // chậm lại thì ngay, nhanh lên thì từ từ
      const pace = this.pace(f);
      this.tempo = pace < this.tempo ? pace : this.tempo + (pace - this.tempo) * Math.min(1, dt * 3);
      if (!f.over) {
        this.acc += dt * this.speed * this.tempo;
        for (let n = 0; this.acc >= DT && n < MAX_STEPS && !f.over; n++) {
          stepFight(f);
          this.acc -= DT;
          this.duelEvents.push(...f.events);
          f.events.length = 0;
        }
        if (this.acc > DT) this.acc = 0;
        if (f.over) this.overAt = this.clock;
      }
      this.show(f, dt * this.speed * this.tempo);
      const line = this.narrator?.hear(f, this.duelEvents);
      if (line && (!this.line || line.weight > this.line.weight || this.clock - this.line.at > 1.1)) this.line = { ...line, at: this.clock };
    }
    if (this.fx.length > 400 || (this.fx.length && this.clock - this.fx[0].at > 1.6)) this.fx = this.fx.filter((e) => this.clock - e.at < 1.3);
    return [];
  }

  private show(f: Fight, dt: number) {
    const g = this.game;
    g.t = f.t;
    g.meteors = f.meteors.map((m) => ({ x: m.x, z: m.z, at: m.at }));
    for (const t of f.towers) {
      const own = g.towers.find((x) => x.pad === t.pad);
      const p = PADS[t.pad];
      if (own) own.aim = Math.atan2(t.aimX - p.x, t.aimZ - p.z);
    }
    for (const e of this.duelEvents) this.translate(f, e);
    for (const s of g.shots as Flying[]) {
      const d = Math.hypot(s.tx - s.x, s.tz - s.z);
      const go = FLY[s.kind] * dt;
      if (d <= go) {
        s.done = true;
        if (s.hit) this.pushFx(s.hit);
        if (s.hit?.type === "splat") g.puddles.push({ id: g.nextId++, x: s.tx, z: s.tz, r: s.hit.r * 0.8, dps: 0, until: g.t + 1.2 });
      } else {
        s.x += ((s.tx - s.x) / d) * go;
        s.z += ((s.tz - s.z) / d) * go;
      }
    }
    g.shots = g.shots.filter((s) => !s.done);
    if (g.puddles.length) g.puddles = g.puddles.filter((p) => p.until > g.t);
  }

  private slow(sec: number) {
    if (this.speed === 1) this.slowUntil = this.clock + sec;
  }

  /** Đòn khắc chế: chữ nổi lên, thưa thôi cho khỏi rối */
  private strong(side: Side, x: number, z: number) {
    if (this.clock < this.hitNext[side]) return;
    this.hitNext[side] = this.clock + 0.55;
    this.hits.push({ x, z, side, at: this.clock });
    if (this.hits.length > 8) this.hits.shift();
  }

  private shoot(kind: Shot["kind"], tower: number, x: number, z: number, tx: number, tz: number, hit: GameEvent | null, sy?: number) {
    const g = this.game;
    const s: Flying = { id: g.nextId++, kind, tower, sx: x, sz: z, sy, x, z, targetId: 0, tx, tz, damage: 0, splash: 0, done: false, hit };
    g.shots.push(s);
  }

  private translate(f: Fight, e: DuelEvent) {
    switch (e.type) {
      case "shoot":
        if (e.strong) this.strong(f.units.find((u) => u.id === e.from)?.side ?? 0, e.tx, e.tz);
        this.shoot("arrow", -1, e.x, e.z, e.tx, e.tz, { type: "slash", x: e.tx, z: e.tz, by: "soldier", boss: false }, 0.8);
        break;
      case "strike": {
        const by = f.units.find((u) => u.id === e.by);
        this.pushFx({ type: "slash", x: e.x, z: e.z, by: by?.side ? "enemy" : "soldier", boss: by?.kind === "golem" });
        if (e.strong) {
          this.pushFx({ type: "slash", x: e.x, z: e.z, by: "enemy", boss: false });
          this.strong(by?.side ?? 0, e.x, e.z);
        }
        break;
      }
      case "fall":
        if (e.kind === "golem") this.slow(0.35);
        if (e.kind === "guard" || e.kind === "archer") this.pushFx({ type: "soldierDown", id: e.id, level: 0, x: e.x, z: e.z, angle: 0 });
        else this.pushFx({ type: "kill", x: e.x, z: e.z, kind: e.kind, gold: 0 });
        break;
      case "siege": {
        const c = CORES[e.side];
        this.coreHit[e.side] = this.clock;
        // nhiều quân cùng đập: gộp lại thành nhịp nổ đều, khỏi trắng màn hình
        if (this.clock - this.boomAt[e.side] < 0.22) break;
        this.boomAt[e.side] = this.clock;
        this.pushFx({ type: "boom", x: c.x + (e.x - c.x) * 0.45, z: c.z + (e.z - c.z) * 0.45, r: 0.5 });
        break;
      }
      case "tower": {
        const id = e.pad + 1;
        this.pushFx({ type: "fire", tower: id, kind: e.kind });
        if (e.kind === "tesla") this.pushFx({ type: "zap", from: id, points: [{ x: e.x, z: e.z }, ...(e.chain ?? [{ x: e.tx, z: e.tz }])] });
        else if (e.kind === "frost") this.pushFx({ type: "frost", from: id, x: e.tx, z: e.tz });
        else if (e.kind === "cannon") this.shoot("ball", id, e.x, e.z, e.tx, e.tz, { type: "boom", x: e.tx, z: e.tz, r: e.splash });
        else if (e.kind === "archer") this.shoot("arrow", id, e.x, e.z, e.tx, e.tz, { type: "slash", x: e.tx, z: e.tz, by: "soldier", boss: false });
        else {
          this.shoot("flask", id, e.x, e.z, e.tx, e.tz, { type: "splat", x: e.tx, z: e.tz, r: e.splash, until: 0 });
        }
        break;
      }
      case "spell":
        if (e.kind === "freeze") this.pushFx({ type: "freeze", until: f.t, at: CORES[e.side] });
        break;
      case "meteor":
        this.pushFx({ type: "meteor", x: e.x, z: e.z, r: e.r });
        break;
      case "call": {
        // một cột sáng ở giữa đội là đủ thấy (vòng chân cả đội đã đổi màu); nhiều cột chồng nhau thì che mất trận
        const team = f.units.filter((u) => u.side === e.side);
        const mid = team[team.length >> 1];
        if (mid) this.shine(mid.x, mid.z);
        break;
      }
      case "end":
        if (Math.min(...f.core) <= 0) this.slow(0.9);
        for (const side of [0, 1] as Side[]) if (f.core[side] <= 0) this.pushFx({ type: "lost", at: CORES[side] });
        if (f.core[1] <= 0) this.pushFx({ type: "won" });
        break;
    }
  }
}
