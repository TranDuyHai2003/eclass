/** Nhãn / hằng số điểm danh dùng được ở cả client (không import Prisma) */
import type { AttendanceStatus } from "@prisma/client";

export const STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: "Có mặt",
  LATE: "Muộn",
  ABSENT_EXCUSED: "Có phép",
  ABSENT_UNEXCUSED: "Vắng",
};
/** Lời đời thường cho phụ huynh (PLAN mục 8.1) */
export const STATUS_LABEL_PARENT: Record<AttendanceStatus, string> = {
  PRESENT: "Có đi học",
  LATE: "Đi muộn",
  ABSENT_EXCUSED: "Nghỉ có phép",
  ABSENT_UNEXCUSED: "Nghỉ không phép",
};
export const STATUSES: AttendanceStatus[] = ["PRESENT", "LATE", "ABSENT_EXCUSED", "ABSENT_UNEXCUSED"];
export const MAX_NOTE = 200;
