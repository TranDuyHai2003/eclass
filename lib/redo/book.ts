/** Sổ lỗi riêng của từng học sinh (chỉ đọc). Dữ liệu là các dòng RedoItem của chính em đó. */
import { prisma } from "@/lib/prisma";
import type { RedoTest } from "./service";
import { parseSolutionAnchors } from "@/lib/pdf-question-anchors";
import { getCourseGroup } from "@/lib/course-grade";
import { attemptLink } from "@/lib/student-app/notify";
import { cluesFor, twinSelect, type Clue } from "./hints";
import { canRedo, questionLabel, rightText, type GradableQuestion } from "./logic";
import { PREVIEW } from "./preview";
import { fullShelf } from "./notebook";
import { countBy, type CountRow } from "./reasons";
import { asLevel, levelRank } from "./traps";
import { areaOf, type Area } from "./topics";

/** Câu em được xem: đề không giấu đáp án, và bài không bị thầy mở lại để làm tiếp (đang làm dở mà báo đúng / sai là lộ đáp án) */
export const visible = { test: { showAnswers: true }, attempt: { completedAt: { not: null } } } as const;
/**
 * Câu sai em đã tự lưu vào sổ: bấm "Lưu vào sổ" hoặc ghi lý do (thầy chốt 01/01/2027). RedoItem vẫn ghi mọi câu sai lúc nộp bài
 * để màn chữa bài và bảng của thầy dùng, nhưng câu em chưa lưu thì không hiện trong sổ, không đếm, không hẹn, không nhắc.
 */
export const inBook = { notedAt: { not: null } } as const;

export interface BookItem extends Clue {
  /** Câu em tự lưu, không phải câu sai */
  saved?: { attemptId: string; questionId: string };
  /** Các ý của câu, để em trả lời ngay trong sổ */
  subs: { id: string; type: string }[];
  /** Máy chấm được, nên ôn được trong sổ */
  gradable: boolean;
  /** Câu tương tự để em làm thử */
  twin: { type: string; subs: { id: string; type: string }[] } | null;
  /** Em làm đúng mà chưa chắc: lần tới làm câu tương tự, nếu có */
  unsure: boolean;
  /** Em đã cất câu này khỏi sổ */
  putAwayAt: Date | null;
  testId: string;
  chapterId: string;
  chapterTitle: string;
  courseTitle: string;
  itemId: string;
  label: string;
  topic?: string;
  testTitle: string;
  href: string;
  reason: string | null;
  note: string | null;
  tries: number;
  /** open = còn phải làm lại, done = đã làm lại đúng, noted = gạch nhờ ghi lý do nhầm lẫn */
  state: "open" | "done" | "noted" | "saved";
  dueAt: Date;
  /** Ngày nộp bài có câu này sai, ngày làm lại đúng */
  wrongAt: Date;
  notedAt?: Date | null;
  doneAt: Date | null;
  /** Phần đang học của câu này, để gợi ý đúng lỗi */
  area: Area;
  type: string;
}
export interface ErrorBook {
  asOf: Date;
  /** Câu sai em đã lưu */
  items: BookItem[];
  lessons: CountRow[];
  /** Câu em tự lưu (đã bỏ câu trùng với câu sai) */
  saved: BookItem[];
  /** Mục lục: các chương bày trên kệ, đúng thứ tự trên web */
  chapters: BookChapter[];
  /** Bài em nộp gần nhất: của từng chương, và của mọi chương ở mã trống. Sổ trống thì mở bài đó để tìm câu sai */
  latest: Record<string, string>;
}
export interface BookChapter { id: string; title: string; course: string; /** Chưa dạy tới: kệ chỉ ghi số chương */ soon?: boolean }

