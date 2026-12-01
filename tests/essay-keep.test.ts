/**
 * Thầy chốt 01/12/2026: mở lại bài → giữ điểm + nhận xét tự luận đã chấm; câu nào học sinh sửa thì gắn "đã nộp lại".
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { keepEssayGrade, RESUBMIT_TAG } from "@/lib/essay-keep";

const graded = { questionId: "q", answerProvided: "Lời giải cũ", isCorrect: true, pointsAwarded: 1.5, feedback: "Tốt" };

test("không sửa câu tự luận → giữ Đúng, điểm, nhận xét (điểm không vượt điểm tối đa mới)", () => {
  assert.deepEqual(keepEssayGrade(graded, " Lời giải cũ ", 2), { isCorrect: true, pointsAwarded: 1.5, feedback: "Tốt" });
  assert.equal(keepEssayGrade(graded, "Lời giải cũ", 1).pointsAwarded, 1);
});

test("sửa câu tự luận → chờ chấm lại, nhận xét cũ kèm nhãn đã nộp lại + điểm cũ; sửa tiếp không lồng nhãn", () => {
  const r = keepEssayGrade(graded, "Lời giải mới", 2);
  assert.equal(r.isCorrect, null);
  assert.equal(r.pointsAwarded, 0);
  assert.ok(r.feedback?.startsWith(RESUBMIT_TAG));
  assert.ok(r.feedback?.includes("điểm cũ 1.5") && r.feedback?.includes("Tốt"));
  const again = keepEssayGrade({ ...graded, answerProvided: "Lời giải mới", isCorrect: false, pointsAwarded: 0.5, feedback: r.feedback }, "Bản 3", 2);
  assert.equal((again.feedback?.match(/\[Học sinh đã nộp lại/g) ?? []).length, 1);
});

test("câu chưa chấm / câu mới → chờ chấm như thường", () => {
  assert.deepEqual(keepEssayGrade(undefined, "x", 1), { isCorrect: null, pointsAwarded: 0, feedback: null });
});
