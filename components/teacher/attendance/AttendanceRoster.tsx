"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import type { AttendanceStatus } from "@prisma/client";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Loader2, Save, UserPlus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { saveAttendanceAction } from "@/actions/attendance";
import type { PickableStudent, RosterData } from "@/lib/attendance/queries";
import { MAX_NOTE, STATUSES, STATUS_LABEL } from "@/lib/attendance/shared";
import { addDays, formatVnTime, formatWeekdayDM } from "@/shared/vn-date";

const STYLE: Record<AttendanceStatus, { on: string; dot: string }> = {
  PRESENT: { on: "bg-emerald-600 border-emerald-600 text-white", dot: "bg-emerald-500" },
  LATE: { on: "bg-amber-500 border-amber-500 text-white", dot: "bg-amber-500" },
  ABSENT_EXCUSED: { on: "bg-sky-600 border-sky-600 text-white", dot: "bg-sky-500" },
  ABSENT_UNEXCUSED: { on: "bg-rose-600 border-rose-600 text-white", dot: "bg-rose-500" },
};

type Row = { studentId: string; name: string; status: AttendanceStatus; note: string; left: boolean; fromClass: string | null; added?: boolean; leave: RosterData["rows"][number]["leave"] };

/**
 * Danh sách điểm danh một ngày. Ngày chưa lưu: mọi bạn mặc định "Có mặt" (đơn xin nghỉ đã duyệt → "Nghỉ có phép" + lý do), nhãn "Chưa lưu".
 * Rời trang khi có thay đổi chưa lưu → trình duyệt hỏi. Lưu bị từ chối vì người khác vừa lưu → báo, bắt tải lại.
 */
