import Link from "next/link";
import { commentReportQueue } from "@/lib/comments/moderation";
import { COMMENT_AUTO_HIDE_AT, reasonLabel } from "@/lib/comments/shared";
import { ResolveButtons } from "./ResolveButtons";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bình luận bị báo cáo" };

const time = (d: Date) => d.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });

/** Bình luận học sinh báo cáo dưới bài giảng (docs/ai-reviews/parent-app/PLAN-bao-cao-binh-luan.md). Layout /teacher đã chặn chỉ ADMIN / TEACHER. */
export default async function CommentReportsPage() {
  const items = await commentReportQueue();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Bình luận bị báo cáo</h1>
        <p className="mt-1 max-w-[70ch] text-sm text-slate-600">
          Bạn nào báo cáo thì bạn đó không thấy bình luận nữa. Đủ {COMMENT_AUTO_HIDE_AT} bạn báo thì bình luận tạm ẩn với cả lớp cho tới khi thầy chọn Giữ lại hoặc Xoá.
        </p>
      </div>
      {items.length === 0 ? (
        <p className="rounded-xl bg-white px-4 py-8 text-center text-slate-500 shadow-sm">Không có bình luận nào bị báo cáo.</p>
      ) : (
        <ul className="space-y-4">
          {items.map((c) => {
            const before = [...new Set(c.reports.map((r) => r.content))].filter((t) => t !== c.content);
            return (
              <li key={c.id} data-testid="comment-report" className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
                  <span className="font-bold text-slate-900">{c.user.name || "(chưa đặt tên)"}</span>
                  {c.user.studyClass && <span>{c.user.studyClass.name}</span>}
                  <span>{time(c.createdAt)}</span>
                  {c.autoHidden && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Đang tạm ẩn</span>}
                </div>
                <p className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 px-3 py-2 text-slate-800">{c.content}</p>
                {before.map((t) => (
                  <p key={t} className="whitespace-pre-wrap break-words text-sm text-slate-600"><b>Lúc bị báo cáo:</b> {t}</p>
                ))}
                {c.images.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {c.images.map((url) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh học sinh đính kèm, chỉ thầy xem */}
                        <img src={url} alt="Ảnh trong bình luận" className="h-24 w-24 rounded-xl bg-slate-100 object-cover" />
                      </a>
                    ))}
                  </div>
                )}
                <ul className="space-y-1 text-sm text-slate-700">
                  {c.reports.map((r, i) => (
                    <li key={i} className="break-words">
                      <b className="text-rose-700">{reasonLabel(r.reason)}</b> · {r.reporter.name || "Học sinh"} · {time(r.createdAt)}
                      {r.note && <span className="block text-slate-600">“{r.note}”</span>}
                    </li>
                  ))}
                </ul>
                <Link href={`/watch/${c.lessonId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-600 hover:underline">Mở bài: {c.lesson.title}</Link>
                <ResolveButtons id={c.id} replies={c._count.children} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
