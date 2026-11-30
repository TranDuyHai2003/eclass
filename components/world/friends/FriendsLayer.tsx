"use client";
/**
 * Giao diện Bạn bè · online · nhắn riêng (ngoài Canvas, trong .w-root). Chỉ hiện khi server báo "friends" và đang bật.
 *  • Bảng Bạn bè (phím N / nút trên thanh trên phải): thẻ Bạn bè (online trước, realm, Đi tới / Mời tổ / Nhắn), Lời mời,
 *    Đang online (theo realm), Đã chặn; công tắc "Ẩn trạng thái online". Danh sách chia trang (không cuộn dài).
 *  • Cửa sổ nhắn riêng kiểu game: danh sách hội thoại + khung chat, chấm đỏ tin mới, chat nhanh, báo cáo tin.
 *    Điện thoại (390×844): một cột (danh sách ↔ khung chat), ô bấm ≥ 44 px.
 *  • Chuỗi người dùng chỉ hiển thị bằng text React (không HTML). Lỗi trong giao diện này chỉ ẩn phần bạn bè.
 */
import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Ban, ChevronLeft, Ellipsis, EyeOff, Flag, Globe2, Heart, Inbox, MessageCircle, Navigation, Send, ShieldOff, UserCheck, UserMinus, UserPlus, Users, X } from "lucide-react";
import { useWorld } from "../store";
import { GamePanel, GpTabs, PageNav } from "../ui/Paged";
import { HoldButton } from "../ui/HoldButton";
import { realmName, useParty } from "../party/party";
import { canTravel } from "@/lib/world/partyView";
import { isQuick, type QuickId } from "@/lib/world/chatRules";
import { QUICK, QUICK_EMOJI, QUICK_LINES, lineOf } from "@/lib/world/chat";
import { SOCIAL } from "@/lib/world/social/rules";
import { pageOf, seenAgo, sortFriends, type DmMsg, type FriendView } from "@/lib/world/social/view";
import { sfx } from "@/lib/world/sfx";
import { closeFriends, friendInvite, isFriendConn, friendAccept, friendBlock, friendCancel, friendDecline, friendRemove, friendUnblock, friendsBadge, gotoFriend, loadOlder, markRead, openDm, openFriends, partyWithFriend, reportDm, requestWho, sendDm, setHiddenOnline, setTab, toggleFriends, useFriends, type FriendsTab } from "./friends";
import "../party/party.css";
import "./friends.css";

