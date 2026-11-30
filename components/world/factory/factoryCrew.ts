/**
 * Art lượt 2 — "thế giới sống" bổ sung (docs/ai-reviews/factory-map/PLAN.md "Art lượt 2"): logic THUẦN (không WebGL, test được) cho
 *  • robot công nhân đi tuần giữa các máy theo Ô TRỐNG (không giẫm băng / máy), tới cạnh một máy thì dừng "sửa" vài giây rồi đi tiếp;
 *  • cờ gió + đèn hiệu trên chân cổng của bến (neo `beaconAnchor` của mẫu bến);
 *  • nhịp đèn hiệu / tia hàn (an toàn ánh sáng: biến thiên MỀM theo sin, ≤ 1 Hz đèn hiệu, ≤ 2,5 Hz tia hàn — không chớp tắt).
 * FactoryLife.tsx vẽ (mẫu `lifeWorker / lifePennant / lifeBeacon` trong factory_life.glb).
 */
import { KIND } from "@/lib/world/factory/defs";

export interface CrewEnt {
  kind: number;
  x: number;
  y: number;
  dir: number;
}
export interface CrewWorld {
  W: number;
  H: number;
  /** 1 = đất (rỗng = coi mọi ô là đất) */
  land: Uint8Array;
  grid: Map<number, CrewEnt>;
  /** độ cao ô (m) — robot không leo bậc (chênh > 0,4 m) */
  elev?: (x: number, y: number) => number;
}

/** loại robot tới "sửa" (máy có thân lớn; không băng / ống / tay gắp) */
export const REPAIR_KINDS: ReadonlySet<number> = new Set([KIND.MACHINE, KIND.SOURCE, KIND.CHEST, KIND.SPLIT, KIND.SINK, KIND.GEN, KIND.PUMP, KIND.TANK]);

export function walkable(w: CrewWorld, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= w.W || y >= w.H) return false;
  const i = y * w.W + x;
  if (w.land.length && !w.land[i]) return false;
  return !w.grid.has(i);
}

const N4 = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

/**
 * Đường đi BFS 4 hướng qua ô trống từ `a` tới `b` (cả hai phải đi được), không leo bậc; tối đa `cap` ô xét. Trả danh sách ô (gồm a và
 * b) hoặc null.
 */
export function crewPath(w: CrewWorld, a: [number, number], b: [number, number], cap = 900): [number, number][] | null {
  if (!walkable(w, a[0], a[1]) || !walkable(w, b[0], b[1])) return null;
  if (a[0] === b[0] && a[1] === b[1]) return [a];
  const prev = new Map<number, number>();
  const key = (x: number, y: number) => y * w.W + x;
  const start = key(a[0], a[1]);
  const goal = key(b[0], b[1]);
  prev.set(start, -1);
  const q: number[] = [start];
  for (let h = 0; h < q.length && prev.size < cap; h++) {
    const c = q[h];
    const cx = c % w.W;
    const cy = (c - cx) / w.W;
    const ce = w.elev?.(cx, cy) ?? 0;
    for (const [dx, dy] of N4) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!walkable(w, nx, ny)) continue;
      const k = key(nx, ny);
      if (prev.has(k)) continue;
      if (w.elev && Math.abs(w.elev(nx, ny) - ce) > 0.4) continue;
      prev.set(k, c);
      if (k === goal) {
        const out: [number, number][] = [];
        for (let p = k; p >= 0; p = prev.get(p)!) out.push([p % w.W, Math.floor(p / w.W)]);
        return out.reverse();
      }
      q.push(k);
    }
  }
  return null;
}

const SPOT_ORDER = [
  [0, 1],
  [1, 0],
  [-1, 0],
  [0, -1],
] as const;

export interface RepairSpot {
  /** ô máy */
  mx: number;
  my: number;
  /** ô đứng (trống, kề máy) */
  x: number;
  y: number;
}

/** chỗ đứng sửa máy trong hình vuông bán kính r quanh (cx, cy): mỗi máy một ô trống kề (thứ tự cố định → tất định) */
export function repairSpots(w: CrewWorld, cx: number, cy: number, r: number, max = 48): RepairSpot[] {
  const out: RepairSpot[] = [];
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(w.W - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(w.H - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1 && out.length < max; y++)
    for (let x = x0; x <= x1 && out.length < max; x++) {
      const e = w.grid.get(y * w.W + x);
      if (!e || !REPAIR_KINDS.has(e.kind)) continue;
      // ưu tiên phía Nam (+y = phía máy quay) để thấy robot đứng trước máy
      for (const [dx, dy] of SPOT_ORDER) {
        const sx = x + dx;
        const sy = y + dy;
        if (walkable(w, sx, sy)) {
          out.push({ mx: x, my: y, x: sx, y: sy });
          break;
        }
      }
    }
  return out;
}

/** một ô trống gần (cx, cy) theo vòng xoắn (ô xuất phát của robot), null nếu không có trong bán kính r */
export function freeCellNear(w: CrewWorld, cx: number, cy: number, r = 8, skip = 0): [number, number] | null {
  let n = 0;
  for (let d = 0; d <= r; d++)
    for (let y = cy - d; y <= cy + d; y++)
      for (let x = cx - d; x <= cx + d; x++) {
        if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== d) continue;
        if (walkable(w, x, y) && n++ >= skip) return [x, y];
      }
  return null;
}

/** neo đèn hiệu của bến (toạ độ three cục bộ của mẫu — khớp SINK_BEACON (0,37; 0,37; 1,26) Blender của factory-models.py) */
export const BEACON_LOCAL: readonly [number, number, number] = [0.37, 1.26, -0.37];

/** neo đèn hiệu → toạ độ ô (thế giới tương đối tâm ô) theo hướng bến: yaw = −dir·π/2 (như factoryRender.yawOf) */
export function beaconOffset(dir: number, local: readonly [number, number, number] = BEACON_LOCAL): [number, number, number] {
  const a = (-dir * Math.PI) / 2;
  const c = Math.cos(a);
  const s = Math.sin(a);
  // quay quanh Y: x' = x c + z s, z' = −x s + z c
  return [local[0] * c + local[2] * s, local[1], -local[0] * s + local[2] * c];
}

/** độ sáng đèn hiệu 0,35…1: sin mềm 0,8 Hz (lệch pha theo bến); giảm chuyển động → sáng đứng 0,8 */
export function beaconPulse(t: number, phase: number, calm: boolean): number {
  if (calm) return 0.8;
  return 0.35 + 0.65 * (0.5 + 0.5 * Math.sin((t * 0.8 + phase) * Math.PI * 2));
}

/** tia hàn khi robot "sửa": 0…1, nhấp nháy MỀM ≤ 2,5 Hz (hai sin lệch nhau, không về 0 đột ngột); giảm chuyển động → 0 */
export function weldFlicker(t: number, seed: number, calm: boolean): number {
  if (calm) return 0;
  const a = 0.5 + 0.5 * Math.sin((t * 2.3 + seed) * Math.PI * 2);
  const b = 0.5 + 0.5 * Math.sin((t * 1.1 + seed * 1.7) * Math.PI * 2);
  return Math.max(0, Math.min(1, a * 0.7 + b * 0.3));
}

/** số robot / cờ theo bậc chất lượng (thấp tự giảm) */
export function crewBudget(q: "low" | "mid" | "high" | string): { workers: number; pennants: number; wave: boolean } {
  if (q === "low") return { workers: 2, pennants: 4, wave: false };
  if (q === "high") return { workers: 6, pennants: 16, wave: true };
  return { workers: 4, pennants: 10, wave: true };
}
