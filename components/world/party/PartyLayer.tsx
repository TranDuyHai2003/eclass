"use client";
/**
 * Giao diện tổ đội (đặt ngoài Canvas, trong .w-root — coop-chat § 2). Chỉ hiện khi server báo "party" (useParty.caps).
 *  • Chạm / bấm vào người chơi khác (chưa khoá chuột) hoặc nhìn vào họ + phím O → thẻ nhỏ "Mời vào tổ".
 *  • Lời mời: thẻ ở giữa trên, vạch đếm ngược 30 s, [Vào tổ] / [✕] — không bảng chữ dài, không chặn màn chơi.
 *  • Khung tổ (PartyStrip, gắn dưới bản đồ nhỏ trong Hud): màu từng bạn, trưởng tổ, gục / mất kết nối, "Đi tới" khi khác realm.
 *  • "Đi tới bạn" (xác nhận) / "Đi theo?" khi trưởng tổ qua cổng → chuyến đi lỗ sâu sẵn có (WorldClient nghe "world:party-go").
 *  • Kéo bạn dậy: đứng cạnh bạn cùng tổ đang gục, giữ F (hoặc giữ nút) 2 s. Mình gục khi có tổ → chờ bạn tới, hoặc giữ "Tự dậy".
 *  • Mũi tên mép màn hình: ô DOM cố định, PartyProjector (trong Canvas) chiếu.
 * Điện thoại: không bảng cuộn — tối đa 5 người gần nhất trong bảng "Quanh đây", 3 bạn trong khung tổ.
 */
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Crown, HeartHandshake, LogOut, Navigation, UserMinus, UserPlus, Users, X } from "lucide-react";
import { useWorld } from "../store";
import { netPeers, netRoom, netSelf, netZone, samplePeerPos } from "../net";
import { HoldButton } from "../ui/HoldButton";
import { ARROW_SLOTS, PARTY_DOM, partyPick } from "./PartyProjector";
import { askGoto, giveUp, openCard, partyAccept, partyDecline, partyInvite, partyKick, partyLeave, partyRevive, realmName, travelTo, useParty, type PartyInviteIn, type PartyPrompt } from "./party";
import { PARTY } from "@/lib/world/party";
import { canTravel, mateColor } from "@/lib/world/partyView";
import { sameZone } from "@/lib/world/zoneId";
import { sfx } from "@/lib/world/sfx";
import { keyOf } from "@/lib/world/prefs";
import { AddFriendBtn } from "../friends/FriendsLayer";
import "./party.css";

const useVi = () => useWorld((s) => s.lang === "vi");
const isTyping = (e: Event) => {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};
/** lỗi trong giao diện tổ đội không được làm sập cả màn chơi → ẩn phần tổ đội */
class PartyGuard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  componentDidCatch(e: unknown) {
    console.error("[party ui]", e);
  }
  render() {
    return this.state.bad ? null : this.props.children;
  }
}
const FOLLOW_MS = 20000;
const CARD_MS = 12000;

