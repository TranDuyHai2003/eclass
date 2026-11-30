/**
 * Phòng nhà máy AUTHORITATIVE (co-op 2–6) — RESEARCH_ARCH_CODEX.md §2 "Luồng lệnh", §3 "Durability", §8 pha 1.
 * Thuần TypeScript (không ws / fs): máy chủ realtime (realtime/factory.mjs ← sinh từ đây) bọc lớp mạng + lưu đĩa quanh lớp này;
 * test gọi thẳng. Cùng lõi `FactorySim` với Worker của client.
 *
 *  • Người chơi gửi Ý ĐỊNH `{cs, b, c, u?}`: cs = số thứ tự phía client (khử trùng lặp), b = revision client đã thấy, c = lệnh,
 *    u = nghiêm (hoàn tác: chỉ áp khi các ô liên quan chưa ai đổi sau revision b). Máy chủ kiểm hình thức + công cụ của màn + giới hạn
 *    tần suất (số tin và số ô) + hàng đợi hữu hạn, rồi XẾP vào tick kế tiếp (luân phiên giữa người chơi), áp ở tick T bằng lõi.
 *  • Mỗi tick có lệnh → bản ghi `{T, recs}` (seq, ghế, cs, lệnh chính tắc, kết quả, revision) — ghi nhật ký bền vững TRƯỚC khi phát.
 *    Client chạy bản sao tất định: nạp ảnh chụp + áp đúng các lệnh ở đúng tick → cùng trạng thái; digest 64 bit mỗi 2 s để phát hiện lệch.
 *  • Khử trùng lặp: gửi lại cùng cs + cùng nội dung → trả lại đúng biên nhận cũ (kể cả sau khi máy chủ khởi động lại — dựng lại từ
 *    nhật ký); cùng cs khác nội dung → "dup".
 *  • Revision theo ô: mỗi lệnh có hiệu lực tăng `rev` và ghi `cellRev` cho các ô nó chạm → hoàn tác (lệnh bù) kiểm đúng vùng của nó,
 *    không bị từ chối vì một thay đổi ở đầu kia bản đồ.
 *  • Phục hồi: ảnh chụp phòng (gói MNR: siêu dữ liệu phòng + revision theo ô + bảng khử trùng lặp + ảnh chụp lõi) + các dòng nhật ký
 *    sau đó (mỗi dòng có CRC; dòng cuối bị cắt ngang thì dừng ở đó) → phát lại tới tick đã chốt, tăng `epoch`.
 */
import { CHEST_CAP, ITEM_COUNT, KIND, PAIR_MAX, RECIPE, TPS, isPairKind } from "./defs";
import { FactorySim, type CmdError, type CmdResult, type Command } from "./sim";
import { LEVEL_BY_ID, judge, makeSim, measureNow, type LevelSpec, type Measurement, type Verdict } from "./levels";
import { ALL_BY_ID, buildSim, isLevel2, modOf, runContract, validateLayout, type Mode, type RunResult } from "./levels2";
import { layoutCommands } from "./grading";
import { ByteWriter, b64url, canonDecode, canonEncode, crc32, crc32s, decodeState, encodeState, fnv64, simCanon, unb64url } from "./canon";
import { blueprintCommands, decodeBlueprint, rotateBlueprint } from "./blueprint";

export const ROOM = {
  TPS,
  MAX_MEMBERS: 6,
  /** nhịp phát mốc tick khi không có lệnh (4 tick = 200 ms) */
  HEARTBEAT_TICKS: 4,
  /** digest trạng thái mỗi 40 tick (2 s) */
  DIGEST_TICKS: 40,
  /** chi phí ô tối đa áp trong một tick (phần dư chờ tick sau) */
  CELLS_PER_TICK: 2048,
  /** ý định / giây mỗi người (dồn) */
  INTENT_RATE: 20,
  INTENT_BURST: 40,
  /** ô / giây mỗi người (dồn) — blueprint tính theo số ô */
  CELL_RATE: 120,
  CELL_BURST: 2400,
  MAX_PENDING_ACTOR: 64,
  MAX_PENDING_ROOM: 256,
  /** lệnh con tối đa: batch thường / dán blueprint */
  BATCH_MAX: 128,
  BP_MAX: 2000,
  /** biên nhận nhớ lại mỗi người */
  DEDUPE: 256,
  /** lịch sử tick giữ trong RAM để client nối lại bắt kịp không cần ảnh chụp (60 s) */
  HIST_TICKS: 1200,
  /** chụp ảnh phòng mỗi 60 s mô phỏng */
  SNAP_TICKS: 1200,
  /** giữ ghế khi mất kết nối (ms) */
  SEAT_HOLD_MS: 120_000,
} as const;

