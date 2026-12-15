/**
 * Tài khoản cho người duyệt app của Google Play / App Store (docs/store/android/STORE.md mục 4).
 *
 * Tạo: lớp "Lớp thử Google" (lịch học, điểm danh 4 tuần), MỘT học sinh giả chỉ xem (isDemo → không vào bảng xếp hạng, không
 * ghi được gì trên web), một phụ huynh giả đăng nhập bằng số điện thoại, 1 nhận xét và vài điểm số.
 * Chỉ thêm dòng mới. Lớp thử được gắn vào một khoá học ĐÃ có lớp: khoá chưa gắn lớp nào mà gắn thêm sẽ bị ẩn với các lớp khác.
 *
 *   node scripts/store-review-account.mjs --phone=09xxxxxxxx --course="LỚP 10 - XPS 2K11"           xem trước, không ghi
 *   node scripts/store-review-account.mjs --phone=09xxxxxxxx --course="LỚP 10 - XPS 2K11" --apply   tạo
 *   node scripts/store-review-account.mjs --remove [--apply]                                        xoá sạch phần đã tạo
 * DB không phải localhost thì phải thêm --prod. Mật khẩu học sinh: biến REVIEW_PASSWORD, bỏ trống thì tự sinh.
 */
import { createRequire } from "module";
import { randomInt } from "crypto";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "package.json"));
require("dotenv").config({ path: path.join(root, ".env"), quiet: true });
const { PrismaClient } = require("@prisma/client");
const { hash } = require("bcryptjs");

const CLASS_NAME = "Lớp thử Google";
const EMAIL = "google-review@teacherduc.me";
const STUDENT_NAME = "Nguyễn Văn Thử";
const PARENT_NAME = "Phụ huynh thử";

const args = process.argv.slice(2);
const opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3).trim();
const has = (k) => args.includes(`--${k}`);
const die = (m) => {
  throw new Error(m);
};

const vnDay = (d) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
/** 1 = Thứ 2 … 7 = Chủ nhật */
const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
const daysAgo = (n, now) => new Date(now.getTime() - n * 86_400_000);
function password() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 12 }, () => abc[randomInt(abc.length)]).join("");
}

const prisma = new PrismaClient();

async function remove(apply) {
  const student = await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true, isDemo: true } });
  const cls = await prisma.studyClass.findUnique({ where: { name: CLASS_NAME }, select: { id: true, users: { select: { id: true } } } });
  if (student && !student.isDemo) die(`${EMAIL} không phải tài khoản chỉ xem — dừng lại, không xoá.`);
  if (cls?.users.some((u) => u.id !== student?.id)) die(`${CLASS_NAME} có học sinh khác — dừng lại, không xoá.`);
  // Chỉ xoá phụ huynh do script tạo: đúng tên và không theo dõi học sinh nào khác
  const parents = student
    ? await prisma.parent.findMany({ where: { name: PARENT_NAME, links: { some: { studentId: student.id }, every: { studentId: student.id } } }, select: { id: true } })
    : [];
  console.log(`Sẽ xoá: ${student ? 1 : 0} học sinh giả, ${parents.length} phụ huynh giả, ${cls ? 1 : 0} lớp thử (kèm lịch, điểm danh, điểm, nhận xét của chúng).`);
  if (!apply) return console.log("Xem trước, chưa xoá gì. Thêm --apply để xoá.");
  await prisma.$transaction([
    prisma.parent.deleteMany({ where: { id: { in: parents.map((p) => p.id) } } }),
    ...(student ? [prisma.user.delete({ where: { id: student.id } })] : []),
    ...(cls ? [prisma.studyClass.delete({ where: { id: cls.id } })] : []),
  ]);
  console.log("✅ Đã xoá.");
}

