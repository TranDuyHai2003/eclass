"use client";
/**
 * Nút "giữ để xác nhận" (coop-chat § 5: tương tác có vòng giữ thay cho bấm mù) — giữ chuột / ngón / Enter / Space trong `ms`,
 * vòng sáng chạy quanh nút (CSS, không setState mỗi khung); thả sớm thì huỷ. Dùng cho thao tác khó hoàn tác: thoát game,
 * báo cáo tin, về chỗ an toàn.
 */
import { useRef, useState } from "react";
import { sfx } from "@/lib/world/sfx";
import { buzz } from "../fx/feelFx";
import { VIB } from "@/lib/world/feel";

export function HoldButton({ onDone, ms = 650, className = "", label, title, children, disabled }: { onDone: () => void; ms?: number; className?: string; label: string; title?: string; children: React.ReactNode; disabled?: boolean }) {
  const [hold, setHold] = useState(false);
  const fired = useRef(false);
  const start = () => {
    if (disabled) return;
    fired.current = false;
    setHold(true);
    sfx.press();
  };
  const stop = () => setHold(false);
  return (
    <button
      type="button"
      aria-label={label}
      title={title ?? label}
      disabled={disabled}
      className={`w-hold ${hold ? "is-holding" : ""} ${className}`}
      style={{ ["--hold" as string]: `${ms}ms` }}
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.currentTarget as HTMLButtonElement).setPointerCapture?.(e.pointerId);
        start();
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={(e) => (e.key === "Enter" || e.key === " ") && stop()}
      onClick={(e) => e.preventDefault()}
    >
      {children}
      <svg className="w-hold__ring" viewBox="0 0 100 100" aria-hidden>
        <circle
          cx="50"
          cy="50"
          r="46"
          pathLength={100}
          onAnimationEnd={() => {
            if (fired.current) return;
            fired.current = true;
            setHold(false);
            buzz(VIB.ui);
            onDone();
          }}
        />
      </svg>
    </button>
  );
}
