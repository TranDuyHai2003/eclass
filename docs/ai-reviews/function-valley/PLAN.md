# Thung lũng Hàm số — nâng cấp "Nắn dốc, thả ván" (29/11/2026)

Nghiên cứu: `RESEARCH_CODEX.md`. Ảnh: `shots/`.

## 1. Chẩn đoán (kiểm tra trên trình duyệt, GPU thật)

Đo bằng Chrome headless (GPU), `/world/preview?p=b1`, lưới 8 px, phần tử trên cùng khác canvas và có nền / chữ = "bị che".

| Cỡ màn | UI che | Trong đó |
|---|---|---|
| 1280×720 | **35,4 %** | bảng Thung lũng ~28 % (cột phải cao trọn màn), toast hướng dẫn 5 % |
| 390×844 cảm ứng | **46,6 %** | bảng + toast hướng dẫn nằm đúng giữa màn — **che mất người lướt và đường ray**; cần điều khiển 3 % |

Chơi thử như học sinh:
1. **Không có mục tiêu.** Chỉ lướt trái / phải trên một đường cố định; không có gì để nhặt, không thắng, không thua.
2. **Độ dốc không ảnh hưởng gì.** Lướt cùng tốc độ dù lên hay xuống dốc → f′ chỉ là một con số dán trên đầu.
3. **Bốn thanh trượt a, b, c, d không có mục đích** và khó đoán (đổi a là cả đồ thị nhảy, khung còn tự co giãn theo chiều cao nên độ dốc nhìn thấy sai).
4. **"Bí ẩn" là câu đố trắc nghiệm trong bảng** (sương mù + chọn khoảng) — tách rời thế giới; luồng 5 bước ẩn sau một thẻ.
5. Máy quay bám sát người lướt → không thấy cả đường cong; đồ thị f′ mờ rơi khỏi khung.
6. Toast "WASD để đi · Space để nhảy" sai ngữ cảnh (khu này không đi / nhảy).

## 2. Vòng chơi chính

**Nắn dốc → đoán → thả → xem → sửa.**
- Đường ray = hàm bậc ba xác định bởi **hai điểm dừng** (tay cầm, nơi f′ = 0). Kéo tay cầm (lưới 0,5) → đường ray đổi ngay; nhãn tự gọi tên **cực đại / cực tiểu / thềm**.
- Bấm **Thả**: người lướt trượt trên đoạn [a; b] với đà v₀ của màn; gia tốc = trọng lực chiếu lên tiếp tuyến (f′ thật), ma sát nhẹ. **Mức đà** (đường gạch) = độ cao xuất phát + v₀²/2g: không bao giờ vượt.
- Kết quả hiện tại chỗ: tới cờ / dừng trong tổ / quay đầu / ngọc trượt / ray chạm mây gai. Sửa và thả lại, hình được giữ.
- **Hiểu toán = chơi được:** tổ chim chỉ giữ ván ở **cực tiểu** (đúng hoành độ); đỉnh phải thấp hơn mức đà; ngọc xanh chỉ tính nơi **f′ > 0**, đỏ nơi **f′ < 0**; ván trượt tuyết gãy khi **f′ > 0** → điểm dừng phải nằm **ngoài đoạn**; mây gai / mặt nước kiểm **GTLN / GTNN trên đoạn, gồm đầu mút**; thềm phẳng: cổng cần f′(0) = 0 mà không được leo → chỉ **nghiệm kép** (chập hai tay cầm) qua được.

## 3. Các dạng màn (giai đoạn 1: 8 màn, 3 chương)

| Chương | Màn | Ý toán | Ví dụ |
|---|---|---|---|
| 1. Đỉnh & đáy | Tổ chim | điểm cực tiểu (x, không phải y) | đỉnh khoá ở (−4; 3); kéo đáy về x = 1 |
| | Ngọc trên dốc | đồ thị đi qua điểm, đà | ngọc (0; 2), tới cờ |
| | Hai điểm dừng | cực đại / cực tiểu tự xác định | tổ ở x = 1,5, kéo cả hai |
| 2. Lên & xuống | Ngọc lên dốc | dấu f′ tại một điểm | ngọc xanh (1,5; −1) |
| | Lên rồi xuống | bảng dấu + − | xanh (−2; 0,5), đỏ (2; 0,5) |
| | Ván không leo | nghịch biến trên đoạn ⇔ điểm dừng ngoài đoạn | đoạn [−3; 3] |
| 3. Đoạn & bẫy | Mây gai | GTLN / GTNN trên đoạn, đầu mút | trần 2,5, nước −2,5 |
| | Thềm phẳng | f′ = 0 không đổi dấu ⇒ không cực trị | cổng tại x = 0 + không leo |

Mỗi màn đã quét toàn lưới (`tests/world/valleyLevels.test.ts`): thế ban đầu thua, lời giải mẫu thắng, bẫy thềm phẳng chỉ có lời giải chập.

## 4. Điều khiển

- **Máy tính:** kéo tay cầm; Tab / 1 / 2 chọn, mũi tên nhích 0,5; Space / Enter thả; R đặt lại; B bảng biến thiên.
- **Điện thoại:** chạm-kéo tay cầm (vùng chạm ~48 px, toạ độ nổi trên tay cầm); nút ◀ ▲ ▼ ▶ nhích khi đã chọn; không có cần điều khiển.

## 5. Bố cục (thế giới phải thấy được)

