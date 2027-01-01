"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft, Check, ChevronDown, ChevronRight, FileText, Loader2, Mic, Pencil, SkipForward, Square, X } from "lucide-react";
import { toast } from "sonner";
import { askQuestionAgain, practiseQuestion, writeBookNote } from "@/actions/redo";
import type { BookItem } from "@/lib/redo/book";
import { isComplete, nextDue, type RedoAnswer } from "@/lib/redo/logic";
import { byNeed, questionNumber, shelfOf, type ShelfKey } from "@/lib/redo/notebook";
import { isPreview } from "@/lib/redo/preview";
import { NOTE_MAX } from "@/lib/redo/reasons";
import { splitOptions, type Flow } from "@/lib/redo/reflow";
import { KINDS, quickRound, ROUND } from "@/lib/redo/shelf";
import { askedKey } from "@/lib/redo/traps";
import { useSpeech } from "./NoteField";
import { FlowView, PieceView, usePiece } from "./QuestionView";
import { GuessBox, ReasonPicker, type SavedNote } from "./ReasonPicker";
import { lookOf, titleOf, type Book } from "./Volume";

const offline = { success: false as const, error: "Mất mạng, em thử lại nhé." };

/** Mỗi phần một màu, một hình, một dòng ngắn để em biết câu của mình nằm ở đâu */
const PARTS: Record<ShelfKey, { c: string; ct?: string; line?: string; icon: React.ReactNode }> = {
  "SO.SLIP": { c: "#eeb041", ct: "#4a2c00", line: "Biết làm mà sơ ý", icon: <><rect x="5" y="5" width="38" height="38" rx="11" className="mo" /><path d="M14 19.5h20M14 28.5h20M29 12.5 19 35.5" /></> },
  forget: { c: "#2c62dd", line: "Từng làm được rồi", icon: <><path d="M15 33a9 9 0 0 1-1.5-17.9A11.5 11.5 0 0 1 35.8 14 9.6 9.6 0 0 1 34 33Z" className="mo" /><path d="M17.5 24h.01M24.5 24h.01M31.5 24h.01" strokeWidth="4" /><path d="M13 39.5h.01" strokeWidth="5" /><path d="M8 44h.01" strokeWidth="3.5" /></> },
  "SO.NEW": { c: "#c7316b", line: "Chưa hiểu dạng này", icon: <><circle cx="24" cy="24" r="19" className="mo" /><path d="M18.5 19a5.6 5.6 0 0 1 11 1.6c0 3.7-5.5 4.4-5.5 8" /><path d="M24 34.5h.01" strokeWidth="4" /></> },
  none: { c: "#74695f", line: "Mở ra để chọn lý do", icon: <><path d="M9 39l2.5-9.5L32 9a4.9 4.9 0 0 1 7 7L18.5 36.5Z" className="mo" /><path d="m28 13 7 7M26 41h14" /></> },
  saved: { c: "#7450d3", icon: <path d="m24 5 5.9 12 13.2 1.9-9.6 9.3 2.3 13.2L24 35.2l-11.8 6.2 2.3-13.2-9.6-9.3L18.1 17Z" className="mo" /> },
  other: { c: "#74695f", icon: <><circle cx="24" cy="24" r="19" className="mo" /><path d="M24 14v12" /><path d="M24 33.5h.01" strokeWidth="4" /></> },
};
const Shape = ({ children }: { children: React.ReactNode }) => <span className="hinh" aria-hidden><svg viewBox="0 0 48 48">{children}</svg></span>;
const Cat = () => <span className="meo" aria-hidden />;
/** "3 câu nhầm lẫn", "1 câu hay" */
const heading = (kind: ShelfKey, n: number) => (kind === "saved" ? `${n} câu hay` : `${n} câu ${KINDS[kind].label.toLowerCase()}`);

interface Round { items: BookItem[]; /** Lượt "Ôn nhanh" do máy chọn */ quick: boolean; /** Bấm quay lại thì về đâu */ kind: ShelfKey | null }
type Start = { kind: ShelfKey } | { items: BookItem[] };

