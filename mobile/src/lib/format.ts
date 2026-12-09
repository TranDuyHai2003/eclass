/**
 * Định dạng chữ cho phụ huynh (PLAN mục 8.1): điểm "8,5", ngày "Thứ 4, 09/12", giờ theo Asia/Ho_Chi_Minh
 * bất kể máy đặt múi giờ nào, nhãn hạn tính theo serverTime (không theo đồng hồ máy). Hàm thuần, có test.
 */
import { VN_OFFSET_MS, WEEKDAY_LONG, WEEKDAY_SHORT, addDays, diffDays, formatDM, formatWeekdayDM, vnDay, weekdayOf, type Weekday } from "@/shared/vn-date";
import type { attendanceStatuses } from "@/shared/parent-api";

export type AttendanceStatus = (typeof attendanceStatuses)[number];

const pad = (n: number) => String(n).padStart(2, "0");

/** "8,5" · "10" · "7,25" */
export function fmtScore(score: number | null | undefined): string {
  if (score == null || !Number.isFinite(score)) return "—";
  const rounded = Math.round(score * 100) / 100;
  return String(rounded).replace(".", ",");
}

/** Giờ:phút theo giờ VN, không cần Intl (máy Android cũ có thể thiếu dữ liệu múi giờ) */
export function fmtTime(at: string | number | Date): string {
  const t = new Date(at).getTime() + VN_OFFSET_MS;
  const d = new Date(t);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "17:30 Thứ 4, 09/12" */
export function fmtDateTime(at: string | number | Date): string {
  return `${fmtTime(at)} ${formatWeekdayDM(vnDay(new Date(at)))}`;
}

/** Nhãn ngày tương đối so với hôm nay: "Hôm nay" / "Ngày mai" / "Hôm qua" / "Thứ 6, 11/12" */
export function fmtRelativeDay(day: string, today: string): string {
  const n = diffDays(today, day);
  if (n === 0) return "Hôm nay";
  if (n === 1) return "Ngày mai";
  if (n === -1) return "Hôm qua";
  return formatWeekdayDM(day);
}

/** "Ngày mai (T5 10/12)" — dùng ở câu Buổi tới */
export function fmtNextDay(day: string, today: string): string {
  const n = diffDays(today, day);
  const short = `${WEEKDAY_SHORT[weekdayOf(day)]} ${formatDM(day)}`;
  if (n === 0) return "Hôm nay";
  if (n === 1) return `Ngày mai (${short})`;
  return formatWeekdayDM(day);
}

export type DueLabel = { text: string; tone: "red" | "amber" | "muted" };

/**
 * Nhãn hạn nộp theo giờ server. Chưa nộp + quá hạn → đỏ; còn ≤ 3 ngày → vàng; còn lại → trung tính.
 * `done` = đã nộp (nhãn chỉ nói hạn, không giục).
 */
export function dueLabel(dueAt: string | null, serverTime: string, done: boolean): DueLabel | null {
  if (!dueAt) return null;
  const due = new Date(dueAt);
  const now = new Date(serverTime);
  const dueDay = vnDay(due);
  const today = vnDay(now);
  if (done) return { text: `Hạn nộp: ${formatDM(dueDay)}`, tone: "muted" };
  if (due.getTime() < now.getTime()) return { text: `Đã quá hạn từ ${formatDM(dueDay)}`, tone: "red" };
  const days = diffDays(today, dueDay);
  if (days === 0) return { text: `Hạn nộp: hôm nay, trước ${fmtTime(due)}`, tone: "amber" };
  if (days === 1) return { text: `Hạn nộp: ngày mai, trước ${fmtTime(due)}`, tone: "amber" };
  return { text: `Hạn nộp: còn ${days} ngày (đến ${formatDM(dueDay)})`, tone: days <= 3 ? "amber" : "muted" };
}

/** "Thứ 2, Thứ 4, Thứ 6" */
export function fmtWeekdays(weekdays: Weekday[]): string {
  return [...new Set(weekdays)].sort((a, b) => a - b).map((w) => WEEKDAY_LONG[w]).join(", ");
}

/** Che giữa SĐT: "091***678" */
export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (d.length < 7) return phone;
  return `${d.slice(0, 3)}***${d.slice(-3)}`;
}

/** "Mới nhất lúc 17:30" (hôm nay) hoặc "Mới nhất lúc 17:30 Thứ 3, 08/12" */
export function fmtUpdatedAt(at: number | string | Date, now: number | Date = Date.now()): string {
  const day = vnDay(new Date(at));
  const today = vnDay(new Date(now));
  return day === today ? `Mới nhất lúc ${fmtTime(at)}` : `Mới nhất lúc ${fmtTime(at)} ${formatWeekdayDM(day)}`;
}

/** Chữ cái đầu của tên gọi, cho vòng tròn chữ */
export function initialOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (parts[parts.length - 1] || "?").charAt(0).toUpperCase();
}

/** Ngày hôm qua (dùng ở hoạt động gần đây) */
export function yesterdayOf(today: string) {
  return addDays(today, -1);
}
