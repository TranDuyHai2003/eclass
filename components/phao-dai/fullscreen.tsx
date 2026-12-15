"use client";
/** Toàn màn hình cho bản web (GĐ 8). iPhone không cho trang web chiếm toàn màn hình nên nút tự ẩn ở đó. */
import { useSyncExternalStore } from "react";
import { FullIcon } from "./icons";

type Doc = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };
type El = HTMLElement & { webkitRequestFullscreen?: () => void };

const on = () => !!(document.fullscreenElement ?? (document as Doc).webkitFullscreenElement);
const can = () => !!(document.fullscreenEnabled || (document as Doc).webkitFullscreenEnabled);
const watch = (f: () => void) => {
  document.addEventListener("fullscreenchange", f);
  document.addEventListener("webkitfullscreenchange", f);
  return () => {
    document.removeEventListener("fullscreenchange", f);
    document.removeEventListener("webkitfullscreenchange", f);
  };
};
const never = () => () => {};

export function leaveFullscreen() {
  if (!on()) return;
  const d = document as Doc;
  if (d.exitFullscreen) void d.exitFullscreen().catch(() => {});
  else d.webkitExitFullscreen?.();
}

/** Cả trang (không chỉ khung game) để các bảng, hộp thoại vẫn hiện */
export function toggleFullscreen() {
  if (on()) return leaveFullscreen();
  const el = document.documentElement as El;
  // trình duyệt từ chối (không phải do người chơi bấm…): thôi, không báo lỗi
  if (el.requestFullscreen) void el.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  else el.webkitRequestFullscreen?.();
}

export function FullscreenButton({ className = "" }: { className?: string }) {
  const ok = useSyncExternalStore(never, can, () => false);
  const full = useSyncExternalStore(watch, on, () => false);
  if (!ok) return null;
  const label = full ? "Thoát toàn màn hình" : "Toàn màn hình";
  return (
    <button type="button" onClick={toggleFullscreen} aria-label={label} aria-pressed={full} title={`${label} (phím F)`} data-testid="phao-dai-fullscreen" className={`pd-btn place-items-center ${className}`}>
      <FullIcon full={full} />
    </button>
  );
}
