/**
 * Thư khố — đường thoát (thuần, không phụ thuộc three.js; dùng cho mũi tên sơn sàn, hộp đèn "LỐI RA", la bàn HUD, bản đồ nhỏ).
 *
 * Bảo đảm KHÔNG ai bị kẹt:
 *  • tầng 0: đích = ô cửa sảnh (0, 0) → trong sảnh đi thẳng tới ô cửa trăng (EXIT);
 *  • tầng sâu (B2…B10): đích = giếng cầu thang gần nhất (theo đường đi) → "Leo lên lại" về tầng trên.
 * Đường đi chỉ dùng ô HÀNH LANG (i ≡ 0 hoặc j ≡ 0 mod 3: luôn mở, không bao giờ đổi dạng, không kệ / bàn) + ô giếng cầu thang
 * (chỉ nối với ô hành lang kề theo trục x) → tất định, không phụ thuộc epoch "phòng đổi khi không nhìn". Ô phòng đi ra hành
 * lang kề theo trục x (lối kệ luôn dọc trục x). Tìm đường bằng BFS nhiều nguồn trên khung ô quanh người chơi; hoà → ưu tiên đi
 * theo trục z rồi trục x (đường gấp khúc chữ L gọn, mũi tên không đổi hướng lắt nhắt ở mỗi ngã tư).
 */
import { archiveFloor, CELL, cellBits, DIR_X, DIR_Z, EXIT, HALL, inHall, inHallCells, isCorridor, isStairs, OPEN, stairsDir, stairsSpot } from "./archiveLayout";

/** điểm ngay trong khung cửa sảnh (ô (0, 0), phía lưới) */
export const HALL_DOOR = { x: 0, z: HALL.front1 + 0.6 } as const;
/** bán kính tìm giếng cầu thang (ô) quanh người chơi ở tầng sâu */
export const STAIRS_SEARCH = 18;
/** lề quanh hộp bao (người chơi, cửa sảnh) ở tầng 0 (ô) — đủ cho đường vòng qua sảnh */
const MARGIN = 6;
/** cạnh khung BFS tối đa (ô) — xa hơn thì chỉ còn la bàn đường thẳng */
const MAX_SIDE = 241;
const mod3 = (n: number) => ((n % 3) + 3) % 3;

/** hướng từ ô phòng / ô giếng ra ô hành lang kề theo trục x: 1 = +x, 3 = −x */
export const roomExitDir = (i: number) => (mod3(i) === 1 ? 3 : 1);

/** nút của đồ thị đường thoát ở tầng hiện tại: ô hành lang (không thuộc sảnh) hoặc ô giếng cầu thang (tầng sâu) */
export function routeNode(i: number, j: number, floor = archiveFloor()): boolean {
  if (inHallCells(i, j)) return false;
  if (isCorridor(i, j)) return true;
  return floor > 0 && isStairs(i, j);
}
/** cạnh (i, j) → (i + DIR_X[d], j + DIR_Z[d]) của đồ thị: cả hai là nút; ô giếng chỉ nối với ô hành lang phía lối vào */
export function routeEdge(i: number, j: number, d: number, floor = archiveFloor()): boolean {
  const ni = i + DIR_X[d];
  const nj = j + DIR_Z[d];
  if (!routeNode(i, j, floor) || !routeNode(ni, nj, floor)) return false;
  if (!isCorridor(i, j)) return d === stairsDir(i);
  if (!isCorridor(ni, nj)) return (d + 2) % 4 === stairsDir(ni);
  return true;
}

export type Route = {
  floor: number;
  i0: number;
  j0: number;
  w: number;
  h: number;
  /** khoảng cách (số bước ô) tới đích gần nhất; −1 = không tới được / ngoài khung */
  dist: Int32Array;
  /** đích: tầng 0 = ô cửa sảnh; tầng sâu = các ô giếng trong khung */
  goals: [number, number][];
};

/** BFS nhiều nguồn trên khung [i0, i0 + w) × [j0, j0 + h) */
function bfs(floor: number, i0: number, j0: number, w: number, h: number, goals: [number, number][]): Route {
  const dist = new Int32Array(w * h).fill(-1);
  const q = new Int32Array(w * h);
  let qh = 0;
  let qt = 0;
  for (const [i, j] of goals) {
    const u = i - i0;
    const v = j - j0;
    if (u < 0 || v < 0 || u >= w || v >= h) continue;
    const k = v * w + u;
    if (dist[k] === 0) continue;
    dist[k] = 0;
    q[qt++] = k;
  }
  while (qh < qt) {
    const k = q[qh++];
    const u = k % w;
    const v = (k - u) / w;
    const i = i0 + u;
    const j = j0 + v;
    for (let d = 0; d < 4; d++) {
      const uu = u + DIR_X[d];
      const vv = v + DIR_Z[d];
      if (uu < 0 || vv < 0 || uu >= w || vv >= h) continue;
      const kk = vv * w + uu;
      if (dist[kk] >= 0) continue;
      // cạnh vô hướng: đi từ ô kề về (i, j)
      if (!routeEdge(i, j, d, floor)) continue;
      dist[kk] = dist[k] + 1;
      q[qt++] = kk;
    }
  }
  return { floor, i0, j0, w, h, dist, goals };
}

