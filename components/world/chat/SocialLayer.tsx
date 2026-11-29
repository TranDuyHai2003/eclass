"use client";
/**
 * Giao diện giao tiếp an toàn (đặt ngoài Canvas, trong .w-root — coop-chat § 1):
 *  • ô DOM cố định cho bong bóng trên đầu + dấu ping (SocialProjector chiếu, 0 React mỗi khung);
 *  • ô chat gọn ở góc dưới trái (máy tính: Enter để gõ, Esc đóng; 3 thẻ kênh Thế giới · Gần · Tổ đội);
 *    điện thoại: mở bằng nút, bảng nằm ở NỬA TRÊN màn hình (bàn phím ảo không che ô nhập);
 *  • bánh xe ping (giữ Y / chuột giữa / giữ nút ping) và chat nhanh (giữ U / nút) — kéo về một ô rồi thả, hoặc chạm chọn;
 *  • tắt tiếng một người, ẩn toàn bộ chat, báo cáo (giữ để xác nhận).
 * Server cũ (không báo features) → ô chat ẩn, nút báo "chưa khả dụng"; khách ẩn danh chỉ chat nhanh + ping.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronsRight, CircleHelp, EyeOff, Flag, HandHelping, MapPin, MessageCircle, MessageCircleOff, MessagesSquare, SendHorizontal, TriangleAlert, Volume2, VolumeX, X, type LucideIcon } from "lucide-react";
import { useWorld } from "../store";
import { usePrefs } from "../ui/prefs";
import { qolToast } from "../ui/Qol";
import { HoldButton } from "../ui/HoldButton";
import { useEscLayer } from "../ui/escStack";
import { BUBBLES, PINGS, muteToggle, reportMsg, sayToast, sendPing, sendQuick, sendText, setChatOn, useSocial } from "./social";
import { SOCIAL_DOM } from "./SocialProjector";
import { WHEEL } from "./wheelState";
import { CHANNEL_LABEL, QUICK, QUICK_EMOJI, QUICK_LINES, inTab, isMuted, lineOf, sendBlock } from "@/lib/world/chat";
import { CHANNELS, CHAT, type Channel, type PingKind } from "@/lib/world/chatRules";
import { PING_META, WHEEL_KINDS, wheelPick, wheelSlot } from "@/lib/world/ping";
import { keyOf } from "@/lib/world/prefs";
import { sfx } from "@/lib/world/sfx";
import "./social.css";

const PING_ICON: Record<PingKind, LucideIcon> = { here: MapPin, danger: TriangleAlert, help: HandHelping, go: ChevronsRight, answer: CircleHelp };
const HOLD_TAP_MS = 220;

const useVi = () => useWorld((s) => s.lang === "vi");

// ───────────── Bánh xe: bắt đầu / kéo / thả (phím, chuột giữa, nút cảm ứng dùng chung) ─────────────
function wheelStart(kind: "ping" | "quick", mode: "hold" | "tap" = "hold") {
  const st = useSocial.getState();
  if (kind === "ping" && !st.caps.ping) return sayToast("ping");
  if (kind === "quick") {
    const why = sendBlock(st.caps, st.tab, "quick", usePrefs.getState().chat);
    if (why && why !== "party") return sayToast(why);
  }
  if (useWorld.getState().overlay || usePrefs.getState().photo) return;
  WHEEL.open = true;
  WHEEL.dx = WHEEL.dy = 0;
  useSocial.setState({ wheel: { kind, mode, at: performance.now() }, pick: -1 });
  sfx.uiOpen();
}
function wheelClose() {
  WHEEL.open = false;
  useSocial.setState({ wheel: null, pick: -1 });
}
function wheelMove(dx: number, dy: number) {
  const w = useSocial.getState().wheel;
  if (!w || w.mode !== "hold") return;
  WHEEL.dx = Math.max(-200, Math.min(200, dx));
  WHEEL.dy = Math.max(-200, Math.min(200, dy));
  const n = w.kind === "ping" ? WHEEL_KINDS.length : QUICK_LINES.length;
  const pick = wheelPick(WHEEL.dx, WHEEL.dy, n, 26);
  if (pick !== useSocial.getState().pick) {
    useSocial.setState({ pick });
    if (pick >= 0) sfx.hover();
  }
}
function wheelFire(kind: "ping" | "quick", i: number) {
  wheelClose();
  if (kind === "ping") sendPing(WHEEL_KINDS[i]);
  else sendQuick(QUICK_LINES[i], quickChannel());
}
/** chat nhanh đi kênh đang chọn — Tổ đội khi không ở tổ thì về Gần */
function quickChannel(): Channel {
  const st = useSocial.getState();
  return st.tab === "p" && !st.caps.party ? "l" : st.tab;
}
function wheelEnd(kind: "ping" | "quick") {
  const st = useSocial.getState();
  const w = st.wheel;
  if (!w || w.kind !== kind || w.mode !== "hold") return;
  if (st.pick >= 0) return wheelFire(kind, st.pick);
  const held = performance.now() - w.at;
  if (held < HOLD_TAP_MS) {
    // chạm nhanh: ping "Ở đây"; chat nhanh → giữ bánh xe mở để bấm chọn
    if (kind === "ping") {
      wheelClose();
      sendPing("here");
    } else useSocial.setState({ wheel: { ...w, mode: "tap" } });
    return;
  }
  wheelClose();
}

