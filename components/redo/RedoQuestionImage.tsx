"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { FileText, Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { analyzePdfCached } from "@/lib/pdf-analysis-client";
import { buildAutoAnchors, regionSegments, resolveRegion, splitRegion, type SolutionAnchorsData } from "@/lib/pdf-question-anchors";
import { hasDrawing, trimWorkspace } from "@/lib/redo/workspace-lines";
import { pieceWidth, printedTopic, questionPieces, strips, wrapStem, type Piece } from "@/lib/redo/question-layout";
import type { RedoTest } from "@/lib/redo/service";

const PdfRegionView = dynamic(() => import("@/components/pdf/PdfRegionView"), { ssr: false });
const PdfDocumentLoader = dynamic(() => import("@/components/pdf/PdfRegionView").then((m) => m.PdfDocumentLoader), { ssr: false });
const PDFViewer = dynamic(() => import("@/components/ui/pdf-viewer"), { ssr: false });

/** Mỗi hàng điểm ảnh trong khoảng cao (phần trăm trang) có nét mực hay không; 4 hàng ứng với 1% chiều cao trang. */
async function inkRows(page: PDFPageProxy, top: number, bottom: number): Promise<boolean[]> {
  const viewport = page.getViewport({ scale: 400 / page.getViewport({ scale: 1 }).height });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = 400;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  const y = Math.floor(top * 4), rows = Math.max(1, Math.ceil(bottom * 4) - y), w = canvas.width;
  const px = ctx.getImageData(0, y, w, rows).data;
  return Array.from({ length: rows }, (_, r) => {
    for (let i = r * w * 4; i < (r + 1) * w * 4; i += 4) if (Math.min(px[i], px[i + 1], px[i + 2]) < 215) return true;
    return false;
  });
}

/** Một file PDF: tài liệu + vị trí các câu. `ready` = đã dò xong (kể cả không dò được) */
interface Source { pdf: PDFDocumentProxy | null; anchors: SolutionAnchorsData | null; ready: boolean; trimmed?: ReturnType<typeof regionSegments>; preview?: Preview }
const EMPTY: Source = { pdf: null, anchors: null, ready: false };

type Preview = { canvas: HTMLCanvasElement; pieces: Piece[] };
const recent = new Map<string, Preview>();

/** Render only the question strip. Keep at most four small strips across accordion opens. */
async function mobilePreview(pdf: PDFDocumentProxy, segment: ReturnType<typeof regionSegments>[number], trimmedWorkspace: boolean, bodyX: number) {
  const { page, top, bottom } = segment;
  const id = pdf.fingerprints?.join("/");
  const key = JSON.stringify([id, page, top, bottom, trimmedWorkspace, bodyX]);
  if (id && recent.has(key)) return recent.get(key);
  const source = await pdf.getPage(page);
  const size = source.getViewport({ scale: 1 });
  const scale = bodyX && size.width <= 640 && size.height * (bottom - top) / 100 <= 110 ? 3 : 2;
  const viewport = source.getViewport({ scale });
  const y = Math.floor(viewport.height * top / 100);
  const height = Math.ceil(viewport.height * bottom / 100) - y;
  if (viewport.rotation || viewport.width > 1920 || height <= 0 || height * viewport.width > 1_200_000) return;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  await source.render({ canvas, canvasContext: ctx, viewport, transform: [1, 0, 0, 1, 0, -y], background: "#fff" }).promise;
  const image = ctx.getImageData(0, 0, canvas.width, height);
  const pieces = wrapStem(image, questionPieces(image, trimmedWorkspace), bodyX * scale);
  if (!pieces.length) return;
  const preview = { canvas, pieces };
  if (id) {
    if (recent.size >= 4) recent.delete(recent.keys().next().value!);
    recent.set(key, preview);
  }
  return preview;
}

function Strip({ canvas, piece, zoom }: { canvas: HTMLCanvasElement; piece: Piece; zoom: number }) {
  const { y, height } = piece;
  const spans = useMemo(() => strips(piece), [piece]);
  const width = pieceWidth(piece);
  const paint = useCallback((el: HTMLCanvasElement | null) => {
    const ctx = el?.getContext("2d");
    let offset = 0;
    for (const span of spans) {
      ctx?.drawImage(canvas, span.x, y, span.width, height, offset, 0, span.width, height);
      offset += span.width;
    }
  }, [canvas, spans, y, height]);
  return <canvas ref={paint} width={width} height={height} className="mx-auto block h-auto w-full"
    style={piece.basis ? { width: width / piece.basis * 100 + "%", marginInline: 0 } : { maxWidth: width * 0.85 * zoom }} />;
}

