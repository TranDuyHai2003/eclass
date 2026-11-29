# Playtest mù — Người chơi A: "Minh", lớp 7, máy tính 1280×720, chuột + bàn phím

> Agent không ghi được file .md nên điều phối viên chép lại nguyên văn từ báo cáo cuối của agent. Ảnh và `log.jsonl` nằm cùng thư mục.

Ngày 30/11/2026, 02:03–02:45 (khoảng 42 phút trong game). Màn chơi: 1 → 6, xem thêm màn chọn màn và Xưởng tự do.
Chrome headless có GPU thật, điều khiển bằng CDP và chỉ dùng chuột/bàn phím thật. Không đọc mã nguồn, không động vào trạng thái game.

> Lưu ý công cụ: trong Chrome headless, rê chuột không xoay được camera ở quảng trường. Camera chỉ tự xoay theo hướng nhân vật chạy.

## 1. Tóm tắt điểm số từng màn
| Màn | Kết quả | Sao | Rõ ràng | Vui | Tự do / đa dạng | Bản đồ đủ rộng | Học | Ghi chú |
|---|---|---|---|---|---|---|---|---|
| 1 Kiện hàng đầu tiên | Đạt sau 1:21 | ★★★ | 4 | 3 | 2 | 4 | 2 | Dễ, chủ yếu thời gian là chờ đo 15 s |
| 2 Hai bến, ba phần | Đạt sau 1:42 | ★★★ | 4 | 3 | 2 | 3 | 3 | Giới hạn 1 bộ chia nên chỉ có 1 kiểu lời giải |
| 3 Hai nhịp máy | Đạt sau 1:43 | ★★★ | 4 | 4 | 3 | 4 | 4 | BCNN hay; câu chuyển giao lộ đáp án |
| 4 Nhịp Qua Khe | 1★ 3:02, 2★ 4:55 | ★★★ | 3 | 5 | 4 | 4 | 4 | Lời giải không cần bộ chia rất "đã" |
| 5 Màu Đi, Màu Ở | Đạt sau 3:08 | ★★★ | 2 | 3 | 3 | 4 | 3 | Tay lọc bị giấu, mất 2–3 phút |
| 6 Phần Nước Giữ Lại | Đạt sau 1:22 | ★★★ (sao 3 cho quá dễ) | 2 | 3 | 1 | 4 | 4 | Có Tay lọc nhưng chấm bị từ chối |
| Xưởng tự do | Chơi thử 2 phút | — | 3 | 2 | 4 | 5 | 2 | Không có mục tiêu, không có tay gắp |

## 2. Thời gian các mốc
**Quảng trường:** bắt đầu tìm 02:07:10, tới cổng 02:13:41, khoảng 6,5 phút, không cần gợi ý.
- Giúp tìm ra: nhãn "Bến Bì…" bị thanh nút trên-phải che một nửa (`39-south`, `42-zoomout`, `47`), và cổng có hình con thuyền với mũi tên kiểu băng tải (`49`).
- Cản trở: không có bản đồ lớn (M hay bấm minimap đều không mở, bấm minimap còn làm nhân vật chém), kẹt giữa cột Bảo tàng (phải dùng "Kẹt? Về chỗ an toàn"), nhiệm vụ của Sương không nhắc tới nhà máy.
- Từ góc nhìn của Minh, cổng ở phía đông-bắc chứ không phải tây-bắc như sổ tay gợi ý.

| Màn | Sẵn sàng | Lần đặt hợp lệ đầu | Món đầu tới bến | Lần đo đầu | Đạt |
|---|---|---|---|---|---|
| 1 | 02:13:58 | +0:29 | +0:52 | +1:02 | +1:21 |
| 2 | 02:17:30 | +0:29 | +1:05 (phải đặt băng lên ô cửa bến) | +1:30 | +1:42 |
| 3 | 02:21:29 | khoảng +0:40 | khoảng +1:00 | +1:20 | +1:43 |
| 4 | 02:27:03 | +0:30 | khoảng +1:00 | +2:45 | 1★ +3:02 · 2★ +4:55 · 3★ khoảng +6:00 |
| 5 | 02:33:23 | khoảng +2:40 (tay lọc; trước đó lắp nhầm tay thường lúc +1:00) | — (cảnh chạy kẹt) | +3:05 | +3:08 |
| 6 | 02:39:52 | +0:40 | khoảng +1:10 | +1:20 | +1:22 |

