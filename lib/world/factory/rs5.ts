/**
 * Bộ luật 5 (rs5 — cờ `rs5` trên bộ luật 2, Giai đoạn 3 · B5): TRẠM KINH TUYẾN — cửa phóng theo cửa sổ + bệ đón + bão từ (tuỳ chọn).
 * Mô hình: xem chú thích ở defs.ts ("bộ luật 5"). Số nguyên, tất định; mọi trạng thái nằm trong băm + ảnh chụp; bộ luật 1 / 2 / 3 / 4
 * không chạm tới mô-đun này (sim.x5 = null) → fixture vàng y nguyên.
 *
 * Pha rs5 chạy CUỐI tick (sau pha đoạn + rs3 + rs4), theo thứ tự:
 *   1. khoang tới hạn ĐÁP (thứ tự phóng) → vào hàng đợi bệ đón (bệ đã bị gỡ → hàng mất, `lost`);
 *   2. mỗi bệ đón (id tăng) xuất tối đa MỘT kiện ra ô trước (`sim.offer` — như kho);
 *   3. mỗi cửa phóng (id tăng) đúng tick cửa sổ: ngắm bệ đón → kiểm bão → kiểm sàn đáp → phóng n = min(phễu, N, chỗ trống) kiện.
 * Phễu nhận hàng qua `sim.offer` (băng / tay gắp / bộ chia đổ vào; không nhận từ mặt phóng). Cửa phóng không có lượt thực thể; phóng
 * xong đánh thức ô của nó (băng đang chờ phễu có chỗ) → ngủ = không ngủ.
 */
import { CATCH_CAP, CATCH_COOL, DX, DY, FLIGHT_TICKS, KIND, LAUNCH_SPEC, TPS, opposite } from "./defs";
import type { FactorySim } from "./sim";

/** vùng bão từ (ô, gồm hai mép) hoạt động trong [from, to) tick — khoang có đường bay cắt vùng thì hoãn */
export interface Rs5Fault {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  from: number;
  to: number;
}
/** tuỳ chọn bộ luật 5 của màn (cờ `true` = mặc định) */
export interface Rs5Opts {
  faults?: Rs5Fault[];
  /** dọn sàn đáp (tick) — mặc định CATCH_COOL */
  cool?: number;
}

/** lý do bỏ lỡ cửa sổ (thẻ công trình + chấm) */
export const MISS = { NONE: 0, EMPTY: 1, NOTARGET: 2, COLLIDE: 3, STORM: 4, FULL: 5 } as const;

interface Flight {
  /** id cửa phóng, ô bệ đón đích, tick phóng, tick đáp */
  from: number;
  to: number;
  t0: number;
  land: number;
  it: number[];
  born: number[];
}
interface Q {
  it: number[];
  born: number[];
}

export interface Rs5Snap {
  /** mỗi thực thể có hàng: [id, n, món…, tick xuất phát…] (phễu + bệ đón) */
  q: number[];
  /** mỗi khoang: [from, to, t0, land, n, món…, xuất phát…] */
  f: number[];
  /** mỗi cửa phóng: [id, tick phóng gần nhất, số kiện, tick bỏ lỡ gần nhất, lý do, số lần bỏ lỡ do sàn, do bão] */
  l: number[];
  cnt: [number, number, number, number, number, number];
  opts: Rs5Opts;
}

const SPEC = (tier: number) => LAUNCH_SPEC[tier ? 1 : 0];

export class Rs5 {
  faults: Rs5Fault[];
  cool: number;
  /** phễu cửa phóng / hàng đợi bệ đón (id thực thể → FIFO) */
  q = new Map<number, Q>();
  flights: Flight[] = [];
  /** cửa phóng → [tick phóng gần nhất, số kiện, tick bỏ lỡ gần nhất, lý do, bỏ lỡ do sàn, bỏ lỡ do bão] */
  info = new Map<number, number[]>();
  // ── số liệu (vào băm + ảnh chụp) ──
  launches = 0;
  sent = 0;
  landed = 0;
  /** cửa sổ bị hoãn vì sàn đáp bận / vì bão / bỏ trống (phễu rỗng hoặc chưa ngắm bệ) */
  collide = 0;
  storm = 0;
  idle = 0;
  constructor(o?: Rs5Opts | boolean) {
    const opts = typeof o === "object" ? o : {};
    this.faults = (opts.faults ?? []).map((f) => ({ ...f }));
    this.cool = opts.cool ?? CATCH_COOL;
  }
  opts(): Rs5Opts {
    return { faults: this.faults.map((f) => ({ ...f })), cool: this.cool };
  }
  /** tổng món đang nằm trong phễu / bệ đón / khoang (bảo toàn) */
  cargo() {
    let n = 0;
    for (const v of this.q.values()) n += v.it.length;
    for (const f of this.flights) n += f.it.length;
    return n;
  }
}

