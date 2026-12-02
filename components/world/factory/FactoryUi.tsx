"use client";
/**
 * HUD Quần đảo Mạch Nguồn — bố cục kiểu game (PLAN.md "Giai đoạn 2 — D1"; trước: §3.4 + "Giai đoạn 1 — giao diện"):
 *  trên trái: ← · thẻ màn (số · tên · sao · chế độ) · MỘT dòng mục tiêu (gợi ý / thao tác đang dở thay chỗ khi cần);
 *  trên phải: Khoa học · Menu (Trạm điều hành — mọi bảng phụ trong một tấm phủ có tab biểu tượng) · thanh thế giới mở · lưới điện;
 *  dưới giữa: HOTBAR công cụ (phím số, bánh xe chọn loại); dưới phải: cụm thao tác + nút CHẤM lớn;
 *  thẻ ngữ cảnh NỔI CẠNH công trình đang chọn (điện thoại dọc: tấm dưới); hướng dẫn trong cảnh (ui/Coach) + phản hồi đặt / nối / sai
 *  (ui/WorldMarks). Thẻ dự đoán / kết quả giữ ở giữa trên. Mọi nút ≥ 44 px; Esc / Ⓑ đóng lớp trên cùng.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowRight,
  ChartBar,
  ChevronDown,
  LogOut,
  ClipboardList,
  Eraser,
  Eye,
  FlaskConical,
  Gauge,
  GraduationCap,
  Keyboard,
  Layers,
  LayoutGrid,
  Lightbulb,
  Map as MapIcon,
  Maximize2,
  Pause,
  Play,
  Presentation,
  Redo2,
  RotateCw,
  Star,
  Store,
  TimerReset,
  Undo2,
  Users,
  X,
  Zap,
} from "lucide-react";
import { GATE, INS, INS_REACH, ITEM, ITEMS, KIND, LAUNCH_SPEC, POWER_Q, PUMP_RATE, RECIPES, REASON, SENSE, SPLIT_MODE, VALVE_RATE, launchRate, recipePerMin, type Dir } from "@/lib/world/factory/defs";
import { LAUNCH_FRAME, MISS } from "@/lib/world/factory/rs5";
import { RS3_STAT_STRIDE } from "@/lib/world/factory/rs3";
import { TeacherPanel } from "./TeacherPanel";
import { CHALLENGES, LEVEL_BY_ID, fmla, specText, toolCmd, type Question, type ToolId } from "@/lib/world/factory/levels";
import { gradeKey, officialStatus } from "@/lib/world/factory/grading";
import { AXES, AXIS_ORDER, ORDER, axisValue, isLevel2, pairTimeHidden, variantViable, type AxisKey, type Level2 } from "@/lib/world/factory/levels2";
import { fedFrom, outIssue, type OutIssue } from "@/lib/world/factory/diag";
import { bargeNames, dockEntry, dockFacesOk, reachFrom } from "@/lib/world/factory/waterDiag";
import { ARROWS, facingChip, screenDir } from "@/lib/world/factory/facing";
import { INS_STAT_STRIDE, MACH_STAT_STRIDE, POW_STRIDE, SINK_STAT_STRIDE } from "@/lib/world/factory/host";
import { sfx } from "@/lib/world/sfx";
import { lastDevice, onDeviceChange } from "@/lib/world/prefs";
import { useLang, useWorld } from "../store";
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
  sitesNow,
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
import { qolToast, useNotes } from "../ui/notes";
import { COOP_COLORS, coopCaps, coopLive, useCoop } from "./coop";
import { useParty } from "../party/party";
import { GlassOpenButton, SciencePanels, ScienceButton } from "./science/ScienceHud";
import { useSci } from "./science/scienceStore";
import { onNet } from "../net";
import "./factory.css";
// sandbox thế giới mở (Giai đoạn 2 — A2)
import { WORLD_ID } from "@/lib/world/factory/world/runtime";
import { toolCfgOf, type ToolCfg } from "@/lib/world/factory/world/spec";
import { BoardPanel, MapPanel, SandboxBar, SandboxPanels } from "./sandbox/SandboxHud";
import { B1Alerts, B1Panel } from "./sandbox/B1Hud";
import { useSandbox } from "./sandbox/sandboxState";
import { ScienceHub } from "./science/ScienceHub";
// D1 · bố cục game: hotbar, tấm phủ Trạm điều hành, hướng dẫn trong cảnh, phản hồi bám cảnh
import { Hotbar, type Slot } from "./ui/Hotbar";
import { TOOL_META } from "./ui/toolMeta";
import { SITE_NAMES, lowerFirst, sinkName, sitesOf, toolName, type SinkSite } from "@/lib/world/factory/toolNames";
import { usePtr } from "./ui/coarse";
import { Terminal, type TermDef } from "./ui/Terminal";
import { closeTerm, openTerm, toggleTerm, useTermTab } from "./ui/termStore";
import { Coach, TutorialList } from "./ui/Coach";
import { useCoach } from "./ui/coachStore";
import { WorldMarks } from "./ui/WorldMarks";
import { QuestCard, optNum } from "./ui/QuestCard";
import { DeepCard, DeepChip, useDeepUi } from "./ui/DeepCard";
import { LevelMap } from "./ui/LevelMap";
import { CountUp, PopStars, useCine } from "./ui/juice";
import { CineStrip, MilestoneBanner, OutputCounter, UnlockCard, useUnlockGlow } from "./ui/FunHud";
import { emitFactoryEvent, useFactoryOutput } from "./factoryEvents";
import { safeInsets, tileCenter } from "./ui/anchor";
import { encodeReport, makeReport } from "@/lib/world/factory/teacher";
import "./ui/gameui.css";
import "./ui/ui2.css";
import "./ui/ui3.css";
import "./ui/ui4.css";
import "./ui/ui5.css";
import "./ui/ui6.css";
import "./ui/ui7.css";
import "./ui/ui8.css";
import { TurnButton } from "./ui/TurnButton";
import { LaneTabs, useLaneHost, useLaneSlot } from "./ui/Lane";

type Tx = (vi: string, en: string) => string;
type Lang = "vi" | "en";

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
  // B4 · đường thuỷ
  { id: "water", tools: ["lane", "oneway", "dockLoad", "dockUnload", "barge"], vi: "Sà lan", en: "Barges" },
  { id: "signal", tools: ["signal", "chain"], vi: "Tín hiệu", en: "Signals" },
  // B5 · Trạm Kinh Tuyến
  { id: "launch", tools: ["launch", "launchBig", "catch"], vi: "Phóng", en: "Launch" },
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

/** băng rôn chương của thế giới (AreaTitle .w-chap — vài giây khi vào nhà máy) đang hiện: thẻ dự đoán đợi nó tắt rồi mới trượt
 *  vào (UI lượt 4 — trước: hai tấm lớn chồng nhau ngay khi vào màn, "Chạm để bỏ qua" đè đầu thẻ dự đoán) */
