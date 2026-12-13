/**
 * Gọi API `/api/m/v1` (PLAN mục 7, 9): header phiên bản / nền tảng / tên máy, quá giờ 10 giây,
 * kiểm phản hồi bằng zod (sai định dạng → không hiện dữ liệu hỏng), lỗi có `code` để app xử lý.
 */
import Constants from "expo-constants";
import { Platform } from "react-native";
import type { ZodType } from "zod";
import { API_PREFIX, errorResponse, type ApiErrorCode } from "@/shared/parent-api";
import { deviceId } from "@/lib/device-id";

export const BASE_URL = (process.env.EXPO_PUBLIC_API_URL || "https://teacherduc.me").replace(/\/$/, "");
export const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";
export const TIMEOUT_MS = 10_000;

export type ClientErrorCode = ApiErrorCode | "NETWORK" | "TIMEOUT" | "BAD_RESPONSE";

export class ApiError extends Error {
  constructor(
    public code: ClientErrorCode,
    message: string,
    public status = 0,
  ) {
    super(message);
    this.name = "ApiError";
  }
  /** Lỗi tạm (mạng, quá giờ, 5xx) → nên tự thử lại */
  get transient() {
    return this.code === "NETWORK" || this.code === "TIMEOUT" || this.code === "SERVER" || this.status >= 500;
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

export function deviceName(): string {
  const name = (Constants as unknown as { deviceName?: string }).deviceName;
  const os = `${Platform.OS === "ios" ? "iOS" : "Android"} ${Platform.Version}`;
  return (name ? `${name} · ${os}` : os).slice(0, 80);
}

/** Lấy token hiện tại — gán từ state/auth để client không phụ thuộc React */
let tokenProvider: () => string | null = () => null;
export function setTokenProvider(fn: () => string | null) {
  tokenProvider = fn;
}

/** Nghe lỗi toàn cục (hết phiên, cần cập nhật, bảo trì) — gate ở _layout đăng ký */
type GlobalHandler = (err: ApiError) => void;
let globalHandler: GlobalHandler = () => {};
export function setGlobalErrorHandler(fn: GlobalHandler) {
  globalHandler = fn;
}

export interface RequestOptions<T> {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  schema: ZodType<T>;
  auth?: boolean;
  signal?: AbortSignal;
  /** Dùng khi gọi từ test / preview: bỏ qua token */
  fetchImpl?: typeof fetch;
}

export async function request<T>(path: string, opts: RequestOptions<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  opts.signal?.addEventListener("abort", () => controller.abort(), { once: true });
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-App-Version": APP_VERSION,
    "X-Platform": Platform.OS,
    // Header chỉ được ASCII: OkHttp (Android) ném lỗi trước khi gửi nếu có "·" / chữ có dấu → app báo nhầm "mất mạng" (bản 1.0.0)
    "X-Device-Name": encodeURIComponent(deviceName()),
  };
  const id = await deviceId();
  if (id) headers["X-Device-Id"] = id;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const token = opts.auth === false ? null : tokenProvider();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(`${BASE_URL}${API_PREFIX}${path}`, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    const aborted = controller.signal.aborted && !opts.signal?.aborted;
    throw new ApiError(aborted ? "TIMEOUT" : "NETWORK", aborted ? "Máy chủ trả lời quá chậm." : "Hãy bật Wi-Fi hoặc 4G rồi bấm Thử lại.");
  }
  let data: unknown = null;
  try {
    data = await res.json(); // phần thân cũng tính trong 10 giây
  } catch {
    clearTimeout(timer);
    if (controller.signal.aborted && !opts.signal?.aborted) throw new ApiError("TIMEOUT", "Máy chủ trả lời quá chậm.");
    if (res.ok) throw new ApiError("BAD_RESPONSE", "Chưa tải được. Hãy thử lại sau.", res.status);
  }
  clearTimeout(timer);
  if (!res.ok) {
    const parsed = errorResponse.safeParse(data);
    const err = parsed.success
      ? new ApiError(parsed.data.error.code, parsed.data.error.message, res.status)
      : new ApiError(res.status >= 500 ? "SERVER" : "BAD_RESPONSE", res.status >= 500 ? "Máy chủ đang gặp sự cố." : "Chưa tải được. Hãy thử lại sau.", res.status);
    if (err.code === "SESSION_EXPIRED" || err.code === "UPDATE_REQUIRED" || err.code === "MAINTENANCE") globalHandler(err);
    throw err;
  }
  const ok = opts.schema.safeParse(data);
  if (!ok.success) {
    if (__DEV__) console.warn("[api] sai định dạng", path, ok.error.issues.slice(0, 3));
    throw new ApiError("BAD_RESPONSE", "Chưa tải được. Hãy thử lại sau.", res.status);
  }
  return ok.data;
}
