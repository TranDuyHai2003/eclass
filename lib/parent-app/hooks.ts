/**
 * Điểm móc từ nghiệp vụ web sang thông báo phụ huynh (PLAN-dot2-3 mục 3.1, Đợt 4 "Luật 2–3"). Mọi hàm nuốt lỗi:
 * không bao giờ làm hỏng thao tác chính (điểm danh, chấm bài) chỉ vì push lỗi.
 *
 * Đợt 4: chỉ VẮNG KHÔNG PHÉP đẩy ngay (lời hỏi ấm, có 3 nút trong app); đi muộn / nghỉ có phép / có điểm / chấm BTVN
 * chỉ ghi trong app (gom vào bản tin tuần).
 */
import type { AttendanceStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { STATUS_LABEL_PARENT } from "@/lib/attendance/shared";
import { formatWeekdayDM } from "@/shared/vn-date";
import { cap, pronouns } from "@/shared/pronouns";
import { fmtScore } from "@/lib/parent-api/summary";
import { notifyStudentParents } from "./notify";
import { attemptLink, notifyStudent } from "@/lib/student-app/notify";

const firstName = (name: string | null | undefined) => (name ?? "con").trim().split(/\s+/).pop() || "con";

async function safely(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (err) {
    console.error(`[parent-notify] ${label}:`, err);
  }
}

/** Sau khi lưu điểm danh: chỉ báo những dòng vừa ĐỔI sang muộn / nghỉ (có mặt thì không làm phiền) */
export function notifyAttendanceChanges(sessionId: string, day: string, changed: { studentId: string; status: AttendanceStatus; note: string | null }[], now = new Date()) {
  const rows = changed.filter((r) => r.status !== "PRESENT");
  if (rows.length === 0) return Promise.resolve();
  return safely("attendance", async () => {
    const students = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.studentId) } }, select: { id: true, name: true } });
    const names = new Map(students.map((s) => [s.id, s.name]));
    for (const r of rows) {
      const first = firstName(names.get(r.studentId));
      if (r.status === "ABSENT_UNEXCUSED") {
        // Luật 3: hỏi ấm, không trách; app hiện 3 nút (Con ốm / Nhà có việc / Nhắn thầy) → tự ghi Nghỉ có phép
        await notifyStudentParents(r.studentId, {
          type: "attendance",
          title: `${first} chưa đến lớp ${formatWeekdayDM(day)}`,
          body: (p) => {
            const w = pronouns(p.relation);
            return `${cap(w.you)} ơi, hôm nay thầy chưa thấy ${first} ở lớp. Nếu ${first} ốm hay nhà có việc, ${w.you} bấm chọn bên dưới để thầy ghi nghỉ có phép nhé.${r.note ? ` Thầy ghi: ${r.note}` : ""}`;
          },
          data: { screen: "absence", day },
          dedupeKey: `attendance:${sessionId}:${r.studentId}:${r.status}`,
          push: "immediate",
          now,
        });
        continue;
      }
      await notifyStudentParents(r.studentId, {
        type: "attendance",
        title: `${first} ${STATUS_LABEL_PARENT[r.status].toLowerCase()} · ${formatWeekdayDM(day)}`,
        body: r.note ? `Thầy ghi: ${r.note}` : r.status === "LATE" ? "Thầy đã điểm danh buổi hôm nay." : "Thầy đã ghi nhận buổi nghỉ có phép.",
        data: { screen: "attendance", day },
        dedupeKey: `attendance:${sessionId}:${r.studentId}:${r.status}`,
        push: "silent",
        now,
      });
    }
  });
}

/**
 * Bài trên web có điểm: gọi sau khi nộp (đề không có tự luận) và sau mỗi lần thầy chấm tự luận
 * (báo khi mọi câu tự luận đã chấm). Chấm lại đổi điểm → báo lại với điểm mới. Chỉ ghi trong app (Đợt 4).
 */
export function notifyTestGraded(attemptId: string, now = new Date()) {
  return safely("graded", async () => {
    const a = await prisma.studentAttempt.findUnique({
      where: { id: attemptId },
      select: {
        userId: true,
        score: true,
        completedAt: true,
        test: { select: { id: true, title: true, lessonId: true, courseId: true, lesson: { select: { title: true } } } },
        answers: { where: { question: { type: "ESSAY" } }, select: { isCorrect: true } },
      },
    });
    if (!a || a.score === null || !a.completedAt) return;
    if (a.answers.some((x) => x.isCorrect === null)) return; // còn câu tự luận chưa chấm
    const student = await prisma.user.findUnique({ where: { id: a.userId }, select: { name: true } });
    const title = a.test.title || a.test.lesson?.title || "Đề cuối khoá";
    await notifyStudentParents(a.userId, {
      type: "graded",
      title: `${firstName(student?.name)} được ${fmtScore(a.score)} điểm: ${title}`,
      body: "Bấm để xem chi tiết các lần làm bài.",
      data: { screen: "test", id: a.test.id },
      dedupeKey: `graded:${attemptId}:${a.score}`,
      now,
    });
    // Học sinh (app, PLAN-dang-nhap-chung): chỉ khi THẦY chấm tự luận xong — đề không tự luận thì em vừa thấy điểm lúc nộp
    if (a.answers.length > 0) {
      await notifyStudent(a.userId, {
        title: `Thầy đã chấm "${title}": ${fmtScore(a.score)} điểm`,
        message: "Bấm để xem bài làm và lời giải.",
        link: attemptLink({ id: attemptId, test: a.test }),
        dedupeKey: `graded:${attemptId}:${a.score}`,
        now,
      });
    }
  });
}

/** Thầy chấm bài tập về nhà (ảnh) — chỉ ghi trong app (Đợt 4) */
export function notifyHomeworkGraded(p: { userId: string; lessonId: string; status: "SATISFACTORY" | "UNSATISFACTORY"; feedback?: string | null }, now = new Date()) {
  return safely("homework", async () => {
    const [student, lesson] = await Promise.all([
      prisma.user.findUnique({ where: { id: p.userId }, select: { name: true } }),
      prisma.lesson.findUnique({ where: { id: p.lessonId }, select: { title: true } }),
    ]);
    const fb = p.feedback?.trim();
    await notifyStudentParents(p.userId, {
      type: "homework_result",
      title: `Bài tập "${lesson?.title ?? "Bài tập"}" của ${firstName(student?.name)}: ${p.status === "SATISFACTORY" ? "Đạt" : "Chưa đạt"}`,
      body: fb ? `Thầy nhận xét: ${fb}` : p.status === "SATISFACTORY" ? "Thầy đã xem và chấm đạt." : "Hãy nhắc con xem lại và nộp lại nếu thầy yêu cầu.",
      data: { screen: "homework", id: p.lessonId },
      dedupeKey: `homework:${p.userId}:${p.lessonId}:${p.status}:${now.getTime()}`,
      now,
    });
    await notifyStudent(p.userId, {
      title: `Thầy đã chấm bài tập "${lesson?.title ?? "Bài tập"}": ${p.status === "SATISFACTORY" ? "Đạt" : "Chưa đạt"}`,
      message: fb ? `Thầy nhận xét: ${fb}` : p.status === "SATISFACTORY" ? "Làm tốt lắm!" : "Em xem lại bài và nộp lại nếu thầy yêu cầu nhé.",
      link: `/watch/${p.lessonId}`,
      dedupeKey: `homework:${p.lessonId}:${p.status}:${now.getTime()}`,
      now,
    });
  });
}
