/**
 * Hình dạng đảo nổi (chỉ phần vẽ): chữ nhật bo góc rộng hơn vùng chơi một chút, mép gợn lồi ra ngoài.
 * Dùng chung cho mặt đảo, vách đá, chỗ đặt trang trí / cỏ (không đặt ra ngoài góc bo).
 */
import type { MapDef } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";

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

export interface OutlinePoint {
  x: number;
  z: number;
  /** Pháp tuyến hướng ra ngoài (đơn vị) */
  nx: number;
  nz: number;
}

/**
 * Viền đảo: `n` điểm quanh tâm (ngược chiều kim đồng hồ nhìn từ trên xuống, theo góc tăng dần).
 * Mép chỉ gợn LỒI ra (0 … wobble) để vùng chơi luôn nằm trọn trong đảo.
 */
export function islandOutline(s: IslandShape, n: number, seed: number, wobble: number, calm?: (x: number, z: number) => boolean): OutlinePoint[] {
  const r = createRng(seed);
  const ph = [r.next(), r.next(), r.next()].map((v) => v * Math.PI * 2);
  const out: OutlinePoint[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    // tìm mép dọc tia từ tâm (chia đôi)
    let lo = 0;
    let hi = Math.hypot(s.hw, s.hd) + 1;
    for (let k = 0; k < 30; k++) {
      const m = (lo + hi) / 2;
      if (roundedRectSdf(dx * m, dz * m, s.hw, s.hd, s.r) < 0) lo = m;
      else hi = m;
    }
    const x = dx * lo;
    const z = dz * lo;
    // pháp tuyến = gradient của hàm khoảng cách
    const e = 0.01;
    let nx = roundedRectSdf(x + e, z, s.hw, s.hd, s.r) - roundedRectSdf(x - e, z, s.hw, s.hd, s.r);
    let nz = roundedRectSdf(x, z + e, s.hw, s.hd, s.r) - roundedRectSdf(x, z - e, s.hw, s.hd, s.r);
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    const g = 0.5 + 0.3 * Math.sin(a * 5 + ph[0]) + 0.2 * Math.sin(a * 11 + ph[1]) + 0.12 * Math.sin(a * 23 + ph[2]);
    const w = calm?.(x, z) ? 0 : wobble * Math.max(0, Math.min(1, g));
    out.push({ x: x + nx * w, z: z + nz * w, nx, nz });
  }
  return out;
}
