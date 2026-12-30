"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { paperTopics } from "@/lib/redo/question-layout";
import { Loader2 } from "lucide-react";
import { openBookQuestion } from "@/actions/redo";
import type { QuestionSheet } from "@/lib/redo/book";
import { RedoQuestionImage } from "./RedoQuestionImage";

const LabelSource = dynamic(() => import("@/components/pdf/PdfRegionView").then(m => m.PdfDocumentLoader), { ssr: false });

/** One text scan per shared paper, never open an answer sheet or render pages. */
export function PaperLabels({ itemId, onReady }: { itemId: string; onReady: (labels: Record<string, string>) => void }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let active = true;
    openBookQuestion(itemId).then(sheet => {
      if (active && sheet) setUrl(sheet.pdfUrl);
    }).catch(() => {});
    return () => { active = false; };
  }, [itemId]);
  return url ? <LabelSource url={url} onLoad={async pdf => {
    try {
      const pages: string[][] = [];
      if (pdf.numPages <= 24) for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const text = await page.getTextContent();
        pages.push(text.items.flatMap(i => "str" in i && i.str.trim() ? [i.str.trim()] : []));
      }
      onReady(paperTopics(pages));
    } catch { /* Sổ vẫn dùng tên dạng trong dữ liệu bài học. */ }
  }} onError={() => onReady({})} /> : null;
}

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
