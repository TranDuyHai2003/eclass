/**
 * Quần đảo Mạch Nguồn — bộ sinh thế giới sandbox TẤT ĐỊNH theo seed (RESEARCH_SANDBOX_CODEX.md §2.1–2.2, §11.1 biến 1–11).
 *
 *  • Thế giới `size × size` ô (mặc định 2 048², tuỳ chọn 4 096²), chia VÙNG 256 × 256 (đồ thị đảo) và CHUNK 32 × 32 (đơn vị dựng / lưu).
 *  • Mọi ô là HÀM THUẦN của (seed, x, y): value noise nguyên 4 octave (bước 128 / 64 / 32 / 16, trọng số 8 / 4 / 2 / 1, nội suy
 *    smoothstep Q12) + nón đảo `1024 − ⌊1024·d / r⌋` (d = căn nguyên) → hai máy dựng cùng một mép chunk độc lập với thứ tự khám phá.
 *  • Lượng tử: h < 0 biển; 0–95 bãi (bậc 0); 96–319 / 320–639 / ≥ 640 là bậc 1 / 2 / 3. Lệch bậc = vách, trừ "khối dốc" 8 × 8
 *    chọn theo băm (một phần tư) → mỗi vách dài có lối dốc. Dải đá cứng (cấm khoan) theo noise sống núi; mỏm đá (vật cản) trên cao.
 *  • Mỏ theo cụm trong mỗi đảo: loại (cát / vỏ), tâm, bán kính lộ ra khi khảo sát vùng; TRỮ LƯỢNG R0, TỐC ĐỘ khoan, ĐỘ TINH KHIẾT là
 *    ẩn số (chỉ lộ dần bằng khảo sát mẫu — survey.ts).
 *  • Điểm xuất phát: đảo bắt buộc ở 4 vùng giữa, bến A trên nền phẳng 7 × 7, mỏ cát đầu cách 16–34 ô CÓ ĐƯỜNG ĐI (BFS theo luật cạnh
 *    của lõi: cùng bậc hoặc qua dốc) ≤ 96 ô — không có thì khoét dốc bắt buộc dọc đường lệch ≤ 1 bậc (vẫn tất định).
 * Không phụ thuộc DOM / three: Worker, luồng chính (vẽ bản đồ khảo sát) và test dùng chung. Đổi công thức → tăng WORLD_GEN_VERSION.
 */
import { ITEM, TER, type L2 } from "../defs";
import { hash4, isqrt } from "./hash";

export const WORLD_GEN_VERSION = 1;
/** vùng sinh (đồ thị đảo) */
export const REGION = 256;
/** chunk dựng / lưu */
export const CHUNK = 32;
/** dải biển cố định quanh mép thế giới */
const EDGE = 16;

/**
 * cờ quặng trong `tflags` của lõi (bit chưa dùng của TER): lõi KHÔNG đọc (chỉ băm / ảnh chụp mang theo) — sandbox dùng để biết ô đặt
 * máy khoan, lớp phủ vẽ vệt quặng.
 */
export const ORE = { SAND: 8, SHELL: 16 } as const;
export const ORE_MASK = ORE.SAND | ORE.SHELL;
export const oreItem = (flags: number) => (flags & ORE.SAND ? ITEM.SAND : flags & ORE.SHELL ? ITEM.SHELL : 0);

// ───────────── preset (§1.2) ─────────────

