/**
 * Bản tin tuần (Đợt 4, "Luật 2" note app): Chủ nhật 19:30 giờ VN, một thông báo cho mỗi con — đi học tuần này, điểm bài,
 * bài tập về nhà, nhận xét của thầy NGUYÊN VĂN, lịch tuần sau, học phí (tuần đầu tháng, chỉ phụ huynh được xem).
 * Việc thường ngày trong tuần chỉ ghi trong app; bản tin này là push cố định (tính vào hạn mức 3/tuần).
 */
import { prisma } from "@/lib/prisma";
import { childGrades } from "@/lib/parent-api/grades";
import { childHomework } from "@/lib/parent-api/homework";
import { fmtScore } from "@/lib/parent-api/summary";
import { planOf, studentSchedule } from "@/lib/attendance/plan";
import { sessionsOnDay } from "@/lib/attendance/schedule";
import { WEEKDAY_SHORT, addDays, formatDMY, formatMonth, vnDay, vnMinuteOfDay, vnMonth, weekdayOf, type Weekday } from "@/shared/vn-date";
import { cap, pronouns } from "@/shared/pronouns";
import { fmtVnd, feeStatus } from "./fees";
import { notifyParents, type ParentRef } from "./notify";

export const DIGEST_WEEKDAY = 7; // Chủ nhật
export const DIGEST_AFTER_MIN = 19 * 60 + 30;
/** Tuần đầu tháng (ngày ≤ 7) mới nhắc học phí trong bản tin */
const FEE_WEEK_DAY_MAX = 7;

const firstName = (name: string | null | undefined) => (name ?? "con").trim().split(/\s+/).pop() || "con";

export interface DigestInput {
  first: string;
  attendance: { attended: number; total: number; late: number; unexcused: number };
  scores: { title: string; score: number }[];
  homework: { submitted: number; passed: number; failed: number };
  remark: string | null;
  nextWeek: string[];
  fee: { month: string; remaining: number; dueDay: string | null } | null;
}

/** Soạn tiêu đề + nội dung (thuần, có test). `canViewBilling=false` → không có dòng học phí. */
export function composeDigest(d: DigestInput, relation: string | null, canViewBilling: boolean): { title: string; body: string } {
  const w = pronouns(relation);
  const a = d.attendance;
  const title = a.total > 0 ? `Tuần này của ${d.first}: đi học ${a.attended}/${a.total} buổi` : `Tuần này của ${d.first}`;
  const lines: string[] = [];
  if (a.total > 0) {
    const extra = [a.late ? `${a.late} buổi muộn` : null, a.unexcused ? `${a.unexcused} buổi nghỉ không phép` : null].filter(Boolean).join(", ");
    lines.push(`Đi học: ${a.attended}/${a.total} buổi${extra ? ` (${extra})` : ""}.`);
  } else lines.push("Đi học: tuần này không có buổi điểm danh.");
  if (d.scores.length) lines.push(`Điểm: ${d.scores.map((s) => `${s.title} ${fmtScore(s.score)}`).join("; ")}.`);
  if (d.homework.submitted) lines.push(`Bài tập về nhà: nộp ${d.homework.submitted}${d.homework.passed ? `, đạt ${d.homework.passed}` : ""}${d.homework.failed ? `, chưa đạt ${d.homework.failed}` : ""}.`);
  if (d.remark) lines.push(`Thầy nhận xét: "${d.remark}"`);
  lines.push(d.nextWeek.length ? `Tuần sau: ${d.nextWeek.join(", ")}.` : "Tuần sau: chưa có lịch.");
  if (canViewBilling && d.fee) lines.push(`Học phí ${formatMonth(d.fee.month).toLowerCase()}: còn ${fmtVnd(d.fee.remaining)}${d.fee.dueDay ? `, hạn ${formatDMY(d.fee.dueDay)}` : ""}.`);
  lines.push(`${cap(w.me)} cảm ơn ${w.you} đã đồng hành cùng ${d.first}.`);
  // body tối đa 500 ký tự (ParentNotification): cắt nhận xét dài trước
  let body = lines.join("\n");
  if (body.length > 500 && d.remark) {
    const over = body.length - 500 + 1;
    body = lines.map((l) => (l.startsWith("Thầy nhận xét") ? `Thầy nhận xét: "${d.remark!.slice(0, Math.max(20, d.remark!.length - over))}…"` : l)).join("\n");
  }
  return { title, body: body.slice(0, 500) };
}

export function isDigestTime(now: Date): boolean {
  return weekdayOf(vnDay(now)) === DIGEST_WEEKDAY && vnMinuteOfDay(now) >= DIGEST_AFTER_MIN;
}

