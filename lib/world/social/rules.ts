/**
 * Bạn bè · online · nhắn riêng — LUẬT THUẦN dùng chung client / server (KHÔNG import gì ngoài thư mục này).
 * realtime/social.mjs được SINH từ lib/world/social/*.ts (scripts/gen-realtime.mjs) → server và test dùng cùng một mã.
 * Thiết kế: docs/ai-reviews/coop-chat/PLAN.md mục "Bạn bè · online · nhắn riêng".
 *
 *  • Định danh: server chỉ tin uid trong VÉ đăng nhập (HMAC); người khác chỉ thấy "khoá bạn" k = HMAC(uid) 12 ký tự (không lộ uid).
 *  • Kiểm thông điệp: từng loại tin có schema riêng; khung tin xã hội ≤ 2 KB; trường lạ bị bỏ qua (không bao giờ đọc uid từ tin).
 *  • Hạn mức: thùng token cho nhịp ngắn (nhắn ≤ 1 tin / s dồn 5; "who" ≤ 1 / 3 s; mọi tin xã hội ≤ 10 / s dồn 20 mỗi kết nối) +
 *    cửa sổ trượt cho hạn mức dài (lời mời ≤ 10 / giờ và ≤ 30 / ngày; nhắn ≤ 300 / ngày; huỷ / chặn / bỏ chặn ≤ 30 / giờ).
 *  • Trần: 100 bạn, 50 lời mời chờ (mỗi chiều), 500 người bị chặn; nhắn riêng 300 ký tự (sau lọc), lịch sử 200 tin / cặp, 30 ngày.
 */

export const SOCIAL = {
  /** khung tin xã hội tối đa (byte JSON) */
  FRAME_MAX: 2048,
  MAX_FRIENDS: 100,
  /** lời mời đang chờ: mỗi người nhận / gửi tối đa */
  MAX_PENDING: 50,
  MAX_BLOCKS: 500,
  /** nhắn riêng: số ký tự tối đa sau khi lọc */
  DM_LEN: 300,
  /** chữ thô tối đa client được gửi (trước lọc) */
  DM_RAW: 1200,
  /** lịch sử nhắn riêng: mỗi cặp giữ tối đa */
  DM_KEEP: 200,
  /** xoá tin cũ hơn (ms) */
  DM_TTL_MS: 30 * 24 * 3600 * 1000,
  /** lời mời cũ hơn (ms) → xoá */
  INVITE_TTL_MS: 30 * 24 * 3600 * 1000,
  /** một trang lịch sử nhắn */
  DM_PAGE: 30,
  /** "Đang online": số người mỗi trang */
  WHO_PAGE: 30,
  /** "Đang online": tính lại tối đa mỗi (ms) */
  WHO_CACHE_MS: 3000,
  /** gộp báo trạng thái online cho bạn bè (ms) */
  PRES_DEBOUNCE_MS: 1500,
  /** "đã gặp" (cùng tổ đội) nhớ trong (ms) — cho phép gửi lời mời sau khi rời tổ */
  MET_MS: 24 * 3600 * 1000,
  /** cùng nội dung nhắn trong (ms) → bỏ */
  DUP_MS: 15000,
  /** DB tối đa (byte) — vượt thì từ chối tin nhắn mới */
  DB_MAX_BYTES: 200 * 1024 * 1024,
  /** truy vấn chậm hơn (ms) → ghi cảnh báo */
  SLOW_MS: 5,
} as const;

/** hạn mức ngắn (thùng token): [tốc độ (token / giây), dồn tối đa] */
export const RATES = {
  /** mọi tin xã hội của một kết nối */
  frame: [10, 20],
  dm: [1, 5],
  who: [1 / 3, 1],
  /** nhận / từ chối lời mời, xem lịch sử, đánh dấu đã đọc, danh sách */
  op: [4, 10],
  /** báo cáo tin nhắn: 5 / phút */
  report: [5 / 60, 5],
  /** báo lỗi trả về client: ≤ 4 / giây (flood không làm server gửi ngược gấp đôi) */
  err: [4, 4],
} as const satisfies Record<string, readonly [number, number]>;
export type RateId = keyof typeof RATES;

/** hạn mức dài (cửa sổ trượt — đúng nghĩa "≤ N trong mọi khoảng T"): [N, T ms] */
export const QUOTAS = {
  inviteHour: [10, 3600 * 1000],
  inviteDay: [30, 24 * 3600 * 1000],
  dmDay: [300, 24 * 3600 * 1000],
  /** huỷ kết bạn / chặn / bỏ chặn / huỷ lời mời */
  mod: [30, 3600 * 1000],
} as const satisfies Record<string, readonly [number, number]>;
export type QuotaId = keyof typeof QUOTAS;

export interface Bucket {
  tokens: number;
  at: number;
}
export type Buckets = Partial<Record<RateId, Bucket>>;
/** nhật ký mốc thời gian theo hạn mức dài (≤ N phần tử mỗi loại) */
export type Windows = Partial<Record<QuotaId, number[]>>;

