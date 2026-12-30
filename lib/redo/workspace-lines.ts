/** Chỉ bỏ phần giấy nháp có nhãn riêng ở cuối câu, giữ nguyên nếu còn chữ phía dưới. */
export function trimWorkspace<T extends { top: number; bottom: number }>(
  segment: T, lines: { top: number; baseline?: number; text: string }[],
): T {
  // Tử số ở câu kế có thể nhô qua mốc cắt. Dùng tâm dòng để xác định
  // dòng thuộc câu nào, vẫn dùng mép trên để cắt trước nhãn Bài làm.
  const visible = lines.filter((l) => l.top >= segment.top &&
    (l.top + (l.baseline ?? l.top)) / 2 < segment.bottom && l.text.trim())
    .sort((a, b) => a.top - b.top);
  const index = visible.findIndex((l) => /^bàilàm[:：]?[.…_·]*$/i.test(l.text.normalize("NFC").replace(/\s/g, "")));
  if (index < 1 || visible.slice(index + 1).some((l) => /[^\s.…_·]/.test(l.text))) return segment;
  const bottom = visible[index].top - 0.2;
  return bottom > segment.top + 2 && bottom < segment.bottom - 1 ? { ...segment, bottom } : segment;
}

/** Dòng chấm chỉ cao một hai hàng, chữ "Bài làm" khoảng sáu hàng; mực liền nhau cao hơn thế là hình vẽ hoặc khung, không được cắt. */
export function hasDrawing(ink: readonly boolean[], limit = 8): boolean {
  let run = 0;
  return ink.some((on) => (run = on ? run + 1 : 0) > limit);
}
