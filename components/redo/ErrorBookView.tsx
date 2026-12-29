"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { BookItem, ErrorBook } from "@/lib/redo/book";
import { groupByError, type CountRow, type ErrorRow, type GroupRow } from "@/lib/redo/reasons";
import { ReasonPicker } from "./ReasonPicker";
import { ChevronDown } from "lucide-react";
import { dayLabel, isAhead, shortDay } from "./day-label";

const card = "min-w-0 rounded-3xl border-2 border-blue-100/80 bg-white p-4 shadow-[0_4px_0_0_#e3ecff] sm:p-5";
const h2 = "text-base font-black text-slate-900 sm:text-lg";
const SHOWN = 6;

/** Thanh ngang đếm số câu; vàng = nhầm lẫn, xanh = chưa vững. Có `details` thì liệt kê lỗi cụ thể bên dưới */
export function Bars({ rows }: { rows: (CountRow & Partial<Pick<GroupRow, "careless" | "details">>)[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="mt-3 space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <p className="flex items-baseline justify-between gap-3 text-sm font-bold text-slate-700"><span className="min-w-0">{r.label}</span><span className="shrink-0 tabular-nums text-slate-900">{r.count} {r.details ? "lần ghi" : "câu"}</span></p>
          <span className="mt-1 block h-2.5 rounded-full bg-slate-100"><span className={cn("block h-full rounded-full", r.careless ? "bg-amber-400" : "bg-blue-600")} style={{ width: `${(r.count / max) * 100}%` }} /></span>
          {r.details && <Details rows={r.details} />}
        </li>
      ))}
    </ul>
  );
}
const SHOW = 4;
function Details({ rows }: { rows: CountRow[] }) {
  const line = (d: CountRow) => <li key={d.key} className="flex justify-between gap-3"><span className="min-w-0">{d.label}</span><span className="shrink-0 tabular-nums">{d.count}</span></li>;
  return (
    <div className="mt-1.5 pl-3 text-sm font-semibold text-slate-600">
      <ul className="space-y-1">{rows.slice(0, SHOW).map(line)}</ul>
      {rows.length > SHOW && <details className="mt-1"><summary className="cursor-pointer py-1 font-bold text-blue-700">Thêm {rows.length - SHOW} lỗi</summary><ul className="space-y-1">{rows.slice(SHOW).map(line)}</ul></details>}
    </div>
  );
}
export const BarLegend = () => (
  <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-slate-500">
    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Do nhầm lẫn</span>
    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Do chưa vững, hết giờ</span>
  </p>
);

const fixedText = (i: BookItem) => `Sai hôm ${shortDay(i.wrongAt)}, làm lại đúng hôm ${shortDay(i.doneAt!)}`;
const stateText = (i: BookItem) =>
  i.state === "done" ? fixedText(i) : i.state === "noted" ? "Đã ghi là nhầm lẫn" : isAhead(i.dueAt) ? `Làm lại từ ${dayLabel(i.dueAt)}` : "Tới ngày làm lại";
const moreBtn = "mt-2 h-11 w-full rounded-xl border-2 border-slate-200 text-sm font-bold text-slate-700 hover:border-blue-300";

