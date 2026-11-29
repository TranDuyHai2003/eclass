"use client";
/**
 * Tổ đội phía client (docs/ai-reviews/coop-chat/PLAN.md § 2): mời / nhận / rời / mời ra, "Đi tới bạn", "Đi theo?", kéo bạn dậy.
 *  • Chỉ bật khi server báo "party" trong features (components/world/net.ts) — server cũ → caps = false → giao diện ẩn hẳn.
 *  • Không có chữ tự do: tên người chơi + câu soạn sẵn. Chat kênh Tổ đội đi qua luật chat cũ (chat/social.ts).
 *  • Mũi tên mép màn hình / chọn người chơi bằng chạm: PartyProjector (trong Canvas) — không qua React mỗi khung.
 * Luật thuần: lib/world/party.ts (dùng chung với server), lib/world/partyView.ts (đọc tin, "Đi theo?", màu).
 */
import { create } from "zustand";
import { netFeature, netParty, netRealm, netRejoin, netRoom, netSelf, setNetParty } from "../net";
import { useWorld } from "../store";
import { useCombat } from "../combat/combat";
import { qolToast } from "../ui/Qol";
import { buzz } from "../fx/feelFx";
import { sfx } from "@/lib/world/sfx";
import { VIB } from "@/lib/world/feel";
import { PARTY } from "@/lib/world/party";
import { canTravel, followPrompt, needsRegroup, parseParty, realmKey, type PartyView, type TravelRealm } from "@/lib/world/partyView";
import { t as tt } from "@/lib/world/i18n";

export interface PartyInviteIn {
  from: string;
  name: string;
  /** performance.now() lúc nhận */
  at: number;
  ms: number;
}
export interface PartyPrompt {
  kind: "follow" | "goto";
  realm: TravelRealm;
  name: string;
  at: number;
}
interface PartyStore {
  /** server có tổ đội */
  caps: boolean;
  view: PartyView | null;
  invites: PartyInviteIn[];
  /** thẻ người chơi đang mở */
  card: { id: string; name: string } | null;
  /** bảng "Người chơi quanh đây" */
  roster: boolean;
  prompt: PartyPrompt | null;
  /** bạn cùng tổ đang gục ở ngay cạnh (PartyProjector đặt) */
  revive: { id: string; name: string } | null;
  /** lời mời mình đã gửi: id → performance.now() */
  sent: Record<string, number>;
  /** mình đang gục chờ kéo dậy (performance.now() hết hạn; 0 = không) */
  downUntil: number;
}

export const useParty = create<PartyStore>(() => ({ caps: false, view: null, invites: [], card: null, roster: false, prompt: null, revive: null, sent: {}, downUntil: 0 }));

const vi = () => useWorld.getState().lang === "vi";
const T = (v: string, e: string) => (vi() ? v : e);
export const realmName = (r: string) => tt(useWorld.getState().lang, realmKey(r));
const nameOf = (v: unknown) => (typeof v === "string" ? Array.from(v).slice(0, 24).join("") : "") || T("Bạn", "Friend");

const WHY: Record<string, [string, string]> = {
  self: ["Không tự mời mình được", "You can't invite yourself"],
  already: ["Đã cùng tổ rồi", "Already in your party"],
  taken: ["Bạn ấy đang ở tổ khác", "They're in another party"],
  full: ["Tổ đã đủ 4 người", "Party is full (4)"],
  wait: ["Vừa mời rồi — chờ chút nhé", "Invited already — wait a bit"],
  busy: ["Bạn ấy đang có nhiều lời mời", "They have too many invites"],
  many: ["Em đang chờ nhiều lời mời quá", "Too many pending invites"],
  expired: ["Lời mời đã hết hạn", "Invite expired"],
  gone: ["Bạn ấy không còn ở đây", "That player is gone"],
  notleader: ["Chỉ trưởng tổ làm được", "Only the leader can do that"],
  notmember: ["Không ở trong tổ", "Not in the party"],
  rate: ["Chậm lại chút nhé", "Slow down a little"],
};

