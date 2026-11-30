/**
 * Chấm nhiều trục (RESEARCH_PHASE1_CODEX.md §1.6) — thuần, chạy trên chính lõi (Worker, test, máy chủ chấm lại).
 *  • Vật tư C (bảng costOf, công trình khoá không tính), mặt bằng F (ô bề mặt người chơi chiếm; cặp = 2 ô) + chẩn đoán: số ô ngầm /
 *    nhịp cầu, diện tích hình bao.
 *  • Thông lượng: đúng bến, đúng món, từng cửa sổ: n · 1200 / N; xét chỉ tiêu bằng cửa sổ THẤP NHẤT (không cộng bù giữa các bến).
 *  • Thời gian: T_first = từ tick nguồn đầu tiên phát tới lần giao hợp lệ đầu tiên; P50 / P95 đầu–cuối của nhóm món XUẤT PHÁT trong
 *    các cửa sổ đo (tick xuất phát truyền qua tay, kho, chia; mẻ ghép lấy tick sớm nhất của nguyên liệu) — cần `trace`.
 *  • Điện: công suất lắp, W cấp bình quân, J / món hợp lệ, tỷ lệ cấp thấp nhất của máy.
 *  • Thời gian rảnh: mỗi máy — chờ nguyên liệu / đầu ra đầy / mất điện / đang chạy (số tick trong phạm vi đo) + % công chuẩn;
 *    tay gắp — chờ món / giữ hàng / đang quay.
 *  • Giao thức: `coldRun` dựng LẠNH bản đồ khoá + bố cục chỉ gồm công trình (theo thứ tự ô, kèm cấu hình) rồi khởi động và đo các cửa
 *    sổ liên tiếp (mặc định 2 × 1200 tick) — không mang tồn thử, hàng trên tay, mẻ dở của lượt trước.
 */
import { ITEM_COUNT, KIND, LAT_MAX, N_REASON, POWER_Q, REASON, RECIPES, TPS, costOf, isPairKind } from "./defs";
import type { Command, FactorySim, SimOptions } from "./sim";
import { fluidStored } from "./rs3";

export interface GradeOpts {
  /** tick khởi động trước cửa sổ đầu */
  warm: number;
  /** số cửa sổ và độ dài mỗi cửa sổ (tick) */
  windows?: number;
  win?: number;
  /** bến tính hợp đồng: nhãn → món (0 = mọi món). Mặc định: mọi bến, món = món lọc của bến */
  targets?: { label: number; item: number }[];
  /** theo dõi thêm sau cửa sổ cuối để nhóm món kịp tới bến (tick, mặc định = một cửa sổ) */
  trackAfter?: number;
  /** lấy mẫu tồn (món trên băng + trong công trình) MỖI tick trong các cửa sổ → `inventory.peak` / `inventory.avg` (màn 7) */
  sampleStock?: boolean;
  /** bộ luật 3: đại lượng của màn đo MỖI tick trong các cửa sổ (vd. mức giếng %) → `probe.min / max / mean` */
  probe?: (sim: FactorySim) => number;
}
export interface SinkGrade {
  e: number;
  label: number;
  item: number;
  /** món / phút theo từng cửa sổ */
  perWindow: number[];
  minPerMin: number;
  count: number;
  /** vé trống TRONG các cửa sổ đo (bến theo vé) — không tính vé trống lúc khởi động */
  emptyTickets: number;
}
export interface MachineIdle {
  e: number;
  recipe: number;
  starved: number;
  outFull: number;
  noPower: number;
  working: number;
  /** % công chuẩn: công tích luỹ / (số tick · Q) */
  workPct: number;
  /** số mẻ xong trong các cửa sổ đo (bộ luật 3: nhiên liệu / món — lò đốt) */
  crafts: number;
}
export interface InserterIdle {
  e: number;
  wait: number;
  hold: number;
  swing: number;
  moves: number;
  /** số lần thả theo từng cửa sổ (công bằng giữa các tay — màn 4 biến thể sâu) */
  perWindow: number[];
}
export interface Grade {
  ruleset: number;
  start: number;
  ticks: number;
  cost: number;
  footprint: number;
  underground: number;
  bridgeSpan: number;
  bboxArea: number;
  sinks: SinkGrade[];
  /** chỉ tiêu thông lượng: cửa sổ thấp nhất của từng bến hợp đồng */
  minPerMin: number;
  tFirst: number | null;
  latency: { n: number; p50: number | null; p95: number | null; max: number | null };
  energyJ: number;
  avgW: number;
  jPerItem: number | null;
  installedW: number;
  minRate: number;
  idle: MachineIdle[];
  inserters: InserterIdle[];
  /**
   * tồn: đầu / cuối cửa sổ; `peak` / `avg` = món trong bãi (băng + công trình, GỒM hàng đang chạy) lúc nhiều nhất / trung bình;
   * `queuePeak` = chỗ CHỜ đỉnh = max_t (A(t − τ) − D(t)) với A phát lũy kế, D nhận lũy kế, τ = chuyến nhanh nhất nguồn → bến
   * (chênh lũy kế của hai đường cong sau khi trừ thời gian đi đường — đúng đại lượng của công thức max(A − D), màn 7)
   */
  inventory: { start: number; end: number; peak?: number; avg?: number; queuePeak?: number };
  lost: number;
  missedRelease: number;
  /** bộ luật 3: lưu chất trong các mạng đầu / cuối cửa sổ + đã xả ra trời trong cửa sổ (nhiên liệu tiêu thụ thật = đốt − Δtồn) + số lần mạch bật / tắt bơm, van */
  fluid?: { stored0: number; stored1: number; vent: number; toggles: number };
  /** `GradeOpts.probe` lấy mẫu mỗi tick trong các cửa sổ */
  probe?: { min: number; max: number; mean: number };
}

