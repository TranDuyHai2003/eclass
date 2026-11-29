/**
 * Lõi mô phỏng nhà máy tất định (docs/ai-reviews/factory-map/PLAN.md §2).
 *
 * Hướng dữ liệu: mảng kiểu số theo thực thể (SoA), lưới ô → id thực thể. Không import three / React / DOM.
 *  • Băng tải KHÔNG mô phỏng từng món: các ô băng nối liền được gộp thành ĐOẠN (transport line). Mỗi đoạn giữ hàng đợi vòng
 *    các món theo thứ tự từ đầu ra, lưu KHOẢNG CÁCH tới món phía trước (gap) thay vì vị trí → dòng chạy tự do chỉ sửa 1 số / tick,
 *    hàng dồn (đã nén) không phải duyệt lại nhờ "tiền tố nén" (prefix).
 *  • Ngủ / đánh thức: thực thể không làm được gì (thiếu nguyên liệu, đầu ra đầy) thì ngủ; đăng ký "chờ ô" ở ô đích, ô đích có
 *    chỗ thì đánh thức. Máy đang chạy ngủ tới tick xong (hàng đợi hẹn giờ). Đoạn băng đã nén hết + đầu bị chặn thì ngủ.
 *  • Thứ tự tick cố định: lệnh → hẹn giờ → pha THỰC THỂ (id tăng dần) → pha ĐOẠN BĂNG (id tăng dần). Đánh thức trong pha:
 *    id lớn hơn id đang xử lý → xử lý ngay trong tick này, còn lại → tick sau. Nhờ vậy chế độ noSleep (xử lý mọi thứ mỗi tick)
 *    cho kết quả GIỐNG HỆT chế độ ngủ (test so băm trạng thái) — ngủ chỉ là tối ưu, không đổi luật.
 *  • Lệnh xây có tick; nhật ký lệnh + trạng thái đầu = phát lại cho cùng băm.
 */
import { BELT_SPEED, CHEST_CAP, DX, DY, GAP, IN_MULT, ITEM_COUNT, KIND, OUT_CAP, RECIPES, SUB, opposite, sourceGap, type Dir, type Kind } from "./defs";

/**
 * Lệnh xây / điều độ. Nguồn: p0 = loại món, p1 = tốc độ (món / GIỜ). Máy: p0 = công thức. Kho: p0 = sức chứa. Bến: p0 = món nhận (0 = mọi món),
 * p1 = nhãn (0 = A, 1 = B…). "param" là lệnh của MÀN (đổi tốc độ nguồn khi thử biến thể) — bỏ qua khoá.
 */
export type Command =
  | { k: "place"; x: number; y: number; kind: Kind; dir: Dir; p0?: number; p1?: number; locked?: boolean }
  | { k: "remove"; x: number; y: number }
  | { k: "rotate"; x: number; y: number; dir?: Dir }
  | { k: "param"; x: number; y: number; p0?: number; p1?: number }
  | { k: "batch"; cmds: Command[] };

export type CmdError = "bounds" | "water" | "occupied" | "locked" | "empty" | "limit";
export interface CmdResult {
  ok: boolean;
  /** số thao tác con đã áp dụng (batch) */
  applied: number;
  err?: CmdError;
}
export interface LogEntry {
  tick: number;
  cmd: Command;
}

/** khoá công cụ (giới hạn số lượng theo màn) */
export type ToolKey = "belt" | "split" | "press" | "assemble" | "chest" | "source" | "sink";
export function toolKey(kind: number, p0: number): ToolKey {
  if (kind === KIND.BELT) return "belt";
  if (kind === KIND.SPLIT) return "split";
  if (kind === KIND.MACHINE) return p0 === 1 ? "assemble" : "press";
  if (kind === KIND.CHEST) return "chest";
  if (kind === KIND.SOURCE) return "source";
  return "sink";
}

/** trạng thái hiển thị của thực thể */
export const ST = { IDLE: 0, WORK: 1, BLOCKED: 2 } as const;

export interface SimOptions {
  /** xử lý mọi thực thể / đoạn mỗi tick (đối chứng cho test ngủ / đánh thức) */
  noSleep?: boolean;
}

/** ảnh chụp trạng thái (JSON) — đủ để tiếp tục mô phỏng y hệt */
export interface Snapshot {
  v: 1;
  W: number;
  H: number;
  tick: number;
  land: number[];
  maxId: number;
  free: number[];
  /** mỗi thực thể: id, kind, dir, x, y, p0, p1, locked, bufA, bufB, outN, finish, rr, held, crafts */
  ents: number[];
  chests: [number, number[]][];
  got: [number, number[]][];
  /** món trên băng: ô, quãng còn lại tới mép ra của ô, loại */
  items: number[];
  lost: number;
  limits: Partial<Record<ToolKey, number>>;
  /** con trỏ luân phiên của chỗ gộp: [ô, hướng] */
  rr: [number, number][];
}

const ENT_FIELDS = 15;
const NO_CELL = -1;
/** khoá hẹn giờ: tick · 2^21 + id (chính xác tới ~4·10⁹ tick) */
const TKEY = 2097152;

function grow<T extends Int32Array | Uint8Array | Int16Array>(a: T, n: number): T {
  if (a.length >= n) return a;
  const b = new (a.constructor as new (n: number) => T)(Math.max(n, a.length * 2, 16));
  b.set(a);
  return b;
}

/** hàng đợi ưu tiên số nguyên nhỏ nhất trước (id) */
class MinHeap {
  a = new Int32Array(64);
  n = 0;
  push(v: number) {
    if (this.n >= this.a.length) this.a = grow(this.a, this.n + 1);
    let i = this.n++;
    const a = this.a;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p] <= v) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = v;
  }
  pop(): number {
    const a = this.a;
    const top = a[0];
    const last = a[--this.n];
    let i = 0;
    const n = this.n;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && a[c + 1] < a[c]) c++;
      if (a[c] >= last) break;
      a[i] = a[c];
      i = c;
    }
    a[i] = last;
    return top;
  }
}
/** hàng đợi hẹn giờ (khoá số thực chính xác) */
class TimerHeap {
  a: number[] = [];
  push(v: number) {
    const a = this.a;
    let i = a.length;
    a.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p] <= v) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = v;
  }
  peek() {
    return this.a.length ? this.a[0] : Infinity;
  }
  pop(): number {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      let i = 0;
      const n = a.length;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && a[c + 1] < a[c]) c++;
        if (a[c] >= last) break;
        a[i] = a[c];
        i = c;
      }
      a[i] = last;
    }
    return top;
  }
}

