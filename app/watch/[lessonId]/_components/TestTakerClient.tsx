"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { ArrowLeft, Flag, Upload, X, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
// Server Actions đã được thay bằng fetch API routes để tránh lỗi khi deploy mới
// (Server Action IDs thay đổi sau mỗi deploy, API route URLs thì không)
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
import { analyzePdfCached } from "@/lib/pdf-analysis-client";
import { buildAutoAnchors, type AnchorItem } from "@/lib/pdf-question-anchors";
import { SceneTone, SheetScene } from "@/components/quiz/SheetScene";
import { isAnswered, isContinuous, kindOf, missingParts, partTitle } from "@/lib/answer-sheet";
import css from "@/components/quiz/AnswerSheet.module.css";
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

type SheetQuestion = TakerTest["sections"][number]["questions"][number];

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
  // Câu nào đã nối video / AI bật → nút "Xem anh giảng" / "Anh Đức hỗ trợ" cạnh câu (PLAN ai-tim-bai mục 6.2)
  const aiMap = useQuestionMap(test?.id, true);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<Date | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  // Chưa lấy được lượt làm bài thì không cho làm: đáp án không lưu được, làm xong cũng không nộp được
  const [loadError, setLoadError] = useState<string | null>(null);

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
          // Hết phiên: thử lại sẽ sang trang đăng nhập. Các câu báo lỗi kỹ thuật bằng tiếng Anh thì không đưa ra cho em
          setLoadError(res?.error === "Unauthorized" ? "Em cần đăng nhập lại để làm bài." : /^[\x00-\x7F]*$/.test(res?.error ?? "") ? "Chưa mở được bài này." : res.error);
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
        setLoadError("Mạng đang yếu, chưa mở được bài.");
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

    // Còn câu trống hoặc câu đúng sai mới làm một nửa → chỉ rõ từng câu trước khi nộp
    if (test.sections.some((s) => s.questions.some((q) => !isAnswered(q, answers[q.id])))) {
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

      const res = await httpRes.json().catch(() => ({}));

      // Máy chủ báo hết phiên bằng mã 200 kèm error "Unauthorized" (actions/test.ts)
      if (httpRes.status === 401 || res.error === "Unauthorized") {
        toast.error(
          "Phiên đăng nhập đã hết hạn. Đáp án đã được lưu tự động. Trang sẽ tải lại để tiếp tục...",
          { duration: 4000 }
        );
        setTimeout(() => window.location.reload(), 3000);
        return;
      }

      if (!httpRes.ok) {
        throw new Error(res.error || `Lỗi máy chủ (${httpRes.status})`);
      }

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
      // Mỗi trình duyệt báo một kiểu: Chrome "Failed to fetch", Safari (iPhone) "Load failed"; đều là TypeError
      const isNetworkError = e instanceof TypeError;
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

  const handleSelectSubAnswer = (qId: string, subQId: string, value: string) => {
    setAnswers((prev) => {
      const current = prev[qId] || {};
      return { ...prev, [qId]: { ...current, [subQId]: value } };
    });
  };

  /** Bấm lại ô đang chọn KHÔNG xoá (dễ mất đáp án khi bấm đúp) → muốn bỏ thì dùng nút này. Ý con để chuỗi rỗng để nháp trên máy chủ cũng xoá theo. */
  const clearAnswer = (q: SheetQuestion) =>
    setAnswers((prev) => ({ ...prev, [q.id]: kindOf(q) === "group" ? Object.fromEntries(q.subQuestions.map((s) => [s.id, ""])) : "" }));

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

  // ---- Hiển thị ----
  const sections = test.sections;
  const [tab, setTab] = useState(0); // phần đang nhìn thấy trên phiếu
  const [current, setCurrent] = useState<string | null>(null); // câu đang làm
  const [paperClosed, setPaperClosed] = useState(false); // máy tính: cất đề, phiếu rộng hết màn
  const [paperOpen, setPaperOpen] = useState(false); // điện thoại: đang mở đề phủ lên phiếu
  const [anchors, setAnchors] = useState<Record<string, AnchorItem>>({});
  const [paperTarget, setPaperTarget] = useState<{ page: number; yPct: number; key: string } | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  /** Số câu ghi trên đề: liền mạch 1..45 hoặc đánh lại từ 1 ở mỗi phần, tuỳ file PDF */
  const numbers = useMemo(() => {
    const through = isContinuous(sections, Object.fromEntries(Object.entries(anchors).map(([id, a]) => [id, a.label])));
    const out: Record<string, number> = {};
    let n = 0;
    for (const s of sections) {
      if (!through) n = 0;
      for (const q of s.questions) out[q.id] = ++n;
    }
    return out;
  }, [sections, anchors]);
  const parts = useMemo(() => sections.map((s, i) => partTitle(s.name, i, s.questions)), [sections]);

  const onPaperLoaded = useCallback(
    async (pdf: PDFDocumentProxy) => {
      try {
        setAnchors(buildAutoAnchors(await analyzePdfCached(pdf), sections.map((s) => s.questions.map((q) => q.id)), test.pdfUrl ?? "").items);
      } catch (e) {
        console.error("[Phiếu trả lời] Không dò được vị trí câu trong đề", e); // vẫn làm bài bình thường, chỉ không nhảy tới câu trong đề
      }
    },
    [sections, test.pdfUrl],
  );

  const showInPaper = useCallback(
    (qId: string) => {
      const at = anchors[qId];
      if (at) setPaperTarget({ page: at.page, yPct: Math.max(0, at.y - 0.5), key: `${qId}-${Date.now()}` });
    },
    [anchors],
  );
  const scrollToQuestion = useCallback((qId: string) => {
    const sheet = sheetRef.current;
    const row = document.getElementById(`cau-${qId}`);
    if (!sheet || !row) return;
    sheet.scrollTop += row.getBoundingClientRect().top - sheet.getBoundingClientRect().top - (headRef.current?.offsetHeight ?? 0) - 12;
  }, []);
  const goTo = (qId: string) => {
    setCurrent(qId);
    setShowConfirmSubmit(false);
    setPaperOpen(false);
    showInPaper(qId);
    // chờ hộp nộp bài / tờ đề đóng xong rồi mới cuộn
    requestAnimationFrame(() => requestAnimationFrame(() => scrollToQuestion(qId)));
  };

  const updateTab = useCallback(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const line = sheet.getBoundingClientRect().top + (headRef.current?.offsetHeight ?? 0) + 60;
    const els = [...sheet.querySelectorAll<HTMLElement>("[data-part]")];
    let k = 0;
    els.forEach((el, i) => {
      if (el.getBoundingClientRect().top <= line) k = i;
    });
    // Cuộn hết mà phần cuối quá ngắn để lên tới đầu
    if (sheet.scrollTop > 0 && sheet.scrollTop + sheet.clientHeight >= sheet.scrollHeight - 2) k = els.length - 1;
    setTab(Math.max(0, k));
  }, []);

  // Dãy số câu tự trượt tới câu đang làm
  useEffect(() => {
    const strip = stripRef.current;
    const el = strip?.querySelector<HTMLElement>("[aria-current]");
    if (strip && el) strip.scrollLeft = el.offsetLeft - strip.clientWidth / 2;
  }, [current, tab]);

  // Mini-Player mở (nút "Xem anh giảng") → cuộn lại để câu đang làm không bị khuất
  useEffect(() => {
    if (!current) return;
    const onResize = () => scrollToQuestion(current);
    window.addEventListener("tdk:mini-player-open", onResize);
    return () => window.removeEventListener("tdk:mini-player-open", onResize);
  }, [current, scrollToQuestion]);

  if (loadingInitial) {
    return <div className="flex h-dvh items-center justify-center">Đang mở bài...</div>;
  }
  if (loadError) {
    return (
      <div className="flex h-dvh items-center justify-center px-5" role="alert" data-testid="taker-load-error">
        <div className="w-full max-w-sm rounded-3xl border-2 border-b-[5px] border-[#DCD5F6] bg-white p-6 text-center text-[#17234B]">
          <p className="text-lg font-extrabold">{loadError}</p>
          <button type="button" onClick={() => window.location.reload()} className="btn-3d btn-3d-blue mt-5 h-12 w-full text-base">Thử lại</button>
          <button type="button" onClick={() => router.back()} className="mt-2 h-11 w-full text-sm font-bold text-[#4C587E]">Quay lại</button>
        </div>
      </div>
    );
  }

  const uploading = Object.values(isUploading).some(Boolean);
  const isDone = (q: SheetQuestion) => isAnswered(q, answers[q.id]);
  const all = sections.flatMap((s) => s.questions);
  const left = all.filter((q) => !isDone(q));
  const flagged = all.filter((q) => flags[q.id]);

  const numberButton = (q: SheetQuestion) => {
    const done = isDone(q);
    const half = !done && missingParts(q, answers[q.id]).length > 0;
    return (
      <button
        key={q.id}
        type="button"
        onClick={() => goTo(q.id)}
        aria-current={q.id === current || undefined}
        aria-label={`Câu ${numbers[q.id]}, ${done ? "đã làm" : half ? "làm dở" : "chưa làm"}${flags[q.id] ? ", có cờ" : ""}`}
        className={cn(css.num, done && css.numDone, half && css.numHalf, flags[q.id] && css.numFlag)}
      >
        {numbers[q.id]}
      </button>
    );
  };

  const option = (q: SheetQuestion, label: string, on: boolean, pick: () => void, name: string) => (
    <button
      key={label}
      type="button"
      aria-pressed={on}
      aria-label={`${name}, ${label}`}
      onClick={() => {
        setCurrent(q.id);
        pick();
      }}
      className={cn(css.opt, on && css.on)}
    >
      {label}
    </button>
  );

  const answerField = (q: SheetQuestion) => {
    const val = answers[q.id];
    const name = `Câu ${numbers[q.id]}`;
    const kind = kindOf(q);
    if (kind === "choice")
      return (
        <div className={css.abcd} role="group" aria-label={name}>
          {["A", "B", "C", "D"].map((o) => option(q, o, val === o, () => handleSelectAnswer(q.id, o), name))}
        </div>
      );
    if (kind === "trueFalse")
      return (
        <div className={css.pair} role="group" aria-label={name}>
          {option(q, "Đúng", val === "T", () => handleSelectAnswer(q.id, "T"), name)}
          {option(q, "Sai", val === "F", () => handleSelectAnswer(q.id, "F"), name)}
        </div>
      );
    if (kind === "group")
      return (
        <div className={css.rows}>
          {q.subQuestions.map((sq, i) => {
            const letter = String.fromCharCode(97 + i);
            const sub = val && typeof val === "object" ? val[sq.id] : "";
            return (
              <div key={sq.id} role="group" aria-label={`${name} ý ${letter}`} className={css.row}>
                <em>{letter}</em>
                <div className={css.pair}>
                  {option(q, "Đúng", sub === "T", () => handleSelectSubAnswer(q.id, sq.id, "T"), `${name} ý ${letter}`)}
                  {option(q, "Sai", sub === "F", () => handleSelectSubAnswer(q.id, sq.id, "F"), `${name} ý ${letter}`)}
                </div>
              </div>
            );
          })}
        </div>
      );
    if (kind === "short")
      return (
        <input
          value={typeof val === "string" ? val : ""}
          onChange={(e) => handleSelectAnswer(q.id, e.target.value)}
          onFocus={() => setCurrent(q.id)}
          autoComplete="off"
          placeholder="Nhập đáp số"
          aria-label={`Đáp số ${name}`}
          className={cn(css.short, isDone(q) && css.shortDone)}
        />
      );
    if (kind === "essay")
      return (
        <div className={css.essay}>
          <label className={cn(css.upload, isUploading[q.id] && css.busy)}>
            {isUploading[q.id] ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
            {isUploading[q.id] ? `Đang tải ${uploadProgress[q.id] || 0}%` : val ? "Đổi tệp khác" : "Tải ảnh bài làm lên"}
            <input type="file" className="sr-only" accept="image/*,application/pdf" onChange={(e) => handleFileUpload(e, q.id)} disabled={isUploading[q.id]} />
          </label>
          {typeof val === "string" && val && (
            <div className={css.file}>
              {/^(https?:\/\/|blob:)/.test(val) ? (
                <a href={val} target="_blank" rel="noreferrer">
                  Xem bài đã tải
                </a>
              ) : (
                <span>Đã tải lên</span>
              )}
              <button type="button" onClick={() => removeFileUpload(q.id)} aria-label={`Bỏ tệp ${name}`}>
                <X className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>
      );
    return <p className={css.unknown}>Không xác định loại câu hỏi</p>;
  };

  const submitButton = (
    <button type="button" className={css.submit} onClick={handleInitiateSubmit} disabled={isSubmitting || uploading}>
      {isSubmitting ? "Đang nộp..." : "Nộp bài"}
    </button>
  );
  const backButton = (
    <button type="button" className={css.back} onClick={() => router.back()} aria-label="Quay lại">
      <ArrowLeft className="w-5 h-5" />
    </button>
  );

  return (
    <div className={cn(css.app, paperClosed && css.wide, paperOpen && css.paperOpen)} data-testid="answer-sheet">
      {/* Ẩn thanh đầu trang của web; khoá cuộn cả trang: chỉ khung đề và phiếu được cuộn (trên điện thoại kéo hết phiếu
          thì trình duyệt cuộn luôn cả trang hoặc kéo-để-tải-lại giữa giờ làm bài) */}
      <style
        dangerouslySetInnerHTML={{
          __html: `header { display: none !important; } html, body { overflow: hidden !important; overscroll-behavior: none !important; }`,
        }}
      />

      <SceneTone />
      <div className={css.paper}>
        {test.pdfUrl ? (
          <PDFViewer
            url={test.pdfUrl}
            flat
            onDocumentLoad={onPaperLoaded}
            scrollTarget={paperTarget}
            highlightTarget={false}
            renderLeft={
              <div className={css.paperHead}>
                {backButton}
                <div>
                  <h1>{lesson.title}</h1>
                  <p>{course.title}</p>
                </div>
                <button type="button" className={css.soft} onClick={() => setPaperClosed(true)}>
                  Cất đề
                </button>
              </div>
            }
          />
        ) : (
          <div className="flex h-full items-center justify-center">Đề thi chưa có file PDF.</div>
        )}
      </div>

      <div ref={sheetRef} className={css.sheet} onScroll={updateTab}>
        <div ref={headRef} className={css.head}>
          <div className={css.bar}>
            <span className={css.barBack}>{backButton}</span>
            <nav className={css.parts} aria-label="Các phần của đề">
              {sections.map((s, i) => {
                const done = s.questions.filter(isDone).length;
                return (
                  <button
                    key={s.id}
                    type="button"
                    title={parts[i].title}
                    aria-label={`${parts[i].short}: ${parts[i].title}, đã làm ${done} trên ${s.questions.length} câu`}
                    className={cn(css.part, i === tab && css.partOn)}
                    onClick={() => {
                      const first = s.questions[0];
                      if (first) goTo(first.id);
                      requestAnimationFrame(() =>
                        requestAnimationFrame(() => {
                          const el = sheetRef.current?.querySelectorAll<HTMLElement>("[data-part]")[i];
                          if (el && sheetRef.current) sheetRef.current.scrollTop = el.offsetTop - (headRef.current?.offsetHeight ?? 0);
                        }),
                      );
                    }}
                  >
                    <b>{parts[i].short}</b> <span>{`${done}/${s.questions.length}`}</span>
                    <i>
                      <i style={{ width: `${(100 * done) / Math.max(1, s.questions.length)}%` }} />
                    </i>
                  </button>
                );
              })}
            </nav>
            <button type="button" className={cn(css.soft, css.openPaper)} onClick={() => setPaperClosed(false)}>
              Mở đề
            </button>
            <span className={css.barSubmit}>{submitButton}</span>
          </div>
          <div ref={stripRef} className={css.strip}>
            {sections[tab]?.questions.map(numberButton)}
          </div>
        </div>

        {sections.map((s, i) => (
          <section key={s.id} data-part>
            <div className={css.scene}>
              <SheetScene index={i} progress={s.questions.filter(isDone).length / Math.max(1, s.questions.length)} />
              <div>
                <span>{parts[i].short}</span>
                <h2>{parts[i].title}</h2>
              </div>
            </div>
            <div className={css.list}>
              {s.questions.map((q) => {
                const n = numbers[q.id];
                const miss = missingParts(q, answers[q.id]);
                const started = isDone(q) || miss.length > 0;
                const active = q.id === current;
                return (
                  <div key={q.id} id={`cau-${q.id}`} className={cn(css.q, active && css.active)}>
                    <div className={css.label}>
                      <button
                        type="button"
                        className={css.name}
                        title={`Tìm câu ${n} trong đề`}
                        onClick={() => {
                          setCurrent(q.id);
                          showInPaper(q.id);
                        }}
                      >
                        Câu {n}
                      </button>
                      <button type="button" className={cn(css.flag, flags[q.id] && css.flagOn)} aria-pressed={!!flags[q.id]} aria-label={`Gắn cờ câu ${n}`} onClick={() => handleToggleFlag(q.id)}>
                        <Flag />
                      </button>
                      {miss.length > 0 && <span className={css.miss}>Còn ý {miss.join(", ")}</span>}
                      {active && started && kindOf(q) !== "essay" && (
                        <button type="button" className={css.clear} onClick={() => clearAnswer(q)}>
                          Xoá chọn
                        </button>
                      )}
                    </div>
                    <div className={css.field}>{answerField(q)}</div>
                    <AskQuestionButton
                      questionId={q.id}
                      label={`${sections.length > 1 ? `${parts[i].short} · ` : ""}Câu ${n} · ${test.title || lesson.title || "Đề"}`}
                      status={aiMap}
                      onOpen={() => {
                        setCurrent(q.id);
                        showInPaper(q.id);
                      }}
                      className={css.ask}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        <div className={css.end}>
          <p>
            <b>{left.length ? `Đã làm ${all.length - left.length} câu, còn ${left.length} câu` : `Đủ ${all.length} câu rồi, nộp bài thôi`}</b>
            {flagged.length > 0 && "Xem lại câu có gắn cờ trước khi nộp."}
          </p>
          <span className={css.endSubmit}>{submitButton}</span>
        </div>
      </div>

      <div className={css.dock}>
        <button
          type="button"
          className={css.soft}
          onClick={() => {
            if (!paperOpen && current) showInPaper(current);
            setPaperOpen(!paperOpen);
          }}
        >
          {paperOpen ? "Điền đáp án" : "Xem đề"}
        </button>
        {submitButton}
      </div>

      <AlertDialog open={showConfirmSubmit} onOpenChange={setShowConfirmSubmit}>
        <AlertDialogContent className={`${css.dialog} max-h-[90dvh] overflow-y-auto rounded-3xl sm:max-w-xl`}>
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle className="text-xl font-extrabold">Còn {left.length} câu chưa xong</AlertDialogTitle>
            <AlertDialogDescription>Bấm vào số câu để quay lại làm.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className={css.leftList}>
            {sections.map((s, i) => {
              const rest = s.questions.filter((q) => !isDone(q));
              return rest.length ? (
                <div key={s.id}>
                  <h4>
                    {parts[i].short}: {parts[i].title}
                  </h4>
                  <div>{rest.map(numberButton)}</div>
                </div>
              ) : null;
            })}
            {flagged.some(isDone) && (
              <div>
                <h4>Đã làm nhưng có gắn cờ</h4>
                <div>{flagged.filter(isDone).map(numberButton)}</div>
              </div>
            )}
          </div>
          <AlertDialogFooter className={css.dialogFoot}>
            <AlertDialogAction className={css.soft} onClick={executeSubmit} disabled={isSubmitting}>
              Vẫn nộp
            </AlertDialogAction>
            <AlertDialogCancel className={css.submit} disabled={isSubmitting}>
              Làm tiếp
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
