"use client";
/**
 * Giao tiếp an toàn phía client (docs/ai-reviews/coop-chat/PLAN.md § 1): nhận / gửi chat, chat nhanh, ping, báo cáo, tắt tiếng.
 *  • Server mới báo features trong "welcome" (components/world/net.ts); server cũ → caps.chat / caps.ping = false → giao diện báo
 *    "chưa khả dụng", không gửi tin lạ.
 *  • Bong bóng trên đầu + dấu ping: KHÔNG qua React mỗi khung — ghi vào ô cố định (BUBBLES / PINGS), SocialProjector chiếu.
 *  • Nhật ký (ô chat) dùng zustand: chỉ đổi khi có tin (hiếm).
 * Logic thuần: lib/world/chat.ts (câu chat nhanh, bong bóng, nhật ký, tắt tiếng), lib/world/ping.ts, lib/world/chatRules.ts.
 */
import { create } from "zustand";
import * as THREE from "three";
import { netFeature, netSelf, netSocial, netZone, setNetSocial } from "../net";
import { useWorld } from "../store";
import { PREFS, setPrefs, usePrefs } from "../ui/prefs";
import { qolToast } from "../ui/Qol";
import { buzz } from "../fx/feelFx";
import { sfx } from "@/lib/world/sfx";
import { BLOCK_TEXT, NO_CAPS, QUICK, isMuted, lineOf, parseSaid, pushLog, sanitizeMutes, sendBlock, toggleMute, type ChatCaps, type ChatMsg } from "@/lib/world/chat";
import { CHAT, chatTake, dupKey, isPingKind, newChatBudget, pingTake, type Channel, type PingKind, type QuickId } from "@/lib/world/chatRules";
import { VIB } from "@/lib/world/feel";

interface SocialStore {
  caps: ChatCaps;
  log: readonly ChatMsg[];
  muted: string[];
  /** ô chat đang mở để gõ (máy tính) / bảng chat (điện thoại) */
  open: boolean;
  tab: Channel;
  /** số tin chưa đọc khi ô chat đóng */
  unread: number;
  /** bánh xe: ping / chat nhanh; mode hold = giữ phím rồi thả để chọn, tap = bấm chọn */
  wheel: null | { kind: "ping" | "quick"; mode: "hold" | "tap"; at: number };
  /** ô đang trỏ trên bánh xe (−1 = giữa) */
  pick: number;
  /** tin vừa báo cáo (mid → đã gửi) */
  reported: Record<string, boolean>;
}

const MUTE_KEY = "world.chatMute";
function loadMutes(): string[] {
  if (typeof window === "undefined") return [];
  try {
    return sanitizeMutes(JSON.parse(localStorage.getItem(MUTE_KEY) || "[]"));
  } catch {
    return [];
  }
}

export const useSocial = create<SocialStore>(() => ({ caps: NO_CAPS, log: [], muted: loadMutes(), open: false, tab: "l", unread: 0, wheel: null, pick: -1, reported: {} }));

const vi = () => useWorld.getState().lang === "vi";
const L = (k: keyof typeof BLOCK_TEXT | string) => {
  const t = BLOCK_TEXT[k];
  return t ? (vi() ? t.vi : t.en) : k;
};
export const sayToast = (k: string) => qolToast(L(k));

// ───────────── Bong bóng trên đầu (ô cố định, SocialProjector đọc) ─────────────
export const BUBBLE_SLOTS = 10;
export interface BubbleSlot {
  /** id kết nối người nói ("" = trống) */
  id: string;
  at: number;
  text: string;
  emoji: boolean;
  /** đổi chữ → projector ghi lại DOM */
  ver: number;
}
export const BUBBLES: BubbleSlot[] = Array.from({ length: BUBBLE_SLOTS }, () => ({ id: "", at: -1e9, text: "", emoji: false, ver: 0 }));
function pushBubble(id: string, text: string, emoji: boolean) {
  const now = performance.now();
  let s = BUBBLES.find((b) => b.id === id);
  if (!s) s = BUBBLES.reduce((a, b) => (b.at < a.at ? b : a));
  s.id = id;
  s.at = now;
  s.text = text;
  s.emoji = emoji;
  s.ver++;
}

