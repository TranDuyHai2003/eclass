/**
 * Vỏ chạy lõi mô phỏng (dùng chung cho Web Worker và dự phòng trên luồng chính — docs/ai-reviews/factory-map/PLAN.md §2.3).
 *  • Bơm tick cố định 20 / s × tốc độ theo đồng hồ thật (bộ tích luỹ, chặn bùng khi tab ngủ).
 *  • Mỗi lần có tick mới: gửi KHUNG (vị trí món hiện tại + tick trước để nội suy, trạng thái máy) qua ArrayBuffer chuyển nhượng
 *    (bộ đệm xoay vòng: luồng chính trả lại bộ đệm cũ). Cấu trúc đổi → gửi BỐ CỤC. Số liệu (bến, đoạn, máy) ≤ 4 lần / s.
 *  • Đo theo cửa sổ (Measurer) ngay trên mô phỏng đang chạy, tạm tăng tốc; kiểm tra phát lại (băm) tại chỗ.
 * Không phụ thuộc DOM / three: chỉ cần hàm gửi tin.
 */
import { INS_ST, ITEM_COUNT, KIND, LAT_MAX, N_REASON, POWER_Q, REASON, RECIPES, TPS, isFluidItem, isPairKind } from "./defs";
import { LEVEL_BY_ID, Measurer, makeSim, type LevelSpec, type Measurement } from "./levels";
import { ALL_BY_ID, LEVEL2_BY_ID, buildSim, isLevel2, modOf, runContract, type Mode, type RunResult } from "./levels2";
import { rs3Stats } from "./rs3";
import { rs4Frame, rs4Stats } from "./rs4";
import { rs5Frame, rs5Stats } from "./rs5";
import { layoutCommands } from "./grading";
import { FactorySim, type CmdResult, type Command } from "./sim";
import { makeStressSim, type StressOpts } from "./stress";
import { simDigest, simFromState } from "./canon";
// sandbox thế giới mở (Giai đoạn 2 — A2): vỏ chạy cạnh lõi, chỉ móc ở init / cmd / sau tick / số liệu
import { SandboxRuntime, WORLD_ID, worldSaveBytes, worldSaveFromBytes, type WorldInit, type WorldOp, type WorldResMsg, type WorldSavedMsg, type WorldStatsMsg } from "./world/runtime";

export type ToHost =
  /** màn 4–12: `mode` = hợp đồng / biến thể / biến thể sâu; `keep` = giữ bố cục người chơi đang có (bỏ lệnh không hợp lệ ở bản đồ mới) */
  | { t: "init"; level?: string; stress?: StressOpts; mode?: Mode; keep?: boolean; layout?: Command[]; world?: WorldInit; worldSave?: Uint8Array }
  /** sandbox: thao tác thế giới (khảo sát, mở rộng, hợp đồng) / xin bản lưu */
  | { t: "world"; id: number; op: WorldOp }
  | { t: "worldSave"; id: number }
  /** chấm hợp đồng LẠNH bố cục hiện tại (màn 4–12) */
  | { t: "grade"; id: number; mode: Mode }
  /** chạy bàn thử của câu dự đoán */
  | { t: "bench"; id: number }
  /** kiểm chứng biến thể sâu (bố cục hiện tại + câu trả lời) */
  | { t: "deep"; id: number; answers?: Record<string, string> }
  | { t: "cmd"; id: number; cmd: Command }
  | { t: "speed"; v: number }
  | { t: "measure"; warm: number; win: number; fast?: number }
  | { t: "cancelMeasure" }
  | { t: "buf"; b: ArrayBuffer }
  | { t: "check" }
  /** khung nhìn (AOI, đơn vị ô, có lề): chỉ xuất món trong khung — null = cả bản đồ */
  | { t: "view"; v: ViewRect | null }
  /** xin bố cục ĐẦY ĐỦ (luồng chính lệch revision) */
  | { t: "layoutFull" }
  /** kiểm từng lệnh (tuần tự, trên bản sao bố cục — không đổi trạng thái): hợp lệ theo ô của bóng ma dán bản thiết kế */
  | { t: "probe"; id: number; cmds: Command[] }
  /**
   * CO-OP — bản sao tất định: nạp ảnh chụp của máy chủ phòng (gói MNS của canon.ts) rồi chỉ chạy theo nhật ký lệnh máy chủ phát
   * (không tự nhận lệnh xây).
   */
  | { t: "replica"; state: Uint8Array; level: string | null; mode?: Mode }
  /** CO-OP: tick máy chủ đã chốt `T` (mốc chạy tới, không vượt), lệnh theo tick, digest theo tick */
  | { t: "rstep"; T: number; cmds?: [number, Command[]][]; dig?: [number, string][] };