/** Mục lục các khoá em đang học và các khoá em đã có câu trong sổ, nên kệ đủ quyển cả khi em chưa sai câu nào */
async function outline(userId: string, chapterIds: string[]): Promise<BookChapter[]> {
  const courses = await prisma.course.findMany({
    where: { OR: [{ chapters: { some: { id: { in: chapterIds } } } }, { classes: { some: { users: { some: { id: userId } } } } }, { enrollments: { some: { userId, status: "ACTIVE" } } }] },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { title: true, classes: { select: { grade: true } }, chapters: { orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, title: true, isHidden: true, _count: { select: { lessons: true } } } } },
  });
  const mine = new Set(chapterIds);
  return courses.flatMap((c) => fullShelf(getCourseGroup(c), c.title, c.chapters.filter((x) => !x.isHidden || mine.has(x.id)).map((x) => ({ id: x.id, title: x.title, lessons: x._count.lessons })), mine));
}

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

const bookQuestion = { ...twinSelect, category: true, subCategory: true, hint: { select: { level: true, twin: { select: twinSelect } } } } as const;

/** Câu tương tự em được làm: đề cho xem đáp án, và không nằm trong bài em được giao mà chưa nộp (kẻo lộ đáp án bài đó) */
export async function twinsFor(userId: string, rows: { question: { hint: { twin: { id: string } | null } | null } }[]): Promise<Set<string>> {
  const ids = [...new Set(rows.flatMap((r) => r.question.hint?.twin?.id ?? []))];
  if (!ids.length) return new Set();
  const mine = { classes: { some: { users: { some: { id: userId } } } } };
  const ok = await prisma.question.findMany({
    where: { id: { in: ids }, section: { test: { showAnswers: true, attempts: { none: { userId, completedAt: null } }, OR: [
      { attempts: { some: { userId } } },
      { AND: [{ NOT: { course: mine } }, { NOT: { lesson: { chapter: { course: mine } } } }] },
    ] } } },
    select: { id: true },
  });
  return new Set(ok.map((q) => q.id));
}

/** Bài em nộp gần nhất mà được xem đáp án, theo chương */
async function lastAttempts(userId: string): Promise<Record<string, string>> {
  const rows = await prisma.studentAttempt.findMany({
    where: { userId, completedAt: { not: null }, test: { showAnswers: true } }, orderBy: { completedAt: "desc" }, take: 200,
    select: { id: true, test: { select: { id: true, lessonId: true, courseId: true, lesson: { select: { chapterId: true } } } } },
  });
  const latest: Record<string, string> = {};
  for (const { id, test } of rows) for (const key of ["", test.lesson?.chapterId ?? `loose:${test.courseId ?? "other"}`]) latest[key] ??= attemptLink({ id, test });
  return latest;
}

