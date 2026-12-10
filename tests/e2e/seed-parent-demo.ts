/**
 * Dựng dữ liệu mẫu để xem thử app phụ huynh (chạy với DB local):
 *   node --require ./tests/setup/register.cjs tests/e2e/seed-parent-demo.ts
 * In ra: mã liên kết (cho app), tên học sinh, id lớp. Dọn: chạy lại với --cleanup.
 * Đợt 2–3: phụ huynh mẫu (SĐT 0912345678 / mật khẩu matkhau123, mẹ của An và Bình) kèm đơn xin nghỉ,
 * lịch nghỉ / học bù, nhận xét, thông báo chung, học phí, tin nhắn và thông báo trong app.
 */
import { prisma } from "@/lib/prisma";
import { createLinkCode } from "@/lib/parent/link-code";
import { saveAttendance, saveSchedule } from "@/lib/attendance/save";
import { vnDay, addDays, weekdayOf } from "@/shared/vn-date";
import { hash } from "bcryptjs";
import { createAnnouncement } from "@/lib/parent-app/announcements";
import { setFees, markFeePaid } from "@/lib/parent-app/fees";
import { createLeave, decideLeave } from "@/lib/parent-app/leaves";
import { ensureThread, sendFromParent, sendFromTeacher } from "@/lib/parent-app/messages";
import { createOverride } from "@/lib/parent-app/overrides";
import { saveRemark } from "@/lib/parent-app/remarks";
import { addMonths, vnMonth } from "@/shared/vn-date";

const TAG = "demo-ph";
const DEMO_PHONE = "0912345678";

