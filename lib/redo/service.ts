/**
 * Làm lại câu sai (docs/ai-reviews/lam-lai-cau-sai/PLAN.md): em lưu câu sai vào sổ → ba ngày sau câu hiện ra ở /lam-lai.
 * Làm đúng thì gạch, làm sai thì hẹn thêm ba ngày. Không đụng tới điểm bài, sổ xu, StudentAnswer.
 */
import { prisma } from "@/lib/prisma";
import type { Tx } from "@/lib/points/engine";
import { parseSolutionAnchors, type SolutionAnchorsData } from "@/lib/pdf-question-anchors";
import { attemptLink, notifyStudent } from "@/lib/student-app/notify";
import { vnDay } from "@/shared/vn-date";
import { BOOK_PATH, isRedoEnabled, redoClassOpen } from "./config";
import { areaOfTest, areaSelect, inBook, visible } from "./book";
import { askedKey, replyAfterEdit, replyTo } from "./traps";
import { cluesFor, guessNow, optional, required } from "./hints";
import { UNSURE, cleanNote, reasonOf } from "./reasons";
import type { Guess, Level } from "./traps";
import type { Area } from "./topics";
import { answerText, canRedo, gradeRedo, isComplete, nextDue, questionLabel, type RedoAnswer } from "./logic";

/** Chưa làm lại đúng: đang mở, hoặc gạch chỉ nhờ ghi lý do */
const notRedone = { OR: [{ doneAt: null }, { selfClosed: true }] };

/**
 * Ghi các câu sai / bỏ trống của một lượt đã nộp. Câu chưa vào sổ cho tới khi em lưu (`inBook`). Mọi mốc tính từ lúc nộp, gọi lại bao nhiêu lần cũng ra một kết quả:
 * dùng lúc nộp bài, lúc thầy chấm lại, và lúc dò bù buổi tối. Lượt được mở lại rồi nộp lại thì theo bài mới.
 */
export async function syncRedoForAttempt(attemptId: string): Promise<number> {
  const a = await prisma.studentAttempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true, userId: true, testId: true, completedAt: true,
      user: { select: { role: true, isDemo: true, studyClass: { select: { name: true } } } },
      answers: { select: { questionId: true, isCorrect: true } },
      test: { select: { sections: { select: { questions: { select: { id: true, type: true, points: true, correctAnswer: true, subQuestions: { select: { id: true, type: true, correctAnswer: true } } } } } } } },
    },
  });
  if (!a?.completedAt || a.user.role !== "STUDENT" || a.user.isDemo) return 0;
  const at = a.completedAt;
  const right = new Set(a.answers.filter((x) => x.isCorrect === true).map((x) => x.questionId));
  const wrong = a.test.sections.flatMap((s) => s.questions).filter((q) => canRedo(q) && !right.has(q.id)).map((q) => q.id);
  // Nay đã đúng, hoặc câu không còn tính điểm → bỏ. Em nộp lại mà đúng thì câu đã làm lại giữ làm lịch sử;
  // còn cùng một lượt nộp mà nay thành đúng là do thầy sửa đáp án: em chưa từng sai câu này, bỏ luôn
  const drop = prisma.redoItem.deleteMany({ where: { attemptId: a.id, questionId: { notIn: wrong }, OR: [...notRedone.OR, { createdAt: { gte: at } }] } });
  if (!isRedoEnabled() || !redoClassOpen(a.user.studyClass?.name)) { await drop; return 0; }
  const fresh = { createdAt: at, dueAt: nextDue(at) };
  // Câu em đã tự lưu lúc còn đúng, nay nộp lại thành sai: em lưu rồi nên vẫn ở trong sổ
  const saved = await prisma.savedQuestion.findMany({ where: { userId: a.userId, questionId: { in: wrong }, putAwayAt: null }, select: { questionId: true } });
  // Cùng thành công hoặc cùng không: có câu sai mà thiếu dấu thì tổng số em bị hụt, có dấu mà thiếu câu thì không ai dò lại
  const [, , , added] = await prisma.$transaction([
    drop,
    // Câu em đã cất mà nộp lại vẫn sai: không tự quay vào sổ, em muốn thì lưu lại
    prisma.redoItem.updateMany({ where: { attemptId: a.id, questionId: { in: wrong }, createdAt: { lt: at }, putAwayAt: { not: null } }, data: { notedAt: null } }),
    // Nộp lại mà vẫn sai → tính như câu mới sai; câu em đã lưu thì vẫn ở trong sổ, chỉ bỏ lý do của lượt cũ
    prisma.redoItem.updateMany({ where: { attemptId: a.id, questionId: { in: wrong }, createdAt: { lt: at } }, data: { ...fresh, tries: 0, doneAt: null, selfClosed: false, unsure: false, putAwayAt: null, remindedAt: null, reason: null, note: null, asked: null } }),
    prisma.redoItem.createMany({ data: wrong.map((questionId) => ({ userId: a.userId, questionId, testId: a.testId, attemptId: a.id, ...fresh })), skipDuplicates: true }),
    prisma.redoItem.updateMany({ where: { attemptId: a.id, notedAt: null, questionId: { in: saved.map((s) => s.questionId) } }, data: { notedAt: at } }),
    prisma.studentAttempt.update({ where: { id: a.id }, data: { redoAt: at } }),
  ]);
  return added.count;
}

