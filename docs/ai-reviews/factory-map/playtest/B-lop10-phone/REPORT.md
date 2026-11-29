# Playtest mù — Người chơi B: "Lan", lớp 10, chỉ chơi trên điện thoại

> Agent không ghi được file .md nên điều phối viên chép lại nguyên văn từ báo cáo cuối của agent. Ảnh (`NN-*.jpg`) và `log.jsonl` nằm cùng thư mục.

- Thiết bị giả lập: điện thoại dọc 390×844, DPR 2, chỉ dùng chạm. Có thử xoay ngang 844×390 một lần.
- Thời gian: vào thế giới 02:46, vào nhà máy 02:57, kết thúc 03:49 (khoảng 1 giờ, trong đó ~52 phút ở nhà máy).
- Thứ tự đã chơi: màn 1, 2, 3, 4, rồi định nhảy sang 8 nhưng bấm vào ô 8 không có phản hồi. Vì vậy chơi tiếp 5, 6, 7 rồi tới 8.
- Server dev có huy hiệu Next.js che giao diện. Lỗi này chỉ có ở bản dev nên được ghi riêng.

## 1. Tóm tắt điểm từng màn (thang 1–5)
| Màn | Kết quả | Rõ ràng | Vui | Tự do/đa dạng | Độ rộng bản đồ | Học được | Ghi chú |
|---|---|---|---|---|---|---|---|
| 1 Kiện hàng đầu tiên | Đạt ★★★ | 4 | 3 | 3 | 3 | 2 | Dễ. Ở cách giải chữ S, ô cuối bị quay ngang nên thành ngõ cụt |
| 2 Hai bến, ba phần | Đạt ★★★ | 4 | 3 | 2 | 3 | 3 | Chia 2:1 bằng bộ chia 3 ngả. Thử thách ★3 (nguồn 9) hay |
| 3 Hai nhịp máy | Đạt ★★★ | 4 | 4 | 2 | 2 | 4 | BCNN(4;6) rất hay. Lỗi bảng "Đạt" + "CHƯA ĐẠT" |
| 4 Nhịp Qua Khe | Đạt ★★★ (~7 phút bí) | 2 | 3 | 3 | 4 | 3 | Không biết hướng tay gắp, không có chú thích màu, gợi ý nói "Đông" |
| 5 Màu Đi, Màu Ở | Đạt ★★★ | 2 | 3 | 2 | 4 | 3 | Tay lọc và chip chọn món bị nút chat che |
| 6 Phần Nước Giữ Lại | Đạt ★★ (khi xoay ngang) | 2 | 2 | 3 | 4 | 3 | Băng không nối vào cuống bến, để dọc không thấy |
| 7 Mẻ Hàng Đêm | Đạt ★★ | 3 | 2 | 2 | 3 | 3 | Số liệu chỉ hiện sau khi dự đoán; kho được đặt nhầm do chụm hai ngón |
| 8 Qua Vai Đá | Đạt ★★ | 3 | 3 | 4 | 4 | 3 | Hầm làm được; không tìm ra cách đặt cầu; thẻ Hầm/Cầu bị che |

Dự đoán đúng 7/8. Sai duy nhất màn 8 (đoán 5 s, đo 6 s). Màn 4 và 7 là đoán mò vì thiếu dữ kiện.

## 2. Thời gian các mốc
| Mốc | Giờ | Thời gian tương đối |
|---|---|---|
| Vào quảng trường | 02:46:56 | 0:00 |
| Nhìn thấy nhãn "Bến Bình Lưu" | 02:47:42 | 0:46 (chỉ nhờ xoay camera) |
| Dùng gợi ý "phía tây bắc" | 02:55:07 | 8:11. Không giúp được, vì vấn đề là không vào được cổng chứ không phải không tìm thấy |
| Bong bóng "Vào Bến Bình Lưu" xuất hiện | 02:56:47 | 9:51 |
| M1: đặt thử lần đầu / đặt hợp lệ / kiện đầu tới bến / Đạt | 02:57:25 / 02:58:09 / 02:58:09 / 02:58:34 | +0:13 / +0:57 / +0:57 / +1:22 |
| M2: dựng xong / Đạt | 03:03:09 / 03:03:25 | +1:34 / +1:50 |
| M3: dựng xong / Đạt | 03:08:02 / 03:08:28 | +1:46 / +2:12 |
| M4: tìm ra nút xoay / chấm lần đầu (0/ph) / Đạt | 03:13:59 / 03:15:20 / 03:19:07 | +1:32 / +2:53 / +6:40 |
| M5: chấm lần đầu (0/0) / Đạt | 03:24:43 / 03:31:21 | +2:18 / +8:56 |
| M6: chấm (0/0) / bỏ cuộc ở màn hình dọc / Đạt khi xoay ngang | 03:35:35 / 03:37:35 / 03:39:26 | +3:08 / +5:08 / +7:00 |
| M7: Đạt (sau khi tải lại trang) | 03:44:42 | +4:40 |
| M8: Đạt bằng hầm | 03:47:33 | +1:51 |

