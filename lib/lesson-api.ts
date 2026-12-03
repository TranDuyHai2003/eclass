import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";

/**
 * API đăng bài giảng cho công cụ ngoài (03/12/2026, docs/ai-reviews/lesson-api/PLAN.md, hướng dẫn: docs/api/dang-bai-giang.md).
 * Logic tách khỏi route để test được (tests/lesson-api.test.ts). Route chỉ đọc header / body rồi gọi vào đây.
 */

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ---------- Mã API ----------
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

export function generateApiKey(): { key: string; prefix: string; keyHash: string } {
  const bytes = randomBytes(40);
  let body = "";
  for (const b of bytes) body += ALPHABET[b % ALPHABET.length];
  const key = `tdk_${body}`;
  return { key, prefix: key.slice(0, 12), keyHash: hashApiKey(key) };
}

export const hashApiKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** admin = chủ mã là ADMIN (chủ web): không giới hạn tốc độ, mọi link video, được xoá / sửa chương (thầy chốt 03/12/2026) */
export type ApiCtx = { keyId: string; userId: string; userName: string | null; courseIds: string[]; admin?: boolean };

/** Đọc "Authorization: Bearer tdk_..." → mã còn hiệu lực + chủ mã là giáo viên / admin */
export async function authenticateApiKey(authorization: string | null | undefined): Promise<ApiCtx> {
  const m = /^Bearer\s+(tdk_[A-Za-z0-9]{20,80})\s*$/.exec(authorization ?? "");
  if (!m) throw new ApiError(401, "Thiếu mã API. Gửi header: Authorization: Bearer tdk_...");
  const key = await prisma.apiKey.findUnique({
    where: { keyHash: hashApiKey(m[1]) },
    select: { id: true, revokedAt: true, courseIds: true, lastUsedAt: true, user: { select: { id: true, name: true, role: true } } },
  });
  if (!key || key.revokedAt) throw new ApiError(401, "Mã API không đúng hoặc đã bị thu hồi.");
  if (key.user.role !== "ADMIN" && key.user.role !== "TEACHER") throw new ApiError(401, "Chủ mã API không còn là giáo viên.");
  // Ghi lần dùng gần nhất (tối đa 1 lần / phút để đỡ ghi DB)
  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) {
    await prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
  }
  return { keyId: key.id, userId: key.user.id, userName: key.user.name, courseIds: key.courseIds, admin: key.user.role === "ADMIN" };
}

// Giới hạn 120 yêu cầu / phút / mã (trong bộ nhớ mỗi dyno)
const hits = new Map<string, number[]>();
export function checkRateLimit(keyId: string, now = Date.now(), limit = 120, admin = false) {
  if (admin) return; // mã của chủ web: không giới hạn
  const recent = (hits.get(keyId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= limit) throw new ApiError(429, "Gửi quá nhanh — tối đa 120 yêu cầu mỗi phút.");
  recent.push(now);
  hits.set(keyId, recent);
}

const allowedCourse = (ctx: ApiCtx, courseId: string) => ctx.courseIds.length === 0 || ctx.courseIds.includes(courseId);

// ---------- Kiểm tra dữ liệu ----------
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
const bool = (v: unknown, field: string): boolean | undefined => {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "boolean") throw new ApiError(400, `"${field}" phải là true / false.`);
  return v;
};

/** Link video: mã giáo viên chỉ nhận YouTube; mã admin (chủ web) nhận mọi link http(s). "" = bỏ video */
export function videoUrl(v: unknown, field: string, admin: boolean): string | null | undefined {
  if (!admin) return youtubeUrl(v, field);
  const s = str(v, field, 1000);
  if (s === undefined) return undefined;
  if (s === "") return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
  } catch {
    throw new ApiError(400, `"${field}" không phải đường link hợp lệ (http / https).`);
  }
  return s;
}

/** Link video chỉ nhận YouTube (https://www.youtube.com/watch?v=…, https://youtu.be/…); "" = bỏ video */
export function youtubeUrl(v: unknown, field: string): string | null | undefined {
  const s = str(v, field, 500);
  if (s === undefined) return undefined;
  if (s === "") return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new ApiError(400, `"${field}" không phải đường link hợp lệ.`);
  }
  const host = u.hostname.replace(/^www\.|^m\./, "");
  if (u.protocol !== "https:" || !["youtube.com", "youtu.be"].includes(host)) {
    throw new ApiError(400, `"${field}" chỉ nhận link YouTube (https://www.youtube.com/watch?v=… hoặc https://youtu.be/…).`);
  }
  return s;
}

