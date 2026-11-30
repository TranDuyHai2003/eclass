"use client";
/**
 * Juice của thẻ kết quả (UI lượt 2): số đếm tăng dần khi chấm điểm, sao bật từng ngôi (kèm âm chuông tăng dần),
 * nhịp cinematic hoàn thành màn (factoryEvents: cine-start / cine-star / cine-end).
 * Giảm chuyển động → hiện ngay giá trị cuối, không âm dồn.
 */
import { useEffect, useRef, useState } from "react";
import { Star } from "lucide-react";
import { sfx } from "@/lib/world/sfx";
import { onFactoryEvent, useFactoryOutput } from "../factoryEvents";

export const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** giá trị chạy từ giá trị đang hiện (lần đầu: 0) → target trong ms (ease-out); target null/NaN → giữ nguyên */
export function useCountUp(target: number | null | undefined, ms = 750, from0 = true): number | null | undefined {
  const [v, setV] = useState<number | null | undefined>(() => (target === null || target === undefined || !Number.isFinite(target) || reducedMotion() || !from0 ? target : 0));
  const cur = useRef<number>(typeof v === "number" ? v : 0);
  useEffect(() => {
    if (target === null || target === undefined || !Number.isFinite(target) || reducedMotion()) {
      setV(target);
      if (typeof target === "number") cur.current = target;
      return;
    }
    const a = cur.current;
    if (a === target) return setV(target);
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const x = k >= 1 ? target : a + (target - a) * e;
      cur.current = x;
      setV(x);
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

/** cinematic hoàn thành màn: đang chạy? bao nhiêu sao đã bật trong cảnh? vừa chạy xong (sao đã bật rồi)? */
export function useCine(): { active: boolean; lit: number; played: boolean } {
  const [st, setSt] = useState(() => ({ active: useFactoryOutput.getState().cine, lit: 0, played: false }));
  useEffect(
    () =>
      onFactoryEvent((e) => {
        if (e.k === "cine-start") setSt({ active: true, lit: 0, played: false });
        else if (e.k === "cine-star") setSt((s) => ({ ...s, lit: Math.max(s.lit, e.i + 1) }));
        else if (e.k === "cine-end") setSt((s) => ({ active: false, lit: s.lit, played: true }));
      }),
    [],
  );
  // phòng khi lỡ sự kiện kết thúc (đổi màn giữa chừng)
  const live = useFactoryOutput((s) => s.cine);
  return { ...st, active: st.active && live };
}

/**
 * 3 sao: các ngôi đạt bật lần lượt (delay 180 ms) + chuông cao dần; ngôi chưa đạt mờ.
 * `lit` (điều khiển ngoài — nhịp cine-star của cảnh): chỉ bật đúng số ngôi đó, không âm (cảnh đã có tiếng). `instant`: hiện ngay.
 */
export function PopStars({ n, size = 15, delay = 260, lit, instant }: { n: number; size?: number; delay?: number; lit?: number; instant?: boolean }) {
  const [shown, setShown] = useState(() => (reducedMotion() || instant ? n : 0));
  const done = useRef(false);
  useEffect(() => {
    if (lit !== undefined) return;
    if (done.current || instant) {
      setShown(n);
      return;
    }
    done.current = true;
    if (reducedMotion() || n <= 0) {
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
  }, [n, delay, lit, instant]);
  const on = lit !== undefined ? Math.min(n, lit) : shown;
  return (
    <span className={`w-fc__stars w-pstars ${instant ? "is-still" : ""}`} aria-label={`${n}/3`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={`w-pstar ${i <= on ? "is-on" : ""}`}>
          <Star size={size} strokeWidth={2.4} fill={i <= on ? "#ffd27a" : "none"} color={i <= on ? "#ffd27a" : "rgba(255,255,255,.45)"} />
        </span>
      ))}
    </span>
  );
}
