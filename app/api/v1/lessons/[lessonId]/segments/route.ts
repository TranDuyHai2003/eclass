import { revalidatePath } from "next/cache";
import { handleApi, readJson } from "@/lib/lesson-api-route";
import { deleteSegments, listSegments, replaceSegments } from "@/lib/segment-api";

export const dynamic = "force-dynamic";

/** Các phân đoạn video của bài (cả bài giảng lẫn chữa BTVN) + câu đã nối */
export async function GET(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return handleApi(req, (ctx) => listSegments(ctx, lessonId));
}

/** Thay toàn bộ đoạn của một nguồn: { videoSource: "LECTURE" | "HOMEWORK", segments: [ … ] } */
export async function PUT(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return handleApi(req, async (ctx) => {
    const { courseId, ...res } = await replaceSegments(ctx, lessonId, await readJson(req));
    void courseId;
    revalidatePath(`/watch/${lessonId}`);
    return res;
  });
}

/** Xoá đoạn của một nguồn: ?videoSource=LECTURE|HOMEWORK */
export async function DELETE(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return handleApi(req, async (ctx) => {
    const { courseId, ...res } = await deleteSegments(ctx, lessonId, new URL(req.url).searchParams.get("videoSource"));
    void courseId;
    revalidatePath(`/watch/${lessonId}`);
    return res;
  });
}
