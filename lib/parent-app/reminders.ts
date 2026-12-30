/**
 * Việc nhắc hằng ngày (PLAN-dot2-3 mục 3.1): sau 18:00 giờ VN nhắc bài / bài tập hết hạn trong ngày mai
 * (mỗi bài một lần nhờ dedupeKey, Đợt 4: chỉ ghi trong app), học phí sắp / quá hạn và bản tin tuần (CN 19:30). Chạy nhờ maybeSweep (tối đa 1 lần / giờ) hoặc cron.
 */
import { prisma } from "@/lib/prisma";
import { childGrades } from "@/lib/parent-api/grades";
import { childHomework } from "@/lib/parent-api/homework";
import { addDays, formatVnTime, vnDay, vnMinuteOfDay } from "@/shared/vn-date";
import { sendFeeReminders } from "./fees";
import { sendWeeklyDigests } from "./digest";
import { notifyParents } from "./notify";
import { notifyStudent } from "@/lib/student-app/notify";
import { healRedo, sendRedoReminders } from "@/lib/redo/service";

export const REMIND_AFTER_MIN = 18 * 60;
let lastRun = 0;
const RUN_EVERY_MS = 60 * 60_000;

const firstName = (name: string | null | undefined) => (name ?? "con").trim().split(/\s+/).pop() || "con";

/** Nhắc hạn nộp: bài chưa làm / chưa nộp có hạn trong ngày mai (giờ VN) */
export async function sendDueSoonReminders(now = new Date()): Promise<number> {
  const tomorrow = addDays(vnDay(now), 1);
  const links = await prisma.parentLink.findMany({
    where: { student: { role: "STUDENT", isApproved: true, isDemo: false, studentType: "OFFLINE" } },
    select: { parentId: true, studentId: true, student: { select: { name: true } } },
  });
  const byStudent = new Map<string, { parentIds: string[]; name: string | null }>();
  for (const l of links) {
    const cur = byStudent.get(l.studentId) ?? { parentIds: [], name: l.student.name };
    cur.parentIds.push(l.parentId);
    byStudent.set(l.studentId, cur);
  }
  // Học sinh cài app (chế độ học sinh, PLAN-dang-nhap-chung mục 2): nhắc chính các em, kể cả học online / chưa có phụ huynh
  const withApp = await prisma.studentDevice.findMany({
    where: { user: { role: "STUDENT", isApproved: true, isDemo: false } },
    select: { userId: true, user: { select: { name: true } } },
    distinct: ["userId"],
  });
  const appIds = new Set(withApp.map((d) => d.userId));
  for (const d of withApp) if (!byStudent.has(d.userId)) byStudent.set(d.userId, { parentIds: [], name: d.user.name });
  let n = 0;
  const toStudent = async (studentId: string, title: string, message: string, link: string, dedupeKey: string) => {
    if (appIds.has(studentId) && (await notifyStudent(studentId, { title, message, link, dedupeKey, now }))) n++;
  };
  for (const [studentId, s] of byStudent) {
    const [grades, homework] = await Promise.all([childGrades(studentId, now), childHomework(studentId, now)]);
    const first = firstName(s.name);
    for (const g of grades.items) {
      if (g.state !== "not_done" || !g.dueAt || vnDay(new Date(g.dueAt)) !== tomorrow) continue;
      await toStudent(studentId, `Ngày mai hết hạn: ${g.title}`, `Em chưa làm bài này. Hạn ${formatVnTime(g.dueAt)} ngày mai.`, g.lessonId ? `/watch/${g.lessonId}` : `/tests/${g.testId}`, `due:test:${g.testId}`);
      if (s.parentIds.length === 0) continue;
      n += await notifyParents(s.parentIds, studentId, {
        type: "due_soon",
        title: `Ngày mai hết hạn: ${g.title}`,
        body: `${first} chưa làm. Hạn ${formatVnTime(g.dueAt)} ngày mai.`,
        data: { screen: "test", id: g.testId },
        dedupeKey: `due:test:${studentId}:${g.testId}`,
        now,
      });
    }
    for (const h of homework.items) {
      if (h.state !== "not_submitted" || !h.dueAt || vnDay(new Date(h.dueAt)) !== tomorrow) continue;
      await toStudent(studentId, `Ngày mai hết hạn nộp bài tập: ${h.title}`, `Em chưa nộp ảnh bài làm. Hạn ${formatVnTime(h.dueAt)} ngày mai.`, `/watch/${h.lessonId}`, `due:homework:${h.lessonId}`);
      if (s.parentIds.length === 0) continue;
      n += await notifyParents(s.parentIds, studentId, {
        type: "due_soon",
        title: `Ngày mai hết hạn nộp bài tập: ${h.title}`,
        body: `${first} chưa nộp ảnh bài làm. Hạn ${formatVnTime(h.dueAt)} ngày mai.`,
        data: { screen: "homework", id: h.lessonId },
        dedupeKey: `due:homework:${studentId}:${h.lessonId}`,
        now,
      });
    }
  }
  return n;
}

export async function runDailyReminders(now = new Date()): Promise<{ dueSoon: number; fees: number; digests: number; redo: number }> {
  const fees = await sendFeeReminders(now);
  const dueSoon = vnMinuteOfDay(now) >= REMIND_AFTER_MIN ? await sendDueSoonReminders(now) : 0;
  // Làm lại câu sai (docs/ai-reviews/lam-lai-cau-sai): lỗi ở đây không chặn các việc nhắc khác
  const redo = vnMinuteOfDay(now) >= REMIND_AFTER_MIN ? await healRedo(now).then(() => sendRedoReminders(now)).catch((e) => (console.error("[redo]", e), 0)) : 0;
  const digests = await sendWeeklyDigests(now); // Đợt 4: bản tin tuần CN 19:30
  return { dueSoon, fees, digests, redo };
}

/** Gọi kèm maybeSweep: chạy nền tối đa 1 lần / giờ */
export function maybeRunDaily(now = new Date()) {
  if (now.getTime() - lastRun < RUN_EVERY_MS) return;
  lastRun = now.getTime();
  runDailyReminders(now).catch((e) => console.error("[parent-remind]", e));
}

export function resetDailyThrottle() {
  lastRun = 0;
}
