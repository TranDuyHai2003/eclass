/**
 * Quần đảo Mạch Nguồn — màn 4–12 (giai đoạn 1, bộ luật 2). Đặc tả: docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md §2,
 * điều chỉnh theo luật THẬT của lõi (PLAN.md "Giai đoạn 1 — lõi mô phỏng") và kiểm chứng bằng tests/world/factoryLevels2.test.ts.
 *
 * Mỗi màn = bản đồ (địa hình bậc / nước / cấm khoan / ổ chỉ nhận tay) + công trình khoá + bảng công cụ + câu dự đoán có BÀN THỬ
 * (đáp án do mô phỏng tính) + hợp đồng chấm LẠNH (cửa sổ, chỉ tiêu nhiều trục) + 3 sao độc lập (qua · tối ưu · hiểu cơ chế) +
 * biến thể (dự đoán cho CHÍNH bố cục của người chơi, đáp án do mô phỏng tính) + câu chuyển giao + biến thể sâu (đại học) có mục
 * tiêu đo được + lời "vì sao" trích số đo của người chơi + ≥ 3 lời giải tham chiếu khác kiến trúc (số đo ghi sẵn, test đối chiếu).
 *
 * Thuần dữ liệu + hàm thuần: Worker (chấm), luồng chính (sao, thẻ kết quả), test và sau này máy chủ dùng chung.
 */
import { CHEST_CAP, DX, DY, GEN_WHEEL, GEN_WIND, INS, ITEM, KIND, LAUNCH_SPEC, RECIPE, RECIPES, SPLIT_MODE, TANK_CAP, TPS, type Dir, type L2 } from "./defs";
import { FactorySim, type Command, type LogEntry, type Schedule, type SimOptions } from "./sim";
import { coldRun, grade, type Grade, type GradeOpts } from "./grading";
import { LEVELS, makeSim, type Choice, type Formula, type LevelSpec, type PreEnt, type Question, type TerrainRect, type ToolId } from "./levels";
import { belt, ins, pair, place, pole, route } from "./layoutKit";
import { ISLANDS3, LEVELS3, bindLevels3 } from "./levels3";
import { ISLANDS4, LEVELS4, bindLevels4 } from "./levels4";
import { ISLANDS5, LEVELS5, bindLevels5 } from "./levels5";

/** đảo: Bến Bình Lưu, Eo Bậc Đá (giai đoạn 1); Đầm Vọng Triều, Cao nguyên Gốm, Bãi Dấu Tích (giai đoạn 2 · B3 — levels3.ts) */
export type Island = "binhluu" | "bacda" | "damvong" | "caonguyen" | "dautich" | "kinhtuyen" | "thuylo" | "kinhphong";
/** trục chấm (§1.6) — thẻ kết quả ghim 2 trục liên quan, "So sánh" mở hết */
export type AxisKey = "rate" | "cost" | "foot" | "tFirst" | "p95" | "newW" | "load" | "jPerItem" | "idle" | "stock" | "missed" | "poles" | "inserters" | "robust" | "tanks" | "waste" | "logic";

/** thay đổi bản đồ cho biến thể / biến thể sâu */
export interface SpecMod {
  /** lệnh "param" áp ngay sau khi dựng (đổi tốc độ nguồn, công suất trạm…) */
  params?: Command[];
  terrain?: TerrainRect[];
  scheds?: Schedule[];
  script?: LogEntry[];
  /** thêm công trình khoá */
  pre?: PreEnt[];
  /** thêm công cụ / đổi giới hạn */
  tools?: ToolId[];
  /** bớt công cụ (vd. biến thể sâu màn 7: kho đang bảo trì) */
  ban?: ToolId[];
  limits?: LevelSpec["limits"];
  /** bộ luật 3: lịch triều khác */
  tide?: LevelSpec["tide"];
  /** bộ luật 5: tuỳ chọn khác (bão từ theo seed, dọn sàn đáp) */
  rs5?: LevelSpec["rs5"];
}
export type Mode = "main" | "variant" | "deep";
/** gợi ý theo bố cục: chữ KHÔNG chứa toạ độ lưới; `at` = ô được tô vòng nhấp nháy trên bản đồ (chơi thử D · bug 7) */
/** `short`: câu ngắn cho dòng mục tiêu một hàng (điện thoại ngang) — lời đủ hiện khi mở ▾ / thẻ kết quả */
export type HintL2 = L2 & { at?: { x: number; y: number }; short?: L2 };

export interface Judge2 {
  pass: boolean;
  opt: boolean;
  /** dòng số đo (đã gồm chỉ tiêu) */
  lines: L2[];
}
/** bối cảnh chấm: kết quả chạy lạnh + số công trình của bố cục + kết quả các ca kịch bản (nếu có) */
export interface JudgeCtx {
  g: Grade;
  layout: Command[];
  scen?: ScenResult[];
  /** bản đồ đã chấm (biến thể đổi lịch / nguồn → chỉ tiêu và lời "vì sao" theo đúng bản đồ đó) */
  mode?: Mode;
}
export interface ScenResult {
  id: string;
  label: L2;
  min: number;
  err?: string;
}
export interface Scenario {
  id: string;
  label: L2;
  layout: Command[];
  /** bản đồ riêng của ca (vd. bão từ theo seed kín — B5); mặc định = bản đồ đang chấm */
  mod?: SpecMod;
}

export interface Level2 extends LevelSpec {
  ruleset: 2;
  island: Island;
  /** giao thức chấm lạnh */
  gradeOpts: GradeOpts;
  /** 2 trục ghim trên thẻ kết quả */
  axes: [AxisKey, AxisKey];
  /** chế độ bộ chia được mở ở màn này (SPLIT_MODE) */
  splitModes: number[];
  /** món lọc mặc định khi đặt tay lọc / các món chọn được trong thẻ cấu hình */
  filterItems?: number[];
  /** câu dự đoán + bàn thử (đáp án = mô phỏng) */
  predict: Question;
  bench: { note: L2; run: () => number; option: (v: number) => string; unit: L2 };
  judge: (c: JudgeCtx) => Judge2;
  /** mô tả 3 sao */
  stars: { pass: L2; opt: L2; insight: L2 };
  /** "vì sao" trích số đo của người chơi */
  why: (c: JudgeCtx) => L2;
  /** câu dự đoán hỏi chính số giây qua cặp vượt → chú thích bóng ma / thẻ công trình giấu số giây tới khi đã dự đoán */
  predictGate?: "pairTime";
  /** gợi ý theo bố cục / số đo thật khi chưa đạt (null → `hint` chung) */
  hintOf?: (c: JudgeCtx) => HintL2 | null;
  /** ca kịch bản (độ bền: đóng hành lang, mất một cột…) — chạy kèm mỗi lần chấm */
  scenarios?: (layout: Command[], spec: Level2) => Scenario[];
  variant2: {
    label: L2;
    desc: L2;
    mods: SpecMod;
    q: L2;
    options: Choice[];
    /** đáp án do mô phỏng tính; số đo xa mọi lựa chọn → trả chính số đo (bố cục chưa chạy ổn ở biến thể — không hỏi "vì sao") */
    answerOf: (c: JudgeCtx) => string;
    why: Question;
    /** công thức một dòng của bản đồ biến thể (mặc định: `formula` của màn) */
    formula?: Formula;
  };
  transfer: Question;
  deep: Deep;
  refs: RefSolution[];
}
export interface RefSolution {
  id: string;
  name: L2;
  layout: Command[];
  /** số đo kỳ vọng (test đối chiếu) — vẽ mốc trên biểu đồ cá nhân */
  expect: Partial<Record<AxisKey, number>>;
}
export interface DeepCtx {
  layout: Command[];
  answers?: Record<string, string>;
  bests?: Partial<Record<AxisKey, number>>;
}
export interface Deep {
  label: L2;
  goal: L2;
  /** "play" = chơi bản đồ biến thể (mods) rồi chấm; "quiz" = trả lời các câu, mô phỏng kiểm chứng; "bests" = dựa trên kỷ lục từng trục */
  kind: "play" | "quiz" | "bests";
  mods?: SpecMod;
  quiz?: { id: string; q: L2; options: Choice[] }[];
  evaluate: (c: DeepCtx) => { ok: boolean; lines: L2[] };
  /** lời giải mẫu — chỉ hiện SAU khi đã kiểm chứng (đề không in sẵn đáp án — chơi thử D · bug 3) */
  solution?: L2;
}

// ───────────── tiện ích ─────────────

const SEC = TPS;
const per = (perMin: number) => perMin * 60;
const fmt = (v: number) => (Math.round(v * 10) / 10).toString();
const fmtVi = (v: number) => fmt(v).replace(".", ",");
const L = (vi: string, en: string): L2 => ({ vi, en });
const lockBelt = (x: number, y: number, dir: Dir): PreEnt => ({ kind: KIND.BELT, x, y, dir, locked: true });
const lockLine = (cmds: Command[]): PreEnt[] => cmds.map((c) => (c.k === "place" ? { kind: c.kind, x: c.x, y: c.y, dir: c.dir, locked: true } : (null as never)));
const opt = (...ids: string[]): Choice[] => ids.map((id) => ({ id, label: id }));
const NO_TEXT = { explain: L("", ""), star3: L("", "") };

/** lựa chọn gần số đo nhất (số) */
export function nearestOpt(options: Choice[], v: number): string {
  let best = options[0].id;
  let bd = Infinity;
  for (const o of options) {
    const n = parseFloat(o.id.replace(",", "."));
    if (Number.isFinite(n) && Math.abs(n - v) < bd) {
      bd = Math.abs(n - v);
      best = o.id;
    }
  }
  return best;
}
/**
 * như `nearestOpt` nhưng số đo cách mọi lựa chọn quá `tol` → trả chính số đo (vd. bố cục tắc ở biến thể giao 0/phút: không được
 * làm tròn thành "120" — chơi thử C, B2)
 */
export function nearestWithin(options: Choice[], v: number, tol: number): string {
  const id = nearestOpt(options, v);
  return Math.abs(parseFloat(id.replace(",", ".")) - v) <= tol ? id : fmtVi(v);
}
/** đáp án biến thể có nằm trong các lựa chọn không (không → bố cục chưa chạy ổn ở biến thể) */
export const variantViable = (spec: Level2, answer: string | undefined) => !!answer && spec.variant2.options.some((o) => o.id === answer);

/**
 * ★3 (hiểu cơ chế): câu "vì sao" đúng VÀ lượt biến thể chạy ổn VÀ dự đoán biến thể khớp số đo của chính bố cục đó (chơi thử A:
 * đoán sai, biến thể "chưa đạt" mà trả lời đúng "vì sao" vẫn được ★3). Đoán sai thì sửa mô hình rồi chạy biến thể lại.
 */
export function insightEarned(spec: Level2, variantAnswer: string | undefined, variantPredict: string | null, whyId: string): boolean {
  return whyId === spec.variant2.why.answer && !!variantPredict && variantViable(spec, variantAnswer) && variantAnswer === variantPredict;
}

/** lựa chọn dạng "a/b" gần cặp số đo nhất */
function nearestPair(options: Choice[], a: number, b: number): string {
  let best = options[0].id;
  let bd = Infinity;
  for (const o of options) {
    const [x, y] = o.id.split("/").map(Number);
    const d = Math.abs(x - a) + Math.abs(y - b);
    if (d < bd) {
      bd = d;
      best = o.id;
    }
  }
  return best;
}

/** số công trình trong bố cục theo loại (cặp = 1 lệnh) */
export function countLayout(layout: Command[], kind: number, p0?: number): number {
  let n = 0;
  for (const c of layout) if (c.k === "place" && c.kind === kind && (p0 === undefined || (c.p0 ?? 0) === p0)) n++;
  return n;
}
const sinkRate = (g: Grade, label: number) => g.sinks.find((s) => s.label === label)?.minPerMin ?? 0;

/**
 * chú thích "d + 1 ô logic = … s" của cặp vượt có lộ đáp án câu dự đoán không: giấu tới khi dự đoán đã KHOÁ (`locked` = đã chạy bàn
 * thử hoặc đã chấm một lượt) — chơi thử D: trước chỉ giấu tới lúc chọn đáp án, mà đáp án còn đổi được → chú thích "6 s" mách đáp án
 */
export function pairTimeHidden(level: string, mode: Mode, predict: string | null, locked = false): boolean {
  const l = LEVEL2_BY_ID[level];
  return !!l && l.predictGate === "pairTime" && mode === "main" && (!predict || !locked);
}

/** áp biến thể lên đặc tả màn (không đổi bản gốc) */
export function withMod(spec: LevelSpec, mod?: SpecMod): LevelSpec {
  if (!mod) return spec;
  return {
    ...spec,
    terrain: [...(spec.terrain ?? []), ...(mod.terrain ?? [])],
    scheds: mod.scheds ?? spec.scheds,
    script: mod.script ?? spec.script,
    tide: mod.tide ?? spec.tide,
    rs5: mod.rs5 ?? spec.rs5,
    pre: [...spec.pre, ...(mod.pre ?? [])],
    tools: (mod.tools ? [...new Set([...spec.tools, ...mod.tools])] : spec.tools).filter((t) => !mod.ban?.includes(t)),
    limits: { ...(spec.limits ?? {}), ...(mod.limits ?? {}) },
  };
}
export function modOf(spec: Level2, mode: Mode): SpecMod | undefined {
  return mode === "variant" ? spec.variant2.mods : mode === "deep" ? spec.deep.mods : undefined;
}
/** dựng mô phỏng của màn theo chế độ (biến thể áp terrain + lệnh param) */
export function buildSim(spec: LevelSpec, mod?: SpecMod, o: SimOptions = {}): FactorySim {
  const sim = makeSim(withMod(spec, mod), o);
  for (const p of mod?.params ?? []) sim.setup(p);
  return sim;
}

/**
 * Kiểm bố cục người chơi trước khi chấm (chống lách phía máy chủ): chỉ lệnh đặt / cặp, đúng công cụ của màn, tham số chuẩn
 * (kho đúng 24 chỗ, nguồn điện đúng 40 / 80 W, bộ chia đúng chế độ được mở, không khoá, không p2). Trả lỗi đầu tiên hoặc null.
 */
export function validateLayout(spec: Level2, layout: Command[], mod?: SpecMod): string | null {
  const tools = new Set<string>(withMod(spec, mod).tools);
  for (const c of layout) {
    if (c.k === "pair") {
      const t = c.kind === KIND.TUNNEL ? "tunnel" : c.kind === KIND.BRIDGE ? "bridge" : "";
      if (!t || !tools.has(t)) return `tool:${t || c.kind}`;
      if (c.locked) return "locked";
      continue;
    }
    if (c.k !== "place") return `cmd:${c.k}`;
    if (c.locked) return "locked";
    if (c.p2) return "p2";
    const p0 = c.p0 ?? 0;
    const p1 = c.p1 ?? 0;
    switch (c.kind) {
      case KIND.BELT:
        if (p0 !== 0 || !tools.has("belt")) return "tool:belt";
        break;
      case KIND.SPLIT:
        if (!tools.has("split") || !spec.splitModes.includes(p0)) return "tool:split";
        break;
      case KIND.CHEST:
        if (!tools.has("chest") || p0 !== CHEST_CAP) return "tool:chest";
        break;
      case KIND.INSERTER: {
        const t = p0 === INS.NORMAL ? "inserter" : p0 === INS.FILTER ? "filterInserter" : p0 === INS.LONG ? "longInserter" : "";
        if (!t || !tools.has(t)) return `tool:${t || "inserter"}`;
        if (p0 !== INS.FILTER && p1) return "param";
        break;
      }
      case KIND.POLE:
        if (!tools.has("pole")) return "tool:pole";
        break;
      case KIND.GEN:
        if (!((p0 === GEN_WIND && tools.has("wind")) || (p0 === GEN_WHEEL && tools.has("wheel")))) return "tool:gen";
        break;
      case KIND.MACHINE: {
        const t = RECIPES[p0]?.key;
        if (!t || !tools.has(t)) return `tool:${t ?? "machine"}`;
        break;
      }
      // ── bộ luật 3 ──
      case KIND.PIPE:
        if (!tools.has("pipe") || p0 || p1) return "tool:pipe";
        break;
      case KIND.PUMP:
        if (!tools.has("pump") || p0 || p1) return "tool:pump";
        break;
      case KIND.TANK:
        if (!tools.has("tank") || p0 !== TANK_CAP) return "tool:tank";
        break;
      case KIND.VALVE:
        if (!tools.has("valve") || p0 || p1 < 0 || p1 > 100) return "tool:valve";
        break;
      case KIND.SENSOR:
        if (!tools.has("sensor") || p0 < 0 || p0 > 4 || p1 < 0 || p1 > 100000) return "tool:sensor";
        break;
      case KIND.GATE:
        if (!tools.has("gate") || p0 < 0 || p0 > 5 || p1 < 0 || p1 > 1000) return "tool:gate";
        break;
      // ── bộ luật 4 ──
      case KIND.LANE:
        if (!tools.has(p0 === 1 ? "oneway" : "lane") || (p0 !== 0 && p0 !== 1) || p1) return `tool:${p0 === 1 ? "oneway" : "lane"}`;
        break;
      case KIND.DOCK:
        if (!tools.has(p0 === 1 ? "dockUnload" : "dockLoad") || (p0 !== 0 && p0 !== 1) || p1 < 0 || p1 > 600) return "tool:dock";
        break;
      case KIND.SIGNAL:
        if (!tools.has(p0 === 1 ? "chain" : "signal") || (p0 !== 0 && p0 !== 1) || p1) return `tool:${p0 === 1 ? "chain" : "signal"}`;
        break;
      case KIND.BARGE:
        if (!tools.has("barge") || p0 || p1) return "tool:barge";
        break;
      // ── bộ luật 5 ──
      case KIND.LAUNCH:
        if (!tools.has(p0 === 1 ? "launchBig" : "launch") || (p0 !== 0 && p0 !== 1) || p1 < 0 || p1 >= LAUNCH_SPEC[p0].period || !Number.isInteger(p1)) return `tool:${p0 === 1 ? "launchBig" : "launch"}`;
        break;
      case KIND.CATCH:
        if (!tools.has("catch") || p0 || p1) return "tool:catch";
        break;
      default:
        return `kind:${c.kind}`;
    }
  }
  return null;
}

export interface RunResult {
  g: Grade | null;
  layout: Command[];
  scen?: ScenResult[];
  err?: string;
}
/** chấm hợp đồng LẠNH: bản đồ khoá (+ biến thể) + bố cục chỉ gồm công trình → khởi động → các cửa sổ (+ ca kịch bản) */
export function runContract(spec: Level2, layout: Command[], mode: Mode = "main"): RunResult {
  const mod = modOf(spec, mode);
  const bad = validateLayout(spec, layout, mod);
  if (bad) return { g: null, layout, err: bad };
  let g: Grade;
  try {
    g = coldRun((o) => buildSim(spec, mod, o), layout, spec.gradeOpts);
  } catch (e) {
    return { g: null, layout, err: String((e as Error).message ?? e) };
  }
  const scen = spec.scenarios?.(layout, spec).map((s) => {
    try {
      return { id: s.id, label: s.label, min: coldRun((o) => buildSim(spec, s.mod ?? mod, o), s.layout, spec.gradeOpts).minPerMin };
    } catch (e) {
      return { id: s.id, label: s.label, min: 0, err: String((e as Error).message ?? e) };
    }
  });
  return { g, layout, scen };
}
/** chấm một bố cục trên bản đồ bất kỳ (bàn thử) */
function benchGrade(spec: LevelSpec, layout: Command[], o: GradeOpts, mod?: SpecMod): Grade {
  return coldRun((x) => buildSim(spec, mod, x), layout, o);
}

