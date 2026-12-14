/**
 * Lịch riêng cho từng học sinh (docs/ai-reviews/parent-app/PLAN-lich-rieng.md): học chéo ca (Thứ 2 lớp B, Thứ 5 lớp A) hoặc chỉ
 * học vài buổi. Không có dòng StudentScheduleSlot = theo lịch lớp mình. Mọi chỗ cần "em này có học buổi lớp X ngày d không"
 * (danh sách điểm danh, lịch trong app, xin nghỉ, báo nghỉ / học bù, về muộn, bản tin) đi qua file này.
 */
import { prisma } from "@/lib/prisma";
import { compareVietnameseName } from "@/lib/utils";
import { WEEKDAY_LONG, type Weekday, weekdayOf } from "@/shared/vn-date";
import { AttendanceError } from "./save-error";
import { sessionsOnDay, type ScheduleItem, type ScheduleOverride } from "./schedule";

export interface Slot {
  classId: string;
  weekday: number;
}

export interface Plan {
  studentId: string;
  /** Lớp của em (User.classId) */
  homeClassId: string | null;
  /** null = theo lịch lớp; mảng = lịch riêng */
  slots: Slot[] | null;
}

/** Học sinh được điểm danh / có lịch riêng: OFFLINE, đã duyệt, không phải tài khoản thử */
export const OFFLINE_STUDENT = { role: "STUDENT", studentType: "OFFLINE", isApproved: true, isDemo: false } as const;

export async function plansOf(studentIds: string[]): Promise<Map<string, Plan>> {
  const out = new Map<string, Plan>();
  if (studentIds.length === 0) return out;
  const [users, slots] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: studentIds } }, select: { id: true, classId: true } }),
    prisma.studentScheduleSlot.findMany({ where: { studentId: { in: studentIds } }, select: { studentId: true, classId: true, weekday: true } }),
  ]);
  for (const u of users) out.set(u.id, { studentId: u.id, homeClassId: u.classId, slots: null });
  for (const s of slots) {
    const p = out.get(s.studentId);
    if (p) (p.slots ??= []).push({ classId: s.classId, weekday: s.weekday });
  }
  return out;
}

export async function planOf(studentId: string): Promise<Plan | null> {
  return (await plansOf([studentId])).get(studentId) ?? null;
}

/** Em có học lớp X ngày d không. `extraDay` = d là ngày học bù (EXTRA) của X. */
export function attends(plan: Plan, classId: string, day: string, extraDay = false): boolean {
  if (!plan.slots) return plan.homeClassId === classId;
  const wd = weekdayOf(day);
  if (plan.slots.some((s) => s.classId === classId && s.weekday === wd)) return true;
  return extraDay && plan.slots.some((s) => s.classId === classId);
}

/**
 * Học sinh học lớp X ngày d (chưa tính bản ghi đã lưu / thêm tay): em theo lịch lớp của X + em lịch riêng (của mọi lớp) có buổi
 * X ngày đó. Sắp theo tên.
 */
export async function attendeesOf(classId: string, day: string): Promise<{ id: string; name: string | null; image: string | null; classId: string | null }[]> {
  const wd = weekdayOf(day);
  const extraDay = !!(await prisma.sessionOverride.findFirst({ where: { classId, day, kind: "EXTRA" }, select: { id: true } }));
  const students = await prisma.user.findMany({
    where: {
      ...OFFLINE_STUDENT,
      OR: [
        { classId, scheduleSlots: { none: {} } },
        { scheduleSlots: { some: extraDay ? { classId } : { classId, weekday: wd } } },
      ],
    },
    select: { id: true, name: true, image: true, classId: true },
  });
  return students.sort((a, b) => compareVietnameseName(a.name, b.name));
}

/** Các lớp em học ngày d (chưa trừ ngày nghỉ): theo lịch lớp = lớp mình; lịch riêng = lớp có buổi thứ đó hoặc có học bù hôm đó */
export async function classesOn(plan: Plan | null, day: string): Promise<string[]> {
  if (!plan) return [];
  if (!plan.slots) return plan.homeClassId ? [plan.homeClassId] : [];
  const wd = weekdayOf(day);
  const mine = [...new Set(plan.slots.map((s) => s.classId))];
  const extras = new Set((await prisma.sessionOverride.findMany({ where: { classId: { in: mine }, day, kind: "EXTRA" }, select: { classId: true } })).map((o) => o.classId));
  return mine.filter((c) => extras.has(c) || plan.slots!.some((s) => s.classId === c && s.weekday === wd));
}

