"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { demoGuard } from "@/lib/demo";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { activeCodeOf, createLinkCode, createLinkCodes } from "@/lib/parent/link-code";
import { getParentsOfStudent, setCanViewBilling, unlink } from "@/lib/parent/links";
import { addParentByPhone, resetParentPassword, revokeSessions } from "@/lib/parent/account";
import { unblockDevice } from "@/lib/parent-api/device";
import { formatLinkCode, linkCodeUrl } from "@/lib/parent/shared";
import { qrSvg } from "@/lib/parent/qr";
import { writeParentAppConfig } from "@/lib/parent/app-config";

/**
 * Web làm CMS cho app phụ huynh (PLAN mục 8.4 / 8.5): thầy tạo mã, in phiếu, gỡ phụ huynh, đặt lại mật khẩu;
 * học sinh tự tạo mã / gỡ; admin sửa cấu hình app.
 */
type Fail = { success: false; error: string };
type Ok<T> = { success: true } & T;

async function me() {
  const s = await auth();
  return s?.user?.id ? s.user : null;
}
const isTeacher = (u: { role?: string } | null) => !!u && (u.role === "TEACHER" || u.role === "ADMIN");
function fail(err: unknown): Fail {
  if (err instanceof ParentError) return { success: false, error: err.message };
  console.error("[parent]", err);
  return { success: false, error: "Có lỗi, hãy thử lại." };
}

export interface SlipData {
  studentId: string;
  studentName: string;
  className: string | null;
  /** "K7MX-4P2Q" */
  code: string;
  /** ISO */
  expiresAt: string;
  qrSvg: string;
}

async function slipOf(studentId: string, code: string, expiresAt: Date): Promise<SlipData> {
  const s = await prisma.user.findUnique({ where: { id: studentId }, select: { name: true, studyClass: { select: { name: true } } } });
  return { studentId, studentName: s?.name || "Học sinh", className: s?.studyClass?.name ?? null, code: formatLinkCode(code), expiresAt: expiresAt.toISOString(), qrSvg: await qrSvg(linkCodeUrl(code)) };
}

/** Thầy tạo mã cho một học sinh → phiếu (mã chỉ hiện lần này) */
export async function createLinkCodeAction(studentId: string): Promise<Ok<{ slip: SlipData }> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const u = await me();
  if (!isTeacher(u)) return { success: false, error: "Chỉ giáo viên mới tạo được mã." };
  try {
    const c = await createLinkCode(studentId, u!.id!);
    revalidatePath("/teacher/parents");
    return { success: true, slip: await slipOf(studentId, c.code, c.expiresAt) };
  } catch (err) {
    return fail(err);
  }
}

/** Thầy in phiếu cả lớp: tạo mã mới cho mọi học sinh đã duyệt của lớp (mã cũ chưa dùng bị thu hồi) */
export async function createClassLinkCodesAction(classId: string): Promise<Ok<{ slips: SlipData[] }> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const u = await me();
  if (!isTeacher(u)) return { success: false, error: "Chỉ giáo viên mới tạo được mã." };
  try {
    const students = await prisma.user.findMany({ where: { classId, role: "STUDENT", isApproved: true, isDemo: false }, select: { id: true } });
    const codes = await createLinkCodes(students.map((s) => s.id), u!.id!);
    const slips: SlipData[] = [];
    for (const c of codes) slips.push(await slipOf(c.studentId, c.code, c.expiresAt));
    slips.sort((a, b) => a.studentName.localeCompare(b.studentName, "vi"));
    revalidatePath("/teacher/parents");
    return { success: true, slips };
  } catch (err) {
    return fail(err);
  }
}

export async function unlinkParentAction(parentId: string, studentId: string): Promise<Ok<object> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const u = await me();
  if (!isTeacher(u)) return { success: false, error: "Chỉ giáo viên mới gỡ được." };
  await unlink(parentId, studentId);
  revalidatePath("/teacher/parents");
  return { success: true };
}

/** Đợt 4: thầy bật / tắt quyền xem học phí của một phụ huynh (vd ông bà chỉ xem việc học) */
export async function setCanViewBillingAction(parentId: string, studentId: string, canViewBilling: boolean): Promise<Ok<object> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const u = await me();
  if (!isTeacher(u)) return { success: false, error: "Chỉ giáo viên mới đổi được." };
  if (!(await setCanViewBilling(parentId, studentId, canViewBilling))) return { success: false, error: "Không tìm thấy liên kết này." };
  revalidatePath("/teacher/parents");
  return { success: true };
}

/** Thầy đặt lại mật khẩu phụ huynh → mật khẩu tạm hiện MỘT lần; mọi phiên của phụ huynh bị đăng xuất */
export async function resetParentPasswordAction(parentId: string): Promise<Ok<{ tempPassword: string; name: string }> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const u = await me();
  if (!isTeacher(u)) return { success: false, error: "Chỉ giáo viên mới đặt lại được." };
  try {
    const r = await resetParentPassword(parentId);
    return { success: true, tempPassword: r.tempPassword, name: r.parent.name };
  } catch (err) {
    return fail(err);
  }
}

/** Thầy thêm phụ huynh bằng số điện thoại (PLAN-dang-nhap-sdt): phụ huynh mở app gõ số này là vào */
export async function addParentByPhoneAction(studentId: string, input: { phone: string; relation: string; name?: string }): Promise<Ok<{ name: string; created: boolean }> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const u = await me();
  if (!isTeacher(u)) return { success: false, error: "Chỉ giáo viên mới thêm được." };
  try {
    const r = await addParentByPhone(studentId, input);
    revalidatePath("/teacher/parents");
    return { success: true, name: r.name, created: r.created };
  } catch (err) {
    return fail(err);
  }
}

/** Thầy đăng xuất mọi máy của một phụ huynh (vd thấy chuông "máy mới" lạ) */
export async function logoutParentDevicesAction(parentId: string): Promise<Ok<object> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const u = await me();
  if (!isTeacher(u)) return { success: false, error: "Chỉ giáo viên mới làm được." };
  await revokeSessions(parentId);
  revalidatePath("/teacher/parents");
  return { success: true };
}

/** Thầy bỏ chặn một máy đã đăng nhập tài khoản học sinh (máy của bố mẹ bị con đăng nhập hộ) — PLAN-dang-nhap-sdt mục 7.4 */
export async function unblockDeviceAction(deviceHash: string): Promise<Ok<object> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const u = await me();
  if (!isTeacher(u)) return { success: false, error: "Chỉ giáo viên mới làm được." };
  if (typeof deviceHash !== "string" || !/^[0-9a-f]{64}$/.test(deviceHash)) return { success: false, error: "Mã máy không hợp lệ." };
  const ok = await unblockDevice(deviceHash);
  revalidatePath("/teacher/parents");
  return ok ? { success: true } : { success: false, error: "Máy này đã được bỏ chặn rồi." };
}

// ---- Học sinh (Hồ sơ) ----

// ---- Admin ----

export async function saveParentAppConfigAction(input: unknown): Promise<Ok<{ message: string }> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const u = await me();
  if (!u || u.role !== "ADMIN") return { success: false, error: "Chỉ admin được sửa cài đặt app." };
  try {
    await writeParentAppConfig(input, u.id!);
    revalidatePath("/admin/settings");
    return { success: true, message: "Đã lưu. App phụ huynh sẽ thấy ở lần mở sau." };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Không lưu được." };
  }
}
