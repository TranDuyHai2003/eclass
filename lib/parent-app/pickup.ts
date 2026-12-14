/**
 * "Đón con êm ái" (Đợt 4, note app 03): thầy báo lớp về muộn +10 / +15 phút cho buổi hôm nay (một lần mỗi buổi, không quá 22:00)
 * → push NGAY cho phụ huynh kèm giờ ra cổng mới, phụ huynh trả lời một chạm ("Đã biết" / "Xe đang đợi ở cổng") — thầy thấy
 * trên bảng điểm danh. Học sinh (web) bấm "Con đang ra cổng" trong 15 phút cuối buổi → bố mẹ biết con đang xuống.
 */
import type { PickupReplyKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { getSchedule } from "@/lib/attendance/queries";
import { sessionsOnDay, type ScheduleItem } from "@/lib/attendance/schedule";
import { minutesOf, vnDay, vnMinuteOfDay } from "@/shared/vn-date";
import { cap, pronouns } from "@/shared/pronouns";
import { listOverrides } from "./overrides";
import { notifyParents, notifyTeachers, parentsOfStudent } from "./notify";
import { attendeesOf, attends, classesOn, planOf, plansOf, studentSessionsOn } from "@/lib/attendance/plan";
import { PICKUP_CAP_MIN, PICKUP_MINUTES, PICKUP_NOTE_MAX } from "./shared";
export { PICKUP_CAP_MIN, PICKUP_MINUTES, PICKUP_NOTE_MAX } from "./shared";

export class PickupError extends Error {}

/** Báo về muộn được từ lúc vào học tới 30 phút sau giờ tan; học sinh bấm "đang ra" trong 15 phút cuối tới 30 phút sau */
export const PICKUP_AFTER_END_MIN = 30;
export const PING_BEFORE_END_MIN = 15;

const firstName = (name: string | null | undefined) => (name ?? "con").trim().split(/\s+/).pop() || "con";
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Buổi TẠI LỚP hôm nay đang diễn ra hoặc vừa tan (≤ 30 phút) */
export async function todayOfflineSession(classId: string, now: Date): Promise<ScheduleItem | null> {
  const today = vnDay(now);
  const [items, overrides] = await Promise.all([getSchedule(classId), listOverrides(classId, today, today)]);
  const nowMin = vnMinuteOfDay(now);
  return sessionsOnDay(items, today, overrides).find((s) => s.mode === "OFFLINE" && (minutesOf(s.startTime) ?? 0) <= nowMin && nowMin <= (minutesOf(s.endTime) ?? 0) + PICKUP_AFTER_END_MIN) ?? null;
}

export interface PickupView {
  id: string;
  classId: string;
  className: string;
  day: string;
  minutes: number;
  /** Giờ ra cổng mới "HH:MM" */
  endTime: string;
  originalEndTime: string;
  note: string | null;
  at: string;
}
export interface PickupReplyRow {
  parentId: string;
  parentName: string;
  relation: string | null;
  studentId: string;
  studentName: string;
  reply: PickupReplyKind;
  at: string;
}

type NoticeRow = { id: string; classId: string; day: string; minutes: number; endTime: string; note: string | null; createdAt: Date; studyClass: { name: string } };
const toView = (n: NoticeRow): PickupView => ({
  id: n.id,
  classId: n.classId,
  className: n.studyClass.name,
  day: n.day,
  minutes: n.minutes,
  endTime: n.endTime,
  originalEndTime: hhmm((minutesOf(n.endTime) ?? 0) - n.minutes),
  note: n.note,
  at: n.createdAt.toISOString(),
});
const noticeSelect = { id: true, classId: true, day: true, minutes: true, endTime: true, note: true, createdAt: true, studyClass: { select: { name: true } } } as const;

/** Thầy: báo lớp về muộn. Một lần mỗi buổi; không quá 22:00; chỉ khi hôm nay có buổi tại lớp đang học / vừa tan. */
export async function createPickupNotice(input: { classId: string; minutes: number; note: string | null; teacherId: string }, now = new Date()): Promise<PickupView> {
  if (!(PICKUP_MINUTES as readonly number[]).includes(input.minutes)) throw new PickupError("Chỉ báo về muộn 10 hoặc 15 phút.");
  const note = input.note?.trim() || null;
  if (note && note.length > PICKUP_NOTE_MAX) throw new PickupError(`Ghi chú tối đa ${PICKUP_NOTE_MAX} ký tự.`);
  const session = await todayOfflineSession(input.classId, now);
  if (!session) throw new PickupError("Hôm nay lớp không có buổi tại lớp đang diễn ra (hoặc đã tan quá 30 phút).");
  const day = vnDay(now);
  if (await prisma.pickupNotice.findUnique({ where: { classId_day_slot: { classId: input.classId, day, slot: 1 } } })) {
    throw new PickupError("Buổi hôm nay đã báo về muộn một lần rồi — tối đa một lần mỗi buổi để phụ huynh không phải đợi thêm.");
  }
  const newEnd = (minutesOf(session.endTime) ?? 0) + input.minutes;
  if (newEnd > PICKUP_CAP_MIN) throw new PickupError(`Về muộn ${input.minutes} phút sẽ quá ${hhmm(PICKUP_CAP_MIN)} — không báo được.`);
  const n = await prisma.pickupNotice.create({ data: { classId: input.classId, day, slot: 1, minutes: input.minutes, endTime: hhmm(newEnd), note, createdById: input.teacherId, createdAt: now }, select: noticeSelect });
  // Em học buổi này của lớp (gồm em lớp khác học chéo; em lịch riêng không học hôm nay thì không báo) — PLAN-lich-rieng
  const students = await attendeesOf(input.classId, day);
  for (const s of students) {
    const first = firstName(s.name);
    await notifyParents(await parentsOfStudent(s.id), s.id, {
      type: "pickup",
      title: `Lớp ${n.studyClass.name} về muộn ${input.minutes} phút · tan ${n.endTime}`,
      body: (p) => {
        const w = pronouns(p.relation);
        return `${cap(w.you)} ơi, thầy chữa nốt bài cho các con nên lớp tan lúc ${n.endTime} thay vì ${session.endTime}. ${first} sẽ ra cổng ngay sau đó.${note ? ` Thầy ghi: ${note}.` : ""} ${cap(w.you)} bấm "Đã biết" hoặc "Xe đang đợi ở cổng" để thầy nắm nhé.`;
      },
      data: { screen: "pickup", id: n.id },
      dedupeKey: `pickup:${n.id}`,
      push: "immediate",
      now,
    });
  }
  return toView(n);
}

/** Thông báo về muộn hôm nay của một lớp (bảng điểm danh của thầy, Trang chính của app) */
export async function pickupToday(classId: string | null, now = new Date()): Promise<PickupView | null> {
  if (!classId) return null;
  const n = await prisma.pickupNotice.findUnique({ where: { classId_day_slot: { classId, day: vnDay(now), slot: 1 } }, select: noticeSelect });
  return n ? toView(n) : null;
}

/** Thông báo về muộn hôm nay của lớp mà con đang học hôm nay (Trang chính của app; theo lịch riêng nếu có) */
export async function pickupTodayForStudent(studentId: string, now = new Date()): Promise<PickupView | null> {
  const classIds = await classesOn(await planOf(studentId), vnDay(now));
  if (classIds.length === 0) return null;
  const n = await prisma.pickupNotice.findFirst({ where: { classId: { in: classIds }, day: vnDay(now), slot: 1 }, orderBy: { createdAt: "desc" }, select: noticeSelect });
  return n ? toView(n) : null;
}

/** Con của phụ huynh có học buổi của thông báo này (lịch lớp hoặc lịch riêng) */
async function linkedAttendee(parentId: string, n: { classId: string; day: string }) {
  const links = await prisma.parentLink.findMany({ where: { parentId }, orderBy: { createdAt: "asc" }, select: { studentId: true, student: { select: { name: true } } } });
  if (links.length === 0) return null;
  const plans = await plansOf(links.map((l) => l.studentId));
  const extraDay = !!(await prisma.sessionOverride.findFirst({ where: { classId: n.classId, day: n.day, kind: "EXTRA" }, select: { id: true } }));
  return links.find((l) => { const p = plans.get(l.studentId); return !!p && attends(p, n.classId, n.day, extraDay); }) ?? null;
}

export async function pickupReplies(noticeId: string): Promise<PickupReplyRow[]> {
  const rows = await prisma.pickupReply.findMany({ where: { noticeId }, orderBy: { createdAt: "asc" }, select: { parentId: true, studentId: true, reply: true, createdAt: true, parent: { select: { name: true } } } });
  if (rows.length === 0) return [];
  const [students, links] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: rows.map((r) => r.studentId) } }, select: { id: true, name: true } }),
    prisma.parentLink.findMany({ where: { parentId: { in: rows.map((r) => r.parentId) }, studentId: { in: rows.map((r) => r.studentId) } }, select: { parentId: true, studentId: true, relation: true } }),
  ]);
  const name = new Map(students.map((s) => [s.id, s.name ?? "Học sinh"]));
  const rel = new Map(links.map((l) => [`${l.parentId}:${l.studentId}`, l.relation]));
  return rows.map((r) => ({ parentId: r.parentId, parentName: r.parent.name, relation: rel.get(`${r.parentId}:${r.studentId}`) ?? null, studentId: r.studentId, studentName: name.get(r.studentId) ?? "Học sinh", reply: r.reply, at: r.createdAt.toISOString() }));
}

