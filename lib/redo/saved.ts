/** Câu em tự lưu vào sổ và bìa sổ. Câu sai đã tự vào sổ (RedoItem) nên ở đây chỉ nhận câu khác */
import { prisma } from "@/lib/prisma";
import { isRedoEnabled, redoClassOpen } from "./config";
import { COVERS, NO_NAME, cleanGoal, coverItem, type CoverInfo } from "./cover";
import { gradeRedo, isComplete, type RedoAnswer } from "./logic";
import { ownedCovers } from "./shop";
import { hasXu } from "@/lib/points/shop-access";
import { isPointsEnabled } from "@/lib/points/config";
import { NOTE_MAX } from "./reasons";
import { visible } from "./book";
import { redoCounts } from "./service";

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
  const cover = COVERS.find((c) => c.id === color) ?? COVERS[0];
  if (cover.price && !(await prisma.userItem.count({ where: { userId, itemId: coverItem(cover.id) } }))) return { success: false, error: "Em chưa có bìa này." };
  const data = { color: cover.id, goal: cleanGoal(goal) };
  await prisma.redoCover.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return { success: true, ...data };
}

/** Nhãn vở, bìa đã mua và số xu của một em */
export async function coverInfo(userId: string): Promise<CoverInfo> {
  const [u, owned] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true, role: true, studentType: true, xuEnabled: true, studyClass: { select: { name: true } }, redoCover: { select: { color: true, goal: true } }, pointWallet: { select: { balance: true } } } }),
    ownedCovers(userId),
  ]);
  return { name: u?.name?.trim() || NO_NAME, className: u?.studyClass?.name ?? "", color: u?.redoCover?.color ?? "", goal: u?.redoCover?.goal ?? null, owned, xu: isPointsEnabled() && hasXu(u) ? u?.pointWallet?.balance ?? 0 : null };
}

/** Cuốn sổ trên trang chủ: số câu và màu bìa */
export interface HomeBook { due: number; fixed: number; total: number; color: string }
/** null = sổ đang tắt hoặc lớp chưa mở */
export async function homeBook(userId: string): Promise<HomeBook | null> {
  if (!isRedoEnabled()) return null;
  const [u, counts] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { studyClass: { select: { name: true } }, redoCover: { select: { color: true } } } }),
    redoCounts(userId),
  ]);
  return redoClassOpen(u?.studyClass?.name) ? { ...counts, color: u?.redoCover?.color ?? "" } : null;
}

export type SavedTry = { success: true; correct: boolean } | { success: false; error: string };

/** Em tự làm lại một câu hay. Đúng thì ghi ngày; sai thì không ghi gì, em thử lại lúc nào cũng được */
export async function trySaved(userId: string, id: string, answer: RedoAnswer, now = new Date()): Promise<SavedTry> {
  if (!isRedoEnabled()) return { success: false, error: "Sổ đang tạm đóng." };
  const row = await prisma.savedQuestion.findFirst({ where: { id, userId, ...visible }, select: { id: true, question: { select: { type: true, points: true, correctAnswer: true, subQuestions: { orderBy: { position: "asc" }, select: { id: true, type: true, correctAnswer: true } } } } } });
  if (!row) return lost;
  if (!isComplete(row.question, answer)) return { success: false, error: "Em trả lời đủ câu này đã nhé." };
  const correct = gradeRedo(row.question, answer);
  if (correct) await prisma.savedQuestion.updateMany({ where: { id: row.id, userId }, data: { doneAt: now } });
  return { success: true, correct };
}