/** vật tư C, mặt bằng F và chẩn đoán của bố cục hiện tại (chỉ công trình người chơi — không khoá) */
export function costFootprint(sim: FactorySim) {
  let cost = 0;
  let footprint = 0;
  let underground = 0;
  let bridgeSpan = 0;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let e = 0; e < sim.maxId; e++) {
    const k = sim.kind[e];
    if (!k || sim.locked[e]) continue;
    cost += costOf(k, sim.p0[e]);
    footprint++;
    if (isPairKind(k) && sim.p0[e] === 0) {
      if (k === KIND.TUNNEL) underground += sim.p2[e] - 1;
      else bridgeSpan += sim.p2[e] - 1;
    }
    x0 = Math.min(x0, sim.ex[e]);
    y0 = Math.min(y0, sim.ey[e]);
    x1 = Math.max(x1, sim.ex[e]);
    y1 = Math.max(y1, sim.ey[e]);
  }
  return { cost, footprint, underground, bridgeSpan, bboxArea: footprint ? (x1 - x0 + 1) * (y1 - y0 + 1) : 0 };
}

/** bố cục chỉ gồm công trình người chơi, theo thứ tự ô, kèm cấu hình (cặp = một lệnh "pair" ở miệng vào) */
export function layoutCommands(sim: FactorySim): Command[] {
  const out: Command[] = [];
  // theo thứ tự ô = thực thể sắp theo ô (mỗi ô một thực thể) — O(thực thể), không quét lưới (lưới theo trang 4 096²)
  const ents: number[] = [];
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e]) ents.push(e);
  ents.sort((a, b) => sim.cellOf(a) - sim.cellOf(b));
  for (const e of ents) {
    if (sim.locked[e]) continue;
    const k = sim.kind[e];
    const x = sim.ex[e];
    const y = sim.ey[e];
    const dir = sim.dir[e] as 0 | 1 | 2 | 3;
    if (isPairKind(k)) {
      if (sim.p0[e] === 0) out.push({ k: "pair", x, y, kind: k as never, dir, len: sim.p2[e] });
      continue;
    }
    out.push({ k: "place", x, y, kind: k as never, dir, p0: sim.p0[e], p1: sim.p1[e], p2: sim.p2[e] });
  }
  return out;
}

