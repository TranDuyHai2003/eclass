/** Bảng theo dõi "làm lại câu sai" cho thầy (chỉ đọc). */
import { prisma } from "@/lib/prisma";
import { checkSubQuestionCorrect, parseMathValue } from "@/lib/answer-match";
import { testNames, visible } from "./book";
import { redoClassOpen } from "./config";
import { nextDue } from "./logic";
import { readClues } from "./hints";
import { countReasons, groupByError, topDetail, type CountRow, type GroupCode } from "./reasons";
import { asLevel, askedKey, isOptional, isUrgent, levelRank, pickedText, readReply, type Level } from "./traps";

export interface RedoStudentRow { id: string; name: string; due: number; waiting: number; stillWrong: number; done: number; selfClosed: number; topReason: CountRow | null; lastAt: Date | null }
export interface RedoQuestionRow { questionId: string; testTitle: string; label: string; href: string | null; level: Level; wrong: number; done: number; stillWrong: number; untried: number; /** Số em đã nộp bài này */ took: number; /** Các em trả lời gì, nhiều em lên đầu: số đếm thật. `why` chỉ là gợi ý, `yes` = số em nhận đúng */ picks: Pick[] }
export interface Pick { text: string; count: number; why: string | null; yes: number }
/** Một lỗi của cả lớp và các em đang mắc */
export interface ClassError { code: string; group: GroupCode; label: string; fix: string; count: number; people: { id: string; name: string; count: number }[] }

export const redoClasses = () => prisma.studyClass.findMany({ where: { users: { some: { role: "STUDENT" } } }, select: { id: true, name: true }, orderBy: { name: "asc" } });

/** Trong một khoảng ngày: bao nhiêu em có câu tới ngày, bao nhiêu em thật sự làm lại, bao nhiêu em làm đúng được ít nhất một câu */
export interface Turnout { had: number; tried: number; right: number }
export function turnout(items: { userId: string; createdAt: Date; doneAt: Date | null; logs: { createdAt: Date; correct: boolean }[] }[], from: Date, to: Date): Turnout {
  const had = new Set<string>(), tried = new Set<string>(), right = new Set<string>();
  const inside = (d: Date) => d > from && d <= to;
  for (const i of items) {
    const first = nextDue(i.createdAt);
    if (first < to && (!i.doneAt || i.doneAt >= (first > from ? first : from))) had.add(i.userId);
    for (const l of i.logs) if (inside(l.createdAt)) { had.add(i.userId); tried.add(i.userId); if (l.correct) right.add(i.userId); }
  }
  return { had: had.size, tried: tried.size, right: right.size };
}

/** Bài mới nhất có câu sai: mở bảng là thấy ngay bài sắp chữa */
export const LATEST = "moi-nhat";
interface Wrong { attemptId: string; questionId: string; userId: string; testId: string; createdAt: Date }
/** Mỗi câu sai: em đã trả lời gì; null = bài đang tính là đúng (em nộp lại, hoặc thầy sửa đáp án), chỉ còn là lịch sử. Câu nhiều ý: các ý em làm sai. Số đếm này không cần bẫy, đề nào cũng có */
async function givenAnswers(items: Wrong[]): Promise<Map<string, string[] | null>> {
  const rows = items.length ? await prisma.studentAnswer.findMany({
    where: { attemptId: { in: [...new Set(items.map((i) => i.attemptId))] }, questionId: { in: [...new Set(items.map((i) => i.questionId))] } },
    select: { attemptId: true, questionId: true, isCorrect: true, answerProvided: true, question: { select: { type: true, subQuestions: { orderBy: { position: "asc" }, select: { id: true, type: true, correctAnswer: true } } } }, subAnswers: { select: { subQuestionId: true, answerProvided: true } } },
  }) : [];
  return new Map(rows.map((r) => {
    const { type, subQuestions } = r.question;
    const own = new Map(r.subAnswers.map((s) => [s.subQuestionId, s.answerProvided]));
    const text = type === "MULTIPLE_CHOICE_GROUP"
      ? subQuestions.flatMap((s, i) => (checkSubQuestionCorrect(own.get(s.id), s.correctAnswer, s.type) ? [] : [`${own.get(s.id) ? "sai" : "bỏ trống"} ý ${String.fromCharCode(97 + i)}`]))
      : r.answerProvided?.trim() ? [pickedText(type, r.answerProvided.trim()).replace(/^Em /, "")] : ["bỏ trống"];
    return [`${r.attemptId} ${r.questionId}`, r.isCorrect === true ? null : text];
  }));
}
/**
 * Mỗi đề có bao nhiêu em của lớp đang xem đã nộp, tính từ lúc bật tính năng: "4 em sai" phải đi kèm trên tổng bao nhiêu em.
 * Em đúng hết nộp trước em sai đầu tiên thì không để lại dấu trong bảng câu sai: vẫn tính, trừ khi đề đã có em sai từ trước lúc bật
 * (em sai đó không có trong bảng, nên cộng riêng em đúng hết của lúc đó thì tổng sẽ lệch).
 */
