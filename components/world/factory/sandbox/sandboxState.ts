"use client";
/**
 * Trạng thái giao diện của sandbox thế giới mở (PLAN.md "Giai đoạn 2 — A2 sandbox nền"):
 *  • `useSandbox`: số liệu thế giới từ Worker (xu, mỏ đã biết + ước lượng, khảo sát đang chạy, bảng đơn, hợp đồng), bảng đang mở.
 *  • Khởi tạo: seed / preset / cỡ thế giới hoặc bản lưu (IndexedDB `world-factory` · khoá `world:v1`, byte chính tắc + CRC).
 *  • Tự lưu: Worker xuất bản lưu mỗi 20 s + khi rời thế giới / đóng khu (giữ cầu nối tới khi nhận bản lưu cuối, tối đa 1,5 s).
 *  • `camFocus`: máy quay nhảy tới bến A khi vào thế giới / giữ chỗ đang nhìn khi mở rộng vùng xây (FactoryScene đọc khi đổi khung).
 * Không import factoryState (factoryState import file này) — thao tác cần `loadLevel` / máy quay nằm ở SandboxHud.tsx.
 */
import { create } from "zustand";
import type { SimLink } from "../simLink";
import { WorldGen, type PresetId } from "@/lib/world/factory/world/gen";
import { initialFrame, worldSaveFromBytes, type WorldInit, type WorldOp, type WorldResMsg, type WorldSave, type WorldSavedMsg, type WorldStatsMsg } from "@/lib/world/factory/world/runtime";
import type { L2 } from "@/lib/world/factory/defs";
import { qolToast } from "../../ui/notes";
import { useWorld } from "../../store";

export type SbPanel = null | "setup" | "map" | "board" | "b1";
export type SbSel = null | { kind: "region"; rx: number; ry: number } | { kind: "dep"; id: number };

export interface SaveMeta {
  seed: number;
  size: number;
  preset: PresetId;
  at: number;
  tick: number;
  frame: [number, number, number, number];
  chunks: number;
  bytes: number;
}

interface SB {
  stats: WorldStatsMsg | null;
  panel: SbPanel;
  sel: SbSel;
  save: SaveMeta | null;
  savedAt: number;
}
export const useSandbox = create<SB>(() => ({ stats: null, panel: null, sel: null, save: null, savedAt: 0 }));

/** máy quay: ô (toạ độ trong khung SẮP tới) cần nhìn + khoảng cách — FactoryScene áp khi bố cục đổi kích thước */
export const camFocus = { pending: null as null | { x: number; y: number; dist: number; W: number; H: number } };

const vi = () => useWorld.getState().lang === "vi";
const tx = (m: L2) => (vi() ? m.vi : m.en);

// ───────────── khởi tạo ─────────────

let pending: { world?: WorldInit; worldSave?: Uint8Array } = {};
let link: SimLink | null = null;
let autoTimer: ReturnType<typeof setInterval> | null = null;
let saveId = 0;
/** cầu nối chờ bản lưu cuối để đóng */
let closing: { link: SimLink; timer: ReturnType<typeof setTimeout> } | null = null;

export const randomSeed = () => (Math.floor(Math.random() * 0x7fffffff) >>> 0) || 1;