/**
 * Mở một cuốn sổ: em chọn muốn ôn phần nào → các câu của phần đó → tự làm lại từng câu → làm sai thì xem lời giải và ghi điều cần nhớ,
 * làm đúng thì tự quyết câu đã chắc chưa. `start` = vào thẳng một phần, hoặc thẳng một lượt ôn.
 */
export function Review({ title, book, rows, start, wide, preview, latest, onClose, onChange, onPutAway }: {
  title: string; book?: Book; rows: BookItem[]; start?: Start; wide: boolean; preview: boolean; /** Bài em nộp gần nhất, để sổ trống có chỗ tìm câu sai */ latest?: string;
  onClose: () => void; onChange: (id: string, c: Partial<BookItem>) => void; onPutAway: (i: BookItem) => void;
}) {
  const fixed = start && "items" in start ? start.items : null;
  const [kind, setKind] = useState<ShelfKey | null>(start && "kind" in start ? start.kind : null);
  const [round, setRound] = useState<Round | null>(fixed && { items: fixed, quick: false, kind: null });
  const [at, setAt] = useState(0);
  const [results, setResults] = useState<Record<string, boolean>>({});
  /** Câu đã ra trong các lượt ôn nhanh, để "Ôn 3 câu nữa" không ra lại */
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [reasonFor, setReasonFor] = useState<BookItem | null>(null);
  // Giờ lúc mở sổ: số câu ôn nhanh không đổi trong khi em đang nhìn
  const [now] = useState(() => new Date());

  const ordered = useMemo(() => [...rows].sort(byNeed), [rows]);
  const inPart = (k: ShelfKey) => ordered.filter((i) => shelfOf(i) === k);
  const quick = quickRound(rows, now, seen);
  const begin = (items: BookItem[], from: Omit<Round, "items">) => {
    if (!items.length) return;
    setRound({ ...from, items });
    setAt(0);
    setResults({});
    if (from.quick) setSeen((s) => new Set([...s, ...items.map((i) => i.itemId)]));
  };
  const startQuick = () => begin(quick, { quick: true, kind: null });
  const leave = () => { if (fixed) return onClose(); setRound(null); setKind(round?.kind ?? null); };
  const live = (i: BookItem) => rows.find((r) => r.itemId === i.itemId) ?? i;
  const saveReason = (i: BookItem, s: SavedNote) => {
    setReasonFor(null);
    onChange(i.itemId, { reason: s.reason, note: s.note, notedAt: new Date(), dueAt: s.nextDueAt ?? i.dueAt, state: i.state === "done" ? "done" : s.closed ? "noted" : "open", ...(s.closed ? {} : i.state === "noted" ? { doneAt: null } : {}) });
  };

  const close = <button type="button" className="x" onClick={onClose} aria-label="Đóng" data-testid="panel-close"><X size={20} aria-hidden /></button>;
  const tiles = <div className="luoi" data-testid="parts">
    {(["SO.SLIP", "forget", "SO.NEW", "none"] as const).map((k) => <Tile key={k} kind={k} n={inPart(k).length} on={wide && kind === k} onClick={() => setKind(k)} />)}
    <Tile small kind="saved" n={inPart("saved").length} on={wide && kind === "saved"} onClick={() => setKind("saved")} />
    {inPart("other").length > 0 && <Tile small kind="other" n={inPart("other").length} on={wide && kind === "other"} onClick={() => setKind("other")} />}
    <button type="button" className="o t nhanh" disabled={!quick.length} onClick={startQuick} data-testid="quick">
      <Shape><path d="M27 5 10 27h12l-3 16 19-24H26z" fill="currentColor" /></Shape><span className="ten">Ôn nhanh</span><span className="dai">{quick.length}</span>
    </button>
  </div>;
  const ask = <h1>Em muốn ôn lại phần nào?</h1>;
  const list = kind && inPart(kind);

  const body = () => {
    if (round) {
      const item = round.items[at];
      if (item) return <Question key={`${item.itemId} ${at}`} item={live(item)} n={at + 1} total={round.items.length} wide={wide} preview={preview} onBack={leave} onReason={setReasonFor} onChange={onChange} onPutAway={onPutAway}
        onResult={(ok) => setResults((r) => ({ ...r, [item.itemId]: ok }))} onNext={() => setAt(at + 1)} />;
      return <Done round={round} results={results} more={quick.length} wide={wide} onBack={leave} onMore={startQuick} onWrong={() => begin(round.items.filter((i) => results[i.itemId] === false).map(live), { quick: round.quick, kind: round.kind })} />;
    }
    if (!rows.length) return <Empty title={title} book={book} wide={wide} close={close} latest={latest} onClose={onClose} />;
    if (wide) return <>
      <section><div className="hd">{ask}</div>{tiles}</section>
      <section>{kind && list ? <><div className="hd"><h1>{heading(kind, list.length)}</h1>{close}</div><List kind={kind} rows={list} onRound={begin} onReason={setReasonFor} /></>
        : <><div className="hd">{close}</div><div className="giua"><Cat />{book ? <Cover book={book} n={rows.length} /> : <h1>{title}</h1>}</div></>}</section>
    </>;
    if (kind && list) return <><div className="dau"><Back onClick={() => setKind(null)}>Chọn phần khác</Back></div><List kind={kind} rows={list} cat onRound={begin} onReason={setReasonFor} head={<h1>{heading(kind, list.length)}</h1>} /></>;
    return <>
      <div className="top">{book && <span className="bia" style={lookOf(book.skin, book)} aria-hidden />}<strong>{title}<small data-testid="part-count">{rows.length} câu em đã lưu</small></strong>{close}</div>
      <div className="hoi1">{ask}</div>{tiles}
    </>;
  };
  return <Shell title={title} onClose={onClose}>{body()}
    {reasonFor && <Sheet title="Vì sao em sai câu này?" onClose={() => setReasonFor(null)}><Reason item={live(reasonFor)} onSaved={(s) => saveReason(live(reasonFor), s)} /></Sheet>}
  </Shell>;
}

