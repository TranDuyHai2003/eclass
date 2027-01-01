import { POINTS, homeworkXuOpen } from "./config";
import { dueStatus, onlineDueDate } from "@/lib/deadline";
import { awardOnce, isEligibleStudent, lockWallet, revokeKey, runPointsSafely } from "./engine";
import { updateWeekStreak } from "./streak";
import type { Tx } from "./engine";
import { checkSubmitQuests, runQuestsSafely } from "@/lib/game/quests";
import { homeworkDueFor } from "./homework";
import { courseCountsForXu, homeworkOnTimeForXu } from "./xu-eligibility";

/**
 * Các điểm gắn vào luồng nộp/chấm bài. Đều chạy SAU khi dữ liệu chính đã lưu, trong giao dịch riêng
 * (runPointsSafely) → lỗi tính điểm không ảnh hưởng việc nộp bài.
 */


const testKey = (testId: string) => `TEST:${testId}`;
const onTimeKey = (testId: string) => `ONTIME:${testId}`;
const scoreKey = (testId: string) => `TESTSCORE:${testId}`;
const breakKey = (testId: string) => `BREAK:${testId}`;
/** BTVN làm online (đề loại HOMEWORK) — +100 xu nộp đúng hạn (cơ chế 26/11, thầy báo học sinh làm bài không có xu 28/11) */
const hwTestKey = (testId: string) => `HWTEST:${testId}`;
const hwPhotoKey = (lessonId: string) => `HW:${lessonId}`;

/** Số xu còn giữ của một khoá (cộng − thu hồi) */
async function keyNet(tx: Tx, userId: string, key: string) {
  const r = await tx.pointLedger.aggregate({ where: { userId, key, currency: "XU" }, _sum: { amount: true } });
  return r._sum.amount ?? 0;
}

/** Mốc "bài mới" (30 ngày) tính từ lúc bài học HOẶC đề được giao, lấy mốc muộn hơn (đề mới gắn vào bài học cũ vẫn là bài mới) */
const assignedAt = (...dates: (Date | null | undefined)[]) => new Date(Math.max(...dates.filter((d): d is Date => !!d).map((d) => d.getTime())));

export function scoreTierPoints(score: number) {
  return POINTS.scoreTiers.find((t) => score >= t.min)?.points ?? 0;
}

/** Đề + hạn hiệu lực của học sinh với đề đó */
async function testWithDue(tx: Tx, testId: string, userId: string) {
  const deadlines = { select: { classId: true, dueDate: true } } as const;
  const [test, me] = await Promise.all([
    tx.test.findUnique({
      where: { id: testId },
      select: { type: true, createdAt: true, dueDate: true, deadlines, lesson: { select: { id: true, hasHomework: true, createdAt: true, homeworkDeadlines: deadlines, chapter: { select: { courseId: true } } } } },
    }),
    tx.user.findUnique({ where: { id: userId }, select: { classId: true } }),
  ]);
  return { info: test, due: test ? onlineDueDate(test, test.lesson?.homeworkDeadlines, me?.classId) : null };
}

/** Thưởng điểm cao + bứt phá (gọi khi điểm bài đã là điểm cuối: nộp bài không có tự luận, hoặc chấm xong tự luận) */
async function awardScoreBonus(
  tx: Tx,
  p: { userId: string; testId: string; attemptId: string; score: number; isFinal: boolean },
) {
  const tier = scoreTierPoints(p.score) * (p.isFinal ? POINTS.finalScoreMultiplier : 1);
  if (tier > 0) {
    await awardOnce(tx, {
      userId: p.userId,
      amount: tier,
      source: "TEST_SCORE",
      key: scoreKey(p.testId),
      refId: p.attemptId,
      reason: `Đạt ${String(p.score).replace(".", ",")} điểm`,
      capped: !p.isFinal,
    });
  }

  // Bứt phá: so với trung bình các bài gần nhất (trước bài này)
  const previous = await tx.studentAttempt.findMany({
    where: { userId: p.userId, completedAt: { not: null }, score: { not: null }, id: { not: p.attemptId } },
    orderBy: { completedAt: "desc" },
    take: POINTS.breakthrough.window,
    select: { score: true },
  });
  if (previous.length >= POINTS.breakthrough.minPrevious) {
    const avg = previous.reduce((s: number, a: { score: number | null }) => s + (a.score ?? 0), 0) / previous.length;
    if (p.score >= avg + POINTS.breakthrough.margin) {
      await awardOnce(tx, {
        userId: p.userId,
        amount: POINTS.breakthrough.points,
        source: "BREAKTHROUGH",
        key: breakKey(p.testId),
        refId: p.attemptId,
        reason: `Cao hơn trung bình ${previous.length} bài gần nhất (${avg.toFixed(1).replace(".", ",")})`,
        capped: true,
      });
    }
  }
}