function pct(h: Int32Array[], q: number): number | null {
  let n = 0;
  for (const a of h) for (let i = 0; i < a.length; i++) n += a[i];
  if (!n) return null;
  const want = Math.ceil(q * n);
  let acc = 0;
  for (let i = 0; i <= LAT_MAX; i++) {
    for (const a of h) acc += a[i];
    if (acc >= want) return i;
  }
  return LAT_MAX;
}

/** vé trống đã chốt của bến theo vé (+ vé hiện tại đã qua mà chưa dùng) */
function ticketEmpty(sim: FactorySim, e: number) {
  return sim.cnt2[e] + (sim.p2[e] && sim.tkPrev[e] >= 0 && sim.tkLast[e] !== sim.tkPrev[e] ? 1 : 0);
}

/** đo trên mô phỏng `sim` (thường là bản dựng lạnh): khởi động, các cửa sổ liên tiếp, theo dõi thêm cho nhóm độ trễ */
export function grade(sim: FactorySim, o: GradeOpts): Grade {
  const windows = o.windows ?? 2;
  const win = o.win ?? 20 * 60;
  sim.run(o.warm);
  const start = sim.tick;
  sim.latFrom = start;
  sim.latTo = start + windows * win;
  const sinks: number[] = [];
  for (let e = 0; e < sim.maxId; e++) {
    if (sim.kind[e] !== KIND.SINK) continue;
    if (o.targets && !o.targets.some((t) => t.label === sim.p1[e])) continue;
    sinks.push(e);
  }
  const itemOf = (e: number) => o.targets?.find((t) => t.label === sim.p1[e])?.item ?? sim.p0[e];
  const delivered = (e: number) => {
    const it = itemOf(e);
    if (it) return sim.got[e * ITEM_COUNT + it];
    let n = 0;
    for (let i = 1; i < ITEM_COUNT; i++) n += sim.got[e * ITEM_COUNT + i];
    return n;
  };
  const machines: number[] = [];
  const ins: number[] = [];
  for (let e = 0; e < sim.maxId; e++) {
    if (sim.kind[e] === KIND.MACHINE) machines.push(e);
    if (sim.kind[e] === KIND.INSERTER) ins.push(e);
  }
  const r0 = (e: number) => Array.from({ length: N_REASON }, (_, r) => sim.reasonTicks(e, r));
  const mBase = machines.map((e) => ({ r: r0(e), w: sim.workDone(e), n: sim.crafts[e] }));
  const iBase = ins.map((e) => ({ r: r0(e), m: sim.crafts[e] }));
  const j0 = sim.energyJ();
  const inv0 = sim.itemsOnBelts() + sim.itemsInside();
  const fl0 = sim.x3 ? { s: fluidStored(sim), v: sim.x3.fVent, t: sim.x3.toggles } : null;
  const lost0 = sim.lost;
  let missed0 = 0;
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] === KIND.SOURCE) missed0 += sim.cnt2[e];
  const perWin = sinks.map(() => [] as number[]);
  let prev = sinks.map(delivered);
  const count0 = prev.slice();
  const empty0 = sinks.map((e) => ticketEmpty(sim, e));
  const insWin = ins.map(() => [] as number[]);
  let insPrev = ins.map((e) => sim.crafts[e]);
  let peak = -1;
  let stockSum = 0;
  const srcs: number[] = [];
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] === KIND.SOURCE) srcs.push(e);
  // phát / nhận lũy kế (tuyệt đối từ tick 0) mỗi tick trong các cửa sổ → chỗ chờ đỉnh
  const cumA = o.sampleStock ? new Int32Array(windows * win) : null;
  const cumD = o.sampleStock ? new Int32Array(windows * win) : null;
  const pr = o.probe ? { min: Infinity, max: -Infinity, sum: 0, n: 0 } : null;
  for (let w = 0; w < windows; w++) {
    if (cumA && cumD)
      for (let t = 0; t < win; t++) {
        sim.step();
        const v = sim.itemsOnBelts() + sim.itemsInside();
        stockSum += v;
        if (v > peak) peak = v;
        let a = 0;
        for (const e of srcs) a += sim.crafts[e];
        let d = 0;
        for (const e of sinks) d += delivered(e);
        cumA[w * win + t] = a;
        cumD[w * win + t] = d;
      }
    else if (o.probe) {
      for (let t = 0; t < win; t++) {
        sim.step();
        const v = o.probe(sim);
        pr!.min = Math.min(pr!.min, v);
        pr!.max = Math.max(pr!.max, v);
        pr!.sum += v;
        pr!.n++;
      }
    } else sim.run(win);
    const now = sinks.map(delivered);
    for (let i = 0; i < sinks.length; i++) perWin[i].push(((now[i] - prev[i]) * TPS * 60) / win);
    prev = now;
    const ip = ins.map((e) => sim.crafts[e]);
    for (let i = 0; i < ins.length; i++) insWin[i].push(ip[i] - insPrev[i]);
    insPrev = ip;
  }
  const end = sim.tick;
  const ticks = end - start;
  const idle: MachineIdle[] = machines.map((e, i) => {
    const r = r0(e);
    const d = (k: number) => r[k] - mBase[i].r[k];
    return { e, recipe: sim.p0[e], starved: d(REASON.STARVED) + d(REASON.NONE), outFull: d(REASON.OUTFULL), noPower: d(REASON.NOPOWER), working: d(REASON.WORK), workPct: (sim.workDone(e) - mBase[i].w) / (ticks * POWER_Q), crafts: sim.crafts[e] - mBase[i].n };
  });
  const insIdle: InserterIdle[] = ins.map((e, i) => {
    const r = r0(e);
    const d = (k: number) => r[k] - iBase[i].r[k];
    return { e, wait: d(REASON.STARVED) + d(REASON.NONE), hold: d(REASON.OUTFULL), swing: d(REASON.WORK), moves: sim.crafts[e] - iBase[i].m, perWindow: insWin[i] };
  });
  const energyJ = sim.energyJ() - j0;
  const inv1 = sim.itemsOnBelts() + sim.itemsInside();
  const fluid = fl0 && sim.x3 ? { stored0: fl0.s, stored1: fluidStored(sim), vent: sim.x3.fVent - fl0.v, toggles: sim.x3.toggles - fl0.t } : undefined;
  const probe = pr ? { min: pr.min, max: pr.max, mean: pr.sum / Math.max(1, pr.n) } : undefined;
  let missed = 0;
  let installedW = 0;
  let firstSrc = Infinity;
  for (let e = 0; e < sim.maxId; e++) {
    if (sim.kind[e] === KIND.SOURCE) {
      missed += sim.cnt2[e];
      if (sim.firstAt[e] >= 0) firstSrc = Math.min(firstSrc, sim.firstAt[e]);
    }
    if (sim.kind[e] === KIND.GEN && sim.comp[e] >= 0) installedW += Math.max(0, sim.p0[e]);
  }
  const lost = sim.lost - lost0;
  const sinkGrades: SinkGrade[] = sinks.map((e, i) => ({
    e,
    label: sim.p1[e],
    item: itemOf(e),
    perWindow: perWin[i],
    minPerMin: Math.min(...perWin[i]),
    count: prev[i] - count0[i],
    emptyTickets: ticketEmpty(sim, e) - empty0[i],
  }));
  const validCount = sinkGrades.reduce((a, s) => a + s.count, 0);
  // theo dõi thêm cho nhóm độ trễ
  sim.run(o.trackAfter ?? win);
  let firstGot = Infinity;
  for (const e of sinks) if (sim.firstAt[e] >= 0) firstGot = Math.min(firstGot, sim.firstAt[e]);
  const hist = sinks.map((e) => sim.lat.get(e)).filter((h): h is Int32Array => !!h);
  let n = 0;
  let max: number | null = null;
  for (const h of hist)
    for (let i = 0; i <= LAT_MAX; i++)
      if (h[i]) {
        n += h[i];
        max = max === null ? i : Math.max(max, i);
      }
  // chỗ chờ đỉnh: τ = độ trễ nhỏ nhất đã ghi (chuyến không phải chờ ai)
  let queuePeak: number | undefined;
  if (cumA && cumD) {
    let tau = -1;
    for (const h of hist)
      for (let i = 0; i <= LAT_MAX; i++)
        if (h[i]) {
          if (tau < 0 || i < tau) tau = i;
          break;
        }
    if (tau >= 0 && tau < cumA.length) {
      queuePeak = 0;
      for (let t = tau; t < cumA.length; t++) queuePeak = Math.max(queuePeak, cumA[t - tau] - cumD[t]);
    }
  }
  let minRate = POWER_Q;
  for (const e of machines) minRate = Math.min(minRate, sim.wRate[e]);
  sim.latTo = 2147483647;
  return {
    ruleset: sim.ruleset,
    start,
    ticks,
    ...costFootprint(sim),
    sinks: sinkGrades,
    minPerMin: sinkGrades.length ? Math.min(...sinkGrades.map((s) => s.minPerMin)) : 0,
    tFirst: Number.isFinite(firstGot) && Number.isFinite(firstSrc) ? firstGot - firstSrc : null,
    latency: { n, p50: pct(hist, 0.5), p95: pct(hist, 0.95), max },
    energyJ,
    avgW: energyJ / (ticks / TPS),
    jPerItem: validCount ? energyJ / validCount : null,
    installedW,
    minRate: machines.length ? minRate : POWER_Q,
    idle,
    inserters: insIdle,
    inventory: o.sampleStock ? { start: inv0, end: inv1, peak, avg: stockSum / Math.max(1, ticks), ...(queuePeak !== undefined ? { queuePeak } : {}) } : { start: inv0, end: inv1 },
    lost,
    missedRelease: missed - missed0,
    ...(fluid ? { fluid } : {}),
    ...(probe ? { probe } : {}),
  };
}