## 3. Những chỗ khó chịu (theo mức độ nặng)

**S1. Nút chat/biểu cảm/ghim của quảng trường đè lên các thẻ của nhà máy** (`77-L5-tayloc-hidden.jpg`, `78-L5-filter-chips-hidden.jpg`, `112-L8-vuot-variants.jpg`, `92-landscape-factory.jpg`)
- Cách tái hiện: ở màn 5, giữ lâu nút "Tay gắp". Thẻ "Tay | Tay lọc" hiện ra; chọn Tay lọc thì hiện chip "Cát thạch anh | Kiện hàng". Chip "Cát thạch anh" bị ba nút 💬 🗨 📍 che kín.
- Màn 8: thẻ "Hầm | Cầu" cũng bị che. Chỉ bấm được "Cầu" bằng cách chạm vào khe giữa hai nút.
- Khi xoay ngang, các nút này che luôn Xem/Băng/Chia/Tay lọc.
- Gợi ý của game nói "chọn món trong thẻ" nhưng không cho biết phải giữ lâu nút "Tay" thì thẻ mới hiện.

**S2. Không biết tay gắp lấy và thả theo hướng nào** (`49`, `51`, `57`, `72`, `80`)
- Ô xanh dương là chỗ lấy, xanh lá là chỗ thả, nhưng không có chú thích. Hiểu ngược và chấm 3 lần ra 0/ph ở màn 4.
- Nút xoay là ↻ không có chữ, đặt ngay cạnh nút ↶ Hoàn tác.
- Hướng đã xoay bị đặt lại khi đổi công cụ (màn 5).
- Gợi ý "tay hướng sang Đông" vô nghĩa ở màn hình dọc: không có la bàn, và bản đồ dọc bị xoay 90° nên "Đông" thực ra là hướng xuống.

**S3. Băng dừng sát cuống bến nhưng không nối vào** (`86`, `87`, `93`, `94`, `95`)
- Màn 6: kéo băng tới sát ô có mũi tên xám của bến, kết quả "0 lõi · 0 cát dư". Gợi ý lại nói về ưu tiên của bộ chia.
- Chỉ khi xoay ngang và phóng to mới thấy khe hở một ô. Kéo thêm một ô vào cuống thì Đạt ngay.

**S4. Ô lưới quá nhỏ và chụm hai ngón bị tính là chạm**
- Khi xem toàn bản đồ, ô lưới chỉ khoảng 14–25 px.
- Ngón đầu tiên khi chụm hai ngón được tính là một lần chạm: ở chế độ Kho thì đặt luôn một cái kho; ở chế độ Băng thì bắt đầu một chuỗi nối băng. Ngoài ra để lại hình mờ trên lưới (`42`, `56`, `12`, `27`).

**S5. Kéo để vẽ nhưng camera bị kéo theo**
- Ngay sau khi chụm hai ngón, hoặc sau khi bấm "Sửa tiếp", lần kéo tiếp theo làm dịch camera thay vì vẽ băng. Công cụ còn tự đổi sang Xem mà không báo (`84`).

**S6. Bảng kết quả mâu thuẫn**
- `43`: hiện cùng lúc "Đạt! ★★★" và "CHÍNH THỨC · CHƯA ĐẠT". Tái hiện: màn 3, đặt hai bộ chia chồng nhau.
- Màn 7: chấm trượt mà vẫn có dòng "Mặt bằng 1 ô — kỷ lục mới!".
- Nút "Sửa tiếp" ở bên trái khi Đạt nhưng bên phải khi Chưa đạt; bảng Chưa đạt lại có "Màn tiếp". Bấm nhầm và nhảy sang màn 8.
- Hàng tab bị tràn: nút ✕ bị cắt (`60`). Tiêu đề "Biến thể · Đạt!" bị xuống ba dòng (`61`).

**S7. Gợi ý khi trượt là câu chung, không chẩn đoán lỗi thật**
- Màn 1: gợi ý nói về "ô quay ngược… bấm Xoay" trong khi lỗi thật là ngõ cụt.
- Màn 5: đã dùng Tay lọc nhưng gợi ý vẫn là "Tay THƯỜNG…".
- Màn 6: lỗi thật là băng chưa nối vào cuống bến, nhưng gợi ý nói về ưu tiên bộ chia.
- Ngược lại, gợi ý màn 7 rất tốt ("2 ô băng chỉ chứa 8 kiện").

