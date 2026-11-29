# Playtest mù C — Huy (SV năm 3 KT công nghiệp, 300 h Factorio), desktop 1902×984, ~69 phút

> Agent không ghi được file .md nên điều phối viên chép lại nguyên văn từ báo cáo cuối của agent. Ảnh và `log.jsonl` nằm cùng thư mục.
> Ghi chú công cụ: ở quảng trường CDP vướng pointer lock, agent đã gọi `document.exitPointerLock()` (tương đương Esc). Agent cũng tạo một file tạm `mach-nguon-sandbox.mnsave` (104 B) trong thư mục Downloads khi thử "Xuất tệp".

## 1. Điểm từng màn (1–5)

| Màn | Kết quả | Rõ | Vui | Tự do / đa dạng | Độ rộng bản đồ | Học | Ghi chú |
|---|---|---|---|---|---|---|---|
| 1 | Đạt 12, ★★★ | 4 | 2 | 1 | 2 | 1 | hướng dẫn |
| 2 | Đạt; ★3 (nguồn 9) đạt, ★★ | 3 | 3 | 2 | 3 | 2 | bảng dự đoán biến mất nên mất sao |
| 3 | Đạt 30, ★★★ | 4 | 3 | 2 | 3 | 3 | đáp án câu chuyển giao bị lộ |
| 4 | Đạt 120; Sâu và ★3 (150) đạt | 4 | 3 | 3 | 4 | 3 | tab So sánh nhiều trục rất tốt |
| 5 | Đạt sau 6,8 phút | 2 | 2 | 2 | 3 | 2 | tay lọc bị giấu |
| 6 | Đạt 15/27 | 4 | 3 | 2 | 3 | 3 | |
| 7 | Đạt (kho 2 ô); có lời giải 2 bằng băng; Sâu M/D/1 đạt; ★3 chấm sai | 4 | 3 | 2 | 2 | 4 | kho thắng mọi trục; bản đồ to nhưng thừa |
| 8 | Đạt bằng hầm; ★3 (cấm khoan) thất bại cả cầu lẫn dốc | 3 | 2 | 4 | 4 | 3 | không có chẩn đoán vì sao tắc |
| 9 | Đạt; Sâu N-1 đạt (10 cột, tối ưu xuống 8; 6 thì đứt) | 4 | 4 | 4 | 4 | 5 | màn hay nhất |
| 10 | Đạt (2 mạng); lời giải 2 (1 mạng + guồng); Sâu đạt | 4 | 3 | 4 | 3 | 4 | đánh đổi Pareto thật |
| 11 | Đạt 12 | 3 | 3 | 3 | 4 | 3 | Sâu (QHTT) chưa thử vì hết giờ |
| 12 | Đạt 360; ★3 đạt; Sâu (lát cắt cực tiểu + sự cố) đạt, ca xấu nhất 330 | 4 | 4 | 4 | 4 | 5 | |

## 2. Thời gian các mốc

**Tìm cổng nhà máy: khoảng 12 phút.**
- Phút thứ 2 đã thấy nhãn "Bến Bình Lưu".
- Dùng gợi ý "rìa tây bắc" ở khoảng phút 6 (đếm nhầm là 8 phút).
- Lời nhắc F "Vào Bến Bình Lưu" chỉ hiện khi đi thẳng vào cổng từ phía quảng trường. Đứng sát cổng hay đứng trên vòng phép thuật thì không hiện (ảnh 22c–22t, 24g).

**Thời gian mỗi màn, từ lúc vào màn đến lần "Đạt" đầu tiên:**
- L1: 1,8 phút; L2: 2,0; L3: 1,5; L4: 4,1; L5: 6,8; L6: 1,4
- L7: 2,0 (thêm 6 phút cho lời giải 2, thử ăn gian, ★3, Sâu)
- L8: 1,9 (thêm 4,5 phút ★3 nhưng thất bại)
- L9: 1,0 (thêm 1,5 Sâu); L10: 1,2 (thêm 1,2)
- L11: 2,2; L12: 5,3 (thêm 2,6 Sâu)

## 3. Khó chịu, xếp theo mức nghiêm trọng

1. **Cơ chế bị giấu, không có trang phím tắt riêng cho nhà máy.**
   - L5 đòi "tay LỌC" nhưng không thấy ở đâu. Phải bấm E, hoặc bấm lần hai vào công cụ, mới mở menu con Tay/Tay lọc và chọn loại món (33k, 33m).
   - Phím `?` chỉ hiện phím của thế giới 3D.
   - Những phím phải tự mò: R xoay, F lật tay gắp, E đổi biến thể, chuột phải ở chế độ Xem xoá ngay không hỏi, Ctrl+Z hoàn tác.
