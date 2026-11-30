/**
 * Quần đảo Mạch Nguồn — vỏ chạy SANDBOX (RESEARCH_SANDBOX_CODEX.md §1, §2, §7.2, §9, §11; PLAN.md "Giai đoạn 2 — A2 sandbox nền").
 * Chạy CẠNH lõi trong Worker (host.ts gọi `afterStep` sau mỗi tick): lõi giữ toàn bộ luật xây / băng / máy / điện (bộ luật 2), vỏ này
 * thêm lớp thế giới mà KHÔNG đổi lõi:
 *  • Thế giới tất định theo seed (gen.ts) — vùng xây là một khung trong thế giới (frame.ts), mở rộng theo chunk.
 *  • Máy khoan = nguồn (SOURCE) người chơi đặt trên ô quặng; lệnh đặt được VIẾT LẠI ở đây (món + tốc độ lấy từ ẩn số của mỏ) —
 *    luồng chính không biết ẩn số. Mỏ HỮU HẠN: mỗi món khoan rời cửa trừ trữ lượng chung của mỏ (bộ đếm `crafts` của lõi);
 *    tốc độ giảm theo bậc r = r0·(350 + 650·R/R0)/1000 (16 bậc), cạn → nguồn chuyển sang lịch rỗng (không phát nữa). Mọi thay đổi
 *    đi qua lệnh "param" của lõi (ghi nhật ký) → phát lại / băm vẫn đúng.
 *  • Khảo sát: vùng (lộ địa hình + mỏ) và mẫu mỏ (lộ ẩn số dần, khoảng tin cậy) — tốn xu + thời gian mô phỏng.
 *  • Hợp đồng trong thế giới (contracts.ts) chấm bằng bộ đếm nhận THẬT của bến; xu = bán lẻ tại bến + thưởng − chi.
 *  • Lưu: seed + khung + ảnh chụp lõi BỎ địa hình (chỉ công trình / món ở chunk đã chạm) + trạng thái thế giới.
 * Thuần TypeScript, tất định theo tick; không DOM.
 */
import { ITEM, ITEM_COUNT, ITEMS, KIND, TPS, type L2 } from "../defs";
import { FactorySim, type Command, type CmdError, type Snapshot } from "../sim";
import { b64url, canonDecode, canonEncode, crc32, unb64url } from "../canon";
import { CHUNK, ORE_MASK, PRESETS, REGION, WORLD_GEN_VERSION, WorldGen, type Deposit, type PresetId, type WorldCfg } from "./gen";
import { emptyFrameSim, reframeSnapshot, simFromFrame, stripTerrain, touchedChunks, type Frame } from "./frame";
import { ASSAY_SAMPLES, MAX_SAMPLES, estimate, type DepositEstimate } from "./survey";
import { BOARD_PERIOD, MAX_ACTIVE, PRICE, acceptOffer, boardOffers, tierOf, updateActive, type Active, type Offer } from "./contracts";
// B1 · thế giới phản ứng (bầy Vân Rỗng, thời tiết + triều, thị trường vùng, gói thầu, đối thủ AI)
import { WorldB1, type B1Op, type B1Save, type B1View } from "./reactive";
import type { B1Overrides } from "./b1cfg";

export const WORLD_ID = "world";
/** khung đầu (ô) và trần khung (lõi lưới đặc — xem PLAN.md "A2 · quyết định") */
export const FRAME_INIT = 128;
/**
 * Trần khung của GIAO DIỆN (cảnh / gương luồng chính còn dựng mảng W × H — chờ hiển thị theo cửa sổ). Lõi KHÔNG còn trần: khung
 * > 384² chạy lõi theo trang (frame.ts `framePaged`); vỏ chạy headless (API nghiên cứu, bot) mở `frameMax` tới cả thế giới.
 */
export const FRAME_MAX = 384;
/** tuỳ chọn vỏ chạy: trần khung (mặc định FRAME_MAX của giao diện) / khung = cả thế giới ngay từ đầu (headless — nhiều tiền đồn xa) */
export interface RuntimeOpts {
  frameMax?: number;
  fullFrame?: boolean;
}
/** khảo sát song song tối đa */
export const MAX_OPS = 2;
/** số bậc suy giảm tốc độ khoan */
const STAGES = 16;

export type WorldOp =
  | { op: "scout"; rx: number; ry: number }
  | { op: "assay"; dep: number }
  | { op: "expand"; dir: 0 | 1 | 2 | 3 }
  | { op: "accept"; key: string }
  | { op: "abandon"; key: string }
  | B1Op;

