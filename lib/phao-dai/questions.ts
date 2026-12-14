/**
 * Câu hỏi "Pháo Đài Pha Lê" sinh bằng code theo seed (PLAN mục 3). Cùng (chủ đề, seed) ⇒ cùng câu, nên máy chủ chấm
 * bằng cách sinh lại. Đáp án tính bằng code; phương án nhiễu là lỗi hay gặp. Công thức trong $…$ (KaTeX).
 * `value` + `params` chỉ để test kiểm đáp án bằng cách tính độc lập (tests/phao-dai-questions.test.ts) — không gửi xuống máy học sinh.
 */
import { createRng, type Rng } from "@/lib/world/rng";
import { loadBank } from "./bank";

export type Grade = 10 | 11 | 12;

export interface Topic {
  id: string;
  grade: Grade;
  name: string;
  /** Chủ đề lấy từ ngân hàng câu viết sẵn (lib/phao-dai/bank.ts), kèm số câu */
  bank?: { count: number };
}

export interface Question {
  topic: string;
  stem: string;
  options: string[];
  correct: number;
  explain: string;
  /** Giá trị đáp án + tham số (cho test) */
  value: unknown;
  params: Record<string, unknown>;
}

interface Draft {
  stem: string;
  correct: string;
  wrong: string[];
  /** Phương án dự phòng khi nhiễu bị trùng */
  more: () => string;
  explain: string;
  value: unknown;
  params: Record<string, unknown>;
}

// ───────────── Định dạng ─────────────

const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));

/** Phân số tối giản dạng LaTeX (không có $) */
export function frac(p: number, q: number): string {
  if (q === 0) throw new Error("mẫu 0");
  if (q < 0) {
    p = -p;
    q = -q;
  }
  const g = gcd(p, q) || 1;
  p /= g;
  q /= g;
  if (q === 1) return `${p}`;
  return p < 0 ? `-\\frac{${-p}}{${q}}` : `\\frac{${p}}{${q}}`;
}

/** Đa thức theo luỹ thừa giảm dần: coefs[0] là hệ số bậc cao nhất */
export function poly(coefs: number[], v = "x"): string {
  const n = coefs.length - 1;
  let out = "";
  coefs.forEach((c, i) => {
    if (c === 0) return;
    const pow = n - i;
    const abs = Math.abs(c);
    const coef = pow === 0 ? `${abs}` : abs === 1 ? "" : `${abs}`;
    const term = pow === 0 ? coef : pow === 1 ? `${coef}${v}` : `${coef}${v}^{${pow}}`;
    if (!out) out = c < 0 ? `-${term}` : term;
    else out += c < 0 ? ` - ${term}` : ` + ${term}`;
  });
  return out || "0";
}

/** (x - a) với dấu đúng: a = 2 → "x - 2", a = -2 → "x + 2", a = 0 → "x" */
const shift = (v: string, a: number) => (a === 0 ? v : a > 0 ? `${v} - ${a}` : `${v} + ${-a}`);
const m = (s: string | number) => `$${s}$`;
const nonZero = (r: Rng, lo: number, hi: number) => {
  for (;;) {
    const x = r.int(lo, hi);
    if (x !== 0) return x;
  }
};

// ───────────── Chủ đề ─────────────

type Gen = (r: Rng) => Draft;

const GENS: Record<string, { topic: Topic; gen: Gen }> = {};
const def = (id: string, grade: Grade, name: string, gen: Gen) => {
  GENS[id] = { topic: { id, grade, name }, gen };
};

// Lớp 10
def("parabola", 10, "Hàm số bậc hai — đỉnh parabol", (r) => {
  const a = r.pick([1, -1, 2, -2]);
  const h = r.int(-4, 4);
  const k = r.int(-5, 5);
  const b = -2 * a * h;
  const c = a * h * h + k;
  const pt = (x: number, y: number) => m(`I(${x};\\,${y})`);
  return {
    stem: `Toạ độ đỉnh $I$ của parabol $y = ${poly([a, b, c])}$ là`,
    correct: pt(h, k),
    wrong: [pt(-h, k), pt(h, -k), pt(h, c), pt(-h, c)],
    more: () => pt(h + r.int(1, 3), k),
    explain: `Hoành độ đỉnh $x = -\\dfrac{b}{2a} = ${h}$, thay vào được $y = ${k}$.`,
    value: [h, k],
    params: { a, b, c },
  };
});

