// FILE CHÉP TỰ ĐỘNG từ ../shared (web) — sửa ở web rồi chạy `npm run sync-shared`, không sửa tại đây.
/**
 * Ngày lịch theo GIỜ VIỆT NAM, dạng chuỗi "YYYY-MM-DD" — thuần TypeScript, dùng chung cho web, API và app phụ huynh.
 * Lý do dùng chuỗi: dự án từng nhiều lần lệch 7 tiếng khi dùng Date (lib/datetime-local.ts, lib/due-label.ts);
 * với điểm danh, sai một ngày là phụ huynh thấy "vắng" vào hôm con có đi học.
 */
export const VN_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_RE = /^\d{4}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Thứ trong tuần: 1 = Thứ 2 … 6 = Thứ 7, 7 = Chủ nhật */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const WEEKDAY_SHORT: Record<Weekday, string> = { 1: "T2", 2: "T3", 3: "T4", 4: "T5", 5: "T6", 6: "T7", 7: "CN" };
export const WEEKDAY_LONG: Record<Weekday, string> = { 1: "Thứ 2", 2: "Thứ 3", 3: "Thứ 4", 4: "Thứ 5", 5: "Thứ 6", 6: "Thứ 7", 7: "Chủ nhật" };

const pad = (n: number) => String(n).padStart(2, "0");

/** Số ngày kể từ 1970-01-01 của một ngày lịch (UTC, không phụ thuộc múi giờ máy) */
function dayIndexOf(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}
function dayOfIndex(idx: number): string {
  const d = new Date(idx * DAY_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Ngày lịch giờ VN của một thời điểm */
export function vnDay(at: Date | number = Date.now()): string {
  const ms = typeof at === "number" ? at : at.getTime();
  return dayOfIndex(Math.floor((ms + VN_OFFSET_MS) / DAY_MS));
}

/** Tháng "YYYY-MM" giờ VN của một thời điểm */
export function vnMonth(at: Date | number = Date.now()): string {
  return vnDay(at).slice(0, 7);
}

/** Số phút kể từ 0:00 giờ VN của một thời điểm (0–1439) */
export function vnMinuteOfDay(at: Date | number = Date.now()): number {
  const ms = typeof at === "number" ? at : at.getTime();
  return Math.floor(((ms + VN_OFFSET_MS) % DAY_MS) / 60_000);
}

/** "HH:mm" → số phút; chuỗi sai → null */
export function minutesOf(time: string): number | null {
  if (!TIME_RE.test(time)) return null;
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Chuỗi ngày hợp lệ và có thật (không nhận 2026-02-30) */
export function isValidDay(day: unknown): day is string {
  if (typeof day !== "string" || !DAY_RE.test(day)) return false;
  return dayOfIndex(dayIndexOf(day)) === day;
}

export function isValidMonth(month: unknown): month is string {
  return typeof month === "string" && MONTH_RE.test(month) && isValidDay(`${month}-01`);
}

export function addDays(day: string, n: number): string {
  return dayOfIndex(dayIndexOf(day) + n);
}

/** Số ngày từ a tới b (b − a) */
export function diffDays(a: string, b: string): number {
  return dayIndexOf(b) - dayIndexOf(a);
}

export function weekdayOf(day: string): Weekday {
  // 1970-01-01 là thứ Năm (getUTCDay 4); 0 = CN → 7
  const js = new Date(dayIndexOf(day) * DAY_MS).getUTCDay();
  return (js === 0 ? 7 : js) as Weekday;
}

/** Mọi ngày của một tháng "YYYY-MM", theo thứ tự */
export function daysOfMonth(month: string): string[] {
  const first = `${month}-01`;
  const out: string[] = [];
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) out.push(d);
  return out;
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** Thời điểm bắt đầu (0:00 giờ VN) của một ngày, dạng Date */
export function startOfVnDay(day: string): Date {
  return new Date(dayIndexOf(day) * DAY_MS - VN_OFFSET_MS);
}

/** "09/12" */
export function formatDM(day: string): string {
  const [, m, d] = day.split("-");
  return `${d}/${m}`;
}
/** "09/12/2026" */
export function formatDMY(day: string): string {
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${y}`;
}
/** "Thứ 4, 09/12" */
export function formatWeekdayDM(day: string): string {
  return `${WEEKDAY_LONG[weekdayOf(day)]}, ${formatDM(day)}`;
}
/** "Tháng 12/2026" */
export function formatMonth(month: string): string {
  const [y, m] = month.split("-");
  return `Tháng ${Number(m)}/${y}`;
}
/** Giờ:phút VN của một thời điểm, "18:05" */
export function formatVnTime(at: Date | string | number): string {
  return new Date(at).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
}
/** "18:05 09/12" */
export function formatVnDateTime(at: Date | string | number): string {
  return `${formatVnTime(at)} ${formatDM(vnDay(new Date(at)))}`;
}
