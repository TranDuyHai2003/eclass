/**
 * Dựng dữ liệu mẫu để xem thử app phụ huynh (chạy với DB local):
 *   node --require ./tests/setup/register.cjs tests/e2e/seed-parent-demo.ts
 * In ra: mã liên kết (cho app), tên học sinh, id lớp. Dọn: chạy lại với --cleanup.
 */
import { prisma } from "@/lib/prisma";
import { createLinkCode } from "@/lib/parent/link-code";
import { saveAttendance, saveSchedule } from "@/lib/attendance/save";
import { vnDay, addDays, weekdayOf } from "@/shared/vn-date";
import { hash } from "bcryptjs";

const TAG = "demo-ph";

async function cleanup() {
  await prisma.parent.deleteMany({ where: { name: { startsWith: TAG } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await prisma.course.deleteMany({ where: { title: { startsWith: TAG } } });
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: TAG } } });
}

async function main() {
  await cleanup();
  if (process.argv.includes("--cleanup")) return console.log("Đã dọn.");
  const now = new Date();
  const today = vnDay(now);
  const cls = await prisma.studyClass.create({ data: { name: `${TAG} 12A1`, grade: 12 } });
  const teacher = await prisma.user.create({ data: { email: `${TAG}-gv@test.local`, name: "Thầy Đức", role: "TEACHER", isApproved: true } });
  const an = await prisma.user.create({ data: { email: `${TAG}-an@test.local`, name: "Nguyễn Văn An", role: "STUDENT", isApproved: true, studentType: "OFFLINE", classId: cls.id, password: await hash("x", 4) } });
  const binh = await prisma.user.create({ data: { email: `${TAG}-binh@test.local`, name: "Nguyễn Thị Bình", role: "STUDENT", isApproved: true, studentType: "ONLINE", classId: cls.id, password: await hash("x", 4) } });

  // Lịch: T2, T4, T6 19:00–21:00 tại lớp; T7 09:00–11:00 online
  await saveSchedule({
    classId: cls.id,
    userId: teacher.id,
    items: [
      { weekday: 1, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
      { weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
      { weekday: 5, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
      { weekday: 6, startTime: "09:00", endTime: "11:00", mode: "ONLINE" },
    ],
  });
  // Điểm danh các buổi T2/T4/T6 trong 30 ngày qua tới hôm nay
  const statuses = ["PRESENT", "PRESENT", "LATE", "PRESENT", "ABSENT_UNEXCUSED", "PRESENT", "ABSENT_EXCUSED", "PRESENT"] as const;
  let k = 0;
  for (let d = addDays(today, -30); d <= today; d = addDays(d, 1)) {
    const wd = weekdayOf(d);
    if (![1, 3, 5].includes(wd)) continue;
    const status = statuses[k++ % statuses.length];
    const note = status === "ABSENT_UNEXCUSED" ? "Không báo trước" : status === "LATE" ? "Đến muộn 10 phút" : null;
    await saveAttendance({ classId: cls.id, day: d, rows: [{ studentId: an.id, status, note }], userId: teacher.id }, new Date(Date.parse(`${d}T12:30:00Z`)));
  }

  // Khoá + chương + bài: đề trên web và BTVN nộp ảnh
  const course = await prisma.course.create({ data: { title: `${TAG} Toán 12`, userId: teacher.id, isPublished: false, classes: { connect: [{ id: cls.id }] } } });
  const chapter = await prisma.chapter.create({ data: { title: "Chương 1 – Hàm số", courseId: course.id, isPublished: true } });
  const mk = async (title: string, hasHomework: boolean) => prisma.lesson.create({ data: { title, chapterId: chapter.id, hasHomework, isPublished: true } });
  const mkTest = async (lessonId: string, title: string, dueDate: Date | null, type: "HOMEWORK" | "EXAM" = "HOMEWORK") =>
    prisma.test.create({ data: { pdfUrl: "test.pdf", duration: 45, title, lessonId, type, dueDate } });
  const at = (daysFromNow: number, hour = 21) => new Date(Date.parse(`${addDays(today, daysFromNow)}T${String(hour - 7).padStart(2, "0")}:00:00Z`));

  const l12 = await mk("Bài 12 – Hàm số", false);
  const t12 = await mkTest(l12.id, "Đề 12 – Hàm số", at(-4));
  await prisma.studentAttempt.create({ data: { testId: t12.id, userId: an.id, score: 7, completedAt: at(-6, 20) } });
  await prisma.studentAttempt.create({ data: { testId: t12.id, userId: an.id, score: 8.5, completedAt: at(-5, 20) } });
  const l10 = await mk("Bài 10 – Cực trị", false);
  await mkTest(l10.id, "Đề 10 – Cực trị", at(-4)); // quá hạn, chưa làm
  const l14 = await mk("Bài 14 – Tiệm cận", false);
  await mkTest(l14.id, "Đề 14 – Tiệm cận", at(3)); // sắp hết hạn
  const l13 = await mk("Bài 13 – Kiểm tra giữa kỳ", false);
  const t13 = await mkTest(l13.id, "Kiểm tra giữa kỳ", at(-1), "EXAM");
  await prisma.studentAttempt.create({ data: { testId: t13.id, userId: an.id, score: null, completedAt: at(-1, 19) } }); // chờ chấm
  const l11 = await mk("Bài 11 – Đồ thị", false);
  const t11 = await mkTest(l11.id, "Đề 11 – Đồ thị", null);
  await prisma.studentAttempt.create({ data: { testId: t11.id, userId: an.id, score: 9.25, completedAt: at(-10, 20) } });

  const h12 = await mk("Bài tập về nhà 12 – Hàm số", true);
  await prisma.homeworkSubmission.create({ data: { userId: an.id, lessonId: h12.id, attachments: [{ url: "a.jpg" }, { url: "b.jpg" }, { url: "c.jpg" }], status: "SATISFACTORY", feedback: "Trình bày rõ ràng, câu 3 nên viết thêm điều kiện." } });
  await prisma.homeworkReview.create({ data: { userId: an.id, lessonId: h12.id, level: "FULL" } });
  const h13 = await mk("Bài tập về nhà 13 – Tiệm cận", true);
  await prisma.homeworkDeadline.create({ data: { lessonId: h13.id, classId: cls.id, dueDate: at(2) } });
  await prisma.homeworkSubmission.create({ data: { userId: an.id, lessonId: h13.id, attachments: [{ url: "d.jpg" }], status: "PENDING" } });
  const h11 = await mk("Bài tập về nhà 11 – Đồ thị", true);
  await prisma.homeworkDeadline.create({ data: { lessonId: h11.id, classId: cls.id, dueDate: at(-2) } }); // quá hạn chưa nộp
  const h10 = await mk("Bài tập về nhà 10 – Cực trị", true);
  await prisma.homeworkSubmission.create({ data: { userId: an.id, lessonId: h10.id, attachments: [{ url: "e.jpg" }], status: "UNSATISFACTORY", feedback: "Chưa đúng cách xét dấu, con xem lại ví dụ 2." } });

  const codeAn = await createLinkCode(an.id, teacher.id);
  const codeBinh = await createLinkCode(binh.id, teacher.id);
  console.log(JSON.stringify({ classId: cls.id, teacherEmail: teacher.email, an: { id: an.id, code: codeAn.code }, binh: { id: binh.id, code: codeBinh.code } }));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
