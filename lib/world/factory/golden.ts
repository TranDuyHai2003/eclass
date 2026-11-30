/**
 * Fixture "phát lại vàng" (tests/world/fixtures/factory/*.json): bố cục đầu + nhật ký lệnh + băm mong đợi ở các mốc.
 * Là HỢP ĐỒNG cho mọi bản cài đặt lõi sau này (vd. Rust / WASM): cùng fixture → cùng băm ở mọi mốc.
 *
 * Dựng trạng thái đầu theo đúng thứ tự: địa hình (ô cấm xây, cao độ / cờ / dốc) → lịch → lệnh kịch bản → lệnh dựng (setup, theo thứ tự)
 * → món đặt sẵn (seed) → giới hạn công cụ. Rồi mỗi tick: đưa các lệnh nhật ký có `tick = tick hiện tại + 1` vào hàng đợi, chạy 1 tick.
 */
import type { Schedule, Command, LogEntry, SimOptions, ToolKey } from "./sim";
import { FactorySim } from "./sim";

export interface GoldenInit {
  W: number;
  H: number;
  ruleset?: 1 | 2;
  gridPower?: boolean;
  /** ô không xây được (land = 0) */
  blocked?: number[];
  /** địa hình bộ luật 2: [ô, cao độ, cờ TER, mặt nạ dốc] */
  terrain?: [number, number, number, number][];
  scheds?: Schedule[];
  script?: LogEntry[];
  setup: Command[];
  seeds?: [number, number, number, number][];
  limits?: Partial<Record<ToolKey, number>>;
}
export interface Golden {
  format: "factory-golden/1";
  name: string;
  note: string;
  ruleset: 1 | 2;
  init: GoldenInit;
  log: LogEntry[];
  checkpoints: { tick: number; hash: number }[];
  final: { tick: number; hash: number; itemsOnBelts: number; itemsInside: number; lost: number };
}

export function buildGolden(init: GoldenInit, opts: SimOptions = {}): FactorySim {
  const sim = new FactorySim(init.W, init.H, { ...opts, ruleset: init.ruleset ?? 1, gridPower: init.gridPower });
  for (const c of init.blocked ?? []) sim.setCellTerrain(c, { land: 0 });
  if (init.terrain?.length) {
    for (const [c, h, t, r] of init.terrain) sim.setCellTerrain(c, t & 1 ? { height: h, tflags: t, ramp: r, land: 0 } : { height: h, tflags: t, ramp: r });
    sim.computeEdges();
  }
  if (init.scheds) sim.setSchedules(init.scheds);
  if (init.script) sim.script = init.script.map((x) => ({ tick: x.tick, cmd: x.cmd }));
  for (const c of init.setup) sim.setup(c);
  for (const [x, y, item, o] of init.seeds ?? []) sim.seed(x, y, item, o);
  sim.limits = { ...(init.limits ?? {}) };
  return sim;
}

/** chạy tiếp `sim` theo nhật ký tới tick `until`; gọi `each` sau mỗi tick */
export function replayLog(sim: FactorySim, log: LogEntry[], until: number, each?: (sim: FactorySim) => void) {
  let i = 0;
  while (i < log.length && log[i].tick <= sim.tick) i++;
  while (sim.tick < until) {
    while (i < log.length && log[i].tick === sim.tick + 1) sim.enqueue(log[i++].cmd);
    sim.step();
    each?.(sim);
  }
}

/** chạy một fixture; trả mốc đầu tiên bị lệch (null = khớp hết) */
export function checkGolden(g: Golden, opts: SimOptions = {}): { tick: number; want: number; got: number } | null {
  const sim = buildGolden(g.init, opts);
  const cps = new Map(g.checkpoints.map((c) => [c.tick, c.hash]));
  let bad: { tick: number; want: number; got: number } | null = null;
  const at0 = cps.get(0);
  if (at0 !== undefined && sim.hash() !== at0) return { tick: 0, want: at0, got: sim.hash() };
  replayLog(sim, g.log, g.final.tick, (s) => {
    if (bad) return;
    const w = cps.get(s.tick);
    if (w !== undefined) {
      const h = s.hash();
      if (h !== w) bad = { tick: s.tick, want: w, got: h };
    }
  });
  if (!bad && sim.hash() !== g.final.hash) bad = { tick: sim.tick, want: g.final.hash, got: sim.hash() };
  return bad;
}