const qOf = (x: Rs5, e: number): Q => {
  let v = x.q.get(e);
  if (!v) {
    v = { it: [], born: [] };
    x.q.set(e, v);
  }
  return v;
};
const infoOf = (x: Rs5, e: number) => {
  let v = x.info.get(e);
  if (!v) {
    v = [-1, 0, -1, 0, 0, 0];
    x.info.set(e, v);
  }
  return v;
};

/** cửa sổ của cửa phóng e mở đúng tick t? (lịch tuyệt đối: (t − pha) chia hết cho chu kỳ) */
export function windowOpen(sim: FactorySim, e: number, t: number): boolean {
  const s = SPEC(sim.p0[e]);
  const P = s.period * TPS;
  const r = (t - sim.p1[e] * TPS) % P;
  return t > 0 && r === 0;
}
/** số tick tới cửa sổ kế (> t) */
export function nextWindow(sim: FactorySim, e: number, t: number): number {
  const P = SPEC(sim.p0[e]).period * TPS;
  const ph = sim.p1[e] * TPS;
  let r = (((ph - t) % P) + P) % P;
  if (r === 0) r = P;
  return r;
}

/** bệ đón đầu tiên trên đường bay của cửa phóng e (ô logic, −1 = không có trong tầm); khoảng cách ≥ 2 ô */
export function launchTarget(sim: FactorySim, e: number): number {
  const c = sim.cellOf(e);
  const d = sim.dir[e];
  const x0 = c % sim.W;
  const y0 = (c / sim.W) | 0;
  const R = SPEC(sim.p0[e]).range;
  for (let k = 2; k <= R; k++) {
    const x = x0 + DX[d] * k;
    const y = y0 + DY[d] * k;
    if (x < 0 || y < 0 || x >= sim.W || y >= sim.H) return -1;
    const t = y * sim.W + x;
    const f = sim.cell[sim.at(t)];
    if (f >= 0 && sim.kind[f] === KIND.CATCH) return t;
  }
  return -1;
}
/** đường bay a → b (thẳng theo trục) có cắt vùng bão đang hoạt động ở tick t không */
function stormOn(sim: FactorySim, a: number, b: number, t: number): boolean {
  const x = sim.x5!;
  if (!x.faults.length) return false;
  const ax = a % sim.W;
  const ay = (a / sim.W) | 0;
  const bx = b % sim.W;
  const by = (b / sim.W) | 0;
  const lx = Math.min(ax, bx);
  const hx = Math.max(ax, bx);
  const ly = Math.min(ay, by);
  const hy = Math.max(ay, by);
  for (const f of x.faults) if (t >= f.from && t < f.to && f.x0 <= hx && f.x1 >= lx && f.y0 <= hy && f.y1 >= ly) return true;
  return false;
}
/** vùng bão đang hoạt động ở tick t (hiển thị) */
export function activeStorms(sim: FactorySim, t = sim.tick): Rs5Fault[] {
  return sim.x5 ? sim.x5.faults.filter((f) => t >= f.from && t < f.to) : [];
}

// ───────────── vào / gỡ ─────────────

/** sim.offer → phễu cửa phóng (không nhận từ mặt phóng; tối đa một khoang) */
export function launchOffer(sim: FactorySim, e: number, d: number, item: number, bornT: number): boolean {
  if (d === opposite(sim.dir[e])) return false;
  const v = qOf(sim.x5!, e);
  if (v.it.length >= SPEC(sim.p0[e]).n) return false;
  v.it.push(item);
  v.born.push(sim.trace ? bornT : 0);
  return true;
}
/** phễu / bệ đón có món đang chờ ra (inputReady của chỗ gộp) */
export function rs5Ready(sim: FactorySim, e: number): boolean {
  return sim.kind[e] === KIND.CATCH && (sim.x5?.q.get(e)?.it.length ?? 0) > 0;
}
export function rs5Count(sim: FactorySim, e: number): number {
  return sim.x5?.q.get(e)?.it.length ?? 0;
}
/** gỡ cửa phóng / bệ đón: hàng trong đó mất (khoang đang bay tới bệ đã gỡ sẽ mất khi đáp) */
export function rs5Removed(sim: FactorySim, e: number) {
  const x = sim.x5!;
  const v = x.q.get(e);
  if (v) sim.lost += v.it.length;
  x.q.delete(e);
  x.info.delete(e);
}

// ───────────── pha tick ─────────────