/** Lần ghi lúc nộp lại bị lỗi thì dòng này còn của lượt trước. Ghi bù trước khi em làm gì trên đó, để không trộn hai lượt và dò bù không xoá việc em vừa làm */
async function catchUp(userId: string, itemId: string) {
  const row = await prisma.redoItem.findFirst({ where: { id: itemId, userId, ...visible }, select: { attempt: { select: { id: true, completedAt: true, redoAt: true } } } });
  if (row && row.attempt.redoAt?.getTime() !== row.attempt.completedAt?.getTime()) await syncRedoForAttempt(row.attempt.id);
}

/** Một bài ghi lỗi thì các bài sau vẫn được ghi; bài lỗi còn dấu cũ nên lượt dò bù buổi tối làm lại */
const syncAll = async (attempts: { id: string }[]) => { let n = 0; for (const { id } of attempts) n += await syncRedoForAttempt(id).catch((e) => (console.error("[redo]", id, e), 0)); return n; };
/** Dấu "phải ghi lại": chấm lại không đổi giờ nộp, nên đặt dấu này trước khi ghi để lỡ hỏng giữa chừng vẫn dò ra */
const STALE = new Date(0);

/** Thầy sửa đáp án hoặc điểm rồi chấm lại cả đề: danh sách câu sai theo kết quả mới. Bài nộp từ trước khi có tính năng thì không thêm */
export async function syncRedoForTest(testId: string): Promise<number> {
  await prisma.studentAttempt.updateMany({ where: { testId, completedAt: { not: null }, redoAt: { not: null } }, data: { redoAt: STALE } });
  return syncAll(await prisma.studentAttempt.findMany({ where: { testId, completedAt: { not: null }, OR: [{ redoAt: { not: null } }, { redoItems: { some: {} } }] }, select: { id: true } }));
}

/** Dò bù: bài nộp hai ngày qua, hoặc bài vừa chấm lại, mà ghi câu sai bị lỗi thì ghi lại. Lọc lớp trước, kẻo bài của lớp chưa mở chiếm hết lượt */
export async function healRedo(now = new Date()): Promise<number> {
  if (!isRedoEnabled()) return 0;
  const recent = await prisma.studentAttempt.findMany({
    where: { completedAt: { not: null, lte: now }, OR: [{ completedAt: { gte: new Date(now.getTime() - 2 * 86400_000) } }, { redoAt: STALE }], user: { role: "STUDENT", isDemo: false } },
    select: { id: true, completedAt: true, redoAt: true, user: { select: { studyClass: { select: { name: true } } } } }, orderBy: { completedAt: "desc" },
  });
  return syncAll(recent.filter((a) => redoClassOpen(a.user.studyClass?.name) && a.redoAt?.getTime() !== a.completedAt?.getTime()).slice(0, 200));
}

