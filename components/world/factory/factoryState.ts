"use client";
/**
 * Trạng thái Quần đảo Mạch Nguồn phía giao diện (docs/ai-reviews/factory-map/PLAN.md §3 + "Giai đoạn 1 — màn 4–12 + giao diện"):
 *  • `useFactory` (zustand, React): màn, chế độ (hợp đồng / biến thể / biến thể sâu), công cụ, hướng, lớp Quan sát (dòng hàng / điện),
 *    pha dự đoán → xây → chấm → giải thích, sao (lưu cục bộ), kỷ lục từng trục, hoàn tác / làm lại, đặt hai đầu hầm / cầu.
 *  • `live` (ngoài React, đổi mỗi khung): khung món / máy từ lõi, bố cục, gương lưới (cập nhật lạc quan khi bấm), số liệu.
 * Lõi mô phỏng chạy trong Web Worker (simLink.ts); ở đây chỉ gửi lệnh và nhận dữ liệu. Màn 4–12 (bộ luật 2) chấm bằng lượt chạy
 * LẠNH trong Worker (levels2.runContract) — số sao tính lại ở đây bằng cùng hàm thuần.
 * Giai đoạn 1 — co-op, lưu, blueprint: bố cục theo vùng (`layoutDelta`), CO-OP (coop.ts: Worker thành bản sao của phòng máy chủ,
 * ý định chỉ hiện bóng ma tới khi có biên nhận, hoàn tác = lệnh bù có kiểm revision), kết quả chấm "tạm tính" (máy) / "chính thức"
 * (máy chủ chạy lạnh cùng hàm), tự lưu IndexedDB + xuất / nhập tệp, thư viện bản thiết kế cá nhân (chọn vùng → MN1, dán nguyên tử).
 */
import { create } from "zustand";
import { DX, DY, INS, ITEM, KIND, PAIR_MAX, TER, isPairKind, isRs4Kind, type Dir } from "@/lib/world/factory/defs";
import { landmarkOf, layoutIssue, orientToFeed, type DMap } from "@/lib/world/factory/diag";
import { judge, starsOf, toolCmd, type Measurement, type ToolId, type Verdict } from "@/lib/world/factory/levels";
import { ALL_BY_ID, AXES, ORDER, axisValue, insightEarned, isLevel2, type AxisKey, type JudgeCtx, type Judge2, type Mode, type ScenResult } from "@/lib/world/factory/levels2";
import { emitFx } from "./ui/feedback";
import { toolKey, type CmdError, type Command, type FactorySim, type ToolKey } from "@/lib/world/factory/sim";
import { checkPair } from "@/lib/world/factory/crossing";
import { pairMirror } from "./pairMirror";
import { EXT_STRIDE, LAYOUT_STRIDE, type FrameMsg, type FromHost, type LayoutDeltaMsg, type LayoutMsg, type StatsMsg } from "@/lib/world/factory/host";
import { capture, decodeBlueprint, encodeBlueprint, rotateBlueprint, blueprintCommands, type Blueprint, type BpSrcEnt } from "@/lib/world/factory/blueprint";
import { cleanLayout, exportSave, importSave, saveSlot } from "@/lib/world/factory/save";
import type { RunResult } from "@/lib/world/factory/levels2";
import { coopGrade, coopJoin, coopLeave, coopLive, coopOn, coopOnHost, coopSend, officialGrade, setCoopHooks, useCoop } from "./coop";
import { downloadText, dropSlot, loadBpLib, loadSlot, storeBpLib, storeSlot, type BpEntry } from "./factorySave";
import { gradeKey, type Grade } from "@/lib/world/factory/grading";
import type { StressOpts } from "@/lib/world/factory/stress";
import { sfx } from "@/lib/world/sfx";
import { qolToast } from "../ui/notes";
import { useWorld } from "../store";
import { SimLink } from "./simLink";
import { readPredicts, restoredPredict, writePredict } from "./predictMemo";
// sandbox thế giới mở (Giai đoạn 2 — A2): đặc tả công cụ + trạng thái thế giới ở components/world/factory/sandbox/
import { WORLD_ID } from "@/lib/world/factory/world/runtime";
import { WORLD_SPEC, toolCfgOf } from "@/lib/world/factory/world/spec";
import { isBeltTool } from "@/lib/world/factory/levels";
import { startTool } from "@/lib/world/factory/tutorial";
import { SITE_NAMES, lowerFirst, sinkName, sitesOf, type Sites } from "@/lib/world/factory/toolNames";
import { ptr } from "./ui/coarse";
import { onWorldMsg, worldAttach, worldInitMsg, worldLeave, worldStop } from "./sandbox/sandboxState";

export type Tool = ToolId | "view" | "remove";

export interface MirrorEnt {
  id: number;
  kind: number;
  dir: number;
  x: number;
  y: number;
  p0: number;
  p1: number;
  locked: boolean;
  entry: number;
  seg: number;
  // ── bộ luật 2 (từ `ext` của bố cục) ──
  p2?: number;
  /** tay: hình học hợp lệ (0/1); miệng cặp: ô đầu kia; khác −1 */
  aux?: number;
  /** thành phần điện (−1 = không nối) */
  comp?: number;
  /** tỷ lệ cấp s (0..1200) */
  rate?: number;
}

/** dữ liệu tần số cao — đọc trong useFrame, không gây render React */
export const live = {
  link: null as SimLink | null,
  frame: null as FrameMsg | null,
  frameAt: 0,
  /** ms thật giữa hai tick ở tốc độ hiện tại */
  tickDur: 50,
  layout: null as LayoutMsg | null,
  grid: new Map<number, MirrorEnt>(),
  byId: new Map<number, MirrorEnt>(),
  /** id thực thể → vị trí trong frame.ents */
  entIx: new Map<number, number>(),
  stats: null as StatsMsg | null,
  W: 12,
  H: 7,
  land: new Uint8Array(0) as Uint8Array,
  check: null as null | { ok: boolean; tick: number; hash: number; replay: number; log: number },
  /** số khung / tin đã nhận (đo) */
  frames: 0,
  /** ô đang trỏ (lớp phủ cảnh tự tính bằng tia; FactoryUi đọc để hiện lý do) */
  hover: null as null | { x: number; y: number },
  /** bóng ma dán bản thiết kế: hợp lệ từng lệnh (lõi kiểm trên bản sao bố cục) cho vị trí `key` */
  bpProbe: null as null | { key: string; ok: boolean[] },
};

export type Phase = "build" | "measure" | "result";

/** tiến độ màn 4–12: ba sao độc lập + biến thể sâu + kỷ lục từng trục + dự đoán đầu tiên (tự đối chiếu) */
export interface Prog {
  pass?: boolean;
  opt?: boolean;
  insight?: boolean;
  deep?: boolean;
  best?: Partial<Record<AxisKey, number>>;
  firstPredict?: string;
  firstVariant?: string;
  /** số lượt chấm */
  runs?: number;
}
export interface Res2 {
  mode: Mode;
  ctx: JudgeCtx | null;
  j: Judge2 | null;
  err?: string;
  /** biến thể: đáp án do mô phỏng tính cho bố cục của người chơi */
  variantAnswer?: string;
  /** biến thể sâu */
  deep?: { ok: boolean; lines: { vi: string; en: string }[] };
  /** kỷ lục trước lượt này (so sánh) */
  prevBest?: Partial<Record<AxisKey, number>>;
}

interface FS {
  level: string;
  /** màn 4–12: hợp đồng chính / biến thể / biến thể sâu */
  mode: Mode;
  tool: Tool;
  dir: Dir;
  /** lớp Quan sát dòng hàng (cảnh đọc) */
  overlay: boolean;
  /** lớp Quan sát điện */
  power: boolean;
  paused: boolean;
  phase: Phase;
  measureP: number;
  /** chấm / kiểm chứng đang chạy trong Worker (màn 4–12): lúc gửi + thời gian ước lượng (lượt trước cùng màn / chế độ) — thanh
   *  tiến độ ước tính; huỷ = bỏ trả lời (đợt C: bài Sâu chạy ~1 s không báo gì) */
  job: null | { at: number; ms: number };
  predict: string | null;
  /** thẻ dự đoán đang mở (thu gọn được) */
  predictOpen: boolean;
  variant: boolean;
  variantPredict: string | null;
  quiz: string | null;
  result: null | { v: Verdict; m: Measurement; stars: number; predictedRight: boolean };
  res2: Res2 | null;
  /** bàn thử: số đo + lựa chọn tương ứng */
  bench: null | { v: number; option: string; busy?: boolean };
  /** câu "vì sao" của biến thể / câu chuyển giao màn 4–12 */
  whyAnswer: string | null;
  transfer: string | null;
  deepAnswers: Record<string, string>;
  runs: number;
  stars: Record<string, number>;
  progress: Record<string, Prog>;
  selected: number | null;
  newBelts: number;
  undo: Command[][];
  redo: Command[][];
  rev: number;
  statsAt: number;
  mode2: "worker" | "main";
  hint: boolean;
  /** gợi ý theo bố cục thật của lượt chấm gần nhất (null → gợi ý chung của màn) */
  hintText: { vi: string; en: string; at?: { x: number; y: number }; short?: { vi: string; en: string } } | null;
  /** bảng phím tắt riêng của nhà máy (phím ?) */
  help: boolean;
  /** cấu hình bộ chia khi ĐẶT (màn mở nhiều chế độ: luân phiên / ưu tiên trái · trước · phải) */
  splitCfg: { p0: number; p1: number };
  /** điểm đầu của "chạm–chạm" (cảm ứng) */
  tapStart: { x: number; y: number } | null;
  /** món lọc khi đặt tay lọc */
  filterItem: number;
  /** miệng vào đã chọn của hầm / cầu (bước 1 của thao tác hai đầu) */
  pairStart: { x: number; y: number } | null;
  /** số lệnh bố cục bị bỏ khi đổi chế độ (vd. hầm trong vùng cấm khoan) */
  dropped: number;
  /** bản thiết kế: chế độ (chọn vùng / dán), vùng chọn, bản đang dán (+ số lần xoay 90°), thư viện cá nhân */
  bp: null | "sel" | "paste";
  bpSel: { x0: number; y0: number; x1: number; y1: number } | null;
  bpCur: { s: string; name: string; rot: number } | null;
  bpLib: BpEntry[];
  /** kết quả chấm CHÍNH THỨC (máy chủ chạy lạnh cùng hàm chấm) của lượt gần nhất; null = chỉ có kết quả tạm tính trên máy */
  official: null | { pending?: boolean; pass?: boolean; opt?: boolean; ms?: number; err?: string; key?: string };
  /** lần tự lưu gần nhất (performance.now) */
  savedAt: number;
  /** máy quay đang quay bao nhiêu lần 90° (điện thoại dọc: 1) — chip hướng in mũi tên theo MÀN HÌNH (lib/world/factory/facing.ts) */
  viewQ: number;
}

const SAVE = "world.factory.v1";
/** localStorage (null khi không có / bị chặn) */
function lsOrNull(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
function loadSave(): { stars: Record<string, number>; p2: Record<string, Prog> } {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE) || "{}");
    return { stars: v && typeof v.stars === "object" && v.stars ? v.stars : {}, p2: v && typeof v.p2 === "object" && v.p2 ? v.p2 : {} };
  } catch {
    return { stars: {}, p2: {} };
  }
}
function save(stars: Record<string, number>, p2: Record<string, Prog>) {
  try {
    localStorage.setItem(SAVE, JSON.stringify({ stars, p2 }));
  } catch {}
}

