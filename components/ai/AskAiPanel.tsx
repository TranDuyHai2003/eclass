"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { History, Image as ImageIcon, Lightbulb, Loader2, Send, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { compressImage } from "@/lib/compressImage";
import { convertHeicFile, isHeicFile } from "@/lib/heic";
import { cn } from "@/lib/utils";
import { MathText } from "@/components/ui/MathText";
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
type HistoryItem = { id: string; inputText: string | null; answer: string | null; usedAi: boolean; createdAt: string; videos: VideoCardData[] };
type Status = { enabled: boolean; limit: number; remaining: number; history: HistoryItem[] };
/** Kết quả đang hiện: lượt vừa hỏi, hoặc một lượt cũ mở lại từ lịch sử (`at`) */
type Shown = AskResponse & { at?: string };

const MAX_PICK_BYTES = 20 * 1024 * 1024; // ảnh gốc từ máy ảnh điện thoại; sẽ nén trước khi tải lên
/** Máy chủ chỉ đọc ba loại này (lib/ai/ask.ts) → chặn ngay khi chọn, không để tải lên xong mới báo */
const IMAGE_TYPES = /^image\/(jpeg|png|webp)$/;
/** Ảnh câu cắt từ đề đã đúng cỡ (rộng 1100 px) — dưới mức này thì gửi thẳng; nén lại (cạnh dài 1600 px) làm câu dài mờ chữ */
const KEEP_AUTO_IMAGE_BYTES = 1.5 * 1024 * 1024;
const hhmm = (iso: string) => new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
const isPhone = () => typeof window !== "undefined" && window.innerWidth < 640;