/** dựng bản đồ đường thoát quanh ô (ci, cj) của tầng `floor` */
export function buildRoute(ci: number, cj: number, floor = archiveFloor()): Route {
  if (floor === 0) {
    let a = Math.min(ci, 0) - MARGIN;
    let b = Math.max(ci, 0) + MARGIN;
    let c = Math.min(cj, 0) - MARGIN;
    let e = Math.max(cj, 0) + MARGIN;
    // quá xa: khung quanh người chơi (cửa sảnh ngoài khung → chỉ còn la bàn)
    if (b - a + 1 > MAX_SIDE) [a, b] = [ci - (MAX_SIDE >> 1), ci + (MAX_SIDE >> 1)];
    if (e - c + 1 > MAX_SIDE) [c, e] = [cj - (MAX_SIDE >> 1), cj + (MAX_SIDE >> 1)];
    return bfs(0, a, c, b - a + 1, e - c + 1, [[0, 0]]);
  }
  const R = STAIRS_SEARCH;
  const goals: [number, number][] = [];
  for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) if (isStairs(i, j)) goals.push([i, j]);
  return bfs(floor, ci - R, cj - R, 2 * R + 1, 2 * R + 1, goals);
}

/** khoảng cách đường đi (ô) từ ô (i, j) trong bản đồ, −1 = không có */
export function routeDist(r: Route, i: number, j: number): number {
  const u = i - r.i0;
  const v = j - r.j0;
  if (u < 0 || v < 0 || u >= r.w || v >= r.h) return -1;
  return r.dist[v * r.w + u];
}

/** thứ tự ưu tiên khi hoà: trục z trước (bắc, nam), rồi trục x (đông, tây) */
const PREF = [0, 2, 1, 3] as const;

/**
 * Hướng đi tiếp (0…3, như DIR_X / DIR_Z) từ ô (i, j) về đích; −1 = đã tới đích (tầng 0: ô cửa sảnh → đi tiếp vào sảnh, hướng 0),
 * −2 = không biết (ô đặc / ngoài khung). Ô phòng (không phải nút): ra hành lang kề theo trục x.
 */
export function routeDir(r: Route, i: number, j: number): number {
  const here = routeDist(r, i, j);
  if (here === 0) return r.floor === 0 ? 0 : -1;
  if (here > 0) {
    for (const d of PREF) {
      if (!routeEdge(i, j, d, r.floor)) continue;
      const nd = routeDist(r, i + DIR_X[d], j + DIR_Z[d]);
      if (nd >= 0 && nd === here - 1) return d;
    }
    return -2;
  }
  // ô không phải nút: ô phòng mở (kể cả giếng ở tầng 0) → ra hành lang kề
  const b = cellBits(i, j);
  if (!(b & OPEN) || isCorridor(i, j)) return -2;
  const d = roomExitDir(i);
  return routeDist(r, i + DIR_X[d], j) >= 0 ? d : -2;
}

export type ExitGuide = {
  /** loại đích hiện tại: ô cửa trăng (trong sảnh), cửa sảnh, giếng cầu thang lên, hay chỉ biết hướng */
  kind: "window" | "door" | "stairs" | "far";
  /** điểm nên đi tới ngay (góc rẽ kế tiếp hoặc đích) — la bàn chỉ vào đây */
  wx: number;
  wz: number;
  /** đích cuối cùng */
  tx: number;
  tz: number;
  /** quãng đường ước lượng (m) theo đường đi */
  meters: number;
  /** tầng (0 = tầng có sảnh) */
  floor: number;
};

/**
 * Chỉ dẫn thoát từ (x, z): điểm tới ngay (góc rẽ kế tiếp) + đích + quãng đường. Không cấp phát ngoài kết quả.
 * Tầng 0: trong sảnh → ô cửa trăng; ngoài lưới → đi theo đường tới cửa sảnh. Tầng sâu → chỗ "leo lên" của giếng gần nhất.
 */
