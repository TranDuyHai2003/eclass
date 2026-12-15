/**
 * Báo cáo + chặn trong phần bình luận bài giảng (docs/ai-reviews/parent-app/PLAN-bao-cao-binh-luan.md). Server-only.
 *  • Báo cáo: bình luận ẩn ngay với người báo; đủ COMMENT_AUTO_HIDE_AT người báo → ẩn với mọi học sinh tới khi thầy xem.
 *  • Chặn: người chặn không thấy bình luận (và các trả lời bên dưới) của người bị chặn, không nhận chuông từ người đó.
 *  • Thầy / admin luôn thấy hết; không chặn được thầy / admin, bình luận của họ không tự ẩn.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { notifyTeachers } from "@/lib/parent-app/notify";
import { COMMENT_AUTO_HIDE_AT, COMMENT_MAX_BLOCKS, COMMENT_REPORT_NOTE_MAX, COMMENT_REPORT_REASONS, COMMENT_REPORTS_PER_DAY, reasonLabel } from "./shared";

const DAY = 24 * 3600 * 1000;

export class CommentModerationError extends Error {}

export interface CommentViewer {
  id: string;
  role?: string | null;
}
export const isStaff = (role?: string | null) => role === "TEACHER" || role === "ADMIN";

/** Bình luận của học sinh đang đủ số người báo để tạm ẩn. Tài khoản chỉ xem không tính vào ngưỡng. */
async function autoHiddenIds(lessonId: string): Promise<string[]> {
  const rows = await prisma.commentReport.groupBy({
    by: ["commentId"],
    where: { resolvedAt: null, reporter: { isDemo: false }, comment: { lessonId, user: { role: "STUDENT" } } },
    _count: { commentId: true },
    having: { commentId: { _count: { gte: COMMENT_AUTO_HIDE_AT } } },
  });
  return rows.map((r) => r.commentId);
}

/** Điều kiện "người này được thấy bình luận này" (chưa xét bình luận gốc) */
function visibleWhere(viewer: CommentViewer, hidden: string[]): Prisma.CommentWhereInput {
  if (isStaff(viewer.role)) return {};
  return {
    reports: { none: { reporterId: viewer.id } },
    // Người chặn từng là học sinh nay thành thầy → vẫn thấy bình luận của thầy
    NOT: { user: { role: "STUDENT", blocksReceived: { some: { blockerId: viewer.id } } } },
    ...(hidden.length ? { OR: [{ id: { notIn: hidden } }, { userId: viewer.id }] } : {}),
  };
}

const author = { select: { id: true, name: true, image: true, role: true } } as const;

