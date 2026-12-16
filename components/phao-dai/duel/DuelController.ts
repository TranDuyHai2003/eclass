/**
 * Bộ điều khiển cảnh đối kháng: chạy lại đúng hiệp máy chủ đã tính (lib/phao-dai/duel/fight.ts) theo nhịp vẽ, rồi đổi sự kiện của hiệp
 * sang thứ tiếng mà tháp, đạn và hiệu ứng của chế độ thủ thành đã hiểu. Nhờ vậy hai chế độ dùng chung toàn bộ phần vẽ.
 */
import { DT } from "@/lib/phao-dai/config";
import { CORES, DUEL_MAP, PADS, ROAD_LENGTH, roadAt } from "@/lib/phao-dai/duel/field";
import { createFight, stepFight, type DuelEvent, type Fight } from "@/lib/phao-dai/duel/fight";
import { prepare } from "@/lib/phao-dai/duel/match";
import type { Home, MatchState, Orders, Side } from "@/lib/phao-dai/duel/types";
import { createGame, type GameEvent, type Shot } from "@/lib/phao-dai/sim";
import { Controller } from "../controller";

const MAX_STEPS = 24;
/** Đường dài: diễn nhanh hơn đồng hồ của luật chừng này để một hiệp vẫn dưới 40 giây; kết quả không đổi */
const TEMPO = 1.4;
/** Hết hiệp còn nán lại bấy nhiêu giây cho quân ngã xong, đá vỡ xong */
const AFTER = { plain: 1.3, broken: 2.4 };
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
    const { ready: state, orders } = prepare(match, mine);
    this.fight = createFight(state, orders);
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

  /** Nút xoay: người chơi đã tự chọn góc nhìn thì máy quay thôi bám theo trận */
  turnBy(steps: number) {
    this.gestureMoved = true;
    this.turnView?.(steps);
  }

  /** Lia máy quay tới chỗ đang đánh, phóng tới `zoom` lần; người chơi đã tự kéo, xoay trong hiệp này thì thôi */
  chase(dt: number, zoom: number) {
    const f = this.fight;
    if (!this.follow || this.gestureMoved) return;
    const e = this.eye;
    if (!f && e.k < 1.002) return;
    let [x, z, k] = [0, 0, 1];
    if (f) {
      const lead = ([0, 1] as Side[]).map((s) => f.units.reduce((m, u) => (u.side === s && u.prog > m ? u.prog : m), 0));
      // giữa hai mũi quân; một bên hết quân thì theo mũi còn lại
      const both = f.units.some((u) => u.side === 0) && f.units.some((u) => u.side === 1);
      const p = roadAt(both ? (lead[0] + ROAD_LENGTH - lead[1]) / 2 : lead[1] > lead[0] ? ROAD_LENGTH - lead[1] : lead[0] || ROAD_LENGTH / 2);
      [x, z, k] = [p.x, p.z, zoom];
    }
    const m = 1 - Math.exp(-dt * (f ? 1.1 * Math.sqrt(this.speed) : 2.6));
    e.x += (x - e.x) * m;
    e.z += (z - e.z) * m;
    e.k += (k - e.k) * m;
    this.lookAt?.(e.x, e.z, e.k);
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
      if (!f.over) {
        this.acc += dt * this.speed * TEMPO;
        for (let n = 0; this.acc >= DT && n < MAX_STEPS && !f.over; n++) {
          stepFight(f);
          this.acc -= DT;
          this.duelEvents.push(...f.events);
          f.events.length = 0;
        }
        if (this.acc > DT) this.acc = 0;
        if (f.over) this.overAt = this.clock;
      }
      this.show(f, dt * this.speed * TEMPO);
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

  private shoot(kind: Shot["kind"], tower: number, x: number, z: number, tx: number, tz: number, hit: GameEvent | null, sy?: number) {
    const g = this.game;
    const s: Flying = { id: g.nextId++, kind, tower, sx: x, sz: z, sy, x, z, targetId: 0, tx, tz, damage: 0, splash: 0, done: false, hit };
    g.shots.push(s);
  }

  private translate(f: Fight, e: DuelEvent) {
    switch (e.type) {
      case "shoot":
        this.shoot("arrow", -1, e.x, e.z, e.tx, e.tz, { type: "slash", x: e.tx, z: e.tz, by: "soldier", boss: false }, 0.8);
        break;
      case "strike": {
        const by = f.units.find((u) => u.id === e.by);
        this.pushFx({ type: "slash", x: e.x, z: e.z, by: by?.side ? "enemy" : "soldier", boss: by?.kind === "golem" });
        if (e.strong) this.pushFx({ type: "slash", x: e.x, z: e.z, by: "enemy", boss: false });
        break;
      }
      case "fall":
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
      case "end":
        for (const side of [0, 1] as Side[]) if (f.core[side] <= 0) this.pushFx({ type: "lost", at: CORES[side] });
        if (f.core[1] <= 0) this.pushFx({ type: "won" });
        break;
    }
  }
}
