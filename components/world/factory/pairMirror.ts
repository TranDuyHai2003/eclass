/**
 * Bộ chuyển "gương lưới → mô phỏng tối giản" cho `checkPair` (lib/world/factory/crossing.ts) — chạy trên luồng chính cho bóng ma hầm /
 * cầu: đất, cao độ, cờ địa hình từ bố cục; ô chiếm từ gương; dải ngầm / mặt cầu suy từ các cặp đang có. Thuần (test được không cần
 * trình duyệt) — factoryState.pairAdapter gọi với gương lưới đang sống.
 */
import { DX, DY, KIND, isPairKind } from "@/lib/world/factory/defs";
import type { FactorySim } from "@/lib/world/factory/sim";

export interface PairMirrorEnt {
  id: number;
  kind: number;
  x: number;
  y: number;
  dir: number;
  p0: number;
  p2?: number;
}

export function pairMirror(o: {
  W: number;
  H: number;
  land: Uint8Array;
  height?: Uint8Array;
  tflags?: Uint8Array;
  grid: Iterable<[number, PairMirrorEnt]>;
}): FactorySim {
  const { W, H } = o;
  const N = W * H;
  const cell = new Int32Array(N).fill(-1);
  const under = new Uint8Array(N);
  const deck = new Int8Array(N).fill(-1);
  const height = o.height ?? new Uint8Array(N);
  for (const [c, e] of o.grid) {
    cell[c] = Math.max(0, e.id);
    if (isPairKind(e.kind) && e.p0 === 0) {
      const len = e.p2 ?? 2;
      const ex = e.x + DX[e.dir] * len;
      const ey = e.y + DY[e.dir] * len;
      const dk = Math.max(height[c], height[ey * W + ex] ?? 0);
      for (let j = 1; j < len; j++) {
        const m = (e.y + DY[e.dir] * j) * W + e.x + DX[e.dir] * j;
        if (e.kind === KIND.TUNNEL) under[m] |= e.dir & 1 ? 2 : 1;
        else deck[m] = dk;
      }
    }
  }
  return {
    ruleset: 2,
    W,
    H,
    N,
    land: o.land,
    height,
    tflags: o.tflags ?? new Uint8Array(N),
    cell,
    under,
    deck,
    idx: (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x),
    // lưới đặc: chỉ số mảng = ô logic. `checkPair` đọc mảng qua `sim.at(c)` từ khi lõi có lưới theo trang (015c46e) — thiếu hàm này thì
    // chạm miệng hầm / cầu làm sập cả thế giới (chơi thử mù đợt 3, màn 8: "Thế giới vừa bị gián đoạn")
    pg: null,
    at: (c: number) => c,
    ensureAround: () => {},
  } as unknown as FactorySim;
}
