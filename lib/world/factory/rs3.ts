/**
 * Bộ luật 3 (rs3 — cờ `rs3` trên bộ luật 2, Giai đoạn 2 · B3): LƯU CHẤT (ống, bơm, bể, van tràn, cửa lấy nước theo triều, máy dùng /
 * thải lưu chất, lò mẻ nguội) + MẠCH LOGIC (cảm biến, cổng AND / OR / NOT / XOR / chốt / đếm điều khiển bơm, van, bộ chia, tay gắp).
 * Mô hình: xem chú thích ở defs.ts ("bộ luật 3"). Số nguyên, tất định; mọi trạng thái nằm trong băm + ảnh chụp; bộ luật 1 / 2 không
 * chạm tới mô-đun này (sim.x3 = null) → fixture vàng y nguyên.
 *
 * Pha rs3 chạy CUỐI tick (sau pha đoạn, trước phần mở rộng khoa học):
 *   1. logic: mọi cổng / cảm biến tính đầu ra MỚI từ đầu ra CŨ (đồng bộ — mỗi cổng trễ 1 tick, vòng phản hồi / chốt tất định);
 *      điều khiển bơm / van (áp ngay ở bước 2), bộ chia / tay gắp (đổi → đánh thức, có hiệu lực tick sau);
 *   2. lưu chất (Jacobi trên thể tích đầu pha): yêu cầu của bơm / van → chia theo tỷ lệ ở mạng nguồn → chia chỗ theo tỷ lệ ở mạng đích;
 *   3. bến lưu chất hút cạn mạng kề; 4. đánh thức máy đang chờ lưu chất (chạy lại tick sau — ngủ = không ngủ).
 * Máy lấy (fin, nguyên tử) / đẩy (fout, phần dư xả ra trời) lưu chất trong PHA THỰC THỂ của chính nó.
 */
import { DX, DY, GATE, ITEM, ITEM_COUNT, KIND, PIPE_CAP, PUMP_RATE, SENSE, TER, VALVE_RATE, isFluidCell, isFluidItem, isLogicKind, type Recipe } from "./defs";
import type { FactorySim } from "./sim";

/** lịch triều: mực ở tick t = levels[⌊(t mod period) · n / period⌋] */
export interface Tide {
  period: number;
  levels: number[];
}

interface Net {
  /** khoá chính tắc: id thực thể nhỏ nhất của mạng */
  key: number;
  ents: number[];
  cap: number;
  vol: number;
  /** món lưu chất đang chứa (0 = rỗng / chưa định) */
  fl: number;
}

const grow32 = (a: Int32Array, n: number, fill = 0) => {
  if (a.length >= n) return a;
  const b = new Int32Array(Math.max(n, a.length * 2)).fill(fill);
  b.set(a);
  return b;
};
const grow8 = (a: Int8Array, n: number, fill = 0) => {
  if (a.length >= n) return a;
  const b = new Int8Array(Math.max(n, a.length * 2)).fill(fill);
  b.set(a);
  return b;
};

