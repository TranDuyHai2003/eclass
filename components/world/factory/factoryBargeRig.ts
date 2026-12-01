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

// ───────────── bốc / dỡ thấy được (lượt 5: "bến có nhịp") ─────────────

/** trạng thái sà lan ở khung trước (để so) */
export interface BargePrev {
  n: number;
  st: number;
}
/** sự kiện cảnh từ hai khung liên tiếp: kiện bay lên / xuống sà lan, sà lan rời bến có hàng ("+N"), sà lan cập bến (vòng nước) */
export interface BargeEvents {
  /** dir +1 = bốc (bờ → khoang), −1 = dỡ (khoang → bờ); `from` = số kiện trên khoang TRƯỚC lần đổi (chọn chỗ xếp) */
  flights: { id: number; dir: 1 | -1; count: number; from: number }[];
  departs: { id: number; n: number }[];
  docks: number[];
}

/**
 * So khung trước / sau của từng sà lan. Số kiện tăng / giảm khi đang ĐẬU = bốc / dỡ (khung thưa hoặc tua nhanh có thể nhảy nhiều kiện
 * một lần → `count` > 1, cảnh rải các kiện bay lệch nhịp). Sà lan mới xuất hiện (chưa có khung trước) không sinh sự kiện.
 * Rời bến = đang đậu → không đậu mà khoang còn hàng (đi từ bến bốc); cập bến = không đậu → đậu.
 */
export function bargeEvents(prev: ReadonlyMap<number, BargePrev>, cur: readonly BargeView[]): BargeEvents {
  const out: BargeEvents = { flights: [], departs: [], docks: [] };
  for (const b of cur) {
    const p = prev.get(b.id);
    if (!p) continue;
    const dn = b.n - p.n;
    if (dn !== 0 && (b.st === BST.DOCK || p.st === BST.DOCK)) out.flights.push({ id: b.id, dir: dn > 0 ? 1 : -1, count: Math.abs(dn), from: p.n });
    if (p.st === BST.DOCK && b.st !== BST.DOCK && b.n > 0) out.departs.push({ id: b.id, n: b.n });
    if (p.st !== BST.DOCK && b.st === BST.DOCK) out.docks.push(b.id);
  }
  return out;
}

/** thời gian một kiện bay giữa bờ và khoang (s) — ngắn hơn nhịp bốc 1 kiện / 5 tick (0,25 s) để không dồn đống */
export const CRATE_FLIGHT = 0.22;

/**
 * Vị trí + cỡ của kiện đang bay ở tiến độ u ∈ [0, 1] trên cung parabol từ `a` tới `b` (đỉnh cao hơn điểm cao hơn `h`), xoay nhẹ;
 * chạm đích thì nén dẹt rồi bật lại (u > 0,82). Trả null khi ngoài [0, 1].
 */
export function crateArc(u: number, a: [number, number, number], b: [number, number, number], h = 0.42): { p: [number, number, number]; sx: number; sy: number; spin: number } | null {
  if (!(u >= 0 && u <= 1)) return null;
  const top = Math.max(a[1], b[1]) + h;
  // parabol qua a (u = 0), đỉnh, b (u = 1): y = (1−u)²·a + 2u(1−u)·c + u²·b với c chọn để cực đại ≈ top
  const c = 2 * top - (a[1] + b[1]) / 2;
  const y = (1 - u) * (1 - u) * a[1] + 2 * u * (1 - u) * c + u * u * b[1];
  const p: [number, number, number] = [a[0] + (b[0] - a[0]) * u, y, a[2] + (b[2] - a[2]) * u];
  const land = u > 0.82 ? Math.sin(((u - 0.82) / 0.18) * Math.PI) : 0;
  return { p, sx: 1 + 0.22 * land, sy: 1 - 0.3 * land, spin: (1 - u) * 1.2 };
}

// ───────────── bến cập mạn (lượt 5) ─────────────

/** tâm khoang nước của bến (ô, theo trục +X của mẫu bến = phía bờ): cầu tàu x ∈ [0,2; 0,47], khoang [−0,47; 0,2] */
export const BERTH_X = -0.13;
/** góc quay (three rotation.y) của mẫu bến hướng `dir` — như FactoryWater (−dir · π/2) */
export const dockYaw = (dir: number) => (-dir * Math.PI) / 2;

