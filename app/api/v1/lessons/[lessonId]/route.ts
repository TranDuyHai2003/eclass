import { handleApi, readJson, refreshCourse } from "@/lib/lesson-api-route";
import { updateLesson } from "@/lib/lesson-api";

export async function PATCH(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return handleApi(req, async (ctx) => {
    const { lesson, courseId } = await updateLesson(ctx, lessonId, await readJson(req));
    refreshCourse(courseId);
    return { lesson };
  });
}
