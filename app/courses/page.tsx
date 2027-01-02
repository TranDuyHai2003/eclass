import Image from "next/image";
import palette from "@/components/course/CourseTheme.module.css";
import Link from "next/link";
import { ArrowRight, Search, SearchX } from "lucide-react";
import { getCourses } from "@/actions/course";
import { getNextLessons } from "@/lib/home/schedule";
import { CourseTile } from "@/components/course/CourseTile";
import { HomeSidebar } from "@/components/home/HomeSidebar";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { beVietnam } from "@/lib/fonts/be-vietnam";
import { cn } from "@/lib/utils";
import { COURSE_GROUPS, getCourseGroup, groupArt, groupCover, groupOrder, type CourseGroup } from "@/lib/course-grade";

export const metadata = { title: "Khóa học" };

export default async function CoursesPage({ searchParams }: { searchParams: Promise<{ query?: string; grade?: string }> }) {
  const session = await auth();
  const { query, grade } = await searchParams;
  const courses = await getCourses({ search: query });
  const isStudent = session?.user?.role === "STUDENT" && !!session.user.id;

  // Khối của từng khoá; tab chỉ hiện các khối có khoá (≥ 2 nhóm mới cần lọc)
  const withGroup = courses
    .map((c) => ({ course: c, group: getCourseGroup(c) }))
    .sort((a, b) => groupOrder(a.group) - groupOrder(b.group) || Number(a.course.level === "ADVANCED") - Number(b.course.level === "ADVANCED"));
  const groups = COURSE_GROUPS.filter((g) => withGroup.some((x) => x.group === g.id));
  const active = groups.some((g) => g.id === grade) ? (grade as CourseGroup) : null;
  const shown = active ? withGroup.filter((x) => x.group === active) : withGroup;

  const lessonIdsOf = (c: (typeof courses)[number]) => (c.chapters ?? []).flatMap((ch) => (ch.lessons ?? []).map((l) => l.id));
  const totalLessons = courses.reduce((n, c) => n + lessonIdsOf(c).length, 0);

  // Tiến độ của học sinh trên từng khoá + bài học gần nhất (dải "Tiếp tục học")
  const progressByCourse = new Map<string, number>();
  let resume: { href: string; courseTitle: string; done: number; total: number; group: CourseGroup | null; advanced: boolean; next: string } | null = null;
  if (isStudent) {
    const lessonCourse = new Map<string, string>();
    for (const c of courses) for (const id of lessonIdsOf(c)) lessonCourse.set(id, c.id);
    const done = lessonCourse.size
      ? await prisma.progress.findMany({
          where: { userId: session!.user!.id!, isCompleted: true, lessonId: { in: [...lessonCourse.keys()] } },
          select: { lessonId: true, updatedAt: true },
          orderBy: { updatedAt: "desc" },
        })
      : [];
    const doneCount = new Map<string, number>();
    for (const d of done) {
      const cid = lessonCourse.get(d.lessonId)!;
      doneCount.set(cid, (doneCount.get(cid) ?? 0) + 1);
    }
    for (const c of courses) {
      const total = lessonIdsOf(c).length;
      progressByCourse.set(c.id, total ? Math.round(((doneCount.get(c.id) ?? 0) / total) * 100) : 0);
    }
    // Bài vừa hoàn thành gần nhất → học tiếp bài kế sau nó (bài cuối thì mở lại chính bài đó)
    const last = done[0];
    const course = last && courses.find((c) => c.id === lessonCourse.get(last.lessonId));
    if (last && course) {
      const ids = lessonIdsOf(course);
      const doneSet = new Set(done.map((d) => d.lessonId));
      const next = ids.slice(ids.indexOf(last.lessonId) + 1).find((id) => !doneSet.has(id)) ?? last.lessonId;
      resume = {
        href: `/watch/${next}`,
        courseTitle: course.title,
        done: doneCount.get(course.id) ?? 0,
        total: ids.length,
        group: getCourseGroup(course),
        advanced: course.level === "ADVANCED",
        next: (await prisma.lesson.findUnique({ where: { id: next }, select: { title: true } }))?.title ?? "",
      };
    }
  }

  // Nút "Học tiếp" mở bài kế sau bài vừa xong, cùng luật với trang chủ (trước đây luôn mở lại bài đầu khoá)
  const nextLessons = isStudent ? await getNextLessons(session!.user!.id!, courses.map((c) => c.id)) : {};

  const tabHref = (g: CourseGroup | null) => {
    const p = new URLSearchParams();
    if (query) p.set("query", query);
    if (g) p.set("grade", g);
    const s = p.toString();
    return s ? `/courses?${s}` : "/courses";
  };
  const resumeCover = resume ? groupCover(resume.group, resume.advanced) : null;
  // Em chỉ có một khóa đang học dở: một thẻ là đủ, không lặp lại khóa ở dưới và không cần ô tìm
  const single = !!resume && !query && courses.length === 1;
  const resumeArt = resume ? groupArt(resume.group, resume.advanced) : null;

  return (
    <div className={`${beVietnam.variable} ${palette.theme} bg-white font-[family-name:var(--font-bvp)] text-[#17234B]`}>
      <div className="flex min-h-[calc(100svh-57px)] sm:min-h-[calc(100svh-65px)] w-full">
        <aside className="hidden w-[250px] shrink-0 border-r-2 border-[#DCD5F6] bg-white p-3 lg:block">
          <div className="sticky top-24 h-[calc(100vh-7rem)]">
            <HomeSidebar user={session?.user} />
          </div>
        </aside>

        <main className="relative isolate min-w-0 flex-1 overflow-hidden bg-[linear-gradient(#E6E0FF,#F4F0FF_460px,#F4F0FF)] px-4 pt-4 pb-[156px] sm:px-6 sm:pt-7 sm:pb-[240px] lg:px-8">
          {/* Phong cảnh xa cùng thế giới với trang đăng nhập và tranh bìa (scripts/ve-bia) */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[140px] bg-[url(/covers/canh-xa.webp)] bg-[length:auto_100%] bg-[position:78%_100%] bg-repeat-x sm:h-[230px]" />
          <div className="mx-auto flex max-w-[1160px] flex-col gap-4 sm:gap-6">
            <div className="relative flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/covers/may-bay.svg" alt="" width={470} height={220} className="pointer-events-none absolute -top-3 right-0 h-auto w-[100px] sm:hidden xl:block xl:right-[190px] xl:w-[210px]" />
              <div className="relative min-w-0 [overflow-wrap:anywhere] sm:space-y-1.5 xl:max-w-[55%]">
                <h1 className="text-2xl font-extrabold tracking-[-0.02em] sm:text-3xl">Khóa học</h1>
                {query && <p className="text-[#4E5C80]">{`Tìm thấy ${courses.length} khóa học cho "${query}"`}</p>}
              </div>
              {!single && <p className="flex w-full gap-4 text-sm sm:w-auto text-[#4E5C80]" data-testid="courses-stats">
                <span>
                  <b className="text-lg text-[#17234B]">{courses.length}</b> khóa học
                </span>
                <span>
                  <b className="text-lg text-[#17234B]">{totalLessons}</b> bài học
                </span>
              </p>}
            </div>

            {resume && resumeCover && (
              <Link
                href={resume.href}
                data-testid="courses-resume"
                className={cn("flex flex-wrap items-center gap-x-5 gap-y-3 rounded-3xl border-2 border-b-[5px] border-[#DCD5F6] bg-white p-3 transition-shadow hover:shadow-[0_16px_34px_rgba(40,57,115,0.16)] sm:pr-5", single && "sm:gap-x-7 sm:p-4")}
              >
                <span aria-hidden className={cn("relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl text-2xl font-extrabold", single ? "aspect-[2/1] w-full sm:aspect-video sm:w-[340px]" : "h-[54px] w-[74px] sm:h-[88px] sm:w-[156px]")} style={{ background: resumeCover.bg, color: resumeCover.fg }}>
                  {resumeArt ? <Image src={resumeArt} alt="" fill unoptimized={single} sizes="160px" className={cn("object-cover", single ? "object-[center_35%]" : "object-[85%_40%]")} /> : resumeCover.big}
                </span>
                <span className="flex min-w-0 flex-[1_1_140px] flex-col gap-1.5">
                  <span className="text-xs font-bold text-blue-600">Tiếp tục học</span>
                  <span className="text-balance text-sm sm:text-base font-extrabold">{resume.courseTitle}</span>
                  {resume.next && <span className="line-clamp-2 text-sm font-medium text-[#4E5C80]">Bài tiếp theo: {resume.next}</span>}
                  <span className="flex items-center gap-2.5">
                    <span className="h-2 max-w-[320px] flex-1 overflow-hidden rounded-full bg-[#E6EBFA]">
                      <span className="block h-full rounded-full bg-[#4A60EA]" style={{ width: `${resume.total ? Math.round((resume.done / resume.total) * 100) : 0}%` }} />
                    </span>
                    <span className="shrink-0 text-sm text-[#556284]">
                      {resume.done}/{resume.total} bài
                    </span>
                  </span>
                </span>
                <span className="btn-3d btn-3d-blue h-12 w-full px-6 text-base sm:w-auto">
                  Học tiếp <ArrowRight className="h-4 w-4" aria-hidden />
                </span>
              </Link>
            )}

            {!single && <div className="flex flex-wrap items-center gap-3">
              {groups.length >= 2 && (
                <nav aria-label="Lọc theo khối" className="flex max-w-full gap-1 max-sm:w-full overflow-x-auto rounded-xl border border-[#DCD5F6] bg-white/75 p-1 [scrollbar-width:none]">
                  {[{ id: null, label: "Tất cả" } as { id: CourseGroup | null; label: string }, ...groups].map((g) => {
                    const on = active === g.id;
                    return (
                      <Link
                        key={g.id ?? "all"}
                        href={tabHref(g.id)}
                        aria-current={on ? "page" : undefined}
                        scroll={false}
                        className={cn(
                          "flex h-[38px] shrink-0 items-center rounded-lg justify-center px-2 text-sm font-bold transition-colors max-sm:flex-1 sm:px-4 sm:text-sm",
                          on ? "bg-[#324FD6] text-white" : "text-[#4E5C80] hover:text-[#2438A8]",
                        )}
                      >
                        {g.label}
                      </Link>
                    );
                  })}
                </nav>
              )}
              <form action="/courses" role="search" className="flex h-11 w-full items-center gap-2 rounded-xl border border-[#DCD5F6] bg-white px-3.5 focus-within:border-[#324FD6] focus-within:shadow-[0_0_0_4px_rgba(58,80,217,0.16)] sm:ml-auto sm:w-auto sm:min-w-[260px]">
                <Search className="h-4 w-4 shrink-0 text-[#5F6C8D]" aria-hidden />
                <input type="search" name="query" defaultValue={query ?? ""} aria-label="Tìm khóa học" placeholder="Tìm theo tên khóa học" className="min-w-0 flex-1 bg-transparent text-[#17234B] outline-none placeholder:text-[#566589]" />
                {active && <input type="hidden" name="grade" value={active} />}
              </form>
            </div>}

            {single ? null : shown.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="courses-grid">
                {shown.map(({ course }) => (
                  <CourseTile key={course.id} course={course} progress={isStudent ? progressByCourse.get(course.id) : undefined} href={nextLessons[course.id] && `/watch/${nextLessons[course.id].id}`} />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-[#DCD5F6] bg-white px-6 py-20 text-center">
                <SearchX className="h-10 w-10 text-[#A9B6DC]" aria-hidden />
                <p className="text-lg font-extrabold">{query ? "Không tìm thấy khóa học phù hợp" : "Chưa có khóa học nào"}</p>
                {query && <p className="max-w-xs text-sm text-[#4E5C80]">Thử từ khoá khác hoặc xem toàn bộ danh mục.</p>}
                {(query || active) && (
                  <Link href="/courses" className="mt-1 inline-flex h-11 items-center rounded-xl bg-[#324FD6] px-5 font-bold text-white hover:bg-[#2C3FB8]">
                    Xem tất cả khóa học
                  </Link>
                )}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
