"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { openBookQuestion } from "@/actions/redo";
import type { QuestionSheet } from "@/lib/redo/book";
import { RedoQuestionImage } from "./RedoQuestionImage";

/** Đề của một câu, mở ngay trong sổ. Em bấm mới tải */
export function BookQuestion({ itemId, label, tools }: { itemId: string; label: string; tools: HTMLDivElement | null }) {
  const [sheet, setSheet] = useState<QuestionSheet | "loading" | null>("loading");
  useEffect(() => {
    let on = true;
    openBookQuestion(itemId).catch(() => null).then((s) => on && setSheet(s));
    return () => { on = false; };
  }, [itemId]);
  return (
    <div className="sl-sheet" data-testid="book-question">
      {sheet === "loading" ? <p><Loader2 size={18} className="animate-spin" aria-hidden /> Đang mở đề</p>
        : sheet ? <RedoQuestionImage notebook tools={tools} test={sheet} questionId={sheet.questionId} label={label} />
        : <p>Chưa mở được đề. Em bấm Lời giải để xem câu này nhé.</p>}
    </div>
  );
}