/** Phụ huynh của những em học lớp X ngày d (báo nghỉ / học bù / về muộn) */
export async function parentIdsOfAttendees(classId: string, day: string): Promise<string[]> {
  const ids = (await attendeesOf(classId, day)).map((s) => s.id);
  if (ids.length === 0) return [];
  const links = await prisma.parentLink.findMany({ where: { studentId: { in: ids } }, select: { parentId: true } });
  return [...new Set(links.map((l) => l.parentId))];
}

/** Lịch tuần + ngoại lệ của một lớp trong khoảng ngày (đọc chung một lần cho nhiều lớp) */
async function classData(classIds: string[], fromDay: string, toDay: string) {
  const [items, overrides] = await Promise.all([
    prisma.classSchedule.findMany({ where: { classId: { in: classIds } }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }], select: { classId: true, weekday: true, startTime: true, endTime: true, mode: true } }),
    prisma.sessionOverride.findMany({ where: { classId: { in: classIds }, day: { gte: fromDay, lte: toDay } }, orderBy: { day: "asc" }, select: { classId: true, day: true, kind: true, startTime: true, endTime: true, mode: true, note: true } }),
  ]);
  return { items, overrides };
}

type OverrideFull = Required<ScheduleOverride>;

/**
 * Lịch của MỘT học sinh dạng app hiểu (danh sách buổi tuần + ngoại lệ): theo lịch lớp thì y như lớp; lịch riêng thì gom buổi của
 * từng (lớp, thứ) đã chọn, nghỉ của lớp X chỉ tính ngày em học X, học bù của X tính nếu em có buổi ở X. Hôm em có buổi ở hai lớp
 * mà chỉ một lớp nghỉ → bỏ dấu nghỉ (app chỉ có "nghỉ cả ngày"; PLAN mục 3.2).
 */
