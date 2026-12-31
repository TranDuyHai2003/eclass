# Kệ sổ lỗi (thầy duyệt bản mẫu 8 ngày 31/12/2026)

Đổi màn "Sổ lỗi của em" (`/lam-lai/so-loi`) từ mục lục sang kệ sách trong phòng. Bản mẫu: `Phong-Ban-So-Loi-2026-12-29/Ke-So-31-12/Ke-so-ban-8-on-tap.html`.

## Màn hình
1. **Kệ sổ** (`Bookcase.tsx`): mỗi chương một cuốn, bìa và gáy cùng bộ (`lib/redo/shelf.ts`). Máy tính quay bìa hai cuốn, điện thoại một; bấm gáy thì cuốn đó lên đầu, bấm bìa thì mở. Ngăn dưới: Tổng ôn 10 câu và bốn hộp của **tất cả các chương**.
2. **Mở sách** (`OpenBook.tsx`): mỗi lần một câu, đề xếp lại dòng, ghi chú, lời giải mở tại chỗ, "Em chắc rồi" hỏi lại một lần, lấy lại được 5 câu cất gần nhất.
3. **Ôn** (`Practice.tsx`): ôn chương, tổng ôn, câu hôm nay, câu tương tự. Câu tới hẹn ghi như ở `/lam-lai`; câu chưa tới hẹn chỉ chấm, không ghi.
4. **Tiệm bìa** (`CoverShop.tsx`): bìa mua một lần, thay cho cuốn nào cũng được.

## Dữ liệu (chỉ thêm cột)
- `RedoItem.putAwayAt`, `SavedQuestion.putAwayAt`: em đã cất câu. Câu làm lại đúng từ trước coi như đã cất.
- `RedoCover.chapters`: { mã chương: mã bìa }.
- `QuestionHint.twinId`: câu tương tự, lấy từ đề của thầy. Trống thì mời em tự làm lại chính câu đó. Không để AI bịa câu.

## Quy tắc
- Cất câu chưa làm lại đúng = `doneAt` + `selfClosed`, nên không còn bị nhắc và không tính là "làm lại đúng". Lấy lại thì về như cũ.
- Câu tương tự nằm trong bài em chưa nộp thì không mời, kẻo lộ đáp án của bài đó.
- Xếp lại dòng (`lib/redo/reflow.ts`) chỉ dùng khi mọi nét mực được chép đủ và không có mẩu rời; không chắc thì hiện ảnh đề gốc.
- Thầy xem thử: bấm được hết, không lưu gì.
