"use client";
/** Lúc giao tranh: số quân còn lại, tốc độ, tạm dừng, bỏ qua. Máu hai bên ở thanh trên (bits.tsx MatchTop) */
import { useEffect } from "react";
import { RULES } from "@/lib/phao-dai/duel/rules";
import { FullscreenButton } from "../fullscreen";
import { useTick, type TickStore } from "./bits";

export type Speed = 1 | 2 | 4;
const NEXT: Record<Speed, Speed> = { 1: 2, 2: 4, 4: 1 };

export function FightHud(p: { round: number; ticks: TickStore; speed: Speed; onSpeed: (s: Speed) => void; paused: boolean; onPause: (v: boolean) => void; onSkip: () => void }) {
  const t = useTick(p.ticks);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "p" || e.key === "P") p.onPause(!p.paused);
      else if (e.key === "x" || e.key === "X") p.onSpeed(NEXT[p.speed]);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const sudden = p.round >= RULES.sudden;
  return (
    <>
      {p.paused ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#0d0a24]/35">
          <span className="pd-ink pd-in text-4xl font-black text-amber-200">Tạm dừng</span>
        </div>
      ) : (
        <div className="pointer-events-none absolute inset-x-0 top-[24%] grid place-items-center px-4 text-center" role="status">
          <div className="pd-stamp">
            <div className="pd-ink text-5xl font-black text-[#ffd750] sm:text-6xl">Hiệp {p.round}</div>
            {sudden && <div className="pd-ink mt-1 text-xl font-black text-orange-300 sm:text-2xl">Đập Pha Lê đau gấp đôi!</div>}
          </div>
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center *:pointer-events-auto gap-1.5 p-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] sm:gap-3 sm:p-3" data-testid="duel-fight">
        <Army n={t?.units[0]} label="Quân em" className="text-sky-200" />
        <button type="button" onClick={() => p.onSpeed(NEXT[p.speed])} aria-label={`Tốc độ ×${p.speed}, bấm để đổi`} data-testid="duel-speed" className={`pd-btn h-12 w-12 text-lg ${p.speed > 1 ? "pd-gold" : "pd-night pd-ink-sm"}`}>
          ×{p.speed}
        </button>
        <button type="button" onClick={() => p.onPause(!p.paused)} aria-label={p.paused ? "Chạy tiếp" : "Tạm dừng"} aria-pressed={p.paused} data-testid="duel-pause" className={`pd-btn pd-ink-sm grid h-12 w-12 place-items-center text-lg ${p.paused ? "pd-green" : "pd-night"}`}>
          {p.paused ? "▶︎" : "❚❚"}
        </button>
        <button type="button" onClick={p.onSkip} aria-label="Bỏ qua, xem kết quả hiệp" title="Xem kết quả ngay" data-testid="duel-skip" className="pd-btn pd-night pd-ink-sm h-12 whitespace-nowrap px-2.5 text-sm">
          Bỏ qua
        </button>
        <FullscreenButton className="pd-night grid h-12 w-11 sm:hidden" />
        <Army n={t?.units[1]} label="Quân địch" className="text-rose-200" />
      </div>
    </>
  );
}

function Army({ n, label, className }: { n: number | undefined; label: string; className: string }) {
  return (
    <div className={`pd-pill pd-ink-sm min-w-[3.9rem] whitespace-nowrap rounded-2xl px-1.5 py-1 text-center text-[11px] font-black leading-tight sm:min-w-24 sm:text-xs ${className}`}>
      {label}
      <div className="text-lg leading-none text-white tabular-nums">{n ?? "…"}</div>
    </div>
  );
}