export interface WorldInit {
  seed: number;
  size: number;
  preset: PresetId;
  /** ghi đè thông số B1 (test / manifest nghiên cứu) — lưu theo bản lưu */
  b1o?: B1Overrides;
}

interface DepState {
  mined: number;
  samples: number;
  stage: number;
  dry: boolean;
}
interface DrillRec {
  e: number;
  cell: number;
  dep: number;
  last: number;
}
export interface PendingOp {
  kind: "scout" | "assay";
  /** vùng (ry · regions + rx) hoặc id mỏ */
  target: number;
  start: number;
  end: number;
  cost: number;
}

export interface DepView {
  id: number;
  x: number;
  y: number;
  rad: number;
  item: number;
  drills: number;
  mined: number;
  dry: boolean;
  est: DepositEstimate | null;
}
export interface DockView {
  label: number;
  x: number;
  y: number;
  /** tổng món đã nhận theo loại */
  got: number[];
}
/** số liệu thế giới gửi luồng chính (≤ 2 lần / s) */
export interface WorldStatsMsg {
  t: "world";
  tick: number;
  seed: number;
  size: number;
  preset: PresetId;
  frame: Frame;
  framesMax: number;
  credits: number;
  income: number;
  rewards: number;
  spent: number;
  scouted: number[];
  startRegion: [number, number];
  deposits: DepView[];
  docks: DockView[];
  ops: PendingOp[];
  offers: Offer[];
  /** tick đổi bảng đơn kế tiếp */
  boardEnds: number;
  active: Active[];
  done: number;
  failed: number;
  tier: number;
  chunks: number;
  /** sự kiện mới (thông báo) */
  ev: L2[];
  /** B1 · thế giới phản ứng */
  b1: B1View;
}
export interface WorldResMsg {
  t: "worldRes";
  id: number;
  ok: boolean;
  msg?: L2;
}
export interface WorldSavedMsg {
  t: "worldSaved";
  id: number;
  data: Uint8Array;
}

const L = (vi: string, en: string): L2 => ({ vi, en });
const itemName = (i: number) => ITEMS[i]?.name ?? L("?", "?");

/** trạng thái lưu (canon + CRC) */
export interface WorldSave {
  /** 1 = A2 (chuyển sang khi nạp), 2 = + B1 */
  v: 1 | 2;
  gen: number;
  seed: number;
  size: number;
  preset: PresetId;
  frame: [number, number, number, number];
  spent: number;
  rewards: number;
  scouted: number[];
  deps: [number, number, number, number, number][];
  ops: [number, number, number, number, number][];
  active: Active[];
  done: number;
  failed: number;
  taken: string[];
  drills: [number, number, number, number][];
  chunks: number[];
  sim: Snapshot;
  at: number;
  /** v2: trạng thái B1 + ghi đè thông số */
  b1?: B1Save;
  b1o?: B1Overrides;
}

export class SandboxRuntime {
  readonly gen: WorldGen;
  readonly cfg: WorldCfg;
  frame: Frame;
  sim: FactorySim;
  /** ảnh chụp đầy đủ lúc dựng khung hiện tại (phát lại kiểm băm) */
  base: Snapshot;
  spent = 0;
  rewards = 0;
  scouted = new Set<number>();
  deps = new Map<number, DepState>();
  drills = new Map<number, DrillRec>();
  ops: PendingOp[] = [];
  active: Active[] = [];
  done = 0;
  failed = 0;
  /** đơn đã nhận (khoá kỳ:k) — không hiện lại trên bảng */
  taken = new Set<string>();
  events: L2[] = [];
  docks: { e: number; label: number }[] = [];
  /** B1 · thế giới phản ứng */
  b1: WorldB1;
  readonly b1o: B1Overrides | undefined;
  /** nhật ký thao tác thế giới + lệnh xây của người chơi (phát lại tất định ở mức thế giới) */
  journal: { t: number; k: "op" | "cmd"; v: WorldOp | Command }[] = [];
  /** trần khung (ô) — xem RuntimeOpts */
  readonly frameMax: number;

