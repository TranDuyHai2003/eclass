/** Lịch học tuần qua API v1 (thầy cho phép 01/01/2027): xem và thay lịch tuần của một lớp, không đụng điểm danh, học sinh */
import { prisma } from "@/lib/prisma";
import { ApiError, type ApiCtx } from "@/lib/lesson-api";
import { AttendanceError, saveSchedule } from "@/lib/attendance/save";

/** Mã giới hạn theo khoá chỉ để đăng bài, không được đụng lịch của lớp */
function allow(ctx: ApiCtx) {
  if (ctx.courseIds.length > 0) throw new ApiError(403, "Mã API này chỉ dùng cho một số khoá, không xem / sửa lịch học được.");
}

export async function listSchedules(ctx: ApiCtx) {
  allow(ctx);
  return prisma.studyClass.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, schedules: { orderBy: [{ weekday: "asc" }, { startTime: "asc" }], select: { weekday: true, startTime: true, endTime: true, mode: true } } },
  });
}

export async function replaceSchedule(ctx: ApiCtx, classId: string, body: Record<string, unknown>) {
  allow(ctx);
  // Mảng rỗng là xoá sạch lịch: chỉ làm ở trang của thầy, không qua API
  if (!Array.isArray(body.items) || body.items.length === 0) throw new ApiError(400, 'Thiếu "items": danh sách buổi học trong tuần.');
  try {
    return await saveSchedule({ classId, items: body.items, userId: ctx.userId });
  } catch (e) {
    if (e instanceof AttendanceError) throw new ApiError(e.code === "NOT_FOUND" ? 404 : 400, e.message);
    throw e;
  }
}
