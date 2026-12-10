/**
 * Hỏi AI (docs/ai-reviews/ai-tim-bai/PLAN.md GĐ 2): quyền theo khoá, đường tắt map không tính lượt, hạn mức theo ngày VN,
 * tìm ứng viên vector + chữ (pgvector + pg_trgm), AI tắt → 503, ảnh ngoài CDN → 400, ghi click, trạng thái. AI giả lập, không gọi mạng.
 */
import { test, describe, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { ask, AskError, askStatus, recordClick } from "@/lib/ai/ask";
import { lessonVideoFor, questionMapStatus } from "@/lib/ai/lookup";
import { aiStats, setAiLogFlag } from "@/lib/ai/stats";
import { createFakeProvider, bagOfWordsVector } from "@/lib/ai/fake";
import { setAiProvider } from "@/lib/ai/provider";
import { configureEmbedQueue, embedPending } from "@/lib/ai/embed-queue";
import { invalidateAiConfigCache, writeAiConfig, AI_CONFIG_KEY } from "@/lib/ai/config";
import { startOfDayVN, resetIpRate, checkIpRate } from "@/lib/ai/quota";
import { findCandidates } from "@/lib/ai/search";
import { authenticateApiKey, generateApiKey, upsertLessonTest } from "@/lib/lesson-api";
import { replaceSegments, replaceTestVideoMap } from "@/lib/segment-api";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
before(() => {
  configureEmbedQueue({ autoSweep: false });
  setAiProvider(createFakeProvider());
});
after(async () => {
  setAiProvider(undefined);
  await prisma.gameConfig.deleteMany({ where: { key: AI_CONFIG_KEY } });
  invalidateAiConfigCache();
  await fx.cleanup();
  await disconnect();
});

const rejects = async (p: Promise<unknown>, code: string) => {
  await assert.rejects(p, (e: unknown) => e instanceof AskError && e.code === code, `cần lỗi ${code}`);
};

/** Khoá gắn lớp A, bài có video + 3 đoạn (đã embed) + đề 2 câu, câu 1 nối đoạn "đơn điệu" */
async function setup() {
  const clsA = await fx.cls();
  const clsB = await fx.cls();
  const lesson = await fx.homeworkLesson({ classIds: [clsA.id] });
  await prisma.lesson.update({ where: { id: lesson.id }, data: { videoUrl: "https://youtu.be/abc123def45" } });
  const owner = await fx.user({ role: "TEACHER" });
  const k = generateApiKey();
  await prisma.apiKey.create({ data: { name: "t", prefix: k.prefix, keyHash: k.keyHash, userId: owner.id } });
  const ctx = await authenticateApiKey(`Bearer ${k.key}`);
  await replaceSegments(ctx, lesson.id, {
    videoSource: "LECTURE",
    segments: [
      { startSec: 100, endSec: 400, title: "VD1: Xét tính đơn điệu bằng đạo hàm", exampleLatex: "Xét tính đơn điệu của hàm số $y = x^3 - 3x^2 + 2$", summary: "Tính đạo hàm, xét dấu", tags: ["đơn điệu", "đạo hàm"] },
      { startSec: 500, endSec: 800, title: "VD2: Phương trình lượng giác cơ bản", exampleLatex: "Giải phương trình $\\sin x = \\frac{1}{2}$", summary: "Dùng công thức nghiệm", tags: ["lượng giác"] },
      { startSec: 900, endSec: 1200, title: "VD3: Góc giữa đường thẳng và mặt phẳng", exampleLatex: "Cho hình chóp S.ABCD", summary: "Hình chiếu vuông góc", tags: ["hình không gian"] },
    ],
  });
  await embedPending();
  await upsertLessonTest(ctx, lesson.id, { pdfUrl: "https://cdn.teacherduc.me/x.pdf", sections: [{ name: "P1", questions: [{ type: "MULTIPLE_CHOICE", correctAnswer: "A" }, { type: "MULTIPLE_CHOICE", correctAnswer: "B" }] }] });
  await replaceTestVideoMap(ctx, lesson.id, { map: [{ question: 1, segmentIndex: 0 }] });
  const qs = await prisma.question.findMany({ where: { section: { test: { lessonId: lesson.id } } }, orderBy: { position: "asc" }, select: { id: true } });
  const segs = await prisma.videoSegment.findMany({ where: { lessonId: lesson.id }, orderBy: { position: "asc" }, select: { id: true, title: true } });
  const studentA = await fx.user({ classId: clsA.id });
  const studentB = await fx.user({ classId: clsB.id });
  return { lesson, qs, segs, studentA, studentB, clsA };
}

describe("Hạn mức & giờ VN", () => {
  test("startOfDayVN: 23:30 UTC 9/12 = 06:30 VN 10/12 → đầu ngày 10/12 VN = 17:00 UTC 9/12", () => {
    assert.equal(startOfDayVN(new Date("2026-12-09T23:30:00Z")).toISOString(), "2026-12-09T17:00:00.000Z");
    assert.equal(startOfDayVN(new Date("2026-12-09T16:59:00Z")).toISOString(), "2026-12-08T17:00:00.000Z");
  });
  test("giới hạn IP 60 / 15 phút", () => {
    resetIpRate();
    for (let i = 0; i < 200; i++) assert.ok(checkIpRate("1.2.3.4", 1000));
    assert.equal(checkIpRate("1.2.3.4", 1000), false);
    assert.ok(checkIpRate("1.2.3.4", 1000 + 16 * 60_000));
    resetIpRate();
  });
});

describe("Tìm ứng viên", () => {
  test("lọc theo khoá: học sinh lớp B không thấy đoạn của khoá lớp A; vector + chữ gộp, đoạn đúng dạng đứng đầu", async () => {
    const { lesson, segs } = await setup();
    const courseId = (await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id }, select: { chapter: { select: { courseId: true } } } })).chapter.courseId;
    const q = "Xét tính đơn điệu của hàm số y = x^3 + 3x";
    const hits = await findCandidates({ vector: bagOfWordsVector(q), text: q, courseIds: [courseId], limit: 12 });
    assert.ok(hits.length >= 1);
    assert.equal(hits[0].id, segs[0].id, `đoạn đầu phải là đơn điệu, nhận ${hits[0].title}`);
    assert.ok(hits.every((h) => h.lessonId === lesson.id));
    assert.deepEqual(await findCandidates({ vector: bagOfWordsVector(q), text: q, courseIds: ["khoa-khac"] }), []);
    assert.deepEqual(await findCandidates({ vector: bagOfWordsVector(q), text: q, courseIds: [] }), []);
    // limit rộng: DB test dùng chung, các file chạy song song cũng có đoạn "đơn điệu" (điểm chữ bằng nhau)
    const all = await findCandidates({ text: "đơn điệu", courseIds: null, limit: 500 });
    assert.ok(all.some((h) => h.id === segs[0].id), "courseIds null = mọi khoá");
  });
});