  constructor(init: WorldInit | WorldSave, opts: RuntimeOpts = {}) {
    const save = "v" in init ? init : null;
    this.cfg = { seed: init.seed >>> 0, size: init.size, preset: PRESETS[init.preset] ? init.preset : "peace" };
    this.gen = new WorldGen(this.cfg);
    this.frameMax = Math.min(this.gen.size, opts.fullFrame ? this.gen.size : (opts.frameMax ?? FRAME_MAX));
    const st = this.gen.start();
    if (save) {
      this.frame = { x0: save.frame[0], y0: save.frame[1], W: save.frame[2], H: save.frame[3] };
      this.sim = simFromFrame(save.sim, this.gen, this.frame);
      this.spent = save.spent;
      this.rewards = save.rewards;
      this.scouted = new Set(save.scouted);
      for (const [id, mined, samples, stage, dry] of save.deps) this.deps.set(id, { mined, samples, stage, dry: !!dry });
      this.ops = save.ops.map(([k, target, start, end, cost]) => ({ kind: k ? "assay" : "scout", target, start, end, cost }));
      this.active = save.active.map((a) => ({ ...a, wins: [...a.wins] }));
      this.done = save.done;
      this.failed = save.failed;
      this.taken = new Set(save.taken);
      for (const [e, cell, dep, last] of save.drills) this.drills.set(e, { e, cell, dep, last });
    } else {
      this.frame = opts.fullFrame ? { x0: 0, y0: 0, W: this.gen.size, H: this.gen.size } : initialFrame(this.gen);
      this.sim = emptyFrameSim(this.gen, this.frame);
      const dock = (x: number, y: number, label: number) =>
        this.sim.setup({ k: "place", x: x - this.frame.x0, y: y - this.frame.y0, kind: KIND.SINK, dir: 0, p0: 0, p1: label, locked: true });
      dock(st.dockA[0], st.dockA[1], 0);
      dock(st.dockB[0], st.dockB[1], 1);
      this.scouted.add(st.region[1] * this.gen.regions + st.region[0]);
    }
    this.sim.ensureTopo();
    this.base = this.sim.snapshot();
    this.findDocks();
    this.b1o = init.b1o;
    this.b1 = new WorldB1(this, init.b1o ?? {});
    if (save?.b1) this.b1.load(save.b1);
    else if (save) {
      // bản lưu A2 (v1): bán lẻ cũ giữ thành thu nhập, hàng đã giao coi như đã bán
      let legacy = 0;
      for (const d of this.docks) for (let i = 1; i < ITEM_COUNT; i++) legacy += this.sim.got[d.e * ITEM_COUNT + i] * (PRICE[i] ?? 0);
      this.b1.migrateV1(legacy);
    }
  }

  // ───────────── tiện ích ─────────────

  private findDocks() {
    this.docks = [];
    for (let e = 0; e < this.sim.maxId; e++) if (this.sim.kind[e] === KIND.SINK && this.sim.locked[e]) this.docks.push({ e, label: this.sim.p1[e] });
    this.docks.sort((a, b) => a.label - b.label);
  }
  dep(id: number): DepState {
    let d = this.deps.get(id);
    if (!d) {
      d = { mined: 0, samples: 0, stage: 0, dry: false };
      this.deps.set(id, d);
    }
    return d;
  }
  get tick() {
    return this.sim.tick;
  }
  /** thu nhập bán hàng (xu): bán lẻ cũ (bản lưu A2) + bán qua thị trường vùng (B1) */
  income(): number {
    return this.b1.legacy + Math.floor(this.b1.sales / 10);
  }
  /** xu: khởi đầu + sổ B1 (bán, thầu, bảo hiểm − ký quỹ − chi B1) + thưởng − chi */
  credits(): number {
    return this.gen.preset.credits + this.b1.legacy + Math.floor(this.b1.cash / 10) + this.rewards - this.spent;
  }
  /** băm cả thế giới (lõi + B1) */
  worldHash(): number {
    return (Math.imul(this.sim.hash() ^ 0x9e3779b9, 16777619) ^ this.b1.hash()) >>> 0;
  }
  private dockGot(label: number, item: number) {
    const d = this.docks.find((x) => x.label === label);
    return d ? this.sim.got[d.e * ITEM_COUNT + item] : 0;
  }
  /** tốc độ khoan hiện tại của mỏ (món / giờ, sau tinh khiết + suy giảm) */
  drillRate(d: Deposit, s: DepState): number {
    const f = 350 + Math.floor((650 * (STAGES - s.stage)) / STAGES);
    return Math.max(60, Math.floor((((d.rate * d.purity) / 100) * f) / 1000));
  }
  private regionDist(rx: number, ry: number) {
    const [sx, sy] = this.gen.startRegion();
    return Math.max(Math.abs(rx - sx), Math.abs(ry - sy));
  }
  scoutCost(rx: number, ry: number) {
    const d = this.regionDist(rx, ry);
    return { cost: Math.round(((40 + 15 * d) * this.gen.preset.survey) / 1000), ticks: (20 + 10 * d) * TPS };
  }
  assayCost() {
    return { cost: Math.round((25 * this.gen.preset.survey) / 1000), ticks: 30 * TPS };
  }
  expandCost(dir: number): { cost: number; frame: Frame } | null {
    const f = this.frame;
    const S = this.gen.size;
    const n: Frame = { ...f };
    if (dir === 0) n.W += CHUNK;
    else if (dir === 1) n.H += CHUNK;
    else if (dir === 2) {
      n.x0 -= CHUNK;
      n.W += CHUNK;
    } else {
      n.y0 -= CHUNK;
      n.H += CHUNK;
    }
    if (n.x0 < 0 || n.y0 < 0 || n.x0 + n.W > S || n.y0 + n.H > S || n.W > this.frameMax || n.H > this.frameMax) return null;
    const chunks = (dir === 0 || dir === 2 ? n.H : n.W) / CHUNK;
    return { cost: Math.round((chunks * 6 * this.gen.preset.survey) / 1000), frame: n };
  }

