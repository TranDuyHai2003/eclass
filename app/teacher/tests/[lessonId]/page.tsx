import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import { suggestDeadlines } from "@/lib/auto-deadline";
import TestBuilderClient from "./_components/TestBuilderClient";

export default async function TestBuilderPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const session = await auth();

  if (!session?.user || (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")) {
    return redirect("/login");
  }

  const { lessonId } = await params;

  // 1. Verify lesson and ownership
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      chapter: {
        include: {
          course: { include: { classes: { select: { id: true, name: true }, orderBy: { name: "asc" } } } },
        },
      },
      test: {
        include: {
          deadlines: { select: { classId: true, dueDate: true } },
          sections: {
            include: {
              questions: {
                include: { subQuestions: { orderBy: { position: "asc" } } },
                orderBy: { position: "asc" },
              },
            },
            orderBy: { position: "asc" },
          },
        },
      },
    },
  });

  if (!lesson) return notFound();

  // Basic ownership check - Allow admins and all teachers
  if (lesson.chapter.course.userId !== session.user.id && session.user.role !== "ADMIN" && session.user.role !== "TEACHER") {
    return redirect("/");
  }

  // Đề mới: điền sẵn hạn từng lớp theo lịch học; đề đã có: hiện đúng hạn đang lưu
  const auto = lesson.test ? [] : await suggestDeadlines(lessonId);
  const classDeadlines = lesson.chapter.course.classes.map((c) => ({
    classId: c.id,
    className: c.name,
    dueDate: (lesson.test?.deadlines ?? auto).find((d) => d.classId === c.id)?.dueDate.toISOString() ?? null,
  }));

  return (
    <div className="h-dvh flex flex-col overflow-hidden bg-white relative">
      {/* Hide Global Header on Test Builder Page */}
      <style dangerouslySetInnerHTML={{ __html: `
        header { display: none !important; }
      `}} />
      <TestBuilderClient 
        lesson={lesson} 
        initialTest={lesson.test} 
        classDeadlines={classDeadlines}
      />
    </div>
  );
}
