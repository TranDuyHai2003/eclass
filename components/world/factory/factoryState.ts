"use client";
/**
 * Trạng thái Bến Bình Lưu phía giao diện (docs/ai-reviews/factory-map/PLAN.md §3):
 *  • `useFactory` (zustand, React): màn, công cụ, hướng, lớp Quan sát, pha dự đoán → xây → đo → giải thích, sao (lưu cục bộ),
 *    hoàn tác / làm lại.
 *  • `live` (ngoài React, đổi mỗi khung): khung món / máy từ lõi, bố cục, gương lưới (cập nhật lạc quan khi bấm), số liệu.
 * Lõi mô phỏng chạy trong Web Worker (simLink.ts); ở đây chỉ gửi lệnh và nhận dữ liệu.
 */
import { create } from "zustand";
import { KIND, type Dir } from "@/lib/world/factory/defs";
import { LEVEL_BY_ID, judge, starsOf, toolCmd, type Measurement, type ToolId, type Verdict } from "@/lib/world/factory/levels";
import { toolKey, type Command, type ToolKey } from "@/lib/world/factory/sim";
import { LAYOUT_STRIDE, type FrameMsg, type FromHost, type LayoutMsg, type StatsMsg } from "@/lib/world/factory/host";
import type { StressOpts } from "@/lib/world/factory/stress";
import { sfx } from "@/lib/world/sfx";
import { qolToast } from "../ui/notes";
import { useWorld } from "../store";
import { SimLink } from "./simLink";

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
};

export type Phase = "build" | "measure" | "result";

interface FS {
  level: string;
  tool: Tool;
  dir: Dir;
  overlay: boolean;
  paused: boolean;
  phase: Phase;
  measureP: number;
  predict: string | null;
  /** thẻ dự đoán đang mở (thu gọn được) */
  predictOpen: boolean;
  variant: boolean;
  variantPredict: string | null;
  quiz: string | null;
  result: null | { v: Verdict; m: Measurement; stars: number; predictedRight: boolean };
  runs: number;
  stars: Record<string, number>;
  selected: number | null;
  newBelts: number;
  undo: Command[][];
  redo: Command[][];
  rev: number;
  statsAt: number;
  mode: "worker" | "main";
  hint: boolean;
  /** điểm đầu của "chạm–chạm" (cảm ứng) */
  tapStart: { x: number; y: number } | null;
}

const SAVE = "world.factory.v1";
function loadStars(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE) || "{}");
    return v && typeof v.stars === "object" && v.stars ? v.stars : {};
  } catch {
    return {};
  }
}
function saveStars(stars: Record<string, number>) {
  try {
    localStorage.setItem(SAVE, JSON.stringify({ stars }));
  } catch {}
}

export const useFactory = create<FS>(() => ({
  level: "first",
  tool: "view",
  dir: 0,
  overlay: false,
  paused: false,
  phase: "build",
  measureP: 0,
  predict: null,
  predictOpen: true,
  variant: false,
  variantPredict: null,
  quiz: null,
  result: null,
  runs: 0,
  stars: {},
  selected: null,
  newBelts: 0,
  undo: [],
  redo: [],
  rev: 0,
  statsAt: 0,
  mode: "worker",
  hint: false,
  tapStart: null,
}));

const vi = () => useWorld.getState().lang === "vi";
const T = (a: string, b: string) => (vi() ? a : b);

// ───────────── vòng đời ─────────────

let cmdId = 0;
/** mở khu: tạo cầu nối lõi (Worker) + nạp màn đầu tiên chưa qua */
export function startFactory() {
  if (!live.link) live.link = new SimLink(onMsg);
  const stars = loadStars();
  const order = ["first", "split", "rhythm"];
  const level = order.find((id) => !stars[id]) ?? "sandbox";
  useFactory.setState({ stars, mode: live.link.mode });
  loadLevel(level);
}
export function stopFactory() {
  live.link?.dispose();
  live.link = null;
  live.frame = null;
  live.layout = null;
  live.stats = null;
  live.grid.clear();
  live.byId.clear();
}

export function loadLevel(id: string, stress?: StressOpts) {
  const spec = LEVEL_BY_ID[id];
  if (!spec && !stress) return;
  live.frame = null;
  live.stats = null;
  live.check = null;
  live.link?.send(stress ? { t: "init", stress } : { t: "init", level: id });
  useFactory.setState({
    level: stress ? "stress" : id,
    tool: spec?.tools.includes("belt") ? "belt" : "view",
    dir: 0,
    phase: "build",
    measureP: 0,
    predict: null,
    predictOpen: !!spec?.predict,
    variant: false,
    variantPredict: null,
    quiz: null,
    result: null,
    runs: 0,
    selected: null,
    newBelts: 0,
    undo: [],
    redo: [],
    paused: false,
    hint: false,
    tapStart: null,
    overlay: id === "sandbox" ? useFactory.getState().overlay : false,
  });
}

// ───────────── tin từ lõi ─────────────

