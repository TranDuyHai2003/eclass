"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Image as ImageIcon, Loader2, Send, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { compressImage } from "@/lib/compressImage";
import { MathText } from "@/components/world/ui/MathText";
import { VideoCard } from "./VideoCard";
import { isMiniPlayerPage, playInMiniPlayer, watchHref, type AskAiOpenDetail, type VideoCardData } from "./ask-ui";

type AskResponse = {
  logId: string;
  kind: "map" | "ai";
  guide: string | null;
  videos: VideoCardData[];
  problem: string | null;
  remaining: number;
  limit: number;
};
type Status = {
  enabled: boolean;
  limit: number;
  remaining: number;
  history: { id: string; inputText: string | null; answer: string | null; usedAi: boolean; createdAt: string; videos: VideoCardData[] }[];
};

/** Ô Hỏi AI: gõ đề / gửi ảnh → gợi ý hướng giải + thẻ video thầy giảng (PLAN mục 6.3) */
export function AskAiPanel({ onClose, initial }: { onClose: () => void; initial: AskAiOpenDetail | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const [text, setText] = useState(initial?.prefill ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "upload" | "ask">(null);
  const [result, setResult] = useState<AskResponse | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const question = initial?.questionId ?? null;

  const loadStatus = useCallback(async () => {
    try {
      const r = await fetch("/api/ai/ask", { cache: "no-store" });
      if (r.ok) setStatus((await r.json()) as Status);
    } catch {
      // mất mạng: vẫn cho gõ, lỗi sẽ hiện khi gửi
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    inputRef.current?.focus();
  }, [loadStatus]);

  // Mở từ nút cạnh câu: câu đã nối sẵn → hiện ngay thẻ video (0 đ), chưa nối → chờ học sinh gõ / gửi ảnh
  useEffect(() => {
    if (!question) return;
    let cancelled = false;
    (async () => {
      setBusy("ask");
      try {
        const r = await fetch("/api/ai/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "button", questionId: question }) });
        const data = (await r.json()) as AskResponse & { error?: string; code?: string };
        if (cancelled) return;
        if (r.ok) setResult(data);
        else if (data.code !== "INPUT") toast.error(data.error || "Không hỏi được.");
      } finally {
        if (!cancelled) setBusy(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [question]);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function uploadImage(f: File): Promise<string> {
    const small = await compressImage(f);
    const pre = await fetch("/api/upload/homework", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileName: small.name || "de-bai.jpg", fileType: small.type || "image/jpeg" }) });
    if (!pre.ok) throw new Error("Không tải được ảnh lên.");
    const { uploadUrl, publicUrl } = (await pre.json()) as { uploadUrl: string; publicUrl: string };
    const put = await fetch(uploadUrl, { method: "PUT", body: small, headers: { "Content-Type": small.type || "image/jpeg" } });
    if (!put.ok) throw new Error("Không tải được ảnh lên.");
    return publicUrl;
  }

  async function submit() {
    if (busy) return;
    const t = text.trim();
    if (!t && !file) {
      toast.error("Gõ đề bài hoặc chọn ảnh chụp đề.");
      return;
    }
    try {
      let imageUrl: string | undefined;
      if (file) {
        setBusy("upload");
        imageUrl = await uploadImage(file);
      }
      setBusy("ask");
      const r = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: question ? "button" : "chat", questionId: question ?? undefined, text: t || undefined, imageUrl, wantGuide: !!question }),
      });
      const data = (await r.json()) as AskResponse & { error?: string };
      if (!r.ok) {
        toast.error(data.error || "AI đang bận, thử lại sau.");
        return;
      }
      setResult(data);
      setStatus((s) => (s ? { ...s, remaining: data.remaining, limit: data.limit } : s));
      setFile(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Lỗi mạng.");
    } finally {
      setBusy(null);
    }
  }

  function play(v: VideoCardData, logId?: string) {
    if (logId) void fetch(`/api/ai/ask/${logId}/click`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ segmentId: v.segmentId }) }).catch(() => undefined);
    const href = watchHref(v);
    if (pathname === `/watch/${v.lessonId}`) {
      // Cùng URL (bấm lại thẻ cũ sau khi đã tua đi chỗ khác) → thêm ?n= để VideoPlayer tua lại
      const same = typeof window !== "undefined" && window.location.search.includes(`t=${v.startSec}`);
      router.replace(same ? `${href}&n=${Date.now()}` : href, { scroll: true });
    }
    else if (isMiniPlayerPage(pathname ?? "") && window.innerWidth >= 640) playInMiniPlayer(v); // điện thoại: Mini-Player quá nhỏ (YouTube cần ≥ 200×200)
    else router.push(href);
  }

  const guideLines = (result?.guide ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

  return (
    <div
      role="dialog"
      aria-label="Hỏi AI"
      data-testid="ask-ai-panel"
      className="fixed z-[70] inset-x-0 bottom-0 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[440px] max-h-[88vh] sm:max-h-[680px] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl shadow-blue-900/20 border border-blue-100 flex flex-col overflow-hidden"
    >
      <div className="flex items-center gap-2 px-4 py-3 border-b border-blue-50 bg-gradient-to-r from-blue-600 to-indigo-600 text-white">
        <Sparkles className="w-5 h-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="font-black text-sm leading-tight">Hỏi AI: bài này thầy giảng ở đâu?</div>
          <div className="text-[11px] font-semibold text-blue-100 truncate">
            {initial?.label ? initial.label : "AI chỉ gợi ý hướng và tìm video thầy đã giảng — lời giải chuẩn là của thầy."}
          </div>
        </div>
        {status && (
          <span className="text-[11px] font-bold bg-white/15 rounded-full px-2 py-1 shrink-0" title="Lượt hỏi AI còn lại hôm nay" data-testid="ai-remaining">
            {status.remaining}/{status.limit} lượt
          </span>
        )}
        <button type="button" onClick={onClose} aria-label="Đóng" className="p-1.5 rounded-full hover:bg-white/15 shrink-0">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-sm">
        {!result && !busy && (
          <div className="text-slate-600 text-[13px] leading-relaxed">
            <p className="font-bold text-slate-800">Gõ đề bài (công thức viết thường được) hoặc chụp ảnh đề.</p>
            <p className="mt-1">AI sẽ gợi ý hướng giải và chỉ đúng đoạn video thầy đã giảng dạng đó, bấm là phát đúng phút.</p>
          </div>
        )}
        {busy === "ask" && (
          <div className="space-y-2 animate-pulse" data-testid="ai-loading">
            <div className="h-3 rounded bg-slate-200 w-3/4" />
            <div className="h-3 rounded bg-slate-200 w-5/6" />
            <div className="h-14 rounded-2xl bg-slate-100" />
            <p className="text-xs text-slate-500 font-semibold">AI đang đọc đề và tìm trong video của thầy (5–15 giây)…</p>
          </div>
        )}
        {result && busy !== "ask" && (
          <div className="space-y-3" data-testid="ai-result">
            {result.problem && (
              <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1">AI đọc đề là</div>
                <MathText text={result.problem} className="text-slate-700" />
              </div>
            )}
            {result.kind === "map" && (
              <div className="text-[13px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-2xl px-3 py-2">
                Thầy đã nối sẵn câu này với đoạn video bên dưới. Muốn AI gợi ý hướng giải thì gõ thêm đề (hoặc chữ bất kỳ) rồi gửi.
              </div>
            )}
            {guideLines.length > 0 && (
              <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-amber-700 mb-1">Gợi ý hướng giải</div>
                <ul className="space-y-1 text-slate-800 leading-relaxed">
                  {guideLines.map((l, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-amber-500 shrink-0">•</span>
                      <MathText text={l} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {result.videos.length > 0 ? (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wide text-blue-700">Xem thầy giảng</div>
                {result.videos.map((v) => (
                  <VideoCard key={v.segmentId} video={v} onPlay={(x) => play(x, result.logId)} />
                ))}
              </div>
            ) : (
              result.kind === "ai" && <p className="text-xs text-slate-500">Chưa có đoạn video nào đúng dạng này trong các bài của bạn.</p>
            )}
          </div>
        )}
        {status && status.history.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowHistory((v) => !v)} className="text-xs font-bold text-slate-500 hover:text-blue-600">
              {showHistory ? "Ẩn" : "Xem"} {status.history.length} lượt hỏi gần đây
            </button>
            {showHistory && (
              <ul className="mt-2 space-y-2">
                {status.history.map((h) => (
                  <li key={h.id} className="rounded-xl bg-slate-50 p-2.5 space-y-1.5">
                    {h.inputText && <MathText text={h.inputText} className="text-xs text-slate-700 line-clamp-2" />}
                    {h.videos.map((v) => (
                      <VideoCard key={v.segmentId} video={v} onPlay={(x) => play(x, h.id)} compact />
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {status && !status.enabled ? (
        <div className="border-t border-blue-50 p-3 text-xs font-semibold text-slate-500 bg-slate-50" data-testid="ai-disabled">
          Trợ lý AI đang tắt — chỉ xem được đoạn video thầy đã nối sẵn với câu hỏi.
        </div>
      ) : (
      <div className="border-t border-blue-50 p-3 space-y-2 bg-white">
        {preview && (
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Ảnh đề bài" className="h-14 w-14 object-cover rounded-xl border" />
            <span className="text-xs text-slate-600 truncate flex-1">{file?.name}</span>
            <button type="button" onClick={() => setFile(null)} className="text-xs font-bold text-red-500">
              Bỏ ảnh
            </button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setFile(f);
              e.target.value = "";
            }}
          />
          <button type="button" onClick={() => fileRef.current?.click()} aria-label="Gửi ảnh đề bài" className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center">
            <ImageIcon className="w-5 h-5" />
          </button>
          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={2}
            maxLength={2000}
            placeholder="Gõ đề bài, vd: Xét tính đơn điệu của hàm số y = x^3 - 3x^2 + 2"
            data-testid="ai-input"
            className="flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!!busy}
            aria-label="Gửi"
            data-testid="ai-send"
            className="h-10 w-10 shrink-0 rounded-xl bg-blue-600 text-white flex items-center justify-center disabled:opacity-50 hover:bg-blue-700"
          >
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
          </button>
        </div>
      </div>
      )}
    </div>
  );
}
