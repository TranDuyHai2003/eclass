/**
 * Bộ luật 4 (rs4 — cờ `rs4` trên bộ luật 2, Giai đoạn 2 · B4): ĐƯỜNG THUỶ — luồng, bến sà lan, đèn tín hiệu khối / xích, sà lan.
 * Mô hình: xem chú thích ở defs.ts ("bộ luật 4"). Số nguyên, tất định; mọi trạng thái nằm trong băm + ảnh chụp; bộ luật 1 / 2 / 3
 * không chạm tới mô-đun này (sim.x4 = null) → fixture vàng y nguyên.
 *
 * Pha rs4 chạy CUỐI tick (sau pha đoạn + pha rs3, trước phần mở rộng khoa học), từng sà lan theo id ô sà lan TĂNG DẦN:
 *   1. tới ô kế (đi đủ BARGE_STEP tick) → nhả ô cũ; rời khối → nhả khoá khối đó;
 *   2. đang ở bến đích → bốc / dỡ một món mỗi DOCK_TICKS; đủ điều kiện rời bến (đầy / hết giờ / rỗng) → đổi vai, chọn bến kế;
 *   3. chưa có đường → chọn bến đúng vai (đường ngắn nhất + phạt 10 mỗi sà lan khác đang nhắm bến đó), tìm đường;
 *   4. bước: ô kế trống → giữ ô kế (đi 10 tick). Ô kế là ĐÈN → cần khoá khối sau đèn (đèn khối) / mọi khối tới đích (đèn xích):
 *      khối phải trống và không ai giữ — giữ NGUYÊN TỬ rồi mới vào đèn. Chờ quá BARGE_REPATH tick → tính lại đường tránh ô / khối bận.
 * Bốc từ KHO ở ô đất trước bến (đầu FIFO, cùng loại món đang chở); dỡ bằng `sim.offer` vào ô đất trước bến (bến nhận / kho / máy) —
 * đánh thức như tay gắp → ngủ = không ngủ. KẸT = vòng chờ (sà lan A chờ ô / khối của B, B chờ A…) đứng yên ≥ BARGE_STUCK tick.
 */
import { BARGE_CAP, BARGE_REPATH, BARGE_STEP, BARGE_STUCK, DOCK_TICKS, DX, DY, KIND, TPS, isRs4Kind, opposite } from "./defs";
import type { FactorySim } from "./sim";

/** trạng thái sà lan (hiển thị + chấm) */
export const BST = { IDLE: 0, MOVE: 1, DOCK: 2, SIGNAL: 3, BLOCKED: 4 } as const;

export interface Barge {
  /** id thực thể ô sà lan (định danh ổn định) */
  id: number;
  /** ô logic đang ở; ô đang đi vào (−1 = đứng) + tick bắt đầu đi */
  cur: number;
  nxt: number;
  t0: number;
  /** hàng đang chở: số món, loại, tick xuất phát từng món (FIFO — độ trễ đầu–cuối khi `trace`) */
  n: number;
  it: number;
  born: number[];
  /** 0 = đang đi bốc, 1 = đang đi dỡ */
  phase: number;
  /** bến đích (id thực thể, −1 = chưa chọn), tick cập bến (−1), tick bốc / dỡ gần nhất */
  goal: number;
  arr: number;
  lt: number;
  /** đường đi (ô logic, KHÔNG gồm ô đang đứng) + chỉ số ô kế */
  path: number[];
  pi: number;
  /** số tick đứng chờ liên tiếp (ô bận / đèn đỏ) */
  wait: number;
  st: number;
  /** khoá khối đang giữ (khoá chính tắc của khối = ô logic nhỏ nhất) theo thứ tự đường đi */
  held: number[];
  /** sà lan đang chờ (−1) — đồ thị chờ để phát hiện KẸT */
  wf: number;
}

export interface Rs4Snap {
  /** mỗi sà lan: [id, cur, nxt, t0, n, it, phase, goal, arr, lt, pi, wait, st, wf, |born|, born…, |path|, path…, |held|, held…] */
  b: number[];
  /** lớp luồng đổi mà chưa dựng lại (lệnh vừa áp ngoài tick) */
  d: number;
  /** [chuyến có hàng, tổng món chở đi, món đã dỡ, tick chờ đèn, tick chờ ô, tick kẹt, tick kẹt đầu tiên] */
  cnt: [number, number, number, number, number, number, number];
}