/** Số câu tới ngày em cần làm lại, không tính câu nâng cao */
export const countRedoDue = (userId: string, now = new Date()): Promise<number> =>
  isRedoEnabled() ? prisma.redoItem.count({ where: { userId, doneAt: null, dueAt: { lte: now }, ...visible, ...inBook, ...required } }) : Promise.resolve(0);

/** Số cho thẻ trang chủ: câu tới ngày làm lại, và câu em làm lại đúng trong bảy ngày qua */
export async function redoCounts(userId: string, now = new Date()): Promise<{ due: number; fixed: number; total: number }> {
  if (!isRedoEnabled()) return { due: 0, fixed: 0, total: 0 };
  // Em chuyển sang lớp chưa mở thì trang sổ cũng đóng, nên không để lối vào
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { studyClass: { select: { name: true } } } });
  if (!redoClassOpen(u?.studyClass?.name)) return { due: 0, fixed: 0, total: 0 };
  const [due, fixed, wrong, kept] = await Promise.all([
    countRedoDue(userId, now),
    prisma.redoItem.count({ where: { userId, doneAt: { gte: new Date(now.getTime() - 7 * 86400_000) }, selfClosed: false, ...visible, ...inBook } }),
    prisma.redoItem.count({ where: { userId, ...visible, ...inBook } }),
    // Câu tự lưu nay đã thành câu sai thì chỉ đếm một lần
    prisma.savedQuestion.count({ where: { userId, ...visible, question: { redoItems: { none: { userId, ...visible, ...inBook } } } } }),
  ]);
  return { due, fixed, total: wrong + kept };
}

export interface RedoQuestion {
  itemId: string;
  questionId: string;
  type: string;
  label: string;
  level: Level;
  tries: number;
  /** Ngày em nộp bài có câu này sai */
  wrongAt: Date;
  reason: string | null;
  note: string | null;
  subs: { id: string; type: string }[];
  /** Màn chữa bài cũ, mở sau khi đã làm lại */
  reviewHref: string;
}
export interface RedoTest {
  testId: string;
  title: string;
  /** Phần đang học, để gợi ý đúng lỗi */
  area: Area;
  pdfUrl: string;
  solutionPdfUrl: string | null;
  /** Mốc câu thầy đã đặt trong file lời giải */
  anchors: SolutionAnchorsData | null;
  /** Mọi câu của đề theo phần, để dò vị trí câu trong PDF */
  sectionIds: string[][];
  questions: RedoQuestion[];
}
export interface RedoDeck {
  tests: RedoTest[];
  /** Lượt này là các câu nâng cao em tự chọn làm thêm */
  extra: boolean;
  /** Câu nâng cao tới ngày, em muốn thì làm */
  extraDue: number;
  /** Câu đang chờ tới ngày */
  waiting: number;
  nextDueAt: Date | null;
}

