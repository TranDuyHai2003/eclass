/**
 * Biểu diễn CHÍNH TẮC của trạng thái mô phỏng + băm mạnh (RESEARCH_ARCH_CODEX.md §2 "Hash, desync và phục hồi", §5, §7).
 *
 *  • `canonEncode(v)`: mã hoá nhị phân tất định cho giá trị kiểu JSON (null / bool / số / chuỗi / mảng / đối tượng). Đối tượng xếp
 *    khoá theo thứ tự mã UTF-16; số nguyên an toàn (|n| < 2⁵²) = zigzag LEB128, còn lại float64 LE (NaN chính tắc, −0 → 0); mảng toàn
 *    số nguyên dùng thẻ riêng (không thẻ từng phần tử). Thứ tự + độ dài rõ ràng → hai trạng thái khác nhau cho hai chuỗi byte khác nhau.
 *  • `canonDecode(bytes)`: giải mã có giới hạn (độ sâu, độ dài, tổng phần tử) — không cấp phát theo số đọc từ dữ liệu bậy.
 *  • `fnv64(bytes)`: FNV-1a 64 bit (hai nửa 32 bit, không BigInt) → 16 ký tự hex. Dùng làm digest chẩn đoán trên byte chính tắc
 *    (băm FNV-1a 32 bit của `sim.hash()` giữ nguyên cho fixture vàng bộ luật 1).
 *  • `crc32(bytes)`: phát hiện lỗi nhập / dòng nhật ký bị cắt ngang.
 *  • `simCanon(sim)` = mã hoá ảnh chụp đầy đủ (`sim.snapshot()` — gồm `locked`, `free`, giới hạn, lịch, kịch bản…: mọi thứ ảnh hưởng
 *    tới diễn tiến về sau) → `simDigest(sim)` (64 bit) phân biệt hai trạng thái mà băm 32 bit cũ coi là một (vd. chỉ khác `locked`).
 *  • `encodeState / decodeState`: gói ảnh chụp nhị phân có magic "MNS", phiên bản, CRC — dùng cho máy chủ phòng (đĩa + gửi người
 *    vào giữa chừng) và bản lưu IndexedDB.
 * Thuần TypeScript, không phụ thuộc DOM / Node (TextEncoder có sẵn ở cả hai) — sinh sang realtime/factory.mjs.
 */
import { FactorySim, type SimOptions, type Snapshot } from "./sim";

const T_NULL = 0;
const T_FALSE = 1;
const T_TRUE = 2;
const T_INT = 3;
const T_F64 = 4;
const T_STR = 5;
const T_ARR = 6;
const T_OBJ = 7;
const T_IARR = 8;
const INT_LIM = 2 ** 52;

/** bộ đệm ghi tăng dần (tái dùng mảng, nhân đôi khi đầy) */
export class ByteWriter {
  buf: Uint8Array;
  n = 0;
  private f64 = new Float64Array(1);
  private f64b = new Uint8Array(this.f64.buffer);
  constructor(cap = 1024) {
    this.buf = new Uint8Array(cap);
  }
  private need(k: number) {
    if (this.n + k <= this.buf.length) return;
    let c = this.buf.length * 2;
    while (c < this.n + k) c *= 2;
    const b = new Uint8Array(c);
    b.set(this.buf.subarray(0, this.n));
    this.buf = b;
  }
  byte(v: number) {
    this.need(1);
    this.buf[this.n++] = v & 0xff;
  }
  bytes(b: Uint8Array) {
    this.need(b.length);
    this.buf.set(b, this.n);
    this.n += b.length;
  }
  /** số nguyên không âm < 2⁵³ (LEB128) */
  uv(v: number) {
    this.need(8);
    while (v >= 128) {
      this.buf[this.n++] = (v % 128) | 128;
      v = Math.floor(v / 128);
    }
    this.buf[this.n++] = v;
  }
  /** số nguyên có dấu (zigzag) |v| < 2⁵² */
  sv(v: number) {
    this.uv(v < 0 ? -2 * v - 1 : 2 * v);
  }
  f(v: number) {
    this.need(8);
    if (Number.isNaN(v)) {
      // NaN chính tắc (không phụ thuộc payload của máy)
      this.buf.set([0, 0, 0, 0, 0, 0, 0xf8, 0x7f], this.n);
    } else {
      this.f64[0] = v;
      // little-endian cố định: đảo nếu máy big-endian
      if (BIG_ENDIAN) for (let i = 0; i < 8; i++) this.buf[this.n + i] = this.f64b[7 - i];
      else this.buf.set(this.f64b, this.n);
    }
    this.n += 8;
  }
  u32(v: number) {
    this.need(4);
    this.buf[this.n++] = v & 0xff;
    this.buf[this.n++] = (v >>> 8) & 0xff;
    this.buf[this.n++] = (v >>> 16) & 0xff;
    this.buf[this.n++] = (v >>> 24) & 0xff;
  }
  str(s: string) {
    const b = utf8(s);
    this.uv(b.length);
    this.bytes(b);
  }
  out(): Uint8Array {
    return this.buf.slice(0, this.n);
  }
}
const BIG_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 0;
const isIntNum = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && Math.abs(v) < INT_LIM;

