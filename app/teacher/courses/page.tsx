import { getCourses } from "@/actions/course"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import Link from "next/link"
import CreateCourseButton from "@/components/teacher/CreateCourseButton"
import AnalyticsButton from "@/components/teacher/AnalyticsButton"
import { CourseClassSelector } from "@/components/teacher/CourseClassSelector"
import { getClasses } from "@/actions/class"
import { ChevronRight } from "lucide-react"
import { SortSelect } from "@/components/ui/SortSelect"
import Image from "next/image";
import { canOptimizeImage } from "@/lib/image-hosts";
import { getCourseGroup, groupArt, groupCover } from "@/lib/course-grade";

type TeacherCourse = {
    id: string
    title: string
    thumbnail: string | null
    classes?: { id: string; name: string }[]
    chapters?: {
        lessons?: unknown[]
    }[]
}

export default async function TeacherCoursesPage({ searchParams }: { searchParams: Promise<{ sort?: "desc" | "asc" | "default" }> }) {
    const session = await auth();
    if (!session?.user?.id) return redirect("/login");

    const isAdminOrTeacher = session.user.role === "ADMIN" || session.user.role === "TEACHER";
    
    const params = await searchParams;
    const sortOrder = params.sort === "asc" ? "asc" : (params.sort === "desc" ? "desc" : "default");
    const courses = (await getCourses({
      ...(isAdminOrTeacher ? {} : { userId: session.user.id }),
      sort: sortOrder
    })) as unknown as TeacherCourse[]
    
    const classes = await getClasses();

    return (
        <div className="space-y-10">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                <div className="space-y-1">
                    <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">Khóa học của tôi</h1>
                    <p className="text-slate-500 font-medium">Quản lý nội dung bài giảng và lộ trình học tập của bạn.</p>
                </div>
                <div className="flex items-center gap-3">
                    <SortSelect />
                    <CreateCourseButton />
                </div>
            </div>

            {/* Course Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
                    {courses.length === 0 ? (
                        <div className="col-span-full text-center py-32 bg-white rounded-3xl border-2 border-dashed border-slate-100 flex flex-col items-center justify-center space-y-6">
                            <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center text-4xl">
                                📚
                            </div>
                            <div className="space-y-1 text-center px-6">
                                <p className="text-slate-900 text-xl font-extrabold">Chưa có khóa học nào</p>
                                <p className="text-slate-400 font-medium">Hãy tạo khóa học đầu tiên để bắt đầu hành trình giảng dạy.</p>
                            </div>
                        </div>
                    ) : (
                        courses.map((course) => (
                            <div 
                                key={course.id} 
                                className="group bg-white rounded-3xl overflow-hidden border border-slate-100 shadow-sm hover:shadow-2xl hover:shadow-blue-500/5 transition-all duration-500 flex flex-col h-full relative"
                            >
                                <Link href={`/teacher/courses/${course.id}`} className="absolute inset-0 z-0" aria-label={`Xem chi tiết khóa học ${course.title}`} />
                                
                                {/* Thumbnail */}
                                <div className="aspect-[16/10] relative bg-slate-50 overflow-hidden shrink-0 pointer-events-none">
                                    {course.thumbnail ? (
                                        <Image
                                            src={course.thumbnail}
                                            alt={course.title}
                                            fill
                                            unoptimized={!canOptimizeImage(course.thumbnail)}
                                            sizes="(min-width: 1280px) 25vw, (min-width: 768px) 45vw, 92vw"
                                            className="object-cover group-hover:scale-110 transition-transform duration-1000 ease-out"
                                        />
                                    ) : (
                                        <CourseCover course={course} />
                                    )}
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                                </div>

                                <div className="p-6 flex-1 flex flex-col space-y-4 pointer-events-none">
                                    <h3 className="font-extrabold text-slate-900 text-lg leading-tight group-hover:text-blue-600 transition-colors line-clamp-2 tracking-tight">
                                        {course.title}
                                    </h3>
                                    
                                    <div className="mt-auto pt-4 border-t border-slate-50 flex flex-wrap items-center justify-between gap-y-3">
                                        <div className="flex items-center gap-3 sm:gap-4">
                                            <div className="flex flex-col">
                                                <span className="text-xs font-semibold text-slate-400 leading-none">Cấu trúc</span>
                                                <div className="flex items-center gap-3 mt-1.5">
                                                    <span className="flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-slate-700">
                                                        <span className="w-1 h-1 bg-blue-600 rounded-full" />
                                                        {course.chapters?.length ?? 0} Chương
                                                    </span>
                                                    <span className="flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-slate-700">
                                                        <span className="w-1 h-1 bg-blue-600 rounded-full" />
                                                        {course.chapters?.reduce((acc, ch) => acc + (ch.lessons?.length ?? 0), 0) ?? 0} Bài
                                                    </span>
                                                </div>
                                            </div>
                                            
                                            <div className="h-6 w-px bg-slate-200" />
                                            
                                            <div className="flex flex-col">
                                                <span className="text-xs font-semibold text-slate-400 leading-none mb-1.5">Lớp học</span>
                                                <div className="pointer-events-auto relative z-10">
                                                    <CourseClassSelector courseId={course.id} currentClassIds={course.classes?.map((c: any) => c.id)} classes={classes} />
                                                </div>
                                            </div>
                                        </div>
                                        
                                        <div className="ml-auto flex items-center gap-2 pointer-events-auto relative z-10">
                                            <AnalyticsButton href={`/teacher/courses/${course.id}/analytics`} />
                                            <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center group-hover:bg-blue-600 transition-colors shadow-lg">
                                                <ChevronRight className="w-4 h-4" />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
    )
}

/** Khóa chưa có ảnh: dùng đúng tranh bìa theo khối mà học sinh đang thấy */
function CourseCover({ course }: { course: TeacherCourse }) {
    const group = getCourseGroup(course as any);
    const advanced = (course as any).level === "ADVANCED";
    const art = groupArt(group, advanced), cover = groupCover(group, advanced);
    return (
        <div className="flex h-full w-full items-center justify-center" style={{ background: cover.bg }}>
            {art ? <Image src={art} alt="" fill unoptimized sizes="(min-width: 1280px) 25vw, 92vw" className="object-cover object-[center_35%]" />
                : <span className="text-4xl font-extrabold" style={{ color: cover.fg }}>{cover.big}</span>}
        </div>
    );
}