/** Phụ huynh xem một thông báo về muộn (phải có con trong lớp đó) kèm câu trả lời của mình */
export async function pickupForParent(parentId: string, noticeId: string): Promise<PickupView & { myReply: PickupReplyKind | null; childFirstName: string }> {
  const n = await prisma.pickupNotice.findUnique({ where: { id: noticeId }, select: noticeSelect });
  if (!n) throw new ParentError("NOT_FOUND", "Thông báo này không còn.");
  const link = await linkedAttendee(parentId, n);
  if (!link) throw new ParentError("NOT_FOUND", "Thông báo này không thuộc lớp của con bạn.");
  const mine = await prisma.pickupReply.findUnique({ where: { noticeId_parentId: { noticeId, parentId } }, select: { reply: true } });
  return { ...toView(n), myReply: mine?.reply ?? null, childFirstName: firstName(link.student.name) };
}

/** Phụ huynh trả lời một chạm (bấm lại thì đổi); chỉ trong ngày của buổi */
export async function replyPickup(parentId: string, noticeId: string, reply: PickupReplyKind, now = new Date()): Promise<void> {
  const n = await prisma.pickupNotice.findUnique({ where: { id: noticeId }, select: { id: true, classId: true, day: true } });
  if (!n) throw new ParentError("NOT_FOUND", "Thông báo này không còn.");
  if (n.day !== vnDay(now)) throw new ParentError("VALIDATION", "Buổi học này đã qua, không cần trả lời nữa.");
  const link = await linkedAttendee(parentId, n);
  if (!link) throw new ParentError("NOT_FOUND", "Thông báo này không thuộc lớp của con bạn.");
  await prisma.pickupReply.upsert({
    where: { noticeId_parentId: { noticeId, parentId } },
    update: { reply, studentId: link.studentId, createdAt: now },
    create: { noticeId, parentId, studentId: link.studentId, reply, createdAt: now },
  });
}

