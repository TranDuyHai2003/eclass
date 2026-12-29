"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronDown, Mountain, Wrench, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { BookItem, ErrorBook } from "@/lib/redo/book";
import { groupByError, reasonFor, reasonOf } from "@/lib/redo/reasons";
import { isOptional, isUrgent, pickedText } from "@/lib/redo/traps";
import { GuessBox, ReasonPicker, type SavedNote } from "./ReasonPicker";
import { LevelChip } from "./LevelChip";
import { ReasonMap, type MapError } from "./ReasonMap";
import { dayLabel, isAhead, shortDay } from "./day-label";

const card = "min-w-0 rounded-3xl border-2 border-blue-100/80 bg-white p-4 shadow-[0_4px_0_0_#e3ecff] sm:p-5";
const h2 = "text-base font-black text-slate-900 sm:text-lg";

const fixedText = (i: BookItem) => `Sai hôm ${shortDay(i.wrongAt)}, làm lại đúng hôm ${shortDay(i.doneAt!)}`;
const stateText = (i: BookItem) =>
  i.state === "done" ? fixedText(i) : i.state === "noted" ? "Đã ghi là nhầm lẫn" : isOptional(i.level) ? "Câu nâng cao, không bắt buộc" : isAhead(i.dueAt) ? `Làm lại từ ${dayLabel(i.dueAt)}` : "Tới ngày làm lại";
/** Lỗi này do web đoán, em chưa xác nhận */
const guessed = (i: BookItem) => !!i.guess && reasonFor(i) !== i.reason;
const guessText = (i: BookItem) => `${pickedText(i.type, i.guess!)}, thường là do ${i.guess!.why}`;

/** Các lỗi của một em, gộp cả lỗi web đoán theo đáp án em chọn */
const mapErrors = (items: BookItem[]): MapError[] =>
  groupByError(items.map((i) => ({ ...i, reason: reasonFor(i) }))).map((e) => ({
    code: e.code, group: e.group, label: e.label, fix: e.fix, count: e.items.length,
    hint: e.items.length > 1 ? `Gần nhất hôm ${shortDay(e.lastAt)}` : `Hôm ${shortDay(e.lastAt)}`,
    rows: e.items.map((i) => ({ key: i.itemId, title: i.label, sub: i.testTitle, note: i.note ?? (i.guess?.reason === e.code ? `${guessText(i)}.` : null), state: stateText(i), done: i.state !== "open", href: i.href })),
  }));

type Tab = "todo" | "done" | "extra";

