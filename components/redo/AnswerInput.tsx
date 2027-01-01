"use client";

import { cn } from "@/lib/utils";
import type { RedoAnswer } from "@/lib/redo/logic";
import type { RedoQuestion } from "@/lib/redo/service";

function Choice({ on, children, ...rest }: { on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-pressed={on} {...rest} className={cn("h-12 flex-1 touch-manipulation select-none rounded-xl border-2 text-base font-extrabold transition-colors", on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-blue-400")}>
      {children}
    </button>
  );
}
const TF = [["T", "Đúng"], ["F", "Sai"]] as const;

/** Ô trả lời của một câu, dùng ở trang làm lại và ngay trong sổ */
export function AnswerInput({ q, answer, onChange, disabled, onEnter }: { q: Pick<RedoQuestion, "type" | "subs">; answer: RedoAnswer; onChange: React.Dispatch<React.SetStateAction<RedoAnswer>>; disabled: boolean; onEnter: () => void }) {
  if (q.type === "MULTIPLE_CHOICE_GROUP") {
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        {q.subs.map((s, i) => (
          <div key={s.id} className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <span className="w-5 shrink-0 text-base font-extrabold text-slate-600">{String.fromCharCode(97 + i)})</span>
            {TF.map(([v, l]) => <Choice key={v} on={answer.subs?.[s.id] === v} disabled={disabled} aria-label={`Ý ${String.fromCharCode(97 + i)}: ${l}`} onClick={() => onChange((a) => ({ subs: { ...a.subs, [s.id]: v } }))}><span className="sm:hidden">{l[0]}</span><span className="hidden sm:inline">{l}</span></Choice>)}
          </div>
        ))}
      </div>
    );
  }
  if (q.type === "SHORT_ANSWER") {
    return (
      <input value={answer.value ?? ""} onChange={(e) => onChange({ value: e.target.value })} onKeyDown={(e) => e.key === "Enter" && onEnter()} disabled={disabled} maxLength={200} autoComplete="off" aria-label="Đáp số" placeholder="Nhập đáp số" data-testid="redo-short"
        className="h-12 w-full rounded-xl border-2 border-slate-200 bg-white px-4 text-lg font-bold text-slate-900 outline-none focus:border-blue-500" />
    );
  }
  const opts = q.type === "TRUE_FALSE" ? TF : (["A", "B", "C", "D"] as const).map((o) => [o, o] as const);
  return <div className="flex gap-2">{opts.map(([v, l]) => <Choice key={v} on={answer.value === v} disabled={disabled} onClick={() => onChange({ value: v })}>{l}</Choice>)}</div>;
}