/** chạm (điện thoại) / bấm chuột (chưa khoá) lên người chơi → thẻ người chơi; phím O */
function usePickInput(started: boolean) {
  useEffect(() => {
    if (!started) return;
    let tap: { id: number; x: number; y: number; at: number } | null = null;
    let swallowAt = -1e9;
    const pickAt = (cx: number, cy: number, canvas: HTMLCanvasElement) => {
      const r = canvas.getBoundingClientRect();
      return partyPick(cx - r.left, cy - r.top, r.width, r.height);
    };
    const usable = () => useParty.getState().caps && !useWorld.getState().overlay;
    const down = (e: PointerEvent) => {
      if (!(e.target instanceof HTMLCanvasElement) || !usable() || document.pointerLockElement) return;
      if (e.pointerType === "mouse") {
        if (e.button !== 0) return;
        // chuột: quyết ngay lúc nhấn (sau đó cảnh sẽ khoá chuột) — trúng người chơi thì nuốt cú bấm (không khoá, không đánh)
        const hit = pickAt(e.clientX, e.clientY, e.target);
        if (!hit) return;
        e.stopPropagation();
        e.preventDefault();
        swallowAt = performance.now();
        openCard(hit.id, hit.name);
        return;
      }
      tap = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() };
    };
    const up = (e: PointerEvent) => {
      const t = tap;
      tap = null;
      if (!t || t.id !== e.pointerId || !(e.target instanceof HTMLCanvasElement) || !usable()) return;
      if (performance.now() - t.at > 350 || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10) return;
      const hit = pickAt(e.clientX, e.clientY, e.target);
      if (hit) openCard(hit.id, hit.name);
    };
    const mdown = (e: MouseEvent) => {
      if (performance.now() - swallowAt < 80) e.stopPropagation();
    };
    const key = (e: KeyboardEvent) => {
      if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.key.toLowerCase() !== "o" || !usable()) return;
      // đang khoá chuột: người ở tâm ngắm; không có → bảng "Quanh đây"
      const cv = document.querySelector<HTMLCanvasElement>(".w-canvas canvas");
      if (document.pointerLockElement && cv) {
        const r = cv.getBoundingClientRect();
        const hit = partyPick(r.width / 2, r.height / 2, r.width, r.height);
        if (hit) return openCard(hit.id, hit.name);
      }
      if (document.pointerLockElement) document.exitPointerLock();
      useParty.setState((s) => ({ roster: !s.roster, card: null }));
      sfx.uiOpen();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("mousedown", mdown, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("mousedown", mdown, true);
      window.removeEventListener("keydown", key);
    };
  }, [started]);
}

export function PartyLayer({ started }: { started: boolean }) {
  const caps = useParty((s) => s.caps);
  const overlay = useWorld((s) => s.overlay);
  usePickInput(started);
  // đổi cảnh / mở bảng → đóng thẻ, bảng
  const scene = useWorld((s) => s.scene);
  useEffect(() => {
    useParty.setState({ card: null, roster: false });
  }, [scene]);
  return (
    <div className="w-party">
      <div className="w-party__pool" aria-hidden>
        {Array.from({ length: ARROW_SLOTS }, (_, i) => (
          <div key={i} className="w-pa" data-m="edge" ref={(el) => void (PARTY_DOM.arrows[i] = el)}>
            <i className="w-pa__arrow" />
            <b className="w-pa__n" />
            <em className="w-pa__d" />
          </div>
        ))}
      </div>
      {started && caps && !overlay && (
        <PartyGuard>
          <div className="w-party-ui">
            <TopStack />
            <ReviveButton />
            <DownBanner />
            <Roster />
          </div>
        </PartyGuard>
      )}
    </div>
  );
}

// ───────────── Thẻ / lời mời / nhắc đi theo (giữa trên) ─────────────
function TopStack() {
  const invites = useParty((s) => s.invites);
  const prompt = useParty((s) => s.prompt);
  const card = useParty((s) => s.card);
  return (
    <div className="w-ptop" onPointerDown={(e) => e.stopPropagation()}>
      <AnimatePresence initial={false}>
        {/* dữ liệu truyền qua props: lúc thẻ đang mờ đi (exit) store đã về null */}
        {prompt && <PromptCard key={`p-${prompt.at}`} p={prompt} />}
        {card && <PlayerCard key={`c-${card.id}`} card={card} />}
        {invites.slice(-2).map((v) => (
          <InviteCard key={`i-${v.from}-${v.at}`} inv={v} />
        ))}
      </AnimatePresence>
    </div>
  );
}

const pop = { initial: { opacity: 0, y: -8, scale: 0.96 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -6, scale: 0.97 }, transition: { duration: 0.16 } };

