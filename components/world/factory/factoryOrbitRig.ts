/**
 * B5 · Trạm Kinh Tuyến — số học THUẦN cho cảnh cửa phóng (FactoryOrbit.tsx): đọc khung `launch` của Worker (lib/world/factory/rs5.ts
 * rs5Frame), cung bay của khoang theo tick, độ sáng vòng cuộn theo độ đầy phễu, chớp khi phóng / đỏ khi hoãn, vùng bão. Không three /
 * React → test được bằng node.
 */
import { FLIGHT_FRAME, LAUNCH_FRAME, MISS } from "@/lib/world/factory/rs5";

export interface LauncherView {
  id: number;
  x: number;
  y: number;
  /** ô bệ đón đang ngắm (−1 = chưa ngắm) */
  tx: number;
  ty: number;
  hop: number;
  cap: number;
  /** tick tới cửa sổ kế */
  next: number;
  /** tick phóng / bỏ lỡ gần nhất (−1 = chưa), lý do bỏ lỡ (MISS) */
  fired: number;
  missed: number;
  why: number;
}
export interface FlightView {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t0: number;
  land: number;
  n: number;
}
export interface OrbitFrame {
  launchers: LauncherView[];
  flights: FlightView[];
  storms: { x0: number; y0: number; x1: number; y1: number }[];
}

/** giải mã khung `launch` (null / rỗng → không có gì) */
export function readOrbit(fr: Float32Array | undefined | null): OrbitFrame {
  const out: OrbitFrame = { launchers: [], flights: [], storms: [] };
  if (!fr || fr.length < 3) return out;
  let k = 3;
  for (let i = 0; i < fr[0]; i++, k += LAUNCH_FRAME)
    out.launchers.push({ id: fr[k], x: fr[k + 1], y: fr[k + 2], tx: fr[k + 3], ty: fr[k + 4], hop: fr[k + 5], cap: fr[k + 6], next: fr[k + 7], fired: fr[k + 8], missed: fr[k + 9], why: fr[k + 10] });
  for (let i = 0; i < fr[1]; i++, k += FLIGHT_FRAME) out.flights.push({ x0: fr[k], y0: fr[k + 1], x1: fr[k + 2], y1: fr[k + 3], t0: fr[k + 4], land: fr[k + 5], n: fr[k + 6] });
  for (let i = 0; i < fr[2]; i++, k += 4) out.storms.push({ x0: fr[k], y0: fr[k + 1], x1: fr[k + 2], y1: fr[k + 3] });
  return out;
}

/**
 * vị trí khoang (toạ độ lưới liên tục, tâm ô) + độ cao trên mặt đất + góc chúc theo cung parabol: đỉnh cao 0,9 + 0,12 × quãng (ô);
 * u ∈ [0, 1] theo (tick − t0) / (đáp − t0). Giảm chuyển động: vẫn bay (thông tin trò chơi), chỉ bỏ lắc.
 */
export function capsuleAt(f: FlightView, tick: number): { gx: number; gy: number; h: number; pitch: number; u: number } {
  const span = Math.max(1, f.land - f.t0);
  const u = Math.max(0, Math.min(1, (tick - f.t0) / span));
  const dist = Math.hypot(f.x1 - f.x0, f.y1 - f.y0);
  const top = 0.9 + 0.12 * dist;
  const h = 0.35 + 4 * top * u * (1 - u);
  // dh/ds (s = quãng ngang) → góc chúc
  const slope = dist > 0 ? (4 * top * (1 - 2 * u)) / dist : 0;
  return { gx: f.x0 + (f.x1 - f.x0) * u, gy: f.y0 + (f.y1 - f.y0) * u, h, pitch: Math.atan(slope), u };
}

/** cửa sổ phóng: chu kỳ (tick) theo cỡ; độ "nạp" vòng cuộn 0..1 = phễu / sức chứa (chưa ngắm bệ đón → 0) */
export function coilCharge(l: LauncherView): number {
  if (l.tx < 0 || l.cap <= 0) return 0;
  return Math.max(0, Math.min(1, l.hop / l.cap));
}

/**
 * màu HDR của vòng cuộn: ngọc tối → ngọc sáng theo độ nạp; ≤ 0,45 s sau khi phóng = chớp trắng ngọc (một lần, không nháy); bỏ lỡ do bão
 * / tranh sàn trong một chu kỳ gần nhất = cam đỏ đứng (không nhấp nháy — an toàn ánh sáng); chưa ngắm = xám
 */
export function coilColor(l: LauncherView, tick: number, period: number): [number, number, number] {
  if (l.tx < 0) return [0.25, 0.27, 0.3];
  const since = l.fired >= 0 ? tick - l.fired : Infinity;
  if (since >= 0 && since < 9) {
    const k = 1 - since / 9;
    return [0.6 + 2.4 * k, 1.6 + 1.6 * k, 1.7 + 1.5 * k];
  }
  const held = l.missed >= 0 && tick - l.missed < period && (l.why === MISS.STORM || l.why === MISS.COLLIDE);
  if (held) return [2.2, 0.55, 0.25];
  const c = coilCharge(l);
  return [0.12 + 0.3 * c, 0.45 + 1.4 * c, 0.5 + 1.5 * c];
}

/** hướng quay quanh trục đứng (three rotation.y) để +X của mẫu nhìn theo dir của lưới (0 Đông, 1 Nam, 2 Tây, 3 Bắc) */
export const yawOfDir = (dir: number) => -dir * (Math.PI / 2) || 0;

/** chớp sét trong vùng bão: mỗi vùng tối đa ~1,5 lần / s (≤ 3 / s theo chuẩn an toàn), lệch pha theo chỉ số; giảm chuyển động → 0 */
export function stormFlash(t: number, i: number, calm: boolean): number {
  if (calm) return 0;
  const p = (t * 1.5 + i * 0.37) % 1;
  return p < 0.08 ? 1 - p / 0.08 : 0;
}
