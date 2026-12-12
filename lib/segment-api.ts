import { createHash } from "crypto";
import type { VideoSource } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError, lessonFor, type ApiCtx } from "@/lib/lesson-api";
import { embedSoon, segmentText } from "@/lib/ai/embed-queue";

/**
 * API v1 nhận phân đoạn video từ công cụ tdk.py ở máy thầy (docs/ai-reviews/ai-tim-bai/PLAN.md mục 4,
 * hướng dẫn: docs/api/dang-bai-giang.md mục 2d). Logic tách khỏi route để test (tests/segment-api.test.ts).
 */

export const MAX_SEGMENTS = 200;
const MAX_SEC = 24 * 3600;

export type SegmentInput = {
  startSec: number;
  endSec: number;
  title: string;
  exampleLatex: string | null;
  summary: string | null;
  tags: string[];
  difficulty: string | null;
};

const str = (v: unknown, field: string, max: number, required = false): string | undefined => {
  if (v === undefined || v === null) {
    if (required) throw new ApiError(400, `Thiếu "${field}".`);
    return undefined;
  }
  if (typeof v !== "string") throw new ApiError(400, `"${field}" phải là chuỗi.`);
  const t = v.trim();
  if (required && !t) throw new ApiError(400, `"${field}" không được để trống.`);
  if (t.length > max) throw new ApiError(400, `"${field}" dài tối đa ${max} ký tự.`);
  return t;
};
const int = (v: unknown, field: string, min: number, max: number): number => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new ApiError(400, `"${field}" phải là số nguyên ${min}–${max}.`);
  return v;
};

export function parseSource(v: unknown, field = "videoSource"): VideoSource {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  if (s !== "LECTURE" && s !== "HOMEWORK") throw new ApiError(400, `"${field}" phải là LECTURE (video bài giảng) hoặc HOMEWORK (video chữa BTVN).`);
  return s;
}

export function parseSegment(raw: unknown, i: number): SegmentInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ApiError(400, `segments[${i}] phải là { startSec, endSec, title, … }.`);
  const r = raw as Record<string, unknown>;
  const p = `segments[${i}]`;
  const startSec = int(r.startSec, `${p}.startSec`, 0, MAX_SEC);
  const endSec = int(r.endSec, `${p}.endSec`, 1, MAX_SEC);
  if (endSec <= startSec) throw new ApiError(400, `${p}: endSec phải lớn hơn startSec.`);
  let tags: string[] = [];
  if (r.tags !== undefined && r.tags !== null) {
    if (!Array.isArray(r.tags) || r.tags.length > 20) throw new ApiError(400, `${p}.tags phải là mảng tối đa 20 chuỗi.`);
    tags = r.tags.map((t, j) => str(t, `${p}.tags[${j}]`, 50, true)!).filter(Boolean);
  }
  return {
    startSec,
    endSec,
    title: str(r.title, `${p}.title`, 200, true)!,
    exampleLatex: str(r.exampleLatex, `${p}.exampleLatex`, 4000) || null,
    summary: str(r.summary, `${p}.summary`, 2000) || null,
    tags,
    difficulty: str(r.difficulty, `${p}.difficulty`, 20) || null,
  };
}

export function parseSegments(raw: unknown): SegmentInput[] {
  if (!Array.isArray(raw)) throw new ApiError(400, '"segments" phải là mảng.');
  if (raw.length > MAX_SEGMENTS) throw new ApiError(400, `Tối đa ${MAX_SEGMENTS} đoạn mỗi video.`);
  return raw.map(parseSegment);
}

/** Băm nội dung chữ của đoạn: gửi lại không đổi → giữ id + embedding + map câu */
export const segmentHash = (s: Pick<SegmentInput, "title" | "exampleLatex" | "summary" | "tags">) => createHash("sha256").update(segmentText(s)).digest("hex");

const segmentSelect = {
  id: true, videoSource: true, startSec: true, endSec: true, title: true, exampleLatex: true, summary: true, tags: true, difficulty: true, position: true, embedModel: true,
  questionMaps: { select: { questionId: true } },
} as const;

