-- Lịch riêng cho từng học sinh (docs/ai-reviews/parent-app/PLAN-lich-rieng.md). Chỉ thêm bảng, bản cũ vẫn chạy.
CREATE TABLE "StudentScheduleSlot" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StudentScheduleSlot_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StudentScheduleSlot_studentId_classId_weekday_key" ON "StudentScheduleSlot"("studentId", "classId", "weekday");
CREATE INDEX "StudentScheduleSlot_classId_weekday_idx" ON "StudentScheduleSlot"("classId", "weekday");
ALTER TABLE "StudentScheduleSlot" ADD CONSTRAINT "StudentScheduleSlot_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentScheduleSlot" ADD CONSTRAINT "StudentScheduleSlot_classId_fkey" FOREIGN KEY ("classId") REFERENCES "StudyClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
