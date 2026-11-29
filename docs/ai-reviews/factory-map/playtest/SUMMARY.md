# Tổng hợp 3 lượt chơi thử mù — giai đoạn 1 (30/11/2026)

| Lượt | Người chơi | Thiết bị | Màn | Kết quả |
|---|---|---|---|---|
| A | Minh, lớp 7 | máy tính 1280×720 | 1–6 + Xưởng tự do | tất cả ★★★ (★3 màn 6 cho quá dễ) |
| B | Lan, lớp 10 | điện thoại 390×844, chạm | 1–8 + xoay ngang | tất cả Đạt; màn 6 chỉ qua được khi xoay ngang |
| C | Huy, SV kỹ thuật, 300 h Factorio | máy tính 1902×984 | 1–12 + ★3 + Sâu | 12/12 Đạt; màn 8 ★3 bỏ cuộc |

## Điều đã tốt (cả ba lượt đồng ý)
- Bộ chấm chạy lại từ trạng thái sạch, chấm trên ảnh chụp bố cục: không lượt nào ăn gian được (dồn hàng, đệm đầy, sửa khi đo, thêm máy sau khi bấm Chấm, hoàn tác, dán blueprint).
- Toán đúng tầm: BCNN màn 3, "ưu tiên ≠ luân phiên" màn 6, màn 9 (2-liên thông) và màn 12 (lát cắt cực tiểu có sự cố) được chấm Học 5/5.
- Màn 4 (lời giải không cần bộ chia) và màn 10 (đánh đổi Pareto) cho cảm giác tự do thật; tab So sánh nhiều trục được đánh giá cao.

## Vấn đề chung, xếp theo mức độ
1. **Bảng kết quả sai/mâu thuẫn** (A, B, C): "Đạt ★★★" cạnh "CHƯA ĐẠT"; "kỷ lục mới" khi trượt; "Dự đoán đúng" khi đo 0; biến thể giữ số của đề gốc; màn 7 ★3 đòi chỉ tiêu không thể đạt; màn 6 ★3 cho sao khi biến thể chưa đạt.
2. **Hướng xoay & cổng vào/ra khó đọc** (A, B, C): hướng nhớ ngầm, ô cuối nét kéo sai hướng, đè hướng ô cửa bến, tay gắp lấy/thả không có chú thích, nút ↻ không chữ.
3. **Cơ chế bị giấu** (A, B, C): tay lọc / hầm-cầu nằm trong menu con phải bấm lần hai hoặc giữ lâu; không có bảng phím tắt nhà máy; màn 6 có Tay lọc nhưng chấm từ chối và lộ tên nội bộ.
4. **Không có chẩn đoán "vì sao tắc"** (A, B, C): gợi ý chung chung hoặc sai; ô băng cụt / khe một ô trước cuống bến không được đánh dấu.
5. **Điện thoại** (B): nút chat/biểu cảm của thế giới che thẻ biến thể và thanh công cụ; chụm hai ngón bị tính là chạm; ô lưới 14–25 px.
6. **Lộ đáp án / thiếu dữ kiện**: đáp án câu chuyển giao màn 3 in sẵn; tooltip hầm màn 8 lộ số; dự đoán màn 4/6/7 thiếu số liệu.
7. **Cảnh chạy khác kết quả chấm**: hàng sai loại kẹt không xoá được; nhãn bến vượt tốc độ nguồn.
8. **Nhịp chơi**: màn 1–3 chờ đo 12–18 s; màn 7 kho thắng mọi trục; Sâu màn 4/10 đạt luôn bằng lời giải chính; Xưởng tự do thiếu công cụ và mục tiêu.
9. **Quảng trường** (để đợt sau): cổng khó vào (vùng kích hoạt nhỏ, lệch), nhãn cổng bị thanh nút che, không có bản đồ lớn, quái đánh trong hub, thanh máu ghi "Lữ Khách".

## Xử lý
Sửa trên nhánh `factory-fix1` (worktree riêng để không làm lệch các lượt đang chơi), rồi chạy lại một lượt chơi thử mù sau khi gộp. Chi tiết từng lượt: `A-lop7-desktop/REPORT.md`, `B-lop10-phone/REPORT.md`, `C-sinhvien-desktop/REPORT.md`.
