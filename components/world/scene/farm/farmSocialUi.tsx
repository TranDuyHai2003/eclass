"use client";
/**
 * Làng Bến Mây · F2 — giao diện cộng đồng (máy chủ: realtime/farm.mjs):
 *  • PostPanel "Hộp Thư Lá": thẻ Thư (lá thư, nhận quà một lần) · Viết thư (gửi ai, câu mẫu, dòng chữ ngắn, quà ≤ 5 món) ·
 *    Ghé vườn (danh sách vườn: đang online, số cây chín / khát → Ghé).
 *  • VisitBanner: đang ở vườn bạn — lượt tưới hộ còn lại + nút về vườn mình.
 *  • TradeAsk: lời mời đổi đồ (30 s) · TradePanel: hai khay "Em đưa / Bạn đưa", khoá → xem lại → cùng đồng ý.
 */
import { useEffect, useMemo, useState } from "react";
import { Mail, Sprout, Users } from "lucide-react";
import { useWorld } from "../../store";
import { FN } from "@/lib/world/farm/farmNet";
import { itemInfo } from "@/lib/world/farm/farmSim";
import { ItemIcon, StarIcon } from "./farmIcons";
import { SIM, farmToast, useFarm } from "./farmState";
import { itemLabel } from "./farmTalkUi";
import { claimMail, delMail, leaveVisit, listGardens, openBox, readMail, sendMail, tradeAnswer, tradeOp, tradeSet, useFarmNet, visitGarden, type Mail as MailT } from "./farmNetClient";
import { farmSfx } from "./farmAudio";

/** câu mẫu của thư lá (chỉ số khớp FN.PHRASES ở máy chủ) */
export const LEAF_PHRASES: { vi: string; en: string }[] = [
  { vi: "Chào bạn! Vườn bạn đẹp ghê!", en: "Hi! Your garden looks lovely." },
  { vi: "Cảm ơn bạn tưới hộ vườn mình nha!", en: "Thanks for watering my garden!" },
  { vi: "Gửi bạn chút quà từ vườn mình nè!", en: "A little gift from my garden." },
  { vi: "Mai qua vườn mình chơi nhé!", en: "Come visit my garden tomorrow!" },
  { vi: "Cà chua vườn bạn chín đỏ rồi kìa!", en: "Your tomatoes are ripe and red!" },
  { vi: "Ngày nào cũng nhớ tưới, kẻo cây héo nha!", en: "Water every day, or they'll wilt!" },
  { vi: "Chúc vườn bạn được mùa nha!", en: "Wishing you a bumper harvest!" },
  { vi: "Mình vừa gieo giống mới, háo hức ghê!", en: "I just planted something new. So excited!" },
  { vi: "Ra chợ đổi ít nông sản với mình không?", en: "Want to trade crops at the market?" },
  { vi: "Bến Mây hôm nay trời đẹp ghê!", en: "Ben May has such nice weather today." },
  { vi: "Cần hạt giống không? Mình còn dư nè!", en: "Need seeds? I have extra." },
  { vi: "Hẹn gặp bạn ở hội thả đèn ngoài bến!", en: "See you at the floating lantern festival!" },
];
if (LEAF_PHRASES.length !== FN.PHRASES) throw new Error("LEAF_PHRASES phải khớp FN.PHRASES");