  // ───────────── lệnh xây (viết lại / chặn) ─────────────

  /**
   * Lệnh xây của người chơi trước khi vào lõi: nguồn (máy khoan) → món + tốc độ của mỏ dưới ô; bến / "param" → chặn.
   * Trả lệnh đã viết lại hoặc lỗi.
   */
  filterCmd(cmd: Command): { cmd: Command } | { err: CmdError; msg: L2 } {
    if (cmd.k === "batch") {
      const out: Command[] = [];
      for (const c of cmd.cmds) {
        const r = this.filterCmd(c);
        if ("err" in r) {
          if (cmd.atomic) return r;
          continue;
        }
        out.push(r.cmd);
      }
      return { cmd: { ...cmd, cmds: out } };
    }
    if (cmd.k === "param") return { err: "locked", msg: L("Không đổi được thông số công trình của thế giới", "World structures' parameters can't be changed") };
    if (cmd.k !== "place") return { cmd };
    if (cmd.kind === KIND.SINK) return { err: "param", msg: L("Bến do thế giới đặt sẵn — không xây thêm được", "Docks are placed by the world — you can't build more") };
    if (cmd.kind !== KIND.SOURCE) return this.b1.filter(cmd);
    const c = this.sim.idx(cmd.x, cmd.y);
    if (c < 0) return { err: "bounds", msg: L("Ngoài vùng xây", "Outside the build area") };
    const d = this.gen.depositAt(this.frame.x0 + cmd.x, this.frame.y0 + cmd.y);
    if (!d || !(this.sim.terrainAt(c)[2] & ORE_MASK)) return { err: "param", msg: L("Máy khoan chỉ đặt trên ô quặng (vệt cát / vỏ)", "Drills go on ore tiles only (sand / shell patches)") };
    const s = this.dep(d.id);
    if (s.dry) return { err: "param", msg: L("Mỏ này đã cạn", "This deposit is exhausted") };
    return this.b1.filter({ k: "place", x: cmd.x, y: cmd.y, kind: KIND.SOURCE, dir: cmd.dir, p0: d.item, p1: this.drillRate(d, s), p2: 0 });
  }
  /** lệnh xây của người chơi: lọc → hàng đợi lõi → nhật ký thế giới */
  cmd(c: Command): { ok: true } | { err: CmdError; msg: L2 } {
    const r = this.filterCmd(c);
    if ("err" in r) return r;
    this.sim.enqueue(r.cmd);
    this.journal.push({ t: this.sim.tick + 1, k: "cmd", v: c });
    return { ok: true };
  }

  // ───────────── sau mỗi tick ─────────────

  /** gọi NGAY sau sim.step(): mỏ (trừ trữ lượng, suy giảm, cạn), khảo sát tới hạn, hợp đồng */
  afterStep() {
    const sim = this.sim;
    if (sim.lastResults.length) this.rescanDrills();
    let changed: Set<number> | null = null;
    for (const r of this.drills.values()) {
      const e = r.e;
      if (sim.kind[e] !== KIND.SOURCE || sim.cellOf(e) !== r.cell) {
        this.drills.delete(e);
        continue;
      }
      const cr = sim.crafts[e];
      if (cr !== r.last) {
        const delta = cr > r.last ? cr - r.last : cr;
        r.last = cr;
        this.dep(r.dep).mined += delta;
        (changed ??= new Set()).add(r.dep);
      }
    }
    if (changed) for (const id of [...changed].sort((a, b) => a - b)) this.updateDeposit(id);
    // khảo sát tới hạn (theo thứ tự hẹn)
    if (this.ops.length && this.ops[0].end <= sim.tick) {
      const due = this.ops.filter((o) => o.end <= sim.tick);
      this.ops = this.ops.filter((o) => o.end > sim.tick);
      for (const o of due) this.finishOp(o);
    }
    if (this.active.length) this.updateContracts();
    this.b1.afterStep();
  }