/** Đầy màn hình ở điện thoại; quyển sổ mở hai trang ở máy tính */
function Shell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const before = document.body.style.overflow, from = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[data-testid=sheet], [data-testid=full-view]")) close.current(); };
    addEventListener("keydown", key);
    return () => { document.body.style.overflow = before; removeEventListener("keydown", key); from?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(<div className="sl" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="scr" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} data-testid="panel">{children}</div>
  </div>, document.body);
}

const Back = ({ onClick, children }: { onClick: () => void; children?: React.ReactNode }) => <button type="button" className="ve" onClick={onClick} aria-label={children ? undefined : "Quay lại"} data-testid="back"><ArrowLeft size={22} aria-hidden /><span>{children}</span></button>;

function Tile({ kind, n, on, small, onClick }: { kind: ShelfKey; n: number; on: boolean; small?: boolean; onClick: () => void }) {
  const p = PARTS[kind];
  return <button type="button" className={`o${small ? " t" : ""}`} data-part={kind} aria-pressed={on} disabled={!n} onClick={onClick} style={{ "--c": p.c, "--ct": p.ct ?? "#fff" } as React.CSSProperties}>
    <Shape>{p.icon}</Shape><span className="dai">{n}</span><span className="ten">{KINDS[kind].label}{p.line && !small && <small>{p.line}</small>}</span>
  </button>;
}

function Cover({ book, n }: { book: Book; n: number }) {
  return <span className="khoi" style={lookOf(book.skin, book)}><span className="canh" /><span className="giayt" /><span className="mat" /><span className="nh"><small>Sổ lỗi</small><strong>{book.name}</strong><em>{n ? `${n} câu em đã lưu` : ""}</em></span></span>;
}

