/**
 * Deep link https://teacherduc.me/p/{mã} (QR trên phiếu cũ): từ 13/12/2026 phụ huynh đăng nhập bằng số điện thoại thầy đã thêm,
 * không dùng mã nữa (PLAN-dang-nhap-sdt) → về điểm vào.
 */
import { Redirect } from "expo-router";

export default function ParentCodeLink() {
  return <Redirect href="/" />;
}
