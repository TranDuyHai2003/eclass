/**
 * Tạo / xem / thu hồi mã API đăng bài giảng (docs/api/dang-bai-giang.md). Không có trang quản lý — chạy tay (03/12/2026).
 *
 *   node --no-experimental-strip-types -r ./tests/setup/register.cjs scripts/api-key.ts list
 *   node … scripts/api-key.ts create "<tên mã>" <email chủ mã> [courseId,courseId…]   # mã hiện 1 lần
 *   node … scripts/api-key.ts revoke <prefix tdk_xxxxxxxx>
 * Chạy với web thật: ALLOW_NON_LOCAL_TEST_DB=1 CUSTOM_DATABASE_URL=… (tests/setup/register.cjs chặn DB ngoài local nếu thiếu cờ).
 */
import { prisma } from "@/lib/prisma";
import { generateApiKey } from "@/lib/lesson-api";

async function main() {
  const [cmd, a, b, c] = process.argv.slice(2);
  if (cmd === "list") {
    const keys = await prisma.apiKey.findMany({ orderBy: { createdAt: "desc" }, include: { user: { select: { name: true, email: true } } } });
    for (const k of keys)
      console.log(`${k.prefix}…  ${k.name}  · chủ: ${k.user.name ?? k.user.email}  · khoá: ${k.courseIds.length ? k.courseIds.join(",") : "mọi khoá"}  · ${k.revokedAt ? "ĐÃ THU HỒI" : "đang dùng"}  · dùng gần nhất: ${k.lastUsedAt?.toISOString() ?? "—"}`);
  } else if (cmd === "create") {
    if (!a || !b) throw new Error('create "<tên>" <email chủ mã> [courseIds]');
    const owner = await prisma.user.findUnique({ where: { email: b }, select: { id: true, role: true } });
    if (!owner || (owner.role !== "ADMIN" && owner.role !== "TEACHER")) throw new Error("Chủ mã phải là giáo viên / admin");
    const courseIds = c ? c.split(",").map((s) => s.trim()).filter(Boolean) : [];
    const k = generateApiKey();
    await prisma.apiKey.create({ data: { name: a, prefix: k.prefix, keyHash: k.keyHash, userId: owner.id, courseIds } });
    console.log(`MÃ (chỉ hiện 1 lần): ${k.key}`);
  } else if (cmd === "revoke") {
    const r = await prisma.apiKey.updateMany({ where: { prefix: a, revokedAt: null }, data: { revokedAt: new Date() } });
    console.log(`Đã thu hồi ${r.count} mã`);
  } else {
    console.log("Lệnh: list | create \"<tên>\" <email> [courseIds] | revoke <prefix>");
  }
  await prisma.$disconnect();
}
main();
