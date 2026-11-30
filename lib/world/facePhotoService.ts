/**
 * Ảnh thẻ mặt tự tải — trạng thái + duyệt trong DB (docs/ai-reviews/cdn-assets/PLAN.md). Server-only.
 *  • Mỗi lần tải = một dòng WorldFacePhoto PENDING; ảnh cũ của người đó → REPLACED (+ xoá file trên CDN 99).
 *  • Chính chủ thấy ngay (PENDING / APPROVED). Người khác chỉ thấy khi APPROVED: vé realtime mang claim "fp" (approvedFacePhoto).
 *  • Báo cáo: APPROVED → PENDING (về hàng đợi) + thu hồi ngay khỏi người đang chơi. Từ chối: REJECTED + xoá file.
 */
import { prisma } from "@/lib/prisma";
import { FACE_PHOTO_PER_DAY, FACE_REPORT_PER_DAY, validFacePhoto, type FacePhotoState } from "./facePhoto";
import { deleteFacePhoto, facePhotoEnv, putFacePhoto, revokeFacePhoto, type FacePhotoEnv } from "./facePhotoServer";

const DAY = 24 * 3600 * 1000;

export class FacePhotoError extends Error {
  constructor(
    public code: "off" | "rate" | "type" | "size" | "upstream" | "notfound" | "forbidden",
    public status: number,
  ) {
    super(code);
  }
}

export interface MyFacePhoto {
  id: string;
  status: FacePhotoState;
}

/** ảnh hiện hành của người chơi (bản mới nhất chưa bị thay); không có → null */
export async function getMyFacePhoto(userId: string): Promise<MyFacePhoto | null> {
  const p = await prisma.worldFacePhoto.findFirst({ where: { userId, status: { not: "REPLACED" } }, orderBy: { createdAt: "desc" }, select: { file: true, status: true } });
  if (!p || p.status === "REPLACED") return null;
  return { id: p.file, status: p.status };
}

/** mã ảnh ĐÃ DUYỆT để ký vào vé realtime (người khác được thấy); chưa duyệt / không có → null */
export async function approvedFacePhoto(userId: string): Promise<string | null> {
  const p = await getMyFacePhoto(userId);
  return p?.status === "APPROVED" ? validFacePhoto(p.id) : null;
}

/** tải ảnh mới: giới hạn / ngày (DB), gửi máy chủ 99, ghi PENDING, thay ảnh cũ */
export async function uploadFacePhoto(userId: string, body: Uint8Array, contentType: string, cfg: FacePhotoEnv | null = facePhotoEnv(), now = new Date()): Promise<MyFacePhoto> {
  if (!cfg) throw new FacePhotoError("off", 503);
  const n = await prisma.worldFacePhoto.count({ where: { userId, createdAt: { gt: new Date(now.getTime() - DAY) } } });
  if (n >= FACE_PHOTO_PER_DAY) throw new FacePhotoError("rate", 429);
  const up = await putFacePhoto(cfg, userId, body, contentType);
  if (!up.ok) throw new FacePhotoError(up.error === "rate" ? "rate" : up.error === "type" ? "type" : up.error === "size" ? "size" : "upstream", up.status);
  const old = await prisma.worldFacePhoto.findMany({ where: { userId, status: { not: "REPLACED" } }, select: { id: true, file: true } });
  await prisma.$transaction([
    prisma.worldFacePhoto.updateMany({ where: { id: { in: old.map((o) => o.id) } }, data: { status: "REPLACED" } }),
    prisma.worldFacePhoto.create({ data: { userId, file: up.id, status: "PENDING" } }),
  ]);
  // ảnh cũ: xoá file + thu hồi khỏi người đang chơi (lỗi mạng thì để đó — file mồ côi, không ai được phát tên nữa)
  await Promise.all(old.map((o) => deleteFacePhoto(cfg, o.file)));
  return { id: up.id, status: "PENDING" };
}

