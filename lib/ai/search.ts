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

/** Tìm theo chữ: chỉ lấy phần đầu đề (đủ nhận dạng dạng bài, chi phí trigram tăng theo độ dài) */
const TRGM_MAX_CHARS = 400;
const TRGM_LONG_QUERY = 150;

function courseFilter(courseIds: string[] | null) {
  return courseIds === null ? Prisma.empty : Prisma.sql`AND c."courseId" IN (${Prisma.join(courseIds)})`;
}

export async function findCandidates(opts: {
  vector?: number[] | null;
  /** Model đã tạo `vector` — chỉ so với đoạn embed bằng đúng model đó (vector của model khác cho điểm vô nghĩa) */
  embedModel?: string | null;
  text?: string | null;
  courseIds: string[] | null;
  limit?: number;
}): Promise<SegmentHit[]> {
  const limit = opts.limit ?? 12;
  if (opts.courseIds !== null && opts.courseIds.length === 0) return [];
  const filter = courseFilter(opts.courseIds);
  const jobs: Promise<SegmentHit[]>[] = [];
  if (opts.vector && opts.vector.length) {
    const v = toVectorLiteral(opts.vector);
    // Luôn quét chính xác ("+ 0" làm biểu thức không khớp index HNSW): index gần đúng chỉ trả ~40 đoạn gần nhất TRƯỚC
    // khi lọc khoá / chương ẩn → học sinh ít khoá (hay kho có nhiều chương ẩn) nhận thiếu ứng viên. Kho đoạn video chỉ
    // vài nghìn dòng; đo 10 000 đoạn: quét chính xác ~40 ms.
    const order = Prisma.sql`(s.embedding <=> ${v}::vector) + 0`;
    const sameModel = opts.embedModel ? Prisma.sql`AND s."embedModel" = ${opts.embedModel}` : Prisma.empty;
    jobs.push(
      prisma.$queryRaw<SegmentHit[]>`
        SELECT ${SELECT}, (1 - (s.embedding <=> ${v}::vector))::float AS score ${FROM}
        WHERE s.embedding IS NOT NULL ${sameModel} ${NOT_HIDDEN} ${filter}
        ORDER BY ${order} ASC LIMIT ${limit}`,
    );
  }
  const q = (opts.text ?? "").trim().slice(0, TRGM_MAX_CHARS);
  if (q) {
    // word_similarity(a, b) = phần trigram của a khớp một đoạn liên tục của b. Đề ngắn: so đề với đoạn. Đề dài (AI đọc
    // từ ảnh: đề + chủ đề + từ khoá) thì dài hơn cả đoạn → lấy thêm chiều ngược lại. Điểm tính MỘT lần mỗi dòng
    // (subquery + OFFSET 0 để Postgres không lặp biểu thức ở WHERE và SELECT) — đo 10 000 đoạn: 2,2 s → 0,5 s.
    const doc = Prisma.sql`segment_search_text(s.title, s."exampleLatex", s.summary, s.tags)`;
    const needle = Prisma.sql`lower(immutable_unaccent(${q}))`;
    const sim = q.length > TRGM_LONG_QUERY ? Prisma.sql`greatest(word_similarity(${needle}, ${doc}), word_similarity(${doc}, ${needle}))` : Prisma.sql`word_similarity(${needle}, ${doc})`;
    jobs.push(
      prisma.$queryRaw<SegmentHit[]>`
        SELECT * FROM (
          SELECT ${SELECT}, (${sim})::float AS score ${FROM}
          WHERE true ${NOT_HIDDEN} ${filter} OFFSET 0
        ) x WHERE x.score > 0.15 ORDER BY x.score DESC, x."startSec" ASC, x.id ASC LIMIT ${limit}`,
    );
  }
  return mergeRanked(await Promise.all(jobs), limit);
}

/**
 * Gộp các danh sách đã xếp hạng (theo nghĩa trước, theo chữ sau) bằng cách lấy xen kẽ theo THỨ HẠNG, không so điểm
 * thô: cosine (~0,6–0,8) và word_similarity (hay bằng 1,0 khi đề là một cụm từ ngắn) khác thang, so thẳng thì 12 đoạn
 * trùng chữ đẩy hết đoạn gần nghĩa nhất ra ngoài. Lấy xen kẽ bảo đảm nửa đầu của MỖI danh sách luôn có mặt.
 * `score` trả về là điểm thô cao nhất của đoạn (0–1), chỉ để tham khảo.
 */
export function mergeRanked(lists: SegmentHit[][], limit: number): SegmentHit[] {
  const best = new Map<string, number>();
  for (const rows of lists) for (const r of rows) best.set(r.id, Math.max(best.get(r.id) ?? 0, Number(r.score)));
  const out: SegmentHit[] = [];
  const seen = new Set<string>();
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest && out.length < limit; i++) {
    for (const rows of lists) {
      const r = rows[i];
      if (!r || seen.has(r.id) || out.length >= limit) continue;
      seen.add(r.id);
      out.push({ ...r, score: best.get(r.id)! });
    }
  }
  return out;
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
