import { getVietnamWeekStart } from "@/lib/ranking/history-engine";
import { vnDay } from "@/shared/vn-date";
import { POINTS } from "./config";
import { lessonDue } from "./homework";
import { awardOnce, type Tx, type WalletRow } from "./engine";

/**
 * Chuỗi theo BUỔI (thầy 02/01/2027: "chuỗi là tính theo buổi, ngắt chuỗi thì lửa đóng băng, được hồi sinh 1 lượt").
 * - Một buổi = các bài về nhà cùng ngày hạn (web đặt hạn đúng giờ vào học). Nộp đủ trước hạn: chuỗi +1, nộp sớm thì +1 ngay.
 * - Lỡ một bài: lửa đóng băng, số buổi giữ nguyên. Nộp bù đủ trước hạn của buổi có bài kế tiếp thì lửa cháy lại (buổi lỡ không cộng).
 * - Mỗi chuỗi một lượt hồi sinh. Không nộp bù kịp, hoặc lỡ lần nữa khi đã hết lượt: lửa tắt, chuỗi về 0, chuỗi mới có lượt mới.
 * - Buổi không có bài, bài không đặt hạn: đứng yên. Hôm tới hạn mà lớp báo nghỉ: nộp đủ vẫn +1, chưa nộp cũng không đứt.
 * Tính thẳng từ bài nộp, không lưu lượt ở đâu cả, nên thầy sửa hạn là chuỗi tự đúng lại.
 */
export interface StreakWork {
  due: Date;
  /** Lần nộp đầu tiên, null = chưa nộp */
  submittedAt: Date | null;
}

export interface SessionStreak {
  /** Số buổi đang giữ; lúc đóng băng là số sẽ giữ được nếu hồi sinh */
  count: number;
  best: number;
  /** Bài của buổi sắp tới hạn (lúc đóng băng: của buổi bị lỡ): đã nộp / tổng */
  done: number;
  total: number;
  /** Hạn nộp của buổi đó; lúc đóng băng là hạn nộp bù, null = chưa có buổi nào kế tiếp */
  due: Date | null;
  /** Buổi sắp tới hạn đã nộp đủ */
  lit: boolean;
  frozen: boolean;
  /** Chuỗi này đã dùng lượt hồi sinh */
  revived: boolean;
  /** Số buổi của chuỗi vừa tắt, 0 = chưa từng tắt hoặc đã thắp lại */
  lost: number;
}

/**
 * Bài hạn trước mốc này theo luật tuần cũ: nộp trễ trong tuần vẫn giữ chuỗi, lỡ thì về 0 (chưa có đóng băng). Nhờ vậy em đang có
 * chuỗi không bị mất khi đổi luật. Mốc là thứ Hai đầu tuần ngay sau hôm thầy đổi.
 */
export const SESSION_RULE_FROM = new Date("2027-01-04T00:00:00+07:00");
const WEEK = 7 * 86_400_000;
const limitOf = (due: Date) => (due < SESSION_RULE_FROM ? getVietnamWeekStart(due).getTime() + WEEK - 1 : due.getTime());
/** Hạn 0:00 là hết ngày hôm trước */
const sessionDay = (due: Date) => vnDay(due.getTime() - 1);

