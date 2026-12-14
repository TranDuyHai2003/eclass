/**
 * Trang chính của app (PLAN mục 8.3): "Hôm nay", "Cần chú ý", bài gần đây, đi học tháng này, hoạt động gần đây.
 * Mọi số lấy từ childGrades / childHomework / childAttendanceMonth — không tính lại ở đâu khác.
 */
import { prisma } from "@/lib/prisma";
import { STATUS_LABEL_PARENT } from "@/lib/attendance/shared";
import { addDays, formatVnTime, formatWeekdayDM, vnDay, vnMonth, formatDM } from "@/shared/vn-date";
import type { ActivityItem, AttentionItem, GradeItem, HomeworkItem, Summary } from "@/shared/parent-api";
import { childAttendanceMonth, childLastAttendance, childSchedule, countStatuses } from "./attendance";
import type { ChildCtx } from "./children";
import { childGrades } from "./grades";
import { childHomework } from "./homework";
import { listAnnouncementsForParent } from "@/lib/parent-app/announcements";
import { unreadCounts } from "@/lib/parent-app/devices";
import { fmtVnd, listFeesForChild } from "@/lib/parent-app/fees";
import { listLeavesForChild } from "@/lib/parent-app/leaves";
import { listRemarksForChild } from "@/lib/parent-app/remarks";
import { pickupTodayForStudent } from "@/lib/parent-app/pickup";
import { prisma as db } from "@/lib/prisma";
import { formatDMY, formatMonth } from "@/shared/vn-date";

const DUE_SOON_MS = 3 * 86_400_000;
const ACTIVITY_WINDOW_MS = 30 * 86_400_000;
export const ACTIVITY_PAGE = 30;

/** 8.5 → "8,5" (người Việt viết dấu phẩy) */
export const fmtScore = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

/** "Hạn nộp hôm nay, 21:00" / "Hạn nộp ngày mai (T5 10/12)" / "Hạn nộp Thứ Bảy, 12/12" */
function dueSoonDetail(dueAt: string, now: Date): string {
  const d = new Date(dueAt);
  const day = vnDay(d);
  const today = vnDay(now);
  const hhmm = formatVnTime(d);
  if (day === today) return `Hạn nộp hôm nay, ${hhmm}`;
  if (day === addDays(today, 1)) return `Hạn nộp ngày mai, ${hhmm}`;
  return `Hạn nộp ${formatWeekdayDM(day)}, ${hhmm}`;
}

function attention(grades: GradeItem[], homework: HomeworkItem[], attendance: { day: string; status: string; note: string | null }[], today: string, now: Date): AttentionItem[] {
  const red: AttentionItem[] = [];
  const amber: AttentionItem[] = [];
  for (const g of grades) {
    if (g.state === "overdue") red.push({ level: "red", type: "overdue_test", title: `Chưa làm: ${g.title}`, detail: `Đã quá hạn từ ${formatDM(vnDay(new Date(g.dueAt!)))}`, ref: { kind: "test", id: g.testId } });
    else if (g.state === "not_done" && g.dueAt && new Date(g.dueAt).getTime() - now.getTime() < DUE_SOON_MS)
      amber.push({ level: "amber", type: "due_soon_test", title: `Sắp hết hạn: ${g.title}`, detail: dueSoonDetail(g.dueAt, now), ref: { kind: "test", id: g.testId } });
  }
  for (const h of homework) {
    if (h.state === "overdue") red.push({ level: "red", type: "overdue_homework", title: `Chưa nộp bài tập: ${h.title}`, detail: `Đã quá hạn từ ${formatDM(vnDay(new Date(h.dueAt!)))}`, ref: { kind: "homework", id: h.lessonId } });
    else if (h.state === "not_submitted" && h.dueAt && new Date(h.dueAt).getTime() - now.getTime() < DUE_SOON_MS)
      amber.push({ level: "amber", type: "due_soon_homework", title: `Sắp hết hạn nộp: ${h.title}`, detail: dueSoonDetail(h.dueAt, now), ref: { kind: "homework", id: h.lessonId } });
  }
  for (const a of attendance) {
    if (a.status === "ABSENT_UNEXCUSED") red.push({ level: "red", type: "absent", title: `Nghỉ không phép · ${formatWeekdayDM(a.day)}`, detail: a.note ? `Thầy ghi: ${a.note}` : null, ref: { kind: "attendance", id: a.day } });
    else if (a.status === "LATE" && a.day === today) amber.push({ level: "amber", type: "late_today", title: "Hôm nay đi muộn", detail: a.note ? `Thầy ghi: ${a.note}` : null, ref: { kind: "attendance", id: a.day } });
  }
  return [...red, ...amber];
}

