"use client";

import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";
import { MediaPlayer, MediaProvider } from "@vidstack/react";
import {
  defaultLayoutIcons,
  DefaultVideoLayout,
} from "@vidstack/react/player/layouts/default";
import { useState, useEffect, useMemo, useRef, useImperativeHandle, type Ref } from "react";
import { ExternalLink, HardDrive } from "lucide-react";

/** Điều khiển từ ngoài (Trợ lý AI: bấm thẻ video → tua tới đoạn thầy giảng). Chỉ video YouTube hỗ trợ. */
export type VideoPlayerHandle = {
  /** Tua tới giây và phát; false = player chưa sẵn sàng / không phải YouTube */
  seekTo: (sec: number) => boolean;
  getCurrentTime: () => number | null;
};

export default function VideoPlayer({
  src,
  title,
  poster,
  autoPlay = false,
  muted = false,
  startSec,
  seekKey,
  ref,
}: {
  src: string;
  title: string;
  poster?: string;
  autoPlay?: boolean;
  muted?: boolean;
  /** Phát từ giây này (?t= trên trang bài học); đổi giá trị khi đã mở → tua ngay */
  startSec?: number;
  /** Đổi giá trị → tua lại tới startSec dù startSec không đổi (bấm lại cùng thẻ video) */
  seekKey?: string | number;
  ref?: Ref<VideoPlayerHandle>;
}) {
  const [isMounted, setIsMounted] = useState(false);

  const youtubeId = useMemo(() => {
    if (!src) return null;
    const match = src.match(
      /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/,
    );
    return match && match[2].length === 11 ? match[2] : null;
  }, [src]);

  const driveId = useMemo(() => {
    if (!src) return null;
    const match = src.match(
      /(?:drive\.google\.com\/(?:file\/d\/|open\?id=)|docs\.google\.com\/file\/d\/)([a-zA-Z0-9_-]+)/,
    );
    if (match && match[1]) return match[1];
    if (src.includes("drive.google.com") || src.includes("docs.google.com")) {
      return "UNKNOWN";
    }
    return null;
  }, [src]);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  if (!isMounted)
    return (
      <div className="aspect-video w-full bg-slate-900 rounded-2xl animate-pulse" />
    );

  if (youtubeId) {
    return <YouTubePlayer videoId={youtubeId} title={title} autoPlay={autoPlay} muted={muted} startSec={startSec} seekKey={seekKey} handleRef={ref} />;
  }

  if (driveId) {
    return (
      <div className="w-full p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-emerald-500/10 border border-emerald-500/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm transition-all hover:border-emerald-500/40">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-200">
            <HardDrive className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-slate-900 truncate">
              {title || "Video lời giải trên Google Drive"}
            </h4>
            <p className="text-[11px] font-medium text-emerald-700 flex items-center gap-1.5 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Lưu trữ trên Google Drive
            </p>
          </div>
        </div>

        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-emerald-100 active:scale-95 shrink-0 w-full sm:w-auto"
        >
          <span>Mở trên Google Drive</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  return (
    <div className="relative w-full aspect-video bg-black rounded-2xl overflow-hidden shadow-lg border border-slate-200">
      <MediaPlayer
        key={src}
        title={title}
        src={src}
        poster={poster}
        viewType="video"
        load="visible"
        playsInline
        autoPlay={autoPlay}
        muted={muted}
        className="w-full h-full text-white"
      >
        <MediaProvider />
        <DefaultVideoLayout
          icons={defaultLayoutIcons}
          smallLayoutWhen={({ width }) => width < 576}
        />
      </MediaPlayer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// YouTube qua IFrame Player API: tua được bằng code (seekTo) — cần cho ?t= và thẻ "Xem thầy giảng".
// Không nạp được API (chặn script / mạng) → rơi về iframe thường với start=.
// ---------------------------------------------------------------------------

type YtPlayer = {
  seekTo: (sec: number, allowSeekAhead: boolean) => void;
  playVideo: () => void;
  /** -1 chưa bắt đầu, 0 hết, 1 đang phát, 2 tạm dừng, 3 đang đệm, 5 đã nạp (cued) */
  getPlayerState: () => number;
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  getCurrentTime: () => number;
  destroy: () => void;
};

/** Tua tới giây và phát. Video chưa bắt đầu → nạp lại với startSeconds (như tham số start=, đệm nhẹ hơn seekTo từ 0). */
function jumpTo(p: YtPlayer, videoId: string, sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const st = p.getPlayerState();
  if (st === -1 || st === 5) {
    p.loadVideoById({ videoId, startSeconds: s });
    return;
  }
  p.seekTo(s, true);
  p.playVideo();
}
type YtApi = { Player: new (el: HTMLElement, opts: Record<string, unknown>) => YtPlayer };
declare global {
  interface Window {
    YT?: YtApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApi: Promise<YtApi> | null = null;
function loadYouTubeApi(): Promise<YtApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApi) {
    ytApi = new Promise<YtApi>((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        if (window.YT) resolve(window.YT);
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      s.onerror = () => reject(new Error("Không nạp được YouTube IFrame API"));
      document.head.appendChild(s);
      setTimeout(() => reject(new Error("YouTube IFrame API quá 8 giây")), 8000);
    });
    ytApi.catch(() => {
      ytApi = null; // lần sau thử lại
    });
  }
  return ytApi;
}

function YouTubePlayer({
  videoId,
  title,
  autoPlay,
  muted,
  startSec,
  seekKey,
  handleRef,
}: {
  videoId: string;
  title: string;
  autoPlay: boolean;
  muted: boolean;
  startSec?: number;
  seekKey?: string | number;
  handleRef?: Ref<VideoPlayerHandle>;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YtPlayer | null>(null);
  const [ready, setReady] = useState(false);
  /** Trạng thái YouTube (-1 chưa bắt đầu, 1 phát, 2 dừng, 3 đệm, 5 cued) — để e2e / debug đọc qua data-state */
  const [ytState, setYtState] = useState<number | null>(null);
  const [fallback, setFallback] = useState(false);
  const start = startSec && startSec > 0 ? Math.floor(startSec) : 0;
  const wantAutoplay = autoPlay || start > 0;
  // Giá trị lúc TẠO player (mount hoặc đổi video cùng trang, vd bài giảng → video chữa BTVN) — cập nhật mỗi render
  // để player mới không dùng start/autoplay cũ; đổi startSec khi đã mở thì xử lý bằng seekTo, không tạo lại player
  const latest = useRef({ start, wantAutoplay, muted });
  useEffect(() => {
    latest.current = { start, wantAutoplay, muted };
  }); // sau mỗi render, trước effect tạo player bên dưới (effect chạy theo thứ tự khai báo)

  useEffect(() => {
    let cancelled = false;
    let player: YtPlayer | null = null;
    setReady(false);
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;
        const el = document.createElement("div");
        hostRef.current.replaceChildren(el);
        const { start, wantAutoplay, muted } = latest.current;
        player = new YT.Player(el, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: { rel: 0, modestbranding: 1, playsinline: 1, start, autoplay: wantAutoplay ? 1 : 0, mute: muted ? 1 : 0 },
          events: {
            onReady: () => {
              if (!cancelled) setReady(true);
            },
            onStateChange: (e: { data: number }) => {
              if (!cancelled) setYtState(e.data);
            },
          },
        });
        playerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) setFallback(true);
      });
    return () => {
      cancelled = true;
      try {
        player?.destroy();
      } catch {
        // player chưa tạo xong
      }
      playerRef.current = null;
    };
  }, [videoId]);

  // ?t= đổi khi player đã mở (cùng bài, bấm thẻ video khác) → tua; seekKey đổi → tua lại dù cùng giây
  useEffect(() => {
    if (!ready || start <= 0) return;
    const p = playerRef.current;
    if (!p) return;
    jumpTo(p, videoId, start);
  }, [start, ready, videoId, seekKey]);

  useImperativeHandle(
    handleRef,
    () => ({
      seekTo(sec) {
        const p = playerRef.current;
        if (!p || !ready) return false;
        jumpTo(p, videoId, sec);
        return true;
      },
      getCurrentTime() {
        const p = playerRef.current;
        return p && ready ? p.getCurrentTime() : null;
      },
    }),
    [ready, videoId],
  );

  if (fallback) {
    const params = new URLSearchParams({
      rel: "0",
      modestbranding: "1",
      playsinline: "1",
      ...(start > 0 ? { start: String(start) } : {}),
      ...(wantAutoplay ? { autoplay: "1" } : {}),
      ...(muted ? { mute: "1" } : {}),
    });
    return (
      <div className="relative w-full aspect-video rounded-2xl overflow-hidden shadow-lg bg-black border border-slate-200">
        <iframe
          src={`https://www.youtube.com/embed/${videoId}?${params.toString()}`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          className="absolute inset-0 w-full h-full border-0"
        />
      </div>
    );
  }

  return (
    <div className="relative w-full aspect-video rounded-2xl overflow-hidden shadow-lg bg-black border border-slate-200" data-testid="youtube-player" data-ready={ready ? "1" : "0"} data-start={start} data-state={ytState ?? undefined}>
      <div ref={hostRef} title={title} className="absolute inset-0 [&>iframe]:absolute [&>iframe]:inset-0 [&>iframe]:h-full [&>iframe]:w-full [&>iframe]:border-0" />
    </div>
  );
}
