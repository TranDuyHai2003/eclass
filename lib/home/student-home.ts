import { isFreshWork } from "@/lib/points/xu-eligibility";
import { prisma } from "@/lib/prisma";
import { effectiveDueDate } from "@/lib/deadline";

export interface HomeTodoItem {
  lessonId: string;
  title: string;
  chapterTitle: string;
  courseTitle: string;
  duration: number;
  dueDate: Date | null;
  /** Đề BTVN (loại HOMEWORK) còn được +xu nộp bài nếu nộp bây giờ: còn hạn, hoặc chưa đặt hạn mà bài giao trong 30 ngày */
  xu?: boolean;
  /** Chỉ ở homework: hạn còn xa, khung đầu trang chưa nhắc */
  far?: boolean;
}

export interface HomeRecentResult {
  attemptId: string;
  lessonId: string;
  title: string;
  score: number | null;
  completedAt: Date;
}

/** Bài quá hạn chỉ nhắc ở trang chủ trong 8 ngày rồi biến mất (thầy chốt 01/01/2027) */
export const LATE_DAYS = 8;
/** Hạn trong 14 ngày là sắp đến; xa hơn thì nhường chỗ cho bài vừa quá hạn và bài mới giao */
const SOON_DAYS = 14;
const DAY = 86_400_000;
const HOMEWORK_COUNT = 2;

/**
 * Hai khối trên trang chủ học sinh:
 * - "Bài cần làm": bài kiểm tra / bài tập (gắn với bài học) trong các khoá học sinh xem được mà chưa nộp lần nào,
 *   còn hạn (gần hạn nhất) → không có hạn (theo lộ trình) → đã quá hạn (mới quá hạn trước).
 *   Hạn là hạn HIỆU LỰC với học sinh (hạn riêng của lớp → hạn chung), xem lib/deadline.ts.
 * - homework: nhiều nhất hai bài của các buổi mới học (thầy chốt 31/12/2026), chọn trên TOÀN BỘ bài chưa nộp:
 *   hạn trong 14 ngày → quá hạn chưa tới 8 ngày → BTVN chưa đặt hạn mới giao (30 ngày) → hạn xa hơn 14 ngày. Đề ôn không hạn nằm trong khoá học.
 * - "Kết quả gần đây": các lượt đã nộp mới nhất (điểm thang 10), mở thẳng màn chữa bài.
 */
