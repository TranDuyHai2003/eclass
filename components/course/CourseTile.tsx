import Link from "next/link";
import Image from "next/image";
import { ArrowRight, MonitorPlay } from "lucide-react";
import { cn } from "@/lib/utils";
import { canOptimizeImage } from "@/lib/image-hosts";
import { getAvatarThumbUrl } from "@/lib/game-rank";
import { getCourseGroup, groupArt, groupCover, groupLabel } from "@/lib/course-grade";

export interface CourseTileData {
  id: string;
  title: string;
  thumbnail: string | null;
  level?: string | null;
  user?: { name: string | null; image: string | null } | null;
  chapters?: { lessons: { id: string }[] }[];
  category?: { name: string } | null;
  classes?: { grade: number | null }[] | null;
}

export function CourseTile({
  course,
  variant = "catalog",
  step,
  progress,
  dimmed = false,
  href: to,
}: {
  course: CourseTileData;
  variant?: "catalog" | "roadmap";
  /** Số bước trong lộ trình (chỉ "roadmap") */
  step?: number;
  /** Tiến độ % của học sinh (undefined = không hiện) */
  progress?: number;
  /** Làm mờ khi không thuộc khối đang chọn (Lộ trình ở trang chủ) */
  dimmed?: boolean;
  /** Bài em nên mở tiếp; không có thì mở bài đầu khoá */
  href?: string;
}) {
  const group = getCourseGroup(course);
  const cover = groupCover(group, course.level === "ADVANCED");
  const label = groupLabel(group);
  const advanced = course.level === "ADVANCED";
  const art = groupArt(group, advanced);
  const firstLessonId = course.chapters?.flatMap((ch) => ch.lessons ?? [])[0]?.id;
  const href = to ?? (firstLessonId ? `/watch/${firstLessonId}` : `/courses/${course.id}`);
  const lessons = course.chapters?.reduce((n, ch) => n + (ch.lessons?.length ?? 0), 0) ?? 0;
  const teacher = course.user?.name ?? null;
  const roadmap = variant === "roadmap";

  return (
    <Link
      href={href}
      data-testid="course-tile"
      data-group={group ?? ""}
      data-dimmed={dimmed ? "true" : undefined}
      className={cn(
        "group @container flex h-full flex-col overflow-hidden rounded-3xl border-2 border-b-[5px] border-[#DCD5F6] bg-white text-[#17234B] transition-[transform,box-shadow,opacity] duration-200 motion-reduce:transition-none motion-safe:hover:-translate-y-[3px] hover:shadow-[0_16px_34px_rgba(40,57,115,0.16)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#7D92F5]",
        dimmed && "grayscale bg-slate-50",
      )}
    >
      <div className="relative aspect-video max-h-[210px] max-sm:aspect-[2/1] w-full shrink-0 overflow-hidden" style={{ background: cover.bg }}>
        {art ? (
          <>
            <Image
              src={art}
              unoptimized
              alt=""
              fill
              sizes="(min-width: 1280px) 25vw, (min-width: 640px) 45vw, 92vw"
              className="object-cover object-[center_35%] transition-transform duration-300 motion-safe:group-hover:scale-[1.03] motion-reduce:transition-none"
            />
            <span aria-hidden className="absolute bottom-2.5 left-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xl @[280px]:text-2xl font-extrabold leading-none tracking-[-0.02em] text-white">
              {group === "thi" ? "Luyện thi" : `Toán ${group}`}
              {advanced && <span className="rounded-full bg-[#FFE7A3] px-2 py-1 text-xs font-extrabold tracking-normal text-[#5C3B00]">Nâng cao</span>}
            </span>
          </>
        ) : course.thumbnail ? (
          <Image
            src={course.thumbnail}
            alt=""
            fill
            unoptimized={!canOptimizeImage(course.thumbnail)}
            sizes="(min-width: 1280px) 25vw, (min-width: 640px) 45vw, 92vw"
            className="object-cover"
          />
        ) : (
          <span aria-hidden className="absolute bottom-4 left-4 text-[48px] font-extrabold leading-none" style={{ color: cover.fg }}>
            {cover.big}
          </span>
        )}
        {(roadmap ? step : !art && label) && (
          <span className="absolute left-3.5 top-3.5 rounded-full bg-white/92 px-2 py-1 text-xs font-bold text-[#17234B]">
            {roadmap ? `Bước ${step}` : label}
          </span>
        )}
      </div>

      <div className={cn("flex flex-1 flex-col", roadmap ? "gap-2.5 px-[18px] pb-[18px] pt-4" : "gap-2 px-3.5 py-3 sm:gap-3 sm:p-4")}>
        <h3 className="text-balance sm:min-h-[2.7em] text-sm font-extrabold leading-[1.35] [overflow-wrap:anywhere] @[310px]:text-base">{course.title}</h3>

        {roadmap ? (
          <p className="flex gap-3 text-sm text-[#556284]">
            <span>{lessons} bài học</span>
            <span aria-hidden>·</span>
            <span>{course.category?.name || "Toán học"}</span>
          </p>
        ) : (
          <div className="flex flex-wrap gap-2 text-sm text-[#3A4870]">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#F1F4FD] px-2.5 py-1">
              <MonitorPlay className="h-3.5 w-3.5" aria-hidden /> {lessons} bài học
            </span>
            {course.category && course.category.name !== "Toán học" && <span className="rounded-lg bg-[#F1F4FD] px-2.5 py-1">{course.category.name}</span>}
          </div>
        )}

        {progress !== undefined && (
          <div data-testid="course-progress" className="space-y-1">
            <div className="flex justify-between text-xs font-semibold text-[#556284]">
              <span>{progress >= 100 ? "Đã hoàn thành" : "Tiến độ của em"}</span>
              <span className="font-bold text-[#324FD6]">{progress}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#EBEFFA]" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Tiến độ khoá học">
              <div className="h-full rounded-full bg-[#4A60EA]" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
            </div>
          </div>
        )}

        <div className={cn("mt-auto flex items-center border-t border-[#EBEFFA]", roadmap ? "gap-2 pt-2.5" : "gap-2 pt-2 sm:pt-3")}>
          {teacher && (
            <>
              {course.user?.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={getAvatarThumbUrl(teacher, course.user.image)} alt="" className={cn("shrink-0 rounded-full object-cover", roadmap ? "h-7 w-7" : "h-8 w-8")} />
              ) : (
                <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-full bg-[#E6ECFF] font-extrabold text-[#3246C4]", roadmap ? "h-7 w-7 text-xs" : "h-8 w-8 text-sm")}>
                  {teacher.trim()[0]?.toUpperCase()}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={cn("[overflow-wrap:anywhere]", roadmap ? "text-sm font-semibold" : "text-sm font-bold")}>{teacher}</span>
                {!roadmap && <span className="hidden whitespace-nowrap text-xs sm:block text-[#5F6C8D]">Giảng viên</span>}
              </span>
            </>
          )}
          {!roadmap && (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-sm font-bold text-[#324FD6]">
              <span>{progress ? "Học tiếp" : "Vào học"}</span> <ArrowRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
