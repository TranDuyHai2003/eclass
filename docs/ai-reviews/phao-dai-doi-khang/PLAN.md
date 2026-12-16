# Kế hoạch: Pháo Đài Pha Lê, chế độ đối kháng "Đấu Pha Lê"

> 16/12/2026 · Trạng thái: **Hải đã chốt làm, theo kiểu công nhà lấy tài nguyên khi chủ nhà không online**. Luật đang chạy thật nằm ở **mục 0**;
> chỗ nào mục 1–7 (bản nghiên cứu) khác mục 0 thì theo mục 0.
> Yêu cầu gốc (Hải, 15/12): "nghiên cứu phần đối kháng, ví dụ 2 nhà 2 đầu xuất quân đấu nhau".

## 0. Bản đã chốt và đã làm

**Vòng chơi:** trả lời câu hỏi và công nhà lấy **Tinh Thạch**, dùng Tinh Thạch xây nhà (lâu đài, tháp, cấp quân), nhà mạnh thì giữ được kho và công được nhà
mạnh hơn. Tinh Thạch chỉ dùng trong game, không liên quan tới xu của web.

**Nhà** (`lib/phao-dai/duel/home.ts`): lâu đài cấp 1–5 quyết định máu Pha Lê, số ô tháp (2, 3, 3, 4, 4), sức chứa kho và phần kho được bảo vệ. Năm loại tháp,
mỗi tháp ba cấp. Cấp quân 1–5. Chủ nhà xếp sẵn quân chủ lực cho ba hiệp đầu; lúc vắng mặt máy đánh thay theo tỉ lệ trả lời đúng gần đây của chủ nhà.

**Trận** (`rules.ts`, `fight.ts`, `match.ts`): tối đa 5 hiệp, hai hiệp cuối đập Pha Lê đau gấp đôi. Mỗi hiệp: tối đa 2 câu hỏi, 60 giây một câu; trinh sát thấy
đúng quân chủ lực đối phương; chi vàng mua quân, chi Pha Lê nhỏ nâng khí giới hoặc chọn phép (Thiên Thạch, Đóng Băng). Rồi hai quân tự đánh, người chơi hô Hiệu Lệnh giữa trận (mục 0b).

| Sao | Điều kiện | Lấy của kho ngoài phần bảo vệ | Thưởng hệ thống |
|---|---|---|---|
| 1 | phá được từ 50 % | 6 % | 15 |
| 2 | vỡ Pha Lê | 12 % | 35 |
| 3 | vỡ, Pha Lê mình còn từ 50 % | 18 % (trần 180) | 55 |

Nhà máy dễ thưởng ×0,6, khó ×1,4; chỉ 5 trận máy đầu mỗi ngày có thưởng. Mỗi câu đúng luôn được 5.

**Để không ai bị ép:** nhà thua từ 2 sao có khiên 8 giờ (chủ nhà đi công bạn thì khiên hết), mỗi ngày bị lấy nhiều nhất 3 lần, cùng một nhà phải cách 12 giờ,
giữ được nhà thì nhận 20. Bị công thì được công lại, bỏ qua khiên. Tháp, lâu đài không bao giờ mất. Chỉ thấy bạn **cùng lớp**, tắt được tên mình, không bảng
xếp hạng, không chat, chưa thưởng xu.

**Chống gian lận:** máy chủ giữ trạng thái trận, chấm câu hỏi và chạy đúng bộ luật; máy người chơi chỉ gửi lệnh và diễn lại. Bộ luật chỉ dùng cộng trừ nhân chia
và căn bậc hai nên máy nào cũng ra cùng kết quả.

**Cân bằng:** số đang đúng nằm ở cuối mục 0b (`tests/tools/phao-dai-duel.ts`; test giữ các mốc chính).

**Đường đi** (`field.ts`, sửa 16/12 theo góp ý của Hải là đường quá ngắn): uốn bốn khúc, dài 41 ô thay vì 19, tháp đứng giữa các khúc. Tốc độ quân giữ
nguyên vì tăng tốc làm hỏng vòng khắc chế (Golem chạy nhanh thì Dơi không kịp rỉa); thay vào đó một hiệp dài tối đa 42 giây theo luật và máy người chơi diễn nhanh
chậm theo tình huống (`TEMPO`). Mỗi cấp tháp mạnh thêm 50 % thay vì 30 %. Đổi đường thì phải ghép lại tranh đất bằng `ghep-dat.mjs` và `tuoi-co.py`.