/** offDays: ngày lớp báo nghỉ, "YYYY-MM-DD" giờ VN */
export function readStreak<T extends StreakWork>(work: T[], now: Date = new Date(), offDays: ReadonlySet<string> = new Set()) {
  const at = now.getTime();
  const byDay = new Map<string, T[]>();
  for (const w of work) byDay.set(sessionDay(w.due), [...(byDay.get(sessionDay(w.due)) ?? []), w]);
  const sessions = [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, works]) => ({ day, works, end: Math.max(...works.map((w) => limitOf(w.due))), off: offDays.has(day) }));

  let count = 0;
  let best = 0;
  let lost = 0;
  let revived = false;
  let frozen = false;
  let due: Date | null = null;
  let current: T[] = [];
  /** Các buổi chưa tới hạn đã được tính vào chuỗi, để cộng xu mốc */
  let steps: { day: string; count: number }[] = [];
  const out = () => {
    lost = count || lost;
    count = 0;
    revived = false;
    steps = [];
  };
  for (const [i, s] of sessions.entries()) {
    const ahead = s.end >= at;
    if (ahead && current.length === 0) {
      current = s.works;
      due = new Date(Math.max(...s.works.map((w) => w.due.getTime())));
    }
    if (s.works.every((w) => w.submittedAt && w.submittedAt.getTime() <= limitOf(w.due))) {
      count++;
      lost = 0;
      best = Math.max(best, count);
      if (ahead) steps.push({ day: s.day, count });
      continue;
    }
    if (s.off && !ahead) continue;
    // Chưa bài nào lỡ hạn: còn đang chờ em nộp, các buổi sau chưa xét
    if (!s.works.some((w) => (w.submittedAt?.getTime() ?? at) > limitOf(w.due))) break;
    if (count === 0) continue;
    if (revived || s.end < SESSION_RULE_FROM.getTime()) {
      out();
      continue;
    }
    const next = sessions.slice(i + 1).find((x) => !x.off);
    const times = s.works.map((w) => w.submittedAt?.getTime() ?? Infinity);
    if (Math.max(...times) <= (next?.end ?? Number.MAX_VALUE)) {
      revived = true;
      continue;
    }
    if (next && next.end < at) {
      out();
      continue;
    }
    frozen = true;
    current = s.works;
    due = next ? new Date(Math.max(...next.works.map((w) => w.due.getTime()))) : null;
    break;
  }
  const left = current.filter((w) => !w.submittedAt).sort((a, b) => a.due.getTime() - b.due.getTime());
  const total = current.length;
  const streak: SessionStreak = { count, best, done: total - left.length, total, due, lit: !frozen && total > 0 && left.length === 0, frozen, revived, lost };
  return { streak, left, steps };
}

interface LessonWork extends StreakWork {
  lessonId: string;
  title: string;
}

type Db = Pick<Tx, "user" | "lesson" | "sessionOverride">;

async function load(db: Db, userId: string, now: Date) {
  const me = await db.user.findUnique({ where: { id: userId }, select: { classId: true, level: true, createdAt: true } });
  if (!me) return readStreak<LessonWork>([], now);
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
  // Nghỉ mà học bù ngay trong ngày thì vẫn là có buổi
  const changes: { day: string; kind: string }[] =
    me.classId && work.length ? await db.sessionOverride.findMany({ where: { classId: me.classId, day: { in: [...new Set(work.map((w) => sessionDay(w.due)))] } }, select: { day: true, kind: true } }) : [];
  const off = new Set(changes.filter((c) => c.kind === "CANCELLED" && !changes.some((x) => x.day === c.day && x.kind === "EXTRA")).map((c) => c.day));
  return readStreak(work, now, off);
}

export async function getStreak(db: Db, userId: string, now: Date = new Date()): Promise<SessionStreak> {
  return (await load(db, userId, now)).streak;
}

/** Cho trang chủ: chuỗi, kèm những bài còn thiếu của buổi sắp tới hạn (lúc đóng băng: bài phải nộp bù) để em bấm vào đúng bài */
export async function getHomeStreak(db: Db, userId: string, now: Date = new Date()) {
  const { streak, left } = await load(db, userId, now);
  return { streak, left };
}

/** Sau mỗi lần nộp bài: ghi chuỗi vào ví và cộng xu mốc (nếu thầy bật mốc), mỗi buổi một lần */
export async function updateStreak(tx: Tx, wallet: WalletRow, now: Date = new Date()) {
  const { streak, steps } = await load(tx, wallet.userId, now);
  if (wallet.weekStreak !== streak.count || wallet.bestWeekStreak !== streak.best)
    await tx.pointWallet.update({ where: { userId: wallet.userId }, data: { weekStreak: streak.count, bestWeekStreak: streak.best } });
  let bonus = 0;
  for (const { day, count } of steps) {
    const amount = POINTS.streak.milestones[count] ?? (count > 12 && count % 4 === 0 ? POINTS.streak.every4WeeksAfter12 : 0);
    bonus += await awardOnce(tx, { userId: wallet.userId, amount, source: "STREAK", key: `STREAK:${day}`, reason: `Chuỗi ${count} buổi nộp đủ bài` });
  }
  return bonus;
}
