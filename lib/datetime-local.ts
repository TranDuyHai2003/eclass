/**
 * Giá trị cho <input type="datetime-local"> theo GIỜ MÁY người dùng (khớp với `new Date(value)` khi lưu).
 *
 * 01/12/2026: trình soạn đề dùng `toISOString().slice(0, 16)` (giờ UTC) để hiện hạn nộp, còn khi lưu `new Date(value)`
 * lại hiểu là giờ máy (VN, +7) → MỖI LẦN thầy mở đề rồi bấm Lưu, hạn chung tụt 7 tiếng (23:59 → 16:59 → 09:59 → 02:59 …).
 * Học sinh nộp "đúng hạn thầy đặt" vẫn bị tính trễ, không có xu.
 */
export function toLocalInput(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
