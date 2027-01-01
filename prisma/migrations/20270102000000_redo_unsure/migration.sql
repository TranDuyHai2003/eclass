-- Sổ lỗi: em làm đúng mà chưa chắc thì ba ngày sau câu quay lại. Chỉ thêm cột
ALTER TABLE "RedoItem" ADD COLUMN "unsure" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SavedQuestion" ADD COLUMN "dueAt" TIMESTAMP(3);
ALTER TABLE "SavedQuestion" ADD COLUMN "unsure" BOOLEAN NOT NULL DEFAULT false;
