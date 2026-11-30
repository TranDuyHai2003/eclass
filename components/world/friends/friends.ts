"use client";
/**
 * Bạn bè · online · nhắn riêng phía client (docs/ai-reviews/coop-chat/PLAN.md mục "Bạn bè · online · nhắn riêng").
 *  • Chỉ bật khi server báo "friends" trong features VÀ socState.on (components/world/net.ts) — server cũ / đang tắt → ẩn hẳn.
 *  • Khách / tài khoản demo (socState.acct = false): chỉ xem "Đang online"; không kết bạn, không nhắn.
 *  • Mọi chuỗi người dùng hiển thị bằng text React (không HTML). Lọc chữ / chặn / hạn mức do SERVER quyết.
 * Luật thuần: lib/world/social/rules.ts (chung với server), lib/world/social/view.ts (đọc tin, sắp xếp, gộp tin nhắn).
 */
import { create } from "zustand";
import { netFeature, netFriends, netJoinWith, setNetFriends } from "../net";
import { useWorld } from "../store";
import { qolToast } from "../ui/Qol";
import { buzz } from "../fx/feelFx";
import { sfx } from "@/lib/world/sfx";
import { VIB } from "@/lib/world/feel";
import { applyPres, mergeDms, parseBudList, parseDm, parseWho, type BudList, type DmMsg, type FriendView, type WhoView } from "@/lib/world/social/view";
import { askGoto, partyInvite } from "../party/party";
import { canTravel } from "@/lib/world/partyView";

export type FriendsTab = "friends" | "inv" | "who" | "blocked";
export interface PendingDm {
  c: number;
  k: string;
  text: string | null;
  q: string | null;
  at: number;
}
interface FriendsStore {
  /** server có bạn bè và đang bật */
  caps: boolean;
  /** tài khoản được kết bạn / nhắn (không phải khách / demo) */
  acct: boolean;
  open: boolean;
  tab: FriendsTab;
  list: BudList | null;
  who: WhoView | null;
  /** cửa sổ nhắn riêng: null = đóng; "" = danh sách hội thoại; khoá bạn = đang nhắn với người đó */
  dm: string | null;
  dms: Record<string, DmMsg[]>;
  /** còn tin cũ hơn để tải */
  more: Record<string, boolean>;
  pending: PendingDm[];
  /** tin đã báo cáo: id → true / false */
  reported: Record<number, boolean>;
  /** đã gửi lời mời kết bạn cho id kết nối (đánh dấu nút "Đã mời") */
  sentTo: Record<string, number>;
}

export const useFriends = create<FriendsStore>(() => ({ caps: false, acct: false, open: false, tab: "friends", list: null, who: null, dm: null, dms: {}, more: {}, pending: [], reported: {}, sentTo: {} }));

const vi = () => useWorld.getState().lang === "vi";
const T = (v: string, e: string) => (vi() ? v : e);
const nm = (v: unknown) => (typeof v === "string" && v ? Array.from(v).slice(0, 24).join("") : T("Bạn", "Friend"));

