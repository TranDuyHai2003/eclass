/**
 * B1 · THẾ GIỚI PHẢN ỨNG — bộ điều phối chạy cạnh vỏ sandbox (PLAN.md "Giai đoạn 2 — B1"; RESEARCH_SANDBOX_CODEX.md §4–§7, §9, §11).
 * Gọi từ SandboxRuntime.afterStep() SAU mỗi tick lõi. Không đổi lõi: mọi tác động lên công trình đi qua LỆNH của lõi (`param` đổi
 * p0 / p1 / p2, `remove` / `place` cột) ⇒ vào nhật ký lõi, phát lại / băm đúng; lệnh do B1 phát ở tick t áp ở pha lệnh tick t + 1 (§9.1).
 *
 *  Thứ tự mỗi tick (tất định):
 *    1. ý định đối thủ đã chốt ở tick trước (validate → commit)            5. 20 tick: tháp ổn định phát xung, thời tiết (lịch cảnh báo
 *    2. quét công trình khi có lệnh vừa áp (máy khoan, cột / tháp, trạm gió)      nhìn trước H tick + áp tác động hiện tại), sản xuất đối thủ
 *    3. 40 tick: phát thải → trường nhiễu → bầy (ngân sách, tiến hoá, đợt)  6. 120 tick: phiên thị trường (giao → kho bến → khớp lệnh)
 *    4. bầy di chuyển + bám công trình (trừ ổn định → ngừng / đổ)           7. gói thầu, bảo hiểm, đội ổn định, chu kỳ quyết định của đối thủ
 *
 *  Bảo đảm cảnh báo: mọi tổn thất (máy ngừng, cột đổ, bến đóng, giảm điện gió, máy khoan quá nhiệt) có cảnh báo phát ra ≥ minWarn tick
 *  trước tick tổn thất (sổ `losses` ghi id cảnh báo; test quét nhiều seed). Hoà bình: không tổn thất nào (thời tiết chỉ quan sát).
 */
import { GEN_WHEEL, GEN_WIND, ITEM_COUNT, KIND, POWER_Q, TPS, type L2 } from "../defs";
import type { Command } from "../sim";
import { B1_PRESETS, seedReveal, seedSheet, seedVars, type B1Overrides, type B1Preset, type SeedVars } from "./b1cfg";
import { CHUNK, REGION } from "./gen";
import { hash4 } from "./hash";
import { EMIT_PER_CRAFT, EMIT_PER_ORE, NOISE_EPOCH, NoiseField, SILENCER_ABSORB } from "./noise";
import { ALERT_R, NEST_DIV, NEST_T0, Q, Swarm, UNIT_DEF, leadOf, type Target, type Wave } from "./swarm";
import { DOCK_WL, W_EPOCH, WS, WS_NAME, WeatherModel, effectsAt, type Effects, type WState } from "./weather";
import { HIST_N, MARKET_PERIOD, MKT_ITEMS, REF0, SEAT, TENDER_PERIOD, bondOf, clearAuction, fee, itemName, median, pickWinner, portAsks, portBids, seasonMult, tenderOf, type Award, type Bid, type Order, type Tender } from "./market";
import { FAC, FAC_BUILD, FAC_COST, PROFILES, Rival, decide, INTENT_BUDGET, REVEAL, goalName, type Intent, type RivalObs } from "./rival";
import { samplesOf } from "./survey";
import { DRY_SCHED } from "./frame";
import type { SandboxRuntime } from "./runtime";

export const B1_VERSION = 1;
/** cột p0: 1 = Tháp ổn định, 2 = Bộ lọc nhiễu (lõi coi như cột điện thường) */
export const POLE_STAB = 1;
export const POLE_SILENCE = 2;
/** giá (hào = 0,1 xu) */
export const COST = { stab: 300, silence: 200, repairDrill: 40, repairPole: 20, repairTower: 150, purge: 600, feed: [0, 60, 150], insureCap: 500 };
const STEP = 20;
const STAB_MAX = { drill: 60, pole: 40, tower: 120 };
const TOWER_RANGE = 6 * Q;
const TOWER_DMG = 10;
const INSURE_SPAN = 10 * 60 * TPS;
const FEED_SPAN = 10 * 60 * TPS;

export type AlertKind = "wave" | "flood" | "dock" | "storm" | "heat" | "clear" | "nest" | "tender" | "rival";
export interface B1Alert {
  id: number;
  kind: AlertKind;
  /** tick phát / tick dự kiến tác động */
  at: number;
  eta: number;
  /** vùng (ô thế giới) — r = 0: toàn căn cứ */
  x: number;
  y: number;
  r: number;
  dock: number;
  /** ghế bị ảnh hưởng (1 người chơi, 2 đối thủ) */
  seat: number;
  /** Hoà bình: chỉ quan sát, không tác động */
  obs: boolean;
  msg: L2;
}
export type LossKind = "offline" | "removed" | "dock" | "wind" | "drill" | "rival";
export interface LossRec {
  tick: number;
  seat: number;
  kind: LossKind;
  x: number;
  y: number;
  alert: number;
  /** ảnh chụp cảnh báo lúc ghi (kiểm hạn báo trước + vùng): tick phát, tâm, bán kính (−1 = không tìm thấy) */
  aAt?: number;
  aX?: number;
  aY?: number;
  aR?: number;
}
interface Reg {
  wx: number;
  wy: number;
  kind: number;
  p0: number;
  dir: number;
  /** 0 máy khoan · 1 cột · 2 tháp ổn định · 3 bộ lọc nhiễu · 4 trạm gió / guồng */
  role: number;
  s: number;
  max: number;
}
export interface Ruin {
  id: number;
  x: number;
  y: number;
  p0: number;
  dir: number;
  tick: number;
}
export type B1Op =
  | { op: "repair" }
  | { op: "sell"; item: number; floor: number; hold: boolean }
  | { op: "bid"; tender: number; price: number }
  | { op: "insure" }
  | { op: "feed"; level: number }
  | { op: "purge"; nest: number };

const L = (vi: string, en: string): L2 => ({ vi, en });
const FLOOD_BIT = 2;
const JAM_BIT = 4;
const NEUTRAL = (s: WState, wl: number): Effects => ({ state: s, wl, flood: false, dock: [false, false], wind: 1000, drill: 1000 });
const xu = (h: number) => (h % 10 ? (h / 10).toFixed(1) : String(h / 10));

export class WorldB1 {
  readonly cfg: B1Preset;
  readonly v: SeedVars;
  readonly weather: WeatherModel;
  readonly noise: NoiseField;
  readonly swarm: Swarm;
  readonly rival: Rival;
  readonly homeRegion: number;
  readonly dockChunk: number;
  /** nhìn trước của lịch cảnh báo (tick) */
  readonly H: number;
  /** sổ hào: bán + thầu + bảo hiểm − ký quỹ − chi B1 */
  cash = 0;
  sales = 0;
  costs = 0;
  /** thu nhập bán lẻ cũ (bản lưu v1 chuyển sang) — xu */
  legacy = 0;
  reg = new Map<number, Reg>();
  /** chỉ mục dựng lại khi quét: máy phát nhiễu (máy + máy khoan), tháp / bộ lọc, trạm phát; công trình đang hụt ổn định */
  private emitters: number[] = [];
  private special: number[] = [];
  private gens: number[] = [];
  private hurt = new Set<number>();
  private idxDirty = true;
  dmask = new Map<number, number>();
  sent = new Map<number, string>();
  ruins: Ruin[] = [];
  private expectGone = new Set<number>();
  private expectPlace = new Set<string>();
  applied: Effects;
  alerts: B1Alert[] = [];
  nextAlert = 1;
  onset = new Map<string, number>();
  losses: LossRec[] = [];
  lossN = 0;
  /** tổn thất của người chơi (ghế 1) */
  lossP = 0;
  // thị trường
  stock: number[] = new Array(ITEM_COUNT).fill(0);
  acct: number[][] = [];
  floors: number[] = new Array(ITEM_COUNT).fill(0);
  hold: boolean[] = new Array(ITEM_COUNT).fill(false);
  hist = new Map<number, number[]>();
  last = new Map<number, { p: number; vol: number }>();
  bulletin = new Map<number, [number, number]>();
  session = 0;
  delivered: number[] = [];
  tenders: Tender[] = [];
  bids: Bid[] = [];
  awards: Award[] = [];
  policy: { from: number; to: number; cap: number; paid: number; premium: number } | null = null;
  closedAt: [number, number] = [-1, -1];
  feed = 0;
  feedUntil = 0;
  purges: { nest: number; end: number }[] = [];
  brier = { sum: 0, n: 0 };
  pendF: [number, number][] = [];
  /** công đã đếm (crafts) theo thực thể */
  private lastCraft: Int32Array = new Int32Array(64);
  private lastKind: Int8Array = new Int8Array(64);
  private industry: number[] = [];
  /** cảnh báo đợt nhắm đối thủ (trừu tượng) */
  rivalWaves: { at: number; hit: number; pts: number; alert: number }[] = [];
  journal: { t: number; op: unknown }[] = [];

  constructor(
    readonly rt: SandboxRuntime,
    over: B1Overrides = {},
  ) {
    const g = rt.gen;
    this.cfg = { ...B1_PRESETS[g.preset.id], ...over };
    this.v = seedVars(g.seed, g.preset.demand);
    this.weather = new WeatherModel(g.seed, this.v, this.cfg.hazard);
    this.noise = new NoiseField(g, g.seed);
    this.swarm = new Swarm(this.noise, g.seed, this.cfg, this.v);
    const st = g.start();
    this.homeRegion = st.region[1] * g.regions + st.region[0];
    this.dockChunk = this.noise.chunkOf(st.dockA[0], st.dockA[1]);
    this.H = leadOf(this.cfg);
    this.applied = NEUTRAL(WS.CALM, 0);
    // nhà của đối thủ: vùng có đảo gần vùng xuất phát nhất (≠ vùng xuất phát), hoà → chỉ số
    const [sx, sy] = st.region;
    let home: { rx: number; ry: number; x: number; y: number; region: number } | null = null;
    let bd = 1e9;
    for (let ry = 0; ry < g.regions; ry++)
      for (let rx = 0; rx < g.regions; rx++) {
        if (rx === sx && ry === sy) continue;
        const [cx, cy, r] = g.island(rx, ry);
        if (!r) continue;
        const d = Math.max(Math.abs(rx - sx), Math.abs(ry - sy)) * 1000 + ry * g.regions + rx;
        if (d < bd) {
          bd = d;
          home = { rx, ry, x: cx, y: cy, region: ry * g.regions + rx };
        }
      }
    home ??= { rx: sx, ry: sy, x: st.dockB[0], y: st.dockB[1], region: this.homeRegion };
    this.rival = new Rival(PROFILES[this.v.rivalProfile], this.v.rivalProfile, home, g.preset.credits * 10);
    this.swarm.initNests(this.dockChunk);
    this.onReframe();
  }