function openChat() {
  const st = useSocial.getState();
  if (!st.caps.chat) return sayToast("server");
  if (!usePrefs.getState().chat) return sayToast("user");
  if (document.pointerLockElement) document.exitPointerLock();
  useSocial.setState({ open: true, unread: 0 });
}

export function SocialLayer({ started }: { started: boolean }) {
  const caps = useSocial((s) => s.caps);
  const chatOn = usePrefs((s) => s.chat);
  const size = usePrefs((s) => s.chatSize);
  const overlay = useWorld((s) => s.overlay);
  // khu nhà máy: thanh công cụ / dải loại / thẻ của nhà máy cần đáy màn hình — ẩn cụm nút chat · biểu cảm · ghim (chơi thử B)
  const factory = useWorld((s) => s.scene === "factory");
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);

  // phím: Enter mở ô chat · giữ Y = bánh xe ping · giữ U = chat nhanh · chuột giữa = ping (trừ Hầm Bổ đề — chuột giữa đã dùng)
  useEffect(() => {
    if (!started) return;
    const typing = (e: Event) => {
      const el = e.target as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
    };
    const kd = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const k = e.key.toLowerCase();
      if (e.key === "Enter" && useSocial.getState().caps.chat && usePrefs.getState().chat && !useWorld.getState().overlay) {
        e.preventDefault();
        openChat();
      } else if (k === "y") wheelStart("ping");
      else if (k === "u") wheelStart("quick");
      else if (e.key === "Escape" && useSocial.getState().wheel) wheelClose();
    };
    const ku = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "y") wheelEnd("ping");
      else if (k === "u") wheelEnd("quick");
    };
    const md = (e: MouseEvent) => {
      if (e.button !== 1 || useWorld.getState().scene === "vault") return;
      if (!document.pointerLockElement && !(e.target instanceof HTMLCanvasElement)) return;
      e.preventDefault();
      wheelStart("ping");
    };
    const mu = (e: MouseEvent) => e.button === 1 && wheelEnd("ping");
    const mv = (e: PointerEvent) => {
      if (!WHEEL.open || e.pointerType !== "mouse") return;
      wheelMove(WHEEL.dx + e.movementX, WHEEL.dy + e.movementY);
    };
    const blur = () => useSocial.getState().wheel?.mode === "hold" && wheelClose();
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("mousedown", md);
    window.addEventListener("mouseup", mu);
    window.addEventListener("pointermove", mv);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("mousedown", md);
      window.removeEventListener("mouseup", mu);
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("blur", blur);
    };
  }, [started]);
  // tay cầm: giữ ⧉ = chat nhanh, Ⓨ = ping (qua phím Y); cần phải chọn ô; thả = gửi ô đang chọn / không chọn thì đóng
  useEffect(() => {
    if (!started) return;
    WHEEL.pad = {
      start: (kind) => wheelStart(kind),
      aim: (dx, dy) => wheelMove(dx, dy),
      end: (kind) => {
        const st = useSocial.getState();
        if (st.wheel?.kind !== kind) return;
        if (st.pick >= 0) wheelFire(kind, st.pick);
        else wheelClose();
      },
    };
    return () => {
      WHEEL.pad = null;
    };
  }, [started]);
  // mở bảng / cảnh khác → đóng bánh xe
  useEffect(() => {
    if (overlay && useSocial.getState().wheel) wheelClose();
  }, [overlay]);

  return (
    <div className="w-social" style={{ ["--chat-fs" as string]: `${[12, 13.5, 15.5][size] ?? 13.5}px` }}>
      <Pools />
      {started && !overlay && (
        <div className="w-social-ui">
          {caps.chat && chatOn && !touch && <ChatBox touch={false} />}
          {touch && !factory && <Dock />}
          <ChatSheet touch={touch} />
          <Wheel />
        </div>
      )}
    </div>
  );
}