function useChapterBanner(): boolean {
  const [on, setOn] = useState(() => typeof document !== "undefined" && !!document.querySelector(".w-chap"));
  useEffect(() => {
    const id = window.setInterval(() => setOn(!!document.querySelector(".w-chap")), 200);
    return () => window.clearInterval(id);
  }, []);
  return on;
}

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
  // Trạm điều hành (tấm phủ D1) đang mở thì vào nó trước
  for (const sel of [".w-lm", ".w-term", ".w-fc__card--res", ".w-fc__card--q", ".w-fc__card--info", ".w-fc__top"]) {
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
  // dùng chuột: "Chạm" / "Tap" → "Nhấp" / "Click" ở MỌI chữ của HUD (toolNames.byPointer — chơi thử mù đợt 5)
  const P = usePtr();
  const T: Tx = (a, b) => P(vi ? a : b);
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
  // UI lượt 3: thiết bị đang dùng → <html data-input> (CSS vẽ vòng tiêu điểm cho tay cầm cả khi trình duyệt không coi tiêu điểm
  // bằng mã là :focus-visible — tay cầm không phải bàn phím)
  useEffect(() => {
    const root = document.documentElement;
    const set = (d: string) => {
      root.dataset.input = d;
    };
    set(lastDevice());
    const off = onDeviceChange(set);
    return () => {
      off();
      delete root.dataset.input;
    };
  }, []);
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
  const bench = useFactory((s) => s.bench);
  const hintText = useFactory((s) => s.hintText);
  const dirNow = useFactory((s) => s.dir);
  const viewQ = useFactory((s) => s.viewQ);
  const variantRs1 = useFactory((s) => s.variant) && !l2Of(level);
  const [picker, setPicker] = useState(false);
  // bản đồ chọn màn đóng có hoạt ảnh ra (dur-3) rồi mới bỏ khỏi DOM; mở lại giữa chừng = huỷ đóng
  const [pickerOut, setPickerOut] = useState(false);
  const pickerT = useRef(0);
  // UI lượt 4: khe thông tin của điện thoại ngang (ui/Lane) + chờ băng rôn chương của thế giới tắt rồi mới mở thẻ dự đoán
  const fcRef = useRef<HTMLDivElement>(null);
  useLaneHost(fcRef);
  const chapter = useChapterBanner();
  const closePicker = useCallback(() => {
    window.clearTimeout(pickerT.current);
    setPickerOut(true);
    pickerT.current = window.setTimeout(
      () => {
        setPicker(false);
        setPickerOut(false);
      },
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200,
    );
  }, []);
  const openPicker = () => {
    window.clearTimeout(pickerT.current);
    setPickerOut(false);
    setPicker(true);
  };
  /** nhóm đang mở bánh xe chọn loại */
  const [sub, setSub] = useState<string | null>(null);
  // dòng mục tiêu thu gọn được (điện thoại: tự thu một dòng khi cầm công cụ xây — chơi thử D); gợi ý mới → mở
  const [goalOpen, setGoalOpen] = useState(true);
  useEffect(() => {
    if (compact && tool !== "view") setGoalOpen(false);
  }, [compact, tool]);
  // gợi ý MỚI (vừa bật / đổi sang lời chẩn đoán khác) → mở. Chơi thử mù đợt 5: (1) lời chẩn đoán vừa HẾT vì người chơi sửa xong → không
  // bung khối gợi ý chung 5–6 dòng che nửa cảnh (màn 27); (2) điện thoại đang cầm công cụ xây + lời chẩn đoán có câu ngắn → giữ một hàng
  // (câu ngắn đã nói ý chính, ▾ mở đủ lời)
  const hintWas = useRef(false);
  useEffect(() => {
    if (hint && (!hintWas.current || hintText)) setGoalOpen(!(compact && tool !== "view" && hintText?.short));
    hintWas.current = hint;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ phản ứng khi gợi ý đổi, không khi đổi công cụ
  }, [hint, hintText]);
  // đóng thẻ kết quả về lại xây (điện thoại, đang cầm công cụ): dòng mục tiêu về một hàng như lúc trước khi chấm
  useEffect(() => {
    if (phase === "build" && compact && tool !== "view") setGoalOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ khi đổi pha
  }, [phase]);
  const term = useTermTab();
  const narrow = useNarrow();
  const bp = useFactory((s) => s.bp);
  const coopStatus = useCoop((s) => s.status);
  const sbStats = useSandbox((s) => s.stats);
  const spec = specOf(level);
  const l2 = isLevel2(spec) ? spec : null;
  const slots = useSlots();
  const [lastOf, setLastOf] = useState<Record<string, Tool>>({});
  // Lượt Vui: cinematic hoàn thành màn (thẻ kết quả thu thành dải nhỏ tới cine-end) + công cụ mới mở
  const cine = useCine();
  const unlock = useUnlockGlow();

  // Esc đóng ĐÚNG MỘT lớp (trước: đóng danh sách màn cũng tắt luôn thẻ dự đoán — chơi thử C · B6)
  useEscLayer(picker || sub !== null || selected !== null || !!pairStart || !!bp, () => {
    if (pairStart) return useFactory.setState({ pairStart: null });
    if (bp) return bpMode(null);
    if (picker) return closePicker();
    if (sub !== null) return setSub(null);
    useFactory.setState({ selected: null });
  });
  // thẻ dự đoán: Esc chỉ THU GỌN thành chip "Dự đoán" trên dòng mục tiêu (mở lại được), không bỏ qua
  useEscLayer(predictOpen && !!spec?.predict && phase === "build" && mode === "main" && !picker, () => useFactory.setState({ predictOpen: false }));
  // thẻ Bài Sâu: vào chế độ sâu = mở thẻ; Esc thu gọn thành chip (xây tiếp được)
  const deepMin = useDeepUi((s) => s.min);
  useEffect(() => {
    if (mode === "deep") useDeepUi.setState({ min: false });
  }, [mode, level]);
  useEscLayer(mode === "deep" && !deepMin && phase === "build" && !!l2Of(level) && !picker, () => useDeepUi.setState({ min: true }));

  // DEV: móc cho script kiểm thử trình duyệt
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as Record<string, unknown>).__factory = { useFactory, live, loadLevel, startMeasure, cancelMeasure, choosePredict, runVariant, issue, requestCheck, setMode, runBench, runDeep, answerWhy, useCoop, coopLive, coopStart, bpMode, bpSaveSel, openTerm, closeTerm, coach: useCoach, sci: useSci, useSandbox, emit: emitFactoryEvent, out: useFactoryOutput, specOf, ORDER, WORLD_ID, setLang: (l: Lang) => useWorld.setState({ lang: l }), tileCenter, toast: qolToast, notes: useNotes, teacher: { makeReport, encodeReport } };
  }, []);

  const pickTool = useCallback(
    (t: Tool, showSub = false) => {
      useFactory.setState({ tool: t, tapStart: null, selected: null, pairStart: null });
      const g = slots.find((s) => s.tools.includes(t));
      if (g) setLastOf((m) => ({ ...m, [g.id]: t }));
      // nhóm nhiều loại: mở bánh xe NGAY khi chọn (chơi thử C — tay lọc bị giấu); cấu hình bộ chia / tay lọc hiện ở dải riêng
      if (showSub) setSub(g && g.tools.length > 1 ? g.id : null);
    },
    [slots],
  );

  // phím: 1–9 nhóm công cụ (bấm lại = đổi loại) / X gỡ · R xoay · Space dừng (tay cầm Ⓐ: đặt) · Enter chấm · V quan sát
  // (tắt → dòng hàng → điện) · E / Q đổi công cụ (tay cầm D↑ / D→) · B / ? Trạm điều hành · Esc thôi xây · Ctrl+Z / Ctrl+Y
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
        toggleTerm("keys");
      } else if (k === "b") {
        // Trạm điều hành: mở tab dùng gần nhất / đóng
        if (!e.repeat) toggleTerm();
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
      else if (k === "g" || k === "z") {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lastOf đọc qua closure mới mỗi lần slots đổi là đủ
  }, [slots]);

  const myStars = spec ? (stars[spec.id] ?? 0) : 0;
  const answered = spec?.predict?.options.find((o) => o.id === predict);
  const sel = selected !== null ? live.byId.get(selected) : undefined;
  const isPair = tool === "tunnel" || tool === "bridge";
  const goalText = hint
    ? null
    : pairStart
      ? T("Miệng vào đã sáng. Chạm miệng ra xanh cùng hàng / cột · chạm lại để huỷ", "Entry chosen (lit tile) — tap a green exit in the same row / column · tap again = cancel")
      : isPair
        ? T("Chạm MIỆNG VÀO nơi băng tới, rồi chạm ô ra", "Tap the ENTRY tile (where the belt arrives), then the exit")
        : tapStart
          ? // đang cầm Ống / Luồng thì gọi đúng tên (chơi thử mù đợt 3, màn 13: cầm Ống mà chữ bảo "nối băng")
            tool === "pipe"
            ? T("Chạm ô cuối để nối ống (chạm lại ô đầu = 1 ô)", "Tap the end tile to lay the pipe (tap the start again = 1 tile)")
            : tool === "lane" || tool === "oneway"
              ? T("Chạm ô cuối để vạch luồng (chạm lại ô đầu = 1 ô)", "Tap the end tile to mark the lane (tap the start again = 1 tile)")
              : T("Chạm ô cuối để nối băng (chạm lại ô đầu = 1 ô)", "Tap the end tile to lay the belt (tap the start again = 1 tile)")
          : P(
              mode === "deep" && l2
                ? l2.deep.label[lang] + " · " + l2.deep.goal[lang]
                : mode === "variant" && l2
                  ? l2.variant2.desc[lang]
                  : ((spec && specText(spec, variantRs1).goal[lang]) ?? ""),
            );
  const cfg = toolCfgOf(spec);
  const gridLevel = !!(cfg && (cfg.gridPower || cfg.tools.includes("pole")));
  const obsLabel = power ? T("Điện", "Power") : overlay ? T("Dòng", "Flow") : T("Quan sát", "View");
  const isWorld = level === WORLD_ID;
  const openOffers = sbStats ? sbStats.active.filter((a) => a.state === "open").length : 0;
  const b1 = sbStats?.b1;
  const b1Up = b1 ? b1.alerts.filter((a) => a.seat === 1 && a.eta > b1.t && a.kind !== "tender").length : 0;
  // cấu hình theo công cụ đang cầm (bộ chia nhiều chế độ / tay lọc): dải nhỏ trên hotbar, chỉ khi cầm
  const showCfg = phase === "build" && !sel && (tool === "filterInserter" || (tool === "split" && (cfg?.splitModes.length ?? 1) > 1));

  const termTabs: TermDef[] = [
    { id: "sci", icon: <FlaskConical size={19} />, label: T("Khoa học", "Science"), render: () => <ScienceHub lang={lang} onClose={closeTerm} /> },
    ...(isWorld
      ? ([
          { id: "map", icon: <MapIcon size={19} />, label: T("Bản đồ", "Map"), render: () => <MapPanel T={T} lang={lang} /> },
          { id: "board", icon: <ClipboardList size={19} />, label: T("Hợp đồng", "Contracts"), badge: openOffers, render: () => <BoardPanel T={T} lang={lang} /> },
          ...(b1 ? [{ id: "b1", icon: <Store size={19} />, label: T("Tình hình", "Situation"), badge: b1Up, render: () => <B1Panel T={T} lang={lang} /> }] : []),
        ] as TermDef[])
      : []),
    { id: "coop", icon: <Users size={19} />, label: T("Cùng xây", "Co-op"), badge: coopStatus !== "off" ? 1 : 0, render: () => <CoopPanel T={T} onClose={closeTerm} /> },
    { id: "bp", icon: <Layers size={19} />, label: T("Bản thiết kế", "Blueprints"), render: () => <BpPanel T={T} onClose={closeTerm} /> },
    { id: "keys", icon: <Keyboard size={19} />, label: T("Phím tắt", "Controls"), render: () => <FactoryHelp T={T} gridLevel={gridLevel} /> },
    { id: "tut", icon: <GraduationCap size={19} />, label: T("Hướng dẫn", "Tutorials"), render: () => <TutorialList lang={lang} /> },
    { id: "class", icon: <Presentation size={19} />, label: T("Lớp học", "Class"), render: () => <TeacherPanel lang={lang} onClose={closeTerm} /> },
  ];

  return (
    <div ref={fcRef} className={`w-fc ${term ? "has-term" : ""}`}>
      {/* data-padnav: tay cầm D↓ đưa tiêu điểm vào hàng nút trên / thẻ đang mở (padFocusCard) */}
      <div className="w-fc__top" data-padnav data-label-avoid>
        <div className="w-fc__row">
          <button type="button" className="w-fc__icon w-fc__glass" onClick={onExit} aria-label={T("Về Quảng trường", "Back to the plaza")} title={T("Về Quảng trường", "Back to the plaza")}>
            {/* biểu tượng CỬA RA, không phải "‹" — đứng cạnh thẻ màn, "‹" bị hiểu là "về chọn màn" rồi rời nhà máy luôn (chơi thử mù đợt 3) */}
            <LogOut size={19} style={{ transform: "scaleX(-1)" }} />
          </button>
          <button type="button" className="w-fc__lvl w-fc__glass" onClick={() => (picker && !pickerOut ? closePicker() : openPicker())} aria-expanded={picker} title={T("Chọn màn", "Choose a level")}>
            <b className="w-fc__lvlno">{spec?.n ? String(spec.n).padStart(2, "0") : "∞"}</b>
            <span className="n">{spec ? spec.name[lang] : T("Thử tải", "Stress test")}</span>
            {mode !== "main" && <span className={`w-fc__mode m-${mode}`}>{mode === "deep" ? T("sâu", "deep") : T("biến thể", "variant")}</span>}
            {!!spec?.n && !narrow && <Stars n={myStars} />}
            {/* dấu mở bảng chọn màn — trước thẻ màn trông như nhãn tĩnh, người chơi không biết chạm vào để đổi màn */}
            <ChevronDown className="w-fc__lvlcaret" size={14} aria-hidden />
          </button>
        </div>
        {/* điện thoại dọc: thanh thế giới mở dưới thẻ màn (trên phải đã có nút hệ thống của thế giới) — CSS chọn chỗ hiện */}
        {isWorld && (
          <div className="w-fc__sbtop">
            <SandboxBar T={T} lang={lang} />
          </div>
        )}
        {bp && <BpHint T={T} />}
        {spec && (
            <div className={`w-fc__goal w-fc__glass ${goalOpen ? "" : "is-min"} ${hint ? "is-hint" : ""}`}>
              <button type="button" className="w-fc__goaltog" onClick={() => setGoalOpen((o) => !o)} aria-expanded={goalOpen} aria-label={goalOpen ? T("Thu gọn mục tiêu", "Collapse the goal") : T("Mở mục tiêu", "Expand the goal")}>
                {goalOpen ? "▴" : "▾"}
              </button>
              <span className="w-fc__goaltxt" onClick={() => !goalOpen && setGoalOpen(true)}>
                <i className="w-fc__goalmark" aria-hidden>
                  {hint ? <Lightbulb size={13} /> : "◆"}
                </i>
                {/* dòng thu một hàng (điện thoại ngang): câu NGẮN nói ý chính thay vì cắt "…" lời chẩn đoán dài (chơi thử mù đợt 4,
                    màn 23) — mở ▾ hiện đủ lời */}
                {hint ? P(((!goalOpen && hintText?.short) || hintText || specText(spec, variantRs1).hint)[lang]) : goalText}
              </span>
              {answered && !predictOpen && mode === "main" && (
                <button
                  type="button"
                  className="w-fc__predchip"
                  disabled={!!bench || phase !== "build"}
                  onClick={() => useFactory.setState({ predictOpen: true })}
                  title={bench ? T("Đã chạy bàn thử, khoá dự đoán", "Bench already run — prediction locked") : T("Đổi dự đoán", "Change prediction")}
                >
                  {T("Dự đoán", "You guessed")}: <b>{optNum(answered.label, lang)}</b>
                </button>
              )}
              {variantRs1 && (
                <span className="w-fc__predchip is-open">
                  {T("Biến thể ★3", "In the ★3 variant")}: {spec.variant?.label[lang]}{" "}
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
              {l2 && mode === "deep" && deepMin && phase === "build" && l2.deep.kind !== "play" && <DeepChip spec={l2} T={T} />}
              {phase === "build" && tool !== "view" && tool !== "remove" && tool !== "pole" && tool !== "wind" && tool !== "wheel" && !isPair && (
                <span className="w-fc__predchip w-fc__facing" title={T("Đang giữ hướng đặt (mũi tên theo màn hình) — R để xoay", "Remembered placement direction (arrows as on screen) — R to rotate")}>
                  {T("Hướng", "Direction")}: <b>{facingOf(tool, dirNow, viewQ)[lang]}</b>
                  <kbd className="w-kbd"> · R</kbd>
                </span>
              )}
            </div>
        )}
      </div>
      {picker && <LevelMap T={T} lang={lang} out={pickerOut} onClose={closePicker} />}

      {/* trên phải: hệ thống (Khoa học · Trạm điều hành) + trạng thái thế giới mở + lưới điện */}
      <div className="w-fc__tr" data-label-avoid>
        <div className="w-fc__row w-fc__sys">
          <ScienceButton T={T} />
          <button
            type="button"
            data-tut="menu"
            className={`w-fc__icon w-fc__glass ${term && term !== "sci" ? "is-coop" : ""} ${coopStatus !== "off" ? "is-live" : ""}`}
            onClick={() => toggleTerm(term === "sci" ? "keys" : undefined)}
            aria-expanded={!!term}
            aria-label={T("Trạm điều hành: cùng xây, bản thiết kế, phím tắt, hướng dẫn, lớp học (B)", "Control deck: co-op, blueprints, controls, tutorials, class (B)")}
            title={T("Trạm điều hành (B)", "Control deck (B)")}
          >
            <LayoutGrid size={18} />
          </button>
        </div>
        <OutputCounter T={T} lang={lang} />
        {isWorld && <SandboxBar T={T} lang={lang} />}
        {power && gridLevel && <PowerPanel T={T} />}
        {/* UI lượt 3: cảnh báo B1 trong cột (máy tính) — không còn đè bảng lưới điện; điện thoại: bản ở SandboxPanels */}
        {isWorld && <B1Alerts T={T} lang={lang} />}
      </div>

      <SandboxPanels T={T} lang={lang} />

      {spec?.predict && predictOpen && phase === "build" && !picker && mode === "main" && !chapter && (
        <QuestCard
          key={spec.id}
          title={T("Dự đoán trước khi chấm", "Predict before you measure")}
          q={spec.predict}
          lang={lang}
          cur={predict}
          levelNo={spec.n}
          onPick={(id) => choosePredict(id)}
          onLater={() => useFactory.setState({ predictOpen: false })}
          T={T}
        />
      )}
      {l2 && mode === "deep" && phase === "build" && l2.deep.kind !== "play" && !deepMin && !picker && <DeepCard key={l2.id} spec={l2} T={T} lang={lang} />}

      {phase === "result" &&
        (cine.active ? (
          <CineStrip n={l2 ? stars2(useFactory.getState().progress[l2.id]) : (useFactory.getState().result?.stars ?? 0)} lit={cine.lit} T={T} />
        ) : l2 ? (
          <ResultCard2 spec={l2} T={T} lang={lang} played={cine.played} />
        ) : (
          <ResultCard T={T} lang={lang} played={cine.played} />
        ))}
      <MilestoneBanner T={T} lang={lang} />
      {phase === "build" && !picker && !(spec?.predict && predictOpen && mode === "main") && !(l2 && mode === "deep" && !deepMin && l2.deep.kind !== "play") && (
        <UnlockCard
          tools={unlock.fresh}
          T={T}
          lang={lang}
          onTry={(t) => {
            pickTool(t, true);
            unlock.dismiss();
            sfx.click();
          }}
          onClose={unlock.dismiss}
        />
      )}
      {sel && phase === "build" && <InfoCard key={sel.id} id={sel.id} T={T} lang={lang} />}
      {!sel && phase === "build" && tool === "view" && <HoverDiag T={T} />}
      <SciencePanels lang={lang} />
      <WorldMarks />

      {/* màn cảm ứng, cầm công cụ có hướng: nút xoay TRƯỚC khi đặt (cạnh cụm thao tác) */}
      <TurnButton T={T} />
      {/* dưới phải: cụm thao tác + CHẤM */}
      <div className="w-fc__acts" role="group" aria-label={T("Thao tác", "Actions")} data-label-avoid>
        <button type="button" className="w-fc__btn" onClick={undo} disabled={!canUndo} aria-label={T("Hoàn tác", "Undo")} title={`${T("Hoàn tác", "Undo")} (Ctrl+Z)`}>
          <Undo2 size={18} />
        </button>
        {!compact && (
          <button type="button" className="w-fc__btn" onClick={redo} disabled={!canRedo} aria-label={T("Làm lại", "Redo")} title={`${T("Làm lại", "Redo")} (Ctrl+Y)`}>
            <Redo2 size={18} />
          </button>
        )}
        <button type="button" className="w-fc__btn w-fc__btn--lbl" onClick={() => rotateKey()} aria-label={T("Xoay hướng đặt", "Rotate placement")} title={T("Xoay hướng đặt / công trình tại con trỏ (R)", "Rotate placement / the structure under the cursor (R)")}>
          <RotateCw size={18} />
          <span>{T("Xoay", "Rotate")}</span>
        </button>
        <button type="button" className="w-fc__btn" onClick={overviewCam} aria-label={T("Toàn cảnh", "Overview")} title={T("Toàn cảnh: xem cả bản đồ (giữ công cụ đang cầm)", "Overview: see the whole map (keeps your tool)")}>
          <Maximize2 size={18} />
        </button>
        <button
          type="button"
          data-tut="layer"
          className={`w-fc__btn ${overlay || power ? "is-on" : ""}`}
          onClick={() => {
            if (!overlay && !power) useFactory.setState({ overlay: true });
            else if (overlay && gridLevel) useFactory.setState({ overlay: false, power: true });
            else useFactory.setState({ overlay: false, power: false });
          }}
          aria-pressed={overlay || power}
          aria-label={`${T("Lớp quan sát", "View layer")}: ${obsLabel}`}
          title={`${T("Lớp quan sát: tắt → dòng hàng", "View: off → flow")}${gridLevel ? T(" → điện", " → power") : ""} (V)`}
        >
          {power ? <Zap size={18} /> : <Eye size={18} />}
        </button>
        <button type="button" className="w-fc__btn" onClick={restartRun} disabled={phase === "measure"} aria-label={T("Chạy lại từ đầu", "Restart the run")} title={T("Chạy lại từ đầu: giữ bố cục, dọn hàng tắc (T)", "Restart: keep the layout, clear jammed items (T)")}>
          <TimerReset size={18} />
        </button>
        <button type="button" className="w-fc__btn" onClick={() => setSpeed(!paused)} disabled={phase === "measure"} aria-label={paused ? T("Chạy", "Run") : T("Tạm dừng", "Pause")} title={`${paused ? T("Chạy", "Run") : T("Tạm dừng", "Pause")} (Space)`}>
          {paused ? <Play size={18} fill="currentColor" /> : <Pause size={18} />}
        </button>
        {!!spec?.n && (
          <button
            type="button"
            data-tut="grade"
            className={`w-fc__btn w-fc__btn--go ${phase === "measure" ? "is-run" : ""}`}
            style={phase === "measure" ? ({ "--p": `${Math.round((jobP ?? measureP) * 100)}%` } as CSSProperties) : undefined}
            onClick={() => (phase === "measure" ? cancelMeasure() : startMeasure())}
            aria-label={phase === "measure" ? T("Huỷ chấm", "Cancel grading") : undefined}
            title={phase === "measure" ? (jobP !== null ? T("Ước tính theo lượt trước — bấm để huỷ", "Estimated from your last run — click to cancel") : T("Bấm để huỷ", "Click to cancel")) : undefined}
          >
            {phase === "measure" ? <X size={16} /> : <Gauge size={20} />}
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

      {/* dưới giữa: hotbar + dải cấu hình của công cụ đang cầm */}
      <div className="w-fc__dock" data-label-avoid>
        {showCfg && <SubBar T={T} lang={lang} spec={cfg} />}
        <Hotbar
          slots={slots}
          tool={tool}
          current={(slot) => (slot.tools.includes(tool) ? tool : lastIn(slot, lastOf))}
          wheel={phase === "build" && !sel ? sub : null}
          setWheel={setSub}
          lang={lang}
          glow={unlock.fresh}
          label={T("Công cụ", "Tools")}
          onPick={(t) => {
            pickTool(t);
            sfx.click();
          }}
          onSlot={(slot) => {
            const active = slot.tools.includes(tool);
            const cur = active ? tool : lastIn(slot, lastOf);
            const multi = slot.tools.length > 1;
            if (active && multi) setSub((v) => (v === slot.id ? null : slot.id));
            else if (active && cur !== "view") {
              useFactory.setState({ tool: "view", tapStart: null, selected: null, pairStart: null });
              setSub(null);
              // báo rõ (chơi thử B: công cụ "tự" đổi sang Xem, lần kéo sau thành kéo máy quay)
              qolToast(T("Đã cất công cụ — kéo để di chuyển bản đồ", "Tool put away — now in View (drag = move the map)"), { key: "factory-view", ms: 1800 });
            } else pickTool(cur, true);
            sfx.click();
          }}
        />
      </div>

      <Terminal tabs={termTabs} title={T("Trạm điều hành", "Control deck")} />
      <LaneTabs lang={lang} />
      <Coach lang={lang} />
    </div>
  );
}

/** tab "Phím tắt" của Trạm điều hành: phím / chuột / chạm / tay cầm theo nhóm việc (trước: một danh sách dài trong bảng nổi) */
function FactoryHelp({ T, gridLevel }: { T: Tx; gridLevel: boolean }) {
  const groups: { h: string; rows: [string, string][] }[] = [
    {
      h: T("Xây", "Build"),
      rows: [
        ["1–9", T("chọn công cụ · bấm lại để đổi loại", "pick a tool · press again for the next variant")],
        ["E / Q", T("công cụ kế / trước", "next / previous tool")],
        ["R · F", T("xoay 90° · lật 180° (tay gắp: đảo lấy ⇄ thả)", "rotate 90° · flip 180° (inserter: swap pick ⇄ drop)")],
        ["C", T("đổi chế độ bộ chia / món tay lọc gắp", "cycle splitter mode / filter item")],
        [T("Kéo", "Drag"), T("kéo để rải băng", "lay belts along the stroke")],
        [T("Chuột phải", "Right-click"), T("gỡ ngay (Ctrl+Z hoàn tác)", "remove at once (Ctrl+Z to undo)")],
        ["X", T("công cụ Gỡ", "Remove tool")],
      ],
    },
    {
      h: T("Quan sát", "Inspect"),
      rows: [
        ["V", gridLevel ? T("lớp: tắt → dòng hàng → điện", "layer: off → flow → power") : T("lớp dòng hàng", "flow layer")],
        [T("Trỏ chuột", "Hover"), T("xem lý do ô dừng (đầu băng đỏ = cụt)", "why a tile idles (red belt end = dead end)")],
        ["Space", T("tạm dừng / chạy", "pause / run")],
        ["T", T("chạy lại từ đầu, dọn hàng tắc", "restart, clear jams")],
      ],
    },
    {
      h: T("Chung", "General"),
      rows: [
        ["Enter", T("chấm bố cục", "grade the layout")],
        ["Ctrl+Z / Y", T("hoàn tác / làm lại", "undo / redo")],
        ["B", T("mở / đóng Trạm điều hành", "open / close the control deck")],
        ["Esc", T("cất công cụ · đóng lớp", "put the tool away · close one layer")],
      ],
    },
    {
      h: T("Cảm ứng · tay cầm", "Touch · gamepad"),
      rows: [
        [T("Chạm", "Tap"), T("đặt / chọn · chạm hai ô để nối băng", "place / select · tap two tiles to lay a belt")],
        [T("Giữ ô công cụ", "Hold a tool"), T("mở bánh xe chọn loại", "open the variant wheel")],
        [T("Chụm", "Pinch"), T("thu phóng", "zoom")],
        ["Ⓐ · Ⓑ", T("đặt · đóng lớp", "place · close a layer")],
      ],
    },
  ];
  return (
    <div className="w-keys">
      {groups.map((g) => (
        <section key={g.h}>
          <h5>{g.h}</h5>
          <dl className="w-fc__keys">
            {g.rows.map(([k, v]) => (
              <div key={k}>
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p className="w-fc__muted">{T("▲ trắng = mặt xuất · chấm xanh = mặt nhận. Miệng hầm / cầu nhận hàng từ sau và hai bên.", "On structures: white ▲ = output face · green dot = input face. Tunnel / bridge entries take items from behind and both sides.")}</p>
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
  if (st === "none") return <span className="w-fc__off is-prov" title={T("Kết quả trên máy này — chờ máy chủ xác nhận", "Computed on your device — not confirmed by the server")}>{T("Tạm tính", "Provisional")}</span>;
  if (st === "pending") return <span className="w-fc__off is-wait">{T("Máy chủ đang chấm…", "Server grading…")}</span>;
  if (st === "err") return <span className="w-fc__off is-prov">{T("Tạm tính (máy chủ lỗi)", "Provisional (server error)")}</span>;
  if (st === "differs")
    return (
      <span className="w-fc__off is-warn" title={T("Máy chủ chấm lại từ đầu, ra số đo khác. Có thể máy chủ đang chạy bản cũ. Đây là kết quả trên máy này.", "The server cold-ran the same layout but measured differently — usually an outdated server. The result shown is your device's.")}>
        {T("Tạm tính · máy chủ đo khác", "Provisional · server differs")}
      </span>
    );
  return (
    <span className="w-fc__off is-ok" title={T("Máy chủ chấm lại từ đầu bằng cùng hàm, ra cùng số đo", "The server cold-ran the layout with the same grader — same numbers")}>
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
    <div className="w-fc__panel w-fc__glass" role="dialog" aria-label={T("Cùng xây", "Build together")}>
      <h4>
        <Users size={15} /> {T("Cùng xây", "Build together")}
        <button type="button" onClick={onClose} aria-label={T("Đóng", "Close")}>
          <X size={15} />
        </button>
      </h4>
      {st.status === "off" ? (
        !caps ? (
          <p className="w-fc__muted">{T("Máy chủ chưa hỗ trợ hoặc đang ngoại tuyến — vẫn chơi một mình được.", "The server doesn't support it (or you're offline) — solo play works as usual.")}</p>
        ) : (
          <>
            <p className="w-fc__muted">{T("2–6 người chơi chung bản đồ. Máy chủ mô phỏng và xác nhận mọi thao tác.", "2–6 players on one map. The server runs the simulation and confirms every action.")}</p>
            <div className="w-fc__prow">
              <button type="button" className="w-fc__pbtn" disabled={!ok} onClick={() => coopStart("new")}>
                {T("Lập phòng", "New room")}
              </button>
              {party?.pid && (
                <button type="button" className="w-fc__pbtn" disabled={!ok} onClick={() => coopStart("party")}>
                  {T("Phòng tổ đội", "Party room")}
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
            {st.desync > 0 && T(` · tự sửa ${st.desync} lần`, ` · resynced ${st.desync}`)}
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
              <button type="button" onClick={() => void navigator.clipboard?.writeText(e.s)} title={T("Chép mã MN1", "Copy MN1 string")}>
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
        <input className="w-fc__code w-fc__code--wide" value={paste} onChange={(e) => setPaste(e.target.value.slice(0, 600000))} placeholder="MN1.…" spellCheck={false} aria-label={T("Dán mã bản thiết kế", "Paste a blueprint string")} />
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
            title={T("Gỡ công trình tự xây (giữ công trình khoá) — bấm lại để xác nhận", "Remove all your structures (locked ones stay) — press again to confirm")}
          >
            {sure ? T("Bấm lại để xác nhận xoá", "Sure? Press again to clear") : T("Bố cục trống", "Clear layout")}
          </button>
        )}
      </div>
      <p className="w-fc__muted">{coop ? T("Máy chủ lưu phòng chung (nhật ký + ảnh chụp).", "The shared room is saved by the server (log + snapshots).") : savedAt ? T("Đã lưu trên máy này.", "Auto-saved on this device.") : T("Tự lưu trên máy này khi xây.", "Auto-saves on this device as you build.")}</p>
    </div>
  );
}
function BpHint({ T }: { T: Tx }) {
  const bp = useFactory((s) => s.bp);
  const sel = useFactory((s) => s.bpSel);
  return (
    <div className="w-fc__goal w-fc__glass">
      {/* tên phím trong <kbd class="w-kbd"> — màn cảm ứng ẩn (chơi thử mù 1/12) */}
      {bp === "sel"
        ? sel
          ? T(`Vùng ${sel.x1 - sel.x0 + 1}×${sel.y1 - sel.y0 + 1} — mở ▤ để lưu`, `Area ${sel.x1 - sel.x0 + 1}×${sel.y1 - sel.y0 + 1} — open ▤ to save`)
          : T("Kéo chọn vùng cần lưu", "Drag to select an area to save")
        : T("Chạm để dán (xanh = dán, đỏ = chặn)", "Tap to paste (green = ok, red = blocked)")}
      <kbd className="w-kbd">{bp === "sel" ? T(" · Esc thoát", " · Esc to exit") : T(" · R xoay · Esc thoát", " · R rotate · Esc to exit")}</kbd>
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
  // B5: cửa phóng → pha kế (+1 s, vòng theo chu kỳ)
  if (sel && !sel.locked && sel.kind === KIND.LAUNCH) {
    configAt(sel.x, sel.y, undefined, (sel.p1 + 1) % LAUNCH_SPEC[sel.p0 ? 1 : 0].period);
    return true;
  }
  // B4: bến bốc → luật rời bến kế (đầy → 3 s → 5 s → 10 s)
  if (sel && !sel.locked && sel.kind === KIND.DOCK && sel.p0 === 0) {
    const R = [0, 3, 5, 10];
    configAt(sel.x, sel.y, undefined, R[(R.indexOf(sel.p1) + 1) % R.length]);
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

// ───────────── dải biến thể công cụ (tay gắp / vượt / nguồn) + món lọc ─────────────

function SubBar({ T, lang, spec }: { T: Tx; lang: Lang; spec: ToolCfg | null }) {
  const tool = useFactory((s) => s.tool);
  const filterItem = useFactory((s) => s.filterItem);
  const splitCfg = useFactory((s) => s.splitCfg);
  const items = spec?.filterItems ?? [ITEM.SAND, ITEM.CRATE];
  const side = (w: number) => T(["Trái", "Trước", "Phải"][w], ["Left", "Front", "Right"][w]);
  return (
    <div className="w-fc__sub w-fc__glass" role="group" aria-label={T("Chỉnh công cụ", "Tool settings")}>
      {tool === "split" &&
        (spec?.splitModes.length ?? 1) > 1 &&
        [
          { p0: SPLIT_MODE.RR, p1: 0, t: T("Luân phiên", "Round-robin") },
          ...(spec?.splitModes.includes(SPLIT_MODE.PRIORITY) ? [0, 1, 2].map((w) => ({ p0: SPLIT_MODE.PRIORITY, p1: w, t: `★ ${side(w)}` })) : []),
          // bộ chia LỌC (sandbox): món đang chọn của tay lọc → ngả này, món khác luân phiên hai ngả còn lại
          ...(spec?.splitModes.includes(SPLIT_MODE.FILTER) ? [0, 1, 2].map((w) => ({ p0: SPLIT_MODE.FILTER, p1: filterItem * 4 + w, t: `⧩ ${ITEMS[filterItem]?.name[lang] ?? "?"} → ${side(w)}` })) : []),
        ].map((o) => (
          <button
            key={`${o.p0}:${o.p1}`}
            type="button"
            className={`w-fc__chip ${splitCfg.p0 === o.p0 && splitCfg.p1 === o.p1 ? "is-on" : ""}`}
            aria-pressed={splitCfg.p0 === o.p0 && splitCfg.p1 === o.p1}
            title={o.p0 === SPLIT_MODE.PRIORITY ? T("Ưu tiên ngả này. Nếu tắc, chia luân phiên hai ngả kia.", "Prioritise this way; if it refuses → round-robin the other two") : T("Chia lần lượt trái → trước → phải", "Take turns left → front → right")}
            onClick={() => useFactory.setState({ splitCfg: { p0: o.p0, p1: o.p1 } })}
          >
            {o.t}
          </button>
        ))}
      {(tool === "filterInserter" || (tool === "split" && splitCfg.p0 === SPLIT_MODE.FILTER)) &&
        items.map((it) => (
          <button
            key={it}
            type="button"
            className={`w-fc__chip ${filterItem === it ? "is-on" : ""}`}
            onClick={() => {
              setFilterItem(it);
              // bộ chia lọc: đổi món, giữ ngả
              if (tool === "split") useFactory.setState({ splitCfg: { p0: SPLIT_MODE.FILTER, p1: it * 4 + (splitCfg.p1 & 3) } });
            }}
            aria-pressed={filterItem === it}
            title={T("Món tay lọc gắp", "Item the filter picks")}
          >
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
  if (!p || !p.length) return <div className="w-fc__pow w-fc__glass is-empty">{T("Chưa có lưới điện", "No power network yet")}</div>;
  const rows: { S: number; D: number; r: number; poles: number; users: number; gens: number }[] = [];
  for (let i = 0; i < p.length; i += POW_STRIDE) rows.push({ S: p[i], D: p[i + 1], r: p[i + 2], poles: p[i + 3], users: p[i + 4], gens: p[i + 5] });
  return (
    <div className="w-fc__pow w-fc__glass" role="status" aria-label={T("Lưới điện", "Power networks")}>
      {rows.slice(0, 3).map((r, i) => (
        <div key={i} className={r.D === 0 ? "" : r.S === 0 ? "is-dead" : r.S < r.D ? "is-low" : "is-ok"}>
          <b>{T("Lưới", "Grid")} {i + 1}</b> {r.D ? `${r.S} / ${r.D} W · ${Math.round(Math.min(1, r.r) * 1000) / 10}%` : `${T("0 W tải", "0 W load")} · ${r.S} W ${T("dự trữ", "spare")}`}
        </div>
      ))}
      {rows.length > 3 && <div>+{rows.length - 3}</div>}
    </div>
  );
}

// ───────────── dự đoán + bàn thử ─────────────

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
          {T("Bàn thử đo", "Bench")}: <b>{bench.option}</b> · {right ? T("đúng ✓", "match ✓") : T(`dự đoán ${predict}`, `you guessed ${predict}`)}
        </span>
      )}
    </div>
  );
}

// ───────────── kết quả màn 1–3 (giữ nguyên) ─────────────

function ResultCard({ T, lang, played }: { T: Tx; lang: Lang; played?: boolean }) {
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
  const box = useRef<HTMLDivElement>(null);
  // trả lời bài áp dụng → lời giải + "Màn tiếp" mọc thêm: đưa chúng vào tầm nhìn (chơi thử mù 1/12, F11: bị đẩy khuất, không biết phải cuộn)
  useEffect(() => {
    if (quiz) box.current?.querySelector(".w-fc__cardacts")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [quiz]);
  if (!res || !spec) return null;
  const { v, stars, predictedRight } = res;
  const idx = ORDER.indexOf(spec.id);
  const next = idx >= 0 && idx < ORDER.length - 1 ? ORDER[idx + 1] : spec.n === CHALLENGES.length ? "sandbox" : null;
  const ans = spec.predict?.options.find((o) => o.id === spec.predict!.answer)?.label;
  return (
    <div ref={box} data-padnav data-scroll-ok className={`w-fc__card w-fc__card--res w-fc__card--r1 w-fc__glass ${v.pass ? "is-ok" : "is-bad"}`} role="status">
      <h3>
        <span className="t">{v.pass ? T("Đạt!", "Passed!") : T("Chưa đạt", "Not yet")}</span>
        {v.pass && <PopStars n={stars} size={15} instant={played} />}
        <OfficialChip T={T} localKey={`v1:${v.pass}`} />
        <button type="button" className="w-fc__x" onClick={() => useFactory.setState({ phase: "build", result: null })} aria-label={T("Đóng (Esc)", "Close (Esc)")}>
          <X size={16} />
        </button>
      </h3>
      <div className="w-fc__rcol w-fc__rcol--a">
      <ul className="w-fc__lines">
        {v.lines.map((l, i) => (
          <li key={i}>{l[lang]}</li>
        ))}
        {variant && spec.variant ? (
          <li className={variantPredict === spec.variant.predict.answer ? "ok" : "no"}>
            {variantPredict === spec.variant.predict.answer ? T(`Đoán ${variantPredict} với nguồn 9/phút — đúng!`, `Guessed ${variantPredict} at 9/min — right!`) : T(`Dự đoán ${variantPredict}, số đo ${spec.variant.predict.answer}`, `You guessed ${variantPredict}; measured ${spec.variant.predict.answer}`)}
          </li>
        ) : (
          spec.predict && (
            <li className={predictedRight ? "ok" : "no"}>
              {predict ? (predictedRight ? (v.pass ? T(`Dự đoán ${ans} — đúng!`, `Prediction ${ans} — right!`) : T(`Dự đoán ${ans} đúng, nhưng bố cục chưa đạt nên số đo khác.`, `Prediction ${ans} is right — but your layout hasn't passed, so it measured something else`)) : T(`Dự đoán ${spec.predict.options.find((o) => o.id === predict)?.label}, số đo ${ans}`, `You guessed ${spec.predict.options.find((o) => o.id === predict)?.label}; measured ${ans}`)) : T(`Chưa dự đoán (đáp án ${ans})`, `No prediction (answer ${ans})`)}
            </li>
          )
        )}
      </ul>
      {v.pass && (
        <p className="w-fc__why">
          {specText(spec, variant).explain[lang]} <code>{fmla(specText(spec, variant).formula, lang)}</code>
        </p>
      )}
      {!v.pass && <p className="w-fc__why">{T((hintText ?? specText(spec, variant).hint).vi, (hintText ?? specText(spec, variant).hint).en)}</p>}
      </div>
      <div className="w-fc__rcol w-fc__rcol--b">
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
      {v.pass && !spec.variant && stars < 3 && spec.star3[lang] && <p className="w-fc__note">★3: {spec.star3[lang]}</p>}
      <div className="w-fc__cardacts">
        <button type="button" data-padfirst className="w-fc__btn" onClick={() => useFactory.setState({ phase: "build", result: null })}>
          {T("Sửa tiếp", "Keep building")}
        </button>
        {v.pass && next && (
          <button type="button" className="w-fc__btn w-fc__btn--go" onClick={() => loadLevel(next)}>
            {next === "sandbox" ? T("Xưởng tự do", "Free workshop") : T("Màn tiếp", "Next level")} <ArrowRight size={16} />
          </button>
        )}
      </div>
      </div>
      <ScrollHint box={box} T={T} />
    </div>
  );
}

/**
 * Dấu "còn nữa ▾" ở đáy thẻ cuộn được khi phần dưới đang khuất (F11: lời giải + "Màn tiếp" bị đẩy khuất mà không có dấu hiệu cuộn).
 * Chạm = cuộn xuống. Đo lại khi thẻ đổi cỡ / nội dung / cuộn.
 */
function ScrollHint({ box, T }: { box: React.RefObject<HTMLDivElement | null>; T: Tx }) {
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const check = () => setMore(el.scrollHeight - el.clientHeight - el.scrollTop > 6);
    check();
    el.addEventListener("scroll", check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    const mo = new MutationObserver(check);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      el.removeEventListener("scroll", check);
      ro.disconnect();
      mo.disconnect();
    };
  }, [box]);
  return (
    <button
      type="button"
      tabIndex={-1}
      className={`w-fc__more ${more ? "is-on" : ""}`}
      aria-hidden={!more}
      onClick={() => box.current?.scrollBy({ top: box.current.clientHeight * 0.7, behavior: "smooth" })}
    >
      <ChevronDown size={15} aria-hidden /> {T("Còn nữa", "More")}
    </button>
  );
}

// ───────────── kết quả màn 4–12: nhiều trục ─────────────

/** tên trục: "Hàng tới bến" là bến THẤP nhất — màn nhiều bến ghi rõ (chơi thử D: "Hàng tới bến 30" khi bến B nhận 40) */
function axisName(k: AxisKey, docks: number, lang: Lang, sink: SinkSite = "dock") {
  if (k === "rate" && docks > 1) return lang === "vi" ? `${SITE_NAMES[sink].vi} thấp nhất` : `Lowest ${lowerFirst(SITE_NAMES[sink].en)}`;
  // chợ / cảng (màn 22–27): "Hàng tới chợ" — cùng tên với đề và nhãn trong cảnh (chơi thử mù đợt 5: "Hàng tới bến" ở màn không có bến nhận)
  if (k === "rate" && sink !== "dock" && lang === "vi") return `Hàng tới ${lowerFirst(SITE_NAMES[sink].vi)}`;
  return AXES[k].name[lang];
}

function fmtAxis(k: AxisKey, v: number | null | undefined, lang: Lang) {
  if (v === null || v === undefined) return "—";
  const d = k === "rate" || k === "robust" || k === "tFirst" || k === "p95" ? 1 : 0;
  return `${fmtN(v, lang, d)}${AXES[k].unit[lang]}`;
}

function ResultCard2({ spec, T, lang, played }: { spec: Level2; T: Tx; lang: Lang; played?: boolean }) {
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
  const box2 = useRef<HTMLDivElement>(null);
  // Esc đóng thẻ kết quả (đang hỏi ★3 thì Esc chỉ bỏ câu hỏi)
  useEscLayer(!!res, () => (askVariant ? setAskVariant(false) : close()));
  if (!res) return null;
  const idx = ORDER.indexOf(spec.id);
  const next = idx >= 0 && idx < ORDER.length - 1 ? ORDER[idx + 1] : "sandbox";
  const n = stars2(prog);

  // biến thể sâu
  if (res.mode === "deep" && res.deep) {
    return (
      <div data-padnav data-scroll-ok className={`w-fc__card w-fc__card--res w-fc__glass ${res.deep.ok ? "is-ok" : "is-bad"}`} role="status">
        <h3>
          <GraduationCap size={15} />
          <span className="t">{res.deep.ok ? T("Bài Sâu: đạt", "Deep variant: passed") : T("Bài Sâu: chưa đạt", "Deep variant: not yet")}</span>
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
      <div data-padnav data-scroll-ok className="w-fc__card w-fc__card--res w-fc__glass is-bad" role="status">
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
  const formula = fmla(variantRun ? (spec.variant2.formula ?? spec.formula) : spec.formula, lang);
  // T đổi "Chạm" → "Nhấp" khi dùng chuột (lời gợi ý của màn viết theo cảm ứng)
  const hintNow = T((hintText ?? spec.hint).vi, (hintText ?? spec.hint).en);
  const ans = spec.predict.answer;

  return (
    <div ref={box2} data-padnav data-scroll-ok className={`w-fc__card w-fc__card--res w-fc__card--tabs w-fc__glass ${j.pass ? "is-ok" : "is-bad"}`} role="status">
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
        <span className="w-fc__s3" title={`${T("Kỷ lục sao của màn (lưu qua các lượt)", "Best stars for this level (kept across runs)")}: ${spec.stars.pass[lang]} · ${spec.stars.opt[lang]} · ${spec.stars.insight[lang]}`}>
          <small>{T("kỷ lục", "best")}</small>
          {j.pass && !variantRun ? <PopStars n={n} size={12} instant={played} /> : <Stars n={n} size={12} />}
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
                  <small title={AXES[k].term?.[lang]}>{axisName(k, ctx.g.sinks.length, lang, sitesOf(spec.island).sink)}</small>
                  <b>
                    <CountUp v={v} fmt={(x) => fmtAxis(k, x, lang)} />
                  </b>
                  {/* kỷ lục chỉ ghi ở lượt ĐẠT hợp đồng chính — lượt trượt / biến thể ghi rõ để "C = 32 · kỷ lục 36" không đọc như mâu thuẫn */}
                  <em className={better ? "is-best" : ""}>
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
                {T(`Dự đoán ${variantPredict} · mô phỏng: ${res.variantAnswer}`, `You guessed ${variantPredict} · sim: ${res.variantAnswer}`)}
              </li>
            )}
            {variantRun && !viable && (
              <li className="no">
                {T(
                  "Số đo ngoài các lựa chọn — bố cục ở biến thể đang đứt / tắc. Bật Xem, trỏ vào ô để tìm lỗi, sửa rồi chạy lại ★3.",
                  "The measurement is outside every option — the layout is broken / jammed on the variant map. Fix it (Inspect, hover a tile for the reason), then run ★3 again.",
                )}
              </li>
            )}
            {!variantRun && (
              <li className={predict === ans ? "ok" : "no"}>
                {predict
                  ? predict === ans
                    ? j.pass
                      ? T(`Dự đoán ${ans} — đúng`, `Prediction ${optNum(ans, "en")} — right`)
                      : T(`Dự đoán ${ans} đúng với bàn thử, nhưng bố cục chưa đạt nên số đo khác.`, `Prediction ${optNum(ans, "en")} matches the bench — but your layout hasn't passed, so it measures differently`)
                    : T(`Dự đoán ${predict}, bàn thử đo ${ans}`, `You guessed ${optNum(predict ?? "", "en")}; the bench measures ${optNum(ans, "en")}`)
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
                <p className="w-fc__note">{T("Đúng lý do. Để đạt ★3, dự đoán phải khớp số đo bố cục. Xem lại cách hiểu rồi chạy lại ★3.", "Right reason — but ★3 also needs your prediction to match your own layout's measurement. Rethink, then run ★3 again.")}</p>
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
            <GraduationCap size={15} /> {askDeep ? T("Bấm lại để vào bài Sâu", "Enter Deep? Press again") : T("Sâu", "Deep")}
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
      <ScrollHint box={box2} T={T} />
    </div>
  );
}

function badLayoutText(err: string, T: Tx) {
  if (err.startsWith("tool:")) {
    const id = err.slice(5) as Tool;
    const m = TOOL_META[id];
    const name = m ? T(m.vi, m.en) : T("công trình", "structure");
    return T(`Màn này không dùng "${name}" — gỡ rồi chấm lại.`, `This level doesn't allow "${name}" — remove it and grade again.`);
  }
  if (/terrain|slot|water|height|limit/.test(err)) return T(`Bố cục sai trên bản đồ này (${err.split(":").pop()?.trim()}).`, `The layout is invalid on this map (${err.split(":").pop()?.trim()}).`);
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
            <th title={T("Ba cách giải mẫu: kiểm chứng qua mô phỏng", "Three sim-verified sample solutions")}>{T("Lời giải mẫu", "Samples")}</th>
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
                <td title={AXES[k].term?.[lang]}>{axisName(k, ctx.g.sinks.length, lang, sitesOf(spec.island).sink)}</td>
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
          ? T("● bạn · ◆ lời giải kiểm chứng · đủ 30 kết quả sẽ có phân bố", "● you · ◆ verified solutions · distribution opens at 30 results")
          : T("● bạn · ◆ ba lời giải kiểm chứng. Đủ 30 kết quả hợp lệ sẽ hiện phân bố.", "● you · ◆ three verified solutions. The player distribution opens at 30 valid results.")}
      </p>
    </div>
  );
}

// ───────────── chẩn đoán "vì sao tắc" (chơi thử C) ─────────────

const OUT_TEXT: Record<OutIssue, [string, string]> = {
  nothing: ["đầu ra chưa nối, đổ vào ô trống", "the output faces an empty tile — not connected"],
  edge: ["đầu ra hướng khỏi bản đồ", "the output faces the map edge"],
  cliff: ["đầu ra vướng vách không có dốc", "the output hits a step with no ramp"],
  refuse: ["ô phía trước không nhận hàng từ phía này (mặt xuất, đầu băng, cạnh bộ chia)", "the tile ahead won't take items from here (output face, belt front, splitter side)"],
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
      if (s === 2) return { t: T("⚠ Băng dồn ứ: ô trước đầy hoặc không nhận món này (bến lọc / máy không dùng)", "⚠ Backed up: the tile ahead is full or refuses this item (filtered dock / a machine that doesn't use it)"), ok: false };
      return null;
    }
    case KIND.MACHINE: {
      let reason = -1;
      const mm = st?.mach;
      if (mm) for (let i = 0; i < mm.length; i += MACH_STAT_STRIDE) if (mm[i] === e.id) reason = mm[i + 1];
      if ((e.comp ?? 0) < 0 && specGrid()) return { t: T("✕ Chưa có điện: thiếu cột trong 2 ô cùng bậc", "✕ Not powered: no pole within 2 tiles (same step)"), ok: false };
      if (reason === REASON.NOPOWER) return { t: T("✕ Mất điện / thiếu điện: lưới thiếu watt", "✕ No power: the grid lacks watts"), ok: false };
      if (!fedFrom(m, e)) return { t: T("✕ Thiếu băng / tay gắp đưa hàng vào mặt nhận", "✕ Nothing feeds the machine's input faces"), ok: false };
      if (reason === REASON.OUTFULL) return { t: T("⚠ Đầu ra bị chặn: ô tại mũi tên trắng đầy hoặc không nhận", "⚠ Output blocked: the tile at the output face (white arrow) is full or refuses"), ok: false };
      if (reason === REASON.STARVED) return { t: T("⚠ Thiếu nguyên liệu cho mẻ (thiếu món nào?)", "⚠ Starved: not enough inputs for a batch (which one is missing?)"), ok: false };
      return reason === REASON.WORK ? { t: T("✓ Đang chạy", "✓ Running"), ok: true } : null;
    }
    case KIND.CHEST:
    case KIND.SOURCE:
      return out ? { t: `✕ ${outTxt}`, ok: false } : null;
    case KIND.TUNNEL:
    case KIND.BRIDGE:
      if (e.p0 === 1) return out ? { t: `✕ ${outTxt}`, ok: false } : null;
      return fedFrom(m, e) ? null : { t: T("Miệng vào thiếu hàng: nối băng từ sau hoặc hai bên", "The entry gets nothing: feed it from behind or either side"), ok: false };
    case KIND.INSERTER: {
      if (e.aux === 0) return { t: T("✕ Tay xa: vướng công trình ở ô giữa", "✕ Long arm: the middle tile is blocked by a structure"), ok: false };
      let state = -1;
      const ins = st?.ins;
      if (ins) for (let i = 0; i < ins.length; i += INS_STAT_STRIDE) if (ins[i] === e.id) state = ins[i + 1];
      if (state === 2) return { t: T("⚠ Giữ hàng: ô thả phía trước đầy hoặc không nhận món", "⚠ Holding: the drop tile (ahead) is full or refuses this item"), ok: false };
      if (state === 3) return { t: T("⚠ Chờ hàng: ô lấy phía sau thiếu món mà đích nhận", "⚠ Waiting: the pick tile (behind) has no item the target accepts"), ok: false };
      return null;
    }
    case KIND.POLE:
    case KIND.GEN:
      return (e.comp ?? -1) < 0 ? { t: T("✕ Chưa nối lưới: cột cách tối đa 6 ô, lệch ≤ 1 bậc (máy phát cần cột trong 2 ô cùng bậc)", "✕ Not linked: the nearest pole must be within 6 tiles, step ≤ 1 (a generator needs a pole within 2, same step)"), ok: false } : null;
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
  ["Đầu ra tắc", "Output blocked"],
];
const INS_TEXT = [
  ["Sẵn sàng", "Ready"],
  ["Đang quay", "Swinging"],
  ["Giữ hàng · đích đầy", "Holding · target full"],
  ["Chờ món", "Waiting for an item"],
];
/**
 * Thẻ ngữ cảnh NỔI CẠNH vật đang chọn (D1 — "không bảng kiểu web"): bám toạ độ màn hình của ô (máy quay trượt / thu phóng thì
 * thẻ đi theo), đặt bên phải vật, chật thì sang trái; kẹp trong vùng giữa thanh trên và hotbar. Điện thoại dọc: tấm dưới (CSS).
 */
function useFloatNear(ref: React.RefObject<HTMLDivElement | null>, x: number, y: number, lane = false) {
  useLayoutEffect(() => {
    let raf = 0;
    const mq = window.matchMedia("(orientation: portrait) and (max-width: 640px)");
    const place = () => {
      raf = requestAnimationFrame(place);
      const el = ref.current;
      if (!el) return;
      // điện thoại dọc: tấm dưới; điện thoại ngang (UI lượt 4): nằm trong khe thông tin — CSS đặt chỗ
      if (mq.matches || lane) {
        el.style.removeProperty("left");
        el.style.removeProperty("top");
        el.dataset.side = "";
        return;
      }
      const p = tileCenter(x, y, 0.4);
      if (!p) return;
      const W = window.innerWidth;
      const H = window.innerHeight;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const gap = 34;
      // lề = vùng an toàn (tai thỏ khi cầm ngang) + 12 px — UI lượt 3
      const sa = safeInsets();
      const mL = 12 + sa.l;
      const mR = 12 + sa.r;
      let side = "r";
      let left = p.x + gap;
      if (left + w > W - mR) {
        side = "l";
        left = p.x - gap - w;
      }
      left = Math.max(mL, Math.min(W - w - mR, left));
      // không đè cụm mục tiêu trên trái (thẻ màn + dòng mục tiêu) khi thẻ nằm cùng cột với nó
      const tl = document.querySelector(".w-fc__top")?.getBoundingClientRect();
      const minTop = tl && left < tl.right ? Math.max(64, tl.bottom + 8) : 64;
      let top = Math.max(minTop, Math.min(H - h - sa.b - (H < 500 ? 64 : 96), p.y - Math.min(56, h / 2)));
      // không chui xuống cụm thao tác dưới phải (UI lượt 4 — thẻ sà lan bản tiếng Anh đè nút CHẤM 8 px ở 1366): nâng lên trên cụm,
      // không đủ chỗ thì dời sang trái cụm
      const acts = document.querySelector(".w-fc__acts")?.getBoundingClientRect();
      if (acts && acts.width && left < acts.right && left + w > acts.left && top + h > acts.top - 8) {
        const up = acts.top - 8 - h;
        if (up >= minTop) top = up;
        else left = Math.max(mL, acts.left - 8 - w);
      }
      el.style.left = `${Math.round(left)}px`;
      el.style.top = `${Math.round(top)}px`;
      el.style.setProperty("--py", `${Math.round(Math.max(14, Math.min(h - 14, p.y - top)))}px`);
      el.dataset.side = side;
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, [ref, x, y, lane]);
}

function InfoCard({ id, T, lang }: { id: number; T: Tx; lang: Lang }) {
  useFactory((s) => s.statsAt);
  const box = useRef<HTMLDivElement>(null);
  const ent0 = live.byId.get(id);
  const { lane, attr } = useLaneSlot("info", true);
  const [more, setMore] = useState(false);
  const det = useRef<HTMLParagraphElement>(null);
  const [clip, setClip] = useState(false);
  // mô tả bị rút (line-clamp ở khe) → hiện dấu ▾ và cho chạm mở đủ. Đo sau MỖI lần vẽ (chữ đổi theo số liệu sống); chỉ đặt state khi
  // kết quả đổi nên không lặp vô hạn
  // eslint-disable-next-line react-hooks/exhaustive-deps -- cố ý không có danh sách phụ thuộc (xem trên)
  useLayoutEffect(() => {
    const p = det.current;
    const c = !!p && lane && !more && p.scrollHeight > p.clientHeight + 1;
    if (c !== clip) setClip(c);
  });
  useFloatNear(box, ent0?.x ?? 0, ent0?.y ?? 0, lane);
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
      detail += comp < 0 ? T(" · ✕ ngoài tầm cột điện", " · ✕ not in any pole's area") : ` · ${S}/${D} W · ${fmtN(base, lang)} s → ${s > 0 ? fmtN(base / s, lang) : "∞"} s/${T("mẻ", "batch")}`;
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
    // một tên cho nguồn hàng (chơi thử mù đợt 5: thẻ mỏ ghi "Kho hàng", trùng "Kho đệm" trên hotbar) — màn 22–27 gọi "Mỏ" như đề
    const src = SITE_NAMES[sitesNow(level).src];
    name = e.p0 === ITEM.SAND ? T("Mỏ cát", "Sand pit") : e.p0 === ITEM.CORE ? T("Nguồn lõi", "Core source") : e.p0 === ITEM.SHELL ? T("Nguồn vỏ", "Shell source") : T(src.vi, src.en);
    detail = e.p2 ? T("Nguồn theo nhịp xung", "Scheduled (pulsed) source") : `${ITEMS[e.p0].name[lang]} · ${Math.round((e.p1 / 60) * 10) / 10}/${T("phút", "min")}`;
    // sandbox: máy khoan của người chơi trên mỏ hữu hạn (p2 = lịch "cạn" khi mỏ hết)
    if (level === WORLD_ID && !e.locked) {
      name = `${T("Máy khoan", "Drill")} · ${ITEMS[e.p0]?.name[lang] ?? ""}`;
      detail = e.p2 ? T("Mỏ cạn — gỡ khoan, dời sang mỏ mới", "Deposit exhausted — remove it and move to another one") : T(`${Math.round((e.p1 / 60) * 10) / 10} món/phút (giảm khi mỏ vơi) · nhả về trước`, `${Math.round((e.p1 / 60) * 10) / 10} items/min (falls as the deposit drains) · outputs forward`);
    }
    pill = { t: STATE_TEXT[st]?.[lang === "vi" ? 0 : 1] ?? "", c: `s${st}` };
  } else if (e.kind === KIND.SPLIT) {
    name = toolName("split", lang);
    const modes = l2?.splitModes ?? [SPLIT_MODE.RR];
    detail =
      e.p0 === SPLIT_MODE.PRIORITY
        ? T(`Ưu tiên ngả ${["trái", "trước", "phải"][e.p1]}. Ngả này tắc → luân phiên hai ngả kia`, `Priority: ${["left", "front", "right"][e.p1]}; if it refuses → round-robin the other two`)
        : e.p0 === SPLIT_MODE.FILTER
          ? T(`Lọc: ${ITEMS[e.p1 >> 2]?.name.vi ?? "?"} → ngả ${["trái", "trước", "phải"][e.p1 & 3]}. Món khác luân phiên hai ngả kia`, `Filter: ${ITEMS[e.p1 >> 2]?.name.en ?? "?"} → ${["left", "front", "right"][e.p1 & 3]}; other items round-robin the other two`)
          : T("Luân phiên: trái → trước → phải (bỏ ngả tắc)", "Round-robin: left → front → right (only ways that accept)");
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
    name = toolName("chest", lang);
    detail = `${extra}/${e.p0} · FIFO`;
  } else if (e.kind === KIND.SINK) {
    // chợ / cảng / bến A — cùng tên với đề và nhãn trong cảnh (FactoryScene.WorldLabels)
    let nSink = 0;
    for (const x of live.grid.values()) if (x.kind === KIND.SINK) nSink++;
    name = sinkName(sitesNow(level).sink, e.p1, nSink, lang);
    detail = (e.p0 ? `${T("Nhận", "Accepts")}: ${ITEMS[e.p0].name[lang]}` : T("Nhận mọi món", "Accepts anything")) + (e.p2 ? T(" · theo vé (1 món mỗi vé)", " · ticketed (1 item per ticket)") : "");
    const sx = stats?.sinkx;
    if (sx) for (let i = 0; i < sx.length; i += SINK_STAT_STRIDE) if (sx[i] === id && sx[i + 2] > 0) detail += T(` · vé trống ${sx[i + 2]}`, ` · empty tickets ${sx[i + 2]}`);
  } else if (e.kind === KIND.INSERTER) {
    const v = e.p0;
    name = toolName(v === INS.LONG ? "longInserter" : v === INS.FILTER ? "filterInserter" : "inserter", lang);
    const r = INS_REACH[v] ?? 1;
    const ins = stats?.ins;
    let state = 0;
    let moves = 0;
    if (ins) for (let i = 0; i < ins.length; i += INS_STAT_STRIDE) if (ins[i] === id) [state, moves] = [ins[i + 1], ins[i + 3]];
    pill = { t: INS_TEXT[state][lang === "vi" ? 0 : 1], c: state === 2 ? "s2" : state === 1 ? "s1" : "s0" };
    detail = T(`Lấy cách ${r} ô về sau, thả cách ${r} ô về trước · ${v === INS.LONG ? "12 + 12" : "10 + 10"} tick → ${v === INS.LONG ? 50 : 60}/phút · đã gắp ${moves}`, `Picks ${r} tile(s) behind, drops ${r} ahead · ${v === INS.LONG ? "12 + 12" : "10 + 10"} ticks → ${v === INS.LONG ? 50 : 60}/min · moved ${moves}`);
    if (e.aux === 0) detail += T(" · ✕ vướng ô giữa", " · ✕ sweep blocked");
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
  } else if (e.kind >= KIND.LANE && e.kind <= KIND.BARGE) {
    // B4 · đường thuỷ (số liệu sống: stats.rs4)
    const r4 = live.stats?.rs4;
    if (e.kind === KIND.DOCK) {
      const load = e.p0 === 0;
      name = toolName(load ? "dockLoad" : "dockUnload", lang);
      detail = load
        ? T(`Bốc từ kho trên bờ (4 kiện/s) · rời bến: ${e.p1 ? `sau ${e.p1} s (hoặc khi đầy)` : "khi đầy 12 kiện"}`, `Loads from the shore store (4 crates/s) · leaves: ${e.p1 ? `after ${e.p1} s (or when full)` : "when full (12 crates)"}`)
        : T("Dỡ vào bến nhận / kho trên bờ (4 kiện/s) · rời bến khi rỗng", "Unloads into the shore receiver / store (4 crates/s) · leaves when empty");
      if (r4) detail += T(` · ${r4.trips} chuyến, ${r4.landed} kiện đã dỡ`, ` · ${r4.trips} trips, ${r4.landed} crates landed`);
      // F19 (chơi thử mù đợt 3): bến không quay vào kho / chợ, hoặc không luồng nào chạy VÀO bến → nói thẳng trên thẻ
      const mm = mirrorMap();
      const en = dockEntry(mm, e);
      if (!dockFacesOk(mm, e)) {
        pill = { t: load ? T("Không thấy kho", "No buffer") : T("Không thấy chợ", "No market"), c: "s2" };
        detail += load ? T(" · ⚠ Ô bờ trước mặt bến không có kho đệm — sà lan không có gì để bốc.", " · ⚠ No buffer on the shore tile it faces — nothing to load.") : T(" · ⚠ Ô bờ trước mặt bến không có chợ / kho — sà lan không dỡ được.", " · ⚠ No market / buffer on the shore tile it faces — can't unload.");
      } else if (!en.ok) {
        pill = { t: T("Không luồng vào", "No way in"), c: "s2" };
        detail += en.side
          ? T(" · ⚠ Luồng một chiều cạnh bến chạy ngang qua, không rẽ vào — sà lan không tới được bến. Cho luồng đi xuyên qua ô bến.", " · ⚠ The one-way lane beside it runs past, never in — barges can't reach it. Run the lane through the dock tile.")
          : T(" · ⚠ Chưa nối với luồng nào.", " · ⚠ Not connected to any lane.");
      }
      if (load && !e.locked)
        actions = (
          <div className="w-fc__cfg" role="group" aria-label={T("Luật rời bến", "Departure rule")}>
            {[0, 3, 5, 10].map((p) => (
              <button key={p} type="button" className={`w-fc__chip ${e.p1 === p ? "is-on" : ""}`} onClick={() => configAt(e.x, e.y, undefined, p)}>
                {p ? `${p} s` : T("Đầy", "Full")}
              </button>
            ))}
          </div>
        );
    } else if (e.kind === KIND.SIGNAL) {
      name = toolName(e.p0 ? "chain" : "signal", lang);
      detail = e.p0
        ? T("Chỉ cho qua khi MỌI khối tới bến đích đều trống (đặt chỗ nguyên tuyến): chờ lâu hơn nhưng không kẹt.", "Lets a barge in only when EVERY block to its dock is free (books the whole route): longer waits, no deadlock.")
        : T("Cắt luồng thành khối. Sà lan đi THEO mũi tên chỉ qua khi khối sau đèn trống — mỗi khối một sà lan; đi ngược mũi tên thì qua tự do (R xoay).", "Cuts the lane into blocks. A barge going WITH the arrow passes only if the block beyond is empty — one barge per block; against the arrow it passes freely (R rotates).");
    } else if (e.kind === KIND.BARGE) {
      // tên theo thứ tự ô nhà (waterDiag.bargeNames) — cùng tên với nhãn trong cảnh và thẻ kết quả (F19)
      const homes: number[] = [];
      for (const g of live.grid.values()) if (g.kind === KIND.BARGE) homes.push(g.y * live.W + g.x);
      name = `${toolName("barge", lang)} ${bargeNames(homes).get(e.y * live.W + e.x) ?? ""}`.trim();
      detail = T("Chở 12 kiện, đi 2 ô/s, tự chạy bốc ↔ dỡ theo đường ngắn nhất. Gỡ ô này = gỡ sà lan.", "Carries 12 crates at 2 tiles/s, shuttles load ↔ unload on the shortest route. Removing this tile removes the barge.");
      const mm = mirrorMap();
      const reach = reachFrom(mm, e.x, e.y);
      const toLoad = [...live.grid.values()].some((g) => g.kind === KIND.DOCK && g.p0 === 0 && reach.has(g.y * live.W + g.x));
      if (!toLoad) {
        pill = { t: T("Không có đường", "No route"), c: "s2" };
        detail += T(" · ⚠ Không có đường luồng tới bến bốc nào, nên sà lan đứng yên.", " · ⚠ No lane route to any loading dock, so it sits still.");
      }
    } else {
      name = toolName(e.p0 ? "oneway" : "lane", lang);
      detail = e.p0 ? T("Sà lan chỉ đi theo mũi tên — hai luồng ngược chiều thì không bao giờ đối đầu.", "Barges follow the arrow only — two opposite lanes never meet head-on.") : T("Hai chiều. Hai sà lan đối đầu trên một làn sẽ kẹt.", "Two-way. Two barges meeting head-on in one lane jam.");
    }
    if (r4?.stuck) pill = { t: T("Kẹt!", "Jammed!"), c: "s2" };
  } else if (e.kind === KIND.LAUNCH || e.kind === KIND.CATCH) {
    // B5 · Trạm Kinh Tuyến (khung sống: frame.launch, số liệu: stats.rs5)
    const r5 = live.stats?.rs5;
    if (e.kind === KIND.LAUNCH) {
      const big = e.p0 === 1;
      const sp = LAUNCH_SPEC[big ? 1 : 0];
      name = big ? T("Cửa lớn", "Big launcher") : T("Cửa phóng", "Launcher");
      const fr = live.frame?.launch;
      let lf: number[] | null = null;
      if (fr) for (let i = 0, k = 3; i < fr[0]; i++, k += LAUNCH_FRAME) if (fr[k] === id) lf = Array.from(fr.subarray(k, k + LAUNCH_FRAME));
      const aimed = !!lf && lf[3] >= 0;
      detail = T(
        `${sp.n} kiện mỗi ${sp.period} s = ${launchRate(e.p0)}/phút · tầm ${sp.range} ô · pha ${e.p1} s`,
        `${sp.n} crates every ${sp.period} s = ${launchRate(e.p0)}/min · range ${sp.range} · phase ${e.p1} s`,
      );
      if (lf) detail += T(` · phễu ${lf[5]}/${lf[6]} · mở sau ${Math.ceil(lf[7] / 20)} s`, ` · hopper ${lf[5]}/${lf[6]} · opens in ${Math.ceil(lf[7] / 20)} s`);
      if (!aimed) detail += T(" · ✕ chưa ngắm bệ đón (cùng hàng / cột, cách 2–" + sp.range + " ô)", ` · ✕ no catch pad in line (same row / column, 2–${sp.range} tiles)`);
      const why = lf ? lf[10] : MISS.NONE;
      const recent = !!lf && lf[9] >= 0 && (live.frame?.tick ?? 0) - lf[9] < sp.period * 20 + 5;
      pill = !aimed
        ? { t: T("Chưa ngắm", "No target"), c: "s2" }
        : recent && why === MISS.STORM
          ? { t: T("Hoãn: bão", "Held: storm"), c: "s2" }
          : recent && why === MISS.COLLIDE
            ? { t: T("Hoãn: tranh sàn", "Held: clash"), c: "s2" }
            : recent && why === MISS.FULL
              ? { t: T("Hoãn: bệ đầy", "Held: pad full"), c: "s2" }
              : // chơi thử mù đợt 5, màn 26: cửa lớn đặt cạnh mỏ nhưng mỏ không xuất vào phễu — thẻ vẫn "Sẵn sàng" xanh với "phễu 0/15"
                recent && why === MISS.EMPTY
                ? { t: T("Phễu rỗng", "Hopper empty"), c: "s2" }
                : { t: T("Sẵn sàng", "Ready"), c: "s1" };
      if (aimed && recent && why === MISS.EMPTY)
        detail += T(" · ⚠ Cửa sổ mở mà phễu rỗng: chưa có hàng vào. Nối băng vào phía sau hoặc hai bên cửa.", " · ⚠ The window opened with an empty hopper: nothing feeds it. Run a belt into its back or sides.");
      if (r5) {
        for (let i = 0; i < r5.per.length; i += 5)
          if (r5.per[i] === id && (r5.per[i + 2] || r5.per[i + 3])) detail += T(` · đã hoãn: ${r5.per[i + 2]} vì tranh sàn, ${r5.per[i + 3]} vì bão`, ` · held: ${r5.per[i + 2]} clash, ${r5.per[i + 3]} storm`);
      }
      if (!e.locked)
        actions = (
          <div className="w-fc__cfg" role="group" aria-label={T("Pha phóng", "Launch phase")}>
            <button type="button" className="w-fc__chip" aria-label={T("Lùi pha 1 s", "Phase −1 s")} onClick={() => configAt(e.x, e.y, undefined, (e.p1 + sp.period - 1) % sp.period)}>
              −1 s
            </button>
            <span className="w-fc__chip is-on" aria-live="polite">
              {T(`Pha ${e.p1} s`, `Phase ${e.p1} s`)}
            </span>
            <button type="button" className="w-fc__chip" aria-label={T("Tiến pha 1 s", "Phase +1 s")} onClick={() => configAt(e.x, e.y, undefined, (e.p1 + 1) % sp.period)}>
              +1 s
            </button>
          </div>
        );
    } else {
      name = toolName("catch", lang);
      detail = T("Đón khoang từ cửa phóng cùng hàng / cột rồi đẩy hàng ra phía trước. Mỗi lần đáp cần 1 s dọn sàn: khoang đáp sát hơn phải hoãn.", "Catches capsules from launchers in the same row / column and pushes cargo out the front. Each landing needs 1 s to clear: a closer landing is held.");
      if (r5) detail += T(` · đã đáp ${r5.landed} kiện · tranh sàn ${r5.collide} lần`, ` · ${r5.landed} crates landed · ${r5.collide} clashes`);
    }
    if (r5?.storming) pill = { t: T("Bão từ!", "Storm!"), c: "s2" };
  } else if (e.kind === KIND.PIPE || e.kind === KIND.TANK) {
    name = e.kind === KIND.PIPE ? T("Ống", "Pipe") : T("Bể", "Tank");
    const [vol, cap, fl] = r3 ?? [0, 0, 0];
    detail = T(`Mạng ống = một bể chung: ${Math.round(vol)} / ${Math.round(cap)} (${cap ? Math.round((100 * vol) / cap) : 0} %)${fl ? ` · ${ITEMS[fl]?.name.vi}` : " · rỗng"}`, `The network is one shared tank: ${Math.round(vol)} / ${Math.round(cap)} (${cap ? Math.round((100 * vol) / cap) : 0} %)${fl ? ` · ${ITEMS[fl]?.name.en}` : " · empty"}`);
    if (e.kind === KIND.TANK) detail += ` · ${T("bể", "tank")} ${e.p0}`;
  } else if (e.kind === KIND.PUMP || e.kind === KIND.VALVE) {
    const [moved, ctl] = r3 ?? [0, -1];
    name = toolName(e.kind === KIND.PUMP ? "pump" : "valve", lang);
    detail =
      e.kind === KIND.PUMP
        ? T(`Hút ô SAU (mạng ống, nước = lấy theo triều), đẩy ô TRƯỚC · tối đa ${PUMP_RATE * 1200} / phút · đang ${Math.round(moved * 1200)} / phút`, `Draws from BEHIND (pipe network, or water = tidal intake), pushes AHEAD · max ${PUMP_RATE * 1200} / min · now ${Math.round(moved * 1200)} / min`)
        : T(`Xả phần mạng sau VƯỢT ${e.p1} % · tối đa ${VALVE_RATE * 1200} / phút · đang ${Math.round(moved * 1200)} / phút`, `Passes only what the back network holds ABOVE ${e.p1} % · max ${VALVE_RATE * 1200} / min · now ${Math.round(moved * 1200)} / min`);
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
      detail = T(`Đọc ô SAU, phát ra ô TRƯỚC: ${q} ${e.p1}${e.p0 === SENSE.LEVEL ? " %" : ""}${e.p0 === SENSE.BATCH ? " (bật rồi giữ tới khi rỗng)" : ""}`, `Reads the tile BEHIND, outputs AHEAD: ${q} ${e.p1}${e.p0 === SENSE.LEVEL ? " %" : ""}${e.p0 === SENSE.BATCH ? " (latches on until empty)" : ""}`);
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
        "Nhận tín hiệu từ ô logic trỏ vào (chốt: trái / sau = đặt, phải = xoá), phát ra ô trước — điều khiển bơm / van / bộ chia (1 trái · 0 phải) / tay gắp. Trễ 1 nhịp mỗi cổng. C = đổi phép.",
        "Takes signals from logic tiles pointing in (latch: left / back = set, right = reset), outputs ahead — drives pumps / valves / splitters (1 left · 0 right) / inserters. One tick delay per gate. C = next op.",
      );
      if (e.p0 === GATE.COUNT) detail += T(` · phát 1 mỗi ${e.p1} cạnh lên`, ` · outputs 1 every ${e.p1} rising edges`);
      // chạm: chip đổi phép (phím C vẫn dùng được) — trước: màn cảm ứng không có cách đổi phép
      if (!e.locked)
        actions = (
          <div className="w-fc__cfg" role="group" aria-label={T("Phép logic", "Logic op")}>
            {["AND", "OR", "NOT", "XOR", T("CHỐT", "LATCH"), T("ĐẾM", "COUNT")].map((op, k) => (
              <button key={k} type="button" className={`w-fc__chip ${e.p0 === k ? "is-on" : ""}`} onClick={() => configAt(e.x, e.y, k, k === GATE.COUNT ? Math.max(1, e.p1 || 4) : 0)}>
                {op}
              </button>
            ))}
          </div>
        );
    }
  } else if (e.kind === KIND.TUNNEL || e.kind === KIND.BRIDGE) {
    const len = e.p2 ?? 0;
    name = e.kind === KIND.TUNNEL ? T("Miệng hầm", "Tunnel mouth") : T("Miệng cầu", "Bridge head");
    const st0 = useFactory.getState();
    detail = pairTimeHidden(st0.level, st0.mode, st0.predict, !!st0.bench || !!st0.progress[st0.level]?.firstPredict)
      ? T(`${e.p0 === 0 ? "Vào (nhận từ sau và hai bên)" : "Ra"} · hai tâm cách ${len} ô · chạy bàn thử / chấm để xem thời gian qua cặp`, `${e.p0 === 0 ? "Entry (takes items from behind and both sides)" : "Exit"} · centres ${len} apart · time through: shown after the bench / grading`)
      : T(`${e.p0 === 0 ? "Vào (nhận từ sau và hai bên)" : "Ra"} · tâm cách ${len} ô → ${len + 1} ô logic = ${len + 1} s · tối đa 240/phút`, `${e.p0 === 0 ? "Entry (takes items from behind and both sides)" : "Exit"} · centres ${len} apart → ${len + 1} logical tiles = ${len + 1} s · max 240/min`);
  } else if (e.kind === KIND.POLE || e.kind === KIND.GEN) {
    name = e.kind === KIND.POLE ? T("Cột sứ", "Porcelain pole") : e.p0 > 40 ? T("Trạm Gió Vòm", "Dome Wind Station") : T("Guồng Máng", "Flume Wheel");
    const comp = e.comp ?? -1;
    const pw = stats?.power;
    const S = pw && comp >= 0 ? pw[comp * POW_STRIDE] : 0;
    const D = pw && comp >= 0 ? pw[comp * POW_STRIDE + 1] : 0;
    detail = (e.kind === KIND.POLE ? T("Nối cột ≤ 6 ô · cấp máy ≤ 2 ô cùng bậc", "Links poles ≤ 6 · supplies ≤ 2, same step") : `${e.p0} W`) + (comp >= 0 ? ` · ${T("lưới", "grid")} ${comp + 1}: ${S}/${D} W` : T(" · ✕ chưa nối lưới", " · ✕ not linked"));
  } else {
    name = T("Băng tải", "Belt");
    detail = T("1 ô/s · tối đa 240 món/phút", "1 tile/s · up to 240 items/min");
  }
  return (
    <div
      ref={box}
      data-padnav
      className={`w-fc__card w-fc__card--info w-fc__glass ${more ? "is-more" : ""}`}
      data-lane={attr}
      data-label-avoid
      role="dialog"
      data-nonmodal
      aria-label={name}
    >
      <h3>
        {name}
        {pill && <span className={`w-fc__st ${pill.c}`}>{pill.t}</span>}
        <button type="button" onClick={() => useFactory.setState({ selected: null })} aria-label={T("Đóng", "Close")}>
          <X size={16} />
        </button>
      </h3>
      {/* điện thoại ngang (khe thông tin): mô tả rút còn 3 dòng, chạm để mở đủ (các dòng phụ ẩn tạm) — không cuộn trong thẻ */}
      <p
        ref={det}
        className={`w-fc__detail ${lane && (clip || more) ? "is-tog" : ""}`}
        onClick={() => {
          if (lane && (clip || more)) setMore((m) => !m);
        }}
        onKeyDown={(ev) => {
          if (!lane || !(clip || more) || (ev.key !== "Enter" && ev.key !== " ")) return;
          ev.preventDefault();
          setMore((m) => !m);
        }}
        role={lane && (clip || more) ? "button" : undefined}
        tabIndex={lane && (clip || more) ? 0 : undefined}
        aria-expanded={lane && (clip || more) ? more : undefined}
        title={lane && clip ? T("Chạm để xem đủ", "Tap for the full text") : undefined}
      >
        {detail}
        {util !== null && !bars && ` · ${T("bận", "busy")} ${Math.round(util * 100)}%`}
      </p>
      {/* mặt nhận / mặt xuất theo màn hình + chú thích dấu cổng — cả trên điện thoại (chơi thử D · bug 8: trước chỉ có ở bảng phím) */}
      {(e.kind === KIND.MACHINE || e.kind === KIND.CHEST || e.kind === KIND.SPLIT) && (
        <p className="w-fc__note w-fc__faces">
          {facingChip(e.kind, e.dir, viewQ, e.p0)[lang]} · {T("▲ trắng = mặt xuất, chấm xanh = mặt nhận", "in the scene: white ▲ = output face, green dot = input face")}
        </p>
      )}
      {/* bến / luồng một chiều: HƯỚNG theo màn hình (chơi thử mù đợt 3, màn 23: thẻ không nói bến đang quay về đâu, luồng chạy chiều nào —
          người chơi phải đoán từ hình chevron) */}
      {(e.kind === KIND.DOCK || (e.kind === KIND.LANE && !!e.p0)) && (
        <p className="w-fc__note w-fc__faces">
          {e.kind === KIND.DOCK
            ? T(`Quay về bờ ${ARROWS[screenDir(e.dir, viewQ)]} — kho / bến nhận phải ở ô phía đó (Xoay để đổi)`, `Faces the shore ${ARROWS[screenDir(e.dir, viewQ)]} — the store / receiver must be on that side (Rotate to change)`)
            : T(`Chạy ${ARROWS[screenDir(e.dir, viewQ)]}`, `Runs ${ARROWS[screenDir(e.dir, viewQ)]}`)}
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
            <button type="button" className="w-fc__btn" onClick={() => rotateAt(e.x, e.y)} aria-label={T("Xoay", "Rotate")} title={T("Xoay", "Rotate")}>
              <RotateCw size={16} aria-hidden /> <span className="w-fc__btl">{T("Xoay", "Rotate")}</span>
            </button>
          )}
          <button
            type="button"
            className="w-fc__btn"
            onClick={() => {
              removeAt([{ x: e.x, y: e.y }]);
              useFactory.setState({ selected: null });
            }}
            aria-label={T("Gỡ", "Remove")}
            title={T("Gỡ", "Remove")}
          >
            <Eraser size={16} aria-hidden /> <span className="w-fc__btl">{T("Gỡ", "Remove")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
