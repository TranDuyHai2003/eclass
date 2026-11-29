/**
 * Vỏ chạy lõi mô phỏng (dùng chung cho Web Worker và dự phòng trên luồng chính — docs/ai-reviews/factory-map/PLAN.md §2.3).
 *  • Bơm tick cố định 20 / s × tốc độ theo đồng hồ thật (bộ tích luỹ, chặn bùng khi tab ngủ).
 *  • Mỗi lần có tick mới: gửi KHUNG (vị trí món hiện tại + tick trước để nội suy, trạng thái máy) qua ArrayBuffer chuyển nhượng
 *    (bộ đệm xoay vòng: luồng chính trả lại bộ đệm cũ). Cấu trúc đổi → gửi BỐ CỤC. Số liệu (bến, đoạn, máy) ≤ 4 lần / s.
 *  • Đo theo cửa sổ (Measurer) ngay trên mô phỏng đang chạy, tạm tăng tốc; kiểm tra phát lại (băm) tại chỗ.
 * Không phụ thuộc DOM / three: chỉ cần hàm gửi tin.
 */
import { ITEM_COUNT, KIND, RECIPES, TPS } from "./defs";
import { LEVEL_BY_ID, Measurer, makeSim, type Measurement } from "./levels";
import { FactorySim, type CmdResult, type Command } from "./sim";
import { makeStressSim, type StressOpts } from "./stress";

export type ToHost =
  | { t: "init"; level?: string; stress?: StressOpts }
  | { t: "cmd"; id: number; cmd: Command }
  | { t: "speed"; v: number }
  | { t: "measure"; warm: number; win: number; fast?: number }
  | { t: "cancelMeasure" }
  | { t: "buf"; b: ArrayBuffer }
  | { t: "check" };

/** thực thể trong bố cục: id, kind, dir, x, y, p0, p1, locked, entry (băng), đoạn (băng) */
export const LAYOUT_STRIDE = 10;
/** thực thể không phải băng trong khung: id, trạng thái, tiến độ, phụ (số món giữ) */
export const ENT_STRIDE = 4;
/** món trong khung: x, y, xTrước, yTrước, loại */
export const ITEM_STRIDE = 5;

export interface LayoutMsg {
  t: "layout";
  rev: number;
  W: number;
  H: number;
  land: Uint8Array;
  ents: Int32Array;
  segN: number;
  /** ô giữa của mỗi đoạn (nhãn thông lượng) */
  segMid: Int32Array;
  segTiles: Int32Array;
}
export interface FrameMsg {
  t: "frame";
  tick: number;
  speed: number;
  n: number;
  items: Float32Array;
  ents: Float32Array;
  nEnts: number;
  /** thời gian một tick (ms, trung bình trượt) và tick / lần bơm */
  tickMs: number;
  work: number;
  /** tiến độ đo (−1 = không đo) */
  measure: number;
}
export interface StatsMsg {
  t: "stats";
  tick: number;
  /** mỗi bến: id, nhãn, tổng, món / phút (60 s gần nhất), loại nhiều nhất */
  sinks: number[];
  /** mỗi đoạn: món / phút (60 s gần nhất), trạng thái (0 rỗng, 1 chạy, 2 dồn), số món */
  segs: Float32Array;
  /** mỗi máy: id, tỉ lệ bận (60 s gần nhất) */
  util: number[];
  items: number;
  lost: number;
}
export type FromHost =
  | LayoutMsg
  | FrameMsg
  | StatsMsg
  | { t: "result"; id: number; res: CmdResult }
  | { t: "measured"; m: Measurement }
  | { t: "check"; ok: boolean; tick: number; hash: number; replay: number; log: number };

/** cửa sổ số liệu sống: 60 s mô phỏng (tốc độ thấp 3–12 món/phút cần cửa sổ dài mới không nhảy số) */
const HIST = 61;

export class SimHost {
  sim: FactorySim;
  level: string | null = null;
  private stress: StressOpts | null = null;
  speed = 1;
  private keep = 1;
  private acc = 0;
  private last = 0;
  private rev = -1;
  private bufs: ArrayBuffer[] = [];
  private measurer: Measurer | null = null;
  private tickMsEma = 0;
  private lastStats = -1e9;
  private pendingIds: number[] = [];
  /** mẫu theo giây: bộ đếm đầu ra từng đoạn / tổng nhận của bến / mẻ của máy (vòng HIST giây) */
  private segHist = new Int32Array(0);
  private sinkHist = new Map<number, number[]>();
  private craftHist = new Map<number, number[]>();
  private histN = 0;

  constructor(private post: (m: FromHost, transfer?: Transferable[]) => void) {
    this.sim = makeSim(LEVEL_BY_ID.first);
  }

