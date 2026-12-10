"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Sparkles } from "lucide-react";
import { AskAiPanel } from "./AskAiPanel";
import { MiniPlayer } from "./MiniPlayer";
import { ASK_AI_EVENT, type AskAiOpenDetail } from "./ask-ui";

/** Trang đứng riêng / không phải trang học → không hiện nút Hỏi AI */
const HIDE_PREFIX = ["/world", "/rewards", "/login", "/register", "/p/", "/admin", "/privacy"];

/**
 * Nút nổi "Hỏi AI" góc phải dưới (mọi trang học sinh) + ô hỏi + Mini-Player. `enabled` do layout server tính (có khoá + admin bật).
 * AI tắt vẫn mở được ô từ nút "Xem thầy giảng" cạnh câu (đường tắt map, 0 đ) — chỉ ẩn nút nổi.
 */
export function AskAiFab({ enabled }: { enabled: boolean }) {
  const { data: session } = useSession();
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<AskAiOpenDetail | null>(null);

  useEffect(() => {
    const onOpen = (e: Event) => {
      setDetail((e as CustomEvent<AskAiOpenDetail>).detail ?? {});
      setOpen(true);
    };
    window.addEventListener(ASK_AI_EVENT, onOpen);
    return () => window.removeEventListener(ASK_AI_EVENT, onOpen);
  }, []);

  if (!session?.user?.id) return null;
  if (HIDE_PREFIX.some((p) => pathname.startsWith(p))) return null;

  return (
    <>
      <MiniPlayer />
      {open ? (
        <AskAiPanel
          key={detail?.questionId ?? "chat"}
          initial={detail}
          onClose={() => {
            setOpen(false);
            setDetail(null);
          }}
        />
      ) : enabled && (
        <button
          type="button"
          onClick={() => {
            setDetail(null);
            setOpen(true);
          }}
          data-testid="ask-ai-fab"
          aria-label="Hỏi AI"
          className="fixed z-[60] bottom-5 right-4 sm:bottom-6 sm:right-6 h-12 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xl shadow-blue-300/50 flex items-center gap-2 pl-3.5 pr-4 font-black text-sm hover:scale-105 active:scale-95 transition-transform"
        >
          <Sparkles className="w-5 h-5" />
          <span>Hỏi AI</span>
        </button>
      )}
    </>
  );
}