// ───────────── Dấu ping ─────────────
export const PING_SLOTS = 8;
export interface PingSlot {
  k: PingKind;
  x: number;
  y: number;
  z: number;
  zn: string;
  at: number;
  name: string;
  self: boolean;
  ver: number;
}
export const PINGS: PingSlot[] = Array.from({ length: PING_SLOTS }, () => ({ k: "here" as PingKind, x: 0, y: 0, z: 0, zn: "", at: -1e9, name: "", self: false, ver: 0 }));
function pushPing(k: PingKind, x: number, y: number, z: number, zn: string, name: string, self: boolean) {
  const s = PINGS.reduce((a, b) => (b.at < a.at ? b : a));
  Object.assign(s, { k, x, y, z, zn, name, self, at: performance.now() });
  s.ver++;
}

/** chỗ ping trúng: cảnh đăng ký hàm mặt đất (scene/Hub.tsx Player), máy quay do SocialProjector đăng ký */
let groundFn: ((x: number, z: number, y?: number) => number) | null = null;
let camRef: THREE.Camera | null = null;
export function setPingGround(fn: typeof groundFn) {
  groundFn = fn;
}
export function setPingCamera(c: THREE.Camera | null) {
  camRef = c;
}
const RAY = new THREE.Ray();
const P = new THREE.Vector3();
/** bước dọc tia giữa màn hình trên hàm mặt đất (≤ 60 m); không trúng → chân người chơi */
function aimPoint(out: THREE.Vector3): THREE.Vector3 {
  const pl = useWorld.getState().player;
  if (camRef && groundFn) {
    camRef.getWorldPosition(RAY.origin);
    camRef.getWorldDirection(RAY.direction);
    for (let t = 1.5; t < 60; t += Math.min(2, 0.3 + t * 0.05)) {
      RAY.at(t, P);
      const gy = groundFn(P.x, P.z, P.y + 0.5);
      if (P.y <= gy) return out.set(P.x, gy, P.z);
    }
  }
  return out.set(pl.x, groundFn ? groundFn(pl.x, pl.z, pl.y + 0.5) : pl.y, pl.z);
}

// ───────────── Nhận tin ─────────────
function onMsg(m: { t: string; [k: string]: unknown }) {
  const st = useSocial.getState();
  if (m.t === "net") {
    const caps = { ...st.caps, chat: netFeature("chat"), ping: netFeature("ping") };
    if (!caps.chat) Object.assign(caps, { enabled: false, text: false, party: false });
    useSocial.setState({ caps });
    return;
  }
  if (m.t === "chatState") {
    const party = !!m.party;
    useSocial.setState({ caps: { ...st.caps, chat: netFeature("chat"), ping: netFeature("ping"), enabled: !!m.enabled, text: !!m.text, party }, tab: !party && st.tab === "p" ? "l" : st.tab });
    return;
  }
  if (m.t === "chatErr") {
    const why = String(m.why ?? "");
    const wait = typeof m.wait === "number" ? Math.ceil(m.wait / 1000) : 0;
    const extra = wait > 1 && (why === "world" || why === "rate") ? ` (${wait} s)` : "";
    const msg = why === "masked" ? (vi() ? "Tin bị chặn vì có từ ngữ không phù hợp" : "Message blocked: inappropriate words") : why === "busy" ? (vi() ? "Kênh Thế giới đang đông, thử lại sau" : "World channel is busy, try again") : L(why);
    qolToast(msg + extra);
    return;
  }
  if (m.t === "reported") {
    const mid = String(m.mid ?? "");
    if (m.ok) useSocial.setState({ reported: { ...st.reported, [mid]: true } });
    qolToast(m.ok ? (vi() ? "Đã gửi báo cáo cho giáo viên. Cảm ơn em!" : "Report sent to the teacher. Thank you!") : vi() ? "Không gửi được báo cáo (đã báo rồi hoặc tin đã cũ)" : "Couldn't report (already reported or too old)");
    return;
  }
  if (m.t === "pinged") {
    const k = m.k;
    if (!isPingKind(k)) return;
    const [x, y, z] = [m.x, m.y, m.z].map(Number);
    if (![x, y, z].every(Number.isFinite)) return;
    const self = m.id === netSelf();
    const name = typeof m.name === "string" ? m.name.slice(0, 24) : "";
    // ping của mình đã cắm sẵn lúc gửi (không chờ server)
    if (!self) {
      pushPing(k, x, y, z, typeof m.zn === "string" ? m.zn : "", name, false);
      sfx.ping(k);
      buzz(VIB.ping);
    }
    return;
  }
  if (!PREFS.chat) return;
  if (m.t === "said" || m.t === "chatLog") {
    const list = m.t === "said" ? [m] : Array.isArray(m.list) ? (m.list as Record<string, unknown>[]) : [];
    let log = st.log;
    let unread = st.unread;
    const self = netSelf();
    for (const raw of list) {
      const c = parseSaid(raw as Record<string, unknown>, self);
      if (!c || isMuted(st.muted, c.u)) continue;
      const before = log;
      log = pushLog(log, c);
      if (log === before) continue;
      if (m.t === "said") {
        if (PREFS.bubbles) pushBubble(c.id, lineOf(c, vi() ? "vi" : "en"), !!(c.q && QUICK[c.q].emoji));
        if (!c.self) {
          if (!st.open) unread++;
          sfx.chatIn();
        }
      }
    }
    if (log !== st.log) useSocial.setState({ log, unread });
  }
}
setNetSocial(onMsg);

