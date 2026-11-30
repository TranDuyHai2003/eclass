/**
 * A3 · Hộp kính — PHÒNG THÍ NGHIỆM chạy trong lõi (SimExt của FactorySim, docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 2 — A3").
 *  • Gắn = `ScienceLab.attach(sim)`. Không gắn → lõi y hệt bộ luật 1 / 2 (fixture vàng không đổi).
 *  • Mỗi tick, SAU pha đoạn băng của lõi: (1) áp lệnh đổi tham số đã xếp hàng (biên tick = epoch, §8.3), (2) bước từng thiết bị theo id
 *    tăng dần — thiết bị bàn thử bước kernel của chính nó, công cụ đo đọc trạng thái lõi đã chốt; (3) ghi kênh đo (trình bày).
 *  • Băm: trộn id, chỉ số mô hình, ô gắn, mọi biến nguyên + bộ nhớ phụ → noSleep / ngủ / ảnh chụp giữa chừng cho cùng băm.
 *  • Kênh đo (`rec`) là dữ liệu TRÌNH BÀY — không băm, không vào ảnh chụp.
 */
import type { FactorySim, SimExt } from "../sim";
import { MODELS, MODEL_BY_ID } from "./catalog";
import { checkDef, clampParam, initVals, varIx, type Ctx, type ModelDef } from "./model";
import { fnvMix } from "./units";

export interface Device {
  id: number;
  def: ModelDef;
  /** ô gắn trong lõi (−1 = bàn thử thuần) */
  at: number;
  v: number[];
  mem: number[];
}

export type LabCmd =
  /** người chơi đổi tham số (chỉ who = player) — áp ở đầu bước kế */
  | { k: "set"; dev: number; key: string; v: number }
  /** bài / giáo viên đặt điều kiện (who ≠ const) */
  | { k: "fixture"; dev: number; key: string; v: number };

export interface LabSnap {
  v: 1;
  next: number;
  devs: [number, string, number, number[], number[]][];
  pending: LabCmd[];
}

/** kênh đo ghi lại: tick + mỗi kênh một dãy số nguyên; đầy thì gộp đôi (giữ min/max theo cặp để không mất đỉnh) */
export class Recorder {
  t: number[] = [];
  ch: number[][];
  every = 1;
  private skip = 0;
  constructor(
    readonly keys: string[],
    readonly max = 2400,
  ) {
    this.ch = keys.map(() => []);
  }
  push(tick: number, vals: number[]) {
    if (++this.skip < this.every) return;
    this.skip = 0;
    this.t.push(tick);
    vals.forEach((x, i) => this.ch[i].push(x));
    if (this.t.length >= this.max) {
      // gộp đôi: giữ điểm sau (tick sau) — đồ thị tự lấy min/max theo cột điểm ảnh
      this.t = this.t.filter((_, i) => i % 2 === 1);
      this.ch = this.ch.map((c) => c.filter((_, i) => i % 2 === 1));
      this.every *= 2;
    }
  }
  clear() {
    this.t = [];
    this.ch = this.keys.map(() => []);
    this.every = 1;
    this.skip = 0;
  }
}

export class ScienceLab implements SimExt {
  devs: Device[] = [];
  next = 1;
  pending: LabCmd[] = [];
  /** nhật ký lệnh đã áp (phát lại / chứng cứ) */
  log: { tick: number; cmd: LabCmd }[] = [];
  rec = new Map<number, Recorder>();
  /** bật ghi kênh (bàn thử bật; phòng máy chủ không cần) */
  record = true;

  static attach(sim: FactorySim, snap?: LabSnap): ScienceLab {
    const lab = new ScienceLab();
    if (snap) lab.load(snap);
    sim.ext = lab;
    return lab;
  }