  // ───────────── tiện ích ─────────────

  get sim() {
    return this.rt.sim;
  }
  get tick() {
    return this.rt.sim.tick;
  }
  private alert(a: Omit<B1Alert, "id">): number {
    const id = this.nextAlert++;
    this.alerts.push({ ...a, id });
    if (this.alerts.length > 200) this.alerts = this.alerts.slice(-150);
    return id;
  }
  private loss(l: LossRec) {
    const a = this.alerts.find((x) => x.id === l.alert);
    this.lossN++;
    if (l.seat === 1) this.lossP++;
    this.losses.push({ ...l, aAt: a ? a.at : -1, aX: a?.x ?? 0, aY: a?.y ?? 0, aR: a?.r ?? 0 });
    if (this.losses.length > 1200) this.losses = this.losses.slice(-1000);
  }
  /** xu khả dụng (cho kiểm chi B1, hào) */
  private canPay(h: number) {
    return this.rt.credits() * 10 >= h;
  }
  private pay(h: number) {
    this.cash -= h;
    this.costs += h;
  }
  onReframe() {
    const f = this.rt.frame;
    this.swarm.setWindow(Math.floor(f.x0 / CHUNK), Math.floor(f.y0 / CHUNK), Math.floor((f.x0 + f.W - 1) / CHUNK), Math.floor((f.y0 + f.H - 1) / CHUNK));
    this.sent.clear();
    this.idxDirty = true;
  }
  private local(wx: number, wy: number): [number, number] {
    return [wx - this.rt.frame.x0, wy - this.rt.frame.y0];
  }
  private param(e: number, p: { p0?: number; p1?: number; p2?: number }) {
    const sim = this.sim;
    this.sim.enqueue({ k: "param", x: sim.ex[e], y: sim.ey[e], ...p });
  }

  // ───────────── lọc lệnh xây ─────────────

  /** viết lại / chặn lệnh đặt của người chơi (sau bộ lọc máy khoan của A2) */
  filter(cmd: Command): { cmd: Command } | { err: "param"; msg: L2 } {
    if (cmd.k !== "place") return { cmd };
    if (cmd.kind === KIND.POLE && (cmd.p0 === POLE_STAB || cmd.p0 === POLE_SILENCE)) {
      const c = cmd.p0 === POLE_STAB ? COST.stab : COST.silence;
      if (!this.canPay(c)) return { err: "param", msg: L(`Thiếu xu: cần ${c / 10}`, `Not enough credits: need ${c / 10}`) };
      return { cmd };
    }
    if (cmd.kind === KIND.POLE) return { cmd: { ...cmd, p0: 0 } };
    if (cmd.kind === KIND.GEN) {
      const base = (cmd.p0 ?? GEN_WIND) > GEN_WHEEL ? GEN_WIND : GEN_WHEEL;
      return { cmd: { ...cmd, p0: this.genWatt(base) } };
    }
    if (cmd.kind === KIND.SOURCE) {
      const sim = this.sim;
      const c = sim.idx(cmd.x, cmd.y);
      const flooded = c >= 0 && this.applied.flood && sim.height[c] === 0;
      return { cmd: { ...cmd, p1: Math.max(60, Math.floor(((cmd.p1 ?? 60) * this.applied.drill) / 1000)), p2: flooded ? DRY_SCHED : (cmd.p2 ?? 0) } };
    }
    return { cmd };
  }
  private genWatt(base: number) {
    return base === GEN_WIND ? Math.max(GEN_WHEEL + 1, Math.floor((GEN_WIND * this.applied.wind) / 1000)) : base;
  }

  /** đồng bộ tham số máy khoan: tốc độ (mỏ × nhiệt) + ngừng (cạn / ngập / bầy) */
  syncDrill(e: number) {
    const sim = this.sim;
    const r = this.rt.drills.get(e);
    if (!r || sim.kind[e] !== KIND.SOURCE) return;
    const d = this.rt.gen.depositById(r.dep);
    if (!d) return;
    const s = this.rt.dep(r.dep);
    const p1 = Math.max(60, Math.floor((this.rt.drillRate(d, s) * this.applied.drill) / 1000));
    const p2 = s.dry || this.dmask.get(e) ? DRY_SCHED : 0;
    const key = `${p1}:${p2}`;
    if (this.sent.get(e) === key || (sim.p1[e] === p1 && sim.p2[e] === p2 && !this.sent.has(e))) {
      this.sent.set(e, key);
      return;
    }
    this.sent.set(e, key);
    this.param(e, { p1, p2 });
  }
  private syncGen(e: number, base: number) {
    const w = this.genWatt(base);
    const key = `g${w}`;
    if (this.sent.get(e) === key || (this.sim.p0[e] === w && !this.sent.has(e))) {
      this.sent.set(e, key);
      return;
    }
    this.sent.set(e, key);
    this.param(e, { p0: w });
  }
  private syncDock(e: number, closed: boolean) {
    const p2 = closed ? DRY_SCHED : 0;
    const key = `d${p2}`;
    if (this.sent.get(e) === key || (this.sim.p2[e] === p2 && !this.sent.has(e))) {
      this.sent.set(e, key);
      return;
    }
    this.sent.set(e, key);
    this.param(e, { p2 });
  }

  // ───────────── quét công trình ─────────────

  rescan() {
    const sim = this.sim;
    const f = this.rt.frame;
    const seen = new Set<number>();
    const em: number[] = [];
    for (let e = 0; e < sim.maxId; e++) {
      const k = sim.kind[e];
      if (k === KIND.MACHINE || (k === KIND.SOURCE && !sim.locked[e])) em.push(e);
      let role = -1;
      if (k === KIND.SOURCE && !sim.locked[e]) role = 0;
      else if (k === KIND.POLE) role = sim.p0[e] === POLE_STAB ? 2 : sim.p0[e] === POLE_SILENCE ? 3 : 1;
      else if (k === KIND.GEN) role = 4;
      if (role < 0) continue;
      const wx = f.x0 + sim.ex[e];
      const wy = f.y0 + sim.ey[e];
      const old = this.reg.get(e);
      seen.add(e);
      if (old && old.wx === wx && old.wy === wy && old.kind === k && (role === 4 || old.role === role)) continue;
      if (old) this.dropReg(e, old, false);
      const max = role === 0 ? STAB_MAX.drill : role === 1 || role === 4 ? STAB_MAX.pole : STAB_MAX.tower;
      const base = role === 4 ? (sim.p0[e] > GEN_WHEEL ? GEN_WIND : GEN_WHEEL) : sim.p0[e];
      this.reg.set(e, { wx, wy, kind: k, p0: base, dir: sim.dir[e], role, s: max, max });
      this.sent.delete(e);
      if (role === 2 || role === 3) {
        const key = `${wx},${wy}`;
        if (this.expectPlace.has(key)) this.expectPlace.delete(key);
        else this.pay(role === 2 ? COST.stab : COST.silence);
      }
      if (role === 0) {
        const c = sim.cellOf(e);
        const m = this.applied.flood && sim.height[c] === 0 ? FLOOD_BIT : 0;
        if (m) this.dmask.set(e, m);
        else this.dmask.delete(e);
        this.syncDrill(e);
      }
      if (role === 4) this.syncGen(e, base);
    }
    for (const [e, r] of [...this.reg.entries()]) if (!seen.has(e)) this.dropReg(e, r, true);
    this.emitters = em;
    this.special = [];
    this.gens = [];
    for (const [e, r] of this.reg) {
      if (r.role === 2 || r.role === 3) this.special.push(e);
      else if (r.role === 4) this.gens.push(e);
      if (r.s < r.max) this.hurt.add(e);
    }
    this.special.sort((a, b) => a - b);
    this.gens.sort((a, b) => a - b);
    this.idxDirty = false;
  }
  private dropReg(e: number, r: Reg, removed: boolean) {
    this.reg.delete(e);
    this.hurt.delete(e);
    this.dmask.delete(e);
    this.sent.delete(e);
    if (this.expectGone.has(e)) {
      this.expectGone.delete(e);
      return;
    }
    // người chơi tháo tháp / bộ lọc: hoàn 50 % (giá trị thu hồi)
    if (removed && (r.role === 2 || r.role === 3)) {
      const c = r.role === 2 ? COST.stab : COST.silence;
      this.cash += c >> 1;
      this.costs -= c >> 1;
    }
  }
  private targets(): Target[] {
    const out: Target[] = [];
    for (const [e, r] of this.reg) {
      if (r.s <= 0 || r.role === 4) continue;
      if (r.role === 0 && this.dmask.get(e)) continue;
      out.push({ e, x: r.wx, y: r.wy, kind: r.role === 0 ? 0 : r.role === 1 ? 1 : 2 });
    }
    out.sort((a, b) => a.e - b.e);
    return out;
  }
  /** áp lực hiện có tại căn cứ (§11.5) */
  pressure(): number {
    const E = this.applied;
    return this.swarm.activeWaves().length * 2 + (E.dock[0] || E.dock[1] ? 2 : E.wind < 1000 ? 1 : 0) + (E.flood ? 1 : 0);
  }

  // ───────────── mỗi tick ─────────────