export type IntentErr = CmdError | "form" | "tool" | "rate" | "queue" | "dup" | "stale" | "bp" | "view";

/** lệnh đã áp ở tick T (một phần tử của bản ghi tick) */
export interface CmdRec {
  /** số thứ tự toàn phòng */
  q: number;
  /** ghế người gửi (màu) */
  s: number;
  /** khoá người gửi (băm, không phải uid) — chỉ máy chủ / nhật ký, không gửi client khác */
  a: string;
  cs: number;
  c: Command;
  ok: boolean;
  e?: string;
  /** số thao tác con đã áp */
  n: number;
  /** revision phòng sau lệnh */
  r: number;
  /** chỉ số lệnh con gây lỗi (batch nguyên tử) */
  at?: number;
}
export interface TickRec {
  T: number;
  recs: CmdRec[];
}
/** biên nhận trả người gửi */
export interface Receipt {
  cs: number;
  ok: boolean;
  e?: string;
  T?: number;
  q?: number;
  r?: number;
  n?: number;
  at?: number;
}
export interface Member {
  slot: number;
  actor: string;
  name: string;
  online: boolean;
  goneAt: number;
  cursor: [number, number] | null;
  cursorDirty: boolean;
  /** mã nối lại (ngẫu nhiên, theo ghế) */
  rk: string;
  ib: { tokens: number; at: number };
  cb: { tokens: number; at: number };
}
interface Queued {
  actor: string;
  cs: number;
  c: Command;
  cells: number;
  strict: boolean;
  base: number;
  key: string;
}

/** mô phỏng mới của màn (giống `SimHost.levelSim` chế độ main) */
export function roomSim(level: string): FactorySim {
  const spec = ALL_BY_ID[level] ?? LEVEL_BY_ID[level];
  if (!spec) throw new Error(`màn lạ: ${level}`);
  return isLevel2(spec) ? buildSim(spec, modOf(spec, "main")) : makeSim(spec);
}
export const roomLevelOk = (level: unknown): level is string => typeof level === "string" && !!(ALL_BY_ID[level] ?? LEVEL_BY_ID[level]);

const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
const isDir = (v: unknown): v is 0 | 1 | 2 | 3 => isInt(v, 0, 3);

/** công cụ của màn → tập loại được đặt (kiểm hình thức lệnh của người chơi) */
function toolSet(spec: LevelSpec): Set<string> {
  return new Set<string>(spec.tools);
}

/**
 * Kiểm + chuẩn hoá MỘT lệnh của người chơi theo màn (không dùng trạng thái): chỉ place / remove / rotate / config / pair / batch,
 * số nguyên trong bản đồ, đúng công cụ + tham số chuẩn của màn (như validateLayout), không khoá, không p2, không "param".
 * Trả lệnh chính tắc (đối tượng mới, chỉ các trường cần) + số ô (chi phí giới hạn tần suất).
 */
