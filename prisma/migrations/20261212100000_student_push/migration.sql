-- App: thông báo đẩy cho học sinh (docs/ai-reviews/parent-app/PLAN-dang-nhap-chung.md mục 2). Chỉ thêm, bản cũ vẫn chạy.
CREATE TABLE "StudentDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expoToken" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "appVersion" TEXT,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StudentDevice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StudentDevice_expoToken_key" ON "StudentDevice"("expoToken");
CREATE INDEX "StudentDevice_userId_idx" ON "StudentDevice"("userId");
ALTER TABLE "StudentDevice" ADD CONSTRAINT "StudentDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Notification" ADD COLUMN "pushAfter" TIMESTAMP(3),
ADD COLUMN "pushedAt" TIMESTAMP(3),
ADD COLUMN "dedupeKey" TEXT;
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");
CREATE INDEX "Notification_pushedAt_pushAfter_idx" ON "Notification"("pushedAt", "pushAfter");