  afterStep() {
    const sim = this.sim;
    const t = sim.tick;
    this.applyRivalIntents(t);
    if (sim.lastResults.length || this.idxDirty) this.rescan();
    if (t % NOISE_EPOCH === 0) this.noiseEpoch(t);
    if (this.swarm.waves.length) {
      const hits = this.swarm.tick(this.swarmCtx(t));
      for (const h of hits) this.hit(h.e, h.dmg, h.wave, t);
    }
    if (t % STEP === 0) {
      this.towers();
      this.weatherStep(t);
      this.rival.produce({
        tick: t,
        wind: this.cfg.hazards ? WeatherModel.windFactor(this.weather.stateAt(this.rival.home.region, t)) : 1000,
        depRate: (dep) => this.rivalDepRate(dep, t),
        mine: (dep, n) => this.mineFor(dep, n),
        emit: (m) => this.noise.emit(this.noise.chunkOf(this.rival.home.x, this.rival.home.y), Math.floor((m * this.cfg.emission * this.v.devEmit) / 1_000_000)),
      });
      this.rivalOps(t);
      this.rivalThreat(t);
    }
    if (t % MARKET_PERIOD === 0) this.marketSession(t);
    if (t > 0 && t % TENDER_PERIOD === 0) this.openTender(t);
    for (const td of this.tenders) if (td.close === t) this.closeTender(td, t);
    if (this.purges.length && this.purges[0].end <= t) {
      const due = this.purges.filter((p) => p.end <= t);
      this.purges = this.purges.filter((p) => p.end > t);
      for (const p of due)
        if (this.swarm.clearNest(p.nest)) this.alert({ kind: "nest", at: t, eta: t, x: 0, y: 0, r: 0, dock: -1, seat: 1, obs: false, msg: L("Đội ổn định đã làm tan một tổ Vân Rỗng (tiến hoá của bầy tăng nhẹ)", "The stabilizer team dispersed a Hollow Cloud nest (swarm evolution rises a little)") });
    }
    if (this.policy && t >= this.policy.to) this.settlePolicy(t, true);
    if (this.feed && t >= this.feedUntil) this.feed = 0;
    if (this.rival.feed && t >= this.rival.feedUntil) this.rival.feed = 0;
    if (t % this.cfg.rivalCycle === 0) this.rivalDecide(t);
  }

  // ───────────── nhiễu + bầy ─────────────

  private noiseEpoch(t: number) {
    const sim = this.sim;
    const f = this.rt.frame;
    if (this.lastCraft.length < sim.maxId) {
      const a = new Int32Array(Math.max(sim.maxId, this.lastCraft.length * 2));
      a.set(this.lastCraft);
      this.lastCraft = a;
      const b = new Int8Array(a.length);
      b.set(this.lastKind);
      this.lastKind = b;
    }
    const mul = (this.cfg.emission * this.v.devEmit) / 1_000_000;
    const ind = new Set<number>();
    for (const e of this.emitters) {
      const k = sim.kind[e];
      if (k !== KIND.MACHINE && k !== KIND.SOURCE) {
        this.lastKind[e] = 0;
        continue;
      }
      const cr = sim.crafts[e];
      const prev = this.lastKind[e] === k ? this.lastCraft[e] : 0;
      this.lastKind[e] = k;
      this.lastCraft[e] = cr;
      const d = cr >= prev ? cr - prev : cr;
      if (!d || (k === KIND.SOURCE && sim.locked[e])) continue;
      const per = k === KIND.SOURCE ? EMIT_PER_ORE : (EMIT_PER_CRAFT[sim.p0[e]] ?? 12_000);
      const c = this.noise.chunkOf(f.x0 + sim.ex[e], f.y0 + sim.ey[e]);
      this.noise.emit(c, Math.floor(d * per * mul));
      ind.add(c);
    }
    // bộ lọc nhiễu
    for (const e of this.special) {
      const r = this.reg.get(e);
      if (!r || r.role !== 3 || r.s <= 0) continue;
      const pf = this.powerFrac(e);
      if (pf > 0) this.noise.addAbsorb(this.noise.chunkOf(r.wx, r.wy), Math.floor(SILENCER_ABSORB * pf));
    }
    this.noise.epoch();
    if (ind.size) this.industry = [...ind].sort((a, b) => a - b);
    this.swarm.epoch(this.swarmCtx(t), this.industry, this.dockChunk);
    // hồi ổn định khi không có mây trong 8 ô
    for (const e of [...this.hurt].sort((a, b) => a - b)) {
      const r = this.reg.get(e);
      if (!r || r.s >= r.max) {
        this.hurt.delete(e);
        continue;
      }
      if (r.s <= 0 || (r.role === 0 && (this.dmask.get(e) ?? 0) & JAM_BIT)) continue;
      if (!this.swarm.near(r.wx * Q + Q / 2, r.wy * Q + Q / 2, 8 * Q)) r.s++;
    }
  }
  /** tỉ lệ điện (0–1) của cột / tháp: có nguồn trong lưới; lưới có tải thì theo tỉ lệ cấp */
  private powerFrac(e: number): number {
    const sim = this.sim;
    const c = sim.comp[e];
    if (c === undefined || c < 0 || c >= sim.compGens.length || !sim.compGens[c]) return 0;
    return sim.compD[c] ? sim.compRate[c] / POWER_Q : 1;
  }
  private swarmCtx(t: number) {
    let tg: Target[] | null = null;
    const list = () => (tg ??= this.targets());
    return {
      tick: t,
      get targets() {
        return list();
      },
      pressure: this.pressure(),
      warn: (w: Wave) => this.warnWave(w),
      where: (e: number): [number, number] | null => {
        const r = this.reg.get(e);
        if (!r || r.s <= 0 || r.role === 4 || (r.role === 0 && this.dmask.get(e))) return null;
        return [r.wx, r.wy];
      },
    };
  }
  private warnWave(w: Wave): number {
    const n = w.comp.length;
    const kinds = [...new Set(w.comp)].map((u) => UNIT_DEF[u].name);
    return this.alert({
      kind: "wave",
      at: w.at,
      eta: w.depart,
      x: w.tx,
      y: w.ty,
      r: ALERT_R,
      dock: -1,
      seat: 1,
      obs: false,
      msg: L(
        `Bầy Vân Rỗng đang tập hợp (${n} thể: ${kinds.map((k) => k.vi).join(", ")}) — xuất phát sau ${Math.round((w.depart - w.at) / TPS)} s, hướng tới khu (${w.tx}, ${w.ty})`,
        `A Hollow Cloud swarm is gathering (${n}: ${kinds.map((k) => k.en).join(", ")}) — leaves in ${Math.round((w.depart - w.at) / TPS)} s, heading for (${w.tx}, ${w.ty})`,
      ),
    });
  }
  /** cú bám của mây: trừ ổn định; về 0 → máy khoan ngừng / cột đổ (có lệnh lõi) */
  private hit(e: number, dmg: number, wave: number, t: number) {
    const r = this.reg.get(e);
    if (!r || r.s <= 0) return;
    r.s = Math.max(0, r.s - dmg);
    this.hurt.add(e);
    if (r.s > 0) return;
    const w = this.swarm.waves.find((x) => x.id === wave);
    const alert = w?.alert ?? -1;
    if (r.role === 0) {
      this.dmask.set(e, (this.dmask.get(e) ?? 0) | JAM_BIT);
      this.syncDrill(e);
      this.loss({ tick: t + 1, seat: 1, kind: "offline", x: r.wx, y: r.wy, alert });
    } else {
      const [x, y] = this.local(r.wx, r.wy);
      this.sim.enqueue({ k: "remove", x, y });
      this.expectGone.add(e);
      this.ruins.push({ id: this.nextAlert++, x: r.wx, y: r.wy, p0: r.role === 2 ? POLE_STAB : r.role === 3 ? POLE_SILENCE : 0, dir: r.dir, tick: t + 1 });
      this.loss({ tick: t + 1, seat: 1, kind: "removed", x: r.wx, y: r.wy, alert });
    }
  }
  private towers() {
    if (!this.swarm.units.length) return;
    for (const e of this.special) {
      const r = this.reg.get(e);
      if (!r || r.role !== 2 || r.s <= 0) continue;
      const pf = this.powerFrac(e);
      const dmg = Math.floor(TOWER_DMG * pf);
      if (dmg > 0) this.swarm.hitNearest(r.wx * Q + Q / 2, r.wy * Q + Q / 2, TOWER_RANGE, dmg);
    }
  }

  // ───────────── thời tiết ─────────────