export function sanitizeCmd(spec: LevelSpec, W: number, H: number, raw: unknown, depth = 0): { c: Command; cells: number } | { err: IntentErr } {
  if (!raw || typeof raw !== "object") return { err: "form" };
  const o = raw as Record<string, unknown>;
  const rs = spec.ruleset ?? 1;
  const tools = toolSet(spec);
  if (o.k === "batch") {
    if (depth > 0 || !Array.isArray(o.cmds) || !o.cmds.length) return { err: "form" };
    const atomic = o.atomic === true;
    if (o.cmds.length > (atomic ? ROOM.BP_MAX : ROOM.BATCH_MAX)) return { err: "form" };
    const cmds: Command[] = [];
    let cells = 0;
    for (const x of o.cmds) {
      const r = sanitizeCmd(spec, W, H, x, 1);
      if ("err" in r) return r;
      cmds.push(r.c);
      cells += r.cells;
    }
    return { c: atomic ? { k: "batch", atomic: true, cmds } : { k: "batch", cmds }, cells };
  }
  if (!isInt(o.x, 0, W - 1) || !isInt(o.y, 0, H - 1)) return { err: "bounds" };
  const x = o.x;
  const y = o.y;
  switch (o.k) {
    case "remove":
      return { c: { k: "remove", x, y }, cells: 1 };
    case "rotate":
      if (o.dir !== undefined && !isDir(o.dir)) return { err: "form" };
      return { c: o.dir === undefined ? { k: "rotate", x, y } : { k: "rotate", x, y, dir: o.dir as 0 }, cells: 1 };
    case "config": {
      if (rs !== 2) return { err: "ruleset" };
      if (o.p0 !== undefined && !isInt(o.p0, 0, 7)) return { err: "form" };
      // bộ luật 3: ngưỡng cảm biến / van tới 100 000 (lõi kiểm miền thật theo loại)
      if (o.p1 !== undefined && !isInt(o.p1, 0, Math.max(4 * ITEM_COUNT, 100000))) return { err: "form" };
      const c: Command = { k: "config", x, y };
      if (o.p0 !== undefined) c.p0 = o.p0 as number;
      if (o.p1 !== undefined) c.p1 = o.p1 as number;
      return { c, cells: 1 };
    }
    case "pair": {
      if (rs !== 2) return { err: "ruleset" };
      const t = o.kind === KIND.TUNNEL ? "tunnel" : o.kind === KIND.BRIDGE ? "bridge" : "";
      if (!t || !tools.has(t)) return { err: "tool" };
      if (!isDir(o.dir) || !isInt(o.len, 1, PAIR_MAX + 1) || o.locked) return { err: "form" };
      return { c: { k: "pair", x, y, kind: o.kind as never, dir: o.dir, len: o.len }, cells: (o.len as number) + 1 };
    }
    case "place": {
      if (!isDir(o.dir) || !isInt(o.kind, 1, 63) || o.locked || (o.p2 !== undefined && o.p2 !== 0)) return { err: "form" };
      if ((o.p0 !== undefined && !isInt(o.p0, -1e6, 1e6)) || (o.p1 !== undefined && !isInt(o.p1, -1e6, 1e6))) return { err: "form" };
      const kind = o.kind;
      let p0 = (o.p0 as number | undefined) ?? 0;
      const p1 = (o.p1 as number | undefined) ?? 0;
      if (kind === KIND.CHEST && o.p0 === undefined) p0 = CHEST_CAP;
      const c: Command = { k: "place", x, y, kind: kind as never, dir: o.dir };
      if (p0) c.p0 = p0;
      if (p1) c.p1 = p1;
      if (isLevel2(spec)) {
        const bad = validateLayout(spec, [{ ...c, p0, p1 }]);
        if (bad) return { err: bad.startsWith("tool") || bad.startsWith("kind") ? "tool" : "param" };
      } else {
        // bộ luật 1 (màn 1–3, xưởng tự do): băng / bộ chia / lò ép / máy lắp / kho đúng công cụ, tham số mặc định
        const ok =
          (kind === KIND.BELT && tools.has("belt") && !p0 && !p1) ||
          (kind === KIND.SPLIT && tools.has("split") && !p0 && !p1) ||
          (kind === KIND.MACHINE && !p1 && ((p0 === RECIPE.PRESS && tools.has("press")) || (p0 === RECIPE.ASSEMBLE && tools.has("assemble")))) ||
          (kind === KIND.CHEST && tools.has("chest") && p0 === CHEST_CAP && !p1);
        if (!ok) return { err: "tool" };
      }
      if (kind === KIND.CHEST) c.p0 = CHEST_CAP;
      return { c, cells: 1 };
    }
  }
  return { err: "form" };
}

/** các ô mà lệnh chạm (revision theo ô) — trước khi áp, theo trạng thái hiện tại */
export function cmdCells(sim: FactorySim, c: Command, out: number[] = []): number[] {
  if (c.k === "batch") {
    for (const x of c.cmds) cmdCells(sim, x, out);
    return out;
  }
  const a = sim.idx(c.x, c.y);
  if (a < 0) return out;
  out.push(a);
  if (c.k === "pair") {
    for (let j = 1; j <= c.len; j++) {
      const m = sim.nbk(a, c.dir, j);
      if (m >= 0) out.push(m);
    }
    return out;
  }
  const e = sim.cell[sim.at(a)];
  if (e >= 0 && isPairKind(sim.kind[e])) {
    // gỡ / sửa một miệng chạm cả cặp (miệng kia + nhịp giữa)
    const o = sim.p1[e];
    if (o >= 0) out.push(o);
    const entry = sim.p0[e] === 0 ? a : o;
    const ent = sim.cell[sim.at(entry)];
    if (ent >= 0)
      for (let j = 1; j < sim.p2[ent]; j++) {
        const m = sim.nbk(entry, sim.dir[ent], j);
        if (m >= 0) out.push(m);
      }
  }
  return out;
}

/** khoá khử trùng lặp của lệnh chính tắc */
export const cmdKey = (c: Command) => fnv64(new TextEncoder().encode(JSON.stringify(c)));

/** khoá người chơi trong nhật ký: băm uid (không lưu uid thô) */
export const actorKey = (uid: string, salt = "") => fnv64(new TextEncoder().encode(`${salt}:${uid}`)).slice(0, 12);

