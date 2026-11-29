/**
 * Bản thiết kế (blueprint) cá nhân — RESEARCH_ARCH_CODEX.md §7 "Migration và blueprint".
 *
 *  Chuỗi `MN1.<base64url(payload ‖ CRC32)>`, payload little-endian tất định:
 *    u8 phiên bản (1) · u8 bộ luật tương thích (1 | 2) · uv rộng · uv cao · uv số bản ghi ·
 *    mỗi bản ghi theo thứ tự ô (y, x) tăng: uv (chỉ số ô trong khung − chỉ số trước − 1) · u8 loại · u8 (hướng | cờ << 2) ·
 *    [sv p0] [sv p1] [uv độ dài cặp]  (cờ bit 0: có p0, bit 1: có p1, bit 2: cặp hầm / cầu)
 *  Không nén deflate (khác đề xuất `raw-deflate` của §7) để bộ mã đồng bộ, không phụ thuộc thư viện ở cả trình duyệt, Worker,
 *  máy chủ Node và test — chỉ số ô mã hoá chênh lệch + varint đã gọn (~4 byte / công trình). Không chứa tồn kho, món, RNG, chủ.
 *  Giới hạn: ≤ 10 000 bản ghi, khung ≤ 512 × 512, chuỗi ≤ 512 KiB. Digest chính tắc (fnv64 của payload) = danh tính.
 *
 *  Xoay 90° theo chiều kim đồng hồ (trục y hướng xuống): (x, y) → (H − 1 − y, x), hướng d → d + 1. Cấu hình bộ chia (trái / trước /
 *  phải) và bộ lọc tay gắp là TƯƠNG ĐỐI theo hướng nên giữ nguyên. Cặp hầm / cầu đặt ở miệng vào: miệng ra đi theo phép xoay.
 *  Dán = một lệnh `batch` NGUYÊN TỬ (lõi kiểm trên bản sao bố cục: hoặc áp hết, hoặc không áp gì).
 */
import { DX, DY, KIND, isPairKind, type Dir } from "./defs";
import { ByteWriter, b64url, crc32, fnv64, unb64url } from "./canon";
import type { Command, FactorySim } from "./sim";

export const BP_PREFIX = "MN1.";
export const BP_VERSION = 1;
export const BP_MAX_RECORDS = 10_000;
export const BP_MAX_SIDE = 512;
export const BP_MAX_CHARS = 512 * 1024;

/** một công trình trong bản thiết kế (toạ độ tương đối trong khung) */
export interface BpRec {
  x: number;
  y: number;
  kind: number;
  dir: Dir;
  p0: number;
  p1: number;
  /** cặp hầm / cầu: khoảng cách tâm hai miệng (đặt ở miệng vào) */
  len?: number;
}
export interface Blueprint {
  ruleset: 1 | 2;
  W: number;
  H: number;
  recs: BpRec[];
  /** góc trên-trái trong toạ độ nguồn lúc chụp (không mã hoá — để đặt lại đúng chỗ) */
  ox?: number;
  oy?: number;
}
/** công trình nguồn (gương lưới của client hoặc mô phỏng) */
export interface BpSrcEnt {
  x: number;
  y: number;
  kind: number;
  dir: number;
  p0: number;
  p1: number;
  p2?: number;
  locked: boolean;
}

/** loại đặt được bằng bản thiết kế (công trình người chơi; nguồn / bến là của màn) */
const BP_KINDS = new Set<number>([KIND.BELT, KIND.SPLIT, KIND.MACHINE, KIND.CHEST, KIND.INSERTER, KIND.POLE, KIND.GEN, KIND.TUNNEL, KIND.BRIDGE]);

/** công trình người chơi của mô phỏng (dạng nguồn cho `capture`) */
export function entsOfSim(sim: FactorySim): BpSrcEnt[] {
  const out: BpSrcEnt[] = [];
  for (let e = 0; e < sim.maxId; e++) {
    if (!sim.kind[e]) continue;
    out.push({ x: sim.ex[e], y: sim.ey[e], kind: sim.kind[e], dir: sim.dir[e], p0: sim.p0[e], p1: sim.p1[e], p2: sim.p2[e], locked: !!sim.locked[e] });
  }
  return out;
}

/**
 * Chọn khung [x0, x1] × [y0, y1] (ô, gồm cả hai đầu) → bản thiết kế. Bỏ công trình khoá / loại không đặt được; cặp hầm / cầu chỉ lấy
 * khi CẢ HAI miệng nằm trong khung (lấy một lần ở miệng vào). Khung thu lại vừa các công trình đã lấy.
 */
