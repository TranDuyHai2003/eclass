import { auth } from "@/auth";
import { Dashboard } from "@/components/home/dashboard/Dashboard";
import { getDashboardData } from "@/actions/course";
import { isPointsEnabled } from "@/lib/points/config";
import { getPointsCard } from "@/lib/points/queries";
import { getStudentHomeExtras, streakFirst } from "@/lib/home/student-home";
import { getHomeStreak } from "@/lib/points/streak";
import { getHomeSchedule, getNextLessons } from "@/lib/home/schedule";
import { prisma, prismaBase } from "@/lib/prisma";
import { unstable_cache } from "next/cache";
import { loadGameConfig } from "@/lib/game/game-config";
import { hasXu } from "@/lib/points/shop-access";
import { studentPickupState } from "@/lib/parent-app/pickup";
import { homeBook } from "@/lib/redo/saved";

/** Quà đang mở cho mọi lớp (không gắn lớp riêng) — hiện ở trang chủ khách, cache 60 giây */
const getGuestRewards = unstable_cache(
  () =>
    prismaBase.reward.findMany({
      where: { isActive: true, deletedAt: null, classes: { none: {} } },
      select: { id: true, title: true, imageUrl: true, emoji: true },
      orderBy: { createdAt: "desc" },
      take: 4,
    }),
  ["guest-rewards"],
  { revalidate: 60 },
);

export default async function Home() {
  // Mức xu / giá admin sửa: áp trước khi đọc dữ liệu (thẻ điểm, trang chủ khách)
  const gameConfig = await loadGameConfig();
  const session = await auth();
  const { courses, lastLesson } = await getDashboardData();
  const isStudent = session?.user?.role === "STUDENT" && !!session.user.id;
  // Học sinh online chưa được bật "Nhận xu": không hiện thẻ xu / Bảng Vàng (02/12/2026)
  const xuOn = isStudent && hasXu(session?.user);
  const guestRewards = !session?.user && isPointsEnabled() ? await getGuestRewards().catch(() => []) : [];
  const uid = session?.user?.id ?? "";
  // Các truy vấn của học sinh chạy song song (xu, bài cần làm, lịch học)
  const [points, extras, me, pickup, redo, schedule, nextLessons, chain] = await Promise.all([
    xuOn && isPointsEnabled() ? getPointsCard(uid).catch(() => null) : Promise.resolve(null),
    isStudent ? getStudentHomeExtras(uid, courses.map((c) => c.id), 5).catch(() => null) : Promise.resolve(null),
    isStudent ? prisma.user.findUnique({ where: { id: uid }, select: { studyClass: { select: { grade: true } } } }) : Promise.resolve(null),
    isStudent ? studentPickupState(uid).catch(() => null) : Promise.resolve(null),
    isStudent ? homeBook(uid).catch(() => null) : Promise.resolve(null),
    isStudent ? getHomeSchedule(uid, session?.user?.studentType === "ONLINE").catch(() => null) : Promise.resolve(null),
    isStudent ? getNextLessons(uid, courses.map((c) => c.id)).catch(() => ({})) : Promise.resolve({}),
    isStudent ? getHomeStreak(prisma, uid).catch(() => null) : Promise.resolve(null),
  ]);
  const grade = me?.studyClass?.grade ?? null;
  return (
    <Dashboard
      user={session?.user || null}
      courses={courses}
      lastLesson={lastLesson}
      points={points}
      extras={extras && { ...extras, homework: streakFirst(extras.homework, chain?.left ?? []) }}
      grade={grade}
      guestRewards={guestRewards}
      gameConfig={gameConfig}
      pickup={pickup}
      redo={redo}
      schedule={schedule}
      nextLessons={nextLessons}
      streak={chain?.streak ?? null}
    />
  );
}
