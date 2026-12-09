/**
 * Lịch tháng ở mục Đi học (PLAN mục 8.3): mỗi ô là một nút; bấm ngày nào cũng mở bảng chi tiết nói rõ
 * "không có buổi" / "chưa tới" / "có buổi nhưng thầy chưa điểm danh — không phải nghỉ học".
 */
import type { AttendanceMonth } from "@/shared/parent-api";
import { daysOfMonth, diffDays, weekdayOf } from "@/shared/vn-date";
import type { AttendanceStatus } from "./format";

export type DayKind = "marked" | "no_session" | "future" | "unmarked";
export interface DayCell {
  day: string;
  /** Số ngày trong tháng */
  num: number;
  kind: DayKind;
  status: AttendanceStatus | null;
  /** Buổi theo lịch của hôm đó (giờ) */
  sessions: { startTime: string; endTime: string; mode: "ONLINE" | "OFFLINE" }[];
  records: AttendanceMonth["days"];
}

export function buildCells(data: Pick<AttendanceMonth, "month" | "days" | "schedule" | "today">): DayCell[] {
  const byDay = new Map<string, AttendanceMonth["days"]>();
  for (const d of data.days) byDay.set(d.day, [...(byDay.get(d.day) ?? []), d]);
  return daysOfMonth(data.month).map((day) => {
    const wd = weekdayOf(day);
    const sessions = data.schedule.items.filter((i) => i.weekday === wd).map(({ startTime, endTime, mode }) => ({ startTime, endTime, mode }));
    const records = byDay.get(day) ?? [];
    let kind: DayKind;
    if (records.length) kind = "marked";
    else if (!sessions.some((s) => s.mode === "OFFLINE")) kind = "no_session";
    else if (diffDays(data.today, day) > 0) kind = "future";
    else kind = "unmarked";
    // Nhiều ca một ngày: lấy trạng thái "nặng" nhất để tô ô
    const worst = records.map((r) => r.status).sort((a, b) => RANK[b] - RANK[a])[0] ?? null;
    return { day, num: Number(day.slice(-2)), kind, status: worst, sessions, records };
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
    case "no_session":
      return "Hôm đó lớp không có buổi học tại lớp.";
    case "future":
      return "Buổi này chưa tới.";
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