export class Rs4 {
  /** lớp luồng đổi → dựng lại khối + tính lại đường */
  dirty = true;
  barges: Barge[] = [];
  /** ô logic → id sà lan đang giữ ô (đứng hoặc đang đi vào) */
  occ = new Map<number, number>();
  /** ô luồng → khoá khối (−1 = ô đèn) */
  blockOf = new Map<number, number>();
  /** khoá khối → id sà lan đang giữ */
  res = new Map<number, number>();
  /** bến (id thực thể, tăng dần) */
  docks: number[] = [];
  // ── số liệu (vào băm + ảnh chụp) ──
  trips = 0;
  shipped = 0;
  landed = 0;
  sigWait = 0;
  cellWait = 0;
  stuckTicks = 0;
  /** tick đầu tiên phát hiện kẹt (−1 = chưa) */
  stuckAt = -1;
  /** đang kẹt (tick này) */
  stuck = false;

  /** tổng món đang chở (bảo toàn: món trong công trình) */
  cargo() {
    let n = 0;
    for (const b of this.barges) n += b.n;
    return n;
  }
}

/** ô kề theo hướng d (−1 ngoài lưới) */
function nbCell(sim: FactorySim, c: number, d: number) {
  const x = (c % sim.W) + DX[d];
  const y = ((c / sim.W) | 0) + DY[d];
  return x < 0 || y < 0 || x >= sim.W || y >= sim.H ? -1 : y * sim.W + x;
}
function entAt(sim: FactorySim, c: number) {
  return c < 0 ? -1 : sim.cell[sim.at(c)];
}
const isLaneAt = (sim: FactorySim, c: number) => {
  const e = entAt(sim, c);
  return e >= 0 && isRs4Kind(sim.kind[e]);
};

/** sà lan đi được từ ô u sang ô kề theo hướng d? (ô đích; −1 = không). Luồng một chiều: ra chỉ theo dir, không vào ngược đầu */
export function laneStep(sim: FactorySim, u: number, d: number): number {
  const v = nbCell(sim, u, d);
  if (v < 0) return -1;
  const ev = entAt(sim, v);
  if (ev < 0 || !isRs4Kind(sim.kind[ev])) return -1;
  const eu = entAt(sim, u);
  if (eu >= 0 && sim.kind[eu] === KIND.LANE && sim.p0[eu] === 1 && sim.dir[eu] !== d) return -1;
  if (sim.kind[ev] === KIND.LANE && sim.p0[ev] === 1 && d === opposite(sim.dir[ev])) return -1;
  return v;
}

/** dựng lại khối (thành phần liên thông của ô luồng không phải đèn) + danh sách bến; giữ khoá còn hợp lệ, buộc mọi sà lan tìm lại đường */
export function rebuildLanes(sim: FactorySim) {
  const x = sim.x4!;
  x.dirty = false;
  x.blockOf.clear();
  x.docks = [];
  const cells: number[] = [];
  for (let e = 0; e < sim.maxId; e++) {
    const k = sim.kind[e];
    if (!isRs4Kind(k)) continue;
    cells.push(sim.cellOf(e));
    if (k === KIND.DOCK) x.docks.push(e);
  }
  cells.sort((a, b) => a - b);
  for (const c of cells) {
    if (x.blockOf.has(c)) continue;
    if (sim.kind[entAt(sim, c)] === KIND.SIGNAL) {
      x.blockOf.set(c, -1);
      continue;
    }
    // c là ô nhỏ nhất chưa thăm của khối → khoá chính tắc
    const st = [c];
    x.blockOf.set(c, c);
    while (st.length) {
      const u = st.pop()!;
      for (let d = 0; d < 4; d++) {
        const v = nbCell(sim, u, d);
        if (v < 0 || x.blockOf.has(v) || !isLaneAt(sim, v) || sim.kind[entAt(sim, v)] === KIND.SIGNAL) continue;
        x.blockOf.set(v, c);
        st.push(v);
      }
    }
  }
  // khoá còn hợp lệ (khoá vẫn là ô nhỏ nhất của một khối) giữ lại; người giữ đầu tiên theo thứ tự id thắng
  x.res.clear();
  for (const b of x.barges) {
    b.held = b.held.filter((k) => x.blockOf.get(k) === k && !x.res.has(k));
    for (const k of b.held) x.res.set(k, b.id);
    b.path = [];
    b.pi = 0;
    if (b.goal >= 0 && sim.kind[b.goal] !== KIND.DOCK) b.goal = -1;
  }
}

