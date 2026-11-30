/**
 * A3 · Hộp kính — thuật toán TOÁN dùng chung (RESEARCH_SCIENCE_CODEX.md §5.1), số nguyên / hữu tỉ, tất định:
 *  • M2a  rhythmPlan  — nhịp chung lcm, tỉ lệ số máy cân hai công đoạn, dòng dư
 *  • M3b  maxFlow / flowGraph — luồng cực đại = lát cắt cực tiểu trên đồ thị xưởng thật (Edmonds–Karp, thứ tự cạnh ổn định)
 *  • M4c  fitLine     — bình phương tối thiểu nguyên (BigInt), hệ số dốc hữu tỉ, phần dư
 *  • M6   pairedCompare — so hai biến thể theo cặp cùng seed: trung bình chênh lệch, độ lệch chuẩn, khoảng ~95 %
 */
import { BELT_FAST_SPEED, BELT_SPEED, GAP, INS, INS_SWING, KIND, RECIPES, TPS } from "../../defs";
import type { FactorySim } from "../../sim";
import { entPorts } from "../../ports";
import { gcd, lcm } from "../units";

// ═════════════ M2a · Bàn ghép nhịp ═════════════

export interface RhythmPlan {
  /** nhịp chung (tick) = lcm của hai chu kỳ mẻ */
  common: number;
  /** số mẻ mỗi máy trong một nhịp chung */
  perA: number;
  perB: number;
  /** tỉ lệ số máy nhỏ nhất a : b để cân (dòng ra A = dòng vào B) */
  a: number;
  b: number;
  /** với nA máy A: số máy B cần (làm tròn lên) và dòng dư (món / giờ, dương = thừa của A) */
  needB: number;
  surplusPerHour: number;
}
/**
 * A sinh `outA` món mỗi mẻ `tauA` tick; B tiêu `inB` món mỗi mẻ `tauB` tick. Dòng / máy (món / giờ): A = 72000·outA/τA, B = 72000·inB/τB.
 * Cân: nA·rA = nB·rB.
 */
export function rhythmPlan(tauA: number, outA: number, tauB: number, inB: number, nA = 1): RhythmPlan {
  const common = lcm(tauA, tauB);
  const H = TPS * 3600;
  // tỉ lệ nguyên: rA = outA/τA, rB = inB/τB → a/b = rB/rA = inB·τA / (outA·τB)
  const num = inB * tauA;
  const den = outA * tauB;
  const g = gcd(num, den);
  const rA = (H * outA) / tauA;
  const rB = (H * inB) / tauB;
  const needB = Math.ceil((nA * rA) / rB - 1e-9);
  return { common, perA: common / tauA, perB: common / tauB, a: num / g, b: den / g, needB, surplusPerHour: Math.round(nA * rA - needB * rB) };
}

// ═════════════ M3b · Luồng cực đại / lát cắt cực tiểu ═════════════

export const INF_CAP = 1e12;
export interface FlowGraph {
  n: number;
  /** cạnh: from, to, cap (song song: chỉ số lẻ = cạnh ngược) */
  from: number[];
  to: number[];
  cap: number[];
  adj: number[][];
}
export function newGraph(n: number): FlowGraph {
  return { n, from: [], to: [], cap: [], adj: Array.from({ length: n }, () => []) };
}
export function addEdge(g: FlowGraph, a: number, b: number, c: number): number {
  const i = g.from.length;
  g.from.push(a, b);
  g.to.push(b, a);
  g.cap.push(c, 0);
  g.adj[a].push(i);
  g.adj[b].push(i + 1);
  return i;
}
export interface FlowResult {
  value: number;
  /** dòng trên từng cạnh xuôi (theo chỉ số cạnh chẵn) */
  flow: number[];
  /** nút phía nguồn của lát cắt cực tiểu */
  sourceSide: Uint8Array;
  /** cạnh xuôi thuộc lát cắt (bão hoà, từ phía nguồn sang phía đích) */
  cut: number[];
}
/** Edmonds–Karp (BFS theo thứ tự cạnh đã thêm → kết quả ổn định) — số nguyên */
export function maxFlow(g: FlowGraph, s: number, t: number): FlowResult {
  const res = g.cap.slice();
  let value = 0;
  const prev = new Int32Array(g.n);
  for (;;) {
    prev.fill(-1);
    prev[s] = -2;
    const q = [s];
    for (let h = 0; h < q.length && prev[t] === -1; h++) {
      const u = q[h];
      for (const e of g.adj[u]) {
        const w = g.to[e];
        if (prev[w] === -1 && res[e] > 0) {
          prev[w] = e;
          q.push(w);
        }
      }
    }
    if (prev[t] === -1) break;
    let aug = INF_CAP;
    for (let w = t; w !== s; w = g.from[prev[w]]) aug = Math.min(aug, res[prev[w]]);
    for (let w = t; w !== s; w = g.from[prev[w]]) {
      res[prev[w]] -= aug;
      res[prev[w] ^ 1] += aug;
    }
    value += aug;
    if (value >= INF_CAP) break;
  }
  const side = new Uint8Array(g.n);
  const q = [s];
  side[s] = 1;
  for (let h = 0; h < q.length; h++)
    for (const e of g.adj[q[h]]) {
      const w = g.to[e];
      if (!side[w] && res[e] > 0) {
        side[w] = 1;
        q.push(w);
      }
    }
  const flow: number[] = [];
  const cut: number[] = [];
  for (let e = 0; e < g.cap.length; e += 2) {
    flow.push(g.cap[e] - res[e]);
    if (side[g.from[e]] && !side[g.to[e]] && g.cap[e] > 0) cut.push(e);
  }
  return { value, flow, sourceSide: side, cut };
}

