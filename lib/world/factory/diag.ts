/**
 * Chẩn đoán tĩnh "vì sao tắc" trên GƯƠNG bố cục (thuần — luồng chính, test; không chạm lõi) — chơi thử mù C:
 *  • đầu băng / miệng ra không đổ vào đâu (ô trống, mép bản đồ, vách bậc không dốc, công trình không nhận hướng đó) → tô đỏ;
 *  • ô cuối của nét kéo băng: giữ băng đang có (không xoay ngược tuyến chính) và tự rẽ vào cổng nhận DUY NHẤT kề bên nếu phía trước
 *    không nhận (máy / kho / bến / bộ chia / miệng vượt / băng vuông góc).
 * Cùng luật cổng với lõi qua `describePorts` (ports.ts) + luật cạnh bậc của `computeEdges` (cùng cao độ, hoặc chênh 1 có dốc).
 */
import { DX, DY, INS_REACH, KIND, isPairKind, opposite, type Dir } from "./defs";
import { describePorts } from "./ports";

export interface DEnt {
  kind: number;
  dir: number;
  x: number;
  y: number;
  p0: number;
  p1: number;
  p2?: number;
  locked?: boolean;
}
export interface DMap {
  W: number;
  H: number;
  at: (x: number, y: number) => DEnt | undefined;
  /** bộ luật 2: cao độ + bit dốc theo ô (không có = mặt phẳng) */
  height?: ArrayLike<number>;
  ramp?: ArrayLike<number>;
}
export type OutIssue = "edge" | "cliff" | "nothing" | "refuse";

/** món đi qua cạnh (x, y) → hướng d được không (trong bản đồ, cùng cao độ hoặc chênh 1 có dốc) */
export function edgeOk(m: DMap, x: number, y: number, d: number): boolean {
  const nx = x + DX[d];
  const ny = y + DY[d];
  if (nx < 0 || ny < 0 || nx >= m.W || ny >= m.H) return false;
  if (!m.height) return true;
  const c = y * m.W + x;
  const dh = m.height[ny * m.W + nx] - m.height[c];
  return dh === 0 || (Math.abs(dh) === 1 && !!m.ramp && ((m.ramp[c] >> d) & 1) === 1);
}
/** công trình e nhận món đi theo hướng d (vào từ ô kề phía sau) không */
export function acceptsTravel(e: DEnt, d: number): boolean {
  return describePorts(e.kind, e.dir, e.x, e.y, e.p0, e.p1, e.p2 ?? 0).inDirs.includes(d);
}
/** có tay gắp (hướng / tầm khớp) lấy hàng từ ô (x, y) không */
export function pickedAt(m: DMap, x: number, y: number): boolean {
  for (let d = 0; d < 4; d++)
    for (let r = 1; r <= 2; r++) {
      const f = m.at(x + DX[d] * r, y + DY[d] * r);
      if (f && f.kind === KIND.INSERTER && f.dir === d && (INS_REACH[f.p0] ?? 1) === r) return true;
    }
  return false;
}
/**
 * bộ luật 4: có bến BỐC quay mặt vào ô (x, y) không — bến tự lấy hàng khỏi kho, mặt xuất của kho không cần đổ vào đâu (chơi thử mù đợt
 * 3 · F19: kho xuất về ô bến (nước, thấp hơn bờ) bị báo "đâm vào vách bậc không dốc" trong khi lỗi thật nằm ở đường thuỷ)
 */
