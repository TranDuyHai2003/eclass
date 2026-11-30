/**
 * VÙNG QUAN TÂM (AOI) cho phòng co-op nhà máy — chế độ CHIẾU (projection) cho bản đồ lớn / máy yếu (Giai đoạn 2 — B2;
 * RESEARCH_ARCH_CODEX.md §2 "AOI, vào giữa chừng và reconnect", "Phép tính băng thông").
 *
 * Phòng authoritative vẫn chạy toàn bộ lõi. Client ở chế độ chiếu KHÔNG chạy bản sao: gửi khung nhìn (`fv`, ô), máy chủ đăng ký các
 * chunk 32 × 32 giao khung (lề trễ 1 chunk khi huỷ — máy quay rung không làm đăng ký / huỷ liên tục; tối đa MAX_CHUNKS, mỗi lượt
 * gửi tối đa NEW_PER_SEND chunk mới — giới hạn tải đồng thời) và chỉ gửi chunk ĐÃ ĐĂNG KÝ:
 *  • phần BỐ CỤC của chunk (thực thể: id, loại, hướng | khoá, toạ độ trong chunk, p0, p1, p2) — gửi khi mới đăng ký và khi đổi;
 *  • phần ĐỘNG (món trên băng lượng tử 1/8 ô + bit "đang chạy" + trạng thái / tiến độ máy) — khung khoá 1 Hz, chỉ khi đổi (băng dồn /
 *    máy đứng không tốn gì); giữa hai khung client đẩy món đang chạy theo hướng + tốc độ băng của bố cục.
 * Mỗi phần kèm băm 32 bit của chính byte đã gửi (client kiểm giải mã). Gói của một chunk dựng MỘT lần / lượt rồi dùng chung cho mọi
 * client đăng ký chunk đó. Tin mang `ep` (epoch phòng) + `se` (lượt khung nhìn): client bỏ gói của khung nhìn cũ; nối lại / phòng
 * phục hồi (epoch mới) = đăng ký lại từ đầu → nhận lại phần bố cục làm mốc. Lệnh xây, biên nhận, digest phòng đi qua giao thức cũ.
 */
import { KIND } from "./defs";
import type { FactorySim } from "./sim";
import { ByteWriter, b64url } from "./canon";

export const AOI = {
  CHUNK: 32,
  /** nhịp gửi bố cục / đăng ký (tick): 4 = 5 Hz — phản hồi xây nhanh */
  EVERY: 4,
  /**
   * nhịp KHUNG KHOÁ phần động (tick): 20 = 1 Hz. Món mang bit "đang chạy" → client đẩy món theo hướng băng (tốc độ băng từ bố cục, p0)
   * giữa hai khung khoá; tiến độ máy nội suy. Chunk mới đăng ký nhận phần động ngay.
   */
  DYN_EVERY: 20,
  /** lề đăng ký / lề huỷ (chunk) quanh khung nhìn — trễ chống rung */
  PAD_IN: 0,
  PAD_OUT: 1,
  MAX_CHUNKS: 64,
  NEW_PER_SEND: 12,
  /** khung nhìn tối đa (ô / cạnh) — client gửi khung to hơn bị cắt */
  MAX_VIEW: 256,
} as const;

