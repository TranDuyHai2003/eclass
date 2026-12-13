"use client";

import { Component, useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { ASK_AI_EVENT, isMiniPlayerPage, isQuizTakingPage, PLAY_VIDEO_EVENT, type AskAiOpenDetail, type VideoCardData } from "./ask-ui";

// Ô hỏi (KaTeX, nén ảnh) và Mini-Player (trình phát video) chỉ tải khi học sinh thật sự mở — nút nổi nằm ở layout gốc
// nên nếu import thẳng thì MỌI trang đều phải tải hai gói này.
const AskAiPanel = dynamic(() => import("./AskAiPanel").then((m) => m.AskAiPanel), {
  ssr: false,
  // Mạng chậm: có ngay khung chờ ở đúng chỗ ô sẽ mở (nút nổi đã ẩn) để học sinh biết đã bấm được
  loading: () => (
    <div data-testid="ask-ai-loading" className="fixed z-[70] inset-x-0 bottom-0 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[440px] rounded-t-3xl sm:rounded-3xl bg-white border border-blue-100 shadow-2xl px-4 py-5 flex items-center gap-2 text-sm font-bold text-slate-600">
      <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Đang mở Hỏi AI…
    </div>
  ),
});
const MiniPlayer = dynamic(() => import("./MiniPlayer").then((m) => m.MiniPlayer), { ssr: false });

/**
 * Gói tải lười có thể không tải được (mất mạng, bản web vừa cập nhật nên tệp cũ không còn). Nút nổi nằm ở layout gốc —
 * không chặn ở đây thì lỗi làm hỏng CẢ TRANG học sinh đang làm bài. Chặn lại: bỏ phần đó đi và báo một dòng.
 */
class LazyBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("[ask-ai] không tải được thành phần:", error);
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Trang đứng riêng / trang quản trị → không có Trợ lý AI */
const HIDE_PREFIX = ["/world", "/games/", "/rewards", "/login", "/register", "/p/", "/admin", "/teacher", "/privacy"];

/**
 * Nút nổi "Hỏi AI" góc phải dưới (trang học sinh) + ô hỏi + Mini-Player. `enabled` do layout server tính (có khoá + admin bật).
 * AI tắt vẫn mở được ô từ nút "Xem thầy giảng" cạnh câu (đường tắt map, 0 đ) — chỉ ẩn nút nổi.
 * Trang làm đề: ẩn nút nổi (mỗi câu đã có nút riêng; nút nổi che phiếu trả lời trên điện thoại).
 */
export function AskAiFab({ enabled }: { enabled: boolean }) {
  const { data: session } = useSession();
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<AskAiOpenDetail | null>(null);
  // Thẻ video đầu tiên được bấm → lúc đó mới tải Mini-Player; khi đã tải xong Mini-Player tự nghe sự kiện.
  // Luôn giữ thẻ mới nhất: bấm thẻ thứ hai trong lúc gói còn đang tải thì Mini-Player mở đúng thẻ vừa bấm.
  const [firstCard, setFirstCard] = useState<VideoCardData | null>(null);
  // Tăng sau mỗi lần lỗi tải để ranh giới lỗi dựng lại từ đầu ở lần bấm sau
  const [attempt, setAttempt] = useState(0);
  const onMiniPage = isMiniPlayerPage(pathname);

  // Rời trang làm đề / kết quả → bỏ hẳn Mini-Player cùng thẻ đang giữ. Không bỏ thì khi quay lại (sau khi qua trang ẩn
  // nút nổi như /rewards, nơi Mini-Player bị gỡ) nó dựng lại với thẻ cũ và tự phát video đè lên bài đang làm.
  useEffect(() => {
    if (!onMiniPage) setFirstCard(null);
  }, [onMiniPage]);
  // Sang trang không có Trợ lý AI (game, tiệm quà, trang thầy…) → đóng ô hỏi, quay lại không tự bật lên
  const hidden = HIDE_PREFIX.some((p) => pathname.startsWith(p));
  useEffect(() => {
    if (!hidden) return;
    setOpen(false);
    setDetail(null);
  }, [hidden]);

  useEffect(() => {
    const onOpen = (e: Event) => {
      setDetail((e as CustomEvent<AskAiOpenDetail>).detail ?? {});
      setOpen(true);
    };
    const onPlay = (e: Event) => {
      const v = (e as CustomEvent<VideoCardData>).detail;
      if (v) setFirstCard(v);
    };
    window.addEventListener(ASK_AI_EVENT, onOpen);
    window.addEventListener(PLAY_VIDEO_EVENT, onPlay);
    return () => {
      window.removeEventListener(ASK_AI_EVENT, onOpen);
      window.removeEventListener(PLAY_VIDEO_EVENT, onPlay);
    };
  }, []);

  // Ô hỏi mở ở trang làm đề / kết quả → tải sẵn Mini-Player để bấm thẻ là phát ngay
  useEffect(() => {
    if (open && isMiniPlayerPage(pathname)) void import("./MiniPlayer");
  }, [open, pathname]);

  if (!session?.user?.id) return null;
  if (hidden) return null;
  const showFab = enabled && !open && !isQuizTakingPage(pathname);

  return (
    <>
      {firstCard && onMiniPage && (
        <LazyBoundary
          key={`mini-${attempt}`}
          onError={() => {
            setFirstCard(null);
            setAttempt((n) => n + 1);
            toast.error("Không mở được video — kiểm tra mạng rồi tải lại trang.");
          }}
        >
          <MiniPlayer initial={firstCard} />
        </LazyBoundary>
      )}
      {open && (
        <LazyBoundary
          key={`panel-${attempt}`}
          onError={() => {
            setOpen(false);
            setDetail(null);
            setAttempt((n) => n + 1);
            toast.error("Không mở được Hỏi AI — kiểm tra mạng rồi tải lại trang.");
          }}
        >
          <AskAiPanel
            key={detail?.questionId ?? "chat"}
            initial={detail}
            onClose={() => {
              setOpen(false);
              setDetail(null);
            }}
          />
        </LazyBoundary>
      )}
      {showFab && (
        <button
          type="button"
          onClick={() => {
            setDetail(null);
            setOpen(true);
          }}
          onPointerEnter={() => void import("./AskAiPanel")}
          data-testid="ask-ai-fab"
          aria-label="Hỏi AI: bài này thầy giảng ở đâu?"
          title="Hỏi AI: bài này thầy giảng ở đâu?"
          className="fixed z-[60] right-4 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] sm:right-6 sm:bottom-6 h-12 min-w-12 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xl shadow-blue-300/50 flex items-center justify-center gap-2 px-3 sm:pl-3.5 sm:pr-4 font-black text-sm hover:scale-105 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300"
        >
          <Sparkles className="w-5 h-5" />
          {/* Điện thoại: chỉ còn biểu tượng tròn 48 px để ít che nội dung */}
          <span className="hidden sm:inline">Hỏi AI</span>
        </button>
      )}
    </>
  );
}
