"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  Lock,
  CheckCircle,
  Video,
  FileText,
  HelpCircle,
  Layout,
  Download,
  BookOpen,
  Upload,
  Send,
  X,
  Eye,
  Loader2,
  Play,
  CirclePlay,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { submitHomework } from "@/actions/homework";
import { useHomeworkUploads, type Preview } from "./useHomeworkUploads";
import { attachmentName, openAttachment } from "@/lib/attachment-name";

type Attachment = {
  id: string;
  name: string;
  url: string;
};

type Lesson = {
  id: string;
  title: string;
  position: number;
  type?: string;
  videoUrl?: string | null;
  homeworkVideoUrl?: string | null;
  isCompleted?: boolean;
  isFree?: boolean;
  hasHomework?: boolean;
  homeworkSubmission?: {
    id: string;
    status: string;
    attachments: { name: string; url: string }[];
    feedback: string | null;
  } | null;
  attachments?: Attachment[];
  test?: {
    id: string;
    title?: string | null;
    duration: number;
  } | null;
};

type Chapter = {
  id: string;
  title: string;
  position: number;
  lessons: Lesson[];
};

type Course = {
  id: string;
  title: string;
  chapters: Chapter[];
};

type CourseSidebarProps = {
  course: Course;
  currentLessonId: string;
  progress?: number;
  /** Số bài đã hoàn thành / tổng số bài (hiện cạnh thanh tiến độ) */
  completedCount?: number;
  totalCount?: number;
  isEnrolled?: boolean;
  className?: string;
};

