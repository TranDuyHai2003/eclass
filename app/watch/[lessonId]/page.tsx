import { prisma } from "@/lib/prisma";
import VideoPlayer from "@/components/player/VideoPlayer";
import CourseSidebar from "@/components/course/CourseSidebar";
import { auth } from "@/auth";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Home, MessageSquare, PencilLine } from "lucide-react";
import { cn } from "@/lib/utils";
import { getCourseGroup, groupArt, groupCover } from "@/lib/course-grade";
import QuizEntryCard from "./_components/QuizEntryCard";
import { isRedoEnabled } from "@/lib/redo/config";
import { reminderFor } from "@/lib/redo/reminder";
import { CourseProgressButton } from "@/components/course/CourseProgressButton";
import { PDFViewerClientWrapper } from "@/components/course/PDFViewerClientWrapper";
import { CommentSection } from "@/components/comment/CommentSection";
import { countVisibleComments } from "@/lib/comments/moderation";
import { WatchPanels } from "./_components/WatchPanels";

export default async function WatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ lessonId: string }>;
  searchParams: Promise<{ v?: string; t?: string; n?: string }>;
}) {
  const session = await auth();
  if (!session?.user) return redirect("/login");

  const { lessonId } = await params;
  const { v, t, n } = await searchParams;
  // ?t=1393 → phát video từ giây 1393 (thẻ "Xem thầy giảng" của Trợ lý AI); giá trị lạ → bỏ qua
  const startSec = /^\d{1,6}$/.test(t ?? "") ? Number(t) : undefined;

  // 1. Fetch Lesson with course ownership
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      chapter: {
        include: { course: true },
      },
      attachments: true,
      test: true,
    },
  });

  if (!lesson) return notFound();
  const courseId = lesson.chapter.courseId;

  // Determine which video to play
  const isHomeworkVideo = v === "homework";
  const activeVideoUrl = isHomeworkVideo
    ? lesson.homeworkVideoUrl
    : lesson.videoUrl;
  const activeTitle = isHomeworkVideo
    ? `Hướng dẫn: ${lesson.title}`
    : lesson.title;

  // 2. Access Control Check
  const isAdmin = session.user.role === "ADMIN";
  const isTeacher = session.user.role === "TEACHER" || isAdmin;
  const isApproved = (session.user as any).isApproved || isTeacher;
  const isOwner = lesson.chapter.course.userId === session.user.id;

  if (!isApproved && !isOwner) {
    // If not approved and not the owner/admin/teacher, they can't watch.
    // In this model, they probably shouldn't even reach here, but good for safety.
    return redirect("/profile"); // Or a specific "Not Approved" page
  }

  // Enrollment is no longer strictly used for access, but we set it to ACTIVE to keep UI components happy
  const enrollment = { status: "ACTIVE" };

  // 4. Fetch Course Full Data with Curriculum Details
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      chapters: {
        orderBy: { position: "asc" },
        include: {
          lessons: {
            orderBy: { position: "asc" },
            include: {
              progress: {
                where: { userId: session.user.id },
              },
              test: {
                select: { id: true, title: true, duration: true },
              },
              attachments: true,
              homeworkSubmissions: {
                where: { userId: session.user.id }
              }
            },
          },
        },
      },
    },
  });

  if (!course) return notFound();

  const currentProgress = await prisma.progress.findUnique({
    where: {
      userId_lessonId: {
        userId: session.user.id!,
        lessonId,
      },
    },
  });

  const courseLessonIds = course.chapters.flatMap((c) =>
    c.lessons.map((l) => l.id),
  );
  const completedInCourse = await prisma.progress.count({
    where: {
      userId: session.user.id!,
      lessonId: { in: courseLessonIds },
      isCompleted: true,
    },
  });
  const progressPercent =
    courseLessonIds.length > 0
      ? Math.round((completedInCourse / courseLessonIds.length) * 100)
      : 0;

  const courseData = {
    ...course,
    chapters: course.chapters.map((chap) => ({
      ...chap,
      lessons: chap.lessons.map((less) => ({
        ...less,
        isCompleted: !!less.progress[0]?.isCompleted,
        test: less.test,
        attachments: less.attachments,
        hasHomework: less.hasHomework,
        homeworkVideoUrl: less.homeworkVideoUrl,
        homeworkSubmission: less.homeworkSubmissions[0] || null,
      })),
    })),
  };

  const quizDuration = lesson.test?.duration || 15;
  const commentCount = await countVisibleComments(lessonId, { id: session.user.id!, role: session.user.role });

  const currentAttempt = lesson.test && await prisma.studentAttempt.findFirst({
    where: {
      testId: lesson.test.id,
      userId: session.user.id!,
      completedAt: { not: null },
    },
    orderBy: { startedAt: "desc" },
  });

  // Trước khi em vào làm bài: nhắc một lỗi của chính em
  const reminder = lesson.type === "QUIZ" && lesson.test && !currentAttempt && !isTeacher && isRedoEnabled()
    ? await reminderFor(session.user.id!, lesson.test.id).catch(() => null)
    : null;

  const hasPdfDocument =
    lesson.type === "DOCUMENT" && lesson.attachments.some((a) => a.url.toLowerCase().endsWith(".pdf"));

  const flatLessons = course.chapters.flatMap((c) => c.lessons.map((l) => ({ id: l.id, title: l.title })));
  const lessonIndex = flatLessons.findIndex((l) => l.id === lessonId);
  const prevLesson = lessonIndex > 0 ? flatLessons[lessonIndex - 1] : null;
  const nextLesson = lessonIndex >= 0 && lessonIndex < flatLessons.length - 1 ? flatLessons[lessonIndex + 1] : null;
  const typeLabel = isHomeworkVideo
    ? "Hướng dẫn bài tập"
    : activeVideoUrl
      ? "Video bài giảng"
      : lesson.type === "QUIZ"
        ? "Bài kiểm tra"
        : "Tài liệu";
  const pdfAttachment = lesson.attachments.find((a) => a.url.toLowerCase().endsWith(".pdf"));
  // Bài giảng có bài tập thì việc chính là làm bài; đánh dấu hoàn thành lùi thành nút phụ
  const group = getCourseGroup(course);
  const art = groupArt(group, course.level === "ADVANCED");
  const cover = groupCover(group, course.level === "ADVANCED");
  const homeworkHref = !lesson.test || lesson.type === "QUIZ" ? null : currentAttempt ? `/watch/${lessonId}/results/${currentAttempt.id}` : `/watch/${lessonId}/quiz`;
  const navBtn =
    "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-blue-100 bg-white text-blue-600 transition-colors hover:border-blue-300 hover:bg-blue-50 sm:w-auto sm:gap-1.5 sm:px-3.5 sm:text-sm sm:font-bold";
  const navBtnDisabled =
    "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-slate-100 bg-slate-50 text-slate-300 sm:w-auto sm:gap-1.5 sm:px-3.5 sm:text-sm sm:font-bold";

  return (
    <div className="flex flex-col min-h-screen bg-[#F5F8FF] font-sans selection:bg-blue-100 selection:text-blue-900">
      {/* Đường dẫn: gọn 1 dòng (tiến độ đã có trong khối nội dung khoá học) */}
      <div className="sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-blue-100/70 px-3 sm:px-6 py-2.5">
        <nav aria-label="Đường dẫn" className="max-w-[1600px] w-full mx-auto flex items-center gap-2 text-xs sm:text-[13px] font-semibold text-slate-500 min-w-0">
          <Link href="/" className="flex items-center gap-1.5 hover:text-blue-600 transition-colors py-1 shrink-0">
            <Home className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Trang chủ</span>
          </Link>
          <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
          <Link href="/courses" className="hover:text-blue-600 transition-colors py-1 shrink-0">
            Khoá học
          </Link>
          <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
          <Link href={`/courses/${courseId}`} className="text-blue-600 font-bold truncate hover:underline min-w-0">
            {course.title}
          </Link>
        </nav>
      </div>

      <div className="flex-1 max-w-[1600px] w-full mx-auto px-2 py-3 sm:p-4">
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_420px] xl:grid-rows-[auto_auto_auto_1fr] gap-3 sm:gap-4 xl:gap-5 items-start">
          {/* Video / PDF / thẻ vào làm bài */}
          <div
            className={cn(
              "w-full min-w-0 relative shadow-xl shadow-blue-900/5 rounded-2xl sm:rounded-3xl overflow-hidden bg-slate-950",
              activeVideoUrl || hasPdfDocument
                ? "aspect-video"
                : lesson.type === "QUIZ" ? "min-h-[320px] sm:min-h-[420px] flex flex-col items-stretch justify-center py-4 sm:py-6" : "min-h-[200px] sm:min-h-[420px] flex flex-col items-stretch",
            )}
          >
            {activeVideoUrl ? (
              <VideoPlayer src={activeVideoUrl} title={activeTitle} poster={course.thumbnail || undefined} startSec={startSec} seekKey={n} />
            ) : lesson.type === "QUIZ" ? (
              <QuizEntryCard
                lessonId={lessonId}
                lesson={{ title: lesson.title }}
                duration={quizDuration}
                test={lesson.test ? { id: lesson.test.id } : null}
                currentAttempt={currentAttempt}
                reminder={reminder}
              />
            ) : lesson.type === "DOCUMENT" && pdfAttachment ? (
              <div className="w-full h-full bg-slate-100 overflow-hidden">
                <PDFViewerClientWrapper url={pdfAttachment.url} />
              </div>
            ) : (
              <div className="relative flex w-full flex-1 items-end overflow-hidden p-5 text-white sm:p-8" style={{ background: cover.bg }}>
                {art && <Image src={art} alt="" fill unoptimized sizes="(min-width: 1280px) 70vw, 100vw" className="object-cover object-[center_40%]" />}
                <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#17234B]/80 via-[#17234B]/20 to-transparent" />
                <p className="relative text-xl font-extrabold leading-tight sm:text-3xl">{course.title}</p>
              </div>
            )}
          </div>

          {/* Tên bài + hành động: Bài trước · Hoàn thành · Bài sau */}
          <section
            data-testid="lesson-info"
            className="min-w-0 bg-white rounded-3xl border-2 border-b-[5px] border-[#DCD5F6] p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-slate-500">
                <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-lg font-bold border border-blue-100">
                  {typeLabel}
                </span>
                <span className="min-w-0 truncate max-w-full">
                  {lesson.chapter.title || `Chương ${lesson.chapter.position + 1}`}
                </span>
                {lessonIndex >= 0 && (
                  <span className="shrink-0 whitespace-nowrap">
                    Bài {lessonIndex + 1}/{flatLessons.length}
                  </span>
                )}
              </div>
              <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 tracking-tight leading-snug break-words">
                {activeTitle}
              </h1>
              {lesson.description && (
                <p className="text-slate-500 text-sm leading-relaxed max-w-2xl">{lesson.description}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
              {homeworkHref && (
                <Link href={homeworkHref} data-testid="lesson-homework" className="btn-3d btn-3d-blue h-12 w-full px-5 text-base lg:h-11 lg:w-auto lg:text-sm">
                  <PencilLine className="h-4 w-4 shrink-0" aria-hidden />
                  {currentAttempt ? "Xem bài đã làm" : "Làm bài tập"}
                </Link>
              )}
              {prevLesson ? (
                <Link href={`/watch/${prevLesson.id}`} className={navBtn} title={`Bài trước: ${prevLesson.title}`} aria-label="Bài trước">
                  <ChevronLeft className="w-5 h-5" />
                  <span className="hidden sm:inline">Trước</span>
                </Link>
              ) : (
                <span className={navBtnDisabled} aria-hidden>
                  <ChevronLeft className="w-5 h-5" />
                  <span className="hidden sm:inline">Trước</span>
                </span>
              )}
              <div className="flex-1 lg:flex-none">
                <CourseProgressButton
                  lessonId={lessonId}
                  courseId={courseId}
                  isCompleted={!!currentProgress?.isCompleted}
                  secondary={!!homeworkHref}
                />
              </div>
              {nextLesson ? (
                <Link href={`/watch/${nextLesson.id}`} className={navBtn} title={`Bài sau: ${nextLesson.title}`} aria-label="Bài sau">
                  <span className="hidden sm:inline">Tiếp</span>
                  <ChevronRight className="w-5 h-5" />
                </Link>
              ) : (
                <span className={navBtnDisabled} aria-hidden>
                  <span className="hidden sm:inline">Tiếp</span>
                  <ChevronRight className="w-5 h-5" />
                </span>
              )}
            </div>
          </section>

          <WatchPanels
            progress={progressPercent}
            commentCount={commentCount}
            curriculum={
              <div className="bg-white rounded-3xl border-2 border-b-[5px] border-[#DCD5F6] overflow-hidden flex flex-col xl:max-h-[calc(100vh-76px)]">
                <CourseSidebar
                  course={courseData as any}
                  currentLessonId={lessonId}
                  progress={progressPercent}
                  completedCount={completedInCourse}
                  totalCount={courseLessonIds.length}
                  isEnrolled={!!enrollment}
                  className="h-auto min-h-0 flex-1 bg-transparent"
                />
              </div>
            }
            discussion={
              <section className="bg-white rounded-3xl border-2 border-b-[5px] border-[#DCD5F6] p-4 sm:p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <h2 className="font-extrabold text-slate-900 text-base">Thảo luận</h2>
                    <span className="text-xs font-black text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">{commentCount}</span>
                  </div>
                  <span className="hidden sm:inline text-xs font-medium text-slate-400">Hỏi thầy và các bạn về bài này</span>
                </div>
                <CommentSection lessonId={lessonId} />
              </section>
            }
          />
        </div>
      </div>
    </div>
  );
}
