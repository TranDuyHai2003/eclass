"use client";

import { useEffect, useId, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import type { WeekStreak } from "@/lib/points/streak";
import fx from "./Streak.module.css";

/** Lửa đổi màu theo mốc tuần, như chuỗi TikTok: [từ tuần, tên màu, ngọn, gốc, lõi, quầng] */
const TIERS = [
  [12, "xanh", "#45BDFF", "#1F5BE0", "#D6F6FF", "rgba(69,189,255,.5)"],
  [8, "tím", "#A678FF", "#5B2FD6", "#F3D6FF", "rgba(150,100,255,.45)"],
  [4, "hồng", "#FF6B95", "#DB1F5C", "#FFD9B8", "rgba(255,90,140,.42)"],
  [0, "cam", "#FF9A2E", "#EF4D1A", "#FFD75E", "rgba(255,170,60,.55)"],
] as const;
const OUTER = "M34 2C36 16 51 23 56 38 61 55 50 74 32 74 14 74 3 58 8 41 10 34 16 30 18 21 22 24 24 28 25 33 31 26 35 15 34 2Z";
const CORE = "M33 34C35 42 46 47 46 58 46 67 40 72 32 72 24 72 18 67 18 58 18 51 23 48 25 42 28 44 29 46 30 49 32 45 33 40 33 34Z";
const tierOf = (weeks: number) => TIERS.find(([from]) => Math.max(1, weeks) >= from)!;
const EMBERS = [[-46, -40], [-30, -66], [-4, -78], [26, -68], [46, -42], [54, -12], [-54, -10]];

function Flame({ streak: s, grew }: { streak: WeekStreak; grew: boolean }) {
  const id = useId();
  const [, , top, bottom, core, glow] = tierOf(s.weeks);
  // Tuần không có bài thì lửa vẫn cháy, tuần có bài thì đầy theo số bài đã nộp
  const level = s.total === 0 ? (s.weeks > 0 ? 1 : 0) : s.done / s.total;
  return (
    <span aria-hidden className={cn(fx.flame, level === 1 && fx.lit, grew && fx.grew)} style={{ "--glow": glow, "--ember": top } as CSSProperties}>
      <span className={fx.glow} />
      <svg viewBox="0 0 64 76">
        <defs>
          <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1"><stop stopColor={top} /><stop offset="1" stopColor={bottom} /></linearGradient>
          <clipPath id={`${id}c`}>{/* mặt lửa gợn sóng, không cắt ngang phẳng lì */}<path d={`M-8 ${76 - 70 * level}q10 -9 20 0t20 0t20 0t20 0V90H-8Z`} /></clipPath>
        </defs>
        <path d={OUTER} fill={s.weeks > 0 ? top : "#C9A27C"} opacity=".3" /><path d={CORE} fill="#FFF8EC" />
        {level > 0 && <g clipPath={level < 1 ? `url(#${id}c)` : undefined}>
          <path d={OUTER} fill={`url(#${id}g)`} className={fx.tongue} /><path d={CORE} fill={core} className={fx.core} />
        </g>}
        {s.weeks > 0 && <text x="32" y="66" textAnchor="middle" fontSize={s.weeks > 9 ? 18 : 22} fontWeight="800" fill="#4A1B00">{s.weeks}</text>}
      </svg>
      {grew && EMBERS.map(([x, y]) => <i key={x} className={fx.ember} style={{ "--x": `${x}px`, "--y": `${y}px` } as CSSProperties} />)}
    </span>
  );
}

const isSunday = () => new Date().toLocaleDateString("en-US", { timeZone: "Asia/Ho_Chi_Minh", weekday: "short" }) === "Sun";

function message(s: WeekStreak) {
  const left = s.total - s.done;
  const next = [...TIERS].reverse().find(([from]) => from > s.weeks);
  if (s.total === 0) return s.weeks > 0 ? "Tuần này không có bài tới hạn, chuỗi vẫn giữ." : "Nộp đủ bài về nhà trong tuần để thắp lửa.";
  if (s.lit) return next ? `Tuần này đã nộp đủ. Thêm ${next[0] - s.weeks} tuần nữa lửa đổi sang màu ${next[1]}.` : "Tuần này đã nộp đủ.";
  const when = isSunday() ? "Trong hôm nay" : "Trước hết Chủ nhật";
  return `${when}, nộp ${left} bài${s.done ? " nữa" : ""} để ${s.weeks > 0 ? `lên ${s.weeks + 1} tuần` : s.lost > 0 ? "thắp lại lửa" : "thắp lửa"}.`;
}

/** Chuỗi tuần của em (thầy chốt 01/01/2027): nộp đủ bài tới hạn trong tuần thì chuỗi tăng, luật ở lib/points/streak.ts */
export function Streak({ streak: s, userId }: { streak: WeekStreak; userId?: string }) {
  const [grew, setGrew] = useState(false);
  useEffect(() => {
    const key = `chuoi-tuan:${userId}`;
    try {
      const seen = localStorage.getItem(key);
      if (seen !== null && s.weeks > Number(seen)) setGrew(true);
    } catch {}
    // Ghi nhớ sau khi em đã kịp thấy lửa bùng; trang dựng lại giữa chừng thì lần sau vẫn hiện
    const t = setTimeout(() => {
      try {
        localStorage.setItem(key, String(s.weeks));
      } catch {}
    }, 1500);
    return () => clearTimeout(t);
  }, [s.weeks, userId]);
  const urgent = s.total > s.done && isSunday();
  return (
    <div data-testid="home-streak" className="flex items-center gap-4 rounded-2xl bg-[linear-gradient(#FFF5E1,#FFE6C4)] px-4 py-3 text-[#5A2A00] md:w-[216px] md:flex-col md:justify-center md:gap-2 md:px-4 md:py-4 md:text-center">
      <Flame streak={s} grew={grew} />
      <div className="min-w-0">
        <p className="text-[19px] font-extrabold leading-tight tracking-[-0.01em]">{s.weeks > 0 ? `Chuỗi ${s.weeks} tuần` : s.lost > 0 ? "Lửa đã tắt" : "Chuỗi tuần của em"}</p>
        {s.total > 0 && (
          <p className="mt-1.5 flex items-center gap-2 text-[13px] font-bold md:justify-center">
            {s.total <= 6 && <span aria-hidden className="flex gap-1">{Array.from({ length: s.total }, (_, i) => <i key={i} className={"h-2 w-[18px] rounded-full bg-[#F0CDA2]"} style={i < s.done ? { background: tierOf(s.weeks)[3] } : undefined} />)}</span>}
            {s.done}/{s.total} bài
          </p>
        )}
        <p suppressHydrationWarning className={cn("mt-1 text-pretty text-[13px] leading-[1.45] text-[#7A4B12]", urgent && "font-bold text-[#B22F2A]")}>{message(s)}</p>
      </div>
    </div>
  );
}
