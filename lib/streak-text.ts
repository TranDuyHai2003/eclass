import type { SessionStreak } from "@/lib/points/streak";
import { WEEKDAY_SHORT, diffDays, formatDM, formatVnTime, vnDay, weekdayOf } from "@/shared/vn-date";

/** Hạn của một buổi, giờ VN: "18:00 hôm nay", "18:00 ngày mai", "18:00 T5 07/01". Dấu cách không ngắt, để cả cụm nằm trên một dòng */
export function dueText(due: Date, now: Date = new Date()): string {
  const day = vnDay(due);
  const left = diffDays(vnDay(now), day);
  return `${formatVnTime(due)} ${left === 0 ? "hôm nay" : left === 1 ? "ngày mai" : `${WEEKDAY_SHORT[weekdayOf(day)]} ${formatDM(day)}`}`.replace(/ /g, "\u00a0");
}

/** Lửa đổi màu theo mốc buổi, như chuỗi TikTok: [từ buổi, tên màu, ngọn, gốc, lõi, quầng] */
const TIERS = [
  [12, "xanh", "#45BDFF", "#1F5BE0", "#D6F6FF", "rgba(69,189,255,.5)"],
  [8, "tím", "#A678FF", "#5B2FD6", "#F3D6FF", "rgba(150,100,255,.45)"],
  [4, "hồng", "#FF6B95", "#DB1F5C", "#FFD9B8", "rgba(255,90,140,.42)"],
  [0, "cam", "#FF9A2E", "#EF4D1A", "#FFD75E", "rgba(255,170,60,.55)"],
] as const;
export const tierOf = (count: number) => TIERS.find(([from]) => Math.max(1, count) >= from)!;

/** Câu nhắc dưới tên chuỗi */
export function streakMessage(s: SessionStreak, now: Date = new Date()) {
  const left = s.total - s.done;
  const work = `${left} bài${s.done ? " nữa" : ""}${s.due ? ` trước ${dueText(s.due, now)}` : ""}`;
  if (s.frozen) return `Nộp bù ${work} để giữ chuỗi ${s.count}\u00a0buổi.`;
  if (s.total === 0) return s.count > 0 ? "Chưa có bài mới, chuỗi vẫn giữ." : `Nộp đủ bài của buổi tới để thắp ${s.lost > 0 ? "lại " : ""}lửa.`;
  if (s.lit) {
    const next = [...TIERS].reverse().find(([from]) => from > s.count);
    return `Buổi này đã nộp đủ.${next ? ` Thêm ${next[0] - s.count} buổi nữa lửa sang màu ${next[1]}.` : ""}`;
  }
  return `Nộp ${work} để ${s.count > 0 ? `lên ${s.count + 1}\u00a0buổi` : s.lost > 0 ? "thắp lại lửa" : "thắp lửa"}.`;
}