/** ô sà lan vừa đặt → thêm sà lan rỗng tại ô đó (đi bốc) */
export function bargeCreated(sim: FactorySim, e: number) {
  const x = sim.x4!;
  const c = sim.cellOf(e);
  const b: Barge = { id: e, cur: c, nxt: -1, t0: 0, n: 0, it: 0, born: [], phase: 0, goal: -1, arr: -1, lt: -1, path: [], pi: 0, wait: 0, st: BST.IDLE, held: [], wf: -1 };
  x.barges.push(b);
  x.barges.sort((a, z) => a.id - z.id);
  x.occ.set(c, e);
  x.dirty = true;
}

/** gỡ ô luồng: ô sà lan → gỡ sà lan (hàng mất); còn lại chỉ đánh dấu dựng lại (sim chặn gỡ ô có sà lan khác đang đứng / đi vào) */
export function laneRemoved(sim: FactorySim, e: number) {
  const x = sim.x4!;
  x.dirty = true;
  if (sim.kind[e] !== KIND.BARGE) return;
  const i = x.barges.findIndex((b) => b.id === e);
  if (i < 0) return;
  const b = x.barges[i];
  sim.lost += b.n;
  if (x.occ.get(b.cur) === b.id) x.occ.delete(b.cur);
  if (b.nxt >= 0 && x.occ.get(b.nxt) === b.id) x.occ.delete(b.nxt);
  for (const k of b.held) if (x.res.get(k) === b.id) x.res.delete(k);
  x.barges.splice(i, 1);
}

/** có sà lan đứng / đi vào ô c (trừ sà lan `except`)? — chặn gỡ ô luồng dưới sà lan */
export function bargeAt(sim: FactorySim, c: number, except = -1): boolean {
  const o = sim.x4?.occ.get(c);
  return o !== undefined && o !== except;
}

// ───────────── tìm đường ─────────────

/** heap nhị phân số nguyên (khoá = chi phí · N + ô) */
function hpush(h: number[], v: number) {
  h.push(v);
  let i = h.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (h[p] <= v) break;
    h[i] = h[p];
    i = p;
  }
  h[i] = v;
}
function hpop(h: number[]): number {
  const top = h[0];
  const last = h.pop()!;
  if (h.length) {
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      if (l >= h.length) break;
      const r = l + 1;
      const m = r < h.length && h[r] < h[l] ? r : l;
      if (h[m] >= last) break;
      h[i] = h[m];
      i = m;
    }
    h[i] = last;
  }
  return top;
}

/**
 * Dijkstra trên ô luồng từ `from` (chi phí 1 / ô; `avoid` → +6 ô có sà lan khác, +3 ô thuộc khối người khác giữ). Hoà → ô nhỏ hơn
 * (khoá heap) → tất định. Trả khoảng cách + ô trước của mọi ô tới được.
 */
function dijkstra(sim: FactorySim, from: number, me: number, avoid: boolean) {
  const x = sim.x4!;
  const N = sim.W * sim.H;
  const dist = new Map<number, number>([[from, 0]]);
  const prev = new Map<number, number>();
  const h: number[] = [from];
  while (h.length) {
    const k = hpop(h);
    const c = k % N;
    const d = (k - c) / N;
    if (d > (dist.get(c) ?? Infinity)) continue;
    for (let dir = 0; dir < 4; dir++) {
      const v = laneStep(sim, c, dir);
      if (v < 0) continue;
      let w = 1;
      if (avoid) {
        const o = x.occ.get(v);
        if (o !== undefined && o !== me) w += 6;
        const bk = x.blockOf.get(v) ?? -1;
        const r = bk >= 0 ? x.res.get(bk) : undefined;
        if (r !== undefined && r !== me) w += 3;
      }
      const nd = d + w;
      if (nd < (dist.get(v) ?? Infinity)) {
        dist.set(v, nd);
        prev.set(v, c);
        hpush(h, nd * N + v);
      }
    }
  }
  return { dist, prev };
}
function pathTo(prev: Map<number, number>, from: number, to: number): number[] {
  const out: number[] = [];
  let c = to;
  while (c !== from) {
    out.push(c);
    const p = prev.get(c);
    if (p === undefined) return [];
    c = p;
  }
  return out.reverse();
}

