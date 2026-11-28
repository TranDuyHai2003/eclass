/**
 * Chat phía client (thuần — test ở tests/world/chat.test.ts): câu chat nhanh song ngữ, thời gian sống bong bóng trên đầu,
 * nhật ký theo kênh (gộp trùng theo mid), danh sách tắt tiếng (theo khoá "u" server cấp — không lộ uid), kênh nào gửi được.
 * Quy tắc chung với server (lọc, giới hạn tần suất, kênh): lib/world/chatRules.ts.
 */
import { CHAT, isChannel, isQuick, type Channel, type QuickId } from "./chatRules";
import type { L } from "./i18n";

/** câu chat nhanh: chữ song ngữ (biểu tượng cảm xúc: chỉ ký hiệu) */
export const QUICK: Record<QuickId, L & { emoji?: string }> = {
  hi: { vi: "Xin chào!", en: "Hi!" },
  thanks: { vi: "Cảm ơn nhé!", en: "Thanks!" },
  follow: { vi: "Theo mình nào!", en: "Follow me!" },
  wait: { vi: "Đợi mình với!", en: "Wait for me!" },
  help: { vi: "Giúp mình với!", en: "Help me!" },
  here: { vi: "Lại đây!", en: "Over here!" },
  yes: { vi: "Đồng ý", en: "Yes" },
  no: { vi: "Không", en: "No" },
  ready: { vi: "Sẵn sàng!", en: "Ready!" },
  answer: { vi: "Đáp án ở đây?", en: "Answer here?" },
  nice: { vi: "Hay quá!", en: "Nice!" },
  sorry: { vi: "Xin lỗi nhé", en: "Sorry" },
  e_like: { vi: "👍", en: "👍", emoji: "👍" },
  e_lol: { vi: "😂", en: "😂", emoji: "😂" },
  e_wow: { vi: "😮", en: "😮", emoji: "😮" },
  e_love: { vi: "❤️", en: "❤️", emoji: "❤️" },
  e_think: { vi: "🤔", en: "🤔", emoji: "🤔" },
  e_sad: { vi: "😢", en: "😢", emoji: "😢" },
};
export const QUICK_LINES = (Object.keys(QUICK) as QuickId[]).filter((k) => !QUICK[k].emoji);
export const QUICK_EMOJI = (Object.keys(QUICK) as QuickId[]).filter((k) => !!QUICK[k].emoji);

/** tin đã nhận (từ "said") */
export interface ChatMsg {
  mid: string;
  /** id kết nối người gửi (neo bong bóng) */
  id: string;
  /** khoá tắt tiếng (băm uid phía server) */
  u: string;
  name: string;
  ch: Channel;
  text?: string;
  q?: QuickId;
  at: number;
  /** tin của chính mình */
  self?: boolean;
}

/** chuẩn hoá một "said" từ server (rác → null) */
export function parseSaid(m: Record<string, unknown>, selfId: string | null): ChatMsg | null {
  if (typeof m.mid !== "string" || typeof m.id !== "string" || !isChannel(m.ch)) return null;
  const q = isQuick(m.q) ? m.q : undefined;
  const text = typeof m.text === "string" ? m.text.slice(0, CHAT.MAX_LEN * 2) : undefined;
  if (!q && !text) return null;
  return {
    mid: m.mid.slice(0, 24),
    id: m.id.slice(0, 16),
    u: typeof m.u === "string" ? m.u.slice(0, 16) : "",
    name: typeof m.name === "string" ? m.name.slice(0, 24) : "…",
    ch: m.ch,
    text,
    q,
    at: typeof m.at === "number" && Number.isFinite(m.at) ? m.at : Date.now(),
    self: !!selfId && m.id === selfId,
  };
}

/** chữ hiển thị của một tin theo ngôn ngữ */
export function lineOf(m: Pick<ChatMsg, "text" | "q">, lang: "vi" | "en"): string {
  if (m.q) return QUICK[m.q][lang];
  return m.text ?? "";
}

// ───────────── Bong bóng trên đầu ─────────────

export const BUBBLE_MS = 6000;
const FADE_IN = 150;
const FADE_OUT = 600;
/** độ đậm bong bóng theo tuổi (ms): hiện nhanh, giữ, mờ 0,6 s cuối; ngoài [0, 6 s] = 0 */
export function bubbleAlpha(age: number): number {
  if (age < 0 || age >= BUBBLE_MS) return 0;
  if (age < FADE_IN) return age / FADE_IN;
  if (age > BUBBLE_MS - FADE_OUT) return (BUBBLE_MS - age) / FADE_OUT;
  return 1;
}

