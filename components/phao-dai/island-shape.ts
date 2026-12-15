/**
 * Vùng chơi (chỉ phần vẽ): chữ nhật bo góc rộng hơn bản đồ một chút; trang trí, cỏ đặt bên trong, rừng xa đặt bên ngoài (terrain.ts).
 */
import type { MapDef } from "@/lib/phao-dai/map";

export interface IslandShape {
  /** Nửa chiều rộng / sâu (đã cộng phần mép) */
  hw: number;
  hd: number;
  /** Bán kính bo góc */
  r: number;
}

export function islandShape(map: Pick<MapDef, "width" | "depth">): IslandShape {
  return { hw: map.width / 2 + 0.35, hd: map.depth / 2 + 0.35, r: 2.4 };
}

/** Khoảng cách có dấu tới mép chữ nhật bo góc (âm = bên trong) */
export function roundedRectSdf(x: number, z: number, hw: number, hd: number, r: number) {
  const qx = Math.abs(x) - (hw - r);
  const qz = Math.abs(z) - (hd - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
}

/** Điểm (x, z) nằm trong đảo, cách mép ít nhất `margin` */
export function insideIsland(map: Pick<MapDef, "width" | "depth">, x: number, z: number, margin = 0) {
  const s = islandShape(map);
  return roundedRectSdf(x, z, s.hw, s.hd, s.r) < -margin;
}
