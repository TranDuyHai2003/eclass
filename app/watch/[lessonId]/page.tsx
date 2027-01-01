import { prisma } from "@/lib/prisma";
import VideoPlayer from "@/components/player/VideoPlayer";
import CourseSidebar from "@/components/course/CourseSidebar";
import { auth } from "@/auth";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Home, MessageSquare, PencilLine } from "lucide-react";
import { cn } from "@/lib/utils";
import { DEADLINE_SELECT, effectiveDueDate } from "@/lib/deadline";
import { dueLabel } from "@/lib/due-label";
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
                select: {
                  id: true, title: true, duration: true, ...DEADLINE_SELECT,
                  sections: { select: { _count: { select: { questions: true } } } },
                  attempts: { where: { userId: session.user.id, completedAt: { not: null } }, orderBy: { startedAt: "desc" }, take: 1, select: { id: true, score: true } },
                },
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

  const classId = (await prisma.user.findUnique({ where: { id: session.user.id }, select: { classId: true } }))?.classId;
  // Hạn nộp hiện ở danh sách bài: chưa nộp mới nhắc, quá hạn hơn 8 ngày thì thôi (như trang chủ)
  const now = new Date();
  const dueText = (t: Parameters<typeof effectiveDueDate>[0]) => {
    const due = effectiveDueDate(t, classId);
    if (!due || now.getTime() - due.getTime() > 8 * 86_400_000) return null;
    const { overdue, text } = dueLabel(due, now.getTime());
    return overdue ? text : `Hạn nộp ${text}`;
  };

  const courseData = {
    ...course,
    chapters: course.chapters.map((chap) => ({
      ...chap,
      lessons: chap.lessons.map((less) => ({
        ...less,
        isCompleted: !!less.progress[0]?.isCompleted,
        test: less.test && {
          id: less.test.id,
          title: less.test.title,
          duration: less.test.duration,
          questionCount: less.test.sections.reduce((n, x) => n + x._count.questions, 0),
          attempt: less.test.attempts[0] ?? null,
          due: less.test.attempts[0] ? null : dueText(less.test),
        },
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
        : lesson.test
          ? "Bài tập"
          : "Tài liệu";
  const pdfAttachment = lesson.attachments.find((a) => a.url.toLowerCase().endsWith(".pdf"));
  // Bài giảng có bài tập thì việc chính là làm bài; đánh dấu hoàn thành lùi thành nút phụ
  const group = getCourseGroup(course);
  const art = groupArt(group, course.level === "ADVANCED");
  const cover = groupCover(group, course.level === "ADVANCED");
  const homeworkHref = !lesson.test || lesson.type === "QUIZ" ? null : currentAttempt ? `/watch/${lessonId}/results/${currentAttempt.id}` : `/watch/${lessonId}/quiz`;
  const onArt = !activeVideoUrl && lesson.type !== "QUIZ" && !(lesson.type === "DOCUMENT" && pdfAttachment);
  const navBtn =
    "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-blue-100 bg-white text-blue-600 transition-colors hover:border-blue-300 hover:bg-blue-50 sm:w-auto sm:gap-1.5 sm:px-3.5 sm:text-sm sm:font-bold";
  const navBtnDisabled =
    "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-slate-100 bg-slate-50 text-slate-300 sm:w-auto sm:gap-1.5 sm:px-3.5 sm:text-sm sm:font-bold";

  return (
    <div className="page-shell co-canh flex flex-col font-sans selection:bg-blue-100 selection:text-blue-900">
      {/* Đường dẫn: gọn 1 dòng (tiến độ đã có trong khối nội dung khoá học) */}
      <div className="sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-blue-100/70 px-3 sm:px-6 py-2.5">
        <nav aria-label="Đường dẫn" className="max-w-[1600px] w-full mx-auto flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-500 min-w-0">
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
          {/* Video / PDF / thẻ vào làm bài. Bài chỉ có bài tập hoặc tài liệu thì tên bài nằm ngay trên tranh ở khung dưới */}
          {!onArt && (
            <div
              className={cn(
                "w-full min-w-0 relative rounded-3xl overflow-hidden",
                lesson.type === "QUIZ" && !activeVideoUrl ? "flex flex-col items-stretch justify-center py-5 sm:min-h-[460px] sm:py-8" : "aspect-video bg-slate-950",
              )}
              style={lesson.type === "QUIZ" && !activeVideoUrl ? { background: cover.bg } : undefined}
            >
              {activeVideoUrl ? (
                <VideoPlayer src={activeVideoUrl} title={activeTitle} poster={course.thumbnail || undefined} startSec={startSec} seekKey={n} />
              ) : lesson.type === "QUIZ" ? (
                <>
                  {art && <Image src={art} alt="" fill unoptimized sizes="(min-width: 1280px) 70vw, 100vw" className="object-cover object-[center_40%]" />}
                  <div className="relative">
                    <QuizEntryCard
                      lessonId={lessonId}
                      lesson={{ title: lesson.title }}
                      duration={quizDuration}
                      test={lesson.test ? { id: lesson.test.id } : null}
                      currentAttempt={currentAttempt}
                      reminder={reminder}
                    />
                  </div>
                </>
              ) : pdfAttachment ? (
                <div className="w-full h-full bg-[#ECE7FB] overflow-hidden">
                  <PDFViewerClientWrapper url={pdfAttachment.url} />
                </div>
              ) : null}
            </div>
          )}

          {/* Tên bài + hành động: Bài trước · Hoàn thành · Bài sau */}
          <section
            data-testid="lesson-info"
            className={cn("min-w-0 overflow-hidden bg-white rounded-3xl border-2 border-b-[5px] border-[#DCD5F6]", !onArt && "flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 sm:p-6")}
          >
            <div className={cn("min-w-0", onArt && "relative flex min-h-[230px] items-end p-5 text-white sm:min-h-[340px] sm:px-7 sm:py-6")} style={onArt ? { background: cover.bg } : undefined}>
              {onArt && (
                <>
                  {art && <Image src={art} alt="" fill unoptimized priority sizes="(min-width: 1280px) 70vw, 100vw" className="object-cover object-[center_40%]" />}
                  <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#101B45] via-[#17234B]/75 via-55% to-[#17234B]/10 sm:via-[#17234B]/60 sm:via-45% sm:to-transparent" />
                </>
              )}
              <div className="relative min-w-0 space-y-2">
                <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold", onArt ? "text-[#DCE6FF]" : "text-[#4C587E]")}>
                  <span className={cn("rounded-lg px-2 py-0.5 text-xs font-bold", onArt ? "bg-[#FFCE57] text-[#2B1C00]" : "border border-blue-100 bg-blue-50 text-blue-700")}>{typeLabel}</span>
                  {lessonIndex >= 0 && <span className="shrink-0 whitespace-nowrap">Bài {lessonIndex + 1}/{flatLessons.length}</span>}
                  <span className="min-w-0 max-w-full truncate">{lesson.chapter.title || `Chương ${lesson.chapter.position + 1}`}</span>
                </div>
                <h1 className={cn("max-w-[800px] text-balance font-extrabold leading-snug tracking-tight break-words", onArt ? "text-xl sm:text-3xl" : "text-xl text-slate-900 sm:text-2xl")}>{activeTitle}</h1>
                {lesson.description && <p className={cn("max-w-2xl text-sm leading-relaxed", onArt ? "text-[#DCE6FF]" : "text-[#4C587E]")}>{lesson.description}</p>}
              </div>
            </div>
            <div className={cn("flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap", onArt && "p-4 sm:px-7 lg:[&>[data-testid=lesson-homework]]:mr-auto")}>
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
                  secondary={!!homeworkHref || lesson.type === "QUIZ"}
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
                    <span className="text-xs font-extrabold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">{commentCount}</span>
                  </div>
                  <span className="hidden sm:inline text-xs font-medium text-[#4C587E]">Hỏi thầy và các bạn về bài này</span>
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
