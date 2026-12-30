/** Câu em tự lưu vào sổ và bìa sổ. Câu sai đã tự vào sổ (RedoItem) nên ở đây chỉ nhận câu khác */
import { prisma } from "@/lib/prisma";
import { isRedoEnabled, redoClassOpen } from "./config";
import { COVERS, NO_NAME, cleanGoal } from "./cover";
import { NOTE_MAX } from "./reasons";

export interface SavedMark { note: string | null }
export type SaveResult = { success: true; saved: SavedMark | null } | { success: false; error: string };
/** Một em không lưu quá số này, để sổ vẫn là sổ chọn lọc */
export const SAVED_MAX = 300;
const lost = { success: false as const, error: "Không tìm thấy câu này. Em tải lại trang nhé." };

/** Câu đã lưu trong một lượt làm. null = em không dùng được (lớp chưa mở) nên không hiện nút */
export async function savedForAttempt(userId: string, attemptId: string): Promise<Record<string, SavedMark> | null> {
  const a = await prisma.studentAttempt.findFirst({ where: { id: attemptId, userId }, select: { user: { select: { role: true, isDemo: true, studyClass: { select: { name: true } } } }, test: { select: { sections: { select: { questions: { select: { id: true } } } } } } } });
  if (!a || a.user.role !== "STUDENT" || a.user.isDemo || !redoClassOpen(a.user.studyClass?.name)) return null;
  const rows = await prisma.savedQuestion.findMany({ where: { userId, questionId: { in: a.test.sections.flatMap((s) => s.questions.map((q) => q.id)) } }, select: { questionId: true, note: true } });
  return Object.fromEntries(rows.map((r) => [r.questionId, { note: r.note }]));
}

/** Lưu, sửa lời nhắn, hoặc bỏ lưu (`note` = undefined nghĩa là giữ lời nhắn cũ) */
export async function saveQuestion(userId: string, input: { attemptId: string; questionId: string; keep: boolean; note?: string }): Promise<SaveResult> {
  if (!isRedoEnabled()) return { success: false, error: "Sổ đang tạm đóng." };
  const { attemptId, questionId } = input;
  if (!input.keep) {
    await prisma.savedQuestion.deleteMany({ where: { userId, questionId } });
    return { success: true, saved: null };
  }
  const attempt = await prisma.studentAttempt.findFirst({
    where: { id: attemptId, userId, completedAt: { not: null }, test: { showAnswers: true, sections: { some: { questions: { some: { id: questionId } } } } }, user: { role: "STUDENT", isDemo: false } },
    select: { testId: true, user: { select: { studyClass: { select: { name: true } } } } },
  });
  if (!attempt) return lost;
  if (!redoClassOpen(attempt.user.studyClass?.name)) return { success: false, error: "Sổ chưa mở cho lớp của em." };
  const where = { userId_questionId: { userId, questionId } };
  if (!(await prisma.savedQuestion.findUnique({ where, select: { id: true } })) && (await prisma.savedQuestion.count({ where: { userId } })) >= SAVED_MAX) return { success: false, error: `Sổ giữ tối đa ${SAVED_MAX} câu em tự lưu. Em bỏ bớt câu cũ nhé.` };
  const note = input.note === undefined ? undefined : input.note.trim().slice(0, NOTE_MAX) || null;
  const row = await prisma.savedQuestion.upsert({ where, create: { userId, questionId, testId: attempt.testId, attemptId, note: note ?? null }, update: note === undefined ? {} : { note }, select: { note: true } });
  return { success: true, saved: { note: row.note } };
}

export async function saveCover(userId: string, color: unknown, goal: unknown): Promise<{ success: true; color: string; goal: string | null } | { success: false; error: string }> {
  if (!isRedoEnabled()) return { success: false, error: "Sổ đang tạm đóng." };
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, studyClass: { select: { name: true } } } });
  if (u?.role !== "STUDENT" || !redoClassOpen(u.studyClass?.name)) return { success: false, error: "Sổ chưa mở cho lớp của em." };
  const data = { color: COVERS.find((c) => c.id === color)?.id ?? COVERS[0].id, goal: cleanGoal(goal) };
  await prisma.redoCover.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return { success: true, ...data };
}

/** Nhãn vở của một em */
export async function coverInfo(userId: string): Promise<{ name: string; className: string; color: string; goal: string | null }> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, studyClass: { select: { name: true } }, redoCover: { select: { color: true, goal: true } } } });
  return { name: u?.name?.trim() || NO_NAME, className: u?.studyClass?.name ?? "", color: u?.redoCover?.color ?? "", goal: u?.redoCover?.goal ?? null };
}
