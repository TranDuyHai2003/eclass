"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { openBookQuestion } from "@/actions/redo";
import type { QuestionSheet } from "@/lib/redo/book";
import { findPiece, type Part, type Piece } from "@/lib/redo/paper";
import { paintFlow, type Flow } from "@/lib/redo/reflow";

const PdfRegionView = dynamic(() => import("@/components/pdf/PdfRegionView"), { ssr: false });
const PDFViewer = dynamic(() => import("@/components/ui/pdf-viewer"), { ssr: false });

/** Lật qua lật lại không phải hỏi máy chủ lần nữa */
const sheets = new Map<string, Promise<QuestionSheet | null>>();
function sheetOf(itemId: string, twin: boolean) {
  const key = `${itemId}${twin ? "+" : ""}`;
  let s = sheets.get(key);
  if (!s) {
    s = openBookQuestion(itemId, twin).catch(() => null).then((r) => { if (!r) sheets.delete(key); return r; });
    sheets.set(key, s);
  }
  return s;
}

export type Shown = { sheet: QuestionSheet | null; piece: Piece | null } | "loading";
/** Tải phần đề hoặc lời giải của một câu. `width` = bề ngang để xếp dòng; null = chưa cần tải */
export function usePiece(itemId: string, twin: boolean, part: Part, width: number | null): Shown {
  const [shown, setShown] = useState<Shown>("loading");
  useEffect(() => {
    if (width === null) return;
    let on = true;
    setShown("loading");
    void (async () => {
      const sheet = await sheetOf(itemId, twin), piece = sheet && await findPiece(sheet, part, width);
      if (on) setShown({ sheet, piece });
    })();
    return () => { on = false; };
  }, [itemId, twin, part, width]);
  return shown;
}

/** Đề, hoặc lời giải, của một câu: xếp lại dòng cho vừa màn hình, không chắc thì hiện ảnh gốc. `flow` = chỉ vẽ phần này của đề (đáp án đã tách thành ô riêng) */
export function PieceView({ shown, label, part, flow, size }: { shown: Shown; label: string; part: Part; flow?: Flow[]; size: number }) {
  return (
    <div data-testid={part === "solution" ? "book-solution" : "book-question"} data-shown={shown === "loading" ? "loading" : shown.piece?.flow ? "flow" : shown.piece ? "image" : "whole"}>
      {shown === "loading" ? <p className="cho"><Loader2 size={18} className="animate-spin" aria-hidden /> {part === "solution" ? "Đang mở lời giải" : "Đang mở đề"}</p>
        : shown.piece?.flow ? <FlowView flow={flow ?? shown.piece.flow} size={size} />
        : shown.piece ? <PdfRegionView url={shown.piece.url} pdf={shown.piece.pdf} segments={shown.piece.segments} layout={shown.piece.layout} tapToOpen />
        : part === "solution" ? <p className="cho">Bài này chưa tách riêng lời giải từng câu.</p>
        : shown.sheet ? <>
          <p className="cho">Đề này chưa tách riêng từng câu. Em tìm {label} trong đề bên dưới nhé.</p>
          <div style={{ height: "60vh" }}><PDFViewer url={shown.sheet.pdfUrl} flat maxPageWidth={900} renderTextLayer={false} scrollTarget={null} /></div>
        </> : <p className="cho">Chưa mở được đề. Em kiểm tra mạng rồi thử lại nhé.</p>}
    </div>
  );
}

export function FlowView({ flow, size }: { flow: Flow[]; size: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    let width = 0;
    const watch = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; paintFlow(el, flow, size); } });
    watch.observe(el);
    return () => watch.disconnect();
  }, [flow, size]);
  return <div ref={box} className="chude" role="img" aria-label={flow.map((f) => f.text).join(" ")} />;
}
