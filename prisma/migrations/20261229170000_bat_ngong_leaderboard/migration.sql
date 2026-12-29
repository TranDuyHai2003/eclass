-- Bảng xếp hạng & xu vượt ải game Bắt Ngỗng (29/12/2026). Chỉ thêm, không sửa/xoá bảng cũ.
ALTER TYPE "PointSource" ADD VALUE 'BAT_NGONG';

CREATE TABLE "BatNgongBest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "grade" INTEGER NOT NULL,
    "stage" INTEGER NOT NULL,
    "hard" BOOLEAN NOT NULL DEFAULT false,
    "heartsLost" INTEGER NOT NULL,
    "timeMs" INTEGER NOT NULL,
    "achievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BatNgongBest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BatNgongRun" (
    "nonce" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "stage" INTEGER NOT NULL,
    "hard" BOOLEAN NOT NULL DEFAULT false,
    "grade" INTEGER NOT NULL,
    "heartsLost" INTEGER NOT NULL,
    "timeMs" INTEGER NOT NULL,
    "ranked" BOOLEAN NOT NULL,
    "reason" TEXT,
    "rank" INTEGER,
    "best" BOOLEAN NOT NULL DEFAULT false,
    "earned" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BatNgongRun_pkey" PRIMARY KEY ("nonce")
);

CREATE UNIQUE INDEX "BatNgongBest_userId_stage_hard_key" ON "BatNgongBest"("userId", "stage", "hard");
CREATE INDEX "BatNgongBest_grade_stage_hard_heartsLost_timeMs_achievedAt_idx" ON "BatNgongBest"("grade", "stage", "hard", "heartsLost", "timeMs", "achievedAt");
CREATE INDEX "BatNgongRun_userId_createdAt_idx" ON "BatNgongRun"("userId", "createdAt");

ALTER TABLE "BatNgongBest" ADD CONSTRAINT "BatNgongBest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BatNgongRun" ADD CONSTRAINT "BatNgongRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
