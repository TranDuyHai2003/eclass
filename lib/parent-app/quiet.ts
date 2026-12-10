/**
 * Giờ yên lặng của push (PLAN-dot2-3 mục 3.1): 21:30–06:30 giờ VN không đẩy thông báo; dồn tới 06:30.
 * Thuần logic, không DB.
 */
import { addDays, startOfVnDay, vnDay, vnMinuteOfDay } from "@/shared/vn-date";

export const QUIET_START_MIN = 21 * 60 + 30;
export const QUIET_END_MIN = 6 * 60 + 30;

export function inQuietHours(at: Date | number): boolean {
  const m = vnMinuteOfDay(at);
  return m >= QUIET_START_MIN || m < QUIET_END_MIN;
}

/** Thời điểm được gửi: ngay (ngoài giờ yên lặng) hoặc 06:30 VN tiếp theo */
export function sendAfterFor(at: Date | number): Date {
  if (!inQuietHours(at)) return new Date(typeof at === "number" ? at : at.getTime());
  const day = vnMinuteOfDay(at) >= QUIET_START_MIN ? addDays(vnDay(at), 1) : vnDay(at);
  return new Date(startOfVnDay(day).getTime() + QUIET_END_MIN * 60_000);
}
