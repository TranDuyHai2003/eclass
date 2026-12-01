/**
 * Giữ điểm + nhận xét câu tự luận đã chấm khi thầy MỞ LẠI bài cho học sinh (thầy chốt 01/12/2026).
 * Trước: lưu nháp / nộp lại xoá rồi ghi lại mọi câu trả lời → điểm, nhận xét tự luận mất hết, thầy phải chấm lại từ đầu.
 *  - câu tự luận KHÔNG sửa: giữ nguyên Đúng/Sai, điểm, nhận xét;
 *  - câu tự luận có sửa: trở lại "chờ chấm" (không tính điểm), nhận xét cũ giữ kèm nhãn "Đã nộp lại · điểm cũ X" để thầy rà nhanh.
 */
export type GradedEssay = { questionId: string; answerProvided: string | null; isCorrect: boolean | null; pointsAwarded: number; feedback: string | null };

export const RESUBMIT_TAG = "[Học sinh đã nộp lại";

const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim() === (b ?? "").trim();

export function keepEssayGrade(
  prev: GradedEssay | undefined,
  answerProvided: string | null | undefined,
  maxPoints: number,
): { isCorrect: boolean | null; pointsAwarded: number; feedback: string | null } {
  if (!prev || prev.isCorrect === null) {
    // chưa chấm: vẫn giữ nhận xét (nếu có, vd nhãn nộp lại của lần trước)
    return { isCorrect: null, pointsAwarded: 0, feedback: prev?.feedback ?? null };
  }
  if (same(prev.answerProvided, answerProvided)) {
    return { isCorrect: prev.isCorrect, pointsAwarded: Math.min(prev.pointsAwarded, Math.max(0, maxPoints)), feedback: prev.feedback };
  }
  const old = (prev.feedback ?? "").startsWith(RESUBMIT_TAG) ? (prev.feedback ?? "").replace(/^\[[^\]]*\]\s*/, "") : prev.feedback ?? "";
  return { isCorrect: null, pointsAwarded: 0, feedback: `${RESUBMIT_TAG} · điểm cũ ${prev.pointsAwarded}] ${old}`.trim() };
}