/** Các câu của một phần. Câu chưa có lý do thì bấm vào là chọn lý do */
function List({ kind, rows, head, cat, onRound, onReason }: { kind: ShelfKey; rows: BookItem[]; head?: React.ReactNode; cat?: boolean; onRound: (items: BookItem[], from: Omit<Round, "items">) => void; onReason: (i: BookItem) => void }) {
  const n = Math.min(rows.length, ROUND);
  // Bấm một câu: bắt đầu từ câu đó, rồi tới các câu sau
  const from = (k: number) => onRound([...rows.slice(k), ...rows.slice(0, k)].slice(0, ROUND), { quick: false, kind });
  return <>
    <div className="than">{head}
      {rows.length ? <div className="trang" data-testid="part-list">{rows.map((i, k) => <button key={i.itemId} type="button" className="cau" data-item={i.itemId} onClick={() => (kind === "none" ? onReason(i) : from(k))}>
        <b>{questionNumber(i)}<span>{titleOf(i)}</span></b>{i.note ? <span className="tay">{i.note}</span> : <span className="nho">{i.topic ? i.testTitle : ""}</span>}<ChevronRight size={20} aria-hidden />
      </button>)}</div> : <p className="cho">Phần này hết câu rồi.</p>}
      {cat && rows.length < 5 && <div className="nam"><Cat /></div>}
    </div>
    {rows.length > 0 && <div className="chan"><button type="button" className="go" onClick={() => from(0)} data-testid="part-go">{rows.length > ROUND ? `Ôn ${n} câu đầu` : `Ôn ${n} câu này`}</button></div>}
  </>;
}

type Graded = { ok: boolean; right: string; /** Em bấm "Chưa làm được" */ gave: boolean };
const TF = [["T", "Đ", "Đúng"], ["F", "S", "Sai"]] as const;

