"use client";

import { useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, ClipboardList, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AttendanceClass, ClassScheduleBlock, MonthDay, PickableStudent, RosterData } from "@/lib/attendance/queries";
import type { PlanRow } from "@/lib/attendance/plan";
import { sessionsOnDay, unmarkedScheduledDays, type ScheduleItem } from "@/lib/attendance/schedule";
import { addMonths, daysOfMonth, formatDM, formatMonth, formatVnTime, weekdayOf, WEEKDAY_SHORT, type Weekday } from "@/shared/vn-date";
import type { PendingLeave } from "@/lib/parent-app/leaves";
import type { OverrideRow } from "@/lib/parent-app/overrides";
import { AttendanceRoster } from "./AttendanceRoster";
import { ScheduleEditor } from "./ScheduleEditor";
import { TopicsEditor } from "./TopicsEditor";
import { OverridesEditor } from "./OverridesEditor";
import { LeavesPanel } from "./LeavesPanel";
import { PickupPanel } from "./PickupPanel";
import { StudentPlans } from "./StudentPlans";
import type { PickupReplyRow, PickupView } from "@/lib/parent-app/pickup";

export interface AttendanceManagerProps {
  classes: AttendanceClass[];
  classId: string | null;
  day: string;
  month: string;
  today: string;
  tab: "attendance" | "schedule" | "leaves";
  roster: RosterData | null;
  monthDays: MonthDay[];
  schedule: ScheduleItem[];
  /** Buổi hôm nay đã lưu lúc (ISO) hay chưa */
  todaySaved: string | null;
  /** Đợt 2: nghỉ / học bù của lớp (7 ngày trước → 90 ngày sau) và đơn xin nghỉ (mọi lớp) */
  overrides: OverrideRow[];
  leaves: PendingLeave[];
  /** Đợt 4: báo về muộn hôm nay của lớp (nếu có) + phụ huynh đã trả lời */
  pickup: { notice: PickupView | null; replies: PickupReplyRow[] };
  /** Lịch riêng (PLAN-lich-rieng): em liên quan tới lớp này, lịch tuần mọi lớp, mọi học sinh tại lớp */
  plans: PlanRow[];
  allSchedules: ClassScheduleBlock[];
  students: PickableStudent[];
  /** Bài sẽ học theo ngày, 14 ngày tới */
  topics: Record<string, string>;
}

/**
 * Trang Điểm danh & Lịch học: chọn lớp → tab Điểm danh (danh sách theo ngày + lịch tháng) / tab Lịch học (buổi cố định theo tuần).
 * Trạng thái (lớp, ngày, tháng, tab) nằm trên URL; sau khi lưu gọi router.refresh() để lấy dữ liệu mới từ server.
 */