  private rescanDrills() {
    const sim = this.sim;
    for (let e = 0; e < sim.maxId; e++) {
      if (sim.kind[e] !== KIND.SOURCE) continue;
      const c = sim.cellOf(e);
      const r = this.drills.get(e);
      if (r && r.cell === c) continue;
      const d = this.gen.depositAt(this.frame.x0 + sim.ex[e], this.frame.y0 + sim.ey[e]);
      if (!d) continue;
      this.drills.set(e, { e, cell: c, dep: d.id, last: 0 });
      // món đã phát trước khi ghi nhận (lệnh áp cùng tick) vẫn trừ trữ lượng
      if (sim.crafts[e]) {
        this.drills.get(e)!.last = sim.crafts[e];
        this.dep(d.id).mined += sim.crafts[e];
        this.updateDeposit(d.id);
      }
    }
  }

  updateDeposit(id: number) {
    const d = this.gen.depositById(id);
    const s = this.dep(id);
    if (!d || s.dry) return;
    if (s.mined >= d.R0) {
      s.dry = true;
      s.stage = STAGES;
      for (const r of this.sortedDrills(id)) this.b1.syncDrill(r.e);
      this.events.push(L(`Mỏ ${itemName(d.item).vi.toLowerCase()} (${d.x}, ${d.y}) đã cạn — dời máy khoan sang mỏ khác`, `The ${itemName(d.item).en.toLowerCase()} deposit at (${d.x}, ${d.y}) is exhausted — move your drills`));
      return;
    }
    const stage = Math.min(STAGES - 1, Math.floor((STAGES * s.mined) / d.R0));
    if (stage !== s.stage) {
      s.stage = stage;
      for (const r of this.sortedDrills(id)) this.b1.syncDrill(r.e);
      if (stage === STAGES / 2) this.events.push(L(`Mỏ (${d.x}, ${d.y}) đã khai thác quá nửa — tốc độ khoan giảm dần`, `Deposit (${d.x}, ${d.y}) is past half — drill speed is falling`));
    }
  }
  private sortedDrills(dep: number) {
    return [...this.drills.values()].filter((r) => r.dep === dep).sort((a, b) => a.e - b.e);
  }

  private finishOp(o: PendingOp) {
    if (o.kind === "scout") {
      this.scouted.add(o.target);
      const rx = o.target % this.gen.regions;
      const ry = Math.floor(o.target / this.gen.regions);
      const n = this.gen.deposits(rx, ry).length;
      for (const d of this.gen.deposits(rx, ry)) {
        const s = this.dep(d.id);
        if (!s.samples) s.samples = 1;
      }
      this.events.push(L(`Khảo sát vùng (${rx}, ${ry}) xong: ${n ? `${n} mỏ` : "không có đảo"}`, `Survey of region (${rx}, ${ry}) done: ${n ? `${n} deposit(s)` : "open sea"}`));
    } else {
      const s = this.dep(o.target);
      s.samples = Math.min(MAX_SAMPLES, s.samples + ASSAY_SAMPLES);
      const d = this.gen.depositById(o.target);
      this.events.push(L(`Lấy mẫu mỏ (${d?.x}, ${d?.y}) xong: ${s.samples} mẫu`, `Sampling of deposit (${d?.x}, ${d?.y}) done: ${s.samples} samples`));
    }
  }

  private updateContracts() {
    let ended = false;
    for (const a of this.active) {
      if (a.state !== "open") continue;
      const r = updateActive(a, this.sim.tick, this.dockGot(a.dock, a.item));
      if (r === "done") {
        this.rewards += a.reward;
        this.done++;
        ended = true;
        this.events.push(L(`Hợp đồng xong: +${a.reward} xu`, `Contract fulfilled: +${a.reward} credits`));
      } else if (r === "late") {
        this.failed++;
        ended = true;
        const pen = this.gen.preset.id === "std" || this.gen.preset.id === "hard" ? Math.round(a.reward / 10) : 0;
        this.spent += pen;
        this.events.push(L(`Hợp đồng quá hạn${pen ? ` (−${pen} xu)` : ""}`, `Contract expired${pen ? ` (−${pen} credits)` : ""}`));
      }
    }
    if (!ended) return;
    // giữ 6 đơn đã kết thúc gần nhất để hiện
    const open = this.active.filter((a) => a.state === "open");
    const closed = this.active.filter((a) => a.state !== "open").slice(-6);
    this.active = [...open, ...closed];
  }

  // ───────────── thao tác thế giới ─────────────

