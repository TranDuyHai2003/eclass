/**
 * Trang "Mục lục video" của thầy (docs/ai-reviews/ai-tim-bai/PLAN.md mục 6.5): logic thuần lib/video-index.ts +
 * lưu qua saveVideoIndex (cùng kiểm tra / giữ id như API v1).
 */
import { test, describe, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { ApiError, upsertLessonTest } from "@/lib/lesson-api";
import { getTestVideoMap, listSegments, replaceSegments, replaceTestVideoMap, saveVideoIndex, webCtx } from "@/lib/segment-api";
import { configureEmbedQueue } from "@/lib/ai/embed-queue";
import { buildSaveBody, fmtTime, parseQuestionList, parseTime, toDraft, type DraftSegment } from "@/lib/video-index";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
before(() => configureEmbedQueue({ autoSweep: false }));
after(async () => {
  await fx.cleanup();
  await disconnect();
});

const draft = (start: string, end: string, title: string, extra: Partial<DraftSegment> = {}): DraftSegment => ({ key: title, start, end, title, exampleLatex: "", summary: "", tags: "", difficulty: "", questions: "", ...extra });

describe("Giờ / số câu", () => {
  test("parseTime nhận m:ss, h:mm:ss, dấu chấm, số giây; từ chối sai", () => {
    assert.equal(parseTime("12:05"), 725);
    assert.equal(parseTime("1:02:03"), 3723);
    assert.equal(parseTime("62:03"), 3723);
    assert.equal(parseTime("12.05"), 725);
    assert.equal(parseTime("725"), 725);
    assert.equal(parseTime(" 0:07 "), 7);
    for (const bad of ["", "1:2:3:4", "12:60", "1:60:00", "abc", "-5"]) assert.equal(parseTime(bad), null, bad);
    assert.equal(fmtTime(3723), "1:02:03");
    assert.equal(fmtTime(725), "12:05");
  });
  test("parseQuestionList: phẩy / chấm phẩy / cách; bỏ trùng; ngoài đề → lỗi", () => {
    assert.deepEqual(parseQuestionList("3, 4;5 3", 11), { ok: true, list: [3, 4, 5] });
    assert.deepEqual(parseQuestionList("", 11), { ok: true, list: [] });
    assert.equal(parseQuestionList("12", 11).ok, false);
    assert.equal(parseQuestionList("câu 3", 11).ok, false);
    assert.match((parseQuestionList("1", 0) as { error: string }).error, /chưa có đề/);
  });
});

describe("buildSaveBody", () => {
  test("sắp theo giây bắt đầu; map dùng vị trí SAU khi sắp; tags tách dấu phẩy", () => {
    const r = buildSaveBody([draft("10:00", "15:00", "B", { questions: "2" }), draft("0:30", "9:00", "A", { questions: "1, 3", tags: "đơn điệu, tham số m ,", exampleLatex: " $x^2$ " })], { questionCount: 3 });
    assert.ok(r.ok);
    assert.deepEqual(r.body.segments.map((s) => s.title), ["A", "B"]);
    assert.deepEqual(r.body.segments[0].tags, ["đơn điệu", "tham số m"]);
    assert.equal(r.body.segments[0].exampleLatex, "$x^2$");
    assert.equal(r.body.segments[1].exampleLatex, null);
    assert.deepEqual(r.body.links, [{ question: 1, segmentIndex: 0 }, { question: 3, segmentIndex: 0 }, { question: 2, segmentIndex: 1 }]);
  });
  test("lỗi báo theo số đoạn thầy đang thấy: giờ sai, kết thúc trước bắt đầu, chồng nhau, thiếu tên, vượt độ dài, câu ngoài đề", () => {
    const err = (drafts: DraftSegment[], re: RegExp, duration?: number) => {
      const r = buildSaveBody(drafts, { questionCount: 3, duration });
      assert.equal(r.ok, false);
      assert.match((r as { error: string }).error, re);
    };
    err([draft("0:00", "1:00", "A"), draft("x", "2:00", "B")], /Đoạn 2: giờ bắt đầu/);
    err([draft("5:00", "4:00", "A")], /Đoạn 1: giờ kết thúc phải sau/);
    err([draft("5:00", "9:00", "A"), draft("0:00", "6:00", "B")], /Đoạn 2 và đoạn 1 chồng nhau/);
    err([draft("0:00", "1:00", " ")], /thiếu tên/);
    err([draft("0:00", "61:00", "A")], /vượt độ dài/, 3600);
    err([draft("0:00", "1:00", "A", { questions: "4" })], /câu 4 không có/);
    err([draft("0:00", "1:00", "A", { tags: Array.from({ length: 21 }, (_, i) => `t${i}`).join(",") })], /20 từ khoá/);
  });
  test("toDraft → buildSaveBody giữ nguyên dữ liệu (không đổi gì thì thân lưu như cũ)", () => {
    const saved = { id: "s1", startSec: 725, endSec: 1120, title: "VD1", exampleLatex: "$y=x^3$", summary: "Tính $y'$", tags: ["đơn điệu", "hàm bậc ba"], difficulty: "dễ" };
    const r = buildSaveBody([toDraft(saved, [2])], { questionCount: 3 });
    assert.ok(r.ok);
    const { id, ...rest } = saved;
    void id;
    assert.deepEqual(r.body.segments[0], rest);
    assert.deepEqual(r.body.links, [{ question: 2, segmentIndex: 0 }]);
  });
});

describe("saveVideoIndex (lưu từ trang thầy)", () => {
  async function setup() {
    const teacher = await fx.user({ role: "TEACHER" });
    const ctx = webCtx({ id: teacher.id, name: teacher.name, role: "TEACHER" });
    const l0 = await fx.homeworkLesson();
    const l = await prisma.lesson.update({ where: { id: l0.id }, data: { videoUrl: "https://youtu.be/abc123def45", homeworkVideoUrl: "https://youtu.be/hw1234567ab" } });
    await upsertLessonTest(ctx, l.id, {
      pdfUrl: "https://cdn.teacherduc.me/x.pdf",
      sections: [{ name: "Phần I", questions: [{ type: "SHORT_ANSWER", correctAnswer: "1" }, { type: "SHORT_ANSWER", correctAnswer: "2" }, { type: "SHORT_ANSWER", correctAnswer: "3" }] }],
    });
    await replaceSegments(ctx, l.id, { videoSource: "LECTURE", segments: [{ startSec: 0, endSec: 100, title: "G1" }] });
    await replaceSegments(ctx, l.id, { videoSource: "HOMEWORK", segments: [{ startSec: 0, endSec: 100, title: "H1" }, { startSec: 100, endSec: 200, title: "H2" }] });
    await replaceTestVideoMap(ctx, l.id, { map: [{ question: 1, videoSource: "LECTURE", segmentIndex: 0 }, { question: 2, videoSource: "HOMEWORK", segmentIndex: 0 }] });
    return { ctx, l };
  }
  const seg = (startSec: number, title: string) => ({ startSec, endSec: startSec + 100, title, exampleLatex: null, summary: null, tags: [], difficulty: null });

  test("thay đoạn + map của MỘT video, map của video kia giữ nguyên; đoạn không đổi chữ giữ id", async () => {
    const { ctx, l } = await setup();
    const before = (await listSegments(ctx, l.id)).segments;
    const h1 = before.find((s) => s.title === "H1")!;
    const r = await saveVideoIndex(ctx, l.id, "HOMEWORK", { segments: [seg(5, "H1"), seg(300, "H3")], links: [{ question: 3, segmentIndex: 1 }, { question: 2, segmentIndex: 0 }] });
    assert.deepEqual(r.segments.map((s) => s.title), ["H1", "H3"]);
    assert.equal(r.segments[0].id, h1.id, "đổi giây, giữ chữ → giữ id");
    assert.equal(r.segments[0].startSec, 5);
    const map = (await getTestVideoMap(ctx, l.id)).map.map((m) => `${m.question}:${m.title}`);
    assert.deepEqual(map, ["1:G1", "2:H1", "3:H3"], "map câu 1 (video bài giảng) giữ nguyên");
  });

  test("dữ liệu sai → 400 và KHÔNG ghi gì (đoạn + map như cũ)", async () => {
    const { ctx, l } = await setup();
    const snap = async () => JSON.stringify([(await listSegments(ctx, l.id)).segments.map((s) => [s.id, s.startSec, s.title]), (await getTestVideoMap(ctx, l.id)).map]);
    const before = await snap();
    const bad = async (body: { segments: unknown; links: unknown }, re: RegExp) =>
      assert.rejects(saveVideoIndex(ctx, l.id, "HOMEWORK", body), (e: unknown) => e instanceof ApiError && e.status === 400 && re.test(e.message));
    await bad({ segments: [seg(0, "X")], links: [{ question: 4, segmentIndex: 0 }] }, /question/);
    await bad({ segments: [seg(0, "X")], links: [{ question: 1, segmentIndex: 1 }] }, /segmentIndex/);
    await bad({ segments: [{ startSec: 5, endSec: 5, title: "X" }], links: [] }, /endSec/);
    await bad({ segments: [seg(0, "X")], links: "x" }, /links/);
    assert.equal(await snap(), before);
  });

  test("bài chưa có đề: lưu đoạn được, nối câu → 400; nguồn sai → 400; bài chưa có video → 400", async () => {
    const teacher = await fx.user({ role: "TEACHER" });
    const ctx = webCtx({ id: teacher.id, role: "TEACHER" });
    const l0 = await fx.homeworkLesson();
    const l = await prisma.lesson.update({ where: { id: l0.id }, data: { videoUrl: "https://youtu.be/abc123def45", homeworkVideoUrl: null } });
    const r = await saveVideoIndex(ctx, l.id, "LECTURE", { segments: [seg(0, "A")], links: [] });
    assert.equal(r.segments.length, 1);
    assert.deepEqual(r.map, []);
    await assert.rejects(saveVideoIndex(ctx, l.id, "LECTURE", { segments: [seg(0, "A")], links: [{ question: 1, segmentIndex: 0 }] }), /chưa có đề/);
    await assert.rejects(saveVideoIndex(ctx, l.id, "VIDEO", { segments: [], links: [] }), /videoSource/);
    await assert.rejects(saveVideoIndex(ctx, l.id, "HOMEWORK", { segments: [seg(0, "A")], links: [] }), /chưa có video chữa BTVN/);
  });
});
