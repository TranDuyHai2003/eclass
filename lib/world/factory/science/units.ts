/**
 * A3 · Hộp kính khoa học — đơn vị nguyên, phép chia có phần dư, căn nguyên, hằng số hữu tỉ (RESEARCH_SCIENCE_CODEX.md §8.2).
 *  • Mọi trạng thái của mô hình là SỐ NGUYÊN theo thang khai báo (mK, mJ, µV, nL, µm, Pa…) → tất định, băm được, phát lại được.
 *  • Tích trung gian vượt 2^53 thì chuyển sang BigInt (kiểm trước, không đoán).
 *  • Chia: làm tròn XUỐNG (về −∞) — quy ước công bố; phần dư mang sang tick sau (carry) để cộng dồn không trôi.
 * Thuần TypeScript, không phụ thuộc DOM.
 */

/** π ≈ 355/113 (sai tương đối 8,5·10⁻⁸) — hằng hữu tỉ khai báo cho lõi; trình vẽ / tham chiếu dùng Math.PI */
export const PI_NUM = 355;
export const PI_DEN = 113;
/** gia tốc trọng trường chuẩn 9,80665 m/s² (CGPM 1901) làm tròn tới mm/s² */
export const G_MM = 9807;
/** hằng số khí R = 8,314462618 J/(mol·K) (CODATA 2018) — lõi dùng 8,314 (4 chữ số) như bài mẫu §6 · 06: đơn vị mJ/(mol·K) */
export const R_MJ = 8314;
/** khối lượng riêng nước (kg/m³) ở ~4–20 °C, làm tròn */
export const RHO_WATER = 1000;
/** độ nhớt nước 20 °C ≈ 1,0016 mPa·s (NIST) → µPa·s */
export const MU_WATER_UPAS = 1002;
/** nhiệt độ phòng tham chiếu 20 °C = 293,15 K → mK */
export const T_ROOM_MK = 293150;
/** 0 °C = 273,15 K → mK */
export const ZERO_C_MK = 273150;

const SAFE = Number.MAX_SAFE_INTEGER;

/** chia lấy phần nguyên làm tròn xuống (b > 0) */
export function floorDiv(a: number, b: number): number {
  if (b <= 0) throw new RangeError("floorDiv: mẫu phải dương");
  let q = Math.floor(a / b);
  // sửa lệch làm tròn dấu phẩy động khi |a| gần 2^53
  const r = a - q * b;
  if (r < 0) q--;
  else if (r >= b) q++;
  return q;
}

/** ⌊a·b / c⌋ chính xác (c > 0) — BigInt khi tích vượt 2^53 */
export function mulDiv(a: number, b: number, c: number): number {
  if (c <= 0) throw new RangeError("mulDiv: mẫu phải dương");
  const p = a * b;
  if (Math.abs(p) <= SAFE && Number.isInteger(p)) return floorDiv(p, c);
  const A = BigInt(a) * BigInt(b);
  const C = BigInt(c);
  let q = A / C;
  if (A % C !== BigInt(0) && A < BigInt(0)) q -= BigInt(1);
  return Number(q);
}

/**
 * Chia có mang phần dư: tổng = num + carry; q = ⌊tổng / den⌋; carry' = tổng − q·den ∈ [0, den). Trả [q, carry'].
 * `num` có thể là tích lớn → truyền dạng [a, b] để nhân chính xác.
 */
export function carryDiv(num: number | readonly [number, number], den: number, carry: number): [number, number] {
  if (den <= 0) throw new RangeError("carryDiv: mẫu phải dương");
  if (typeof num === "number") {
    const t = num + carry;
    if (Math.abs(t) <= SAFE) {
      const q = floorDiv(t, den);
      return [q, t - q * den];
    }
    return carryBig(BigInt(num) + BigInt(carry), den);
  }
  const p = num[0] * num[1];
  if (Math.abs(p) <= SAFE && Math.abs(p + carry) <= SAFE) {
    const t = p + carry;
    const q = floorDiv(t, den);
    return [q, t - q * den];
  }
  return carryBig(BigInt(num[0]) * BigInt(num[1]) + BigInt(carry), den);
}
function carryBig(t: bigint, den: number): [number, number] {
  const D = BigInt(den);
  let q = t / D;
  if (t % D !== BigInt(0) && t < BigInt(0)) q -= BigInt(1);
  const r = t - q * D;
  return [Number(q), Number(r)];
}

/** căn bậc hai nguyên ⌊√n⌋ (n ≥ 0) — Newton trên BigInt khi lớn */
export function isqrt(n: number): number {
  if (n < 0) throw new RangeError("isqrt: n âm");
  if (n < 2) return n;
  if (n <= SAFE) {
    let x = Math.floor(Math.sqrt(n));
    while (x * x > n) x--;
    while ((x + 1) * (x + 1) <= n) x++;
    return x;
  }
  const N = BigInt(n);
  let x = BigInt(Math.floor(Math.sqrt(n)));
  while (x * x > N) x -= BigInt(1);
  while ((x + BigInt(1)) * (x + BigInt(1)) <= N) x += BigInt(1);
  return Number(x);
}

export function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
export const lcm = (a: number, b: number) => (a && b ? Math.abs((a / gcd(a, b)) * b) : 0);

/** chặn vào [lo, hi] */
export const clampI = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** băm FNV-1a 32 bit trộn từng số nguyên (cùng kiểu với FactorySim.hash) */
export function fnvMix(h: number, v: number): number {
  // số ngoài 32 bit: trộn phần thấp rồi phần cao
  const lo = v | 0;
  const hi = Math.floor(v / 4294967296) | 0;
  for (const w of hi ? [lo, hi] : [lo])
    for (let k = 0; k < 4; k++) {
      h ^= (w >>> (k * 8)) & 0xff;
      h = Math.imul(h, 0x01000193);
    }
  return h;
}

// ───────────── trình bày (không dùng trong lõi) ─────────────

/** số thực từ số nguyên theo thang (vd. 20100 mK, thang 1000 → 20,1) */
export const real = (v: number, scale: number) => v / scale;

/** định dạng số theo ngôn ngữ (vi: dấu phẩy thập phân, chấm nghìn) */
export function fmtNum(v: number, lang: "vi" | "en", digits = 3): string {
  if (!Number.isFinite(v)) return v > 0 ? "∞" : v < 0 ? "−∞" : "—";
  const a = Math.abs(v);
  const d = a >= 1000 ? 0 : a >= 100 ? Math.min(digits, 1) : a >= 10 ? Math.min(digits, 2) : digits;
  const s = v.toLocaleString(lang === "vi" ? "vi-VN" : "en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  return s.replace("-", "−");
}
