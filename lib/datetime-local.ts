/**
 * Giá trị cho <input type="datetime-local"> theo GIỜ VIỆT NAM; lưu lại bằng fromLocalInput (cùng giờ VN) → không lệch dù máy đặt múi giờ nào.
 *
 * 01/12/2026: trình soạn đề dùng `toISOString().slice(0, 16)` (giờ UTC) để hiện hạn nộp, còn khi lưu `new Date(value)`
 * lại hiểu là giờ máy (VN, +7) → MỖI LẦN thầy mở đề rồi bấm Lưu, hạn chung tụt 7 tiếng (23:59 → 16:59 → 09:59 → 02:59 …).
 * Học sinh nộp "đúng hạn thầy đặt" vẫn bị tính trễ, không có xu.
 */
export function toLocalInput(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  // Luôn theo GIỜ VIỆT NAM, không theo múi giờ máy (02/12/2026: máy thầy cô đặt sai múi giờ → hạn lưu lệch, vd 02:59 sáng)
  return new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 16);
}

const VN_OFFSET_MS = 7 * 3_600_000;

/** Giá trị ô datetime-local (giờ Việt Nam) → thời điểm thật; rỗng / sai → null */
export function fromLocalInput(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2})?$/.exec(value.trim());
  const d = m ? new Date(`${m[1]}:00+07:00`) : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
