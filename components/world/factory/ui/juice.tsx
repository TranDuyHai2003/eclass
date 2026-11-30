"use client";
/**
 * Juice của thẻ kết quả (UI lượt 2): số đếm tăng dần khi chấm điểm, sao bật từng ngôi (kèm âm chuông tăng dần).
 * Giảm chuyển động → hiện ngay giá trị cuối, không âm dồn.
 */
import { useEffect, useRef, useState } from "react";
import { Star } from "lucide-react";
import { sfx } from "@/lib/world/sfx";

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** giá trị chạy từ 0 → target trong ms (ease-out); target null/NaN → giữ nguyên */
export function useCountUp(target: number | null | undefined, ms = 750): number | null | undefined {
  const [v, setV] = useState<number | null | undefined>(() => (target === null || target === undefined || !Number.isFinite(target) || reduced() ? target : 0));
  useEffect(() => {
    if (target === null || target === undefined || !Number.isFinite(target) || reduced()) {
      setV(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      setV(k >= 1 ? target : target * e);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** số đếm tăng dần, hiển thị qua fmt (đơn vị / dấu phẩy thập phân theo ngôn ngữ) */
export function CountUp({ v, fmt, ms }: { v: number | null | undefined; fmt: (x: number | null | undefined) => string; ms?: number }) {
  const x = useCountUp(v, ms);
  return <>{fmt(x)}</>;
}

/** 3 sao: các ngôi đạt bật lần lượt (delay 180 ms) + chuông cao dần; ngôi chưa đạt mờ */
export function PopStars({ n, size = 15, delay = 260 }: { n: number; size?: number; delay?: number }) {
  const [shown, setShown] = useState(() => (reduced() ? n : 0));
  const done = useRef(false);
  useEffect(() => {
    if (done.current) {
      setShown(n);
      return;
    }
    done.current = true;
    if (reduced() || n <= 0) {
      setShown(n);
      return;
    }
    const ts: number[] = [];
    for (let i = 1; i <= n; i++)
      ts.push(
        window.setTimeout(
          () => {
            setShown(i);
            sfx.chime(i - 1);
          },
          delay + (i - 1) * 180,
        ),
      );
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [n, delay]);
  return (
    <span className="w-fc__stars w-pstars" aria-label={`${n}/3`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={`w-pstar ${i <= shown ? "is-on" : ""}`}>
          <Star size={size} strokeWidth={2.4} fill={i <= shown ? "#ffd27a" : "none"} color={i <= shown ? "#ffd27a" : "rgba(255,255,255,.45)"} />
        </span>
      ))}
    </span>
  );
}
