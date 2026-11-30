/**
 * Bạn bè · online · nhắn riêng phía CLIENT (thuần — tests/world/socialView.test.ts): đọc tin server (lọc rác, cắt độ dài),
 * cập nhật trạng thái online, sắp danh sách, gộp lịch sử tin nhắn, "lần cuối online" dạng chữ. Luật chung: ./rules.ts.
 * Không nằm trong realtime/social.mjs (scripts/gen-realtime.mjs chỉ lấy rules / store / sqlite / service).
 */
import { SOCIAL, isConnId, isFriendKey, safeName } from "./rules";

export interface FriendView {
  k: string;
  name: string;
  on: boolean;
  /** realm đang ở ("" = không rõ / offline / ẩn) */
  realm: string;
  /** id kết nối (mời vào tổ, đi tới) — "" khi offline */
  id: string;
  /** lần cuối online (ms, giờ server) — 0 = không rõ */
  seen: number;
  unread: number;
}
export interface PeerItem {
  k: string;
  name: string;
  at: number;
}
export interface BudList {
  friends: FriendView[];
  inv: PeerItem[];
  out: PeerItem[];
  blocked: { k: string; name: string }[];
  hidden: boolean;
  max: number;
}
export interface WhoView {
  n: Record<string, number>;
  tot: number;
  pg: number;
  pages: number;
  list: { name: string; realm: string; fr: boolean }[];
}
export interface DmMsg {
  id: number;
  /** khoá bạn của người kia trong hội thoại */
  k: string;
  /** mình gửi */
  o: boolean;
  text: string | null;
  q: string | null;
  at: number;
}

const REALM_RE = /^[a-z]{2,12}$/;
const realmOf = (v: unknown) => (typeof v === "string" && REALM_RE.test(v) ? v : "");
const numOf = (v: unknown, max = Number.MAX_SAFE_INTEGER) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : 0);
const arr = (v: unknown, cap: number): Record<string, unknown>[] => (Array.isArray(v) ? v.slice(0, cap).filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);

/** một dòng bạn (budl.friends / pres) */
export function parseFriend(r: Record<string, unknown>): FriendView | null {
  if (!isFriendKey(r.k)) return null;
  const on = r.on === true;
  return { k: r.k, name: safeName(r.name), on, realm: on ? realmOf(r.realm) : "", id: on && isConnId(r.id) ? r.id : "", seen: numOf(r.seen), unread: Math.floor(numOf(r.unread, 999)) };
}

/** tin {t:"budl"} → danh sách (rác bị bỏ, mỗi khoá một dòng) */
export function parseBudList(m: Record<string, unknown>): BudList | null {
  if (!Array.isArray(m.friends)) return null;
  const seen = new Set<string>();
  const uniq = <T extends { k: string }>(x: T | null): x is T => !!x && !seen.has(x.k) && !!seen.add(x.k);
  const friends = arr(m.friends, SOCIAL.MAX_FRIENDS).map(parseFriend).filter(uniq);
  const peer = (r: Record<string, unknown>): PeerItem | null => (isFriendKey(r.k) ? { k: r.k, name: safeName(r.name), at: numOf(r.at) } : null);
  seen.clear();
  const inv = arr(m.inv, SOCIAL.MAX_PENDING).map(peer).filter(uniq);
  seen.clear();
  const out = arr(m.out, SOCIAL.MAX_PENDING).map(peer).filter(uniq);
  seen.clear();
  const blocked = arr(m.blocked, SOCIAL.MAX_BLOCKS)
    .map((r) => (isFriendKey(r.k) ? { k: r.k, name: safeName(r.name) } : null))
    .filter(uniq);
  return { friends, inv, out, blocked, hidden: m.hidden === true, max: Math.floor(numOf(m.max, 1000)) || SOCIAL.MAX_FRIENDS };
}

/** tin {t:"pres"} → cập nhật dòng bạn có khoá k (giữ số chưa đọc); khoá lạ → giữ nguyên */
export function applyPres(list: readonly FriendView[], m: Record<string, unknown>): FriendView[] {
  const p = parseFriend(m);
  if (!p) return list as FriendView[];
  return list.map((f) => (f.k === p.k ? { ...p, name: p.name || f.name, seen: p.seen || f.seen, unread: f.unread } : f));
}

/** online trước, rồi có tin chưa đọc, rồi tên (A→Z, so tiếng Việt) */
export function sortFriends(list: readonly FriendView[]): FriendView[] {
  return [...list].sort((a, b) => Number(b.on) - Number(a.on) || Number(b.unread > 0) - Number(a.unread > 0) || a.name.localeCompare(b.name, "vi"));
}

/** tin {t:"who"} */
export function parseWho(m: Record<string, unknown>): WhoView | null {
  if (!m.n || typeof m.n !== "object" || !Array.isArray(m.list)) return null;
  const n: Record<string, number> = {};
  for (const [r, c] of Object.entries(m.n as Record<string, unknown>).slice(0, 40)) if (realmOf(r) && numOf(c, 1e6)) n[r] = Math.floor(c as number);
  const list = arr(m.list, 50)
    .map((r) => ({ name: safeName(r.name), realm: realmOf(r.realm), fr: r.fr === 1 }))
    .filter((r) => r.name && r.realm);
  const pages = Math.max(1, Math.floor(numOf(m.pages, 1000)) || 1);
  return { n, tot: Math.floor(numOf(m.tot, 1e7)), pg: Math.min(Math.floor(numOf(m.pg, 1000)), pages - 1), pages, list };
}

/** một tin nhắn riêng {id, k, o, text | q, at} */
export function parseDm(r: unknown): DmMsg | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  if (!isFriendKey(o.k) || !Number.isInteger(o.id) || (o.id as number) <= 0) return null;
  const text = typeof o.text === "string" ? Array.from(o.text).slice(0, SOCIAL.DM_LEN).join("") : null;
  const q = text == null && typeof o.q === "string" && /^[a-z_]{1,16}$/.test(o.q) ? o.q : null;
  if (text == null && q == null) return null;
  return { id: o.id as number, k: o.k, o: o.o === 1, text, q, at: numOf(o.at) };
}

/** gộp tin mới vào hội thoại: theo id tăng dần, không trùng, giữ ≤ cap tin mới nhất */
export function mergeDms(cur: readonly DmMsg[], add: readonly DmMsg[], cap: number = SOCIAL.DM_KEEP): DmMsg[] {
  const by = new Map<number, DmMsg>();
  for (const d of cur) by.set(d.id, d);
  for (const d of add) by.set(d.id, d);
  const out = [...by.values()].sort((a, b) => a.id - b.id);
  return out.length > cap ? out.slice(out.length - cap) : out;
}

/** "vừa xong" / "5 phút trước" / "3 giờ trước" / "2 ngày trước" */
export function seenAgo(seen: number, now: number, vi: boolean): string {
  if (!seen) return vi ? "Ngoại tuyến" : "Offline";
  const m = Math.max(0, Math.floor((now - seen) / 60000));
  if (m < 2) return vi ? "Vừa online" : "Just now";
  if (m < 60) return vi ? `${m} phút trước` : `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return vi ? `${h} giờ trước` : `${h} h ago`;
  const d = Math.floor(h / 24);
  return vi ? `${d} ngày trước` : `${d} d ago`;
}

/** cắt danh sách thành trang (per dòng / trang) */
export function pageOf<T>(list: readonly T[], page: number, per: number): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(list.length / per));
  const p = Math.min(Math.max(0, page), pages - 1);
  return { items: list.slice(p * per, p * per + per), page: p, pages };
}
