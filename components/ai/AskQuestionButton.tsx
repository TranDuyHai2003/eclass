"use client";

import { useEffect, useState } from "react";
import { Clapperboard, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { openAskAi } from "./ask-ui";

export type QuestionMapStatus = { enabled: boolean; mapped: Set<string> };

/** Tải một lần khi mở đề: câu nào đã nối video + Trợ lý AI có bật không (PLAN mục 6.2). null = chưa tải / lỗi (ẩn nút). */
export function useQuestionMap(testId: string | null | undefined): QuestionMapStatus | null {
  const [status, setStatus] = useState<QuestionMapStatus | null>(null);
  useEffect(() => {
    if (!testId) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/ai/question-map?testId=${encodeURIComponent(testId)}`, { cache: "no-store" });
        if (!r.ok) return;
        const data = (await r.json()) as { enabled: boolean; mapped: string[] };
        if (!cancelled) setStatus({ enabled: !!data.enabled, mapped: new Set(data.mapped) });
      } catch {
        // mất mạng → không hiện nút
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [testId]);
  return status;
}

/**
 * Nút cạnh từng câu: "Xem thầy giảng" nếu câu đã nối video (0 đ), nếu không "Hỏi AI" (chỉ khi AI bật).
 * `label` hiện trên ô Hỏi AI, vd "Câu 7 · Đề Tổng ôn chương Hàm số".
 */
export function AskQuestionButton({ questionId, label, status, compact, className }: { questionId: string; label: string; status: QuestionMapStatus | null; compact?: boolean; className?: string }) {
  if (!status) return null;
  const mapped = status.mapped.has(questionId);
  if (!mapped && !status.enabled) return null;
  return (
    <button
      type="button"
      onClick={() => openAskAi({ questionId, label })}
      data-testid={mapped ? "ask-video-btn" : "ask-ai-btn"}
      title={mapped ? "Xem đoạn video thầy giảng dạng này" : "Hỏi AI: bài này thầy giảng ở đâu?"}
      className={cn(
        "inline-flex items-center gap-1 rounded-lg font-black transition-colors shrink-0",
        compact ? "px-2 h-8 text-[11px]" : "px-3 py-2 text-sm",
        mapped ? "bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100" : "bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100",
        className,
      )}
    >
      {mapped ? <Clapperboard className={compact ? "w-3.5 h-3.5" : "w-4 h-4"} /> : <Sparkles className={compact ? "w-3.5 h-3.5" : "w-4 h-4"} />}
      <span className={compact ? "hidden sm:inline" : undefined}>{mapped ? "Xem thầy giảng" : "Hỏi AI"}</span>
    </button>
  );
}
