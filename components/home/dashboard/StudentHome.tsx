"use client";

import type { MouseEvent, ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronRight, Heart, Play } from "lucide-react";
import palette from "@/components/course/CourseTheme.module.css";
import { beVietnam } from "@/lib/fonts/be-vietnam";
import { play, type SoundName } from "@/lib/sound";
import { cn } from "@/lib/utils";
import { canUseShop } from "@/lib/points/shop-access";
import type { PointsCardData } from "@/lib/points/queries";
import type { SessionStreak } from "@/lib/points/streak";
import type { HomeSchedule } from "@/lib/home/schedule";
import type { HomeRecentResult, HomeTodoItem } from "@/lib/home/student-home";
import type { HomeBook } from "@/lib/redo/saved";
import type { StudentPickupState } from "@/lib/parent-app/pickup";
import { BOOK_PATH } from "@/lib/redo/config";
import { getCourseGroup, groupArt, groupCover, groupLabel } from "@/lib/course-grade";
import { useCountdown } from "@/hooks/use-countdown";
import type { CourseTileData } from "@/components/course/CourseTile";
import { HomeSidebar } from "../HomeSidebar";
import { EXAM_DATE } from "../HomePromo";
import { GoosePoster } from "../GoosePoster";
import { PickupPing } from "./PickupPing";
import { BookShelf } from "./BookShelf";
import { LuckySays } from "./LuckySays";
import { ShopDog } from "./ShopDog";
import { Streak } from "./Streak";
import shopFx from "./Shop.module.css";

type HomeCourse = CourseTileData & { progress?: number; isEnrolled?: boolean };

export interface StudentHomeProps {
  user: { id?: string; name?: string | null; role?: string | null; studentType?: string | null; xuEnabled?: boolean | null };
  courses: HomeCourse[];
  lastLesson: { id: string; title: string; courseTitle: string } | null;
  /** null = tắt xu */
  points: PointsCardData | null;
  extras: { homework: HomeTodoItem[]; todoTotal: number; recent: HomeRecentResult[] } | null;
  grade: number | null;
  pickup: StudentPickupState | null;
  /** null = sổ lỗi tắt hoặc lớp chưa mở */
  redo: HomeBook | null;
  /** null = lớp chưa có lịch trên web */
  schedule: HomeSchedule | null;
  /** Bài kế tiếp theo mã khoá */
  nextLessons: Record<string, { id: string; title: string }>;
  streak: SessionStreak | null;
}

/** Viền chung của mọi khối: nét tím nhạt, cạnh dưới dày hơn (thầy muốn nền viền khác đi mà không rối, 01/01/2027) */
const edge = "border-2 border-b-[5px] border-[#DCD5F6]";
const card = cn("min-w-0 rounded-[22px] bg-white p-[18px] sm:px-6 sm:py-5", edge);
const focus = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#7D92F5]";
const btn = cn("inline-flex min-h-11 items-center justify-center rounded-xl px-[18px] text-[14.5px] font-bold transition-colors", focus);
const more = cn("inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-lg text-sm font-bold text-[#2C48CC] hover:text-[#1D2F96]", focus);
const h2 = "text-[19px] font-extrabold tracking-[-0.01em]";
/** Giữ "(28 CÂU)" và "BÀI 2.2" liền một khối khi xuống dòng */
const solid = (t: string) => t.replace(/\((\d+) (câu)\)/i, "($1\u00a0$2)").replace(/(bài|phiếu) (\d)/gi, "$1\u00a0$2");
const xuText = (n: number) => n.toLocaleString("vi-VN");

