/** Ngoại lệ lịch (PLAN-dot2-3 mục 3.6): nghỉ một ngày hoặc buổi học bù / thêm; áp dụng một lớp hay mọi lớp */
import { prisma } from "@/lib/prisma";
import type { ScheduleOverride } from "@/lib/attendance/schedule";
import { addDays, formatWeekdayDM, isValidDay, minutesOf, vnDay } from "@/shared/vn-date";
import { notifyParents } from "./notify";
import { parentIdsOfAttendees } from "@/lib/attendance/plan";

export class OverrideError extends Error {}
import { OVERRIDE_NOTE_MAX } from "./shared";
export { OVERRIDE_NOTE_MAX } from "./shared";

export interface OverrideRow extends ScheduleOverride {
  id: string;
  classId: string;
  className: string;
}

/** Dạng đầy đủ (mọi trường có mặt) — khớp hợp đồng app */
export type OverrideView = Required<ScheduleOverride>;

export async function listOverrides(classId: string, fromDay: string, toDay: string): Promise<OverrideView[]> {
  const rows = await prisma.sessionOverride.findMany({ where: { classId, day: { gte: fromDay, lte: toDay } }, orderBy: { day: "asc" }, select: { day: true, kind: true, startTime: true, endTime: true, mode: true, note: true } });
  return rows;
}

/** Cho thầy: từ 7 ngày trước tới 90 ngày sau, mọi lớp hoặc một lớp */
export async function listOverridesForTeacher(classId: string | null, now = new Date()): Promise<OverrideRow[]> {
  const today = vnDay(now);
  const rows = await prisma.sessionOverride.findMany({
    where: { ...(classId ? { classId } : {}), day: { gte: addDays(today, -7), lte: addDays(today, 90) } },
    orderBy: [{ day: "asc" }, { classId: "asc" }],
    select: { id: true, classId: true, day: true, kind: true, startTime: true, endTime: true, mode: true, note: true, studyClass: { select: { name: true } } },
  });
  return rows.map((r) => ({ id: r.id, classId: r.classId, className: r.studyClass.name, day: r.day, kind: r.kind, startTime: r.startTime, endTime: r.endTime, mode: r.mode, note: r.note }));
}

export interface CreateOverrideInput {
  /** [] = mọi lớp */
  classIds: string[];
  day: string;
  kind: "CANCELLED" | "EXTRA";
  startTime?: string | null;
  endTime?: string | null;
  mode?: "ONLINE" | "OFFLINE" | null;
  note?: string | null;
  createdById: string;
}

export async function createOverride(input: CreateOverrideInput, now = new Date()): Promise<number> {
  if (!isValidDay(input.day)) throw new OverrideError("Ngày chưa đúng.");
  const note = input.note?.trim() || null;
  if (note && note.length > OVERRIDE_NOTE_MAX) throw new OverrideError(`Ghi chú tối đa ${OVERRIDE_NOTE_MAX} ký tự.`);
  let startTime: string | null = null;
  let endTime: string | null = null;
  let mode: "ONLINE" | "OFFLINE" | null = null;
  if (input.kind === "EXTRA") {
    const s = minutesOf(input.startTime ?? "");
    const e = minutesOf(input.endTime ?? "");
    if (s === null) throw new OverrideError("Giờ bắt đầu chưa đúng (dạng 19:00).");
    if (e === null) throw new OverrideError("Giờ kết thúc chưa đúng (dạng 21:00).");
    if (e <= s) throw new OverrideError("Giờ kết thúc phải sau giờ bắt đầu.");
    startTime = input.startTime!.trim();
    endTime = input.endTime!.trim();
    mode = input.mode === "ONLINE" ? "ONLINE" : "OFFLINE";
  }
  const classes = await prisma.studyClass.findMany({ where: input.classIds.length ? { id: { in: input.classIds } } : {}, select: { id: true, name: true } });
  if (classes.length === 0) throw new OverrideError("Không có lớp nào.");
  await prisma.$transaction(
    classes.map((c) =>
      prisma.sessionOverride.upsert({
        where: { classId_day_kind: { classId: c.id, day: input.day, kind: input.kind } },
        update: { startTime, endTime, mode, note },
        create: { classId: c.id, day: input.day, kind: input.kind, startTime, endTime, mode, note, createdById: input.createdById },
      }),
    ),
  );
  // Báo phụ huynh khi ngày đó trong 14 ngày tới (xa hơn thì app tự hiện trên lịch)
  const today = vnDay(now);
  if (input.day >= today && input.day <= addDays(today, 14)) {
    const title = input.kind === "CANCELLED" ? `Lớp nghỉ ${formatWeekdayDM(input.day)}` : `Học bù ${formatWeekdayDM(input.day)}, ${startTime} đến ${endTime}`;
    for (const c of classes) {
      // Chỉ phụ huynh của em học lớp này hôm đó (em lịch riêng không học thứ này thì không bị báo; em lớp khác học chéo thì có)
      await notifyParents(await parentIdsOfAttendees(c.id, input.day), null, {
        type: "schedule",
        title,
        body: note ? `${c.name} · ${note}` : c.name,
        data: { screen: "attendance", day: input.day },
        dedupeKey: `override:${c.id}:${input.day}:${input.kind}`,
        now,
      });
    }
  }
  return classes.length;
}

export async function deleteOverride(id: string) {
  await prisma.sessionOverride.deleteMany({ where: { id } });
}