  private eff(t: number, hazards: boolean): Effects {
    const s = this.weather.stateAt(this.homeRegion, t);
    // lịch cảnh báo bắt đầu ở tick 20 (sau tick đầu) → tác động chỉ có từ H + 20 trở đi: không gì xảy ra trước khi kịp báo
    if (t < this.H + STEP) return NEUTRAL(s, this.weather.tide(t) + this.weather.surgeOf(s));
    return effectsAt(this.weather, this.homeRegion, t, this.v.shelter, hazards);
  }
  private weatherStep(t: number) {
    // 1) lịch cảnh báo: nhìn trước H tick (trạng thái tới đó đã xác nhận)
    const T = t + this.H;
    const a = this.eff(T, true);
    const b = this.eff(T - STEP, true);
    const obs = !this.cfg.hazards;
    const st = this.rt.gen.start();
    const base = { at: t, eta: T, x: st.dockA[0], y: st.dockA[1], r: 0, dock: -1, seat: 1, obs };
    const secs = Math.round(this.H / TPS);
    if (a.flood && !b.flood)
      this.onset.set(`flood:${T}`, this.alert({ ...base, kind: "flood", msg: L(`Triều cường${a.state === WS.STORM ? " + nước dâng do bão" : ""}: bãi thấp (bậc 0) NGẬP sau ${secs} s — máy khoan trên bãi sẽ ngừng`, `High tide${a.state === WS.STORM ? " + storm surge" : ""}: low beach (tier 0) FLOODS in ${secs} s — drills on the beach will stop`) }));
    for (const i of [0, 1])
      if (a.dock[i] && !b.dock[i])
        this.onset.set(`dock${i}:${T}`, this.alert({ ...base, kind: "dock", dock: i, msg: L(`Bến ${"AB"[i]} sẽ ĐÓNG sau ${secs} s (mực nước ${a.wl} ≥ ${DOCK_WL + this.v.shelter[i]}) — hàng sẽ dồn trên băng`, `Dock ${"AB"[i]} CLOSES in ${secs} s (water ${a.wl} ≥ ${DOCK_WL + this.v.shelter[i]}) — goods will queue on belts`) }));
    if (a.wind < b.wind)
      this.onset.set(
        `wind:${T}`,
        this.alert({
          ...base,
          kind: "storm",
          msg: a.wind < 1000 ? L(`Bão tới sau ${secs} s — trạm gió giảm còn 60 %`, `Storm in ${secs} s — wind stations drop to 60%`) : L(`Gió lặng dần sau ${secs} s — trạm gió về 80 W`, `Wind eases in ${secs} s — wind stations back to 80 W`),
        }),
      );
    if (a.drill < 1000 && b.drill >= 1000) this.onset.set(`heat:${T}`, this.alert({ ...base, kind: "heat", msg: L(`Nắng nóng sau ${secs} s — máy khoan chậm còn 75 %`, `Heatwave in ${secs} s — drills slow to 75%`) }));
    if ((b.flood && !a.flood) || (b.wind < 1000 && a.wind >= 1000) || (b.dock.some((x) => x) && !a.dock.some((x) => x)))
      this.alert({ ...base, kind: "clear", msg: L(`Dự kiến sau ${secs} s: ${b.flood && !a.flood ? "nước rút khỏi bãi" : b.wind < 1000 && a.wind >= 1000 ? "hết bão" : "bến mở lại"}`, `Expected in ${secs} s: ${b.flood && !a.flood ? "beach drains" : b.wind < 1000 && a.wind >= 1000 ? "storm ends" : "docks reopen"}`) });
    // 2) áp tác động hiện tại (Hoà bình: không áp)
    const E = this.eff(t, this.cfg.hazards);
    const P = this.applied;
    this.applied = E;
    const sim = this.sim;
    const docks = this.rt.docks;
    for (const d of docks) {
      const i = d.label & 1;
      this.syncDock(d.e, E.dock[i]);
      if (E.dock[i] && !P.dock[i]) {
        this.closedAt[i] = t;
        this.loss({ tick: t + 1, seat: 1, kind: "dock", x: sim.ex[d.e] + this.rt.frame.x0, y: sim.ey[d.e] + this.rt.frame.y0, alert: this.onset.get(`dock${i}:${t}`) ?? -1 });
      }
      if (!E.dock[i] && P.dock[i]) {
        if (this.policy) this.settleClosure(i, t);
        this.closedAt[i] = -1;
      }
      // force majeure: hạn gói thầu của bến đang đóng lùi theo thời gian đóng
      if (E.dock[i]) for (const a of this.awards) if (a.seat === SEAT.PLAYER && a.state === "open" && a.dock === i) (a.due += STEP), (a.fm += STEP);
    }
    if (E.wind !== P.wind) {
      let any = false;
      for (const e of this.gens) {
        const r = this.reg.get(e);
        if (!r) continue;
        this.syncGen(e, r.p0);
        any ||= r.p0 === GEN_WIND;
      }
      if (any && E.wind < P.wind) this.loss({ tick: t + 1, seat: 1, kind: "wind", x: 0, y: 0, alert: this.onset.get(`wind:${t}`) ?? -1 });
    }
    if (E.flood !== P.flood || E.drill !== P.drill) {
      for (const e of [...this.rt.drills.keys()].sort((x, y) => x - y)) {
        const c = sim.cellOf(e);
        const low = sim.height[c] === 0;
        const m0 = this.dmask.get(e) ?? 0;
        const m = E.flood && low ? m0 | FLOOD_BIT : m0 & ~FLOOD_BIT;
        if (m) this.dmask.set(e, m);
        else this.dmask.delete(e);
        this.syncDrill(e);
        const r = this.reg.get(e);
        if (E.flood && !P.flood && low && !(m0 & FLOOD_BIT) && r) this.loss({ tick: t + 1, seat: 1, kind: "offline", x: r.wx, y: r.wy, alert: this.onset.get(`flood:${t}`) ?? -1 });
      }
      if (E.drill < P.drill && this.rt.drills.size) this.loss({ tick: t + 1, seat: 1, kind: "drill", x: 0, y: 0, alert: this.onset.get(`heat:${t}`) ?? -1 });
    }
    for (const k of [...this.onset.keys()]) if (Number(k.split(":")[1]) < t - 1200) this.onset.delete(k);
    // điểm Brier: mỗi epoch ghi dự báo Bão cho epoch (xác nhận + 2), chấm khi tới
    if (t % W_EPOCH === 0) {
      const eC = Math.floor((t + this.H) / W_EPOCH);
      const sC = this.weather.state(this.homeRegion, eC);
      const p = this.weather.forecast(sC, [2])[0][WS.STORM];
      this.pendF.push([eC + 2, p]);
      const e = Math.floor(t / W_EPOCH);
      while (this.pendF.length && this.pendF[0][0] <= e) {
        const [ee, pp] = this.pendF.shift()!;
        const y = this.weather.state(this.homeRegion, ee) === WS.STORM ? 1 : 0;
        this.brier.sum += Math.round((pp - y) * (pp - y) * 1e6);
        this.brier.n++;
      }
    }
  }

  // ───────────── thị trường ─────────────

  ref(item: number): number {
    const h = this.hist.get(item);
    return h && h.length ? median(h) : REF0[item];
  }
  private dockLabel(i: number) {
    return this.rt.docks.find((d) => d.label === i);
  }
  private marketSession(t: number) {
    const sim = this.sim;
    this.session++;
    // 1) giao tới bến → gói thầu đã thắng của bến → kho bến
    let value = 0;
    for (const d of this.rt.docks) {
      const a = (this.acct[d.label] ??= new Array(ITEM_COUNT).fill(0));
      for (let i = 1; i < ITEM_COUNT; i++) {
        const got = sim.got[d.e * ITEM_COUNT + i];
        let delta = got - a[i];
        if (delta <= 0) continue;
        a[i] = got;
        value += delta * (REF0[i] ?? 0);
        for (const aw of this.awards) {
          if (aw.seat !== SEAT.PLAYER || aw.state !== "open" || aw.dock !== d.label || aw.item !== i || delta <= 0) continue;
          const k = Math.min(delta, aw.qty - aw.got);
          aw.got += k;
          delta -= k;
        }
        this.stock[i] += delta;
      }
    }
    this.delivered.push(value);
    if (this.delivered.length > 20) this.delivered.shift();
    // đối thủ: phần cho gói thầu đã thắng
    for (const aw of this.awards) {
      if (aw.seat !== SEAT.RIVAL || aw.state !== "open") continue;
      const k = Math.min(this.rival.inv[aw.item], aw.qty - aw.got);
      this.rival.inv[aw.item] -= k;
      aw.got += k;
    }
    const rivalDockClosed = this.cfg.hazards && this.weather.wl(this.rival.home.region, t) >= DOCK_WL + 1;
    // 2) khớp lệnh từng món
    for (const item of MKT_ITEMS) {
      const ref = this.ref(item);
      const mult = seasonMult(t, this.v.season, this.v.seasonPhase, this.v.demandAmp, item);
      const bids: Order[] = portBids(item, mult);
      const asks: Order[] = portAsks(item);
      const nb0 = bids.length;
      const na0 = asks.length;
      const rb = this.rival.buys.find((b) => b.item === item);
      if (rb && !rivalDockClosed && this.rival.cash >= rb.p * rb.q) bids.push({ seat: SEAT.RIVAL, p: rb.p, q: rb.q });
      if (this.stock[item] > 0 && !this.hold[item]) asks.push({ seat: SEAT.PLAYER, p: Math.max(1, this.floors[item]), q: this.stock[item] });
      const ra = rivalDockClosed ? null : this.rival.ask(item, 0);
      if (ra) asks.push({ seat: SEAT.RIVAL, p: ra.p, q: ra.q });
      const cl = clearAuction(bids, asks, ref, this.session);
      let ps = 0;
      let rs = 0;
      if (cl.vol > 0) {
        for (let k = nb0; k < bids.length; k++) {
          const q = cl.bidFill[k];
          if (!q) continue;
          // người mua (đối thủ) trả giá khớp
          this.rival.cash -= q * cl.price;
          this.rival.inv[item] += q;
        }
        for (let k = na0; k < asks.length; k++) {
          const q = cl.askFill[k];
          if (!q) continue;
          const val = q * cl.price;
          const net = val - fee(val);
          if (asks[k].seat === SEAT.PLAYER) {
            this.stock[item] -= q;
            this.cash += net;
            this.sales += net;
            ps += q;
          } else {
            this.rival.inv[item] -= q;
            this.rival.cash += net;
            this.rival.revenue += net;
            this.rival.sold[item] += q;
            rs += q;
          }
        }
        const h = this.hist.get(item) ?? [];
        h.push(cl.price);
        if (h.length > HIST_N) h.shift();
        this.hist.set(item, h);
      }
      this.last.set(item, { p: cl.price, vol: cl.vol });
      this.bulletin.set(item, [ps, rs]);
    }
    this.rival.buys = [];
    // 3) gói thầu đã trao: xong / quá hạn
    for (const aw of this.awards) if (aw.state === "open") this.settleAward(aw, t);
  }
  private settleAward(aw: Award, t: number) {
    const toSeat = (h: number) => {
      if (aw.seat === SEAT.PLAYER) this.cash += h;
      else this.rival.cash += h;
    };
    if (aw.got >= aw.qty) {
      aw.state = "done";
      aw.end = t;
      toSeat(aw.price * aw.qty + aw.bond);
      if (aw.seat === SEAT.PLAYER) this.sales += aw.price * aw.qty;
      this.alert({ kind: "tender", at: t, eta: t, x: 0, y: 0, r: 0, dock: aw.dock, seat: aw.seat, obs: false, msg: L(`Gói thầu #${aw.tender} hoàn thành: +${xu(aw.price * aw.qty)} xu, hoàn ký quỹ ${xu(aw.bond)}`, `Tender #${aw.tender} delivered: +${xu(aw.price * aw.qty)} cr, bond ${xu(aw.bond)} returned`) });
    } else if (t >= aw.due) {
      aw.state = "late";
      aw.end = t;
      const pen = Math.min(aw.bond, Math.ceil(((aw.qty - aw.got) * aw.price) / 4));
      toSeat(aw.got * aw.price + aw.bond - pen);
      this.alert({ kind: "tender", at: t, eta: t, x: 0, y: 0, r: 0, dock: aw.dock, seat: aw.seat, obs: false, msg: L(`Gói thầu #${aw.tender} quá hạn: giao ${aw.got}/${aw.qty}, phạt ${xu(pen)} xu từ ký quỹ`, `Tender #${aw.tender} expired: ${aw.got}/${aw.qty} delivered, ${xu(pen)} cr penalty from the bond`) });
    }
  }
  private openTender(t: number) {
    const k = t / TENDER_PERIOD;
    const td = tenderOf(this.rt.gen.seed, k, Math.min(2, Math.floor(this.rt.done / 2)));
    this.tenders.push(td);
    if (this.tenders.length > 6) this.tenders = this.tenders.slice(-6);
    this.alert({ kind: "tender", at: t, eta: td.close, x: 0, y: 0, r: 0, dock: td.dock, seat: 1, obs: false, msg: L(`Gói thầu #${td.id}: ${td.qty} ${itemName(td.item).vi} giá trần ${xu(td.ceil)} xu/món — nhận giá trong ${Math.round((td.close - t) / TPS)} s`, `Tender #${td.id}: ${td.qty} ${itemName(td.item).en}, ceiling ${xu(td.ceil)} cr/unit — bids close in ${Math.round((td.close - t) / TPS)} s`) });
  }
  private closeTender(td: Tender, t: number) {
    const w = pickWinner(this.bids, td);
    for (const b of this.bids) {
      if (b.tender !== td.id) continue;
      if (w && b === w) continue;
      if (b.seat === SEAT.PLAYER) this.cash += b.bond;
      else this.rival.cash += b.bond;
    }
    if (w) {
      td.winner = w.seat;
      td.price = w.p;
      this.awards.push({ tender: td.id, seat: w.seat, item: td.item, qty: td.qty, price: w.p, dock: td.dock, bond: w.bond, at: t, due: t + td.span, got: 0, base: 0, state: "open", fm: 0 });
      if (this.awards.length > 12) this.awards = [...this.awards.filter((a) => a.state === "open"), ...this.awards.filter((a) => a.state !== "open").slice(-6)];
    }
    this.bids = this.bids.filter((b) => b.tender !== td.id);
    this.alert({
      kind: "tender",
      at: t,
      eta: t,
      x: 0,
      y: 0,
      r: 0,
      dock: td.dock,
      seat: 1,
      obs: false,
      msg: w
        ? L(`Gói thầu #${td.id} trao cho ${w.seat === SEAT.PLAYER ? "BẠN" : this.rival.name.vi} với ${xu(w.p)} xu/món`, `Tender #${td.id} awarded to ${w.seat === SEAT.PLAYER ? "YOU" : this.rival.name.en} at ${xu(w.p)} cr/unit`)
        : L(`Gói thầu #${td.id} không có giá hợp lệ — huỷ`, `Tender #${td.id} got no valid bid — cancelled`),
    });
  }

