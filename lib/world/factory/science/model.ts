/**
 * A3 · Hộp kính khoa học — hợp đồng dữ liệu "máy mở được" (RESEARCH_SCIENCE_CODEX.md §3 và §8.1).
 *
 * MỘT mô hình thực thi (`Kernel`, số nguyên, tất định) — NHIỀU cách trình bày theo 4 lớp:
 *   L0 · Vận hành  — hộp đen: cổng, định mức (SINH từ ca chuẩn bằng chính kernel — `rated`), trạng thái, lý do dừng
 *   L1 · Đo        — kênh đo (`channels`) đọc thẳng biến đã chốt của kernel / bộ đếm giao dịch của lõi
 *   L2 · Cấu tạo   — sơ đồ bộ phận (`parts`) nối từng bộ phận với biến của kernel
 *   L3 · Mô hình   — phương trình ba mức (lời → số thay vào → đầy đủ) + "Áp dụng khi…" + giả định + nguồn + bất biến
 * Đổi cách trình bày KHÔNG đổi trạng thái; đổi tham số là LỆNH (áp ở biên tick — lab.ts) và kernel dùng đúng tham số đó.
 *
 * Mọi biến lưu số nguyên `v` theo thang: giá trị thực = v / scale + off (vd. nhiệt độ mK hiển thị °C: scale 1000, off −273,15).
 */
import type { L2 } from "../defs";
import type { FactorySim } from "../sim";

/** M Toán · P Vật lý · C Hoá · B Sinh · E Trái Đất · A Thiên văn / không gian · I Tin học · O Kinh tế / vận trù */
export type Branch = "M" | "P" | "C" | "B" | "E" | "A" | "I" | "O";
export type Layer = 0 | 1 | 2 | 3;

/**
 * param = tham số (chỉnh được theo `who`); state / out = trạng thái / đầu ra của kernel; carry = phần dư ẩn (không hiển thị);
 * sync = mốc đồng bộ với bộ đếm TRÌNH BÀY của lõi (không nằm trong ảnh chụp lõi, vd. segOutCnt) — không băm, đặt lại khi nạp ảnh chụp.
 */
export type VarRole = "param" | "state" | "out" | "carry" | "sync";

export interface VarDef {
  key: string;
  /** ký hiệu trong phương trình */
  sym: string;
  name: L2;
  /** đơn vị hiển thị (của giá trị thực) */
  unit: string;
  /** số nguyên lưu = (thực − off) · scale */
  scale: number;
  off?: number;
  role: VarRole;
  dflt?: number;
  min?: number;
  max?: number;
  /** bước của thanh trượt (số nguyên lưu) */
  step?: number;
  /** ai chỉnh: player = người chơi (L3 thiết kế), fixture = bài / giáo viên, const = hằng của mô hình */
  who?: "player" | "fixture" | "const";
}

/** bối cảnh một bước: lõi (null nếu bàn thử thuần), tick, ô gắn (−1 = không) */
export interface Ctx {
  sim: FactorySim | null;
  tick: number;
  at: number;
}

export interface Kernel {
  /** sau khi đặt tham số (lần đầu / lệnh setParam): suy biến phụ thuộc tham số — không được đổi trạng thái tích luỹ */
  init?(v: number[], ctx: Ctx, mem: number[]): void;
  /** một tick (h = 1/20 s) */
  step(v: number[], ctx: Ctx, mem: number[]): void;
  /** số ô bộ nhớ phụ (vòng mẫu…) — băm + ảnh chụp như v */
  mem?: number;
  /**
   * sau khi nạp ảnh chụp: bộ đếm TRÌNH BÀY của lõi không nằm trong ảnh chụp (vd. segOutCnt của đoạn băng) bắt đầu lại từ 0 —
   * công cụ đo đặt lại mốc để bản nạp và bản gốc cho cùng số đếm.
   */
  resync?(v: number[], mem: number[]): void;
}

/** đọc giá trị THỰC của biến theo khoá */
export type Getter = (key: string) => number;

export interface EqDef {
  id: string;
  /** mức 1 — lời */
  words: L2;
  /** mức 2 — số thay vào từ trạng thái hiện tại */
  num: (g: Getter, lang: "vi" | "en") => string;
  /** mức 3 — phương trình đầy đủ (chữ Unicode) */
  full: string;
  /** "Áp dụng khi…" */
  applies: L2;
}

