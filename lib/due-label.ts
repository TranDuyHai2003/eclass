/**
 * Nhãn hạn nộp cho học sinh theo NGÀY LỊCH giờ Việt Nam (rà soát 01/12/2026: trước tính "còn < 24 giờ" là "hôm nay"
 * → 20:00 thứ Hai thấy hạn 19:00 thứ Ba ghi "hôm nay 19:00", tưởng đã quá hạn).
 */
const VN = 7 * 3_600_000;
const vnDayIndex = (ms: number) => Math.floor((ms + VN) / 86_400_000);

export function dueLabel(due: Date | string, now: number): { overdue: boolean; text: string } {
  const t = new Date(due).getTime();
  if (t < now) return { overdue: true, text: "Quá hạn" };
  const time = new Date(t).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
  const days = vnDayIndex(t) - vnDayIndex(now);
  if (days === 0) return { overdue: false, text: `hôm nay ${time}` };
  if (days === 1) return { overdue: false, text: `ngày mai ${time}` };
  return { overdue: false, text: `còn ${days} ngày` };
}
