"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { demoGuard } from "@/lib/demo";
import { BOOK_PATH, REDO_PATH } from "@/lib/redo/config";
import type { RedoAnswer } from "@/lib/redo/logic";
import { answerRedo, noteRedo, type NoteResult, type RedoResult } from "@/lib/redo/service";

/** Id học sinh đang đăng nhập và đã được duyệt */
async function studentId(): Promise<string | null> {
  const u = (await auth())?.user as { id?: string; role?: string; isApproved?: boolean } | undefined;
  return u?.id && u.role === "STUDENT" && u.isApproved ? u.id : null;
}

/** Học sinh nộp một câu làm lại (null = chưa làm được) */
export async function submitRedo(itemId: string, answer: RedoAnswer | null): Promise<RedoResult> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false, error: "Em đăng nhập lại nhé." };
  if (typeof itemId !== "string") return { success: false, error: "Không tìm thấy câu này." };
  return answerRedo(userId, itemId, answer && typeof answer === "object" ? answer : null);
}

/** Học sinh ghi lý do sai của một câu */
export async function saveRedoNote(itemId: string, reason: string, note: string, asked?: string): Promise<NoteResult> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false, error: "Em đăng nhập lại nhé." };
  if (typeof itemId !== "string" || typeof reason !== "string") return { success: false, error: "Không tìm thấy câu này." };
  const r = await noteRedo(userId, itemId, { reason, note: typeof note === "string" ? note : "", ...(typeof asked === "string" ? { asked } : {}) });
  if (r.success) {
    revalidatePath("/");
    revalidatePath(BOOK_PATH);
  }
  return r;
}

/** Làm xong cả lượt: cập nhật số câu ở trang chủ */
export async function finishRedo() {
  revalidatePath("/");
  revalidatePath(REDO_PATH);
}
