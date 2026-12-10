/**
 * Ghi điểm danh và lịch học — thuần logic + Prisma, không phụ thuộc NextAuth để test thẳng được.
 * Quyền (thầy / admin, không phải demo) kiểm ở actions/attendance.ts.
 */
import type { AttendanceStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatVnTime, isValidDay, vnDay } from "@/shared/vn-date";
import { MAX_NOTE, STATUSES } from "./shared";
import { validateSchedule, type ScheduleItem } from "./schedule";
import { notifyAttendanceChanges } from "@/lib/parent-app/hooks";

export class AttendanceError extends Error {
  constructor(message: string, public readonly code: "VALIDATION" | "CONFLICT" | "NOT_FOUND" = "VALIDATION") {
    super(message);
  }
}

export interface SaveAttendanceInput {
  classId: string;
  day: string;
  slot?: number;
  rows: { studentId: string; status: AttendanceStatus; note?: string | null }[];
  userId: string;
  /**
   * `updatedAt` (ISO) của buổi lúc thầy mở trang, hoặc null nếu lúc đó chưa có buổi.
   * Lệch với DB → người khác đã lưu trong lúc đó → từ chối, bắt tải lại (PLAN L1). `undefined` = không kiểm.
   */
  expectedUpdatedAt?: string | null;
}

const MAX_ROWS = 200;

/** Lưu điểm danh cả lớp trong MỘT giao dịch: upsert ClassSession + Attendance cho từng học sinh gửi lên. */
export async function saveAttendance(input: SaveAttendanceInput, now: Date = new Date()): Promise<{ sessionId: string; updatedAt: string }> {
  const slot = input.slot ?? 1;
  if (!isValidDay(input.day)) throw new AttendanceError("Ngày không hợp lệ.");
  if (input.day > vnDay(now)) throw new AttendanceError("Chưa tới ngày này, không điểm danh trước được.");
  if (!Number.isInteger(slot) || slot < 1 || slot > 9) throw new AttendanceError("Ca học không hợp lệ.");
  if (!Array.isArray(input.rows) || input.rows.length === 0) throw new AttendanceError("Lớp chưa có học sinh nào để điểm danh.");
  if (input.rows.length > MAX_ROWS) throw new AttendanceError("Danh sách quá dài.");

  const seen = new Set<string>();
  const rows = input.rows.map((r) => {
    if (!r || typeof r.studentId !== "string" || !r.studentId) throw new AttendanceError("Thiếu mã học sinh.");
    if (seen.has(r.studentId)) throw new AttendanceError("Một học sinh xuất hiện hai lần.");
    seen.add(r.studentId);
    if (!STATUSES.includes(r.status)) throw new AttendanceError("Trạng thái điểm danh không hợp lệ.");
    const note = (r.note ?? "").toString().trim();
    if (note.length > MAX_NOTE) throw new AttendanceError(`Ghi chú tối đa ${MAX_NOTE} ký tự.`);
    return { studentId: r.studentId, status: r.status, note: note || null };
  });

  const cls = await prisma.studyClass.findUnique({ where: { id: input.classId }, select: { id: true } });
  if (!cls) throw new AttendanceError("Không tìm thấy lớp.", "NOT_FOUND");
  // Chỉ học sinh OFFLINE, đã duyệt, đang thuộc lớp (học sinh lớp khác / online gửi kèm → từ chối cả gói)
  const valid = await prisma.user.findMany({
    where: { id: { in: rows.map((r) => r.studentId) }, classId: input.classId, role: "STUDENT", studentType: "OFFLINE", isApproved: true, isDemo: false },
    select: { id: true },
  });
  if (valid.length !== rows.length) throw new AttendanceError("Có học sinh không thuộc lớp này (đã chuyển lớp hoặc học online). Hãy tải lại trang.");

  const saved = await prisma.$transaction(async (tx) => {
    const where = { classId_day_slot: { classId: input.classId, day: input.day, slot } };
    const existing = await tx.classSession.findUnique({ where, select: { id: true, updatedAt: true, updatedById: true, createdById: true } });
    if (input.expectedUpdatedAt !== undefined) {
      const current = existing?.updatedAt.toISOString() ?? null;
      if (current !== input.expectedUpdatedAt) {
        const who = existing ? await tx.user.findUnique({ where: { id: existing.updatedById ?? existing.createdById }, select: { name: true } }) : null;
        throw new AttendanceError(
          `Buổi này đã được ${who?.name ?? "người khác"} lưu lúc ${existing ? formatVnTime(existing.updatedAt) : "vừa xong"} — hãy tải lại trước khi sửa.`,
          "CONFLICT",
        );
      }
    }
    const session = existing
      ? await tx.classSession.update({ where: { id: existing.id }, data: { updatedById: input.userId }, select: { id: true, updatedAt: true } })
      : await tx.classSession.create({ data: { classId: input.classId, day: input.day, slot, createdById: input.userId }, select: { id: true, updatedAt: true } });
    // Chỉ ghi dòng mới hoặc dòng đổi: updatedAt là mốc "thầy điểm danh lúc" phụ huynh thấy, lưu lại y nguyên không được làm nó nhảy
    const current = existing ? await tx.attendance.findMany({ where: { sessionId: session.id }, select: { studentId: true, status: true, note: true } }) : [];
    const byStudent = new Map(current.map((a) => [a.studentId, a]));
    const changed: typeof rows = [];
    for (const r of rows) {
      const old = byStudent.get(r.studentId);
      if (old && old.status === r.status && old.note === r.note) continue;
      if (old?.status !== r.status) changed.push(r); // chỉ đổi ghi chú thì không báo phụ huynh
      await tx.attendance.upsert({
        where: { sessionId_studentId: { sessionId: session.id, studentId: r.studentId } },
        create: { sessionId: session.id, studentId: r.studentId, status: r.status, note: r.note, markedById: input.userId },
        update: { status: r.status, note: r.note, markedById: input.userId },
      });
    }
    return { sessionId: session.id, updatedAt: session.updatedAt.toISOString(), changed };
  });
  // Báo phụ huynh (app) những dòng vừa đổi sang muộn / nghỉ — sau giao dịch, lỗi không ảnh hưởng điểm danh
  await notifyAttendanceChanges(saved.sessionId, input.day, saved.changed, now);
  return { sessionId: saved.sessionId, updatedAt: saved.updatedAt };
}

/** Thay toàn bộ lịch tuần của lớp trong một giao dịch */
export async function saveSchedule(input: { classId: string; items: unknown; userId: string }): Promise<ScheduleItem[]> {
  const v = validateSchedule(input.items);
  if (!v.ok) throw new AttendanceError(v.error);
  const cls = await prisma.studyClass.findUnique({ where: { id: input.classId }, select: { id: true } });
  if (!cls) throw new AttendanceError("Không tìm thấy lớp.", "NOT_FOUND");
  await prisma.$transaction(async (tx) => {
    await tx.classSchedule.deleteMany({ where: { classId: input.classId } });
    if (v.items.length) await tx.classSchedule.createMany({ data: v.items.map((it) => ({ ...it, classId: input.classId, updatedById: input.userId })) });
  });
  return v.items;
}