  handle(m: ToHost, now: number) {
    switch (m.t) {
      case "init":
        this.level = m.level ?? null;
        this.stress = m.stress ?? null;
        this.sim = m.stress ? makeStressSim(m.stress) : makeSim(LEVEL_BY_ID[m.level ?? "first"] ?? LEVEL_BY_ID.first);
        this.rev = -1;
        this.measurer = null;
        this.speed = this.keep = 1;
        this.acc = 0;
        this.last = now;
        this.histN = 0;
        this.sinkHist.clear();
        this.craftHist.clear();
        this.pendingIds = [];
        // dựng cấu trúc + gửi khung đầu ngay (không chờ tick)
        this.sim.step();
        this.sendLayout();
        this.sendFrame();
        this.sendStats(now, true);
        return;
      case "cmd":
        this.sim.enqueue(m.cmd);
        this.pendingIds.push(m.id);
        // đang tạm dừng: áp dụng ngay bằng một tick (xây khi dừng vẫn thấy kết quả)
        if (this.speed === 0) this.tickN(1, now);
        return;
      case "speed":
        if (this.measurer) this.keep = m.v;
        else this.speed = this.keep = m.v;
        return;
      case "measure":
        this.measurer = new Measurer(this.sim, m.warm, m.win);
        this.keep = this.speed || 1;
        this.speed = m.fast ?? 10;
        return;
      case "cancelMeasure":
        this.measurer = null;
        this.speed = this.keep;
        return;
      case "buf":
        if (this.bufs.length < 4) this.bufs.push(m.b);
        return;
      case "check":
        this.post(this.replayCheck());
        return;
    }
  }

  /** chạy các tick tới hạn theo đồng hồ; trả số tick đã chạy */
  pump(now: number): number {
    if (!this.last) this.last = now;
    let dt = now - this.last;
    this.last = now;
    if (dt > 250) dt = 250;
    this.acc += (dt * this.speed * TPS) / 1000;
    let n = Math.floor(this.acc);
    this.acc -= n;
    // tối đa 1 / 8 giây mô phỏng mỗi lần bơm (máy yếu: chậm lại thay vì đứng hình)
    if (n > 40) {
      n = 40;
      this.acc = 0;
    }
    if (n > 0) this.tickN(n, now);
    return n;
  }

  private tickN(n: number, now: number) {
    const t0 = performance.now();
    let work = 0;
    for (let i = 0; i < n; i++) {
      this.sim.step();
      work += this.sim.workE + this.sim.workS;
      const res = this.sim.lastResults;
      if (res.length) for (const r of res) this.post({ t: "result", id: this.pendingIds.shift() ?? -1, res: r });
      if (this.sim.tick % TPS === 0) this.sample();
      if (this.measurer) {
        const m = this.measurer.update(this.sim);
        if (m) {
          this.measurer = null;
          this.speed = this.keep;
          this.post({ t: "measured", m });
        }
      }
    }
    const per = (performance.now() - t0) / n;
    this.tickMsEma = this.tickMsEma ? this.tickMsEma * 0.9 + per * 0.1 : per;
    if (this.sim.rebuilds !== this.rev) this.sendLayout();
    this.sendFrame(Math.round(work / n));
    this.sendStats(now);
  }

  private sendLayout() {
    const sim = this.sim;
    this.rev = sim.rebuilds;
    let n = 0;
    for (let e = 0; e < sim.maxId; e++) if (sim.kind[e]) n++;
    const ents = new Int32Array(n * LAYOUT_STRIDE);
    let k = 0;
    for (let e = 0; e < sim.maxId; e++) {
      if (!sim.kind[e]) continue;
      const c = sim.ey[e] * sim.W + sim.ex[e];
      ents.set([e, sim.kind[e], sim.dir[e], sim.ex[e], sim.ey[e], sim.p0[e], sim.p1[e], sim.locked[e], sim.entry[c], sim.kind[e] === KIND.BELT ? sim.segOf[c] : -1], k);
      k += LAYOUT_STRIDE;
    }
    const segMid = new Int32Array(sim.segN);
    for (let s = 0; s < sim.segN; s++) segMid[s] = sim.tileList[sim.segStart[s] + (sim.segTiles[s] >> 1)];
    this.segHist = new Int32Array(sim.segN * HIST);
    this.histN = 0;
    this.post({ t: "layout", rev: this.rev, W: sim.W, H: sim.H, land: sim.land.slice(), ents, segN: sim.segN, segMid, segTiles: sim.segTiles.slice() });
  }

