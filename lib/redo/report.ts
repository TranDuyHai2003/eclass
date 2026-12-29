/** Bảng theo dõi "làm lại câu sai" cho thầy (chỉ đọc). */
import { prisma } from "@/lib/prisma";
import { testNames, visible } from "./book";
import { nextDue } from "./logic";
import { countReasons, topDetail, type CountRow, type GroupRow } from "./reasons";

export interface RedoStudentRow { id: string; name: string; due: number; waiting: number; stillWrong: number; done: number; selfClosed: number; topReason: CountRow | null; lastAt: Date | null }
export interface RedoQuestionRow { questionId: string; testTitle: string; label: string; href: string | null; wrong: number; done: number; stillWrong: number; untried: number }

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

export interface RedoReport { students: RedoStudentRow[]; questions: RedoQuestionRow[]; reasons: GroupRow[]; unnoted: number; tests: { id: string; title: string }[]; week: Turnout; before: Turnout }
export async function getRedoReport(classId: string | null, now = new Date(), testId: string | null = null): Promise<RedoReport> {
  const every = await prisma.redoItem.findMany({
    where: { ...visible, user: { role: "STUDENT", isDemo: false, ...(classId ? { classId } : {}) } },
    select: {
      userId: true, questionId: true, testId: true, dueAt: true, tries: true, doneAt: true, reason: true, selfClosed: true, createdAt: true,
      user: { select: { name: true } },
      logs: { orderBy: { createdAt: "desc" }, select: { createdAt: true, correct: true } },
    },
  });
  const items = testId ? every.filter((i) => i.testId === testId) : every;
  // Bài mới có câu sai đứng trước, để thầy chọn nhanh bài tối nay
  const recent = [...new Set([...every].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((i) => i.testId))];
  const { label, byId: testOf } = await testNames(recent);
  const ago = (d: number) => new Date(now.getTime() - d * 86400_000);
  const students = new Map<string, RedoStudentRow>();
  const questions = new Map<string, RedoQuestionRow>();
  for (const i of items) {
    const s = students.get(i.userId) ?? { id: i.userId, name: i.user.name ?? "Chưa có tên", due: 0, waiting: 0, stillWrong: 0, done: 0, selfClosed: 0, topReason: null, lastAt: null };
    students.set(i.userId, s);
    const t = testOf.get(i.testId);
    const q = questions.get(i.questionId) ?? {
      questionId: i.questionId, testTitle: t?.title ?? "Bài kiểm tra", label: label.get(i.questionId) ?? "",
      href: t?.lessonId ? `/teacher/tests/${t.lessonId}/results` : null, wrong: 0, done: 0, stillWrong: 0, untried: 0,
    };
    questions.set(i.questionId, q);
    q.wrong++;
    if (i.selfClosed) s.selfClosed++;
    else if (i.doneAt) { s.done++; q.done++; }
    else {
      if (i.dueAt <= now) s.due++; else s.waiting++;
      if (i.tries > 0) { s.stillWrong++; q.stillWrong++; } else q.untried++;
    }
    const last = i.logs[0]?.createdAt ?? null;
    if (last && (!s.lastAt || last > s.lastAt)) s.lastAt = last;
  }
  for (const s of students.values()) {
    const rows = countReasons(items.filter((i) => i.userId === s.id).map((i) => i.reason));
    const top = topDetail(rows);
    s.topReason = top ?? rows[0] ?? null;
  }
  return {
    tests: recent.slice(0, 6).map((id) => ({ id, title: testOf.get(id)?.title ?? "Bài kiểm tra" })),
    week: turnout(every, ago(7), now),
    before: turnout(every, ago(14), ago(7)),
    reasons: countReasons(items.map((i) => i.reason)),
    unnoted: items.filter((i) => !i.reason && !i.doneAt).length,
    // Em còn nhiều câu tới ngày mà chưa làm lên đầu
    students: [...students.values()].sort((a, b) => b.due - a.due || a.name.localeCompare(b.name, "vi")),
    questions: [...questions.values()].sort((a, b) => b.stillWrong - a.stillWrong || b.wrong - a.wrong || a.label.localeCompare(b.label, "vi")),
  };
}

/** Tên học sinh cho trang sổ lỗi của một em */
export const redoStudent = (id: string) => prisma.user.findFirst({ where: { id, role: "STUDENT" }, select: { id: true, name: true, studyClass: { select: { name: true } } } });