  boardEpoch() {
    return Math.floor(this.sim.tick / BOARD_PERIOD);
  }
  offers(): Offer[] {
    return boardOffers(this.cfg.seed, this.boardEpoch(), tierOf(this.done), this.gen.preset).filter((o) => !this.taken.has(o.key));
  }

  /** thao tác của người chơi; `reframed` = khung đổi (host thay mô phỏng) */
  op(o: WorldOp): { ok: boolean; msg?: L2; reframed?: boolean } {
    const no = (vi: string, en: string) => ({ ok: false, msg: L(vi, en) });
    this.journal.push({ t: this.sim.tick, k: "op", v: o });
    if (o.op === "repair" || o.op === "sell" || o.op === "bid" || o.op === "insure" || o.op === "feed" || o.op === "purge") return this.b1.op(o);
    const cr = this.credits();
    switch (o.op) {
      case "scout": {
        const R = this.gen.regions;
        if (!(o.rx >= 0 && o.ry >= 0 && o.rx < R && o.ry < R)) return no("Ngoài thế giới", "Outside the world");
        const key = o.ry * R + o.rx;
        if (this.scouted.has(key)) return no("Vùng này đã khảo sát", "Already surveyed");
        if (this.ops.some((p) => p.kind === "scout" && p.target === key)) return no("Đang khảo sát vùng này", "Already surveying this region");
        if (this.ops.length >= MAX_OPS) return no(`Chỉ có ${MAX_OPS} đội khảo sát — chờ đội về`, `Only ${MAX_OPS} survey crews — wait for one to return`);
        const { cost, ticks } = this.scoutCost(o.rx, o.ry);
        if (cr < cost) return no(`Thiếu xu: cần ${cost}`, `Not enough credits: need ${cost}`);
        this.spent += cost;
        this.pushOp({ kind: "scout", target: key, start: this.tick, end: this.tick + ticks, cost });
        return { ok: true, msg: L(`Đội khảo sát lên đường (${ticks / TPS} s, −${cost} xu)`, `Survey crew on its way (${ticks / TPS} s, −${cost} credits)`) };
      }
      case "assay": {
        const d = this.gen.depositById(o.dep);
        if (!d || !this.scouted.has(d.ry * this.gen.regions + d.rx)) return no("Chưa biết mỏ này — khảo sát vùng trước", "Unknown deposit — survey its region first");
        const s = this.dep(d.id);
        if (s.samples >= MAX_SAMPLES) return no("Đã đủ mẫu", "Enough samples already");
        if (this.ops.some((p) => p.kind === "assay" && p.target === d.id)) return no("Đang lấy mẫu mỏ này", "Already sampling this deposit");
        if (this.ops.length >= MAX_OPS) return no(`Chỉ có ${MAX_OPS} đội khảo sát — chờ đội về`, `Only ${MAX_OPS} survey crews — wait for one to return`);
        const { cost, ticks } = this.assayCost();
        if (cr < cost) return no(`Thiếu xu: cần ${cost}`, `Not enough credits: need ${cost}`);
        this.spent += cost;
        this.pushOp({ kind: "assay", target: d.id, start: this.tick, end: this.tick + ticks, cost });
        return { ok: true, msg: L(`Lấy ${ASSAY_SAMPLES} mẫu (${ticks / TPS} s, −${cost} xu)`, `Taking ${ASSAY_SAMPLES} samples (${ticks / TPS} s, −${cost} credits)`) };
      }
      case "expand": {
        const ex = this.expandCost(o.dir);
        if (!ex) return no(`Vùng xây tối đa ${FRAME_MAX} × ${FRAME_MAX} ô (hoặc chạm mép thế giới)`, `Build area is capped at ${FRAME_MAX} × ${FRAME_MAX} tiles (or the world edge)`);
        if (cr < ex.cost) return no(`Thiếu xu: cần ${ex.cost}`, `Not enough credits: need ${ex.cost}`);
        if (!this.reframe(ex.frame)) return no("Không mở rộng được", "Couldn't expand");
        this.spent += ex.cost;
        return { ok: true, reframed: true, msg: L(`Đã mở rộng vùng xây (−${ex.cost} xu)`, `Build area expanded (−${ex.cost} credits)`) };
      }
      case "accept": {
        const of = this.offers().find((x) => x.key === o.key);
        if (!of) return no("Đơn không còn trên bảng", "That offer is gone");
        if (this.active.filter((a) => a.state === "open").length >= MAX_ACTIVE) return no(`Tối đa ${MAX_ACTIVE} hợp đồng cùng lúc`, `At most ${MAX_ACTIVE} contracts at once`);
        this.taken.add(of.key);
        this.active.unshift(acceptOffer(of, this.tick, this.dockGot(of.dock, of.item)));
        return { ok: true, msg: L("Đã nhận hợp đồng", "Contract accepted") };
      }
      case "abandon": {
        const a = this.active.find((x) => x.key === o.key && x.state === "open");
        if (!a) return no("Không có hợp đồng này", "No such contract");
        a.state = "late";
        a.end = this.tick;
        this.failed++;
        return { ok: true, msg: L("Đã huỷ hợp đồng", "Contract dropped") };
      }
    }
    return no("?", "?");
  }
  private pushOp(p: PendingOp) {
    this.ops.push(p);
    this.ops.sort((a, b) => a.end - b.end || a.target - b.target);
  }

