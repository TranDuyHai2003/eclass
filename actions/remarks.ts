"use server";

import { auth } from "@/auth";
import { listRemarksForChild, type RemarkView } from "@/lib/parent-app/remarks";

/** Lịch sử nhận xét của một học sinh (hộp Nhận xét ở trang Phụ huynh). Chỉ thầy / admin. */
export async function getRemarksAction(studentId: string): Promise<{ success: true; items: RemarkView[] } | { success: false; error: string }> {
  const s = await auth();
  const u = s?.user;
  if (!u?.id || (u.role !== "TEACHER" && u.role !== "ADMIN")) return { success: false, error: "Chỉ giáo viên mới xem được." };
  return { success: true, items: await listRemarksForChild(studentId) };
}
