/** Lời nhắc riêng trước khi em vào làm bài mới: đúng một lỗi của chính em, lấy từ sổ lỗi. */
import { prisma } from "@/lib/prisma";
import { areaOfTest, areaSelect, visible } from "./book";
import { reminderSince } from "./config";
import { required } from "./hints";
import { UNSURE, reasonOf } from "./reasons";

export interface Reminder { label: string; fix: string; count: number; lastAt: Date; /** Lời em tự ghi ở chương này; có thì hiện đúng lời đó thay cho câu nhắc chung */ note?: string }
interface Row { reason: string | null; at: Date; note?: string | null; /** Câu thuộc đúng chương sắp làm */ here?: boolean }

/** Lời em ghi gần nhất ở chính chương sắp làm; lời ghi cho đúng lỗi hay lặp thì đứng trước */
export function ownWords(rows: Row[], topic: string | null): Reminder | null {
  const mine = rows.filter((r) => r.here && r.note).sort((a, b) => b.at.getTime() - a.at.getTime());
  if (!mine.length) return null;
  const best = pickReminder(rows, topic), same = best && mine.find((r) => reasonOf(r.reason)?.label === best.label);
  const r = same ?? mine[0];
  return { label: reasonOf(r.reason)?.label ?? "", fix: "", count: 1, lastAt: r.at, note: r.note! };
}

/** Lỗi lặp nhiều nhất; chưa lỗi nào lặp thì lấy lỗi mới nhất của đúng phần sắp làm, rồi tới lỗi nhầm lẫn mới nhất */
export function pickReminder(rows: Row[], topic: string | null): Reminder | null {
  const seen = new Map<string, { count: number; at: Date; own: boolean }>();
  for (const { reason, at } of rows) {
    const r = reasonOf(reason);
    // Lỗi của chương khác thì không nhắc ở bài này
    if (!r?.fix || r.code === UNSURE || (r.topic && r.topic !== topic)) continue;
    const s = seen.get(r.code);
    seen.set(r.code, { count: (s?.count ?? 0) + 1, at: s && s.at > at ? s.at : at, own: !!r.topic });
  }
  const best = [...seen].filter(([code, s]) => s.count > 1 || s.own || reasonOf(code)!.group.careless)
    .sort(([, a], [, b]) => b.count - a.count || Number(b.own) - Number(a.own) || b.at.getTime() - a.at.getTime())[0];
  if (!best) return null;
  const r = reasonOf(best[0])!;
  return { label: r.label, fix: r.fix, count: best[1].count, lastAt: best[1].at };
}

export async function reminderFor(userId: string, testId: string, now = new Date()): Promise<Reminder | null> {
  const [test, rows] = await Promise.all([
    prisma.test.findUnique({ where: { id: testId }, select: areaSelect }),
    prisma.redoItem.findMany({
      where: { userId, notedAt: { gte: reminderSince(now), lte: now }, AND: [{ OR: [{ reason: { not: null } }, { note: { not: null } }] }, { OR: [{ doneAt: null }, { selfClosed: true }] }], ...visible, ...required },
      select: { reason: true, note: true, createdAt: true, test: { select: { lesson: { select: { chapter: { select: { id: true } } } } } }, attempt: { select: { completedAt: true } } },
    }),
  ]);
  if (!test || !rows.length) return null;
  const chapter = test.lesson?.chapter.id, { topic } = areaOfTest(test);
  const list = rows.map((r) => ({ reason: r.reason, note: r.note, at: r.attempt.completedAt ?? r.createdAt, here: !!chapter && r.test.lesson?.chapter.id === chapter }));
  return ownWords(list, topic) ?? pickReminder(list, topic);
}