/** ô DOM cố định cho bong bóng + dấu ping (React dựng MỘT lần) */
function Pools() {
  return (
    <div className="w-social__pool" aria-hidden>
      {BUBBLES.map((_, i) => (
        <div key={`b${i}`} className="w-bub" ref={(el) => void (SOCIAL_DOM.bubbles[i] = el)}>
          <span className="w-bub__t" />
        </div>
      ))}
      {PINGS.map((_, i) => (
        <div key={`p${i}`} className="w-pm" data-k="here" data-m="on" ref={(el) => void (SOCIAL_DOM.pings[i] = el)}>
          <i className="w-pm__arrow" />
          <span className="w-pm__ico">
            {WHEEL_KINDS.map((k) => {
              const I = PING_ICON[k];
              return <I key={k} className={`k-${k}`} strokeWidth={2.4} />;
            })}
          </span>
          <b className="w-pm__d" />
          <em className="w-pm__n" />
        </div>
      ))}
    </div>
  );
}

// ───────────── Ô chat ─────────────
function Tabs() {
  const vi = useVi();
  const tab = useSocial((s) => s.tab);
  const party = useSocial((s) => s.caps.party);
  return (
    <span className="w-chat__tabs" role="tablist">
      {CHANNELS.map((c) => (
        <button key={c} type="button" role="tab" aria-selected={tab === c} className={tab === c ? "is-on" : ""} disabled={c === "p" && !party} title={c === "p" && !party ? (vi ? "Vào tổ đội (Hầm Bổ đề) để dùng" : "Join a party (Vault) to use") : undefined} onClick={() => useSocial.setState({ tab: c })}>
          {vi ? CHANNEL_LABEL[c].vi : CHANNEL_LABEL[c].en}
        </button>
      ))}
    </span>
  );
}