export interface FactoryFlow {
  /** luồng cực đại nguồn → bến (món / giờ) */
  value: number;
  /** thực thể có "cạnh trong" thuộc lát cắt (nút thắt) — sắp theo id */
  bottlenecks: number[];
  /** có máy đổi tỉ lệ món (≠ 1:1) → ngoài miền mô hình một loại hàng */
  multi: boolean;
  /** trần mỗi nút (món / giờ) */
  capOf: Map<number, number>;
}

/** trần thông lượng của một thực thể (món / giờ) — đúng luật lõi: băng v·TPS·3600/GAP, máy 72000·ra/τ, tay 72000/(2·quay) */
export function nodeCap(sim: FactorySim, e: number): number {
  const k = sim.kind[e];
  const H = TPS * 3600;
  switch (k) {
    case KIND.BELT:
      return ((sim.ruleset === 2 && sim.p0[e] === 1 ? BELT_FAST_SPEED : BELT_SPEED) * H) / GAP;
    case KIND.TUNNEL:
    case KIND.BRIDGE:
      return (BELT_SPEED * H) / GAP;
    case KIND.SOURCE: {
      const sc = sim.ruleset === 2 && sim.p2[e] ? sim.scheds[sim.p2[e] - 1] : null;
      return sc ? Math.floor((sc.phases.length * H) / sc.period) : sim.p1[e];
    }
    case KIND.MACHINE: {
      const r = RECIPES[sim.p0[e]];
      return r ? Math.floor((H * r.outN) / r.ticks) : 0;
    }
    case KIND.INSERTER:
      return Math.floor(H / (2 * (INS_SWING[sim.p0[e]] ?? INS_SWING[INS.NORMAL])));
    case KIND.SPLIT:
    case KIND.CHEST:
    case KIND.SINK:
      return INF_CAP;
  }
  return 0;
}

/**
 * Đồ thị xưởng THẬT từ lõi: mỗi thực thể = (vào → ra) với cạnh trong = trần thông lượng; cạnh ngoài theo cổng (ports.ts) khi ô đích
 * nhận hướng đó; tay gắp: ô lấy → tay → ô thả; miệng hầm / cầu vào → miệng ra. Siêu nguồn → mọi nguồn; mọi bến → siêu đích.
 * Một loại hàng: máy 1:1 (ép, lắp) giữ nguyên số món; máy đổi tỉ lệ (dán, tách) → cờ `multi` (ngoài miền).
 */