  /** thêm thiết bị NGAY (dựng bài / bàn thử — trước khi chạy) */
  add(modelId: string, at = -1, over: Record<string, number> = {}, sim: FactorySim | null = null): Device {
    const def = MODEL_BY_ID.get(modelId);
    if (!def) throw new Error(`không có mô hình ${modelId}`);
    const errs = checkDef(def);
    if (errs.length) throw new Error(`${modelId}: ${errs.join("; ")}`);
    const d: Device = { id: this.next++, def, at, v: initVals(def, over), mem: new Array(def.kernel?.mem ?? 0).fill(0) };
    def.kernel?.init?.(d.v, { sim, tick: sim?.tick ?? 0, at }, d.mem);
    this.devs.push(d);
    if (this.record && def.channels.length) this.rec.set(d.id, new Recorder(def.channels));
    return d;
  }
  remove(id: number) {
    this.devs = this.devs.filter((d) => d.id !== id);
    this.rec.delete(id);
  }
  get(id: number) {
    return this.devs.find((d) => d.id === id);
  }

  enqueue(cmd: LabCmd) {
    this.pending.push(cmd);
  }

  /** kiểm lệnh: thiết bị có, biến là tham số, quyền đúng; trả lỗi hoặc null */
  validate(cmd: LabCmd): string | null {
    const d = this.get(cmd.dev);
    if (!d) return "dev";
    const i = d.def.vars.findIndex((x) => x.key === cmd.key);
    if (i < 0) return "key";
    const x = d.def.vars[i];
    if (x.role !== "param") return "role";
    if (x.who === "const") return "const";
    if (cmd.k === "set" && x.who !== "player") return "who";
    if (!Number.isSafeInteger(cmd.v)) return "int";
    return null;
  }

  afterTick(sim: FactorySim) {
    const tick = sim.tick;
    if (this.pending.length) {
      const cmds = this.pending;
      this.pending = [];
      for (const cmd of cmds) {
        if (this.validate(cmd)) continue;
        const d = this.get(cmd.dev)!;
        const i = varIx(d.def, cmd.key);
        d.v[i] = clampParam(d.def.vars[i], cmd.v);
        d.def.kernel?.init?.(d.v, { sim, tick, at: d.at }, d.mem);
        this.log.push({ tick, cmd });
      }
    }
    for (const d of this.devs) {
      const k = d.def.kernel;
      if (!k) continue;
      const ctx: Ctx = { sim, tick, at: d.at };
      k.step(d.v, ctx, d.mem);
      if (this.record) {
        const r = this.rec.get(d.id);
        if (r) r.push(tick, r.keys.map((key) => d.v[varIx(d.def, key)]));
      }
    }
  }

  hash(): number {
    let h = 0x811c9dc5;
    h = fnvMix(h, 0x53434931); // "SCI1"
    h = fnvMix(h, this.next);
    for (const d of this.devs) {
      h = fnvMix(h, d.id);
      h = fnvMix(h, MODELS.indexOf(d.def));
      h = fnvMix(h, d.at);
      d.v.forEach((x, i) => {
        if (d.def.vars[i].role !== "sync") h = fnvMix(h, x);
      });
      for (const x of d.mem) h = fnvMix(h, x);
    }
    h = fnvMix(h, this.pending.length);
    return h >>> 0;
  }

  snap(): LabSnap {
    return { v: 1, next: this.next, devs: this.devs.map((d) => [d.id, d.def.id, d.at, [...d.v], [...d.mem]]), pending: this.pending.map((c) => ({ ...c })) };
  }

  load(s: LabSnap) {
    this.next = s.next;
    this.devs = s.devs.map(([id, mid, at, v, mem]) => {
      const def = MODEL_BY_ID.get(mid);
      if (!def) throw new Error(`ảnh chụp: không có mô hình ${mid}`);
      const d = { id, def, at, v: [...v], mem: [...mem] };
      def.kernel?.resync?.(d.v, d.mem);
      return d;
    });
    this.pending = s.pending.map((c) => ({ ...c }));
    this.rec.clear();
    if (this.record) for (const d of this.devs) if (d.def.channels.length) this.rec.set(d.id, new Recorder(d.def.channels));
  }
}

/** đọc giá trị nguyên của biến */
export function val(d: Device, key: string): number {
  return d.v[varIx(d.def, key)];
}