export interface StepOut {
  T: number;
  rec: TickRec | null;
  /** biên nhận từ chối (không vào lõi): gửi riêng người gửi */
  rejects: { actor: string; rc: Receipt }[];
  /** digest 64 bit của trạng thái sau tick T (mỗi DIGEST_TICKS) */
  digest?: string;
}

export interface RoomInfo {
  key: string;
  level: string;
  code: string;
  epoch: number;
}

export class FactoryRoom {
  sim: FactorySim;
  readonly spec: LevelSpec;
  /** revision phòng: số lệnh đã đổi trạng thái */
  rev = 0;
  /** số thứ tự lệnh đã vào lõi */
  seq = 0;
  /** tăng mỗi lần nạp lại từ đĩa (client cũ phải lấy ảnh chụp mới) */
  epoch = 1;
  /** revision theo ô (thưa: chỉ ô đã có lệnh chạm — bản đồ lớn / lõi theo trang không cấp mảng W × H) */
  cellRev = new Map<number, number>();
  members = new Map<string, Member>();
  /** biên nhận theo người: cs → [biên nhận, khoá nội dung] */
  private dedupe = new Map<string, Map<number, [Receipt, string]>>();
  private queues = new Map<string, Queued[]>();
  private queuedN = 0;
  /** lịch sử tick có lệnh (bắt kịp khi nối lại) */
  hist: TickRec[] = [];
  /** tick chụp ảnh gần nhất */
  snapTick = 0;

  constructor(
    readonly info: Omit<RoomInfo, "epoch">,
    sim?: FactorySim,
  ) {
    const spec = ALL_BY_ID[info.level] ?? LEVEL_BY_ID[info.level];
    if (!spec) throw new Error(`màn lạ: ${info.level}`);
    this.spec = spec;
    this.sim = sim ?? roomSim(info.level);
    if (!sim) this.sim.ensureTopo();
    this.snapTick = this.sim.tick;
  }

  get tick() {
    return this.sim.tick;
  }

  // ───────────── thành viên ─────────────

  /** vào / nối lại: trả ghế (−1 = đầy). Cùng người → cùng ghế (giữ SEAT_HOLD_MS sau khi rớt) */
  join(actor: string, name: string, now: number, rk: string): Member | null {
    this.sweep(now);
    const m = this.members.get(actor);
    if (m) {
      m.online = true;
      m.name = name;
      return m;
    }
    const used = new Set([...this.members.values()].map((x) => x.slot));
    let slot = -1;
    for (let s = 0; s < ROOM.MAX_MEMBERS; s++)
      if (!used.has(s)) {
        slot = s;
        break;
      }
    if (slot < 0) return null;
    const nm: Member = { slot, actor, name, online: true, goneAt: 0, cursor: null, cursorDirty: false, rk, ib: { tokens: ROOM.INTENT_BURST, at: now }, cb: { tokens: ROOM.CELL_BURST, at: now } };
    this.members.set(actor, nm);
    return nm;
  }
  leave(actor: string, now: number) {
    const m = this.members.get(actor);
    if (!m) return;
    m.online = false;
    m.goneAt = now;
    m.cursor = null;
    m.cursorDirty = true;
  }
  /** bỏ ghế người rớt quá hạn (và hàng đợi của họ) */
  sweep(now: number) {
    for (const [a, m] of this.members)
      if (!m.online && now - m.goneAt > ROOM.SEAT_HOLD_MS) {
        this.members.delete(a);
        this.queuedN -= this.queues.get(a)?.length ?? 0;
        this.queues.delete(a);
      }
  }
  onlineCount() {
    let n = 0;
    for (const m of this.members.values()) if (m.online) n++;
    return n;
  }
  setCursor(actor: string, x: unknown, y: unknown) {
    const m = this.members.get(actor);
    if (!m) return;
    const c: [number, number] | null = isInt(x, 0, this.sim.W - 1) && isInt(y, 0, this.sim.H - 1) ? [x, y] : null;
    if ((c === null) === (m.cursor === null) && (!c || (c[0] === m.cursor![0] && c[1] === m.cursor![1]))) return;
    m.cursor = c;
    m.cursorDirty = true;
  }
  /** con trỏ đã đổi: [ghế, x, y] (−1, −1 = ẩn) */
  takeCursors(): [number, number, number][] {
    const out: [number, number, number][] = [];
    for (const m of this.members.values())
      if (m.cursorDirty) {
        m.cursorDirty = false;
        out.push([m.slot, m.cursor?.[0] ?? -1, m.cursor?.[1] ?? -1]);
      }
    return out;
  }

  // ───────────── ý định ─────────────

