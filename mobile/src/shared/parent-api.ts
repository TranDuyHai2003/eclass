// FILE CHÉP TỰ ĐỘNG từ ../shared (web) — sửa ở web rồi chạy `npm run sync-shared`, không sửa tại đây.
/**
 * Hợp đồng API app phụ huynh `/api/m/v1` (PLAN mục 7) — zod, TypeScript thuần, dùng chung cho server (kiểm phản hồi
 * trong test) và app (kiểm dữ liệu nhận về). Chỉ THÊM trường, không đổi nghĩa hay xoá trường app đang dùng.
 */
import { z } from "zod";

export const API_PREFIX = "/api/m/v1";
export const TOKEN_PREFIX = "tdp_";

export const errorCodes = [
  "VALIDATION",
  "AUTH_INVALID",
  "SESSION_EXPIRED",
  "CHILD_NOT_FOUND",
  "LINK_CODE_INVALID",
  "LINK_LIMIT",
  "ALREADY_LINKED",
  "PHONE_TAKEN",
  "RATE_LIMITED",
  "UPDATE_REQUIRED",
  "MAINTENANCE",
  "NOT_FOUND",
  "SERVER",
] as const;
export const errorResponse = z.object({ error: z.object({ code: z.enum(errorCodes), message: z.string() }), serverTime: z.string().optional() });
export type ApiErrorCode = (typeof errorCodes)[number];

const iso = z.string().datetime({ offset: true });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const month = z.string().regex(/^\d{4}-\d{2}$/);
const time = z.string().regex(/^\d{2}:\d{2}$/);
export const relations = ["Bố", "Mẹ", "Ông", "Bà", "Người giám hộ", "Khác"] as const;
export const studentTypes = ["ONLINE", "OFFLINE"] as const;
export const attendanceStatuses = ["PRESENT", "LATE", "ABSENT_EXCUSED", "ABSENT_UNEXCUSED"] as const;

// ---- Yêu cầu ----
export const previewRequest = z.object({ code: z.string().min(1).max(20) });
export const registerRequest = z.object({
  name: z.string().min(1).max(100),
  phone: z.string().min(1).max(20),
  password: z.string().min(1).max(72),
  deviceName: z.string().max(80).optional(),
  linkCode: z.string().min(1).max(20),
  relation: z.enum(relations),
});
export const loginRequest = z.object({ phone: z.string().min(1).max(20), password: z.string().min(1).max(72), deviceName: z.string().max(80).optional() });
export const passwordRequest = z.object({ oldPassword: z.string().min(1).max(72), newPassword: z.string().min(1).max(72) });
export const deleteMeRequest = z.object({ password: z.string().min(1).max(72) });
export const linkRequest = z.object({ code: z.string().min(1).max(20), relation: z.enum(relations) });

// ---- Phản hồi ----
const base = { serverTime: iso };

export const configResponse = z.object({
  ...base,
  minVersion: z.string(),
  latestVersion: z.string(),
  maintenance: z.boolean(),
  maintenanceMessage: z.string().nullable(),
  contact: z.object({ phone: z.string(), zalo: z.string().nullable() }),
  scheduleNotice: z.string().nullable(),
});

export const child = z.object({
  id: z.string(),
  name: z.string(),
  /** Tên gọi (từ cuối họ tên) */
  firstName: z.string(),
  className: z.string().nullable(),
  studentType: z.enum(studentTypes),
  avatarUrl: z.string().nullable(),
  relation: z.string(),
});
export const parent = z.object({ id: z.string(), name: z.string(), phone: z.string(), mustChangePassword: z.boolean() });

export const previewResponse = z.object({ ...base, childFirstName: z.string(), childName: z.string(), className: z.string().nullable(), studentType: z.enum(studentTypes) });
export const authResponse = z.object({ ...base, token: z.string(), parent, child: child.optional(), mustChangePassword: z.boolean() });
export const okResponse = z.object({ ...base, ok: z.literal(true) });
export const meResponse = z.object({ ...base, parent, children: z.array(child) });
export const childrenResponse = z.object({ ...base, children: z.array(child) });
export const linkResponse = z.object({ ...base, child });

export const scheduleItem = z.object({ weekday: z.number().int().min(1).max(7), startTime: time, endTime: time, mode: z.enum(studentTypes) });
export const nextSession = z.object({ date: day, weekday: z.number().int(), startTime: time, endTime: time, mode: z.enum(studentTypes), ongoing: z.boolean() });
export const schedule = z.object({ items: z.array(scheduleItem), next: nextSession.nullable(), notice: z.string().nullable() });

export const attendanceDay = z.object({ day, slot: z.number().int(), status: z.enum(attendanceStatuses), note: z.string().nullable(), markedAt: iso });
export const attendanceCounts = z.object({ present: z.number().int(), late: z.number().int(), excused: z.number().int(), unexcused: z.number().int() });
export const attendanceMonth = z.object({
  month,
  days: z.array(attendanceDay),
  counts: attendanceCounts,
  /** (có mặt + muộn) / số buổi đã điểm danh, 0–100; null khi chưa có buổi nào */
  rate: z.number().nullable(),
});
export const attendanceResponse = z.object({ ...base, ...attendanceMonth.shape, schedule, today: day });

