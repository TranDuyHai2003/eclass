/** Cấu hình app phụ huynh — phần thuần (schema, mặc định, kiểm) dùng được ở client, không import Prisma */
import { z } from "zod";

const VERSION_RE = /^\d+\.\d+\.\d+$/;
const PHONE_RE = /^[0-9 .]{8,20}$/;

export const parentAppConfigSchema = z.object({
  contactPhone: z.string().trim().regex(PHONE_RE, "Số điện thoại liên hệ chỉ gồm chữ số, khoảng trắng hoặc dấu chấm (8–20 ký tự)."),
  contactZalo: z.string().trim().max(200).nullable(),
  scheduleNotice: z.string().trim().max(300, "Ghi chú lịch học tối đa 300 ký tự.").nullable(),
  maintenance: z.boolean(),
  maintenanceMessage: z.string().trim().max(300, "Lời nhắn bảo trì tối đa 300 ký tự.").nullable(),
  minVersion: z.string().trim().regex(VERSION_RE, "Phiên bản phải dạng 1.2.3."),
  latestVersion: z.string().trim().regex(VERSION_RE, "Phiên bản phải dạng 1.2.3."),
  attendanceOnline: z.boolean(),
});
export type ParentAppConfig = z.infer<typeof parentAppConfigSchema>;

export const DEFAULT_PARENT_APP_CONFIG: ParentAppConfig = {
  contactPhone: "024 8999 8668",
  contactZalo: null,
  scheduleNotice: null,
  maintenance: false,
  maintenanceMessage: null,
  minVersion: "1.0.0",
  latestVersion: "1.0.0",
  attendanceOnline: false,
};

export const PARENT_APP_CONFIG_KEY = "parentApp";

/** So sánh "1.2.3": âm nếu a < b */
export function compareVersion(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

/** Chuẩn hoá đầu vào từ form (chuỗi rỗng → null) rồi kiểm. Lỗi → câu tiếng Việt đầu tiên. */
export function normalizeParentAppConfig(input: unknown): { ok: true; data: ParentAppConfig } | { ok: false; error: string } {
  const r = (input ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
  const opt = (v: unknown) => (str(v).trim() ? str(v).trim() : null);
  const parsed = parentAppConfigSchema.safeParse({
    contactPhone: str(r.contactPhone),
    contactZalo: opt(r.contactZalo),
    scheduleNotice: opt(r.scheduleNotice),
    maintenance: r.maintenance === true || r.maintenance === "true" || r.maintenance === "on",
    maintenanceMessage: opt(r.maintenanceMessage),
    minVersion: str(r.minVersion),
    latestVersion: str(r.latestVersion),
    attendanceOnline: r.attendanceOnline === true || r.attendanceOnline === "true" || r.attendanceOnline === "on",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu chưa đúng." };
  if (compareVersion(parsed.data.minVersion, parsed.data.latestVersion) > 0) return { ok: false, error: "Phiên bản tối thiểu không được lớn hơn phiên bản mới nhất." };
  return { ok: true, data: parsed.data };
}
