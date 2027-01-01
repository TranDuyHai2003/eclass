/**
 * Luồng thật: nộp bài kiểm tra / tự luận / thi cuối khoá / bài tập về nhà / xoá lượt làm (DB local).
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { HOMEWORK_XU, POINTS } from "@/lib/points/config";
import { onAttemptDeleted, onEssayGraded, onHomeworkGraded, onHomeworkSubmitted, onTestSubmitted, scoreTierPoints } from "@/lib/points/hooks";
import { createFixture, disconnect, withPoints } from "../helpers/fixtures";
import { applyLegacyEarning } from "../helpers/legacy-earning";
import { reconcileHomeworkTestXu, reconcilePhotoHomeworkXu } from "@/lib/points/reconcile";
import { applyTestDeadlines } from "@/lib/test-deadlines";
import { dueStatus } from "@/lib/deadline";
import { homeworkOnTimeForXu } from "@/lib/points/xu-eligibility";

// Cơ chế xu bài kiểm tra / điểm cao… mặc định tắt từ 26/11 — kiểm logic với mức cũ (admin bật lại được)
applyLegacyEarning();

const fx = createFixture();
const P = POINTS;
const tier = scoreTierPoints;
after(async () => {
  await fx.cleanup();
  await disconnect();
});

const soon = () => new Date(Date.now() + 86_400_000);

type T = { id: string; dueDate: Date | null; courseId: string | null };
const submit = (userId: string, t: T, attemptId: string, score: number, extra: Partial<Parameters<typeof onTestSubmitted>[0]> = {}) =>
  onTestSubmitted({ userId, attemptId, test: { id: t.id, dueDate: t.dueDate, courseId: t.courseId }, score, answeredCount: 10, questionCount: 10, hasPendingEssay: false, ...extra });

/** Học sinh + 1 bài đã nộp, trả về số điểm nhận được */
async function scenario(score: number, opts: { dueDate?: Date | null; previous?: number[]; extra?: any; courseId?: string } = {}) {
  const s = await fx.user();
  for (const p of opts.previous ?? []) {
    const pt = await fx.test();
    await fx.attempt(pt.id, s.id, p, new Date(Date.now() - 3600_000));
  }
  const t = await fx.test({ dueDate: opts.dueDate ?? null, courseId: opts.courseId ?? null });
  const a = await fx.attempt(t.id, s.id, score);
  await submit(s.id, t, a.id, score, opts.extra);
  return { s, t, a, got: await fx.balance(s.id) };
}

