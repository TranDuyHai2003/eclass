import { prisma } from "@/lib/prisma";
import { applyTestDeadlines } from "@/lib/test-deadlines";
import { addDays, formatVnDateTime, vnDay } from "@/shared/vn-date";
import { autoDueDate, RANGE } from "./auto-deadline-rule";

export interface AutoDeadline {
  classId: string;
  className: string;
  dueDate: Date;
}

/**
 * Hạn cho từng lớp của khoá chứa bài học. Lớp đã có hạn (thầy đặt ở trang đề hoặc trang Duyệt chữa bài) → giữ đúng hạn đó.
 * Rỗng khi: khoá không gắn lớp, chương đang ẩn (học sinh chưa thấy bài), đề đã có hạn chung.
 */
export async function suggestDeadlines(lessonId: string, now: Date = new Date()): Promise<AutoDeadline[]> {
  const today = vnDay(now);
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      homeworkDeadlines: { select: { classId: true, dueDate: true } },
      test: { select: { dueDate: true, deadlines: { select: { classId: true, dueDate: true } } } },
      chapter: {
        select: {
          isHidden: true,
          course: {
            select: {
              classes: {
                orderBy: { name: "asc" },
                select: {
                  id: true,
                  name: true,
                  schedules: { select: { weekday: true, startTime: true, endTime: true, mode: true } },
                  sessionOverrides: {
                    where: { day: { gte: addDays(today, -RANGE.before), lte: addDays(today, RANGE.after) } },
                    select: { day: true, kind: true, startTime: true, endTime: true, mode: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!lesson || lesson.chapter.isHidden || lesson.test?.dueDate) return [];
  const own = [...(lesson.test?.deadlines ?? []), ...lesson.homeworkDeadlines];
  return lesson.chapter.course.classes.map((c) => ({
    classId: c.id,
    className: c.name,
    dueDate: own.find((d) => d.classId === c.id)?.dueDate ?? autoDueDate(c.schedules, c.sessionOverrides, now),
  }));
}

/**
 * Tự đặt hạn cho bài VỪA thành bài về nhà: gắn đề BTVN vào bài học, hoặc bật "Yêu cầu nộp bài tập". Chỉ gọi đúng lúc đó, không quét
 * lại: bài cũ không hạn để yên, hạn thầy sửa hay bỏ thì không đặt lại. Lỗi ở đây không làm hỏng việc đăng bài.
 */
export async function setAutoDeadlines(lessonId: string, now: Date = new Date()): Promise<AutoDeadline[]> {
  try {
    const test = await prisma.test.findUnique({ where: { lessonId }, select: { id: true, type: true } });
    const list = await suggestDeadlines(lessonId, now);
    if (list.length === 0) return [];
    if (test?.type === "HOMEWORK") {
      const r = await applyTestDeadlines(test.id, list); // ghi cả hạn của bài học
      return r.ok ? list : [];
    }
    await prisma.homeworkDeadline.createMany({ data: list.map((d) => ({ lessonId, classId: d.classId, dueDate: d.dueDate })), skipDuplicates: true });
    return list;
  } catch (e) {
    console.error("[auto-deadline]", e);
    return [];
  }
}

/** "12A 18:00 10/01, 12B 08:00 11/01" */
export const deadlineText = (list: AutoDeadline[]) => list.map((d) => `${d.className} ${formatVnDateTime(d.dueDate)}`).join(", ");