export class FactorySim {
  readonly W: number;
  readonly H: number;
  readonly noSleep: boolean;
  tick = 0;
  /** 1 = xây được */
  readonly land: Uint8Array;
  /** ô → id thực thể (−1 trống) */
  readonly cell: Int32Array;
  limits: Partial<Record<ToolKey, number>> = {};
  /** số món bị mất (gỡ băng / máy đang chứa hàng) */
  lost = 0;
  /** số lần dựng lại cấu trúc băng */
  rebuilds = 0;

  // ── thực thể (SoA) ──
  maxId = 0;
  private free: number[] = [];
  kind = new Uint8Array(64);
  dir = new Uint8Array(64);
  ex = new Int16Array(64);
  ey = new Int16Array(64);
  p0 = new Int32Array(64);
  p1 = new Int32Array(64);
  locked = new Uint8Array(64);
  bufA = new Int32Array(64);
  bufB = new Int32Array(64);
  outN = new Int32Array(64);
  finish = new Int32Array(64);
  rr = new Uint8Array(64);
  held = new Uint8Array(64);
  /** mẻ đã xong (máy) / món đã nhả (nguồn) / món đã nhận (bến) — tích luỹ */
  crafts = new Int32Array(64);
  /** bến: số món nhận theo loại (id · ITEM_COUNT + loại) */
  got = new Int32Array(64 * ITEM_COUNT);
  private chest = new Map<number, number[]>();

  // ── đoạn băng (dựng lại khi đổi cấu trúc) ──
  segN = 0;
  segOf: Int32Array;
  /** chỉ số ô trong đoạn (0 = đầu vào) */
  segIdx: Int32Array;
  /** hướng món đi VÀO ô (khác hướng băng = ô cua) */
  entry: Uint8Array;
  /** ô đầu đoạn: mặt nạ các hướng đi vào được (bit = hướng) — ≥ 2 bit = chỗ gộp */
  headIn: Uint8Array;
  /** chỗ gộp: hướng được ưu tiên kế tiếp (luân phiên kiểu khoá kéo) — giữ theo ô qua các lần dựng lại */
  headRr: Uint8Array;
  segStart = new Int32Array(0);
  segTiles = new Int32Array(0);
  tileList = new Int32Array(0);
  segOut = new Int32Array(0);
  segLen = new Int32Array(0);
  rbOff = new Int32Array(0);
  rbCap = new Int32Array(0);
  rbHead = new Int32Array(0);
  rbCnt = new Int32Array(0);
  segSum = new Int32Array(0);
  segPrefix = new Int32Array(0);
  segBlocked = new Uint8Array(0);
  segWalk = new Int32Array(0);
  segFull = new Int32Array(0);
  segDone = new Int32Array(0);
  /** số món đã ra khỏi đầu ra của đoạn (tích luỹ — đo thông lượng) */
  segOutCnt = new Int32Array(0);
  gap = new Int32Array(0);
  itm = new Uint8Array(0);
  mv = new Uint8Array(0);

  // ── lập lịch ──
  private topoDirty = true;
  private phase = 0;
  private curE = -1;
  private curS = -1;
  private eHeap = new MinHeap();
  private sHeap = new MinHeap();
  private eInCur = new Uint8Array(64);
  private sInCur = new Uint8Array(0);
  private eNext: number[] = [];
  private sNext: number[] = [];
  private eInNext = new Uint8Array(64);
  private sInNext = new Uint8Array(0);
  private timers = new TimerHeap();
  private waiters = new Map<number, number[]>();
  private pending: Command[] = [];
  /** nhật ký lệnh đã áp dụng (phát lại) */
  readonly log: LogEntry[] = [];
  /** kết quả lệnh của tick vừa chạy */
  lastResults: CmdResult[] = [];
  /** số thực thể / đoạn đã xử lý ở tick vừa chạy (đo hiệu quả ngủ) */
  workE = 0;
  workS = 0;

  constructor(W: number, H: number, opts: SimOptions = {}) {
    this.W = W;
    this.H = H;
    this.noSleep = !!opts.noSleep;
    this.land = new Uint8Array(W * H).fill(1);
    this.cell = new Int32Array(W * H).fill(-1);
    this.segOf = new Int32Array(W * H).fill(-1);
    this.segIdx = new Int32Array(W * H);
    this.entry = new Uint8Array(W * H);
    this.headIn = new Uint8Array(W * H);
    this.headRr = new Uint8Array(W * H);
  }

  // ───────────── tiện ích ô ─────────────

  idx(x: number, y: number) {
    return x < 0 || y < 0 || x >= this.W || y >= this.H ? NO_CELL : y * this.W + x;
  }
  /** ô kề theo hướng d (−1 ngoài lưới) */
  nb(c: number, d: number) {
    const x = (c % this.W) + DX[d];
    const y = ((c / this.W) | 0) + DY[d];
    return this.idx(x, y);
  }
  entAt(x: number, y: number) {
    const c = this.idx(x, y);
    return c < 0 ? -1 : this.cell[c];
  }
  private cellOf(e: number) {
    return this.ey[e] * this.W + this.ex[e];
  }
  /** các ô mà thực thể e đẩy hàng vào (băng / máy / nguồn / kho: phía trước; bộ chia: trái, trước, phải) */
  outCells(e: number): number[] {
    const k = this.kind[e];
    const c = this.cellOf(e);
    const d = this.dir[e];
    if (k === KIND.SPLIT) return [this.nb(c, (d + 3) & 3), this.nb(c, d), this.nb(c, (d + 1) & 3)];
    if (k === KIND.SINK) return [];
    return [this.nb(c, d)];
  }

  // ───────────── lệnh ─────────────

  /** xếp lệnh — áp dụng đầu tick kế tiếp (ghi nhật ký kèm tick đó) */
  enqueue(cmd: Command) {
    this.pending.push(cmd);
  }