export function capture(ents: Iterable<BpSrcEnt>, x0: number, y0: number, x1: number, y1: number, ruleset: 1 | 2): Blueprint | null {
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (y1 < y0) [y0, y1] = [y1, y0];
  const inside = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const picked: BpRec[] = [];
  for (const e of ents) {
    if (e.locked || !BP_KINDS.has(e.kind) || !inside(e.x, e.y)) continue;
    if (isPairKind(e.kind)) {
      if (e.p0 !== 0) continue;
      const len = e.p2 ?? 0;
      if (!inside(e.x + DX[e.dir & 3] * len, e.y + DY[e.dir & 3] * len)) continue;
      picked.push({ x: e.x, y: e.y, kind: e.kind, dir: (e.dir & 3) as Dir, p0: 0, p1: 0, len });
      continue;
    }
    picked.push({ x: e.x, y: e.y, kind: e.kind, dir: (e.dir & 3) as Dir, p0: e.p0, p1: e.p1 });
  }
  if (!picked.length) return null;
  let mx = Infinity;
  let my = Infinity;
  let Mx = -Infinity;
  let My = -Infinity;
  for (const r of picked) {
    const ex = r.len ? r.x + DX[r.dir] * r.len : r.x;
    const ey = r.len ? r.y + DY[r.dir] * r.len : r.y;
    mx = Math.min(mx, r.x, ex);
    my = Math.min(my, r.y, ey);
    Mx = Math.max(Mx, r.x, ex);
    My = Math.max(My, r.y, ey);
  }
  const recs = picked.map((r) => ({ ...r, x: r.x - mx, y: r.y - my })).sort((a, b) => a.y - b.y || a.x - b.x);
  return { ruleset, W: Mx - mx + 1, H: My - my + 1, recs, ox: mx, oy: my };
}

/** mã hoá → chuỗi MN1.… (tất định: cùng nội dung → cùng chuỗi) */
export function encodeBlueprint(bp: Blueprint): string {
  const recs = [...bp.recs].sort((a, b) => a.y - b.y || a.x - b.x);
  if (recs.length > BP_MAX_RECORDS) throw new Error("bp: quá nhiều công trình");
  if (bp.W < 1 || bp.H < 1 || bp.W > BP_MAX_SIDE || bp.H > BP_MAX_SIDE) throw new Error("bp: khung quá lớn");
  const w = new ByteWriter(16 + recs.length * 6);
  w.byte(BP_VERSION);
  w.byte(bp.ruleset);
  w.uv(bp.W);
  w.uv(bp.H);
  w.uv(recs.length);
  let prev = -1;
  for (const r of recs) {
    const i = r.y * bp.W + r.x;
    if (r.x < 0 || r.y < 0 || r.x >= bp.W || r.y >= bp.H || i <= prev) throw new Error("bp: bản ghi trùng / ngoài khung");
    w.uv(i - prev - 1);
    prev = i;
    const pair = isPairKind(r.kind);
    const flags = (!pair && r.p0 ? 1 : 0) | (!pair && r.p1 ? 2 : 0) | (pair ? 4 : 0);
    w.byte(r.kind);
    w.byte((r.dir & 3) | (flags << 2));
    if (flags & 1) w.sv(r.p0);
    if (flags & 2) w.sv(r.p1);
    if (flags & 4) w.uv(r.len ?? 0);
  }
  const payload = w.out();
  const all = new Uint8Array(payload.length + 4);
  all.set(payload);
  const c = crc32(payload);
  all[payload.length] = c & 0xff;
  all[payload.length + 1] = (c >>> 8) & 0xff;
  all[payload.length + 2] = (c >>> 16) & 0xff;
  all[payload.length + 3] = (c >>> 24) & 0xff;
  return BP_PREFIX + b64url(all);
}