export async function getErrorBook(userId: string): Promise<ErrorBook> {
  const [rows, kept, latest] = await Promise.all([prisma.redoItem.findMany({
    where: { userId, ...visible, ...inBook },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { id: true, questionId: true, testId: true, attemptId: true, reason: true, note: true, tries: true, notedAt: true, doneAt: true, selfClosed: true, unsure: true, putAwayAt: true, dueAt: true, createdAt: true, question: { select: bookQuestion }, attempt: { select: { completedAt: true } } },
  }), prisma.savedQuestion.findMany({
    where: { userId, ...visible },
    orderBy: { createdAt: "desc" },
    select: { id: true, questionId: true, testId: true, attemptId: true, note: true, createdAt: true, doneAt: true, dueAt: true, unsure: true, putAwayAt: true, question: { select: bookQuestion } },
  }), lastAttempts(userId)]);
  const [{ label, byId }, clue, twinOk] = await Promise.all([testNames([...new Set([...rows, ...kept].map((r) => r.testId))]), cluesFor(rows), twinsFor(userId, [...rows, ...kept])]);
  const work = (r: (typeof rows)[number] | (typeof kept)[number]) => {
    const { subQuestions, hint } = r.question, twin = hint?.twin;
    // Chỉ gửi mã và loại của từng ý, không gửi đáp án về máy em
    const plain = (subs: typeof subQuestions) => subs.map(({ id, type }) => ({ id, type }));
    return { subs: plain(subQuestions), gradable: canRedo(r.question), unsure: r.unsure, putAwayAt: r.putAwayAt, twin: twin && twinOk.has(twin.id) ? { type: twin.type, subs: plain(twin.subQuestions) } : null };
  };
  const chapters = await outline(userId, [...new Set([...byId.values()].map((t) => t.chapterId))].filter((id) => !id.startsWith("loose:")));
  const wrong = new Set(rows.map((r) => r.questionId));
  // Câu em tự lưu kèm ghi chú, sau đó nộp lại sai: ghi chú đi theo câu, không mất
  const oldNote = new Map(kept.map((k) => [k.questionId, k.note]));
  const topicOf = (q: { category: string | null; subCategory: string | null }, t: { lesson: string; title: string }) =>
    q.subCategory?.trim() || q.category?.trim() || (t.lesson !== t.title ? t.lesson.replace(/^Bài\s+\d+\s*[:.–-]?\s*/i, "") : "");
  const items = rows.map((r): BookItem => {
    const t = byId.get(r.testId)!;
    return {
      chapterId: t.chapterId, chapterTitle: t.chapterTitle, courseTitle: t.courseTitle, testId: r.testId, itemId: r.id, topic: topicOf(r.question, t), label: label.get(r.questionId) ?? "", testTitle: t.title, href: `${attemptLink({ id: r.attemptId, test: t })}?cau=${r.questionId}`,
      reason: r.reason, note: r.note ?? oldNote.get(r.questionId) ?? null, tries: r.tries, notedAt: r.notedAt, state: !r.doneAt ? "open" : r.selfClosed ? "noted" : "done", dueAt: r.dueAt, wrongAt: r.attempt.completedAt ?? r.createdAt, doneAt: r.doneAt, area: t.area, type: r.question.type, ...work(r), ...clue(r),
    };
  });
  return {
    asOf: new Date(),
    chapters,
    latest,
    // Câu dễ, trung bình lên trước; cùng mức thì câu mới sai lên trước
    items: items.sort((a, b) => levelRank(a.level) - levelRank(b.level)),
    lessons: countBy(rows.map((r) => byId.get(r.testId)!.lesson)),
    // Nộp lại mà câu đã lưu thành câu sai thì nó nằm ở phần câu sai rồi
    saved: kept.filter((k) => !wrong.has(k.questionId)).map((k): BookItem => {
      const t = byId.get(k.testId)!;
      return {
        chapterId: t.chapterId, chapterTitle: t.chapterTitle, courseTitle: t.courseTitle, testId: k.testId, itemId: SAVED + k.id, topic: topicOf(k.question, t), label: label.get(k.questionId) ?? "", testTitle: t.title, href: `${attemptLink({ id: k.attemptId, test: t })}?cau=${k.questionId}`,
        reason: null, note: k.note, tries: 0, notedAt: null, state: "saved", dueAt: k.dueAt ?? k.createdAt, wrongAt: k.createdAt, doneAt: k.doneAt, area: t.area, type: k.question.type, level: asLevel(k.question.hint?.level), guess: null, ...work(k), saved: { attemptId: k.attemptId, questionId: k.questionId },
      };
    }),
  };
}

export interface ReviewNote extends Clue { itemId: string; /** Em đã lưu câu này vào sổ */ kept: boolean; reason: string | null; note: string | null; tries: number; closed: boolean; area: Area }

