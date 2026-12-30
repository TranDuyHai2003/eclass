/**
 * Dữ liệu đề gửi xuống trình duyệt:
 * - màn làm bài (lib/test-taker.ts) chỉ có phần cần để làm bài;
 * - màn kết quả (lib/attempt-review.ts) theo đúng quyền xem đáp án, số câu đúng / sai không đổi.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { TAKER_TEST_SELECT } from "@/lib/test-taker";
import { buildReviewData } from "@/lib/attempt-review";
import { loadAttemptForResult } from "@/lib/attempt-result";
import { createFixture } from "./helpers/fixtures";

const fx = createFixture();
const SECRET = "BIMAT";
let testId = "";
let attemptId = "";

/** Tập tên trường xuất hiện ở mọi tầng */
function keysOf(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => keysOf(x, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) keysOf(x, out.add(k));
  return out;
}

before(async () => {
  const t = await prisma.test.create({
    data: {
      title: fx.tag, pdfUrl: "de.pdf", duration: 10, showAnswers: false,
      explanation: `${SECRET}.pdf`, videoUrl: `${SECRET}.mp4`, audioUrl: `${SECRET}.mp3`, accessCode: SECRET, description: SECRET,
      solutionVideos: [{ title: SECRET, url: `${SECRET}.mp4` }], solutionAnchors: { note: SECRET },
      sections: {
        create: [{
          name: "Phần 1", position: 0,
          questions: {
            create: [
              { position: 0, type: "MULTIPLE_CHOICE", correctAnswer: SECRET, explanation: SECRET, videoUrl: SECRET, audioUrl: SECRET },
              { position: 1, type: "MULTIPLE_CHOICE_GROUP", subQuestions: { create: ["T", "F", "F", "T"].map((correctAnswer, position) => ({ correctAnswer, position, content: SECRET })) } },
              { position: 2, type: "SHORT_ANSWER", correctAnswer: SECRET },
              { position: 3, type: "TRUE_FALSE", correctAnswer: "T" },
              { position: 4, type: "ESSAY", correctAnswer: SECRET },
              { position: 5, type: "SHORT_ANSWER", correctAnswer: SECRET },
            ],
          },
        }],
      },
    },
    include: { sections: { include: { questions: { orderBy: { position: "asc" }, include: { subQuestions: { orderBy: { position: "asc" } } } } } } },
  });
  testId = t.id;
  const [mc, group, short, tf, essay] = t.sections[0].questions;
  const hs = await fx.user();
  const attempt = await fx.attempt(t.id, hs.id, 5);
  attemptId = attempt.id;
  await prisma.studentAnswer.create({ data: { attemptId, questionId: mc.id, answerProvided: "A", isCorrect: true, pointsAwarded: 1 } });
  await prisma.studentAnswer.create({
    data: {
      attemptId, questionId: group.id, answerProvided: "", isCorrect: false, pointsAwarded: 0.5,
      subAnswers: { create: group.subQuestions.map((sq, i) => ({ subQuestionId: sq.id, answerProvided: "T", isCorrect: i === 0 })) },
    },
  });
  await prisma.studentAnswer.create({ data: { attemptId, questionId: short.id, answerProvided: "12", isCorrect: false } });
  await prisma.studentAnswer.create({ data: { attemptId, questionId: tf.id, answerProvided: "F", isCorrect: false } });
  await prisma.studentAnswer.create({ data: { attemptId, questionId: essay.id, answerProvided: "bai.jpg", isCorrect: false, pointsAwarded: 0.25, feedback: "Em trình bày lại" } });
});

after(async () => {
  await prisma.test.deleteMany({ where: { id: testId } });
  await fx.cleanup();
  await prisma.$disconnect();
});

test("Màn làm bài: chỉ nhận đúng các trường cần để làm bài", async () => {
  const data = await prisma.test.findUnique({ where: { id: testId }, select: TAKER_TEST_SELECT });
  assert.ok(data);
  assert.deepEqual([...keysOf(data)].sort(), ["id", "name", "pdfUrl", "position", "questions", "sections", "subQuestions", "title", "type"]);
  assert.ok(!JSON.stringify(data).includes(SECRET));
  // Vẫn đủ câu, đủ ý, đúng thứ tự để vẽ phiếu trả lời
  assert.deepEqual(data.sections[0].questions.map((q) => q.type), ["MULTIPLE_CHOICE", "MULTIPLE_CHOICE_GROUP", "SHORT_ANSWER", "TRUE_FALSE", "ESSAY", "SHORT_ANSWER"]);
  assert.deepEqual(data.sections[0].questions[1].subQuestions.map((s) => [s.type, s.position]), [0, 1, 2, 3].map((p) => ["TRUE_FALSE", p]));
});

test("Màn kết quả, đề ẩn đáp án: không có đáp án và kết quả từng câu, từng ý; vẫn có tổng số câu và nhận xét tự luận", async () => {
  const attempt = await loadAttemptForResult(attemptId);
  const r = buildReviewData(attempt!, false);
  assert.ok(!JSON.stringify(r).includes(SECRET));
  assert.ok(r.sections[0].questions.every((q) => q.correctAnswer === null && q.subQuestions.every((s) => s.correctAnswer === "")));
  const typeOf = new Map(r.sections[0].questions.map((q) => [q.id, q.type]));
  for (const a of r.answers) {
    if (typeOf.get(a.questionId) === "ESSAY") {
      assert.deepEqual([a.isCorrect, a.pointsAwarded, a.feedback], [false, 0.25, "Em trình bày lại"]);
      continue;
    }
    assert.deepEqual([a.isCorrect, a.pointsAwarded, a.feedback], [null, 0, null]);
    assert.ok(a.subAnswers.every((s) => s.isCorrect === null && s.answerProvided === "T"));
  }
  assert.deepEqual(r.counts, { correct: 1, wrong: 4, blank: 1, pending: 0, ungraded: 0 });
});

test("Màn kết quả, được xem đáp án: đủ dữ liệu để chữa từng câu, số câu như bản ẩn", async () => {
  const attempt = await loadAttemptForResult(attemptId);
  const r = buildReviewData(attempt!, true);
  const qs = r.sections[0].questions;
  assert.equal(qs[0].correctAnswer, SECRET);
  assert.equal(qs[0].explanation, SECRET);
  assert.deepEqual(qs[1].subQuestions.map((s) => s.correctAnswer), ["T", "F", "F", "T"]);
  const group = r.answers.find((a) => a.questionId === qs[1].id)!;
  assert.equal(group.pointsAwarded, 0.5);
  assert.equal(group.subAnswers.filter((s) => s.isCorrect).length, 1);
  assert.deepEqual(r.counts, buildReviewData(attempt!, false).counts);
});
