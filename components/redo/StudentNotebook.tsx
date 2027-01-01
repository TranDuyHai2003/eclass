"use client";

import "@fontsource-variable/baloo-2/wght.css";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { putAwayQuestion } from "@/actions/redo";
import type { BookItem, ErrorBook } from "@/lib/redo/book";
import type { CoverInfo } from "@/lib/redo/cover";
import { byNeed, chapterIndex, questionNumber, type ShelfKey } from "@/lib/redo/notebook";
import { kindCounts, mixRound, volumeOf } from "@/lib/redo/shelf";
import { todayFor } from "@/lib/redo/today";
import { CoverShop } from "./CoverShop";
import { ChooseChapters } from "./ChooseChapters";
import { Panel } from "./Panel";
import { Review } from "./Review";
import { Face, Spine, titleOf, type Book } from "./Volume";
import { dayLabel } from "./day-label";

type Screen =
  | { at: "book"; id: string } | { at: "box"; kind: ShelfKey } | { at: "recent" } | { at: "shop" } | { at: "choose" }
  | { at: "round"; title: string; items: BookItem[] };

const wide = "(min-width: 761px)";
const watchWide = (cb: () => void) => { const m = matchMedia(wide); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); };
/** Số câu vừa cất em còn lấy lại được */
const KEEP_BACK = 5;
/** Số gáy đứng cạnh bìa; nhiều hơn thì xuống ngăn riêng */
const SPINES = { wide: 5, narrow: 6 };

