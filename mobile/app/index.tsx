/**
 * Điểm vào: phụ huynh có phiên → mật khẩu tạm → Đặt mật khẩu mới; chưa có con → Nhập mã; còn lại → Lịch học (trang mở đầu).
 * Không có phiên phụ huynh: máy đã chọn chế độ học sinh → vào thẳng web (PLAN-hoc-sinh.md); còn lại → Chào mừng.
 */
import { Redirect } from "expo-router";
import { useAuth } from "@/state/auth";
import { usePrefs } from "@/state/prefs";

export default function Index() {
  const auth = useAuth();
  const { prefs } = usePrefs();
  if (!auth.token || !auth.parent) return <Redirect href={prefs.studentMode ? "/student" : "/welcome"} />;
  if (auth.parent.mustChangePassword) return <Redirect href="/new-password" />;
  if (auth.children.length === 0) return <Redirect href="/code?mode=add&first=1" />;
  return <Redirect href="/(tabs)" />;
}