  /** đặt thực thể NGAY (dựng màn trước tick 0; không ghi nhật ký) */
  setup(cmd: Command): CmdResult {
    return this.apply(cmd);
  }

  /** đặt sẵn một món lên ô băng (x, y), cách mép ra của ô `o` đơn vị con (dựng màn) */
  seed(x: number, y: number, item: number, o = SUB / 2) {
    const c = this.idx(x, y);
    if (c < 0 || this.cell[c] < 0 || this.kind[this.cell[c]] !== KIND.BELT) return false;
    if (this.topoDirty) this.rebuild();
    const items = this.collectItems();
    items.push(c, o, item);
    this.rebuild(items);
    return true;
  }

  private apply(cmd: Command): CmdResult {
    if (cmd.k === "batch") {
      let applied = 0;
      let err: CmdError | undefined;
      for (const c of cmd.cmds) {
        const r = this.apply(c);
        applied += r.applied;
        if (!r.ok && !err) err = r.err;
      }
      return { ok: !err, applied, err };
    }
    const c = this.idx(cmd.x, cmd.y);
    if (c < 0) return { ok: false, applied: 0, err: "bounds" };
    const e = this.cell[c];
    if (cmd.k === "remove") {
      if (e < 0) return { ok: false, applied: 0, err: "empty" };
      if (this.locked[e]) return { ok: false, applied: 0, err: "locked" };
      this.destroy(e);
      return { ok: true, applied: 1 };
    }
    if (cmd.k === "param") {
      if (e < 0) return { ok: false, applied: 0, err: "empty" };
      if (cmd.p0 !== undefined) this.p0[e] = cmd.p0;
      if (cmd.p1 !== undefined) this.p1[e] = cmd.p1;
      this.wakeEnt(e);
      return { ok: true, applied: 1 };
    }
    if (cmd.k === "rotate") {
      if (e < 0) return { ok: false, applied: 0, err: "empty" };
      if (this.locked[e]) return { ok: false, applied: 0, err: "locked" };
      const nd = cmd.dir ?? (((this.dir[e] + 1) & 3) as Dir);
      if (nd === this.dir[e]) return { ok: true, applied: 0 };
      this.dir[e] = nd;
      this.topoDirty = true;
      this.wakeEnt(e);
      return { ok: true, applied: 1 };
    }
    // place
    if (!this.land[c]) return { ok: false, applied: 0, err: "water" };
    if (e >= 0) {
      // băng đè băng = đổi hướng (kéo tuyến qua băng cũ)
      if (cmd.kind === KIND.BELT && this.kind[e] === KIND.BELT) {
        if (this.locked[e]) return { ok: false, applied: 0, err: "locked" };
        if (this.dir[e] === cmd.dir) return { ok: true, applied: 0 };
        this.dir[e] = cmd.dir;
        this.topoDirty = true;
        return { ok: true, applied: 1 };
      }
      return { ok: false, applied: 0, err: "occupied" };
    }
    const p0 = cmd.p0 ?? (cmd.kind === KIND.CHEST ? CHEST_CAP : 0);
    if (!cmd.locked) {
      const key = toolKey(cmd.kind, p0);
      const lim = this.limits[key];
      if (lim !== undefined && this.countTool(key) >= lim) return { ok: false, applied: 0, err: "limit" };
    }
    this.create(c, cmd.kind, cmd.dir, p0, cmd.p1 ?? 0, !!cmd.locked);
    return { ok: true, applied: 1 };
  }

  /** số thực thể người chơi đặt (không khoá) theo công cụ */
  countTool(key: ToolKey): number {
    let n = 0;
    for (let e = 0; e < this.maxId; e++) if (this.kind[e] && !this.locked[e] && toolKey(this.kind[e], this.p0[e]) === key) n++;
    return n;
  }

  private ensureEnt(n: number) {
    if (this.kind.length >= n) return;
    this.kind = grow(this.kind, n);
    this.dir = grow(this.dir, n);
    this.ex = grow(this.ex, n);
    this.ey = grow(this.ey, n);
    this.p0 = grow(this.p0, n);
    this.p1 = grow(this.p1, n);
    this.locked = grow(this.locked, n);
    this.bufA = grow(this.bufA, n);
    this.bufB = grow(this.bufB, n);
    this.outN = grow(this.outN, n);
    this.finish = grow(this.finish, n);
    this.rr = grow(this.rr, n);
    this.held = grow(this.held, n);
    this.crafts = grow(this.crafts, n);
    this.eInCur = grow(this.eInCur, n);
    this.eInNext = grow(this.eInNext, n);
    this.got = grow(this.got, this.kind.length * ITEM_COUNT);
  }

  private create(c: number, kind: number, dir: number, p0: number, p1: number, locked: boolean, id?: number) {
    // id tất định: tái dùng id trống gần nhất (ngăn xếp), không thì id mới
    const e = id ?? (this.free.length ? this.free.pop()! : this.maxId++);
    this.ensureEnt(Math.max(e, this.maxId) + 1);
    this.kind[e] = kind;
    this.dir[e] = dir;
    this.ex[e] = c % this.W;
    this.ey[e] = (c / this.W) | 0;
    this.p0[e] = p0;
    this.p1[e] = p1;
    this.locked[e] = locked ? 1 : 0;
    this.bufA[e] = 0;
    this.bufB[e] = 0;
    this.outN[e] = 0;
    this.finish[e] = -1;
    this.rr[e] = 0;
    this.held[e] = 0;
    this.crafts[e] = 0;
    this.got.fill(0, e * ITEM_COUNT, e * ITEM_COUNT + ITEM_COUNT);
    this.cell[c] = e;
    if (kind === KIND.CHEST) this.chest.set(e, []);
    if (kind === KIND.SOURCE) {
      this.finish[e] = this.tick + 1;
      this.timers.push((this.tick + 1) * TKEY + e);
    }
    this.topoDirty = true;
    return e;
  }

  private destroy(e: number) {
    const c = this.cellOf(e);
    const k = this.kind[e];
    if (k === KIND.MACHINE) this.lost += this.bufA[e] + this.bufB[e] + this.outN[e];
    if (k === KIND.SPLIT && this.held[e]) this.lost++;
    if (k === KIND.CHEST) this.lost += this.chest.get(e)?.length ?? 0;
    this.chest.delete(e);
    this.kind[e] = KIND.EMPTY;
    this.finish[e] = -1;
    this.cell[c] = -1;
    this.free.push(e);
    this.topoDirty = true;
  }

