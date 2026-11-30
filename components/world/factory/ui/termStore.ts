"use client";
/**
 * Tấm phủ "Trạm điều hành" (ui/Terminal.tsx): MỘT chỗ cho mọi bảng phụ của nhà máy — khoa học, bản đồ / hợp đồng / tình hình
 * (thế giới mở), xây cùng nhau, bản thiết kế, phím tắt, hướng dẫn, lớp học. Tab đang mở suy ra từ ba nguồn có sẵn để mã cũ
 * (nút chip thời tiết, chuông cảnh báo, nút Khoa học…) vẫn mở đúng tab mà không phải biết tấm phủ:
 *  useSci.hub ≠ null → "sci" · useSandbox.panel ∈ {map, board, b1} → tab đó · còn lại → useTerm.tab.
 */
import { create } from "zustand";
import { useSandbox } from "../sandbox/sandboxState";
import { useSci } from "../science/scienceStore";

export type TermTab = "sci" | "map" | "board" | "b1" | "coop" | "bp" | "keys" | "tut" | "class";
const SB = new Set<TermTab>(["map", "board", "b1"]);

export const useTerm = create<{ tab: TermTab | null; last: TermTab }>(() => ({ tab: null, last: "keys" }));

const derive = (hub: unknown, panel: string | null, own: TermTab | null): TermTab | null => (hub ? "sci" : panel && SB.has(panel as TermTab) ? (panel as TermTab) : own);

export function termTab(): TermTab | null {
  return derive(useSci.getState().hub, useSandbox.getState().panel, useTerm.getState().tab);
}
export function useTermTab(): TermTab | null {
  const hub = useSci((s) => s.hub);
  const panel = useSandbox((s) => s.panel);
  const own = useTerm((s) => s.tab);
  return derive(hub, panel, own);
}

/** mở đúng một tab (đóng nguồn của các tab khác) */
export function openTerm(t: TermTab) {
  const sci = useSci.getState();
  if (t !== "sci" && sci.hub) useSci.setState({ hub: null, quest: null });
  const sp = useSandbox.getState().panel;
  if (!SB.has(t) && sp && SB.has(sp as TermTab)) useSandbox.setState({ panel: null });
  if (t === "sci") useSci.setState({ hub: sci.hub ?? "quests", glass: null });
  else if (SB.has(t)) useSandbox.setState({ panel: t as "map" | "board" | "b1" });
  useTerm.setState({ tab: t === "sci" || SB.has(t) ? null : t, last: t });
}
export function closeTerm() {
  const cur = termTab();
  if (cur) useTerm.setState({ last: cur });
  if (useSci.getState().hub) useSci.setState({ hub: null, quest: null });
  const sp = useSandbox.getState().panel;
  if (sp && SB.has(sp as TermTab)) useSandbox.setState({ panel: null });
  useTerm.setState({ tab: null });
}
export function toggleTerm(t?: TermTab) {
  const cur = termTab();
  if (cur && (!t || cur === t)) closeTerm();
  else openTerm(t ?? useTerm.getState().last);
}
