"use server";

import { revalidatePath } from "next/cache";
import type { HomeworkReviewLevel } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { demoGuard } from "@/lib/demo";
import { isPointsEnabled } from "@/lib/points/config";
import { loadGameConfig } from "@/lib/game/game-config";
import { REVIEW_LEVELS, isHomeworkLesson, setHomeworkReviewInTx } from "@/lib/points/homework";
import { parseVnDateTime } from "@/lib/game/giftcode-shared";
import { reconcileXuSafely } from "@/lib/points/reconcile";

/**
 * Trang "Duyệt chữa bài" (giáo viên + admin): đặt hạn nộp BTVN cho lớp, duyệt chữa bài từng học sinh (0 / +280 / +400).
 * PLAN: docs/ai-reviews/xu-3-actions/PLAN.md
 */
type Result<T = object> = ({ success: true; message: string } & T) | { success: false; error: string };

async function requireStaff() {
  const session = await auth();
  const u = session?.user;
  if (!u?.id || (u.role !== "ADMIN" && u.role !== "TEACHER")) return null;
  return u.id;
}

export async function setHomeworkReview(input: { lessonId: string; userId: string; level: HomeworkReviewLevel }): Promise<Result<{ delta: number; amount: number }>> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const teacherId = await requireStaff();
  if (!teacherId) return { success: false, error: "Chỉ giáo viên được duyệt bài." };
  if (!REVIEW_LEVELS.includes(input.level)) return { success: false, error: "Mức duyệt không hợp lệ." };
  const [lesson, student] = await Promise.all([
    prisma.lesson.findUnique({ where: { id: String(input.lessonId) }, select: { hasHomework: true, test: { select: { type: true } } } }),
    prisma.user.findUnique({ where: { id: String(input.userId) }, select: { role: true } }),
  ]);
  // BTVN nộp ảnh HOẶC đề BTVN làm online (28/11: bài chỉ có đề online trước đây không duyệt chữa bài được)
  if (!isHomeworkLesson(lesson)) return { success: false, error: "Bài này không có bài tập về nhà." };
  if (student?.role !== "STUDENT") return { success: false, error: "Không tìm thấy học sinh." };
  if (isPointsEnabled()) await loadGameConfig(); // mức xu admin sửa
  const r = await prisma.$transaction(
    (tx) => setHomeworkReviewInTx(tx, { lessonId: input.lessonId, userId: input.userId, level: input.level, teacherId }),
    { timeout: 15000 },
  );
  revalidatePath("/rewards");
  return { success: true, message: "Đã lưu", ...r };
}

export async function setHomeworkDeadline(input: { lessonId: string; classId: string; dueDate: string | null }): Promise<Result<{ dueDate: string | null }>> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  if (!(await requireStaff())) return { success: false, error: "Chỉ giáo viên được đặt hạn." };
  const [lesson, cls] = await Promise.all([
    prisma.lesson.findUnique({ where: { id: String(input.lessonId) }, select: { hasHomework: true, test: { select: { id: true, type: true, dueDate: true } } } }),
    prisma.studyClass.findUnique({ where: { id: String(input.classId) }, select: { id: true } }),
  ]);
  const testId = lesson?.test?.type === "HOMEWORK" ? lesson.test.id : null;
  if (!lesson || (!lesson.hasHomework && !testId) || !cls) return { success: false, error: "Bài hoặc lớp không tồn tại." };
  const where = { lessonId_classId: { lessonId: input.lessonId, classId: input.classId } };
  if (!input.dueDate) {
    await prisma.$transaction([
      prisma.homeworkDeadline.deleteMany({ where: { lessonId: input.lessonId, classId: input.classId } }),
      ...(testId ? [prisma.testDeadline.deleteMany({ where: { testId, classId: input.classId } })] : []),
    ]);
    await reconcileXuSafely({ testId, lessonId: lesson.hasHomework ? input.lessonId : null });
    revalidatePath("/teacher/homework/check");
    // Đề còn hạn chung → lớp này tính theo hạn chung (trước báo "nộp lúc nào cũng được" trong khi vẫn bị tính trễ — rà soát 01/12)
    const general = lesson.test?.type === "HOMEWORK" ? lesson.test.dueDate : null;
    return {
      success: true,
      message: general
        ? `Đã bỏ hạn riêng của lớp — lớp này giờ theo hạn chung của đề (${general.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}).`
        : "Đã bỏ hạn nộp — bài giao trong 30 ngày nộp lúc nào cũng được +xu.",
      dueDate: null,
    };
  }
  const due = parseVnDateTime(input.dueDate);
  if (!due) return { success: false, error: "Hạn nộp không hợp lệ." };
  // Bài có đề BTVN làm online → hạn của lớp cho đề cũng đặt theo (xu "nộp đúng hạn" tính theo một hạn duy nhất)
  await prisma.$transaction([
    prisma.homeworkDeadline.upsert({ where, create: { lessonId: input.lessonId, classId: input.classId, dueDate: due }, update: { dueDate: due } }),
    ...(testId
      ? [prisma.testDeadline.upsert({ where: { testId_classId: { testId, classId: input.classId } }, create: { testId, classId: input.classId, dueDate: due }, update: { dueDate: due } })]
      : []),
  ]);
  // Hạn mới / gia hạn → cộng bù +xu cho bạn đã nộp trước hạn mới (trước đây bị tính trễ theo hạn cũ)
  const extra = await reconcileXuSafely({ testId, lessonId: lesson.hasHomework ? input.lessonId : null });
  revalidatePath("/teacher/homework/check");
  return { success: true, message: extra > 0 ? `Đã lưu hạn nộp · cộng bù +xu cho ${extra} bạn đã nộp trước hạn mới.` : "Đã lưu hạn nộp.", dueDate: due.toISOString() };
}