/** Bình luận gốc + trả lời mà người xem được thấy; underReview = đang tạm ẩn chờ thầy (chỉ tác giả và thầy thấy) */
export async function listVisibleComments(lessonId: string, viewer: CommentViewer) {
  const hidden = await autoHiddenIds(lessonId);
  const where = visibleWhere(viewer, hidden);
  const rows = await prisma.comment.findMany({
    where: { lessonId, parentId: null, ...where },
    include: { user: author, children: { where, include: { user: author }, orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "desc" },
  });
  const under = new Set(hidden);
  return rows.map((c) => ({ ...c, underReview: under.has(c.id), children: c.children.map((r) => ({ ...r, underReview: under.has(r.id) })) }));
}

export async function countVisibleComments(lessonId: string, viewer: CommentViewer): Promise<number> {
  // Thầy thấy hết. Không dùng chung câu dưới: Prisma coi `parent: {}` là không khớp dòng nào → thiếu các trả lời
  if (isStaff(viewer.role)) return prisma.comment.count({ where: { lessonId } });
  const where = visibleWhere(viewer, await autoHiddenIds(lessonId));
  return prisma.comment.count({ where: { lessonId, AND: [where, { OR: [{ parentId: null }, { parent: where }] }] } });
}

/** Báo cáo một bình luận. Báo lại lần hai → coi như đã nhận. */
export async function reportComment(reporterId: string, commentId: string, reason: string, note?: string | null, now = new Date()): Promise<void> {
  if (!COMMENT_REPORT_REASONS.some((r) => r.code === reason)) throw new CommentModerationError("Em chọn một lý do nhé.");
  const comment = await prisma.comment.findUnique({ where: { id: commentId }, select: { id: true, userId: true, content: true, user: { select: { name: true } }, lesson: { select: { title: true } } } });
  if (!comment) throw new CommentModerationError("Bình luận này đã bị xoá.");
  if (comment.userId === reporterId) throw new CommentModerationError("Đây là bình luận của em. Em có thể sửa hoặc xoá.");
  const today = await prisma.commentReport.count({ where: { reporterId, createdAt: { gt: new Date(now.getTime() - DAY) } } });
  if (today >= COMMENT_REPORTS_PER_DAY) throw new CommentModerationError("Hôm nay em đã báo cáo nhiều rồi, mai thử lại nhé.");
  const open = await prisma.commentReport.count({ where: { commentId, resolvedAt: null } });
  const made = await prisma.commentReport.createMany({
    data: [{ commentId, reporterId, reason, note: note?.trim().slice(0, COMMENT_REPORT_NOTE_MAX) || null, content: comment.content, createdAt: now }],
    skipDuplicates: true,
  });
  // Một chuông cho mỗi bình luận đang chờ, không phải mỗi lượt báo
  if (made.count && open === 0)
    await notifyTeachers("Có bình luận bị báo cáo", `${comment.user.name || "Học sinh"} · ${comment.lesson.title}: ${reasonLabel(reason)}`, "/teacher/comment-reports");
}

export async function blockUser(blockerId: string, blockedId: string): Promise<void> {
  if (blockerId === blockedId) throw new CommentModerationError("Không chặn được chính mình.");
  const target = await prisma.user.findUnique({ where: { id: blockedId }, select: { role: true } });
  if (!target) throw new CommentModerationError("Không tìm thấy người này.");
  if (isStaff(target.role)) throw new CommentModerationError("Không chặn được thầy cô. Em có thể báo cáo bình luận.");
  if ((await prisma.userBlock.count({ where: { blockerId } })) >= COMMENT_MAX_BLOCKS) throw new CommentModerationError("Danh sách chặn đã đầy. Em bỏ chặn bớt rồi thử lại.");
  await prisma.userBlock.createMany({ data: [{ blockerId, blockedId }], skipDuplicates: true });
}

export async function unblockUser(blockerId: string, blockedId: string): Promise<void> {
  await prisma.userBlock.deleteMany({ where: { blockerId, blockedId } });
}

export async function listBlocked(blockerId: string): Promise<{ id: string; name: string }[]> {
  const rows = await prisma.userBlock.findMany({ where: { blockerId }, orderBy: { createdAt: "desc" }, select: { blocked: { select: { id: true, name: true } } } });
  return rows.map((r) => ({ id: r.blocked.id, name: r.blocked.name || "Học viên" }));
}

export async function hasBlocked(blockerId: string, blockedId: string): Promise<boolean> {
  return (await prisma.userBlock.count({ where: { blockerId, blockedId } })) > 0;
}

/** Hàng chờ của thầy: nhiều người báo lên trước, rồi báo sớm trước */
export async function commentReportQueue(limit = 100) {
  const rows = await prisma.comment.findMany({
    where: { reports: { some: { resolvedAt: null } } },
    select: {
      id: true, content: true, images: true, createdAt: true, lessonId: true,
      lesson: { select: { title: true } },
      user: { select: { name: true, role: true, studyClass: { select: { name: true } } } },
      _count: { select: { children: true } },
      reports: { where: { resolvedAt: null }, orderBy: { createdAt: "asc" }, select: { reason: true, note: true, content: true, createdAt: true, reporter: { select: { name: true, isDemo: true } } } },
    },
  });
  return rows
    .map((c) => ({ ...c, autoHidden: c.user.role === "STUDENT" && c.reports.filter((r) => !r.reporter.isDemo).length >= COMMENT_AUTO_HIDE_AT }))
    .sort((a, b) => b.reports.length - a.reports.length || a.reports[0].createdAt.getTime() - b.reports[0].createdAt.getTime())
    .slice(0, limit);
}

/** Thầy xử lý: giữ lại (đóng các lượt báo) hoặc xoá bình luận (xoá cả trả lời bên dưới). Trả false nếu đã có người xử lý. */
export async function resolveCommentReports(teacherId: string, commentId: string, action: "keep" | "delete", now = new Date()): Promise<boolean> {
  if (action === "delete") return (await prisma.comment.deleteMany({ where: { id: commentId, reports: { some: { resolvedAt: null } } } })).count > 0;
  return (await prisma.commentReport.updateMany({ where: { commentId, resolvedAt: null }, data: { resolvedAt: now, resolvedById: teacherId } })).count > 0;
}
