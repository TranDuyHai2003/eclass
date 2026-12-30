/** Sổ lỗi riêng của từng học sinh (chỉ đọc). Dữ liệu là các dòng RedoItem của chính em đó. */
import { prisma } from "@/lib/prisma";
import { attemptLink } from "@/lib/student-app/notify";
import { cluesFor, type Clue } from "./hints";
import { canRedo, questionLabel, type GradableQuestion } from "./logic";
import { PREVIEW } from "./preview";
import { countBy, type CountRow } from "./reasons";
import { levelRank } from "./traps";
import { areaOf, type Area } from "./topics";

/** Câu em được xem: đề không giấu đáp án, và bài không bị thầy mở lại để làm tiếp (đang làm dở mà báo đúng / sai là lộ đáp án) */
export const visible = { test: { showAnswers: true }, attempt: { completedAt: { not: null } } } as const;

export interface BookItem extends Clue {
  testId: string;
  chapterId: string;
  chapterTitle: string;
  courseTitle: string;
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
  notedAt?: Date | null;
  doneAt: Date | null;
  /** Phần đang học của câu này, để gợi ý đúng lỗi */
  area: Area;
  type: string;
}
export interface ErrorBook { asOf?: Date; items: BookItem[]; lessons: CountRow[] }

/** Phần cần lấy thêm của một đề để biết câu thuộc phần học nào */
export const areaSelect = { title: true, lesson: { select: { title: true, chapter: { select: { id: true, title: true, course: { select: { title: true } } } } } }, course: { select: { title: true } } } as const;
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
    return [t.id, {
      chapterId: t.lesson?.chapter.id ?? `loose:${t.courseId ?? "other"}`,
      chapterTitle: t.lesson?.chapter.title?.trim() || "Bài chưa gắn chương",
      courseTitle: t.lesson?.chapter.course.title || t.course?.title || "",
      id: t.id, lessonId: t.lessonId, courseId: t.courseId, title, lesson: t.lesson?.title?.trim() || title, area: areaOfTest(t) }];
  }));
  return { label, byId };
}

export async function getErrorBook(userId: string): Promise<ErrorBook> {
  const rows = await prisma.redoItem.findMany({
    where: { userId, ...visible },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { id: true, questionId: true, testId: true, attemptId: true, reason: true, note: true, tries: true, notedAt: true, doneAt: true, selfClosed: true, dueAt: true, createdAt: true, question: { select: { type: true } }, attempt: { select: { completedAt: true } } },
  });
  const [{ label, byId }, clue] = await Promise.all([testNames([...new Set(rows.map((r) => r.testId))]), cluesFor(rows)]);
  const items = rows.map((r): BookItem => {
    const t = byId.get(r.testId)!;
    return {
      chapterId: t.chapterId, chapterTitle: t.chapterTitle, courseTitle: t.courseTitle, testId: r.testId, itemId: r.id, label: label.get(r.questionId) ?? "", testTitle: t.title, href: `${attemptLink({ id: r.attemptId, test: t })}?cau=${r.questionId}`,
      reason: r.reason, note: r.note, tries: r.tries, notedAt: r.notedAt, state: !r.doneAt ? "open" : r.selfClosed ? "noted" : "done", dueAt: r.dueAt, wrongAt: r.attempt.completedAt ?? r.createdAt, doneAt: r.doneAt, area: t.area, type: r.question.type, ...clue(r),
    };
  });
  return {
    asOf: new Date(),
    // Câu dễ, trung bình lên trước; cùng mức thì câu mới sai lên trước
    items: items.sort((a, b) => levelRank(a.level) - levelRank(b.level)),
    lessons: countBy(rows.map((r) => byId.get(r.testId)!.lesson)),
  };
}

export interface ReviewNote extends Clue { itemId: string; reason: string | null; note: string | null; tries: number; closed: boolean; area: Area }

/** Thầy bấm "Xem như học sinh": đúng những ô em sẽ thấy ngay sau khi nộp lượt này, dựng tại chỗ, không đọc sổ của em và không ghi gì */
export async function previewNotes(attempt: { id: string; testId: string; answers: { questionId: string; isCorrect: boolean | null }[]; test: { sections: { questions: (GradableQuestion & { id: string })[] }[] } }): Promise<Record<string, ReviewNote>> {
  const right = new Set(attempt.answers.filter((a) => a.isCorrect === true).map((a) => a.questionId));
  const rows = attempt.test.sections.flatMap((s) => s.questions).filter((q) => canRedo(q) && !right.has(q.id)).map((q) => ({ attemptId: attempt.id, questionId: q.id }));
  const [{ byId }, clue] = await Promise.all([testNames([attempt.testId]), cluesFor(rows)]);
  const area = byId.get(attempt.testId)!.area;
  return Object.fromEntries(rows.map((r) => [r.questionId, { itemId: PREVIEW + r.questionId, reason: null, note: null, tries: 0, closed: false, area, ...clue(r) }]));
}

/** Ghi chú theo câu cho màn chữa bài của chính em: id câu → ghi chú */
export async function notesForAttempt(userId: string, attemptId: string): Promise<Record<string, ReviewNote>> {
  const rows = await prisma.redoItem.findMany({ where: { userId, attemptId, ...visible }, select: { id: true, questionId: true, attemptId: true, reason: true, note: true, tries: true, doneAt: true, test: { select: areaSelect } } });
  const clue = await cluesFor(rows);
  return Object.fromEntries(rows.map((r) => [r.questionId, { itemId: r.id, reason: r.reason, note: r.note, tries: r.tries, closed: !!r.doneAt, area: areaOfTest(r.test), ...clue(r) }]));
}
