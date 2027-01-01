"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { demoGuard } from "@/lib/demo";
import { BOOK_PATH, REDO_PATH } from "@/lib/redo/config";
import type { RedoAnswer } from "@/lib/redo/logic";
import { questionSheet, type QuestionSheet } from "@/lib/redo/book";
import { isPreview, PREVIEW } from "@/lib/redo/preview";
import { askAgain, practise, putAway, saveCover, saveQuestion, writeNote, type CoverResult, type Practised, type SaveResult } from "@/lib/redo/saved";
import { buyCover, type BuyCoverResult } from "@/lib/redo/shop";
import { answerRedo, keepRedo, noteRedo, type KeepResult, type NoteResult, type RedoResult } from "@/lib/redo/service";

/** Id học sinh đang đăng nhập và đã được duyệt */
async function studentId(): Promise<string | null> {
  const u = (await auth())?.user as { id?: string; role?: string; isApproved?: boolean } | undefined;
  return u?.id && u.role === "STUDENT" && u.isApproved ? u.id : null;
}

const isTeacher = async () => ["ADMIN", "TEACHER"].includes((await auth())?.user?.role ?? "");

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

/** Em bấm "Lưu vào sổ" dưới một câu sai */
export async function keepRedoItem(itemId: string): Promise<KeepResult> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false, error: "Em đăng nhập lại nhé." };
  if (typeof itemId !== "string") return { success: false, error: "Không tìm thấy câu này." };
  const r = await keepRedo(userId, itemId);
  if (r.success) {
    revalidatePath("/");
    revalidatePath(BOOK_PATH);
  }
  return r;
}

/** Em lưu một câu làm đúng vào sổ, sửa lời nhắn hoặc bỏ lưu */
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

/** Thay bìa cho một cuốn trên kệ */
export async function setCover(chapterId: string, color: string): Promise<CoverResult> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false, error: "Em đăng nhập lại nhé." };
  const r = await saveCover(userId, chapterId, color);
  if (r.success) for (const p of [BOOK_PATH, "/"]) revalidatePath(p);
  return r;
}

/** Mua một bìa bằng xu rồi dùng luôn */
export async function buyBookCover(chapterId: string, color: string): Promise<BuyCoverResult> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false, error: "Em đăng nhập lại nhé." };
  try {
    const r = await buyCover(userId, chapterId, color);
    if (r.success) for (const p of [BOOK_PATH, "/", "/rewards"]) revalidatePath(p);
    return r;
  } catch (e) {
    console.error("[redo] buyBookCover", e);
    return { success: false, error: "Chưa mua được, em thử lại nhé." };
  }
}

/** Em ôn một câu trong sổ, hoặc làm câu tương tự của nó. null = em bấm "Chưa làm được" */
export async function practiseQuestion(itemId: string, answer: RedoAnswer | null, twin: boolean): Promise<Practised> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  if (typeof itemId !== "string" || typeof answer !== "object") return { success: false, error: "Không tìm thấy câu này." };
  if (isPreview(itemId)) return (await isTeacher()) ? practise(null, itemId.slice(PREVIEW.length), answer, twin === true) : { success: false, error: "Không tìm thấy câu này." };
  const userId = await studentId();
  if (!userId) return { success: false, error: "Em đăng nhập lại nhé." };
  const r = await practise(userId, itemId, answer, twin === true);
  if (r.success) revalidatePath("/");
  return r;
}

/** Em làm đúng nhưng chưa chắc: ba ngày sau câu quay lại */
export async function askQuestionAgain(itemId: string, twin: boolean) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false as const, error: "Em đăng nhập lại nhé." };
  if (typeof itemId !== "string") return { success: false as const, error: "Không tìm thấy câu này." };
  const r = await askAgain(userId, itemId, twin === true);
  if (r.success) revalidatePath("/");
  return r;
}

/** Em ghi điều cần nhớ sau khi làm sai */
export async function writeBookNote(itemId: string, note: string) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false as const, error: "Em đăng nhập lại nhé." };
  if (typeof itemId !== "string" || typeof note !== "string") return { success: false as const, error: "Không tìm thấy câu này." };
  return writeNote(userId, itemId, note);
}

/** "Em chắc rồi": cất câu khỏi sổ, hoặc lấy lại */
export async function putAwayQuestion(itemId: string, away: boolean) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await studentId();
  if (!userId) return { success: false as const, error: "Em đăng nhập lại nhé." };
  if (typeof itemId !== "string") return { success: false as const, error: "Không tìm thấy câu này." };
  const r = await putAway(userId, itemId, away === true);
  if (r.success) revalidatePath("/");
  return r;
}

/** Mở đề của một câu ngay trong sổ. Thầy xem thử sổ của em (mã có tiền tố xem thử) cũng mở được */
export async function openBookQuestion(itemId: string, twin = false): Promise<QuestionSheet | null> {
  if (typeof itemId !== "string") return null;
  if (isPreview(itemId)) return (await isTeacher()) ? questionSheet(null, itemId.slice(PREVIEW.length), twin === true) : null;
  const userId = await studentId();
  return userId ? questionSheet(userId, itemId, twin === true) : null;
}

/** Làm xong cả lượt: cập nhật số câu ở trang chủ */
export async function finishRedo() {
  revalidatePath("/");
  revalidatePath(REDO_PATH);
}
