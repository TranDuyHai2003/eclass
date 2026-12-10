"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { demoGuard } from "@/lib/demo";
import { setAiLogFlag } from "@/lib/ai/stats";

type Result = { success: true } | { success: false; error: string };

/** Thầy / admin đánh dấu lượt gợi ý sai ở /teacher/ai-stats (để chỉnh prompt / dữ liệu đoạn video). */
export async function flagAiLogAction(logId: string, flagged: boolean): Promise<Result> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user?.id || (role !== "TEACHER" && role !== "ADMIN")) return { success: false, error: "Chỉ giáo viên mới đánh dấu được." };
  if (typeof logId !== "string" || !logId.trim()) return { success: false, error: "Thiếu mã lượt hỏi." };
  try {
    await setAiLogFlag(logId.trim(), flagged === true);
    revalidatePath("/teacher/ai-stats");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Không lưu được." };
  }
}
