/**
 * Lưới ô THEO TRANG cho lõi mô phỏng (Giai đoạn 2 — B2 kiến trúc; RESEARCH_ARCH_CODEX.md §4 "Layout TypeScript cho mốc 10×",
 * RESEARCH_SANDBOX_CODEX.md §9.1 "Sparse pages theo tọa độ").
 *
 * Chỉ số ô LOGIC giữ nguyên nghĩa cũ `c = y·W + x` (khoá đoạn, thứ tự pha đoạn, băm, ảnh chụp, lệnh — không đổi gì). Chỉ chỗ CẤT
 * mảng theo ô là thưa: thế giới chia trang `side × side` (mặc định 32 × 32 = chunk của bộ sinh / AOI); trang được cấp khi có công
 * trình (kèm lề `PAGE_MARGIN` ô quanh nó) hoặc khi kiểm lệnh ở đó. Ô ở trang chưa cấp đọc ra TRANG RỖNG (khe 0, chỉ đọc: không
 * công trình, không đoạn). Chỉ số lưu `S = khe · side² + (y mod side) · side + (x mod side)`.
 *
 * Việc cấp trang là BỘ ĐỆM thuần: trạng thái có nghĩa (băm, ảnh chụp, digest) không phụ thuộc trang nào đã cấp — địa hình của trang
 * = nguồn địa hình (hàm của toạ độ, vd. bộ sinh theo seed) + các lệnh sửa địa hình đã ghi (`terr`). Bất biến lề: mọi ô cách một
 * công trình ≤ PAGE_MARGIN (Chebyshev) đều đã cấp → mọi phép đọc địa hình / ghi của luật (tầm tay ≤ 2, cặp ≤ 6, cột ≤ 6) nằm trong
 * trang thật.
 */

/** lề cấp trang quanh công trình (≥ tầm xa nhất của luật: cặp 6, cột 6, tay dài 2 + ô kề) */
export const PAGE_MARGIN = 8;

/** khối địa hình (mảng hàng-cột w × h) mà nguồn địa hình điền vào */
export interface TerrainBlock {
  land: Uint8Array;
  height: Uint8Array;
  tflags: Uint8Array;
  ramp: Uint8Array;
}
/** nguồn địa hình: điền khối [x0, x0 + w) × [y0, y0 + h) (toạ độ lưới của lõi, luôn nằm trong W × H) — hàm thuần của toạ độ */
export type TerrainSource = (x0: number, y0: number, w: number, h: number, out: TerrainBlock) => void;

/** nguồn mặc định = như lưới đặc mới tạo: đất xây được, cao độ 0, không cờ, không dốc */
export const flatTerrain: TerrainSource = (_x0, _y0, w, h, out) => {
  out.land.fill(1, 0, w * h);
  out.height.fill(0, 0, w * h);
  out.tflags.fill(0, 0, w * h);
  out.ramp.fill(0, 0, w * h);
};

export interface PagedOptions {
  /** log2 cạnh trang (mặc định 5 = 32 ô); test dùng 3 (8 ô) để chỉ số lưu xáo trộn mạnh */
  bits?: number;
  /** nguồn địa hình (mặc định: phẳng) */
  terrain?: TerrainSource;
  /** cấp sẵn mọi trang (test đối chứng với lưới đặc); `reverse` = cấp theo thứ tự trang ngược (khe ≠ thứ tự logic) */
  all?: boolean;
  reverse?: boolean;
}

export class PageDir {
  readonly W: number;
  readonly H: number;
  readonly bits: number;
  readonly side: number;
  readonly mask: number;
  /** ô / trang */
  readonly area: number;
  readonly PW: number;
  readonly PH: number;
  /** log2 W nếu W là luỹ thừa 2 (dịch bit thay cho chia), −1 nếu không */
  private readonly wb: number;
  /** trang (py · PW + px) → khe (0 = chưa cấp = trang rỗng) */
  readonly slot: Int32Array;
  /** khe → trang (khe 0 = −1) */
  readonly pages: number[] = [-1];
  /** tăng mỗi lần cấp trang (vô hiệu bộ đệm thứ tự) */
  version = 0;
  private ordV = -1;
  private ord = new Int32Array(0);