/** đặt thế giới sẽ mở ở lần nạp màn kế tiếp (gọi trước loadLevel(WORLD_ID)) */
export function setWorldInit(init: WorldInit) {
  pending = { world: init };
  // máy quay vào bến A ngay khi bố cục đầu tới (luồng chính tự tính điểm xuất phát — cùng hàm thuần với Worker)
  try {
    const g = new WorldGen(init);
    const f = initialFrame(g);
    const a = g.start().dockA;
    camFocus.pending = { x: a[0] - f.x0, y: a[1] - f.y0, dist: 26, W: f.W, H: f.H };
  } catch {
    camFocus.pending = null;
  }
  useSandbox.setState({ stats: null, sel: null });
}
/** mở bản lưu (byte) ở lần nạp màn kế tiếp; false = bản lưu hỏng */
export function setWorldSave(bytes: Uint8Array): boolean {
  const sv = worldSaveFromBytes(bytes);
  if (!sv) return false;
  pending = { worldSave: bytes };
  const g = new WorldGen(sv);
  const a = g.start().dockA;
  const [x0, y0, W, H] = sv.frame;
  const inside = a[0] >= x0 && a[1] >= y0 && a[0] < x0 + W && a[1] < y0 + H;
  camFocus.pending = inside ? { x: a[0] - x0, y: a[1] - y0, dist: 26, W, H } : { x: W / 2, y: H / 2, dist: 40, W, H };
  useSandbox.setState({ stats: null, sel: null });
  return true;
}
/** phần "init" của tin gửi Worker (factoryState.loadLevel gọi) */
export function worldInitMsg(): { world?: WorldInit; worldSave?: Uint8Array } {
  const p = pending.worldSave ? { worldSave: pending.worldSave } : { world: pending.world ?? { seed: 1, size: 2048, preset: "peace" as PresetId } };
  return p;
}
/** factoryState gọi sau khi gửi init thế giới: nhớ cầu nối + bật tự lưu */
export function worldAttach(l: SimLink | null) {
  link = l;
  if (autoTimer) clearInterval(autoTimer);
  autoTimer = setInterval(() => requestSave(), 20000);
}
export function requestSave() {
  if (!link) return;
  link.send({ t: "worldSave", id: ++saveId });
}
/** rời thế giới (đổi màn): xin bản lưu cuối — Worker trả trước khi dựng màn mới */
export function worldLeave(l: SimLink | null) {
  if (l) l.send({ t: "worldSave", id: ++saveId });
  if (autoTimer) clearInterval(autoTimer);
  autoTimer = null;
  link = null;
  useSandbox.setState({ stats: null, panel: useSandbox.getState().panel === "setup" ? "setup" : null, sel: null });
}
/** đóng khu khi đang ở thế giới: xin bản lưu cuối rồi mới đóng cầu nối. true = đã nhận trách nhiệm đóng */
export function worldStop(l: SimLink | null): boolean {
  if (!l || !link) return false;
  if (autoTimer) clearInterval(autoTimer);
  autoTimer = null;
  link = null;
  l.send({ t: "worldSave", id: ++saveId });
  closing = { link: l, timer: setTimeout(() => finishClose(), 1500) };
  return true;
}
function finishClose() {
  if (!closing) return;
  clearTimeout(closing.timer);
  closing.link.dispose();
  closing = null;
}

/** gửi thao tác thế giới */
let opId = 0;
export function worldOp(op: WorldOp) {
  link?.send({ t: "world", id: ++opId, op });
}
// móc dev (QA / giáo viên thử manifest): __sandbox.setWorldInit({ seed, size, preset, b1o: { grace: 0 } }) rồi __factory.loadLevel("world")
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") (window as unknown as Record<string, unknown>).__sandbox = { setWorldInit, useSandbox, worldOp };

// ───────────── tin từ Worker ─────────────

export function onWorldMsg(m: WorldStatsMsg | WorldResMsg | WorldSavedMsg) {
  if (m.t === "world") {
    for (const e of m.ev) qolToast(tx(e), { key: `sb-ev-${tx(e).slice(0, 24)}`, ms: 3600 });
    useSandbox.setState({ stats: m });
    return;
  }
  if (m.t === "worldRes") {
    if (m.msg) qolToast(tx(m.msg), { key: "sb-res", kind: m.ok ? undefined : "warn", ms: m.ok ? 2200 : 3200 });
    return;
  }
  // bản lưu
  void idbPut(SAVE_KEY, m.data).then((ok) => {
    if (ok) {
      const sv = worldSaveFromBytes(m.data);
      useSandbox.setState({ savedAt: performance.now(), save: sv ? metaOf(sv, m.data.length) : useSandbox.getState().save });
    }
    if (closing) finishClose();
  });
}

function metaOf(sv: WorldSave, bytes: number): SaveMeta {
  return { seed: sv.seed, size: sv.size, preset: sv.preset, at: sv.at, tick: sv.sim.tick, frame: sv.frame, chunks: sv.chunks.length, bytes };
}

// ───────────── IndexedDB (cùng CSDL với factorySave.ts) ─────────────

export const SAVE_KEY = "world:v1";
let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((res) => {
    try {
      if (typeof indexedDB === "undefined") return res(null);
      const r = indexedDB.open("world-factory", 1);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains("saves")) r.result.createObjectStore("saves");
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch {
      res(null);
    }
  });
  return dbp;
}
function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return db().then(
    (d) =>
      new Promise<T | null>((res) => {
        if (!d) return res(null);
        try {
          const t = d.transaction("saves", mode);
          const req = fn(t.objectStore("saves"));
          t.oncomplete = () => res(req.result ?? null);
          t.onerror = () => res(null);
          t.onabort = () => res(null);
        } catch {
          res(null);
        }
      }),
  );
}
async function idbPut(key: string, v: Uint8Array): Promise<boolean> {
  const r = await idb("readwrite", (s) => s.put(v, key));
  return r !== null;
}
export async function loadWorldBytes(): Promise<Uint8Array | null> {
  const v = await idb<unknown>("readonly", (s) => s.get(SAVE_KEY));
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  return null;
}
/** đọc thông tin bản lưu (bảng thiết lập) */
export async function refreshSaveMeta() {
  const b = await loadWorldBytes();
  const sv = b ? worldSaveFromBytes(b) : null;
  useSandbox.setState({ save: sv && b ? metaOf(sv, b.length) : null });
}
