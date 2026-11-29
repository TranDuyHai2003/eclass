/**
 * Trạng thái vòng chơi "Nắn dốc, thả ván" của Thung lũng Hàm số (docs/ai-reviews/function-valley/PLAN.md).
 * Logic thuần ở lib/world/valleyLevels.ts; đây chỉ giữ màn hiện tại, tay cầm, lượt thả đang phát lại và tiến độ cục bộ.
 */
import { create } from "zustand";
import { LEVELS, placeHandle, simulate, starsFor, GRID, type HandleId, type Handles, type Pt, type RunResult } from "@/lib/world/valleyLevels";

const SAVE_KEY = "world.valley.v2";

export interface ValleyRun {
  result: RunResult;
  /** performance.now() lúc thả */
  t0: number;
  /** đã báo kết quả (sau khi phát xong) */
  done: boolean;
}

type S = {
  level: number;
  handles: Handles;
  sel: HandleId | null;
  /** đang kéo (khoá máy quay, hiện toạ độ nổi) */
  dragging: HandleId | null;
  run: ValleyRun | null;
  /** số lần thả ở màn hiện tại (tính sao) */
  launches: number;
  /** sao đã đạt theo id màn */
  stars: Record<string, number>;
  /** bảng biến thiên đang mở */
  table: boolean;
  /** khoảng x của đường ray trong bài neo của máy chủ */
  chRange: { xMin: number; xMax: number };
};

function load(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
    return v && typeof v === "object" && v.stars && typeof v.stars === "object" ? v.stars : {};
  } catch {
    return {};
  }
}
function save(stars: Record<string, number>) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ stars }));
  } catch {}
}

/** Màn đầu tiên chưa qua (hoặc màn cuối) */
function firstOpen(stars: Record<string, number>) {
  const i = LEVELS.findIndex((l) => !stars[l.id]);
  return i < 0 ? LEVELS.length - 1 : i;
}

export const useValley = create<S>(() => ({
  level: 0,
  handles: LEVELS[0].start,
  sel: null,
  dragging: null,
  run: null,
  launches: 0,
  stars: {},
  table: true,
  chRange: { xMin: -4, xMax: 4 },
}));

let loaded = false;
/** Gọi khi vào khu: nạp tiến độ, mở màn đầu tiên chưa qua */
export function enterValley(compact: boolean) {
  const stars = loaded ? useValley.getState().stars : load();
  loaded = true;
  const level = firstOpen(stars);
  useValley.setState({ stars, level, handles: LEVELS[level].start, sel: null, dragging: null, run: null, launches: 0, table: !compact });
}

export const curLevel = () => LEVELS[useValley.getState().level];

/** Màn i mở khi mọi màn trước đó trong chương trước đã qua (màn trong cùng chương mở theo thứ tự) */
export function levelOpen(i: number, stars = useValley.getState().stars) {
  return i === 0 || !!stars[LEVELS[i - 1].id] || !!stars[LEVELS[i].id];
}

export function setLevel(i: number) {
  if (i < 0 || i >= LEVELS.length || !levelOpen(i)) return;
  useValley.setState({ level: i, handles: LEVELS[i].start, sel: null, dragging: null, run: null, launches: 0 });
}

export function moveHandle(id: HandleId, to: Pt) {
  const s = useValley.getState();
  const lv = LEVELS[s.level];
  if (lv.lock?.includes(id) || s.run) return;
  const h = placeHandle(lv, s.handles, id, to);
  if (h.A.x !== s.handles.A.x || h.A.y !== s.handles.A.y || h.B.x !== s.handles.B.x || h.B.y !== s.handles.B.y) useValley.setState({ handles: h });
}

export function nudge(dx: number, dy: number) {
  const s = useValley.getState();
  const id = s.sel ?? movable()[0];
  if (!id) return;
  const p = s.handles[id];
  if (s.sel !== id) useValley.setState({ sel: id });
  moveHandle(id, { x: p.x + dx * GRID, y: p.y + dy * GRID });
}

/** Tay cầm kéo được của màn hiện tại */
export function movable(): HandleId[] {
  const lv = curLevel();
  return (["A", "B"] as HandleId[]).filter((id) => !lv.lock?.includes(id));
}

export function cycleSel() {
  const m = movable();
  if (!m.length) return;
  const s = useValley.getState().sel;
  useValley.setState({ sel: m[(Math.max(-1, m.indexOf(s as HandleId)) + 1) % m.length] });
}

export function launch() {
  const s = useValley.getState();
  if (s.run && !s.run.done) return;
  const result = simulate(LEVELS[s.level], s.handles);
  useValley.setState({ run: { result, t0: performance.now(), done: false }, launches: s.launches + 1, sel: null, dragging: null });
  return result;
}

/** Phát lại xong: ghi sao nếu thắng */
export function finishRun() {
  const s = useValley.getState();
  if (!s.run || s.run.done) return;
  const lv = LEVELS[s.level];
  const stars = { ...s.stars };
  if (s.run.result.ok) {
    stars[lv.id] = Math.max(stars[lv.id] ?? 0, starsFor(s.launches));
    save(stars);
  }
  useValley.setState({ run: { ...s.run, done: true }, stars });
}

/** Bỏ lượt đang xem, giữ hình để sửa */
export function editAgain() {
  useValley.setState({ run: null });
}

export function resetLevel() {
  const s = useValley.getState();
  useValley.setState({ handles: LEVELS[s.level].start, run: null, sel: null });
}

/** Chương đã qua hết (mở thẻ xác nhận phát hiện) */
export function chapterDone(ch: number, stars = useValley.getState().stars) {
  const ls = LEVELS.filter((l) => l.chapter === ch);
  return ls.length > 0 && ls.every((l) => !!stars[l.id]);
}

/** Thời gian phát lại: phần dao động tắt dần trong đáy tua nhanh ×2,5 */
export const PLAY_FAST = 2.5;
export function playTime(r: RunResult, realSec: number) {
  if (r.trapAt === undefined || realSec <= r.trapAt) return realSec;
  return r.trapAt + (realSec - r.trapAt) * PLAY_FAST;
}
export function playLength(r: RunResult) {
  return r.trapAt === undefined ? r.duration : r.trapAt + (r.duration - r.trapAt) / PLAY_FAST;
}
