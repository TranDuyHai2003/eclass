import { getVietnamWeekStart, getWeekCode } from "@/lib/ranking/history-engine";
import { POINTS } from "./config";
import { lessonDue } from "./homework";
import { writeEntry, type Tx, type WalletRow } from "./engine";

/**
 * Chuỗi tuần (thầy chốt 01/01/2027, kiểu chuỗi TikTok): tuần nào nộp ĐỦ mọi bài về nhà tới hạn trong tuần thì chuỗi +1.
 * - Nộp trễ vẫn cứu được chuỗi, miễn là trước hết Chủ Nhật của tuần đó.
 * - Tuần không có bài tới hạn: chuỗi đứng yên, không đứt.
 * - Tuần đang chạy chưa nộp đủ: chưa trừ gì, hết tuần mới tính.
 * Chỉ tính bài về nhà có đặt hạn, thuộc khoá của lớp mình. Tính thẳng từ bài nộp nên thầy sửa hạn là chuỗi tự đúng lại.
 */
export interface StreakWork {
  due: Date;
  /** Lần nộp đầu tiên, null = chưa nộp */
  submittedAt: Date | null;
}

export interface WeekStreak {
  /** Số tuần đang giữ (đã cộng tuần này nếu nộp đủ) */
  weeks: number;
  best: number;
  /** Bài tới hạn trong tuần này: đã nộp / tổng */
  done: number;
  total: number;
  /** Tuần này có bài và đã nộp đủ */
  lit: boolean;
  /** Chuỗi vừa đứt ở tuần có bài gần nhất (số tuần đã mất), 0 = không */
  lost: number;
}

const WEEK = 7 * 86_400_000;

export function countWeekStreak(work: StreakWork[], now: Date = new Date()): WeekStreak {
  const thisWeek = getVietnamWeekStart(now).getTime();
  const weeks = new Map<number, { done: number; total: number }>();
  for (const w of work) {
    const start = getVietnamWeekStart(w.due).getTime();
    if (start > thisWeek) continue;
    const row = weeks.get(start) ?? { done: 0, total: 0 };
    row.total++;
    if (w.submittedAt && w.submittedAt.getTime() < start + WEEK) row.done++;
    weeks.set(start, row);
  }
  let run = 0;
  let best = 0;
  let lost = 0;
  for (const [start, w] of [...weeks].sort((a, b) => a[0] - b[0])) {
    if (w.done === w.total) {
      run++;
      lost = 0;
      best = Math.max(best, run);
    } else if (start < thisWeek) {
      lost = run;
      run = 0;
    }
  }
  const cur = weeks.get(thisWeek) ?? { done: 0, total: 0 };
  return { weeks: run, best, ...cur, lit: cur.total > 0 && cur.done === cur.total, lost };
}

interface LessonWork extends StreakWork {
  lessonId: string;
  title: string;
}

async function streakWork(db: Pick<Tx, "user" | "lesson">, userId: string): Promise<LessonWork[]> {
  const me = await db.user.findUnique({ where: { id: userId }, select: { classId: true, level: true, createdAt: true } });
  if (!me) return [];
  const mine = { where: { classId: me.classId ?? "" }, select: { dueDate: true } };
  const lessons = await db.lesson.findMany({
    where: {
      // Cùng luật với courseCountsForXu: khoá gắn lớp thì đúng lớp mình, khoá không gắn lớp thì đúng trình độ
      chapter: {
        isHidden: false,
        course: { OR: [...(me.classId ? [{ classes: { some: { id: me.classId } } }] : []), { classes: { none: {} }, level: me.level }] },
      },
      OR: [
        ...(me.classId ? [{ homeworkDeadlines: { some: { classId: me.classId } } }, { test: { type: "HOMEWORK" as const, deadlines: { some: { classId: me.classId } } } }] : []),
        { test: { type: "HOMEWORK" as const, dueDate: { not: null } } },
      ],
    },
    select: {
      id: true,
      title: true,
      homeworkDeadlines: mine,
      homeworkSubmissions: { where: { userId }, select: { createdAt: true } },
      test: {
        select: {
          title: true,
          type: true,
          dueDate: true,
          deadlines: mine,
          attempts: { where: { userId, completedAt: { not: null } }, select: { completedAt: true } },
        },
      },
    },
  });
  const work: LessonWork[] = [];
  for (const l of lessons) {
    const due = lessonDue(l);
    // Bài tới hạn trước khi em vào lớp thì không tính
    if (!due || due < me.createdAt) continue;
    const times = [...l.homeworkSubmissions.map((s: { createdAt: Date }) => s.createdAt), ...(l.test?.attempts ?? []).map((a: { completedAt: Date | null }) => a.completedAt!)].map((d) => d.getTime());
    work.push({ lessonId: l.id, title: l.test?.title || l.title, due, submittedAt: times.length ? new Date(Math.min(...times)) : null });
  }
  return work;
}

export async function getWeekStreak(db: Pick<Tx, "user" | "lesson">, userId: string, now: Date = new Date()): Promise<WeekStreak> {
  return countWeekStreak(await streakWork(db, userId), now);
}

/** Cho trang chủ: chuỗi, kèm những bài còn thiếu của tuần này (chưa tới hạn trước, gần hạn nhất trước) để em bấm vào đúng bài */
export async function getHomeStreak(db: Pick<Tx, "user" | "lesson">, userId: string, now: Date = new Date()) {
  const work = await streakWork(db, userId);
  const week = getVietnamWeekStart(now).getTime();
  const left = work
    .filter((w) => !w.submittedAt && getVietnamWeekStart(w.due).getTime() === week)
    .sort((a, b) => Number(a.due < now) - Number(b.due < now) || a.due.getTime() - b.due.getTime());
  return { streak: countWeekStreak(work, now), left };
}

/** Sau mỗi lần nộp bài: tuần vừa đủ thì ghi vào ví và cộng xu mốc (nếu thầy bật mốc), mỗi tuần một lần */
export async function updateWeekStreak(tx: Tx, wallet: WalletRow, now: Date = new Date()) {
  const thisWeek = getWeekCode(now);
  if (wallet.lastStreakWeek === thisWeek) return 0;
  const { lit, weeks, best } = await getWeekStreak(tx, wallet.userId, now);
  if (!lit) return 0;
  await tx.pointWallet.update({ where: { userId: wallet.userId }, data: { weekStreak: weeks, bestWeekStreak: best, lastStreakWeek: thisWeek } });
  const bonus = POINTS.streak.milestones[weeks] ?? (weeks > 12 && weeks % 4 === 0 ? POINTS.streak.every4WeeksAfter12 : 0);
  if (bonus > 0) await writeEntry(tx, { userId: wallet.userId, amount: bonus, source: "STREAK", key: `STREAK:${thisWeek}`, reason: `Chuỗi ${weeks} tuần nộp đủ bài` });
  return bonus;
}