// ---------- Khoá / chương / bài ----------
export async function listCourses(ctx: ApiCtx) {
  const courses = await prisma.course.findMany({
    where: ctx.courseIds.length ? { id: { in: ctx.courseIds } } : {},
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      title: true,
      chapters: { orderBy: { position: "asc" }, select: { id: true, title: true, position: true, isHidden: true, _count: { select: { lessons: true } } } },
    },
  });
  return courses.map((c) => ({
    id: c.id,
    title: c.title,
    chapters: c.chapters.map((ch) => ({ id: ch.id, title: ch.title, position: ch.position, hidden: ch.isHidden, lessonCount: ch._count.lessons })),
  }));
}

async function chapterFor(ctx: ApiCtx, chapterId: string) {
  const ch = await prisma.chapter.findUnique({ where: { id: chapterId }, select: { id: true, courseId: true } });
  if (!ch) throw new ApiError(404, "Không tìm thấy chương.");
  if (!allowedCourse(ctx, ch.courseId)) throw new ApiError(403, "Mã API này không được đăng vào khoá học của chương này.");
  return ch;
}

export async function createChapter(ctx: ApiCtx, body: Record<string, unknown>) {
  const courseId = str(body.courseId, "courseId", 50, true)!;
  const title = str(body.title, "title", 200, true)!;
  const hidden = bool(body.hidden, "hidden") ?? false;
  const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
  if (!course) throw new ApiError(404, "Không tìm thấy khoá học.");
  if (!allowedCourse(ctx, courseId)) throw new ApiError(403, "Mã API này không được đăng vào khoá học này.");
  const last = await prisma.chapter.findFirst({ where: { courseId }, orderBy: { position: "desc" }, select: { position: true } });
  const ch = await prisma.chapter.create({ data: { courseId, title, isHidden: hidden, position: last ? last.position + 1 : 0 } });
  return { id: ch.id, courseId, title: ch.title, position: ch.position, hidden: ch.isHidden };
}

const LESSON_SELECT = { id: true, title: true, description: true, videoUrl: true, position: true, isFree: true, hasHomework: true, homeworkVideoUrl: true, chapterId: true, createdAt: true, updatedAt: true } as const;

export async function listLessons(ctx: ApiCtx, chapterId: string) {
  await chapterFor(ctx, chapterId);
  return prisma.lesson.findMany({ where: { chapterId }, orderBy: { position: "asc" }, select: LESSON_SELECT });
}

function lessonFields(body: Record<string, unknown>, admin = false) {
  return {
    title: str(body.title, "title", 200),
    description: str(body.description, "description", 5000),
    videoUrl: videoUrl(body.videoUrl, "videoUrl", admin),
    homeworkVideoUrl: videoUrl(body.homeworkVideoUrl, "homeworkVideoUrl", admin),
    isFree: bool(body.isFree, "isFree"),
    hasHomework: bool(body.hasHomework, "hasHomework"),
  };
}

export async function createLesson(ctx: ApiCtx, body: Record<string, unknown>) {
  const chapterId = str(body.chapterId, "chapterId", 50, true)!;
  const f = lessonFields(body, !!ctx.admin);
  if (!f.title) throw new ApiError(400, 'Thiếu "title".');
  const ch = await chapterFor(ctx, chapterId);
  const pos = body.position;
  if (pos !== undefined && (typeof pos !== "number" || !Number.isInteger(pos) || pos < 0)) throw new ApiError(400, '"position" phải là số nguyên ≥ 0.');

  const lesson = await prisma.$transaction(async (tx) => {
    const count = await tx.lesson.count({ where: { chapterId } });
    const position = typeof pos === "number" ? Math.min(pos, count) : count;
    // Chèn giữa chương: dời các bài phía sau xuống 1
    if (position < count) await tx.lesson.updateMany({ where: { chapterId, position: { gte: position } }, data: { position: { increment: 1 } } });
    return tx.lesson.create({
      data: {
        chapterId,
        position,
        title: f.title!,
        description: f.description || null,
        videoUrl: f.videoUrl ?? null,
        homeworkVideoUrl: f.homeworkVideoUrl ?? null,
        isFree: f.isFree ?? false,
        hasHomework: f.hasHomework ?? false,
      },
      select: LESSON_SELECT,
    });
  });
  return { lesson, courseId: ch.courseId };
}

