import { prisma } from "@/lib/prisma";
import { POINTS, homeworkXuOpen, isPointsEnabled } from "./config";
import { onlineDueDate } from "@/lib/deadline";
import { awardOnce, isEligibleStudent, lockWallet, type Tx } from "./engine";
import { courseCountsForXu, homeworkOnTimeForXu } from "./xu-eligibility";
import { lessonDue } from "./homework";
import { loadGameConfig } from "@/lib/game/game-config";

type Opts = { dryRun?: boolean };

/**
 * Cộng bù xu "nộp BTVN" khi thầy ĐẶT / GIA HẠN hạn nộp SAU khi học sinh đã nộp.
 *
 * 01/12/2026 thầy báo "hs nộp bài toàn không được cộng xu": 12A nộp bài 1.2 lúc 17h–19h 29/11, khi đó đề chỉ có hạn chung
 * 28/11 (đã qua) → bị tính trễ, 0 xu; 20:29 thầy mới đặt hạn riêng cho lớp tới 30/11. 12B y hệt ngày 30/11.
 * Xu chỉ được xét đúng lúc nộp nên gia hạn không có tác dụng với bài đã nộp.
 *
 * Xét lại theo hạn HIỆN TẠI, tại thời điểm nộp lần đầu, đủ mọi điều kiện như lúc nộp (lib/points/hooks.ts):
 * học sinh hợp lệ, khoá của lớp mình, sau mốc mở xu, làm ≥ 50% số câu, mỗi bài học +100 một lần.
 * CHỈ CỘNG, không bao giờ trừ (rút ngắn hạn không lấy lại xu đã cộng). Cộng rồi thì awardOnce bỏ qua → gọi lại an toàn.
 */
const hwTestKey = (testId: string) => `HWTEST:${testId}`;
const hwPhotoKey = (lessonId: string) => `HW:${lessonId}`;
const assignedAt = (...dates: (Date | null | undefined)[]) => new Date(Math.max(...dates.filter((d): d is Date => !!d).map((d) => d.getTime())));

async function keyNet(tx: Tx, userId: string, key: string) {
  const r = await tx.pointLedger.aggregate({ where: { userId, key, currency: "XU" }, _sum: { amount: true } });
  return r._sum.amount ?? 0;
}

const answered = (a: { answerProvided: string | null; subAnswers: { answerProvided: string | null }[] }) =>
  (a.answerProvided ?? "").trim() !== "" || a.subAnswers.some((s) => (s.answerProvided ?? "").trim() !== "");

/** Đề BTVN làm online: cộng bù cho các học sinh đã nộp lần đầu trước hạn hiện tại. Trả về số học sinh được cộng. */
export async function reconcileHomeworkTestXu(testId: string, opts: Opts = {}): Promise<number> {
  if (!isPointsEnabled() || POINTS.homeworkSubmit <= 0) return 0;
  const test = await prisma.test.findUnique({
    where: { id: testId },
    select: {
      id: true,
      type: true,
      createdAt: true,
      dueDate: true,
      deadlines: { select: { classId: true, dueDate: true } },
      lesson: { select: { id: true, hasHomework: true, createdAt: true, homeworkDeadlines: { select: { classId: true, dueDate: true } }, chapter: { select: { courseId: true } } } },
      sections: { select: { _count: { select: { questions: true } } } },
    },
  });
  if (!test || test.type !== "HOMEWORK" || !test.lesson) return 0;
  const lesson = test.lesson;
  const questionCount = test.sections.reduce((s, x) => s + x._count.questions, 0);

  // Lần nộp đầu của mỗi học sinh chưa có xu của đề này
  const attempts = await prisma.studentAttempt.findMany({
    where: { testId, completedAt: { not: null }, user: { role: "STUDENT" } },
    orderBy: { completedAt: "asc" },
    select: { id: true, userId: true, completedAt: true, user: { select: { classId: true } } },
  });
  const first = new Map<string, (typeof attempts)[number]>();
  for (const a of attempts) if (!first.has(a.userId)) first.set(a.userId, a);

  let awarded = 0;
  for (const a of first.values()) {
    const at = a.completedAt!;
    if (!homeworkXuOpen(at)) continue;
    const due = onlineDueDate(test, lesson.homeworkDeadlines, a.user.classId);
    const status = !due ? "none" : at <= due ? "on-time" : "late";
    if (!homeworkOnTimeForXu(status, assignedAt(lesson.createdAt, test.createdAt), at)) continue;
    const got = await prisma.$transaction(async (tx) => {
      // Khoá ví TRƯỚC khi kiểm: bài nộp ảnh / đề online của chính bạn đó đang ghi cùng lúc không thể cộng trùng +100 (rà soát 01/12)
      if (!opts.dryRun) await lockWallet(tx, a.userId);
      if ((await keyNet(tx, a.userId, hwTestKey(testId))) > 0) return 0;
      if (!(await isEligibleStudent(tx, a.userId))) return 0;
      if (lesson.hasHomework && (await keyNet(tx, a.userId, hwPhotoKey(lesson.id))) > 0) return 0;
      if (questionCount > 0) {
        const answers = await tx.studentAnswer.findMany({ where: { attemptId: a.id }, select: { answerProvided: true, subAnswers: { select: { answerProvided: true } } } });
        if (answers.filter(answered).length / questionCount < POINTS.minAnsweredRatio) return 0;
      }
      if (!(await courseCountsForXu(tx, a.userId, lesson.chapter.courseId))) return 0;
      if (opts.dryRun) return POINTS.homeworkSubmit;
      return awardOnce(tx, {
        userId: a.userId,
        amount: POINTS.homeworkSubmit,
        source: "HOMEWORK_SUBMIT",
        key: hwTestKey(testId),
        refId: a.id,
        reason: "Nộp bài tập về nhà đúng hạn (thầy gia hạn)",
        capped: true,
      });
    }, { timeout: 15000 });
    if (got > 0) awarded++;
  }
  return awarded;
}

