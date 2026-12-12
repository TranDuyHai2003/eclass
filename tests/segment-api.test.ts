/**
 * API v1 phân đoạn video + nối câu ↔ đoạn + hàng đợi embedding (docs/ai-reviews/ai-tim-bai/PLAN.md GĐ 1).
 */
import { test, describe, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { ApiError, authenticateApiKey, generateApiKey, upsertLessonTest, type ApiCtx } from "@/lib/lesson-api";
import { deleteSegments, getTestVideoMap, listSegments, parseSegment, replaceSegments, replaceTestVideoMap, segmentHash } from "@/lib/segment-api";
import { configureEmbedQueue, embedPending, readEmbedding, segmentText, toVectorLiteral } from "@/lib/ai/embed-queue";
import { EMBED_DIM, setAiProvider, type AiProvider } from "@/lib/ai/provider";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
before(() => configureEmbedQueue({ autoSweep: false }));
after(async () => {
  setAiProvider(undefined);
  await fx.cleanup();
  await disconnect();
});

const rejects = async (p: Promise<unknown>, status: number, re?: RegExp) => {
  await assert.rejects(p, (e: unknown) => e instanceof ApiError && e.status === status && (!re || re.test(e.message)));
};

async function ctxFor(courseIds: string[] = []): Promise<ApiCtx> {
  const owner = await fx.user({ role: "TEACHER" });
  const k = generateApiKey();
  await prisma.apiKey.create({ data: { name: "thử", prefix: k.prefix, keyHash: k.keyHash, userId: owner.id, courseIds } });
  return authenticateApiKey(`Bearer ${k.key}`);
}

async function lessonWithVideo(opts: { homework?: boolean } = {}) {
  const l = await fx.homeworkLesson();
  return prisma.lesson.update({ where: { id: l.id }, data: { videoUrl: "https://youtu.be/abc123def45", homeworkVideoUrl: opts.homework ? "https://youtu.be/hw1234567ab" : null } });
}

const seg = (startSec: number, title: string, extra: Record<string, unknown> = {}) => ({ startSec, endSec: startSec + 100, title, ...extra });

/** AI giả: vector = one-hot theo từ khoá để kiểm cosine */
function fakeAi(): AiProvider & { calls: string[][] } {
  const calls: string[][] = [];
  return {
    name: "fake-onehot",
    embedModel: "fake/768",
    calls,
    async readProblem() {
      throw new Error("không dùng trong test này");
    },
    async answer() {
      throw new Error("không dùng trong test này");
    },
    async embed(texts) {
      calls.push(texts);
      return texts.map((t) => {
        const v = new Array(EMBED_DIM).fill(0);
        v[t.includes("đạo hàm") ? 0 : t.includes("lượng giác") ? 1 : 2] = 1;
        return v;
      });
    },
  };
}

describe("Kiểm tra dữ liệu đoạn", () => {
  test("thiếu / sai kiểu / endSec ≤ startSec / quá dài → 400", () => {
    const bad = (raw: unknown, re: RegExp) => assert.throws(() => parseSegment(raw, 0), (e: unknown) => e instanceof ApiError && e.status === 400 && re.test(e.message));
    bad("x", /segments\[0\]/);
    bad({ startSec: 1, endSec: 2 }, /title/);
    bad({ startSec: "1", endSec: 2, title: "a" }, /startSec/);
    bad({ startSec: 5, endSec: 5, title: "a" }, /endSec phải lớn hơn/);
    bad({ startSec: 0, endSec: 10, title: "a".repeat(201) }, /title/);
    bad({ startSec: 0, endSec: 10, title: "a", tags: "x" }, /tags/);
    const ok = parseSegment({ startSec: 0, endSec: 10, title: "  VD1  ", exampleLatex: "", tags: ["a", " b "], difficulty: "vừa" }, 0);
    assert.deepEqual(ok, { startSec: 0, endSec: 10, title: "VD1", exampleLatex: null, summary: null, tags: ["a", "b"], difficulty: "vừa" });
  });
  test("textHash theo chữ (title + exampleLatex + summary + tags), không theo giây / độ khó", () => {
    const a = parseSegment(seg(0, "VD1", { exampleLatex: "$x^2$", tags: ["a"] }), 0);
    const b = parseSegment(seg(50, "VD1", { exampleLatex: "$x^2$", tags: ["a"], difficulty: "khó" }), 0);
    const c = parseSegment(seg(0, "VD1", { exampleLatex: "$x^3$", tags: ["a"] }), 0);
    assert.equal(segmentHash(a), segmentHash(b));
    assert.notEqual(segmentHash(a), segmentHash(c));
    assert.equal(segmentText(a), "VD1\n$x^2$\na");
  });
});

describe("Gửi đoạn", () => {
  test("bài chưa có video → 400; mã giới hạn khoá khác → 403; nguồn sai → 400", async () => {
    const l = await fx.homeworkLesson();
    const ctx = await ctxFor();
    await rejects(replaceSegments(ctx, l.id, { videoSource: "LECTURE", segments: [seg(0, "a")] }), 400, /chưa có video bài giảng/);
    await rejects(replaceSegments(ctx, l.id, { videoSource: "HOMEWORK", segments: [seg(0, "a")] }), 400, /video chữa BTVN/);
    await rejects(replaceSegments(ctx, l.id, { videoSource: "ABC", segments: [] }), 400, /videoSource/);
    const other = await ctxFor(["khoa-khac"]);
    await rejects(replaceSegments(other, l.id, { videoSource: "LECTURE", segments: [] }), 403);
    await rejects(listSegments(other, l.id), 403);
  });

  test("gửi lại: đoạn cùng nội dung giữ id (đổi giây vẫn giữ), đoạn mới thêm, đoạn bỏ xoá; mảng rỗng xoá hết", async () => {
    const l = await lessonWithVideo();
    const ctx = await ctxFor();
    const r1 = await replaceSegments(ctx, l.id, { videoSource: "LECTURE", segments: [seg(0, "VD1"), seg(200, "VD2"), seg(400, "VD3")] });
    assert.equal(r1.created, 3);
    assert.deepEqual(r1.segments.map((s) => [s.title, s.position]), [["VD1", 0], ["VD2", 1], ["VD3", 2]]);
    const [id1, id2] = r1.segments.map((s) => s.id);
    const r2 = await replaceSegments(ctx, l.id, { videoSource: "LECTURE", segments: [seg(10, "VD2"), seg(300, "VD1"), seg(500, "VD4")] });
    assert.equal(r2.created, 1);
    assert.deepEqual(r2.segments.map((s) => [s.title, s.id === id2 || s.id === id1, s.startSec]), [["VD2", true, 10], ["VD1", true, 300], ["VD4", false, 500]]);
    assert.equal(r2.segments[0].id, id2);
    assert.equal(r2.segments[1].id, id1);
    assert.equal(await prisma.videoSegment.count({ where: { lessonId: l.id } }), 3, "VD3 đã xoá");
    const r3 = await replaceSegments(ctx, l.id, { videoSource: "LECTURE", segments: [] });
    assert.equal(r3.segments.length, 0);
    assert.equal(await prisma.videoSegment.count({ where: { lessonId: l.id } }), 0);
  });

  test("hai nguồn video độc lập; DELETE một nguồn không đụng nguồn kia", async () => {
    const l = await lessonWithVideo({ homework: true });
    const ctx = await ctxFor();
    await replaceSegments(ctx, l.id, { videoSource: "LECTURE", segments: [seg(0, "G1")] });
    await replaceSegments(ctx, l.id, { videoSource: "HOMEWORK", segments: [seg(0, "H1"), seg(100, "H2")] });
    assert.deepEqual((await listSegments(ctx, l.id)).segments.map((s) => `${s.videoSource}:${s.title}`), ["LECTURE:G1", "HOMEWORK:H1", "HOMEWORK:H2"]);
    assert.equal((await deleteSegments(ctx, l.id, "homework")).deleted, 2);
    assert.deepEqual((await listSegments(ctx, l.id)).segments.map((s) => s.title), ["G1"]);
  });
});

describe("Nối câu ↔ đoạn", () => {
  async function lessonWithTest() {
    const l = await lessonWithVideo({ homework: true });
    const ctx = await ctxFor();
    await upsertLessonTest(ctx, l.id, {
      pdfUrl: "https://cdn.teacherduc.me/x.pdf",
      sections: [
        { name: "Phần I", questions: [{ type: "MULTIPLE_CHOICE", correctAnswer: "A" }, { type: "MULTIPLE_CHOICE", correctAnswer: "B" }] },
        { name: "Phần II", questions: [{ type: "SHORT_ANSWER", correctAnswer: "5" }] },
      ],
    });
    await replaceSegments(ctx, l.id, { videoSource: "LECTURE", segments: [seg(0, "G1"), seg(100, "G2")] });
    await replaceSegments(ctx, l.id, { videoSource: "HOMEWORK", segments: [seg(0, "H1")] });
    return { l, ctx };
  }

  test("chọn câu bằng question / section+index / questionId, đoạn bằng segmentIndex / segmentId; thay toàn bộ; trùng bỏ", async () => {
    const { l, ctx } = await lessonWithTest();
    const segs = (await listSegments(ctx, l.id)).segments;
    const g2 = segs.find((s) => s.title === "G2")!;
    const qs = await prisma.question.findMany({ where: { section: { test: { lessonId: l.id } } }, orderBy: [{ section: { position: "asc" } }, { position: "asc" }], select: { id: true } });
    const r = await replaceTestVideoMap(ctx, l.id, {
      map: [
        { question: 3, segmentIndex: 1 },
        { section: 1, index: 2, videoSource: "HOMEWORK", segmentIndex: 0, note: "BTVN" },
        { questionId: qs[0].id, segmentId: g2.id },
        { question: 3, segmentId: g2.id }, // trùng dòng 1
      ],
    });
    assert.deepEqual(r.map.map((m) => [m.question, m.section, m.index, m.videoSource, m.title, m.note]), [
      [1, 1, 1, "LECTURE", "G2", null],
      [2, 1, 2, "HOMEWORK", "H1", "BTVN"],
      [3, 2, 1, "LECTURE", "G2", null],
    ]);
    assert.deepEqual((await listSegments(ctx, l.id)).segments.find((s) => s.title === "G2")!.mapped.sort(), [qs[0].id, qs[2].id].sort());
    const r2 = await replaceTestVideoMap(ctx, l.id, { map: [{ question: 1, segmentIndex: 0 }] });
    assert.deepEqual(r2.map.map((m) => [m.question, m.title]), [[1, "G1"]]);
    assert.deepEqual((await getTestVideoMap(ctx, l.id)).map.length, 1);
  });

  test("lỗi: câu ngoài đề, đoạn ngoài bài, bài chưa có đề", async () => {
    const { l, ctx } = await lessonWithTest();
    await rejects(replaceTestVideoMap(ctx, l.id, { map: [{ question: 4, segmentIndex: 0 }] }), 400, /question/);
    await rejects(replaceTestVideoMap(ctx, l.id, { map: [{ section: 2, index: 2, segmentIndex: 0 }] }), 400, /không có câu 2 ở phần 2/);
    await rejects(replaceTestVideoMap(ctx, l.id, { map: [{ question: 1, segmentIndex: 2 }] }), 400, /không có đoạn thứ 2/);
    await rejects(replaceTestVideoMap(ctx, l.id, { map: [{ question: 1, segmentId: "khong-co" }] }), 400, /segmentId/);
    await rejects(replaceTestVideoMap(ctx, l.id, { map: [{ question: 1 }] }), 400, /segmentId hoặc segmentIndex/);
    const noTest = await lessonWithVideo();
    await rejects(replaceTestVideoMap(ctx, noTest.id, { map: [] }), 404, /chưa có đề/);
  });

  test("gửi lại đoạn: đoạn giữ nội dung giữ map, đoạn bỏ → map mất; xoá đề → map mất", async () => {
    const { l, ctx } = await lessonWithTest();
    await replaceTestVideoMap(ctx, l.id, { map: [{ question: 1, segmentIndex: 0 }, { question: 2, segmentIndex: 1 }] });
    await replaceSegments(ctx, l.id, { videoSource: "LECTURE", segments: [seg(50, "G1"), seg(150, "G9")] });
    const m = (await getTestVideoMap(ctx, l.id)).map;
    assert.deepEqual(m.map((x) => [x.question, x.title, x.startSec]), [[1, "G1", 50]]);
    await prisma.test.deleteMany({ where: { lessonId: l.id } });
    assert.equal(await prisma.questionVideoMap.count({ where: { segment: { lessonId: l.id } } }), 0);
  });
});

describe("Hàng đợi embedding (pgvector)", () => {
  test("không có khoá → bỏ qua, đoạn vẫn lưu; có AI → chỉ tính đoạn thiếu, ghi vector, tìm cosine đúng, gửi lại không tính lại", async () => {
    const l = await lessonWithVideo();
    const ctx = await ctxFor();
    setAiProvider(null);
    await replaceSegments(ctx, l.id, { videoSource: "LECTURE", segments: [seg(0, "Đạo hàm", { exampleLatex: "tính đạo hàm" }), seg(100, "Lượng giác", { tags: ["lượng giác"] })] });
    const r0 = await embedPending();
    assert.equal(r0.skipped, "no-key");
    assert.ok(r0.pending >= 2);

    const ai = fakeAi();
    setAiProvider(ai);
    const r1 = await embedPending();
    assert.ok(r1.embedded >= 2);
    const segs = (await listSegments(ctx, l.id)).segments;
    assert.ok(segs.every((s) => s.embedded));
    const dao = segs.find((s) => s.title === "Đạo hàm")!;
    const v = await readEmbedding(dao.id);
    assert.equal(v?.length, EMBED_DIM);
    assert.equal(v?.[0], 1);

    // Tìm theo cosine: vector hỏi "đạo hàm" phải ra đoạn Đạo hàm trước
    const q = new Array(EMBED_DIM).fill(0);
    q[0] = 1;
    const rows = await prisma.$queryRaw<{ title: string; d: number }[]>`
      SELECT title, (embedding <=> ${toVectorLiteral(q)}::vector)::float AS d FROM "VideoSegment" WHERE "lessonId" = ${l.id} ORDER BY d ASC`;
    assert.deepEqual(rows.map((r) => r.title), ["Đạo hàm", "Lượng giác"]);
    assert.ok(rows[0].d < 0.01 && rows[1].d > 0.9);

    // Gửi lại cùng nội dung (đổi giây) → vẫn embedded, AI không bị gọi thêm cho đoạn cũ
    const calls = ai.calls.length;
    await replaceSegments(ctx, l.id, { videoSource: "LECTURE", segments: [seg(5, "Đạo hàm", { exampleLatex: "tính đạo hàm" }), seg(105, "Lượng giác", { tags: ["lượng giác"] })] });
    await embedPending();
    assert.equal(ai.calls.length, calls);
    assert.ok((await listSegments(ctx, l.id)).segments.every((s) => s.embedded));
    setAiProvider(undefined);
  });

  test("gửi bài giảng rồi gửi BTVN ngay khi lượt embedding đầu chưa xong → lượt sau vẫn tính đoạn BTVN (không nằm chờ cron)", async () => {
    const l = await lessonWithVideo({ homework: true });
    const ctx = await ctxFor();
    const ai = fakeAi();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const slow: AiProvider = { ...ai, async embed(texts) { await gate; return ai.embed(texts, "document"); } };
    setAiProvider(slow);
    configureEmbedQueue({ autoSweep: true });
    try {
      await replaceSegments(ctx, l.id, { videoSource: "LECTURE", segments: [seg(0, "Đạo hàm")] }); // lượt 1 bắt đầu, treo ở embed
      await replaceSegments(ctx, l.id, { videoSource: "HOMEWORK", segments: [seg(0, "Chữa câu 1: lượng giác")] }); // lúc lượt 1 đang chạy
      release();
      for (let i = 0; i < 100 && !(await listSegments(ctx, l.id)).segments.every((s) => s.embedded); i++) await new Promise((r) => setTimeout(r, 50));
      const segs = (await listSegments(ctx, l.id)).segments;
      assert.deepEqual(segs.map((s) => [s.videoSource, s.embedded]), [["LECTURE", true], ["HOMEWORK", true]]);
    } finally {
      configureEmbedQueue({ autoSweep: false });
      setAiProvider(undefined);
    }
  });
});
