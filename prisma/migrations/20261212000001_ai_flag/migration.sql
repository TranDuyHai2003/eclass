-- Trợ lý AI GĐ 3: thầy đánh dấu lượt gợi ý sai ở /teacher/ai-stats
ALTER TABLE "AiChatLog" ADD COLUMN "flagged" BOOLEAN NOT NULL DEFAULT false;