/** BTVN nộp ảnh: cộng bù cho các học sinh đã nộp lần đầu trước hạn hiện tại của lớp. */
export async function reconcilePhotoHomeworkXu(lessonId: string, opts: Opts = {}): Promise<number> {
  if (!isPointsEnabled() || POINTS.homeworkSubmit <= 0) return 0;
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      hasHomework: true,
      createdAt: true,
      chapter: { select: { courseId: true } },
      homeworkDeadlines: { select: { classId: true, dueDate: true } },
      test: { select: { id: true, type: true, createdAt: true, dueDate: true, deadlines: { select: { classId: true, dueDate: true } } } },
    },
  });
  if (!lesson?.hasHomework) return 0;
  const hwTest = lesson.test?.type === "HOMEWORK" ? lesson.test : null;
  const subs = await prisma.homeworkSubmission.findMany({
    where: { lessonId, user: { role: "STUDENT" } },
    select: { id: true, userId: true, createdAt: true, user: { select: { classId: true } } },
  });
  let awarded = 0;
  for (const s of subs) {
    const at = s.createdAt; // lần nộp đầu (nộp lại chỉ cập nhật bản ghi)
    if (!homeworkXuOpen(at)) continue;
    const cid = s.user.classId;
    const due = lessonDue({
      homeworkDeadlines: cid ? lesson.homeworkDeadlines.filter((d) => d.classId === cid) : false,
      test: lesson.test ? { ...lesson.test, deadlines: cid ? lesson.test.deadlines.filter((d) => d.classId === cid) : false } : null,
    });
    const status = !due ? "none" : at <= due ? "on-time" : "late";
    if (!homeworkOnTimeForXu(status, assignedAt(lesson.createdAt, hwTest?.createdAt), at)) continue;
    const got = await prisma.$transaction(async (tx) => {
      // Khoá ví TRƯỚC khi kiểm: bài nộp ảnh / đề online của chính bạn đó đang ghi cùng lúc không thể cộng trùng +100 (rà soát 01/12)
      if (!opts.dryRun) await lockWallet(tx, s.userId);
      if ((await keyNet(tx, s.userId, hwPhotoKey(lessonId))) > 0) return 0;
      if (!(await isEligibleStudent(tx, s.userId))) return 0;
      if (hwTest && (await keyNet(tx, s.userId, hwTestKey(hwTest.id))) > 0) return 0;
      if (!(await courseCountsForXu(tx, s.userId, lesson.chapter.courseId))) return 0;
      if (opts.dryRun) return POINTS.homeworkSubmit;
      return awardOnce(tx, {
        userId: s.userId,
        amount: POINTS.homeworkSubmit,
        source: "HOMEWORK_SUBMIT",
        key: hwPhotoKey(lessonId),
        refId: s.id,
        reason: "Nộp bài tập về nhà đúng hạn (thầy gia hạn)",
        capped: true,
      });
    }, { timeout: 15000 });
    if (got > 0) awarded++;
  }
  return awarded;
}

/** Gọi sau khi đổi hạn: lỗi tính xu không làm hỏng việc lưu hạn */
export async function reconcileXuSafely(p: { testId?: string | null; lessonId?: string | null }, opts: Opts = {}): Promise<number> {
  try {
    if (!isPointsEnabled()) return 0;
    await loadGameConfig(); // mức xu admin sửa
    let n = 0;
    if (p.testId) n += await reconcileHomeworkTestXu(p.testId, opts);
    if (p.lessonId) n += await reconcilePhotoHomeworkXu(p.lessonId, opts);
    return n;
  } catch (e) {
    console.error("[points] reconcile sau khi đổi hạn lỗi", e);
    return 0;
  }
}
