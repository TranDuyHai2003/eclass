/**
 * B1 · Trường NHIỄU theo chunk (RESEARCH_SANDBOX_CODEX.md §4.1, §11.1 biến 24, 31, 32): ∂C/∂t = D∇²C − κC + E rời rạc NGUYÊN.
 *  • Lưới chunk 32 × 32 phủ CẢ thế giới (2 048² → 64² ô lưới; 4 096² → 128²) — mảng đặc nhỏ, chỉ cập nhật tập HOẠT ĐỘNG (chunk có nhiễu
 *    / có nguồn và láng giềng của chúng). Mỗi NOISE_EPOCH = 40 tick, cập nhật ĐỒNG THỜI từ ảnh trạng thái cũ:
 *      F(i → j) = sign(Ci − Cj) · ⌊Dij · |Ci − Cj| / 256⌋        (đối xứng: F(j → i) = −F(i → j))
 *      Ci'      = clamp(Ci + nguồn_i − tiêu_tán_i − hấp_thụ_i − Σj F(i → j), 0, 65 535)
 *      tiêu_tán_i = ⌈k_i · Ci / 256⌉, k_i ∈ [4, 16] (theo vùng + seed; biển 5)
 *    Dij theo ĐỊA HÌNH hai chunk: biển thoáng 48, bãi + bậc 1 là 40, bậc 2 / 3 giảm 8 mỗi bậc, lệch bậc (vách) trừ thêm 8 mỗi bậc chênh,
 *    chặn trong [8, 48]; mép thế giới = 0. Vì 4·Dmax + kmax = 208 ≤ 256 nên luồng + tiêu tán không rút quá khối lượng cũ.
 *  • Bộ đếm nguồn / tiêu tán / hấp thụ / tràn trần giải thích CHÍNH XÁC chênh lệch tổng (test bảo toàn).
 *  • Nguồn: máy phát theo PHẦN CÔNG đã làm (bộ đếm `crafts` của lõi): lò ép / tách 48, máy lắp 36, máy dán 18 đơn vị mỗi mẻ (= 24 / 12
 *    mỗi 40 tick ở công danh định), máy khoan 4 / món; × preset × hệ số thiết bị seed; giữ dư (phần nghìn) giữa epoch.
 *  • Bộ lọc nhiễu (cột p0 = 2) hút tối đa 24 / chunk / epoch × tỉ lệ điện của lưới.
 */
import { hash4 } from "./hash";
import { CHUNK, REGION, type WorldGen } from "./gen";

export const NOISE_EPOCH = 40;
export const C_MAX = 65535;
/** địa hình chunk: 0 biển, 1 bãi, 2–4 bậc 1–3 */
export type ChunkTer = 0 | 1 | 2 | 3 | 4;

export class NoiseField {
  /** chunk mỗi cạnh */
  readonly nc: number;
  C: Int32Array;
  /** dư nguồn (phần nghìn đơn vị) */
  rem: Int32Array;
  /** nguồn tích luỹ trong epoch hiện tại (phần nghìn) */
  acc: Int32Array;
  /** sức hút của bộ lọc trong epoch hiện tại (đơn vị) */
  absorb: Int32Array;
  /** nguồn của epoch vừa chốt (đơn vị) — số đo hiện cho người chơi */
  lastSrc: Int32Array;
  private ter: Int8Array;
  private kk: Int8Array;
  /** đánh dấu trong tập hoạt động */
  private mark: Uint8Array;
  /** tập hoạt động (chỉ số chunk, tăng dần) */
  active: number[] = [];
  private next: Int32Array;
  epochs = 0;
  // ── sổ đo (số nguyên an toàn) ──
  sumSrc = 0;
  sumDiss = 0;
  sumAbsorb = 0;
  sumOver = 0;
  sumUnder = 0;

  constructor(
    readonly gen: WorldGen,
    readonly seed: number,
  ) {
    this.nc = gen.size / CHUNK;
    const n = this.nc * this.nc;
    this.C = new Int32Array(n);
    this.rem = new Int32Array(n);
    this.acc = new Int32Array(n);
    this.absorb = new Int32Array(n);
    this.lastSrc = new Int32Array(n);
    this.ter = new Int8Array(n).fill(-1);
    this.kk = new Int8Array(n).fill(-1);
    this.mark = new Uint8Array(n);
    this.next = new Int32Array(n);
  }

