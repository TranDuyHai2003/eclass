import { revalidatePath } from "next/cache";
import { handleApi, readJson } from "@/lib/lesson-api-route";
import { getTestVideoMap, replaceTestVideoMap } from "@/lib/segment-api";

export const dynamic = "force-dynamic";

/** Câu trong đề của bài ↔ đoạn video */
export async function GET(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return handleApi(req, (ctx) => getTestVideoMap(ctx, lessonId));
}

/** Thay toàn bộ map: { map: [ { question | questionId | section+index, segmentId | videoSource+segmentIndex, note? } ] } */
export async function PUT(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return handleApi(req, async (ctx) => {
    const { courseId, ...res } = await replaceTestVideoMap(ctx, lessonId, await readJson(req));
    void courseId;
    revalidatePath(`/watch/${lessonId}`);
    return res;
  });
}