  /** dời khung (mở rộng vùng xây) — giữ nguyên trạng thái lõi */
  reframe(n: Frame): boolean {
    const snap = reframeSnapshot(this.sim.snapshot(), this.frame, n);
    if (!snap) return false;
    const drills = [...this.drills.values()];
    this.sim = simFromFrame(snap, this.gen, n);
    const dx = this.frame.x0 - n.x0;
    const dy = this.frame.y0 - n.y0;
    this.drills.clear();
    for (const r of drills) {
      const x = (r.cell % this.frame.W) + dx;
      const y = Math.floor(r.cell / this.frame.W) + dy;
      this.drills.set(r.e, { ...r, cell: y * n.W + x });
    }
    this.frame = n;
    this.sim.ensureTopo();
    this.base = this.sim.snapshot();
    this.findDocks();
    this.b1?.onReframe();
    // vùng trong khung coi như đã khảo sát (thấy tận mắt)
    for (let ry = Math.floor(n.y0 / REGION); ry * REGION < n.y0 + n.H; ry++) for (let rx = Math.floor(n.x0 / REGION); rx * REGION < n.x0 + n.W; rx++) this.scouted.add(ry * this.gen.regions + rx);
    return true;
  }

  // ───────────── số liệu / lưu ─────────────

  stats(): WorldStatsMsg {
    const R = this.gen.regions;
    const deposits: DepView[] = [];
    const drillN = new Map<number, number>();
    for (const r of this.drills.values()) drillN.set(r.dep, (drillN.get(r.dep) ?? 0) + 1);
    for (const key of [...this.scouted].sort((a, b) => a - b))
      for (const d of this.gen.deposits(key % R, Math.floor(key / R))) {
        const s = this.deps.get(d.id);
        deposits.push({ id: d.id, x: d.x, y: d.y, rad: d.rad, item: d.item, drills: drillN.get(d.id) ?? 0, mined: s?.mined ?? 0, dry: !!s?.dry, est: estimate(this.cfg.seed, d, s?.samples ?? 0) });
      }
    const docks: DockView[] = this.docks.map((d) => ({
      label: d.label,
      x: this.frame.x0 + this.sim.ex[d.e],
      y: this.frame.y0 + this.sim.ey[d.e],
      got: Array.from(this.sim.got.subarray(d.e * ITEM_COUNT, d.e * ITEM_COUNT + ITEM_COUNT)),
    }));
    const ev = this.events;
    this.events = [];
    const income = this.income();
    return {
      t: "world",
      tick: this.tick,
      seed: this.cfg.seed,
      size: this.gen.size,
      preset: this.gen.preset.id,
      frame: { ...this.frame },
      framesMax: FRAME_MAX,
      credits: this.credits(),
      income,
      rewards: this.rewards,
      spent: this.spent,
      scouted: [...this.scouted].sort((a, b) => a - b),
      startRegion: this.gen.startRegion(),
      deposits,
      docks,
      ops: this.ops.map((o) => ({ ...o })),
      offers: this.offers(),
      boardEnds: (this.boardEpoch() + 1) * BOARD_PERIOD,
      active: this.active.map((a) => ({ ...a, wins: [...a.wins] })),
      done: this.done,
      failed: this.failed,
      tier: tierOf(this.done),
      chunks: touchedChunks(this.sim, this.frame).length,
      ev,
      b1: this.b1.view(),
    };
  }