/** Gom dữ liệu tuần [monday, sunday] của một học sinh */
export async function buildDigest(studentId: string, name: string | null, monday: string, now: Date): Promise<DigestInput | null> {
  const sunday = addDays(monday, 6);
  const [att, grades, homework, remark] = await Promise.all([
    prisma.attendance.findMany({ where: { studentId, session: { day: { gte: monday, lte: sunday } } }, select: { status: true } }),
    childGrades(studentId, now),
    childHomework(studentId, now),
    prisma.studentRemark.findFirst({ where: { studentId, createdAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } }, orderBy: { createdAt: "desc" }, select: { content: true } }),
  ]);
  const inWeek = (iso: string | null) => !!iso && vnDay(new Date(iso)) >= monday && vnDay(new Date(iso)) <= sunday;
  const scores = grades.items.flatMap((g) => g.submissions.filter((s) => s.score !== null && inWeek(s.at)).map((s) => ({ title: g.title, score: s.score! }))).slice(0, 4);
  const hw = homework.items.filter((h) => inWeek(h.submittedAt));
  const attendance = { attended: att.filter((x) => x.status === "PRESENT" || x.status === "LATE").length, total: att.length, late: att.filter((x) => x.status === "LATE").length, unexcused: att.filter((x) => x.status === "ABSENT_UNEXCUSED").length };
  let nextWeek: string[] = [];
  const plan = await planOf(studentId);
  if (plan?.homeClassId || plan?.slots) {
    // Theo lịch riêng nếu có (PLAN-lich-rieng)
    const { items, overrides } = await studentSchedule(plan, addDays(sunday, 1), addDays(sunday, 7));
    for (let i = 1; i <= 7; i++) {
      const d = addDays(sunday, i);
      for (const s of sessionsOnDay(items, d, overrides)) nextWeek.push(`${WEEKDAY_SHORT[weekdayOf(d) as Weekday]} ${s.startTime}${s.mode === "ONLINE" ? " (online)" : ""}`);
    }
    const cancelled = overrides.filter((o) => o.kind === "CANCELLED").map((o) => `${WEEKDAY_SHORT[weekdayOf(o.day) as Weekday]} nghỉ${o.note ? ` (${o.note})` : ""}`);
    nextWeek = [...nextWeek, ...cancelled];
  }
  if (attendance.total === 0 && scores.length === 0 && hw.length === 0 && !remark && nextWeek.length === 0) return null; // không có gì để kể
  let fee: DigestInput["fee"] = null;
  const dayOfMonth = Number(vnDay(now).slice(8));
  const nextMonday = addDays(sunday, 1);
  if (dayOfMonth <= FEE_WEEK_DAY_MAX || Number(nextMonday.slice(8)) <= FEE_WEEK_DAY_MAX) {
    const months = [vnMonth(now), nextMonday.slice(0, 7)];
    const f = await prisma.tuitionFee.findFirst({ where: { studentId, month: { in: months }, paidAt: null }, orderBy: { month: "asc" }, select: { month: true, amount: true, paidAmount: true, dueDay: true } });
    if (f && feeStatus(f, vnDay(now)) !== "paid") fee = { month: f.month, remaining: f.amount - f.paidAmount, dueDay: f.dueDay };
  }
  return { first: firstName(name), attendance, scores, homework: { submitted: hw.length, passed: hw.filter((h) => h.state === "passed").length, failed: hw.filter((h) => h.state === "failed").length }, remark: remark?.content ?? null, nextWeek, fee };
}

/** Chạy mỗi lượt nhắc; chỉ gửi đúng CN ≥ 19:30, mỗi con mỗi tuần một lần (dedupeKey theo thứ Hai của tuần) */
export async function sendWeeklyDigests(now = new Date(), force = false): Promise<number> {
  if (!force && !isDigestTime(now)) return 0;
  const today = vnDay(now);
  const monday = addDays(today, -(weekdayOf(today) - 1));
  const links = await prisma.parentLink.findMany({
    where: { student: { role: "STUDENT", isApproved: true, isDemo: false, studentType: "OFFLINE" } },
    select: { parentId: true, relation: true, canViewBilling: true, studentId: true, student: { select: { name: true, classId: true } } },
  });
  const byStudent = new Map<string, { parents: (ParentRef & { canViewBilling: boolean })[]; name: string | null; classId: string | null }>();
  for (const l of links) {
    const cur = byStudent.get(l.studentId) ?? { parents: [], name: l.student.name, classId: l.student.classId };
    cur.parents.push({ parentId: l.parentId, relation: l.relation, canViewBilling: l.canViewBilling });
    byStudent.set(l.studentId, cur);
  }
  let n = 0;
  for (const [studentId, s] of byStudent) {
    const key = `digest:${studentId}:${monday}`;
    if (await prisma.parentNotification.findFirst({ where: { dedupeKey: key }, select: { id: true } })) continue;
    const d = await buildDigest(studentId, s.name, monday, now);
    if (!d) continue;
    const billing = new Map(s.parents.map((p) => [p.parentId, p.canViewBilling]));
    n += await notifyParents(s.parents, studentId, {
      type: "digest",
      title: (p) => composeDigest(d, p.relation, billing.get(p.parentId) ?? true).title,
      body: (p) => composeDigest(d, p.relation, billing.get(p.parentId) ?? true).body,
      data: { screen: "digest" },
      dedupeKey: key,
      push: "quota",
      now,
    });
  }
  return n;
}