describe("Nộp bài kiểm tra / bài tập trắc nghiệm", () => {
  test("không có hạn: +nộp bài, cộng thêm theo điểm, KHÔNG có xu đúng hạn", async () => {
    for (const score of [5, 7, 8.5, 10] as const) {
      assert.equal((await scenario(score)).got, P.testSubmit + tier(score), `điểm ${score}`);
    }
  });

  test("sau hạn: không có xu nào, kể cả thưởng điểm cao và bứt phá", async () => {
    assert.equal((await scenario(5, { dueDate: new Date(Date.now() - 86400000) })).got, 0);
    assert.equal((await scenario(9, { previous: [5, 5, 5], dueDate: new Date(Date.now() - 86400000) })).got, 0);
  });

  test("hạn trong tương lai → đúng hạn: +nộp bài +đúng hạn (một lần cho mỗi đề)", async () => {
    const r = await scenario(5, { dueDate: new Date(Date.now() + 86400000) });
    assert.equal(r.got, P.testSubmit + P.onTimeBonus);
    const rows = await prisma.pointLedger.findMany({ where: { userId: r.s.id }, select: { source: true, amount: true } });
    assert.deepEqual(rows.map((x) => [x.source, x.amount]).sort(), [["ON_TIME", P.onTimeBonus], ["TEST_SUBMIT", P.testSubmit]]);
    await submit(r.s.id, r.t, r.a.id, 5);
    assert.equal(await fx.balance(r.s.id), P.testSubmit + P.onTimeBonus, "nộp lại không cộng đúng hạn lần 2");
  });

  test("hạn riêng theo lớp được tra trong giao dịch điểm: lớp có hạn tương lai → đúng hạn dù hạn chung đã qua; lớp khác dùng hạn chung", async () => {
    const cls = await fx.cls();
    const inClass = await fx.user({ classId: cls.id });
    const other = await fx.user();
    const t = await fx.test({ dueDate: new Date(Date.now() - 86400000) });
    await prisma.testDeadline.create({ data: { testId: t.id, classId: cls.id, dueDate: new Date(Date.now() + 86400000) } });
    const a1 = await fx.attempt(t.id, inClass.id, 5);
    await submit(inClass.id, t, a1.id, 5);
    assert.equal(await fx.balance(inClass.id), P.testSubmit + P.onTimeBonus, "lớp có hạn riêng còn hạn → đúng hạn");
    const a2 = await fx.attempt(t.id, other.id, 5);
    await submit(other.id, t, a2.id, 5);
    assert.equal(await fx.balance(other.id), 0, "không thuộc lớp → hạn chung đã qua → sau hạn");
  });

  test("xu đúng hạn tính vào giới hạn ngày", async () => {
    await withPoints({ dailyAutoCap: P.testSubmit + 10 }, async () => {
      const r = await scenario(5, { dueDate: new Date(Date.now() + 86400000) });
      assert.equal(r.got, P.testSubmit + 10);
    });
  });

  test("làm dưới một nửa số câu → không xu nào; đúng một nửa → có xu", async () => {
    assert.equal((await scenario(9, { extra: { answeredCount: 4 } })).got, 0);
    assert.equal((await scenario(5, { extra: { answeredCount: 5 } })).got, P.testSubmit);
  });

  test("đề 0 câu (lỗi cấu trúc) không chia cho 0", async () => {
    assert.equal((await scenario(5, { extra: { answeredCount: 0, questionCount: 0 } })).got, P.testSubmit);
  });

  test("nộp lại cùng bài (mở lại bài) không cộng lần nữa", async () => {
    const { s, t, a, got } = await scenario(9);
    await submit(s.id, t, a.id, 10);
    assert.equal(await fx.balance(s.id), got);
  });

  test("học sinh chưa duyệt / demo / giáo viên không nhận xu", async () => {
    for (const opts of [{ isApproved: false }, { isDemo: true }, { role: "TEACHER" as const }]) {
      const u = await fx.user(opts);
      const t = await fx.test();
      const a = await fx.attempt(t.id, u.id, 10);
      await submit(u.id, t, a.id, 10);
      assert.equal(await fx.balance(u.id), 0, JSON.stringify(opts));
    }
  });
});

describe("Bứt phá", () => {
  const base9 = P.testSubmit + tier(9);
  test("cần ít nhất 3 bài trước", async () => {
    assert.equal((await scenario(9, { previous: [5, 5] })).got, base9, "2 bài trước → không bứt phá");
    assert.equal((await scenario(9, { previous: [5, 5, 5] })).got, base9 + P.breakthrough.points, "3 bài trước TB 5 → bứt phá");
  });

  test("ngưỡng: cao hơn trung bình ít nhất 1,5", async () => {
    assert.equal((await scenario(7.4, { previous: [6, 6, 6] })).got, P.testSubmit + tier(7.4), "7,4 < 7,5 → không");
    assert.equal((await scenario(7.5, { previous: [6, 6, 6] })).got, P.testSubmit + tier(7.5) + P.breakthrough.points, "7,5 → có");
  });

  test("chỉ so với 5 bài gần nhất", async () => {
    // 5 bài gần nhất toàn 9 (bài cũ hơn điểm 0 không tính) → 10 không phải bứt phá
    const s = await fx.user();
    const old = await fx.test();
    await fx.attempt(old.id, s.id, 0, new Date(Date.now() - 10 * 86400000));
    for (let i = 0; i < 5; i++) await fx.attempt((await fx.test()).id, s.id, 9, new Date(Date.now() - (i + 1) * 3600_000));
    const t = await fx.test();
    const a = await fx.attempt(t.id, s.id, 10);
    await submit(s.id, t, a.id, 10);
    assert.equal(await fx.balance(s.id), P.testSubmit + tier(10));
  });
});

