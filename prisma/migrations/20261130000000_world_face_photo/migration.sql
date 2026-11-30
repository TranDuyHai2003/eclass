-- Thế giới Toán 3D (30/11/2026): ảnh thẻ mặt học sinh tự tải (file trên CDN 99) + duyệt + báo cáo. Chỉ thêm bảng / enum.
-- docs/ai-reviews/cdn-assets/PLAN.md
-- CreateEnum
CREATE TYPE "FacePhotoStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REPLACED');

-- CreateTable
CREATE TABLE "WorldFacePhoto" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "file" TEXT NOT NULL,
    "status" "FacePhotoStatus" NOT NULL DEFAULT 'PENDING',
    "reportCount" INTEGER NOT NULL DEFAULT 0,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorldFacePhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorldFacePhotoReport" (
    "id" TEXT NOT NULL,
    "photoId" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorldFacePhotoReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorldFacePhoto_file_key" ON "WorldFacePhoto"("file");

-- CreateIndex
CREATE INDEX "WorldFacePhoto_userId_createdAt_idx" ON "WorldFacePhoto"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "WorldFacePhoto_status_createdAt_idx" ON "WorldFacePhoto"("status", "createdAt");

-- CreateIndex
CREATE INDEX "WorldFacePhotoReport_reporterId_createdAt_idx" ON "WorldFacePhotoReport"("reporterId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WorldFacePhotoReport_photoId_reporterId_key" ON "WorldFacePhotoReport"("photoId", "reporterId");

-- AddForeignKey
ALTER TABLE "WorldFacePhoto" ADD CONSTRAINT "WorldFacePhoto_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorldFacePhotoReport" ADD CONSTRAINT "WorldFacePhotoReport_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "WorldFacePhoto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
