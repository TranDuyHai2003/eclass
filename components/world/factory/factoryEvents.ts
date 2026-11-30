"use client";
/**
 * Sự kiện "cảm giác chơi" của cảnh nhà máy (Lượt Vui) — MÓC cho giao diện (agent UI nối vào, cảnh không sửa HUD):
 *
 *   import { onFactoryEvent, useFactoryOutput } from "./factoryEvents";
 *   useEffect(() => onFactoryEvent((e) => { if (e.k === "cine-start") … }), []);
 *
 * | k              | khi nào                                                    | gợi ý cho UI                                                  |
 * |----------------|------------------------------------------------------------|---------------------------------------------------------------|
 * | line-online    | món ĐẦU TIÊN tới một bến trong lượt chơi màn này ("mạch thông") | chip "Tuyến đã thông!" ngắn 1,5 s                           |
 * | cine-start     | màn ĐẠT → cinematic 2–3 s (camera lướt tuyến, pháo sáng, sao)   | hoãn / làm mờ thẻ kết quả tới `cine-end` (hoặc hiện ngay, tuỳ) |
 * | cine-star      | sao thứ i (0-based) bật trong cảnh                          | bật sao i trên thẻ kết quả cùng nhịp                          |
 * | cine-end       | hết cinematic (aborted = người chơi chạm / bấm phím để bỏ qua)  | hiện thẻ kết quả đầy đủ                                       |
 * | milestone      | sản lượng tổng vượt một mốc (lib/world/factory/milestones.ts) | thẻ trao thưởng "Danh hiệu xưởng: …" + thanh tới mốc sau      |
 * | unlock         | màn có công cụ lần đầu gặp                                   | khoảnh khắc trao công cụ mới (ô hotbar loé, nhãn MỚI)         |
 *
 * Trạng thái bền (đọc bằng hook): `useFactoryOutput` — tổng món đã giao, mốc gần nhất, công cụ đã gặp, cine đang chạy.
 */
import { create } from "zustand";
import { MILESTONES, crossed, newTools, sinkDeltas, type Milestone } from "@/lib/world/factory/milestones";

export type FactoryEvent =
  | { k: "line-online"; sink: number; x: number; y: number; cells: number }
  | { k: "cine-start"; stars: number; dur: number; level: string }
  | { k: "cine-star"; i: number; of: number }
  | { k: "cine-end"; aborted: boolean }
  | { k: "milestone"; m: Milestone; total: number }
  | { k: "unlock"; tools: string[]; level: string };

const subs = new Set<(e: FactoryEvent) => void>();
export function emitFactoryEvent(e: FactoryEvent) {
  for (const s of subs) {
    try {
      s(e);
    } catch (err) {
      console.warn("[factory] lỗi trong bộ nghe sự kiện", err);
    }
  }
}
export function onFactoryEvent(fn: (e: FactoryEvent) => void): () => void {
  subs.add(fn);
  return () => void subs.delete(fn);
}

const KEY = "world.factory.output.v1";
interface Saved {
  total: number;
  tools: string[];
}
function load(): Saved {
  try {
    const s = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (s) {
      const o = JSON.parse(s) as Partial<Saved>;
      return { total: Math.max(0, Math.floor(Number(o.total) || 0)), tools: Array.isArray(o.tools) ? o.tools.filter((t) => typeof t === "string") : [] };
    }
  } catch {
    /* bộ nhớ trình duyệt bị chặn → chạy không lưu */
  }
  return { total: 0, tools: [] };
}
let saveT: ReturnType<typeof setTimeout> | null = null;
function save() {
  if (saveT) return;
  saveT = setTimeout(() => {
    saveT = null;
    const s = useFactoryOutput.getState();
    try {
      localStorage.setItem(KEY, JSON.stringify({ total: s.total, tools: s.tools }));
    } catch {
      /* bỏ qua */
    }
  }, 1500);
}

export interface OutputState {
  /** tổng món đã giao tới bến (mọi màn, tốc độ thường) */
  total: number;
  /** mốc gần nhất vừa đạt trong phiên này (null = chưa) + lúc đạt (performance.now) */
  last: Milestone | null;
  lastAt: number;
  /** công cụ đã từng gặp */
  tools: string[];
  /** cinematic hoàn thành màn đang chạy */
  cine: boolean;
  loaded: boolean;
}

export const useFactoryOutput = create<OutputState>(() => ({ total: 0, last: null, lastAt: 0, tools: [], cine: false, loaded: false }));

function ensure() {
  const s = useFactoryOutput.getState();
  if (s.loaded) return s;
  const v = load();
  useFactoryOutput.setState({ total: v.total, tools: v.tools, loaded: true });
  return useFactoryOutput.getState();
}

const lastSink = new Map<number, number>();
/** quên bộ đếm bến (nạp màn khác): lần đọc đầu tiên sau đó chỉ ghi mốc */
export function resetSinkCounters() {
  lastSink.clear();
}

/**
 * Cộng món giao từ khung mô phỏng. Trả các mốc vừa vượt (cảnh dùng để bắn pháo sáng ở bến) — sự kiện `milestone` đã phát.
 */
export function addDeliveries(ids: ArrayLike<number>, counts: ArrayLike<number>, fast: boolean): Milestone[] {
  const add = sinkDeltas(lastSink, ids, counts, fast);
  if (!add) return [];
  const s = ensure();
  const total = s.total + add;
  const hit = crossed(s.total, total);
  useFactoryOutput.setState(hit.length ? { total, last: hit[hit.length - 1], lastAt: performance.now() } : { total });
  save();
  for (const m of hit) emitFactoryEvent({ k: "milestone", m, total });
  return hit;
}

/** màn mới: công cụ lần đầu gặp → sự kiện `unlock` */
export function noteTools(level: string, tools: readonly string[]) {
  const s = ensure();
  const fresh = newTools(new Set(s.tools), tools);
  if (!fresh.length) return [];
  useFactoryOutput.setState({ tools: [...s.tools, ...fresh] });
  save();
  emitFactoryEvent({ k: "unlock", tools: fresh, level });
  return fresh;
}

export { MILESTONES };
