"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useOptimistic, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Bookmark, ChevronDown, ChevronRight, CircleCheck, NotebookPen, PencilLine, RotateCcw, Search, X } from "lucide-react";
import type { ErrorBook, BookItem } from "@/lib/redo/book";
import { EXTRA_PATH, REDO_PATH, REMINDER_DAYS } from "@/lib/redo/config";
import { chapterName } from "@/lib/redo/chapter-name";
import { coverOf, type CoverInfo } from "@/lib/redo/cover";
import { byNeed, chapterIndex, groupPapers, isSolved, kindOf, questionNumber, questionTitle, searchBook, SHELVES, shelfCounts, shelfOf } from "@/lib/redo/notebook";
import { QUICK_REASONS, reasonOf } from "@/lib/redo/reasons";
import { recurringTips } from "@/lib/redo/recurring";
import { todayFor, weekNote } from "@/lib/redo/today";
import { askedKey, isOptional } from "@/lib/redo/traps";
import { artOf, BookCover } from "./BookCover";
import { BookQuestion, PaperLabels } from "./BookQuestion";
import { KeepNote, useKeep } from "./KeepQuestion";
import { dayLabel, isAhead, shortDay } from "./day-label";
import { GuessBox, ReasonPicker, type SavedNote } from "./ReasonPicker";
import { SavedTry } from "./SavedTry";

/** Số dòng câu hiện lúc đầu trong một ngăn */
const PAGE = 12;
const shelf = (key: string) => SHELVES.find((s) => s.key === key);

