/**
 * Dữ liệu màn kết quả gửi xuống trình duyệt: lọc theo quyền xem đáp án.
 * Hàm thuần (không đọc DB) → dùng được ở server lẫn client, kiểm thử thẳng được.
 */

export interface ReviewSubQuestion {
  id: string;
  correctAnswer: string;
  position: number;
}

export interface ReviewQuestion {
  id: string;
  type: string;
  points: number;
  correctAnswer: string | null;
  explanation: string | null;
  videoUrl: string | null;
  audioUrl: string | null;
  subQuestions: ReviewSubQuestion[];
}

export interface ReviewSection {
  id: string;
  name: string;
  questions: ReviewQuestion[];
}

export interface ReviewAnswer {
  id: string;
  questionId: string;
  answerProvided: string | null;
  isCorrect: boolean | null;
  pointsAwarded: number;
  feedback: string | null;
  subAnswers: { subQuestionId: string; answerProvided: string | null; isCorrect: boolean | null }[];
}

export type Status = "correct" | "wrong" | "blank" | "pending" | "ungraded";

export function hasAnswer(ans: ReviewAnswer | undefined) {
  if (!ans) return false;
  if (ans.answerProvided && ans.answerProvided.trim()) return true;
  return ans.subAnswers?.some((s) => !!s.answerProvided?.trim()) ?? false;
}

export function getStatus(q: Pick<ReviewQuestion, "type" | "points">, ans: ReviewAnswer | undefined): Status {
  if (q.points === 0) return "ungraded";
  if (q.type === "ESSAY" && ans && ans.isCorrect === null) return "pending";
  if (ans?.isCorrect === true) return "correct";
  if (!hasAnswer(ans)) return "blank";
  return "wrong";
}

/** Đề kèm đáp án + câu trả lời kèm kết quả chấm, như đọc từ DB (lib/attempt-result.ts) */
interface AttemptForReview {
  test: { sections: ReviewSection[] };
  answers: ReviewAnswer[];
}

/**
 * Đề cho xem đáp án: gửi đủ để chữa từng câu.
 * Đề không cho xem: chỉ gửi bài em đã làm, tổng số câu đúng / sai, và nhận xét câu tự luận (để em nộp lại);
 * kết quả từng câu, từng ý không gửi.
 */
export function buildReviewData(attempt: AttemptForReview, canSeeAnswers: boolean) {
  const questions = attempt.test.sections.flatMap((s) => s.questions);
  const answerOf = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const typeOf = new Map(questions.map((q) => [q.id, q.type]));

  const counts: Record<Status, number> = { correct: 0, wrong: 0, blank: 0, pending: 0, ungraded: 0 };
  for (const q of questions) counts[getStatus(q, answerOf.get(q.id))]++;

  const sections: ReviewSection[] = attempt.test.sections.map((s) => ({
    id: s.id,
    name: s.name,
    questions: s.questions.map((q) => ({
      id: q.id,
      type: q.type,
      points: q.points,
      correctAnswer: canSeeAnswers ? q.correctAnswer : null,
      explanation: canSeeAnswers ? q.explanation : null,
      videoUrl: canSeeAnswers ? q.videoUrl : null,
      audioUrl: canSeeAnswers ? q.audioUrl : null,
      subQuestions: (q.subQuestions || []).map((sq) => ({
        id: sq.id,
        position: sq.position,
        correctAnswer: canSeeAnswers ? sq.correctAnswer : "",
      })),
    })),
  }));

  // Chỉ các trường màn kết quả cần (không kèm question)
  const answers: ReviewAnswer[] = attempt.answers.map((a) => {
    const showResult = canSeeAnswers || typeOf.get(a.questionId) === "ESSAY";
    return {
      id: a.id,
      questionId: a.questionId,
      answerProvided: a.answerProvided,
      isCorrect: showResult ? a.isCorrect : null,
      pointsAwarded: showResult ? a.pointsAwarded : 0,
      feedback: showResult ? a.feedback : null,
      subAnswers: (a.subAnswers || []).map((sa) => ({
        subQuestionId: sa.subQuestionId,
        answerProvided: sa.answerProvided,
        isCorrect: showResult ? sa.isCorrect : null,
      })),
    };
  });

  return { sections, answers, counts };
}
