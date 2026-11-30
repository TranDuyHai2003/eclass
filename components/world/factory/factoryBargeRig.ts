/**
 * B4 · đường thuỷ — số học THUẦN cho cảnh sà lan (FactoryWater.tsx): đọc khung `barges` của Worker (lib/world/factory/rs4.ts
 * rs4Frame), nội suy vị trí theo tick, hướng mũi, nhấp nhô, màu đèn trạng thái (≤ 1 Hz), chỗ xếp kiện, trục luồng của đèn / phao.
 * Không three / React → test được (tests/world/factoryBarge.test.ts).
 */
import { BARGE_STEP } from "@/lib/world/factory/defs";
import { BARGE_FRAME, BST } from "@/lib/world/factory/rs4";

/** mặt biển của cảnh (FactoryScene.Ocean y = −0,32) — sà lan / phao / luồng nổi trên mặt này */
export const SEA_Y = -0.32;

export interface BargeView {
  id: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** tick bắt đầu đi ô kế (−1 = đứng) */
  t0: number;
  n: number;
  st: number;
  phase: number;
  wait: number;
}
export interface WaterFrame {
  barges: BargeView[];
  stuck: boolean;
  /** id ô đèn → đỏ (khối sau đèn đang bận) */
  red: Map<number, number>;
}

/** giải mã khung `barges` (null / rỗng → không có sà lan) */
export function readWater(fr: Float32Array | null | undefined): WaterFrame {
  const out: WaterFrame = { barges: [], stuck: false, red: new Map() };
  if (!fr || fr.length < 2) return out;
  const n = fr[0] | 0;
  out.stuck = fr[1] > 0;
  let k = 2;
  for (let i = 0; i < n && k + BARGE_FRAME <= fr.length; i++, k += BARGE_FRAME)
    out.barges.push({ id: fr[k], x0: fr[k + 1], y0: fr[k + 2], x1: fr[k + 3], y1: fr[k + 4], t0: fr[k + 5], n: fr[k + 6], st: fr[k + 7], phase: fr[k + 8], wait: fr[k + 9] });
  for (; k + 1 < fr.length; k += 2) out.red.set(fr[k], fr[k + 1]);
  return out;
}

/** vị trí lưới (tâm ô, số thực) của sà lan ở tick (có phần lẻ) `tick` — đi đều BARGE_STEP tick / ô, êm đầu / cuối nhẹ */
export function bargeAt(b: BargeView, tick: number): { gx: number; gy: number; u: number } {
  if (b.t0 < 0) return { gx: b.x0, gy: b.y0, u: 0 };
  const u = Math.max(0, Math.min(1, (tick - b.t0) / BARGE_STEP));
  return { gx: b.x0 + (b.x1 - b.x0) * u, gy: b.y0 + (b.y1 - b.y0) * u, u };
}

/** góc quay quanh trục đứng (three rotation.y) để mũi +X của mẫu nhìn theo bước (dx, dy) của lưới; đứng yên → null (giữ hướng cũ) */
export function headingOf(dx: number, dy: number): number | null {
  if (!dx && !dy) return null;
  // lưới y = trục z của thế giới; three: rotation.y = θ quay +X về (cos θ, 0, −sin θ)
  return Math.atan2(-dy, dx) || 0;
}

/** góc tiến dần về đích theo đường ngắn nhất trên vòng tròn (tốc độ k / s) */
export function turnToward(cur: number, want: number, dt: number, k = 6): number {
  let d = want - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const step = Math.min(1, dt * k);
  return cur + d * step;
}

/** nhấp nhô: lệch đứng (ô), lắc ngang / chúi (rad) — biên nhỏ, pha theo id; giảm chuyển động → đứng yên */
export function bob(t: number, id: number, calm: boolean, moving = false): { dy: number; roll: number; pitch: number } {
  if (calm) return { dy: 0, roll: 0, pitch: 0 };
  const p = id * 1.731;
  const a = moving ? 1.25 : 1;
  return { dy: 0.022 * a * Math.sin(t * 1.9 + p), roll: 0.035 * a * Math.sin(t * 1.3 + p * 0.7), pitch: 0.02 * a * Math.sin(t * 1.7 + p * 1.3) };
}

/** màu đèn trạng thái sà lan (RGB tuyến tính, có thể > 1 cho bloom): đi = ngọc, đậu bến = vàng, chờ đèn / kẹt = đỏ nhịp 1 Hz */
export function bargeLamp(st: number, t: number, calm: boolean, stuck: boolean): [number, number, number] {
  if (stuck || st === BST.BLOCKED || st === BST.SIGNAL) {
    const k = calm ? 1 : 0.65 + 0.35 * Math.sin(t * Math.PI * 2 * 1.0);
    return [3.2 * k, 0.45 * k, 0.32 * k];
  }
  if (st === BST.DOCK) return [2.6, 1.7, 0.35];
  if (st === BST.MOVE) return [0.55, 2.6, 1.9];
  return [0.35, 0.45, 0.55];
}

/** chỗ xếp n kiện (≤ 12) trên khoang: (x, z) cục bộ của mẫu, 3 hàng × 4 cột từ mũi về đuôi (khớp ghi chú waterBarge) */
export function crateSlots(n: number): [number, number][] {
  const xs = [0.32, 0.18, 0.04, -0.1];
  const zs = [0, -0.13, 0.13];
  const out: [number, number][] = [];
  for (let i = 0; i < Math.min(12, Math.max(0, n)); i++) out.push([xs[i % 4], zs[Math.floor(i / 4)]]);
  return out;
}

/** trục của ô luồng theo ô kề: 0 = Đông–Tây, 1 = Bắc–Nam (ưu tiên trục có nhiều ô luồng kề hơn; hoà → Đông–Tây) */
export function laneAxis(has: (dx: number, dy: number) => boolean): 0 | 1 {
  const ew = (has(1, 0) ? 1 : 0) + (has(-1, 0) ? 1 : 0);
  const ns = (has(0, 1) ? 1 : 0) + (has(0, -1) ? 1 : 0);
  return ns > ew ? 1 : 0;
}

/** góc quay (three rotation.y) của đèn tín hiệu hướng `dir`: mặt đèn (+X của mẫu, lampA) nhìn về phía sà lan TỚI (ngược dir) */
export function signalYaw(dir: number): number {
  return -(((dir + 2) & 3) * Math.PI) / 2;
}

/** phao viền luồng: ô luồng (x, y) đặt phao ở mép hướng d khi ô kề hướng d không phải luồng, thưa một ô một (chẵn lẻ) */
export function buoyEdges(x: number, y: number, isLane: (x: number, y: number) => boolean): number[] {
  const out: number[] = [];
  const DX = [1, 0, -1, 0];
  const DY = [0, 1, 0, -1];
  for (let d = 0; d < 4; d++) {
    if (isLane(x + DX[d], y + DY[d])) continue;
    // mép dọc trục Đông–Tây (d = 1 / 3) thưa theo x, mép dọc Bắc–Nam (d = 0 / 2) thưa theo y
    if ((d & 1 ? x : y) % 2 !== 0) continue;
    out.push(d);
  }
  return out;
}
