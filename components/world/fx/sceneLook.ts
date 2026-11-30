/**
 * "Look" của từng map (khí quyển + chỉnh màu) cho fx/SceneAtmos — một chỗ chỉnh, WorldClient chỉ gắn hiệu ứng.
 * Hướng nắng ghi số (khớp hằng số của từng cảnh: COAST_SUN, TORUS_SUN, MOON_DIR, IMP_SUN) để không kéo cả cảnh vào bundle hậu kỳ.
 * Quảng trường (hub) dùng HubAtmos riêng; Thư khố (archive) có chuỗi hậu kỳ tả thực riêng → không có ở đây.
 *
 * Nguyên tắc (RESEARCH hub-genshin §4–5, GDC 2021 Genshin, Ghost of Tsushima):
 *  • sương theo độ cao + phối cảnh khí quyển: lớp gần đậm / tương phản, lớp xa nhạt và ngả màu trời → chiều sâu;
 *  • phía nguồn sáng: sương ấm sáng (tán xạ Mie); ngược sáng: lam khói;
 *  • tối mang sắc (lam / tím) thay vì xám bùn; sáng hơi ấm; vibrance nhẹ — không bão hoà gắt kiểu "đồ chơi nhựa".
 */
import type { Data3DTexture } from "three";
import type { SceneId } from "../store";

export type SceneLook = {
  fog?: {
    /** hướng TỚI nguồn sáng chính (sẽ chuẩn hoá) */
    sun: readonly [number, number, number];
    /** màu sương ngược sáng / phía nguồn sáng (tuyến tính trong shader, nhập hex sRGB) */
    away: string;
    sunward: string;
    sunPow?: number;
    /** sương bắt đầu từ (m) */
    start: number;
    /** mật độ ở độ cao y0 (m⁻¹) */
    density: number;
    y0: number;
    /** chiều cao suy giảm H (m): mật độ e^(−(y − y0)/H) */
    height: number;
    max?: number;
    /**
     * sân xây (Bến Bình Lưu): trong hình chữ nhật nửa cỡ [hx, hz] quanh gốc, sương bị kẹp ≤ cap → tuyến / cổng không bị màn sương làm
     * nhạt khi máy quay nhìn từ cao; ngoài sân (biển, bờ xa) vẫn dùng max (RESEARCH_RENDER_CODEX §3 khoảng cách #1, §4.4)
     */
    yard?: { hx: number; hz: number; cap: number };
  };
  grade: {
    /** nhân màu vùng tối / vùng sáng (split-tone) */
    shadow?: readonly [number, number, number];
    high?: readonly [number, number, number];
    /** cộng vào vùng rất tối (điểm đen có màu) */
    lift?: readonly [number, number, number];
    vibrance?: number;
    /** tương phản quanh xám 18% (log): 0 = giữ nguyên */
    contrast?: number;
    saturation?: number;
  };
  /** màu sương + hướng nắng theo chu kỳ ngày đêm (DAY) */
  day?: boolean;
  /**
   * LUT 3D chỉnh màu (miền log2 HDR trước tone map — factory/factoryLut.ts): có thì THAY bộ chỉnh tham số `grade` (LUT đã nướng nó
   * + chỉnh chọn dải màu). Chỉ cảnh tự dựng (nhà máy, bậc chất lượng ≥ mid) — điện thoại giữ chỉnh tham số.
   */
  lut?: Data3DTexture | null;
  /**
   * AO rẻ từ depth trong pass SceneAtmos (A1b — nhà máy bậc high): bán kính thế giới (m), cường độ (0…1), cự ly tắt dần (m).
   * Thay N8AO (quá đắt trên iGPU) — xem PLAN.md "A1b".
   */
  ao?: { radius: number; strength: number; far?: number } | null;
};