2. **Hướng xoay bị nhớ ngầm, cổng vào/ra khó đọc.**
   - Ô cuối của nét kéo hay quay sai hướng: L2 ghi đè ô tuyến chính thành ô quay vào tường (28f), L4/L12 quay ra chỗ trống (40l, 40r).
   - Mũi tên ghost bị hàng trên băng che.
   - Kho ở L7 chỉ chạy đúng 1 trong 4 hướng xoay, mà không thấy mặt nào là vào, mặt nào là ra (35u1–4).
3. **Không có chẩn đoán "vì sao tắc".** Cầu ở L8 ★3 không nhận hàng, tuyến dốc cũng 0/ph (36r, 36t). Bỏ cuộc sau khoảng 8 phút.
4. **Bảng dự đoán biến mất** khi mở danh sách màn (L2, 28b) hoặc bấm Esc bỏ qua thẻ tiêu đề (L4). Kết quả: mất sao.
5. **Bảng kết quả che giữa màn hình và bị "dính".** Esc không đóng được, nút X nhảy chỗ (36q), sửa xong vẫn hiện kết quả cũ (35l).
6. **Quảng trường:** quái đánh người chơi ngay trong khu hub (HP xuống 12, 17c–21c); không có bản đồ (phím M không làm gì); khung cổng trông như cửa nhưng là vật cản.
7. Màn bị khoá không có ổ khoá, bấm vào cũng không báo gì.
8. Vùng phủ cột điện gây hiểu nhầm ở L11: máy nằm trong hình thoi mà vẫn "chưa nối" (39g).
9. Ô lưới nhỏ (35–45 px) cộng phối cảnh làm nét kéo hay lệch một cột.
10. Không xoá được hàng kẹt trên băng: nút ⟳ không xoá, băng có sẵn trước bến không gỡ được (33o).

## 4. Lỗi

| # | Màn | Lỗi | Ảnh |
|---|---|---|---|
| B1 | L7 ★3 | Chấm sai. Lịch 18 kiện/6 s nhưng vẫn đòi "≥23/24 mỗi chu kỳ" (không thể đạt). Ghi "Chưa đạt" mà lại hiện ★★★; lời giải thích vẫn là 24−12 | 35w, 35x |
| B2 | L8 ★3 | Bố cục giao 0/ph nhưng bảng ghi "Bạn đoán 180 · mô phỏng: 120" và "min(180,240)=0"; câu hỏi tiếp còn hỏi "vì sao vẫn giữ 180" | 36k, 36p |
| B3 | L8 ★3 | Cầu không nhận hàng từ ô băng kề bên, không có thông báo lỗi nào | 36r |
| B4 | L4 ★3 | Giải thích sai số: "nguồn chỉ 120 nên đo được 150", công thức vẫn min(120,…) | 30w |
| B5 | L3 | Đáp án câu chuyển giao (ƯCLN(18;24)=6) in ngay phía trên câu hỏi | 29i |
| B6 | L2 | Bảng dự đoán mất sau khi mở/đóng danh sách màn | 28b |
| B7 | L7 | Gợi ý đổ lỗi "hai ô băng thẳng chỉ chứa 8 kiện" trong khi lỗi thật là kho xoay sai | 35v |
| B8 | L11 Sâu | Lỗi chính tả công thức "s = 800" (phải là 80/120) | 39i |
| B9 | L4 | Nhãn sống ở bến hiện 140–147/ph trong khi nguồn chỉ 120 | 30p |
| B10 | L8 | Tooltip đặt hầm ("6 ô logic = 6 s") cho biết đáp án dự đoán khi người chơi chưa trả lời | 36f |

## 5. Ăn gian: thử nhiều cách, không cách nào lọt

- Dồn hàng rồi đo ngay (L1): nhãn sống lên 13, điểm chính thức vẫn 12. Grader bắt được.
- Đệm đầy hoặc trạng thái tắc có sẵn (L5): grader chạy lại từ trạng thái sạch, chấm ra 30/30.
- Sửa bố cục trong lúc đo (L7): việc chấm gần như tức thì, tính trên ảnh chụp bố cục. Bố cục hỏng thì ra 0.
- Hoàn tác, xoá bố cục, dán blueprint đều không làm lệch được kết quả.

