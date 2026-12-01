/**
 * Rà soát 01/12/2026: lưu đáp án đề (saveTestMatrix) từng xoá câu rồi tạo lại → bài làm của học sinh bị xoá theo (cascade), điểm tụt / về 0.
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { applyTestMatrix } from "@/lib/test-matrix";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});

const save = (testId: string, sections: any[]) => prisma.$transaction((tx) => applyTestMatrix(tx, testId, sections), { timeout: 30000 });
const load = (testId: string) =>
  prisma.testSection.findMany({ where: { testId }, orderBy: { position: "asc" }, include: { questions: { orderBy: { position: "asc" }, include: { subQuestions: { orderBy: { position: "asc" } } } } } });

async function setup() {
  const t = await fx.test();
  await save(t.id, [
    { id: "section-1", name: "Phần 1", questions: [{ id: "temp-1", type: "MULTIPLE_CHOICE", correctAnswer: "A", points: 1 }, { id: "temp-2", type: "MULTIPLE_CHOICE", correctAnswer: "B", points: 1 }] },
    { id: "section-2", name: "Phần 2", questions: [{ id: "temp-3", type: "MULTIPLE_CHOICE_GROUP", points: 1, subQuestions: [{ id: "temp-a", correctAnswer: "T" }, { id: "temp-b", correctAnswer: "F" }] }] },
  ]);
  const secs = await load(t.id);
  const s = await fx.user();
  const at = await fx.attempt(t.id, s.id, 10);
  const qs = secs.flatMap((x) => x.questions);
  for (const q of qs) {
    const ans = await prisma.studentAnswer.create({ data: { attemptId: at.id, questionId: q.id, answerProvided: q.type === "MULTIPLE_CHOICE_GROUP" ? null : q.correctAnswer, isCorrect: true, pointsAwarded: 1 } });
    for (const sq of q.subQuestions) await prisma.studentSubAnswer.create({ data: { studentAnswerId: ans.id, subQuestionId: sq.id, answerProvided: sq.correctAnswer, isCorrect: true } });
  }
  return { t, secs, at };
}
const answerCount = (attemptId: string) => prisma.studentAnswer.count({ where: { attemptId } });
const subCount = (attemptId: string) => prisma.studentSubAnswer.count({ where: { studentAnswer: { attemptId } } });

describe("Lưu ma trận đề không làm mất bài làm của học sinh", () => {
  test("kéo câu sang phần khác rồi lưu → giữ nguyên id câu và bài làm", async () => {
    const { t, secs, at } = await setup();
    const [p1, p2] = secs;
    const view = (q: any) => ({ id: q.id, type: q.type, correctAnswer: q.correctAnswer, points: q.points, subQuestions: q.subQuestions.map((x: any) => ({ id: x.id, correctAnswer: x.correctAnswer })) });
    await save(t.id, [
      { id: p1.id, name: "Phần 1", questions: [view(p1.questions[0])] },
      { id: p2.id, name: "Phần 2", questions: [view(p1.questions[1]), view(p2.questions[0])] }, // câu 2 chuyển sang phần 2
    ]);
    const after = await load(t.id);
    assert.deepEqual(after[1].questions.map((q) => q.id), [p1.questions[1].id, p2.questions[0].id]);
    assert.equal(await answerCount(at.id), 3);
    assert.equal(await subCount(at.id), 2);
  });

  test("tạo ma trận lại từ PDF (mọi phần / câu là mới) → câu thứ i dùng lại câu cũ thứ i, bài làm và ý con còn nguyên, đáp án mới được lưu", async () => {
    const { t, secs, at } = await setup();
    const oldIds = secs.flatMap((s) => s.questions.map((q) => q.id));
    await save(t.id, [
      { id: "section-x", name: "Trắc nghiệm", questions: [{ id: "parsed-1", type: "MULTIPLE_CHOICE", correctAnswer: "C", points: 1 }, { id: "parsed-2", type: "MULTIPLE_CHOICE", correctAnswer: "B", points: 1 }] },
      { id: "section-y", name: "Đúng sai", questions: [{ id: "parsed-3", type: "MULTIPLE_CHOICE_GROUP", points: 1, subQuestions: [{ id: "parsed-a", correctAnswer: "F" }, { id: "parsed-b", correctAnswer: "F" }] }] },
    ]);
    const after = await load(t.id);
    assert.deepEqual(after.flatMap((s) => s.questions.map((q) => q.id)), oldIds);
    assert.equal(after[0].questions[0].correctAnswer, "C");
    assert.equal(after[1].questions[0].subQuestions[0].correctAnswer, "F");
    assert.equal(after.map((s) => s.name).join("|"), "Trắc nghiệm|Đúng sai");
    assert.equal(await answerCount(at.id), 3);
    assert.equal(await subCount(at.id), 2);
    assert.equal(await prisma.testSection.count({ where: { testId: t.id } }), 2, "phần cũ trống đã xoá");
  });

  test("đề mới ít câu hơn → chỉ xoá câu thừa ở cuối", async () => {
    const { t, at } = await setup();
    await save(t.id, [{ id: "section-z", name: "Phần 1", questions: [{ id: "parsed-1", type: "MULTIPLE_CHOICE", correctAnswer: "A", points: 1 }] }]);
    const after = await load(t.id);
    assert.equal(after.flatMap((s) => s.questions).length, 1);
    assert.equal(await answerCount(at.id), 1);
  });
});
