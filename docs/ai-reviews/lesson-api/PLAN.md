# API đăng bài giảng cho giảng viên ngoài (03/12/2026)

## Bối cảnh
Một giảng viên khác (không có mã nguồn) muốn dùng công cụ riêng: điền thông tin bài giảng → công cụ tự đẩy lên teacherduc.me.
Video bài giảng là link YouTube (173/227 bài gắn YouTube, không lưu file) → không cần mã database / Google / Backblaze,
chỉ cần **mã API do web cấp**.

## Phạm vi (đợt 1)
- Lấy danh sách khoá + chương được phép.
- Tạo chương (cuối khoá), tạo bài học (cuối chương hoặc vị trí chỉ định), sửa bài học.
- Trường bài học: tên, mô tả, link video YouTube, học thử miễn phí, có BTVN, link video chữa BTVN (YouTube).
- KHÔNG xoá qua API (an toàn); KHÔNG đụng học sinh / điểm / xu / đề kiểm tra (đề PDF + đáp án để đợt sau nếu cần).

## Mã API
- Bảng `ApiKey`: tên, chủ mã (giáo viên / admin — ghi nhận người đăng), danh sách khoá được phép (rỗng = mọi khoá),
  `keyHash` (SHA-256, không lưu mã gốc), `prefix` để nhận diện, `lastUsedAt`, `revokedAt`.
- Mã dạng `tdk_` + 40 ký tự ngẫu nhiên (crypto), chỉ hiện MỘT lần lúc tạo.
- Gửi kèm `Authorization: Bearer tdk_...`. Mã thu hồi / chủ mã không còn là giáo viên-admin → 401.
- Giới hạn 120 yêu cầu / phút / mã (trong bộ nhớ, mỗi dyno).

## Endpoint (`/api/v1`)
| | |
|---|---|
| `GET /api/v1` | hướng dẫn ngắn |
| `GET /api/v1/courses` | khoá được phép + chương (id, tên, thứ tự, ẩn?, số bài) |
| `POST /api/v1/chapters` | `{ courseId, title, hidden? }` |
| `GET /api/v1/chapters/{id}/lessons` | bài trong chương |
| `POST /api/v1/lessons` | `{ chapterId, title, videoUrl?, description?, isFree?, hasHomework?, homeworkVideoUrl?, position? }` |
| `PATCH /api/v1/lessons/{id}` | sửa một phần các trường trên |

Lỗi trả JSON `{ error }` + mã 400 / 401 / 403 / 404 / 429. Link video chỉ nhận YouTube (youtube.com / youtu.be, https).

## Quản lý mã
Thầy chốt (03/12): không cần trang quản lý. Tạo / xem / thu hồi mã bằng `scripts/api-key.ts` (chạy tay với DB web thật).

## Kiểm thử
- Logic trong `lib/lesson-api.ts` (tách khỏi route) → test DB local: xác thực (sai / thu hồi / đúng), giới hạn khoá,
  tạo chương / bài đúng vị trí, chặn link không phải YouTube, sửa bài, không thấy khoá ngoài phạm vi.
- Tài liệu cho người viết công cụ: `docs/api/dang-bai-giang.md` (curl mẫu).
