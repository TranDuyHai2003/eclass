/**
 * Giờ yên lặng của push (Đợt 4, "Luật 2" note app): 22:00–07:00 giờ VN không đẩy thông báo; dồn tới 07:15.
 * (Đợt 2–3 là 21:30–06:30 → 06:30.) Thuần logic, không DB.
 */
import { addDays, startOfVnDay, vnDay, vnMinuteOfDay } from "@/shared/vn-date";

export const QUIET_START_MIN = 22 * 60;
export const QUIET_END_MIN = 7 * 60;
/** Sau giờ yên lặng không gửi đúng 07:00 (đang vội đi làm) mà 07:15 */
export const SEND_AT_MIN = 7 * 60 + 15;

export function inQuietHours(at: Date | number): boolean {
  const m = vnMinuteOfDay(at);
  return m >= QUIET_START_MIN || m < QUIET_END_MIN;
}

/** Thời điểm được gửi: ngay (ngoài giờ yên lặng) hoặc 07:15 VN tiếp theo */
export function sendAfterFor(at: Date | number): Date {
  if (!inQuietHours(at)) return new Date(typeof at === "number" ? at : at.getTime());
  const day = vnMinuteOfDay(at) >= QUIET_START_MIN ? addDays(vnDay(at), 1) : vnDay(at);
  return new Date(startOfVnDay(day).getTime() + SEND_AT_MIN * 60_000);
}
