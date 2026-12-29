/** Sổ lỗi riêng của từng học sinh (chỉ đọc). Dữ liệu là các dòng RedoItem của chính em đó. */
import { prisma } from "@/lib/prisma";
import { attemptLink } from "@/lib/student-app/notify";
import { questionLabel } from "./logic";
import { countBy, countReasons, type CountRow, type GroupRow } from "./reasons";
import { areaOf, type Area } from "./topics";

/** Câu em được xem: đề không giấu đáp án, và bài không bị thầy mở lại để làm tiếp (đang làm dở mà báo đúng / sai là lộ đáp án) */
export const visible = { test: { showAnswers: true }, attempt: { completedAt: { not: null } } } as const;

export interface BookItem {
  itemId: string;
  label: string;
  testTitle: string;
  href: string;
  reason: string | null;
  note: string | null;
  tries: number;
  /** open = còn phải làm lại, done = đã làm lại đúng, noted = gạch nhờ ghi lý do nhầm lẫn */
  state: "open" | "done" | "noted";
  dueAt: Date;
  /** Ngày nộp bài có câu này sai, ngày làm lại đúng */
  wrongAt: Date;
  doneAt: Date | null;
  /** Phần đang học của câu này, để gợi ý đúng lỗi */
  area: Area;
}
export interface ErrorBook { items: BookItem[]; reasons: GroupRow[]; lessons: CountRow[]; unnoted: number }

/** Phần cần lấy thêm của một đề để biết câu thuộc phần học nào */
export const areaSelect = { title: true, lesson: { select: { title: true, chapter: { select: { title: true, course: { select: { title: true } } } } } }, course: { select: { title: true } } } as const;
type AreaSource = { title: string | null; lesson: { title: string; chapter: { title: string; course: { title: string } } } | null; course: { title: string } | null };
export const areaOfTest = (t: AreaSource): Area => areaOf({ test: t.title, lesson: t.lesson?.title, chapter: t.lesson?.chapter.title, course: t.lesson?.chapter.course.title ?? t.course?.title });

/** Tên đề, tên bài học và tên từng câu của các đề */
export async function testNames(testIds: string[]) {
  const tests = testIds.length
    ? await prisma.test.findMany({
        where: { id: { in: testIds } },
        select: { id: true, ...areaSelect, lessonId: true, courseId: true, sections: { orderBy: { position: "asc" }, select: { name: true, questions: { orderBy: { position: "asc" }, select: { id: true } } } } },
      })
    : [];
  const label = new Map<string, string>();
  for (const t of tests) {
    let order = 0;
    for (const s of t.sections) s.questions.forEach((q, i) => label.set(q.id, questionLabel(s.name, i + 1, ++order, t.sections.length)));
  }
  const byId = new Map(tests.map((t) => {
    const title = t.title?.trim() || t.lesson?.title?.trim() || "Bài kiểm tra";
    return [t.id, { id: t.id, lessonId: t.lessonId, courseId: t.courseId, title, lesson: t.lesson?.title?.trim() || title, area: areaOfTest(t) }];
  }));
  return { label, byId };
}

export async function getErrorBook(userId: string): Promise<ErrorBook> {
  const rows = await prisma.redoItem.findMany({
    where: { userId, ...visible },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { id: true, questionId: true, testId: true, attemptId: true, reason: true, note: true, tries: true, doneAt: true, selfClosed: true, dueAt: true, createdAt: true, attempt: { select: { completedAt: true } } },
  });
  const { label, byId } = await testNames([...new Set(rows.map((r) => r.testId))]);
  const items = rows.map((r): BookItem => {
    const t = byId.get(r.testId)!;
    return {
      itemId: r.id, label: label.get(r.questionId) ?? "", testTitle: t.title, href: `${attemptLink({ id: r.attemptId, test: t })}?cau=${r.questionId}`,
      reason: r.reason, note: r.note, tries: r.tries, state: !r.doneAt ? "open" : r.selfClosed ? "noted" : "done", dueAt: r.dueAt, wrongAt: r.attempt.completedAt ?? r.createdAt, doneAt: r.doneAt, area: t.area,
    };
  });
  return {
    items,
    reasons: countReasons(rows.map((r) => r.reason)),
    lessons: countBy(rows.map((r) => byId.get(r.testId)!.lesson)),
    unnoted: rows.filter((r) => !r.reason && !r.doneAt).length,
  };
}

export interface ReviewNote { itemId: string; reason: string | null; note: string | null; tries: number; closed: boolean; area: Area }

/** Ghi chú theo câu cho màn chữa bài của chính em: id câu → ghi chú */
export async function notesForAttempt(userId: string, attemptId: string): Promise<Record<string, ReviewNote>> {
  const rows = await prisma.redoItem.findMany({ where: { userId, attemptId, ...visible }, select: { id: true, questionId: true, reason: true, note: true, tries: true, doneAt: true, test: { select: areaSelect } } });
  return Object.fromEntries(rows.map((r) => [r.questionId, { itemId: r.id, reason: r.reason, note: r.note, tries: r.tries, closed: !!r.doneAt, area: areaOfTest(r.test) }]));
}
