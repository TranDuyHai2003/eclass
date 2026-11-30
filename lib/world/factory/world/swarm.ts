/**
 * B1 · Bầy Vân Rỗng (RESEARCH_SANDBOX_CODEX.md §4.2, §4.3, §11.1 biến 33–34, §11.5): sinh thể hình học từ trường nhiễu — KHÔNG bạo
 * lực, không máu: mây rỗng bám vào công trình làm NHIỄU / ĂN MÒN (trừ "ổn định"); về 0 thì công trình ngừng (máy khoan) hoặc đổ (cột),
 * sửa được. Phòng thủ: Tháp ổn định (làm tan mây), Bộ lọc nhiễu (hút nhiễu tại chunk), phát thải thấp.
 *  • Tổ: sinh theo seed quanh đảo xuất phát (ngoài vùng bảo hộ 2 chunk quanh bến A) + mật độ seed; ngân sách B ∈ [0, 300] cộng mỗi
 *    epoch nhiễu `max(0, ⌊(C − T0) / DIV⌋)` theo nhiễu tại chunk tổ; mở tổ mới theo lịch preset (40 điểm, 600 tick dựng).
 *  • Tiến hoá Evo ∈ [0, 1 024] mỗi 1 200 tick sau ân hạn: u = 1 + min(10, ⌊C̄ / 128⌋) + 3·(tổ bị dẹp), chặn 24; Evo += ⌈(1 024 − Evo)·u / 1 024⌉.
 *    256 mở Lăng Trụ, 640 mở Diều Vệt.
 *  • Đợt: B ≥ 24, hết ân hạn, có đường, director còn suất (dãn giữa đợt, trần áp lực) → khoá điểm = min(trần, ⌊B·hệ số⌋), CẢNH BÁO ngay,
 *    xuất phát sau ≥ thời gian cảnh báo tối thiểu → không tổn thất nào xảy ra trước hạn cảnh báo (test).
 *  • Đường đi: flow field Dijkstra ngược theo CHUNK (8 hướng, 10 / 14) trong cửa sổ quanh vùng xây, theo lớp di chuyển (Thoi / Lăng Trụ
 *    đi đất + nước ven bờ; Diều Vệt bay mọi nơi); đoạn cục bộ trong chunk đích đi thẳng tới mục tiêu + độ lệch đội hình.
 * Toạ độ đơn vị: Q8 (256 = 1 ô) trong hệ toạ độ THẾ GIỚI (bất biến khi mở rộng khung). Thuần, tất định theo tick.
 */
import type { L2 } from "../defs";
import { hash4, isqrt } from "./hash";
import { CHUNK } from "./gen";
import type { NoiseField } from "./noise";
import type { B1Preset, SeedVars } from "./b1cfg";

export const Q = 256;
export const UNIT = { THOI: 0, LANG: 1, DIEU: 2 } as const;
export interface UnitDef {
  name: L2;
  pts: number;
  stab: number;
  /** Q8 / tick */
  speed: number;
  dmg: number;
  cd: number;
  /** tầm tác động (Q8) */
  range: number;
  fly: boolean;
}
export const UNIT_DEF: UnitDef[] = [
  { name: { vi: "Thoi Rỗng", en: "Hollow Shuttle" }, pts: 4, stab: 30, speed: 32, dmg: 6, cd: 20, range: 384, fly: false },
  { name: { vi: "Lăng Trụ", en: "Prism" }, pts: 8, stab: 60, speed: 19, dmg: 12, cd: 40, range: 384, fly: false },
  { name: { vi: "Diều Vệt", en: "Streak Kite" }, pts: 12, stab: 44, speed: 26, dmg: 8, cd: 30, range: 768, fly: true },
];
/** ngưỡng nhiễu tại tổ / bước chia (điều chỉnh theo đo — xem PLAN.md B1) */
export const NEST_T0 = 16;
export const NEST_DIV = 32;
export const B_MAX = 300;
export const EVO_EVERY = 1200;
/** vùng bảo hộ quanh bến A (chunk Chebyshev) */
export const PROTECT = 2;
/** cửa sổ đường đi: khung ± chunk */
export const WIN_PAD = 8;
export const ATTACK_SPAN = 1200;
/** bán kính đổi mục tiêu quanh điểm mục tiêu đợt (ô) — vùng cảnh báo phủ bán kính ALERT_R */
export const RETARGET_R = 8;
export const ALERT_R = 12;