/** chọn bến đúng vai + đường (true nếu có) */
function plan(sim: FactorySim, b: Barge, avoid: boolean): boolean {
  const x = sim.x4!;
  const { dist, prev } = dijkstra(sim, b.cur, b.id, avoid);
  let best = -1;
  let bs = Infinity;
  for (const d of x.docks) {
    if (sim.p0[d] !== b.phase) continue;
    const c = sim.cellOf(d);
    const dd = dist.get(c);
    if (dd === undefined) continue;
    let crowd = 0;
    for (const o of x.barges) if (o !== b && o.goal === d) crowd++;
    const s = dd + 10 * crowd;
    if (s < bs) {
      bs = s;
      best = d;
    }
  }
  b.goal = best;
  b.pi = 0;
  b.path = best >= 0 ? pathTo(prev, b.cur, sim.cellOf(best)) : [];
  prune(x, b);
  return best >= 0;
}
/** đổi đường → nhả khoá khối không còn nằm trên đường mới và không đang đứng trong (tránh giữ khối "treo" mãi) */
function prune(x: Rs4, b: Barge) {
  if (!b.held.length) return;
  const keep = new Set<number>();
  for (const c of [b.cur, b.nxt, ...b.path]) {
    const k = c >= 0 ? (x.blockOf.get(c) ?? -1) : -1;
    if (k >= 0) keep.add(k);
  }
  for (const k of [...b.held]) if (!keep.has(k)) release(x, b, k);
}
/** tính lại đường tới bến đích hiện tại (tránh ô / khối bận) — khi đường cũ không còn đi được */
function replan(sim: FactorySim, b: Barge) {
  if (b.goal < 0) return;
  const { prev } = dijkstra(sim, b.cur, b.id, true);
  const p = pathTo(prev, b.cur, sim.cellOf(b.goal));
  if (p.length || sim.cellOf(b.goal) === b.cur) {
    b.path = p;
    b.pi = 0;
    prune(sim.x4!, b);
  }
}

// ───────────── khối ─────────────

function blockBusy(x: Rs4, k: number, me: number): number {
  for (const o of x.barges) {
    if (o.id === me) continue;
    if (x.blockOf.get(o.cur) === k || (o.nxt >= 0 && x.blockOf.get(o.nxt) === k)) return o.id;
  }
  const r = x.res.get(k);
  return r !== undefined && r !== me ? r : -1;
}
/** khối cần giữ để vào đèn ở path[pi]: đèn khối → khối đầu tiên sau đèn; đèn xích → mọi khối còn lại tới đích */
function needBlocks(sim: FactorySim, b: Barge, chain: boolean): number[] {
  const x = sim.x4!;
  const out: number[] = [];
  // khối đang đứng trong (quay đầu qua ô đèn rồi vào lại chính khối đó) không phải giành lại
  const own = x.blockOf.get(b.cur) ?? -1;
  for (let i = b.pi + 1; i < b.path.length; i++) {
    const k = x.blockOf.get(b.path[i]) ?? -1;
    if (k < 0) continue;
    if (k !== own && !out.includes(k)) out.push(k);
    // đèn khối: chỉ khối ĐẦU TIÊN sau đèn (là khối đang đứng → không cần giữ gì)
    if (!chain) break;
  }
  return out;
}
function release(x: Rs4, b: Barge, k: number) {
  if (x.res.get(k) === b.id) x.res.delete(k);
  b.held = b.held.filter((h) => h !== k);
}

// ───────────── bến ─────────────