/** Dòng hoạt động 30 ngày (PLAN L2: mốc "đã nộp lúc", không có mốc chấm) */
/** Con trỏ phân trang `before`: "ISO" (bản cũ) hoặc "ISO|kind:id" — nhiều mục cùng mốc (cả lớp chung hạn nộp) không bị bỏ sót */
export interface Cursor {
  at: string;
  key: string | null;
}
export function parseCursor(before: string | null | undefined): Cursor | undefined {
  if (!before) return undefined;
  const [at, key] = before.split("|");
  if (Number.isNaN(new Date(at).getTime())) return undefined;
  return { at: new Date(at).toISOString(), key: key || null };
}
const keyOf = (i: ActivityItem) => (i.ref ? `${i.ref.kind}:${i.ref.id}` : "");
/** Mới nhất trước; cùng mốc thì theo khoá giảm dần (ổn định giữa các trang) */
export const byNewest = (a: ActivityItem, b: ActivityItem) => b.at.localeCompare(a.at) || keyOf(b).localeCompare(keyOf(a));
export const afterCursor = (i: ActivityItem, c?: Cursor) => !c || i.at < c.at || (i.at === c.at && c.key !== null && keyOf(i) < c.key);
export const cursorOf = (i: ActivityItem) => `${i.at}|${keyOf(i)}`;

export function buildActivity(
  grades: GradeItem[],
  homework: HomeworkItem[],
  attendance: { day: string; status: string; note: string | null; markedAt: string }[],
  now: Date,
  before?: Cursor,
  limit: number = ACTIVITY_PAGE,
): { items: ActivityItem[]; nextBefore: string | null } {
  const since = now.getTime() - ACTIVITY_WINDOW_MS;
  const out: ActivityItem[] = [];
  for (const a of attendance) {
    out.push({ at: a.markedAt, type: "attendance", title: `${STATUS_LABEL_PARENT[a.status as keyof typeof STATUS_LABEL_PARENT]} · ${formatWeekdayDM(a.day)}`, detail: a.note ? `Thầy ghi: ${a.note}` : null, ref: { kind: "attendance", id: a.day } });
  }
  for (const g of grades) {
    for (const s of g.submissions) {
      if (s.score !== null) out.push({ at: s.at, type: "graded", title: `Có điểm: ${g.title}`, detail: `${fmtScore(s.score)} điểm${s.onTime === false ? " · nộp trễ" : ""}`, ref: { kind: "test", id: g.testId } });
      else out.push({ at: s.at, type: "pending", title: `Đã nộp, chờ thầy chấm: ${g.title}`, detail: s.onTime === false ? "Nộp trễ" : null, ref: { kind: "test", id: g.testId } });
    }
    if (g.state === "overdue") out.push({ at: g.dueAt!, type: "overdue", title: `Quá hạn chưa làm: ${g.title}`, detail: g.courseTitle, ref: { kind: "test", id: g.testId } });
  }
  for (const h of homework) {
    if (h.submittedAt) out.push({ at: h.submittedAt, type: "homework_submitted", title: `Đã nộp bài tập: ${h.title}`, detail: `${h.attachmentCount} ảnh${h.onTime === false ? " · nộp trễ" : ""}`, ref: { kind: "homework", id: h.lessonId } });
    if (h.state === "overdue") out.push({ at: h.dueAt!, type: "overdue", title: `Quá hạn chưa nộp: ${h.title}`, detail: h.courseTitle, ref: { kind: "homework", id: h.lessonId } });
  }
  const filtered = out.filter((i) => new Date(i.at).getTime() >= since && new Date(i.at).getTime() <= now.getTime() && afterCursor(i, before)).sort(byNewest);
  const page = filtered.slice(0, limit);
  return { items: page, nextBefore: filtered.length > limit ? cursorOf(page[page.length - 1]) : null };
}

