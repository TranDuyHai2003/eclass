/**
 * Thông báo cho học sinh (PLAN-dang-nhap-chung mục 2): một dòng chuông web (Notification) kèm hạn đẩy sang app.
 * Giờ yên lặng 22:00–07:00 như phụ huynh (gửi 07:15). dedupeKey chặn tạo trùng (nhắc hạn chạy mỗi giờ).
 */
import { prisma } from "@/lib/prisma";
import { sendAfterFor } from "@/lib/parent-app/quiet";
import { sweepSoon } from "@/lib/parent-app/push";

export interface StudentNotice {
  title: string;
  message: string;
  /** Trang web mở khi bấm (đường dẫn tương đối, vd /watch/abc) */
  link: string;
  dedupeKey?: string;
  now?: Date;
}

/** Trả true nếu tạo dòng mới (trùng dedupeKey → false) */
export async function notifyStudent(userId: string, n: StudentNotice): Promise<boolean> {
  const now = n.now ?? new Date();
  const pushAfter = sendAfterFor(now);
  const r = await prisma.notification.createMany({
    data: [{ userId, title: n.title.slice(0, 120), message: n.message.slice(0, 500), link: n.link, type: "SYSTEM", createdAt: now, pushAfter, dedupeKey: n.dedupeKey ?? null }],
    skipDuplicates: true,
  });
  if (r.count > 0 && pushAfter.getTime() <= now.getTime()) {
    // Chỉ quét khi học sinh có máy nhận (tránh lượt quét thừa mỗi lần thầy chấm cho bạn không cài app)
    if (await prisma.studentDevice.count({ where: { userId } })) sweepSoon();
  }
  return r.count > 0;
}

/** Học sinh có cài app (đã đăng ký máy) trong danh sách */
export async function studentsWithDevices(): Promise<Set<string>> {
  const rows = await prisma.studentDevice.findMany({ select: { userId: true }, distinct: ["userId"] });
  return new Set(rows.map((r) => r.userId));
}

/** Trang kết quả của một lượt làm bài trên web */
export function attemptLink(a: { id: string; test: { id: string; lessonId: string | null; courseId: string | null } }): string {
  if (a.test.lessonId) return `/watch/${a.test.lessonId}/results/${a.id}`;
  if (a.test.courseId) return `/courses/${a.test.courseId}/final-test/results/${a.id}`;
  return `/tests/${a.test.id}`;
}
