/**
 * API NGHIÊN CỨU headless của lõi nhà máy (Giai đoạn 2 — B2; RESEARCH_ARCH_CODEX.md §7 "Runner, chấm và thi bot", §5 "Làm kernel TS
 * hôm nay để sau này port được"): `reset(seed, spec) / observe() / apply(actions) / step(n)` THUẦN — không DOM, không đồng hồ thật,
 * chạy được ở Node (CLI chạy lô `scripts/factory-run.mjs`, worker_threads) lẫn Web Worker.
 *
 *  • Tất định theo tick: hành động đưa vào bằng `apply` có hiệu lực ở ĐẦU tick kế tiếp (thao tác thế giới — khảo sát / nhận đơn / mở rộng
 *    — áp ngay ở biên tick đó, lệnh xây vào hàng đợi lõi của tick đó). Nhật ký ghi `[tick biên, hành động]`.
 *  • Gói chạy (`bundle()`): phiên bản API + lõi + bộ luật (băm bảng luật) + bộ sinh + kịch bản + seed + nhật ký + số tick + digest cuối
 *    → `replayBundle()` dựng lại từ đầu và phải ra CÙNG digest (tái lập ở máy khác).
 *  • Ngân sách: mỗi lần `observe` tốn đơn vị (1 + ô địa hình / 1 024 + thực thể / 256), `apply` 1 / hành động, `step` 1 / tick; khung địa
 *    hình mỗi lần ≤ 128² ô, ≤ 4 096 thực thể — bot không dùng quan sát như kênh lấy thêm tài nguyên mô phỏng (§7).
 */
import { ITEM_COUNT, KIND, RECIPES, ITEMS, SUB, GAP, BELT_SPEEDS, INS_REACH, INS_SWING, POWER_Q, POLE_LINK, POLE_SUPPLY, PAIR_MIN, PAIR_MAX, TPS, type Dir } from "../defs";
import { FactorySim, type CmdResult, type Command } from "../sim";
import { canonEncode, fnv64, simDigest } from "../canon";
import { LEVEL_BY_ID, makeSim } from "../levels";
import { ALL_BY_ID, buildSim, isLevel2, modOf, type Mode } from "../levels2";
import { makeStressSim } from "../stress";
import { WORLD_GEN_VERSION, type PresetId } from "../world/gen";
import { SandboxRuntime, worldSaveBytes, type WorldOp, type WorldStatsMsg } from "../world/runtime";
import type { Offer, Active } from "../world/contracts";

export const API_VERSION = "mn-api/1";
/** phiên bản lõi (đổi khi luật / thứ tự tick / băm đổi — gói chạy cũ cần lõi cũ) */
export const ENGINE_VERSION = "mn-core/2.2-b2";
/** băm bảng luật dữ liệu (công thức, món, hằng số băng / tay / điện / cặp) — gói chạy ghi lại, phát lại kiểm khớp */
export const RULES_HASH = fnv64(
  canonEncode({
    recipes: RECIPES.map((r) => ({ ...r })),
    items: Object.keys(ITEMS).length,
    sub: SUB,
    gap: GAP,
    belt: [...BELT_SPEEDS],
    ins: [[...INS_REACH], [...INS_SWING]],
    power: [POWER_Q, POLE_LINK, POLE_SUPPLY],
    pair: [PAIR_MIN, PAIR_MAX],
    tps: TPS,
  }),
);

export type ScenarioSpec =
  /** Thế giới mở (sandbox A2): seed = seed thế giới; `fullFrame` = khung cả thế giới (lõi theo trang, tiền đồn xa) */
  | { kind: "world"; size?: 2048 | 4096; preset?: PresetId; fullFrame?: boolean }
  /** màn có sẵn (1–12, "sandbox"); seed chỉ ghi lại */
  | { kind: "level"; level: string; mode?: Mode }
  /** thử tải (đo hiệu năng) */
  | { kind: "stress"; modules?: number; ruleset?: 1 | 2 };

export type Action = { a: "cmd"; cmd: Command } | { a: "world"; op: WorldOp };