/** Sổ lỗi của một em: ba con số, rồi bản đồ lỗi; bấm vào đâu mới mở chi tiết ở đó. `readOnly` = thầy đang xem */
export function ErrorBookView({ book, readOnly = false }: { book: ErrorBook; readOnly?: boolean }) {
  const [tab, setTab] = useState<Tab | null>(null);
  if (book.items.length === 0) return <p className={cn(card, "text-base font-semibold text-slate-600")}>{readOnly ? "Em này chưa có câu sai nào được ghi lại." : "Sổ đang trống. Sau mỗi bài, câu nào em làm sai sẽ hiện ở đây."}</p>;

  const open = book.items.filter((i) => i.state === "open");
  const todo = open.filter((i) => !isOptional(i.level)), extra = open.filter((i) => isOptional(i.level));
  const done = book.items.filter((i) => i.state === "done").sort((a, b) => +new Date(b.doneAt!) - +new Date(a.doneAt!));
  const urgent = todo.filter((i) => isUrgent(i.level)).length;
  const errors = mapErrors(book.items);
  const byGuess = book.items.filter(guessed).length;
  const tabs: { id: Tab; n: number; label: string; sub: string; icon: LucideIcon; tone: string; on: string }[] = [
    { id: "todo", n: todo.length, label: "Cần sửa", sub: urgent > 0 ? `${urgent} câu dễ, vừa` : "", icon: Wrench, tone: "text-rose-600", on: "border-rose-500 bg-rose-50" },
    { id: "done", n: done.length, label: "Đã sửa", sub: "", icon: CheckCircle2, tone: "text-emerald-600", on: "border-emerald-500 bg-emerald-50" },
    ...(extra.length ? [{ id: "extra" as const, n: extra.length, label: "Nâng cao", sub: "Tùy em", icon: Mountain, tone: "text-slate-500", on: "border-slate-500 bg-slate-50" }] : []),
  ];
  const list = tab === "todo" ? todo : tab === "done" ? done : tab === "extra" ? extra : [];

  return (
    <div className="space-y-4">
      <section className={card} data-testid="book-tabs">
        <div className={cn("grid gap-2.5", tabs.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
          {tabs.map((t) => (
            <button key={t.id} type="button" disabled={t.n === 0} onClick={() => setTab(tab === t.id ? null : t.id)} aria-expanded={tab === t.id} data-testid={`book-tab-${t.id}`}
              className={cn("touch-manipulation rounded-2xl border-2 px-2 py-3 text-center transition-colors sm:px-3", tab === t.id ? t.on : "border-slate-200 bg-white enabled:hover:border-slate-400")}>
              <span className="flex items-center justify-center gap-1.5"><t.icon className={cn("h-5 w-5", t.tone)} aria-hidden /><span className="text-3xl font-black tabular-nums leading-none text-slate-900">{t.n}</span></span>
              <span className="mt-1.5 block text-sm font-extrabold text-slate-900 sm:text-base">{t.label}</span>
              {t.sub && <span className="block text-xs font-semibold text-slate-500 sm:text-sm">{t.sub}</span>}
            </button>
          ))}
        </div>
        {tab && list.length > 0 && <ItemList key={tab} items={list} readOnly={readOnly} />}
      </section>

      <section className={card} data-testid="book-reasons">
        {errors.length > 0 ? (
          <>
            <ReasonMap errors={errors} who={readOnly ? "Em này" : "Em"} />
            {byGuess > 0 && <p className="mt-3 text-sm font-semibold text-slate-500">Trong đó {byGuess} lỗi web đoán theo đáp án {readOnly ? "em chọn, em chưa xác nhận" : "em chọn"}.</p>}
          </>
        ) : <><h2 className={h2}>Vì sao em sai</h2><p className="mt-1 text-sm font-semibold text-slate-500">{readOnly ? "Em chưa ghi lý do câu nào." : "Em ghi lý do vài câu thì chỗ này sẽ cho biết em hay sai vì đâu."}</p></>}
      </section>

      <details className={cn(card, "group")} data-testid="book-lessons">
        <summary className={cn(h2, "flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden")}>{readOnly ? "Số câu sai theo bài" : "Số câu em sai theo bài"} <ChevronDown className="h-5 w-5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" /></summary>
        <LessonBars rows={book.lessons.slice(0, 8)} />
      </details>
    </div>
  );
}

function LessonBars({ rows }: { rows: ErrorBook["lessons"] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="mt-3 space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <p className="flex items-baseline justify-between gap-3 text-sm font-bold text-slate-700"><span className="min-w-0">{r.label}</span><span className="shrink-0 tabular-nums text-slate-900">{r.count} câu</span></p>
          <span className="mt-1 block h-2.5 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-blue-600" style={{ width: `${(r.count / max) * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

const SHOWN = 4;
function ItemList({ items, readOnly }: { items: BookItem[]; readOnly: boolean }) {
  const [all, setAll] = useState(false);
  return (
    <div className="mt-3" data-testid="book-list">
      <ul className="divide-y divide-slate-100">{(all ? items : items.slice(0, SHOWN)).map((i) => <Item key={i.itemId} i={i} readOnly={readOnly} />)}</ul>
      {!all && items.length > SHOWN && <button type="button" onClick={() => setAll(true)} className="mt-2 h-11 w-full rounded-xl border-2 border-slate-200 text-sm font-bold text-slate-700 hover:border-blue-300">Xem thêm {items.length - SHOWN} câu</button>}
    </div>
  );
}

/** Một câu: dòng gọn; bấm mở ra lỗi, cách tránh và chỗ ghi lý do */
function Item({ i, readOnly }: { i: BookItem; readOnly: boolean }) {
  const [other, setOther] = useState(false);
  const [open, setOpen] = useState(false);
  const r = reasonOf(i.reason);
  const saved = (s: SavedNote) => { setOther(false); toast.success(s.closed ? "Đã ghi. Câu này em không cần làm lại." : "Đã ghi vào sổ lỗi."); };
  return (
    <li>
      <details className="group" data-item={i.itemId} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-bold text-slate-900">{i.label} <LevelChip level={i.level} /></span>
            <span className="block text-sm font-semibold text-slate-500">{i.state === "done" ? fixedText(i) : r ? r.label : i.guess ? guessText(i) : i.testTitle}</span>
          </span>
          <ChevronDown className="h-5 w-5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        {open && <div className="mb-3 rounded-2xl bg-slate-50 p-3">
          {r || (readOnly && i.guess) ? (
            <div className="text-sm font-semibold text-slate-700">
              {r ? <p className="text-base font-black text-slate-900">{r.label}</p> : <p>Lỗi web đoán, em chưa xác nhận: <b className="font-black">{reasonOf(i.guess!.reason)?.label}</b></p>}
              {i.note && <p className="[overflow-wrap:anywhere]">{i.note}</p>}
              {r?.fix && <p>{i.reason === "CHUA.UNSURE" ? "" : "Lần sau: "}{r.fix}</p>}
            </div>
          ) : readOnly || i.state === "done" ? null : i.guess && !other ? (
            <GuessBox itemId={i.itemId} guess={i.guess} type={i.type} onSaved={saved} onOther={() => setOther(true)} />
          ) : (
            <ReasonPicker itemId={i.itemId} reason={null} note={i.note} area={i.area} onSaved={saved} onCancel={i.guess ? () => setOther(false) : undefined} />
          )}
          <p className="mt-2 flex flex-wrap items-center justify-between gap-x-3 border-t border-slate-200 pt-1 text-sm font-semibold text-slate-600"><span className="min-w-0">{i.testTitle}. {stateText(i)}</span><Link href={i.href} prefetch={false} className="shrink-0 py-2 font-bold text-blue-700 hover:underline">Xem câu</Link></p>
        </div>}
      </details>
    </li>
  );
}
