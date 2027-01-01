/**
 * Banner "Thử thách tuần" ở hộp Bảng Vàng của Tiệm Quà — dựng từ chuỗi tuần thật (lib/points/streak.ts),
 * không bịa sự kiện. Thuần (không Prisma) để test được.
 */
import { getVietnamWeekStart } from "@/lib/ranking/history-engine";
import { POINTS } from "@/lib/points/config";
import type { WeekStreak } from "@/lib/points/streak";

const DAY = 86_400_000;

export interface WeeklyChallenge {
  title: string;
  text: string;
  badge: string;
  done: boolean;
}

/** Số ngày (làm tròn lên) còn lại tới Thứ Hai 00:00 giờ VN tuần sau; tối thiểu 1 */
export function daysLeftInWeek(now: Date = new Date()): number {
  const end = getVietnamWeekStart(now).getTime() + 7 * DAY;
  return Math.max(1, Math.ceil((end - now.getTime()) / DAY));
}

const streakPays = () => Object.values(POINTS.streak.milestones).some((v) => v > 0) || POINTS.streak.every4WeeksAfter12 > 0;

export function weeklyChallenge(s: WeekStreak, now: Date = new Date()): WeeklyChallenge {
  const badge = `Còn ${daysLeftInWeek(now)} ngày`;
  const streak = s.weeks > 0 ? ` Chuỗi hiện tại: ${s.weeks} tuần.` : "";
  if (s.lit) return { title: "Thử thách tuần: đã hoàn thành", text: `Tuần này em đã nộp đủ ${s.total} bài về nhà.${streak}`, badge, done: true };
  if (s.total === 0) return { title: "Thử thách tuần", text: `Tuần này chưa có bài về nhà nào tới hạn.${streak}`, badge, done: false };
  return {
    title: "Thử thách tuần: giữ chuỗi",
    // Thưởng mốc chuỗi tuần mặc định 0 xu từ 26/11 → chỉ hứa thưởng khi admin bật lại (28/11: thầy thấy câu hứa sai)
    text: `Nộp thêm ${s.total - s.done} bài trong tuần này (đang ${s.done}/${s.total}) để chuỗi lên ${s.weeks + 1} tuần${streakPays() ? " và nhận thưởng mốc tuần" : ""}.`,
    badge,
    done: false,
  };
}
