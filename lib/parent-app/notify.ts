/**
 * Tạo thông báo cho phụ huynh (PLAN-dot2-3 mục 3.1, Đợt 4 "Luật 2"): một dòng ParentNotification cho mỗi phụ huynh liên quan
 * (màn "Thông báo" trong app + hàng đợi push). Chống trùng bằng dedupeKey; giờ yên lặng đẩy lùi tới 07:15.
 *
 * Ba mức đẩy (Đợt 4):
 * - "immediate": đẩy ngay, kể cả giờ yên lặng, không tính hạn mức (thầy nhắn, duyệt đơn, vắng không phép, đón con).
 * - "quota": đẩy trong hạn mức WEEKLY_PUSH_QUOTA lần / tuần / phụ huynh (thông báo chung, lịch nghỉ, học phí sắp hạn, bản tin tuần);
 *   hết hạn mức → thành im lặng.
 * - "silent": chỉ hiện trong app (đi muộn, có điểm, chấm BTVN, nhận xét, nhắc hạn, ghi phí mới) — gom vào bản tin tuần.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { startOfVnDay, vnDay, weekdayOf, addDays } from "@/shared/vn-date";
import { sendAfterFor } from "./quiet";
import { sweepSoon } from "./push";

export type NotificationType = "attendance" | "graded" | "homework_result" | "announcement" | "remark" | "leave" | "schedule" | "fee" | "message" | "due_soon" | "pickup" | "digest";
export type PushLevel = "immediate" | "quota" | "silent";

/** Mức đẩy mặc định theo loại (đổi bằng NotifyInput.push) */
export const DEFAULT_PUSH: Record<NotificationType, PushLevel> = {
  attendance: "silent",
  graded: "silent",
  homework_result: "silent",
  announcement: "quota",
  remark: "silent",
  leave: "immediate",
  schedule: "quota",
  fee: "silent",
  message: "immediate",
  due_soon: "silent",
  pickup: "immediate",
  digest: "quota",
};
/** Tối đa push "trong hạn mức" mỗi phụ huynh mỗi tuần (T2–CN giờ VN) */
export const WEEKLY_PUSH_QUOTA = 3;
/** Các loại tính vào hạn mức (loại "immediate" và im lặng không tính) */
const QUOTA_TYPES: NotificationType[] = ["announcement", "schedule", "fee", "digest"];

export interface ParentRef {
  parentId: string;
  /** Quan hệ với con (để xưng hô); null khi không gắn con */
  relation: string | null;
}
type Text = string | ((p: ParentRef) => string);

export interface NotifyInput {
  type: NotificationType;
  /** Chuỗi hoặc hàm theo phụ huynh (xưng hô theo quan hệ) */
  title: Text;
  body: Text;
  /** Mở đúng màn trong app: { screen, params } */
  data?: Record<string, unknown>;
  /** Cùng khoá với cùng phụ huynh → bỏ qua (vd "attendance:<id>:LATE") */
  dedupeKey?: string;
  /** Mức đẩy; mặc định theo loại */
  push?: PushLevel;
  /** Cách cũ (Đợt 2–3): = push "immediate" */
  immediate?: boolean;
  now?: Date;
}

/** Phụ huynh đang liên kết với học sinh (kèm quan hệ) */
export async function parentsOfStudent(studentId: string): Promise<ParentRef[]> {
  const links = await prisma.parentLink.findMany({ where: { studentId }, select: { parentId: true, relation: true } });
  return links.map((l) => ({ parentId: l.parentId, relation: l.relation }));
}
export async function parentIdsOfStudent(studentId: string): Promise<string[]> {
  return (await parentsOfStudent(studentId)).map((p) => p.parentId);
}

/** Phụ huynh của mọi học sinh (đã duyệt, tại lớp) của một lớp; classId null → mọi lớp */
export async function parentIdsOfClass(classId: string | null): Promise<string[]> {
  const links = await prisma.parentLink.findMany({
    where: { student: { role: "STUDENT", isApproved: true, isDemo: false, studentType: "OFFLINE", ...(classId ? { classId } : {}) } },
    select: { parentId: true },
  });
  return [...new Set(links.map((l) => l.parentId))];
}

/** Đầu tuần (Thứ 2 00:00 giờ VN) chứa `at` */
export function weekStartOf(at: Date): Date {
  const day = vnDay(at);
  return startOfVnDay(addDays(day, -(weekdayOf(day) - 1)));
}

