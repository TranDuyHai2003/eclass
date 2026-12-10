"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Car, CheckCircle2, Clock3, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { createPickupAction, deletePickupAction } from "@/actions/parent-app";
import type { PickupReplyRow, PickupView } from "@/lib/parent-app/pickup";
import type { ScheduleItem } from "@/lib/attendance/schedule";
import { PICKUP_MINUTES, PICKUP_NOTE_MAX } from "@/lib/parent-app/shared";
import { formatVnTime } from "@/shared/vn-date";

/**
 * "Đón con êm ái" (Đợt 4): trên bảng điểm danh HÔM NAY — khi lớp có buổi tại lớp, thầy bấm [+10 phút] / [+15 phút] một lần
 * → phụ huynh nhận push ngay kèm giờ ra cổng mới; câu trả lời một chạm của phụ huynh hiện ở đây (tự tải lại mỗi 30 giây).
 */
export function PickupPanel(p: { classId: string; className: string; session: ScheduleItem | null; notice: PickupView | null; replies: PickupReplyRow[]; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const { notice, onChanged } = p;
  useEffect(() => {
    if (!notice) return;
    const t = setInterval(onChanged, 30_000);
    return () => clearInterval(t);
  }, [notice, onChanged]);
  if (!p.session && !notice) return null;

  const send = async (minutes: number) => {
    if (busy) return;
    if (!confirm(`Báo phụ huynh lớp ${p.className} về muộn ${minutes} phút (tan ${plus(p.session?.endTime ?? "", minutes)})? Mỗi buổi chỉ báo được một lần.`)) return;
    setBusy(`m${minutes}`);
    try {
      const r = await createPickupAction({ classId: p.classId, minutes, note: note.trim() || null });
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      setNote("");
      p.onChanged();
    } finally {
      setBusy(null);
    }
  };
  const cancel = async () => {
    if (!notice || busy) return;
    if (!confirm("Huỷ báo về muộn? Phụ huynh sẽ được báo lớp tan đúng giờ.")) return;
    setBusy("del");
    try {
      const r = await deletePickupAction(notice.id);
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      p.onChanged();
    } finally {
      setBusy(null);
    }
  };
  const waiting = p.replies.filter((r) => r.reply === "WAITING");
  const ok = p.replies.filter((r) => r.reply === "OK");
  return (
    <div className={cn("rounded-2xl border-2 px-5 py-4 space-y-3", notice ? "border-sky-200 bg-sky-50" : "border-slate-200 bg-white")} data-testid="pickup-panel">
      {notice ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold text-sky-900 inline-flex items-center gap-2">
              <Clock3 className="w-5 h-5" /> Đã báo về muộn {notice.minutes} phút · tan {notice.endTime} (thay vì {notice.originalEndTime}) · lúc {formatVnTime(notice.at)}
            </div>
            <button onClick={cancel} disabled={busy !== null} className="h-9 rounded-xl border-2 border-rose-200 px-3 text-[12px] font-extrabold text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1 disabled:opacity-40">
              {busy === "del" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />} Huỷ
            </button>
          </div>
          {notice.note && <p className="text-sm text-sky-900">Ghi chú: {notice.note}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm" data-testid="pickup-replies">
            <div className="rounded-xl bg-white/80 p-3">
              <div className="font-extrabold text-amber-800 inline-flex items-center gap-1">
                <Car className="w-4 h-4" /> Xe đang đợi ở cổng ({waiting.length})
              </div>
              <p className="text-slate-700 font-semibold">{waiting.length ? waiting.map((r) => `${r.studentName} (${r.relation ?? r.parentName})`).join(", ") : "Chưa có — các con cứ học nốt."}</p>
            </div>
            <div className="rounded-xl bg-white/80 p-3">
              <div className="font-extrabold text-emerald-800 inline-flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> Đã biết ({ok.length})
              </div>
              <p className="text-slate-700 font-semibold">{ok.length ? ok.map((r) => r.studentName).join(", ") : "Chưa có."}</p>
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
          <div>
            <div className="font-extrabold text-slate-800 inline-flex items-center gap-2">
              <Clock3 className="w-5 h-5 text-sky-600" /> Lớp về muộn? Báo phụ huynh một chạm
            </div>
            <p className="text-xs font-semibold text-slate-500">
              Buổi {p.session!.startTime}–{p.session!.endTime}. Phụ huynh nhận ngay giờ ra cổng mới và trả lời &quot;Đã biết&quot; / &quot;Xe đang đợi ở cổng&quot;. Mỗi buổi một lần, không quá 22:00.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={PICKUP_NOTE_MAX} placeholder="Ghi chú (vd chữa nốt đề 12)" className="h-10 w-56 rounded-xl border-2 border-slate-200 px-3 text-sm font-semibold focus:border-blue-400 focus:outline-none" aria-label="Ghi chú về muộn" />
            {PICKUP_MINUTES.map((m) => (
              <button key={m} onClick={() => send(m)} disabled={busy !== null} className="h-10 rounded-xl bg-sky-600 px-4 text-sm font-extrabold text-white shadow hover:bg-sky-700 disabled:opacity-40 inline-flex items-center gap-1" data-testid={`pickup-${m}`}>
                {busy === `m${m}` ? <Loader2 className="w-4 h-4 animate-spin" /> : null} +{m} phút → tan {plus(p.session!.endTime, m)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function plus(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return "";
  const t = h * 60 + m + minutes;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
