/** Xin nghỉ (PLAN-dot2-3 mục 3.2): phụ huynh gửi đơn một ngày, thầy duyệt; ngày duyệt được điền sẵn Nghỉ có phép khi điểm danh */
import type { LeaveStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { sessionsOnDay } from "@/lib/attendance/schedule";
import { planOf, plansOf, studentSchedule } from "@/lib/attendance/plan";
import { addDays, diffDays, formatWeekdayDM, isValidDay, minutesOf, vnDay, vnMinuteOfDay, weekdayOf } from "@/shared/vn-date";
import { notifyParents, notifyTeachers } from "./notify";

import { EXPLAIN_REASONS, LEAVE_DAYS_AHEAD, LEAVE_NOTE_MAX, LEAVE_REASONS } from "./shared";
export { EXPLAIN_REASONS, LEAVE_DAYS_AHEAD, LEAVE_NOTE_MAX, LEAVE_REASONS, type LeaveReason } from "./shared";

export interface LeaveView {
  id: string;
  day: string;
  reason: string;
  note: string | null;
  status: LeaveStatus;
  teacherNote: string | null;
  createdAt: string;
  decidedAt: string | null;
}

const toView = (r: { id: string; day: string; reason: string; note: string | null; status: LeaveStatus; teacherNote: string | null; createdAt: Date; decidedAt: Date | null }): LeaveView => ({
  id: r.id,
  day: r.day,
  reason: r.reason,
  note: r.note,
  status: r.status,
  teacherNote: r.teacherNote,
  createdAt: r.createdAt.toISOString(),
  decidedAt: r.decidedAt?.toISOString() ?? null,
});

/** Những ngày được xin nghỉ: từ hôm nay (nếu buổi chưa bắt đầu) tới 30 ngày, con có buổi tại lớp (theo lịch riêng nếu có), không phải ngày nghỉ */
export async function allowedLeaveDays(studentId: string | null, now: Date = new Date()): Promise<string[]> {
  if (!studentId) return [];
  const today = vnDay(now);
  const { items, overrides } = await studentSchedule(await planOf(studentId), today, addDays(today, LEAVE_DAYS_AHEAD));
  const out: string[] = [];
  for (let i = 0; i <= LEAVE_DAYS_AHEAD; i++) {
    const d = addDays(today, i);
    const offline = sessionsOnDay(items, d, overrides).filter((s) => s.mode === "OFFLINE");
    if (offline.length === 0) continue;
    if (i === 0 && (minutesOf(offline[0].startTime) ?? 0) <= vnMinuteOfDay(now)) continue; // hôm nay đã vào học → không xin nữa
    out.push(d);
  }
  return out;
}

export async function listLeavesForChild(studentId: string, fromDay: string): Promise<LeaveView[]> {
  const rows = await prisma.leaveRequest.findMany({ where: { studentId, day: { gte: fromDay } }, orderBy: { day: "desc" } });
  return rows.map(toView);
}

export async function createLeave(input: { parentId: string; studentId: string; childName: string; day: string; reason: string; note: string | null }, now = new Date()): Promise<LeaveView> {
  if (!isValidDay(input.day)) throw new ParentError("VALIDATION", "Ngày không hợp lệ.");
  if (!(LEAVE_REASONS as readonly string[]).includes(input.reason)) throw new ParentError("VALIDATION", "Hãy chọn lý do.");
  const note = input.note?.trim() || null;
  if (note && note.length > LEAVE_NOTE_MAX) throw new ParentError("VALIDATION", `Ghi thêm tối đa ${LEAVE_NOTE_MAX} ký tự.`);
  const allowed = await allowedLeaveDays(input.studentId, now);
  if (!allowed.includes(input.day)) throw new ParentError("VALIDATION", "Ngày này không có buổi học tại lớp hoặc đã qua. Hãy chọn ngày khác.");
  const existing = await prisma.leaveRequest.findUnique({ where: { studentId_day: { studentId: input.studentId, day: input.day } } });
  if (existing && (existing.status === "PENDING" || existing.status === "APPROVED")) throw new ParentError("VALIDATION", "Ngày này đã có đơn xin nghỉ.");
  const data = { parentId: input.parentId, reason: input.reason, note, status: "PENDING" as const, teacherNote: null, decidedById: null, decidedAt: null, createdAt: now };
  const row = existing
    ? await prisma.leaveRequest.update({ where: { id: existing.id }, data })
    : await prisma.leaveRequest.create({ data: { ...data, studentId: input.studentId, day: input.day } });
  await notifyTeachers("Đơn xin nghỉ mới", `${input.childName} xin nghỉ ${formatWeekdayDM(input.day)} (${input.reason}${note ? `: ${note}` : ""})`, `/teacher/attendance?tab=leaves`);
  return toView(row);
}

export async function cancelLeave(parentId: string, studentId: string, leaveId: string): Promise<void> {
  const r = await prisma.leaveRequest.updateMany({ where: { id: leaveId, studentId, parentId, status: "PENDING" }, data: { status: "CANCELLED" } });
  if (r.count === 0) throw new ParentError("NOT_FOUND", "Đơn này không còn chờ duyệt.");
}

export interface PendingLeave {
  id: string;
  day: string;
  reason: string;
  note: string | null;
  status: LeaveStatus;
  createdAt: string;
  student: { id: string; name: string; className: string | null; classId: string | null };
  parent: { name: string; relation: string | null };
}

/** Cho thầy: đơn chờ duyệt (mọi lớp) + đơn đã quyết trong 14 ngày */
export async function listLeavesForTeacher(now = new Date()): Promise<PendingLeave[]> {
  const since = addDays(vnDay(now), -14);
  const rows = await prisma.leaveRequest.findMany({
    where: { OR: [{ status: "PENDING" }, { day: { gte: since } }] },
    orderBy: [{ status: "asc" }, { day: "asc" }],
    select: {
      id: true,
      day: true,
      reason: true,
      note: true,
      status: true,
      createdAt: true,
      studentId: true,
      parentId: true,
      student: { select: { id: true, name: true, classId: true, studyClass: { select: { name: true } }, parentLinks: { select: { parentId: true, relation: true } } } },
      parent: { select: { name: true } },
    },
  });
  // Em lịch riêng: bấm đơn → mở lớp em học hôm đó (PLAN-lich-rieng), không phải lớp chính
  const plans = await plansOf([...new Set(rows.map((r) => r.studentId))]);
  const custom = [...new Set([...plans.values()].flatMap((p) => p.slots?.map((s) => s.classId) ?? []))];
  const names = new Map((await prisma.studyClass.findMany({ where: { id: { in: custom } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  const classOn = (r: (typeof rows)[number]) => {
    const slot = plans.get(r.studentId)?.slots?.find((s) => s.weekday === weekdayOf(r.day));
    return slot ? { classId: slot.classId, className: names.get(slot.classId) ?? null } : { classId: r.student.classId, className: r.student.studyClass?.name ?? null };
  };
  return rows.map((r) => ({
    id: r.id,
    day: r.day,
    reason: r.reason,
    note: r.note,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    student: { id: r.student.id, name: r.student.name ?? "Học sinh", ...classOn(r) },
    parent: { name: r.parent.name, relation: r.student.parentLinks.find((l) => l.parentId === r.parentId)?.relation ?? null },
  }));
}

export class LeaveError extends Error {}

export async function decideLeave(id: string, status: "APPROVED" | "REJECTED", teacherNote: string | null, teacherId: string, now = new Date()) {
  const note = teacherNote?.trim() || null;
  if (note && note.length > LEAVE_NOTE_MAX) throw new LeaveError(`Lời nhắn tối đa ${LEAVE_NOTE_MAX} ký tự.`);
  const row = await prisma.leaveRequest.findUnique({ where: { id }, select: { id: true, status: true, day: true, parentId: true, studentId: true, student: { select: { name: true } } } });
  if (!row || row.status !== "PENDING") throw new LeaveError("Đơn này không còn chờ duyệt.");
  await prisma.leaveRequest.update({ where: { id }, data: { status, teacherNote: note, decidedById: teacherId, decidedAt: now } });
  // Đợt 4: duyệt sau khi đã điểm danh "Vắng" → sửa thành Nghỉ có phép (không phải điểm danh lại)
  if (status === "APPROVED") await excuseAttendance(row.studentId, row.day, teacherId);
  const first = (row.student.name ?? "con").trim().split(/\s+/).pop();
  await notifyParents([row.parentId], row.studentId, {
    type: "leave",
    title: status === "APPROVED" ? `Thầy đồng ý cho ${first} nghỉ ${formatWeekdayDM(row.day)}` : `Thầy chưa đồng ý đơn nghỉ ${formatWeekdayDM(row.day)}`,
    body: note ? `Thầy nhắn: ${note}` : status === "APPROVED" ? "Buổi này sẽ được ghi là nghỉ có phép." : "Hãy gọi thầy nếu cần trao đổi thêm.",
    data: { screen: "attendance", day: row.day },
    dedupeKey: `leave:${row.id}:${status}`,
    immediate: true,
    now,
  });
}

/** Đơn của các học sinh trong một ngày (điền sẵn và nhãn trên bảng điểm danh) */
export async function leavesOnDay(studentIds: string[], day: string): Promise<Map<string, { status: LeaveStatus; reason: string; note: string | null }>> {
  if (studentIds.length === 0) return new Map();
  const rows = await prisma.leaveRequest.findMany({ where: { day, studentId: { in: studentIds }, status: { in: ["PENDING", "APPROVED"] } }, select: { studentId: true, status: true, reason: true, note: true } });
  return new Map(rows.map((r) => [r.studentId, { status: r.status, reason: r.reason, note: r.note }]));
}

export async function pendingLeaveCount(): Promise<number> {
  return prisma.leaveRequest.count({ where: { status: "PENDING" } });
}

/** Buổi đã điểm danh "Vắng" của ngày đó → "Nghỉ có phép" (giữ ghi chú thầy). Trả true nếu có dòng đổi. */
export async function excuseAttendance(studentId: string, day: string, markedById?: string): Promise<boolean> {
  const r = await prisma.attendance.updateMany({ where: { studentId, status: "ABSENT_UNEXCUSED", session: { day } }, data: { status: "ABSENT_EXCUSED", ...(markedById ? { markedById } : {}) } });
  return r.count > 0;
}

/** Sau buổi vắng, phụ huynh được giải thích trong bao nhiêu ngày (Luật 3: hỏi ấm ngay sau buổi, không để lâu) */
export const EXPLAIN_DAYS = 7;

/**
 * Luật 3 (Đợt 4): thầy tích "Vắng" → app hỏi ấm → phụ huynh bấm "Con ốm" / "Nhà có việc" → tự ghi Nghỉ có phép:
 * đơn xin nghỉ APPROVED (không cần thầy duyệt), điểm danh buổi đó thành ABSENT_EXCUSED, chuông cho thầy.
 * Chỉ cho ngày đã có bản ghi "Vắng" của chính con, trong EXPLAIN_DAYS ngày.
 */
export async function explainAbsence(input: { parentId: string; studentId: string; childName: string; day: string; reason: string; note: string | null }, now = new Date()): Promise<LeaveView> {
  if (!isValidDay(input.day)) throw new ParentError("VALIDATION", "Ngày không hợp lệ.");
  if (!(EXPLAIN_REASONS as readonly string[]).includes(input.reason)) throw new ParentError("VALIDATION", "Hãy chọn lý do.");
  const note = input.note?.trim() || null;
  if (note && note.length > LEAVE_NOTE_MAX) throw new ParentError("VALIDATION", `Ghi thêm tối đa ${LEAVE_NOTE_MAX} ký tự.`);
  const today = vnDay(now);
  if (input.day > today || diffDays(input.day, today) > EXPLAIN_DAYS) throw new ParentError("VALIDATION", "Buổi này đã quá 7 ngày. Nếu cần, hãy nhắn cho thầy.");
  const absent = await prisma.attendance.findFirst({ where: { studentId: input.studentId, session: { day: input.day }, status: { in: ["ABSENT_UNEXCUSED", "ABSENT_EXCUSED"] } }, select: { id: true, status: true } });
  if (!absent) throw new ParentError("NOT_FOUND", "Buổi này thầy không ghi vắng, không cần báo lý do.");
  const existing = await prisma.leaveRequest.findUnique({ where: { studentId_day: { studentId: input.studentId, day: input.day } } });
  if (existing?.status === "APPROVED") throw new ParentError("VALIDATION", "Buổi này đã được ghi nghỉ có phép rồi.");
  const data = { parentId: input.parentId, reason: input.reason, note, status: "APPROVED" as const, teacherNote: "Phụ huynh báo lý do sau buổi vắng", decidedById: null, decidedAt: now, createdAt: now };
  const row = existing
    ? await prisma.leaveRequest.update({ where: { id: existing.id }, data })
    : await prisma.leaveRequest.create({ data: { ...data, studentId: input.studentId, day: input.day } });
  await excuseAttendance(input.studentId, input.day);
  await notifyTeachers("Phụ huynh báo lý do nghỉ", `${input.childName} nghỉ ${formatWeekdayDM(input.day)}: ${input.reason}${note ? ` — ${note}` : ""}. Đã tự ghi Nghỉ có phép.`, `/teacher/attendance?day=${input.day}`);
  return toView(row);
}
