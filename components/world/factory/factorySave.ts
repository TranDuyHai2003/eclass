"use client";
/**
 * Lưu cục bộ nhà máy (RESEARCH_ARCH_CODEX.md §7 "Solo dùng IndexedDB"): mỗi màn / chế độ một ô (`saveSlot`), giá trị = byte của
 * lib/world/factory/save.ts (chính tắc + CRC, có móc nâng cấp). Ghi đè từng ô trong MỘT giao dịch (bản cũ còn nguyên nếu ghi lỗi).
 * Trình duyệt chặn IndexedDB (riêng tư / hết hạn mức) → mọi hàm trả null / false, trò chơi vẫn chạy (xuất tệp vẫn dùng được).
 * Thư viện bản thiết kế cá nhân: localStorage `world.factory.bp.v1` (chuỗi MN1 nhỏ, ≤ 40 bản).
 */
import { saveBytes, saveFromBytes, type FactorySave } from "@/lib/world/factory/save";
import { decodeBlueprint } from "@/lib/world/factory/blueprint";

const DB = "world-factory";
const STORE = "saves";
let dbp: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((res) => {
    try {
      if (typeof indexedDB === "undefined") return res(null);
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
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

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | null): Promise<T | null> {
  return db().then(
    (d) =>
      new Promise<T | null>((res) => {
        if (!d) return res(null);
        try {
          const t = d.transaction(STORE, mode);
          const req = fn(t.objectStore(STORE));
          t.oncomplete = () => res(req ? (req.result ?? null) : null);
          t.onerror = () => res(null);
          t.onabort = () => res(null);
        } catch {
          res(null);
        }
      }),
  );
}

/** đọc ô lưu (null = chưa có / hỏng / không có IndexedDB) */
export async function loadSlot(slot: string): Promise<FactorySave | null> {
  const v = await tx<unknown>("readonly", (s) => s.get(slot));
  if (!(v instanceof Uint8Array) && !(v instanceof ArrayBuffer)) return null;
  return saveFromBytes(v instanceof Uint8Array ? v : new Uint8Array(v));
}
/** ghi ô lưu (một giao dịch; true = đã ghi) */
export async function storeSlot(slot: string, s: FactorySave): Promise<boolean> {
  const b = saveBytes(s);
  const r = await tx("readwrite", (st) => st.put(b, slot));
  return r !== null;
}
export async function dropSlot(slot: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(slot));
}

// ───────────── thư viện bản thiết kế ─────────────

export interface BpEntry {
  id: string;
  name: string;
  s: string;
  /** số công trình */
  n: number;
  at: number;
}
const BP_KEY = "world.factory.bp.v1";
export function loadBpLib(): BpEntry[] {
  try {
    const a = JSON.parse(localStorage.getItem(BP_KEY) || "[]");
    if (!Array.isArray(a)) return [];
    return a.filter((x) => x && typeof x.s === "string" && decodeBlueprint(x.s).ok).slice(0, 40);
  } catch {
    return [];
  }
}
export function storeBpLib(lib: BpEntry[]) {
  try {
    localStorage.setItem(BP_KEY, JSON.stringify(lib.slice(0, 40)));
  } catch {}
}

/** tải tệp văn bản về máy (xuất bản lưu / bản thiết kế) */
export function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
