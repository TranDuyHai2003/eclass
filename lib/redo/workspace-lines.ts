/** Chỉ bỏ phần giấy nháp có nhãn riêng ở cuối câu, giữ nguyên nếu còn chữ phía dưới. */
export function trimWorkspace<T extends { top: number; bottom: number }>(
  segment: T, lines: { top: number; text: string }[],
): T {
  const visible = lines.filter((l) => l.top >= segment.top && l.top < segment.bottom && l.text.trim())
    .sort((a, b) => a.top - b.top);
  const index = visible.findIndex((l) => /^bàilàm[:：]?[.…_·]*$/i.test(l.text.normalize("NFC").replace(/\s/g, "")));
  if (index < 1 || visible.slice(index + 1).some((l) => /[^\s.…_·]/.test(l.text))) return segment;
  const bottom = visible[index].top - 0.2;
  return bottom > segment.top + 2 && bottom < segment.bottom - 1 ? { ...segment, bottom } : segment;
}
