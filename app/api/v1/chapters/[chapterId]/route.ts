import { handleApi, readJson, refreshCourse } from "@/lib/lesson-api-route";
import { deleteChapter, updateChapter } from "@/lib/lesson-api";

/** Chỉ mã admin (chủ web): sửa tên / ẩn-hiện / vị trí chương */
export async function PATCH(req: Request, { params }: { params: Promise<{ chapterId: string }> }) {
  const { chapterId } = await params;
  return handleApi(req, async (ctx) => {
    const { chapter, courseId } = await updateChapter(ctx, chapterId, await readJson(req));
    refreshCourse(courseId);
    return { chapter };
  });
}

/** Chỉ mã admin: xoá chương (kèm mọi bài trong chương). Có dữ liệu học sinh → cần ?force=1 */
export async function DELETE(req: Request, { params }: { params: Promise<{ chapterId: string }> }) {
  const { chapterId } = await params;
  const force = new URL(req.url).searchParams.get("force") === "1";
  return handleApi(req, async (ctx) => {
    const { deleted, courseId } = await deleteChapter(ctx, chapterId, force);
    refreshCourse(courseId);
    return { deleted };
  });
}