/** Ô Hỏi AI: gõ đề / gửi ảnh → gợi ý hướng giải + thẻ video thầy giảng (PLAN mục 6.3) */
export function AskAiPanel({ onClose, initial }: { onClose: () => void; initial: AskAiOpenDetail | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const question = initial?.questionId ?? null;
  // Qua ref: bấm lại nút của CÙNG câu khi ô đang mở tạo `getImage` mới — không được vì thế mà tra cứu lại (ghi đè gợi
  // ý vừa trả lượt, gỡ khoá nút Gửi giữa chừng, đính lại ảnh học sinh vừa bỏ)
  const getImageRef = useRef(initial?.getImage);
  useEffect(() => {
    getImageRef.current = initial?.getImage;
  });
  /** Lượt tra cứu ban đầu không chạy được (đang kiểm tra, mất mạng…) → hiện lý do thay cho "thầy chưa nối video" */
  const [notice, setNotice] = useState<string | null>(null);
  const [text, setText] = useState(initial?.prefill ?? "");
  const [file, setFile] = useState<File | null>(null);
  /** Ghi chú cạnh ảnh đính kèm, vd "Ảnh câu này cắt từ đề" */
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "lookup" | "upload" | "ask">(question ? "lookup" : null);
  const [result, setResult] = useState<Shown | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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
    // Chỉ tự đặt con trỏ khi mở ô hỏi tự do trên máy có chuột — trên điện thoại bàn phím bật lên che mất nửa màn hình
    if (!question && window.matchMedia?.("(pointer: fine)").matches) inputRef.current?.focus();
  }, [loadStatus, question]);

  // Esc đóng ô — trừ khi một hộp thoại / bảng trượt khác đang mở (Esc là của nó) hoặc đang gửi (đóng là mất kết quả)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (busy === "upload" || busy === "ask") return;
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  const attachReady = useCallback((f: File, note: string | null) => {
    if (!IMAGE_TYPES.test(f.type)) {
      toast.error("Chỉ gửi được ảnh JPG, PNG, WEBP hoặc HEIC.");
      return;
    }
    if (f.size > MAX_PICK_BYTES) {
      toast.error("Ảnh quá lớn (tối đa 20 MB).");
      return;
    }
    setFile(f);
    setFileNote(note);
  }, []);

  // Ảnh HEIC (iPhone, một số máy Android): đổi sang JPG ngay trên máy rồi mới đính kèm — xem trước + gửi AI như ảnh thường
  const attach = useCallback(
    (f: File, note: string | null = null) => {
      if (!isHeicFile(f)) return attachReady(f, note);
      if (f.size > MAX_PICK_BYTES) {
        toast.error("Ảnh quá lớn (tối đa 20 MB).");
        return;
      }
      const id = toast.loading("Đang chuyển ảnh HEIC sang JPG…");
      convertHeicFile(f).then((jpg) => {
        toast.dismiss(id);
        if (jpg === f) toast.error("Không đọc được ảnh HEIC — chụp lại hoặc chọn ảnh JPG / PNG.");
        else attachReady(jpg, note);
      });
    },
    [attachReady],
  );

  // Mở từ nút cạnh câu: câu đã nối sẵn → hiện ngay thẻ video (0 đ); chưa nối → đính kèm sẵn ảnh câu cắt từ đề (nếu
  // trang có) để học sinh chỉ việc bấm Gửi, không thì chờ học sinh gõ / chụp
  useEffect(() => {
    if (!question) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch("/api/ai/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "button", questionId: question }) });
        const data = (await r.json()) as AskResponse & { error?: string; code?: string };
        if (cancelled) return;
        if (r.ok) setResult(data);
        else if (data.code !== "INPUT") setNotice(data.error || "Không tra được video của câu này.");
        else if (getImageRef.current) {
          const blob = await getImageRef.current().catch(() => null);
          if (blob && !cancelled) attach(new File([blob], "cau-hoi.jpg", { type: blob.type || "image/jpeg" }), "Ảnh câu này cắt từ đề");
        }
      } catch {
        if (!cancelled) setNotice("Mất mạng — chưa tra được video của câu này. Kiểm tra mạng rồi mở lại.");
      } finally {
        if (!cancelled) setBusy(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [question, attach]);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function uploadImage(f: File, keep: boolean): Promise<string> {
    const small = keep && f.size <= KEEP_AUTO_IMAGE_BYTES ? f : await compressImage(f);
    const pre = await fetch("/api/upload/homework", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileName: small.name || "de-bai.jpg", fileType: small.type || "image/jpeg" }) });
    if (!pre.ok) throw new Error("Không tải được ảnh lên.");
    const { uploadUrl, publicUrl } = (await pre.json()) as { uploadUrl: string; publicUrl: string };
    const put = await fetch(uploadUrl, { method: "PUT", body: small, headers: { "Content-Type": small.type || "image/jpeg" } });
    if (!put.ok) throw new Error("Không tải được ảnh lên.");
    return publicUrl;
  }

  /** `guide`: bấm "Gợi ý hướng giải" ở câu đã nối — không cần gõ gì, AI dựa vào ví dụ thầy giảng trong đoạn đã nối */
  async function submit(opts: { guide?: boolean } = {}) {
    if (busy) return;
    const t = text.trim();
    if (!t && !file && !opts.guide) {
      toast.error("Gõ đề bài hoặc chọn ảnh chụp đề.");
      inputRef.current?.focus();
      return;
    }
    try {
      let imageUrl: string | undefined;
      if (file) {
        setBusy("upload");
        imageUrl = await uploadImage(file, fileNote !== null);
      }
      setBusy("ask");
      const r = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: question ? "button" : "chat", questionId: question ?? undefined, text: t || undefined, imageUrl, wantGuide: !!question }),
      });
      const data = (await r.json()) as AskResponse & { error?: string; code?: string };
      if (!r.ok) {
        toast.error(data.error || "AI đang bận, thử lại sau.");
        if (data.code === "QUOTA") setStatus((s) => (s ? { ...s, remaining: 0 } : s));
        return;
      }
      setResult(data);
      setShowHistory(false);
      setStatus((s) => (s ? { ...s, remaining: data.remaining, limit: data.limit } : s));
      setFile(null);
      setFileNote(null);
      void loadStatus(); // cập nhật lịch sử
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
      const same = window.location.search.includes(`t=${v.startSec}`);
      router.replace(same ? `${href}&n=${Date.now()}` : href, { scroll: true });
      if (isPhone()) onClose(); // điện thoại: ô hỏi che video → đóng để xem
    } else if (isMiniPlayerPage(pathname ?? "")) {
      // Đang làm đề / xem kết quả: phát ngay trong trang, không rời bài. Điện thoại: đóng ô hỏi để thấy video + bài làm
      playInMiniPlayer(v);
      if (isPhone()) onClose();
    } else router.push(href);
  }

  const guideLines = (result?.guide ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const aiOn = !!status?.enabled;
  const noQuota = aiOn && (status?.remaining ?? 1) <= 0;
  const canAttach = aiOn && !noQuota;
  const history = status?.history ?? [];

  return (
    <div
      role="dialog"
      aria-label="Anh Đức hỗ trợ"
      data-testid="ask-ai-panel"
      onPaste={(e) => {
        const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
        if (f && canAttach) {
          e.preventDefault();
          attach(f);
        }
      }}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer?.types ?? []).includes("Files")) return;
        // Luôn nhận sự kiện thả tệp (kể cả khi không dùng được) — để mặc trình duyệt thì nó MỞ tệp, rời trang đang làm
        e.preventDefault();
        if (canAttach) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        setDragOver(false);
        if (!Array.from(e.dataTransfer?.types ?? []).includes("Files")) return;
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f && canAttach) attach(f);
      }}
      className={cn(
        "fixed z-[70] inset-x-0 bottom-0 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[440px] max-h-[85dvh] sm:max-h-[min(680px,calc(100dvh-2rem))] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl shadow-blue-900/20 border border-blue-100 flex flex-col overflow-hidden",
        dragOver && "ring-4 ring-blue-300",
      )}
    >
      <div className="flex items-center gap-2 px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white">
        <Sparkles className="w-5 h-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="font-black text-sm leading-tight">Anh Đức hỗ trợ</div>
          <div className="text-[11px] font-semibold text-blue-100 truncate" title={initial?.label}>
            {initial?.label ? initial.label : "Bài này anh giảng ở video nào?"}
          </div>
        </div>
        {status && aiOn && (
          <span className={cn("text-[11px] font-bold rounded-full px-2 py-1 shrink-0", noQuota ? "bg-amber-300 text-amber-950" : "bg-white/15")} title="Lượt hỏi AI còn lại hôm nay" data-testid="ai-remaining">
            {status.remaining}/{status.limit} lượt
          </span>
        )}
        <button type="button" onClick={onClose} aria-label="Đóng" title="Đóng (Esc)" data-testid="ai-close" className="h-9 w-9 flex items-center justify-center rounded-full hover:bg-white/15 shrink-0">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-3 space-y-3 text-sm" aria-live="polite">
        {!result && !busy && notice && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] font-semibold text-amber-900" data-testid="ai-notice" role="status">
            {notice}
          </div>
        )}
        {!result && !busy && !notice && (
          <div className="text-slate-600 text-[13px] leading-relaxed" data-testid="ai-intro">
            <p className="font-bold text-slate-800">{question ? "Thầy chưa nối video cho câu này." : "Gõ đề bài hoặc chụp ảnh đề."}</p>
            {!question && <p className="mt-1 text-[12px] text-slate-500">Ví dụ: “Xét tính đơn điệu của hàm số y = x^3 - 3x^2 + 2”</p>}
            {aiOn && <p className="mt-1">{question && !file ? "Gõ đề bài hoặc gửi ảnh chụp câu này — " : ""}AI gợi ý hướng giải và chỉ đúng đoạn video thầy đã giảng dạng đó, bấm là phát đúng phút.</p>}
            {aiOn && <p className="mt-1 text-[12px] text-slate-500">AI chỉ gợi ý; lời giải chuẩn là của thầy trong video.</p>}
          </div>
        )}
        {busy && (
          <div className="space-y-2" data-testid="ai-loading">
            <div className="space-y-2 animate-pulse">
              <div className="h-3 rounded bg-slate-200 w-3/4" />
              <div className="h-3 rounded bg-slate-200 w-5/6" />
              <div className="h-14 rounded-2xl bg-slate-100" />
            </div>
            <p className="text-xs text-slate-500 font-semibold">
              {busy === "lookup" ? "Đang tìm đoạn video thầy đã nối với câu này…" : busy === "upload" ? "Đang tải ảnh lên…" : "AI đang đọc đề và tìm trong video của thầy (5–15 giây)…"}
            </p>
          </div>
        )}
        {result && !busy && (
          <div className="space-y-3" data-testid="ai-result">
            {result.at && <div className="text-[11px] font-bold text-slate-400">Lượt hỏi lúc {hhmm(result.at)}</div>}
            {result.problem && (
              <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1">{result.at ? "Đề đã hỏi" : "AI đọc đề là"}</div>
                <MathText text={result.problem} className="text-slate-700" />
              </div>
            )}
            {result.kind === "map" && !result.at && (
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-3 py-2.5 space-y-2" data-testid="ai-mapped-note">
                <p className="text-[13px] font-semibold text-emerald-800">Thầy đã nối sẵn câu này với đoạn video bên dưới — xem không tốn lượt.</p>
                {canAttach && (
                  <button
                    type="button"
                    onClick={() => void submit({ guide: true })}
                    data-testid="ai-guide-btn"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-emerald-200 px-3 py-2 text-[13px] font-black text-emerald-800 hover:bg-emerald-100"
                  >
                    <Lightbulb className="w-4 h-4" /> Gợi ý hướng giải <span className="font-semibold text-emerald-600">(1 lượt)</span>
                  </button>
                )}
              </div>
            )}
            {guideLines.length > 0 && (
              <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-3" data-testid="ai-guide">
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
                <div className="text-[11px] font-bold uppercase tracking-wide text-blue-700">Xem anh giảng</div>
                {result.videos.map((v) => (
                  <VideoCard key={v.segmentId} video={v} onPlay={(x) => play(x, result.logId)} />
                ))}
              </div>
            ) : (
              result.kind === "ai" && (
                <p className="text-xs text-slate-500" data-testid="ai-no-video">
                  Chưa có đoạn video nào đúng dạng này trong các bài của bạn. Thử gõ rõ hơn dạng bài, hoặc hỏi thầy ở mục Thảo luận.
                </p>
              )
            )}
          </div>
        )}
        {history.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory} data-testid="ai-history-toggle" className="inline-flex items-center gap-1.5 py-1.5 text-xs font-bold text-slate-500 hover:text-blue-600">
              <History className="w-3.5 h-3.5" />
              {showHistory ? "Ẩn" : "Xem"} {history.length} lượt hỏi gần đây
            </button>
            {showHistory && (
              <ul className="mt-2 space-y-1.5" data-testid="ai-history">
                {history.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setResult({ logId: h.id, kind: h.usedAi ? "ai" : "map", guide: h.answer, videos: h.videos, problem: h.inputText, remaining: status?.remaining ?? 0, limit: status?.limit ?? 0, at: h.createdAt });
                        setShowHistory(false);
                      }}
                      className={cn("w-full text-left rounded-xl px-3 py-2 hover:bg-blue-50 border", result?.logId === h.id ? "border-blue-200 bg-blue-50/60" : "border-transparent bg-slate-50")}
                    >
                      <span className="block text-[13px] text-slate-700 line-clamp-2">{h.inputText ? <MathText text={h.inputText} /> : h.videos[0]?.title || "Câu trong đề"}</span>
                      <span className="block text-[11px] text-slate-400 mt-0.5">
                        {hhmm(h.createdAt)} · {h.videos.length ? `${h.videos.length} video` : "chưa có video"}
                        {!h.usedAi && " · thầy nối sẵn"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {status && !aiOn ? (
        <div className="border-t border-blue-50 p-3 text-xs font-semibold text-slate-500 bg-slate-50" data-testid="ai-disabled">
          Trợ lý AI đang tắt — chỉ xem được đoạn video thầy đã nối sẵn với câu hỏi.
        </div>
      ) : noQuota ? (
        <div className="border-t border-amber-100 p-3 text-xs font-semibold text-amber-800 bg-amber-50" data-testid="ai-no-quota">
          Hôm nay bạn đã dùng hết {status?.limit} lượt hỏi AI — mai hỏi tiếp nhé. Đoạn video thầy nối sẵn vẫn xem được.
        </div>
      ) : (
        <div className="border-t border-blue-50 p-3 space-y-2 bg-white pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          {preview && (
            <div className="flex items-center gap-2" data-testid="ai-attachment">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Ảnh đề bài" className="h-14 w-auto min-w-14 max-w-[45%] object-contain object-left rounded-xl border bg-white" />
              <span className="text-xs text-slate-600 flex-1 min-w-0">
                <span className="block font-bold truncate">{fileNote ?? file?.name}</span>
                <span className="block text-slate-400">{fileNote ? "Bấm Gửi để AI tìm video (1 lượt)" : "Sẽ gửi kèm câu hỏi"}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setFileNote(null);
                }}
                className="text-xs font-bold text-red-500 px-2 py-2"
              >
                Bỏ ảnh
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) attach(f);
                e.target.value = "";
              }}
            />
            <button type="button" onClick={() => fileRef.current?.click()} aria-label="Gửi ảnh đề bài" title="Chọn ảnh chụp đề (hoặc dán ảnh bằng Ctrl+V)" className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center">
              <ImageIcon className="w-5 h-5" />
            </button>
            <textarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit();
                }
              }}
              rows={2}
              maxLength={2000}
              placeholder={file ? "Ghi thêm (không bắt buộc)…" : "Gõ đề bài cần tìm video…"}
              aria-label="Đề bài"
              data-testid="ai-input"
              // 16 px trên điện thoại để iOS không tự phóng to trang khi chạm vào ô
              className="flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!!busy}
              aria-label="Gửi"
              data-testid="ai-send"
              className="h-11 w-11 shrink-0 rounded-xl bg-blue-600 text-white flex items-center justify-center disabled:opacity-50 hover:bg-blue-700"
            >
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