export function Modal({ title, onClose, children, wide = true, vi }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode; wide?: boolean; vi: boolean }) {
  useEffect(() => {
    farmSfx.tick();
  }, []);
  return (
    <div className="fm-modal pointer-events-auto" role="dialog" aria-modal="true" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`fm-panel${wide ? " is-wide" : ""} fm-leafy`}>
        <div className="fm-panel__head">
          <div className="fm-panel__title">{title}</div>
          <button type="button" className="fm-x" aria-label={vi ? "Đóng" : "Close"} onClick={onClose}>
            ×
          </button>
        </div>
        <div className="fm-panel__body fm-scroll" data-scroll-ok>{children}</div>
      </div>
    </div>
  );
}
const closePanel = () => useFarm.setState({ panel: null });
function ago(at: number, vi: boolean) {
  const m = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (m < 1) return vi ? "vừa xong" : "just now";
  if (m < 60) return vi ? `${m} phút trước` : `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return vi ? `${h} giờ trước` : `${h}h ago`;
  return vi ? `${Math.round(h / 24)} ngày trước` : `${Math.round(h / 24)}d ago`;
}

// ───────── Hộp Thư Lá ─────────
export function PostPanel() {
  const vi = useWorld((s) => s.lang === "vi");
  const [tab, setTab] = useState<"box" | "write" | "visit">("box");
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => {
    openBox();
    listGardens();
  }, []);
  const tabs = [
    { k: "box" as const, ico: <Mail size={20} />, vi: "Thư", en: "Letters" },
    { k: "write" as const, ico: <span className="fm-leaf-ico" aria-hidden="true" />, vi: "Viết thư", en: "Write" },
    { k: "visit" as const, ico: <Sprout size={20} />, vi: "Ghé vườn", en: "Visit" },
  ];
  const unread = useFarmNet((s) => s.unread);
  return (
    <Modal vi={vi} onClose={closePanel} title={<span className="fm-panel__name">{vi ? "Hộp Thư Lá" : "Leaf Post"}</span>}>
      <div className="fm-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} className={`fm-tab${tab === t.k ? " is-on" : ""}`} onClick={() => setTab(t.k)}>
            {t.ico}
            <span>{vi ? t.vi : t.en}</span>
            {t.k === "box" && unread > 0 && <i className="fm-badge">{unread}</i>}
          </button>
        ))}
      </div>
      {tab === "box" && <Inbox vi={vi} onReply={(gid) => (setTo(gid), setTab("write"))} />}
      {tab === "write" && <Write vi={vi} to={to} setTo={setTo} />}
      {tab === "visit" && <Gardens vi={vi} onWrite={(gid) => (setTo(gid), setTab("write"))} />}
    </Modal>
  );
}

function Inbox({ vi, onReply }: { vi: boolean; onReply: (gid: string) => void }) {
  const box = useFarmNet((s) => s.box);
  if (!box) return <p className="fm-empty">{vi ? "Đang mở hộp thư…" : "Opening the mailbox…"}</p>;
  if (!box.length) return <p className="fm-empty">{vi ? "Chưa có thư. Ghé vườn bạn bè, tưới hộ hay gửi thư trước nhé!" : "No letters yet. Visit friends, help water, or send the first letter!"}</p>;
  return (
    <ul className="fm-letters">
      {box.map((L, i) => (
        <Letter key={L.id} L={L} vi={vi} i={i} onReply={onReply} />
      ))}
    </ul>
  );
}
function Letter({ L, vi, i, onReply }: { L: MailT; vi: boolean; i: number; onReply: (gid: string) => void }) {
  useEffect(() => {
    if (!L.read && !L.g) readMail(L.id);
  }, [L.id, L.read, L.g]);
  const ph = LEAF_PHRASES[L.p] ?? LEAF_PHRASES[0];
  return (
    <li className={`fm-letter${L.read ? "" : " is-new"}`} style={{ animationDelay: `${i * 40}ms` }}>
      <div className="fm-letter__head">
        <b>{L.name}</b>
        <span>{ago(L.at, vi)}</span>
      </div>
      <p className="fm-letter__phrase">«{ph[vi ? "vi" : "en"]}»</p>
      {L.x && <p className="fm-letter__text">{L.x}</p>}
      <div className="fm-letter__foot">
        {L.g && (
          <span className={`fm-gift-chip${L.got ? " is-got" : ""}`}>
            <ItemIcon item={L.g.k} size={22} />
            {itemLabel(L.g.k, vi)} ×{L.g.n}
          </span>
        )}
        {L.g && !L.got && (
          <button type="button" className="fm-btn is-gold" onClick={() => claimMail(L.id)}>
            {vi ? "Nhận quà" : "Take gift"}
          </button>
        )}
        <button type="button" className="fm-btn" onClick={() => onReply(L.from)}>
          {vi ? "Trả lời" : "Reply"}
        </button>
        {(!L.g || L.got) && (
          <button type="button" className="fm-btn" aria-label={vi ? "Xoá thư" : "Delete letter"} onClick={() => delMail(L.id)}>
            {vi ? "Xoá" : "Delete"}
          </button>
        )}
      </div>
    </li>
  );
}

function Write({ vi, to, setTo }: { vi: boolean; to: string | null; setTo: (g: string | null) => void }) {
  const gardens = useFarmNet((s) => s.gardens);
  const sending = useFarmNet((s) => s.sending);
  useFarm((s) => s.ver);
  const [p, setP] = useState(0);
  const [x, setX] = useState("");
  const [gk, setGk] = useState<string | null>(null);
  const [gn, setGn] = useState(1);
  const items = Object.entries(SIM.s.bag).filter(([k]) => !!itemInfo(k));
  const have = gk ? (SIM.s.bag[gk] ?? 0) : 0;
  const target = gardens?.find((g) => g.gid === to) ?? null;
  const send = () => {
    if (!to) return;
    if (!sendMail(to, p, x, gk ? { k: gk, n: Math.min(gn, have) } : null)) farmToast("Giỏ không đủ món quà này.", "You don't have enough of that gift.", "warn");
    else {
      setX("");
      setGk(null);
      setGn(1);
    }
  };
  return (
    <div className="fm-write">
      <div className="fm-write__row">
        <span className="fm-write__lab">{vi ? "Gửi" : "To"}</span>
        <div className="fm-chips">
          {(gardens ?? []).slice(0, 12).map((g) => (
            <button key={g.gid} type="button" className={`fm-chip${to === g.gid ? " is-on" : ""}`} onClick={() => setTo(g.gid)}>
              {g.on && <i className="fm-dot" aria-hidden="true" />}
              {g.name}
            </button>
          ))}
          {!gardens?.length && <span className="fm-empty">{vi ? "Chưa có vườn nào khác. Mời bạn vào Bến Mây nhé!" : "No other gardens yet. Invite a friend to Ben May!"}</span>}
        </div>
      </div>
      <div className="fm-write__row">
        <span className="fm-write__lab">{vi ? "Lời" : "Note"}</span>
        <div className="fm-chips is-phrases" data-scroll-ok>
          {LEAF_PHRASES.map((ph, i) => (
            <button key={i} type="button" className={`fm-chip${p === i ? " is-on" : ""}`} onClick={() => setP(i)}>
              {ph[vi ? "vi" : "en"]}
            </button>
          ))}
        </div>
      </div>
      <label className="fm-write__row">
        <span className="fm-write__lab">{vi ? "Thêm" : "Add"}</span>
        <input className="fm-input" value={x} maxLength={FN.MAIL_TEXT} onChange={(e) => setX(e.target.value)} placeholder={vi ? "Vài chữ của em (tuỳ chọn, có lọc)" : "A few words (optional, filtered)"} />
      </label>
      <div className="fm-write__row">
        <span className="fm-write__lab">{vi ? "Quà" : "Gift"}</span>
        <div className="fm-chips">
          <button type="button" className={`fm-chip${!gk ? " is-on" : ""}`} onClick={() => setGk(null)}>
            {vi ? "Không" : "None"}
          </button>
          {items.map(([k, n]) => (
            <button key={k} type="button" className={`fm-chip is-item${gk === k ? " is-on" : ""}`} onClick={() => (setGk(k), setGn(1))} aria-label={`${itemLabel(k, vi)} ×${n}`}>
              <ItemIcon item={k} size={20} />
              <small>×{n}</small>
            </button>
          ))}
        </div>
        {gk && (
          <div className="fm-stepper">
            <button type="button" className="fm-btn" onClick={() => setGn(Math.max(1, gn - 1))} aria-label="−">
              −
            </button>
            <b>{Math.min(gn, have)}</b>
            <button type="button" className="fm-btn" onClick={() => setGn(Math.min(FN.GIFT_MAX, have, gn + 1))} aria-label="+">
              +
            </button>
          </div>
        )}
      </div>
      <button type="button" className="fm-btn is-gold is-wide" disabled={!to || !!sending} onClick={send}>
        <span className="fm-leaf-ico" aria-hidden="true" />
        {target ? (vi ? `Gửi lá thư cho ${target.name}` : `Send to ${target.name}`) : vi ? "Chọn người nhận" : "Pick someone"}
      </button>
    </div>
  );
}

function Gardens({ vi, onWrite }: { vi: boolean; onWrite: (gid: string) => void }) {
  const gardens = useFarmNet((s) => s.gardens);
  if (!gardens) return <p className="fm-empty">{vi ? "Đang tìm vườn…" : "Looking for gardens…"}</p>;
  if (!gardens.length) return <p className="fm-empty">{vi ? "Chưa có vườn nào khác. Mời bạn vào Bến Mây nhé!" : "No other gardens yet. Invite a friend to Ben May!"}</p>;
  return (
    <ul className="fm-gardens">
      {gardens.map((g) => (
        <li key={g.gid} className="fm-garden">
          <div className="fm-garden__who">
            <b>
              {g.on && <i className="fm-dot" aria-label={vi ? "đang online" : "online"} />}
              {g.name}
            </b>
            <span className="fm-garden__stats">
              <span>
                <Sprout size={14} /> {g.crops}
              </span>
              {g.ripe > 0 && (
                <span>
                  <StarIcon size={13} /> {g.ripe}
                </span>
              )}
              {g.thirsty > 0 && <span className="is-thirsty">💧 {g.thirsty}</span>}
            </span>
          </div>
          <div className="fm-garden__act">
            <button type="button" className="fm-btn" onClick={() => onWrite(g.gid)} aria-label={vi ? `Viết thư cho ${g.name}` : `Write to ${g.name}`}>
              <Mail size={18} />
            </button>
            <button type="button" className="fm-btn is-gold" onClick={() => visitGarden(g.gid)}>
              {vi ? "Ghé" : "Visit"}
            </button>
          </div>
        </li>
      ))}
      <li className="fm-garden__note">{vi ? `Ở vườn bạn, em chỉ tưới hộ được ô đang khô (tối đa ${FN.HELP_DAY} ô / ngày), không cuốc / gieo / thu được.` : `In a friend's garden you can only water dry plots (up to ${FN.HELP_DAY} a day) — no tilling, planting or harvesting.`}</li>
    </ul>
  );
}

