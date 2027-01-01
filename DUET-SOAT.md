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
| Hết bài mới mà còn bài cũ chưa làm: ghi "Không có bài mới cần nộp. Bài cũ chưa làm vẫn ở trong khoá học." | `components/home/dashboard/StudentHome.tsx` 36, 67, 203, 222 |
| Qua ngày thi thì bỏ hẳn cột đếm ngày, không để lại ô trống | `components/home/dashboard/StudentHome.tsx` 64 |
| Tên bài gõ bằng bảng mã tổ hợp vẫn nhận ra "bài tập", "kiểm tra" | `lib/home/student-home.ts` 127 |
| Cột trái cùng viền và nền với trang chủ | `app/ranking/page.tsx` 52, `app/ranking/loading.tsx` 6, `app/profile/page.tsx` 78, `app/profile/[userId]/page.tsx` 30, `app/rewards/gacha/page.tsx` 39 |

Bài thử mới: `tests/ranking/weekly-progress-engine.test.ts` (4 bài).

Kiểm trên Linux, commit `0dcaec6`: [lượt 53069067926](https://github.com/TranDuyHai2003/eclass/actions/runs/53069067926) đạt 899/900, 0 hỏng, 1 tự bỏ qua.

## 3. Thầy đã quyết ngày 01/01/2027, đã làm

**A. Bỏ hẳn ô "Bài sẽ học".**
- Gỡ `TopicsEditor.tsx`, `lib/attendance/topics.ts`, `saveTopicAction`, phần dùng ở trang Điểm danh và Lịch học, trường `topic` ở `lib/home/schedule.ts`.
- Gỡ model `SessionTopic` và migration `20261231210000_session_topic`. Migration này chỉ có ở hai nhánh chưa gộp, chưa từng vào `master`, mà web thật chỉ nhận mã từ `master`, nên chưa áp vào dữ liệu thật. Máy nào đã chạy thử nhánh cũ thì kho thử còn thừa một bảng trống, không ảnh hưởng.
- Khung đầu trang chủ không còn hiện tên bài học tiếp ngay dưới dòng "Buổi học tới", vì dễ đọc nhầm thành bài sẽ học. Nút "Học tiếp" giữ nguyên.

**Bài quá hạn chỉ hiện trong 8 ngày** (`lib/home/student-home.ts` 27, 125), trước đây là 14 ngày.

**C. Thứ tự bài về nhà, tối đa hai bài** (`lib/home/student-home.ts` 122-132):
1. hạn trong 14 ngày;
2. quá hạn chưa tới 8 ngày;
3. bài mới giao không đặt hạn;
4. hạn xa hơn 14 ngày, chỉ để lấp chỗ trống.

Khung đầu trang không nhắc bài hạn xa (`components/home/dashboard/StudentHome.tsx` 72).

**B. Bài nộp ảnh:** thầy chốt giữ nguyên, không đổi gì.

Bài thử mới ở `tests/home/student-home.test.ts`: ngay trước và ngay sau mốc 8 ngày, ngay trước và ngay sau mốc 14 ngày, bài hạn xa không che bài vừa quá hạn.

Kiểm trên Linux, commit `66e24b4`: [lượt 53070547805](https://github.com/TranDuyHai2003/eclass/actions/runs/53070547805) đạt 901/902, 0 hỏng, 1 tự bỏ qua.

## 4. Bỏ bảng Hunter ở phía học sinh (thầy chốt 01/01/2027)

- Học sinh không còn mục "Bảng xếp hạng Hunter" ở thanh bên và liên kết "Xếp hạng" ở thẻ "Điểm gần đây". Thẻ điểm giữ nguyên.
- Học sinh mở `/ranking` thì về trang chủ.
- Trang của thầy và quản trị giữ nguyên phần thống kê. Nút đổi sang "Góc nhìn Học sinh" đã bỏ.
- Câu ở trang hồ sơ "hiển thị với bạn bè trên bảng xếp hạng" đổi thành "trên Bảng Vàng".
- Bảng dữ liệu, migration, phần tính điểm và các khung phía học sinh vẫn còn trong mã, để sau này bật lại được. Bảng Vàng ở Tiệm quà không đổi.

Bài thử mới: `tests/ranking/access.test.ts`. `tests/e2e/site-audit.mjs` chuyển `/ranking` sang nhóm trang của thầy.

## 5. Không còn hiện với học sinh, chưa sửa

- **D. Mức tiến bộ ở Hunter.** `lib/ranking/weekly-progress-engine.ts` 53-67 so vị trí theo điểm trung bình cộng dồn, nên bốn bài 4, 9, 9, 2 vẫn có thể hiện +57% dù bài cuối giảm mạnh.
- **E. Làm lại bài.** `lib/ranking/session-progress-engine.ts` 66 chỉ giữ lượt đầu, nên làm lại từ 3 lên 9 điểm vẫn ghi 3.

## 6. Hunter lớp offline, đợt 1 (nhánh `hunter-offline-dot-1`, 01/01/2027)

Thay trang `/ranking` của thầy: chỉ lớp offline, bỏ hạng, xem em nào đi lên, đi xuống so với chính em.

- Cách đo và mọi mốc: `lib/ranking/offline-trend.ts` (hàm thuần). Truy vấn và chặn quyền: `actions/ranking-offline.ts`. Chỉ tính trên máy chủ, mỗi lần chỉ gửi dữ liệu của màn hình đang mở.
- Điểm đã chỉnh được giữ trong thang 0 đến 10, nếu không em toàn 10 sẽ bị coi là đi lên khi gặp đề khó.
- Đề mà chưa đủ 6 em có mức quen thì không đo được độ khó: em còn ở ba bài đầu vẫn dùng điểm thô, em khác bỏ qua đề đó.
- Đường trung bình lớp và bảng 8 bài dùng điểm thô. Đường trên thẻ từng em dùng điểm đã chỉnh.
- Bài thử: `tests/ranking/offline-trend.test.ts`, `tests/ranking/access.test.ts`, `tests/e2e/ranking-offline.e2e.mjs`.
- Chưa làm: cảnh báo, trang từng em.