/** Các câu tới ngày làm lại: câu dễ trước, trong cùng mức gom theo đề. KHÔNG gửi đáp án đúng, lỗi đoán được về máy học sinh. `extra` = làm các câu nâng cao */
export async function getRedoDeck(userId: string, now = new Date(), extra = false): Promise<RedoDeck> {
  const [items, waiting, extraDue] = await Promise.all([
    prisma.redoItem.findMany({
      where: { userId, doneAt: null, dueAt: { lte: now }, ...visible, ...inBook, ...(extra ? optional : required) },
      orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
      select: { id: true, questionId: true, testId: true, attemptId: true, tries: true, reason: true, note: true, createdAt: true, attempt: { select: { completedAt: true } } },
    }),
    prisma.redoItem.aggregate({ where: { userId, doneAt: null, dueAt: { gt: now }, ...visible, ...inBook, ...required }, _count: true, _min: { dueAt: true } }),
    prisma.redoItem.count({ where: { userId, doneAt: null, dueAt: { lte: now }, ...visible, ...inBook, ...optional } }),
  ]);
  const clue = await cluesFor(items);
  const testIds = [...new Set(items.map((i) => i.testId))];
  const tests = testIds.length
    ? await prisma.test.findMany({
        where: { id: { in: testIds } },
        select: {
          id: true, ...areaSelect, pdfUrl: true, explanation: true, solutionAnchors: true, lessonId: true, courseId: true,
          sections: { orderBy: { position: "asc" }, select: { name: true, questions: { orderBy: { position: "asc" }, select: { id: true, type: true, subQuestions: { orderBy: { position: "asc" }, select: { id: true, type: true } } } } } },
        },
      })
    : [];
  const byId = new Map(tests.map((t) => [t.id, t]));
  const out: RedoTest[] = [];
  for (const id of testIds) {
    const t = byId.get(id);
    if (!t) continue;
    const all = t.sections.flatMap((s) => s.questions.map((q) => q.id));
    const mine = new Map(items.filter((i) => i.testId === id).map((i) => [i.questionId, i]));
    const solutionPdfUrl = t.explanation?.trim() || null;
    out.push({
      testId: id,
      title: t.title?.trim() || t.lesson?.title?.trim() || "Bài kiểm tra",
      area: areaOfTest(t),
      pdfUrl: t.pdfUrl,
      solutionPdfUrl,
      anchors: parseSolutionAnchors(t.solutionAnchors, solutionPdfUrl || t.pdfUrl),
      sectionIds: t.sections.map((s) => s.questions.map((q) => q.id)),
      questions: t.sections.flatMap((s) =>
        s.questions.flatMap((q, i) => {
          const item = mine.get(q.id);
          if (!item) return [];
          return [{
            itemId: item.id, questionId: q.id, type: q.type, label: questionLabel(s.name, i + 1, all.indexOf(q.id) + 1, t.sections.length), level: clue(item).level, tries: item.tries, wrongAt: item.attempt.completedAt ?? item.createdAt, reason: item.reason, note: item.note, subs: q.subQuestions,
            reviewHref: attemptLink({ id: item.attemptId, test: { id: t.id, lessonId: t.lessonId, courseId: t.courseId } }),
          }];
        }),
      ),
    });
  }
  return { tests: out, extra, extraDue, waiting: waiting._count, nextDueAt: waiting._min.dueAt };
}

/** `guess` = lỗi ứng với đáp án sai em vừa chọn */
export type RedoResult = { success: true; correct: boolean; nextDueAt: Date | null; guess: Guess | null } | { success: false; error: string };

/** Nộp một câu làm lại. `answer` null = em bấm "Chưa làm được" */
export async function answerRedo(userId: string, itemId: string, answer: RedoAnswer | null, now = new Date()): Promise<RedoResult> {
  if (!isRedoEnabled()) return { success: false, error: "Phần làm lại câu sai đang tạm đóng." };
  await catchUp(userId, itemId);
  const item = await prisma.redoItem.findFirst({
    where: { id: itemId, userId, ...visible, ...inBook },
    select: { id: true, questionId: true, question: { select: { type: true, points: true, correctAnswer: true, subQuestions: { orderBy: { position: "asc" }, select: { id: true, type: true, correctAnswer: true } } } } },
  });
  if (!item) return { success: false, error: "Không tìm thấy câu này. Em tải lại trang nhé." };
  if (answer && !isComplete(item.question, answer)) return { success: false, error: "Em trả lời đủ câu này đã nhé." };
  const correct = !!answer && gradeRedo(item.question, answer);
  const dueAt = nextDue(now);
  const ok = await prisma.$transaction(async (tx) => {
    // Điều kiện nằm trong câu cập nhật: bấm hai lần hoặc mở hai máy chỉ tính một, không dò đáp án được
    const r = await tx.redoItem.updateMany({
      where: { id: item.id, userId, doneAt: null, dueAt: { lte: now }, ...visible, ...inBook },
      data: { tries: { increment: 1 }, unsure: false, ...(correct ? { doneAt: now } : { dueAt, remindedAt: null }) },
    });
    if (r.count !== 1) return false;
    await tx.redoTry.create({ data: { itemId: item.id, answer: answer ? answerText(item.question, answer) : null, correct, createdAt: now } });
    return true;
  });
  if (!ok) return { success: false, error: "Câu này em vừa làm rồi, chưa tới ngày làm lại." };
  const guess = answer && !correct ? await guessNow(item.questionId, answer.value ?? null) : null;
  return { success: true, correct, nextDueAt: correct ? null : dueAt, guess };
}