let enc: { encode(s: string): Uint8Array } | null = null;
let dec: { decode(b: Uint8Array): string } | null = null;
function utf8(s: string): Uint8Array {
  enc ??= new TextEncoder();
  return enc.encode(s);
}
function unutf8(b: Uint8Array): string {
  dec ??= new TextDecoder("utf-8", { fatal: true }) as unknown as { decode(b: Uint8Array): string };
  return dec.decode(b);
}

/** khoá đối tượng theo thứ tự chính tắc (mã UTF-16, giống Array.sort mặc định — không phụ thuộc locale) */
const keysOf = (o: Record<string, unknown>) =>
  Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort();

function encodeInto(w: ByteWriter, v: unknown, depth: number) {
  if (depth > 64) throw new Error("canon: quá sâu");
  if (v === null || v === undefined) return w.byte(T_NULL);
  if (v === false) return w.byte(T_FALSE);
  if (v === true) return w.byte(T_TRUE);
  if (typeof v === "number") {
    if (isIntNum(v)) {
      w.byte(T_INT);
      return w.sv(v === 0 ? 0 : v);
    }
    w.byte(T_F64);
    return w.f(v);
  }
  if (typeof v === "string") {
    w.byte(T_STR);
    return w.str(v);
  }
  if (Array.isArray(v) || ArrayBuffer.isView(v)) {
    const a = v as ArrayLike<unknown>;
    let allInt = true;
    for (let i = 0; i < a.length; i++)
      if (!isIntNum(a[i])) {
        allInt = false;
        break;
      }
    if (allInt) {
      w.byte(T_IARR);
      w.uv(a.length);
      for (let i = 0; i < a.length; i++) w.sv((a[i] as number) || 0);
      return;
    }
    w.byte(T_ARR);
    w.uv(a.length);
    for (let i = 0; i < a.length; i++) encodeInto(w, a[i], depth + 1);
    return;
  }
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    const ks = keysOf(o);
    w.byte(T_OBJ);
    w.uv(ks.length);
    for (const k of ks) {
      w.str(k);
      encodeInto(w, o[k], depth + 1);
    }
    return;
  }
  throw new Error(`canon: kiểu ${typeof v} không mã hoá được`);
}

/** mã hoá chính tắc một giá trị kiểu JSON */
export function canonEncode(v: unknown, w = new ByteWriter()): Uint8Array {
  encodeInto(w, v, 0);
  return w.out();
}

/** giới hạn giải mã (chống dữ liệu bậy làm cấp phát lớn) */
export interface DecodeLimits {
  /** tổng số phần tử / khoá tối đa */
  maxItems: number;
  maxDepth: number;
  maxStr: number;
}
const DEF_LIMITS: DecodeLimits = { maxItems: 8_000_000, maxDepth: 64, maxStr: 1 << 20 };