/** Kệ sổ lỗi của em: mỗi chương một cuốn, bấm cuốn nào mở cuốn đó. `preview` = thầy xem thử, bấm gì cũng không lưu */
export function StudentNotebook({ book, cover: opened, preview = false }: { book: ErrorBook; cover: CoverInfo; preview?: boolean }) {
  const [cover, setCover] = useState(opened);
  const [changes, setChanges] = useState<Record<string, Partial<BookItem>>>({});
  const [front, setFront] = useState("");
  const [screen, setScreen] = useState<Screen | null>(null);
  const isWide = useSyncExternalStore(watchWide, () => matchMedia(wide).matches, () => false);

  const source = useMemo(() => [...book.items, ...book.saved], [book]);
  // Thứ tự lấy theo lúc mở sổ: em vừa ghi xong một câu thì câu đó đứng yên, không nhảy chỗ
  const place = useMemo(() => new Map([...source].sort(byNeed).map((i, n) => [i.itemId, n])), [source]);
  const items = useMemo(() => source.map((i) => ({ ...i, ...changes[i.itemId] })).sort((a, b) => place.get(a.itemId)! - place.get(b.itemId)!), [source, changes, place]);
  const active = useMemo(() => items.filter((i) => !i.putAwayAt), [items]);
  const recent = useMemo(() => items.filter((i) => i.putAwayAt).sort((a, b) => +new Date(b.putAwayAt!) - +new Date(a.putAwayAt!)), [items]);
  const today = useMemo(() => todayFor(active, new Date(book.asOf)), [active, book.asOf]);
  const books = useMemo(() => {
    const all = chapterIndex(active, book.chapters).map((c): Book & { course: string } => ({ id: c.id, course: c.course, soon: c.soon, skin: cover.covers[c.id] ?? "", ...volumeOf(c.id, c.title), rows: c.rows.sort((a, b) => place.get(a.itemId)! - place.get(b.itemId)!) }));
    // Em học hai khoá thì chỉ bày cuốn trống của khoá đang có nhiều câu nhất
    const main = all.filter((b) => book.chapters.some((c) => c.course === b.course)).sort((a, b) => b.rows.length - a.rows.length)[0]?.course;
    return all.filter((b) => b.rows.length || b.course === main);
  }, [active, book.chapters, cover.covers, place]);

  const shown = useMemo(() => {
    const byCount = books.filter((b) => !b.soon).sort((a, b) => b.rows.length - a.rows.length);
    const first = books.find((b) => b.id === front) ?? books.find((b) => b.id === today.item?.chapterId) ?? byCount[0];
    const faces = first ? [first, ...byCount.filter((b) => b !== first)].slice(0, isWide ? 2 : 1) : [];
    const spines = books.filter((b) => !faces.includes(b)), beside = isWide ? SPINES.wide : SPINES.narrow;
    return { faces, beside: spines.slice(0, beside), below: spines.slice(beside) };
  }, [books, front, today.item, isWide]);

  const change = (id: string, c: Partial<BookItem>) => setChanges((all) => ({ ...all, [id]: { ...all[id], ...c } }));
  const close = () => setScreen(null);
  const takeBack = async (item: BookItem) => {
    const before = { putAwayAt: item.putAwayAt };
    change(item.itemId, { putAwayAt: null });
    const r = preview ? { success: true as const } : await putAwayQuestion(item.itemId, false).catch(() => offline);
    if (!r.success) { change(item.itemId, before); toast.error(r.error); }
  };
  const putAway = async (item: BookItem) => {
    change(item.itemId, { putAwayAt: new Date() });
    const r = preview ? { success: true as const } : await putAwayQuestion(item.itemId, true).catch(() => offline);
    if (!r.success) { change(item.itemId, { putAwayAt: null }); return void toast.error(r.error); }
    toast(`Đã bỏ ${questionNumber(item).toLowerCase()} khỏi sổ`, { actionButtonStyle: { marginLeft: "auto", height: 36, padding: "0 14px", borderRadius: 10, background: "#b85a34", color: "#fff", fontSize: 14, fontWeight: 700 }, action: { label: "Lấy lại", onClick: () => void takeBack({ ...item, putAwayAt: new Date() }) } });
  };
  const startRound = (title: string, list: BookItem[]) => list.length ? setScreen({ at: "round", title, items: list }) : void toast("Phần này chưa có câu để ôn.");

  const boxes = kindCounts(active).filter((k) => k.box);
  const name = cover.name.trim().split(/\s+/).pop();
  const openBook = screen?.at === "book" ? books.find((b) => b.id === screen.id) : undefined;
  const review = { wide: isWide, preview, onClose: close, onChange: change, onPutAway: (i: BookItem) => void putAway(i) };
  return (
    <div className="ks" data-testid="bookcase">
      <div className="denday" aria-hidden />
      <main>
        <header className="top">
          {preview && <p className="xemthu" role="status">Thầy đang xem thử sổ của em {cover.name}. Bấm gì cũng không lưu.</p>}
          <Link className="ve" href={preview ? "/teacher/redo" : "/"}><ArrowLeft size={17} aria-hidden /> {preview ? "Bảng của thầy" : "Trang chủ"}</Link>
          <div className="ten">
            <h1>Kệ sổ của {name && cover.name !== "Chưa có tên" ? name : "em"}</h1>
            <p data-testid="book-count">{active.length} câu, đã chắc {recent.length}</p>
          </div>
          {(cover.xu !== null || cover.owned.length > 0 || preview) && shown.faces.length > 0 && <button type="button" className="tiem" onClick={() => setScreen({ at: "shop" })} data-testid="shop-open"><b>Tiệm bìa</b></button>}
          {today.item ? (
            <section className="nay" data-testid="today">
              <div><h2>{questionNumber(today.item)}. {titleOf(today.item)}</h2></div>
              <button type="button" className="go" data-testid="today-go" onClick={() => startRound("Câu hôm nay", [today.item!])}>Ôn câu này</button>
            </section>
          ) : today.nextDueAt && <p className="nghi" data-testid="rest">Hôm nay em không có câu nào tới hẹn. Hẹn em {dayLabel(today.nextDueAt).toLowerCase()}.</p>}
          <span className="gocmeo" aria-hidden />
        </header>
        <div className="tu">
          <span className="meo" aria-hidden />
          {shown.faces.length === 0 && shown.beside.length === 0 ? <p className="trongke">Kệ đang chờ cuốn đầu tiên. Em nộp bài xong, mở phần chữa bài, câu nào muốn giữ thì bấm Lưu vào sổ.</p> : (
            <div className="hang">
              {shown.faces.map((b) => <button key={b.id} type="button" className="so" data-book={b.id} data-front={b.id === shown.faces[0].id || undefined} aria-label={`Mở ${b.name}, ${b.rows.length} câu`} onClick={() => setScreen({ at: "book", id: b.id })}><Face book={b} /></button>)}
              <div className="cum">{shown.beside.map((b, i) => <Spine key={b.id} book={b} i={i} onClick={() => setFront(b.id)} />)}</div>
              <span className="chaucay" aria-hidden />
            </div>
          )}
          <div className="van" />
          {source.length === 0 && shown.faces.length > 0 && <p className="chuaco" data-testid="shelf-empty">Em nộp bài xong, mở phần chữa bài, câu nào muốn giữ thì bấm Lưu vào sổ. Câu sẽ vào đúng quyển của chương đó.</p>}
          {shown.below.length > 0 && <><div className="hang duoi"><div className="cum">{shown.below.map((b, i) => <Spine key={b.id} book={b} i={i} onClick={() => { setFront(b.id); document.querySelector(".ks .tu")?.scrollIntoView({ block: "nearest" }); }} />)}</div></div><div className="van" /></>}
          <div className="tatca"><h2>Tất cả các chương</h2><button type="button" className="go" disabled={!active.length} onClick={() => setScreen({ at: "choose" })} data-testid="round-all">Tổng ôn 10 câu</button></div>
          <div className="hop">{boxes.map((k) => <button key={k.key} type="button" data-shelf={k.key} disabled={!k.n} style={{ "--b": k.box!.bg, "--bb": k.box!.ink } as React.CSSProperties} onClick={() => setScreen({ at: "box", kind: k.key })}><b>{k.n}</b><span>{k.label}</span></button>)}</div>
        </div>
        <span className="den" aria-hidden /><span className="caylon" aria-hidden />
        <div className="san">{recent.length > 0 && <button type="button" onClick={() => setScreen({ at: "recent" })} data-testid="recent">Lấy lại câu vừa bỏ khỏi sổ</button>}</div>
      </main>

      {openBook && <Review key={openBook.id} title={`Sổ lỗi ${openBook.name}`} book={openBook} rows={openBook.rows} latest={preview ? undefined : book.latest[openBook.id] ?? book.latest[""]} {...review} />}
      {screen?.at === "box" && <Review key={screen.kind} title="Mọi chương" rows={active} start={{ kind: screen.kind }} {...review} />}
      {screen?.at === "round" && <Review key={screen.items.map((i) => i.itemId).join()} title={screen.title} rows={active} start={{ items: screen.items }} {...review} />}
      {screen?.at === "recent" && <Panel title="Vừa bỏ khỏi sổ" kicker="Em bấm nhầm thì lấy lại" small onClose={close}>
        <div className="trangc">
          <p>Sổ giữ {KEEP_BACK} câu gần nhất để em lấy lại.</p>
          {recent.slice(0, KEEP_BACK).map((i) => <div className="lay" key={i.itemId}><div><h3>{questionNumber(i)}</h3><small>{titleOf(i)}</small></div><button type="button" className="nhe" onClick={() => void takeBack(i)} data-testid="take-back">Lấy lại</button></div>)}
        </div>
      </Panel>}
      {screen?.at === "shop" && <CoverShop book={shown.faces[0]} info={cover} preview={preview} onClose={close} onChange={(c) => setCover((old) => ({ ...old, ...c }))} />}
      {screen?.at === "choose" && <ChooseChapters books={books.filter((b) => b.rows.length)} onClose={close} onStart={(picked) => startRound("Tổng ôn", mixRound(picked.map((b) => b.rows)))} />}
    </div>
  );
}
const offline = { success: false as const, error: "Mất mạng, em thử lại nhé." };