function ChatBox({ touch }: { touch: boolean }) {
  const vi = useVi();
  const lang = vi ? "vi" : "en";
  const open = useSocial((s) => s.open);
  const tab = useSocial((s) => s.tab);
  const log = useSocial((s) => s.log);
  const muted = useSocial((s) => s.muted);
  const caps = useSocial((s) => s.caps);
  const reported = useSocial((s) => s.reported);
  const list = inTab(log, tab, muted);
  const shown = open ? list.slice(-30) : list.slice(-5);
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open, caps.text]);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [shown.length, open, tab]);
  const close = () => {
    useSocial.setState({ open: false });
    input.current?.blur();
  };
  // Esc đóng ô chat cả khi không có ô gõ (khách) / ô gõ không được chọn — đang gõ thì ô gõ tự xử lý Esc (ui/escStack.ts)
  useEscLayer(open, close);
  const send = () => {
    if (sendText(tab, text)) setText("");
  };
  // mốc mờ dần: tin mới nhất (vừa tới khi ô chat vẽ lại) — tin cũ hơn mờ sớm hơn tương ứng
  const now = shown.length ? shown[shown.length - 1].at : 0;
  const left = Array.from(text).length;
  return (
    <section className={`w-chat ${open ? "is-open" : ""} ${touch ? "is-touch" : ""}`} aria-label={vi ? "Trò chuyện" : "Chat"} onPointerDown={(e) => e.stopPropagation()}>
      {(open || touch) && (
        <header className="w-chat__head">
          <Tabs />
          <span className="w-chat__tools">
            <button type="button" title={vi ? `Chat nhanh (${keyOf("quick")})` : `Quick chat (${keyOf("quick")})`} aria-label={vi ? "Chat nhanh" : "Quick chat"} onClick={() => (close(), wheelStart("quick", "tap"))}>
              <MessagesSquare />
            </button>
            <button type="button" title={vi ? "Ẩn toàn bộ chat" : "Hide all chat"} aria-label={vi ? "Ẩn toàn bộ chat" : "Hide all chat"} onClick={() => (setChatOn(false), qolToast(vi ? "Đã ẩn chat — bật lại ở Cài đặt › Trò chuyện" : "Chat hidden — turn it back on in Settings › Chat"))}>
              <EyeOff />
            </button>
            <button type="button" aria-label={vi ? "Đóng" : "Close"} onClick={close}>
              <X />
            </button>
          </span>
        </header>
      )}
      {open && (
        <form
          className="w-chat__in"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {caps.text ? (
            <>
              <input
                ref={input}
                value={text}
                maxLength={CHAT.MAX_LEN}
                enterKeyHint="send"
                autoComplete="off"
                spellCheck={false}
                placeholder={vi ? `Nhắn kênh ${CHANNEL_LABEL[tab].vi}… (Esc để đóng)` : `Message ${CHANNEL_LABEL[tab].en}… (Esc to close)`}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Escape") close();
                }}
              />
              <span className={`w-chat__left ${left > CHAT.MAX_LEN - 15 ? "is-warn" : ""}`}>{CHAT.MAX_LEN - left}</span>
              <button type="submit" className="w-chat__send" aria-label={vi ? "Gửi" : "Send"} disabled={!text.trim()}>
                <SendHorizontal />
              </button>
            </>
          ) : (
            <button type="button" className="w-chat__guest" onClick={() => (close(), wheelStart("quick", "tap"))}>
              <MessagesSquare /> {vi ? "Khách dùng chat nhanh — đăng nhập để gõ chữ" : "Guests use quick chat — sign in to type"}
            </button>
          )}
        </form>
      )}
      <ol ref={box} className="w-chat__log" aria-live="polite">
        {shown.length === 0 && open && <li className="w-chat__empty">{vi ? "Chưa có tin. Nói lịch sự, không chia sẻ số điện thoại / địa chỉ nhé." : "No messages yet. Be kind; never share your phone number or address."}</li>}
        {shown.map((m) => (
          <li key={m.mid} className={`w-chat__m ${m.self ? "is-self" : ""} ${!open ? "is-fade" : ""}`} style={!open ? { animationDelay: `${-Math.min(12000, Math.max(0, now - m.at))}ms` } : undefined}>
            <b>{m.name}</b>
            <span className={m.q && QUICK[m.q].emoji ? "is-emoji" : ""}>{lineOf(m, lang)}</span>
            {open && !m.self && m.u && (
              <span className="w-chat__act">
                <button type="button" title={vi ? "Tắt tiếng người này" : "Mute this player"} aria-label={vi ? "Tắt tiếng" : "Mute"} onClick={() => muteToggle(m.u)}>
                  {isMuted(muted, m.u) ? <Volume2 /> : <VolumeX />}
                </button>
                <HoldButton label={vi ? "Giữ để báo cáo tin này cho giáo viên" : "Hold to report this message to the teacher"} disabled={!!reported[m.mid]} onDone={() => reportMsg(m.mid)} ms={700}>
                  <Flag />
                </HoldButton>
              </span>
            )}
          </li>
        ))}
      </ol>
      {!open && !touch && caps.chat && <p className="w-chat__hint">{vi ? `${keyOf("chat")}: chat · giữ ${keyOf("quick")}: chat nhanh · giữ ${keyOf("ping")}: ping` : `${keyOf("chat")}: chat · hold ${keyOf("quick")}: quick chat · hold ${keyOf("ping")}: ping`}</p>}
    </section>
  );
}

