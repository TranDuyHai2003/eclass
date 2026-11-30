"use client";
/**
 * Trạng thái client của Làng Bến Mây (F0): mùa đang xem, ô luống trưng bày, gợi ý nổi, chế độ quy hoạch;
 * máy quay quy hoạch 2.5D (biến đổi mỗi khung, không qua React). Mặc định: góc nhìn thứ ba (Player + máy quay sẵn có).
 */
import { create } from "zustand";
import { showcaseTiles, type CropTile } from "@/lib/world/farm/farmLayout";
import type { FarmTime, Season } from "@/lib/world/farm/farmSeasons";
import { ZOOM_DEFAULT } from "@/lib/world/farm/farmCamera";

export const useFarm = create<{ season: Season; time: FarmTime; tiles: CropTile[]; hint: { text: string; at: number } | null; plan: boolean; cell: { x: number; z: number; tile: boolean } | null }>(() => ({
  season: "spring",
  time: "morning",
  tiles: showcaseTiles(),
  hint: null,
  /** chế độ quy hoạch (máy quay 2.5D chéo từ trên, bật bằng Tab / nút) */
  plan: false,
  /** ô đang nhắm (khoá lưới 1 m trước mặt nhân vật) */
  cell: null,
}));

/** máy quay quy hoạch: nấc xoay (×90°), zoom 0…1, góc / khoảng cách đang nội suy, khoảng cách vừa ghi vào store (nhận biết lăn chuột) */
export const FARM = { step: 0, zoom: ZOOM_DEFAULT, yaw: 0, pitch: 0.8, dist: 15, written: 0, on: false };
export function rotateFarmCam(d: number) {
  FARM.step += d;
}
export function togglePlan(on?: boolean) {
  useFarm.setState((s) => ({ plan: on ?? !s.plan }));
}
