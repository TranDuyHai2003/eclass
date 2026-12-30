-- Làm lại câu sai sau ba ngày (docs/ai-reviews/lam-lai-cau-sai/PLAN.md). Chỉ thêm hai bảng mới, bản cũ vẫn chạy.
-- CreateTable
CREATE TABLE "RedoItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "tries" INTEGER NOT NULL DEFAULT 0,
    "doneAt" TIMESTAMP(3),
    "remindedAt" TIMESTAMP(3),
    "reason" TEXT,
    "note" TEXT,
    "notedAt" TIMESTAMP(3),
    "selfClosed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RedoItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RedoTry" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "answer" TEXT,
    "correct" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RedoTry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RedoItem_userId_doneAt_dueAt_idx" ON "RedoItem"("userId", "doneAt", "dueAt");

-- CreateIndex
CREATE INDEX "RedoItem_doneAt_remindedAt_dueAt_idx" ON "RedoItem"("doneAt", "remindedAt", "dueAt");

-- CreateIndex
CREATE INDEX "RedoItem_testId_idx" ON "RedoItem"("testId");

-- CreateIndex
CREATE INDEX "RedoItem_questionId_idx" ON "RedoItem"("questionId");

-- CreateIndex
CREATE INDEX "RedoItem_attemptId_idx" ON "RedoItem"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "RedoItem_userId_questionId_key" ON "RedoItem"("userId", "questionId");

-- CreateIndex
CREATE INDEX "RedoTry_itemId_idx" ON "RedoTry"("itemId");

-- AddForeignKey
ALTER TABLE "RedoItem" ADD CONSTRAINT "RedoItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RedoItem" ADD CONSTRAINT "RedoItem_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RedoItem" ADD CONSTRAINT "RedoItem_testId_fkey" FOREIGN KEY ("testId") REFERENCES "Test"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RedoItem" ADD CONSTRAINT "RedoItem_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "StudentAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RedoTry" ADD CONSTRAINT "RedoTry_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "RedoItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

