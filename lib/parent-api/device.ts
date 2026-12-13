/**
 * Mã máy của app (PLAN-dang-nhap-sdt): app gửi header X-Device-Id (Android ID / iOS identifierForVendor, hoặc UUID ngẫu nhiên lưu
 * trên máy). Máy chủ chỉ giữ bản băm kèm AUTH_SECRET để mã máy gốc không nằm trong DB.
 */
import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";

export function hashDeviceId(raw: string | null | undefined): string | null {
  const id = (raw || "").trim();
  if (id.length < 8 || id.length > 200) return null;
  return createHash("sha256").update(`device:${process.env.AUTH_SECRET || ""}:${id}`).digest("hex");
}

/** Máy này từng đăng nhập tài khoản học sinh trong app? */
export async function isStudentDevice(deviceHash: string | null): Promise<boolean> {
  if (!deviceHash) return false;
  return !!(await prisma.studentDeviceMark.findUnique({ where: { deviceHash }, select: { deviceHash: true } }));
}

/** Học sinh đăng nhập trên máy này: ghi dấu máy học sinh và đăng xuất mọi phiên phụ huynh trên máy đó */
export async function markStudentDevice(deviceHash: string | null, userId: string, now: Date = new Date()): Promise<number> {
  if (!deviceHash) return 0;
  await prisma.studentDeviceMark.upsert({ where: { deviceHash }, create: { deviceHash, userId, createdAt: now, lastSeenAt: now }, update: { userId, lastSeenAt: now } });
  const r = await prisma.parentSession.updateMany({ where: { deviceHash, revokedAt: null }, data: { revokedAt: now } });
  return r.count;
}