export interface ObservationRequest {
  /** khung (ô, [x0, x1) × [y0, y1)) cho thực thể / địa hình; mặc định không trả thực thể */
  rect?: { x0: number; y0: number; x1: number; y1: number };
  entities?: boolean;
  /** địa hình của khung (≤ 128²): land, height, flags (TER + quặng), edge (bit hướng món qua được), occ (id thực thể, −1) */
  terrain?: boolean;
}
export interface Observation {
  api: string;
  tick: number;
  W: number;
  H: number;
  totals: { delivered: number[]; lost: number; itemsOnBelts: number; entities: number; energyJ: number };
  /** thực thể trong khung: [id, kind, dir, x, y, p0, p1, trạng thái, tiến độ ‰]… */
  ents?: number[];
  terrain?: { x0: number; y0: number; w: number; h: number; land: number[]; height: number[]; flags: number[]; edge: number[]; occ: number[] };
  world?: {
    seed: number;
    size: number;
    preset: string;
    /** khung trong thế giới: lệnh xây dùng toạ độ trong khung */
    frame: [number, number, number, number];
    credits: number;
    done: number;
    failed: number;
    tier: number;
    docks: { label: number; x: number; y: number; got: number[] }[];
    deposits: WorldStatsMsg["deposits"];
    offers: Offer[];
    active: Active[];
    scouted: number[];
    startRegion: [number, number];
  };
  /** đơn vị ngân sách đã dùng (tích luỹ) */
  cost: number;
}
export interface ApplyResult {
  /** kiểm trước (không đổi trạng thái): lệnh có hợp lệ ở trạng thái hiện tại không — kết quả thật ở `step` */
  checks: { ok: boolean; err?: string }[];
}
export interface StepResult {
  tick: number;
  /** kết quả từng lệnh xây có hiệu lực ở tick đầu tiên của lượt step này (theo thứ tự apply) */
  results: CmdResult[];
  /** kết quả thao tác thế giới (theo thứ tự apply) */
  world: { ok: boolean; msg?: string }[];
}
export interface RunBundle {
  format: "mn-run/1";
  api: string;
  engine: string;
  rules: string;
  gen: number;
  spec: ScenarioSpec;
  seed: number;
  log: [number, Action][];
  ticks: number;
  digest: string;
  /** điểm / số liệu tuỳ bot (không vào digest) */
  meta?: Record<string, unknown>;
}

const MAX_TERRAIN = 128 * 128;
const MAX_ENTS = 4096;

export class FactoryEnv {
  sim!: FactorySim;
  world: SandboxRuntime | null = null;
  spec!: ScenarioSpec;
  seed = 0;
  /** đơn vị ngân sách đã dùng: quan sát / hành động / tick */
  budget = { observe: 0, apply: 0, step: 0 };
  private pending: Action[] = [];
  private log: [number, Action][] = [];

  /** dựng kịch bản từ đầu (xoá nhật ký + ngân sách) */
  reset(seed: number, spec: ScenarioSpec): Observation {
    this.seed = seed >>> 0;
    this.spec = JSON.parse(JSON.stringify(spec)) as ScenarioSpec;
    this.world = null;
    this.pending = [];
    this.log = [];
    this.budget = { observe: 0, apply: 0, step: 0 };
    if (spec.kind === "world") {
      this.world = new SandboxRuntime({ seed: this.seed, size: spec.size ?? 2048, preset: spec.preset ?? "peace" }, { fullFrame: !!spec.fullFrame });
      this.sim = this.world.sim;
    } else if (spec.kind === "level") {
      const L = ALL_BY_ID[spec.level];
      if (!L) throw new Error(`api: không có màn "${spec.level}"`);
      this.sim = isLevel2(L) ? buildSim(L, modOf(L, spec.mode ?? "main")) : makeSim(L ?? LEVEL_BY_ID.first);
    } else this.sim = makeStressSim({ ruleset: spec.ruleset ?? 2, modules: Math.max(1, Math.min(6000, spec.modules ?? 150)) });
    this.sim.ensureTopo();
    return this.observe();
  }

