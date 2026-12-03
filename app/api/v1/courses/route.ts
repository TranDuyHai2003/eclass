import { handleApi } from "@/lib/lesson-api-route";
import { listCourses } from "@/lib/lesson-api";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handleApi(req, async (ctx) => ({ courses: await listCourses(ctx) }));
}