/** bộ phận trong sơ đồ L2 — nối với biến; `hot` = biến làm sáng bộ phận (≠ 0) */
export interface Part {
  id: string;
  name: L2;
  vars: string[];
  hot?: string;
}

export interface Source {
  t: string;
  url?: string;
}

/** nơi gắn: bàn thử (kernel tự chạy) hoặc công cụ đo gắn lên công trình của lõi */
export type Attach = "lab" | "belt" | "machine" | "chest" | "split" | "power" | "tool";

export interface ModelDef {
  /** id + phiên bản ổn định, vd. "heat.twoNode@1" */
  id: string;
  /** nút cây công nghệ, vd. "P3a" */
  node: string;
  branch: Branch;
  name: L2;
  /** L0: một câu hộp đen */
  blurb: L2;
  attach: Attach;
  vars: VarDef[];
  kernel: Kernel | null;
  /** L1: các kênh đo (khoá biến, ≤ 2 cùng đơn vị mỗi đồ thị) */
  channels: string[];
  /** L2 */
  parts: Part[];
  /** L3 */
  eqs: EqDef[];
  assumptions: L2[];
  invariants: L2[];
  sources: Source[];
  /** mở ra để làm gì (ứng dụng, liên ngành) */
  uses: L2;
  links: Branch[];
  /** L0: định mức SINH từ ca chuẩn — chạy kernel `ticks` tick với tham số mặc định (+ `over`) rồi đọc `key` */
  rated?: { key: string; ticks: number; over?: Record<string, number>; label: L2 };
}

// ───────────── tiện ích thuần ─────────────

export function varIx(def: ModelDef, key: string): number {
  const i = def.vars.findIndex((x) => x.key === key);
  if (i < 0) throw new Error(`${def.id}: không có biến "${key}"`);
  return i;
}

/** mảng giá trị nguyên ban đầu (mặc định + ghi đè theo khoá, đã chặn miền) */
export function initVals(def: ModelDef, over: Record<string, number> = {}): number[] {
  return def.vars.map((x) => {
    const v = over[x.key] ?? x.dflt ?? 0;
    if (!Number.isSafeInteger(v)) throw new Error(`${def.id}.${x.key}: giá trị phải là số nguyên an toàn (${v})`);
    return x.role === "param" ? clampParam(x, v) : v;
  });
}

export function clampParam(x: VarDef, v: number): number {
  if (x.min !== undefined && v < x.min) return x.min;
  if (x.max !== undefined && v > x.max) return x.max;
  return v;
}

/** giá trị thực */
export const realOf = (x: VarDef, v: number) => v / x.scale + (x.off ?? 0);
/** số nguyên lưu từ giá trị thực (làm tròn gần nhất) */
export const intOf = (x: VarDef, r: number) => Math.round((r - (x.off ?? 0)) * x.scale);

export function getter(def: ModelDef, v: readonly number[]): Getter {
  return (key) => {
    const i = varIx(def, key);
    return realOf(def.vars[i], v[i]);
  };
}

/** chỉ mục theo khoá — gọn khi viết kernel */
export function ixMap<K extends string>(keys: readonly K[]): Record<K, number> {
  const o = {} as Record<K, number>;
  keys.forEach((k, i) => (o[k] = i));
  return o;
}

/** kiểm định nghĩa: khoá không trùng, kênh / bộ phận / định mức trỏ tới biến có thật, mặc định trong miền */
export function checkDef(def: ModelDef): string[] {
  const errs: string[] = [];
  const keys = new Set<string>();
  for (const x of def.vars) {
    if (keys.has(x.key)) errs.push(`trùng khoá ${x.key}`);
    keys.add(x.key);
    if (x.role === "param" && x.dflt !== undefined && clampParam(x, x.dflt) !== x.dflt) errs.push(`${x.key}: mặc định ngoài miền`);
    if (!(x.scale > 0)) errs.push(`${x.key}: thang phải dương`);
  }
  for (const c of def.channels) if (!keys.has(c)) errs.push(`kênh ${c} không có`);
  for (const p of def.parts) for (const k of p.vars) if (!keys.has(k)) errs.push(`bộ phận ${p.id}: biến ${k} không có`);
  if (def.rated && !keys.has(def.rated.key)) errs.push(`định mức: biến ${def.rated.key} không có`);
  if (!def.eqs.length) errs.push("thiếu phương trình (L3)");
  if (!def.assumptions.length) errs.push("thiếu giả định / miền hiệu lực");
  if (!def.sources.length) errs.push("thiếu nguồn");
  return errs;
}
