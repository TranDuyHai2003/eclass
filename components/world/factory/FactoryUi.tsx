"use client";
/**
 * HUD Quần đảo Mạch Nguồn (docs/ai-reviews/factory-map/PLAN.md §3.4 + "Giai đoạn 1 — màn 4–12 + giao diện") — gọn kiểu Thung lũng:
 *  trên trái: ← · chip màn (n/12 · tên · sao · chế độ) · một dòng mục tiêu / hướng dẫn thao tác đang dở; trên phải: mạng điện (lớp Điện);
 *  thẻ DỰ ĐOÁN (+ bàn thử của màn 4–12); thẻ KẾT QUẢ (2 trục ghim + "So sánh" mở mọi trục, kỷ lục, mốc lời giải kiểm chứng, vì sao
 *  trích số đo, biến thể / chuyển giao / biến thể sâu); thẻ CÔNG TRÌNH (trạng thái + lý do rảnh + cấu hình bộ chia / tay lọc);
 *  dưới: thanh công cụ theo NHÓM (tay gắp / vượt / nguồn điện mở dải biến thể) + thao tác (hoàn tác, xoay, Quan sát, dừng, CHẤM).
 * Không bảng nào phải cuộn; mọi nút ≥ 44 px; Esc đóng lớp trên cùng; bàn phím / chuột / chạm / tay cầm (phím phát từ tay cầm).
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowRight,
  ChartBar,
  ChevronLeft,
  Cog,
  Droplets,
  Eraser,
  Eye,
  FlaskConical,
  Gauge,
  GraduationCap,
  Grab,
  Hammer,
  Hand,
  Keyboard,
  Layers,
  MoreHorizontal,
  Lightbulb,
  Lock,
  Maximize2,
  ChevronsRight,
  Pickaxe,
  Scissors,
  Mountain,
  Package,
  Pause,
  Play,
  Redo2,
  RotateCw,
  Split,
  Star,
  TimerReset,
  Undo2,
  Users,
  UtilityPole,
  Waves,
  Waypoints,
  Wind,
  X,
  Zap,
  ShieldHalf,
  AudioLines,
  Droplet,
  Cylinder,
  Flame,
  Recycle,
  Cpu,
  Fan,
  Heater,
  ToggleRight,
} from "lucide-react";
import { GATE, INS, INS_REACH, ITEM, ITEMS, KIND, POWER_Q, PUMP_RATE, RECIPES, REASON, SENSE, SPLIT_MODE, VALVE_RATE, recipePerMin, type Dir } from "@/lib/world/factory/defs";
import { RS3_STAT_STRIDE } from "@/lib/world/factory/rs3";
import { levelGate } from "@/lib/world/factory/teacher";
import { TeacherPanel, usePlan } from "./TeacherPanel";
import { CHALLENGES, LEVEL_BY_ID, specText, toolCmd, type Question, type ToolId } from "@/lib/world/factory/levels";
import { gradeKey, officialStatus } from "@/lib/world/factory/grading";
import { AXES, AXIS_ORDER, ISLANDS, ORDER, axisValue, isLevel2, pairTimeHidden, variantViable, type AxisKey, type Level2 } from "@/lib/world/factory/levels2";
import { fedFrom, outIssue, type OutIssue } from "@/lib/world/factory/diag";
import { facingChip } from "@/lib/world/factory/facing";
import { INS_STAT_STRIDE, MACH_STAT_STRIDE, POW_STRIDE, SINK_STAT_STRIDE } from "@/lib/world/factory/host";
import { sfx } from "@/lib/world/sfx";
import { lastDevice } from "@/lib/world/prefs";
import { useLang } from "../store";
import { useCompact } from "../ui/Paged";
import { useEscLayer } from "../ui/escStack";
import { addModKeyLayer } from "../input/keyRemap";
import { transitBusy } from "../ui/transit";
import { actAtCursor, cursor, overviewCam, rotateKey } from "./FactoryScene";
import {
  answerWhy,
  cancelMeasure,
  choosePredict,
  configAt,
  issue,
  live,
  loadLevel,
  redo,
  removeAt,
  requestCheck,
  rotateAt,
  runBench,
  runDeep,
  runVariant,
  setFilterItem,
  setMode,
  setSpeed,
  specOf,
  stars2,
  startMeasure,
  undo,
  useFactory,
  coopStart,
  coopStop,
  bpMode,
  bpSaveSel,
  bpPick,
  bpRotate,
  bpDelete,
  bpImport,
  exportLayoutFile,
  importLayoutFile,
  clearLayout,
  restartRun,
  exitVariant,
  mirrorMap,
  type MirrorEnt,
  type Tool,
} from "./factoryState";
import { qolToast } from "../ui/notes";
import { COOP_COLORS, coopCaps, coopLive, useCoop } from "./coop";
import { useParty } from "../party/party";
import { GlassOpenButton, SciencePanels, ScienceButton } from "./science/ScienceHud";
import { useSci } from "./science/scienceStore";
import { onNet } from "../net";
import "./factory.css";
// sandbox thế giới mở (Giai đoạn 2 — A2)
import { WORLD_ID } from "@/lib/world/factory/world/runtime";
import { toolCfgOf, type ToolCfg } from "@/lib/world/factory/world/spec";
import { SandboxBar, SandboxPanels, WorldEntry } from "./sandbox/SandboxHud";

type Tx = (vi: string, en: string) => string;
type Lang = "vi" | "en";

const TOOL_META: Record<Tool, { icon: typeof Hand; vi: string; en: string }> = {
  view: { icon: Hand, vi: "Xem", en: "View" },
  belt: { icon: Waypoints, vi: "Băng", en: "Belt" },
  split: { icon: Split, vi: "Chia", en: "Split" },
  press: { icon: Hammer, vi: "Lò ép", en: "Press" },
  assemble: { icon: Cog, vi: "Máy lắp", en: "Assembler" },
  chest: { icon: Package, vi: "Kho", en: "Buffer" },
  inserter: { icon: Grab, vi: "Tay", en: "Inserter" },
  filterInserter: { icon: Grab, vi: "Tay lọc", en: "Filter" },
  longInserter: { icon: Grab, vi: "Tay xa", en: "Long" },
  tunnel: { icon: Mountain, vi: "Hầm", en: "Tunnel" },
  bridge: { icon: Waves, vi: "Cầu", en: "Bridge" },
  pole: { icon: UtilityPole, vi: "Cột", en: "Pole" },
  wind: { icon: Wind, vi: "Gió 80W", en: "Wind 80W" },
  wheel: { icon: Droplets, vi: "Guồng 40W", en: "Wheel 40W" },
  seal: { icon: Layers, vi: "Máy dán", en: "Sealer" },
  fastBelt: { icon: ChevronsRight, vi: "Băng nhanh", en: "Fast belt" },
  crack: { icon: Scissors, vi: "Máy tách", en: "Cracker" },
  drill: { icon: Pickaxe, vi: "Khoan", en: "Drill" },
  stab: { icon: ShieldHalf, vi: "Tháp ổn định 30 xu", en: "Stabilizer 30 cr" },
  silencer: { icon: AudioLines, vi: "Lọc nhiễu 20 xu", en: "Silencer 20 cr" },
  // B3 · bộ luật 3
  pipe: { icon: Droplet, vi: "Ống", en: "Pipe" },
  pump: { icon: Fan, vi: "Bơm", en: "Pump" },
  tank: { icon: Cylinder, vi: "Bể", en: "Tank" },
  valve: { icon: Gauge, vi: "Van tràn", en: "Overflow valve" },
  sensor: { icon: ToggleRight, vi: "Cảm biến", en: "Sensor" },
  gate: { icon: Cpu, vi: "Cổng logic", en: "Logic gate" },
  kiln: { icon: Flame, vi: "Lò nung", en: "Kiln" },
  dryAir: { icon: Wind, vi: "Giàn phơi", en: "Air rack" },
  dryHot: { icon: Heater, vi: "Buồng sấy", en: "Heat dryer" },
  burner: { icon: Flame, vi: "Lò đốt mảnh", en: "Shard burner" },
  recycle: { icon: Recycle, vi: "Tái chế", en: "Recycler" },
  remove: { icon: Eraser, vi: "Gỡ", en: "Remove" },
};
/** nhóm công cụ: nhóm nhiều biến thể mở dải chọn phía trên thanh */
const GROUPS: { id: string; tools: ToolId[]; vi?: string; en?: string }[] = [
  { id: "belt", tools: ["belt", "fastBelt"], vi: "Băng", en: "Belt" },
  { id: "split", tools: ["split"] },
  { id: "ins", tools: ["inserter", "filterInserter", "longInserter"], vi: "Tay gắp", en: "Inserter" },
  { id: "cross", tools: ["tunnel", "bridge"], vi: "Vượt", en: "Cross" },
  { id: "pole", tools: ["pole"] },
  { id: "gen", tools: ["wind", "wheel"], vi: "Nguồn", en: "Power" },
  { id: "press", tools: ["press"] },
  { id: "assemble", tools: ["assemble"] },
  { id: "seal", tools: ["seal"] },
  { id: "crack", tools: ["crack"] },
  { id: "chest", tools: ["chest"] },
  // B3 · bộ luật 3
  { id: "fluid", tools: ["pipe", "pump", "tank", "valve"], vi: "Lưu chất", en: "Fluids" },
  { id: "logic", tools: ["sensor", "gate"], vi: "Mạch", en: "Logic" },
  { id: "heat", tools: ["dryAir", "dryHot", "burner", "kiln", "recycle"], vi: "Lò & sấy", en: "Kiln & dry" },
];
/** sandbox thế giới mở: thêm máy khoan, gộp máy (điện thoại: gộp thêm để 7 nút vừa 360 px, nút ≥ 44 px) */
const WORLD_GROUPS: { id: string; tools: ToolId[]; vi?: string; en?: string }[] = [
  { id: "belt", tools: ["belt", "fastBelt"], vi: "Băng", en: "Belt" },
  { id: "split", tools: ["split"] },
  { id: "ins", tools: ["inserter", "filterInserter", "longInserter"], vi: "Tay gắp", en: "Inserter" },
  { id: "cross", tools: ["tunnel", "bridge"], vi: "Vượt", en: "Cross" },
  { id: "gen", tools: ["pole", "wind", "wheel"], vi: "Điện", en: "Power" },
  { id: "drill", tools: ["drill"] },
  { id: "mach", tools: ["press", "assemble", "seal", "crack"], vi: "Máy", en: "Machine" },
  { id: "chest", tools: ["chest"] },
  { id: "def", tools: ["stab", "silencer"], vi: "Phòng hộ", en: "Defense" },
];
const WORLD_GROUPS_COMPACT: { id: string; tools: ToolId[]; vi?: string; en?: string }[] = [
  { id: "belt", tools: ["belt", "fastBelt", "split", "tunnel", "bridge"], vi: "Băng", en: "Belt" },
  { id: "ins", tools: ["inserter", "filterInserter", "longInserter"], vi: "Tay", en: "Arm" },
  { id: "gen", tools: ["pole", "wind", "wheel", "stab", "silencer"], vi: "Điện", en: "Power" },
  { id: "drill", tools: ["drill"] },
  { id: "mach", tools: ["press", "assemble", "seal", "crack", "chest"], vi: "Máy", en: "Make" },
];
type Slot = { id: string; tools: Tool[]; vi?: string; en?: string };

function useSlots(): Slot[] {
  const level = useFactory((s) => s.level);
  const mode = useFactory((s) => s.mode);
  const compact = useCompact();
  return useMemo(() => {
    const spec = specOf(level);
    let tools = (spec?.tools ?? ["belt", "split", "press", "assemble", "chest"]) as ToolId[];
    if (isLevel2(spec)) {
      const extra = mode === "variant" ? spec.variant2.mods.tools : mode === "deep" ? spec.deep.mods?.tools : undefined;
      if (extra) tools = [...new Set([...tools, ...extra])];
    }
    const out: Slot[] = [{ id: "view", tools: ["view"] }];
    for (const g of level === WORLD_ID ? (compact ? WORLD_GROUPS_COMPACT : WORLD_GROUPS) : GROUPS) {
      const t = g.tools.filter((x) => tools.includes(x));
      if (t.length) out.push({ id: g.id, tools: t, vi: g.vi, en: g.en });
    }
    out.push({ id: "remove", tools: ["remove"] });
    return out;
  }, [level, mode, compact]);
}
const flatTools = (slots: Slot[]) => slots.flatMap((s) => s.tools);
/** chip hướng: mũi tên theo màn hình + đúng thứ đi theo hướng đó với loại công trình của công cụ (chơi thử D · bug 4) */
function facingOf(tool: Tool, dir: number, q: number) {
  const c = tool === "view" || tool === "remove" ? null : toolCmd(tool, 0, 0, dir as Dir);
  return c && c.k === "place" ? facingChip(c.kind, dir, q, c.p0 ?? 0) : facingChip(KIND.BELT, dir, q);
}
const l2Of = (level: string) => isLevel2(specOf(level));
/** loại dùng gần nhất của nhóm — CHỈ nếu màn này có loại đó (đổi màn không mang tay lọc của màn trước sang) */
const lastIn = (slot: Slot, lastOf: Record<string, Tool>) => (lastOf[slot.id] && slot.tools.includes(lastOf[slot.id]) ? lastOf[slot.id] : slot.tools[0]);

function Stars({ n, size = 13 }: { n: number; size?: number }) {
  return (
    <span className="w-fc__stars" aria-label={`${n}/3`}>
      {[1, 2, 3].map((i) => (
        <Star key={i} size={size} strokeWidth={2.4} fill={i <= n ? "#ffd27a" : "none"} color={i <= n ? "#ffd27a" : "rgba(255,255,255,.45)"} />
      ))}
    </span>
  );
}
const fmtN = (v: number | null | undefined, lang: Lang, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : (Math.round(v * 10 ** d) / 10 ** d).toString().replace(".", lang === "vi" ? "," : "."));

function useNarrow(): boolean {
  const [n, setN] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 480px)");
    const on = () => setN(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return n;
}
/** nút nên nhận tiêu điểm đầu tiên trong thẻ: [data-padfirst] → nút / tab đầu còn bấm được */
function padFirst(root: HTMLElement): HTMLElement | null {
  const cands = [...root.querySelectorAll<HTMLElement>('[data-padfirst], button:not([disabled]), [role="button"], [role="tab"], a[href]')].filter((e) => e.getClientRects().length > 0 && !(e as HTMLButtonElement).disabled);
  return cands.find((e) => e.hasAttribute("data-padfirst")) ?? cands[0] ?? null;
}
/**
 * Tay cầm: đưa tiêu điểm vào thẻ đang mở trên cùng (kết quả > dự đoán / Sâu > thẻ công trình > hàng nút trên) — từ đó
 * input/gamepad.ts coi thẻ (data-padnav) là bảng: D-pad / cần trái chuyển nút, Ⓐ bấm, Ⓑ = Esc + trả tiêu điểm về cảnh.
 * Trước (Giai đoạn 1 › Còn mở): nút trong thẻ kết quả chỉ bấm được bằng con trỏ / chạm.
 */
export function padFocusCard(): boolean {
  const roots = [...document.querySelectorAll<HTMLElement>(".w-fc [data-padnav]")].filter((e) => e.getClientRects().length > 0);
  for (const sel of [".w-fc__card--res", ".w-fc__card--q", ".w-fc__card--info", ".w-fc__top"]) {
    const r = roots.find((e) => e.matches(sel));
    const b = r && (sel === ".w-fc__top" ? (r.querySelector<HTMLElement>(".w-fc__lvl") ?? padFirst(r)) : padFirst(r));
    if (b) {
      b.focus({ focusVisible: true } as FocusOptions);
      return true;
    }
  }
  return false;
}

/**
 * % ƯỚC TÍNH của lượt chấm / kiểm chứng đang chạy trong Worker (màn 4–12): theo thời gian thật của lượt trước cùng màn / chế độ,
 * chặn 95 % tới khi có kết quả. Lõi chấm một mạch (không báo tiến độ giữa chừng) nên đây là ước lượng — đợt C.
 */