let regroupAt = 0;
function maybeRegroup(v: PartyView | null) {
  const self = netSelf();
  if (!self || !needsRegroup(v, self, netRealm(), netRoom())) return;
  const now = performance.now();
  if (now - regroupAt < 5000) return;
  regroupAt = now;
  netRejoin();
}

// ───────────── Nhận tin ─────────────
function onMsg(m: { t: string; [k: string]: unknown }) {
  const st = useParty.getState();
  if (m.t === "net") {
    const caps = netFeature("party");
    if (!caps) useParty.setState({ caps: false, view: null, invites: [], card: null, prompt: null, revive: null, sent: {}, downUntil: 0 });
    else useParty.setState({ caps: true });
    return;
  }
  if (m.t === "joined") {
    maybeRegroup(st.view);
    return;
  }
  if (m.t === "party") {
    const self = netSelf() ?? "";
    const next = parseParty(m);
    const prev = st.view;
    if (!next) {
      if (prev) {
        qolToast(m.kicked ? T("Em đã được mời ra khỏi tổ", "You were removed from the party") : T("Tổ đã giải tán", "Party disbanded"));
        sfx.uiBack();
      }
      useParty.setState({ view: null, prompt: null, revive: null, downUntil: 0 });
      return;
    }
    // vào tổ / có người mới / người rời / đổi trưởng tổ
    if (!prev || prev.pid !== next.pid) {
      qolToast(T(`Đã vào tổ (${next.members.length}/${PARTY.MAX})`, `Joined the party (${next.members.length}/${PARTY.MAX})`));
      sfx.chime(2);
      buzz(VIB.ui);
    } else {
      for (const x of next.members) if (!prev.members.some((y) => y.id === x.id) && x.id !== self) qolToast(T(`${x.name || "Bạn mới"} đã vào tổ`, `${x.name || "Someone"} joined`));
      for (const x of prev.members) if (!next.members.some((y) => y.id === x.id) && x.id !== self) qolToast(T(`${x.name || "Một bạn"} đã rời tổ`, `${x.name || "Someone"} left`));
      if (prev.leader !== next.leader && next.leader === self) qolToast(T("Em giờ là trưởng tổ", "You're the leader now"));
    }
    const fr = followPrompt(prev, next, self, netRealm());
    const leader = next.members.find((x) => x.id === next.leader);
    const patch: Partial<PartyStore> = { view: next };
    if (fr && leader) {
      patch.prompt = { kind: "follow", realm: fr, name: leader.name, at: performance.now() };
      sfx.chatIn();
    }
    // lời mời mình gửi cho người đã vào tổ: bỏ đánh dấu
    const sent = { ...st.sent };
    for (const x of next.members) delete sent[x.id];
    patch.sent = sent;
    useParty.setState(patch);
    maybeRegroup(next);
    return;
  }
  if (m.t === "partyInv") {
    const from = typeof m.from === "string" ? m.from.slice(0, 16) : "";
    if (!from) return;
    const ms = typeof m.ms === "number" && m.ms > 0 && m.ms <= 60000 ? m.ms : PARTY.INVITE_MS;
    const inv = { from, name: nameOf(m.name), at: performance.now(), ms };
    useParty.setState({ invites: [...st.invites.filter((x) => x.from !== from), inv].slice(-PARTY.MAX_INBOX) });
    sfx.chatIn();
    buzz(VIB.ping);
    return;
  }
  if (m.t === "partyRes") {
    const id = typeof m.id === "string" ? m.id : "";
    if (m.op === "declined") {
      qolToast(T(`${nameOf(m.name)} chưa muốn vào tổ`, `${nameOf(m.name)} declined`));
      const sent = { ...st.sent };
      delete sent[id];
      useParty.setState({ sent });
      return;
    }
    if (m.ok) {
      if (m.op === "invite") {
        useParty.setState({ sent: { ...st.sent, [id]: performance.now() } });
        qolToast(T("Đã gửi lời mời", "Invite sent"));
      } else if (m.op === "revive") {
        sfx.levelUp();
      }
      return;
    }
    const why = WHY[String(m.why)];
    if (why) qolToast(vi() ? why[0] : why[1]);
    if (m.op === "accept") useParty.setState({ invites: st.invites.filter((x) => x.from !== id) });
    return;
  }
  if (m.t === "revived") {
    // bạn cùng tổ kéo dậy → CombatScene hồi máu ở khung kế tiếp (hp ≤ 0 và đã hết downUntil)
    revivedByMate = true;
    useCombat.setState({ downUntil: performance.now() });
    useParty.setState({ downUntil: 0 });
    qolToast(T(`${nameOf(m.name)} đã kéo em dậy!`, `${nameOf(m.name)} revived you!`));
    sfx.levelUp();
    buzz(VIB.heavy);
  }
}
setNetParty(onMsg);

