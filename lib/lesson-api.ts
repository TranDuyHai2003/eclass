import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { setAutoDeadlines } from "@/lib/auto-deadline";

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
  if (lesson.hasHomework) await setAutoDeadlines(lesson.id);
  return { lesson, courseId: ch.courseId };
}

export async function updateLesson(ctx: ApiCtx, lessonId: string, body: Record<string, unknown>) {
  const existing = await prisma.lesson.findUnique({ where: { id: lessonId }, select: { chapterId: true, hasHomework: true } });
  if (!existing) throw new ApiError(404, "Không tìm thấy bài học.");
  const ch = await chapterFor(ctx, existing.chapterId);
  const f = lessonFields(body, !!ctx.admin);
  if (f.title === "") throw new ApiError(400, '"title" không được để trống.');
  const data = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));
  if (Object.keys(data).length === 0) throw new ApiError(400, "Không có trường nào để sửa.");
  const lesson = await prisma.lesson.update({ where: { id: lessonId }, data, select: LESSON_SELECT });
  if (lesson.hasHomework && !existing.hasHomework) await setAutoDeadlines(lessonId);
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

// ---------- File PDF + đề kiểm tra của bài (07/12/2026: công cụ ngoài làm đề trọn gói, khỏi bấm "Allow" tải PDF) ----------
const MAX_PDF = 64 * 1024 * 1024;

/** Tải PDF (đề / lời giải) lên kho CDN → trả link để gắn vào đề. Uploader mặc định là B2 thật; test truyền hàm giả. */
export async function uploadPdf(
  ctx: ApiCtx,
  fileName: string | null,
  bytes: Buffer,
  put: (key: string, body: Buffer) => Promise<void> = putB2,
): Promise<{ url: string; size: number }> {
  void ctx;
  const name = str(fileName, "fileName", 200, true)!;
  if (!/\.pdf$/i.test(name)) throw new ApiError(400, '"fileName" phải là file .pdf');
  if (bytes.length === 0) throw new ApiError(400, "File rỗng.");
  if (bytes.length > MAX_PDF) throw new ApiError(413, "File vượt quá 64MB.");
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new ApiError(400, "Nội dung không phải file PDF.");
  const { sanitizeFileName } = await import("@/lib/b2");
  const key = `documents/${randomBytes(10).toString("hex")}-${sanitizeFileName(name)}`;
  await put(key, bytes);
  return { url: `https://cdn.teacherduc.me/${key}`, size: bytes.length };
}

async function putB2(key: string, body: Buffer) {
  const { b2Client, B2_BUCKET_NAME, validateB2Config } = await import("@/lib/b2");
  const err = validateB2Config();
  if (err) throw new ApiError(500, `Kho file chưa cấu hình: ${err}`);
  const { PutObjectCommand } = await import("@aws-sdk/client-s3");
  await b2Client.send(new PutObjectCommand({ Bucket: B2_BUCKET_NAME, Key: key, Body: body, ContentType: "application/pdf", CacheControl: "public, max-age=31536000" }));
}

const fileUrl = (v: unknown, field: string, required = false) => {
  const s = str(v, field, 1000, required);
  if (s === undefined || s === "") return s;
  try {
    if (new URL(s).protocol !== "https:") throw new Error();
  } catch {
    throw new ApiError(400, `"${field}" phải là link https (lấy từ PUT /api/v1/files).`);
  }
  return s;
};

const QTYPES = ["MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER", "ESSAY", "MULTIPLE_CHOICE_GROUP"] as const;