def("dot", 10, "Tích vô hướng hai vectơ", (r) => {
  const [a, b, c, d] = [nonZero(r, -5, 5), r.int(-5, 5), r.int(-5, 5), nonZero(r, -5, 5)];
  const v = a * c + b * d;
  return {
    stem: `Cho $\\vec u = (${a};\\,${b})$ và $\\vec v = (${c};\\,${d})$. Tích vô hướng $\\vec u \\cdot \\vec v$ bằng`,
    correct: m(v),
    wrong: [m(a * c - b * d), m(a * d + b * c), m(a + c + b + d)],
    more: () => m(v + nonZero(r, -4, 4)),
    explain: `$\\vec u \\cdot \\vec v = x_1x_2 + y_1y_2 = ${a}\\cdot(${c}) + ${b}\\cdot(${d}) = ${v}$.`,
    value: v,
    params: { u: [a, b], v: [c, d] },
  };
});

const TRIPLES2 = [
  [3, 4, 5],
  [6, 8, 10],
  [5, 12, 13],
  [8, 15, 17],
  [9, 12, 15],
];
def("distance2", 10, "Độ dài đoạn thẳng trong mặt phẳng toạ độ", (r) => {
  const [p, q, len] = r.pick(TRIPLES2);
  const [dx, dy] = r.chance(0.5) ? [p, q] : [q, p];
  const sx = r.pick([1, -1]);
  const sy = r.pick([1, -1]);
  const x1 = r.int(-4, 4);
  const y1 = r.int(-4, 4);
  const x2 = x1 + sx * dx;
  const y2 = y1 + sy * dy;
  return {
    stem: `Trong mặt phẳng $Oxy$, cho $A(${x1};\\,${y1})$ và $B(${x2};\\,${y2})$. Độ dài đoạn $AB$ bằng`,
    correct: m(len),
    wrong: [m(dx + dy), m(len * len), m(Math.abs(dx - dy))],
    more: () => m(len + r.int(1, 3)),
    explain: `$AB = \\sqrt{(x_B - x_A)^2 + (y_B - y_A)^2} = \\sqrt{${dx * dx} + ${dy * dy}} = ${len}$.`,
    value: len,
    params: { A: [x1, y1], B: [x2, y2] },
  };
});

const fact = (n: number): number => (n <= 1 ? 1 : n * fact(n - 1));
const nCk = (n: number, k: number) => fact(n) / (fact(k) * fact(n - k));
const nAk = (n: number, k: number) => fact(n) / fact(n - k);
def("counting", 10, "Hoán vị — chỉnh hợp — tổ hợp", (r) => {
  const n = r.int(5, 10);
  const k = r.int(2, 4);
  const kind = r.pick(["C", "A"] as const);
  const v = kind === "C" ? nCk(n, k) : nAk(n, k);
  const stem =
    kind === "C"
      ? `Một lớp có ${n} bạn được đề cử. Có bao nhiêu cách chọn ${k} bạn vào đội văn nghệ (không phân biệt vai trò)?`
      : `Có bao nhiêu cách chọn ${k} bạn trong ${n} bạn và xếp làm lớp trưởng, lớp phó${k > 2 ? ", …" : ""} (mỗi bạn một chức khác nhau, ${k} chức)?`;
  return {
    stem,
    correct: m(v),
    wrong: [m(kind === "C" ? nAk(n, k) : nCk(n, k)), m(n ** k), m(n * k)],
    more: () => m(v + r.int(1, 9)),
    explain:
      kind === "C"
        ? `Chọn không thứ tự: $C_{${n}}^{${k}} = \\dfrac{${n}!}{${k}!\\,${n - k}!} = ${v}$.`
        : `Chọn có thứ tự (mỗi chức khác nhau): $A_{${n}}^{${k}} = \\dfrac{${n}!}{${n - k}!} = ${v}$.`,
    value: v,
    params: { n, k, kind },
  };
});

def("dice", 10, "Xác suất cổ điển — gieo hai con xúc xắc", (r) => {
  const s = r.int(3, 11);
  let cnt = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b === s) cnt++;
  return {
    stem: `Gieo đồng thời hai con xúc xắc cân đối. Xác suất để tổng số chấm bằng ${s} là`,
    correct: m(frac(cnt, 36)),
    wrong: [m(frac(cnt, 6)), m(frac(1, s)), m(frac(cnt + 1, 36)), m(frac(cnt, 12))],
    more: () => m(frac(cnt + r.int(2, 5), 36)),
    explain: `Có $36$ kết quả đồng khả năng, trong đó ${cnt} kết quả có tổng ${s}: $P = \\dfrac{${cnt}}{36}$.`,
    value: [cnt, 36],
    params: { s },
  };
});