// ───────── đang ghé vườn ─────────
export function VisitBanner() {
  const vi = useWorld((s) => s.lang === "vi");
  const v = useFarmNet((s) => s.visit);
  if (!v) return null;
  return (
    <div className="fm-visit pointer-events-auto" role="status">
      <Sprout size={20} />
      <span className="fm-visit__t">
        <b>{vi ? `Vườn của ${v.name}` : `${v.name}'s garden`}</b>
        <small>{vi ? `Tưới hộ còn ${v.left} lượt hôm nay` : `${v.left} help waterings left today`}</small>
      </span>
      <button type="button" className="fm-btn" onClick={() => leaveVisit()}>
        {vi ? "Về vườn mình" : "Go home"}
      </button>
    </div>
  );
}

// ───────── đổi 1–1 ─────────
export function TradeAsk() {
  const vi = useWorld((s) => s.lang === "vi");
  const a = useFarmNet((s) => s.ask);
  const [left, setLeft] = useState(1);
  useEffect(() => {
    if (!a) return;
    const id = window.setInterval(() => {
      const k = 1 - (performance.now() - a.at) / 30000;
      if (k <= 0) useFarmNet.setState({ ask: null });
      setLeft(Math.max(0, k));
    }, 500);
    return () => window.clearInterval(id);
  }, [a]);
  if (!a) return null;
  return (
    <div className="fm-ask pointer-events-auto" role="alertdialog" aria-label={vi ? "Lời mời đổi đồ" : "Trade request"}>
      <Users size={20} />
      <span className="fm-ask__t">{vi ? `${a.name} muốn đổi nông sản với em` : `${a.name} wants to trade with you`}</span>
      <div className="fm-row">
        <button type="button" className="fm-btn" onClick={() => tradeAnswer(false)}>
          {vi ? "Không" : "No"}
        </button>
        <button type="button" className="fm-btn is-gold" onClick={() => tradeAnswer(true)}>
          {vi ? "Đổi" : "Trade"}
        </button>
      </div>
      <i className="fm-ask__bar" style={{ transform: `scaleX(${left})` }} aria-hidden="true" />
    </div>
  );
}

