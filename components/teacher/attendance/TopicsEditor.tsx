"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveTopicAction } from "@/actions/parent-app";
import { sessionsOnDay, type ScheduleItem, type ScheduleOverride } from "@/lib/attendance/schedule";
import { addDays, formatWeekdayDM } from "@/shared/vn-date";

/** Hai tuần tới lớp học bài gì: học sinh thấy ở khung đầu trang chủ */
export function TopicsEditor({ classId, className, items, overrides, topics, today }: { classId: string; className: string; items: ScheduleItem[]; overrides: ScheduleOverride[]; topics: Record<string, string>; today: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState(topics);
  const [saved, setSaved] = useState(topics);
  const [busy, setBusy] = useState(false);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((day) => ({ day, session: sessionsOnDay(items, day, overrides)[0] })).filter((d) => d.session);
  const changed = days.filter(({ day }) => (draft[day] ?? "").trim() !== (saved[day] ?? ""));

  const save = async () => {
    setBusy(true);
    try {
      for (const { day } of changed) {
        const r = await saveTopicAction(classId, day, draft[day] ?? "");
        if (!r.success) return void toast.error(r.error);
        setSaved((s) => ({ ...s, [day]: (draft[day] ?? "").trim() }));
      }
      toast.success("Đã lưu. Học sinh thấy ngay trên trang chủ.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white p-5 sm:p-7 rounded-[2.5rem] border border-blue-100 shadow-sm space-y-4" data-testid="topics-editor">
      <div>
        <h2 className="text-lg font-black text-slate-800">Bài sẽ học, lớp {className}</h2>
        <p className="text-sm font-semibold text-slate-500">Học sinh thấy tên bài ở khung đầu trang chủ. Để trống thì trang chủ chỉ hiện ngày giờ.</p>
      </div>
      {days.length === 0 ? (
        <p className="font-semibold text-slate-500">Lớp chưa có lịch tuần. Thêm lịch ở khung phía trên trước.</p>
      ) : (
        <>
          <ul className="space-y-2">
            {days.map(({ day, session }) => (
              <li key={day}>
                <label className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                  <span className="w-44 shrink-0 text-sm font-bold text-slate-700">{formatWeekdayDM(day)}, {session.startTime}</span>
                  <input value={draft[day] ?? ""} maxLength={120} onChange={(e) => setDraft((d) => ({ ...d, [day]: e.target.value }))} placeholder="Tên bài sẽ học" className="h-11 min-w-0 flex-1 rounded-xl border-2 border-slate-200 bg-white px-3 text-base text-slate-800 focus:border-blue-400 focus:outline-none" />
                </label>
              </li>
            ))}
          </ul>
          <button onClick={save} disabled={busy || !changed.length} className="h-11 rounded-xl bg-[#324FD6] px-5 text-sm font-extrabold text-white hover:bg-blue-700 disabled:opacity-40" data-testid="topics-save">{busy ? "Đang lưu" : "Lưu tên bài"}</button>
        </>
      )}
    </div>
  );
}