export function dockDrains(m: DMap, x: number, y: number): boolean {
  for (let d = 0; d < 4; d++) {
    const f = m.at(x - DX[d], y - DY[d]);
    if (f && f.kind === KIND.DOCK && f.p0 === 0 && f.dir === d) return true;
  }
  return false;
}
/** hướng xuất (một) của băng / miệng ra / kho / nguồn; null = không xuất một hướng (bộ chia, máy, miệng vào…) */
function outDirOf(e: DEnt): number | null {
  if (e.kind === KIND.BELT || e.kind === KIND.CHEST || e.kind === KIND.SOURCE) return e.dir;
  if (isPairKind(e.kind) && e.p0 === 1) return e.dir;
  return null;
}
/** đầu ra của e (băng, miệng ra, kho, nguồn) không đổ vào đâu → lý do; null = ổn (hoặc có tay lấy ngay tại ô) */
export function outIssue(m: DMap, e: DEnt): OutIssue | null {
  const d = outDirOf(e);
  if (d === null) return null;
  if (pickedAt(m, e.x, e.y)) return null;
  if (e.kind === KIND.CHEST && dockDrains(m, e.x, e.y)) return null;
  const nx = e.x + DX[d];
  const ny = e.y + DY[d];
  if (nx < 0 || ny < 0 || nx >= m.W || ny >= m.H) return "edge";
  if (!edgeOk(m, e.x, e.y, d)) return "cliff";
  const n = m.at(nx, ny);
  if (!n) return "nothing";
  if (!acceptsTravel(n, d)) return "refuse";
  return null;
}
/** mọi đầu băng / miệng ra / kho / nguồn đổ ra hư không (tô đỏ trên cảnh) */
export function deadEnds(m: DMap, ents: Iterable<DEnt>): { x: number; y: number; dir: number; why: OutIssue }[] {
  const out: { x: number; y: number; dir: number; why: OutIssue }[] = [];
  for (const e of ents) {
    const why = outIssue(m, e);
    if (why) out.push({ x: e.x, y: e.y, dir: e.dir, why });
  }
  return out;
}
/** có công trình nào đẩy hàng vào ô của e không (băng / máy / kho / nguồn / bộ chia / miệng ra kề, hoặc tay thả vào) */
export function fedFrom(m: DMap, e: DEnt): boolean {
  for (let d = 0; d < 4; d++) {
    const n = m.at(e.x - DX[d], e.y - DY[d]);
    if (!n) continue;
    if (n.kind === KIND.INSERTER) {
      const r = INS_REACH[n.p0] ?? 1;
      if (n.dir === d && r === 1) return true;
      continue;
    }
    const outs = describePorts(n.kind, n.dir, n.x, n.y, n.p0, n.p1, n.p2 ?? 0).outs;
    if (outs.some((o) => o.x === e.x && o.y === e.y)) return true;
  }
  for (let d = 0; d < 4; d++) {
    const f = m.at(e.x - DX[d] * 2, e.y - DY[d] * 2);
    if (f && f.kind === KIND.INSERTER && f.dir === d && (INS_REACH[f.p0] ?? 1) === 2) return true;
  }
  return false;
}

/**
 * Ô cuối của nét kéo băng (chơi thử C — ô cuối hay quay sai):
 *  • nét kết thúc TRÊN một băng đang có (không ngược chiều nét) → giữ băng đó (không xoay ngược tuyến chính), nét đổ vào nó;
 *  • ô cuối mới mà phía trước không nhận → rẽ vào cổng nhận DUY NHẤT kề bên (máy / kho / bến / bộ chia / miệng vượt / băng vuông góc).
 */
export function connectLast(path: { x: number; y: number; dir: Dir }[], m: DMap): { x: number; y: number; dir: Dir }[] {
  if (path.length < 2) return path;
  const last = path[path.length - 1];
  const d = last.dir;
  const cur = m.at(last.x, last.y);
  if (cur && cur.kind === KIND.BELT && !cur.locked && cur.dir !== opposite(d)) return path.slice(0, -1);
  if (cur) return path;
  const fwd = m.at(last.x + DX[d], last.y + DY[d]);
  if (fwd && edgeOk(m, last.x, last.y, d) && acceptsTravel(fwd, d)) return path;
  const onPath = (x: number, y: number) => path.some((p) => p.x === x && p.y === y);
  const cands: Dir[] = [];
  for (const s of [((d + 1) & 3) as Dir, ((d + 3) & 3) as Dir]) {
    const nx = last.x + DX[s];
    const ny = last.y + DY[s];
    const n = m.at(nx, ny);
    if (!n || onPath(nx, ny) || !edgeOk(m, last.x, last.y, s) || !acceptsTravel(n, s)) continue;
    // băng song song cạnh nét (cùng / ngược chiều) không phải chỗ nối hiển nhiên
    if (n.kind === KIND.BELT && (n.dir === d || n.dir === opposite(d))) continue;
    cands.push(s);
  }
  if (cands.length !== 1) return path;
  return [...path.slice(0, -1), { ...last, dir: cands[0] }];
}

