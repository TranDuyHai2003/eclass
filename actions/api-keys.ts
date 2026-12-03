"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { demoGuard } from "@/lib/demo";
import { generateApiKey } from "@/lib/lesson-api";

/** Quản lý mã API đăng bài giảng (chỉ admin) — docs/ai-reviews/lesson-api/PLAN.md */
async function requireAdmin() {
  const session = await auth();
  if (session?.user?.role !== "ADMIN" || !session.user.id) return null;
  return session.user.id;
}

export async function listApiKeys() {
  if (!(await requireAdmin())) throw new Error("Unauthorized");
  const [keys, owners, courses] = await Promise.all([
    prisma.apiKey.findMany({
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, prefix: true, courseIds: true, lastUsedAt: true, revokedAt: true, createdAt: true, user: { select: { id: true, name: true, email: true } } },
    }),
    prisma.user.findMany({ where: { role: { in: ["ADMIN", "TEACHER"] } }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true, role: true } }),
    prisma.course.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, title: true } }),
  ]);
  return { keys, owners, courses };
}

export async function createApiKey(input: { name: string; userId: string; courseIds: string[] }) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const adminId = await requireAdmin();
  if (!adminId) return { success: false as const, error: "Chỉ admin được tạo mã API." };
  const name = String(input.name ?? "").trim().slice(0, 100);
  if (!name) return { success: false as const, error: "Đặt tên cho mã (vd: Công cụ của thầy A)." };
  const owner = await prisma.user.findUnique({ where: { id: String(input.userId) }, select: { role: true } });
  if (!owner || (owner.role !== "ADMIN" && owner.role !== "TEACHER")) return { success: false as const, error: "Chủ mã phải là giáo viên hoặc admin." };
  const courseIds = Array.isArray(input.courseIds) ? [...new Set(input.courseIds.map(String))] : [];
  if (courseIds.length) {
    const n = await prisma.course.count({ where: { id: { in: courseIds } } });
    if (n !== courseIds.length) return { success: false as const, error: "Có khoá học không tồn tại." };
  }
  const { key, prefix, keyHash } = generateApiKey();
  await prisma.apiKey.create({ data: { name, prefix, keyHash, userId: String(input.userId), courseIds, createdById: adminId } });
  revalidatePath("/admin/api-keys");
  // Mã gốc chỉ trả về đúng lần này (DB chỉ lưu SHA-256)
  return { success: true as const, key };
}

export async function revokeApiKey(id: string) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  if (!(await requireAdmin())) return { success: false as const, error: "Chỉ admin được thu hồi mã." };
  await prisma.apiKey.update({ where: { id: String(id) }, data: { revokedAt: new Date() } });
  revalidatePath("/admin/api-keys");
  return { success: true as const };
}
