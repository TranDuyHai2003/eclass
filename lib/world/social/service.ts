/**
 * Luật nghiệp vụ bạn bè / chặn / nhắn riêng — CHỈ gọi interface SocialStore (đổi SQLite → Postgres không phải sửa file này).
 * Hạn mức theo người (Actor.b — giữ theo uid, kết nối lại không làm đầy lại); kiểm hạn mức TRƯỚC mọi truy cập DB, vượt → từ chối,
 * không ghi gì. Lý do từ chối không tiết lộ chuyện bị chặn (người bị chặn chỉ nhận "cant").
 * realtime/friends.mjs gọi các hàm này; tests/world/socialService.test.ts chạy trên MemorySocialStore + SqliteSocialStore.
 */
import { SOCIAL, peekQuota, peekRate, takeQuota, takeRate, type Buckets, type Windows } from "./rules";
import type { DmRow, SocialStore } from "./store";

export type SocWhy =
  | "self"
  | "notmet"
  | "cant"
  | "already"
  | "pending"
  | "full"
  | "theirfull"
  | "many"
  | "busy"
  | "none"
  | "nofriend"
  | "rate"
  | "quota"
  | "empty"
  | "masked"
  | "dup"
  | "dbfull";

export interface Actor {
  uid: string;
  /** thùng hạn mức ngắn theo người */
  b: Buckets;
  /** hạn mức dài (cửa sổ trượt) theo người */
  w: Windows;
  /** tin nhắn gần nhất (chống gửi lặp) */
  dup?: { key: string; at: number };
}
export const newActor = (uid: string): Actor => ({ uid, b: {}, w: {} });

type Res<T = object> = ({ ok: true } & T) | { ok: false; why: SocWhy };
const no = (why: SocWhy): { ok: false; why: SocWhy } => ({ ok: false, why });

/**
 * me mời `to`. met = đã gặp trong game (cùng phòng / cùng tổ / vừa cùng tổ) — server quyết, không tin client.
 * Hai người mời nhau → thành bạn luôn (auto).
 */
export function inviteOp(st: SocialStore, me: Actor, to: string, met: boolean, now: number): Res<{ auto: boolean }> {
  if (to === me.uid) return no("self");
  if (!met) return no("notmet");
  if (!peekQuota(me.w, "inviteHour", now) || !peekQuota(me.w, "inviteDay", now)) return no("quota");
  takeQuota(me.w, "inviteHour", now);
  takeQuota(me.w, "inviteDay", now);
  if (st.isBlocked(me.uid, to)) return no("cant");
  if (st.isFriend(me.uid, to)) return no("already");
  if (st.hasInvite(me.uid, to)) return no("pending");
  if (st.hasInvite(to, me.uid)) {
    const r = acceptOp(st, me, to, now);
    return r.ok ? { ok: true, auto: true } : r;
  }
  if (st.countFriends(me.uid) >= SOCIAL.MAX_FRIENDS) return no("full");
  if (st.countFriends(to) >= SOCIAL.MAX_FRIENDS) return no("theirfull");
  if (st.countInvitesFrom(me.uid) >= SOCIAL.MAX_PENDING) return no("many");
  if (st.countInvitesTo(to) >= SOCIAL.MAX_PENDING) return no("busy");
  st.addInvite(me.uid, to, now);
  return { ok: true, auto: false };
}

/** me nhận lời mời của `from` */
export function acceptOp(st: SocialStore, me: Actor, from: string, now: number): Res {
  if (!st.hasInvite(from, me.uid)) return no("none");
  if (st.isBlocked(me.uid, from)) {
    st.removeInvite(from, me.uid);
    return no("none");
  }
  if (st.countFriends(me.uid) >= SOCIAL.MAX_FRIENDS) return no("full");
  if (st.countFriends(from) >= SOCIAL.MAX_FRIENDS) return no("theirfull");
  return st.acceptInvite(from, me.uid, now) ? { ok: true } : no("none");
}

/** me từ chối lời mời của `from` (người mời không được báo) */
export function declineOp(st: SocialStore, me: Actor, from: string): Res {
  return st.removeInvite(from, me.uid) ? { ok: true } : no("none");
}