const WHY: Record<string, [string, string]> = {
  self: ["Em không thể làm vậy với chính mình", "You can't add yourself"],
  notmet: ["Em chỉ kết bạn được với người từng gặp cùng khu hoặc cùng tổ", "You can only add players you've met (same area or party)"],
  cant: ["Không gửi được lời mời", "Can't send a request"],
  already: ["Em và bạn ấy đã là bạn bè", "You're already friends"],
  pending: ["Đã gửi lời mời. Chờ bạn ấy trả lời nhé!", "Request already sent"],
  full: ["Danh sách của em đã đầy", "Your list is full"],
  theirfull: ["Danh sách bạn bè của bạn ấy đã đầy", "Their friend list is full"],
  many: ["Em có quá nhiều lời mời chưa được trả lời", "Too many pending requests"],
  busy: ["Bạn ấy đang có quá nhiều lời mời", "They have too many requests"],
  none: ["Lời mời không còn nữa", "That request is gone"],
  nofriend: ["Em chỉ nhắn tin được cho bạn bè", "You can only message friends"],
  rate: ["Chậm lại chút nhé", "Slow down a little"],
  quota: ["Em đã hết lượt. Thử lại sau nhé!", "Daily limit reached — try again later"],
  masked: ["Tin nhắn bị chặn vì có từ không phù hợp", "Message blocked: inappropriate words"],
  empty: ["Tin nhắn trống", "Empty message"],
  dup: ["Em vừa gửi câu này rồi", "You just sent that"],
  dbfull: ["Tạm thời chưa gửi được tin nhắn", "Messages are paused right now"],
  notext: ["Lúc này em chỉ dùng được chat nhanh", "Only quick chat right now"],
  acct: ["Cần đăng nhập bằng tài khoản học sinh", "Sign in with a student account"],
  gone: ["Bạn ấy không còn ở đây", "That player has left"],
  off: ["Tính năng Bạn bè đang tạm tắt", "Friends are temporarily unavailable"],
  big: ["Tin quá dài", "Too long"],
  bad: ["Không gửi được", "Couldn't send"],
};
export const whyText = (w: unknown) => {
  const r = WHY[String(w)];
  return r ? (vi() ? r[0] : r[1]) : T("Không thực hiện được", "Couldn't do that");
};

let cSeq = 1;
function refresh() {
  netFriends({ t: "budl" });
}

