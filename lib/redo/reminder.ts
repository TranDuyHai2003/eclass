/** Lời nhắc riêng trước khi em vào làm bài mới: đúng một lỗi của chính em, lấy từ sổ lỗi. */
import { prisma } from "@/lib/prisma";
import { areaOfTest, areaSelect, visible } from "./book";
import { reminderSince } from "./config";
import { required } from "./hints";
import { UNSURE, reasonOf } from "./reasons";

export interface Reminder { label: string; fix: string; count: number; lastAt: Date }

/** Lỗi lặp nhiều nhất; chưa lỗi nào lặp thì lấy lỗi mới nhất của đúng phần sắp làm, rồi tới lỗi nhầm lẫn mới nhất */
export function pickReminder(rows: { reason: string | null; at: Date }[], topic: string | null): Reminder | null {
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
      where: { userId, reason: { not: null }, notedAt: { gte: reminderSince(now), lte: now }, OR: [{ doneAt: null }, { selfClosed: true }], ...visible, ...required },
      select: { reason: true, createdAt: true, attempt: { select: { completedAt: true } } },
    }),
  ]);
  return test && rows.length ? pickReminder(rows.map((r) => ({ reason: r.reason, at: r.attempt.completedAt ?? r.createdAt })), areaOfTest(test).topic) : null;
}
