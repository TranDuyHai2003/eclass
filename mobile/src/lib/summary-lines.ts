/**
 * Dòng tóm tắt ở Trang chính (Đợt 4 "Luật 5": người lớn tuổi nhìn một cái là biết) → từ bản 2.0 hiện trong
 * lưới ô mục (`homeTiles`): mỗi mục một ô, mỗi ô một dòng tóm tắt đổi màu theo tình trạng. Thuần, có test.
 */
import type { Summary } from "@/shared/parent-api";
import { formatDMY } from "@/shared/vn-date";
import type { IconName } from "@/ui/Icon";
import { colors } from "@/ui/theme";
import { fmtNextDay, fmtScore } from "./format";

export interface SummaryLine {
  key: "attendance" | "work" | "fee";
  label: string;
  value: string;
  tone: "green" | "amber" | "red" | "muted";
  href: string;
}

const fmtVnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;

export function summaryLines(s: Pick<Summary, "child" | "attendance" | "grades" | "homework" | "fee">): SummaryLine[] {
  const out: SummaryLine[] = [];
  const a = s.attendance;
  if (!a) out.push({ key: "attendance", label: "Điểm danh", value: "Học online, không điểm danh", tone: "muted", href: "/attendance?tab=attendance" });
  else if (a.markedCount === 0) out.push({ key: "attendance", label: "Điểm danh", value: "Tháng này chưa có buổi nào", tone: "muted", href: "/attendance?tab=attendance" });
  else {
    const attended = a.counts.present + a.counts.late;
    out.push({
      key: "attendance",
      label: "Điểm danh",
      value: `${attended}/${a.markedCount} buổi tháng này${a.counts.unexcused ? ` · ${a.counts.unexcused} nghỉ không phép` : ""}`,
      tone: a.counts.unexcused ? "red" : a.counts.late ? "amber" : "green",
      href: "/attendance?tab=attendance",
    });
  }
  const todo = s.grades.notDoneCount + s.homework.notSubmittedCount;
  const overdue = s.homework.overdueCount;
  out.push({ key: "work", label: "Bài tập", value: todo === 0 ? "Đã làm hết" : `${todo} bài chưa làm${overdue ? ` · ${overdue} quá hạn` : ""}`, tone: overdue ? "red" : todo ? "amber" : "green", href: "/work?tab=homework" });
  if (s.child.canViewBilling !== false) {
    const f = s.fee;
    if (!f) out.push({ key: "fee", label: "Học phí", value: "Không có khoản nào đang chờ", tone: "green", href: "/fees" });
    else if (f.status === "paid") out.push({ key: "fee", label: "Học phí", value: "Đã đóng", tone: "green", href: "/fees" });
    else out.push({ key: "fee", label: "Học phí", value: `Còn ${fmtVnd(f.amount - f.paidAmount)}${f.dueDay ? ` · hạn ${formatDMY(f.dueDay)}` : ""}`, tone: f.status === "overdue" ? "red" : "amber", href: "/fees" });
  }
  return out;
}

export interface HomeTile {
  key: "schedule" | "attendance" | "grades" | "work" | "fee" | "announcements";
  title: string;
  sub: string;
  tone: "green" | "amber" | "red" | "muted" | "blue";
  href: string;
  icon: IconName;
  color: string;
  bg: string;
  /** Chấm đỏ: có việc cần xem */
  alert?: boolean;
}

/** 6 ô mục: Lịch học · Điểm danh · Điểm số · Bài tập · Học phí (nếu được xem) · Thông báo chung */
export function homeTiles(s: Pick<Summary, "child" | "today" | "schedule" | "attendance" | "grades" | "homework" | "fee" | "announcement">): HomeTile[] {
  const lines = new Map(summaryLines(s).map((l) => [l.key, l]));
  const next = s.schedule.next;
  const schedule: HomeTile = {
    key: "schedule",
    title: "Lịch học",
    sub: next ? `${next.date === s.today && next.ongoing ? "Đang học" : `Buổi tới: ${fmtNextDay(next.date, s.today)}`} · ${next.startTime}` : s.schedule.items.length ? "Không có buổi sắp tới" : "Thầy chưa xếp lịch",
    tone: next ? "blue" : "muted",
    href: "/attendance?tab=schedule",
    icon: "calendar",
    color: colors.sky,
    bg: colors.skySoft,
    alert: !!s.schedule.notice || (s.schedule.overrides ?? []).some((o) => o.day >= s.today && o.kind === "CANCELLED"),
  };
  const a = lines.get("attendance")!;
  const attendance: HomeTile = { key: "attendance", title: "Điểm danh", sub: a.value, tone: a.tone, href: a.href, icon: "calendarCheck", color: colors.green, bg: colors.greenSoft, alert: a.tone === "red" };
  const g = s.grades;
  const grades: HomeTile = {
    key: "grades",
    title: "Điểm số",
    sub: g.average == null ? (g.pendingCount ? `${g.pendingCount} bài chờ chấm` : "Chưa có bài nào có điểm") : `Trung bình ${fmtScore(g.average)} · ${g.gradedCount} bài${g.pendingCount ? ` · ${g.pendingCount} chờ chấm` : ""}`,
    tone: g.average == null ? "muted" : g.average >= 8 ? "green" : g.average >= 5 ? "blue" : "amber",
    href: "/work?tab=grades",
    icon: "award",
    color: colors.purple,
    bg: colors.purpleSoft,
  };
  const w = lines.get("work")!;
  const work: HomeTile = { key: "work", title: "Bài tập", sub: w.value, tone: w.tone, href: w.href, icon: "clipboard", color: colors.amber, bg: colors.amberSoft, alert: w.tone === "red" };
  const out: HomeTile[] = [schedule, attendance, grades, work];
  const f = lines.get("fee");
  if (f) out.push({ key: "fee", title: "Học phí", sub: f.value, tone: f.tone, href: f.href, icon: "wallet", color: colors.teal, bg: colors.tealSoft, alert: f.tone === "red" });
  const ann = s.announcement;
  out.push({
    key: "announcements",
    title: "Thông báo chung",
    sub: ann ? ann.title : "Không có thông báo mới",
    tone: ann && !ann.read ? "blue" : "muted",
    href: ann && !ann.read ? `/announcements?open=${encodeURIComponent(ann.id)}` : "/announcements",
    icon: "megaphone",
    color: colors.rose,
    bg: colors.roseSoft,
    alert: !!ann && !ann.read,
  });
  return out;
}