  private take(b: { tokens: number; at: number }, now: number, rate: number, burst: number, cost: number) {
    b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * rate);
    b.at = now;
    if (b.tokens < cost) return false;
    b.tokens -= cost;
    return true;
  }

  /**
   * Nhận ý định. Trả biên nhận NGAY nếu bị từ chối ở vỏ (hoặc là lần gửi lại đã có biên nhận); null = đã xếp hàng (biên nhận tới cùng
   * bản ghi tick). `msg`: { cs, b, c, u? } — c có thể là { k: "bp", s, x, y, r } (dán bản thiết kế, máy chủ khai triển nguyên tử).
   */
  submit(actor: string, msg: unknown, now: number): Receipt | null {
    const m = this.members.get(actor);
    const o = (msg && typeof msg === "object" ? msg : {}) as Record<string, unknown>;
    const cs = isInt(o.cs, 1, 2 ** 31) ? o.cs : 0;
    if (!cs) return { cs: 0, ok: false, e: "form" };
    if (!m || !m.online) return { cs, ok: false, e: "view" };
    // chuẩn hoá TRƯỚC (thuần, tất định): khoá khử trùng lặp = băm lệnh chính tắc → gửi lại cùng nội dung (kể cả sau khi máy chủ
    // phục hồi từ nhật ký, nơi chỉ còn lệnh chính tắc) nhận lại đúng biên nhận cũ
    let raw: unknown = o.c;
    let err: IntentErr | null = null;
    const bp = raw as Record<string, unknown> | null;
    if (bp && typeof bp === "object" && bp.k === "bp") {
      // dán bản thiết kế: giải mã + xoay ở máy chủ (gói gọn, không vượt 16 KiB), khai triển thành batch NGUYÊN TỬ
      const d = decodeBlueprint(bp.s as string);
      if (!d.ok || !isInt(bp.x, -512, this.sim.W) || !isInt(bp.y, -512, this.sim.H) || !isInt(bp.r, 0, 3)) err = "bp";
      else if (d.bp.ruleset !== (this.spec.ruleset ?? 1)) err = "ruleset";
      else raw = { k: "batch", atomic: true, cmds: blueprintCommands(rotateBlueprint(d.bp, bp.r), bp.x, bp.y) };
    }
    const s = err ? null : sanitizeCmd(this.spec, this.sim.W, this.sim.H, raw);
    if (s && "err" in s) err = s.err;
    const key = s && !("err" in s) ? cmdKey(s.c) : "raw:" + fnv64(new TextEncoder().encode(JSON.stringify(o.c ?? null).slice(0, 64 * 1024)));
    const seen = this.dedupe.get(actor)?.get(cs);
    if (seen) return seen[1] === key ? seen[0] : { cs, ok: false, e: "dup" };
    const q = this.queues.get(actor) ?? [];
    const inQ = q.find((x) => x.cs === cs);
    if (inQ) return inQ.key === key ? null : { cs, ok: false, e: "dup" };
    if (!s || "err" in s) {
      const rc: Receipt = { cs, ok: false, e: err ?? "form" };
      this.remember(actor, cs, rc, key);
      return rc;
    }
    if (!this.take(m.ib, now, ROOM.INTENT_RATE, ROOM.INTENT_BURST, 1)) return { cs, ok: false, e: "rate" };
    if (q.length >= ROOM.MAX_PENDING_ACTOR || this.queuedN >= ROOM.MAX_PENDING_ROOM) return { cs, ok: false, e: "queue" };
    if (!this.take(m.cb, now, ROOM.CELL_RATE, ROOM.CELL_BURST, s.cells)) return { cs, ok: false, e: "rate" };
    const base = isInt(o.b, 0, 2 ** 31) ? o.b : 0;
    q.push({ actor, cs, c: s.c, cells: s.cells, strict: o.u === 1 || o.u === true, base, key });
    this.queues.set(actor, q);
    this.queuedN++;
    return null;
  }

  private remember(actor: string, cs: number, rc: Receipt, key: string) {
    let d = this.dedupe.get(actor);
    if (!d) this.dedupe.set(actor, (d = new Map()));
    d.set(cs, [rc, key]);
    if (d.size > ROOM.DEDUPE) d.delete(d.keys().next().value as number);
  }

  /** chạy MỘT tick: chọn ý định luân phiên theo ghế, kiểm revision (lệnh nghiêm), áp bằng lõi, ghi bản ghi */
  step(): StepOut {
    const T = this.sim.tick + 1;
    const rejects: { actor: string; rc: Receipt }[] = [];
    const picked: Queued[] = [];
    let budget = ROOM.CELLS_PER_TICK;
    if (this.queuedN) {
      const order = [...this.members.values()].sort((a, b) => a.slot - b.slot).map((m) => m.actor);
      let more = true;
      while (more && budget > 0) {
        more = false;
        for (const a of order) {
          const q = this.queues.get(a);
          if (!q?.length) continue;
          if (q[0].cells > budget && picked.length) continue;
          const x = q.shift()!;
          this.queuedN--;
          budget -= x.cells;
          picked.push(x);
          if (q.length) more = true;
        }
      }
    }
    // lệnh nghiêm: các ô chạm phải chưa đổi sau revision b (kể cả bởi lệnh trước trong cùng tick)
    const claimed = new Set<number>();
    const enter: { x: Queued; cells: number[] }[] = [];
    for (const x of picked) {
      const cells = cmdCells(this.sim, x.c);
      if (x.strict && cells.some((c) => (this.cellRev.get(c) ?? 0) > x.base || claimed.has(c))) {
        const rc: Receipt = { cs: x.cs, ok: false, e: "stale" };
        this.remember(x.actor, x.cs, rc, x.key);
        rejects.push({ actor: x.actor, rc });
        continue;
      }
      for (const c of cells) claimed.add(c);
      enter.push({ x, cells });
      this.sim.enqueue(x.c);
    }
    this.sim.step();
    let rec: TickRec | null = null;
    if (enter.length) {
      const res = this.sim.lastResults;
      rec = { T, recs: [] };
      enter.forEach(({ x, cells }, i) => {
        const r: CmdResult = res[i] ?? { ok: false, applied: 0, err: "param" };
        rec!.recs.push(this.record(x.actor, x.cs, x.c, r, cells, x.key));
      });
      this.pushHist(rec);
    }
    return { T, rec, rejects, digest: T % ROOM.DIGEST_TICKS === 0 ? this.digest() : undefined };
  }

  /** ghi một lệnh đã vào lõi: seq, revision, revision theo ô, biên nhận */
  private record(actor: string, cs: number, c: Command, r: CmdResult, cells: number[], key: string): CmdRec {
    const q = ++this.seq;
    if (r.applied > 0) {
      this.rev++;
      for (const x of cells) this.cellRev.set(x, this.rev);
    }
    const slot = this.members.get(actor)?.slot ?? -1;
    const rc: CmdRec = { q, s: slot, a: actor, cs, c, ok: r.ok, n: r.applied, r: this.rev };
    if (r.err) rc.e = r.err;
    if (r.at !== undefined) rc.at = r.at;
    this.remember(actor, cs, { cs, ok: r.ok, e: r.err, T: this.sim.tick, q, r: this.rev, n: r.applied, at: r.at }, key);
    return rc;
  }

  private pushHist(rec: TickRec) {
    this.hist.push(rec);
    const lo = this.sim.tick - ROOM.HIST_TICKS;
    while (this.hist.length && this.hist[0].T < lo) this.hist.shift();
  }

  /** bản ghi tick sau `T` nếu lịch sử còn đủ (nối lại); null = phải gửi ảnh chụp */
  since(T: number): TickRec[] | null {
    if (T > this.sim.tick || T < this.sim.tick - ROOM.HIST_TICKS) return null;
    return this.hist.filter((r) => r.T > T);
  }

  digest(): string {
    return fnv64(simCanon(this.sim));
  }

  /** gói ảnh chụp lõi (gửi người vào giữa chừng) */
  stateBytes(): Uint8Array {
    return encodeState(this.sim, { level: this.info.level, T: this.sim.tick, rev: this.rev, epoch: this.epoch });
  }

  /** bố cục hiện hành (chấm lạnh) */
  layout(): Command[] {
    return layoutCommands(this.sim);
  }

  // ───────────── lưu / phục hồi ─────────────

  /** ảnh chụp PHÒNG: MNR1 · meta (chính tắc) · gói trạng thái lõi · CRC32 */
  roomBytes(): Uint8Array {
    const cr: number[] = [];
    for (const [c, v] of [...this.cellRev].sort((a, b) => a[0] - b[0])) if (v) cr.push(c, v);
    const dd: [string, number, Receipt, string][] = [];
    for (const [a, m] of this.dedupe) for (const [cs, [rc, key]] of m) dd.push([a, cs, rc, key]);
    const meta = canonEncode({ v: 1, key: this.info.key, level: this.info.level, code: this.info.code, rev: this.rev, seq: this.seq, epoch: this.epoch, cellRev: cr, dedupe: dd.map(([a, cs, rc, key]) => [a, cs, JSON.stringify(rc), key]) });
    const st = this.stateBytes();
    const w = new ByteWriter(meta.length + st.length + 16);
    for (const b of [0x4d, 0x4e, 0x52, 0x31]) w.byte(b);
    w.uv(meta.length);
    w.bytes(meta);
    w.uv(st.length);
    w.bytes(st);
    w.u32(crc32(w.buf, 0, w.n));
    this.snapTick = this.sim.tick;
    return w.out();
  }

  /** dựng lại phòng từ ảnh chụp phòng (ném lỗi nếu hỏng) */
  static fromRoomBytes(b: Uint8Array): FactoryRoom {
    if (b.length < 12 || b[0] !== 0x4d || b[1] !== 0x4e || b[2] !== 0x52 || b[3] !== 0x31) throw new Error("room: sai magic");
    const want = (b[b.length - 4] | (b[b.length - 3] << 8) | (b[b.length - 2] << 16) | (b[b.length - 1] << 24)) >>> 0;
    if (crc32(b, 0, b.length - 4) !== want) throw new Error("room: sai CRC");
    let i = 4;
    const uv = () => {
      let v = 0;
      let m = 1;
      for (let k = 0; k < 6; k++) {
        const c = b[i++];
        v += (c & 127) * m;
        if (!(c & 128)) return v;
        m *= 128;
      }
      throw new Error("room: varint");
    };
    const ml = uv();
    const meta = canonDecode(b, {}, i, i + ml) as Record<string, unknown>;
    i += ml;
    const sl = uv();
    const st = decodeState(b.subarray(i, i + sl));
    const sim = FactorySim.fromSnapshot(st.snap);
    const room = new FactoryRoom({ key: String(meta.key), level: String(meta.level), code: String(meta.code ?? "") }, sim);
    room.rev = Number(meta.rev) || 0;
    room.seq = Number(meta.seq) || 0;
    room.epoch = Number(meta.epoch) || 1;
    const cr = (meta.cellRev as number[]) ?? [];
    for (let k = 0; k + 1 < cr.length; k += 2) if (cr[k] >= 0 && cr[k] < sim.N) room.cellRev.set(cr[k], cr[k + 1]);
    for (const row of (meta.dedupe as [string, number, string, string][]) ?? []) room.remember(row[0], row[1], JSON.parse(row[2]) as Receipt, row[3]);
    room.snapTick = sim.tick;
    return room;
  }

  /** áp lại một bản ghi tick khi phục hồi (chạy tới T − 1, áp lệnh, kiểm kết quả trùng nhật ký) */
  replay(rec: TickRec) {
    if (rec.T <= this.sim.tick) throw new Error(`replay: tick ${rec.T} ≤ ${this.sim.tick}`);
    while (this.sim.tick < rec.T - 1) this.sim.step();
    for (const r of rec.recs) this.sim.enqueue(r.c);
    this.sim.step();
    const res = this.sim.lastResults;
    rec.recs.forEach((r, i) => {
      const got = res[i];
      if (!got || got.ok !== r.ok || got.applied !== r.n) throw new Error(`replay: lệch kết quả ở tick ${rec.T} seq ${r.q}`);
      this.seq = Math.max(this.seq, r.q);
      if (r.n > 0) this.rev = Math.max(this.rev, r.r);
      this.remember(r.a, r.cs, { cs: r.cs, ok: r.ok, e: r.e, T: rec.T, q: r.q, r: r.r, n: r.n, at: r.at }, cmdKey(r.c));
    });
    this.pushHist(rec);
  }
  /** chạy không lệnh tới tick T (mốc đã chốt trong nhật ký) */
  advanceTo(T: number) {
    while (this.sim.tick < T) this.sim.step();
  }
}