describe("Bài có câu tự luận", () => {
  async function essaySetup(answers: (string | null)[]) {
    const s = await fx.user();
    const t = await fx.test();
    const section = await prisma.testSection.create({
      data: { testId: t.id, name: "TL", questions: { create: answers.map((_, i) => ({ type: "ESSAY" as const, points: 1, position: i })) } },
      include: { questions: true },
    });
    const a = await fx.attempt(t.id, s.id, 8.5);
    const rows = [];
    for (let i = 0; i < answers.length; i++) {
      rows.push(await prisma.studentAnswer.create({ data: { attemptId: a.id, questionId: section.questions[i].id, answerProvided: answers[i], isCorrect: null } }));
    }
    return { s, t, a, rows };
  }

  test("chờ chấm: chỉ xu nộp bài; chấm xong hết mới thưởng điểm cao (một lần)", async () => {
    const { s, t, a, rows } = await essaySetup(["bài 1", "bài 2"]);
    await submit(s.id, t, a.id, 8.5, { hasPendingEssay: true });
    assert.equal(await fx.balance(s.id), P.testSubmit);
    await prisma.studentAnswer.update({ where: { id: rows[0].id }, data: { isCorrect: true } });
    await onEssayGraded(a.id);
    assert.equal(await fx.balance(s.id), P.testSubmit, "còn 1 câu chưa chấm");
    await prisma.studentAnswer.update({ where: { id: rows[1].id }, data: { isCorrect: false } });
    await onEssayGraded(a.id);
    assert.equal(await fx.balance(s.id), P.testSubmit + tier(8.5), "8,5 điểm → thưởng");
    await onEssayGraded(a.id);
    assert.equal(await fx.balance(s.id), P.testSubmit + tier(8.5), "chấm lại không cộng thêm");
  });

  test("câu tự luận bỏ trống không chặn thưởng điểm cao", async () => {
    const { s, t, a, rows } = await essaySetup(["bài làm", "", null]);
    await submit(s.id, t, a.id, 8.5, { hasPendingEssay: true });
    await prisma.studentAnswer.update({ where: { id: rows[0].id }, data: { isCorrect: true } });
    await onEssayGraded(a.id);
    assert.equal(await fx.balance(s.id), P.testSubmit + tier(8.5), "2 câu trống không cần chấm");
  });

  test("lượt làm chưa nộp (bị mở lại) → chưa thưởng", async () => {
    const { s, a, rows } = await essaySetup(["x"]);
    await prisma.studentAnswer.update({ where: { id: rows[0].id }, data: { isCorrect: true } });
    await prisma.studentAttempt.update({ where: { id: a.id }, data: { completedAt: null } });
    await onEssayGraded(a.id);
    assert.equal(await fx.balance(s.id), 0);
  });
});

describe("Đề thi cuối khoá", () => {
  test("nộp bài riêng, thưởng điểm cao ×2, không tính vào giới hạn ngày, không có đúng hạn", async (t) => {
    const course = await prisma.course.findFirst({ where: { finalTest: null }, select: { id: true } });
    if (!course) return t.skip("DB local không có khoá học chưa có đề cuối khoá");
    await withPoints({ dailyAutoCap: 0 }, async () => {
      const r = await scenario(10, { courseId: course.id, dueDate: new Date(Date.now() + 86400000) });
      assert.equal(r.got, P.finalTestSubmit + tier(10) * P.finalScoreMultiplier);
    });
  });
});

describe("Xoá lượt làm bài", () => {
  test("thu hồi đủ (nộp + đúng hạn + điểm cao + bứt phá); xoá lần 2 không trừ thêm; làm lại được cộng lại", async () => {
    const { s, t, a, got } = await scenario(10, { previous: [5, 5, 5], dueDate: new Date(Date.now() + 86400000) });
    assert.equal(got, P.testSubmit + P.onTimeBonus + tier(10) + P.breakthrough.points);
    await onAttemptDeleted({ userId: s.id, testId: t.id, teacherId: s.id });
    assert.equal(await fx.balance(s.id), 0, "thu hồi cả xu đúng hạn (review Gemini)");
    assert.equal((await fx.wallet(s.id))!.lifetimeEarned, 0, "tổng đã kiếm cũng về 0");
    await onAttemptDeleted({ userId: s.id, testId: t.id, teacherId: s.id });
    assert.equal(await fx.balance(s.id), 0);
    await submit(s.id, t, a.id, 10);
    assert.ok((await fx.balance(s.id)) >= P.testSubmit + P.onTimeBonus + tier(10));
    assert.equal(await fx.balance(s.id), await fx.ledgerSum(s.id));
  });

  test("học sinh chưa từng có xu → không lỗi, không âm", async () => {
    const s = await fx.user();
    const t = await fx.test();
    await onAttemptDeleted({ userId: s.id, testId: t.id, teacherId: s.id });
    assert.equal(await fx.balance(s.id), 0);
  });
});