const shape = (s: { id: string; videoSource: VideoSource; startSec: number; endSec: number; title: string; exampleLatex: string | null; summary: string | null; tags: string[]; difficulty: string | null; position: number; embedModel: string | null; questionMaps: { questionId: string }[] }) => ({
  id: s.id, videoSource: s.videoSource, startSec: s.startSec, endSec: s.endSec, title: s.title, exampleLatex: s.exampleLatex, summary: s.summary, tags: s.tags, difficulty: s.difficulty, position: s.position,
  embedded: !!s.embedModel,
  mapped: s.questionMaps.map((m) => m.questionId),
});

async function lessonWithVideos(ctx: ApiCtx, lessonId: string) {
  const l = await lessonFor(ctx, lessonId);
  const v = await prisma.lesson.findUniqueOrThrow({ where: { id: lessonId }, select: { videoUrl: true, homeworkVideoUrl: true } });
  return { ...l, ...v };
}

export async function listSegments(ctx: ApiCtx, lessonId: string) {
  await lessonFor(ctx, lessonId);
  const rows = await prisma.videoSegment.findMany({ where: { lessonId }, orderBy: [{ videoSource: "asc" }, { position: "asc" }], select: segmentSelect });
  return { segments: rows.map(shape) };
}

/**
 * Thay toàn bộ đoạn của một nguồn video trong bài. Đoạn có cùng nội dung chữ (textHash) với đoạn cũ giữ nguyên id
 * (embedding + map câu không mất); đoạn cũ không còn → xoá (map câu của nó xoá theo). Mảng rỗng = xoá hết.
 */
