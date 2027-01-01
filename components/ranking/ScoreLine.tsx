"use client";

import { useState } from "react";

const R = 4.5;

/** Đường điểm theo đề, cũ → mới. Rê chuột, chạm hoặc bấm mũi tên trái phải để đọc từng đề. */
export function ScoreLine({ points, usual, min, height, color, recent = 0, axis = false, label }: {
  /** value null = đề chưa em nào có điểm: bỏ trống chỗ đó */
  points: { value: number | null; note: string }[];
  usual?: number | null;
  /** Đáy trục; đỉnh luôn là 10 */
  min: number;
  height: number;
  color: string;
  /** Số chấm cuối tô đậm */
  recent?: number;
  axis?: boolean;
  label: string;
}) {
  const [at, setAt] = useState<number | null>(null);
  const x = (i: number) => (points.length === 1 ? 50 : (i / (points.length - 1)) * 100);
  const y = (v: number) => (1 - (v - min) / (10 - min)) * 100;
  const ticks = axis ? [10, 5, 0].filter((t) => t >= min) : [];
  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(points.length - 1, Math.round(((e.clientX - box.left) / box.width) * (points.length - 1)))));
  };
  const move = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    setAt((i) => Math.max(0, Math.min(points.length - 1, (i ?? points.length - 1 - step) + step)));
  };
  // Nối các đề liền nhau có điểm, đứt ở đề chưa có điểm
  const path = points.map((p, i) => (p.value === null ? "" : `${i && points[i - 1].value !== null ? "L" : "M"}${x(i)} ${y(p.value)}`)).join("");

  return (
    <div>
      <div className={axis ? "pl-8 pr-2" : "px-1.5"}>
        <div
          role="group"
          aria-label={label}
          tabIndex={0}
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
          onKeyDown={move}
          onBlur={() => setAt(null)}
          className="relative touch-pan-y rounded outline-none focus-visible:ring-2 focus-visible:ring-[#324FD6]"
          style={{ height }}
        >
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-[#E6E9F5]" style={{ top: `${y(t)}%` }}>
              <span className="absolute -left-8 w-6 -translate-y-1/2 text-right text-xs tabular-nums text-[#5B678F]">{t}</span>
            </div>
          ))}
          {usual != null && <div className="absolute inset-x-0 border-t-2 border-dashed border-[#9AA5C4]" style={{ top: `${y(usual)}%` }} />}
          {at !== null && <div className="absolute inset-y-0 border-l border-[#9AA5C4]" style={{ left: `${x(at)}%` }} />}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {points.map((p, i) => {
            if (p.value === null) return null;
            const r = i >= points.length - recent || i === at ? R : 3;
            return <span key={i} className="absolute rounded-full ring-2 ring-white" style={{ width: r * 2, height: r * 2, left: `calc(${x(i)}% - ${r}px)`, top: `calc(${y(p.value)}% - ${r}px)`, background: color }} />;
          })}
        </div>
        {axis && (
          <div className="relative mt-2 h-4" aria-hidden>
            {points.map((_, i) => <span key={i} className="absolute -translate-x-1/2 text-xs tabular-nums text-[#5B678F]" style={{ left: `${x(i)}%` }}>{i + 1}</span>)}
          </div>
        )}
      </div>
      <p aria-live="polite" className={`mt-1.5 truncate text-xs text-[#5B678F] ${axis ? "h-5 text-center sm:text-sm" : "h-4"}`}>{at !== null ? points[at].note : axis ? points.at(-1)?.note : ""}</p>
    </div>
  );
}
