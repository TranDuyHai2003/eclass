/**
 * Thung lũng Hàm số — vòng chơi "Nắn dốc · Thả ván" (docs/ai-reviews/function-valley/PLAN.md).
 * Học sinh kéo HAI điểm dừng (nơi f′ = 0) → đường ray bậc ba duy nhất; bấm Thả → người lướt trượt theo độ dốc thật
 * (trọng lực chiếu lên tiếp tuyến + ma sát nhẹ). Thuần, tất định: cùng màn + cùng tay cầm → cùng kết quả (máy chủ chạy lại được).
 */
import { criticalPoints, f, fp, minMaxOnInterval, type Cubic } from "./cubic";

export interface Pt {
  x: number;
  y: number;
}
export type HandleId = "A" | "B";
export interface Handles {
  A: Pt;
  B: Pt;
}

/** Ngọc: thường · "up" chỉ nhặt được nơi đường ray đi lên (f′ > 0) · "down" nơi đi xuống (f′ < 0) */
export interface Gem {
  x: number;
  y: number;
  kind?: "up" | "down";
  /** ngọc thưởng (sao thứ 2) — không bắt buộc để qua màn */
  bonus?: boolean;
}

export interface Level {
  id: string;
  chapter: 1 | 2 | 3;
  /** tên ngắn (vi / en) */
  name: { vi: string; en: string };
  /** mục tiêu một dòng */
  goal: { vi: string; en: string };
  /** đoạn có đường ray [xa; xb] */
  xa: number;
  xb: number;
  /** trần mây gai / mặt nước — chạm là hỏng (GTLN / GTNN trên đoạn) */
  ceil: number;
  floor: number;
  /** đà xuất phát (đơn vị / giây, sang phải) */
  v0: number;
  win: { kind: "reach" } | { kind: "rest"; x: number };
  gems: Gem[];
  /** ván không leo dốc được: chạm đoạn f′ > 0 là gãy ván */
  noUphill?: boolean;
  /** cổng chỉ mở khi đường ray nằm ngang tại x này */
  flatGate?: number;
  start: Handles;
  lock?: HandleId[];
  /** cho phép chập hai tay cầm (cùng x) → thềm phẳng f′ = 3M(x − p)², hệ số M */
  merge?: number;
  /** vùng kéo tay cầm */
  box: { x0: number; x1: number; y0: number; y1: number };
  /** một lời giải (kiểm thử) */
  solution: Handles;
}

export const GRID = 0.5;
export const G = 6;
const FRICTION = 0.06;
const SETTLE_FRICTION = 2.6;
export const DT = 1 / 120;
const MAX_T = 24;
export const GEM_TOL = 0.36;
export const NEST_TOL = 0.3;
const FLAT_EPS = 1e-6;

export const snap = (v: number, g = GRID) => Math.round(v / g) * g;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Hàm bậc ba có đúng hai điểm dừng (x1; y1), (x2; y2): f′ = 3m(x − x1)(x − x2), ∫ từ x1 tới x2 của f′ = −m(x2 − x1)³/2 = y2 − y1.
 * y1 = y2 → đường thẳng nằm ngang. x1 = x2 → thềm phẳng (cần hệ số `merge`), không thì null.
 */
export function cubicFromHandles(h: Handles, merge?: number): Cubic | null {
  const [p, q] = h.A.x <= h.B.x ? [h.A, h.B] : [h.B, h.A];
  const w = q.x - p.x;
  if (Math.abs(w) < 1e-9) {
    if (merge === undefined) return null;
    // f = M(x − p)³ + y
    const M = merge;
    const c = p.x;
    return { a: M, b: -3 * M * c, c: 3 * M * c * c, d: -M * c * c * c + p.y };
  }
  const m = (-2 * (q.y - p.y)) / (w * w * w);
  const a = m;
  const b = (-3 * m * (p.x + q.x)) / 2;
  const c = 3 * m * p.x * q.x;
  const base = ((a * p.x + b) * p.x + c) * p.x;
  return { a, b, c, d: p.y - base };
}