// ───────────── Nhận tin ─────────────
function onMsg(m: { t: string; [k: string]: unknown }) {
  const st = useFriends.getState();
  switch (m.t) {
    case "net":
      if (!netFeature("friends")) useFriends.setState({ caps: false, list: null, who: null, pending: [], dm: null, open: false });
      return;
    case "socState": {
      const caps = netFeature("friends") && m.on === true;
      const acct = caps && m.acct === true;
      useFriends.setState(caps ? { caps, acct } : { caps: false, acct: false, list: null, who: null, pending: [], dm: null, open: false });
      if (acct) refresh();
      return;
    }
    case "budl": {
      const list = parseBudList(m);
      if (list) useFriends.setState({ list });
      return;
    }
    case "pres":
      if (st.list) useFriends.setState({ list: { ...st.list, friends: applyPres(st.list.friends, m) } });
      return;
    case "budInv":
      qolToast(T(`${nm(m.name)} muốn kết bạn với em. Mở Bạn bè (N) nhé!`, `${nm(m.name)} sent a friend request — open Friends (N)`), { key: "budInv", ms: 6000 });
      sfx.chatIn();
      buzz(VIB.ping);
      refresh();
      return;
    case "budRes": {
      if (m.ok) {
        if (m.op === "invite") qolToast(T(`Đã gửi lời mời kết bạn cho ${nm(m.name)}`, `Friend request sent to ${nm(m.name)}`));
        else if (m.op === "accept" || m.op === "friend") {
          qolToast(T(`Em và ${nm(m.name)} giờ là bạn bè!`, `You and ${nm(m.name)} are now friends!`));
          sfx.chime(2);
        } else if (m.op === "block") qolToast(T(`Đã chặn ${nm(m.name)}`, `Blocked ${nm(m.name)}`));
        else if (m.op === "remove") qolToast(T(`Đã huỷ kết bạn với ${nm(m.name)}`, `Removed ${nm(m.name)}`));
        return;
      }
      qolToast(whyText(m.why));
      return;
    }
    case "who": {
      const who = parseWho(m);
      if (who) useFriends.setState({ who });
      return;
    }
    case "dm": {
      const d = parseDm(m.m);
      if (!d) return;
      const cur = st.dms[d.k] ?? [];
      const dms = { ...st.dms, [d.k]: mergeDms(cur, [d]) };
      // đang mở đúng hội thoại → đọc luôn; không thì tăng số chưa đọc + báo
      const reading = st.dm === d.k;
      let list = st.list;
      if (!d.o && !reading && list) list = { ...list, friends: list.friends.map((f) => (f.k === d.k ? { ...f, unread: Math.min(999, f.unread + 1) } : f)) };
      useFriends.setState({ dms, list });
      if (!d.o) {
        if (reading) netFriends({ t: "dmrd", k: d.k });
        else {
          const who = list?.friends.find((f) => f.k === d.k)?.name || nm(m.m && (m.m as Record<string, unknown>).name);
          qolToast(T(`Tin nhắn mới từ ${who}`, `New message from ${who}`), { key: `dm-${d.k}`, ms: 4000 });
          sfx.chatIn();
        }
      }
      return;
    }
    case "dmAck": {
      const c = typeof m.c === "number" ? m.c : -1;
      const p = st.pending.find((x) => x.c === c);
      const pending = st.pending.filter((x) => x.c !== c);
      if (m.ok && p) {
        const d = parseDm(m.m);
        useFriends.setState({ pending, ...(d ? { dms: { ...st.dms, [d.k]: mergeDms(st.dms[d.k] ?? [], [d]) } } : {}) });
      } else {
        useFriends.setState({ pending });
        qolToast(whyText(m.why));
      }
      return;
    }
    case "dmh": {
      const k = typeof m.k === "string" ? m.k : "";
      if (!k || !Array.isArray(m.list)) return;
      const add = (m.list as unknown[]).map(parseDm).filter((d): d is DmMsg => !!d && d.k === k);
      useFriends.setState({ dms: { ...st.dms, [k]: mergeDms(st.dms[k] ?? [], add) }, more: { ...st.more, [k]: m.more === true } });
      return;
    }
    case "dmrep":
      if (typeof m.id === "number") {
        useFriends.setState({ reported: { ...st.reported, [m.id]: m.ok === true } });
        qolToast(m.ok ? T("Đã gửi báo cáo. Thầy cô sẽ xem.", "Reported — a teacher will review it") : T("Không báo cáo được tin này", "Couldn't report this message"));
      }
      return;
    case "hide":
      if (st.list) useFriends.setState({ list: { ...st.list, hidden: m.on === true } });
      return;
    case "socErr":
      if (m.why === "rate" && m.op === "who") return;
      if (m.why !== "rate") qolToast(whyText(m.why), { key: "socErr" });
      return;
  }
}
setNetFriends(onMsg);

