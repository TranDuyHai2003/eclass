"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { saveScheduleAction } from "@/actions/attendance";
import { groupSchedule, MAX_SCHEDULE_ITEMS, validateSchedule, type ScheduleItem } from "@/lib/attendance/schedule";
import { WEEKDAY_LONG, type Weekday } from "@/shared/vn-date";

type Draft = { key: number; weekday: number; startTime: string; endTime: string; mode: "ONLINE" | "OFFLINE" };

/** Lịch cố định theo tuần của lớp: thêm / sửa / xoá buổi rồi [Lưu lịch]. Phụ huynh thấy ngay ở lần mở app sau. */
export function ScheduleEditor(p: { classId: string; className: string; items: ScheduleItem[]; onSaved: () => void }) {
  const [rows, setRows] = useState<Draft[]>(() => p.items.map((it, i) => ({ key: i, ...it })));
  const [nextKey, setNextKey] = useState(p.items.length);
  const [saving, setSaving] = useState(false);
  const check = useMemo(() => validateSchedule(rows.map(({ key: _k, ...r }) => r)), [rows]);
  const dirty = JSON.stringify(rows.map(({ key: _k, ...r }) => r)) !== JSON.stringify(p.items);

  const set = (key: number, patch: Partial<Draft>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = () => {
    if (rows.length >= MAX_SCHEDULE_ITEMS) return;
    const last = rows[rows.length - 1];
    setRows((rs) => [...rs, { key: nextKey, weekday: last ? Math.min(7, last.weekday + 2) : 1, startTime: last?.startTime ?? "19:00", endTime: last?.endTime ?? "21:00", mode: last?.mode ?? "OFFLINE" }]);
    setNextKey((k) => k + 1);
  };
  const save = async () => {
    if (!check.ok || saving) return;
    setSaving(true);
    try {
      const res = await saveScheduleAction({ classId: p.classId, items: check.items });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      p.onSaved();
    } finally {
      setSaving(false);
    }
  };

  const input = "h-11 rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-bold text-slate-800 focus:border-blue-400 focus:outline-none";
  return (
    <div className="bg-white p-5 sm:p-7 rounded-3xl border border-blue-100 shadow-sm space-y-5" data-testid="schedule-editor">
      <div>
        <h2 className="text-lg font-extrabold text-slate-800">Lịch học hằng tuần · {p.className}</h2>
        <p className="text-sm font-semibold text-slate-500">
          Buổi <b>Tại lớp</b> có điểm danh và được nhắc nếu quên. Nghỉ lễ, học bù, đổi một buổi lẻ chưa có ở đợt này — thầy vẫn điểm danh được ngày không có trên lịch.
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="text-slate-500 font-semibold py-4">Chưa có buổi nào. Phụ huynh sẽ thấy &quot;Thầy chưa cập nhật lịch học&quot;.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r, i) => (
            <li key={r.key} className="grid grid-cols-2 sm:grid-cols-[1fr_auto_auto_auto_auto] gap-2 items-center rounded-2xl bg-slate-50 p-3" data-testid="schedule-row">
              <select value={r.weekday} onChange={(e) => set(r.key, { weekday: Number(e.target.value) })} className={input} aria-label={`Thứ của buổi ${i + 1}`}>
                {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((w) => (
                  <option key={w} value={w}>
                    {WEEKDAY_LONG[w]}
                  </option>
                ))}
              </select>
              <select value={r.mode} onChange={(e) => set(r.key, { mode: e.target.value as Draft["mode"] })} className={input} aria-label={`Hình thức buổi ${i + 1}`}>
                <option value="OFFLINE">Tại lớp</option>
                <option value="ONLINE">Online</option>
              </select>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-500">
                từ <input type="time" value={r.startTime} onChange={(e) => set(r.key, { startTime: e.target.value })} className={input} aria-label={`Giờ bắt đầu buổi ${i + 1}`} />
              </label>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-500">
                đến <input type="time" value={r.endTime} onChange={(e) => set(r.key, { endTime: e.target.value })} className={input} aria-label={`Giờ kết thúc buổi ${i + 1}`} />
              </label>
              <button onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="h-11 w-11 rounded-xl text-rose-600 hover:bg-rose-50 flex items-center justify-center justify-self-end" aria-label={`Xoá buổi ${i + 1}`}>
                <Trash2 className="w-5 h-5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {!check.ok && rows.length > 0 && <p className="text-sm font-semibold text-rose-600">{check.error}</p>}
      {check.ok && check.items.length > 0 && (
        <p className="text-sm font-semibold text-slate-600" data-testid="schedule-summary">
          Phụ huynh sẽ thấy:{" "}
          {groupSchedule(check.items)
            .map((g) => `${g.daysLong} · ${g.startTime}–${g.endTime} · ${g.mode === "OFFLINE" ? "tại lớp" : "online"}`)
            .join("; ")}
        </p>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <button onClick={add} disabled={rows.length >= MAX_SCHEDULE_ITEMS} className="h-11 rounded-xl border-2 border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2 disabled:opacity-40">
          <Plus className="w-4 h-4" /> Thêm buổi
        </button>
        <button
          onClick={save}
          disabled={saving || !check.ok || !dirty}
          className="h-12 rounded-2xl bg-[#324FD6] px-6 text-base font-extrabold text-white shadow-lg shadow-blue-200 hover:bg-blue-700 disabled:opacity-40 disabled:shadow-none inline-flex items-center justify-center gap-2"
        >
          {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
          {saving ? "Đang lưu…" : "Lưu lịch"}
        </button>
      </div>
    </div>
  );
}
