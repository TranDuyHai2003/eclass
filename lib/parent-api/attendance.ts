/** Điểm danh và lịch học của con cho app (PLAN mục 5): không có bản ghi = không hiện gì, không suy ra "vắng" */
import type { AttendanceStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { nextSession, type ScheduleItem } from "@/lib/attendance/schedule";
import { getSchedule } from "@/lib/attendance/queries";
import { addDays, addMonths, daysOfMonth, vnDay, vnMonth } from "@/shared/vn-date";
import { listOverrides } from "@/lib/parent-app/overrides";
import type { Schedule } from "@/shared/parent-api";

export interface AttendanceDayView {
  day: string;
  slot: number;
  status: AttendanceStatus;
  note: string | null;
  markedAt: string;
}
export interface AttendanceCounts {
  present: number;
  late: number;
  excused: number;
  unexcused: number;
}

export function countStatuses(days: { status: AttendanceStatus }[]): { counts: AttendanceCounts; rate: number | null } {
  const counts: AttendanceCounts = { present: 0, late: 0, excused: 0, unexcused: 0 };
  for (const d of days) {
    if (d.status === "PRESENT") counts.present++;
    else if (d.status === "LATE") counts.late++;
    else if (d.status === "ABSENT_EXCUSED") counts.excused++;
    else counts.unexcused++;
  }
  const total = days.length;
  return { counts, rate: total ? Math.round(((counts.present + counts.late) / total) * 100) : null };
}

/** Các buổi đã điểm danh của con trong tháng, mới nhất trước */
export async function childAttendanceMonth(childId: string, month: string): Promise<AttendanceDayView[]> {
  const days = daysOfMonth(month);
  const rows = await prisma.attendance.findMany({
    where: { studentId: childId, session: { day: { gte: days[0], lte: days[days.length - 1] } } },
    select: { status: true, note: true, updatedAt: true, session: { select: { day: true, slot: true } } },
  });
  return rows
    .map((r) => ({ day: r.session.day, slot: r.session.slot, status: r.status, note: r.note, markedAt: r.updatedAt.toISOString() }))
    .sort((a, b) => b.day.localeCompare(a.day) || b.slot - a.slot);
}

/** Bản ghi gần nhất (mọi tháng) */
export async function childLastAttendance(childId: string): Promise<AttendanceDayView | null> {
  const r = await prisma.attendance.findFirst({
    where: { studentId: childId },
    orderBy: [{ session: { day: "desc" } }, { session: { slot: "desc" } }],
    select: { status: true, note: true, updatedAt: true, session: { select: { day: true, slot: true } } },
  });
  return r ? { day: r.session.day, slot: r.session.slot, status: r.status, note: r.note, markedAt: r.updatedAt.toISOString() } : null;
}

/** Lịch + ngoại lệ (nghỉ / học bù) từ 35 ngày trước tới 60 ngày sau, đủ cho lịch tháng này và tháng trước / sau */
export async function childSchedule(classId: string | null, now: Date, notice: string | null): Promise<Schedule> {
  const today = vnDay(now);
  const [items, overrides] = classId ? await Promise.all([getSchedule(classId), listOverrides(classId, addDays(today, -35), addDays(today, 60))]) : [[] as ScheduleItem[], []];
  return { items, next: nextSession(items, now, overrides), notice, overrides };
}

/** 6 tháng gần nhất (cũ → mới) cho biểu đồ đi học */
export async function childAttendanceHistory(childId: string, now: Date, months = 6) {
  const out: { month: string; counts: AttendanceCounts; rate: number | null; markedCount: number }[] = [];
  const cur = vnMonth(now);
  for (let i = months - 1; i >= 0; i--) {
    const month = addMonths(cur, -i);
    const days = await childAttendanceMonth(childId, month);
    const { counts, rate } = countStatuses(days);
    out.push({ month, counts, rate, markedCount: days.length });
  }
  return out;
}
