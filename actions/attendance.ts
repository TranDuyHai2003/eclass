"use server";

import { revalidatePath } from "next/cache";
import type { AttendanceStatus } from "@prisma/client";
import { auth } from "@/auth";
import { demoGuard } from "@/lib/demo";
import { AttendanceError, saveAttendance, saveSchedule } from "@/lib/attendance/save";
import { clearPlan, setPlan } from "@/lib/attendance/plan";

/**
 * Điểm danh & lịch học (09/12/2026, docs/ai-reviews/parent-app/PLAN.md). Thầy hoặc admin, không phải demo.
 */
type Result<T = object> = ({ success: true; message: string } & T) | { success: false; error: string; code?: string };

async function requireTeacher() {
  const session = await auth();
  const u = session?.user;
  if (!u?.id || (u.role !== "TEACHER" && u.role !== "ADMIN")) return null;
  return u.id;
}

function fail(err: unknown): { success: false; error: string; code?: string } {
  if (err instanceof AttendanceError) return { success: false, error: err.message, code: err.code };
  console.error("[attendance]", err);
  return { success: false, error: "Không lưu được, hãy thử lại." };
}

export async function saveAttendanceAction(input: {
  classId: string;
  day: string;
  slot?: number;
  rows: { studentId: string; status: AttendanceStatus; note?: string | null }[];
  expectedUpdatedAt: string | null;
}): Promise<Result<{ updatedAt: string }>> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await requireTeacher();
  if (!userId) return { success: false, error: "Chỉ giáo viên mới điểm danh được." };
  try {
    const r = await saveAttendance({ ...input, userId });
    revalidatePath("/teacher/attendance");
    return { success: true, message: "Đã lưu điểm danh.", updatedAt: r.updatedAt };
  } catch (err) {
    return fail(err);
  }
}

export async function saveScheduleAction(input: { classId: string; items: { weekday: number; startTime: string; endTime: string; mode: "ONLINE" | "OFFLINE" }[] }): Promise<Result> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await requireTeacher();
  if (!userId) return { success: false, error: "Chỉ giáo viên mới sửa lịch học được." };
  try {
    await saveSchedule({ classId: input.classId, items: input.items, userId });
    revalidatePath("/teacher/attendance");
    return { success: true, message: "Đã lưu lịch học." };
  } catch (err) {
    return fail(err);
  }
}

/** Lịch riêng của một học sinh (PLAN-lich-rieng): học chéo ca / chỉ học vài buổi */
export async function setStudentPlanAction(input: { studentId: string; slots: { classId: string; weekday: number }[] }): Promise<Result<{ custom: boolean }>> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await requireTeacher();
  if (!userId) return { success: false, error: "Chỉ giáo viên mới sửa lịch học được." };
  try {
    const r = await setPlan(input.studentId, input.slots, userId);
    revalidatePath("/teacher/attendance");
    return { success: true, message: r.custom ? "Đã lưu lịch riêng." : "Các buổi đã chọn trùng lịch lớp của em, em học theo lịch lớp.", custom: r.custom };
  } catch (err) {
    return fail(err);
  }
}

export async function clearStudentPlanAction(input: { studentId: string }): Promise<Result> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const userId = await requireTeacher();
  if (!userId) return { success: false, error: "Chỉ giáo viên mới sửa lịch học được." };
  try {
    await clearPlan(input.studentId);
    revalidatePath("/teacher/attendance");
    return { success: true, message: "Em đã về học theo lịch lớp." };
  } catch (err) {
    return fail(err);
  }
}