export function AttendanceRoster(p: { roster: RosterData; today: string; className: string; students?: PickableStudent[]; onPickDay: (d: string) => void; onDirty?: (dirty: boolean) => void; onSaved: () => void }) {
  const initial = useMemo<Row[]>(
    () =>
      p.roster.rows.map((r) => {
        const approved = !p.roster.session && r.leave?.status === "APPROVED";
        return { studentId: r.studentId, name: r.name, status: r.status ?? (approved ? "ABSENT_EXCUSED" : "PRESENT"), note: r.note || (approved ? `Xin nghỉ: ${r.leave!.reason}` : ""), left: r.left, fromClass: r.fromClass, leave: r.leave };
      }),
    [p.roster],
  );
  const [rows, setRows] = useState<Row[]>(initial);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const dirty = useMemo(() => rows.length !== initial.length || rows.some((r, i) => r.status !== initial[i].status || r.note !== initial[i].note), [rows, initial]);
  // Thêm tay một em vào buổi này (học bù / học ghép một lần — PLAN-lich-rieng): mọi học sinh tại lớp chưa có trong danh sách
  const addable = useMemo(() => {
    const inList = new Set(rows.map((r) => r.studentId));
    return (p.students ?? []).filter((s) => !inList.has(s.id));
  }, [rows, p.students]);
  const addStudent = (id: string) => {
    const s = addable.find((x) => x.id === id);
    if (!s) return;
    setRows((rs) => [...rs, { studentId: s.id, name: s.name, status: "PRESENT", note: "", left: false, fromClass: s.classId === p.roster.classId ? null : (s.className ?? "chưa xếp lớp"), added: true, leave: null }]);
    setAdding(false);
  };
  const editable = rows.filter((r) => !r.left);

  const onDirty = p.onDirty;
  useEffect(() => {
    onDirty?.(dirty);
    return () => onDirty?.(false);
  }, [dirty, onDirty]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const set = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.studentId === id ? { ...r, ...patch } : r)));
  const counts = STATUSES.map((s) => ({ s, n: editable.filter((r) => r.status === s).length }));

  const save = async () => {
    if (saving || editable.length === 0) return;
    setSaving(true);
    setConflict(null);
    try {
      const res = await saveAttendanceAction({
        classId: p.roster.classId,
        day: p.roster.day,
        slot: p.roster.slot,
        rows: editable.map((r) => ({ studentId: r.studentId, status: r.status, note: r.note })),
        expectedUpdatedAt: p.roster.session?.updatedAt ?? null,
      });
      if (!res.success) {
        if (res.code === "CONFLICT") setConflict(res.error);
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      p.onSaved();
    } finally {
      setSaving(false);
    }
  };

  const canNext = p.roster.day < p.today;
  return (
    <div className="bg-white p-5 sm:p-7 rounded-3xl border border-blue-100 shadow-sm space-y-5" data-testid="roster">
      {/* Chọn ngày + trạng thái lưu */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={() => p.onPickDay(addDays(p.roster.day, -1))} className="h-11 w-11 rounded-xl border-2 border-slate-200 flex items-center justify-center hover:bg-slate-50" aria-label="Ngày trước">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <input
            type="date"
            value={p.roster.day}
            max={p.today}
            onChange={(e) => e.target.value && e.target.value <= p.today && p.onPickDay(e.target.value)}
            className="h-11 rounded-xl border-2 border-slate-200 px-3 text-base font-extrabold text-slate-800 focus:border-blue-400 focus:outline-none"
            aria-label="Ngày điểm danh"
          />
          <button onClick={() => canNext && p.onPickDay(addDays(p.roster.day, 1))} disabled={!canNext} className="h-11 w-11 rounded-xl border-2 border-slate-200 flex items-center justify-center hover:bg-slate-50 disabled:opacity-30" aria-label="Ngày sau">
            <ChevronRight className="w-5 h-5" />
          </button>
          {p.roster.day !== p.today && (
            <button onClick={() => p.onPickDay(p.today)} className="h-11 rounded-xl border-2 border-slate-200 px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">
              Hôm nay
            </button>
          )}
        </div>
        <div className="text-sm font-semibold" data-testid="save-state">
          {p.roster.session ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-700 px-3 py-1.5">
              <Check className="w-4 h-4" /> Đã lưu {formatVnTime(p.roster.session.savedAt)}
              {p.roster.session.savedBy ? ` bởi ${p.roster.session.savedBy}` : ""}
              {dirty && " · có thay đổi chưa lưu"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 text-amber-800 px-3 py-1.5">
              <AlertTriangle className="w-4 h-4" /> Chưa lưu — phụ huynh chưa thấy gì
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-slate-800">
          {p.className} · {formatWeekdayDM(p.roster.day)}
        </h2>
        {editable.length > 0 && (
          <button onClick={() => setRows((rs) => rs.map((r) => (r.left ? r : { ...r, status: "PRESENT" })))} className="text-sm font-semibold text-blue-700 hover:underline">
            Tất cả có mặt
          </button>
        )}
      </div>

      {conflict && (
        <div className="rounded-2xl border-2 border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 flex flex-wrap items-center justify-between gap-2">
          <span>{conflict}</span>
          <button onClick={p.onSaved} className="rounded-xl bg-rose-600 px-3 h-9 text-white">
            Tải lại
          </button>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="text-slate-500 font-semibold py-6 text-center">Hôm nay không có học sinh nào theo lịch. Xếp học sinh vào lớp ở Quản lý Người dùng, hoặc bấm Thêm học sinh.</p>
      ) : (
        <ol className="divide-y divide-slate-100" data-testid="roster-rows">
          {rows.map((r, i) => (
            <li key={r.studentId} className={cn("py-3 grid grid-cols-[2rem_minmax(0,1fr)] md:grid-cols-[2rem_minmax(0,1fr)_auto] min-[1800px]:grid-cols-[2rem_minmax(10rem,1fr)_auto_minmax(10rem,1.2fr)] gap-x-3 gap-y-2 items-center", r.left && "opacity-60")} data-student={r.studentId}>
              <span className="text-sm font-semibold text-slate-400 text-right">{i + 1}</span>
              <div className="min-w-0">
                <div className="font-extrabold text-slate-800 truncate">{r.name}</div>
                {r.left && <div className="text-xs font-semibold text-slate-500">đã rời lớp · chỉ xem</div>}
                {!r.left && r.fromClass && (
                  <div className="text-xs font-semibold text-violet-700" data-testid="row-from">
                    học ghép · lớp {r.fromClass}
                  </div>
                )}
                {r.added && (
                  <button onClick={() => setRows((rs) => rs.filter((x) => x.studentId !== r.studentId))} className="text-xs font-semibold text-slate-500 hover:text-rose-600 inline-flex items-center gap-0.5">
                    <X className="w-3 h-3" /> bỏ khỏi buổi này
                  </button>
                )}
                {r.leave && (
                  <div className={cn("text-xs font-semibold", r.leave.status === "APPROVED" ? "text-sky-700" : "text-amber-700")} data-testid="row-leave">
                    {r.leave.status === "APPROVED" ? "Phụ huynh xin nghỉ · đã đồng ý" : "Phụ huynh xin nghỉ · chờ duyệt"} · {r.leave.reason}
                  </div>
                )}
              </div>
              <div className="col-start-2 md:col-start-3 flex rounded-xl bg-slate-100 p-1 w-fit" role="radiogroup" aria-label={`Điểm danh ${r.name}`}>
                {STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={r.status === s}
                    disabled={r.left}
                    onClick={() => set(r.studentId, { status: s })}
                    className={cn(
                      "h-9 px-2.5 sm:px-3 rounded-lg text-xs sm:text-sm font-semibold border-2 border-transparent transition-colors whitespace-nowrap",
                      r.status === s ? STYLE[s].on : "text-slate-600 hover:bg-white",
                    )}
                  >
                    {STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
              <input
                value={r.note}
                maxLength={MAX_NOTE}
                disabled={r.left}
                onChange={(e) => set(r.studentId, { note: e.target.value })}
                placeholder="Ghi chú — phụ huynh xem được"
                aria-label={`Ghi chú cho ${r.name}`}
                className="col-start-2 md:col-[2/-1] min-[1800px]:col-[4] h-10 w-full rounded-xl border-2 border-slate-200 px-3 text-sm font-semibold placeholder:text-slate-400 placeholder:font-normal focus:border-blue-400 focus:outline-none disabled:bg-slate-50"
              />
            </li>
          ))}
        </ol>
      )}

      {p.students && (
        <div className="flex flex-wrap items-center gap-2" data-testid="add-student">
          {adding ? (
            <>
              <select
                autoFocus
                defaultValue=""
                onChange={(e) => addStudent(e.target.value)}
                className="h-10 min-w-0 max-w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 focus:border-blue-400 focus:outline-none"
                aria-label="Chọn học sinh thêm vào buổi này"
              >
                <option value="">Chọn học sinh…</option>
                {addable.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.className ?? "chưa xếp lớp"}
                  </option>
                ))}
              </select>
              <button onClick={() => setAdding(false)} className="h-10 rounded-xl px-3 text-sm font-semibold text-slate-500 hover:bg-slate-50">
                Huỷ
              </button>
            </>
          ) : (
            <button onClick={() => setAdding(true)} disabled={addable.length === 0} className="h-10 rounded-xl border-2 border-dashed border-slate-300 px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-40">
              <UserPlus className="w-4 h-4" /> Thêm học sinh
            </button>
          )}
          <span className="text-xs font-semibold text-slate-400">Em học bù hay học ghép một buổi. Em học ghép đều đặn thì đặt Lịch riêng ở tab Lịch học.</span>
        </div>
      )}

      {/* Tổng kết + Lưu */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-slate-600" data-testid="counts">
          {counts.map(({ s, n }) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <span className={cn("w-2.5 h-2.5 rounded-full", STYLE[s].dot)} /> {STATUS_LABEL[s]} {n}
            </span>
          ))}
        </div>
        <button
          onClick={save}
          disabled={saving || editable.length === 0 || (!dirty && !!p.roster.session)}
          className="h-12 rounded-2xl bg-[#324FD6] px-6 text-base font-extrabold text-white shadow-lg shadow-blue-200 hover:bg-blue-700 disabled:opacity-40 disabled:shadow-none inline-flex items-center justify-center gap-2"
        >
          {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
          {saving ? "Đang lưu…" : "Lưu điểm danh"}
        </button>
      </div>
    </div>
  );
}
