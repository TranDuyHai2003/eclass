/** Lịch học trên trang chủ học sinh: tuần này, buổi gần nhất, bài sẽ học; và bài kế tiếp của từng khoá */
import { prisma } from "@/lib/prisma";
import { planOf, studentSchedule } from "@/lib/attendance/plan";
import { nextSession, sessionsOnDay } from "@/lib/attendance/schedule";
import { WEEKDAY_LONG, WEEKDAY_SHORT, addDays, diffDays, formatWeekdayDM, vnDay, weekdayOf } from "@/shared/vn-date";

export interface HomeSchedule {
  /** Bảy ngày của tuần này, từ Thứ 2 */
  week: { day: string; label: string; date: number; today: boolean; past: boolean; hasClass: boolean }[];
  next: { day: string; when: string; startTime: string; endTime: string; online: boolean; ongoing: boolean; topic: string | null };
}

/** "Tối nay", "Ngày mai, Thứ 6", "Thứ 4 tới", "Thứ 2 tuần sau" */
export function whenText(day: string, today: string, startTime: string): string {
  const left = diffDays(today, day);
  const name = WEEKDAY_LONG[weekdayOf(day)];
  if (left === 0) return startTime >= "18:00" ? "Tối nay" : "Hôm nay";
  if (left === 1) return `Ngày mai, ${name}`;
  const nextMonday = 8 - weekdayOf(today);
  if (left < 7) return `${name} tới`;
  return left < nextMonday + 7 ? `${name} tuần sau` : formatWeekdayDM(day);
}

/** null = lớp chưa có lịch. Em học online chỉ thấy buổi online của lớp */
export async function getHomeSchedule(userId: string, online: boolean, now = new Date()): Promise<HomeSchedule | null> {
  const today = vnDay(now);
  const monday = addDays(today, 1 - weekdayOf(today));
  const plan = await planOf(userId);
  const all = await studentSchedule(plan, monday, addDays(today, 30));
  const items = online ? all.items.filter((i) => i.mode === "ONLINE") : all.items;
  const overrides = online ? all.overrides.filter((o) => o.kind === "CANCELLED" || o.mode === "ONLINE") : all.overrides;
  const next = nextSession(items, now, overrides);
  if (!plan || !next) return null;
  // Lịch riêng: bài của đúng lớp em ngồi hôm đó; buổi bù thì xét mọi lớp em có học
  const own = plan.slots?.filter((s) => s.weekday === next.weekday) ?? [];
  const classIds = plan.slots ? (own.length ? own : plan.slots).map((s) => s.classId) : plan.homeClassId ? [plan.homeClassId] : [];
  const topic = await prisma.sessionTopic.findFirst({ where: { classId: { in: classIds }, day: next.date }, select: { title: true } });
  return {
    week: Array.from({ length: 7 }, (_, i) => {
      const day = addDays(monday, i);
      return { day, label: WEEKDAY_SHORT[weekdayOf(day)], date: Number(day.slice(8)), today: day === today, past: day < today, hasClass: sessionsOnDay(items, day, overrides).length > 0 };
    }),
    next: { day: next.date, when: whenText(next.date, today, next.startTime), startTime: next.startTime, endTime: next.endTime, online: next.mode === "ONLINE", ongoing: next.ongoing, topic: topic?.title ?? null },
  };
}

/** Bài nên mở tiếp của từng khoá: bài chưa học ngay sau bài vừa xong; học hết thì mở lại bài vừa xong (cùng luật trang Khóa học) */
export async function getNextLessons(userId: string, courseIds: string[]): Promise<Record<string, { id: string; title: string }>> {
  if (!courseIds.length) return {};
  const [chapters, done] = await Promise.all([
    prisma.chapter.findMany({ where: { courseId: { in: courseIds }, isHidden: false }, orderBy: { position: "asc" }, select: { courseId: true, lessons: { orderBy: { position: "asc" }, select: { id: true, title: true } } } }),
    prisma.progress.findMany({ where: { userId, isCompleted: true, lesson: { chapter: { courseId: { in: courseIds } } } }, orderBy: { updatedAt: "desc" }, select: { lessonId: true } }),
  ]);
  const doneSet = new Set(done.map((d) => d.lessonId));
  const out: Record<string, { id: string; title: string }> = {};
  for (const id of courseIds) {
    const lessons = chapters.filter((c) => c.courseId === id).flatMap((c) => c.lessons);
    const last = done.find((d) => lessons.some((l) => l.id === d.lessonId));
    const at = last ? lessons.findIndex((l) => l.id === last.lessonId) : -1;
    const next = lessons.slice(at + 1).find((l) => !doneSet.has(l.id)) ?? lessons[Math.max(at, 0)];
    if (next) out[id] = next;
  }
  return out;
}
