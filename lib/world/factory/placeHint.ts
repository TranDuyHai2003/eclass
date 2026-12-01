/**
 * Gợi ý CHỖ ĐẶT cho HUD (chỉ để hiện — luật đặt vẫn do lõi `sim.ts` quyết, file này không đổi luật).
 *
 * Sà lan (bộ luật 4): lõi cho đặt sà lan trên mọi ô NƯỚC TRỐNG; sà lan chỉ đi được sang ô luồng / bến / đèn kề cạnh (rs4.laneStep).
 * Chơi thử mù 1/12 (F8): người chơi chạm lên chính ô luồng → "Ô đã có công trình", không biết phải đặt ở đâu. Khi cầm công cụ sà lan,
 * HUD tô sáng các ô nước trống có ít nhất một ô luồng / bến / đèn kề cạnh (4 hướng) = chỗ đặt mà sà lan chạy được ngay.
 */
import { KIND } from "./defs";

/** loại công trình mà sà lan đi vào được từ ô kề (không tính sà lan khác) */
const BARGE_NEXT: readonly number[] = [KIND.LANE, KIND.DOCK, KIND.SIGNAL];

/**
 * Ô (chỉ số y·W + x) nên đặt sà lan: ô nước, trống, có ô luồng / bến / đèn kề cạnh. `kindAt(c)` = loại công trình ở ô c, −1 = trống.
 * Thứ tự: theo chỉ số ô (tất định).
 */
export function bargeSpots(W: number, H: number, water: (c: number) => boolean, kindAt: (c: number) => number): number[] {
  const out: number[] = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = y * W + x;
      if (!water(c) || kindAt(c) >= 0) continue;
      const nb = [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, y > 0 ? c - W : -1, y < H - 1 ? c + W : -1];
      if (nb.some((n) => n >= 0 && BARGE_NEXT.includes(kindAt(n)))) out.push(c);
    }
  return out;
}