/** khung nhìn theo ô: [x0, x1) × [y0, y1) */
export interface ViewRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** thực thể trong bố cục: id, kind, dir, x, y, p0, p1, locked, entry (băng), đoạn (băng) */
export const LAYOUT_STRIDE = 10;
/** thực thể không phải băng trong khung: id, trạng thái, tiến độ, phụ (số món giữ) */
export const ENT_STRIDE = 4;
/** món trong khung: x, y, xTrước, yTrước, loại */
export const ITEM_STRIDE = 5;
/** phần mở rộng bố cục (bộ luật 2), cùng thứ tự `ents`: p2, phụ (tay: hợp lệ 0/1; miệng cặp: ô đầu kia; khác −1), thành phần điện, tỷ lệ cấp s */
export const EXT_STRIDE = 4;
/** tay gắp trong số liệu: id, trạng thái (0 sẵn sàng, 1 đang quay, 2 giữ hàng chờ đích, 3 chờ món), món đang giữ, số lần thả */
export const INS_STAT_STRIDE = 4;
/** thành phần điện trong số liệu: S (W), D (W), s / Q, số cột, số máy, số nguồn */
export const POW_STRIDE = 6;
/** máy trong số liệu: id, lý do hiện tại (REASON), tỷ lệ 60 s gần nhất: chờ nguyên liệu, đầu ra đầy, mất điện, đang chạy, % công chuẩn */
export const MACH_STAT_STRIDE = 7;
/** bến (bộ luật 2): id, tick nhận đầu, vé trống, số mẫu độ trễ, P50, P95 (tick; −1 = chưa có) */
export const SINK_STAT_STRIDE = 6;

export interface LayoutMsg {
  t: "layout";
  rev: number;
  W: number;
  H: number;
  land: Uint8Array;
  ents: Int32Array;
  segN: number;
  /** ô giữa của mỗi đoạn (nhãn thông lượng; −1 = id đoạn trống) */
  segMid: Int32Array;
  segTiles: Int32Array;
  // ── bộ luật 2 (tuỳ chọn — cảnh cũ bỏ qua được) ──
  ruleset?: number;
  /** EXT_STRIDE mỗi thực thể, cùng thứ tự `ents` */
  ext?: Int32Array;
  height?: Uint8Array;
  tflags?: Uint8Array;
  ramp?: Uint8Array;
}
/**
 * Bố cục THEO VÙNG: chỉ thực thể đổi (thêm / sửa: hàng `ents` + `ext` như LayoutMsg; gỡ: `del`), đoạn đổi (`seg`: bộ ba id, ô giữa,
 * số ô), các chunk 16×16 bị chạm. `base` = revision bố cục mà delta áp lên (lệch → luồng chính xin "layoutFull").
 */
export interface LayoutDeltaMsg {
  t: "layoutDelta";
  rev: number;
  base: number;
  segN: number;
  ents: Int32Array;
  ext?: Int32Array;
  del: Int32Array;
  seg: Int32Array;
  chunks: Int32Array;
}
/** số đo thời gian đường xuất của vỏ chạy (ms, trung bình trượt) — tách khỏi thời gian tick */
export interface HostTimings {
  step: number;
  layout: number;
  frame: number;
  stats: number;
  /** số món trên băng (toàn bản đồ) và số món đã xuất (trong khung nhìn) */
  itemsAll: number;
  itemsOut: number;
  /** byte bố cục gửi lần gần nhất (đầy đủ / theo vùng) */
  layoutBytes: number;
  layoutFull: boolean;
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
  /** thời gian từng khâu (tick / bố cục / khung / số liệu) */
  perf?: HostTimings;
  /** co-op: tick máy chủ đã chốt (bản sao chạy theo, không vượt) */
  wm?: number;
  /** bộ luật 4: sà lan + đèn tín hiệu (rs4.ts rs4Frame) — chỉ khi cờ rs4 */
  barges?: Float32Array;
  /** bộ luật 5: cửa phóng + khoang đang bay + vùng bão (rs5.ts rs5Frame) — chỉ khi cờ rs5 */
  launch?: Float32Array;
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
  // ── bộ luật 2 (tuỳ chọn) ──
  ins?: Int32Array;
  power?: Float64Array;
  /** năng lượng đã cấp (J) và công suất cấp bình quân 60 s gần nhất (W) */
  energyJ?: number;
  powerW?: number;
  mach?: Float32Array;
  sinkx?: Float64Array;
  /** bộ luật 3 (B3): mực triều + [id, a, b, c] mỗi ống / bể / bơm / van / cảm biến / cổng (rs3.ts rs3Stats) */
  rs3?: { tide: number; ent: number[] };
  /** bộ luật 4 (B4): chuyến, món chở đi / đã dỡ, kẹt (rs4.ts rs4Stats) */
  rs4?: ReturnType<typeof rs4Stats>;
  /** bộ luật 5 (B5): khoang đã phóng, kiện đã chở / đáp, cửa sổ hoãn vì sàn / bão, từng cửa phóng (rs5.ts rs5Stats) */
  rs5?: ReturnType<typeof rs5Stats>;
}
export type FromHost =
  | LayoutMsg
  | LayoutDeltaMsg
  | FrameMsg
  | StatsMsg
  | { t: "result"; id: number; res: CmdResult }
  | { t: "measured"; m: Measurement }
  | { t: "graded"; id: number; mode: Mode; res: RunResult }
  | { t: "benched"; id: number; v: number; option: string }
  | { t: "deeped"; id: number; ok: boolean; lines: { vi: string; en: string }[] }
  | { t: "inited"; dropped: number }
  | { t: "check"; ok: boolean; tick: number; hash: number; replay: number; log: number }
  | { t: "probed"; id: number; res: CmdResult[] }
  /** co-op: kết quả lệnh của bản sao ở tick T (so với kết quả máy chủ) */
  | { t: "rres"; T: number; res: CmdResult[] }
  /** co-op: so digest ở tick T */
  | { t: "rdig"; T: number; ok: boolean; mine: string; want: string }
  /** co-op: bản sao lệch không thể tự sửa (lệnh tới muộn) → luồng chính xin ảnh chụp mới */
  | { t: "rdesync"; why: string; T: number }
  | WorldStatsMsg
  | WorldResMsg
  | WorldSavedMsg;

