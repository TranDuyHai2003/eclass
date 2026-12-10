"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Maximize2, X } from "lucide-react";
import VideoPlayer, { type VideoPlayerHandle } from "@/components/player/VideoPlayer";
import { fmtSec, isMiniPlayerPage, PLAY_VIDEO_EVENT, watchHref, type VideoCardData } from "./ask-ui";

type Loaded = { key: string; url: string; lessonTitle: string };

/**
 * Mini-Player (PLAN mục 6.1): phát đoạn video ngay trong trang làm đề / màn kết quả khi học sinh bấm thẻ video trong
 * ô Hỏi AI. Máy tính: hộp 400 px góc trái dưới. Điện thoại: thanh ngang sát mép trên (rộng hết màn → player ≥ 200 px
 * cao, mức tối thiểu YouTube chịu phát). Cùng bài + cùng video → chỉ tua; khác → lấy link qua /api/ai/video (kiểm quyền).
 * Được tải lười từ AskAiFab khi có thẻ đầu tiên (`initial`); các thẻ sau tự nghe sự kiện.
 */
export function MiniPlayer({ initial }: { initial: VideoCardData }) {
  const [card, setCard] = useState<VideoCardData | null>(initial);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const playerRef = useRef<VideoPlayerHandle>(null);
  const router = useRouter();
  const pathname = usePathname() ?? "";
  // Mini-Player nằm ở layout gốc nên đi theo mọi trang → rời trang làm đề / kết quả thì tự đóng
  const onMiniPage = isMiniPlayerPage(pathname);
  useEffect(() => {
    if (!onMiniPage) {
      setCard(null);
      setLoaded(null);
      setError(null);
    }
  }, [onMiniPage]);

  useEffect(() => {
    const onPlay = (e: Event) => {
      const v = (e as CustomEvent<VideoCardData>).detail;
      if (!v) return;
      setError(null);
      // Bản sao mới: bấm lại đúng thẻ đang phát (cùng object) vẫn chạy lại effect bên dưới để tua về đầu đoạn
      setCard({ ...v });
    };
    window.addEventListener(PLAY_VIDEO_EVENT, onPlay);
    return () => window.removeEventListener(PLAY_VIDEO_EVENT, onPlay);
  }, []);

  useEffect(() => {
    if (!card) return;
    const key = `${card.lessonId}:${card.videoSource}`;
    if (loaded?.key === key) {
      // Player đã mở đúng video → tua (prop startSec đổi cũng tua; gọi thêm để chắc khi bấm lại cùng đoạn)
      playerRef.current?.seekTo(card.startSec);
      return;
    }
    // Khác bài / khác nguồn → bỏ video cũ ngay (không để video cũ tua tới giây của đoạn mới trong lúc tải)
    setLoaded(null);
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/ai/video?lessonId=${encodeURIComponent(card.lessonId)}&source=${card.videoSource === "HOMEWORK" ? "homework" : "lecture"}`, { cache: "no-store" });
        const data = (await r.json()) as { url?: string; lessonTitle?: string; error?: string };
        if (cancelled) return;
        if (!r.ok || !data.url) {
          setError(data.error || "Không mở được video.");
          return;
        }
        setLoaded({ key, url: data.url, lessonTitle: data.lessonTitle || card.lessonTitle });
      } catch {
        if (!cancelled) setError("Mất mạng, không mở được video.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // loaded cố ý không nằm trong deps: chỉ tải lại khi thẻ đổi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card]);

  if (!card) return null;
  const close = () => {
    setCard(null);
    setLoaded(null);
    setError(null);
  };
  // Giây đang xem lấy lúc bấm (không phải lúc render) để trang bài học phát tiếp đúng chỗ
  const openBig = () => router.push(watchHref({ lessonId: card.lessonId, videoSource: card.videoSource, startSec: Math.floor(playerRef.current?.getCurrentTime() || card.startSec) }));

  return (
    <div
      data-testid="mini-player"
      role="region"
      aria-label="Video thầy giảng"
      className="fixed z-[65] inset-x-0 top-0 pt-[env(safe-area-inset-top)] rounded-b-2xl sm:pt-0 sm:inset-x-auto sm:top-auto sm:left-4 sm:bottom-4 sm:w-[400px] sm:rounded-2xl bg-slate-900 text-white shadow-2xl shadow-black/40 border border-slate-700 overflow-hidden"
    >
      <div className="flex items-center gap-2 px-3 py-2">
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-bold uppercase tracking-wide text-blue-300 truncate">
            {card.videoSource === "HOMEWORK" ? "Video chữa BTVN" : "Video bài giảng"} · {loaded?.lessonTitle || card.lessonTitle}
          </div>
          <div className="text-xs font-bold truncate" title={card.title}>
            {card.title} · phút {fmtSec(card.startSec)}
          </div>
        </div>
        <button type="button" onClick={openBig} aria-label="Mở trang bài học" title="Mở trang bài học (phát tiếp từ chỗ đang xem)" data-testid="mini-player-max" className="h-9 w-9 flex items-center justify-center rounded-lg hover:bg-white/10 shrink-0">
          <Maximize2 className="w-4 h-4" />
        </button>
        <button type="button" onClick={close} aria-label="Đóng video" data-testid="mini-player-close" className="h-9 w-9 flex items-center justify-center rounded-lg hover:bg-white/10 shrink-0">
          <X className="w-4 h-4" />
        </button>
      </div>
      {error ? (
        <div className="px-3 pb-3 text-xs font-semibold text-amber-300" role="alert">
          {error}
        </div>
      ) : loaded ? (
        // Màn rất hẹp (< 356 px): giữ player cao tối thiểu 202 px, dưới 200 px YouTube không phát
        <div className="[&_[data-testid=youtube-player]]:min-h-[202px] [&_[data-testid=youtube-player]]:rounded-none">
          <VideoPlayer ref={playerRef} src={loaded.url} title={card.title} startSec={card.startSec} />
        </div>
      ) : (
        <div className="aspect-video w-full bg-slate-800 animate-pulse" />
      )}
    </div>
  );
}