/** Sổ lỗi của em: bìa có tên em, một câu nên thử hôm nay, mục lục theo chương; bấm chương thấy các ngăn lỗi, bấm ngăn thấy câu, bấm câu mới thấy đề. `preview` = thầy xem thử sổ của em, bấm gì cũng không lưu */
export function StudentNotebook({ book, cover: opened, preview = false }: { book: ErrorBook; cover: CoverInfo; preview?: boolean }) {
  const [cover, setCover] = useState(opened);
  const [trying, setTrying] = useState<string | null>(null);
  const [labels, setLabels] = useState<Record<string, Record<string, string>>>({});
  const [solved, setSolved] = useState<ReadonlyMap<string, Date>>(new Map());
  const [confirmed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  // Ẩn ngay khi bấm. Nếu máy chủ từ chối, React trả câu và bản nháp về ngăn cũ.
  const [removed, hide] = useOptimistic(confirmed, (ids, id: string) => new Set(ids).add(id));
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
  const [show, setShow] = useState(PAGE);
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
    const term = !ref.chapter && typeof ref.query === "string" ? ref.query.slice(0, 120) : "";
    const key = ref.filter === "notes" && item.note ? "notes"
      : ref.filter === "done" && isSolved(item) ? "done"
      : shelfOf(item);
    setQuery(term);
    setSelected(ref.chapter ? item.chapterId : "");
    setFilter(term.trim() ? "all" : key);
    setShow(Math.max(PAGE, Math.min(source.length, Number.isSafeInteger(ref.limit) ? ref.limit : PAGE)));
    setSheetOf(item.itemId);
    setReturnItem(item.itemId);
  }, []);
  const remember = (item: string) => {
    window.history.replaceState({ ...window.history.state,
      notebookReturn: { item, chapter: selected, filter, query, limit: show } }, "");
  };
  const items = useMemo(() => all.filter((i) => !removed.has(i.itemId)).map((i): BookItem => {
    const s = updates[i.itemId];
    if (i.saved) return { ...i, note: s ? s.note : i.note, doneAt: solved.get(i.itemId) ?? i.doneAt };
    if (!s) return i;
    return { ...i, notedAt: book.asOf, reason: s.reason, note: s.note, dueAt: s.nextDueAt ?? i.dueAt,
      state: i.state === "done" ? "done" : s.closed ? "noted" : "open" };
  }), [all, removed, book.asOf, updates, solved]);
  // Thứ tự lấy theo lúc mở sổ: em vừa ghi xong một câu thì câu đó đứng yên, không nhảy chỗ
  const place = useMemo(() => new Map([...all].sort(byNeed).map((i, n) => [i.itemId, n])), [all]);
  const chapters = useMemo(() => {
    const order = (a: BookItem, b: BookItem) => place.get(a.itemId)! - place.get(b.itemId)!;
    return chapterIndex(items, book.chapters).map((c) => ({ ...c, rows: c.rows.sort(order) }));
  }, [items, place, book.chapters]);
  const chapter = chapters.find((c) => c.id === selected);
  const scope = useMemo(() => chapter?.rows ?? chapters.flatMap((c) => c.rows).sort((a, b) => place.get(a.itemId)! - place.get(b.itemId)!), [chapter, chapters, place]);
  const tips = useMemo(() => recurringTips(scope, book.asOf), [scope, book.asOf]);
  const done = scope.filter(isSolved).length;
  const notes = scope.filter((i) => i.note);
  const now = useMemo(() => new Date(book.asOf), [book.asOf]);
  const weekEnd = useMemo(() => new Date(Math.max(+now, ...Array.from(solved.values(), Number))), [now, solved]);
  const today = useMemo(() => todayFor(items, now), [items, now]);
  const review = chapter && !preview ? todayFor(chapter.rows, now).item : null;
  const todayShelf = today.item && shelf(shelfOf(today.item));
  const searching = !!query.trim();
  let rows = searching ? searchBook(scope, query) : filter === "all" ? scope.slice(0, 0) : scope.filter((i) => (filter === "notes" ? i.note : filter === "done" ? isSolved(i) : shelfOf(i) === filter));
  const headOf = (i: BookItem) => chapter ? "" : nameOf(i.chapterTitle);
  if (!searching && filter !== "done" && !chapter) {
    const heads = [...new Set(chapters.map((c) => nameOf(c.title)))];
    rows.sort((a, b) => heads.indexOf(headOf(a)) - heads.indexOf(headOf(b)));
  }
  if (!searching && filter === "done") {
    rows.sort((a, b) => +new Date(b.doneAt ?? b.wrongAt) - +new Date(a.doneAt ?? a.wrongAt));
  }
  const papers = chapter ? groupPapers(rows) : [];
  const shared = new Map(papers.map(({ items, topic }) => [items[0].testId, topic]));
  if (chapter) rows = papers.flatMap((paper) => paper.items);
  useEffect(() => {
    if (!returnItem) return;
    const index = rows.findIndex((row) => row.itemId === returnItem);
    if (index >= show) {
      setShow(index + 1);
      return;
    }
    const frame = requestAnimationFrame(() => {
      const link = document.querySelector<HTMLElement>("[data-return-item] button");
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
    setTrying(null); setQuery(""); setSheetOf(""); setRefused("");
    if (id !== selected || !chapter) window.scrollTo(0, 0);
    setEditing(""); setShow(PAGE); setSelected(id); setFilter(key);
  };
  const openChapter = (id: string) => {
    const rows = chapters.find((c) => c.id === id)?.rows ?? [];
    switchTo(id, shelfCounts(rows).find((s) => s.n)?.key);
  };
  const save = (item: BookItem, s: SavedNote) => {
    setUpdates((prev) => ({ ...prev, [item.itemId]: s }));
    drafts.current.delete(item.itemId);
    if (activeEditor.current !== item.itemId) {
      setDraftIndex(new Map(drafts.current));
      return;
    }
    setEditing("");
    if (searching && searchBook([{ ...item, note: s.note, reason: s.reason }], query).length) return;
    const to = shelfOf({ ...item, reason: s.reason });
    // Câu vừa ghi chuyển sang đúng ngăn của nó: mở ngăn đó ra để em thấy câu nằm ở đâu
    if (searching || (filter === "notes" ? !s.note : filter !== "done" && filter !== to)) {
      setQuery("");
      setFilter(to);
      setShow(all.length);
      setReturnItem(item.itemId);
    }
  };
  // Render the draft index only on navigation, not on each keystroke.
  const pending = items.filter((i) => i.itemId !== editing && draftIndex.has(i.itemId));
  const resume = (item: BookItem) => {
    switchTo(item.chapterId, shelfOf(item));
    setShow(all.length);
    setSheetOf(item.itemId);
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
    setTrying(null);
    setQuery(value);
    setSheetOf("");
    setShow(PAGE);
  };
  const theme = coverOf(trying ?? cover.color);
  const toggleSheet = (item: BookItem) => {
    const opening = sheetOf !== item.itemId;
    setSheetOf(opening ? item.itemId : "");
    setEditing(opening && item.state !== "done" && shelfOf(item) === "none" ? item.itemId : "");
  };
  const list = () => {
    const seen = rows.slice(0, show);
    return <div className="sl-list" data-testid="book-list">
      {seen.map((i, n) => {
        const head = searching || filter === "done" ? "" : headOf(i);
        const first = chapter && i.testId !== seen[n - 1]?.testId;
        const topic = shared.get(i.testId);
        return <Fragment key={i.itemId}>
          {first && topic && !labels[i.testId] && <PaperLabels itemId={i.itemId}
            onReady={names => setLabels(prev => ({ ...prev, [i.testId]: names }))}/>}
          {first && <h3 className="sl-paper-name">{[topic, shortTitle(i.testTitle)].filter(Boolean).join(" · ")}</h3>}
          {head && (first || n === 0 || headOf(seen[n - 1]) !== head) && <h3 className="sl-group">{head}</h3>}
          <Entry i={i} grouped={!!chapter} showNote={!chapter || filter === "notes"} sharedTopic={labels[i.testId]?.[questionNumber(i)]} preview={preview} place={!chapter && !head} onChapter={searching ? () => openChapter(i.chapterId) : undefined}
            returning={returnItem === i.itemId} onLeave={() => remember(i.itemId)}
            open={sheetOf === i.itemId} onOpen={() => toggleSheet(i)}
            editing={editing === i.itemId} onEdit={(on) => setEditing(on ? i.itemId : "")}
            draft={draftIndex.get(i.itemId)} onDraft={(text) => changeDraft(i, text)}
            refused={refused === i.itemId || draftIndex.has(i.itemId)} onRefuse={() => setRefused(i.itemId)}
            onSaved={(s) => save(i, s)} onSolved={() => setSolved((prev) => new Map(prev).set(i.itemId, new Date()))}
            onRemoving={() => { setDraftIndex(new Map(drafts.current)); hide(i.itemId); }}
            onRemoved={() => {
              drafts.current.delete(i.itemId);
              if (activeEditor.current === i.itemId) setEditing("");
              setRemoved((ids) => new Set(ids).add(i.itemId));
            }}/>
        </Fragment>;
      })}
      {rows.length > show && <button className="sl-more" onClick={() => setShow(show + PAGE)}>Xem thêm {Math.min(PAGE, rows.length - show)} câu <ChevronDown size={16}/></button>}
    </div>;
  };
  const shelves = shelfCounts(scope);
  // Hai cách xem phụ, chỉ hiện khi có câu
  const extra = [
    { key: "done", n: done, label: "Đã làm lại đúng" },
    { key: "notes", n: notes.length, label: "Có ghi chú" },
  ].filter((c) => c.n > 0 || filter === c.key);
  const extraRow = extra.length > 0 && <div className="sl-chips" role="group" aria-label="Xem thêm">
    {extra.map((t) => <button key={t.key} data-testid={"book-tab-" + t.key} aria-pressed={filter === t.key} onClick={() => switchTo(selected, filter === t.key ? "all" : t.key)}>{t.label} <b>{t.n}</b></button>)}
  </div>;
  const title = chapter && chapterName(chapter.title);
  const courses = [...new Set(chapters.map((c) => c.course))];
  const heading = searching ? "Kết quả tìm kiếm" : filter === "notes" ? "Có ghi chú" : filter === "done" ? "Đã làm lại đúng" : shelf(filter)?.label ?? "";
  return <main className="sl-wrap" style={{ "--cover": theme.ink, "--deep": theme.deep, "--ground": theme.ground, "--paper": theme.paper, "--rule": theme.rule, "--bg": theme.bg } as React.CSSProperties} data-cover-now={theme.id}>
    {preview && <p className="sl-preview" role="status">Thầy đang xem thử sổ của em {cover.name}. Bấm gì cũng không lưu.</p>}
    <div className="sl-toolbar">
      {overview && !searching ? <Link href={preview ? "/teacher/redo" : "/"}><ArrowLeft size={18}/> {preview ? "Bảng của thầy" : "Trang chủ"}</Link> : <button onClick={() => switchTo("")}><ArrowLeft size={18}/> Mục lục</button>}
    </div>
    <article className="sl-book">
      {overview && !searching && <BookCover info={cover} trying={trying} week={weekNote(items, weekEnd, true)} preview={preview} onTry={setTrying} onChange={(c) => setCover({ ...cover, ...c })}/>}
      {(!overview || searching) && <div className="sl-strip" style={artOf(theme)} aria-hidden/>}
      <div className="sl-paper">
      {(!overview || searching) && <header className="sl-head">
        {title && <p className="sl-kicker">{[title.no && `Chương ${title.no}`, title.part].filter(Boolean).join(", ") || chapter.course}</p>}
        <h1>{title && !searching ? title.name : heading}</h1>
      </header>}
      {items.length === 0 ? <p className="sl-empty">Trang đầu tiên đang chờ em. Nộp bài xong, câu nào cần xem lại sẽ tự vào sổ, em không phải chép.</p> : <>
        {overview && !searching && (today.item ? <section className="sl-today" data-testid="today" style={{ "--tab": todayShelf?.color } as React.CSSProperties}>
          <p className="sl-kicker">Gợi ý hôm nay <span>{todayShelf?.label}</span></p>
          <h2>{questionNumber(today.item)} · {shortTitle(today.item.testTitle)}<small>{nameOf(today.item.chapterTitle)}</small></h2>
          <div className="sl-today-tools">
            {preview ? <button type="button" className="sl-primary" onClick={() => toast("Em bấm nút này sẽ mở câu này để làm lại.")}>Thử lại câu này <ArrowRight size={18}/></button>
              : <Link className="sl-primary" data-testid="today-go" href={`${REDO_PATH}?cau=${today.item.itemId}`} prefetch={false}>Thử lại câu này <ArrowRight size={18}/></Link>}
          </div>
        </section> : today.nextDueAt && <p className="sl-rest" data-testid="rest"><CircleCheck size={20} aria-hidden/> <span>Hôm nay em không có câu nào phải làm lại. Hẹn em {dayLabel(today.nextDueAt).toLowerCase()}.</span></p>)}
        {pending.length > 0 && <div className="sl-drafts">
          <button type="button" data-testid="resume-note" onClick={() => resume(pending[0])}>
            <PencilLine size={16} aria-hidden/> Viết tiếp ghi chú, {pending[0].label.toLowerCase()}
          </button>
          <small>{pending.length > 1 ? pending.length + " bản nháp" : shortTitle(pending[0].testTitle)}. Chỉ giữ khi em còn mở sổ.</small>
        </div>}
        {overview && <div className="sl-find">
          {!searching && <h2 className="sl-toc">Mục lục</h2>}
          <div className="sl-search" role="search">
            <Search size={19} aria-hidden/>
            <input ref={searchBox} type="text" inputMode="search" maxLength={120} autoComplete="off"
              value={query} data-testid="book-search" aria-label="Tìm trong sổ" placeholder="Tìm trong sổ"
              onChange={(e) => changeSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") changeSearch(""); }}/>
            {query && <button aria-label="Xóa từ tìm kiếm" type="button" onClick={() => { changeSearch(""); searchBox.current?.focus(); }}><X size={18}/></button>}
          </div>
        </div>}
        {overview && !searching && <>
          <nav aria-label="Chọn chương">{chapters.map((c, index) => {
            const t = chapterName(c.title), parts = shelfCounts(c.rows).filter((p) => p.n > 0);
            const inner = <>
              <span className="sl-index">{t.no || <Bookmark size={20} aria-hidden/>}</span>
              <span className="sl-chapter-name"><strong>{t.name}</strong>
                {parts.length > 0 ? <span className="sl-bar" role="img" aria-label={parts.map((p) => `${p.label} ${p.n}`).join(", ")}>{parts.map((p) => <i key={p.key} style={{ flexGrow: p.n, background: p.color }}/>)}</span> : null}
                {t.part && <small>{t.part}</small>}
              </span>
            </>;
            return <Fragment key={c.id}>
              {courses.length > 1 && c.course !== chapters[index - 1]?.course && <h3 className="sl-group">{c.course}</h3>}
              {parts.length > 0 ? <button data-chapter={c.id} className="sl-chapter" onClick={() => openChapter(c.id)}>{inner}<span className="sl-count">{c.rows.length} câu</span><ChevronRight size={18} aria-hidden/></button>
                : <div className="sl-chapter sl-chapter-empty">{inner}</div>}
            </Fragment>;
          })}</nav>
          {tips.length > 0 && <aside className="sl-tip" data-testid="tips"><h2>Trước khi nộp bài, em nhớ</h2><ul>{tips.map((t) => <li key={t.code}>{t.fix} <small>{t.label}: em đã ghi ở {t.papers} bài trong {REMINDER_DAYS} ngày qua.</small></li>)}</ul></aside>}
          <h2 className="sl-toc">Cả cuốn sổ</h2>
          <div className="sl-tiles">{shelves.filter((s) => s.n > 0 || !["none", "other"].includes(s.key)).map((s) =>
            <button key={s.key} data-shelf={s.key} disabled={!s.n} onClick={() => switchTo("", s.key)} style={{ "--tab": s.color } as React.CSSProperties}><b>{s.n}</b><span>{s.label}</span></button>)}</div>
          {extraRow}
        </>}
        {searching ? (rows.length ? list() : <p className="sl-empty">Chưa tìm thấy câu phù hợp. Em thử gõ vài từ ngắn hơn nhé.</p>)
          : chapter ? <>
            <div className="sl-summary">
              <strong>{scope.length} câu</strong>
              {review && <Link className="sl-primary sl-review" data-testid="chapter-go" href={`${REDO_PATH}?cau=${review.itemId}`} prefetch={false}>
                Ôn ngay 1 câu <ArrowRight size={17} aria-hidden/>
              </Link>}
              {extraRow}
            </div>
            {(filter === "done" || filter === "notes") && list()}
            <div className="sl-shelves">{shelves.filter((s) => s.n > 0 || !["none", "other"].includes(s.key)).map((s) => {
              const on = filter === s.key;
              return <section key={s.key} className="sl-shelf" data-on={on || undefined} style={{ "--tab": s.color } as React.CSSProperties}>
                <button type="button" data-shelf={s.key} aria-expanded={on} disabled={!s.n && !on} onClick={() => switchTo(selected, on ? "all" : s.key)}>
                  <span>{s.label}{s.key === "saved" && !s.n && <small>Ở màn kết quả, gặp câu hay em bấm Lưu vào sổ.</small>}</span><b>{s.n}</b><ChevronDown size={18} className={on ? "rotate-180" : ""} aria-hidden/>
                </button>
                {on && (rows.length ? list() : <p className="sl-empty">Ngăn này hết câu rồi.</p>)}
              </section>;
            })}</div>
            {!preview && chapter.rows.some((i) => i.state === "open" && isOptional(i.level) && !isAhead(i.dueAt)) && <Link className="sl-more" href={EXTRA_PATH} prefetch={false}>Thử một câu nâng cao <ChevronRight size={18} aria-hidden/></Link>}
          </> : !overview && (rows.length ? list() : <p className="sl-empty">Ngăn này hết câu rồi.</p>)}
      </>}
      {overview && !searching && <footer>Chỉ em và thầy xem được sổ này.</footer>}
      </div>
    </article>
  </main>;
}

const shortTitle = (title: string) => title.replace(/\s*\(\d+ câu\)\s*$/i, "") || title;
const nameOf = (title: string) => { const t = chapterName(title); return t.no ? `Chương ${t.no}. ${t.name}` : t.name; };
/** Bốn lý do nhanh đã là tên ngăn, chỉ lỗi cụ thể mới cần ghi thêm vào dòng câu */
const detail = (code: string | null) => (QUICK_REASONS.some((q) => q.code === code) ? "" : reasonOf(code)?.label ?? "");

/** Câu này đang ở đâu: đã làm lại đúng, chờ tới hẹn hay em tự lưu */
const status = (i: BookItem) =>
  i.saved ? (i.doneAt ? "Đã tự làm đúng hôm " + shortDay(i.doneAt) : "Em lưu hôm " + shortDay(i.wrongAt))
    : i.state === "done" && i.doneAt ? "Đã làm lại đúng hôm " + shortDay(i.doneAt)
    : i.state === "noted" ? "Nhầm lẫn, không cần làm lại"
    : isOptional(i.level) ? "Nâng cao, không bắt buộc"
    : isAhead(i.dueAt) ? "Hẹn làm lại " + dayLabel(i.dueAt).toLowerCase() : "Tới lượt làm lại";

function Entry({ i, grouped, showNote, sharedTopic, preview, place, onChapter, returning, onLeave, open, onOpen, editing, onEdit, draft, onDraft, refused, onRefuse, onSaved, onSolved, onRemoving, onRemoved }: {
  onRemoving: () => void;
  grouped: boolean; showNote: boolean; sharedTopic?: string;
  i: BookItem; preview: boolean; /** Ghi kèm tên chương */ place: boolean; onChapter?: () => void; returning: boolean; onLeave: () => void;
  open: boolean; onOpen: () => void; editing: boolean; onEdit: (on: boolean) => void; draft?: string; onDraft: (text: string) => void;
  /** Em vừa bấm "sai chỗ khác" ở gợi ý của câu này */ refused: boolean; onRefuse: () => void; onSaved: (s: SavedNote) => void; /** Em vừa tự làm đúng câu hay */ onSolved: () => void; onRemoved: () => void;
}) {
  const reason = reasonOf(i.reason);
  const [tools, setTools] = useState<HTMLDivElement | null>(null);
  const due = !preview && i.state === "open" && !isAhead(i.dueAt);
  const finished = isSolved(i);
  const keep = useKeep(i.saved?.attemptId ?? "", i.saved?.questionId ?? "", preview, (m) => (m ? onSaved({ reason: "", note: m.note, closed: false, nextDueAt: null }) : onRemoved()), onRemoving);
  const line = [!grouped && shortTitle(i.testTitle), place && !onChapter ? nameOf(i.chapterTitle) : "", detail(i.reason)].filter(Boolean).join(" · ");
  const promptFirst = !i.reason && !!i.guess;
  const note = i.note && !editing && <blockquote><NotebookPen size={17} aria-label="Ghi chú"/>{i.note}</blockquote>;
  const editor = editing && <div className="sl-editor">
    {i.saved ? <KeepNote note={i.note} draft={draft} onDraft={onDraft} busy={keep.busy} onSave={(t) => keep.send(true, t)} onRemove={() => keep.send(false)} onCancel={() => onEdit(false)}/>
      : promptFirst && !refused ? <GuessBox itemId={i.itemId} guess={i.guess!} type={i.type} onSaved={onSaved} onOther={onRefuse}/>
      : <ReasonPicker itemId={i.itemId} area={i.area} reason={i.reason} note={draft ?? i.note} asked={refused && i.guess ? askedKey(i.guess) : undefined} onDraft={onDraft} onSaved={onSaved} onCancel={() => onEdit(false)}/>}
  </div>;
  return <section data-item={i.itemId} data-return-item={returning ? "" : undefined} data-state={i.state} data-open={open || undefined} className="sl-entry">
    <div className="sl-row-head">
      <button type="button" className="sl-row" data-testid="book-open" aria-expanded={open} onClick={onOpen}>
        <span className="sl-row-name">
          <strong data-testid={open ? "redo-label" : undefined}>{sharedTopic ? questionNumber(i) + " · " + sharedTopic : questionTitle(i)}</strong>
          {!open && !finished && due && !isOptional(i.level) && <span className="sl-due">Đến hạn ôn</span>}
          {!open && !grouped && line && <small>{line}</small>}
        </span>
        {kindOf(i) === "SO.HIGH" && <span className="sl-high">9–10đ</span>}
        {!open && finished && <CircleCheck className="sl-ok" size={16} aria-label="Đã đúng"/>}
        {!open && !showNote && i.note && <NotebookPen size={17} aria-label="Có ghi chú"/>}
        <ChevronDown size={18} className={open ? "rotate-180" : ""} aria-hidden/>
      </button>
    </div>
    {showNote && !open && note}
    {open && <div className="sl-open">
      {onChapter && <button type="button" className="sl-go-chapter" onClick={onChapter}>{nameOf(i.chapterTitle)} <ChevronRight size={15}/></button>}
      <div className="sl-status">
        <p>{status(i)}{line && <small> · {line}</small>}</p>
        <div className="sl-image-tools" ref={setTools}/>
      </div>
      <BookQuestion itemId={i.itemId} label={i.label} tools={tools}/>
      {i.saved && <SavedTry itemId={i.itemId} q={{ type: i.type, subs: i.saved.subs }} preview={preview} onRight={onSolved}/>}
      {due && <Link className="sl-primary sl-wide" href={`${isOptional(i.level) ? EXTRA_PATH + "&" : REDO_PATH + "?"}cau=${i.itemId}`} prefetch={false} onClick={onLeave} data-testid="book-redo"><RotateCcw size={17} aria-hidden/> Thử lại câu này</Link>}
      {note}
      {reason?.fix && !i.note && !editing && <p className="sl-fix">{reason.fix}</p>}
      {promptFirst && editor}
      <div className="sl-tools">
        <Link href={i.href} prefetch={false} onClick={onLeave} data-testid="book-solution">Mở lời giải</Link>
        {(i.state !== "done" || i.reason || i.note) && <button type="button" data-testid="book-edit" aria-expanded={editing} onClick={() => onEdit(!editing)}>{editing ? <X size={15} aria-hidden/> : <PencilLine size={15} aria-hidden/>}{editing ? "Đóng" : draft !== undefined ? "Viết tiếp" : i.saved ? (i.note ? "Sửa ghi chú" : "Ghi chú") : i.reason ? "Sửa lý do" : "Ghi lý do"}</button>}
      </div>
      {!promptFirst && editor}
    </div>}
  </section>;
}
