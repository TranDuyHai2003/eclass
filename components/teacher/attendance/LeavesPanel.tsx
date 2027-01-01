"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { decideLeaveAction } from "@/actions/parent-app";
import type { PendingLeave } from "@/lib/parent-app/leaves";
import { LEAVE_NOTE_MAX } from "@/lib/parent-app/shared";
import { formatVnDateTime, formatWeekdayDM } from "@/shared/vn-date";

const STATUS: Record<PendingLeave["status"], { label: string; cls: string }> = {
  PENDING: { label: "Chờ duyệt", cls: "bg-amber-100 text-amber-800" },
  APPROVED: { label: "Đã đồng ý", cls: "bg-emerald-100 text-emerald-800" },
  REJECTED: { label: "Đã từ chối", cls: "bg-rose-100 text-rose-800" },
  CANCELLED: { label: "Phụ huynh đã rút", cls: "bg-slate-100 text-slate-600" },
};

/**
 * Đơn xin nghỉ phụ huynh gửi từ app (đợt 2): chờ duyệt lên đầu, đồng ý / từ chối kèm lời nhắn; ngày đã đồng ý được
 * điền sẵn "Nghỉ có phép" trên bảng điểm danh. Phụ huynh được báo ngay (kể cả giờ yên lặng).
 */
export function LeavesPanel(p: { leaves: PendingLeave[]; onPickDay: (day: string, classId: string) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const pending = p.leaves.filter((l) => l.status === "PENDING");
  const done = p.leaves.filter((l) => l.status !== "PENDING");

  const decide = async (l: PendingLeave, status: "APPROVED" | "REJECTED") => {
    if (busy) return;
    const note = (notes[l.id] ?? "").trim() || null;
    if (status === "REJECTED" && !confirm(`Từ chối đơn xin nghỉ ${formatWeekdayDM(l.day)} của ${l.student.name}?`)) return;
    setBusy(l.id);
    try {
      const r = await decideLeaveAction(l.id, status, note);
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  const Row = (l: PendingLeave) => (
    <li key={l.id} className="py-4 space-y-2" data-leave={l.id} data-status={l.status}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-extrabold text-slate-800">{l.student.name}</span>
        {l.student.className && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">{l.student.className}</span>}
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", STATUS[l.status].cls)}>{STATUS[l.status].label}</span>
        <span className="text-xs font-semibold text-slate-500">
          {l.parent.relation ? `${l.parent.relation} · ` : ""}
          {l.parent.name} gửi {formatVnDateTime(l.createdAt)}
        </span>
      </div>
      <div className="text-sm font-semibold text-slate-700">
        Xin nghỉ{" "}
        <button onClick={() => l.student.classId && p.onPickDay(l.day, l.student.classId)} className="text-blue-700 hover:underline">
          {formatWeekdayDM(l.day)}
        </button>{" "}
        · {l.reason}
        {l.note ? <span className="font-semibold text-slate-600"> — {l.note}</span> : null}
      </div>
      {l.status === "PENDING" && (
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <input
            value={notes[l.id] ?? ""}
            maxLength={LEAVE_NOTE_MAX}
            onChange={(e) => setNotes((n) => ({ ...n, [l.id]: e.target.value }))}
            placeholder="Lời nhắn cho phụ huynh (tuỳ chọn)"
            aria-label={`Lời nhắn cho đơn của ${l.student.name}`}
            className="h-10 flex-1 min-w-0 rounded-xl border-2 border-slate-200 px-3 text-sm font-semibold placeholder:font-normal focus:border-blue-400 focus:outline-none"
          />
          <div className="flex gap-2">
            <button onClick={() => decide(l, "APPROVED")} disabled={busy !== null} className="h-10 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 inline-flex items-center gap-1.5" data-testid="leave-approve">
              {busy === l.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Đồng ý
            </button>
            <button onClick={() => decide(l, "REJECTED")} disabled={busy !== null} className="h-10 rounded-xl border-2 border-rose-200 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40 inline-flex items-center gap-1.5" data-testid="leave-reject">
              <X className="w-4 h-4" /> Từ chối
            </button>
          </div>
        </div>
      )}
    </li>
  );

  return (
    <div className="bg-white p-5 sm:p-7 rounded-3xl border border-blue-100 shadow-sm space-y-4" data-testid="leaves-panel">
      <div>
        <h2 className="text-lg font-extrabold text-slate-800">Đơn xin nghỉ từ app phụ huynh</h2>
        <p className="text-sm font-semibold text-slate-500">Đồng ý → ngày đó được điền sẵn &quot;Nghỉ có phép&quot; khi điểm danh. Phụ huynh được báo ngay khi thầy quyết định.</p>
      </div>
      {pending.length === 0 ? (
        <p className="text-slate-500 font-semibold py-3" data-testid="leaves-empty">Không có đơn nào đang chờ.</p>
      ) : (
        <ol className="divide-y divide-slate-100" data-testid="leaves-pending">
          {pending.map(Row)}
        </ol>
      )}
      {done.length > 0 && (
        <details className="pt-2 border-t border-slate-100">
          <summary className="cursor-pointer text-sm font-semibold text-slate-600">Đã xử lý gần đây ({done.length})</summary>
          <ol className="divide-y divide-slate-100 opacity-80" data-testid="leaves-done">
            {done.map(Row)}
          </ol>
        </details>
      )}
    </div>
  );
}