/**
 * Hướng mũi sà lan khi đậu bến hướng `dir` (−1 = không đậu → null): NGANG cầu tàu, chọn trong hai hướng vuông góc cái gần mũi hiện tại
 * nhất (không quay đầu 180°).
 */
export function berthYaw(dir: number, cur: number): number | null {
  if (dir < 0) return null;
  const a = dockYaw(dir) + Math.PI / 2;
  const b = dockYaw(dir) - Math.PI / 2;
  const d = (x: number) => Math.abs(Math.atan2(Math.sin(x - cur), Math.cos(x - cur)));
  return d(a) <= d(b) ? a : b;
}

/** độ dời (thế giới x, z) tới tâm khoang nước của bến hướng `dir`, nhân độ cập `k` ∈ [0, 1] (dir < 0 → 0) */
export function berthOffset(dir: number, k: number): [number, number] {
  if (dir < 0 || k <= 0) return [0, 0];
  const t = dockYaw(dir);
  // three: rotation.y = θ đưa +X cục bộ về (cos θ, 0, −sin θ)
  return [BERTH_X * Math.cos(t) * k, -BERTH_X * Math.sin(t) * k];
}

// ───────────── chơi thử mù đợt 3 (F18 · F19) ─────────────

/**
 * F18 — mũi tên trên luồng một chiều: chữ ">" dày, ĐỈNH ở PHÍA TRƯỚC theo chiều chảy (+u của mặt luồng = hướng `dir`), một mũi mỗi ô.
 * Trước: đỉnh chữ V nằm phía SAU (u − 0,5 − v·0,9) → luồng chạy đông hiện "‹ ‹ ‹", người chơi đọc ngược. Hằng số dùng chung cho
 * shader (FactoryWater.laneMaterial) và bản JS dưới đây (test).
 */
export const CHEV = { apex: 0.66, slope: 1.15, width: 0.22, half: 0.3 } as const;
/** độ phủ mũi tên tại (u ∈ [0, 1) dọc ô theo chiều chảy, v = |y − 0,5|) — 1 = trong nét (không làm mềm mép) */
export function laneChevron(u: number, v: number): number {
  if (v > CHEV.half) return 0;
  const d = u - CHEV.apex + v * CHEV.slope;
  return d <= 0 && d >= -CHEV.width ? 1 : 0;
}

/** F19 — sà lan đứng yên (không có đường) bao lâu mới gắn nhãn / vòng vàng trong cảnh (giây) */
export const IDLE_HOLD = 1.5;
export interface BargeTrouble {
  id: number;
  x: number;
  y: number;
  /** "jam" = trong vòng chờ (kẹt), "route" = đứng yên vì không có đường tới bến đúng vai */
  kind: "jam" | "route";
  phase: number;
}
/**
 * Sà lan có vấn đề để chỉ ra TRONG CẢNH (vòng + nhãn): kẹt khi lõi báo vòng chờ; "không có đường" khi đứng ở trạng thái IDLE (lõi: không
 * tìm được bến đúng vai trên mạng luồng) liên tục ≥ IDLE_HOLD giây. `idle` giữ mốc bắt đầu đứng yên theo id (cập nhật tại chỗ).
 */
export function bargeTroubles(w: WaterFrame, idle: Map<number, number>, now: number): BargeTrouble[] {
  const out: BargeTrouble[] = [];
  const seen = new Set<number>();
  for (const b of w.barges) {
    seen.add(b.id);
    const still = b.t0 < 0 && b.st === BST.IDLE;
    if (!still) idle.delete(b.id);
    else if (!idle.has(b.id)) idle.set(b.id, now);
    const jam = w.stuck && b.wait > 0 && (b.st === BST.BLOCKED || b.st === BST.SIGNAL);
    const t = idle.get(b.id);
    if (jam || (t !== undefined && now - t >= IDLE_HOLD)) out.push({ id: b.id, x: b.x0, y: b.y0, kind: jam ? "jam" : "route", phase: b.phase });
  }
  for (const k of [...idle.keys()]) if (!seen.has(k)) idle.delete(k);
  return out;
}