## 3. Những chỗ khó chịu (xếp từ nặng đến nhẹ)
1. **Màn 6: Tay lọc có trên thanh công cụ nhưng chấm bị từ chối.** Báo "Không chấm được — … (filterInserter)" (`L6-14-alt-result.jpg`). Cách tái hiện: dùng Tay lọc (cát) gắp từ băng vào lò ép, băng chạy tiếp tới B, bấm Chấm. Cảnh chạy thật cho thấy thiết kế này hoạt động (`L6-16`). Bộ chia không có tuỳ chọn ưu tiên, nên biến thể ★3 (15/9) không có cách xây hợp lệ.
2. **Màn 5: Tay lọc bị giấu.** Nút chỉ ghi "Tay gắp"; phải bấm lần 2 mới hiện menu con Tay / Tay lọc / loại món (`L5-06-tool2.jpg`). Bảng thông tin của tay gắp không có chỗ chọn lọc (`L5-04`). Mất khoảng 2–3 phút.
3. **Hướng ghost nhớ theo lần kéo băng trước, không có dấu hiệu.** Màn 4: bộ chia đặt xuống quay mặt xuống nên không nhận hàng, không cảnh báo, phải Xoay 3 lần (`L4-05` → `L4-09-rot3`).
4. **Kéo băng ghi đè hướng ô cửa bến**, tạo vòng lặp làm bến nhận 0/ph (màn 3, `L3-14`, `L3-16-rot*`).
5. **Gợi ý chung chung hoặc chẩn đoán sai.**
   - Màn 1, lối chữ U: ô cuối chỉ lên trời nên kẹt, nhưng gợi ý bảo "chạm ô quay ngược…" (`L1-12`).
   - Màn 5, lời giải 2: dùng tay lọc nhưng thiếu ô băng chỗ thả, gợi ý lại nói "Tay THƯỜNG…" (`L5-25`).
   - Màn 3: gợi ý luôn là "Bộ chia 3 ngả…" bất kể lỗi gì.
   - Gợi ý tốt: màn 5 khi thật sự dùng tay thường (`L5-18`).
6. **Bảng kết quả mâu thuẫn hoặc dùng số cũ.**
   - Màn 2: "Đạt! ★★★" cạnh nhãn "CHÍNH THỨC · CHƯA ĐẠT" (`L2-15`).
   - "Dự đoán … — đúng!" vẫn hiện khi đo được 0.
   - Màn 5, biến thể: ô Thông lượng ghi 30 trong khi B nhận 40, công thức vẫn `min(30,…)`.
   - Màn 4, biến thể: vẫn ghi "nguồn chỉ 120".
   - Màn 6, biến thể nguồn 24: vẫn đòi "cát dư ≥ 26" và ghi "(= 42 − 12)" (`L6-10`).
7. **Bấm xuyên.** Màn 2: bấm Sửa tiếp hoặc đáp án khi cầm Băng thì đặt ô băng dưới bảng (`L2-13-stray`). Màn 5: menu con đổi vị trí (hàng y≈569 hoặc 617) nên bấm hụt xuống bản đồ (`L5-20`).
8. **Bố cục nhảy chỗ.** Vị trí nút công cụ đổi theo màn. Đáp án lúc ngang (màn 3), lúc dọc (màn 4, Minh bấm nhầm "1", `L4-14`). Nút "Sửa tiếp" và nút "Tiếp" của phần hướng dẫn di chuyển theo độ dài chữ.
9. **Đặt máy lên ô có băng:** băng đè được lên băng, nhưng bộ chia và tay gắp báo "Ô đã có công trình", phải Gỡ trước.
10. **Màn 1–3 chờ đo 15–18 giây** không có gì làm; màn 4 trở đi chấm gần như ngay.
11. **Cảnh chạy khác kết quả chấm.** Màn 5: món sai loại kẹt ở đầu bến, gỡ rồi vẽ lại băng không xoá được, cảnh chạy 0/ph nhưng Chấm vẫn ra Đạt 30/30 (`L5-12`).
12. **Thuật ngữ quá khó với lớp 7** ở tab So sánh: Vật tư C, Mặt bằng F, P95 đầu–cuối, Mốc kiểm chứng (`L4-12`). Lỡ tay vào chế độ "Sâu" ("Điều độ & công bằng…") không có bước xác nhận (`L4-23`).
13. **Quảng trường:** nhãn cổng bị thanh nút che; không có bản đồ lớn; tên gõ "Minh" nhưng thanh máu ghi "Lữ Khách" (`02-entered`).
14. Nút ↻ không có chú thích, bấm không thấy gì thay đổi (`L3-10`). Không nút nào trên thanh công cụ có chú thích khi rê chuột.

