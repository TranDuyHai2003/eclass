"use client";

import { PlayCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtSec, type VideoCardData } from "./ask-ui";

/** Thẻ "Xem thầy giảng": bài + đoạn + phút. Không có link YouTube. */
export function VideoCard({ video, onPlay, compact }: { video: VideoCardData; onPlay: (v: VideoCardData) => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => onPlay(video)}
      data-testid="ai-video-card"
      className={cn(
        "w-full text-left rounded-2xl border border-blue-100 bg-gradient-to-r from-blue-50 to-white hover:border-blue-300 hover:shadow-md transition-all active:scale-[0.99] flex items-start gap-3",
        compact ? "p-2.5" : "p-3",
      )}
    >
      <span className="shrink-0 w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-200">
        <PlayCircle className="w-5 h-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-bold uppercase tracking-wide text-blue-600 truncate">
          {video.videoSource === "HOMEWORK" ? "Video chữa BTVN" : "Video bài giảng"} · {video.lessonTitle}
        </span>
        <span className="block text-sm font-bold text-slate-800 leading-snug">{video.title}</span>
        <span className="block text-xs font-semibold text-slate-500 mt-0.5">
          Phút {fmtSec(video.startSec)} – {fmtSec(video.endSec)}
        </span>
        {video.why && !compact && <span className="block text-xs text-slate-500 mt-1 italic">{video.why}</span>}
      </span>
    </button>
  );
}
