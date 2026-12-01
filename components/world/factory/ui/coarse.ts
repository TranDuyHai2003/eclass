"use client";
/**
 * Màn cảm ứng (`pointer: coarse`) — để không hiện tên PHÍM (R, V, C, Esc…) cho người chơi không có bàn phím (chơi thử mù 1/12).
 * CSS cùng luật: ui6.css ẩn `kbd` / `.w-kbd` / số phím hotbar dưới `@media (pointer: coarse)`.
 * Chuột (`pointer: fine`): chữ hướng dẫn ghi "Nhấp" / "Click" thay cho "Chạm" / "Tap" — đổi từ ở MỘT hàm (toolNames.byPointer).
 */
import { useCallback, useSyncExternalStore } from "react";
import { byPointer } from "@/lib/world/factory/toolNames";

export const COARSE_MQ = "(pointer: coarse)";
export const FINE_MQ = "(pointer: fine)";

const sub = (q: string) => (cb: () => void) => {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia(q);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const subCoarse = sub(COARSE_MQ);
const subFine = sub(FINE_MQ);
const snap = () => (typeof window !== "undefined" && !!window.matchMedia?.(COARSE_MQ).matches);
/** chuột / bút cảm ứng chính xác là thiết bị trỏ chính (ngoài React: toast, gợi ý dựng trong kho trạng thái) */
export const isFine = () => typeof window !== "undefined" && !!window.matchMedia?.(FINE_MQ).matches;

/** true khi thiết bị trỏ chính là ngón tay */
export function useCoarse(): boolean {
  return useSyncExternalStore(subCoarse, snap, () => false);
}
/** true khi thiết bị trỏ chính là chuột */
export function useFine(): boolean {
  return useSyncExternalStore(subFine, isFine, () => false);
}
/** hàm đổi chữ theo thiết bị trỏ đang dùng ("Chạm" → "Nhấp" khi dùng chuột) */
export function usePtr(): (s: string) => string {
  const fine = useFine();
  return useCallback((s: string) => byPointer(s, fine), [fine]);
}
/** như usePtr, ngoài React */
export const ptr = (s: string) => byPointer(s, isFine());
