/**
 * Cổng "Bật thông báo" (Đợt 4, "Luật 1" note app): app chỉ có ý nghĩa khi nhận được thông báo của thầy, nên khi có phiên
 * và chưa cấp quyền thì chặn bằng một màn giải thích. Android: không có nút bỏ qua. iOS: Apple (4.5.4) cấm bắt buộc push →
 * có dòng "Để sau" nhỏ. Thuần, có test.
 */
import type { PermState } from "./push";

export type GateMode = "none" | "ask" | "settings";

export function notificationGate(p: { state: PermState | null; platform: string; canPush: boolean; skipped: boolean }): GateMode {
  if (!p.canPush || p.state === null || p.state === "granted" || p.state === "unavailable") return "none";
  if (p.platform === "ios" && p.skipped) return "none";
  return p.state === "undetermined" ? "ask" : "settings";
}

/** Có hiện dòng "Để sau" không (chỉ iOS) */
export const canSkipGate = (platform: string) => platform === "ios";
