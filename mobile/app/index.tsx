/** Điểm vào: chưa đăng nhập → Chào mừng; mật khẩu tạm → Đặt mật khẩu mới; chưa có con → Nhập mã; còn lại → Lịch học (trang mở đầu) */
import { Redirect } from "expo-router";
import { useAuth } from "@/state/auth";

export default function Index() {
  const auth = useAuth();
  if (!auth.token || !auth.parent) return <Redirect href="/welcome" />;
  if (auth.parent.mustChangePassword) return <Redirect href="/new-password" />;
  if (auth.children.length === 0) return <Redirect href="/code?mode=add&first=1" />;
  return <Redirect href="/(tabs)" />;
}