describe("Bài tập về nhà", () => {
  test("nộp lại bài đã có từ trước (resubmit — kể cả bài cũ nộp trước khi reset xu) không cộng xu; lần nộp đầu mới cộng", async () => {
    const cls = await fx.cls();
    const s = await fx.user({ classId: cls.id });
    const old = await fx.homeworkLesson({ classIds: [cls.id] });
    await onHomeworkSubmitted({ userId: s.id, lessonId: old.id, submissionId: "x", resubmit: true });
    assert.equal(await fx.balance(s.id), 0, "bài cũ nộp lại không được xu");
    const fresh = await fx.homeworkLesson({ classIds: [cls.id] });
    await onHomeworkSubmitted({ userId: s.id, lessonId: fresh.id, submissionId: "y" });
    assert.equal(await fx.balance(s.id), P.homeworkSubmit, "lần nộp đầu được xu");
  });

  test("bài nộp ảnh: khoá của lớp khác / bài cũ hơn 30 ngày chưa đặt hạn → không xu", async () => {
    const [mine, other] = await Promise.all([fx.cls(), fx.cls()]);
    const s = await fx.user({ classId: mine.id });
    const otherLesson = await fx.homeworkLesson({ classIds: [other.id] });
    await onHomeworkSubmitted({ userId: s.id, lessonId: otherLesson.id, submissionId: "x" });
    assert.equal(await fx.balance(s.id), 0, "khoá lớp khác");
    const oldLesson = await fx.homeworkLesson({ classIds: [mine.id], createdAt: new Date(Date.now() - 40 * 86_400_000) });
    await onHomeworkSubmitted({ userId: s.id, lessonId: oldLesson.id, submissionId: "x" });
    assert.equal(await fx.balance(s.id), 0, "bài cũ chưa đặt hạn");
  });
  test("nộp (nộp lại không cộng), Đạt cộng, Chưa đạt thu hồi, Đạt lại cộng", async () => {
    const cls = await fx.cls();
    const s = await fx.user({ classId: cls.id });
    const lessonId = (await fx.homeworkLesson({ classIds: [cls.id] })).id;
    await onHomeworkSubmitted({ userId: s.id, lessonId, submissionId: "x" });
    await onHomeworkSubmitted({ userId: s.id, lessonId, submissionId: "x" });
    assert.equal(await fx.balance(s.id), P.homeworkSubmit);
    const grade = (status: "SATISFACTORY" | "UNSATISFACTORY") => onHomeworkGraded({ userId: s.id, lessonId, submissionId: "x", status, teacherId: s.id });
    await grade("SATISFACTORY");
    await grade("SATISFACTORY");
    assert.equal(await fx.balance(s.id), P.homeworkSubmit + P.homeworkPass, "chấm Đạt 2 lần chỉ cộng 1");
    await grade("UNSATISFACTORY");
    assert.equal(await fx.balance(s.id), P.homeworkSubmit);
    await grade("UNSATISFACTORY");
    assert.equal(await fx.balance(s.id), P.homeworkSubmit, "chấm Chưa đạt 2 lần không trừ thêm");
    await grade("SATISFACTORY");
    assert.equal(await fx.balance(s.id), P.homeworkSubmit + P.homeworkPass);
  });

  test("chấm Chưa đạt khi chưa từng Đạt → không trừ", async () => {
    const s = await fx.user();
    await onHomeworkGraded({ userId: s.id, lessonId: "L", submissionId: "x", status: "UNSATISFACTORY", teacherId: s.id });
    assert.equal(await fx.balance(s.id), 0);
  });
});

