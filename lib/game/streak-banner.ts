/**
 * Banner chuỗi ở hộp Bảng Vàng của Tiệm Quà, dựng từ chuỗi buổi thật (lib/points/streak.ts), không bịa sự kiện.
 * Thuần (không Prisma) để test được.
 */
import { POINTS } from "@/lib/points/config";
import type { SessionStreak } from "@/lib/points/streak";
import { dueText } from "@/lib/streak-text";

export interface StreakBanner {
  title: string;
  text: string;
  badge: string;
  done: boolean;
}

const streakPays = () => Object.values(POINTS.streak.milestones).some((v) => v > 0) || POINTS.streak.every4WeeksAfter12 > 0;

export function streakBanner(s: SessionStreak, now: Date = new Date()): StreakBanner {
  const left = s.total - s.done;
  const badge = s.due ? `Hạn ${dueText(s.due, now)}` : `${s.count} buổi`;
  const keep = s.count > 0 ? ` Chuỗi hiện tại: ${s.count} buổi.` : "";
  if (s.frozen) return { title: "Lửa đang đóng băng", text: `Nộp bù ${left} bài để giữ chuỗi ${s.count} buổi.`, badge, done: false };
  if (s.lit) return { title: "Buổi này: đã nộp đủ", text: `Em đã nộp đủ ${s.total} bài về nhà.${keep}`, badge, done: true };
  if (s.total === 0) return { title: "Chuỗi nộp bài", text: `Chưa có bài về nhà nào sắp tới hạn.${keep}`, badge, done: false };
  return {
    title: "Giữ chuỗi buổi này",
    // Thưởng mốc mặc định 0 xu từ 26/11 → chỉ hứa thưởng khi admin bật lại (28/11: thầy thấy câu hứa sai)
    text: `Nộp thêm ${left} bài (đang ${s.done}/${s.total}) để chuỗi lên ${s.count + 1} buổi${streakPays() ? " và nhận thưởng mốc" : ""}.`,
    badge,
    done: false,
  };
}