// ───────────── Gửi ─────────────
const budget = newChatBudget();
const pingB = { at: -1e15 };

function blocked(ch: Channel, kind: "text" | "quick"): boolean {
  const why = sendBlock(useSocial.getState().caps, ch, kind, PREFS.chat);
  if (why) sayToast(why);
  return !!why;
}
/** gửi chữ (đã đăng nhập) — server lọc lại; ô chat chỉ hiện tin khi server gửi về bản đã lọc */
export function sendText(ch: Channel, text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (blocked(ch, "text")) return false;
  const ok = chatTake(budget, ch, Date.now(), dupKey(t));
  if (!ok.ok) {
    sayToast(ok.why);
    return false;
  }
  return netSocial("chat", { t: "say", ch, text: Array.from(t).slice(0, CHAT.MAX_LEN * 2).join("") });
}
/** chat nhanh (cả khách) — kênh: Tổ đội nếu đang ở tổ và đang chọn thẻ Tổ đội, Thế giới nếu chọn thẻ Thế giới, còn lại Gần */
export function sendQuick(q: QuickId, ch: Channel = useSocial.getState().tab): boolean {
  if (blocked(ch, "quick")) return false;
  const ok = chatTake(budget, ch, Date.now());
  if (!ok.ok) {
    sayToast(ok.why);
    return false;
  }
  return netSocial("chat", { t: "say", ch, q });
}
const AIM = new THREE.Vector3();
export function sendPing(k: PingKind): boolean {
  if (!useSocial.getState().caps.ping) {
    sayToast("ping");
    return false;
  }
  if (!pingTake(pingB, Date.now())) {
    sayToast("rate");
    return false;
  }
  const p = aimPoint(AIM);
  pushPing(k, p.x, p.y, p.z, netZone(), "", true);
  sfx.ping(k);
  return netSocial("ping", { t: "ping", k, x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, z: Math.round(p.z * 100) / 100 });
}
export function reportMsg(mid: string) {
  if (useSocial.getState().reported[mid]) return;
  if (!netSocial("report", { t: "report", mid })) sayToast("server");
}
export function muteToggle(u: string) {
  const muted = toggleMute(useSocial.getState().muted, u);
  useSocial.setState({ muted });
  try {
    localStorage.setItem(MUTE_KEY, JSON.stringify(muted));
  } catch {}
  // bỏ bong bóng của người vừa tắt tiếng
  if (muted.includes(u)) {
    const ids = new Set(useSocial.getState().log.filter((m) => m.u === u).map((m) => m.id));
    for (const b of BUBBLES) if (ids.has(b.id)) b.at = -1e9;
  }
}
export function unmuteAll() {
  useSocial.setState({ muted: [] });
  try {
    localStorage.removeItem(MUTE_KEY);
  } catch {}
}
/** tắt / bật toàn bộ chat (ẩn ô chat, bong bóng, không nhận tin) */
export function setChatOn(on: boolean) {
  setPrefs({ chat: on });
  if (!on) {
    useSocial.setState({ open: false, log: [], unread: 0 });
    for (const b of BUBBLES) b.at = -1e9;
  }
}
/** Enter mở ô chat thay cho "tương tác" khi server có chat và người chơi bật chat */
export const chatWantsEnter = () => useSocial.getState().caps.chat && usePrefs.getState().chat;