function InviteCard({ inv }: { inv: PartyInviteIn }) {
  const vi = useVi();
  const [left] = useState(() => Math.max(0, inv.ms - (performance.now() - inv.at)));
  useEffect(() => {
    const id = window.setTimeout(() => useParty.setState((s) => ({ invites: s.invites.filter((x) => x !== inv) })), left);
    return () => window.clearTimeout(id);
  }, [inv, left]);
  return (
    <motion.div className="w-pcard is-invite" role="alertdialog" aria-label={vi ? "Lời mời vào tổ" : "Party invite"} {...pop}>
      <span className="w-pcard__ico">
        <Users strokeWidth={2.4} />
      </span>
      <span className="w-pcard__txt">
        <b>{inv.name}</b>
        <small>{vi ? "mời em vào tổ" : "invites you to a party"}</small>
      </span>
      <button type="button" className="w-pbtn is-go" onClick={() => partyAccept(inv.from)}>
        <Check strokeWidth={2.6} />
        {vi ? "Vào tổ" : "Join"}
      </button>
      <button type="button" className="w-pbtn is-icon" aria-label={vi ? "Từ chối" : "Decline"} onClick={() => partyDecline(inv.from)}>
        <X strokeWidth={2.6} />
      </button>
      <i className="w-pcard__bar" style={{ animationDuration: `${inv.ms}ms`, animationDelay: `${-(inv.ms - left)}ms` }} />
    </motion.div>
  );
}

function PromptCard({ p }: { p: PartyPrompt }) {
  const vi = useVi();
  useEffect(() => {
    const id = window.setTimeout(() => useParty.getState().prompt === p && useParty.setState({ prompt: null }), FOLLOW_MS);
    return () => window.clearTimeout(id);
  }, [p]);
  const where = realmName(p.realm);
  return (
    <motion.div className="w-pcard is-prompt" role="alertdialog" {...pop}>
      <span className="w-pcard__ico">
        <Navigation strokeWidth={2.4} />
      </span>
      <span className="w-pcard__txt">
        <b>{p.kind === "follow" ? (vi ? `${p.name} đã qua cổng` : `${p.name} took a portal`) : vi ? `Đi tới chỗ ${p.name}?` : `Go to ${p.name}?`}</b>
        <small>{where}</small>
      </span>
      <button type="button" className="w-pbtn is-go" onClick={() => travelTo(p.realm)}>
        {p.kind === "follow" ? (vi ? "Đi theo" : "Follow") : vi ? "Đi" : "Go"}
      </button>
      <button type="button" className="w-pbtn is-icon" aria-label={vi ? "Ở lại" : "Stay"} onClick={() => useParty.setState({ prompt: null })}>
        <X strokeWidth={2.6} />
      </button>
      {p.kind === "follow" && <i className="w-pcard__bar" style={{ animationDuration: `${FOLLOW_MS}ms` }} />}
    </motion.div>
  );
}

