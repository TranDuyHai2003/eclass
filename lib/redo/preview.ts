/** Mã dòng giả khi thầy "Xem như học sinh": bấm thử được mà không gửi gì lên máy chủ */
export const PREVIEW = "xem-thu:";
export const isPreview = (itemId: string) => itemId.startsWith(PREVIEW);
