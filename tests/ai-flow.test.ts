/**
 * Luồng nghiệp vụ Trợ lý AI định vị video (docs/ai-reviews/ai-tim-bai/PLAN.md, GĐ 1→3) chạy nối tiếp như đời thật:
 *   thầy đẩy đoạn video từ tdk.py (API v1) → embedding → nối câu ↔ đoạn → học sinh bấm nút cạnh câu / gõ đề / gửi ảnh
 *   → hạn mức theo ngày → bấm xem video → thầy đẩy lại đoạn (giữ id, mất map khi đổi chữ) → xoá đoạn → thống kê thầy
 *   → đánh dấu gợi ý sai → tắt AI. Kèm các ca biên: khoá lớp khác, chương ẩn, chưa duyệt, thầy hỏi, ảnh lỗi, IP dồn.
 * AI giả lập (lib/ai/fake.ts), không gọi mạng; ảnh được giả bằng fetch stub.
 */
import { test, describe, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { ask, AskError, askStatus, recordClick } from "@/lib/ai/ask";
import { inLiveExam, lessonVideoFor, questionMapStatus } from "@/lib/ai/lookup";
import { aiStats, setAiLogFlag } from "@/lib/ai/stats";
import { createFakeProvider } from "@/lib/ai/fake";
import { getAi, setAiProvider } from "@/lib/ai/provider";
import { configureEmbedQueue, embedPending, readEmbedding } from "@/lib/ai/embed-queue";
import { invalidateAiConfigCache, writeAiConfig, AI_CONFIG_KEY } from "@/lib/ai/config";
import { resetIpRate, startOfDayVN } from "@/lib/ai/quota";
import { findCandidates, mergeRanked, visibleCourseIds } from "@/lib/ai/search";
import { ApiError, authenticateApiKey, generateApiKey, upsertLessonTest, type ApiCtx } from "@/lib/lesson-api";
import { deleteSegments, getTestVideoMap, listSegments, replaceSegments, replaceTestVideoMap, segmentHash } from "@/lib/segment-api";
import { fmtSec, isMiniPlayerPage, watchHref } from "@/components/ai/ask-ui";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
const LIMIT = 15;
let savedConfig: unknown = null;
const realFetch = globalThis.fetch;

before(async () => {
  configureEmbedQueue({ autoSweep: false });
  setAiProvider(createFakeProvider());
  savedConfig = (await prisma.gameConfig.findUnique({ where: { key: AI_CONFIG_KEY } }))?.value ?? null;
  resetIpRate();
});
after(async () => {
  setAiProvider(undefined);
  globalThis.fetch = realFetch;
  if (savedConfig) await prisma.gameConfig.upsert({ where: { key: AI_CONFIG_KEY }, create: { key: AI_CONFIG_KEY, value: savedConfig as object }, update: { value: savedConfig as object } });
  else await prisma.gameConfig.deleteMany({ where: { key: AI_CONFIG_KEY } });
  invalidateAiConfigCache();
  await fx.cleanup();
  await disconnect();
});

const rejects = async (p: Promise<unknown>, code: string, msgRe?: RegExp) => {
  await assert.rejects(p, (e: unknown) => {
    if (!(e instanceof AskError) || e.code !== code) return false;
    if (msgRe) assert.match(e.message, msgRe);
    return true;
  }, `cần lỗi ${code}`);
};
const apiRejects = async (p: Promise<unknown>, status: number, msgRe?: RegExp) => {
  await assert.rejects(p, (e: unknown) => e instanceof ApiError && e.status === status && (!msgRe || msgRe.test(e.message)), `cần ApiError ${status}`);
};
const YT = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
const YT_HW = "https://youtu.be/dQw4w9WgXcQ";

// ---------- Dữ liệu dùng chung cả luồng ----------
type U = { id: string; role: string };
const S = {} as {
  clsA: { id: string; name: string };
  clsB: { id: string; name: string };
  ctx: ApiCtx;
  courseA: string;
  L1: string; // bài giảng + video chữa BTVN, có đề
  L2: string; // bài khác cùng khoá (tích phân)
  L3: string; // bài trong chương ẩn (cũng "đơn điệu")
  LB: string; // khoá lớp B ("đơn điệu")
  testId: string;
  q: string[]; // 3 câu: P1 câu 1, P1 câu 2, P2 câu 1
  lec: { id: string; title: string }[]; // 3 đoạn LECTURE của L1
  hw: { id: string; title: string }[]; // 2 đoạn HOMEWORK của L1
  l2seg: string;
  l3seg: string;
  lbseg: string;
  sA: U;
  sB: U;
  sNone: U;
  pending: U;
  teacher: U;
  admin: U;
  logs: { mapQ1?: string; aiA?: string; aiL2?: string; q2?: string; q1guide?: string; img?: string };
};

async function lessonIn(chapterId: string, title: string, videoUrl: string | null, extra: Record<string, unknown> = {}) {
  return prisma.lesson.create({ data: { title, chapterId, isPublished: true, videoUrl, ...extra } });
}

describe("Chuẩn bị dữ liệu (thầy, lớp, khoá, bài, học sinh)", () => {
  test("tạo khoá lớp A (3 bài, 1 chương ẩn), khoá lớp B, học sinh các loại, mã API", async () => {
    S.clsA = await fx.cls();
    S.clsB = await fx.cls();
    const l1 = await fx.homeworkLesson({ classIds: [S.clsA.id] });
    await prisma.lesson.update({ where: { id: l1.id }, data: { title: "Bài 1: Tính đơn điệu", videoUrl: YT } });
    const ch1 = await prisma.chapter.findUniqueOrThrow({ where: { id: l1.chapterId } });
    S.courseA = ch1.courseId;
    S.L1 = l1.id;
    S.L2 = (await lessonIn(ch1.id, "Bài 2: Tích phân", YT)).id;
    const hidden = await prisma.chapter.create({ data: { title: `${fx.tag} chương ẩn`, courseId: ch1.courseId, isPublished: true, isHidden: true } });
    S.L3 = (await lessonIn(hidden.id, "Bài ẩn: Đơn điệu nâng cao", YT)).id;
    const lb = await fx.homeworkLesson({ classIds: [S.clsB.id] });
    await prisma.lesson.update({ where: { id: lb.id }, data: { title: "Lớp B: Đơn điệu", videoUrl: YT } });
    S.LB = lb.id;

    const owner = await fx.user({ role: "TEACHER" });
    const k = generateApiKey();
    await prisma.apiKey.create({ data: { name: "tdk.py", prefix: k.prefix, keyHash: k.keyHash, userId: owner.id } });
    S.ctx = await authenticateApiKey(`Bearer ${k.key}`);

    S.sA = await fx.user({ classId: S.clsA.id });
    S.sB = await fx.user({ classId: S.clsB.id });
    S.sNone = await fx.user();
    S.pending = await fx.user({ isApproved: false, classId: S.clsA.id });
    S.teacher = await fx.user({ role: "TEACHER" });
    S.admin = await fx.user({ role: "ADMIN" });
    S.logs = {};
    await writeAiConfig({ enabled: true, dailyLimit: LIMIT }, S.admin.id);
    assert.ok(getAi(), "có AI giả lập");
  });
});

describe("GĐ 1 — thầy đẩy đoạn video từ tdk.py, embedding, nối câu ↔ đoạn", () => {
  test("PUT segments LECTURE cho L1: 3 đoạn, chưa embed; HOMEWORK khi chưa có video chữa → 400; mảng rỗng khi chưa có video → được", async () => {
    const r = await replaceSegments(S.ctx, S.L1, {
      videoSource: "LECTURE",
      segments: [
        { startSec: 100, endSec: 400, title: "VD1: Xét tính đơn điệu bằng đạo hàm", exampleLatex: "Xét tính đơn điệu của hàm số $y = x^3 - 3x^2 + 2$", summary: "Tính đạo hàm, xét dấu", tags: ["đơn điệu", "đạo hàm"], difficulty: "TB" },
        { startSec: 500, endSec: 800, title: "VD2: Cực trị của hàm số", exampleLatex: "Tìm cực trị của $y = x^4 - 2x^2$", summary: "Đạo hàm bằng 0, đổi dấu", tags: ["cực trị"] },
        { startSec: 900, endSec: 1200, title: "VD3: Góc giữa đường thẳng và mặt phẳng", exampleLatex: "Cho hình chóp S.ABCD", summary: "Hình chiếu vuông góc", tags: ["hình không gian"] },
      ],
    });
    assert.equal(r.created, 3);
    assert.equal(r.courseId, S.courseA);
    assert.deepEqual(r.segments.map((s) => s.position), [0, 1, 2]);
    assert.ok(r.segments.every((s) => !s.embedded && s.mapped.length === 0));
    S.lec = r.segments.map((s) => ({ id: s.id, title: s.title }));
    assert.equal(S.lec[0].title, "VD1: Xét tính đơn điệu bằng đạo hàm");

    await apiRejects(replaceSegments(S.ctx, S.L1, { videoSource: "HOMEWORK", segments: [{ startSec: 0, endSec: 10, title: "x" }] }), 400, /homeworkVideoUrl/);
    const empty = await replaceSegments(S.ctx, S.L1, { videoSource: "HOMEWORK", segments: [] });
    assert.equal(empty.segments.length, 0);
  });

  test("đăng video chữa BTVN rồi PUT HOMEWORK: 2 đoạn; bài khác / chương ẩn / khoá lớp B cũng có đoạn", async () => {
    await prisma.lesson.update({ where: { id: S.L1 }, data: { homeworkVideoUrl: YT_HW } });
    const hw = await replaceSegments(S.ctx, S.L1, {
      videoSource: "HOMEWORK",
      segments: [
        { startSec: 30, endSec: 120, title: "Chữa câu 1: đơn điệu", exampleLatex: "Xét tính đơn điệu $y = x^3 - 3x$", tags: ["đơn điệu"] },
        { startSec: 130, endSec: 300, title: "Chữa câu 3: thể tích khối chóp", exampleLatex: "Tính thể tích khối chóp S.ABC", tags: ["thể tích"] },
      ],
    });
    assert.equal(hw.created, 2);
    S.hw = hw.segments.map((s) => ({ id: s.id, title: s.title }));
    const all = await listSegments(S.ctx, S.L1);
    assert.equal(all.segments.length, 5, "2 nguồn video tách riêng, không ghi đè nhau");

    S.l2seg = (await replaceSegments(S.ctx, S.L2, { videoSource: "LECTURE", segments: [{ startSec: 60, endSec: 300, title: "VD1: Tích phân từng phần", exampleLatex: "Tính $\\int x e^x dx$", tags: ["tích phân"] }] })).segments[0].id;
    S.l3seg = (await replaceSegments(S.ctx, S.L3, { videoSource: "LECTURE", segments: [{ startSec: 10, endSec: 90, title: "Đơn điệu nâng cao (chương ẩn)", exampleLatex: "Xét tính đơn điệu của hàm số có tham số", tags: ["đơn điệu"] }] })).segments[0].id;
    S.lbseg = (await replaceSegments(S.ctx, S.LB, { videoSource: "LECTURE", segments: [{ startSec: 20, endSec: 200, title: "Lớp B: Xét tính đơn điệu", exampleLatex: "Xét tính đơn điệu của hàm số $y = x^3 - 3x^2$", tags: ["đơn điệu"] }] })).segments[0].id;
  });

  test("chưa có khoá AI → embed bị hoãn (skipped no-key), đoạn vẫn tìm được bằng chữ; có khoá → embed hết", async () => {
    setAiProvider(undefined);
    const r0 = await embedPending();
    assert.equal(r0.skipped, "no-key");
    assert.ok(r0.pending >= 8);
    const byText = await findCandidates({ text: "Xét tính đơn điệu của hàm số", courseIds: [S.courseA], limit: 10 });
    assert.ok(byText.some((h) => h.id === S.lec[0].id), "chưa embed vẫn tìm được theo chữ (trigram)");
    setAiProvider(createFakeProvider());
    const r1 = await embedPending();
    // hàng đợi embed là toàn cục: test khác chạy song song có thể đã embed hộ / chèn thêm đoạn → chỉ kiểm đoạn của mình
    assert.equal(r1.skipped, undefined);
    for (const id of [S.lec[0].id, S.lec[2].id, S.hw[1].id, S.l2seg, S.l3seg, S.lbseg]) assert.equal((await readEmbedding(id))?.length, 768, `đoạn ${id} phải có vector 768 chiều`);
    assert.ok((await listSegments(S.ctx, S.L1)).segments.every((s) => s.embedded));
  });

  test("đề L1 (2 phần: 2 câu + 1 câu); map câu 1 → LECTURE#0, phần 2 câu 1 → HOMEWORK#1; map sai → 400; GET map đánh số như học sinh thấy", async () => {
    await upsertLessonTest(S.ctx, S.L1, {
      pdfUrl: "https://cdn.teacherduc.me/de.pdf",
      sections: [
        { name: "Phần 1", questions: [{ type: "MULTIPLE_CHOICE", correctAnswer: "A" }, { type: "MULTIPLE_CHOICE", correctAnswer: "B" }] },
        { name: "Phần 2", questions: [{ type: "SHORT_ANSWER", correctAnswer: "12" }] },
      ],
    });
    const t = await prisma.test.findUniqueOrThrow({ where: { lessonId: S.L1 }, select: { id: true, sections: { orderBy: { position: "asc" }, select: { questions: { orderBy: { position: "asc" }, select: { id: true } } } } } });
    S.testId = t.id;
    S.q = t.sections.flatMap((s) => s.questions.map((q) => q.id));
    assert.equal(S.q.length, 3);

    await apiRejects(replaceTestVideoMap(S.ctx, S.L1, { map: [{ question: 4, segmentIndex: 0 }] }), 400, /question/);
    await apiRejects(replaceTestVideoMap(S.ctx, S.L1, { map: [{ question: 1, segmentIndex: 7 }] }), 400, /đoạn thứ 7/);
    await apiRejects(replaceTestVideoMap(S.ctx, S.L1, { map: [{ question: 1, segmentId: S.lbseg }] }), 400, /không thuộc bài này/);
    await apiRejects(replaceTestVideoMap(S.ctx, S.L2, { map: [] }), 404, /chưa có đề/);

    const m = await replaceTestVideoMap(S.ctx, S.L1, {
      map: [
        { question: 1, segmentIndex: 0, note: "VD1" },
        { question: 1, segmentIndex: 0 }, // trùng → bỏ
        { section: 2, index: 1, videoSource: "HOMEWORK", segmentIndex: 1 },
      ],
    });
    assert.deepEqual(
      m.map.map((x) => [x.question, x.section, x.index, x.segmentId, x.videoSource]),
      [
        [1, 1, 1, S.lec[0].id, "LECTURE"],
        [3, 2, 1, S.hw[1].id, "HOMEWORK"],
      ],
    );
    assert.equal(m.map[0].note, "VD1");
    const got = await getTestVideoMap(S.ctx, S.L1);
    assert.equal(got.map.length, 2);
    const ls = await listSegments(S.ctx, S.L1);
    assert.deepEqual(ls.segments.find((s) => s.id === S.lec[0].id)!.mapped, [S.q[0]]);
    assert.deepEqual(ls.segments.find((s) => s.id === S.hw[1].id)!.mapped, [S.q[2]]);
  });
});

describe("GĐ 3 (tra cứu) — nút cạnh câu & Mini-Player: ai thấy gì", () => {
  test("questionMapStatus: lớp A thấy câu 1 + câu 3 đã nối; lớp B không thấy đề; chưa xếp lớp thấy; chưa duyệt → tắt, rỗng; thầy thấy", async () => {
    const a = await questionMapStatus(S.sA.id, S.testId);
    assert.equal(a.enabled, true);
    assert.deepEqual([...a.mapped].sort(), [S.q[0], S.q[2]].sort());
    assert.deepEqual(await questionMapStatus(S.sB.id, S.testId), { enabled: false, mapped: [] }, "đề ngoài khoá → tắt cả nút Hỏi AI (ask sẽ 403)");
    assert.deepEqual([...(await questionMapStatus(S.sNone.id, S.testId)).mapped].sort(), [S.q[0], S.q[2]].sort());
    assert.deepEqual(await questionMapStatus(S.pending.id, S.testId), { enabled: false, mapped: [] });
    assert.equal((await questionMapStatus(S.teacher.id, S.testId)).mapped.length, 2);
  });

  test("lessonVideoFor: đúng link theo nguồn và quyền; helper watchHref / isMiniPlayerPage / fmtSec", async () => {
    assert.equal((await lessonVideoFor(S.sA.id, S.L1, "LECTURE"))?.url, YT);
    assert.equal((await lessonVideoFor(S.sA.id, S.L1, "HOMEWORK"))?.url, YT_HW);
    assert.equal((await lessonVideoFor(S.sA.id, S.L2, "HOMEWORK")), null, "L2 không có video chữa");
    assert.equal(await lessonVideoFor(S.sB.id, S.L1, "LECTURE"), null, "lớp B không xem khoá A");
    assert.equal((await lessonVideoFor(S.sNone.id, S.LB, "LECTURE"))?.url, YT, "chưa xếp lớp xem mọi khoá");
    assert.equal(await lessonVideoFor(S.pending.id, S.L1, "LECTURE"), null);
    assert.equal((await lessonVideoFor(S.teacher.id, S.LB, "LECTURE"))?.lessonTitle, "Lớp B: Đơn điệu");

    assert.equal(watchHref({ lessonId: "L", videoSource: "LECTURE", startSec: 100 }), "/watch/L?t=100");
    assert.equal(watchHref({ lessonId: "L", videoSource: "HOMEWORK", startSec: 0 }), "/watch/L?v=homework&t=0");
    assert.ok(isMiniPlayerPage("/watch/abc/quiz") && isMiniPlayerPage("/watch/abc/results/xyz") && isMiniPlayerPage("/courses/c1/final-test"));
    assert.ok(!isMiniPlayerPage("/watch/abc") && !isMiniPlayerPage("/courses/c1") && !isMiniPlayerPage("/"));
    assert.equal(fmtSec(100), "1:40");
    assert.equal(fmtSec(3725), "1:02:05");
  });
});

describe("GĐ 2 — học sinh hỏi: nút cạnh câu (0 đ), gõ đề (AI), gửi ảnh, quyền theo khoá", () => {
  test("bấm 'Xem thầy giảng' câu 1 → map, thẻ LECTURE 1:40, không trừ lượt; câu 3 → thẻ HOMEWORK; nhãn thẻ không lộ link", async () => {
    const r = await ask({ userId: S.sA.id, source: "button", questionId: S.q[0] });
    assert.equal(r.kind, "map");
    assert.equal(r.guide, null);
    assert.equal(r.videos.length, 1);
    assert.equal(r.videos[0].segmentId, S.lec[0].id);
    assert.equal(r.videos[0].lessonId, S.L1);
    assert.equal(r.videos[0].videoSource, "LECTURE");
    assert.equal(r.videos[0].startSec, 100);
    assert.equal(r.remaining, LIMIT);
    assert.ok(!JSON.stringify(r).includes("youtu"));
    S.logs.mapQ1 = r.logId;
    const r3 = await ask({ userId: S.sA.id, source: "button", questionId: S.q[2] });
    assert.equal(r3.kind, "map");
    assert.equal(r3.videos[0].segmentId, S.hw[1].id);
    assert.equal(r3.videos[0].videoSource, "HOMEWORK");
    assert.equal(watchHref(r3.videos[0]), `/watch/${S.L1}?v=homework&t=130`);
    const st = await askStatus(S.sA.id);
    assert.equal(st.remaining, LIMIT, "map không trừ lượt");
    assert.equal(st.history.length, 2);
    assert.equal(st.history[0].id, r3.logId, "lượt mới nhất đứng đầu");
  });

  test("gõ đề đơn điệu → AI chọn đoạn L1 (không lấy chương ẩn, không lấy khoá lớp B), có hướng giải, trừ 1 lượt; đề tích phân → bài L2", async () => {
    const r = await ask({ userId: S.sA.id, source: "chat", text: "Xét tính đơn điệu của hàm số y = x^3 - 3x^2 + 1" });
    assert.equal(r.kind, "ai");
    assert.ok(r.guide && /Gợi ý/.test(r.guide));
    assert.ok(r.videos.length >= 1);
    assert.equal(r.videos[0].segmentId, S.lec[0].id, `đoạn đầu phải là VD1, nhận ${r.videos[0].title}`);
    const ids = r.videos.map((v) => v.segmentId);
    assert.ok(!ids.includes(S.l3seg), "không gợi ý đoạn trong chương ẩn");
    assert.ok(!ids.includes(S.lbseg), "không gợi ý đoạn khoá lớp B");
    assert.ok(r.videos.every((v) => v.why), "mỗi thẻ AI chọn có lý do");
    assert.equal(r.remaining, LIMIT - 1);
    assert.equal(r.problem, null, "gõ chữ → không cần hiện 'AI đọc đề là'");
    S.logs.aiA = r.logId;
    const log = await prisma.aiChatLog.findUniqueOrThrow({ where: { id: r.logId } });
    assert.equal(log.usedAi, true);
    assert.equal(log.ok, true);
    assert.equal(log.source, "chat");
    assert.equal(log.answer, r.guide);
    assert.deepEqual(log.segmentIds, ids);

    const r2 = await ask({ userId: S.sA.id, source: "chat", text: "Tính tích phân từng phần của x e^x" });
    assert.equal(r2.videos[0]?.segmentId, S.l2seg);
    assert.equal(r2.videos[0].lessonId, S.L2);
    assert.equal(r2.remaining, LIMIT - 2);
    S.logs.aiL2 = r2.logId;
  });

  test("học sinh lớp B hỏi cùng đề → chỉ thấy đoạn khoá B; chưa xếp lớp → thấy cả hai khoá nhưng không thấy chương ẩn; thầy hỏi được", async () => {
    const b = await ask({ userId: S.sB.id, source: "chat", text: "Xét tính đơn điệu của hàm số y = x^3 - 3x^2" });
    assert.deepEqual(b.videos.map((v) => v.segmentId), [S.lbseg]);
    // chưa xếp lớp → thấy mọi khoá (kể cả khoá của test khác chạy song song, cũng chữ "đơn điệu") → chỉ kiểm quyền + chương ẩn
    assert.equal(await visibleCourseIds({ role: "STUDENT", classId: null, level: null }), null, "chưa xếp lớp → không giới hạn khoá");
    const n = await ask({ userId: S.sNone.id, source: "chat", text: "Xét tính đơn điệu của hàm số y = x^3 - 3x^2" });
    const nIds = n.videos.map((v) => v.segmentId);
    assert.ok(nIds.length >= 1, "chưa xếp lớp vẫn có gợi ý");
    assert.ok(!nIds.includes(S.l3seg), "chương ẩn không gợi ý cho ai");
    const allSeen = await findCandidates({ text: "Xét tính đơn điệu của hàm số", courseIds: null, limit: 200 });
    const seenIds = new Set(allSeen.map((c) => c.id));
    assert.ok(seenIds.has(S.lec[0].id) && seenIds.has(S.lbseg), "thấy cả khoá lớp A lẫn lớp B");
    assert.ok(!seenIds.has(S.l3seg), "ứng viên không có đoạn chương ẩn");
    const t = await ask({ userId: S.teacher.id, source: "chat", text: "Xét tính đơn điệu của hàm số" });
    assert.ok(t.videos.length >= 1, "thầy hỏi được, thấy mọi khoá");
    await rejects(ask({ userId: S.sB.id, source: "button", questionId: S.q[0] }), "FORBIDDEN", /không thuộc khoá/);
    await rejects(ask({ userId: S.pending.id, source: "chat", text: "đơn điệu" }), "FORBIDDEN", /chưa được duyệt/);
    await rejects(ask({ userId: S.sA.id, source: "button", questionId: "khong-co" }), "INPUT", /Không tìm thấy câu/);
    await rejects(ask({ userId: "khong-co", source: "chat", text: "x" }), "FORBIDDEN");
  });

  test("đề không khớp gì → AI trả 'chưa thấy video', không thẻ, vẫn trừ lượt (log usedAi, segmentIds rỗng)", async () => {
    const r = await ask({ userId: S.sA.id, source: "chat", text: "zzzz qqqq wwww" });
    assert.equal(r.kind, "ai");
    assert.deepEqual(r.videos, []);
    assert.match(r.guide ?? "", /Chưa thấy video/);
    assert.equal(r.remaining, LIMIT - 3);
    const log = await prisma.aiChatLog.findUniqueOrThrow({ where: { id: r.logId } });
    assert.deepEqual(log.segmentIds, []);
    assert.equal(log.ok, true);
  });

  test("câu 2 chưa nối + gõ đề → AI, log có questionId; câu 1 đã nối + muốn gợi ý (wantGuide) → AI, đoạn nối sẵn đứng trước; thiếu cả chữ lẫn ảnh → INPUT", async () => {
    const r2 = await ask({ userId: S.sA.id, source: "button", questionId: S.q[1], text: "Tìm cực trị của hàm số y = x^4 - 2x^2" });
    assert.equal(r2.kind, "ai");
    assert.equal(r2.videos[0]?.segmentId, S.lec[1].id);
    assert.equal((await prisma.aiChatLog.findUniqueOrThrow({ where: { id: r2.logId } })).questionId, S.q[1]);
    S.logs.q2 = r2.logId;
    const r1 = await ask({ userId: S.sA.id, source: "button", questionId: S.q[0], text: "Tính tích phân từng phần", wantGuide: true });
    assert.equal(r1.kind, "ai");
    assert.equal(r1.videos[0].segmentId, S.lec[0].id, "đoạn thầy nối sẵn đứng trước");
    assert.ok(r1.videos.some((v) => v.segmentId === S.l2seg), "rồi tới đoạn AI chọn");
    assert.equal(r1.videos[0].why, undefined, "đoạn nối sẵn không có 'lý do AI'");
    S.logs.q1guide = r1.logId;
    await rejects(ask({ userId: S.sA.id, source: "button", questionId: S.q[1] }), "INPUT", /Gõ đề bài hoặc gửi ảnh/);
    await rejects(ask({ userId: S.sA.id, source: "chat", text: "   " }), "INPUT");
    assert.equal((await askStatus(S.sA.id)).remaining, LIMIT - 5);
  });

  test("gửi ảnh: ảnh trên CDN → AI đọc đề (problem trả về); ảnh ngoài CDN / 404 / không phải ảnh / quá 2 MB → INPUT, lượt không trừ, log ghi lỗi", async () => {
    const png = new Uint8Array(64);
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const u = String(input);
      calls.push(u);
      if (u.endsWith("/ok.png")) return new Response(png, { status: 200, headers: { "content-type": "image/png" } });
      if (u.endsWith("/big.jpg")) return new Response(new Uint8Array(2 * 1024 * 1024 + 1), { status: 200, headers: { "content-type": "image/jpeg" } });
      if (u.endsWith("/text.txt")) return new Response("x", { status: 200, headers: { "content-type": "text/plain" } });
      if (u.endsWith("/huge.png"))
        return { ok: true, headers: new Headers({ "content-type": "image/png", "content-length": String(50 * 1024 * 1024) }), arrayBuffer: async () => { throw new Error("không được tải thân ảnh 50 MB"); } } as unknown as Response;
      return new Response("", { status: 404 });
    }) as typeof fetch;
    try {
      const before = (await askStatus(S.sA.id)).remaining;
      const ok = await ask({ userId: S.sA.id, source: "chat", imageUrl: "https://cdn.teacherduc.me/homework/ok.png" });
      assert.equal(ok.kind, "ai");
      assert.match(ok.problem ?? "", /ảnh đề bài/, "problem = chữ AI đọc được để học sinh kiểm");
      assert.equal(ok.remaining, before - 1);
      S.logs.img = ok.logId;
      const log = await prisma.aiChatLog.findUniqueOrThrow({ where: { id: ok.logId } });
      assert.equal(log.imageUrl, "https://cdn.teacherduc.me/homework/ok.png");
      assert.equal(log.inputText, ok.problem);
      // ảnh + chữ: chữ là đề, ảnh chỉ bổ sung
      const both = await ask({ userId: S.sA.id, source: "chat", imageUrl: "https://cdn.teacherduc.me/homework/ok.png", text: "Tính tích phân từng phần" });
      assert.equal(both.problem, "Tính tích phân từng phần");
      assert.equal(both.videos[0]?.segmentId, S.l2seg);

      calls.splice(0);
      await rejects(ask({ userId: S.sA.id, source: "chat", imageUrl: "https://evil.example/x.png" }), "INPUT", /ảnh đã tải lên web/);
      await rejects(ask({ userId: S.sA.id, source: "chat", imageUrl: "https://cdn.teacherduc.me.evil.example/ok.png" }), "INPUT", /ảnh đã tải lên web/);
      assert.equal(calls.length, 0, "ảnh ngoài CDN không được tải");
      // link http:// của CDN được chuẩn hoá về https (normalizeCdnUrl) rồi mới tải
      await ask({ userId: S.sA.id, source: "chat", imageUrl: "http://cdn.teacherduc.me/homework/ok.png" });
      const fetched = calls.splice(0);
      assert.ok(fetched.length === 1 && fetched[0].startsWith("https://"), `link http CDN phải chuẩn hoá sang https: ${fetched.join(",")}`);
      await rejects(ask({ userId: S.sA.id, source: "chat", imageUrl: "https://cdn.teacherduc.me/homework/missing.png" }), "INPUT", /Không tải được ảnh/);
      await rejects(ask({ userId: S.sA.id, source: "chat", imageUrl: "https://cdn.teacherduc.me/homework/text.txt" }), "INPUT", /JPG, PNG hoặc WEBP/);
      await rejects(ask({ userId: S.sA.id, source: "chat", imageUrl: "https://cdn.teacherduc.me/homework/big.jpg" }), "INPUT", /2 MB/);
      // content-length báo trước 50 MB → chặn ngay, không đọc thân (arrayBuffer ném lỗi nếu bị gọi → sẽ ra "Không tải được ảnh" thay vì "2 MB")
      await rejects(ask({ userId: S.sA.id, source: "chat", imageUrl: "https://cdn.teacherduc.me/homework/huge.png" }), "INPUT", /2 MB/);
      assert.equal((await askStatus(S.sA.id)).remaining, before - 3, "6 lượt lỗi ảnh không trừ");
      const failed = await prisma.aiChatLog.findMany({ where: { userId: S.sA.id, ok: false }, select: { error: true, usedAi: true } });
      assert.equal(failed.length, 6);
      assert.ok(failed.every((f) => f.usedAi && f.error));
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("AI lỗi giữa chừng (UPSTREAM) → log ok=false kèm lỗi, không trừ lượt, câu đã nối vẫn trả map", async () => {
    const broken = createFakeProvider();
    broken.answer = async () => {
      throw new Error("Gemini 503");
    };
    setAiProvider(broken);
    try {
      const before = (await askStatus(S.sA.id)).remaining;
      await rejects(ask({ userId: S.sA.id, source: "chat", text: "đơn điệu" }), "UPSTREAM", /không bị trừ/);
      assert.equal((await askStatus(S.sA.id)).remaining, before);
      const last = await prisma.aiChatLog.findFirst({ where: { userId: S.sA.id }, orderBy: { createdAt: "desc" } });
      assert.equal(last?.ok, false);
      assert.match(last?.error ?? "", /Gemini 503/);
      assert.equal((await ask({ userId: S.sA.id, source: "button", questionId: S.q[0] })).kind, "map");
    } finally {
      setAiProvider(createFakeProvider());
    }
  });

  test("hạn mức: dùng hết 15 lượt trong ngày VN → QUOTA (map vẫn được, remaining 0); sang 0h VN hôm sau hỏi lại được; lượt cũ không tính", async () => {
    const now = new Date();
    const st = await askStatus(S.sA.id, now);
    // Đổ thêm log cho đủ hạn mức (cùng ngày VN)
    const fill = st.limit - st.remaining;
    const used = fill;
    assert.ok(used < LIMIT);
    await prisma.aiChatLog.createMany({ data: Array.from({ length: LIMIT - used }, () => ({ userId: S.sA.id, source: "chat", usedAi: true, ok: true, inputText: "đổ hạn mức", createdAt: now })) });
    assert.equal((await askStatus(S.sA.id, now)).remaining, 0);
    await rejects(ask({ userId: S.sA.id, source: "chat", text: "đơn điệu" }, now), "QUOTA", /hết 15 lượt/);
    const m = await ask({ userId: S.sA.id, source: "button", questionId: S.q[0] }, now);
    assert.equal(m.kind, "map");
    assert.equal(m.remaining, 0);
    await rejects(ask({ userId: S.sA.id, source: "button", questionId: S.q[0], text: "x", wantGuide: true }, now), "QUOTA");
    // 00:00 giờ VN hôm sau
    const tomorrow = new Date(startOfDayVN(now).getTime() + 86_400_000 + 60_000);
    assert.equal((await askStatus(S.sA.id, tomorrow)).remaining, LIMIT);
    const r = await ask({ userId: S.sA.id, source: "chat", text: "Xét tính đơn điệu" }, tomorrow);
    assert.equal(r.remaining, LIMIT - 1);
    // Dọn: xoá log "đổ hạn mức" và lượt ngày mai để các bước sau tính đúng
    await prisma.aiChatLog.deleteMany({ where: { userId: S.sA.id, OR: [{ inputText: "đổ hạn mức" }, { id: r.logId }] } });
    assert.equal((await askStatus(S.sA.id, now)).remaining, LIMIT - fill);
  });

  test("gửi dồn từ một IP (cả lớp chung Wi-Fi): chỉ lượt gọi AI tính vào hạn mức IP — lượt map / lỗi đầu vào không tính; quá hạn → RATE không ghi log; IP khác vẫn được", async () => {
    resetIpRate(3); // hạn mức 3 lượt AI / 15 phút cho test (mặc định 200)
    const before = await prisma.aiChatLog.count({ where: { userId: S.sA.id } });
    const usedBefore = (await askStatus(S.sA.id)).remaining;
    for (let i = 0; i < 5; i++) assert.equal((await ask({ userId: S.sA.id, source: "button", questionId: S.q[0], ip: "10.0.0.9" })).kind, "map", "map không tính IP");
    await rejects(ask({ userId: S.sA.id, source: "chat", text: "   ", ip: "10.0.0.9" }), "INPUT");
    for (let i = 0; i < 3; i++) assert.equal((await ask({ userId: S.sA.id, source: "chat", text: "đơn điệu", ip: "10.0.0.9" })).kind, "ai");
    await rejects(ask({ userId: S.sA.id, source: "chat", text: "đơn điệu", ip: "10.0.0.9" }), "RATE");
    assert.equal(await prisma.aiChatLog.count({ where: { userId: S.sA.id } }), before + 8, "RATE không ghi log");
    assert.equal((await askStatus(S.sA.id)).remaining, usedBefore - 3, "RATE không trừ lượt");
    assert.equal((await ask({ userId: S.sA.id, source: "button", questionId: S.q[0], ip: "10.0.0.9" })).kind, "map", "bị chặn AI vẫn xem được đoạn nối sẵn");
    assert.equal((await ask({ userId: S.sA.id, source: "chat", text: "đơn điệu", ip: "10.0.0.10" })).kind, "ai", "IP khác vẫn được");
    resetIpRate();
    // dọn 6 lượt map vừa tạo để thống kê bên dưới dễ đọc
    const extra = await prisma.aiChatLog.findMany({ where: { userId: S.sA.id, questionId: S.q[0], usedAi: false }, orderBy: { createdAt: "desc" }, take: 6, select: { id: true } });
    await prisma.aiChatLog.deleteMany({ where: { id: { in: extra.map((x) => x.id) } } });
  });

  test("bấm thẻ video: chỉ ghi được đoạn thuộc lượt của chính mình; lịch sử 20 lượt gần nhất kèm thẻ", async () => {
    assert.equal(await recordClick(S.sA.id, S.logs.aiA!, S.lec[0].id), true);
    assert.equal(await recordClick(S.sA.id, S.logs.aiA!, S.l2seg), false, "đoạn không có trong lượt");
    assert.equal(await recordClick(S.sB.id, S.logs.aiA!, S.lec[0].id), false, "lượt của người khác");
    assert.equal(await recordClick(S.sA.id, S.logs.mapQ1!, S.lec[0].id), true, "bấm thẻ ở lượt map cũng ghi");
    assert.equal(await recordClick(S.sA.id, S.logs.aiL2!, S.l2seg), true);
    const st = await askStatus(S.sA.id);
    assert.ok(st.history.length <= 20);
    assert.ok(st.history.every((h) => h.videos.every((v) => !("url" in v))));
    assert.ok(!JSON.stringify(st).includes("youtu"));
    const mapRow = st.history.find((h) => h.id === S.logs.mapQ1);
    assert.equal(mapRow?.usedAi, false);
    assert.equal(mapRow?.videos[0]?.startSec, 100);
  });
});

describe("GĐ 1 (tiếp) — thầy đẩy lại đoạn: giữ id/embedding/map khi chữ không đổi, mất map khi đổi chữ, xoá đoạn", () => {
  test("PUT lại LECTURE L1: VD1 giữ chữ đổi giây → giữ id + embedding + map; VD3 đổi chữ → id mới, chưa embed; VD2 bỏ → xoá", async () => {
    const before = await readEmbedding(S.lec[0].id);
    const r = await replaceSegments(S.ctx, S.L1, {
      videoSource: "LECTURE",
      segments: [
        { startSec: 95, endSec: 410, title: "VD1: Xét tính đơn điệu bằng đạo hàm", exampleLatex: "Xét tính đơn điệu của hàm số $y = x^3 - 3x^2 + 2$", summary: "Tính đạo hàm, xét dấu", tags: ["đơn điệu", "đạo hàm"], difficulty: "TB" },
        { startSec: 900, endSec: 1300, title: "VD3: Góc giữa đường thẳng và mặt phẳng (bản mới)", exampleLatex: "Cho hình chóp S.ABCD", summary: "Hình chiếu vuông góc", tags: ["hình không gian"] },
      ],
    });
    assert.equal(r.created, 1);
    assert.equal(r.segments.length, 2);
    assert.equal(r.segments[0].id, S.lec[0].id, "VD1 giữ id");
    assert.equal(r.segments[0].startSec, 95);
    assert.equal(r.segments[0].embedded, true);
    assert.deepEqual(r.segments[0].mapped, [S.q[0]], "map câu 1 còn nguyên");
    assert.deepEqual(await readEmbedding(S.lec[0].id), before, "embedding không tính lại");
    assert.notEqual(r.segments[1].id, S.lec[2].id, "VD3 đổi chữ → đoạn mới");
    assert.equal(r.segments[1].embedded, false);
    assert.equal(await prisma.videoSegment.findUnique({ where: { id: S.lec[1].id } }), null, "VD2 bị xoá");
    assert.equal(await prisma.videoSegment.findUnique({ where: { id: S.lec[2].id } }), null);
    await embedPending();
    assert.equal((await listSegments(S.ctx, S.L1)).segments.filter((s) => !s.embedded).length, 0);
    S.lec = r.segments.map((s) => ({ id: s.id, title: s.title }));

    // Học sinh bấm câu 1 vẫn ra đoạn cũ với giây mới; lượt cũ đã nhắc VD2 → thẻ VD2 biến mất khỏi lịch sử
    const m = await ask({ userId: S.sA.id, source: "button", questionId: S.q[0] });
    assert.equal(m.videos[0].segmentId, S.lec[0].id);
    assert.equal(m.videos[0].startSec, 95);
    const st = await askStatus(S.sA.id);
    const q2row = st.history.find((h) => h.id === S.logs.q2);
    assert.ok(q2row && q2row.videos.every((v) => v.segmentId !== S.lec[1]?.id), "thẻ của đoạn đã xoá không còn");
  });

  test("đổi chữ của VD1 → map câu 1 mất theo (cascade) → nút cạnh câu đổi sang 'Hỏi AI', bấm câu 1 giờ đi đường AI", async () => {
    const r = await replaceSegments(S.ctx, S.L1, {
      videoSource: "LECTURE",
      segments: [
        { startSec: 95, endSec: 410, title: "VD1: Xét tính đơn điệu bằng đạo hàm (sửa)", exampleLatex: "Xét tính đơn điệu của hàm số $y = x^3 - 3x^2 + 2$", tags: ["đơn điệu"] },
        { startSec: 900, endSec: 1300, title: "VD3: Góc giữa đường thẳng và mặt phẳng (bản mới)", exampleLatex: "Cho hình chóp S.ABCD", summary: "Hình chiếu vuông góc", tags: ["hình không gian"] },
      ],
    });
    assert.equal(r.created, 1);
    assert.equal(await prisma.questionVideoMap.count({ where: { questionId: S.q[0] } }), 0, "map mất theo đoạn cũ");
    assert.deepEqual((await questionMapStatus(S.sA.id, S.testId)).mapped, [S.q[2]]);
    await embedPending();
    S.lec = r.segments.map((s) => ({ id: s.id, title: s.title }));
    await rejects(ask({ userId: S.sA.id, source: "button", questionId: S.q[0] }), "INPUT", /Gõ đề bài/);
    const ai = await ask({ userId: S.sA.id, source: "button", questionId: S.q[0], text: "Xét tính đơn điệu của hàm số" });
    assert.equal(ai.kind, "ai");
    assert.equal(ai.videos[0]?.segmentId, S.lec[0].id, "AI vẫn tìm ra đoạn mới theo nội dung");
    // thầy nối lại bằng segmentId
    const m = await replaceTestVideoMap(S.ctx, S.L1, { map: [{ questionId: S.q[0], segmentId: S.lec[0].id }, { question: 3, segmentId: S.hw[1].id }] });
    assert.equal(m.map.length, 2);
  });

  test("DELETE đoạn HOMEWORK → map câu 3 mất, video chữa vẫn còn cho Mini-Player; đoạn LECTURE không ảnh hưởng; đẩy lại đoạn cho bài không tồn tại → 404", async () => {
    const d = await deleteSegments(S.ctx, S.L1, "homework");
    assert.equal(d.deleted, 2);
    assert.deepEqual((await questionMapStatus(S.sA.id, S.testId)).mapped, [S.q[0]]);
    assert.equal((await lessonVideoFor(S.sA.id, S.L1, "HOMEWORK"))?.url, YT_HW);
    assert.equal((await listSegments(S.ctx, S.L1)).segments.length, 2);
    await apiRejects(replaceSegments(S.ctx, "khong-co", { videoSource: "LECTURE", segments: [] }), 404);
    assert.equal(segmentHash({ title: "a", exampleLatex: null, summary: null, tags: [] }), segmentHash({ title: " a ", exampleLatex: "", summary: undefined as unknown as null, tags: [] }), "băm bỏ khoảng trắng / rỗng");
  });
});

describe("GĐ 3 — thống kê thầy, cờ gợi ý sai, tắt AI", () => {
  test("aiStats lớp A 7 ngày: tổng, nối sẵn, gọi AI, không tìm thấy, lỗi, bấm xem, học sinh; top câu (Câu 1 nhiều nhất) + top đoạn; log gần nhất đủ trường", async () => {
    const logsA = await prisma.aiChatLog.findMany({ where: { userId: S.sA.id } });
    const s = await aiStats({ days: 7, classId: S.clsA.id });
    assert.equal(s.totals.asks, logsA.length);
    assert.equal(s.totals.mapHits, logsA.filter((l) => !l.usedAi && l.ok).length);
    assert.equal(s.totals.aiCalls, logsA.filter((l) => l.usedAi && l.ok).length);
    assert.equal(s.totals.notFound, logsA.filter((l) => l.usedAi && l.ok && l.segmentIds.length === 0).length);
    assert.equal(s.totals.errors, logsA.filter((l) => !l.ok).length);
    assert.equal(s.totals.clicks, 3);
    assert.equal(s.totals.students, 1, "học sinh chưa duyệt không có log");
    assert.ok(s.totals.notFound >= 1, "lượt 'zzzz qqqq' không tìm thấy");
    assert.ok(s.totals.errors >= 7, "6 lỗi ảnh + 1 lỗi AI");
    assert.equal(s.topQuestions[0]?.questionId, S.q[0]);
    assert.equal(s.topQuestions[0]?.label, "Phần 1 · Câu 1");
    assert.equal(s.topQuestions[0]?.lessonId, S.L1);
    assert.ok(s.topQuestions.some((q) => q.questionId === S.q[2] && q.label === "Phần 2 · Câu 1"));
    // 2 lượt bấm vào VD1 cũ (đoạn đã bị thay khi thầy đổi chữ) vẫn đếm vào "bấm xem" nhưng không còn thẻ để xếp top
    assert.equal(s.topSegments[0]?.segmentId, S.l2seg, "đoạn còn tồn tại được bấm nhiều nhất");
    assert.equal(s.topSegments[0]?.count, 1);
    assert.ok(s.topSegments.every((x) => x.segmentId !== S.lec[0].id), "VD1 mới chưa ai bấm");
    assert.ok(s.recent.length >= 10 && s.recent.length <= 50);
    assert.ok(s.recent.every((r) => r.className === S.clsA.name));
    const img = s.recent.find((r) => r.id === S.logs.img)!;
    assert.equal(img.source, "chat");
    assert.match(img.inputText ?? "", /ảnh đề bài/);
    const q2 = s.recent.find((r) => r.id === S.logs.q2)!;
    assert.equal(q2.question?.label, "Phần 1 · Câu 2");
    assert.equal(q2.usedAi, true);
    const err = s.recent.find((r) => !r.ok)!;
    assert.ok(err.error);
    assert.ok(!JSON.stringify(s).includes("youtu"), "thống kê không chứa link video");
    // Lớp B: 1 lượt, đoạn lớp B; lọc lớp không lẫn
    const b = await aiStats({ days: 30, classId: S.clsB.id });
    assert.equal(b.totals.asks, 1);
    assert.equal(b.totals.students, 1);
    assert.equal(b.recent[0].videos[0]?.segmentId, S.lbseg);
    // Không lọc: gồm cả học sinh chưa xếp lớp + thầy
    const all = await aiStats({ days: 7 });
    assert.ok(all.totals.asks >= s.totals.asks + b.totals.asks + 2);
    assert.ok(all.recent.some((r) => r.className === null));
  });

  test("lượt cũ hơn 7 ngày chỉ vào thống kê 30 ngày; cờ gợi ý sai bật/tắt, lượt không tồn tại → lỗi", async () => {
    const old = await prisma.aiChatLog.create({ data: { userId: S.sA.id, source: "chat", usedAi: true, ok: true, inputText: "cũ", createdAt: new Date(Date.now() - 10 * 86_400_000) } });
    assert.ok(!(await aiStats({ days: 7, classId: S.clsA.id })).recent.some((r) => r.id === old.id));
    assert.ok((await aiStats({ days: 30, classId: S.clsA.id })).recent.some((r) => r.id === old.id));
    await setAiLogFlag(S.logs.aiA!, true);
    const s = await aiStats({ days: 7, classId: S.clsA.id });
    assert.equal(s.totals.flagged, 1);
    assert.equal(s.recent.find((r) => r.id === S.logs.aiA)?.flagged, true);
    await setAiLogFlag(S.logs.aiA!, false);
    assert.equal((await aiStats({ days: 7, classId: S.clsA.id })).totals.flagged, 0);
    await assert.rejects(setAiLogFlag("khong-co", true), /Không tìm thấy/);
  });

  test("admin tắt AI: hỏi chữ → DISABLED, nút cạnh câu đã nối vẫn mở video (map), trạng thái enabled=false; bật lại → hỏi được; không có khoá cũng vậy", async () => {
    await writeAiConfig({ enabled: false, dailyLimit: LIMIT }, S.admin.id);
    await rejects(ask({ userId: S.sA.id, source: "chat", text: "đơn điệu" }), "DISABLED");
    assert.equal((await ask({ userId: S.sA.id, source: "button", questionId: S.q[0] })).kind, "map");
    assert.equal((await askStatus(S.sA.id)).enabled, false);
    assert.equal((await questionMapStatus(S.sA.id, S.testId)).enabled, false);
    await writeAiConfig({ enabled: true, dailyLimit: LIMIT }, S.admin.id);
    assert.equal((await askStatus(S.sA.id)).enabled, true);
    setAiProvider(undefined);
    try {
      await rejects(ask({ userId: S.sA.id, source: "chat", text: "đơn điệu" }), "DISABLED");
      assert.equal((await questionMapStatus(S.sA.id, S.testId)).enabled, false);
      assert.equal((await ask({ userId: S.sA.id, source: "button", questionId: S.q[0] })).kind, "map");
    } finally {
      setAiProvider(createFakeProvider());
    }
    assert.equal((await ask({ userId: S.sA.id, source: "chat", text: "Xét tính đơn điệu" })).kind, "ai");
  });

  test("hạn mức admin đổi xuống thấp hơn số đã dùng → remaining 0 và QUOTA ngay; đổi lên → hỏi tiếp được", async () => {
    const used = LIMIT - (await askStatus(S.sA.id)).remaining;
    assert.ok(used >= 2);
    await writeAiConfig({ enabled: true, dailyLimit: used - 1 }, S.admin.id);
    const st = await askStatus(S.sA.id);
    assert.equal(st.limit, used - 1);
    assert.equal(st.remaining, 0);
    await rejects(ask({ userId: S.sA.id, source: "chat", text: "đơn điệu" }), "QUOTA");
    await writeAiConfig({ enabled: true, dailyLimit: 200 }, S.admin.id);
    assert.equal((await ask({ userId: S.sA.id, source: "chat", text: "đơn điệu" })).remaining, 200 - used - 1);
    await writeAiConfig({ enabled: true, dailyLimit: LIMIT }, S.admin.id);
  });
});

describe("Đợt hoàn thiện — gợi ý theo đoạn nối sẵn, bài kiểm tra đang làm, thứ tự thẻ, đẩy đoạn trùng lúc, tìm theo chữ", () => {
  const X = {} as { lesson: string; testId: string; q: string[]; lec: string[]; hw: string[]; stu: U };

  test("chuẩn bị: bài mới có 2 nguồn video, đề 2 câu; câu 1 nối HOMEWORK trước rồi LECTURE (thứ tự gửi ngược)", async () => {
    await writeAiConfig({ enabled: true, dailyLimit: LIMIT }, S.admin.id);
    resetIpRate();
    const ch = await prisma.lesson.findUniqueOrThrow({ where: { id: S.L1 }, select: { chapterId: true } });
    X.lesson = (await lessonIn(ch.chapterId, "Bài 4: Nguyên hàm", YT, { homeworkVideoUrl: YT_HW })).id;
    X.stu = await fx.user({ classId: S.clsA.id });
    const lec = await replaceSegments(S.ctx, X.lesson, {
      videoSource: "LECTURE",
      segments: [
        { startSec: 10, endSec: 200, title: "VD1: Nguyên hàm đổi biến", exampleLatex: "Tìm nguyên hàm $\\int 2x(x^2+1)^5 dx$", tags: ["nguyên hàm", "đổi biến"] },
        { startSec: 210, endSec: 400, title: "VD2: Nguyên hàm hàm lượng giác", exampleLatex: "Tìm $\\int \\sin 2x dx$", tags: ["nguyên hàm", "lượng giác"] },
      ],
    });
    const hw = await replaceSegments(S.ctx, X.lesson, { videoSource: "HOMEWORK", segments: [{ startSec: 5, endSec: 90, title: "Chữa câu 1: nguyên hàm đổi biến", exampleLatex: "Tìm $\\int x\\sqrt{x^2+3} dx$", tags: ["nguyên hàm"] }] });
    X.lec = lec.segments.map((s) => s.id);
    X.hw = hw.segments.map((s) => s.id);
    await embedPending();
    await upsertLessonTest(S.ctx, X.lesson, { pdfUrl: "https://cdn.teacherduc.me/de4.pdf", sections: [{ name: "Phần 1", questions: [{ type: "MULTIPLE_CHOICE", correctAnswer: "A" }, { type: "MULTIPLE_CHOICE", correctAnswer: "C" }] }] });
    const t = await prisma.test.findUniqueOrThrow({ where: { lessonId: X.lesson }, select: { id: true, type: true, sections: { select: { questions: { orderBy: { position: "asc" }, select: { id: true } } } } } });
    assert.equal(t.type, "HOMEWORK");
    X.testId = t.id;
    X.q = t.sections.flatMap((s) => s.questions.map((q) => q.id));
    await replaceTestVideoMap(S.ctx, X.lesson, {
      map: [
        { question: 1, videoSource: "HOMEWORK", segmentIndex: 0 },
        { question: 1, segmentIndex: 1 },
        { question: 1, segmentIndex: 0 },
      ],
    });
  });

  test("thẻ nối sẵn: video bài giảng trước (theo thứ tự đoạn), video chữa BTVN sau — không theo thứ tự thầy gửi", async () => {
    const r = await ask({ userId: X.stu.id, source: "button", questionId: X.q[0] });
    assert.equal(r.kind, "map");
    assert.deepEqual(r.videos.map((v) => v.segmentId), [X.lec[0], X.lec[1], X.hw[0]]);
    assert.deepEqual(r.videos.map((v) => v.videoSource), ["LECTURE", "LECTURE", "HOMEWORK"]);
    assert.equal(r.remaining, LIMIT);
  });

  test("'Gợi ý hướng giải' ở câu đã nối, không gõ gì: AI dùng đề ví dụ của đoạn nối đầu → có gợi ý, trừ 1 lượt, đoạn nối sẵn đứng trước, log không ghi đề ví dụ thành đề học sinh hỏi", async () => {
    const r = await ask({ userId: X.stu.id, source: "button", questionId: X.q[0], wantGuide: true });
    assert.equal(r.kind, "ai");
    assert.ok(r.guide && r.guide.length > 0, "có gợi ý hướng giải");
    assert.deepEqual(r.videos.slice(0, 3).map((v) => v.segmentId), [X.lec[0], X.lec[1], X.hw[0]]);
    assert.equal(r.problem, null, "không phải đề đọc từ ảnh");
    assert.equal(r.remaining, LIMIT - 1);
    const log = await prisma.aiChatLog.findUniqueOrThrow({ where: { id: r.logId } });
    assert.equal(log.usedAi, true);
    assert.equal(log.questionId, X.q[0]);
    assert.equal(log.inputText, null);
    // Câu chưa nối + wantGuide mà không gõ / không ảnh → vẫn phải nhập đề, không trừ lượt
    await rejects(ask({ userId: X.stu.id, source: "button", questionId: X.q[1], wantGuide: true }), "INPUT", /Gõ đề bài hoặc gửi ảnh/);
    assert.equal((await askStatus(X.stu.id)).remaining, LIMIT - 1);
    // Lịch sử: lượt gợi ý không có đề → giao diện hiện tên đoạn video
    const h = (await askStatus(X.stu.id)).history.find((x) => x.id === r.logId)!;
    assert.equal(h.inputText, null);
    assert.equal(h.videos[0].segmentId, X.lec[0]);
  });

  test("bài kiểm tra (EXAM) đang làm dở: nút cạnh câu tắt hết, hỏi theo câu → FORBIDDEN (cả đường map 0 đ), không ghi log; thầy không bị chặn; nộp xong → dùng lại bình thường", async () => {
    await prisma.test.update({ where: { id: X.testId }, data: { type: "EXAM" } });
    // Chưa bắt đầu làm: màn kết quả / xem trước vẫn thấy nút; trang làm đề (taking) thì tắt ngay
    assert.deepEqual((await questionMapStatus(X.stu.id, X.testId)).mapped, [X.q[0]]);
    assert.deepEqual(await questionMapStatus(X.stu.id, X.testId, { taking: true }), { enabled: false, mapped: [] });
    assert.equal((await questionMapStatus(S.teacher.id, X.testId, { taking: true })).mapped.length, 1, "thầy xem trước đề không bị tắt");

    const attempt = await prisma.studentAttempt.create({ data: { userId: X.stu.id, testId: X.testId } });
    const before = await prisma.aiChatLog.count({ where: { userId: X.stu.id } });
    assert.deepEqual(await questionMapStatus(X.stu.id, X.testId), { enabled: false, mapped: [] }, "máy chủ tự kiểm lượt chưa nộp, không tin cờ taking của trang");
    await rejects(ask({ userId: X.stu.id, source: "button", questionId: X.q[0] }), "FORBIDDEN", /nộp bài xong/);
    await rejects(ask({ userId: X.stu.id, source: "button", questionId: X.q[1], text: "Tìm nguyên hàm" }), "FORBIDDEN", /nộp bài xong/);
    await rejects(ask({ userId: X.stu.id, source: "button", questionId: X.q[0], wantGuide: true }), "FORBIDDEN");
    assert.equal(await prisma.aiChatLog.count({ where: { userId: X.stu.id } }), before, "bị chặn → không ghi log, không trừ lượt");
    assert.equal((await ask({ userId: S.teacher.id, source: "button", questionId: X.q[0] })).kind, "map");
    // Bạn khác cùng lớp chưa làm bài → không bị ảnh hưởng
    assert.equal((await ask({ userId: S.sA.id, source: "button", questionId: X.q[0] })).kind, "map");

    await prisma.studentAttempt.update({ where: { id: attempt.id }, data: { completedAt: new Date(), score: 5 } });
    assert.deepEqual((await questionMapStatus(X.stu.id, X.testId)).mapped, [X.q[0]]);
    assert.equal((await ask({ userId: X.stu.id, source: "button", questionId: X.q[0] })).kind, "map");

    // Lượt thừa (hai tab mở cùng lúc): lượt chưa nộp nhưng đã có lượt nộp SAU nó → coi như đã nộp (như startTestAttempt)
    await prisma.studentAttempt.create({ data: { userId: X.stu.id, testId: X.testId, startedAt: new Date(Date.now() - 3600_000) } });
    assert.equal((await ask({ userId: X.stu.id, source: "button", questionId: X.q[0] })).kind, "map");
    // Thầy mở lại bài (lượt chưa nộp mới hơn lượt đã nộp) → lại chặn
    await prisma.studentAttempt.create({ data: { userId: X.stu.id, testId: X.testId, startedAt: new Date(Date.now() + 1000) } });
    await rejects(ask({ userId: X.stu.id, source: "button", questionId: X.q[0] }), "FORBIDDEN");
  });

  test("trong GIỜ làm bài kiểm tra: ô chat tự do và câu của đề khác cũng bị chặn (không ghi log, không trừ lượt); hết giờ + 10 phút thì thôi; thầy / bạn khác không ảnh hưởng", async () => {
    // Trạng thái từ test trước: đề X là EXAM, X.stu có lượt chưa nộp vừa bắt đầu ("thầy mở lại")
    const t = await prisma.test.findUniqueOrThrow({ where: { id: X.testId }, select: { type: true, duration: true } });
    assert.equal(t.type, "EXAM");
    assert.equal(await inLiveExam(X.stu.id), true);
    assert.equal(await inLiveExam(S.sA.id), false);
    const before = await prisma.aiChatLog.count({ where: { userId: X.stu.id } });
    const remaining = (await askStatus(X.stu.id)).remaining;
    await rejects(ask({ userId: X.stu.id, source: "chat", text: "Tìm nguyên hàm đổi biến" }), "FORBIDDEN", /giờ làm bài kiểm tra/);
    await rejects(ask({ userId: X.stu.id, source: "chat", imageUrl: "https://cdn.teacherduc.me/de.jpg" }), "FORBIDDEN", /giờ làm bài kiểm tra/);
    // Câu của một đề BTVN khác (đã nối video) cũng là đường lách
    await rejects(ask({ userId: X.stu.id, source: "button", questionId: S.q[0] }), "FORBIDDEN", /giờ làm bài kiểm tra/);
    assert.equal(await prisma.aiChatLog.count({ where: { userId: X.stu.id } }), before);
    assert.equal((await askStatus(X.stu.id)).remaining, remaining);
    assert.equal((await ask({ userId: S.teacher.id, source: "chat", text: "Tìm nguyên hàm đổi biến" })).kind, "ai");
    assert.equal((await ask({ userId: S.sA.id, source: "button", questionId: X.q[0] })).kind, "map");

    // Hết thời lượng đề + 10 phút mà chưa nộp (bỏ dở): ô chat dùng lại được, riêng câu của đề đó vẫn chờ nộp
    const late = new Date(Date.now() + (t.duration + 11) * 60_000);
    assert.equal(await inLiveExam(X.stu.id, late), false);
    assert.equal(await inLiveExam(X.stu.id, new Date(Date.now() + (t.duration + 5) * 60_000)), true, "còn trong 10 phút ân hạn");
    await prisma.studentAttempt.updateMany({ where: { userId: X.stu.id, testId: X.testId, completedAt: null }, data: { startedAt: new Date(Date.now() - (t.duration + 11) * 60_000) } });
    assert.equal(await inLiveExam(X.stu.id), false);
    assert.equal((await ask({ userId: X.stu.id, source: "chat", text: "Tìm nguyên hàm đổi biến" })).kind, "ai");
    // (lượt chưa nộp giờ cũ hơn lượt đã nộp → theo quy tắc lượt thừa thì câu của đề này cũng mở lại)
    assert.equal((await ask({ userId: X.stu.id, source: "button", questionId: X.q[0] })).kind, "map");
  });

  test("BTVN (HOMEWORK) đang làm dở thì không chặn: vừa làm vừa xem thầy giảng", async () => {
    await prisma.studentAttempt.create({ data: { userId: X.stu.id, testId: X.testId } });
    await prisma.test.update({ where: { id: X.testId }, data: { type: "HOMEWORK" } });
    assert.deepEqual((await questionMapStatus(X.stu.id, X.testId, { taking: true })).mapped, [X.q[0]]);
    assert.equal((await ask({ userId: X.stu.id, source: "button", questionId: X.q[0] })).kind, "map");
    assert.equal(await inLiveExam(X.stu.id), false);
    assert.equal((await ask({ userId: X.stu.id, source: "chat", text: "Tìm nguyên hàm đổi biến" })).kind, "ai");
    await prisma.studentAttempt.deleteMany({ where: { userId: X.stu.id, testId: X.testId } });
  });

  test("tdk.py gửi dồn 4 lần PUT cùng bài + nguồn cùng lúc → xếp hàng, không dư đoạn trùng, id đoạn cũ giữ nguyên (map không mất)", async () => {
    const body = {
      videoSource: "LECTURE",
      segments: [
        { startSec: 10, endSec: 200, title: "VD1: Nguyên hàm đổi biến", exampleLatex: "Tìm nguyên hàm $\\int 2x(x^2+1)^5 dx$", tags: ["nguyên hàm", "đổi biến"] },
        { startSec: 210, endSec: 400, title: "VD2: Nguyên hàm hàm lượng giác", exampleLatex: "Tìm $\\int \\sin 2x dx$", tags: ["nguyên hàm", "lượng giác"] },
        { startSec: 410, endSec: 600, title: "VD3: Nguyên hàm từng phần", exampleLatex: "Tìm $\\int x \\ln x dx$", tags: ["nguyên hàm", "từng phần"] },
      ],
    };
    const rs = await Promise.all([1, 2, 3, 4].map(() => replaceSegments(S.ctx, X.lesson, body)));
    assert.equal(rs.reduce((n, r) => n + r.created, 0), 1, "VD3 chỉ được tạo đúng một lần");
    const rows = await prisma.videoSegment.findMany({ where: { lessonId: X.lesson, videoSource: "LECTURE" }, orderBy: { position: "asc" }, select: { id: true, position: true, title: true } });
    assert.deepEqual(rows.map((r) => r.position), [0, 1, 2]);
    assert.deepEqual(rows.slice(0, 2).map((r) => r.id), X.lec, "đoạn cũ giữ id");
    assert.equal((await prisma.questionVideoMap.count({ where: { questionId: X.q[0] } })), 3, "map câu 1 còn nguyên");
    assert.equal(await prisma.videoSegment.count({ where: { lessonId: X.lesson, videoSource: "HOMEWORK" } }), 1, "nguồn kia không đụng");
  });

  test("tìm theo chữ: gõ không dấu vẫn khớp; đề dài hơn cả đoạn (AI đọc từ ảnh) vẫn ra đúng đoạn; đề 5 000 ký tự không lỗi; không có khoá → rỗng; tìm theo nghĩa chỉ trả đoạn trong khoá, không chương ẩn", async () => {
    const cid = [S.courseA];
    const short = await findCandidates({ text: "nguyen ham doi bien", courseIds: cid, limit: 5 });
    assert.ok(short.some((h) => h.id === X.lec[0]), "gõ không dấu vẫn ra đoạn đổi biến");
    assert.ok(short.every((h) => h.score > 0.15 && h.score <= 1));
    const longQ = `Cho hàm số f(x) liên tục trên R thoả mãn nhiều điều kiện phụ rất dài dòng khác nhau, hãy tìm nguyên hàm $\\int 2x(x^2+1)^5 dx$ bằng phương pháp đổi biến số, sau đó so sánh với kết quả khai triển trực tiếp và nhận xét\nNguyên hàm\nnguyên hàm đổi biến`;
    assert.ok(longQ.length > 150);
    const long = await findCandidates({ text: longQ, courseIds: cid, limit: 5 });
    assert.equal(long[0]?.id, X.lec[0], "đề dài hơn cả đoạn vẫn tìm ra đúng đoạn");
    const huge = await findCandidates({ text: `Tìm nguyên hàm đổi biến ${"x".repeat(5000)}`, courseIds: cid, limit: 5 });
    assert.ok(huge.some((h) => h.id === X.lec[0]), "đề quá dài vẫn tìm ra (phần đầu đủ nhận dạng), không lỗi");
    assert.deepEqual(await findCandidates({ text: "nguyên hàm", courseIds: [], limit: 5 }), [], "không có khoá nào → rỗng, không truy vấn");
    const [v] = await getAi()!.embed(["Tìm nguyên hàm $\\int 2x(x^2+1)^5 dx$ VD1: Nguyên hàm đổi biến"], "query");
    const filtered = await findCandidates({ vector: v, courseIds: cid, limit: 3 });
    assert.equal(filtered[0]?.id, X.lec[0], "đoạn gần nghĩa nhất đứng đầu");
    assert.ok(filtered.every((h) => h.lessonId !== S.LB && h.lessonId !== S.L3), "chỉ đoạn trong khoá A, không chương ẩn");
    // Người thấy mọi khoá (thầy, học sinh chưa xếp lớp): chương ẩn vẫn bị loại, kể cả khi đoạn trong chương ẩn gần nghĩa nhất
    const [vHidden] = await getAi()!.embed(["Đơn điệu nâng cao (chương ẩn) Xét tính đơn điệu của hàm số có tham số"], "query");
    const open = await findCandidates({ vector: vHidden, courseIds: null, limit: 12 });
    // DB trống của CI chỉ có vài đoạn do test tạo → kỳ vọng min(12, số đoạn có vector ngoài chương ẩn)
    const [{ n: openCount }] = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM "VideoSegment" s JOIN "Lesson" l ON l.id = s."lessonId" JOIN "Chapter" c ON c.id = l."chapterId"
      WHERE s.embedding IS NOT NULL AND c."isHidden" = false`;
    assert.ok(openCount >= 2, "đủ dữ liệu để bài kiểm có nghĩa");
    assert.equal(open.length, Math.min(12, openCount), "quét chính xác: đủ ứng viên dù đoạn gần nhất nằm trong chương ẩn");
    assert.ok(!open.some((h) => h.id === S.l3seg), "không trả đoạn trong chương ẩn");
  });

  test("gộp nghĩa + chữ theo thứ hạng: 20 đoạn cùng trùng cụm từ (điểm chữ đều 1,0) không đẩy đoạn gần nghĩa nhất ra khỏi 12 ứng viên", async () => {
    const cls = await fx.cls();
    const l = await fx.homeworkLesson({ classIds: [cls.id] });
    await prisma.lesson.update({ where: { id: l.id }, data: { videoUrl: YT } });
    const courseId = (await prisma.chapter.findUniqueOrThrow({ where: { id: l.chapterId } })).courseId;
    const special = "Giải bất phương trình mũ chứa tham số m bằng cách đặt ẩn phụ rồi lập bảng biến thiên";
    const r = await replaceSegments(S.ctx, l.id, {
      videoSource: "LECTURE",
      segments: [
        ...Array.from({ length: 20 }, (_, i) => ({ startSec: i * 100, endSec: i * 100 + 90, title: "Bất phương trình mũ — ví dụ " + (i + 1), exampleLatex: "Giải bất phương trình mũ, cơ số " + (i + 2) })),
        // Đoạn đúng dạng nằm cuối video → theo chữ nó xếp sau 20 đoạn kia (điểm bằng nhau, xếp theo giây)
        { startSec: 5000, endSec: 5300, title: "VD khó", exampleLatex: special },
      ],
    });
    const target = r.segments[20].id;
    await embedPending();
    const text = "bất phương trình mũ";
    const byText = await findCandidates({ text, courseIds: [courseId], limit: 12 });
    assert.equal(byText.length, 12);
    assert.ok(!byText.some((h) => h.id === target), "chỉ theo chữ thì đoạn đúng dạng bị 12 đoạn trùng chữ che mất (tiền đề của test)");
    const [vector] = await getAi()!.embed([special], "query");
    const both = await findCandidates({ vector, text, courseIds: [courseId], limit: 12 });
    assert.equal(both.length, 12);
    assert.equal(both[0].id, target, "đoạn gần nghĩa nhất đứng đầu");
    assert.ok(both.filter((h) => byText.slice(0, 6).some((t) => t.id === h.id)).length >= 5, "nửa đầu danh sách theo chữ vẫn có mặt");
    assert.ok(both.every((h) => h.score > 0 && h.score <= 1.0001));
    assert.equal(new Set(both.map((h) => h.id)).size, 12, "không trùng");
    // mergeRanked: lấy xen kẽ, bỏ trùng, giữ điểm thô cao nhất
    const mk = (id: string, score: number) => ({ ...both[0], id, score });
    assert.deepEqual(
      mergeRanked([[mk("a", 0.7), mk("b", 0.6), mk("c", 0.5)], [mk("x", 1), mk("a", 0.9), mk("y", 0.8)]], 4).map((h) => [h.id, h.score]),
      [["a", 0.9], ["x", 1], ["b", 0.6], ["c", 0.5]],
    );
    assert.deepEqual(mergeRanked([], 5), []);
    assert.deepEqual(mergeRanked([[mk("a", 0.7)]], 0), []);
  });

  test("đổi model embedding (hay DB local chuyển từ AI giả lập sang khoá thật): tìm theo nghĩa bỏ qua vector của model khác; cron (refresh) tính lại, hàng đợi thường thì không đụng", async () => {
    const cls = await fx.cls();
    const l = await fx.homeworkLesson({ classIds: [cls.id] });
    await prisma.lesson.update({ where: { id: l.id }, data: { videoUrl: YT } });
    const courseId = (await prisma.chapter.findUniqueOrThrow({ where: { id: l.chapterId } })).courseId;
    const texts = ["Cấp số cộng: tìm số hạng tổng quát", "Cấp số nhân: tính tổng n số hạng đầu"];
    const r = await replaceSegments(S.ctx, l.id, { videoSource: "LECTURE", segments: texts.map((t, i) => ({ startSec: i * 100, endSec: i * 100 + 90, title: t })) });
    const [a, b] = r.segments.map((s) => s.id);
    await embedPending(200, { lessonId: l.id });
    const model = getAi()!.embedModel;
    const modelOf = async (id: string) => (await prisma.videoSegment.findUniqueOrThrow({ where: { id }, select: { embedModel: true } })).embedModel;
    assert.equal(await modelOf(a), model);
    // Đoạn a mang vector của một model cũ
    const oldVec = await readEmbedding(a);
    await prisma.videoSegment.update({ where: { id: a }, data: { embedModel: "model-cu/768" } });
    const [vector] = await getAi()!.embed([texts[0]], "query");
    const strict = await findCandidates({ vector, embedModel: model, courseIds: [courseId], limit: 5 });
    assert.deepEqual(strict.map((h) => h.id), [b], "vector của model khác không được đem ra so");
    const withText = await findCandidates({ vector, embedModel: model, text: texts[0], courseIds: [courseId], limit: 5 });
    assert.ok(withText.some((h) => h.id === a), "đoạn đó vẫn tìm được theo chữ trong lúc chờ tính lại");
    // Hàng đợi thường (sau khi nhận đoạn) chỉ tính đoạn chưa có embedding
    assert.equal((await embedPending(200, { lessonId: l.id })).embedded, 0);
    assert.equal(await modelOf(a), "model-cu/768");
    // Cron: tính lại đoạn lệch model, không đụng đoạn đã đúng
    const fixed = await embedPending(200, { lessonId: l.id, refresh: true });
    assert.deepEqual([fixed.embedded, fixed.pending], [1, 0]);
    assert.equal(await modelOf(a), model);
    assert.deepEqual(await readEmbedding(a), oldVec, "cùng chữ, cùng model → cùng vector");
    assert.equal((await findCandidates({ vector, embedModel: model, courseIds: [courseId], limit: 5 }))[0].id, a);
  });
});
