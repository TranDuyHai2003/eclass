import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PdfLayout } from "@/lib/pdf-question-anchors";

/**
 * Vẽ một vùng của PDF (phần đề của một câu, có thể trải qua vài trang) thành MỘT ảnh JPEG — để gửi kèm cho Trợ lý AI
 * khi học sinh bấm "Hỏi AI" ở màn kết quả (PLAN ai-tim-bai mục 5.3: câu chưa nối video → gửi ảnh câu cắt từ đề).
 * Chỉ chạy ở trình duyệt. Trả null nếu không vẽ được (PDF lỗi, canvas bị chặn).
 */
export type RegionSegmentLike = { page: number; top: number; bottom: number };

const TARGET_WIDTH = 1100; // đủ nét cho AI đọc công thức, ảnh ra thường < 300 KB
const MAX_SEGMENTS = 3;
const MAX_HEIGHT = 5000;

export async function renderRegionImage(pdf: PDFDocumentProxy, segments: RegionSegmentLike[], layout: Pick<PdfLayout, "left" | "right">): Promise<Blob | null> {
  if (typeof document === "undefined" || !segments.length) return null;
  try {
    const visible = Math.max(0.3, (layout.right - layout.left) / 100);
    const parts: { canvas: HTMLCanvasElement; sx: number; sy: number; sw: number; sh: number }[] = [];
    for (const seg of segments.slice(0, MAX_SEGMENTS)) {
      const page = await pdf.getPage(seg.page);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: TARGET_WIDTH / visible / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas } as Parameters<typeof page.render>[0]).promise;
      const sy = (canvas.height * seg.top) / 100;
      const sh = Math.max(1, (canvas.height * (seg.bottom - seg.top)) / 100);
      parts.push({ canvas, sx: (canvas.width * layout.left) / 100, sy, sw: canvas.width * visible, sh });
    }
    const width = Math.round(Math.max(...parts.map((p) => p.sw)));
    const height = Math.min(MAX_HEIGHT, Math.round(parts.reduce((s, p) => s + p.sh, 0)));
    const out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    const octx = out.getContext("2d");
    if (!octx) return null;
    octx.fillStyle = "#fff";
    octx.fillRect(0, 0, width, height);
    let y = 0;
    for (const p of parts) {
      octx.drawImage(p.canvas, p.sx, p.sy, p.sw, p.sh, 0, y, p.sw, p.sh);
      y += p.sh;
    }
    return await new Promise<Blob | null>((resolve) => out.toBlob((b) => resolve(b), "image/jpeg", 0.85));
  } catch {
    return null;
  }
}