/**
 * Học sinh nộp bài kiểm tra / bài tập trắc nghiệm / đề thi cuối khoá.
 * `test.dueDate` là hạn CHUNG; hạn riêng của lớp học sinh (TestDeadline) được tra ngay trong giao dịch điểm
 * (review Gemini: mọi truy vấn phụ nằm trong runPointsSafely → lỗi không làm hỏng việc nộp bài). Xem lib/deadline.ts.
 * Có hạn và nộp kịp → +nộp bài +đúng hạn; sau hạn → KHÔNG có xu nào (thầy 01/01/2027); không hạn → chỉ nộp bài.
 */
export async function onTestSubmitted(p: {
  userId: string;
  attemptId: string;
  test: { id: string; dueDate: Date | null; courseId: string | null };
  score: number;
  answeredCount: number;
  questionCount: number;
  hasPendingEssay: boolean;
}) {
  // Nhiệm vụ ẩn chạy SAU (giao dịch riêng) với hạn / giờ nộp đã tính ở đây; không chạy khi bài không được tính điểm
  let ctx: { due: Date | null; now: Date } | null = null;
  await runPointsSafely("onTestSubmitted", async (tx) => {
    if (!(await isEligibleStudent(tx, p.userId))) return;
    // Nộp trắng / làm quá ít câu → không có điểm thưởng
    if (p.questionCount > 0 && p.answeredCount / p.questionCount < POINTS.minAnsweredRatio) return;

    const wallet = await lockWallet(tx, p.userId);
    const now = new Date();
    const isFinal = !!p.test.courseId;
    const { info, due } = isFinal ? { info: null, due: null } : await testWithDue(tx, p.test.id, p.userId);
    const status = dueStatus(due, now);
    const late = status === "late";
    ctx = { due, now };

    if (!late) {
      await awardOnce(tx, {
        userId: p.userId,
        amount: isFinal ? POINTS.finalTestSubmit : POINTS.testSubmit,
        source: isFinal ? "FINAL_TEST" : "TEST_SUBMIT",
        key: testKey(p.test.id),
        refId: p.attemptId,
        reason: isFinal ? "Nộp đề thi cuối khoá" : "Nộp bài",
        capped: !isFinal,
        now,
      });
    }

    // BTVN làm online: lần làm đầu, bài thuộc khoá lớp mình, nộp đúng hạn (chưa đặt hạn → bài giao trong 30 ngày)
    if (!isFinal && POINTS.homeworkSubmit > 0 && homeworkXuOpen(now)) {
      if (info?.type === "HOMEWORK" && info.lesson) {
        const earlier = await tx.studentAttempt.count({ where: { userId: p.userId, testId: p.test.id, completedAt: { not: null }, id: { not: p.attemptId } } });
        if (
          earlier === 0 &&
          homeworkOnTimeForXu(status, assignedAt(info.lesson.createdAt, info.createdAt), now) &&
          // một bài học chỉ +100 nộp BTVN một lần: đã có xu nộp ảnh của bài này → không cộng thêm cho đề online
          !(info.lesson.hasHomework && (await keyNet(tx, p.userId, hwPhotoKey(info.lesson.id))) > 0) &&
          (await courseCountsForXu(tx, p.userId, info.lesson.chapter.courseId))
        ) {
          await awardOnce(tx, {
            userId: p.userId,
            amount: POINTS.homeworkSubmit,
            source: "HOMEWORK_SUBMIT",
            key: hwTestKey(p.test.id),
            refId: p.attemptId,
            reason: status === "on-time" ? "Nộp bài tập về nhà đúng hạn" : "Nộp bài tập về nhà",
            capped: true,
            now,
          });
        }
      }
    }

    if (status === "on-time") {
      await awardOnce(tx, {
        userId: p.userId,
        amount: POINTS.onTimeBonus,
        source: "ON_TIME",
        key: onTimeKey(p.test.id),
        refId: p.attemptId,
        reason: "Nộp đúng hạn",
        capped: true,
        now,
      });
    }

    if (!late && !p.hasPendingEssay) {
      await awardScoreBonus(tx, { userId: p.userId, testId: p.test.id, attemptId: p.attemptId, score: p.score, isFinal });
    }

    await updateWeekStreak(tx, wallet, now);
  });
  const c = ctx as { due: Date | null; now: Date } | null;
  if (c) {
    await runQuestsSafely("onTestSubmitted", p.userId, (tx) =>
      checkSubmitQuests(tx, { userId: p.userId, kind: "test", now: c.now, due: c.due, testId: p.test.id, attemptId: p.attemptId, score: p.hasPendingEssay ? null : p.score }),
    );
  }
}

