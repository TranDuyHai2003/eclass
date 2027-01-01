"use client";

import { useEffect, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Document, Page, pdfjs } from "react-pdf";
import { createPortal } from "react-dom";
import { FileWarning, Loader2, Maximize2, X } from "lucide-react";
import { cn, polyfillURLParse } from "@/lib/utils";
import { resolvePdfFileUrl } from "@/lib/pdf-url";
import type { PdfLayout } from "@/lib/pdf-question-anchors";

polyfillURLParse();
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.wrapper.js";

const DEFAULT_ASPECT = 1.414;

export interface RegionSegment {
  page: number;
  /** % chiều cao trang */
  top: number;
  bottom: number;
}

interface PdfRegionViewProps {
  url: string;
  /** null = chưa có vùng (vẫn tải tài liệu để onDocumentLoad chạy) */
  segments: RegionSegment[] | null;
  layout: Pick<PdfLayout, "left" | "right">;
  zoom?: number;
  onDocumentLoad?: (pdf: PDFDocumentProxy) => void;
  /** Nội dung hiển thị khi chưa có vùng */
  placeholder?: React.ReactNode;
  className?: string;
  /**
   * Tài liệu đã tải sẵn (từ PdfDocumentLoader). Có thì dùng chung, không tạo <Document> riêng —
   * cho phép vẽ nhiều vùng của cùng một file ở nhiều chỗ mà chỉ tải/phân tích file một lần.
   */
  pdf?: PDFDocumentProxy | null;
  /** Màn hẹp: chạm vào ảnh để xem toàn màn hình, nằm ngang cho chữ to. Mặc định tắt = như cũ */
  tapToOpen?: boolean;
}

/**
 * Hiển thị một vùng của PDF (có thể trải qua nhiều trang) như một ảnh liền mạch:
 * cắt lề trái/phải để chữ to hơn và chỉ render các trang thuộc vùng.
 * Giữ nguyên một <Document> khi đổi vùng nên chuyển câu không phải tải lại file.
 */
export default function PdfRegionView({
  url,
  segments,
  layout,
  zoom = 1,
  onDocumentLoad,
  placeholder,
  className,
  pdf,
  tapToOpen = false,
}: PdfRegionViewProps) {
  // The mobile zoom button can remount the measured element. Observe its replacement too.
  const [wrapper, setWrapper] = useState<HTMLDivElement | null>(null);
  const [full, setFull] = useState(false);
  const [width, setWidth] = useState(0);
  const [aspects, setAspects] = useState<Record<number, number>>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const el = wrapper;
    if (!el) return;
    const update = () => el.clientWidth > 0 && setWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [wrapper]);

  const viewWidth = Math.round((width || 600) * zoom);
  const visibleFraction = Math.max(0.3, (layout.right - layout.left) / 100);
  const pageRenderWidth = Math.round(viewWidth / visibleFraction);
  const offsetX = (pageRenderWidth * layout.left) / 100;

  const renderSegments = () =>
    segments?.map((seg, i) => {
      const pageHeight = pageRenderWidth * (aspects[seg.page] ?? DEFAULT_ASPECT);
      const height = (pageHeight * (seg.bottom - seg.top)) / 100;
      return (
        <div key={`${seg.page}-${seg.top}-${seg.bottom}`}>
          {i > 0 && <div className="mx-auto my-1 border-t border-dashed border-slate-300" style={{ width: viewWidth }} />}
          <div className="relative mx-auto overflow-hidden bg-white" style={{ width: viewWidth, height }}>
            <div className="absolute" style={{ left: -offsetX, top: -(pageHeight * seg.top) / 100 }}>
              <Page
                {...(pdf ? { pdf } : {})}
                pageNumber={seg.page}
                width={pageRenderWidth}
                devicePixelRatio={Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio : 1)}
                renderTextLayer={false}
                renderAnnotationLayer={false}
                loading={<div className="bg-white" style={{ width: pageRenderWidth, height: pageHeight }} />}
                onLoadSuccess={(page) => {
                  const ratio = page.originalHeight / page.originalWidth;
                  if (ratio > 0 && Math.abs((aspects[seg.page] ?? 0) - ratio) > 0.001) {
                    setAspects((prev) => ({ ...prev, [seg.page]: ratio }));
                  }
                }}
              />
            </div>
          </div>
        </div>
      );
    });

  if (pdf) {
    const view = (
      <div ref={setWrapper} className={cn("w-full overflow-x-auto", className)}>
        {!segments || segments.length === 0 ? placeholder : renderSegments()}
      </div>
    );
    if (!tapToOpen || !segments?.length || width >= 640) return view;
    return (
      <>
        <button type="button" data-testid="open-full" onClick={() => setFull(true)} className="block w-full text-left">
          {view}
          <span className="mx-auto mt-2 flex h-11 w-fit items-center gap-2 rounded-xl border-2 border-blue-200 bg-white px-4 text-sm font-bold text-blue-700"><Maximize2 className="h-4 w-4" aria-hidden /> Chạm để xem chữ to</span>
        </button>
        {full && (
          <FullScreen onClose={() => setFull(false)}>
            <PdfRegionView url={url} pdf={pdf} segments={segments} layout={layout} />
          </FullScreen>
        )}
      </>
    );
  }

  return (
    <div ref={setWrapper} className={cn("w-full overflow-x-auto", className)}>
      <Document
        file={resolvePdfFileUrl(url)}
        onLoadSuccess={(doc) => {
          setLoaded(true);
          onDocumentLoad?.(doc);
        }}
        loading={
          <div className="flex items-center justify-center gap-2 py-16 text-sm font-bold text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" /> Đang tải lời giải...
          </div>
        }
        error={
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-blue-500">
            <FileWarning className="h-8 w-8" />
            <p className="text-sm font-bold">Không thể tải file lời giải</p>
          </div>
        }
      >
        {loaded && (!segments || segments.length === 0) && placeholder}
        {renderSegments()}
      </Document>
    </div>
  );
}

/** Tải một file PDF (không hiển thị gì) và trả tài liệu qua onLoad để các PdfRegionView dùng chung. */
export function PdfDocumentLoader({
  url,
  onLoad,
  onError,
}: {
  url: string;
  onLoad: (pdf: PDFDocumentProxy) => void;
  onError?: () => void;
}) {
  return (
    <div className="hidden" aria-hidden>
      <Document file={resolvePdfFileUrl(url)} onLoadSuccess={onLoad} onLoadError={onError} loading={null} error={null} />
    </div>
  );
}

/** Phủ cả màn hình. Máy đang dựng thì xoay nội dung 90 độ, em cầm ngang máy là đọc được; máy đã tự xoay thì để nguyên */
function FullScreen({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Xem to" data-testid="full-view" className="fixed inset-0 z-[200] overflow-hidden bg-white">
      <div className="absolute left-0 top-0 flex flex-col landscape:h-full landscape:w-full portrait:left-full portrait:h-[100vw] portrait:w-[100dvh] portrait:origin-top-left portrait:rotate-90">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-1.5">
          <p className="text-sm font-bold text-slate-500">Xoay ngang máy để đọc</p>
          <button type="button" autoFocus onClick={onClose} data-testid="close-full" className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-slate-100 px-4 text-sm font-extrabold text-slate-800"><X className="h-4 w-4" /> Đóng</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