  /** quan sát (thuần — không đổi trạng thái mô phỏng) */
  observe(req: ObservationRequest = {}): Observation {
    const sim = this.sim;
    let cost = 1;
    const delivered = new Array<number>(ITEM_COUNT).fill(0);
    let entities = 0;
    for (let e = 0; e < sim.maxId; e++) {
      if (!sim.kind[e]) continue;
      entities++;
      if (sim.kind[e] === KIND.SINK) for (let i = 0; i < ITEM_COUNT; i++) delivered[i] += sim.got[e * ITEM_COUNT + i];
    }
    const obs: Observation = {
      api: API_VERSION,
      tick: sim.tick,
      W: sim.W,
      H: sim.H,
      totals: { delivered, lost: sim.lost, itemsOnBelts: sim.itemsOnBelts(), entities, energyJ: sim.energyJ() },
      cost: 0,
    };
    const r = req.rect;
    if (r && (req.entities || req.terrain)) {
      const x0 = Math.max(0, Math.floor(r.x0));
      const y0 = Math.max(0, Math.floor(r.y0));
      const x1 = Math.min(sim.W, Math.ceil(r.x1));
      const y1 = Math.min(sim.H, Math.ceil(r.y1));
      const w = Math.max(0, x1 - x0);
      const h = Math.max(0, y1 - y0);
      if (req.entities) {
        const out: number[] = [];
        for (let e = 0; e < sim.maxId && out.length < MAX_ENTS * 9; e++) {
          if (!sim.kind[e] || sim.ex[e] < x0 || sim.ex[e] >= x1 || sim.ey[e] < y0 || sim.ey[e] >= y1) continue;
          const [st, pr] = sim.entState(e);
          out.push(e, sim.kind[e], sim.dir[e], sim.ex[e], sim.ey[e], sim.p0[e], sim.p1[e], st, Math.round(pr * 1000));
        }
        obs.ents = out;
        cost += out.length / 9 / 256;
      }
      if (req.terrain) {
        if (w * h > MAX_TERRAIN) throw new Error(`api: khung địa hình ${w}×${h} > ${MAX_TERRAIN} ô`);
        const t = { x0, y0, w, h, land: [] as number[], height: [] as number[], flags: [] as number[], edge: [] as number[], occ: [] as number[] };
        // lõi theo trang: cấp trang phủ khung (bộ đệm — không đổi trạng thái có nghĩa) để đọc địa hình thật
        for (let y = y0; y < y1 + 16; y += 16) for (let x = x0; x < x1 + 16; x += 16) sim.ensureAround(Math.min(x, x1 - 1), Math.min(y, y1 - 1), 16);
        for (let y = y0; y < y1; y++)
          for (let x = x0; x < x1; x++) {
            const i = sim.at(y * sim.W + x);
            t.land.push(sim.land[i]);
            t.height.push(sim.height[i]);
            t.flags.push(sim.tflags[i]);
            t.edge.push(sim.edge[i]);
            t.occ.push(sim.cell[i]);
          }
        obs.terrain = t;
        cost += (w * h) / 1024;
      }
    }
    if (this.world) {
      const s = this.world.stats();
      obs.world = {
        seed: s.seed,
        size: s.size,
        preset: s.preset,
        frame: [s.frame.x0, s.frame.y0, s.frame.W, s.frame.H],
        credits: s.credits,
        done: s.done,
        failed: s.failed,
        tier: s.tier,
        docks: s.docks,
        deposits: s.deposits,
        offers: s.offers,
        active: s.active,
        scouted: s.scouted,
        startRegion: s.startRegion,
      };
    }
    this.budget.observe += cost;
    obs.cost = this.budget.observe + this.budget.apply + this.budget.step;
    return obs;
  }

  /** đưa hành động vào hàng đợi (có hiệu lực ở đầu tick kế tiếp); trả kiểm trước từng hành động */
  apply(actions: Action[]): ApplyResult {
    const checks: ApplyResult["checks"] = [];
    for (const a of actions) {
      this.budget.apply++;
      if (a.a === "cmd") {
        let cmd = a.cmd;
        if (this.world) {
          const f = this.world.filterCmd(cmd);
          if ("err" in f) {
            checks.push({ ok: false, err: f.err });
            continue;
          }
          cmd = f.cmd;
        }
        const r = cmd.k === "batch" ? { ok: true } : this.sim.check(cmd);
        checks.push({ ok: r.ok, err: "err" in r ? r.err : undefined });
      } else checks.push({ ok: !!this.world, err: this.world ? undefined : "world" });
      this.pending.push(JSON.parse(JSON.stringify(a)) as Action);
    }
    return { checks };
  }

