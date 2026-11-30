/**
 * Băm số nguyên tất định cho bộ sinh thế giới sandbox (RESEARCH_SANDBOX_CODEX.md §2.2: "hàm băm tọa độ đã định phiên bản").
 * Chỉ dùng phép nguyên 32 bit (Math.imul, >>>) → cùng kết quả trên mọi máy / Worker / Node; không Math.random.
 */

/** trộn 32 bit (lowbias32) → số nguyên không dấu */
export function mix32(h: number): number {
  h |= 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** băm (seed, a, b, c) → uint32 */
export function hash4(seed: number, a: number, b = 0, c = 0): number {
  let h = mix32(seed ^ 0x9e3779b9);
  h = mix32(h + Math.imul(a | 0, 0x85ebca6b));
  h = mix32(h + Math.imul(b | 0, 0xc2b2ae35));
  return mix32(h + Math.imul(c | 0, 0x27d4eb2f));
}

/** số nguyên trong [0, n) từ băm */
export const pick = (h: number, n: number) => h % n;

/** căn bậc hai nguyên (⌊√n⌋, n ≥ 0) — kiểm sửa hai phía nên đúng tuyệt đối với n < 2^52 */
export function isqrt(n: number): number {
  if (n <= 0) return 0;
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

/**
 * xấp xỉ chuẩn tắc N(0, 1) dạng NGUYÊN theo phần nghìn: tổng 4 đều trên [0, 1) trừ 2, nhân √3 (phương sai 1) — dùng cho mẫu khảo sát.
 * Trả số nguyên ≈ 1000·z (|z| ≤ 3,46).
 */
export function gauss1000(seed: number, a: number, b: number, c: number): number {
  let s = 0;
  for (let k = 0; k < 4; k++) s += hash4(seed, a, b, c * 8 + k) % 10000;
  // s ∈ [0, 40 000) trung bình 20 000, phương sai 4·(10⁴)²/12 → chuẩn hoá: (s − 20 000)·√3 / 10
  return Math.trunc(((s - 20000) * 1732) / 10000);
}
