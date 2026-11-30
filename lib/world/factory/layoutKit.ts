/**
 * Bộ dựng bố cục bằng lệnh công khai (lời giải tham chiếu của màn 4–12, bàn thử, test). Thuần dữ liệu — không chạm mô phỏng.
 * Mọi hàm trả `Command[]` y như lệnh người chơi gửi lên (place / pair), nên lời giải tham chiếu đi qua đúng cửa kiểm tra của lõi.
 */
import { INS, KIND, type Dir } from "./defs";
import type { Command } from "./sim";

/** một ô băng */
export const belt = (x: number, y: number, dir: Dir, p0 = 0): Command => ({ k: "place", x, y, kind: KIND.BELT, dir, p0 });

/** chuỗi ô → băng, mỗi ô hướng về ô kế; ô cuối theo `lastDir` (hoặc theo bước cuối) */
export function cellsToBelts(cells: [number, number][], lastDir?: Dir): Command[] {
  const o: Command[] = [];
  for (let i = 0; i < cells.length; i++) {
    const [x, y] = cells[i];
    const n = cells[i + 1];
    let d: Dir;
    if (n) d = (n[0] > x ? 0 : n[1] > y ? 1 : n[0] < x ? 2 : 3) as Dir;
    else if (lastDir !== undefined) d = lastDir;
    else {
      const p = cells[i - 1];
      d = (x > p[0] ? 0 : y > p[1] ? 1 : x < p[0] ? 2 : 3) as Dir;
    }
    o.push(belt(x, y, d));
  }
  return o;
}

/** đường băng qua các điểm góc (giữa hai điểm: đi theo x trước rồi y) */
export function route(pts: [number, number][], lastDir?: Dir): Command[] {
  const cells: [number, number][] = [[pts[0][0], pts[0][1]]];
  for (let i = 1; i < pts.length; i++) {
    let [x, y] = cells[cells.length - 1];
    const [tx, ty] = pts[i];
    while (x !== tx) {
      x += Math.sign(tx - x);
      cells.push([x, y]);
    }
    while (y !== ty) {
      y += Math.sign(ty - y);
      cells.push([x, y]);
    }
  }
  return cellsToBelts(cells, lastDir);
}

export const place = (x: number, y: number, kind: number, dir: Dir, p0 = 0, p1 = 0): Command => ({ k: "place", x, y, kind: kind as never, dir, p0, p1 });
export const ins = (x: number, y: number, dir: Dir, variant: number = INS.NORMAL, filter = 0): Command => place(x, y, KIND.INSERTER, dir, variant, filter);
export const pole = (x: number, y: number): Command => place(x, y, KIND.POLE, 0);
export const pair = (kind: number, x: number, y: number, dir: Dir, len: number): Command => ({ k: "pair", x, y, kind: kind as never, dir, len });

// ── bộ luật 3 (B3) ──
/** đường ỐNG qua các điểm góc (như `route` nhưng đặt ống; ống không có hướng) */
export function pipeRoute(pts: [number, number][]): Command[] {
  return route(pts, 0).map((c) => (c.k === "place" ? { ...c, kind: KIND.PIPE, dir: 0 as Dir, p0: 0 } : c));
}
export const pump = (x: number, y: number, dir: Dir): Command => place(x, y, KIND.PUMP, dir);
export const tank = (x: number, y: number, cap: number): Command => place(x, y, KIND.TANK, 0, cap);
export const valve = (x: number, y: number, dir: Dir, pct: number): Command => place(x, y, KIND.VALVE, dir, 0, pct);
export const sensor = (x: number, y: number, dir: Dir, what: number, thr: number): Command => place(x, y, KIND.SENSOR, dir, what, thr);
export const gate = (x: number, y: number, dir: Dir, op: number, p1 = 0): Command => place(x, y, KIND.GATE, dir, op, p1);
export const machine = (x: number, y: number, dir: Dir, recipe: number): Command => place(x, y, KIND.MACHINE, dir, recipe);

// ── bộ luật 4 (B4 — đường thuỷ) ──
/** đường LUỒNG qua các điểm góc: hai chiều (mặc định) hoặc MỘT chiều (hướng mỗi ô theo bước kế — như băng) */
export function laneRoute(pts: [number, number][], oneWay = false, lastDir?: Dir): Command[] {
  return route(pts, lastDir).map((c) => (c.k === "place" ? { ...c, kind: KIND.LANE, p0: oneWay ? 1 : 0 } : c));
}
/** bến sà lan: dir chỉ vào ô đất (kho / bến nhận); vai 0 bốc, 1 dỡ; `secs` = rời bến sau k giây (0 = khi đầy) */
export const dock = (x: number, y: number, dir: Dir, role: 0 | 1, secs = 0): Command => place(x, y, KIND.DOCK, dir, role, secs);
/** đèn tín hiệu có hướng (chặn sà lan đi theo `dir`): khối (mặc định) hoặc xích */
export const signal = (x: number, y: number, dir: Dir, chain = false): Command => place(x, y, KIND.SIGNAL, dir, chain ? 1 : 0);
export const barge = (x: number, y: number): Command => place(x, y, KIND.BARGE, 0);