/** Số push "trong hạn mức" đã tạo trong tuần cho từng phụ huynh */
async function quotaUsed(parentIds: string[], now: Date): Promise<Map<string, number>> {
  const rows = await prisma.parentNotification.groupBy({
    by: ["parentId"],
    where: { parentId: { in: parentIds }, silent: false, type: { in: QUOTA_TYPES }, createdAt: { gte: weekStartOf(now) } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.parentId, r._count._all]));
}

const text = (t: Text, p: ParentRef) => (typeof t === "function" ? t(p) : t);

/**
 * Tạo thông báo cho các phụ huynh. `parents` nhận id hoặc { parentId, relation }; cùng phụ huynh chỉ một dòng.
 * Trả số dòng tạo được (dedupeKey trùng → không tạo).
 */
export async function notifyParents(parents: (string | ParentRef)[], studentId: string | null, input: NotifyInput): Promise<number> {
  const seen = new Map<string, ParentRef>();
  for (const p of parents) {
    const ref: ParentRef = typeof p === "string" ? { parentId: p, relation: null } : p;
    if (!seen.has(ref.parentId)) seen.set(ref.parentId, ref);
  }
  if (seen.size === 0) return 0;
  const now = input.now ?? new Date();
  const level: PushLevel = input.push ?? (input.immediate ? "immediate" : DEFAULT_PUSH[input.type]);
  const used = level === "quota" ? await quotaUsed([...seen.keys()], now) : new Map<string, number>();
  const sendAfter = level === "immediate" ? now : sendAfterFor(now);
  const rows: Prisma.ParentNotificationCreateManyInput[] = [...seen.values()].map((p) => ({
    parentId: p.parentId,
    studentId,
    type: input.type,
    title: text(input.title, p).slice(0, 120),
    body: text(input.body, p).slice(0, 500),
    data: (input.data ?? null) as Prisma.InputJsonValue,
    dedupeKey: input.dedupeKey ?? null,
    createdAt: now,
    sendAfter,
    silent: level === "silent" || (level === "quota" && (used.get(p.parentId) ?? 0) >= WEEKLY_PUSH_QUOTA),
  }));
  let r: { count: number };
  try {
    r = await prisma.parentNotification.createMany({ data: rows, skipDuplicates: true });
  } catch (e) {
    // Một phụ huynh vừa xoá tài khoản giữa lúc gửi (P2003) → bỏ người đó, gửi cho những người còn lại (thông báo mọi lớp không được hỏng cả)
    if ((e as { code?: string }).code !== "P2003") throw e;
    const alive = new Set((await prisma.parent.findMany({ where: { id: { in: rows.map((x) => x.parentId) } }, select: { id: true } })).map((p) => p.id));
    if (alive.size === rows.length) throw e; // không phải do phụ huynh (vd học sinh vừa bị xoá)
    r = await prisma.parentNotification.createMany({ data: rows.filter((x) => alive.has(x.parentId)), skipDuplicates: true });
  }
  if (r.count > 0 && rows.some((x) => !x.silent) && sendAfter.getTime() <= now.getTime()) sweepSoon();
  return r.count;
}

export async function notifyStudentParents(studentId: string, input: NotifyInput): Promise<number> {
  return notifyParents(await parentsOfStudent(studentId), studentId, input);
}

/** Thông báo trên web cho mọi thầy / admin (chuông), vd đơn xin nghỉ, tin nhắn mới */
export async function notifyTeachers(title: string, message: string, link: string) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const teachers = await prisma.user.findMany({ where: { role: { in: ["TEACHER", "ADMIN"] }, isDemo: false }, select: { id: true } });
    if (teachers.length === 0) return;
    try {
      await prisma.notification.createMany({ data: teachers.map((t) => ({ userId: t.id, title, message, link, type: "SYSTEM" })) });
      return;
    } catch (e) {
      // Một thầy vừa bị xoá giữa hai câu lệnh (P2003) → đọc lại danh sách và thử lại (tối đa 4 lần; chuông máy mới của phụ huynh
      // không được mất chỉ vì một tài khoản thầy khác đang bị xoá)
      if ((e as { code?: string }).code !== "P2003" || attempt === 3) throw e;
    }
  }
}
