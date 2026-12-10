"use client";

import { useState } from "react";
import { toast } from "sonner";
import { DoorOpen, Loader2 } from "lucide-react";
import { studentPickupPingAction } from "@/actions/parent-app";
import type { StudentPickupState } from "@/lib/parent-app/pickup";

/**
 * Thẻ "Con đang ra cổng" (Đợt 4, note app 03 — chế độ học sinh tự bấm): hiện trong 15 phút cuối buổi học tại lớp
 * (tới 30 phút sau khi tan) cho học sinh có bố mẹ dùng app; bấm một lần → bố mẹ nhận push ngay.
 */
export function PickupPing({ state }: { state: StudentPickupState }) {
  const [sent, setSent] = useState(state.sent);
  const [busy, setBusy] = useState(false);
  if (!state.hasParents || (!state.canPing && !sent)) return null;
  const ping = async () => {
    if (busy || sent) return;
    setBusy(true);
    try {
      const r = await studentPickupPingAction();
      if (!r.success) return void toast.error(r.error);
      if (r.sent) {
        setSent(true);
        toast.success(r.message);
      } else toast.info(r.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rounded-3xl border-2 border-sky-200 bg-sky-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid="pickup-ping">
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-600 text-white">
          <DoorOpen className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="font-black text-slate-900">{sent ? "Đã báo bố mẹ: em đang ra cổng" : "Sắp tan học? Báo bố mẹ một chạm"}</p>
          <p className="text-sm font-semibold text-slate-600">{sent ? "Bố mẹ đã nhận thông báo, ra cổng cẩn thận nhé." : `Lớp tan lúc ${state.endTime ?? "…"}. Bấm khi em bắt đầu xuống cầu thang — bố mẹ sẽ nhận ngay trên app.`}</p>
        </div>
      </div>
      {!sent && (
        <button onClick={ping} disabled={busy} className="h-12 shrink-0 rounded-2xl bg-sky-600 px-5 text-base font-extrabold text-white shadow-lg shadow-sky-200 hover:bg-sky-700 disabled:opacity-40 inline-flex items-center justify-center gap-2" data-testid="pickup-ping-btn">
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <DoorOpen className="w-5 h-5" />} Con đang ra cổng
        </button>
      )}
    </section>
  );
}
