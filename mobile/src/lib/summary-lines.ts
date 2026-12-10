/** Thẻ 3 dòng Đi học · Bài tập · Học phí ở Trang chính (Đợt 4 "Luật 5": người lớn tuổi nhìn một cái là biết). Thuần, có test. */
import type { Summary } from "@/shared/parent-api";
import { formatDMY } from "@/shared/vn-date";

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
  if (!a) out.push({ key: "attendance", label: "Đi học", value: "Học online, không điểm danh", tone: "muted", href: "/attendance" });
  else if (a.markedCount === 0) out.push({ key: "attendance", label: "Đi học", value: "Tháng này chưa có buổi nào", tone: "muted", href: "/attendance" });
  else {
    const attended = a.counts.present + a.counts.late;
    out.push({ key: "attendance", label: "Đi học", value: `${attended}/${a.markedCount} buổi tháng này${a.counts.unexcused ? ` · ${a.counts.unexcused} nghỉ không phép` : ""}`, tone: a.counts.unexcused ? "red" : a.counts.late ? "amber" : "green", href: "/attendance" });
  }
  const todo = s.grades.notDoneCount + s.homework.notSubmittedCount;
  const overdue = s.homework.overdueCount;
  out.push({ key: "work", label: "Bài tập", value: todo === 0 ? "Đã làm hết" : `${todo} bài chưa làm${overdue ? ` · ${overdue} quá hạn` : ""}`, tone: overdue ? "red" : todo ? "amber" : "green", href: "/work" });
  if (s.child.canViewBilling !== false) {
    const f = s.fee;
    if (!f) out.push({ key: "fee", label: "Học phí", value: "Không có khoản nào đang chờ", tone: "green", href: "/fees" });
    else if (f.status === "paid") out.push({ key: "fee", label: "Học phí", value: "Đã đóng", tone: "green", href: "/fees" });
    else out.push({ key: "fee", label: "Học phí", value: `Còn ${fmtVnd(f.amount - f.paidAmount)}${f.dueDay ? ` · hạn ${formatDMY(f.dueDay)}` : ""}`, tone: f.status === "overdue" ? "red" : "amber", href: "/fees" });
  }
  return out;
}