export const gradeStates = ["graded", "pending", "not_done", "overdue"] as const;
export const gradeItem = z.object({
  testId: z.string(),
  lessonId: z.string().nullable(),
  title: z.string(),
  courseTitle: z.string(),
  kind: z.enum(["HOMEWORK", "EXAM"]),
  dueAt: iso.nullable(),
  state: z.enum(gradeStates),
  bestScore: z.number().nullable(),
  latestScore: z.number().nullable(),
  attempts: z.number().int(),
  firstSubmittedAt: iso.nullable(),
  latestSubmittedAt: iso.nullable(),
  /** true/false khi có hạn và đã nộp; null khi không có hạn hoặc chưa nộp */
  onTime: z.boolean().nullable(),
  /** Đã có điểm nhưng lần nộp mới đang chờ chấm */
  pendingNew: z.boolean(),
  submissions: z.array(z.object({ at: iso, score: z.number().nullable(), onTime: z.boolean().nullable() })),
});
export const gradesResponse = z.object({
  ...base,
  courses: z.array(z.object({ id: z.string(), title: z.string() })),
  average: z.number().nullable(),
  gradedCount: z.number().int(),
  pendingCount: z.number().int(),
  notDoneCount: z.number().int(),
  items: z.array(gradeItem),
});

export const homeworkStates = ["not_submitted", "overdue", "pending", "passed", "failed"] as const;
export const homeworkItem = z.object({
  lessonId: z.string(),
  title: z.string(),
  courseTitle: z.string(),
  dueAt: iso.nullable(),
  state: z.enum(homeworkStates),
  feedback: z.string().nullable(),
  submittedAt: iso.nullable(),
  attachmentCount: z.number().int(),
  onTime: z.boolean().nullable(),
  review: z.enum(["NONE", "PARTIAL", "FULL"]).nullable(),
});
export const homeworkResponse = z.object({ ...base, items: z.array(homeworkItem), notSubmittedCount: z.number().int(), pendingCount: z.number().int() });

export const activityTypes = ["attendance", "graded", "pending", "homework_result", "homework_submitted", "overdue"] as const;
export const activityItem = z.object({
  at: iso,
  type: z.enum(activityTypes),
  title: z.string(),
  detail: z.string().nullable(),
  /** Mở chi tiết: bài trên web (testId) / bài tập (lessonId) / ngày điểm danh */
  ref: z.object({ kind: z.enum(["test", "homework", "attendance"]), id: z.string() }).nullable(),
});
/** nextBefore: con trỏ mờ (gửi lại y nguyên vào ?before=) */
export const activityResponse = z.object({ ...base, items: z.array(activityItem), nextBefore: z.string().nullable() });

export const attentionItem = z.object({
  /** Mức: red = cần làm ngay, amber = sắp tới */
  level: z.enum(["red", "amber"]),
  type: z.enum(["absent", "late_today", "overdue_test", "overdue_homework", "due_soon_test", "due_soon_homework"]),
  title: z.string(),
  detail: z.string().nullable(),
  ref: z.object({ kind: z.enum(["test", "homework", "attendance"]), id: z.string() }),
});
export const summaryResponse = z.object({
  ...base,
  child,
  today: day,
  schedule,
  /** null khi con học online */
  attendance: z
    .object({
      month,
      counts: attendanceCounts,
      rate: z.number().nullable(),
      markedCount: z.number().int(),
      today: attendanceDay.nullable(),
      last: attendanceDay.nullable(),
    })
    .nullable(),
  grades: z.object({ average: z.number().nullable(), gradedCount: z.number().int(), pendingCount: z.number().int(), notDoneCount: z.number().int(), latest: z.array(gradeItem) }),
  homework: z.object({ notSubmittedCount: z.number().int(), overdueCount: z.number().int(), pendingCount: z.number().int(), latest: z.array(homeworkItem) }),
  attention: z.array(attentionItem),
  activity: z.array(activityItem),
});

export type Config = z.infer<typeof configResponse>;
export type Child = z.infer<typeof child>;
export type Parent = z.infer<typeof parent>;
export type Summary = z.infer<typeof summaryResponse>;
export type AttendanceMonth = z.infer<typeof attendanceResponse>;
export type Grades = z.infer<typeof gradesResponse>;
export type GradeItem = z.infer<typeof gradeItem>;
export type Homework = z.infer<typeof homeworkResponse>;
export type HomeworkItem = z.infer<typeof homeworkItem>;
export type Activity = z.infer<typeof activityResponse>;
export type ActivityItem = z.infer<typeof activityItem>;
export type AttentionItem = z.infer<typeof attentionItem>;
export type Schedule = z.infer<typeof schedule>;