/** Hoạt động gần đây (30 ngày, phân trang bằng `before`). Kết quả BTVN thầy chấm lấy mốc updatedAt của bài nộp (gần đúng). */
export async function childActivity(child: ChildCtx, now: Date, before?: Cursor) {
  const [grades, homework, att, subs] = await Promise.all([
    childGrades(child.id, now),
    childHomework(child.id, now),
    recentAttendance(child.id, now),
    prisma.homeworkSubmission.findMany({ where: { userId: child.id, status: { not: "PENDING" } }, select: { lessonId: true, updatedAt: true } }),
  ]);
  const gradedAt = new Map(subs.map((s) => [s.lessonId, s.updatedAt.toISOString()]));
  const all = buildActivity(grades.items, homework.items, att, now, before, Number.MAX_SAFE_INTEGER).items;
  for (const h of homework.items) {
    const at = gradedAt.get(h.lessonId);
    if (at && (h.state === "passed" || h.state === "failed") && new Date(at).getTime() >= now.getTime() - ACTIVITY_WINDOW_MS) {
      const item: ActivityItem = { at, type: "homework_result", title: `Thầy chấm bài tập: ${h.title} — ${h.state === "passed" ? "Đạt" : "Chưa đạt"}`, detail: h.feedback, ref: { kind: "homework", id: h.lessonId } };
      if (afterCursor(item, before)) all.push(item);
    }
  }
  all.sort(byNewest);
  const page = all.slice(0, ACTIVITY_PAGE);
  return { items: page, nextBefore: all.length > ACTIVITY_PAGE ? cursorOf(page[page.length - 1]) : null };
}

async function recentAttendance(childId: string, now: Date) {
  const thisMonth = vnMonth(now);
  const prev = vnMonth(now.getTime() - 31 * 86_400_000);
  const [a, b] = await Promise.all([childAttendanceMonth(childId, thisMonth), prev !== thisMonth ? childAttendanceMonth(childId, prev) : Promise.resolve([])]);
  return [...a, ...b];
}

const REMARK_RECENT_MS = 60 * 86_400_000;