/** Lần đầu em lưu một câu sai: câu vào sổ từ lúc này, ba ngày sau hẹn làm lại. Câu từng cất mà chưa lưu bao giờ thì mở ra. Gọi sau khi đã khoá dòng */
async function enterBook(tx: Tx, own: { id: string; userId: string } & typeof visible, now: Date) {
  const fresh = { ...own, notedAt: null };
  await tx.redoItem.updateMany({ where: { ...fresh, selfClosed: true }, data: { doneAt: null, selfClosed: false } });
  await tx.redoItem.updateMany({ where: fresh, data: { notedAt: now, putAwayAt: null, remindedAt: null, dueAt: nextDue(now) } });
}

export type KeepResult = { success: true; closed: boolean; nextDueAt: Date | null } | { success: false; error: string };

/** Em bấm "Lưu vào sổ" dưới một câu sai, chưa cần ghi lý do. Bấm lại không đổi gì */
export async function keepRedo(userId: string, itemId: string, now = new Date()): Promise<KeepResult> {
  if (!isRedoEnabled()) return { success: false, error: "Sổ đang tạm đóng." };
  await catchUp(userId, itemId);
  return prisma.$transaction(async (tx): Promise<KeepResult> => {
    await tx.$queryRaw`SELECT "id" FROM "RedoItem" WHERE "id" = ${itemId} FOR UPDATE`;
    const own = { id: itemId, userId, ...visible };
    await enterBook(tx, own, now);
    const item = await tx.redoItem.findFirst({ where: own, select: { doneAt: true, dueAt: true } });
    if (!item) return { success: false, error: "Không tìm thấy câu này. Em tải lại trang nhé." };
    return { success: true, closed: !!item.doneAt, nextDueAt: item.doneAt ? null : item.dueAt };
  });
}

/** `before` = số lần em đã ghi đúng lỗi này ở các bài trước, và lần gần nhất */
export type NoteResult = { success: true; closed: boolean; nextDueAt: Date | null; before: { count: number; lastAt: Date } | null } | { success: false; error: string };

/**
 * Em ghi lý do sai; câu chưa ở trong sổ thì ghi cũng là lưu. Nhầm lẫn mà chưa làm lại lần nào → gạch luôn; chưa vững, hoặc đã làm lại mà vẫn sai → vẫn phải làm lại.
 * Đổi từ nhầm lẫn sang chưa vững thì câu mở lại, hẹn ba ngày.
 */
