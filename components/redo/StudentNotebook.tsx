"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Bookmark, ChevronDown, ChevronRight, CircleCheck, PencilLine, RotateCcw, Search, X } from "lucide-react";
import type { ErrorBook, BookItem } from "@/lib/redo/book";
import { EXTRA_PATH, REDO_PATH, REMINDER_DAYS } from "@/lib/redo/config";
import { coverOf } from "@/lib/redo/cover";
import { byNeed, chapterIndex, kindOf, QUICK_COLORS, searchBook } from "@/lib/redo/notebook";
import { QUICK_REASONS, reasonOf } from "@/lib/redo/reasons";
import { recurringTips } from "@/lib/redo/recurring";
import { todayFor, weekNote } from "@/lib/redo/today";
import { askedKey, isOptional } from "@/lib/redo/traps";
import { BookCover, bookTitle, type CoverInfo } from "./BookCover";
import { BookQuestion } from "./BookQuestion";
import { KeepNote, useKeep } from "./KeepQuestion";
import { dayLabel, isAhead, shortDay } from "./day-label";
import { GuessBox, ReasonPicker, type SavedNote } from "./ReasonPicker";

/** Sổ lỗi của em: bìa có tên em, một câu nên thử hôm nay, mục lục theo chương. `preview` = thầy xem thử sổ của em, bấm gì cũng không lưu */
export function StudentNotebook({ book, cover: opened, preview = false }: { book: ErrorBook; cover: CoverInfo; preview?: boolean }) {
  const [cover, setCover] = useState(opened);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [sheetOf, setSheetOf] = useState("");
  const [refused, setRefused] = useState("");
  const all = useMemo(() => [...book.items, ...book.saved], [book]);
  const [query, setQuery] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditor] = useState("");
  // Keep unsaved text only while this notebook is mounted. Typing need not redraw every row.
  const drafts = useRef(new Map<string, string>());
  const [draftIndex, setDraftIndex] = useState<ReadonlyMap<string, string>>(() => new Map());
  const activeEditor = useRef("");
  const setEditing = (id: string) => {
    setDraftIndex(new Map(drafts.current));
    activeEditor.current = id;
    setEditor(id);
  };
  const changeDraft = (item: BookItem, text: string) => {
    if (text === (item.note ?? "")) drafts.current.delete(item.itemId);
    else drafts.current.set(item.itemId, text);
  };
  const [show, setShow] = useState(6);
  const [updates, setUpdates] = useState<Record<string, SavedNote>>({});
  // Keep navigation state in this history entry only, never the question or the student's note.
  const openingBook = useRef(all);
  const [returnItem, setReturnItem] = useState("");
  useEffect(() => {
    const ref = window.history.state?.notebookReturn;
    if (!ref || typeof ref.item !== "string") return;
    const source = openingBook.current;
    const item = source.find((i) => i.itemId === ref.item);
    if (!item || (ref.chapter && ref.chapter !== item.chapterId)) return;
    const key = ref.filter === "saved" && item.saved ? "saved"
      : ref.filter === "notes" && item.note ? "notes"
      : ref.filter === "done" && item.state === "done" ? "done"
      : ref.chapter && kindOf(item) === ref.filter ? ref.filter
      : ref.chapter ? "all" : "everything";
    setSelected(ref.chapter ? item.chapterId : "");
    setFilter(key);
    setShow(Math.max(6, Math.min(source.length, Number.isSafeInteger(ref.limit) ? ref.limit : 6)));
    setReturnItem(item.itemId);
  }, []);
  const remember = (item: string) => {
    window.history.replaceState({ ...window.history.state,
      notebookReturn: { item, chapter: selected, filter, limit: show } }, "");
  };
  const items = useMemo(() => all.filter((i) => !removed.has(i.itemId)).map((i): BookItem => {
    const s = updates[i.itemId];
    if (!s) return i;
    if (i.saved) return { ...i, note: s.note };
    return { ...i, notedAt: book.asOf, reason: s.reason, note: s.note, dueAt: s.nextDueAt ?? i.dueAt,
      state: i.state === "done" ? "done" : s.closed ? "noted" : "open" };
  }), [all, removed, book.asOf, updates]);
  // Thứ tự lấy theo lúc mở sổ: em vừa ghi xong một câu thì câu đó đứng yên, không nhảy chỗ
  const place = useMemo(() => new Map([...all].sort(byNeed).map((i, n) => [i.itemId, n])), [all]);
  const chapters = useMemo(() => {
    const order = (a: BookItem, b: BookItem) => place.get(a.itemId)! - place.get(b.itemId)!;
    return chapterIndex(items).map((c) => ({ ...c, rows: c.rows.sort(order) }));
  }, [items, place]);
  const chapter = chapters.find((c) => c.id === selected);
  const scope = useMemo(() => chapter?.rows ?? chapters.flatMap((c) => c.rows).sort((a, b) => place.get(a.itemId)! - place.get(b.itemId)!), [chapter, chapters, place]);
  const tips = useMemo(() => recurringTips(scope, book.asOf), [scope, book.asOf]);
  const done = scope.filter((i) => i.state === "done").length;
  const notes = scope.filter((i) => i.note);
  const kept = scope.filter((i) => i.saved);
  const now = useMemo(() => new Date(book.asOf), [book.asOf]);
  const today = useMemo(() => todayFor(items, now), [items, now]);
  const searching = !!query.trim();
  const rows = searching ? searchBook(scope, query) : scope.filter((i) => filter === "everything" || filter === "all" || (filter === "notes" ? i.note : filter === "done" ? i.state === "done" : kindOf(i) === filter));
  if (!searching && filter === "done") {
    rows.sort((a, b) => +new Date(b.doneAt ?? b.wrongAt) - +new Date(a.doneAt ?? a.wrongAt));
  }
  useEffect(() => {
    if (!returnItem) return;
    const index = rows.findIndex((row) => row.itemId === returnItem);
    if (index >= show) {
      setShow(index + 1);
      return;
    }
    const frame = requestAnimationFrame(() => {
      const link = document.querySelector<HTMLAnchorElement>("[data-return-item] a");
      link?.focus({ preventScroll: true });
      link?.scrollIntoView({ block: "center" });
      setReturnItem("");
    });
    return () => cancelAnimationFrame(frame);
  }, [returnItem, rows, show]);
  const switchTo = (id: string, key = "all") => {
    if (window.history.state?.notebookReturn) {
      const state = { ...window.history.state };
      delete state.notebookReturn;
      window.history.replaceState(state, "");
    }
    setReturnItem("");
    setQuery(""); setSheetOf(""); setRefused("");
    if (id !== selected) window.scrollTo(0, 0);
    setEditing(""); setShow(6); setSelected(id); setFilter(key);
  };
  const save = (item: BookItem, s: SavedNote) => {
    setUpdates((prev) => ({ ...prev, [item.itemId]: s }));
    drafts.current.delete(item.itemId);
    if (activeEditor.current !== item.itemId) {
      setDraftIndex(new Map(drafts.current));
      return;
    }
    setEditing("");
    if (filter !== "everything" && filter !== "all" && filter !== "done" && filter !== "notes" && !item.saved) setFilter(kindOf({ reason: s.reason, level: item.level }));
    if (filter === "notes" && !s.note) setFilter("all");
  };
  // Render the draft index only on navigation, not on each keystroke.
  const pending = items.filter((i) => i.itemId !== editing && draftIndex.has(i.itemId));
  const resume = (item: BookItem) => {
    const chapterRows = chapters.find((c) => c.id === item.chapterId)?.rows ?? [];
    switchTo(item.chapterId);
    setShow(Math.max(6, chapterRows.findIndex((i) => i.itemId === item.itemId) + 1));
    setEditing(item.itemId);
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLTextAreaElement>(".sl-entry textarea");
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: "center" });
    });
  };
  const overview = !chapter && filter === "all";
  const changeSearch = (value: string) => {
    setEditing("");
    setQuery(value);
    setShow(6);
  };
  const theme = coverOf(cover.color);
  const heading = searching ? "Kết quả tìm kiếm" : filter === "notes" ? "Ghi chú cho lần sau" : filter === "done" ? "Đã làm lại đúng" : filter === "saved" ? "Em tự lưu" : filter === "all" || filter === "everything" ? "Tất cả các câu" : filter === "none" ? "Chưa ghi lý do" : QUICK_REASONS.find((r) => r.code === filter)?.label ?? "Lỗi khác";
  // Nhãn nào chưa có câu thì không bày ra, để trang đỡ rối
  const chips = [
    { key: chapter ? "all" : "everything", n: scope.length, label: "Tất cả", id: "all" },
    ...(chapter ? [{ key: "none", n: chapter.counts.get("none") ?? 0, label: "Chưa ghi lý do", id: "none" }, { key: "other", n: chapter.counts.get("other") ?? 0, label: "Lỗi khác", id: "other" }] : []),
    { key: "done", n: done, label: "Làm lại đúng", id: "done" },
    { key: "saved", n: kept.length, label: "Em tự lưu", id: "saved" },
    { key: "notes", n: notes.length, label: "Ghi chú", id: "notes" },
  ].filter((c) => c.n > 0 || filter === c.key);
  const chipRow = <div className="sl-chips" role="group" aria-label="Xem theo">
    {chips.map((t) => <button key={t.id} data-testid={"book-tab-" + t.id} aria-pressed={!overview && (filter === t.key || (t.id === "all" && filter === "all"))} onClick={() => switchTo(selected, t.key)}>{t.label} <b>{t.n}</b></button>)}
  </div>;
  return <main className="sl-wrap" style={{ "--cover": theme.ink, "--deep": theme.deep } as React.CSSProperties} data-cover-now={theme.id}>
    {preview && <p className="sl-preview" role="status">Thầy đang xem thử sổ của em {cover.name}. Bấm gì cũng không lưu.</p>}
    <div className="sl-toolbar">
      {overview ? <Link href={preview ? "/teacher/redo" : "/"}><ArrowLeft size={18}/> {preview ? "Bảng của thầy" : "Trang chủ"}</Link> : <button onClick={() => switchTo("")}><ArrowLeft size={18}/> Mục lục</button>}
    </div>
    <article className="sl-book">
      {overview && !searching && <BookCover info={cover} week={weekNote(items, now)} preview={preview} onChange={(c) => setCover({ ...cover, ...c })}/>}
      <div className="sl-paper">
      {(!overview || searching) && <header className="sl-head">
        {chapter?.course && <p className="sl-kicker">{chapter.course}</p>}
        <h1>{chapter?.title ?? bookTitle(cover.name)}</h1>
      </header>}
      {items.length === 0 ? <p className="sl-empty">Trang đầu tiên đang chờ em. Nộp bài xong, câu nào cần xem lại sẽ tự vào sổ, em không phải chép.</p> : <>
        {overview && !searching && (today.item ? <section className="sl-today" data-testid="today">
          <p className="sl-kicker">Gợi ý hôm nay</p>
          <h2>{today.item.label}<small>{today.item.testTitle}</small></h2>
          <p>{today.why}</p>
          <div className="sl-today-tools">
            {preview ? <button type="button" className="sl-primary" onClick={() => toast("Em bấm nút này sẽ mở câu này để làm lại.")}>Thử lại câu này <ArrowRight size={18}/></button>
              : <Link className="sl-primary" data-testid="today-go" href={`${REDO_PATH}?cau=${today.item.itemId}`} prefetch={false}>Thử lại câu này <ArrowRight size={18}/></Link>}
          </div>
        </section> : today.nextDueAt && <p className="sl-rest" data-testid="rest"><CircleCheck size={20} aria-hidden/> <span>Hôm nay em không có câu nào phải làm lại. Hẹn em {dayLabel(today.nextDueAt).toLowerCase()}.</span></p>)}
        {pending.length > 0 && <div className="sl-drafts">
          <button type="button" data-testid="resume-note" onClick={() => resume(pending[0])}>
            <PencilLine size={16} aria-hidden/> Viết tiếp ghi chú, {pending[0].label.toLowerCase()}
          </button>
          <small>{pending.length > 1 ? pending.length + " bản nháp" : pending[0].testTitle}. Chỉ giữ khi em còn mở sổ.</small>
        </div>}
        {overview && !searching && filter === "all" && tips.length > 0 && <aside className="sl-tip" data-testid="tips"><h2>Trước khi nộp bài, em nhớ</h2><ul>{tips.map((t) => <li key={t.code}>{t.fix} <small>{t.label}: em đã ghi ở {t.papers} bài trong {REMINDER_DAYS} ngày qua.</small></li>)}</ul></aside>}
        {overview && (items.length > 6 || searching) && <div className="sl-search" role="search">
          <Search size={19} aria-hidden/>
          <input ref={searchBox} type="text" inputMode="search" maxLength={120} autoComplete="off"
            value={query} data-testid="book-search" aria-label="Tìm trong sổ" placeholder="Tìm chương, bài, ghi chú"
            onChange={(e) => changeSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") changeSearch(""); }}/>
          {query && <button aria-label="Xóa từ tìm kiếm" type="button" onClick={() => { changeSearch(""); searchBox.current?.focus(); }}><X size={18}/></button>}
        </div>}
        {overview && !searching ? <>
          <h2 className="sl-toc">Mục lục</h2>
          <nav aria-label="Chọn chương">{chapters.map((c, index) =>
            <button key={c.id} data-chapter={c.id} className="sl-chapter" onClick={() => switchTo(c.id)}>
              <span className="sl-index">{index + 1}</span>
              <span className="sl-chapter-name"><strong>{c.title}</strong><small>{c.done > 0 ? `Đã làm lại đúng ${c.done} câu` : c.course}</small></span>
              <span className="sl-dots" aria-hidden/>
              <span className="sl-count">{c.rows.length} câu</span>
              <ChevronRight size={18} aria-hidden/>
            </button>)}</nav>
          <h2>Xem nhanh</h2>
          {chipRow}
        </> : <>
          {chapter && !searching && <div className="sl-filters" role="group" aria-label="Lọc lý do">
            {QUICK_REASONS.map((r) => <button key={r.code} data-filter={r.code} aria-pressed={filter === r.code} disabled={!chapter.counts.get(r.code)} onClick={() => switchTo(selected, filter === r.code ? "all" : r.code)}>
              <span style={{background: QUICK_COLORS[r.code]}}/>{r.label}<b>{chapter.counts.get(r.code) ?? 0}</b>
            </button>)}
          </div>}
          {!searching && chipRow}
          <h2 aria-live="polite">{heading} <small>{rows.length} câu</small></h2>
          {!rows.length && <p className="sl-empty">{searching ? "Chưa tìm thấy câu phù hợp. Em thử gõ vài từ ngắn hơn nhé." : filter === "notes" ? "Khi ghi lỗi, em có thể viết một ghi chú ngắn. Ghi chú sẽ nằm ở đây." : filter === "saved" ? "Ở màn xem kết quả, gặp câu hay hoặc câu đúng nhờ đoán, em bấm Lưu vào sổ." : "Chưa có câu nào trong mục này."}</p>}
          <div data-testid="book-list">{rows.slice(0,show).map((i) => <Entry key={i.itemId} i={i} preview={preview}
            place={!chapter} onChapter={searching ? () => switchTo(i.chapterId) : undefined}
            returning={returnItem === i.itemId} onLeave={() => remember(i.itemId)}
            sheet={sheetOf === i.itemId} onSheet={() => setSheetOf(sheetOf === i.itemId ? "" : i.itemId)}
            editing={editing === i.itemId} onEdit={(on) => setEditing(on ? i.itemId : "")}
            draft={draftIndex.get(i.itemId)} onDraft={(text) => changeDraft(i, text)}
            refused={refused === i.itemId} onRefuse={() => setRefused(i.itemId)}
            onSaved={(s) => save(i, s)} onRemoved={() => { setEditing(""); setRemoved(new Set([...removed, i.itemId])); }}/>)}</div>
          {rows.length > show && <button className="sl-more" onClick={() => setShow(show+6)}>Xem thêm câu <ChevronDown size={16}/></button>}
          {!preview && chapter?.rows.some((i) => i.state === "open" && isOptional(i.level) && !isAhead(i.dueAt)) && <Link className="sl-more" href={EXTRA_PATH} prefetch={false}>Thử một câu nâng cao</Link>}
        </>}
      </>}
      <footer>Chỉ em và thầy xem được sổ này.</footer>
      </div>
    </article>
  </main>;
}

