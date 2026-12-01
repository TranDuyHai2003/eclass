/**
 * Lõi mô phỏng nhà máy tất định (docs/ai-reviews/factory-map/PLAN.md §2 và §8 — giai đoạn 1).
 *
 * Hướng dữ liệu: mảng kiểu số theo thực thể (SoA), lưới ô → id thực thể. Không import three / React / DOM.
 *  • Băng tải KHÔNG mô phỏng từng món: các ô băng nối liền được gộp thành ĐOẠN (transport line). Mỗi đoạn giữ hàng đợi vòng
 *    các món theo thứ tự từ đầu ra, lưu KHOẢNG CÁCH tới món phía trước (gap) thay vì vị trí → dòng chạy tự do chỉ sửa 1 số / tick,
 *    hàng dồn (đã nén) không phải duyệt lại nhờ "tiền tố nén" (prefix).
 *  • Đoạn có KHOÁ thứ tự chính tắc = ô đầu (vòng kín: N + ô nhỏ nhất). Pha đoạn chạy theo khoá tăng dần, không theo id → dựng lại
 *    cấu trúc TĂNG DẦN (topo.ts: chỉ các đoạn chạm ô đổi) cho kết quả giống hệt dựng lại toàn bộ.
 *  • Ngủ / đánh thức: thực thể không làm được gì (thiếu nguyên liệu, đầu ra đầy) thì ngủ; đăng ký "chờ ô" ở ô đích, ô đích có
 *    chỗ thì đánh thức. Tay gắp chờ "có món" ở ô lấy (pickWait). Hẹn giờ cho máy / tay / nguồn / lịch.
 *  • Thứ tự tick: việc dồn → lệnh lịch màn → lệnh người chơi → dựng lại cấu trúc (nếu đổi) → điện + epoch → hẹn giờ → pha THỰC THỂ
 *    (id tăng) → pha ĐOẠN (khoá tăng). Đánh thức trong pha: lớn hơn cái đang xử lý → chạy ngay tick này, còn lại → tick sau. Nhờ vậy
 *    chế độ noSleep (xử lý mọi thứ mỗi tick) cho kết quả GIỐNG HỆT chế độ ngủ (test so băm từng tick) — ngủ chỉ là tối ưu.
 *  • Bộ luật 1 = đúng thuật toán giai đoạn 0 (fixture vàng tests/world/fixtures/factory/rs1-*.json). Bộ luật 2 thêm các cơ chế §1
 *    của RESEARCH_PHASE1_CODEX.md: tay gắp (inserter.ts), hầm / cầu (crossing.ts), điện (power.ts), bộ chia ưu tiên / lọc, nguồn xung,
 *    bến theo vé, công thức hai đầu vào, đồng sản phẩm, băng nhanh, địa hình (cao độ, nước, cấm khoan, cạnh dốc).
 *  • Lệnh xây có tick; nhật ký lệnh + trạng thái đầu = phát lại cho cùng băm; ảnh chụp JSON (v1 đọc được, v2 đầy đủ).
 */
import {
  BELT_SPEED,
  BELT_SPEEDS,
  CHEST_CAP,
  DX,
  DY,
  GAP,
  INS,
  INS_REACH,
  INS_ST,
  IN_MULT,
  LAT_MAX,
  LAUNCH_SPEC,
  MB,
  N_REASON,
  REASON,
  TKEY,
  ITEM_COUNT,
  ITEM_COUNT_V1,
  ITEM_COUNT_V2,
  KIND,
  KINDS_V1,
  OUT_CAP,
  PAIR_MAX,
  POWER_Q,
  RECIPES,
  SPLIT_MODE,
  SUB,
  TER,
  isBeltLike,
  isPairKind,
  isFluidCell,
  isFluidItem,
  isFluidKind,
  isRs3Kind,
  isRs4Kind,
  isRs5Kind,
  outCapOf,
  opposite,
  sourceGap,
  type Dir,
  type Kind,
} from "./defs";
import { rebuildTopo, canonTopo } from "./topo";
import { insPickCell, insDropCell, runInserter, tryPushToInserter, insReady } from "./inserter";
import { updatePower } from "./power";
import { checkPair, pairCells } from "./crossing";
import { entPorts, type PortInfo } from "./ports";
import { Rs4, bargeAt, bargeCreated, laneRemoved, rs4Hash, rs4Load, rs4Snap, rs4Tick, type Rs4Snap } from "./rs4";
import { Rs5, launchOffer, rs5Hash, rs5Load, rs5Ready, rs5Removed, rs5Snap, rs5Tick, type Rs5Opts, type Rs5Snap } from "./rs5";
import { Rs3, fluidPut, fluidRemoved, fluidRoom, fluidTake, rebuildFluid, rs3Hash, rs3Load, rs3Snap, rs3Tick, type Rs3Snap, type Tide } from "./rs3";
import { PAGE_MARGIN, PageDir, flatTerrain, type PagedOptions, type TerrainBlock, type TerrainSource } from "./paged";

/**
 * Lệnh xây / điều độ. Nguồn: p0 = loại món, p1 = tốc độ (món / GIỜ), p2 = lịch xung + 1. Máy: p0 = công thức. Kho: p0 = sức chứa.
 * Bến: p0 = món nhận (0 = mọi món), p1 = nhãn (0 = A, 1 = B…), p2 = lịch vé + 1. Tay gắp: p0 = biến thể, p1 = món lọc.
 * Bộ chia: p0 = chế độ, p1 = cấu hình. Băng: p0 = bậc tốc độ. Nguồn điện: p0 = watt.
 * "param" là lệnh của MÀN (đổi tốc độ nguồn khi thử biến thể, lịch gió) — bỏ qua khoá. "config" là lệnh của NGƯỜI CHƠI (bộ lọc tay,
 * chế độ bộ chia) — tôn trọng khoá. "pair" đặt NGUYÊN TỬ cả hai miệng hầm / cầu (miệng vào ở (x, y), miệng ra ở (x, y) + len·dir).
 */
export type Command =
  | { k: "place"; x: number; y: number; kind: Kind; dir: Dir; p0?: number; p1?: number; p2?: number; locked?: boolean }
  | { k: "remove"; x: number; y: number }
  | { k: "rotate"; x: number; y: number; dir?: Dir }
  | { k: "param"; x: number; y: number; p0?: number; p1?: number; p2?: number }
  | { k: "config"; x: number; y: number; p0?: number; p1?: number }
  | { k: "pair"; x: number; y: number; kind: Kind; dir: Dir; len: number; locked?: boolean }
  /** `atomic`: áp TẤT CẢ hoặc KHÔNG lệnh nào (blueprint, hoàn tác co-op) — kiểm thử trên bản sao bố cục trước khi áp thật */
  | { k: "batch"; cmds: Command[]; atomic?: boolean };

export type CmdError =
  | "bounds"
  | "water"
  | "occupied"
  | "locked"
  | "empty"
  | "limit"
  /** loại / lệnh không có trong bộ luật này */
  | "ruleset"
  /** tham số không hợp lệ (công thức, biến thể, chế độ…) */
  | "param"
  /** chân tay gắp / hai đầu không cùng cao độ; miệng hầm lệch cao độ; cầu chênh quá một bậc */
  | "height"
  /** khoảng cách hai miệng ngoài [2, 6] */
  | "range"
  /** nền giữa hầm là nước / cấm khoan / thấp hơn miệng */
  | "terrain"
  /** cầu không vượt được (không có ô nước / thấp hơn mặt cầu) hoặc ô dưới cầu không đủ khoảng trống */
  | "clearance"
  /** hai hầm cùng trục chồng dải ngầm / hai cầu giao nhau */
  | "cross"
  /** thao tác không hợp lệ với một miệng cặp (xoay, đặt lẻ) */
  | "pair"
  /** ô "ổ chỉ nhận tay" (TER.SLOT): chỉ đặt được tay gắp */
  | "slot"
  /** bộ luật 4: ô luồng / bến / đèn / sà lan chỉ đặt trên NƯỚC */
  | "dry"
  /** bộ luật 4: có sà lan đang đứng / đi vào ô luồng này — chờ nó đi qua rồi gỡ */
  | "busy";
export interface CmdResult {
  ok: boolean;
  /** số thao tác con đã áp dụng (batch) */
  applied: number;
  err?: CmdError;
  /** batch nguyên tử bị từ chối: chỉ số lệnh con gây lỗi đầu tiên */
  at?: number;
}
export interface LogEntry {
  tick: number;
  cmd: Command;
}

/** khoá công cụ (giới hạn số lượng theo màn) */
export type ToolKey =
  | "belt"
  | "split"
  | "press"
  | "assemble"
  | "chest"
  | "source"
  | "sink"
  | "fastBelt"
  | "seal"
  | "crack"
  | "inserter"
  | "filterInserter"
  | "longInserter"
  | "tunnel"
  | "bridge"
  | "pole"
  | "gen"
  // ── bộ luật 3 ──
  | "pipe"
  | "pump"
  | "tank"
  | "valve"
  | "sensor"
  | "gate"
  | "kiln"
  | "dryAir"
  | "dryHot"
  | "burner"
  | "recycle"
  // ── bộ luật 4 ──
  | "lane"
  | "oneway"
  | "dockLoad"
  | "dockUnload"
  | "signal"
  | "chain"
  | "barge"
  // ── bộ luật 5 ──
  | "launch"
  | "launchBig"
  | "catch";
const MACHINE_KEYS: ToolKey[] = ["press", "assemble", "seal", "crack", "kiln", "dryAir", "dryHot", "burner", "recycle"];
export function toolKey(kind: number, p0: number): ToolKey {
  switch (kind) {
    case KIND.BELT:
      return p0 === 1 ? "fastBelt" : "belt";
    case KIND.SPLIT:
      return "split";
    case KIND.MACHINE:
      return MACHINE_KEYS[p0] ?? "press";
    case KIND.CHEST:
      return "chest";
    case KIND.PIPE:
      return "pipe";
    case KIND.PUMP:
      return "pump";
    case KIND.TANK:
      return "tank";
    case KIND.VALVE:
      return "valve";
    case KIND.SENSOR:
      return "sensor";
    case KIND.GATE:
      return "gate";
    case KIND.SOURCE:
      return "source";
    case KIND.INSERTER:
      return p0 === INS.LONG ? "longInserter" : p0 === INS.FILTER ? "filterInserter" : "inserter";
    case KIND.TUNNEL:
      return "tunnel";
    case KIND.BRIDGE:
      return "bridge";
    case KIND.POLE:
      return "pole";
    case KIND.GEN:
      return "gen";
    case KIND.LANE:
      return p0 === 1 ? "oneway" : "lane";
    case KIND.DOCK:
      return p0 === 1 ? "dockUnload" : "dockLoad";
    case KIND.SIGNAL:
      return p0 === 1 ? "chain" : "signal";
    case KIND.BARGE:
      return "barge";
    case KIND.LAUNCH:
      return p0 ? "launchBig" : "launch";
    case KIND.CATCH:
      return "catch";
  }
  return "sink";
}

/** trạng thái hiển thị của thực thể */
export const ST = { IDLE: 0, WORK: 1, BLOCKED: 2 } as const;
export { REASON, N_REASON, TKEY, MB, LAT_MAX };

/** lịch tuyệt đối theo tick (nguồn xung / bến theo vé): sự kiện ở các tick có (tick mod period) ∈ phases */
export interface Schedule {
  period: number;
  phases: number[];
}

export interface SimOptions {
  /** xử lý mọi thực thể / đoạn mỗi tick (đối chứng cho test ngủ / đánh thức) */
  noSleep?: boolean;
  /** 1 = giai đoạn 0 (mặc định, màn 1–3), 2 = giai đoạn 1 */
  ruleset?: 1 | 2;
  /** bộ luật 2: bật lưới điện (cột, vùng cấp, brownout). Tắt = máy luôn đủ điện ("cấp sẵn theo kịch bản" màn 4–8) */
  gridPower?: boolean;
  /** bộ luật 2: truy dấu tick xuất phát của từng món (độ trễ đầu–cuối) — bật khi chấm; KHÔNG đổi băm */
  trace?: boolean;
  /** debug: sau mỗi lần dựng lại tăng dần, dựng lại toàn bộ trên bản sao và so — lệch thì ném lỗi */
  checkTopo?: boolean;
  /**
   * Lưới THEO TRANG (paged.ts — B2): mảng theo ô chỉ cấp cho trang 32 × 32 quanh công trình → W × H tới 4 096² (bộ nhớ tỉ lệ vùng đã
   * xây). Địa hình = `terrain` (hàm của toạ độ) + lệnh sửa địa hình đã ghi. Hành vi + băm (trừ phần địa hình) y hệt lưới đặc.
   */
  paged?: PagedOptions;
  /**
   * BỘ LUẬT 3 (cờ trên bộ luật 2 — Giai đoạn 2 · B3, rs3.ts): ống / bơm / bể / van, cửa lấy nước theo triều, máy mẻ / nhiệt / lưu chất,
   * mạch logic. Tắt (mặc định) = bộ luật 2 nguyên vẹn (băm, ảnh chụp, fixture vàng không đổi); loại / công thức rs3 bị từ chối "ruleset".
   */
  rs3?: boolean;
  /** bộ luật 3: lịch triều (cửa lấy nước) */
  tide?: Tide;
  /**
   * BỘ LUẬT 4 (cờ trên bộ luật 2 — Giai đoạn 2 · B4, rs4.ts): đường thuỷ — luồng, bến sà lan, đèn khối / xích, sà lan. Tắt (mặc định) =
   * bộ luật 2 / 3 nguyên vẹn (băm, ảnh chụp, fixture vàng không đổi); loại rs4 bị từ chối "ruleset".
   */
  rs4?: boolean;
  /**
   * BỘ LUẬT 5 (cờ trên bộ luật 2 — Giai đoạn 3 · B5, rs5.ts): Trạm Kinh Tuyến — cửa phóng theo cửa sổ, bệ đón, bão từ theo kịch bản
   * (`faults`). Tắt (mặc định) = bộ luật 2 / 3 / 4 nguyên vẹn (băm, ảnh chụp, fixture vàng không đổi); loại rs5 bị từ chối "ruleset".
   */
  rs5?: boolean | Rs5Opts;
}

/**
 * Phần mở rộng của lõi (A3 · hộp kính khoa học — lib/world/factory/science/lab.ts): chạy CUỐI mỗi tick, chỉ đọc trạng thái lõi đã chốt
 * và bước các mô hình khoa học của chính nó. Không gắn (mặc định) = lõi y hệt bộ luật 1 / 2 (băm, ảnh chụp, fixture vàng không đổi).
 * Gắn vào → băm trộn thêm `hash()` của phần mở rộng; ảnh chụp mang `sci` (bên science tự khôi phục khi gắn lại).
 */
export interface SimExt {
  afterTick(sim: FactorySim): void;
  hash(): number;
  snap(): unknown;
}

/** ảnh chụp trạng thái (JSON) — đủ để tiếp tục mô phỏng y hệt. v1 = giai đoạn 0 (vẫn đọc được). */
export interface Snapshot {
  v: 1 | 2;
  W: number;
  H: number;
  tick: number;
  land: number[];
  maxId: number;
  free: number[];
  /** v1: 15 trường / thực thể; v2: ENT_FIELDS_V2 */
  ents: number[];
  /** v1: [id, món[]]; v2: [id, món[], tick xuất phát[]] */
  chests: [number, number[], number[]?][];
  got: [number, number[]][];
  /** món trên băng: ô neo, quãng còn lại tới mép ra của ô neo, loại (v2: + tick xuất phát) */
  items: number[];
  lost: number;
  limits: Partial<Record<ToolKey, number>>;
  /** con trỏ luân phiên của chỗ gộp: [ô, cổng ưu tiên kế tiếp] */
  rr: [number, number][];
  // ── v2 ──
  ruleset?: 1 | 2;
  gridPower?: boolean;
  trace?: boolean;
  height?: number[];
  tflags?: number[];
  ramp?: number[];
  scheds?: Schedule[];
  /** lệnh lịch màn còn chờ [tick, lệnh] */
  script?: LogEntry[];
  energy?: [number, number, number];
  latFrom?: number;
  latTo?: number;
  /** bộ đếm lý do: [id, lý do, từ tick, 5 × số tick] */
  reasons?: number[];
  /** tick xuất phát trong máy: [id, 13 số] */
  mborn?: number[];
  /** histogram độ trễ bến: [id, số cặp, (ô, đếm)…] */
  lat?: number[];
  /** bộ đếm dòng: [đã nhả, đã trừ, đã sinh, đã giao] */
  flow?: [number, number, number, number];
  /** phần mở rộng khoa học (SimExt.snap) — chỉ có khi đã gắn */
  sci?: unknown;
  /** bộ luật 3: lưu chất, lò, mạch logic, triều (chỉ có khi cờ rs3) */
  rs3?: Rs3Snap;
  /** bộ luật 4: sà lan, khoá khối, số liệu đường thuỷ (chỉ có khi cờ rs4) */
  rs4?: Rs4Snap;
  /** bộ luật 5: phễu, bệ đón, khoang đang bay, tuỳ chọn bão (chỉ có khi cờ rs5) */
  rs5?: Rs5Snap;
  /**
   * lưới theo trang (B2): land / height / tflags / ramp để trống; địa hình = nguồn của bên gọi + `terr` (lệnh sửa địa hình đã ghi:
   * [ô logic, land | cao độ << 8 | cờ << 16 | dốc << 24]…, ô tăng dần). Không mang danh sách trang (trang là bộ đệm).
   */
  paged?: { bits: number; terr: number[] };
}

const ENT_FIELDS = 15;
export const ENT_FIELDS_V2 = 26;
const NO_CELL = -1;

export function grow<T extends Int32Array | Uint8Array | Int16Array | Float64Array | Int8Array>(a: T, n: number): T {
  if (a.length >= n) return a;
  const b = new (a.constructor as new (n: number) => T)(Math.max(n, a.length * 2, 16));
  b.set(a);
  return b;
}

