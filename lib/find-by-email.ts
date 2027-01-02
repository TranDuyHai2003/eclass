import { prismaBase as prisma } from "@/lib/prisma";

/** Email trên web phân biệt hoa thường; điện thoại hay tự viết hoa chữ đầu → thử đúng nguyên văn, rồi không phân biệt nếu chỉ một người khớp */
export async function findByEmail(email: string) {
  const exact = await prisma.user.findUnique({ where: { email } });
  if (exact) return exact;
  const many = await prisma.user.findMany({ where: { email: { equals: email.trim().replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } }, take: 2 });
  return many.length === 1 ? many[0] : null;
}