/** Kiểm tra ma trận đáp án gửi lên → dạng applyTestMatrix nhận (câu không gửi id = câu mới; giữ thứ tự để giữ bài làm cũ) */
function parseSections(v: unknown) {
  if (!Array.isArray(v) || v.length === 0) throw new ApiError(400, '"sections" phải là mảng ít nhất 1 phần.');
  if (v.length > 20) throw new ApiError(400, "Tối đa 20 phần.");
  let total = 0;
  return v.map((sec, si) => {
    if (!sec || typeof sec !== "object") throw new ApiError(400, `sections[${si}] không hợp lệ.`);
    const s = sec as Record<string, unknown>;
    const qs = s.questions;
    if (!Array.isArray(qs) || qs.length === 0) throw new ApiError(400, `sections[${si}].questions phải có ít nhất 1 câu.`);
    total += qs.length;
    if (total > 300) throw new ApiError(400, "Tối đa 300 câu mỗi đề.");
    return {
      id: `section-api-${si}`,
      name: str(s.name, `sections[${si}].name`, 200) || `Phần ${si + 1}`,
      questions: qs.map((q, qi) => {
        const at = `sections[${si}].questions[${qi}]`;
        if (!q || typeof q !== "object") throw new ApiError(400, `${at} không hợp lệ.`);
        const o = q as Record<string, unknown>;
        const type = typeof o.type === "string" ? o.type.toUpperCase() : "MULTIPLE_CHOICE";
        if (!(QTYPES as readonly string[]).includes(type)) throw new ApiError(400, `${at}.type phải là một trong ${QTYPES.join(", ")}.`);
        const points = o.points === undefined ? 1 : o.points;
        if (typeof points !== "number" || !Number.isFinite(points) || points < 0 || points > 100) throw new ApiError(400, `${at}.points phải là số 0–100.`);
        const subs = o.subQuestions;
        if (type === "MULTIPLE_CHOICE_GROUP") {
          if (!Array.isArray(subs) || subs.length === 0 || subs.length > 10) throw new ApiError(400, `${at}.subQuestions: câu nhóm đúng / sai cần 1–10 ý.`);
        }
        const answer = str(o.correctAnswer, `${at}.correctAnswer`, 500);
        if (type !== "ESSAY" && type !== "MULTIPLE_CHOICE_GROUP" && !answer) throw new ApiError(400, `${at}.correctAnswer bị trống.`);
        return {
          id: `parsed-api-${si}-${qi}`,
          type,
          correctAnswer: answer ?? null,
          points,
          needsManualGrading: type === "ESSAY",
          subQuestions:
            type === "MULTIPLE_CHOICE_GROUP"
              ? (subs as unknown[]).map((sq, k) => {
                  const a = str((sq as Record<string, unknown>)?.correctAnswer, `${at}.subQuestions[${k}].correctAnswer`, 5, true)!.toUpperCase();
                  if (!["T", "F", "Đ", "S"].includes(a)) throw new ApiError(400, `${at}.subQuestions[${k}].correctAnswer phải là T (đúng) hoặc F (sai).`);
                  return { id: `parsed-api-${si}-${qi}-${k}`, content: str((sq as Record<string, unknown>)?.content, "content", 300) || `Ý ${String.fromCharCode(97 + k)}`, correctAnswer: a === "Đ" ? "T" : a === "S" ? "F" : a };
                })
              : undefined,
        };
      }),
    };
  });
}

export async function lessonFor(ctx: ApiCtx, lessonId: string) {
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId }, select: { id: true, chapterId: true } });
  if (!lesson) throw new ApiError(404, "Không tìm thấy bài học.");
  const ch = await chapterFor(ctx, lesson.chapterId);
  return { ...lesson, courseId: ch.courseId };
}

export async function getLessonTest(ctx: ApiCtx, lessonId: string) {
  await lessonFor(ctx, lessonId);
  const t = await prisma.test.findUnique({
    where: { lessonId },
    select: {
      id: true, title: true, pdfUrl: true, explanation: true, duration: true, type: true, showAnswers: true, dueDate: true,
      deadlines: { select: { dueDate: true, studyClass: { select: { name: true } } } },
      _count: { select: { attempts: true } },
      sections: {
        orderBy: { position: "asc" },
        select: {
          name: true,
          questions: { orderBy: { position: "asc" }, select: { id: true, type: true, correctAnswer: true, points: true, subQuestions: { orderBy: { position: "asc" }, select: { content: true, correctAnswer: true } } } },
        },
      },
    },
  });
  if (!t) return { test: null };
  const { _count, deadlines, ...rest } = t;
  return { test: { ...rest, classDeadlines: deadlines.map((d) => ({ class: d.studyClass.name, dueDate: d.dueDate })), attemptCount: _count.attempts } };
}

