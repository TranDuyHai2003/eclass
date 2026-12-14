# Lịch riêng cho từng học sinh (học chéo ca, chỉ học 1 buổi)

Thầy Đức hỏi 14/12/2026: "có vài em học chéo ca, ví dụ thứ 2 lớp B và thứ 5 của lớp A, hoặc chỉ học 1 buổi, nên custom như nào".
Thầy đồng ý ("oke") với đề xuất: thầy tích chọn đúng các buổi em học, lấy từ lịch tuần của mọi lớp.

## 1. Hiện trạng
- Lịch tuần theo lớp (`ClassSchedule`, mỗi lần Lưu lịch xoá rồi tạo lại → id đổi). Học sinh thuộc đúng một lớp (`User.classId`).
- Điểm danh theo lớp + ngày (`ClassSession` unique classId/day/slot, slot luôn 1). Danh sách = mọi học sinh OFFLINE đã duyệt của lớp.
- Phụ huynh thấy lịch của lớp; xin nghỉ, báo nghỉ / học bù, về muộn, bản tin CN đều tính theo lớp.

## 2. Dữ liệu
`StudentScheduleSlot { id, studentId, classId, weekday, createdAt, updatedById? }`, unique (studentId, classId, weekday).
- Không có dòng nào → học sinh theo lịch lớp mình (như cũ). Có ≥ 1 dòng → lịch riêng = đúng các (lớp, thứ) đó.
- Lưu theo (lớp, thứ) chứ không theo id buổi: Lưu lịch đổi id; điểm danh cũng theo lớp + ngày. Thầy đổi giờ buổi Thứ 5 lớp A
  thì lịch riêng tự theo giờ mới. Thầy xoá hẳn Thứ 5 khỏi lớp A → dòng đó không còn buổi (trang thầy ghi rõ), không tính.
- Chỉ học sinh OFFLINE đã duyệt.

## 3. Quy tắc
`attends(học sinh, lớp X, ngày d)`:
- Theo lịch lớp: X = lớp của em.
- Lịch riêng: có dòng (X, thứ của d); hoặc d là ngày học bù (EXTRA) của X và em có ít nhất một dòng của X.
Áp dụng cho:
1. **Danh sách điểm danh** lớp X ngày d = học sinh attends + học sinh đã có bản ghi buổi đó. Em học ghép từ lớp khác có nhãn
   "Lớp B". Em lịch riêng không học hôm đó thì không hiện, nên không bị báo vắng nhầm. Nút **Thêm học sinh** để thêm tay một em
   bất kỳ (học bù lẻ, đi học thêm buổi). Lưu chấp nhận mọi học sinh OFFLINE đã duyệt (trước: chỉ học sinh của lớp).
2. **Lịch trong app phụ huynh** (`childSchedule`): buổi của em + ngoại lệ của đúng lớp từng buổi: nghỉ (CANCELLED) của X chỉ tính
   ngày em học X; học bù của X tính nếu em có buổi ở X. Hạn chế đã biết: hôm em có buổi ở hai lớp mà chỉ một lớp nghỉ thì bỏ dấu
   nghỉ (app hiện cả hai buổi) — app hiện chỉ có kiểu "nghỉ cả ngày"; không đổi app.
3. **Xin nghỉ**: ngày được xin theo lịch của em.
4. **Báo nghỉ / học bù**: chuông cho phụ huynh của học sinh bị ảnh hưởng (theo quy tắc trên) thay vì cả lớp.
5. **Về muộn**: báo phụ huynh của học sinh học buổi đó (kể cả học ghép); phụ huynh em học ghép trả lời được; nút "Con đang ra cổng"
   của học sinh theo lịch của em.
6. **Bản tin Chủ nhật**: "tuần tới" theo lịch của em.
Giữ theo lớp: thông báo chung, gợi ý "có lịch chưa điểm danh" của thầy, lịch tháng của lớp.

## 4. Trang thầy (Điểm danh & Lịch học → tab Lịch học)
Mục **Học sinh học khác lịch lớp**: em của lớp có lịch riêng + em lớp khác học ghép vào lớp này, mỗi em một dòng "Thứ 2 · Lớp B,
Thứ 5 · Lớp A" + [Sửa] + [Theo lịch lớp]. Nút **Đặt lịch riêng** → chọn học sinh của lớp → tích các buổi (nhóm theo lớp, mọi
lớp) → Lưu. Tích đúng y lịch lớp mình thì coi như theo lịch lớp (xoá lịch riêng).

## 5. Kiểm tra
- Test: lịch riêng (đặt / xoá / tự về lịch lớp), danh sách điểm danh (ẩn em không học, hiện em học ghép, học bù, đã có bản ghi),
  lưu học sinh lớp khác, lịch app + ngoại lệ, xin nghỉ, chuông báo nghỉ đúng người, về muộn đúng người, bản tin.
- e2e trang thầy: đặt lịch riêng, danh sách điểm danh có nhãn học ghép, Thêm học sinh, Theo lịch lớp.
- Không đổi app (lịch vẫn là danh sách buổi + ngoại lệ) → không cần APK mới.
