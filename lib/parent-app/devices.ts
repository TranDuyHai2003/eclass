/** Máy nhận push của phụ huynh (PLAN-dot2-3 mục 3.1) */
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { isExpoPushToken } from "./push";

export async function registerDevice(parentId: string, expoToken: string, platform: string, appVersion: string | null) {
  if (!isExpoPushToken(expoToken)) throw new ParentError("VALIDATION", "Mã nhận thông báo không hợp lệ.");
  await prisma.$transaction([
    // Máy vừa dùng chế độ học sinh rồi chuyển sang phụ huynh → thôi nhận thông báo của học sinh (PLAN-dang-nhap-chung)
    prisma.studentDevice.deleteMany({ where: { expoToken } }),
    prisma.parentDevice.upsert({
      where: { expoToken },
      // Token chuyển sang tài khoản khác trên cùng máy → gán lại cho phụ huynh mới
      update: { parentId, platform, appVersion, lastSeenAt: new Date() },
      create: { parentId, expoToken, platform, appVersion },
    }),
  ]);
}

export async function unregisterDevice(parentId: string, expoToken: string) {
  await prisma.parentDevice.deleteMany({ where: { parentId, expoToken } });
}

/** Trung tâm thông báo trong app */
export async function listNotifications(parentId: string, before: string | undefined, limit = 30) {
  const rows = await prisma.parentNotification.findMany({
    where: { parentId, ...(before ? { createdAt: { lt: new Date(before) } } : {}) },
    orderBy: { createdAt: "desc" },
    take: limit + 1,
    select: { id: true, studentId: true, type: true, title: true, body: true, data: true, createdAt: true, readAt: true },
  });
  const page = rows.slice(0, limit);
  return {
    items: page.map((r) => ({ id: r.id, studentId: r.studentId, type: r.type, title: r.title, body: r.body, data: (r.data as Record<string, unknown> | null) ?? null, at: r.createdAt.toISOString(), read: !!r.readAt })),
    nextBefore: rows.length > limit ? page[page.length - 1].createdAt.toISOString() : null,
  };
}

export async function markNotificationsRead(parentId: string, ids: string[] | "all", now = new Date()) {
  await prisma.parentNotification.updateMany({ where: { parentId, readAt: null, ...(ids === "all" ? {} : { id: { in: ids } }) }, data: { readAt: now } });
}

export async function unreadCounts(parentId: string): Promise<{ notifications: number; messages: number }> {
  const [notifications, thread] = await Promise.all([
    prisma.parentNotification.count({ where: { parentId, readAt: null } }),
    prisma.messageThread.findUnique({ where: { parentId }, select: { parentUnread: true } }),
  ]);
  return { notifications, messages: thread?.parentUnread ?? 0 };
}