export type BpError = "prefix" | "size" | "base64" | "crc" | "version" | "format" | "limit";
/** giải chuỗi bản thiết kế (kiểm tiền tố, độ dài, CRC, phiên bản, giới hạn, khung) */
export function decodeBlueprint(s: string): { ok: true; bp: Blueprint; id: string } | { ok: false; err: BpError } {
  if (typeof s !== "string") return { ok: false, err: "format" };
  s = s.trim();
  if (!s.startsWith(BP_PREFIX)) return { ok: false, err: "prefix" };
  if (s.length > BP_MAX_CHARS) return { ok: false, err: "size" };
  const all = unb64url(s.slice(BP_PREFIX.length));
  if (!all || all.length < 9) return { ok: false, err: "base64" };
  const payload = all.subarray(0, all.length - 4);
  const want = (all[all.length - 4] | (all[all.length - 3] << 8) | (all[all.length - 2] << 16) | (all[all.length - 1] << 24)) >>> 0;
  if (crc32(payload) !== want) return { ok: false, err: "crc" };
  let i = 0;
  const fail = (err: BpError) => ({ ok: false as const, err });
  const byte = () => (i < payload.length ? payload[i++] : -1);
  const uv = () => {
    let v = 0;
    let m = 1;
    for (let k = 0; k < 6; k++) {
      const c = byte();
      if (c < 0) return -1;
      v += (c & 127) * m;
      if (!(c & 128)) return v;
      m *= 128;
    }
    return -1;
  };
  const sv = () => {
    const u = uv();
    return u < 0 ? NaN : u % 2 ? -(u + 1) / 2 : u / 2;
  };
  if (byte() !== BP_VERSION) return fail("version");
  const rs = byte();
  if (rs !== 1 && rs !== 2) return fail("format");
  const W = uv();
  const H = uv();
  const n = uv();
  if (W < 1 || H < 1 || W > BP_MAX_SIDE || H > BP_MAX_SIDE) return fail("limit");
  if (n < 0 || n > BP_MAX_RECORDS) return fail("limit");
  const recs: BpRec[] = [];
  let prev = -1;
  for (let k = 0; k < n; k++) {
    const d = uv();
    if (d < 0) return fail("format");
    const idx = prev + 1 + d;
    if (idx >= W * H) return fail("format");
    prev = idx;
    const kind = byte();
    const df = byte();
    if (kind < 0 || df < 0 || !BP_KINDS.has(kind)) return fail("format");
    const flags = df >> 2;
    const r: BpRec = { x: idx % W, y: Math.floor(idx / W), kind, dir: (df & 3) as Dir, p0: 0, p1: 0 };
    if (flags & 1) r.p0 = sv();
    if (flags & 2) r.p1 = sv();
    if (flags & 4) r.len = uv();
    if (!Number.isFinite(r.p0) || !Number.isFinite(r.p1) || (r.len !== undefined && r.len < 0)) return fail("format");
    if (!!(flags & 4) !== isPairKind(kind)) return fail("format");
    if (r.len !== undefined && (r.x + DX[r.dir] * r.len < 0 || r.y + DY[r.dir] * r.len < 0 || r.x + DX[r.dir] * r.len >= W || r.y + DY[r.dir] * r.len >= H)) return fail("format");
    recs.push(r);
  }
  if (i !== payload.length) return fail("format");
  return { ok: true, bp: { ruleset: rs as 1 | 2, W, H, recs }, id: fnv64(payload) };
}

/** xoay `q` lần 90° theo chiều kim đồng hồ */
export function rotateBlueprint(bp: Blueprint, q: number): Blueprint {
  q = ((q % 4) + 4) % 4;
  let cur = bp;
  for (let k = 0; k < q; k++) {
    const H = cur.H;
    cur = {
      ruleset: cur.ruleset,
      W: cur.H,
      H: cur.W,
      recs: cur.recs
        .map((r) => ({ ...r, x: H - 1 - r.y, y: r.x, dir: ((r.dir + 1) & 3) as Dir }))
        .sort((a, b) => a.y - b.y || a.x - b.x),
    };
  }
  return cur;
}

/** lệnh đặt của bản thiết kế với góc trên-trái ở (ox, oy) — theo thứ tự ô */
export function blueprintCommands(bp: Blueprint, ox: number, oy: number): Command[] {
  return bp.recs.map((r): Command => {
    const x = ox + r.x;
    const y = oy + r.y;
    if (r.len !== undefined && isPairKind(r.kind)) return { k: "pair", x, y, kind: r.kind as never, dir: r.dir, len: r.len };
    const c: Command = { k: "place", x, y, kind: r.kind as never, dir: r.dir };
    if (r.p0) c.p0 = r.p0;
    if (r.p1) c.p1 = r.p1;
    return c;
  });
}

/** lệnh dán nguyên tử */
export function pasteCommand(bp: Blueprint, ox: number, oy: number): Command {
  return { k: "batch", atomic: true, cmds: blueprintCommands(bp, ox, oy) };
}