function PlayerCard({ card }: { card: { id: string; name: string } }) {
  const vi = useVi();
  const view = useParty((s) => s.view);
  const sent = useParty((s) => s.sent[card.id]);
  const self = netSelf();
  const mi = view ? view.members.findIndex((m) => m.id === card.id) : -1;
  const mate = mi >= 0 ? view!.members[mi] : null;
  const lead = !!view && view.leader === self;
  const full = !!view && view.members.length >= PARTY.MAX;
  useEffect(() => {
    const id = window.setTimeout(() => useParty.getState().card === card && useParty.setState({ card: null }), CARD_MS);
    return () => window.clearTimeout(id);
  }, [card]);
  const away = mate && mate.realm && mate.realm !== useWorld.getState().scene;
  return (
    <motion.div className="w-pcard is-player" role="dialog" aria-label={card.name} {...pop}>
      <span className="w-pcard__ico" style={mate ? { background: mateColor(mi) } : undefined}>
        {mate && view!.leader === mate.id ? <Crown strokeWidth={2.4} /> : <Users strokeWidth={2.4} />}
      </span>
      <span className="w-pcard__txt">
        <b>{mate?.name || card.name}</b>
        <small>{mate ? (away ? realmName(mate.realm) : vi ? "Cùng tổ" : "In your party") : vi ? "Người chơi" : "Player"}</small>
      </span>
      {!mate && (
        <button type="button" className="w-pbtn is-go" disabled={!!sent || full} onClick={() => partyInvite(card.id)}>
          <UserPlus strokeWidth={2.4} />
          {full ? (vi ? "Tổ đủ 4" : "Party full") : sent ? (vi ? "Đã mời" : "Invited") : vi ? "Mời vào tổ" : "Invite"}
        </button>
      )}
      {/* bạn bè lâu dài (friends/): chỉ tài khoản, server kiểm đã gặp */}
      <AddFriendBtn id={card.id} compact={!!mate} />
      {mate && away && canTravel(mate.realm) && (
        <button type="button" className="w-pbtn is-go" onClick={() => askGoto(mate.name, mate.realm)}>
          <Navigation strokeWidth={2.4} />
          {vi ? "Đi tới bạn" : "Go to"}
        </button>
      )}
      {mate && lead && mate.id !== self && (
        <HoldButton className="w-pbtn is-icon is-warn" label={vi ? "Giữ để mời ra khỏi tổ" : "Hold to remove from party"} ms={800} onDone={() => partyKick(card.id)}>
          <UserMinus strokeWidth={2.4} />
        </HoldButton>
      )}
      <button type="button" className="w-pbtn is-icon" aria-label={vi ? "Đóng" : "Close"} onClick={() => useParty.setState({ card: null })}>
        <X strokeWidth={2.6} />
      </button>
    </motion.div>
  );
}

// ───────────── Kéo bạn dậy (giữ F / giữ nút 2 s) ─────────────
function ReviveButton() {
  const vi = useVi();
  const rv = useParty((s) => s.revive);
  const [hold, setHold] = useState(false);
  const fired = useRef(false);
  useEffect(() => {
    setHold(false);
    if (!rv) return;
    const kd = (e: KeyboardEvent) => {
      if (isTyping(e) || e.repeat || e.key.toLowerCase() !== "f") return;
      fired.current = false;
      setHold(true);
      sfx.press();
    };
    const ku = (e: KeyboardEvent) => e.key.toLowerCase() === "f" && setHold(false);
    const bl = () => setHold(false);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", bl);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", bl);
    };
  }, [rv]);
  return (
    <AnimatePresence>
      {rv && (
        <motion.button
          key={rv.id}
          type="button"
          className={`w-previve w-hold ${hold ? "is-holding" : ""}`}
          style={{ ["--hold" as string]: `${PARTY.REVIVE_MS}ms` }}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as HTMLButtonElement).setPointerCapture?.(e.pointerId);
            fired.current = false;
            setHold(true);
            sfx.press();
          }}
          onPointerUp={() => setHold(false)}
          onPointerCancel={() => setHold(false)}
          onLostPointerCapture={() => setHold(false)}
        >
          <HeartHandshake strokeWidth={2.4} />
          <span>{vi ? `Kéo ${rv.name || "bạn"} dậy` : `Revive ${rv.name || "friend"}`}</span>
          <kbd>{`${vi ? "giữ" : "hold"} ${keyOf("interact")}`}</kbd>
          <svg className="w-hold__ring" viewBox="0 0 100 100" aria-hidden preserveAspectRatio="none">
            <circle
              cx="50"
              cy="50"
              r="46"
              pathLength={100}
              onAnimationEnd={() => {
                if (fired.current) return;
                fired.current = true;
                setHold(false);
                partyRevive(rv.id);
              }}
            />
          </svg>
        </motion.button>
      )}
    </AnimatePresence>
  );
}