  // ───────────── bảo hiểm ─────────────

  /** phí bảo hiểm đóng bến cho 10 phút tới (hào) + xác suất mô hình (công khai: bến tính bằng cùng mô hình) */
  quote(t: number): { premium: number; p: number } {
    const eC = Math.floor((t + this.H) / W_EPOCH);
    const sC = this.weather.state(this.homeRegion, eC);
    const thr = DOCK_WL + Math.min(this.v.shelter[0], this.v.shelter[1]);
    const p = this.weather.pAnyOver(this.homeRegion, eC, sC, Math.max(t, eC * W_EPOCH), t + INSURE_SPAN, thr);
    return { premium: Math.ceil(p * COST.insureCap * 1.25) + 10, p };
  }
  private settleClosure(i: number, t: number) {
    const pol = this.policy;
    const from = this.closedAt[i];
    if (!pol || from < 0) return;
    const a = Math.max(from, pol.from);
    const b = Math.min(t, pol.to);
    if (b <= a) return;
    // thiệt hại xác minh = số tick đóng × giá trị giao trung bình / tick trong 2 400 tick trước
    const per = this.delivered.reduce((s, x) => s + x, 0) / Math.max(1, this.delivered.length * MARKET_PERIOD);
    const lossV = Math.floor(per * (b - a));
    const pay = Math.max(0, Math.min(pol.cap - pol.paid, lossV));
    if (pay > 0) {
      pol.paid += pay;
      this.cash += pay;
      this.alert({ kind: "clear", at: t, eta: t, x: 0, y: 0, r: 0, dock: i, seat: 1, obs: false, msg: L(`Bảo hiểm bồi thường ${xu(pay)} xu (bến ${"AB"[i]} đóng ${Math.round((b - a) / TPS)} s, thiệt hại xác minh ${xu(lossV)} xu)`, `Insurance paid ${xu(pay)} cr (dock ${"AB"[i]} closed ${Math.round((b - a) / TPS)} s, verified loss ${xu(lossV)} cr)`) });
    }
  }
  private settlePolicy(t: number, end: boolean) {
    for (const i of [0, 1]) if (this.closedAt[i] >= 0) this.settleClosure(i, t);
    if (end) this.policy = null;
  }

  // ───────────── thao tác người chơi ─────────────

  op(o: B1Op): { ok: boolean; msg?: L2 } {
    const t = this.tick;
    const no = (vi: string, en: string) => ({ ok: false, msg: L(vi, en) });
    switch (o.op) {
      case "repair": {
        let cost = 0;
        const drills: number[] = [];
        for (const [e, m] of this.dmask) if (m & JAM_BIT) drills.push(e), (cost += COST.repairDrill);
        const ruins = this.ruins.slice();
        for (const r of ruins) cost += r.p0 ? COST.repairTower : COST.repairPole;
        if (!cost) return no("Không có công trình hỏng", "Nothing to repair");
        if (!this.canPay(cost)) return no(`Thiếu xu: sửa hết cần ${xu(cost)}`, `Not enough credits: full repair needs ${xu(cost)}`);
        this.pay(cost);
        for (const e of drills.sort((a, b) => a - b)) {
          const m = (this.dmask.get(e) ?? 0) & ~JAM_BIT;
          if (m) this.dmask.set(e, m);
          else this.dmask.delete(e);
          const r = this.reg.get(e);
          if (r) r.s = r.max;
          this.hurt.delete(e);
          this.syncDrill(e);
        }
        const sim = this.sim;
        let lost = 0;
        for (const r of ruins) {
          const [x, y] = this.local(r.x, r.y);
          const c = sim.idx(x, y);
          if (c < 0 || sim.cell[c] >= 0) {
            lost++;
            continue;
          }
          if (r.p0) this.expectPlace.add(`${r.x},${r.y}`);
          sim.enqueue({ k: "place", x, y, kind: KIND.POLE, dir: r.dir as 0, p0: r.p0 });
        }
        this.ruins = [];
        return { ok: true, msg: L(`Đã sửa (−${xu(cost)} xu)${lost ? ` — ${lost} chỗ đã bị chiếm, bỏ qua` : ""}`, `Repaired (−${xu(cost)} cr)${lost ? ` — ${lost} spot(s) were occupied, skipped` : ""}`) };
      }
      case "sell": {
        if (!MKT_ITEMS.includes(o.item as never)) return no("Món không giao dịch", "Not a traded item");
        this.floors[o.item] = Math.max(0, Math.min(10000, Math.floor(o.floor)));
        this.hold[o.item] = !!o.hold;
        return { ok: true, msg: o.hold ? L(`Giữ ${itemName(o.item).vi} tại bến (không bán)`, `Holding ${itemName(o.item).en} at the dock`) : L(`Bán ${itemName(o.item).vi} với giá sàn ${xu(this.floors[o.item])} xu`, `Selling ${itemName(o.item).en} with a floor of ${xu(this.floors[o.item])} cr`) };
      }
      case "bid": {
        const td = this.tenders.find((x) => x.id === o.tender);
        if (!td || t >= td.close || t < td.open) return no("Gói thầu không còn nhận giá", "That tender is closed");
        if (this.bids.some((b) => b.tender === td.id && b.seat === SEAT.PLAYER)) return no("Đã nộp giá cho gói này", "Already bid on this tender");
        const p = Math.floor(o.price);
        if (!(p >= 1 && p <= td.ceil)) return no(`Giá phải từ 0,1 tới ${xu(td.ceil)} xu`, `Price must be 0.1–${xu(td.ceil)} cr`);
        const bond = bondOf(td);
        if (!this.canPay(bond)) return no(`Thiếu xu ký quỹ: ${xu(bond)}`, `Not enough for the bond: ${xu(bond)}`);
        this.cash -= bond;
        this.bids.push({ tender: td.id, seat: SEAT.PLAYER, p, at: t, bond });
        return { ok: true, msg: L(`Đã nộp giá kín ${xu(p)} xu/món (ký quỹ ${xu(bond)} xu)`, `Sealed bid ${xu(p)} cr/unit placed (bond ${xu(bond)} cr)`) };
      }
      case "insure": {
        if (!this.cfg.hazards) return no("Hoà bình: thời tiết không gây thiệt hại", "Peaceful: weather causes no losses");
        if (this.policy) return no("Đang có hợp đồng bảo hiểm", "A policy is already active");
        const q = this.quote(t);
        if (!this.canPay(q.premium)) return no(`Thiếu xu: phí ${xu(q.premium)}`, `Not enough credits: premium ${xu(q.premium)}`);
        this.pay(q.premium);
        this.policy = { from: t, to: t + INSURE_SPAN, cap: COST.insureCap, paid: 0, premium: q.premium };
        return { ok: true, msg: L(`Đã mua bảo hiểm đóng bến 10 phút (phí ${xu(q.premium)} xu, trần ${xu(COST.insureCap)} xu)`, `Dock-closure insurance for 10 min (premium ${xu(q.premium)} cr, cap ${xu(COST.insureCap)} cr)`) };
      }
      case "feed": {
        const lv = Math.max(1, Math.min(2, Math.floor(o.level)));
        const c = COST.feed[lv];
        if (this.feed >= lv) return no("Đang có cấp tin này", "Already subscribed");
        if (!this.canPay(c)) return no(`Thiếu xu: cần ${xu(c)}`, `Not enough credits: need ${xu(c)}`);
        this.pay(c);
        this.feed = lv;
        this.feedUntil = t + FEED_SPAN;
        return { ok: true, msg: L(`Mua tin dự báo cấp ${lv} trong 10 phút (−${xu(c)} xu)`, `Forecast feed level ${lv} for 10 min (−${xu(c)} cr)`) };
      }
      case "purge": {
        if (!this.cfg.swarm) return no("Hoà bình: không có bầy", "Peaceful: no swarm");
        const n = this.swarm.nests.find((x) => x.id === o.nest && x.alive);
        if (!n) return no("Không có tổ này", "No such nest");
        if (this.purges.some((p) => p.nest === n.id)) return no("Đội đang tới tổ này", "A team is already on its way");
        if (!this.canPay(COST.purge)) return no(`Thiếu xu: cần ${xu(COST.purge)}`, `Not enough credits: need ${xu(COST.purge)}`);
        this.pay(COST.purge);
        this.purges.push({ nest: n.id, end: t + 60 * TPS });
        this.purges.sort((a, b) => a.end - b.end || a.nest - b.nest);
        return { ok: true, msg: L(`Đội ổn định lên đường tới tổ (${n.x}, ${n.y}) — 60 s`, `Stabilizer team heading to the nest at (${n.x}, ${n.y}) — 60 s`) };
      }
    }
    return no("?", "?");
  }