async function sitters(testIds: string[], every: Wrong[], classId: string | null): Promise<Map<string, number>> {
  if (!every.length) return new Map();
  const since = new Date(Math.min(...every.map((i) => i.createdAt.getTime())));
  const rows = await prisma.studentAttempt.findMany({ where: { testId: { in: testIds }, completedAt: { not: null }, user: { role: "STUDENT", isDemo: false, ...(classId ? { classId } : {}) } }, select: { testId: true, userId: true, completedAt: true, user: { select: { studyClass: { select: { name: true } } } }, answers: { where: { isCorrect: false }, take: 1, select: { id: true } }, _count: { select: { answers: true } } } });
  // Lớp chưa bật tính năng thì không có câu sai trong bảng, nên cũng không tính vào tổng số em
  const open = rows.filter((r) => redoClassOpen(r.user.studyClass?.name)).map((r) => ({ ...r, early: r.completedAt! < since, perfect: r._count.answers > 0 && r.answers.length === 0 }));
  const older = new Set(open.filter((r) => r.early && !r.perfect).map((r) => r.testId));
  const people = new Map<string, Set<string>>();
  for (const r of open) if (!r.early || (r.perfect && !older.has(r.testId))) people.set(r.testId, (people.get(r.testId) ?? new Set()).add(r.userId));
  return new Map([...people].map(([id, s]) => [id, s.size]));
}

