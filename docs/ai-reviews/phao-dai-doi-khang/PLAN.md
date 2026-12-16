# Kế hoạch: Pháo Đài Pha Lê, chế độ đối kháng "Đấu Pha Lê"

> 16/12/2026 · Trạng thái: **nghiên cứu xong, chưa viết code, chờ Hải chốt mục 8**.
> Yêu cầu gốc (Hải, 15/12): "nghiên cứu phần đối kháng, ví dụ 2 nhà 2 đầu xuất quân đấu nhau".

## 1. Tóm tắt

- Hai lâu đài ở hai đầu bản đồ. Mỗi hiệp, hai bên trả lời câu hỏi Toán, chọn quân, rồi hai đạo quân tự tiến ra đánh nhau.
  Quân lọt tới nơi thì đánh Pha Lê đối phương. Pha Lê vỡ trước là thua.
- Chọn **đấu theo hiệp**, không đấu liên tục từng giây. Học sinh có thời gian nghĩ, mạng chậm không bị thiệt, và cùng một bộ luật dùng
  được cho cả ba kiểu đối thủ.
- Làm theo thứ tự: **đấu với máy**, rồi **đấu với đội quân bạn cùng lớp đã lưu**, cuối cùng mới **hai người đấu trực tiếp**.
- Đã chạy thử luật bằng mô phỏng (mục 4): sức ngang nhau thì 50/50; người giỏi Toán hơn (đúng 90 %
  gặp 60 %) thắng khoảng 7 trên 10 trận; người yếu Toán hơn nhưng chọn quân khéo vẫn gần cân được.

## 2. Luật chơi

```
 Nhà Xanh                                                   Nhà Đỏ
 [Lâu đài] tháp ──── đường ──── (giữa trận) ──── đường ──── tháp [Lâu đài]
 [Pha Lê ]     quân Xanh tiến →            ← quân Đỏ tiến     [Pha Lê ]
```

**Một trận tối đa 8 hiệp, mỗi hiệp hai phần:**

1. **Chuẩn bị** (45 giây, cả hai bấm Sẵn sàng thì bắt đầu sớm)
   - Trả lời tối đa 2 câu hỏi. Mỗi câu đúng được 1 Pha Lê nhỏ.
   - Nhận vàng, tăng dần theo hiệp. Hai bên bằng nhau, riêng bên đang thua được thêm 10.
   - Mua quân bằng vàng, nâng cấp quân bằng Pha Lê nhỏ.
   - Trinh sát: thấy trước quân chủ lực đối phương định ra, để chọn quân khắc chế.
2. **Giao tranh** (khoảng 20–35 giây): quân tự đi, tự đánh. Hết hiệp thì dọn quân còn sót.

**Kết thúc:** Pha Lê nào hết máu trước thì thua. Hết 8 hiệp thì so máu còn lại. Từ hiệp 6 quân đánh Pha Lê đau gấp đôi, để trận không kéo dài.

**Năm loại quân, khắc chế vòng tròn** (dùng mô hình có sẵn, hai phe phân biệt bằng màu cờ và vòng sáng dưới chân). Đánh đúng quân mình khắc chế thì
sát thương gấp rưỡi:

| Quân | Mô hình có sẵn | Vàng | Số con | Khắc chế | Sợ |
|---|---|---|---|---|---|
| Lính gác | `linh-1/2/3` (lên cấp đổi giáp) | 30 | 3 | Sói | Golem |
| Sói | `wolf` | 30 | 3 | Xạ thủ | Lính gác |
| Xạ thủ (đánh xa) | `xa-thu` | 40 | 2 | Dơi | Sói |
| Dơi (bay, quân cận chiến đi bộ không đánh tới) | `bat` | 40 | 3 | Golem | Xạ thủ |
| Golem (rất trâu) | `golem-da` | 60 | 1 | Lính gác | Dơi |

Học sinh trả lời đúng nhiều thì quân lên cấp cao hơn. Học sinh yếu hơn bù lại được bằng cách chọn quân khắc chế.

## 3. Đấu với ai