export async function noteRedo(userId: string, itemId: string, input: { reason: string; note?: string; /** Em đang trả lời gợi ý này (askedKey) */ asked?: string }, now = new Date()): Promise<NoteResult> {
  if (!isRedoEnabled()) return { success: false, error: "Phần làm lại câu sai đang tạm đóng." };
  const reason = reasonOf(input.reason);
  const note = cleanNote(input.note);
  if (!reason) return { success: false, error: "Em chọn một lỗi đã nhé." };
  if (reason.needNote && !note) return { success: false, error: "Em ghi rõ lỗi vào ô bên dưới nhé." };
  await catchUp(userId, itemId);
  if (input.asked !== undefined) {
    // Màn cũ còn mở trong khi em đã nộp lại bài với đáp án khác, hoặc thầy vừa sửa bẫy: không ghi nhầm
    const row = await prisma.redoItem.findFirst({ where: { id: itemId, userId, ...visible }, select: { attemptId: true, questionId: true } });
    const g = row && (await cluesFor([row]))(row).guess;
    if (!g || askedKey(g) !== input.asked) return { success: false, error: "Bài này vừa có thay đổi. Em tải lại trang nhé." };
  }
  return prisma.$transaction(async (tx): Promise<NoteResult> => {
    // Khoá dòng trước: hai máy ghi hai lý do cùng lúc thì lượt sau thắng trọn, không trộn trạng thái với lý do
    await tx.$queryRaw`SELECT "id" FROM "RedoItem" WHERE "id" = ${itemId} FOR UPDATE`;
    const own = { id: itemId, userId, ...visible };
    await enterBook(tx, own, now);
    const before = await tx.redoItem.findFirst({ where: own, select: { asked: true } });
    const data = { reason: reason.code, note, notedAt: now, asked: input.asked ? replyTo(input.asked, reason.code) : replyAfterEdit(before?.asked ?? null, reason.code) };
    // Từng bước có điều kiện trong câu cập nhật, để không đè lên lượt làm lại vừa nộp ở máy khác
    if (reason.group.careless) await tx.redoItem.updateMany({ where: { ...own, doneAt: null, tries: 0 }, data: { doneAt: now, selfClosed: true } });
    else await tx.redoItem.updateMany({ where: { ...own, selfClosed: true }, data: { doneAt: null, selfClosed: false, putAwayAt: null, dueAt: nextDue(now), remindedAt: null } });
    if ((await tx.redoItem.updateMany({ where: own, data })).count !== 1) return { success: false, error: "Không tìm thấy câu này. Em tải lại trang nhé." };
    const item = await tx.redoItem.findUniqueOrThrow({ where: { id: itemId }, select: { doneAt: true, dueAt: true, attemptId: true, questionId: true } });
    // Câu này em từng tự lưu kèm ghi chú: ghi chú mới thay ghi chú cũ, để hai chỗ không lệch nhau
    await tx.savedQuestion.updateMany({ where: { userId, questionId: item.questionId }, data: { note } });
    const old = reason.needNote || reason.code === UNSURE ? [] : await tx.redoItem.findMany({ where: { userId, reason: reason.code, attemptId: { not: item.attemptId } }, select: { createdAt: true, attempt: { select: { completedAt: true } } } });
    const lastAt = old.map((o) => o.attempt.completedAt ?? o.createdAt).sort((a, b) => b.getTime() - a.getTime())[0];
    return { success: true, closed: !!item.doneAt, nextDueAt: item.doneAt ? null : item.dueAt, before: lastAt ? { count: old.length, lastAt } : null };
  });
}

/** Nhắc mỗi em tối đa một lần trong ngày, gộp mọi câu tới ngày. Gọi từ việc nhắc hằng ngày (sau 18:00) */
export async function sendRedoReminders(now = new Date()): Promise<number> {
  if (!isRedoEnabled()) return 0;
  const fresh = await prisma.redoItem.findMany({
    where: { doneAt: null, remindedAt: null, dueAt: { lte: now }, ...visible, ...inBook, ...required, user: { role: "STUDENT", isApproved: true, isDemo: false } },
    select: { userId: true },
    distinct: ["userId"],
  });
  let n = 0;
  for (const { userId } of fresh) {
    const count = await countRedoDue(userId, now);
    if (!count) continue;
    if (await notifyStudent(userId, {
      title: "Thử lại 1 câu cũ",
      message: "Hôm nay em thử lại một câu nhé. Làm xong là có thể nghỉ.",
      // Mở thẳng sổ lỗi: câu tới hẹn nằm ngay đầu trang ("Ôn câu này")
      link: BOOK_PATH,
      dedupeKey: `redo:${vnDay(now)}`,
      now,
    })) n++;
    await prisma.redoItem.updateMany({ where: { userId, doneAt: null, remindedAt: null, dueAt: { lte: now }, ...visible, ...inBook, ...required }, data: { remindedAt: now } });
  }
  return n;
}