/**
 * Hiện đề của MỘT câu, cắt từ PDF. Tìm trong file đề trước; file đề không tách được câu này mới dùng phần đề trong file
 * lời giải, và chỉ khi file đó có mốc "Lời giải" để cắt bỏ, nếu không thì mở cả đề. Không bao giờ hiện phần lời giải.
 */
export function RedoQuestionImage({ test, questionId, label, notebook = false, tools }: { notebook?: boolean; tools?: HTMLElement | null; test: Omit<RedoTest, "title" | "area" | "questions">; questionId: string; label: string }) {
  const [paper, setPaper] = useState<Source>(EMPTY);
  const [solution, setSolution] = useState<Source>(EMPTY);
  const [showPaper, setShowPaper] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);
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
      const segments = notebook && url === test.pdfUrl ? cut(anchors, questionId, false)?.segments : undefined;
      let trimmedWorkspace = false;
      let bodyX = 0;
      if (segments?.length) {
        const last = segments.length - 1;
        try {
          const page = await pdf.getPage(segments[last].page);
          const view = page.getViewport({ scale: 1 });
          if (view.rotation === 0) {
            const rows = new Map<number, { x: number; text: string; top: number }[]>();
            const text = (await page.getTextContent()).items.filter(t => "str" in t).filter(t => t.str.trim());
            for (const [index, item] of text.entries()) {
              const [x, y] = view.convertToViewportPoint(item.transform[4], item.transform[5]);
              if (!last && printedTopic(item.str) && y * 100 / view.height >= segments[0].top &&
                  y * 100 / view.height < segments[0].top + 3) {
                const next = text[index + 1];
                if (next && /^\p{L}{2}/u.test(next.str.trim()) && Math.abs(next.transform[5] - item.transform[5]) < 2)
                  bodyX = view.convertToViewportPoint(next.transform[4], next.transform[5])[0];
              }
              const key = Math.round(y);
              const row = rows.get(key) ?? [];
              row.push({ x, text: item.str, top: 100 * (y - item.height) / view.height });
              rows.set(key, row);
            }
            const lines = Array.from(rows, ([baseline, row]) => ({
              baseline: 100 * baseline / view.height,
              top: Math.min(...row.map((r) => r.top)),
              text: row.sort((a, b) => a.x - b.x).map((r) => r.text).join(""),
            }));
            const cutTo = trimWorkspace(segments[last], lines);
            if (cutTo !== segments[last] && !hasDrawing(await inkRows(page, cutTo.bottom, segments[last].bottom))) {
              segments[last] = cutTo;
              trimmedWorkspace = true;
            }
          }
        } catch { /* PDF không có lớp chữ đọc được thì giữ nguyên đề. */ }
      }
      let preview: Preview | undefined;
      if (notebook && window.matchMedia("(max-width: 560px)").matches) {
        if (segments?.length === 1) {
          try { preview = await mobilePreview(pdf, segments[0], trimmedWorkspace, bodyX); }
          catch { /* Giữ trình xem PDF khi không đọc được điểm ảnh. */ }
        }
        setZoom(preview ? 1 : 1.75);
      }
      set({ pdf, anchors, ready: true, trimmed: segments, preview });
    },
    [test, notebook, questionId],
  );

  const inPaper = useMemo(() => cut(paper.anchors, questionId, false), [paper.anchors, questionId]);
  const useSolution = paper.ready && !inPaper && !!test.solutionPdfUrl;
  const inSolution = useMemo(() => cut(solution.anchors, questionId, true), [solution.anchors, questionId]);
  const found = inPaper ? { ...inPaper, segments: paper.trimmed ?? inPaper.segments, pdf: paper.pdf, url: test.pdfUrl } : useSolution && inSolution ? { ...inSolution, pdf: solution.pdf, url: test.solutionPdfUrl! } : null;
  const loading = !paper.ready || (useSolution && !solution.ready);
  const whole = showPaper || (!loading && !found);

  const controls = (
      <>
        {!notebook && found && !showPaper && (
          <>
            <button type="button" aria-label="Thu nhỏ đề" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z - 0.25))} className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-white disabled:opacity-30"><ZoomOut className="h-4 w-4" /></button>
            <button type="button" aria-label="Phóng to đề" disabled={zoom >= 2.5} onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))} className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-white disabled:opacity-30"><ZoomIn className="h-4 w-4" /></button>
          </>
        )}
        {found && (
          <button type="button" onClick={() => setShowPaper((v) => !v)} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-[13px] font-bold text-blue-700 hover:bg-white">
            <FileText className="h-4 w-4" /> <span>{showPaper ? "Chỉ câu này" : "Xem cả đề"}</span>
          </button>
        )}
      </>
  );

  return (
    <div className={notebook ? "overflow-hidden bg-white" : "overflow-hidden rounded-2xl border-2 border-blue-100 bg-white"}>
      <PdfDocumentLoader url={test.pdfUrl} onLoad={(pdf) => load(pdf, test.pdfUrl, setPaper)} onError={() => setPaper({ ...EMPTY, ready: true })} />
      {useSolution && (
        <PdfDocumentLoader url={test.solutionPdfUrl!} onLoad={(pdf) => load(pdf, test.solutionPdfUrl!, setSolution)} onError={() => setSolution({ ...EMPTY, ready: true })} />
      )}

      {notebook ? tools && createPortal(controls, tools) : (
        <div className="flex flex-wrap items-center gap-1 border-b border-blue-100 bg-blue-50/60 px-1 py-1 sm:px-3">
          <p className="min-w-14 flex-1 truncate text-sm font-black text-slate-800" data-testid="redo-label">{found?.label ?? label}</p>
          {controls}
        </div>
      )}

      {loading ? (
        <div className="flex h-56 items-center justify-center gap-2 text-sm font-bold text-slate-400"><Loader2 className="h-5 w-5 animate-spin text-blue-600" /> Đang mở đề</div>
      ) : whole ? (
        <>
          {!found && <p className="bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">Đề này chưa tách riêng được từng câu. Em tìm <b>{label}</b> trong đề bên dưới nhé.</p>}
          <div className="h-[60vh] bg-slate-100">
            <PDFViewer url={test.pdfUrl} flat maxPageWidth={900} renderTextLayer={false} scrollTarget={inPaper ? { page: inPaper.start.page, yPct: inPaper.start.y, key: questionId, label } : null} />
          </div>
        </>
      ) : (
        <div className="p-2 sm:p-3" data-testid="redo-question-image">
          {notebook && zoom > 1 && <p className="py-1 text-center text-[13px] font-semibold text-slate-700">Vuốt ngang để xem hết đề và hình</p>}
          {paper.preview ? (
            <>
              <button type="button" data-testid="open-full" onClick={() => setFull(true)} className="block w-full py-2">
                <span className="block overflow-x-auto">
                  <span className={paper.preview.pieces[0].basis ? "mx-auto flex max-w-[360px] flex-col gap-2" : "flex flex-col gap-3"} style={{ width: zoom * 100 + "%" }}>
                    {paper.preview.pieces.map((piece, i) => <Strip key={i} piece={piece} canvas={paper.preview!.canvas} zoom={zoom} />)}
                  </span>
                </span>
                <span className="mt-2 block text-[13px] font-bold text-blue-700">Chạm để xem to</span>
              </button>
              {full && createPortal(
                <dialog ref={(el) => { if (el && !el.open) el.showModal(); }} data-testid="full-view" aria-label="Xem to"
                  onClose={() => setFull(false)} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-white p-0">
                  <div className="absolute left-0 top-0 flex flex-col landscape:h-full landscape:w-full portrait:left-full portrait:h-[100vw] portrait:w-[100dvh] portrait:origin-top-left portrait:rotate-90">
                    <form method="dialog" className="flex shrink-0 items-center justify-between px-4 text-sm font-bold">
                      Xoay ngang máy để đọc
                      <button data-testid="close-full" className="min-h-11 px-4 text-blue-700">Đóng</button>
                    </form>
                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
                      <PdfRegionView url={found!.url} pdf={found!.pdf} segments={found!.segments} layout={{ left: 0, right: 100 }} />
                    </div>
                  </div>
                </dialog>, document.body)}
            </>
          ) : <PdfRegionView url={found!.url} pdf={found!.pdf} segments={found!.segments} layout={found!.layout} zoom={zoom} tapToOpen />}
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
