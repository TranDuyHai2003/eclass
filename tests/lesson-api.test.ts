/**
 * API đăng bài giảng cho công cụ ngoài (03/12/2026, docs/ai-reviews/lesson-api/PLAN.md).
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { ApiError, authenticateApiKey, checkRateLimit, createChapter, createLesson, deleteChapter, deleteLesson, generateApiKey, listCourses, listLessons, updateChapter, updateLesson, youtubeUrl } from "@/lib/lesson-api";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});

async function keyFor(opts: { role?: "TEACHER" | "ADMIN" | "STUDENT"; courseIds?: string[]; revoked?: boolean } = {}) {
  const owner = await fx.user({ role: opts.role ?? "TEACHER" });
  const k = generateApiKey();
  await prisma.apiKey.create({ data: { name: "thử", prefix: k.prefix, keyHash: k.keyHash, userId: owner.id, courseIds: opts.courseIds ?? [], revokedAt: opts.revoked ? new Date() : null } });
  return { key: k.key, owner };
}
const rejects = async (p: Promise<unknown>, status: number) => {
  await assert.rejects(p, (e: unknown) => e instanceof ApiError && e.status === status);
};

describe("Xác thực mã API", () => {
  test("đúng mã → được; sai / thiếu / thu hồi / chủ mã là học sinh → 401; DB không lưu mã gốc", async () => {
    const { key, owner } = await keyFor();
    const ctx = await authenticateApiKey(`Bearer ${key}`);
    assert.equal(ctx.userId, owner.id);
    const row = await prisma.apiKey.findFirst({ where: { userId: owner.id } });
    assert.notEqual(row?.keyHash, key);
    assert.ok(!JSON.stringify(row).includes(key.slice(4)), "không lưu mã gốc");
    await rejects(authenticateApiKey(undefined), 401);
    await rejects(authenticateApiKey(`Bearer ${key}x`), 401);
    await rejects(authenticateApiKey(`Bearer ${(await keyFor({ revoked: true })).key}`), 401);
    await rejects(authenticateApiKey(`Bearer ${(await keyFor({ role: "STUDENT" })).key}`), 401);
  });
  test("giới hạn 120 yêu cầu / phút", () => {
    const id = `rl-${Date.now()}`;
    for (let i = 0; i < 120; i++) checkRateLimit(id, 1000);
    assert.throws(() => checkRateLimit(id, 1000), (e: unknown) => e instanceof ApiError && e.status === 429);
    checkRateLimit(id, 1000 + 61_000); // sang phút sau
  });
});

describe("Đăng chương / bài học", () => {
  test("mã giới hạn khoá: chỉ thấy và đăng vào khoá được giao; khoá khác → 403", async () => {
    const a = await fx.homeworkLesson();
    const b = await fx.homeworkLesson();
    const chA = (await prisma.lesson.findUniqueOrThrow({ where: { id: a.id }, select: { chapter: { select: { id: true, courseId: true } } } })).chapter;
    const chB = (await prisma.lesson.findUniqueOrThrow({ where: { id: b.id }, select: { chapter: { select: { id: true, courseId: true } } } })).chapter;
    const { key } = await keyFor({ courseIds: [chA.courseId] });
    const ctx = await authenticateApiKey(`Bearer ${key}`);
    const courses = await listCourses(ctx);
    assert.deepEqual(courses.map((c) => c.id), [chA.courseId]);
    await rejects(createLesson(ctx, { chapterId: chB.id, title: "x" }), 403);
    await rejects(createChapter(ctx, { courseId: chB.courseId, title: "x" }), 403);
    await rejects(listLessons(ctx, chB.id), 403);
  });

  test("tạo chương cuối khoá, tạo bài cuối chương / chèn giữa (bài sau dời xuống), sửa bài", async () => {
    const seed = await fx.homeworkLesson();
    const courseId = (await prisma.lesson.findUniqueOrThrow({ where: { id: seed.id }, select: { chapter: { select: { courseId: true } } } })).chapter.courseId;
    const ctx = await authenticateApiKey(`Bearer ${(await keyFor()).key}`);
    const ch = await createChapter(ctx, { courseId, title: "  Chương API  " });
    assert.equal(ch.title, "Chương API");
    assert.equal(ch.position, 1, "sau chương có sẵn");
    const l1 = (await createLesson(ctx, { chapterId: ch.id, title: "Bài 1", videoUrl: "https://youtu.be/abc123" })).lesson;
    const l3 = (await createLesson(ctx, { chapterId: ch.id, title: "Bài 3", hasHomework: true })).lesson;
    const l2 = (await createLesson(ctx, { chapterId: ch.id, title: "Bài 2", position: 1 })).lesson;
    const list = await listLessons(ctx, ch.id);
    assert.deepEqual(list.map((l) => l.title), ["Bài 1", "Bài 2", "Bài 3"]);
    assert.deepEqual(list.map((l) => l.position), [0, 1, 2]);
    assert.equal(list[2].hasHomework, true);
    const up = (await updateLesson(ctx, l2.id, { title: "Bài 2 (sửa)", videoUrl: "https://www.youtube.com/watch?v=xyz" })).lesson;
    assert.equal(up.title, "Bài 2 (sửa)");
    assert.equal(up.videoUrl, "https://www.youtube.com/watch?v=xyz");
    assert.equal((await updateLesson(ctx, l1.id, { videoUrl: "" })).lesson.videoUrl, null, '"" = bỏ video');
    void l3;
  });

  test("kiểm tra dữ liệu: thiếu tên, link không phải YouTube / http, position âm, sửa không có trường → 400; bài không tồn tại → 404", async () => {
    const seed = await fx.homeworkLesson();
    const chapterId = (await prisma.lesson.findUniqueOrThrow({ where: { id: seed.id }, select: { chapterId: true } })).chapterId;
    const ctx = await authenticateApiKey(`Bearer ${(await keyFor()).key}`);
    await rejects(createLesson(ctx, { chapterId }), 400);
    await rejects(createLesson(ctx, { chapterId, title: "x", videoUrl: "https://vimeo.com/1" }), 400);
    await rejects(createLesson(ctx, { chapterId, title: "x", videoUrl: "http://youtu.be/abc" }), 400);
    await rejects(createLesson(ctx, { chapterId, title: "x", position: -1 }), 400);
    await rejects(createLesson(ctx, { chapterId, title: "x", isFree: "yes" }), 400);
    await rejects(updateLesson(ctx, seed.id, {}), 400);
    await rejects(updateLesson(ctx, "khong-co", { title: "x" }), 404);
    await rejects(createLesson(ctx, { chapterId: "khong-co", title: "x" }), 404);
    assert.equal(youtubeUrl("https://m.youtube.com/watch?v=1", "v"), "https://m.youtube.com/watch?v=1");
  });
});

describe("Mã của admin (chủ web) — bỏ giới hạn (thầy chốt 03/12/2026)", () => {
  const setup = async () => {
    const seed = await fx.homeworkLesson();
    const { chapterId, chapter } = await prisma.lesson.findUniqueOrThrow({ where: { id: seed.id }, select: { chapterId: true, chapter: { select: { courseId: true } } } });
    const admin = await authenticateApiKey(`Bearer ${(await keyFor({ role: "ADMIN" })).key}`);
    const teacher = await authenticateApiKey(`Bearer ${(await keyFor()).key}`);
    return { seed, chapterId, courseId: chapter.courseId, admin, teacher };
  };

  test("không giới hạn tốc độ; nhận mọi link video http(s) (mã giáo viên vẫn chỉ YouTube)", async () => {
    const { chapterId, admin, teacher } = await setup();
    assert.equal(admin.admin, true);
    for (let i = 0; i < 300; i++) checkRateLimit(admin.keyId, 5000, 120, true);
    const l = (await createLesson(admin, { chapterId, title: "Vimeo", videoUrl: "https://vimeo.com/123" })).lesson;
    assert.equal(l.videoUrl, "https://vimeo.com/123");
    await rejects(createLesson(teacher, { chapterId, title: "x", videoUrl: "https://vimeo.com/1" }), 400);
    await rejects(createLesson(admin, { chapterId, title: "x", videoUrl: "ftp://a/b" }), 400);
  });

  test("sửa chương (tên, ẩn / hiện, vị trí) và xoá bài / chương; mã giáo viên → 403", async () => {
    const { chapterId, courseId, admin, teacher } = await setup();
    const c2 = await createChapter(admin, { courseId, title: "Chương B" });
    const up = await updateChapter(admin, c2.id, { title: "Chương B (sửa)", hidden: true, position: 0 });
    assert.equal(up.chapter.title, "Chương B (sửa)");
    assert.equal(up.chapter.hidden, true);
    const order = await prisma.chapter.findMany({ where: { courseId }, orderBy: { position: "asc" }, select: { id: true } });
    assert.deepEqual(order.map((c) => c.id), [c2.id, chapterId], "chương B lên đầu");
    await rejects(updateChapter(teacher, c2.id, { title: "x" }), 403);

    const a = (await createLesson(admin, { chapterId: c2.id, title: "A" })).lesson;
    const b = (await createLesson(admin, { chapterId: c2.id, title: "B" })).lesson;
    await rejects(deleteLesson(teacher, a.id, false), 403);
    await deleteLesson(admin, a.id, false);
    const left = await listLessons(admin, c2.id);
    assert.deepEqual(left.map((l) => [l.id, l.position]), [[b.id, 0]], "bài sau dồn lên");
    await deleteChapter(admin, c2.id, false);
    assert.equal(await prisma.chapter.count({ where: { id: c2.id } }), 0);
  });

  test("bài / chương đã có dữ liệu học sinh → xoá bị chặn (409) trừ khi force", async () => {
    const { seed, chapterId, admin } = await setup();
    const s = await fx.user();
    await prisma.homeworkSubmission.create({ data: { userId: s.id, lessonId: seed.id, attachments: [] } });
    await rejects(deleteLesson(admin, seed.id, false), 409);
    await rejects(deleteChapter(admin, chapterId, false), 409);
    await deleteLesson(admin, seed.id, true);
    assert.equal(await prisma.lesson.count({ where: { id: seed.id } }), 0);
  });
});
