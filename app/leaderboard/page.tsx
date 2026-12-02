import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { isPointsEnabled } from "@/lib/points/config";
import { canUseShop } from "@/lib/points/shop-access";

/**
 * Bảng Vàng chỉ nằm trong Tiệm quà (thầy yêu cầu 28/11/2026): ai vào được tiệm → hộp Bảng Vàng trong tiệm.
 * 02/12/2026: học sinh online chưa được bật "Nhận xu" không thấy mọi phần xu → về trang chủ (trang Bảng Vàng riêng cũ đã bỏ).
 */
export default async function LeaderboardPage() {
  if (!isPointsEnabled()) notFound();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  redirect(canUseShop(session.user) ? "/rewards#bang-vang" : "/");
}
