/** Màn Chào mừng cũ (hai lối phụ huynh / học sinh) đã gộp vào màn Đăng nhập chung (PLAN-dang-nhap-chung) — giữ đường dẫn cho liên kết cũ */
import { Redirect } from "expo-router";

export default function Welcome() {
  return <Redirect href="/login" />;
}
