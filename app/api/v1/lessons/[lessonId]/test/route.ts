import { handleApi, readJson, refreshCourse } from "@/lib/lesson-api-route";
import { getLessonTest, upsertLessonTest } from "@/lib/lesson-api";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

/** Đề kiểm tra / BTVN online của bài học (thông tin + ma trận đáp án) */
export async function GET(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return handleApi(req, async (ctx) => getLessonTest(ctx, lessonId));
}

/** Tạo / sửa đề: { pdfUrl, title?, duration?, type?, showAnswers?, explanation?, dueDate?, sections? } */
export async function PUT(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return handleApi(req, async (ctx) => {
    const { courseId, ...res } = await upsertLessonTest(ctx, lessonId, await readJson(req));
    refreshCourse(courseId);
    revalidatePath(`/watch/${lessonId}`);
    revalidatePath(`/teacher/tests/${lessonId}`);
    return res;
  });
}
