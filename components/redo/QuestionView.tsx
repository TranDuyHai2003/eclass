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

/** Đề, hoặc lời giải, của một câu: xếp lại dòng cho vừa màn hình, không chắc thì hiện ảnh gốc */
export function QuestionView({ itemId, label, twin = false, part = "question", onRight }: { itemId: string; label: string; twin?: boolean; part?: Part; /** Đáp án đúng, khi mở lời giải */ onRight?: (right: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{ sheet: QuestionSheet | null; piece: Piece | null } | "loading">("loading");
  const right = useRef(onRight);
  useEffect(() => { right.current = onRight; });
  useEffect(() => {
    let on = true;
    setShown("loading");
    void (async () => {
      const sheet = await sheetOf(itemId, twin);
      if (on && sheet) right.current?.(sheet.right);
      const piece = sheet && await findPiece(sheet, part, box.current?.clientWidth || 340);
      if (on) setShown({ sheet, piece });
    })();
    return () => { on = false; };
  }, [itemId, twin, part]);

  return (
    <div ref={box} data-testid={part === "solution" ? "book-solution" : "book-question"} data-shown={shown === "loading" ? "loading" : shown.piece?.flow ? "flow" : shown.piece ? "image" : "whole"}>
      {shown === "loading" ? <p className="cho"><Loader2 size={18} className="animate-spin" aria-hidden /> {part === "solution" ? "Đang mở lời giải" : "Đang mở đề"}</p>
        : shown.piece?.flow ? <FlowView flow={shown.piece.flow} />
        : shown.piece ? <PdfRegionView url={shown.piece.url} pdf={shown.piece.pdf} segments={shown.piece.segments} layout={shown.piece.layout} tapToOpen />
        : part === "solution" ? <p className="cho">Bài này chưa tách riêng lời giải từng câu.</p>
        : shown.sheet ? <>
          <p className="cho">Đề này chưa tách riêng từng câu. Em tìm {label} trong đề bên dưới nhé.</p>
          <div style={{ height: "60vh" }}><PDFViewer url={shown.sheet.pdfUrl} flat maxPageWidth={900} renderTextLayer={false} scrollTarget={null} /></div>
        </> : <p className="cho">Chưa mở được đề. Em kiểm tra mạng rồi thử lại nhé.</p>}
    </div>
  );
}

function FlowView({ flow }: { flow: Flow[] }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    let width = 0;
    const watch = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; paintFlow(el, flow); } });
    watch.observe(el);
    return () => watch.disconnect();
  }, [flow]);
  return <div ref={box} className="de" role="img" aria-label={flow.map((f) => f.text).join(" ")} />;
}