/** Sổ lỗi của một em: câu làm lại đúng ở trên cùng, rồi tới từng lỗi (bấm mới mở các câu). `readOnly` = thầy đang xem */
export function ErrorBookView({ book, readOnly = false }: { book: ErrorBook; readOnly?: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [show, setShow] = useState({ fixed: false, errors: false, todo: false });
  const all = (k: keyof typeof show) => setShow((v) => ({ ...v, [k]: true }));
  const fixed = book.items.filter((i) => i.state === "done").sort((a, b) => +new Date(b.doneAt!) - +new Date(a.doneAt!));
  const todo = book.items.filter((i) => !i.reason && i.state === "open");
  const errors = groupByError(book.items);

  if (book.items.length === 0) return <p className={cn(card, "text-base font-semibold text-slate-600")}>{readOnly ? "Em này chưa có câu sai nào được ghi lại." : "Sổ đang trống. Sau mỗi bài, câu nào em làm sai sẽ hiện ở đây."}</p>;
  return (
    <div className="space-y-4">
      {fixed.length > 0 && (
        <section className={cn(card, "border-emerald-300 bg-emerald-50 shadow-none")} data-testid="book-fixed">
          <h2 className={h2}>{readOnly ? "Đã làm lại đúng" : "Em đã làm lại đúng"} {fixed.length} câu</h2>
          <ul className="mt-1 divide-y divide-emerald-200">
            {(show.fixed ? fixed : fixed.slice(0, 3)).map((i) => (
              <li key={i.itemId} className="py-2.5"><ItemName i={i} /><p className="text-sm font-semibold text-emerald-800">{fixedText(i)}</p></li>
            ))}
          </ul>
          {!show.fixed && fixed.length > 3 && <button type="button" onClick={() => all("fixed")} className="h-10 text-sm font-bold text-emerald-800 underline underline-offset-2">Xem cả {fixed.length} câu</button>}
        </section>
      )}

      <section className={card} data-testid="book-reasons">
        <h2 className={h2}>{readOnly ? "Lỗi hay gặp" : "Lỗi em hay gặp"}</h2>
        {errors.length > 0 ? (
          <>
            <ul className="mt-1 divide-y divide-slate-100" data-testid="book-list">
              {(show.errors ? errors : errors.slice(0, SHOWN)).map((e) => <ErrorItem key={e.code} e={e} />)}
            </ul>
            {!show.errors && errors.length > SHOWN && <button type="button" onClick={() => all("errors")} className={moreBtn}>Xem thêm {errors.length - SHOWN} lỗi</button>}
            <BarLegend />
          </>
        ) : <p className="mt-2 text-sm font-semibold text-slate-500">{readOnly ? "Em chưa ghi lý do câu nào." : "Em ghi lý do vài câu thì chỗ này sẽ cho biết em hay sai vì đâu."}</p>}
        {readOnly && book.unnoted > 0 && <p className="mt-3 text-sm font-semibold text-slate-500">Còn {book.unnoted} câu em chưa ghi lý do.</p>}
      </section>

      {!readOnly && todo.length > 0 && (
        <section className={card} data-testid="book-todo">
          <h2 className={h2}>Ghi thêm vào sổ</h2>
          <p className="text-sm font-semibold text-slate-600">Không cần ghi hết, chọn câu nào em muốn nhớ.</p>
          <ul className="mt-3 space-y-2">
            {(show.todo ? todo : todo.slice(0, 2)).map((i) => (
              <li key={i.itemId} className="rounded-2xl bg-slate-50 p-3">
                <div className="flex items-center gap-2">
                  <ItemName i={i} />
                  <Link href={i.href} prefetch={false} className="shrink-0 rounded-lg px-2 py-2 text-sm font-bold text-blue-700 hover:bg-blue-50">Xem câu</Link>
                  {openId !== i.itemId && <button type="button" onClick={() => setOpenId(i.itemId)} className="h-10 shrink-0 rounded-xl bg-blue-600 px-3 text-sm font-extrabold text-white hover:bg-blue-700" data-testid="book-note">Ghi lý do</button>}
                </div>
                {openId === i.itemId && <div className="mt-3 border-t border-slate-200 pt-3"><ReasonPicker itemId={i.itemId} reason={null} note={i.note} area={i.area} onSaved={() => setOpenId(null)} onCancel={() => setOpenId(null)} /></div>}
              </li>
            ))}
          </ul>
          {!show.todo && todo.length > 2 && <button type="button" onClick={() => all("todo")} className={moreBtn}>Xem thêm {todo.length - 2} câu</button>}
        </section>
      )}

      <details className={cn(card, "group")} data-testid="book-lessons">
        <summary className={cn(h2, "flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden")}>{readOnly ? "Số câu sai theo bài" : "Số câu em sai theo bài"} <ChevronDown className="h-5 w-5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" /></summary>
        <Bars rows={book.lessons.slice(0, 8)} />
      </details>
    </div>
  );
}

/** Một lỗi: tên, số lần, lần gần nhất; bấm mở ra cách tránh và các câu */
function ErrorItem({ e }: { e: ErrorRow<BookItem> }) {
  return (
    <li>
      <details className="group" data-error={e.code}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
          <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", e.careless ? "bg-amber-400" : "bg-blue-600")} aria-hidden />
          <span className="min-w-0 flex-1"><span className="block text-base font-bold text-slate-900">{e.label}</span><span className="block text-sm font-semibold text-slate-500">{e.items.length > 1 ? `${e.items.length} lần, gần nhất ${shortDay(e.lastAt)}` : `1 lần, hôm ${shortDay(e.lastAt)}`}</span></span>
          <ChevronDown className="h-5 w-5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
        </summary>
        <div className="pb-3 pl-5">
          {e.fix && <p className="rounded-xl bg-blue-50 px-3 py-2 text-sm font-semibold text-slate-700">{e.fix}</p>}
          <ul className="mt-1 divide-y divide-slate-100">
            {e.items.map((i) => (
              <li key={i.itemId} className="py-2">
                <div className="flex items-start gap-2"><ItemName i={i} /><Link href={i.href} prefetch={false} className="shrink-0 rounded-lg px-2 py-1 text-sm font-bold text-blue-700 hover:bg-blue-50">Xem câu</Link></div>
                {i.note && <p className="text-sm font-semibold text-slate-700 [overflow-wrap:anywhere]">{i.note}</p>}
                <p className={cn("text-sm font-semibold", i.state === "open" ? "text-amber-700" : "text-emerald-700")}>{stateText(i)}</p>
              </li>
            ))}
          </ul>
        </div>
      </details>
    </li>
  );
}

function ItemName({ i }: { i: BookItem }) {
  return <p className="min-w-0 flex-1 text-base font-bold text-slate-900">{i.label}<span className="block truncate text-sm font-semibold text-slate-500">{i.testTitle}</span></p>;
}
