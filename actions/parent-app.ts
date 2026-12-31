"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { demoGuard } from "@/lib/demo";
import { AnnouncementError, createAnnouncement, deleteAnnouncement, updateAnnouncement } from "@/lib/parent-app/announcements";
import { LeaveError, decideLeave } from "@/lib/parent-app/leaves";
import { AttendanceError } from "@/lib/attendance/save-error";
import { saveTopic } from "@/lib/attendance/topics";
import { OverrideError, createOverride, deleteOverride } from "@/lib/parent-app/overrides";
import { RemarkError, saveRemark } from "@/lib/parent-app/remarks";
import { FeeError, deleteFee, fmtVnd, markFeePaid, recordFeePayment, setFees } from "@/lib/parent-app/fees";
import { MessageError, listMessages, markReadByTeacher, sendFromTeacher } from "@/lib/parent-app/messages";
import { PickupError, createPickupNotice, deletePickupNotice, studentPickupPing } from "@/lib/parent-app/pickup";

/**
 * Web làm CMS cho app phụ huynh đợt 2–3 (docs/ai-reviews/parent-app/PLAN-dot2-3.md): duyệt đơn xin nghỉ, nghỉ / học bù,
 * thông báo, nhận xét, học phí, trả lời tin nhắn. Thầy hoặc admin, không phải demo. Mọi hàm trả { success, ... }.
 */
type Fail = { success: false; error: string };
type Ok<T = object> = { success: true } & T;

async function requireTeacher(): Promise<string | null> {
  const s = await auth();
  const u = s?.user;
  if (!u?.id || (u.role !== "TEACHER" && u.role !== "ADMIN")) return null;
  return u.id;
}
const KNOWN = [AttendanceError, AnnouncementError, LeaveError, OverrideError, RemarkError, FeeError, MessageError, PickupError];
function fail(err: unknown): Fail {
  if (KNOWN.some((K) => err instanceof K)) return { success: false, error: (err as Error).message };
  console.error("[parent-app]", err);
  return { success: false, error: "Có lỗi, hãy thử lại." };
}
async function guarded<T>(fn: (teacherId: string) => Promise<T>): Promise<Ok<T> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const teacherId = await requireTeacher();
  if (!teacherId) return { success: false, error: "Chỉ giáo viên mới làm được việc này." };
  try {
    return { success: true, ...(await fn(teacherId)) };
  } catch (err) {
    return fail(err);
  }
}

// ---- Xin nghỉ ----
export async function decideLeaveAction(id: string, status: "APPROVED" | "REJECTED", teacherNote: string | null) {
  return guarded(async (teacherId) => {
    await decideLeave(id, status, teacherNote, teacherId);
    revalidatePath("/teacher/attendance");
    return { message: status === "APPROVED" ? "Đã đồng ý. Phụ huynh được báo ngay." : "Đã từ chối. Phụ huynh được báo ngay." };
  });
}

// ---- Nghỉ / học bù ----
export async function createOverrideAction(input: { classIds: string[]; day: string; kind: "CANCELLED" | "EXTRA"; startTime?: string | null; endTime?: string | null; mode?: "ONLINE" | "OFFLINE" | null; note?: string | null }) {
  return guarded(async (teacherId) => {
    const n = await createOverride({ ...input, createdById: teacherId });
    revalidatePath("/teacher/attendance");
    return { message: input.kind === "CANCELLED" ? `Đã báo nghỉ cho ${n} lớp.` : `Đã thêm buổi học bù cho ${n} lớp.` };
  });
}
export async function deleteOverrideAction(id: string) {
  return guarded(async () => {
    await deleteOverride(id);
    revalidatePath("/teacher/attendance");
    return { message: "Đã xoá." };
  });
}

// ---- Bài sẽ học ----
export async function saveTopicAction(classId: string, day: string, title: string) {
  return guarded(async () => {
    await saveTopic(classId, day, title);
    revalidatePath("/teacher/attendance");
    return {};
  });
}

