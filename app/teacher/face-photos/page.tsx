import { facePhotoQueue } from "@/lib/world/facePhotoService";
import { facePhotoEnv } from "@/lib/world/facePhotoServer";
import { facePhotoUrl } from "@/lib/world/facePhoto";
import { ReviewButtons } from "./ReviewButtons";

export const dynamic = "force-dynamic";
export const metadata = { title: "Duyệt ảnh thẻ mặt" };

/**
 * Hàng đợi duyệt ảnh thẻ mặt học sinh tự tải trong Thế giới Toán (docs/ai-reviews/cdn-assets/PLAN.md). Layout /teacher đã
 * chặn chỉ ADMIN / TEACHER. Ảnh bị báo cáo lên trước. Duyệt → các bạn khác thấy (từ lần vào phòng kế tiếp của học sinh);
 * từ chối → xoá file trên CDN 99, học sinh thấy "chưa được duyệt" và quay về nhân vật chibi.
 */
export default async function FacePhotosPage() {
  const cfg = facePhotoEnv();
  const items = await facePhotoQueue();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black text-slate-900">Duyệt ảnh thẻ mặt</h1>
        <p className="mt-1 text-sm text-slate-600">
          Ảnh học sinh tự tải để hiện trên thẻ mặt nhân vật trong Thế giới Toán. Chưa duyệt thì chỉ chính học sinh thấy; các bạn khác thấy nhân vật chibi.
          Chỉ duyệt ảnh phù hợp với lớp học (không thông tin cá nhân, không nội dung xấu).
        </p>
        {!cfg && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">Máy chủ ảnh (CDN 99) chưa được cấu hình — học sinh chưa tải ảnh được.</p>}
      </div>
      {items.length === 0 ? (
        <p className="rounded-xl bg-white px-4 py-8 text-center text-slate-500 shadow-sm">Không có ảnh nào chờ duyệt.</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          {items.map((it) => {
            const url = cfg ? facePhotoUrl(cfg.base, it.file) : null;
            return (
              <li key={it.id} className="flex flex-col gap-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
                {url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- ảnh 256² trên CDN 99 (tên ngẫu nhiên), không qua tối ưu ảnh
                  <img src={url} alt={`Ảnh của ${it.userName}`} width={256} height={256} className="aspect-square w-full rounded-xl bg-slate-100 object-cover" />
                ) : (
                  <div className="grid aspect-square w-full place-items-center rounded-xl bg-slate-100 text-xs text-slate-400">không có CDN</div>
                )}
                <div className="min-w-0 text-sm">
                  <p className="truncate font-bold text-slate-900">{it.userName || "(chưa đặt tên)"}</p>
                  <p className="truncate text-slate-500">{it.className ?? "—"} · {it.userEmail}</p>
                  <p className="text-xs text-slate-400">{it.createdAt.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</p>
                  {it.reportCount > 0 && <p className="mt-1 inline-block rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">Bị báo cáo {it.reportCount} lần</p>}
                </div>
                <ReviewButtons id={it.id} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
