-- Bài sẽ học của từng buổi, thầy ghi ở trang Lịch học, hiện trên trang chủ học sinh. Chỉ thêm bảng
CREATE TABLE "SessionTopic" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SessionTopic_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SessionTopic_classId_day_key" ON "SessionTopic"("classId", "day");
ALTER TABLE "SessionTopic" ADD CONSTRAINT "SessionTopic_classId_fkey" FOREIGN KEY ("classId") REFERENCES "StudyClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
