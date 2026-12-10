/**
 * Thẻ "Hôm nay" ở đầu trang Lịch học (PLAN mục 8.3, giao diện 3.0), theo thứ tự ưu tiên:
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
  /** Hôm nay có buổi chưa điểm danh → giờ học vẽ chữ lớn "19:00 ── 21:00" */
  time: { start: string; end: string } | null;
  /** Nhãn nhỏ cạnh ngày: "Còn 1 giờ 30 phút" / "Đang học" */
  badge: string | null;
}

/** "17:30" → "19:00": "Còn 1 giờ 30 phút"; đã tới giờ → null */
export function countdownLabel(now: string, start: string): string | null {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const d = m(start) - m(now);
  if (!Number.isFinite(d) || d <= 0) return null;
  const h = Math.floor(d / 60);
  const r = d % 60;
  return `Còn ${h ? `${h} giờ` : ""}${h && r ? " " : ""}${r ? `${r} phút` : ""}`;
}

const TONE_OF: Record<AttendanceStatus, TodayTone> = { PRESENT: "green", LATE: "amber", ABSENT_EXCUSED: "blue", ABSENT_UNEXCUSED: "red" };
const SENTENCE: Record<AttendanceStatus, (n: string) => string> = {
  PRESENT: (n) => `${n} đã có mặt ở lớp`,
  LATE: (n) => `${n} đi học muộn`,
  ABSENT_EXCUSED: (n) => `${n} nghỉ học có phép`,
  ABSENT_UNEXCUSED: (n) => `${n} nghỉ học không phép`,
};

export function todayCard(s: Pick<Summary, "child" | "today" | "schedule" | "attendance"> & { serverTime?: string }): TodayCard {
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
      time: null,
      badge: null,
    };
  }
  const next = s.schedule.next;
  if (next && next.date === s.today) {
    return {
      tone: "blue",
      heading,
      title: next.ongoing ? `${name} đang trong giờ học` : `Hôm nay ${name} có buổi học`,
      sub: online || next.mode === "ONLINE" ? "Buổi học online, không điểm danh tại lớp." : "Học tại lớp. Thầy điểm danh xong, app sẽ báo ở đây.",
      status: null,
      notice,
      time: { start: next.startTime, end: next.endTime },
      badge: next.ongoing ? "Đang học" : s.serverTime ? countdownLabel(fmtTime(s.serverTime), next.startTime) : null,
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
      time: null,
      badge: null,
    };
  }
  if (s.schedule.items.length === 0) {
    return { tone: "muted", heading, title: `Chưa có lịch học của ${name}`, sub: "Khi thầy xếp lịch, app sẽ hiện ở đây.", status: null, notice, time: null, badge: null };
  }
  return { tone: "muted", heading, title: `Hôm nay ${name} không có buổi học`, sub: null, status: null, notice, time: null, badge: null };
}
