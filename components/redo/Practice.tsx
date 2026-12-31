"use client";

import { useState, useTransition } from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { practiseQuestion } from "@/actions/redo";
import type { BookItem } from "@/lib/redo/book";
import { isComplete, nextDue, type RedoAnswer } from "@/lib/redo/logic";
import { questionNumber } from "@/lib/redo/notebook";
import { AnswerInput } from "./AnswerInput";
import { Buddy, Panel } from "./Panel";
import { QuestionView } from "./QuestionView";
import { titleOf, type Book } from "./Volume";

/** Chọn chương cho lượt tổng ôn */
export function ChooseChapters({ books, onClose, onStart }: { books: Book[]; onClose: () => void; onStart: (picked: Book[]) => void }) {
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const picked = books.filter((b) => !off.has(b.id));
  return <Panel title="Tổng ôn" kicker="Trộn các chương, câu hay nhầm ra trước" small onClose={onClose}
    foot={<button type="button" className="go rong" disabled={!picked.length} onClick={() => onStart(picked)} data-testid="round-start">Bắt đầu ôn</button>}>
    <div className="trangc chon">{books.map((b) => <button key={b.id} type="button" aria-pressed={!off.has(b.id)} onClick={() => setOff((s) => { const n = new Set(s); if (!n.delete(b.id)) n.add(b.id); return n; })}><i aria-hidden><Check size={17} strokeWidth={4} /></i>{b.name}<small>{b.rows.length} câu</small></button>)}</div>
  </Panel>;
}

type Result = { correct: boolean; right: string } | null;

/** Lượt ôn: từng câu một, trả lời xong biết ngay đúng sai. `from` = thử lại một câu cũ (câu tương tự nếu có) trước khi cất */
export function Practice({ title, items, from, away, onChange, onSure, onPutAway, onClose }: { title: string; items: BookItem[]; from?: BookItem; /** Câu này em đã cất chưa */ away: (id: string) => boolean; onChange: (id: string, c: Partial<BookItem>) => void; onSure: (i: BookItem) => void; onPutAway: (i: BookItem) => void; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [answer, setAnswer] = useState<RedoAnswer>({});
  const [solution, setSolution] = useState(false);
  const [busy, start] = useTransition();
  const n = items.length, item = items[index], done = index < results.length, result = results[index];

  if (!item) {
    const right = results.filter((r) => r?.correct).length;
    return <Panel title="Xong rồi" kicker={title} small onClose={onClose} foot={<button type="button" className="go rong" onClick={onClose} data-testid="round-end">Về kệ sổ</button>}>
      <div className="trangc" data-testid="round-done">
        <Buddy say={right === n ? "Đúng hết luôn. Câu nào chắc rồi thì mình cất đi nhé." : `Đúng ${right} trên ${n} câu. Câu chưa đúng tớ giữ lại trong sổ để mình ôn tiếp nhé.`} />
        {items.map((i, k) => <div className="lay" key={i.itemId}><div><b className={results[k]?.correct ? "dapan" : "sai"}>{results[k] ? (results[k].correct ? "Đúng" : "Chưa đúng") : "Bỏ qua"}</b><small>{questionNumber(i)}. {titleOf(i)}</small></div>{results[k]?.correct && (away(i.itemId) ? <small>Đã cất</small> : <button type="button" className="nhe" onClick={() => onSure(i)} data-testid="round-put">Cất đi</button>)}</div>)}
      </div>
    </Panel>;
  }

  const twin = !!from && !!item.twin, q = twin ? item.twin! : item;
  const ready = isComplete({ type: q.type, subQuestions: q.subs }, answer);
  const check = () => start(async () => {
    const r = await practiseQuestion(item.itemId, answer, twin).catch(() => ({ success: false as const, error: "Mất mạng, em thử lại nhé." }));
    if (!r.success) return void toast.error(r.error);
    setResults((all) => [...all, r]);
    // Câu tới hẹn thì máy chủ đã ghi, sổ trên màn hình đổi theo
    const now = new Date();
    if (!twin && item.state === "open" && new Date(item.dueAt) <= now) onChange(item.itemId, r.correct ? { state: "done", doneAt: now, tries: item.tries + 1 } : { dueAt: nextDue(now), tries: item.tries + 1 });
    else if (!twin && item.saved && r.correct) onChange(item.itemId, { doneAt: now });
  });
  const next = () => { setIndex(index + 1); setAnswer({}); setSolution(false); };
  const say = !result ? "" : result.correct ? (from ? "Đúng rồi. Câu cũ giờ mình chắc chưa?" : "Đúng rồi.") : `Chưa đúng, đáp án là ${result.right}. ${twin ? "Câu cũ" : "Câu này"} tớ giữ lại trong sổ, mình ôn tiếp nhé.`;
  const see = <button type="button" className="nhe" onClick={() => setSolution(true)} disabled={solution} data-testid="round-solution">Xem lời giải</button>;
  return (
    <Panel title={title} kicker={from ? (twin ? "Câu tương tự" : "Tự làm lại") : `Câu ${index + 1} trên ${n}`} small onClose={onClose}
      foot={<>
        <div className="tl" data-result={result ? (result.correct ? "dung" : "sai") : undefined}><AnswerInput q={q} answer={answer} onChange={setAnswer} disabled={busy || done} onEnter={() => ready && !busy && !done && check()} /></div>
        {done ? !from && <button type="button" className="go rong" onClick={next} data-testid="round-next">{index < n - 1 ? "Câu tiếp theo" : "Xem kết quả"}</button>
          : <div className="nut"><button type="button" className="go" disabled={!ready || busy} onClick={check} data-testid="round-check">{busy && <Loader2 size={18} className="animate-spin" aria-hidden />} Kiểm tra</button>{!from && <button type="button" className="nhe" disabled={busy} onClick={() => { setResults((all) => [...all, null]); next(); }} data-testid="round-skip">Bỏ qua</button>}</div>}
      </>}>
      {!from && <div className="tien" aria-hidden><i style={{ width: `${(index + (done ? 1 : 0)) / n * 100}%` }} /></div>}
      <div className="trangc" key={item.itemId} data-testid="round" data-item={item.itemId}>
        {!from && <div><h3>{questionNumber(item)}{item.topic ? `. ${item.topic}` : ""}</h3><small>{titleOf({ ...item, topic: undefined })}</small></div>}
        <QuestionView itemId={item.itemId} label={item.label} twin={twin} />
        {solution && <QuestionView itemId={item.itemId} label={item.label} twin={twin} part="solution" />}
        {result && <Buddy say={say}>{from ? result.correct ? <><button type="button" className="chac" onClick={() => onPutAway(from)} data-testid="round-sure">Chắc rồi, cất câu cũ</button><button type="button" className="nhe" onClick={onClose} data-testid="round-keep">Để lại trong sổ</button></>
          : <><button type="button" className="go" onClick={onClose} data-testid="round-back">Về sổ</button>{see}</> : !result.correct && see}</Buddy>}
      </div>
    </Panel>
  );
}
