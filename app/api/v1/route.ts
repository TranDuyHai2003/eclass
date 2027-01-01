import { NextResponse } from "next/server";

/** Hướng dẫn ngắn API đăng bài giảng (chi tiết: docs/api/dang-bai-giang.md) */
export function GET() {
  return NextResponse.json({
    name: "teacherduc.me — API đăng bài giảng v1",
    auth: "Header: Authorization: Bearer tdk_... (mã do quản trị web cấp)",
    endpoints: {
      "GET /api/v1/courses": "khoá học được phép + chương",
      "POST /api/v1/chapters": "{ courseId, title, hidden? } — tạo chương cuối khoá",
      "GET /api/v1/chapters/{chapterId}/lessons": "bài học trong chương",
      "POST /api/v1/lessons": "{ chapterId, title, videoUrl?, description?, isFree?, hasHomework?, homeworkVideoUrl?, position? }",
      "PATCH /api/v1/lessons/{lessonId}": "sửa một phần các trường trên",
      "DELETE /api/v1/lessons/{lessonId}": "(mã admin) xoá bài; có dữ liệu học sinh → ?force=1",
      "PUT /api/v1/files?fileName=De.pdf": "tải PDF (thân = nội dung file) → { url }",
      "GET /api/v1/lessons/{lessonId}/test": "đề của bài + ma trận đáp án",
      "PUT /api/v1/lessons/{lessonId}/test": "{ pdfUrl, title?, duration?, type?, showAnswers?, explanation?, dueDate?, sections? } — tạo / sửa đề. Đề BTVN mới bỏ trống dueDate → web tự đặt hạn từng lớp theo lịch học (xem classDeadlines); dueDate: null → không hạn",
      "GET /api/v1/lessons/{lessonId}/attachments": "tài liệu đính kèm của bài",
      "POST /api/v1/lessons/{lessonId}/attachments": "{ name, url, type? } — gắn file (url từ PUT /api/v1/files); url đã gắn → created: false",
      "GET /api/v1/tests/{testId}/solution-marks": "mốc lời giải đang lưu + câu theo thứ tự { id, number }",
      "PUT /api/v1/tests/{testId}/solution-marks": "{ numPages, layout, boundaries, solutionMarks, items, … } như trang /teacher/tests/solutions — items theo id câu hoặc số câu → { success, count, skipped }",
      "GET /api/v1/schedules": "các lớp + lịch học tuần (mã không giới hạn khoá)",
      "PUT /api/v1/classes/{classId}/schedule": "{ items: [{ weekday: 1 (T2) … 7 (CN), startTime, endTime, mode: OFFLINE | ONLINE }] } — thay cả lịch tuần của lớp",
      "PATCH /api/v1/chapters/{chapterId}": "(mã admin) { title?, hidden?, position? }",
      "DELETE /api/v1/chapters/{chapterId}": "(mã admin) xoá chương; có dữ liệu học sinh → ?force=1",
    },
    videoUrl: "mã giáo viên: chỉ link YouTube; mã admin: mọi link http(s)",
  });
}
