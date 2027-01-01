import { prisma } from "@/lib/prisma";
import { DEADLINE_SELECT, onlineDueDate } from "@/lib/deadline";
import { isFreshWork } from "@/lib/points/xu-eligibility";
import { LATE_DAYS, type HomeTodoItem } from "./student-home";

const DAY = 86_400_000;

/**
 * Danh sách "Nộp bài tập nhận xu" ở Tiệm quà (thầy 01/01/2027: "nộp bài kiểu gì có tận 87 bài cần nộp"). Trước đây đếm MỌI đề
 * chưa làm trong khoá, kể cả bài cũ không hạn. Giờ chỉ còn:
 *   bài chưa tới hạn (gần hạn nhất trước) → bài không hạn mới giao trong 30 ngày (thầy: "không hạn vẫn có xu") → bài quá hạn chưa tới 8 ngày (nộp được, không có xu).
 * todoTotal chỉ đếm bài còn nộp được xu hoặc chưa tới hạn; bài quá hạn không tính vào số trên nút "Nộp Bài".
 * BTVN nộp ảnh hoặc làm online đều tính là đã nộp, như luật xu và chuỗi tuần.
 */
export async function getSubmitList(userId: string, courseIds: string[], limit = 6, now: Date = new Date()): Promise<{ todo: HomeTodoItem[]; todoTotal: number }> {
  if (courseIds.length === 0) return { todo: [], todoTotal: 0 };
  const [lessons, me] = await Promise.all([
    prisma.lesson.findMany({
      where: { chapter: { courseId: { in: courseIds }, isHidden: false }, OR: [{ test: { isNot: null } }, { hasHomework: true }] },
      select: {
        id: true,
        title: true,
        createdAt: true,
        hasHomework: true,
        homeworkDeadlines: { select: { classId: true, dueDate: true } },
        homeworkSubmissions: { where: { userId }, select: { id: true } },
        chapter: { select: { title: true, course: { select: { title: true, level: true, classes: { select: { id: true } } } } } },
        test: { select: { title: true, type: true, createdAt: true, duration: true, ...DEADLINE_SELECT, attempts: { where: { userId, completedAt: { not: null } }, take: 1, select: { id: true } } } },
      },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { classId: true, level: true } }),
  ]);

  const open: HomeTodoItem[] = [];
  const noDue: HomeTodoItem[] = [];
  const late: HomeTodoItem[] = [];
  for (const l of lessons) {
    const { course } = l.chapter;
    // Cùng luật với courseCountsForXu
    const mine = course.classes.length > 0 ? course.classes.some((c) => c.id === me?.classId) : course.level === me?.level;
    const add = (title: string, due: Date | null, homework: boolean, createdAt: Date, duration = 0) => {
      const isLate = !!due && due < now;
      const xu = homework && mine && (due ? !isLate : isFreshWork(createdAt, now));
      const item = { lessonId: l.id, title, chapterTitle: l.chapter.title, courseTitle: course.title, duration, dueDate: due, xu };
      if (!due) {
        if (xu) noDue.push(item);
      } else if (!isLate) open.push(item);
      else if (now.getTime() - due.getTime() < LATE_DAYS * DAY) late.push(item);
    };
    const online = l.test?.type === "HOMEWORK";
    if (l.test && !l.test.attempts.length && !(online && l.homeworkSubmissions.length))
      add(l.test.title || l.title, onlineDueDate(l.test, l.homeworkDeadlines, me?.classId), online, new Date(Math.max(l.createdAt.getTime(), l.test.createdAt.getTime())), l.test.duration);
    // Bài chỉ nộp ảnh (bài có cả đề BTVN online thì đã tính ở trên)
    if (l.hasHomework && !online && !l.homeworkSubmissions.length)
      add(l.title, l.homeworkDeadlines.find((d) => d.classId === me?.classId)?.dueDate ?? null, true, l.createdAt);
  }
  const at = (t: HomeTodoItem) => t.dueDate!.getTime();
  open.sort((a, b) => at(a) - at(b));
  late.sort((a, b) => at(b) - at(a));
  return { todo: [...open, ...noDue, ...late].slice(0, limit), todoTotal: open.length + noDue.length };
}