  /** địa hình đại diện của chunk: lấy mẫu 4 × 4 điểm của bộ sinh (thuần theo seed, cache) */
  terrain(i: number): ChunkTer {
    const v = this.ter[i];
    if (v >= 0) return v as ChunkTer;
    const cx = i % this.nc;
    const cy = Math.floor(i / this.nc);
    let land = 0;
    let lv = 0;
    for (let j = 0; j < 4; j++)
      for (let k = 0; k < 4; k++) {
        const f = this.gen.baseInfo(cx * CHUNK + 4 + k * 8, cy * CHUNK + 4 + j * 8);
        const l = (f & 7) - 1;
        if (l >= 0) {
          land++;
          lv += l;
        }
      }
    const t: ChunkTer = land < 4 ? 0 : (Math.min(4, 1 + Math.floor(lv / land + 0.5)) as ChunkTer);
    this.ter[i] = t;
    return t;
  }
  /** tỉ lệ đất (0–16) — dùng cho đường đi của bầy */
  landFrac(i: number): number {
    const cx = i % this.nc;
    const cy = Math.floor(i / this.nc);
    let land = 0;
    for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) if (this.gen.baseInfo(cx * CHUNK + 4 + k * 8, cy * CHUNK + 4 + j * 8) & 7) land++;
    return land;
  }
  /** hệ số tiêu tán k (4–16) */
  k(i: number): number {
    const v = this.kk[i];
    if (v >= 0) return v;
    const t = this.terrain(i);
    const cx = i % this.nc;
    const cy = Math.floor(i / this.nc);
    const rx = Math.floor((cx * CHUNK) / REGION);
    const ry = Math.floor((cy * CHUNK) / REGION);
    const k = t === 0 ? 5 : 4 + (hash4(this.seed, rx, ry, 0x4b) % 5) + (t - 1);
    this.kk[i] = Math.max(4, Math.min(16, k));
    return this.kk[i];
  }
  /** hệ số khuếch tán cạnh (i, j) — đối xứng */
  D(i: number, j: number): number {
    const a = this.terrain(i);
    const b = this.terrain(j);
    const base = (t: ChunkTer) => (t === 0 ? 48 : t <= 2 ? 40 : 40 - 8 * (t - 2));
    const d = Math.min(base(a), base(b)) - 8 * Math.abs((a === 0 ? 1 : a) - (b === 0 ? 1 : b));
    return Math.max(8, Math.min(48, d));
  }

  chunkOf(x: number, y: number): number {
    const cx = Math.floor(x / CHUNK);
    const cy = Math.floor(y / CHUNK);
    if (cx < 0 || cy < 0 || cx >= this.nc || cy >= this.nc) return -1;
    return cy * this.nc + cx;
  }
  /** cộng nguồn (phần nghìn đơn vị) vào chunk */
  emit(i: number, milli: number) {
    if (i < 0 || milli <= 0) return;
    this.acc[i] += milli;
    this.activate(i);
  }
  /** đặt sức hút của bộ lọc ở chunk cho epoch này (cộng dồn) */
  addAbsorb(i: number, units: number) {
    if (i < 0 || units <= 0) return;
    this.absorb[i] += units;
  }
  private activate(i: number) {
    if (this.mark[i] & 1) return;
    this.mark[i] |= 1;
    this.active.push(i);
  }
  total(): number {
    let s = 0;
    for (const i of this.active) s += this.C[i];
    return s;
  }

  /** một epoch khuếch tán (gọi mỗi NOISE_EPOCH tick) */
  epoch() {
    const nc = this.nc;
    // tập làm việc = hoạt động ∪ láng giềng (cạnh có luồng ≠ 0 luôn có hai đầu trong tập)
    const work: number[] = [];
    const seen = this.mark;
    for (const i of this.active) {
      if (!(seen[i] & 2)) {
        seen[i] |= 2;
        work.push(i);
      }
      const x = i % nc;
      const y = (i - x) / nc;
      if (x > 0 && !(seen[i - 1] & 2)) (seen[i - 1] |= 2), work.push(i - 1);
      if (x < nc - 1 && !(seen[i + 1] & 2)) (seen[i + 1] |= 2), work.push(i + 1);
      if (y > 0 && !(seen[i - nc] & 2)) (seen[i - nc] |= 2), work.push(i - nc);
      if (y < nc - 1 && !(seen[i + nc] & 2)) (seen[i + nc] |= 2), work.push(i + nc);
    }
    work.sort((a, b) => a - b);
    const C = this.C;
    const nx = this.next;
    for (const i of work) nx[i] = C[i];
    // luồng qua mỗi cạnh vô hướng một lần (phải, dưới), từ ảnh CŨ
    for (const i of work) {
      const x = i % nc;
      if (x < nc - 1 && seen[i + 1] & 2) {
        const j = i + 1;
        const d = C[i] - C[j];
        if (d) {
          const f = Math.sign(d) * Math.floor((this.D(i, j) * Math.abs(d)) / 256);
          nx[i] -= f;
          nx[j] += f;
        }
      }
      if (i + nc < nc * nc && seen[i + nc] & 2) {
        const j = i + nc;
        const d = C[i] - C[j];
        if (d) {
          const f = Math.sign(d) * Math.floor((this.D(i, j) * Math.abs(d)) / 256);
          nx[i] -= f;
          nx[j] += f;
        }
      }
    }
    // nguồn, tiêu tán, hấp thụ, chặn trần
    const keep: number[] = [];
    for (const i of work) {
      seen[i] &= ~3;
      let v = nx[i];
      const ci = C[i];
      if (ci > 0) {
        const diss = Math.ceil((this.k(i) * ci) / 256);
        v -= diss;
        this.sumDiss += diss;
      }
      const a = this.acc[i] + this.rem[i];
      const src = Math.floor(a / 1000);
      this.rem[i] = a - src * 1000;
      this.acc[i] = 0;
      this.lastSrc[i] = src;
      v += src;
      this.sumSrc += src;
      const ab = Math.min(this.absorb[i], Math.max(0, v));
      this.absorb[i] = 0;
      v -= ab;
      this.sumAbsorb += ab;
      if (v < 0) {
        this.sumUnder += -v;
        v = 0;
      }
      if (v > C_MAX) {
        this.sumOver += v - C_MAX;
        v = C_MAX;
      }
      nx[i] = v;
      if (v > 0 || this.rem[i] > 0) keep.push(i);
    }
    for (const i of work) C[i] = nx[i];
    for (const i of keep) seen[i] |= 1;
    this.active = keep;
    this.epochs++;
  }

  hash(h = 2166136261): number {
    const mix = (v: number) => (h = Math.imul(h ^ (v | 0), 16777619) >>> 0);
    mix(this.epochs);
    for (const i of [...this.active].sort((a, b) => a - b)) {
      mix(i);
      mix(this.C[i]);
      mix(this.rem[i]);
      mix(this.acc[i]);
    }
    return h;
  }
  /** lưu: [chunk, C, dư, nguồn đang tích] thưa + sổ đo */
  save(): { c: number[]; s: number[] } {
    const c: number[] = [];
    for (const i of [...this.active].sort((a, b) => a - b)) c.push(i, this.C[i], this.rem[i], this.acc[i]);
    return { c, s: [this.epochs, this.sumSrc, this.sumDiss, this.sumAbsorb, this.sumOver, this.sumUnder] };
  }
  load(d: { c: number[]; s: number[] }) {
    this.C.fill(0);
    this.rem.fill(0);
    this.acc.fill(0);
    this.mark.fill(0);
    this.active = [];
    for (let k = 0; k + 3 < d.c.length; k += 4) {
      const i = d.c[k];
      if (i < 0 || i >= this.C.length) continue;
      this.C[i] = d.c[k + 1];
      this.rem[i] = d.c[k + 2];
      this.acc[i] = d.c[k + 3];
      this.activate(i);
    }
    this.active.sort((a, b) => a - b);
    [this.epochs, this.sumSrc, this.sumDiss, this.sumAbsorb, this.sumOver, this.sumUnder] = d.s;
  }
  /** lưới C quanh hộp chunk [cx0, cy0, w, h] (giao diện) */
  window(cx0: number, cy0: number, w: number, h: number): number[] {
    const out: number[] = [];
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = cx0 + i;
        const y = cy0 + j;
        out.push(x < 0 || y < 0 || x >= this.nc || y >= this.nc ? 0 : this.C[y * this.nc + x]);
      }
    return out;
  }
}

/** nhiễu mỗi mẻ (phần nghìn đơn vị) theo công thức máy — 24 / 40 tick lò ép, 12 / 40 tick máy lắp ở công danh định */
export const EMIT_PER_CRAFT: Record<number, number> = { 0: 48_000, 1: 36_000, 2: 18_000, 3: 48_000 };
/** nhiễu mỗi món khoan (phần nghìn) */
export const EMIT_PER_ORE = 4_000;
/** sức hút tối đa của một bộ lọc nhiễu / epoch */
export const SILENCER_ABSORB = 24;
