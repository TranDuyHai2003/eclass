import Link from "next/link";
import { Eye } from "lucide-react";

/** Thầy bấm để chọn một em rồi xem web đúng như em đó thấy (lib/student-view.ts) */
export function StudentViewButton({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      href="/teacher/xem-nhu-hoc-sinh"
      prefetch={false}
      onClick={onClick}
      data-testid="student-view-open"
      className="flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-[14px] border-2 border-b-4 border-[#D9A300] bg-[#FFC933] px-3 text-[15px] font-extrabold text-[#17234B] transition-colors hover:bg-[#FFD75E]"
    >
      <Eye className="h-[18px] w-[18px]" aria-hidden /> Xem như học sinh
    </Link>
  );
}