/** bốc / dỡ một món (true nếu đã chuyển) */
function transfer(sim: FactorySim, b: Barge, dock: number): boolean {
  const dc = sim.cellOf(dock);
  const d = sim.dir[dock];
  const t = nbCell(sim, dc, d);
  if (t < 0) return false;
  const g = entAt(sim, t);
  if (g < 0) return false;
  if (sim.p0[dock] === 0) {
    if (b.n >= BARGE_CAP || sim.kind[g] !== KIND.CHEST) return false;
    const q = sim.chest.get(g);
    if (!q || !q.n) return false;
    const it = q.item[q.head];
    if (b.n > 0 && it !== b.it) return false;
    const born = sim.trace ? q.born[q.head] : 0;
    sim.chestShift(q);
    sim.crafts[g]++;
    sim.wakeCell(t);
    b.it = it;
    b.n++;
    b.born.push(born);
    return true;
  }
  if (b.n <= 0) return false;
  if (!sim.offer(t, d, b.it, b.born[0] ?? 0, 0)) return false;
  b.born.shift();
  b.n--;
  sim.x4!.landed++;
  return true;
}

/** sà lan đang ở bến đích: bốc / dỡ + xét rời bến. Trả true nếu còn đậu */
function dockWork(sim: FactorySim, b: Barge): boolean {
  const x = sim.x4!;
  const dock = b.goal;
  if (b.arr < 0) {
    b.arr = sim.tick;
    b.lt = sim.tick;
  }
  if (sim.tick - b.lt >= DOCK_TICKS && transfer(sim, b, dock)) b.lt = sim.tick;
  const load = sim.p0[dock] === 0;
  const rule = sim.p1[dock];
  const done = load ? b.n >= BARGE_CAP || (rule > 0 && sim.tick - b.arr >= rule * TPS) : b.n === 0;
  if (!done) {
    b.st = BST.DOCK;
    b.wait = 0;
    b.wf = -1;
    return true;
  }
  if (load && b.n > 0) {
    x.trips++;
    x.shipped += b.n;
  }
  b.phase = b.n > 0 ? 1 : 0;
  b.goal = -1;
  b.arr = -1;
  b.path = [];
  b.pi = 0;
  return false;
}

// ───────────── pha tick ─────────────