/**
 * Revision theo ô khi phục hồi: cần các ô của lệnh TRƯỚC khi áp — tính lại bằng cách gọi cmdCells trên trạng thái trước tick.
 * (FactoryRoom.replay áp cả tick một lượt; hàm này dùng cho phục hồi chính xác: tính ô trước khi enqueue.)
 */
export function replayTick(room: FactoryRoom, rec: TickRec) {
  if (rec.T <= room.sim.tick) throw new Error(`replay: tick ${rec.T} ≤ ${room.sim.tick}`);
  while (room.sim.tick < rec.T - 1) room.sim.step();
  // ô của từng lệnh theo trạng thái ĐẦU tick (giống lúc chạy thật: cmdCells trước khi enqueue cả tick)
  const cells = rec.recs.map((r) => cmdCells(room.sim, r.c));
  room.replay(rec);
  rec.recs.forEach((r, i) => {
    if (r.n > 0) for (const c of cells[i]) room.cellRev.set(c, r.r);
  });
}

// ───────────── nhật ký (dòng văn bản có CRC) ─────────────

/** dòng nhật ký: "<crc32 hex 8>\t<json>" — json = { T, recs } (tick có lệnh) | { W: T } (mốc) | { E: epoch } */
export function logLine(o: unknown): string {
  const j = JSON.stringify(o);
  return `${crc32s(j).toString(16).padStart(8, "0")}\t${j}\n`;
}
/** đọc các dòng nhật ký hợp lệ; dừng ở dòng hỏng đầu tiên (cắt ngang khi sập) — trả số byte hợp lệ để cắt bỏ phần đuôi */
export function parseLog(text: string): { items: Record<string, unknown>[]; validBytes: number; torn: boolean } {
  const items: Record<string, unknown>[] = [];
  let pos = 0;
  const enc = new TextEncoder();
  let bytes = 0;
  while (pos < text.length) {
    const nl = text.indexOf("\n", pos);
    if (nl < 0) return { items, validBytes: bytes, torn: true };
    const line = text.slice(pos, nl);
    const tab = line.indexOf("\t");
    const j = tab === 8 ? line.slice(9) : "";
    if (!j || crc32s(j).toString(16).padStart(8, "0") !== line.slice(0, 8)) return { items, validBytes: bytes, torn: true };
    try {
      items.push(JSON.parse(j) as Record<string, unknown>);
    } catch {
      return { items, validBytes: bytes, torn: true };
    }
    bytes += enc.encode(line).length + 1;
    pos = nl + 1;
  }
  return { items, validBytes: bytes, torn: false };
}

