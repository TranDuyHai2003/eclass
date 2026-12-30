-- Câu em tự lưu vào sổ (câu hay, câu đúng nhờ đoán) và bìa sổ của từng em. Chỉ thêm hai bảng, không đụng dữ liệu cũ
CREATE TABLE "SavedQuestion" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SavedQuestion_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "RedoCover" (
    "userId" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '',
    "goal" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RedoCover_pkey" PRIMARY KEY ("userId")
);
CREATE UNIQUE INDEX "SavedQuestion_userId_questionId_key" ON "SavedQuestion"("userId", "questionId");
CREATE INDEX "SavedQuestion_questionId_idx" ON "SavedQuestion"("questionId");
CREATE INDEX "SavedQuestion_testId_idx" ON "SavedQuestion"("testId");
CREATE INDEX "SavedQuestion_attemptId_idx" ON "SavedQuestion"("attemptId");
ALTER TABLE "SavedQuestion" ADD CONSTRAINT "SavedQuestion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedQuestion" ADD CONSTRAINT "SavedQuestion_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedQuestion" ADD CONSTRAINT "SavedQuestion_testId_fkey" FOREIGN KEY ("testId") REFERENCES "Test"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedQuestion" ADD CONSTRAINT "SavedQuestion_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "StudentAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RedoCover" ADD CONSTRAINT "RedoCover_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