/** hàng đợi ưu tiên số nguyên nhỏ nhất trước */
export class MinHeap {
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
/** hàng đợi hẹn giờ (khoá số thực chính xác, mảng Float64 không cấp phát mỗi lần đẩy) */
export class TimerHeap {
  a = new Float64Array(64);
  n = 0;
  push(v: number) {
    if (this.n >= this.a.length) this.a = grow(this.a, this.n + 1);
    const a = this.a;
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p] <= v) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = v;
  }
  peek() {
    return this.n ? this.a[0] : Infinity;
  }
  pop(): number {
    const a = this.a;
    const top = a[0];
    const last = a[--this.n];
    const n = this.n;
    if (n) {
      let i = 0;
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

/** danh sách chờ theo ô bằng danh sách liên kết trong mảng kiểu số (không cấp phát mảng mỗi lần chờ) */
export class CellWaiters {
  head: Int32Array;
  val = new Int32Array(256);
  next = new Int32Array(256);
  private freeTop = -1;
  private top = 0;
  constructor(n: number) {
    this.head = new Int32Array(n).fill(-1);
  }
  has(c: number) {
    return this.head[c] >= 0;
  }
  add(c: number, h: number) {
    // khử trùng lặp (danh sách mỗi ô thường 1–4 phần tử) → không phình khi một kẻ chờ bị đánh thức đường khác rồi chờ lại
    for (let i = this.head[c]; i >= 0; i = this.next[i]) if (this.val[i] === h) return;
    let i = this.freeTop;
    if (i >= 0) this.freeTop = this.next[i];
    else {
      i = this.top++;
      if (i >= this.val.length) {
        this.val = grow(this.val, i + 1);
        this.next = grow(this.next, i + 1);
      }
    }
    this.val[i] = h;
    this.next[i] = this.head[c];
    this.head[c] = i;
  }
  /** lấy cả danh sách của ô c ra (trả nút đầu, −1 nếu rỗng); gọi `release` cho từng nút sau khi đọc */
  take(c: number) {
    const h = this.head[c];
    this.head[c] = -1;
    return h;
  }
  release(i: number) {
    const n = this.next[i];
    this.next[i] = this.freeTop;
    this.freeTop = i;
    return n;
  }
  clear() {
    this.head.fill(-1);
    this.freeTop = -1;
    this.top = 0;
  }
  /** lưới theo trang: nới mảng đầu danh sách (ô mới = rỗng) */
  growTo(n: number) {
    if (this.head.length >= n) return;
    const h = new Int32Array(n).fill(-1);
    h.set(this.head);
    this.head = h;
  }
}

/** hàng đợi vòng của kho (FIFO) */
export interface ChestQ {
  item: Uint8Array;
  born: Int32Array;
  head: number;
  n: number;
}

export class FactorySim {
  readonly W: number;
  readonly H: number;
  /** số ô */
  readonly N: number;
  readonly noSleep: boolean;
  readonly ruleset: 1 | 2;
  /** bộ luật 3 (cờ trên bộ luật 2) — `x3` khác null */
  readonly rs3: boolean;
  /** trạng thái bộ luật 3 (lưu chất, lò, logic) — null ở bộ luật 1 / 2 */
  x3: Rs3 | null = null;
  /** bộ luật 4 (cờ trên bộ luật 2) — `x4` khác null */
  readonly rs4: boolean;
  /** trạng thái bộ luật 4 (đường thuỷ) — null ở bộ luật 1 / 2 / 3 */
  x4: Rs4 | null = null;
  /** bộ luật 5 (cờ trên bộ luật 2) — `x5` khác null */
  readonly rs5: boolean;
  /** trạng thái bộ luật 5 (cửa phóng, bệ đón, khoang bay) — null khi tắt */
  x5: Rs5 | null = null;
  readonly trace: boolean;
  readonly checkTopo: boolean;
  gridPower: boolean;
  tick = 0;
  /**
   * MẢNG THEO Ô: chỉ số = `at(c)` (c = ô logic y · W + x). Lưới đặc: at(c) = c. Lưới theo trang (`pg`): chỉ số lưu trong trang đã cấp —
   * mảng có thể được CẤP LẠI (lớn hơn) khi cấp trang mới, đừng giữ tham chiếu mảng qua một lệnh / tick.
   * 1 = xây được
   */
  land: Uint8Array;
  /** địa hình (bộ luật 2): cao độ bậc, cờ (TER), cạnh dốc (bit hướng) */
  height: Uint8Array;
  tflags: Uint8Array;
  ramp: Uint8Array;
  /** bit d: món được đi từ ô này sang ô kề theo hướng d (cùng cao độ, hoặc cạnh dốc chênh 1) — suy từ địa hình */
  edge: Uint8Array;
  /** chiếm chỗ ngầm theo trục (bit 0 Đông–Tây, bit 1 Bắc–Nam) / cao độ mặt cầu phía trên ô (−1 = không có cầu) */
  under: Uint8Array;
  deck: Int8Array;
  /** ô → id thực thể (−1 trống) */
  cell: Int32Array;
  /** lưới theo trang (null = lưới đặc W × H) */
  pg: PageDir | null = null;
  /** lưới theo trang: nguồn địa hình + lệnh sửa địa hình đã ghi (ô logic → land | h << 8 | cờ << 16 | dốc << 24) */
  terrSrc: TerrainSource = flatTerrain;
  terr = new Map<number, number>();
  readonly pagedOpts: PagedOptions | null = null;
  limits: Partial<Record<ToolKey, number>> = {};
  /** số món bị mất (gỡ băng / máy đang chứa hàng / tay đang mang / thu hồi khi gỡ cặp) */
  lost = 0;
  /** số lần dựng lại cấu trúc băng */
  rebuilds = 0;
  /** bộ đếm dòng toàn xưởng (bảo toàn): món nguồn đã nhả / nguyên liệu máy đã trừ / thành phẩm máy đã ra / món bến đã nhận */
  nCreated = 0;
  nConsumed = 0;
  nProduced = 0;
  nDelivered = 0;
  /** lịch tuyệt đối (nguồn xung / bến theo vé) — dữ liệu màn */
  scheds: Schedule[] = [];
  /** bảng tra "tick mod period → còn bao nhiêu tick tới sự kiện kế (0 = đúng sự kiện)" của từng lịch */
  schedNext: Int32Array[] = [];
  /** lệnh lịch màn (vd. gió đổi 80 → 40 W), áp dụng đầu tick — KHÔNG ghi nhật ký người chơi (là một phần trạng thái đầu) */
  script: LogEntry[] = [];
  private scriptAt = 0;

  // ── thực thể (SoA) ──
  maxId = 0;
  free: number[] = [];
  kind = new Uint8Array(64);
  dir = new Uint8Array(64);
  ex = new Int16Array(64);
  ey = new Int16Array(64);
  p0 = new Int32Array(64);
  p1 = new Int32Array(64);
  p2 = new Int32Array(64);
  locked = new Uint8Array(64);
  bufA = new Int32Array(64);
  bufB = new Int32Array(64);
  outN = new Int32Array(64);
  /** đồng sản phẩm (đầu ra phụ, bên phải) */
  outB = new Int32Array(64);
  /** tick xong mẻ / tick nguồn tới hạn / tick tay quay xong / tick sự kiện lịch kế; −1 rảnh; −2 mẻ đang dừng vì mất điện */
  finish = new Int32Array(64);
  rr = new Uint8Array(64);
  /** món đang giữ (bộ chia / tay gắp) */
  held = new Uint8Array(64);
  /** mẻ đã xong (máy) / món đã nhả (nguồn) / món đã nhận (bến) / lần chia (bộ chia) / lần thả (tay) — tích luỹ */
  crafts = new Int32Array(64);
  /** tay gắp: trạng thái INS_ST */
  iSt = new Uint8Array(64);
  /** tay gắp: hình học hợp lệ (ô trung gian của tay dài trống / băng) — tính khi dựng cấu trúc */
  insValid = new Uint8Array(64);
  /** máy (bộ luật 2): công còn lại của mẻ (đơn vị = tick · Q), tick đã hạch toán tới, tỷ lệ cấp đang dùng s ∈ [0, Q] */
  wRem = new Int32Array(64);
  wLast = new Int32Array(64);
  wRate = new Int32Array(64);
  /** thành phần điện của máy / cột / nguồn (−1 = không nối) */
  comp = new Int32Array(64);
  /** nguồn xung: lần phát hụt; bến theo vé: vé trống */
  cnt2 = new Int32Array(64);
  /** bến theo vé: tick vé gần nhất đã tới / tick vé gần nhất đã dùng */
  tkPrev = new Int32Array(64);
  tkLast = new Int32Array(64);
  /** tick xuất phát của món đang giữ (bộ chia / tay) */
  heldBorn = new Int32Array(64);
  /** nguồn: tick phát món đầu; bến: tick nhận món đầu (−1 chưa có) */
  firstAt = new Int32Array(64);
  /** bộ đếm lý do (máy / tay): lý do hiện tại, từ tick, số tick tích luỹ theo lý do (Float64, mỗi thực thể N_REASON ô) */
  reason = new Uint8Array(64);
  since = new Int32Array(64);
  racc = new Float64Array(64 * N_REASON);
  /** tick xuất phát của nguyên liệu / thành phẩm trong máy (chỉ khi trace) */
  mBorn = new Int32Array(64 * MB);
  /** bến: số món nhận theo loại (id · ITEM_COUNT + loại) */
  got = new Int32Array(64 * ITEM_COUNT);
  chest = new Map<number, ChestQ>();
  /** histogram độ trễ của bến (trace) */
  lat = new Map<number, Int32Array>();
  /** chỉ ghi độ trễ cho món xuất phát trong [latFrom, latTo) (nhóm đo của bản chấm) */
  latFrom = 0;
  latTo = 2147483647;

  // ── đoạn băng (topo.ts dựng / dựng lại tăng dần) ──
  /** số id đoạn đã cấp (id < segN; id trống có segAlive = 0) */
  segN = 0;
  segFree: number[] = [];
  segOf: Int32Array;
  /** chỉ số ô trong đoạn (0 = đầu vào) */
  segIdx: Int32Array;
  /** hướng món đi VÀO ô (khác hướng băng = ô cua) */
  entry: Uint8Array;
  /** ô đầu đoạn: mặt nạ cổng vào (bộ luật 1: bit = hướng đi; bộ luật 2: bit = hướng·2 + (tay dài)) — ≥ 2 bit = chỗ gộp */
  headIn: Uint8Array;
  /** chỗ gộp: cổng được ưu tiên kế tiếp (luân phiên kiểu khoá kéo) — giữ theo ô qua các lần dựng lại */
  headRr: Uint8Array;
  /** phân loại ô (topo.ts): nối tiếp ô trước trong cùng đoạn / ô trước / ô lấy của tay gắp (ép làm đuôi đoạn) */
  isCont: Uint8Array;
  pred: Int32Array;
  tailF: Uint8Array;
  /** khoá đoạn → id (−1) */
  segAtKey: Int32Array;
  segKey = new Int32Array(0);
  segAlive = new Uint8Array(0);
  segStart = new Int32Array(0);
  segTiles = new Int32Array(0);
  /** ô của từng đoạn theo thứ tự từ đầu vào; ô ẩn trong lòng hầm / cầu mã hoá −(ô + 1) */
  tileList = new Int32Array(0);
  tileTop = 0;
  tileGarbage = 0;
  segOut = new Int32Array(0);
  segLen = new Int32Array(0);
  segSpd = new Int32Array(0);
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
  /**
   * chỉ số LƯU tính sẵn khi dựng đoạn (lưới theo trang: tránh dịch ô logic → ô lưu trong vòng nóng; lưới đặc: = chỉ số logic):
   * ô đầu, ô cuối (đuôi — luôn là ô thật), ô đích (−1 nếu không có), khoá trong segAtKey
   */
  segHS = new Int32Array(0);
  segLS = new Int32Array(0);
  segOS = new Int32Array(0);
  segKX = new Int32Array(0);
  rbTop = 0;
  rbGarbage = 0;
  gap = new Int32Array(0);
  itm = new Uint8Array(0);
  mv = new Uint8Array(0);
  born = new Int32Array(0);

  // ── dựng lại cấu trúc ──
  topoDirty = true;
  /** dựng lại toàn bộ ở lần tới (lần đầu, nạp ảnh chụp) */
  topoFull = true;
  dirtyList: number[] = [];
  dirtyMark: Uint8Array;
  /** món chờ đặt vào đoạn mới ở lần dựng lại kế (nạp ảnh chụp) */
  pendingItems: number[] | null = null;
  powDirty = true;

  // ── điện (power.ts) ──
  compN = 0;
  compS = new Int32Array(0);
  compD = new Int32Array(0);
  compRate = new Int32Array(0);
  compPoles = new Int32Array(0);
  compUsers = new Int32Array(0);
  compGens = new Int32Array(0);
  /** năng lượng: Σ D·s tích luỹ (J = giá trị / (Q · TPS)), tick đã hạch toán tới, Σ D·s hiện tại */
  energyAcc = 0;
  energyLast = 0;
  energyDs = 0;

  // ── lập lịch ──
  phase = 0;
  curE = -1;
  curK = -1;
  eHeap = new MinHeap();
  sHeap = new MinHeap();
  /**
   * khoá đoạn được đánh thức TRƯỚC pha đoạn (việc dồn, hẹn giờ, pha thực thể): gom mảng rồi SẮP một lần (sắp mảng kiểu số) thay vì đẩy
   * vào đống từng cái; pha đoạn trộn mảng đã sắp với đống (chỉ chứa khoá đánh thức trong pha, > khoá đang chạy) → cùng thứ tự khoá.
   */
  sBatch = new Int32Array(64);
  sBatchN = 0;
  eInCur = new Uint8Array(64);
  sInCurK: Uint8Array;
  eNext: number[] = [];
  sNext: number[] = [];
  eInNext = new Uint8Array(64);
  sInNextK: Uint8Array;
  timers = new TimerHeap();
  /** chờ "ô có chỗ" (h ≥ 0: thực thể, h < 0: đoạn có khoá −h − 1) */
  waiters: CellWaiters;
  /** chờ "ô có món" (tay gắp ở ô lấy) */
  pickWaiters: CellWaiters;
  private pending: Command[] = [];
  /** nhật ký lệnh đã áp dụng (phát lại) */
  readonly log: LogEntry[] = [];
  /** kết quả lệnh của tick vừa chạy */
  lastResults: CmdResult[] = [];
  /** số thực thể / đoạn đã xử lý ở tick vừa chạy (đo hiệu quả ngủ) */
  workE = 0;
  workS = 0;
  /** thời gian dựng lại cấu trúc gần nhất (ms) và số ô / đoạn đã dựng lại */
  topoMs = 0;
  topoCells = 0;
  topoSegs = 0;
  /** phần mở rộng khoa học (null = không gắn — hành vi bộ luật 1 / 2 nguyên vẹn) */
  ext: SimExt | null = null;

  constructor(W: number, H: number, opts: SimOptions = {}) {
    this.W = W;
    this.H = H;
    const N = W * H;
    this.N = N;
    this.noSleep = !!opts.noSleep;
    this.ruleset = opts.ruleset ?? 1;
    this.rs3 = this.ruleset === 2 && !!opts.rs3;
    if (this.rs3) {
      this.x3 = new Rs3();
      if (opts.tide) this.x3.tide = { period: opts.tide.period, levels: [...opts.tide.levels] };
    }
    this.rs4 = this.ruleset === 2 && !!opts.rs4;
    if (this.rs4) this.x4 = new Rs4();
    this.rs5 = this.ruleset === 2 && !!opts.rs5;
    if (this.rs5) this.x5 = new Rs5(opts.rs5);
    this.trace = this.ruleset === 2 && !!opts.trace;
    this.gridPower = this.ruleset === 2 && !!opts.gridPower;
    this.checkTopo = !!opts.checkTopo;
    if (opts.paged) {
      // lưới theo trang: khe 0 = trang rỗng chỉ đọc (không xây được, không cạnh, không công trình); trang thật cấp khi cần
      const pg = new PageDir(W, H, opts.paged.bits ?? 5);
      this.pg = pg;
      this.pagedOpts = { ...opts.paged };
      if (opts.paged.terrain) this.terrSrc = opts.paged.terrain;
      const A = pg.area;
      this.land = new Uint8Array(A);
      this.height = new Uint8Array(A);
      this.tflags = new Uint8Array(A);
      this.ramp = new Uint8Array(A);
      this.edge = new Uint8Array(A);
      this.under = new Uint8Array(A);
      this.deck = new Int8Array(A).fill(-1);
      this.cell = new Int32Array(A).fill(-1);
      this.segOf = new Int32Array(A).fill(-1);
      this.segIdx = new Int32Array(A);
      this.entry = new Uint8Array(A);
      this.headIn = new Uint8Array(A);
      this.headRr = new Uint8Array(A);
      this.isCont = new Uint8Array(A);
      this.pred = new Int32Array(A).fill(-1);
      this.tailF = new Uint8Array(A);
      this.segAtKey = new Int32Array(2 * A).fill(-1);
      this.sInCurK = new Uint8Array(2 * A);
      this.sInNextK = new Uint8Array(2 * A);
      this.dirtyMark = new Uint8Array(A);
      this.waiters = new CellWaiters(A);
      this.pickWaiters = new CellWaiters(A);
      if (opts.paged.all) {
        const n = pg.PW * pg.PH;
        for (let i = 0; i < n; i++) this.allocPage(opts.paged.reverse ? n - 1 - i : i);
      }
      return;
    }
    this.land = new Uint8Array(N).fill(1);
    this.height = new Uint8Array(N);
    this.tflags = new Uint8Array(N);
    this.ramp = new Uint8Array(N);
    this.edge = new Uint8Array(N).fill(15);
    this.under = new Uint8Array(N);
    this.deck = new Int8Array(N).fill(-1);
    this.cell = new Int32Array(N).fill(-1);
    this.segOf = new Int32Array(N).fill(-1);
    this.segIdx = new Int32Array(N);
    this.entry = new Uint8Array(N);
    this.headIn = new Uint8Array(N);
    this.headRr = new Uint8Array(N);
    this.isCont = new Uint8Array(N);
    this.pred = new Int32Array(N).fill(-1);
    this.tailF = new Uint8Array(N);
    this.segAtKey = new Int32Array(2 * N).fill(-1);
    this.sInCurK = new Uint8Array(2 * N);
    this.sInNextK = new Uint8Array(2 * N);
    this.dirtyMark = new Uint8Array(N);
    this.waiters = new CellWaiters(N);
    this.pickWaiters = new CellWaiters(N);
  }

  // ───────────── lưới theo trang ─────────────

  /** chỉ số LƯU của ô logic c trong các mảng theo ô (lưới đặc: chính c) */
  at(c: number): number {
    return this.pg === null ? c : this.pg.at(c);
  }
  /** chỉ số lưu của khoá đoạn k (đầu đoạn: k < N; vòng kín: N + ô) trong segAtKey / sInCurK / sInNextK */
  kx(k: number): number {
    const pg = this.pg;
    if (pg === null) return k;
    return k < this.N ? 2 * pg.at(k) : 2 * pg.at(k - this.N) + 1;
  }
  /**
   * Địa hình THẬT của ô logic c: [land, height, tflags, ramp] — mã ngoài lõi đọc địa hình qua đây (lưới theo trang: cấp trang chứa ô
   * trước khi đọc; đọc thẳng `tflags[at(c)]` ở trang chưa cấp ra trang rỗng = sai và làm kết quả phụ thuộc trang đã cấp).
   */
  terrainAt(c: number): [number, number, number, number] {
    if (c < 0 || c >= this.N) return [0, 0, 0, 0];
    if (this.pg) this.ensureAround(c % this.W, (c / this.W) | 0, 0);
    const i = this.at(c);
    return [this.land[i], this.height[i], this.tflags[i], this.ramp[i]];
  }
  /** lưới theo trang: số ô đã cấp (không gồm trang rỗng) — đo bộ nhớ */
  pagedCells() {
    return this.pg ? (this.pg.n - 1) * this.pg.area : this.N;
  }
  /** cấp các trang quanh ô (x, y) bán kính r (lưới đặc: không làm gì) */
  ensureAround(x: number, y: number, r = PAGE_MARGIN) {
    const pg = this.pg;
    if (pg === null || x < 0 || y < 0 || x >= this.W || y >= this.H) return;
    const miss = pg.missingAround(x, y, r, []);
    for (const p of miss) this.allocPage(p);
  }
  /** nới mọi mảng theo ô tới `cap` ô lưu (ô mới = giá trị rỗng) */
  private growCells(cap: number) {
    const G = <T extends Int32Array | Uint8Array | Int8Array>(a: T, n: number, fill: number): T => {
      if (a.length >= n) return a;
      const b = new (a.constructor as new (n: number) => T)(n);
      b.set(a);
      if (fill) b.fill(fill, a.length);
      return b;
    };
    this.land = G(this.land, cap, 0);
    this.height = G(this.height, cap, 0);
    this.tflags = G(this.tflags, cap, 0);
    this.ramp = G(this.ramp, cap, 0);
    this.edge = G(this.edge, cap, 0);
    this.under = G(this.under, cap, 0);
    this.deck = G(this.deck, cap, -1);
    this.cell = G(this.cell, cap, -1);
    this.segOf = G(this.segOf, cap, -1);
    this.segIdx = G(this.segIdx, cap, 0);
    this.entry = G(this.entry, cap, 0);
    this.headIn = G(this.headIn, cap, 0);
    this.headRr = G(this.headRr, cap, 0);
    this.isCont = G(this.isCont, cap, 0);
    this.pred = G(this.pred, cap, -1);
    this.tailF = G(this.tailF, cap, 0);
    this.dirtyMark = G(this.dirtyMark, cap, 0);
    this.segAtKey = G(this.segAtKey, 2 * cap, -1);
    this.sInCurK = G(this.sInCurK, 2 * cap, 0);
    this.sInNextK = G(this.sInNextK, 2 * cap, 0);
    this.waiters.growTo(cap);
    this.pickWaiters.growTo(cap);
  }
  /** cấp trang `pid`: mảng (nới gấp đôi khi cần), địa hình = nguồn + lệnh sửa đã ghi, cạnh dốc của trang */
  private allocPage(pid: number) {
    const pg = this.pg!;
    if (pg.has(pid)) return;
    const s = pg.add(pid);
    const A = pg.area;
    if (this.cell.length < (s + 1) * A) this.growCells(Math.max((s + 1) * A, this.cell.length * 2));
    const b = pg.bits;
    const x0 = (pid % pg.PW) << b;
    const y0 = Math.floor(pid / pg.PW) << b;
    const x1 = Math.min(this.W, x0 + pg.side);
    const y1 = Math.min(this.H, y0 + pg.side);
    // khối có lề 1 ô (cắt theo lưới) — cao độ / dốc ô kề cho cạnh của ô mép trang
    const bx0 = Math.max(0, x0 - 1);
    const by0 = Math.max(0, y0 - 1);
    const bw = Math.min(this.W, x1 + 1) - bx0;
    const bh = Math.min(this.H, y1 + 1) - by0;
    const blk = this.terrBlock(bx0, by0, bw, bh);
    const rs2 = this.ruleset === 2;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y - by0) * bw + (x - bx0);
        const si = (s << (b + b)) | ((y & pg.mask) << b) | (x & pg.mask);
        this.land[si] = blk.land[i];
        this.height[si] = blk.height[i];
        this.tflags[si] = blk.tflags[i];
        this.ramp[si] = blk.ramp[i];
        if (!rs2) {
          this.edge[si] = 15;
          continue;
        }
        let m = 0;
        for (let d = 0; d < 4; d++) {
          const nx = x + DX[d];
          const ny = y + DY[d];
          if (nx < 0 || ny < 0 || nx >= this.W || ny >= this.H) continue;
          const dh = blk.height[(ny - by0) * bw + (nx - bx0)] - blk.height[i];
          if (dh === 0 || ((dh === 1 || dh === -1) && (blk.ramp[i] >> d) & 1)) m |= 1 << d;
        }
        this.edge[si] = m;
      }
  }
  /** khối địa hình thật (nguồn + lệnh sửa đã ghi) */
  private terrBlock(x0: number, y0: number, w: number, h: number): TerrainBlock {
    const n = w * h;
    const blk: TerrainBlock = { land: new Uint8Array(n), height: new Uint8Array(n), tflags: new Uint8Array(n), ramp: new Uint8Array(n) };
    this.terrSrc(x0, y0, w, h, blk);
    if (this.terr.size)
      for (const [c, v] of this.terr) {
        const y = (c / this.W) | 0;
        const x = c - y * this.W;
        if (x < x0 || y < y0 || x >= x0 + w || y >= y0 + h) continue;
        const i = (y - y0) * w + (x - x0);
        blk.land[i] = v & 255;
        blk.height[i] = (v >>> 8) & 255;
        blk.tflags[i] = (v >>> 16) & 255;
        blk.ramp[i] = (v >>> 24) & 255;
      }
    return blk;
  }
  /** lưới theo trang: ghi địa hình ô c (đã cấp) vào sổ sửa + tính lại cạnh của c và 4 ô kề */
  private terrEdit(c: number) {
    const i = this.at(c);
    this.terr.set(c, (this.land[i] | (this.height[i] << 8) | (this.tflags[i] << 16) | (this.ramp[i] << 24)) >>> 0);
    this.edgeAt(c);
    for (let d = 0; d < 4; d++) {
      const n = this.nb(c, d);
      if (n >= 0) this.edgeAt(n);
    }
  }
  /**
   * Địa hình dạng mảng đặc W × H, hàng-cột (xuất cho hiển thị / gương luồng chính). Lưới đặc: bản sao; lưới theo trang: nguồn + sổ sửa
   * (O(W·H) — chỉ dùng cho khung cỡ giao diện).
   */
  denseTerrain(): TerrainBlock {
    if (!this.pg) return { land: this.land.slice(), height: this.height.slice(), tflags: this.tflags.slice(), ramp: this.ramp.slice() };
    return this.terrBlock(0, 0, this.W, this.H);
  }
  /** lưới theo trang: tính lại cạnh của một ô (ô kề chưa cấp → địa hình thật từ nguồn) */
  private edgeAt(c: number) {
    if (this.ruleset === 1) return;
    const i = this.at(c);
    let m = 0;
    for (let d = 0; d < 4; d++) {
      const n = this.nb(c, d);
      if (n < 0) continue;
      const dh = this.heightOf(n) - this.height[i];
      if (dh === 0 || ((dh === 1 || dh === -1) && (this.ramp[i] >> d) & 1)) m |= 1 << d;
    }
    this.edge[i] = m;
  }
  private heightOf(c: number) {
    const y = (c / this.W) | 0;
    const x = c - y * this.W;
    const pg = this.pg!;
    if (pg.has(pg.pageAt(x, y))) return this.height[this.at(c)];
    return this.terrBlock(x, y, 1, 1).height[0];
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
  /** ô cách c đúng k bước theo hướng d (−1 ngoài lưới) */
  nbk(c: number, d: number, k: number) {
    const x = (c % this.W) + DX[d] * k;
    const y = ((c / this.W) | 0) + DY[d] * k;
    return this.idx(x, y);
  }
  /** ô kề theo hướng d nếu món đi qua được cạnh đó (địa hình) — −1 nếu không */
  outCell(c: number, d: number) {
    if (!((this.edge[this.at(c)] >> d) & 1)) return -1;
    return this.nb(c, d);
  }
  entAt(x: number, y: number) {
    const c = this.idx(x, y);
    return c < 0 ? -1 : this.cell[this.at(c)];
  }
  cellOf(e: number) {
    return this.ey[e] * this.W + this.ex[e];
  }
  /** tốc độ (đơn vị con / tick) của ô kiểu băng */
  cellSpeed(e: number) {
    if (this.ruleset === 1 || this.kind[e] !== KIND.BELT) return BELT_SPEED;
    return BELT_SPEEDS[this.p0[e] & 1];
  }
  /** các ô mà thực thể e đẩy hàng vào (băng / máy / nguồn / kho: phía trước; bộ chia: trái, trước, phải; máy đồng sản phẩm: + phải) */
  outCells(e: number): number[] {
    const k = this.kind[e];
    const c = this.cellOf(e);
    const d = this.dir[e];
    if (k === KIND.SPLIT) return [this.outCell(c, (d + 3) & 3), this.outCell(c, d), this.outCell(c, (d + 1) & 3)];
    if (k === KIND.SINK || k === KIND.INSERTER || k === KIND.POLE || k === KIND.GEN || k === KIND.LAUNCH) return [];
    if (isPairKind(k) && this.p0[e] === 0) return [];
    if (k === KIND.MACHINE && RECIPES[this.p0[e]]?.out2) return [this.outCell(c, d), this.outCell(c, (d + 1) & 3)];
    return [this.outCell(c, d)];
  }
  /** thực thể f (ở ô n) đẩy hàng vào ô kề c theo hướng đi `travel` không (đúng như outCells, không cấp phát) */
  pushesInto(f: number, n: number, travel: number): boolean {
    if (!((this.edge[this.at(n)] >> travel) & 1)) return false;
    const k = this.kind[f];
    const d = this.dir[f];
    switch (k) {
      case KIND.BELT:
      case KIND.SOURCE:
      case KIND.CHEST:
      case KIND.CATCH:
        return d === travel;
      case KIND.SPLIT:
        return travel !== opposite(d);
      case KIND.MACHINE:
        return d === travel || (!!RECIPES[this.p0[f]]?.out2 && ((d + 1) & 3) === travel);
      case KIND.TUNNEL:
      case KIND.BRIDGE:
        return this.p0[f] === 1 && d === travel;
    }
    return false;
  }

  /** đặt địa hình một ô (dựng màn, trước khi đặt công trình) */
  setTerrain(x: number, y: number, t: { h?: number; water?: boolean; noBore?: boolean; land?: boolean; ramp?: number; slot?: boolean }) {
    const c0 = this.idx(x, y);
    if (c0 < 0) return;
    this.ensureAround(x, y, 2);
    const c = this.at(c0);
    if (t.h !== undefined) this.height[c] = t.h;
    if (t.water !== undefined) this.tflags[c] = t.water ? this.tflags[c] | TER.WATER : this.tflags[c] & ~TER.WATER;
    if (t.noBore !== undefined) this.tflags[c] = t.noBore ? this.tflags[c] | TER.NOBORE : this.tflags[c] & ~TER.NOBORE;
    if (t.slot !== undefined) this.tflags[c] = t.slot ? this.tflags[c] | TER.SLOT : this.tflags[c] & ~TER.SLOT;
    if (t.land !== undefined) this.land[c] = t.land ? 1 : 0;
    if (t.water) this.land[c] = 0;
    if (t.ramp !== undefined) this.ramp[c] = t.ramp & 15;
    if (this.pg) this.terrEdit(c0);
    else this.computeEdges();
    this.topoDirty = this.topoFull = true;
    this.powDirty = true;
  }
  /** cạnh dốc giữa ô (x, y) và ô kề hướng d (cả hai phía) */
  setRamp(x: number, y: number, d: number) {
    const c = this.idx(x, y);
    const n = c < 0 ? -1 : this.nb(c, d);
    if (n < 0) return;
    this.ensureAround(x, y, 3);
    this.ramp[this.at(c)] |= 1 << d;
    this.ramp[this.at(n)] |= 1 << opposite(d);
    if (this.pg) {
      this.terrEdit(c);
      this.terrEdit(n);
    } else this.computeEdges();
    this.topoDirty = this.topoFull = true;
  }
  /**
   * Ghi địa hình một ô theo chỉ số logic (dựng màn / fixture vàng; như ghi thẳng vào mảng ở lưới đặc — bên gọi tự `computeEdges()`).
   * Lưới theo trang: cấp trang + ghi vào sổ sửa địa hình (vào ảnh chụp) + tính lại cạnh quanh ô.
   */
  setCellTerrain(c: number, t: { land?: number; height?: number; tflags?: number; ramp?: number }) {
    if (c < 0 || c >= this.N) return;
    if (this.pg) this.ensureAround(c % this.W, (c / this.W) | 0, 2);
    const i = this.at(c);
    if (t.land !== undefined) this.land[i] = t.land;
    if (t.height !== undefined) this.height[i] = t.height;
    if (t.tflags !== undefined) this.tflags[i] = t.tflags;
    if (t.ramp !== undefined) this.ramp[i] = t.ramp;
    if (this.pg) this.terrEdit(c);
  }
  computeEdges() {
    if (this.ruleset === 1) return;
    if (this.pg) {
      for (const c of this.pg.order()) this.edgeAt(c);
      return;
    }
    for (let c = 0; c < this.N; c++) {
      let m = 0;
      for (let d = 0; d < 4; d++) {
        const n = this.nb(c, d);
        if (n < 0) continue;
        const dh = this.height[n] - this.height[c];
        if (dh === 0 || ((dh === 1 || dh === -1) && (this.ramp[c] >> d) & 1)) m |= 1 << d;
      }
      this.edge[c] = m;
    }
  }

  /** đặt bảng lịch (dữ liệu màn) */
  setSchedules(s: Schedule[]) {
    this.scheds = s.map((x) => ({ period: x.period, phases: [...x.phases] }));
    this.schedNext = this.scheds.map((x) => {
      const P = Math.max(1, x.period);
      const hit = new Uint8Array(P);
      for (const p of x.phases) hit[((p % P) + P) % P] = 1;
      const nx = new Int32Array(P).fill(-1);
      // khoảng tới sự kiện kế (≥ 0), vòng qua chu kỳ
      let any = false;
      for (let i = 0; i < P; i++) if (hit[i]) any = true;
      if (!any) return nx;
      for (let r = 0; r < P; r++) {
        let k = 0;
        while (!hit[(r + k) % P]) k++;
        nx[r] = k;
      }
      return nx;
    });
  }
  /** tick sự kiện kế ≥ t của lịch i (−1 nếu lịch rỗng) */
  nextEvent(i: number, t: number) {
    const s = this.scheds[i];
    const nx = this.schedNext[i];
    if (!s || !nx) return -1;
    const k = nx[t % s.period];
    return k < 0 ? -1 : t + k;
  }
  isEvent(i: number, t: number) {
    const s = this.scheds[i];
    const nx = this.schedNext[i];
    return !!s && !!nx && nx[t % s.period] === 0;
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

  /** kiểm tra lệnh mà KHÔNG áp dụng (bóng ma / xem trước) — chỉ lệnh đơn */
  check(cmd: Command): CmdResult {
    return this.validate(cmd);
  }

  /** đặt sẵn một món lên ô băng (x, y), cách mép ra của ô `o` đơn vị con (dựng màn) */
  seed(x: number, y: number, item: number, o = SUB / 2) {
    const c = this.idx(x, y);
    if (c < 0 || this.cell[this.at(c)] < 0 || this.kind[this.cell[this.at(c)]] !== KIND.BELT) return false;
    if (this.topoDirty) rebuildTopo(this);
    const s = this.segOf[this.at(c)];
    if (s < 0) return false;
    const items = this.collectSegItems(s, []);
    items.push(c, o, item, 0);
    this.resetSegItems(s);
    this.placeItems(items);
    this.rebuilds++;
    return true;
  }

  private ok(applied = 1): CmdResult {
    return { ok: true, applied };
  }
  private fail(err: CmdError): CmdResult {
    return { ok: false, applied: 0, err };
  }

  /** kiểm tra một lệnh đơn (không đổi trạng thái); trả ok = true nếu sẽ áp dụng được */
  validate(cmd: Command): CmdResult {
    if (cmd.k === "batch") return this.fail("param");
    if ((cmd.k === "pair" || cmd.k === "config") && this.ruleset === 1) return this.fail("ruleset");
    const c = this.idx(cmd.x, cmd.y);
    if (c < 0) return this.fail("bounds");
    // lưới theo trang: lệnh đặt cần địa hình thật quanh ô → cấp trang (bộ đệm — không đổi trạng thái có nghĩa)
    if (this.pg && (cmd.k === "place" || cmd.k === "pair")) this.ensureAround(cmd.x, cmd.y, PAGE_MARGIN + (cmd.k === "pair" ? PAIR_MAX : 0));
    const ci = this.at(c);
    const e = this.cell[ci];
    if (cmd.k === "remove") {
      if (e < 0) return this.fail("empty");
      if (this.locked[e]) return this.fail("locked");
      // bộ luật 4: không gỡ ô luồng dưới sà lan (trừ chính ô sà lan của nó — gỡ cả sà lan)
      if (this.x4 && isRs4Kind(this.kind[e]) && bargeAt(this, c, this.kind[e] === KIND.BARGE ? e : -1)) return this.fail("busy");
      if (isPairKind(this.kind[e])) {
        const o = this.cell[this.at(this.p1[e])];
        if (o >= 0 && this.locked[o]) return this.fail("locked");
      }
      return this.ok();
    }
    if (cmd.k === "param") return e < 0 ? this.fail("empty") : this.ok();
    if (cmd.k === "config") {
      // người chơi chỉ cấu hình: tay gắp — món lọc (p1); bộ chia — chế độ (p0) + cấu hình (p1)
      if (e < 0) return this.fail("empty");
      if (this.locked[e]) return this.fail("locked");
      const k = this.kind[e];
      if (k === KIND.INSERTER) return this.validParams(k, this.p0[e], cmd.p1 ?? this.p1[e], 0) ? this.ok() : this.fail("param");
      if (k === KIND.SPLIT) return this.validParams(k, cmd.p0 ?? this.p0[e], cmd.p1 ?? this.p1[e], 0) ? this.ok() : this.fail("param");
      // bộ luật 3: phép của cổng, đại lượng / ngưỡng cảm biến, ngưỡng van tràn
      if (this.rs3 && (k === KIND.GATE || k === KIND.SENSOR || k === KIND.VALVE)) return this.validParams(k, cmd.p0 ?? this.p0[e], cmd.p1 ?? this.p1[e], 0) ? this.ok() : this.fail("param");
      // bộ luật 4: luật rời bến (p1) — vai bến (p0) đổi = đổi công cụ → không cấu hình
      if (this.rs4 && k === KIND.DOCK) return cmd.p0 === undefined && this.validParams(k, this.p0[e], cmd.p1 ?? this.p1[e], 0) ? this.ok() : this.fail("param");
      // bộ luật 5: pha cửa phóng (p1) — cỡ (p0) đổi = đổi công cụ → không cấu hình
      if (this.rs5 && k === KIND.LAUNCH) return cmd.p0 === undefined && this.validParams(k, this.p0[e], cmd.p1 ?? this.p1[e], 0) ? this.ok() : this.fail("param");
      return this.fail("param");
    }
    if (cmd.k === "rotate") {
      if (e < 0) return this.fail("empty");
      if (this.locked[e]) return this.fail("locked");
      if (this.ruleset === 2) {
        if (isPairKind(this.kind[e])) return this.fail("pair");
        const nd = cmd.dir ?? (((this.dir[e] + 1) & 3) as Dir);
        if (this.kind[e] === KIND.INSERTER) {
          const g = this.insGeomErr(c, nd, this.p0[e]);
          if (g) return this.fail(g);
        }
      }
      return this.ok();
    }
    if (cmd.k === "pair") {
      const r = checkPair(this, cmd.kind, cmd.x, cmd.y, cmd.dir, cmd.len);
      if (!r.ok) return this.fail(r.err!);
      if (!cmd.locked) {
        const key = toolKey(cmd.kind, 0);
        const lim = this.limits[key];
        if (lim !== undefined && this.countTool(key) + 2 > lim) return this.fail("limit");
      }
      return this.ok(2);
    }
    // place
    if (this.ruleset === 1 && !KINDS_V1.includes(cmd.kind)) return this.fail("ruleset");
    if (!this.rs3 && isRs3Kind(cmd.kind)) return this.fail("ruleset");
    if (!this.rs4 && isRs4Kind(cmd.kind)) return this.fail("ruleset");
    if (!this.rs5 && isRs5Kind(cmd.kind)) return this.fail("ruleset");
    if (this.ruleset === 2 && isPairKind(cmd.kind)) return this.fail("pair");
    // bộ luật 4: ô luồng chỉ trên nước; mọi loại khác chỉ trên đất
    if (isRs4Kind(cmd.kind)) {
      if (!(this.tflags[ci] & TER.WATER)) return this.fail("dry");
    } else if (!this.land[ci]) return this.fail("water");
    if (this.ruleset === 2 && this.tflags[ci] & TER.SLOT && cmd.kind !== KIND.INSERTER) return this.fail("slot");
    if (e >= 0) {
      // kéo luồng qua luồng cũ = đổi hướng / chiều (như băng)
      if ((cmd.kind === KIND.BELT && this.kind[e] === KIND.BELT) || (this.rs4 && cmd.kind === KIND.LANE && this.kind[e] === KIND.LANE)) {
        if (this.locked[e]) return this.fail("locked");
        return this.ok(this.dir[e] === cmd.dir && (this.ruleset === 1 || (cmd.p0 ?? 0) === this.p0[e]) ? 0 : 1);
      }
      return this.fail("occupied");
    }
    if (this.ruleset === 2) {
      if (this.deck[ci] >= 0 && this.height[ci] >= this.deck[ci]) return this.fail("clearance");
      const p0 = cmd.p0 ?? (cmd.kind === KIND.CHEST ? CHEST_CAP : 0);
      if (!this.validParams(cmd.kind, p0, cmd.p1 ?? 0, cmd.p2 ?? 0)) return this.fail("param");
      if (cmd.kind === KIND.INSERTER) {
        const g = this.insGeomErr(c, cmd.dir, p0);
        if (g) return this.fail(g);
      }
    }
    const p0 = cmd.p0 ?? (cmd.kind === KIND.CHEST ? CHEST_CAP : 0);
    if (!cmd.locked) {
      const key = toolKey(cmd.kind, p0);
      const lim = this.limits[key];
      if (lim !== undefined && this.countTool(key) >= lim) return this.fail("limit");
    }
    return this.ok();
  }

  /** tham số hợp lệ theo loại (bộ luật 2) */
  validParams(kind: number, p0: number, p1: number, p2: number): boolean {
    if (this.ruleset === 1) return true;
    switch (kind) {
      case KIND.BELT:
        return p0 === 0 || p0 === 1;
      case KIND.MACHINE:
        return !!RECIPES[p0] && (this.rs3 || !RECIPES[p0].rs3);
      case KIND.INSERTER:
        return p0 >= 0 && p0 <= 2 && p1 >= 0 && p1 < ITEM_COUNT;
      case KIND.SPLIT:
        if (p0 === SPLIT_MODE.RR) return true;
        if (p0 === SPLIT_MODE.PRIORITY) return p1 >= 0 && p1 <= 2;
        if (p0 === SPLIT_MODE.FILTER) return (p1 & 3) <= 2 && p1 >> 2 > 0 && p1 >> 2 < ITEM_COUNT;
        return false;
      case KIND.SOURCE:
        return (p2 === 0 || !!this.scheds[p2 - 1]) && !isFluidItem(p0);
      case KIND.SINK:
        // bến lưu chất (bộ luật 3): p2 = nhu cầu / tick (0 = hút hết) thay cho lịch vé
        if (isFluidItem(p0)) return this.rs3 && p2 >= 0 && p2 <= 100000;
        return p2 === 0 || !!this.scheds[p2 - 1];
      case KIND.CHEST:
        return p0 >= 0;
      case KIND.GEN:
        return p0 >= 0;
      case KIND.PIPE:
      case KIND.PUMP:
        return p0 === 0;
      case KIND.TANK:
        return p0 > 0 && p0 <= 1000000;
      case KIND.VALVE:
        return p1 >= 0 && p1 <= 100;
      case KIND.SENSOR:
        return p0 >= 0 && p0 <= 4 && p1 >= 0 && p1 <= 1000000;
      case KIND.GATE:
        return p0 >= 0 && p0 <= 5 && p1 >= 0 && p1 <= 1000;
      case KIND.LANE:
      case KIND.SIGNAL:
        return (p0 === 0 || p0 === 1) && p1 === 0;
      case KIND.DOCK:
        return (p0 === 0 || p0 === 1) && p1 >= 0 && p1 <= 600;
      case KIND.BARGE:
        return p0 === 0 && p1 === 0;
      case KIND.LAUNCH:
        return (p0 === 0 || p0 === 1) && p1 >= 0 && p1 < LAUNCH_SPEC[p0].period && p2 === 0;
      case KIND.CATCH:
        return p0 === 0 && p1 === 0 && p2 === 0;
    }
    return true;
  }

  /** lỗi hình học tay gắp: hai đầu trong lưới, bản lề + ô lấy + ô thả (+ ô trung gian tay dài) cùng cao độ */
  insGeomErr(c: number, d: number, variant: number): CmdError | null {
    const r = INS_REACH[variant] ?? 1;
    const h = this.height[this.at(c)];
    for (let k = -r; k <= r; k++) {
      if (k === 0) continue;
      const n = this.nbk(c, d, k);
      if (n < 0) return "bounds";
      if (this.height[this.at(n)] !== h) return "height";
    }
    return null;
  }

  private apply(cmd: Command): CmdResult {
    if (cmd.k === "batch") {
      if (cmd.atomic) {
        // nguyên tử: chạy thử trên bản sao chỉ-bố-cục (không món, không cấu trúc) — kiểm tra chỉ phụ thuộc bố cục + địa hình, nên lần
        // áp thật cho cùng kết quả từng lệnh; một lệnh hỏng → không áp gì (trạng thái thật không bị chạm)
        const probe = this.layoutProbe();
        for (let i = 0; i < cmd.cmds.length; i++) {
          const r = probe.apply(cmd.cmds[i]);
          if (!r.ok) return { ok: false, applied: 0, err: r.err, at: i };
        }
      }
      let applied = 0;
      let err: CmdError | undefined;
      for (const c of cmd.cmds) {
        const r = this.apply(c);
        applied += r.applied;
        if (!r.ok && !err) err = r.err;
      }
      return { ok: !err, applied, err };
    }
    const v = this.validate(cmd);
    if (!v.ok || v.applied === 0) return v;
    const c = this.idx(cmd.x, cmd.y);
    const e = this.cell[this.at(c)];
    switch (cmd.k) {
      case "remove":
        if (isPairKind(this.kind[e])) {
          const o = this.cell[this.at(this.p1[e])];
          this.destroy(e);
          if (o >= 0) this.destroy(o);
          return this.ok(2);
        }
        this.destroy(e);
        return this.ok();
      case "param":
      case "config": {
        if (this.ruleset === 2) this.touchEnt(e);
        if (cmd.p0 !== undefined && !(cmd.k === "config" && this.kind[e] === KIND.INSERTER)) this.p0[e] = cmd.p0;
        if (cmd.p1 !== undefined) this.p1[e] = cmd.p1;
        if (cmd.k === "param" && cmd.p2 !== undefined) this.p2[e] = cmd.p2;
        if (this.ruleset === 2) {
          this.touchEnt(e);
          this.topoDirty = true;
          this.powDirty = true;
          this.reschedule(e);
        }
        this.wakeEnt(e);
        return this.ok();
      }
      case "rotate": {
        const nd = cmd.dir ?? (((this.dir[e] + 1) & 3) as Dir);
        if (nd === this.dir[e]) return this.ok(0);
        this.touchEnt(e);
        this.dir[e] = nd;
        this.touchEnt(e);
        this.topoDirty = true;
        this.wakeEnt(e);
        return this.ok();
      }
      case "pair": {
        const r = checkPair(this, cmd.kind, cmd.x, cmd.y, cmd.dir, cmd.len);
        const cx = this.idx(r.ex!, r.ey!);
        const a = this.create(c, cmd.kind, cmd.dir, 0, cx, !!cmd.locked, undefined, cmd.len);
        const b = this.create(cx, cmd.kind, cmd.dir, 1, c, !!cmd.locked, undefined, cmd.len);
        this.markPairSpan(a, true);
        void b;
        return this.ok(2);
      }
      case "place": {
        if (e >= 0) {
          // băng đè băng = đổi hướng (kéo tuyến qua băng cũ); bộ luật 2: cũng đổi bậc tốc độ
          this.touchEnt(e);
          this.dir[e] = cmd.dir;
          if (this.ruleset === 2) this.p0[e] = cmd.p0 ?? 0;
          this.touchEnt(e);
          this.topoDirty = true;
          return this.ok();
        }
        const p0 = cmd.p0 ?? (cmd.kind === KIND.CHEST ? CHEST_CAP : 0);
        this.create(c, cmd.kind, cmd.dir, p0, cmd.p1 ?? 0, !!cmd.locked, undefined, cmd.p2 ?? 0);
        return this.ok();
      }
    }
    return this.fail("param");
  }

  /**
   * Bản sao CHỈ BỐ CỤC để kiểm lệnh (batch nguyên tử, xem trước blueprint): địa hình, lịch, giới hạn, thực thể cùng id / tham số, dải
   * ngầm / mặt cầu — không món, không cấu trúc đoạn, không điện. O(số thực thể + số ô), không chạm trạng thái thật.
   */
  layoutProbe(): FactorySim {
    if (this.pg) {
      // lưới theo trang: cùng nguồn + sổ sửa địa hình; trang cấp theo công trình (create) — O(thực thể + trang)
      const p = new FactorySim(this.W, this.H, { ruleset: this.ruleset, gridPower: this.gridPower, rs3: this.rs3, rs4: this.rs4, rs5: this.rs5, paged: { bits: this.pg.bits, terrain: this.terrSrc } });
      p.terr = new Map(this.terr);
      p.tick = this.tick;
      if (this.scheds.length) p.setSchedules(this.scheds);
      p.limits = { ...this.limits };
      for (let e = 0; e < this.maxId; e++) if (this.kind[e]) p.create(this.cellOf(e), this.kind[e], this.dir[e], this.p0[e], this.p1[e], !!this.locked[e], e, this.p2[e]);
      for (let e = 0; e < this.maxId; e++) if (isPairKind(this.kind[e]) && this.p0[e] === 0) p.markPairSpan(e, true);
      p.maxId = this.maxId;
      p.free = [...this.free];
      return p;
    }
    const p = new FactorySim(this.W, this.H, { ruleset: this.ruleset, gridPower: this.gridPower, rs3: this.rs3, rs4: this.rs4, rs5: this.rs5 });
    p.land.set(this.land);
    p.height.set(this.height);
    p.tflags.set(this.tflags);
    p.ramp.set(this.ramp);
    p.edge.set(this.edge);
    p.under.set(this.under);
    p.deck.set(this.deck);
    p.tick = this.tick;
    if (this.scheds.length) p.setSchedules(this.scheds);
    p.limits = { ...this.limits };
    for (let e = 0; e < this.maxId; e++) if (this.kind[e]) p.create(this.cellOf(e), this.kind[e], this.dir[e], this.p0[e], this.p1[e], !!this.locked[e], e, this.p2[e]);
    p.maxId = this.maxId;
    p.free = [...this.free];
    return p;
  }

  /** số thực thể người chơi đặt (không khoá) theo công cụ */
  countTool(key: ToolKey): number {
    let n = 0;
    for (let e = 0; e < this.maxId; e++) if (this.kind[e] && !this.locked[e] && toolKey(this.kind[e], this.p0[e]) === key) n++;
    return n;
  }

  private ensureEnt(n: number) {
    this.x3?.ensure(n);
    if (this.kind.length >= n) return;
    this.kind = grow(this.kind, n);
    this.dir = grow(this.dir, n);
    this.ex = grow(this.ex, n);
    this.ey = grow(this.ey, n);
    this.p0 = grow(this.p0, n);
    this.p1 = grow(this.p1, n);
    this.p2 = grow(this.p2, n);
    this.locked = grow(this.locked, n);
    this.bufA = grow(this.bufA, n);
    this.bufB = grow(this.bufB, n);
    this.outN = grow(this.outN, n);
    this.outB = grow(this.outB, n);
    this.finish = grow(this.finish, n);
    this.rr = grow(this.rr, n);
    this.held = grow(this.held, n);
    this.crafts = grow(this.crafts, n);
    this.iSt = grow(this.iSt, n);
    this.insValid = grow(this.insValid, n);
    this.wRem = grow(this.wRem, n);
    this.wLast = grow(this.wLast, n);
    this.wRate = grow(this.wRate, n);
    this.comp = grow(this.comp, n);
    this.cnt2 = grow(this.cnt2, n);
    this.tkPrev = grow(this.tkPrev, n);
    this.tkLast = grow(this.tkLast, n);
    this.heldBorn = grow(this.heldBorn, n);
    this.firstAt = grow(this.firstAt, n);
    this.reason = grow(this.reason, n);
    this.since = grow(this.since, n);
    this.eInCur = grow(this.eInCur, n);
    this.eInNext = grow(this.eInNext, n);
    const L = this.kind.length;
    this.racc = grow(this.racc, L * N_REASON);
    this.mBorn = grow(this.mBorn, L * MB);
    this.got = grow(this.got, L * ITEM_COUNT);
  }

  /** tạo thực thể (đã kiểm tra) — id tất định: tái dùng id trống gần nhất (ngăn xếp), không thì id mới */
  create(c: number, kind: number, dir: number, p0: number, p1: number, locked: boolean, id?: number, p2 = 0) {
    const e = id ?? (this.free.length ? this.free.pop()! : this.maxId++);
    this.ensureEnt(Math.max(e, this.maxId) + 1);
    // lưới theo trang: bất biến lề — mọi ô cách công trình ≤ PAGE_MARGIN đã cấp
    if (this.pg) this.ensureAround(c % this.W, (c / this.W) | 0);
    this.kind[e] = kind;
    this.dir[e] = dir;
    this.ex[e] = c % this.W;
    this.ey[e] = (c / this.W) | 0;
    this.p0[e] = p0;
    this.p1[e] = p1;
    this.p2[e] = p2;
    this.locked[e] = locked ? 1 : 0;
    this.bufA[e] = 0;
    this.bufB[e] = 0;
    this.outN[e] = 0;
    this.outB[e] = 0;
    this.finish[e] = -1;
    this.rr[e] = 0;
    this.held[e] = 0;
    this.crafts[e] = 0;
    this.iSt[e] = INS_ST.READY;
    this.insValid[e] = 0;
    this.wRem[e] = 0;
    this.wLast[e] = 0;
    this.wRate[e] = this.gridPower ? 0 : POWER_Q;
    this.comp[e] = -1;
    this.cnt2[e] = 0;
    this.tkPrev[e] = -1;
    this.tkLast[e] = -1;
    this.heldBorn[e] = 0;
    this.firstAt[e] = -1;
    this.reason[e] = 0;
    this.since[e] = this.tick;
    this.racc.fill(0, e * N_REASON, e * N_REASON + N_REASON);
    this.mBorn.fill(0, e * MB, e * MB + MB);
    this.got.fill(0, e * ITEM_COUNT, e * ITEM_COUNT + ITEM_COUNT);
    this.cell[this.at(c)] = e;
    if (kind === KIND.CHEST) {
      const cap = Math.max(0, p0);
      this.chest.set(e, { item: new Uint8Array(cap), born: new Int32Array(this.trace ? cap : 0), head: 0, n: 0 });
    }
    if (kind === KIND.SINK && this.trace) this.lat.set(e, new Int32Array(LAT_MAX + 1));
    if (this.x3) {
      const x = this.x3;
      x.lastEnd[e] = -1;
      x.fv[e] = 0;
      x.ft[e] = 0;
      x.lv[e] = 0;
      x.ls[e] = 0;
      x.ctl[e] = -1;
      x.moved[e] = 0;
      x.movedSum[e] = 0;
      x.carT[e] = 0;
      x.carP[e] = 0;
      if (isFluidKind(kind)) x.dirty = true;
    }
    if (this.x4 && isRs4Kind(kind)) {
      this.x4.dirty = true;
      if (kind === KIND.BARGE) bargeCreated(this, e);
    }
    if (kind === KIND.SOURCE && !(this.ruleset === 2 && p2 > 0)) {
      this.finish[e] = this.tick + 1;
      this.timers.push((this.tick + 1) * TKEY + e);
    }
    if (this.ruleset === 2) this.reschedule(e);
    this.touchEnt(e);
    this.topoDirty = true;
    if (kind === KIND.POLE || kind === KIND.GEN || kind === KIND.MACHINE) this.powDirty = true;
    return e;
  }

  /** nguồn xung / bến theo vé: hẹn sự kiện lịch kế tiếp (> tick hiện tại) */
  reschedule(e: number) {
    const k = this.kind[e];
    const sc = this.p2[e] - 1;
    if (sc < 0 || (k !== KIND.SOURCE && k !== KIND.SINK) || (k === KIND.SINK && isFluidItem(this.p0[e]))) return;
    const t = this.nextEvent(sc, this.tick + 1);
    this.finish[e] = t;
    if (t >= 0) this.timers.push(t * TKEY + e);
  }

  destroy(e: number) {
    const c = this.cellOf(e);
    const k = this.kind[e];
    this.touchEnt(e);
    if (k === KIND.MACHINE) {
      this.lost += this.bufA[e] + this.bufB[e] + this.outN[e] + this.outB[e];
      // bộ luật 2: nguyên liệu của mẻ dở đã trừ → thu hồi (giao dịch có đếm)
      const r = RECIPES[this.p0[e]];
      if (this.ruleset === 2 && r && this.finish[e] !== -1)
        for (const [, q] of r.inputs) {
          this.lost += q;
          this.nConsumed -= q;
        }
    }
    if ((k === KIND.SPLIT || k === KIND.INSERTER) && this.held[e]) this.lost++;
    if (k === KIND.CHEST) this.lost += this.chest.get(e)?.n ?? 0;
    if (isPairKind(k) && this.p0[e] === 0) this.markPairSpan(e, false);
    if (k === KIND.POLE || k === KIND.GEN || k === KIND.MACHINE) this.powDirty = true;
    if (this.x3) {
      if (isFluidCell(k)) fluidRemoved(this, e);
      if (isFluidKind(k)) this.x3.dirty = true;
      this.x3.waitF.delete(e);
      this.x3.ctl[e] = -1;
      this.x3.lv[e] = 0;
      this.x3.ls[e] = 0;
    }
    if (this.x4 && isRs4Kind(k)) laneRemoved(this, e);
    if (this.x5 && isRs5Kind(k)) rs5Removed(this, e);
    this.chest.delete(e);
    this.lat.delete(e);
    this.kind[e] = KIND.EMPTY;
    this.finish[e] = -1;
    this.held[e] = 0;
    this.cell[this.at(c)] = -1;
    this.free.push(e);
    this.topoDirty = true;
  }

  /** ghi / xoá chiếm chỗ ngầm (hầm) hoặc mặt cầu (cầu) trên các ô giữa của cặp có miệng vào e */
  markPairSpan(e: number, on: boolean) {
    const c = this.cellOf(e);
    const d = this.dir[e];
    const len = this.p2[e];
    const axis = d & 1 ? 2 : 1;
    const deck = Math.max(this.height[this.at(c)], this.height[this.at(this.p1[e])]);
    for (let j = 1; j < len; j++) {
      const m0 = this.nbk(c, d, j);
      if (m0 < 0) continue;
      const m = this.at(m0);
      if (this.kind[e] === KIND.TUNNEL) this.under[m] = on ? this.under[m] | axis : this.under[m] & ~axis;
      else this.deck[m] = on ? deck : -1;
    }
  }

  /** đánh dấu ô bẩn (dựng lại cấu trúc quanh đó) */
  markDirty(c: number) {
    if (c < 0 || this.dirtyMark[this.at(c)]) return;
    this.dirtyMark[this.at(c)] = 1;
    this.dirtyList.push(c);
    this.topoDirty = true;
  }
  /** đánh dấu mọi ô mà cấu trúc quanh thực thể e phụ thuộc (ô của nó, ô lấy / thả của tay, đầu kia của cặp) */
  touchEnt(e: number) {
    const c = this.cellOf(e);
    this.markDirty(c);
    const k = this.kind[e];
    // bộ luật 4: đổi hướng / chiều / tham số ô luồng → dựng lại khối, tính lại đường
    if (this.x4 && isRs4Kind(k)) this.x4.dirty = true;
    if (k === KIND.INSERTER) {
      this.markDirty(insPickCell(this, e));
      this.markDirty(insDropCell(this, e));
    } else if (isPairKind(k)) this.markDirty(this.p1[e]);
  }

  // ───────────── lập lịch ─────────────

  wakeEnt(e: number) {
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
  wakeSeg(s: number) {
    this.wakeKeyAt(this.segKey[s], this.segKX[s]);
  }
  wakeKey(k: number) {
    this.wakeKeyAt(k, this.kx(k));
  }
  /** đánh thức khoá k (i = chỉ số lưu của khoá) */
  private wakeKeyAt(k: number, i: number) {
    if (this.phase < 2) {
      if (!this.sInCurK[i]) {
        this.sInCurK[i] = 1;
        if (this.sBatchN >= this.sBatch.length) this.sBatch = grow(this.sBatch, this.sBatchN + 1);
        this.sBatch[this.sBatchN++] = k;
      }
    } else if (k > this.curK) {
      if (!this.sInCurK[i]) {
        this.sInCurK[i] = 1;
        this.sHeap.push(k);
      }
    } else if (!this.sInNextK[i]) {
      this.sInNextK[i] = 1;
      this.sNext.push(k);
    }
  }
  stayEnt(e: number) {
    if (!this.eInNext[e]) {
      this.eInNext[e] = 1;
      this.eNext.push(e);
    }
  }
  /** đăng ký "chờ ô c có chỗ" (h ≥ 0: thực thể, h < 0: đoạn khoá −h−1) */
  wait(c: number, h: number) {
    if (c < 0 || this.noSleep) return;
    this.waiters.add(this.at(c), h);
  }
  /** ô c vừa có chỗ → đánh thức mọi kẻ đang chờ */
  wakeCell(c: number) {
    const W = this.waiters;
    const ci = this.at(c);
    if (W.head[ci] < 0) return;
    let i = W.take(ci);
    while (i >= 0) {
      const h = W.val[i];
      i = W.release(i);
      if (h >= 0) {
        if (this.kind[h]) this.wakeEnt(h);
      } else {
        const k = -h - 1;
        if (this.segAtKey[this.kx(k)] >= 0) this.wakeKey(k);
      }
    }
  }
  /** tay e chờ "ô lấy c có món" */
  waitPick(c: number, e: number) {
    if (c < 0 || this.noSleep) return;
    this.pickWaiters.add(this.at(c), e);
  }
  /** ô c vừa có món để lấy → đánh thức tay đang chờ */
  notifyPick(c: number) {
    const P = this.pickWaiters;
    const ci = this.at(c);
    if (P.head[ci] < 0) return;
    let i = P.take(ci);
    while (i >= 0) {
      const h = P.val[i];
      i = P.release(i);
      if (this.kind[h]) this.wakeEnt(h);
    }
  }
  wakeAll() {
    for (let e = 0; e < this.maxId; e++) if (this.kind[e] && this.kind[e] !== KIND.BELT) this.wakeEnt(e);
    for (let s = 0; s < this.segN; s++) if (this.segAlive[s]) this.wakeSeg(s);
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
    for (const k of this.sNext) {
      const i = this.kx(k);
      this.sInNextK[i] = 0;
      if (this.segAtKey[i] >= 0) this.wakeKey(k);
    }
    this.sNext.length = 0;
    // lệnh lịch màn (một phần trạng thái đầu, không ghi nhật ký) rồi lệnh người chơi
    while (this.scriptAt < this.script.length && this.script[this.scriptAt].tick <= this.tick) this.apply(this.script[this.scriptAt++].cmd);
    this.lastResults = [];
    if (this.pending.length) {
      const cmds = this.pending;
      this.pending = [];
      for (const cmd of cmds) {
        this.log.push({ tick: this.tick, cmd });
        this.lastResults.push(this.apply(cmd));
      }
    }
    if (this.topoDirty) rebuildTopo(this);
    if (this.powDirty) updatePower(this);
    if (this.x3?.dirty) rebuildFluid(this);
    if (this.noSleep) this.wakeAll();
    // hẹn giờ tới hạn
    while (this.timers.peek() < (this.tick + 1) * TKEY) {
      const k = this.timers.pop();
      const e = k % TKEY;
      if (!this.kind[e]) continue;
      this.wakeEnt(e);
      // bến theo vé: vé chỉ có trong đúng tick này → đánh thức kẻ chờ NGAY đầu tick (như noSleep: ai tới lượt trước cũng thấy vé)
      if (this.kind[e] === KIND.SINK && this.p2[e] && this.finish[e] === this.tick) {
        this.ticketRollover(e);
        this.wakeCell(this.cellOf(e));
      }
      // tay về tới hạn: bộ chia chờ ở ô tay giao được ngay tick này (giao dịch đọc "về tới hạn" như READY)
      else if (this.kind[e] === KIND.INSERTER && this.iSt[e] === INS_ST.BACK && this.finish[e] === this.tick) this.wakeCell(this.cellOf(e));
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
    // pha đoạn băng (theo khoá chính tắc)
    this.phase = 2;
    this.workS = 0;
    const B = this.sBatch;
    const bn = this.sBatchN;
    B.subarray(0, bn).sort();
    let bi = 0;
    for (;;) {
      let k: number;
      if (bi < bn && (this.sHeap.n === 0 || B[bi] < this.sHeap.a[0])) k = B[bi++];
      else if (this.sHeap.n) k = this.sHeap.pop();
      else break;
      const ki = this.kx(k);
      this.sInCurK[ki] = 0;
      const s = this.segAtKey[ki];
      if (s < 0) continue;
      this.curK = k;
      this.workS++;
      this.runSeg(s);
    }
    this.sBatchN = 0;
    this.phase = 0;
    this.curE = -1;
    this.curK = -1;
    // bộ luật 3: logic → lưu chất → bến lưu chất → đánh thức máy chờ lưu chất (rs3.ts)
    if (this.x3) rs3Tick(this);
    // bộ luật 4: sà lan (tới ô / bến / đèn / bước) theo id tăng dần (rs4.ts)
    if (this.x4) rs4Tick(this);
    // bộ luật 5: khoang đáp → bệ đón xuất → cửa sổ phóng (rs5.ts)
    if (this.x5) rs5Tick(this);
    if (this.ext) this.ext.afterTick(this);
  }

  run(ticks: number) {
    for (let i = 0; i < ticks; i++) this.step();
  }

  /** bảo đảm cấu trúc đã dựng (đọc số liệu ngoài tick) */
  ensureTopo() {
    if (this.topoDirty) rebuildTopo(this);
    if (this.powDirty) updatePower(this, false, this.tick + 1);
    if (this.x3?.dirty) rebuildFluid(this);
  }

  // ───────────── thực thể ─────────────

  private runEnt(e: number) {
    switch (this.kind[e]) {
      case KIND.SOURCE:
        return this.ruleset === 2 && this.p2[e] ? this.runPulse(e) : this.runSource(e);
      case KIND.MACHINE:
        return this.ruleset === 1 ? this.runMachine1(e) : this.runMachine2(e);
      case KIND.SPLIT:
        return this.ruleset === 1 ? this.runSplit1(e) : this.runSplit2(e);
      case KIND.CHEST:
        return this.runChest(e);
      case KIND.INSERTER:
        return runInserter(this, e);
      case KIND.SINK:
        return;
    }
  }

  /** nguồn đều: món tới hạn chờ ở cửa xuất tới khi giao được (hoặc tay gắp lấy) rồi mới hẹn lần sau */
  private runSource(e: number) {
    if (this.outN[e] === 0 && this.finish[e] >= 0 && this.finish[e] <= this.tick) {
      this.outN[e] = 1;
      this.finish[e] = -1;
      if (this.ruleset === 2) this.notifyPick(this.cellOf(e));
    }
    if (this.outN[e] > 0) {
      const c = this.cellOf(e);
      const d = this.dir[e];
      const t = this.outCell(c, d);
      if (t >= 0 && this.offer(t, d, this.p0[e], this.tick, this.ruleset === 1 ? d : d * 2)) this.sourceReleased(e);
      else this.wait(t, e);
    }
  }
  /** món của nguồn đều đã rời cửa xuất (giao băng / tay lấy) → hẹn lần phát sau */
  sourceReleased(e: number) {
    this.outN[e] = 0;
    this.finish[e] = this.tick + sourceGap(this.p1[e], this.crafts[e]);
    this.nCreated++;
    if (this.crafts[e] === 0) this.firstAt[e] = this.tick;
    this.crafts[e]++;
    this.timers.push(this.finish[e] * TKEY + e);
  }

  /** nguồn xung (bộ luật 2): mỗi sự kiện lịch thử giao ĐÚNG MỘT lần; tắc → ghi `missedRelease` (cnt2), món không sinh ra */
  private runPulse(e: number) {
    const sc = this.p2[e] - 1;
    if (!this.isEvent(sc, this.tick)) return;
    if (this.finish[e] === this.tick) {
      const c = this.cellOf(e);
      const d = this.dir[e];
      const t = this.outCell(c, d);
      if (t >= 0 && this.offer(t, d, this.p0[e], this.tick, d * 2)) {
        this.nCreated++;
        if (this.crafts[e] === 0) this.firstAt[e] = this.tick;
        this.crafts[e]++;
      } else this.cnt2[e]++;
      this.reschedule(e);
    }
  }

  /**
   * Bến theo vé: ĐẦU tick vé (pha hẹn giờ, trước mọi thực thể — không phụ thuộc ai chạy trước) chốt vé trước (trống nếu chưa dùng)
   * và hẹn vé kế. Vé của tick này dùng được trong cả tick.
   */
  private ticketRollover(e: number) {
    if (this.ruleset !== 2) return;
    if (this.tkPrev[e] >= 0 && this.tkLast[e] !== this.tkPrev[e]) this.cnt2[e]++;
    this.tkPrev[e] = this.tick;
    this.reschedule(e);
  }

  /** máy giai đoạn 0 (bộ luật 1) — giữ nguyên từng dòng */
  private runMachine1(e: number) {
    const r = RECIPES[this.p0[e]];
    if (!r) return;
    if (this.finish[e] >= 0 && this.finish[e] <= this.tick) {
      this.outN[e] += r.outN;
      this.finish[e] = -1;
      this.crafts[e]++;
      this.nProduced += r.outN;
    }
    const c = this.cellOf(e);
    if (this.outN[e] > 0) {
      const d = this.dir[e];
      const t = this.nb(c, d);
      if (t >= 0 && this.offer(t, d, r.out, 0, d)) {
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
        this.nConsumed += a[1] + (b ? b[1] : 0);
        this.finish[e] = this.tick + r.ticks;
        this.timers.push(this.finish[e] * TKEY + e);
        this.wakeCell(c);
      }
    }
  }

  /**
   * Máy bộ luật 2: tiến độ theo ĐƠN VỊ CÔNG (mẻ cần ticks · Q, mỗi tick tích s = tỷ lệ cấp của thành phần điện; mẻ bắt đầu ở t
   * tích đơn vị đầu ở t + 1). Hai đầu vào trừ nguyên tử khi bắt đầu; đồng sản phẩm cần đủ chỗ CẢ HAI đầu ra trước mỗi mẻ.
   */
  private runMachine2(e: number) {
    const r = RECIPES[this.p0[e]];
    if (!r) return;
    const c = this.cellOf(e);
    if (this.finish[e] >= 0 && this.finish[e] <= this.tick) {
      this.wRem[e] -= (this.tick - this.wLast[e]) * this.wRate[e];
      this.wLast[e] = this.tick;
      if (this.wRem[e] <= 0) {
        this.wRem[e] = 0;
        this.outN[e] += r.outN;
        if (r.out2) this.outB[e] += r.out2N ?? 1;
        this.finish[e] = -1;
        this.crafts[e]++;
        this.nProduced += r.outN + (r.out2 ? (r.out2N ?? 1) : 0);
        if (this.trace) this.mbCraftDone(e, r.outN, r.out2 ? (r.out2N ?? 1) : 0);
        if (this.x3) {
          this.x3.lastEnd[e] = this.tick;
          if (r.fout) fluidPut(this, e, r);
        }
        this.notifyPick(c);
      } else {
        // (không xảy ra: hẹn đúng hạn) — hẹn lại theo tỷ lệ hiện tại
        this.finish[e] = this.wRate[e] > 0 ? this.tick + Math.ceil(this.wRem[e] / this.wRate[e]) : -2;
        if (this.finish[e] >= 0) this.timers.push(this.finish[e] * TKEY + e);
      }
    }
    const d = this.dir[e];
    if (this.outN[e] > 0) {
      const t = this.outCell(c, d);
      if (t >= 0 && this.offer(t, d, r.out, this.trace ? this.mBorn[e * MB + 8] : 0, d * 2)) {
        this.outN[e]--;
        // hàng tick xuất phát của thành phẩm có 2 ô: mẻ lớn (lò nung, bộ luật 3) kẹp lại — bộ luật 2 luôn ≤ 2 (không đổi)
        if (this.trace) this.mbShift(e, 8, 1, Math.min(2, this.outN[e] + 1));
        if (this.outN[e] > 0) this.stayEnt(e);
      } else this.wait(t, e);
    }
    if (this.outB[e] > 0 && r.out2) {
      const d2 = (d + 1) & 3;
      const t = this.outCell(c, d2);
      if (t >= 0 && this.offer(t, d2, r.out2, this.trace ? this.mBorn[e * MB + 10] : 0, d2 * 2)) {
        this.outB[e]--;
        if (this.trace) this.mbShift(e, 10, 1, Math.min(2, this.outB[e] + 1));
        if (this.outB[e] > 0) this.stayEnt(e);
      } else this.wait(t, e);
    }
    if (this.finish[e] === -1 && this.outN[e] + r.outN <= outCapOf(r) && (!r.out2 || this.outB[e] + (r.out2N ?? 1) <= OUT_CAP)) {
      const a = r.inputs[0];
      const b = r.inputs[1];
      // lò mẻ (bộ luật 3): nguội (chưa chạy / rảnh quá `cool` tick) → làm nóng lại: thêm `preheat` tick + `preheatFin` lưu chất
      let cold = false;
      if (r.preheat && this.x3) {
        const le = this.x3.lastEnd[e];
        cold = le < 0 || this.tick - le > (r.cool ?? 0);
      }
      // bộ luật 3: lưu chất vào (fin) trừ nguyên tử CÙNG lúc với nguyên liệu — kiểm sau cùng (chỉ trừ khi món đã đủ)
      if (a && this.bufA[e] >= a[1] && (!b || this.bufB[e] >= b[1]) && (!r.fout || fluidRoom(this, e, r)) && (!r.fin || fluidTake(this, e, r, cold ? (r.preheatFin ?? 0) : 0))) {
        if (this.trace) this.mbStart(e, a[1], b ? b[1] : 0);
        this.bufA[e] -= a[1];
        if (b) this.bufB[e] -= b[1];
        this.nConsumed += a[1] + (b ? b[1] : 0);
        const tk = r.ticks + (cold ? (r.preheat ?? 0) : 0);
        this.wRem[e] = tk * POWER_Q;
        this.wLast[e] = this.tick;
        const s = this.wRate[e];
        this.finish[e] = s > 0 ? this.tick + Math.ceil(this.wRem[e] / s) : -2;
        if (this.finish[e] >= 0) this.timers.push(this.finish[e] * TKEY + e);
        this.wakeCell(c);
      }
    }
    this.setReason(e, this.machineReason(e, r));
  }

  machineReason(e: number, r = RECIPES[this.p0[e]]): number {
    if (!r) return REASON.STARVED;
    if (this.finish[e] !== -1) return this.wRate[e] > 0 ? REASON.WORK : REASON.NOPOWER;
    if (this.outN[e] + r.outN > outCapOf(r) || (r.out2 && this.outB[e] + (r.out2N ?? 1) > OUT_CAP)) return REASON.OUTFULL;
    return REASON.STARVED;
  }
  /** đổi lý do (bộ đếm theo sự kiện: cộng dồn số tick của lý do cũ) */
  setReason(e: number, r: number) {
    const o = this.reason[e];
    if (o === r) return;
    this.racc[e * N_REASON + o] += this.tick - this.since[e];
    this.reason[e] = r;
    this.since[e] = this.tick;
  }
  /** số tick theo lý do tới hiện tại */
  reasonTicks(e: number, r: number) {
    return this.racc[e * N_REASON + r] + (this.reason[e] === r ? this.tick - this.since[e] : 0);
  }

  // ── truy dấu tick xuất phát trong máy (trace) ──
  private mbPush(e: number, off: number, n: number, v: number) {
    this.mBorn[e * MB + off + n] = v;
  }
  mbShift(e: number, off: number, k: number, n: number) {
    const b = e * MB + off;
    for (let i = 0; i + k < n; i++) this.mBorn[b + i] = this.mBorn[b + i + k];
  }
  private mbStart(e: number, ka: number, kb: number) {
    const b = e * MB;
    let m = 2147483647;
    for (let i = 0; i < ka; i++) m = Math.min(m, this.mBorn[b + i]);
    for (let i = 0; i < kb; i++) m = Math.min(m, this.mBorn[b + 4 + i]);
    this.mbShift(e, 0, ka, this.bufA[e]);
    this.mbShift(e, 4, kb, this.bufB[e]);
    this.mBorn[b + 12] = m === 2147483647 ? this.tick : m;
  }
  private mbCraftDone(e: number, n1: number, n2: number) {
    const b = e * MB;
    const v = this.mBorn[b + 12];
    for (let i = 0; i < n1; i++) this.mbPush(e, 8, Math.min(1, this.outN[e] - n1 + i), v);
    for (let i = 0; i < n2; i++) this.mbPush(e, 10, Math.min(1, this.outB[e] - n2 + i), v);
  }

  /** bộ chia giai đoạn 0 (bộ luật 1) — giữ nguyên */
  private runSplit1(e: number) {
    const item = this.held[e];
    if (!item) return;
    const c = this.cellOf(e);
    const base = this.dir[e];
    for (let k = 0; k < 3; k++) {
      const o = (this.rr[e] + k) % 3;
      const d = (base + 3 + o) & 3; // 0: trái, 1: trước, 2: phải
      const t = this.nb(c, d);
      if (t >= 0 && this.offer(t, d, item, 0, d)) {
        this.held[e] = 0;
        this.rr[e] = (o + 1) % 3;
        this.crafts[e]++;
        this.wakeCell(c);
        return;
      }
    }
    for (let o = 0; o < 3; o++) this.wait(this.nb(c, (base + 3 + o) & 3), e);
  }

  /** bộ chia bộ luật 2: luân phiên / ưu tiên (fallback luân phiên 2 ngả còn lại) / lọc theo loại */
  private runSplit2(e: number) {
    const item = this.held[e];
    if (!item) return;
    // bộ luật 3: bộ chia có mạch logic trỏ vào = GHI ĐƯỜNG — tín hiệu 1 → chỉ ngả trái, 0 → chỉ ngả phải
    if (this.x3 && this.x3.ctl[e] >= 0) {
      const o = this.x3.ctl[e] ? 0 : 2;
      if (this.splitTry(e, o, item)) return this.splitDone(e);
      return this.wait(this.outCell(this.cellOf(e), (this.dir[e] + 3 + o) & 3), e);
    }
    const mode = this.p0[e];
    if (mode === SPLIT_MODE.RR) {
      for (let k = 0; k < 3; k++) {
        const o = (this.rr[e] + k) % 3;
        if (this.splitTry(e, o, item)) {
          this.rr[e] = (o + 1) % 3;
          return this.splitDone(e);
        }
      }
      return this.splitWait(e);
    }
    let main = -1;
    if (mode === SPLIT_MODE.PRIORITY) main = this.p1[e];
    else if (mode === SPLIT_MODE.FILTER && item === this.p1[e] >> 2) {
      // món khớp CHỈ đi ngả chỉ định (chặn đầu hàng nếu ngả đó đầy)
      if (this.splitTry(e, this.p1[e] & 3, item)) return this.splitDone(e);
      return this.wait(this.outCell(this.cellOf(e), (this.dir[e] + 3 + (this.p1[e] & 3)) & 3), e);
    }
    if (mode === SPLIT_MODE.PRIORITY && this.splitTry(e, main, item)) return this.splitDone(e);
    // fallback: luân phiên trên hai ngả còn lại; con trỏ chỉ tiến khi fallback thành công
    const ex = mode === SPLIT_MODE.PRIORITY ? main : this.p1[e] & 3;
    for (let k = 0; k < 2; k++) {
      const j = (this.rr[e] + k) & 1;
      const o = j === 0 ? (ex === 0 ? 1 : 0) : ex === 2 ? 1 : 2;
      if (this.splitTry(e, o, item)) {
        this.rr[e] = (j + 1) & 1;
        return this.splitDone(e);
      }
    }
    this.splitWait(e);
  }
  /** thử đưa món sang ngả o (0 trái, 1 trước, 2 phải): băng / máy… hoặc giao dịch với tay gắp Ready đặt ở ngả đó */
  private splitTry(e: number, o: number, item: number) {
    const c = this.cellOf(e);
    const d = (this.dir[e] + 3 + o) & 3;
    const t = this.outCell(c, d);
    if (t < 0) return false;
    const f = this.cell[this.at(t)];
    if (f >= 0 && this.kind[f] === KIND.INSERTER) return tryPushToInserter(this, f, c, item, this.heldBorn[e]);
    return this.offer(t, d, item, this.heldBorn[e], d * 2);
  }
  private splitDone(e: number) {
    this.held[e] = 0;
    this.crafts[e]++;
    this.wakeCell(this.cellOf(e));
  }
  private splitWait(e: number) {
    const c = this.cellOf(e);
    const base = this.dir[e];
    for (let o = 0; o < 3; o++) this.wait(this.outCell(c, (base + 3 + o) & 3), e);
  }

  private runChest(e: number) {
    const q = this.chest.get(e);
    if (!q || !q.n) return;
    const c = this.cellOf(e);
    const d = this.dir[e];
    const t = this.ruleset === 1 ? this.nb(c, d) : this.outCell(c, d);
    if (t >= 0 && this.offer(t, d, q.item[q.head], this.trace ? q.born[q.head] : 0, this.ruleset === 1 ? d : d * 2)) {
      this.chestShift(q);
      this.crafts[e]++;
      this.wakeCell(c);
      if (q.n) this.stayEnt(e);
    } else this.wait(t, e);
  }
  chestShift(q: ChestQ) {
    q.head = q.head + 1 === q.item.length ? 0 : q.head + 1;
    q.n--;
  }

  /**
   * Đưa một món vào ô t, đi theo hướng d. `port` = cổng của kẻ đưa ở chỗ gộp (bộ luật 1: hướng; bộ luật 2: hướng · 2 + tay dài).
   * Băng: chỉ nhận ở đầu đoạn, không nhận từ phía trước. Máy / kho / bộ chia: không nhận từ mặt đầu ra. Tay gắp không nhận (trừ
   * giao dịch với bộ chia — tryPushToInserter). Trả true nếu ô nhận.
   */
  offer(t: number, d: number, item: number, bornT: number, port: number, ti = this.at(t)): boolean {
    const e = this.cell[ti];
    if (e < 0) return false;
    const k = this.kind[e];
    switch (k) {
      case KIND.BELT:
      case KIND.TUNNEL:
      case KIND.BRIDGE: {
        if (d === opposite(this.dir[e])) return false;
        const s = this.segOf[ti];
        if (s < 0 || this.segIdx[ti] !== 0) return false;
        // miệng ra chỉ nhận từ lòng cặp; miệng vào nhận từ sau và nạp cạnh (giống ô băng — chơi thử C: B3)
        if (k !== KIND.BELT && this.p0[e] !== 0) return false;
        const L = this.segLen[s];
        const n = this.rbCnt[s];
        const spd = this.segSpd[s];
        let g: number;
        let p: number;
        if (n > 0) {
          if (this.segSum[s] + GAP > L + spd) return false;
          p = Math.max(L, this.segSum[s] + GAP);
          g = p - this.segSum[s];
        } else {
          p = L;
          g = L;
        }
        // chỗ gộp: nhường cổng được ưu tiên hơn nếu nó đang có món chờ sát mép (luân phiên, không đói)
        const mask = this.headIn[ti];
        if (mask & (mask - 1)) {
          const rr = this.headRr[ti];
          const P = this.ruleset === 1 ? 4 : 8;
          for (let kk = 0; kk < P; kk++) {
            const pp = (rr + kk) % P;
            if (pp === port) break;
            if ((mask >> pp) & 1 && this.portReady(t, pp)) return false;
          }
          this.headRr[ti] = (port + 1) % P;
        }
        const i = this.rbOff[s] + ((this.rbHead[s] + n) % this.rbCap[s]);
        this.gap[i] = g;
        this.itm[i] = item;
        this.mv[i] = 0;
        this.born[i] = this.trace ? bornT : 0;
        this.rbCnt[s] = n + 1;
        this.segSum[s] = p;
        this.wakeSeg(s);
        if (this.ruleset === 2 && this.segTiles[s] === 1) this.notifyPick(t);
        return true;
      }
      case KIND.SPLIT: {
        if (d !== this.dir[e] || this.held[e]) return false;
        this.held[e] = item;
        this.heldBorn[e] = bornT;
        this.wakeEnt(e);
        return true;
      }
      case KIND.MACHINE: {
        if (d === opposite(this.dir[e])) return false;
        const r = RECIPES[this.p0[e]];
        if (!r) return false;
        if (r.out2 && d === opposite((this.dir[e] + 1) & 3)) return false;
        const a = r.inputs[0];
        const b = r.inputs[1];
        if (a && a[0] === item && this.bufA[e] < a[1] * IN_MULT) {
          if (this.trace) this.mbPush(e, 0, this.bufA[e], bornT);
          this.bufA[e]++;
          this.wakeEnt(e);
          return true;
        }
        if (b && b[0] === item && this.bufB[e] < b[1] * IN_MULT) {
          if (this.trace) this.mbPush(e, 4, this.bufB[e], bornT);
          this.bufB[e]++;
          this.wakeEnt(e);
          return true;
        }
        return false;
      }
      case KIND.CHEST: {
        if (d === opposite(this.dir[e])) return false;
        const q = this.chest.get(e)!;
        if (q.n >= this.p0[e] || q.n >= q.item.length) return false;
        const j = (q.head + q.n) % q.item.length;
        q.item[j] = item;
        if (this.trace) q.born[j] = bornT;
        q.n++;
        this.wakeEnt(e);
        if (this.ruleset === 2) this.notifyPick(t);
        return true;
      }
      case KIND.LAUNCH:
        return !!this.x5 && launchOffer(this, e, d, item, bornT);
      case KIND.SINK: {
        if (this.p0[e] && this.p0[e] !== item) return false;
        if (this.ruleset === 2 && this.p2[e]) {
          // bến theo vé: tối đa một món tại mỗi tick vé
          if (!this.isEvent(this.p2[e] - 1, this.tick) || this.tkLast[e] === this.tick) return false;
          this.tkLast[e] = this.tick;
        }
        this.got[e * ITEM_COUNT + item]++;
        this.nDelivered++;
        if (this.ruleset === 2) {
          if (this.firstAt[e] < 0) this.firstAt[e] = this.tick;
          if (this.trace && bornT >= this.latFrom && bornT < this.latTo) {
            const h = this.lat.get(e);
            if (h) h[Math.min(LAT_MAX, this.tick - bornT)]++;
          }
        }
        this.crafts[e]++;
        return true;
      }
    }
    return false;
  }

  /** cổng pp của ô đầu đoạn t có món đang chờ giao không (đọc trạng thái — như nhau ở chế độ ngủ / không ngủ) */
  portReady(t: number, pp: number): boolean {
    if (this.ruleset === 1) return this.inputReady(t, pp);
    const d = pp >> 1;
    const src = this.nbk(t, opposite(d), (pp & 1) + 1);
    if (src < 0) return false;
    const f = this.cell[this.at(src)];
    if (f >= 0 && this.kind[f] === KIND.INSERTER) return insReady(this, f);
    return (pp & 1) === 0 && this.inputReady(t, d);
  }

  /** nguồn đi vào ô t theo hướng d (từ ô kề phía sau) có món đang chờ giao không */
  private inputReady(t: number, d: number): boolean {
    const n = this.nb(t, opposite(d));
    if (n < 0) return false;
    const ni = this.at(n);
    const e = this.cell[ni];
    if (e < 0) return false;
    switch (this.kind[e]) {
      case KIND.BELT:
      case KIND.TUNNEL:
      case KIND.BRIDGE: {
        const s = this.segOf[ni];
        return s >= 0 && this.rbCnt[s] > 0 && this.gap[this.rbOff[s] + this.rbHead[s]] === 0;
      }
      case KIND.MACHINE:
        if (this.ruleset === 2 && this.dir[e] !== d) return this.outB[e] > 0;
        return this.outN[e] > 0;
      case KIND.SOURCE:
        return this.outN[e] > 0;
      case KIND.SPLIT:
        return this.held[e] > 0;
      case KIND.CHEST:
        return (this.chest.get(e)?.n ?? 0) > 0;
      case KIND.CATCH:
        return rs5Ready(this, e);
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
    const spd = this.segSpd[s];
    // 1) di chuyển: bắt đầu từ món đầu tiên chưa nén; món nào đi đủ tốc độ thì mọi món sau cũng vậy (dừng duyệt)
    let i = this.segPrefix[s];
    const walk = i;
    let prev = 0;
    let broke = false;
    for (; i < n; i++) {
      const j = off + ((head + i) % cap);
      let slack = i === 0 ? gap[j] : gap[j] - GAP + prev;
      if (slack < 0) slack = 0;
      const d = slack < spd ? slack : spd;
      gap[j] += (i === 0 ? 0 : prev) - d;
      this.mv[j] = d;
      prev = d;
      if (d === spd) {
        broke = true;
        i++;
        break;
      }
    }
    this.segWalk[s] = walk;
    this.segFull[s] = broke ? i : n;
    this.segSum[s] -= broke ? spd : prev;
    // 2) món đầu ra đã tới mép → giao cho ô phía trước
    const j0 = off + head;
    if (gap[j0] === 0) {
      const out = this.segOut[s];
      const od = this.dir[this.cell[this.segLS[s]]];
      if (out >= 0 && this.offer(out, od, this.itm[j0], this.born[j0], this.ruleset === 1 ? od : od * 2, this.segOS[s])) {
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
    if (this.waiters.has(this.segHS[s]) && (cnt === 0 || this.segSum[s] + GAP <= this.segLen[s] + spd)) this.wakeCell(headCell);
    // 3b) ô đuôi có món → đánh thức tay gắp chờ lấy ở đó
    if (cnt > 0 && this.ruleset === 2) {
      const tail = this.tileList[this.segStart[s] + this.segTiles[s] - 1];
      if (tail >= 0 && this.pickWaiters.has(this.segLS[s]) && (this.segTiles[s] === 1 || gap[off + this.rbHead[s]] < SUB)) this.notifyPick(tail);
    }
    // 4) ngủ khi rỗng, hoặc đầu bị chặn và mọi món đã nén
    if (cnt === 0) return;
    if (this.segBlocked[s] && this.segPrefix[s] >= cnt) {
      this.wait(this.segOut[s], -this.segKey[s] - 1);
      return;
    }
    const key = this.segKey[s];
    const ki = this.segKX[s];
    if (!this.sInNextK[ki]) {
      this.sInNextK[ki] = 1;
      this.sNext.push(key);
    }
  }

  // ───────────── món trên đoạn: thu / đặt lại (topo.ts, seed, ảnh chụp) ─────────────

  /**
   * Thu các món của đoạn s vào `out` theo bộ 4 số: ô neo, quãng tới mép ra của ô neo, loại, tick xuất phát.
   * Ô neo = ô thật gần nhất về phía đầu vào (món trong lòng hầm / cầu neo vào miệng vào, quãng âm).
   */
  collectSegItems(s: number, out: number[]): number[] {
    const n = this.rbCnt[s];
    if (!n) return out;
    const tiles = this.segTiles[s];
    const st = this.segStart[s];
    let p = 0;
    for (let i = 0; i < n; i++) {
      const j = this.rbOff[s] + ((this.rbHead[s] + i) % this.rbCap[s]);
      p += this.gap[j];
      let ti = tiles - 1 - Math.min(tiles - 1, Math.floor(p / SUB));
      while (ti > 0 && this.tileList[st + ti] < 0) ti--;
      out.push(this.tileList[st + ti], p - (tiles - 1 - ti) * SUB, this.itm[j], this.born[j]);
    }
    return out;
  }
  /** xoá hàng đợi của đoạn s (không đổi cấu trúc) */
  resetSegItems(s: number) {
    this.rbHead[s] = 0;
    this.rbCnt[s] = 0;
    this.segSum[s] = 0;
    this.segPrefix[s] = 0;
  }
  /**
   * Đặt các món (bộ 4 số như collectSegItems) vào các đoạn hiện có: theo đoạn, sắp theo vị trí, giữ khoảng cách tối thiểu
   * (món thừa / ô không còn băng = mất). Đúng quy tắc dựng lại của giai đoạn 0.
   */
  placeItems(items: number[]) {
    const cnt = items.length >> 2;
    if (!cnt) return;
    const segs = new Int32Array(cnt);
    const ps = new Int32Array(cnt);
    const order: number[] = [];
    for (let q = 0; q < cnt; q++) {
      const c = items[q * 4];
      const s = c >= 0 && c < this.N ? this.segOf[this.at(c)] : -1;
      if (s < 0) {
        this.lost++;
        segs[q] = -1;
        continue;
      }
      segs[q] = s;
      ps[q] = (this.segTiles[s] - 1 - this.segIdx[this.at(c)]) * SUB + items[q * 4 + 1];
      order.push(q);
    }
    order.sort((a, b) => segs[a] - segs[b] || ps[a] - ps[b] || items[a * 4 + 2] - items[b * 4 + 2] || items[a * 4 + 3] - items[b * 4 + 3]);
    let i = 0;
    while (i < order.length) {
      const s = segs[order[i]];
      let last = -GAP;
      let sum = 0;
      let n = 0;
      const L = this.segLen[s];
      const spd = this.segSpd[s];
      for (; i < order.length && segs[order[i]] === s; i++) {
        const q = order[i];
        const p0 = ps[q];
        const p = n === 0 ? Math.max(0, p0) : Math.max(p0, last + GAP);
        if (p > L + spd || n >= this.rbCap[s]) {
          this.lost++;
          continue;
        }
        const j = this.rbOff[s] + n;
        this.gap[j] = p - sum;
        this.itm[j] = items[q * 4 + 2];
        this.born[j] = items[q * 4 + 3];
        this.mv[j] = 0;
        sum = p;
        last = p;
        n++;
      }
      this.rbHead[s] = 0;
      this.rbCnt[s] = n;
      this.segSum[s] = sum;
      this.segPrefix[s] = 0;
    }
  }

  // ───────────── đo, băm, ảnh chụp ─────────────

  /** số món đang trên băng (kể cả trong lòng hầm / trên cầu) */
  itemsOnBelts() {
    let n = 0;
    for (let s = 0; s < this.segN; s++) n += this.rbCnt[s];
    return n;
  }

  /** món đang nằm trong máy / bộ chia / kho / tay gắp / nguồn chờ ở cửa xuất? (không gồm nguồn — nguồn chưa "nhả") */
  itemsInside() {
    let n = 0;
    for (let e = 0; e < this.maxId; e++) {
      const k = this.kind[e];
      if (k === KIND.MACHINE) n += this.bufA[e] + this.bufB[e] + this.outN[e] + this.outB[e];
      else if (k === KIND.SPLIT || k === KIND.INSERTER) n += this.held[e] ? 1 : 0;
      else if (k === KIND.CHEST) n += this.chest.get(e)?.n ?? 0;
    }
    if (this.x4) n += this.x4.cargo();
    if (this.x5) n += this.x5.cargo();
    return n;
  }

  /** trạng thái hiển thị + tiến độ (0..1) */
  entState(e: number): [number, number] {
    const k = this.kind[e];
    if (k === KIND.MACHINE) {
      const r = RECIPES[this.p0[e]];
      if (this.ruleset === 2 && r && this.finish[e] !== -1) {
        const total = r.ticks * POWER_Q;
        const rem = this.wRem[e] - (this.tick - this.wLast[e]) * this.wRate[e];
        return [this.wRate[e] > 0 ? ST.WORK : ST.BLOCKED, Math.max(0, Math.min(1, 1 - rem / total))];
      }
      if (this.finish[e] >= 0) return [ST.WORK, r ? 1 - (this.finish[e] - this.tick) / r.ticks : 0];
      if (r && (this.outN[e] + r.outN > outCapOf(r) || (r.out2 && this.outB[e] + (r.out2N ?? 1) > OUT_CAP))) return [ST.BLOCKED, 1];
      return [ST.IDLE, 0];
    }
    if (k === KIND.SOURCE) {
      if (this.ruleset === 2 && this.p2[e]) return [ST.WORK, 0];
      if (this.outN[e] > 0) return [ST.BLOCKED, 1];
      const per = sourceGap(this.p1[e], Math.max(0, this.crafts[e] - 1));
      return [ST.WORK, this.finish[e] >= 0 ? Math.max(0, 1 - (this.finish[e] - this.tick) / per) : 0];
    }
    if (k === KIND.SPLIT) return [this.held[e] ? ST.BLOCKED : ST.IDLE, 0];
    if (k === KIND.CHEST) {
      const q = this.chest.get(e);
      return [q && q.n ? ST.WORK : ST.IDLE, q ? q.n / Math.max(1, this.p0[e]) : 0];
    }
    if (k === KIND.INSERTER) {
      const st = this.iSt[e];
      const sw = this.finish[e] >= 0 ? Math.max(0, Math.min(1, 1 - (this.finish[e] - this.tick) / 12)) : 0;
      if (st === INS_ST.HOLD) return [ST.BLOCKED, 1];
      if (st === INS_ST.OUT) return [ST.WORK, sw * 0.5];
      if (st === INS_ST.BACK) return [ST.WORK, 0.5 + sw * 0.5];
      return [ST.IDLE, 0];
    }
    return [ST.IDLE, 0];
  }

  chestCount(e: number) {
    return this.chest.get(e)?.n ?? 0;
  }
  /** món trong kho theo thứ tự FIFO */
  chestItems(e: number): number[] {
    const q = this.chest.get(e);
    if (!q) return [];
    const out: number[] = [];
    for (let i = 0; i < q.n; i++) out.push(q.item[(q.head + i) % q.item.length]);
    return out;
  }

  /** mô tả cổng của thực thể e (ports.ts) — bóng ma / hiển thị đọc cùng luật lõi dùng */
  ports(e: number): PortInfo {
    return entPorts(this, e);
  }

  /**
   * Khoá của mọi đoạn đang sống theo thứ tự tăng (= quét segAtKey theo khoá ở lưới đặc) — O(số đoạn), không phụ thuộc cỡ lưới.
   */
  liveKeys(): Int32Array {
    let n = 0;
    for (let s = 0; s < this.segN; s++) if (this.segAlive[s]) n++;
    const out = new Int32Array(n);
    n = 0;
    for (let s = 0; s < this.segN; s++) if (this.segAlive[s]) out[n++] = this.segKey[s];
    return out.sort();
  }
  /** con trỏ gộp khác 0 theo ô logic tăng: [ô, giá trị]… */
  rrCells(): number[] {
    const out: number[] = [];
    if (this.pg) {
      for (const c of this.pg.order()) {
        const v = this.headRr[this.pg.at(c)];
        if (v) out.push(c, v);
      }
    } else for (let c = 0; c < this.N; c++) if (this.headRr[c]) out.push(c, this.headRr[c]);
    return out;
  }

  /**
   * băm FNV-1a 32 bit của toàn bộ trạng thái có ý nghĩa (không gồm cờ lập lịch / số liệu hiển thị / truy dấu).
   * `withTerrain = false` bỏ phần địa hình (bộ luật 2) — đối chiếu lưới theo trang với lưới đặc (lưới theo trang băm địa hình bằng sổ
   * sửa địa hình, phần còn lại là hàm của nguồn địa hình nằm ngoài lõi).
   */
  hash(withTerrain = true): number {
    // bộ luật 1: như giai đoạn 0 (băm cấu trúc đã dựng, không ép dựng lại); bộ luật 2: luôn băm cấu trúc hiện hành
    if (this.ruleset === 2 && this.topoDirty) rebuildTopo(this);
    let h = 0x811c9dc5;
    const mix = (v: number) => {
      v |= 0;
      for (let k = 0; k < 4; k++) {
        h ^= (v >>> (k * 8)) & 0xff;
        h = Math.imul(h, 0x01000193);
      }
    };
    const rs2 = this.ruleset === 2;
    if (rs2) mix(0x52533200);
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
      for (let i = 0; i < (rs2 ? (this.rs3 ? ITEM_COUNT : ITEM_COUNT_V2) : ITEM_COUNT_V1); i++) mix(this.got[e * ITEM_COUNT + i]);
      const q = this.chest.get(e);
      if (q) {
        mix(q.n);
        for (let i = 0; i < q.n; i++) mix(q.item[(q.head + i) % q.item.length]);
      }
      if (rs2) {
        mix(this.p2[e]);
        mix(this.locked[e]);
        mix(this.outB[e]);
        mix(this.iSt[e]);
        mix(this.wRem[e]);
        mix(this.wLast[e]);
        mix(this.wRate[e]);
        mix(this.cnt2[e]);
        mix(this.tkPrev[e]);
        mix(this.tkLast[e]);
      }
    }
    const rr = this.rrCells();
    for (let i = 0; i < rr.length; i++) mix(rr[i]);
    // đoạn theo khoá chính tắc (= thứ tự id của giai đoạn 0)
    const keys = this.liveKeys();
    for (let q = 0; q < keys.length; q++) {
      const s = this.segAtKey[this.kx(keys[q])];
      const n = this.rbCnt[s];
      mix(n);
      for (let i = 0; i < n; i++) {
        const j = this.rbOff[s] + ((this.rbHead[s] + i) % this.rbCap[s]);
        mix(this.gap[j]);
        mix(this.itm[j]);
      }
    }
    if (rs2) {
      mix(this.gridPower ? 1 : 0);
      if (!withTerrain) {
        // bỏ địa hình
      } else if (this.pg) {
        for (const [c, v] of [...this.terr].sort((a, b) => a[0] - b[0])) {
          const t = ((v >>> 8) & 255) | (((v >>> 16) & 255) << 8) | (((v >>> 24) & 255) << 16) | ((v & 255) << 24);
          if (t) {
            mix(c);
            mix(t);
          }
        }
      } else
        for (let c = 0; c < this.N; c++) {
          const t = this.height[c] | (this.tflags[c] << 8) | (this.ramp[c] << 16) | (this.land[c] << 24);
          if (t) {
            mix(c);
            mix(t);
          }
        }
      mix(this.energyAcc % 4294967296);
      mix(Math.floor(this.energyAcc / 4294967296));
      mix(this.script.length - this.scriptAt);
    }
    if (this.x3) rs3Hash(this, mix);
    if (this.x4) rs4Hash(this, mix);
    if (this.x5) rs5Hash(this, mix);
    if (this.ext) mix(this.ext.hash());
    return h >>> 0;
  }

  /** món trên băng dạng ảnh chụp (v1: bộ 3; v2: bộ 4) */
  collectItems(v2: boolean): number[] {
    if (this.topoDirty) rebuildTopo(this);
    const out: number[] = [];
    const tmp: number[] = [];
    const keys = this.liveKeys();
    for (let q = 0; q < keys.length; q++) {
      const s = this.segAtKey[this.kx(keys[q])];
      tmp.length = 0;
      this.collectSegItems(s, tmp);
      for (let i = 0; i < tmp.length; i += 4) {
        out.push(tmp[i], tmp[i + 1], tmp[i + 2]);
        if (v2) out.push(tmp[i + 3]);
      }
    }
    return out;
  }

  snapshot(): Snapshot {
    if (this.topoDirty) rebuildTopo(this);
    const got: [number, number[]][] = [];
    const gotN = this.ruleset === 1 ? ITEM_COUNT_V1 : this.rs3 ? ITEM_COUNT : ITEM_COUNT_V2;
    for (let e = 0; e < this.maxId; e++) if (this.kind[e] === KIND.SINK) got.push([e, Array.from(this.got.subarray(e * ITEM_COUNT, e * ITEM_COUNT + gotN))]);
    const rrc = this.rrCells();
    const rr: [number, number][] = [];
    for (let i = 0; i < rrc.length; i += 2) rr.push([rrc[i], rrc[i + 1]]);
    // lưới theo trang: địa hình = nguồn của bên gọi + sổ sửa (không chép mảng W × H)
    const paged = this.pg ? { paged: { bits: this.pg.bits, terr: [...this.terr].sort((a, b) => a[0] - b[0]).flat() } } : {};
    const terrain = (a: Uint8Array) => (this.pg ? [] : Array.from(a));
    if (this.ruleset === 1) {
      const ents: number[] = [];
      for (let e = 0; e < this.maxId; e++) {
        if (!this.kind[e]) continue;
        ents.push(e, this.kind[e], this.dir[e], this.ex[e], this.ey[e], this.p0[e], this.p1[e], this.locked[e], this.bufA[e], this.bufB[e], this.outN[e], this.finish[e], this.rr[e], this.held[e], this.crafts[e]);
      }
      return {
        v: 1,
        W: this.W,
        H: this.H,
        tick: this.tick,
        land: terrain(this.land),
        ...paged,
        maxId: this.maxId,
        free: [...this.free],
        ents,
        chests: [...this.chest.keys()].sort((a, b) => a - b).map((e) => [e, this.chestItems(e)] as [number, number[]]),
        got,
        items: this.collectItems(false),
        lost: this.lost,
        limits: { ...this.limits },
        rr,
      };
    }
    const ents: number[] = [];
    const reasons: number[] = [];
    const mborn: number[] = [];
    const lat: number[] = [];
    for (let e = 0; e < this.maxId; e++) {
      if (!this.kind[e]) continue;
      ents.push(
        e,
        this.kind[e],
        this.dir[e],
        this.ex[e],
        this.ey[e],
        this.p0[e],
        this.p1[e],
        this.p2[e],
        this.locked[e],
        this.bufA[e],
        this.bufB[e],
        this.outN[e],
        this.outB[e],
        this.finish[e],
        this.rr[e],
        this.held[e],
        this.crafts[e],
        this.iSt[e],
        this.wRem[e],
        this.wLast[e],
        this.wRate[e],
        this.cnt2[e],
        this.tkPrev[e],
        this.tkLast[e],
        this.heldBorn[e],
        this.firstAt[e],
      );
      if (this.kind[e] === KIND.MACHINE || this.kind[e] === KIND.INSERTER) {
        reasons.push(e, this.reason[e], this.since[e]);
        for (let r = 0; r < N_REASON; r++) reasons.push(this.racc[e * N_REASON + r]);
      }
      if (this.trace && this.kind[e] === KIND.MACHINE) mborn.push(e, ...Array.from(this.mBorn.subarray(e * MB, e * MB + MB)));
      const h = this.lat.get(e);
      if (h) {
        const pairs: number[] = [];
        for (let i = 0; i < h.length; i++) if (h[i]) pairs.push(i, h[i]);
        lat.push(e, pairs.length >> 1, ...pairs);
      }
    }
    const chests: [number, number[], number[]][] = [];
    for (const e of [...this.chest.keys()].sort((a, b) => a - b)) {
      const q = this.chest.get(e)!;
      const it: number[] = [];
      const bo: number[] = [];
      for (let i = 0; i < q.n; i++) {
        const j = (q.head + i) % q.item.length;
        it.push(q.item[j]);
        bo.push(this.trace ? q.born[j] : 0);
      }
      chests.push([e, it, bo]);
    }
    return {
      v: 2,
      ruleset: 2,
      W: this.W,
      H: this.H,
      tick: this.tick,
      land: terrain(this.land),
      height: terrain(this.height),
      tflags: terrain(this.tflags),
      ramp: terrain(this.ramp),
      ...paged,
      gridPower: this.gridPower,
      trace: this.trace,
      maxId: this.maxId,
      free: [...this.free],
      ents,
      chests,
      got,
      items: this.collectItems(true),
      lost: this.lost,
      limits: { ...this.limits },
      rr,
      scheds: this.scheds.map((s) => ({ period: s.period, phases: [...s.phases] })),
      script: this.script.slice(this.scriptAt).map((x) => ({ tick: x.tick, cmd: x.cmd })),
      energy: [this.energyAcc, this.energyLast, this.energyDs],
      latFrom: this.latFrom,
      latTo: this.latTo,
      flow: [this.nCreated, this.nConsumed, this.nProduced, this.nDelivered],
      reasons,
      mborn,
      lat,
      ...(this.ext ? { sci: this.ext.snap() } : {}),
      ...(this.x3 ? { rs3: rs3Snap(this) } : {}),
      ...(this.x4 ? { rs4: rs4Snap(this) } : {}),
      ...(this.x5 ? { rs5: rs5Snap(this) } : {}),
    };
  }

  static fromSnapshot(s: Snapshot, opts: SimOptions = {}): FactorySim {
    const v2 = s.v === 2;
    const paged = s.paged ? { ...(opts.paged ?? {}), bits: s.paged.bits } : opts.paged;
    const sim = new FactorySim(s.W, s.H, { ...opts, paged, ruleset: v2 ? (s.ruleset ?? 2) : 1, gridPower: !!s.gridPower, trace: opts.trace ?? !!s.trace, rs3: v2 && !!s.rs3, rs4: v2 && !!s.rs4, rs5: v2 && s.rs5 ? s.rs5.opts : false });
    if (sim.pg) {
      // lưới theo trang: sổ sửa địa hình; ảnh chụp lưới đặc (có mảng địa hình) → ghi các ô khác nguồn thành lệnh sửa
      const t = s.paged?.terr ?? [];
      for (let i = 0; i + 1 < t.length; i += 2) sim.terr.set(t[i], t[i + 1] >>> 0);
      if (!s.paged && s.land.length === s.W * s.H) {
        const src = sim.terrBlock(0, 0, s.W, s.H);
        for (let c = 0; c < s.W * s.H; c++) {
          const land = s.land[c];
          const height = v2 && s.height ? s.height[c] : src.height[c];
          const tflags = v2 && s.tflags ? s.tflags[c] : src.tflags[c];
          const ramp = v2 && s.ramp ? s.ramp[c] : src.ramp[c];
          if (land !== src.land[c] || height !== src.height[c] || tflags !== src.tflags[c] || ramp !== src.ramp[c])
            sim.terr.set(c, (land | (height << 8) | (tflags << 16) | (ramp << 24)) >>> 0);
        }
      }
      if (sim.pagedOpts?.all) {
        // trang cấp sẵn (đối chứng): điền lại địa hình theo sổ sửa vừa nạp
        for (const [c, v] of sim.terr) sim.setCellTerrain(c, { land: v & 255, height: (v >>> 8) & 255, tflags: (v >>> 16) & 255, ramp: (v >>> 24) & 255 });
      }
    } else sim.land.set(s.land);
    if (v2) {
      if (!sim.pg) {
        if (s.height) sim.height.set(s.height);
        if (s.tflags) sim.tflags.set(s.tflags);
        if (s.ramp) sim.ramp.set(s.ramp);
        sim.computeEdges();
      }
      sim.setSchedules(s.scheds ?? []);
      sim.script = (s.script ?? []).map((x) => ({ tick: x.tick, cmd: x.cmd }));
    }
    sim.tick = s.tick;
    sim.limits = { ...s.limits };
    const F = v2 ? ENT_FIELDS_V2 : ENT_FIELDS;
    for (let i = 0; i < s.ents.length; i += F) {
      const a = s.ents.slice(i, i + F);
      const e = a[0];
      sim.maxId = Math.max(sim.maxId, e + 1);
      if (!v2) {
        const [, kind, dir, x, y, p0, p1, locked, bufA, bufB, outN, finish, rr, held, crafts] = a;
        sim.create(y * s.W + x, kind, dir, p0, p1, !!locked, e);
        sim.bufA[e] = bufA;
        sim.bufB[e] = bufB;
        sim.outN[e] = outN;
        sim.finish[e] = finish;
        sim.rr[e] = rr;
        sim.held[e] = held;
        sim.crafts[e] = crafts;
        continue;
      }
      const [, kind, dir, x, y, p0, p1, p2, locked, bufA, bufB, outN, outB, finish, rr, held, crafts, iSt, wRem, wLast, wRate, cnt2, tkPrev, tkLast, heldBorn, firstAt] = a;
      sim.create(y * s.W + x, kind, dir, p0, p1, !!locked, e, p2);
      sim.bufA[e] = bufA;
      sim.bufB[e] = bufB;
      sim.outN[e] = outN;
      sim.outB[e] = outB;
      sim.finish[e] = finish;
      sim.rr[e] = rr;
      sim.held[e] = held;
      sim.crafts[e] = crafts;
      sim.iSt[e] = iSt;
      sim.wRem[e] = wRem;
      sim.wLast[e] = wLast;
      sim.wRate[e] = wRate;
      sim.cnt2[e] = cnt2;
      sim.tkPrev[e] = tkPrev;
      sim.tkLast[e] = tkLast;
      sim.heldBorn[e] = heldBorn;
      sim.firstAt[e] = firstAt;
      if (isPairKind(kind) && p0 === 0) sim.markPairSpan(e, true);
    }
    sim.maxId = s.maxId;
    sim.free = [...s.free];
    sim.timers = new TimerHeap();
    for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] && sim.finish[e] >= 0) sim.timers.push(sim.finish[e] * TKEY + e);
    for (const [e, q, b] of s.chests) {
      const c = sim.chest.get(e);
      if (!c) continue;
      for (let i = 0; i < q.length && i < c.item.length; i++) {
        c.item[i] = q[i];
        if (sim.trace && b) c.born[i] = b[i] ?? 0;
      }
      c.head = 0;
      c.n = Math.min(q.length, c.item.length);
    }
    for (const [e, g] of s.got) sim.got.set(g, e * ITEM_COUNT);
    if (sim.x3 && s.rs3) rs3Load(sim, s.rs3);
    if (sim.x4 && s.rs4) rs4Load(sim, s.rs4);
    if (sim.x5 && s.rs5) rs5Load(sim, s.rs5);
    sim.eHeap = new MinHeap();
    sim.eInCur.fill(0);
    for (const [c, v] of s.rr ?? []) {
      if (sim.pg) sim.ensureAround(c % s.W, (c / s.W) | 0, 0);
      sim.headRr[sim.at(c)] = v;
    }
    if (v2) {
      const r = s.reasons ?? [];
      for (let i = 0; i < r.length; i += 3 + N_REASON) {
        const e = r[i];
        sim.reason[e] = r[i + 1];
        sim.since[e] = r[i + 2];
        for (let k = 0; k < N_REASON; k++) sim.racc[e * N_REASON + k] = r[i + 3 + k];
      }
      const m = s.mborn ?? [];
      if (sim.trace) for (let i = 0; i < m.length; i += 1 + MB) for (let k = 0; k < MB; k++) sim.mBorn[m[i] * MB + k] = m[i + 1 + k];
      const l = s.lat ?? [];
      for (let i = 0; i < l.length; ) {
        const e = l[i];
        const np = l[i + 1];
        const h = sim.lat.get(e);
        for (let k = 0; k < np; k++) if (h) h[l[i + 2 + 2 * k]] = l[i + 3 + 2 * k];
        i += 2 + 2 * np;
      }
      if (s.energy) [sim.energyAcc, sim.energyLast, sim.energyDs] = s.energy;
      sim.latFrom = s.latFrom ?? 0;
      sim.latTo = s.latTo ?? 2147483647;
      if (s.flow) [sim.nCreated, sim.nConsumed, sim.nProduced, sim.nDelivered] = s.flow;
    }
    // dựng toàn bộ cấu trúc + đặt lại món
    sim.topoDirty = sim.topoFull = true;
    sim.pendingItems = v2 ? s.items : toItems4(s.items);
    rebuildTopo(sim);
    if (v2) {
      // điện: tính lại thành phần (tỷ lệ máy đã lưu → không tạo epoch mới); giữ năng lượng tích luỹ đã lưu
      const acc = sim.energyAcc;
      const last = sim.energyLast;
      updatePower(sim, true);
      sim.energyAcc = acc;
      sim.energyLast = last;
    } else sim.powDirty = false;
    sim.lost = s.lost;
    return sim;
  }

  /** tạo bản sao bằng ảnh chụp */
  clone(opts: SimOptions = {}) {
    return FactorySim.fromSnapshot(this.snapshot(), { noSleep: opts.noSleep, checkTopo: opts.checkTopo, trace: opts.trace, paged: this.pagedLike() });
  }
  /** tuỳ chọn lưới theo trang để dựng bản sao cùng nguồn địa hình (null → lưới đặc) */
  pagedLike(): PagedOptions | undefined {
    return this.pagedOpts ? { ...this.pagedOpts, terrain: this.terrSrc } : undefined;
  }

  /** mô tả cấu trúc chính tắc (so dựng lại tăng dần với dựng toàn bộ) */
  canonTopo(): string {
    return canonTopo(this);
  }

  /** số lần đã đối chiếu dựng tăng dần với dựng toàn bộ (cờ checkTopo) */
  topoChecks = 0;
  /** debug: dựng TOÀN BỘ trên bản sao (qua ảnh chụp) và so mô tả chính tắc với cấu trúc tăng dần hiện tại */
  verifyTopo() {
    const ref = FactorySim.fromSnapshot(this.snapshot(), { paged: this.pagedLike() });
    const a = canonTopo(this);
    const b = canonTopo(ref);
    this.topoChecks++;
    if (a !== b) {
      const la = a.split("\n");
      const lb = b.split("\n");
      let i = 0;
      while (i < la.length && la[i] === lb[i]) i++;
      throw new Error(`dựng tăng dần ≠ toàn bộ ở tick ${this.tick}: dòng ${i}\n  tăng dần: ${la[i]?.slice(0, 300)}\n  toàn bộ:  ${lb[i]?.slice(0, 300)}`);
    }
  }

  /** năng lượng đã cấp (J) tới tick hiện tại: Σ D·s / (Q · TPS) */
  energyJ() {
    return (this.energyAcc + this.energyDs * (this.tick - this.energyLast)) / (POWER_Q * 20);
  }

  /** công đã làm của máy (đơn vị công, tính cả mẻ dở) — "% công chuẩn" = Δ / (Δtick · Q) */
  workDone(e: number) {
    const r = RECIPES[this.p0[e]];
    if (!r) return 0;
    const total = r.ticks * POWER_Q;
    let w = this.crafts[e] * total;
    if (this.ruleset === 2 && this.finish[e] !== -1) w += total - Math.max(0, this.wRem[e] - (this.tick - this.wLast[e]) * this.wRate[e]);
    else if (this.ruleset === 1 && this.finish[e] >= 0) w += (r.ticks - (this.finish[e] - this.tick)) * POWER_Q;
    return w;
  }

  // ───────────── xuất cho hiển thị ─────────────

  /**
   * Ghi vị trí mọi món trên băng: [x, y, xTrước, yTrước, loại] theo ô (tâm ô (i, j) = (i + 0,5; j + 0,5)).
   * xTrước = vị trí ở tick trước (nội suy hình ảnh). Món trong lòng HẦM không ghi (camera ẩn), trên cầu vẫn ghi.
   * Trả số món đã ghi (dừng khi đầy bộ đệm).
   */
  /**
   * Ghi món trên băng (x, y, xTrước, yTrước, loại). `view` (ô, [x0, x1) × [y0, y1)) = chỉ món trong khung nhìn (AOI — giảm việc xuất
   * và dung lượng chuyển sang luồng chính); `segBox` (4 số / đoạn: x0, y0, x1, y1 của các ô) bỏ qua nguyên đoạn nằm ngoài khung.
   */
  writeItems(out: Float32Array, view?: { x0: number; y0: number; x1: number; y1: number } | null, segBox?: Int32Array | null): number {
    const max = Math.floor(out.length / 5);
    let k = 0;
    const W = this.W;
    for (let s = 0; s < this.segN && k < max; s++) {
      const n = this.rbCnt[s];
      if (!n || !this.segAlive[s]) continue;
      if (view && segBox && s * 4 + 3 < segBox.length) {
        const b = s * 4;
        if (segBox[b + 2] + 1 < view.x0 || segBox[b] > view.x1 || segBox[b + 3] + 1 < view.y0 || segBox[b + 1] > view.y1) continue;
      }
      const tiles = this.segTiles[s];
      const st = this.segStart[s];
      const moving = this.segDone[s] === this.tick;
      const walk = this.segWalk[s];
      const full = this.segFull[s];
      const spd = this.segSpd[s];
      let p = 0;
      for (let i = 0; i < n && k < max; i++) {
        const j = this.rbOff[s] + ((this.rbHead[s] + i) % this.rbCap[s]);
        p += this.gap[j];
        const m = !moving || i < walk ? 0 : i >= full ? spd : this.mv[j];
        const o = k * 5;
        if (!this.posAt(st, tiles, p, W, out, o)) continue;
        if (m) this.posAt(st, tiles, p + m, W, out, o + 2);
        else {
          out[o + 2] = out[o];
          out[o + 3] = out[o + 1];
        }
        out[o + 4] = this.itm[j];
        if (view && (out[o] < view.x0 || out[o] >= view.x1 || out[o + 1] < view.y0 || out[o + 1] >= view.y1)) continue;
        k++;
      }
    }
    return k;
  }

  /** vị trí (ô) của điểm cách mép ra p trên đoạn — ô thẳng: đường thẳng; ô cua: cung phần tư quanh góc trong. false = trong lòng hầm */
  private posAt(st: number, tiles: number, p: number, W: number, out: Float32Array, o: number): boolean {
    let fromTail = Math.floor(p / SUB);
    if (fromTail > tiles - 1) fromTail = tiles - 1;
    let c = this.tileList[st + tiles - 1 - fromTail];
    let t = 1 - (p - fromTail * SUB) / SUB; // 0 = mép vào, 1 = mép ra
    if (c < 0) {
      // ô ẩn của cặp: hầm → không vẽ; cầu → thẳng theo hướng cặp
      c = -c - 1;
      let a = tiles - 1 - fromTail;
      while (a > 0 && this.tileList[st + a] < 0) a--;
      const ent = this.cell[this.at(this.tileList[st + a])];
      if (ent < 0 || this.kind[ent] === KIND.TUNNEL) return false;
      const d = this.dir[ent];
      out[o] = (c % W) + 0.5 - DX[d] * 0.5 + DX[d] * t;
      out[o + 1] = ((c / W) | 0) + 0.5 - DY[d] * 0.5 + DY[d] * t;
      return true;
    }
    const cx = (c % W) + 0.5;
    const cy = ((c / W) | 0) + 0.5;
    const ci = this.at(c);
    const d = this.dir[this.cell[ci]];
    const en = this.entry[ci];
    if (en === d || t < 0) {
      // thẳng: từ trung điểm mép vào tới mép ra; t < 0 (món vừa chồm sang từ ô trước) → ngoại suy lùi theo hướng vào
      out[o] = cx - DX[en] * 0.5 + DX[en] * t;
      out[o + 1] = cy - DY[en] * 0.5 + DY[en] * t;
      return true;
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
    return true;
  }
}

/** món ảnh chụp v1 (bộ 3) → bộ 4 (tick xuất phát 0) */
function toItems4(a: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < a.length; i += 3) out.push(a[i], a[i + 1], a[i + 2], 0);
  return out;
}

export { pairCells, PAIR_MAX };