/** điện thoại: bảng chat ở nửa trên màn hình (bàn phím ảo không che ô nhập) */
function ChatSheet({ touch }: { touch: boolean }) {
  const open = useSocial((s) => s.open);
  if (!touch) return null;
  return (
    <AnimatePresence>
      {open && (
        <motion.div key="sheet" className="w-chat-sheet" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} onClick={() => useSocial.setState({ open: false })}>
          <div onClick={(e) => e.stopPropagation()}>
            <ChatBox touch />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ───────────── Nút cảm ứng ─────────────
function Dock() {
  const vi = useVi();
  const unread = useSocial((s) => s.unread);
  const caps = useSocial((s) => s.caps);
  const chatOn = usePrefs((s) => s.chat);
  const hold = useRef<{ id: number; x: number; y: number; tm: number } | null>(null);
  const pingDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const x = e.clientX;
    const y = e.clientY;
    hold.current = { id: e.pointerId, x, y, tm: window.setTimeout(() => wheelStart("ping"), HOLD_TAP_MS) };
  };
  const pingMove = (e: React.PointerEvent) => {
    const h = hold.current;
    if (h && e.pointerId === h.id && WHEEL.open) wheelMove((e.clientX - h.x) * 1.4, (e.clientY - h.y) * 1.4);
  };
  const pingUp = () => {
    const h = hold.current;
    hold.current = null;
    if (!h) return;
    window.clearTimeout(h.tm);
    if (useSocial.getState().wheel?.kind === "ping") wheelEnd("ping");
    else sendPing("here");
  };
  return (
    <div className="w-dock">
      <button type="button" className={`w-round w-dock__b ${!caps.chat ? "is-na" : ""}`} aria-label={vi ? "Trò chuyện" : "Chat"} onClick={() => (chatOn ? openChat() : (setChatOn(true), qolToast(vi ? "Đã bật lại chat" : "Chat is back on")))}>
        {chatOn ? <MessageCircle strokeWidth={2.2} /> : <MessageCircleOff strokeWidth={2.2} />}
        {unread > 0 && chatOn && <i className="w-dock__n">{unread > 9 ? "9+" : unread}</i>}
      </button>
      <button type="button" className={`w-round w-dock__b ${!caps.chat ? "is-na" : ""}`} aria-label={vi ? "Chat nhanh" : "Quick chat"} onClick={() => wheelStart("quick", "tap")}>
        <MessagesSquare strokeWidth={2.2} />
      </button>
      <button type="button" className={`w-round w-dock__b ${!caps.ping ? "is-na" : ""}`} aria-label={vi ? "Ping: chạm = ở đây, giữ = chọn loại" : "Ping: tap = here, hold = pick"} onPointerDown={pingDown} onPointerMove={pingMove} onPointerUp={pingUp} onPointerCancel={pingUp}>
        <MapPin strokeWidth={2.2} />
      </button>
    </div>
  );
}

// ───────────── Bánh xe ─────────────
function Wheel() {
  const w = useSocial((s) => s.wheel);
  const pick = useSocial((s) => s.pick);
  const vi = useVi();
  const lang = vi ? "vi" : "en";
  const [vp, setVp] = useState({ w: 844, h: 390 });
  useEffect(() => {
    const r = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    r();
    window.addEventListener("resize", r);
    return () => window.removeEventListener("resize", r);
  }, []);
  if (!w) return null;
  const portrait = vp.h > vp.w;
  const ping = w.kind === "ping";
  const items = ping ? WHEEL_KINDS.map((k) => ({ id: k, label: PING_META[k].label[lang], color: PING_META[k].color, Icon: PING_ICON[k] })) : QUICK_LINES.map((q) => ({ id: q, label: QUICK[q][lang], color: "#ecd7a9", Icon: null }));
  // chat nhanh: elip vừa màn hình (ô rộng ≤ 150 px → chừa nửa ô ở mép; màn dọc ≤ 124 px)
  const rx = ping ? 104 : portrait ? Math.max(90, Math.min(130, vp.w / 2 - 66)) : Math.min(300, vp.w / 2 - 84);
  const ry = ping ? 104 : portrait ? Math.min(310, vp.h * 0.37) : Math.max(110, Math.min(150, vp.h / 2 - 34));
  return (
    <div className="w-wheel-wrap" onPointerDown={(e) => (e.stopPropagation(), w.mode === "tap" && wheelClose())}>
      <div className={`w-wheel ${ping ? "is-ping" : "is-quick"}`} role="menu" aria-label={ping ? "Ping" : vi ? "Chat nhanh" : "Quick chat"} onPointerDown={(e) => e.stopPropagation()}>
        {items.map((it, i) => {
          const [x, y] = wheelSlot(i, items.length, rx, ry);
          return (
            <button key={it.id} type="button" role="menuitem" className={`w-wheel__it ${pick === i ? "is-on" : ""}`} style={{ transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`, ["--c" as string]: it.color }} onClick={() => wheelFire(w.kind, i)}>
              {it.Icon && <it.Icon strokeWidth={2.4} />}
              <span>{it.label}</span>
            </button>
          );
        })}
        <div className="w-wheel__mid">
          {ping ? (
            <span className="w-wheel__hint">{w.mode === "hold" ? (vi ? "Kéo rồi thả" : "Drag, release") : vi ? "Chọn loại" : "Pick one"}</span>
          ) : (
            <div className="w-wheel__emo">
              {QUICK_EMOJI.map((q) => (
                <button key={q} type="button" aria-label={q} onClick={() => (wheelClose(), sendQuick(q, quickChannel()))}>
                  {QUICK[q].emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