export async function replaceSegments(ctx: ApiCtx, lessonId: string, body: Record<string, unknown>) {
  const lesson = await lessonWithVideos(ctx, lessonId);
  const videoSource = parseSource(body.videoSource);
  const segments = parseSegments(body.segments);
  const hasVideo = videoSource === "LECTURE" ? !!lesson.videoUrl : !!lesson.homeworkVideoUrl;
  if (segments.length > 0 && !hasVideo) {
    throw new ApiError(400, videoSource === "LECTURE" ? "Bài này chưa có video bài giảng (videoUrl) — đăng video trước rồi gửi đoạn." : "Bài này chưa có video chữa BTVN (homeworkVideoUrl) — đăng video trước rồi gửi đoạn.");
  }
  let created = 0;
  await prisma.$transaction(async (tx) => {
    // tdk.py gửi dồn hai lần PUT cho cùng bài + nguồn → xếp hàng (khoá hết khi transaction xong), không để dư đoạn trùng
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`segments:${lessonId}:${videoSource}`}))`;
    const existing = await tx.videoSegment.findMany({ where: { lessonId, videoSource }, select: { id: true, textHash: true } });
    const free = new Map<string, string[]>();
    for (const e of existing) free.set(e.textHash, [...(free.get(e.textHash) ?? []), e.id]);
    const keep = new Set<string>();
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      const textHash = segmentHash(s);
      const reuse = free.get(textHash)?.shift();
      const data = { ...s, position: i, textHash };
      if (reuse) {
        keep.add(reuse);
        await tx.videoSegment.update({ where: { id: reuse }, data });
      } else {
        await tx.videoSegment.create({ data: { ...data, lessonId, videoSource } });
        created++;
      }
    }
    const gone = existing.filter((e) => !keep.has(e.id)).map((e) => e.id);
    if (gone.length) await tx.videoSegment.deleteMany({ where: { id: { in: gone } } });
  }, { timeout: 30_000, maxWait: 10_000 });
  if (created > 0) embedSoon();
  const rows = await prisma.videoSegment.findMany({ where: { lessonId, videoSource }, orderBy: { position: "asc" }, select: segmentSelect });
  return { videoSource, segments: rows.map(shape), created, courseId: lesson.courseId };
}

export async function deleteSegments(ctx: ApiCtx, lessonId: string, source: unknown) {
  const lesson = await lessonFor(ctx, lessonId);
  const videoSource = parseSource(source);
  const r = await prisma.videoSegment.deleteMany({ where: { lessonId, videoSource } });
  return { deleted: r.count, courseId: lesson.courseId };
}

// ---------- Câu trong đề ↔ đoạn video ----------

type MapEntry = { questionId: string; segmentId: string; note: string | null };

/** Đề của bài, câu đánh số liên tục 1..n (như học sinh thấy) và theo phần */
async function testQuestions(lessonId: string) {
  const t = await prisma.test.findUnique({
    where: { lessonId },
    select: { id: true, sections: { orderBy: { position: "asc" }, select: { questions: { orderBy: { position: "asc" }, select: { id: true } } } } },
  });
  if (!t) throw new ApiError(404, "Bài này chưa có đề / BTVN online (PUT /lessons/{id}/test trước).");
  const all: { id: string; no: number; section: number; index: number }[] = [];
  t.sections.forEach((s, si) => s.questions.forEach((q, qi) => all.push({ id: q.id, no: all.length + 1, section: si + 1, index: qi + 1 })));
  return { testId: t.id, questions: all };
}

/**
 * Body: { map: [ { questionId | question (số câu 1..n) | section + index (phần, câu trong phần, 1-based),
 *                 segmentId | videoSource + segmentIndex (vị trí 0-based trong mảng segments đã gửi), note? } ] }
 * Thay toàn bộ map của đề này. Một câu có thể nối nhiều đoạn.
 */
export async function replaceTestVideoMap(ctx: ApiCtx, lessonId: string, body: Record<string, unknown>) {
  const lesson = await lessonFor(ctx, lessonId);
  if (!Array.isArray(body.map)) throw new ApiError(400, '"map" phải là mảng.');
  if (body.map.length > 1000) throw new ApiError(400, "Tối đa 1000 dòng map.");
  const { questions } = await testQuestions(lessonId);
  const segments = await prisma.videoSegment.findMany({ where: { lessonId }, orderBy: { position: "asc" }, select: { id: true, videoSource: true, position: true } });
  const entries: MapEntry[] = [];
  const seen = new Set<string>();
  body.map.forEach((raw, i) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ApiError(400, `map[${i}] phải là { question…, segment… }.`);
    const r = raw as Record<string, unknown>;
    const p = `map[${i}]`;
    let q: { id: string } | undefined;
    if (r.questionId !== undefined) {
      q = questions.find((x) => x.id === str(r.questionId, `${p}.questionId`, 50, true));
      if (!q) throw new ApiError(400, `${p}: questionId không thuộc đề của bài này.`);
    } else if (r.question !== undefined) {
      const no = int(r.question, `${p}.question`, 1, questions.length);
      q = questions[no - 1];
    } else if (r.section !== undefined || r.index !== undefined) {
      const section = int(r.section, `${p}.section`, 1, 100);
      const index = int(r.index, `${p}.index`, 1, 1000);
      q = questions.find((x) => x.section === section && x.index === index);
      if (!q) throw new ApiError(400, `${p}: không có câu ${index} ở phần ${section}.`);
    } else throw new ApiError(400, `${p}: cần questionId, question (số câu) hoặc section + index.`);
    let seg: { id: string } | undefined;
    if (r.segmentId !== undefined) {
      seg = segments.find((s) => s.id === str(r.segmentId, `${p}.segmentId`, 50, true));
      if (!seg) throw new ApiError(400, `${p}: segmentId không thuộc bài này.`);
    } else if (r.segmentIndex !== undefined) {
      const videoSource = parseSource(r.videoSource ?? "LECTURE", `${p}.videoSource`);
      const idx = int(r.segmentIndex, `${p}.segmentIndex`, 0, MAX_SEGMENTS - 1);
      seg = segments.filter((s) => s.videoSource === videoSource)[idx];
      if (!seg) throw new ApiError(400, `${p}: video ${videoSource} của bài không có đoạn thứ ${idx} (đếm từ 0).`);
    } else throw new ApiError(400, `${p}: cần segmentId hoặc segmentIndex (+ videoSource).`);
    const key = `${q.id}:${seg.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({ questionId: q.id, segmentId: seg.id, note: str(r.note, `${p}.note`, 200) || null });
  });
  await prisma.$transaction([
    prisma.questionVideoMap.deleteMany({ where: { questionId: { in: questions.map((q) => q.id) } } }),
    ...(entries.length ? [prisma.questionVideoMap.createMany({ data: entries })] : []),
  ]);
  return { ...(await getTestVideoMap(ctx, lessonId)), courseId: lesson.courseId };
}