export function rs5Tick(sim: FactorySim) {
  const x = sim.x5!;
  const T = sim.tick;
  // 1. đáp
  if (x.flights.length) {
    const keep: Flight[] = [];
    for (const f of x.flights) {
      if (f.land > T) {
        keep.push(f);
        continue;
      }
      const g = sim.cell[sim.at(f.to)];
      if (g >= 0 && sim.kind[g] === KIND.CATCH) {
        const v = qOf(x, g);
        for (let i = 0; i < f.it.length; i++) {
          v.it.push(f.it[i]);
          v.born.push(f.born[i]);
        }
        x.landed += f.it.length;
      } else sim.lost += f.it.length;
    }
    x.flights = keep;
  }
  // 2. bệ đón xuất ra ô trước + 3. cửa sổ phóng (id tăng)
  for (let e = 0; e < sim.maxId; e++) {
    const k = sim.kind[e];
    if (k === KIND.CATCH) {
      const v = x.q.get(e);
      if (!v || !v.it.length) continue;
      const t = sim.outCell(sim.cellOf(e), sim.dir[e]);
      if (t >= 0 && sim.offer(t, sim.dir[e], v.it[0], v.born[0], sim.dir[e] * 2)) {
        v.it.shift();
        v.born.shift();
        sim.crafts[e]++;
      }
      continue;
    }
    if (k !== KIND.LAUNCH || !windowOpen(sim, e, T)) continue;
    const inf = infoOf(x, e);
    const miss = (why: number) => {
      inf[2] = T;
      inf[3] = why;
      if (why === MISS.COLLIDE) {
        inf[4]++;
        x.collide++;
      } else if (why === MISS.STORM) {
        inf[5]++;
        x.storm++;
      } else x.idle++;
    };
    const hop = x.q.get(e);
    if (!hop || !hop.it.length) {
      miss(MISS.EMPTY);
      continue;
    }
    const tc = launchTarget(sim, e);
    if (tc < 0) {
      miss(MISS.NOTARGET);
      continue;
    }
    const c = sim.cellOf(e);
    if (stormOn(sim, c, tc, T)) {
      miss(MISS.STORM);
      continue;
    }
    const land = T + FLIGHT_TICKS;
    let inAir = 0;
    let clash = false;
    for (const f of x.flights) {
      if (f.to !== tc) continue;
      inAir += f.it.length;
      if (Math.abs(f.land - land) < x.cool) clash = true;
    }
    if (clash) {
      miss(MISS.COLLIDE);
      continue;
    }
    const g = sim.cell[sim.at(tc)];
    const free = CATCH_CAP - (x.q.get(g)?.it.length ?? 0) - inAir;
    const n = Math.min(hop.it.length, SPEC(sim.p0[e]).n, free);
    if (n <= 0) {
      miss(MISS.FULL);
      continue;
    }
    const it = hop.it.splice(0, n);
    const born = hop.born.splice(0, n);
    x.flights.push({ from: e, to: tc, t0: T, land, it, born });
    x.launches++;
    x.sent += n;
    inf[0] = T;
    inf[1] = n;
    inf[3] = MISS.NONE;
    sim.wakeCell(c);
  }
}

// ───────────── băm / ảnh chụp / số liệu ─────────────

export function rs5Hash(sim: FactorySim, mix: (v: number) => void) {
  const x = sim.x5!;
  mix(0x52533500);
  mix(x.cool);
  mix(x.faults.length);
  for (const f of x.faults) for (const v of [f.x0, f.y0, f.x1, f.y1, f.from, f.to]) mix(v);
  const ids = [...x.q.keys()].sort((a, b) => a - b);
  for (const e of ids) {
    const v = x.q.get(e)!;
    if (!v.it.length) continue;
    mix(e);
    mix(v.it.length);
    for (const i of v.it) mix(i);
    for (const b of v.born) mix(b);
  }
  mix(x.flights.length);
  for (const f of x.flights) {
    for (const v of [f.from, f.to, f.t0, f.land, f.it.length]) mix(v);
    for (const i of f.it) mix(i);
    for (const b of f.born) mix(b);
  }
  const ls = [...x.info.keys()].sort((a, b) => a - b);
  for (const e of ls) {
    mix(e);
    for (const v of x.info.get(e)!) mix(v);
  }
  for (const v of [x.launches, x.sent, x.landed, x.collide, x.storm, x.idle]) mix(v);
}

export function rs5Snap(sim: FactorySim): Rs5Snap {
  const x = sim.x5!;
  const q: number[] = [];
  for (const e of [...x.q.keys()].sort((a, b) => a - b)) {
    const v = x.q.get(e)!;
    if (v.it.length) q.push(e, v.it.length, ...v.it, ...v.born);
  }
  const f: number[] = [];
  for (const fl of x.flights) f.push(fl.from, fl.to, fl.t0, fl.land, fl.it.length, ...fl.it, ...fl.born);
  const l: number[] = [];
  for (const e of [...x.info.keys()].sort((a, b) => a - b)) l.push(e, ...x.info.get(e)!);
  return { q, f, l, cnt: [x.launches, x.sent, x.landed, x.collide, x.storm, x.idle], opts: x.opts() };
}

