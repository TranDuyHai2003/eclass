"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { CourseTile } from "@/components/course/CourseTile";
import { SearchBar } from "@/components/layout/SearchBar";
import { StaffShell } from "@/components/layout/StaffShell";
import { HomeCarousel } from "./HomeCarousel";
import { RightSidebar } from "./RightSidebar";
import { HomePromo } from "../HomePromo";
import { GoosePoster } from "../GoosePoster";
import type { PointsCardData } from "@/lib/points/queries";
import type { HomeRecentResult, HomeTodoItem } from "@/lib/home/student-home";
import type { SessionStreak } from "@/lib/points/streak";
import type { HomeSchedule } from "@/lib/home/schedule";
import type { HomeBook } from "@/lib/redo/saved";
import type { StudentPickupState } from "@/lib/parent-app/pickup";
import { StudentHome } from "./StudentHome";
import { GuestLanding, type LandingReward } from "../landing/GuestLanding";

import { SortSelect } from "@/components/ui/SortSelect";
import { applyGameConfig, type GameConfigData } from "@/lib/game/game-config-shared";

export function Dashboard({
  user,
  courses,
  lastLesson,
  points,
  extras,
  grade,
  guestRewards,
  gameConfig,
  pickup,
  redo,
  schedule,
  nextLessons,
  streak,
}: {
  user: any;
  courses: any[];
  lastLesson: any;
  /** Điểm thưởng của học sinh (null = tắt tính năng / không phải học sinh) */
  points?: PointsCardData | null;
  /** Bài cần làm + kết quả gần đây (chỉ học sinh) */
  extras?: { homework: HomeTodoItem[]; todo: HomeTodoItem[]; todoTotal: number; recent: HomeRecentResult[] } | null;
  /** Top 3 Bảng Vàng khối mình */
  grade?: number | null;
  /** Quà đang mở cho mọi lớp — chỉ trang chủ khách */
  guestRewards?: LandingReward[];
  /** Mức xu admin sửa (GameConfig) — áp trước khi vẽ (trang chủ khách ghi "+300 xu nộp bài"…) */
  gameConfig?: GameConfigData;
  /** Đợt 4 app phụ huynh: thẻ "Con đang ra cổng" (null = không hiện) */
  pickup?: StudentPickupState | null;
  /** Câu sai: số câu tới ngày làm lại, số câu chưa ghi lý do */
  redo?: HomeBook | null;
  /** Lịch tuần này và buổi học gần nhất */
  schedule?: HomeSchedule | null;
  /** Bài kế tiếp theo mã khoá */
  nextLessons?: Record<string, { id: string; title: string }>;
  /** Chuỗi buổi nộp đủ bài */
  streak?: SessionStreak | null;
}) {
  applyGameConfig(gameConfig);
  const searchParams = useSearchParams();
  const currentSort = searchParams?.get("sort") || "default";

  const displayCourses = useMemo(() => {
    if (currentSort !== "default") {
      return courses; // Respect server-side sort completely when filtering by date
    }
    return [...courses].sort((a, b) => {
      if (a.isEnrolled && !b.isEnrolled) return -1;
      if (!a.isEnrolled && b.isEnrolled) return 1;
      return 0;
    });
  }, [courses, currentSort]);

  // Khách: trang giới thiệu theo artifact thiết kế (không sidebar)
  if (!user) return <GuestLanding courses={courses} rewards={guestRewards ?? []} />;

  if (user.role === "STUDENT") {
    return (
      <StudentHome
        user={user}
        courses={displayCourses}
        lastLesson={lastLesson}
        points={points ?? null}
        extras={extras ?? null}
        grade={grade ?? null}
        pickup={pickup ?? null}
        redo={redo ?? null}
        schedule={schedule ?? null}
        nextLessons={nextLessons ?? {}}
        streak={streak ?? null}
      />
    );
  }

  return (
    <StaffShell user={user}>
      <div className="space-y-8">
          {/* Carousel Slider (Temporarily hidden due to no data) */}
          {/* <HomeCarousel /> */}

          <HomePromo />
          <GoosePoster />

          {/* Course Catalog / Learning Progress */}
          <section id="lo-trinh" className="space-y-6 scroll-mt-24">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-blue-100 pb-3">
              <div className="space-y-1.5">
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-3">
                  <span className="w-2 h-7 bg-[#324FD6] rounded-full" />
                  Lộ trình học tập
                </h2>
                <p className="text-slate-500 font-medium text-sm">
                  Chọn mục tiêu của bạn và bắt đầu ngay
                </p>
              </div>

              {courses.length > 0 && (
                <div className="flex items-center gap-3 shrink-0">
                  <SortSelect />
                </div>
              )}
            </div>

            {/* Courses Grid */}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {displayCourses.map((course) => (
                <CourseTile key={course.id} course={course} progress={course.isEnrolled ? course.progress : undefined} />
              ))}

              {courses.length === 0 && (
                <div className="col-span-full py-20 flex flex-col items-center justify-center bg-white rounded-[3rem] border border-dashed border-blue-200/60">
                  <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mb-4">
                    <BookOpen className="w-8 h-8 text-blue-600/30" />
                  </div>
                  <p className="text-slate-500 font-bold">
                    Không tìm thấy khóa học nào
                  </p>
                </div>
              )}
            </div>
          </section>
      </div>
    </StaffShell>
  );
}