describe("Hỏi AI", () => {
  test("gõ đề → AI chọn đoạn đúng dạng, có gợi ý, trừ 1 lượt; log ghi đủ", async () => {
    const { lesson, segs, studentA } = await setup();
    const r = await ask({ userId: studentA.id, source: "chat", text: "Xét tính đơn điệu của hàm số y = x^3 - 3x" });
    assert.equal(r.kind, "ai");
    assert.ok(r.guide && r.guide.length > 10);
    assert.equal(r.videos[0]?.segmentId, segs[0].id);
    assert.equal(r.videos[0].lessonId, lesson.id);
    assert.equal(r.videos[0].startSec, 100);
    assert.ok(!("url" in r.videos[0]) && !JSON.stringify(r.videos).includes("youtu"), "không lộ link video");
    assert.equal(r.remaining, r.limit - 1);
    const log = await prisma.aiChatLog.findUniqueOrThrow({ where: { id: r.logId } });
    assert.equal(log.usedAi, true);
    assert.equal(log.ok, true);
    assert.deepEqual(log.segmentIds, r.videos.map((v) => v.segmentId));
    assert.equal(log.answer, r.guide);
  });

  test("học sinh lớp khác: hỏi câu của khoá lớp A → FORBIDDEN; gõ đề → không có đoạn nào (kho rỗng với bạn ấy)", async () => {
    const { qs, studentB } = await setup();
    await rejects(ask({ userId: studentB.id, source: "button", questionId: qs[0].id }), "FORBIDDEN");
    const r = await ask({ userId: studentB.id, source: "chat", text: "Xét tính đơn điệu của hàm số" });
    assert.equal(r.videos.length, 0);
    assert.match(r.guide ?? "", /Chưa thấy video/);
  });

  test("câu đã nối sẵn → trả map ngay, không gọi AI, không trừ lượt; wantGuide → gọi AI, đoạn nối sẵn đứng trước", async () => {
    const { qs, segs, studentA } = await setup();
    const before = (await askStatus(studentA.id)).remaining;
    const r = await ask({ userId: studentA.id, source: "button", questionId: qs[0].id });
    assert.equal(r.kind, "map");
    assert.equal(r.guide, null);
    assert.deepEqual(r.videos.map((v) => v.segmentId), [segs[0].id]);
    assert.equal(r.remaining, before, "đường tắt không trừ lượt");
    const r2 = await ask({ userId: studentA.id, source: "button", questionId: qs[0].id, text: "giải phương trình lượng giác sin x", wantGuide: true });
    assert.equal(r2.kind, "ai");
    assert.equal(r2.videos[0].segmentId, segs[0].id, "đoạn thầy nối đứng trước");
    assert.ok(r2.videos.some((v) => v.segmentId === segs[1].id), "AI thêm đoạn lượng giác");
    assert.equal(r2.remaining, before - 1);
    // câu chưa nối, không gõ gì → INPUT
    await rejects(ask({ userId: studentA.id, source: "button", questionId: qs[1].id }), "INPUT");
    await rejects(ask({ userId: studentA.id, source: "button", questionId: "khong-co" }), "INPUT");
  });

  test("hạn mức theo ngày: limit 2 → lượt 3 bị QUOTA (map vẫn được), sang ngày VN mới lại hỏi được; lỗi AI không trừ lượt", async () => {
    const { qs, studentA } = await setup();
    await writeAiConfig({ enabled: true, dailyLimit: 2 }, studentA.id);
    const t0 = new Date("2026-12-10T05:00:00Z"); // 12:00 VN 10/12
    await ask({ userId: studentA.id, source: "chat", text: "đơn điệu" }, t0);
    const r2 = await ask({ userId: studentA.id, source: "chat", text: "lượng giác" }, t0);
    assert.equal(r2.remaining, 0);
    await rejects(ask({ userId: studentA.id, source: "chat", text: "hình không gian" }, t0), "QUOTA");
    assert.equal((await ask({ userId: studentA.id, source: "button", questionId: qs[0].id }, t0)).kind, "map");
    const next = new Date("2026-12-10T17:30:00Z"); // 00:30 VN 11/12
    assert.equal((await ask({ userId: studentA.id, source: "chat", text: "đơn điệu" }, next)).remaining, 1);
    // AI lỗi → UPSTREAM, log ok=false, không tính lượt
    setAiProvider({ ...createFakeProvider(), async answer() { throw new Error("bận"); } });
    await rejects(ask({ userId: studentA.id, source: "chat", text: "đơn điệu" }, next), "UPSTREAM");
    setAiProvider(createFakeProvider());
    assert.equal((await askStatus(studentA.id, next)).remaining, 1);
    await writeAiConfig({ enabled: true, dailyLimit: 15 }, studentA.id);
  });

  test("AI tắt (không khoá / admin tắt) → DISABLED nhưng map sẵn vẫn trả; ảnh ngoài CDN → INPUT; chưa duyệt → FORBIDDEN", async () => {
    const { qs, studentA } = await setup();
    setAiProvider(null);
    await rejects(ask({ userId: studentA.id, source: "chat", text: "đơn điệu" }), "DISABLED");
    assert.equal((await ask({ userId: studentA.id, source: "button", questionId: qs[0].id })).kind, "map");
    assert.equal((await askStatus(studentA.id)).enabled, false);
    setAiProvider(createFakeProvider());
    await writeAiConfig({ enabled: false, dailyLimit: 15 }, studentA.id);
    await rejects(ask({ userId: studentA.id, source: "chat", text: "đơn điệu" }), "DISABLED");
    await writeAiConfig({ enabled: true, dailyLimit: 15 }, studentA.id);
    await rejects(ask({ userId: studentA.id, source: "chat", imageUrl: "https://evil.example/x.png" }), "INPUT");
    const pending = await fx.user({ isApproved: false });
    await rejects(ask({ userId: pending.id, source: "chat", text: "đơn điệu" }), "FORBIDDEN");
  });

  test("ghi click chỉ với đoạn thuộc lượt hỏi của chính mình; trạng thái có lịch sử kèm thẻ video", async () => {
    const { segs, studentA, studentB } = await setup();
    const r = await ask({ userId: studentA.id, source: "chat", text: "Xét tính đơn điệu của hàm số" });
    assert.equal(await recordClick(studentB.id, r.logId, segs[0].id), false);
    assert.equal(await recordClick(studentA.id, r.logId, segs[2].id), false, "đoạn không trong lượt");
    assert.equal(await recordClick(studentA.id, r.logId, segs[0].id), true);
    assert.equal((await prisma.aiChatLog.findUniqueOrThrow({ where: { id: r.logId } })).clickedId, segs[0].id);
    const st = await askStatus(studentA.id);
    assert.equal(st.enabled, true);
    assert.equal(st.history[0].id, r.logId);
    assert.equal(st.history[0].videos[0].segmentId, segs[0].id);
    assert.ok(!JSON.stringify(st).includes("youtu"), "trạng thái không lộ link video");
  });
});