export const useFactory = create<FS>(() => ({
  level: "first",
  mode: "main",
  tool: "view",
  dir: 0,
  overlay: false,
  power: false,
  paused: false,
  phase: "build",
  measureP: 0,
  job: null,
  predict: null,
  predictOpen: true,
  variant: false,
  variantPredict: null,
  quiz: null,
  result: null,
  res2: null,
  bench: null,
  whyAnswer: null,
  transfer: null,
  deepAnswers: {},
  runs: 0,
  stars: {},
  progress: {},
  selected: null,
  newBelts: 0,
  undo: [],
  redo: [],
  rev: 0,
  statsAt: 0,
  mode2: "worker",
  hint: false,
  hintText: null,
  help: false,
  splitCfg: { p0: 0, p1: 0 },
  tapStart: null,
  filterItem: ITEM.SAND,
  pairStart: null,
  dropped: 0,
  bp: null,
  bpSel: null,
  bpCur: null,
  bpLib: [],
  official: null,
  savedAt: 0,
  viewQ: 0,
}));

const vi = () => useWorld.getState().lang === "vi";
// chữ toast / gợi ý: dùng chuột thì "Chạm" → "Nhấp" (toolNames.byPointer — chơi thử mù đợt 5)
const T = (a: string, b: string) => ptr(vi() ? a : b);
export const specOf = (id: string) => ALL_BY_ID[id] ?? (id === WORLD_ID ? WORLD_SPEC : undefined);
/** loại nơi nhận / nguồn của màn đang chơi (chợ / cảng / bến; mỏ / nguồn) — một tên cho nhãn cảnh, thẻ, lời chẩn đoán */
export function sitesNow(level = useFactory.getState().level): Sites {
  const sp = specOf(level);
  return sitesOf(sp && isLevel2(sp) ? sp.island : undefined);
}

// ───────────── vòng đời ─────────────

let cmdId = 0;
/** yêu cầu chấm / kiểm chứng đang chờ (id tin gửi Worker); −1 = không có / đã huỷ → trả lời tới sau bị bỏ */
let jobId = -1;
let jobKey = "";
/** thời gian thật của lượt trước theo "màn:chế độ" (ms) — ước lượng cho thanh tiến độ */
const jobMs = new Map<string, number>();
const JOB_MS0 = 600;
function sendGrade(mode: Mode) {
  const id = ++cmdId;
  live.link?.send({ t: "grade", id, mode });
  jobStart(id, mode);
}
function sendDeep(answers: Record<string, string>) {
  const id = ++cmdId;
  live.link?.send({ t: "deep", id, answers });
  jobStart(id, "deep");
}
function jobStart(id: number, mode: Mode) {
  jobId = id;
  jobKey = `${useFactory.getState().level}:${mode}`;
  useFactory.setState({ job: { at: performance.now(), ms: jobMs.get(jobKey) ?? JOB_MS0 } });
}
/** trả lời `id` có phải của yêu cầu đang chờ không (đúng → ghi thời gian thật, xoá job) */
function jobDone(id: number): boolean {
  if (id !== jobId) return false;
  jobId = -1;
  const j = useFactory.getState().job;
  if (j) jobMs.set(jobKey, Math.max(200, performance.now() - j.at));
  useFactory.setState({ job: null });
  return true;
}
function jobCancel() {
  jobId = -1;
  if (useFactory.getState().job) useFactory.setState({ job: null });
}
/** biến thể: chờ Worker dựng xong bản đồ biến thể rồi mới chấm */
let pendingVariantGrade = false;
let unsubSave: (() => void) | null = null;
/** mở khu: tạo cầu nối lõi (Worker) + nạp màn đầu tiên chưa qua */
export function startFactory() {
  if (!live.link) live.link = new SimLink(onMsg);
  setCoopHooks(coopHooks);
  const { stars, p2 } = loadSave();
  const level = ORDER.find((id) => !stars[id]) ?? "sandbox";
  useFactory.setState({ stars, progress: p2, mode2: live.link.mode, bpLib: loadBpLib() });
  loadLevel(level);
  unsubSave?.();
  // tự lưu (solo): bố cục đổi → ghi IndexedDB sau 2,5 s yên
  unsubSave = useFactory.subscribe((s, p) => {
    if (s.rev !== p.rev) scheduleSave();
  });
}
export function stopFactory() {
  flushSave();
  unsubSave?.();
  unsubSave = null;
  setCoopHooks(null);
  coopLeave("exit");
  // sandbox: giữ cầu nối tới khi Worker trả bản lưu cuối (≤ 1,5 s) rồi mới đóng
  if (!worldStop(live.link)) live.link?.dispose();
  live.link = null;
  live.frame = null;
  live.layout = null;
  live.stats = null;
  live.grid.clear();
  live.byId.clear();
}

export function loadLevel(id: string, stress?: StressOpts) {
  const spec = specOf(id);
  if (!spec && !stress) return;
  // phòng co-op gắn với một màn: đổi màn = rời phòng (về chơi một mình)
  if (coopOn() && (stress || coopLive.level !== id)) coopLeave("level");
  flushSave();
  layoutDirty = false;
  live.frame = null;
  live.stats = null;
  live.check = null;
  live.bpProbe = null;
  // rời thế giới mở → lưu lần cuối trước khi dựng màn mới (Worker xử lý tin theo thứ tự)
  if (useFactory.getState().level === WORLD_ID) worldLeave(live.link);
  if (!coopOn()) live.link?.send(stress ? { t: "init", stress } : id === WORLD_ID ? { t: "init", level: id, ...worldInitMsg() } : { t: "init", level: id });
  if (id === WORLD_ID && !coopOn()) worldAttach(live.link);
  // bản tự lưu của màn (IndexedDB): có bố cục → dựng lại màn kèm bố cục đó (lệnh không còn hợp lệ bị bỏ + báo)
  const tok = ++loadTok;
  jobCancel();
  if (!stress && !coopOn() && id !== WORLD_ID)
    void loadSlot(saveSlot(id, "main")).then((sv) => {
      if (tok !== loadTok || coopOn() || !sv || sv.level !== id || !sv.layout.length) return;
      live.link?.send({ t: "init", level: id, layout: sv.layout });
      qolToast(T(`Đã khôi phục bố cục (${sv.layout.length} công trình)`, `Restored your saved layout (${sv.layout.length} structures)`), { key: "factory-restore", ms: 2600 });
    });
  // F27 (chơi thử mù đợt 3): câu dự đoán đã trả lời giữ theo màn — tải lại trang không hỏi lại
  const pred = stress ? null : restoredPredict(id, readPredicts(lsOrNull()), useFactory.getState().progress[id]?.firstPredict, spec?.predict?.options);
  const firstTool: Tool = id === WORLD_ID ? "drill" : (startTool(id, spec?.tools ?? [], useFactory.getState().stars[id] ?? 0) as Tool);
  useFactory.setState({
    level: stress ? "stress" : id,
    mode: "main",
    tool: firstTool,
    dir: 0,
    phase: "build",
    measureP: 0,
    predict: pred,
    predictOpen: !!spec?.predict && !pred,
    variant: false,
    variantPredict: null,
    quiz: null,
    result: null,
    res2: null,
    bench: null,
    whyAnswer: null,
    transfer: null,
    deepAnswers: {},
    runs: 0,
    selected: null,
    newBelts: 0,
    undo: [],
    redo: [],
    paused: false,
    hint: false,
    hintText: null,
    splitCfg: { p0: 0, p1: 0 },
    tapStart: null,
    pairStart: null,
    dropped: 0,
    bp: null,
    bpSel: null,
    official: null,
    filterItem: toolCfgOf(spec)?.filterItems?.[0] ?? ITEM.SAND,
    overlay: id === "sandbox" ? useFactory.getState().overlay : false,
    // màn có lưới điện: mở sẵn lớp Điện để thấy mạng ngay
    power: !!toolCfgOf(spec)?.gridPower,
  });
}

/** màn 4–12: đổi chế độ (biến thể / biến thể sâu / hợp đồng chính), GIỮ bố cục đang có (bỏ phần không hợp lệ ở bản đồ mới) */
export function setMode(mode: Mode) {
  const s = useFactory.getState();
  if (!isLevel2(specOf(s.level)) || s.mode === mode) return;
  if (coopOn()) {
    // phòng co-op giữ MỘT bản đồ chung: biến thể / biến thể sâu chấm trên máy chủ bằng bố cục chung (không đổi bản đồ của cả phòng)
    qolToast(T("Phòng chung dùng bản đồ chính — máy chủ chấm biến thể", "The shared room keeps the main map — variants are graded on the server"), { key: "factory-coop", ms: 2600 });
    return;
  }
  live.link?.send({ t: "init", level: s.level, mode, keep: true });
  // GIỮ lịch sử hoàn tác (bố cục giữ nguyên khi đổi bản đồ) — chơi thử D: vào biến thể xong bấm Hoàn tác không làm gì, không báo.
  // Bản đồ mới bỏ công trình nào ("inited" dropped > 0) thì mới xoá lịch sử, kèm lời báo.
  useFactory.setState({ mode, phase: "build", res2: null, selected: null, pairStart: null, tapStart: null, whyAnswer: null });
  sfx.click();
}

// ───────────── tin từ lõi ─────────────