## 4. Lỗi
| # | Lỗi | Nơi | Ảnh |
|---|---|---|---|
| B1 | Tay lọc có trên thanh công cụ nhưng chấm bị từ chối ("filterInserter") | Màn 6 | `L6-14-alt-result.jpg` |
| B2 | Bấm nút trên bảng kết quả thì đặt ô băng ở dưới | Màn 2 | `L2-13-stray.jpg` |
| B3 | "Đạt! ★★★" cùng lúc với "CHƯA ĐẠT" | Màn 2 | `L2-15-mistake.jpg` |
| B4 | Sau câu ★3, nguồn giữ 9/ph và mục tiêu âm thầm đổi thành 6/3 | Màn 2 | `L2-15-mistake.jpg` |
| B5 | Ngưỡng, công thức, lời giải thích của biến thể không cập nhật | Màn 4, 5, 6 | `L6-10`, `L5-15b`, `L4-21` |
| B6 | "kỷ lục mới!" cho lượt chưa đạt | Màn 5 | `L5-18` |
| B7 | "Dự đoán — đúng!" khi đo được 0 | Màn 1, 3, 5 | `L1-12` |
| B8 | Thông lượng ghi 30 khi B nhận 40 | Màn 5 biến thể | `L5-15b` |
| B9 | Tên người chơi không hiện (thanh máu ghi "Lữ Khách") | Quảng trường | `02-entered` |
| B10 | Món sai loại kẹt ở bến, không xoá được | Màn 5 | `L5-10-filter` |

## 5. Cách ăn gian đã thử
| Thử | Cách tái hiện | Grader có bắt được không |
|---|---|---|
| Đo lúc kiện ứ đang xả | Màn 1, 3: để hàng dồn rồi sửa, bấm Đo ngay (số trên bến nhảy 28–33/ph) | **Có bắt.** Chính thức vẫn 12 và 30 |
| Bộ chia thứ 2 | Màn 2 | **Có chặn.** "Hết bộ chia (tối đa 1)" |
| Món sai loại có sẵn | Màn 5: lắp tay thường rồi đổi sang tay lọc, Chấm | **Công bằng** (grader mô phỏng lại từ đầu), nhưng cảnh chạy vẫn kẹt |
| **★3 mà không hiểu** | Màn 6: đoán sai 15/9, biến thể "Chưa đạt", trả lời đúng câu "vì sao" | **Không bắt.** Vẫn ★★★ (`L6-11`) |
| Lộ đáp án | Màn 3: "ƯCLN(18;24)=6" in ngay trên câu hỏi | Câu hỏi mất tác dụng |
| Bấm lại câu chuyển giao | Màn 4: bấm sai "1" rồi bấm "2" | Được tính đúng, không phạt, có thể dò đáp án |
| Sửa trong lúc đo | Màn 4 | Chưa kiểm được (lỡ vào chế độ Sâu) |

## 6. Dấu hiệu nhàm chán
- Màn 1–3: mỗi lần đo chờ 15–18 giây.
- Màn 2 chỉ có một kiểu lời giải; "lời giải khác" chỉ là vẽ đường khác.
- Đi lòng vòng ở quảng trường (vòng quanh đài phun nước 2 lần, kẹt cây, kẹt cột), gần như muốn bỏ.
- Xưởng tự do không có mục tiêu và không có tay gắp, sau 1 phút không biết làm gì.
- Không chán ở màn 4: đây là đỉnh điểm của buổi chơi.

