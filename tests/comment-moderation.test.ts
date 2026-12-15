/**
 * Báo cáo + chặn bình luận (docs/ai-reviews/parent-app/PLAN-bao-cao-binh-luan.md): ẩn với người báo, tự ẩn khi đủ người báo,
 * chặn / bỏ chặn, số bình luận khớp danh sách, thầy giữ lại / xoá, giới hạn số lượt.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { blockUser, commentReportQueue, countVisibleComments, hasBlocked, listBlocked, listVisibleComments, reportComment, resolveCommentReports, unblockUser, type CommentViewer } from "@/lib/comments/moderation";
import { COMMENT_AUTO_HIDE_AT, COMMENT_REPORTS_PER_DAY } from "@/lib/comments/shared";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});

const say = (lessonId: string, userId: string, content: string, parentId?: string) => prisma.comment.create({ data: { lessonId, userId, content, parentId } });
/** Mọi nội dung người xem thấy; kiểm luôn con số đếm khớp danh sách */
async function seen(lessonId: string, viewer: CommentViewer): Promise<string[]> {
  const rows = await listVisibleComments(lessonId, viewer);
  const all = rows.flatMap((c) => [c.content, ...c.children.map((r) => r.content)]).sort();
  assert.equal(await countVisibleComments(lessonId, viewer), all.length, "số đếm lệch danh sách");
  return all;
}
async function scene() {
  const lesson = await fx.homeworkLesson();
  const teacher = await fx.user({ role: "TEACHER" });
  const [bad, an, binh] = [await fx.user(), await fx.user(), await fx.user()];
  const root = await say(lesson.id, bad.id, "xấu");
  const reply = await say(lesson.id, an.id, "đáp", root.id);
  const good = await say(lesson.id, binh.id, "tốt");
  const badReply = await say(lesson.id, bad.id, "xấu 2", good.id);
  return { lessonId: lesson.id, teacher, bad, an, binh, root, reply, good, badReply };
}
const bells = (userId: string) => prisma.notification.count({ where: { userId, link: "/teacher/comment-reports" } });

test("Báo cáo: ẩn ngay với người báo, người khác vẫn thấy, thầy nhận một chuông, báo lại không nhân đôi", async () => {
  const s = await scene();
  const before = await bells(s.teacher.id);
  await reportComment(s.an.id, s.root.id, "BULLY", "  chửi bạn  ");
  await reportComment(s.an.id, s.root.id, "SPAM");
  assert.deepEqual(await seen(s.lessonId, s.an), ["tốt", "xấu 2"]);
  assert.deepEqual(await seen(s.lessonId, s.binh), ["tốt", "xấu", "xấu 2", "đáp"]);
  const rows = await prisma.commentReport.findMany({ where: { commentId: s.root.id } });
  assert.deepEqual(rows.map((r) => [r.reason, r.note, r.content]), [["BULLY", "chửi bạn", "xấu"]]);
  await reportComment(s.binh.id, s.root.id, "BAD");
  assert.equal(await prisma.notification.count({ where: { userId: s.teacher.id, link: "/teacher/comment-reports", message: { contains: s.bad.name! } } }), 1);
  assert.ok((await bells(s.teacher.id)) > before);
});

test("Báo cáo: không báo bình luận của mình, lý do lạ và bình luận đã xoá bị từ chối", async () => {
  const s = await scene();
  await assert.rejects(reportComment(s.bad.id, s.root.id, "BAD"), /của em/);
  await assert.rejects(reportComment(s.an.id, s.root.id, "ABC"), /lý do/);
  await assert.rejects(reportComment(s.an.id, "khong-co", "BAD"), /đã bị xoá/);
});