export type PresetId = "peace" | "class" | "std" | "hard";
export interface Preset {
  id: PresetId;
  name: L2;
  /** hệ số tồn lượng mỏ (phần nghìn) */
  mine: number;
  /** hệ số deadline đơn hàng (phần nghìn) */
  deadline: number;
  /** xu khởi đầu */
  credits: number;
  /** hệ số giá khảo sát (phần nghìn) */
  survey: number;
  /** độ lệch nhu cầu tối đa (phần trăm) — lượng đơn hàng */
  demand: number;
  /** Bầy Vân Rỗng (B1 — world/b1cfg.ts có thông số đầy đủ) — Hoà bình luôn tắt */
  swarm: boolean;
  desc: L2;
}
export const PRESETS: Record<PresetId, Preset> = {
  peace: {
    id: "peace",
    name: { vi: "Hoà bình", en: "Peaceful" },
    mine: 1400,
    deadline: 1250,
    credits: 120,
    survey: 800,
    demand: 10,
    swarm: false,
    desc: { vi: "Kinh tế, thị trường, đối thủ AI, khảo sát, xây đầy đủ — không bầy, thời tiết chỉ để quan sát, mỏ đầu ×1,4", en: "Full economy, market, AI rival, survey and building — no swarm, weather is observe-only, starting mines ×1.4" },
  },
  class: {
    id: "class",
    name: { vi: "Lớp học", en: "Classroom" },
    mine: 1300,
    deadline: 1500,
    credits: 100,
    survey: 900,
    demand: 12,
    swarm: true,
    desc: { vi: "Hạn đơn ×1,5, mỏ ×1,3 — bầy nhẹ sau 20 phút, thiên tai ×0,45, cảnh báo trước 120 s", en: "Deadlines ×1.5, mines ×1.3 — light swarm after 20 min, hazards ×0.45, 120 s warnings" },
  },
  std: {
    id: "std",
    name: { vi: "Chuẩn", en: "Standard" },
    mine: 1000,
    deadline: 1000,
    credits: 80,
    survey: 1000,
    demand: 25,
    swarm: true,
    desc: { vi: "Thông số tham chiếu — bầy sau 12 phút, thiên tai ×1, cảnh báo trước 60 s", en: "Reference numbers — swarm after 12 min, hazards ×1, 60 s warnings" },
  },
  hard: {
    id: "hard",
    name: { vi: "Khắc nghiệt", en: "Harsh" },
    mine: 800,
    deadline: 800,
    credits: 60,
    survey: 1200,
    demand: 35,
    swarm: true,
    desc: { vi: "Mỏ ×0,8, hạn ×0,8, khảo sát đắt hơn — bầy sau 8 phút, thiên tai ×1,35, cảnh báo 45 s", en: "Mines ×0.8, deadlines ×0.8, pricier surveys — swarm after 8 min, hazards ×1.35, 45 s warnings" },
  },
};
export const PRESET_IDS: PresetId[] = ["peace", "class", "std", "hard"];
export const WORLD_SIZES = [2048, 4096] as const;

export interface WorldCfg {
  seed: number;
  size: number;
  preset: PresetId;
}

// ───────────── mỏ ─────────────

export interface Deposit {
  /** (vùng · 8 + k) — ổn định theo seed */
  id: number;
  rx: number;
  ry: number;
  x: number;
  y: number;
  /** bán kính vệt quặng (ô) */
  rad: number;
  item: number;
  /** — ẩn số — trữ lượng ban đầu (món, đã nhân preset) */
  R0: number;
  /** — ẩn số — tốc độ danh định MỖI máy khoan (món / giờ) trước độ tinh khiết */
  rate: number;
  /** — ẩn số — độ tinh khiết (%) */
  purity: number;
}

export interface StartSite {
  region: [number, number];
  dockA: [number, number];
  dockB: [number, number];
  /** mỏ cát đầu (id) + mỏ vỏ đầu (id, có thể −1) */
  sand: number;
  shell: number;
  /** độ dài đường đi (ô) bến A → mỏ cát đầu */
  pathLen: number;
  /** cạnh dốc khoét bắt buộc: khoá ô·2 + (0 Đông | 1 Nam) */
  forced: number[];
}

/** dữ liệu một chunk (CHUNK × CHUNK, hàng ngang) — đúng định dạng mảng ô của lõi */
export interface ChunkData {
  cx: number;
  cy: number;
  land: Uint8Array;
  height: Uint8Array;
  tflags: Uint8Array;
  ramp: Uint8Array;
}

// cờ ô nội bộ (baseInfo): 3 bit thấp = bậc + 1 (0 = biển)
const F_ROCK = 8;
const F_NOBORE = 16;

const smooth = (t: number) => Math.floor((t * t * (12288 - 2 * t)) / 16777216);

export class WorldGen {
  readonly seed: number;
  readonly size: number;
  readonly preset: Preset;
  /** số vùng mỗi cạnh */
  readonly regions: number;
  /** đảo theo vùng: cx, cy, r (r = 0: không có đảo); −2 = chưa tính */
  private isl: Int32Array;
  private deps = new Map<number, Deposit[]>();
  private startSite: StartSite | null = null;
  private starting = false;
  /** cache thông tin nền trong lúc tìm điểm xuất phát (BFS nhiều lần trên cùng vùng) */
  private infoCache: Map<number, number> | null = null;
  private forcedSet: Set<number> | null = null;
  private chunks = new Map<number, ChunkData>();
  /** bề rộng dải đá cứng (|noise sống núi| < band), theo seed */
  private readonly band: number;

  constructor(cfg: WorldCfg) {
    this.seed = cfg.seed >>> 0;
    this.size = Math.max(REGION * 2, Math.min(16384, Math.round(cfg.size / REGION) * REGION));
    this.preset = PRESETS[cfg.preset] ?? PRESETS.peace;
    this.regions = this.size / REGION;
    this.isl = new Int32Array(this.regions * this.regions * 3).fill(-2);
    this.band = 50 + (hash4(this.seed, 5, 5, 16) % 50);
  }

