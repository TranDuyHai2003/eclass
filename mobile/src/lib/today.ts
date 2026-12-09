/**
 * Câu "Hôm nay" ở Trang chính (PLAN mục 8.3), theo thứ tự ưu tiên:
 * đã điểm danh hôm nay → có buổi chưa kết thúc → không có buổi (buổi tới) → chưa có lịch.
 * Hàm thuần để test từng trường hợp.
 */
import type { Summary } from "@/shared/parent-api";
import { fmtNextDay, fmtTime, type AttendanceStatus } from "./format";
import { formatWeekdayDM } from "@/shared/vn-date";

export type TodayTone = "green" | "amber" | "blue" | "red" | "muted";
export interface TodayCard {
  tone: TodayTone;
  /** "HÔM NAY · THỨ 4, 09/12" */
  heading: string;
  /** Câu chính, chữ to */
  title: string;
  /** Dòng phụ */
  sub: string | null;
  /** Trạng thái điểm danh hôm nay (để vẽ biểu tượng) */
  status: AttendanceStatus | null;
  /** Ghi chú lịch của thầy (vd Nghỉ Tết) */
  notice: string | null;
}

const TONE_OF: Record<AttendanceStatus, TodayTone> = { PRESENT: "green", LATE: "amber", ABSENT_EXCUSED: "blue", ABSENT_UNEXCUSED: "red" };
const SENTENCE: Record<AttendanceStatus, (n: string) => string> = {
  PRESENT: (n) => `${n} đã có mặt ở lớp`,
  LATE: (n) => `${n} đi học muộn`,
  ABSENT_EXCUSED: (n) => `${n} nghỉ học có phép`,
  ABSENT_UNEXCUSED: (n) => `${n} nghỉ học không phép`,
};

export function todayCard(s: Pick<Summary, "child" | "today" | "schedule" | "attendance">): TodayCard {
  const name = s.child.firstName;
  const heading = `Hôm nay · ${formatWeekdayDM(s.today)}`;
  const notice = s.schedule.notice;
  const online = s.child.studentType === "ONLINE";
  const marked = s.attendance?.today ?? null;
  if (marked) {
    return {
      tone: TONE_OF[marked.status],
      heading,
      title: SENTENCE[marked.status](name),
      sub: [`Thầy điểm danh lúc ${fmtTime(marked.markedAt)}`, marked.note ? `Thầy ghi: ${marked.note}` : null].filter(Boolean).join(" · "),
      status: marked.status,
      notice,
    };
  }
  const next = s.schedule.next;
  if (next && next.date === s.today) {
    const when = next.ongoing ? `đang có buổi học (${next.startTime} đến ${next.endTime})` : `có buổi học lúc ${next.startTime}`;
    return {
      tone: "blue",
      heading,
      title: `Hôm nay ${name} ${when}`,
      sub: online || next.mode === "ONLINE" ? "Buổi học online, không điểm danh tại lớp." : "Thầy điểm danh xong, app sẽ báo ở đây.",
      status: null,
      notice,
    };
  }
  if (next) {
    return {
      tone: "muted",
      heading,
      title: `Hôm nay ${name} không có buổi học`,
      sub: `Buổi tới: ${fmtNextDay(next.date, s.today)} lúc ${next.startTime}${next.mode === "ONLINE" ? " (online)" : ""}`,
      status: null,
      notice,
    };
  }
  if (s.schedule.items.length === 0) {
    return { tone: "muted", heading, title: `Chưa có lịch học của ${name}`, sub: "Khi thầy xếp lịch, app sẽ hiện ở đây.", status: null, notice };
  }
  return { tone: "muted", heading, title: `Hôm nay ${name} không có buổi học`, sub: null, status: null, notice };
}