export async function studentSchedule(plan: Plan | null, fromDay: string, toDay: string): Promise<{ items: ScheduleItem[]; overrides: OverrideFull[] }> {
  if (!plan) return { items: [], overrides: [] };
  if (!plan.slots) {
    if (!plan.homeClassId) return { items: [], overrides: [] };
    const d = await classData([plan.homeClassId], fromDay, toDay);
    return { items: d.items.map(strip), overrides: d.overrides.map(stripO) };
  }
  const classIds = [...new Set(plan.slots.map((s) => s.classId))];
  const d = await classData(classIds, fromDay, toDay);
  const picked = (classId: string, weekday: number) => plan.slots!.some((s) => s.classId === classId && s.weekday === weekday);
  const items = d.items.filter((it) => picked(it.classId, it.weekday));
  const overrides: OverrideFull[] = [];
  const seen = new Set<string>();
  for (const o of d.overrides) {
    const wd = weekdayOf(o.day);
    if (o.kind === "CANCELLED") {
      if (!picked(o.classId, wd)) continue;
      // Hôm đó em còn buổi ở lớp khác không bị nghỉ → không đánh dấu nghỉ cả ngày
      const others = items.filter((it) => it.weekday === wd && it.classId !== o.classId);
      const othersCancelled = others.every((it) => d.overrides.some((x) => x.classId === it.classId && x.day === o.day && x.kind === "CANCELLED"));
      if (others.length > 0 && !othersCancelled) continue;
    }
    const key = `${o.day}|${o.kind}|${o.startTime ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    overrides.push(stripO(o));
  }
  return { items: items.map(strip).sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime)), overrides };
}

const strip = (it: ScheduleItem & { classId?: string }): ScheduleItem => ({ weekday: it.weekday, startTime: it.startTime, endTime: it.endTime, mode: it.mode });
const stripO = (o: OverrideFull & { classId?: string }): OverrideFull => ({ day: o.day, kind: o.kind, startTime: o.startTime, endTime: o.endTime, mode: o.mode, note: o.note });

/** Buổi của em trong một ngày (theo lịch của em) */
export async function studentSessionsOn(plan: Plan | null, day: string): Promise<ScheduleItem[]> {
  const s = await studentSchedule(plan, day, day);
  return sessionsOnDay(s.items, day, s.overrides);
}

// ---- Thầy: đặt / xoá lịch riêng ----

export interface PlanSlotView {
  classId: string;
  className: string;
  weekday: number;
  /** Buổi của lớp đó vào thứ này ("18:00–20:00 · Tại lớp"); rỗng = lớp đã bỏ thứ này khỏi lịch */
  times: string[];
}
export interface PlanRow {
  studentId: string;
  name: string;
  homeClassId: string | null;
  homeClassName: string | null;
  slots: PlanSlotView[];
}

/** Em có lịch riêng liên quan tới lớp X: em của lớp X có lịch riêng, hoặc em lớp khác có buổi ở lớp X */
export async function plansForClass(classId: string): Promise<PlanRow[]> {
  const users = await prisma.user.findMany({
    where: { ...OFFLINE_STUDENT, scheduleSlots: { some: {} }, OR: [{ classId }, { scheduleSlots: { some: { classId } } }] },
    select: { id: true, name: true, classId: true, studyClass: { select: { name: true } }, scheduleSlots: { select: { classId: true, weekday: true, studyClass: { select: { name: true } } } } },
  });
  const classIds = [...new Set(users.flatMap((u) => u.scheduleSlots.map((s) => s.classId)))];
  const items = await prisma.classSchedule.findMany({ where: { classId: { in: classIds } }, orderBy: { startTime: "asc" }, select: { classId: true, weekday: true, startTime: true, endTime: true, mode: true } });
  return users
    .map((u) => ({
      studentId: u.id,
      name: u.name ?? "Học sinh",
      homeClassId: u.classId,
      homeClassName: u.studyClass?.name ?? null,
      slots: u.scheduleSlots
        .map((s) => ({
          classId: s.classId,
          className: s.studyClass.name,
          weekday: s.weekday,
          times: items.filter((it) => it.classId === s.classId && it.weekday === s.weekday).map((it) => `${it.startTime}–${it.endTime}${it.mode === "ONLINE" ? " · Online" : ""}`),
        }))
        .sort((a, b) => a.weekday - b.weekday || a.className.localeCompare(b.className)),
    }))
    .sort((a, b) => compareVietnameseName(a.name, b.name));
}

/**
 * Thay lịch riêng của một em. Mỗi (lớp, thứ) phải là buổi có trong lịch tuần của lớp đó. Chọn đúng y mọi thứ của lớp mình
 * (và không gì khác) → coi như theo lịch lớp: xoá lịch riêng. Mảng rỗng → báo lỗi (muốn theo lịch lớp thì dùng clearPlan).
 */
export async function setPlan(studentId: string, slots: Slot[], userId: string): Promise<{ custom: boolean }> {
  const student = await prisma.user.findFirst({ where: { id: studentId, ...OFFLINE_STUDENT }, select: { id: true, classId: true } });
  if (!student) throw new AttendanceError("Chỉ đặt lịch riêng cho học sinh học tại lớp, đã duyệt.", "NOT_FOUND");
  if (!Array.isArray(slots) || slots.length === 0) throw new AttendanceError("Hãy chọn ít nhất một buổi.");
  if (slots.length > 30) throw new AttendanceError("Chọn quá nhiều buổi.");
  const uniq = new Map<string, Slot>();
  for (const s of slots) {
    if (!s || typeof s.classId !== "string" || !Number.isInteger(s.weekday) || s.weekday < 1 || s.weekday > 7) throw new AttendanceError("Buổi đã chọn không hợp lệ.");
    uniq.set(`${s.classId}|${s.weekday}`, { classId: s.classId, weekday: s.weekday });
  }
  const list = [...uniq.values()];
  const items = await prisma.classSchedule.findMany({ where: { classId: { in: [...new Set(list.map((s) => s.classId))] } }, select: { classId: true, weekday: true, studyClass: { select: { name: true } } } });
  for (const s of list) {
    if (!items.some((it) => it.classId === s.classId && it.weekday === s.weekday)) {
      throw new AttendanceError(`${WEEKDAY_LONG[s.weekday as Weekday] ?? "Thứ này"} không có trong lịch của lớp đã chọn. Hãy tải lại trang.`);
    }
  }
  // Đúng y lịch lớp mình → không cần lịch riêng
  if (student.classId) {
    const home = new Set((await prisma.classSchedule.findMany({ where: { classId: student.classId }, select: { weekday: true } })).map((r) => r.weekday));
    if (list.every((s) => s.classId === student.classId) && list.length === home.size && list.every((s) => home.has(s.weekday))) {
      await prisma.studentScheduleSlot.deleteMany({ where: { studentId } });
      return { custom: false };
    }
  }
  await prisma.$transaction([
    prisma.studentScheduleSlot.deleteMany({ where: { studentId } }),
    prisma.studentScheduleSlot.createMany({ data: list.map((s) => ({ studentId, classId: s.classId, weekday: s.weekday, updatedById: userId })) }),
  ]);
  return { custom: true };
}

export async function clearPlan(studentId: string): Promise<boolean> {
  const r = await prisma.studentScheduleSlot.deleteMany({ where: { studentId } });
  return r.count > 0;
}