  // ───────────── lập lịch ─────────────

  private wakeEnt(e: number) {
    if (this.phase === 0 || (this.phase === 1 && e > this.curE)) {
      if (!this.eInCur[e]) {
        this.eInCur[e] = 1;
        this.eHeap.push(e);
      }
    } else if (!this.eInNext[e]) {
      this.eInNext[e] = 1;
      this.eNext.push(e);
    }
  }
  private wakeSeg(s: number) {
    if (this.phase < 2 || s > this.curS) {
      if (!this.sInCur[s]) {
        this.sInCur[s] = 1;
        this.sHeap.push(s);
      }
    } else if (!this.sInNext[s]) {
      this.sInNext[s] = 1;
      this.sNext.push(s);
    }
  }
  private stayEnt(e: number) {
    if (!this.eInNext[e]) {
      this.eInNext[e] = 1;
      this.eNext.push(e);
    }
  }
  /** đăng ký "chờ ô c có chỗ" (h ≥ 0: thực thể, h < 0: đoạn −h−1) */
  private wait(c: number, h: number) {
    if (c < 0 || this.noSleep) return;
    const l = this.waiters.get(c);
    if (l) l.push(h);
    else this.waiters.set(c, [h]);
  }
  /** ô c vừa có chỗ → đánh thức mọi kẻ đang chờ */
  private wakeCell(c: number) {
    const l = this.waiters.get(c);
    if (!l) return;
    this.waiters.delete(c);
    for (const h of l) {
      if (h >= 0) {
        if (this.kind[h]) this.wakeEnt(h);
      } else if (-h - 1 < this.segN) this.wakeSeg(-h - 1);
    }
  }
  private wakeAll() {
    for (let e = 0; e < this.maxId; e++) if (this.kind[e] && this.kind[e] !== KIND.BELT) this.wakeEnt(e);
    for (let s = 0; s < this.segN; s++) this.wakeSeg(s);
  }

  // ───────────── tick ─────────────

  step() {
    this.tick++;
    this.phase = 0;
    // việc dồn từ tick trước
    for (const e of this.eNext) {
      this.eInNext[e] = 0;
      this.wakeEnt(e);
    }
    this.eNext.length = 0;
    for (const s of this.sNext) {
      if (s < this.segN) {
        this.sInNext[s] = 0;
        this.wakeSeg(s);
      }
    }
    this.sNext.length = 0;
    // lệnh
    this.lastResults = [];
    if (this.pending.length) {
      const cmds = this.pending;
      this.pending = [];
      for (const cmd of cmds) {
        this.log.push({ tick: this.tick, cmd });
        this.lastResults.push(this.apply(cmd));
      }
    }
    if (this.topoDirty) this.rebuild();
    if (this.noSleep) this.wakeAll();
    // hẹn giờ tới hạn
    while (this.timers.peek() < (this.tick + 1) * TKEY) {
      const k = this.timers.pop();
      const e = k % TKEY;
      if (this.kind[e]) this.wakeEnt(e);
    }
    // pha thực thể
    this.phase = 1;
    this.workE = 0;
    while (this.eHeap.n) {
      const e = this.eHeap.pop();
      this.eInCur[e] = 0;
      this.curE = e;
      this.workE++;
      this.runEnt(e);
    }
    // pha đoạn băng
    this.phase = 2;
    this.workS = 0;
    while (this.sHeap.n) {
      const s = this.sHeap.pop();
      this.sInCur[s] = 0;
      this.curS = s;
      this.workS++;
      this.runSeg(s);
    }
    this.phase = 0;
    this.curE = -1;
    this.curS = -1;
  }

  run(ticks: number) {
    for (let i = 0; i < ticks; i++) this.step();
  }

  // ───────────── thực thể ─────────────

  private runEnt(e: number) {
    switch (this.kind[e]) {
      case KIND.SOURCE:
        return this.runSource(e);
      case KIND.MACHINE:
        return this.runMachine(e);
      case KIND.SPLIT:
        return this.runSplit(e);
      case KIND.CHEST:
        return this.runChest(e);
    }
  }

  private runSource(e: number) {
    if (this.outN[e] === 0 && this.finish[e] >= 0 && this.finish[e] <= this.tick) {
      this.outN[e] = 1;
      this.finish[e] = -1;
    }
    if (this.outN[e] > 0) {
      const c = this.cellOf(e);
      const d = this.dir[e];
      const t = this.nb(c, d);
      if (t >= 0 && this.offer(t, d, this.p0[e])) {
        this.outN[e] = 0;
        this.finish[e] = this.tick + sourceGap(this.p1[e], this.crafts[e]);
        this.crafts[e]++;
        this.timers.push(this.finish[e] * TKEY + e);
      } else this.wait(t, e);
    }
  }

  private runMachine(e: number) {
    const r = RECIPES[this.p0[e]];
    if (!r) return;
    if (this.finish[e] >= 0 && this.finish[e] <= this.tick) {
      this.outN[e] += r.outN;
      this.finish[e] = -1;
      this.crafts[e]++;
    }
    const c = this.cellOf(e);
    if (this.outN[e] > 0) {
      const d = this.dir[e];
      const t = this.nb(c, d);
      if (t >= 0 && this.offer(t, d, r.out)) {
        this.outN[e]--;
        if (this.outN[e] > 0) this.stayEnt(e);
      } else this.wait(t, e);
    }
    if (this.finish[e] < 0 && this.outN[e] + r.outN <= OUT_CAP) {
      const a = r.inputs[0];
      const b = r.inputs[1];
      if (a && this.bufA[e] >= a[1] && (!b || this.bufB[e] >= b[1])) {
        this.bufA[e] -= a[1];
        if (b) this.bufB[e] -= b[1];
        this.finish[e] = this.tick + r.ticks;
        this.timers.push(this.finish[e] * TKEY + e);
        this.wakeCell(c);
      }
    }
  }