const useVi = () => useWorld((s) => s.lang === "vi");
const isTyping = (e: Event) => {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};
class FriendsGuard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  componentDidCatch(e: unknown) {
    console.error("[friends ui]", e);
  }
  render() {
    return this.state.bad ? null : this.props.children;
  }
}
/** số dòng mỗi trang theo chiều cao khung (điện thoại ngang thấp → ít dòng) */
function usePerPage(): number {
  const [n, setN] = useState(6);
  useEffect(() => {
    const on = () => setN(window.innerHeight < 480 ? 3 : window.innerHeight < 640 ? 4 : 6);
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return n;
}
/** giờ hiện tại, làm mới mỗi 30 s ("5 phút trước") — không gọi Date.now() trong lúc vẽ */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}
function useNarrow(): boolean {
  const [n, setN] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 640px)");
    const on = () => setN(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return n;
}

export function FriendsLayer({ started }: { started: boolean }) {
  const caps = useFriends((s) => s.caps);
  const open = useFriends((s) => s.open);
  const dm = useFriends((s) => s.dm);
  const scene = useWorld((s) => s.scene);
  // phím N: bật / tắt bảng Bạn bè
  useEffect(() => {
    if (!started) return;
    const key = (e: KeyboardEvent) => {
      if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.key.toLowerCase() !== "n") return;
      if (!useFriends.getState().caps || useWorld.getState().overlay) return;
      toggleFriends();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [started]);
  // đổi cảnh → đóng bảng
  useEffect(() => {
    useFriends.setState({ open: false, dm: null });
  }, [scene]);
  if (!started || !caps) return null;
  return (
    <FriendsGuard>
      <div className="w-friends">
        <AnimatePresence>{open && <FriendsPanel key="fp" />}</AnimatePresence>
        <AnimatePresence>{dm !== null && <DmWindow key="dm" />}</AnimatePresence>
      </div>
    </FriendsGuard>
  );
}

/** nút trên thanh trên phải (Hud) — chấm đỏ: tin chưa đọc / lời mời */
export function FriendsButton() {
  const vi = useVi();
  const caps = useFriends((s) => s.caps);
  const badge = useFriends(friendsBadge);
  if (!caps) return null;
  const label = `${vi ? "Bạn bè" : "Friends"} (N)`;
  return (
    <motion.button type="button" whileTap={{ scale: 0.9 }} onClick={() => toggleFriends()} className="w-round relative" aria-label={badge ? `${label} · ${badge}` : label} title={label}>
      <Users strokeWidth={2.2} />
      {badge > 0 && <span className="w-dot" />}
    </motion.button>
  );
}

/** "Kết bạn" trên thẻ người chơi / bảng "Quanh đây" (party/PartyLayer.tsx) — chỉ tài khoản; server kiểm "đã gặp" */
export function AddFriendBtn({ id, compact = false }: { id: string; compact?: boolean }) {
  const vi = useVi();
  const acct = useFriends((s) => s.caps && s.acct);
  const friend = useFriends((s) => isFriendConn(s, id));
  const sent = useFriends((s) => !!s.sentTo[id]);
  if (!acct) return null;
  if (friend) return <span className="w-proster__tag">{vi ? "Bạn bè" : "Friend"}</span>;
  const label = sent ? (vi ? "Đã gửi" : "Sent") : vi ? "Kết bạn" : "Add friend";
  return (
    <button type="button" className={`w-pbtn ${compact ? "is-icon" : ""}`} disabled={sent} onClick={() => friendInvite(id)} aria-label={label} title={label}>
      <Heart strokeWidth={2.4} />
      {!compact && label}
    </button>
  );
}

// ───────────── Bảng Bạn bè ─────────────
function FriendsPanel() {
  const vi = useVi();
  const tab = useFriends((s) => s.tab);
  const acct = useFriends((s) => s.acct);
  const list = useFriends((s) => s.list);
  const unread = list ? list.friends.reduce((n, f) => n + f.unread, 0) : 0;
  const online = list ? list.friends.filter((f) => f.on).length : 0;
  const tabs: { id: FriendsTab; label: string; icon: typeof Users; badge?: number }[] = acct
    ? [
        { id: "friends", label: vi ? "Bạn bè" : "Friends", icon: Users, badge: unread || undefined },
        { id: "inv", label: vi ? "Lời mời" : "Requests", icon: Inbox, badge: list?.inv.length || undefined },
        { id: "who", label: vi ? "Đang online" : "Online", icon: Globe2 },
        { id: "blocked", label: vi ? "Đã chặn" : "Blocked", icon: Ban },
      ]
    : [{ id: "who", label: vi ? "Đang online" : "Online", icon: Globe2 }];
  const cur = acct ? tab : "who";
  useEffect(() => {
    if (!acct && tab !== "who") setTab("who");
  }, [acct, tab]);
  return (
    <GamePanel title={vi ? "Bạn bè" : "Friends"} icon={Users} onClose={closeFriends} tone="#7dd3fc" className="w-frp" extra={<GpTabs tabs={tabs} value={cur} onPick={(t) => setTab(t)} />}>
      <div className="w-gp__pad w-frp__pad">
        {cur === "friends" && (
          <>
            <div className="w-frp__bar">
              <span className="w-frp__count">
                <b>{online}</b> {vi ? "đang online" : "online"} · {list?.friends.length ?? 0}/{list?.max ?? SOCIAL.MAX_FRIENDS}
              </span>
              <HideSwitch />
              <button type="button" className="w-pbtn" onClick={() => openDm("")}>
                <MessageCircle strokeWidth={2.4} />
                {vi ? "Nhắn tin" : "Messages"}
                {unread > 0 && <i className="w-fr-badge">{unread > 99 ? "99+" : unread}</i>}
              </button>
            </div>
            <FriendList />
          </>
        )}
        {cur === "inv" && <Invites />}
        {cur === "who" && <WhoTab />}
        {cur === "blocked" && <Blocked />}
        {!acct && <p className="w-frp__note">{vi ? "Đăng nhập tài khoản học sinh để kết bạn và nhắn tin." : "Sign in with a student account to add friends and message them."}</p>}
      </div>
    </GamePanel>
  );
}

function HideSwitch() {
  const vi = useVi();
  const hidden = useFriends((s) => !!s.list?.hidden);
  return (
    <button type="button" role="switch" aria-checked={hidden} className={`w-fr-switch ${hidden ? "is-on" : ""}`} onClick={() => setHiddenOnline(!hidden)} title={vi ? "Bật để ẩn trạng thái online của em, kể cả với bạn bè" : "When on: nobody sees you online, not even friends"}>
      <EyeOff strokeWidth={2.4} />
      <span>{vi ? "Ẩn trạng thái online" : "Appear offline"}</span>
      <i aria-hidden />
    </button>
  );
}

function FriendList() {
  const vi = useVi();
  const list = useFriends((s) => s.list);
  const per = usePerPage();
  const [page, setPage] = useState(0);
  const sorted = useMemo(() => sortFriends(list?.friends ?? []), [list]);
  if (!list) return <p className="w-frp__empty">{vi ? "Đang tải…" : "Loading…"}</p>;
  if (!sorted.length)
    return (
      <p className="w-frp__empty">
        {vi ? "Chưa có bạn nào. Chạm vào người chơi (hoặc nhìn họ và bấm O), rồi chọn " : "No friends yet. Met someone in game? Tap them (or look at them and press O) → "}
        <b>{vi ? "Kết bạn" : "Add friend"}</b>
      </p>
    );
  const pg = pageOf(sorted, page, per);
  return (
    <>
      <ol className="w-fr-list">
        {pg.items.map((f) => (
          <FriendRow key={f.k} f={f} />
        ))}
      </ol>
      <PageNav page={pg.page} pages={pg.pages} onPage={setPage} />
    </>
  );
}

function FriendRow({ f }: { f: FriendView }) {
  const vi = useVi();
  const scene = useWorld((s) => s.scene);
  const partyCaps = useParty((s) => s.caps);
  const inParty = useParty((s) => !!s.view?.members.some((m) => m.id === f.id));
  const [more, setMore] = useState(false);
  const now = useNow();
  const here = f.on && f.realm === scene;
  const status = f.on ? (f.realm ? `${realmName(f.realm)}${here ? (vi ? " · cùng khu" : " · here") : ""}` : vi ? "Đang online" : "Online") : seenAgo(f.seen, now, vi);
  return (
    <li className={`w-fr-row ${f.on ? "is-on" : ""}`}>
      <i className="w-fr-dot" aria-hidden />
      <span className="w-fr-row__txt">
        <b>{f.name || "…"}</b>
        <small>{status}</small>
      </span>
      {more ? (
        <>
          <HoldButton className="w-pbtn is-warn" label={vi ? "Giữ để huỷ kết bạn" : "Hold to remove friend"} ms={800} onDone={() => (friendRemove(f.k), setMore(false))}>
            <UserMinus strokeWidth={2.4} />
            <span className="w-fr-hide-sm">{vi ? "Huỷ kết bạn" : "Remove"}</span>
          </HoldButton>
          <HoldButton className="w-pbtn is-warn" label={vi ? "Giữ để chặn" : "Hold to block"} ms={800} onDone={() => (friendBlock(f.k), setMore(false))}>
            <Ban strokeWidth={2.4} />
            <span className="w-fr-hide-sm">{vi ? "Chặn" : "Block"}</span>
          </HoldButton>
        </>
      ) : (
        <>
          {f.on && canTravel(f.realm) && !here && (
            <button type="button" className="w-pbtn is-go" onClick={() => gotoFriend(f)} aria-label={vi ? `Đi tới chỗ ${f.name}` : `Go to ${f.name}`}>
              <Navigation strokeWidth={2.4} />
              <span className="w-fr-hide-sm">{vi ? "Đi tới" : "Go to"}</span>
            </button>
          )}
          {f.on && f.id && partyCaps && !inParty && (
            <button type="button" className="w-pbtn is-icon" onClick={() => partyWithFriend(f)} aria-label={vi ? "Mời vào tổ" : "Invite to party"} title={vi ? "Mời vào tổ" : "Invite to party"}>
              <UserPlus strokeWidth={2.4} />
            </button>
          )}
          <button type="button" className="w-pbtn is-icon" onClick={() => openDm(f.k)} aria-label={vi ? `Nhắn tin cho ${f.name}` : `Message ${f.name}`} title={vi ? "Nhắn tin" : "Message"}>
            <MessageCircle strokeWidth={2.4} />
            {f.unread > 0 && <i className="w-fr-badge is-corner">{f.unread > 99 ? "99+" : f.unread}</i>}
          </button>
        </>
      )}
      <button type="button" className="w-pbtn is-icon" aria-label={more ? (vi ? "Đóng" : "Close") : vi ? "Tuỳ chọn" : "More"} aria-expanded={more} onClick={() => setMore((v) => !v)}>
        {more ? <X strokeWidth={2.6} /> : <Ellipsis strokeWidth={2.4} />}
      </button>
    </li>
  );
}

function Invites() {
  const vi = useVi();
  const list = useFriends((s) => s.list);
  const per = usePerPage();
  const [page, setPage] = useState(0);
  if (!list) return <p className="w-frp__empty">{vi ? "Đang tải…" : "Loading…"}</p>;
  const rows = [...list.inv.map((p) => ({ ...p, dir: "in" as const })), ...list.out.map((p) => ({ ...p, dir: "out" as const }))];
  if (!rows.length) return <p className="w-frp__empty">{vi ? "Chưa có lời mời." : "No friend requests."}</p>;
  const pg = pageOf(rows, page, per);
  return (
    <>
      <ol className="w-fr-list">
        {pg.items.map((p) => (
          <li key={`${p.dir}-${p.k}`} className="w-fr-row">
            <i className={`w-fr-dot ${p.dir === "in" ? "is-in" : ""}`} aria-hidden />
            <span className="w-fr-row__txt">
              <b>{p.name || "…"}</b>
              <small>{p.dir === "in" ? (vi ? "muốn kết bạn với em" : "wants to be friends") : vi ? "Đã gửi · chờ trả lời" : "Sent · waiting"}</small>
            </span>
            {p.dir === "in" ? (
              <>
                <button type="button" className="w-pbtn is-go" onClick={() => friendAccept(p.k)}>
                  <UserCheck strokeWidth={2.4} />
                  {vi ? "Đồng ý" : "Accept"}
                </button>
                <button type="button" className="w-pbtn is-icon" aria-label={vi ? "Từ chối" : "Decline"} title={vi ? "Từ chối" : "Decline"} onClick={() => friendDecline(p.k)}>
                  <X strokeWidth={2.6} />
                </button>
                <HoldButton className="w-pbtn is-icon is-warn" label={vi ? "Giữ để chặn" : "Hold to block"} ms={800} onDone={() => friendBlock(p.k)}>
                  <Ban strokeWidth={2.4} />
                </HoldButton>
              </>
            ) : (
              <button type="button" className="w-pbtn" onClick={() => friendCancel(p.k)}>
                <X strokeWidth={2.6} />
                {vi ? "Huỷ lời mời" : "Cancel"}
              </button>
            )}
          </li>
        ))}
      </ol>
      <PageNav page={pg.page} pages={pg.pages} onPage={setPage} />
    </>
  );
}

function WhoTab() {
  const vi = useVi();
  const who = useFriends((s) => s.who);
  const scene = useWorld((s) => s.scene);
  useEffect(() => {
    if (!useFriends.getState().who) requestWho(0);
  }, []);
  if (!who) return <p className="w-frp__empty">{vi ? "Đang tải…" : "Loading…"}</p>;
  const realms = Object.entries(who.n).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div className="w-fr-realms" aria-label={vi ? "Số người theo khu" : "Players per realm"}>
        <span className="w-fr-chip is-tot">
          <Globe2 strokeWidth={2.4} />
          <b>{who.tot}</b> {vi ? "người" : "online"}
        </span>
        {realms.map(([r, n]) => (
          <span key={r} className={`w-fr-chip ${r === scene ? "is-here" : ""}`}>
            {realmName(r)} <b>{n}</b>
          </span>
        ))}
      </div>
      {who.list.length === 0 ? (
        <p className="w-frp__empty">{vi ? "Chưa có ai khác online." : "Nobody else is online right now."}</p>
      ) : (
        <ol className="w-fr-list is-who">
          {who.list.map((e, i) => (
            <li key={`${who.pg}-${i}`} className="w-fr-row is-on">
              <i className="w-fr-dot" aria-hidden />
              <span className="w-fr-row__txt">
                <b>{e.name}</b>
                <small>{realmName(e.realm)}</small>
              </span>
              {e.fr && <span className="w-proster__tag">{vi ? "Bạn bè" : "Friend"}</span>}
            </li>
          ))}
        </ol>
      )}
      <PageNav page={who.pg} pages={who.pages} onPage={(p) => requestWho(p)} />
      <p className="w-frp__note">{vi ? "Người bật “Ẩn trạng thái online” không hiện ở đây." : "Players who appear offline aren't listed."}</p>
    </>
  );
}

function Blocked() {
  const vi = useVi();
  const list = useFriends((s) => s.list);
  const per = usePerPage();
  const [page, setPage] = useState(0);
  if (!list) return <p className="w-frp__empty">{vi ? "Đang tải…" : "Loading…"}</p>;
  if (!list.blocked.length) return <p className="w-frp__empty">{vi ? "Em chưa chặn ai. Người bị chặn không gửi được lời mời hay tin nhắn cho em." : "You haven't blocked anyone. Blocked players can't send you requests or messages."}</p>;
  const pg = pageOf(list.blocked, page, per);
  return (
    <>
      <ol className="w-fr-list">
        {pg.items.map((b) => (
          <li key={b.k} className="w-fr-row">
            <i className="w-fr-dot is-block" aria-hidden />
            <span className="w-fr-row__txt">
              <b>{b.name || "…"}</b>
              <small>{vi ? "Đã chặn" : "Blocked"}</small>
            </span>
            <HoldButton className="w-pbtn" label={vi ? "Giữ để bỏ chặn" : "Hold to unblock"} ms={700} onDone={() => friendUnblock(b.k)}>
              <ShieldOff strokeWidth={2.4} />
              {vi ? "Bỏ chặn" : "Unblock"}
            </HoldButton>
          </li>
        ))}
      </ol>
      <PageNav page={pg.page} pages={pg.pages} onPage={setPage} />
    </>
  );
}

// ───────────── Nhắn riêng ─────────────
function DmWindow() {
  const vi = useVi();
  const dm = useFriends((s) => s.dm);
  const narrow = useNarrow();
  const close = () => useFriends.setState({ dm: null });
  const showList = !narrow || !dm;
  const showChat = !!dm;
  return (
    <GamePanel title={vi ? "Tin nhắn" : "Messages"} icon={MessageCircle} onClose={close} tone="#7dd3fc" size="lg" className="w-dmw">
      <div className={`w-dmw__body ${narrow ? "is-narrow" : ""}`}>
        {showList && <Convos />}
        {showChat ? <Chat k={dm!} narrow={narrow} /> : !narrow && <p className="w-dmw__hint">{vi ? "Chọn một bạn để nhắn tin." : "Pick a friend to chat with."}</p>}
      </div>
    </GamePanel>
  );
}

function Convos() {
  const vi = useVi();
  const list = useFriends((s) => s.list);
  const dm = useFriends((s) => s.dm);
  const dms = useFriends((s) => s.dms);
  const friends = useMemo(() => {
    const last = (k: string) => dms[k]?.[dms[k].length - 1]?.at ?? 0;
    return [...(list?.friends ?? [])].sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || last(b.k) - last(a.k) || Number(b.on) - Number(a.on) || a.name.localeCompare(b.name, "vi"));
  }, [list, dms]);
  return (
    <nav className="w-dmw__list" aria-label={vi ? "Hội thoại" : "Conversations"}>
      {friends.length === 0 && <p className="w-frp__empty">{vi ? "Kết bạn để nhắn tin nhé!" : "Add friends first to message them."}</p>}
      {friends.map((f) => {
        const lastMsg = dms[f.k]?.[dms[f.k].length - 1];
        return (
          <button key={f.k} type="button" className={`w-dmw__conv ${f.k === dm ? "is-on" : ""} ${f.on ? "is-online" : ""}`} onClick={() => openDm(f.k)}>
            <i className="w-fr-dot" aria-hidden />
            <span className="w-fr-row__txt">
              <b>{f.name || "…"}</b>
              <small>{lastMsg ? `${lastMsg.o ? (vi ? "Em: " : "You: ") : ""}${msgLine(lastMsg, vi)}` : f.on ? (vi ? "Đang online" : "Online") : vi ? "Ngoại tuyến" : "Offline"}</small>
            </span>
            {f.unread > 0 && <i className="w-fr-badge">{f.unread > 99 ? "99+" : f.unread}</i>}
          </button>
        );
      })}
    </nav>
  );
}
const msgLine = (d: { text: string | null; q: string | null }, vi: boolean) => (d.q && isQuick(d.q) ? lineOf({ q: d.q as QuickId }, vi ? "vi" : "en") : (d.text ?? ""));
const hhmm = (t: number) => {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

function Chat({ k, narrow }: { k: string; narrow: boolean }) {
  const vi = useVi();
  const f = useFriends((s) => s.list?.friends.find((x) => x.k === k) ?? null);
  const msgs = useFriends((s) => s.dms[k]);
  const more = useFriends((s) => !!s.more[k]);
  const pending = useFriends((s) => s.pending);
  const reported = useFriends((s) => s.reported);
  const [text, setText] = useState("");
  const [quick, setQuick] = useState(false);
  const now = useNow();
  const scene = useWorld((s) => s.scene);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const mine = pending.filter((p) => p.k === k);
  // tin mới → cuộn xuống cuối (trừ khi đang đọc tin cũ phía trên)
  useLayoutEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs, mine.length, k]);
  useEffect(() => {
    stick.current = true;
    setText("");
    markRead(k);
  }, [k]);
  useEffect(() => {
    if (msgs?.length) markRead(k);
  }, [msgs, k]);
  if (!f)
    return (
      <section className="w-dmw__chat">
        <p className="w-frp__empty">{vi ? "Em và bạn ấy không còn là bạn bè." : "You're no longer friends."}</p>
      </section>
    );
  const submit = () => {
    const t = text.trim();
    if (!t) return;
    if (sendDm(k, { text: t })) {
      setText("");
      stick.current = true;
      sfx.click();
    }
  };
  const quickSend = (q: QuickId) => {
    if (sendDm(k, { q })) {
      setQuick(false);
      stick.current = true;
    }
  };
  return (
    <section className="w-dmw__chat" aria-label={vi ? `Nhắn tin với ${f.name}` : `Chat with ${f.name}`}>
      <header className="w-dmw__head">
        {narrow && (
          <button type="button" className="w-pbtn is-icon" aria-label={vi ? "Quay lại" : "Back"} onClick={() => useFriends.setState({ dm: "" })}>
            <ChevronLeft strokeWidth={2.6} />
          </button>
        )}
        <i className={`w-fr-dot ${f.on ? "is-live" : ""}`} aria-hidden />
        <span className="w-fr-row__txt">
          <b>{f.name}</b>
          <small>{f.on ? (f.realm ? realmName(f.realm) : vi ? "Đang online" : "Online") : seenAgo(f.seen, now, vi)}</small>
        </span>
        {f.on && canTravel(f.realm) && f.realm !== scene && (
          <button type="button" className="w-pbtn is-go" onClick={() => gotoFriend(f)}>
            <Navigation strokeWidth={2.4} />
            <span className="w-fr-hide-sm">{vi ? "Đi tới" : "Go to"}</span>
          </button>
        )}
        <button type="button" className="w-pbtn is-icon" aria-label={vi ? "Bạn bè" : "Friends list"} title={vi ? "Bạn bè" : "Friends list"} onClick={() => openFriends("friends")}>
          <Users strokeWidth={2.4} />
        </button>
      </header>
      <div
        className="w-dmw__msgs"
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {more && (
          <button type="button" className="w-pbtn w-dmw__older" onClick={() => ((stick.current = false), loadOlder(k))}>
            {vi ? "Xem tin cũ" : "Load older"}
          </button>
        )}
        {!msgs?.length && !mine.length && <p className="w-dmw__hint">{vi ? "Gửi lời chào nhé! Tin nhắn được lọc như trong chat chung." : "Say hi! Messages are filtered like public chat."}</p>}
        {msgs?.map((d) => (
          <Bubble key={d.id} d={d} vi={vi} reported={reported[d.id]} />
        ))}
        {mine.map((p) => (
          <div key={`p${p.c}`} className="w-dmb is-me is-pending">
            <span className="w-dmb__t">{msgLine(p, vi)}</span>
          </div>
        ))}
      </div>
      <AnimatePresence>
        {quick && (
          <motion.div className="w-dmw__quick" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={{ duration: 0.14 }}>
            {[...QUICK_LINES, ...QUICK_EMOJI].map((q) => (
              <button key={q} type="button" className={`w-dmw__q ${QUICK[q].emoji ? "is-emoji" : ""}`} onClick={() => quickSend(q)}>
                {QUICK[q][vi ? "vi" : "en"]}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <form
        className="w-dmw__send"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <button type="button" className={`w-pbtn is-icon ${quick ? "is-go" : ""}`} aria-label={vi ? "Chat nhanh" : "Quick chat"} aria-expanded={quick} onClick={() => setQuick((v) => !v)}>
          <span aria-hidden>💬</span>
        </button>
        <input
          className="w-dmw__input"
          value={text}
          maxLength={SOCIAL.DM_LEN}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder={vi ? `Nhắn cho ${f.name}…` : `Message ${f.name}…`}
          aria-label={vi ? "Nội dung tin nhắn" : "Message text"}
          enterKeyHint="send"
          autoComplete="off"
        />
        <button type="submit" className="w-pbtn is-go is-icon" aria-label={vi ? "Gửi" : "Send"} disabled={!text.trim()}>
          <Send strokeWidth={2.4} />
        </button>
      </form>
    </section>
  );
}

function Bubble({ d, vi, reported }: { d: DmMsg; vi: boolean; reported: boolean | undefined }) {
  const emoji = !!d.q && isQuick(d.q) && !!QUICK[d.q as QuickId].emoji;
  return (
    <div className={`w-dmb ${d.o ? "is-me" : ""} ${emoji ? "is-emoji" : ""} ${d.q ? "is-quick" : ""}`}>
      <span className="w-dmb__t">{msgLine(d, vi)}</span>
      <time className="w-dmb__at">{hhmm(d.at)}</time>
      {!d.o && (
        <HoldButton className="w-dmb__rep" label={reported ? (vi ? "Đã báo cáo" : "Reported") : vi ? "Giữ để báo cáo tin này" : "Hold to report this message"} ms={700} disabled={reported !== undefined} onDone={() => reportDm(d.id)}>
          <Flag strokeWidth={2.4} />
        </HoldButton>
      )}
    </div>
  );
}
