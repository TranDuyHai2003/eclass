"use client";
/**
 * Phản hồi tức thì khi thao tác (D1): đặt đúng → vòng vàng lan ra; nối vào cổng nhận (băng đổ vào máy / bến / kho) → vòng ngọc
 * + tiếng "ting"; bị từ chối → dấu đỏ rung ở ô đang trỏ. factoryState gọi `emitFx("bad")` khi lõi / HUD từ chối; đặt / nối do
 * ui/WorldMarks.tsx tự dò từ thay đổi bố cục (không cần móc vào FactoryScene).
 */
export type FxKind = "place" | "link" | "bad";
export type Fx = { k: FxKind; x?: number; y?: number; at: number };
const subs = new Set<(f: Fx) => void>();
export function emitFx(k: FxKind, x?: number, y?: number) {
  const f: Fx = { k, x, y, at: typeof performance !== "undefined" ? performance.now() : 0 };
  for (const s of subs) s(f);
}
export function onFx(fn: (f: Fx) => void): () => void {
  subs.add(fn);
  return () => void subs.delete(fn);
}