export function flowGraph(sim: FactorySim): { g: FlowGraph; S: number; T: number; inner: Map<number, number>; multi: boolean; capOf: Map<number, number> } {
  sim.ensureTopo();
  const M = sim.maxId;
  const g = newGraph(2 * M + 2);
  const S = 2 * M;
  const T = 2 * M + 1;
  const inner = new Map<number, number>();
  const capOf = new Map<number, number>();
  let multi = false;
  const ent = (x: number, y: number) => (x >= 0 && y >= 0 && x < sim.W && y < sim.H ? sim.entAt(x, y) : -1);
  for (let e = 0; e < M; e++) {
    const k = sim.kind[e];
    if (!k || k === KIND.POLE || k === KIND.GEN) continue;
    const c = nodeCap(sim, e);
    capOf.set(e, c);
    inner.set(addEdge(g, 2 * e, 2 * e + 1, c), e);
    if (k === KIND.SOURCE) addEdge(g, S, 2 * e, INF_CAP);
    if (k === KIND.SINK) addEdge(g, 2 * e + 1, T, INF_CAP);
    if (k === KIND.MACHINE) {
      const r = RECIPES[sim.p0[e]];
      if (r && (r.inputs.length !== 1 || r.inputs[0][1] !== r.outN || r.out2)) multi = true;
    }
  }
  for (let e = 0; e < M; e++) {
    const k = sim.kind[e];
    if (!k || k === KIND.POLE || k === KIND.GEN || k === KIND.SINK) continue;
    const p = entPorts(sim, e);
    if (k === KIND.INSERTER) {
      if (sim.ruleset === 2 && !sim.insValid[e]) continue;
      const a = p.pick ? ent(p.pick.x, p.pick.y) : -1;
      const b = p.drop ? ent(p.drop.x, p.drop.y) : -1;
      if (a >= 0 && sim.kind[a] !== KIND.INSERTER) addEdge(g, 2 * a + 1, 2 * e, INF_CAP);
      if (b >= 0 && sim.kind[b] !== KIND.INSERTER) addEdge(g, 2 * e + 1, 2 * b, INF_CAP);
      continue;
    }
    if ((k === KIND.TUNNEL || k === KIND.BRIDGE) && p.role === "entry" && p.partner) {
      const b = ent(p.partner.x, p.partner.y);
      if (b >= 0) addEdge(g, 2 * e + 1, 2 * b, INF_CAP);
      continue;
    }
    for (const o of p.outs) {
      const t = ent(o.x, o.y);
      if (t < 0 || sim.kind[t] === KIND.INSERTER) continue;
      const tp = entPorts(sim, t);
      if (tp.inDirs.includes(o.dir)) addEdge(g, 2 * e + 1, 2 * t, INF_CAP);
    }
  }
  return { g, S, T, inner, multi, capOf };
}

export function factoryMaxFlow(sim: FactorySim): FactoryFlow {
  const { g, S, T, inner, multi, capOf } = flowGraph(sim);
  const r = maxFlow(g, S, T);
  const bottlenecks = r.cut
    .map((e) => inner.get(e))
    .filter((e): e is number => e !== undefined)
    .sort((a, b) => a - b);
  return { value: r.value, bottlenecks, multi, capOf };
}

// ═════════════ M4c · Bàn khớp đường cong (bình phương tối thiểu nguyên) ═════════════

export interface LineFit {
  n: number;
  /** hệ số dốc = num / den (hữu tỉ chính xác) */
  num: bigint;
  den: bigint;
  slope: number;
  intercept: number;
  /** tổng bình phương phần dư (số thực, trình bày) và R² */
  sse: number;
  r2: number;
}
/** y ≈ a + b x (xs, ys nguyên). den = n Σx² − (Σx)²; num = n Σxy − Σx Σy. */
export function fitLine(xs: readonly number[], ys: readonly number[]): LineFit | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  let sx = BigInt(0),
    sy = BigInt(0),
    sxx = BigInt(0),
    sxy = BigInt(0),
    syy = BigInt(0);
  for (let i = 0; i < n; i++) {
    const x = BigInt(xs[i]);
    const y = BigInt(ys[i]);
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
    syy += y * y;
  }
  const N = BigInt(n);
  const den = N * sxx - sx * sx;
  if (den === BigInt(0)) return null;
  const num = N * sxy - sx * sy;
  const slope = Number(num) / Number(den);
  const intercept = (Number(sy) - slope * Number(sx)) / n;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const e = ys[i] - (intercept + slope * xs[i]);
    sse += e * e;
  }
  const syyc = Number(N * syy - sy * sy) / n;
  const r2 = syyc > 0 ? 1 - sse / syyc : 1;
  return { n, num, den, slope, intercept, sse, r2 };
}

// ═════════════ M6 · Bàn thiết kế thí nghiệm (so cặp cùng seed) ═════════════

/** t₀.₉₇₅ theo bậc tự do 1..30 (bảng chuẩn), > 30 → 1,96 */
const T975 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
export interface Paired {
  n: number;
  /** Σ dᵢ (nguyên — dᵢ = bᵢ − aᵢ của cặp cùng seed) và trung bình */
  sum: number;
  mean: number;
  sd: number;
  /** khoảng ~95 % của trung bình chênh lệch (t-Student) */
  lo: number;
  hi: number;
}
export function pairedCompare(a: readonly number[], b: readonly number[]): Paired {
  const n = Math.min(a.length, b.length);
  const d: number[] = [];
  for (let i = 0; i < n; i++) d.push(b[i] - a[i]);
  const sum = d.reduce((s, x) => s + x, 0);
  const mean = n ? sum / n : 0;
  const v = n > 1 ? d.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) : 0;
  const sd = Math.sqrt(v);
  const t = n > 1 ? (T975[n - 2] ?? 1.96) : 0;
  const half = n > 1 ? (t * sd) / Math.sqrt(n) : 0;
  return { n, sum, mean, sd, lo: mean - half, hi: mean + half };
}
