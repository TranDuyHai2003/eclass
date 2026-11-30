/**
 * Máy quay 2.5D của Làng Bến Mây (F0): góc chéo cố định theo khu, xoay theo nấc 90°, phóng / thu đổi cả khoảng cách lẫn góc
 * ngẩng (gần → thấp hơn, thấy trời; xa → cao hơn, đọc ô luống). Thuần — FarmScene áp lên store (camYaw / camPitch / camDist).
 */
import type { FarmZone } from "./farmLayout";

const DEG = Math.PI / 180;
/** góc ngẩng mặc định theo khu (độ): ruộng nhìn cao để đọc ô luống, làng hạ thấp để thấy mặt tiền + mái */
export const ZONE_PITCH: Record<FarmZone, number> = { field: 50, home: 46, village: 44 };
/** zoom 0 (gần) … 1 (xa); mặc định */
export const ZOOM_DEFAULT = 0.5;
export const ZOOM_MIN = 0;
export const ZOOM_MAX = 1;

export type FarmView = { dist: number; pitch: number; fov: number };

/**
 * Góc nhìn theo khu + zoom + tỉ lệ khung (rộng / cao). Điện thoại dọc: FOV lớn hơn + lùi xa để bề ngang vẫn thấy ≈ 9–10 m (đủ một luống).
 * pitch (rad) luôn trong [30°, 58°].
 */
export function farmView(zone: FarmZone, zoom: number, aspect: number): FarmView {
  const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
  const base = ZONE_PITCH[zone];
  // zoom 0 → hạ 16°, zoom 1 → nâng 8° (quanh góc khu)
  const pitchDeg = Math.min(58, Math.max(30, base + (z - ZOOM_DEFAULT) * (z < ZOOM_DEFAULT ? 32 : 16)));
  const portrait = aspect < 0.9;
  const fov = portrait ? 52 : 32;
  const dist = (8.5 + z * 14) * (portrait ? 1.18 : 1);
  return { dist, pitch: pitchDeg * DEG, fov };
}

/** nấc xoay (0…3) → yaw máy quay (0 = máy quay ở phía nam nhìn bắc) */
export const stepYaw = (step: number) => (((step % 4) + 4) % 4) * (Math.PI / 2);

/** đi yaw ngắn nhất từ a tới b (để nội suy quay 270° thành −90°) */
export function yawToward(a: number, b: number, k: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, Math.max(0, k));
}

/** chiều rộng mặt đất thấy được (m) ở khoảng cách dist với FOV dọc fov (độ) và tỉ lệ khung — ước lượng cho test / HUD */
export function groundWidth(v: FarmView, aspect: number): number {
  const hf = Math.atan(Math.tan((v.fov * DEG) / 2) * aspect);
  return 2 * v.dist * Math.tan(hf);
}
