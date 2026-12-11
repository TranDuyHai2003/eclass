-- Trợ lý AI định vị video giảng bài (docs/ai-reviews/ai-tim-bai/PLAN.md mục 3): phân đoạn video + pgvector, câu ↔ đoạn, log hỏi AI
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
-- unaccent() không IMMUTABLE nên không đặt vào index được → bọc lại với từ điển cố định
CREATE OR REPLACE FUNCTION immutable_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;
-- Chuỗi tìm kiếm của một đoạn (không dấu, chữ thường) — dùng cả trong index lẫn câu tìm (lib/ai/search.ts)
-- Ghi rõ public.: từ Postgres 17 (prod) lúc tạo index search_path chỉ còn pg_catalog → gọi trống tên thì "does not exist"
CREATE OR REPLACE FUNCTION segment_search_text(title text, example text, summary text, tags text[]) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$ SELECT lower(public.immutable_unaccent(coalesce(title, '') || ' ' || coalesce(example, '') || ' ' || coalesce(summary, '') || ' ' || coalesce(array_to_string(tags, ' '), ''))) $$;

CREATE TYPE "VideoSource" AS ENUM ('LECTURE', 'HOMEWORK');

CREATE TABLE "VideoSegment" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "videoSource" "VideoSource" NOT NULL,
    "startSec" INTEGER NOT NULL,
    "endSec" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "exampleLatex" TEXT,
    "summary" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "difficulty" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "embedding" vector(768),
    "embedModel" TEXT,
    "textHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VideoSegment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "QuestionVideoMap" (
    "questionId" TEXT NOT NULL,
    "segmentId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QuestionVideoMap_pkey" PRIMARY KEY ("questionId", "segmentId")
);

CREATE TABLE "AiChatLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "questionId" TEXT,
    "inputText" TEXT,
    "imageUrl" TEXT,
    "answer" TEXT,
    "segmentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "clickedId" TEXT,
    "usedAi" BOOLEAN NOT NULL DEFAULT false,
    "tokens" INTEGER,
    "ok" BOOLEAN NOT NULL DEFAULT true,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiChatLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "VideoSegment_lessonId_videoSource_position_idx" ON "VideoSegment"("lessonId", "videoSource", "position");
CREATE INDEX "QuestionVideoMap_segmentId_idx" ON "QuestionVideoMap"("segmentId");
CREATE INDEX "AiChatLog_userId_createdAt_idx" ON "AiChatLog"("userId", "createdAt");
CREATE INDEX "AiChatLog_createdAt_idx" ON "AiChatLog"("createdAt");

-- Tìm theo nghĩa (cosine) và theo chữ không dấu (trigram)
CREATE INDEX "VideoSegment_embedding_idx" ON "VideoSegment" USING hnsw ("embedding" vector_cosine_ops);
CREATE INDEX "VideoSegment_text_trgm_idx" ON "VideoSegment" USING gin (segment_search_text("title", "exampleLatex", "summary", "tags") gin_trgm_ops);

ALTER TABLE "VideoSegment" ADD CONSTRAINT "VideoSegment_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuestionVideoMap" ADD CONSTRAINT "QuestionVideoMap_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuestionVideoMap" ADD CONSTRAINT "QuestionVideoMap_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES "VideoSegment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiChatLog" ADD CONSTRAINT "AiChatLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