  private runSplit(e: number) {
    const item = this.held[e];
    if (!item) return;
    const c = this.cellOf(e);
    const base = this.dir[e];
    for (let k = 0; k < 3; k++) {
      const o = (this.rr[e] + k) % 3;
      const d = (base + 3 + o) & 3; // 0: trái, 1: trước, 2: phải
      const t = this.nb(c, d);
      if (t >= 0 && this.offer(t, d, item)) {
        this.held[e] = 0;
        this.rr[e] = (o + 1) % 3;
        this.crafts[e]++;
        this.wakeCell(c);
        return;
      }
    }
    for (let o = 0; o < 3; o++) this.wait(this.nb(c, (base + 3 + o) & 3), e);
  }

  private runChest(e: number) {
    const q = this.chest.get(e);
    if (!q || !q.length) return;
    const c = this.cellOf(e);
    const d = this.dir[e];
    const t = this.nb(c, d);
    if (t >= 0 && this.offer(t, d, q[0])) {
      q.shift();
      this.crafts[e]++;
      this.wakeCell(c);
      if (q.length) this.stayEnt(e);
    } else this.wait(t, e);
  }

  /**
   * Đưa một món vào ô t, đi theo hướng d (từ ô t − d). Trả true nếu ô nhận.
   * Băng: chỉ nhận ở đầu đoạn, không nhận từ phía trước. Máy / kho / bộ chia: không nhận từ phía đầu ra.
   */
  private offer(t: number, d: number, item: number): boolean {
    const e = this.cell[t];
    if (e < 0) return false;
    const k = this.kind[e];
    switch (k) {
      case KIND.BELT: {
        if (d === opposite(this.dir[e])) return false;
        const s = this.segOf[t];
        if (s < 0 || this.segIdx[t] !== 0) return false;
        const L = this.segLen[s];
        const n = this.rbCnt[s];
        let g: number;
        let p: number;
        if (n > 0) {
          if (this.segSum[s] + GAP > L + BELT_SPEED) return false;
          p = Math.max(L, this.segSum[s] + GAP);
          g = p - this.segSum[s];
        } else {
          p = L;
          g = L;
        }
        // chỗ gộp: nhường hướng được ưu tiên hơn nếu nó đang có món chờ sát mép (luân phiên, không đói)
        const mask = this.headIn[t];
        if (mask & (mask - 1)) {
          const rr = this.headRr[t];
          for (let k = 0; k < 4; k++) {
            const dd = (rr + k) & 3;
            if (dd === d) break;
            if ((mask >> dd) & 1 && this.inputReady(t, dd)) return false;
          }
          this.headRr[t] = (d + 1) & 3;
        }
        const i = this.rbOff[s] + ((this.rbHead[s] + n) % this.rbCap[s]);
        this.gap[i] = g;
        this.itm[i] = item;
        this.mv[i] = 0;
        this.rbCnt[s] = n + 1;
        this.segSum[s] = p;
        this.wakeSeg(s);
        return true;
      }
      case KIND.SPLIT: {
        if (d !== this.dir[e] || this.held[e]) return false;
        this.held[e] = item;
        this.wakeEnt(e);
        return true;
      }
      case KIND.MACHINE: {
        if (d === opposite(this.dir[e])) return false;
        const r = RECIPES[this.p0[e]];
        if (!r) return false;
        const a = r.inputs[0];
        const b = r.inputs[1];
        if (a && a[0] === item && this.bufA[e] < a[1] * IN_MULT) {
          this.bufA[e]++;
          this.wakeEnt(e);
          return true;
        }
        if (b && b[0] === item && this.bufB[e] < b[1] * IN_MULT) {
          this.bufB[e]++;
          this.wakeEnt(e);
          return true;
        }
        return false;
      }
      case KIND.CHEST: {
        if (d === opposite(this.dir[e])) return false;
        const q = this.chest.get(e)!;
        if (q.length >= this.p0[e]) return false;
        q.push(item);
        this.wakeEnt(e);
        return true;
      }
      case KIND.SINK: {
        if (this.p0[e] && this.p0[e] !== item) return false;
        this.got[e * ITEM_COUNT + item]++;
        this.crafts[e]++;
        return true;
      }
    }
    return false;
  }

  /** nguồn đi vào ô t theo hướng d có món đang chờ giao không (đọc trạng thái — như nhau ở chế độ ngủ / không ngủ) */
  private inputReady(t: number, d: number): boolean {
    const n = this.nb(t, opposite(d));
    if (n < 0) return false;
    const e = this.cell[n];
    if (e < 0) return false;
    switch (this.kind[e]) {
      case KIND.BELT: {
        const s = this.segOf[n];
        return s >= 0 && this.rbCnt[s] > 0 && this.gap[this.rbOff[s] + this.rbHead[s]] === 0;
      }
      case KIND.MACHINE:
      case KIND.SOURCE:
        return this.outN[e] > 0;
      case KIND.SPLIT:
        return this.held[e] > 0;
      case KIND.CHEST:
        return (this.chest.get(e)?.length ?? 0) > 0;
    }
    return false;
  }

  // ───────────── đoạn băng ─────────────