/** lấy 1 token của thùng id (tạo đầy nếu chưa có) — false = vượt hạn mức (không trừ) */
export function takeRate(bs: Buckets, id: RateId, now: number, n = 1): boolean {
  const [rate, burst] = RATES[id];
  const b = bs[id] ?? (bs[id] = { tokens: burst, at: now });
  b.tokens = Math.min(burst, b.tokens + (Math.max(0, now - b.at) / 1000) * rate);
  b.at = now;
  if (b.tokens < n) return false;
  b.tokens -= n;
  return true;
}
/** còn đủ token không (không trừ) */
export function peekRate(bs: Buckets, id: RateId, now: number, n = 1): boolean {
  const [rate, burst] = RATES[id];
  const b = bs[id];
  if (!b) return burst >= n;
  return Math.min(burst, b.tokens + (Math.max(0, now - b.at) / 1000) * rate) >= n;
}
/** còn lượt trong cửa sổ trượt không (bỏ mốc quá hạn; không ghi) */
export function peekQuota(ws: Windows, id: QuotaId, now: number): boolean {
  const [n, span] = QUOTAS[id];
  const log = ws[id];
  if (!log) return true;
  while (log.length && log[0] <= now - span) log.shift();
  return log.length < n;
}
/** ghi một lượt nếu còn — false = hết lượt (không ghi) */
export function takeQuota(ws: Windows, id: QuotaId, now: number): boolean {
  if (!peekQuota(ws, id, now)) return false;
  (ws[id] ??= []).push(now);
  return true;
}

// ───────────── Định danh ─────────────

/** khoá bạn (HMAC(uid) base64url 12 ký tự) — thứ duy nhất người khác thấy */
const KEY_RE = /^[A-Za-z0-9_-]{12}$/;
export const isFriendKey = (v: unknown): v is string => typeof v === "string" && KEY_RE.test(v);
/** id kết nối (server: randomUUID().slice(0, 8)) */
const CONN_RE = /^[A-Za-z0-9_-]{1,16}$/;
export const isConnId = (v: unknown): v is string => typeof v === "string" && CONN_RE.test(v);
/** cặp không thứ tự → [nhỏ, lớn] (khoá bảng friend / dm) */
export const pairOf = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

// (dựng bằng RegExp từ chuỗi: trình chuyển mã TypeScript đổi mã \u trong regex viết liền thành ký tự ẩn khi sinh realtime/social.mjs)
const RE_HIDDEN = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]", "g");
/** tên hiển thị: chuỗi, ≤ 24 ký tự, bỏ ký tự điều khiển (tên đã lọc ở server — đây là lưới an toàn khi hiển thị / lưu) */
export function safeName(v: unknown): string {
  if (typeof v !== "string") return "";
  return Array.from(v.replace(RE_HIDDEN, ""))
    .slice(0, 24)
    .join("")
    .trim();
}

// ───────────── Kiểm thông điệp ─────────────

export const BUD_OPS = ["invite", "accept", "decline", "cancel", "remove", "block", "unblock"] as const;
export type BudOp = (typeof BUD_OPS)[number];
/** thao tác nhắm người đang chơi bằng id kết nối (gặp trong game) */
const BY_CONN: readonly string[] = ["invite", "block"];

/** {t:"bud", op, k | id} — invite: id kết nối; block: id kết nối HOẶC k; còn lại: k */
export function validBud(m: unknown): { op: BudOp; k?: string; id?: string } | null {
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>;
  if (typeof o.op !== "string" || !(BUD_OPS as readonly string[]).includes(o.op)) return null;
  const op = o.op as BudOp;
  if (op === "invite") return isConnId(o.id) ? { op, id: o.id } : null;
  if (op === "block" && o.k === undefined) return isConnId(o.id) ? { op, id: o.id } : null;
  if (!isFriendKey(o.k)) return null;
  return BY_CONN.includes(op) && isConnId(o.id) ? null : { op, k: o.k };
}

/** {t:"who", pg} — trang 0…199 */
export function validWho(m: unknown): { pg: number } | null {
  if (!m || typeof m !== "object") return null;
  const raw = (m as Record<string, unknown>).pg;
  const pg = raw === undefined ? 0 : raw;
  return Number.isInteger(pg) && (pg as number) >= 0 && (pg as number) < 200 ? { pg: pg as number } : null;
}

/** {t:"hide", on} */
export function validHide(m: unknown): { on: boolean } | null {
  if (!m || typeof m !== "object") return null;
  const on = (m as Record<string, unknown>).on;
  return typeof on === "boolean" ? { on } : null;
}

/** câu chat nhanh hợp lệ — truyền vào từ chatRules (QUICK_IDS) để thư mục này không import ngoài */
export type QuickCheck = (q: unknown) => boolean;