export interface Nest {
  id: number;
  x: number;
  y: number;
  c: number;
  B: number;
  /** phần dư ngân sách (phần nghìn điểm) */
  acc: number;
  /** tick bắt đầu hoạt động (đang dựng nếu > tick hiện tại) */
  live: number;
  alive: boolean;
}
export interface Unit {
  id: number;
  t: number;
  x: number;
  y: number;
  stab: number;
  wave: number;
  /** tick tác động kế tiếp */
  cd: number;
  /** thực thể mục tiêu (−1 = chưa / hết) */
  tgt: number;
  /** 0 đi · 1 bám · 2 rút */
  st: number;
  /** độ lệch đội hình (Q8) */
  ox: number;
  oy: number;
}
export interface Wave {
  id: number;
  nest: number;
  /** điểm mục tiêu (ô thế giới) + thực thể */
  tx: number;
  ty: number;
  te: number;
  /** tick cảnh báo / xuất phát / hết giờ bám */
  at: number;
  depart: number;
  until: number;
  points: number;
  comp: number[];
  /** 0 tập hợp · 1 đang đi · 2 rút · 3 xong */
  st: number;
  alert: number;
  fly: boolean;
}
/** mục tiêu có thể bị nhắm (do vỏ cung cấp) — toạ độ ô thế giới */
export interface Target {
  e: number;
  x: number;
  y: number;
  /** 0 máy khoan · 1 cột · 2 tháp */
  kind: number;
}
export interface SwarmCtx {
  tick: number;
  targets: Target[];
  /** áp lực đang có (đợt, bão…) */
  pressure: number;
  /** cảnh báo đợt: trả id cảnh báo */
  warn(w: Wave): number;
  /** thực thể còn bị nhắm được không (+ vị trí ô thế giới) */
  where(e: number): [number, number] | null;
}
export interface Hit {
  e: number;
  dmg: number;
  wave: number;
}

const DIR8: [number, number, number][] = [
  [1, 0, 10],
  [-1, 0, 10],
  [0, 1, 10],
  [0, -1, 10],
  [1, 1, 14],
  [-1, 1, 14],
  [1, -1, 14],
  [-1, -1, 14],
];

export class Swarm {
  nests: Nest[] = [];
  units: Unit[] = [];
  waves: Wave[] = [];
  evo = 0;
  cleared = 0;
  clearedRecent = 0;
  lastWave = -1e9;
  nextId = 1;
  lastExpand = 0;
  /** tan rã gần đây (hình mảnh mờ dần) */
  puffs: [number, number, number][] = [];
  private lf: Int8Array;
  private flows = new Map<string, Int32Array>();
  /** cửa sổ chunk [cx0, cy0, w, h] */
  win: [number, number, number, number] = [0, 0, 1, 1];

  constructor(
    readonly noise: NoiseField,
    readonly seed: number,
    readonly cfg: B1Preset,
    readonly v: SeedVars,
  ) {
    this.lf = new Int8Array(noise.nc * noise.nc).fill(-1);
  }

  // ───────────── địa hình / đường đi ─────────────

