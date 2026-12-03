import { NextResponse } from "next/server";

/** Hướng dẫn ngắn API đăng bài giảng (chi tiết: docs/api/dang-bai-giang.md) */
export function GET() {
  return NextResponse.json({
    name: "teacherduc.me — API đăng bài giảng v1",
    auth: "Header: Authorization: Bearer tdk_... (mã do admin cấp ở /admin/api-keys)",
    endpoints: {
      "GET /api/v1/courses": "khoá học được phép + chương",
      "POST /api/v1/chapters": "{ courseId, title, hidden? } — tạo chương cuối khoá",
      "GET /api/v1/chapters/{chapterId}/lessons": "bài học trong chương",
      "POST /api/v1/lessons": "{ chapterId, title, videoUrl?, description?, isFree?, hasHomework?, homeworkVideoUrl?, position? }",
      "PATCH /api/v1/lessons/{lessonId}": "sửa một phần các trường trên",
    },
    videoUrl: "chỉ nhận link YouTube https://www.youtube.com/watch?v=… hoặc https://youtu.be/…",
  });
}