def("mean", 10, "Số trung bình của mẫu số liệu", (r) => {
  const xs = [r.int(2, 10), r.int(2, 10), r.int(2, 10), r.int(2, 10)];
  // Số thứ 5 trong 2..10 sao cho tổng chia hết cho 5 (2..10 đủ mọi số dư nên luôn có)
  const s4 = xs.reduce((a, b) => a + b, 0);
  xs.push(r.pick([2, 3, 4, 5, 6, 7, 8, 9, 10].filter((x) => (s4 + x) % 5 === 0)));
  const sum = xs.reduce((a, b) => a + b, 0);
  const mean = sum / 5;
  const sorted = [...xs].sort((a, b) => a - b);
  return {
    stem: `Điểm 5 bài kiểm tra của một bạn là: ${xs.join("; ")}. Số trung bình của mẫu số liệu là`,
    correct: m(mean),
    wrong: [m(sorted[2]), m(sum), m(mean + 1), m(mean - 1)],
    more: () => m(mean + r.int(2, 3)),
    explain: `$\\bar x = \\dfrac{${xs.join(" + ")}}{5} = \\dfrac{${sum}}{5} = ${mean}$.`,
    value: mean,
    params: { xs },
  };
});

// Lớp 11
const TRIG: { deg: number; sin: [string, number]; cos: [string, number]; tan: [string, number] | null }[] = (() => {
  const s3 = Math.sqrt(3);
  const s2 = Math.sqrt(2);
  const v = (t: string, x: number): [string, number] => [t, x];
  return [
    { deg: 0, sin: v("0", 0), cos: v("1", 1), tan: v("0", 0) },
    { deg: 30, sin: v("\\frac{1}{2}", 0.5), cos: v("\\frac{\\sqrt{3}}{2}", s3 / 2), tan: v("\\frac{\\sqrt{3}}{3}", s3 / 3) },
    { deg: 45, sin: v("\\frac{\\sqrt{2}}{2}", s2 / 2), cos: v("\\frac{\\sqrt{2}}{2}", s2 / 2), tan: v("1", 1) },
    { deg: 60, sin: v("\\frac{\\sqrt{3}}{2}", s3 / 2), cos: v("\\frac{1}{2}", 0.5), tan: v("\\sqrt{3}", s3) },
    { deg: 90, sin: v("1", 1), cos: v("0", 0), tan: null },
    { deg: 120, sin: v("\\frac{\\sqrt{3}}{2}", s3 / 2), cos: v("-\\frac{1}{2}", -0.5), tan: v("-\\sqrt{3}", -s3) },
    { deg: 135, sin: v("\\frac{\\sqrt{2}}{2}", s2 / 2), cos: v("-\\frac{\\sqrt{2}}{2}", -s2 / 2), tan: v("-1", -1) },
    { deg: 150, sin: v("\\frac{1}{2}", 0.5), cos: v("-\\frac{\\sqrt{3}}{2}", -s3 / 2), tan: v("-\\frac{\\sqrt{3}}{3}", -s3 / 3) },
    { deg: 180, sin: v("0", 0), cos: v("-1", -1), tan: v("0", 0) },
  ];
})();
const TRIG_POOL = ["0", "1", "-1", "\\frac{1}{2}", "-\\frac{1}{2}", "\\frac{\\sqrt{2}}{2}", "-\\frac{\\sqrt{2}}{2}", "\\frac{\\sqrt{3}}{2}", "-\\frac{\\sqrt{3}}{2}", "\\sqrt{3}", "-\\sqrt{3}", "\\frac{\\sqrt{3}}{3}"];
def("trig", 11, "Giá trị lượng giác của góc đặc biệt", (r) => {
  const row = r.pick(TRIG);
  const fns = (["sin", "cos", "tan"] as const).filter((f) => row[f] !== null);
  const fn = r.pick(fns);
  const [tex, num] = row[fn]!;
  // Nhiễu: nhầm sin ↔ cos, quên dấu, rồi lấy thêm trong bảng
  const other = fn === "sin" ? row.cos[0] : row.sin[0];
  const flip = tex.startsWith("-") ? tex.slice(1) : tex === "0" ? "1" : `-${tex}`;
  return {
    stem: `Giá trị của $\\${fn} ${row.deg}^\\circ$ bằng`,
    correct: m(tex),
    wrong: [m(other), m(flip)],
    more: () => m(r.pick(TRIG_POOL)),
    explain: `Theo bảng giá trị lượng giác (đường tròn lượng giác): $\\${fn} ${row.deg}^\\circ = ${tex}$.`,
    value: num,
    params: { fn, deg: row.deg },
  };
});

