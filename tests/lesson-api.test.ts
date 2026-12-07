/**
 * API đăng bài giảng cho công cụ ngoài (03/12/2026, docs/ai-reviews/lesson-api/PLAN.md).
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { ApiError, authenticateApiKey, checkRateLimit, createChapter, createLesson, deleteChapter, deleteLesson, generateApiKey, getLessonTest, listCourses, listLessons, updateChapter, updateLesson, uploadPdf, upsertLessonTest, youtubeUrl } from "@/lib/lesson-api";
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

describe("Tải PDF + tạo / sửa đề kèm ma trận đáp án (07/12/2026)", () => {
  const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
  const setup = async () => {
    const lesson = await fx.homeworkLesson();
    const admin = await authenticateApiKey(`Bearer ${(await keyFor({ role: "ADMIN" })).key}`);
    return { lessonId: lesson.id, admin };
  };
  const matrix = (k22 = "A") => [
    { name: "Phần 1: Trắc nghiệm", questions: [{ type: "MULTIPLE_CHOICE", correctAnswer: k22, points: 0.25 }, { type: "MULTIPLE_CHOICE", correctAnswer: "B", points: 0.25 }] },
    { name: "Phần 2: Đúng sai", questions: [{ type: "MULTIPLE_CHOICE_GROUP", points: 1, subQuestions: [{ correctAnswer: "T" }, { correctAnswer: "F" }, { correctAnswer: "Đ" }, { correctAnswer: "S" }] }] },
    { name: "Phần 3: Trả lời ngắn", questions: [{ type: "SHORT_ANSWER", correctAnswer: "520/519,62", points: 0.5 }] },
  ];

  test("tải PDF: chỉ nhận .pdf có nội dung PDF thật, trả link CDN documents/", async () => {
    const { admin } = await setup();
    let stored = "";
    const r = await uploadPdf(admin, "Đề Tinh Hoa Số 08.pdf", PDF, async (key) => { stored = key; });
    assert.match(stored, /^documents\/[0-9a-f]{20}-/);
    assert.equal(r.url, `https://cdn.teacherduc.me/${stored}`);
    await rejects(uploadPdf(admin, "a.docx", PDF, async () => undefined), 400);
    await rejects(uploadPdf(admin, "a.pdf", Buffer.from("hello"), async () => undefined), 400);
    await rejects(uploadPdf(admin, null, PDF, async () => undefined), 400);
  });

  test("tạo đề mới kèm ma trận; đọc lại đúng thứ tự, đáp án nhóm Đ/S đổi thành T/F", async () => {
    const { lessonId, admin } = await setup();
    await rejects(upsertLessonTest(admin, lessonId, { pdfUrl: "https://cdn.teacherduc.me/documents/x.pdf" }), 400); // thiếu sections
    const r = await upsertLessonTest(admin, lessonId, { pdfUrl: "https://cdn.teacherduc.me/documents/de.pdf", title: "Đề 08", duration: 90, type: "EXAM", dueDate: "2026-12-20T23:59", sections: matrix() });
    const t = r.test!;
    assert.equal(t.title, "Đề 08");
    assert.equal(t.type, "EXAM");
    assert.equal(t.dueDate?.toISOString(), "2026-12-20T16:59:00.000Z", "giờ Việt Nam");
    assert.deepEqual(t.sections.map((x) => x.questions.length), [2, 1, 1]);
    assert.deepEqual(t.sections[1].questions[0].subQuestions.map((x) => x.correctAnswer), ["T", "F", "T", "F"]);
    assert.equal(t.sections[2].questions[0].correctAnswer, "520/519,62");
  });

  test("sửa ma trận khi đã có bài làm: giữ câu cũ, chấm lại theo đáp án mới", async () => {
    const { lessonId, admin } = await setup();
    const first = (await upsertLessonTest(admin, lessonId, { pdfUrl: "https://cdn.teacherduc.me/documents/de.pdf", sections: matrix("A") })).test!;
    const q1 = first.sections[0].questions[0];
    const s = await fx.user();
    const at = await prisma.studentAttempt.create({ data: { testId: first.id, userId: s.id, score: 0, completedAt: new Date() } });
    await prisma.studentAnswer.create({ data: { attemptId: at.id, questionId: q1.id, answerProvided: "C", isCorrect: false, pointsAwarded: 0 } });
    const r = await upsertLessonTest(admin, lessonId, { sections: matrix("C") }); // sửa đáp án câu 1: A → C
    assert.equal(r.regraded, true);
    const after = (await getLessonTest(admin, lessonId)).test!;
    assert.equal(after.sections[0].questions[0].id, q1.id, "giữ id câu cũ");
    const ans = await prisma.studentAnswer.findFirstOrThrow({ where: { attemptId: at.id } });
    assert.equal(ans.isCorrect, true, "chấm lại theo đáp án mới");
    assert.ok(((await prisma.studentAttempt.findUniqueOrThrow({ where: { id: at.id } })).score ?? 0) > 0);
  });

  test("kiểm tra dữ liệu ma trận + quyền theo khoá", async () => {
    const { lessonId, admin } = await setup();
    const url = "https://cdn.teacherduc.me/documents/de.pdf";
    await rejects(upsertLessonTest(admin, lessonId, { pdfUrl: url, sections: [] }), 400);
    await rejects(upsertLessonTest(admin, lessonId, { pdfUrl: url, sections: [{ questions: [{ type: "ABC", correctAnswer: "A" }] }] }), 400);
    await rejects(upsertLessonTest(admin, lessonId, { pdfUrl: url, sections: [{ questions: [{ type: "MULTIPLE_CHOICE" }] }] }), 400);
    await rejects(upsertLessonTest(admin, lessonId, { pdfUrl: url, sections: [{ questions: [{ type: "MULTIPLE_CHOICE_GROUP", subQuestions: [{ correctAnswer: "X" }] }] }] }), 400);
    await rejects(upsertLessonTest(admin, lessonId, { pdfUrl: "http://a/b.pdf", sections: matrix() }), 400);
    await rejects(upsertLessonTest(admin, lessonId, { pdfUrl: url, duration: 0, sections: matrix() }), 400);
    const other = await fx.homeworkLesson();
    const otherCourse = (await prisma.lesson.findUniqueOrThrow({ where: { id: other.id }, select: { chapter: { select: { courseId: true } } } })).chapter.courseId;
    const limited = await authenticateApiKey(`Bearer ${(await keyFor({ courseIds: [otherCourse] })).key}`);
    await rejects(upsertLessonTest(limited, lessonId, { pdfUrl: url, sections: matrix() }), 403);
  });
});
