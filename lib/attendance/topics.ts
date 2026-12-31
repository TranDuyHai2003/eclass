/** Bài sẽ học của từng buổi: thầy ghi ở trang Lịch học, học sinh thấy trên trang chủ */
import { prisma } from "@/lib/prisma";
import { addDays, isValidDay, vnDay } from "@/shared/vn-date";
import { AttendanceError } from "./save-error";

export const TOPIC_MAX = 120;

/** Tên bài theo ngày của một lớp, từ hôm nay tới 14 ngày sau */
export async function upcomingTopics(classId: string, now = new Date()): Promise<Record<string, string>> {
  const today = vnDay(now);
  const rows = await prisma.sessionTopic.findMany({ where: { classId, day: { gte: today, lte: addDays(today, 14) } }, select: { day: true, title: true } });
  return Object.fromEntries(rows.map((r) => [r.day, r.title]));
}

/** Để trống = xoá */
export async function saveTopic(classId: string, day: string, title: string): Promise<void> {
  const text = title.trim().replace(/\s+/g, " ");
  if (!isValidDay(day)) throw new AttendanceError("Ngày chưa đúng.");
  if (text.length > TOPIC_MAX) throw new AttendanceError(`Tên bài tối đa ${TOPIC_MAX} ký tự.`);
  if (!(await prisma.studyClass.count({ where: { id: classId } }))) throw new AttendanceError("Không tìm thấy lớp.", "NOT_FOUND");
  if (!text) await prisma.sessionTopic.deleteMany({ where: { classId, day } });
  else await prisma.sessionTopic.upsert({ where: { classId_day: { classId, day } }, create: { classId, day, title: text }, update: { title: text } });
}
