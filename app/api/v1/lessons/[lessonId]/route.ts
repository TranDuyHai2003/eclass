import { handleApi, readJson, refreshCourse } from "@/lib/lesson-api-route";
import { deleteLesson, updateLesson } from "@/lib/lesson-api";

export async function PATCH(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return handleApi(req, async (ctx) => {
    const { lesson, courseId } = await updateLesson(ctx, lessonId, await readJson(req));
    refreshCourse(courseId);
    return { lesson };
  });
}

/** Chỉ mã admin (chủ web): xoá bài. Có bài nộp / lượt làm đề / tiến độ của học sinh → cần ?force=1 */
export async function DELETE(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  const force = new URL(req.url).searchParams.get("force") === "1";
  return handleApi(req, async (ctx) => {
    const { deleted, courseId } = await deleteLesson(ctx, lessonId, force);
    refreshCourse(courseId);
    return { deleted };
  });
}