/** Trang chủ của học sinh (bản đoàn tàu, thầy chọn lại 01/01/2027): buổi học tới → hai bài về nhà → khoá học, sổ lỗi; cột phải là phần thưởng */
export function StudentHome({ user, courses, lastLesson, points, extras, grade, pickup, redo, schedule, nextLessons, streak }: StudentHomeProps) {
  const shop = points && canUseShop(user) ? points : null;
  const recent = extras?.recent.length ? <Recent rows={extras.recent.slice(0, 5)} /> : null;
  const homework = extras?.homework ?? [];
  // Ngày thi chỉ cho lớp 12 (và khoá thi). Hàng dưới luôn đủ ba ô: khoá học, sổ lỗi, điểm; dư thì điểm lên cột phải
  const exam = grade !== 10 && grade !== 11 && Date.now() < EXAM_DATE.getTime();
  const recentBelow = !!recent && Math.max(1, courses.length) + (redo ? 1 : 0) !== 3;
  const side = exam || (!!recent && !recentBelow);
  const tasks = (extras || streak) && <Tasks todo={homework} todoTotal={extras?.todoTotal ?? 0} streak={streak} userId={user.id} wide={!side} />;
  const lastCourse = lastLesson && courses.find((c) => c.title === lastLesson.courseTitle);
  const resume = (lastCourse && nextLessons[lastCourse.id]) ?? nextLessons[courses.find((c) => c.isEnrolled)?.id ?? courses[0]?.id ?? ""] ?? null;
  const week = schedule && <Week week={schedule.week} due={homework.flatMap((t) => (t.dueDate ? [dayKey(new Date(t.dueDate))] : []))} />;
  const weekPhone = week && <div className="lg:hidden">{week}</div>;
  const hero = <Hero name={user.name} schedule={schedule} task={homework.find((t) => !t.far) ?? null} resume={resume} started={!!lastLesson} shop={shop} />;

  return (
    <div onClickCapture={playTagged} className={`${beVietnam.variable} ${palette.theme} bg-white font-[family-name:var(--font-bvp)] text-[#16224D]`}>
      <div className="flex min-h-[calc(100svh-57px)] w-full sm:min-h-[calc(100svh-65px)]">
        <aside className="hidden w-[250px] shrink-0 border-r-2 border-[#DCD5F6] bg-white p-3 lg:block">
          <div className="sticky top-24 flex h-[calc(100vh-7rem)] flex-col gap-4">
            <div className="-mr-1 min-h-0 shrink"><HomeSidebar user={user} /></div>
            {week}
          </div>
        </aside>

        <main className="relative isolate min-w-0 flex-1 overflow-hidden bg-[linear-gradient(#E6E0FF,#F4F0FF_460px,#FFF7EE)] px-4 pb-[170px] pt-4 sm:px-6 sm:pb-[215px] sm:pt-7 lg:px-8">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[150px] bg-[url(/covers/canh-xa.webp)] bg-[length:auto_100%] bg-[position:78%_100%] bg-repeat-x sm:h-[230px]" />
          <div className="mx-auto flex max-w-[1400px] flex-col gap-[18px] sm:gap-6">
            {pickup && <PickupPing state={pickup} />}
            {hero}
            {weekPhone}
            {(tasks || side) && (
              <div className={cn(grid, tasks && side && "xl:grid-cols-3")}>
                {tasks && <div className={cn("grid min-w-0", side && "xl:col-span-2")}>{tasks}</div>}
                {side && (
                  <div className="grid min-w-0 gap-[18px] sm:gap-6">
                    {exam && <Countdown big={(homework.length > 1 || hasFlame(streak)) && (recentBelow || !recent)} />}
                    {!recentBelow && recent}
                  </div>
                )}
              </div>
            )}
            <Library courses={courses} nextLessons={nextLessons} redo={redo} grade={grade} recent={recentBelow ? recent : null} />
            <GoosePoster />
          </div>
        </main>
      </div>
    </div>
  );
}

/** Chỉ ba chỗ có tiếng: cửa tiệm, sổ lỗi, nút học chính. Tắt được bằng nút loa ở đầu trang */
function playTagged(e: MouseEvent) {
  const tag = (e.target as Element).closest("[data-sound]")?.getAttribute("data-sound");
  if (tag) play(tag as SoundName);
}

/** Tên gọi: chữ cuối của họ tên tiếng Việt ("Nguyễn Văn An" → "An") */
const givenName = (name?: string | null) => (name || "").trim().split(/\s+/).filter(Boolean).pop() ?? "em";

const grid = "grid min-w-0 grid-cols-1 gap-[18px] sm:gap-6";