/**
 * Chấm hợp đồng bằng lượt chạy LẠNH: `base(opts)` dựng bản đồ khoá của màn (địa hình, công trình khoá, lịch, biến thể), rồi đặt bố cục
 * (thường là `layoutCommands` của bản người chơi) theo thứ tự — mọi lệnh phải hợp lệ. Bật truy dấu để có độ trễ.
 */
export function coldRun(base: (o: SimOptions) => FactorySim, layout: Command[], o: GradeOpts): Grade {
  const sim = base({ trace: true });
  for (const c of layout) {
    const r = sim.setup(c);
    if (!r.ok) throw new Error(`bố cục không hợp lệ ở lệnh ${JSON.stringify(c)}: ${r.err}`);
  }
  return grade(sim, o);
}

/**
 * Dấu vân tay số đo của một lượt chấm (bộ luật 2): hai lượt chạy lạnh CÙNG bố cục trên CÙNG lõi cho cùng dấu. Máy chủ chấm lại
 * "chính thức" — nếu dấu khác dấu của máy người chơi thì hai bên đang chạy lõi / bố cục khác nhau (vd. máy chủ còn bản cũ), không
 * phải "chưa đạt" (chơi thử D · bug 1: "Đạt!" cạnh "CHÍNH THỨC · CHƯA ĐẠT").
 */