export function TradePanel() {
  const vi = useWorld((s) => s.lang === "vi");
  const t = useFarmNet((s) => s.trade);
  const name = useFarmNet((s) => s.tradeName);
  useFarm((s) => s.ver);
  const mine = t?.me.items ?? {};
  const bag = useMemo(() => Object.entries(SIM.s.bag).filter(([k]) => !!itemInfo(k)), [t?.rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shake, setShake] = useState(0);
  const [prevRev, setPrevRev] = useState(-1);
  if (t && t.rev !== prevRev) {
    // bên kia đổi đồ làm mình mất khoá → rung khay để thấy
    if (prevRev >= 0 && !t.me.lock && t.stage === "edit") setShake((x) => x + 1);
    setPrevRev(t.rev);
  }
  if (!t) return null;
  const edit = t.stage === "edit";
  const add = (k: string, d: number) => {
    if (!edit) return;
    const next = { ...mine };
    const n = Math.max(0, Math.min(FN.TRADE_N, SIM.s.bag[k] ?? 0, (next[k] ?? 0) + d));
    if (n) next[k] = n;
    else delete next[k];
    if (Object.keys(next).length > FN.TRADE_SLOTS) {
      farmSfx.deny();
      return;
    }
    farmSfx.tick();
    tradeSet(next);
  };
  const tray = (items: Record<string, number>, own: boolean) => {
    const ent = Object.entries(items);
    return (
      <div className="fm-tray__slots">
        {Array.from({ length: FN.TRADE_SLOTS }, (_, i) => {
          const e = ent[i];
          return e ? (
            <button key={e[0]} type="button" className="fm-tslot is-full" disabled={!own || !edit} onClick={() => add(e[0], -1)} aria-label={`${itemLabel(e[0], vi)} ×${e[1]}`}>
              <ItemIcon item={e[0]} size={30} />
              <b>×{e[1]}</b>
              {itemInfo(e[0])?.kind === "crop" && (
                <span className="fm-stars">
                  {[0, 1, 2].map((j) => (
                    <StarIcon key={j} on={j <= itemInfo(e[0])!.q!} size={10} />
                  ))}
                </span>
              )}
            </button>
          ) : (
            <span key={`e${i}`} className="fm-tslot" aria-hidden="true" />
          );
        })}
      </div>
    );
  };
  return (
    <div className="fm-modal pointer-events-auto" role="dialog" aria-modal="true">
      <div className="fm-panel is-wide fm-trade">
        <div className="fm-panel__head">
          <div className="fm-panel__title">
            <Users size={22} />
            <span className="fm-panel__name">{vi ? `Đổi đồ với ${name}` : `Trading with ${name}`}</span>
          </div>
          <button type="button" className="fm-x" aria-label={vi ? "Huỷ đổi" : "Cancel trade"} onClick={() => tradeOp("cancel")}>
            ×
          </button>
        </div>
        <div className="fm-panel__body fm-scroll" data-scroll-ok>
          <div className="fm-trays">
            <div key={shake} className={`fm-tray${t.me.lock ? " is-lock" : ""}${shake ? " is-shake" : ""}`}>
              <div className="fm-tray__head">
                <b>{vi ? "Em đưa" : "You give"}</b>
                <span className={`fm-state${t.me.ok ? " is-ok" : t.me.lock ? " is-lock" : ""}`}>{t.me.ok ? (vi ? "Đã đồng ý" : "Agreed") : t.me.lock ? (vi ? "Đã khoá" : "Locked") : vi ? "Đang bày" : "Choosing"}</span>
              </div>
              {tray(mine, true)}
            </div>
            <span className="fm-trays__arrow" aria-hidden="true">
              ⇄
            </span>
            <div className={`fm-tray is-them${t.them.lock ? " is-lock" : ""}`}>
              <div className="fm-tray__head">
                <b>{vi ? `${name} đưa` : `${name} gives`}</b>
                <span className={`fm-state${t.them.ok ? " is-ok" : t.them.lock ? " is-lock" : ""}`}>{t.them.ok ? (vi ? "Đã đồng ý" : "Agreed") : t.them.lock ? (vi ? "Đã khoá" : "Locked") : vi ? "Đang bày" : "Choosing"}</span>
              </div>
              {tray(t.them.items, false)}
            </div>
          </div>
          {edit && (
            <>
              <p className="fm-hint-line">{vi ? "Chạm món trong giỏ để bày (chạm khay để bớt). Tối đa 4 loại." : "Tap basket items to offer (tap the tray to remove). Up to 4 kinds."}</p>
              <div className="fm-grid is-compact">
                {bag.map(([k, n]) => (
                  <button key={k} type="button" className="fm-card" onClick={() => add(k, 1)} aria-label={`${itemLabel(k, vi)} ×${n}`}>
                    <ItemIcon item={k} size={28} />
                    <span className="fm-card__n">×{n - (mine[k] ?? 0)}</span>
                    <span className="fm-card__label">{itemLabel(k, vi)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {t.stage === "review" && <p className="fm-alert">{vi ? "Xem kỹ hai khay. Cả hai cùng bấm Đồng ý thì mới đổi." : "Check both trays. The trade happens only when you both agree."}</p>}
          <div className="fm-row">
            {edit && !t.me.lock && (
              <button type="button" className="fm-btn is-gold" onClick={() => tradeOp("lock")} disabled={!Object.keys(mine).length && !Object.keys(t.them.items).length}>
                {vi ? "Khoá khay" : "Lock tray"}
              </button>
            )}
            {(t.me.lock || t.stage === "review") && !t.me.ok && (
              <button type="button" className="fm-btn" onClick={() => tradeOp("unlock")}>
                {vi ? "Sửa lại" : "Edit"}
              </button>
            )}
            {t.stage === "review" && !t.me.ok && (
              <button type="button" className="fm-btn is-gold" onClick={() => tradeOp("ok")}>
                {vi ? "Đồng ý đổi" : "Agree"}
              </button>
            )}
            {t.me.ok && <span className="fm-wait">{vi ? `Chờ ${name} đồng ý…` : `Waiting for ${name}…`}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