/** Giáo viên chấm một câu tự luận → nếu đã chấm hết thì thưởng điểm cao theo điểm cuối */
export function onEssayGraded(attemptId: string) {
  return runPointsSafely("onEssayGraded", async (tx) => {
    const attempt = await tx.studentAttempt.findUnique({
      where: { id: attemptId },
      select: { id: true, userId: true, score: true, completedAt: true, testId: true, test: { select: { courseId: true } } },
    });
    if (!attempt?.completedAt || attempt.score === null) return;
    if (!(await isEligibleStudent(tx, attempt.userId))) return;
    // Còn câu tự luận có làm mà chưa chấm → chờ (câu bỏ trống không cần chấm)
    const ungraded = await tx.studentAnswer.count({
      where: { attemptId, isCorrect: null, answerProvided: { not: null }, NOT: { answerProvided: "" } },
    });
    if (ungraded > 0) return;
    // Nộp sau hạn → không có xu điểm cao, kể cả khi thầy chấm xong tự luận về sau
    if (!attempt.test.courseId && dueStatus((await testWithDue(tx, attempt.testId, attempt.userId)).due, attempt.completedAt) === "late") return;

    await lockWallet(tx, attempt.userId);
    await awardScoreBonus(tx, {
      userId: attempt.userId,
      testId: attempt.testId,
      attemptId,
      score: attempt.score,
      isFinal: !!attempt.test.courseId,
    });
  });
}

/** Giáo viên xoá lượt làm → thu hồi điểm của bài đó (học sinh làm lại sẽ được tính lại) */
export function onAttemptDeleted(p: { userId: string; testId: string; teacherId: string }) {
  return runPointsSafely("onAttemptDeleted", async (tx) => {
    await lockWallet(tx, p.userId);
    const reason = "Giáo viên xoá lượt làm bài";
    for (const key of [testKey(p.testId), onTimeKey(p.testId), scoreKey(p.testId), breakKey(p.testId), hwTestKey(p.testId)]) {
      await revokeKey(tx, p.userId, key, reason, p.teacherId);
    }
  });
}

/**
 * Học sinh nộp bài tập về nhà (ảnh) — chỉ LẦN NỘP ĐẦU của mỗi bài được xu.
 * `resubmit`: đã có bài nộp từ trước (kể cả nộp trước khi reset xu 26/11/2026) → nộp lại / sửa bài không cộng xu (thầy yêu cầu).
 */
export async function onHomeworkSubmitted(p: { userId: string; lessonId: string; submissionId: string; resubmit?: boolean }) {
  const now = new Date();
  await runPointsSafely("onHomeworkSubmitted", async (tx) => {
    if (!(await isEligibleStudent(tx, p.userId))) return;
    const wallet = await lockWallet(tx, p.userId);
    // Cơ chế 26/11: chỉ cộng khi nộp TRƯỚC hạn của lớp (chưa đặt hạn → bài giao trong 30 ngày); trễ hạn vẫn tính hoạt động chuỗi tuần
    const due = await homeworkDueFor(tx, p.lessonId, p.userId);
    const lesson = await tx.lesson.findUnique({
      where: { id: p.lessonId },
      select: { createdAt: true, chapter: { select: { courseId: true } }, test: { select: { id: true, type: true, createdAt: true } } },
    });
    const hwTest = lesson?.test?.type === "HOMEWORK" ? lesson.test : null;
    const status = !due ? "none" : now <= due ? "on-time" : "late";
    if (
      homeworkXuOpen(now) &&
      !p.resubmit &&
      lesson &&
      homeworkOnTimeForXu(status, assignedAt(lesson.createdAt, hwTest?.createdAt), now) &&
      // một bài học chỉ +100 nộp BTVN một lần: đã có xu làm đề BTVN online của bài này → nộp ảnh không cộng thêm
      !(hwTest && (await keyNet(tx, p.userId, hwTestKey(hwTest.id))) > 0) &&
      (await courseCountsForXu(tx, p.userId, lesson.chapter.courseId))
    ) {
      await awardOnce(tx, {
        userId: p.userId,
        amount: POINTS.homeworkSubmit,
        source: "HOMEWORK_SUBMIT",
        key: hwPhotoKey(p.lessonId),
        refId: p.submissionId,
        reason: due ? "Nộp bài tập về nhà đúng hạn" : "Nộp bài tập về nhà",
        capped: true,
        now,
      });
    }
    await updateWeekStreak(tx, wallet, now);
  });
  await runQuestsSafely("onHomeworkSubmitted", p.userId, (tx) => checkSubmitQuests(tx, { userId: p.userId, kind: "homework", now }));
}

/** Giáo viên chấm bài tập về nhà: Đạt → cộng; đổi sang Chưa đạt → thu hồi */
export function onHomeworkGraded(p: {
  userId: string;
  lessonId: string;
  submissionId: string;
  status: "SATISFACTORY" | "UNSATISFACTORY";
  teacherId: string;
}) {
  return runPointsSafely("onHomeworkGraded", async (tx) => {
    if (!(await isEligibleStudent(tx, p.userId))) return;
    await lockWallet(tx, p.userId);
    const key = `HWOK:${p.lessonId}`;
    if (p.status === "SATISFACTORY") {
      await awardOnce(tx, {
        userId: p.userId,
        amount: POINTS.homeworkPass,
        source: "HOMEWORK_PASS",
        key,
        refId: p.submissionId,
        reason: "Bài tập về nhà được chấm Đạt",
        capped: true,
      });
    } else {
      await revokeKey(tx, p.userId, key, "Bài tập về nhà chuyển sang Chưa đạt", p.teacherId);
    }
  });
}