  // ───────────── đối thủ ─────────────

  private rivalDepRate(dep: number, t: number): number {
    const d = this.rt.gen.depositById(dep);
    if (!d) return 0;
    const s = this.rt.dep(dep);
    if (s.dry) return 0;
    const heat = this.cfg.hazards ? WeatherModel.drillFactor(this.weather.stateAt(this.rival.home.region, t)) : 1000;
    return Math.floor((this.rt.drillRate(d, s) * heat) / 1000);
  }
  private mineFor(dep: number, n: number): number {
    const d = this.rt.gen.depositById(dep);
    if (!d || n <= 0) return 0;
    const s = this.rt.dep(dep);
    if (s.dry) return 0;
    const k = Math.min(n, Math.max(0, d.R0 - s.mined));
    s.mined += k;
    this.rt.updateDeposit(dep);
    return k;
  }
  /** khảo sát / lấy mẫu của đối thủ tới hạn */
  private rivalOps(t: number) {
    const R = this.rival;
    if (!R.ops.length) return;
    const due = R.ops.filter((o) => o.end <= t);
    if (!due.length) return;
    R.ops = R.ops.filter((o) => o.end > t);
    const g = this.rt.gen;
    for (const o of due) {
      if (o.k === "scout") {
        if (!R.regions.includes(o.target)) R.regions.push(o.target);
        R.regions.sort((a, b) => a - b);
        for (const d of g.deposits(o.target % g.regions, Math.floor(o.target / g.regions))) {
          R.depItem.set(d.id, d.item);
          if (!R.samples.has(d.id)) R.samples.set(d.id, 1);
        }
      } else R.samples.set(o.target, Math.min(64, (R.samples.get(o.target) ?? 0) + 4));
    }
  }
  /** đe doạ bầy trừu tượng ở đảo nhà đối thủ (cùng luật cảnh báo trước) */
  private rivalThreat(t: number) {
    const R = this.rival;
    if (!this.cfg.swarm) return;
    if (t % NOISE_EPOCH === 0 && t >= this.cfg.grace) {
      const c = this.noise.C[this.noise.chunkOf(R.home.x, R.home.y)];
      R.threatAcc += Math.floor((Math.max(0, c - NEST_T0) * 1000) / NEST_DIV);
      const add = Math.floor(R.threatAcc / 1000);
      R.threatAcc -= add * 1000;
      R.threatB = Math.min(300, R.threatB + add);
      if (R.threatB >= 24 && t - R.threatLast >= this.cfg.waveGap) {
        const pts = Math.min(this.cfg.waveCap, Math.floor((R.threatB * this.cfg.nestFactor) / 1000));
        if (pts >= 4) {
          R.threatB -= pts;
          R.threatLast = t;
          const hit = t + this.H;
          const alert = this.alert({ kind: "rival", at: t, eta: hit, x: R.home.x, y: R.home.y, r: 32, dock: -1, seat: 2, obs: false, msg: L(`Bầy Vân Rỗng hướng về đảo ${R.name.vi} (${pts} điểm)`, `A Hollow Cloud swarm heads for ${R.name.en}'s island (${pts} pts)`) });
          this.rivalWaves.push({ at: t, hit, pts, alert });
        }
      }
    }
    for (const w of this.rivalWaves) {
      if (w.hit !== t) continue;
      const net = w.pts - 12 * R.count(FAC.TOWER, true, t);
      let k = Math.floor(net / 8);
      const order = R.facs.filter((f) => f.off <= t && f.t !== FAC.TOWER).sort((a, b) => (a.t === FAC.DRILL ? 0 : 1) - (b.t === FAC.DRILL ? 0 : 1) || a.id - b.id);
      for (const f of order) {
        if (k-- <= 0) break;
        f.off = t + 2400;
        this.loss({ tick: t, seat: 2, kind: "rival", x: R.home.x, y: R.home.y, alert: w.alert });
      }
    }
    this.rivalWaves = this.rivalWaves.filter((w) => w.hit > t);
  }