function Hero({ name, schedule, task, resume, started, shop }: { name?: string | null; schedule: HomeSchedule | null; task: HomeTodoItem | null; resume: { id: string; title: string } | null; started: boolean; shop: PointsCardData | null }) {
  const next = schedule?.next;
  const href = task ? `/watch/${task.lessonId}` : resume ? `/watch/${resume.id}` : "/courses";
  return (
    <section data-testid="student-hero" className={cn("relative isolate overflow-hidden rounded-[22px] border-2 border-b-[5px] border-[#0A1244] bg-[#0D1A57] text-white sm:rounded-[26px]", shop ? "md:h-[427px]" : "min-h-[480px] sm:min-h-[372px]")}>
      {shop ? (
        // Đúng cỡ 1:1 để cửa tiệm đứng khít mép vỉa hè
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[url(/covers/pho-doc.webp)] bg-[length:800px_760px] bg-[position:50%_100%] bg-no-repeat md:bg-[url(/covers/pho.webp)] md:bg-[length:1400px_420px] md:bg-[position:100%_100%]" />
      ) : (
        <picture className="pointer-events-none absolute inset-0 -z-10">
          <source media="(min-width: 640px)" srcSet="/covers/trang-chu.webp" />
          <img src="/covers/trang-chu-doc.webp" alt="" className="h-full w-full object-cover object-bottom sm:object-right-bottom" />
        </picture>
      )}

      <div className={cn("flex flex-col p-5 sm:px-8 sm:pt-7", shop ? "pb-0 sm:pb-0 md:w-[calc(100%-400px)] md:max-w-[500px] md:pr-0" : "pb-[205px] sm:pb-24")}>
      <p className="text-[15px] font-semibold text-[#D3DCFF]">Chào {givenName(name)}! {next && (next.ongoing ? next.online && "Buổi này học online." : `Buổi học tới của em${next.online ? " (online)" : ""}:`)}</p>
      <h1 className="mt-1 max-w-[440px] text-balance text-[27px] font-extrabold leading-[1.25] tracking-[-0.02em] sm:text-[34px]">
        {next?.ongoing ? `Lớp đang học, tới ${next.endTime}` : next ? `${next.when}, ${next.startTime}` : task ? "Có bài đang chờ em" : started ? "Học bài tiếp theo nhé" : "Bắt đầu bài học đầu tiên"}
      </h1>

      {task && (
        <p className="mt-4 max-w-[460px] text-[15.5px] font-bold leading-[1.45] [overflow-wrap:anywhere]">
          <span className="font-semibold text-[#D3DCFF]">Bài tập cần nộp:</span> {solid(task.title)}
          {task.dueDate && <span data-testid="hero-due" className={cn("mt-1 block text-[14.5px]", dueInfo(task.dueDate).urgent ? "text-[#FFCE57]" : "text-[#D3DCFF]")}>{dueInfo(task.dueDate).note}</span>}
        </p>
      )}
      <Link
        href={href}
        data-sound="click"
        className={cn("mt-5 inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-2xl bg-[#FFCE57] px-7 text-lg font-extrabold text-[#2B1C00] shadow-[0_4px_0_#C98A16] transition-transform hover:bg-[#FFD973] motion-safe:active:translate-y-0.5 sm:self-start", focus)}
      >
        <Play className="h-5 w-5 fill-current" aria-hidden /> {task ? "Làm bài ngay" : started ? "Học tiếp" : "Bắt đầu học"}
      </Link>
      </div>

      {shop && <Shop points={shop} />}
    </section>
  );
}

/** Lịch tuần này: ngày có lớp tô xanh, chấm cam là hạn nộp bài. Máy tính đứng dưới thanh bên, điện thoại đứng dưới khung đầu trang */
function Week({ week, due }: { week: HomeSchedule["week"]; due: string[] }) {
  return (
    <section data-testid="home-week" aria-label="Lịch tuần này" className="shrink-0 rounded-[18px] border-2 border-b-[5px] border-[#DCD5F6] bg-[#F6F3FF] p-3.5 max-lg:bg-white lg:[@media(max-height:740px)]:hidden">
      <h2 className="text-[15px] font-extrabold">Lịch tuần này</h2>
      <ol className="mt-2.5 grid grid-cols-7 text-center">
        {week.map((d) => (
          <li key={d.day} className={cn("flex flex-col items-center gap-1 text-[12.5px] font-semibold text-[#5B678F]", d.today && "text-[#16224D]")} aria-label={`${d.label} ngày ${d.date}${d.today ? ", hôm nay" : ""}${d.hasClass ? ", có lớp" : ""}${due.includes(d.day) ? ", có hạn nộp bài" : ""}`}>
            {d.label}
            <span className={cn("flex h-[25px] w-[25px] items-center justify-center rounded-full text-[13px] font-bold tabular-nums text-[#46527C]", d.hasClass && (d.past ? "bg-[#CFDBFF] text-[#2338A9]" : "bg-[#324FD6] text-white"), d.today && "outline-2 outline-offset-1 outline-[#324FD6]")}>{d.date}</span>
            <span className={cn("h-1.5 w-1.5 rounded-full", due.includes(d.day) && "bg-[#EE8A1D]")} />
          </li>
        ))}
      </ol>
      <p className="mt-1.5 flex gap-4 text-[12px] text-[#5B678F]">
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#324FD6]" />Có lớp</span>
        <span className="flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full bg-[#EE8A1D]" />Hạn nộp bài</span>
      </p>
    </section>
  );
}