/** Một câu trong lượt ôn: tự làm → biết đúng sai ngay */
function Question({ item, n, total, wide, preview, onBack, onReason, onChange, onPutAway, onResult, onNext }: {
  item: BookItem; n: number; total: number; wide: boolean; preview: boolean; onBack: () => void; onReason: (i: BookItem) => void;
  onChange: (id: string, c: Partial<BookItem>) => void; onPutAway: (i: BookItem) => void; onResult: (ok: boolean) => void; onNext: () => void;
}) {
  // Câu em làm đúng mà chưa chắc thì lần này gặp câu tương tự; chốt lúc mở câu, không đổi giữa chừng
  const [twin] = useState(() => item.unsure && !!item.twin);
  const q = twin ? item.twin! : item;
  const [answer, setAnswer] = useState<RedoAnswer>({});
  const [done, setDone] = useState<Graded | null>(null);
  const [flip, setFlip] = useState(false);
  const [menu, setMenu] = useState(false);
  const [note, setNote] = useState(item.note ?? "");
  const [busy, start] = useTransition();
  const top = useRef<HTMLDivElement>(null);
  const size = wide ? 23 : 20, width = Math.round((wide ? 460 : 330) * 17 / size);
  const paper = usePiece(item.itemId, twin, "question", width), solution = usePiece(item.itemId, twin, "solution", done ? width : null);
  const group = q.type === "MULTIPLE_CHOICE_GROUP", four = q.type === "MULTIPLE_CHOICE";
  const split = useMemo(() => (paper !== "loading" && paper.piece?.flow && (group || four) ? splitOptions(paper.piece.flow, four ? "ABCD" : "abcdefgh".slice(0, q.subs.length)) : null), [paper, group, four, q.subs.length]);
  useEffect(() => { top.current?.scrollTo(0, 0); }, [done, flip]);

  const ready = item.gradable && isComplete({ type: q.type, subQuestions: q.subs }, answer);
  const last = n === total, self = !item.gradable;
  const check = (a: RedoAnswer | null) => start(async () => {
    // Câu máy không chấm được: em tự so với lời giải
    if (self) return setDone({ ok: true, right: "", gave: false });
    const r = await practiseQuestion(item.itemId, a, twin).catch(() => offline);
    if (!r.success) return void toast.error(r.error);
    setDone({ ok: r.correct, right: r.right, gave: !a });
    onResult(r.correct);
    const now = new Date();
    if (!r.correct) { if (item.saved || item.doneAt || new Date(item.dueAt) <= now) onChange(item.itemId, { state: item.saved ? "saved" : "open", doneAt: null, dueAt: nextDue(now), tries: item.tries + 1, unsure: false }); }
    else if (item.saved || (item.state === "open" && new Date(item.dueAt) <= now)) onChange(item.itemId, { ...(item.saved ? {} : { state: "done" as const, tries: item.tries + 1 }), doneAt: now, unsure: false });
  });
  const again = () => start(async () => {
    const r = preview ? { success: true as const } : await askQuestionAgain(item.itemId, twin).catch(() => offline);
    if (!r.success) return void toast.error(r.error);
    onChange(item.itemId, { state: item.saved ? "saved" : "open", doneAt: null, dueAt: nextDue(new Date()), unsure: !twin });
    if (self) onResult(true);
    onNext();
  });
  const sure = () => { if (self) onResult(true); onPutAway(item); onNext(); };
  const text = note.trim(), changed = text !== (item.note ?? "");
  const keepNote = () => start(async () => {
    if (changed) {
      const r = preview ? { success: true as const } : await writeBookNote(item.itemId, text).catch(() => offline);
      if (!r.success) return void toast.error(r.error);
      onChange(item.itemId, { note: text || null });
    }
    onNext();
  });

  const part = PARTS[shelfOf(item)];
  const tag = <button type="button" className="co" style={{ "--c": part.c, "--ct": part.ct ?? "#fff" } as React.CSSProperties} onClick={() => setMenu(true)} aria-haspopup="menu" data-testid="menu-open">{KINDS[shelfOf(item)].label}<ChevronDown size={17} aria-hidden /></button>;
  const back = <Back onClick={onBack}>{wide ? `Đang ôn ${n}/${total}` : <>Đang ôn {n}/{total}</>}{twin && <em data-testid="twin">Câu tương tự</em>}</Back>;
  const stem = <PieceView shown={paper} label={twin ? "câu tương tự" : item.label} part="question" flow={split?.stem} size={size} />;
  const answers = <Answers q={q} options={split?.options} answer={answer} done={done} size={size - (wide && done ? 3 : 0)} loading={paper === "loading"} only={!wide && !!done?.ok} disabled={busy || !!done} onChange={setAnswer} onEnter={() => ready && !busy && check(answer)} />;
  const solved = <PieceView shown={solution} label={item.label} part="solution" size={size - 1} />;
  const marks = group && done && !done.gave ? done.right.split(", ").filter((r, i) => r.endsWith("Đúng") === (answer.subs?.[q.subs[i]?.id] === "T")).length : 0;
  const said = q.type === "TRUE_FALSE" ? (answer.value === "T" ? "Đúng" : "Sai") : answer.value?.trim();
  const chips = done && !self && <>
    {group && !done.gave ? <span className={`ch ${done.ok ? "xanh" : "do"}`}>Em đúng {marks}/{q.subs.length} ý{done.ok ? <Check aria-hidden /> : <X aria-hidden />}</span>
      : !done.gave && <span className={`ch ${done.ok ? "xanh" : "do"}`}><span>{q.type === "SHORT_ANSWER" ? "Em ghi" : "Em chọn"} {said}</span>{done.ok ? <Check aria-hidden /> : <X aria-hidden />}</span>}
    {done.ok ? <b className="dungroi">Đúng rồi</b> : !(group && !done.gave) && !group && <span className="ch xanh" data-testid="right"><span>Đáp án {done.right}</span><Check aria-hidden /></span>}
  </>;
  const foot = !done ? <div className="chan">
    {self ? <button type="button" className="go" disabled={busy} onClick={() => check(null)} data-testid="round-solution">Xem lời giải</button> : <>
      <button type="button" className="go" disabled={!ready || busy} onClick={() => check(answer)} data-testid="round-check">{busy && <Loader2 size={18} className="animate-spin" aria-hidden />}Kiểm tra</button>
      <button type="button" className="nhe" disabled={busy} onClick={() => check(null)} data-testid="round-giveup">Chưa làm được, xem lời giải</button></>}
  </div> : done.ok ? <div className="chan chac">
    <h2>Em chắc câu này chưa?</h2>
    <button type="button" className="go phu" disabled={busy} onClick={again} data-testid="round-again">Chưa chắc, 3 ngày sau ôn lại</button>
    <button type="button" className="go phu" disabled={busy} onClick={sure} data-testid="round-sure">Chắc rồi, bỏ khỏi sổ</button>
  </div> : <div className="chan"><button type="button" className="go" disabled={busy} onClick={keepNote} data-testid="round-next">{busy && <Loader2 size={18} className="animate-spin" aria-hidden />}{changed ? (last ? "Lưu, xong" : "Lưu, sang câu sau") : last ? "Xong" : "Sang câu sau"}</button></div>;
  const write = done && !done.ok && <><h2 className="ghi">Ghi điều em cần nhớ</h2><RuledNote value={note} onChange={setNote} disabled={busy} /></>;
  const sheet = menu && <Sheet onClose={() => setMenu(false)}><div role="menu" className="viec">
    {!item.saved && <button type="button" role="menuitem" onClick={() => { setMenu(false); onReason(item); }} data-testid="menu-reason"><Pencil size={22} aria-hidden />{item.reason ? "Đổi lý do sai" : "Chọn lý do sai"}</button>}
    {!done && <button type="button" role="menuitem" onClick={onNext} data-testid="menu-skip"><SkipForward size={22} aria-hidden />Để câu này sau</button>}
    {!isPreview(item.itemId) && <Link role="menuitem" href={item.href} prefetch={false}><FileText size={22} aria-hidden />Mở bài đã nộp</Link>}
  </div></Sheet>;
  const data = { "data-testid": "round", "data-item": item.itemId, "data-result": done ? (self ? "tu-so" : done.ok ? "dung" : "sai") : "lam" };

  if (wide) return <>
    <section {...data}><div className="hd">{back}</div><div className="than" ref={top}>{stem}{done && (split || group) && answers}</div></section>
    <section><div className="hd">{chips}{tag}</div>
      {!done ? <div className="than tralo">{!self && answers}</div> : <><div className="trang khung">{solved}</div>{write}</>}
      {foot}</section>
    {sheet}
  </>;
  // Điện thoại: sai thì lời giải hiện trước, đúng thì đề còn nguyên; bấm để đổi qua lại
  const showSolution = !!done && (done.ok && !self ? flip : !flip);
  return <>
    <div className="dau">{back}{tag}</div>
    <div className="than" ref={top} {...data}>
      <div className="trang">
        {done && <div className="kq">{chips}<button type="button" className="doi" onClick={() => setFlip(!flip)} data-testid="flip">{showSolution ? "Xem đề" : "Xem lời giải"}</button></div>}
        {(!group || !done || done.ok || flip) && <div className="trong">{showSolution ? solved : stem}</div>}
      </div>
      {!self && (!done || group || !showSolution) && answers}
      {group && done && !done.ok && !flip && <div className="trang"><div className="trong">{solved}</div></div>}
      {write}
    </div>
    {foot}{sheet}
  </>;
}

