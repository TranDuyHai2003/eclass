/**
 * Lịch tháng ở mục Đi học (PLAN mục 8.3): mỗi ô là một nút; bấm ngày nào cũng mở bảng chi tiết nói rõ
 * "không có buổi" / "chưa tới" / "có buổi nhưng thầy chưa điểm danh — không phải nghỉ học".
 */
import type { AttendanceMonth, LeaveItem, ScheduleOverride } from "@/shared/parent-api";
import { daysOfMonth, diffDays, weekdayOf } from "@/shared/vn-date";
import type { AttendanceStatus } from "./format";

export type DayKind = "marked" | "no_session" | "future" | "unmarked" | "cancelled";
export interface DayCell {
  day: string;
  /** Số ngày trong tháng */
  num: number;
  kind: DayKind;
  status: AttendanceStatus | null;
  /** Buổi theo lịch của hôm đó (giờ), kể cả buổi học bù */
  sessions: { startTime: string; endTime: string; mode: "ONLINE" | "OFFLINE"; extra?: boolean }[];
  records: AttendanceMonth["days"];
  /** Đợt 2: lớp nghỉ / học bù hôm đó */
  override: ScheduleOverride | null;
  /** Đợt 2: đơn xin nghỉ của con (chờ duyệt / đã đồng ý / từ chối) */
  leave: LeaveItem | null;
}

export function buildCells(data: Pick<AttendanceMonth, "month" | "days" | "schedule" | "today"> & { leaves?: LeaveItem[] }): DayCell[] {
  const byDay = new Map<string, AttendanceMonth["days"]>();
  for (const d of data.days) byDay.set(d.day, [...(byDay.get(d.day) ?? []), d]);
  const overrides = data.schedule.overrides ?? [];
  const leaves = new Map((data.leaves ?? []).filter((l) => l.status !== "CANCELLED").map((l) => [l.day, l]));
  return daysOfMonth(data.month).map((day) => {
    const wd = weekdayOf(day);
    const cancelled = overrides.find((o) => o.day === day && o.kind === "CANCELLED") ?? null;
    const extras = overrides.filter((o) => o.day === day && o.kind === "EXTRA" && o.startTime && o.endTime);
    const sessions = cancelled
      ? []
      : [
          ...data.schedule.items.filter((i) => i.weekday === wd).map(({ startTime, endTime, mode }) => ({ startTime, endTime, mode })),
          ...extras.map((o) => ({ startTime: o.startTime!, endTime: o.endTime!, mode: o.mode ?? "OFFLINE", extra: true })),
        ].sort((a, b) => a.startTime.localeCompare(b.startTime));
    const records = byDay.get(day) ?? [];
    let kind: DayKind;
    if (records.length) kind = "marked";
    else if (cancelled) kind = "cancelled";
    else if (!sessions.some((s) => s.mode === "OFFLINE")) kind = "no_session";
    else if (diffDays(data.today, day) > 0) kind = "future";
    else kind = "unmarked";
    // Nhiều ca một ngày: lấy trạng thái "nặng" nhất để tô ô
    const worst = records.map((r) => r.status).sort((a, b) => RANK[b] - RANK[a])[0] ?? null;
    return { day, num: Number(day.slice(-2)), kind, status: worst, sessions, records, override: cancelled ?? extras[0] ?? null, leave: leaves.get(day) ?? null };
  });
}

const RANK: Record<AttendanceStatus, number> = { PRESENT: 0, LATE: 1, ABSENT_EXCUSED: 2, ABSENT_UNEXCUSED: 3 };

/** Ô trống đầu tháng để ngày 1 rơi đúng cột thứ (cột đầu = Thứ 2) */
/** Chia ô thành các hàng 7 ô (Thứ 2 → Chủ nhật), ô trống = null; hàng cuối cũng đủ 7 để các cột thẳng nhau */
export function weekRows(cells: DayCell[], month: string): (DayCell | null)[][] {
  const padded: (DayCell | null)[] = [...Array.from({ length: leadingBlanks(month) }, () => null), ...cells];
  while (padded.length % 7) padded.push(null);
  const rows: (DayCell | null)[][] = [];
  for (let i = 0; i < padded.length; i += 7) rows.push(padded.slice(i, i + 7));
  return rows;
}

export function leadingBlanks(month: string): number {
  return weekdayOf(`${month}-01`) - 1;
}

/** Lời giải thích trong bảng chi tiết ngày khi chưa có điểm danh */
export function explainDay(cell: DayCell): string {
  switch (cell.kind) {
    case "cancelled":
      return `Thầy báo lớp nghỉ hôm này${cell.override?.note ? `: ${cell.override.note}` : "."}`;
    case "no_session":
      return "Hôm đó lớp không có buổi học tại lớp.";
    case "future":
      return cell.sessions.some((s) => s.extra) ? "Buổi học bù, chưa tới." : "Buổi này chưa tới.";
    case "unmarked":
      return "Có buổi học nhưng thầy chưa điểm danh. Đây không phải là nghỉ học.";
    default:
      return "";
  }
}

/** "Đi học 3 / 4 buổi" */
export function attendedText(counts: AttendanceMonth["counts"]): { attended: number; total: number } {
  const total = counts.present + counts.late + counts.excused + counts.unexcused;
  return { attended: counts.present + counts.late, total };
}

/** Nhãn đơn xin nghỉ trên lịch / bảng ngày */
export function leaveText(l: LeaveItem): string {
  switch (l.status) {
    case "PENDING":
      return `Bạn đã xin nghỉ (${l.reason}) · đang chờ thầy duyệt`;
    case "APPROVED":
      return `Thầy đã đồng ý cho nghỉ (${l.reason})${l.teacherNote ? ` · Thầy nhắn: ${l.teacherNote}` : ""}`;
    case "REJECTED":
      return `Thầy chưa đồng ý đơn nghỉ (${l.reason})${l.teacherNote ? ` · Thầy nhắn: ${l.teacherNote}` : ""}`;
    default:
      return "Bạn đã rút đơn xin nghỉ.";
  }
}
