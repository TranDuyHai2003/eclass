/** Nhắn tin phụ huynh ↔ thầy (PLAN-dot2-3 mục 3.8): một luồng cho mỗi phụ huynh */
import type { MessageSender } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { notifyParents, notifyTeachers } from "./notify";

import { MESSAGE_MAX } from "./shared";
export { MESSAGE_MAX } from "./shared";
export const MESSAGE_PAGE = 30;
export class MessageError extends Error {}

export interface MessageView {
  id: string;
  from: MessageSender;
  text: string;
  at: string;
  read: boolean;
}

const toView = (m: { id: string; senderType: MessageSender; text: string; createdAt: Date; readAt: Date | null }): MessageView => ({ id: m.id, from: m.senderType, text: m.text, at: m.createdAt.toISOString(), read: !!m.readAt });

function cleanText(text: string) {
  const t = text.replace(/\s+$/g, "").trim();
  if (!t) throw new MessageError("Hãy nhập nội dung tin nhắn.");
  if (t.length > MESSAGE_MAX) throw new MessageError(`Tin nhắn tối đa ${MESSAGE_MAX} ký tự.`);
  return t;
}

export async function ensureThread(parentId: string) {
  return prisma.messageThread.upsert({ where: { parentId }, update: {}, create: { parentId } });
}

/** Tin nhắn của một luồng, mới nhất trước, phân trang bằng `before` (ISO) */
export async function listMessages(threadId: string, before: string | undefined, limit = MESSAGE_PAGE): Promise<{ items: MessageView[]; nextBefore: string | null }> {
  const rows = await prisma.message.findMany({
    where: { threadId, ...(before ? { createdAt: { lt: new Date(before) } } : {}) },
    orderBy: { createdAt: "desc" },
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  return { items: page.map(toView), nextBefore: rows.length > limit ? page[page.length - 1].createdAt.toISOString() : null };
}

export async function sendFromParent(parentId: string, parentName: string, text: string, now = new Date()): Promise<MessageView> {
  let t: string;
  try {
    t = cleanText(text);
  } catch (e) {
    throw new ParentError("VALIDATION", (e as Error).message);
  }
  const thread = await ensureThread(parentId);
  const [m] = await prisma.$transaction([
    prisma.message.create({ data: { threadId: thread.id, senderType: "PARENT", senderId: parentId, text: t, createdAt: now } }),
    prisma.messageThread.update({ where: { id: thread.id }, data: { lastMessageAt: now, lastPreview: t.slice(0, 80), teacherUnread: { increment: 1 } } }),
  ]);
  await notifyTeachers(`Tin nhắn từ ${parentName}`, t.length > 100 ? `${t.slice(0, 100)}…` : t, `/teacher/messages?thread=${thread.id}`);
  return toView(m);
}

export async function sendFromTeacher(threadId: string, teacherId: string, text: string, now = new Date()): Promise<MessageView> {
  const t = cleanText(text);
  const thread = await prisma.messageThread.findUnique({ where: { id: threadId }, select: { id: true, parentId: true } });
  if (!thread) throw new MessageError("Không tìm thấy cuộc trò chuyện.");
  const [m] = await prisma.$transaction([
    prisma.message.create({ data: { threadId, senderType: "TEACHER", senderId: teacherId, text: t, createdAt: now } }),
    prisma.messageThread.update({ where: { id: threadId }, data: { lastMessageAt: now, lastPreview: t.slice(0, 80), parentUnread: { increment: 1 } } }),
  ]);
  await notifyParents([thread.parentId], null, {
    type: "message",
    title: "Thầy nhắn tin cho bạn",
    body: t.length > 140 ? `${t.slice(0, 140)}…` : t,
    data: { screen: "messages" },
    dedupeKey: `message:${m.id}`,
    immediate: true,
    now,
  });
  return toView(m);
}

/** Phụ huynh mở khung chat → mọi tin của thầy thành đã đọc */
export async function markReadByParent(parentId: string, now = new Date()) {
  const thread = await prisma.messageThread.findUnique({ where: { parentId }, select: { id: true } });
  if (!thread) return;
  await prisma.$transaction([
    prisma.message.updateMany({ where: { threadId: thread.id, senderType: "TEACHER", readAt: null }, data: { readAt: now } }),
    prisma.messageThread.update({ where: { id: thread.id }, data: { parentUnread: 0 } }),
  ]);
}

export async function markReadByTeacher(threadId: string, now = new Date()) {
  await prisma.$transaction([
    prisma.message.updateMany({ where: { threadId, senderType: "PARENT", readAt: null }, data: { readAt: now } }),
    prisma.messageThread.update({ where: { id: threadId }, data: { teacherUnread: 0 } }),
  ]);
}

export interface ThreadRow {
  id: string;
  parentId: string;
  parentName: string;
  phone: string;
  children: { name: string; className: string | null; relation: string }[];
  lastMessageAt: string;
  lastPreview: string | null;
  unread: number;
}

/** Hộp thư của thầy: luồng mới nhất trước */
export async function listThreadsForTeacher(limit = 100): Promise<ThreadRow[]> {
  const rows = await prisma.messageThread.findMany({
    orderBy: { lastMessageAt: "desc" },
    take: limit,
    select: {
      id: true,
      parentId: true,
      lastMessageAt: true,
      lastPreview: true,
      teacherUnread: true,
      parent: { select: { name: true, phone: true, links: { select: { relation: true, student: { select: { name: true, studyClass: { select: { name: true } } } } } } } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    parentId: r.parentId,
    parentName: r.parent.name,
    phone: r.parent.phone,
    children: r.parent.links.map((l) => ({ name: l.student.name ?? "Học sinh", className: l.student.studyClass?.name ?? null, relation: l.relation })),
    lastMessageAt: r.lastMessageAt.toISOString(),
    lastPreview: r.lastPreview,
    unread: r.teacherUnread,
  }));
}

export async function teacherUnreadTotal(): Promise<number> {
  const r = await prisma.messageThread.aggregate({ _sum: { teacherUnread: true } });
  return r._sum.teacherUnread ?? 0;
}
