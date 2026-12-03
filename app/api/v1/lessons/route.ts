import { handleApi, readJson, refreshCourse } from "@/lib/lesson-api-route";
import { createLesson } from "@/lib/lesson-api";

export function POST(req: Request) {
  return handleApi(
    req,
    async (ctx) => {
      const { lesson, courseId } = await createLesson(ctx, await readJson(req));
      refreshCourse(courseId);
      return { lesson, url: `/watch/${lesson.id}` };
    },
    201,
  );
}