  constructor(W: number, H: number, bits = 5) {
    if (!(bits >= 2 && bits <= 8)) throw new Error("paged: bits ngoài [2, 8]");
    this.W = W;
    this.H = H;
    this.bits = bits;
    this.side = 1 << bits;
    this.mask = this.side - 1;
    this.area = this.side * this.side;
    this.PW = Math.ceil(W / this.side);
    this.PH = Math.ceil(H / this.side);
    this.wb = W > 0 && (W & (W - 1)) === 0 ? Math.round(Math.log2(W)) : -1;
    this.slot = new Int32Array(this.PW * this.PH);
  }

  /** số khe (kể cả khe rỗng 0) */
  get n() {
    return this.pages.length;
  }

  /** chỉ số LƯU của ô logic c (0 ≤ c < W·H); ô ở trang chưa cấp → trang rỗng (khe 0) */
  at(c: number): number {
    let x: number;
    let y: number;
    if (this.wb >= 0) {
      y = c >> this.wb;
      x = c & (this.W - 1);
    } else {
      y = (c / this.W) | 0;
      x = c - y * this.W;
    }
    const b = this.bits;
    return (this.slot[(y >> b) * this.PW + (x >> b)] << (b + b)) | ((y & this.mask) << b) | (x & this.mask);
  }

  /** trang của ô (x, y) */
  pageAt(x: number, y: number) {
    return (y >> this.bits) * this.PW + (x >> this.bits);
  }
  has(pid: number) {
    return this.slot[pid] > 0;
  }
  /** cấp khe cho trang (trả khe mới; gọi qua FactorySim — lõi cấp mảng + điền địa hình) */
  add(pid: number): number {
    const s = this.pages.length;
    this.pages.push(pid);
    this.slot[pid] = s;
    this.version++;
    return s;
  }

  /** các trang giao với hình vuông [x − r, x + r] × [y − r, y + r] (cắt theo lưới) chưa cấp — theo thứ tự trang tăng */
  missingAround(x: number, y: number, r: number, out: number[]): number[] {
    const b = this.bits;
    const px0 = Math.max(0, (x - r) >> b);
    const py0 = Math.max(0, (y - r) >> b);
    const px1 = Math.min(this.PW - 1, (x + r) >> b);
    const py1 = Math.min(this.PH - 1, (y + r) >> b);
    for (let py = py0; py <= py1; py++)
      for (let px = px0; px <= px1; px++) {
        const p = py * this.PW + px;
        if (this.slot[p] === 0) out.push(p);
      }
    return out;
  }

  /** mọi ô logic (trong W × H) của các trang đã cấp, theo thứ tự logic tăng — cho các vòng quét toàn lưới (đặc: 0..N−1) */
  order(): Int32Array {
    if (this.ordV === this.version) return this.ord;
    const live = this.pages.slice(1).sort((a, b) => a - b);
    let n = 0;
    for (const p of live) n += this.cellsIn(p);
    const out = new Int32Array(n);
    let k = 0;
    // theo dải trang (py) → hàng ô → trang trong dải (px tăng) → cột
    let i = 0;
    while (i < live.length) {
      const py = Math.floor(live[i] / this.PW);
      let j = i;
      while (j < live.length && Math.floor(live[j] / this.PW) === py) j++;
      const y0 = py << this.bits;
      const y1 = Math.min(this.H, y0 + this.side);
      for (let y = y0; y < y1; y++)
        for (let q = i; q < j; q++) {
          const x0 = (live[q] % this.PW) << this.bits;
          const x1 = Math.min(this.W, x0 + this.side);
          for (let x = x0; x < x1; x++) out[k++] = y * this.W + x;
        }
      i = j;
    }
    this.ord = out;
    this.ordV = this.version;
    return out;
  }

  /** số ô hợp lệ (trong W × H) của trang */
  cellsIn(pid: number) {
    const x0 = (pid % this.PW) << this.bits;
    const y0 = Math.floor(pid / this.PW) << this.bits;
    return (Math.min(this.W, x0 + this.side) - x0) * (Math.min(this.H, y0 + this.side) - y0);
  }

  clone(): PageDir {
    const p = new PageDir(this.W, this.H, this.bits);
    p.slot.set(this.slot);
    p.pages.length = 0;
    p.pages.push(...this.pages);
    p.version = this.version;
    return p;
  }
}
