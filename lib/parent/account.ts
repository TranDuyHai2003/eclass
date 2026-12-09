/** Tài khoản phụ huynh: mật khẩu, đặt lại mật khẩu tạm, phiên, xoá — không phụ thuộc NextAuth */
import { randomInt } from "crypto";
import { compare, hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { ParentError } from "./errors";
import { LINK_CODE_ALPHABET, normalizePhone, passwordError } from "./shared";

import type { Tx } from "@/lib/points/engine";

export const hashPassword = (pw: string) => hash(pw, 10);
export const verifyPassword = (pw: string, h: string) => compare(pw, h);

/** Mật khẩu tạm 8 ký tự dễ đọc (cùng bảng chữ với mã liên kết) — hiện cho thầy một lần */
export function generateTempPassword(): string {
  let s = "";
  for (let i = 0; i < 8; i++) s += LINK_CODE_ALPHABET[randomInt(LINK_CODE_ALPHABET.length)];
  return s;
}

/** Tạo phụ huynh trong giao dịch của người gọi. Số đã có → PHONE_TAKEN. */
export async function createParent(tx: Tx, input: { name: string; phone: string; password: string }) {
  const name = (input.name || "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80) throw new ParentError("VALIDATION", "Hãy nhập họ tên của bạn (2–80 ký tự).");
  const phone = normalizePhone(input.phone);
  if (!phone) throw new ParentError("VALIDATION", "Số điện thoại cần đủ 10 số và bắt đầu bằng 0.");
  const pwErr = passwordError(input.password);
  if (pwErr) throw new ParentError("VALIDATION", pwErr);
  if (await tx.parent.findUnique({ where: { phone }, select: { id: true } })) throw new ParentError("PHONE_TAKEN", "Số điện thoại này đã có tài khoản. Hãy đăng nhập bằng số này.");
  try {
    return await tx.parent.create({ data: { name, phone, passwordHash: await hashPassword(input.password) }, select: { id: true, name: true, phone: true, mustChangePassword: true } });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new ParentError("PHONE_TAKEN", "Số điện thoại này đã có tài khoản. Hãy đăng nhập bằng số này.");
    throw e;
  }
}

/** Thu hồi mọi phiên của phụ huynh (trừ phiên đang dùng nếu có) */
export async function revokeSessions(parentId: string, exceptSessionId?: string, now: Date = new Date()) {
  await prisma.parentSession.updateMany({
    where: { parentId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    data: { revokedAt: now },
  });
}

/** Thầy đặt lại mật khẩu: trả mật khẩu tạm (một lần), bắt đổi khi đăng nhập, mọi phiên cũ bị đăng xuất */
export async function resetParentPassword(parentId: string): Promise<{ tempPassword: string; parent: { name: string; phone: string } }> {
  const parent = await prisma.parent.findUnique({ where: { id: parentId }, select: { name: true, phone: true } });
  if (!parent) throw new ParentError("NOT_FOUND", "Không tìm thấy phụ huynh này.");
  const tempPassword = generateTempPassword();
  await prisma.$transaction([
    prisma.parent.update({ where: { id: parentId }, data: { passwordHash: await hashPassword(tempPassword), mustChangePassword: true } }),
    prisma.parentSession.updateMany({ where: { parentId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  return { tempPassword, parent };
}

/** Phụ huynh tự đổi mật khẩu (cần mật khẩu cũ); máy khác bị đăng xuất, máy đang dùng giữ phiên */
export async function changeParentPassword(parentId: string, oldPassword: string, newPassword: string, keepSessionId?: string) {
  const parent = await prisma.parent.findUnique({ where: { id: parentId }, select: { passwordHash: true } });
  if (!parent) throw new ParentError("SESSION_EXPIRED", "Tài khoản không còn.");
  if (!(await verifyPassword(oldPassword, parent.passwordHash))) throw new ParentError("AUTH_INVALID", "Mật khẩu đang dùng chưa đúng.");
  const err = passwordError(newPassword);
  if (err) throw new ParentError("VALIDATION", err);
  await prisma.parent.update({ where: { id: parentId }, data: { passwordHash: await hashPassword(newPassword), mustChangePassword: false } });
  await revokeSessions(parentId, keepSessionId);
}

/** Xoá hẳn tài khoản phụ huynh (Apple bắt buộc): liên kết và phiên xoá theo; dữ liệu con không đổi */
export async function deleteParent(parentId: string, password: string) {
  const parent = await prisma.parent.findUnique({ where: { id: parentId }, select: { passwordHash: true } });
  if (!parent) throw new ParentError("SESSION_EXPIRED", "Tài khoản không còn.");
  if (!(await verifyPassword(password, parent.passwordHash))) throw new ParentError("AUTH_INVALID", "Mật khẩu chưa đúng.");
  await prisma.parent.delete({ where: { id: parentId } });
}
