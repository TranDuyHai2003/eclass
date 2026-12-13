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
  "DEVICE_BLOCKED",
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
/** Từ 13/12/2026 chỉ cần số điện thoại (PLAN-dang-nhap-sdt); app 1.0.0 còn gửi password → nhận rồi bỏ qua */
export const loginRequest = z.object({ phone: z.string().min(1).max(20), password: z.string().max(72).optional(), deviceName: z.string().max(80).optional() });
export const passwordRequest = z.object({ oldPassword: z.string().min(1).max(72), newPassword: z.string().min(1).max(72) });
/** Xoá tài khoản: không cần mật khẩu từ 13/12/2026; app cũ gửi password → bỏ qua */
export const deleteMeRequest = z.object({ password: z.string().max(72).optional() });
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
  /** Đợt 4: thầy tắt → app ẩn học phí (thiếu = true, app cũ) */
  canViewBilling: z.boolean().optional(),
});
export const parent = z.object({ id: z.string(), name: z.string(), phone: z.string(), mustChangePassword: z.boolean() });

export const previewResponse = z.object({ ...base, childFirstName: z.string(), childName: z.string(), className: z.string().nullable(), studentType: z.enum(studentTypes) });
export const authResponse = z.object({ ...base, token: z.string(), parent, child: child.optional(), mustChangePassword: z.boolean() });
export const okResponse = z.object({ ...base, ok: z.literal(true) });
/** unread: thêm ở đợt 2 (app cũ bỏ qua) */
export const meResponse = z.object({ ...base, parent, children: z.array(child), unread: z.object({ notifications: z.number().int(), messages: z.number().int() }).optional() });
export const childrenResponse = z.object({ ...base, children: z.array(child) });
export const linkResponse = z.object({ ...base, child });

export const scheduleItem = z.object({ weekday: z.number().int().min(1).max(7), startTime: time, endTime: time, mode: z.enum(studentTypes) });
export const nextSession = z.object({ date: day, weekday: z.number().int(), startTime: time, endTime: time, mode: z.enum(studentTypes), ongoing: z.boolean() });
/** Ngoại lệ lịch (đợt 2): nghỉ một ngày hoặc buổi học bù / thêm */
export const overrideKinds = ["CANCELLED", "EXTRA"] as const;
export const scheduleOverride = z.object({ day, kind: z.enum(overrideKinds), startTime: time.nullable(), endTime: time.nullable(), mode: z.enum(studentTypes).nullable(), note: z.string().nullable() });
export const schedule = z.object({ items: z.array(scheduleItem), next: nextSession.nullable(), notice: z.string().nullable(), overrides: z.array(scheduleOverride) });

export const attendanceDay = z.object({ day, slot: z.number().int(), status: z.enum(attendanceStatuses), note: z.string().nullable(), markedAt: iso });
export const attendanceCounts = z.object({ present: z.number().int(), late: z.number().int(), excused: z.number().int(), unexcused: z.number().int() });
export const attendanceMonth = z.object({
  month,
  days: z.array(attendanceDay),
  counts: attendanceCounts,
  /** (có mặt + muộn) / số buổi đã điểm danh, 0–100; null khi chưa có buổi nào */
  rate: z.number().nullable(),
});
export const leaveStatuses = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;
export const leaveItem = z.object({ id: z.string(), day, reason: z.string(), note: z.string().nullable(), status: z.enum(leaveStatuses), teacherNote: z.string().nullable(), createdAt: iso, decidedAt: iso.nullable() });
export const attendanceResponse = z.object({ ...base, ...attendanceMonth.shape, schedule, today: day, leaves: z.array(leaveItem) });
/** 6 tháng gần nhất, cũ → mới (biểu đồ) */
export const attendanceHistoryResponse = z.object({ ...base, months: z.array(z.object({ month, counts: attendanceCounts, rate: z.number().nullable(), markedCount: z.number().int() })) });
export const leaveCreateRequest = z.object({ day, reason: z.string().min(1).max(40), note: z.string().max(200).optional() });
export const leavesResponse = z.object({ ...base, items: z.array(leaveItem), allowedDays: z.array(day), reasons: z.array(z.string()) });
export const leaveResponse = z.object({ ...base, leave: leaveItem });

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
  type: z.enum(["absent", "late_today", "overdue_test", "overdue_homework", "due_soon_test", "due_soon_homework", "fee_overdue", "fee_due_soon", "leave_pending"]),
  title: z.string(),
  detail: z.string().nullable(),
  ref: z.object({ kind: z.enum(["test", "homework", "attendance", "fee", "leave"]), id: z.string() }),
});
export const remarkItem = z.object({ id: z.string(), period: month, content: z.string(), createdAt: iso, updatedAt: iso });
export const remarksResponse = z.object({ ...base, items: z.array(remarkItem) });
export const feeStatuses = ["paid", "due_soon", "overdue", "unpaid"] as const;
export const feeItem = z.object({
  id: z.string(),
  month,
  amount: z.number().int(),
  paidAmount: z.number().int(),
  dueDay: day.nullable(),
  note: z.string().nullable(),
  paidAt: iso.nullable(),
  status: z.enum(feeStatuses),
  /** Đợt 4 (thiếu ở server cũ): phụ huynh đã báo chuyển lúc, nội dung CK, ảnh VietQR, số buổi đã học / đã điểm danh trong tháng */
  claimedAt: iso.nullable().optional(),
  transferContent: z.string().nullable().optional(),
  qrUrl: z.string().nullable().optional(),
  attended: z.number().int().optional(),
  sessions: z.number().int().optional(),
});
export const bankInfo = z.object({ bankCode: z.string(), account: z.string(), holder: z.string() });
/** hidden: phụ huynh này không được xem học phí (items rỗng); bank: tài khoản nhận (null = đóng trực tiếp) */
export const feesResponse = z.object({ ...base, items: z.array(feeItem), unpaidTotal: z.number().int(), hidden: z.boolean().optional(), bank: bankInfo.nullable().optional() });
export const feeClaimResponse = z.object({ ...base, fee: feeItem });
/** Đợt 4: phụ huynh báo lý do sau buổi vắng (tự ghi nghỉ có phép) */
export const explainRequest = z.object({ day, reason: z.string().min(1).max(40), note: z.string().max(200).optional() });
/** Đợt 4: đón con — thầy báo về muộn, phụ huynh trả lời một chạm */
export const pickupReplies = ["OK", "WAITING"] as const;
export const pickupItem = z.object({
  id: z.string(),
  className: z.string(),
  day,
  minutes: z.number().int(),
  /** Giờ tan mới / giờ tan theo lịch */
  endTime: time,
  originalEndTime: time,
  note: z.string().nullable(),
  at: iso,
  myReply: z.enum(pickupReplies).nullable(),
  childFirstName: z.string(),
});
export const pickupResponse = z.object({ ...base, pickup: pickupItem });
export const pickupReplyRequest = z.object({ reply: z.enum(pickupReplies) });
export const announcementItem = z.object({ id: z.string(), title: z.string(), body: z.string(), pinned: z.boolean(), className: z.string().nullable(), at: iso, read: z.boolean() });
export const announcementsResponse = z.object({ ...base, items: z.array(announcementItem) });
export const notificationTypes = ["attendance", "graded", "homework_result", "announcement", "remark", "leave", "schedule", "fee", "message", "due_soon", "pickup", "digest"] as const;
export const notificationItem = z.object({
  id: z.string(),
  studentId: z.string().nullable(),
  type: z.string(),
  title: z.string(),
  body: z.string(),
  /** { screen, id?, day? } để mở đúng màn */
  data: z.record(z.string(), z.unknown()).nullable(),
  at: iso,
  read: z.boolean(),
});
export const notificationsResponse = z.object({ ...base, items: z.array(notificationItem), nextBefore: z.string().nullable() });
export const notificationsReadRequest = z.object({ ids: z.union([z.array(z.string()).max(200), z.literal("all")]) });
export const deviceRequest = z.object({ expoToken: z.string().min(1).max(200), platform: z.enum(["ios", "android", "web"]), appVersion: z.string().max(20).optional() });
export const deviceDeleteRequest = z.object({ expoToken: z.string().min(1).max(200) });

