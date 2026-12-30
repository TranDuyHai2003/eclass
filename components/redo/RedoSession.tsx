"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, Check, CheckCircle2, Loader2, NotebookPen, RotateCcw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { finishRedo, submitRedo } from "@/actions/redo";
import { cn } from "@/lib/utils";
import type { RedoAnswer } from "@/lib/redo/logic";
import type { RedoDeck, RedoQuestion } from "@/lib/redo/service";
import { BOOK_PATH, EXTRA_PATH } from "@/lib/redo/config";
import { isOptional, isUrgent, levelRank, pickedText, type Guess } from "@/lib/redo/traps";
import { reasonOf } from "@/lib/redo/reasons";
import { ReasonPicker, type SavedNote } from "./ReasonPicker";
import { LevelChip } from "./LevelChip";
import { dayLabel, shortDay } from "./day-label";
import { RedoQuestionImage } from "./RedoQuestionImage";

const panel = "rounded-3xl border-2 border-blue-100/80 bg-white shadow-[0_4px_0_0_#e3ecff]";
const primary = "inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-5 text-base font-extrabold text-white shadow-[0_4px_0_0_#1e3a8a] transition active:translate-y-0.5 active:shadow-none disabled:opacity-40";

/** Lượt làm lại: từng câu một, trả lời xong biết ngay đúng hay sai; xong câu nào cũng dừng được */
export function RedoSession({ deck, first }: { deck: RedoDeck; /** Câu em bấm ở sổ, đưa lên đầu */ first?: string }) {
  // Giữ nguyên danh sách lúc mở trang: làm xong một câu trang không tự nhảy
  const [list] = useState(() => deck.tests.flatMap((t) => t.questions.map((q) => ({ t, q }))).sort((a, b) => Number(b.q.itemId === first) - Number(a.q.itemId === first) || levelRank(a.q.level) - levelRank(b.q.level)));
  const [index, setIndex] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [results, setResults] = useState<{ kind: "right" | "wrong" | "noted"; nextDueAt: Date | null; guess?: Guess | null }[]>([]);
  // Đang mở ô ghi lý do; `saved` = câu này vừa ghi xong
  const [noting, setNoting] = useState(false);
  const [saved, setSaved] = useState<SavedNote | null>(null);
  const [answer, setAnswer] = useState<RedoAnswer>({});
  const [busy, start] = useTransition();
  const cur = list[index];
  const result = results[index];
  const complete = useMemo(() => !!cur && (cur.q.type === "MULTIPLE_CHOICE_GROUP" ? cur.q.subs.every((s) => answer.subs?.[s.id]) : !!answer.value?.trim()), [cur, answer]);

  if (list.length === 0) {
    return (
      <Shell>
        <div className={cn(panel, "p-6 text-center sm:p-10")} data-testid="redo-empty">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
          <h1 className="mt-3 text-xl font-black text-slate-900">Hôm nay em không có câu nào phải làm lại</h1>
          <p className="mt-2 text-base font-semibold text-slate-600">
            {deck.waiting > 0 && deck.nextDueAt ? `Hẹn em quay lại vào ${dayLabel(deck.nextDueAt)}.` : "Sau mỗi bài, câu nào em làm sai sẽ hiện ở đây sau ba ngày."}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Link href="/" className={primary}>Về trang chủ</Link>
            <BookLink />
          </div>
          {!deck.extra && <ExtraLink n={deck.extraDue} />}
        </div>
      </Shell>
    );
  }

  if (!cur || stopped) {
    const right = results.filter((r) => r.kind === "right").length;
    const left = list.length - results.length;
    const again = results.find((r) => r.kind === "wrong")?.nextDueAt;
    return (
      <Shell>
        <div className={cn(panel, "p-6 text-center sm:p-10")} data-testid="redo-done">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
          <h1 className="mt-3 text-xl font-black text-slate-900">{right > 0 ? `Hôm nay em làm lại đúng ${right} câu` : `Em đã xem lại ${results.length} câu`}</h1>
          <p className="mt-2 text-base font-semibold text-slate-600">
            {again && !deck.extra && `Câu chưa đúng sẽ quay lại vào ${dayLabel(again)}. Trước hôm đó em xem lại lời giải nhé. `}{left > 0 ? `Em có thể nghỉ ở đây. Khi nào muốn, em quay lại nhé.` : !again && "Hôm nay em xong hết rồi."}
          </p>
          {again && (
            <ul className="mx-auto mt-4 max-w-md space-y-2 text-left">
              {list.map(({ t, q }, i) => results[i]?.kind !== "wrong" ? null : (
                <li key={q.itemId}><Link href={q.reviewHref} className="flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm font-bold text-rose-800 hover:bg-rose-100"><span className="min-w-0 flex-1">{q.label} <span className="block truncate font-semibold text-rose-700/80">{t.title}</span></span><span className="shrink-0">Xem lời giải</span></Link></li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Link href="/" className={primary}>Về trang chủ</Link>
            <BookLink />
          </div>
          {!deck.extra && left === 0 && <ExtraLink n={deck.extraDue} />}
        </div>
      </Shell>
    );
  }

  const { t, q } = cur;
  const send = (a: RedoAnswer | null) =>
    start(async () => {
      const r = await submitRedo(q.itemId, a).catch(() => ({ success: false as const, error: "Mất mạng, em thử lại nhé." }));
      if (!r.success) return void toast.error(r.error);
      setResults((prev) => [...prev, { kind: r.correct ? "right" : "wrong", nextDueAt: r.nextDueAt, guess: r.guess }]);
    });
  const next = () => {
    setAnswer({});
    setNoting(false);
    setSaved(null);
    setIndex(index + 1);
    window.scrollTo({ top: 0 });
    if (index + 1 === list.length) void finishRedo().catch(() => {});
  };
  const stop = () => {
    setStopped(true);
    window.scrollTo({ top: 0 });
    void finishRedo().catch(() => {});
  };

  const onSaved = (s: SavedNote) => {
    setNoting(false);
    setSaved(s);
    // Ghi thay cho làm lại: nhầm lẫn thì gạch; chưa vững thì vẫn ở lại, em trả lời tiếp hoặc bấm "Chưa làm được"
    if (!result && s.closed) setResults((prev) => [...prev, { kind: "noted", nextDueAt: null }]);
  };

  return (
    <Shell>
      <header className="mb-3 flex items-center gap-3" data-testid="redo-progress">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-amber-950"><RotateCcw className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-black leading-tight text-slate-900">{deck.extra ? "Câu nâng cao, làm thêm" : "Thử lại 1 câu cũ"}</h1>
          <p className="truncate text-sm font-semibold text-slate-500">{t.title}</p>
        </div>
        {isUrgent(q.level) && <LevelChip level={q.level} />}
      </header>
      {/* key theo đề: đổi câu trong cùng đề không tải lại PDF */}
      <RedoQuestionImage key={t.testId} test={t} questionId={q.questionId} label={q.label} />

      <section className={cn(panel, "mt-3 p-4 sm:p-5", !noting && "sticky bottom-2 z-20")}>
        {noting ? (
          <>
            <h2 className="mb-2 text-base font-black text-slate-900">Vì sao em sai câu này?</h2>
            <ReasonPicker itemId={q.itemId} reason={saved?.reason ?? q.reason} note={saved?.note ?? q.note} area={t.area} onSaved={onSaved} onCancel={() => setNoting(false)} />
          </>
        ) : result ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center" data-testid="redo-result" role="status">
            {result.kind !== "wrong" ? <CheckCircle2 className="hidden h-9 w-9 shrink-0 text-emerald-500 sm:block" /> : <XCircle className="hidden h-9 w-9 shrink-0 text-rose-500 sm:block" />}
            <div className="min-w-0 flex-1">
              <p className={cn("text-lg font-black", result.kind !== "wrong" ? "text-emerald-700" : "text-rose-700")}>{result.kind === "right" ? "Đúng rồi" : result.kind === "noted" ? "Đã ghi. Câu này em không cần làm lại" : "Chưa đúng"}</p>
              {result.kind === "wrong" && !result.guess && <p className="text-sm font-semibold text-slate-700">{reasonOf(q.reason)?.fix || "So với lời giải của thầy, em thử tìm dòng đầu tiên khác bài mình nhé."}</p>}
              {result.kind === "right" && <p className="text-sm font-semibold text-slate-600">{q.tries > 0 ? `Câu này em làm lại ${q.tries} lần chưa được, hôm nay em làm đúng rồi.` : `Hôm ${shortDay(q.wrongAt)} em sai câu này, hôm nay em làm đúng.`}</p>}
              {result.guess && <p className="mb-1 text-sm font-semibold text-slate-800" data-testid="redo-guess">{pickedText(q.type, result.guess.picked)}. Có phải em {result.guess.why}? {reasonOf(result.guess.reason)?.fix}</p>}
              {result.kind === "wrong" && result.nextDueAt && (
                <p className="flex flex-wrap items-center gap-x-1.5 text-sm font-semibold text-slate-600"><CalendarClock className="h-4 w-4" /> {isOptional(q.level) ? "Câu nâng cao, em không bắt buộc làm lại." : `${dayLabel(result.nextDueAt)} câu này quay lại.`} <Link href={q.reviewHref} target="_blank" className="font-bold text-blue-700 underline underline-offset-2">Xem lại lời giải</Link></p>
              )}
            </div>
            {result.kind === "wrong" && <button type="button" onClick={() => setNoting(true)} className={noteBtn} data-testid="redo-why"><NotebookPen className="h-4 w-4" /> {saved ? "Sửa lý do" : "Ghi chú (tùy chọn)"}</button>}
            <div className="flex gap-2">
              <button type="button" onClick={stop} className={cn(primary, "flex-1 sm:flex-none")} data-testid="redo-stop">{index + 1 < list.length ? "Dừng ở đây" : "Xong"}</button>
              {index + 1 < list.length && <button type="button" onClick={next} className={cn(noteBtn, "flex-1 sm:flex-none")} data-testid="redo-next">Thêm 1 câu <ArrowRight className="h-5 w-5" /></button>}
            </div>
          </div>
        ) : (
          <>
            {q.tries > 0 && <p className="mb-2 text-sm font-semibold text-slate-500">Em đã làm lại câu này {q.tries} lần.</p>}
            {q.tries === 0 && (
              <div className="mb-2 flex flex-wrap items-center gap-x-2 text-sm font-semibold text-slate-500">
                {saved ? "Đã ghi. Lỗi này là chưa vững nên em vẫn làm lại nhé." : <>Hôm {shortDay(q.wrongAt)} em sai câu này. <button type="button" onClick={() => setNoting(true)} disabled={busy} className="py-1 font-bold text-blue-700 underline underline-offset-2" data-testid="redo-note">Ghi chú (tùy chọn)</button></>}
              </div>
            )}
            <AnswerInput q={q} answer={answer} onChange={setAnswer} disabled={busy} onEnter={() => complete && !busy && send(answer)} />
            <div className="mt-3 flex items-center gap-2">
              <button type="button" disabled={busy} onClick={() => send(null)} className="h-12 rounded-2xl px-3 text-sm font-bold text-slate-500 hover:bg-slate-100 disabled:opacity-40" data-testid="redo-skip">Chưa làm được</button>
              <button type="button" disabled={!complete || busy} onClick={() => send(answer)} className={cn(primary, "flex-1")} data-testid="redo-submit">{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />} Trả lời</button>
            </div>
          </>
        )}
      </section>
    </Shell>
  );
}

const noteBtn = "inline-flex h-12 items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-4 text-sm font-extrabold text-slate-700 hover:border-blue-300";
/** Chỉ mời khi em đã xong các câu cần làm, không đếm vào việc phải làm */
const ExtraLink = ({ n }: { n: number }) => n <= 0 ? null : <p className="mt-5 text-sm font-semibold text-slate-600">Câu nâng cao dành cho lúc em muốn thử sức. <Link href={EXTRA_PATH} prefetch={false} className="inline-block py-2 font-bold text-blue-700 underline underline-offset-2" data-testid="redo-extra">Em muốn thử</Link></p>;
const BookLink = () => <Link href={BOOK_PATH} prefetch={false} className={noteBtn}><NotebookPen className="h-4 w-4" /> Sổ lỗi của em</Link>;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-shell min-h-screen bg-[#EBF3FF] px-3 py-5 sm:px-6">
      <div className="mx-auto max-w-3xl">{children}</div>
    </div>
  );
}

function Choice({ on, children, ...rest }: { on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-pressed={on} {...rest} className={cn("h-12 flex-1 touch-manipulation select-none rounded-xl border-2 text-base font-black transition-colors", on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-blue-400")}>
      {children}
    </button>
  );
}
const TF = [["T", "Đúng"], ["F", "Sai"]] as const;

function AnswerInput({ q, answer, onChange, disabled, onEnter }: { q: RedoQuestion; answer: RedoAnswer; onChange: React.Dispatch<React.SetStateAction<RedoAnswer>>; disabled: boolean; onEnter: () => void }) {
  if (q.type === "MULTIPLE_CHOICE_GROUP") {
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        {q.subs.map((s, i) => (
          <div key={s.id} className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <span className="w-5 shrink-0 text-base font-black text-slate-600">{String.fromCharCode(97 + i)})</span>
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