Kẽ hở nằm ở độ khó, không ở grader:
- L7 Sâu đã cho sẵn công thức Wq trong đề, chỉ việc thay số.
- L10 Sâu và L4 Sâu đạt luôn với lời giải chính, không phải sửa gì.

## 6. Dấu hiệu nhàm chán

- L1–3 và L6: mỗi màn dưới 2 phút, không bỏ qua được vì màn khoá tuần tự.
- L7: lời giải 2 ô thắng mọi trục. Băng vòng thua hết (tồn đỉnh 36 so với 13, P95 35 s so với 12 s, C 24 so với 5).
- Phần lớn thời gian đổ vào sửa ô cuối và hướng xoay, không phải vào thiết kế.
- Xưởng tự do ít công cụ và không có mục tiêu, nên không có lý do quay lại.

## 7. Dự đoán, đáp án và điều học được

- Khớp: L1 12; L3 3 và 6; L4 150; L5 30; L6 15/27; L7 12 (tồn đỉnh thực 13); L7 Sâu Wq 0,75 (đo 0,734, Lq = λWq khớp); L9 0; L10 20; L11 12; L12 240 và 360.
- Sai L8: đoán 5 s, đúng là 6 s. Cặp vượt cách d ô tốn d+1 ô logic. Đường dài chỉ thêm trễ và tồn kho, không làm giảm dòng.
- Sai L12 Sâu: đoán ca xấu nhất 360 theo luồng tĩnh, thực đo 330. Bộ chia luân phiên cộng áp lực ngược mất khoảng 30/ph — điều thật sự học được.
- Biến thể Sâu: dạy tốt ở L9 (điểm khớp, 2-liên thông, tự thiết kế và tối ưu số cột) và L12 (luồng cực đại / lát cắt cực tiểu có sự cố); L7 (M/D/1, Little) chỉ là câu đố thay số; L4 và L10 Sâu quá dễ; L11 (QHTT) chưa thử.

## 8. Độ rộng bản đồ và đa dạng cách chơi

- Đủ chỗ cho kiến trúc khác nhau: L8, L9, L12 (L12 có ≥ 3 kiến trúc).
- L10 có đánh đổi Pareto thật: hai mạng độc lập + gió mới (C 38, F 7, điện mới 80 W) so với một mạng + guồng 40 W (C 42, F 11, điện mới 40 W).
- L7: bản đồ to nhưng thừa, kho thắng tuyệt đối.
- Tab So sánh nhiều trục đặt cạnh 3 lời giải đã kiểm chứng là điểm mạnh nhất cho người thích tối ưu.
- Endgame mỏng: có kỷ lục từng trục, ★3/Sâu, phòng co-op (tạo được mã phòng, chưa thử với người thứ hai), nhưng Xưởng tự do quá nghèo.
- Lưu và blueprint chạy được (tự lưu; Chọn vùng → Lưu vùng, copy, dán bóng ma; xuất `.mnsave`). "Bố cục trống" xoá sạch không hỏi xác nhận, Ctrl+Z cứu được.

## 9. Top 10 đề xuất

1. Lớp gỡ lỗi cho từng ô ("vì sao tắc", cổng hướng nào, nhận loại gì) và tô đỏ ô cuối tuyến không nối vào đâu.
2. Bảng phím tắt riêng cho nhà máy; hiện menu con biến thể (tay/tay lọc, hầm/cầu, gió/guồng) ngay khi chọn công cụ.
3. Hiện hướng xoay đang nhớ cạnh con trỏ; mũi tên ghost nổi trên hàng; ô cuối của nét kéo tự nối vào băng hoặc máy kề bên.
4. Vẽ rõ cổng vào/ra của máy và kho, kể cả lúc còn là ghost.
5. Sửa grader L7 ★3 và các mẫu giải thích ở L4/L8 ★3.
6. Không để bảng dự đoán biến mất, có chỗ mở lại; không in sẵn đáp án chuyển giao; tooltip L8 chỉ hiện số giây sau khi đã dự đoán.
7. Có bài kiểm tra vượt cấp hoặc báo lý do khoá màn.
8. Biến biến thể Sâu thành bài thiết kế thật (L7 thiết kế đệm theo chỉ tiêu P95; L10 không cho lời giải chính tự đạt).
9. Tạo đánh đổi thật ở L7 (kho có chi phí, hoặc ★3 "không dùng kho").
10. Quảng trường: quái không đánh trong hub, có bản đồ hoặc dịch chuyển nhanh, lời nhắc F của cổng hiện theo bán kính, nhãn cổng ghi rõ "Nhà máy"; Xưởng tự do có đủ công cụ và mục tiêu.