  toSave(): WorldSave {
    const f = this.frame;
    return {
      v: 2,
      gen: WORLD_GEN_VERSION,
      seed: this.cfg.seed,
      size: this.gen.size,
      preset: this.gen.preset.id,
      frame: [f.x0, f.y0, f.W, f.H],
      spent: this.spent,
      rewards: this.rewards,
      scouted: [...this.scouted].sort((a, b) => a - b),
      deps: [...this.deps.entries()].sort((a, b) => a[0] - b[0]).map(([id, s]) => [id, s.mined, s.samples, s.stage, s.dry ? 1 : 0]),
      ops: this.ops.map((o) => [o.kind === "assay" ? 1 : 0, o.target, o.start, o.end, o.cost]),
      active: this.active.map((a) => ({ ...a, wins: [...a.wins] })),
      done: this.done,
      failed: this.failed,
      taken: [...this.taken].sort(),
      drills: [...this.drills.values()].sort((a, b) => a.e - b.e).map((r) => [r.e, r.cell, r.dep, r.last]),
      chunks: touchedChunks(this.sim, f),
      sim: stripTerrain(this.sim.snapshot()),
      at: Date.now(),
      b1: this.b1.save(),
      ...(this.b1o ? { b1o: this.b1o } : {}),
    };
  }
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** khung đầu: 128 × 128 (bội chunk) quanh bến A, trong thế giới — luồng chính dùng để đặt máy quay trước khi Worker dựng xong */
export function initialFrame(gen: WorldGen): Frame {
  const st = gen.start();
  const S = gen.size;
  // hộp bao bến A, bến B, mỏ cát / vỏ đầu (+ lề 6 ô) → khung 128 bội chunk chứa trọn
  const pts: [number, number][] = [st.dockA, st.dockB];
  for (const id of [st.sand, st.shell]) {
    const d = id >= 0 ? gen.depositById(id) : undefined;
    if (d) pts.push([d.x, d.y]);
  }
  const fit = (k: 0 | 1) => {
    const lo = Math.min(...pts.map((p) => p[k])) - 6;
    const hi = Math.max(...pts.map((p) => p[k])) + 6;
    let o = Math.floor(((lo + hi) / 2 - FRAME_INIT / 2) / CHUNK) * CHUNK;
    if (hi >= o + FRAME_INIT) o += CHUNK;
    if (lo < o) o -= CHUNK;
    return clamp(o, 0, S - FRAME_INIT);
  };
  return { x0: fit(0), y0: fit(1), W: FRAME_INIT, H: FRAME_INIT };
}

// ───────────── mã hoá bản lưu (chính tắc + CRC32, như save.ts) ─────────────

export const WORLD_SAVE_PREFIX = "MNW1.";

export function worldSaveBytes(s: WorldSave): Uint8Array {
  const body = canonEncode(s);
  const out = new Uint8Array(body.length + 4);
  out.set(body);
  const c = crc32(body);
  out[body.length] = c & 0xff;
  out[body.length + 1] = (c >>> 8) & 0xff;
  out[body.length + 2] = (c >>> 16) & 0xff;
  out[body.length + 3] = (c >>> 24) & 0xff;
  return out;
}

/** byte → bản lưu (kiểm CRC + hình thức; null = hỏng / phiên bản lạ). `frameMax`: trần khung chấp nhận (headless: cỡ thế giới) */
export function worldSaveFromBytes(b: Uint8Array, frameMax = FRAME_MAX): WorldSave | null {
  if (b.length < 5) return null;
  const body = b.subarray(0, b.length - 4);
  const want = (b[b.length - 4] | (b[b.length - 3] << 8) | (b[b.length - 2] << 16) | (b[b.length - 1] << 24)) >>> 0;
  if (crc32(body) !== want) return null;
  let o: unknown;
  try {
    o = canonDecode(body, { maxItems: 4_000_000 });
  } catch {
    return null;
  }
  const s = o as WorldSave;
  if (!s || typeof s !== "object" || (s.v !== 1 && s.v !== 2) || s.gen !== WORLD_GEN_VERSION || !PRESETS[s.preset]) return null;
  if (!Array.isArray(s.frame) || s.frame.length !== 4 || !s.sim || typeof s.sim !== "object" || s.sim.v !== 2) return null;
  const [x0, y0, W, H] = s.frame;
  if (![x0, y0, W, H].every((v) => Number.isInteger(v) && v >= 0) || W > frameMax || H > frameMax || W % CHUNK || H % CHUNK) return null;
  if (x0 + W > s.size || y0 + H > s.size) return null;
  return s;
}
export const exportWorldSave = (s: WorldSave) => WORLD_SAVE_PREFIX + b64url(worldSaveBytes(s));
export function importWorldSave(text: string): WorldSave | null {
  const t = text.trim();
  if (!t.startsWith(WORLD_SAVE_PREFIX) || t.length > 24 * 1024 * 1024) return null;
  const b = unb64url(t.slice(WORLD_SAVE_PREFIX.length));
  return b ? worldSaveFromBytes(b) : null;
}

/** lõi gợi ý cho bản lưu đầu: tên món (UI) */
export const ITEM_SAND = ITEM.SAND;
