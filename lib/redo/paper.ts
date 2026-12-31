/** Tìm phần đề hoặc phần lời giải của một câu trong file PDF. Chỉ chạy ở trình duyệt */
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { analyzePdfCached } from "@/lib/pdf-analysis-client";
import { buildAutoAnchors, regionSegments, resolveRegion, splitRegion, type SolutionAnchorsData } from "@/lib/pdf-question-anchors";
import { resolvePdfFileUrl } from "@/lib/pdf-url";
import type { QuestionSheet } from "./book";
import { reflow, type Flow } from "./reflow";
import { hasDrawing, trimWorkspace } from "./workspace-lines";

type Segment = ReturnType<typeof regionSegments>[number];
export type Part = "question" | "solution";
/** `flow` = xếp lại dòng được. Không thì vẽ ảnh các đoạn `segments` */
export interface Piece { pdf: PDFDocumentProxy; url: string; segments: Segment[]; layout: SolutionAnchorsData["layout"]; flow: Flow[] | null }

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

/** Bỏ khung "Bài làm" ở cuối đề, trừ khi trong đó còn hình */
async function trim(pdf: PDFDocumentProxy, segment: Segment): Promise<Segment> {
  const page = await pdf.getPage(segment.page), view = page.getViewport({ scale: 1 });
  if (view.rotation) return segment;
  const rows = new Map<number, { x: number; text: string; top: number }[]>();
  for (const item of (await page.getTextContent()).items) {
    if (!("str" in item) || !item.str.trim()) continue;
    const [x, y] = view.convertToViewportPoint(item.transform[4], item.transform[5]), key = Math.round(y);
    rows.set(key, [...(rows.get(key) ?? []), { x, text: item.str, top: 100 * (y - item.height) / view.height }]);
  }
  const lines = Array.from(rows, ([y, row]) => ({ baseline: 100 * y / view.height, top: Math.min(...row.map((r) => r.top)), text: row.sort((a, b) => a.x - b.x).map((r) => r.text).join("") }));
  const cut = trimWorkspace(segment, lines);
  return cut !== segment && hasDrawing(await inkRows(page, cut.bottom, segment.bottom)) ? segment : cut;
}

/** `needMark`: file có lời giải thì bắt buộc có mốc "Lời giải" để cắt đề, không có thì coi như không tìm thấy, để không lộ lời giải */
function cut(anchors: SolutionAnchorsData, questionId: string, part: Part, needMark: boolean): Segment[] | null {
  const region = resolveRegion(anchors, questionId);
  if (!region) return null;
  const { question, solution } = splitRegion(region, anchors.solutionMarks);
  const want = part === "solution" ? solution ?? (needMark ? region : null) : needMark && !solution ? null : question;
  if (!want) return null;
  // Bỏ mẩu đầu trang sau quá mỏng (chỉ có dòng tiêu đề lặp lại của phiếu)
  const segments = regionSegments(want, anchors.layout).filter((s, i) => i === 0 || s.bottom - s.top >= 3);
  return segments.length ? segments : null;
}

/** Hai câu liền nhau thường chung một đề: giữ ba file gần nhất để lật câu không phải tải lại */
const files = new Map<string, Promise<PDFDocumentProxy>>();
function open(url: string) {
  const had = files.get(url);
  if (had) return had;
  const doc = (async () => {
    const { pdfjs } = await import("react-pdf");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.wrapper.js";
    return pdfjs.getDocument({ url: resolvePdfFileUrl(url) }).promise;
  })();
  files.set(url, doc);
  doc.catch(() => files.delete(url));
  if (files.size > 3) {
    const [old, gone] = files.entries().next().value!;
    files.delete(old);
    void gone.then((d) => d.destroy()).catch(() => {});
  }
  return doc;
}

/** null = không tách được câu này trong file nào */
export async function findPiece(sheet: QuestionSheet, part: Part, width: number): Promise<Piece | null> {
  const answers = sheet.solutionPdfUrl, order = part === "question" ? [sheet.pdfUrl, answers] : [answers, sheet.pdfUrl];
  for (const url of new Set(order)) {
    if (!url) continue;
    try {
      const pdf = await open(url);
      const anchors = sheet.anchors?.pdfUrl === url ? sheet.anchors : buildAutoAnchors(await analyzePdfCached(pdf), sheet.sectionIds, url);
      const segments = cut(anchors, sheet.questionId, part, url === answers);
      if (!segments) continue;
      if (part === "question") segments.push(await trim(pdf, segments.pop()!));
      const flow = await reflow(pdf, segments, width).catch(() => null);
      return { pdf, url, segments, layout: anchors.layout, flow };
    } catch (e) {
      console.error("[redo] Không mở được đề", e);
    }
  }
  return null;
}
