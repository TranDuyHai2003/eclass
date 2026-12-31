"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { BookItem } from "@/lib/redo/book";
import { questionNumber, shelfOf, type ShelfKey } from "@/lib/redo/notebook";
import { isPreview } from "@/lib/redo/preview";
import { KINDS, kindCounts } from "@/lib/redo/shelf";
import { askedKey } from "@/lib/redo/traps";
import { KeepNote, useKeep } from "./KeepQuestion";
import { Buddy, Panel } from "./Panel";
import { QuestionView } from "./QuestionView";
import { GuessBox, ReasonPicker, type SavedNote } from "./ReasonPicker";
import { Face, titleOf, type Book } from "./Volume";

/** Mở một cuốn (có `book`) hoặc một hộp gom câu cùng loại ở mọi chương: mỗi lần một câu, lật tới lật lui */
export function OpenBook({ title, kicker, book, rows: all, start, preview, onClose, onRound, onChange, onRemoved, onSure, onTry }: {
  title: string; kicker: string; book?: Book; rows: BookItem[]; /** Câu mở đầu tiên */ start?: string; preview: boolean; onClose: () => void; onRound?: (rows: BookItem[]) => void;
  onChange: (id: string, c: Partial<BookItem>) => void; onRemoved: (id: string) => void; onSure: (i: BookItem) => void; onTry: (i: BookItem) => void;
}) {
  const [filter, setFilter] = useState<ShelfKey | "">("");
  const [index, setIndex] = useState(() => Math.max(0, all.findIndex((i) => i.itemId === start)));
  const [solution, setSolution] = useState<{ id: string; right: string } | null>(null);
  const [later, setLater] = useState<ReadonlySet<string>>(new Set());
  const [writing, setWriting] = useState("");
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  const kinds = kindCounts(all).filter((k) => k.n > 0);
  const rows = filter ? all.filter((i) => shelfOf(i) === filter) : all;
  const at = Math.min(index, rows.length - 1), item = rows[at];

  const go = (to: number) => { if (to < 0 || to >= rows.length) return; setIndex(to); setSolution(null); setWriting(""); };
  const pick = (f: ShelfKey | "") => { setFilter(f); setIndex(0); setSolution(null); setWriting(""); };
  useEffect(() => {
    page.current?.scrollTo(0, 0);
    const on = chips.current?.querySelector<HTMLElement>("[aria-current]");
    if (on) chips.current!.scrollLeft = on.offsetLeft - chips.current!.offsetWidth / 2;
  }, [item?.itemId]);
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("textarea,input,select")) return;
    if (e.key === "ArrowLeft") go(at - 1);
    if (e.key === "ArrowRight") go(at + 1);
  };
  const saved = (i: BookItem, s: SavedNote) => {
    setWriting("");
    const next = { ...i, ...(i.saved ? { note: s.note } : { reason: s.reason, note: s.note, notedAt: new Date(), dueAt: s.nextDueAt ?? i.dueAt, state: i.state === "done" ? "done" as const : s.closed ? "noted" as const : "open" as const }) };
    onChange(i.itemId, next);
    // Câu vừa đổi loại: bỏ lọc để câu vẫn đứng trước mặt em
    if (filter && shelfOf(next) !== filter) { setFilter(""); setIndex(Math.max(0, all.findIndex((x) => x.itemId === i.itemId))); }
  };

  const tabs = (className: string) => <div className={className} role="group" aria-label="Lọc câu">
    {onRound && <button type="button" className="o" onClick={() => onRound(all)} data-testid="round-chapter">Ôn chương này</button>}
    {[{ key: "" as const, label: "Tất cả", color: "#37364a", n: all.length }, ...kinds].map((k) => <button key={k.key} type="button" aria-pressed={filter === k.key} data-filter={k.key || "all"} onClick={() => pick(k.key)} style={{ "--c": k.color } as React.CSSProperties}><i aria-hidden />{k.label} <b>{k.n}</b></button>)}
  </div>;

  return (
    <Panel title={title} kicker={kicker} onClose={onClose} side={book && all.length > 0 && <><Face book={book} />{tabs("loc")}</>}
      foot={item && <>
        <div className="nut">
          <button type="button" className="go" aria-expanded={solution?.id === item.itemId} onClick={() => setSolution(solution ? null : { id: item.itemId, right: "" })} data-testid="solution-toggle">{solution ? "Ẩn lời giải" : "Xem lời giải"}</button>
          <button type="button" className="chac" onClick={() => onSure(item)} data-testid="sure">Em chắc rồi</button>
        </div>
        <div className="lat"><button type="button" disabled={at <= 0} onClick={() => go(at - 1)} data-testid="prev"><ArrowLeft size={18} aria-hidden /> Câu trước</button><span data-testid="page-no">{at + 1} / {rows.length}</span><button type="button" disabled={at >= rows.length - 1} onClick={() => go(at + 1)} data-testid="next">Câu sau <ArrowRight size={18} aria-hidden /></button></div>
      </>}>
      {!item ? <div className="trangc het"><h3>{book && !all.length ? "Cuốn này đang trống" : "Hết câu rồi, em giỏi lắm"}</h3><p>{book && !all.length ? "Câu em sai ở chương này sẽ tự vào đây." : "Những câu ở đây em đều đã chắc."}</p><button type="button" className="go" onClick={onClose}>Về kệ sổ</button></div> : <>
        {book && tabs("locm")}
        <div className="sos" ref={chips}>{rows.map((i, n) => <button key={i.itemId} type="button" aria-current={n === at || undefined} aria-label={`${questionNumber(i)}, ${titleOf(i)}`} onClick={() => go(n)}>{questionNumber(i).replace(/^Câu /, "")}</button>)}</div>
        <div className="trangc" ref={page} tabIndex={0} key={item.itemId} data-item={item.itemId} onKeyDown={onKey}
          onTouchStart={(e) => { swipe.current = (e.target as HTMLElement).closest("textarea,.overflow-x-auto") ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
          onTouchEnd={(e) => {
            const s = swipe.current;
            if (!s) return;
            const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
            if (Math.abs(dx) > 55 && Math.abs(dx) > 2 * Math.abs(dy)) go(at + (dx < 0 ? 1 : -1));
          }}>
          <div><span className="lydo" style={{ color: KINDS[shelfOf(item)].color }}>{book ? KINDS[shelfOf(item)].label : titleOf({ ...item, topic: undefined })}</span><h3>{questionNumber(item)}{item.topic ? `. ${item.topic}` : ""}</h3>{book && <small>{titleOf({ ...item, topic: undefined })}</small>}</div>
          <QuestionView itemId={item.itemId} label={item.label} />
          <Note item={item} open={writing === item.itemId} preview={preview} onOpen={(on) => setWriting(on ? item.itemId : "")} onSaved={(s) => saved(item, s)} onRemoved={() => onRemoved(item.itemId)} />
          {solution?.id === item.itemId && <>
            {solution.right && <p className="dapan" data-testid="right">Đáp án: {solution.right}</p>}
            <QuestionView itemId={item.itemId} label={item.label} part="solution" onRight={(right) => setSolution({ id: item.itemId, right })} />
            {!isPreview(item.itemId) && <Link className="ve" href={item.href} prefetch={false}>Mở bài em đã nộp</Link>}
            {item.gradable && !later.has(item.itemId) && <Buddy say={`${item.saved ? "Câu này hay nè." : "Câu này mình từng sai nè."} ${item.twin ? "Làm thử một câu tương tự với tớ không?" : "Giờ tự làm lại với tớ không?"}`}>
              <button type="button" className="go" onClick={() => onTry(item)} data-testid="buddy-yes">Dạ, làm luôn</button>
              <button type="button" className="nhe" onClick={() => setLater((s) => new Set(s).add(item.itemId))} data-testid="buddy-later">Để sau</button>
            </Buddy>}
          </>}
        </div>
      </>}
    </Panel>
  );
}

/** Lời em ghi cho câu này, bấm để nói hoặc gõ lại */
function Note({ item: i, open, preview, onOpen, onSaved, onRemoved }: { item: BookItem; open: boolean; preview: boolean; onOpen: (on: boolean) => void; onSaved: (s: SavedNote) => void; onRemoved: () => void }) {
  const [refused, setRefused] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const keep = useKeep(i.saved?.attemptId ?? "", i.saved?.questionId ?? "", preview, (m) => (m ? onSaved({ reason: "", note: m.note, closed: false, nextDueAt: null }) : onRemoved()));
  if (!open) return i.note ? <button type="button" className="tay" onClick={() => onOpen(true)} aria-label={`Sửa ghi chú: ${i.note}`} data-testid="note-open">{i.note}</button>
    : <button type="button" className="nhe vua" onClick={() => onOpen(true)} data-testid="note-open">{i.saved ? "Ghi chú cho câu này" : i.reason ? "Ghi thêm" : "Nói lý do em sai"}</button>;
  return <div className="viet" data-testid="note-box">
    {i.saved ? <KeepNote note={i.note} draft={draft ?? undefined} onDraft={setDraft} busy={keep.busy} onSave={(t) => keep.send(true, t)} onRemove={() => keep.send(false)} onCancel={() => onOpen(false)} />
      : !i.reason && i.guess && !refused ? <GuessBox itemId={i.itemId} guess={i.guess} type={i.type} onSaved={onSaved} onOther={() => setRefused(true)} />
      : <ReasonPicker itemId={i.itemId} area={i.area} reason={i.reason} note={draft ?? i.note} asked={refused && i.guess ? askedKey(i.guess) : undefined} onDraft={setDraft} onSaved={onSaved} onCancel={() => onOpen(false)} />}
  </div>;
}