  // ───────────── noise ─────────────

  private lattice(salt: number, ix: number, iy: number) {
    return (hash4(this.seed, ix, iy, salt) & 2047) - 1024;
  }
  /** value noise một octave, dải [−1024, 1023] */
  vnoise(salt: number, x: number, y: number, S: number) {
    const ix = Math.floor(x / S);
    const iy = Math.floor(y / S);
    const tx = smooth(Math.floor(((x - ix * S) * 4096) / S));
    const ty = smooth(Math.floor(((y - iy * S) * 4096) / S));
    const a = this.lattice(salt, ix, iy);
    const b = this.lattice(salt, ix + 1, iy);
    const c = this.lattice(salt, ix, iy + 1);
    const d = this.lattice(salt, ix + 1, iy + 1);
    const ab = a + Math.floor(((b - a) * tx) / 4096);
    const cd = c + Math.floor(((d - c) * tx) / 4096);
    return ab + Math.floor(((cd - ab) * ty) / 4096);
  }
  /** noise 4 octave N = ⌊(8·N128 + 4·N64 + 2·N32 + N16) / 15⌋ */
  noise4(x: number, y: number) {
    return Math.floor((8 * this.vnoise(1, x, y, 128) + 4 * this.vnoise(2, x, y, 64) + 2 * this.vnoise(3, x, y, 32) + this.vnoise(4, x, y, 16)) / 15);
  }

  // ───────────── đảo ─────────────

  /** vùng xuất phát: một trong 4 vùng giữa, theo seed */
  startRegion(): [number, number] {
    const h = hash4(this.seed, 77, 0, 0);
    const m = this.regions / 2 - 1;
    return [m + (h & 1), m + ((h >>> 1) & 1)];
  }
  /** đảo của vùng: [cx, cy, r] (r = 0 → không đảo) */
  island(rx: number, ry: number): [number, number, number] {
    if (rx < 0 || ry < 0 || rx >= this.regions || ry >= this.regions) return [0, 0, 0];
    const k = (ry * this.regions + rx) * 3;
    if (this.isl[k + 2] === -2) {
      const h = hash4(this.seed, rx, ry, 11);
      const [sx, sy] = this.startRegion();
      const start = rx === sx && ry === sy;
      // mật độ tâm đảo 55–75 % theo seed (biến 2)
      const dens = 55 + (hash4(this.seed, 3, 3, 12) % 21);
      const has = start || h % 100 < dens;
      const jx = start ? (hash4(this.seed, rx, ry, 13) % 49) - 24 : (hash4(this.seed, rx, ry, 13) % 97) - 48;
      const jy = start ? (hash4(this.seed, rx, ry, 14) % 49) - 24 : (hash4(this.seed, rx, ry, 14) % 97) - 48;
      this.isl[k] = rx * REGION + REGION / 2 + jx;
      this.isl[k + 1] = ry * REGION + REGION / 2 + jy;
      this.isl[k + 2] = !has ? 0 : start ? 104 : 48 + (hash4(this.seed, rx, ry, 15) % 61);
    }
    return [this.isl[k], this.isl[k + 1], this.isl[k + 2]];
  }