class Reader {
  i = 0;
  items = 0;
  private f64 = new Float64Array(1);
  private f64b = new Uint8Array(this.f64.buffer);
  constructor(
    readonly b: Uint8Array,
    readonly end: number,
    readonly lim: DecodeLimits,
  ) {}
  fail(why: string): never {
    throw new Error(`canon: ${why} @${this.i}`);
  }
  byte() {
    if (this.i >= this.end) this.fail("hết dữ liệu");
    return this.b[this.i++];
  }
  uv() {
    let v = 0;
    let m = 1;
    for (let k = 0; k < 8; k++) {
      const c = this.byte();
      v += (c & 127) * m;
      if (!(c & 128)) return v;
      m *= 128;
    }
    return this.fail("varint quá dài");
  }
  sv() {
    const u = this.uv();
    return u % 2 ? -(u + 1) / 2 : u / 2;
  }
  f() {
    if (this.i + 8 > this.end) this.fail("hết dữ liệu");
    if (BIG_ENDIAN) for (let k = 0; k < 8; k++) this.f64b[k] = this.b[this.i + 7 - k];
    else for (let k = 0; k < 8; k++) this.f64b[k] = this.b[this.i + k];
    this.i += 8;
    return this.f64[0];
  }
  count() {
    const n = this.uv();
    this.items += n;
    if (this.items > this.lim.maxItems || n > this.end - this.i + 1) this.fail("quá nhiều phần tử");
    return n;
  }
  str() {
    const n = this.uv();
    if (n > this.lim.maxStr || this.i + n > this.end) this.fail("chuỗi quá dài");
    const s = unutf8(this.b.subarray(this.i, this.i + n));
    this.i += n;
    return s;
  }
  val(depth: number): unknown {
    if (depth > this.lim.maxDepth) this.fail("quá sâu");
    const t = this.byte();
    switch (t) {
      case T_NULL:
        return null;
      case T_FALSE:
        return false;
      case T_TRUE:
        return true;
      case T_INT:
        return this.sv();
      case T_F64:
        return this.f();
      case T_STR:
        return this.str();
      case T_IARR: {
        const n = this.count();
        const a = new Array<number>(n);
        for (let k = 0; k < n; k++) a[k] = this.sv();
        return a;
      }
      case T_ARR: {
        const n = this.count();
        const a = new Array<unknown>(n);
        for (let k = 0; k < n; k++) a[k] = this.val(depth + 1);
        return a;
      }
      case T_OBJ: {
        const n = this.count();
        const o: Record<string, unknown> = {};
        let prev: string | null = null;
        for (let k = 0; k < n; k++) {
          const key = this.str();
          // khoá phải tăng dần nghiêm ngặt (biểu diễn chính tắc duy nhất; chặn __proto__ trùng / lặp)
          if (prev !== null && !(key > prev)) this.fail("khoá không chính tắc");
          if (key === "__proto__") this.fail("khoá cấm");
          prev = key;
          o[key] = this.val(depth + 1);
        }
        return o;
      }
    }
    return this.fail(`thẻ lạ ${t}`);
  }
}

/** giải mã chính tắc (ném lỗi nếu dữ liệu hỏng / vượt giới hạn / thừa byte) */
export function canonDecode(b: Uint8Array, lim: Partial<DecodeLimits> = {}, start = 0, end = b.length): unknown {
  const r = new Reader(b, end, { ...DEF_LIMITS, ...lim });
  r.i = start;
  const v = r.val(0);
  if (r.i !== end) r.fail("thừa byte");
  return v;
}

// ───────────── băm / kiểm tổng ─────────────

/** FNV-1a 64 bit trên byte → 16 ký tự hex (hi‖lo). Phép nhân với số nguyên tố 0x100000001b3 = 2⁴⁰ + 0x1b3 tách hai nửa 32 bit. */
export function fnv64(b: Uint8Array, hi = 0xcbf29ce4, lo = 0x84222325): string {
  for (let i = 0; i < b.length; i++) {
    lo ^= b[i];
    lo >>>= 0;
    const p = lo * 0x1b3;
    const plo = p >>> 0;
    const carry = Math.floor(p / 4294967296);
    hi = (Math.imul(hi, 0x1b3) + carry + (lo << 8)) >>> 0;
    lo = plo;
  }
  return hex8(hi) + hex8(lo);
}
const hex8 = (v: number) => (v >>> 0).toString(16).padStart(8, "0");

let CRC_T: Int32Array | null = null;
/** CRC-32 (IEEE, như zlib) */
export function crc32(b: Uint8Array, start = 0, end = b.length): number {
  if (!CRC_T) {
    CRC_T = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_T[n] = c;
    }
  }
  let c = -1;
  for (let i = start; i < end; i++) c = CRC_T[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
/** CRC-32 của chuỗi (UTF-8) — dòng nhật ký */
export const crc32s = (s: string) => crc32(utf8(s));

// ───────────── base64url (không phụ thuộc Buffer / atob) ─────────────

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
let B64R: Int16Array | null = null;
export function b64url(b: Uint8Array): string {
  let s = "";
  let i = 0;
  for (; i + 2 < b.length; i += 3) {
    const v = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
    s += B64[v >> 18] + B64[(v >> 12) & 63] + B64[(v >> 6) & 63] + B64[v & 63];
  }
  if (i < b.length) {
    const v = (b[i] << 16) | ((b[i + 1] ?? 0) << 8);
    s += B64[v >> 18] + B64[(v >> 12) & 63];
    if (i + 1 < b.length) s += B64[(v >> 6) & 63];
  }
  return s;
}
/** giải base64url (cho phép cả '+' '/' và '=' của base64 thường); null nếu có ký tự lạ */
export function unb64url(s: string): Uint8Array | null {
  if (!B64R) {
    B64R = new Int16Array(128).fill(-1);
    for (let i = 0; i < 64; i++) B64R[B64.charCodeAt(i)] = i;
    B64R["+".charCodeAt(0)] = 62;
    B64R["/".charCodeAt(0)] = 63;
  }
  s = s.replace(/=+$/, "");
  if (s.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let o = 0;
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const v = c < 128 ? B64R[c] : -1;
    if (v < 0) return null;
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
    }
  }
  return out.subarray(0, o);
}

