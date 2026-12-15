# Báo cáo và chặn trong phần bình luận bài giảng (15/12/2026)

## Vì sao
Google Play và App Store đòi app có nội dung do người dùng đăng phải có: nút báo cáo, nút chặn, người xử lý báo cáo. Trước đó phần Thảo luận bị ẩn trong app; làm xong việc này thì mở lại từ bản gửi duyệt đầu tiên. Chat trong Thế giới Toán đã có báo cáo, chặn, tắt tiếng từ trước.

## Quy tắc
| Việc | Cách chạy |
|---|---|
| Báo cáo | Menu ⋯ ở bình luận người khác → chọn 1 trong 5 lý do, ghi thêm nếu muốn. Bình luận ẩn luôn với người báo. Mỗi người báo một bình luận một lần, tối đa 20 lượt / 24 giờ |
| Tự ẩn | 3 học sinh báo (chưa xử lý) → ẩn với mọi học sinh, trừ tác giả. Bình luận của thầy / admin không tự ẩn |
| Chặn | Chỉ chặn được học sinh. Một chiều: người chặn không thấy bình luận và trả lời của người kia, không nhận chuông khi người kia trả lời. Bỏ chặn ở cuối phần Thảo luận |
| Thầy | Chuông khi có bình luận mới bị báo (một chuông mỗi bình luận đang chờ). Trang `/teacher/comment-reports`: **Giữ lại** (hiện lại cho cả lớp) hoặc **Xoá bình luận** (xoá cả trả lời bên dưới) |
| Tài khoản chỉ xem | Báo cáo và chặn được (người duyệt của Google dùng loại này và cần thử nút), nhưng không tính vào ngưỡng 3 người |

Danh sách chặn này riêng với danh sách chặn trong game (game lưu ở máy chủ realtime).

## Ở đâu
- Bảng `CommentReport`, `UserBlock` (migration `20261215100000_comment_moderation`, chỉ thêm bảng).
- `lib/comments/moderation.ts` (logic), `lib/comments/shared.ts` (lý do, ngưỡng), `actions/comment-moderation.ts`.
- `components/comment/ReportDialog.tsx`, `BlockDialog.tsx`, `BlockedUsers.tsx`; `app/teacher/comment-reports/`.
- Test: `tests/comment-moderation.test.ts`, hai bước trong `tests/e2e/lesson-page.e2e.mjs`.

## Sau khi deploy
Khai lại bảng phân loại nội dung trên Play Console: chặn **Có**, báo cáo **Có** (STORE.md).