async function cleanup() {
  const teachers = await prisma.user.findMany({ where: { email: { startsWith: TAG } }, select: { id: true } });
  await prisma.announcement.deleteMany({ where: { createdById: { in: teachers.map((t) => t.id) } } });
  await prisma.parent.deleteMany({ where: { phone: DEMO_PHONE } });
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
  const binh = await prisma.user.create({ data: { email: `${TAG}-binh@test.local`, name: "Nguyễn Thị Bình", role: "STUDENT", isApproved: true, studentType: "OFFLINE", classId: cls.id, password: await hash("x", 4) } });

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

  // ---- Đợt 2–3: phụ huynh mẫu đã liên kết cả hai con
  const parent = await prisma.parent.create({ data: { name: "Trần Thị Mai", phone: DEMO_PHONE, passwordHash: await hash("matkhau123", 4) } });
  await prisma.parentLink.createMany({ data: [{ parentId: parent.id, studentId: an.id, relation: "Mẹ" }, { parentId: parent.id, studentId: binh.id, relation: "Mẹ" }] });
  const thisMonth = vnMonth(now);
  const lastMonth = addMonths(thisMonth, -1);
  // Lịch: tuần sau nghỉ một buổi T4 (thầy đi họp), học bù CN sau
  const nextOffline = (() => { let d = addDays(today, 1); while (weekdayOf(d) !== 3) d = addDays(d, 1); return d; })();
  await createOverride({ classIds: [cls.id], day: nextOffline, kind: "CANCELLED", startTime: null, endTime: null, mode: null, note: "Thầy đi họp", createdById: teacher.id }, now);
  const nextSunday = (() => { let d = addDays(nextOffline, 1); while (weekdayOf(d) !== 7) d = addDays(d, 1); return d; })();
  await createOverride({ classIds: [cls.id], day: nextSunday, kind: "EXTRA", startTime: "09:00", endTime: "11:00", mode: "OFFLINE", note: "Học bù buổi Thứ 4", createdById: teacher.id }, now);
  // Đơn xin nghỉ: một đơn đã duyệt (buổi gần nhất còn lại), một đơn chờ (buổi T6 sau đó)
  const nextOf = (wd: number, from: string) => { let d = from; while (weekdayOf(d) !== wd || d === nextOffline) d = addDays(d, 1); return d; };
  const approvedDay = nextOf(1, addDays(today, 1));
  const lv1 = await createLeave({ parentId: parent.id, studentId: an.id, classId: cls.id, childName: an.name!, day: approvedDay, reason: "Con ốm", note: "Con sốt, đi khám buổi chiều" }, new Date(now.getTime() - 3600_000));
  await decideLeave(lv1.id, "APPROVED", "Con khỏi thì đi học lại nhé, thầy gửi bài về sau.", teacher.id, new Date(now.getTime() - 1800_000));
  await createLeave({ parentId: parent.id, studentId: an.id, classId: cls.id, childName: an.name!, day: nextOf(5, addDays(approvedDay, 1)), reason: "Việc gia đình", note: null }, new Date(now.getTime() - 600_000));
  // Nhận xét tháng trước + học phí (tháng trước đã đóng, tháng này còn 3 ngày)
  await saveRemark({ studentId: an.id, period: lastMonth, content: "An tiến bộ rõ ở phần hàm số, làm bài đều. Cần luyện thêm hình học không gian và trình bày cẩn thận hơn ở câu vận dụng.", teacherId: teacher.id }, new Date(now.getTime() - 2 * 86_400_000));
  await setFees({ studentIds: [an.id, binh.id], month: lastMonth, amount: 1500000, dueDay: `${lastMonth}-10`, note: null, teacherId: teacher.id }, new Date(now.getTime() - 20 * 86_400_000));
  const paidAn = await prisma.tuitionFee.findUniqueOrThrow({ where: { studentId_month: { studentId: an.id, month: lastMonth } } });
  await markFeePaid(paidAn.id, true, teacher.id, new Date(now.getTime() - 15 * 86_400_000));
  await setFees({ studentIds: [an.id, binh.id], month: thisMonth, amount: 1500000, dueDay: addDays(today, 3), note: "Đóng trực tiếp cho thầy hoặc chuyển khoản", teacherId: teacher.id }, new Date(now.getTime() - 86_400_000));
  // Thông báo chung: một ghim cho tất cả, một cho lớp
  await createAnnouncement({ title: "Lịch nghỉ Tết Nguyên đán", body: "Lớp nghỉ từ 25/01 tới hết 02/02. Học lại bình thường từ 03/02. Phụ huynh nhắc con ôn tập đề cương thầy đã phát.", classId: null, pinned: true, createdById: teacher.id }, new Date(now.getTime() - 3 * 86_400_000));
  await createAnnouncement({ title: "Kiểm tra giữa kỳ tuần sau", body: "Lớp 12A1 kiểm tra giữa kỳ vào buổi Thứ 6 tuần sau, 45 phút, nội dung chương 1. Các con mang máy tính và giấy nháp.", classId: cls.id, pinned: false, createdById: teacher.id }, new Date(now.getTime() - 7200_000));
  // Tin nhắn hai chiều
  const thread = await ensureThread(parent.id);
  await sendFromParent(parent.id, parent.name, "Thầy ơi, tuần này An có bài nào cần nộp gấp không ạ?", new Date(now.getTime() - 5400_000));
  await sendFromTeacher(thread.id, teacher.id, "Có Đề 14 hạn 3 ngày nữa chị nhé. Con làm được 8,5 đề 12 rồi, đang tiến bộ tốt.", new Date(now.getTime() - 3600_000));
  await sendFromParent(parent.id, parent.name, "Dạ em cảm ơn thầy, em sẽ nhắc con.", new Date(now.getTime() - 3000_000));
  await sendFromTeacher(thread.id, teacher.id, "Chị nhắc con mang sách bài tập hình học buổi tới nhé.", new Date(now.getTime() - 900_000));

  const codeAn = await createLinkCode(an.id, teacher.id);
  const codeBinh = await createLinkCode(binh.id, teacher.id);
  console.log(JSON.stringify({ classId: cls.id, teacherEmail: teacher.email, parent: { phone: DEMO_PHONE, password: "matkhau123" }, an: { id: an.id, code: codeAn.code }, binh: { id: binh.id, code: codeBinh.code } }));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