// ───────────── trạng thái mô phỏng ─────────────

/** byte chính tắc của toàn bộ trạng thái (gọi ở ranh giới tick) */
export function simCanon(sim: FactorySim): Uint8Array {
  return canonEncode(sim.snapshot());
}
/** digest chẩn đoán 64 bit của trạng thái (so bản sao ↔ máy chủ, phát hiện lệch) */
export function simDigest(sim: FactorySim): string {
  return fnv64(simCanon(sim));
}

/** magic "MNS" + phiên bản định dạng ảnh chụp nhị phân */
export const STATE_MAGIC = [0x4d, 0x4e, 0x53];
export const STATE_VERSION = 1;
/** siêu dữ liệu đi kèm ảnh chụp (phòng: tick, revision, seq, epoch, màn) */
export type StateMeta = Record<string, string | number | boolean | null>;

/** gói nhị phân: MNS · v · độ dài meta · meta (chính tắc) · ảnh chụp (chính tắc) · CRC32 LE của mọi byte trước */
export function encodeState(sim: FactorySim, meta: StateMeta = {}): Uint8Array {
  return encodeSnapshot(sim.snapshot(), meta);
}
export function encodeSnapshot(snap: Snapshot, meta: StateMeta = {}): Uint8Array {
  const w = new ByteWriter(4096);
  for (const m of STATE_MAGIC) w.byte(m);
  w.byte(STATE_VERSION);
  const mb = canonEncode(meta);
  w.uv(mb.length);
  w.bytes(mb);
  canonEncode(snap, w);
  w.u32(crc32(w.buf, 0, w.n));
  return w.out();
}
export interface DecodedState {
  meta: StateMeta;
  snap: Snapshot;
  /** digest 64 bit của phần ảnh chụp (khớp `simDigest` của mô phỏng nạp từ nó) */
  digest: string;
}
/** giải gói ảnh chụp: kiểm magic, phiên bản, CRC, cấu trúc tối thiểu — lỗi thì ném */
export function decodeState(b: Uint8Array): DecodedState {
  if (b.length < 9 || b[0] !== STATE_MAGIC[0] || b[1] !== STATE_MAGIC[1] || b[2] !== STATE_MAGIC[2]) throw new Error("state: sai magic");
  if (b[3] !== STATE_VERSION) throw new Error(`state: phiên bản ${b[3]} chưa hỗ trợ`);
  const want = (b[b.length - 4] | (b[b.length - 3] << 8) | (b[b.length - 2] << 16) | (b[b.length - 1] << 24)) >>> 0;
  if (crc32(b, 0, b.length - 4) !== want) throw new Error("state: sai CRC");
  const r = new Reader(b, b.length - 4, DEF_LIMITS);
  r.i = 4;
  const ml = r.uv();
  const meta = canonDecode(b, {}, r.i, r.i + ml) as StateMeta;
  const s0 = r.i + ml;
  const snap = canonDecode(b, {}, s0, b.length - 4) as Snapshot;
  if (!snap || typeof snap !== "object" || (snap.v !== 1 && snap.v !== 2) || !Number.isInteger(snap.W) || !Number.isInteger(snap.H)) throw new Error("state: ảnh chụp hỏng");
  // lưới theo trang (B2): không mang mảng địa hình W × H, chỉ sổ sửa `paged.terr`
  const pagedOk = !!snap.paged && snap.land?.length === 0 && Array.isArray(snap.paged.terr);
  if (snap.W < 1 || snap.H < 1 || snap.W * snap.H > 4096 * 4096 || !Array.isArray(snap.land) || (!pagedOk && snap.land.length !== snap.W * snap.H)) throw new Error("state: kích thước hỏng");
  return { meta: meta && typeof meta === "object" ? meta : {}, snap, digest: fnv64(b.subarray(s0, b.length - 4)) };
}
/** dựng mô phỏng từ gói ảnh chụp */
export function simFromState(b: Uint8Array, opts: SimOptions = {}): { sim: FactorySim; meta: StateMeta; digest: string } {
  const d = decodeState(b);
  return { sim: FactorySim.fromSnapshot(d.snap, opts), meta: d.meta, digest: d.digest };
}