function onMsg(m: FromHost) {
  switch (m.t) {
    case "layoutDelta":
      applyDelta(m);
      return;
    case "rres":
    case "rdig":
    case "rdesync":
      coopOnHost(m);
      return;
    case "probed": {
      const key = probeKeys.get(m.id);
      probeKeys.delete(m.id);
      if (key) live.bpProbe = { key, ok: m.res.map((r) => r.ok) };
      return;
    }
    case "layout": {
      live.layout = m;
      live.W = m.W;
      live.H = m.H;
      live.land = m.land;
      live.grid.clear();
      live.byId.clear();
      const a = m.ents;
      const x = m.ext;
      for (let i = 0, k = 0; i < a.length; i += LAYOUT_STRIDE, k += EXT_STRIDE) {
        const e: MirrorEnt = { id: a[i], kind: a[i + 1], dir: a[i + 2], x: a[i + 3], y: a[i + 4], p0: a[i + 5], p1: a[i + 6], locked: !!a[i + 7], entry: a[i + 8], seg: a[i + 9] };
        if (x) {
          e.p2 = x[k];
          e.aux = x[k + 1];
          e.comp = x[k + 2];
          e.rate = x[k + 3];
        }
        live.grid.set(e.y * m.W + e.x, e);
        live.byId.set(e.id, e);
      }
      const sel = useFactory.getState().selected;
      useFactory.setState((s) => ({ rev: s.rev + 1, selected: sel !== null && live.byId.has(sel) ? sel : null }));
      return;
    }
    case "frame": {
      const old = live.frame;
      live.frame = m;
      live.frames++;
      const now = performance.now();
      live.tickDur = m.speed > 0 ? 50 / m.speed : 1e9;
      live.frameAt = now;
      live.entIx.clear();
      for (let i = 0; i < m.nEnts; i++) live.entIx.set(m.ents[i * 4], i * 4);
      // trả bộ đệm cũ cho lõi dùng lại (không cấp phát mỗi khung)
      if (old && old.items.buffer.byteLength) live.link?.send({ t: "buf", b: old.items.buffer as ArrayBuffer }, [old.items.buffer as ArrayBuffer]);
      const p = m.measure < 0 ? 0 : Math.round(m.measure * 50) / 50;
      if (p !== useFactory.getState().measureP) useFactory.setState({ measureP: p });
      if (m.wm !== undefined) coopOnHost(m);
      return;
    }
    case "stats":
      live.stats = m;
      useFactory.setState({ statsAt: performance.now() });
      return;
    case "result":
      if (!m.res.ok && m.res.err && m.res.applied === 0) errToast(m.res.err);
      // lệnh lạc quan đã vẽ trước bị lõi từ chối → xin bố cục đầy đủ để gương không giữ công trình "ma"
      if (!m.res.ok) live.link?.send({ t: "layoutFull" });
      return;
    case "measured":
      onMeasured(m.m);
      return;
    case "graded":
      // huỷ / đổi màn giữa chừng: bỏ trả lời cũ (trước: bấm ✕ rồi kết quả vẫn bật ra sau đó)
      if (!jobDone(m.id)) return;
      onGraded(m.mode, m.res.g, m.res.layout, m.res.scen, m.res.err);
      return;
    case "benched":
      useFactory.setState({ bench: { v: m.v, option: m.option } });
      return;
    case "deeped":
      if (!jobDone(m.id)) return;
      onDeep(m.ok, m.lines);
      return;
    case "inited": {
      useFactory.setState({ dropped: m.dropped });
      const go = pendingVariantGrade;
      pendingVariantGrade = false;
      if (m.dropped) {
        const hadUndo = useFactory.getState().undo.length > 0;
        useFactory.setState({ undo: [], redo: [] });
        qolToast(
          T(
            `Đã gỡ ${m.dropped} công trình không hợp lệ — xây lại rồi bấm Chấm${hadUndo ? " (lịch sử hoàn tác đã xoá vì bố cục đổi)" : ""}`,
            `${m.dropped} structure(s) invalid on this map were removed — rebuild, then Grade${hadUndo ? " (undo history cleared: the layout changed)" : ""}`,
          ),
          { key: "factory-drop", kind: "warn", ms: 4200 },
        );
        if (go) useFactory.setState({ phase: "build", measureP: 0 });
      } else if (go) sendGrade("variant");
      return;
    }
    case "world":
    case "worldRes":
    case "worldSaved":
      onWorldMsg(m);
      return;
    case "check":
      live.check = m;
      console.info("[factory] replay check", m);
      return;
  }
}

/** áp bố cục theo vùng lên gương (chỉ thực thể / đoạn đổi) — lệch revision → xin bố cục đầy đủ */
function applyDelta(m: LayoutDeltaMsg) {
  const L = live.layout;
  if (!L || m.base !== L.rev) {
    live.link?.send({ t: "layoutFull" });
    return;
  }
  const W = live.W;
  const drop = (e: MirrorEnt | undefined) => {
    if (!e) return;
    const c = e.y * W + e.x;
    if (live.grid.get(c)?.id === e.id) live.grid.delete(c);
    live.byId.delete(e.id);
  };
  for (const id of m.del) drop(live.byId.get(id));
  const a = m.ents;
  const x = m.ext;
  for (let i = 0, k = 0; i < a.length; i += LAYOUT_STRIDE, k += EXT_STRIDE) {
    const e: MirrorEnt = { id: a[i], kind: a[i + 1], dir: a[i + 2], x: a[i + 3], y: a[i + 4], p0: a[i + 5], p1: a[i + 6], locked: !!a[i + 7], entry: a[i + 8], seg: a[i + 9] };
    if (x) {
      e.p2 = x[k];
      e.aux = x[k + 1];
      e.comp = x[k + 2];
      e.rate = x[k + 3];
    }
    const old = live.byId.get(e.id);
    if (old && (old.x !== e.x || old.y !== e.y)) drop(old);
    live.grid.set(e.y * W + e.x, e);
    live.byId.set(e.id, e);
  }
  if (m.segN !== L.segN) {
    const mid = new Int32Array(m.segN).fill(-1);
    const tiles = new Int32Array(m.segN);
    mid.set(L.segMid.subarray(0, Math.min(m.segN, L.segMid.length)));
    tiles.set(L.segTiles.subarray(0, Math.min(m.segN, L.segTiles.length)));
    L.segMid = mid;
    L.segTiles = tiles;
    L.segN = m.segN;
  }
  for (let i = 0; i < m.seg.length; i += 3)
    if (m.seg[i] < L.segN) {
      L.segMid[m.seg[i]] = m.seg[i + 1];
      L.segTiles[m.seg[i]] = m.seg[i + 2];
    }
  // `ents` / `ext` của bản đầy đủ không còn đúng sau delta — nguồn sự thật là live.grid / live.byId
  L.rev = m.rev;
  const sel = useFactory.getState().selected;
  useFactory.setState((s) => ({ rev: s.rev + 1, selected: sel !== null && live.byId.has(sel) ? sel : null }));
}

const TOOL_NAME: Record<ToolKey, [string, string]> = {
  belt: ["băng tải", "belts"],
  split: ["bộ chia", "splitters"],
  press: ["lò ép", "presses"],
  assemble: ["máy lắp", "assemblers"],
  chest: ["kho đệm", "buffers"],
  source: ["nguồn", "sources"],
  sink: ["bến", "docks"],
  // giai đoạn 1 (lõi bộ luật 2)
  fastBelt: ["băng nhanh", "fast belts"],
  seal: ["máy dán màng", "sealers"],
  crack: ["máy tách vỏ", "crackers"],
  inserter: ["tay gắp", "inserters"],
  filterInserter: ["tay lọc", "filter inserters"],
  longInserter: ["tay xa", "long inserters"],
  tunnel: ["miệng hầm", "tunnel ends"],
  bridge: ["miệng cầu", "bridge ends"],
  pole: ["cột sứ", "poles"],
  gen: ["máy phát", "generators"],
  // giai đoạn 2 · B3 (bộ luật 3)
  pipe: ["ống", "pipes"],
  pump: ["bơm", "pumps"],
  tank: ["bể", "tanks"],
  valve: ["van tràn", "overflow valves"],
  sensor: ["cảm biến", "sensors"],
  gate: ["cổng logic", "logic gates"],
  kiln: ["lò nung", "kilns"],
  dryAir: ["giàn phơi", "drying racks"],
  dryHot: ["buồng sấy", "heat dryers"],
  burner: ["lò đốt mảnh", "shard burners"],
  recycle: ["máy tái chế", "recyclers"],
  // B4 · bộ luật 4
  lane: ["ô luồng", "lane tiles"],
  oneway: ["ô luồng một chiều", "one-way lane tiles"],
  dockLoad: ["bến bốc", "loading docks"],
  dockUnload: ["bến dỡ", "unloading docks"],
  signal: ["đèn khối", "block signals"],
  chain: ["đèn xích", "chain signals"],
  barge: ["sà lan", "barges"],
  // B5 · bộ luật 5
  launch: ["cửa phóng", "launchers"],
  launchBig: ["cửa phóng lớn", "big launchers"],
  catch: ["bệ đón", "catch pads"],
};
/** lý do từ chối của lõi → một câu (đặt tại điểm lỗi) */
export function errText(err: string, tool?: ToolKey): string {
  const spec = specOf(useFactory.getState().level);
  switch (err) {
    case "water":
      return T("Không xây trên nước hoặc vách đá", "Water or rock — can't build here");
    case "occupied":
      // chơi thử mù 1/12 (F8): chạm sà lan lên chính ô luồng → chỉ chỗ đúng (ô viền ngọc — ui/WorldMarks khi cầm Sà lan)
      if (useFactory.getState().tool === "barge") return T("Sà lan đặt ở ô nước TRỐNG sát luồng (ô viền xanh), không đặt lên luồng", "Barges go on an EMPTY water tile next to the lane (outlined), not on the lane");
      return T("Ô đã có công trình", "Tile is occupied");
    case "locked":
      // băng / công trình khoá là một phần bản đồ của đề (bản chấm dựng lại đúng chúng) — hàng kẹt trên đó dọn bằng "Chạy lại" (T)
      return T("Công trình cố định, không sửa được (hàng tắc: bấm Chạy lại · T)", "Fixed map structure — can't be changed (jammed items: press Restart · T)");
    case "slot":
      return T("Ổ trên vách chỉ lắp TAY GẮP", "Wall slots take INSERTERS only");
    case "height":
      return T("Tay gắp / miệng hầm cần cùng bậc, cầu lệch tối đa 1 bậc", "Height mismatch: inserters / tunnel mouths need the same step; bridges at most 1 step");
    case "range":
      return T(`Hai miệng cách 2–${PAIR_MAX} ô (ở giữa tối đa ${PAIR_MAX - 1} ô)`, `Mouths must be 2–${PAIR_MAX} tiles apart (at most ${PAIR_MAX - 1} between)`);
    case "terrain":
      return T("Hầm không qua nước / đá cấm khoan / nền thấp. Cầu cần ít nhất một ô nước hoặc ô thấp.", "Bad ground between: tunnels can't pass water / no-bore rock / lower ground; bridges need water or lower ground below");
    case "clearance":
      return T("Không đủ khoảng trống dưới cầu", "Not enough clearance under the bridge");
    case "cross":
      return T("Trùng trục với hầm / cầu khác", "Overlaps another tunnel / bridge on the same axis");
    case "pair":
      return T("Miệng hầm / cầu không xoay được. Gỡ cả cặp rồi đặt lại.", "Tunnel / bridge mouths can't be rotated — remove the pair and rebuild");
    case "bounds":
      return T("Ra ngoài bản đồ", "Off the map");
    // ── bộ luật 4 (đường thuỷ) ──
    case "dry":
      return T("Luồng, bến, đèn và sà lan chỉ đặt trên nước", "Lanes, docks, signals and barges go on water only");
    case "busy":
      return T("Sà lan đang ở ô này — đợi nó đi qua rồi gỡ", "A barge is on this tile — wait for it to pass, then remove");
    // ── co-op (máy chủ phòng) ──
    case "stale":
      return T("Bạn cùng phòng đã sửa chỗ này — không thể hoàn tác", "A teammate changed this since — can't undo");
    case "rate":
      return T("Chờ máy chủ xử lý xong", "Slow down a little — the server is catching up");
    case "queue":
      return T("Phòng đang bận — thử lại sau", "The room is busy — try again in a moment");
    case "tool":
      return T("Màn này không có công trình đó", "That structure isn't available in this level");
    case "bp":
      return T("Bản thiết kế hỏng", "Broken blueprint");
    case "ruleset":
      return T("Bản thiết kế thuộc bộ luật khác (màn 1–3 ↔ 4–12)", "Blueprint is for the other ruleset (levels 1–3 ↔ 4–12)");
    case "view":
      return T("Chưa vào phòng", "You're not in the room");
    case "form":
    case "dup":
    case "param":
      return T("Thao tác không hợp lệ", "Invalid action");
    case "limit": {
      const k = tool ?? "split";
      const n = spec?.limits?.[k];
      return T(`Hết ${TOOL_NAME[k][0]} (tối đa ${n ?? "?"})`, `Out of ${TOOL_NAME[k][1]} (max ${n ?? "?"})`);
    }
  }
  return "";
}
let lastErr = 0;
/**
 * Đang chấm / đo: bố cục khoá — lệnh xây / gỡ / xoay / hoàn tác bị CHẶN và BÁO (chơi thử D bug 10: phím R, Ctrl+Z, Ⓐ của tay cầm
 * trong lúc đo bị bỏ qua lặng lẽ; chuột / chạm đã có báo ở FactoryScene). Trả true = đang khoá.
 */