/**
 * Tạo / sửa đề của bài học. Gửi "sections" = thay toàn bộ ma trận đáp án (câu thứ i giữ id câu cũ thứ i → bài làm cũ
 * của học sinh vẫn gắn đúng câu, được chấm lại theo đáp án mới). Không gửi "sections" = chỉ sửa thông tin đề.
 */
export async function upsertLessonTest(ctx: ApiCtx, lessonId: string, body: Record<string, unknown>) {
  const lesson = await lessonFor(ctx, lessonId);
  const existing = await prisma.test.findUnique({ where: { lessonId }, select: { id: true } });
  const pdfUrl = fileUrl(body.pdfUrl, "pdfUrl", !existing);
  const explanation = fileUrl(body.explanation, "explanation");
  const title = str(body.title, "title", 200);
  const duration = body.duration;
  if (duration !== undefined && (typeof duration !== "number" || !Number.isInteger(duration) || duration < 1 || duration > 600)) throw new ApiError(400, '"duration" (phút) phải là số nguyên 1–600.');
  const type = body.type === undefined ? undefined : String(body.type).toUpperCase();
  if (type !== undefined && type !== "HOMEWORK" && type !== "EXAM") throw new ApiError(400, '"type" phải là HOMEWORK (BTVN) hoặc EXAM (đề kiểm tra).');
  const showAnswers = bool(body.showAnswers, "showAnswers");
  let dueDate: Date | null | undefined;
  if (body.dueDate === null || body.dueDate === "") dueDate = null;
  else if (body.dueDate !== undefined) {
    const raw = str(body.dueDate, "dueDate", 40)!;
    // "YYYY-MM-DDTHH:mm" không có múi giờ = giờ Việt Nam
    const d = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw) ? new Date(`${raw.length === 16 ? raw + ":00" : raw}+07:00`) : new Date(raw);
    if (Number.isNaN(d.getTime())) throw new ApiError(400, '"dueDate" không hợp lệ (vd "2026-12-20T23:59" giờ Việt Nam).');
    dueDate = d;
  }
  const sections = body.sections === undefined ? undefined : parseSections(body.sections);
  if (!existing && !sections) throw new ApiError(400, 'Đề mới cần "sections" (ma trận đáp án).');

  const data = {
    ...(title !== undefined ? { title: title || null } : {}),
    ...(pdfUrl ? { pdfUrl } : {}),
    ...(explanation !== undefined ? { explanation: explanation || null } : {}),
    ...(duration !== undefined ? { duration: duration as number } : {}),
    ...(type ? { type: type as "HOMEWORK" | "EXAM" } : {}),
    ...(showAnswers !== undefined ? { showAnswers } : {}),
    ...(dueDate !== undefined ? { dueDate } : {}),
  };
  const test = existing
    ? await prisma.test.update({ where: { id: existing.id }, data })
    : await prisma.test.create({
        data: { lessonId, pdfUrl: pdfUrl!, duration: (duration as number) ?? 45, showAnswers: showAnswers ?? true, type: (type as "HOMEWORK" | "EXAM") ?? "HOMEWORK", title: title || null, explanation: explanation || null, dueDate: dueDate ?? null, userId: ctx.userId },
      });
  // Đề BTVN mới, không nói gì về hạn → web tự đặt theo lịch lớp; gửi dueDate: null = không hạn (vd đề luyện đăng loạt)
  if (!existing && test.type === "HOMEWORK" && dueDate === undefined) await setAutoDeadlines(lessonId);
  if (sections) {
    const { applyTestMatrix } = await import("@/lib/test-matrix");
    const { commitTempFile } = await import("@/lib/b2");
    await prisma.$transaction((tx) => applyTestMatrix(tx, test.id, sections, commitTempFile), { timeout: 30000, maxWait: 10000 });
  }
  // Có bài làm rồi → chấm lại theo đáp án mới; đổi hạn → cộng bù xu BTVN như khi sửa trên web
  const attempts = await prisma.studentAttempt.count({ where: { testId: test.id, completedAt: { not: null } } });
  if (sections && attempts > 0) {
    const { regradeAllAttempts } = await import("@/lib/test-regrade");
    await regradeAllAttempts(test.id);
  }
  if (dueDate !== undefined) {
    const { reconcileXuSafely } = await import("@/lib/points/reconcile");
    await reconcileXuSafely({ testId: test.id, lessonId });
  }
  return { ...(await getLessonTest(ctx, lessonId)), courseId: lesson.courseId, regraded: !!sections && attempts > 0 };
}