  private runSeg(s: number) {
    const n = this.rbCnt[s];
    if (n === 0) {
      this.segBlocked[s] = 0;
      return;
    }
    this.segDone[s] = this.tick;
    const off = this.rbOff[s];
    const cap = this.rbCap[s];
    const head = this.rbHead[s];
    const gap = this.gap;
    // 1) di chuyển: bắt đầu từ món đầu tiên chưa nén; món nào đi đủ tốc độ thì mọi món sau cũng vậy (dừng duyệt)
    let i = this.segPrefix[s];
    const walk = i;
    let prev = 0;
    let broke = false;
    for (; i < n; i++) {
      const j = off + ((head + i) % cap);
      let slack = i === 0 ? gap[j] : gap[j] - GAP + prev;
      if (slack < 0) slack = 0;
      const d = slack < BELT_SPEED ? slack : BELT_SPEED;
      gap[j] += (i === 0 ? 0 : prev) - d;
      this.mv[j] = d;
      prev = d;
      if (d === BELT_SPEED) {
        broke = true;
        i++;
        break;
      }
    }
    this.segWalk[s] = walk;
    this.segFull[s] = broke ? i : n;
    this.segSum[s] -= broke ? BELT_SPEED : prev;
    // 2) món đầu ra đã tới mép → giao cho ô phía trước
    const j0 = off + head;
    if (gap[j0] === 0) {
      const out = this.segOut[s];
      const lastCell = this.tileList[this.segStart[s] + this.segTiles[s] - 1];
      if (out >= 0 && this.offer(out, this.dir[this.cell[lastCell]], this.itm[j0])) {
        this.rbHead[s] = (head + 1) % cap;
        this.rbCnt[s] = n - 1;
        if (n === 1) this.segSum[s] = 0;
        this.segOutCnt[s]++;
        this.segPrefix[s] = 0;
        this.segBlocked[s] = 0;
        this.segWalk[s] = Math.max(0, this.segWalk[s] - 1);
        this.segFull[s] = Math.max(0, this.segFull[s] - 1);
      } else {
        this.segBlocked[s] = 1;
        // tiền tố nén: món đầu kẹt + các món sát nhau phía sau
        let k = Math.max(1, this.segPrefix[s]);
        while (k < n && gap[off + ((head + k) % cap)] === GAP) k++;
        this.segPrefix[s] = k;
      }
    } else {
      this.segBlocked[s] = 0;
      this.segPrefix[s] = 0;
    }
    const cnt = this.rbCnt[s];
    // 3) đầu vào có chỗ → đánh thức kẻ chờ ở ô đầu đoạn
    const headCell = this.tileList[this.segStart[s]];
    if (this.waiters.has(headCell) && (cnt === 0 || this.segSum[s] + GAP <= this.segLen[s] + BELT_SPEED)) this.wakeCell(headCell);
    // 4) ngủ khi rỗng, hoặc đầu bị chặn và mọi món đã nén
    if (cnt === 0) return;
    if (this.segBlocked[s] && this.segPrefix[s] >= cnt) {
      this.wait(this.segOut[s], -s - 1);
      return;
    }
    if (!this.sInNext[s]) {
      this.sInNext[s] = 1;
      this.sNext.push(s);
    }
  }

  // ───────────── dựng lại cấu trúc băng ─────────────

  /** các thực thể đẩy hàng vào ô băng c và được ô đó nhận: [ô nguồn, hướng đi] */
  private beltInputs(c: number): [number, number][] {
    const e = this.cell[c];
    const back = opposite(this.dir[e]);
    const res: [number, number][] = [];
    for (let d = 0; d < 4; d++) {
      const n = this.nb(c, d);
      if (n < 0) continue;
      const f = this.cell[n];
      if (f < 0) continue;
      const travel = opposite(d); // từ n sang c
      if (travel === back) continue; // vào từ phía trước của băng: không nhận
      if (this.outCells(f).includes(c)) res.push([n, travel]);
    }
    return res;
  }

  private collectItems(): number[] {
    const out: number[] = [];
    for (let s = 0; s < this.segN; s++) {
      const n = this.rbCnt[s];
      if (!n) continue;
      const tiles = this.segTiles[s];
      let p = 0;
      for (let i = 0; i < n; i++) {
        const j = this.rbOff[s] + ((this.rbHead[s] + i) % this.rbCap[s]);
        p += this.gap[j];
        const fromTail = Math.min(tiles - 1, Math.floor(p / SUB));
        const cellIx = this.tileList[this.segStart[s] + tiles - 1 - fromTail];
        out.push(cellIx, p - fromTail * SUB, this.itm[j]);
      }
    }
    return out;
  }

  private rebuild(items?: number[]) {
    this.rebuilds++;
    const saved = items ?? this.collectItems();
    const W = this.W;
    const N = W * this.H;
    const segOf = this.segOf.fill(-1);
    const isCont = new Uint8Array(N);
    this.headIn.fill(0);
    const pred = new Int32Array(N).fill(-1);
    const entry = this.entry;
    // 1) đầu vào của từng ô băng
    for (let c = 0; c < N; c++) {
      const e = this.cell[c];
      if (e < 0 || this.kind[e] !== KIND.BELT) continue;
      const ins = this.beltInputs(c);
      const bd = this.dir[e];
      let mask = 0;
      for (const [, tr] of ins) mask |= 1 << tr;
      this.headIn[c] = mask;
      if (ins.length === 1 && this.kind[this.cell[ins[0][0]]] === KIND.BELT) {
        isCont[c] = 1;
        pred[c] = ins[0][0];
        entry[c] = ins[0][1];
      } else {
        let en = bd;
        if (ins.length && !ins.some((x) => x[1] === bd)) en = ins[0][1];
        entry[c] = en;
      }
    }
    // 2) đoạn: từ mỗi ô đầu (theo thứ tự ô), rồi các vòng kín còn lại
    const starts: number[] = [];
    const counts: number[] = [];
    const outs: number[] = [];
    const list: number[] = [];
    const walk = (h: number) => {
      const s = starts.length;
      starts.push(list.length);
      let cur = h;
      let n = 0;
      for (;;) {
        segOf[cur] = s;
        this.segIdx[cur] = n++;
        list.push(cur);
        const nx = this.nb(cur, this.dir[this.cell[cur]]);
        if (nx >= 0 && isCont[nx] && pred[nx] === cur && segOf[nx] < 0) cur = nx;
        else {
          outs.push(nx);
          break;
        }
      }
      counts.push(n);
    };
    for (let c = 0; c < N; c++) {
      const e = this.cell[c];
      if (e >= 0 && this.kind[e] === KIND.BELT && !isCont[c] && segOf[c] < 0) walk(c);
    }
    for (let c = 0; c < N; c++) {
      const e = this.cell[c];
      if (e >= 0 && this.kind[e] === KIND.BELT && segOf[c] < 0) walk(c);
    }
    const S = starts.length;
    this.segN = S;
    this.segStart = Int32Array.from(starts);
    this.segTiles = Int32Array.from(counts);
    this.segOut = Int32Array.from(outs);
    this.tileList = Int32Array.from(list);
    this.segLen = new Int32Array(S);
    this.rbOff = new Int32Array(S);
    this.rbCap = new Int32Array(S);
    let pool = 0;
    for (let s = 0; s < S; s++) {
      this.segLen[s] = counts[s] * SUB;
      this.rbOff[s] = pool;
      this.rbCap[s] = counts[s] * Math.ceil(SUB / GAP) + 2;
      pool += this.rbCap[s];
    }
    this.rbHead = new Int32Array(S);
    this.rbCnt = new Int32Array(S);
    this.segSum = new Int32Array(S);
    this.segPrefix = new Int32Array(S);
    this.segBlocked = new Uint8Array(S);
    this.segWalk = new Int32Array(S);
    this.segFull = new Int32Array(S);
    this.segDone = new Int32Array(S).fill(-1);
    this.segOutCnt = new Int32Array(S);
    this.sInCur = new Uint8Array(S);
    this.sInNext = new Uint8Array(S);
    this.sHeap = new MinHeap();
    this.sNext = [];
    this.gap = new Int32Array(pool);
    this.itm = new Uint8Array(pool);
    this.mv = new Uint8Array(pool);
    // 3) đặt lại món: theo đoạn mới, sắp theo vị trí, giữ khoảng cách tối thiểu (món thừa = mất)
    const per = new Map<number, number[]>();
    for (let i = 0; i < saved.length; i += 3) {
      const c = saved[i];
      const s = segOf[c];
      if (s < 0) {
        this.lost++;
        continue;
      }
      const p = (counts[s] - 1 - this.segIdx[c]) * SUB + saved[i + 1];
      const l = per.get(s);
      if (l) l.push(p, saved[i + 2]);
      else per.set(s, [p, saved[i + 2]]);
    }
    for (const [s, l] of per) {
      const pairs: [number, number][] = [];
      for (let i = 0; i < l.length; i += 2) pairs.push([l[i], l[i + 1]]);
      pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      let last = -GAP;
      let sum = 0;
      let n = 0;
      const L = this.segLen[s];
      for (const [p0, item] of pairs) {
        const p = n === 0 ? Math.max(0, p0) : Math.max(p0, last + GAP);
        if (p > L + BELT_SPEED || n >= this.rbCap[s]) {
          this.lost++;
          continue;
        }
        const j = this.rbOff[s] + n;
        this.gap[j] = p - sum;
        this.itm[j] = item;
        sum = p;
        last = p;
        n++;
      }
      this.rbCnt[s] = n;
      this.segSum[s] = sum;
    }
    // 4) chờ ô cũ vô hiệu → đánh thức tất cả (đánh thức thừa không đổi trạng thái)
    this.waiters.clear();
    this.topoDirty = false;
    this.wakeAll();
  }