export interface AoiView {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** một chunk trong tin chiếu: [id chunk, bố cục (b64 | null), động (b64 | null), băm bố cục, băm động] */
export type AoiChunkWire = [number, string | null, string | null, number, number];
export interface AoiOut {
  se: number;
  /** chunk thêm / đổi */
  a: AoiChunkWire[];
  /** chunk huỷ đăng ký */
  u: number[];
}

/** FNV-1a 32 bit của byte */
export function aoiHash(b: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) {
    h ^= b[i];
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const AOI_STATUS = (k: number) => k !== KIND.BELT && k !== KIND.POLE && k !== KIND.EMPTY;

/** lõi theo trang: chunk không giao trang đã cấp nào → chắc chắn không công trình (bỏ quét 1 024 ô) */
function chunkEmpty(sim: FactorySim, x0: number, y0: number, x1: number, y1: number) {
  const pg = sim.pg;
  if (!pg) return false;
  for (let y = y0; y < y1; y += pg.side) for (let x = x0; x < x1; x += pg.side) if (pg.has(pg.pageAt(x, y))) return false;
  return !pg.has(pg.pageAt(x1 - 1, y1 - 1));
}

/** byte BỐ CỤC của chunk (cx, cy): thực thể có ô trong chunk, theo ô tăng */
export function chunkLayoutBytes(sim: FactorySim, cx: number, cy: number): Uint8Array {
  const C = AOI.CHUNK;
  const w = new ByteWriter(256);
  w.byte(1);
  w.uv(cx);
  w.uv(cy);
  const ids: number[] = [];
  const x0 = cx * C;
  const y0 = cy * C;
  const x1 = Math.min(sim.W, x0 + C);
  const y1 = Math.min(sim.H, y0 + C);
  // lõi theo trang: trang chưa cấp = không có công trình (đọc ra −1) — không cấp thêm trang
  if (!chunkEmpty(sim, x0, y0, x1, y1))
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const e = sim.cell[sim.at(y * sim.W + x)];
        if (e >= 0) ids.push(e);
      }
  w.uv(ids.length);
  for (const e of ids) {
    w.uv(e);
    w.byte(sim.kind[e]);
    w.byte(sim.dir[e] | (sim.locked[e] ? 4 : 0));
    w.byte(sim.ex[e] - x0);
    w.byte(sim.ey[e] - y0);
    w.uv(Math.max(0, sim.p0[e]));
    w.uv(Math.max(0, sim.p1[e]));
    w.uv(Math.max(0, sim.p2[e]));
  }
  return w.out();
}

/** byte ĐỘNG của chunk: món (qx, qy theo 1/8 ô trong chunk, loại | đang chạy << 7) + trạng thái thực thể không phải băng (id, trạng thái, tiến độ / 255) */
export function chunkDynBytes(sim: FactorySim, cx: number, cy: number, items: number[] | undefined): Uint8Array {
  const C = AOI.CHUNK;
  const w = new ByteWriter(128);
  w.byte(2);
  w.uv(cx);
  w.uv(cy);
  const it = items ?? [];
  w.uv(it.length / 3);
  for (let i = 0; i < it.length; i++) w.byte(it[i]);
  const x0 = cx * C;
  const y0 = cy * C;
  const x1 = Math.min(sim.W, x0 + C);
  const y1 = Math.min(sim.H, y0 + C);
  const st: number[] = [];
  if (!chunkEmpty(sim, x0, y0, x1, y1))
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const e = sim.cell[sim.at(y * sim.W + x)];
        if (e < 0 || !AOI_STATUS(sim.kind[e])) continue;
        const [s, p] = sim.entState(e);
        st.push(e, s, Math.max(0, Math.min(255, Math.round(p * 255))));
      }
  w.uv(st.length / 3);
  for (let i = 0; i < st.length; i += 3) {
    w.uv(st[i]);
    w.byte(st[i + 1]);
    w.byte(st[i + 2]);
  }
  return w.out();
}