function useJobPct(): number | null {
  const job = useFactory((s) => s.job);
  const [p, setP] = useState<{ at: number; v: number }>({ at: 0, v: 0 });
  useEffect(() => {
    if (!job) return;
    const t = window.setInterval(() => setP({ at: job.at, v: Math.min(0.95, (performance.now() - job.at) / job.ms) }), 100);
    return () => window.clearInterval(t);
  }, [job]);
  if (!job) return null;
  return p.at === job.at ? p.v : 0;
}

export function FactoryUi({ onExit }: { onExit: () => void }) {
  const lang = useLang() as Lang;
  const vi = lang === "vi";
  const T: Tx = (a, b) => (vi ? a : b);
  const compact = useCompact();
  const level = useFactory((s) => s.level);
  const mode = useFactory((s) => s.mode);
  const tool = useFactory((s) => s.tool);
  const phase = useFactory((s) => s.phase);
  const stars = useFactory((s) => s.stars);
  const predict = useFactory((s) => s.predict);
  const predictOpen = useFactory((s) => s.predictOpen);
  const overlay = useFactory((s) => s.overlay);
  const power = useFactory((s) => s.power);
  const paused = useFactory((s) => s.paused);
  const measureP = useFactory((s) => s.measureP);
  const jobP = useJobPct();
  // kết quả tới khi đang dùng tay cầm: tiêu điểm vào thẻ kết quả ngay (Ⓐ bấm nút, D-pad chuyển, Ⓑ đóng)
  useEffect(() => {
    if (phase !== "result" || lastDevice() !== "pad") return;
    const r = requestAnimationFrame(() => padFocusCard());
    return () => cancelAnimationFrame(r);
  }, [phase]);
  const selected = useFactory((s) => s.selected);
  const hint = useFactory((s) => s.hint);
  const tapStart = useFactory((s) => s.tapStart);
  const pairStart = useFactory((s) => s.pairStart);
  const canUndo = useFactory((s) => s.undo.length > 0);
  const canRedo = useFactory((s) => s.redo.length > 0);
  const progress = useFactory((s) => s.progress);
  const bench = useFactory((s) => s.bench);
  const hintText = useFactory((s) => s.hintText);
  const dirNow = useFactory((s) => s.dir);
  const viewQ = useFactory((s) => s.viewQ);
  const variantRs1 = useFactory((s) => s.variant) && !l2Of(level);
  const [picker, setPicker] = useState(false);
  const [sub, setSub] = useState<string | null>(null);
  // bảng mục tiêu thu gọn được (điện thoại: tự thu một dòng khi cầm công cụ xây để không che nguồn / bến — chơi thử D); gợi ý mới → mở
  const [goalOpen, setGoalOpen] = useState(true);
  useEffect(() => {
    if (compact && tool !== "view") setGoalOpen(false);
  }, [compact, tool]);
  useEffect(() => {
    if (hint) setGoalOpen(true);
  }, [hint, hintText]);
  /** bảng phụ: co-op / bản thiết kế + lưu */
  const [panel, setPanel] = useState<null | "coop" | "bp">(null);
  /** menu "Thêm" của hàng nút trên (điện thoại) */
  const [more, setMore] = useState(false);
  // màn rất hẹp (≤ 480 px, điện thoại dọc): nút Khoa học cũng vào menu "Thêm", chip màn bỏ sao → đọc được tên màn
  const narrow = useNarrow();
  const sciHub = useSci((s2) => !!s2.hub);
  // chạm ra ngoài menu "Thêm" thì đóng
  useEffect(() => {
    if (!more) return;
    const h = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(".w-fc__more, [aria-haspopup='menu']")) setMore(false);
    };
    window.addEventListener("pointerdown", h, true);
    return () => window.removeEventListener("pointerdown", h, true);
  }, [more]);
  const bp = useFactory((s) => s.bp);
  const coopStatus = useCoop((s) => s.status);
  const spec = specOf(level);
  const l2 = isLevel2(spec) ? spec : null;
  const slots = useSlots();
  const [lastOf, setLastOf] = useState<Record<string, Tool>>({});

  const help = useFactory((s) => s.help);
  // Esc đóng ĐÚNG MỘT lớp (trước: đóng danh sách màn cũng tắt luôn thẻ dự đoán — chơi thử C · B6)
  useEscLayer(more || picker || sub !== null || selected !== null || !!pairStart || !!bp || panel !== null || help, () => {
    if (more) return setMore(false);
    if (help) return useFactory.setState({ help: false });
    if (pairStart) return useFactory.setState({ pairStart: null });
    if (bp) return bpMode(null);
    if (panel) return setPanel(null);
    if (picker) return setPicker(false);
    if (sub !== null) return setSub(null);
    useFactory.setState({ selected: null });
  });
  // thẻ dự đoán: Esc chỉ THU GỌN thành chip "Dự đoán" trên dòng mục tiêu (mở lại được), không bỏ qua
  useEscLayer(predictOpen && !!spec?.predict && phase === "build" && mode === "main" && !picker, () => useFactory.setState({ predictOpen: false }));

  // DEV: móc cho script kiểm thử trình duyệt
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as Record<string, unknown>).__factory = { useFactory, live, loadLevel, startMeasure, cancelMeasure, choosePredict, runVariant, issue, requestCheck, setMode, runBench, runDeep, answerWhy, useCoop, coopLive, coopStart, bpMode, bpSaveSel };
  }, []);

  const pickTool = (t: Tool, showSub = false) => {
    useFactory.setState({ tool: t, tapStart: null, selected: null, pairStart: null });
    const g = slots.find((s) => s.tools.includes(t));
    if (g) setLastOf((m) => ({ ...m, [g.id]: t }));
    // nhóm nhiều loại (tay / tay lọc / tay xa, hầm / cầu, gió / guồng) và bộ chia có nhiều chế độ: hiện dải NGAY khi chọn
    // (chơi thử C — tay lọc bị giấu; chơi thử A — chế độ ưu tiên của bộ chia không thấy)
    const l2s = specOf(useFactory.getState().level);
    const modes = toolCfgOf(l2s)?.splitModes.length ?? 1;
    if (showSub) setSub(g && (g.tools.length > 1 || (t === "split" && modes > 1)) ? g.id : null);
  };

  // phím: 1–9 nhóm công cụ (bấm lại = đổi biến thể) / X gỡ · R xoay · Space dừng (tay cầm Ⓐ: đặt) · Enter chấm · V quan sát
  // (tắt → dòng hàng → điện) · E / Q đổi công cụ (tay cầm D↑ / D→) · Esc thôi xây · Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || transitBusy()) return;
      const s = useFactory.getState();
      const k = e.key.toLowerCase();
      let used = true;
      const spc = specOf(s.level);
      const flat = flatTools(slots);
      if (e.key === "?" || e.key === "F1") {
        useFactory.setState({ help: !s.help });
      } else if ((k === "r" || k === "f") && s.bp === "paste") {
        // dán bản thiết kế: R xoay 90°
        if (!e.repeat) bpRotate();
      } else if (k === "r") {
        if (!e.repeat) rotateKey();
      } else if (k === "f") {
        // F: lật 180° (tay gắp: đổi chiều lấy → thả)
        if (!e.repeat) rotateKey(2);
      } else if (e.code === "Space") {
        if (!e.repeat) {
          if (lastDevice() === "pad") actAtCursor();
          else setSpeed(!s.paused);
        }
      } else if (e.key === "Enter") {
        if (!e.repeat && spc?.n) (s.phase === "measure" ? cancelMeasure : startMeasure)();
      } else if (k === "v") {
        const cf = toolCfgOf(spc);
        const grid = !!cf && (!!cf.gridPower || cf.tools.includes("pole"));
        if (!s.overlay && !s.power) useFactory.setState({ overlay: true });
        else if (s.overlay && grid) useFactory.setState({ overlay: false, power: true });
        else useFactory.setState({ overlay: false, power: false });
      } else if (k === "t") {
        if (!e.repeat && s.phase !== "measure") restartRun();
      } else if (k === "x" || e.key === "Delete") useFactory.setState({ tool: s.tool === "remove" ? "view" : "remove", tapStart: null, selected: null, pairStart: null });
      else if (/^[1-9]$/.test(e.key)) {
        const slot = slots[Number(e.key) - 1];
        if (slot && slot.id !== "remove") {
          const i = slot.tools.indexOf(s.tool);
          pickTool(i >= 0 ? slot.tools[(i + 1) % slot.tools.length] : lastIn(slot, lastOf), true);
        }
      } else if (k === "e" || k === "q") {
        const i = flat.indexOf(s.tool);
        pickTool(flat[(i + (k === "e" ? 1 : flat.length - 1)) % flat.length], true);
      } else if (k === "c" && cycleConfig()) {
        /* C: đổi cấu hình (bộ chia đang chọn: luân phiên → ưu tiên trái / trước / phải; tay lọc: món lọc) — tay cầm / bàn phím */
      } else if (e.key === "Escape" && (s.tool !== "view" || s.tapStart || s.pairStart)) useFactory.setState({ tool: "view", tapStart: null, pairStart: null });
      else if (k === "g" || k === "z" || k === "b") {
        /* tay cầm D↓ (= G): vào thẻ khi NHẢ nút (keyup bên dưới) — nếu vào lúc nhấn, D↓ còn giữ sẽ bị tính là "đi xuống" trong thẻ */
        /* không mở động tác / ống nhòm / túi trong khu xây */
      } else used = false;
      if (used) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (k !== "e" && k !== "q" && e.key !== "Escape" && e.key !== "?") sfx.click();
      }
    };
    window.addEventListener("keydown", h, true);
    // tay cầm D↓: vào thẻ đang mở (kết quả / dự đoán / công trình) hoặc hàng nút trên — D-pad chuyển nút, Ⓐ bấm, Ⓑ ra
    const hu = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "g" && lastDevice() === "pad" && !transitBusy()) padFocusCard();
    };
    window.addEventListener("keyup", hu, true);
    const off = addModKeyLayer((e, code) => {
      if (code === "KeyZ" && !e.shiftKey) undo();
      else if (code === "KeyY" || (code === "KeyZ" && e.shiftKey)) redo();
      else return false;
      return true;
    });
    return () => {
      window.removeEventListener("keydown", h, true);
      window.removeEventListener("keyup", hu, true);
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lastOf / pickTool đọc qua closure mới mỗi lần slots đổi là đủ
  }, [slots]);

  const myStars = spec ? (stars[spec.id] ?? 0) : 0;
  const answered = spec?.predict?.options.find((o) => o.id === predict);
  const sel = selected !== null ? live.byId.get(selected) : undefined;
  const isPair = tool === "tunnel" || tool === "bridge";
  const goalText = hint
    ? null
    : pairStart
      ? T("Đã chọn miệng vào (ô sáng) — chạm ô ra sáng xanh cùng hàng / cột · chạm lại = huỷ", "Entry chosen (lit tile) — tap a green exit in the same row / column · tap again = cancel")
      : isPair
        ? T("Chạm ô MIỆNG VÀO (nơi băng tới), rồi chạm ô ra", "Tap the ENTRY tile (where the belt arrives), then the exit")
        : tapStart
          ? T("Chạm ô cuối để nối băng (chạm lại ô đầu = 1 ô)", "Tap the end tile to lay the belt (tap the start again = 1 tile)")
          : mode === "deep" && l2
            ? l2.deep.label[lang] + " · " + l2.deep.goal[lang]
            : mode === "variant" && l2
              ? l2.variant2.desc[lang]
              : spec && specText(spec, variantRs1).goal[lang];
  const cfg = toolCfgOf(spec);
  const gridLevel = !!(cfg && (cfg.gridPower || cfg.tools.includes("pole")));
  const obsLabel = power ? T("Điện", "Power") : overlay ? T("Dòng", "Flow") : T("Quan sát", "View");

  return (
    <div className="w-fc">
      {/* data-padnav: tay cầm D↓ đưa tiêu điểm vào hàng nút trên / thẻ đang mở (padFocusCard) */}
      <div className="w-fc__top" data-padnav>
        <div className="w-fc__row">
          <button type="button" className="w-fc__icon w-fc__glass" onClick={onExit} aria-label={T("Về Quảng trường", "Back to the plaza")} title={T("Về Quảng trường", "Back to the plaza")}>
            <ChevronLeft size={20} />
          </button>
          <button type="button" className="w-fc__lvl w-fc__glass" onClick={() => setPicker((p) => !p)} aria-expanded={picker}>
            {spec?.n ? (
              <b>
                {spec.n}/{ORDER.length}
              </b>
            ) : (
              <b>∞</b>
            )}
            <span className="n">{spec ? spec.name[lang] : T("Thử tải", "Stress test")}</span>
            {mode !== "main" && <span className={`w-fc__mode m-${mode}`}>{mode === "deep" ? T("sâu", "deep") : T("biến thể", "variant")}</span>}
            {!!spec?.n && !narrow && <Stars n={myStars} />}
          </button>
          {compact ? (
            <>
              {!narrow && <ScienceButton T={T} />}
              {/* điện thoại (≤ 900 px / ngang thấp): co-op · bản thiết kế · phím tắt gom vào một menu — chip màn đọc được tên
                  (đợt C: sau khi thêm nút Khoa học, chip ở 390 px chỉ còn "1/12") */}
              <button
                type="button"
                className={`w-fc__icon w-fc__glass ${coopStatus !== "off" || bp || help || panel || (narrow && sciHub) ? "is-coop" : ""}`}
                onClick={() => setMore((m) => !m)}
                aria-expanded={more}
                aria-haspopup="menu"
                aria-label={T("Thêm: xây cùng nhau, bản thiết kế, phím tắt", "More: build together, blueprints, shortcuts")}
                title={T("Thêm", "More")}
              >
                <MoreHorizontal size={18} />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={`w-fc__icon w-fc__glass ${coopStatus !== "off" ? "is-coop" : ""}`}
                onClick={() => setPanel((p) => (p === "coop" ? null : "coop"))}
                aria-expanded={panel === "coop"}
                aria-label={T("Xây cùng nhau", "Build together")}
                title={T("Xây cùng nhau (co-op)", "Build together (co-op)")}
              >
                <Users size={18} />
              </button>
              <button
                type="button"
                className={`w-fc__icon w-fc__glass ${bp ? "is-coop" : ""}`}
                onClick={() => setPanel((p) => (p === "bp" ? null : "bp"))}
                aria-expanded={panel === "bp"}
                aria-label={T("Bản thiết kế và lưu", "Blueprints and saves")}
                title={T("Bản thiết kế · lưu / xuất tệp", "Blueprints · save / export")}
              >
                <Layers size={18} />
              </button>
              <button
                type="button"
                className={`w-fc__icon w-fc__glass ${help ? "is-coop" : ""}`}
                onClick={() => useFactory.setState({ help: !help })}
                aria-expanded={help}
                aria-label={T("Phím tắt nhà máy", "Factory shortcuts")}
                title={T("Phím tắt & thao tác nhà máy (?)", "Factory keys & actions (?)")}
              >
                <Keyboard size={18} />
              </button>
              <ScienceButton T={T} />
            </>
          )}
        </div>
        {compact && more && (
          <div className="w-fc__more w-fc__glass" role="menu" aria-label={T("Thêm", "More")}>
            <button
              type="button"
              role="menuitem"
              className={coopStatus !== "off" ? "is-on" : ""}
              onClick={() => {
                setPanel((p) => (p === "coop" ? null : "coop"));
                setMore(false);
              }}
            >
              <Users size={16} /> {T("Xây cùng nhau", "Build together")}
            </button>
            <button
              type="button"
              role="menuitem"
              className={bp ? "is-on" : ""}
              onClick={() => {
                setPanel((p) => (p === "bp" ? null : "bp"));
                setMore(false);
              }}
            >
              <Layers size={16} /> {T("Bản thiết kế · lưu", "Blueprints · saves")}
            </button>
            <button
              type="button"
              role="menuitem"
              className={help ? "is-on" : ""}
              onClick={() => {
                useFactory.setState({ help: !help });
                setMore(false);
              }}
            >
              <Keyboard size={16} /> {T("Phím tắt & thao tác", "Keys & actions")}
            </button>
            {narrow && (
              <button
                type="button"
                role="menuitem"
                className={sciHub ? "is-on" : ""}
                onClick={() => {
                  useSci.setState({ hub: sciHub ? null : "quests", glass: null });
                  setMore(false);
                }}
              >
                <FlaskConical size={16} /> {T("Khoa học", "Science")}
              </button>
            )}
          </div>
        )}
        {help && <FactoryHelp T={T} gridLevel={gridLevel} />}
        {level === WORLD_ID && <SandboxBar T={T} lang={lang} />}
        {panel === "coop" && <CoopPanel T={T} onClose={() => setPanel(null)} />}
        {panel === "bp" && <BpPanel T={T} onClose={() => setPanel(null)} />}
        {bp && panel !== "bp" && <BpHint T={T} />}
        {picker ? (
          <LevelPicker T={T} lang={lang} onPick={() => setPicker(false)} />
        ) : (
          spec && (
            <div className={`w-fc__goal w-fc__glass ${goalOpen ? "" : "is-min"}`}>
              <button type="button" className="w-fc__goaltog" onClick={() => setGoalOpen((o) => !o)} aria-expanded={goalOpen} aria-label={goalOpen ? T("Thu gọn mục tiêu", "Collapse the goal") : T("Mở mục tiêu", "Expand the goal")}>
                {goalOpen ? "▴" : "▾"}
              </button>
              <span className="w-fc__goaltxt" onClick={() => !goalOpen && setGoalOpen(true)}>
                {hint ? (
                  <>
                    <i>💡 </i>
                    {(hintText ?? specText(spec, variantRs1).hint)[lang]}
                  </>
                ) : (
                  goalText
                )}
              </span>
              {answered && !predictOpen && mode === "main" && (
                <button
                  type="button"
                  className="w-fc__predchip"
                  disabled={!!bench || phase !== "build"}
                  onClick={() => useFactory.setState({ predictOpen: true })}
                  title={bench ? T("Đã chạy bàn thử — dự đoán đã khoá", "Bench already run — prediction locked") : T("Đổi dự đoán", "Change prediction")}
                >
                  {T("Bạn đoán", "You guessed")}: <b>{answered.label}</b>
                </button>
              )}
              {variantRs1 && (
                <span className="w-fc__predchip is-open">
                  {T("Đang ở biến thể ★3", "In the ★3 variant")}: {spec.variant?.label[lang]}{" "}
                  <button type="button" className="w-fc__pbtn" onClick={exitVariant}>
                    {T("Về hợp đồng chính", "Back to the main contract")}
                  </button>
                </span>
              )}
              {spec.predict && !answered && !predictOpen && mode === "main" && phase === "build" && (
                <button type="button" className="w-fc__predchip is-open" onClick={() => useFactory.setState({ predictOpen: true })}>
                  <Lightbulb size={13} /> {T("Dự đoán trước khi chấm", "Predict before grading")}
                </button>
              )}
              {l2 && answered && !predictOpen && phase === "build" && mode === "main" && <BenchChip spec={l2} T={T} lang={lang} />}
              {phase === "build" && tool !== "view" && tool !== "remove" && tool !== "pole" && tool !== "wind" && tool !== "wheel" && !isPair && (
                <span className="w-fc__predchip w-fc__facing" title={T("Hướng đặt đang nhớ (mũi tên theo màn hình) — R để xoay", "Remembered placement direction (arrows as on screen) — R to rotate")}>
                  {T("Hướng", "Facing")}: <b>{facingOf(tool, dirNow, viewQ)[lang]}</b> · R
                </span>
              )}
            </div>
          )
        )}
      </div>

      {power && gridLevel && <PowerPanel T={T} />}
      <SandboxPanels T={T} lang={lang} />

      {spec?.predict && predictOpen && phase === "build" && !picker && mode === "main" && (
        <QuestionCard
          title={T("Dự đoán trước khi chấm", "Predict before you measure")}
          q={spec.predict}
          lang={lang}
          onPick={(id) => choosePredict(id)}
          onLater={() => useFactory.setState({ predictOpen: false })}
          T={T}
        />
      )}
      {l2 && mode === "deep" && phase === "build" && l2.deep.kind !== "play" && <DeepCard spec={l2} T={T} lang={lang} />}

      {phase === "result" && (l2 ? <ResultCard2 spec={l2} T={T} lang={lang} /> : <ResultCard T={T} lang={lang} />)}
      {sel && phase === "build" && <InfoCard id={sel.id} T={T} lang={lang} />}
      {!sel && phase === "build" && tool === "view" && <HoverDiag T={T} />}
      <SciencePanels lang={lang} />

      <div className="w-fc__dock">
        <div className="w-fc__acts w-fc__glass">
          <button type="button" className="w-fc__btn" onClick={undo} disabled={!canUndo} aria-label={T("Hoàn tác", "Undo")} title={`${T("Hoàn tác", "Undo")} (Ctrl+Z)`}>
            <Undo2 size={18} />
          </button>
          {!compact && (
            <button type="button" className="w-fc__btn" onClick={redo} disabled={!canRedo} aria-label={T("Làm lại", "Redo")} title={`${T("Làm lại", "Redo")} (Ctrl+Y)`}>
              <Redo2 size={18} />
            </button>
          )}
          <span className="w-fc__sep" aria-hidden />
          <button type="button" className="w-fc__btn w-fc__btn--lbl" onClick={() => rotateKey()} aria-label={T("Xoay hướng đặt", "Rotate placement")} title={T("Xoay hướng đặt / công trình dưới con trỏ (R) — không phải làm mới", "Rotate placement / the structure under the cursor (R) — not a reset")}>
            <RotateCw size={18} />
            <span>{T("Xoay", "Rotate")}</span>
          </button>
          <button type="button" className="w-fc__btn" onClick={overviewCam} aria-label={T("Toàn cảnh", "Overview")} title={T("Toàn cảnh: nhìn cả bản đồ (giữ công cụ đang cầm)", "Overview: see the whole map (keeps your tool)")}>
            <Maximize2 size={18} />
          </button>
          <button
            type="button"
            className={`w-fc__btn ${overlay || power ? "is-on" : ""}`}
            onClick={() => {
              if (!overlay && !power) useFactory.setState({ overlay: true });
              else if (overlay && gridLevel) useFactory.setState({ overlay: false, power: true });
              else useFactory.setState({ overlay: false, power: false });
            }}
            aria-pressed={overlay || power}
            aria-label={`${T("Quan sát", "View layer")}: ${obsLabel}`}
            title={`${T("Quan sát: tắt → dòng hàng", "View: off → flow")}${gridLevel ? T(" → điện", " → power") : ""} (V)`}
          >
            {power ? <Zap size={18} /> : <Eye size={18} />}
            {!compact && (overlay || power) && <span className="w-fc__obs">{obsLabel}</span>}
          </button>
          <button type="button" className="w-fc__btn" onClick={restartRun} disabled={phase === "measure"} aria-label={T("Chạy lại từ đầu", "Restart the run")} title={T("Chạy lại từ đầu: giữ bố cục, dọn mọi hàng đang kẹt (T)", "Restart: keep the layout, clear all jammed items (T)")}>
            <TimerReset size={18} />
          </button>
          <button type="button" className="w-fc__btn" onClick={() => setSpeed(!paused)} disabled={phase === "measure"} aria-label={paused ? T("Chạy", "Run") : T("Tạm dừng", "Pause")} title={`${paused ? T("Chạy", "Run") : T("Tạm dừng", "Pause")} (Space)`}>
            {paused ? <Play size={18} fill="currentColor" /> : <Pause size={18} />}
          </button>
          {!!spec?.n && (
            <button
              type="button"
              className={`w-fc__btn w-fc__btn--go ${phase === "measure" ? "is-run" : ""}`}
              style={phase === "measure" ? ({ "--p": `${Math.round((jobP ?? measureP) * 100)}%` } as CSSProperties) : undefined}
              onClick={() => (phase === "measure" ? cancelMeasure() : startMeasure())}
              aria-label={phase === "measure" ? T("Huỷ chấm", "Cancel grading") : undefined}
              title={phase === "measure" ? (jobP !== null ? T("Tiến độ ước tính theo lượt trước — bấm để huỷ", "Estimated from your last run — click to cancel") : T("Bấm để huỷ", "Click to cancel")) : undefined}
            >
              {phase === "measure" ? <X size={16} /> : <Gauge size={18} />}
              {/* nhãn ngắn trên điện thoại (chơi thử D: "Đang đo" / "Chấm" bị cắt ở 390 px) */}
              <span className="w-fc__golbl">
                {phase === "measure"
                  ? l2
                    ? compact
                      ? jobP !== null
                        ? `${Math.round(jobP * 100)}%`
                        : mode === "deep"
                          ? T("Kiểm…", "Verify")
                          : T("Chấm…", "Grading")
                      : `${mode === "deep" ? T("Đang kiểm chứng", "Verifying") : T("Đang chấm", "Grading")}${jobP !== null ? ` ${Math.round(jobP * 100)}%` : "…"}`
                    : `${compact ? T("Đo", "") : T("Đang đo", "Measuring")} ${Math.round(measureP * 100)}%`.trim()
                  : l2
                    ? mode === "deep"
                      ? compact
                        ? T("Kiểm", "Verify")
                        : T("Kiểm chứng", "Verify")
                      : T("Chấm", "Grade")
                    : T("Đo", "Measure")}
              </span>
              {phase !== "measure" && !compact && <kbd>Enter</kbd>}
            </button>
          )}
        </div>
        {/* dải loại NEO vào thanh công cụ (không nhảy hàng theo độ rộng dải thao tác — chơi thử A) */}
        <div className="w-fc__toolwrap">
        {sub && phase === "build" && !sel && (
          <SubBar
            slot={slots.find((s) => s.id === sub)}
            T={T}
            lang={lang}
            onPick={(t) => {
              pickTool(t);
              // chọn xong thì gọn dải (trừ tay lọc: còn chọn món; bộ chia: còn chọn chế độ)
              if (t !== "filterInserter" && t !== "split") setSub(null);
            }}
            onDone={() => setSub(null)}
            spec={cfg}
          />
        )}
        <div className="w-fc__tools w-fc__glass" role="toolbar" aria-label={T("Công cụ", "Tools")}>
          {slots.map((slot, i) => {
            const active = slot.tools.includes(tool);
            const cur = active ? tool : lastIn(slot, lastOf);
            const m = TOOL_META[cur];
            const Icon = m.icon;
            const multi = slot.tools.length > 1;
            const label = multi && !active && slot.vi ? (vi ? slot.vi : slot.en) : vi ? m.vi : m.en;
            return (
              <button
                key={slot.id}
                type="button"
                className={`w-fc__tool ${active ? "is-on" : ""} ${slot.id === "remove" ? "is-rm" : ""} ${multi ? "has-sub" : ""}`}
                onClick={() => {
                  if (active && multi) setSub((v) => (v === slot.id ? null : slot.id));
                  else if (active && cur !== "view") {
                    useFactory.setState({ tool: "view", tapStart: null, selected: null, pairStart: null });
                    setSub(null);
                    // báo rõ (chơi thử B: công cụ "tự" đổi sang Xem, lần kéo sau thành kéo máy quay)
                    qolToast(T("Đã thôi công cụ — đang ở Xem (kéo = di chuyển bản đồ)", "Tool dropped — now in View (drag = move the map)"), { key: "factory-view", ms: 1800 });
                  } else {
                    // chạm lần đầu = chọn loại mặc định / gần nhất; chạm lại nút đang chọn = mở dải loại (tay lọc: mở ngay để chọn món)
                    pickTool(cur, true);
                  }
                  sfx.click();
                }}
                aria-pressed={active}
                title={`${vi ? m.vi : m.en} (${slot.id === "remove" ? "X" : i + 1})${multi ? T(" · chạm lại để chọn loại", " · tap again for variants") : ""}`}
              >
                <Icon size={19} />
                <span>{label}</span>
                {cur === "filterInserter" && <i className="w-fc__dot" style={{ background: ITEMS[useFactory.getState().filterItem]?.color }} />}
              </button>
            );
          })}
        </div>
        </div>
      </div>
    </div>
  );
}