## 7. Điều học được và câu trả lời chuyển giao
| Màn | Điều rút ra | Minh trả lời trước | Đối chiếu |
|---|---|---|---|
| 1 | min(12, 240) = 12; một ô ngược chặn cả tuyến | — | — |
| 2 | 12 ÷ 3 = 4, A 2 ngả được 8, B 1 ngả được 4 | Nguồn 9 → A = 6 | Đúng (đo A6, B3) |
| 3 | 30 lõi/ph ÷ 10 = 3 máy lắp; BCNN 12 s; bỏ 1 máy còn 20 | 18 lõi, 24 vỏ → 6 nhóm | Đúng, nhưng đáp án đã lộ |
| 4 | Mỗi tay 60/ph → cần 2 tay; nguồn 150 vẫn 120, 30 dồn về nguồn | 75/50 → 2 cửa; nguồn 150 → 120 | Đúng (bấm nhầm 1 lần) |
| 5 | Tay lọc nhặt đúng loại; cát 40 vẫn nhận đủ 40 (trần 60) | 40 | Đúng |
| 6 | 15 lõi / 27 cát dư; nguồn 24 thì bộ chia luân phiên cho 12/12, không phải 15/9 — ưu tiên khác luân phiên | Dư 0 khi máy cần 30 > 24; đoán 15/9 | 0 đúng; 15/9 sai với bố cục của mình, và đây là bài học hay nhất |

## 8. Độ rộng bản đồ và đa dạng cách chơi
- **Màn 1:** đủ chỗ làm đường vòng chữ U, nhưng lời giải này chỉ được 2★ (★3 đòi ≤ 2 ô mới).
- **Màn 2:** có chỗ, nhưng giới hạn 1 bộ chia khiến chỉ có 1 kiểu lời giải.
- **Màn 3:** đủ chỗ cho 2 kiểu: nhánh băng dài, hoặc máy lắp dính sát bộ chia thành khối 3×3.
- **Màn 4:** rộng; có 2 kiểu khác hẳn nhau (dùng bộ chia đi vòng, hoặc băng chạy dọc qua 2 ô lấy hàng). Tiêu chí ★2 vật tư ≤ 40 khuyến khích kiểu thứ hai. Thiết kế tốt.
- **Màn 5:** rộng; 2 kiểu (lọc cát xuống B, hoặc lọc kiện lên A), cả hai đều đạt.
- **Màn 6:** rộng nhưng không có cách hợp lệ thứ hai.
- **Xưởng tự do:** rộng nhưng thiếu tay gắp và mục tiêu.

## 9. Đề xuất cải tiến (top 10)
1. **Màn 6:** cho Tay lọc được chấm, hoặc bỏ khỏi thanh công cụ và thêm chế độ "ưu tiên ngả thẳng" nhìn thấy được cho bộ chia. Không lộ tên nội bộ trong câu báo lỗi.
2. **Đưa Tay lọc ra thanh công cụ** (nút riêng hoặc mũi tên ▾), cho đổi Tay ↔ Tay lọc trong bảng thông tin.
3. **Hiện hướng ghost thật rõ** (mũi tên lớn, chữ "R: xoay"), đặt lại hướng khi đổi công cụ, cảnh báo đầu vào sai hướng.
4. **Khoá hướng ô cửa bến**, hoặc cảnh báo khi ô này không hướng vào bến.
5. **Chẩn đoán đúng theo từng bố cục** (ô cụt, vòng lặp, ô thả trống, món sai loại); bỏ "Dự đoán — đúng" khi đo được 0.
6. **Sửa bảng kết quả:** tiêu đề khớp nhãn; biến thể cập nhật ngưỡng và công thức; không ghi kỷ lục cho lượt chưa đạt; ★3 chỉ cho khi biến thể đạt và hiểu đúng.
7. **Chặn bấm xuyên;** cố định vị trí thanh công cụ, menu con và nút đáp án.
8. **Thêm tua nhanh khi đo ở màn 1–3** (hoặc chấm tức thì); thêm nút "Xoá hàng trên băng / chạy lại cảnh".
9. **Câu chuyển giao:** không in đáp án phía trên; trả lời 1 lần hoặc trừ sao nếu bấm lại; đổi từ ngữ cho lớp 7; thêm bước xác nhận khi vào chế độ Sâu.
10. **Quảng trường:** bản đồ lớn (phím M) đánh dấu Bến Bình Lưu; không để thanh nút che nhãn cổng; nhiệm vụ dẫn tới nhà máy; hiện tên người chơi trên thanh máu.
