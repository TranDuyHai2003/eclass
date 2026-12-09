/**
 * Bài làm trên web của con — nguồn sự thật (PLAN mục 5): đề được giao = đề của bài học trong khoá con thấy (bỏ chương ẩn)
 * + đề cuối khoá; điểm chính = điểm cao nhất của các lượt đã nộp có điểm; hạn = effectiveDueDate; trung bình chỉ đề đã có điểm.
 */
import { prisma } from "@/lib/prisma";
import { effectiveDueDate } from "@/lib/deadline";
import { getVisibleCourseIds } from "@/lib/home/student-home";
import type { GradeItem } from "@/shared/parent-api";

export interface GradesData {
  courses: { id: string; title: string }[];
  average: number | null;
  gradedCount: number;
  pendingCount: number;
  notDoneCount: number;
  items: GradeItem[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const testSelect = {
  id: true,
  title: true,
  type: true,
  dueDate: true,
  deadlines: { select: { classId: true, dueDate: true } },
  lessonId: true,
  lesson: { select: { title: true, position: true, chapter: { select: { position: true, course: { select: { id: true, title: true } } } } } },
  course: { select: { id: true, title: true } },
} as const;

export async function childGrades(childId: string, now: Date = new Date(), courseFilter?: string): Promise<GradesData> {
  const me = await prisma.user.findUnique({ where: { id: childId }, select: { classId: true } });
  const classId = me?.classId ?? null;
  const visible = await getVisibleCourseIds(childId);
  const courseIds = courseFilter ? visible.filter((c) => c === courseFilter) : visible;

  const attempts = await prisma.studentAttempt.findMany({
    where: { userId: childId, completedAt: { not: null } },
    orderBy: { completedAt: "asc" },
    select: { testId: true, score: true, completedAt: true },
  });
  const byTest = new Map<string, typeof attempts>();
  for (const a of attempts) byTest.set(a.testId, [...(byTest.get(a.testId) ?? []), a]);

  // Con chưa xếp lớp: chỉ đề đã làm (không đếm "chưa làm" của hàng trăm đề mọi khoá)
  const assigned = classId
    ? await prisma.test.findMany({
        where: { OR: [{ lesson: { chapter: { courseId: { in: courseIds }, isHidden: false } } }, { courseId: { in: courseIds } }] },
        select: testSelect,
      })
    : [];
  const assignedIds = new Set(assigned.map((t) => t.id));
  const extraIds = [...byTest.keys()].filter((id) => !assignedIds.has(id));
  const extra = extraIds.length ? await prisma.test.findMany({ where: { id: { in: extraIds } }, select: testSelect }) : [];
  const tests = [...assigned, ...extra].filter((t) => !courseFilter || (t.lesson?.chapter.course.id ?? t.course?.id) === courseFilter);

  const courseOrder = new Map(courseIds.map((id, i) => [id, i]));
  const items: GradeItem[] = tests.map((t) => {
    const course = t.lesson?.chapter.course ?? t.course ?? { id: "", title: "" };
    const due = effectiveDueDate(t, classId);
    const subs = (byTest.get(t.id) ?? []).map((a) => ({ at: a.completedAt!.toISOString(), score: a.score, onTime: due ? a.completedAt!.getTime() <= due.getTime() : null }));
    const scored = subs.filter((s) => s.score !== null).map((s) => s.score!);
    const bestScore = scored.length ? Math.max(...scored) : null;
    const latest = subs[subs.length - 1] ?? null;
    const state: GradeItem["state"] = bestScore !== null ? "graded" : subs.length > 0 ? "pending" : due && due.getTime() < now.getTime() ? "overdue" : "not_done";
    return {
      testId: t.id,
      lessonId: t.lessonId,
      title: t.title || t.lesson?.title || "Đề cuối khoá",
      courseTitle: course.title,
      kind: t.type,
      dueAt: due ? due.toISOString() : null,
      state,
      bestScore,
      latestScore: latest?.score ?? null,
      attempts: subs.length,
      firstSubmittedAt: subs[0]?.at ?? null,
      latestSubmittedAt: latest?.at ?? null,
      onTime: due && subs.length ? subs.some((s) => s.onTime) : null,
      pendingNew: bestScore !== null && latest?.score === null,
      submissions: subs,
    };
  });

  const rank: Record<GradeItem["state"], number> = { overdue: 0, not_done: 1, pending: 2, graded: 3 };
  const pos = (t: (typeof tests)[number]) => [courseOrder.get(t.lesson?.chapter.course.id ?? t.course?.id ?? "") ?? 999, t.lesson?.chapter.position ?? 999, t.lesson?.position ?? 999];
  const posOf = new Map(tests.map((t) => [t.id, pos(t)]));
  items.sort((a, b) => {
    if (rank[a.state] !== rank[b.state]) return rank[a.state] - rank[b.state];
    if (a.state === "overdue") return (b.dueAt ?? "").localeCompare(a.dueAt ?? ""); // mới quá hạn trước
    if (a.state === "not_done") {
      if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt); // gần hạn trước
      if (a.dueAt !== b.dueAt) return a.dueAt ? -1 : 1;
      const pa = posOf.get(a.testId)!;
      const pb = posOf.get(b.testId)!;
      return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2];
    }
    return (b.latestSubmittedAt ?? "").localeCompare(a.latestSubmittedAt ?? "");
  });

  const graded = items.filter((i) => i.state === "graded");
  // Chưa xếp lớp: getVisibleCourseIds trả MỌI khoá → bộ lọc chỉ gồm khoá của đề con đã làm
  const shownCourseIds = classId ? courseIds : [...new Set(tests.map((t) => (t.lesson?.chapter.course ?? t.course)?.id).filter((x): x is string => !!x))];
  const courses = shownCourseIds.length ? await prisma.course.findMany({ where: { id: { in: shownCourseIds } }, select: { id: true, title: true } }) : [];
  courses.sort((a, b) => (courseOrder.get(a.id) ?? 0) - (courseOrder.get(b.id) ?? 0));
  return {
    courses,
    average: graded.length ? round2(graded.reduce((s, i) => s + i.bestScore!, 0) / graded.length) : null,
    gradedCount: graded.length,
    pendingCount: items.filter((i) => i.state === "pending").length,
    notDoneCount: items.filter((i) => i.state === "not_done" || i.state === "overdue").length,
    items,
  };
}