export async function getStudentHomeExtras(userId: string, courseIds: string[], limit = 4) {
  if (courseIds.length === 0) return { todo: [] as HomeTodoItem[], homework: [] as HomeTodoItem[], todoTotal: 0, recent: [] as HomeRecentResult[] };

  const [lessons, attempts, me] = await Promise.all([
    prisma.lesson.findMany({
      where: {
        chapter: { courseId: { in: courseIds }, isHidden: false },
        test: { isNot: null },
      },
      select: {
        id: true,
        title: true,
        position: true,
        chapter: { select: { title: true, position: true, course: { select: { id: true, title: true, createdAt: true, level: true, classes: { select: { id: true } } } } } },
        createdAt: true,
        test: { select: { id: true, title: true, type: true, createdAt: true, duration: true, dueDate: true, deadlines: { select: { classId: true, dueDate: true } } } },
      },
    }),
    prisma.studentAttempt.findMany({
      where: { userId, completedAt: { not: null }, test: { lesson: { isNot: null } } },
      orderBy: { completedAt: "desc" },
      select: {
        id: true,
        testId: true,
        score: true,
        completedAt: true,
        test: { select: { title: true, lesson: { select: { id: true, title: true } } } },
      },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { classId: true, level: true } }),
  ]);
  const classId = me?.classId ?? null;
  const dueOf = (l: (typeof lessons)[number]) => (l.test ? effectiveDueDate(l.test, classId) : null);

  const doneTests = new Set(attempts.map((a) => a.testId));
  // Huy hiệu "+xu" đúng luật thật (lib/points/hooks.ts): chỉ đề BTVN, nộp trước hạn / chưa hạn mà bài còn mới
  const xuNow = (l: (typeof lessons)[number]) => {
    if (l.test?.type !== "HOMEWORK") return false;
    // Cùng luật với courseCountsForXu: khoá gắn lớp → phải đúng lớp mình; khoá không gắn lớp → đúng trình độ
    const course = l.chapter.course;
    if (course.classes.length > 0 ? !classId || !course.classes.some((c) => c.id === classId) : course.level !== me?.level) return false;
    const due = dueOf(l);
    if (due) return due.getTime() >= Date.now();
    return isFreshWork(new Date(Math.max(l.createdAt.getTime(), l.test.createdAt.getTime())));
  };
  const order = courseIds;
  const now = Date.now();
  // Nhóm: 0 = còn hạn (gần hạn nhất trước), 1 = không có hạn (theo lộ trình), 2 = đã quá hạn (mới quá hạn trước)
  // → đề quá hạn từ lâu không chiếm mãi đầu danh sách
  const group = (d: Date | null | undefined) => (!d ? 1 : d.getTime() >= now ? 0 : 2);
  const pending = lessons
    .filter((l) => l.test && !doneTests.has(l.test.id))
    .sort((a, b) => {
      const da = dueOf(a);
      const db = dueOf(b);
      const ga = group(da);
      const gb = group(db);
      if (ga !== gb) return ga - gb;
      const ta = da?.getTime() ?? 0;
      const tb = db?.getTime() ?? 0;
      if (ga === 0 && ta !== tb) return ta - tb;
      if (ga === 2 && ta !== tb) return tb - ta;
      const ca = order.indexOf(a.chapter.course.id);
      const cb = order.indexOf(b.chapter.course.id);
      if (ca !== cb) return ca - cb;
      if (a.chapter.position !== b.chapter.position) return a.chapter.position - b.chapter.position;
      return a.position - b.position;
    });

  const toItem = (l: (typeof lessons)[number]): HomeTodoItem => ({
    lessonId: l.id,
    title: l.test?.title || l.title,
    chapterTitle: l.chapter.title,
    courseTitle: l.chapter.course.title,
    duration: l.test?.duration ?? 0,
    dueDate: dueOf(l),
    xu: xuNow(l),
  });
  const todo = pending.slice(0, limit).map(toItem);
  const givenAt = (l: (typeof lessons)[number]) => Math.max(l.createdAt.getTime(), l.test?.createdAt.getTime() ?? 0);
  const far = (l: (typeof lessons)[number]) => (dueOf(l)?.getTime() ?? 0) - now > SOON_DAYS * DAY;
  const homework = [
    ...pending.filter((l) => group(dueOf(l)) === 0 && !far(l)),
    ...pending.filter((l) => group(dueOf(l)) === 2 && now - dueOf(l)!.getTime() < LATE_DAYS * DAY),
    ...pending
      .filter((l) => !dueOf(l) && isFreshWork(new Date(givenAt(l))) && /BTVN|bài tập|kiểm tra/i.test((l.test?.title || l.title).normalize("NFC")))
      .sort((a, b) => givenAt(b) - givenAt(a)),
    ...pending.filter(far),
  ]
    .slice(0, HOMEWORK_COUNT)
    .map((l) => ({ ...toItem(l), far: far(l) }));

  // Mỗi đề chỉ lấy lượt nộp mới nhất
  const seen = new Set<string>();
  const recent: HomeRecentResult[] = [];
  for (const a of attempts) {
    if (seen.has(a.testId) || !a.test.lesson || !a.completedAt) continue;
    seen.add(a.testId);
    recent.push({
      attemptId: a.id,
      lessonId: a.test.lesson.id,
      title: a.test.title || a.test.lesson.title,
      score: a.score,
      completedAt: a.completedAt,
    });
    if (recent.length >= limit) break;
  }

  return { todo, homework, todoTotal: pending.length, recent };
}

/** Ô "Bài về nhà": bài đang thiếu của chuỗi buổi đứng trước, còn chỗ mới tới các bài khác; vẫn nhiều nhất hai bài */
export function streakFirst(homework: HomeTodoItem[], left: { lessonId: string; title: string; due: Date }[]): HomeTodoItem[] {
  const first = left.map((w) => homework.find((h) => h.lessonId === w.lessonId) ?? { lessonId: w.lessonId, title: w.title, chapterTitle: "", courseTitle: "", duration: 0, dueDate: w.due });
  return [...first, ...homework.filter((h) => !left.some((w) => w.lessonId === h.lessonId))].slice(0, HOMEWORK_COUNT);
}

/** Các khoá học sinh được thấy (cùng quy tắc với trang chủ: lớp được gán, hoặc khoá không gán lớp đúng trình độ) */
export async function getVisibleCourseIds(userId: string): Promise<string[]> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, classId: true, level: true } });
  const where =
    !user || user.role !== "STUDENT" || !user.classId
      ? {}
      : { OR: [{ classes: { some: { id: user.classId } } }, { classes: { none: {} }, level: user.level }] };
  // Không lọc isPublished: trên web mọi khoá đều isPublished=false (01/12/2026) → danh sách "Nộp bài tập nhận xu" ở Tiệm quà
  // luôn trống; trang chủ cũng không lọc (actions/course.ts)
  const rows = await prisma.course.findMany({ where, select: { id: true } });
  return rows.map((r) => r.id);
}
