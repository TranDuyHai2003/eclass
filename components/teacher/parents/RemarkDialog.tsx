"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Send } from "lucide-react";
import { saveRemarkAction } from "@/actions/parent-app";
import { getRemarksAction } from "@/actions/remarks";
import type { RemarkView } from "@/lib/parent-app/remarks";
import { REMARK_EDIT_DAYS, REMARK_MAX } from "@/lib/parent-app/shared";
import { formatMonth, formatVnDateTime, vnMonth } from "@/shared/vn-date";

/**
 * Nhận xét định kỳ (đợt 2): thầy viết cho một tháng; trong 7 ngày sửa được bản cũ, sau đó tạo bản mới.
 * Gửi xong phụ huynh được báo trên app.
 */
export function RemarkDialog(p: { student: { id: string; name: string }; onClose: () => void; onSaved: () => void }) {
  const [period, setPeriod] = useState(vnMonth());
  const [content, setContent] = useState("");
  const [history, setHistory] = useState<RemarkView[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getRemarksAction(p.student.id).then((r) => {
      if (!alive) return;
      if (r.success) setHistory(r.items);
      else toast.error(r.error);
    });
    return () => {
      alive = false;
    };
  }, [p.student.id]);

  const latestOfMonth = history?.find((h) => h.period === period) ?? null;
  const editable = latestOfMonth && Date.now() - new Date(latestOfMonth.createdAt).getTime() < REMARK_EDIT_DAYS * 86_400_000;

  const submit = async () => {
    if (busy) return;
    if (!content.trim()) return void toast.error("Hãy nhập nhận xét.");
    setBusy(true);
    try {
      const r = await saveRemarkAction({ studentId: p.student.id, period, content });
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      p.onSaved();
      p.onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={`Nhận xét ${p.student.name}`}>
      <div className="bg-white rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto" data-testid="remark-dialog">
        <div>
          <div className="text-xs font-black tracking-[0.15em] text-blue-700 uppercase">Nhận xét gửi phụ huynh</div>
          <div className="text-lg font-black text-slate-800">{p.student.name}</div>
        </div>
        <label className="flex items-center gap-2 text-sm font-bold text-slate-600">
          Tháng
          <input type="month" value={period} max={vnMonth()} onChange={(e) => e.target.value && setPeriod(e.target.value)} className="h-11 rounded-xl border-2 border-slate-200 px-3 text-base font-extrabold text-slate-800 focus:border-blue-400 focus:outline-none" aria-label="Tháng nhận xét" />
        </label>
        {latestOfMonth && (
          <div className="rounded-2xl bg-slate-50 px-4 py-3 text-sm">
            <div className="font-bold text-slate-600">
              Đã gửi {formatVnDateTime(latestOfMonth.updatedAt)}
              {editable ? " · gửi lại sẽ sửa bản này" : " · đã quá 7 ngày, gửi lại sẽ tạo bản mới"}
            </div>
            <div className="whitespace-pre-wrap font-semibold text-slate-800 mt-1">{latestOfMonth.content}</div>
            {editable && !content && (
              <button onClick={() => setContent(latestOfMonth.content)} className="mt-2 text-xs font-bold text-blue-700 hover:underline">
                Chép vào ô để sửa
              </button>
            )}
          </div>
        )}
        <textarea
          value={content}
          maxLength={REMARK_MAX}
          onChange={(e) => setContent(e.target.value)}
          rows={6}
          placeholder={`Nhận xét ${formatMonth(period).toLowerCase()}: thái độ, tiến bộ, điều cần phụ huynh phối hợp…`}
          className="w-full rounded-2xl border-2 border-slate-200 px-4 py-3 text-base font-semibold text-slate-800 placeholder:font-normal focus:border-blue-400 focus:outline-none"
          aria-label="Nội dung nhận xét"
        />
        <div className="text-right text-xs font-semibold text-slate-400">
          {content.length}/{REMARK_MAX}
        </div>
        {history && history.filter((h) => h.period !== period).length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-bold text-slate-600">Các tháng trước ({history.filter((h) => h.period !== period).length})</summary>
            <ul className="mt-2 space-y-2">
              {history
                .filter((h) => h.period !== period)
                .map((h) => (
                  <li key={h.id} className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
                    <div className="font-bold text-slate-600">{formatMonth(h.period)}</div>
                    <div className="whitespace-pre-wrap font-semibold text-slate-800">{h.content}</div>
                  </li>
                ))}
            </ul>
          </details>
        )}
        <div className="flex gap-2 justify-end">
          <button onClick={p.onClose} className="h-11 rounded-xl border-2 border-slate-200 px-4 text-sm font-extrabold text-slate-700">
            Đóng
          </button>
          <button onClick={submit} disabled={busy || !content.trim()} className="h-11 rounded-xl bg-[#2563EB] px-4 text-sm font-extrabold text-white inline-flex items-center gap-2 disabled:opacity-40" data-testid="remark-submit">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Gửi nhận xét
          </button>
        </div>
      </div>
    </div>
  );
}