export function rs5Load(sim: FactorySim, s: Rs5Snap) {
  const x = sim.x5!;
  x.faults = (s.opts.faults ?? []).map((f) => ({ ...f }));
  x.cool = s.opts.cool ?? CATCH_COOL;
  x.q.clear();
  x.flights = [];
  x.info.clear();
  let i = 0;
  while (i < s.q.length) {
    const e = s.q[i];
    const n = s.q[i + 1];
    x.q.set(e, { it: s.q.slice(i + 2, i + 2 + n), born: s.q.slice(i + 2 + n, i + 2 + 2 * n) });
    i += 2 + 2 * n;
  }
  i = 0;
  while (i < s.f.length) {
    const [from, to, t0, land, n] = s.f.slice(i, i + 5);
    x.flights.push({ from, to, t0, land, it: s.f.slice(i + 5, i + 5 + n), born: s.f.slice(i + 5 + n, i + 5 + 2 * n) });
    i += 5 + 2 * n;
  }
  for (let j = 0; j + 7 <= s.l.length; j += 7) x.info.set(s.l[j], s.l.slice(j + 1, j + 7));
  [x.launches, x.sent, x.landed, x.collide, x.storm, x.idle] = s.cnt;
}

/** số liệu khung cho cảnh: mỗi cửa phóng LAUNCH_FRAME số, mỗi khoang FLIGHT_FRAME số, mỗi vùng bão 4 số */
export const LAUNCH_FRAME = 11;
export const FLIGHT_FRAME = 7;
/**
 * [số cửa phóng, số khoang, số vùng bão, …mỗi cửa [id, x, y, đích x, đích y (−1), phễu, N, tick tới cửa sổ, tick phóng gần nhất, tick
 * bỏ lỡ gần nhất, lý do], …mỗi khoang [x0, y0, x1, y1, t0, tick đáp, số kiện], …mỗi vùng bão đang / sắp (≤ 5 s) hoạt động [x0, y0, x1,
 * y1]] — cảnh vẽ khoang theo cung (t − t0) / (đáp − t0)
 */
export function rs5Frame(sim: FactorySim): Float32Array {
  const x = sim.x5!;
  const L: number[] = [];
  for (let e = 0; e < sim.maxId; e++) {
    if (sim.kind[e] !== KIND.LAUNCH) continue;
    const c = sim.cellOf(e);
    const tc = launchTarget(sim, e);
    const inf = x.info.get(e) ?? [-1, 0, -1, 0, 0, 0];
    L.push(e, c % sim.W, (c / sim.W) | 0, tc < 0 ? -1 : tc % sim.W, tc < 0 ? -1 : (tc / sim.W) | 0, x.q.get(e)?.it.length ?? 0, SPEC(sim.p0[e]).n, nextWindow(sim, e, sim.tick), inf[0], inf[2], inf[3]);
  }
  const F: number[] = [];
  for (const f of x.flights) {
    const a = sim.cellOf(f.from);
    F.push(a % sim.W, (a / sim.W) | 0, f.to % sim.W, (f.to / sim.W) | 0, f.t0, f.land, f.it.length);
  }
  const S: number[] = [];
  for (const f of x.faults) if (sim.tick + 5 * TPS >= f.from && sim.tick < f.to) S.push(f.x0, f.y0, f.x1, f.y1);
  const out = new Float32Array(3 + L.length + F.length + S.length);
  out[0] = L.length / LAUNCH_FRAME;
  out[1] = F.length / FLIGHT_FRAME;
  out[2] = S.length / 4;
  out.set(L, 3);
  out.set(F, 3 + L.length);
  out.set(S, 3 + L.length + F.length);
  return out;
}

/** số liệu tổng (thẻ công trình / HUD): khoang đã phóng, kiện đã chở / đã đáp, cửa sổ hoãn vì sàn / bão, bỏ trống; theo từng cửa phóng */
export function rs5Stats(sim: FactorySim) {
  const x = sim.x5!;
  const per: number[] = [];
  for (const [e, v] of [...x.info.entries()].sort((a, b) => a[0] - b[0])) per.push(e, v[1], v[4], v[5], v[3]);
  return { launches: x.launches, sent: x.sent, landed: x.landed, collide: x.collide, storm: x.storm, idle: x.idle, storming: activeStorms(sim).length > 0, per };
}
