/**
 * Khảo sát mỏ (RESEARCH_SANDBOX_CODEX.md §11.3 "Lấy mẫu mỏ"): ẩn số của mỏ (trữ lượng R0, tốc độ khoan, độ tinh khiết) chỉ lộ qua MẪU
 * có nhiễu — mỗi lượt khảo sát tốn thời gian mô phỏng + xu và thêm mẫu; giao diện hiện trung bình ± khoảng tin cậy t 95 %.
 *  • Tinh khiết: p_i = p + N(0, 8 điểm %) (chặn 0–100).
 *  • Trữ lượng: lõi khoan R_i = R0 · e^{0,35 z} (log-chuẩn) → ước lượng trung bình nhân, khoảng tin cậy trong không gian log.
 *  • Tốc độ khoan: r_i = r · (1 + 0,15 z).
 * Mẫu là hàm thuần của (seed, mỏ, chỉ số mẫu) → cùng seed cùng mẫu, thứ tự khảo sát không đổi kết quả. Ước lượng chỉ để HIỂN THỊ
 * (số thực được); lõi luôn dùng ẩn số thật.
 */
import { gauss1000 } from "./hash";
import type { Deposit } from "./gen";

/** số mẫu mỗi lượt khảo sát mẫu */
export const ASSAY_SAMPLES = 4;
/** trần mẫu một mỏ */
export const MAX_SAMPLES = 64;

export interface Samples {
  purity: number[];
  reserve: number[];
  rate: number[];
}

/** n mẫu đầu của mỏ (tất định) */
export function samplesOf(seed: number, d: Deposit, n: number): Samples {
  const out: Samples = { purity: [], reserve: [], rate: [] };
  for (let i = 0; i < n; i++) {
    const zp = gauss1000(seed, d.id, i, 1);
    const zr = gauss1000(seed, d.id, i, 2);
    const zt = gauss1000(seed, d.id, i, 3);
    out.purity.push(Math.max(0, Math.min(100, d.purity + Math.round((zp * 8) / 1000))));
    out.reserve.push(Math.max(1, Math.round(d.R0 * Math.exp((0.35 * zr) / 1000))));
    out.rate.push(Math.max(1, Math.round(d.rate * (1 + (0.15 * zt) / 1000))));
  }
  return out;
}

/** phân vị t hai phía 95 % theo bậc tự do (df ≥ 31 → 1,96 dần) */
const T95 = [0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
export function t95(df: number): number {
  if (df <= 0) return Infinity;
  if (df < T95.length) return T95[df];
  return df < 60 ? 2.0 : 1.98;
}

/** [trung bình, cận dưới, cận trên] (n < 2 → khoảng vô hạn) */
export type Est = [number, number, number];
export function meanCI(v: number[]): Est {
  const n = v.length;
  if (!n) return [NaN, -Infinity, Infinity];
  const m = v.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return [m, -Infinity, Infinity];
  const s = Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / (n - 1));
  const h = (t95(n - 1) * s) / Math.sqrt(n);
  return [m, m - h, m + h];
}
/** ước lượng log-chuẩn (trữ lượng): trung bình nhân + khoảng tin cậy trong không gian log */
export function geoCI(v: number[]): Est {
  const [m, lo, hi] = meanCI(v.map((x) => Math.log(Math.max(1, x))));
  return [Math.exp(m), Number.isFinite(lo) ? Math.exp(lo) : 0, Number.isFinite(hi) ? Math.exp(hi) : Infinity];
}

export interface DepositEstimate {
  n: number;
  purity: Est;
  reserve: Est;
  /** món / phút mỗi máy khoan (đã nhân tinh khiết ước lượng) */
  rate: Est;
}
/** ước lượng hiển thị từ n mẫu */
export function estimate(seed: number, d: Deposit, n: number): DepositEstimate | null {
  if (n <= 0) return null;
  const s = samplesOf(seed, d, n);
  const p0 = meanCI(s.purity);
  // tinh khiết là phần trăm: cận hiển thị chặn trong [0, 100]
  const p: Est = [p0[0], Math.max(0, p0[1]), Math.min(100, p0[2])];
  const r = meanCI(s.rate);
  const k = (x: number) => (x / 60) * (Math.max(0, Math.min(100, p[0])) / 100);
  return { n, purity: p, reserve: geoCI(s.reserve), rate: [k(r[0]), k(r[1]), k(r[2])] };
}