export function AttendanceManager(p: AttendanceManagerProps) {
  const router = useRouter();
  const dirtyRef = useRef(false);
  const go = useCallback(
    (patch: Partial<{ class: string; day: string; month: string; tab: string }>) => {
      if (dirtyRef.current && !window.confirm("Bảng điểm danh có thay đổi chưa lưu. Rời đi và bỏ thay đổi?")) return;
      dirtyRef.current = false;
      const q = new URLSearchParams();
      const next = { class: p.classId ?? "", day: p.day, month: p.month, tab: p.tab, ...patch };
      if (next.class) q.set("class", next.class);
      if (next.day !== p.today || patch.day) q.set("day", next.day);
      if (next.month !== next.day.slice(0, 7) || patch.month) q.set("month", next.month);
      if (next.tab !== "attendance") q.set("tab", next.tab);
      router.push(`/teacher/attendance${q.size ? `?${q}` : ""}`);
    },
    [router, p.classId, p.day, p.month, p.tab, p.today],
  );

  const cls = p.classes.find((c) => c.id === p.classId) ?? null;
  const todayOffline = sessionsOnDay(p.schedule, p.today, p.overrides).filter((s) => s.mode === "OFFLINE");
  const markedDays = p.monthDays.map((d) => d.day);
  const unmarked = unmarkedScheduledDays(p.schedule, markedDays, p.month, p.today, p.overrides).filter((d) => !(d === p.today && p.todaySaved));
  const pendingLeaves = p.leaves.filter((l) => l.status === "PENDING").length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Đầu trang */}
      <div className="bg-white p-6 sm:p-8 rounded-[2.5rem] border border-blue-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex flex-col gap-2">
          <div className="w-12 h-12 bg-[#324FD6] rounded-2xl flex items-center justify-center text-white shadow-lg shadow-blue-200 mb-1">
            <CalendarCheck className="w-6 h-6" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-800 uppercase tracking-tight">Điểm danh &amp; Lịch học</h1>
          <p className="text-slate-500 font-bold uppercase tracking-widest text-xs">Phụ huynh xem được điểm danh và ghi chú qua app</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <label className="flex items-center gap-2 text-sm font-bold text-slate-600 min-w-0">
            Lớp
            <select
              value={p.classId ?? ""}
              onChange={(e) => go({ class: e.target.value })}
              className="h-11 min-w-0 max-w-full flex-1 rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-extrabold text-slate-800 focus:border-blue-400 focus:outline-none"
              aria-label="Chọn lớp"
            >
              {p.classes.length === 0 && <option value="">Chưa có lớp</option>}
              {p.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.offlineCount} HS tại lớp
                </option>
              ))}
            </select>
          </label>
          <div className="flex rounded-2xl bg-slate-100 p-1" role="tablist">
            {(
              [
                { id: "attendance", label: "Điểm danh", icon: ClipboardList },
                { id: "schedule", label: "Lịch học", icon: CalendarDays },
                { id: "leaves", label: "Xin nghỉ", icon: Inbox },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={p.tab === t.id}
                onClick={() => go({ tab: t.id })}
                className={cn(
                  "flex items-center gap-2 rounded-xl px-4 h-10 text-sm font-extrabold transition-colors",
                  p.tab === t.id ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-800",
                )}
              >
                <t.icon className="w-4 h-4" /> {t.label}
                {t.id === "leaves" && pendingLeaves > 0 && (
                  <span className="min-w-5 h-5 rounded-full bg-rose-500 px-1.5 text-xs leading-5 text-white" data-testid="leaves-badge">
                    {pendingLeaves}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!cls || !p.roster ? (
        <div className="bg-white p-8 rounded-[2.5rem] border border-blue-100 text-slate-500 font-semibold">
          Chưa có lớp nào. Tạo lớp ở <span className="font-bold">Quản lý Lớp học</span> rồi xếp học sinh vào lớp.
        </div>
      ) : p.tab === "schedule" ? (
        <>
          <ScheduleEditor key={cls.id} classId={cls.id} className={cls.name} items={p.schedule} onSaved={() => router.refresh()} />
          <TopicsEditor key={`tp-${cls.id}`} classId={cls.id} className={cls.name} items={p.schedule} overrides={p.overrides} topics={p.topics} today={p.today} />
          <StudentPlans key={`pl-${cls.id}`} classId={cls.id} className={cls.name} plans={p.plans} schedules={p.allSchedules} students={p.students} onChanged={() => router.refresh()} />
          <OverridesEditor key={`ov-${cls.id}`} classId={cls.id} className={cls.name} classes={p.classes} overrides={p.overrides} today={p.today} />
        </>
      ) : p.tab === "leaves" ? (
        <LeavesPanel leaves={p.leaves} onPickDay={(d, classId) => go({ class: classId, day: d <= p.today ? d : p.today, month: d.slice(0, 7) <= p.today.slice(0, 7) ? d.slice(0, 7) : p.today.slice(0, 7), tab: "attendance" })} />
      ) : (
        <>
          {/* Gợi ý theo lịch học — chỉ thầy thấy */}
          {todayOffline.length > 0 && (
            <div
              className={cn(
                "rounded-2xl border-2 px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between",
                p.todaySaved ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-300 bg-amber-50 text-amber-900",
              )}
              data-testid="today-hint"
            >
              <div className="font-bold">
                Hôm nay lớp {cls.name} có buổi {todayOffline.map((s) => `${s.startTime}–${s.endTime}`).join(", ")}
                {p.todaySaved ? ` · đã điểm danh lúc ${formatVnTime(p.todaySaved)}` : " · chưa điểm danh"}
              </div>
              {!p.todaySaved && p.day !== p.today && (
                <button onClick={() => go({ day: p.today, month: p.today.slice(0, 7) })} className="h-10 rounded-xl bg-amber-500 px-4 text-sm font-extrabold text-white hover:bg-amber-600">
                  Điểm danh hôm nay
                </button>
              )}
            </div>
          )}
          {unmarked.filter((d) => d !== p.today).length > 0 && (
            <div className="rounded-2xl border-2 border-orange-200 bg-orange-50 px-5 py-3 text-sm font-semibold text-orange-900 flex flex-wrap items-center gap-2" data-testid="unmarked-hint">
              <span>Có lịch mà chưa điểm danh ({formatMonth(p.month)}):</span>
              {unmarked
                .filter((d) => d !== p.today)
                .map((d) => (
                  <button key={d} onClick={() => go({ day: d, month: p.month })} className="rounded-lg border border-orange-300 bg-white px-2 py-0.5 font-extrabold hover:bg-orange-100">
                    {WEEKDAY_SHORT[weekdayOf(d)]} {formatDM(d)}
                  </button>
                ))}
            </div>
          )}

          {p.day === p.today && (
            <PickupPanel classId={cls.id} className={cls.name} session={todayOffline[0] ?? null} notice={p.pickup.notice} replies={p.pickup.replies} onChanged={() => router.refresh()} />
          )}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_22rem] gap-6 items-start">
            <AttendanceRoster
              key={`${cls.id}-${p.day}-${p.roster.session?.updatedAt ?? "new"}`}
              roster={p.roster}
              today={p.today}
              className={cls.name}
              students={p.students}
              onPickDay={(d) => go({ day: d, month: d.slice(0, 7) })}
              onDirty={(d) => (dirtyRef.current = d)}
              onSaved={() => router.refresh()}
            />
            <MonthCalendar month={p.month} day={p.day} today={p.today} monthDays={p.monthDays} schedule={p.schedule} overrides={p.overrides} unmarked={unmarked} onPickDay={(d) => go({ day: d, month: p.month })} onPickMonth={(m) => go({ month: m })} />
          </div>
        </>
      )}
    </div>
  );
}

function MonthCalendar(p: {
  month: string;
  day: string;
  today: string;
  monthDays: MonthDay[];
  schedule: ScheduleItem[];
  overrides: OverrideRow[];
  unmarked: string[];
  onPickDay: (d: string) => void;
  onPickMonth: (m: string) => void;
}) {
  const marked = new Map(p.monthDays.map((d) => [d.day, d]));
  const unmarkedSet = new Set(p.unmarked);
  const cancelled = new Set(p.overrides.filter((o) => o.kind === "CANCELLED").map((o) => o.day));
  const extra = new Set(p.overrides.filter((o) => o.kind === "EXTRA").map((o) => o.day));
  const scheduledOn = (d: string) => sessionsOnDay(p.schedule, d, p.overrides).some((s) => s.mode === "OFFLINE");
  const days = daysOfMonth(p.month);
  const lead = weekdayOf(days[0]) - 1;
  const canNext = p.month < p.today.slice(0, 7);
  return (
    <div className="bg-white p-5 rounded-[2rem] border border-blue-100 shadow-sm" data-testid="month-calendar">
      <div className="flex items-center justify-between mb-3">
        <button onClick={() => p.onPickMonth(addMonths(p.month, -1))} className="h-9 w-9 rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50" aria-label="Tháng trước">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="font-black text-slate-800">{formatMonth(p.month)}</div>
        <button onClick={() => canNext && p.onPickMonth(addMonths(p.month, 1))} disabled={!canNext} className="h-9 w-9 rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50 disabled:opacity-30" aria-label="Tháng sau">
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-black uppercase text-slate-400 mb-1">
        {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((w) => (
          <div key={w}>{WEEKDAY_SHORT[w]}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: lead }).map((_, i) => (
          <div key={`b${i}`} />
        ))}
        {days.map((d) => {
          const m = marked.get(d);
          const future = d > p.today;
          const absent = m ? m.counts.ABSENT_UNEXCUSED + m.counts.ABSENT_EXCUSED : 0;
          const title = m
            ? `${formatDM(d)}: có mặt ${m.counts.PRESENT}, muộn ${m.counts.LATE}, có phép ${m.counts.ABSENT_EXCUSED}, vắng ${m.counts.ABSENT_UNEXCUSED}`
            : cancelled.has(d)
              ? `${formatDM(d)}: lớp nghỉ`
              : unmarkedSet.has(d)
                ? `${formatDM(d)}: có lịch, chưa điểm danh`
                : scheduledOn(d)
                  ? `${formatDM(d)}: ${extra.has(d) ? "học bù" : "có lịch"}`
                  : formatDM(d);
          return (
            <button
              key={d}
              onClick={() => !future && p.onPickDay(d)}
              disabled={future}
              title={title}
              aria-label={title}
              data-day={d}
              data-state={m ? "saved" : cancelled.has(d) ? "cancelled" : unmarkedSet.has(d) ? "unmarked" : extra.has(d) ? "extra" : undefined}
              className={cn(
                "relative h-10 rounded-xl text-sm font-bold border-2 transition-colors",
                m ? "bg-blue-600 border-blue-600 text-white hover:bg-blue-700" : "border-transparent text-slate-700 hover:bg-slate-100",
                !m && unmarkedSet.has(d) && "border-orange-400 text-orange-700 bg-orange-50",
                !m && cancelled.has(d) && "line-through text-rose-500 bg-rose-50",
                !m && extra.has(d) && !unmarkedSet.has(d) && "border-emerald-300 bg-emerald-50 text-emerald-800",
                future && "opacity-30 cursor-default hover:bg-transparent",
                d === p.day && "ring-2 ring-offset-1 ring-blue-400",
                d === p.today && "underline underline-offset-4",
              )}
            >
              {Number(d.slice(8))}
              {m && absent > 0 && <span className="absolute -top-1 -right-1 min-w-4 h-4 rounded-full bg-rose-500 text-xs leading-4 px-1 text-white">{absent}</span>}
              {!m && !unmarkedSet.has(d) && scheduledOn(d) && <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-slate-400" />}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-500">
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-blue-600" /> đã điểm danh</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border-2 border-orange-400 bg-orange-50" /> có lịch, chưa điểm danh</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-rose-500" /> số bạn nghỉ</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-rose-50 text-rose-500 line-through text-xs leading-3 text-center">1</span> lớp nghỉ</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border-2 border-emerald-300 bg-emerald-50" /> học bù</span>
      </div>
    </div>
  );
}
