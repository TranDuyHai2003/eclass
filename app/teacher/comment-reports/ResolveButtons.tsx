"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { resolveCommentReportsAction } from "@/actions/comment-moderation";

/** Giữ lại / xoá một bình luận bị báo cáo (server action kiểm lại quyền). Xoá phải bấm hai lần. */
export function ResolveButtons({ id, replies }: { id: string; replies: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const act = async (action: "keep" | "delete") => {
    setBusy(true);
    const r = await resolveCommentReportsAction(id, action).catch(() => null);
    setBusy(false);
    if (r?.success) toast.success(action === "keep" ? "Đã giữ lại bình luận" : "Đã xoá bình luận");
    else toast.error(r?.error || "Không thực hiện được.");
    router.refresh();
  };
  const btn = "min-h-11 flex-1 rounded-xl px-4 text-sm font-semibold disabled:opacity-50 sm:flex-none";
  return confirming ? (
    <div className="flex flex-wrap items-center gap-2">
      <p className="w-full text-sm font-semibold text-slate-700">Xoá hẳn bình luận này{replies > 0 ? ` và ${replies} trả lời bên dưới` : ""}?</p>
      <button type="button" disabled={busy} onClick={() => act("delete")} className={`${btn} bg-rose-600 text-white hover:bg-rose-700`}>Xoá hẳn</button>
      <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={`${btn} bg-slate-100 text-slate-700 hover:bg-slate-200`}>Thôi</button>
    </div>
  ) : (
    <div className="flex gap-2">
      <button type="button" disabled={busy} onClick={() => act("keep")} className={`${btn} bg-slate-100 text-slate-700 hover:bg-slate-200`}>Giữ lại</button>
      <button type="button" disabled={busy} onClick={() => setConfirming(true)} className={`${btn} bg-rose-600 text-white hover:bg-rose-700`}>Xoá bình luận</button>
    </div>
  );
}