  // ───────────── đo, băm, ảnh chụp ─────────────

  /** số món đang trên băng */
  itemsOnBelts() {
    let n = 0;
    for (let s = 0; s < this.segN; s++) n += this.rbCnt[s];
    return n;
  }

  /** món đang nằm trong máy / bộ chia / kho */
  itemsInside() {
    let n = 0;
    for (let e = 0; e < this.maxId; e++) {
      const k = this.kind[e];
      if (k === KIND.MACHINE) n += this.bufA[e] + this.bufB[e] + this.outN[e];
      else if (k === KIND.SPLIT) n += this.held[e] ? 1 : 0;
      else if (k === KIND.CHEST) n += this.chest.get(e)?.length ?? 0;
    }
    return n;
  }

  /** trạng thái hiển thị + tiến độ (0..1) */
  entState(e: number): [number, number] {
    const k = this.kind[e];
    if (k === KIND.MACHINE) {
      const r = RECIPES[this.p0[e]];
      if (this.finish[e] >= 0) return [ST.WORK, r ? 1 - (this.finish[e] - this.tick) / r.ticks : 0];
      if (r && this.outN[e] + r.outN > OUT_CAP) return [ST.BLOCKED, 1];
      return [ST.IDLE, 0];
    }
    if (k === KIND.SOURCE) {
      if (this.outN[e] > 0) return [ST.BLOCKED, 1];
      const per = sourceGap(this.p1[e], Math.max(0, this.crafts[e] - 1));
      return [ST.WORK, this.finish[e] >= 0 ? Math.max(0, 1 - (this.finish[e] - this.tick) / per) : 0];
    }
    if (k === KIND.SPLIT) return [this.held[e] ? ST.BLOCKED : ST.IDLE, 0];
    if (k === KIND.CHEST) {
      const q = this.chest.get(e);
      return [q && q.length ? ST.WORK : ST.IDLE, q ? q.length / Math.max(1, this.p0[e]) : 0];
    }
    return [ST.IDLE, 0];
  }

  chestCount(e: number) {
    return this.chest.get(e)?.length ?? 0;
  }

  /** băm FNV-1a 32 bit của toàn bộ trạng thái có ý nghĩa (không gồm cờ lập lịch / số liệu hiển thị) */
  hash(): number {
    let h = 0x811c9dc5;
    const mix = (v: number) => {
      v |= 0;
      for (let k = 0; k < 4; k++) {
        h ^= (v >>> (k * 8)) & 0xff;
        h = Math.imul(h, 0x01000193);
      }
    };
    mix(this.tick);
    mix(this.lost);
    for (let e = 0; e < this.maxId; e++) {
      const k = this.kind[e];
      mix(k);
      if (!k) continue;
      mix(this.dir[e]);
      mix(this.ex[e]);
      mix(this.ey[e]);
      mix(this.p0[e]);
      mix(this.p1[e]);
      mix(this.bufA[e]);
      mix(this.bufB[e]);
      mix(this.outN[e]);
      mix(this.finish[e]);
      mix(this.rr[e]);
      mix(this.held[e]);
      mix(this.crafts[e]);
      for (let i = 0; i < ITEM_COUNT; i++) mix(this.got[e * ITEM_COUNT + i]);
      const q = this.chest.get(e);
      if (q) {
        mix(q.length);
        for (const x of q) mix(x);
      }
    }
    for (let c = 0; c < this.headRr.length; c++)
      if (this.headRr[c]) {
        mix(c);
        mix(this.headRr[c]);
      }
    for (let s = 0; s < this.segN; s++) {
      const n = this.rbCnt[s];
      mix(n);
      for (let i = 0; i < n; i++) {
        const j = this.rbOff[s] + ((this.rbHead[s] + i) % this.rbCap[s]);
        mix(this.gap[j]);
        mix(this.itm[j]);
      }
    }
    return h >>> 0;
  }

