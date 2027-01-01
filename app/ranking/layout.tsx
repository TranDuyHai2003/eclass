import { auth } from "@/auth";
import { redirect } from "next/navigation";

/** Bảng Hunter chỉ dành cho thầy (thầy chốt 01/01/2027). Đặt ở layout để chuyển trang trước khi màn đang tải hiện ra; getRankingData chặn thêm một lần */
export default async function RankingLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "TEACHER" && session.user.role !== "ADMIN") redirect("/");
  return children;
}