  /** quan sát theo quyền của đối thủ — CHỈ thông tin công khai + của chính phe (§7.3) */
  rivalObs(t = this.tick): RivalObs {
    const R = this.rival;
    const g = this.rt.gen;
    const wind = this.cfg.hazards ? WeatherModel.windFactor(this.weather.stateAt(R.home.region, t)) : 1000;
    const { S, D } = R.power(t, wind);
    const facs = [0, 1, 2, 3, 4, 5, 6].map((k) => R.count(k));
    const deps: RivalObs["deps"] = [];
    for (const reg of R.regions)
      for (const d of g.deposits(reg % g.regions, Math.floor(reg / g.regions))) {
        const n = R.samples.get(d.id) ?? 0;
        const sm = samplesOf(g.seed, d, n);
        const mean = (a: number[]) => (a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : 0);
        deps.push({ id: d.id, item: d.item, x: d.x, y: d.y, n, purity: mean(sm.purity), rate: mean(sm.rate), drills: R.facs.filter((f) => f.t === FAC.DRILL && f.dep === d.id).length, seen: R.seen.get(d.id) ?? 0 });
      }
    const near: number[] = [];
    const [hx, hy] = [R.home.rx, R.home.ry];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const rx = hx + dx;
        const ry = hy + dy;
        if ((dx || dy) && rx >= 0 && ry >= 0 && rx < g.regions && ry < g.regions && !R.regions.includes(ry * g.regions + rx)) near.push(ry * g.regions + rx);
      }
    near.sort((a, b) => a - b);
    // dự báo theo cấp tin đã mua, từ trạng thái ĐÃ XÁC NHẬN
    const eC = Math.floor((t + this.H) / W_EPOCH);
    const sC = this.weather.state(R.home.region, eC);
    const hz = R.feed >= 2 ? [1, 2, 4, 8, 16, 30] : R.feed >= 1 ? [1, 2, 4, 8] : [1];
    const pStorm = this.weather.forecast(sC, hz).map((p) => Math.round(p[WS.STORM] * 1000) / 1000);
    return {
      tick: t,
      cash: R.cash,
      inv: R.inv.slice(),
      facs,
      off: R.facs.filter((f) => f.off > t).length,
      build: R.build ? { t: R.build.t, done: R.build.done } : null,
      ops: R.ops.length,
      regions: R.regions.slice(),
      homeRegion: R.home.region,
      near,
      deps,
      S,
      D,
      mkt: MKT_ITEMS.map((item) => ({ item, last: this.last.get(item)?.p ?? 0, ref: this.ref(item), vol: this.last.get(item)?.vol ?? 0 })),
      tenders: this.tenders.filter((x) => x.close > t && x.open <= t).map((x) => ({ id: x.id, item: x.item, qty: x.qty, ceil: x.ceil, close: x.close, span: x.span })),
      myBids: this.bids.filter((b) => b.seat === SEAT.RIVAL).map((b) => b.tender),
      awards: this.awards.filter((a) => a.seat === SEAT.RIVAL && a.state === "open").map((a) => ({ tender: a.tender, item: a.item, qty: a.qty, got: a.got, due: a.due })),
      wxNow: this.weather.stateAt(R.home.region, t),
      pStorm,
      feed: R.feed,
      threat: this.rivalWaves.filter((w) => w.at <= t).length,
      noise: this.noise.C[this.noise.chunkOf(R.home.x, R.home.y)],
      goal: R.goal,
      goalSince: R.goalSince,
      handoff: !R.build,
    };
  }
  private rivalDecide(t: number) {
    const R = this.rival;
    if (R.bankrupt > t) return;
    const dec = decide(this.rivalObs(t), this.v, this.cfg.planNodes);
    if (dec.goal !== R.goal) {
      R.goal = dec.goal;
      R.goalSince = t;
      R.log.push({ tick: t, goal: dec.goal, reason: dec.reason, reveal: t + REVEAL });
      if (R.log.length > 32) R.log = R.log.slice(-24);
    }
    R.queue.push(...dec.intents);
  }
  /** áp ý định đã chốt (pha lệnh) — hạn mức 8 ý định / 100 tick; mọi ý định kiểm như thao tác của người chơi */
  private applyRivalIntents(t: number) {
    const R = this.rival;
    if (!R.queue.length) return;
    const win = Math.floor(t / 100);
    if (R.used[0] !== win) R.used = [win, 0];
    const g = this.rt.gen;
    while (R.queue.length) {
      const it = R.queue[0] as Intent;
      // chính sách giá không tính vào hạn mức (một cấu hình, không phải hành động)
      if (it.k !== "policy") {
        if (R.used[1] >= INTENT_BUDGET) break;
        R.used[1]++;
      }
      R.queue.shift();
      this.journal.push({ t, op: { rival: it } });
      if (this.journal.length > 4000) this.journal = this.journal.slice(-3000);
      switch (it.k) {
        case "build": {
          if (R.build || R.cash < FAC_COST[it.t]) break;
          if (it.t === FAC.DRILL) {
            const d = g.depositById(it.dep);
            if (!d || !R.regions.includes(d.ry * g.regions + d.rx) || this.rt.dep(d.id).dry) break;
          }
          R.cash -= FAC_COST[it.t];
          R.build = { t: it.t, dep: it.dep, done: t + FAC_BUILD[it.t] };
          break;
        }
        case "scout": {
          if (R.ops.length >= 2 || R.regions.includes(it.region) || it.region < 0 || it.region >= g.regions * g.regions) break;
          const rx = it.region % g.regions;
          const ry = Math.floor(it.region / g.regions);
          const d = Math.max(Math.abs(rx - R.home.rx), Math.abs(ry - R.home.ry));
          const cost = Math.round(((40 + 15 * d) * g.preset.survey) / 1000) * 10;
          if (R.cash < cost) break;
          R.cash -= cost;
          R.ops.push({ k: "scout", target: it.region, end: t + (20 + 10 * d) * TPS });
          break;
        }
        case "assay": {
          const d = g.depositById(it.dep);
          const cost = Math.round((25 * g.preset.survey) / 1000) * 10;
          if (!d || R.ops.length >= 2 || !R.regions.includes(d.ry * g.regions + d.rx) || R.cash < cost) break;
          R.cash -= cost;
          R.ops.push({ k: "assay", target: d.id, end: t + 30 * TPS });
          break;
        }
        case "bid": {
          const td = this.tenders.find((x) => x.id === it.tender);
          if (!td || t >= td.close || this.bids.some((b) => b.tender === td.id && b.seat === SEAT.RIVAL) || !(it.p >= 1 && it.p <= td.ceil)) break;
          const bond = bondOf(td);
          if (R.cash < bond) break;
          R.cash -= bond;
          this.bids.push({ tender: td.id, seat: SEAT.RIVAL, p: it.p, at: t, bond });
          break;
        }
        case "policy":
          R.floors[it.item] = it.floor;
          R.hold[it.item] = it.hold;
          break;
        case "buy":
          if (R.cash >= it.p * it.q) R.buys = [...R.buys.filter((b) => b.item !== it.item), { item: it.item, p: it.p, q: it.q }];
          break;
        case "feed": {
          const c = COST.feed[Math.max(1, Math.min(2, it.level))];
          if (R.feed >= it.level || R.cash < c) break;
          R.cash -= c;
          R.feed = it.level;
          R.feedUntil = t + FEED_SPAN;
          break;
        }
      }
    }
  }

  // ───────────── băm / lưu ─────────────

  hash(): number {
    let h = 2166136261 ^ B1_VERSION;
    const mix = (v: number) => (h = Math.imul(h ^ (v | 0), 16777619) >>> 0);
    mix(this.noise.hash());
    h = this.swarm.hash(h);
    h = this.rival.hash(h);
    [this.cash, this.sales, this.costs, this.session, this.lossN, this.nextAlert, this.feed, this.feedUntil].forEach(mix);
    this.stock.forEach(mix);
    for (const [e, r] of [...this.reg.entries()].sort((a, b) => a[0] - b[0])) [e, r.s, r.role, this.dmask.get(e) ?? 0].forEach(mix);
    for (const r of this.ruins) [r.x, r.y, r.p0].forEach(mix);
    for (const item of MKT_ITEMS) mix(this.ref(item));
    for (const a of this.awards) [a.tender, a.seat, a.got, a.due, a.state === "open" ? 0 : 1].forEach(mix);
    for (const b of this.bids) [b.tender, b.seat, b.p].forEach(mix);
    return h;
  }

  save(): B1Save {
    return {
      v: B1_VERSION,
      cash: [this.cash, this.sales, this.costs, this.legacy],
      noise: this.noise.save(),
      swarm: this.swarm.save(),
      rival: this.rival.save(),
      reg: [...this.reg.entries()].sort((a, b) => a[0] - b[0]).map(([e, r]) => [e, r.wx, r.wy, r.kind, r.p0, r.dir, r.role, r.s, r.max, this.dmask.get(e) ?? 0]),
      sent: [...this.sent.entries()].sort((a, b) => a[0] - b[0]).map(([e, k]) => `${e}|${k}`),
      ruins: this.ruins.map((r) => [r.id, r.x, r.y, r.p0, r.dir, r.tick]),
      gone: [...this.expectGone].sort((a, b) => a - b),
      place: [...this.expectPlace].sort(),
      applied: [this.applied.state, this.applied.wl, this.applied.flood ? 1 : 0, this.applied.dock[0] ? 1 : 0, this.applied.dock[1] ? 1 : 0, this.applied.wind, this.applied.drill],
      alerts: this.savedAlerts(),
      nextAlert: this.nextAlert,
      onset: [...this.onset.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, id]) => `${k}|${id}`),
      losses: this.losses.slice(-64).map((l) => ({ ...l })),
      lossN: this.lossN,
      lossP: this.lossP,
      stock: this.stock.slice(),
      acct: this.acct.map((a) => (a ? a.slice() : [])),
      floors: this.floors.slice(),
      hold: this.hold.map((x) => (x ? 1 : 0)),
      hist: MKT_ITEMS.map((i) => [i, ...(this.hist.get(i) ?? [])]),
      last: MKT_ITEMS.map((i) => [i, this.last.get(i)?.p ?? 0, this.last.get(i)?.vol ?? 0]),
      session: this.session,
      delivered: this.delivered.slice(),
      tenders: this.tenders.map((x) => ({ ...x })),
      bids: this.bids.map((x) => ({ ...x })),
      awards: this.awards.map((x) => ({ ...x })),
      policy: this.policy ? [this.policy.from, this.policy.to, this.policy.cap, this.policy.paid, this.policy.premium] : [],
      closedAt: this.closedAt.slice(),
      feed: [this.feed, this.feedUntil],
      purges: this.purges.map((p) => [p.nest, p.end]),
      brier: [this.brier.sum, this.brier.n],
      pendF: this.pendF.map(([e, p]) => [e, Math.round(p * 1e9)]),
      craft: packCraft(this.lastCraft, this.lastKind, this.sim.maxId),
      industry: this.industry.slice(),
      rw: this.rivalWaves.map((w) => [w.at, w.hit, w.pts, w.alert]),
    };
  }
  /** cảnh báo cần giữ trong bản lưu: 3 000 tick gần nhất + cảnh báo của đợt đang chạy (tối đa 60) */
  private savedAlerts(): B1Alert[] {
    const t = this.tick;
    const keep = new Set(this.swarm.activeWaves().map((w) => w.alert));
    for (const w of this.rivalWaves) keep.add(w.alert);
    return this.alerts.filter((a) => a.at >= t - 3000 || a.eta >= t || keep.has(a.id)).slice(-60).map((a) => ({ ...a }));
  }
  load(d: B1Save) {
    [this.cash, this.sales, this.costs, this.legacy] = d.cash;
    this.noise.load(d.noise);
    this.swarm.load(d.swarm);
    this.rival.load(d.rival);
    this.reg.clear();
    this.dmask.clear();
    for (const [e, wx, wy, kind, p0, dir, role, s, max, m] of d.reg) {
      this.reg.set(e, { wx, wy, kind, p0, dir, role, s, max });
      if (m) this.dmask.set(e, m);
    }
    this.sent = new Map(d.sent.map((s) => s.split("|")).map(([e, k]) => [Number(e), k] as [number, string]));
    this.ruins = d.ruins.map(([id, x, y, p0, dir, tick]) => ({ id, x, y, p0, dir, tick }));
    this.expectGone = new Set(d.gone);
    this.expectPlace = new Set(d.place);
    const a = d.applied;
    this.applied = { state: a[0] as WState, wl: a[1], flood: !!a[2], dock: [!!a[3], !!a[4]], wind: a[5], drill: a[6] };
    this.alerts = d.alerts.map((x) => ({ ...x }));
    this.nextAlert = d.nextAlert;
    this.onset = new Map(d.onset.map((s) => s.split("|")).map(([k, id]) => [k, Number(id)] as [string, number]));
    this.losses = d.losses.map((x) => ({ ...x }));
    this.lossN = d.lossN;
    this.lossP = d.lossP ?? 0;
    this.stock = d.stock.slice();
    this.acct = d.acct.map((x) => x.slice());
    this.floors = d.floors.slice();
    this.hold = d.hold.map((x) => !!x);
    this.hist = new Map(d.hist.map(([i, ...h]) => [i, h] as [number, number[]]).filter(([, h]) => h.length));
    this.last = new Map(d.last.map(([i, p, vol]) => [i, { p, vol }] as [number, { p: number; vol: number }]));
    this.session = d.session;
    this.delivered = d.delivered.slice();
    this.tenders = d.tenders.map((x) => ({ ...x }));
    this.bids = d.bids.map((x) => ({ ...x }));
    this.awards = d.awards.map((x) => ({ ...x }));
    this.policy = d.policy.length ? { from: d.policy[0], to: d.policy[1], cap: d.policy[2], paid: d.policy[3], premium: d.policy[4] } : null;
    this.closedAt = [d.closedAt[0], d.closedAt[1]];
    [this.feed, this.feedUntil] = d.feed;
    this.purges = d.purges.map(([nest, end]) => ({ nest, end }));
    this.brier = { sum: d.brier[0], n: d.brier[1] };
    this.pendF = d.pendF.map(([e, p]) => [e, p / 1e9]);
    const u = unpackCraft(d.craft);
    this.lastCraft = u.c;
    this.lastKind = u.k;
    this.industry = d.industry.slice();
    this.rivalWaves = d.rw.map(([at, hit, pts, alert]) => ({ at, hit, pts, alert }));
    this.hurt.clear();
    this.idxDirty = true;
  }

  /** chuyển bản lưu A2 (v1): thu nhập bán lẻ đã có giữ nguyên thành "legacy", bộ đếm giao đã tính hết (không bán lại) */
  migrateV1(legacyIncome: number) {
    this.legacy = legacyIncome;
    for (const d of this.rt.docks) {
      const a = (this.acct[d.label] = new Array(ITEM_COUNT).fill(0));
      for (let i = 1; i < ITEM_COUNT; i++) a[i] = this.sim.got[d.e * ITEM_COUNT + i];
    }
    this.rescan();
  }

  // ───────────── số liệu cho giao diện ─────────────

  view(): B1View {
    const t = this.tick;
    const f = this.rt.frame;
    const E = this.applied;
    const eC = Math.floor((t + this.H) / W_EPOCH);
    const sC = this.weather.state(this.homeRegion, eC);
    const hz = this.feed >= 2 ? [1, 2, 4, 8, 16, 30] : this.feed >= 1 ? [1, 2, 4, 8] : [1];
    const fc = this.weather.forecast(sC, hz).map((p, i) => ({ at: (eC + hz[i]) * W_EPOCH, p: p.map((x) => Math.round(x * 1000)) }));
    // mực nước dự kiến 10 phút tới: triều chính xác (hải đồ) + nước dâng của trạng thái đã xác nhận / kỳ vọng
    const wlCurve: number[] = [];
    for (let k = 0; k < 40; k++) {
      const tt = t + k * 15 * TPS;
      const s = tt <= t + this.H ? this.weather.stateAt(this.homeRegion, tt) : sC;
      wlCurve.push(this.weather.tide(tt) + this.weather.surgeOf(s));
    }
    const cx0 = Math.floor(f.x0 / CHUNK) - 4;
    const cy0 = Math.floor(f.y0 / CHUNK) - 4;
    const cw = Math.ceil(f.W / CHUNK) + 8;
    const ch = Math.ceil(f.H / CHUNK) + 8;
    const units: number[] = [];
    for (const u of this.swarm.units) {
      const def = UNIT_DEF[u.t];
      units.push(u.id, u.t, u.x, u.y, Math.round((100 * u.stab) / def.stab), u.st);
    }
    const R = this.rival;
    const rivalSeen = this.rt.scouted.has(R.home.region);
    const quote = this.cfg.hazards ? this.quote(t) : null;
    let repair = 0;
    for (const [, m] of this.dmask) if (m & JAM_BIT) repair += COST.repairDrill;
    for (const r of this.ruins) repair += r.p0 ? COST.repairTower : COST.repairPole;
    return {
      t,
      swarmOn: this.cfg.swarm,
      hazards: this.cfg.hazards,
      grace: this.cfg.grace === Infinity ? -1 : this.cfg.grace,
      minWarn: this.cfg.minWarn,
      H: this.H,
      wx: {
        state: this.weather.stateAt(this.homeRegion, t),
        wl: this.weather.tide(t) + this.weather.surgeOf(this.weather.stateAt(this.homeRegion, t)),
        tide: this.weather.tide(t),
        applied: { flood: E.flood, dock: [E.dock[0], E.dock[1]], wind: E.wind, drill: E.drill },
        confirmed: { at: eC * W_EPOCH, state: sC },
        fc,
        wlCurve,
        floodWl: 4,
        dockWl: [DOCK_WL + this.v.shelter[0], DOCK_WL + this.v.shelter[1]],
        brier: this.brier.n ? this.brier.sum / this.brier.n / 1e6 : -1,
        brierN: this.brier.n,
        feed: this.feed,
        feedUntil: this.feedUntil,
        pDock: this.feed >= 2 && quote ? Math.round(quote.p * 1000) : -1,
        quote: quote ? quote.premium : -1,
        policy: this.policy ? { to: this.policy.to, cap: this.policy.cap, paid: this.policy.paid } : null,
      },
      alerts: this.alerts.filter((a) => a.seat === 1 && (a.eta >= t - 30 * TPS || a.at >= t - 30 * TPS)).slice(-12),
      losses: this.lossP,
      noise: {
        cx0,
        cy0,
        w: cw,
        h: ch,
        C: this.noise.window(cx0, cy0, cw, ch),
        ter: this.noise.window(cx0, cy0, cw, ch).map((_, i) => {
          const x = cx0 + (i % cw);
          const y = cy0 + Math.floor(i / cw);
          return x < 0 || y < 0 || x >= this.noise.nc || y >= this.noise.nc ? 0 : this.noise.terrain(y * this.noise.nc + x);
        }),
        src: this.noise.window(cx0, cy0, cw, ch).map((_, i) => {
          const x = cx0 + (i % cw);
          const y = cy0 + Math.floor(i / cw);
          return x < 0 || y < 0 || x >= this.noise.nc || y >= this.noise.nc ? 0 : this.noise.lastSrc[y * this.noise.nc + x];
        }),
        total: this.noise.total(),
        ledger: [this.noise.sumSrc, this.noise.sumDiss, this.noise.sumAbsorb, this.noise.sumOver],
      },
      swarm: {
        evo: this.swarm.evo,
        nests: this.swarm.nests.filter((n) => n.alive).map((n) => ({ id: n.id, x: n.x, y: n.y, lvl: n.live > t ? -1 : Math.min(3, Math.floor(n.B / 75)), purging: this.purges.some((p) => p.nest === n.id) })),
        units,
        waves: this.swarm.activeWaves().map((w) => ({ id: w.id, st: w.st, depart: w.depart, tx: w.tx, ty: w.ty, n: w.comp.length })),
        towers: this.special.map((e) => [e, this.reg.get(e)!] as const).filter(([, r]) => r).map(([e, r]) => ({ x: r.wx, y: r.wy, kind: r.role === 2 ? 1 : 2, on: this.powerFrac(e) > 0, s: r.s, max: r.max })),
        damaged: [...new Set([...this.hurt, ...this.dmask.keys()])]
          .sort((a, b) => a - b)
          .slice(0, 200)
          .map((e) => [e, this.reg.get(e)] as const)
          .filter((x): x is readonly [number, Reg] => !!x[1])
          .map(([e, r]) => ({ x: r.wx, y: r.wy, s: r.s, max: r.max, off: this.dmask.get(e) ?? 0 })),
        ruins: this.ruins.map((r) => ({ x: r.x, y: r.y, p0: r.p0 })),
        repair,
        puffs: this.swarm.puffs.map(([x, y]) => [x, y]),
      },
      market: {
        session: this.session,
        next: (Math.floor(t / MARKET_PERIOD) + 1) * MARKET_PERIOD,
        items: MKT_ITEMS.map((item) => ({ item, last: this.last.get(item)?.p ?? 0, vol: this.last.get(item)?.vol ?? 0, ref: this.ref(item), ref0: REF0[item], stock: this.stock[item], floor: this.floors[item], hold: this.hold[item], hist: (this.hist.get(item) ?? []).slice(), mult: seasonMult(t, this.v.season, this.v.seasonPhase, this.v.demandAmp, item), sold: this.bulletin.get(item) ?? [0, 0] })),
        tenders: this.tenders.slice(-4).map((x) => ({ ...x, myBid: this.bids.find((b) => b.tender === x.id && b.seat === SEAT.PLAYER)?.p ?? 0, bond: bondOf(x) })),
        awards: this.awards.filter((a) => a.seat === SEAT.PLAYER || a.state !== "open").slice(-6),
        sales: this.sales,
      },
      rival: {
        name: R.name,
        home: [R.home.x, R.home.y],
        seen: rivalSeen,
        facs: rivalSeen ? [0, 1, 2, 3, 4, 5, 6].map((k) => R.count(k)) : null,
        sold: MKT_ITEMS.map((i) => R.sold[i]),
        won: this.awards.filter((a) => a.seat === SEAT.RIVAL).length,
        log: R.log.filter((l) => l.reveal <= t).slice(-6).map((l) => ({ tick: l.tick, goal: goalName[l.goal], reason: l.reason })),
        pending: R.log.filter((l) => l.reveal > t).length,
      },
      seed: { sheet: seedSheet(this.v) },
      frame: [f.x0, f.y0, f.W, f.H],
      units: this.swarm.units.length,
      cash: this.cash,
    };
  }
  /** giải mật biến seed (giáo viên / debrief) */
  reveal() {
    return seedReveal(this.v);
  }
}

