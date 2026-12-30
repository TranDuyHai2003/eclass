-- Mức của câu và lỗi ứng với từng đáp án bẫy (docs/ai-reviews/lam-lai-cau-sai/PLAN.md). Chỉ thêm một bảng mới, bản cũ vẫn chạy.
-- CreateTable
CREATE TABLE "QuestionHint" (
    "questionId" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT '',
    "answer" TEXT NOT NULL,
    "traps" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuestionHint_pkey" PRIMARY KEY ("questionId")
);

-- AddForeignKey
ALTER TABLE "QuestionHint" ADD CONSTRAINT "QuestionHint_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
