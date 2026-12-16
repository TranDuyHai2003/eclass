# Kế hoạch: Pháo Đài Pha Lê, lối chơi sâu hơn (đợt 16/12 đêm)

> Yêu cầu của Hải: "cải thiện logic game play, đồ hoạ map, nhân vật, quái, toà tháp, nghiên cứu sao cho gameplay mượt mà hấp dẫn cho các chế độ, test thật kỹ,
> tối ưu hiệu năng". Nguyên tắc giữ nguyên: Pha Lê chỉ có từ câu trả lời đúng; chưa thưởng xu.

## 1. Đang thiếu gì

| Thấy khi chơi | Hậu quả | Cách sửa |
|---|---|---|
| Ba bản đồ dùng chung một bộ 10 đợt, không báo trước đợt tới có gì | xây tháp theo thói quen, không phải tính | mỗi bản đồ một bộ đợt, bảng "Đợt tới" kèm gợi ý |
| Tháp chỉ nâng thẳng ba cấp | trận nào cũng kết thúc giống nhau | cấp 4 chọn một trong hai hướng |
| Trùm chỉ đi bộ, quái thường không có con nào đáng chú ý | ngồi xem | trùm có chiêu đọc trước được và chặn được; quái Tinh Anh |
| Từ đợt 4 trở đi người chơi ít việc giữa trận | chán | gọi sớm đợt kế lấy vàng, dập lửa cho tháp bị khống chế |
| Thắng xong là hết | không chơi lại | Phước Lành chọn 1 trong 3 sau đợt 3, 6, 9; chế độ Vô Tận |
| Đấu Pha Lê: lúc giao tranh chỉ xem | nhạt | xem mục 6 |

Tham khảo: diễn đàn và bài của nhà phát triển nêu ba điểm lặp lại: phải báo trước lúc nào được chọn nâng cấp, các lựa chọn phải khác nhau thật, và tránh khoảng chết
giữa hai đợt.

## 2. Luật mới của thủ thành

**Cấp 4, hai hướng** (130 vàng + 3 Pha Lê, chọn rồi không đổi):

| Tháp | Hướng 0 | Hướng 1 |
|---|---|---|
| Pháo Đá | Hoả Long: đạn rất to, để lại lửa cháy trên đường | Liên Thanh: bắn dồn dập |
| Tháp Sét | Bão Sấm: giật lan 8 con | Thiên Lôi: một tia cực mạnh, làm choáng |
| Tháp Băng | Bão Tuyết: làm chậm mọi quái trong tầm | Tim Băng: phát thứ tư đóng băng cả tốp |
| Tháp Nỏ | Nỏ Công Thành: bắn rất xa, xuyên giáp | Mưa Tên: bắn ba con một lúc |
| Vạc Độc | Axit: quái trong vũng mất giáp, chịu thêm sát thương | Vạc Vàng: quái chết trong vũng rơi thêm vàng |
| Trại Lính | Thánh Kỵ: rất trâu, tự hồi máu khi đánh | Cuồng Chiến: đánh lan, hồi quân nhanh |

Tệp mô hình: `thap/<tháp>-4a.glb` (hướng 0), `-4b.glb` (hướng 1). Trong engine `level` vẫn dừng ở 2, thêm `branch: 0 | 1`.

**Tinh Anh** (to hơn, có vương miện, nhiều máu, nhiều vàng): con chạy dẫn đầu làm cả bầy nhanh hơn; con trâu có khiên chặn 10 phát đầu; con bay chết thì tách thành ba.

**Chiêu của trùm**, luôn gồng trước khoảng 1 giây, Đóng Băng trúng lúc gồng thì chiêu hỏng:
- Heo Rừng Chúa: còn 70 % và 35 % máu thì húc, chạy nhanh gấp ba, hất lính.
- Hươu Sương: mỗi 9 giây hồi máu cho quái quanh mình.
- Golem Dung Nham: mỗi 8 giây ném đá lửa vào tháp đắt nhất trong tầm, tháp ngừng bắn 5 giây; chạm vào tháp để dập lửa ngay.