/** chia `total` cho các phần `parts` theo tỷ lệ (phần nguyên + phần dư lớn nhất, hoà → thứ tự trong mảng) — Σ kết quả = min(total, Σ parts) */
export function shareOut(total: number, parts: number[]): number[] {
  let sum = 0;
  for (const p of parts) sum += p;
  if (sum <= total) return parts.slice();
  const out = parts.map((p) => Math.floor((total * p) / sum));
  let left = total - out.reduce((a, b) => a + b, 0);
  if (left > 0) {
    const order = parts.map((p, i) => [(total * p) % sum, i] as [number, number]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (const [, i] of order) {
      if (left <= 0) break;
      if (out[i] < parts[i]) {
        out[i]++;
        left--;
      }
    }
  }
  return out;
}

/**
 * Chia CÔNG BẰNG theo thời gian: như `shareOut` nhưng mỗi bên mang phần lẻ (định điểm 1/65 536) sang tick sau → về lâu dài mỗi bên nhận
 * ĐÚNG tỷ lệ (vd. 5 / tick chia 2 : 5 → 1,43 và 3,57 trung bình, không phải 1 và 4 mãi). `car` = mảng phần lẻ theo id thực thể.
 */
export function shareFair(total: number, parts: number[], ents: number[], car: Int32Array): number[] {
  let sum = 0;
  for (const p of parts) sum += p;
  if (sum <= total) return parts.slice();
  const S = 65536;
  const want = parts.map((p, i) => Math.floor((total * p * S) / sum) + car[ents[i]]);
  const out = want.map((w, i) => Math.min(parts[i], Math.floor(w / S)));
  let over = out.reduce((a, b) => a + b, 0) - total;
  // vượt tổng (phần lẻ dồn) → bớt ở bên có phần lẻ còn lại nhỏ nhất (hoà → id lớn)
  while (over > 0) {
    let j = -1;
    for (let i = 0; i < out.length; i++) if (out[i] > 0 && (j < 0 || want[i] - out[i] * S < want[j] - out[j] * S)) j = i;
    if (j < 0) break;
    out[j]--;
    over--;
  }
  out.forEach((o, i) => (car[ents[i]] = Math.max(0, Math.min(S - 1, want[i] - o * S))));
  return out;
}

export interface Rs3Snap {
  tide: Tide | null;
  /** [id, thể tích, món] của ô ống / bể có lưu chất */
  fv: number[];
  /** [id, tick xong mẻ cuối] của máy */
  le: number[];
  /** [id, đầu ra, trạng thái] của ô logic */
  lg: number[];
  /** [id, phần lẻ lấy, phần lẻ đổ] (chia công bằng) */
  car?: number[];
  /** lưu chất đã vào (cửa lấy + máy thải) / đã ra (bến + máy dùng) / mất (gỡ ống, trộn lẫn) / xả ra trời */
  cnt: [number, number, number, number];
}

export class Rs3 {
  tide: Tide | null = null;
  /** thể tích + món của từng ô ống / bể — CHỈ có nghĩa sau `flush()` (khi mạng đang sống, nguồn sự thật là Net.vol) */
  fv: Int32Array = new Int32Array(64);
  ft: Int8Array = new Int8Array(64);
  /** máy: tick xong mẻ cuối (−1 = chưa chạy — lò nguội) */
  lastEnd: Int32Array = new Int32Array(64).fill(-1);
  /** logic: đầu ra hiện hành, trạng thái (chốt / bộ đếm: số đếm · 2 + đầu vào trước) */
  lv: Int8Array = new Int8Array(64);
  ls: Int32Array = new Int32Array(64);
  /** điều khiển: −1 không có mạch trỏ vào; 0 tắt; 1 bật */
  ctl: Int8Array = new Int8Array(64).fill(-1);
  nets: Net[] = [];
  /** id thực thể → chỉ số mạng (−1) */
  netOf: Int32Array = new Int32Array(64).fill(-1);
  dirty = true;
  /** máy chờ lưu chất (đánh thức cuối tick) */
  waitF = new Set<number>();
  fIn = 0;
  fOut = 0;
  fLost = 0;
  fVent = 0;
  /** số lần mạch đổi trạng thái bơm / van giữa tắt ↔ bật (độ mòn — chỉ là số liệu, không vào băm) */
  toggles = 0;
  /** đã chuyển qua từng bơm / van ở tick gần nhất + cộng dồn (số liệu UI / chấm) */
  moved: Int32Array = new Int32Array(64);
  movedSum: Int32Array = new Int32Array(64);
  /** phần lẻ mang sang tick sau khi chia theo tỷ lệ: phía LẤY (bơm / van từ mạng nguồn, bến từ mạng kề) và phía ĐỔ (bơm vào mạng / bến) */
  carT: Int32Array = new Int32Array(64);
  carP: Int32Array = new Int32Array(64);

  ensure(n: number) {
    this.fv = grow32(this.fv, n);
    this.ft = grow8(this.ft, n);
    this.lastEnd = grow32(this.lastEnd, n, -1);
    this.lv = grow8(this.lv, n);
    this.ls = grow32(this.ls, n);
    this.ctl = grow8(this.ctl, n, -1);
    this.netOf = grow32(this.netOf, n, -1);
    this.moved = grow32(this.moved, n);
    this.movedSum = grow32(this.movedSum, n);
    this.carT = grow32(this.carT, n);
    this.carP = grow32(this.carP, n);
  }

  /** mực triều ở tick t (không có lịch → 9: mọi cửa lấy luôn ngập) */
  tideAt(t: number): number {
    const T = this.tide;
    if (!T || !T.levels.length || T.period <= 0) return 9;
    const m = ((t % T.period) + T.period) % T.period;
    return T.levels[Math.floor((m * T.levels.length) / T.period)];
  }

  /** chia thể tích mỗi mạng về các ô (mức đều theo sức chứa; dư → id nhỏ) — trước khi dựng lại / băm / chụp */
  flush(sim: FactorySim) {
    for (const n of this.nets) distribute(sim, this, n);
  }
}

function cellCap(sim: FactorySim, e: number) {
  return sim.kind[e] === KIND.TANK ? Math.max(0, sim.p0[e]) : PIPE_CAP;
}
function distribute(sim: FactorySim, x: Rs3, n: Net) {
  let left = n.vol;
  for (const e of n.ents) {
    const v = n.cap > 0 ? Math.floor((n.vol * cellCap(sim, e)) / n.cap) : 0;
    x.fv[e] = v;
    x.ft[e] = n.vol > 0 ? n.fl : 0;
    left -= v;
  }
  for (const e of n.ents) {
    if (left <= 0) break;
    if (x.fv[e] < cellCap(sim, e)) {
      x.fv[e]++;
      x.ft[e] = n.fl;
      left--;
    }
  }
}

/** ô kề theo hướng d (−1 ngoài lưới) */
function nbCell(sim: FactorySim, c: number, d: number) {
  const x = (c % sim.W) + DX[d];
  const y = ((c / sim.W) | 0) + DY[d];
  return x < 0 || y < 0 || x >= sim.W || y >= sim.H ? -1 : y * sim.W + x;
}
function entAtCell(sim: FactorySim, c: number) {
  return c < 0 ? -1 : sim.cell[sim.at(c)];
}

/** dựng lại các mạng ống (thành phần liên thông của ống + bể), giữ thể tích theo ô — gọi khi lớp lưu chất đổi */
export function rebuildFluid(sim: FactorySim) {
  const x = sim.x3!;
  x.flush(sim);
  x.nets = [];
  x.netOf.fill(-1);
  const stack: number[] = [];
  for (let e = 0; e < sim.maxId; e++) {
    if (!isFluidCell(sim.kind[e]) || x.netOf[e] >= 0) continue;
    const idx = x.nets.length;
    const ents: number[] = [];
    x.netOf[e] = idx;
    stack.push(e);
    while (stack.length) {
      const f = stack.pop()!;
      ents.push(f);
      const c = sim.cellOf(f);
      for (let d = 0; d < 4; d++) {
        const g = entAtCell(sim, nbCell(sim, c, d));
        if (g >= 0 && isFluidCell(sim.kind[g]) && x.netOf[g] < 0) {
          x.netOf[g] = idx;
          stack.push(g);
        }
      }
    }
    ents.sort((a, b) => a - b);
    // trộn hai lưu chất khác loại: loại nhiều hơn thắng (hoà → món nhỏ), phần kia mất
    const byFl = new Map<number, number>();
    let cap = 0;
    for (const f of ents) {
      cap += cellCap(sim, f);
      if (x.fv[f] > 0) byFl.set(x.ft[f], (byFl.get(x.ft[f]) ?? 0) + x.fv[f]);
    }
    let fl = 0;
    let vol = 0;
    for (const [k, v] of [...byFl].sort((a, b) => a[0] - b[0]))
      if (v > vol) {
        fl = k;
        vol = v;
      }
    for (const [k, v] of byFl) if (k !== fl) x.fLost += v;
    if (vol > cap) {
      x.fLost += vol - cap;
      vol = cap;
    }
    x.nets.push({ key: ents[0], ents, cap, vol, fl: vol > 0 ? fl : 0 });
  }
  x.dirty = false;
}

/** gỡ một ô ống / bể: lưu chất trong ô đó mất (như món trên băng bị gỡ) — gọi TRƯỚC khi thực thể bị xoá */
export function fluidRemoved(sim: FactorySim, e: number) {
  const x = sim.x3!;
  const n = x.netOf[e];
  if (n >= 0 && x.nets[n]) {
    const N = x.nets[n];
    distribute(sim, x, N);
    N.vol -= x.fv[e];
    N.cap -= cellCap(sim, e);
    N.ents = N.ents.filter((f) => f !== e);
  }
  x.netOf[e] = -1;
  x.fLost += x.fv[e];
  x.fv[e] = 0;
  x.ft[e] = 0;
}

/** mạng của ô c (−1 nếu ô không phải ống / bể) */
export function netAtCell(sim: FactorySim, c: number): number {
  const e = entAtCell(sim, c);
  return e >= 0 && isFluidCell(sim.kind[e]) ? sim.x3!.netOf[e] : -1;
}

/** mức (%) của mạng chứa ô c, −1 nếu không có */
export function levelAt(sim: FactorySim, c: number): number {
  const n = netAtCell(sim, c);
  if (n < 0) return -1;
  const N = sim.x3!.nets[n];
  return N.cap > 0 ? Math.floor((100 * N.vol) / N.cap) : 0;
}

// ───────────── máy dùng / thải lưu chất (pha thực thể) ─────────────

/** máy e bắt đầu mẻ cần `r.fin` (+ `extra` khi lò nguội): lấy NGUYÊN TỬ từ một mạng kề (thứ tự hướng 0..3) đủ lượng; thiếu → false + chờ */
export function fluidTake(sim: FactorySim, e: number, r: Recipe, extra = 0): boolean {
  if (!r.fin) return true;
  const x = sim.x3!;
  const fl = r.fin[0];
  const q = r.fin[1] + extra;
  const c = sim.cellOf(e);
  for (let d = 0; d < 4; d++) {
    const n = netAtCell(sim, nbCell(sim, c, d));
    if (n < 0) continue;
    const N = x.nets[n];
    if (N.fl === fl && N.vol >= q) {
      N.vol -= q;
      if (N.vol === 0) N.fl = 0;
      x.fOut += q;
      return true;
    }
  }
  x.waitF.add(e);
  return false;
}
/** mặt xả của máy (cổng `fout`): bên TRÁI theo hướng máy */
export const exhaustDir = (dir: number) => (dir + 3) & 3;
/**
 * Máy CHỈ ra lưu chất (lò đốt) có BỘ ĐIỀU NHIỆT: chỉ bắt đầu mẻ khi mạng ở cổng xả DƯỚI NỬA sức chứa và còn đủ chỗ cho cả mẻ (không
 * đốt nhiên liệu ra trời; nửa trên để dành cho khói thu hồi — thu hồi thật sự bớt nhiên liệu). Máy có thành phẩm (lò nung) xả tự do.
 */
export function fluidRoom(sim: FactorySim, e: number, r: Recipe): boolean {
  if (!r.fout || r.outN > 0) return true;
  const x = sim.x3!;
  const n = netAtCell(sim, nbCell(sim, sim.cellOf(e), exhaustDir(sim.dir[e])));
  if (n >= 0) {
    const N = x.nets[n];
    if ((N.vol === 0 || N.fl === r.fout[0]) && N.cap - N.vol >= r.fout[1] && N.vol * 2 < N.cap) return true;
  }
  x.waitF.add(e);
  return false;
}
/** máy e xong mẻ có `r.fout`: đẩy vào mạng ống ở mặt xả (trái) nếu còn chỗ, phần còn lại xả ra trời */
export function fluidPut(sim: FactorySim, e: number, r: Recipe) {
  if (!r.fout) return;
  const x = sim.x3!;
  const [fl, q] = r.fout;
  let left = q;
  x.fIn += q;
  const n = netAtCell(sim, nbCell(sim, sim.cellOf(e), exhaustDir(sim.dir[e])));
  if (n >= 0) {
    const N = x.nets[n];
    if (N.vol === 0 || N.fl === fl) {
      const m = Math.min(left, N.cap - N.vol);
      if (m > 0) {
        N.vol += m;
        N.fl = fl;
        left -= m;
      }
    }
  }
  x.fVent += left;
}

// ───────────── điều khiển (đọc từ lõi) ─────────────

/** thực thể e bị mạch logic TẮT (bơm / van / tay gắp); bộ chia đọc `ctl` trực tiếp */
export const ctlOff = (sim: FactorySim, e: number) => sim.x3 !== null && sim.x3.ctl[e] === 0;

// ───────────── pha rs3 cuối tick ─────────────

export function rs3Tick(sim: FactorySim) {
  const x = sim.x3!;
  if (x.dirty) rebuildFluid(sim);
  logicPhase(sim, x);
  fluidPhase(sim, x);
  if (x.waitF.size) {
    const w = [...x.waitF].sort((a, b) => a - b);
    x.waitF.clear();
    for (const e of w) if (sim.kind[e] === KIND.MACHINE) sim.wakeEnt(e);
  }
}

/** ô logic e: các ô logic khác có ô TRƯỚC trỏ vào e, kèm phía (0 trái, 1 sau, 2 phải — theo hướng của e) */
function logicInputs(sim: FactorySim, e: number): [number, number][] {
  const c = sim.cellOf(e);
  const out: [number, number][] = [];
  for (let d = 0; d < 4; d++) {
    const f = entAtCell(sim, nbCell(sim, c, d));
    if (f < 0 || !isLogicKind(sim.kind[f])) continue;
    // f ở hướng d của e; f trỏ vào e ⇔ hướng của f = ngược d
    if (sim.dir[f] !== ((d + 2) & 3)) continue;
    const rel = (d - sim.dir[e] + 4) & 3; // 0 trước, 1 phải, 2 sau, 3 trái
    if (rel === 0) continue;
    out.push([f, rel === 3 ? 0 : rel === 2 ? 1 : 2]);
  }
  return out;
}

/** số món ở ô c: kho → số món; máy → thành phẩm chờ; ô băng → số món của đoạn chứa ô */
function countAt(sim: FactorySim, c: number): number {
  if (c < 0) return 0;
  const f = entAtCell(sim, c);
  if (f < 0) return 0;
  const k = sim.kind[f];
  if (k === KIND.CHEST) return sim.chestCount(f);
  if (k === KIND.MACHINE) return sim.outN[f];
  if (k === KIND.BELT) {
    const s = sim.segOf[sim.at(c)];
    return s >= 0 ? sim.rbCnt[s] : 0;
  }
  return 0;
}

function sensorValue(sim: FactorySim, x: Rs3, e: number): number {
  const c = sim.cellOf(e);
  const back = nbCell(sim, c, (sim.dir[e] + 2) & 3);
  const thr = sim.p1[e];
  switch (sim.p0[e]) {
    case SENSE.LEVEL: {
      const l = levelAt(sim, back);
      return l >= 0 && l >= thr ? 1 : 0;
    }
    case SENSE.STOCK:
      return countAt(sim, back) >= thr ? 1 : 0;
    case SENSE.ITEM:
      return countAt(sim, back) >= Math.max(1, thr) ? 1 : 0;
    case SENSE.BATCH: {
      const v = countAt(sim, back);
      return v >= Math.max(1, thr) ? 1 : v === 0 ? 0 : x.lv[e];
    }
    case SENSE.TIDE:
      return x.tideAt(sim.tick) >= thr ? 1 : 0;
  }
  return 0;
}

function logicPhase(sim: FactorySim, x: Rs3) {
  // đầu ra mới từ đầu ra cũ (đồng bộ)
  const nv: [number, number, number][] = [];
  for (let e = 0; e < sim.maxId; e++) {
    const k = sim.kind[e];
    if (k === KIND.SENSOR) nv.push([e, sensorValue(sim, x, e), 0]);
    else if (k === KIND.GATE) {
      const ins = logicInputs(sim, e);
      let any = 0;
      let all = ins.length ? 1 : 0;
      let par = 0;
      let set = 0;
      let reset = 0;
      for (const [f, side] of ins) {
        const v = x.lv[f];
        any |= v;
        all &= v;
        par ^= v;
        if (side === 2) reset |= v;
        else set |= v;
      }
      let out = 0;
      let st = x.ls[e];
      switch (sim.p0[e]) {
        case GATE.AND:
          out = all;
          break;
        case GATE.OR:
          out = any;
          break;
        case GATE.NOT:
          out = any ? 0 : 1;
          break;
        case GATE.XOR:
          out = par;
          break;
        case GATE.LATCH:
          // chốt SR: xoá thắng (an toàn — bơm tắt khi cả hai cùng bật)
          out = reset ? 0 : set ? 1 : x.lv[e];
          break;
        case GATE.COUNT: {
          // đếm sườn lên của OR(vào); đủ p1 → xuất 1 trong MỘT tick rồi về 0 (chia tần)
          const prev = st & 1;
          let n = st >> 1;
          if (any && !prev) n++;
          const lim = Math.max(1, sim.p1[e]);
          if (n >= lim) {
            out = 1;
            n = 0;
          }
          st = n * 2 + any;
          break;
        }
      }
      nv.push([e, out, st]);
    }
  }
  for (const [e, v, st] of nv) {
    x.lv[e] = v;
    x.ls[e] = st;
  }
  // điều khiển: ô trước của mọi ô logic (không phải ô logic) — OR của các mạch trỏ vào
  const ctl = new Map<number, number>();
  for (const [e] of nv) {
    const f = entAtCell(sim, nbCell(sim, sim.cellOf(e), sim.dir[e]));
    if (f < 0 || isLogicKind(sim.kind[f])) continue;
    const k = sim.kind[f];
    if (k !== KIND.PUMP && k !== KIND.VALVE && k !== KIND.SPLIT && k !== KIND.INSERTER) continue;
    ctl.set(f, (ctl.get(f) ?? 0) | x.lv[e]);
  }
  for (let f = 0; f < sim.maxId; f++) {
    const k = sim.kind[f];
    if (k !== KIND.PUMP && k !== KIND.VALVE && k !== KIND.SPLIT && k !== KIND.INSERTER) {
      x.ctl[f] = -1;
      continue;
    }
    const v = ctl.has(f) ? ctl.get(f)! : -1;
    if (x.ctl[f] !== v) {
      if ((k === KIND.PUMP || k === KIND.VALVE) && x.ctl[f] >= 0 && v >= 0) x.toggles++;
      x.ctl[f] = v;
      if (k === KIND.SPLIT || k === KIND.INSERTER) sim.wakeEnt(f);
    }
  }
}

/** đầu bơm / van: −2 = biển (cửa lấy nước), −3 = bến lưu chất (id trong `sink`), ≥ 0 = mạng, −1 = không có */
function endOf(sim: FactorySim, x: Rs3, c: number, front: boolean): { n: number; sink: number; seaH: number } {
  if (c < 0) return { n: -1, sink: -1, seaH: 0 };
  const e = entAtCell(sim, c);
  if (e >= 0) {
    if (isFluidCell(sim.kind[e])) return { n: x.netOf[e], sink: -1, seaH: 0 };
    if (front && sim.kind[e] === KIND.SINK && isFluidItem(sim.p0[e])) return { n: -3, sink: e, seaH: 0 };
    return { n: -1, sink: -1, seaH: 0 };
  }
  const [land, h, tf] = sim.terrainAt(c);
  if (!front && !land && tf & TER.WATER) return { n: -2, sink: -1, seaH: h };
  return { n: -1, sink: -1, seaH: 0 };
}

/** nhu cầu còn lại của bến lưu chất trong tick này (p2 = nhu cầu / tick; 0 = không giới hạn) */
const sinkRoom = (sim: FactorySim, e: number, recv: Map<number, number>) => (sim.p2[e] > 0 ? Math.max(0, sim.p2[e] - (recv.get(e) ?? 0)) : Infinity);

function fluidPhase(sim: FactorySim, x: Rs3) {
  const tide = x.tideAt(sim.tick);
  const recv = new Map<number, number>();
  interface Act {
    e: number;
    src: number;
    dst: number;
    sink: number;
    req: number;
    fl: number;
    g: number;
  }
  const acts: Act[] = [];
  for (let e = 0; e < sim.maxId; e++) {
    const k = sim.kind[e];
    if (k !== KIND.PUMP && k !== KIND.VALVE) continue;
    x.moved[e] = 0;
    if (x.ctl[e] === 0) continue;
    const c = sim.cellOf(e);
    const d = sim.dir[e];
    const a = endOf(sim, x, nbCell(sim, c, (d + 2) & 3), false);
    const b = endOf(sim, x, nbCell(sim, c, d), true);
    if (a.n === -1 || b.n === -1) continue;
    if (k === KIND.VALVE && a.n < 0) continue;
    let req = k === KIND.PUMP ? PUMP_RATE : VALVE_RATE;
    let fl: number = ITEM.WATER;
    if (a.n === -2) {
      // cửa lấy nước: hút khi mực triều cao hơn đáy ô nước sau bơm
      if (tide <= a.seaH) continue;
    } else {
      const N = x.nets[a.n];
      if (!N || N.vol <= 0) continue;
      fl = N.fl;
      if (k === KIND.VALVE) req = Math.min(req, Math.max(0, N.vol - Math.floor((N.cap * Math.max(0, Math.min(100, sim.p1[e]))) / 100)));
    }
    if (b.n === -3 && sim.p0[b.sink] !== fl) continue;
    if (b.n >= 0 && b.n === a.n) continue;
    if (req > 0) acts.push({ e, src: a.n, dst: b.n, sink: b.sink, req, fl, g: 0 });
  }
  // 1. mạng nguồn: chia theo tỷ lệ yêu cầu
  const bySrc = new Map<number, Act[]>();
  for (const a of acts) {
    if (a.src === -2) a.g = a.req;
    else {
      const l = bySrc.get(a.src) ?? [];
      l.push(a);
      bySrc.set(a.src, l);
    }
  }
  for (const [n, l] of bySrc) {
    const s = shareFair(x.nets[n].vol, l.map((a) => a.req), l.map((a) => a.e), x.carT);
    l.forEach((a, i) => (a.g = s[i]));
  }
  // 2. mạng đích: chia chỗ theo tỷ lệ; khác lưu chất với mạng đích đang chứa → 0 (mạng rỗng nhận lưu chất của bơm id nhỏ nhất)
  const byDst = new Map<number, Act[]>();
  for (const a of acts) {
    if (a.dst < 0) continue;
    const l = byDst.get(a.dst) ?? [];
    l.push(a);
    byDst.set(a.dst, l);
  }
  // bến có nhu cầu giới hạn: chia nhu cầu theo tỷ lệ giữa các bơm đổ thẳng vào
  const bySink = new Map<number, Act[]>();
  for (const a of acts)
    if (a.dst === -3 && sim.p2[a.sink] > 0) {
      const l = bySink.get(a.sink) ?? [];
      l.push(a);
      bySink.set(a.sink, l);
    }
  for (const [e, l] of bySink) {
    const s = shareFair(sim.p2[e], l.map((a) => a.g), l.map((a) => a.e), x.carP);
    l.forEach((a, i) => (a.g = s[i]));
  }
  for (const [n, l] of byDst) {
    const N = x.nets[n];
    const fl = N.vol > 0 ? N.fl : l.find((a) => a.g > 0)?.fl ?? 0;
    for (const a of l) if (a.fl !== fl) a.g = 0;
    const s = shareFair(Math.max(0, N.cap - N.vol), l.map((a) => a.g), l.map((a) => a.e), x.carP);
    l.forEach((a, i) => (a.g = s[i]));
  }
  // 3. áp dụng (tổng ra ≤ V đầu pha, tổng vào ≤ chỗ đầu pha → 0 ≤ V ≤ sức chứa)
  for (const a of acts) {
    if (a.g <= 0) continue;
    if (a.src === -2) x.fIn += a.g;
    else {
      const S = x.nets[a.src];
      S.vol -= a.g;
      if (S.vol === 0) S.fl = 0;
    }
    if (a.dst >= 0) {
      const D = x.nets[a.dst];
      D.vol += a.g;
      D.fl = a.fl;
    } else {
      deliver(sim, x, a.sink, a.g);
      recv.set(a.sink, (recv.get(a.sink) ?? 0) + a.g);
    }
    x.moved[a.e] = a.g;
    x.movedSum[a.e] += a.g;
  }
  // 4. bến lưu chất hút mạng kề cùng loại theo nhu cầu còn lại; nhiều bến chung một mạng thiếu nước → chia theo TỶ LỆ nhu cầu
  const byNet = new Map<number, number[]>();
  for (let e = 0; e < sim.maxId; e++) {
    if (sim.kind[e] !== KIND.SINK || !isFluidItem(sim.p0[e])) continue;
    const c = sim.cellOf(e);
    for (let d = 0; d < 4; d++) {
      const n = netAtCell(sim, nbCell(sim, c, d));
      if (n < 0) continue;
      const l = byNet.get(n) ?? [];
      if (!l.includes(e)) l.push(e);
      byNet.set(n, l);
    }
  }
  for (const n of [...byNet.keys()].sort((a, b) => a - b)) {
    const N = x.nets[n];
    const l = byNet.get(n)!.filter((e) => N.vol > 0 && N.fl === sim.p0[e]);
    if (!l.length) continue;
    const req = l.map((e) => Math.min(N.vol, sinkRoom(sim, e, recv)));
    const s = shareFair(N.vol, req, l, x.carT);
    l.forEach((e, i) => {
      if (s[i] <= 0) return;
      deliver(sim, x, e, s[i]);
      recv.set(e, (recv.get(e) ?? 0) + s[i]);
      N.vol -= s[i];
    });
    if (N.vol === 0) N.fl = 0;
  }
}

function deliver(sim: FactorySim, x: Rs3, e: number, q: number) {
  sim.got[e * ITEM_COUNT + sim.p0[e]] += q;
  x.fOut += q;
  if (sim.firstAt[e] < 0) sim.firstAt[e] = sim.tick;
  sim.crafts[e] += q;
}

// ───────────── băm / ảnh chụp ─────────────

export function rs3Hash(sim: FactorySim, mix: (v: number) => void) {
  const x = sim.x3!;
  if (x.dirty) rebuildFluid(sim);
  x.flush(sim);
  mix(0x52533300);
  for (let e = 0; e < sim.maxId; e++) {
    if (!sim.kind[e]) continue;
    mix(x.fv[e]);
    mix(x.ft[e]);
    mix(x.lastEnd[e]);
    mix(x.lv[e]);
    mix(x.ls[e]);
    mix(x.ctl[e]);
    mix(x.carT[e]);
    mix(x.carP[e]);
  }
  mix(x.fIn);
  mix(x.fOut);
  mix(x.fLost);
  mix(x.fVent);
}

export function rs3Snap(sim: FactorySim): Rs3Snap {
  const x = sim.x3!;
  if (x.dirty) rebuildFluid(sim);
  x.flush(sim);
  const fv: number[] = [];
  const le: number[] = [];
  const lg: number[] = [];
  const car: number[] = [];
  for (let e = 0; e < sim.maxId; e++) {
    const k = sim.kind[e];
    if (!k) continue;
    if (x.fv[e]) fv.push(e, x.fv[e], x.ft[e]);
    if (k === KIND.MACHINE && x.lastEnd[e] >= 0) le.push(e, x.lastEnd[e]);
    if (isLogicKind(k) && (x.lv[e] || x.ls[e])) lg.push(e, x.lv[e], x.ls[e]);
    if (x.carT[e] || x.carP[e]) car.push(e, x.carT[e], x.carP[e]);
  }
  return { tide: x.tide ? { period: x.tide.period, levels: [...x.tide.levels] } : null, fv, le, lg, car, cnt: [x.fIn, x.fOut, x.fLost, x.fVent] };
}

/** khôi phục SAU khi thực thể đã được dựng lại (ctl tính lại ở tick kế — lưu luôn để băm khớp) */
export function rs3Load(sim: FactorySim, s: Rs3Snap) {
  const x = sim.x3!;
  x.tide = s.tide ? { period: s.tide.period, levels: [...s.tide.levels] } : null;
  for (let i = 0; i + 2 < s.fv.length; i += 3) {
    x.fv[s.fv[i]] = s.fv[i + 1];
    x.ft[s.fv[i]] = s.fv[i + 2];
  }
  for (let i = 0; i + 1 < s.le.length; i += 2) x.lastEnd[s.le[i]] = s.le[i + 1];
  for (let i = 0; i + 2 < s.lg.length; i += 3) {
    x.lv[s.lg[i]] = s.lg[i + 1];
    x.ls[s.lg[i]] = s.lg[i + 2];
  }
  const car = s.car ?? [];
  for (let i = 0; i + 2 < car.length; i += 3) {
    x.carT[car[i]] = car[i + 1];
    x.carP[car[i]] = car[i + 2];
  }
  [x.fIn, x.fOut, x.fLost, x.fVent] = s.cnt;
  x.dirty = true;
  // ctl được suy lại từ lv (OR các mạch trỏ vào) — đúng như cuối tick đã chụp
  for (let f = 0; f < sim.maxId; f++) x.ctl[f] = -1;
  for (let e = 0; e < sim.maxId; e++) {
    if (!isLogicKind(sim.kind[e])) continue;
    const f = entAtCell(sim, nbCell(sim, sim.cellOf(e), sim.dir[e]));
    if (f < 0) continue;
    const k = sim.kind[f];
    if (k !== KIND.PUMP && k !== KIND.VALVE && k !== KIND.SPLIT && k !== KIND.INSERTER) continue;
    x.ctl[f] = Math.max(0, x.ctl[f]) | x.lv[e];
  }
}

/** đặt sẵn lưu chất vào ô ống / bể (dựng màn / bàn thử — trước tick đầu; phần vượt sức chứa bỏ) */
export function seedFluid(sim: FactorySim, x: number, y: number, fl: number, vol: number) {
  const e = sim.entAt(x, y);
  if (e < 0 || !isFluidCell(sim.kind[e]) || !sim.x3) return;
  const X = sim.x3;
  if (X.dirty) rebuildFluid(sim);
  X.flush(sim);
  const old = X.fv[e];
  X.fv[e] = Math.min(cellCap(sim, e), vol);
  X.ft[e] = fl;
  X.fIn += X.fv[e] - old;
  // thể tích các mạng đã nằm ở fv (flush) → dựng lại từ fv, không chia lại từ mạng cũ
  X.nets = [];
  rebuildFluid(sim);
}

/** tổng lưu chất đang nằm trong các mạng (kiểm bảo toàn: fIn = trong mạng + fOut + fLost + fVent) */
export function fluidStored(sim: FactorySim): number {
  const x = sim.x3!;
  if (x.dirty) rebuildFluid(sim);
  return x.nets.reduce((a, n) => a + n.vol, 0);
}

/**
 * Số liệu giao diện (gửi kèm `stats` của Worker): mực triều + mỗi thực thể rs3 một bộ 4 số [id, a, b, c]:
 * ống / bể → [id, thể tích mạng, sức chứa mạng, món]; bơm / van → [id, lượng chuyển / tick, điều khiển (−1 / 0 / 1), 0];
 * cảm biến / cổng → [id, đầu ra, trạng thái, 0].
 */
export const RS3_STAT_STRIDE = 4;
export function rs3Stats(sim: FactorySim): { tide: number; ent: number[] } {
  const x = sim.x3!;
  if (x.dirty) rebuildFluid(sim);
  const ent: number[] = [];
  for (let e = 0; e < sim.maxId; e++) {
    const k = sim.kind[e];
    if (isFluidCell(k)) {
      const n = x.nets[x.netOf[e]];
      ent.push(e, n ? n.vol : 0, n ? n.cap : 0, n ? n.fl : 0);
    } else if (k === KIND.PUMP || k === KIND.VALVE) ent.push(e, x.moved[e], x.ctl[e], 0);
    else if (isLogicKind(k)) ent.push(e, x.lv[e], x.ls[e], 0);
  }
  return { tide: x.tideAt(sim.tick), ent };
}

/** số liệu UI: mỗi mạng [khoá, thể tích, sức chứa, món], mỗi bơm / van [id, đã chuyển tick vừa rồi, điều khiển] */
export function fluidStats(sim: FactorySim) {
  const x = sim.x3!;
  if (x.dirty) rebuildFluid(sim);
  return {
    tide: x.tideAt(sim.tick),
    nets: x.nets.map((n) => ({ key: n.key, ents: n.ents, vol: n.vol, cap: n.cap, fl: n.fl })),
    movers: (() => {
      const out: { e: number; moved: number; ctl: number }[] = [];
      for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] === KIND.PUMP || sim.kind[e] === KIND.VALVE) out.push({ e, moved: x.moved[e], ctl: x.ctl[e] });
      return out;
    })(),
  };
}