/** đọc varint không dấu */
function aoiRd(b: Uint8Array, p: { i: number }) {
  let v = 0;
  let m = 1;
  for (let k = 0; k < 6; k++) {
    const c = b[p.i++];
    v += (c & 127) * m;
    if (!(c & 128)) return v;
    m *= 128;
  }
  throw new Error("aoi: varint");
}
export interface ChunkLayout {
  cx: number;
  cy: number;
  /** [id, kind, dir, x, y, locked, p0, p1, p2]… (toạ độ lưới) */
  ents: number[];
}
export function decodeChunkLayout(b: Uint8Array): ChunkLayout {
  const p = { i: 0 };
  if (b[p.i++] !== 1) throw new Error("aoi: không phải bố cục");
  const cx = aoiRd(b, p);
  const cy = aoiRd(b, p);
  const n = aoiRd(b, p);
  const ents: number[] = [];
  for (let k = 0; k < n; k++) {
    const id = aoiRd(b, p);
    const kind = b[p.i++];
    const dl = b[p.i++];
    const x = b[p.i++] + cx * AOI.CHUNK;
    const y = b[p.i++] + cy * AOI.CHUNK;
    ents.push(id, kind, dl & 3, x, y, dl >> 2, aoiRd(b, p), aoiRd(b, p), aoiRd(b, p));
  }
  return { cx, cy, ents };
}
export interface ChunkDyn {
  cx: number;
  cy: number;
  /** [x, y, loại, đang chạy 0/1]… (ô, tâm món; đang chạy → client đẩy theo hướng băng tới khung khoá kế) */
  items: number[];
  /** [id, trạng thái, tiến độ 0..1]… */
  status: number[];
}
export function decodeChunkDyn(b: Uint8Array): ChunkDyn {
  const p = { i: 0 };
  if (b[p.i++] !== 2) throw new Error("aoi: không phải phần động");
  const cx = aoiRd(b, p);
  const cy = aoiRd(b, p);
  const n = aoiRd(b, p);
  const items: number[] = [];
  for (let k = 0; k < n; k++) {
    items.push(cx * AOI.CHUNK + b[p.i] / 8, cy * AOI.CHUNK + b[p.i + 1] / 8, b[p.i + 2] & 127, b[p.i + 2] >> 7);
    p.i += 3;
  }
  const m = aoiRd(b, p);
  const status: number[] = [];
  for (let k = 0; k < m; k++) {
    const id = aoiRd(b, p);
    status.push(id, b[p.i], b[p.i + 1] / 255);
    p.i += 2;
  }
  return { cx, cy, items, status };
}

interface Sub {
  view: AoiView | null;
  se: number;
  /** chunk đã đăng ký → băm đã gửi (bố cục, động); −1 = chưa gửi */
  chunks: Map<number, [number, number]>;
}

/**
 * Bộ đăng ký AOI của MỘT phòng: client (khoá chuỗi) → khung nhìn + chunk đã đăng ký; chunk → số người đăng ký.
 * `collect(sim)` mỗi AOI.EVERY tick: dựng gói các chunk có người đăng ký (một lần / chunk) rồi trả tin riêng từng client.
 */
export class AoiHub {
  readonly subs = new Map<string, Sub>();
  /** chunk → số client đăng ký */
  readonly refs = new Map<number, number>();
  /** số đo: byte payload đã gửi theo loại */
  stats = { layoutBytes: 0, dynBytes: 0, chunksBuilt: 0, msgs: 0 };
  private itemBuf = new Float32Array(0);
  /** tick khung khoá phần động gần nhất */
  private dynAt = -1e9;
  /** hạn mức (mặc định AOI.*; đối chứng "không AOI" bỏ hạn mức) */
  readonly lim: { maxChunks: number; maxView: number; newPerSend: number };

  constructor(
    readonly W: number,
    readonly H: number,
    lim: Partial<{
      maxChunks: number;
      maxView: number;
      newPerSend: number;
    }> = {},
  ) {
    this.lim = {
      maxChunks: lim.maxChunks ?? AOI.MAX_CHUNKS,
      maxView: lim.maxView ?? AOI.MAX_VIEW,
      newPerSend: lim.newPerSend ?? AOI.NEW_PER_SEND,
    };
  }

  get ncx() {
    return Math.ceil(this.W / AOI.CHUNK);
  }

