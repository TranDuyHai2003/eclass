/**
 * Web tự đặt hạn nộp BTVN (thầy 02/01/2027: "bài dạy vào hôm Chủ nhật thì Chủ nhật lần sau sẽ phải nộp"). Phần thuần logic, giờ VN.
 *  - Ngày dạy = buổi học của lớp GẦN lúc đăng bài nhất (thầy hay đăng trước hoặc sau buổi học vài ngày); cách đều thì lấy buổi đã học.
 *  - Hạn = giờ bắt đầu buổi cùng thứ tuần sau. Tuần sau nghỉ hôm đó → buổi học kế tiếp của lớp (gồm học bù).
 *  - Lớp chưa có lịch trên web (hoặc nghỉ dài, không thấy buổi nào) → 7 ngày sau, 23:59.
 */
import { addDays, minutesOf, startOfVnDay, vnDay } from "@/shared/vn-date";
import { sessionsOnDay, type ScheduleItem, type ScheduleOverride } from "@/lib/attendance/schedule";

const MIN = 60_000;
/** Chỉ tìm buổi dạy trong một tuần quanh lúc đăng; tìm buổi nộp trong bốn tuần kể từ ngày nộp */
const NEAR_DAYS = 7;
const AHEAD_DAYS = 28;
/** Em luôn có ít nhất ngần này ngày để làm (vd buổi gần nhất là trước kỳ nghỉ) */
const MIN_DAYS = 3;
/** Khoảng ngày lịch cần đọc quanh lúc đăng */
export const RANGE = { before: NEAR_DAYS, after: NEAR_DAYS * 2 + AHEAD_DAYS };

export function autoDueDate(items: ScheduleItem[], overrides: ScheduleOverride[], now: Date = new Date()): Date {
  const at = (day: string, time: string) => startOfVnDay(day).getTime() + minutesOf(time)! * MIN;
  const today = vnDay(now);
  let taught: { day: string; startTime?: string } = { day: today };
  let best = Infinity;
  for (let i = -NEAR_DAYS; i <= NEAR_DAYS; i++) {
    const day = addDays(today, i);
    for (const s of sessionsOnDay(items, day, overrides)) {
      const gap = Math.max(0, now.getTime() - at(day, s.endTime), at(day, s.startTime) - now.getTime());
      if (gap < best) {
        best = gap;
        taught = { day, startTime: s.startTime };
      }
    }
  }
  const target = addDays(taught.day, 7);
  for (let i = 0; i <= AHEAD_DAYS; i++) {
    const day = addDays(target, i);
    const ss = sessionsOnDay(items, day, overrides);
    // Lớp học hai ca một ngày: nộp vào đúng ca đã học
    const s = ss.find((x) => i === 0 && x.startTime === taught.startTime) ?? ss[0];
    if (s && at(day, s.startTime) - now.getTime() >= MIN_DAYS * 86_400_000) return new Date(at(day, s.startTime));
  }
  return new Date(at(addDays(today, 7), "23:59"));
}
