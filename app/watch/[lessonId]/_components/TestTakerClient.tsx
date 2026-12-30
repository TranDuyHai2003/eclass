"use client";

import { useState, useEffect, useTransition, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import {
  ArrowLeft,
  Send,
  Flag,
  Upload,
  X,
  Image as ImageIcon,
  FileText,
  Loader2,
  ExternalLink,
} from "lucide-react";
import { useRouter } from "next/navigation";
// Server Actions đã được thay bằng fetch API routes để tránh lỗi khi deploy mới
// (Server Action IDs thay đổi sau mỗi deploy, API route URLs thì không)
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import type { TakerTest } from "@/lib/test-taker";
import axios from "axios";
import { AskQuestionButton, useQuestionMap } from "@/components/ai/AskQuestionButton";

const PDFViewer = dynamic(() => import("@/components/ui/pdf-viewer"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-gray-100">
      Đang tải đề thi...
    </div>
  ),
});

export default function TestTakerClient({
  test,
  lesson,
  course,
  resultsPath,
  backPath,
}: {
  test: TakerTest;
  lesson: { id: string; title: string };
  course: { title: string };
  resultsPath?: string;
  backPath?: string; // Where the back arrow goes (defaults to course detail)
}) {
  const router = useRouter();
  // Trợ lý AI: câu nào đã nối video / AI bật → nút "Xem thầy giảng" / "Hỏi AI" cạnh câu (PLAN ai-tim-bai mục 6.2)
  const aiMap = useQuestionMap(test?.id, true);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<Date | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [submitStats, setSubmitStats] = useState({ answeredCount: 0, totalQuestions: 0 });
  const [loadingInitial, setLoadingInitial] = useState(true);

  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [isUploading, setIsUploading] = useState<Record<string, boolean>>({});
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>(
    {},
  );

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const answersRef = useRef(answers);
  // Keep ref in sync
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const isSubmittingRef = useRef(false);

  // Sync answers to server (debounced) — dùng fetch thay vì Server Action
  // để tránh lỗi "Failed to find Server Action" khi deploy mới
  const syncToServer = useCallback(() => {
    const currentAttemptId = attemptIdRef.current;
    if (!currentAttemptId || isSubmitting || isSubmittingRef.current) return;
    const currentAnswers = answersRef.current;
    const answersArray = Object.keys(currentAnswers)
      .filter((k) => currentAnswers[k] !== "")
      .map((qId) => ({
        questionId: qId,
        answerProvided: typeof currentAnswers[qId] === 'object' ? JSON.stringify(currentAnswers[qId]) : currentAnswers[qId],
      }));
    if (answersArray.length === 0) return;
    fetch("/api/tests/draft", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attemptId: currentAttemptId, answersArray }),
    }).catch((e) => console.error("[Auto-save] Sync failed:", e));
  }, [isSubmitting]);

  const attemptIdRef = useRef(attemptId);
  useEffect(() => {
    attemptIdRef.current = attemptId;
  }, [attemptId]);

  // Load initial attempt + reconcile server + localStorage
  // Dùng fetch thay Server Action để không bị ảnh hưởng bởi deploy mới
  useEffect(() => {
    fetch(`/api/tests/${test.id}/attempt`, { method: "POST" })
      .then((r) => r.json())
      .then(async (res) => {
        if (!res.success || !res.attempt) {
          toast.error(res?.error || "Không thể bắt đầu làm bài");
          setLoadingInitial(false);
          return;
        }

        if (res.attempt.completedAt) {
          const path = resultsPath
            ? `${resultsPath}/${res.attempt.id}`
            : `/watch/${lesson.id}/results/${res.attempt.id}`;
          router.replace(path);
          return;
        }

        // Load server draft + localStorage FIRST before setting attemptId
        // (to prevent auto-save effect from overwriting localStorage with empty answers)
        const serverAnswers: Record<string, string> = {};
        try {
          const draftRes = await fetch(`/api/tests/draft?attemptId=${res.attempt.id}`).then((r) => r.json());
          if (draftRes.success && draftRes.answers) {
            for (const a of draftRes.answers) {
              if (a.subAnswers && a.subAnswers.length > 0) {
                let parsedFromDraft = null;
                if (a.answerProvided && a.answerProvided.startsWith("{")) {
                  try {
                    parsedFromDraft = JSON.parse(a.answerProvided);
                  } catch (e) {}
                }

                if (parsedFromDraft && typeof parsedFromDraft === 'object') {
                  serverAnswers[a.questionId] = parsedFromDraft;
                } else {
                  const subObj: Record<string, string> = {};
                  a.subAnswers.forEach((sub: any) => {
                    subObj[sub.subQuestionId] = sub.answerProvided;
                  });
                  serverAnswers[a.questionId] = subObj as any;
                }
              } else if (a.answerProvided) {
                try {
                  const parsed = JSON.parse(a.answerProvided);
                  // Chỉ đối tượng (ý con câu nhóm) mới giải JSON; đáp án ngắn "[1,2]" / "(1;2)" giữ nguyên chuỗi
                  // (rà soát 01/12: "[1,2]" thành mảng → nộp bài lỗi 500 khi khôi phục nháp ở máy khác)
                  serverAnswers[a.questionId] = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : a.answerProvided;
                } catch (e) {
                  serverAnswers[a.questionId] = a.answerProvided;
                }
              }
            }
          }
        } catch (e) {
          console.error("[Reconciliation] Failed to fetch server draft:", e);
        }

        // Load localStorage draft
        let localAnswers: Record<string, string> = {};
        try {
          const localRaw = localStorage.getItem(`draft_${res.attempt.id}`);
          if (localRaw) localAnswers = JSON.parse(localRaw);
        } catch (e) {
          console.warn("[localStorage] draft_ getItem failed");
        }

        // Load flagged questions from localStorage
        try {
          const flagsRaw = localStorage.getItem(`flags_${res.attempt.id}`);
          if (flagsRaw) setFlags(JSON.parse(flagsRaw));
        } catch (e) {
          console.warn("[localStorage] flags_ getItem failed");
        }

        // Reconciliation: local wins (more recent if user was working)
        const merged = { ...serverAnswers, ...localAnswers };
        setAnswers(merged);

        // Set attemptId AFTER answers are restored (so auto-save doesn't write empty)
        setAttemptId(res.attempt.id);
        const rawDate = String(res.attempt.startedAt);
        const parsedDate = new Date(
          !rawDate.endsWith("Z") && !rawDate.includes("+")
            ? rawDate + "Z"
            : rawDate,
        );
        setStartedAt(isNaN(parsedDate.getTime()) ? null : parsedDate);

        // If local is newer, push to server immediately
        if (
          Object.keys(localAnswers).length > Object.keys(serverAnswers).length
        ) {
          const mergedArray = Object.keys(merged)
            .filter((k) => merged[k] !== "")
            .map((qId) => ({ questionId: qId, answerProvided: typeof merged[qId] === 'object' ? JSON.stringify(merged[qId]) : merged[qId] }));
          if (mergedArray.length > 0) {
            fetch("/api/tests/draft", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ attemptId: res.attempt.id, answersArray: mergedArray }),
            }).catch((e) => console.error("[Reconciliation] Push to server failed:", e));
          }
        }

        setLoadingInitial(false);
      })
      .catch((e) => {
        console.error("[Init] startTestAttempt failed:", e);
        toast.error("Không thể tải bài thi. Vui lòng tải lại trang.");
        setLoadingInitial(false);
      });
  }, [test.id, lesson.id, resultsPath, router]);

  // Auto-save to localStorage immediately + debounce sync to server
  useEffect(() => {
    if (!attemptId) return;

    // Save to localStorage immediately (safe: Safari PB throws on setItem)
    try {
      localStorage.setItem(`draft_${attemptId}`, JSON.stringify(answers));
      localStorage.setItem(`flags_${attemptId}`, JSON.stringify(flags));
    } catch (e) {
      console.warn("[localStorage] setItem failed");
    }

    // Debounce server sync (2s after last change)
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(syncToServer, 2000);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [answers, flags, attemptId, syncToServer]);

  // Periodic sync every 30s as safety net
  useEffect(() => {
    if (!attemptId) return;
    syncIntervalRef.current = setInterval(syncToServer, 30000);
    return () => {
      if (syncIntervalRef.current) clearInterval(syncIntervalRef.current);
    };
  }, [attemptId, syncToServer]);

  // beforeunload: save to localStorage before tab closes
  useEffect(() => {
    if (!attemptId) return;
    const handleBeforeUnload = () => {
      try {
        localStorage.setItem(
          `draft_${attemptId}`,
          JSON.stringify(answersRef.current),
        );
        localStorage.setItem(`flags_${attemptId}`, JSON.stringify(flags));
      } catch (e) {
        /* ignore */
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [attemptId, flags]);

  const handleInitiateSubmit = useCallback(() => {
    const isUploadingAny = Object.values(isUploading).some(Boolean);
    if (isUploadingAny) {
      toast.warning("Đang tải lên tệp đính kèm. Vui lòng chờ hoàn tất trước khi nộp bài.");
      return;
    }
    
    if (!attemptId) {
      toast.error("Không tìm thấy thông tin bài thi. Vui lòng tải lại trang.");
      return;
    }
    if (isSubmitting || isSubmittingRef.current) return;

    let totalQuestions = 0;
    test.sections.forEach((s: any) => (totalQuestions += s.questions.length));
    const answeredCount = Object.keys(answers).filter(
      (k) => answers[k] !== "",
    ).length;

    if (answeredCount < totalQuestions) {
      setSubmitStats({ answeredCount, totalQuestions });
      setShowConfirmSubmit(true);
      return;
    }

    executeSubmit();
  }, [attemptId, answers, test, isSubmitting]);

  const executeSubmit = async () => {
    if (!attemptId || isSubmittingRef.current) return;

    setShowConfirmSubmit(false);
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    // Dừng auto-save ngay lập tức để tránh race condition với submit
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (syncIntervalRef.current) clearInterval(syncIntervalRef.current);

    try {
      const answersArray = Object.keys(answers).map((qId) => {
        const q = test.sections.flatMap((s: any) => s.questions).find((q: any) => q.id === qId);
        if (q?.type === 'MULTIPLE_CHOICE_GROUP') {
          const valObj = (answers[qId] as Record<string, string>) || {};
          const subAnswers = Object.keys(valObj).map(subId => ({
            subQuestionId: subId,
            answerProvided: valObj[subId]
          }));
          return { questionId: qId, answerProvided: "", subAnswers };
        }
        return {
          questionId: qId,
          answerProvided: answers[qId],
        };
      });

      // Dùng fetch thay Server Action — URL cố định, không bị đổi sau deploy
      const httpRes = await fetch("/api/tests/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptId, answersArray }),
      });

      // Xử lý lỗi HTTP (401, 500, v.v.) một cách tường minh
      if (httpRes.status === 401) {
        toast.error(
          "Phiên đăng nhập đã hết hạn. Đáp án đã được lưu tự động. Trang sẽ tải lại để tiếp tục...",
          { duration: 4000 }
        );
        setTimeout(() => window.location.reload(), 3000);
        return;
      }

      if (!httpRes.ok) {
        const errData = await httpRes.json().catch(() => ({}));
        throw new Error(errData.error || `Lỗi máy chủ (${httpRes.status})`);
      }

      const res = await httpRes.json();

      if (res.success) {
        if (!res.alreadySubmitted) {
          toast.success("Nộp bài thành công!");
        }
        try {
          localStorage.removeItem(`draft_${attemptId}`);
          localStorage.removeItem(`flags_${attemptId}`);
        } catch (e) {
          console.warn("[localStorage] removeItem failed");
        }
        const path = resultsPath
          ? `${resultsPath}/${attemptId}`
          : `/watch/${lesson.id}/results/${attemptId}`;
        router.push(path);
      } else {
        throw new Error(res.error || "Lỗi nộp bài");
      }
    } catch (e: any) {
      // Lỗi mạng (fetch failed) — giữ học sinh ở trang, không để bị văng
      const isNetworkError = e instanceof TypeError && e.message.includes("fetch");
      if (isNetworkError) {
        toast.error(
          "Mất kết nối mạng. Đáp án đã được lưu. Vui lòng kiểm tra kết nối và thử lại.",
          { duration: 5000 }
        );
      } else {
        toast.error(e.message || "Không thể nộp bài. Vui lòng thử lại.");
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSelectAnswer = (qId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [qId]: value }));
  };

  const handleToggleAnswer = (qId: string, value: string) => {
    setAnswers((prev) => {
      // Single choice toggle: if clicking the already selected answer, clear it.
      // Otherwise, select the new answer (replacing any previous selection).
      if (prev[qId] === value) {
        return { ...prev, [qId]: "" };
      }
      return { ...prev, [qId]: value };
    });
  };

  const handleSelectSubAnswer = (qId: string, subQId: string, value: string) => {
    setAnswers((prev) => {
      const current = prev[qId] || {};
      return { ...prev, [qId]: { ...current, [subQId]: value } };
    });
  };

  const handleToggleSubAnswer = (qId: string, subQId: string, value: string) => {
    setAnswers((prev) => {
      const current = prev[qId] || {};
      if (current[subQId] === value) {
         return { ...prev, [qId]: { ...current, [subQId]: "" } };
      }
      return { ...prev, [qId]: { ...current, [subQId]: value } };
    });
  };

  const handleToggleFlag = (qId: string) => {
    setFlags((prev) => ({ ...prev, [qId]: !prev[qId] }));
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    qId: string,
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    if (file.size > 50 * 1024 * 1024) {
      toast.error(
        `Tệp "${file.name}" vượt quá 50MB. Vui lòng chọn tệp nhỏ hơn.`,
      );
      return;
    }

    setIsUploading((prev) => ({ ...prev, [qId]: true }));
    setUploadProgress((prev) => ({ ...prev, [qId]: 0 }));
    try {
      const presignRes = await fetch("/api/upload/presigned", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: `essay_${qId}_${Date.now()}_${file.name}`,
          fileType: file.type || "application/octet-stream",
          fileSize: file.size,
        }),
      });
      if (!presignRes.ok) throw new Error("Không tạo được link upload");
      const presignData = await presignRes.json();

      await axios.put(presignData.uploadUrl, file, {
        headers: { "Content-Type": file.type || "application/octet-stream" },
        onUploadProgress: (e) => {
          const total = e.total;
          if (total) {
            setUploadProgress((prev) => ({
              ...prev,
              [qId]: Math.round((e.loaded / total) * 100),
            }));
          }
        },
      });

      handleSelectAnswer(qId, presignData.fileUrl);
      toast.success("Tải tệp lên thành công");
    } catch (error: any) {
      const message =
        error?.response?.data || error?.message || "Lỗi tải tệp lên";
      console.error("[Essay Upload Error]", error);
      toast.error(`Lỗi tải tệp lên: ${message}`);
    } finally {
      setIsUploading((prev) => ({ ...prev, [qId]: false }));
      setUploadProgress((prev) => ({ ...prev, [qId]: 0 }));
    }
  };

  const removeFileUpload = (qId: string) => {
    handleSelectAnswer(qId, "");
  };

  if (loadingInitial) {
    return (
      <div className="flex h-dvh items-center justify-center">
        Đang khởi tạo bài thi...
      </div>
    );
  }

  return (
    // 1. Fix root: Chỉ dùng overflow-hidden để khóa scroll tổng, ép scroll ở từng panel
    <div className="flex h-dvh flex-col bg-[#E2EEFF] overflow-hidden relative z-[60] w-full max-w-full">
      {/* Hide Global Header on Test Page */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
        header { display: none !important; }
        /* Khoá cuộn cả trang khi làm bài: chỉ khung đề và phiếu trả lời được cuộn. Tránh trên điện thoại
           kéo hết phiếu trả lời thì trình duyệt cuộn luôn cả trang (đẩy mất thanh tiêu đề, lộ dải nền ở đáy)
           và tránh kéo-để-tải-lại vô tình giữa giờ làm bài. */
        html, body { overflow: hidden !important; overscroll-behavior: none !important; }
      `,
        }}
      />

      {/* 2. Thêm min-h-0 vào Main Split để flex flex-1 nhận diện đúng giới hạn chiều cao */}
      <div className="flex flex-col md:flex-row flex-1 relative min-h-0 w-full max-w-full">
        {/* Left/Top: PDF */}
        {/* 3. Dùng flex-[6] trên mobile và flex-1 trên PC, thêm min-h-0 và overflow-y-auto */}
        <div className="flex-[6] md:flex-1 min-h-0 w-full border-b md:border-b-0 md:border-r relative bg-[#E2EEFF] overflow-y-auto overscroll-contain custom-scrollbar">
          {test.pdfUrl ? (
            <div className="min-h-full w-full">
              <PDFViewer
                url={test.pdfUrl}
                noScroll
                flat
                renderLeft={
                  <div className="flex items-center gap-2 md:gap-4 min-w-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => router.back()}
                      className="h-8 w-8 md:h-9 md:w-9 rounded-lg hover:bg-white/20 shrink-0"
                    >
                      <ArrowLeft className="h-4 w-4 md:h-5 md:w-5 text-slate-600" />
                    </Button>
                    <div className="min-w-0">
                      <h1 className="font-black text-slate-900 leading-none truncate text-[11px] md:text-sm uppercase tracking-tight">
                        {lesson.title}
                      </h1>
                      <p className="hidden sm:block text-[9px] text-slate-400 mt-0.5 truncate font-bold uppercase tracking-widest">
                        {course.title}
                      </p>
                    </div>
                  </div>
                }
              />
            </div>
          ) : (
            <div className="flex items-center justify-center h-full">
              Đề thi chưa có file PDF.
            </div>
          )}
        </div>

        {/* Right/Bottom: Bubble Sheet */}
        {/* 4. Dùng flex-[4] trên mobile để chiếm 4 phần, bỏ h-auto, THÊM min-h-0 */}
        <div className="flex-[4] md:flex-none md:w-[350px] xl:w-[400px] min-h-0 w-full shrink-0 bg-white flex flex-col z-20 shadow-[-4px_0_12px_rgba(0,0,0,0.02)]">
          <div className="h-14 md:h-16 border-b border-slate-200 bg-white flex items-center justify-between px-3 md:px-4 font-black text-slate-800 shadow-sm shrink-0">
            <div className="flex flex-col min-w-0">
              <span className="uppercase tracking-widest text-[8px] md:text-[10px] text-slate-400">
                PHIẾU TRẢ LỜI
              </span>
              <span className="text-xs md:text-sm font-black text-blue-600 uppercase tracking-wider">
                Đang làm bài
              </span>
            </div>

            <Button
              onClick={handleInitiateSubmit}
              disabled={isSubmitting || Object.values(isUploading).some(Boolean)}
              className="gap-1.5 md:gap-2 bg-blue-600 hover:bg-blue-700 h-9 md:h-11 text-xs md:text-sm px-4 md:px-6 rounded-xl font-black uppercase tracking-widest shadow-lg shadow-blue-500/20 select-none touch-manipulation"
            >
              <Send className="h-3.5 md:h-4 w-3.5 md:h-4" />
              <span>{isSubmitting ? "..." : "Nộp bài"}</span>
            </Button>
          </div>

          {/* 5. Vùng chứa câu hỏi - chắc chắn sẽ cuộn được vì thẻ cha đã có flex-col và min-h-0 */}
          <div className="flex-1 pb-28 overflow-y-auto overscroll-contain p-2 md:p-4 space-y-4 md:space-y-6 custom-scrollbar w-full">
            {test.sections.map((section: any, sIdx: number) => (
              <div key={section.id} className="space-y-3">
                <h3 className="font-bold text-blue-800 border-b pb-2 uppercase tracking-wide text-[10px]">
                  {section.name}
                </h3>

                <div className="flex flex-col gap-2">
                  {/* ... CODE RENDER CÂU HỎI CỦA BẠN GIỮ NGUYÊN (map qua section.questions) ... */}
                  {section.questions.map((q: any, qIdx: number) => {
                    const val = answers[q.id] || "";
                    const isFlagged = flags[q.id] || false;
                    const qNumber = qIdx + 1;
                    const rawType = q?.type ?? "MULTIPLE_CHOICE";
                    const normalizedType =
                      typeof rawType === "string"
                        ? rawType.trim().toUpperCase()
                        : "MULTIPLE_CHOICE";
                    const isChoice =
                      normalizedType === "MULTIPLE_CHOICE" ||
                      normalizedType === "MCQ" ||
                      normalizedType === "MULTIPLE_CHOICE_SINGLE";
                    const isTrueFalse = normalizedType === "TRUE_FALSE";
                    const isShort = normalizedType === "SHORT_ANSWER";
                    const isEssay = normalizedType === "ESSAY";

                    return (
                      <div
                        key={q.id}
                        className={cn(
                          "flex flex-wrap items-center gap-2 p-2.5 border rounded-xl transition-all",
                          isFlagged
                            ? "bg-orange-50/50 border-orange-200"
                            : "bg-gray-50/50 hover:bg-white border-slate-100",
                        )}
                      >
                        {/* Giữ nguyên phần render UI câu hỏi bên trong block này */}
                        <div className="flex items-center gap-2 shrink-0 min-w-[65px]">
                          <button
                            onClick={() => handleToggleFlag(q.id)}
                            className={cn(
                              "p-1.5 rounded-lg transition-all",
                              isFlagged
                                ? "text-orange-500 bg-orange-100 shadow-sm"
                                : "text-slate-300 hover:text-slate-400 hover:bg-slate-100",
                            )}
                          >
                            <Flag
                              className={cn(
                                "w-3 h-3",
                                isFlagged && "fill-current",
                              )}
                            />
                          </button>
                          <div className="text-[12px] font-black text-slate-700">
                            C.{qNumber}
                          </div>
                        </div>

                        <div className="flex-1">
                          {isChoice && (
                            <div className="flex gap-1.5">
                              {["A", "B", "C", "D"].map((opt) => (
                                <button
                                  key={opt}
                                  onClick={() => handleToggleAnswer(q.id, opt)}
                                  className={cn(
                                    "w-8 h-8 rounded-lg border text-xs font-black transition-all select-none touch-manipulation",
                                    val === opt
                                      ? "bg-blue-600 text-white border-blue-600 shadow-md scale-105"
                                      : "bg-white text-slate-500 border-slate-200 hover:border-blue-400 hover:bg-blue-50/30",
                                  )}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          )}

                          {isTrueFalse && (
                            <div className="flex gap-1.5">
                              {[
                                { label: "Đúng", value: "T" },
                                { label: "Sai", value: "F" },
                              ].map((opt) => (
                                <button
                                  key={opt.value}
                                  onClick={() =>
                                    handleSelectAnswer(q.id, opt.value)
                                  }
                                  className={cn(
                                    "px-4 h-8 rounded-lg border text-xs font-black transition-all select-none touch-manipulation",
                                    val === opt.value
                                      ? "bg-blue-600 text-white border-blue-600 shadow-md scale-105"
                                      : "bg-white text-slate-500 border-slate-200 hover:border-blue-400 hover:bg-blue-50/30",
                                  )}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          )}

                          {isShort && (
                            <Input
                              value={val}
                              onChange={(e) =>
                                handleSelectAnswer(q.id, e.target.value)
                              }
                              placeholder="Nhập đáp án..."
                              className="h-10 text-sm bg-white border-slate-200 focus:ring-blue-500 rounded-xl"
                            />
                          )}

                          {isEssay && (
                            <div className="py-2 space-y-2">
                              <label className="flex items-center gap-2 cursor-pointer group">
                                <div
                                  className={cn(
                                    "h-10 flex-1 border-2 border-dashed border-blue-200 rounded-xl flex items-center justify-center gap-2 bg-blue-50/30 group-hover:bg-blue-50 group-hover:border-blue-400 transition-all",
                                    isUploading[q.id] &&
                                      "opacity-50 cursor-not-allowed",
                                  )}
                                >
                                  {isUploading[q.id] ? (
                                    <>
                                      <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                                      <div className="flex items-center gap-1.5">
                                        <div className="w-20 h-2 bg-blue-100 rounded-full overflow-hidden">
                                          <div
                                            className="h-full bg-blue-600 rounded-full transition-all duration-300"
                                            style={{
                                              width: `${uploadProgress[q.id] || 0}%`,
                                            }}
                                          />
                                        </div>
                                        <span className="text-[10px] font-black text-blue-600 tabular-nums">
                                          {uploadProgress[q.id] || 0}%
                                        </span>
                                      </div>
                                    </>
                                  ) : (
                                    <Upload className="w-4 h-4 text-blue-400 group-hover:text-blue-600 transition-colors" />
                                  )}
                                  <span className="text-xs font-black text-slate-500 group-hover:text-blue-700 uppercase tracking-tight">
                                    {isUploading[q.id]
                                      ? "Đang tải..."
                                      : "Tải tệp lên"}
                                  </span>
                                </div>
                                <input
                                  type="file"
                                  className="hidden"
                                  accept="image/*,application/pdf"
                                  onChange={(e) => handleFileUpload(e, q.id)}
                                  disabled={isUploading[q.id]}
                                />
                              </label>

                              {val && (
                                <div className="flex items-center gap-2 p-2.5 bg-blue-50/50 border border-blue-100 rounded-xl group animate-in fade-in slide-in-from-top-1">
                                  <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center shadow-sm border border-slate-100">
                                    {val.match(/\\.(jpg|jpeg|png|gif)$/i) ? (
                                      <span className="w-5 h-5 text-blue-500 font-bold text-[10px] flex items-center justify-center">IMG</span>
                                    ) : (
                                      <span className="w-5 h-5 text-blue-500 font-bold text-[10px] flex items-center justify-center">FILE</span>
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-[10px] font-black text-slate-700 uppercase tracking-tight">
                                      Đã tải lên
                                    </p>
                                    {val.startsWith("http://") ||
                                    val.startsWith("https://") ||
                                    val.startsWith("blob:") ? (
                                      <a
                                        href={val}
                                        target="_blank"
                                        className="text-[10px] font-black text-blue-600 uppercase hover:underline flex items-center gap-1"
                                      >
                                        Xem bài làm{" "}
                                      </a>
                                    ) : (
                                      <span className="text-[10px] font-black text-slate-600 uppercase">
                                        Đã tải lên
                                      </span>
                                    )}
                                  </div>
                                  <button
                                    onClick={() => removeFileUpload(q.id)}
                                    className="p-1.5 rounded-lg bg-blue-50 text-blue-500 opacity-0 group-hover:opacity-100 transition-all hover:bg-blue-100"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {normalizedType === "MULTIPLE_CHOICE_GROUP" && (
                            <div className="flex flex-col gap-2 w-full mt-2">
                              {[...(q.subQuestions || [])].sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0)).map((sq: any, sqIdx: number) => {
                                const subVal = val ? val[sq.id] : "";
                                const sqIsChoice = sq.type === "MULTIPLE_CHOICE";
                                const sqIsTrueFalse = sq.type === "TRUE_FALSE";
                                const sqIsShort = sq.type === "SHORT_ANSWER";

                                return (
                                  <div key={sq.id} className="flex items-center gap-2 bg-white p-2 rounded-xl border border-slate-200">
                                    <span className="text-xs font-bold text-slate-400 w-5 shrink-0 text-center">{sqIdx + 1}.</span>
                                    <div className="flex-1"></div>
                                    <div className="shrink-0 flex items-center justify-end min-w-[120px]">
                                      <div className="flex gap-1.5">
                                        {[
                                          { label: "Đúng", value: "T" },
                                          { label: "Sai", value: "F" },
                                        ].map((opt) => (
                                          <button
                                            key={opt.value}
                                            onClick={() => handleSelectSubAnswer(q.id, sq.id, opt.value)}
                                            className={cn(
                                              "w-10 h-8 rounded-lg border text-[10px] font-black transition-all",
                                              subVal === opt.value
                                                ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                                                : "bg-white text-slate-500 hover:border-blue-400 hover:bg-blue-50/30"
                                            )}
                                          >
                                            {opt.label}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {!isChoice && !isShort && !isEssay && normalizedType !== "MULTIPLE_CHOICE_GROUP" && (
                            <div className="text-xs text-slate-500 font-bold py-2">
                              Không xác định loại câu hỏi
                            </div>
                          )}
                        </div>
                        <AskQuestionButton questionId={q.id} label={`${test.sections.length > 1 && section.name ? `${section.name} · ` : ""}Câu ${qNumber} · ${test?.title || lesson?.title || "Đề"}`} status={aiMap} compact className="ml-auto" />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <AlertDialog open={showConfirmSubmit} onOpenChange={setShowConfirmSubmit}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Chưa hoàn thành tất cả câu hỏi</AlertDialogTitle>
            <AlertDialogDescription>
              Bạn mới làm {submitStats.answeredCount}/{submitStats.totalQuestions} câu. Bạn có chắc chắn muốn nộp bài?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSubmitting}>Hủy</AlertDialogCancel>
            <AlertDialogAction onClick={executeSubmit} disabled={isSubmitting}>
              {isSubmitting ? "Đang nộp..." : "Nộp bài"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