describe("BTVN làm online (đề loại HOMEWORK) — +100 xu (thầy báo 28/11: học sinh làm bài không có xu)", () => {
  const DAY = 86_400_000;
  const run = async (opts: Parameters<typeof fx.homeworkTest>[0] & { classed?: boolean; otherClass?: boolean } = {}) => {
    const [mine, other] = await Promise.all([fx.cls(), fx.cls()]);
    const s = await fx.user({ classId: opts.classed === false ? null : mine.id });
    const { test: t } = await fx.homeworkTest({ ...opts, classIds: [opts.otherClass ? other.id : mine.id] });
    return { s, t, mine };
  };
  // File này chạy với mức xu cũ (nộp bài / điểm cao…) → chỉ đếm xu "nộp BTVN"
  const hw = async (userId: string) => (await prisma.pointLedger.aggregate({ where: { userId, key: { startsWith: "HWTEST:" } }, _sum: { amount: true } }))._sum.amount ?? 0; // tính cả dòng thu hồi cùng khoá
  const doTest = async (userId: string, t: { id: string; dueDate: Date | null; courseId: string | null }, answered = 10) => {
    const at = await fx.attempt(t.id, userId, 8);
    await onTestSubmitted({ userId, attemptId: at.id, test: { id: t.id, dueDate: t.dueDate, courseId: t.courseId }, score: 8, answeredCount: answered, questionCount: 10, hasPendingEssay: false });
  };

  test("bài mới chưa đặt hạn → +100 lần làm đầu; làm lại không cộng thêm", async () => {
    const { s, t } = await run();
    await doTest(s.id, t);
    assert.equal(await hw(s.id), P.homeworkSubmit);
    await doTest(s.id, t);
    assert.equal(await hw(s.id), P.homeworkSubmit, "làm lại không cộng");
    const row = await prisma.pointLedger.findFirst({ where: { userId: s.id, source: "HOMEWORK_SUBMIT" } });
    assert.equal(row?.key, `HWTEST:${t.id}`);
  });

  test("hạn còn → +100; hạn đã qua → 0; bài cũ (>30 ngày) có hạn còn → +100, không hạn → 0", async () => {
    const a = await run({ dueDate: new Date(Date.now() + DAY) });
    await doTest(a.s.id, a.t);
    assert.equal(await hw(a.s.id), P.homeworkSubmit);
    const b = await run({ dueDate: new Date(Date.now() - DAY) });
    await doTest(b.s.id, b.t);
    assert.equal(await hw(b.s.id), 0, "trễ hạn");
    const c = await run({ createdAt: new Date(Date.now() - 40 * DAY), dueDate: new Date(Date.now() + DAY) });
    await doTest(c.s.id, c.t);
    assert.equal(await hw(c.s.id), P.homeworkSubmit, "bài cũ thầy đặt hạn mới");
    const d = await run({ createdAt: new Date(Date.now() - 40 * DAY) });
    await doTest(d.s.id, d.t);
    assert.equal(await hw(d.s.id), 0, "bài cũ không hạn");
  });

  test("chống lấy xu: khoá của lớp khác (vd lớp dưới) → 0; chưa xếp lớp → 0; đề thi (EXAM) → 0; làm quá ít câu → 0", async () => {
    const other = await run({ otherClass: true });
    await doTest(other.s.id, other.t);
    assert.equal(await hw(other.s.id), 0, "khoá lớp khác");
    const noClass = await run({ classed: false });
    await doTest(noClass.s.id, noClass.t);
    assert.equal(await hw(noClass.s.id), 0, "chưa xếp lớp");
    const exam = await run({ type: "EXAM" });
    await doTest(exam.s.id, exam.t);
    assert.equal(await hw(exam.s.id), 0, "đề thi");
    const blank = await run();
    await doTest(blank.s.id, blank.t, 1);
    assert.equal(await hw(blank.s.id), 0, "nộp gần như trắng");
  });

  test("trước mốc bắt đầu cộng xu nộp bài (thầy: 07:00 29/11) → 0 xu, cả đề online lẫn bài nộp ảnh", async () => {
    const prev = HOMEWORK_XU.start;
    HOMEWORK_XU.start = new Date(Date.now() + 3600_000);
    try {
      const { s, t } = await run();
      await doTest(s.id, t);
      assert.equal(await hw(s.id), 0, "đề online trước mốc");
      const cls = await fx.cls();
      const s2 = await fx.user({ classId: cls.id });
      const lesson = await fx.homeworkLesson({ classIds: [cls.id] });
      await onHomeworkSubmitted({ userId: s2.id, lessonId: lesson.id, submissionId: "x" });
      assert.equal(await fx.balance(s2.id), 0, "bài nộp ảnh trước mốc");
    } finally {
      HOMEWORK_XU.start = prev;
    }
  });

  test("rà soát 28/11: đề BTVN mới gắn vào bài học cũ (>30 ngày), chưa hạn → vẫn là bài mới, +100", async () => {
    const { s, t } = await run();
    await prisma.lesson.update({ where: { id: (await prisma.test.findUniqueOrThrow({ where: { id: t.id } })).lessonId! }, data: { createdAt: new Date(Date.now() - 40 * DAY) } });
    await doTest(s.id, t);
    assert.equal(await hw(s.id), P.homeworkSubmit);
  });

  test("rà soát 28/11: bài học có cả nộp ảnh lẫn đề online → +100 nộp BTVN chỉ MỘT lần (làm theo thứ tự nào cũng vậy)", async () => {
    const both = async () => {
      const r = await run();
      const lessonId = (await prisma.test.findUniqueOrThrow({ where: { id: r.t.id } })).lessonId!;
      return { ...r, lessonId };
    };
    const all = async (userId: string) => (await prisma.pointLedger.aggregate({ where: { userId, source: "HOMEWORK_SUBMIT" }, _sum: { amount: true } }))._sum.amount ?? 0;
    const a = await both();
    await doTest(a.s.id, a.t);
    await onHomeworkSubmitted({ userId: a.s.id, lessonId: a.lessonId, submissionId: "x" });
    assert.equal(await all(a.s.id), P.homeworkSubmit, "online trước, ảnh sau");
    const b = await both();
    await onHomeworkSubmitted({ userId: b.s.id, lessonId: b.lessonId, submissionId: "x" });
    await doTest(b.s.id, b.t);
    assert.equal(await all(b.s.id), P.homeworkSubmit, "ảnh trước, online sau");
  });

  test("thầy xoá lượt làm → thu hồi 100; làm lại lần đầu (không còn lượt nào khác) được lại", async () => {
    const { s, t } = await run();
    await doTest(s.id, t);
    await onAttemptDeleted({ userId: s.id, testId: t.id, teacherId: s.id });
    assert.equal(await hw(s.id), 0);
    await prisma.studentAttempt.deleteMany({ where: { userId: s.id, testId: t.id } });
    await doTest(s.id, t);
    assert.equal(await hw(s.id), P.homeworkSubmit);
  });
});

