"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { courseVisibilityWhere } from "@/lib/course-visibility";

/**
 * Dữ liệu cho ô tìm kiếm ở thanh trên (02/12/2026: trước mỗi lần gõ gọi máy chủ, tải cả chương + bài học của mọi khoá
 * → chậm, kết quả cũ đè kết quả mới). Giờ tải MỘT lần danh sách gọn (khoá + tên bài học được xem), lọc ngay trên máy.
 */
export async function getSearchIndex() {
  const session = await auth();
  const user = session?.user?.id
    ? await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true, classId: true, level: true } })
    : null;
  const courses = await prisma.course.findMany({
    where: courseVisibilityWhere(user),
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      thumbnail: true,
      price: true,
      category: { select: { name: true } },
      user: { select: { name: true } },
      chapters: {
        where: { isHidden: false },
        orderBy: { position: "asc" },
        select: { title: true, lessons: { orderBy: { position: "asc" }, select: { id: true, title: true } } /* không lọc isPublished: web không dùng cờ này (cả 220 bài đều false) */ },
      },
    },
  });
  return {
    courses: courses.map(({ chapters: _c, ...c }) => c),
    lessons: courses.flatMap((c) => c.chapters.flatMap((ch) => ch.lessons.map((l) => ({ id: l.id, title: l.title, chapter: ch.title, course: c.title })))),
  };
}

export type SearchIndex = Awaited<ReturnType<typeof getSearchIndex>>;
