import { auth } from "@/auth"
import { redirect, notFound } from "next/navigation"
import { getCourseById } from "@/actions/course"
import { CourseBuilder } from "@/components/teacher/course-builder/CourseBuilder"
import { ArrowLeft, BarChart3 } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"

type Props = {
    params: Promise<{ courseId: string }>
}

export default async function TeacherCourseEditPage({ params }: Props) {
    const session = await auth()
    if (!session || (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")) {
        redirect("/login")
    }

    const { courseId } = await params
    const course = await getCourseById(courseId)

    if (!course) {
        return notFound()
    }

    return (
        <div className="pb-10">
             <div className="w-full max-w-5xl">
                  {/* Header & Back Button */}
                  <div className="mb-6 flex flex-col gap-2">
                      <Button variant="ghost" asChild className="w-fit rounded-xl px-2 text-slate-500 hover:text-slate-900">
                          <Link href="/teacher/courses">
                              <ArrowLeft className="w-4 h-4 mr-2" />
                              Quay lại danh sách
                          </Link>
                      </Button>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                              <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Quản lý khóa học</h1>
                              <p className="text-sm text-slate-500">Thiết lập chương trình và nội dung bài giảng.</p>
                          </div>
                          <Button asChild className="px-5">
                              <Link href={`/teacher/courses/${courseId}/analytics`}>
                                  <BarChart3 className="w-4 h-4 mr-2" />
                                  Thống kê điểm & Tiến độ
                              </Link>
                          </Button>
                      </div>
                  </div>

                  {/* MAIN COURSE BUILDER */}
                  <CourseBuilder course={course} />
             </div>
        </div>
    )
}
