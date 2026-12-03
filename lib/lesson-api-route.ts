import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { ApiError, authenticateApiKey, checkRateLimit, type ApiCtx } from "@/lib/lesson-api";

/** Bọc route API v1: xác thực mã, giới hạn tốc độ, trả lỗi JSON tiếng Việt */
export async function handleApi(req: Request, fn: (ctx: ApiCtx) => Promise<unknown>, status = 200) {
  try {
    const ctx = await authenticateApiKey(req.headers.get("authorization"));
    checkRateLimit(ctx.keyId, Date.now(), 120, !!ctx.admin);
    const data = await fn(ctx);
    return NextResponse.json(data, { status });
  } catch (e) {
    if (e instanceof ApiError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[api v1]", e);
    return NextResponse.json({ error: "Lỗi máy chủ, thử lại sau." }, { status: 500 });
  }
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error();
    return b as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "Nội dung gửi lên phải là JSON dạng { ... }.");
  }
}

/** Bài mới / sửa bài → trang khoá học, trang quản lý thấy ngay */
export function refreshCourse(courseId: string) {
  revalidatePath(`/teacher/courses/${courseId}`);
  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/");
}