async function create(apply) {
  const phone = (opt("phone") || "").replace(/[\s.-]/g, "").replace(/^\+?84/, "0");
  if (!/^0\d{9}$/.test(phone)) die("Thiếu --phone=09xxxxxxxx (10 số, bắt đầu bằng 0).");
  // Số đã có tài khoản nhưng chưa theo dõi con nào → dùng lại, giữ nguyên tên. Đang có con thì dừng: người duyệt sẽ thấy dữ liệu thật.
  const parent = await prisma.parent.findUnique({ where: { phone }, select: { id: true, name: true, _count: { select: { links: true } } } });
  if (parent && parent._count.links > 0) die(`Số ${phone} đang theo dõi ${parent._count.links} học sinh. Dùng số khác, hoặc --remove nếu là tài khoản thử cũ.`);
  if (await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } })) die(`${EMAIL} đã có. Muốn làm lại thì chạy --remove --apply trước.`);
  if (await prisma.studyClass.findUnique({ where: { name: CLASS_NAME }, select: { id: true } })) die(`"${CLASS_NAME}" đã có. Muốn làm lại thì chạy --remove --apply trước.`);
  const teacher =
    (await prisma.user.findFirst({ where: { role: "ADMIN", isDemo: false }, orderBy: { createdAt: "asc" }, select: { id: true } })) ?? die("Không có tài khoản admin nào.");

  const courses = await prisma.course.findMany({ where: { classes: { some: {} } }, orderBy: { createdAt: "asc" }, select: { id: true, title: true, level: true } });
  const list = courses.map((c) => `  - ${c.title}`).join("\n");
  const found = courses.filter((c) => c.title === opt("course"));
  if (found.length !== 1) die(`Cần --course="<tên khoá>" đúng một khoá đã gắn lớp. Các khoá chọn được:\n${list}`);
  const course = found[0];
  const tests = await prisma.test.findMany({
    where: { lesson: { chapter: { courseId: course.id, isHidden: false } } },
    orderBy: [{ lesson: { chapter: { position: "asc" } } }, { lesson: { position: "asc" } }],
    take: 3,
    select: { id: true, title: true, lesson: { select: { title: true } } },
  });

  const now = new Date();
  const schedule = [2, 4, 6].map((w) => ({ weekday: w, startTime: "18:00", endTime: "20:00", mode: "OFFLINE", updatedById: teacher.id }));
  // Buổi đã qua trong 4 tuần (không tính hôm nay: buổi tối có thể chưa học)
  const days = Array.from({ length: 28 }, (_, i) => vnDay(daysAgo(i + 1, now))).filter((d) => schedule.some((s) => s.weekday === weekday(d)));
  const statusOf = (i) => (i === 2 ? { status: "LATE", note: "Đến muộn 10 phút" } : i === 5 ? { status: "ABSENT_EXCUSED", note: "Gia đình xin nghỉ" } : { status: "PRESENT" });
  const scores = [8.5, 7.25, 9];
  const month = vnDay(now).slice(0, 7);

  console.log(`Lớp:        ${CLASS_NAME} (lịch ${schedule.map((s) => `T${s.weekday + 1}`).join(", ")} 18:00–20:00), gắn vào khoá "${course.title}"`);
  console.log(`Học sinh:   ${STUDENT_NAME} · ${EMAIL} · chỉ xem`);
  console.log(`Phụ huynh:  ${parent ? `${parent.name} (tài khoản trống có sẵn, dùng lại)` : PARENT_NAME} · ${phone}`);
  console.log(`Điểm danh:  ${days.length} buổi từ ${days.at(-1)} đến ${days[0]}`);
  console.log(`Điểm số:    ${tests.map((t, i) => `${t.title || t.lesson?.title}: ${scores[i]}`).join(" · ") || "(khoá này chưa có đề)"}`);
  if (!apply) return console.log("\nXem trước, chưa ghi gì. Thêm --apply để tạo.");

  const pw = process.env.REVIEW_PASSWORD || password();
  if (pw.length < 8) die("REVIEW_PASSWORD cần ít nhất 8 ký tự.");
  const hashed = await hash(pw, 10);
  await prisma.$transaction(
    async (tx) => {
      const cls = await tx.studyClass.create({ data: { name: CLASS_NAME, schedules: { create: schedule }, courses: { connect: { id: course.id } } } });
      const student = await tx.user.create({
        data: { email: EMAIL, name: STUDENT_NAME, password: hashed, role: "STUDENT", isDemo: true, isApproved: true, studentType: "OFFLINE", level: course.level, classId: cls.id },
      });
      const parentId = parent?.id ?? (await tx.parent.create({ data: { name: PARENT_NAME, phone }, select: { id: true } })).id;
      await tx.parentLink.create({ data: { parentId, studentId: student.id, relation: "Mẹ" } });
      for (const [i, day] of days.entries()) {
        await tx.classSession.create({
          data: { classId: cls.id, day, createdById: teacher.id, attendances: { create: { studentId: student.id, markedById: teacher.id, ...statusOf(i) } } },
        });
      }
      for (const [i, t] of tests.entries()) {
        const at = daysAgo(4 + i * 6, now);
        await tx.studentAttempt.create({ data: { userId: student.id, testId: t.id, score: scores[i], startedAt: new Date(at.getTime() - 40 * 60_000), completedAt: at } });
      }
      await tx.studentRemark.create({ data: { studentId: student.id, period: month, createdById: teacher.id, content: "Con học chăm, làm bài đầy đủ. Cần luyện thêm phần trình bày lời giải." } });
    },
    { timeout: 60_000 },
  );
  console.log(`\n✅ Đã tạo. Điền vào Play Console:\n   Phụ huynh: ${phone} (không cần mật khẩu)\n   Học sinh:  ${EMAIL} / ${pw}`);
}

async function main() {
  const host = new URL(process.env.CUSTOM_DATABASE_URL || die("Thiếu CUSTOM_DATABASE_URL")).hostname;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(host);
  if (!local && !has("prod")) die("DB không phải localhost. Nếu đúng là muốn chạy trên web thật, thêm --prod.");
  console.log(local ? "DB: máy này (localhost)\n" : "DB: WEB THẬT\n");
  await (has("remove") ? remove(has("apply")) : create(has("apply")));
}

main()
  .catch((e) => {
    console.error("❌", e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