/** Kẹp tay cầm vào vùng kéo + lưới 0,5; không cho chập khi màn không có `merge` */
export function placeHandle(level: Level, h: Handles, id: HandleId, to: Pt): Handles {
  const other = id === "A" ? h.B : h.A;
  let x = clamp(snap(to.x), level.box.x0, level.box.x1);
  let y = clamp(snap(to.y), level.box.y0, level.box.y1);
  if (Math.abs(x - other.x) < 1e-9) {
    if (level.merge === undefined) {
      // nhích ra khỏi tay cầm kia về phía con trỏ
      x = to.x >= other.x ? other.x + GRID : other.x - GRID;
      if (x > level.box.x1 || x < level.box.x0) x = to.x >= other.x ? other.x - GRID : other.x + GRID;
    } else y = other.y; // chập: hai điểm trùng nhau
  }
  if (Math.abs(x - other.x) > 1e-9 && Math.abs(y - other.y) < 1e-9) {
    // hai điểm dừng của hàm bậc ba luôn khác độ cao → nhích theo hướng con trỏ
    y = to.y >= other.y ? other.y + GRID : other.y - GRID;
    if (y > level.box.y1 || y < level.box.y0) y = to.y >= other.y ? other.y - GRID : other.y + GRID;
  }
  return { ...h, [id]: { x, y } } as Handles;
}

export type FailKind = "back" | "crash-ceil" | "crash-floor" | "uphill" | "gate" | "overshoot" | "wrong-nest" | "missing-gems" | "stuck";
export interface RunEvent {
  t: number;
  x: number;
  kind: "gem" | "gem-miss" | "turn" | "gate" | "flat";
  i?: number;
}
export interface RunResult {
  ok: boolean;
  fail?: { kind: FailKind; x: number };
  /** chỗ dừng (nếu nằm yên trong một đáy) */
  rest?: number;
  events: RunEvent[];
  gems: boolean[];
  /** mẫu 30 Hz: [t, x, v] */
  trace: [number, number, number][];
  /** đỉnh cao nhất có thể leo tới = độ cao xuất phát + v0²/(2g) */
  energyY: number;
  duration: number;
  /** lúc bị kẹt trong một đáy (từ đây tua nhanh phần dao động tắt dần) */
  trapAt?: number;
}

/** Mức đà: người lướt không bao giờ lên cao hơn đường này (ma sát chỉ làm thấp đi) */
export const energyLine = (level: Level, k: Cubic) => f(k, level.xa) + (level.v0 * level.v0) / (2 * G);

/** Giá trị nhỏ nhất của f trên [lo; hi] (đạt tại điểm cực tiểu hoặc đầu mút) */
function argminOn(k: Cubic, lo: number, hi: number) {
  const xs = [lo, hi];
  const cp = criticalPoints(k);
  if (cp.kind === "two") xs.push(cp.x1, cp.x2);
  let best = lo;
  for (const x of xs) if (x >= lo && x <= hi && f(k, x) < f(k, best)) best = x;
  return best;
}

/** Đường ray chạm mây gai (GTLN > trần) hoặc chìm (GTNN < mặt nước) trên đoạn → chỗ hỏng đầu tiên */
export function railBreak(level: Level, k: Cubic): { kind: "crash-ceil" | "crash-floor"; x: number } | null {
  const mm = minMaxOnInterval(k, level.xa, level.xb);
  if (mm.max.y > level.ceil + 1e-9) return { kind: "crash-ceil", x: mm.max.x };
  if (mm.min.y < level.floor - 1e-9) return { kind: "crash-floor", x: mm.min.x };
  return null;
}

/** Từ x0 đi theo hướng dir: chỗ đầu tiên f ≥ h (tường chắn) trước khi ra khỏi [xa; xb], không có → null */
function barrier(k: Cubic, x0: number, dir: 1 | -1, h: number, xa: number, xb: number): number | null {
  for (let x = x0 + dir * 0.02; x > xa && x < xb; x += dir * 0.01) if (f(k, x) >= h) return x;
  return null;
}