export interface StudentPickupState {
  /** Đang trong cửa sổ bấm (15 phút cuối buổi tới 30 phút sau khi tan) */
  canPing: boolean;
  /** Đã bấm rồi (mỗi buổi một lần) */
  sent: boolean;
  /** Giờ tan hôm nay (tính cả về muộn) */
  endTime: string | null;
  /** Có phụ huynh dùng app không (không có thì không hiện thẻ) */
  hasParents: boolean;
}

/** Trạng thái thẻ "Con đang ra cổng" trên trang chủ học sinh */
export async function studentPickupState(studentId: string, now = new Date()): Promise<StudentPickupState> {
  const none: StudentPickupState = { canPing: false, sent: false, endTime: null, hasParents: false };
  const s = await prisma.user.findUnique({ where: { id: studentId }, select: { studentType: true, _count: { select: { parentLinks: true } } } });
  if (!s || s.studentType !== "OFFLINE" || s._count.parentLinks === 0) return none;
  const today = vnDay(now);
  // Theo lịch riêng nếu có (PLAN-lich-rieng): buổi tại lớp hôm nay của em + về muộn của lớp em học hôm nay
  const plan = await planOf(studentId);
  if (!plan?.homeClassId && !plan?.slots) return none;
  const [sessions, notice] = await Promise.all([studentSessionsOn(plan, today), pickupTodayForStudent(studentId, now)]);
  const session = sessions.find((x) => x.mode === "OFFLINE");
  if (!session) return { ...none, hasParents: true };
  const end = notice ? (minutesOf(notice.endTime) ?? 0) : (minutesOf(session.endTime) ?? 0);
  const nowMin = vnMinuteOfDay(now);
  const canPing = nowMin >= end - PING_BEFORE_END_MIN && nowMin <= end + PICKUP_AFTER_END_MIN;
  const sent = !!(await prisma.parentNotification.findFirst({ where: { studentId, dedupeKey: `pickup-ping:${studentId}:${today}` }, select: { id: true } }));
  return { canPing, sent, endTime: hhmm(end), hasParents: true };
}

