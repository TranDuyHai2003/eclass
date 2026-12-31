"use client";

import { useEffect, useState } from "react";
import { Play, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { openAskAi, playInMiniPlayer, type VideoCardData } from "./ask-ui";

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
 * Nút cạnh từng câu. Câu đã nối video: "Xem anh giảng", bấm một phát là khung video nhỏ mở ngay (0 đ, không qua ô hỏi).
 * Câu chưa nối: "Anh Đức hỗ trợ" mở ô hỏi (chỉ khi AI bật). `label` hiện trên ô hỏi, vd "Phần 2 · Câu 7 · Đề Tổng ôn chương Hàm số".
 * `getImage`: ảnh câu cắt từ đề (nếu trang có). `className` thay hẳn kiểu mặc định. `onOpen`: trang tự đánh dấu câu đang làm.
 */
export function AskQuestionButton({
  questionId,
  label,
  status,
  className,
  onOpen,
  getImage,
}: {
  questionId: string;
  label: string;
  status: QuestionMapStatus | null;
  className?: string;
  onOpen?: () => void;
  getImage?: () => Promise<Blob | null>;
}) {
  const [busy, setBusy] = useState(false);
  if (!status) return null;
  const mapped = status.mapped.has(questionId);
  if (!mapped && !status.enabled) return null;
  const text = mapped ? "Xem anh giảng" : "Anh Đức hỗ trợ";

  const watch = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch("/api/ai/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "button", questionId }) });
      const data = (await r.json().catch(() => ({}))) as { logId?: string; videos?: VideoCardData[]; error?: string };
      const [video, ...more] = data.videos ?? [];
      if (!r.ok || !video) {
        toast.error(data.error || "Chưa mở được video, em thử lại nhé.");
        return;
      }
      playInMiniPlayer({ ...video, more });
      if (data.logId) void fetch(`/api/ai/ask/${data.logId}/click`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ segmentId: video.segmentId }) }).catch(() => undefined);
    } catch {
      toast.error("Mất mạng, chưa mở được video.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => {
        onOpen?.();
        if (mapped) void watch();
        else openAskAi({ questionId, label, getImage });
      }}
      aria-busy={busy}
      data-testid={mapped ? "ask-video-btn" : "ask-ai-btn"}
      aria-label={`${text}, ${label}`}
      className={
        className ??
        cn(
          "inline-flex items-center justify-center gap-1.5 rounded-full px-4 h-11 text-sm font-bold transition-colors shrink-0 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400",
          "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100",
        )
      }
    >
      {mapped ? <Play className="w-4 h-4 fill-current" /> : <Sparkles className="w-4 h-4" />}
      {text}
    </button>
  );
}
