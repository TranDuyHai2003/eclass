import { revalidatePath } from "next/cache";
import { handleApi, readJson, refreshCourse } from "@/lib/lesson-api-route";
import { addAttachment, listAttachments } from "@/lib/lesson-api";

export const dynamic = "force-dynamic";

/** Tài liệu đính kèm của bài (tab "Tài liệu đính kèm") */
export async function GET(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return handleApi(req, (ctx) => listAttachments(ctx, lessonId));
}

/** Gắn file: { name, url, type? } — url lấy từ PUT /api/v1/files; cùng url đã gắn → trả bản cũ, created: false */
export async function POST(req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return handleApi(req, async (ctx) => {
    const { courseId, ...r } = await addAttachment(ctx, lessonId, await readJson(req));
    if (r.created) {
      refreshCourse(courseId);
      revalidatePath(`/watch/${lessonId}`);
    }
    return r;
  });
}