export function rs4Tick(sim: FactorySim) {
  const x = sim.x4!;
  if (x.dirty) rebuildLanes(sim);
  const T = sim.tick;
  for (const b of x.barges) {
    // 1. tới ô kế
    if (b.nxt >= 0 && T >= b.t0 + BARGE_STEP) {
      const prev = b.cur;
      if (x.occ.get(prev) === b.id) x.occ.delete(prev);
      b.cur = b.nxt;
      b.nxt = -1;
      b.pi++;
      const kp = x.blockOf.get(prev) ?? -1;
      if (kp >= 0 && kp !== (x.blockOf.get(b.cur) ?? -1)) release(x, b, kp);
    }
    if (b.nxt >= 0) {
      b.st = BST.MOVE;
      b.wait = 0;
      b.wf = -1;
      continue;
    }
    // 2. ở bến đích
    if (b.goal >= 0 && sim.kind[b.goal] === KIND.DOCK && sim.cellOf(b.goal) === b.cur && dockWork(sim, b)) continue;
    // 3. đường (bến đích ngay ô đang đứng → cập bến luôn; rời ngay mà vẫn chọn lại bến này → chờ thêm một lượt)
    if (b.goal < 0 || sim.kind[b.goal] !== KIND.DOCK || b.pi >= b.path.length) {
      if (!plan(sim, b, true)) {
        b.st = BST.IDLE;
        b.wait = 0;
        b.wf = -1;
        continue;
      }
      if (sim.cellOf(b.goal) === b.cur && (dockWork(sim, b) || !plan(sim, b, true) || !b.path.length)) {
        if (b.st !== BST.DOCK) b.st = BST.IDLE;
        continue;
      }
    }
    // 4. bước
    let n = b.path[b.pi];
    if (laneStep(sim, b.cur, dirOf(sim, b.cur, n)) !== n) {
      replan(sim, b);
      if (b.pi >= b.path.length) continue;
      n = b.path[b.pi];
    }
    const o = x.occ.get(n);
    let ok = o === undefined;
    let wf = o ?? -1;
    let sig = false;
    // đèn CÓ HƯỚNG: chỉ chặn sà lan đi CÙNG hướng đèn (dir); đi ngược chiều đèn = rời khối, qua tự do (như đèn một phía của đường ray)
    const se = entAt(sim, n);
    if (ok && sim.kind[se] === KIND.SIGNAL && dirOf(sim, b.cur, n) === sim.dir[se]) {
      sig = true;
      const need = needBlocks(sim, b, sim.p0[se] === 1);
      for (const k of need) {
        const by = blockBusy(x, k, b.id);
        if (by >= 0) {
          ok = false;
          wf = by;
          break;
        }
      }
      if (ok)
        for (const k of need)
          if (!b.held.includes(k)) {
            x.res.set(k, b.id);
            b.held.push(k);
          }
    }
    if (ok) {
      x.occ.set(n, b.id);
      b.nxt = n;
      b.t0 = T;
      b.st = BST.MOVE;
      b.wait = 0;
      b.wf = -1;
      continue;
    }
    b.st = sig ? BST.SIGNAL : BST.BLOCKED;
    b.wf = wf;
    b.wait++;
    if (sig) x.sigWait++;
    else x.cellWait++;
    // chờ lâu: chọn lại bến + đường (tránh ô / khối bận, phạt bến đã có sà lan nhắm tới)
    if (b.wait % BARGE_REPATH === 0) plan(sim, b, true);
  }
  // KẸT: vòng trong đồ thị chờ, mọi sà lan trên vòng đứng ≥ BARGE_STUCK
  x.stuck = false;
  const byId = new Map(x.barges.map((b) => [b.id, b]));
  for (const b of x.barges) {
    if (b.wait < BARGE_STUCK) continue;
    let c: Barge | undefined = b;
    const seen = new Set<number>();
    while (c && c.wait >= BARGE_STUCK && c.wf >= 0 && !seen.has(c.id)) {
      seen.add(c.id);
      c = byId.get(c.wf);
    }
    if (c && seen.has(c.id)) {
      x.stuck = true;
      break;
    }
  }
  if (x.stuck) {
    x.stuckTicks++;
    if (x.stuckAt < 0) x.stuckAt = T;
  }
}

function dirOf(sim: FactorySim, a: number, b: number): number {
  const dx = (b % sim.W) - (a % sim.W);
  const dy = ((b / sim.W) | 0) - ((a / sim.W) | 0);
  for (let d = 0; d < 4; d++) if (DX[d] === dx && DY[d] === dy) return d;
  return 0;
}

// ───────────── băm / ảnh chụp / số liệu ─────────────

export function rs4Hash(sim: FactorySim, mix: (v: number) => void) {
  const x = sim.x4!;
  mix(0x52533400);
  mix(x.dirty ? 1 : 0);
  mix(x.barges.length);
  for (const b of x.barges) {
    for (const v of [b.id, b.cur, b.nxt, b.t0, b.n, b.it, b.phase, b.goal, b.arr, b.lt, b.pi, b.wait, b.path.length, b.held.length]) mix(v);
    for (const v of b.path) mix(v);
    for (const v of b.held) mix(v);
    for (const v of b.born) mix(v);
  }
  for (const v of [x.trips, x.shipped, x.landed, x.sigWait, x.cellWait, x.stuckTicks, x.stuckAt]) mix(v);
}

export function rs4Snap(sim: FactorySim): Rs4Snap {
  const x = sim.x4!;
  const b: number[] = [];
  for (const s of x.barges) b.push(s.id, s.cur, s.nxt, s.t0, s.n, s.it, s.phase, s.goal, s.arr, s.lt, s.pi, s.wait, s.st, s.wf, s.born.length, ...s.born, s.path.length, ...s.path, s.held.length, ...s.held);
  return { b, d: x.dirty ? 1 : 0, cnt: [x.trips, x.shipped, x.landed, x.sigWait, x.cellWait, x.stuckTicks, x.stuckAt] };
}