/** Học sinh bấm "Con đang ra cổng" → push ngay cho bố mẹ (một lần mỗi buổi) */
export async function studentPickupPing(studentId: string, now = new Date()): Promise<{ sent: boolean; message: string }> {
  const st = await studentPickupState(studentId, now);
  if (!st.hasParents) return { sent: false, message: "Bố mẹ chưa dùng app nên chưa báo được." };
  if (st.sent) return { sent: false, message: "Em đã báo rồi, bố mẹ đã nhận được." };
  if (!st.canPing) return { sent: false, message: `Chỉ bấm được trong 15 phút cuối buổi (tan lúc ${st.endTime ?? "…"}).` };
  const s = await prisma.user.findUniqueOrThrow({ where: { id: studentId }, select: { name: true } });
  const first = firstName(s.name);
  const n = await notifyParents(await parentsOfStudent(studentId), studentId, {
    type: "pickup",
    title: `${first} đang ra cổng`,
    body: (p) => {
      const w = pronouns(p.relation);
      return `${cap(w.you)} ơi, ${first} vừa bấm báo đang xuống cầu thang ra cổng. ${cap(w.you)} đón ${first} nhé.`;
    },
    data: { screen: "attendance", day: vnDay(now) },
    dedupeKey: `pickup-ping:${studentId}:${vnDay(now)}`,
    push: "immediate",
    now,
  });
  return n > 0 ? { sent: true, message: "Đã báo bố mẹ: em đang ra cổng." } : { sent: false, message: "Em đã báo rồi, bố mẹ đã nhận được." };
}

/** Thầy xoá báo về muộn (nhầm) — phụ huynh được báo lại */
export async function deletePickupNotice(id: string, now = new Date()) {
  const n = await prisma.pickupNotice.findUnique({ where: { id }, select: noticeSelect });
  if (!n) return;
  await prisma.pickupNotice.delete({ where: { id } });
  const students = await attendeesOf(n.classId, n.day);
  for (const s of students) {
    await notifyParents(await parentsOfStudent(s.id), s.id, {
      type: "pickup",
      title: `Lớp ${n.studyClass.name} tan đúng giờ ${toView(n).originalEndTime}`,
      body: "Thầy đã huỷ báo về muộn. Lớp tan đúng giờ như thường lệ.",
      data: { screen: "attendance", day: n.day },
      dedupeKey: `pickup:${n.id}:cancel`,
      push: "immediate",
      now,
    });
  }
  void notifyTeachers;
}
