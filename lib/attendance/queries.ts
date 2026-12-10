/**
 * Đọc dữ liệu điểm danh / lịch học cho trang thầy (và sau này API phụ huynh). Chỉ đọc, không ghi.
 */
import type { AttendanceStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { compareVietnameseName } from "@/lib/utils";
import { daysOfMonth } from "@/shared/vn-date";
import type { ScheduleItem } from "./schedule";
import { leavesOnDay } from "@/lib/parent-app/leaves";

export { STATUS_LABEL, STATUS_LABEL_PARENT, STATUSES, MAX_NOTE } from "./shared";

export interface AttendanceClass {
  id: string;
  name: string;
  /** Số học sinh tại lớp (OFFLINE, đã duyệt) */
  offlineCount: number;
}

export async function getAttendanceClasses(): Promise<AttendanceClass[]> {
  const rows = await prisma.studyClass.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, _count: { select: { users: { where: { role: "STUDENT", studentType: "OFFLINE", isApproved: true, isDemo: false } } } } },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, offlineCount: r._count.users }));
}

export interface RosterRow {
  studentId: string;
  name: string;
  image: string | null;
  /** null = chưa lưu lần nào cho buổi này */
  status: AttendanceStatus | null;
  note: string;
  /** Đã rời lớp (chuyển lớp / chuyển online) nhưng có bản ghi trong buổi này — chỉ xem */
  left: boolean;
  /** Đơn xin nghỉ của phụ huynh cho ngày này (đợt 2): đã duyệt → điền sẵn "Nghỉ có phép" khi chưa lưu */
  leave: { status: "PENDING" | "APPROVED"; reason: string; note: string | null } | null;
}

export interface RosterData {
  classId: string;
  day: string;
  slot: number;
  session: { id: string; updatedAt: string; savedBy: string | null; savedAt: string } | null;
  rows: RosterRow[];
}

/** Danh sách điểm danh của một lớp trong một ngày: học sinh OFFLINE đã duyệt của lớp + bản ghi đã lưu (nếu có) */
export async function getRoster(classId: string, day: string, slot = 1): Promise<RosterData> {
  const [students, session] = await Promise.all([
    prisma.user.findMany({
      where: { classId, role: "STUDENT", studentType: "OFFLINE", isApproved: true, isDemo: false },
      select: { id: true, name: true, image: true },
    }),
    prisma.classSession.findUnique({
      where: { classId_day_slot: { classId, day, slot } },
      select: {
        id: true,
        updatedAt: true,
        updatedById: true,
        createdById: true,
        attendances: { select: { studentId: true, status: true, note: true, student: { select: { name: true, image: true } } } },
      },
    }),
  ]);
  students.sort((a, b) => compareVietnameseName(a.name, b.name));
  const byStudent = new Map(session?.attendances.map((a) => [a.studentId, a]) ?? []);
  const leaves = await leavesOnDay(students.map((s) => s.id), day);
  const rows: RosterRow[] = students.map((s) => {
    const a = byStudent.get(s.id);
    const lv = leaves.get(s.id);
    return { studentId: s.id, name: s.name ?? "Học sinh", image: s.image, status: a?.status ?? null, note: a?.note ?? "", left: false, leave: lv && lv.status !== "CANCELLED" && lv.status !== "REJECTED" ? { status: lv.status, reason: lv.reason, note: lv.note } : null };
  });
  const inClass = new Set(students.map((s) => s.id));
  for (const a of session?.attendances ?? []) {
    if (!inClass.has(a.studentId)) rows.push({ studentId: a.studentId, name: a.student.name ?? "Học sinh", image: a.student.image, status: a.status, note: a.note ?? "", left: true, leave: null });
  }
  let savedBy: string | null = null;
  if (session) {
    const who = await prisma.user.findUnique({ where: { id: session.updatedById ?? session.createdById }, select: { name: true } });
    savedBy = who?.name ?? null;
  }
  return {
    classId,
    day,
    slot,
    session: session ? { id: session.id, updatedAt: session.updatedAt.toISOString(), savedBy, savedAt: session.updatedAt.toISOString() } : null,
    rows,
  };
}

export interface MonthDay {
  day: string;
  slot: number;
  counts: Record<AttendanceStatus, number>;
}

/** Các buổi đã điểm danh của lớp trong tháng, kèm số lượng từng trạng thái */
export async function getClassMonth(classId: string, month: string): Promise<MonthDay[]> {
  const days = daysOfMonth(month);
  const sessions = await prisma.classSession.findMany({
    where: { classId, day: { gte: days[0], lte: days[days.length - 1] } },
    orderBy: [{ day: "asc" }, { slot: "asc" }],
    select: { day: true, slot: true, attendances: { select: { status: true } } },
  });
  return sessions.map((s) => {
    const counts: Record<AttendanceStatus, number> = { PRESENT: 0, LATE: 0, ABSENT_EXCUSED: 0, ABSENT_UNEXCUSED: 0 };
    for (const a of s.attendances) counts[a.status]++;
    return { day: s.day, slot: s.slot, counts };
  });
}

export async function getSchedule(classId: string): Promise<ScheduleItem[]> {
  const rows = await prisma.classSchedule.findMany({
    where: { classId },
    orderBy: [{ weekday: "asc" }, { startTime: "asc" }],
    select: { weekday: true, startTime: true, endTime: true, mode: true },
  });
  return rows;
}

/** Buổi của một ngày đã lưu chưa → `updatedAt` ISO, hoặc null */
export async function getDaySaved(classId: string, day: string, slot = 1): Promise<string | null> {
  const s = await prisma.classSession.findUnique({ where: { classId_day_slot: { classId, day, slot } }, select: { updatedAt: true } });
  return s?.updatedAt.toISOString() ?? null;
}
