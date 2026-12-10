/**
 * Giới hạn tốc độ trong bộ nhớ (giống lib/lesson-api.ts): mỗi khoá giữ các mốc thời gian trong cửa sổ.
 * Heroku nhiều dyno thì giới hạn lỏng hơn — chấp nhận ở Đợt 1 (PLAN mục 7).
 */
import { ParentError } from "@/lib/parent/errors";

const buckets = new Map<string, number[]>();
let lastSweep = 0;

export const LIMITS = {
  /** mỗi phiên */
  session: { max: 60, windowMs: 60_000 },
  /** đăng nhập sai theo số điện thoại */
  loginPhone: { max: 5, windowMs: 15 * 60_000 },
  /** đăng nhập / đăng ký / nhập mã theo IP */
  ip: { max: 20, windowMs: 15 * 60_000 },
  /** nhập mã sai theo tài khoản */
  linkParent: { max: 5, windowMs: 15 * 60_000 },
  /** gửi tin nhắn / đơn xin nghỉ theo phụ huynh */
  message: { max: 30, windowMs: 15 * 60_000 },
} as const;

/** Số lần còn lại trong cửa sổ (chưa tính lần này) */
export function remaining(key: string, limit: { max: number; windowMs: number }, now = Date.now()): number {
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < limit.windowMs);
  return Math.max(0, limit.max - arr.length);
}

/** Ghi nhận một lần; vượt giới hạn → RATE_LIMITED */
export function hit(key: string, limit: { max: number; windowMs: number }, now = Date.now(), message = "Bạn thao tác hơi nhanh, hãy thử lại sau ít phút."): void {
  if (now - lastSweep > 5 * 60_000) {
    lastSweep = now;
    for (const [k, arr] of buckets) if (arr.every((t) => now - t > 15 * 60_000)) buckets.delete(k);
  }
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < limit.windowMs);
  if (arr.length >= limit.max) {
    buckets.set(key, arr);
    throw new ParentError("RATE_LIMITED", message);
  }
  arr.push(now);
  buckets.set(key, arr);
}

/** Xoá bộ đếm (đăng nhập đúng → xoá đếm sai của số đó) */
export function clear(key: string) {
  buckets.delete(key);
}

export function resetRateLimitsForTests() {
  buckets.clear();
}