const VN = "Asia/Ho_Chi_Minh";
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: VN });
const ddmm = (d: Date) => dayKey(d).split("-").slice(1).reverse().join("/");
const hhmm = (d: Date) => d.toLocaleTimeString("vi-VN", { timeZone: VN, hour: "2-digit", minute: "2-digit" });
const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

/** Hạn nộp theo ngày giờ Việt Nam: cột ngày, câu nhắc, có gấp không */
function dueInfo(due: Date | string | null) {
  if (!due) return { day: "Tự chọn", date: "", note: "Chưa đặt hạn", urgent: false };
  const d = new Date(due);
  const now = new Date();
  const key = dayKey(d);
  const left = Math.round((Date.parse(key) - Date.parse(dayKey(now))) / 86400000);
  const late = d < now;
  const note = late ? "Đã quá hạn" : left === 0 ? `Hạn hôm nay, ${hhmm(d)}` : left === 1 ? `Hạn ngày mai, ${hhmm(d)}` : `Còn ${left} ngày`;
  return { day: WEEKDAY[new Date(key).getUTCDay()], date: ddmm(d), note, urgent: late || left <= 1 };
}

/** Em chưa từng có bài đặt hạn thì chưa hiện chuỗi */
const hasFlame = (s: SessionStreak | null): s is SessionStreak => !!s && (s.count > 0 || s.total > 0 || s.lost > 0);

