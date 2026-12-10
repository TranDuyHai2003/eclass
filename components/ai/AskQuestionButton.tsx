"use client";

import { useEffect, useState } from "react";
import { Clapperboard, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { openAskAi } from "./ask-ui";

export type QuestionMapStatus = { enabled: boolean; mapped: Set<string> };

/**
 * Tải một lần khi mở đề: câu nào đã nối video + Trợ lý AI có bật không (PLAN mục 6.2). null = chưa tải / lỗi (ẩn nút).
 * `taking` = đang ở trang làm đề: bài kiểm tra (EXAM) thì máy chủ tắt hết nút cho tới khi nộp bài.
 */
export function useQuestionMap(testId: string | null | undefined, taking = false): QuestionMapStatus | null {
  const [status, setStatus] = useState<QuestionMapStatus | null>(null);
  useEffect(() => {
    if (!testId) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/ai/question-map?testId=${encodeURIComponent(testId)}${taking ? "&taking=1" : ""}`, { cache: "no-store" });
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
  }, [testId, taking]);
  return status;
}

/**
 * Nút cạnh từng câu: "Xem thầy giảng" nếu câu đã nối video (0 đ), nếu không "Hỏi AI" (chỉ khi AI bật).
 * `label` hiện trên ô Hỏi AI, vd "Phần 2 · Câu 7 · Đề Tổng ôn chương Hàm số". `getImage`: ảnh câu cắt từ đề (nếu trang có).
 */
export function AskQuestionButton({
  questionId,
  label,
  status,
  compact,
  className,
  getImage,
}: {
  questionId: string;
  label: string;
  status: QuestionMapStatus | null;
  compact?: boolean;
  className?: string;
  getImage?: () => Promise<Blob | null>;
}) {
  if (!status) return null;
  const mapped = status.mapped.has(questionId);
  if (!mapped && !status.enabled) return null;
  const text = mapped ? "Xem thầy giảng" : "Hỏi AI";
  return (
    <button
      type="button"
      onClick={() => openAskAi({ questionId, label, getImage })}
      data-testid={mapped ? "ask-video-btn" : "ask-ai-btn"}
      title={mapped ? "Xem đoạn video thầy giảng dạng này" : "Hỏi AI: bài này thầy giảng ở đâu?"}
      aria-label={`${text} — ${label}`}
      className={cn(
        "inline-flex items-center justify-center gap-1 rounded-lg font-black transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400",
        // compact: ô bấm tối thiểu 36 px trên điện thoại (chỉ còn biểu tượng)
        compact ? "min-w-9 px-2 h-9 sm:h-8 text-[11px]" : "px-3 py-2 text-sm",
        mapped ? "bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100" : "bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100",
        className,
      )}
    >
      {mapped ? <Clapperboard className={compact ? "w-3.5 h-3.5" : "w-4 h-4"} /> : <Sparkles className={compact ? "w-3.5 h-3.5" : "w-4 h-4"} />}
      <span className={compact ? "hidden sm:inline" : undefined}>{text}</span>
    </button>
  );
}
