/**
 * Cổng Nhà máy ở Quảng trường (lượt 2) — số đo + chuyển động THUẦN (không React / three) để FactoryDoor.tsx dựng hình và test
 * kiểm. Toạ độ = khung cục bộ của cổng trong three (gốc = tâm chân cổng, +Z hướng về tâm Quảng trường, +Y lên).
 * Số đo khớp scripts/hub-factory-gate.py (Blender (x, y, z) → three (x, z, −y)); tests/world/hubFactoryGate.test.ts đối chiếu
 * với các node pivot trong public/world/props/hub_factory_gate.glb.
 */

export type V3 = readonly [number, number, number];

/** Mô-đun răng chung + số răng: bánh A (lớn, mang tay quay) ăn khớp với B (trên) và C (dưới) */
export const GEAR = { module: 0.13, zA: 20, zB: 10, zC: 8 } as const;
/** Tâm bánh (mặt đứng, x / y three) — trục quay = trục Z cục bộ */
export const PIVOT: Record<
  "gearA" | "gearB" | "gearC" | "slide" | "rod" | "fan" | "beacon" | "shutter" | "radar" | "rfan" | "slew" | "iram" | "iarm" | "icrane",
  V3
> = {
  gearA: [2.6, 6.75, 0.52],
  gearB: [1.5667, 8.4037, 0.49],
  gearC: [1.0912, 5.7323, 0.49],
  slide: [2.6, 4.6128, 0.74],
  rod: [2.6, 4.6128, 0.92],
  fan: [-2.62, 3.05, 0.44],
  beacon: [-2.75, 8.71, -0.3],
  shutter: [0, 0, 0.03],
  radar: [2.4, 7.9, -6.6],
  rfan: [-1.9, 6.86, -5.6],
  slew: [4.7, 13.65, -4.2],
  iram: [0, 2.35, -3.4],
  iarm: [1.25, 0.3, -4.95],
  icrane: [0, 4.6, -4.8],
};
/** xe con: vị trí nghỉ so với mâm quay cẩu (dọc cần +X) */
export const TROLLEY_REST: V3 = [4.2, 0.35, 0];
/** tay quay – con trượt: bán kính chốt trên bánh A (góc 0 = +X), dài thanh truyền, trục trượt đứng x = SLIDE_X */
export const CRANK = { r: 0.85, rod: 2.3, slideX: 2.6 } as const;
/** ô cửa (cửa cuốn kéo lên OPEN_LIFT khi mở hết) */
export const DOOR = { w: 3.6, h: 3.95, lift: 3.9, maskZ: -0.08 } as const;
/** cao nhất của khối cổng (đỉnh bánh B) và đỉnh ống khói / đèn cẩu — để đặt nhãn, kim cương dẫn đường */
export const GATE_TOP = 9.3;
export const STACK_TOP: V3 = [-4.45, 18.3, -4.2];
/** cầu băng tải trên cao: kiện chạy dọc X ở cao beltY */
export const BRIDGE = { x0: -3.5, x1: 3.625, z: -4.2, beltY: 9.87 } as const;
/** băng trong xưởng: chạy dọc −Z (sâu vào trong), máy dập ở z = −PRESS_DEPTH */
export const LINE = { x: 0, beltY: 0.74, z0: -0.4, pitch: 1.0, count: 7, exitZ: -6.9, pressZ: -3.4 } as const;
export const BAKE_GAIN = 2;

/** khoảng cách đổi LOD (máy quay ↔ tâm cổng), có trễ để không nhấp nháy ở ranh giới */
export const LOD_FAR = 42;
export const LOD_NEAR = 38;
/** cửa cuốn bắt đầu mở khi người chơi trong OPEN_START m, mở hết ở OPEN_FULL m */
export const OPEN_START = 30;
export const OPEN_FULL = 17;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** độ mở mong muốn của cửa cuốn theo khoảng cách người chơi → điểm bấm F */
export function doorTarget(dist: number): number {
  return smooth(OPEN_START, OPEN_FULL, dist);
}

/** tiến cửa về đích với tốc độ giới hạn (m mở / giây quy ra tỉ lệ) — cửa cuốn thật chạy ~0,6 m/s */
export function doorStep(open: number, target: number, dt: number, reduced: boolean): number {
  if (reduced) return target;
  const v = 0.16 * dt; // ≈ 0,62 m/s trên hành trình 3,9 m
  return open + Math.max(-v, Math.min(v, target - open));
}

