"use client";
/**
 * Màn cảm ứng (`pointer: coarse`) — để không hiện tên PHÍM (R, V, C, Esc…) cho người chơi không có bàn phím (chơi thử mù 1/12).
 * CSS cùng luật: ui6.css ẩn `kbd` / `.w-kbd` / số phím hotbar dưới `@media (pointer: coarse)`.
 */
import { useSyncExternalStore } from "react";

export const COARSE_MQ = "(pointer: coarse)";

function subscribe(cb: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia(COARSE_MQ);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const snap = () => (typeof window !== "undefined" && !!window.matchMedia?.(COARSE_MQ).matches);

/** true khi thiết bị trỏ chính là ngón tay */
export function useCoarse(): boolean {
  return useSyncExternalStore(subscribe, snap, () => false);
}