// ───────────── Nhật ký ─────────────

export const LOG_CAP = 60;
/** thêm tin vào nhật ký (bỏ trùng mid, giữ LOG_CAP tin gần nhất) — trả mảng MỚI (zustand) hoặc chính mảng cũ nếu trùng */
export function pushLog(log: readonly ChatMsg[], m: ChatMsg, cap = LOG_CAP): readonly ChatMsg[] {
  if (log.some((x) => x.mid === m.mid)) return log;
  const out = [...log, m];
  out.sort((a, b) => a.at - b.at);
  return out.length > cap ? out.slice(out.length - cap) : out;
}
/** tin hiện ở thẻ kênh (đã bỏ người bị tắt tiếng) */
export function inTab(log: readonly ChatMsg[], tab: Channel, muted: readonly string[]): ChatMsg[] {
  return log.filter((m) => m.ch === tab && (m.self || !m.u || !muted.includes(m.u)));
}

// ───────────── Tắt tiếng ─────────────

const MUTE_KEY = /^[A-Za-z0-9_-]{6,16}$/;
export const MUTE_CAP = 200;
export function sanitizeMutes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) if (typeof v === "string" && MUTE_KEY.test(v) && !out.includes(v)) out.push(v);
  return out.slice(-MUTE_CAP);
}
export function toggleMute(list: readonly string[], u: string): string[] {
  if (!MUTE_KEY.test(u)) return [...list];
  return list.includes(u) ? list.filter((x) => x !== u) : sanitizeMutes([...list, u]);
}
export const isMuted = (list: readonly string[], u: string | undefined) => !!u && list.includes(u);

// ───────────── Kênh / khả năng ─────────────

/** server báo trong "welcome": features; trong "chatState": enabled, text (được gõ chữ), party (đang ở phòng tổ đội) */
export interface ChatCaps {
  /** server biết chat (features có "chat") */
  chat: boolean;
  /** server biết ping (features có "ping") */
  ping: boolean;
  /** công tắc toàn cục của server */
  enabled: boolean;
  /** được gõ chữ (tài khoản đã đăng nhập) — khách chỉ chat nhanh + ping */
  text: boolean;
  /** đang ở phòng tổ đội (kênh Tổ đội) */
  party: boolean;
}
export const NO_CAPS: ChatCaps = { chat: false, ping: false, enabled: false, text: false, party: false };

/** lý do kênh ch không gửi được (null = gửi được); kind = "text" (gõ chữ) / "quick" (chat nhanh) */
export function sendBlock(c: ChatCaps, ch: Channel, kind: "text" | "quick", userOn: boolean): null | "server" | "off" | "user" | "guest" | "party" {
  if (!c.chat) return "server";
  if (!c.enabled) return "off";
  if (!userOn) return "user";
  if (kind === "text" && !c.text) return "guest";
  if (ch === "p" && !c.party) return "party";
  return null;
}

/** thông báo cho lý do không gửi được / server từ chối (chatErr) */
export const BLOCK_TEXT: Record<string, L> = {
  server: { vi: "Chat chưa khả dụng trên máy chủ này", en: "Chat isn't available on this server yet" },
  off: { vi: "Chat đang tạm tắt", en: "Chat is turned off for now" },
  user: { vi: "Em đã tắt chat (Cài đặt › Trò chuyện)", en: "Chat is off (Settings › Chat)" },
  guest: { vi: "Gõ chữ chưa bật cho em — dùng chat nhanh và ping nhé (khách cần đăng nhập)", en: "Typing isn't enabled for you — use quick chat and pings (guests must sign in)" },
  party: { vi: "Em chưa ở trong tổ đội", en: "You're not in a party" },
  rate: { vi: "Chậm lại chút nhé", en: "Slow down a little" },
  world: { vi: "Kênh Thế giới: 1 tin mỗi 8 giây", en: "World channel: 1 message every 8 s" },
  dup: { vi: "Em vừa gửi câu này rồi", en: "You just sent that" },
  empty: { vi: "Tin trống", en: "Empty message" },
  ping: { vi: "Ping chưa khả dụng trên máy chủ này", en: "Pings aren't available on this server yet" },
};

export const CHANNEL_LABEL: Record<Channel, L> = {
  w: { vi: "Thế giới", en: "World" },
  l: { vi: "Gần", en: "Nearby" },
  p: { vi: "Tổ đội", en: "Party" },
};