/** {t:"dm", k, text | q, c} — c = mã client (số nguyên ≥ 0) để khớp biên nhận */
export function validDm(m: unknown, isQuick: QuickCheck): { k: string; c: number; text: string } | { k: string; c: number; q: string } | null {
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>;
  if (!isFriendKey(o.k)) return null;
  const c = o.c ?? 0;
  if (!Number.isInteger(c) || (c as number) < 0 || (c as number) > 1e9) return null;
  if (o.q !== undefined) return o.text === undefined && isQuick(o.q) ? { k: o.k, c: c as number, q: o.q as string } : null;
  if (typeof o.text !== "string" || !o.text.trim() || o.text.length > SOCIAL.DM_RAW) return null;
  return { k: o.k, c: c as number, text: o.text };
}

/** {t:"dmh", k, b?} — b = id tin (lấy tin CŨ HƠN b) */
export function validDmh(m: unknown): { k: string; b: number } | null {
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>;
  if (!isFriendKey(o.k)) return null;
  const b = o.b ?? 0;
  return Number.isInteger(b) && (b as number) >= 0 && (b as number) < 2 ** 52 ? { k: o.k, b: b as number } : null;
}

/** {t:"dmrd", k} — đánh dấu đã đọc hết hội thoại với k */
export function validDmRead(m: unknown): { k: string } | null {
  if (!m || typeof m !== "object") return null;
  const k = (m as Record<string, unknown>).k;
  return isFriendKey(k) ? { k } : null;
}

/** {t:"dmrep", id} — báo cáo một tin nhắn riêng mình NHẬN */
export function validDmReport(m: unknown): { id: number } | null {
  if (!m || typeof m !== "object") return null;
  const id = (m as Record<string, unknown>).id;
  return Number.isInteger(id) && (id as number) > 0 && (id as number) < 2 ** 52 ? { id: id as number } : null;
}

// ───────────── Trạng thái online ─────────────

export interface PresIn {
  /** có ít nhất một kết nối */
  online: boolean;
  /** người đó bật "Ẩn trạng thái online" */
  hidden: boolean;
  /** realm / cảnh đang ở ("" = chưa vào) */
  realm: string;
  /** id kết nối mới nhất (mời vào tổ / đi tới) */
  id: string;
  /** lần cuối online (ms) — 0 = chưa rõ */
  seen: number;
}
export interface PresOut {
  on: boolean;
  realm?: string;
  id?: string;
  seen?: number;
}
/** trạng thái người khác được thấy: ẩn online = offline với MỌI người (kể cả bạn bè), không realm / id */
export function presenceView(p: PresIn): PresOut {
  if (p.online && !p.hidden) return { on: true, ...(p.realm ? { realm: p.realm } : {}), ...(p.id ? { id: p.id } : {}) };
  return { on: false, ...(p.seen > 0 ? { seen: p.seen } : {}) };
}

// ───────────── "Đang online" toàn thế giới ─────────────

export interface WhoEntry {
  uid: string;
  name: string;
  realm: string;
  hidden: boolean;
  /** tài khoản thật (khách / demo chỉ được đếm, không liệt kê) */
  listed: boolean;
}
export interface WhoSnap {
  /** realm → số người (đã bỏ người ẩn) */
  n: Record<string, number>;
  tot: number;
  /** đã sắp: realm rồi tên */
  list: { uid: string; name: string; realm: string }[];
}
/** gom danh sách kết nối (mỗi uid một dòng — kết nối cuối thắng) thành số theo realm + danh sách; người ẩn không xuất hiện ở đâu */
export function whoSnapshot(entries: readonly WhoEntry[]): WhoSnap {
  const by = new Map<string, WhoEntry>();
  for (const e of entries) if (e.realm) by.set(e.uid, e);
  const n: Record<string, number> = {};
  const list: WhoSnap["list"] = [];
  let tot = 0;
  for (const e of by.values()) {
    if (e.hidden) continue;
    n[e.realm] = (n[e.realm] ?? 0) + 1;
    tot++;
    if (e.listed) list.push({ uid: e.uid, name: e.name, realm: e.realm });
  }
  list.sort((a, b) => (a.realm === b.realm ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.realm < b.realm ? -1 : 1));
  return { n, tot, list };
}
/** một trang cho người xem `me`: bỏ chính mình + người chặn / bị chặn; đánh dấu bạn bè */
export function whoPage(s: WhoSnap, me: string, hideSet: ReadonlySet<string>, friends: ReadonlySet<string>, pg: number, per: number = SOCIAL.WHO_PAGE): { pg: number; pages: number; list: { name: string; realm: string; fr?: 1 }[] } {
  const vis = s.list.filter((e) => e.uid !== me && !hideSet.has(e.uid));
  const pages = Math.max(1, Math.ceil(vis.length / per));
  const p = Math.min(Math.max(0, pg), pages - 1);
  return { pg: p, pages, list: vis.slice(p * per, p * per + per).map((e) => ({ name: e.name, realm: e.realm, ...(friends.has(e.uid) ? { fr: 1 as const } : {}) })) };
}
