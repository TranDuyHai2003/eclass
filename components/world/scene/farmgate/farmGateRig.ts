/**
 * Cổng Mây ở Quảng trường — số đo + chuyển động THUẦN (không React / three) để FarmGate.tsx dựng hình và test kiểm.
 * Toạ độ = khung cục bộ của cổng trong three (gốc = tâm chân cổng, +Z hướng về tâm Quảng trường, +Y lên).
 * Khớp scripts/hub-farm-gate.py (Blender (x, y, z) → three (x, z, −y)); tests/world/hubFarmGate.test.ts đối chiếu với node trong
 * public/world/props/hub_farm_gate.glb.
 */

export type V3 = readonly [number, number, number];

export const FARM_GATE_GLB = "props/hub_farm_gate.glb";
/** atlas vẽ tay (texture Codex nướng chung một ảnh; alpha = cắt lá tre / chùm hoa) */
export const FARM_GATE_ATLAS = "props/hub_farm_gate.webp";
export const FARM_GATE_NODES = ["hx_farm_gate", "hfm_static", "hfm_water", "hfm_cloud", "hfm_wheel", "hfm_wheel_m", "hfm_chime", "hfm_chime_m"] as const;

/** bánh xe nước: trục (tâm) + phương trục quay (đơn vị), bán kính */
export const WHEEL = { pivot: [-2.15, 1.45, -3.7] as V3, axis: [0.5, 0, -0.866025] as V3, r: 0.75 };
/** điểm treo chuông gió */
export const CHIME: V3 = [0, 2.31, 0.15];
/** tâm tán anh đào (cánh hoa bay ra từ đây) */
export const SAKURA: V3 = [3.95, 4.35, -1.95];
/** hai đèn lồng giấy */
export const LANTERNS: readonly V3[] = [
  [-2.3, 3.22, 0.92],
  [2.3, 3.22, 0.92],
];
/** đỉnh mái cổng (vòng Bánh Xe Mùa) + đỉnh núi đá phía sau — đặt nhãn / kim cương dẫn đường */
export const GATE_TOP = 5.28;
export const CRAG_TOP = 8.3;
/** ngân sách hình học của cả cụm (tam giác) */
export const TRI_BUDGET = 9000;

/** góc quay bánh xe nước (rad): chậm, đều — nước đổ lên cánh phía sau đẩy bánh quay */
export function wheelAngle(t: number): number {
  return -t * 0.85;
}

/** chuông gió lắc theo gió: biên độ tỉ lệ cơn gió (0…1,2), hai tần số lệch nhau (không lặp đều) — rad quanh X / Z */
export function chimeSwing(t: number, gust: number): { x: number; z: number } {
  const g = Math.max(0, Math.min(1.2, gust));
  const a = 0.05 + 0.11 * g;
  return { x: a * Math.sin(t * 1.9) + 0.25 * a * Math.sin(t * 5.3), z: 0.8 * a * Math.sin(t * 1.37 + 1.1) };
}

/** mây thấp: nhấp nhô + trôi rất chậm (m) */
export function cloudDrift(t: number): { x: number; y: number } {
  return { x: 0.35 * Math.sin(t * 0.07), y: 0.14 * Math.sin(t * 0.31) };
}

/** đèn lồng: sáng ngày nhẹ, đêm rõ (night 0…1) — hệ số nhân màu phát sáng */
export function lanternGlow(night: number): number {
  const n = Math.max(0, Math.min(1, night));
  return 0.75 + 1.1 * n;
}

/** số cánh hoa bay quanh tán anh đào */
export const PETALS = 28;