  /** đặt khung nhìn (ô; null = ẩn hết). Trả true nếu nhận */
  setView(id: string, v: AoiView | null): boolean {
    let s = this.subs.get(id);
    if (!s) this.subs.set(id, (s = { view: null, se: 0, chunks: new Map() }));
    if (v && ![v.x0, v.y0, v.x1, v.y1].every(Number.isFinite)) return false;
    if (v) {
      const M = this.lim.maxView;
      const x0 = Math.max(0, Math.floor(v.x0));
      const y0 = Math.max(0, Math.floor(v.y0));
      v = {
        x0,
        y0,
        x1: Math.min(this.W, Math.ceil(v.x1), x0 + M),
        y1: Math.min(this.H, Math.ceil(v.y1), y0 + M),
      };
    }
    s.view = v;
    s.se++;
    return true;
  }
  /** client rời: bỏ đăng ký */
  drop(id: string) {
    const s = this.subs.get(id);
    if (!s) return;
    for (const c of s.chunks.keys()) this.unref(c);
    this.subs.delete(id);
  }
  private unref(c: number) {
    const n = (this.refs.get(c) ?? 0) - 1;
    if (n > 0) this.refs.set(c, n);
    else this.refs.delete(c);
  }
  /** các chunk giao khung (cx, cy theo hàng, gần tâm trước) mở rộng `pad` chunk */
  private chunksOf(v: AoiView, pad: number): number[] {
    const C = AOI.CHUNK;
    const ncx = this.ncx;
    const nyc = Math.ceil(this.H / C);
    const cx0 = Math.max(0, Math.floor(v.x0 / C) - pad);
    const cy0 = Math.max(0, Math.floor(v.y0 / C) - pad);
    const cx1 = Math.min(ncx - 1, Math.floor((v.x1 - 1) / C) + pad);
    const cy1 = Math.min(nyc - 1, Math.floor((v.y1 - 1) / C) + pad);
    const mx = (v.x0 + v.x1) / 2 / C;
    const my = (v.y0 + v.y1) / 2 / C;
    const out: number[] = [];
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) out.push(cy * ncx + cx);
    const d = (c: number) => Math.abs((c % ncx) + 0.5 - mx) + Math.abs(Math.floor(c / ncx) + 0.5 - my);
    return out.sort((a, b) => d(a) - d(b) || a - b);
  }

  /** một lượt gửi: tin cho từng client có thay đổi */
  collect(sim: FactorySim): Map<string, AoiOut> {
    const out = new Map<string, AoiOut>();
    const unsub = new Map<string, number[]>();
    // 1) cập nhật đăng ký (trễ + hạn mức)
    for (const [id, s] of this.subs) {
      const u: number[] = [];
      if (!s.view) {
        for (const c of s.chunks.keys()) {
          u.push(c);
          this.unref(c);
        }
        s.chunks.clear();
      } else {
        const keep = new Set(this.chunksOf(s.view, AOI.PAD_OUT));
        for (const c of [...s.chunks.keys()])
          if (!keep.has(c)) {
            s.chunks.delete(c);
            this.unref(c);
            u.push(c);
          }
        let fresh = 0;
        for (const c of this.chunksOf(s.view, AOI.PAD_IN)) {
          if (s.chunks.has(c)) continue;
          if (fresh >= this.lim.newPerSend || s.chunks.size >= this.lim.maxChunks) break;
          s.chunks.set(c, [-1, -1]);
          this.refs.set(c, (this.refs.get(c) ?? 0) + 1);
          fresh++;
        }
      }
      if (u.length)
        unsub.set(
          id,
          u.sort((a, b) => a - b),
        );
    }
    // 2) phần động: ở khung khoá (1 Hz) cho mọi chunk có người đăng ký, ngoài ra chỉ chunk vừa đăng ký (chưa có phần động)
    const ncx = this.ncx;
    const C = AOI.CHUNK;
    const dynAll = sim.tick - this.dynAt >= AOI.DYN_EVERY;
    if (dynAll) this.dynAt = sim.tick;
    const dynNeed = new Set<number>();
    for (const s of this.subs.values()) for (const [c, sent] of s.chunks) if (dynAll || sent[1] === -1) dynNeed.add(c);
    // món trên băng: một lần (khung bao các chunk cần) → xô theo chunk, lượng tử 1/8 ô, bit 7 của loại = đang chạy
    const bucket = new Map<number, number[]>();
    if (dynNeed.size) {
      let bx0 = Infinity;
      let by0 = Infinity;
      let bx1 = -Infinity;
      let by1 = -Infinity;
      for (const c of dynNeed) {
        const x = (c % ncx) * C;
        const y = Math.floor(c / ncx) * C;
        bx0 = Math.min(bx0, x);
        by0 = Math.min(by0, y);
        bx1 = Math.max(bx1, x + C);
        by1 = Math.max(by1, y + C);
      }
      const need = Math.max(256, sim.itemsOnBelts()) * 5;
      if (this.itemBuf.length < need) this.itemBuf = new Float32Array(need * 1.5);
      const n = sim.writeItems(this.itemBuf, {
        x0: bx0,
        y0: by0,
        x1: bx1,
        y1: by1,
      });
      const b = this.itemBuf;
      for (let i = 0; i < n; i++) {
        const x = b[i * 5];
        const y = b[i * 5 + 1];
        const cx = Math.floor(x / C);
        const cy = Math.floor(y / C);
        const c = cy * ncx + cx;
        if (!dynNeed.has(c)) continue;
        let a = bucket.get(c);
        if (!a) bucket.set(c, (a = []));
        const moving = b[i * 5 + 2] !== x || b[i * 5 + 3] !== y ? 128 : 0;
        a.push(Math.min(255, Math.floor((x - cx * C) * 8)), Math.min(255, Math.floor((y - cy * C) * 8)), b[i * 5 + 4] | moving);
      }
    }
    // 3) gói từng chunk có người đăng ký — một lần, dùng chung
    const built = new Map<number, [Uint8Array, number, Uint8Array | null, number]>();
    for (const c of [...this.refs.keys()].sort((a, b) => a - b)) {
      const cx = c % ncx;
      const cy = Math.floor(c / ncx);
      const L = chunkLayoutBytes(sim, cx, cy);
      const D = dynNeed.has(c) ? chunkDynBytes(sim, cx, cy, bucket.get(c)) : null;
      built.set(c, [L, aoiHash(L), D, D ? aoiHash(D) : -1]);
      this.stats.chunksBuilt++;
    }
    const enc = new Map<Uint8Array, string>();
    const b64 = (u: Uint8Array) => {
      let s = enc.get(u);
      if (s === undefined) enc.set(u, (s = b64url(u)));
      return s;
    };
    // 4) tin riêng: chỉ phần đã đổi so với lần gửi trước cho chính client đó
    for (const [id, s] of this.subs) {
      const a: AoiChunkWire[] = [];
      for (const [c, sent] of s.chunks) {
        const g = built.get(c);
        if (!g) continue;
        const [L, hL, D, hD] = g;
        const sendL = sent[0] !== hL;
        const sendD = D !== null && sent[1] !== hD;
        if (!sendL && !sendD) continue;
        a.push([c, sendL ? b64(L) : null, sendD ? b64(D!) : null, hL, sendD ? hD : sent[1]]);
        if (sendL) this.stats.layoutBytes += L.length;
        if (sendD) this.stats.dynBytes += D!.length;
        sent[0] = hL;
        if (sendD) sent[1] = hD;
      }
      const u = unsub.get(id) ?? [];
      if (!a.length && !u.length) continue;
      a.sort((x, y) => x[0] - y[0]);
      out.set(id, { se: s.se, a, u });
      this.stats.msgs++;
    }
    return out;
  }
}

/** khung nhìn phủ cả bản đồ (đối chứng "không AOI") */
export const fullView = (sim: FactorySim): AoiView => ({
  x0: 0,
  y0: 0,
  x1: sim.W,
  y1: sim.H,
});
