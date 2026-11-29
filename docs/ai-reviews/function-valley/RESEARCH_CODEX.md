# Thung lũng Hàm số — nghiên cứu (Codex, 29/11/2026)

Hai lượt Codex (`--search`, chỉ đọc, suy luận cao), không đọc mã nguồn. Đây là bản tóm tắt tiếng Việt; nguồn ở cuối mỗi mục.

## 1. Bài học từ các game đồ thị

| Game | Động từ cốt lõi | Mượn gì |
|---|---|---|
| SineRider, Line Rider | viết / vẽ địa hình → thả xe trượt | hình dạng đường quyết định kết quả; thả lại ngay, giữ nguyên chỉnh sửa |
| Graphwar | ngắm bằng đồ thị | đồ thị là quỹ đạo, chướng ngại buộc chọn hình dạng |
| Desmos Marbleslides | sửa hàm → thả bi → bi nhặt sao | mục tiêu nằm trên đồ thị, sao hiện tiến độ |
| Desmos Polygraph / Card Sort | hỏi câu phân biệt, ghép biểu diễn | từ vựng cho hợp tác ("có cực đại không?") |
| Opus Magnum | dựng → chạy → sửa | chấp nhận mọi lời giải đúng; tối ưu là tuỳ chọn |
| Baba Is You | luật nằm trên vật | luật của trạm / ngọc phải nhìn thấy ngay trên vật |
| Tiny Wings, Alto, Slopes | dốc xuống = tăng tốc | cảm nhận tiếp tuyến qua chuyển động thật |
| Poly Bridge, Cut the Rope, Angry Birds | thử → hỏng → xem chỗ hỏng | đánh dấu đúng điểm gây hỏng, quỹ đạo lần trước |

Phép thử thiết kế: *học sinh có dùng một ý toán để lên kế hoạch thay đổi kết quả không?* (Habgood & Ainsworth 2011: lồng toán vào luật chơi cho hiệu quả học tốt hơn.)

Nguồn: sinerider.com · graphwar.com · linerider.com · blog.mrmeyer.com/2015/marbleslides-is-here · zachtronics.com/opus-magnum · hempuli.itch.io/baba · ujem.games/games/slopes · tecfa.unige.ch (Habgood & Ainsworth 2011, PDF).

## 2. Ba vòng chơi ứng viên → chọn "Nắn dốc, thả ván"

1. **Nắn dốc · thả ván (chọn).** Kéo hai điểm dừng (f′ = 0) → hàm bậc ba duy nhất; thả người lướt; trạm / ngọc / tổ phản ứng theo hình học thật (dấu f′, cực trị, giá trị trên đoạn). Một thao tác vừa đọc, vừa dựng, vừa so sánh đồ thị.
2. Thả trôi theo đà: chọn chỗ thả trên đồ thị cố định — dùng làm thử thách phụ.
3. Cầu tiếp tuyến: trượt điểm tiếp xúc để cầu thẳng chạm bệ đích — đưa vào giai đoạn sau.

Ghi chú: hàm bậc ba không có tiệm cận → tiệm cận học ở một "đường ray phân thức" riêng (giai đoạn sau).

## 3. Ánh xạ chương trình GDPT 2018 (Toán 11–12)

| Yêu cầu cần đạt | Cơ chế | Ngộ nhận nhắm tới |
|---|---|---|
| Toán 11: ý nghĩa hình học của đạo hàm, phương trình tiếp tuyến | mũi tên tiếp tuyến dưới chân; (sau) cầu tiếp tuyến | độ dốc = độ cao / = tốc độ |
| Toán 12: dấu f′ ⇒ đồng biến / nghịch biến; bảng biến thiên | ngọc xanh (f′ > 0) / đỏ (f′ < 0) xét tại hoành độ của ngọc, không theo chiều đi; bảng biến thiên sống | "đi sang phải là đồng biến"; mọi nghiệm f′ là cực trị |
| Cực trị: f′ đổi dấu | tổ chim = cực tiểu (f′: − → +); thềm phẳng (nghiệm kép) không giữ được ván | f′ = 0 ⇒ cực trị |
| GTLN / GTNN trên đoạn | mây gai / mặt nước kiểm cả đoạn, gồm hai đầu mút | quên đầu mút; cực trị địa phương = GTLN |
| Tiệm cận, khảo sát đồ thị (bậc ba, phân thức) | (sau) phòng đồ thị phân thức, đặt đường gạch tiệm cận | mép khung là tiệm cận; đồ thị nối qua cực |

Đề THPT 2025: 12 câu nhiều lựa chọn, 4 câu đúng/sai 4 ý, 6 câu trả lời ngắn — luyện tập giữ đúng ba dạng này (đã có trong `generators.ts`).

