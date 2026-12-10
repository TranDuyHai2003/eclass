import type { VideoSource } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { readAiConfig } from "./config";
import { getAi } from "./provider";
import { visibleCourseIds } from "./search";

/**
 * Tra cứu cho giao diện GĐ 3 (PLAN mục 6.2 / Mini-Player): câu nào trong đề đã nối video, và link video của bài
 * để Mini-Player phát ngay trong trang làm đề. Cả hai chỉ trả dữ liệu thuộc khoá học sinh được xem.
 */

async function visibleFor(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, isApproved: true, classId: true, level: true } });
  if (!user) return null;
  const isTeacher = user.role === "TEACHER" || user.role === "ADMIN";
  if (!user.isApproved && !isTeacher) return null;
  return { courseIds: await visibleCourseIds(user) };
}

/** Câu đã nối video của một đề (một lần khi tải trang) + Trợ lý AI có bật không (để hiện nút "Hỏi AI" cho câu chưa nối) */
export async function questionMapStatus(userId: string, testId: string): Promise<{ enabled: boolean; mapped: string[] }> {
  const config = await readAiConfig();
  const enabled = config.enabled && !!getAi();
  const vis = await visibleFor(userId);
  if (!vis) return { enabled: false, mapped: [] };
  const test = await prisma.test.findUnique({
    where: { id: testId },
    select: { lesson: { select: { chapter: { select: { courseId: true } } } }, course: { select: { id: true } }, sections: { select: { questions: { select: { id: true, videoMaps: { select: { segmentId: true }, take: 1 } } } } } },
  });
  if (!test) return { enabled, mapped: [] };
  const courseId = test.lesson?.chapter.courseId ?? test.course?.id ?? null;
  // Đề ngoài khoá được xem (trang watch cho mở mọi bài qua URL) → tắt cả nút "Hỏi AI", vì ask() sẽ từ chối 403
  if (vis.courseIds !== null && (!courseId || !vis.courseIds.includes(courseId))) return { enabled: false, mapped: [] };
  return { enabled, mapped: test.sections.flatMap((s) => s.questions.filter((q) => q.videoMaps.length > 0).map((q) => q.id)) };
}

/** Video của bài cho Mini-Player; null = không có / không được xem */
export async function lessonVideoFor(userId: string, lessonId: string, source: VideoSource): Promise<{ url: string; lessonTitle: string } | null> {
  const vis = await visibleFor(userId);
  if (!vis) return null;
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId }, select: { title: true, videoUrl: true, homeworkVideoUrl: true, chapter: { select: { courseId: true } } } });
  if (!lesson) return null;
  if (vis.courseIds !== null && !vis.courseIds.includes(lesson.chapter.courseId)) return null;
  const url = source === "HOMEWORK" ? lesson.homeworkVideoUrl : lesson.videoUrl;
  return url ? { url, lessonTitle: lesson.title } : null;
}