| | Máy | Đội quân bạn đã lưu | Hai người trực tiếp |
|---|---|---|---|
| Cách chạy | máy chọn quân theo ba mức khó | phát lại lựa chọn từng hiệp của một trận bạn đã chơi | hai người cùng chuẩn bị, cùng xem |
| Cần bạn đang online | không | không | có |
| Máy chủ | không thêm gì | lưu trận vào cơ sở dữ liệu (thêm bảng) | dùng máy chủ `realtime/` có sẵn, thêm một module |
| Mạng chậm, rớt mạng | không ảnh hưởng | không ảnh hưởng | phải xử lý chờ, nối lại, bỏ trận |
| Rủi ro | thấp | vừa | cao |
| Hợp dùng | làm quen luật | chơi ở nhà, lúc nào cũng có đối thủ | trong lớp, hoặc hẹn nhau |

**Đề xuất làm lần lượt từ trái sang phải.** Kiểu "đội quân bạn đã lưu" đáng làm trước kiểu trực tiếp: học sinh học khác ca nên hiếm khi online
cùng lúc.

Cách đã loại: **đấu liên tục từng giây**. Trả lời câu hỏi giữa lúc giao tranh thì ai nghĩ kỹ là thua, ai bấm bừa lại lợi. Kiểu này còn bắt hai máy
khớp nhau từng khung hình.

## 4. Thử luật bằng mô phỏng

Bản mô phỏng rút gọn (một đường thẳng), người chơi là máy chọn quân với độ khéo cho trước. Số liệu chọn: Pha Lê 300 máu, mỗi cấp
quân mạnh thêm 12 %, bên đang thua được thêm 10 vàng mỗi hiệp, thấy trước quân chủ lực đối phương, khắc chế đau gấp rưỡi.

| Trận đấu | Bên đầu thắng |
|---|---|
| Cùng đúng 70 %, cùng độ khéo | 47 % |
| Đúng 90 % gặp đúng 60 % | 70 % |
| Đúng 90 % gặp đúng 30 % | 87 % |
| Cùng đúng 70 %, chọn khéo gặp chọn bừa | 70 % |
| Đúng 60 % chọn khéo gặp đúng 90 % chọn bừa | 48 % |
| Không trả lời câu nào gặp đúng 70 % | 9 % |

(600 trận mỗi dòng, sai số khoảng 2–4 điểm phần trăm.)

- Trận dài trung bình 6,7 hiệp. Nếu học sinh dùng hết giờ chuẩn bị thì khoảng 7–9 phút một trận.
- Bên dẫn sau hiệp 2 chỉ thắng 49 %, 86 % số trận có đổi bên dẫn. Vậy dẫn sớm không quyết định trận.

**Các luật đã thử rồi bỏ:**

| Luật | Kết quả | Kết luận |
|---|---|---|
| Chỉ thấy quân đối phương ở hiệp trước, không có trinh sát | chọn khéo gặp chọn bừa: 50 % | chọn quân thành vô nghĩa |
| Báo quân chủ lực thì phải ra đúng quân đó | 43 % | chọn khéo còn thiệt |
| Bù 25 vàng cho bên thua | bên dẫn sớm chỉ thắng 42 % | dẫn trước lại thiệt; giữ mức 10 |
| 3 câu hỏi mỗi hiệp (thử trước khi có trinh sát) | đúng 90 % gặp 30 %: 94 %; không trả lời: 1 % | người yếu hết cửa; giữ 2 câu |

**Còn bỏ ngỏ:** khi hai người đấu trực tiếp, cả hai đều thấy quân định ra của nhau và đều đổi được tới phút chót, nên có thể báo giả. Với máy và đội quân đã
lưu thì không vướng. Chốt trước GĐ 3.

Giới hạn: đây là mô phỏng thô, chưa có đường cong, kỹ năng và người thật. GĐ 1 phải có test cân bằng riêng như chế độ thủ thành đang có.

## 5. Để học sinh yếu không nản

Hai nghiên cứu đọc được phần tóm tắt, đều trên học sinh tiểu học:

- [Mahdavinasab và cộng sự, 2026](https://doi.org/10.1080/15391523.2026.2631381) (63 em lớp 5): thi đua có tác dụng, thi đua **kèm thầy hỗ trợ** cho kết quả cao nhất.
- [Fish và cộng sự, 2023](https://academic.oup.com/chidev/article/94/5/1239/8255182) (274 em 5–8 tuổi): cả thi đua lẫn hợp tác đều giúp kiên trì hơn, nhưng nhóm bé trai lớn làm kém đi khi thi đua.

Chưa tìm được nghiên cứu nào trên học sinh cấp 3, nên phải thử với một lớp thật trước khi mở rộng. Cách làm đề xuất:

- Ghép đối thủ theo tỉ lệ trả lời đúng gần nhau. Mỗi em dùng chủ đề của mình.
- Không có bảng xếp hạng thắng thua công khai. Màn kết quả khen điều em làm tốt (số câu đúng, hiệp hay nhất) và chỉ chủ đề nên ôn.
- Thua không mất gì. Chưa thưởng xu cho tới khi thầy chốt mức.
- Không có ô chat, chỉ vài biểu cảm chọn sẵn. Cần cho phép thì người khác mới thấy tên mình trong đội quân đã lưu.
- Giai đoạn cuối có thể thêm đấu đội 2 gặp 2, em khá kéo em yếu.

## 6. Kỹ thuật

**Dùng lại được:** mô hình và cách vẽ đàn (`actors.ts`, `Actors.tsx`), đất, trời, xoay góc nhìn, hiệu ứng, âm thanh, câu hỏi và chấm ở máy chủ (`service.ts`,
`token.ts`), giao diện.

**Phải làm mới:**

| Việc | File dự kiến | Ghi chú |
|---|---|---|
| Luật hai phe | `lib/phao-dai/duel.ts` | Viết riêng. `sim.ts` hiện tính quái đi một chiều và thua thắng theo mạng, sửa chung dễ làm hỏng chế độ thủ thành |
| Máy đối thủ + test cân bằng | `lib/phao-dai/duel-bot.ts`, `tests/phao-dai-duel*.test.ts` | giữ các con số ở mục 4 |
| Bản đồ hai nhà | `lib/phao-dai/map.ts` | đối xứng; cần Gemini vẽ thêm một ảnh mặt đất |
| Màn chuẩn bị, màn trận, màn kết quả | `components/phao-dai/duel/` | |
| Lưu trận (GĐ 2) | bảng mới `DuelMatch`, API `app/api/phao-dai/duel/*` | có migration, deploy phải được đồng ý |
| Phòng đấu (GĐ 3) | module sinh sang `realtime/` bằng `scripts/gen-realtime.mjs` | cùng cách với Hầm Bổ đề đang chạy |

**Vì sao theo hiệp giúp phần mạng dễ hẳn:** mỗi hiệp hai máy chỉ gửi danh sách quân đã chọn, vài trăm byte. Máy chủ chạy cùng bộ luật và gửi kết quả cuối
hiệp; hai máy tự diễn lại. Các trình duyệt có thể tính lệch nhau chút ít, nên lấy kết quả của máy chủ làm chuẩn sau mỗi hiệp.

**Chống gian lận:** web chấm câu hỏi rồi ký phiếu "đúng ở trận này, hiệp này". Máy chủ chỉ tin phiếu đó, không tin số Pha Lê máy người chơi báo.

**Máy yếu:** mô phỏng có lúc tới khoảng 50 quân trên sân. Chế độ thủ thành đang vẽ tới 41 quái cùng lính mà vẫn dưới 100 lệnh vẽ ở mức Thấp, nên khả năng
cao là được. Vẫn giới hạn 24 quân mỗi bên và đo lại ở GĐ 1.

## 7. Giai đoạn

| GĐ | Việc | Xong thì có |
|---|---|---|
| **1** | Luật hai phe, 5 loại quân, 1 bản đồ, máy 3 mức khó, màn chơi đầy đủ, test cân bằng + e2e | chơi được một mình, chưa đụng cơ sở dữ liệu |
| **2** | Lưu trận, đấu với đội quân bạn cùng lớp, ghép theo sức, máy chủ kiểm lại kết quả | có đối thủ là bạn mình, chơi lúc nào cũng được |
| **3** | Phòng đấu trực tiếp bằng mã 4 chữ, nối lại khi rớt mạng | hai người đấu trực tiếp, dùng được trong lớp |
| **4** | Thầy mở giải trong lớp, đấu đội 2 gặp 2, thưởng xu nếu thầy chốt | hoạt động lớp |

Sau GĐ 1 nên cho vài học sinh chơi thử rồi mới quyết GĐ 2.

## 8. Cần Hải / thầy Đức chốt

1. Làm GĐ 1 (đấu với máy, theo hiệp) như trên không? *Đề xuất: có.*
2. Trước GĐ 2: học sinh có được thấy tên bạn cùng lớp trong đội quân đã lưu không? *Đề xuất: có, chỉ trong lớp, và em nào cũng tắt được.*
3. Trước GĐ 4: có thưởng xu không, trần bao nhiêu mỗi ngày? *Đề xuất: chưa thưởng ở GĐ 1–3.*