/**
 * Ô "cửa bến" (băng đang đổ thẳng vào một bến) không bị nét kéo đi ngang qua ghi đè hướng (chơi thử A: kéo băng qua ô cửa bến làm nó
 * quay ngang → vòng lặp, bến 0/phút). Trả nét đã bỏ các ô đó + số ô được giữ.
 */
export function protectGates(path: { x: number; y: number; dir: Dir }[], m: DMap): { path: { x: number; y: number; dir: Dir }[]; kept: number } {
  let kept = 0;
  const out = path.filter((p) => {
    const e = m.at(p.x, p.y);
    if (!e || e.kind !== KIND.BELT || e.dir === p.dir) return true;
    const n = m.at(p.x + DX[e.dir], p.y + DY[e.dir]);
    if (n && n.kind === KIND.SINK && edgeOk(m, p.x, p.y, e.dir)) {
      kept++;
      return false;
    }
    return true;
  });
  return { path: out, kept };
}

export type LayoutIssue =
  | { k: "dead"; x: number; y: number; why: OutIssue }
  | { k: "loop"; x: number; y: number }
  | { k: "drop"; x: number; y: number; dx: number; dy: number }
  | { k: "unfed"; x: number; y: number }
  | { k: "stub"; x: number; y: number };

/** ô "cuống bến" (băng khoá đổ thẳng vào bến) mà chưa có gì đổ vào — chơi thử B: băng dừng cách cuống một ô, nhìn dọc không thấy */
export function unfedStubs(m: DMap, ents: Iterable<DEnt>): DEnt[] {
  const out: DEnt[] = [];
  for (const e of ents) {
    if (!e.locked || e.kind !== KIND.BELT) continue;
    const n = m.at(e.x + DX[e.dir], e.y + DY[e.dir]);
    if (!n || n.kind !== KIND.SINK) continue;
    // chuỗi băng khoá dẫn vào bến: lần ngược tới ô đầu chuỗi rồi xem có gì đổ vào ô đó không
    let cur = e;
    for (let i = 0; i < 64; i++) {
      const prev = m.at(cur.x - DX[cur.dir], cur.y - DY[cur.dir]);
      if (!prev || !prev.locked || prev.kind !== KIND.BELT || prev.dir !== cur.dir) break;
      cur = prev;
    }
    if (!fedFrom(m, cur)) out.push(cur);
  }
  return out;
}

/**
 * Lỗi nối ĐẦU TIÊN của bố cục người chơi (công trình không khoá) để gợi ý theo bố cục thật thay cho gợi ý chung (chơi thử A):
 * đầu ra cụt → vòng băng kín không lối ra → tay thả vào ô trống → máy không có gì đổ vào.
 */
/**
 * Đặt bộ chia / máy / kho lên ô có DUY NHẤT một dòng đổ vào (thường là ô cuối băng) mà hướng đang chọn không nhận dòng đó → hướng gần
 * nhất nhận được (ưu tiên đi thẳng theo dòng); null = giữ hướng đã chọn (chơi thử D · bug 7: bộ chia đặt lên ô cuối băng quay ngang).
 */
export function orientToFeed(m: DMap, kind: number, p0: number, x: number, y: number, dir: number): Dir | null {
  if (kind !== KIND.SPLIT && kind !== KIND.MACHINE && kind !== KIND.CHEST) return null;
  const feeds: number[] = [];
  for (let d = 0; d < 4; d++) {
    const n = m.at(x - DX[d], y - DY[d]);
    if (!n || n.kind === KIND.INSERTER) continue;
    const outs = describePorts(n.kind, n.dir, n.x, n.y, n.p0, n.p1, n.p2 ?? 0).outs;
    if (outs.some((o) => o.x === x && o.y === y && o.dir === d)) feeds.push(d);
  }
  if (feeds.length !== 1) return null;
  const t = feeds[0];
  const takes = (dd: number) => describePorts(kind, dd, x, y, p0).inDirs.includes(t);
  if (takes(dir)) return null;
  for (const dd of [t, (t + 1) & 3, (t + 3) & 3]) if (takes(dd)) return dd as Dir;
  return null;
}