def("arith", 11, "Cấp số cộng — số hạng tổng quát", (r) => {
  const u1 = r.int(-10, 10);
  const d = nonZero(r, -5, 5);
  const n = r.int(5, 20);
  const v = u1 + (n - 1) * d;
  return {
    stem: `Cấp số cộng $(u_n)$ có $u_1 = ${u1}$ và công sai $d = ${d}$. Số hạng $u_{${n}}$ bằng`,
    correct: m(v),
    wrong: [m(u1 + n * d), m(u1 + (n - 2) * d), m(u1 * n + d)],
    more: () => m(v + nonZero(r, -3, 3) * d),
    explain: `$u_n = u_1 + (n-1)d = ${u1} + ${n - 1}\\cdot(${d}) = ${v}$.`,
    value: v,
    params: { u1, d, n },
  };
});

def("geom", 11, "Cấp số nhân — số hạng tổng quát", (r) => {
  const u1 = r.pick([1, 2, 3, -1, -2, -3]);
  const q = r.pick([2, 3, -2, -3]);
  const n = r.int(4, 6);
  const v = u1 * q ** (n - 1);
  return {
    stem: `Cấp số nhân $(u_n)$ có $u_1 = ${u1}$ và công bội $q = ${q}$. Số hạng $u_{${n}}$ bằng`,
    correct: m(v),
    wrong: [m(u1 * q ** n), m(u1 * q ** (n - 2)), m(-v), m(u1 + (n - 1) * q)],
    more: () => m(v * 2),
    explain: `$u_n = u_1 q^{n-1} = ${u1}\\cdot(${q})^{${n - 1}} = ${v}$.`,
    value: v,
    params: { u1, q, n },
  };
});

def("log", 11, "Lôgarit", (r) => {
  const a = r.pick([2, 3, 5]);
  const k = r.pick([-3, -2, -1, 2, 3, 4, 5].filter((x) => Math.abs(a ** x) <= 625));
  const M = k > 0 ? `${a ** k}` : `\\frac{1}{${a ** -k}}`;
  return {
    stem: `Giá trị của $\\log_{${a}} ${M}$ bằng`,
    correct: m(k),
    wrong: [m(-k), m(k + 1), m(k - 1), m(k > 0 ? frac(a ** k, a) : frac(1, a ** -k))],
    more: () => m(k + r.pick([2, -2])),
    explain: `Vì $${M} = ${a}^{${k}}$ nên $\\log_{${a}} ${M} = ${k}$.`,
    value: k,
    params: { a, k },
  };
});

def("limit", 11, "Giới hạn của hàm phân thức tại vô cực", (r) => {
  const a = nonZero(r, -6, 6);
  const b = r.int(-9, 9);
  const c = nonZero(r, 1, 5) * r.pick([1, -1]);
  let d = r.int(-9, 9);
  if (a * d === b * c) d += 1; // tránh tử, mẫu tỉ lệ
  const num = poly([a, b]);
  const den = poly([c, d]);
  return {
    stem: `$\\displaystyle\\lim_{x \\to +\\infty} \\frac{${num}}{${den}}$ bằng`,
    correct: m(frac(a, c)),
    wrong: [m(d === 0 ? "+\\infty" : frac(b, d)), m(frac(c, a)), m("+\\infty"), m(frac(a + b, c + d === 0 ? 1 : c + d))],
    more: () => m(frac(a + r.int(1, 4), c)),
    explain: `Chia cả tử và mẫu cho $x$: giới hạn bằng tỉ số hệ số của $x$: $\\dfrac{${a}}{${c}} = ${frac(a, c)}$.`,
    value: a / c,
    params: { a, b, c, d },
  };
});