// ───────────── Gục khi có tổ: chờ bạn kéo dậy (thay cho tự hồi 1,8 s) ─────────────
let downSent = false;
let revivedByMate = false;
/** có bạn cùng tổ cùng phòng đang kết nối (không gục) → đáng để chờ */
function mateNearby(): boolean {
  const v = useParty.getState().view;
  const self = netSelf();
  const rk = netRoom();
  return !!v && !!self && !!rk && v.members.some((x) => x.id !== self && x.on && !x.down && x.rk === rk);
}
if (typeof window !== "undefined") {
  useCombat.subscribe((s, prev) => {
    const now = performance.now();
    if (s.downUntil > prev.downUntil && s.downUntil > now && s.hp <= 0 && !downSent && useParty.getState().caps && mateNearby()) {
      // vừa gục: kéo dài thời gian gục để bạn kịp tới kéo dậy (không ai kéo → tự hồi như cũ sau DOWN_MS)
      const until = now + PARTY.DOWN_MS;
      downSent = true;
      revivedByMate = false;
      useParty.setState({ downUntil: until });
      if (netParty({ op: "down" })) useCombat.setState({ downUntil: until });
      return;
    }
    if (downSent && s.hp > 0) {
      downSent = false;
      useParty.setState({ downUntil: 0 });
      if (!revivedByMate) netParty({ op: "up" });
      revivedByMate = false;
    }
  });
}
/** tự đứng dậy (không chờ nữa) */
export function giveUp() {
  if (!downSent) return;
  useCombat.setState({ downUntil: performance.now() });
}

// ───────────── Gửi ─────────────
export function partyInvite(id: string) {
  if (!netParty({ op: "invite", id })) qolToast(T("Chưa kết nối máy chủ", "Not connected"));
}
export function partyAccept(from: string) {
  useParty.setState((s) => ({ invites: s.invites.filter((x) => x.from !== from) }));
  netParty({ op: "accept", id: from });
}
export function partyDecline(from: string) {
  useParty.setState((s) => ({ invites: s.invites.filter((x) => x.from !== from) }));
  netParty({ op: "decline", id: from });
}
export function partyLeave() {
  netParty({ op: "leave" });
}
export function partyKick(id: string) {
  netParty({ op: "kick", id });
  useParty.setState({ card: null });
}
export function partyRevive(id: string) {
  netParty({ op: "revive", id });
}
export function openCard(id: string, name: string) {
  if (!useParty.getState().caps) return;
  if (document.pointerLockElement) document.exitPointerLock();
  useParty.setState({ card: { id, name }, roster: false });
  sfx.uiOpen();
}
/** "Đi tới bạn": hỏi xác nhận trước */
export function askGoto(name: string, realm: string) {
  if (!canTravel(realm) || realm === useWorld.getState().scene) return;
  useParty.setState({ prompt: { kind: "goto", realm, name, at: performance.now() }, card: null });
}
/** đi qua cổng (dùng chuyến đi lỗ sâu sẵn có — WorldClient nghe "world:party-go") */
export function travelTo(realm: TravelRealm) {
  useParty.setState({ prompt: null });
  if (realm === useWorld.getState().scene) return;
  window.dispatchEvent(new CustomEvent("world:party-go", { detail: realm }));
}
/** F đang dùng để kéo bạn dậy → không "tương tác" */
export const partyHoldsF = () => !!useParty.getState().revive;
