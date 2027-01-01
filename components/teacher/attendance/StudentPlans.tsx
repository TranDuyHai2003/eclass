"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarCog, Loader2, Pencil, Save, Undo2 } from "lucide-react";
import { clearStudentPlanAction, setStudentPlanAction } from "@/actions/attendance";
import type { PlanRow } from "@/lib/attendance/plan";
import type { ClassScheduleBlock, PickableStudent } from "@/lib/attendance/queries";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { WEEKDAY_LONG, type Weekday } from "@/shared/vn-date";

const key = (classId: string, weekday: number) => `${classId}|${weekday}`;

/**
 * Lịch riêng từng học sinh (docs/ai-reviews/parent-app/PLAN-lich-rieng.md): em học chéo ca (Thứ 2 lớp B, Thứ 5 lớp A) hoặc chỉ
 * học vài buổi. Danh sách em liên quan tới lớp đang xem + hộp Đặt lịch riêng (chọn em → tích buổi của mọi lớp → Lưu).
 */
export function StudentPlans(p: { classId: string; className: string; plans: PlanRow[]; schedules: ClassScheduleBlock[]; students: PickableStudent[]; onChanged: () => void }) {
  const [editing, setEditing] = useState<{ studentId: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const clear = async (r: PlanRow) => {
    if (busy) return;
    setBusy(r.studentId);
    try {
      const res = await clearStudentPlanAction({ studentId: r.studentId });
      if (!res.success) return void toast.error(res.error);
      toast.success(res.message);
      p.onChanged();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="bg-white p-5 sm:p-7 rounded-3xl border border-blue-100 shadow-sm space-y-4" data-testid="student-plans">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-800">Học sinh học khác lịch lớp</h2>
          <p className="text-sm font-semibold text-slate-500">
            Em học chéo ca giữa hai lớp, hoặc chỉ học một vài buổi. Em chỉ hiện ở danh sách điểm danh những buổi em học; lịch, báo nghỉ, học bù trong app phụ huynh cũng theo lịch riêng này.
          </p>
        </div>
        <button
          onClick={() => setEditing({ studentId: "" })}
          disabled={p.schedules.length === 0}
          className="h-11 shrink-0 rounded-xl bg-[#324FD6] px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40 inline-flex items-center gap-2"
        >
          <CalendarCog className="w-4 h-4" /> Đặt lịch riêng
        </button>
      </div>

      {p.plans.length === 0 ? (
        <p className="text-slate-500 font-semibold">Mọi học sinh lớp {p.className} đang học theo lịch lớp.</p>
      ) : (
        <ul className="divide-y divide-slate-100" data-testid="plan-rows">
          {p.plans.map((r) => (
            <li key={r.studentId} className="py-3 flex flex-col sm:flex-row sm:items-center gap-3 justify-between" data-student={r.studentId}>
              <div className="min-w-0">
                <div className="font-extrabold text-slate-800">
                  {r.name}
                  {r.homeClassId !== p.classId && <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">lớp {r.homeClassName ?? "chưa xếp"}</span>}
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {r.slots.map((s) => (
                    <span
                      key={key(s.classId, s.weekday)}
                      className={cn("rounded-lg px-2 py-0.5 text-xs font-semibold", s.times.length === 0 ? "bg-rose-50 text-rose-700 line-through" : s.classId === p.classId ? "bg-blue-50 text-blue-800" : "bg-slate-100 text-slate-700")}
                      title={s.times.length === 0 ? "Lớp đã bỏ thứ này khỏi lịch" : undefined}
                    >
                      {WEEKDAY_LONG[s.weekday as Weekday]} · {s.className}
                      {s.times.length > 0 && ` · ${s.times.join(", ")}`}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button onClick={() => setEditing({ studentId: r.studentId })} className="h-10 rounded-xl border-2 border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5">
                  <Pencil className="w-4 h-4" /> Sửa
                </button>
                <button
                  onClick={() => clear(r)}
                  disabled={!!busy}
                  className="h-10 rounded-xl border-2 border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-40"
                  title={`Bỏ lịch riêng, em học theo lịch lớp ${r.homeClassName ?? ""}`.trim()}
                >
                  {busy === r.studentId ? <Loader2 className="w-4 h-4 animate-spin" /> : <Undo2 className="w-4 h-4" />} Theo lịch lớp
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          {editing && (
            <PlanForm
              key={editing.studentId || "new"}
              initialStudentId={editing.studentId}
              classId={p.classId}
              plans={p.plans}
              schedules={p.schedules}
              students={p.students}
              onDone={() => {
                setEditing(null);
                p.onChanged();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PlanForm(p: { initialStudentId: string; classId: string; plans: PlanRow[]; schedules: ClassScheduleBlock[]; students: PickableStudent[]; onDone: () => void }) {
  const [studentId, setStudentId] = useState(p.initialStudentId);
  const [picked, setPicked] = useState<Set<string>>(() => initialPicked(p.initialStudentId));
  const [saving, setSaving] = useState(false);

  function initialPicked(id: string): Set<string> {
    const plan = p.plans.find((r) => r.studentId === id);
    if (plan) return new Set(plan.slots.map((s) => key(s.classId, s.weekday)));
    return new Set();
  }

  // Em của lớp đang xem lên đầu, rồi tới lớp khác
  const groups = useMemo(() => {
    const m = new Map<string, PickableStudent[]>();
    const sorted = [...p.students.filter((s) => s.classId === p.classId), ...p.students.filter((s) => s.classId !== p.classId)];
    for (const s of sorted) {
      const g = s.className ?? "Chưa xếp lớp";
      m.set(g, [...(m.get(g) ?? []), s]);
    }
    return [...m.entries()];
  }, [p.students, p.classId]);

  // Lịch tuần từng lớp, gom theo thứ (một thứ có thể có hai buổi)
  const blocks = useMemo(
    () =>
      p.schedules.map((c) => {
        const days = new Map<number, string[]>();
        for (const it of c.items) days.set(it.weekday, [...(days.get(it.weekday) ?? []), `${it.startTime}–${it.endTime}${it.mode === "ONLINE" ? " · Online" : ""}`]);
        return { ...c, days: [...days.entries()].sort((a, b) => a[0] - b[0]) };
      }),
    [p.schedules],
  );

  const pickStudent = (id: string) => {
    setStudentId(id);
    const plan = p.plans.find((r) => r.studentId === id);
    if (plan) return setPicked(new Set(plan.slots.map((s) => key(s.classId, s.weekday))));
    // Chưa có lịch riêng: tích sẵn lịch lớp của em để thầy chỉ việc bỏ / thêm
    const home = p.students.find((s) => s.id === id);
    const cls = p.schedules.find((c) => c.classId === home?.classId);
    setPicked(new Set(cls ? cls.items.map((it) => key(cls.classId, it.weekday)) : []));
  };
  const toggle = (k: string) => setPicked((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const save = async () => {
    if (!studentId || picked.size === 0 || saving) return;
    setSaving(true);
    try {
      const slots = [...picked].map((k) => { const [classId, wd] = k.split("|"); return { classId, weekday: Number(wd) }; });
      const res = await setStudentPlanAction({ studentId, slots });
      if (!res.success) return void toast.error(res.error);
      toast.success(res.message);
      p.onDone();
    } finally {
      setSaving(false);
    }
  };

  const student = p.students.find((s) => s.id === studentId);
  return (
    <div className="space-y-4" data-testid="plan-form">
      <DialogHeader>
        <DialogTitle>Đặt lịch riêng</DialogTitle>
        <DialogDescription>Chọn học sinh rồi tích những buổi em học. Tích đúng y lịch lớp của em thì em học theo lịch lớp.</DialogDescription>
      </DialogHeader>
      <label className="block text-sm font-semibold text-slate-600">
        Học sinh
        <select
          value={studentId}
          onChange={(e) => pickStudent(e.target.value)}
          disabled={!!p.initialStudentId}
          className="mt-1 h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-extrabold text-slate-800 focus:border-blue-400 focus:outline-none disabled:bg-slate-50"
          aria-label="Chọn học sinh"
        >
          <option value="">Chọn học sinh…</option>
          {groups.map(([g, list]) => (
            <optgroup key={g} label={g}>
              {list.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {studentId && (
        <>
          <div className="space-y-3">
            {blocks.map((c) => (
              <fieldset key={c.classId} className={cn("rounded-2xl border-2 p-3", c.classId === student?.classId ? "border-blue-200 bg-blue-50/40" : "border-slate-100")}>
                <legend className="px-1 text-sm font-semibold text-slate-700">
                  Lớp {c.className}
                  {c.classId === student?.classId && <span className="ml-1 text-xs font-semibold text-blue-700">(lớp của em)</span>}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {c.days.map(([wd, times]) => {
                    const k = key(c.classId, wd);
                    const on = picked.has(k);
                    return (
                      <label key={k} className={cn("cursor-pointer rounded-xl border-2 px-3 py-2 text-sm font-semibold select-none", on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50")}>
                        <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(k)} aria-label={`${WEEKDAY_LONG[wd as Weekday]} lớp ${c.className}`} />
                        {WEEKDAY_LONG[wd as Weekday]}
                        <span className={cn("block text-xs font-semibold", on ? "text-blue-100" : "text-slate-500")}>{times.join(", ")}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
          <p className="text-sm font-semibold text-slate-600" data-testid="plan-summary">
            {picked.size === 0 ? "Chưa chọn buổi nào." : `Đã chọn ${picked.size} buổi mỗi tuần.`}
          </p>
        </>
      )}
      <div className="flex justify-end">
        <button
          onClick={save}
          disabled={!studentId || picked.size === 0 || saving}
          className="h-12 rounded-2xl bg-[#324FD6] px-6 text-base font-extrabold text-white shadow-lg shadow-blue-200 hover:bg-blue-700 disabled:opacity-40 disabled:shadow-none inline-flex items-center gap-2"
        >
          {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
          {saving ? "Đang lưu…" : "Lưu lịch riêng"}
        </button>
      </div>
    </div>
  );
}
