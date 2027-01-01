"use client";

import { useEffect, useState, useMemo } from "react";

export interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isFinished: boolean;
}

/** target null = chưa bắt đầu, chưa xong */
function timeLeftTo(target: number | null): TimeLeft {
  const s = target === null ? 0 : Math.floor((target - Date.now()) / 1000);
  if (s <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, isFinished: target !== null };
  return { days: Math.floor(s / 86400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60, isFinished: false };
}

/** Có số đúng ngay từ lượt vẽ đầu (không nháy "còn 0 ngày"). Chỗ in số phải có suppressHydrationWarning vì máy chủ vẽ sớm hơn vài giây */
export function useCountdown(targetDate: string | Date | null): TimeLeft {
  const [timeLeft, setTimeLeft] = useState<TimeLeft>(() => timeLeftTo(targetDate ? new Date(targetDate).getTime() : null));

  const target = useMemo(() => {
    if (!targetDate) return null;
    return new Date(targetDate).getTime();
  }, [targetDate]);

  useEffect(() => {
    if (!target) return;

    const calculateTimeLeft = () => setTimeLeft(timeLeftTo(target));
    calculateTimeLeft();
    const timer = setInterval(calculateTimeLeft, 1000);

    return () => clearInterval(timer);
  }, [target]);

  return timeLeft;
}
