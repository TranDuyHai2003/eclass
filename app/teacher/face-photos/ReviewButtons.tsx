"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { worldReviewFacePhoto } from "@/actions/worldFacePhoto";

/** Duyệt / từ chối một ảnh thẻ mặt (server action kiểm lại quyền ADMIN / TEACHER) */
export function ReviewButtons({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState<null | "ok" | "no">(null);
  const act = (approve: boolean) =>
    start(async () => {
      const r = await worldReviewFacePhoto(id, approve);
      if (!r.success) {
        toast.error(r.error === "gone" ? "Ảnh đã được xử lý hoặc học sinh đã đổi ảnh." : "Không thực hiện được.");
      } else setDone(approve ? "ok" : "no");
      router.refresh();
    });
  if (done) return <p className={`text-center text-sm font-bold ${done === "ok" ? "text-emerald-600" : "text-rose-600"}`}>{done === "ok" ? "Đã duyệt" : "Đã từ chối"}</p>;
  return (
    <div className="flex gap-2">
      <button type="button" disabled={pending} onClick={() => act(true)} className="flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
        Duyệt
      </button>
      <button type="button" disabled={pending} onClick={() => act(false)} className="flex-1 rounded-xl bg-rose-600 px-3 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50">
        Từ chối
      </button>
    </div>
  );
}
