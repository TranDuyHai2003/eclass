/** Thông báo thầy soạn (PLAN-dot2-3 mục 3.3): gửi mọi lớp hoặc một lớp, ghim, đã xem */
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { notifyParents, parentIdsOfClass } from "./notify";

import { ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_TITLE_MAX } from "./shared";
export { ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_TITLE_MAX } from "./shared";

export class AnnouncementError extends Error {}

function validate(input: { title: string; body: string }) {
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title) throw new AnnouncementError("Hãy nhập tiêu đề.");
  if (title.length > ANNOUNCEMENT_TITLE_MAX) throw new AnnouncementError(`Tiêu đề tối đa ${ANNOUNCEMENT_TITLE_MAX} ký tự.`);
  if (!body) throw new AnnouncementError("Hãy nhập nội dung.");
  if (body.length > ANNOUNCEMENT_BODY_MAX) throw new AnnouncementError(`Nội dung tối đa ${ANNOUNCEMENT_BODY_MAX} ký tự.`);
  return { title, body };
}

export async function createAnnouncement(input: { title: string; body: string; classId: string | null; pinned: boolean; createdById: string }, now = new Date()) {
  const v = validate(input);
  if (input.classId) {
    const cls = await prisma.studyClass.findUnique({ where: { id: input.classId }, select: { id: true } });
    if (!cls) throw new AnnouncementError("Không tìm thấy lớp.");
  }
  const a = await prisma.$transaction(async (tx) => {
    // Mỗi phạm vi chỉ một thông báo ghim
    if (input.pinned) await tx.announcement.updateMany({ where: { classId: input.classId, pinned: true, deletedAt: null }, data: { pinned: false } });
    return tx.announcement.create({ data: { title: v.title, body: v.body, classId: input.classId, pinned: input.pinned, createdById: input.createdById, createdAt: now } });
  });
  await notifyParents(await parentIdsOfClass(input.classId), null, {
    type: "announcement",
    title: `Thầy thông báo: ${v.title}`,
    body: v.body.length > 140 ? `${v.body.slice(0, 140)}…` : v.body,
    data: { screen: "announcement", id: a.id },
    dedupeKey: `announcement:${a.id}`,
    now,
  });
  return a;
}

export async function updateAnnouncement(id: string, input: { title: string; body: string; pinned: boolean }) {
  const v = validate(input);
  const cur = await prisma.announcement.findFirst({ where: { id, deletedAt: null }, select: { classId: true } });
  if (!cur) throw new AnnouncementError("Thông báo không còn.");
  return prisma.$transaction(async (tx) => {
    if (input.pinned) await tx.announcement.updateMany({ where: { classId: cur.classId, pinned: true, deletedAt: null, id: { not: id } }, data: { pinned: false } });
    return tx.announcement.update({ where: { id }, data: { title: v.title, body: v.body, pinned: input.pinned } });
  });
}

export async function deleteAnnouncement(id: string, now = new Date()) {
  await prisma.announcement.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: now, pinned: false } });
}

export interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  classId: string | null;
  className: string | null;
  pinned: boolean;
  createdAt: string;
  readCount: number;
  parentCount: number;
}

/** Danh sách cho thầy (mới nhất trước), kèm đã xem x/y */
export async function listAnnouncementsForTeacher(limit = 50): Promise<AnnouncementRow[]> {
  const rows = await prisma.announcement.findMany({
    where: { deletedAt: null },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: { id: true, title: true, body: true, classId: true, pinned: true, createdAt: true, studyClass: { select: { name: true } }, _count: { select: { reads: true } } },
  });
  const counts = new Map<string | null, number>();
  for (const classId of new Set(rows.map((r) => r.classId))) counts.set(classId, (await parentIdsOfClass(classId)).length);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    body: r.body,
    classId: r.classId,
    className: r.studyClass?.name ?? null,
    pinned: r.pinned,
    createdAt: r.createdAt.toISOString(),
    readCount: r._count.reads,
    parentCount: counts.get(r.classId) ?? 0,
  }));
}

/** Danh sách cho một phụ huynh: thông báo chung + của lớp các con (còn liên kết) */
export async function listAnnouncementsForParent(parentId: string, limit = 50) {
  const links = await prisma.parentLink.findMany({ where: { parentId }, select: { student: { select: { classId: true } } } });
  const classIds = [...new Set(links.map((l) => l.student.classId).filter((x): x is string => !!x))];
  const rows = await prisma.announcement.findMany({
    where: { deletedAt: null, OR: [{ classId: null }, { classId: { in: classIds } }] },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: { id: true, title: true, body: true, pinned: true, createdAt: true, studyClass: { select: { name: true } }, reads: { where: { parentId }, select: { readAt: true } } },
  });
  return rows.map((r) => ({ id: r.id, title: r.title, body: r.body, pinned: r.pinned, className: r.studyClass?.name ?? null, at: r.createdAt.toISOString(), read: r.reads.length > 0 }));
}

export async function markAnnouncementRead(parentId: string, announcementId: string, now = new Date()) {
  const a = await prisma.announcement.findFirst({ where: { id: announcementId, deletedAt: null }, select: { id: true } });
  if (!a) throw new ParentError("NOT_FOUND", "Thông báo này không còn.");
  await prisma.announcementRead.upsert({ where: { announcementId_parentId: { announcementId, parentId } }, update: {}, create: { announcementId, parentId, readAt: now } });
}