/** Ô trả lời. Đề tách được đáp án thì mỗi đáp án là một ô có chữ; không thì chỉ có chữ cái, đề giữ nguyên phía trên */
function Answers({ q, options, answer, done, size, loading, only, disabled, onChange, onEnter }: {
  q: { type: string; subs: { id: string; type: string }[] }; options?: Flow[]; answer: RedoAnswer; done: Graded | null; size: number; loading: boolean; /** Chỉ hiện ô em đã chọn */ only: boolean; disabled: boolean;
  onChange: React.Dispatch<React.SetStateAction<RedoAnswer>>; onEnter: () => void;
}) {
  if (q.type === "MULTIPLE_CHOICE_GROUP") {
    const rights = done?.right.split(", ").map((r) => (r.endsWith("Đúng") ? "T" : "F"));
    return <div className="ds" data-split={!!options}>{q.subs.map((s, i) => {
      const k = "abcdefgh"[i], mine = answer.subs?.[s.id], ok = rights && mine === rights[i];
      return <div key={s.id} className="pb" data-mark={rights ? (ok ? "ok" : done!.gave ? undefined : "no") : undefined}><b>{k}</b>{options ? <FlowView flow={[options[i]]} size={size} /> : <span className="y">Ý {k}</span>}
        <span className="hai">{TF.map(([v, short, long]) => <button key={v} type="button" aria-pressed={mine === v} aria-label={`Ý ${k}: ${long}`} disabled={disabled} data-mark={rights ? (v === rights[i] ? "ok" : mine === v ? "no" : undefined) : undefined}
          onClick={() => onChange((a) => ({ subs: { ...a.subs, [s.id]: v } }))}>{short}</button>)}</span></div>;
    })}</div>;
  }
  if (q.type === "SHORT_ANSWER") return done ? null : <input className="otl" value={answer.value ?? ""} onChange={(e) => onChange({ value: e.target.value })} onKeyDown={(e) => e.key === "Enter" && onEnter()} disabled={disabled} maxLength={200} autoComplete="off" aria-label="Đáp số" placeholder="Nhập đáp số" data-testid="redo-short" />;
  const tf = q.type === "TRUE_FALSE";
  const keys = tf ? TF.map(([v, , long]) => [v, long] as const) : (["A", "B", "C", "D"] as const).map((k) => [k, k] as const);
  const mark = (v: string, label: string) => (!done ? undefined : done.right === (tf ? label : v) ? "ok" : answer.value === v ? "no" : undefined);
  if (loading && !done) return null;
  return <div className={options ? "pas" : "bon"} data-testid="choices">{keys.map(([v, label], i) => only && answer.value !== v ? null : <button key={v} type="button" className={options ? "pb" : undefined} data-key={v} aria-pressed={answer.value === v} data-mark={mark(v, label)} disabled={disabled} onClick={() => onChange({ value: v })}>
    {options ? <><b>{v}</b><FlowView flow={[options[i]]} size={size} /></> : label}{mark(v, label) === "ok" ? <Check aria-label="đáp án đúng" /> : mark(v, label) === "no" ? <X aria-label="em chọn sai" /> : null}
  </button>)}</div>;
}

