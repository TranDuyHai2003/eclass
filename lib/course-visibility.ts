import type { Prisma } from "@prisma/client";

/** Khoá học sinh được thấy: chưa xếp lớp → mọi khoá; có lớp → khoá của lớp + khoá không gắn lớp cùng trình độ. Thầy / admin: tất cả. */
export function courseVisibilityWhere(user: { role?: string | null; classId?: string | null; level?: string | null } | null): Prisma.CourseWhereInput {
  if (!user || user.role === "ADMIN" || user.role === "TEACHER" || !user.classId) return {};
  return {
    OR: [{ classes: { some: { id: user.classId } } }, { classes: { none: {} }, level: user.level as Prisma.EnumLevelFilter["equals"] }],
  };
}
