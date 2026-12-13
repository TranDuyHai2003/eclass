import { revalidatePath } from "next/cache";
import { handleApi, readJson } from "@/lib/lesson-api-route";
import { getSolutionMarks, saveSolutionMarks } from "@/lib/lesson-api";

export const dynamic = "force-dynamic";

/** Mốc lời giải đang lưu + danh sách câu theo thứ tự (id, number) */
export async function GET(req: Request, { params }: { params: Promise<{ testId: string }> }) {
  const { testId } = await params;
  return handleApi(req, (ctx) => getSolutionMarks(ctx, testId));
}

/** Lưu mốc lời giải như nút Lưu ở /teacher/tests/solutions/{testId} → { success, count, skipped } */
export async function PUT(req: Request, { params }: { params: Promise<{ testId: string }> }) {
  const { testId } = await params;
  return handleApi(req, async (ctx) => {
    const { lessonId, ...res } = await saveSolutionMarks(ctx, testId, await readJson(req));
    revalidatePath(`/teacher/tests/solutions/${testId}`);
    if (lessonId) revalidatePath(`/watch/${lessonId}`);
    return res;
  });
}