export async function getTestVideoMap(ctx: ApiCtx, lessonId: string) {
  await lessonFor(ctx, lessonId);
  const { questions } = await testQuestions(lessonId);
  const rows = await prisma.questionVideoMap.findMany({
    where: { questionId: { in: questions.map((q) => q.id) } },
    select: { questionId: true, segmentId: true, note: true, segment: { select: { videoSource: true, startSec: true, title: true } } },
  });
  const byId = new Map(questions.map((q) => [q.id, q]));
  return {
    map: rows
      .map((r) => ({ questionId: r.questionId, question: byId.get(r.questionId)!.no, section: byId.get(r.questionId)!.section, index: byId.get(r.questionId)!.index, segmentId: r.segmentId, videoSource: r.segment.videoSource, startSec: r.segment.startSec, title: r.segment.title, note: r.note }))
      .sort((a, b) => a.question - b.question || a.startSec - b.startSec),
  };
}

// ---------- Trang "Mục lục video" của thầy (PLAN mục 6.5) ----------

/** Ngữ cảnh cho thao tác từ web: thầy / admin đăng nhập được sửa mọi khoá (như trình dựng khoá học) */
export const webCtx = (user: { id: string; name?: string | null; role?: string | null }): ApiCtx => ({ keyId: "web", userId: user.id, userName: user.name ?? null, courseIds: [], admin: user.role === "ADMIN" });

/**
 * Lưu mục lục MỘT video từ trang thầy: thay toàn bộ đoạn (replaceSegments — giữ id/embedding/map của đoạn không đổi chữ),
 * rồi thay phần map của video này (map của video kia giữ nguyên). `links.segmentIndex` = vị trí trong `segments` gửi lên.
 */
export async function saveVideoIndex(ctx: ApiCtx, lessonId: string, source: unknown, body: { segments: unknown; links: unknown }) {
  const videoSource = parseSource(source);
  if (!Array.isArray(body.links)) throw new ApiError(400, '"links" phải là mảng.');
  // Kiểm hết TRƯỚC khi ghi: lưu đoạn xong mới phát hiện map sai thì mục lục ở trạng thái dở dang
  const segments = parseSegments(body.segments);
  await lessonFor(ctx, lessonId);
  const hasTest = await prisma.test.findUnique({ where: { lessonId }, select: { id: true } });
  const qCount = hasTest ? (await testQuestions(lessonId)).questions.length : 0;
  if (!hasTest && body.links.length) throw new ApiError(400, "Bài này chưa có đề BTVN online để nối câu.");
  const mine = (body.links as unknown[]).map((l, i) => {
    const r = (l ?? {}) as Record<string, unknown>;
    return { question: int(r.question, `links[${i}].question`, 1, Math.max(1, qCount)), videoSource, segmentIndex: int(r.segmentIndex, `links[${i}].segmentIndex`, 0, Math.max(0, segments.length - 1)) };
  });
  const res = await replaceSegments(ctx, lessonId, { videoSource, segments });
  if (!hasTest) return { ...res, map: [] as Awaited<ReturnType<typeof getTestVideoMap>>["map"] };
  const cur = await getTestVideoMap(ctx, lessonId);
  const keep = cur.map.filter((m) => m.videoSource !== videoSource).map((m) => ({ questionId: m.questionId, segmentId: m.segmentId, note: m.note ?? undefined }));
  const m = await replaceTestVideoMap(ctx, lessonId, { map: [...keep, ...mine] });
  return { ...res, map: m.map };
}
