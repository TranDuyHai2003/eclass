"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { demoGuard } from "@/lib/demo";
import { blockUser, CommentModerationError, isStaff, listBlocked, reportComment, resolveCommentReports, unblockUser } from "@/lib/comments/moderation";

/**
 * Báo cáo / chặn trong phần bình luận. Cố ý KHÔNG gọi demoGuard ở ba việc của người xem: tài khoản chỉ xem là tài khoản
 * Google Play / App Store dùng để duyệt app, họ phải thử được hai nút này. Lượt báo của họ không tính vào ngưỡng tự ẩn.
 */
type Result = { success: true } | { success: false; error: string };

async function run(fn: (userId: string) => Promise<void>): Promise<Result> {
  const session = await auth();
  if (!session?.user?.id) return { success: false, error: "Em cần đăng nhập." };
  try {
    await fn(session.user.id);
    // Số bình luận trên tab do máy chủ dựng → làm mới trang đang mở
    revalidatePath("/watch/[lessonId]/(bai)", "page");
    return { success: true };
  } catch (e) {
    if (e instanceof CommentModerationError) return { success: false, error: e.message };
    console.error("comment moderation:", e);
    return { success: false, error: "Không thực hiện được, em thử lại nhé." };
  }
}

export async function reportCommentAction(commentId: string, reason: string, note?: string): Promise<Result> {
  return run((uid) => reportComment(uid, String(commentId), String(reason), typeof note === "string" ? note : null));
}

export async function blockUserAction(userId: string): Promise<Result> {
  return run((uid) => blockUser(uid, String(userId)));
}

export async function unblockUserAction(userId: string): Promise<Result> {
  return run((uid) => unblockUser(uid, String(userId)));
}

export async function getBlockedUsers(): Promise<{ id: string; name: string }[]> {
  const session = await auth();
  return session?.user?.id ? listBlocked(session.user.id) : [];
}

/** Thầy / admin: giữ lại hoặc xoá bình luận bị báo cáo */
export async function resolveCommentReportsAction(commentId: string, action: "keep" | "delete"): Promise<Result> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const session = await auth();
  if (!session?.user?.id || !isStaff(session.user.role)) return { success: false, error: "Chỉ thầy cô mới làm được việc này." };
  if (action !== "keep" && action !== "delete") return { success: false, error: "Yêu cầu không hợp lệ." };
  if (!(await resolveCommentReports(session.user.id, String(commentId), action))) return { success: false, error: "Bình luận đã được xử lý hoặc đã bị xoá." };
  revalidatePath("/teacher/comment-reports");
  return { success: true };
}