  /** chạy n tick (hành động đang chờ áp ở biên tick đầu) */
  step(n = 1): StepResult {
    const res: StepResult = { tick: this.sim.tick, results: [], world: [] };
    if (this.pending.length) {
      const t = this.sim.tick;
      for (const a of this.pending) {
        this.log.push([t, a]);
        const w = this.applyNow(a);
        if (w) res.world.push(w);
      }
      this.pending = [];
    }
    for (let i = 0; i < n; i++) {
      this.sim.step();
      this.world?.afterStep();
      if (this.world && this.world.sim !== this.sim) this.sim = this.world.sim;
      if (i === 0) res.results = this.sim.lastResults.slice();
    }
    this.budget.step += n;
    res.tick = this.sim.tick;
    return res;
  }

  /** áp một hành động ở biên tick (dùng chung cho chạy và phát lại) */
  private applyNow(a: Action): { ok: boolean; msg?: string } | null {
    if (a.a === "world") {
      if (!this.world) return { ok: false, msg: "world" };
      // mở rộng = dời khung qua ảnh chụp (không mang hàng đợi lệnh) → áp lệnh đang chờ bằng một tick trước, như vỏ chạy Worker
      if (a.op.op === "expand") {
        this.sim.step();
        this.world.afterStep();
      }
      const r = this.world.op(a.op);
      // mở rộng = dời khung → mô phỏng mới
      this.sim = this.world.sim;
      return { ok: r.ok, msg: r.msg?.en };
    }
    let cmd = a.cmd;
    if (this.world) {
      const f = this.world.filterCmd(cmd);
      if ("err" in f) return null;
      cmd = f.cmd;
    }
    this.sim.enqueue(cmd);
    return null;
  }

  /** digest trạng thái có nghĩa (lõi + thế giới, không thời gian thật) */
  digest(): string {
    if (this.world) return fnv64(worldSaveBytes({ ...this.world.toSave(), at: 0 }));
    return simDigest(this.sim);
  }

  /** gói chạy tái lập được */
  bundle(meta?: Record<string, unknown>): RunBundle {
    return {
      format: "mn-run/1",
      api: API_VERSION,
      engine: ENGINE_VERSION,
      rules: RULES_HASH,
      gen: WORLD_GEN_VERSION,
      spec: this.spec,
      seed: this.seed,
      log: this.log.map(([t, a]) => [t, a]),
      ticks: this.sim.tick,
      digest: this.digest(),
      ...(meta ? { meta } : {}),
    };
  }
}

/** phát lại gói chạy từ đầu → so digest (khác phiên bản lõi / luật / bộ sinh → không phát lại, báo lý do) */
export function replayBundle(b: RunBundle): { ok: boolean; digest: string; want: string; why?: string } {
  if (b.format !== "mn-run/1") return { ok: false, digest: "", want: b.digest, why: "format" };
  if (b.engine !== ENGINE_VERSION) return { ok: false, digest: "", want: b.digest, why: `engine ${b.engine} ≠ ${ENGINE_VERSION}` };
  if (b.rules !== RULES_HASH) return { ok: false, digest: "", want: b.digest, why: `rules ${b.rules} ≠ ${RULES_HASH}` };
  if (b.gen !== WORLD_GEN_VERSION) return { ok: false, digest: "", want: b.digest, why: `gen ${b.gen} ≠ ${WORLD_GEN_VERSION}` };
  const env = new FactoryEnv();
  env.reset(b.seed, b.spec);
  const L = b.log;
  let i = 0;
  while (env.sim.tick < b.ticks) {
    const batch: Action[] = [];
    while (i < L.length && L[i][0] === env.sim.tick) batch.push(L[i++][1]);
    if (i < L.length && L[i][0] < env.sim.tick) return { ok: false, digest: "", want: b.digest, why: `nhật ký lùi ở tick ${L[i][0]}` };
    if (batch.length) env.apply(batch);
    const next = i < L.length ? Math.min(L[i][0], b.ticks) : b.ticks;
    env.step(Math.max(1, next - env.sim.tick));
  }
  const d = env.digest();
  return { ok: d === b.digest, digest: d, want: b.digest };
}

/** hướng từ ô a sang ô kề b (bot / công cụ) */
export function dirTo(ax: number, ay: number, bx: number, by: number): Dir {
  return (bx > ax ? 0 : by > ay ? 1 : bx < ax ? 2 : 3) as Dir;
}