export function measureLocked(): boolean {
  if (useFactory.getState().phase !== "measure") return false;
  qolToast(T("Đang chấm, đã khoá bố cục. Đợi vài giây hoặc bấm ✕ huỷ để sửa.", "Grading — the layout is frozen. Wait for the result (a few seconds) or press ✕ to cancel, then edit."), { key: "factory-measure", kind: "warn", ms: 2200 });
  return true;
}
function errToast(err: string, tool?: ToolKey) {
  const now = performance.now();
  if (now - lastErr < 900) return;
  const text = errText(err, tool);
  if (!text) return;
  lastErr = now;
  sfx.miss();
  // D1: dấu đỏ rung tại ô đang trỏ (ui/WorldMarks)
  emitFx("bad");
  qolToast(text, { key: "factory-err", kind: "warn", ms: 2600 });
}

// ───────────── lệnh xây + hoàn tác ─────────────

/**
 * áp dụng một lệnh vào gương lưới `grid` (mặc định: gương thật — lạc quan khi chơi một mình; co-op: bản nháp để tính lệnh ngược
 * mà KHÔNG vẽ trước), trả lệnh ngược (để hoàn tác). Sửa công trình = thay bằng bản sao (không đổi đối tượng dùng chung).
 */
function mirrorApply(cmd: Command, inv: Command[], grid: Map<number, MirrorEnt> = live.grid) {
  if (cmd.k === "batch") {
    for (const c of cmd.cmds) mirrorApply(c, inv, grid);
    return;
  }
  const W = live.W;
  if (cmd.x < 0 || cmd.y < 0 || cmd.x >= W || cmd.y >= live.H) return;
  const c = cmd.y * W + cmd.x;
  const cur = grid.get(c);
  if (cmd.k === "place") {
    if (!cur) {
      // B4: luồng / bến / đèn / sà lan đặt trên ô NƯỚC (chơi thử mù đợt 4: trước bỏ qua mọi ô không phải đất → hoàn tác công trình
      // đường thuỷ không làm gì, bấm ↶ lại gỡ băng / kho đặt TRƯỚC đó)
      if (!live.land[c] && !(isRs4Kind(cmd.kind) && !!live.layout?.tflags && (live.layout.tflags[c] & TER.WATER) !== 0)) return;
      grid.set(c, { id: -1, kind: cmd.kind, dir: cmd.dir, x: cmd.x, y: cmd.y, p0: cmd.p0 ?? 0, p1: cmd.p1 ?? 0, locked: false, entry: cmd.dir, seg: -1 });
      inv.push({ k: "remove", x: cmd.x, y: cmd.y });
    } else if (cur.kind === KIND.BELT && cmd.kind === KIND.BELT && !cur.locked && cur.dir !== cmd.dir) {
      inv.push({ k: "rotate", x: cmd.x, y: cmd.y, dir: cur.dir as Dir });
      grid.set(c, { ...cur, dir: cmd.dir });
    }
  } else if (cmd.k === "pair") {
    const ex = cmd.x + DX[cmd.dir] * cmd.len;
    const ey = cmd.y + DY[cmd.dir] * cmd.len;
    if (cur || ex < 0 || ey < 0 || ex >= W || ey >= live.H || grid.has(ey * W + ex)) return;
    grid.set(c, { id: -1, kind: cmd.kind, dir: cmd.dir, x: cmd.x, y: cmd.y, p0: 0, p1: ey * W + ex, p2: cmd.len, locked: false, entry: cmd.dir, seg: -1 });
    grid.set(ey * W + ex, { id: -1, kind: cmd.kind, dir: cmd.dir, x: ex, y: ey, p0: 1, p1: c, p2: cmd.len, locked: false, entry: cmd.dir, seg: -1 });
    inv.push({ k: "remove", x: cmd.x, y: cmd.y });
  } else if (cmd.k === "remove") {
    if (cur && !cur.locked) {
      if (isPairKind(cur.kind)) {
        // gỡ một miệng = gỡ cả cặp → hoàn tác = đặt lại cặp từ miệng vào
        const other = cur.aux !== undefined && cur.aux >= 0 ? cur.aux : cur.p1;
        const ent = cur.p0 === 0 ? cur : grid.get(other);
        const len = cur.p2 ?? ent?.p2 ?? 2;
        if (ent) inv.push({ k: "pair", x: ent.x, y: ent.y, kind: cur.kind as never, dir: cur.dir as Dir, len });
        grid.delete(other);
      } else inv.push({ k: "place", x: cmd.x, y: cmd.y, kind: cur.kind as never, dir: cur.dir as Dir, p0: cur.p0, p1: cur.p1 });
      grid.delete(c);
    }
  } else if (cmd.k === "rotate") {
    if (cur && !cur.locked && !isPairKind(cur.kind)) {
      const nd = cmd.dir ?? (((cur.dir + 1) & 3) as Dir);
      inv.push({ k: "rotate", x: cmd.x, y: cmd.y, dir: cur.dir as Dir });
      grid.set(c, { ...cur, dir: nd });
    }
  } else if (cmd.k === "config") {
    if (cur && !cur.locked) {
      inv.push({ k: "config", x: cmd.x, y: cmd.y, p0: cur.p0, p1: cur.p1 });
      const n = { ...cur };
      if (cmd.p0 !== undefined && cur.kind !== KIND.INSERTER) n.p0 = cmd.p0;
      if (cmd.p1 !== undefined) n.p1 = cmd.p1;
      grid.set(c, n);
    }
  }
}

/**
 * co-op: thông tin bước hoàn tác (theo đối tượng mảng lệnh ngược trong ngăn undo / redo): các cs đã gửi, revision sau biên nhận
 * (lệnh bù gửi NGHIÊM với revision này), số biên nhận còn chờ.
 */
const undoMeta = new WeakMap<Command[], { cs: number[]; rev: number; wait: number }>();
/** gửi lệnh co-op (cắt batch dài thành nhiều ý định ≤ 128 lệnh con) — trả các cs */
function coopIssue(cmd: Command, o: { strict?: boolean; base?: number } = {}): number[] {
  if (cmd.k === "batch" && !cmd.atomic && cmd.cmds.length > 128) {
    const out: number[] = [];
    for (let i = 0; i < cmd.cmds.length; i += 128) out.push(coopSend({ k: "batch", cmds: cmd.cmds.slice(i, i + 128) }, o));
    return out.filter(Boolean);
  }
  return [coopSend(cmd, o)].filter(Boolean);
}

/** gương bố cục dạng bản đồ chẩn đoán (lib/world/factory/diag.ts): công trình theo ô + cao độ / dốc của bộ luật 2 */
export function mirrorMap(): DMap {
  const L = live.layout;
  const W = live.W;
  const H = live.H;
  return { W, H, at: (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? undefined : live.grid.get(y * W + x)), height: L?.height, ramp: L?.ramp };
}

/** số công trình người chơi đã đặt theo loại (gương lưới) */
export function countPlaced(k: ToolKey) {
  let n = 0;
  for (const e of live.grid.values()) if (!e.locked && toolKey(e.kind, e.p0) === k) n++;
  return n;
}

/** gửi một thao tác xây (một bước hoàn tác). `atomic` = batch nguyên tử (dán bản thiết kế); `bp` = co-op gửi gọn dạng bản thiết kế */
export function issue(cmds: Command[], opts: { record?: boolean; atomic?: boolean; bp?: { s: string; x: number; y: number; r: number } } = {}) {
  if (!cmds.length || !live.link) return;
  if (measureLocked()) return;
  // giới hạn công cụ: báo ngay (không chờ lõi)
  const s0 = useFactory.getState();
  const spec = specOf(s0.level);
  const lim = { ...(spec?.limits ?? {}), ...(isLevel2(spec) ? (s0.mode === "variant" ? spec.variant2.mods.limits : s0.mode === "deep" ? spec.deep.mods?.limits : undefined) : undefined) };
  for (const c of cmds) {
    const k = c.k === "place" ? toolKey(c.kind, c.p0 ?? 0) : c.k === "pair" ? toolKey(c.kind, 0) : null;
    if (!k || (c.k === "place" && live.grid.has(c.y * live.W + c.x))) continue;
    const L = lim[k];
    if (L !== undefined && countPlaced(k) + (c.k === "pair" ? 2 : 1) > L) {
      errToast("limit", k);
      return;
    }
  }
  const before = new Set(live.grid.keys());
  const inv: Command[] = [];
  const cmd: Command = cmds.length === 1 && !opts.atomic ? cmds[0] : opts.atomic ? { k: "batch", atomic: true, cmds } : { k: "batch", cmds };
  // co-op: KHÔNG vẽ trước (chỉ bóng ma tới khi có biên nhận) — lệnh ngược tính trên bản nháp; một mình: lạc quan như cũ (trừ dán
  // nguyên tử: có thể bị từ chối cả khối → chờ bố cục của lõi)
  const coop = coopOn();
  if (coop && useCoop.getState().status !== "on") {
    qolToast(T("Đang nối lại phòng chung…", "Reconnecting to the shared room…"), { key: "factory-coop", kind: "warn", ms: 1800 });
    return;
  }
  const draft = coop || opts.atomic ? new Map(live.grid) : live.grid;
  mirrorApply({ k: "batch", cmds }, inv, draft);
  let added = 0;
  for (const c of cmds) if (c.k === "place" && c.kind === KIND.BELT && !before.has(c.y * live.W + c.x) && draft.has(c.y * live.W + c.x)) added++;
  let meta: { cs: number[]; rev: number; wait: number } | null = null;
  if (coop) {
    const cs = opts.bp ? [coopSend({ k: "bp", ...opts.bp })].filter(Boolean) : coopIssue(cmd);
    meta = { cs, rev: 0, wait: cs.length };
  } else {
    live.link.send({ t: "cmd", id: ++cmdId, cmd });
    layoutDirty = true;
  }
  const s = useFactory.getState();
  if (opts.record !== false && inv.length) {
    const u = inv.reverse();
    if (meta) undoMeta.set(u, meta);
    useFactory.setState({ undo: [...s.undo.slice(-63), u], redo: [] });
  }
  useFactory.setState((st) => ({
    newBelts: st.newBelts + added,
    phase: st.phase === "result" ? "build" : st.phase,
    result: st.phase === "result" ? null : st.result,
    res2: st.phase === "result" ? null : st.res2,
    rev: st.rev + 1,
    ...freshHint(st),
  }));
}

