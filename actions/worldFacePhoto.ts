"use server";
/**
 * Ảnh thẻ mặt tự tải — báo cáo (người chơi) và duyệt (giáo viên / admin). docs/ai-reviews/cdn-assets/PLAN.md
 */
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { FacePhotoError, reportFacePhoto, reviewFacePhoto } from "@/lib/world/facePhotoService";

type Result = { success: true } | { success: false; error: string };

/** báo cáo ảnh thẻ mặt của người khác (mã mờ nhận qua realtime) → ảnh về hàng đợi duyệt */
export async function worldReportFacePhoto(file: string): Promise<Result> {
  const s = await auth();
  const uid = s?.user?.id;
  if (!uid) return { success: false, error: "auth" };
  try {
    await reportFacePhoto(uid, String(file));
    return { success: true };
  } catch (e) {
    if (e instanceof FacePhotoError) return { success: false, error: e.code };
    console.error("[face-photo report]", e);
    return { success: false, error: "server" };
  }
}

/** duyệt / từ chối một ảnh (chỉ ADMIN / TEACHER) */
export async function worldReviewFacePhoto(photoId: string, approve: boolean): Promise<Result> {
  const s = await auth();
  const u = s?.user;
  if (!u?.id || (u.role !== "ADMIN" && u.role !== "TEACHER")) return { success: false, error: "forbidden" };
  if (u.isDemo) return { success: false, error: "demo" };
  const ok = await reviewFacePhoto(u.id, String(photoId), !!approve);
  revalidatePath("/teacher/face-photos");
  return ok ? { success: true } : { success: false, error: "gone" };
}