export function exitGuide(r: Route, x: number, z: number): ExitGuide {
  const floor = r.floor;
  if (floor === 0 && inHall(x, z)) return { kind: "window", wx: EXIT.x, wz: EXIT.z, tx: EXIT.x, tz: EXIT.z, meters: Math.hypot(EXIT.x - x, EXIT.z - z), floor };
  const ci = Math.round(x / CELL);
  const cj = Math.round(z / CELL);
  let i = ci;
  let j = cj;
  let d = routeDir(r, i, j);
  if (d === -2) {
    // ngoài khung / ô lạ: chỉ biết hướng thẳng tới cửa sảnh (tầng 0) — tầng sâu: giếng gần nhất theo đường chim bay
    if (floor === 0) return { kind: "far", wx: HALL_DOOR.x, wz: HALL_DOOR.z, tx: EXIT.x, tz: EXIT.z, meters: Math.hypot(x - HALL_DOOR.x, z - HALL_DOOR.z) + (HALL_DOOR.z - EXIT.z), floor };
    let best: [number, number] | null = null;
    let bd = 1e9;
    for (const g of r.goals) {
      const dd = Math.hypot(g[0] - ci, g[1] - cj);
      if (dd < bd) {
        bd = dd;
        best = g;
      }
    }
    const s = best ? stairsSpot(best[0], best[1], true) : { x, z };
    return { kind: "far", wx: s.x, wz: s.z, tx: s.x, tz: s.z, meters: Math.hypot(s.x - x, s.z - z), floor };
  }
  // đi theo đường tới góc rẽ đầu tiên (hoặc tới đích)
  let steps = 0;
  const first = d;
  while (d >= 0 && steps < 512) {
    const ni = i + DIR_X[d];
    const nj = j + DIR_Z[d];
    if (floor === 0 && routeDist(r, i, j) === 0) break; // ô cửa sảnh
    const nd = routeDir(r, ni, nj);
    i = ni;
    j = nj;
    steps++;
    if (nd !== first) break;
  }
  const total = (routeDist(r, ci, cj) >= 0 ? routeDist(r, ci, cj) : steps) + (routeDist(r, ci, cj) < 0 ? routeDist(r, i, j) : 0);
  if (floor === 0) {
    // tới ô cửa sảnh: điểm tới ngay = khung cửa sảnh (nếu đã ở ô (0, 0)) hoặc góc rẽ
    const atDoor = routeDist(r, i, j) === 0;
    const w = atDoor ? HALL_DOOR : { x: i * CELL, z: j * CELL };
    return { kind: "door", wx: w.x, wz: w.z, tx: EXIT.x, tz: EXIT.z, meters: total * CELL + (HALL_DOOR.z - EXIT.z), floor };
  }
  // tầng sâu: tới ô giếng → điểm "leo lên" của giếng đó
  if (routeDist(r, i, j) === 0 || d === -1) {
    const s = stairsSpot(i, j, true);
    return { kind: "stairs", wx: s.x, wz: s.z, tx: s.x, tz: s.z, meters: Math.max(Math.hypot(s.x - x, s.z - z), total * CELL), floor };
  }
  // góc rẽ: đích = giếng ở cuối đường (đi tiếp theo đường cho tới đích)
  let gi = i;
  let gj = j;
  for (let k = 0; k < 4096; k++) {
    const dd = routeDir(r, gi, gj);
    if (dd < 0) break;
    gi += DIR_X[dd];
    gj += DIR_Z[dd];
  }
  const s = stairsSpot(gi, gj, true);
  return { kind: "stairs", wx: i * CELL, wz: j * CELL, tx: s.x, tz: s.z, meters: total * CELL, floor };
}

/** đứng dưới ô cửa trăng (tầng 0) → nhắc "Trèo qua ô cửa trăng" */
export const atExit = (x: number, z: number, floor = archiveFloor()) => floor === 0 && Math.hypot(x - EXIT.x, z - EXIT.z) < EXIT.r;

// ───────────── bộ đệm bản đồ đường thoát (cảnh + HUD dùng chung; dựng lại khi đổi tầng hoặc đi gần mép khung) ─────────────
let cache: Route | null = null;
/** bản đồ đường thoát hiện tại cho ô (ci, cj) — dựng lại khi đổi tầng / ra gần mép khung */
export function routeFor(ci: number, cj: number, floor = archiveFloor()): Route {
  const c = cache;
  if (c && c.floor === floor) {
    const u = ci - c.i0;
    const v = cj - c.j0;
    const pad = floor === 0 ? 4 : 7;
    const inside = u >= pad && v >= pad && u < c.w - pad && v < c.h - pad;
    // tầng 0: khung phải chứa cả cửa sảnh — đổi khung khi người chơi ra gần mép
    if (inside) return c;
  }
  cache = buildRoute(ci, cj, floor);
  return cache;
}
/** quên bộ đệm (đổi tầng / rời cảnh / test) */
export function resetRouteCache() {
  cache = null;
}
