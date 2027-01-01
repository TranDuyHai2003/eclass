# Kệ sổ lỗi (thầy duyệt bản mẫu 8 ngày 31/12/2026)

Đổi màn "Sổ lỗi của em" (`/lam-lai/so-loi`) từ mục lục sang kệ sách trong phòng. Bản mẫu: `Phong-Ban-So-Loi-2026-12-29/Ke-So-31-12/Ke-so-ban-8-on-tap.html`.

## Màn hình
1. **Kệ sổ** (`Bookcase.tsx`): mỗi chương một cuốn, bìa và gáy cùng bộ (`lib/redo/shelf.ts`). Máy tính quay bìa hai cuốn, điện thoại một; bấm gáy thì cuốn đó lên đầu, bấm bìa thì mở. Ngăn dưới: Tổng ôn 10 câu và bốn hộp của **tất cả các chương**.
2. **Mở sách** (`Review.tsx`, 02/01/2027, thay `OpenBook.tsx` và `Practice.tsx`): "Em muốn ôn lại phần nào?" → chọn phần theo lý do sai → danh sách câu kèm lời em ghi → tự làm lại từng câu. Điện thoại đầy màn hình; máy tính là quyển sổ mở hai trang. Chạm nhãn lý do ở góc: đổi lý do, để câu này sau, mở bài đã nộp.
   - Sai: thấy lời giải, ghi điều cần nhớ, câu ở lại sổ. Đúng: "Chưa chắc, 3 ngày sau ôn lại" hoặc "Chắc rồi, bỏ khỏi sổ" (lấy lại được). Không bắt đúng hai lần: thầy thấy phiền.
3. **Ôn nhanh** (`quickRound`): máy chọn 3 câu, câu tới hẹn trước, tối đa một câu "Chưa biết làm". Câu em bấm "Chưa chắc" quay lại bằng câu tương tự nếu thầy đã gắn. Tổng ôn 10 câu ở kệ giữ nguyên.
4. **Tiệm bìa** (`CoverShop.tsx`): bìa mua một lần, thay cho cuốn nào cũng được.

## Dữ liệu (chỉ thêm cột)
- `RedoItem.putAwayAt`, `SavedQuestion.putAwayAt`: em đã cất câu. Câu làm lại đúng từ trước coi như đã cất.
- `RedoItem.unsure`, `SavedQuestion.unsure`: em làm đúng nhưng chưa chắc, lượt sau gặp câu tương tự. `SavedQuestion.dueAt`: ngày hẹn của câu hay.
- `RedoCover.chapters`: { mã chương: mã bìa }.
- `QuestionHint.twinId`: câu tương tự, lấy từ đề của thầy. Trống thì mời em tự làm lại chính câu đó. Không để AI bịa câu.

## Quy tắc
- Cất câu chưa làm lại đúng = `doneAt` + `selfClosed`, nên không còn bị nhắc và không tính là "làm lại đúng". Lấy lại thì về như cũ.
- Ôn câu chưa tới hẹn mà đúng thì chỉ chấm; câu đã gạch mà làm sai thì mở lại, ba ngày sau hẹn tiếp. Trang thầy chỉ tính "vẫn sai" khi lần làm gần nhất là sai.
- Trước bài kiểm tra cùng chương: hiện đúng lời em tự ghi (`ownWords`), không có thì nhắc lỗi hay lặp như cũ.
- Câu tương tự nằm trong bài em chưa nộp thì không mời, kẻo lộ đáp án của bài đó.
- Xếp lại dòng (`lib/redo/reflow.ts`) chỉ dùng khi mọi nét mực được chép đủ và không có mẩu rời; không chắc thì hiện ảnh đề gốc.
- Thầy xem thử: bấm được hết, không lưu gì.