/** me huỷ lời mời đã gửi cho `to` */
export function cancelOp(st: SocialStore, me: Actor, to: string, now: number): Res {
  if (!takeQuota(me.w, "mod", now)) return no("quota");
  return st.removeInvite(me.uid, to) ? { ok: true } : no("none");
}

/** me huỷ kết bạn với `other` */
export function removeOp(st: SocialStore, me: Actor, other: string, now: number): Res {
  if (!takeQuota(me.w, "mod", now)) return no("quota");
  return st.removeFriend(me.uid, other) ? { ok: true } : no("nofriend");
}

/** me chặn `other`: mất tình bạn + lời mời hai chiều; từ đó không nhận lời mời / tin nhắn / không thấy nhau ở "Đang online" */
export function blockOp(st: SocialStore, me: Actor, other: string, now: number): Res {
  if (other === me.uid) return no("self");
  if (!takeQuota(me.w, "mod", now)) return no("quota");
  if (st.countBlocked(me.uid) >= SOCIAL.MAX_BLOCKS) return no("full");
  st.block(me.uid, other, now);
  return { ok: true };
}

export function unblockOp(st: SocialStore, me: Actor, other: string, now: number): Res {
  if (!takeQuota(me.w, "mod", now)) return no("quota");
  return st.unblock(me.uid, other) ? { ok: true } : no("none");
}

/** lọc chữ (realtime: filterChat của chat.mjs với danh sách từ cấm + 300 ký tự) → chữ đã lọc + khoá so trùng */
export type DmFilter = (raw: string) => { text: string; key: string; empty: boolean };

/**
 * me nhắn cho `to` (chỉ khi là bạn, không ai chặn ai). Thứ tự: hạn mức → quan hệ → dung lượng DB → lọc chữ → chống lặp → ghi.
 * text đã qua lọc; q = câu chat nhanh (đã kiểm ở validDm).
 */
export function dmOp(st: SocialStore, me: Actor, to: string, msg: { text: string } | { q: string }, now: number, o: { filter: DmFilter; dbFull: boolean }): Res<{ row: DmRow }> {
  if (to === me.uid) return no("self");
  if (!peekRate(me.b, "dm", now)) return no("rate");
  if (!peekQuota(me.w, "dmDay", now)) return no("quota");
  takeRate(me.b, "dm", now);
  takeQuota(me.w, "dmDay", now);
  if (!st.isFriend(me.uid, to)) return no("nofriend");
  if (st.isBlocked(me.uid, to)) return no("cant");
  if (o.dbFull) return no("dbfull");
  let text: string | null = null;
  let q: string | null = null;
  let key = "";
  if ("text" in msg) {
    const f = o.filter(msg.text);
    if (f.empty) return no(f.text ? "masked" : "empty");
    text = f.text;
    key = f.key;
  } else {
    q = msg.q;
    key = `q:${msg.q}`;
  }
  if (me.dup && me.dup.key === key && now - me.dup.at < SOCIAL.DUP_MS) return no("dup");
  me.dup = { key, at: now };
  return { ok: true, row: st.appendDm(me.uid, to, text, q, now, SOCIAL.DM_KEEP) };
}

/** lịch sử: chỉ khi đang là bạn */
export function historyOp(st: SocialStore, me: Actor, other: string, before: number): Res<{ list: DmRow[]; more: boolean }> {
  if (!st.isFriend(me.uid, other)) return no("nofriend");
  const rows = st.dmHistory(me.uid, other, before, SOCIAL.DM_PAGE + 1);
  return { ok: true, list: rows.slice(0, SOCIAL.DM_PAGE), more: rows.length > SOCIAL.DM_PAGE };
}

/**
 * báo cáo tin nhắn riêng: chỉ NGƯỜI NHẬN báo được; kèm ngữ cảnh ≤ 10 tin trước đó của cặp (cho giáo viên xem).
 * Hạn mức + "mỗi tin một lần" do lớp gọi giữ (theo kết nối, như báo cáo chat).
 */
export function reportCtx(st: SocialStore, me: Actor, id: number): Res<{ row: DmRow; ctx: DmRow[] }> {
  const row = st.dmGet(id);
  if (!row || row.to !== me.uid) return no("none");
  const ctx = st.dmHistory(row.from, row.to, row.id, 10).reverse();
  return { ok: true, row, ctx };
}
