/**
 * Ai được vào Tiệm quà, nhiệm vụ, hộp bí ẩn, nhập mã (dùng được cả server lẫn client).
 * - 24/11/2026 (thầy quyết): chỉ học sinh OFFLINE.
 * - 02/12/2026: học sinh ONLINE chỉ có xu khi admin bật "Nhận xu" cho từng bạn (User.xuEnabled, trang Admin → Người dùng);
 *   chưa bật thì không cộng xu và KHÔNG hiện mọi phần xu (chip xu, thẻ xu, Bảng Vàng, Tiệm quà, nhiệm vụ).
 *   Xu vẫn chỉ tính ở khoá của lớp mình (lib/points/xu-eligibility.ts) → bật xu thì cũng cần xếp lớp (vd 12A Online).
 *   Quà hiện vật "chỉ offline" (trao tại lớp) vẫn ẩn với học sinh online.
 * Mở cho mọi học sinh: đổi SHOP_OFFLINE_ONLY = false rồi deploy.
 */
export const SHOP_OFFLINE_ONLY = true;

export function canUseShop(user?: { role?: string | null; studentType?: string | null; xuEnabled?: boolean | null } | null): boolean {
  if (!user?.role) return false;
  if (user.role !== "STUDENT") return true;
  return !SHOP_OFFLINE_ONLY || hasXu(user);
}

/** Học sinh có dùng xu không (được cộng xu, thấy mọi phần xu): offline, hoặc online được admin bật */
export function hasXu(user?: { role?: string | null; studentType?: string | null; xuEnabled?: boolean | null } | null): boolean {
  if (!user?.role) return false;
  if (user.role !== "STUDENT") return false;
  return user.studentType === "OFFLINE" || !!user.xuEnabled;
}