/** Câu này đang ở đâu: đã làm lại đúng, chờ tới hẹn hay em tự lưu */
const status = (i: BookItem) =>
  i.saved ? "Em tự lưu hôm " + shortDay(i.wrongAt)
    : i.state === "done" && i.doneAt ? "Đã làm lại đúng hôm " + shortDay(i.doneAt)
    : i.state === "noted" ? "Nhầm lẫn, không cần làm lại"
    : isOptional(i.level) ? "Nâng cao, không bắt buộc"
    : isAhead(i.dueAt) ? "Hẹn làm lại " + dayLabel(i.dueAt).toLowerCase() : "Chưa làm lại";

function Entry({ i, preview, place, onChapter, returning, onLeave, sheet, onSheet, editing, onEdit, draft, onDraft, refused, onRefuse, onSaved, onRemoved }: {
  i: BookItem; preview: boolean; /** Ghi kèm tên chương */ place: boolean; onChapter?: () => void; returning: boolean; onLeave: () => void;
  sheet: boolean; onSheet: () => void; editing: boolean; onEdit: (on: boolean) => void; draft?: string; onDraft: (text: string) => void;
  /** Em vừa bấm "sai chỗ khác" ở gợi ý của câu này */ refused: boolean; onRefuse: () => void; onSaved: (s: SavedNote) => void; onRemoved: () => void;
}) {
  const reason = reasonOf(i.reason);
  const due = !preview && i.state === "open" && !isAhead(i.dueAt);
  const asking = !i.reason && !!i.guess && !refused;
  const keep = useKeep(i.saved?.attemptId ?? "", i.saved?.questionId ?? "", preview, (m) => (m ? onSaved({ reason: "", note: m.note, closed: false, nextDueAt: null }) : onRemoved()));
  return <section data-item={i.itemId} data-return-item={returning ? "" : undefined} data-state={i.state} className="sl-entry">
    {onChapter && <button type="button" className="sl-go-chapter" onClick={onChapter}>{i.chapterTitle} <ChevronRight size={15}/></button>}
    <div className="sl-entry-top">
      <h3>{i.label}</h3>
      {i.saved ? <span className="sl-tag" style={{ color: "#8a5a00" }}><Bookmark size={14} aria-hidden/> Em tự lưu</span>
        : reason ? <span className="sl-tag" style={{ color: QUICK_COLORS[kindOf(i)] ?? "#3d5273" }}><i aria-hidden/>{reason.label}</span> : null}
    </div>
    <p className="sl-where">{i.testTitle}{place && !onChapter ? ", " + i.chapterTitle : ""}</p>
    {i.note && !editing && <blockquote>{i.note}</blockquote>}
    {reason?.fix && !i.note && !editing && <p className="sl-fix">{reason.fix}</p>}
    <p className="sl-status">{i.state === "done" && <CircleCheck size={16} aria-hidden/>}{status(i)}</p>
    <div className="sl-tools">
      <button type="button" data-testid="book-open" aria-expanded={sheet} onClick={onSheet}>{sheet ? "Gấp đề" : "Xem đề"} <ChevronDown size={16} className={sheet ? "rotate-180" : ""} aria-hidden/></button>
      {/* Câu chưa làm lại thì mời thử trước; lời giải nằm trong phần Xem đề */}
      {due ? <Link href={`${isOptional(i.level) ? EXTRA_PATH + "&" : REDO_PATH + "?"}cau=${i.itemId}`} prefetch={false} onClick={onLeave} data-testid="book-redo"><RotateCcw size={15} aria-hidden/> Thử lại</Link>
        : <Link href={i.href} prefetch={false} onClick={onLeave}>Lời giải</Link>}
      {(i.state !== "done" || i.reason || i.note) && <button type="button" data-testid="book-edit" aria-expanded={editing} onClick={() => onEdit(!editing)}>{editing ? <X size={15} aria-hidden/> : <PencilLine size={15} aria-hidden/>}{editing ? "Đóng" : draft !== undefined ? "Viết tiếp" : i.saved ? (i.note ? "Sửa" : "Ghi chú") : i.reason ? "Sửa" : "Ghi lý do"}</button>}
    </div>
    {sheet && <>
      <BookQuestion itemId={i.itemId} label={i.label}/>
      {due && <Link className="sl-more" data-testid="book-solution" href={i.href} prefetch={false} onClick={onLeave}>Mở lời giải</Link>}
    </>}
    {editing && <div className="sl-editor">
      {i.saved ? <KeepNote note={i.note} draft={draft} onDraft={onDraft} busy={keep.busy} onSave={(t) => keep.send(true, t)} onRemove={() => keep.send(false)} onCancel={() => onEdit(false)}/>
        : asking ? <GuessBox itemId={i.itemId} guess={i.guess!} type={i.type} onSaved={onSaved} onOther={onRefuse}/>
        : <ReasonPicker itemId={i.itemId} area={i.area} reason={i.reason} note={draft ?? i.note} asked={refused && i.guess ? askedKey(i.guess) : undefined} onDraft={onDraft} onSaved={onSaved} onCancel={() => onEdit(false)}/>}
    </div>}
  </section>;
}
