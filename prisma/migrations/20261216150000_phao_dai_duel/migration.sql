-- "Đấu Pha Lê" (docs/ai-reviews/phao-dai-doi-khang/PLAN.md): nhà + kho Tinh Thạch, trận đấu. Chỉ thêm bảng, bản cũ vẫn chạy.
CREATE TYPE "DuelStatus" AS ENUM ('ACTIVE', 'DONE', 'QUIT', 'EXPIRED');
CREATE TABLE "DuelHome" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "castle" INTEGER NOT NULL DEFAULT 1,
    "army" INTEGER NOT NULL DEFAULT 1,
    "towers" JSONB NOT NULL,
    "defense" TEXT[],
    "stone" INTEGER NOT NULL,
    "showName" BOOLEAN NOT NULL DEFAULT true,
    "shieldUntil" TIMESTAMP(3),
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered" INTEGER NOT NULL DEFAULT 0,
    "correct" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DuelHome_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "DuelMatch" (
    "id" TEXT NOT NULL,
    "attackerId" TEXT NOT NULL,
    "defenderId" TEXT,
    "bot" TEXT,
    "status" "DuelStatus" NOT NULL DEFAULT 'ACTIVE',
    "state" JSONB NOT NULL,
    "round" INTEGER NOT NULL DEFAULT 1,
    "question" JSONB,
    "last" JSONB,
    "stars" INTEGER NOT NULL DEFAULT 0,
    "loot" INTEGER NOT NULL DEFAULT 0,
    "prize" INTEGER NOT NULL DEFAULT 0,
    "gain" INTEGER NOT NULL DEFAULT 0,
    "hold" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    CONSTRAINT "DuelMatch_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DuelHome_userId_key" ON "DuelHome"("userId");
CREATE INDEX "DuelMatch_attackerId_status_endedAt_idx" ON "DuelMatch"("attackerId", "status", "endedAt");
CREATE INDEX "DuelMatch_attackerId_startedAt_idx" ON "DuelMatch"("attackerId", "startedAt");
CREATE INDEX "DuelMatch_defenderId_status_endedAt_idx" ON "DuelMatch"("defenderId", "status", "endedAt");
ALTER TABLE "DuelHome" ADD CONSTRAINT "DuelHome_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DuelMatch" ADD CONSTRAINT "DuelMatch_attackerId_fkey" FOREIGN KEY ("attackerId") REFERENCES "DuelHome"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DuelMatch" ADD CONSTRAINT "DuelMatch_defenderId_fkey" FOREIGN KEY ("defenderId") REFERENCES "DuelHome"("id") ON DELETE SET NULL ON UPDATE CASCADE;