/** bảng phím tắt & thao tác RIÊNG của nhà máy (phím ? / F1 trong khu xây — trước chỉ hiện phím thế giới 3D) */
function FactoryHelp({ T, gridLevel }: { T: Tx; gridLevel: boolean }) {
  const rows: [string, string][] = [
    ["1–9", T("chọn nhóm công cụ (bấm lại = đổi loại: tay / tay lọc / tay xa, hầm / cầu, gió / guồng)", "pick a tool group (press again = next variant: inserter / filter / long, tunnel / bridge, wind / wheel)")],
    ["E / Q", T("công cụ kế / trước (hiện dải loại)", "next / previous tool (shows the variant strip)")],
    ["R", T("xoay 90° hướng đặt — công cụ Xem: xoay công trình dưới con trỏ / đang chọn", "rotate the placement 90° — Inspect tool: rotate the structure under the cursor / selected")],
    ["F", T("lật 180° (tay gắp: đổi chiều lấy ⇄ thả)", "flip 180° (inserters: swap pick ⇄ drop)")],
    ["C", T("đổi cấu hình: bộ chia (luân phiên / ưu tiên trái · trước · phải), món của tay lọc", "cycle config: splitter (round-robin / priority left · front · right), filter item")],
    [T("Kéo chuột", "Drag"), T("rải băng theo nét; ô cuối theo hướng nét kéo", "lay belts along the stroke; the last tile follows the stroke")],
    [T("Chuột phải", "Right-click"), T("gỡ ngay công trình dưới con trỏ (Ctrl+Z để lấy lại)", "remove the structure under the cursor at once (Ctrl+Z to undo)")],
    ["X · Del", T("công cụ Gỡ", "Remove tool")],
    ["Ctrl+Z · Ctrl+Y", T("hoàn tác · làm lại", "undo · redo")],
    ["Esc", T("thôi công cụ / đóng một lớp (thẻ dự đoán chỉ thu gọn thành chip)", "drop the tool / close one layer (the prediction card only collapses to a chip)")],
    [T("Xem + trỏ", "Inspect + hover"), T("lý do một ô đứng yên: chờ hàng, đầu ra tắc, mất điện, chưa nối…; đầu băng tô đỏ = không đổ vào đâu", "why a tile is idle: no input, output blocked, no power, not connected…; a red belt end leads nowhere")],
    ["V", gridLevel ? T("lớp quan sát: tắt → dòng hàng → điện", "view layer: off → flow → power") : T("lớp quan sát dòng hàng", "flow view layer")],
    ["Space", T("tạm dừng / chạy", "pause / run")],
    ["T", T("chạy lại từ đầu: giữ bố cục, dọn hàng kẹt", "restart: keep the layout, clear jammed items")],
    ["Enter", T("chấm (chạy lạnh bố cục của bạn)", "grade (cold-runs your layout)")],
    ["?", T("mở / đóng bảng này", "toggle this panel")],
  ];
  return (
    <div className="w-fc__panel w-fc__panel--help w-fc__glass" role="dialog" aria-label={T("Phím tắt nhà máy", "Factory shortcuts")}>
      <h4>
        <Keyboard size={15} /> {T("Phím tắt nhà máy", "Factory shortcuts")}
        <button type="button" onClick={() => useFactory.setState({ help: false })} aria-label={T("Đóng", "Close")}>
          <X size={15} />
        </button>
      </h4>
      <dl className="w-fc__keys">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>
              <kbd>{k}</kbd>
            </dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="w-fc__muted">{T("Cổng trên công trình: ▲ trắng = mặt xuất · chấm xanh = mặt nhận. Miệng hầm / cầu nhận từ sau và hai bên.", "Ports on structures: white ▲ = output face · green dot = input face. Tunnel / bridge entries take items from behind and both sides.")}</p>
    </div>
  );
}

