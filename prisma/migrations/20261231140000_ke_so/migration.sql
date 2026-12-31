-- Kệ sổ lỗi: em cất câu đã chắc, bìa riêng từng chương, câu tương tự. Chỉ thêm cột
ALTER TABLE "RedoItem" ADD COLUMN "putAwayAt" TIMESTAMP(3);
ALTER TABLE "SavedQuestion" ADD COLUMN "putAwayAt" TIMESTAMP(3);
ALTER TABLE "RedoCover" ADD COLUMN "chapters" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "QuestionHint" ADD COLUMN "twinId" TEXT;
CREATE INDEX "QuestionHint_twinId_idx" ON "QuestionHint"("twinId");
ALTER TABLE "QuestionHint" ADD CONSTRAINT "QuestionHint_twinId_fkey" FOREIGN KEY ("twinId") REFERENCES "Question"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- Câu em đã làm lại đúng từ trước coi như đã cất
UPDATE "RedoItem" SET "putAwayAt" = "doneAt" WHERE "doneAt" IS NOT NULL AND "selfClosed" = false;
