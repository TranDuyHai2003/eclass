/**
 * Biển sống quanh nhà máy (lượt "Sống động") — logic THUẦN (test được): tuyến thuyền ngoài khơi + chỗ sóng vỗ chân vách đá.
 *
 *  • Thuyền: chạy trên các LUỒNG thẳng dọc bờ Đông / Tây, cách lưới ≥ 9 m (ngoài đạo cụ ven nước, ngoài kiến trúc hậu cảnh phía Bắc —
 *    xem dressPlan.planSkyline: xa nhất |x| = W/2 + 7), hai đầu luồng nằm ngoài khung nhìn (Bắc sâu trong sương, Nam quá mép dưới) → đi
 *    hết luồng thì vòng lại đầu mà không thấy "hiện ra từ hư không". Bồng bềnh nhẹ; giảm chuyển động → thuyền neo đứng.
 *  • Sóng vỗ: trung điểm mỗi cạnh ô ĐÁ (vách) giáp ô nước trong lưới; giới hạn số chỗ, rải pha / cỡ theo hạt giống cố định.
 */
import { cellKit, hash2, type DressSrc } from "./dressPlan";

export interface BoatLane {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** m / s */
  speed: number;
  /** pha khởi đầu 0…1 */
  phase: number;
  scale: number;
}

/** khoảng lùi tối thiểu của luồng thuyền so với mép lưới (m) */
export const BOAT_CLEAR = 9;

export function boatLanes(W: number, H: number): BoatLane[] {
  const hw = W / 2;
  const hh = H / 2;
  const far = hh + 40;
  const near = hh + 24;
  return [
    // Đông: xuôi Nam (về phía máy quay), hai thuyền lệch pha
    { x0: hw + BOAT_CLEAR + 0.5, z0: -far, x1: hw + BOAT_CLEAR + 0.5, z1: near, speed: 1.05, phase: 0.18, scale: 1 },
    { x0: hw + BOAT_CLEAR + 3.5, z0: -far, x1: hw + BOAT_CLEAR + 3.5, z1: near, speed: 0.8, phase: 0.71, scale: 0.85 },
    // Tây: ngược Bắc
    { x0: -(hw + BOAT_CLEAR + 1), z0: near, x1: -(hw + BOAT_CLEAR + 1), z1: -far, speed: 0.95, phase: 0.45, scale: 0.92 },
  ];
}

/** vị trí + hướng mũi (yaw quanh trục đứng, mẫu đi theo +X) của thuyền trên luồng ở thời điểm t (s) */
export function boatPose(l: BoatLane, t: number): { x: number; z: number; yaw: number; u: number } {
  const len = Math.hypot(l.x1 - l.x0, l.z1 - l.z0) || 1;
  const u = (((l.phase + (t * l.speed) / len) % 1) + 1) % 1;
  const dx = (l.x1 - l.x0) / len;
  const dz = (l.z1 - l.z0) / len;
  return { x: l.x0 + (l.x1 - l.x0) * u, z: l.z0 + (l.z1 - l.z0) * u, yaw: Math.atan2(-dz, dx), u };
}

export interface SurfSpot {
  x: number;
  z: number;
  /** pháp tuyến ra biển (xz) */
  nx: number;
  nz: number;
  phase: number;
  size: number;
}
const DXY = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

/** chỗ sóng vỗ: cạnh ô đá giáp ô nước trong lưới (mép lưới là vành bờ bê tông — không vỗ); ≤ max chỗ, mỗi chỗ một pha / cỡ cố định */
export function surfSpots(src: DressSrc, max = 72): SurfSpot[] {
  const k = cellKit(src);
  if (!k.terrain) return [];
  const out: SurfSpot[] = [];
  for (let y = 0; y < k.H; y++)
    for (let x = 0; x < k.W; x++) {
      const c = y * k.W + x;
      if (!k.isRock(c)) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + DXY[d][0];
        const ny = y + DXY[d][1];
        // chỉ ô nước TRONG lưới: ngoài lưới là sân đỗ / kè của vành bờ (không phải mặt biển)
        const water = k.inside(nx, ny) && k.isWater(ny * k.W + nx);
        if (!water) continue;
        const h = hash2(x * 4 + d, y, 31);
        out.push({
          x: x + 0.5 + DXY[d][0] * 0.56 - k.W / 2,
          z: y + 0.5 + DXY[d][1] * 0.56 - k.H / 2,
          nx: DXY[d][0],
          nz: DXY[d][1],
          phase: h,
          size: 0.75 + 0.5 * hash2(x, y * 4 + d, 7),
        });
      }
    }
  if (out.length <= max) return out;
  // thưa đều theo thứ tự (giữ phân bố dọc vách)
  const step = out.length / max;
  return Array.from({ length: max }, (_, i) => out[Math.floor(i * step)]);
}

/** chu kỳ một đợt sóng vỗ (s) theo pha chỗ — 2,6…4,2 s, không đồng bộ giữa các chỗ */
export const surfPeriod = (phase: number) => 2.6 + 1.6 * phase;
