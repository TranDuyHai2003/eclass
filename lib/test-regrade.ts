import { prisma } from "@/lib/prisma";
import { checkAnswerMatch, checkSubQuestionCorrect } from "@/lib/answer-match";
import { syncRedoForTest } from "@/lib/redo/service";

/**
 * Chấm lại mọi lượt làm đã nộp của một đề theo đáp án / điểm hiện tại (sau khi sửa ma trận đáp án).
 * Tách từ actions/test.ts (03/12/2026) để API đăng đề (lib/lesson-api.ts) dùng chung.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function regradeAllAttempts(testId: string) {
  await prisma.$transaction(async (tx) => {
    const test = await tx.test.findUnique({
      where: { id: testId },
      include: {
        sections: {
          include: {
            questions: { include: { subQuestions: { orderBy: { position: "asc" } } }, orderBy: { position: "asc" } }
          }
        }
      }
    });

    if (!test) return;

    const attempts = await tx.studentAttempt.findMany({
      where: { testId, completedAt: { not: null } },
      include: { answers: { include: { subAnswers: true } } }
    });

    if (attempts.length === 0) return;

    // Map questions for quick lookup
    const questionMap = new Map<string, any>();
    let maxPointsPossible = 0;
    test.sections.forEach(s => {
      s.questions.forEach(q => {
        questionMap.set(q.id, q);
        maxPointsPossible += (q.points || 0);
      });
    });

    for (const attempt of attempts) {
      let rawTotalScore = 0;
      const updates: Promise<any>[] = [];

      for (const ans of attempt.answers) {
        const q = questionMap.get(ans.questionId);
        if (!q) continue;

        let isCorrect: boolean | null = false;
        let pointsAwarded = 0;

        if (q.type === 'MULTIPLE_CHOICE' || q.type === 'TRUE_FALSE') {
          isCorrect = checkAnswerMatch(ans.answerProvided, q.correctAnswer, q.type);
        } else if (q.type === 'SHORT_ANSWER') {
          isCorrect = checkAnswerMatch(ans.answerProvided, q.correctAnswer, q.type);
        } else if (q.type === 'ESSAY') {
          // Keep teacher's manual grading for essays
          // Skip ungraded essays entirely to avoid null→false conversion
          if (ans.isCorrect === null) {
            rawTotalScore += 0;
            continue;
          }
          isCorrect = ans.isCorrect;
          // Thầy hạ điểm / tắt tính điểm câu tự luận sau khi đã chấm → không cho điểm câu vượt điểm tối đa mới (trước: điểm bài > 10)
          pointsAwarded = Math.min(ans.pointsAwarded ?? 0, Math.max(0, q.points || 0));
        } else if (q.type === 'MULTIPLE_CHOICE_GROUP') {
          const subAnsInput = ans.subAnswers || [];
          const subQuestions = q.subQuestions || [];
          let wrongCount = 0;

          subQuestions.forEach((subQ: any) => {
            const studentAnsObj = subAnsInput.find((a: any) => a.subQuestionId === subQ.id);
            const studentValue = studentAnsObj ? studentAnsObj.answerProvided : null;
            const isCorrectSub = checkSubQuestionCorrect(studentValue, subQ.correctAnswer, subQ.type);
            
            if (!isCorrectSub) {
              wrongCount++;
            }

            if (studentAnsObj && studentAnsObj.isCorrect !== isCorrectSub) {
              updates.push(tx.studentSubAnswer.update({
                where: { id: studentAnsObj.id },
                data: { isCorrect: isCorrectSub }
              }));
            }
          });

          const pointsMap: Record<number, number> = {
            0: 1.0,
            1: 0.5,
            2: 0.25,
            3: 0.1,
            4: 0
          };

          const ratio = pointsMap[wrongCount] ?? 0;
          isCorrect = wrongCount === 0; 
          pointsAwarded = q.points * ratio;
        }

        if (q.type !== 'ESSAY' && q.type !== 'MULTIPLE_CHOICE_GROUP' && isCorrect === true) {
          pointsAwarded = q.points;
        }

        if (pointsAwarded > 0) {
          rawTotalScore += pointsAwarded;
        }

        // Only update if something changed to save DB calls
        if (ans.isCorrect !== isCorrect || ans.pointsAwarded !== pointsAwarded) {
          updates.push(tx.studentAnswer.update({
            where: { id: ans.id },
            data: { isCorrect, pointsAwarded }
          }));
        }
      }

      const finalScore = maxPointsPossible > 0 ? Math.min(10, Math.round((rawTotalScore / maxPointsPossible) * 10 * 100) / 100) : 0;

      // Run answer updates and attempt update in parallel for this attempt
      await Promise.all([
        ...updates,
        tx.studentAttempt.update({
          where: { id: attempt.id },
          data: { score: finalScore }
        })
      ]);
    }
  }, { timeout: 30000, maxWait: 10000 });
  // Danh sách câu làm lại theo kết quả mới (lỗi ở đây không làm hỏng việc chấm)
  await syncRedoForTest(testId).catch((e) => console.error("[redo]", e));
}