/** chunk của bố cục theo vùng (khớp chunk hình của factoryRender) */
export const LAYOUT_CHUNK = 16;
/** một hàng so sánh bố cục / thực thể: LAYOUT_STRIDE + EXT_STRIDE */
const ROW = 14;

/** cửa sổ số liệu sống: 60 s mô phỏng (tốc độ thấp 3–12 món/phút cần cửa sổ dài mới không nhảy số) */
const HIST = 61;

/** tổng tốc độ phát dài hạn của mọi nguồn (món/phút): nguồn đều = p1 / 60; nguồn xung = số pha / chu kỳ */
export function sourceCapPerMin(sim: FactorySim): number {
  let cap = 0;
  for (let e = 0; e < sim.maxId; e++) {
    if (sim.kind[e] !== KIND.SOURCE) continue;
    const sc = sim.p2[e] ? sim.scheds[sim.p2[e] - 1] : null;
    cap += sc ? (sc.phases.length * TPS * 60) / sc.period : sim.p1[e] / 60;
  }
  return cap;
}
/** tốc độ sống của bến (món/phút) từ Δ trong `secs` giây: cần ≥ 10 s mẫu, chặn trên bởi tổng nguồn (nếu có nguồn) */
export function liveRate(d: number, secs: number, cap: number): number {
  if (secs < 10) return 0;
  const r = (d / secs) * 60;
  return cap > 0 ? Math.min(r, cap) : r;
}

export class SimHost {
  sim: FactorySim;
  level: string | null = null;
  mode: Mode = "main";
  /** bố cục giữ lại khi đổi chế độ (áp ngay sau khi dựng — phát lại cũng áp) */
  private initLayout: Command[] = [];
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
  /** mẫu theo giây của bộ đếm lý do + công đã làm (máy, bộ luật 2): HIST × (N_REASON + 1) */
  private reasonHist = new Map<number, Float64Array>();
  private energyHist = new Float64Array(HIST);
  private histN = 0;
  /** bố cục đã gửi (so sánh để gửi theo vùng): ROW số / id thực thể, cờ còn sống, đoạn (ô giữa, số ô) */
  private sentRow = new Int32Array(0);
  private sentAlive = new Uint8Array(0);
  private sentMax = 0;
  private sentSeg = new Int32Array(0);
  private sentSegN = 0;
  private sentW = 0;
  private sentH = 0;
  private layoutRev = 0;
  /** khung nhìn (AOI) + hộp bao từng đoạn (x0, y0, x1, y1) */
  private view: ViewRect | null = null;
  private segBox = new Int32Array(0);
  /** thời gian từng khâu */
  private tm: HostTimings = { step: 0, layout: 0, frame: 0, stats: 0, itemsAll: 0, itemsOut: 0, layoutBytes: 0, layoutFull: true };
  // ── co-op: bản sao tất định ──
  replica = false;
  /** tick máy chủ đã chốt (không chạy vượt) */
  private wm = 0;
  private rCmds = new Map<number, Command[]>();
  private rDig = new Map<number, string>();
  private rBase: Uint8Array | null = null;
  /** sandbox thế giới mở (null = màn thường) */
  world: SandboxRuntime | null = null;

  constructor(private post: (m: FromHost, transfer?: Transferable[]) => void) {
    this.sim = makeSim(LEVEL_BY_ID.first);
  }