/** nhãn kết quả: "Chính thức" (máy chủ chạy lạnh cùng hàm chấm) / "Tạm tính" (máy của bạn); lệch thì ghi rõ */
// Một nguồn đạt / chưa đạt duy nhất: tiêu đề thẻ (kết quả chạy lạnh của lượt này). Nhãn chỉ nói máy chủ XÁC NHẬN cùng số đo hay
// không — không bao giờ tự ghi "chưa đạt" (chơi thử D · bug 1: máy chủ chạy lõi cũ chấm cầu nạp cạnh = 0 → "Đạt!" cạnh "CHƯA ĐẠT").
function OfficialChip({ T, localKey }: { T: Tx; localKey: string | null }) {
  const o = useFactory((s) => s.official);
  const coop = useCoop((s) => s.status !== "off");
  const st = officialStatus(o, localKey);
  if (st === "none") return <span className="w-fc__off is-prov" title={T("Kết quả chạy trên máy bạn — chưa có máy chủ xác nhận", "Computed on your device — not confirmed by the server")}>{T("Tạm tính", "Provisional")}</span>;
  if (st === "pending") return <span className="w-fc__off is-wait">{T("Máy chủ đang chấm…", "Server grading…")}</span>;
  if (st === "err") return <span className="w-fc__off is-prov">{T("Tạm tính (máy chủ lỗi)", "Provisional (server error)")}</span>;
  if (st === "differs")
    return (
      <span className="w-fc__off is-warn" title={T("Máy chủ chạy lạnh cùng bố cục nhưng ra số đo khác máy bạn — thường do máy chủ đang chạy bản cũ. Kết quả ở đây là của máy bạn.", "The server cold-ran the same layout but measured differently — usually an outdated server. The result shown is your device's.")}>
        {T("Tạm tính · máy chủ đo khác", "Provisional · server differs")}
      </span>
    );
  return (
    <span className="w-fc__off is-ok" title={T("Máy chủ chạy lạnh bố cục bằng cùng hàm chấm — cùng số đo", "The server cold-ran the layout with the same grader — same numbers")}>
      {coop ? T("Chính thức · cả phòng", "Official · room") : T("Chính thức ✓", "Official ✓")}
    </span>
  );
}