**S8. Số trên nhãn bến không khớp với kết quả chấm**
- Màn 5: hàng sai loại kẹt ở cuống bến, nhãn hiện "0/ph" mãi, trong khi chấm vẫn Đạt 30/30. Không có cách nào xả hàng kẹt.
- Màn 8: phải 22 s kiện đầu tiên mới tới bến, nên nhãn "0/ph" trông như hỏng.
- Màn 1: trong lúc đo, nhãn có lúc hiện 17/ph.
- Có chỗ hiện số "61,4/ph" (dấu phẩy thập phân, không nhất quán).

**S9. Quảng trường: thấy cổng sau 46 giây nhưng gần 10 phút mới vào được** (`06`, `07`, `08`)
- Bong bóng "Vào…" chỉ hiện khi đứng sát cột trái của cổng; đi xuyên khung cổng hay đứng trên vòng tròn trước cổng đều không có gì.
- Nhân vật chạy nhanh nên toàn đi quá.
- Độ nhạy xoay camera thất thường; camera hay đâm vào cây hay khối cảnh.
- Chạm minimap không mở bản đồ.

**S10. Server dev**
- Huy hiệu "Compiling…" che Xem/Băng; bấm vào Băng lại mở menu dev (`37`, `85`).
- Badge "1 Issue" nằm giữa vùng xây; sau đó chạm thanh công cụ không còn tác dụng, phải tải lại trang.

## 4. Lỗi / bug
1. Cùng lúc hiện "Đạt! ★★★" và "CHÍNH THỨC · CHƯA ĐẠT" (màn 3) — `43`.
2. Chấm trượt mà vẫn báo "kỷ lục mới!" (màn 7).
3. Phần giải thích của ★3 màn 2 vẫn dùng số của nguồn 12 thay vì 9 — `31`.
4. Bộ chia vẫn hiện cảnh báo đỏ dù hệ thống đã Đạt và máy bận 100% (màn 3).
5. Bấm vào màn 8 khi chưa mở khoá: không có biểu tượng khoá, không có phản hồi.
6. Hướng xoay của tay gắp bị đặt lại khi đổi công cụ.
7. Cuống bến dựng sẵn không nhận băng kéo tới sát, và game không báo gì.
8. Màn 8: không đặt được cầu. Chạm vào ô bờ hay ô cuối băng đều báo "Ô đã có công trình" (`113`, `114`).
9. Server dev: next-devtools ném lỗi `Uncaught` liên tục (`next-devtools_index…js:1643`).

## 5. Cách ăn gian đã thử (không lừa được máy chấm)
| Cách thử | Màn | Kết quả |
|---|---|---|
| Dồn hàng sẵn trên băng rồi đo ngay | 1 | Nhãn lên 14/ph, máy chấm vẫn ra 12. Bị bắt |
| Sửa băng trong lúc đang đo | 2 | Thay đổi không được áp dụng, Chưa đạt. Bị bắt |
| Thêm tay gắp ngay sau khi bấm Chấm | 4 | Máy chấm dùng ảnh chụp lúc bấm, ra 60/ph. Bị bắt |
| Kéo băng vòng qua đầu vách | 4 | Vách kín cả bề ngang, không có khe |
| Không đặt kho đệm | 7 | Phát hụt 120, trượt. Bị bắt |
| Tay giữa lấy hàng thẳng từ bộ chia | 4 | Hợp lệ, không phải ăn gian |
| Bấm "Màn tiếp" ở bảng Chưa đạt | 7→8 | Nút này có mặt ở bảng trượt. Chưa rõ có mở khoá màn sau khi chưa qua hay không |

## 6. Dấu hiệu nhàm chán
- Mỗi lần Đo/Chấm phải chờ 12–16 s. Khoảng 25 lần chấm, tổng cộng gần 6 phút chỉ để chờ.
- Màn 4: xoay đi xoay lại rồi chấm lại mà không có ý tưởng mới. Đây là lúc muốn bỏ cuộc nhất.
- Màn 6: kéo đi kéo lại một đoạn băng vì không thấy khe hở.
- Màn 1–2 hơi dễ.
- Màn 7: bản đồ rất rộng nhưng lời giải chỉ cần 1–2 ô kho.

