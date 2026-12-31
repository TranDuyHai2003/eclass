import { Eye } from "lucide-react";

const btn = "h-9 rounded-[10px] px-3 text-sm font-bold";

/** Dải báo trên cùng khi thầy đang xem như học sinh */
export function StudentViewBanner({ name }: { name: string | null | undefined }) {
  return (
    <form action="/api/xem-nhu-hoc-sinh" method="post" data-testid="student-view-banner" className="flex w-full flex-wrap items-center justify-center gap-x-4 gap-y-2 bg-[#FFC933] px-4 py-2 text-sm text-[#17234B]">
      <span className="flex items-center gap-2">
        <Eye className="h-4 w-4 shrink-0" aria-hidden />
        <span>
          Thầy đang xem như <b>{name ?? "học sinh"}</b>. Chỉ xem, không lưu gì.
        </span>
      </span>
      <span className="flex gap-2">
        <button type="submit" name="doi" value="1" className={`${btn} bg-white/70 hover:bg-white`}>Đổi em khác</button>
        <button type="submit" data-testid="student-view-exit" className={`${btn} bg-[#17234B] text-white hover:bg-[#25315C]`}>Về trang của thầy</button>
      </span>
    </form>
  );
}
