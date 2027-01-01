# Kết quả soát nhánh trang-chu-hoc-sinh

Ngày 01/01/2027. Claude Duet đọc soát phần thay đổi từ `bc6a0c2` đến `2f30d44`. Phiên trên Admin-PC kiểm lại từng điểm rồi sửa trên nhánh `duet-soat-web`, tách từ `2f30d44`.

## 1. Kiểm trên Linux, commit 2f30d44

[Lượt 53068013547](https://github.com/TranDuyHai2003/eclass/actions/runs/53068013547):

| Mục | Kết quả |
|---|---|
| Soát kiểu (tsc) | Đạt |
| Bài thử đơn vị | 896 bài: 895 đạt, 0 hỏng, 1 tự bỏ qua |
| `ai-ask`, `ai-flow`, `segment-api` (cần pgvector) | Đạt |
| `shared-sync` | Đạt |
| Dựng bản chạy thật | Đạt |
| `gate`, `deploy` | Bị bỏ qua, không đưa gì lên web thật |

Bài tự bỏ qua: phần thưởng điểm cao của đề cuối khoá, vì kho thử không có khoá phù hợp.

## 2. Đã sửa trên nhánh này

| Chỗ sửa | Tệp và dòng |
|---|---|
| Giảm dữ liệu thừa ở Hunter | |
| Đi lên từ 0 điểm thì không ghi phần trăm tăng (trước đây lấy điểm nhân 100) | `lib/ranking/weekly-progress-engine.ts` 64-67 |
| Bài đầu tiên hoặc điểm không đổi: dấu tích xanh dương, không còn mũi tên tăng | `components/ranking/WeeklyProgressTracker.tsx` 97-115 |
| Hết bài mới mà còn bài cũ chưa làm: ghi "Không có bài mới cần nộp. Bài cũ chưa làm vẫn ở trong khoá học." | `components/home/dashboard/StudentHome.tsx` 36, 67, 204, 223 |
| Qua ngày thi thì bỏ hẳn cột đếm ngày, không để lại ô trống | `components/home/dashboard/StudentHome.tsx` 64 |
| Tên bài gõ bằng bảng mã tổ hợp vẫn nhận ra "bài tập", "kiểm tra" | `lib/home/student-home.ts` 121 |
| Cột trái cùng viền và nền với trang chủ | `app/ranking/page.tsx` 52, `app/ranking/loading.tsx` 6, `app/profile/page.tsx` 78, `app/profile/[userId]/page.tsx` 30, `app/rewards/gacha/page.tsx` 39 |

Bài thử mới: `tests/ranking/weekly-progress-engine.test.ts` (4 bài).

## 3. Chờ thầy quyết, chưa sửa

- **A. Tên bài sẽ học.** `components/teacher/attendance/TopicsEditor.tsx` 27, 38 báo học sinh thấy tên bài ở trang chủ, nhưng trang chủ hiện không hiện tên bài đó.
- **B. Bài nộp ảnh.** `lib/home/student-home.ts` 41-61 chỉ tính bài đã làm trên web, nên học sinh đã nộp ảnh bài làm vẫn bị nhắc cần nộp.
- **C. Thứ tự hai bài về nhà.** `lib/home/student-home.ts` 117-119 xếp mọi bài còn hạn trước, nên bài còn hạn 40, 50 ngày che mất bài vừa quá hạn.
- **D. Mức tiến bộ ở Hunter.** `lib/ranking/weekly-progress-engine.ts` 53-67 so vị trí theo điểm trung bình cộng dồn, nên bốn bài 4, 9, 9, 2 vẫn có thể hiện +57% dù bài cuối giảm mạnh.
- **E. Làm lại bài.** `lib/ranking/session-progress-engine.ts` 66 chỉ giữ lượt đầu, nên làm lại từ 3 lên 9 điểm vẫn ghi 3.
