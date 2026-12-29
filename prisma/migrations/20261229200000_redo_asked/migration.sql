-- Em đã trả lời gợi ý nào của web (chỉ thêm cột, không đụng dữ liệu cũ)
ALTER TABLE "RedoItem" ADD COLUMN "asked" TEXT;
-- Bài nộp nào đã được ghi vào phần làm lại câu sai, kể cả bài đúng hết: để đếm đúng "mấy em sai trên mấy em"
ALTER TABLE "StudentAttempt" ADD COLUMN "redoAt" TIMESTAMP(3);