test("Đủ số người báo thì tạm ẩn với học sinh; tác giả và thầy vẫn thấy kèm nhãn; tài khoản chỉ xem không tính", async () => {
  const s = await scene();
  const demo = await fx.user({ isDemo: true });
  await reportComment(demo.id, s.root.id, "BAD");
  for (let i = 1; i < COMMENT_AUTO_HIDE_AT; i++) await reportComment((await fx.user()).id, s.root.id, "BAD");
  assert.ok((await seen(s.lessonId, s.binh)).includes("xấu"), "lượt báo của tài khoản chỉ xem bị tính vào ngưỡng");
  await reportComment((await fx.user()).id, s.root.id, "BAD");
  assert.deepEqual(await seen(s.lessonId, s.binh), ["tốt", "xấu 2"], "trả lời dưới bình luận ẩn phải ẩn theo");
  assert.ok((await seen(s.lessonId, s.bad)).includes("xấu"));
  const forTeacher = await listVisibleComments(s.lessonId, s.teacher);
  assert.equal(forTeacher.find((c) => c.id === s.root.id)?.underReview, true);
  assert.equal(forTeacher.find((c) => c.id === s.good.id)?.underReview, false);
  assert.equal((await commentReportQueue(1000)).find((c) => c.id === s.root.id)?.autoHidden, true);
  // Thầy giữ lại → cả lớp thấy lại, hết trong hàng chờ, bấm lần hai báo đã xử lý
  assert.equal(await resolveCommentReports(s.teacher.id, s.root.id, "keep"), true);
  assert.equal(await resolveCommentReports(s.teacher.id, s.root.id, "keep"), false);
  assert.ok((await seen(s.lessonId, s.binh)).includes("xấu"));
  assert.ok(!(await commentReportQueue(1000)).some((c) => c.id === s.root.id));
});

test("Bình luận của thầy bị nhiều bạn báo cũng không tự ẩn", async () => {
  const s = await scene();
  const t = await say(s.lessonId, s.teacher.id, "lời thầy");
  for (let i = 0; i < COMMENT_AUTO_HIDE_AT; i++) await reportComment((await fx.user()).id, t.id, "OTHER");
  assert.ok((await seen(s.lessonId, s.binh)).includes("lời thầy"));
});

test("Thầy xoá: bình luận, trả lời và lượt báo mất theo; bình luận không bị báo thì không xoá được bằng đường này", async () => {
  const s = await scene();
  assert.equal(await resolveCommentReports(s.teacher.id, s.good.id, "delete"), false);
  await reportComment(s.an.id, s.root.id, "BAD");
  assert.equal(await resolveCommentReports(s.teacher.id, s.root.id, "delete"), true);
  assert.deepEqual(await seen(s.lessonId, s.teacher), ["tốt", "xấu 2"]);
  assert.equal(await prisma.commentReport.count({ where: { commentId: s.root.id } }), 0);
});

test("Chặn: không thấy bình luận gốc lẫn trả lời của người đó, chỉ một chiều, bỏ chặn thì thấy lại", async () => {
  const s = await scene();
  await blockUser(s.binh.id, s.bad.id);
  await blockUser(s.binh.id, s.bad.id);
  assert.deepEqual(await seen(s.lessonId, s.binh), ["tốt"]);
  assert.equal((await seen(s.lessonId, s.bad)).length, 4);
  assert.equal((await seen(s.lessonId, s.an)).length, 4);
  assert.deepEqual((await listBlocked(s.binh.id)).map((u) => u.id), [s.bad.id]);
  assert.equal(await hasBlocked(s.binh.id, s.bad.id), true);
  assert.equal(await hasBlocked(s.bad.id, s.binh.id), false);
  await unblockUser(s.binh.id, s.bad.id);
  assert.equal((await seen(s.lessonId, s.binh)).length, 4);
});

test("Chặn: không chặn được thầy, chính mình, người không có thật", async () => {
  const s = await scene();
  await assert.rejects(blockUser(s.an.id, s.teacher.id), /thầy cô/);
  await assert.rejects(blockUser(s.an.id, s.an.id), /chính mình/);
  await assert.rejects(blockUser(s.an.id, "khong-co"), /Không tìm thấy/);
});

test("Giới hạn số lượt báo mỗi ngày", async () => {
  const s = await scene();
  const many = await Promise.all(Array.from({ length: COMMENT_REPORTS_PER_DAY }, (_, i) => say(s.lessonId, s.bad.id, `n${i}`)));
  await prisma.commentReport.createMany({ data: many.map((c) => ({ commentId: c.id, reporterId: s.an.id, reason: "BAD", content: c.content })) });
  await assert.rejects(reportComment(s.an.id, s.root.id, "BAD"), /mai thử lại/);
  await reportComment(s.an.id, s.root.id, "BAD", null, new Date(Date.now() + 25 * 3600 * 1000));
});