const LOOKS: Partial<Record<SceneId, SceneLook>> = {
  // Vùng Kỳ quan (voxel): trời theo giờ thật; sương thung lũng mỏng giữ chân trời địa hình xa mờ lam như Genshin
  expanse: {
    day: true,
    fog: { sun: [0, 1, 0], away: "#b8c8e6", sunward: "#ffd3a8", sunPow: 5, start: 26, density: 0.0085, y0: 6, height: 22, max: 0.8 },
    grade: { shadow: [0.93, 0.97, 1.08], high: [1.04, 1.0, 0.95], lift: [0.004, 0.006, 0.012], vibrance: 0.16, contrast: 0.06 },
  },
  // Bờ Sóng: chiều biển — hơi muối ở mặt nước, phía mặt trời vàng mơ, ngược nắng lam ngọc
  coast: {
    fog: { sun: [0.78, 0.3, -0.36], away: "#a9c9dc", sunward: "#ffd9ae", sunPow: 5, start: 22, density: 0.012, y0: -0.5, height: 7, max: 0.75 },
    grade: { shadow: [0.92, 0.98, 1.08], high: [1.045, 1.0, 0.94], lift: [0.0, 0.006, 0.012], vibrance: 0.14, contrast: 0.07 },
  },
  // Chợ Xác Suất (đêm hội): sương tím dưới chân đảo, phía trăng bạc lam; tối mang sắc chàm, đèn lồng giữ ấm
  bazaar: {
    fog: { sun: [-0.45, 0.55, -0.7], away: "#2c2152", sunward: "#6c6aa8", sunPow: 4, start: 16, density: 0.022, y0: -2, height: 5, max: 0.8 },
    grade: { shadow: [0.9, 0.92, 1.14], high: [1.06, 1.0, 0.92], lift: [0.006, 0.004, 0.018], vibrance: 0.12, contrast: 0.1 },
  },
  // Quần đảo Xuyến: bình minh hồng — sương hồng đào dưới các đảo, ngược nắng tím oải hương
  torus: {
    fog: { sun: [0.62, 0.36, 0.7], away: "#d7c3dc", sunward: "#ffd6b4", sunPow: 5, start: 20, density: 0.014, y0: -1, height: 6, max: 0.75 },
    grade: { shadow: [0.93, 0.95, 1.08], high: [1.04, 1.0, 0.95], lift: [0.006, 0.004, 0.012], vibrance: 0.12, contrast: 0.07 },
  },
  // Sảnh Bất Khả (hoạt hình): hoàng hôn vũ trụ — sương tím dưới mép sân, phía sao đôi cam hồng
  impossible: {
    fog: { sun: [0.55, 0.28, -0.8], away: "#5d4a8c", sunward: "#ffb48e", sunPow: 6, start: 28, density: 0.012, y0: -4, height: 7, max: 0.7 },
    grade: { shadow: [0.92, 0.93, 1.1], high: [1.05, 1.0, 0.94], lift: [0.006, 0.003, 0.014], vibrance: 0.1, contrast: 0.08 },
  },
  // Hư Không Nghịch Lý (hoạt hình)
  paradox: {
    fog: { sun: [0.47, 0.3, -0.83], away: "#2a1f5c", sunward: "#ffb896", sunPow: 6, start: 30, density: 0.01, y0: -6, height: 8, max: 0.7 },
    grade: { shadow: [0.92, 0.93, 1.12], high: [1.05, 1.0, 0.94], lift: [0.006, 0.003, 0.016], vibrance: 0.1, contrast: 0.08 },
  },
  // Thung lũng Hàm số (anime ban ngày): chỉ chỉnh màu + sương thung lũng mỏng
  valley: {
    fog: { sun: [12, 20, 8], away: "#c6d6ee", sunward: "#ffe2bf", sunPow: 5, start: 30, density: 0.008, y0: -2, height: 10, max: 0.7 },
    grade: { shadow: [0.93, 0.97, 1.07], high: [1.04, 1.0, 0.95], lift: [0.002, 0.005, 0.01], vibrance: 0.14, contrast: 0.06 },
  },
  // Thư viện Babel: nội thất đèn dầu — không sương thêm; tối nâu-chàm, sáng mật ong
  babel: { grade: { shadow: [0.9, 0.94, 1.08], high: [1.05, 1.0, 0.9], lift: [0.006, 0.004, 0.01], vibrance: 0.04, contrast: 0.1, saturation: 0.9 } },
  // Phòng học (thư viện hai tầng giá): không khí ấm có bụi nắng — sương mỏng làm lùi xa các giá ở cuối phòng (phối cảnh
  // khí quyển như tranh), phía cửa sổ vòm (hướng nắng, khớp SUN_DIR trong lib/world/studyRoom.ts) sáng mật ong
  study: {
    fog: { sun: [-0.32, 0.5, -0.8], away: "#6a5048", sunward: "#ffd59c", sunPow: 4, start: 5, density: 0.014, y0: 0, height: 7, max: 0.28 },
    grade: { shadow: [0.92, 0.95, 1.08], high: [1.04, 1.0, 0.93], lift: [0.005, 0.004, 0.008], vibrance: 0.08, contrast: 0.08 },
  },
  // Quần đảo Mạch Nguồn (nhà máy ven biển): mặc định Bến Bình Lưu; FactoryScene đổi theo đảo + kẹp sương trên sân xây qua ATMOS
  // (factory/factoryLook.ts ISLANDS — một nguồn màu cho đèn, trời, nước, sương)
  factory: {
    fog: { sun: [-0.62, 0.7, 0.34], away: "#c3d8de", sunward: "#ffe2bd", sunPow: 5, start: 30, density: 0.009, y0: -0.5, height: 8, max: 0.5 },
    grade: { shadow: [0.95, 0.98, 1.05], high: [1.035, 1.0, 0.955], lift: [0.002, 0.004, 0.007], vibrance: 0.1, contrast: 0.06 },
  },
  // Làng Bến Mây (F0 · Xuân): nắng trong buổi sáng, sương lam sữa ở chân đồi; FarmScene ghi đè theo mùa (+ LUT ở bậc ≥ mid) qua ATMOS
  // (lib/world/farm/farmSeasons.ts — một nguồn màu cho đèn, trời, nước, sương)
  farm: {
    fog: { sun: [-0.42, 0.78, 0.46], away: "#bcd8ee", sunward: "#ffe6c6", sunPow: 5, start: 30, density: 0.0095, y0: -0.5, height: 9, max: 0.55 },
    grade: { shadow: [0.93, 0.96, 1.08], high: [1.04, 1.0, 0.955], lift: [0.004, 0.005, 0.012], vibrance: 0.14, contrast: 0.06 },
  },
  // Hầm Bổ đề
  vault: { grade: { shadow: [0.92, 0.95, 1.1], high: [1.05, 1.0, 0.93], lift: [0.004, 0.004, 0.012], vibrance: 0.1, contrast: 0.08 } },
};

/**
 * Ghi đè look lúc chạy (không render lại WorldClient): cảnh đặt `look` rồi tăng `rev`; SceneAtmos đọc mỗi khung. Bỏ ghi đè = null.
 * Dùng cho look đổi theo trạng thái trong cảnh (vd. đảo của màn nhà máy, cỡ sân xây).
 */
export const ATMOS: { look: SceneLook | null; rev: number } = { look: null, rev: 0 };
export function setAtmosOverride(look: SceneLook | null) {
  ATMOS.look = look;
  ATMOS.rev++;
}

/**
 * Look cho cảnh (null = không gắn hiệu ứng). real: phong cách siêu thực ở Bất Khả / Hư Không — đã có HeightFog + AgX + chỉnh màu riêng
 * → chỉ thêm tách tông nhẹ, không sương.
 */
export function sceneLook(scene: SceneId, real: boolean): SceneLook | null {
  if (scene === "hub" || scene === "archive" || scene === "siren") return null;
  const l = LOOKS[scene];
  if (!l) return null;
  if (real) return REAL_LOOK;
  return l;
}
const REAL_LOOK: SceneLook = { grade: { shadow: [0.95, 0.96, 1.06], high: [1.03, 1.0, 0.96], vibrance: 0.06 } };