export async function updateLesson(ctx: ApiCtx, lessonId: string, body: Record<string, unknown>) {
  const existing = await prisma.lesson.findUnique({ where: { id: lessonId }, select: { chapterId: true } });
  if (!existing) throw new ApiError(404, "Không tìm thấy bài học.");
  const ch = await chapterFor(ctx, existing.chapterId);
  const f = lessonFields(body, !!ctx.admin);
  if (f.title === "") throw new ApiError(400, '"title" không được để trống.');
  const data = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));
  if (Object.keys(data).length === 0) throw new ApiError(400, "Không có trường nào để sửa.");
  const lesson = await prisma.lesson.update({ where: { id: lessonId }, data, select: LESSON_SELECT });
  return { lesson, courseId: ch.courseId };
}

// ---------- Chỉ mã admin (chủ web) ----------
function requireAdmin(ctx: ApiCtx) {
  if (!ctx.admin) throw new ApiError(403, "Chỉ mã của quản trị web được sửa / xoá chương và xoá bài.");
}

/** Bài / chương đã có dữ liệu học sinh (bài nộp, lượt làm đề, tiến độ) → xoá sẽ mất theo */
async function studentDataCount(lessonIds: string[]) {
  if (lessonIds.length === 0) return 0;
  const [subs, attempts, progress] = await Promise.all([
    prisma.homeworkSubmission.count({ where: { lessonId: { in: lessonIds } } }),
    prisma.studentAttempt.count({ where: { test: { lessonId: { in: lessonIds } } } }),
    prisma.progress.count({ where: { lessonId: { in: lessonIds } } }),
  ]);
  return subs + attempts + progress;
}
const guardDelete = (n: number, force: boolean) => {
  if (n > 0 && !force)
    throw new ApiError(409, `Đã có ${n} dữ liệu của học sinh (bài nộp / lượt làm đề / tiến độ) — xoá sẽ mất theo. Gửi thêm ?force=1 nếu chắc chắn.`);
};

export async function updateChapter(ctx: ApiCtx, chapterId: string, body: Record<string, unknown>) {
  requireAdmin(ctx);
  const ch = await chapterFor(ctx, chapterId);
  const title = str(body.title, "title", 200);
  if (title === "") throw new ApiError(400, '"title" không được để trống.');
  const hidden = bool(body.hidden, "hidden");
  const pos = body.position;
  if (pos !== undefined && (typeof pos !== "number" || !Number.isInteger(pos) || pos < 0)) throw new ApiError(400, '"position" phải là số nguyên ≥ 0.');
  if (title === undefined && hidden === undefined && pos === undefined) throw new ApiError(400, "Không có trường nào để sửa.");
  const updated = await prisma.$transaction(async (tx) => {
    if (typeof pos === "number") {
      // Đưa chương tới vị trí mới, đánh số lại cả khoá
      const all = await tx.chapter.findMany({ where: { courseId: ch.courseId }, orderBy: { position: "asc" }, select: { id: true } });
      const order = all.map((c) => c.id).filter((id) => id !== chapterId);
      order.splice(Math.min(pos, order.length), 0, chapterId);
      for (const [i, id] of order.entries()) await tx.chapter.update({ where: { id }, data: { position: i } });
    }
    return tx.chapter.update({
      where: { id: chapterId },
      data: { ...(title !== undefined ? { title } : {}), ...(hidden !== undefined ? { isHidden: hidden } : {}) },
    });
  });
  return { chapter: { id: updated.id, courseId: ch.courseId, title: updated.title, position: updated.position, hidden: updated.isHidden }, courseId: ch.courseId };
}

export async function deleteChapter(ctx: ApiCtx, chapterId: string, force: boolean) {
  requireAdmin(ctx);
  const ch = await chapterFor(ctx, chapterId);
  const lessons = await prisma.lesson.findMany({ where: { chapterId }, select: { id: true } });
  guardDelete(await studentDataCount(lessons.map((l) => l.id)), force);
  await prisma.chapter.delete({ where: { id: chapterId } });
  return { deleted: { chapterId, lessons: lessons.length }, courseId: ch.courseId };
}

export async function deleteLesson(ctx: ApiCtx, lessonId: string, force: boolean) {
  requireAdmin(ctx);
  const existing = await prisma.lesson.findUnique({ where: { id: lessonId }, select: { chapterId: true, position: true } });
  if (!existing) throw new ApiError(404, "Không tìm thấy bài học.");
  const ch = await chapterFor(ctx, existing.chapterId);
  guardDelete(await studentDataCount([lessonId]), force);
  await prisma.$transaction([
    prisma.lesson.delete({ where: { id: lessonId } }),
    // dồn các bài phía sau lên 1
    prisma.lesson.updateMany({ where: { chapterId: existing.chapterId, position: { gt: existing.position } }, data: { position: { decrement: 1 } } }),
  ]);
  return { deleted: { lessonId }, courseId: ch.courseId };
}
