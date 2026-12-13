/**
 * Bọc route `/api/m/v1/*` (PLAN mục 7): bảo trì → 503, app cũ → 426, xác thực phiên, giới hạn tốc độ,
 * lỗi JSON { error: { code, message } }, mọi phản hồi có serverTime và Cache-Control: no-store.
 */
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { ParentError } from "@/lib/parent/errors";
import { compareVersion, readParentAppConfig, type ParentAppConfig } from "@/lib/parent/app-config";
import { LIMITS, hit } from "./rate-limit";
import { authenticate, type SessionCtx } from "./session";
import { hashDeviceId } from "./device";
import { maybeSweep } from "@/lib/parent-app/push";
import { maybeRunDaily } from "@/lib/parent-app/reminders";

export interface ApiReq {
  now: Date;
  ip: string;
  appVersion: string | null;
  platform: string | null;
  deviceName: string | null;
  /** Băm mã máy (header X-Device-Id); app cũ không gửi → null (PLAN-dang-nhap-sdt) */
  deviceHash: string | null;
  config: ParentAppConfig;
  session: SessionCtx;
  /** Đọc JSON và kiểm bằng schema; sai → VALIDATION */
  body<T>(schema: ZodType<T>): Promise<T>;
  query(name: string): string | null;
}

export interface HandleOptions {
  /** Mặc định true: cần Bearer tdp_… */
  auth?: boolean;
  /** Route config vẫn trả lời khi đang bảo trì */
  ignoreMaintenance?: boolean;
  status?: number;
}

const NO_SESSION: SessionCtx = { parentId: "", sessionId: "", mustChangePassword: false };

/** Header chỉ được chứa ASCII (OkHttp trên Android từ chối gửi nếu có "·" hay chữ có dấu) → app gửi encodeURIComponent.
 *  Giải mã ở đây; app 1.0.0 cũ gửi chữ thô / chuỗi không giải mã được thì giữ nguyên. */
export function decodeHeader(v: string | null): string | null {
  if (!v) return v;
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

export function json(data: Record<string, unknown>, status = 200, now: Date = new Date()) {
  return NextResponse.json({ ...data, serverTime: now.toISOString() }, { status, headers: { "Cache-Control": "no-store" } });
}

export function errorJson(code: ParentError["code"], message: string, status: number, now: Date = new Date()) {
  return json({ error: { code, message } }, status, now);
}

export async function handle(req: Request, opts: HandleOptions, fn: (ctx: ApiReq) => Promise<Record<string, unknown>>) {
  const now = new Date();
  try {
    const config = await readParentAppConfig();
    const appVersion = req.headers.get("x-app-version");
    if (appVersion && /^\d+\.\d+\.\d+$/.test(appVersion) && compareVersion(appVersion, config.minVersion) < 0) {
      throw new ParentError("UPDATE_REQUIRED", "Bạn cần cập nhật app lên bản mới để tiếp tục.");
    }
    if (config.maintenance && !opts.ignoreMaintenance) throw new ParentError("MAINTENANCE", config.maintenanceMessage || "App đang được nâng cấp, hãy quay lại sau.");
    // Heroku router nối IP thật vào CUỐI danh sách; phần đầu do client tự gửi được → lấy phần cuối
    const ip = (req.headers.get("x-forwarded-for") || "").split(",").pop()!.trim() || "local";
    let session = NO_SESSION;
    if (opts.auth !== false) {
      session = await authenticate(req.headers.get("authorization"), appVersion, now);
      hit(`session:${session.sessionId}`, LIMITS.session, now.getTime());
    }
    const url = new URL(req.url);
    const ctx: ApiReq = {
      now,
      ip,
      appVersion,
      platform: req.headers.get("x-platform"),
      deviceName: decodeHeader(req.headers.get("x-device-name")),
      deviceHash: hashDeviceId(req.headers.get("x-device-id")),
      config,
      session,
      async body(schema) {
        let raw: unknown;
        try {
          raw = await req.json();
        } catch {
          throw new ParentError("VALIDATION", "Dữ liệu gửi lên chưa đúng.");
        }
        return schema.parse(raw);
      },
      query: (name) => url.searchParams.get(name),
    };
    const data = await fn(ctx);
    // Hàng đợi push + nhắc hằng ngày chạy "nhờ" lưu lượng app (không chờ, không ảnh hưởng phản hồi)
    maybeSweep(now);
    maybeRunDaily(now);
    return json(data, opts.status ?? 200, now);
  } catch (e) {
    if (e instanceof ParentError) return errorJson(e.code, e.message, e.status, now);
    if (e instanceof ZodError) {
      const i = e.issues[0];
      return errorJson("VALIDATION", `Dữ liệu chưa đúng${i ? ` (${i.path.join(".") || "?"}: ${i.message})` : ""}.`, 400, now);
    }
    console.error("[api m]", e);
    return errorJson("SERVER", "Lỗi máy chủ, hãy thử lại sau.", 500, now);
  }
}
