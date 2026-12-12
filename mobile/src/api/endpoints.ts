/** Từng endpoint (PLAN mục 7), kiểu vào/ra lấy từ shared/parent-api.ts */
import { z } from "zod";
import * as S from "@/shared/parent-api";
import { request } from "./client";

export const api = {
  config: (signal?: AbortSignal) => request("/config", { schema: S.configResponse, auth: false, signal }),
  preview: (code: string) => request("/links/preview", { method: "POST", body: { code } satisfies z.infer<typeof S.previewRequest>, schema: S.previewResponse, auth: false }),
  register: (body: z.infer<typeof S.registerRequest>) => request("/auth/register", { method: "POST", body, schema: S.authResponse, auth: false }),
  login: (body: z.infer<typeof S.loginRequest>) => request("/auth/login", { method: "POST", body, schema: S.authResponse, auth: false }),
  logout: () => request("/auth/logout", { method: "POST", schema: S.okResponse }),
  changePassword: (body: z.infer<typeof S.passwordRequest>) => request("/auth/password", { method: "POST", body, schema: S.okResponse }),
  me: (signal?: AbortSignal) => request("/me", { schema: S.meResponse, signal }),
  deleteMe: (password: string) => request("/me", { method: "DELETE", body: { password }, schema: S.okResponse }),
  addChild: (body: z.infer<typeof S.linkRequest>) => request("/links", { method: "POST", body, schema: S.linkResponse }),
  removeChild: (childId: string) => request(`/links/${encodeURIComponent(childId)}`, { method: "DELETE", schema: S.okResponse }),
  summary: (childId: string, signal?: AbortSignal) => request(`/children/${encodeURIComponent(childId)}/summary`, { schema: S.summaryResponse, signal }),
  /** month null → tháng hiện tại theo giờ server */
  attendance: (childId: string, month: string | null, signal?: AbortSignal) =>
    request(`/children/${encodeURIComponent(childId)}/attendance${month ? `?month=${month}` : ""}`, { schema: S.attendanceResponse, signal }),
  grades: (childId: string, signal?: AbortSignal) => request(`/children/${encodeURIComponent(childId)}/grades`, { schema: S.gradesResponse, signal }),
  homework: (childId: string, signal?: AbortSignal) => request(`/children/${encodeURIComponent(childId)}/homework`, { schema: S.homeworkResponse, signal }),
  activity: (childId: string, before: string | null, signal?: AbortSignal) =>
    request(`/children/${encodeURIComponent(childId)}/activity${before ? `?before=${encodeURIComponent(before)}` : ""}`, { schema: S.activityResponse, signal }),
  // ---- Đợt 2–3 ----
  registerDevice: (body: z.infer<typeof S.deviceRequest>) => request("/devices", { method: "POST", body, schema: S.okResponse }),
  // ---- Đăng nhập chung: tài khoản web (học sinh) → chế độ học sinh (PLAN-dang-nhap-chung) ----
  webLogin: (body: z.infer<typeof S.webLoginRequest>) => request("/auth/web-login", { method: "POST", body, schema: S.webLoginResponse, auth: false }),
  studentRegisterDevice: (body: z.infer<typeof S.studentDeviceRequest>) => request("/student/devices", { method: "POST", body, schema: S.okResponse, auth: false }),
  studentRemoveDevice: (expoToken: string) => request("/student/devices", { method: "DELETE", body: { expoToken } satisfies z.infer<typeof S.deviceDeleteRequest>, schema: S.okResponse, auth: false }),
  unregisterDevice: (expoToken: string) => request("/devices", { method: "DELETE", body: { expoToken } satisfies z.infer<typeof S.deviceDeleteRequest>, schema: S.okResponse }),
  notifications: (before: string | null, signal?: AbortSignal) => request(`/notifications${before ? `?before=${encodeURIComponent(before)}` : ""}`, { schema: S.notificationsResponse, signal }),
  readNotifications: (ids: string[] | "all") => request("/notifications/read", { method: "POST", body: { ids } satisfies z.infer<typeof S.notificationsReadRequest>, schema: S.okResponse.extend({ unread: S.unread }) }),
  announcements: (signal?: AbortSignal) => request("/announcements", { schema: S.announcementsResponse, signal }),
  readAnnouncement: (id: string) => request(`/announcements/${encodeURIComponent(id)}/read`, { method: "POST", schema: S.okResponse }),
  leaves: (childId: string, signal?: AbortSignal) => request(`/children/${encodeURIComponent(childId)}/leaves`, { schema: S.leavesResponse, signal }),
  createLeave: (childId: string, body: z.infer<typeof S.leaveCreateRequest>) => request(`/children/${encodeURIComponent(childId)}/leaves`, { method: "POST", body, schema: S.leaveResponse }),
  cancelLeave: (childId: string, leaveId: string) => request(`/children/${encodeURIComponent(childId)}/leaves/${encodeURIComponent(leaveId)}`, { method: "DELETE", schema: S.okResponse }),
  remarks: (childId: string, signal?: AbortSignal) => request(`/children/${encodeURIComponent(childId)}/remarks`, { schema: S.remarksResponse, signal }),
  attendanceHistory: (childId: string, signal?: AbortSignal) => request(`/children/${encodeURIComponent(childId)}/attendance/history`, { schema: S.attendanceHistoryResponse, signal }),
  fees: (childId: string, signal?: AbortSignal) => request(`/children/${encodeURIComponent(childId)}/fees`, { schema: S.feesResponse, signal }),
  messages: (before: string | null, signal?: AbortSignal) => request(`/messages${before ? `?before=${encodeURIComponent(before)}` : ""}`, { schema: S.messagesResponse, signal }),
  sendMessage: (text: string) => request("/messages", { method: "POST", body: { text } satisfies z.infer<typeof S.messageSendRequest>, schema: S.messageSendResponse }),
  readMessages: () => request("/messages/read", { method: "POST", schema: S.okResponse.extend({ unread: S.unread }) }),
  // ---- Đợt 4 ----
  /** Sau buổi vắng: phụ huynh chọn lý do → tự ghi nghỉ có phép */
  explainAbsence: (childId: string, body: z.infer<typeof S.explainRequest>) => request(`/children/${encodeURIComponent(childId)}/attendance/explain`, { method: "POST", body, schema: S.leaveResponse }),
  claimFee: (childId: string, feeId: string) => request(`/children/${encodeURIComponent(childId)}/fees/${encodeURIComponent(feeId)}/claim`, { method: "POST", schema: S.feeClaimResponse }),
  pickup: (id: string, signal?: AbortSignal) => request(`/pickup/${encodeURIComponent(id)}`, { schema: S.pickupResponse, signal }),
  replyPickup: (id: string, reply: S.PickupReply) => request(`/pickup/${encodeURIComponent(id)}/reply`, { method: "POST", body: { reply } satisfies z.infer<typeof S.pickupReplyRequest>, schema: S.pickupResponse }),
};
export type Api = typeof api;
