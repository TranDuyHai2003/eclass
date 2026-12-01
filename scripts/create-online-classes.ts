/**
 * 02/12/2026 (thầy chốt): mỗi khối một lớp online, gắn CÙNG khoá với lớp offline tương ứng → học sinh online xếp vào đúng lớp
 * chỉ thấy khoá của khối mình, được xu / Tiệm quà / nhiệm vụ như offline (lib/points/shop-access.ts), không lấy xu ở khoá khác khối.
 * Chạy lại an toàn (lớp đã có thì chỉ gắn thêm khoá còn thiếu).
 *
 *   ALLOW_NON_LOCAL_TEST_DB=1 node --no-experimental-strip-types -r ./tests/setup/register.cjs scripts/create-online-classes.ts [--apply]
 */
import { prisma } from "@/lib/prisma";

const PAIRS: [offline: string, online: string][] = [
  ["10", "10 Online"],
  ["11A", "11A Online"],
  ["12A", "12A Online"],
  ["12B", "12B Online"],
];

async function main() {
  const apply = process.argv.includes("--apply");
  for (const [off, on] of PAIRS) {
    const src = await prisma.studyClass.findUnique({ where: { name: off }, select: { id: true, grade: true, courses: { select: { id: true, title: true } } } });
    if (!src) {
      console.log(`  ! không có lớp ${off} — bỏ qua ${on}`);
      continue;
    }
    const existing = await prisma.studyClass.findUnique({ where: { name: on }, select: { id: true, courses: { select: { id: true } } } });
    const missing = src.courses.filter((c) => !existing?.courses.some((x) => x.id === c.id));
    console.log(`  ${on} (khối ${src.grade ?? "?"}) ${existing ? "đã có" : "TẠO MỚI"} · gắn khoá: ${src.courses.map((c) => c.title).join(", ") || "(không)"}${missing.length ? "" : " (đủ)"}`);
    if (!apply) continue;
    if (existing) {
      if (missing.length) await prisma.studyClass.update({ where: { id: existing.id }, data: { courses: { connect: missing.map((c) => ({ id: c.id })) } } });
    } else {
      await prisma.studyClass.create({ data: { name: on, grade: src.grade, courses: { connect: src.courses.map((c) => ({ id: c.id })) } } });
    }
  }
  console.log(apply ? "Đã ghi." : "Chạy thử — thêm --apply để ghi.");
  await prisma.$disconnect();
}
main();
