"use client";

import { useState, useTransition } from "react";
import { CircleCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { redoSaved } from "@/actions/redo";
import { isComplete, type RedoAnswer } from "@/lib/redo/logic";
import { AnswerInput } from "./AnswerInput";

/** Tự làm lại một câu hay ngay trong sổ. Không tính điểm, sai thì thử tiếp */
export function SavedTry({ itemId, q, preview, onRight }: { itemId: string; q: { type: string; subs: { id: string; type: string }[] }; preview: boolean; onRight: () => void }) {
  const [answer, setAnswer] = useState<RedoAnswer>({});
  const [result, setResult] = useState<boolean | null>(null);
  const [busy, start] = useTransition();
  const ready = isComplete({ type: q.type, subQuestions: q.subs }, answer);
  const send = () => start(async () => {
    if (preview) return void toast("Em bấm nút này sẽ biết đúng hay sai.");
    const r = await redoSaved(itemId, answer).catch(() => ({ success: false as const, error: "Mất mạng, em thử lại nhé." }));
    if (!r.success) return void toast.error(r.error);
    setResult(r.correct);
    if (r.correct) onRight();
  });
  if (result) return <p className="sl-right" role="status" data-testid="saved-right"><CircleCheck size={20} aria-hidden /> Đúng rồi, em tự làm được câu này.</p>;
  return (
    <div className="sl-try" data-testid="saved-try">
      {result === false && <p role="status">Chưa đúng. Em thử lại, hoặc mở lời giải.</p>}
      <AnswerInput q={q} answer={answer} onChange={(a) => { setAnswer(a); setResult(null); }} disabled={busy} onEnter={() => ready && send()} />
      <button type="button" className="sl-primary" disabled={!ready || busy} onClick={send} data-testid="saved-send">{busy && <Loader2 size={18} className="animate-spin" />} {ready ? "Trả lời" : q.subs.length ? "Chọn đủ các ý" : q.type === "SHORT_ANSWER" ? "Nhập đáp án" : "Chọn đáp án"}</button>
    </div>
  );
}
