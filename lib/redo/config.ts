/** Làm lại câu sai (docs/ai-reviews/lam-lai-cau-sai/PLAN.md) */

/** Sai (lần đầu hay lúc làm lại) thì ba ngày sau câu hiện ra */
export const REDO_DAYS = 3;

/** Giới hạn chung cho các lời nhắc. Sổ vẫn giữ toàn bộ lịch sử. */
export const REMINDER_DAYS = 60;
export const reminderSince = (now: Date) => new Date(now.getTime() - REMINDER_DAYS * 86400_000);

/** Đường dẫn trang làm lại của học sinh */
export const REDO_PATH = "/lam-lai";
/** Các câu nâng cao em tự chọn làm thêm */
export const EXTRA_PATH = "/lam-lai?them=1";
/** Sổ lỗi riêng của từng em */
export const BOOK_PATH = "/lam-lai/so-loi";

/** Loại câu máy chấm được. Câu tự luận phải thầy chấm nên không đưa vào làm lại */
export const REDO_TYPES = ["MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER", "MULTIPLE_CHOICE_GROUP"] as const;

/** Tắt nhanh không cần deploy: đặt REDO_ENABLED=off */
export const isRedoEnabled = () => process.env.REDO_ENABLED !== "off";

/** Các lớp có sổ khi không đặt REDO_CLASSES. Thử ở 12B từ 29/12/2026, thầy mở cho mọi lớp chiều 30/12/2026 */
export const OPEN_CLASSES = "*";

/** REDO_CLASSES = tên lớp như trên web, cách nhau dấu phẩy. Không đặt = OPEN_CLASSES; đặt "*" = mọi lớp */
export function redoClassOpen(className: string | null | undefined): boolean {
  const norm = (s: string) => s.normalize("NFC").trim().toLowerCase();
  const only = (process.env.REDO_CLASSES?.trim() || OPEN_CLASSES).split(",").map(norm).filter(Boolean);
  return only.includes("*") || (!!className && only.includes(norm(className)));
}