// ───────────── Gửi ─────────────
const offline = () => qolToast(T("Chưa kết nối máy chủ", "Not connected"));
export function openFriends(tab?: FriendsTab) {
  const s = useFriends.getState();
  if (!s.caps) return false;
  if (document.pointerLockElement) document.exitPointerLock();
  useFriends.setState({ open: true, dm: null, ...(tab ? { tab } : {}) });
  if (s.acct) refresh();
  if ((tab ?? s.tab) === "who") requestWho(0);
  sfx.uiOpen();
  return true;
}
export function toggleFriends() {
  const s = useFriends.getState();
  if (s.open || s.dm !== null) {
    useFriends.setState({ open: false, dm: null });
    sfx.uiBack();
    return;
  }
  openFriends();
}
export const closeFriends = () => useFriends.setState({ open: false });
export function setTab(tab: FriendsTab) {
  useFriends.setState({ tab });
  if (tab === "who") requestWho(useFriends.getState().who?.pg ?? 0);
  else if (useFriends.getState().acct) refresh();
}
let whoAt = 0;
export function requestWho(pg: number) {
  // server cho ≤ 1 / 3 s — bấm dồn thì đợi
  const now = performance.now();
  const wait = Math.max(0, whoAt + 3100 - now);
  whoAt = now + wait;
  window.setTimeout(() => netFriends({ t: "who", pg }), wait);
}
/** "Kết bạn" từ thẻ người chơi / "Quanh đây" (id kết nối — server kiểm đã gặp) */
export function friendInvite(connId: string) {
  if (!netFriends({ t: "bud", op: "invite", id: connId })) return offline();
  useFriends.setState((s) => ({ sentTo: { ...s.sentTo, [connId]: Date.now() } }));
}
export const friendAccept = (k: string) => netFriends({ t: "bud", op: "accept", k }) || offline();
export const friendDecline = (k: string) => netFriends({ t: "bud", op: "decline", k }) || offline();
export const friendCancel = (k: string) => netFriends({ t: "bud", op: "cancel", k }) || offline();
export const friendRemove = (k: string) => netFriends({ t: "bud", op: "remove", k }) || offline();
export const friendBlock = (k: string) => netFriends({ t: "bud", op: "block", k }) || offline();
export const friendBlockConn = (id: string) => netFriends({ t: "bud", op: "block", id }) || offline();
export const friendUnblock = (k: string) => netFriends({ t: "bud", op: "unblock", k }) || offline();
export function setHiddenOnline(on: boolean) {
  if (!netFriends({ t: "hide", on })) return offline();
  const l = useFriends.getState().list;
  if (l) useFriends.setState({ list: { ...l, hidden: on } });
}
/** "Đi tới": cùng chuyến đi lỗ sâu với tổ đội (hỏi xác nhận) + xin server xếp chung kênh với bạn */
export function gotoFriend(f: FriendView) {
  if (!f.on || !canTravel(f.realm)) return;
  netJoinWith(f.id, f.realm);
  useFriends.setState({ open: false, dm: null });
  askGoto(f.name, f.realm);
}
export function partyWithFriend(f: FriendView) {
  if (f.on && f.id) partyInvite(f.id);
}

// ───────────── Nhắn riêng ─────────────
export function openDm(k: string | "") {
  const s = useFriends.getState();
  if (!s.caps || !s.acct) return;
  if (document.pointerLockElement) document.exitPointerLock();
  useFriends.setState({ dm: k, open: false });
  if (!k) return refresh();
  if (!s.dms[k]) netFriends({ t: "dmh", k });
  markRead(k);
}
export function markRead(k: string) {
  const l = useFriends.getState().list;
  const f = l?.friends.find((x) => x.k === k);
  if (!f?.unread) return;
  netFriends({ t: "dmrd", k });
  useFriends.setState({ list: { ...l!, friends: l!.friends.map((x) => (x.k === k ? { ...x, unread: 0 } : x)) } });
}
export function loadOlder(k: string) {
  const first = useFriends.getState().dms[k]?.[0];
  if (first) netFriends({ t: "dmh", k, b: first.id });
}
export function sendDm(k: string, msg: { text: string } | { q: string }): boolean {
  const c = cSeq++;
  const ok = netFriends({ t: "dm", k, c, ...msg });
  if (!ok) {
    offline();
    return false;
  }
  useFriends.setState((s) => ({ pending: [...s.pending, { c, k, text: "text" in msg ? msg.text : null, q: "q" in msg ? msg.q : null, at: Date.now() }].slice(-10) }));
  return true;
}
export function reportDm(id: number) {
  if (useFriends.getState().reported[id] !== undefined) return;
  netFriends({ t: "dmrep", id }) || offline();
}
/** tổng tin chưa đọc + lời mời đang chờ (chấm đỏ trên nút) */
export const friendsBadge = (s: FriendsStore) => (s.list ? s.list.friends.reduce((n, f) => n + f.unread, 0) + s.list.inv.length : 0);
/** id kết nối của bạn bè đang online (thẻ người chơi: "Bạn bè" thay cho "Kết bạn") */
export const isFriendConn = (s: FriendsStore, id: string) => !!s.list?.friends.some((f) => f.on && f.id === id);