/**
 * gợi ý đang hiện được tính cho bố cục LÚC CHẤM — bố cục đổi thì tính lại theo gương hiện tại (chơi thử D: gợi ý cũ / sai bệnh sau khi
 * đã sửa). Gợi ý riêng của màn (cần số đo) không tính lại được → thay bằng chẩn đoán nối hiện tại, không có thì gợi ý chung.
 */
function freshHint(s: FS): Partial<FS> {
  return s.hint ? { hintText: layoutHint() } : {};
}

/** co-op: hoàn tác / làm lại = LỆNH BÙ nguyên tử gửi nghiêm (máy chủ từ chối "stale" nếu bạn cùng phòng đã sửa các ô đó sau bước này) */
function coopStep(cmds: Command[], from: "undo" | "redo"): boolean {
  const meta = undoMeta.get(cmds);
  if (!meta || meta.wait > 0) {
    qolToast(T("Chờ máy chủ xác nhận…", "Waiting for the server to confirm that step…"), { key: "factory-coop", ms: 1600 });
    return false;
  }
  const back: Command[] = [];
  mirrorApply({ k: "batch", cmds }, back, new Map(live.grid));
  const cs = coopSend({ k: "batch", atomic: true, cmds }, { strict: true, base: meta.rev });
  if (!cs) return false;
  const nb = back.reverse();
  undoMeta.set(nb, { cs: [cs], rev: 0, wait: 1 });
  const s = useFactory.getState();
  if (from === "undo") useFactory.setState({ undo: s.undo.slice(0, -1), redo: [...s.redo, nb], rev: s.rev + 1 });
  else useFactory.setState({ redo: s.redo.slice(0, -1), undo: [...s.undo, nb], rev: s.rev + 1 });
  return true;
}
export function undo() {
  const s = useFactory.getState();
  const inv = s.undo[s.undo.length - 1];
  if (!inv || measureLocked()) return;
  if (coopOn()) {
    if (coopStep(inv, "undo")) sfx.uiBack();
    return;
  }
  const back: Command[] = [];
  mirrorApply({ k: "batch", cmds: inv }, back);
  live.link?.send({ t: "cmd", id: ++cmdId, cmd: { k: "batch", cmds: inv } });
  layoutDirty = true;
  useFactory.setState({ undo: s.undo.slice(0, -1), redo: [...s.redo, back.reverse()], rev: s.rev + 1, ...staleResult(s), ...freshHint(s) });
  sfx.uiBack();
}
export function redo() {
  const s = useFactory.getState();
  const fwd = s.redo[s.redo.length - 1];
  if (!fwd || measureLocked()) return;
  if (coopOn()) {
    if (coopStep(fwd, "redo")) sfx.click();
    return;
  }
  const back: Command[] = [];
  mirrorApply({ k: "batch", cmds: fwd }, back);
  live.link?.send({ t: "cmd", id: ++cmdId, cmd: { k: "batch", cmds: fwd } });
  layoutDirty = true;
  useFactory.setState({ redo: s.redo.slice(0, -1), undo: [...s.undo, back.reverse()], rev: s.rev + 1, ...staleResult(s), ...freshHint(s) });
  sfx.click();
}

/** bố cục vừa đổi (hoàn tác / làm lại) → thẻ kết quả cũ không còn đúng: đóng (chơi thử C — sửa xong vẫn hiện kết quả cũ) */
function staleResult(s: FS): Partial<FS> {
  return s.phase === "result" ? { phase: "build", result: null, res2: null } : {};
}

/** ⟳ chạy lại từ đầu: dựng lại bản đồ (kể cả băng khoá có sẵn) GIỮ bố cục — xoá mọi hàng đang kẹt / tồn trên băng, trong kho, trên tay */
export function restartRun() {
  const s = useFactory.getState();
  if (!specOf(s.level) || coopOn()) {
    if (coopOn()) qolToast(T("Phòng chung chạy liên tục theo nhịp máy chủ", "The shared room runs continuously (server-paced)"), { key: "factory-coop", ms: 2000 });
    return;
  }
  live.link?.send({ t: "init", level: s.level, mode: s.mode, keep: true });
  useFactory.setState({ phase: "build", measureP: 0, result: null, res2: null, paused: false });
  qolToast(T("Đã chạy lại từ đầu — giữ bố cục, dọn hàng tắc", "Restarted — layout kept, jammed items cleared"), { key: "factory-restart", ms: 2000 });
  sfx.click();
}

/** biên nhận co-op của ý định cs: ghi revision cho bước hoàn tác; bị từ chối / không áp gì → bỏ bước đó khỏi ngăn + báo lý do */
function onCoopAck(cs: number, ok: boolean, n: number, rev: number, err?: string) {
  const s = useFactory.getState();
  for (const key of ["undo", "redo"] as const)
    for (const u of s[key]) {
      const meta = undoMeta.get(u);
      if (!meta || !meta.cs.includes(cs)) continue;
      meta.wait = Math.max(0, meta.wait - 1);
      if (ok && n > 0) meta.rev = Math.max(meta.rev, rev);
      else if (!meta.rev && !meta.wait) useFactory.setState({ [key]: useFactory.getState()[key].filter((x) => x !== u) } as Partial<FS>);
    }
  if (!ok && err) errToast(err);
}

// ───────────── co-op: móc cho coop.ts ─────────────

const gradeIds = new Set<number>();
/** id của yêu cầu chấm chính thức mới nhất (kết quả của yêu cầu cũ hơn bị bỏ) */
let officialId = 0;
const coopHooks = {
  link: () => live.link,
  level: () => useFactory.getState().level,
  W: () => live.W,
  onAck: onCoopAck,
  onGrade: (m: { id: number; mode?: string; out?: unknown; err?: string; ms?: number }) => onOfficial(m),
  onJoined: () => {
    flushSave();
    live.frame = null;
    live.stats = null;
    live.bpProbe = null;
    useFactory.setState({ mode: "main", phase: "build", res2: null, result: null, official: null, undo: [], redo: [], selected: null, pairStart: null, tapStart: null, paused: false, bp: null, bpSel: null });
    qolToast(T("Đã vào phòng chung — máy chủ xác nhận mọi thao tác", "Joined the shared room — every action is confirmed by the server"), { key: "factory-coop", ms: 2600 });
  },
  onLeft: (why: string) => {
    if (why === "level" || why === "exit") return;
    if (why === "nofeature") qolToast(T("Máy chủ ngừng hỗ trợ cùng xây — chơi một mình", "Server no longer supports co-op — playing solo"), { key: "factory-coop", kind: "warn", ms: 3000 });
    useFactory.setState({ undo: [], redo: [] });
    loadLevel(useFactory.getState().level);
  },
  toast: (vi: string, en: string, kind?: "warn" | "info") => qolToast(T(vi, en), { key: "factory-coop", kind, ms: 2800 }),
};

/** vào phòng chung của màn hiện tại: "new" = lập mới, "party" = phòng tổ đội, hoặc mã 4 ký tự */
export function coopStart(room: string) {
  const s = useFactory.getState();
  const spec = specOf(s.level);
  if (!spec || s.level === "stress") return;
  flushSave();
  coopJoin(room);
}
export function coopStop() {
  coopLeave("leave");
}

/** kết quả chấm CHÍNH THỨC từ máy chủ (co-op: là kết quả duy nhất; một mình: nhãn xác nhận cho kết quả tạm tính) */
function onOfficial(m: { id: number; mode?: string; out?: unknown; err?: string; ms?: number }) {
  if (!gradeIds.has(m.id)) return;
  gradeIds.delete(m.id);
  // chỉ nhận kết quả của yêu cầu MỚI NHẤT — kết quả muộn của bố cục cũ (vd. hầm vừa gỡ) không được dán lên lượt chấm hiện tại
  if (m.id !== officialId) return;
  const s = useFactory.getState();
  const spec = specOf(s.level);
  const coop = coopOn();
  if (m.err || !m.out) {
    useFactory.setState({ official: { err: m.err ?? "?" } });
    if (coop) {
      useFactory.setState({ phase: "build", measureP: 0 });
      qolToast(T("Máy chủ chưa chấm được — thử lại", "The server couldn't grade — try again"), { key: "factory-coop", kind: "warn", ms: 2600 });
    }
    return;
  }
  const out = m.out as { rs: 1 | 2; mode: Mode; res?: RunResult; m?: Measurement };
  if (out.rs === 2 && out.res && isLevel2(spec)) {
    const r = out.res;
    if (coop) onGraded(out.mode, r.g, r.layout, r.scen, r.err);
    const j = r.g ? spec.judge({ g: r.g, layout: r.layout, scen: r.scen, mode: out.mode }) : null;
    useFactory.setState({ official: { pass: !!j?.pass, opt: !!j?.opt, ms: m.ms, key: gradeKey(r.g, r.err) } });
  } else if (out.rs === 1 && out.m && spec) {
    if (coop) onMeasured(out.m);
    const v = judge(spec, out.m, { variant: out.mode === "variant", newBelts: useFactory.getState().newBelts });
    useFactory.setState({ official: { pass: v.pass, ms: m.ms, key: `v1:${v.pass}` } });
  }
}
/** gửi bố cục hiện hành cho máy chủ chấm lạnh (một mình: kèm theo kết quả tạm tính; co-op: máy chủ chấm bố cục của phòng) */
function requestOfficial(mode: Mode) {
  const s = useFactory.getState();
  const id = ++cmdId;
  officialId = id;
  if (coopOn()) {
    gradeIds.add(id);
    coopGrade(id, mode);
    return;
  }
  const spec = specOf(s.level);
  if (!spec?.n) return;
  const bp = capture(mirrorEnts(), 0, 0, live.W - 1, live.H - 1, (spec.ruleset ?? 1) as 1 | 2);
  const ok = officialGrade(id, s.level, mode, bp ? encodeBlueprint(bp) : "", bp?.ox ?? 0, bp?.oy ?? 0);
  if (ok) {
    gradeIds.add(id);
    useFactory.setState({ official: { pending: true } });
  } else useFactory.setState({ official: null });
}
/** gương lưới → công trình nguồn cho bản thiết kế (chỉ công trình đã xác nhận) */
function mirrorEnts(): BpSrcEnt[] {
  const out: BpSrcEnt[] = [];
  for (const e of live.grid.values()) if (e.id >= 0) out.push({ x: e.x, y: e.y, kind: e.kind, dir: e.dir, p0: e.p0, p1: e.p1, p2: e.p2, locked: e.locked });
  return out;
}

