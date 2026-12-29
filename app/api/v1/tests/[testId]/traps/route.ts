import { handleApi, readJson } from "@/lib/lesson-api-route";
import { getTraps, saveTraps } from "@/lib/lesson-api";

export const dynamic = "force-dynamic";

/** Mức của câu, lỗi ứng với từng đáp án bẫy, và danh mục mã lỗi để soạn */
export async function GET(req: Request, { params }: { params: Promise<{ testId: string }> }) {
  const { testId } = await params;
  return handleApi(req, (ctx) => getTraps(ctx, testId));
}

/** Ghi bảng bẫy: { questions: [{ number, answer, level?, traps? }] }. Không đụng đáp án, không chấm lại */
export async function PUT(req: Request, { params }: { params: Promise<{ testId: string }> }) {
  const { testId } = await params;
  return handleApi(req, async (ctx) => saveTraps(ctx, testId, await readJson(req)));
}