export default function CourseSidebar({
  course,
  currentLessonId,
  progress = 0,
  completedCount,
  totalCount,
  isEnrolled = true,
  className,
}: CourseSidebarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Chương đang học mở sẵn để em thấy ngay bài kế tiếp, các chương khác đóng (em tự đóng chương đang học thì giữ đóng)
  const currentChapterId = course.chapters.find((c) => c.lessons.some((l) => l.id === currentLessonId))?.id;
  const listRef = useRef<HTMLDivElement>(null);
  // Máy chủ và máy học sinh dựng lần đầu giống nhau; chuyển bài trong khoá thì nhớ lại các chương em đã mở
  const [openChapters, setOpenChapters] = useState<Record<string, boolean>>(
    () => (currentChapterId ? { [currentChapterId]: true } : {}),
  );
  useEffect(() => {
    try {
      const lastPath = sessionStorage.getItem("eclass_last_visited_path");
      if (!lastPath?.startsWith("/watch") && !document.referrer.includes("/watch/")) return;
      const saved = sessionStorage.getItem(`eclass_open_chapters_${course.id}`);
      if (saved) setOpenChapters((now) => ({ ...now, ...JSON.parse(saved) }));
    } catch (e) {
      console.error(e);
    }
  }, [course.id]);

  // Save open chapters state & current watch path to sessionStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem("eclass_last_visited_path", window.location.pathname);
        sessionStorage.setItem(
          `eclass_open_chapters_${course.id}`,
          JSON.stringify(openChapters),
        );
      } catch (e) {
        console.error(e);
      }
    }
  }, [openChapters, course.id]);

  // Keep track of which lesson's content is expanded
  const [expandedLessons, setExpandedLessons] = useState<
    Record<string, boolean>
  >(() => {
    const initialState: Record<string, boolean> = {};
    initialState[currentLessonId] = true;
    return initialState;
  });

  const [activeHomeworkLessonId, setActiveHomeworkLessonId] = useState<string | null>(null);
  const [inlineAttachments, setInlineAttachments] = useState<{ name: string; url: string; size?: number }[]>([]);
  // Ảnh xem trước của ảnh vừa tải lên trong lần mở khung này (theo URL đã tải)
  const [previewByUrl, setPreviewByUrl] = useState<Record<string, Preview>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const homeworkStatusConfig = {
    PENDING: { text: "Đang chờ duyệt", color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-100" },
    SATISFACTORY: { text: "Đạt yêu cầu", color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-100" },
    UNSATISFACTORY: { text: "Chưa đạt yêu cầu", color: "text-rose-600", bg: "bg-rose-50", border: "border-rose-100" }
  };

  // Chọn ảnh → hiện ngay từng dòng (ảnh xem trước nhúng sẵn trong JPEG), nén + tải lên trong nền
  const uploads = useHomeworkUploads((file, preview) => {
    setInlineAttachments((prev) => [...prev, file]);
    if (preview) setPreviewByUrl((prev) => ({ ...prev, [file.url]: preview }));
  });
  const isUploading = uploads.busy;

  const resetUploadBox = () => {
    uploads.clear();
    Object.values(previewByUrl).forEach((p) => uploads.release(p.src));
    setPreviewByUrl({});
  };

  const removeAttachment = (idx: number) => {
    const url = inlineAttachments[idx]?.url;
    if (url && previewByUrl[url]) {
      uploads.release(previewByUrl[url].src);
      setPreviewByUrl(({ [url]: _gone, ...rest }) => rest);
    }
    setInlineAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleInlineSubmit = async (lessonId: string) => {
    if (inlineAttachments.length === 0) {
      toast.error("Vui lòng tải lên ít nhất một tệp");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitHomework(lessonId, inlineAttachments);
      if (res.success) {
        toast.success("Nộp bài tập thành công!");
        resetUploadBox();
        setInlineAttachments([]);
        setActiveHomeworkLessonId(null);
        router.refresh();
      }
    } catch (error) {
      toast.error((error as Error).message || "Lỗi khi nộp bài");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Sync expansion with active lesson when currentLessonId changes
  useEffect(() => {
    if (currentLessonId) {
      setExpandedLessons((prev) => ({ ...prev, [currentLessonId]: true }));
      setOpenChapters((prev) => (currentChapterId && !(currentChapterId in prev) ? { ...prev, [currentChapterId]: true } : prev));
    }
  }, [currentLessonId, currentChapterId]);

  // Cuộn trong khung danh sách tới bài đang mở, không kéo cả trang
  useEffect(() => {
    // Đợi một khung hình để các chương nhớ lại đã mở xong
    const id = requestAnimationFrame(() => {
      const box = listRef.current;
      const row = box?.querySelector<HTMLElement>("[data-active-lesson]");
      if (box && row) box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3;
    });
    return () => cancelAnimationFrame(id);
  }, [currentLessonId]);

  const toggleChapter = (id: string) => {
    setOpenChapters((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleLesson = (id: string) => {
    setExpandedLessons((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      className={cn(
        "bg-white h-full flex flex-col overflow-hidden",
        className,
      )}
    >
      {/* Tiêu đề + tiến độ khoá học */}
      <div className="px-4 pt-4 pb-3 sm:px-5 border-b border-blue-50 shrink-0">
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center text-white shrink-0">
              <Layout className="w-3.5 h-3.5" />
            </span>
            <span className="truncate">Nội dung khoá học</span>
          </h3>
          <span className="text-xs font-bold text-slate-500 shrink-0 whitespace-nowrap">
            {totalCount !== undefined && completedCount !== undefined && (
              <>
                {completedCount}/{totalCount} bài ·{" "}
              </>
            )}
            <span className="text-blue-600 font-extrabold">{progress}%</span>
          </span>
        </div>
        <div
          className="w-full bg-blue-50 rounded-full h-2 overflow-hidden"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Tiến độ khoá học"
        >
          <div className="bg-blue-600 h-full rounded-full transition-all duration-1000" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {/* Course Curriculum - Refined Items */}
      <div ref={listRef} className="overflow-y-auto flex-1 min-h-0 max-xl:max-h-[460px] custom-scrollbar p-3 sm:p-4 space-y-2">
        {course.chapters.map((chapter) => {
          const isOpen = !!openChapters[chapter.id];
          const doneInChapter = chapter.lessons.filter((l) => l.isCompleted).length;
          const chapterDone = chapter.lessons.length > 0 && doneInChapter === chapter.lessons.length;
          const isCurrentChapter = chapter.lessons.some((l) => l.id === currentLessonId);
          return (
          <div
            key={chapter.id}
            className="group/chapter"
          >
            <button
              type="button"
              onClick={() => toggleChapter(chapter.id)}
              aria-expanded={isOpen}
              data-current-chapter={isCurrentChapter || undefined}
              className={cn(
                "w-full flex items-center justify-between gap-3 py-3 px-3.5 rounded-2xl transition-all border-2 text-left",
                isOpen
                  ? "bg-blue-600 border-blue-600 text-white shadow-[0_3px_0_0_#1e3a8a]"
                  : isCurrentChapter
                    ? "bg-blue-50 border-blue-200 text-slate-900 hover:border-blue-300"
                    : "bg-slate-50 border-transparent text-slate-700 hover:bg-blue-50/60",
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={cn(
                    "w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0",
                    isOpen
                      ? "bg-white/20 text-white"
                      : chapterDone
                        ? "bg-emerald-500 text-white"
                        : isCurrentChapter
                          ? "bg-blue-600 text-white"
                          : "bg-white text-slate-500 border border-slate-200",
                  )}
                >
                  {chapterDone && !isOpen ? <CheckCircle className="w-4 h-4" /> : chapter.position + 1}
                </div>
                <div className="min-w-0">
                  <span className="block font-bold text-sm leading-snug line-clamp-2 break-words">
                    {chapter.title || `Chương ${chapter.position + 1}`}
                  </span>
                  <span
                    className={cn(
                      "flex items-center gap-1.5 text-xs font-semibold mt-0.5",
                      isOpen ? "text-blue-100" : "text-[#4C587E]",
                    )}
                  >
                    {doneInChapter}/{chapter.lessons.length} bài
                    {isCurrentChapter && (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-1.5 py-px text-xs font-bold",
                          isOpen ? "bg-white/20 text-white" : "bg-blue-600 text-white",
                        )}
                      >
                        Đang học
                      </span>
                    )}
                  </span>
                </div>
              </div>
              <ChevronDown
                className={cn(
                  "w-4 h-4 shrink-0 transition-transform duration-300 opacity-60",
                  isOpen && "transform rotate-180 opacity-100",
                )}
              />
            </button>

            {/* Lessons List */}
            {isOpen && (
              <div className="mt-2 ml-2 pl-3 border-l-2 border-blue-100 space-y-1 py-1 animate-in slide-in-from-left-2 duration-300">
                {chapter.lessons.map((lesson) => {
                  const isActive = lesson.id === currentLessonId;
                  const isLocked = !isEnrolled && !lesson.isFree;
                  const isExpanded = !!expandedLessons[lesson.id];
                  
                  const isTutorialActive = searchParams?.get("v") === "homework" && isActive;
                  const isMainVideoActive = isActive && !searchParams?.get("v");

                  const hasExtras =
                    (lesson.attachments && lesson.attachments.length > 0) ||
                    lesson.test ||
                    lesson.hasHomework ||
                    !!lesson.homeworkVideoUrl;

                  return (
                    <div key={lesson.id} data-active-lesson={isActive || undefined} className="space-y-1">
                      <div
                        className={cn(
                          "flex items-center group rounded-2xl transition-all",
                          isMainVideoActive
                            ? "bg-blue-50 shadow-[inset_3px_0_0_0_#324FD6]"
                            : "hover:bg-slate-50",
                        )}
                      >
                        <Link
                          href={isLocked ? `/courses/${course.id}` : `/watch/${lesson.id}`}
                          onClick={(e) => {
                            if (isMainVideoActive) {
                              e.preventDefault();
                              if (hasExtras) toggleLesson(lesson.id);
                            }
                            if (isLocked) {
                               e.preventDefault();
                               toast.error("Vui lòng chờ Admin kích hoạt tài khoản để học bài này.");
                            }
                          }}
                          className={cn(
                            "flex-1 min-w-0 flex items-center gap-x-3 py-2.5 px-3 text-sm transition-all",
                            isMainVideoActive ? "text-blue-700" : "text-slate-600",
                            isLocked && "opacity-60 cursor-not-allowed",
                          )}
                        >
                          <div className="flex-shrink-0">
                            {isMainVideoActive ? (
                              <div className="w-8 h-8 bg-blue-600 rounded-xl flex items-center justify-center text-white">
                                <CirclePlay className="w-4 h-4" />
                              </div>
                            ) : isLocked ? (
                              <div className="w-8 h-8 bg-slate-100 rounded-xl flex items-center justify-center text-slate-400">
                                <Lock className="w-3.5 h-3.5" />
                              </div>
                            ) : (
                              <div className="w-8 h-8 bg-slate-50 rounded-xl flex items-center justify-center text-slate-400 group-hover:bg-white group-hover:text-blue-500 transition-colors shadow-sm">
                                {lesson.type === "QUIZ" ? (
                                  <HelpCircle className="w-3.5 h-3.5" />
                                ) : lesson.type === "DOCUMENT" ? (
                                  <FileText className="w-3.5 h-3.5" />
                                ) : (
                                  <Play className="w-3.5 h-3.5" />
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <p
                              className={cn(
                                "font-bold text-sm line-clamp-2 leading-relaxed [clip-path:inset(0_0_3px)]",
                                isMainVideoActive
                                  ? "text-slate-900"
                                  : "text-slate-600 group-hover:text-slate-900",
                              )}
                            >
                              {lesson.title}
                            </p>
                            <div className="flex items-center gap-2 mt-1">
                               <span className="text-xs font-semibold text-[#4C587E]">
                                 {lesson.type === "QUIZ" ? "Kiểm tra" : lesson.type === "DOCUMENT" ? "Tài liệu PDF" : "Bài giảng"}
                               </span>
                               {lesson.isFree && !isEnrolled && (
                                 <span className="text-xs font-extrabold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded">Học thử</span>
                               )}
                            </div>
                          </div>

                          {lesson.isCompleted && !isActive && (
                            <div className="w-5 h-5 bg-emerald-500 rounded-full flex shrink-0 items-center justify-center">
                              <CheckCircle className="w-3 h-3 text-white" />
                            </div>
                          )}
                        </Link>

                        {hasExtras && (
                          <button
                            onClick={(e) => {
                              e.preventDefault();
                              toggleLesson(lesson.id);
                            }}
                            className={cn(
                              "w-10 h-10 rounded-xl flex items-center justify-center transition-all shrink-0 mr-1",
                              (isExpanded || isTutorialActive) ? "text-blue-600" : "text-slate-300 hover:text-slate-600 hover:bg-slate-50",
                            )}
                          >
                            <ChevronDown
                              className={cn(
                                "w-4 h-4 transition-transform duration-300",
                                (isExpanded || isTutorialActive) && "rotate-180",
                              )}
                            />
                          </button>
                        )}
                      </div>

                      {/* Nested Content - Premium Styling */}
                      {(isExpanded || isTutorialActive) && (hasExtras || lesson.videoUrl || lesson.homeworkVideoUrl) && (
                        <div className="ml-8 pb-3 space-y-1.5 pr-2 animate-in fade-in slide-in-from-top-1 duration-300">
                          {/* 1. File tài liệu */}
                          {lesson.attachments && lesson.attachments.length > 0 && (
                            <a
                              href={lesson.attachments[0].url}
                              target="_blank"
                              className="flex items-center gap-3 p-3 bg-white border border-slate-100 rounded-2xl hover:border-slate-200 hover:shadow-md transition-all group/sub"
                            >
                              <div className="w-7 h-7 bg-slate-50 text-slate-500 rounded-lg flex items-center justify-center shrink-0 group-hover/sub:bg-slate-900 group-hover/sub:text-white transition-colors">
                                <FileText className="w-3.5 h-3.5" />
                              </div>
                              <span className="text-xs font-bold truncate text-slate-600 group-hover/sub:text-slate-900">
                                File tài liệu bài học
                              </span>
                              <Download className="w-3 h-3 text-slate-300 ml-auto group-hover/sub:text-blue-600" />
                            </a>
                          )}

                          {/* 2. Thực chiến bài tập về nhà */}
                          {lesson.homeworkVideoUrl && (
                            <Link
                              href={`/watch/${lesson.id}?v=homework`}
                              className={cn(
                                "flex items-center gap-3 p-3 bg-white border rounded-2xl transition-all group/sub",
                                isTutorialActive 
                                  ? "border-blue-500 bg-blue-50/20 shadow-lg shadow-blue-500/5" 
                                  : "border-slate-100 hover:border-blue-200"
                              )}
                            >
                              <div className={cn(
                                "w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-all",
                                isTutorialActive ? "bg-blue-600 text-white" : "bg-slate-50 text-blue-500 group-hover/sub:bg-blue-500 group-hover/sub:text-white"
                              )}>
                                <Video className="w-3.5 h-3.5" />
                              </div>
                              <span className={cn(
                                "text-xs font-bold",
                                isTutorialActive ? "text-blue-700" : "text-slate-600 group-hover/sub:text-slate-900"
                              )}>
                                Thực chiến bài tập về nhà
                              </span>
                            </Link>
                          )}

                          {/* 3. Quiz */}
                          {lesson.test && (
                            <Link
                              href={`/watch/${lesson.id}/quiz`}
                              className="flex items-center gap-3 p-3 bg-white border border-slate-100 rounded-2xl hover:border-blue-200 transition-all group/sub"
                            >
                              <div className="w-7 h-7 bg-slate-50 text-blue-600 rounded-lg flex items-center justify-center shrink-0 group-hover/sub:bg-blue-500 group-hover/sub:text-white transition-colors">
                                <BookOpen className="w-3.5 h-3.5" />
                              </div>
                              <div className="flex flex-col min-w-0">
                                <span className="text-xs font-bold text-slate-600 group-hover/sub:text-slate-900 truncate">
                                  {lesson.test.title || "Nộp bài tập & Chấm điểm"}
                                </span>
                                <span className="text-xs font-bold text-blue-600">
                                  {lesson.test.title ? "Làm bài tập & Chấm điểm" : "Bài kiểm tra"}
                                </span>
                              </div>
                            </Link>
                          )}

                          {/* 4. Homework Submission */}
                          {lesson.hasHomework && (
                            <div className="space-y-2">
                              <button
                                onClick={() => {
                                  if (isUploading) return;
                                  resetUploadBox();
                                  if (activeHomeworkLessonId === lesson.id) {
                                    setActiveHomeworkLessonId(null);
                                    setInlineAttachments([]);
                                  } else {
                                    setActiveHomeworkLessonId(lesson.id);
                                    if (lesson.homeworkSubmission?.attachments) {
                                      setInlineAttachments(lesson.homeworkSubmission.attachments);
                                    } else {
                                      setInlineAttachments([]);
                                    }
                                  }
                                }}
                                className={cn(
                                  "w-full flex items-center gap-3 p-3 bg-white border rounded-2xl transition-all group/sub",
                                  activeHomeworkLessonId === lesson.id
                                    ? "border-blue-500 bg-blue-50/10"
                                    : "border-slate-100 hover:border-blue-200",
                                  isUploading && "opacity-50 cursor-not-allowed"
                                )}
                              >
                                <div className={cn(
                                  "w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors",
                                  activeHomeworkLessonId === lesson.id
                                    ? "bg-blue-600 text-white"
                                    : "bg-slate-50 text-blue-500 group-hover/sub:bg-blue-500 group-hover/sub:text-white"
                                )}>
                                  <Upload className="w-3.5 h-3.5" />
                                </div>
                                <span className="text-xs font-bold flex-1 text-left text-slate-600 group-hover/sub:text-slate-900">
                                  Nộp lại bài chữa (Tự luận)
                                </span>

                                {lesson.homeworkSubmission && (
                                   <div className={cn(
                                     "px-2 py-0.5 rounded-md text-xs font-extrabold border shrink-0",
                                     homeworkStatusConfig[lesson.homeworkSubmission.status as keyof typeof homeworkStatusConfig].bg,
                                     homeworkStatusConfig[lesson.homeworkSubmission.status as keyof typeof homeworkStatusConfig].color,
                                     homeworkStatusConfig[lesson.homeworkSubmission.status as keyof typeof homeworkStatusConfig].border
                                   )}>
                                      {homeworkStatusConfig[lesson.homeworkSubmission.status as keyof typeof homeworkStatusConfig].text}
                                   </div>
                                )}
                              </button>

                              {/* Inline Uploader Box */}
                              {activeHomeworkLessonId === lesson.id && (
                                <div className="p-4 bg-slate-50/50 rounded-2xl border border-blue-100 space-y-3 animate-in slide-in-from-top-2 duration-300">
                                  {/* Giáo viên nhận xét */}
                                  {lesson.homeworkSubmission?.feedback && (
                                    <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100 space-y-1.5">
                                      <p className="text-xs font-extrabold text-blue-600">Nhận xét từ giáo viên:</p>
                                      <p className="text-xs font-medium text-slate-600 italic leading-relaxed">&ldquo;{lesson.homeworkSubmission.feedback}&rdquo;</p>
                                    </div>
                                  )}

                                  {/* List of attachments */}
                                  {(inlineAttachments.length > 0 || uploads.items.length > 0) && (
                                    <div className="space-y-1.5">
                                      {inlineAttachments.map((file, idx) => {
                                        // Check if this file was already in the submission
                                        const isExisting = lesson.homeworkSubmission?.attachments?.some(
                                          (existing) => existing.url === file.url
                                        );
                                        const canDelete = !isUploading && (!lesson.homeworkSubmission || lesson.homeworkSubmission.status === "PENDING" || lesson.homeworkSubmission.status === "UNSATISFACTORY");

                                        return (
                                          <div key={idx} className="flex items-center gap-2 p-2 bg-white border border-slate-100 rounded-xl text-xs">
                                            <UploadThumb preview={previewByUrl[file.url]} />
                                            <div className="flex-1 min-w-0">
                                              <span className="font-bold text-slate-700 truncate block">{attachmentName(file)}</span>
                                              <span className={cn(
                                                "text-xs font-extrabold",
                                                isExisting ? "text-slate-400" : "text-blue-500"
                                              )}>
                                                {isExisting ? "Đã nộp" : "Mới thêm"}
                                              </span>
                                            </div>
                                            <div className="flex items-center gap-1">
                                              <a href={file.url} target="_blank" onClick={(e) => openAttachment(e, file?.url)} className="p-1 rounded bg-slate-50 text-slate-400 hover:text-blue-600 transition-colors">
                                                <Eye className="w-2.5 h-2.5" />
                                              </a>
                                              {canDelete && (
                                                <button
                                                  onClick={() => removeAttachment(idx)}
                                                  className="p-1 rounded bg-rose-50 text-rose-500 hover:bg-rose-100 transition-colors"
                                                >
                                                  <X className="w-2.5 h-2.5" />
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })}
                                      {uploads.items.map((item) => (
                                        <div
                                          key={item.id}
                                          data-testid="hw-upload-row"
                                          data-status={item.status}
                                          className={cn(
                                            "flex items-center gap-2 p-2 bg-white border rounded-xl text-xs",
                                            item.status === "error" ? "border-rose-200" : "border-blue-100",
                                          )}
                                        >
                                          <UploadThumb preview={item.preview} />
                                          <div className="flex-1 min-w-0">
                                            <span className="font-bold text-slate-700 truncate block">{item.name}</span>
                                            {item.status === "error" ? (
                                              <span className="text-xs font-bold text-rose-600 block truncate" title={item.error}>
                                                Lỗi: {item.error}
                                              </span>
                                            ) : item.status === "uploading" ? (
                                              <span className="flex items-center gap-1.5">
                                                <span className="w-14 h-1.5 bg-blue-100 rounded-full overflow-hidden">
                                                  <span className="block h-full bg-blue-600 rounded-full transition-all duration-300" style={{ width: `${item.progress}%` }} />
                                                </span>
                                                <span className="text-xs font-extrabold text-blue-600 tabular-nums">Đang tải {item.progress}%</span>
                                              </span>
                                            ) : (
                                              <span className="flex items-center gap-1 text-xs font-extrabold text-slate-400">
                                                <Loader2 className="w-2.5 h-2.5 animate-spin" /> Đang nén ảnh…
                                              </span>
                                            )}
                                          </div>
                                          {item.status === "error" && (
                                            <button
                                              onClick={() => uploads.retry(item.id)}
                                              className="px-2 py-1 rounded-lg bg-blue-50 text-blue-600 font-extrabold hover:bg-blue-100 transition-colors"
                                            >
                                              Thử lại
                                            </button>
                                          )}
                                          <button
                                            onClick={() => uploads.remove(item.id)}
                                            aria-label="Bỏ ảnh này"
                                            className="p-1 rounded bg-rose-50 text-rose-500 hover:bg-rose-100 transition-colors"
                                          >
                                            <X className="w-2.5 h-2.5" />
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Input Field & Submit - Only if not SATISFACTORY */}
                                  {(!lesson.homeworkSubmission || lesson.homeworkSubmission.status === "PENDING" || lesson.homeworkSubmission.status === "UNSATISFACTORY") ? (
                                    <div className="space-y-2">
                                      <div className="flex gap-2">
                                        <label className="flex-1 cursor-pointer">
                                          <div className="h-10 border border-dashed border-blue-200 rounded-xl flex items-center justify-center gap-2 bg-white hover:bg-blue-50 transition-colors">
                                            {isUploading ? (
                                              <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" />
                                            ) : (
                                              <Upload className="w-3.5 h-3.5 text-blue-400" />
                                            )}
                                            <span className="text-xs font-extrabold text-slate-500">
                                              {isUploading ? "Đang tải · Chọn thêm" : "Chọn file"}
                                            </span>
                                          </div>
                                          <input 
                                            type="file" 
                                            multiple 
                                            className="hidden" 
                                            accept="image/*,application/pdf" 
                                            onChange={(e) => {
                                              if (e.target.files?.length) uploads.add(e.target.files);
                                              e.target.value = "";
                                            }}
                                            disabled={isSubmitting}
                                          />
                                        </label>

                                        <button
                                          onClick={() => handleInlineSubmit(lesson.id)}
                                          disabled={isSubmitting || isUploading || inlineAttachments.length === 0}
                                          className="px-4 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 shadow-lg shadow-blue-100"
                                        >
                                          {isSubmitting ? (
                                            <Loader2 className="w-3 h-3 animate-spin" />
                                          ) : (
                                            <Send className="w-3 h-3" />
                                          )}
                                          Nộp bài
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100 text-center">
                                       <p className="text-xs font-extrabold text-blue-600">Bài làm đã được duyệt</p>
                                       <p className="text-xs font-bold text-slate-400 mt-1">Không thể chỉnh sửa tệp đã nộp</p>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          );
        })}
      </div>
    </div>
  );
}

/** Ảnh xem trước 40px của ảnh bài làm (ảnh nhỏ — không bao giờ là ảnh gốc nhiều MB); chưa có → biểu tượng tệp */
function UploadThumb({ preview }: { preview?: Preview | null }) {
  if (!preview) {
    return (
      <span className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center shrink-0">
        <FileText className="w-3.5 h-3.5 text-blue-500" />
      </span>
    );
  }
  return (
    <span className="w-9 h-9 rounded-lg overflow-hidden bg-slate-100 shrink-0 block">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={preview.src}
        alt=""
        className="w-full h-full object-cover"
        style={preview.rotate ? { transform: `rotate(${preview.rotate}deg)` } : undefined}
      />
    </span>
  );
}