export function rs4Load(sim: FactorySim, s: Rs4Snap) {
  const x = sim.x4!;
  x.barges = [];
  x.occ.clear();
  x.res.clear();
  const a = s.b;
  let i = 0;
  while (i < a.length) {
    const [id, cur, nxt, t0, n, it, phase, goal, arr, lt, pi, wait, st, wf] = a.slice(i, i + 14);
    i += 14;
    const born = a.slice(i + 1, i + 1 + a[i]);
    i += 1 + a[i];
    const path = a.slice(i + 1, i + 1 + a[i]);
    i += 1 + a[i];
    const held = a.slice(i + 1, i + 1 + a[i]);
    i += 1 + a[i];
    x.barges.push({ id, cur, nxt, t0, n, it, born, phase, goal, arr, lt, path, pi, wait, st, held, wf });
    x.occ.set(cur, id);
    if (nxt >= 0) x.occ.set(nxt, id);
    for (const k of held) x.res.set(k, id);
  }
  [x.trips, x.shipped, x.landed, x.sigWait, x.cellWait, x.stuckTicks, x.stuckAt] = s.cnt;
  // khối dựng lại từ bố cục (khoá chính tắc = ô nhỏ nhất → trùng bản gốc); đường + khoá giữ nguyên. Ảnh chụp lúc lớp luồng vừa đổi
  // (chưa dựng lại) → để bẩn: tick kế dựng lại và bỏ đường y như bản gốc
  if (s.d) {
    x.dirty = true;
    return;
  }
  const keep = x.barges.map((b) => ({ path: b.path, pi: b.pi, goal: b.goal }));
  rebuildLanes(sim);
  x.barges.forEach((b, j) => Object.assign(b, keep[j]));
  for (const b of x.barges) for (const k of b.held) x.res.set(k, b.id);
}

/** số liệu khung cho cảnh: mỗi sà lan BARGE_FRAME số */
export const BARGE_FRAME = 10;
/**
 * [số sà lan, đang kẹt, …mỗi sà lan [id, x0, y0, x1, y1, t0, n, st, phase, wait], …mỗi đèn [id, đỏ 0/1]] — cảnh nội suy (x0, y0) →
 * (x1, y1) theo (tick − t0) / BARGE_STEP; đèn đỏ = khối ngay sau đèn (theo hướng đèn) đang bận
 */
export function rs4Frame(sim: FactorySim): Float32Array {
  const x = sim.x4!;
  if (x.dirty) rebuildLanes(sim);
  const sig: number[] = [];
  for (let e = 0; e < sim.maxId; e++) {
    if (sim.kind[e] !== KIND.SIGNAL) continue;
    // đèn nhìn về phía sà lan tới (ngược dir): ĐỎ khi khối ngay sau đèn (theo dir) đang có sà lan / bị giữ
    const ahead = nbCell(sim, sim.cellOf(e), sim.dir[e]);
    const k = ahead >= 0 ? (x.blockOf.get(ahead) ?? -1) : -1;
    sig.push(e, k >= 0 && blockBusy(x, k, -2) >= 0 ? 1 : 0);
  }
  const out = new Float32Array(2 + x.barges.length * BARGE_FRAME + sig.length);
  out[0] = x.barges.length;
  out[1] = x.stuck ? 1 : 0;
  let k = 2;
  for (const b of x.barges) {
    const to = b.nxt >= 0 ? b.nxt : b.cur;
    out[k++] = b.id;
    out[k++] = b.cur % sim.W;
    out[k++] = (b.cur / sim.W) | 0;
    out[k++] = to % sim.W;
    out[k++] = (to / sim.W) | 0;
    out[k++] = b.nxt >= 0 ? b.t0 : -1;
    out[k++] = b.n;
    out[k++] = b.st;
    out[k++] = b.phase;
    out[k++] = b.wait;
  }
  for (const v of sig) out[k++] = v;
  return out;
}

/** số liệu tổng (thẻ công trình / HUD): chuyến, món chở đi, món đã dỡ, đang kẹt */
export function rs4Stats(sim: FactorySim) {
  const x = sim.x4!;
  return { trips: x.trips, shipped: x.shipped, landed: x.landed, stuck: x.stuck, stuckAt: x.stuckAt, barges: x.barges.length, cargo: x.cargo() };
}