  land(i: number): number {
    let v = this.lf[i];
    if (v < 0) {
      v = this.noise.landFrac(i);
      this.lf[i] = v;
    }
    return v;
  }
  /** đi được với lớp di chuyển: bay → mọi chunk; đi → có đất hoặc nước ven bờ (kề chunk có đất) */
  passable(i: number, fly: boolean): number {
    if (fly) return 10;
    if (this.land(i) > 0) return 10;
    const nc = this.noise.nc;
    const x = i % nc;
    const y = (i - x) / nc;
    for (const [dx, dy] of DIR8) {
      const X = x + dx;
      const Y = y + dy;
      if (X >= 0 && Y >= 0 && X < nc && Y < nc && this.land(Y * nc + X) > 0) return 30;
    }
    return 0;
  }
  setWindow(cx0: number, cy0: number, cx1: number, cy1: number) {
    const nc = this.noise.nc;
    const a = Math.max(0, cx0 - WIN_PAD);
    const b = Math.max(0, cy0 - WIN_PAD);
    const c = Math.min(nc - 1, cx1 + WIN_PAD);
    const d = Math.min(nc - 1, cy1 + WIN_PAD);
    const w: [number, number, number, number] = [a, b, c - a + 1, d - b + 1];
    if (w.join() !== this.win.join()) {
      this.win = w;
      this.flows.clear();
    }
  }
  inWin(i: number) {
    const nc = this.noise.nc;
    const x = i % nc;
    const y = (i - x) / nc;
    const [a, b, w, h] = this.win;
    return x >= a && y >= b && x < a + w && y < b + h;
  }
  /** khoảng cách flow (×10 / bước) tới chunk đích trong cửa sổ — Dijkstra ngược */
  flow(dst: number, fly: boolean): Int32Array {
    const key = `${dst}:${fly ? 1 : 0}`;
    const got = this.flows.get(key);
    if (got) return got;
    const nc = this.noise.nc;
    const [a, b, w, h] = this.win;
    const dist = new Int32Array(w * h).fill(0x3fffffff);
    const li = (i: number) => {
      const x = (i % nc) - a;
      const y = Math.floor(i / nc) - b;
      return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
    };
    const s = li(dst);
    if (s >= 0) {
      dist[s] = 0;
      // hàng đợi ưu tiên nhị phân (khoá = dist·2^20 + chỉ số)
      const heap: number[] = [s];
      const key2 = (k: number) => dist[k] * 1048576 + k;
      const push = (k: number) => {
        heap.push(k);
        let i = heap.length - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (key2(heap[p]) <= key2(heap[i])) break;
          [heap[p], heap[i]] = [heap[i], heap[p]];
          i = p;
        }
      };
      const pop = () => {
        const top = heap[0];
        const last = heap.pop()!;
        if (heap.length) {
          heap[0] = last;
          let i = 0;
          for (;;) {
            const l = 2 * i + 1;
            const r = l + 1;
            let m = i;
            if (l < heap.length && key2(heap[l]) < key2(heap[m])) m = l;
            if (r < heap.length && key2(heap[r]) < key2(heap[m])) m = r;
            if (m === i) break;
            [heap[m], heap[i]] = [heap[i], heap[m]];
            i = m;
          }
        }
        return top;
      };
      const done = new Uint8Array(w * h);
      while (heap.length) {
        const k = pop();
        if (done[k]) continue;
        done[k] = 1;
        const x = k % w;
        const y = (k - x) / w;
        for (const [dx, dy, c] of DIR8) {
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const nk = Y * w + X;
          const cost = this.passable((Y + b) * nc + X + a, fly);
          if (!cost) continue;
          const nd = dist[k] + Math.floor((c * cost) / 10);
          if (nd < dist[nk]) {
            dist[nk] = nd;
            push(nk);
          }
        }
      }
    }
    this.flows.set(key, dist);
    return dist;
  }
  /** khoảng cách flow từ chunk `src` tới `dst` (−1 = không tới được / ngoài cửa sổ) */
  pathLen(src: number, dst: number, fly: boolean): number {
    if (!this.inWin(src) || !this.inWin(dst)) return -1;
    const f = this.flow(dst, fly);
    const nc = this.noise.nc;
    const [a, b, w] = this.win;
    const d = f[(Math.floor(src / nc) - b) * w + (src % nc) - a];
    return d >= 0x3fffffff ? -1 : d;
  }
  /** chunk kế tiếp trên flow field (8 láng giềng, hoà → chỉ số nhỏ) */
  private nextChunk(cur: number, dst: number, fly: boolean): number {
    if (cur === dst || !this.inWin(cur)) return dst;
    const f = this.flow(dst, fly);
    const nc = this.noise.nc;
    const [a, b, w, h] = this.win;
    const x = (cur % nc) - a;
    const y = Math.floor(cur / nc) - b;
    let best = -1;
    let bd = f[y * w + x];
    for (const [dx, dy] of DIR8) {
      const X = x + dx;
      const Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const d = f[Y * w + X];
      const id = (Y + b) * nc + X + a;
      if (d < bd || (d === bd && best >= 0 && id < best)) {
        bd = d;
        best = id;
      }
    }
    return best < 0 ? dst : best;
  }

  // ───────────── tổ ─────────────

  /** tổ ban đầu theo seed quanh chunk bến A */
  initNests(dockChunk: number) {
    if (!this.cfg.swarm) return;
    const nc = this.noise.nc;
    const dx0 = dockChunk % nc;
    const dy0 = Math.floor(dockChunk / nc);
    const pick = (lo: number, hi: number) => {
      const out: number[] = [];
      for (let y = dy0 - hi; y <= dy0 + hi; y++)
        for (let x = dx0 - hi; x <= dx0 + hi; x++) {
          if (x < 1 || y < 1 || x >= nc - 1 || y >= nc - 1) continue;
          const d = Math.max(Math.abs(x - dx0), Math.abs(y - dy0));
          if (d < lo || d > hi) continue;
          const i = y * nc + x;
          if (this.land(i) < 8) continue;
          out.push(i);
        }
      return out.sort((a, b) => hash4(this.seed, a, 0x4e5, 1) - hash4(this.seed, b, 0x4e5, 1) || a - b);
    };
    // cửa sổ tạm quanh bến để kiểm đường đi của tổ đầu
    this.setWindow(dx0, dy0, dx0, dy0);
    let cand = pick(3, 6);
    if (!cand.length) cand = pick(PROTECT + 1, 8);
    const want = 1 + this.v.nestDensity;
    for (const i of cand) {
      if (this.nests.length >= want) break;
      if (this.nests.some((n) => cheb(n.c, i, nc) < 2)) continue;
      if (!this.nests.length && this.pathLen(i, dockChunk, false) < 0) continue;
      this.addNest(i, 0);
    }
  }
  private addNest(i: number, live: number): Nest {
    const nc = this.noise.nc;
    const h = hash4(this.seed, i, 0x4e5, 2);
    const n: Nest = { id: this.nextId++, c: i, x: (i % nc) * CHUNK + 8 + (h % 16), y: Math.floor(i / nc) * CHUNK + 8 + ((h >>> 8) % 16), B: 0, acc: 0, live, alive: true };
    this.nests.push(n);
    return n;
  }
  clearNest(id: number): boolean {
    const n = this.nests.find((x) => x.id === id && x.alive);
    if (!n) return false;
    n.alive = false;
    this.cleared++;
    this.clearedRecent++;
    return true;
  }

  // ───────────── mỗi epoch nhiễu (40 tick) ─────────────

  epoch(ctx: SwarmCtx, industry: number[], dockChunk: number) {
    if (!this.cfg.swarm) return;
    const t = ctx.tick;
    const C = this.noise.C;
    for (const n of this.nests) {
      if (!n.alive || n.live > t) continue;
      n.acc += Math.floor((Math.max(0, C[n.c] - NEST_T0) * 1000) / NEST_DIV);
      const add = Math.floor(n.acc / 1000);
      n.acc -= add * 1000;
      n.B = Math.min(B_MAX, n.B + add);
    }
    if (t < this.cfg.grace) return;
    // tiến hoá
    if (t % EVO_EVERY < 40) {
      const set = new Set(industry);
      for (const n of this.nests) if (n.alive) set.add(n.c);
      let s = 0;
      for (const i of set) s += C[i];
      const cbar = set.size ? Math.floor(s / set.size) : 0;
      const u = Math.min(24, 1 + Math.min(10, Math.floor(cbar / 128)) + 3 * this.clearedRecent);
      this.clearedRecent = 0;
      this.evo = Math.min(1024, this.evo + Math.ceil(((1024 - this.evo) * u) / 1024));
    }
    // mở tổ
    if (this.cfg.expandEvery && t - this.lastExpand >= this.cfg.expandEvery) {
      this.lastExpand = t;
      this.expand(t, dockChunk);
    }
    // lập đợt
    for (const n of this.nests) {
      if (!n.alive || n.live > t || n.B < 24) continue;
      if (t - this.lastWave < this.cfg.waveGap) break;
      if (ctx.pressure + 2 > this.cfg.pressureCap) break;
      const pts = Math.min(this.cfg.waveCap, Math.floor((n.B * this.cfg.nestFactor) / 1000));
      if (pts < 4) continue;
      const w = this.plan(n, pts, ctx);
      if (!w) continue;
      n.B -= w.points;
      this.lastWave = t;
      this.waves.push(w);
      w.alert = ctx.warn(w);
      break;
    }
  }

  private expand(t: number, dockChunk: number) {
    const live = this.nests.filter((n) => n.alive);
    if (live.length >= 8) return;
    const src = live.filter((n) => n.B >= 40 && n.live <= t).sort((a, b) => b.B - a.B || a.id - b.id)[0];
    if (!src) return;
    const nc = this.noise.nc;
    const sx = src.c % nc;
    const sy = Math.floor(src.c / nc);
    let best = -1;
    let bs = 0;
    for (let y = sy - 5; y <= sy + 5; y++)
      for (let x = sx - 5; x <= sx + 5; x++) {
        if (x < 1 || y < 1 || x >= nc - 1 || y >= nc - 1) continue;
        const i = y * nc + x;
        const d = cheb(i, src.c, nc);
        if (d < 2 || cheb(i, dockChunk, nc) <= PROTECT) continue;
        if (this.land(i) < 8 || live.some((n) => cheb(n.c, i, nc) < 2)) continue;
        if (this.pathLen(i, src.c, false) < 0) continue;
        // ưu tiên nhiễu trung bình 80–240
        const s = Math.abs(this.noise.C[i] - 160) * 4096 + (hash4(this.seed, i, t, 0x6e) & 4095);
        if (best < 0 || s < bs) {
          best = i;
          bs = s;
        }
      }
    if (best < 0) return;
    src.B -= 40;
    this.addNest(best, t + 600);
  }

  /** lập kế hoạch đợt từ tổ n với `pts` điểm (null = không mục tiêu / không đường) */
  private plan(n: Nest, pts: number, ctx: SwarmCtx): Wave | null {
    const tg = this.pickTarget(n, ctx.targets);
    if (!tg) return null;
    const nc = this.noise.nc;
    const tc = this.noise.chunkOf(tg.x, tg.y);
    const walk = this.pathLen(n.c, tc, false) >= 0;
    const fly = !walk;
    if (fly && (this.evo < 640 || this.pathLen(n.c, tc, true) < 0)) return null;
    const types = fly ? [UNIT.DIEU] : this.evo >= 640 ? [UNIT.THOI, UNIT.LANG, UNIT.DIEU] : this.evo >= 256 ? [UNIT.THOI, UNIT.LANG] : [UNIT.THOI];
    const comp: number[] = [];
    let left = pts;
    let k = 0;
    while (left >= UNIT_DEF[types[0]].pts && comp.length < 24) {
      const fit = types.filter((u) => UNIT_DEF[u].pts <= left);
      if (!fit.length) break;
      const u = fit[hash4(this.seed, n.id, ctx.tick, k++) % fit.length];
      comp.push(u);
      left -= UNIT_DEF[u].pts;
    }
    if (!comp.length) return null;
    void nc;
    return {
      id: this.nextId++,
      nest: n.id,
      tx: tg.x,
      ty: tg.y,
      te: tg.e,
      at: ctx.tick,
      depart: ctx.tick + leadOf(this.cfg),
      until: 0,
      points: pts - left,
      comp,
      st: 0,
      alert: -1,
      fly,
    };
  }

  /** chọn mục tiêu theo khí chất (§11.1 biến 33): nguồn nhiễu / điện / hành lang */
  pickTarget(n: Nest, targets: Target[]): Target | null {
    if (!targets.length) return null;
    const C = this.noise.C;
    const ch = (t: Target) => this.noise.chunkOf(t.x, t.y);
    const byId = (a: Target, b: Target) => a.e - b.e;
    if (this.v.temper === 2) {
      let best: Target | null = null;
      let bd = 0;
      for (const t of targets) {
        const d = this.pathLen(ch(t), n.c, false);
        if (d < 0) continue;
        if (!best || d < bd || (d === bd && t.e < best.e)) {
          best = t;
          bd = d;
        }
      }
      if (best) return best;
    }
    // chunk nhiễu cao nhất có mục tiêu
    let bc = -1;
    for (const t of targets) {
      const c = ch(t);
      if (bc < 0 || C[c] > C[bc] || (C[c] === C[bc] && c < bc)) bc = c;
    }
    const inC = targets.filter((t) => ch(t) === bc).sort(byId);
    const pref = this.v.temper === 1 ? [1, 2, 0] : [0, 1, 2];
    for (const k of pref) {
      const t = inC.find((x) => x.kind === k);
      if (t) return t;
    }
    return inC[0] ?? null;
  }

  // ───────────── mỗi tick ─────────────

  /** di chuyển + tác động; trả các cú trừ ổn định công trình */
  tick(ctx: SwarmCtx): Hit[] {
    const hits: Hit[] = [];
    if (!this.waves.length) return hits;
    const t = ctx.tick;
    const nc = this.noise.nc;
    for (const w of this.waves) {
      if (w.st === 0 && t >= w.depart) {
        // xuất phát: đơn vị hiện ở tổ
        const n = this.nests.find((x) => x.id === w.nest);
        const nx = (n?.x ?? w.tx) * Q + Q / 2;
        const ny = (n?.y ?? w.ty) * Q + Q / 2;
        const groups = w.comp.length <= 4 ? 1 : w.comp.length <= 10 ? 2 : 3;
        w.comp.forEach((u, i) => {
          const h = hash4(this.seed, w.id, i, 0x0f);
          const g = i % groups;
          this.units.push({
            id: this.nextId++,
            t: u,
            x: nx + ((h & 511) - 256),
            y: ny + (((h >>> 9) & 511) - 256),
            stab: UNIT_DEF[u].stab,
            wave: w.id,
            cd: 0,
            tgt: w.te,
            st: 0,
            ox: (g - 1) * 2 * Q + (((h >>> 18) & 255) - 128) * 2,
            oy: (((h >>> 26) & 63) - 32) * 12,
          });
        });
        w.st = 1;
      }
    }
    for (const u of this.units) {
      const w = this.waves.find((x) => x.id === u.wave)!;
      const def = UNIT_DEF[u.t];
      if (w.st === 2 && u.st !== 2) u.st = 2;
      if (w.st === 1 && w.until && t >= w.until) {
        w.st = 2;
        u.st = 2;
      }
      let ax: number;
      let ay: number;
      if (u.st === 2) {
        const n = this.nests.find((x) => x.id === w.nest);
        const hx = (n?.x ?? w.tx) * Q + Q / 2;
        const hy = (n?.y ?? w.ty) * Q + Q / 2;
        [ax, ay] = this.aim(u, n?.c ?? this.noise.chunkOf(w.tx, w.ty), hx, hy, w.fly || def.fly);
        if (Math.abs(u.x - hx) + Math.abs(u.y - hy) < Q) {
          u.stab = -1;
          if (n?.alive) n.B = Math.min(B_MAX, n.B + (def.pts >> 1));
          continue;
        }
      } else {
        let pos = u.tgt >= 0 ? ctx.where(u.tgt) : null;
        if (!pos) {
          u.tgt = this.retarget(ctx, w, u);
          pos = u.tgt >= 0 ? ctx.where(u.tgt) : null;
        }
        if (!pos) {
          u.st = 2;
          continue;
        }
        const tx = pos[0] * Q + Q / 2;
        const ty = pos[1] * Q + Q / 2;
        const d2 = (u.x - tx) ** 2 + (u.y - ty) ** 2;
        if (d2 <= def.range * def.range) {
          if (u.st !== 1) {
            u.st = 1;
            if (!w.until) w.until = t + ATTACK_SPAN;
          }
          if (t >= u.cd) {
            u.cd = t + def.cd;
            hits.push({ e: u.tgt, dmg: def.dmg, wave: w.id });
          }
          continue;
        }
        u.st = 0;
        [ax, ay] = this.aim(u, this.noise.chunkOf(pos[0], pos[1]), tx + u.ox, ty + u.oy, w.fly || def.fly);
      }
      const dx = ax - u.x;
      const dy = ay - u.y;
      const len = isqrt(dx * dx + dy * dy);
      if (len <= def.speed) {
        u.x = ax;
        u.y = ay;
      } else {
        u.x += Math.trunc((dx * def.speed) / len);
        u.y += Math.trunc((dy * def.speed) / len);
      }
    }
    void nc;
    this.reap(t);
    return hits;
  }

  /** điểm nhắm: tâm chunk kế tiếp trên flow field, hoặc điểm đích khi đã ở chunk đích */
  private aim(u: Unit, dst: number, fx: number, fy: number, fly: boolean): [number, number] {
    const nc = this.noise.nc;
    const cur = this.noise.chunkOf(Math.floor(u.x / Q), Math.floor(u.y / Q));
    if (cur === dst || cur < 0) return [fx, fy];
    const nx = this.nextChunk(cur, dst, fly);
    if (nx === dst) return [fx, fy];
    return [((nx % nc) * CHUNK + CHUNK / 2) * Q, (Math.floor(nx / nc) * CHUNK + CHUNK / 2) * Q];
  }

  /** mục tiêu thay thế gần điểm mục tiêu đợt (≤ RETARGET_R ô), gần đơn vị nhất; hoà → id */
  private retarget(ctx: SwarmCtx, w: Wave, u: Unit): number {
    let best = -1;
    let bd = 0;
    for (const tg of ctx.targets) {
      if (Math.abs(tg.x - w.tx) > RETARGET_R || Math.abs(tg.y - w.ty) > RETARGET_R) continue;
      const d = (tg.x * Q - u.x) ** 2 + (tg.y * Q - u.y) ** 2;
      if (best < 0 || d < bd || (d === bd && tg.e < best)) {
        best = tg.e;
        bd = d;
      }
    }
    return best;
  }

  /** dọn đơn vị tan / về tổ, đợt xong */
  private reap(t: number) {
    if (this.units.some((u) => u.stab <= 0)) {
      for (const u of this.units) if (u.stab === 0) this.puffs.push([u.x, u.y, t]);
      this.units = this.units.filter((u) => u.stab > 0);
    }
    for (const w of this.waves) if (w.st >= 1 && w.st < 3 && !this.units.some((u) => u.wave === w.id)) w.st = 3;
    if (this.waves.length > 8) this.waves = this.waves.filter((w) => w.st < 3 || t - w.depart < 2400);
    if (this.puffs.length) this.puffs = this.puffs.filter((p) => t - p[2] < 60);
  }

  /** tháp: trừ ổn định đơn vị gần nhất trong tầm (hoà → id). Trả true nếu trúng */
  hitNearest(x: number, y: number, range: number, dmg: number): boolean {
    let best: Unit | null = null;
    let bd = 0;
    for (const u of this.units) {
      if (u.stab <= 0) continue;
      const d = (u.x - x) ** 2 + (u.y - y) ** 2;
      if (d > range * range) continue;
      if (!best || d < bd || (d === bd && u.id < best.id)) {
        best = u;
        bd = d;
      }
    }
    if (!best || dmg <= 0) return false;
    best.stab = Math.max(0, best.stab - dmg);
    return true;
  }
  /** có đơn vị trong bán kính (Q8) quanh điểm không */
  near(x: number, y: number, r: number): boolean {
    for (const u of this.units) if ((u.x - x) ** 2 + (u.y - y) ** 2 <= r * r) return true;
    return false;
  }
  activeWaves() {
    return this.waves.filter((w) => w.st < 3);
  }

  hash(h: number): number {
    const mix = (v: number) => (h = Math.imul(h ^ (v | 0), 16777619) >>> 0);
    mix(this.evo);
    mix(this.cleared);
    mix(this.nextId);
    mix(this.lastWave);
    for (const n of this.nests) [n.id, n.c, n.B, n.acc, n.live, n.alive ? 1 : 0].forEach(mix);
    for (const u of this.units) [u.id, u.t, u.x, u.y, u.stab, u.cd, u.tgt, u.st].forEach(mix);
    for (const w of this.waves) [w.id, w.st, w.until, w.points, w.te].forEach(mix);
    return h;
  }
  save() {
    return {
      e: [this.evo, this.cleared, this.clearedRecent, this.lastWave, this.nextId, this.lastExpand],
      n: this.nests.map((n) => [n.id, n.x, n.y, n.c, n.B, n.acc, n.live, n.alive ? 1 : 0]),
      u: this.units.map((u) => [u.id, u.t, u.x, u.y, u.stab, u.wave, u.cd, u.tgt, u.st, u.ox, u.oy]),
      w: this.waves.map((w) => ({ ...w, comp: [...w.comp] })),
    };
  }
  load(d: ReturnType<Swarm["save"]>) {
    [this.evo, this.cleared, this.clearedRecent, this.lastWave, this.nextId, this.lastExpand] = d.e;
    this.nests = d.n.map(([id, x, y, c, B, acc, live, alive]) => ({ id, x, y, c, B, acc, live, alive: !!alive }));
    this.units = d.u.map(([id, t, x, y, stab, wave, cd, tgt, st, ox, oy]) => ({ id, t, x, y, stab, wave, cd, tgt, st, ox, oy }));
    this.waves = d.w.map((w) => ({ ...w, comp: [...w.comp] }));
  }
}

/** thời gian từ cảnh báo tới xuất phát: ≥ cảnh báo tối thiểu (bội 20 tick, + 20) */
export const leadOf = (cfg: B1Preset) => Math.ceil(cfg.minWarn / 20) * 20 + 20;
export const cheb = (a: number, b: number, nc: number) => Math.max(Math.abs((a % nc) - (b % nc)), Math.abs(Math.floor(a / nc) - Math.floor(b / nc)));
