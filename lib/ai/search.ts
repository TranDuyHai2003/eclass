import { Prisma, type VideoSource } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { courseVisibilityWhere } from "@/lib/course-visibility";
import { toVectorLiteral } from "./embed-queue";

/**
 * Tìm đoạn video ứng viên: theo nghĩa (pgvector cosine) + theo chữ không dấu (pg_trgm word_similarity),
 * gộp, chỉ trong các khoá học sinh được xem (lọc ngay trong SQL).
 */

export type SegmentHit = {
  id: string;
  lessonId: string;
  lessonTitle: string;
  videoSource: VideoSource;
  startSec: number;
  endSec: number;
  title: string;
  exampleLatex: string | null;
  summary: string | null;
  tags: string[];
  /** 0–1, cao = giống */
  score: number;
};

type VisUser = { role?: string | null; classId?: string | null; level?: string | null };

/** Khoá học sinh được xem (cùng luật tìm kiếm / trang chủ: lib/course-visibility.ts); null = mọi khoá (thầy / admin / chưa xếp lớp) */
export async function visibleCourseIds(user: VisUser): Promise<string[] | null> {
  const where = courseVisibilityWhere(user);
  if (Object.keys(where).length === 0) return null;
  const rows = await prisma.course.findMany({ where, select: { id: true } });
  return rows.map((r) => r.id);
}

const SELECT = Prisma.sql`s.id, s."lessonId", l.title AS "lessonTitle", s."videoSource", s."startSec", s."endSec", s.title, s."exampleLatex", s.summary, s.tags`;
const FROM = Prisma.sql`FROM "VideoSegment" s JOIN "Lesson" l ON l.id = s."lessonId" JOIN "Chapter" c ON c.id = l."chapterId"`;
/** Chương thầy ẩn (isHidden) chưa giao cho học sinh → AI không gợi ý đoạn trong đó (cùng luật với BTVN app phụ huynh) */
const NOT_HIDDEN = Prisma.sql`AND c."isHidden" = false`;

function courseFilter(courseIds: string[] | null) {
  return courseIds === null ? Prisma.empty : Prisma.sql`AND c."courseId" IN (${Prisma.join(courseIds)})`;
}

export async function findCandidates(opts: { vector?: number[] | null; text?: string | null; courseIds: string[] | null; limit?: number }): Promise<SegmentHit[]> {
  const limit = opts.limit ?? 12;
  if (opts.courseIds !== null && opts.courseIds.length === 0) return [];
  const filter = courseFilter(opts.courseIds);
  const byId = new Map<string, SegmentHit>();
  const add = (rows: SegmentHit[]) => {
    for (const r of rows) {
      const prev = byId.get(r.id);
      if (!prev || prev.score < r.score) byId.set(r.id, { ...r, score: Number(r.score) });
    }
  };
  if (opts.vector && opts.vector.length) {
    const v = toVectorLiteral(opts.vector);
    add(
      await prisma.$queryRaw<SegmentHit[]>`
        SELECT ${SELECT}, (1 - (s.embedding <=> ${v}::vector))::float AS score ${FROM}
        WHERE s.embedding IS NOT NULL ${NOT_HIDDEN} ${filter}
        ORDER BY s.embedding <=> ${v}::vector ASC LIMIT ${limit}`,
    );
  }
  const q = (opts.text ?? "").trim().slice(0, 1000);
  if (q) {
    // word_similarity(a, b) = phần trigram của a khớp một đoạn liên tục của b → lấy chiều tốt hơn: đề ngắn so với đoạn dài
    // và đề dài (AI đọc từ ảnh: đề + chủ đề + từ khoá) so với đoạn ngắn đều chấm được
    const sim = Prisma.sql`greatest(
      word_similarity(lower(immutable_unaccent(${q})), segment_search_text(s.title, s."exampleLatex", s.summary, s.tags)),
      word_similarity(segment_search_text(s.title, s."exampleLatex", s.summary, s.tags), lower(immutable_unaccent(${q}))))`;
    add(
      await prisma.$queryRaw<SegmentHit[]>`
        SELECT ${SELECT}, (${sim})::float AS score ${FROM}
        WHERE ${sim} > 0.15 ${NOT_HIDDEN} ${filter}
        ORDER BY score DESC LIMIT ${limit}`,
    );
  }
  return [...byId.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Thẻ video trả về cho học sinh — KHÔNG có URL video (chỉ bài + giây) */
export type VideoCard = {
  segmentId: string;
  lessonId: string;
  lessonTitle: string;
  videoSource: VideoSource;
  startSec: number;
  endSec: number;
  title: string;
  why?: string;
};

export async function videoCards(segmentIds: string[]): Promise<VideoCard[]> {
  if (!segmentIds.length) return [];
  const rows = await prisma.videoSegment.findMany({
    where: { id: { in: segmentIds } },
    select: { id: true, lessonId: true, videoSource: true, startSec: true, endSec: true, title: true, lesson: { select: { title: true } } },
  });
  const by = new Map(rows.map((r) => [r.id, r]));
  return segmentIds
    .map((id) => by.get(id))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => ({ segmentId: r.id, lessonId: r.lessonId, lessonTitle: r.lesson.title, videoSource: r.videoSource, startSec: r.startSec, endSec: r.endSec, title: r.title }));
}
