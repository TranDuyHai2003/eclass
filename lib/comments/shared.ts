/** Hằng số dùng chung máy chủ + giao diện cho báo cáo / chặn bình luận */
export const COMMENT_REPORT_REASONS = [
  { code: "BULLY", label: "Xúc phạm, bắt nạt" },
  { code: "BAD", label: "Tục tĩu, không phù hợp" },
  { code: "PRIVATE", label: "Lộ thông tin cá nhân" },
  { code: "SPAM", label: "Quảng cáo, làm phiền" },
  { code: "OTHER", label: "Lý do khác" },
] as const;
export type CommentReportReason = (typeof COMMENT_REPORT_REASONS)[number]["code"];
export const COMMENT_REPORT_NOTE_MAX = 300;
/** Số lượt báo mỗi người mỗi 24 giờ */
export const COMMENT_REPORTS_PER_DAY = 20;
/** Đủ số người báo (chưa xử lý) → ẩn với mọi học sinh cho tới khi thầy xem */
export const COMMENT_AUTO_HIDE_AT = 3;
/** Số người tối đa một tài khoản chặn được */
export const COMMENT_MAX_BLOCKS = 100;

export const reasonLabel = (code: string) => COMMENT_REPORT_REASONS.find((r) => r.code === code)?.label ?? "Lý do khác";