// ───────────── tự lưu · xuất / nhập tệp ─────────────

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let loadTok = 0;
/** người chơi đã sửa bố cục từ lần nạp / lưu gần nhất (không lưu bố cục dựng sẵn của màn chưa đụng tới) */
let layoutDirty = false;
function scheduleSave() {
  if (coopOn() || typeof window === "undefined" || !layoutDirty) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 2500);
}
/** bố cục người chơi từ gương (đã xác nhận) — như layoutCommands của lõi */
export function mirrorLayout(): Command[] {
  const out: Command[] = [];
  for (const c of [...live.grid.keys()].sort((a, b) => a - b)) {
    const e = live.grid.get(c)!;
    if (e.id < 0 || e.locked) continue;
    if (isPairKind(e.kind)) {
      if (e.p0 === 0) out.push({ k: "pair", x: e.x, y: e.y, kind: e.kind as never, dir: e.dir as Dir, len: e.p2 ?? 2 });
      continue;
    }
    out.push({ k: "place", x: e.x, y: e.y, kind: e.kind as never, dir: e.dir as Dir, p0: e.p0, p1: e.p1 });
  }
  return cleanLayout(out);
}
function flushSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const s = useFactory.getState();
  const spec = specOf(s.level);
  if (coopOn() || !spec || !live.layout || s.level === "stress" || s.level === WORLD_ID || !layoutDirty) return;
  layoutDirty = false;
  const layout = mirrorLayout();
  void storeSlot(saveSlot(s.level, s.mode), { v: 1, level: s.level, mode: s.mode, ruleset: (spec.ruleset ?? 1) as 1 | 2, at: Date.now(), tick: live.frame?.tick ?? 0, layout }).then((ok) => {
    if (ok) useFactory.setState({ savedAt: performance.now() });
  });
}
/** tải tệp bố cục (MNSV1.…) */
export function exportLayoutFile() {
  const s = useFactory.getState();
  const spec = specOf(s.level);
  if (!spec) return;
  downloadText(`mach-nguon-${s.level}.mnsave`, exportSave({ v: 1, level: s.level, mode: s.mode, ruleset: (spec.ruleset ?? 1) as 1 | 2, at: Date.now(), tick: live.frame?.tick ?? 0, layout: mirrorLayout() }));
  sfx.click();
}
/** nhập tệp bố cục: đúng màn → dựng lại màn kèm bố cục (chơi một mình) */
export function importLayoutFile(text: string): boolean {
  const sv = importSave(text);
  if (!sv || !specOf(sv.level)) {
    qolToast(T("Tệp bố cục hỏng hoặc sai định dạng", "That layout file is damaged or not a layout"), { key: "factory-save", kind: "warn", ms: 2600 });
    return false;
  }
  if (coopOn()) {
    qolToast(T("Rời phòng chung trước khi nhập bố cục", "Leave the shared room before importing a layout"), { key: "factory-save", kind: "warn", ms: 2600 });
    return false;
  }
  if (sv.level !== useFactory.getState().level) loadLevel(sv.level);
  ++loadTok;
  live.link?.send({ t: "init", level: sv.level, layout: sv.layout });
  layoutDirty = true;
  useFactory.setState({ undo: [], redo: [] });
  qolToast(T(`Đã nhập ${sv.layout.length} công trình`, `Imported ${sv.layout.length} structures`), { key: "factory-save", ms: 2200 });
  return true;
}
/** xoá bố cục đã lưu + dựng lại màn trống */
export function clearLayout() {
  const s = useFactory.getState();
  if (coopOn()) return;
  ++loadTok;
  layoutDirty = false;
  void dropSlot(saveSlot(s.level, s.mode));
  live.link?.send({ t: "init", level: s.level });
  useFactory.setState({ undo: [], redo: [], res2: null, result: null, phase: "build", official: null });
}

// ───────────── bản thiết kế cá nhân ─────────────

export function bpMode(m: null | "sel" | "paste") {
  useFactory.setState({ bp: m, bpSel: null, tool: "view", selected: null, pairStart: null, tapStart: null });
  live.bpProbe = null;
}
export function bpSetSel(r: { x0: number; y0: number; x1: number; y1: number } | null) {
  useFactory.setState({ bpSel: r });
}
/** lưu vùng đã chọn thành bản thiết kế mới (đầu thư viện) và chuyển sang dán */
export function bpSaveSel(): boolean {
  const s = useFactory.getState();
  const r = s.bpSel;
  const spec = specOf(s.level);
  if (!r || !spec) return false;
  const bp = capture(mirrorEnts(), r.x0, r.y0, r.x1, r.y1, (spec.ruleset ?? 1) as 1 | 2);
  if (!bp) {
    qolToast(T("Không có công trình tự xây trong vùng", "No structures of yours in that area"), { key: "factory-bp", kind: "warn", ms: 2200 });
    return false;
  }
  const str = encodeBlueprint(bp);
  const d = decodeBlueprint(str);
  const e: BpEntry = { id: d.ok ? d.id : String(Date.now()), name: `${bp.W}×${bp.H} · ${bp.recs.length}`, s: str, n: bp.recs.length, at: Date.now() };
  const lib = [e, ...s.bpLib.filter((x) => x.id !== e.id)].slice(0, 40);
  storeBpLib(lib);
  useFactory.setState({ bpLib: lib, bp: "paste", bpCur: { s: str, name: e.name, rot: 0 }, bpSel: null });
  sfx.click();
  return true;
}
export function bpPick(i: number) {
  const e = useFactory.getState().bpLib[i];
  if (!e) return;
  useFactory.setState({ bp: "paste", bpCur: { s: e.s, name: e.name, rot: 0 }, tool: "view", selected: null });
  live.bpProbe = null;
}
export function bpRotate() {
  const s = useFactory.getState();
  if (s.bpCur) useFactory.setState({ bpCur: { ...s.bpCur, rot: (s.bpCur.rot + 1) & 3 } });
  live.bpProbe = null;
}
export function bpDelete(i: number) {
  const lib = useFactory.getState().bpLib.filter((_, k) => k !== i);
  storeBpLib(lib);
  useFactory.setState({ bpLib: lib });
}
/** nhập chuỗi bản thiết kế (dán từ bạn / tệp) vào thư viện */
export function bpImport(text: string): boolean {
  const d = decodeBlueprint(text);
  if (!d.ok) {
    qolToast(T("Mã bản thiết kế không hợp lệ", "That blueprint string isn't valid"), { key: "factory-bp", kind: "warn", ms: 2200 });
    return false;
  }
  const s = useFactory.getState();
  const e: BpEntry = { id: d.id, name: `${d.bp.W}×${d.bp.H} · ${d.bp.recs.length}`, s: text.trim(), n: d.bp.recs.length, at: Date.now() };
  const lib = [e, ...s.bpLib.filter((x) => x.id !== e.id)].slice(0, 40);
  storeBpLib(lib);
  useFactory.setState({ bpLib: lib });
  return true;
}
/** vị trí dán: bản thiết kế đã xoay, góc trên-trái để TÂM khung nằm ở ô (x, y) */
export function bpPlacement(x: number, y: number): { bp: Blueprint; ox: number; oy: number; cmds: Command[] } | null {
  const cur = useFactory.getState().bpCur;
  if (!cur) return null;
  const d = decodeBlueprint(cur.s);
  if (!d.ok) return null;
  const bp = rotateBlueprint(d.bp, cur.rot);
  const ox = x - Math.floor((bp.W - 1) / 2);
  const oy = y - Math.floor((bp.H - 1) / 2);
  return { bp, ox, oy, cmds: blueprintCommands(bp, ox, oy) };
}
const probeKeys = new Map<number, string>();
/** khoá bóng ma dán (vị trí + phép xoay + revision bố cục) */
export function bpProbeKey(x: number, y: number) {
  const p = bpPlacement(x, y);
  const cur = useFactory.getState().bpCur;
  return p && cur ? `${cur.s.length}:${cur.rot}:${p.ox},${p.oy}:${useFactory.getState().rev}` : "";
}
/** xin lõi kiểm từng ô của bóng ma dán (trả về qua "probed") */
export function bpProbe(x: number, y: number) {
  const p = bpPlacement(x, y);
  const key = bpProbeKey(x, y);
  if (!p || !key || live.bpProbe?.key === key || [...probeKeys.values()].includes(key)) return;
  const id = ++cmdId;
  probeKeys.set(id, key);
  if (probeKeys.size > 8) probeKeys.delete(probeKeys.keys().next().value as number);
  live.link?.send({ t: "probe", id, cmds: p.cmds });
}
/** dán bản thiết kế với tâm ở (x, y): MỘT lệnh nguyên tử (co-op: gửi gọn dạng chuỗi, máy chủ khai triển) */
export function bpPasteAt(x: number, y: number) {
  const s = useFactory.getState();
  const p = bpPlacement(x, y);
  const spec = specOf(s.level);
  if (!p || !spec || !s.bpCur) return;
  if (p.bp.ruleset !== (spec.ruleset ?? 1)) return errToast("ruleset");
  issue(p.cmds, { atomic: true, bp: { s: s.bpCur.s, x: p.ox, y: p.oy, r: s.bpCur.rot } });
  sfx.block("place", 1);
}

// ───────────── hầm / cầu: thao tác hai đầu ─────────────

/**
 * Bộ chuyển "gương lưới → mô phỏng tối giản" cho `checkPair` (cùng luật lõi, chạy trên luồng chính cho bóng ma): đất, cao độ, cờ
 * địa hình từ bố cục; ô chiếm từ gương; dải ngầm / mặt cầu suy từ các cặp đang có.
 */
/** ô (x, y) là băng của người chơi (không khoá) — miệng hầm / cầu đặt đè lên được (thay băng) */
const ownBelt = (x: number, y: number) => {
  const e = live.grid.get(y * live.W + x);
  return !!e && e.kind === KIND.BELT && !e.locked;
};
/** kiểm cặp với hai đầu là băng của mình coi như trống (sẽ được gỡ cùng lúc khi đặt cặp) */
function checkPairFree(a: FactorySim, kind: number, x: number, y: number, dir: Dir, len: number) {
  const ex = x + DX[dir] * len;
  const ey = y + DY[dir] * len;
  const saved: [number, number][] = [];
  for (const [cx, cy] of [
    [x, y],
    [ex, ey],
  ])
    if (cx >= 0 && cy >= 0 && cx < live.W && cy < live.H && ownBelt(cx, cy)) {
      const c = cy * live.W + cx;
      saved.push([c, a.cell[c]]);
      a.cell[c] = -1;
    }
  const r = checkPair(a, kind, x, y, dir, len);
  for (const [c, v] of saved) a.cell[c] = v;
  return r;
}

export function pairAdapter(): FactorySim | null {
  const L = live.layout;
  if (!L || L.ruleset !== 2) return null;
  // thuần, có test (pairMirror.ts — chơi thử mù đợt 3: thiếu `at` làm sập thế giới khi chạm miệng hầm)
  return pairMirror({ W: live.W, H: live.H, land: live.land, height: L.height, tflags: L.tflags, grid: live.grid });
}
/** các ô ra theo 4 hướng từ miệng vào (x, y): hợp lệ / lý do (bóng ma) */
export function pairExits(kind: number, x: number, y: number): { x: number; y: number; dir: Dir; len: number; ok: boolean; err?: CmdError }[] {
  const a = pairAdapter();
  if (!a) return [];
  const out: { x: number; y: number; dir: Dir; len: number; ok: boolean; err?: CmdError }[] = [];
  for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir)
    for (let len = 2; len <= PAIR_MAX + 1; len++) {
      const r = checkPairFree(a, kind, x, y, d, len);
      out.push({ x: x + DX[d] * len, y: y + DY[d] * len, dir: d, len, ok: r.ok, err: r.err });
    }
  return out;
}
const pairKindOf = (t: Tool) => (t === "tunnel" ? KIND.TUNNEL : t === "bridge" ? KIND.BRIDGE : 0);