  /** cao độ thô (số nguyên; < 0 là biển) */
  raw(x: number, y: number): number {
    if (x < EDGE || y < EDGE || x >= this.size - EDGE || y >= this.size - EDGE) return -512;
    return this.heightFrom(x, y, this.noise4(x, y));
  }
  /** cao độ từ noise đã tính: max các nón đảo lân cận (3 × 3 vùng) */
  private heightFrom(x: number, y: number, n: number): number {
    const rx = Math.floor(x / REGION);
    const ry = Math.floor(y / REGION);
    let best = -512 + Math.floor(n / 4);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const [cx, cy, r] = this.island(rx + dx, ry + dy);
        if (!r) continue;
        const ddx = x - cx;
        const ddy = y - cy;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 > (r + 140) * (r + 140)) continue;
        const h = 1024 - Math.floor((1024 * isqrt(d2)) / r) + Math.floor(n / 4);
        if (h > best) best = h;
      }
    return best;
  }
  /** cờ nền từ cao độ + noise mỏm đá + noise sống núi */
  private infoFrom(h: number, rock: number, ridge: number): number {
    if (h < 0) return 0;
    const lv = h < 96 ? 0 : h < 320 ? 1 : h < 640 ? 2 : 3;
    let f = lv + 1;
    // mỏm đá trên bậc ≥ 2 (vật cản, không xây — hầm vẫn đào qua được)
    if (lv >= 2 && rock > 700) f |= F_ROCK;
    // dải đá cứng cấm khoan (biến 5): sống núi |noise| nhỏ, bề rộng theo seed
    if (lv >= 1 && Math.abs(ridge) < this.band) f |= F_NOBORE;
    return f;
  }

  /** thông tin nền một ô (không quặng): 3 bit thấp = bậc + 1 (0 = biển), F_ROCK, F_NOBORE */
  baseInfo(x: number, y: number): number {
    const ic = this.infoCache;
    if (ic) {
      const k = y * this.size + x;
      const v = ic.get(k);
      if (v !== undefined) return v;
      const f = this.baseInfo0(x, y);
      ic.set(k, f);
      return f;
    }
    return this.baseInfo0(x, y);
  }
  private baseInfo0(x: number, y: number): number {
    if (x < EDGE || y < EDGE || x >= this.size - EDGE || y >= this.size - EDGE) return 0;
    const h = this.raw(x, y);
    if (h < 0) return 0;
    return this.infoFrom(h, this.vnoise(9, x, y, 16), this.vnoise(7, x, y, 64) + (this.vnoise(8, x, y, 32) >> 1));
  }

  /** value noise cho cả khối [x0, x0 + w) × [y0, y0 + h): cộng `k ×` giá trị vào `out` (cùng kết quả từng ô như vnoise) */
  private vblock(salt: number, x0: number, y0: number, w: number, h: number, S: number, k: number, out: Int32Array) {
    const ix0 = Math.floor(x0 / S);
    const iy0 = Math.floor(y0 / S);
    const nx = Math.floor((x0 + w - 1) / S) - ix0 + 2;
    const ny = Math.floor((y0 + h - 1) / S) - iy0 + 2;
    const L = new Int32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) L[j * nx + i] = this.lattice(salt, ix0 + i, iy0 + j);
    for (let j = 0; j < h; j++) {
      const y = y0 + j;
      const iy = Math.floor(y / S);
      const ty = smooth(Math.floor(((y - iy * S) * 4096) / S));
      const r0 = (iy - iy0) * nx;
      for (let i = 0; i < w; i++) {
        const x = x0 + i;
        const ix = Math.floor(x / S);
        const tx = smooth(Math.floor(((x - ix * S) * 4096) / S));
        const q = r0 + (ix - ix0);
        const a = L[q];
        const b = L[q + 1];
        const c = L[q + nx];
        const d = L[q + nx + 1];
        const ab = a + Math.floor(((b - a) * tx) / 4096);
        const cd = c + Math.floor(((d - c) * tx) / 4096);
        out[j * w + i] += k * (ab + Math.floor(((cd - ab) * ty) / 4096));
      }
    }
  }
  /** thông tin nền cho cả khối (nhanh hơn baseInfo từng ô ~5×, cùng kết quả — test kiểm) */
  infoBlock(x0: number, y0: number, w: number, h: number): Int32Array {
    const n = w * h;
    const n4 = new Int32Array(n);
    this.vblock(1, x0, y0, w, h, 128, 8, n4);
    this.vblock(2, x0, y0, w, h, 64, 4, n4);
    this.vblock(3, x0, y0, w, h, 32, 2, n4);
    this.vblock(4, x0, y0, w, h, 16, 1, n4);
    const rock = new Int32Array(n);
    this.vblock(9, x0, y0, w, h, 16, 1, rock);
    const r1 = new Int32Array(n);
    this.vblock(7, x0, y0, w, h, 64, 1, r1);
    const r2 = new Int32Array(n);
    this.vblock(8, x0, y0, w, h, 32, 1, r2);
    const out = new Int32Array(n);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = x0 + i;
        const y = y0 + j;
        const c = j * w + i;
        if (x < EDGE || y < EDGE || x >= this.size - EDGE || y >= this.size - EDGE) continue;
        const hh = this.heightFrom(x, y, Math.floor(n4[c] / 15));
        out[c] = this.infoFrom(hh, rock[c], r1[c] + (r2[c] >> 1));
      }
    return out;
  }
  /** bậc (−1 = biển) */
  level(x: number, y: number) {
    return (this.baseInfo(x, y) & 7) - 1;
  }

  /** cạnh (x, y) → kề theo d (0 Đông / 1 Nam) là dốc nếu lệch đúng một bậc + (khối dốc 8 × 8 theo băm hoặc dốc khoét bắt buộc) */
  private rampEdge(x: number, y: number, d: 0 | 1, a: number, b: number): boolean {
    if (!(a & 7) || !(b & 7) || a & F_ROCK || b & F_ROCK) return false;
    const dl = (a & 7) - (b & 7);
    if (dl !== 1 && dl !== -1) return false;
    if (hash4(this.seed, x >> 3, y >> 3, 20 + d) % 4 === 0) return true;
    return !!this.forced()?.has((y * this.size + x) * 2 + d);
  }
  private forced(): Set<number> | null {
    if (this.forcedSet) return this.forcedSet;
    // tính điểm xuất phát (có thể khoét dốc) — trong lúc tìm, forcedSet tạm rỗng
    this.forcedSet = new Set();
    this.forcedSet = new Set(this.start().forced);
    return this.forcedSet;
  }

  // ───────────── mỏ theo vùng ─────────────

  /** các mỏ của vùng (rx, ry), theo id tăng dần */
  deposits(rx: number, ry: number): Deposit[] {
    if (rx < 0 || ry < 0 || rx >= this.regions || ry >= this.regions) return [];
    const key = ry * this.regions + rx;
    const got = this.deps.get(key);
    if (got) return got;
    const out: Deposit[] = [];
    this.deps.set(key, out);
    const [cx, cy, r] = this.island(rx, ry);
    if (!r) return out;
    const base = key * 8;
    const [sx, sy] = this.startRegion();
    const start = rx === sx && ry === sy;
    const n = 3 + (hash4(this.seed, rx, ry, 30) % 4);
    for (let k = 0; k < n; k++) {
      for (let t = 0; t < 10; t++) {
        const h = hash4(this.seed, rx, ry, 31 + k * 16 + t);
        const ang = (h % 3600) / 3600;
        const dist = Math.floor((((h >>> 12) % 1000) * r * 8) / 10000);
        // toạ độ: cos / sin qua bảng nguyên 64 hướng (tránh sai số lượng giác giữa máy)
        const a = Math.floor(ang * 64);
        const x = cx + Math.trunc((dist * COS64[a]) / 1024);
        const y = cy + Math.trunc((dist * SIN64[a]) / 1024);
        const f = this.baseInfo(x, y);
        if ((f & 7) < 2 || f & F_ROCK) continue;
        out.push(this.makeDeposit(base + k, rx, ry, x, y, k));
        break;
      }
    }
    // vùng xuất phát: start() thay mỏ 0 / 1 bằng mỏ cát / vỏ bảo đảm (sửa tại chỗ mảng đã cache)
    if (start && !this.startSite && !this.starting) this.start();
    return out;
  }
  private makeDeposit(id: number, rx: number, ry: number, x: number, y: number, k: number): Deposit {
    const h = (salt: number) => hash4(this.seed, rx * 64 + k, ry, 40 + salt);
    const item = h(0) % 100 < 62 ? ITEM.SAND : ITEM.SHELL;
    // trữ lượng log-đều 2 400 … 48 000 (biến 9), tốc độ khoan 12–48/phút (720–2 880/giờ), tinh khiết 55–100 % (biến 10, 11)
    const u = (h(1) % 1000) / 1000;
    const R = Math.floor(2400 * Math.pow(20, u));
    return {
      id,
      rx,
      ry,
      x,
      y,
      rad: 3 + (h(2) % 4),
      item,
      R0: Math.floor((R * this.preset.mine) / 1000),
      rate: 720 + (h(3) % 2161),
      purity: 55 + (h(4) % 46),
    };
  }
  /** mỏ theo id */
  depositById(id: number): Deposit | undefined {
    const key = Math.floor(id / 8);
    const rx = key % this.regions;
    const ry = Math.floor(key / this.regions);
    if (key >= this.regions * this.regions) return undefined;
    this.start();
    return this.deposits(rx, ry).find((d) => d.id === id);
  }
  /** mỏ phủ ô (x, y) — mỏ id nhỏ nhất trước */
  depositAt(x: number, y: number): Deposit | undefined {
    const rx = Math.floor(x / REGION);
    const ry = Math.floor(y / REGION);
    this.start();
    let best: Deposit | undefined;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        for (const d of this.deposits(rx + dx, ry + dy)) {
          const ex = x - d.x;
          const ey = y - d.y;
          if (ex * ex + ey * ey <= d.rad * d.rad && (!best || d.id < best.id)) best = d;
        }
    if (!best) return undefined;
    const f = this.baseInfo(x, y);
    return f & 7 && !(f & F_ROCK) ? best : undefined;
  }

  // ───────────── điểm xuất phát ─────────────

  /** điểm xuất phát (tính một lần, có kiểm đường đi) */
  start(): StartSite {
    if (this.startSite) return this.startSite;
    this.starting = true;
    this.infoCache = new Map();
    const [rx, ry] = this.startRegion();
    const [cx, cy] = this.island(rx, ry);
    // tạm: chưa có dốc khoét
    if (!this.forcedSet) this.forcedSet = new Set();
    const flat = (x: number, y: number, rad: number) => {
      const f0 = this.baseInfo(x, y);
      const lv = f0 & 7;
      if (lv < 2 || f0 & (F_ROCK | F_NOBORE)) return false;
      for (let dy = -rad; dy <= rad; dy++)
        for (let dx = -rad; dx <= rad; dx++) {
          const f = this.baseInfo(x + dx, y + dy);
          if ((f & 7) !== lv || f & F_ROCK) return false;
        }
      return true;
    };
    let dock: [number, number] = [cx, cy];
    outer: for (let d = 0; d <= 70; d++)
      for (let k = 0; k < Math.max(1, d * 8); k++) {
        const [ox, oy] = ringPoint(d, k);
        if (flat(cx + ox, cy + oy, 3)) {
          dock = [cx + ox, cy + oy];
          break outer;
        }
      }
    const forced: number[] = [];
    const tryDep = (salt: number, item: number, dMin: number, dMax: number, exclude: [number, number] | null): { x: number; y: number; len: number } | null => {
      for (let pass = 0; pass < 2; pass++)
        for (let t = 0; t < 48; t++) {
          const h = hash4(this.seed, 900 + salt, t, pass);
          const a = h % 64;
          const dist = dMin + ((h >>> 8) % (dMax - dMin + 1));
          const x = dock[0] + Math.trunc((dist * COS64[a]) / 1024);
          const y = dock[1] + Math.trunc((dist * SIN64[a]) / 1024);
          if (exclude && Math.abs(x - exclude[0]) + Math.abs(y - exclude[1]) < 14) continue;
          if (!flat(x, y, 1)) continue;
          const p = this.path(dock[0], dock[1], x, y, 96, pass === 1);
          if (!p) continue;
          if (pass === 1) forced.push(...p.ramps);
          return { x, y, len: p.len };
        }
      void item;
      return null;
    };
    const sand = tryDep(1, ITEM.SAND, 16, 34, null) ?? { x: dock[0] + 6, y: dock[1], len: 6 };
    const shell = tryDep(2, ITEM.SHELL, 22, 46, [sand.x, sand.y]);
    let dockB: [number, number] = [dock[0], dock[1] + 8];
    for (let t = 0; t < 64; t++) {
      const h = hash4(this.seed, 950, t, 0);
      const a = h % 64;
      const dist = 28 + ((h >>> 8) % 21);
      const x = dock[0] + Math.trunc((dist * COS64[a]) / 1024);
      const y = dock[1] + Math.trunc((dist * SIN64[a]) / 1024);
      if (Math.abs(x - sand.x) + Math.abs(y - sand.y) < 10 || (shell && Math.abs(x - shell.x) + Math.abs(y - shell.y) < 10)) continue;
      if (!flat(x, y, 1)) continue;
      if (!this.path(dock[0], dock[1], x, y, 140, false)) continue;
      dockB = [x, y];
      break;
    }
    // thay mỏ 0 / 1 của vùng xuất phát
    const list = this.deposits(rx, ry);
    const key = ry * this.regions + rx;
    const sDep = this.makeDeposit(key * 8, rx, ry, sand.x, sand.y, 0);
    sDep.item = ITEM.SAND;
    sDep.rad = Math.max(4, sDep.rad);
    sDep.R0 = Math.max(sDep.R0, Math.floor((6000 * this.preset.mine) / 1000));
    sDep.purity = Math.max(80, sDep.purity);
    sDep.rate = Math.max(1800, sDep.rate);
    list[0] = sDep;
    if (shell) {
      const hDep = this.makeDeposit(key * 8 + 1, rx, ry, shell.x, shell.y, 1);
      hDep.item = ITEM.SHELL;
      hDep.R0 = Math.max(hDep.R0, Math.floor((4000 * this.preset.mine) / 1000));
      hDep.purity = Math.max(70, hDep.purity);
      hDep.rate = Math.max(1200, hDep.rate);
      if (list.length > 1) list[1] = hDep;
      else list.push(hDep);
    }
    list.sort((a, b) => a.id - b.id);
    this.startSite = { region: [rx, ry], dockA: dock, dockB, sand: key * 8, shell: shell ? key * 8 + 1 : -1, pathLen: sand.len, forced };
    this.forcedSet = new Set(forced);
    this.chunks.clear();
    this.infoCache = null;
    this.starting = false;
    return this.startSite;
  }

  /**
   * Đường đi BFS từ (ax, ay) tới (bx, by) theo luật cạnh của lõi (đất, không mỏm đá; cùng bậc hoặc qua cạnh dốc), dài ≤ maxLen.
   * `carve` = cho phép bước lệch đúng một bậc không có dốc (trả các cạnh cần khoét dốc).
   */
  path(ax: number, ay: number, bx: number, by: number, maxLen: number, carve = false): { len: number; ramps: number[] } | null {
    const R = maxLen + 2;
    const S = 2 * R + 1;
    const ox = ax - R;
    const oy = ay - R;
    const dist = new Int16Array(S * S).fill(-1);
    const from = new Int32Array(S * S).fill(-1);
    const info = new Int16Array(S * S).fill(-1);
    const inf = (x: number, y: number) => {
      const i = (y - oy) * S + (x - ox);
      if (info[i] < 0) info[i] = this.baseInfo(x, y);
      return info[i];
    };
    const q = new Int32Array(S * S);
    let qh = 0;
    let qt = 0;
    const si = R * S + R;
    dist[si] = 0;
    q[qt++] = si;
    const DX = [1, 0, -1, 0];
    const DY = [0, 1, 0, -1];
    while (qh < qt) {
      const i = q[qh++];
      const x = (i % S) + ox;
      const y = Math.floor(i / S) + oy;
      if (x === bx && y === by) {
        const ramps: number[] = [];
        let j = i;
        while (from[j] >= 0) {
          const p = from[j];
          const px = (p % S) + ox;
          const py = Math.floor(p / S) + oy;
          const jx = (j % S) + ox;
          const jy = Math.floor(j / S) + oy;
          const a = inf(px, py);
          const b = inf(jx, jy);
          if ((a & 7) !== (b & 7)) {
            // khoá cạnh theo ô nhỏ hơn (Đông / Nam)
            const [ex, ey, d] = jx > px ? [px, py, 0] : jx < px ? [jx, jy, 0] : jy > py ? [px, py, 1] : [jx, jy, 1];
            ramps.push((ey * this.size + ex) * 2 + d);
          }
          j = p;
        }
        return { len: dist[i], ramps: ramps.sort((u, v) => u - v) };
      }
      if (dist[i] >= maxLen) continue;
      const a = inf(x, y);
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (nx - ox < 0 || ny - oy < 0 || nx - ox >= S || ny - oy >= S) continue;
        const j = (ny - oy) * S + (nx - ox);
        if (dist[j] >= 0) continue;
        const b = inf(nx, ny);
        if (!(b & 7) || b & F_ROCK) continue;
        const dl = (b & 7) - (a & 7);
        let ok = dl === 0;
        if (!ok && (dl === 1 || dl === -1)) {
          const [ex, ey, dd] = d === 0 ? [x, y, 0] : d === 2 ? [nx, ny, 0] : d === 1 ? [x, y, 1] : [nx, ny, 1];
          ok = carve || this.rampEdge(ex, ey, dd as 0 | 1, d === 0 || d === 1 ? a : b, d === 0 || d === 1 ? b : a);
        }
        if (!ok) continue;
        dist[j] = dist[i] + 1;
        from[j] = i;
        q[qt++] = j;
      }
    }
    return null;
  }

  // ───────────── chunk ─────────────

  /** dữ liệu chunk (cx, cy) — tính lại thuần từ seed; cache tối đa 512 chunk */
  chunk(cx: number, cy: number): ChunkData {
    this.start();
    const key = cy * 65536 + cx;
    const got = this.chunks.get(key);
    if (got) {
      this.chunks.delete(key);
      this.chunks.set(key, got);
      return got;
    }
    const C = CHUNK;
    const B = C + 2;
    const info = this.infoBlock(cx * C - 1, cy * C - 1, B, B);
    const land = new Uint8Array(C * C);
    const height = new Uint8Array(C * C);
    const tflags = new Uint8Array(C * C);
    const ramp = new Uint8Array(C * C);
    const rx0 = Math.floor((cx * C) / REGION);
    const ry0 = Math.floor((cy * C) / REGION);
    const near: Deposit[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near.push(...this.deposits(rx0 + dx, ry0 + dy));
    for (let j = 0; j < C; j++)
      for (let i = 0; i < C; i++) {
        const f = info[(j + 1) * B + (i + 1)];
        const c = j * C + i;
        const x = cx * C + i;
        const y = cy * C + j;
        if (!(f & 7)) {
          tflags[c] = TER.WATER;
          continue;
        }
        height[c] = (f & 7) - 1;
        land[c] = f & F_ROCK ? 0 : 1;
        if (f & F_NOBORE) tflags[c] |= TER.NOBORE;
        if (!(f & F_ROCK)) {
          let best: Deposit | undefined;
          for (const d of near) {
            const ex = x - d.x;
            const ey = y - d.y;
            if (ex * ex + ey * ey <= d.rad * d.rad && (!best || d.id < best.id)) best = d;
          }
          if (best) tflags[c] |= best.item === ITEM.SAND ? ORE.SAND : ORE.SHELL;
        }
        // dốc: Đông (bit 0) / Nam (bit 1) / Tây (bit 2) / Bắc (bit 3) — cạnh Tây / Bắc tính theo ô kề (khoá theo ô nhỏ hơn)
        const e = info[(j + 1) * B + (i + 2)];
        const s = info[(j + 2) * B + (i + 1)];
        const w = info[(j + 1) * B + i];
        const n = info[j * B + (i + 1)];
        if (this.rampEdge(x, y, 0, f, e)) ramp[c] |= 1;
        if (this.rampEdge(x, y, 1, f, s)) ramp[c] |= 2;
        if (this.rampEdge(x - 1, y, 0, w, f)) ramp[c] |= 4;
        if (this.rampEdge(x, y - 1, 1, n, f)) ramp[c] |= 8;
      }
    const out: ChunkData = { cx, cy, land, height, tflags, ramp };
    this.chunks.set(key, out);
    if (this.chunks.size > 512) this.chunks.delete(this.chunks.keys().next().value as number);
    return out;
  }

  /** điền mảng ô của khung [x0, x0 + W) × [y0, y0 + H) (toạ độ thế giới, bội CHUNK) */
  fill(x0: number, y0: number, W: number, H: number, dst: { land: Uint8Array; height: Uint8Array; tflags: Uint8Array; ramp: Uint8Array }) {
    const C = CHUNK;
    for (let cy = Math.floor(y0 / C); cy * C < y0 + H; cy++)
      for (let cx = Math.floor(x0 / C); cx * C < x0 + W; cx++) {
        const ch = this.chunk(cx, cy);
        for (let j = 0; j < C; j++) {
          const y = cy * C + j - y0;
          if (y < 0 || y >= H) continue;
          for (let i = 0; i < C; i++) {
            const x = cx * C + i - x0;
            if (x < 0 || x >= W) continue;
            const c = y * W + x;
            const s = j * C + i;
            dst.land[c] = ch.land[s];
            dst.height[c] = ch.height[s];
            // cạnh dốc ra NGOÀI khung: lõi chỉ đọc cạnh trong lưới — giữ nguyên bit (vô hại), nhưng gỡ để băm sạch
            let r = ch.ramp[s];
            if (x === W - 1) r &= ~1;
            if (y === H - 1) r &= ~2;
            if (x === 0) r &= ~4;
            if (y === 0) r &= ~8;
            dst.ramp[c] = r;
            dst.tflags[c] = ch.tflags[s];
          }
        }
      }
  }

  /** mẫu thô cho bản đồ: bậc (−1 biển) + quặng ở ô (x, y) — không cache */
  mapSample(x: number, y: number): number {
    const f = this.baseInfo(x, y);
    return (f & 7) - 1;
  }
}

/** điểm thứ k trên vòng vuông bán kính d (Chebyshev), thứ tự cố định */
function ringPoint(d: number, k: number): [number, number] {
  if (d === 0) return [0, 0];
  const side = 2 * d;
  const s = Math.floor(k / side);
  const o = k % side;
  if (s === 0) return [-d + o, -d];
  if (s === 1) return [d, -d + o];
  if (s === 2) return [d - o, d];
  return [-d, d - o];
}

/** bảng cos / sin nguyên (×1024) cho 64 hướng — cố định, không phụ thuộc Math.cos của máy */
export const COS64: readonly number[] = [
  1024, 1019, 1004, 980, 946, 903, 851, 792, 724, 650, 569, 483, 392, 297, 200, 100, 0, -100, -200, -297, -392, -483, -569, -650, -724, -792, -851, -903, -946, -980, -1004, -1019, -1024, -1019, -1004, -980, -946, -903,
  -851, -792, -724, -650, -569, -483, -392, -297, -200, -100, 0, 100, 200, 297, 392, 483, 569, 650, 724, 792, 851, 903, 946, 980, 1004, 1019,
];
export const SIN64: readonly number[] = COS64.map((_, i) => COS64[(i + 48) % 64]);