describe("Thầy đặt / gia hạn hạn nộp SAU khi học sinh đã nộp → cộng bù (thầy báo 01/12: hs nộp bài không được xu)", () => {
  const DAY = 86_400_000;
  const H = 3_600_000;
  const hwKey = async (userId: string, prefix: string) => (await prisma.pointLedger.aggregate({ where: { userId, key: { startsWith: prefix } }, _sum: { amount: true } }))._sum.amount ?? 0;
  const submit = async (userId: string, t: { id: string; dueDate: Date | null; courseId: string | null }, answered = 10) => {
    const at = await fx.attempt(t.id, userId, 8);
    await onTestSubmitted({ userId, attemptId: at.id, test: { id: t.id, dueDate: t.dueDate, courseId: t.courseId }, score: 8, answeredCount: answered, questionCount: 10, hasPendingEssay: false });
    return at;
  };

  test("12A: hạn chung đã qua → nộp bị 0; thầy đặt hạn riêng lớp tới mai → cộng bù +100, gọi lại không cộng thêm", async () => {
    const cls = await fx.cls();
    const s = await fx.user({ classId: cls.id });
    const { test: t } = await fx.homeworkTest({ classIds: [cls.id], dueDate: new Date(Date.now() - DAY) });
    await submit(s.id, t);
    assert.equal(await hwKey(s.id, "HWTEST:"), 0, "lúc nộp: trễ hạn chung");
    await prisma.testDeadline.create({ data: { testId: t.id, classId: cls.id, dueDate: new Date(Date.now() + DAY) } });
    assert.equal(await reconcileHomeworkTestXu(t.id), 1);
    assert.equal(await hwKey(s.id, "HWTEST:"), P.homeworkSubmit);
    assert.equal(await reconcileHomeworkTestXu(t.id), 0, "gọi lại không cộng trùng");
    assert.equal(await hwKey(s.id, "HWTEST:"), P.homeworkSubmit);
  });

  test("vẫn giữ luật: nộp SAU hạn mới, lớp khác, nộp gần như trắng, chưa xếp lớp → không cộng bù", async () => {
    const [cls, other] = await Promise.all([fx.cls(), fx.cls()]);
    const late = await fx.user({ classId: cls.id });
    const blank = await fx.user({ classId: cls.id });
    const wrongClass = await fx.user({ classId: other.id });
    const noClass = await fx.user({ classId: null });
    const { test: t } = await fx.homeworkTest({ classIds: [cls.id], dueDate: new Date(Date.now() - DAY) });
    await submit(late.id, t);
    await submit(blank.id, t, 1);
    await submit(wrongClass.id, t);
    await submit(noClass.id, t);
    // hạn mới vẫn TRƯỚC lúc nộp (đã qua 1 giờ) → vẫn trễ
    await prisma.testDeadline.create({ data: { testId: t.id, classId: cls.id, dueDate: new Date(Date.now() - H) } });
    assert.equal(await reconcileHomeworkTestXu(t.id), 0);
    for (const u of [late, blank, wrongClass, noClass]) assert.equal(await hwKey(u.id, "HWTEST:"), 0);
  });

  test("chỉ cộng, không trừ: rút ngắn hạn sau khi đã có xu không lấy lại xu", async () => {
    const cls = await fx.cls();
    const s = await fx.user({ classId: cls.id });
    const { test: t } = await fx.homeworkTest({ classIds: [cls.id], dueDate: new Date(Date.now() + DAY) });
    await submit(s.id, t);
    assert.equal(await hwKey(s.id, "HWTEST:"), P.homeworkSubmit);
    await prisma.test.update({ where: { id: t.id }, data: { dueDate: new Date(Date.now() - DAY) } });
    await reconcileHomeworkTestXu(t.id);
    assert.equal(await hwKey(s.id, "HWTEST:"), P.homeworkSubmit);
  });

  test("bài nộp ảnh: nộp sau hạn lớp → 0; thầy gia hạn → cộng bù +100 một lần", async () => {
    const cls = await fx.cls();
    const s = await fx.user({ classId: cls.id });
    const lesson = await fx.homeworkLesson({ classIds: [cls.id] });
    await prisma.homeworkDeadline.create({ data: { lessonId: lesson.id, classId: cls.id, dueDate: new Date(Date.now() - DAY) } });
    const sub = await prisma.homeworkSubmission.create({ data: { userId: s.id, lessonId: lesson.id, attachments: [] } });
    await onHomeworkSubmitted({ userId: s.id, lessonId: lesson.id, submissionId: sub.id });
    assert.equal(await hwKey(s.id, "HW:"), 0, "lúc nộp: trễ");
    await prisma.homeworkDeadline.update({ where: { lessonId_classId: { lessonId: lesson.id, classId: cls.id } }, data: { dueDate: new Date(Date.now() + DAY) } });
    assert.equal(await reconcilePhotoHomeworkXu(lesson.id), 1);
    assert.equal(await reconcilePhotoHomeworkXu(lesson.id), 0);
    assert.equal(await hwKey(s.id, "HW:"), P.homeworkSubmit);
  });
});