function onMsg(m: FromHost) {
  switch (m.t) {
    case "layout": {
      live.layout = m;
      live.W = m.W;
      live.H = m.H;
      live.land = m.land;
      live.grid.clear();
      live.byId.clear();
      const a = m.ents;
      for (let i = 0; i < a.length; i += LAYOUT_STRIDE) {
        const e: MirrorEnt = { id: a[i], kind: a[i + 1], dir: a[i + 2], x: a[i + 3], y: a[i + 4], p0: a[i + 5], p1: a[i + 6], locked: !!a[i + 7], entry: a[i + 8], seg: a[i + 9] };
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
      return;
    }
    case "stats":
      live.stats = m;
      useFactory.setState({ statsAt: performance.now() });
      return;
    case "result":
      if (!m.res.ok && m.res.err && m.res.applied === 0) errToast(m.res.err);
      return;
    case "measured":
      onMeasured(m.m);
      return;
    case "check":
      live.check = m;
      console.info("[factory] replay check", m);
      return;
  }
}

const TOOL_NAME: Record<ToolKey, [string, string]> = {
  belt: ["băng tải", "belts"],
  split: ["bộ chia", "splitters"],
  press: ["lò ép", "presses"],
  assemble: ["máy lắp", "assemblers"],
  chest: ["kho đệm", "buffers"],
  source: ["nguồn", "sources"],
  sink: ["bến", "docks"],
};
let lastErr = 0;
function errToast(err: string, tool?: ToolKey) {
  const now = performance.now();
  if (now - lastErr < 900) return;
  lastErr = now;
  const spec = LEVEL_BY_ID[useFactory.getState().level];
  let text = "";
  if (err === "water") text = T("Ô này là nước — không xây được", "That tile is water");
  else if (err === "occupied") text = T("Ô đã có công trình", "Tile is occupied");
  else if (err === "locked") text = T("Công trình cố định của bến — không sửa được", "Fixed structure — can't be changed");
  else if (err === "limit") {
    const k = tool ?? "split";
    const n = spec?.limits?.[k];
    text = T(`Hết ${TOOL_NAME[k][0]} (tối đa ${n ?? "?"})`, `Out of ${TOOL_NAME[k][1]} (max ${n ?? "?"})`);
  } else return;
  sfx.miss();
  qolToast(text, { key: "factory-err", kind: "warn", ms: 2600 });
}

// ───────────── lệnh xây + hoàn tác ─────────────

/** áp dụng lạc quan một lệnh vào gương lưới, trả lệnh ngược (để hoàn tác) */
function mirrorApply(cmd: Command, inv: Command[]) {
  if (cmd.k === "batch") {
    for (const c of cmd.cmds) mirrorApply(c, inv);
    return;
  }
  const W = live.W;
  if (cmd.x < 0 || cmd.y < 0 || cmd.x >= W || cmd.y >= live.H) return;
  const c = cmd.y * W + cmd.x;
  const cur = live.grid.get(c);
  if (cmd.k === "place") {
    if (!cur) {
      if (!live.land[c]) return;
      live.grid.set(c, { id: -1, kind: cmd.kind, dir: cmd.dir, x: cmd.x, y: cmd.y, p0: cmd.p0 ?? 0, p1: cmd.p1 ?? 0, locked: false, entry: cmd.dir, seg: -1 });
      inv.push({ k: "remove", x: cmd.x, y: cmd.y });
    } else if (cur.kind === KIND.BELT && cmd.kind === KIND.BELT && !cur.locked && cur.dir !== cmd.dir) {
      inv.push({ k: "rotate", x: cmd.x, y: cmd.y, dir: cur.dir as Dir });
      cur.dir = cmd.dir;
    }
  } else if (cmd.k === "remove") {
    if (cur && !cur.locked) {
      inv.push({ k: "place", x: cmd.x, y: cmd.y, kind: cur.kind as never, dir: cur.dir as Dir, p0: cur.p0, p1: cur.p1 });
      live.grid.delete(c);
    }
  } else if (cmd.k === "rotate") {
    if (cur && !cur.locked) {
      const nd = cmd.dir ?? (((cur.dir + 1) & 3) as Dir);
      inv.push({ k: "rotate", x: cmd.x, y: cmd.y, dir: cur.dir as Dir });
      cur.dir = nd;
    }
  }
}

/** số công trình người chơi đã đặt theo loại (gương lưới) */
export function countPlaced(k: ToolKey) {
  let n = 0;
  for (const e of live.grid.values()) if (!e.locked && toolKey(e.kind, e.p0) === k) n++;
  return n;
}

/** gửi một thao tác xây (một bước hoàn tác) */
export function issue(cmds: Command[], opts: { record?: boolean } = {}) {
  if (!cmds.length || !live.link) return;
  // giới hạn công cụ: báo ngay (không chờ lõi)
  const spec = LEVEL_BY_ID[useFactory.getState().level];
  for (const c of cmds)
    if (c.k === "place" && spec?.limits) {
      const k = toolKey(c.kind, c.p0 ?? 0);
      const lim = spec.limits[k];
      if (lim !== undefined && !live.grid.has(c.y * live.W + c.x) && countPlaced(k) >= lim) {
        errToast("limit", k);
        return;
      }
    }
  const before = new Set(live.grid.keys());
  const inv: Command[] = [];
  mirrorApply({ k: "batch", cmds }, inv);
  let added = 0;
  for (const c of cmds) if (c.k === "place" && c.kind === KIND.BELT && !before.has(c.y * live.W + c.x) && live.grid.has(c.y * live.W + c.x)) added++;
  const cmd: Command = cmds.length === 1 ? cmds[0] : { k: "batch", cmds };
  live.link.send({ t: "cmd", id: ++cmdId, cmd });
  const s = useFactory.getState();
  if (opts.record !== false && inv.length) useFactory.setState({ undo: [...s.undo.slice(-63), inv.reverse()], redo: [] });
  useFactory.setState((st) => ({ newBelts: st.newBelts + added, phase: st.phase === "result" ? "build" : st.phase, result: st.phase === "result" ? null : st.result, rev: st.rev + 1 }));
}

export function undo() {
  const s = useFactory.getState();
  const inv = s.undo[s.undo.length - 1];
  if (!inv) return;
  const back: Command[] = [];
  mirrorApply({ k: "batch", cmds: inv }, back);
  live.link?.send({ t: "cmd", id: ++cmdId, cmd: { k: "batch", cmds: inv } });
  useFactory.setState({ undo: s.undo.slice(0, -1), redo: [...s.redo, back.reverse()], rev: s.rev + 1 });
  sfx.uiBack();
}
export function redo() {
  const s = useFactory.getState();
  const fwd = s.redo[s.redo.length - 1];
  if (!fwd) return;
  const back: Command[] = [];
  mirrorApply({ k: "batch", cmds: fwd }, back);
  live.link?.send({ t: "cmd", id: ++cmdId, cmd: { k: "batch", cmds: fwd } });
  useFactory.setState({ redo: s.redo.slice(0, -1), undo: [...s.undo, back.reverse()], rev: s.rev + 1 });
  sfx.click();
}

/** đặt công cụ hiện tại tại ô (x, y) */
export function placeAt(x: number, y: number) {
  const s = useFactory.getState();
  if (s.tool === "view" || s.tool === "remove") return;
  issue([toolCmd(s.tool, x, y, s.dir)]);
  sfx.block("place", 1);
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
    sfx.block("break", 1);
  }
}
export function rotateAt(x: number, y: number) {
  const e = live.grid.get(y * live.W + x);
  if (!e) return false;
  if (e.locked) {
    errToast("locked");
    return true;
  }
  issue([{ k: "rotate", x, y }]);
  sfx.click();
  return true;
}