  handle(m: ToHost, now: number) {
    switch (m.t) {
      case "init": {
        // lệnh xây đang chờ (gửi ngay trước) phải vào bố cục giữ lại
        if (m.keep) this.sim.step();
        // giữ bố cục đang có (đổi chế độ) hoặc bố cục của bản lưu (IndexedDB / tệp nhập) — lệnh không hợp lệ ở bản đồ mới bị bỏ + đếm
        const keep = m.keep && this.level === m.level ? layoutCommands(this.sim) : (m.layout ?? []).slice(0, 20000);
        this.level = m.level ?? null;
        this.stress = m.stress ?? null;
        this.replica = false;
        this.rCmds.clear();
        this.rDig.clear();
        this.rBase = null;
        this.mode = m.mode ?? "main";
        this.world = null;
        if (m.level === WORLD_ID) {
          const sv = m.worldSave ? worldSaveFromBytes(m.worldSave) : null;
          this.world = new SandboxRuntime(sv ?? m.world ?? { seed: 1, size: 2048, preset: "peace" });
          if (m.worldSave && !sv) this.post({ t: "worldRes", id: -1, ok: false, msg: { vi: "Bản lưu thế giới hỏng — đã mở thế giới mới", en: "World save is damaged — opened a fresh world" } });
        }
        this.sim = this.world ? this.world.sim : m.stress ? makeStressSim(m.stress) : this.levelSim();
        let dropped = 0;
        this.initLayout = [];
        for (const c of keep) {
          if (this.sim.setup(c).ok) this.initLayout.push(c);
          else dropped++;
        }
        if (m.keep || m.layout) this.post({ t: "inited", dropped });
        this.rev = -1;
        this.sentMax = 0;
        this.measurer = null;
        this.speed = this.keep = 1;
        this.acc = 0;
        this.last = now;
        this.histN = 0;
        this.sinkHist.clear();
        this.craftHist.clear();
        this.reasonHist.clear();
        this.pendingIds = [];
        // dựng cấu trúc + gửi khung đầu ngay (không chờ tick)
        this.sim.step();
        this.sendLayout();
        this.sendFrame();
        this.sendStats(now, true);
        return;
      }
      case "grade": {
        const spec = LEVEL2_BY_ID[this.level ?? ""];
        if (!spec) return;
        // áp lệnh xây còn chờ trước khi đóng băng bố cục
        this.tickN(1, now);
        this.post({ t: "graded", id: m.id, mode: m.mode, res: runContract(spec, layoutCommands(this.sim), m.mode) });
        return;
      }
      case "bench": {
        const spec = LEVEL2_BY_ID[this.level ?? ""];
        if (!spec) return;
        const v = spec.bench.run();
        this.post({ t: "benched", id: m.id, v, option: spec.bench.option(v) });
        return;
      }
      case "deep": {
        const spec = LEVEL2_BY_ID[this.level ?? ""];
        if (!spec) return;
        this.tickN(1, now);
        const r = spec.deep.evaluate({ layout: layoutCommands(this.sim), answers: m.answers });
        this.post({ t: "deeped", id: m.id, ok: r.ok, lines: r.lines });
        return;
      }
      case "replica": {
        // co-op: bản sao chạy theo máy chủ — nạp ảnh chụp, bỏ đo / tốc độ; lệnh xây chỉ tới qua "rstep"
        this.sim = simFromState(m.state).sim;
        this.replica = true;
        this.rBase = m.state;
        this.level = m.level;
        this.stress = null;
        this.mode = m.mode ?? "main";
        this.initLayout = [];
        this.wm = this.sim.tick;
        this.rCmds.clear();
        this.rDig.clear();
        this.rev = -1;
        this.sentMax = 0;
        this.measurer = null;
        this.speed = this.keep = 1;
        this.acc = 0;
        this.last = now;
        this.histN = 0;
        this.sinkHist.clear();
        this.craftHist.clear();
        this.reasonHist.clear();
        this.pendingIds = [];
        this.sim.ensureTopo();
        this.sendLayout();
        this.sendFrame();
        this.sendStats(now, true);
        return;
      }
      case "rstep": {
        if (!this.replica) return;
        for (const [T, cmds] of m.cmds ?? []) {
          if (T <= this.sim.tick) {
            // lệnh của tick bản sao đã chạy qua → không áp đúng tick được: xin ảnh chụp mới
            this.post({ t: "rdesync", why: "late", T });
            return;
          }
          const q = this.rCmds.get(T);
          if (q) q.push(...cmds);
          else this.rCmds.set(T, [...cmds]);
        }
        for (const [T, d] of m.dig ?? []) {
          if (T === this.sim.tick) this.checkDigest(T, d);
          else if (T > this.sim.tick) this.rDig.set(T, d);
        }
        if (m.T > this.wm) this.wm = m.T;
        return;
      }
      case "view":
        this.view = m.v && [m.v.x0, m.v.y0, m.v.x1, m.v.y1].every(Number.isFinite) ? { ...m.v } : null;
        return;
      case "layoutFull":
        this.sendLayout(true);
        return;
      case "probe": {
        const p = this.sim.layoutProbe();
        this.post({ t: "probed", id: m.id, res: m.cmds.slice(0, 2000).map((c) => p.check(c)) });
        return;
      }
      case "cmd": {
        // bản sao co-op không nhận lệnh cục bộ (lệnh đi qua máy chủ phòng)
        if (this.replica) return;
        if (this.world) {
          // sandbox: máy khoan nhận món + tốc độ của mỏ dưới ô; bến / "param" bị chặn; B1: tháp tốn xu, trạm gió theo thời tiết
          // (lọc + hàng đợi lõi + nhật ký thế giới)
          const r = this.world.cmd(m.cmd);
          if ("err" in r) {
            this.post({ t: "result", id: m.id, res: { ok: false, applied: 0, err: r.err } });
            this.post({ t: "worldRes", id: -1, ok: false, msg: r.msg });
            return;
          }
        } else this.sim.enqueue(m.cmd);
        this.pendingIds.push(m.id);
        // đang tạm dừng: áp dụng ngay bằng một tick (xây khi dừng vẫn thấy kết quả)
        if (this.speed === 0) this.tickN(1, now);
        return;
      }
      case "world": {
        if (!this.world) return;
        // mở rộng = dời khung qua ảnh chụp: áp lệnh xây còn chờ trước (ảnh chụp không mang hàng đợi lệnh)
        if (m.op.op === "expand") this.tickN(1, now);
        const r = this.world.op(m.op);
        if (r.reframed) {
          this.sim = this.world.sim;
          this.rev = -1;
          this.sentMax = 0;
          this.histN = 0;
          this.sinkHist.clear();
          this.craftHist.clear();
          this.reasonHist.clear();
          this.measurer = null;
          this.sendLayout(true);
          this.sendFrame();
        }
        this.post({ t: "worldRes", id: m.id, ok: r.ok, msg: r.msg });
        this.sendStats(now, true);
        return;
      }
      case "worldSave": {
        if (!this.world) return;
        // lệnh xây còn chờ phải vào ảnh chụp
        this.tickN(1, now);
        const data = worldSaveBytes(this.world.toSave());
        this.post({ t: "worldSaved", id: m.id, data }, [data.buffer]);
        return;
      }
      case "speed":
        if (this.replica) return;
        if (this.measurer) this.keep = m.v;
        else this.speed = this.keep = m.v;
        return;
      case "measure":
        if (this.replica) return;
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
    // tối đa 1 / 8 giây mô phỏng mỗi lần bơm (máy yếu: chậm lại thay vì đứng hình); lúc ĐO màn 1–3 (bản đồ nhỏ) cho tới 2 / 3 s
    // mô phỏng mỗi lần bơm để lượt đo ~2–4 s thay vì 15–18 s ngồi chờ (chơi thử A)
    const cap = this.measurer ? 240 : 40;
    if (n > cap) {
      n = cap;
      this.acc = 0;
    }
    if (this.replica) {
      // bản sao: không vượt tick máy chủ đã chốt; tụt xa (tab ngủ, mạng giật) → đuổi nhanh, giữ trễ ~3 tick sau mốc
      const room = this.wm - this.sim.tick;
      if (room > 24) n = Math.max(n, Math.min(40, room - 3));
      n = Math.min(n, room);
      if (n <= 0) {
        this.acc = Math.min(this.acc, 1);
        return 0;
      }
    }
    if (n > 0) this.tickN(n, now);
    return n;
  }

  /** co-op: so digest của bản sao ở tick T với máy chủ */
  private checkDigest(T: number, want: string) {
    const mine = simDigest(this.sim);
    this.post({ t: "rdig", T, ok: mine === want, mine, want });
  }

  private tickN(n: number, now: number) {
    const t0 = performance.now();
    let work = 0;
    for (let i = 0; i < n; i++) {
      if (this.replica) {
        const T = this.sim.tick + 1;
        const q = this.rCmds.get(T);
        if (q) {
          for (const c of q) this.sim.enqueue(c);
          this.rCmds.delete(T);
        }
      }
      this.sim.step();
      this.world?.afterStep();
      work += this.sim.workE + this.sim.workS;
      const res = this.sim.lastResults;
      if (this.replica) {
        if (res.length) this.post({ t: "rres", T: this.sim.tick, res });
        const d = this.rDig.get(this.sim.tick);
        if (d !== undefined) {
          this.rDig.delete(this.sim.tick);
          this.checkDigest(this.sim.tick, d);
        }
      } else if (res.length) for (const r of res) this.post({ t: "result", id: this.pendingIds.shift() ?? -1, res: r });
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
    this.tm.step = this.tickMsEma;
    if (this.sim.rebuilds !== this.rev) this.sendLayout();
    this.sendFrame(Math.round(work / n));
    this.sendStats(now);
  }

  private ema(k: "layout" | "frame" | "stats", t0: number) {
    const d = performance.now() - t0;
    this.tm[k] = this.tm[k] ? this.tm[k] * 0.9 + d * 0.1 : d;
  }

  /** hàng so sánh của thực thể e (LAYOUT_STRIDE + EXT_STRIDE số) */
  private rowOf(e: number, out: Int32Array, o: number) {
    const sim = this.sim;
    const kd = sim.kind[e];
    const c = sim.ey[e] * sim.W + sim.ex[e];
    out[o] = e;
    out[o + 1] = kd;
    out[o + 2] = sim.dir[e];
    out[o + 3] = sim.ex[e];
    out[o + 4] = sim.ey[e];
    out[o + 5] = sim.p0[e];
    out[o + 6] = sim.p1[e];
    out[o + 7] = sim.locked[e];
    out[o + 8] = sim.entry[sim.at(c)];
    out[o + 9] = kd === KIND.BELT || isPairKind(kd) ? sim.segOf[sim.at(c)] : -1;
    out[o + 10] = sim.p2[e];
    out[o + 11] = kd === KIND.INSERTER ? sim.insValid[e] : isPairKind(kd) ? sim.p1[e] : -1;
    out[o + 12] = sim.comp[e];
    out[o + 13] = kd === KIND.MACHINE ? sim.wRate[e] : sim.comp[e] >= 0 ? sim.compRate[sim.comp[e]] : 0;
  }

  /** hộp bao (ô) của từng đoạn — bỏ qua nguyên đoạn ngoài khung nhìn khi xuất món */
  private computeSegBox() {
    const sim = this.sim;
    const W = sim.W;
    if (this.segBox.length < sim.segN * 4) this.segBox = new Int32Array(Math.max(16, sim.segN * 8));
    const b = this.segBox;
    for (let s = 0; s < sim.segN; s++) {
      let x0 = 1e9;
      let y0 = 1e9;
      let x1 = -1;
      let y1 = -1;
      if (sim.segAlive[s])
        for (let i = 0; i < sim.segTiles[s]; i++) {
          let c = sim.tileList[sim.segStart[s] + i];
          if (c < 0) c = -c - 1;
          const x = c % W;
          const y = (c / W) | 0;
          if (x < x0) x0 = x;
          if (y < y0) y0 = y;
          if (x > x1) x1 = x;
          if (y > y1) y1 = y;
        }
      b[s * 4] = x0;
      b[s * 4 + 1] = y0;
      b[s * 4 + 2] = x1;
      b[s * 4 + 3] = y1;
    }
  }

  /**
   * Gửi bố cục: lần đầu / đổi kích thước / xin lại / đổi quá nửa → ĐẦY ĐỦ; còn lại chỉ phần đổi (thực thể, đoạn, chunk bị chạm).
   * So sánh O(số thực thể + số đoạn) — rẻ hơn nhiều so với cấp phát + chuyển toàn bộ bố cục mỗi lần sửa một ô.
   */
  private sendLayout(forceFull = false) {
    const t0 = performance.now();
    const sim = this.sim;
    this.computeSegBox();
    if (forceFull || !this.sentMax || sim.W !== this.sentW || sim.H !== this.sentH) {
      this.sendFullLayout();
      this.ema("layout", t0);
      return;
    }
    this.rev = sim.rebuilds;
    const max = Math.max(sim.maxId, this.sentMax);
    const row = new Int32Array(ROW);
    const upd: number[] = [];
    const del: number[] = [];
    const chunks = new Set<number>();
    const C = LAYOUT_CHUNK;
    const ncx = Math.ceil(sim.W / C);
    const touch = (x: number, y: number) => chunks.add(((y / C) | 0) * ncx + ((x / C) | 0));
    let alive = 0;
    for (let e = 0; e < max; e++) {
      const was = e < this.sentMax && this.sentAlive[e] === 1;
      const is = e < sim.maxId && sim.kind[e] !== 0;
      if (!is) {
        if (was) {
          del.push(e);
          touch(this.sentRow[e * ROW + 3], this.sentRow[e * ROW + 4]);
        }
        continue;
      }
      alive++;
      this.rowOf(e, row, 0);
      let same = was;
      if (same)
        for (let k = 0; k < ROW; k++)
          if (this.sentRow[e * ROW + k] !== row[k]) {
            same = false;
            break;
          }
      if (same) continue;
      upd.push(e);
      touch(row[3], row[4]);
      if (was && (this.sentRow[e * ROW + 3] !== row[3] || this.sentRow[e * ROW + 4] !== row[4])) touch(this.sentRow[e * ROW + 3], this.sentRow[e * ROW + 4]);
    }
    if (upd.length + del.length > Math.max(64, alive / 2)) {
      this.sendFullLayout();
      this.ema("layout", t0);
      return;
    }
    const segs: number[] = [];
    for (let s = 0; s < Math.max(sim.segN, this.sentSegN); s++) {
      const mid = s < sim.segN && sim.segAlive[s] ? Math.max(-1, sim.tileList[sim.segStart[s] + (sim.segTiles[s] >> 1)]) : -1;
      const tiles = s < sim.segN ? sim.segTiles[s] : 0;
      if (s < this.sentSegN && this.sentSeg[s * 2] === mid && this.sentSeg[s * 2 + 1] === tiles) continue;
      segs.push(s, mid, tiles);
    }
    const rs2 = sim.ruleset === 2;
    const ents = new Int32Array(upd.length * LAYOUT_STRIDE);
    const ext = rs2 ? new Int32Array(upd.length * EXT_STRIDE) : undefined;
    upd.forEach((e, i) => {
      this.rowOf(e, row, 0);
      ents.set(row.subarray(0, LAYOUT_STRIDE), i * LAYOUT_STRIDE);
      if (ext) ext.set(row.subarray(LAYOUT_STRIDE, ROW), i * EXT_STRIDE);
    });
    // vòng mẫu thông lượng theo đoạn: mở rộng khi thêm id đoạn; đoạn đổi (id tái dùng) bắt đầu lại từ bộ đếm hiện tại
    if (sim.segN * HIST !== this.segHist.length) {
      const h = new Int32Array(sim.segN * HIST);
      h.set(this.segHist.subarray(0, Math.min(h.length, this.segHist.length)));
      this.segHist = h;
    }
    for (let i = 0; i < segs.length; i += 3) if (segs[i] < sim.segN) this.segHist.fill(sim.segOutCnt[segs[i]], segs[i] * HIST, segs[i] * HIST + HIST);
    const base = this.layoutRev;
    this.layoutRev++;
    const msg: LayoutDeltaMsg = { t: "layoutDelta", rev: this.layoutRev, base, segN: sim.segN, ents, ext, del: Int32Array.from(del), seg: Int32Array.from(segs), chunks: Int32Array.from([...chunks].sort((a, b) => a - b)) };
    this.snapSent();
    this.tm.layoutFull = false;
    this.tm.layoutBytes = ents.byteLength + (ext?.byteLength ?? 0) + (del.length + segs.length + chunks.size) * 4;
    this.post(msg);
    this.ema("layout", t0);
  }

  /** ghi lại bố cục vừa gửi (so sánh lần sau) */
  private snapSent() {
    const sim = this.sim;
    const max = sim.maxId;
    if (this.sentRow.length < max * ROW) {
      this.sentRow = new Int32Array(Math.max(64, max * 2) * ROW);
      this.sentAlive = new Uint8Array(Math.max(64, max * 2));
    }
    this.sentAlive.fill(0);
    for (let e = 0; e < max; e++) {
      if (!sim.kind[e]) continue;
      this.sentAlive[e] = 1;
      this.rowOf(e, this.sentRow, e * ROW);
    }
    this.sentMax = Math.max(1, max);
    if (this.sentSeg.length < sim.segN * 2) this.sentSeg = new Int32Array(Math.max(32, sim.segN * 4));
    for (let s = 0; s < sim.segN; s++) {
      this.sentSeg[s * 2] = sim.segAlive[s] ? Math.max(-1, sim.tileList[sim.segStart[s] + (sim.segTiles[s] >> 1)]) : -1;
      this.sentSeg[s * 2 + 1] = sim.segTiles[s];
    }
    this.sentSegN = sim.segN;
    this.sentW = sim.W;
    this.sentH = sim.H;
  }

  private sendFullLayout() {
    const sim = this.sim;
    this.rev = sim.rebuilds;
    let n = 0;
    for (let e = 0; e < sim.maxId; e++) if (sim.kind[e]) n++;
    const ents = new Int32Array(n * LAYOUT_STRIDE);
    let k = 0;
    const rs2 = sim.ruleset === 2;
    const ext = rs2 ? new Int32Array(n * EXT_STRIDE) : undefined;
    let x = 0;
    for (let e = 0; e < sim.maxId; e++) {
      if (!sim.kind[e]) continue;
      const kd = sim.kind[e];
      const c = sim.ey[e] * sim.W + sim.ex[e];
      ents.set([e, kd, sim.dir[e], sim.ex[e], sim.ey[e], sim.p0[e], sim.p1[e], sim.locked[e], sim.entry[sim.at(c)], kd === KIND.BELT || isPairKind(kd) ? sim.segOf[sim.at(c)] : -1], k);
      k += LAYOUT_STRIDE;
      if (ext) {
        ext[x] = sim.p2[e];
        ext[x + 1] = kd === KIND.INSERTER ? sim.insValid[e] : isPairKind(kd) ? sim.p1[e] : -1;
        ext[x + 2] = sim.comp[e];
        ext[x + 3] = kd === KIND.MACHINE ? sim.wRate[e] : sim.comp[e] >= 0 ? sim.compRate[sim.comp[e]] : 0;
        x += EXT_STRIDE;
      }
    }
    const segMid = new Int32Array(sim.segN);
    for (let s = 0; s < sim.segN; s++) segMid[s] = sim.segAlive[s] ? Math.max(-1, sim.tileList[sim.segStart[s] + (sim.segTiles[s] >> 1)]) : -1;
    this.segHist = new Int32Array(sim.segN * HIST);
    this.histN = 0;
    this.layoutRev++;
    // địa hình dạng mảng W × H cho gương luồng chính (lõi theo trang: dựng từ nguồn + sổ sửa)
    const ter = sim.denseTerrain();
    const msg: LayoutMsg = { t: "layout", rev: this.layoutRev, W: sim.W, H: sim.H, land: ter.land, ents, segN: sim.segN, segMid, segTiles: sim.segTiles.slice(0, sim.segN) };
    if (rs2) Object.assign(msg, { ruleset: 2, ext, height: ter.height, tflags: ter.tflags, ramp: ter.ramp });
    this.snapSent();
    this.tm.layoutFull = true;
    this.tm.layoutBytes = ents.byteLength + (ext?.byteLength ?? 0) + sim.N * (rs2 ? 4 : 1) + segMid.byteLength * 2;
    this.post(msg);
  }

  private sendFrame(work = 0) {
    const t0 = performance.now();
    const sim = this.sim;
    const all = sim.itemsOnBelts();
    const need = Math.max(256, all) * ITEM_STRIDE;
    let buf = this.bufs.pop();
    while (buf && buf.byteLength < need * 4) buf = this.bufs.pop();
    const items = new Float32Array(buf ?? new ArrayBuffer(Math.ceil(need * 1.5) * 4));
    const n = sim.writeItems(items, this.view, this.view ? this.segBox : null);
    this.tm.itemsAll = all;
    this.tm.itemsOut = n;
    let ne = 0;
    for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] && sim.kind[e] !== KIND.BELT) ne++;
    const ents = new Float32Array(Math.max(1, ne) * ENT_STRIDE);
    let k = 0;
    for (let e = 0; e < sim.maxId; e++) {
      const kd = sim.kind[e];
      if (!kd || kd === KIND.BELT) continue;
      const [st, p] = sim.entState(e);
      const extra =
        kd === KIND.MACHINE ? sim.bufA[e] * 10 + sim.outN[e] : kd === KIND.CHEST ? sim.chestCount(e) : kd === KIND.SPLIT || kd === KIND.INSERTER ? sim.held[e] : kd === KIND.SINK ? sim.crafts[e] : sim.outN[e];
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
      perf: { ...this.tm },
      ...(this.replica ? { wm: this.wm } : {}),
    };
    const tr: Transferable[] = [items.buffer, ents.buffer];
    if (sim.x4) {
      msg.barges = rs4Frame(sim);
      tr.push(msg.barges.buffer);
    }
    if (sim.x5) {
      msg.launch = rs5Frame(sim);
      tr.push(msg.launch.buffer);
    }
    this.post(msg, tr);
    this.ema("frame", t0);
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
        if (sim.ruleset === 2) {
          let r = this.reasonHist.get(e);
          if (!r) this.reasonHist.set(e, (r = new Float64Array(HIST * (N_REASON + 1))));
          const o = slot * (N_REASON + 1);
          for (let q = 0; q < N_REASON; q++) r[o + q] = sim.reasonTicks(e, q);
          r[o + N_REASON] = sim.workDone(e);
        }
      }
    }
    this.energyHist[slot] = sim.ruleset === 2 ? sim.energyJ() : 0;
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
    const t0 = performance.now();
    const sim = this.sim;
    const sinks: number[] = [];
    const util: number[] = [];
    const srcCap = sourceCapPerMin(sim);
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
        // nhãn sống: chưa đủ 10 s mẫu → 0 (chưa ước lượng); không vượt tổng tốc độ nguồn (hàng tồn xả ra trong cửa sổ ngắn từng đẩy
        // nhãn lên 140–147/phút khi nguồn chỉ 120 — chơi thử C · B9)
        // lưu chất (lít) không kẹp theo tốc độ nguồn KIỆN (F26: màn có cả nguồn kiện lẫn bến nước)
        sinks.push(e, sim.p1[e], sim.crafts[e], liveRate(d, secs, isFluidItem(sim.p0[e] || item) ? 0 : srcCap), item);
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
    const msg: StatsMsg = { t: "stats", tick: sim.tick, sinks, segs, util, items: sim.itemsOnBelts(), lost: sim.lost };
    const transfer: Transferable[] = [segs.buffer];
    if (sim.ruleset === 2) {
      const x = this.stats2();
      Object.assign(msg, x);
      for (const a of [x.ins, x.power, x.mach, x.sinkx]) transfer.push(a.buffer);
      if (sim.x3) msg.rs3 = rs3Stats(sim);
      if (sim.x4) msg.rs4 = rs4Stats(sim);
      if (sim.x5) msg.rs5 = rs5Stats(sim);
    }
    this.post(msg, transfer);
    if (this.world) this.post(this.world.stats());
    this.ema("stats", t0);
  }

  /** số liệu bộ luật 2 cho giao diện (rẻ: một vòng qua thực thể, không cấp phát theo món) */
  stats2() {
    const sim = this.sim;
    let ni = 0;
    let nm = 0;
    let ns = 0;
    for (let e = 0; e < sim.maxId; e++) {
      const k = sim.kind[e];
      if (k === KIND.INSERTER) ni++;
      else if (k === KIND.MACHINE) nm++;
      else if (k === KIND.SINK) ns++;
    }
    const ins = new Int32Array(ni * INS_STAT_STRIDE);
    const mach = new Float32Array(nm * MACH_STAT_STRIDE);
    const sinkx = new Float64Array(ns * SINK_STAT_STRIDE);
    const n = Math.min(this.histN, HIST);
    const cur = (this.histN - 1 + HIST) % HIST;
    const old = (this.histN - n + HIST) % HIST;
    let a = 0;
    let b = 0;
    let c = 0;
    for (let e = 0; e < sim.maxId; e++) {
      const k = sim.kind[e];
      if (k === KIND.INSERTER) {
        const st = sim.iSt[e];
        ins[a++] = e;
        ins[a++] = st === INS_ST.HOLD ? 2 : st === INS_ST.READY ? (sim.reason[e] === REASON.STARVED ? 3 : 0) : 1;
        ins[a++] = sim.held[e];
        ins[a++] = sim.crafts[e];
      } else if (k === KIND.MACHINE) {
        mach[b] = e;
        mach[b + 1] = sim.reason[e];
        const r = this.reasonHist.get(e);
        if (r && n >= 2) {
          const S = N_REASON + 1;
          const span = (n - 1) * TPS;
          const d = (q: number) => (r[cur * S + q] - r[old * S + q]) / span;
          mach[b + 2] = d(REASON.STARVED) + d(REASON.NONE);
          mach[b + 3] = d(REASON.OUTFULL);
          mach[b + 4] = d(REASON.NOPOWER);
          mach[b + 5] = d(REASON.WORK);
          mach[b + 6] = (r[cur * S + N_REASON] - r[old * S + N_REASON]) / (span * POWER_Q);
        }
        b += MACH_STAT_STRIDE;
      } else if (k === KIND.SINK) {
        const h = sim.lat.get(e);
        let cnt = 0;
        let p50 = -1;
        let p95 = -1;
        if (h) {
          for (let i = 0; i <= LAT_MAX; i++) cnt += h[i];
          let acc = 0;
          for (let i = 0; i <= LAT_MAX && cnt; i++) {
            acc += h[i];
            if (p50 < 0 && acc >= Math.ceil(cnt * 0.5)) p50 = i;
            if (acc >= Math.ceil(cnt * 0.95)) {
              p95 = i;
              break;
            }
          }
        }
        sinkx.set([e, sim.firstAt[e], sim.cnt2[e], cnt, p50, p95], c);
        c += SINK_STAT_STRIDE;
      }
    }
    const power = new Float64Array(sim.compN * POW_STRIDE);
    for (let i = 0; i < sim.compN; i++) power.set([sim.compS[i], sim.compD[i], sim.compRate[i] / POWER_Q, sim.compPoles[i], sim.compUsers[i], sim.compGens[i]], i * POW_STRIDE);
    const energyJ = sim.energyJ();
    const powerW = n >= 2 ? (this.energyHist[cur] - this.energyHist[old]) / (n - 1) : 0;
    return { ins, power, mach, sinkx, energyJ, powerW };
  }

  /** mô phỏng mới của màn hiện tại theo chế độ (màn 4–12: áp biến thể) */
  private levelSim(): FactorySim {
    const spec: LevelSpec = ALL_BY_ID[this.level ?? "first"] ?? LEVEL_BY_ID.first;
    return isLevel2(spec) ? buildSim(spec, modOf(spec, this.mode)) : makeSim(spec);
  }

  /** phát lại nhật ký lệnh từ trạng thái đầu của màn tới tick hiện tại → so băm */
  replayCheck(): FromHost {
    const sim = this.sim;
    // co-op: phát lại từ ảnh chụp máy chủ đã nạp
    const r = this.world ? FactorySim.fromSnapshot(this.world.base, { paged: this.world.sim.pagedLike() }) : this.rBase ? simFromState(this.rBase).sim : this.stress ? makeStressSim(this.stress) : this.levelSim();
    for (const c of this.initLayout) r.setup(c);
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
