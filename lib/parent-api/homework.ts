/** Bài tập về nhà nộp ảnh của con (PLAN mục 5): bài có hasHomework trong khoá con thấy; hạn = lessonDue; trạng thái theo HomeworkSubmission */
import { prisma } from "@/lib/prisma";
import { getVisibleCourseIds } from "@/lib/home/student-home";
import { lessonDue } from "@/lib/points/homework";
import type { HomeworkItem } from "@/shared/parent-api";

export interface HomeworkData {
  items: HomeworkItem[];
  notSubmittedCount: number;
  pendingCount: number;
}

export async function childHomework(childId: string, now: Date = new Date(), courseFilter?: string): Promise<HomeworkData> {
  const me = await prisma.user.findUnique({ where: { id: childId }, select: { classId: true } });
  const classId = me?.classId ?? null;
  const visible = await getVisibleCourseIds(childId);
  const courseIds = courseFilter ? visible.filter((c) => c === courseFilter) : visible;
  const deadlineSel = classId ? { where: { classId }, select: { dueDate: true } } : false;
  const lessonSelect = {
    id: true,
    title: true,
    position: true,
    chapter: { select: { position: true, course: { select: { id: true, title: true } } } },
    homeworkDeadlines: deadlineSel,
    test: { select: { type: true, dueDate: true, deadlines: deadlineSel } },
  } as const;

  const [submissions, reviews] = await Promise.all([
    prisma.homeworkSubmission.findMany({ where: { userId: childId }, select: { lessonId: true, status: true, feedback: true, createdAt: true, updatedAt: true, attachments: true, lesson: { select: lessonSelect } } }),
    prisma.homeworkReview.findMany({ where: { userId: childId }, select: { lessonId: true, level: true } }),
  ]);
  const subByLesson = new Map(submissions.map((s) => [s.lessonId, s]));
  const reviewByLesson = new Map(reviews.map((r) => [r.lessonId, r.level]));

  // Con chưa xếp lớp: chỉ bài đã nộp
  const assigned = classId ? await prisma.lesson.findMany({ where: { hasHomework: true, chapter: { courseId: { in: courseIds }, isHidden: false } }, select: lessonSelect }) : [];
  const ids = new Set(assigned.map((l) => l.id));
  const lessons = [...assigned, ...submissions.filter((s) => !ids.has(s.lessonId)).map((s) => s.lesson)].filter((l) => !courseFilter || l.chapter.course.id === courseFilter);
  const courseOrder = new Map(courseIds.map((id, i) => [id, i]));

  const items: HomeworkItem[] = lessons.map((l) => {
    const due = lessonDue(l);
    const s = subByLesson.get(l.id);
    const state: HomeworkItem["state"] = s
      ? s.status === "PENDING"
        ? "pending"
        : s.status === "SATISFACTORY"
          ? "passed"
          : "failed"
      : due && due.getTime() < now.getTime()
        ? "overdue"
        : "not_submitted";
    return {
      lessonId: l.id,
      title: l.title,
      courseTitle: l.chapter.course.title,
      dueAt: due ? due.toISOString() : null,
      state,
      feedback: s?.feedback?.trim() || null,
      submittedAt: s ? s.createdAt.toISOString() : null,
      attachmentCount: s ? s.attachments.length : 0,
      onTime: s && due ? s.createdAt.getTime() <= due.getTime() : null,
      review: reviewByLesson.get(l.id) ?? null,
    };
  });
  const rank: Record<HomeworkItem["state"], number> = { overdue: 0, not_submitted: 1, pending: 2, passed: 3, failed: 3 };
  const updatedOf = (id: string) => subByLesson.get(id)?.updatedAt.toISOString() ?? "";
  const posOf = new Map(lessons.map((l) => [l.id, [courseOrder.get(l.chapter.course.id) ?? 999, l.chapter.position, l.position]]));
  items.sort((a, b) => {
    if (rank[a.state] !== rank[b.state]) return rank[a.state] - rank[b.state];
    if (a.state === "overdue") return (b.dueAt ?? "").localeCompare(a.dueAt ?? "");
    if (a.state === "not_submitted") {
      if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
      if (a.dueAt !== b.dueAt) return a.dueAt ? -1 : 1;
      const pa = posOf.get(a.lessonId)!;
      const pb = posOf.get(b.lessonId)!;
      return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2];
    }
    return updatedOf(b.lessonId).localeCompare(updatedOf(a.lessonId));
  });
  return {
    items,
    notSubmittedCount: items.filter((i) => i.state === "not_submitted" || i.state === "overdue").length,
    pendingCount: items.filter((i) => i.state === "pending").length,
  };
}