  snapshot(): Snapshot {
    const ents: number[] = [];
    for (let e = 0; e < this.maxId; e++) {
      if (!this.kind[e]) continue;
      ents.push(e, this.kind[e], this.dir[e], this.ex[e], this.ey[e], this.p0[e], this.p1[e], this.locked[e], this.bufA[e], this.bufB[e], this.outN[e], this.finish[e], this.rr[e], this.held[e], this.crafts[e]);
    }
    const got: [number, number[]][] = [];
    for (let e = 0; e < this.maxId; e++) if (this.kind[e] === KIND.SINK) got.push([e, Array.from(this.got.subarray(e * ITEM_COUNT, e * ITEM_COUNT + ITEM_COUNT))]);
    if (this.topoDirty) this.rebuild();
    return {
      v: 1,
      W: this.W,
      H: this.H,
      tick: this.tick,
      land: Array.from(this.land),
      maxId: this.maxId,
      free: [...this.free],
      ents,
      chests: [...this.chest.entries()].map(([e, q]) => [e, [...q]] as [number, number[]]),
      got,
      items: this.collectItems(),
      lost: this.lost,
      limits: { ...this.limits },
      rr: [...this.headRr].map((v, c) => [c, v] as [number, number]).filter(([, v]) => v > 0),
    };
  }

  static fromSnapshot(s: Snapshot, opts: SimOptions = {}): FactorySim {
    const sim = new FactorySim(s.W, s.H, opts);
    sim.land.set(s.land);
    sim.tick = s.tick;
    sim.limits = { ...s.limits };
    for (let i = 0; i < s.ents.length; i += ENT_FIELDS) {
      const [e, kind, dir, x, y, p0, p1, locked, bufA, bufB, outN, finish, rr, held, crafts] = s.ents.slice(i, i + ENT_FIELDS);
      sim.maxId = Math.max(sim.maxId, e + 1);
      sim.create(y * s.W + x, kind, dir, p0, p1, !!locked, e);
      sim.bufA[e] = bufA;
      sim.bufB[e] = bufB;
      sim.outN[e] = outN;
      sim.finish[e] = finish;
      sim.rr[e] = rr;
      sim.held[e] = held;
      sim.crafts[e] = crafts;
    }
    sim.maxId = s.maxId;
    sim.free = [...s.free];
    sim.timers = new TimerHeap();
    for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] && sim.finish[e] >= 0) sim.timers.push(sim.finish[e] * TKEY + e);
    for (const [e, q] of s.chests) sim.chest.set(e, [...q]);
    for (const [e, g] of s.got) sim.got.set(g, e * ITEM_COUNT);
    sim.eHeap = new MinHeap();
    sim.eInCur.fill(0);
    for (const [c, v] of s.rr ?? []) sim.headRr[c] = v;
    sim.rebuild(s.items);
    sim.lost = s.lost;
    return sim;
  }

  /** tạo bản sao bằng ảnh chụp */
  clone(opts: SimOptions = {}) {
    return FactorySim.fromSnapshot(this.snapshot(), opts);
  }

  // ───────────── xuất cho hiển thị ─────────────

  /**
   * Ghi vị trí mọi món trên băng: [x, y, xTrước, yTrước, loại] theo ô (tâm ô (i, j) = (i + 0,5; j + 0,5)).
   * xTrước = vị trí ở tick trước (nội suy hình ảnh). Trả số món đã ghi (dừng khi đầy bộ đệm).
   */
  writeItems(out: Float32Array): number {
    const max = Math.floor(out.length / 5);
    let k = 0;
    const W = this.W;
    for (let s = 0; s < this.segN && k < max; s++) {
      const n = this.rbCnt[s];
      if (!n) continue;
      const tiles = this.segTiles[s];
      const st = this.segStart[s];
      const moving = this.segDone[s] === this.tick;
      const walk = this.segWalk[s];
      const full = this.segFull[s];
      let p = 0;
      for (let i = 0; i < n && k < max; i++) {
        const j = this.rbOff[s] + ((this.rbHead[s] + i) % this.rbCap[s]);
        p += this.gap[j];
        const m = !moving || i < walk ? 0 : i >= full ? BELT_SPEED : this.mv[j];
        const o = k * 5;
        this.posAt(st, tiles, p, W, out, o);
        if (m) this.posAt(st, tiles, p + m, W, out, o + 2);
        else {
          out[o + 2] = out[o];
          out[o + 3] = out[o + 1];
        }
        out[o + 4] = this.itm[j];
        k++;
      }
    }
    return k;
  }

  /** vị trí (ô) của điểm cách mép ra p trên đoạn — ô thẳng: đường thẳng; ô cua: cung phần tư quanh góc trong */
  private posAt(st: number, tiles: number, p: number, W: number, out: Float32Array, o: number) {
    let fromTail = Math.floor(p / SUB);
    if (fromTail > tiles - 1) fromTail = tiles - 1;
    const c = this.tileList[st + tiles - 1 - fromTail];
    let t = 1 - (p - fromTail * SUB) / SUB; // 0 = mép vào, 1 = mép ra
    const cx = (c % W) + 0.5;
    const cy = ((c / W) | 0) + 0.5;
    const d = this.dir[this.cell[c]];
    const en = this.entry[c];
    if (en === d || t < 0) {
      // thẳng: từ trung điểm mép vào tới mép ra; t < 0 (món vừa chồm sang từ ô trước) → ngoại suy lùi theo hướng vào
      out[o] = cx - DX[en] * 0.5 + DX[en] * t;
      out[o + 1] = cy - DY[en] * 0.5 + DY[en] * t;
      return;
    }
    if (t > 1) t = 1;
    // cua: tâm cung = góc trong Q = tâm − e/2 + d/2, bán kính 0,5
    const qx = cx - DX[en] * 0.5 + DX[d] * 0.5;
    const qy = cy - DY[en] * 0.5 + DY[d] * 0.5;
    const th = (t * Math.PI) / 2;
    const co = Math.cos(th);
    const si = Math.sin(th);
    out[o] = qx - DX[d] * 0.5 * co + DX[en] * 0.5 * si;
    out[o + 1] = qy - DY[d] * 0.5 * co + DY[en] * 0.5 * si;
  }
}
