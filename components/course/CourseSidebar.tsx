"use client";
import { useState, useEffect, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  CheckCircle,
  FileText,
  Layout,
  Upload,
  Send,
  X,
  Eye,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { submitHomework } from "@/actions/homework";
import { useHomeworkUploads, type Preview } from "./useHomeworkUploads";
import { attachmentName, openAttachment } from "@/lib/attachment-name";
import { LessonCard, Rung } from "./LessonLadder";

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
    questionCount?: number;
    /** Lượt đã nộp mới nhất của em */
    attempt?: { id: string; score: number | null } | null;
    /** Chữ hạn nộp, tính ở máy chủ (chỉ có khi em chưa nộp) */
    due?: string | null;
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

const scoreText = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** Dòng nhỏ dưới tên bài: việc gấp trước, rồi tới kết quả */
function lessonNote({ test, isCompleted, type, isFree, videoUrl }: Lesson): [string, ("due" | "done")?] {
  if (test?.due) return [test.due, "due"];
  if (test?.attempt) return test.attempt.score === null ? ["Đã nộp, chờ chấm"] : [`Đã làm, ${scoreText(test.attempt.score)} điểm`, "done"];
  if (isCompleted) return ["Đã hoàn thành", "done"];
  return [type === "QUIZ" ? "Bài kiểm tra" : videoUrl ? "Bài giảng" : test ? "Bài tập" : isFree ? "Học thử" : "Tài liệu"];
}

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

  // Session-aware chapter expansion state:
  // First time entering from outside / non-watch page -> all chapters start collapsed ({})
  // When switching lessons within watch page -> restore saved open chapters state
  // (đọc sau khi trang đã khớp với máy chủ; đọc ngay lúc dựng thì tải lại trang bị lệch nội dung)
  const [openChapters, setOpenChapters] = useState<Record<string, boolean>>({});
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const fromWatch = sessionStorage.getItem("eclass_last_visited_path")?.startsWith("/watch") || document.referrer.includes("/watch/");
      const saved = fromWatch && sessionStorage.getItem(`eclass_open_chapters_${course.id}`);
      if (saved) setOpenChapters(JSON.parse(saved));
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

  // Mỗi lúc chỉ một bài mở; bài vừa đóng giữ nội dung tới hết hoạt ảnh
  const [openLesson, setOpenLesson] = useState<string | null>(currentLessonId);
  const [closingLesson, setClosingLesson] = useState<string | null>(null);
  useEffect(() => {
    if (!closingLesson) return;
    const t = setTimeout(() => setClosingLesson(null), 240);
    return () => clearTimeout(t);
  }, [closingLesson]);

  const [activeHomeworkLessonId, setActiveHomeworkLessonId] = useState<string | null>(null);
  const [inlineAttachments, setInlineAttachments] = useState<{ name: string; url: string; size?: number }[]>([]);
  // Ảnh xem trước của ảnh vừa tải lên trong lần mở khung này (theo URL đã tải)
  const [previewByUrl, setPreviewByUrl] = useState<Record<string, Preview>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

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
      setOpenLesson(currentLessonId);
    }
  }, [currentLessonId]);

  const toggleChapter = (id: string) => {
    setOpenChapters((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleLesson = (id: string) => {
    setClosingLesson(openLesson);
    setOpenLesson(openLesson === id ? null : id);
  };

  // Video đang mở sẵn ở trên: bấm lại thì cuộn lên chỗ video
  const backToTop = (e: React.MouseEvent) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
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
      <div data-lesson-scroll className="overflow-y-auto flex-1 min-h-0 custom-scrollbar p-3 sm:p-4 space-y-2">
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
              <div className="mt-2.5 mb-3 space-y-2.5">
                {chapter.lessons.map((lesson) => {
                  const isActive = lesson.id === currentLessonId;
                  const isLocked = !isEnrolled && !lesson.isFree;
                  const isOpen = openLesson === lesson.id;
                  const isTutorialActive = isActive && searchParams?.get("v") === "homework";
                  const isMainActive = isActive && !searchParams?.get("v");
                  const files = lesson.attachments ?? [];
                  const { test, homeworkSubmission: sub } = lesson;
                  const isExam = lesson.type === "QUIZ";
                  const page = `/watch/${lesson.id}`;
                  // Tài liệu PDF xem ngay trong trang bài; đang ở trang đó rồi thì mở tệp
                  const pdfHere = lesson.type === "DOCUMENT" && !lesson.videoUrl && !isMainActive;
                  const hwBadge = sub ? { PENDING: "Chờ duyệt", SATISFACTORY: "Đã đạt", UNSATISFACTORY: "Làm lại" }[sub.status] ?? "Đã nộp" : "Nộp";
                  const [note, tone] = lessonNote(lesson);

                  return (
                    <LessonCard
                      key={lesson.id}
                      lessonId={lesson.id}
                      title={lesson.title}
                      sub={note}
                      tone={tone}
                      active={isActive}
                      locked={isLocked}
                      open={isOpen}
                      closing={closingLesson === lesson.id && !isOpen}
                      onToggle={() => (isLocked ? toast.error("Vui lòng chờ Admin kích hoạt tài khoản để học bài này.") : toggleLesson(lesson.id))}
                    >
                      {lesson.videoUrl && (
                        <Rung kind="video" label="Video bài giảng" href={page} done={!!lesson.isCompleted && !isMainActive} action={isMainActive ? "Đang mở" : lesson.isCompleted ? "Xem lại" : "Xem"} onClick={isMainActive ? backToTop : undefined} />
                      )}
                      {files.map((f, i) => {
                        const inPage = pdfHere && f.url === files.find((x) => /\.pdf$/i.test(x.url))?.url;
                        return <Rung key={f.id} kind="file" label={files.length > 1 ? `Tài liệu ${i + 1}` : "Tài liệu"} note={files.length > 1 ? attachmentName(f) : undefined} action="Xem" href={inPage ? page : f.url} external={!inPage} />;
                      })}
                      {test && (
                        <Rung
                          kind="test"
                          label={isExam ? "Làm bài kiểm tra" : "Làm bài tập"}
                          note={test.attempt ? undefined : test.questionCount ? `${test.questionCount} câu` : undefined}
                          main={!test.attempt}
                          done={!!test.attempt}
                          action={!test.attempt ? "Làm ngay" : test.attempt.score === null ? "Chờ chấm" : `${scoreText(test.attempt.score)} điểm`}
                          href={test.attempt ? `${page}/results/${test.attempt.id}` : isExam && !isActive ? page : `${page}/quiz`}
                        />
                      )}
                      {lesson.homeworkVideoUrl && (
                        <Rung kind="practice" label="Video thực chiến" href={`${page}?v=homework`} action={isTutorialActive ? "Đang mở" : "Xem"} onClick={isTutorialActive ? backToTop : undefined} />
                      )}
                      {lesson.hasHomework && (
                        <>
                          <Rung
                            kind="upload"
                            label="Nộp bài chữa"
                            action={hwBadge}
                            done={!!sub && sub.status !== "UNSATISFACTORY"}
                            expanded={activeHomeworkLessonId === lesson.id}
                            onClick={() => {
                              if (isUploading) return;
                              resetUploadBox();
                              if (activeHomeworkLessonId === lesson.id) {
                                setActiveHomeworkLessonId(null);
                                setInlineAttachments([]);
                              } else {
                                setActiveHomeworkLessonId(lesson.id);
                                setInlineAttachments(sub?.attachments ?? []);
                              }
                            }}
                          />
                              {/* Inline Uploader Box */}
                              {activeHomeworkLessonId === lesson.id && (
                                <div className="relative z-[1] min-w-0 rounded-2xl bg-white p-3.5 space-y-3">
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
                        </>
                      )}
                      {/* Bài không có bậc nào dẫn vào trang bài (thảo luận, nút hoàn thành) thì để một lối vào */}
                      {!isActive && !lesson.videoUrl && !(pdfHere && files.some((f) => /\.pdf$/i.test(f.url))) && !(isExam && test && !test.attempt) && (
                        <Link href={page} className="relative z-[1] justify-self-center rounded-xl bg-[#1B2D90] px-4 py-2 text-sm font-semibold text-white underline decoration-white/50 underline-offset-4">Vào trang bài học</Link>
                      )}
                    </LessonCard>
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
