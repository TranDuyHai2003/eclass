"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { upsertTest } from "@/actions/test";
import type { ClassDeadline } from "../../_components/ClassDeadlinesClient";
import UnifiedTestBuilder from "@/components/teacher/test-builder/UnifiedTestBuilder";

interface TestBuilderClientProps {
  lesson: any;
  initialTest: any;
  classDeadlines: ClassDeadline[];
}

export default function TestBuilderClient({
  lesson,
  initialTest,
  classDeadlines,
}: TestBuilderClientProps) {
  const router = useRouter();

  return (
    <UnifiedTestBuilder
      initialTest={initialTest}
      classDeadlines={classDeadlines}
      title={lesson.title}
      subtitle="Trình tạo Bài Quiz bài giảng"
      onBack={() => router.back()}
      previewHref={`/watch/${lesson.id}/quiz`}
      analyticsHref={`/teacher/tests/${lesson.id}/analytics`}
      showDelete
      onDelete={async () => {
        if (!initialTest?.id) {
          toast.error("Chưa có bài kiểm tra để xóa");
          return;
        }
        const res = await fetch(`/api/tests/${initialTest.id}`, { method: "DELETE" });
        if (!res.ok) throw new Error("Xóa bài kiểm tra thất bại");
        toast.success("Đã xóa bài kiểm tra");
        router.push("/teacher/tests");
      }}
      onSave={async (data) => {
        const resTest = await upsertTest(lesson.id, {
          title: data.title,
          pdfUrl: data.pdfUrl,
          duration: data.duration,
          showAnswers: data.showAnswers,
          type: data.type,
          explanation: data.explanation,
          solutionVideos: data.solutionVideos,
          videoUrl: data.solutionVideos?.[0]?.url || "",
          audioUrl: data.audioUrl,
          dueDate: data.dueDate,
        }, data.classDeadlines);
        if (!resTest.success) throw new Error(("error" in resTest && resTest.error) || "Lỗi khi lưu thông tin chung");
        return { success: true, testId: resTest.test!.id };
      }}
    />
  );
}
