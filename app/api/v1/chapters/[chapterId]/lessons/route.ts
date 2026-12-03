import { handleApi } from "@/lib/lesson-api-route";
import { listLessons } from "@/lib/lesson-api";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ chapterId: string }> }) {
  const { chapterId } = await params;
  return handleApi(req, async (ctx) => ({ lessons: await listLessons(ctx, chapterId) }));
}
