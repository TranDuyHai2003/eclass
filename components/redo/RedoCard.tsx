import Link from "next/link";
import { ArrowRight, NotebookPen, RotateCcw } from "lucide-react";
import { BOOK_PATH, REDO_PATH } from "@/lib/redo/config";

/** Thẻ trên trang chủ học sinh. Có câu tới ngày thì mời làm đúng một câu; không thì chỉ để lối vào sổ lỗi. Em chưa có câu nào thì ẩn */
export function RedoCard({ due, fixed, total }: { due: number; /** Số câu làm lại đúng trong bảy ngày qua */ fixed: number; /** Mọi câu trong sổ */ total: number }) {
  if (total <= 0) return null;
  if (due <= 0) {
    return (
      <Link href={BOOK_PATH} prefetch={false} data-testid="book-card" className="flex items-center gap-3 rounded-2xl border-2 border-blue-100 bg-white px-4 py-3 hover:border-blue-300">
        <NotebookPen className="h-5 w-5 shrink-0 text-amber-600" />
        <span className="min-w-0 flex-1 text-base font-bold text-slate-900">Sổ lỗi của em{fixed > 0 && <span className="block text-sm font-semibold text-emerald-700">Bảy ngày qua em làm lại đúng {fixed} câu</span>}</span>
        <ArrowRight className="h-5 w-5 shrink-0 text-slate-400" />
      </Link>
    );
  }
  return (
    <div className="overflow-hidden rounded-3xl border-2 border-amber-300 bg-amber-50">
    <Link href={REDO_PATH} prefetch={false} data-testid="redo-card" className="group flex items-center gap-3 p-4 transition-colors hover:bg-amber-100 sm:p-5">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-amber-950"><RotateCcw className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-black text-slate-900 sm:text-lg">Thử lại 1 câu cũ</span>
        <span className="block text-sm font-semibold text-slate-600">{fixed > 0 ? `Bảy ngày qua em làm lại đúng ${fixed} câu.` : "Câu em từng sai, giờ thử lại xem."}</span>
      </span>
      <ArrowRight className="h-5 w-5 shrink-0 text-amber-900 transition-transform group-hover:translate-x-0.5" />
    </Link>
    <Link href={BOOK_PATH} prefetch={false} data-testid="book-link" className="flex min-h-12 items-center gap-2 border-t-2 border-amber-200 bg-white px-4 text-base font-bold text-blue-800 hover:bg-blue-50 sm:px-5"><NotebookPen className="h-5 w-5 text-amber-600" /> Mở sổ lỗi của em</Link>
    </div>
  );
}