/** đặt công cụ hiện tại tại ô (x, y) — hầm / cầu: chạm miệng vào, rồi chạm ô ra (cùng hàng / cột) */
export function placeAt(x: number, y: number) {
  const s = useFactory.getState();
  if (s.tool === "view" || s.tool === "remove") return;
  const pk = pairKindOf(s.tool);
  if (pk) {
    const st = s.pairStart;
    if (!st) {
      // chạm lên ĐẦU BĂNG của mình cũng được: băng đó sẽ được thay bằng miệng vào (chơi thử B: "Ô đã có công trình")
      if (live.grid.has(y * live.W + x) && !ownBelt(x, y)) return errToast("occupied");
      if (!live.land[y * live.W + x]) return errToast("water");
      if (live.layout?.tflags && live.layout.tflags[y * live.W + x] & TER.SLOT) return errToast("slot");
      useFactory.setState({ pairStart: { x, y } });
      sfx.click();
      return;
    }
    if (st.x === x && st.y === y) {
      useFactory.setState({ pairStart: null });
      sfx.uiBack();
      return;
    }
    if (st.x !== x && st.y !== y) return errToast("range");
    const dir = (x > st.x ? 0 : y > st.y ? 1 : x < st.x ? 2 : 3) as Dir;
    const len = Math.abs(x - st.x) + Math.abs(y - st.y);
    const a = pairAdapter();
    const r = a ? checkPairFree(a, pk, st.x, st.y, dir, len) : { ok: true };
    if (!r.ok) return errToast(r.err ?? "range");
    const rm: Command[] = [];
    if (ownBelt(st.x, st.y)) rm.push({ k: "remove", x: st.x, y: st.y });
    if (ownBelt(x, y)) rm.push({ k: "remove", x, y });
    const pc: Command = { k: "pair", x: st.x, y: st.y, kind: pk as never, dir, len };
    // gỡ băng ở hai đầu + đặt cặp NGUYÊN TỬ (một bước hoàn tác; cặp hỏng thì băng giữ nguyên)
    if (rm.length) issue([...rm, pc], { atomic: true });
    else issue([pc]);
    useFactory.setState({ pairStart: null, dir });
    // tiếng đặt: FactorySound (so bố cục trước – sau, theo loại công trình)
    return;
  }
  const cmd = toolCmd(s.tool, x, y, s.dir, { filter: s.filterItem });
  if (cmd.k === "place" && cmd.kind === KIND.SPLIT && s.splitCfg.p0) Object.assign(cmd, { p0: s.splitCfg.p0, p1: s.splitCfg.p1 });
  // bộ chia / máy / kho đặt lên ô có đúng một dòng đổ vào mà hướng đang chọn không nhận → tự quay đón dòng (chơi thử D · bug 7), báo rõ
  if (cmd.k === "place") {
    const od = orientToFeed(mirrorMap(), cmd.kind, cmd.p0 ?? 0, x, y, s.dir);
    if (od !== null) {
      cmd.dir = od;
      qolToast(T("Đã tự xoay theo hướng băng đưa hàng vào", "Turned to take the belt feeding this tile"), { key: "factory-orient", ms: 2000 });
    }
    // B4: bến sà lan quay mặt vào ô bờ có kho (bốc) / bến nhận hoặc kho (dỡ) — hướng đang chọn không trúng thì tự xoay
    if (cmd.kind === KIND.DOCK) {
      const ok = (d: number) => {
        const nx = x + [1, 0, -1, 0][d];
        const ny = y + [0, 1, 0, -1][d];
        const e = nx < 0 || ny < 0 || nx >= live.W || ny >= live.H ? undefined : live.grid.get(ny * live.W + nx);
        return !!e && (e.kind === KIND.CHEST || ((cmd.p0 ?? 0) === 1 && (e.kind === KIND.SINK || e.kind === KIND.MACHINE)));
      };
      if (!ok(cmd.dir)) {
        const d = [0, 1, 2, 3].find(ok);
        if (d !== undefined) {
          cmd.dir = d as Dir;
          qolToast(T("Bến đã tự quay mặt vào kho / bến nhận trên bờ", "Dock turned to face the store / receiver on shore"), { key: "factory-orient", ms: 2000 });
        } else
          // F19 (chơi thử mù đợt 3–4): ô nước sát bờ đất cao dễ chạm lệch một hàng → bến không sát kho / chợ nào, sà lan cập mà không bốc
          // / dỡ được. Báo ngay lúc đặt thay vì để tới lúc chấm ra 0
          qolToast(
            (cmd.p0 ?? 0) === 0
              ? T("Bến bốc này không sát kho đệm nào — sà lan sẽ không có hàng để bốc. Đặt bến trên ô nước NGAY CẠNH kho.", "This loading dock isn't next to any buffer — barges will have nothing to load. Put it on the water tile RIGHT NEXT to a buffer.")
              : T("Bến dỡ này không sát chợ / kho nào — sà lan sẽ không dỡ được. Đặt bến trên ô nước NGAY CẠNH chợ.", "This unloading dock isn't next to the market or a buffer — barges can't unload. Put it on the water tile RIGHT NEXT to the market."),
            { key: "factory-orient", kind: "warn", ms: 3600 },
          );
      }
    }
  }
  // đặt bộ chia / tay / máy lên ô BĂNG của mình = thay (gỡ băng + đặt, một bước hoàn tác) — như băng đè băng (chơi thử A)
  const cur = live.grid.get(y * live.W + x);
  if (cur && cur.kind === KIND.BELT && !cur.locked && !isBeltTool(s.tool)) issue([{ k: "remove", x, y }, cmd]);
  else issue([cmd]);
  // tiếng đặt: FactorySound (so bố cục trước – sau, theo loại công trình)
}

/** màn 1–3: rời biến thể ★3 (nguồn đổi) → dựng lại bản đồ gốc GIỮ bố cục (chơi thử A: nguồn giữ 9/phút, mục tiêu âm thầm đổi) */
export function exitVariant() {
  const s = useFactory.getState();
  if (!s.variant || isLevel2(specOf(s.level)) || coopOn()) return;
  live.link?.send({ t: "init", level: s.level, keep: true });
  useFactory.setState({ variant: false, variantPredict: null, phase: "build", result: null, measureP: 0 });
  sfx.uiBack();
}

/**
 * mốc của lời gợi ý (diag.landmarkOf nói "bến A" / "nguồn") đổi sang tên nơi nhận / nguồn CỦA MÀN: "cạnh chợ", "cách cảng 2 ô", "cạnh mỏ"
 * (chơi thử mù đợt 5, màn 27: "cách bến A 2 ô" trong khi đề và thẻ gọi là cảng)
 */
function siteWords(lm: { vi: string; en: string }): { vi: string; en: string } {
  const st = sitesNow();
  if (st.sink === "dock" && st.src === "source") return lm;
  let n = 0;
  for (const e of live.grid.values()) if (e.kind === KIND.SINK) n++;
  const sink = (lang: "vi" | "en") => (_m: string, l: string) => lowerFirst(sinkName(st.sink, Math.max(0, "ABCD".indexOf(l)), n, lang));
  const src = SITE_NAMES[st.src];
  return {
    vi: lm.vi.replace(/bến ?([A-D]?)\b/u, sink("vi")).replace(/nguồn/u, lowerFirst(src.vi)),
    en: lm.en.replace(/dock ?([A-D]?)\b/, sink("en")).replace(/the source/, `the ${lowerFirst(src.en)}`),
  };
}

/** gợi ý theo bố cục thật (diag.layoutIssue) — null nếu không thấy lỗi nối */
export function layoutHint(): { vi: string; en: string; at: { x: number; y: number } } | null {
  const i = layoutIssue(mirrorMap(), live.grid.values());
  if (!i) return null;
  // màn cảm ứng không có phím R (chơi thử mù đợt 5, màn 27: "Xoay (R) hoặc nối băng" trên điện thoại) → gọi tên nút trên thẻ
  const touch = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
  const rotVi = touch ? "Chạm ô đó rồi bấm Xoay ↻" : "Xoay (R)";
  const rotEn = touch ? "Tap it and press Rotate ↻" : "Rotate (R)";
  // không in toạ độ lưới (chơi thử D · bug 7): nói theo mốc gần nhất + tô vòng vàng nhấp nháy ở ô đó (`at`, FactoryScene)
  const lm = siteWords(landmarkOf(live.grid.values(), i.x, i.y));
  const vAt = `(vòng vàng${lm.vi ? ", " + lm.vi : ""})`;
  const eAt = `(amber ring${lm.en ? ", " + lm.en : ""})`;
  const at = { x: i.x, y: i.y };
  switch (i.k) {
    case "dead":
      return {
        vi: `Đầu ra ${vAt} ${i.why === "edge" ? "quay ra mép bản đồ" : i.why === "cliff" ? "đâm vào vách bậc không dốc" : i.why === "refuse" ? "đâm vào mặt không nhận của công trình phía trước" : "đổ vào ô trống"} — hàng tắc. ${rotVi} hoặc nối băng ở đầu đỏ.`,
        en: `An output ${eAt} ${i.why === "edge" ? "faces the map edge" : i.why === "cliff" ? "hits a step with no ramp" : i.why === "refuse" ? "hits a face that doesn't accept" : "faces an empty tile"} — items stop there. ${rotEn} or extend the belt (red end in the scene).`,
        at,
      };
    case "loop":
      return { vi: `Băng ${vAt} chạy vòng kín — hàng quay mãi, không tới bến.`, en: `The belt ${eAt} forms a closed loop with no exit — items circle forever.`, at };
    case "drop":
      return { vi: `Tay gắp ${vAt} thả vào ô trống — đặt băng / máy ở ô có nhãn THẢ.`, en: `The inserter ${eAt} drops into an empty tile — put a belt / machine on its DROP tile.`, at };
    case "unfed":
      return { vi: `Máy ${vAt} thiếu băng / tay gắp vào mặt nhận (chấm xanh).`, en: `Nothing feeds the machine ${eAt} on its input faces (green dots).`, at };
    case "stub":
      return { vi: `Chưa có băng đưa hàng vào cuống bến ${vAt} — kéo vào TẬN ô đó.`, en: `The dock stub ${eAt} gets nothing — drag your belt INTO that tile, not just next to it.`, at };
  }
}
export function removeAt(cells: { x: number; y: number }[]) {
  const cmds: Command[] = [];
  for (const c of cells) {
    const e = live.grid.get(c.y * live.W + c.x);
    if (e && !e.locked) cmds.push({ k: "remove", x: c.x, y: c.y });
    else if (e?.locked && cells.length === 1) errToast("locked");
  }
  if (cmds.length) {
    issue(cmds);
    // tiếng gỡ: FactorySound (so bố cục)
  }
}
export function rotateAt(x: number, y: number, steps: 1 | 2 = 1) {
  const e = live.grid.get(y * live.W + x);
  if (!e) return false;
  if (e.locked) {
    errToast("locked");
    return true;
  }
  if (isPairKind(e.kind)) {
    errToast("pair");
    return true;
  }
  issue([steps === 1 ? { k: "rotate", x, y } : { k: "rotate", x, y, dir: ((e.dir + steps) & 3) as Dir }]);
  // tiếng xoay: FactorySound (so bố cục) — bánh cóc của nhà máy
  return true;
}
/** cấu hình bộ chia (chế độ + ngả) / tay lọc (món) — lệnh "config" của người chơi */
export function configAt(x: number, y: number, p0: number | undefined, p1: number | undefined) {
  const e = live.grid.get(y * live.W + x);
  if (!e || e.locked) return;
  issue([{ k: "config", x, y, p0, p1 }]);
  sfx.click();
}