**Phần vẽ** (`components/phao-dai/duel/`): `DuelStage` là cảnh 3D, `DuelController` đổi sự kiện của hiệp sang dạng mà tháp, đạn, hiệu ứng của chế độ thủ thành đã
hiểu, `DuelActors` vẽ hai đạo quân, `Homes` vẽ lâu đài theo cấp. Máy quay tự bám chỗ đang đánh, người chơi kéo hoặc xoay thì thôi bám.

**Chưa làm:** hai người đấu trực tiếp, giải trong lớp, thưởng xu (mục 7, GĐ 3–4).

## 0b. Đợt 2 (16/12, tối): làm cho lúc giao tranh có việc để làm

> Kế hoạch viết trước khi code; chỗ nào làm khác đi thì đã sửa lại cho khớp bản thật. Số sau khi cân nằm ở cuối mục này.

**Tự chơi trọn trận với máy, ghi theo từng giây** (nhật ký, ảnh: `eclass-game-ve/dau4/truoc/`):

| Lúc | Người chơi làm gì | Thấy gì |
|---|---|---|
| Chuẩn bị | Đọc "Nên ra Golem", bấm Gợi ý, bấm Xuất quân | Trinh sát nói luôn đáp án nên không còn gì để nghĩ |
| 0–12 giây | Ngồi xem | Hai bên đi bộ, chưa ai đánh ai (một phần ba hiệp) |
| 12–20 giây | Ngồi xem | Chạm trán. Quân chậm tới sau nên vào đánh lẻ tẻ từng con; cả đám chồng lên nhau |
| 20–33 giây | Ngồi xem | Bên còn sống đi bộ tiếp, đập Pha Lê được 3–8 % |
| Kết quả | Đọc "Đối phương lấn tới" | Không biết vì sao thua dù đã "ra đúng quân" |

Một trận sáu hiệp: khoảng 200 giây giao tranh mà người chơi không chạm vào gì có ý nghĩa. Đọc thêm về đấu tự động: thể loại này dồn hết kỹ năng vào lúc chuẩn bị, nên
người chơi phải *muốn xem* trận, *hiểu vì sao thua* và *biết lần sau đổi gì*; chỗ bị chê nhiều nhất là không có quyền gì trong trận.

**Năm thay đổi:**

1. **Hiệu Lệnh giữa trận.** Hai lệnh: **Xung Phong** (đánh đau hơn vài giây, kể cả đập Pha Lê) và **Thủ Thế** (chịu ít sát thương hơn vài giây, kể cả tháp bắn). Mỗi hiệp có sẵn hai lượt,
   **mỗi câu trả lời đúng trong hiệp thêm một lượt** (nhiều nhất bốn). Phép đã mua cũng do người chơi bấm lúc muốn, không bấm thì tự phát như cũ. Địch cũng hô lệnh và báo trước hơn một giây,
   nên có cái để đối đáp: địch sắp Xung Phong thì Thủ Thế. Không muốn bấm thì bật "Phó tướng" hô thay (cũng là luật máy dùng cho đối thủ), không ai bị ép;
   giáp mặt 5 giây mà chưa bấm gì thì phó tướng cũng hô giúp cho tới khi em tự bấm.
2. **Hai đạo quân tới cùng lúc, hết đi bộ suông.** Quân chậm được xuất phát trước nên cả đội chạm trán thành một trận. Lúc không ai đánh thì diễn nhanh, lúc giáp mặt thì diễn chậm lại:
   chỉ là nhịp diễn (`TEMPO`), tốc độ quân trong luật giữ nguyên. Trận còn **5 hiệp**, mỗi hiệp đập Pha Lê đau hơn để hiệp nào cũng đáng kể.
3. **Trận tự kể chuyện.** Dòng tường thuật ngắn, chữ "Khắc chế!" nổi lên đúng chỗ, Golem ngã thì chậm lại một nhịp. Hết hiệp nói rõ *vì sao* thắng thua, quân nào có công nhất, hiệp sau nên đổi gì.
4. **Trinh sát chỉ nói đối phương ra gì.** Vài trận đầu vẫn chỉ luôn quân nên ra; quen rồi thì học sinh tự suy ra từ dòng "hạ …" trên thẻ. Nút Gợi ý vẫn còn.
5. **Hình.** Quân tự tách nhau khi vẽ, viền và vòng chân theo màu phe, thanh máu mảnh. Nắng chiều đậm hơn, hai nửa sân ngả màu hai nhà. Máy quay ôm trọn đám đang đánh; có cảnh mở trận và
   cảnh vỡ Pha Lê.