def("derivative", 11, "Đạo hàm của đa thức tại một điểm", (r) => {
  const a = nonZero(r, -3, 3);
  const b = r.int(-4, 4);
  const c = r.int(-6, 6);
  const d = r.int(-5, 5);
  const x0 = nonZero(r, -2, 2);
  const v = 3 * a * x0 * x0 + 2 * b * x0 + c;
  const f0 = a * x0 ** 3 + b * x0 * x0 + c * x0 + d;
  return {
    stem: `Cho $f(x) = ${poly([a, b, c, d])}$. Giá trị $f'(${x0})$ bằng`,
    correct: m(v),
    wrong: [m(f0), m(3 * a * x0 + 2 * b + c), m(a * x0 * x0 + b * x0 + c), m(3 * a * x0 * x0 + 2 * b * x0)],
    more: () => m(v + nonZero(r, -5, 5)),
    explain: `$f'(x) = ${poly([3 * a, 2 * b, c])}$ nên $f'(${x0}) = ${v}$.`,
    value: v,
    params: { a, b, c, d, x0 },
  };
});

// Lớp 12
def("extremum", 12, "Cực trị của hàm số bậc ba", (r) => {
  const p = r.int(1, 3);
  const q = r.int(-4, 4);
  const sign = r.pick([1, -1]);
  // y = sign·(x³ − 3p²x) + q: cực trị tại x = ±p
  const ask = r.pick(["max", "min"] as const);
  // sign = 1: cực đại tại -p, cực tiểu tại p; sign = -1 ngược lại
  const x = (ask === "max") === (sign === 1) ? -p : p;
  return {
    stem: `Hàm số $y = ${poly([sign, 0, -3 * p * p * sign, q])}$ đạt cực ${ask === "max" ? "đại" : "tiểu"} tại`,
    correct: m(`x = ${x}`),
    wrong: [m(`x = ${-x}`), m("x = 0"), m(`x = ${3 * p * p}`), m(`x = ${q === x || q === -x || q === 0 ? p * p + 1 : q}`)],
    more: () => m(`x = ${p * p + 2}`),
    explain: `$y' = ${poly([3 * sign, 0, -3 * p * p * sign])} = 0 \\Leftrightarrow x = \\pm ${p}$; xét dấu $y'$ (hoặc $y''$) thấy cực ${ask === "max" ? "đại" : "tiểu"} tại $x = ${x}$.`,
    value: x,
    params: { p, q, sign, ask },
  };
});

def("antiderivative", 12, "Nguyên hàm của hàm luỹ thừa", (r) => {
  const n = r.int(1, 4);
  const k = nonZero(r, -3, 3);
  const a = k * (n + 1); // hệ số chia hết cho n + 1
  const term = (c: number, p: number) => (p === 0 ? `${c}` : `${c === 1 ? "" : c === -1 ? "-" : c}x${p === 1 ? "" : `^{${p}}`}`);
  return {
    stem: `Họ nguyên hàm của hàm số $f(x) = ${term(a, n)}$ là`,
    correct: m(`${term(k, n + 1)} + C`),
    wrong: [m(`${term(a * n, n - 1)} + C`), m(`${term(a, n + 1)} + C`), m(`${term(k, n)} + C`)],
    more: () => m(`${term(a * (n + 1), n + 1)} + C`),
    explain: `$\\displaystyle\\int x^n\\,dx = \\frac{x^{n+1}}{n+1} + C$ nên $\\displaystyle\\int ${term(a, n)}\\,dx = ${term(k, n + 1)} + C$.`,
    value: [k, n + 1],
    params: { a, n },
  };
});

def("integral", 12, "Tích phân của hàm bậc nhất", (r) => {
  const a = nonZero(r, -3, 3);
  const b = r.int(-5, 5);
  const k = r.int(1, 4);
  const v = a * k * k + b * k;
  return {
    stem: `$\\displaystyle\\int_0^{${k}} (${poly([2 * a, b])})\\,dx$ bằng`,
    correct: m(v),
    wrong: [m(2 * a * k + b), m(2 * a * k * k + b * k), m(a * k * k + b)],
    more: () => m(v + nonZero(r, -4, 4)),
    explain: `$\\displaystyle\\int_0^{${k}} (${poly([2 * a, b])})\\,dx = \\Big[${poly([a, b, 0])}\\Big]_0^{${k}} = ${v}$.`,
    value: v,
    params: { a, b, k },
  };
});

