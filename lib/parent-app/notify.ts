/**
 * Tạo thông báo cho phụ huynh (PLAN-dot2-3 mục 3.1): một dòng ParentNotification cho mỗi phụ huynh liên quan
 * (màn "Thông báo" trong app + hàng đợi push). Chống trùng bằng dedupeKey; giờ yên lặng đẩy lùi tới 06:30.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sendAfterFor } from "./quiet";
import { sweepSoon } from "./push";

export type NotificationType = "attendance" | "graded" | "homework_result" | "announcement" | "remark" | "leave" | "schedule" | "fee" | "message" | "due_soon";

export interface NotifyInput {
  type: NotificationType;
  title: string;
  body: string;
  /** Mở đúng màn trong app: { screen, params } */
  data?: Record<string, unknown>;
  /** Cùng khoá với cùng phụ huynh → bỏ qua (vd "attendance:<id>:LATE") */
  dedupeKey?: string;
  /** Gửi ngay cả trong giờ yên lặng (tin nhắn của thầy, đơn xin nghỉ) */
  immediate?: boolean;
  now?: Date;
}

/** Phụ huynh đang liên kết với học sinh */
export async function parentIdsOfStudent(studentId: string): Promise<string[]> {
  const links = await prisma.parentLink.findMany({ where: { studentId }, select: { parentId: true } });
  return links.map((l) => l.parentId);
}

/** Phụ huynh của mọi học sinh (đã duyệt, tại lớp) của một lớp; classId null → mọi lớp */
export async function parentIdsOfClass(classId: string | null): Promise<string[]> {
  const links = await prisma.parentLink.findMany({
    where: { student: { role: "STUDENT", isApproved: true, isDemo: false, studentType: "OFFLINE", ...(classId ? { classId } : {}) } },
    select: { parentId: true },
  });
  return [...new Set(links.map((l) => l.parentId))];
}

export async function notifyParents(parentIds: string[], studentId: string | null, input: NotifyInput): Promise<number> {
  if (parentIds.length === 0) return 0;
  const now = input.now ?? new Date();
  const sendAfter = input.immediate ? now : sendAfterFor(now);
  const rows: Prisma.ParentNotificationCreateManyInput[] = [...new Set(parentIds)].map((parentId) => ({
    parentId,
    studentId,
    type: input.type,
    title: input.title.slice(0, 120),
    body: input.body.slice(0, 500),
    data: (input.data ?? null) as Prisma.InputJsonValue,
    dedupeKey: input.dedupeKey ?? null,
    createdAt: now,
    sendAfter,
  }));
  const r = await prisma.parentNotification.createMany({ data: rows, skipDuplicates: true });
  if (r.count > 0 && sendAfter.getTime() <= now.getTime()) sweepSoon();
  return r.count;
}

export async function notifyStudentParents(studentId: string, input: NotifyInput): Promise<number> {
  return notifyParents(await parentIdsOfStudent(studentId), studentId, input);
}

/** Thông báo trên web cho mọi thầy / admin (chuông), vd đơn xin nghỉ, tin nhắn mới */
export async function notifyTeachers(title: string, message: string, link: string) {
  const teachers = await prisma.user.findMany({ where: { role: { in: ["TEACHER", "ADMIN"] }, isDemo: false }, select: { id: true } });
  if (teachers.length === 0) return;
  await prisma.notification.createMany({ data: teachers.map((t) => ({ userId: t.id, title, message, link, type: "SYSTEM" })) });
}
