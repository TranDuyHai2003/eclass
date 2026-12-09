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
};
export type Api = typeof api;