export function gradeKey(g: Grade | null | undefined, err?: string): string {
  if (!g) return `err:${err ?? "?"}`;
  const r = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? "-" : String(Math.round(v * 1000) / 1000));
  return [g.cost, g.footprint, r(g.tFirst), r(g.latency.p95), g.missedRelease, r(g.minRate), g.sinks.map((s) => `${s.label}:${s.count}:${s.perWindow.map(r).join("/")}`).join(","), r(g.inventory.peak)].join("|");
}

/** trạng thái nhãn "Chính thức" so với kết quả trên máy: chỉ XÁC NHẬN hay KHÔNG — không bao giờ là một kết luận đạt / trượt thứ hai */
export type OfficialStatus = "none" | "pending" | "err" | "ok" | "differs";
export function officialStatus(o: null | { pending?: boolean; err?: string; key?: string }, localKey: string | null): OfficialStatus {
  if (!o) return "none";
  if (o.pending) return "pending";
  if (o.err || !o.key) return "err";
  if (localKey === null) return "pending";
  return o.key === localKey ? "ok" : "differs";
}

/** phụ tải lắp đặt (W) của các máy */
export function installedLoad(sim: FactorySim) {
  let w = 0;
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] === KIND.MACHINE) w += RECIPES[sim.p0[e]]?.watts ?? 0;
  return w;
}