**Phước Lành**: sau đợt 3, 6, 9 chọn một lá. Hai lá đầu luôn chọn được, lá thứ ba mở khi đã đúng thêm 2 câu kể từ lần chọn trước (trả lời ngay lúc đó cũng được).

**Gọi sớm**: quái của đợt đã ra hết thì được gọi đợt kế ngay, thưởng vàng theo số quái còn trên đường. Không gọi được ở đợt có Phước Lành và đợt trùm cuối.

**Vô Tận**: thắng đợt 10 thì được đánh tiếp, đợt sau sinh tự động, khó dần, cứ 5 đợt một trùm. Lưu kỷ lục số đợt trên máy.

**Ưu tiên mục tiêu**: mỗi tháp chọn bắn con gần Pha Lê nhất hoặc con nhiều máu nhất.

## 3. Cân bằng

Giữ các mốc cũ trong `tests/phao-dai-sim.test.ts`. Thêm: mỗi hướng cấp 4 không lệch quá xa hướng kia; mỗi Phước Lành đều có ích nhưng không lá nào quyết định trận.
Công cụ `tests/tools/phao-dai-gia-tri.ts`.

## 4. Chia việc

| Phần | Ai | Tệp chính |
|---|---|---|
| Luật, bot, test, giao diện trận thủ thành | phiên chính | `lib/phao-dai/*.ts`, `GameView.tsx` |
| Mô hình tháp cấp 4, lính mới | agent tháp | `scripts/phao-dai-thap.py`, `thap/`, `Towers.tsx`, `tower-spec.ts` |
| Bản đồ, ánh sáng, quái, hình của Tinh Anh và chiêu trùm | agent cảnh | `Scene.tsx`, `Scenery.tsx`, `Actors.tsx`, `Fx.tsx` |
| Đấu Pha Lê | agent đấu | `lib/phao-dai/duel/`, `components/phao-dai/duel/` |
| Tranh lá Phước Lành, chân dung quái | agent tranh | `public/games/phao-dai/the/`, `quai/` |

## 5. Kiểm tra

Test luật và cân bằng, e2e hai chế độ, chụp ba bản đồ ở ba cỡ màn, đo khung hình ở mức Thấp với CPU chậm 4 lần, chơi trọn một trận bằng trình duyệt.

## 6. Kết quả (17/12)

Làm xong cả năm phần, ở máy, chưa đẩy.

**Cân bằng thủ thành** (40 đội tháp ngẫu nhiên, đo trước khi gộp hình; luật không đổi từ đó): mức Vừa không trả lời câu nào thì không thắng, đúng 50 % thắng 57–83 %, đúng 70 % thắng 73–93 %.
Mức Khó: 5–28 %, đúng 90 % thắng 68–88 %. Vô Tận trụ khoảng 25 đợt. Hai hướng của mỗi tháp lệch nhau chừng 10–20 %.

**Máy yếu** (mức Thấp, 844×390, CPU chậm 4 lần, đợt 9, 20 giây giao tranh):

| Bản đồ | FPS | Khung chậm nhất trong 99 % | Lệnh vẽ | Tam giác |
|---|---|---|---|---|
| Thung Lũng | 60 | 21 ms | 71 | 259 nghìn |
| Đèo Sương Mù | 60 | 32 ms | 70 | 276 nghìn |
| Cầu Dung Nham | 59 | 35 ms | 72 | 255 nghìn |

**Đã kiểm:** test logic 2230, e2e thủ thành 28 bước, e2e Đấu Pha Lê 14 bước, bấm đủ mọi bệ ở ba bản đồ, chơi trọn năm trận bằng trình duyệt, đóng gói bản thật.

**Còn để ý:**
- Chọn tay mức Cao ở Đèo Sương Mù, máy dùng card tích hợp chỉ còn 26 FPS. Tự động thì không rơi vào mức này trên cùng máy.
- Đấu Pha Lê đông hết cỡ (24 gặp 24) lên 352 nghìn tam giác; vàng thật khó mua tới đó.
- Chưa thử trên điện thoại thật.
- Công cụ chơi trọn trận và chụp 14 chặng: `~/workspace/eclass-game-ve/cong-cu/choi.mjs <bản đồ> <cỡ> <thư mục ảnh> [mức]`.