Nguồn: Chương trình GDPT 2018 môn Toán (TT 32/2018) · navi.edu.vn (CT Toán 12, tr. 93–94) · moet.gov.vn (hướng dẫn Toán 11) · vqa.moet.gov.vn (cấu trúc đề 2025) · giaoducthoidai.vn (đề 2025).

## 4. Điều khiển và bố cục

- **Máy tính:** kéo tay cầm bằng chuột; Tab chọn, mũi tên nhích 0,5; Enter/Space thả. Máy quay cố định khung cả đoạn khi chỉnh.
- **Cảm ứng:** vùng chạm ≥ 44–48 px quanh dấu nhỏ; bắt lưới 0,5; toạ độ hiện ngay trên ngón tay; chạm chọn + nút nhích khi hai tay cầm gần nhau. Không có cần điều khiển trong khu này.
- **Tham số hoá:** mặc định hai điểm dừng (x₁; y₁), (x₂; y₂) — xác định duy nhất hàm bậc ba; hệ số a, b, c, d chỉ để xem; nghiệm kép: chập hai tay cầm.
- **Ngân sách điểm ảnh:** 1280×720 — ~52 px mục tiêu + tiến độ trên, ~64 px nút dưới, phần còn lại cho thế giới. 390×844 — ~56 px mục tiêu, ~104 px nút dưới + vùng an toàn, bảng biến thiên gọn khi cần, không cuộn trang. Thả là thu bảng.
- Các game tham khảo (SineRider, Marbleslides, Opus Magnum, Poly Bridge, Mini Motorways, Monument Valley, Cut the Rope, Angry Birds): mục tiêu trên đồ thị, nút chạy / làm lại gom một cụm sát mép, lỗi đánh dấu tại chỗ hỏng.

Nguồn: w3.org/TR/WCAG22 (kích thước đích chạm, thao tác kéo) · store.steampowered.com (Opus Magnum, Poly Bridge 3) · dinopoloclub.com · ustwogames.co.uk · zeptolab.com · rovio.com.

## 5. Vật lý và cảm giác

- Người lướt bám đường: v̇ = −g·f′/√(1+f′²) − c·v; bước cố định; ma sát nhẹ; nằm trong đáy thì tăng cản để dừng trong 2–4 s.
- **Mức đà** (đường gạch): f(x₀) + v₀²/(2g) — không bao giờ lên cao hơn (ma sát chỉ làm thấp đi). Đây là cách nói "giá trị cực đại phải thấp hơn mức đà" bằng hình.
- v₀ do màn quy định (không phụ thuộc lúc bấm) → kết quả lặp lại được, máy chủ chạy lại được.
- Hỏng: ghim đúng chỗ (điểm quay đầu, ngọc trượt, chỗ ray chạm mây gai) + một lý do ngắn; giữ hình cũ để sửa.
- Nghiêng theo tiếp tuyến, vệt mờ, cao độ âm theo tốc độ; không nhấp nháy (WCAG 2.3.1: ≤ 3 lần/giây — mục tiêu 0); giảm chuyển động: máy quay cố định.

Nguồn: box2d.org (bước cố định) · w3.org/TR/WCAG22 (2.3.1, 2.3.3).

## 6. Hợp tác (giai đoạn sau)

- Người nắn dốc + người đọc bảng / thả ván; đổi vai mỗi màn (kiểu Keep Talking: thông tin bất đối xứng).
- Mỗi người giữ một tay cầm; cả hai bấm "sẵn sàng" trên cùng một hình do máy chủ đóng dấu; sửa là huỷ sẵn sàng; chống phá: thả khoá hình, làm lại cần cả hai.
- Ping vào cột của bảng biến thiên / điểm cực trị (kiểu Portal 2).

Nguồn: keeptalkinggame.com · rinawehbe.ca (nghiên cứu co-op Portal 2) · team17.com (Overcooked) · blog.desmos.com (Polygraph).

## 7. Tránh

Tường chữ; câu đố trắc nghiệm sau khi chơi; bốn thanh trượt không mục đích; chấm điểm khó hiểu. Một mục tiêu trên màn; mở điều khiển khi nó giải được vấn đề; báo lỗi tại chỗ.

**Phần thưởng xác thực ở máy chủ:** gửi mã màn + tay cầm đã lượng tử hoá → máy chủ dựng lại hàm, kiểm giải tích + chạy lại mô phỏng bước cố định, trao năng lực một lần. Giai đoạn 1 giữ luồng phát hiện hiện có (đề sinh theo seed, chấm ở máy chủ); `lib/world/valleyLevels.ts` đã thuần + tất định để giai đoạn sau máy chủ chạy lại.
