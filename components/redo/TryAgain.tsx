"use client";

import { useState } from "react";
import { CircleCheck } from "lucide-react";
import { checkAnswerMatch } from "@/lib/answer-match";
import { cn } from "@/lib/utils";

export interface Retry { q: { type: string; correctAnswer: string | null }; /** Đáp án em chọn lúc nộp */ picked: string | null }

/**
 * Em thử lại ngay khi chưa xem lời giải. Chọn đáp án: khoá đáp án cũ, một lượt; trả lời ngắn: hai lượt.
 * Câu đúng sai không cho thử ngay vì bấm ngược lại là đúng. Chỉ để em tự kiểm tra: không lưu, không đổi điểm, không đổi lịch hẹn.
 */
export function TryAgain({ q, picked }: Retry) {
  const [value, setValue] = useState("");
  const [tried, setTried] = useState<string[]>([]);
  const mc = q.type === "MULTIPLE_CHOICE";
  if (!mc && q.type !== "SHORT_ANSWER") return null;
  const old = (picked ?? "").trim().toUpperCase();
  const right = tried.some((v) => checkAnswerMatch(v, q.correctAnswer, q.type));
  const over = right || tried.length >= (mc ? 1 : 2);
  const go = (v: string) => { if (v.trim() && !over) { setTried([...tried, v]); setValue(""); } };
  return (
    <div className="mt-3 border-t border-amber-200 pt-3" data-testid="try-again">
      {right ? <p className="flex items-center gap-2 text-base font-bold text-emerald-700" role="status"><CircleCheck className="h-5 w-5 shrink-0" /> {tried[tried.length - 1]} là đúng. Em tự sửa được rồi.</p>
        : over ? <p className="text-sm font-bold text-slate-800" role="status">Chưa đúng. Em mở lời giải, tìm dòng đầu tiên khác bài mình nhé.</p>
        : <>
          <p className="mb-2 text-sm font-bold text-slate-800">{tried.length ? "Chưa đúng, em còn một lượt." : "Chưa xem lời giải, em thử lại ngay?"}</p>
          {mc ? (
            <div className="flex gap-2">
              {["A", "B", "C", "D"].map((o) => <button key={o} type="button" disabled={o === old} onClick={() => go(o)} aria-label={o === old ? `${o}, em đã chọn lúc nộp` : `Chọn ${o}`} data-try={o} className={cn("min-h-12 flex-1 touch-manipulation rounded-xl border-2 text-base font-black leading-tight", o === old ? "border-slate-200 bg-slate-100 text-slate-400" : "border-blue-200 bg-white text-blue-900 hover:border-blue-500")}>{o}{o === old && <span className="block text-[13px] font-semibold leading-none">đã chọn</span>}</button>)}
            </div>
          ) : (
            <div className="flex gap-2">
              <input value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go(value)} maxLength={200} autoComplete="off" aria-label="Đáp số" placeholder="Đáp số" data-testid="try-short" className="h-12 min-w-0 flex-1 rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-bold text-slate-900 outline-none focus:border-blue-500" />
              <button type="button" onClick={() => go(value)} disabled={!value.trim()} className="h-12 shrink-0 rounded-xl bg-blue-600 px-4 text-base font-bold text-white disabled:opacity-40">Thử</button>
            </div>
          )}
        </>}
    </div>
  );
}