/** Thầy bấm "Xem như học sinh": đúng những ô em sẽ thấy ngay sau khi nộp lượt này, dựng tại chỗ, không đọc sổ của em và không ghi gì */
export async function previewNotes(attempt: { id: string; testId: string; answers: { questionId: string; isCorrect: boolean | null }[]; test: { sections: { questions: (GradableQuestion & { id: string })[] }[] } }): Promise<Record<string, ReviewNote>> {
  const right = new Set(attempt.answers.filter((a) => a.isCorrect === true).map((a) => a.questionId));
  const rows = attempt.test.sections.flatMap((s) => s.questions).filter((q) => canRedo(q) && !right.has(q.id)).map((q) => ({ attemptId: attempt.id, questionId: q.id }));
  const [{ byId }, clue] = await Promise.all([testNames([attempt.testId]), cluesFor(rows)]);
  const area = byId.get(attempt.testId)!.area;
  return Object.fromEntries(rows.map((r) => [r.questionId, { itemId: PREVIEW + r.questionId, kept: false, reason: null, note: null, tries: 0, closed: false, area, ...clue(r) }]));
}

/** Ghi chú theo câu cho màn chữa bài của chính em: id câu → ghi chú */
export async function notesForAttempt(userId: string, attemptId: string): Promise<Record<string, ReviewNote>> {
  const rows = await prisma.redoItem.findMany({ where: { userId, attemptId, ...visible }, select: { id: true, questionId: true, attemptId: true, reason: true, note: true, tries: true, notedAt: true, doneAt: true, test: { select: areaSelect } } });
  const [clue, kept] = await Promise.all([cluesFor(rows), prisma.savedQuestion.findMany({ where: { userId, questionId: { in: rows.map((r) => r.questionId) } }, select: { questionId: true, note: true } })]);
  const oldNote = new Map(kept.map((k) => [k.questionId, k.note]));
  return Object.fromEntries(rows.map((r) => [r.questionId, { itemId: r.id, kept: !!r.notedAt || oldNote.has(r.questionId), reason: r.reason, note: r.note ?? oldNote.get(r.questionId) ?? null, tries: r.tries, closed: !!r.doneAt, area: areaOfTest(r.test), ...clue(r) }]));
}

/** Tiền tố mã của câu em tự lưu, để không lẫn với mã câu sai */
export const SAVED = "luu:";
/** Đủ để cắt đúng phần đề của một câu ra khỏi file PDF */
export type QuestionSheet = Pick<RedoTest, "testId" | "pdfUrl" | "solutionPdfUrl" | "anchors" | "sectionIds"> & { questionId: string; /** Đáp án đúng, viết cho em đọc */ right: string };

/** Đề của một câu trong sổ, chỉ lấy khi em bấm mở. `userId` null = thầy đang xem thử sổ của em */
export async function questionSheet(userId: string | null, itemId: string, twin = false): Promise<QuestionSheet | null> {
  const where = { ...(userId ? { userId } : {}), ...visible };
  const sheet = { select: { id: true, pdfUrl: true, explanation: true, solutionAnchors: true, sections: { orderBy: { position: "asc" }, select: { questions: { orderBy: { position: "asc" }, select: { id: true } } } } } } as const;
  const select = { userId: true, questionId: true, test: sheet, question: { select: { ...twinSelect, hint: { select: { twin: { select: { ...twinSelect, section: { select: { test: sheet } } } } } } } } } as const;
  const row = itemId.startsWith(SAVED)
    ? await prisma.savedQuestion.findFirst({ where: { id: itemId.slice(SAVED.length), ...where }, select })
    : await prisma.redoItem.findFirst({ where: { id: itemId, ...where }, select });
  if (!row) return null;
  const other = row.question.hint?.twin;
  if (twin && !(other && (await twinsFor(row.userId, [row])).has(other.id))) return null;
  const { questionId, test } = twin ? { questionId: other!.id, test: other!.section.test } : row;
  const solutionPdfUrl = test.explanation?.trim() || null;
  return { questionId, right: rightText(twin ? other! : row.question), testId: test.id, pdfUrl: test.pdfUrl, solutionPdfUrl, anchors: parseSolutionAnchors(test.solutionAnchors, solutionPdfUrl || test.pdfUrl), sectionIds: test.sections.map((s) => s.questions.map((q) => q.id)) };
}
