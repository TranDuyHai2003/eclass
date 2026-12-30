"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { demoGuard } from "@/lib/demo";
import { BOOK_PATH, REDO_PATH } from "@/lib/redo/config";
import type { RedoAnswer } from "@/lib/redo/logic";
import { questionSheet, SAVED, type QuestionSheet } from "@/lib/redo/book";
import { isPreview, PREVIEW } from "@/lib/redo/preview";
import { saveCover, saveQuestion, trySaved, type SavedTry, type SaveResult } from "@/lib/redo/saved";
import { buyCover, type BuyCoverResult } from "@/lib/redo/shop";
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

/** Em lưu một câu bất kỳ vào sổ, sửa lời nhắn hoặc bỏ lưu */
export async function keepQuestion(attemptId: string, questionId: string, keep: boolean, note?: string): Promise<SaveResult> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false, error: "Em đăng nhập lại nhé." };
  if (typeof attemptId !== "string" || typeof questionId !== "string") return { success: false, error: "Không tìm thấy câu này." };
  const r = await saveQuestion(userId, { attemptId, questionId, keep: keep === true, ...(typeof note === "string" ? { note } : {}) });
  if (r.success) {
    revalidatePath("/");
    revalidatePath(BOOK_PATH);
  }
  return r;
}

/** Màu bìa và mục tiêu em tự đặt */
export async function setCover(color: string, goal: string) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false as const, error: "Em đăng nhập lại nhé." };
  const r = await saveCover(userId, color, goal);
  if (r.success) revalidatePath(BOOK_PATH);
  return r;
}

/** Mua một bìa bằng xu rồi dùng luôn */
export async function buyBookCover(color: string): Promise<BuyCoverResult> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false, error: "Em đăng nhập lại nhé." };
  try {
    const r = await buyCover(userId, color);
    if (r.success) for (const p of [BOOK_PATH, "/", "/rewards"]) revalidatePath(p);
    return r;
  } catch (e) {
    console.error("[redo] buyBookCover", e);
    return { success: false, error: "Chưa mua được, em thử lại nhé." };
  }
}

/** Em tự làm lại một câu hay trong sổ */
export async function redoSaved(itemId: string, answer: RedoAnswer): Promise<SavedTry> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false, error: "Em đăng nhập lại nhé." };
  if (typeof itemId !== "string" || !itemId.startsWith(SAVED) || !answer || typeof answer !== "object") return { success: false, error: "Không tìm thấy câu này." };
  const r = await trySaved(userId, itemId.slice(SAVED.length), answer);
  if (r.success && r.correct) revalidatePath(BOOK_PATH);
  return r;
}

/** Mở đề của một câu ngay trong sổ. Thầy xem thử sổ của em (mã có tiền tố xem thử) cũng mở được */
export async function openBookQuestion(itemId: string): Promise<QuestionSheet | null> {
  if (typeof itemId !== "string") return null;
  if (isPreview(itemId)) {
    const role = (await auth())?.user?.role;
    return role === "ADMIN" || role === "TEACHER" ? questionSheet(null, itemId.slice(PREVIEW.length)) : null;
  }
  const userId = await studentId();
  return userId ? questionSheet(userId, itemId) : null;
}

/** Làm xong cả lượt: cập nhật số câu ở trang chủ */
export async function finishRedo() {
  revalidatePath("/");
  revalidatePath(REDO_PATH);
}
