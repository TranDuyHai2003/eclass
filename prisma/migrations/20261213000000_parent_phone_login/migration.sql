-- Phụ huynh đăng nhập chỉ bằng số điện thoại (docs/ai-reviews/parent-app/PLAN-dang-nhap-sdt.md). Chỉ thêm / nới, bản cũ vẫn chạy.
ALTER TABLE "Parent" ALTER COLUMN "passwordHash" DROP NOT NULL;

ALTER TABLE "ParentSession" ADD COLUMN "deviceHash" TEXT;
CREATE INDEX "ParentSession_deviceHash_idx" ON "ParentSession"("deviceHash");

CREATE TABLE "StudentDeviceMark" (
    "deviceHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceName" TEXT,
    "triedParentId" TEXT,
    "triedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StudentDeviceMark_pkey" PRIMARY KEY ("deviceHash")
);
CREATE INDEX "StudentDeviceMark_userId_idx" ON "StudentDeviceMark"("userId");
ALTER TABLE "StudentDeviceMark" ADD CONSTRAINT "StudentDeviceMark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