describe("Rà soát 01/12: một hạn duy nhất cho bài nộp ảnh và đề online của cùng bài học", () => {
  const DAY = 86_400_000;
  const photoXu = async (userId: string) => (await prisma.pointLedger.aggregate({ where: { userId, key: { startsWith: "HW:" } }, _sum: { amount: true } }))._sum.amount ?? 0;
  const photo = async (userId: string, lessonId: string) => {
    const sub = await prisma.homeworkSubmission.create({ data: { userId, lessonId, attachments: [] } });
    await onHomeworkSubmitted({ userId, lessonId, submissionId: sub.id });
  };

  test("chỉ có hạn chung của đề BTVN (đã qua) → nộp ảnh cũng trễ, 0 xu (trước: nộp ảnh không xét hạn → né được hạn)", async () => {
    const cls = await fx.cls();
    const s = await fx.user({ classId: cls.id });
    const { lesson } = await fx.homeworkTest({ classIds: [cls.id], dueDate: new Date(Date.now() - DAY) });
    await photo(s.id, lesson.id);
    assert.equal(await photoXu(s.id), 0);
  });

  test("hạn lớp đặt ở trang đề (Hạn theo lớp) cũng ghi cho bài nộp ảnh; gia hạn ở đó → bài nộp ảnh trễ được cộng bù", async () => {
    const cls = await fx.cls();
    const s = await fx.user({ classId: cls.id });
    const { lesson, test: t } = await fx.homeworkTest({ classIds: [cls.id], dueDate: new Date(Date.now() - DAY) });
    await photo(s.id, lesson.id);
    assert.equal(await photoXu(s.id), 0, "trễ hạn chung");
    const r = await applyTestDeadlines(t.id, [{ classId: cls.id, dueDate: new Date(Date.now() + DAY) }]);
    assert.equal(r.ok, true);
    const hd = await prisma.homeworkDeadline.findUnique({ where: { lessonId_classId: { lessonId: lesson.id, classId: cls.id } } });
    assert.ok(hd, "đã đồng bộ hạn lớp sang bài nộp ảnh");
    assert.equal(await reconcilePhotoHomeworkXu(lesson.id), 1);
    assert.equal(await photoXu(s.id), P.homeworkSubmit);
  });
});