// ───────────── đo · dự đoán · kết quả ─────────────

export function setSpeed(paused: boolean) {
  useFactory.setState({ paused });
  live.link?.send({ t: "speed", v: paused ? 0 : 1 });
}

export function startMeasure() {
  const s = useFactory.getState();
  const spec = LEVEL_BY_ID[s.level];
  if (!spec || s.phase === "measure") return;
  live.link?.send({ t: "measure", warm: spec.warm, win: spec.win, fast: 10 });
  useFactory.setState({ phase: "measure", measureP: 0, predictOpen: false, result: null, paused: false, selected: null });
  sfx.cast();
}
export function cancelMeasure() {
  live.link?.send({ t: "cancelMeasure" });
  useFactory.setState({ phase: "build", measureP: 0 });
}

function onMeasured(m: Measurement) {
  const s = useFactory.getState();
  const spec = LEVEL_BY_ID[s.level];
  if (!spec) return;
  const v = judge(spec, m, { variant: s.variant, newBelts: s.newBelts });
  const predictedRight = !!spec.predict && s.predict === spec.predict.answer;
  const star3 = v.star3 && (!s.variant || s.variantPredict === spec.variant?.predict.answer);
  const stars = starsOf(v.pass, predictedRight, star3);
  const best = Math.max(s.stars[spec.id] ?? 0, stars);
  const all = { ...s.stars, [spec.id]: best };
  if (spec.n > 0) saveStars(all);
  useFactory.setState({ phase: "result", result: { v: { ...v, star3 }, m, stars, predictedRight }, runs: s.runs + 1, stars: all, hint: !v.pass && s.runs + 1 >= 2 });
  if (v.pass) sfx.levelUp();
  else sfx.miss();
}

export function choosePredict(id: string) {
  useFactory.setState({ predict: id, predictOpen: false });
  sfx.click();
}

/** C2: chuyển sang biến thể (nguồn 9/phút) rồi đo lại */
export function runVariant(answer: string) {
  const s = useFactory.getState();
  const spec = LEVEL_BY_ID[s.level];
  if (!spec?.variant) return;
  useFactory.setState({ variantPredict: answer, variant: true });
  for (const c of spec.variant.cmds) live.link?.send({ t: "cmd", id: ++cmdId, cmd: c });
  startMeasure();
}

export function requestCheck() {
  live.link?.send({ t: "check" });
}
