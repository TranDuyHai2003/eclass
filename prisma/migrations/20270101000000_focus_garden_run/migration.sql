-- Xu Vườn Tập Trung theo tổng giờ học trong ngày (01/01/2027). Chỉ thêm, không sửa/xoá bảng cũ.
CREATE TABLE "FocusGardenRun" (
    "nonce" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "minutes" DOUBLE PRECISION NOT NULL,
    "earned" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FocusGardenRun_pkey" PRIMARY KEY ("nonce")
);

CREATE INDEX "FocusGardenRun_userId_createdAt_idx" ON "FocusGardenRun"("userId", "createdAt");

ALTER TABLE "FocusGardenRun" ADD CONSTRAINT "FocusGardenRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