/** phục hồi phòng: ảnh chụp phòng + các dòng nhật ký sau nó → phòng ở tick đã chốt cuối cùng, epoch + 1 */
export function recoverRoom(snap: Uint8Array, log: Record<string, unknown>[]): FactoryRoom {
  const room = FactoryRoom.fromRoomBytes(snap);
  let wm = room.sim.tick;
  let epoch = room.epoch;
  for (const it of log) {
    if (typeof it.E === "number") epoch = Math.max(epoch, it.E);
    else if (typeof it.W === "number") wm = Math.max(wm, it.W);
    else if (typeof it.T === "number" && Array.isArray(it.recs)) {
      if (it.T <= room.sim.tick) continue;
      replayTick(room, it as unknown as TickRec);
      wm = Math.max(wm, it.T);
    }
  }
  room.advanceTo(wm);
  room.epoch = epoch + 1;
  return room;
}

// ───────────── chấm chính thức (máy chủ) ─────────────

export type GradeOut =
  | { rs: 2; mode: Mode; res: RunResult }
  | { rs: 1; mode: Mode; m: Measurement; v: Verdict; err?: string; dropped: number };

/** chấm LẠNH bố cục trên bản đồ màn (cùng grading.ts / levels.ts với client) — kết quả "chính thức" */
export function gradeLayout(level: string, mode: Mode, layout: Command[]): GradeOut | null {
  const spec = ALL_BY_ID[level] ?? LEVEL_BY_ID[level];
  if (!spec || !spec.n) return null;
  if (isLevel2(spec)) return { rs: 2, mode, res: runContract(spec, layout, mode) };
  // bộ luật 1 (màn 1–3): dựng màn, đặt bố cục (kiểm như phòng), biến thể = lệnh param của màn, đo khởi động + cửa sổ
  const sim = makeSim(spec);
  let dropped = 0;
  let belts = 0;
  for (const c of layout) {
    const s = sanitizeCmd(spec, sim.W, sim.H, c);
    if ("err" in s || s.c.k === "batch") {
      dropped++;
      continue;
    }
    // băng MỚI (ô đang trống — không tính băng dựng sẵn được xoay) cho tiêu chí sao 3 của màn 1
    const fresh = s.c.k === "place" && s.c.kind === KIND.BELT && sim.entAt(s.c.x, s.c.y) < 0;
    if (!sim.setup(s.c).ok) {
      dropped++;
      continue;
    }
    if (fresh) belts++;
  }
  const variant = mode === "variant" && !!spec.variant;
  if (variant) for (const c of spec.variant!.cmds) sim.setup(c);
  const m = measureNow(sim, spec.warm, spec.win);
  return { rs: 1, mode: variant ? "variant" : "main", m, v: judge(spec, m, { variant, newBelts: belts }), dropped };
}

/** bố cục gửi kèm yêu cầu chấm của người chơi solo: chuỗi bản thiết kế + gốc */
export function layoutFromBlueprint(s: unknown, x: unknown, y: unknown): Command[] | null {
  const d = decodeBlueprint(s as string);
  if (!d.ok || !isInt(x, 0, 4095) || !isInt(y, 0, 4095)) return null;
  return blueprintCommands(d.bp, x, y);
}

// ───────────── tiện ích dây (base64 của ảnh chụp) ─────────────
export const stateToWire = (b: Uint8Array) => b64url(b);
export const stateFromWire = (s: unknown): Uint8Array | null => (typeof s === "string" && s.length < 8 * 1024 * 1024 ? unb64url(s) : null);