export interface RedoReport { students: RedoStudentRow[]; questions: RedoQuestionRow[]; /** Đang xem bài nào; null = mọi bài */ testId: string | null; /** Câu dễ, trung bình (hoặc câu chưa gắn mức) từ hai em sai: nên chữa trước */ first: RedoQuestionRow[]; /** Chỉ lỗi các em đã ghi hoặc đã nhận */ errors: ClassError[]; noted: number; /** Câu sai trùng đáp án bẫy (kể cả bẫy web đã thôi hỏi, để tỷ lệ trả lời không tự đẹp lên), số câu em đã trả lời, số câu em nhận đúng */ hit: { asked: number; all: number; yes: number }; unnoted: number; tests: { id: string; title: string }[]; week: Turnout; before: Turnout }
export async function getRedoReport(classId: string | null, now = new Date(), want: string | null = null): Promise<RedoReport> {
  const every = await prisma.redoItem.findMany({
    where: { ...visible, user: { role: "STUDENT", isDemo: false, ...(classId ? { classId } : {}) } },
    select: {
      userId: true, questionId: true, testId: true, attemptId: true, dueAt: true, tries: true, doneAt: true, reason: true, asked: true, selfClosed: true, createdAt: true,
      user: { select: { name: true } },
      question: { select: { type: true, hint: { select: { level: true } } } },
      logs: { orderBy: { createdAt: "desc" }, select: { createdAt: true, correct: true } },
    },
  });
  // Bài mới có câu sai đứng trước, để thầy chọn nhanh bài tối nay
  const recent = [...new Set([...every].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((i) => i.testId))];
  const testId = want === LATEST ? recent[0] ?? null : want;
  const items = testId ? every.filter((i) => i.testId === testId) : every;
  const [{ label, byId: testOf }, { clue, trapped }, given, sat] = await Promise.all([testNames([...new Set([...recent.slice(0, 6), ...items.map((i) => i.testId)])]), readClues(items), givenAnswers(items), sitters([...new Set(items.map((i) => i.testId))], every, classId)]);
  const known = items.map((i) => ({ ...i, ...clue(i), reply: readReply(i.asked), wrongAt: i.createdAt }));
  const ago = (d: number) => new Date(now.getTime() - d * 86400_000);
  const students = new Map<string, RedoStudentRow>();
  const questions = new Map<string, RedoQuestionRow>();
  const picks = new Map<string, Map<string, Pick>>();
  for (const i of known) {
    const s = students.get(i.userId) ?? { id: i.userId, name: i.user.name ?? "Chưa có tên", due: 0, waiting: 0, stillWrong: 0, done: 0, selfClosed: 0, topReason: null, lastAt: null };
    students.set(i.userId, s);
    const last = i.logs[0]?.createdAt ?? null;
    if (last && (!s.lastAt || last > s.lastAt)) s.lastAt = last;
    if (i.selfClosed) s.selfClosed++;
    else if (i.doneAt) s.done++;
    // Câu nâng cao em chưa làm lại thì không tính là còn nợ
    else if (!isOptional(i.level)) { if (i.dueAt <= now) s.due++; else s.waiting++; }
    if (!i.doneAt && i.tries > 0) s.stillWrong++;
    // Bài đang tính là đúng thì không đếm vào "mấy em sai" nữa
    const said = given.get(`${i.attemptId} ${i.questionId}`);
    if (said === null) continue;
    const t = testOf.get(i.testId);
    const q = questions.get(i.questionId) ?? {
      questionId: i.questionId, testTitle: t?.title ?? "Bài kiểm tra", label: label.get(i.questionId) ?? "",
      href: t?.lessonId ? `/teacher/tests/${t.lessonId}/results` : null, level: i.level, took: sat.get(i.testId) ?? 0, picks: [], wrong: 0, done: 0, stillWrong: 0, untried: 0,
    };
    questions.set(i.questionId, q);
    q.wrong++;
    const m = picks.get(i.questionId) ?? new Map<string, Pick>();
    picks.set(i.questionId, m);
    for (const text of i.guess ? [pickedText(i.question.type, i.guess.picked).replace(/^Em /, "")] : said ?? ["bỏ trống"]) {
      // Trả lời ngắn: 0,5 với 0.5 là một
      const key = i.question.type === "SHORT_ANSWER" ? text.replace(/^ghi (.+)$/, (_, v: string) => parseMathValue(v)) : text;
      const p = m.get(key) ?? { text, count: 0, why: i.guess?.why ?? null, yes: 0 };
      p.count++;
      // Bẫy đã sửa mã lỗi thì các em nhận bẫy cũ không phải là nhận bẫy này
      if (i.guess && i.reply?.verdict === "yes" && i.reply.asked === askedKey(i.guess)) p.yes++;
      m.set(key, p);
    }
    if (i.doneAt) { if (!i.selfClosed) q.done++; }
    else if (i.tries > 0) q.stillWrong++;
    else q.untried++;
  }
  for (const s of students.values()) {
    const rows = countReasons(known.filter((i) => i.userId === s.id).map((i) => i.reason));
    const top = topDetail(rows);
    // Một lần thì chưa gọi là hay gặp
    s.topReason = top && top.count > 1 ? top : null;
  }
  for (const q of questions.values()) q.picks = [...(picks.get(q.questionId)?.values() ?? [])].sort((a, b) => b.count - a.count);
  const owed = every.filter((i) => !isOptional(asLevel(i.question.hint?.level)));
  return {
    tests: recent.slice(0, 6).map((id) => ({ id, title: testOf.get(id)?.title ?? "Bài kiểm tra" })),
    week: turnout(owed, ago(7), now),
    before: turnout(owed, ago(14), ago(7)),
    testId,
    first: [...questions.values()].filter((q) => (isUrgent(q.level) || q.level === "") && q.wrong > 1).sort((a, b) => b.wrong - a.wrong || levelRank(a.level) - levelRank(b.level)),
    errors: groupByError(known).map((e): ClassError => {
      const people = new Map<string, { id: string; name: string; count: number }>();
      for (const i of e.items) people.set(i.userId, { id: i.userId, name: i.user.name ?? "Chưa có tên", count: (people.get(i.userId)?.count ?? 0) + 1 });
      return { code: e.code, group: e.group, label: e.label, fix: e.fix, count: e.items.length, people: [...people.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "vi")) };
    }),
    noted: known.filter((i) => i.reason).length,
    unnoted: known.filter((i) => !i.reason && !i.doneAt && !isOptional(i.level)).length,
    hit: {
      asked: known.filter((i) => i.reply || (!isOptional(i.level) && trapped(i))).length,
      all: known.filter((i) => i.reply).length,
      yes: known.filter((i) => i.reply?.verdict === "yes").length,
    },
    // Em còn nhiều câu tới ngày mà chưa làm lên đầu
    students: [...students.values()].sort((a, b) => b.due - a.due || a.name.localeCompare(b.name, "vi")),
    questions: [...questions.values()].sort((a, b) => b.stillWrong - a.stillWrong || b.wrong - a.wrong || a.label.localeCompare(b.label, "vi")),
  };
}

/** Tên học sinh cho trang sổ lỗi của một em */
export const redoStudent = (id: string) => prisma.user.findFirst({ where: { id, role: "STUDENT" }, select: { id: true, name: true, studyClass: { select: { name: true } } } });