// ───────────── đo · dự đoán · kết quả ─────────────

export function setSpeed(paused: boolean) {
  if (coopOn()) {
    qolToast(T("Phòng chung chạy liên tục theo nhịp máy chủ", "The shared room runs continuously (server-paced)"), { key: "factory-coop", ms: 2000 });
    return;
  }
  useFactory.setState({ paused });
  live.link?.send({ t: "speed", v: paused ? 0 : 1 });
}

export function startMeasure() {
  const s = useFactory.getState();
  const spec = specOf(s.level);
  if (!spec || s.phase === "measure") return;
  if (coopOn()) {
    // co-op: chỉ máy chủ chấm (chạy lạnh bố cục chung trên bản đồ màn — kết quả chính thức cho cả phòng)
    if (isLevel2(spec) && s.mode === "deep" && spec.deep.kind !== "play") return runDeep();
    requestOfficial(isLevel2(spec) ? s.mode : "main");
    useFactory.setState({ phase: "measure", measureP: 0, predictOpen: false, res2: null, result: null, selected: null, pairStart: null, official: { pending: true } });
    sfx.cast();
    return;
  }
  if (isLevel2(spec)) {
    // màn 4–12: chấm hợp đồng LẠNH trong Worker (bố cục đóng băng, không mang tồn thử) — TẠM TÍNH; máy chủ (nếu có) chấm lại chính thức
    if (s.mode === "deep" && spec.deep.kind !== "play") return runDeep();
    if (s.mode === "deep") sendDeep(s.deepAnswers);
    else sendGrade(s.mode);
    useFactory.setState({ phase: "measure", measureP: 0, predictOpen: false, res2: null, selected: null, pairStart: null, official: null });
    if (s.mode !== "deep") requestOfficial(s.mode);
    sfx.cast();
    return;
  }
  live.link?.send({ t: "measure", warm: spec.warm, win: spec.win, fast: 40 });
  useFactory.setState({ phase: "measure", measureP: 0, predictOpen: false, result: null, paused: false, selected: null, official: null });
  requestOfficial(s.variant ? "variant" : "main");
  sfx.cast();
}
export function cancelMeasure() {
  jobCancel();
  if (coopOn()) {
    // co-op: bỏ kết quả máy chủ của lượt đã huỷ (trước: huỷ xong kết quả vẫn bật ra)
    officialId = -1;
    useFactory.setState({ phase: "build", measureP: 0 });
    return;
  }
  live.link?.send({ t: "cancelMeasure" });
  useFactory.setState({ phase: "build", measureP: 0 });
}

function onMeasured(m: Measurement) {
  const s = useFactory.getState();
  const spec = specOf(s.level);
  if (!spec) return;
  const v = judge(spec, m, { variant: s.variant, newBelts: s.newBelts });
  const predictedRight = !!spec.predict && s.predict === spec.predict.answer;
  const star3 = v.star3 && (!s.variant || s.variantPredict === spec.variant?.predict.answer);
  const stars = starsOf(v.pass, predictedRight, star3);
  const best = Math.max(s.stars[spec.id] ?? 0, stars);
  const all = { ...s.stars, [spec.id]: best };
  if (spec.n > 0) save(all, s.progress);
  const hintText = v.pass ? null : layoutHint();
  useFactory.setState({ phase: "result", result: { v: { ...v, star3 }, m, stars, predictedRight }, runs: s.runs + 1, stars: all, hint: !v.pass && (s.runs + 1 >= 2 || !!hintText), hintText });
  if (v.pass) sfx.levelUp();
  else sfx.miss();
}

/** số sao màn 4–12 = qua + tối ưu + hiểu cơ chế (độc lập, giữ qua các lượt) */
export const stars2 = (p: Prog | undefined) => (p?.pass ? 1 : 0) + (p?.pass && p?.opt ? 1 : 0) + (p?.pass && p?.insight ? 1 : 0);

function onGraded(mode: Mode, g: Grade | null, layout: Command[], scen: ScenResult[] | undefined, err?: string) {
  const s = useFactory.getState();
  const spec = specOf(s.level);
  if (!isLevel2(spec)) return;
  const prog: Prog = { ...(s.progress[spec.id] ?? {}) };
  const prevBest = { ...(prog.best ?? {}) };
  if (!g) {
    useFactory.setState({ phase: "result", res2: { mode, ctx: null, j: null, err, prevBest } });
    sfx.miss();
    return;
  }
  const ctx: JudgeCtx = { g, layout, scen, mode };
  const j = spec.judge(ctx);
  const res: Res2 = { mode, ctx, j, prevBest };
  prog.runs = (prog.runs ?? 0) + 1;
  if (mode === "main") {
    if (j.pass) {
      prog.pass = true;
      if (j.opt) prog.opt = true;
      // kỷ lục từng trục (chỉ lượt ĐẠT hợp đồng)
      const best = { ...(prog.best ?? {}) };
      for (const k of Object.keys(AXES) as AxisKey[]) {
        const v = axisValue(spec, k, ctx);
        if (v === null || !Number.isFinite(v)) continue;
        const b = best[k];
        if (b === undefined || (AXES[k].better > 0 ? v > b : v < b)) best[k] = Math.round(v * 100) / 100;
      }
      prog.best = best;
    }
    if (s.predict && !prog.firstPredict) prog.firstPredict = s.predict;
  } else if (mode === "variant") {
    res.variantAnswer = spec.variant2.answerOf(ctx);
    if (s.variantPredict && !prog.firstVariant) prog.firstVariant = s.variantPredict;
  }
  const progress = { ...s.progress, [spec.id]: prog };
  const stars = { ...s.stars, [spec.id]: Math.max(s.stars[spec.id] ?? 0, stars2(prog)) };
  save(stars, progress);
  // gợi ý theo bố cục thật (luật riêng của màn, rồi chẩn đoán nối chung) thay cho gợi ý chung
  const hintText = mode === "main" && !j.pass ? (spec.hintOf?.(ctx) ?? layoutHint()) : null;
  if (j.pass && live.stats?.sinks.some((v, i) => i % 5 === 3 && v < 0.5))
    qolToast(T("Lượt chấm chạy lại từ đầu. Cảnh có thể còn hàng tắc — bấm Chạy lại (T) để khớp kết quả.", "Grading cold-runs from scratch. The live scene may still hold old jammed items — press Restart (T) to match."), { key: "factory-stale", ms: 4200 });
  useFactory.setState({ phase: "result", res2: res, progress, stars, runs: s.runs + 1, hint: mode === "main" && !j.pass && (s.runs + 1 >= 2 || !!hintText), hintText, whyAnswer: null });
  if (j.pass) sfx.levelUp();
  else sfx.miss();
}

function onDeep(ok: boolean, lines: { vi: string; en: string }[]) {
  const s = useFactory.getState();
  const spec = specOf(s.level);
  if (!isLevel2(spec)) return;
  const prog: Prog = { ...(s.progress[spec.id] ?? {}) };
  if (ok) prog.deep = true;
  const progress = { ...s.progress, [spec.id]: prog };
  save(s.stars, progress);
  useFactory.setState({ phase: "result", res2: { mode: "deep", ctx: null, j: null, deep: { ok, lines } }, progress });
  if (ok) sfx.levelUp();
  else sfx.miss();
}

/** biến thể sâu dạng câu hỏi / kỷ lục: kiểm chứng (câu hỏi: trong Worker — có bàn chạy nặng) */
export function runDeep() {
  const s = useFactory.getState();
  const spec = specOf(s.level);
  if (!isLevel2(spec)) return;
  if (spec.deep.kind === "bests") {
    const r = spec.deep.evaluate({ layout: [], bests: s.progress[spec.id]?.best });
    onDeep(r.ok, r.lines);
    return;
  }
  sendDeep(s.deepAnswers);
  useFactory.setState({ phase: "measure", measureP: 0 });
}

/** câu "vì sao" của biến thể: đúng → sao hiểu cơ chế (sau khi đã chạy biến thể có dự đoán) */
export function answerWhy(id: string) {
  const s = useFactory.getState();
  const spec = specOf(s.level);
  if (!isLevel2(spec) || s.whyAnswer) return;
  const right = id === spec.variant2.why.answer;
  const prog: Prog = { ...(s.progress[spec.id] ?? {}) };
  if (s.res2?.mode === "variant" && insightEarned(spec, s.res2.variantAnswer, s.variantPredict, id)) prog.insight = true;
  const progress = { ...s.progress, [spec.id]: prog };
  const stars = { ...s.stars, [spec.id]: Math.max(s.stars[spec.id] ?? 0, stars2(prog)) };
  save(stars, progress);
  useFactory.setState({ whyAnswer: id, progress, stars });
  if (right) sfx.chime(2);
  else sfx.miss();
}

export function choosePredict(id: string) {
  useFactory.setState({ predict: id, predictOpen: false });
  writePredict(lsOrNull(), useFactory.getState().level, id);
  sfx.click();
}
/** màn 4–12: chạy bàn thử của câu dự đoán (Worker) */
export function runBench() {
  useFactory.setState({ bench: { v: 0, option: "", busy: true } });
  live.link?.send({ t: "bench", id: ++cmdId });
}

/** C2: chuyển sang biến thể (nguồn 9/phút) rồi đo lại; màn 4–12: chế độ biến thể giữ bố cục rồi chấm */
export function runVariant(answer: string) {
  const s = useFactory.getState();
  const spec = specOf(s.level);
  if (isLevel2(spec)) {
    useFactory.setState({ variantPredict: answer, variant: true });
    if (coopOn()) {
      // co-op: chấm biến thể trên máy chủ với bố cục chung (bản đồ phòng không đổi)
      requestOfficial("variant");
      useFactory.setState({ phase: "measure", measureP: 0, official: { pending: true } });
      return;
    }
    if (s.mode !== "variant") {
      // đổi bản đồ (giữ bố cục) → khi Worker báo "inited": không mất công trình nào thì chấm ngay, mất (vd. hầm trong đá cấm
      // khoan) thì để người chơi xây lại trên bản đồ biến thể rồi tự bấm Chấm
      pendingVariantGrade = true;
      setMode("variant");
    } else sendGrade("variant");
    useFactory.setState({ phase: "measure", measureP: 0 });
    return;
  }
  if (!spec?.variant) return;
  useFactory.setState({ variantPredict: answer, variant: true });
  for (const c of spec.variant.cmds) live.link?.send({ t: "cmd", id: ++cmdId, cmd: c });
  startMeasure();
}

export function requestCheck() {
  live.link?.send({ t: "check" });
}

/** tay lọc đang đặt: món lọc (công cụ tay lọc) */
export function setFilterItem(item: number) {
  useFactory.setState({ filterItem: item });
  sfx.click();
}
/** INS biến thể của công cụ (cho bóng ma) */
export const insVariantOf = (t: Tool) => (t === "inserter" ? INS.NORMAL : t === "filterInserter" ? INS.FILTER : t === "longInserter" ? INS.LONG : -1);
