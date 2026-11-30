"use client";
/**
 * Dẫn đường ở Quảng trường: bản đồ lớn (mở bằng phím M / chạm bản đồ nhỏ) + điểm đến đang dẫn
 * (cột sáng trong cảnh, mũi tên trên bản đồ nhỏ). Tới nơi (≤ ARRIVE_R) hoặc rời Quảng trường thì tự xoá.
 */
import { create } from "zustand";
import type { HubDestId } from "@/lib/world/hubMap";

export const useHubNav = create<{ open: boolean; dest: HubDestId | null }>(() => ({ open: false, dest: null }));

export function openHubMap(open = true) {
  useHubNav.setState({ open });
}
export function guideTo(dest: HubDestId | null) {
  useHubNav.setState({ dest, open: false });
}
