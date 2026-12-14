/**
 * Đọc dữ liệu điểm danh / lịch học cho trang thầy (và sau này API phụ huynh). Chỉ đọc, không ghi.
 */
import type { AttendanceStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { compareVietnameseName } from "@/lib/utils";
import { daysOfMonth } from "@/shared/vn-date";
import type { ScheduleItem } from "./schedule";
import { leavesOnDay } from "@/lib/parent-app/leaves";
import { OFFLINE_STUDENT, attendeesOf } from "./plan";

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
  /** Không còn học tại lớp (chuyển online / bị khoá) nhưng có bản ghi trong buổi này — chỉ xem */
  left: boolean;
  /** Em lớp khác học buổi này (lịch riêng, thêm tay, hoặc đã chuyển lớp): tên lớp của em; null = em của lớp (PLAN-lich-rieng) */
  fromClass: string | null;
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

/**
 * Danh sách điểm danh của một lớp trong một ngày (PLAN-lich-rieng): em theo lịch lớp + em lịch riêng có buổi này (kể cả lớp khác)
 * + em đã có bản ghi buổi này. Em lịch riêng không học hôm đó thì không hiện (không bị báo vắng nhầm).
 */
export async function getRoster(classId: string, day: string, slot = 1): Promise<RosterData> {
  const [students, session] = await Promise.all([
    attendeesOf(classId, day),
    prisma.classSession.findUnique({
      where: { classId_day_slot: { classId, day, slot } },
      select: {
        id: true,
        updatedAt: true,
        updatedById: true,
        createdById: true,
        attendances: { select: { studentId: true, status: true, note: true, student: { select: { name: true, image: true, classId: true, role: true, studentType: true, isApproved: true, isDemo: true } } } },
      },
    }),
  ]);
  const byStudent = new Map(session?.attendances.map((a) => [a.studentId, a]) ?? []);
  const expected = new Set(students.map((s) => s.id));
  // Em đã có bản ghi mà không nằm trong danh sách tính theo lịch (thêm tay, đổi lịch riêng sau khi lưu, chuyển lớp)
  const extra = (session?.attendances ?? [])
    .filter((a) => !expected.has(a.studentId))
    .map((a) => ({ id: a.studentId, name: a.student.name, image: a.student.image, classId: a.student.classId, active: a.student.role === "STUDENT" && a.student.studentType === "OFFLINE" && a.student.isApproved && !a.student.isDemo }));
  const all = [...students.map((s) => ({ ...s, active: true })), ...extra].sort((a, b) => compareVietnameseName(a.name, b.name));
  const otherClassIds = [...new Set(all.map((s) => s.classId).filter((c): c is string => !!c && c !== classId))];
  const classNames = new Map((await prisma.studyClass.findMany({ where: { id: { in: otherClassIds } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  const leaves = await leavesOnDay(all.map((s) => s.id), day);
  const rows: RosterRow[] = all.map((s) => {
    const a = byStudent.get(s.id);
    const lv = s.active ? leaves.get(s.id) : undefined;
    return {
      studentId: s.id,
      name: s.name ?? "Học sinh",
      image: s.image,
      status: a?.status ?? null,
      note: a?.note ?? "",
      left: !s.active,
      fromClass: s.classId && s.classId !== classId ? (classNames.get(s.classId) ?? "lớp khác") : s.classId ? null : "chưa xếp lớp",
      leave: lv && lv.status !== "CANCELLED" && lv.status !== "REJECTED" ? { status: lv.status, reason: lv.reason, note: lv.note } : null,
    };
  });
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

export interface PickableStudent {
  id: string;
  name: string;
  classId: string | null;
  className: string | null;
}

/** Mọi học sinh học tại lớp (để thầy "Thêm học sinh" vào một buổi / đặt lịch riêng), sắp theo lớp rồi tên */
export async function getOfflineStudents(): Promise<PickableStudent[]> {
  const rows = await prisma.user.findMany({ where: OFFLINE_STUDENT, select: { id: true, name: true, classId: true, studyClass: { select: { name: true } } } });
  return rows
    .map((r) => ({ id: r.id, name: r.name ?? "Học sinh", classId: r.classId, className: r.studyClass?.name ?? null }))
    .sort((a, b) => (a.className ?? "~").localeCompare(b.className ?? "~", "vi") || compareVietnameseName(a.name, b.name));
}

export interface ClassScheduleBlock {
  classId: string;
  className: string;
  items: ScheduleItem[];
}

/** Lịch tuần của mọi lớp (hộp Đặt lịch riêng) */
export async function getAllSchedules(): Promise<ClassScheduleBlock[]> {
  const classes = await prisma.studyClass.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, schedules: { orderBy: [{ weekday: "asc" }, { startTime: "asc" }], select: { weekday: true, startTime: true, endTime: true, mode: true } } },
  });
  return classes.filter((c) => c.schedules.length > 0).map((c) => ({ classId: c.id, className: c.name, items: c.schedules }));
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