/** giá trị một trục (null = không áp dụng) */
export function axisValue(spec: Level2, axis: AxisKey, c: JudgeCtx): number | null {
  const g = c.g;
  switch (axis) {
    case "rate":
      return g.minPerMin;
    case "cost":
      return g.cost;
    case "foot":
      return g.footprint;
    case "tFirst":
      return g.tFirst === null ? null : g.tFirst / SEC;
    case "p95":
      return g.latency.p95 === null ? null : g.latency.p95 / SEC;
    case "newW": {
      let locked = 0;
      for (const p of spec.pre) if (p.kind === KIND.GEN) locked += p.p0 ?? 0;
      return Math.max(0, g.installedW - locked);
    }
    case "load": {
      let w = 0;
      for (const cmd of c.layout) if (cmd.k === "place" && cmd.kind === KIND.MACHINE) w += RECIPES[cmd.p0 ?? 0]?.watts ?? 0;
      return w;
    }
    case "jPerItem":
      return g.jPerItem;
    case "idle": {
      if (!g.idle.length) return null;
      const t = g.idle.reduce((a, m) => a + m.starved + m.outFull + m.noPower, 0);
      return (100 * t) / (g.idle.length * g.ticks);
    }
    case "stock":
      return g.inventory.peak ?? null;
    case "missed":
      return g.missedRelease;
    case "poles":
      return countLayout(c.layout, KIND.POLE);
    case "inserters":
      return countLayout(c.layout, KIND.INSERTER);
    case "robust":
      return c.scen?.length ? Math.min(...c.scen.map((s) => s.min)) : null;
    case "tanks":
      return countLayout(c.layout, KIND.TANK);
    case "waste": {
      // bến thải (nhãn 9): món / phút đổ bỏ
      const w = g.sinks.find((s) => s.label === 9);
      return w ? w.minPerMin : 0;
    }
    case "logic":
      return countLayout(c.layout, KIND.SENSOR) + countLayout(c.layout, KIND.GATE);
  }
}
/** trục: tên, đơn vị, hướng tốt (1 = càng cao càng tốt) */
/** trục: tên dễ hiểu (lớp 6–7 đọc được) + `term` = thuật ngữ chuyên môn trong chú thích (chơi thử A: "Vật tư C, Mặt bằng F, P95" quá khó) */
export const AXES: Record<AxisKey, { name: L2; unit: L2; better: 1 | -1; term?: L2 }> = {
  rate: { name: L("Hàng tới bến", "Delivered"), unit: L("/phút", "/min"), better: 1, term: L("Thông lượng: mức THẤP nhất ở bến (món / phút)", "Throughput: items / min at the LOWEST dock") },
  cost: { name: L("Vật liệu (C)", "Materials (C)"), unit: L("", ""), better: -1, term: L("Vật tư C: tổng giá công trình đã đặt (băng 1, bộ chia 4, kho 10, tay 5…)", "Materials C: total price of what you built (belt 1, splitter 4, buffer 10, inserter 5…)") },
  foot: { name: L("Diện tích (F)", "Area (F)"), unit: L(" ô", " tiles"), better: -1, term: L("Mặt bằng F: số ô công trình chiếm", "Footprint F: tiles your structures cover") },
  tFirst: { name: L("Món đầu tới bến", "First delivery"), unit: L(" s", " s"), better: -1 },
  p95: { name: L("Thời gian giao (95% món)", "Delivery time (95% of items)"), unit: L(" s", " s"), better: -1, term: L("P95 đầu–cuối: thời gian đủ cho 95% số món đi từ nguồn tới bến", "P95 end-to-end: 95% of items go source → dock within this time") },
  newW: { name: L("Nguồn điện mới", "New generation"), unit: L(" W", " W"), better: -1 },
  load: { name: L("Phụ tải lắp", "Installed load"), unit: L(" W", " W"), better: -1, term: L("Tổng công suất máy đã đặt", "Total power of the machines you placed") },
  jPerItem: { name: L("Năng lượng / món", "Energy / item"), unit: L(" J", " J"), better: -1 },
  idle: { name: L("Máy rảnh", "Machine idle"), unit: L(" %", " %"), better: -1 },
  stock: { name: L("Hàng tồn nhiều nhất", "Most items waiting"), unit: L(" món", " items"), better: -1, term: L("Tồn đỉnh: số món trong bãi (băng + kho) lúc đông nhất", "Peak stock: most items in the yard (belts + buffers) at once") },
  missed: { name: L("Phát hụt", "Missed releases"), unit: L("", ""), better: -1 },
  poles: { name: L("Số cột", "Poles"), unit: L("", ""), better: -1 },
  inserters: { name: L("Số tay gắp", "Inserters"), unit: L("", ""), better: -1 },
  robust: { name: L("Ca xấu nhất", "Worst case"), unit: L("/phút", "/min"), better: 1 },
  tanks: { name: L("Số bể", "Tanks"), unit: L("", ""), better: -1 },
  waste: { name: L("Đổ bỏ", "Wasted"), unit: L("/phút", "/min"), better: -1, term: L("Món / phút vào bến thải", "Items / min dumped at the waste dock") },
  logic: { name: L("Ô mạch logic", "Logic blocks"), unit: L("", ""), better: -1 },
};
export const AXIS_ORDER: AxisKey[] = ["rate", "robust", "cost", "foot", "tFirst", "p95", "stock", "missed", "inserters", "poles", "newW", "load", "jPerItem", "idle", "tanks", "waste", "logic"];

// ═════════════════════════ MÀN 4 · Nhịp Qua Khe ═════════════════════════