// ---- Tài khoản web (học sinh, thầy) đăng nhập từ màn Đăng nhập chung (PLAN-dang-nhap-chung) ----
export const webLoginRequest = z.object({ email: z.string().min(3).max(254), password: z.string().min(1).max(72) });
/** handoff: vé 2 phút dùng một lần để WebView nhận cookie phiên web; studentKey: khoá máy để đăng ký nhận thông báo */
export const webLoginResponse = z.object({ ...base, handoff: z.string(), studentKey: z.string(), account: z.object({ name: z.string(), role: z.enum(["STUDENT", "TEACHER", "ADMIN"]) }) });
export const studentDeviceRequest = z.object({ studentKey: z.string().min(1).max(600), expoToken: z.string().min(1).max(200), platform: z.enum(["ios", "android"]), appVersion: z.string().max(20).optional() });
export const messageItem = z.object({ id: z.string(), from: z.enum(["PARENT", "TEACHER"]), text: z.string(), at: iso, read: z.boolean() });
export const messagesResponse = z.object({ ...base, items: z.array(messageItem), nextBefore: z.string().nullable() });
export const messageSendRequest = z.object({ text: z.string().min(1).max(2000) });
export const messageSendResponse = z.object({ ...base, message: messageItem });
export const unread = z.object({ notifications: z.number().int(), messages: z.number().int() });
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
  /** Đợt 2: nhận xét mới nhất (≤ 60 ngày), thông báo chung chưa xem / ghim, học phí đang cần chú ý, số chưa đọc */
  remark: remarkItem.nullable(),
  announcement: announcementItem.nullable(),
  fee: feeItem.nullable(),
  unread,
  /** Đợt 4: lớp về muộn hôm nay (null = không) */
  pickup: pickupItem.nullable().optional(),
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
export type ScheduleOverride = z.infer<typeof scheduleOverride>;
export type LeaveItem = z.infer<typeof leaveItem>;
export type Leaves = z.infer<typeof leavesResponse>;
export type AttendanceHistory = z.infer<typeof attendanceHistoryResponse>;
export type RemarkItem = z.infer<typeof remarkItem>;
export type Remarks = z.infer<typeof remarksResponse>;
export type FeeItem = z.infer<typeof feeItem>;
export type PickupItem = z.infer<typeof pickupItem>;
export type PickupReply = (typeof pickupReplies)[number];
export type Fees = z.infer<typeof feesResponse>;
export type AnnouncementItem = z.infer<typeof announcementItem>;
export type Announcements = z.infer<typeof announcementsResponse>;
export type NotificationItem = z.infer<typeof notificationItem>;
export type Notifications = z.infer<typeof notificationsResponse>;
export type MessageItem = z.infer<typeof messageItem>;
export type Messages = z.infer<typeof messagesResponse>;
export type Unread = z.infer<typeof unread>;
