import { handleApi, readJson, refreshCourse } from "@/lib/lesson-api-route";
import { createChapter } from "@/lib/lesson-api";

export function POST(req: Request) {
  return handleApi(
    req,
    async (ctx) => {
      const chapter = await createChapter(ctx, await readJson(req));
      refreshCourse(chapter.courseId);
      return { chapter };
    },
    201,
  );
}