// ---- Thông báo ----
export async function createAnnouncementAction(input: { title: string; body: string; classId: string | null; pinned: boolean }) {
  return guarded(async (teacherId) => {
    await createAnnouncement({ ...input, createdById: teacherId });
    revalidatePath("/teacher/announcements");
    return { message: "Đã gửi thông báo tới phụ huynh." };
  });
}
export async function updateAnnouncementAction(id: string, input: { title: string; body: string; pinned: boolean }) {
  return guarded(async () => {
    await updateAnnouncement(id, input);
    revalidatePath("/teacher/announcements");
    return { message: "Đã lưu." };
  });
}
export async function deleteAnnouncementAction(id: string) {
  return guarded(async () => {
    await deleteAnnouncement(id);
    revalidatePath("/teacher/announcements");
    return { message: "Đã xoá thông báo." };
  });
}

// ---- Nhận xét ----
export async function saveRemarkAction(input: { studentId: string; period: string; content: string }) {
  return guarded(async (teacherId) => {
    const remark = await saveRemark({ ...input, teacherId });
    revalidatePath("/teacher/parents");
    return { message: "Đã gửi nhận xét tới phụ huynh.", remark };
  });
}

// ---- Học phí ----
export async function setFeesAction(input: { studentIds: string[]; month: string; amount: number; dueDay: string | null; note: string | null }) {
  return guarded(async (teacherId) => {
    const n = await setFees({ ...input, teacherId });
    revalidatePath("/teacher/fees");
    return { message: n === 0 ? "Không có gì thay đổi." : `Đã ghi học phí cho ${n} học sinh, phụ huynh được báo.` };
  });
}
export async function markFeePaidAction(feeId: string, paid: boolean) {
  return guarded(async (teacherId) => {
    await markFeePaid(feeId, paid, teacherId);
    revalidatePath("/teacher/fees");
    return { message: paid ? "Đã ghi nhận đã đóng." : "Đã bỏ đánh dấu." };
  });
}
/** Nhận một phần hoặc đủ; expectedPaid = số đã đóng đang hiện trên trang (chống cộng đôi) */
export async function recordFeePaymentAction(feeId: string, received: number, expectedPaid: number) {
  return guarded(async (teacherId) => {
    const r = await recordFeePayment({ feeId, received, expectedPaid, teacherId });
    revalidatePath("/teacher/fees");
    return { message: r.paid ? "Đã ghi nhận đóng đủ." : `Đã ghi nhận, còn thiếu ${fmtVnd(r.remaining)}.` };
  });
}
export async function deleteFeeAction(feeId: string) {
  return guarded(async () => {
    await deleteFee(feeId);
    revalidatePath("/teacher/fees");
    return { message: "Đã xoá khoản phí." };
  });
}

// ---- Nhắn tin ----
export async function sendMessageAction(threadId: string, text: string) {
  return guarded(async (teacherId) => {
    const message = await sendFromTeacher(threadId, teacherId, text);
    return { message };
  });
}
export async function markThreadReadAction(threadId: string) {
  return guarded(async () => {
    await markReadByTeacher(threadId);
    return {};
  });
}
/** Trang tin cũ hơn của một luồng (nút "Tải thêm tin cũ" ở /teacher/messages) */
export async function listOlderMessagesAction(threadId: string, before: string) {
  return guarded(async () => {
    const { items, nextBefore } = await listMessages(threadId, before);
    return { items, nextBefore };
  });
}

// ---- Đón con (Đợt 4) ----
/** Thầy báo lớp về muộn +10 / +15 phút cho buổi hôm nay → push ngay cho phụ huynh */
export async function createPickupAction(input: { classId: string; minutes: number; note: string | null }) {
  return guarded(async (teacherId) => {
    const pickup = await createPickupNotice({ ...input, teacherId });
    revalidatePath("/teacher/attendance");
    return { message: `Đã báo phụ huynh: lớp tan lúc ${pickup.endTime}.`, pickup };
  });
}
export async function deletePickupAction(id: string) {
  return guarded(async () => {
    await deletePickupNotice(id);
    revalidatePath("/teacher/attendance");
    return { message: "Đã huỷ báo về muộn, phụ huynh được báo lại." };
  });
}
/** Học sinh bấm "Con đang ra cổng" trên trang chủ → push ngay cho bố mẹ (một lần mỗi buổi) */
export async function studentPickupPingAction(): Promise<Ok<{ sent: boolean; message: string }> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const s = await auth();
  const u = s?.user;
  if (!u?.id || u.role !== "STUDENT") return { success: false, error: "Chỉ học sinh mới bấm được." };
  try {
    const r = await studentPickupPing(u.id);
    revalidatePath("/");
    return { success: true, ...r };
  } catch (err) {
    return fail(err);
  }
}