**Giữ công bằng.** Lệnh giữa trận chỉ là `{bước, loại}`. Ra quân thì máy chủ **khoá** đội hình (ghi vào `DuelMatch.last`, không thêm cột); diễn xong máy người chơi gửi các lệnh đã bấm, máy chủ chạy lại
đúng bộ luật từ đầu và tự tính kết quả. Tải lại trang giữa hiệp thì không đánh lại được: máy chủ chốt hiệp với những lệnh đã bấm, phần còn lại phó tướng lo. Lượt Hiệu Lệnh tính từ số câu đúng máy
chủ đã chấm. Trận cũ đang đánh dở và máy người chơi chạy bản cũ (gửi một lần là xong) vẫn dùng được.

**Đã cân nhắc rồi bỏ:** chọn hàng trước / hàng sau (bảng chuẩn bị đã có tám nút, xếp hàng đúng gần như luôn chỉ có một cách); ra lệnh cho từng loại quân (không bấm kịp trên điện thoại); trả lời câu hỏi
giữa lúc đánh (ai nghĩ kỹ thì thiệt).

**Luật đã đổi so với đợt 1** (`rules.ts`):

| | Trước | Nay |
|---|---|---|
| Số hiệp | 6 | 5 |
| Hiệu Lệnh | không có | Xung Phong đánh ×1,4; Thủ Thế chịu ×0,72, đúng lúc địch Xung Phong thì ×0,5; mỗi lần 4 giây, cách nhau 4,5 giây; địch giơ cờ trước 1,4 giây |
| Đánh đúng quân khắc chế | ×1,5 | ×1,8 |
| Khí giới mỗi bậc | +20 % | +6 % (câu đúng nay còn cho thêm Hiệu Lệnh) |
| Golem, Dơi đập Pha Lê | như mọi quân | Golem ×2,6, Dơi ×0,6 |
| Địch hết quân | đi bộ tiếp, đập tới hết giờ | chạy nhanh gấp 1,9 tới đập Pha Lê 7 giây rồi thu quân |
| Phép | tự phát | bấm lúc muốn; quên thì tự phát |

**Cân bằng sau khi chỉnh** (300 trận mỗi dòng):

| Trận | Bên đầu thắng: trước | nay |
|---|---|---|
| Ngang sức, chọn quân khéo vừa | 68 % | 58 % |
| Ngang sức, chọn bừa gặp khéo vừa | 56 % | 48 % |
| Ngang sức, luôn khắc chế gặp khéo vừa | 75 % | 75 % |
| Đúng 90 % gặp 60 % | 78 % | 78 % |
| Đúng 60 % chọn khéo gặp 90 % | 58 % | 49 % |
| Không trả lời gặp đúng 70 % | 25 % | 29 % |
| Nhà cấp 3 gặp nhà cấp 1 | 78 % | 75 % |

| Nhà mới gặp nhà máy | dễ | vừa | khó |
|---|---|---|---|
| Không trả lời, luôn khắc chế | 72 % | 36 % | 19 % |
| Đúng 60 %, khéo vừa | 81 % | 57 % | 37 % |
| Đúng 90 %, luôn khắc chế | 96 % | 86 % | 74 % |

Trận dài 4,2–4,7 hiệp. Cùng đội hình, chỉ khác cách hô lệnh (250 trận mỗi dòng, sai số chừng 3 điểm): không bấm gì 38 %, bấm bừa mỗi khi nút sáng 50 %, giao phó tướng 58 %, bấm khéo 64 %
(thấy cờ đỏ thì đỡ, quá nửa quân giáp mặt hoặc tới Pha Lê mới xông). Năm loại tháp gặp hai tháp Băng: 49–61 %, Băng thấp nhất.

**Nhịp và độ mượt** (844×390): một hiệp giao tranh 20–27 giây, trước 32–40; hành quân tới lúc chạm trán 4–5 giây, trước 12. Mức Thấp, CPU chậm 4 lần, hiệp 5: 60 FPS, 70 lệnh vẽ, 297 nghìn tam giác
(18 quân gặp 14, lâu đài cấp 3). Đông hết cỡ, vàng thật không mua nổi (24 gặp 24, lâu đài cấp 5, tám tháp cấp 3): vẫn 60 FPS, 75 lệnh vẽ nhưng 352 nghìn tam giác, quá mốc 300 nghìn.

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

## 8. Các câu đã hỏi (16/12 Hải chốt: làm theo đề xuất)

1. Làm GĐ 1 (đấu với máy, theo hiệp) như trên không? *Đề xuất: có.*
2. Trước GĐ 2: học sinh có được thấy tên bạn cùng lớp trong đội quân đã lưu không? *Đề xuất: có, chỉ trong lớp, và em nào cũng tắt được.*
3. Trước GĐ 4: có thưởng xu không, trần bao nhiêu mỗi ngày? *Đề xuất: chưa thưởng ở GĐ 1–3.*
