import Link from "next/link";
import { ArrowRight, RotateCcw } from "lucide-react";
import { BOOK_PATH, REDO_PATH } from "@/lib/redo/config";
import { coverOf } from "@/lib/redo/cover";
import type { HomeBook } from "@/lib/redo/saved";
import { cn } from "@/lib/utils";

/** Cuốn sổ lỗi trên trang chủ học sinh: đúng bìa em chọn, bấm là mở. Sổ trống vẫn hiện để em biết sổ nằm ở đâu */
export function RedoCard({ due, fixed, total, color, tall = false }: HomeBook & { /** Đứng cạnh thẻ khoá học: bìa ở trên */ tall?: boolean }) {
  const cover = coverOf(color);
  return (
    <section data-testid="book-card" className={cn("flex flex-col overflow-hidden rounded-3xl border-2 border-blue-100 bg-white shadow-[0_4px_0_0_#dbe7ff]", tall ? "h-full" : "sm:flex-row")}>
      <Link href={BOOK_PATH} prefetch={false} data-testid="book-link" className={cn("group relative flex items-center justify-center bg-cover bg-center px-6 py-6", tall ? "min-h-56 flex-1" : "sm:w-[44%] sm:py-8")}
        style={{ backgroundImage: `url(/so-loi/${cover.art}.svg)`, backgroundColor: cover.ground }}>
        <span className="absolute inset-y-0 left-0 w-3" style={{ backgroundColor: cover.deep }} aria-hidden />
        <span className="rounded-xl border-2 bg-[#fffdf6] px-6 py-3 text-center shadow-lg transition-transform group-hover:-translate-y-0.5" style={{ borderColor: cover.ink }}>
          <span className="block text-2xl font-black text-slate-900 sm:text-[26px]">Sổ lỗi của em</span>
          <span className="block text-sm font-bold text-slate-600">{total > 0 ? `${total} câu trong sổ` : "Chưa có câu nào"}</span>
        </span>
      </Link>
      <div className={cn("flex flex-wrap items-center gap-3 p-4 sm:p-5", !tall && "sm:flex-1")}>
        <p className="w-full text-sm font-semibold text-slate-600 sm:w-auto sm:min-w-[9rem] sm:flex-1">
          {total === 0 ? "Câu em làm sai sẽ tự vào đây." : fixed > 0 ? `Bảy ngày qua em làm lại đúng ${fixed} câu.` : "Xem lại câu sai và lý do em đã ghi."}
        </p>
        {due > 0 && <Link href={REDO_PATH} prefetch={false} data-testid="redo-card" className="inline-flex min-h-11 items-center gap-2 rounded-xl border-2 border-blue-200 bg-white px-3 text-sm font-bold text-blue-800 hover:border-blue-500"><RotateCcw className="h-4 w-4" aria-hidden /> Thử lại 1 câu cũ</Link>}
        <Link href={BOOK_PATH} prefetch={false} className="btn-3d btn-3d-blue h-11 flex-1 px-5 text-base sm:flex-none">Mở sổ <ArrowRight className="h-4 w-4" aria-hidden /></Link>
      </div>
    </section>
  );
}
