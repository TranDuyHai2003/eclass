"use client";

import { useEffect, useId, useState, type CSSProperties } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { SessionStreak } from "@/lib/points/streak";
import { dueText, streakMessage, tierOf } from "@/lib/streak-text";
import fx from "./Streak.module.css";

const OUTER = "M34 2C36 16 51 23 56 38 61 55 50 74 32 74 14 74 3 58 8 41 10 34 16 30 18 21 22 24 24 28 25 33 31 26 35 15 34 2Z";
const CORE = "M33 34C35 42 46 47 46 58 46 67 40 72 32 72 24 72 18 67 18 58 18 51 23 48 25 42 28 44 29 46 30 49 32 45 33 40 33 34Z";
const ICE = "M13 15 24 5 43 2 57 13 62 39 58 66 46 76 18 76 6 66 2 40Z";
const EMBERS = [[-46, -40], [-30, -66], [-4, -78], [26, -68], [46, -42], [54, -12], [-54, -10]];

function Flame({ streak: s, grew, thawed }: { streak: SessionStreak; grew: boolean; thawed: boolean }) {
  const id = useId();
  const [, , top, bottom, core, glow] = tierOf(s.count);
  const dead = s.count === 0 && s.lost > 0 && s.done === 0;
  // Đang có chuỗi thì lửa luôn cháy ít nhất nửa ngọn, đầy dần theo số bài đã nộp. Đóng băng: lửa còn nguyên trong khối băng
  const ratio = s.total === 0 ? 1 : s.done / s.total;
  const level = s.frozen || thawed ? 1 : s.count > 0 ? 0.5 + ratio / 2 : s.total === 0 ? 0 : ratio;
  return (
    <span aria-hidden className={cn(fx.flame, level === 1 && !s.frozen && fx.lit, (grew || thawed) && fx.grew)} style={{ "--glow": glow, "--ember": thawed ? "#8CCBF2" : top } as CSSProperties}>
      <span className={fx.glow} />
      <svg viewBox="0 0 64 76">
        <defs>
          <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1"><stop stopColor={top} /><stop offset="1" stopColor={bottom} /></linearGradient>
          <linearGradient id={`${id}i`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#FFFFFF" stopOpacity=".6" /><stop offset=".5" stopColor="#BFE6FC" stopOpacity=".22" /><stop offset="1" stopColor="#4FA6E6" stopOpacity=".5" /></linearGradient>
          <clipPath id={`${id}c`}>{/* mặt lửa gợn sóng, không cắt ngang phẳng lì */}<path d={`M-8 ${76 - 70 * level}q10 -9 20 0t20 0t20 0t20 0V90H-8Z`} /></clipPath>
        </defs>
        {s.frozen ? (
          <>
            <path d={ICE} fill="#CDEBFC" />
            <g transform="translate(6.4 9) scale(.8)"><path d={OUTER} fill={`url(#${id}g)`} /><path d={CORE} fill={core} /></g>
            <path d={ICE} fill={`url(#${id}i)`} stroke="#5AA9E0" strokeWidth="2" strokeLinejoin="round" />
            <path d="M13 15 20 23 46 18 57 13M20 23 11 62 6 66M46 18 55 60 58 66M11 62 18 70 47 69 55 60M18 70 18 76M47 69 46 76" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M9 40 11 26M9.5 47v-1.5M50 8 54 12" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
          </>
        ) : dead ? (
          <>
            <path d={OUTER} fill="#CFC7BD" transform="translate(6.4 17) scale(.8)" /><path d={CORE} fill="#F1ECE6" transform="translate(6.4 17) scale(.8)" />
            <path d="M33 15C27 10 39 7 33 1M43 20C39 16 47 14 43 9" fill="none" stroke="#B7AEA3" strokeWidth="2.6" strokeLinecap="round" className={fx.smoke} />
          </>
        ) : (
          <>
            <path d={OUTER} fill={s.count > 0 ? top : "#C9A27C"} opacity=".3" /><path d={CORE} fill="#FFF8EC" />
            {level > 0 && <g clipPath={level < 1 ? `url(#${id}c)` : undefined}>
              <path d={OUTER} fill={`url(#${id}g)`} className={fx.tongue} /><path d={CORE} fill={core} className={fx.core} />
            </g>}
          </>
        )}
        {s.count > 0 && <text x="32" y={s.frozen ? 64 : 66} textAnchor="middle" fontSize={s.count > 99 ? 14 : s.count > 9 ? 18 : 22} fontWeight="800" fill={s.frozen ? "#12406B" : "#4A1B00"}>{s.count}</text>}
      </svg>
      {(grew || thawed) && EMBERS.map(([x, y]) => <i key={x} className={fx.ember} style={{ "--x": `${x}px`, "--y": `${y}px` } as CSSProperties} />)}
    </span>
  );
}

/** Chuỗi buổi của em (thầy chốt 02/01/2027), luật ở lib/points/streak.ts. reviveHref: bài phải nộp bù khi lửa đóng băng */
export function Streak({ streak: s, userId, reviveHref }: { streak: SessionStreak; userId?: string; reviveHref?: string }) {
  const [moment, setMoment] = useState<"grew" | "thawed" | null>(null);
  useEffect(() => {
    const key = `chuoi-buoi:${userId}`;
    const was = s.frozen ? `${s.count}x` : String(s.count);
    try {
      const seen = localStorage.getItem(key);
      if (seen !== null && !s.frozen && s.count > 0) setMoment(seen.endsWith("x") && s.revived ? "thawed" : s.count > parseInt(seen) ? "grew" : null);
    } catch {}
    // Ghi nhớ sau khi em đã kịp thấy lửa bùng; trang dựng lại giữa chừng thì lần sau vẫn hiện
    const t = setTimeout(() => {
      try {
        localStorage.setItem(key, was);
      } catch {}
    }, 1500);
    return () => clearTimeout(t);
  }, [s.count, s.frozen, s.revived, userId]);
  const dead = s.count === 0 && s.lost > 0;
  const urgent = s.total > s.done && !!s.due && /hôm nay$/.test(dueText(s.due));
  const title = s.frozen ? "Lửa đóng băng!" : moment === "thawed" ? "Lửa cháy lại rồi!" : s.count > 0 ? `Chuỗi ${s.count} buổi` : dead ? "Lửa đã tắt" : "Chuỗi buổi của em";
  const chip = s.frozen ? "Còn 1 lượt" : s.revived ? "Đã dùng lượt hồi sinh" : "";
  return (
    <div
      data-testid="home-streak"
      data-state={s.frozen ? "frozen" : dead ? "out" : s.revived ? "revived" : "on"}
      className={cn(
        "flex items-center gap-4 rounded-2xl px-4 py-3 md:w-[216px] md:flex-col md:justify-center md:gap-2 md:px-4 md:py-4 md:text-center",
        s.frozen ? "bg-[linear-gradient(#EAF7FF,#CBE8FC)] text-[#12406B]" : dead ? "bg-[linear-gradient(#F7F4F0,#EBE5DE)] text-[#4B423A]" : "bg-[linear-gradient(#FFF5E1,#FFE6C4)] text-[#5A2A00]",
      )}
    >
      <Flame streak={s} grew={moment === "grew"} thawed={moment === "thawed"} />
      <div className="min-w-0">
        <p className="text-[19px] font-extrabold leading-tight tracking-[-0.01em]">{title}</p>
        {s.total > 0 && (
          <p className="mt-1.5 flex items-center gap-2 text-[13px] font-bold md:justify-center">
            {s.total <= 6 && <span aria-hidden className="flex gap-1">{Array.from({ length: s.total }, (_, i) => <i key={i} className={cn("h-2 w-[18px] rounded-full", s.frozen ? "bg-[#9CCBEC]" : dead ? "bg-[#CFC7BD]" : "bg-[#F0CDA2]")} style={i < s.done ? { background: s.frozen ? "#2C7FC4" : tierOf(s.count)[3] } : undefined} />)}</span>}
            {s.done}/{s.total} bài
          </p>
        )}
        <p suppressHydrationWarning className={cn("mt-1 text-pretty text-[13px] leading-[1.45]", s.frozen ? "text-[#1F5584]" : dead ? "text-[#6A5F54]" : "text-[#7A4B12]", urgent && "font-bold text-[#B22F2A]")}>{streakMessage(s)}</p>
        {s.frozen && reviveHref && (
          <Link href={reviveHref} data-testid="streak-revive" data-sound="click" className="mr-3 mt-2 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#1F6FB5] px-[18px] text-[14.5px] font-bold text-white transition-colors hover:bg-[#175A96] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#7D92F5]">Hồi sinh</Link>
        )}
        {chip && <span className={cn("text-[12px] font-bold", s.frozen ? "text-[#1F5584]" : "mt-1.5 block text-[#8A6233]")}>{chip}</span>}
      </div>
    </div>
  );
}