/** Trang vở kẻ dòng để em gõ hoặc nói */
function RuledNote({ value, onChange, disabled }: { value: string; onChange: (t: string) => void; disabled: boolean }) {
  const { can, on, toggle } = useSpeech(value, onChange);
  return <div className="trang vo"><textarea rows={3} value={value} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.currentTarget.scrollIntoView({ block: "center" })} disabled={disabled || on} maxLength={NOTE_MAX} autoComplete="off" aria-label="Ghi điều em cần nhớ" placeholder={on ? "Đang nghe em nói" : ""} data-testid="remember" />
    {can && <button type="button" className="mic" data-on={on || undefined} disabled={disabled} onClick={toggle} aria-pressed={on} aria-label={on ? "Dừng nghe" : "Bấm để nói"} data-testid="speak">{on ? <Square size={18} fill="currentColor" aria-hidden /> : <Mic size={20} aria-hidden />}</button>}</div>;
}

function Reason({ item, onSaved }: { item: BookItem; onSaved: (s: SavedNote) => void }) {
  const [refused, setRefused] = useState(false);
  return !item.reason && item.guess && !refused ? <GuessBox itemId={item.itemId} guess={item.guess} type={item.type} onSaved={onSaved} onOther={() => setRefused(true)} />
    : <ReasonPicker itemId={item.itemId} area={item.area} reason={item.reason} note={item.note} asked={refused && item.guess ? askedKey(item.guess) : undefined} onSaved={onSaved} />;
}