/**
 * Chỗ của ô (x, y) nói bằng mốc trên bản đồ thay cho toạ độ lưới (chơi thử D · bug 7: gợi ý "(11,8)" vô nghĩa với người chơi):
 * công trình mốc gần nhất (bến, nguồn, máy, bộ chia, kho) — "cạnh bến A" / "cách nguồn 3 ô". Không có mốc → chuỗi rỗng.
 */
export function landmarkOf(ents: Iterable<DEnt>, x: number, y: number): { vi: string; en: string } {
  let best: DEnt | null = null;
  let bd = Infinity;
  for (const e of ents) {
    if (e.x === x && e.y === y) continue;
    if (e.kind !== KIND.SINK && e.kind !== KIND.SOURCE && e.kind !== KIND.MACHINE && e.kind !== KIND.SPLIT && e.kind !== KIND.CHEST) continue;
    const d = Math.abs(e.x - x) + Math.abs(e.y - y);
    // ưu tiên bến / nguồn khi hoà (mốc người chơi nhận ra ngay)
    const rank = d * 2 + (e.kind === KIND.SINK || e.kind === KIND.SOURCE ? 0 : 1);
    if (rank < bd) {
      bd = rank;
      best = e;
    }
  }
  if (!best) return { vi: "", en: "" };
  const d = Math.abs(best.x - x) + Math.abs(best.y - y);
  const name =
    best.kind === KIND.SINK
      ? { vi: `bến ${"ABCD"[best.p1] ?? ""}`.trim(), en: `dock ${"ABCD"[best.p1] ?? ""}`.trim() }
      : best.kind === KIND.SOURCE
        ? { vi: "nguồn", en: "the source" }
        : best.kind === KIND.MACHINE
          ? { vi: "máy", en: "the machine" }
          : best.kind === KIND.SPLIT
            ? { vi: "bộ chia", en: "the splitter" }
            : { vi: "kho", en: "the buffer" };
  return d <= 1 ? { vi: `cạnh ${name.vi}`, en: `next to ${name.en}` } : { vi: `cách ${name.vi} ${d} ô`, en: `${d} tiles from ${name.en}` };
}

export function layoutIssue(m: DMap, ents: Iterable<DEnt>): LayoutIssue | null {
  const list = [...ents];
  for (const e of list) {
    if (e.locked) continue;
    const why = outIssue(m, e);
    if (why) return { k: "dead", x: e.x, y: e.y, why };
  }
  for (const e of list) {
    if (e.locked || e.kind !== KIND.BELT) continue;
    let x = e.x;
    let y = e.y;
    let d = e.dir;
    for (let i = 0; i < 256; i++) {
      if (!edgeOk(m, x, y, d)) break;
      x += DX[d];
      y += DY[d];
      const n = m.at(x, y);
      if (!n || n.kind !== KIND.BELT) break;
      if (x === e.x && y === e.y) return { k: "loop", x, y };
      d = n.dir;
    }
  }
  for (const e of list) {
    if (e.locked || e.kind !== KIND.INSERTER) continue;
    const r = INS_REACH[e.p0] ?? 1;
    const dx = e.x + DX[e.dir] * r;
    const dy = e.y + DY[e.dir] * r;
    if (!m.at(dx, dy)) return { k: "drop", x: e.x, y: e.y, dx, dy };
  }
  for (const e of list) if (!e.locked && e.kind === KIND.MACHINE && !fedFrom(m, e)) return { k: "unfed", x: e.x, y: e.y };
  const st = unfedStubs(m, list);
  if (st.length) return { k: "stub", x: st[0].x, y: st[0].y };
  return null;
}