describe("01/01/2027: hết hạn nộp thì không được cộng xu, hạn chặn ở máy chủ", () => {
  const DAY = 86_400_000;
  const total = async (userId: string) => (await prisma.pointLedger.aggregate({ where: { userId }, _sum: { amount: true } }))._sum.amount ?? 0;

  test("đúng giờ hạn là kịp, quá một mili giây là trễ", () => {
    const due = new Date("2027-01-05T13:00:00Z"); // 20:00 giờ VN
    assert.equal(dueStatus(due, due), "on-time");
    assert.equal(dueStatus(due, new Date(due.getTime() + 1)), "late");
    assert.equal(homeworkOnTimeForXu("on-time", due), true);
    assert.equal(homeworkOnTimeForXu("late", due), false);
    assert.equal(homeworkOnTimeForXu("none", new Date()), true, "thầy: không hạn vẫn có xu");
    assert.equal(homeworkOnTimeForXu("none", new Date(Date.now() - 40 * DAY)), false, "bài cũ hơn 30 ngày thì phải đặt hạn");
  });

  test("hạn lớp đặt ở trang Duyệt chữa bài TRƯỚC khi gắn đề → đề online vẫn theo hạn đó; đề thi thì không", async () => {
    const cls = await fx.cls();
    const go = async (due: Date, type: "HOMEWORK" | "EXAM" = "HOMEWORK") => {
      const s = await fx.user({ classId: cls.id });
      const { lesson, test: t } = await fx.homeworkTest({ classIds: [cls.id], type });
      await prisma.homeworkDeadline.create({ data: { lessonId: lesson.id, classId: cls.id, dueDate: due } });
      const a = await fx.attempt(t.id, s.id, 5);
      await submit(s.id, t, a.id, 5);
      return { s, t, got: await total(s.id) };
    };
    assert.equal((await go(new Date(Date.now() - DAY))).got, 0, "quá hạn lớp");
    assert.equal((await go(soon())).got, P.testSubmit + P.onTimeBonus + P.homeworkSubmit, "còn hạn lớp");
    assert.equal((await go(new Date(Date.now() - DAY), "EXAM")).got, P.testSubmit, "đề thi không theo hạn BTVN");
    const late = await go(new Date(Date.now() - DAY));
    const lessonId = (await prisma.test.findUniqueOrThrow({ where: { id: late.t.id } })).lessonId!;
    await prisma.homeworkDeadline.updateMany({ where: { lessonId }, data: { dueDate: soon() } });
    assert.equal(await reconcileHomeworkTestXu(late.t.id), 1, "gia hạn → cộng bù");
  });

  test("nộp trễ có tự luận: thầy chấm xong về sau cũng không có xu điểm cao", async () => {
    const s = await fx.user();
    const t = await fx.test({ dueDate: new Date(Date.now() - DAY) });
    const a = await fx.attempt(t.id, s.id, 9);
    await submit(s.id, t, a.id, 9, { hasPendingEssay: true });
    await onEssayGraded(a.id);
    assert.equal(await total(s.id), 0);
  });

  test("bỏ hạn lớp ở trang đề: hạn của bài học cũng bỏ theo, kể cả bài chỉ làm online", async () => {
    const cls = await fx.cls();
    const { lesson, test: t } = await fx.homeworkTest({ classIds: [cls.id] });
    await prisma.lesson.update({ where: { id: lesson.id }, data: { hasHomework: false } });
    await prisma.homeworkDeadline.create({ data: { lessonId: lesson.id, classId: cls.id, dueDate: soon() } });
    await applyTestDeadlines(t.id, [{ classId: cls.id, dueDate: null }]);
    assert.equal(await prisma.homeworkDeadline.count({ where: { lessonId: lesson.id } }), 0);
  });
});

describe("Học sinh online chỉ nhận xu khi admin bật 'Nhận xu' (02/12/2026)", () => {
  test("online chưa bật → 0 xu; bật → +100 (cùng luật lớp / hạn như offline)", async () => {
    const cls = await fx.cls();
    const off = await fx.user({ classId: cls.id, studentType: "ONLINE" });
    const on = await fx.user({ classId: cls.id, studentType: "ONLINE" });
    await prisma.user.update({ where: { id: on.id }, data: { xuEnabled: true } });
    for (const u of [off, on]) {
      const lesson = await fx.homeworkLesson({ classIds: [cls.id] });
      await onHomeworkSubmitted({ userId: u.id, lessonId: lesson.id, submissionId: "x" });
    }
    assert.equal(await fx.balance(off.id), 0, "online chưa bật");
    assert.equal(await fx.balance(on.id), P.homeworkSubmit, "online đã bật");
  });
});
