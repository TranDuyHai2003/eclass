/** Lỗi nghiệp vụ điểm danh / lịch học (tách riêng để plan.ts và save.ts cùng dùng, không import vòng) */
export class AttendanceError extends Error {
  constructor(message: string, public readonly code: "VALIDATION" | "CONFLICT" | "NOT_FOUND" = "VALIDATION") {
    super(message);
  }
}