// ---------- Tài liệu đính kèm của bài (13/12/2026: thầy gắn PDF đã tải qua PUT /api/v1/files, khỏi mở trình duyệt) ----------
const MAX_ATTACHMENTS = 50;
const MIME: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  zip: "application/zip",
};
/** Kiểu file theo đuôi tên (giống trường type trình duyệt gửi khi thầy tải trên web) */
export function mimeFor(name: string, url: string): string {
  const ext = (/\.([a-z0-9]+)$/i.exec(name) ?? /\.([a-z0-9]+)(?:[?#]|$)/i.exec(url))?.[1]?.toLowerCase();
  return (ext && MIME[ext]) || "application/octet-stream";
}

const attachmentSelect = { id: true, name: true, url: true, type: true, createdAt: true } as const;

export async function listAttachments(ctx: ApiCtx, lessonId: string) {
  await lessonFor(ctx, lessonId);
  const attachments = await prisma.attachment.findMany({ where: { lessonId }, orderBy: { createdAt: "asc" }, select: attachmentSelect });
  return { attachments };
}

/** Gắn một file vào tab "Tài liệu đính kèm". Cùng link đã gắn rồi → trả lại bản cũ (created: false), không gắn trùng. */
export async function addAttachment(ctx: ApiCtx, lessonId: string, body: Record<string, unknown>) {
  const lesson = await lessonFor(ctx, lessonId);
  const name = str(body.name, "name", 255, true)!;
  const url = fileUrl(body.url, "url", true)!;
  const type = str(body.type, "type", 100) || mimeFor(name, url);
  const existing = await prisma.attachment.findFirst({ where: { lessonId, url }, select: attachmentSelect });
  if (existing) return { attachment: existing, created: false, courseId: lesson.courseId };
  if ((await prisma.attachment.count({ where: { lessonId } })) >= MAX_ATTACHMENTS) throw new ApiError(400, `Mỗi bài tối đa ${MAX_ATTACHMENTS} tài liệu.`);
  const attachment = await prisma.attachment.create({ data: { lessonId, name, url, type }, select: attachmentSelect });
  return { attachment, created: true, courseId: lesson.courseId };
}

// ---------- Mốc lời giải từng câu (13/12/2026: như nút Lưu ở /teacher/tests/solutions/{testId}) ----------
async function testFor(ctx: ApiCtx, testId: string) {
  const t = await prisma.test.findUnique({
    where: { id: testId },
    select: {
      id: true, lessonId: true, courseId: true, explanation: true, solutionAnchors: true,
      sections: { orderBy: { position: "asc" }, select: { questions: { orderBy: { position: "asc" }, select: { id: true } } } },
    },
  });
  if (!t) throw new ApiError(404, "Không tìm thấy đề.");
  if (t.lessonId) await lessonFor(ctx, t.lessonId);
  else if (t.courseId ? !allowedCourse(ctx, t.courseId) : ctx.courseIds.length > 0) throw new ApiError(403, "Mã API này không được sửa đề này.");
  return { ...t, questionIds: t.sections.flatMap((s) => s.questions.map((q) => q.id)) };
}

/** Mốc đang lưu + danh sách câu theo thứ tự (number = số câu trên web, cộng dồn các phần) */
export async function getSolutionMarks(ctx: ApiCtx, testId: string) {
  const { parseSolutionAnchors } = await import("@/lib/pdf-question-anchors");
  const t = await testFor(ctx, testId);
  return {
    testId: t.id,
    lessonId: t.lessonId,
    solutionPdfUrl: t.explanation,
    questions: t.questionIds.map((id, i) => ({ id, number: i + 1 })),
    marks: parseSolutionAnchors(t.solutionAnchors, t.explanation),
  };
}

/**
 * Lưu mốc lời giải: body cùng cấu trúc trang web lưu (version, algoVersion, method, pdfUrl, numPages, layout, boundaries,
 * solutionMarks, items). Khoá của items = id câu, hoặc số câu "1", "2"… (đếm cộng dồn như trên web). Làm sạch bằng đúng
 * hàm của trang web; câu không thuộc đề / mốc ngoài trang → bỏ và báo trong "skipped".
 */
export async function saveSolutionMarks(ctx: ApiCtx, testId: string, body: Record<string, unknown>) {
  const { sanitizeSolutionAnchors } = await import("@/lib/pdf-question-anchors");
  const t = await testFor(ctx, testId);
  if (!t.explanation?.trim()) throw new ApiError(400, 'Đề chưa có file PDF lời giải — gửi "explanation" qua PUT /api/v1/lessons/{lessonId}/test trước.');
  if (body.pdfUrl !== undefined && body.pdfUrl !== null && body.pdfUrl !== t.explanation) {
    throw new ApiError(409, `"pdfUrl" khác file lời giải hiện tại của đề (${t.explanation}) — mốc tính trên file khác sẽ lệch.`);
  }
  const rawItems = body.items;
  if (rawItems !== undefined && (!rawItems || typeof rawItems !== "object" || Array.isArray(rawItems))) throw new ApiError(400, '"items" phải là object { idCâu: { page, y, … } }.');
  const items: Record<string, unknown> = {};
  const idFor = (k: string) => (/^\d{1,4}$/.test(k) ? (Number(k) >= 1 ? t.questionIds[Number(k) - 1] : undefined) : k);
  const keyOf = new Map<string, string>(); // id câu → khoá gửi lên (để báo skipped đúng khoá)
  for (const [k, v] of Object.entries((rawItems ?? {}) as Record<string, unknown>)) {
    const id = idFor(k);
    if (!id || keyOf.has(id)) continue;
    items[id] = v;
    keyOf.set(id, k);
  }
  const data = sanitizeSolutionAnchors({ ...body, items }, new Set(t.questionIds));
  if (!data) throw new ApiError(400, '"numPages" phải là số nguyên 1–2000.');
  const skipped = Object.keys((rawItems ?? {}) as Record<string, unknown>).filter((k) => {
    const id = idFor(k);
    return !id || !data.items[id] || keyOf.get(id) !== k;
  });
  await prisma.test.update({ where: { id: t.id }, data: { solutionAnchors: { ...data, pdfUrl: t.explanation } } });
  return { success: true, count: Object.keys(data.items).length, skipped, lessonId: t.lessonId };
}

// ---------- Mức của câu và đáp án bẫy (29/12/2026: docs/ai-reviews/lam-lai-cau-sai/PLAN.md) ----------
export async function getTraps(ctx: ApiCtx, testId: string) {
  const [{ getTestHints }, { ALL_REASONS }, { TOPICS }] = await Promise.all([import("@/lib/redo/hints"), import("@/lib/redo/reasons"), import("@/lib/redo/topics")]);
  const t = await testFor(ctx, testId);
  const topic = new Map(TOPICS.map((x) => [x.code, `${x.name} (lớp ${x.grade})`]));
  return {
    testId: t.id,
    questions: await getTestHints(t.id),
    reasons: ALL_REASONS.filter((r) => !r.needNote && r.group.code !== "CHUA").map((r) => ({ code: r.code, label: r.label, group: r.group.label, topic: r.topic ? topic.get(r.topic) : "Bài nào cũng gặp" })),
  };
}
export async function saveTraps(ctx: ApiCtx, testId: string, body: Record<string, unknown>) {
  const { saveTestHints } = await import("@/lib/redo/hints");
  const t = await testFor(ctx, testId);
  const r = await saveTestHints(t.id, body.questions);
  if ("errors" in r) throw new ApiError(400, `Chưa lưu câu nào. ${r.errors.slice(0, 20).join(" ")}`);
  return { success: true, ...r };
}