/** Chạy mô phỏng (bước cố định 1/120 s) — cùng đầu vào cho cùng kết quả */
export function simulate(level: Level, h: Handles): RunResult {
  const k = cubicFromHandles(h, level.merge);
  const events: RunEvent[] = [];
  const gems = level.gems.map(() => false);
  const trace: [number, number, number][] = [];
  const energyY = k ? energyLine(level, k) : 0;
  if (!k) return { ok: false, fail: { kind: "stuck", x: level.xa }, events, gems, trace, energyY, duration: 0 };
  // dây gai / mặt nước quấn cả đoạn: GTLN, GTNN trên [xa; xb] (kể cả hai đầu mút) phải nằm giữa trần và mặt nước
  const bad = railBreak(level, k);
  if (bad) return { ok: false, fail: bad, events, gems, trace: [[0, level.xa, 0]], energyY, duration: 0 };
  let x = level.xa;
  let v = level.v0;
  let t = 0;
  const turns: { x: number; dir: 1 | -1 }[] = [];
  let trapped: { lo: number; hi: number; at: number } | null = null;
  let trapAt: number | undefined;
  let gatePassed = level.flatGate === undefined;
  let fail: RunResult["fail"];
  let rest: number | undefined;
  let step = 0;
  const done = (r: Partial<RunResult>): RunResult => {
    trace.push([t, x, v]);
    return { ok: false, events, gems, trace, energyY, duration: t, trapAt, ...r };
  };
  while (t < MAX_T) {
    if (step++ % 4 === 0) trace.push([+t.toFixed(4), x, v]);
    const s = fp(k, x);
    const n = Math.sqrt(1 + s * s);
    const kf = trapped ? SETTLE_FRICTION : FRICTION;
    const vNew = v + (-G * (s / n) - kf * v) * DT;
    const x0 = x;
    x = x + (vNew / Math.sqrt(1 + fp(k, x) ** 2)) * DT;
    // đổi chiều
    if (Math.sign(vNew) !== Math.sign(v) && v !== 0) {
      const dir = (vNew < 0 ? -1 : 1) as 1 | -1; // -1: vừa quay lại sau khi đi sang phải
      turns.push({ x: x0, dir });
      events.push({ t, x: x0, kind: "turn" });
      if (turns.length > 6) turns.shift();
      // quay đầu ở độ cao h: năng lượng chỉ giảm → không bao giờ lên lại tới h. Đi ngược lại mà gặp chỗ cao ≥ h trước khi
      // ra khỏi đoạn → kẹt vĩnh viễn trong một đáy
      if (!trapped) {
        const wall = barrier(k, x0, dir, f(k, x0), level.xa, level.xb);
        if (wall !== null) trapAt = t;
        if (wall !== null) trapped = { lo: Math.min(x0, wall), hi: Math.max(x0, wall), at: argminOn(k, Math.min(x0, wall), Math.max(x0, wall)) };
      }
    }
    v = vNew;
    t += DT;
    const y = f(k, x);
    // ngọc + cổng: khi đi qua hoành độ
    level.gems.forEach((g, i) => {
      if (gems[i]) return;
      if ((x0 - g.x) * (x - g.x) > 0 && x !== g.x) return;
      const onTrack = Math.abs(f(k, g.x) - g.y) <= GEM_TOL;
      const slope = fp(k, g.x);
      const signOk = !g.kind || (g.kind === "up" ? slope > FLAT_EPS : slope < -FLAT_EPS);
      if (onTrack && signOk) {
        gems[i] = true;
        events.push({ t, x: g.x, kind: "gem", i });
      } else if (onTrack) events.push({ t, x: g.x, kind: "gem-miss", i });
    });
    if (!gatePassed && level.flatGate !== undefined && (x0 - level.flatGate) * (x - level.flatGate) <= 0) {
      if (Math.abs(fp(k, level.flatGate)) > 1e-6) {
        x = level.flatGate;
        return done({ fail: { kind: "gate", x } });
      }
      gatePassed = true;
      events.push({ t, x: level.flatGate, kind: "gate" });
    }
    if (y > level.ceil) return done({ fail: { kind: "crash-ceil", x } });
    if (y < level.floor) return done({ fail: { kind: "crash-floor", x } });
    if (level.noUphill && fp(k, x) > 1e-6 && v > 0) return done({ fail: { kind: "uphill", x } });
    if (x <= level.xa && v < 0) {
      x = level.xa;
      return done({ fail: { kind: "back", x } });
    }
    if (x >= level.xb) {
      x = level.xb;
      if (level.win.kind !== "reach") return done({ fail: { kind: "overshoot", x } });
      const missing = level.gems.some((g, i) => !g.bonus && !gems[i]);
      if (missing || !gatePassed) return done({ fail: { kind: "missing-gems", x } });
      return done({ ok: true });
    }
    if (trapped && Math.abs(v) < 0.04 && Math.abs(x - trapped.at) < 0.05) {
      rest = trapped.at;
      x = rest;
      v = 0;
      break;
    }
  }
  if (rest === undefined) return done({ fail: { kind: "stuck", x } });
  if (level.win.kind !== "rest") return done({ rest, fail: { kind: "stuck", x } });
  if (Math.abs(rest - level.win.x) > NEST_TOL) return done({ rest, fail: { kind: "wrong-nest", x } });
  const missing = level.gems.some((g, i) => !g.bonus && !gems[i]);
  if (missing) return done({ rest, fail: { kind: "missing-gems", x } });
  return done({ ok: true, rest });
}