export interface B1View {
  t: number;
  swarmOn: boolean;
  hazards: boolean;
  grace: number;
  minWarn: number;
  H: number;
  wx: {
    state: WState;
    wl: number;
    tide: number;
    applied: { flood: boolean; dock: boolean[]; wind: number; drill: number };
    confirmed: { at: number; state: WState };
    fc: { at: number; p: number[] }[];
    wlCurve: number[];
    floodWl: number;
    dockWl: number[];
    brier: number;
    brierN: number;
    feed: number;
    feedUntil: number;
    pDock: number;
    quote: number;
    policy: { to: number; cap: number; paid: number } | null;
  };
  alerts: B1Alert[];
  losses: number;
  noise: { cx0: number; cy0: number; w: number; h: number; C: number[]; ter: number[]; src: number[]; total: number; ledger: number[] };
  swarm: {
    evo: number;
    nests: { id: number; x: number; y: number; lvl: number; purging: boolean }[];
    units: number[];
    waves: { id: number; st: number; depart: number; tx: number; ty: number; n: number }[];
    towers: { x: number; y: number; kind: number; on: boolean; s: number; max: number }[];
    damaged: { x: number; y: number; s: number; max: number; off: number }[];
    ruins: { x: number; y: number; p0: number }[];
    repair: number;
    puffs: number[][];
  };
  market: {
    session: number;
    next: number;
    items: { item: number; last: number; vol: number; ref: number; ref0: number; stock: number; floor: number; hold: boolean; hist: number[]; mult: number; sold: [number, number] }[];
    tenders: (Tender & { myBid: number; bond: number })[];
    awards: Award[];
    sales: number;
  };
  rival: { name: L2; home: number[]; seen: boolean; facs: number[] | null; sold: number[]; won: number; log: { tick: number; goal: L2; reason: L2 }[]; pending: number };
  seed: { sheet: ReturnType<typeof seedSheet> };
  frame: number[];
  units: number;
  cash: number;
}

export interface B1Save {
  v: number;
  cash: number[];
  noise: ReturnType<NoiseField["save"]>;
  swarm: ReturnType<Swarm["save"]>;
  rival: ReturnType<Rival["save"]>;
  reg: number[][];
  sent: string[];
  ruins: number[][];
  gone: number[];
  place: string[];
  applied: number[];
  alerts: B1Alert[];
  nextAlert: number;
  onset: string[];
  losses: LossRec[];
  lossN: number;
  lossP?: number;
  stock: number[];
  acct: number[][];
  floors: number[];
  hold: number[];
  hist: number[][];
  last: number[][];
  session: number;
  delivered: number[];
  tenders: Tender[];
  bids: Bid[];
  awards: Award[];
  policy: number[];
  closedAt: number[];
  feed: number[];
  purges: number[][];
  brier: number[];
  pendF: number[][];
  craft: number[];
  industry: number[];
  rw: number[][];
}

function packCraft(c: Int32Array, k: Int8Array, n: number): number[] {
  const out: number[] = [];
  for (let e = 0; e < Math.min(n, c.length); e++) if (k[e]) out.push(e, k[e], c[e]);
  return out;
}
function unpackCraft(a: number[]): { c: Int32Array; k: Int8Array } {
  let n = 64;
  for (let i = 0; i < a.length; i += 3) n = Math.max(n, a[i] + 1);
  const c = new Int32Array(n);
  const k = new Int8Array(n);
  for (let i = 0; i + 2 < a.length; i += 3) {
    k[a[i]] = a[i + 1];
    c[a[i]] = a[i + 2];
  }
  return { c, k };
}

void hash4;
void REGION;
