"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { demoGuard } from "@/lib/demo";
import { writeAiConfig } from "@/lib/ai/config";

/** Admin bật / tắt Trợ lý AI và đặt hạn mức lượt hỏi mỗi ngày (/admin/settings). */
type Result = { success: true; message: string } | { success: false; error: string };

export async function saveAiAssistantConfig(input: unknown): Promise<Result> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "ADMIN") return { success: false, error: "Chỉ quản trị viên mới sửa được." };
  try {
    await writeAiConfig(input, session.user.id);
    revalidatePath("/admin/settings");
    return { success: true, message: "Đã lưu cấu hình Trợ lý AI." };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Không lưu được." };
  }
}