/** Vị trí người lướt tại thời điểm t (nội suy vết mô phỏng) */
export function traceAt(trace: RunResult["trace"], t: number): { x: number; v: number } {
  if (!trace.length) return { x: 0, v: 0 };
  if (t <= trace[0][0]) return { x: trace[0][1], v: trace[0][2] };
  let lo = 0;
  let hi = trace.length - 1;
  if (t >= trace[hi][0]) return { x: trace[hi][1], v: trace[hi][2] };
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (trace[mid][0] <= t) lo = mid;
    else hi = mid;
  }
  const a = trace[lo];
  const b = trace[hi];
  const u = (t - a[0]) / Math.max(1e-9, b[0] - a[0]);
  return { x: a[1] + (b[1] - a[1]) * u, v: a[2] + (b[2] - a[2]) * u };
}

// ───────────── Bảng biến thiên trên đoạn ─────────────

export interface VarTable {
  /** mốc x: đầu mút + điểm dừng nằm trong đoạn */
  xs: number[];
  /** f tại các mốc */
  ys: number[];
  /** dấu f′ trên mỗi khoảng giữa hai mốc */
  signs: ("+" | "-" | "0")[];
  /** f′ = 0 tại mốc */
  zero: boolean[];
}

export function varTable(k: Cubic, xa: number, xb: number): VarTable {
  const cp = criticalPoints(k);
  const inner = (cp.kind === "two" ? [cp.x1, cp.x2] : cp.kind === "double" ? [cp.x0] : []).filter((x) => x > xa + 1e-9 && x < xb - 1e-9);
  const xs = [xa, ...inner, xb];
  const signs = xs.slice(0, -1).map((x, i) => {
    const s = fp(k, (x + xs[i + 1]) / 2);
    return Math.abs(s) < 1e-9 ? "0" : s > 0 ? "+" : "-";
  }) as VarTable["signs"];
  return { xs, ys: xs.map((x) => f(k, x)), signs, zero: xs.map((x) => Math.abs(fp(k, x)) < 1e-6) };
}

/** Nhãn điểm dừng: cực đại / cực tiểu / thềm (f′ = 0 nhưng không đổi dấu) */
export function handleKinds(h: Handles, merge?: number): { A: "max" | "min" | "flat"; B: "max" | "min" | "flat" } {
  if (Math.abs(h.A.x - h.B.x) < 1e-9) return { A: "flat", B: "flat" };
  if (Math.abs(h.A.y - h.B.y) < 1e-9) return { A: "flat", B: "flat" };
  const left = h.A.x < h.B.x ? "A" : "B";
  const L = h[left];
  const R = h[left === "A" ? "B" : "A"];
  const leftKind = L.y > R.y ? "max" : "min";
  const rightKind = leftKind === "max" ? "min" : "max";
  void merge;
  return left === "A" ? { A: leftKind, B: rightKind } : { A: rightKind, B: leftKind };
}

// ───────────── Các màn ─────────────
// Mỗi màn: một ý. Số liệu chỉnh bằng quét lưới (tests/world/valleyLevels.test.ts kiểm: thế ban đầu hỏng, lời giải qua).

const T = (vi: string, en: string) => ({ vi, en });
const BOX = { x0: -5, x1: 5, y0: -3.5, y1: 4 };