/** góc quay ba bánh răng (rad, quanh +Z three) khi bánh A quay `a`: ăn khớp ngoài → ngược chiều, tỉ số = số răng */
export function gearAngles(a: number): { a: number; b: number; c: number } {
  return { a, b: (-a * GEAR.zA) / GEAR.zB, c: (-a * GEAR.zA) / GEAR.zC };
}

/**
 * Cơ cấu tay quay – con trượt: chốt ở tâm A + r·(cos a, sin a); con trượt chạy dọc đường thẳng đứng x = slideX phía dưới.
 * Trả về độ dời con trượt so với tư thế nghỉ (a = 0) và góc thanh truyền (quanh +Z, thanh dựng dọc +Y ở góc 0 rad).
 */
export function crank(a: number): { pin: [number, number]; slideY: number; slideDy: number; rodAngle: number } {
  const [cx, cy] = PIVOT.gearA;
  const pin: [number, number] = [cx + CRANK.r * Math.cos(a), cy + CRANK.r * Math.sin(a)];
  const dx = pin[0] - CRANK.slideX;
  const slideY = pin[1] - Math.sqrt(CRANK.rod * CRANK.rod - dx * dx);
  return { pin, slideY, slideDy: slideY - PIVOT.slide[1], rodAngle: Math.atan2(-dx, pin[1] - slideY) };
}

/** máy dập + băng bước (indexing): mỗi chu kỳ T băng tiến đúng một bước rồi đứng cho búa dập kiện nằm dưới khuôn */
export const PRESS_T = 3.2;
const MOVE_T = 2.0;
export function lineCycle(t: number): { advance: number; ram: number; arm: number } {
  const k = Math.floor(t / PRESS_T);
  const u = t - k * PRESS_T;
  const m = clamp01(u / MOVE_T);
  const ease = m * m * (3 - 2 * m);
  // búa: xuống nhanh, giữ, lên chậm trong pha đứng
  const p = clamp01((u - MOVE_T) / (PRESS_T - MOVE_T));
  const ram = p < 0.3 ? smooth(0, 0.3, p) : p < 0.5 ? 1 : 1 - smooth(0.5, 1, p);
  // tay gắp: quay qua lại nửa vòng mỗi chu kỳ (lệch pha với búa)
  const arm = Math.PI * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / PRESS_T));
  return { advance: k + ease, ram, arm };
}

/** vị trí kiện i trên băng trong xưởng (z cục bộ) + tỉ lệ hiện (mọc ra ở đầu băng, chìm vào ánh sáng cửa cuối) */
export function lineCrate(i: number, advance: number): { z: number; s: number } {
  const n = LINE.count;
  const s = (((advance + i) % n) + n) % n; // 0 … n
  const z = LINE.z0 - s * LINE.pitch;
  const grow = clamp01(s / 0.35);
  const fade = clamp01((z - LINE.exitZ) / 0.35);
  return { z, s: Math.min(grow, fade) };
}

/** kiện trên cầu băng tải trên cao: chạy liên tục dọc +X */
export function bridgeCrate(i: number, t: number, n: number): { x: number; s: number } {
  const L = BRIDGE.x1 - BRIDGE.x0;
  const u = (((t * 0.55) / L + i / n) % 1 + 1) % 1;
  const x = BRIDGE.x0 + u * L;
  return { x, s: Math.min(clamp01(u / 0.05), clamp01((1 - u) / 0.05)) };
}

/** cẩu tháp: góc quay cần (0 = dọc +X, dương = quay ra phía sau, không bao giờ quét qua sân) + độ dời xe con dọc cần */
export function craneMotion(t: number): { slew: number; trolley: number } {
  const slew = 0.55 - 0.55 * Math.cos((2 * Math.PI * t) / 46);
  const tr = Math.sin((2 * Math.PI * t) / 19);
  return { slew, trolley: 1.4 * tr + 0.4 };
}

/** đèn báo hàng không (ống khói, đỉnh cẩu): chớp 0,3 s mỗi 1,5 s (≤ 1 lần / giây — an toàn cho người nhạy sáng) */
export const BLINK_PERIOD = 1.5;
export function blinkOn(t: number): boolean {
  return t % BLINK_PERIOD < 0.3;
}
