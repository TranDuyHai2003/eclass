/**
 * Ai được vào Tiệm quà, nhiệm vụ, hộp bí ẩn, nhập mã (dùng được cả server lẫn client).
 * - 24/11/2026 (thầy quyết): chỉ học sinh OFFLINE.
 * - 02/12/2026: thêm lớp online theo khối (10 Online, 11A Online, 12A Online, 12B Online — cùng khoá với lớp offline)
 *   → học sinh ONLINE ĐÃ XẾP LỚP được như offline (xu chỉ tính ở khoá của lớp mình, lib/points/xu-eligibility.ts).
 *   Online chưa xếp lớp vẫn chưa có tiệm. Quà hiện vật "chỉ offline" (trao tại lớp) vẫn ẩn với học sinh online.
 * Mở cho mọi học sinh: đổi SHOP_OFFLINE_ONLY = false rồi deploy.
 */
export const SHOP_OFFLINE_ONLY = true;

export function canUseShop(user?: { role?: string | null; studentType?: string | null; classId?: string | null } | null): boolean {
  if (!user?.role) return false;
  if (user.role !== "STUDENT") return true;
  return !SHOP_OFFLINE_ONLY || user.studentType === "OFFLINE" || !!user.classId;
}
