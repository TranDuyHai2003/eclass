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
  return { courseIds: await visibleCourseIds(user), isTeacher };
}

/**
 * Học sinh đang làm dở đề này (có lượt chưa nộp) không. Cùng quy tắc với startTestAttempt: lượt chưa nộp nhưng đã có
 * lượt nộp SAU nó là lượt thừa (hai tab mở cùng lúc) → coi như đã nộp.
 */
export async function examInProgress(userId: string, testId: string): Promise<boolean> {
  const open = await prisma.studentAttempt.findFirst({ where: { userId, testId, completedAt: null }, orderBy: { startedAt: "desc" }, select: { startedAt: true } });
  if (!open) return false;
  return (await prisma.studentAttempt.count({ where: { userId, testId, completedAt: { gt: open.startedAt } } })) === 0;
}

/** Sau khi hết thời lượng đề còn coi là "đang thi" thêm chừng này phút (nộp muộn, đồng hồ lệch) */
const EXAM_GRACE_MIN = 10;

/**
 * Học sinh đang TRONG GIỜ làm một bài kiểm tra (EXAM) bất kỳ: có lượt chưa nộp, bắt đầu chưa quá thời lượng đề + 10 phút.
 * Dùng để chặn cả ô chat tự do / câu của đề khác trong lúc thi. Có giới hạn thời gian nên lượt bỏ dở không khoá AI mãi.
 */
export async function inLiveExam(userId: string, now = new Date()): Promise<boolean> {
  const open = await prisma.studentAttempt.findMany({
    where: { userId, completedAt: null, startedAt: { gte: new Date(now.getTime() - 12 * 3600_000) }, test: { type: "EXAM" } },
    select: { testId: true, startedAt: true, test: { select: { duration: true } } },
  });
  for (const a of open) {
    if (a.startedAt.getTime() + (a.test.duration + EXAM_GRACE_MIN) * 60_000 <= now.getTime()) continue;
    // Lượt thừa (đã có lượt nộp sau nó) không tính, như examInProgress
    if ((await prisma.studentAttempt.count({ where: { userId, testId: a.testId, completedAt: { gt: a.startedAt } } })) === 0) return true;
  }
  return false;
}

/**
 * Câu đã nối video của một đề (một lần khi tải trang) + Trợ lý AI có bật không (để hiện nút "Hỏi AI" cho câu chưa nối).
 * Bài kiểm tra (EXAM) đang làm dở → tắt hết, kể cả khi trang không báo `taking` (máy chủ tự kiểm lượt chưa nộp).
 */
export async function questionMapStatus(userId: string, testId: string, opts: { taking?: boolean } = {}): Promise<{ enabled: boolean; mapped: string[] }> {
  const [config, vis, test] = await Promise.all([
    readAiConfig(),
    visibleFor(userId),
    prisma.test.findUnique({
      where: { id: testId },
      select: { type: true, lesson: { select: { chapter: { select: { courseId: true } } } }, course: { select: { id: true } }, sections: { select: { questions: { select: { id: true, videoMaps: { select: { segmentId: true }, take: 1 } } } } } },
    }),
  ]);
  const enabled = config.enabled && !!getAi();
  if (!vis) return { enabled: false, mapped: [] };
  if (!test) return { enabled, mapped: [] };
  // Đang làm bài kiểm tra (trang làm đề, loại EXAM): không hiện nút nào — xem video / hỏi AI sau khi nộp, ở màn kết quả
  if (opts.taking && test.type === "EXAM" && !vis.isTeacher) return { enabled: false, mapped: [] };
  const courseId = test.lesson?.chapter.courseId ?? test.course?.id ?? null;
  // Đề ngoài khoá được xem (trang watch cho mở mọi bài qua URL) → tắt cả nút "Hỏi AI", vì ask() sẽ từ chối 403
  if (vis.courseIds !== null && (!courseId || !vis.courseIds.includes(courseId))) return { enabled: false, mapped: [] };
  if (test.type === "EXAM" && !vis.isTeacher && (await examInProgress(userId, testId))) return { enabled: false, mapped: [] };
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