const L4_SRC: [number, number] = [1, 8];
/** ngân sách vật tư của biến thể sâu màn 4 (chia đều ba ngả với bộ chia sát vách: 55) */
const L4_DEEP_C = 55;
const l4East = [...route([[10, 4], [10, 7]], 1), ...route([[10, 8], [21, 8]])];
const L4: Level2 = {
  id: "slots",
  n: 4,
  island: "binhluu",
  ruleset: 2,
  name: L("Nhịp Qua Khe", "Rhythm Through the Slots"),
  goal: L("Đưa 120 kiện/phút qua vách. Vách có 3 ổ, mỗi ổ chỉ lắp được một tay gắp.", "Move 120 crates/min through the wall. It has only 3 slots — each takes one inserter."),
  band: L("Lớp 6–7", "Grades 6–7"),
  W: 24,
  H: 17,
  terrain: [
    { x0: 9, y0: 0, x1: 9, y1: 16, land: false },
    { x0: 9, y0: 4, x1: 9, y1: 4, land: true, slot: true },
    { x0: 9, y0: 8, x1: 9, y1: 8, land: true, slot: true },
    { x0: 9, y0: 12, x1: 9, y1: 12, land: true, slot: true },
    { x0: 13, y0: 6, x1: 15, y1: 6, land: false },
    { x0: 13, y0: 10, x1: 15, y1: 10, land: false },
  ],
  pre: [
    { kind: KIND.SOURCE, x: L4_SRC[0], y: L4_SRC[1], dir: 0, p0: ITEM.CRATE, p1: per(120), locked: true },
    { kind: KIND.SINK, x: 22, y: 8, dir: 0, p0: ITEM.CRATE, p1: 0, locked: true },
  ],
  tools: ["belt", "split", "inserter"],
  limits: { inserter: 3 },
  splitModes: [SPLIT_MODE.RR],
  warm: 90 * SEC,
  win: 60 * SEC,
  gradeOpts: { warm: 90 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CRATE }] },
  axes: ["rate", "cost"],
  predict: {
    q: L("Một tay gắp thường chuyển 1 kiện mất 1 s (quay đi 10 tick + quay về 10 tick, 20 tick = 1 s). Nguồn luôn có hàng, bến luôn thoáng. Mỗi phút bến nhận mấy kiện?", "One plain inserter: each move of 1 crate takes 1 s (10 ticks out + 10 back, 20 ticks = 1 s). The source always has stock, the dock is clear. How many crates per minute reach the dock?"),
    options: opt("60", "120", "240"),
    answer: "60",
  },
  bench: {
    note: L("Bàn thử: nguồn → băng → MỘT tay ở ổ giữa → băng → bến", "Bench: source → belt → ONE inserter in the middle slot → belt → dock"),
    run: () => benchGrade(L4, [...route([[2, 8], [8, 8]]), ins(9, 8, 0), ...route([[10, 8], [21, 8]])], L4.gradeOpts).minPerMin,
    option: (v) => nearestOpt(L4.predict.options, v),
    unit: L("kiện/phút", "crates/min"),
  },
  judge: ({ g, layout }) => {
    const r = g.minPerMin;
    const k = countLayout(layout, KIND.INSERTER);
    return {
      pass: r >= 110,
      opt: r >= 118 && g.cost <= 40,
      lines: [L(`Bến: thấp nhất ${fmtVi(r)} kiện/phút (cần ≥ 110)`, `Dock: ${fmt(r)} crates/min in the lower minute (need ≥ 110)`), L(`${k} tay gắp · vật tư C = ${g.cost}`, `${k} inserters · materials C = ${g.cost}`)],
    };
  },
  stars: {
    pass: L("Bến ≥ 110 kiện/phút trong cả hai phút đo", "Dock ≥ 110 crates/min in both measured minutes"),
    opt: L("≥ 118/phút với vật tư C ≤ 40 (rút ngắn đường cấp)", "≥ 118/min with materials C ≤ 40 (lean feeding)"),
    insight: L("Biến thể nguồn 150/phút: dự đoán theo bố cục, đo rồi giải thích phần dư", "Variant source 150/min: predict for your layout, measure, explain the surplus"),
  },
  why: ({ g, layout, mode }) => {
    const k = countLayout(layout, KIND.INSERTER);
    const src = mode === "main" || !mode ? 120 : 150;
    const cap = k * 60;
    const busy = g.inserters.length ? Math.round((100 * Math.max(...g.inserters.map((i) => i.moves))) / ((g.ticks / SEC / 60) * 60)) : 0;
    const by = cap < src ? L(`tay gắp là nút thắt: min(${src}, ${cap}) = ${cap}`, `the inserters are the bottleneck: min(${src}, ${cap}) = ${cap}`) : L(`nguồn là nút thắt: min(${src}, ${cap}) = ${src}`, `the source is the bottleneck: min(${src}, ${cap}) = ${src}`);
    const short = g.minPerMin < Math.min(src, cap) - 2 ? L(` Đo thấp hơn trần vì có tay thiếu hàng.`, ` You measured below the ceiling — some inserter is not fed enough.`) : L("", "");
    return L(
      `Mỗi tay quay 10 + 10 tick → tối đa 60 kiện/phút. Với ${k} tay → trần ${cap}; nguồn ${src}/phút → ${by.vi}. Đo được ${fmtVi(g.minPerMin)}; tay bận nhất hoạt động ${busy}% thời gian.${short.vi}`,
      `Each inserter swings 10 + 10 ticks → at most 60 crates/min. You used ${k} → ceiling ${cap}; source ${src}/min → ${by.en}. Measured ${fmt(g.minPerMin)}; the busiest inserter ran at ${busy}%.${short.en}`,
    );
  },
  formula: "min(120, k × 60)",
  hint: L("Một tay chỉ chuyển 60/phút → cần 2 ổ. Băng phải DỪNG ngay trước ổ (hoặc chạy ngang qua ổ). Xoay tay về phía bến (ô xanh dương = LẤY, xanh lá = THẢ).", "One inserter moves only 60/min → use 2 slots. A belt must end at (or run past) the tile just before a slot; point the inserter's arrow toward the dock (blue tile = PICK, green = DROP)."),
  variant2: {
    label: L("Nguồn 150/phút", "Source 150/min"),
    desc: L("Nguồn tăng lên 150 kiện/phút. Giữ nguyên bố cục.", "The source rises to 150 crates/min; same layout."),
    mods: { params: [{ k: "param", x: L4_SRC[0], y: L4_SRC[1], p1: per(150) }] },
    q: L("Nguồn 150 kiện/phút. Giữ bố cục CỦA BẠN, bến nhận bao nhiêu/phút?", "Source at 150 crates/min, YOUR layout unchanged. What does the dock receive per minute?"),
    options: opt("120", "150", "180"),
    answerOf: ({ g }) => nearestWithin(opt("120", "150", "180"), g.minPerMin, 10),
    formula: "min(150, k × 60)",
    why: {
      q: L("Bến chỉ nhận 120 khi nguồn 150. 30 kiện/phút còn lại ở đâu?", "If the dock gets only 120 while the source offers 150, where do the other 30/min go?"),
      options: [
        { id: "a", label: "Nguồn nhả chậm lại — hàng dồn ngược về cửa nguồn / Source slows — stock backs up to it" },
        { id: "b", label: "Rơi khỏi băng / Fall off the belt" },
        { id: "c", label: "Nằm trong tay gắp / Pile up inside inserters" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Dây chuyền đóng gói cần 75 món/phút, mỗi cửa chuyển tối đa 50/phút. Cần ít nhất mấy cửa?", "Transfer: a packing line needs 75 items/min; each gate moves at most 50/min. How many gates at least?"),
    options: opt("1", "2", "3"),
    answer: "2",
  },
  deep: {
    label: L("Điều độ và chia đều", "Scheduling & fairness"),
    goal: L(
      `Nguồn 150/phút, dùng cả 3 ổ. Đạt ≥ 148/phút VÀ số lần chuyển của ba tay trong mỗi phút đo chênh nhau ≤ 1 (chia đều ba nhánh) VÀ vật tư C ≤ ${L4_DEEP_C} (mẫu "ba ngả" ở hợp đồng chính tốn 61). Cấp nối tiếp ít tốn băng nhưng ưu tiên tay đầu. Muốn chia đều, hãy tìm chỗ đặt bộ chia để rút ngắn các nhánh.`,
      `Source 150/min, use all 3 slots. Reach ≥ 148/min AND, in each measured minute, the three inserters' move counts differ by ≤ 1 (balanced three-way split) AND materials C ≤ ${L4_DEEP_C} (the main contract's "three ways" design costs 61). Serial feeding is cheap but the first inserter always wins; balance costs belts — find where the splitter makes the branches shortest.`,
    ),
    kind: "play",
    mods: { params: [{ k: "param", x: L4_SRC[0], y: L4_SRC[1], p1: per(150) }] },
    evaluate: ({ layout }) => {
      const r = runContract(L4, layout, "deep");
      if (!r.g) return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const g = r.g;
      const w = g.inserters.map((i) => i.perWindow);
      let spread = 0;
      for (let k = 0; k < (w[0]?.length ?? 0); k++) {
        const col = w.map((a) => a[k]);
        spread = Math.max(spread, Math.max(...col) - Math.min(...col));
      }
      const ok = g.minPerMin >= 148 && g.inserters.length === 3 && spread <= 1 && g.cost <= L4_DEEP_C;
      return {
        ok,
        lines: [
          L(`Bến ${fmtVi(g.minPerMin)}/phút (cần ≥ 148)`, `Dock ${fmt(g.minPerMin)}/min (need ≥ 148)`),
          L(`Lượt chuyển mỗi phút: ${w.map((a) => a.join("/")).join(" · ")} → chênh lớn nhất ${spread} (cần ≤ 1)`, `Moves per minute: ${w.map((a) => a.join("/")).join(" · ")} → max spread ${spread} (need ≤ 1)`),
          L(`Vật tư C = ${g.cost} (cần ≤ ${L4_DEEP_C})`, `Materials C = ${g.cost} (need ≤ ${L4_DEEP_C})`),
        ],
      };
    },
  },
  refs: [
    { id: "split2", name: L("Chia hai ngả tới hai ổ", "Split to two slots"), layout: [...route([[2, 8], [3, 8]]), place(4, 8, KIND.SPLIT, 0), ...route([[5, 8], [8, 8]]), ...route([[4, 7], [4, 4], [8, 4]]), ins(9, 4, 0), ins(9, 8, 0), ...l4East], expect: { rate: 120, cost: 44, foot: 33 } },
    { id: "serial", name: L("Một tuyến cấp chạy dọc hai ổ", "One feeder running past two slots"), layout: [...route([[2, 8], [7, 8]]), ...route([[8, 8], [8, 4]], 3), ins(9, 8, 0), ins(9, 4, 0), ...l4East], expect: { rate: 120, cost: 37, foot: 29 } },
    {
      id: "split3",
      name: L("Ba ngả đều tới ba ổ", "Three even ways to three slots"),
      layout: [...route([[2, 8], [3, 8]]), place(4, 8, KIND.SPLIT, 0), ...route([[5, 8], [8, 8]]), ...route([[4, 7], [4, 4], [8, 4]]), ...route([[4, 9], [4, 12], [8, 12]]), ins(9, 4, 0), ins(9, 8, 0), ins(9, 12, 0), ...route([[10, 4], [10, 7]], 1), ...route([[10, 12], [10, 9]], 3), ...route([[10, 8], [21, 8]])],
      expect: { rate: 120, cost: 61, foot: 46 },
    },
  ],
  ...NO_TEXT,
};

// ═════════════════════════ MÀN 5 · Màu Đi, Màu Ở ═════════════════════════

const L5: Level2 = {
  id: "sort",
  n: 5,
  island: "binhluu",
  ruleset: 2,
  name: L("Màu Đi, Màu Ở", "The Colour That Goes, the Colour That Stays"),
  goal: L(
    "Kiện và cát đi CÙNG một băng. Tách kiện về bến A, cát về bến B (mỗi loại 30/phút). Để đặt TAY LỌC, chọn Tay, chọn \"Tay lọc\" rồi chọn món ở dải trên thanh công cụ (phím C đổi món).",
    "Crates and sand arrive on ONE belt. Sort them: dock A gets the crates, dock B the sand (30/min each). The FILTER inserter is in the Inserter group: pick Inserter, then \"Filter\" and its item in the strip above the toolbar (C cycles the item).",
  ),
  band: L("Lớp 6–8", "Grades 6–8"),
  W: 26,
  H: 17,
  terrain: [
    // khu nguồn khoá (không lấy trộm trước điểm trộn)
    { x0: 0, y0: 0, x1: 7, y1: 16, land: false },
    { x0: 1, y0: 5, x1: 4, y1: 5, land: true },
    { x0: 4, y0: 5, x1: 4, y1: 11, land: true },
    { x0: 1, y0: 11, x1: 4, y1: 11, land: true },
    { x0: 4, y0: 8, x1: 7, y1: 8, land: true },
    { x0: 14, y0: 1, x1: 16, y1: 2, land: false },
    { x0: 14, y0: 14, x1: 16, y1: 15, land: false },
    // bến có cửa băng (nhận qua băng dẫn, không đặt tay thẳng vào bến)
    { x0: 23, y0: 3, x1: 25, y1: 3, land: false },
    { x0: 23, y0: 5, x1: 25, y1: 5, land: false },
    { x0: 24, y0: 4, x1: 25, y1: 4, land: false },
    { x0: 23, y0: 11, x1: 25, y1: 11, land: false },
    { x0: 23, y0: 13, x1: 25, y1: 13, land: false },
    { x0: 24, y0: 12, x1: 25, y1: 12, land: false },
  ],
  pre: [
    { kind: KIND.SOURCE, x: 1, y: 5, dir: 0, p0: ITEM.CRATE, p1: per(30), locked: true },
    { kind: KIND.SOURCE, x: 1, y: 11, dir: 0, p0: ITEM.SAND, p1: per(30), locked: true },
    lockBelt(2, 5, 0),
    lockBelt(3, 5, 0),
    lockBelt(4, 5, 1),
    lockBelt(4, 6, 1),
    lockBelt(4, 7, 1),
    lockBelt(4, 8, 0),
    lockBelt(2, 11, 0),
    lockBelt(3, 11, 0),
    lockBelt(4, 11, 3),
    lockBelt(4, 10, 3),
    lockBelt(4, 9, 3),
    lockBelt(5, 8, 0),
    lockBelt(6, 8, 0),
    lockBelt(7, 8, 0),
    { kind: KIND.SINK, x: 23, y: 4, dir: 0, p0: ITEM.CRATE, p1: 0, locked: true },
    lockBelt(21, 4, 0),
    lockBelt(22, 4, 0),
    { kind: KIND.SINK, x: 23, y: 12, dir: 0, p0: ITEM.SAND, p1: 1, locked: true },
    lockBelt(21, 12, 0),
    lockBelt(22, 12, 0),
  ],
  tools: ["belt", "split", "inserter", "filterInserter"],
  limits: { filterInserter: 4 },
  splitModes: [SPLIT_MODE.RR],
  filterItems: [ITEM.SAND, ITEM.CRATE],
  warm: 90 * SEC,
  win: 60 * SEC,
  gradeOpts: { warm: 90 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CRATE }, { label: 1, item: ITEM.SAND }] },
  axes: ["rate", "cost"],
  predict: {
    q: L("Băng chở lẫn 60 món/phút (30 kiện + 30 cát). Đặt một tay LỌC cát cạnh băng, kiện đi thẳng. Hai bến đều thoáng. Bến cát nhận bao nhiêu/phút?", "A mixed stream of 60/min (30 crates + 30 sand). One FILTER inserter for sand beside the belt, crates go straight on, both docks clear. How much sand reaches dock B per minute?"),
    options: opt("0", "30", "60"),
    answer: "30",
  },
  bench: {
    note: L("Bàn thử: tay lọc ở (9,9) lấy cát từ băng chở lẫn, kiện đi thẳng về bến A", "Bench: sand filter inserter at (9,9) picks from the mixed line; crates continue to dock A"),
    run: () => sinkRate(benchGrade(L5, L5_SIDE, L5.gradeOpts), 1),
    option: (v) => nearestOpt(L5.predict.options, v),
    unit: L("cát/phút", "sand/min"),
  },
  judge: ({ g, layout }) => {
    const a = sinkRate(g, 0);
    const b = sinkRate(g, 1);
    const nf = countLayout(layout, KIND.INSERTER, INS.FILTER);
    return {
      pass: a >= 29 && b >= 29,
      opt: a >= 30 && b >= 30 && nf <= 1,
      lines: [L(`Bến A (kiện): ${fmtVi(a)}/phút · bến B (cát): ${fmtVi(b)}/phút (mỗi bến cần ≥ 29)`, `Dock A (crates): ${fmt(a)}/min · dock B (sand): ${fmt(b)}/min (each needs ≥ 29)`), L(`${nf} tay lọc · vật tư C = ${g.cost}`, `${nf} filter inserters · materials C = ${g.cost}`)],
    };
  },
  stars: {
    pass: L("Mỗi bến ≥ 29 món đúng loại/phút", "Each dock ≥ 29 correct items/min"),
    opt: L("Dùng MỘT tay lọc, cả hai bến đủ 30", "Both docks at 30 with only ONE filter inserter"),
    insight: L("Biến thể cát 40/phút: dự đoán cho bến B, đo rồi giải thích", "Variant sand 40/min: predict your dock B, measure, explain"),
  },
  why: ({ g, layout }) => {
    const nf = countLayout(layout, KIND.INSERTER, INS.FILTER);
    const moves = g.inserters.map((i) => Math.round(i.moves / (g.ticks / SEC / 60))).join(" · ");
    return L(
      `Tay lọc chỉ gắp đúng món đã chọn. Các món khác tiếp tục đi trên băng. Có ${nf} tay lọc, mỗi tay chuyển ${moves} món/phút (tối đa 60). Bến A ${fmtVi(sinkRate(g, 0))}, bến B ${fmtVi(sinkRate(g, 1))}.`,
      `A filter inserter only picks the matching item; others ride on — the main line never stops. You used ${nf} filter inserter(s), moving ${moves} items/min each (ceiling 60). Dock A ${fmt(sinkRate(g, 0))}, dock B ${fmt(sinkRate(g, 1))}.`,
    );
  },
  formula: "B = min(30, 60 × k)",
  // gợi ý theo bố cục THẬT (chơi thử D: tay lọc chọn nhầm món mà gợi ý vẫn nói về tay THƯỜNG — sai bệnh)
  hintOf: ({ layout }) => {
    const at = new Map<string, { kind: number; dir: number; p0: number }>();
    for (const p of L5.pre) at.set(`${p.x},${p.y}`, { kind: p.kind, dir: p.dir, p0: p.p0 ?? 0 });
    for (const c of layout) if (c.k === "place") at.set(`${c.x},${c.y}`, { kind: c.kind, dir: c.dir ?? 0, p0: c.p0 ?? 0 });
    const name = (it: number) => (it === ITEM.CRATE ? L("KIỆN", "CRATES") : L("CÁT", "SAND"));
    for (const c of layout) {
      if (c.k !== "place" || c.kind !== KIND.INSERTER || c.p0 !== INS.FILTER) continue;
      // lần theo băng từ ô thả của tay lọc tới bến
      let x = c.x + DX[c.dir];
      let y = c.y + DY[c.dir];
      for (let i = 0; i < 200; i++) {
        const e = at.get(`${x},${y}`);
        if (!e) break;
        if (e.kind === KIND.SINK) {
          const want = e.p0;
          if (want && want !== (c.p1 ?? 0)) {
            const [f, w] = [name(c.p1 ?? 0), name(want)];
            return {
              ...L(
                `Tay lọc (vòng vàng nhấp nháy) đang lọc ${f.vi} nhưng thả vào tuyến dẫn tới bến chỉ nhận ${w.vi}. Bến từ chối nên tuyến tắc. Dùng công cụ Xem, chạm tay lọc rồi đổi sang ${w.vi} (hoặc bấm C khi đặt).`,
                `Your filter inserter (blinking amber ring) picks ${f.en} but drops onto the line to the dock that only takes ${w.en} — the dock refuses and the line jams. Tap the filter inserter (Inspect) and set its item to ${w.en} (or press C while placing).`,
              ),
              at: { x: c.x, y: c.y },
            };
          }
          break;
        }
        if (e.kind !== KIND.BELT) break;
        x += DX[e.dir];
        y += DY[e.dir];
      }
    }
    // còn lại: để chẩn đoán nối chung (đầu cụt, vòng kín…) rồi gợi ý chung của màn quyết định
    return null;
  },
  hint: L("Tay THƯỜNG gắp món đầu tiên dù là loại nào → hàng lại lẫn. Tay LỌC chỉ gắp món đã chọn (chạm tay để xem / đổi món). Đặt tay lọc cạnh băng chở lẫn, dẫn món được gắp về đúng bến. Loại kia đi thẳng về bến còn lại.", "A PLAIN inserter grabs whatever comes first → it re-mixes; a FILTER inserter takes only its chosen item (tap it to see / change the item). Put the filter beside the mixed line, dropping toward that item's dock; let the other type run straight to its own dock."),
  variant2: {
    label: L("Cát 40/phút", "Sand 40/min"),
    desc: L("Mỏ cát tăng lên 40/phút, kiện vẫn 30.", "The sand pit rises to 40/min; crates stay at 30."),
    mods: { params: [{ k: "param", x: 1, y: 11, p1: per(40) }] },
    q: L("Cát 40/phút. Giữ bố cục CỦA BẠN, bến cát nhận bao nhiêu/phút?", "Sand at 40/min, YOUR layout unchanged. How much reaches the sand dock per minute?"),
    options: opt("0", "30", "40"),
    answerOf: ({ g }) => nearestWithin(opt("0", "30", "40"), sinkRate(g, 1), 4),
    formula: "B = min(40, 60 × k)",
    why: {
      q: L("Vì sao một tay lọc vẫn theo kịp 40 cát/phút?", "Why can one filter inserter still keep up with 40 sand/min?"),
      options: [
        { id: "a", label: "Trần tay 60/phút > 40 cát/phút / Inserter ceiling 60 > 40" },
        { id: "b", label: "Băng 240 > 70 món/phút / Belt 240 > 70" },
        { id: "c", label: "Bến cát nhận nhanh hơn / The sand dock is faster" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Kho FIFO có kiện đứng đầu, cát xếp sau. Mặt xuất chỉ có tay lọc CÁT. Khi nào cát ra được?", "Transfer: a FIFO buffer holds a crate at the head, sand behind it. Only a SAND filter inserter sits on its output. When does sand come out?"),
    options: [
      { id: "now", label: "Ngay / Right away" },
      { id: "never", label: "Không bao giờ — kiện ở đầu chặn / Never — the head crate blocks" },
      { id: "later", label: "Sau 1 phút / After a minute" },
    ],
    answer: "never",
  },
  deep: {
    label: L("Logic Boolean của tay lọc", "Boolean logic of a filter inserter"),
    goal: L(
      "Ô lấy luôn có hàng. Món có khớp bộ lọc? Ô đích còn chỗ? Dự đoán tay lọc cát làm gì trong mỗi ca. Mô phỏng đủ 4 ca, kiểm tra có hụt món không. Cần đúng 4/4.",
      "Four cases, the pick tile always holds an item: (type matches?, destination has room?). Predict the sand filter inserter's behaviour in each; the sim runs all four and checks conservation. Pass: 4/4.",
    ),
    kind: "quiz",
    quiz: [
      { id: "mr", q: L("Khớp loại · đích còn chỗ", "Match · room at destination"), options: BOOL_OPTS() },
      { id: "mf", q: L("Khớp loại · đích đầy", "Match · destination full"), options: BOOL_OPTS() },
      { id: "nr", q: L("Không khớp · đích còn chỗ", "No match · room"), options: BOOL_OPTS() },
      { id: "nf", q: L("Không khớp · đích đầy", "No match · full"), options: BOOL_OPTS() },
    ],
    evaluate: ({ answers }) => {
      const truth = boolCases();
      const right = Object.entries(truth).filter(([k, v]) => answers?.[k] === v.outcome).length;
      const conserved = Object.values(truth).every((v) => v.conserved);
      return {
        ok: right === 4 && conserved,
        lines: [
          L(`Đúng ${right}/4 ca · bảo toàn món: ${conserved ? "có" : "KHÔNG"}`, `${right}/4 cases right · items conserved: ${conserved ? "yes" : "NO"}`),
          L(
            `Mô phỏng: ${Object.entries(truth).map(([k, v]) => `${k}=${OUTCOME[v.outcome].vi}`).join(" · ")}`,
            `Sim: ${Object.entries(truth).map(([k, v]) => `${k}=${OUTCOME[v.outcome].en}`).join(" · ")}`,
          ),
        ],
      };
    },
  },
  refs: [
    { id: "side", name: L("Một tay lọc cạnh tuyến, kiện đi thẳng", "One side filter, crates run straight"), layout: [], expect: { rate: 30, cost: 37, foot: 32 } },
    { id: "hub", name: L("Ngõ cụt với hai tay lọc đối diện", "Dead-end hub, two opposed filters"), layout: [...route([[8, 8], [12, 8]]), ins(12, 7, 3, INS.FILTER, ITEM.CRATE), ins(12, 9, 1, INS.FILTER, ITEM.SAND), ...route([[12, 6], [12, 4], [20, 4]]), ...route([[12, 10], [12, 12], [20, 12]])], expect: { rate: 30, cost: 39, foot: 29 } },
    { id: "pullCrates", name: L("Lọc KIỆN ra, cát đi thẳng", "Pull the CRATES off, sand runs straight"), layout: [...route([[8, 8], [19, 8]]), ...route([[20, 8], [20, 12]], 0), ins(9, 7, 3, INS.FILTER, ITEM.CRATE), ...route([[9, 6], [9, 4], [20, 4]])], expect: { rate: 30, cost: 37, foot: 32 } },
  ],
  ...NO_TEXT,
};
const L5_SIDE: Command[] = [...route([[8, 8], [19, 8]]), ...route([[20, 8], [20, 4]], 0), ins(9, 9, 1, INS.FILTER, ITEM.SAND), ...route([[9, 10], [9, 12], [20, 12]])];
L5.refs[0].layout = L5_SIDE;

const OUTCOME: Record<string, L2> = {
  drop: L("lấy rồi thả", "pick & drop"),
  hold: L("lấy rồi giữ", "pick & hold"),
  pass: L("để món đi qua", "let it pass"),
};
function BOOL_OPTS(): Choice[] {
  return [
    { id: "drop", label: "Lấy rồi thả / Pick & drop" },
    { id: "hold", label: "Lấy rồi giữ / Pick & hold" },
    { id: "pass", label: "Để đi qua / Let it pass" },
  ];
}
/** bốn ca Boolean (khớp × đích sẵn sàng) chạy trên mô phỏng thật: tay lọc cát lấy từ băng đi qua, thả lên băng tới bến (mở / đóng) */
export function boolCases(): Record<string, { outcome: string; conserved: boolean }> {
  const out: Record<string, { outcome: string; conserved: boolean }> = {};
  for (const [id, match, ready] of [
    ["mr", true, true],
    ["mf", true, false],
    ["nr", false, true],
    ["nf", false, false],
  ] as const) {
    const sim = new FactorySim(8, 5, { ruleset: 2 });
    // tuyến chính: (1,2)→(6,2) tới bến nhận mọi món; tay lọc cát (3,3) hướng Nam lấy (3,2) thả (3,4) → băng → bến (đóng = bến chỉ nhận màng)
    for (let x = 1; x <= 5; x++) sim.setup({ k: "place", x, y: 2, kind: KIND.BELT, dir: 0 });
    sim.setup({ k: "place", x: 6, y: 2, kind: KIND.SINK, dir: 0 });
    sim.setup({ k: "place", x: 3, y: 3, kind: KIND.INSERTER, dir: 1, p0: INS.FILTER, p1: ITEM.SAND });
    sim.setup({ k: "place", x: 3, y: 4, kind: KIND.BELT, dir: 0 });
    sim.setup({ k: "place", x: 4, y: 4, kind: KIND.SINK, dir: 0, p0: ready ? 0 : ITEM.MEMBRANE });
    if (!ready) {
      // đích đầy: lấp băng thả bằng món khác loại (bến đóng không nhận) → không còn chỗ
      for (const o of [0, 30, 60, 90, 120]) sim.seed(3, 4, ITEM.CRATE, o);
    }
    sim.seed(1, 2, match ? ITEM.SAND : ITEM.CRATE, 60);
    const before = sim.itemsOnBelts() + sim.itemsInside();
    const ie = sim.entAt(3, 3);
    sim.run(200);
    const mainSink = sim.entAt(6, 2);
    const side = sim.entAt(4, 4);
    const delivered = sim.crafts[mainSink] + sim.crafts[side];
    const after = sim.itemsOnBelts() + sim.itemsInside() + delivered;
    const held = sim.held[ie] > 0;
    const outcome = held ? "hold" : sim.crafts[ie] > 0 ? "drop" : "pass";
    out[id] = { outcome, conserved: before === after && sim.lost === 0 };
  }
  return out;
}

// ═════════════════════════ MÀN 6 · Phần Nước Giữ Lại ═════════════════════════

const l6Core = route([[12, 6], [16, 6], [16, 4], [21, 4]]);
/** nguồn cát màn 6 theo bản đồ đã chấm: hợp đồng 42, biến thể 24, sâu 60 */
const l6Src = (mode?: Mode) => (mode === "variant" ? 24 : mode === "deep" ? 60 : 42);
const l6Sand = route([[10, 7], [10, 10], [21, 10]]);
const L6_PRIO: Command[] = [...route([[2, 6], [9, 6]]), place(10, 6, KIND.SPLIT, 0, SPLIT_MODE.PRIORITY, 1), ...l6Sand, ...l6Core];
const L6: Level2 = {
  id: "priority",
  n: 6,
  island: "binhluu",
  ruleset: 2,
  name: L("Phần Nước Giữ Lại", "The Share That Stays"),
  goal: L("Ưu tiên cấp cát cho lò ép (15/phút), đưa cát dư về bến B và lõi về bến A.", "The press gets sand first (15/min); the surplus sand goes to dock B. Dock A takes the cores."),
  band: L("Lớp 7–9", "Grades 7–9"),
  W: 24,
  H: 15,
  terrain: [
    { x0: 12, y0: 2, x1: 15, y1: 3, land: false },
    { x0: 12, y0: 12, x1: 15, y1: 13, land: false },
  ],
  pre: [
    { kind: KIND.SOURCE, x: 1, y: 6, dir: 0, p0: ITEM.SAND, p1: per(42), locked: true },
    { kind: KIND.MACHINE, x: 11, y: 6, dir: 0, p0: RECIPE.PRESS, locked: true },
    { kind: KIND.SINK, x: 22, y: 4, dir: 0, p0: ITEM.CORE, p1: 0, locked: true },
    { kind: KIND.SINK, x: 22, y: 10, dir: 0, p0: ITEM.SAND, p1: 1, locked: true },
  ],
  tools: ["belt", "split", "inserter", "chest"],
  splitModes: [SPLIT_MODE.RR, SPLIT_MODE.PRIORITY],
  warm: 120 * SEC,
  win: 60 * SEC,
  gradeOpts: { warm: 120 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CORE }, { label: 1, item: ITEM.SAND }] },
  axes: ["rate", "cost"],
  predict: {
    q: L("Lò ép: 1 cát → 1 lõi mỗi 4 s (tối đa 15/phút). Đặt bộ chia sát lò, ƯU TIÊN ngả THẲNG vào lò và dẫn một ngả khác về bến cát. Nguồn 42 cát/phút. Khi ổn định, lõi / cát dư mỗi phút là bao nhiêu?", "Press: 1 sand → 1 core every 4 s (at most 15/min). A splitter right before the press, its STRAIGHT way PRIORITISED into the machine, another way to the sand dock. Source 42 sand/min. At steady state, cores / surplus sand per minute?"),
    options: opt("14/28", "15/27", "21/21"),
    answer: "15/27",
  },
  bench: {
    note: L("Bàn thử: bộ chia ưu tiên ngả trước ở (10,6)", "Bench: priority splitter (front way) at (10,6)"),
    run: () => {
      const g = benchGrade(L6, L6_PRIO, L6.gradeOpts);
      return sinkRate(g, 0) * 1000 + sinkRate(g, 1);
    },
    option: (v) => nearestPair(L6.predict.options, Math.floor(v / 1000), v % 1000),
    unit: L("lõi / cát mỗi phút", "cores / sand per min"),
  },
  judge: ({ g, layout, mode }) => {
    const a = sinkRate(g, 0);
    const b = sinkRate(g, 1);
    const dev = countLayout(layout, KIND.SPLIT) + countLayout(layout, KIND.INSERTER);
    const src = l6Src(mode);
    // ngưỡng theo nguồn của bản đồ đã chấm: lõi ≥ min(15, nguồn) − 1, cát dư ≥ nguồn − 15 − 1 (chơi thử A: biến thể 24 vẫn đòi ≥ 26)
    const needA = Math.min(15, src) - 1;
    const needB = Math.max(0, src - 15) - 1;
    return {
      pass: a >= needA && b >= needB,
      opt: a >= needA + 1 && b >= needB + 1 && dev <= 1,
      lines: [L(`Nguồn ${src} cát/phút · lõi: ${fmtVi(a)}/phút (cần ≥ ${needA}) · cát dư: ${fmtVi(b)}/phút (cần ≥ ${needB})`, `Source ${src} sand/min · cores: ${fmt(a)}/min (need ≥ ${needA}) · surplus sand: ${fmt(b)}/min (need ≥ ${needB})`), L(`${dev} thiết bị phân phối · C = ${g.cost}`, `${dev} distribution device(s) · C = ${g.cost}`)],
    };
  },
  stars: {
    pass: L("Mỗi phút: lõi ≥ 14, cát dư ≥ 26", "Cores ≥ 14 and surplus sand ≥ 26 per minute"),
    opt: L("Đủ 15 / 27 với tối đa MỘT bộ chia hoặc tay gắp", "Full 15 / 27 with at most ONE distribution device (splitter or inserter)"),
    insight: L("Biến thể nguồn 24/phút: dự đoán lõi / cát theo bố cục, đo rồi giải thích", "Variant source 24/min: predict your cores / sand, measure, explain"),
  },
  why: ({ g, mode }) => {
    const a = sinkRate(g, 0);
    const b = sinkRate(g, 1);
    const src = l6Src(mode);
    const m = g.idle[0];
    const busy = m ? Math.round((100 * m.working) / g.ticks) : 0;
    return L(
      `Lò ép dùng tối đa 15 cát/phút (mẻ 4 s), kho đầu vào chứa 2 cát. Khi kho đầy, cát rẽ sang nhánh dư. Nguồn ${src}/phút. Đo được lõi ${fmtVi(a)}, cát dư ${fmtVi(b)} (= ${src} − ${fmtVi(a)}), lò bận ${busy}%.`,
      `The press can only use 15 sand/min (4 s batches) and holds 2 in its input: once full it refuses and sand turns to the surplus branch. Source ${src}/min. Measured: cores ${fmt(a)}, surplus ${fmt(b)} (= ${src} − ${fmt(a)}), machine busy ${busy}%.`,
    );
  },
  formula: "42 − min(42, 15) = 27",
  hint: L("Dùng công cụ Xem, chạm bộ chia → chọn Ưu tiên ngả Trước. Dẫn ngả ưu tiên vào lò, ngả kia về bến cát.", "Tap the splitter (View tool) → choose Priority: Front. The priority way feeds the press; another way runs to the sand dock."),
  variant2: {
    label: L("Nguồn 24/phút", "Source 24/min"),
    desc: L("Mỏ cát giảm còn 24/phút.", "The sand pit drops to 24/min."),
    mods: { params: [{ k: "param", x: 1, y: 6, p1: per(24) }] },
    q: L("Nguồn còn 24 cát/phút. Giữ bố cục CỦA BẠN. Mỗi phút có bao nhiêu lõi / cát dư?", "Source down to 24 sand/min, YOUR layout unchanged. Cores / surplus sand per minute?"),
    options: opt("15/9", "12/12", "8/16"),
    answerOf: ({ g }) => {
      const a = sinkRate(g, 0);
      const b = sinkRate(g, 1);
      const id = nearestPair(opt("15/9", "12/12", "8/16"), a, b);
      const [x, y] = id.split("/").map(Number);
      return Math.abs(x - a) + Math.abs(y - b) <= 3 ? id : `${fmtVi(a)}/${fmtVi(b)}`;
    },
    formula: { vi: "ưu tiên: 24 − min(24, 15) = 9 · luân phiên 2 ngả: 24 ÷ 2 = 12", en: "priority: 24 − min(24, 15) = 9 · round-robin, 2 ways: 24 ÷ 2 = 12" },
    why: {
      q: L("Sao chia ưu tiên cho 15/9, còn luân phiên hai ngả cho 12/12?", "Why does priority give 15/9 but a two-way round-robin 12/12?"),
      options: [
        { id: "a", label: "Ưu tiên thử máy trước: máy lấy đủ 15, phần còn lại mới sang bến / Priority tries the press first; only the rest goes on" },
        { id: "b", label: "Ưu tiên làm máy chạy nhanh hơn / Priority makes the press faster" },
        { id: "c", label: "Luân phiên làm rơi hàng / Round-robin drops items" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Hai máy ở nhánh ưu tiên dùng tổng 30/phút, nguồn chỉ 24. Bến nhận bao nhiêu cát dư/phút?", "Transfer: the priority branch feeds two machines using 30/min in total, the source gives only 24. Surplus to the dock per minute?"),
    options: opt("0", "6", "24"),
    answer: "0",
  },
  deep: {
    label: L("Thuyết ràng buộc (TOC)", "Theory of Constraints"),
    goal: L(
      "Nguồn 60/phút, có thể đặt THÊM một lò ép. Nút thắt chuyển từ lò sang đâu? Đạt ≥ 29 lõi/phút VÀ ≥ 29 cát dư/phút.",
      "Source 60/min; you may place ONE extra press. Where does the constraint move? Reach ≥ 29 cores/min AND ≥ 29 surplus sand/min.",
    ),
    kind: "play",
    mods: { params: [{ k: "param", x: 1, y: 6, p1: per(60) }], tools: ["press"], limits: { press: 1 } },
    evaluate: ({ layout }) => {
      const r = runContract(L6, layout, "deep");
      if (!r.g) return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const a = sinkRate(r.g, 0);
      const b = sinkRate(r.g, 1);
      return { ok: a >= 29 && b >= 29, lines: [L(`Lõi ${fmtVi(a)}/phút · cát dư ${fmtVi(b)}/phút (mỗi bên cần ≥ 29)`, `Cores ${fmt(a)}/min · surplus ${fmt(b)}/min (each needs ≥ 29)`)] };
    },
  },
  refs: [
    { id: "prio", name: L("Bộ chia ưu tiên sát máy", "Priority splitter at the press"), layout: L6_PRIO, expect: { rate: 15, cost: 40, foot: 36 } },
    { id: "inserter", name: L("Tay gắp lấy cát từ tuyến chính", "Inserter picks sand off the main line"), layout: [...route([[2, 6], [5, 6], [5, 8], [17, 8], [17, 10], [21, 10]]), ins(11, 7, 3), ...l6Core], expect: { rate: 15, cost: 41, foot: 37 } },
    { id: "rr3", name: L("Chia đều ba ngả (một vào máy)", "Even three-way split (one to the press)"), layout: [...route([[2, 6], [9, 6]]), place(10, 6, KIND.SPLIT, 0), ...l6Sand, ...route([[10, 5], [10, 1], [23, 1], [23, 10]], 2), ...l6Core], expect: { rate: 14, cost: 66, foot: 63 } },
  ],
  ...NO_TEXT,
};

// ═════════════════════════ MÀN 7 · Mẻ Hàng Đêm ═════════════════════════

const L7_PULSE = Array.from({ length: 24 }, (_, i) => 1 + 10 * i);
const L7_TICKETS = Array.from({ length: 24 }, (_, i) => 5 + 20 * i);
const L7_BURST = Array.from({ length: 18 }, (_, i) => 1 + Math.floor((i * 120) / 18));
/** biến thể sâu màn 7: đợt dồn 48 kiện / 12 s, bến 2 kiện/s, chỉ tiêu P95 (một vòng băng đủ chỗ: 12 ô, P95 ≈ 23 s; hai làn song song: ≈ 14 s) */
const L7_DEEP_N = 48;
const L7_DEEP_P95 = 15;
const L7: Level2 = {
  id: "night",
  n: 7,
  island: "binhluu",
  ruleset: 2,
  name: L("Mẻ Hàng Đêm", "The Night Batch"),
  goal: L("Mỗi chu kỳ 24 s, 24 kiện dồn tới trong 12 s đầu. Bến nhận đều 1 kiện/s suốt chu kỳ. Đừng để nguồn phát hụt.", "Every 24 s cycle: 24 crates arrive in the first 12 s; the dock takes 1 crate/s all cycle long. Never let a release miss."),
  band: L("Lớp 7–10", "Grades 7–10"),
  W: 24,
  H: 15,
  scheds: [
    { period: 480, phases: L7_PULSE },
    { period: 480, phases: L7_TICKETS },
  ],
  terrain: [
    { x0: 3, y0: 3, x1: 6, y1: 3, land: false },
    { x0: 18, y0: 3, x1: 21, y1: 3, land: false },
    { x0: 3, y0: 11, x1: 6, y1: 11, land: false },
    { x0: 18, y0: 11, x1: 21, y1: 11, land: false },
  ],
  pre: [
    { kind: KIND.SOURCE, x: 10, y: 6, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 1, locked: true },
    { kind: KIND.SINK, x: 13, y: 6, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 2, locked: true },
  ],
  tools: ["belt", "chest", "split"],
  splitModes: [SPLIT_MODE.RR],
  warm: 960,
  win: 480,
  gradeOpts: { warm: 960, windows: 5, win: 480, targets: [{ label: 0, item: ITEM.CRATE }], sampleStock: true },
  axes: ["rate", "foot"],
  predict: {
    q: L("Mỗi chu kỳ 24 s, 24 kiện dồn tới trong 12 s đầu (2 kiện/s). Bến lấy đều 1 kiện/s. Trên bàn thử, kho đệm sát nguồn và bến (bỏ qua chiều dài băng). Đến giữa chu kỳ (giây 12), kho có bao nhiêu kiện?", "Each 24 s cycle: 24 crates arrive in the first 12 s (2/s), the dock takes 1 crate/s all cycle. Bench: a buffer right between source and dock (ignore belt length). Mid-cycle (second 12), how many crates does it hold?"),
    options: opt("8", "12", "24"),
    answer: "12",
  },
  bench: {
    note: L("Bàn thử: đặt nguồn → kho → bến sát nhau, đọc tồn kho ở tick 240 của chu kỳ", "Bench: source → buffer → dock side by side; read stock at cycle tick 240"),
    run: () => {
      // nguồn → kho → bến sát nhau (bỏ qua chiều dài băng)
      const sim = new FactorySim(5, 3, { ruleset: 2 });
      sim.setSchedules(L7.scheds!);
      sim.setup({ k: "place", x: 1, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 1 });
      sim.setup(place(2, 1, KIND.CHEST, 0, CHEST_CAP));
      sim.setup({ k: "place", x: 3, y: 1, kind: KIND.SINK, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 2 });
      sim.run(960);
      while (sim.tick % 480 !== 240) sim.step();
      return sim.chestCount(sim.entAt(2, 1));
    },
    option: (v) => nearestOpt(L7.predict.options, v),
    unit: L("kiện trong kho", "crates in the buffer"),
  },
  judge: ({ g, mode }) => {
    // số kiện mỗi chu kỳ theo bản đồ đã chấm: hợp đồng 24, biến thể 18 (chơi thử C · B1 — trước đòi 23/24 cả ở biến thể 18 kiện)
    const N = mode === "variant" ? L7_BURST.length : mode === "deep" ? L7_DEEP_N : 24;
    const cyc = (g.sinks[0]?.perWindow ?? []).map((v) => Math.round((v * 480) / 1200));
    const minC = cyc.length ? Math.min(...cyc) : 0;
    const full = minC >= N && g.missedRelease === 0;
    return {
      pass: minC >= N - 1 && g.missedRelease === 0,
      opt: full && (g.footprint <= 2 || g.cost <= 4),
      lines: [
        L(`Giao theo chu kỳ: ${cyc.join(" · ")} (cần ≥ ${N - 1}/${N}) · phát hụt ${g.missedRelease}`, `Delivered per cycle: ${cyc.join(" · ")} (need ≥ ${N - 1}/${N}) · missed releases ${g.missedRelease}`),
        L(
          // chưa đo được (không có hàng tới bến) → "—" thay vì "?" (chơi thử mù đợt 3: "chờ nhiều nhất ? kiện" trông như lỗi)
          `Mặt bằng F = ${g.footprint} ô · vật tư C = ${g.cost} · chờ nhiều nhất ${g.inventory.queuePeak ?? "—"} kiện (tính cả hàng đang đi: ${g.inventory.peak ?? "—"})`,
          `Footprint F = ${g.footprint} tiles · materials C = ${g.cost} · peak queue ${g.inventory.queuePeak ?? "—"} crates (with items riding: ${g.inventory.peak ?? "—"})`,
        ),
        // biến thể: bến vẫn mở vé 1/s (24 vé / chu kỳ) nhưng chỉ 18 kiện tới → 45/phút là đúng, 6 vé trống (chơi thử D · bug 2)
        ...(mode === "variant"
          ? [
              L(
                `Bến vẫn mở 1 vé/s = 24 vé mỗi chu kỳ. Chỉ ${N} kiện tới → ${N} × 2,5 chu kỳ/phút = ${fmtVi(N * 2.5)}/phút, nên còn đúng ${24 - N} vé trống mỗi chu kỳ.`,
                `The dock still offers 1 ticket/s = 24 per cycle, but only ${N} crates arrive → ${N} × 2.5 cycles/min = ${fmt(N * 2.5)}/min; ${24 - N} empty tickets per cycle are expected.`,
              ),
            ]
          : []),
      ],
    };
  },
  stars: {
    pass: L("≥ 23/24 từng chu kỳ (đo 5 chu kỳ), không phát hụt", "≥ 23/24 every cycle over 5 measured cycles, no missed release"),
    opt: L("Đủ 24/24 mỗi chu kỳ VÀ (mặt bằng F ≤ 2 ô HOẶC vật tư C ≤ 4). Kho gọn nhưng đắt (C 10), băng rẻ nhưng tốn chỗ.", "Full 24/24 every cycle AND (footprint F ≤ 2 OR materials C ≤ 4): a buffer is compact but costly (C 10), belts are cheap but take room — two ends of the trade-off"),
    insight: L("Biến thể 18 kiện dồn trong 6 s: dự đoán lượng kiện chờ nhiều nhất, đo theo bố cục rồi giải thích", "Variant 18 crates in 6 s: predict how many crates must wait at the busiest moment, measure on your layout, explain"),
  },
  why: ({ g, mode }) => {
    const peak = g.inventory.peak ?? 0;
    const q = g.inventory.queuePeak ?? peak;
    const v = mode === "variant";
    const [n, s, t] = v ? [18, 6, 6] : [24, 12, 12];
    return L(
      `Trong ${s} s đầu, ${n} kiện tới mà chỉ có ${t} vé → chênh lũy kế lớn nhất là ${n} − ${t} = ${n - t}. Sau đó hết hàng mới, bến vẫn mở đều 1/s để xả. Có lúc ${q} kiện phải chờ. Tính cả hàng đang đi, tồn kho tối đa ${peak} món. Phát hụt ${g.missedRelease}.`,
      `In the first ${s} s, ${n} crates arrive but only ${t} tickets pass → the largest cumulative gap is ${n} − ${t} = ${n - t}; afterwards no crates arrive but tickets keep draining 1/s. Your yard: at the busiest moment ${q} crates had to wait; adding those riding the route it held at most ${peak} items; ${g.missedRelease} missed releases.`,
    );
  },
  formula: "max(A(t) − D(t)) = 24 − 12 = 12",
  hint: L("Nguồn phát hụt khi ô ngay trước nguồn còn đầy. Kho nhận ở 3 mặt và chỉ XUẤT ở mặt có mũi tên. Xoay mũi tên về bến. Nếu bỏ kho, băng phải chứa ≥ 12 kiện (4 kiện/ô).", "The source misses when the tile in front of it is still full. A buffer takes items on 3 faces and OUTPUTS only on its arrow face — rotate it so the arrow points toward the dock. Without a buffer, belts must hold ≥ 12 crates (4 per tile)."),
  hintOf: ({ g, layout }) => {
    // gợi ý theo bố cục THẬT (chơi thử C · B7: gợi ý cũ đổ lỗi "hai ô băng" trong khi kho bị xoay sai)
    const occ = new Set<string>(["13,6"]);
    for (const c of layout) if (c.k === "place") occ.add(`${c.x},${c.y}`);
    for (const c of layout)
      if (c.k === "place" && c.kind === KIND.CHEST) {
        const ox = c.x + DX[c.dir ?? 0];
        const oy = c.y + DY[c.dir ?? 0];
        if (!occ.has(`${ox},${oy}`))
          return {
            ...L(`Kho của bạn đang xuất về một ô trống (vòng vàng nhấp nháy trên bản đồ), nên hàng dừng lại. Kho chỉ xuất ở mặt có mũi tên. Bấm R khi đặt (hoặc đặt lại) để xoay mũi tên về bến.`, `Your buffer outputs into an empty tile (the blinking amber ring on the map), so items go nowhere. A buffer outputs only on its arrow face: press R while placing (or re-place it) so the arrow points to the dock.`),
            at: { x: ox, y: oy },
          };
      }
    if (g.missedRelease > 0 && !countLayout(layout, KIND.CHEST)) {
      const tiles = countLayout(layout, KIND.BELT);
      return L(`${tiles} ô băng chứa tối đa ~${tiles * 4} kiện. Đợt dồn cần ≥ 12 chỗ chờ, chưa tính hàng đang đi → nguồn tắc ${g.missedRelease} lần. Kéo băng vòng dài hơn hoặc dùng kho.`, `${tiles} belt tiles hold at most ~${tiles * 4} crates but the burst needs ≥ 12 waiting spots plus room for items in transit → the source blocked ${g.missedRelease} times. Loop a longer belt or use a buffer.`);
    }
    return null;
  },
  variant2: {
    label: L("18 kiện trong 6 s", "18 crates in 6 s"),
    desc: L("Nguồn dồn 18 kiện trong 6 s đầu chu kỳ. Bến vẫn mở 1 vé/s (24 vé, chỉ 18 kiện → 45/phút).", "New schedule: 18 crates burst in the first 6 s of the cycle; the dock still offers 1 ticket/s (24 tickets, only 18 crates → 45/min)."),
    mods: {
      scheds: [
        { period: 480, phases: L7_BURST },
        { period: 480, phases: L7_TICKETS },
      ],
    },
    q: L(
      "Lịch 18 kiện / 6 s, bến vẫn mở 1 vé/s. Giữ bố cục CỦA BẠN. Lúc đông nhất, mấy kiện phải ĐỨNG CHỜ (đã tới nhưng chưa có vé, bỏ qua hàng đang đi)?",
      "Schedule 18 crates / 6 s, the dock still 1 ticket/s, YOUR layout unchanged. At the busiest moment, how many crates must WAIT (arrived but no ticket yet — not counting crates still riding the route)?",
    ),
    options: opt("6", "12", "18"),
    // đại lượng = chỗ chờ đỉnh max(A(t − τ) − D(t)); trước đây lấy tồn đỉnh GỒM hàng đang chạy nên tuyến 4 ô ra 16–18 ≠ 12 của đề (chơi thử D · bug 2)
    answerOf: ({ g }) => {
      const q = g.inventory.queuePeak ?? g.inventory.peak ?? 0;
      return g.missedRelease > 0 || !g.sinks[0]?.count ? fmtVi(q) : nearestOpt(opt("6", "12", "18"), q);
    },
    formula: "max(A(t) − D(t)) = 18 − 6 = 12",
    why: {
      q: L("Điều gì quyết định số chỗ đệm cần có?", "What sets how much buffer you need?"),
      options: [
        { id: "a", label: "Chênh lũy kế lớn nhất giữa phát và nhận / The largest cumulative gap between arrivals and pickups" },
        { id: "b", label: "Tốc độ băng / Belt speed" },
        { id: "c", label: "Tổng số vé trong chu kỳ / Total tickets per cycle" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Vẫn 24 kiện/chu kỳ, nhưng nguồn dồn hàng trong 6 s và bến giữ lịch cũ. Cần đệm nhiều hơn, ít hơn hay như cũ?", "Transfer: still 24 crates per cycle but released within 6 s; the dock keeps its schedule. Do you need more, less or the same buffer?"),
    options: [
      { id: "more", label: "Nhiều hơn / More" },
      { id: "less", label: "Ít hơn / Less" },
      { id: "same", label: "Như cũ / Same" },
    ],
    answer: "more",
  },
  deep: {
    label: L("Đường cong lũy kế và định luật Little: tính đệm theo P95", "Cumulative curves & Little's law: size a buffer to a P95 target"),
    goal: L(
      `Kho đang bảo trì. Chỉ dùng băng và bộ chia. Nguồn dồn ${L7_DEEP_N} kiện trong 12 s đầu mỗi chu kỳ 24 s (4 kiện/s), bến nhận 2 kiện/s. Giao đủ ${L7_DEEP_N}/chu kỳ, 0 phát hụt VÀ P95 đầu–cuối ≤ ${L7_DEEP_P95} s. Chỗ chờ cần = chênh lũy kế lớn nhất (dọc). Thời gian chờ = khoảng ngang giữa hai đường, CỘNG thời gian đi trên băng (1 s/ô). Vòng băng đủ chỗ thì quá chậm.`,
      `The buffer is under maintenance — belts and splitters only. New schedule: ${L7_DEEP_N} crates burst in the first 12 s of each 24 s cycle (4/s), the dock takes 2/s. Deliver all ${L7_DEEP_N} per cycle, 0 missed releases AND P95 end-to-end ≤ ${L7_DEEP_P95} s. Waiting room = the largest vertical gap of the cumulative curves; waiting time = their horizontal gap PLUS time riding belts (1 s/tile) — one long loop has the room but is too slow.`,
    ),
    kind: "play",
    mods: {
      scheds: [
        { period: 480, phases: Array.from({ length: L7_DEEP_N }, (_, i) => 1 + Math.floor((i * 240) / L7_DEEP_N)) },
        { period: 480, phases: Array.from({ length: L7_DEEP_N }, (_, i) => 5 + Math.floor((i * 480) / L7_DEEP_N)) },
      ],
      ban: ["chest"],
    },
    evaluate: ({ layout }) => {
      if (countLayout(layout, KIND.CHEST)) return { ok: false, lines: [L("Kho bảo trì trong bài Sâu. Chỉ dùng băng và bộ chia.", "The buffer is under maintenance in the deep variant — belts and splitters only.")] };
      const r = runContract(L7, layout, "deep");
      if (!r.g) return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const g = r.g;
      const cyc = (g.sinks[0]?.perWindow ?? []).map((v) => Math.round((v * 480) / 1200));
      const minC = cyc.length ? Math.min(...cyc) : 0;
      const p95 = g.latency.p95 === null ? Infinity : g.latency.p95 / SEC;
      const p50 = g.latency.p50 === null ? null : g.latency.p50 / SEC;
      const ok = minC >= L7_DEEP_N && g.missedRelease === 0 && p95 <= L7_DEEP_P95;
      return {
        ok,
        lines: [
          L(`Giao theo chu kỳ: ${cyc.join(" · ")} (cần ${L7_DEEP_N}) · phát hụt ${g.missedRelease} (cần 0)`, `Delivered per cycle: ${cyc.join(" · ")} (need ${L7_DEEP_N}) · missed releases ${g.missedRelease} (need 0)`),
          L(`P95 đầu–cuối ${Number.isFinite(p95) ? fmtVi(p95) + " s" : "—"} (cần ≤ ${L7_DEEP_P95} s) · P50 ${p50 === null ? "—" : fmtVi(p50) + " s"} · tồn đỉnh ${g.inventory.peak ?? "—"} · C = ${g.cost}`, `P95 end-to-end ${Number.isFinite(p95) ? fmt(p95) + " s" : "—"} (need ≤ ${L7_DEEP_P95} s) · P50 ${p50 === null ? "—" : fmt(p50) + " s"} · peak stock ${g.inventory.peak ?? "—"} · C = ${g.cost}`),
          L(`Theo Little, tồn trung bình ≈ λ · W = 2 kiện/s × thời gian trong bãi. Vẫn đủ chỗ chờ mà ít ô nối tiếp hơn thì W giảm.`, `Little: mean stock ≈ λ · W = 2 crates/s × time in the yard — the same waiting room with fewer tiles in series gives a smaller W.`),
        ],
      };
    },
  },
  refs: [
    { id: "chest", name: L("Kho gọn sát nguồn", "Compact buffer at the source"), layout: [place(11, 6, KIND.CHEST, 0, CHEST_CAP), belt(12, 6, 0)], expect: { rate: 60, cost: 11, foot: 2, missed: 0 } },
    { id: "beltLoop", name: L("Tích trên băng vòng", "Store on a looped belt"), layout: [belt(11, 6, 3), belt(11, 5, 0), belt(12, 5, 0), belt(13, 5, 1)], expect: { rate: 60, cost: 4, foot: 4, missed: 0 } },
    { id: "twoQueues", name: L("Hai hàng chờ qua bộ chia", "Two queues via a splitter"), layout: [place(11, 6, KIND.SPLIT, 0), ...route([[11, 5], [11, 4], [13, 4], [13, 5]], 1), ...route([[11, 7], [11, 8], [13, 8], [13, 7]], 3), belt(12, 6, 0)], expect: { rate: 60, cost: 15, foot: 12, missed: 0 } },
  ],
  ...NO_TEXT,
};

/** bàn M/D/1: nguồn xung theo lịch giả Poisson (8 hạt) → kho → tay gắp (20 tick / món) → bến; đo λ, Wq (từ độ trễ), Lq (mẫu mỗi tick) */
export function mdOne(seeds = 8, warmTicks = 5 * 60 * SEC, measTicks = 30 * 60 * SEC) {
  let arrivals = 0;
  let waitSum = 0;
  let waitN = 0;
  let qSum = 0;
  let qN = 0;
  let overflow = 0;
  const period = warmTicks + measTicks;
  for (let seed = 1; seed <= seeds; seed++) {
    // LCG tất định; xác suất đến mỗi tick p = 36 / 1200 = 0,03 (Bernoulli → giả Poisson lượng tử theo tick)
    let x = seed * 2654435761;
    const rnd = () => {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      return x / 4294967296;
    };
    const phases: number[] = [];
    for (let t = 1; t < period; t++) if (rnd() < 36 / 1200) phases.push(t);
    const sim = new FactorySim(6, 3, { ruleset: 2, trace: true });
    sim.setSchedules([{ period: period + 10, phases }]);
    sim.setup({ k: "place", x: 0, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 1 });
    sim.setup({ k: "place", x: 1, y: 1, kind: KIND.CHEST, dir: 0, p0: CHEST_CAP });
    sim.setup({ k: "place", x: 2, y: 1, kind: KIND.INSERTER, dir: 0 });
    sim.setup({ k: "place", x: 3, y: 1, kind: KIND.SINK, dir: 0 });
    sim.run(warmTicks);
    sim.latFrom = sim.tick;
    sim.latTo = sim.tick + measTicks;
    const ch = sim.entAt(1, 1);
    const src = sim.entAt(0, 1);
    const n0 = sim.crafts[src];
    for (let t = 0; t < measTicks; t++) {
      sim.step();
      qSum += sim.chestCount(ch);
      qN++;
    }
    arrivals += sim.crafts[src] - n0;
    overflow += sim.cnt2[src];
    sim.run(600);
    const h = sim.lat.get(sim.entAt(3, 1));
    if (h)
      for (let i = 0; i < h.length; i++)
        if (h[i]) {
          // độ trễ = chờ trong kho + 10 tick quay tới bến → Wq = độ trễ − 10
          waitSum += h[i] * Math.max(0, i - 10);
          waitN += h[i];
        }
  }
  const lambda = arrivals / ((qN / SEC) || 1);
  const Wq = waitN ? waitSum / waitN / SEC : 0;
  return { lambda, Wq, Lq: qSum / (qN || 1), overflow };
}

// ═════════════════════════ MÀN 8 · Qua Vai Đá ═════════════════════════

const L8: Level2 = {
  id: "shoulder",
  n: 8,
  island: "bacda",
  ruleset: 2,
  name: L("Qua Vai Đá", "Over the Rock Shoulder"),
  goal: L("Đưa 180 kiện/phút qua vai đá. Chọn hầm xuyên đá, cầu qua vịnh hoặc dốc vòng xuống bãi thấp.", "Carry 180 crates/min past the rock shoulder. Three corridors: tunnel through rock, bridge over the bay, or ramps down to the low yard."),
  band: L("Lớp 6–9", "Grades 6–9"),
  W: 28,
  H: 15,
  terrain: [
    { x0: 0, y0: 0, x1: 27, y1: 14, h: 1 },
    { x0: 12, y0: 0, x1: 15, y1: 3, water: true, h: 0 },
    { x0: 12, y0: 4, x1: 15, y1: 10, h: 2, land: false },
    { x0: 12, y0: 11, x1: 15, y1: 14, h: 0 },
  ],
  ramps: [
    [11, 12, 0],
    [15, 12, 0],
  ],
  pre: [
    { kind: KIND.SOURCE, x: 2, y: 7, dir: 0, p0: ITEM.CRATE, p1: per(180), locked: true },
    { kind: KIND.SINK, x: 25, y: 7, dir: 0, p0: ITEM.CRATE, p1: 0, locked: true },
  ],
  tools: ["belt", "tunnel", "bridge"],
  predictGate: "pairTime",
  splitModes: [SPLIT_MODE.RR],
  warm: 90 * SEC,
  win: 60 * SEC,
  gradeOpts: { warm: 90 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CRATE }] },
  axes: ["tFirst", "cost"],
  predict: {
    // nêu đủ quy tắc cần dùng (chơi thử D: thiếu "cặp tâm cách d ô = d + 1 ô logic" nên phải đoán mò)
    q: L(
      "Băng chở hàng đi 1 ô logic mỗi giây, tối đa 240 kiện/phút. Tâm hai miệng cách nhau d ô thì món đi d + 1 ô logic (miệng vào, d − 1 ô ngầm, miệng ra). Tâm hai miệng hầm qua vai đá cách nhau 5 ô, băng thoáng, nguồn 180. Món qua hầm mất bao lâu? Thông lượng đến bến là bao nhiêu?",
      "Belts move 1 logical tile per second, at most 240 crates/min. Crossing rule: two mouths whose centres are d tiles apart make an item travel d + 1 logical tiles (entry, d − 1 hidden tiles, exit). The tunnel pair through the shoulder has centres 5 apart, a clear belt, source 180. Time through the pair and final throughput?",
    ),
    options: opt("5 s/180", "6 s/180", "6 s/240"),
    answer: "6 s/180",
  },
  bench: {
    note: L("Bàn thử: nguồn → miệng hầm → (5 ô) → miệng ra → bến. Đếm tick từ lúc nhả tới lúc nhận.", "Bench: source → tunnel entry → (5 tiles) → exit → dock; ticks from release to delivery"),
    run: () => {
      const sim = new FactorySim(9, 3, { ruleset: 2, trace: true });
      sim.setup({ k: "place", x: 0, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: per(180) });
      sim.setup(pair(KIND.TUNNEL, 1, 1, 0, 5));
      sim.setup({ k: "place", x: 7, y: 1, kind: KIND.SINK, dir: 0 });
      const g = grade(sim, { warm: 600, windows: 1 });
      const secs = Math.round((g.tFirst ?? 0) / SEC);
      return secs * 1000 + g.minPerMin;
    },
    option: (v) => `${Math.floor(v / 1000)} s/${v % 1000}`,
    unit: L("(thời gian qua cặp / thông lượng)", "(time through the pair / throughput)"),
  },
  judge: ({ g }) => {
    const t = g.tFirst === null ? null : g.tFirst / SEC;
    return {
      pass: g.minPerMin >= 179,
      opt: g.minPerMin >= 179 && ((t !== null && t <= 24) || g.cost <= 32),
      lines: [
        L(`Bến ${fmtVi(g.minPerMin)} kiện/phút (cần ≥ 179)`, `Dock ${fmt(g.minPerMin)} crates/min (need ≥ 179)`),
        L(`Kiện đầu đến sau ${t === null ? "—" : fmtVi(t) + " s"} · vật tư C = ${g.cost} · mặt bằng F = ${g.footprint}`, `First crate after ${t === null ? "—" : fmt(t) + " s"} · materials C = ${g.cost} · footprint F = ${g.footprint}`),
      ],
    };
  },
  stars: {
    pass: L("Bến ≥ 179 kiện/phút", "Dock ≥ 179 crates/min"),
    opt: L("Kiện đầu đến trong ≤ 24 s HOẶC vật tư C ≤ 32 (hai đầu đường Pareto)", "First crate ≤ 24 s OR materials C ≤ 32 (two ends of the Pareto front)"),
    insight: L("Biến thể cấm khoan: dự đoán thông lượng qua cầu / dốc, đo rồi giải thích chênh lệch thời gian", "No-bore variant: predict bridge / ramp throughput, measure, explain the time difference"),
  },
  why: ({ g }) => {
    const t = g.tFirst === null ? 0 : g.tFirst / SEC;
    if (g.minPerMin < 179)
      // tuyến chưa thông: không "giải thích" số 0 bằng min(180, 240) (chơi thử C · B2)
      return L(
        `Tuyến chỉ giao ${fmtVi(g.minPerMin)} kiện/phút vì có chỗ đứt hoặc tắc. Bật Xem rồi trỏ vào ô để biết lý do. Đầu băng màu đỏ = chưa nối. Khi tuyến thông, thông lượng = min(nguồn 180, băng 240) = 180 dù tuyến dài hay ngắn.`,
        `Your route delivers only ${fmt(g.minPerMin)} crates/min — something is broken or jammed (use Inspect and hover a tile to see why; a red belt end leads nowhere). Once the route flows, throughput = min(source 180, belt 240) = 180 however long it is.`,
      );
    return L(
      `Qua mỗi ô logic mất 1 s. Nếu tâm hai miệng cách d ô, hàng đi d + 1 ô logic. Kiện đầu đến sau ${fmtVi(t)} s ≈ ${Math.round(t)} ô logic. Có ${g.inventory.end} món trên đường. Thông lượng = min(nguồn 180, băng 240) = ${fmtVi(g.minPerMin)}. Đường dài làm tăng độ trễ và tồn kho, thông lượng giữ nguyên.`,
      `Each logical tile takes 1 s; a crossing with centres d apart is d + 1 logical tiles. Your route delivers the first crate after ${fmt(t)} s ≈ ${Math.round(t)} logical tiles and holds ${g.inventory.end} items en route. Throughput = min(source 180, belt 240) = ${fmt(g.minPerMin)} — a longer route adds time and stock, not less flow.`,
    );
  },
  formula: "T = n × 1 s · Q = min(180, 240)",
  hint: L("Chọn Hầm, chạm miệng vào (nơi băng dẫn tới) rồi chạm ô ra sáng xanh. Hai miệng hầm phải cùng cao độ. Cầu cần ít nhất một ô nước bên dưới.", "Pick the Tunnel tool, tap the entry (where the belt arrives), then tap a green exit tile. Tunnels need both mouths at the same height; bridges need water below."),
  variant2: {
    label: L("Đá cấm khoan", "No-bore rock"),
    desc: L("Dải đá này cấm khoan, nên không thể đặt hầm. Hãy đi qua cầu hoặc dốc.", "The rock band is marked no-bore — tunnels are refused. Rebuild via bridge or ramps."),
    mods: { terrain: [{ x0: 12, y0: 4, x1: 15, y1: 10, noBore: true }] },
    q: L("Đá cấm khoan. Tuyến cầu hoặc dốc của BẠN giao bao nhiêu/phút?", "Rock is no-bore; YOUR bridge or ramp route. What does the dock receive per minute?"),
    options: opt("120", "180", "240"),
    answerOf: ({ g }) => nearestWithin(opt("120", "180", "240"), g.minPerMin, 15),
    why: {
      q: L("Vì sao tuyến dài hơn vẫn giao 180?", "Why does the longer route still carry 180?"),
      options: [
        { id: "a", label: "Đường dài chỉ thêm thời gian & tồn; dòng = min(nguồn, băng) / Length adds time & stock; flow = min(source, belt)" },
        { id: "b", label: "Cầu chạy nhanh hơn / Bridges run faster" },
        { id: "c", label: "Dốc tăng tốc băng / Ramps speed belts up" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Bến dời xa hơn, qua vạt nước rộng 7 ô (tâm hai bờ cách 8). Nối tuyến thế nào?", "Transfer: the dock moves beyond a 7-tile-wide water gap (banks 8 apart). What do you do?"),
    options: [
      { id: "pier", label: "Thêm chỗ neo giữa nước, hai cặp nối tiếp / Add a pier, two pairs in series" },
      { id: "speed", label: "Tăng tốc băng / Speed up the belt" },
      { id: "none", label: "Không làm được / Impossible" },
    ],
    answer: "pier",
  },
  deep: {
    label: L("Tuyến và biên Pareto", "Paths & the Pareto front"),
    goal: L(
      "Nộp ít nhất hai bố cục để thấy phải cân đối C / thời gian. Giành CẢ hai chứng chỉ C ≤ 32 và kiện đầu ≤ 24 s (hai lượt riêng hoặc một thiết kế đạt cả hai). Giải thích vì sao Dijkstra chọn khác nhau khi tối ưu chi phí và độ dài, nếu cạnh hầm đắt nhưng ngắn.",
      "Submit at least two layouts proving the C / time trade-off: earn BOTH certificates C ≤ 32 and first crate ≤ 24 s (two separate runs, or one design with both). Explain: Dijkstra by cost and by length disagree when the tunnel edge is costly but short.",
    ),
    kind: "bests",
    evaluate: ({ bests }) => {
      const c = bests?.cost;
      const t = bests?.tFirst;
      const okC = c !== undefined && c <= 32;
      const okT = t !== undefined && t <= 24;
      return {
        ok: okC && okT,
        lines: [
          L(`Kỷ lục vật tư C (đạt hợp đồng): ${c ?? "—"} ${okC ? "✓" : "(cần ≤ 32)"}`, `Best materials C (passing): ${c ?? "—"} ${okC ? "✓" : "(need ≤ 32)"}`),
          L(`Kỷ lục kiện đầu đến: ${t === undefined ? "—" : fmtVi(t) + " s"} ${okT ? "✓" : "(cần ≤ 24 s)"}`, `Best first crate: ${t === undefined ? "—" : fmt(t) + " s"} ${okT ? "✓" : "(need ≤ 24 s)"}`),
        ],
      };
    },
  },
  refs: [
    { id: "tunnel", name: L("Hầm thẳng qua vai đá", "Straight tunnel through the shoulder"), layout: [...route([[3, 7], [10, 7]]), pair(KIND.TUNNEL, 11, 7, 0, 5), ...route([[17, 7], [24, 7]])], expect: { rate: 180, cost: 36, foot: 18, tFirst: 21.95 } },
    { id: "bridge", name: L("Cầu qua vịnh hàng 3", "Bridge over the bay (row 3)"), layout: [...route([[3, 7], [3, 3], [10, 3]], 0), pair(KIND.BRIDGE, 11, 3, 0, 5), ...route([[17, 3], [24, 3], [24, 6]], 1), belt(24, 7, 0)], expect: { rate: 180, cost: 40, foot: 26, tFirst: 29.95 } },
    { id: "ramp", name: L("Dốc vòng xuống bãi thấp hàng 12", "Ramps through the low yard (row 12)"), layout: [...route([[3, 7], [3, 12], [23, 12], [23, 7]], 0), belt(24, 7, 0)], expect: { rate: 180, cost: 32, foot: 32, tFirst: 31.95 } },
  ],
  ...NO_TEXT,
};

// ═════════════════════════ MÀN 9 · Đường Dây Qua Mù ═════════════════════════

const L9_GEN: [number, number] = [2, 6];
const L9: Level2 = {
  id: "wires",
  n: 9,
  island: "bacda",
  ruleset: 2,
  gridPower: true,
  name: L("Đường Dây Qua Mù", "A Line Through the Mist"),
  goal: L("Lò ép trên bờ cao chưa có điện. Dùng cột sứ kéo điện từ Trạm Gió (80 W) qua eo nước để bến nhận 15 lõi/phút.", "The press on the high bank has no power. Run porcelain poles from the Wind Station (80 W) across the strait so the dock gets 15 cores/min."),
  band: L("Lớp 7–10", "Grades 7–10"),
  W: 27,
  H: 15,
  terrain: [
    { x0: 13, y0: 0, x1: 26, y1: 14, h: 1 },
    { x0: 10, y0: 3, x1: 12, y1: 9, water: true, h: 0 },
  ],
  pre: [
    { kind: KIND.GEN, x: L9_GEN[0], y: L9_GEN[1], dir: 0, p0: GEN_WIND, locked: true },
    { kind: KIND.SOURCE, x: 18, y: 3, dir: 1, p0: ITEM.SAND, p1: per(30), locked: true },
    lockBelt(18, 4, 1),
    lockBelt(18, 5, 1),
    { kind: KIND.MACHINE, x: 18, y: 6, dir: 0, p0: RECIPE.PRESS, locked: true },
    ...lockLine(route([[19, 6], [23, 6]])),
    { kind: KIND.SINK, x: 24, y: 6, dir: 0, p0: ITEM.CORE, p1: 0, locked: true },
  ],
  tools: ["pole"],
  splitModes: [],
  warm: 90 * SEC,
  win: 60 * SEC,
  gradeOpts: { warm: 90 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CORE }] },
  axes: ["rate", "poles"],
  predict: {
    q: L("Một cột đặt sát lò ép, đủ gần để cấp điện. Lưới của cột CHƯA nối tới bờ có trạm 80 W. Bến nhận bao nhiêu lõi/phút?", "One pole right next to the press (it covers the machine), but that pole's network is NOT linked to the 80 W station. How many cores/min reach the dock?"),
    options: opt("0", "10", "15"),
    answer: "0",
  },
  bench: {
    note: L("Bàn thử: chỉ một cột ở (17,6)", "Bench: a single pole at (17,6)"),
    run: () => benchGrade(L9, [pole(17, 6)], L9.gradeOpts).minPerMin,
    option: (v) => nearestOpt(L9.predict.options, v),
    unit: L("lõi/phút", "cores/min"),
  },
  scenarios: (layout) => {
    const poles = layout.filter((c) => c.k === "place" && c.kind === KIND.POLE);
    return poles.map((p) => ({ id: `${(p as { x: number }).x},${(p as { y: number }).y}`, label: L(`Mất cột (${(p as { x: number }).x},${(p as { y: number }).y})`, `Lose pole (${(p as { x: number }).x},${(p as { y: number }).y})`), layout: layout.filter((c) => c !== p) }));
  },
  judge: ({ g, layout, scen }) => {
    const n = countLayout(layout, KIND.POLE);
    const worst = scen?.length ? Math.min(...scen.map((s) => s.min)) : 0;
    return {
      pass: g.minPerMin >= 14.9,
      opt: g.minPerMin >= 14.9 && (n <= 4 || worst >= 14.9),
      lines: [
        L(`Bến ${fmtVi(g.minPerMin)} lõi/phút (cần ≥ 15) · ${n} cột`, `Dock ${fmt(g.minPerMin)} cores/min (need ≥ 15) · ${n} poles`),
        L(`Mất một cột bất kỳ, thấp nhất còn ${fmtVi(worst)}/phút`, `Lose any one pole: worst case ${fmt(worst)}/min`),
      ],
    };
  },
  stars: {
    pass: L("Bến ≥ 15 lõi/phút", "Dock ≥ 15 cores/min"),
    opt: L("≤ 4 cột HOẶC vẫn 15/phút khi mất BẤT KỲ một cột", "≤ 4 poles OR still 15/min after losing ANY one pole"),
    insight: L("Biến thể: cột sát trạm nhất đổ. Dự đoán, đo rồi giải thích.", "Variant: your pole nearest the station falls — predict, measure, explain"),
  },
  why: ({ g, layout, scen }) => {
    const n = countLayout(layout, KIND.POLE);
    const cuts = scen?.filter((s) => s.min < 14.9).map((s) => s.id) ?? [];
    return L(
      `Máy chạy khi nằm trong vùng cấp (≤ 2 ô, cùng cao độ) → cột nối lưới có nguồn → nguồn đủ công suất (80 ≥ 60). Đặt ${n} cột, đo được ${fmtVi(g.minPerMin)}/phút. ${cuts.length ? `Điểm khớp (mất là đứt): ${cuts.join(" · ")}.` : "Không có điểm khớp — mất một cột vẫn chạy."}`,
      `A machine runs when: inside a supply area (≤ 2 tiles, same height) → that pole's network has a source → the source has enough watts (80 ≥ 60). You used ${n} poles and measured ${fmt(g.minPerMin)}/min. ${cuts.length ? `Articulation points (losing one cuts power): ${cuts.join(" · ")}.` : "No articulation point — losing one pole still runs."}`,
    );
  },
  formula: "S = 0 ⇒ s = 0 · S ≥ D ⇒ s = 1",
  hint: L("Cột nối nhau trong phạm vi ≤ 6 ô (Manhattan). Đặt cột cách máy hoặc trạm tối đa 2 ô, cùng cao độ. Bật Quan sát → Điện để xem lưới.", "Poles link within 6 tiles (Manhattan); machines and stations need a pole within 2 tiles at the same height. Turn on View → Power to see networks."),
  variant2: {
    label: L("Cột gần trạm đổ", "Pole by the station falls"),
    desc: L("Gió quật đổ cột gần Trạm Gió nhất.", "Wind knocks down your pole closest to the Wind Station."),
    mods: {},
    q: L("Cột của BẠN gần trạm nhất đã đổ. Bến nhận bao nhiêu lõi/phút?", "YOUR pole closest to the station falls. Cores/min at the dock?"),
    options: opt("0", "15"),
    answerOf: ({ scen, layout }) => {
      const near = nearestPoleId(layout);
      const s = scen?.find((x) => x.id === near);
      return nearestOpt(opt("0", "15"), s ? s.min : 0);
    },
    why: {
      q: L("Vì sao mất cột làm máy dừng HẲN thay vì chạy chậm?", "Why does losing a pole STOP the machine rather than slow it?"),
      options: [
        { id: "a", label: "Mạng của máy không còn nguồn: S = 0 → s = 0 / The machine's network has no source: S = 0 → s = 0" },
        { id: "b", label: "Thiếu gió / Not enough wind" },
        { id: "c", label: "Băng đầy / The belt is full" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Hai nhóm đèn dùng hai cột khác nhau. Một nhóm tắt. Kiểm tra gì để biết lưới đứt hay quá tải?", "Transfer: two lamp groups under two different poles; one is dark. What tells a broken link from an overload?"),
    options: [
      { id: "sd", label: "Nhãn S / D của mạng: S = 0 là đứt, S < D là quá tải / The network's S / D: S = 0 broken, S < D overload" },
      { id: "count", label: "Số cột / Pole count" },
      { id: "dist", label: "Khoảng cách tới trạm / Distance to the station" },
    ],
    answer: "sd",
  },
  deep: {
    label: L("Liên thông và điểm khớp", "Connectivity & articulation points"),
    goal: L(
      "Thiết kế lưới chịu mất một cột. Đạt ≥ 15 lõi/phút ở MỌI lượt chạy lại từ đầu sau khi xóa đúng một cột bất kỳ. Mục tiêu phụ: ít cột nhất (đồ thị 2-liên thông đỉnh giữa trạm và máy).",
      "Design a single-fault-tolerant grid: ≥ 15 cores/min in EVERY cold run with any one of your poles deleted. Secondary goal: fewest poles (a 2-vertex-connected graph between station and machine).",
    ),
    kind: "play",
    evaluate: ({ layout }) => {
      const r = runContract(L9, layout, "deep");
      if (!r.g) return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const worst = r.scen?.length ? Math.min(...r.scen.map((s) => s.min)) : 0;
      const n = countLayout(layout, KIND.POLE);
      return {
        ok: r.g.minPerMin >= 14.9 && worst >= 14.9,
        lines: [L(`Đủ cột: ${fmtVi(r.g.minPerMin)}/phút · mất một cột (thấp nhất): ${fmtVi(worst)}/phút · ${n} cột`, `All poles: ${fmt(r.g.minPerMin)}/min · minus one pole (worst): ${fmt(worst)}/min · ${n} poles`)],
      };
    },
  },
  refs: [
    { id: "straight", name: L("Dây thẳng qua nước", "Straight across the water"), layout: [pole(4, 6), pole(9, 6), pole(15, 6), pole(17, 6)], expect: { rate: 15, poles: 4, cost: 12 } },
    { id: "north", name: L("Tuyến vòng vai Bắc", "Round the northern shoulder"), layout: [pole(3, 5), pole(6, 2), pole(12, 2), pole(16, 4), pole(17, 5)], expect: { rate: 15, poles: 5, cost: 15 } },
    { id: "redundant", name: L("Hai nhánh dự phòng", "Two redundant branches"), layout: [pole(4, 6), pole(9, 6), pole(15, 6), pole(17, 6), pole(3, 7), pole(6, 10), pole(12, 10), pole(16, 8), pole(18, 7)], expect: { rate: 15, poles: 9, cost: 27, robust: 15 } },
  ],
  ...NO_TEXT,
};
function nearestPoleId(layout: Command[]): string {
  let best = "";
  let bd = Infinity;
  for (const c of layout)
    if (c.k === "place" && c.kind === KIND.POLE) {
      const d = Math.abs(c.x - L9_GEN[0]) + Math.abs(c.y - L9_GEN[1]);
      if (d < bd) {
        bd = d;
        best = `${c.x},${c.y}`;
      }
    }
  return best;
}

// ═════════════════════════ MÀN 10 · Chia Một Luồng Gió ═════════════════════════

const L10_GEN: [number, number] = [3, 8];
const L10_TOP = [pole(4, 8), pole(7, 5), pole(12, 5)];
const L10: Level2 = {
  id: "brownout",
  n: 10,
  island: "bacda",
  ruleset: 2,
  gridPower: true,
  name: L("Chia Một Luồng Gió", "Sharing One Wind"),
  goal: L("Cấp đủ điện cho hai lò ép (60 W mỗi máy) để bến nhận 30 lõi/phút. Trạm Gió có sẵn chỉ cấp 80 W.", "Two presses (60 W each) need enough power for 30 cores/min at the dock. The existing Wind Station gives only 80 W."),
  band: L("Lớp 8 – THPT", "Grade 8 – upper secondary"),
  W: 28,
  H: 17,
  terrain: [
    { x0: 8, y0: 7, x1: 10, y1: 9, land: false },
    { x0: 19, y0: 6, x1: 21, y1: 10, land: false },
  ],
  pre: [
    { kind: KIND.GEN, x: L10_GEN[0], y: L10_GEN[1], dir: 0, p0: GEN_WIND, locked: true },
    { kind: KIND.SOURCE, x: 3, y: 4, dir: 0, p0: ITEM.SAND, p1: per(30), locked: true },
    ...lockLine(route([[4, 4], [12, 4]])),
    { kind: KIND.MACHINE, x: 13, y: 4, dir: 0, p0: RECIPE.PRESS, locked: true },
    ...lockLine(route([[14, 4], [25, 4], [25, 7]], 1)),
    { kind: KIND.SOURCE, x: 3, y: 12, dir: 0, p0: ITEM.SAND, p1: per(30), locked: true },
    ...lockLine(route([[4, 12], [12, 12]])),
    { kind: KIND.MACHINE, x: 13, y: 12, dir: 0, p0: RECIPE.PRESS, locked: true },
    ...lockLine(route([[14, 12], [25, 12], [25, 9]], 3)),
    { kind: KIND.SINK, x: 25, y: 8, dir: 0, p0: ITEM.CORE, p1: 0, locked: true },
  ],
  tools: ["pole", "wind", "wheel"],
  splitModes: [],
  warm: 120 * SEC,
  win: 60 * SEC,
  gradeOpts: { warm: 120 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CORE }] },
  axes: ["rate", "newW"],
  predict: {
    q: L("Mỗi lò ép cần 60 W để chạy hết tốc độ (15 lõi/phút). Thiếu điện, mọi máy trong lưới chậm theo cùng tỉ lệ. Hai lò cùng nối MỘT trạm 80 W, đủ cát, bến thoáng. Mỗi phút làm được bao nhiêu lõi?", "Both presses on ONE 80 W station, plenty of sand, clear dock. Total cores per minute?"),
    options: opt("15", "20", "30"),
    answer: "20",
  },
  bench: {
    note: L("Bàn thử: lưới 80 W cấp cả hai lò", "Bench: one 80 W network feeding both presses"),
    run: () => benchGrade(L10, [...L10_TOP, pole(13, 7), pole(13, 11)], L10.gradeOpts).minPerMin,
    option: (v) => nearestOpt(L10.predict.options, v),
    unit: L("lõi/phút", "cores/min"),
  },
  judge: ({ g }) => {
    const nw = axisValue(L10, "newW", { g, layout: [] }) ?? 0;
    return {
      pass: g.minPerMin >= 24.9,
      opt: g.minPerMin >= 29.9 && nw <= 40,
      lines: [
        L(`Bến ${fmtVi(g.minPerMin)} lõi/phút (cần ≥ 25)`, `Dock ${fmt(g.minPerMin)} cores/min (need ≥ 25)`),
        L(`Nguồn mới ${nw} W · tỉ lệ cấp thấp nhất ${Math.round((100 * g.minRate) / 1200)}% · ${Math.round(g.jPerItem ?? 0)} J/lõi`, `New generation ${nw} W · lowest supply ratio ${Math.round((100 * g.minRate) / 1200)}% · ${Math.round(g.jPerItem ?? 0)} J/core`),
      ],
    };
  },
  stars: {
    pass: L("Bến ≥ 25 lõi/phút", "Dock ≥ 25 cores/min"),
    opt: L("Đủ 30/phút với nguồn MỚI ≤ 40 W", "Full 30/min with ≤ 40 W of NEW generation"),
    insight: L("Biến thể trạm còn 40 W: dự đoán, đo rồi giải thích", "Variant: the station drops to 40 W — predict, measure, explain"),
  },
  why: ({ g }) => {
    const s = g.minRate / 1200;
    const batch = s > 0 ? 4 / s : 0;
    return L(
      `Mọi máy trên cùng lưới chạy theo tỉ lệ s = min(1, S/D). Máy chậm nhất nhận ${Math.round(s * 100)}% công suất cần → mẻ 4,0 s → ${batch ? fmtVi(batch) : "∞"} s. Đo ${fmtVi(g.minPerMin)} lõi/phút, cấp trung bình ${Math.round(g.avgW)} W.`,
      `Within one network every machine slows by s = min(1, S/D). Your slowest machine gets ${Math.round(s * 100)}% → batch 4.0 s → ${batch ? fmt(batch) : "∞"} s. Measured ${fmt(g.minPerMin)} cores/min, average supply ${Math.round(g.avgW)} W.`,
    );
  },
  formula: "s = min(1, S/D) = 80/120 → 2 × 15 × ⅔ = 20",
  hint: L("Hai máy cần 120 W, trạm cấp 80 W → mỗi máy chạy ở 2/3 tốc độ. Nối Guồng Máng 40 W VÀO CÙNG lưới (cột liền nhau) để đủ 120 W.", "Two 120 W machines on an 80 W station → each runs at 2/3. Add a 40 W Water Wheel to the SAME network (linked poles) for 120 W total."),
  variant2: {
    label: L("Trạm còn 40 W", "Station at 40 W"),
    desc: L("Gió yếu, Trạm Gió có sẵn chỉ còn 40 W.", "Weak wind: the existing Wind Station drops to 40 W."),
    mods: { params: [{ k: "param", x: L10_GEN[0], y: L10_GEN[1], p0: GEN_WHEEL }] },
    q: L("Trạm có sẵn còn 40 W. Giữ bố cục CỦA BẠN, bến nhận bao nhiêu lõi/phút?", "The existing station drops to 40 W, YOUR layout unchanged. Cores/min at the dock?"),
    options: opt("10", "15", "20", "25"),
    answerOf: ({ g }) => nearestWithin(opt("10", "15", "20", "25"), g.minPerMin, 2.4),
    formula: { vi: "s = min(1, S/D) = (40 + nguồn mới) / 120", en: "s = min(1, S/D) = (40 + new source) / 120" },
    why: {
      q: L("Khi lưới thiếu điện, máy nào chậm lại?", "In an underpowered network, which machines slow down?"),
      options: [
        { id: "a", label: "Mọi máy cùng tỷ lệ s = S / D / Every machine by the same ratio s = S / D" },
        { id: "b", label: "Máy xa trạm nhất / The one farthest from the station" },
        { id: "c", label: "Máy đặt sau cùng / The last one built" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Xưởng A dư 20 W, xưởng B thiếu 20 W. Cần kiểm tra gì trước khi mua nguồn mới?", "Transfer: plant A has 20 W spare, plant B lacks 20 W. What must you confirm before buying a new source?"),
    options: [
      { id: "join", label: "Nối được hai mạng (cột trong tầm, chênh cao ≤ 1) và tổng S ≥ tổng D / The grids can be joined (poles in reach, height step ≤ 1) and total S ≥ total D" },
      { id: "colour", label: "Màu dây / Wire colour" },
      { id: "count", label: "Số máy mỗi xưởng / Machines per plant" },
    ],
    answer: "join",
  },
  deep: {
    label: L("Điều khiển theo lịch nguồn", "Control under a supply schedule"),
    goal: L(
      "Gió đổi theo lịch 80 → LẶNG (0 W) → 80 W, mỗi pha 60 s (sau 120 s khởi động). Chỉ thêm Guồng 40 W (tối đa 2). Dùng ít nguồn mới nhất mà vẫn đạt ≥ 19 lõi/phút trong phút lặng gió VÀ ≥ 29/phút trong phút đo sau 30 s ổn định khi có gió lại. Tính cho pha XẤU NHẤT: lúc lặng, S chỉ còn công suất Guồng → cần S/D ≥ 19/30.",
      "Wind follows 80 → CALM (0 W) → 80 W, 60 s per phase (after a 120 s warm-up). You may add only 40 W wheels (at most 2). Reach ≥ 19 cores/min during the calm minute AND ≥ 29/min in the minute after a 30 s settle once the wind returns, with as little new generation as possible. Design for the schedule's WORST case: in the calm only the wheels remain → you need S/D ≥ 19/30.",
    ),
    kind: "play",
    mods: {
      script: [
        { tick: 120 * SEC, cmd: { k: "param", x: L10_GEN[0], y: L10_GEN[1], p0: 0 } },
        { tick: 180 * SEC, cmd: { k: "param", x: L10_GEN[0], y: L10_GEN[1], p0: GEN_WIND } },
      ],
      tools: ["pole", "wheel"],
      ban: ["wind"],
      limits: { gen: 2 },
    },
    evaluate: ({ layout }) => {
      const bad = validateLayout(L10, layout, L10.deep.mods);
      if (bad) return { ok: false, lines: [L(`Bố cục không hợp lệ: ${bad}`, `Invalid layout: ${bad}`)] };
      if (countLayout(layout, KIND.GEN, GEN_WIND)) return { ok: false, lines: [L("Bài Sâu chỉ cho thêm Guồng 40 W", "The deep variant allows only 40 W wheels")] };
      const sim = buildSim(L10, L10.deep.mods, { trace: true });
      for (const c of layout) if (!sim.setup(c).ok) return { ok: false, lines: [L("Không đặt được bố cục", "Layout cannot be placed")] };
      const sink = sim.entAt(25, 8);
      sim.run(120 * SEC);
      const a = sim.crafts[sink];
      sim.run(60 * SEC);
      const low = sim.crafts[sink] - a;
      sim.run(30 * SEC);
      const b = sim.crafts[sink];
      sim.run(60 * SEC);
      const rec = sim.crafts[sink] - b;
      return {
        ok: low >= 19 && rec >= 29,
        lines: [
          L(`Phút lặng gió: ${low} lõi (cần ≥ 19) · phút đo sau khi gió về: ${rec} lõi (cần ≥ 29)`, `Calm minute: ${low} cores (need ≥ 19) · recovered minute: ${rec} cores (need ≥ 29)`),
          L(`Nguồn mới ${countLayout(layout, KIND.GEN) * GEN_WHEEL} W · lúc lặng S/D = ${countLayout(layout, KIND.GEN) * GEN_WHEEL}/120`, `New generation ${countLayout(layout, KIND.GEN) * GEN_WHEEL} W · in the calm S/D = ${countLayout(layout, KIND.GEN) * GEN_WHEEL}/120`),
        ],
      };
    },
  },
  refs: [
    { id: "oneNet", name: L("Một mạng, thêm Guồng 40 W", "One grid plus a 40 W wheel"), layout: [...L10_TOP, pole(13, 7), pole(13, 11), place(14, 7, KIND.GEN, 0, GEN_WHEEL)], expect: { rate: 30, newW: 40, cost: 27 } },
    { id: "twoNetsWheel", name: L("Hai mạng 80 W + 40 W", "Two grids, 80 W + 40 W"), layout: [...L10_TOP, pole(13, 13), place(13, 14, KIND.GEN, 0, GEN_WHEEL)], expect: { rate: 25, newW: 40, cost: 24 } },
    { id: "twoNetsWind", name: L("Hai mạng 80 W + 80 W", "Two grids, 80 W + 80 W"), layout: [...L10_TOP, pole(13, 13), place(13, 14, KIND.GEN, 0, GEN_WIND)], expect: { rate: 30, newW: 80, cost: 32 } },
  ],
  ...NO_TEXT,
};

// ═════════════════════════ MÀN 11 · Màng Hai Dòng ═════════════════════════

const seal = (x: number, y: number, d: Dir) => place(x, y, KIND.MACHINE, d, RECIPE.SEAL);
const L11_TWO = [...route([[3, 4], [20, 4], [20, 6]], 1), ...route([[3, 10], [20, 10], [20, 8]], 3), seal(20, 7, 0), ...route([[21, 7], [28, 7]]), pole(15, 8), pole(19, 8)];
const L11: Level2 = {
  id: "membrane",
  n: 11,
  island: "bacda",
  ruleset: 2,
  gridPower: true,
  name: L("Màng Hai Dòng", "Two-Stream Membrane"),
  goal: L("Máy dán dùng 2 lõi + 1 vỏ mỗi mẻ. Nguồn cấp 30 lõi và 12 vỏ mỗi phút. Giao ≥ 12 màng/phút cho bến.", "A sealer needs 2 cores + 1 shell per batch. Sources: 30 cores and 12 shells per minute. Deliver ≥ 12 membranes/min."),
  band: L("Lớp 8 – THPT · bài Sâu đại học", "Grade 8 – upper secondary · university deep task"),
  W: 32,
  H: 16,
  terrain: [
    { x0: 8, y0: 6, x1: 10, y1: 8, land: false },
    { x0: 23, y0: 12, x1: 25, y1: 14, land: false },
  ],
  pre: [
    { kind: KIND.SOURCE, x: 2, y: 4, dir: 0, p0: ITEM.CORE, p1: per(30), locked: true },
    { kind: KIND.SOURCE, x: 2, y: 10, dir: 0, p0: ITEM.SHELL, p1: per(12), locked: true },
    { kind: KIND.GEN, x: 14, y: 7, dir: 0, p0: GEN_WIND, locked: true },
    { kind: KIND.SINK, x: 29, y: 7, dir: 0, p0: ITEM.MEMBRANE, p1: 0, locked: true },
    { kind: KIND.SINK, x: 29, y: 11, dir: 0, p0: ITEM.CORE, p1: 1, locked: true },
  ],
  tools: ["belt", "split", "filterInserter", "tunnel", "bridge", "pole", "seal"],
  limits: { seal: 2, filterInserter: 4 },
  splitModes: [SPLIT_MODE.RR, SPLIT_MODE.PRIORITY],
  filterItems: [ITEM.SHELL, ITEM.CORE],
  warm: 120 * SEC,
  win: 60 * SEC,
  gradeOpts: { warm: 120 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.MEMBRANE }] },
  axes: ["rate", "load"],
  predict: {
    q: L("Máy dán đủ điện: 2 lõi + 1 vỏ → 1 màng trong 3 s. Nguồn cấp 30 lõi, 12 vỏ mỗi phút. Bến nhận bao nhiêu màng/phút?", "One fully powered sealer: 2 cores + 1 shell → 1 membrane in 3 s. Sources: 30 cores, 12 shells per minute. Membranes/min at the dock?"),
    options: opt("12", "15", "20"),
    answer: "12",
  },
  bench: {
    note: L("Bàn thử: hai tuyến riêng dẫn vào máy ở (20,7)", "Bench: two separate lines into one sealer at (20,7)"),
    run: () => benchGrade(L11, L11_TWO, L11.gradeOpts).minPerMin,
    option: (v) => nearestOpt(L11.predict.options, v),
    unit: L("màng/phút", "membranes/min"),
  },
  judge: ({ g, layout }) => {
    const load = axisValue(L11, "load", { g, layout }) ?? 0;
    const rec = g.sinks.find((s) => s.label === 0);
    return {
      pass: g.minPerMin >= 11.9,
      opt: g.minPerMin >= 11.9 && load <= 60,
      lines: [
        L(`Bến màng: ${fmtVi(rec?.minPerMin ?? 0)}/phút (cần ≥ 12)`, `Membrane dock: ${fmt(rec?.minPerMin ?? 0)}/min (need ≥ 12)`),
        L(`Phụ tải ${load} W · ${Math.round(g.jPerItem ?? 0)} J/màng · máy rảnh ${Math.round(axisValue(L11, "idle", { g, layout }) ?? 0)}%`, `Installed load ${load} W · ${Math.round(g.jPerItem ?? 0)} J/membrane · machine idle ${Math.round(axisValue(L11, "idle", { g, layout }) ?? 0)}%`),
      ],
    };
  },
  stars: {
    pass: L("≥ 12 màng/phút mỗi phút đo", "≥ 12 membranes/min in every window"),
    opt: L("Đủ 12 với phụ tải ≤ 60 W (một máy)", "Full 12 with installed load ≤ 60 W (one machine)"),
    insight: L("Biến thể 22 lõi + 18 vỏ: dự đoán, đo rồi xác định kho nào đầy", "Variant 22 cores + 18 shells: predict, measure, name the input that fills up"),
  },
  why: ({ g, mode }) => {
    const m = g.idle[0];
    const st = m ? Math.round((100 * m.starved) / g.ticks) : 0;
    if (mode === "variant")
      return L(
        `Ba giới hạn ở biến thể: lõi 22 ÷ 2 = 11, vỏ 18 ÷ 1 = 18, máy 20 mẻ/phút → min = 11. Lần này máy chờ LÕI. Đo được ${fmtVi(g.minPerMin)} màng/phút, máy chờ nguyên liệu ${st}% thời gian. Chia luân phiên có thể làm lệch tỉ lệ 2 : 1 ở từng máy, khiến sản lượng thấp hơn.`,
        `Three limits in the variant: cores 22 ÷ 2 = 11, shells 18 ÷ 1 = 18, machine 20 batches/min → min = 11, now waiting for CORES. Measured ${fmt(g.minPerMin)} membranes/min; the sealer waited ${st}% of the time. Two machines taking turns can mismatch 2 : 1 pairs and fall lower.`,
      );
    return L(
      `Ba giới hạn: lõi 30 ÷ 2 = 15, vỏ 12 ÷ 1 = 12, máy 60 ÷ 3 s = 20 mẻ/phút → min = 12. Đo được ${fmtVi(g.minPerMin)} màng/phút. Máy thiếu nguyên liệu ${st}% thời gian vì chờ VỎ. 6 lõi/phút dư dồn trên tuyến (hoặc về bến thu hồi).`,
      `Three limits: cores 30 ÷ 2 = 15, shells 12 ÷ 1 = 12, machine 60 ÷ 3 s = 20 batches/min → min = 12. Measured ${fmt(g.minPerMin)} membranes/min; the sealer waited for input ${st}% of the time — for SHELLS. The 6 spare cores/min back up (or go to the recovery dock).`,
    );
  },
  formula: "min(30 ÷ 2, 12 ÷ 1, 20) = 12",
  hint: L("Máy dán nhận hàng từ phía sau và hai bên. Dẫn lõi vào một bên, vỏ vào bên kia. Đặt cột cách máy tối đa 2 ô rồi nối về cột gần trạm.", "The sealer accepts from the back and both sides: bring cores in one side, shells the other. It needs a pole within 2 tiles, linked to a pole by the station."),
  variant2: {
    label: L("22 lõi + 18 vỏ", "22 cores + 18 shells"),
    desc: L("Nguồn cấp 22 lõi và 18 vỏ mỗi phút.", "Sources change: 22 cores and 18 shells per minute."),
    mods: {
      params: [
        { k: "param", x: 2, y: 4, p1: per(22) },
        { k: "param", x: 2, y: 10, p1: per(18) },
      ],
    },
    q: L("Nguồn 22 lõi + 18 vỏ mỗi phút. Giữ bố cục CỦA BẠN, bến nhận bao nhiêu màng/phút?", "22 cores + 18 shells per minute, YOUR layout unchanged. Membranes/min at the dock?"),
    options: opt("10", "11", "12", "18"),
    answerOf: ({ g }) => nearestWithin(opt("10", "11", "12", "18"), g.minPerMin, 0.6),
    formula: "min(22 ÷ 2, 18 ÷ 1, 20) = 11",
    why: {
      q: L("Ở biến thể này, đầu vào nào là nút thắt? Kho nào dễ đầy?", "In this variant which input limits, and which buffer fills?"),
      options: [
        { id: "a", label: "Lõi giới hạn (22 ÷ 2 = 11); kho VỎ đầy / Cores limit (22 ÷ 2 = 11); the SHELL buffer fills" },
        { id: "b", label: "Vỏ giới hạn; kho lõi đầy / Shells limit; the core buffer fills" },
        { id: "c", label: "Máy giới hạn / The machine limits" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Trạm dùng 3 lõi + 2 vỏ mỗi mẻ, nguồn cấp 30 lõi, 12 vỏ/phút. Đầu vào nào là nút thắt?", "Transfer: a station uses 3 cores + 2 shells per batch; sources 30 cores, 12 shells/min. Which input limits?"),
    options: [
      { id: "core", label: "Lõi: 30 ÷ 3 = 10 mẻ / Cores: 30 ÷ 3 = 10" },
      { id: "shell", label: "Vỏ: 12 ÷ 2 = 6 mẻ / Shells: 12 ÷ 2 = 6" },
      { id: "both", label: "Cả hai như nhau / Both equally" },
    ],
    answer: "shell",
  },
  deep: {
    label: L("Quy hoạch tuyến tính với số máy nguyên", "Linear programming & whole machines"),
    // đề KHÔNG in sẵn s = 800 / trần 26⅔ (chơi thử D · bug 3) — lời giải ở `solution`, hiện sau khi kiểm chứng
    goal: L(
      "Nguồn 54 lõi + 24 vỏ/phút, giữ trạm 80 W. Dùng tối đa 2 máy dán (mỗi máy 60 W, 20 mẻ/phút khi đủ điện). Giao ≥ 24 màng/phút. Với x màng/phút, các ràng buộc là lõi 2x ≤ 54, vỏ x ≤ 24, máy x ≤ 20·n·s/Q (n máy, s = tỉ lệ cấp điện trên thang Q = 1200, thiếu điện thì s = Q·S/D). Tính tốc độ và sản lượng tối đa của hai máy trên trạm 80 W. Vì sao tăng lên 120 W vẫn không tăng sản lượng?",
      "Sources 54 cores + 24 shells/min, keep the 80 W station, at most 2 sealers (60 W each, 20 batches/min when fully powered). Deliver ≥ 24 membranes/min. Write the constraints for x membranes/min: cores 2x ≤ 54, shells x ≤ 24, machines x ≤ 20·n·s/Q (n machines, s = supply ratio on the Q = 1200 scale; an under-powered grid gives s = Q·S/D). Work out: how fast do two machines run on the 80 W station, what is the ceiling — and why would 120 W not raise the output here?",
    ),
    solution: L(
      "Hai máy cần D = 120 W, trạm S = 80 W → s = Q·S/D = 1200·80/120 = 800 (⅔ tốc độ) → trần máy 20·2·⅔ = 26⅔, lõi cho 54 ÷ 2 = 27, vỏ cho 24 → x = min(27, 24, 26⅔) = 24. Tăng lên 120 W, trần máy lên 40 nhưng vỏ vẫn chỉ 24. Vỏ đã thành nút thắt. Một máy đủ điện chỉ làm được 20 < 24.",
      "Solution: two machines need D = 120 W, the station gives S = 80 W → s = Q·S/D = 1200·80/120 = 800 (⅔ speed) → machine ceiling 20·2·⅔ = 26⅔; cores allow 54 ÷ 2 = 27, shells 24 → x = min(27, 24, 26⅔) = 24. At 120 W the machine ceiling becomes 40 but shells still cap at 24 — the bottleneck is shells, not power. One (fully powered) machine gives only 20 < 24.",
    ),
    kind: "play",
    mods: {
      params: [
        { k: "param", x: 2, y: 4, p1: per(54) },
        { k: "param", x: 2, y: 10, p1: per(24) },
      ],
    },
    evaluate: ({ layout }) => {
      const r = runContract(L11, layout, "deep");
      if (!r.g) return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const g = r.g;
      // lời giải thích theo CHÍNH lượt chạy (chơi thử D · bug 3: "Bến 0" trơ trọi trong khi nhãn bến lúc mới chạy ghi ~7/phút):
      // cùng bản đồ + bố cục, đếm màng tới bến trong 2 phút khởi động, rồi lý do rảnh của từng máy trong 2 phút đo
      const sim = buildSim(L11, L11.deep.mods);
      for (const c of layout) sim.setup(c);
      sim.run(L11.gradeOpts.warm);
      const dock = sim.entAt(29, 7);
      const warmN = dock >= 0 ? sim.crafts[dock] : 0;
      const per = g.sinks.find((s) => s.label === 0)?.perWindow ?? [];
      const sPct = Math.round((100 * g.minRate) / 1200);
      const lines: L2[] = [L(`Bến ${fmtVi(g.minPerMin)} màng/phút (cần ≥ 24) · từng phút đo: ${per.map(fmtVi).join(" · ")} · tỉ lệ cấp điện ${sPct}%`, `Dock ${fmt(g.minPerMin)} membranes/min (need ≥ 24) · each measured minute: ${per.map(fmt).join(" · ")} · supply ratio ${sPct}%`)];
      if (warmN > 0 && g.minPerMin < 1)
        lines.push(
          L(
            `Trong 2 phút khởi động bến đã nhận ${warmN} màng rồi dừng hẳn. Từ phút thứ 2, không còn màng tới vì tuyến tắc dần. Số trên nhãn bến lúc mới chạy chưa ổn định.`,
            `During the 2-minute warm-up the dock got ${warmN} membranes, then stopped — after minute 2 nothing arrives: the layout jams over time. The dock label right after starting is not the steady rate.`,
          ),
        );
      const pc = (v: number) => Math.round((100 * v) / Math.max(1, g.ticks));
      for (const m of g.idle) {
        const at = `(${sim.ex[m.e]},${sim.ey[m.e]})`;
        const [w, st, of, np] = [pc(m.working), pc(m.starved), pc(m.outFull), pc(m.noPower)];
        const cause =
          of >= 25
            ? L(" → đầu ra bị chặn: màng không đi tiếp. Kiểm tra xem lõi / vỏ có chặn đầu băng vào bến màng không. Bến chỉ nhận màng.", " → output blocked: membranes can't move on — check whether a core / shell is stuck at the head of the membrane dock's belt (it only takes membranes).")
            : st >= 25
              ? L(" → thiếu nguyên liệu: cấp đủ lõi và vỏ cho cả hai máy.", " → starved: split cores and shells so both machines get enough.")
              : np >= 25
                ? L(" → thiếu điện: đặt cột cách máy tối đa 2 ô rồi nối về trạm.", " → no power: needs a pole within 2 tiles, linked to the station.")
                : L("", "");
        lines.push(L(`Máy dán ${at}: chạy ${w}% · chờ nguyên liệu ${st}% · đầu ra đầy ${of}% · mất điện ${np}%${cause.vi}`, `Sealer ${at}: working ${w}% · starved ${st}% · output full ${of}% · no power ${np}%${cause.en}`));
      }
      if (g.idle.length === 1 && g.minPerMin < 23.9) lines.push(L("Một máy đủ điện làm tối đa 20 mẻ/phút < 24 nên cần máy thứ hai.", "One fully powered machine makes at most 20 batches/min < 24 — you need a second one."));
      return { ok: g.minPerMin >= 23.9, lines };
    },
  },
  refs: [
    { id: "twoLines", name: L("Hai tuyến riêng, một máy", "Two separate lines, one machine"), layout: L11_TWO, expect: { rate: 12, load: 60, cost: 66 } },
    {
      id: "mixed",
      name: L("Tuyến trộn + hai tay lọc, lõi dư về bến thu hồi", "Mixed line + two filter inserters, spare cores to recovery"),
      layout: [...route([[3, 4], [5, 4], [5, 9]], 1), ...route([[3, 10], [27, 10], [27, 11], [28, 11]], 0), seal(20, 8, 3), ins(20, 9, 3, INS.FILTER, ITEM.SHELL), ins(21, 9, 3, INS.FILTER, ITEM.CORE), belt(21, 8, 2), ...route([[20, 7], [20, 6], [28, 6]], 1), belt(28, 7, 0), pole(15, 8), pole(19, 7)],
      expect: { rate: 12, load: 60, cost: 77 },
    },
    {
      id: "twoMachines",
      name: L("Hai máy, chia cả hai nguyên liệu, hầm cắt chéo", "Two machines, both inputs split, tunnel crossing"),
      layout: [
        ...route([[3, 4], [11, 4]]),
        place(12, 4, KIND.SPLIT, 0),
        ...route([[13, 4], [18, 4]]),
        seal(19, 4, 0),
        ...route([[20, 4], [28, 4], [28, 6]], 1),
        belt(28, 7, 0),
        pair(KIND.TUNNEL, 12, 5, 1, 2),
        belt(12, 8, 1),
        ...route([[12, 9], [18, 9]]),
        belt(19, 9, 1),
        seal(19, 10, 0),
        ...route([[20, 10], [28, 10], [28, 8]], 3),
        ...route([[3, 10], [10, 10]]),
        place(11, 10, KIND.SPLIT, 0),
        ...route([[12, 10], [18, 10]]),
        ...route([[11, 9], [11, 6], [18, 6]], 0),
        ...route([[19, 6], [19, 5]], 3),
        pole(15, 8),
        pole(17, 7),
        pole(18, 3),
        pole(18, 11),
      ],
      expect: { rate: 12, load: 120, cost: 139 },
    },
  ],
  ...NO_TEXT,
};

// ═════════════════════════ MÀN 12 · Ba Lối Ra Biển ═════════════════════════

const L12_CORR = [3, 10, 16];
const l12North = route([[3, 4], [8, 4], [8, 3], [33, 3], [33, 9], [37, 9]], 1);
const l12MidFromS2 = [...route([[3, 15], [10, 15], [10, 10], [15, 10]], 0), pair(KIND.BRIDGE, 16, 10, 0, 5), ...route([[22, 10], [36, 10]])];
const l12MidFromS1 = [...route([[3, 4], [8, 4], [8, 10], [15, 10]], 0), pair(KIND.BRIDGE, 16, 10, 0, 5), ...route([[22, 10], [36, 10]])];
const l12South = [...route([[3, 15], [8, 15], [8, 16], [15, 16]], 0), pair(KIND.TUNNEL, 16, 16, 0, 5), ...route([[22, 16], [33, 16], [33, 11], [37, 11]], 3)];
const L12_MERGED = [...route([[3, 4], [8, 4], [8, 10], [15, 10]], 0), ...route([[3, 15], [9, 15], [9, 11]], 3), pair(KIND.BRIDGE, 16, 10, 0, 5), ...route([[22, 10], [36, 10]])];
const L12: Level2 = {
  id: "seaways",
  n: 12,
  island: "bacda",
  ruleset: 2,
  name: L("Ba Lối Ra Biển", "Three Ways to the Sea"),
  goal: L("Hai nguồn 180 kiện/phút ở một bờ, bến ở bờ đối diện. Chỉ có ba hàng ô vượt được dải nước. Bến cần ≥ 358/phút.", "Two 180 crates/min sources on one bank, the dock on the far bank. Only three rows can cross the strait. The dock needs ≥ 358/min."),
  band: L("THCS – đại học", "Lower secondary – university"),
  W: 40,
  H: 20,
  terrain: [
    { x0: 0, y0: 0, x1: 39, y1: 19, h: 1 },
    { x0: 16, y0: 0, x1: 21, y1: 19, water: true, h: 0 },
    { x0: 16, y0: 3, x1: 21, y1: 3, water: false, land: true, h: 1 },
    { x0: 16, y0: 10, x1: 16, y1: 10, water: false, land: true, h: 1 },
    { x0: 21, y0: 10, x1: 21, y1: 10, water: false, land: true, h: 1 },
    { x0: 16, y0: 16, x1: 21, y1: 16, water: false, land: true, h: 1 },
    { x0: 17, y0: 16, x1: 20, y1: 16, land: false },
  ],
  pre: [
    { kind: KIND.SOURCE, x: 2, y: 4, dir: 0, p0: ITEM.CRATE, p1: per(180), locked: true },
    { kind: KIND.SOURCE, x: 2, y: 15, dir: 0, p0: ITEM.CRATE, p1: per(180), locked: true },
    { kind: KIND.SINK, x: 37, y: 10, dir: 0, p0: ITEM.CRATE, p1: 0, locked: true },
  ],
  tools: ["belt", "split", "tunnel", "bridge"],
  splitModes: [SPLIT_MODE.RR],
  warm: 120 * SEC,
  win: 60 * SEC,
  gradeOpts: { warm: 120 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CRATE }] },
  axes: ["rate", "foot"],
  predict: {
    q: L("Hai nguồn, mỗi nguồn 180 kiện/phút. Một băng chở tối đa 240/phút. Gộp hai nguồn qua ĐÚNG MỘT lối thông thoáng. Bến nhận bao nhiêu kiện/phút?", "Both sources merge, then cross through EXACTLY ONE corridor, clear exit. Crates/min at the dock?"),
    options: opt("180", "240", "360"),
    answer: "240",
  },
  bench: {
    note: L("Bàn thử: gộp hai nguồn ở (9,10) rồi qua cầu ở hàng 10", "Bench: both sources merge at (9,10), then cross the row-10 bridge"),
    run: () => benchGrade(L12, L12_MERGED, L12.gradeOpts).minPerMin,
    option: (v) => nearestOpt(L12.predict.options, v),
    unit: L("kiện/phút", "crates/min"),
  },
  scenarios: (layout) =>
    L12_CORR.map((row) => ({
      id: `r${row}`,
      label: L(`Đóng hành lang hàng ${row}`, `Corridor row ${row} closed`),
      layout: layout.filter((c) => !(c.k !== "batch" && "y" in c && c.y === row && c.x >= 16 && c.x <= 21)),
    })),
  judge: ({ g, scen }) => {
    const worst = scen?.length ? Math.min(...scen.map((s) => s.min)) : 0;
    return {
      pass: g.minPerMin >= 358,
      opt: g.minPerMin >= 358 && (g.footprint <= 77 || worst >= 328),
      lines: [
        L(`Bến ${fmtVi(g.minPerMin)} kiện/phút (cần ≥ 358) · mặt bằng F = ${g.footprint} · C = ${g.cost}`, `Dock ${fmt(g.minPerMin)} crates/min (need ≥ 358) · footprint F = ${g.footprint} · C = ${g.cost}`),
        L(`Đóng từng hành lang: ${scen?.map((s) => `${s.id.slice(1)}→${Math.round(s.min)}`).join(" · ") ?? "—"}`, `Close one corridor: ${scen?.map((s) => `${s.id.slice(1)}→${Math.round(s.min)}`).join(" · ") ?? "—"}`),
      ],
    };
  },
  stars: {
    pass: L("Bến ≥ 358 kiện/phút cả hai phút đo", "Dock ≥ 358 crates/min in both minutes"),
    opt: L("Mặt bằng F ≤ 77 HOẶC ≥ 328/phút khi đóng BẤT KỲ một hành lang", "Footprint F ≤ 77 OR ≥ 328/min with ANY one corridor closed"),
    insight: L("Biến thể đóng hành lang giữa: dự đoán, đo rồi giải thích lát cắt", "Variant: middle corridor closed — predict, measure, explain the cut"),
  },
  why: ({ g, scen }) => {
    const lanes = scen ? scen.filter((s) => s.min < g.minPerMin - 1).length : 0;
    return L(
      `Một băng chở tối đa 240/phút. Trần qua lát cắt dải nước = 240 × số hành lang có hàng. Hai nguồn 180 cần ≥ 2 luồng độc lập (360 ≤ 2 × 240). Đo được ${fmtVi(g.minPerMin)}/phút, có ${lanes} hành lang chở hàng${scen?.length ? `, ca đóng xấu nhất còn ${Math.round(Math.min(...scen.map((s) => s.min)))}` : ""}.`,
      `One belt carries at most 240/min, so a cut across the strait is capped at 240 × corridors in use. Two 180 sources need ≥ 2 independent lanes (360 ≤ 2 × 240). You measured ${fmt(g.minPerMin)}/min; ${lanes} corridor(s) carry load${scen?.length ? `, worst closure leaves ${Math.round(Math.min(...scen.map((s) => s.min)))}` : ""}.`,
    );
  },
  formula: "Q ≤ min(360, 240 × k)",
  hint: L("Gộp hai nguồn vào một băng thì tối đa 240. Dùng lối riêng cho mỗi nguồn: băng thường ở hàng 3, cầu ở hàng 10 (16→21), hầm ở hàng 16 (16→21).", "Merging both sources onto one belt caps at 240. Give each source its own corridor: row 3 is plain ground, row 10 needs a bridge (16→21), row 16 a tunnel (16→21)."),
  variant2: {
    label: L("Đóng hành lang giữa", "Middle corridor closed"),
    desc: L("Sự cố làm đóng hành lang ở hàng 10.", "The row-10 corridor is closed (incident)."),
    mods: {},
    q: L("Hành lang giữa (hàng 10) đóng. Giữ bố cục CỦA BẠN, bến nhận bao nhiêu/phút?", "The middle corridor (row 10) closes, YOUR layout unchanged. Crates/min at the dock?"),
    options: opt("180", "240", "330", "360"),
    answerOf: ({ scen }) => nearestOpt(opt("180", "240", "330", "360"), scen?.find((s) => s.id === "r10")?.min ?? 0),
    why: {
      q: L("Vì sao gộp hai nguồn qua một lối thì tối đa 240?", "Why does merging both sources into one corridor give only 240?"),
      options: [
        { id: "a", label: "Lát cắt qua một băng tối đa 240/phút / A cut through one belt is at most 240/min" },
        { id: "b", label: "Bộ chia làm chậm / Splitters slow things" },
        { id: "c", label: "Bến nhận tối đa 240 / The dock accepts 240 at most" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Ba hành lang dồn vào một cổng cuối chỉ nhận 300/phút. Nếu tăng mỗi hành lang lên 400/phút thì sao?", "Transfer: three corridors feed one final gate accepting 300/min. What if each corridor rises to 400/min?"),
    options: [
      { id: "gate", label: "Không tăng: lát cắt mới là cổng 300 — đo tiếp cổng / No gain: the gate (300) is the new cut — measure it next" },
      { id: "x3", label: "Tăng gấp ba / Triples" },
      { id: "1200", label: "Lên 1 200 / Reaches 1,200" },
    ],
    answer: "gate",
  },
  deep: {
    label: L("Luồng cực đại / lát cắt cực tiểu khi tắc", "Max-flow / min-cut & incidents"),
    goal: L(
      "Một hành lang: tối đa 240 (lát cắt một cạnh). Hai hành lang: lát cắt tại nguồn 2 × 180 = 360. Dùng ba hành lang để chịu sự cố: đạt min(Q đóng Bắc, Q đóng giữa, Q đóng Nam) ≥ 328. Bộ chia luân phiên + dồn ứ ngược có thể làm luồng thực thấp hơn luồng tĩnh tối ưu.",
      "One corridor: bound 240 (a one-edge cut). Two corridors: the cut at the sources, 2 × 180 = 360. Three corridors under incidents: reach min(Q north closed, Q middle closed, Q south closed) ≥ 328 — real flow from round-robin splitters + backpressure can fall short of the optimal static flow.",
    ),
    kind: "play",
    evaluate: ({ layout }) => {
      const r = runContract(L12, layout, "deep");
      if (!r.g) return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const q = r.scen ?? [];
      const worst = q.length ? Math.min(...q.map((s) => s.min)) : 0;
      return {
        ok: r.g.minPerMin >= 358 && worst >= 328,
        lines: [L(`Đủ lối: ${fmtVi(r.g.minPerMin)}/phút · đóng ${q.map((s) => `${s.id.slice(1)}→${Math.round(s.min)}`).join(" · ")} · thấp nhất ${Math.round(worst)} (cần ≥ 328)`, `All open: ${fmt(r.g.minPerMin)}/min · closed ${q.map((s) => `${s.id.slice(1)}→${Math.round(s.min)}`).join(" · ")} · worst ${Math.round(worst)} (need ≥ 328)`)],
      };
    },
  },
  refs: [
    { id: "northMid", name: L("Bắc + giữa", "North + middle"), layout: [...l12North, ...l12MidFromS2], expect: { rate: 360, foot: 77, cost: 91, robust: 180 } },
    { id: "midSouth", name: L("Giữa + Nam", "Middle + south"), layout: [...l12MidFromS1, ...l12South], expect: { rate: 360, foot: 73, cost: 105, robust: 180 } },
    {
      id: "three",
      name: L("Cả ba hành lang", "All three corridors"),
      layout: [
        ...route([[3, 4], [4, 4]]),
        place(5, 4, KIND.SPLIT, 0),
        ...route([[5, 3], [33, 3], [33, 9], [37, 9]], 1),
        ...route([[6, 4], [14, 4], [14, 9]], 1),
        ...route([[3, 15], [4, 15]]),
        place(5, 15, KIND.SPLIT, 0),
        ...route([[5, 16], [15, 16]], 0),
        pair(KIND.TUNNEL, 16, 16, 0, 5),
        ...route([[22, 16], [33, 16], [33, 11], [37, 11]], 3),
        ...route([[6, 15], [14, 15], [14, 11]], 3),
        belt(14, 10, 0),
        belt(15, 10, 0),
        pair(KIND.BRIDGE, 16, 10, 0, 5),
        ...route([[22, 10], [36, 10]]),
      ],
      expect: { rate: 360, foot: 125, cost: 163, robust: 330 },
    },
  ],
  ...NO_TEXT,
};

// ───────────── danh mục ─────────────

export const LEVELS2: Level2[] = [L4, L5, L6, L7, L8, L9, L10, L11, L12];
/** màn 13–24 (giai đoạn 2 · B3, bộ luật 3) — CHỈ nạp qua đây (levels3.ts dùng hàm của tệp này lúc chạy, không lúc nạp) */
export { LEVELS3, LEVELS4, LEVELS5 };
export const LEVEL2_BY_ID: Record<string, Level2> = Object.fromEntries([...LEVELS2, ...LEVELS3, ...LEVELS4, ...LEVELS5].map((l) => [l.id, l]));
/** mọi màn (giai đoạn 0 + 1 + 2) theo id */
export const ALL_LEVELS: LevelSpec[] = [...LEVELS.filter((l) => l.n > 0), ...LEVELS2, ...LEVELS3, ...LEVELS4, ...LEVELS5, ...LEVELS.filter((l) => l.n === 0)];
export const ALL_BY_ID: Record<string, LevelSpec> = Object.fromEntries(ALL_LEVELS.map((l) => [l.id, l]));
/** thứ tự chơi 1–12 */
export const ORDER: string[] = ALL_LEVELS.filter((l) => l.n > 0).map((l) => l.id);
export const ISLANDS: { id: Island; name: L2; levels: string[] }[] = [
  { id: "binhluu", name: L("Bến Bình Lưu", "Binh Luu Wharf"), levels: ["first", "split", "rhythm", "slots", "sort", "priority", "night"] },
  { id: "bacda", name: L("Eo Bậc Đá", "Stepstone Strait"), levels: ["shoulder", "wires", "brownout", "membrane", "seaways"] },
  ...ISLANDS3,
  ...ISLANDS4,
  ...ISLANDS5,
];
export const isLevel2 = (s: LevelSpec | undefined): s is Level2 => !!s && s.ruleset === 2 && "gradeOpts" in s;
// màn 13+ dùng hàm chấm của tệp này lúc chạy (phụ thuộc một chiều levels2 → levels3)
bindLevels3({ runContract, countLayout, nearestWithin, nearestOpt, buildSim });
bindLevels4({ runContract, countLayout, nearestWithin, nearestOpt, buildSim });
bindLevels5({ runContract, countLayout, nearestWithin, nearestOpt, buildSim });