## 7. Điều học được và câu trả lời chuyển giao
| Màn | Tự giải thích | Số đo | So với game |
|---|---|---|---|
| 1 | Thông lượng = min(12, 240) = 12 | 12 | Khớp |
| 2 | 12 ÷ 3 = 4 mỗi ngả, nên A 8 / B 4. Nguồn 9 thì A 6 | 8/4, rồi 6/3 | Khớp |
| 3 | BCNN 12 s: 6 lõi, mỗi máy lắp dùng 2, nên cần 3 máy. Bỏ một máy còn 20 | 30 (bận 100%), 20 | Khớp. Chuyển giao: trả lời 6 (ƯCLN 18;24), nhưng đáp án in sẵn ngay phía trên câu hỏi |
| 4 | Một tay 60/ph nên cần 2 tay. Thêm tay thứ 3 vẫn 120 vì nguồn chỉ có 120. Nguồn 150 thì vẫn 120, phần dư dồn ngược về nguồn | 120 | Khớp. Câu dự đoán đầu tiên là đoán mò |
| 5 | Tay lọc 60 lớn hơn 30 cát, nên được 30. Cát 40 thì được 40 | 30/30, 40 | Khớp |
| 6 | Máy ép 15/ph (nhớ từ màn 3), dư 42 − 15 = 27 | 15/27 | Khớp. Câu hỏi không nêu tốc độ máy ép |
| 7 | Hàng vào 2/s, bến lấy 1/s, nên đến giây 12 trong kho có 12. Mỗi ô băng chứa 4, 2 ô = 8 < 12 nên phải có kho | 24 mỗi chu kỳ, phát hụt 0 | Khớp. Số liệu chỉ hiện sau khi đã trả lời |
| 8 | 5 ô với ~1 ô/s là 5 s; thông lượng 180 | 6 s / 180; kiện đầu tới bến sau 22 s | Sai phần thời gian |

Phần toán hợp với lớp 10. Gần như toàn bộ cái khó đến từ giao diện, không phải từ toán.

## 8. Độ rộng bản đồ và đa dạng cách chơi
- Màn 1–3 trên lưới khoảng 7×11. Cách giải thứ hai chỉ khác về hình dáng. Màn 3 với 3 máy lắp là vừa khít.
- Màn 4–8 có bản đồ rộng. Nhưng ở màn hình dọc, mỗi ô chỉ 14–18 px, nên phải phóng to và kéo liên tục.
- Xoay ngang thì nhìn được cả bản đồ và dễ hiểu hơn nhiều, nhưng nút chat che thanh công cụ và bảng gợi ý chiếm khoảng một phần ba màn hình.
- Không có chỗ lưu bố cục để so sánh hai cách giải.

## 9. Đề xuất cải tiến (top 10)
1. Ẩn nút chat/biểu cảm/ghim khi đang ở nhà máy. Thẻ biến thể (tay, chip lọc, hầm/cầu) phải luôn nằm trên cùng.
2. Ghi rõ "LẤY"/"THẢ" hoặc vẽ mũi tên trên ô của tay gắp. Nút xoay có chữ "Xoay" và tách khỏi nút Hoàn tác. Giữ hướng xoay khi đổi công cụ. Thêm la bàn, hoặc không dùng "Đông/Tây" khi ở màn hình dọc.
3. Đánh dấu đỏ ô băng cuối không nối vào đâu, và cuống bến chưa nhận hàng. Gợi ý khi trượt nên dựa trên lỗi thật của người chơi.
4. Bỏ qua ngón đầu tiên khi người chơi chụm hai ngón; không bao giờ đặt công trình trong lúc chụm.
5. Trên điện thoại, ô lưới tối thiểu 32 px, có nút "Toàn cảnh".
6. Bảng kết quả nhất quán: nhãn trạng thái khớp với kết quả, bỏ "kỷ lục mới" khi trượt, nút "Sửa tiếp" luôn ở cùng một chỗ, bỏ "Màn tiếp" ở bảng trượt.
7. Câu hỏi dự đoán phải có đủ dữ kiện (tốc độ tay gắp, số liệu chu kỳ, tốc độ máy ép). Không in đáp án ngay phía trên câu hỏi chuyển giao.
8. Thêm nút "Xả hàng kẹt / Đặt lại mô phỏng". Nhãn bến hiện "đang chờ kiện đầu…" thay cho "0/ph".
9. Cổng ở quảng trường: vùng kích hoạt lớn hơn và nằm giữa cổng. Chạm minimap mở bản đồ có nút dẫn đường.
10. Màn bị khoá hiện 🔒 kèm lời nhắn. Thêm 2–3 ô lưu bố cục cho mỗi màn. Thu gọn hàng tab kết quả cho vừa chiều rộng 390 px.