  private sendFrame(work = 0) {
    const sim = this.sim;
    const need = Math.max(256, sim.itemsOnBelts()) * ITEM_STRIDE;
    let buf = this.bufs.pop();
    while (buf && buf.byteLength < need * 4) buf = this.bufs.pop();
    const items = new Float32Array(buf ?? new ArrayBuffer(Math.ceil(need * 1.5) * 4));
    const n = sim.writeItems(items);
    let ne = 0;
    for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] && sim.kind[e] !== KIND.BELT) ne++;
    const ents = new Float32Array(Math.max(1, ne) * ENT_STRIDE);
    let k = 0;
    for (let e = 0; e < sim.maxId; e++) {
      const kd = sim.kind[e];
      if (!kd || kd === KIND.BELT) continue;
      const [st, p] = sim.entState(e);
      const extra = kd === KIND.MACHINE ? sim.bufA[e] * 10 + sim.outN[e] : kd === KIND.CHEST ? sim.chestCount(e) : kd === KIND.SPLIT ? sim.held[e] : kd === KIND.SINK ? sim.crafts[e] : sim.outN[e];
      ents[k++] = e;
      ents[k++] = st;
      ents[k++] = p;
      ents[k++] = extra;
    }
    const msg: FrameMsg = {
      t: "frame",
      tick: sim.tick,
      speed: this.speed,
      n,
      items,
      ents,
      nEnts: ne,
      tickMs: this.tickMsEma,
      work,
      measure: this.measurer ? this.measurer.progress(sim) : -1,
    };
    this.post(msg, [items.buffer, ents.buffer]);
  }

  /** mẫu mỗi giây mô phỏng (vòng HIST) */
  private sample() {
    const sim = this.sim;
    const slot = this.histN % HIST;
    for (let s = 0; s < sim.segN; s++) this.segHist[s * HIST + slot] = sim.segOutCnt[s];
    for (let e = 0; e < sim.maxId; e++) {
      const k = sim.kind[e];
      if (k === KIND.SINK) {
        const h = this.sinkHist.get(e) ?? new Array(HIST).fill(0);
        h[slot] = sim.crafts[e];
        this.sinkHist.set(e, h);
      } else if (k === KIND.MACHINE) {
        const h = this.craftHist.get(e) ?? new Array(HIST).fill(0);
        const [st, p] = sim.entState(e);
        h[slot] = sim.crafts[e] + (st === 1 ? p : 0);
        this.craftHist.set(e, h);
      }
    }
    this.histN++;
  }
  /** chênh lệch trong cửa sổ đã có (tối đa 60 s) → (Δ, số giây) */
  private delta(h: ArrayLike<number>, off = 0): [number, number] {
    const n = Math.min(this.histN, HIST);
    if (n < 2) return [0, 0];
    const cur = (this.histN - 1) % HIST;
    const old = (this.histN - n) % HIST;
    return [h[off + cur] - h[off + old], n - 1];
  }

  private sendStats(now: number, force = false) {
    if (!force && now - this.lastStats < 250) return;
    this.lastStats = now;
    const sim = this.sim;
    const sinks: number[] = [];
    const util: number[] = [];
    for (let e = 0; e < sim.maxId; e++) {
      const k = sim.kind[e];
      if (k === KIND.SINK) {
        const [d, secs] = this.delta(this.sinkHist.get(e) ?? []);
        let best = 0;
        let item = 0;
        for (let i = 1; i < ITEM_COUNT; i++) {
          const g = sim.got[e * ITEM_COUNT + i];
          if (g > best) {
            best = g;
            item = i;
          }
        }
        sinks.push(e, sim.p1[e], sim.crafts[e], secs ? (d / secs) * 60 : 0, item);
      } else if (k === KIND.MACHINE) {
        const [d, secs] = this.delta(this.craftHist.get(e) ?? []);
        const r = RECIPES[sim.p0[e]]?.ticks ?? 1;
        util.push(e, secs ? Math.min(1, (d * r) / (secs * TPS)) : 0);
      }
    }
    const segs = new Float32Array(sim.segN * 3);
    for (let s = 0; s < sim.segN; s++) {
      const [d, secs] = this.delta(this.segHist, s * HIST);
      segs[s * 3] = secs ? (d / secs) * 60 : 0;
      segs[s * 3 + 1] = sim.rbCnt[s] === 0 ? 0 : sim.segBlocked[s] ? 2 : 1;
      segs[s * 3 + 2] = sim.rbCnt[s];
    }
    this.post({ t: "stats", tick: sim.tick, sinks, segs, util, items: sim.itemsOnBelts(), lost: sim.lost }, [segs.buffer]);
  }

  /** phát lại nhật ký lệnh từ trạng thái đầu của màn tới tick hiện tại → so băm */
  replayCheck(): FromHost {
    const sim = this.sim;
    const r = this.stress ? makeStressSim(this.stress) : makeSim(LEVEL_BY_ID[this.level ?? "first"] ?? LEVEL_BY_ID.first);
    let i = 0;
    const log = sim.log;
    while (r.tick < sim.tick) {
      while (i < log.length && log[i].tick === r.tick + 1) r.enqueue(log[i++].cmd);
      r.step();
    }
    const a = sim.hash();
    const b = r.hash();
    return { t: "check", ok: a === b, tick: sim.tick, hash: a, replay: b, log: log.length };
  }
}