/** bảng co-op: lập phòng / vào bằng mã / phòng tổ đội; trong phòng: mã, thành viên (màu ghế), trạng thái đồng bộ, băng thông */
function CoopPanel({ T, onClose }: { T: Tx; onClose: () => void }) {
  const st = useCoop();
  const [code, setCode] = useState("");
  const [caps, setCaps] = useState(coopCaps());
  useEffect(() => onNet(() => setCaps(coopCaps())), []);
  const party = useParty((s) => s.view);
  const level = useFactory((s) => s.level);
  const ok = level !== "stress" && !!specOf(level);
  return (
    <div className="w-fc__panel w-fc__glass" role="dialog" aria-label={T("Xây cùng nhau", "Build together")}>
      <h4>
        <Users size={15} /> {T("Xây cùng nhau", "Build together")}
        <button type="button" onClick={onClose} aria-label={T("Đóng", "Close")}>
          <X size={15} />
        </button>
      </h4>
      {st.status === "off" ? (
        !caps ? (
          <p className="w-fc__muted">{T("Máy chủ chưa hỗ trợ (hoặc đang ngoại tuyến) — bạn vẫn chơi một mình bình thường.", "The server doesn't support it (or you're offline) — solo play works as usual.")}</p>
        ) : (
          <>
            <p className="w-fc__muted">{T("2–6 người cùng một bản đồ. Máy chủ chạy mô phỏng và xác nhận mọi thao tác.", "2–6 players on one map. The server runs the simulation and confirms every action.")}</p>
            <div className="w-fc__prow">
              <button type="button" className="w-fc__pbtn" disabled={!ok} onClick={() => coopStart("new")}>
                {T("Lập phòng", "New room")}
              </button>
              {party?.pid && (
                <button type="button" className="w-fc__pbtn" disabled={!ok} onClick={() => coopStart("party")}>
                  {T("Phòng của tổ đội", "Party room")}
                </button>
              )}
            </div>
            <form
              className="w-fc__prow"
              onSubmit={(e) => {
                e.preventDefault();
                if (/^[A-HJ-NP-Z2-9]{4}$/.test(code)) coopStart(code);
              }}
            >
              <input
                className="w-fc__code"
                value={code}
                maxLength={4}
                inputMode="text"
                autoCapitalize="characters"
                spellCheck={false}
                aria-label={T("Mã phòng 4 ký tự", "4-character room code")}
                placeholder={T("MÃ", "CODE")}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 4))}
              />
              <button type="submit" className="w-fc__pbtn" disabled={!ok || code.length !== 4}>
                {T("Vào", "Join")}
              </button>
            </form>
            {st.err && <p className="w-fc__muted">⚠ {st.err}</p>}
          </>
        )
      ) : (
        <>
          <div className="w-fc__prow">
            <span className="w-fc__muted">{T("Mã phòng", "Room code")}</span>
            <b className="w-fc__bigcode">{st.code.startsWith("p-") ? T("tổ đội", "party") : st.code || "…"}</b>
          </div>
          <ul className="w-fc__mem">
            {st.members.map((m) => (
              <li key={m.slot} className={m.on ? "" : "is-off"}>
                <i style={{ background: COOP_COLORS[m.slot % COOP_COLORS.length] }} />
                {m.name || `#${m.slot + 1}`}
                {m.slot === st.slot ? T(" (bạn)", " (you)") : ""}
                {!m.on && T(" · rớt mạng", " · offline")}
              </li>
            ))}
          </ul>
          <p className="w-fc__muted">
            {st.status === "on" ? T("Đồng bộ", "In sync") : st.status === "joining" ? T("Đang vào…", "Joining…") : T("Mất kết nối — đang nối lại (giữ trạng thái cuối)", "Disconnected — reconnecting (showing last state)")}
            {st.status === "on" && ` · ${Math.round(st.rtt)} ms · ↓${(st.rxBps / 1000).toFixed(1)} ↑${(st.txBps / 1000).toFixed(1)} KB/s`}
            {st.desync > 0 && T(` · tự sửa lệch ${st.desync}`, ` · resynced ${st.desync}`)}
          </p>
          <div className="w-fc__prow">
            <button type="button" className="w-fc__pbtn is-rm" onClick={coopStop}>
              {T("Rời phòng", "Leave room")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** bảng bản thiết kế + lưu: chọn vùng → lưu, thư viện (dán / xoay / chép / xoá / nhập chuỗi), xuất / nhập tệp bố cục */
function BpPanel({ T, onClose }: { T: Tx; onClose: () => void }) {
  const bp = useFactory((s) => s.bp);
  const sel = useFactory((s) => s.bpSel);
  const lib = useFactory((s) => s.bpLib);
  const cur = useFactory((s) => s.bpCur);
  const savedAt = useFactory((s) => s.savedAt);
  const coop = useCoop((s) => s.status !== "off");
  const [paste, setPaste] = useState("");
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(t);
  }, [sure]);
  return (
    <div className="w-fc__panel w-fc__glass" role="dialog" aria-label={T("Bản thiết kế", "Blueprints")}>
      <h4>
        <Layers size={15} /> {T("Bản thiết kế", "Blueprints")}
        <button type="button" onClick={onClose} aria-label={T("Đóng", "Close")}>
          <X size={15} />
        </button>
      </h4>
      <div className="w-fc__prow">
        <button type="button" className={`w-fc__pbtn ${bp === "sel" ? "is-on" : ""}`} onClick={() => bpMode(bp === "sel" ? null : "sel")}>
          {T("Chọn vùng", "Select area")}
        </button>
        {bp === "sel" && sel && (
          <button type="button" className="w-fc__pbtn" onClick={() => bpSaveSel()}>
            {T("Lưu vùng", "Save area")} {sel.x1 - sel.x0 + 1}×{sel.y1 - sel.y0 + 1}
          </button>
        )}
        {bp === "paste" && cur && (
          <button type="button" className="w-fc__pbtn" onClick={bpRotate} title="R">
            <RotateCw size={14} /> {cur.rot * 90}°
          </button>
        )}
      </div>
      {lib.length > 0 && (
        <ul className="w-fc__bplib">
          {lib.map((e, i) => (
            <li key={e.id} className={cur?.s === e.s && bp === "paste" ? "is-on" : ""}>
              <button type="button" className="n" onClick={() => bpPick(i)}>
                {e.name}
              </button>
              <button type="button" onClick={() => void navigator.clipboard?.writeText(e.s)} title={T("Chép chuỗi MN1", "Copy MN1 string")}>
                ⧉
              </button>
              <button type="button" onClick={() => bpDelete(i)} aria-label={T("Xoá", "Delete")}>
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="w-fc__prow"
        onSubmit={(e) => {
          e.preventDefault();
          if (bpImport(paste)) setPaste("");
        }}
      >
        <input className="w-fc__code w-fc__code--wide" value={paste} onChange={(e) => setPaste(e.target.value.slice(0, 600000))} placeholder="MN1.…" spellCheck={false} aria-label={T("Dán chuỗi bản thiết kế", "Paste a blueprint string")} />
        <button type="submit" className="w-fc__pbtn" disabled={!paste.startsWith("MN1.")}>
          {T("Nhập", "Add")}
        </button>
      </form>
      <h4 className="w-fc__h4s">{T("Bố cục", "Layout")}</h4>
      <div className="w-fc__prow">
        <button type="button" className="w-fc__pbtn" onClick={exportLayoutFile}>
          {T("Xuất tệp", "Export file")}
        </button>
        <label className={`w-fc__pbtn ${coop ? "is-dis" : ""}`}>
          {T("Nhập tệp", "Import file")}
          <input
            type="file"
            accept=".mnsave,.txt,.json"
            hidden
            disabled={coop}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f && f.size < 4_000_000) void f.text().then((t) => importLayoutFile(t));
            }}
          />
        </label>
        {!coop && (
          <button
            type="button"
            className={`w-fc__pbtn is-rm ${sure ? "is-on" : ""}`}
            onClick={() => {
              if (!sure) return setSure(true);
              setSure(false);
              clearLayout();
            }}
            title={T("Gỡ mọi công trình của bạn (công trình khoá giữ nguyên) — bấm lần nữa để xác nhận", "Remove all your structures (locked ones stay) — press again to confirm")}
          >
            {sure ? T("Chắc chắn? Bấm lần nữa để xoá", "Sure? Press again to clear") : T("Bố cục trống", "Clear layout")}
          </button>
        )}
      </div>
      <p className="w-fc__muted">{coop ? T("Phòng chung được máy chủ lưu (nhật ký + ảnh chụp).", "The shared room is saved by the server (log + snapshots).") : savedAt ? T("Đã tự lưu trên máy này.", "Auto-saved on this device.") : T("Tự lưu trên máy này khi bạn xây.", "Auto-saves on this device as you build.")}</p>
    </div>
  );
}
function BpHint({ T }: { T: Tx }) {
  const bp = useFactory((s) => s.bp);
  const sel = useFactory((s) => s.bpSel);
  return (
    <div className="w-fc__goal w-fc__glass">
      {bp === "sel"
        ? sel
          ? T(`Vùng ${sel.x1 - sel.x0 + 1}×${sel.y1 - sel.y0 + 1} — mở ▤ để lưu · Esc thoát`, `Area ${sel.x1 - sel.x0 + 1}×${sel.y1 - sel.y0 + 1} — open ▤ to save · Esc to exit`)
          : T("Kéo để chọn vùng cần lưu · Esc thoát", "Drag to select an area to save · Esc to exit")
        : T("Chạm để dán (xanh = được, đỏ = bị chặn) · R xoay · Esc thoát", "Tap to paste (green = ok, red = blocked) · R rotate · Esc to exit")}
      {bp === "sel" && sel && (
        <button type="button" className="w-fc__pbtn" style={{ marginLeft: 8 }} onClick={() => bpSaveSel()}>
          {T("Lưu", "Save")}
        </button>
      )}
    </div>
  );
}

/** số liệu bộ luật 3 của thực thể id (từ `stats.rs3`): [a, b, c] — xem rs3Stats */
function rs3Of(id: number): [number, number, number] | null {
  const r = live.stats?.rs3?.ent;
  if (!r) return null;
  for (let i = 0; i < r.length; i += RS3_STAT_STRIDE) if (r[i] === id) return [r[i + 1], r[i + 2], r[i + 3]];
  return null;
}

/** C: đổi cấu hình không cần chuột (tay cầm): bộ chia đang chọn / tay lọc đang chọn / món lọc của công cụ tay lọc. Trả true nếu đã đổi */
function cycleConfig(): boolean {
  const s = useFactory.getState();
  const spec = specOf(s.level);
  const l2 = toolCfgOf(spec);
  const items = l2?.filterItems ?? [ITEM.SAND, ITEM.CRATE];
  const sel = s.selected !== null ? live.byId.get(s.selected) : undefined;
  // B3: cổng → phép kế; cảm biến → đại lượng kế; van → ngưỡng +10 %
  if (sel && !sel.locked && sel.kind === KIND.GATE) {
    const op = (sel.p0 + 1) % 6;
    configAt(sel.x, sel.y, op, op === GATE.COUNT ? Math.max(1, sel.p1 || 4) : 0);
    return true;
  }
  if (sel && !sel.locked && sel.kind === KIND.SENSOR) {
    configAt(sel.x, sel.y, (sel.p0 + 1) % 5, undefined);
    return true;
  }
  if (sel && !sel.locked && sel.kind === KIND.VALVE) {
    configAt(sel.x, sel.y, undefined, (sel.p1 + 10) % 110);
    return true;
  }
  if (sel && !sel.locked && sel.kind === KIND.SPLIT && (l2?.splitModes.length ?? 0) > 1) {
    // luân phiên → ưu tiên trái → trước → phải → luân phiên
    const st = sel.p0 === SPLIT_MODE.PRIORITY ? sel.p1 + 1 : 0;
    const nx = (st + 1) % 4;
    configAt(sel.x, sel.y, nx === 0 ? SPLIT_MODE.RR : SPLIT_MODE.PRIORITY, nx === 0 ? 0 : nx - 1);
    return true;
  }
  if (sel && !sel.locked && sel.kind === KIND.INSERTER && sel.p0 === INS.FILTER) {
    configAt(sel.x, sel.y, undefined, items[(items.indexOf(sel.p1) + 1) % items.length]);
    return true;
  }
  if (s.tool === "filterInserter") {
    setFilterItem(items[(items.indexOf(s.filterItem) + 1) % items.length]);
    return true;
  }
  return false;
}

// ───────────── chọn màn theo đảo ─────────────

function LevelPicker({ T, lang, onPick }: { T: Tx; lang: Lang; onPick: () => void }) {
  const stars = useFactory((s) => s.stars);
  const level = useFactory((s) => s.level);
  const plan = usePlan((s) => s.plan);
  const [teacher, setTeacher] = useState(false);
  return (
    <div className="w-fc__pick w-fc__glass" role="listbox" aria-label={T("Chọn thử thách", "Choose a challenge")}>
      {teacher && <TeacherPanel lang={lang} onClose={() => setTeacher(false)} />}
      <button type="button" className="w-fc__teacher-btn" onClick={() => setTeacher((v) => !v)} title={T("Bảng giáo viên: tiến độ lớp, giao / khoá màn", "Teacher board: class progress, assign / lock levels")}>
        <GraduationCap size={16} aria-hidden />
        <small>{plan ? plan.title || T("Kế hoạch", "Plan") : T("Lớp", "Class")}</small>
      </button>
      {ISLANDS.map((isl) => (
        <div key={isl.id} className="w-fc__isl">
          <small>{isl.name[lang]}</small>
          <div>
            {isl.levels.map((id) => {
              const l = specOf(id);
              const i = ORDER.indexOf(id);
              const gate = levelGate(id, ORDER, stars, plan);
              const open = gate.open;
              const prev = i > 0 ? specOf(ORDER[i - 1]) : null;
              const why = gate.reason === "teacher" ? T("Giáo viên đang khoá màn này", "Your teacher has locked this level") : T(`Hoàn thành màn ${prev?.n} · ${prev?.name.vi} để mở`, `Finish level ${prev?.n} · ${prev?.name.en} to unlock`);
              return (
                <button
                  key={id}
                  type="button"
                  className={`${id === level ? "is-on" : ""} ${open ? "" : "is-lock"}`}
                  aria-disabled={!open}
                  onClick={() => {
                    if (!open) {
                      qolToast(`${T("Màn khoá", "Locked")}: ${l?.n}. ${l?.name[lang]} — ${why}`, { key: "factory-lock", ms: 2600 });
                      sfx.miss();
                      return;
                    }
                    loadLevel(id);
                    onPick();
                    sfx.click();
                  }}
                  title={open ? l?.name[lang] : `${l?.name[lang]} — ${why}`}
                  aria-label={`${l?.n}. ${l?.name[lang]}${open ? "" : ` — ${why}`}`}
                >
                  <span>
                    {l?.n}
                    {gate.assigned && <i className="w-fc__assigned" aria-label={T("được giao", "assigned")} />}
                  </span>
                  <small>{open ? "★".repeat(stars[id] ?? 0) || "·" : <Lock size={11} aria-hidden />}</small>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <div className="w-fc__isl">
        <small>{T("Tự do", "Free")}</small>
        <div>
          <button
            type="button"
            className={level === "sandbox" ? "is-on" : ""}
            onClick={() => {
              loadLevel("sandbox");
              onPick();
            }}
          >
            <span>∞</span>
            <small>{T("tự do", "free")}</small>
          </button>
          <WorldEntry T={T} onPick={onPick} />
        </div>
      </div>
    </div>
  );
}

// ───────────── dải biến thể công cụ (tay gắp / vượt / nguồn) + món lọc ─────────────

function SubBar({ slot, T, lang, onPick, onDone, spec }: { slot?: Slot; T: Tx; lang: Lang; onPick: (t: Tool) => void; onDone: () => void; spec: ToolCfg | null }) {
  const tool = useFactory((s) => s.tool);
  const filterItem = useFactory((s) => s.filterItem);
  const splitCfg = useFactory((s) => s.splitCfg);
  if (!slot) return null;
  const items = spec?.filterItems ?? [ITEM.SAND, ITEM.CRATE];
  return (
    <div className="w-fc__sub w-fc__glass" role="group" aria-label={T("Loại công cụ", "Tool variant")}>
      {slot.tools.length > 1 &&
        slot.tools.map((t) => {
          const m = TOOL_META[t];
          const Icon = m.icon;
          return (
            <button key={t} type="button" className={`w-fc__chip ${tool === t ? "is-on" : ""}`} onClick={() => onPick(t)} aria-pressed={tool === t}>
              <Icon size={15} /> {lang === "vi" ? m.vi : m.en}
              {t.endsWith("nserter") && <em>{t === "longInserter" ? "50/ph" : "60/ph"}</em>}
            </button>
          );
        })}
      {tool === "split" &&
        (spec?.splitModes.length ?? 1) > 1 &&
        [
          { p0: SPLIT_MODE.RR, p1: 0, t: T("Luân phiên", "Round-robin") },
          ...(spec?.splitModes.includes(SPLIT_MODE.PRIORITY) ? [0, 1, 2].map((w) => ({ p0: SPLIT_MODE.PRIORITY, p1: w, t: `★ ${T(["Trái", "Trước", "Phải"][w], ["Left", "Front", "Right"][w])}` })) : []),
          // bộ chia LỌC (sandbox): món đang chọn của tay lọc → ngả này, món khác luân phiên hai ngả còn lại
          ...(spec?.splitModes.includes(SPLIT_MODE.FILTER) ? [0, 1, 2].map((w) => ({ p0: SPLIT_MODE.FILTER, p1: filterItem * 4 + w, t: `⧩ ${ITEMS[filterItem]?.name[lang] ?? "?"} → ${T(["Trái", "Trước", "Phải"][w], ["Left", "Front", "Right"][w])}` })) : []),
        ].map((o) => (
          <button
            key={`${o.p0}:${o.p1}`}
            type="button"
            className={`w-fc__chip ${splitCfg.p0 === o.p0 && splitCfg.p1 === o.p1 ? "is-on" : ""}`}
            aria-pressed={splitCfg.p0 === o.p0 && splitCfg.p1 === o.p1}
            title={o.p0 === SPLIT_MODE.PRIORITY ? T("Ưu tiên ngả này; ngả đó từ chối → luân phiên hai ngả còn lại", "Prioritise this way; if it refuses → round-robin the other two") : T("Chia lần lượt trái → trước → phải", "Take turns left → front → right")}
            onClick={() => useFactory.setState({ splitCfg: { p0: o.p0, p1: o.p1 } })}
          >
            {o.t}
          </button>
        ))}
      {(tool === "filterInserter" || (tool === "split" && splitCfg.p0 === SPLIT_MODE.FILTER)) &&
        items.map((it) => (
          <button key={it} type="button" className={`w-fc__chip ${filterItem === it ? "is-on" : ""}`} onClick={() => {
              setFilterItem(it);
              // bộ chia lọc: đổi món, giữ ngả
              if (tool === "split") useFactory.setState({ splitCfg: { p0: SPLIT_MODE.FILTER, p1: it * 4 + (splitCfg.p1 & 3) } });
              else onDone();
            }}
            aria-pressed={filterItem === it} title={T("Món tay lọc sẽ nhặt", "Item the filter picks")}>
            <i className="w-fc__dot" style={{ background: ITEMS[it].color }} /> {ITEMS[it].name[lang]}
          </button>
        ))}
    </div>
  );
}

// ───────────── điện: tóm tắt mạng ─────────────

function PowerPanel({ T }: { T: Tx }) {
  useFactory((s) => s.statsAt);
  const p = live.stats?.power;
  if (!p || !p.length) return <div className="w-fc__pow w-fc__glass">{T("Chưa có mạng điện nào", "No power network yet")}</div>;
  const rows: { S: number; D: number; r: number; poles: number; users: number; gens: number }[] = [];
  for (let i = 0; i < p.length; i += POW_STRIDE) rows.push({ S: p[i], D: p[i + 1], r: p[i + 2], poles: p[i + 3], users: p[i + 4], gens: p[i + 5] });
  return (
    <div className="w-fc__pow w-fc__glass" role="status" aria-label={T("Mạng điện", "Power networks")}>
      {rows.slice(0, 3).map((r, i) => (
        <div key={i} className={r.D === 0 ? "" : r.S === 0 ? "is-dead" : r.S < r.D ? "is-low" : "is-ok"}>
          <b>{T("Mạng", "Grid")} {i + 1}</b> {r.D ? `${r.S} / ${r.D} W · ${Math.round(Math.min(1, r.r) * 1000) / 10}%` : `${T("0 W tải", "0 W load")} · ${r.S} W ${T("dự trữ", "spare")}`}
        </div>
      ))}
      {rows.length > 3 && <div>+{rows.length - 3}</div>}
    </div>
  );
}

// ───────────── dự đoán + bàn thử ─────────────

function QuestionCard({ title, q, lang, onPick, onLater, T }: { title: string; q: Question; lang: Lang; onPick: (id: string) => void; onLater?: () => void; T: Tx }) {
  return (
    <div data-padnav className="w-fc__card w-fc__card--q w-fc__glass" role="dialog" data-nonmodal aria-label={title}>
      <h3>
        <Lightbulb size={14} /> {title}
        {onLater && (
          <button type="button" onClick={onLater} aria-label={T("Để sau", "Later")}>
            <X size={16} />
          </button>
        )}
      </h3>
      <p>{q.q[lang]}</p>
      <div className="w-fc__opts">
        {q.options.map((o) => (
          <button key={o.id} type="button" className="w-fc__opt" onClick={() => onPick(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function BenchChip({ spec, T, lang }: { spec: Level2; T: Tx; lang: Lang }) {
  const bench = useFactory((s) => s.bench);
  const predict = useFactory((s) => s.predict);
  const right = bench && !bench.busy && bench.option === predict;
  return (
    <div className="w-fc__bench" role="status">
      <FlaskConical size={15} />
      {!bench ? (
        <button type="button" className="w-fc__btn w-fc__btn--soft" onClick={runBench} title={spec.bench.note[lang]}>
          {T("Chạy bàn thử", "Run the bench")}
        </button>
      ) : bench.busy ? (
        <span>{T("Đang chạy bàn thử…", "Running the bench…")}</span>
      ) : (
        <span className={right ? "ok" : "no"} title={`${spec.bench.note[lang]} ${spec.bench.unit[lang]}`}>
          {T("Bàn thử đo", "Bench")}: <b>{bench.option}</b> · {right ? T("đúng ✓", "match ✓") : T(`bạn đoán ${predict}`, `you guessed ${predict}`)}
        </span>
      )}
    </div>
  );
}

// ───────────── biến thể sâu dạng câu hỏi ─────────────

function DeepCard({ spec, T, lang }: { spec: Level2; T: Tx; lang: Lang }) {
  const answers = useFactory((s) => s.deepAnswers);
  const d = spec.deep;
  return (
    <div data-padnav className="w-fc__card w-fc__card--q w-fc__glass" role="dialog" data-nonmodal aria-label={d.label[lang]}>
      <h3>
        <GraduationCap size={14} /> {d.label[lang]}
        <button type="button" onClick={() => setMode("main")} aria-label={T("Về hợp đồng chính", "Back to the main contract")}>
          <X size={16} />
        </button>
      </h3>
      {d.kind === "bests" ? (
        <p>{T("Dựa trên kỷ lục từng trục của bạn ở hợp đồng chính.", "Uses your per-axis bests from the main contract.")}</p>
      ) : (
        d.quiz?.map((q) => (
          <div key={q.id} className="w-fc__dq">
            <span>{q.q[lang]}</span>
            <div className="w-fc__opts">
              {q.options.map((o) => (
                <button key={o.id} type="button" className={`w-fc__opt w-fc__opt--s ${answers[q.id] === o.id ? "is-sel" : ""}`} onClick={() => useFactory.setState({ deepAnswers: { ...answers, [q.id]: o.id } })}>
                  {o.label.split(" / ")[lang === "vi" ? 0 : 1] ?? o.label}
                </button>
              ))}
            </div>
          </div>
        ))
      )}
      <div className="w-fc__cardacts">
        <button type="button" className="w-fc__btn w-fc__btn--go" onClick={runDeep} disabled={d.kind === "quiz" && (d.quiz ?? []).some((q) => !answers[q.id])}>
          {T("Kiểm chứng bằng mô phỏng", "Verify with the sim")} <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}

// ───────────── kết quả màn 1–3 (giữ nguyên) ─────────────

function ResultCard({ T, lang }: { T: Tx; lang: Lang }) {
  const level = useFactory((s) => s.level);
  const res = useFactory((s) => s.result);
  const predict = useFactory((s) => s.predict);
  const variant = useFactory((s) => s.variant);
  const variantPredict = useFactory((s) => s.variantPredict);
  const quiz = useFactory((s) => s.quiz);
  const hintText = useFactory((s) => s.hintText);
  const spec = LEVEL_BY_ID[level];
  const [askVariant, setAskVariant] = useState(false);
  useEffect(() => setAskVariant(false), [res]);
  useEscLayer(!!res, () => useFactory.setState({ phase: "build", result: null }));
  if (!res || !spec) return null;
  const { v, stars, predictedRight } = res;
  const idx = ORDER.indexOf(spec.id);
  const next = idx >= 0 && idx < ORDER.length - 1 ? ORDER[idx + 1] : spec.n === CHALLENGES.length ? "sandbox" : null;
  const ans = spec.predict?.options.find((o) => o.id === spec.predict!.answer)?.label;
  return (
    <div data-padnav className={`w-fc__card w-fc__card--res w-fc__glass ${v.pass ? "is-ok" : "is-bad"}`} role="status">
      <h3>
        <span className="t">{v.pass ? T("Đạt!", "Passed!") : T("Chưa đạt", "Not yet")}</span>
        {v.pass && <Stars n={stars} size={15} />}
        <OfficialChip T={T} localKey={`v1:${v.pass}`} />
        <button type="button" className="w-fc__x" onClick={() => useFactory.setState({ phase: "build", result: null })} aria-label={T("Đóng (Esc)", "Close (Esc)")}>
          <X size={16} />
        </button>
      </h3>
      <ul className="w-fc__lines">
        {v.lines.map((l, i) => (
          <li key={i}>{l[lang]}</li>
        ))}
        {variant && spec.variant ? (
          <li className={variantPredict === spec.variant.predict.answer ? "ok" : "no"}>
            {variantPredict === spec.variant.predict.answer ? T(`Đoán ${variantPredict} cho nguồn 9/phút — đúng!`, `Guessed ${variantPredict} at 9/min — right!`) : T(`Bạn đoán ${variantPredict}, đo được ${spec.variant.predict.answer}`, `You guessed ${variantPredict}; measured ${spec.variant.predict.answer}`)}
          </li>
        ) : (
          spec.predict && (
            <li className={predictedRight ? "ok" : "no"}>
              {predict ? (predictedRight ? (v.pass ? T(`Dự đoán ${ans} — đúng!`, `Prediction ${ans} — right!`) : T(`Dự đoán ${ans} đúng — nhưng bố cục của bạn chưa đạt nên đo được số khác`, `Prediction ${ans} is right — but your layout hasn't passed, so it measured something else`)) : T(`Bạn đoán ${spec.predict.options.find((o) => o.id === predict)?.label}, đo được ${ans}`, `You guessed ${spec.predict.options.find((o) => o.id === predict)?.label}; measured ${ans}`)) : T(`Chưa dự đoán (đáp án ${ans})`, `No prediction (answer ${ans})`)}
            </li>
          )
        )}
      </ul>
      {v.pass && (
        <p className="w-fc__why">
          {specText(spec, variant).explain[lang]} <code>{specText(spec, variant).formula}</code>
        </p>
      )}
      {v.pass && spec.quiz && (
        <div className="w-fc__quiz">
          <p>{spec.quiz.q[lang]}</p>
          <div className="w-fc__opts">
            {spec.quiz.options.map((o) => (
              <button
                key={o.id}
                type="button"
                className={`w-fc__opt ${quiz === o.id ? (o.id === spec.quiz!.answer ? "is-ok" : "is-no") : quiz && o.id === spec.quiz!.answer ? "is-ok" : ""}`}
                disabled={!!quiz}
                onClick={() => {
                  useFactory.setState({ quiz: o.id });
                  if (o.id === spec.quiz!.answer) sfx.chime(2);
                  else sfx.miss();
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
          {quiz && spec.quizExplain && <p className="w-fc__note">{spec.quizExplain[lang]}</p>}
        </div>
      )}
      {v.pass && spec.variant && !variant && (
        <div className="w-fc__quiz">
          {askVariant ? (
            <>
              <p>{spec.variant.predict.q[lang]}</p>
              <div className="w-fc__opts">
                {spec.variant.predict.options.map((o) => (
                  <button key={o.id} type="button" className="w-fc__opt" onClick={() => runVariant(o.id)}>
                    {o.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button type="button" className="w-fc__btn w-fc__btn--soft" onClick={() => setAskVariant(true)}>
              ★3 · {spec.variant.label[lang]}
            </button>
          )}
        </div>
      )}
      {!v.pass && <p className="w-fc__why">{(hintText ?? specText(spec, variant).hint)[lang]}</p>}
      {v.pass && !spec.variant && stars < 3 && spec.star3[lang] && <p className="w-fc__note">★3: {spec.star3[lang]}</p>}
      <div className="w-fc__cardacts">
        <button type="button" data-padfirst className="w-fc__btn" onClick={() => useFactory.setState({ phase: "build", result: null })}>
          {T("Sửa tiếp", "Keep building")}
        </button>
        {v.pass && next && (
          <button type="button" className="w-fc__btn w-fc__btn--go" onClick={() => loadLevel(next)}>
            {next === "sandbox" ? T("Xưởng tự do", "Free workshop") : T("Thử thách tiếp", "Next challenge")} <ArrowRight size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

// ───────────── kết quả màn 4–12: nhiều trục ─────────────

/** tên trục: "Hàng tới bến" là bến THẤP nhất — màn nhiều bến ghi rõ (chơi thử D: "Hàng tới bến 30" khi bến B nhận 40) */
function axisName(k: AxisKey, docks: number, lang: Lang) {
  if (k === "rate" && docks > 1) return lang === "vi" ? "Bến thấp nhất" : "Lowest dock";
  return AXES[k].name[lang];
}

function fmtAxis(k: AxisKey, v: number | null | undefined, lang: Lang) {
  if (v === null || v === undefined) return "—";
  const d = k === "rate" || k === "robust" || k === "tFirst" || k === "p95" ? 1 : 0;
  return `${fmtN(v, lang, d)}${AXES[k].unit[lang]}`;
}

function ResultCard2({ spec, T, lang }: { spec: Level2; T: Tx; lang: Lang }) {
  const res = useFactory((s) => s.res2);
  const prog = useFactory((s) => s.progress[spec.id]);
  const variantPredict = useFactory((s) => s.variantPredict);
  const whyAnswer = useFactory((s) => s.whyAnswer);
  const transfer = useFactory((s) => s.transfer);
  const predict = useFactory((s) => s.predict);
  const hintText = useFactory((s) => s.hintText);
  // điện thoại: "Vì sao" thành tab riêng để thẻ kết quả ≤ 35% màn hình
  const compact = useCompact();
  const [tab, setTab] = useState<"sum" | "why" | "cmp" | "next">("sum");
  const [askVariant, setAskVariant] = useState(false);
  const [askDeep, setAskDeep] = useState(false);
  useEffect(() => {
    setTab(compact && res?.mode === "variant" ? "why" : "sum");
    setAskVariant(false);
    setAskDeep(false);
  }, [res, compact]);
  const close = () => useFactory.setState({ phase: "build", res2: null });
  // Esc đóng thẻ kết quả (đang hỏi ★3 thì Esc chỉ bỏ câu hỏi)
  useEscLayer(!!res, () => (askVariant ? setAskVariant(false) : close()));
  if (!res) return null;
  const idx = ORDER.indexOf(spec.id);
  const next = idx >= 0 && idx < ORDER.length - 1 ? ORDER[idx + 1] : "sandbox";
  const n = stars2(prog);

  // biến thể sâu
  if (res.mode === "deep" && res.deep) {
    return (
      <div data-padnav className={`w-fc__card w-fc__card--res w-fc__glass ${res.deep.ok ? "is-ok" : "is-bad"}`} role="status">
        <h3>
          <GraduationCap size={15} />
          <span className="t">{res.deep.ok ? T("Biến thể sâu: đạt", "Deep variant: passed") : T("Biến thể sâu: chưa đạt", "Deep variant: not yet")}</span>
          <button type="button" className="w-fc__x" onClick={close} aria-label={T("Đóng (Esc)", "Close (Esc)")}>
            <X size={16} />
          </button>
        </h3>
        <ul className="w-fc__lines w-fc__lines--s">
          {res.deep.lines.map((l, i) => (
            <li key={i}>{l[lang]}</li>
          ))}
        </ul>
        {/* lời giải mẫu chỉ sau khi kiểm chứng; không lặp lại đề (chơi thử D · bug 3) */}
        {spec.deep.solution && <p className="w-fc__note">{spec.deep.solution[lang]}</p>}
        <div className="w-fc__cardacts">
          <button type="button" data-padfirst className="w-fc__btn" onClick={close}>
            {T("Sửa tiếp", "Keep building")}
          </button>
          <button type="button" className="w-fc__btn w-fc__btn--soft" onClick={() => setMode("main")}>
            {T("Về hợp đồng chính", "Main contract")}
          </button>
        </div>
      </div>
    );
  }

  if (!res.ctx || !res.j) {
    return (
      <div data-padnav className="w-fc__card w-fc__card--res w-fc__glass is-bad" role="status">
        <h3>
          <span className="t">{T("Không chấm được", "Can't grade")}</span>
          <button type="button" className="w-fc__x" onClick={close} aria-label={T("Đóng (Esc)", "Close (Esc)")}>
            <X size={16} />
          </button>
        </h3>
        <p className="w-fc__why">{badLayoutText(res.err ?? "", T)}</p>
        <div className="w-fc__cardacts">
          <button type="button" data-padfirst className="w-fc__btn" onClick={close}>
            {T("Sửa tiếp", "Keep building")}
          </button>
        </div>
      </div>
    );
  }
  const { ctx, j } = res;
  const why = spec.why(ctx);
  const variantRun = res.mode === "variant";
  const vRight = variantRun && res.variantAnswer === variantPredict;
  // biến thể: bố cục giao số đo xa mọi lựa chọn (vd. 0/phút vì tắc) → không hỏi "vì sao", mời sửa rồi chạy lại (chơi thử C · B2)
  const viable = !variantRun || variantViable(spec, res.variantAnswer);
  const formula = variantRun ? (spec.variant2.formula ?? spec.formula) : spec.formula;
  const hintNow = (hintText ?? spec.hint)[lang];
  const ans = spec.predict.answer;

  return (
    <div data-padnav className={`w-fc__card w-fc__card--res w-fc__card--tabs w-fc__glass ${j.pass ? "is-ok" : "is-bad"}`} role="status">
      <h3>
        <span className="t">
          {variantRun
            ? // biến thể: tiêu đề nói về DỰ ĐOÁN (★3), không phải hợp đồng chính (chơi thử C · B1: "Chưa đạt" cạnh ★★★)
              !viable
              ? T("Biến thể · bố cục chưa chạy ổn", "Variant · layout not working")
              : vRight
                ? T("Biến thể · đoán đúng", "Variant · right guess")
                : T("Biến thể · đoán chưa đúng", "Variant · guess missed")
            : j.pass
              ? T("Đạt!", "Passed!")
              : T("Chưa đạt", "Not yet")}
        </span>
        <OfficialChip T={T} localKey={gradeKey(ctx.g)} />
        {/* sao là KỶ LỤC của màn (giữ qua các lượt), không phải kết quả lượt này — ghi rõ để không đứng cạnh "chưa đạt" như một kết luận */}
        <span className="w-fc__s3" title={`${T("Kỷ lục sao của màn (giữ qua các lượt)", "Best stars for this level (kept across runs)")}: ${spec.stars.pass[lang]} · ${spec.stars.opt[lang]} · ${spec.stars.insight[lang]}`}>
          <small>{T("kỷ lục", "best")}</small>
          <Stars n={n} size={12} />
        </span>
        <span className="w-fc__tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "sum"} className={tab === "sum" ? "is-on" : ""} onClick={() => setTab("sum")}>
            {T("Kết quả", "Result")}
          </button>
          {compact && (
            <button type="button" role="tab" aria-selected={tab === "why"} className={tab === "why" ? "is-on" : ""} onClick={() => setTab("why")}>
              {T("Vì sao", "Why")}
            </button>
          )}
          <button type="button" role="tab" aria-selected={tab === "cmp"} className={tab === "cmp" ? "is-on" : ""} onClick={() => setTab("cmp")} aria-label={T("So sánh", "Compare")}>
            <ChartBar size={13} /> {compact ? "" : T("So sánh", "Compare")}
          </button>
          {j.pass && !variantRun && (
            <button type="button" role="tab" aria-selected={tab === "next"} className={tab === "next" ? "is-on" : ""} onClick={() => setTab("next")}>
              {T("Tiếp", "Next")}
            </button>
          )}
        </span>
        <button type="button" className="w-fc__x" onClick={close} aria-label={T("Đóng (Esc)", "Close (Esc)")}>
          <X size={16} />
        </button>
      </h3>

      {tab === "sum" && !(compact && askVariant) && (
        <>
          <div className="w-fc__axes">
            {spec.axes.map((k) => {
              const v = axisValue(spec, k, ctx);
              const b = res.prevBest?.[k];
              // "kỷ lục mới" chỉ cho lượt ĐẠT hợp đồng chính (kỷ lục chỉ ghi ở lượt đạt — chơi thử A)
              const better = j.pass && !variantRun && b !== undefined && v !== null && (AXES[k].better > 0 ? v > b + 1e-9 : v < b - 1e-9);
              return (
                <div key={k} className="w-fc__axis">
                  <small title={AXES[k].term?.[lang]}>{axisName(k, ctx.g.sinks.length, lang)}</small>
                  <b>{fmtAxis(k, v, lang)}</b>
                  {/* kỷ lục chỉ ghi ở lượt ĐẠT hợp đồng chính — lượt trượt / biến thể ghi rõ để "C = 32 · kỷ lục 36" không đọc như mâu thuẫn */}
                  <em>
                    {b === undefined
                      ? T("lượt đầu", "first run")
                      : better
                        ? T("kỷ lục mới!", "new best!")
                        : `${variantRun ? T("kỷ lục hợp đồng chính", "main-contract best") : j.pass ? T("kỷ lục", "best") : T("kỷ lục (lượt đạt)", "best (passing run)")} ${fmtAxis(k, b, lang)}`}
                  </em>
                </div>
              );
            })}
          </div>
          <ul className="w-fc__lines w-fc__lines--s">
            {(compact ? j.lines.slice(0, 1) : j.lines).map((l, i) => (
              <li key={i}>{l[lang]}</li>
            ))}
            {variantRun && (
              <li className={vRight ? "ok" : "no"}>
                {T(`Bạn đoán ${variantPredict} · mô phỏng: ${res.variantAnswer}`, `You guessed ${variantPredict} · sim: ${res.variantAnswer}`)}
              </li>
            )}
            {variantRun && !viable && (
              <li className="no">
                {T(
                  "Số đo nằm ngoài mọi lựa chọn — bố cục đang đứt / tắc trên bản đồ biến thể. Sửa (bật Xem, trỏ vào ô để thấy lý do) rồi chạy ★3 lại.",
                  "The measurement is outside every option — the layout is broken / jammed on the variant map. Fix it (Inspect, hover a tile for the reason), then run ★3 again.",
                )}
              </li>
            )}
            {!variantRun && (
              <li className={predict === ans ? "ok" : "no"}>
                {predict
                  ? predict === ans
                    ? j.pass
                      ? T(`Dự đoán ${ans} — đúng`, `Prediction ${ans} — right`)
                      : T(`Dự đoán ${ans} đúng với bàn thử — nhưng bố cục của bạn chưa đạt nên số đo khác`, `Prediction ${ans} matches the bench — but your layout hasn't passed, so it measures differently`)
                    : T(`Bạn đoán ${predict}, bàn thử đo ${ans}`, `You guessed ${predict}; the bench measures ${ans}`)
                  : T(`Chưa dự đoán (bàn thử: ${ans})`, `No prediction (bench: ${ans})`)}
              </li>
            )}
          </ul>
          {!compact &&
            (j.pass || variantRun ? (
              <p className="w-fc__why">
                {why[lang]} <code>{formula}</code>
              </p>
            ) : (
              <p className="w-fc__why">{hintNow}</p>
            ))}
          {compact && !j.pass && !variantRun && <p className="w-fc__why">{hintNow}</p>}
        </>
      )}

      {tab === "why" && !(compact && askVariant) && !variantRun && (
        <p className="w-fc__why">
          {j.pass ? why[lang] : hintNow} <code>{formula}</code>
        </p>
      )}

      {((!compact && tab === "sum") || (compact && tab === "why")) && (
        <>
          {variantRun && viable && (
            <div className="w-fc__quiz">
              <p>{spec.variant2.why.q[lang]}</p>
              <div className="w-fc__opts w-fc__opts--col">
                {spec.variant2.why.options.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className={`w-fc__opt w-fc__opt--s ${whyAnswer === o.id ? (o.id === spec.variant2.why.answer ? "is-ok" : "is-no") : ""}`}
                    onClick={() => answerWhy(o.id)}
                    disabled={!!whyAnswer}
                  >
                    {o.label.split(" / ")[lang === "vi" ? 0 : 1] ?? o.label}
                  </button>
                ))}
              </div>
              {whyAnswer === spec.variant2.why.answer && !vRight && (
                <p className="w-fc__note">{T("Đúng lý do — nhưng ★3 cần dự đoán khớp số đo của chính bố cục bạn. Sửa mô hình trong đầu rồi chạy ★3 lại.", "Right reason — but ★3 also needs your prediction to match your own layout's measurement. Rethink, then run ★3 again.")}</p>
              )}
            </div>
          )}
        </>
      )}

      {tab === "cmp" && <Compare spec={spec} T={T} lang={lang} />}

      {tab === "next" && (
        <>
          <div className="w-fc__quiz">
            <p>{spec.transfer.q[lang]}</p>
            <div className="w-fc__opts w-fc__opts--col">
              {spec.transfer.options.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className={`w-fc__opt w-fc__opt--s ${transfer === o.id ? (o.id === spec.transfer.answer ? "is-ok" : "is-no") : transfer && o.id === spec.transfer.answer ? "is-ok" : ""}`}
                  disabled={!!transfer}
                  onClick={() => {
                    useFactory.setState({ transfer: o.id });
                    if (o.id === spec.transfer.answer) sfx.chime(2);
                    else sfx.miss();
                  }}
                >
                  {o.label.split(" / ")[lang === "vi" ? 0 : 1] ?? o.label}
                </button>
              ))}
            </div>
          </div>
          <p className="w-fc__note">
            ★2 {spec.stars.opt[lang]} {prog?.opt ? "✓" : ""}
            <br />★3 {spec.stars.insight[lang]} {prog?.insight ? "✓" : ""}
          </p>
        </>
      )}

      {askVariant && (
        <div className="w-fc__quiz">
          <p>{spec.variant2.q[lang]}</p>
          <div className="w-fc__opts">
            {spec.variant2.options.map((o) => (
              <button key={o.id} type="button" className="w-fc__opt" onClick={() => runVariant(o.id)}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="w-fc__cardacts">
        {variantRun ? (
          <button type="button" className="w-fc__btn" onClick={() => setMode("main")}>
            {T("Về hợp đồng chính", "Main contract")}
          </button>
        ) : (
          <button type="button" data-padfirst className="w-fc__btn" onClick={close}>
            {T("Sửa tiếp", "Keep building")}
          </button>
        )}
        {j.pass && !variantRun && !askVariant && (
          <button type="button" className="w-fc__btn w-fc__btn--soft" onClick={() => setAskVariant(true)} title={spec.variant2.desc[lang]}>
            {compact ? "★3" : `★3 · ${spec.variant2.label[lang]}`}
          </button>
        )}
        {j.pass && !variantRun && (
          <button
            type="button"
            className="w-fc__btn w-fc__btn--soft"
            onClick={() => {
              // xác nhận trước khi đổi bản đồ (chơi thử A: lỡ tay vào "Sâu")
              if (askDeep) setMode("deep");
              else setAskDeep(true);
            }}
            title={spec.deep.goal[lang]}
          >
            <GraduationCap size={15} /> {askDeep ? T("Vào bài Sâu? Bấm lần nữa", "Enter Deep? Press again") : T("Sâu", "Deep")}
            {prog?.deep ? " ✓" : ""}
          </button>
        )}
        {/* "Màn tiếp" chỉ ở thẻ ĐẠT (chơi thử B: bấm nhầm từ thẻ trượt) */}
        {j.pass && !variantRun && (
          <button type="button" className="w-fc__btn w-fc__btn--go" onClick={() => loadLevel(next)}>
            {next === "sandbox" ? T("Tự do", "Free") : T("Màn tiếp", "Next")} <ArrowRight size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

function badLayoutText(err: string, T: Tx) {
  if (err.startsWith("tool:")) {
    const id = err.slice(5) as Tool;
    const m = TOOL_META[id];
    const name = m ? T(m.vi, m.en) : T("công trình", "structure");
    return T(`Màn này không dùng "${name}" — gỡ nó rồi chấm lại.`, `This level doesn't allow "${name}" — remove it and grade again.`);
  }
  if (/terrain|slot|water|height|limit/.test(err)) return T(`Bố cục không hợp lệ ở bản đồ này (${err.split(":").pop()?.trim()}).`, `The layout is invalid on this map (${err.split(":").pop()?.trim()}).`);
  return T(`Không chấm được: ${err}`, `Couldn't grade: ${err}`);
}

/** "So sánh": mọi trục + kỷ lục cá nhân + mốc lời giải kiểm chứng (phân bố người chơi mở khi máy chủ đủ ≥ 30 kết quả) */
function Compare({ spec, T, lang }: { spec: Level2; T: Tx; lang: Lang }) {
  const res = useFactory((s) => s.res2);
  const prog = useFactory((s) => s.progress[spec.id]);
  const compact = useCompact();
  if (!res?.ctx) return null;
  const ctx = res.ctx;
  // trục ghim của màn lên trước; điện thoại: 4 hàng để thẻ không vượt ~35% màn hình
  const all = AXIS_ORDER.filter((k) => axisValue(spec, k, ctx) !== null && !(k === "robust" && !ctx.scen?.length));
  const keys = [...spec.axes.filter((k) => all.includes(k)), ...all.filter((k) => !spec.axes.includes(k))].slice(0, compact ? 4 : 7);
  return (
    <div className="w-fc__cmp">
      <table>
        <thead>
          <tr>
            <th>{T("Trục", "Axis")}</th>
            <th>{T("Lượt này", "This run")}</th>
            <th>{T("Kỷ lục", "Best")}</th>
            <th title={T("Ba lời giải mẫu đã kiểm chứng bằng mô phỏng", "Three sim-verified sample solutions")}>{T("Lời giải mẫu", "Samples")}</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => {
            const v = axisValue(spec, k, ctx);
            const refs = spec.refs.map((r) => r.expect[k]).filter((x): x is number => x !== undefined);
            const all = [v ?? 0, ...refs, prog?.best?.[k] ?? v ?? 0];
            const lo = Math.min(...all);
            const hi = Math.max(...all);
            const pos = (x: number) => (hi === lo ? 50 : 4 + ((x - lo) / (hi - lo)) * 92);
            return (
              <tr key={k} className={spec.axes.includes(k) ? "is-pin" : ""}>
                <td title={AXES[k].term?.[lang]}>{axisName(k, ctx.g.sinks.length, lang)}</td>
                <td>
                  <b>{fmtAxis(k, v, lang)}</b>
                </td>
                <td>{fmtAxis(k, prog?.best?.[k], lang)}</td>
                <td>
                  <span className="w-fc__strip" aria-label={refs.map((r) => fmtAxis(k, r, lang)).join(", ")}>
                    {refs.map((r, i) => (
                      <i key={i} className="ref" style={{ left: `${pos(r)}%` }} title={`${spec.refs[i]?.name[lang]}: ${fmtAxis(k, r, lang)}`} />
                    ))}
                    {v !== null && <i className="me" style={{ left: `${pos(v)}%` }} />}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="w-fc__note">
        {compact
          ? T("● bạn · ◆ lời giải kiểm chứng · phân bố mở khi đủ 30 kết quả", "● you · ◆ verified solutions · distribution opens at 30 results")
          : T("● bạn · ◆ ba lời giải kiểm chứng. Phân bố người chơi mở khi đủ 30 kết quả hợp lệ.", "● you · ◆ three verified solutions. The player distribution opens at 30 valid results.")}
      </p>
    </div>
  );
}

// ───────────── chẩn đoán "vì sao tắc" (chơi thử C) ─────────────

const OUT_TEXT: Record<OutIssue, [string, string]> = {
  nothing: ["đầu ra đổ vào ô trống — chưa nối tới đâu", "the output faces an empty tile — not connected"],
  edge: ["đầu ra quay ra mép bản đồ", "the output faces the map edge"],
  cliff: ["đầu ra đâm vào vách bậc không có dốc", "the output hits a step with no ramp"],
  refuse: ["công trình phía trước không nhận từ hướng này (mặt xuất / phía trước của băng / cạnh bộ chia)", "the structure ahead doesn't accept from this side (its output face / a belt's front / a splitter's side)"],
};
/** lý do một ô đứng yên: lỗi nối tĩnh (gương bố cục) trước, rồi trạng thái sống của lõi (lý do rảnh của máy, tay gắp, đoạn băng tắc) */
function diagOf(e: MirrorEnt, T: Tx): { t: string; ok: boolean } | null {
  const m = mirrorMap();
  const st = live.stats;
  const out = outIssue(m, e);
  const outTxt = out ? T(OUT_TEXT[out][0], OUT_TEXT[out][1]) : "";
  switch (e.kind) {
    case KIND.BELT: {
      if (out) return { t: `✕ ${outTxt}`, ok: false };
      const s = e.seg >= 0 && st ? st.segs[e.seg * 3 + 1] : 0;
      if (s === 2) return { t: T("⚠ Băng dồn ứ: ô phía trước đang đầy hoặc không nhận loại món này (bến lọc / máy không dùng món đó)", "⚠ Backed up: the tile ahead is full or refuses this item (filtered dock / a machine that doesn't use it)"), ok: false };
      return null;
    }
    case KIND.MACHINE: {
      let reason = -1;
      const mm = st?.mach;
      if (mm) for (let i = 0; i < mm.length; i += MACH_STAT_STRIDE) if (mm[i] === e.id) reason = mm[i + 1];
      if ((e.comp ?? 0) < 0 && specGrid()) return { t: T("✕ Chưa nối điện: không có cột trong 2 ô (cùng bậc)", "✕ Not powered: no pole within 2 tiles (same step)"), ok: false };
      if (reason === REASON.NOPOWER) return { t: T("✕ Mất điện / thiếu điện: mạng không đủ watt", "✕ No power: the grid lacks watts"), ok: false };
      if (!fedFrom(m, e)) return { t: T("✕ Chưa có băng / tay nào đổ vào mặt nhận của máy", "✕ Nothing feeds the machine's input faces"), ok: false };
      if (reason === REASON.OUTFULL) return { t: T("⚠ Đầu ra tắc: ô ở mặt xuất (mũi tên trắng) đầy hoặc không nhận", "⚠ Output blocked: the tile at the output face (white arrow) is full or refuses"), ok: false };
      if (reason === REASON.STARVED) return { t: T("⚠ Chờ nguyên liệu: chưa đủ món cho mẻ (thiếu loại nào?)", "⚠ Starved: not enough inputs for a batch (which one is missing?)"), ok: false };
      return reason === REASON.WORK ? { t: T("✓ Đang chạy", "✓ Running"), ok: true } : null;
    }
    case KIND.CHEST:
    case KIND.SOURCE:
      return out ? { t: `✕ ${outTxt}`, ok: false } : null;
    case KIND.TUNNEL:
    case KIND.BRIDGE:
      if (e.p0 === 1) return out ? { t: `✕ ${outTxt}`, ok: false } : null;
      return fedFrom(m, e) ? null : { t: T("Miệng vào chưa có hàng: nối băng vào từ phía sau hoặc hai bên", "The entry gets nothing: feed it from behind or either side"), ok: false };
    case KIND.INSERTER: {
      if (e.aux === 0) return { t: T("✕ Tay xa: ô quét ở giữa bị công trình chặn", "✕ Long arm: the middle tile is blocked by a structure"), ok: false };
      let state = -1;
      const ins = st?.ins;
      if (ins) for (let i = 0; i < ins.length; i += INS_STAT_STRIDE) if (ins[i] === e.id) state = ins[i + 1];
      if (state === 2) return { t: T("⚠ Giữ hàng: ô thả (phía trước) đầy hoặc không nhận món này", "⚠ Holding: the drop tile (ahead) is full or refuses this item"), ok: false };
      if (state === 3) return { t: T("⚠ Chờ món: ô lấy (phía sau) không có món hợp lệ cho đích", "⚠ Waiting: the pick tile (behind) has no item the target accepts"), ok: false };
      return null;
    }
    case KIND.POLE:
    case KIND.GEN:
      return (e.comp ?? -1) < 0 ? { t: T("✕ Chưa nối mạng: cột gần nhất phải trong 6 ô, chênh bậc ≤ 1 (nguồn điện cần cột trong 2 ô cùng bậc)", "✕ Not linked: the nearest pole must be within 6 tiles, step ≤ 1 (a generator needs a pole within 2, same step)"), ok: false } : null;
  }
  return null;
}
function specGrid() {
  const sp = specOf(useFactory.getState().level);
  return !!toolCfgOf(sp)?.gridPower;
}
function DiagLine({ e, T }: { e: MirrorEnt; T: Tx }) {
  const d = diagOf(e, T);
  if (!d) return null;
  return <p className={`w-fc__diag ${d.ok ? "is-ok" : ""}`}>{d.t}</p>;
}
/** công cụ Xem: trỏ vào một ô → một dòng lý do (không cần bấm) */
function HoverDiag({ T }: { T: Tx }) {
  useFactory((s) => s.statsAt);
  const [cell, setCell] = useState(-1);
  useEffect(() => {
    const t = setInterval(() => {
      const h = cursor.hover;
      const c = h && cursor.over && h.x >= 0 && h.y >= 0 && h.x < live.W && h.y < live.H ? h.y * live.W + h.x : -1;
      setCell((v) => (v === c ? v : c));
    }, 150);
    return () => clearInterval(t);
  }, []);
  const e = cell >= 0 ? live.grid.get(cell) : undefined;
  if (!e) return null;
  const d = diagOf(e, T);
  if (!d) return null;
  return (
    <div className="w-fc__hoverdiag w-fc__glass" role="status">
      <p className={`w-fc__diag ${d.ok ? "is-ok" : ""}`}>{d.t}</p>
    </div>
  );
}

// ───────────── thẻ công trình (thanh tra) ─────────────

const STATE_TEXT = [
  ["Chờ nguyên liệu", "Waiting for input"],
  ["Đang chạy", "Running"],
  ["Đầu ra đầy", "Output blocked"],
];
const INS_TEXT = [
  ["Sẵn sàng", "Ready"],
  ["Đang quay", "Swinging"],
  ["Giữ hàng · chờ đích", "Holding · target full"],
  ["Chờ món", "Waiting for an item"],
];
function InfoCard({ id, T, lang }: { id: number; T: Tx; lang: Lang }) {
  useFactory((s) => s.statsAt);
  const viewQ = useFactory((s) => s.viewQ);
  const level = useFactory((s) => s.level);
  const spec = specOf(level);
  const l2 = toolCfgOf(spec);
  const e = live.byId.get(id);
  if (!e) return null;
  const ix = live.entIx.get(id);
  const st = ix !== undefined && live.frame ? live.frame.ents[ix + 1] : 0;
  const extra = ix !== undefined && live.frame ? live.frame.ents[ix + 3] : 0;
  let name = "";
  let detail = "";
  let pill: { t: string; c: string } | null = null;
  let util: number | null = null;
  let bars: { w: number; s: number; f: number; p: number } | null = null;
  let actions: ReactNode = null;
  const stats = live.stats;
  if (stats) for (let i = 0; i < stats.util.length; i += 2) if (stats.util[i] === id) util = stats.util[i + 1];
  const r3 = rs3Of(id);
  if (e.kind === KIND.MACHINE) {
    const r = RECIPES[e.p0];
    name = r.name[lang];
    const ins = [...r.inputs.map(([it, k]) => `${k} ${ITEMS[it].name[lang]}`), ...(r.fin ? [`${r.fin[1]} ${ITEMS[r.fin[0]].name[lang]}`] : [])].join(" + ");
    const s = (e.rate ?? POWER_Q) / POWER_Q;
    const base = r.ticks / 20;
    const outs = [...(r.outN ? [`${r.outN} ${ITEMS[r.out]?.name[lang] ?? ""}`] : []), ...(r.out2 ? [`${r.out2N ?? 1} ${ITEMS[r.out2].name[lang]} (${T("phải", "right")})`] : []), ...(r.fout ? [`${r.fout[1]} ${ITEMS[r.fout[0]].name[lang]} (${T("xả trái", "left exhaust")})`] : [])].join(" + ");
    detail = `${ins} → ${outs} · ${fmtN(base, lang)} s${r.outN ? ` = ${recipePerMin(r)}/${T("phút", "min")}` : ""}`;
    if (r.preheat) detail += T(` · lò nguội (rảnh > ${(r.cool ?? 0) / 20} s): +${r.preheat / 20} s, +${r.preheatFin ?? 0} khí nóng`, ` · cold kiln (idle > ${(r.cool ?? 0) / 20} s): +${r.preheat / 20} s, +${r.preheatFin ?? 0} hot air`);
    if (l2?.gridPower) {
      const comp = e.comp ?? -1;
      const pw = stats?.power;
      const S = pw && comp >= 0 ? pw[comp * POW_STRIDE] : 0;
      const D = pw && comp >= 0 ? pw[comp * POW_STRIDE + 1] : 0;
      detail += comp < 0 ? T(" · ✕ chưa trong vùng cột nào", " · ✕ not in any pole's area") : ` · ${S}/${D} W · ${fmtN(base, lang)} s → ${s > 0 ? fmtN(base / s, lang) : "∞"} s/${T("mẻ", "batch")}`;
    }
    const m = stats?.mach;
    if (m) for (let i = 0; i < m.length; i += MACH_STAT_STRIDE) if (m[i] === id) bars = { s: m[i + 2], f: m[i + 3], p: m[i + 4], w: m[i + 5] };
    const reason = m ? (() => {
      for (let i = 0; i < m.length; i += MACH_STAT_STRIDE) if (m[i] === id) return m[i + 1];
      return -1;
    })() : -1;
    pill =
      reason === REASON.NOPOWER
        ? { t: T("Mất điện", "No power"), c: "s2" }
        : reason === REASON.WORK
          ? { t: s < 1 ? T("Chạy chậm", "Slowed") : T("Đang chạy", "Running"), c: s < 1 ? "s0" : "s1" }
          : reason === REASON.OUTFULL
            ? { t: STATE_TEXT[2][lang === "vi" ? 0 : 1], c: "s2" }
            : { t: STATE_TEXT[st]?.[lang === "vi" ? 0 : 1] ?? "", c: `s${st}` };
  } else if (e.kind === KIND.SOURCE) {
    name = e.p0 === ITEM.SAND ? T("Mỏ cát", "Sand pit") : e.p0 === ITEM.CORE ? T("Kho lõi", "Core store") : e.p0 === ITEM.SHELL ? T("Kho vỏ", "Shell store") : T("Kho hàng", "Crate yard");
    detail = e.p2 ? T("Nguồn theo lịch (xung)", "Scheduled (pulsed) source") : `${ITEMS[e.p0].name[lang]} · ${Math.round((e.p1 / 60) * 10) / 10}/${T("phút", "min")}`;
    // sandbox: máy khoan của người chơi trên mỏ hữu hạn (p2 = lịch "cạn" khi mỏ hết)
    if (level === WORLD_ID && !e.locked) {
      name = `${T("Máy khoan", "Drill")} · ${ITEMS[e.p0]?.name[lang] ?? ""}`;
      detail = e.p2 ? T("Mỏ đã cạn — gỡ và dời sang mỏ khác", "Deposit exhausted — remove it and move to another one") : T(`${Math.round((e.p1 / 60) * 10) / 10} món/phút (giảm dần khi mỏ vơi) · nhả ra phía trước`, `${Math.round((e.p1 / 60) * 10) / 10} items/min (falls as the deposit drains) · outputs forward`);
    }
    pill = { t: STATE_TEXT[st]?.[lang === "vi" ? 0 : 1] ?? "", c: `s${st}` };
  } else if (e.kind === KIND.SPLIT) {
    name = T("Bộ chia", "Splitter");
    const modes = l2?.splitModes ?? [SPLIT_MODE.RR];
    detail =
      e.p0 === SPLIT_MODE.PRIORITY
        ? T(`Ưu tiên ngả ${["trái", "trước", "phải"][e.p1]}; ngả đó từ chối → luân phiên hai ngả còn lại`, `Priority: ${["left", "front", "right"][e.p1]}; if it refuses → round-robin the other two`)
        : e.p0 === SPLIT_MODE.FILTER
          ? T(`Lọc: ${ITEMS[e.p1 >> 2]?.name.vi ?? "?"} → ngả ${["trái", "trước", "phải"][e.p1 & 3]}; món khác luân phiên hai ngả còn lại`, `Filter: ${ITEMS[e.p1 >> 2]?.name.en ?? "?"} → ${["left", "front", "right"][e.p1 & 3]}; other items round-robin the other two`)
          : T("Luân phiên: trái → trước → phải (chỉ ngả đang nhận)", "Round-robin: left → front → right (only ways that accept)");
    if (!e.locked && modes.length > 1)
      actions = (
        <div className="w-fc__cfg" role="group" aria-label={T("Chế độ bộ chia", "Splitter mode")}>
          <button type="button" className={`w-fc__chip ${e.p0 === SPLIT_MODE.RR ? "is-on" : ""}`} onClick={() => configAt(e.x, e.y, SPLIT_MODE.RR, 0)}>
            {T("Luân phiên", "Round-robin")}
          </button>
          {modes.includes(SPLIT_MODE.PRIORITY) &&
            [0, 1, 2].map((w) => (
              <button key={w} type="button" className={`w-fc__chip ${e.p0 === SPLIT_MODE.PRIORITY && e.p1 === w ? "is-on" : ""}`} onClick={() => configAt(e.x, e.y, SPLIT_MODE.PRIORITY, w)} title={T("Ưu tiên ngả này", "Prioritise this way")}>
                ★{T(["Trái", "Trước", "Phải"][w], ["Left", "Front", "Right"][w])}
              </button>
            ))}
        </div>
      );
  } else if (e.kind === KIND.CHEST) {
    name = T("Kho đệm", "Buffer");
    detail = `${extra}/${e.p0} · FIFO`;
  } else if (e.kind === KIND.SINK) {
    name = `${T("Bến", "Dock")} ${"ABCD"[e.p1] ?? ""}`;
    detail = (e.p0 ? `${T("Nhận", "Accepts")}: ${ITEMS[e.p0].name[lang]}` : T("Nhận mọi món", "Accepts anything")) + (e.p2 ? T(" · theo vé (1 món mỗi vé)", " · ticketed (1 item per ticket)") : "");
    const sx = stats?.sinkx;
    if (sx) for (let i = 0; i < sx.length; i += SINK_STAT_STRIDE) if (sx[i] === id && sx[i + 2] > 0) detail += T(` · vé trống ${sx[i + 2]}`, ` · empty tickets ${sx[i + 2]}`);
  } else if (e.kind === KIND.INSERTER) {
    const v = e.p0;
    name = v === INS.LONG ? T("Tay tầm xa", "Long inserter") : v === INS.FILTER ? T("Tay lọc", "Filter inserter") : T("Tay gắp", "Inserter");
    const r = INS_REACH[v] ?? 1;
    const ins = stats?.ins;
    let state = 0;
    let moves = 0;
    if (ins) for (let i = 0; i < ins.length; i += INS_STAT_STRIDE) if (ins[i] === id) [state, moves] = [ins[i + 1], ins[i + 3]];
    pill = { t: INS_TEXT[state][lang === "vi" ? 0 : 1], c: state === 2 ? "s2" : state === 1 ? "s1" : "s0" };
    detail = T(`Lấy cách ${r} ô phía sau, thả cách ${r} ô phía trước · ${v === INS.LONG ? "12 + 12" : "10 + 10"} tick → ${v === INS.LONG ? 50 : 60}/phút · đã chuyển ${moves}`, `Picks ${r} tile(s) behind, drops ${r} ahead · ${v === INS.LONG ? "12 + 12" : "10 + 10"} ticks → ${v === INS.LONG ? 50 : 60}/min · moved ${moves}`);
    if (e.aux === 0) detail += T(" · ✕ quét bị chặn", " · ✕ sweep blocked");
    if (v === INS.FILTER && !e.locked)
      actions = (
        <div className="w-fc__cfg" role="group" aria-label={T("Món lọc", "Filter item")}>
          {(l2?.filterItems ?? [ITEM.SAND, ITEM.CRATE]).map((it) => (
            <button key={it} type="button" className={`w-fc__chip ${e.p1 === it ? "is-on" : ""}`} onClick={() => configAt(e.x, e.y, undefined, it)}>
              <i className="w-fc__dot" style={{ background: ITEMS[it].color }} /> {ITEMS[it].name[lang]}
            </button>
          ))}
        </div>
      );
  } else if (e.kind === KIND.PIPE || e.kind === KIND.TANK) {
    name = e.kind === KIND.PIPE ? T("Ống", "Pipe") : T("Bể chứa", "Tank");
    const [vol, cap, fl] = r3 ?? [0, 0, 0];
    detail = T(`Mạng ống = một bể chung: ${Math.round(vol)} / ${Math.round(cap)} (${cap ? Math.round((100 * vol) / cap) : 0} %)${fl ? ` · ${ITEMS[fl]?.name.vi}` : " · rỗng"}`, `The network is one shared tank: ${Math.round(vol)} / ${Math.round(cap)} (${cap ? Math.round((100 * vol) / cap) : 0} %)${fl ? ` · ${ITEMS[fl]?.name.en}` : " · empty"}`);
    if (e.kind === KIND.TANK) detail += ` · ${T("bể", "tank")} ${e.p0}`;
  } else if (e.kind === KIND.PUMP || e.kind === KIND.VALVE) {
    const [moved, ctl] = r3 ?? [0, -1];
    name = e.kind === KIND.PUMP ? T("Bơm", "Pump") : T("Van tràn", "Overflow valve");
    detail =
      e.kind === KIND.PUMP
        ? T(`Hút ô SAU (mạng ống, hoặc nước = cửa lấy theo triều), đẩy ô TRƯỚC · tối đa ${PUMP_RATE * 1200} / phút · đang ${Math.round(moved * 1200)} / phút`, `Draws from BEHIND (pipe network, or water = tidal intake), pushes AHEAD · max ${PUMP_RATE * 1200} / min · now ${Math.round(moved * 1200)} / min`)
        : T(`Chỉ cho qua phần mạng sau VƯỢT ${e.p1} % · tối đa ${VALVE_RATE * 1200} / phút · đang ${Math.round(moved * 1200)} / phút`, `Passes only what the back network holds ABOVE ${e.p1} % · max ${VALVE_RATE * 1200} / min · now ${Math.round(moved * 1200)} / min`);
    if (ctl >= 0) detail += ctl ? T(" · mạch: BẬT", " · circuit: ON") : T(" · mạch: TẮT", " · circuit: OFF");
    pill = ctl === 0 ? { t: T("Tắt", "Off"), c: "s0" } : moved > 0 ? { t: T("Đang chảy", "Flowing"), c: "s1" } : { t: T("Chờ", "Idle"), c: "s0" };
    if (e.kind === KIND.VALVE && !e.locked)
      actions = (
        <div className="w-fc__cfg" role="group" aria-label={T("Ngưỡng van", "Valve threshold")}>
          {[20, 50, 80, 90].map((p) => (
            <button key={p} type="button" className={`w-fc__chip ${e.p1 === p ? "is-on" : ""}`} onClick={() => configAt(e.x, e.y, undefined, p)}>
              {p} %
            </button>
          ))}
        </div>
      );
  } else if (e.kind === KIND.SENSOR || e.kind === KIND.GATE) {
    const out = r3?.[0] ?? 0;
    pill = out ? { t: "1", c: "s1" } : { t: "0", c: "s0" };
    if (e.kind === KIND.SENSOR) {
      const q = [T("mức ≥", "level ≥"), T("tồn ≥", "stock ≥"), T("món trên băng ≥", "items on belt ≥"), T("triều ≥", "tide ≥"), T("gom mẻ ≥", "batch ≥")][e.p0] ?? "?";
      name = T("Cảm biến", "Sensor");
      detail = T(`Đọc ô SAU, xuất ra ô TRƯỚC: ${q} ${e.p1}${e.p0 === SENSE.LEVEL ? " %" : ""}${e.p0 === SENSE.BATCH ? " (bật rồi giữ tới khi rỗng)" : ""}`, `Reads the tile BEHIND, outputs AHEAD: ${q} ${e.p1}${e.p0 === SENSE.LEVEL ? " %" : ""}${e.p0 === SENSE.BATCH ? " (latches on until empty)" : ""}`);
      if (!e.locked)
        actions = (
          <div className="w-fc__cfg" role="group" aria-label={T("Ngưỡng", "Threshold")}>
            {(e.p0 === SENSE.LEVEL ? [20, 45, 80, 95] : e.p0 === SENSE.TIDE ? [1, 2, 3] : [1, 4, 8, 12]).map((p) => (
              <button key={p} type="button" className={`w-fc__chip ${e.p1 === p ? "is-on" : ""}`} onClick={() => configAt(e.x, e.y, undefined, p)}>
                {p}
              </button>
            ))}
          </div>
        );
    } else {
      name = `${T("Cổng", "Gate")} ${["AND", "OR", "NOT", "XOR", T("CHỐT", "LATCH"), T("ĐẾM", "COUNT")][e.p0] ?? "?"}`;
      detail = T(
        "Nhận tín hiệu từ ô logic trỏ vào (chốt: trái / sau = đặt, phải = xoá), xuất ra ô trước — điều khiển bơm / van / bộ chia (1 trái · 0 phải) / tay gắp. Mỗi cổng trễ 1 nhịp. C = đổi phép.",
        "Takes signals from logic tiles pointing in (latch: left / back = set, right = reset), outputs ahead — drives pumps / valves / splitters (1 left · 0 right) / inserters. One tick delay per gate. C = next op.",
      );
      if (e.p0 === GATE.COUNT) detail += T(` · xuất 1 mỗi ${e.p1} sườn lên`, ` · outputs 1 every ${e.p1} rising edges`);
    }
  } else if (e.kind === KIND.TUNNEL || e.kind === KIND.BRIDGE) {
    const len = e.p2 ?? 0;
    name = e.kind === KIND.TUNNEL ? T("Miệng hầm", "Tunnel mouth") : T("Miệng cầu", "Bridge head");
    const st0 = useFactory.getState();
    detail = pairTimeHidden(st0.level, st0.mode, st0.predict, !!st0.bench || !!st0.progress[st0.level]?.firstPredict)
      ? T(`${e.p0 === 0 ? "Vào (nhận từ sau và hai bên)" : "Ra"} · tâm cách ${len} ô · thời gian qua cặp: hiện sau khi chạy bàn thử / chấm`, `${e.p0 === 0 ? "Entry (takes items from behind and both sides)" : "Exit"} · centres ${len} apart · time through: shown after the bench / grading`)
      : T(`${e.p0 === 0 ? "Vào (nhận từ sau và hai bên)" : "Ra"} · tâm cách ${len} ô → ${len + 1} ô logic = ${len + 1} s · tối đa 240/phút`, `${e.p0 === 0 ? "Entry (takes items from behind and both sides)" : "Exit"} · centres ${len} apart → ${len + 1} logical tiles = ${len + 1} s · max 240/min`);
  } else if (e.kind === KIND.POLE || e.kind === KIND.GEN) {
    name = e.kind === KIND.POLE ? T("Cột sứ", "Porcelain pole") : e.p0 > 40 ? T("Trạm Gió Vòm", "Dome Wind Station") : T("Guồng Máng", "Flume Wheel");
    const comp = e.comp ?? -1;
    const pw = stats?.power;
    const S = pw && comp >= 0 ? pw[comp * POW_STRIDE] : 0;
    const D = pw && comp >= 0 ? pw[comp * POW_STRIDE + 1] : 0;
    detail = (e.kind === KIND.POLE ? T("Nối cột ≤ 6 ô · cấp máy ≤ 2 ô cùng bậc", "Links poles ≤ 6 · supplies ≤ 2, same step") : `${e.p0} W`) + (comp >= 0 ? ` · ${T("mạng", "grid")} ${comp + 1}: ${S}/${D} W` : T(" · ✕ chưa nối mạng", " · ✕ not linked"));
  } else {
    name = T("Băng tải", "Belt");
    detail = T("1 ô/s · tối đa 240 món/phút", "1 tile/s · up to 240 items/min");
  }
  return (
    <div data-padnav className="w-fc__card w-fc__card--info w-fc__glass" role="dialog" data-nonmodal aria-label={name}>
      <h3>
        {name}
        {pill && <span className={`w-fc__st ${pill.c}`}>{pill.t}</span>}
        <button type="button" onClick={() => useFactory.setState({ selected: null })} aria-label={T("Đóng", "Close")}>
          <X size={16} />
        </button>
      </h3>
      <p>
        {detail}
        {util !== null && !bars && ` · ${T("bận", "busy")} ${Math.round(util * 100)}%`}
      </p>
      {/* mặt nhận / mặt xuất theo màn hình + chú thích dấu cổng — cả trên điện thoại (chơi thử D · bug 8: trước chỉ có ở bảng phím) */}
      {(e.kind === KIND.MACHINE || e.kind === KIND.CHEST || e.kind === KIND.SPLIT) && (
        <p className="w-fc__note w-fc__faces">
          {facingChip(e.kind, e.dir, viewQ, e.p0)[lang]} · {T("trên cảnh: ▲ trắng = mặt xuất, chấm xanh = mặt nhận", "in the scene: white ▲ = output face, green dot = input face")}
        </p>
      )}
      <DiagLine e={e} T={T} />
      {bars && (
        <div className="w-fc__idle" aria-label={T("60 s gần nhất", "Last 60 s")}>
          <span className="b">
            <i className="w" style={{ width: `${bars.w * 100}%` }} />
            <i className="s" style={{ width: `${bars.s * 100}%` }} />
            <i className="f" style={{ width: `${bars.f * 100}%` }} />
            <i className="p" style={{ width: `${bars.p * 100}%` }} />
          </span>
          <small>
            {T("chạy", "run")} {Math.round(bars.w * 100)}% · {T("chờ hàng", "starved")} {Math.round(bars.s * 100)}% · {T("đầy", "full")} {Math.round(bars.f * 100)}% · {T("mất điện", "no power")} {Math.round(bars.p * 100)}%
          </small>
        </div>
      )}
      {actions}
      <GlassOpenButton e={e} T={T} lang={lang} />
      {!e.locked && (
        <div className="w-fc__cardacts">
          {e.kind !== KIND.TUNNEL && e.kind !== KIND.BRIDGE && e.kind !== KIND.POLE && (
            <button type="button" className="w-fc__btn" onClick={() => rotateAt(e.x, e.y)}>
              <RotateCw size={16} /> {T("Xoay", "Rotate")}
            </button>
          )}
          <button
            type="button"
            className="w-fc__btn"
            onClick={() => {
              removeAt([{ x: e.x, y: e.y }]);
              useFactory.setState({ selected: null });
            }}
          >
            <Eraser size={16} /> {T("Gỡ", "Remove")}
          </button>
        </div>
      )}
    </div>
  );
}
