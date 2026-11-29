"use client";
/**
 * Lỗi không bắt được trong Thế giới Toán (cả /world và /world/preview): màn kiểu game, chữ ngắn, thay cho trang lỗi kiểu web
 * (nền trắng + stack trace). "Thử lại" vẽ lại thế giới; "Tải lại trang" giải phóng hẳn WebGL / âm thanh.
 * Lỗi ở phần giao diện phụ đã có hàng rào riêng (components/world/ui/UiGuard.tsx) — tới đây là lỗi lớn.
 */
import { useEffect, useState } from "react";

export default function WorldError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [vi, setVi] = useState(true);
  useEffect(() => {
    console.error("[world]", error);
    try {
      setVi(localStorage.getItem("world.lang") !== "en");
    } catch {}
  }, [error]);
  const L = (a: string, b: string) => (vi ? a : b);
  return (
    <div className="flex h-dvh w-full flex-col items-center justify-center gap-4 bg-[radial-gradient(circle_at_50%_40%,#2a2f6b,#0c1030_70%)] p-6 text-center text-white">
      <p className="text-xl font-black italic text-[#ecd7a9]">{L("Thế giới vừa bị gián đoạn", "The world hit a snag")}</p>
      <p className="max-w-sm text-sm text-white/75">{L("Đừng lo — thử vào lại nhé.", "No worries — let's jump back in.")}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => reset()} className="rounded-full bg-[#ecd7a9] px-6 py-2 text-sm font-black text-[#12162b] hover:brightness-105 active:brightness-90">
          {L("Thử lại", "Try again")}
        </button>
        <button type="button" onClick={() => window.location.reload()} className="rounded-full bg-white/10 px-6 py-2 text-sm font-black text-white ring-1 ring-white/30 hover:bg-white/15 active:bg-white/5">
          {L("Tải lại trang", "Reload page")}
        </button>
        <button type="button" onClick={() => window.location.assign("/home")} className="rounded-full px-4 py-2 text-sm font-bold text-white/70 underline-offset-4 hover:underline">
          {L("Về trang chủ", "Home")}
        </button>
      </div>
      {error.digest && <p className="font-mono text-[10px] text-white/35">#{error.digest}</p>}
    </div>
  );
}
