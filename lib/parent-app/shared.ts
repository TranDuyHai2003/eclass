/**
 * Hằng số đợt 2–3 dùng chung server + component client (không import Prisma — component "use client"
 * import từ đây; import từ leaves.ts / overrides.ts / remarks.ts sẽ kéo Prisma vào trình duyệt và vỡ trang).
 */
export const LEAVE_REASONS = ["Con ốm", "Việc gia đình", "Lý do khác"] as const;
export type LeaveReason = (typeof LEAVE_REASONS)[number];
export const LEAVE_NOTE_MAX = 200;
export const LEAVE_DAYS_AHEAD = 30;

export const OVERRIDE_NOTE_MAX = 120;

export const REMARK_MAX = 1000;
/** Sửa được trong 7 ngày; sau đó tạo bản mới */
export const REMARK_EDIT_DAYS = 7;

export const ANNOUNCEMENT_TITLE_MAX = 120;
export const ANNOUNCEMENT_BODY_MAX = 2000;
export const FEE_NOTE_MAX = 200;
export const MESSAGE_MAX = 2000;
