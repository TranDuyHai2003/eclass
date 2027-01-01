/** Câu làm đúng em tự lưu vào sổ, và bìa sổ. Câu sai em lưu thì nằm ở RedoItem (`keepRedo` ở service.ts) */
import { prisma } from "@/lib/prisma";
import { isRedoEnabled, redoClassOpen } from "./config";
import type { Tx } from "@/lib/points/engine";
import { NO_NAME, SKINS, asCovers, coverItem, type CoverInfo } from "./cover";
import { gradeRedo, isComplete, rightText, type RedoAnswer } from "./logic";
import { ownedCovers } from "./shop";
import { hasXu } from "@/lib/points/shop-access";
import { isPointsEnabled } from "@/lib/points/config";
import { NOTE_MAX } from "./reasons";
import { SAVED, inBook, twinsFor, visible } from "./book";
import { twinSelect } from "./hints";
import { reasonOf } from "./reasons";
import { answerRedo, redoCounts } from "./service";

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

/** Thay bìa cho một cuốn trên kệ. `cover` trống = về bìa gốc của chương. Trang chủ dùng bìa em thay gần nhất */
export async function wearCover(db: Tx, userId: string, chapterId: string, cover: string) {
  const old = await db.redoCover.findUnique({ where: { userId }, select: { chapters: true } });
  const chapters = { ...asCovers(old?.chapters), [chapterId]: cover };
  if (!cover) delete chapters[chapterId];
  const data = { chapters, ...(cover ? { color: cover } : {}) };
  await db.redoCover.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return chapters;
}

export type CoverResult = { success: true; covers: Record<string, string> } | { success: false; error: string };
export async function saveCover(userId: string, chapterId: string, color: unknown): Promise<CoverResult> {
  if (!isRedoEnabled()) return { success: false, error: "Sổ đang tạm đóng." };
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, studyClass: { select: { name: true } } } });
  if (u?.role !== "STUDENT" || !redoClassOpen(u.studyClass?.name)) return { success: false, error: "Sổ chưa mở cho lớp của em." };
  const skin = SKINS.find((c) => c.id === color);
  if (color !== "" && !(skin && (await prisma.userItem.count({ where: { userId, itemId: coverItem(skin.id) } })))) return { success: false, error: "Em chưa có bìa này." };
  if (!(await isShelfChapter(prisma, chapterId))) return lost;
  return { success: true, covers: await prisma.$transaction((tx) => wearCover(tx, userId, chapterId, skin?.id ?? "")) };
}

/** Cuốn trên kệ: một chương trên web, hoặc tập bài chưa gắn chương */
export const isShelfChapter = async (db: Tx, id: unknown): Promise<boolean> => typeof id === "string" && (id.startsWith("loose:") ? id.length < 60 : !!(await db.chapter.count({ where: { id } })));

/** Nhãn vở, bìa đã mua và số xu của một em */
export async function coverInfo(userId: string): Promise<CoverInfo> {
  const [u, owned] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true, role: true, studentType: true, xuEnabled: true, studyClass: { select: { name: true } }, redoCover: { select: { chapters: true } }, pointWallet: { select: { balance: true } } } }),
    ownedCovers(userId),
  ]);
  return { name: u?.name?.trim() || NO_NAME, className: u?.studyClass?.name ?? "", covers: asCovers(u?.redoCover?.chapters), owned, xu: isPointsEnabled() && hasXu(u) ? u?.pointWallet?.balance ?? 0 : null };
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

export type Practised = { success: true; correct: boolean; /** Đáp án đúng */ right: string } | { success: false; error: string };

/**
 * Em ôn một câu trong sổ, hoặc làm câu tương tự của nó (`twin`). Câu sai đã tới hẹn thì ghi như lúc làm lại;
 * câu chưa tới hẹn và câu tương tự chỉ chấm, không ghi, để không ai dò đáp án rồi được tính là đã làm lại đúng.
 */
export async function practise(userId: string | null, itemId: string, answer: RedoAnswer, twin = false, now = new Date()): Promise<Practised> {
  if (!isRedoEnabled()) return { success: false, error: "Sổ đang tạm đóng." };
  // `userId` = null: thầy xem thử, chấm mà không ghi
  const mine = { ...(userId ? { userId } : {}), ...visible };
  const question = { select: { ...twinSelect, hint: { select: { twin: { select: twinSelect } } } } } as const;
  const id = itemId.startsWith(SAVED) ? itemId.slice(SAVED.length) : null;
  const kept = id ? await prisma.savedQuestion.findFirst({ where: { id, ...mine }, select: { userId: true, question } }) : null;
  const item = id ? null : await prisma.redoItem.findFirst({ where: { id: itemId, ...mine, ...inBook }, select: { userId: true, question, doneAt: true, dueAt: true } });
  const row = kept ?? item;
  const other = row?.question.hint?.twin;
  if (!row || (twin && !(other && (await twinsFor(row.userId, [row])).has(other.id)))) return lost;
  const q = twin ? other! : row.question;
  if (!isComplete(q, answer)) return { success: false, error: "Em trả lời đủ câu này đã nhé." };
  const correct = gradeRedo(q, answer);
  if (userId && !twin && item && !item.doneAt && item.dueAt <= now) {
    const r = await answerRedo(userId, itemId, answer, now);
    if (!r.success) return r;
  }
  if (userId && !twin && id && correct) await prisma.savedQuestion.updateMany({ where: { id, userId }, data: { doneAt: now } });
  return { success: true, correct, right: rightText(q) };
}

/** "Em chắc rồi": cất câu khỏi sổ, thôi nhắc. `away` = false là lấy lại, câu về đúng trạng thái trước lúc cất */
export async function putAway(userId: string, itemId: string, away: boolean, now = new Date()): Promise<{ success: true } | { success: false; error: string }> {
  if (!isRedoEnabled()) return { success: false, error: "Sổ đang tạm đóng." };
  if (itemId.startsWith(SAVED)) {
    const r = await prisma.savedQuestion.updateMany({ where: { id: itemId.slice(SAVED.length), userId, ...visible }, data: { putAwayAt: away ? now : null } });
    return r.count ? { success: true } : lost;
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RedoItem" WHERE "id" = ${itemId} FOR UPDATE`;
    const i = await tx.redoItem.findFirst({ where: { id: itemId, userId, ...visible, ...inBook }, select: { doneAt: true, selfClosed: true, reason: true, tries: true } });
    if (!i) return lost;
    // Chưa làm lại đúng mà cất thì gạch như câu ghi nhầm lẫn; lấy lại thì mở ra, trừ câu vốn đã gạch nhờ ghi nhầm lẫn
    const reopen = !away && i.selfClosed && !(reasonOf(i.reason)?.group.careless && i.tries === 0);
    await tx.redoItem.update({ where: { id: itemId }, data: away ? { putAwayAt: now, ...(i.doneAt ? {} : { doneAt: now, selfClosed: true }) } : { putAwayAt: null, ...(reopen ? { doneAt: null, selfClosed: false } : {}) } });
    return { success: true } as const;
  });
}
