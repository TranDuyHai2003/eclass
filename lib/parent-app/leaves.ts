/** Xin nghỉ (PLAN-dot2-3 mục 3.2): phụ huynh gửi đơn một ngày, thầy duyệt; ngày duyệt được điền sẵn Nghỉ có phép khi điểm danh */
import type { LeaveStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { getSchedule } from "@/lib/attendance/queries";
import { sessionsOnDay } from "@/lib/attendance/schedule";
import { addDays, formatWeekdayDM, isValidDay, minutesOf, vnDay, vnMinuteOfDay } from "@/shared/vn-date";
import { listOverrides } from "./overrides";
import { notifyParents, notifyTeachers } from "./notify";

import { LEAVE_DAYS_AHEAD, LEAVE_NOTE_MAX, LEAVE_REASONS } from "./shared";
export { LEAVE_DAYS_AHEAD, LEAVE_NOTE_MAX, LEAVE_REASONS, type LeaveReason } from "./shared";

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

/** Những ngày được xin nghỉ: từ hôm nay (nếu buổi chưa bắt đầu) tới 30 ngày, có buổi tại lớp, không phải ngày nghỉ */
export async function allowedLeaveDays(classId: string | null, now: Date = new Date()): Promise<string[]> {
  if (!classId) return [];
  const today = vnDay(now);
  const [items, overrides] = await Promise.all([getSchedule(classId), listOverrides(classId, today, addDays(today, LEAVE_DAYS_AHEAD))]);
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

export async function createLeave(input: { parentId: string; studentId: string; classId: string | null; childName: string; day: string; reason: string; note: string | null }, now = new Date()): Promise<LeaveView> {
  if (!isValidDay(input.day)) throw new ParentError("VALIDATION", "Ngày không hợp lệ.");
  if (!(LEAVE_REASONS as readonly string[]).includes(input.reason)) throw new ParentError("VALIDATION", "Hãy chọn lý do.");
  const note = input.note?.trim() || null;
  if (note && note.length > LEAVE_NOTE_MAX) throw new ParentError("VALIDATION", `Ghi thêm tối đa ${LEAVE_NOTE_MAX} ký tự.`);
  const allowed = await allowedLeaveDays(input.classId, now);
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
  return rows.map((r) => ({
    id: r.id,
    day: r.day,
    reason: r.reason,
    note: r.note,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    student: { id: r.student.id, name: r.student.name ?? "Học sinh", className: r.student.studyClass?.name ?? null, classId: r.student.classId },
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