export const LEVELS: Level[] = [
  {
    id: "nest",
    chapter: 1,
    name: T("Tổ chim", "The nest"),
    goal: T("Cho ván dừng lại trong tổ chim", "Make the board stop in the nest"),
    xa: -4, xb: 3.5, ceil: 9, floor: -4, v0: 1.5,
    win: { kind: "rest", x: 1 },
    gems: [],
    start: { A: { x: -4, y: 3 }, B: { x: 3.5, y: -1 } },
    lock: ["A"],
    box: { x0: -3, x1: 4.5, y0: -3, y1: 2 },
    solution: { A: { x: -4, y: 3 }, B: { x: 1, y: -1.5 } },
  },
  {
    id: "gem",
    chapter: 1,
    name: T("Ngọc trên dốc", "Gem on the slope"),
    goal: T("Nhặt viên ngọc rồi tới lá cờ", "Grab the gem, then reach the flag"),
    xa: -4, xb: 4, ceil: 6, floor: -4, v0: 2,
    win: { kind: "reach" },
    gems: [{ x: 0, y: 2 }],
    start: { A: { x: -4, y: 3 }, B: { x: 2, y: 1 } },
    lock: ["A"],
    box: { x0: -3, x1: 4.5, y0: -3, y1: 4 },
    solution: { A: { x: -4, y: 3 }, B: { x: 2, y: 1.5 } },
  },
  {
    id: "two",
    chapter: 1,
    name: T("Hai điểm dừng", "Two still points"),
    goal: T("Dừng trong tổ — giờ kéo được cả hai điểm", "Stop in the nest — now both points move"),
    xa: -4, xb: 4, ceil: 6, floor: -4, v0: 1.5,
    win: { kind: "rest", x: 1.5 },
    gems: [],
    start: { A: { x: -2, y: 2 }, B: { x: 3.5, y: -1 } },
    box: BOX,
    solution: { A: { x: -3.5, y: -1.5 }, B: { x: 1.5, y: -3 } },
  },
  {
    id: "up",
    chapter: 2,
    name: T("Ngọc lên dốc", "Uphill gem"),
    goal: T("Ngọc xanh chỉ nhặt được khi đường đang đi lên", "Green gems only count where the track climbs"),
    xa: -4, xb: 3, ceil: 6, floor: -4, v0: 2,
    win: { kind: "reach" },
    gems: [{ x: 1.5, y: -1, kind: "up" }],
    start: { A: { x: -4, y: 3 }, B: { x: 2, y: -2 } },
    lock: ["A"],
    box: { x0: -3.5, x1: 4.5, y0: -3.5, y1: 4 },
    solution: { A: { x: -4, y: 3 }, B: { x: 1, y: -1.5 } },
  },
  {
    id: "updown",
    chapter: 2,
    name: T("Lên rồi xuống", "Up, then down"),
    goal: T("Xanh: lúc đi lên · đỏ: lúc đi xuống", "Green while climbing · red while falling"),
    xa: -4, xb: 4, ceil: 6, floor: -4, v0: 4.5,
    win: { kind: "reach" },
    gems: [
      { x: -2, y: 0.5, kind: "up" },
      { x: 2, y: 0.5, kind: "down" },
    ],
    start: { A: { x: -4.5, y: 1 }, B: { x: 0.5, y: -0.5 } },
    box: { x0: -4.5, x1: 4.5, y0: -3, y1: 4 },
    solution: { A: { x: -4.5, y: 0 }, B: { x: 0.5, y: 1 } },
  },
  {
    id: "sled",
    chapter: 2,
    name: T("Ván không leo dốc", "No climbing"),
    goal: T("Ván gãy nếu phải leo: cả đoạn phải đi xuống", "The board breaks uphill: keep the whole stretch falling"),
    xa: -3, xb: 3, ceil: 6, floor: -4, v0: 1,
    noUphill: true,
    win: { kind: "reach" },
    gems: [{ x: 0, y: 0.5, kind: "down" }],
    start: { A: { x: -4, y: 2 }, B: { x: 1, y: -1 } },
    box: { x0: -5, x1: 5, y0: -3.5, y1: 5 },
    solution: { A: { x: -5, y: 1 }, B: { x: 4, y: 0 } },
  },
  {
    id: "thorns",
    chapter: 3,
    name: T("Mây gai", "Thorn clouds"),
    goal: T("Dừng trong tổ; đường không chạm mây gai hay mặt nước — cả hai đầu", "Stop in the nest; keep the track between thorns and water — ends too"),
    xa: -3.5, xb: 3.5, ceil: 2.5, floor: -2.5, v0: 1.5,
    win: { kind: "rest", x: 1 },
    gems: [],
    start: { A: { x: -3, y: 1.5 }, B: { x: 3, y: -2 } },
    box: { x0: -5, x1: 5, y0: -2.5, y1: 2.5 },
    solution: { A: { x: -4, y: 0 }, B: { x: 1, y: -2 } },
  },
  {
    id: "shelf",
    chapter: 3,
    name: T("Thềm phẳng", "The flat shelf"),
    goal: T("Cổng chỉ mở nơi đường nằm ngang — mà ván không được leo", "The gate needs a flat track — and no climbing"),
    xa: -4, xb: 4, ceil: 6, floor: -4, v0: 1,
    noUphill: true,
    flatGate: 0,
    merge: -0.05,
    win: { kind: "reach" },
    gems: [],
    start: { A: { x: -2, y: 1 }, B: { x: 2, y: -1 } },
    box: { x0: -5, x1: 5, y0: -3, y1: 4 },
    solution: { A: { x: 0, y: 1 }, B: { x: 0, y: 1 } },
  },
];

export const LEVEL_BY_ID: Record<string, Level> = Object.fromEntries(LEVELS.map((l) => [l.id, l]));

/** Ba sao: qua màn · ≤ 3 lần thả · qua ngay lần thả đầu (nghĩ trước rồi mới thả) */
export const starsFor = (launches: number) => (launches <= 1 ? 3 : launches <= 3 ? 2 : 1);
