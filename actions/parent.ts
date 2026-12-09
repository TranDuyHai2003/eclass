"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { demoGuard } from "@/lib/demo";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { activeCodeOf, createLinkCode, createLinkCodes } from "@/lib/parent/link-code";
import { getParentsOfStudent, unlink } from "@/lib/parent/links";
import { resetParentPassword } from "@/lib/parent/account";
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

// ---- Học sinh (Hồ sơ) ----

export async function createMyLinkCodeAction(): Promise<Ok<{ code: string; expiresAt: string }> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const u = await me();
  if (!u || u.role !== "STUDENT") return { success: false, error: "Chỉ học sinh mới tạo mã cho phụ huynh." };
  try {
    const c = await createLinkCode(u.id!, u.id!);
    revalidatePath("/profile");
    return { success: true, code: formatLinkCode(c.code), expiresAt: c.expiresAt.toISOString() };
  } catch (err) {
    return fail(err);
  }
}

export async function unlinkMyParentAction(parentId: string): Promise<Ok<object> | Fail> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const u = await me();
  if (!u || u.role !== "STUDENT") return { success: false, error: "Không có quyền." };
  await unlink(parentId, u.id!);
  revalidatePath("/profile");
  return { success: true };
}

/** Dữ liệu thẻ "Mã cho phụ huynh" ở Hồ sơ (gọi từ trang server) */
export async function getMyParentCard(userId: string) {
  // File "use server": mọi export là endpoint → chỉ chính học sinh (hoặc thầy) mới xem được
  const u = await me();
  if (!u || (u.id !== userId && u.role !== "TEACHER" && u.role !== "ADMIN")) return { parents: [], activeCodeUntil: null };
  const [parents, active] = await Promise.all([getParentsOfStudent(userId), activeCodeOf(userId)]);
  return { parents: parents.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })), activeCodeUntil: active?.expiresAt.toISOString() ?? null };
}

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