/** wide: khung trải hết chiều ngang, hai bài đứng cạnh nhau trên màn rộng */
function Tasks({ todo, todoTotal, streak, userId, wide }: { wide: boolean; todo: HomeTodoItem[]; todoTotal: number; streak: SessionStreak | null; userId?: string }) {
  const flame = hasFlame(streak);
  return (
    <section id="bai-can-lam" data-testid="student-tasks" className={cn(card, flame && "grid gap-4 md:grid-cols-[216px_minmax(0,1fr)] md:gap-6")}>
      {hasFlame(streak) && <Streak streak={streak} userId={userId} reviveHref={todo[0] && `/watch/${todo[0].lessonId}`} />}
      <div className="flex min-w-0 flex-col">
      <h2 className={h2}>Bài về nhà</h2>

      {todo.length === 0 ? (
        <p className={cn("mt-2.5 flex min-h-[76px] flex-1 items-center gap-3.5 rounded-2xl bg-[#E9F7F2] p-2.5 pr-4 text-[15.5px] font-bold text-[#1F5F55]", flame && "md:flex-col md:justify-center md:p-5 md:text-center md:text-[17px]")}>
          <span aria-hidden className="flex h-[54px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-[#2F9D92] text-white shadow-[0_2px_0_#1F7F78]"><Check className="h-7 w-7" strokeWidth={3.2} /></span>
          {todoTotal > 0 ? "Không có bài mới cần nộp. Bài cũ chưa làm vẫn ở trong khoá học." : "Không có bài nào đang chờ em."}
        </p>
      ) : (
        <ul className={cn("mt-2.5 grid flex-1 auto-rows-fr gap-2.5", wide && todo.length > 1 && "2xl:grid-cols-2 2xl:gap-4")}>
          {todo.map((t) => {
            const due = dueInfo(t.dueDate);
            return (
              <li key={t.lessonId} className="min-w-0">
                <Link href={`/watch/${t.lessonId}`} data-sound="click" className={cn("group flex h-full min-h-[76px] items-center gap-3.5 rounded-2xl bg-[#F6F3FF] py-2.5 pl-2.5 pr-3.5 transition-colors hover:bg-[#ECE6FF]", focus)}>
                  <span aria-hidden className="w-[52px] shrink-0 self-center overflow-hidden rounded-xl bg-white text-center shadow-[0_2px_0_#DCD5F6]">
                    <span className={cn("block text-[12px] font-bold leading-[20px] text-white", due.urgent ? "bg-[#C8402A]" : "bg-[#324FD6]")}>{due.date ? due.day : "Hạn"}</span>
                    <span className="block text-[19px] font-extrabold leading-[34px] tabular-nums">{due.date ? Number(due.date.slice(0, 2)) : "–"}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-[15.5px] font-bold leading-[1.4] [overflow-wrap:anywhere] group-hover:text-[#2338A9]", flame && todo.length === 1 && "md:text-[19px]")}>{solid(t.title)}</span>
                    <span className={cn("block text-[13px] text-[#5B678F]", due.urgent && "text-[#B22F2A]")}>{due.date && <span className="sr-only">{due.day} {due.date}. </span>}{due.note}</span>
                  </span>
                  <span className={more}><span className="max-sm:sr-only">Làm bài</span> <ChevronRight className="h-4 w-4" aria-hidden /></span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      </div>
    </section>
  );
}

/** Khoá học, sổ lỗi, điểm: các ô bằng nhau, ô nào cũng mở đầu bằng tranh */
function Library({ courses, nextLessons, redo, grade, recent }: { recent: ReactNode; courses: HomeCourse[]; nextLessons: StudentHomeProps["nextLessons"]; redo: HomeBook | null; grade: number | null }) {
  const cells = Math.max(1, courses.length) + (redo ? 1 : 0) + (recent ? 1 : 0);
  return (
    <section id="lo-trinh" aria-label="Khóa học và sổ lỗi" className={cn(grid, "scroll-mt-24", cells > 1 && "md:grid-cols-2", (cells === 3 || cells > 4) && "xl:grid-cols-3", cells === 3 && "md:max-xl:[&>:last-child]:col-span-2")}>
      {courses.map((c) => <CourseBox key={c.id} course={c} next={nextLessons[c.id]} pair={courses.length > 1} />)}
      {courses.length === 0 && (
        <div className={cn("flex min-w-0 flex-col overflow-hidden rounded-[22px] bg-white", edge)}>
          <span aria-hidden className="h-[176px] bg-[url(/covers/lop-10.webp)] bg-cover bg-[position:62%_38%]" />
          <div className="flex-1 px-5 pb-5 pt-4">
            <h2 className={h2}>Khoá học của em</h2>
            <p className="mt-0.5 text-sm text-[#46527C]">Em chưa có khoá học nào. Nhắn thầy để được xếp lớp nhé.</p>
          </div>
        </div>
      )}
      {redo && <Book book={redo} grade={grade} />}
      {recent}
    </section>
  );
}

function CourseBox({ course, next, pair }: { course: HomeCourse; next?: { id: string; title: string }; pair: boolean }) {
  const group = getCourseGroup(course);
  const advanced = course.level === "ADVANCED";
  const art = groupArt(group, advanced) ?? course.thumbnail;
  const cover = groupCover(group, advanced);
  const lessons = course.chapters?.reduce((n, ch) => n + (ch.lessons?.length ?? 0), 0) ?? 0;
  const pct = Math.min(100, Math.max(0, course.progress ?? 0));
  return (
    <Link href={next ? `/watch/${next.id}` : `/courses/${course.id}`} data-testid="home-course" data-sound="click" className={cn("group flex min-w-0 flex-col overflow-hidden rounded-[22px] bg-white transition-colors hover:border-[#B3A5EE]", edge, focus)}>
      <span className="relative block h-[176px] w-full bg-cover bg-[position:62%_38%]" style={{ backgroundColor: cover.bg, backgroundImage: art ? `url("${art}")` : undefined }}>
        {groupArt(group, advanced) && (
          <span className="absolute bottom-3 left-5 flex flex-wrap items-center gap-2 text-[25px] font-extrabold leading-none text-white">
            {group === "thi" ? groupLabel(group) : `Toán ${group}`}
            {advanced && <span className="rounded-full bg-[#FFE7A3] px-2 py-1 text-xs text-[#5C3B00]">Nâng cao</span>}
          </span>
        )}
      </span>
      <span className="flex flex-1 flex-col px-5 pb-4 pt-4">
        <span className={cn("text-balance text-[17px] font-extrabold leading-[1.35] [overflow-wrap:anywhere]", pair && "md:min-h-[2.7em]")}>{course.title}</span>
        <span className="mb-1 mt-auto block pt-2.5">
          <span className="block h-[9px] overflow-hidden rounded-full bg-[#E4EBFD]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Tiến độ khóa học">
            <span className="block h-full rounded-full bg-[#324FD6]" style={{ width: `${pct}%` }} />
          </span>
        </span>
        <span className="text-[13px] text-[#5B678F]">{pct}%, khóa có {lessons} bài</span>
        <span className="mt-2 flex items-center justify-between gap-3 text-sm">
          <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{next?.title}</span>
          <span className={cn(btn, "shrink-0 gap-1 bg-[#324FD6] pr-3 text-white group-hover:bg-[#2338A9]")}>{pct > 0 ? "Học tiếp" : "Vào học"} <ChevronRight className="h-4 w-4" aria-hidden /></span>
        </span>
      </span>
    </Link>
  );
}

/** Góc kệ sổ lỗi: cả khung bấm được, rê chuột thì sổ nhô lên */
function Book({ book, grade }: { book: HomeBook; grade: number | null }) {
  return (
    <section data-testid="book-card" data-sound="paper" className="group @container relative isolate flex min-h-[270px] min-w-0 flex-col overflow-hidden rounded-[22px] border-2 border-b-[5px] border-[#EBC583] bg-[linear-gradient(#FFF1D6,#FFE3B4)] transition-colors hover:border-[#D79A45]">
      <div aria-hidden className="relative h-[176px] shrink-0 overflow-hidden border-b-[9px] border-[#B9742F] shadow-[0_6px_0_-1px_rgba(142,85,34,.18)]">
        <span className="absolute inset-x-0 top-0 h-7 bg-[url(/so-loi/ke/den-day.svg)] bg-[length:230px_auto] bg-repeat-x" />
        <span className="absolute inset-x-2 bottom-0"><BookShelf grade={grade} /></span>
      </div>
      <div className="flex flex-1 flex-col px-5 pb-4 pt-4">
        <h2 className="text-[19px] font-extrabold tracking-[-0.01em] text-[#5A3210]">
          <Link href={BOOK_PATH} prefetch={false} data-testid="book-link" className="after:absolute after:inset-0 after:rounded-[22px] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-[#B9742F]">Sổ lỗi của em</Link>
        </h2>
        <p className="mt-0.5 text-sm text-[#7A4B12]">
          {book.total === 0 ? "Câu em lưu khi chữa bài sẽ lên kệ này." : book.fixed > 0 ? `Bảy ngày qua em gỡ được ${book.fixed} câu.` : book.due > 0 ? "" : "Mở ra xem lại câu em đã ghi."}
        </p>
        <div className="mt-auto pt-3">
          {book.due > 0 ? (
            <Link href={BOOK_PATH} prefetch={false} data-testid="redo-card" className={cn(btn, "relative z-10 border-2 border-[#D79A45] bg-[#FFF8E8] text-[#8A3B0E] hover:bg-white")}>Thử lại 1 câu cũ</Link>
          ) : (
            <span aria-hidden className={cn(btn, "border-2 border-[#D79A45] bg-[#FFF8E8] text-[#8A3B0E] group-hover:bg-white")}>Mở sổ</span>
          )}
        </div>
      </div>
    </section>
  );
}

/** big: đứng cạnh hai bài về nhà nên cao, số xếp dọc cho đầy ô */
function Countdown({ big }: { big: boolean }) {
  const { days, isFinished } = useCountdown(EXAM_DATE);
  if (isFinished) return null;
  return (
    <section data-testid="exam-countdown" className={cn("flex items-center justify-between gap-3 rounded-[22px] border-2 border-b-[5px] border-[#0A1244] bg-[linear-gradient(120deg,#2A2C78,#4C3F9C)] px-6 py-4 text-white", big && "xl:flex-col xl:justify-center xl:gap-1 xl:text-center")}>
      <p className="text-sm text-[#D3DCFF]">Kỳ thi THPT<span className={cn("block", big && "xl:inline")}> 11/06/2027</span></p>
      <p>còn <b className={cn("text-[34px] font-extrabold leading-none tracking-[-0.03em] tabular-nums text-[#FFE3A0]", big && "xl:text-[64px]")}><span suppressHydrationWarning>{days}</span></b> ngày</p>
    </section>
  );
}

const Coin = () => <span aria-hidden className="inline-block h-[13px] w-[13px] shrink-0 rounded-full border-2 border-[#D9930B] bg-[#F7B928]" />;

/** Quà vẽ chung một nét, chọn theo tên món (public/shop-art/mon). Không dùng ảnh chụp ở đây để tủ kính khỏi lẫn lộn, ảnh thật xem trong tiệm */
const GIFT_ART: [RegExp, string][] = [
  [/bút|chì|tẩy|thước/i, "but"],
  [/trà|sữa|nước|cà ?phê/i, "tra-sua"],
  [/kẹo|bánh|snack|sô ?cô ?la/i, "keo"],
  [/decal|sticker|nhãn dán|hình dán/i, "nhan-dan"],
  [/squ[iy]s|cầu|bóng|trứng/i, "bong"],
  [/gấu|thú|bông|móc kh[oó]/i, "gau"],
  [/vé|thẻ|pass|voucher|miễn/i, "the"],
  [/vở|sách|sổ/i, "vo"],
];
const BOXES = ["qua", "qua-2", "qua-3"];
/** Ba món cho tủ kính, không món nào trùng hình món nào; thiếu hình khác nhau thì món còn lại để trong hộp quà */
function pickGifts<T extends { title: string }>(all: T[]) {
  const out: { gift: T; art: string }[] = [];
  const add = (gift: T, art?: string) => {
    if (out.length < 3 && art && !out.some((x) => x.art === art || x.gift === gift)) out.push({ gift, art });
  };
  const box = () => BOXES.find((b) => !out.some((x) => x.art === b));
  for (const g of all) add(g, GIFT_ART.find(([re]) => re.test(g.title))?.[1] ?? box());
  for (const g of all) add(g, box());
  return out;
}

/** Cửa tiệm đứng trên con phố của tranh đầu trang (tiem-qua.svg, 332x246, đáy là mép vỉa hè): cả khối bấm được, rê chuột thì cửa mở và quà nhún */
function Shop({ points }: { points: PointsCardData }) {
  const { goal, balance, shop } = points;
  const items = pickGifts([...(goal ? [{ ...goal, id: "goal" }] : []), ...shop]);
  return (
    <section data-testid="hero-shop" data-sound="bell" className={cn("group relative isolate mx-auto mt-7 h-[306px] w-[316px] md:absolute md:bottom-0 md:right-[72px] md:mt-0", shopFx.shop)}>
      <span aria-hidden className={shopFx.glow} />
      <div className={cn(shopFx.house, "h-[246px] pt-4")}>
        <span aria-hidden className={shopFx.front} />
        <span aria-hidden className={shopFx.bulbs} />
        {[[14, 66], [288, 34], [262, 4], [40, 18]].map(([left, top], i) => <span key={left} aria-hidden className={shopFx.spark} style={{ left, top, transitionDelay: `${i * 70}ms` }} />)}
        <h2 className="relative text-center text-[21px] font-extrabold leading-[38px] tracking-[-0.01em] text-[#FFE9B0]">
          <Link href="/rewards" prefetch={false} className="focus-visible:outline-none focus-visible:underline">Tiệm quà</Link>
        </h2>
        <ul className="absolute left-1/2 top-[148px] -ml-[122px] flex w-[176px] justify-center gap-1">
          {items.map(({ gift: r, art }, i) => (
            <li key={r.id} className="relative w-14 text-center">
              <span className="block h-[56px] bg-contain bg-bottom bg-no-repeat transition-transform duration-300 group-hover:-translate-y-1.5" style={{ backgroundImage: `url(/shop-art/mon/${art}.svg)`, transitionDelay: `${i * 60}ms` }} />
              {r.id === "goal" && <Heart aria-hidden className="absolute -right-0.5 -top-2 h-[19px] w-[19px] fill-[#F0527F] text-white" strokeWidth={2.4} />}
              <span className="sr-only">{r.id === "goal" && "Quà em mong muốn: "}{r.title}, {xuText(r.price)} xu{r.price <= balance && ", em đủ xu đổi"}</span>
              <span aria-hidden className={cn("mx-auto mt-[17px] block w-fit whitespace-nowrap rounded-[5px] px-1 font-extrabold leading-[18px] tabular-nums", r.price <= balance ? "bg-[#FFCE57] text-[#5A2A00]" : "bg-[#FFF6E6] text-[#7A2F2A]", r.price >= 100000 ? "text-[12px]" : "text-[12px]")}>{xuText(r.price)}</span>
            </li>
          ))}
        </ul>
        <span aria-hidden className={shopFx.doorway}>
          <span className={cn(shopFx.door, "block rounded-t-[25px] bg-[#1F8A80]")}>
            <span className="absolute inset-x-[7px] top-[8px] block h-[62px] rounded-b-[4px] rounded-t-[18px] bg-[linear-gradient(120deg,#FFE7AE_46%,#FFF6DC_46%,#FFF6DC_62%,#FFE7AE_62%)]" />
            <span className="absolute inset-x-[7px] bottom-[9px] block h-[32px] rounded-[4px] bg-[#176F67]" />
            <span className="absolute right-[5px] top-[76px] block h-3 w-[5px] rounded-full bg-[#FFC95C]" />
          </span>
          <span className={shopFx.inside}><ShopDog fx={shopFx} /></span>
        </span>
        <LuckySays className={shopFx.says} />
      </div>
      <div className="flex justify-center pt-[9px]">
        {/* Có quà mong muốn thì viên xu thành thanh tiến độ tới món đó */}
        <p className="relative isolate flex h-[36px] items-center gap-2 overflow-hidden rounded-full bg-[#2A2F7A] px-4 text-[19px] font-extrabold leading-none tabular-nums text-[#FFE9B0]">
          {goal && <span aria-hidden className="absolute inset-y-0 left-0 -z-10 bg-[#8A3F86]" style={{ width: `${Math.min(100, (balance / goal.price) * 100)}%` }} />}
          <Coin /><span>{xuText(balance)}{goal && <span className="text-[14px] font-bold"> / {xuText(goal.price)}</span>} <span className="text-[14px] font-bold">xu</span></span>
        </p>
      </div>
      <Link href="/rewards" prefetch={false} tabIndex={-1} aria-hidden className="absolute inset-0 z-10 [-webkit-tap-highlight-color:transparent]" />
    </section>
  );
}

/** Điểm gần đây: tranh cột, bài mới nhất bên phải và sáng nhất; dưới là bài mới nhất */
function Recent({ rows }: { rows: HomeRecentResult[] }) {
  const bars = [...rows].reverse();
  const last = rows[0];
  return (
    <section data-testid="home-recent" className={cn("flex min-w-0 flex-col overflow-hidden rounded-[22px] border-2 border-b-[5px] border-[#A9D9CC] bg-white")}>
      <ol className="flex h-[176px] shrink-0 items-end justify-center gap-2.5 bg-[linear-gradient(#ffffff99_0_0),linear-gradient(#ffffff99_0_0),linear-gradient(#D9F3EC,#BCE6DA)] bg-[length:100%_2px,100%_2px,auto] bg-[position:0_52px,0_107px,0_0] bg-no-repeat px-5">
        {bars.map((r, i) => (
          <li key={r.attemptId} className="min-w-0 max-w-[52px] flex-1">
            <Link href={`/watch/${r.lessonId}/results/${r.attemptId}`} prefetch={false} title={r.title} className={cn("group flex h-[176px] flex-col justify-end text-center", focus)}>
              <span className={cn("text-[15px] font-extrabold leading-6 tabular-nums text-[#1F5F55]", i === bars.length - 1 && r.score !== null && "text-[22px] leading-8 text-[#134A41]")}>{scoreText(r.score)}</span>
              <span className={cn("block rounded-t-[10px] transition-transform group-hover:-translate-y-1 group-hover:shadow-[0_4px_0_0_currentColor]", r.score === null ? "border-2 border-b-0 border-dashed border-[#2F9D92] text-transparent" : i === bars.length - 1 ? "bg-[#FFC24B] text-[#FFC24B]" : "bg-[#2F9D92] text-[#2F9D92]")} style={{ height: r.score === null ? 44 : 14 + r.score * 11 }} />
              <span className="sr-only">{r.title}</span>
            </Link>
          </li>
        ))}
      </ol>
      <div className="flex flex-1 flex-col px-5 pb-4 pt-4">
        <h2 className={h2}>Điểm gần đây</h2>
        <p className="mt-0.5 text-sm text-[#46527C] [overflow-wrap:anywhere]">{solid(last.title)}</p>
        <p className="mt-auto pt-2 text-[13px] text-[#5B678F]">{last.score === null ? "Đang chờ chấm" : `Nộp ${ddmm(new Date(last.completedAt))}`}</p>
      </div>
    </section>
  );
}
const scoreText = (n: number | null) => (n === null ? "Chờ" : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }));