/** mình đang gục khi có tổ: chờ bạn kéo dậy (đếm giây) hoặc giữ "Tự dậy" */
function DownBanner() {
  const vi = useVi();
  const until = useParty((s) => s.downUntil);
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!until) return;
    const id = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(id);
  }, [until]);
  const left = Math.min(Math.ceil(PARTY.DOWN_MS / 1000), Math.ceil((until - now) / 1000));
  if (!until || left <= 0) return null;
  return (
    <div className="w-pdown" onPointerDown={(e) => e.stopPropagation()}>
      <span>{vi ? `Chờ bạn cùng tổ kéo dậy… ${left} s` : `Waiting for a party revive… ${left} s`}</span>
      <HoldButton className="w-pbtn" label={vi ? "Giữ để tự đứng dậy" : "Hold to get up"} ms={700} onDone={giveUp}>
        {vi ? "Tự dậy" : "Get up"}
      </HoldButton>
    </div>
  );
}

// ───────────── Bảng "Quanh đây" (phím O / chạm số người online) ─────────────
const POS = { x: 0, y: 0, z: 0, zone: "" };
function Roster() {
  const vi = useVi();
  const open = useParty((s) => s.roster);
  const view = useParty((s) => s.view);
  const sent = useParty((s) => s.sent);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => tick((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [open]);
  if (!open) return null;
  const me = useWorld.getState().player;
  const now = performance.now();
  const zone = netZone();
  const near: { id: string; name: string; d: number }[] = [];
  for (const p of netPeers().values()) {
    if (!samplePeerPos(p, now, POS) || !sameZone(zone, POS.zone)) continue;
    near.push({ id: p.id, name: p.name, d: Math.hypot(POS.x - me.x, POS.z - me.z) });
  }
  near.sort((a, b) => a.d - b.d);
  const full = !!view && view.members.length >= PARTY.MAX;
  return (
    <motion.div className="w-proster" role="dialog" aria-label={vi ? "Người chơi quanh đây" : "Players nearby"} {...pop} onPointerDown={(e) => e.stopPropagation()}>
      <header>
        <Users strokeWidth={2.4} />
        <b>{vi ? "Quanh đây" : "Nearby"}</b>
        <small>{view ? `${vi ? "Tổ" : "Party"} ${view.members.length}/${PARTY.MAX}` : vi ? `Tổ tối đa ${PARTY.MAX} người` : `Up to ${PARTY.MAX} per party`}</small>
        <button type="button" className="w-pbtn is-icon" aria-label={vi ? "Đóng" : "Close"} onClick={() => useParty.setState({ roster: false })}>
          <X strokeWidth={2.6} />
        </button>
      </header>
      {near.length === 0 && <p className="w-proster__empty">{vi ? "Chưa có ai ở gần. Rủ bạn vào cùng map nhé!" : "Nobody nearby yet. Invite a friend to this map!"}</p>}
      <ol>
        {near.slice(0, 5).map((p) => {
          const inParty = !!view?.members.some((m) => m.id === p.id);
          return (
            <li key={p.id}>
              <span className="w-proster__n">{p.name || "…"}</span>
              <span className="w-proster__d">{Math.round(p.d)} m</span>
              <AddFriendBtn id={p.id} compact />
              {inParty ? (
                <span className="w-proster__tag">{vi ? "Cùng tổ" : "Party"}</span>
              ) : (
                <button type="button" className="w-pbtn is-go" disabled={!!sent[p.id] || full} onClick={() => partyInvite(p.id)}>
                  <UserPlus strokeWidth={2.4} />
                  {sent[p.id] ? (vi ? "Đã mời" : "Invited") : vi ? "Mời" : "Invite"}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <p className="w-proster__hint">{vi ? `Chạm vào bạn trong cảnh, hoặc nhìn vào bạn rồi bấm ${keyOf("party") || "O"}` : `Tap a player in the scene, or look at them and press ${keyOf("party") || "O"}`}</p>
    </motion.div>
  );
}

// ───────────── Khung tổ (dưới bản đồ nhỏ — Hud) ─────────────
export function PartyStrip() {
  return (
    <PartyGuard>
      <Strip />
    </PartyGuard>
  );
}
/** màn thấp (điện thoại ngang): khung tổ thu thành một chip có chấm màu từng bạn — mở ra mới đè lên vùng cần điều khiển */
function useLowScreen(): boolean {
  const [low, setLow] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-height: 500px)");
    const on = () => setLow(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return low;
}
const FOLD_MS = 10000;
function Strip() {
  const vi = useVi();
  const caps = useParty((s) => s.caps);
  const view = useParty((s) => s.view);
  const scene = useWorld((s) => s.scene);
  const low = useLowScreen();
  const [open, setOpen] = useState(false);
  // mở danh sách trên màn thấp → tự thu lại sau 10 s
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => setOpen(false), FOLD_MS);
    return () => window.clearTimeout(id);
  }, [open]);
  if (!caps || !view) return null;
  const self = netSelf();
  const rk = netRoom();
  const folded = low && !open;
  const label = (
    <span>
      {vi ? "Tổ" : "Party"} {view.members.length}/{PARTY.MAX}
    </span>
  );
  return (
    <div className={`w-pstrip ${folded ? "is-folded" : low ? "is-pop" : ""}`} onPointerDown={(e) => e.stopPropagation()}>
      <div className="w-pstrip__head">
        {low ? (
          <button type="button" className="w-pstrip__fold" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <Users strokeWidth={2.6} />
            {label}
            {folded && (
              <span className="w-pstrip__dots" aria-hidden>
                {view.members.map((m, i) => (m.id === self ? null : <i key={m.id} className={!m.on ? "is-off" : m.down ? "is-down" : ""} style={{ ["--c" as string]: mateColor(i) }} />))}
              </span>
            )}
            <ChevronDown className="w-pstrip__chev" strokeWidth={2.6} />
          </button>
        ) : (
          <>
            <Users strokeWidth={2.6} />
            {label}
          </>
        )}
        {!folded && (
          <HoldButton className="w-pstrip__leave" label={vi ? "Giữ để rời tổ" : "Hold to leave the party"} ms={800} onDone={partyLeave}>
            <LogOut strokeWidth={2.4} />
          </HoldButton>
        )}
      </div>
      {/* màn thấp: danh sách mở ra thành thẻ nổi bên phải cụm bản đồ (không đè cần điều khiển) */}
      {!folded && (
        <div className="w-pstrip__list">
          {view.members.map((m, i) => {
            if (m.id === self) return null;
            const away = !!m.realm && m.realm !== scene;
            const status = !m.on ? (vi ? "mất kết nối" : "offline") : m.down ? (vi ? "gục — tới kéo dậy!" : "down — revive!") : away ? realmName(m.realm) : m.rk && m.rk !== rk ? (vi ? "kênh khác" : "other channel") : "";
            return (
              <button key={m.id} type="button" className={`w-pstrip__m ${!m.on ? "is-off" : ""} ${m.down ? "is-down" : ""}`} style={{ ["--c" as string]: mateColor(i) }} onClick={() => (away && m.on && canTravel(m.realm) ? askGoto(m.name, m.realm) : openCard(m.id, m.name))}>
                <i className="w-pstrip__dot">{view.leader === m.id && <Crown strokeWidth={3} />}</i>
                <span className="w-pstrip__n">{m.name || "…"}</span>
                {status && <small>{status}</small>}
                {away && m.on && canTravel(m.realm) && <Navigation className="w-pstrip__go" strokeWidth={2.6} aria-label={vi ? "Đi tới bạn" : "Go to"} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** nút mở bảng "Quanh đây" (số người online trên Hud) — chỉ khi server có tổ đội */
export function openRoster() {
  if (!useParty.getState().caps) return false;
  useParty.setState((s) => ({ roster: !s.roster, card: null }));
  sfx.uiOpen();
  return true;
}