def("sphere", 12, "Mặt cầu trong không gian Oxyz", (r) => {
  const [a, b, c] = [r.int(-4, 4), r.int(-4, 4), r.int(-4, 4)];
  const R2 = r.pick([4, 9, 16, 25, 5, 7]);
  const R = Number.isInteger(Math.sqrt(R2)) ? `${Math.sqrt(R2)}` : `\\sqrt{${R2}}`;
  const ans = (x: number, y: number, z: number, rr: string) => m(`I(${x};\\,${y};\\,${z}),\\ R = ${rr}`);
  return {
    stem: `Mặt cầu $(S): (${shift("x", a)})^2 + (${shift("y", b)})^2 + (${shift("z", c)})^2 = ${R2}$ có tâm $I$ và bán kính $R$ là`,
    correct: ans(a, b, c, R),
    wrong: [ans(-a, -b, -c, R), ans(a, b, c, `${R2}`), ans(-a, -b, -c, `${R2}`)],
    more: () => ans(a + 1, b, c, R),
    explain: `Mặt cầu $(x-a)^2 + (y-b)^2 + (z-c)^2 = R^2$ có tâm $I(a;b;c)$, bán kính $R$: ở đây $I(${a};${b};${c})$, $R = ${R}$.`,
    value: { center: [a, b, c], R2 },
    params: { a, b, c, R2 },
  };
});

const TRIPLES3 = [
  [1, 2, 2, 3],
  [2, 3, 6, 7],
  [1, 4, 8, 9],
  [4, 4, 7, 9],
  [2, 6, 9, 11],
  [2, 4, 4, 6],
];
def("distance3", 12, "Khoảng cách hai điểm trong không gian Oxyz", (r) => {
  const t = r.pick(TRIPLES3);
  const ds = r.shuffle(t.slice(0, 3)).map((x) => x * r.pick([1, -1]));
  const len = t[3];
  const A = [r.int(-3, 3), r.int(-3, 3), r.int(-3, 3)];
  const B = A.map((x, i) => x + ds[i]);
  const sum = ds.reduce((s, x) => s + Math.abs(x), 0);
  return {
    stem: `Trong không gian $Oxyz$, cho $A(${A.join(";\\,")})$ và $B(${B.join(";\\,")})$. Độ dài $AB$ bằng`,
    correct: m(len),
    wrong: [m(len * len), m(sum), m(len + 1)],
    more: () => m(len + 2),
    explain: `$AB = \\sqrt{${ds.map((x) => `(${x})^2`).join(" + ")}} = \\sqrt{${len * len}} = ${len}$.`,
    value: len,
    params: { A, B },
  };
});

// ───────────── Ngân hàng câu viết sẵn (GĐ 2) ─────────────
// Mỗi chủ đề ngân hàng là một "bộ sinh": seed chọn câu + xáo phương án → vé / chấm giữ nguyên như câu sinh bằng code.

for (const t of loadBank()) {
  GENS[t.id] = {
    topic: { id: t.id, grade: t.grade, name: t.name, bank: { count: t.questions.length } },
    gen: (r) => {
      const q = r.pick(t.questions);
      return {
        stem: q.stem,
        correct: q.options[q.answer],
        wrong: q.options.filter((_, i) => i !== q.answer),
        // ngân hàng đã kiểm 4 phương án khác nhau (bankQuestionErrors) nên không cần phương án dự phòng
        more: () => `(${q.id})`,
        explain: q.explain,
        value: q.id,
        params: { id: q.id },
      };
    },
  };
}

// ───────────── Công khai ─────────────

export const TOPICS: Topic[] = Object.values(GENS).map((g) => g.topic);
export const isTopic = (id: string) => id in GENS;

/** Sinh câu hỏi: 4 phương án khác nhau, đúng một đáp án */
export function generateQuestion(topicId: string, seed: number): Question {
  const g = GENS[topicId];
  if (!g) throw new Error(`Chủ đề không tồn tại: ${topicId}`);
  const r = createRng(seed);
  const d = g.gen(r);
  const opts = [d.correct];
  for (const w of d.wrong) if (opts.length < 4 && !opts.includes(w)) opts.push(w);
  for (let guard = 0; opts.length < 4 && guard < 100; guard++) {
    const w = d.more();
    if (!opts.includes(w)) opts.push(w);
  }
  if (opts.length < 4) throw new Error(`Không đủ phương án: ${topicId}#${seed}`);
  const options = r.shuffle(opts);
  return { topic: topicId, stem: d.stem, options, correct: options.indexOf(d.correct), explain: d.explain, value: d.value, params: d.params };
}

/** Phần gửi xuống máy học sinh — không có đáp án / lời giải */
export function publicQuestion(q: Question) {
  return { topic: q.topic, topicName: GENS[q.topic].topic.name, stem: q.stem, options: q.options };
}
