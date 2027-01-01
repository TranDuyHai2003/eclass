"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { FileText, Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { analyzePdfCached } from "@/lib/pdf-analysis-client";
import { buildAutoAnchors, regionSegments, resolveRegion, splitRegion, type SolutionAnchorsData } from "@/lib/pdf-question-anchors";
import type { RedoTest } from "@/lib/redo/service";

const PdfRegionView = dynamic(() => import("@/components/pdf/PdfRegionView"), { ssr: false });
const PdfDocumentLoader = dynamic(() => import("@/components/pdf/PdfRegionView").then((m) => m.PdfDocumentLoader), { ssr: false });
const PDFViewer = dynamic(() => import("@/components/ui/pdf-viewer"), { ssr: false });

/** Một file PDF: tài liệu + vị trí các câu. `ready` = đã dò xong (kể cả không dò được) */
interface Source { pdf: PDFDocumentProxy | null; anchors: SolutionAnchorsData | null; ready: boolean }
const EMPTY: Source = { pdf: null, anchors: null, ready: false };

/**
 * Hiện đề của MỘT câu, cắt từ PDF. Tìm trong file đề trước; file đề không tách được câu này mới dùng phần đề trong file
 * lời giải, và chỉ khi file đó có mốc "Lời giải" để cắt bỏ, nếu không thì mở cả đề. Không bao giờ hiện phần lời giải.
 */
export function RedoQuestionImage({ test, questionId, label }: { test: Omit<RedoTest, "title" | "area" | "questions">; questionId: string; label: string }) {
  const [paper, setPaper] = useState<Source>(EMPTY);
  const [solution, setSolution] = useState<Source>(EMPTY);
  const [showPaper, setShowPaper] = useState(false);
  const [zoom, setZoom] = useState(1);
  const started = useRef(new Set<string>());

  const load = useCallback(
    async (pdf: PDFDocumentProxy, url: string, set: (s: Source) => void) => {
      if (started.current.has(url)) return;
      started.current.add(url);
      let anchors = test.anchors?.pdfUrl === url ? test.anchors : null;
      try {
        anchors ??= buildAutoAnchors(await analyzePdfCached(pdf), test.sectionIds, url);
      } catch (e) {
        console.error("[redo] Không dò được vị trí câu", e);
      }
      set({ pdf, anchors, ready: true });
    },
    [test],
  );

  const inPaper = useMemo(() => cut(paper.anchors, questionId, false), [paper.anchors, questionId]);
  const useSolution = paper.ready && !inPaper && !!test.solutionPdfUrl;
  const inSolution = useMemo(() => cut(solution.anchors, questionId, true), [solution.anchors, questionId]);
  const found = inPaper ? { ...inPaper, pdf: paper.pdf, url: test.pdfUrl } : useSolution && inSolution ? { ...inSolution, pdf: solution.pdf, url: test.solutionPdfUrl! } : null;
  const loading = !paper.ready || (useSolution && !solution.ready);
  const whole = showPaper || (!loading && !found);

  return (
    <div className="overflow-hidden rounded-3xl border-2 border-b-[5px] border-[#DCD5F6] bg-white">
      <PdfDocumentLoader url={test.pdfUrl} onLoad={(pdf) => load(pdf, test.pdfUrl, setPaper)} onError={() => setPaper({ ...EMPTY, ready: true })} />
      {useSolution && (
        <PdfDocumentLoader url={test.solutionPdfUrl!} onLoad={(pdf) => load(pdf, test.solutionPdfUrl!, setSolution)} onError={() => setSolution({ ...EMPTY, ready: true })} />
      )}

      <div className="flex flex-wrap items-center gap-1 border-b border-[#ECE7FB] bg-[#F8F6FF] py-1 pl-4 pr-2 sm:pl-5 sm:pr-3">
        <p className="min-w-14 flex-1 truncate text-sm font-extrabold text-slate-800" data-testid="redo-label">{found?.label ?? label}</p>
        {found && !showPaper && (
          <>
            <button type="button" aria-label="Thu nhỏ đề" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z - 0.25))} className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-white disabled:opacity-30"><ZoomOut className="h-4 w-4" /></button>
            <button type="button" aria-label="Phóng to đề" disabled={zoom >= 2.5} onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))} className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-white disabled:opacity-30"><ZoomIn className="h-4 w-4" /></button>
          </>
        )}
        {found && (
          <button type="button" onClick={() => setShowPaper((v) => !v)} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-sm font-bold text-blue-700 hover:bg-white">
            <FileText className="h-4 w-4" /> <span>{showPaper ? "Chỉ câu này" : "Xem cả đề"}</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex h-56 items-center justify-center gap-2 text-sm font-bold text-slate-400"><Loader2 className="h-5 w-5 animate-spin text-blue-600" /> Đang mở đề</div>
      ) : whole ? (
        <>
          {!found && <p className="bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">Đề này chưa tách riêng được từng câu. Em tìm <b>{label}</b> trong đề bên dưới nhé.</p>}
          <div className="h-[60vh] bg-[#F1EDFF]">
            <PDFViewer url={test.pdfUrl} flat maxPageWidth={900} renderTextLayer={false} scrollTarget={inPaper ? { page: inPaper.start.page, yPct: inPaper.start.y, key: questionId, label } : null} />
          </div>
        </>
      ) : (
        <div className="p-2 sm:p-3" data-testid="redo-question-image">
          <PdfRegionView url={found!.url} pdf={found!.pdf} segments={found!.segments} layout={found!.layout} zoom={zoom} tapToOpen />
        </div>
      )}
    </div>
  );
}

/** Phần đề của câu. `needMark`: file có lời giải → bắt buộc có mốc "Lời giải" để cắt, không có thì coi như không tìm thấy */
function cut(anchors: SolutionAnchorsData | null, questionId: string, needMark: boolean) {
  const region = anchors && resolveRegion(anchors, questionId);
  if (!anchors || !region) return null;
  const split = splitRegion(region, anchors.solutionMarks);
  if (needMark && !split.solution) return null;
  // Bỏ mẩu đầu trang sau quá mỏng (chỉ có dòng tiêu đề lặp lại của phiếu)
  const segments = regionSegments(split.question, anchors.layout).filter((s, i) => i === 0 || s.bottom - s.top >= 3);
  return segments.length ? { segments, layout: anchors.layout, start: region.start, label: region.label } : null;
}