/** gỡ ảnh của mình (về mẫu chibi) */
export async function removeMyFacePhoto(userId: string, cfg: FacePhotoEnv | null = facePhotoEnv()): Promise<void> {
  const old = await prisma.worldFacePhoto.findMany({ where: { userId, status: { not: "REPLACED" } }, select: { id: true, file: true } });
  if (!old.length) return;
  await prisma.worldFacePhoto.updateMany({ where: { id: { in: old.map((o) => o.id) } }, data: { status: "REPLACED" } });
  if (cfg) await Promise.all(old.map((o) => deleteFacePhoto(cfg, o.file)));
}

/** báo cáo ảnh của người khác: mỗi người một lần / ảnh, ≤ N / ngày; ảnh đang hiện → về hàng đợi + thu hồi ngay */
export async function reportFacePhoto(reporterId: string, file: string, cfg: FacePhotoEnv | null = facePhotoEnv(), now = new Date()): Promise<void> {
  const id = validFacePhoto(file);
  if (!id) throw new FacePhotoError("notfound", 404);
  const n = await prisma.worldFacePhotoReport.count({ where: { reporterId, createdAt: { gt: new Date(now.getTime() - DAY) } } });
  if (n >= FACE_REPORT_PER_DAY) throw new FacePhotoError("rate", 429);
  const photo = await prisma.worldFacePhoto.findUnique({ where: { file: id }, select: { id: true, userId: true, status: true } });
  // không lộ ảnh có tồn tại hay không: ảnh lạ / của chính mình → coi như đã nhận
  if (!photo || photo.userId === reporterId) return;
  const dup = await prisma.worldFacePhotoReport.findUnique({ where: { photoId_reporterId: { photoId: photo.id, reporterId } }, select: { id: true } });
  if (dup) return;
  await prisma.$transaction([
    prisma.worldFacePhotoReport.create({ data: { photoId: photo.id, reporterId } }),
    prisma.worldFacePhoto.update({
      where: { id: photo.id },
      data: { reportCount: { increment: 1 }, ...(photo.status === "APPROVED" ? { status: "PENDING", reviewedAt: null, reviewedById: null } : {}) },
    }),
  ]);
  if (photo.status === "APPROVED" && cfg) await revokeFacePhoto(cfg, id);
}

export interface QueueItem {
  id: string;
  file: string;
  userName: string;
  userEmail: string;
  className: string | null;
  reportCount: number;
  createdAt: Date;
}

/** hàng đợi duyệt: ảnh bị báo cáo trước, rồi cũ trước */
export async function facePhotoQueue(limit = 60): Promise<QueueItem[]> {
  const rows = await prisma.worldFacePhoto.findMany({
    where: { status: "PENDING" },
    orderBy: [{ reportCount: "desc" }, { createdAt: "asc" }],
    take: limit,
    select: { id: true, file: true, reportCount: true, createdAt: true, user: { select: { name: true, email: true, studyClass: { select: { name: true } } } } },
  });
  return rows.map((r) => ({ id: r.id, file: r.file, userName: r.user.name ?? "", userEmail: r.user.email, className: r.user.studyClass?.name ?? null, reportCount: r.reportCount, createdAt: r.createdAt }));
}

/** duyệt / từ chối (giáo viên, admin). Chỉ ảnh đang PENDING; từ chối → xoá file trên CDN 99 */
export async function reviewFacePhoto(reviewerId: string, photoId: string, approve: boolean, cfg: FacePhotoEnv | null = facePhotoEnv(), now = new Date()): Promise<boolean> {
  const r = await prisma.worldFacePhoto.updateMany({ where: { id: photoId, status: "PENDING" }, data: { status: approve ? "APPROVED" : "REJECTED", reviewedById: reviewerId, reviewedAt: now } });
  if (!r.count) return false;
  if (!approve && cfg) {
    const p = await prisma.worldFacePhoto.findUnique({ where: { id: photoId }, select: { file: true } });
    if (p) await deleteFacePhoto(cfg, p.file);
  }
  return true;
}
