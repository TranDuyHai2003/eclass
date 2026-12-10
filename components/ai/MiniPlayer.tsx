"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Maximize2, X } from "lucide-react";
import VideoPlayer, { type VideoPlayerHandle } from "@/components/player/VideoPlayer";
import { fmtSec, PLAY_VIDEO_EVENT, watchHref, type VideoCardData } from "./ask-ui";

type Loaded = { key: string; url: string; lessonTitle: string };

/**
 * Mini-Player (PLAN mục 6.1): hộp nhỏ góc trái dưới ở trang làm đề / màn kết quả, mở khi học sinh bấm thẻ video
 * trong ô Hỏi AI. Cùng bài + cùng video → chỉ tua; khác → tải link video (qua /api/ai/video, kiểm quyền) rồi phát.
 * Rộng 400 px → player 400×225: YouTube không phát khi iframe dưới 200×200 px. Điện thoại (< 640 px) không dùng
 * Mini-Player (AskAiPanel chuyển sang trang bài học).
 */
export function MiniPlayer() {
  const [card, setCard] = useState<VideoCardData | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const playerRef = useRef<VideoPlayerHandle>(null);

  useEffect(() => {
    const onPlay = (e: Event) => {
      const v = (e as CustomEvent<VideoCardData>).detail;
      if (!v) return;
      setError(null);
      setCard(v);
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
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/ai/video?lessonId=${encodeURIComponent(card.lessonId)}&source=${card.videoSource === "HOMEWORK" ? "homework" : "lecture"}`, { cache: "no-store" });
        const data = (await r.json()) as { url?: string; lessonTitle?: string; error?: string };
        if (cancelled) return;
        if (!r.ok || !data.url) {
          setError(data.error || "Không mở được video.");
          setLoaded(null);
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
  const bigHref = watchHref({ lessonId: card.lessonId, videoSource: card.videoSource, startSec: Math.floor(playerRef.current?.getCurrentTime() ?? card.startSec) });

  return (
    <div
      data-testid="mini-player"
      className="fixed z-[65] left-4 bottom-4 w-[400px] max-w-[calc(100vw-2rem)] rounded-2xl bg-slate-900 text-white shadow-2xl shadow-black/40 border border-slate-700 overflow-hidden"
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
        <Link href={bigHref} aria-label="Mở trang bài học" title="Mở trang bài học (phát tiếp từ chỗ đang xem)" className="p-1.5 rounded-lg hover:bg-white/10 shrink-0">
          <Maximize2 className="w-4 h-4" />
        </Link>
        <button type="button" onClick={close} aria-label="Đóng video" data-testid="mini-player-close" className="p-1.5 rounded-lg hover:bg-white/10 shrink-0">
          <X className="w-4 h-4" />
        </button>
      </div>
      {error ? (
        <div className="px-3 pb-3 text-xs font-semibold text-amber-300">{error}</div>
      ) : loaded ? (
        <VideoPlayer ref={playerRef} src={loaded.url} title={card.title} startSec={card.startSec} />
      ) : (
        <div className="aspect-video w-full bg-slate-800 animate-pulse" />
      )}
    </div>
  );
}