describe("GĐ 3: nút cạnh câu, Mini-Player, thống kê thầy", () => {
  test("questionMapStatus: câu 1 đã nối, câu 2 chưa; lớp khác → rỗng; AI tắt → enabled=false nhưng map vẫn trả", async () => {
    const { lesson, qs, studentA, studentB } = await setup();
    const testId = (await prisma.test.findUniqueOrThrow({ where: { lessonId: lesson.id }, select: { id: true } })).id;
    await writeAiConfig({ enabled: true, dailyLimit: 15 }, studentA.id);
    const a = await questionMapStatus(studentA.id, testId);
    assert.equal(a.enabled, true);
    assert.deepEqual(a.mapped, [qs[0].id]);
    assert.deepEqual((await questionMapStatus(studentB.id, testId)).mapped, [], "lớp B không thấy đề của khoá lớp A");
    assert.deepEqual((await questionMapStatus(studentA.id, "khong-co")).mapped, []);
    await writeAiConfig({ enabled: false, dailyLimit: 15 }, studentA.id);
    const off = await questionMapStatus(studentA.id, testId);
    assert.equal(off.enabled, false);
    assert.deepEqual(off.mapped, [qs[0].id]);
    await writeAiConfig({ enabled: true, dailyLimit: 15 }, studentA.id);
  });

  test("lessonVideoFor: trả link video bài giảng / BTVN theo quyền khoá; không có video → null", async () => {
    const { lesson, studentA, studentB } = await setup();
    const v = await lessonVideoFor(studentA.id, lesson.id, "LECTURE");
    assert.equal(v?.url, "https://youtu.be/abc123def45");
    assert.equal(await lessonVideoFor(studentA.id, lesson.id, "HOMEWORK"), null, "bài chưa có video chữa BTVN");
    assert.equal(await lessonVideoFor(studentB.id, lesson.id, "LECTURE"), null, "lớp B không được xem");
    assert.equal(await lessonVideoFor(studentA.id, "khong-co", "LECTURE"), null);
  });

  test("aiStats: đếm lượt / gọi AI / nối sẵn / không tìm thấy / click, top câu + top đoạn, lọc lớp, cờ gợi ý sai", async () => {
    const { qs, segs, studentA, studentB, clsA } = await setup();
    const now = new Date();
    const r1 = await ask({ userId: studentA.id, source: "button", questionId: qs[0].id }, now); // map, 0 đ
    const r2 = await ask({ userId: studentA.id, source: "chat", text: "Xét tính đơn điệu của hàm số" }, now); // AI, có đoạn
    await recordClick(studentA.id, r2.logId, segs[0].id);
    await ask({ userId: studentA.id, source: "button", questionId: qs[0].id }, now); // map lần 2
    await ask({ userId: studentA.id, source: "button", questionId: qs[1].id, text: "Giải phương trình lượng giác" }, now); // câu 2 chưa nối → AI
    await ask({ userId: studentA.id, source: "chat", text: "zzzz qqqq" }, now); // AI không tìm thấy
    // Học sinh lớp B: không có đoạn nào trong kho của bạn ấy → không tìm thấy, lượt tính vào lớp B
    await ask({ userId: studentB.id, source: "chat", text: "đơn điệu" }, now);
    // Lượt cũ ngoài 7 ngày không tính
    await prisma.aiChatLog.create({ data: { userId: studentA.id, source: "chat", usedAi: true, ok: true, createdAt: new Date(now.getTime() - 8 * 86_400_000) } });

    const all = await aiStats({ days: 7 }, new Date(now.getTime() + 1000));
    assert.ok(all.totals.asks >= 6);
    const a = await aiStats({ days: 7, classId: clsA.id }, new Date(now.getTime() + 1000));
    assert.equal(a.totals.asks, 5);
    assert.equal(a.totals.mapHits, 2);
    assert.equal(a.totals.aiCalls, 3);
    assert.equal(a.totals.notFound, 1);
    assert.equal(a.totals.clicks, 1);
    assert.equal(a.totals.students, 1);
    assert.equal(a.topQuestions[0]?.questionId, qs[0].id);
    assert.equal(a.topQuestions[0]?.count, 2);
    assert.match(a.topQuestions[0]?.label ?? "", /Câu 1/);
    assert.equal(a.topQuestions[1]?.questionId, qs[1].id);
    assert.equal(a.topSegments[0]?.segmentId, segs[0].id);
    assert.equal(a.topSegments[0]?.count, 1);
    assert.equal(a.recent.length, 5);
    assert.equal(a.recent[0].className, clsA.name);
    const mapRow = a.recent.find((r) => r.id === r1.logId)!;
    assert.equal(mapRow.usedAi, false);
    assert.equal(mapRow.videos[0]?.segmentId, segs[0].id);
    assert.match(mapRow.question?.label ?? "", /Câu 1/);
    assert.ok(!JSON.stringify(a).includes("youtu"), "thống kê không chứa link video");

    const b = await aiStats({ days: 30, classId: (await prisma.user.findUniqueOrThrow({ where: { id: studentB.id }, select: { classId: true } })).classId }, new Date(now.getTime() + 1000));
    assert.equal(b.totals.asks, 1);
    assert.equal(b.totals.notFound, 1);
    assert.deepEqual(b.topSegments, []);

    await setAiLogFlag(r2.logId, true);
    assert.equal((await prisma.aiChatLog.findUniqueOrThrow({ where: { id: r2.logId } })).flagged, true);
    assert.equal((await aiStats({ days: 7, classId: clsA.id }, new Date(now.getTime() + 1000))).totals.flagged, 1);
    await setAiLogFlag(r2.logId, false);
    assert.equal((await aiStats({ days: 7, classId: clsA.id }, new Date(now.getTime() + 1000))).totals.flagged, 0);
    await assert.rejects(setAiLogFlag("khong-co", true));
  });
});
