"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Bookmark, ChevronRight, NotebookPen, PencilLine, Search, X } from "lucide-react";
import type { ErrorBook, BookItem } from "@/lib/redo/book";
import { EXTRA_PATH, REDO_PATH, REMINDER_DAYS } from "@/lib/redo/config";
import { category, chapterIndex, QUICK_COLORS, searchBook } from "@/lib/redo/notebook";
import { QUICK_REASONS, reasonOf } from "@/lib/redo/reasons";
import { recurringTips } from "@/lib/redo/recurring";
import { isOptional } from "@/lib/redo/traps";
import { dayLabel, isAhead, shortDay } from "./day-label";
import { ReasonPicker, type SavedNote } from "./ReasonPicker";
import "./notebook.css";

export function StudentNotebook({ book, due }: { book: ErrorBook; due: number }) {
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
  const openingBook = useRef(book);
  const [returnItem, setReturnItem] = useState("");
  useEffect(() => {
    const ref = window.history.state?.notebookReturn;
    if (!ref || typeof ref.item !== "string") return;
    const source = openingBook.current.items;
    const item = source.find((i) => i.itemId === ref.item);
    if (!item || (ref.chapter && ref.chapter !== item.chapterId)) return;
    const key = ref.filter === "notes" && item.note ? "notes"
      : ref.filter === "done" && item.state === "done" ? "done"
      : ref.chapter && category(item.reason) === ref.filter ? ref.filter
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
  const items = useMemo(() => book.items.map((i): BookItem => {
    const s = updates[i.itemId];
    if (!s) return i;
    return { ...i, notedAt: book.asOf, reason: s.reason, note: s.note, dueAt: s.nextDueAt ?? i.dueAt,
      state: i.state === "done" ? "done" : s.closed ? "noted" : "open" };
  }), [book.items, book.asOf, updates]);
  const chapters = useMemo(() => chapterIndex(items), [items]);
  const chapter = chapters.find((c) => c.id === selected);
  const scope = useMemo(() => chapter?.rows ?? chapters.flatMap((c) => c.rows).sort((a,b) => +new Date(b.wrongAt) - +new Date(a.wrongAt)), [chapter, chapters]);
  const tips = useMemo(() => recurringTips(scope, book.asOf), [scope, book.asOf]);
  const done = scope.filter((i) => i.state === "done").length;
  const notes = scope.filter((i) => i.note);
  const searching = !!query.trim();
  const rows = searching ? searchBook(scope, query) : scope.filter((i) => filter === "everything" || filter === "all" || (filter === "notes" ? i.note : filter === "done" ? i.state === "done" : category(i.reason) === filter));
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
    setQuery("");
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
    if (filter !== "everything" && filter !== "all" && filter !== "done" && filter !== "notes") setFilter(category(s.reason));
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
  return <main className="sl-wrap">
    <div className="sl-toolbar">
      {overview ? <Link href="/"><ArrowLeft size={17}/> Trang chủ</Link> : <button onClick={() => switchTo("")}><ArrowLeft size={17}/> Mục lục</button>}
      {due > 0 && items.some((i) => i.state === "open" && !isOptional(i.level) && !isAhead(i.dueAt)) &&
        <Link className="sl-action" href={REDO_PATH} prefetch={false}>Thử lại 1 câu <ArrowRight size={17}/></Link>}
    </div>
    <article className="sl-paper">
      <div className="sl-ring" aria-hidden="true"/>
      <header className="sl-head">
        <div className="sl-kicker"><NotebookPen size={18}/> {chapter ? chapter.course || "Sổ lỗi của em" : "Thật Dễ Học Toán"}</div>
        <h1>{chapter?.title ?? "Sổ lỗi của em"}</h1>
        <p>{overview ? "Chọn chương để xem lại từng câu." : chapter ? "Chọn một lý do để xem các câu cùng nhóm." : filter === "everything" ? "Tất cả các chương, từ bài mới nhất." : filter === "notes" ? "Lời nhắn của em trong tất cả các chương." : "Những câu em đã tự làm lại đúng."}</p>
      </header>
      {items.length === 0 ? <p className="sl-empty">Trang đầu tiên đang chờ em. Sau khi nộp bài, những câu cần xem lại sẽ tự vào sổ.</p> : <>
        <div className="sl-summary">
          <button aria-pressed={filter === "all" || filter === "everything"} onClick={() => switchTo(selected, chapter ? "all" : "everything")}><b>{scope.length}</b> {chapter ? "Tất cả" : "Câu trong sổ"}</button>
          <button data-testid="book-tab-done" aria-pressed={filter === "done"} onClick={() => switchTo(selected, "done")}><b>{done}</b> Làm lại đúng</button>
          <button aria-pressed={filter === "notes"} onClick={() => switchTo(selected, "notes")}><b>{notes.length}</b> Lời nhắn</button>
        </div>
        {pending.length > 0 && <div className="sl-drafts">
          <button type="button" data-testid="resume-note" onClick={() => resume(pending[0])}>
            <PencilLine size={16} aria-hidden/> Viết tiếp lời nhắn · {pending[0].label}
          </button>
          <small>{pending.length > 1 ? pending.length + " bản nháp" : pending[0].testTitle} · Chỉ giữ khi em còn mở sổ.</small>
        </div>}
        {overview && items.length > 6 && <div className="sl-search" role="search">
          <Search size={19} aria-hidden/>
          <input ref={searchBox} type="text" inputMode="search" maxLength={120} autoComplete="off"
            value={query} data-testid="book-search" aria-label="Tìm trong sổ" placeholder="Tìm chương, bài, lời nhắn…"
            onChange={(e) => changeSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") changeSearch(""); }}/>
          {query && <button aria-label="Xóa từ tìm kiếm" type="button" onClick={() => { changeSearch(""); searchBox.current?.focus(); }}><X size={18}/></button>}
        </div>}
        {overview && !searching ? <>
          <h2>Mục lục <small>{chapters.length} mục</small></h2>
          <nav aria-label="Chọn chương">{chapters.map((c, index) =>
            <button key={c.id} data-chapter={c.id} className="sl-chapter" onClick={() => switchTo(c.id)}>
              <span className="sl-index">{String(index + 1).padStart(2,"0")}</span>
              <span><strong>{c.title}</strong><small>{[c.course, c.rows.length + " câu", c.done > 0 && c.done + " đã làm lại đúng"].filter(Boolean).join(" · ")}</small></span>
              <ChevronRight size={19}/>
            </button>)}</nav>
        </> : <>
          {chapter && <div className="sl-filters" aria-label="Lọc lý do">
            {QUICK_REASONS.map((r) => <button key={r.code} data-filter={r.code} aria-pressed={filter === r.code} onClick={() => switchTo(selected, filter === r.code ? "all" : r.code)}>
              <span style={{background: QUICK_COLORS[r.code]}}/>{r.label}<b>{chapter.counts.get(r.code) ?? 0}</b>
            </button>)}
            {chapter.counts.has("other") && <button className="sl-other" aria-pressed={filter === "other"} onClick={() => switchTo(selected, filter === "other" ? "all" : "other")}>Lỗi khác hoặc chưa chọn lý do · {chapter.counts.get("other")}</button>}
          </div>}
          <h2 aria-live="polite">{searching ? "Kết quả tìm kiếm" : filter === "notes" ? "Nhắn mình lần sau" : filter === "done" ? "Đã làm lại đúng" : filter === "all" || filter === "everything" ? "Tất cả các câu" : QUICK_REASONS.find((r) => r.code === filter)?.label ?? "Các câu khác"} <small>{rows.length} câu</small></h2>
          {!rows.length && <p className="sl-empty">{searching ? "Chưa tìm thấy câu phù hợp. Em thử gõ vài từ ngắn hơn nhé." : filter === "notes" ? "Khi ghi lỗi, em có thể để lại một lời nhắn ngắn ở đây." : "Chưa có câu nào trong mục này."}</p>}
          <div data-testid="book-list">{rows.slice(0,show).map((i) => {
            const reason = reasonOf(i.reason);
            return <section key={i.itemId} data-item={i.itemId} data-return-item={returnItem === i.itemId ? "" : undefined} className="sl-entry">
              {searching && <button type="button" className="sl-go-chapter" onClick={() => switchTo(i.chapterId)}>{i.chapterTitle} <ChevronRight size={15}/></button>}
              <small>{!chapter && !searching && i.chapterTitle + " · "}{i.testTitle} · {shortDay(i.wrongAt)}</small>
              <h3>{i.label} <span style={{color: QUICK_COLORS[category(i.reason)]}}>{reason?.label ?? "Chưa chọn lý do"}</span></h3>
              {i.note && <blockquote><Bookmark size={16}/><span><b>Nhắn mình lần sau</b>{i.note}</span></blockquote>}
              {reason?.fix && !i.note && <p>{reason.fix}</p>}
              <small>{i.state === "done" && i.doneAt ? "Đã làm lại đúng hôm " + shortDay(i.doneAt) : i.state === "noted" ? "Đã ghi nhận nhầm lẫn" : isOptional(i.level) ? "Nâng cao · Tùy chọn" : isAhead(i.dueAt) ? "Hẹn ôn " + dayLabel(i.dueAt) : "Có thể ôn hôm nay"}</small>
              <div className="sl-tools">
                <Link href={i.href} prefetch={false} onClick={() => remember(i.itemId)}>Xem câu và lời giải <ArrowRight size={15}/></Link>
                <button data-testid="book-edit" aria-expanded={editing === i.itemId} onClick={() => setEditing(editing === i.itemId ? "" : i.itemId)}><PencilLine size={15}/>{editing === i.itemId ? "Đóng" : draftIndex.has(i.itemId) ? "Viết tiếp" : i.reason ? "Sửa ghi chú" : "Ghi lý do"}</button>
              </div>
              {editing === i.itemId && <ReasonPicker itemId={i.itemId} area={i.area} reason={i.reason} note={draftIndex.get(i.itemId) ?? i.note} onDraft={(text) => changeDraft(i, text)} onSaved={(s) => save(i,s)} onCancel={() => setEditing("")}/>}
            </section>;
          })}</div>
          {rows.length > show && <button className="sl-more" onClick={() => setShow(show+6)}>Xem thêm câu</button>}
          {chapter?.rows.some((i) => i.state === "open" && isOptional(i.level) && !isAhead(i.dueAt)) && <Link className="sl-more" href={EXTRA_PATH} prefetch={false}>Thử một câu nâng cao</Link>}
        </>}
        {!searching && filter === "all" && tips.length > 0 && <aside className="sl-tip"><h2>Trước khi nộp bài, em nhớ</h2>{tips.map((t) => <p key={t.code}>{t.fix} <small>Đã ghi ở {t.papers} bài trong {REMINDER_DAYS} ngày qua</small></p>)}</aside>}
      </>}
      <footer>Chỉ em và thầy xem được sổ này.</footer>
    </article>
  </main>;
}
