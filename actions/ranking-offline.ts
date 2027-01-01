import type { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { OFFLINE_STUDENT } from "@/lib/attendance/plan";
import { prisma } from "@/lib/prisma";
import { classTrends, TREND, type StudentTrend, type Trend } from "@/lib/ranking/offline-trend";
import { compareVietnameseName } from "@/lib/utils";

/** Số đề trên đường trung bình lớp, bảng điểm và thẻ từng em */
const SHOWN = 8;
/** Đã chấm xong: có điểm, đã nộp, không còn câu tự luận đã viết mà chưa chấm */
const GRADED = {
  score: { not: null },
  completedAt: { not: null },
  answers: { none: { isCorrect: null, question: { type: "ESSAY" }, AND: [{ answerProvided: { not: null } }, { answerProvided: { not: "" } }] } },
} satisfies Prisma.StudentAttemptWhereInput;

export interface ClassSummary {
  id: string;
  name: string;
  counts: Record<Trend, number>;
}

export interface ClassDetail {
  id: string;
  name: string;
  tests: { id: string; title: string; lessonId: string | null; average: number | null; graded: number }[];
  /** Em đi xuống đứng đầu */
  students: (Omit<StudentTrend, "points"> & {
    id: string;
    name: string;
    points: { title: string; raw: number; adjusted: number }[];
    /** Theo đúng thứ tự `tests`: điểm, "done" = đã nộp chờ chấm, null = chưa làm */
    scores: (number | "done" | null)[];
  })[];
}

/** Chỉ thầy và quản trị, chặn trước khi đọc dữ liệu lớp */
async function requireStaff() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true } });
  if (user?.role !== "TEACHER" && user?.role !== "ADMIN") throw new Error("Forbidden");
}

const titleOf = (t: { title: string | null; lesson: { title: string } | null }) => t.lesson?.title || t.title || "Bài kiểm tra";

async function trendsOf(studentIds: string[], now: Date) {
  const rows = await prisma.studentAttempt.findMany({
    where: { userId: { in: studentIds }, ...GRADED, completedAt: { gte: new Date(now.getTime() - TREND.weeks * 7 * 86_400_000) } },
    select: { userId: true, testId: true, score: true, completedAt: true },
  });
  return rows.map((r) => ({ studentId: r.userId, testId: r.testId, score: r.score!, at: r.completedAt! }));
}

/** Tổng quát: số em lên, giữ mức, xuống của từng lớp có học sinh offline */
export async function getOfflineOverview(now = new Date()): Promise<ClassSummary[]> {
  await requireStaff();
  const classes = await prisma.studyClass.findMany({
    where: { users: { some: OFFLINE_STUDENT } },
    select: { id: true, name: true, grade: true, users: { where: OFFLINE_STUDENT, select: { id: true } } },
  });
  const attempts = await trendsOf(classes.flatMap((c) => c.users.map((u) => u.id)), now);
  return classes
    .sort((a, b) => (a.grade ?? 99) - (b.grade ?? 99) || a.name.localeCompare(b.name, "vi", { numeric: true }))
    .map((c) => {
      const counts: Record<Trend, number> = { up: 0, flat: 0, down: 0, few: 0 };
      // classTrends tự bỏ lượt của em lớp khác
      for (const t of classTrends(c.users.map((u) => u.id), attempts, now).values()) counts[t.trend]++;
      return { id: c.id, name: c.name, counts };
    });
}

/** Một lớp; null khi lớp không có học sinh offline */
export async function getOfflineClass(classId: string, now = new Date()): Promise<ClassDetail | null> {
  await requireStaff();
  const cls = await prisma.studyClass.findFirst({
    where: { id: classId, users: { some: OFFLINE_STUDENT } },
    select: { id: true, name: true, courses: { select: { id: true } }, users: { where: OFFLINE_STUDENT, select: { id: true, name: true } } },
  });
  if (!cls) return null;
  const ids = cls.users.map((u) => u.id);
  const courseIds = cls.courses.map((c) => c.id);

  const [attempts, candidates] = await Promise.all([
    trendsOf(ids, now),
    // Lớp có khoá học thì lấy đề của khoá đó, chưa gán khoá thì lấy đề các em đã nộp; bỏ đề chưa tới hạn
    prisma.test.findMany({
      where: {
        AND: [
          { OR: [{ dueDate: null }, { dueDate: { lte: now } }] },
          courseIds.length
            ? { OR: [{ courseId: { in: courseIds } }, { lesson: { isPublished: true, chapter: { courseId: { in: courseIds } } } }] }
            : { attempts: { some: { userId: { in: ids }, score: { not: null } } } },
        ],
      },
      select: { id: true, title: true, lessonId: true, createdAt: true, dueDate: true, lesson: { select: { title: true } } },
    }),
  ]);
  const when = (t: { dueDate: Date | null; createdAt: Date }) => (t.dueDate ?? t.createdAt).getTime();
  const tests = candidates.sort((a, b) => when(a) - when(b)).slice(-SHOWN);

  const inTests = { userId: { in: ids }, testId: { in: tests.map((t) => t.id) } };
  const [graded, submitted, used] = await Promise.all([
    prisma.studentAttempt.findMany({ where: { ...inTests, ...GRADED }, orderBy: { completedAt: "asc" }, select: { userId: true, testId: true, score: true } }),
    prisma.studentAttempt.findMany({ where: { ...inTests, score: { not: null } }, select: { userId: true, testId: true } }),
    prisma.test.findMany({ where: { id: { in: [...new Set(attempts.map((a) => a.testId))] } }, select: { id: true, title: true, lesson: { select: { title: true } } } }),
  ]);
  const key = (r: { userId: string; testId: string }) => `${r.userId} ${r.testId}`;
  const scoreOf = new Map(graded.map((r) => [key(r), r.score!])); // lượt mới nhất ghi đè lượt cũ
  const handedIn = new Set(submitted.map(key));
  const titles = new Map(used.map((t) => [t.id, titleOf(t)]));
  const trends = classTrends(ids, attempts, now);

  const ORDER: Trend[] = ["down", "flat", "up", "few"];
  const students = cls.users
    .map((u) => {
      const t = trends.get(u.id)!;
      return {
        ...t,
        id: u.id,
        name: u.name || "Học sinh",
        points: t.points.slice(-SHOWN).map((p) => ({ title: titles.get(p.testId) ?? "Bài kiểm tra", raw: p.raw, adjusted: p.adjusted })),
        scores: tests.map((x) => scoreOf.get(`${u.id} ${x.id}`) ?? (handedIn.has(`${u.id} ${x.id}`) ? ("done" as const) : null)),
      };
    })
    .sort((a, b) => ORDER.indexOf(a.trend) - ORDER.indexOf(b.trend) || (a.change ?? 0) - (b.change ?? 0) || compareVietnameseName(a.name, b.name));

  return {
    id: cls.id,
    name: cls.name,
    tests: tests.map((t) => {
      const scores = ids.flatMap((id) => scoreOf.get(`${id} ${t.id}`) ?? []);
      return { id: t.id, title: titleOf(t), lessonId: t.lessonId, graded: scores.length, average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null };
    }),
    students,
  };
}