/** Tấm trượt lên từ cạnh dưới (máy tính: giữa màn hình) */
function Sheet({ title, onClose, children }: { title?: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null), close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  return <div className="tam" data-testid="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}><div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title ?? "Việc khác với câu này"}>{title && <h2>{title}</h2>}{children}</div></div>;
}

function Done({ round, results, more, wide, onBack, onMore, onWrong }: { round: Round; results: Record<string, boolean>; more: number; wide: boolean; onBack: () => void; onMore: () => void; onWrong: () => void }) {
  const all = Object.values(results), right = all.filter(Boolean).length, wrong = all.length - right;
  const head = <div className="xong"><Cat /><h1 data-testid="round-done">{all.length ? `Em ôn xong ${all.length} câu` : "Em để lại ôn sau"}</h1></div>;
  const count = all.length > 0 && <div className="dem"><div><b className="xanhchu">{right}</b>Làm đúng</div><div><b className="dochu">{wrong}</b>Còn sai</div></div>;
  const next = round.quick && more > 0 ? <button type="button" className="go" onClick={onMore} data-testid="round-more">Ôn {more} câu nữa</button>
    : wrong > 0 ? <button type="button" className="go" onClick={onWrong} data-testid="round-wrong">Làm lại {wrong} câu sai</button> : null;
  const foot = <div className="chan">{next}<button type="button" className={next ? "nhe" : "go"} onClick={onBack} data-testid="round-end">Về sổ</button></div>;
  if (wide) return <><section><div className="hd"><Back onClick={onBack} /></div><div className="giua">{head}</div></section><section><div className="hd" /><div className="giua">{count}</div>{foot}</section></>;
  return <><div className="dau"><Back onClick={onBack} /></div><div className="than giua">{head}{count}</div>{foot}</>;
}

/** Sổ chưa có câu nào: chỉ em ba bước để có câu đầu tiên */
function Empty({ title, book, wide, close, latest, onClose }: { title: string; book?: Book; wide: boolean; close: React.ReactNode; latest?: string; onClose: () => void }) {
  const steps = <ol className="b3">
    <li><Shape><path d="M10 7a3 3 0 0 1 3-3h17l8 8v29a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3Z" className="mo" /><path d="M17 22l5 5M22 22l-5 5M28 24.5h5M17 34l2.5 2.5L24 32M28 34.5h5" /></Shape>Tìm câu sai trong bài cũ</li>
    <li><Shape><path d="M12 7a3 3 0 0 1 3-3h18a3 3 0 0 1 3 3v37L24 35 12 44Z" className="mo" /><path d="M24 14v11M18.5 19.5h11" /></Shape><span>Bấm <b>Lưu vào sổ</b></span></li>
    <li><Shape><g stroke="none">{["#eeb041", "#2c62dd", "#c7316b"].map((c, i) => <path key={c} d={`M${i * 17} 8h13v32l-6.5-6-6.5 6Z`} fill={c} />)}</g></Shape>Chọn lý do em sai</li>
  </ol>;
  const go = latest ? <Link className="go" href={latest} prefetch={false} data-testid="open-latest">Mở bài em đã nộp</Link> : <button type="button" className="go" onClick={onClose}>Về kệ sổ</button>;
  const head = <h1 data-testid="book-empty">Sổ chưa có câu nào</h1>;
  if (wide) return <><section><div className="hd">{head}</div>{steps}<div className="chan">{go}</div></section><section><div className="hd">{close}</div><div className="giua"><Cat />{book ? <Cover book={book} n={0} /> : <h1>{title}</h1>}</div></section></>;
  return <><div className="top">{book && <span className="bia" style={lookOf(book.skin, book)} aria-hidden />}<strong>{title}</strong>{close}</div><div className="hoi1">{head}</div><div className="than">{steps}<div className="nam"><Cat /></div></div><div className="chan">{go}</div></>;
}
