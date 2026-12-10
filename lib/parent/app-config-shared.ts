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
  /** Đợt 4: tài khoản nhận học phí (hiện trong app kèm VietQR); để trống = app chỉ ghi "đóng trực tiếp cho thầy" */
  bankCode: z.string().trim().max(20, "Mã ngân hàng tối đa 20 ký tự (vd MB, VCB, TCB).").nullable(),
  bankAccount: z.string().trim().regex(/^[0-9A-Za-z]{4,30}$/, "Số tài khoản chỉ gồm chữ số / chữ cái (4–30 ký tự).").nullable(),
  accountHolder: z.string().trim().max(80).nullable(),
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
  bankCode: null,
  bankAccount: null,
  accountHolder: null,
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
    bankCode: opt(r.bankCode)?.toUpperCase() ?? null,
    bankAccount: opt(r.bankAccount)?.replace(/[\s.-]/g, "") ?? null,
    accountHolder: opt(r.accountHolder)?.toUpperCase() ?? null,
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu chưa đúng." };
  if (compareVersion(parsed.data.minVersion, parsed.data.latestVersion) > 0) return { ok: false, error: "Phiên bản tối thiểu không được lớn hơn phiên bản mới nhất." };
  const b = parsed.data;
  if ((b.bankCode || b.bankAccount || b.accountHolder) && !(b.bankCode && b.bankAccount && b.accountHolder)) return { ok: false, error: "Tài khoản nhận học phí cần đủ ba ô: ngân hàng, số tài khoản, tên chủ tài khoản (hoặc để trống cả ba)." };
  return { ok: true, data: parsed.data };
}

/** Tài khoản nhận học phí (null khi chưa cấu hình) */
export function bankOf(c: ParentAppConfig): { bankCode: string; account: string; holder: string } | null {
  return c.bankCode && c.bankAccount && c.accountHolder ? { bankCode: c.bankCode, account: c.bankAccount, holder: c.accountHolder } : null;
}