- Trên trái: một chip "← · Màn 3/8 · tên · ★★☆" + một dòng mục tiêu.
- Dưới giữa: thanh nút **Đặt lại · Thả · Bảng**; điện thoại: cùng thanh, sát vùng an toàn, + nút nhích khi đang chọn tay cầm.
- Bảng biến thiên: thẻ nhỏ góc dưới trái (máy tính), thu thành chip trên điện thoại; tự cập nhật theo tay cầm.
- Kết quả: thẻ nhỏ giữa trên (không che đường ray), lý do một dòng + ghim tại chỗ trong thế giới.
- Phát hiện / luyện tập: chip "✦" → tấm dưới gọn (≤ 46 % chiều cao điện thoại), chỉ mở khi người chơi bấm.
- Máy quay: khung cố định vừa cả đoạn, chừa phần bị HUD chiếm; khi thả thì nhích theo người lướt nhẹ (tắt khi giảm chuyển động).
- Mục tiêu: UI che ≤ 12 % (máy tính), ≤ 22 % (điện thoại).

## 6. Cảm giác

Nghiêng theo tiếp tuyến, vệt sáng sau ván, mũi tên tiếp tuyến + f′ khi chạy; ngọc nổ hạt mềm + chuông lên cao độ; dừng trong tổ: rung nhẹ + reo; hỏng: dấu ✕ và vòng tròn tĩnh tại chỗ, âm trầm. Không nhấp nháy; giảm chuyển động → không rung, máy quay đứng yên, nước tĩnh.

## 7. Tiến trình & máy chủ

- Sao / màn đã qua lưu cục bộ (`localStorage`), chỉ là tiến độ — **không phải phần thưởng**.
- Phần thưởng (năng lực, thuần hoá sinh vật) vẫn qua luồng có sẵn: `api.predict` → `api.request({mode:"discovery"})` → `api.submit` (đề theo seed, chấm ở máy chủ). Hết chương 1/2/3 → mở thẻ xác nhận phát hiện tương ứng (D_STILLPOINT / D_SLOPE_SIGN / D_FLAT_NOT_PEAK). Bài neo (ANCHOR) làm trong thế giới: chạm đường ray để đặt neo.
- Năng lực vẫn có tác dụng: Cảm Biến Leo tô ray xanh / đỏ theo dấu f′; Kính Đổi Dấu hiện vạch tại nơi f′ đổi dấu.
- Luyện tập sinh vật đã thuần: chip → tấm dưới, `ChallengePanel` như cũ.

## 8. Giai đoạn

1. **(làm ngay)** `lib/world/valleyLevels.ts` (dựng hàm từ điểm dừng, mô phỏng tất định, bảng biến thiên, 8 màn) + test; cảnh mới (đất theo đồ thị, ray, tay cầm kéo được, ngọc, tổ, cờ, mây gai, nước, cổng, mức đà, người lướt phát lại vết mô phỏng); HUD mới thay bảng che màn; luồng phát hiện / luyện tập gọn trong tấm dưới.
2. Máy chủ chạy lại màn (`levelId + tay cầm` → `simulate`) để trao năng lực theo màn; bóng ma lần thả trước; màn sinh theo seed cho sinh vật ôn tập.
3. Cầu tiếp tuyến (Toán 11), đọc bảng biến thiên có sẵn → dựng đường; phòng phân thức cho tiệm cận.
4. Hợp tác 2 người (mỗi người một tay cầm / người nắn + người thả, "sẵn sàng" cùng hình do máy chủ đóng dấu).
5. Mô hình Blender (khi CDN chạy lại): tổ chim, cờ, ván lướt, cổng cực trị, mây gai.

## 9. Kết quả giai đoạn 1 (đo lại cùng cách, Chrome headless GPU thật)

| Trạng thái | UI che (trước) | UI che (sau) |
|---|---|---|
| 1280×720, vừa vào khu | 35,4 % | **6,9 %** |
| 1280×720, đang xem kết quả lượt thả | 35,0 % (bảng Bí ẩn) | 10,1 % |
| 1280×720, mở thẻ xác nhận phát hiện | 35,0 % | 20,2 % (chỉ khi bấm chip) |
| 390×844 cảm ứng, vừa vào khu | 46,6 % — che người lướt | **12,9 %** — thấy trọn đoạn ray |
| 390×844, đang chọn tay cầm (nút nhích) | — | 13,4 % |
| 390×844, kết quả lượt thả | — | 18,6 % |
| 390×844, bài neo trong thế giới | — | 27,9 % (tấm dưới, máy quay chừa chỗ) |

(Dải tên khu lúc mới vào che thêm ~15 % trong vài giây rồi tự mờ — chung mọi khu, không tính.) Không phần tử nào phải cuộn.

FPS (1280×720, cùng máy, `__perf(4000)`): Thung lũng trước 31–49, sau **60** (96 lệnh vẽ, 224 k tam giác); Quảng trường sau 42 (không đổi mã).

Chơi thử tự động: kéo tay cầm bằng chuột thật và bằng chạm thật (lưới 0,5 đúng), Space thả, tổ chim qua màn ★★★; màn "Ngọc lên dốc" báo "Lỡ viên ngọc — tại x = 1,5 đường ray thấp hơn ngọc 0,9"; Lên rồi xuống, Mây gai, Thềm phẳng qua bằng lời giải mẫu; chip Phát hiện → dự đoán → bài neo của máy chủ: chạm hai điểm dừng trên ray → nộp → mở "Neo Móc"; không lỗi JS.

Ảnh: `shots/before-*.jpg`, `shots/after-*.jpg`.