export async function childSummary(child: ChildCtx, now: Date, notice: string | null, parentId: string): Promise<Omit<Summary, "serverTime">> {
  const today = vnDay(now);
  const month = vnMonth(now);
  const prevMonth = vnMonth(now.getTime() - 31 * 86_400_000);
  const [schedule, grades, homework, monthDays, last, prevDays, remarks, announcements, fees, unread, leaves, pickup] = await Promise.all([
    childSchedule(child.id, now, notice),
    childGrades(child.id, now),
    childHomework(child.id, now),
    child.studentType === "OFFLINE" ? childAttendanceMonth(child.id, month) : Promise.resolve([]),
    child.studentType === "OFFLINE" ? childLastAttendance(child.id) : Promise.resolve(null),
    child.studentType === "OFFLINE" && prevMonth !== month ? childAttendanceMonth(child.id, prevMonth) : Promise.resolve([]),
    listRemarksForChild(child.id, 1),
    listAnnouncementsForParent(parentId, 10),
    child.canViewBilling ? listFeesForChild(child.id, now) : Promise.resolve([]),
    unreadCounts(parentId),
    listLeavesForChild(child.id, today),
    child.studentType === "OFFLINE" ? pickupTodayForStudent(child.id, now) : Promise.resolve(null),
  ]);
  // Đợt 4: báo về muộn hôm nay (kèm câu trả lời của phụ huynh này)
  const myReply = pickup ? (await db.pickupReply.findUnique({ where: { noticeId_parentId: { noticeId: pickup.id, parentId } }, select: { reply: true } }))?.reply ?? null : null;
  const remark = remarks[0] && now.getTime() - new Date(remarks[0].createdAt).getTime() < REMARK_RECENT_MS ? remarks[0] : null;
  const announcement = announcements.find((a) => !a.read) ?? announcements.find((a) => a.pinned) ?? null;
  // Khoản cần chú ý: quá hạn trước, rồi sắp hạn, rồi chưa đóng của tháng này
  const fee = fees.find((f) => f.status === "overdue") ?? fees.find((f) => f.status === "due_soon") ?? fees.find((f) => f.status === "unpaid" && f.month === month) ?? null;
  const extra: AttentionItem[] = [];
  if (fee?.status === "overdue") extra.push({ level: "red", type: "fee_overdue", title: `Học phí ${formatMonth(fee.month).toLowerCase()} đã quá hạn`, detail: `${fmtVnd(fee.amount - fee.paidAmount)} · hạn ${formatDMY(fee.dueDay!)}`, ref: { kind: "fee", id: fee.id } });
  else if (fee?.status === "due_soon") extra.push({ level: "amber", type: "fee_due_soon", title: `Sắp tới hạn học phí ${formatMonth(fee.month).toLowerCase()}`, detail: `${fmtVnd(fee.amount - fee.paidAmount)} · hạn ${formatDMY(fee.dueDay!)}`, ref: { kind: "fee", id: fee.id } });
  for (const l of leaves) if (l.status === "PENDING") extra.push({ level: "amber", type: "leave_pending", title: `Đơn xin nghỉ ${formatWeekdayDM(l.day)} đang chờ thầy duyệt`, detail: l.reason, ref: { kind: "leave", id: l.id } });
  const { counts, rate } = countStatuses(monthDays);
  const recent = (xs: GradeItem[]) => xs.filter((g) => g.state === "graded" || g.state === "pending").sort((a, b) => (b.latestSubmittedAt ?? "").localeCompare(a.latestSubmittedAt ?? "")).slice(0, 3);
  const activity = buildActivity(grades.items, homework.items, [...monthDays, ...prevDays], now).items.slice(0, 5);
  const { id, name, firstName, className, studentType, avatarUrl, relation, canViewBilling } = child;
  return {
    child: { id, name, firstName, className, studentType, avatarUrl, relation, canViewBilling },
    today,
    schedule,
    attendance:
      child.studentType === "OFFLINE"
        ? { month, counts, rate, markedCount: monthDays.length, today: monthDays.find((d) => d.day === today) ?? null, last }
        : null,
    grades: { average: grades.average, gradedCount: grades.gradedCount, pendingCount: grades.pendingCount, notDoneCount: grades.notDoneCount, latest: recent(grades.items) },
    homework: {
      notSubmittedCount: homework.notSubmittedCount,
      overdueCount: homework.items.filter((h) => h.state === "overdue").length,
      pendingCount: homework.pendingCount,
      latest: homework.items
        .filter((h) => h.state !== "not_submitted" && h.state !== "overdue")
        .sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""))
        .slice(0, 3),
    },
    attention: [...attention(grades.items, homework.items, monthDays, today, now), ...extra],
    activity,
    remark,
    announcement,
    fee,
    unread,
    pickup: pickup ? { id: pickup.id, className: pickup.className, day: pickup.day, minutes: pickup.minutes, endTime: pickup.endTime, originalEndTime: pickup.originalEndTime, note: pickup.note, at: pickup.at, myReply, childFirstName: firstName } : null,
  };
}
