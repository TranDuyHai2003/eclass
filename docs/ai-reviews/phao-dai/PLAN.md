# Kế hoạch: "Pháo Đài Pha Lê" — game thủ thành trả lời câu hỏi Toán trên teacherduc.me

> Claude Code · 13/12/2026 · Trạng thái: **GĐ 1 + GĐ 2 xong (14/12), chưa deploy**. Ý tưởng + ảnh concept từ thầy Đức (agent của thầy đã soạn
> ngân hàng 314 câu Nhận biết – Thông hiểu và bản đặc tả ~3.000 dòng ở máy thầy, chưa có trong repo).

## 0. Mục tiêu

Học sinh bảo vệ viên Pha Lê ở trung tâm pháo đài khỏi các đợt quái đi theo đường đá. Xây tháp bằng **Vàng** (hạ quái
mà có); nâng cấp tháp, sửa khiên bằng **Pha Lê** — **chỉ có được khi trả lời đúng câu hỏi Toán**. Trả lời càng nhiều,
càng đúng thì pháo đài càng mạnh: học là sức mạnh, không phải vật cản.

Chơi ngay trên web bằng một đường dẫn (máy tính + điện thoại), dùng chung tài khoản teacherduc.me.

## 1. Quyết định kỹ thuật (đã chọn, đổi được)

| Vấn đề | Chọn | Vì sao |
|---|---|---|
| Engine | **three.js + React Three Fiber** có sẵn trong repo, không Unity/Godot | bấm link là chơi; dùng chung đăng nhập / điểm; Unity WebGL nặng trên máy yếu |
| Hình ảnh | 3D low-poly **dựng bằng code** (khối cơ bản, màu đá xanh + vàng như ảnh concept), camera chéo trực giao | không cần model GLB để có bản chơi; GLB / ảnh vẽ thay dần ở GĐ 2 |
| Vị trí code | route riêng `/games/phao-dai`, thư mục `lib/phao-dai`, `components/phao-dai` | **không đụng `components/world`** (của nhóm game) |
| Mô phỏng | engine thuần TypeScript, bước cố định 1/30 s, có seed | test được bằng `node:test`; dùng lại cho chơi tổ đội (máy chủ chạy cùng engine) |
| Câu hỏi | **sinh bằng code theo seed**, đáp án chỉ ở máy chủ (như `lib/world/generators.ts`); vé ký HMAC, không thêm bảng | đáp án tính bằng code nên luôn đúng, vô hạn đề; GĐ 2 nhập thêm ngân hàng 314 câu của thầy |
| Thưởng xu | **GĐ 1 không có** | xu là kinh tế chung của web → thầy chốt mức ở GĐ 3 |

## 2. Luật chơi (GĐ 1)

- **Bản đồ**: một đường đá uốn khúc từ cổng quái tới Pha Lê, 8 bệ xây tháp cạnh đường.
- **3 tháp** (3 cấp mỗi tháp):
  - *Pháo Đá* — sát thương lớn, nổ lan, **chỉ bắn quái mặt đất**.
  - *Tháp Sét* — giật lan sang 2/3/4 quái, bắn cả quái bay.
  - *Tháp Băng* — sát thương nhỏ, hơi lạnh làm chậm cả tốp đứng quanh mục tiêu (1 / 1,15 / 1,3 ô) 35/45/55 %, trúng cả quái bay.
- **3 quái + trùm**: Sói (nhanh, máu ít), Golem Đá (chậm, trâu, có giáp — Pháo khắc chế), Dơi (bay — Pháo không bắn được),
  trùm Golem Dung Nham ở đợt 10.
- **10 đợt**; máu quái tăng dần theo đợt. Quái lọt tới Pha Lê → mất mạng (trùm mất nhiều). Hết mạng = thua; qua đợt 10 = thắng.
- **Vàng**: có sẵn đầu trận + hạ quái + thưởng qua đợt. Dùng để xây tháp và phần vàng của nâng cấp. Bán tháp hoàn 60 %.
- **Pha Lê** (chỉ từ câu hỏi): đúng +1, đúng liền 3 câu +1 thưởng. Dùng để nâng cấp tháp (cấp 2: 1, cấp 3: 2) và
  **Khiên Pha Lê** (+3 mạng, 2 Pha Lê, mỗi đợt một lần).
- **Câu hỏi**: nút "Trả lời lấy Pha Lê" lúc nào cũng bấm được; game **tạm dừng** khi đang trả lời, có đồng hồ theo độ khó,
  hết giờ = sai. Sai thì hiện đáp án đúng + lời giải ngắn, chờ 5 giây mới hỏi câu tiếp (chống đoán bừa).
  Giữa hai đợt tự mời trả lời (bỏ qua được).
- **Chọn chủ đề**: học sinh chọn các chủ đề (theo lớp 10 / 11 / 12) trước trận; câu hỏi chỉ lấy trong các chủ đề đã chọn.
- **3 độ khó**:

| | Dễ | Vừa | Khó |
|---|---|---|---|
| Máu quái | ×0,8 | ×1 | ×1,3 |
| Mạng | 20 | 15 | 10 |
| Thời gian mỗi câu | 60 s | 40 s | 25 s |

- **Cân bằng có test**: một "người chơi máy" (bot) chơi theo chiến thuật thường với tỉ lệ trả lời đúng cho trước; test giữ:
  Dễ thắng được dù không trả lời câu nào; Vừa **thua nếu không có Pha Lê**, thắng khi đúng ~70 %; Khó cần đúng nhiều.
  → "không khó quá, không dễ quá", và câu hỏi thật sự quyết định thắng thua ở Vừa / Khó.

## 3. Câu hỏi (GĐ 1: sinh bằng code)

Mỗi chủ đề là một hàm `(seed) → { đề LaTeX, 4 phương án, đáp án, lời giải }`; phương án nhiễu là lỗi hay gặp (quên dấu,
nhầm công thức). Máy chủ gửi đề + phương án + **vé** (HMAC: chủ đề, seed, người dùng, hạn 10 phút); chấm bằng cách sinh lại từ vé.

| Lớp | Chủ đề |
|---|---|
| 10 | Hàm số bậc hai (đỉnh parabol) · Tích vô hướng hai vectơ · Độ dài vectơ / khoảng cách · Hoán vị – chỉnh hợp – tổ hợp · Xác suất cổ điển · Số trung bình |
| 11 | Giá trị lượng giác góc đặc biệt · Cấp số cộng · Cấp số nhân · Lôgarit · Giới hạn hàm phân thức tại vô cực · Đạo hàm đa thức |
| 12 | Cực trị hàm bậc ba · Nguyên hàm luỹ thừa · Tích phân hàm bậc nhất · Mặt cầu (tâm, bán kính) · Khoảng cách trong Oxyz |

Test: mỗi chủ đề × 300 seed — 4 phương án khác nhau, đúng một đáp án, đáp án **kiểm lại bằng cách tính độc lập**
(vd đạo hàm so với sai phân), vé sai / hết hạn / của người khác → từ chối.

## 4. Giai đoạn

| GĐ | Việc | Thầy / học sinh nhận được |
|---|---|---|
| **1** | Engine + cân bằng có test; 1 bản đồ, 3 tháp × 3 cấp, 3 quái + trùm, 10 đợt, 3 độ khó; 17 chủ đề câu hỏi sinh bằng code + API chấm; màn chọn chủ đề / độ khó, chơi, kết quả (kỷ lục lưu trên máy); e2e | **bản chơi thử 1 người** cho vài học sinh chơi |
| **2** | Âm thanh WebAudio; hiệu ứng (nổ, sét, băng, số sát thương); hướng dẫn lần đầu; 2 kỹ năng anh hùng (Mưa Thiên Thạch, Đóng Băng) bằng Pha Lê; thêm 2 bản đồ; tối ưu máy yếu (chất lượng thấp tự động); **nhập ngân hàng 314 câu của thầy** (JSON, đáp án ở máy chủ) | game "có hồn", nhiều câu thật của thầy |
| **3** | Lưu lượt chơi lên máy chủ (bảng `TowerRun`), máy chủ kiểm lại câu đã đúng; bảng xếp hạng tuần; **thưởng xu có trần / ngày** (thầy chốt mức) | thi đua, gắn với hệ xu |
| **4** | Tổ đội 2–4 người qua máy chủ realtime có sẵn (`realtime/`, thêm module): chung bản đồ, mỗi người một phần bệ; 4 vai trò (Pháo thủ, Pháp sư Sét, Pháp sư Băng, Thợ rèn) | chơi cùng bạn trong lớp |
| **5** | Thầy: chọn chủ đề theo bài đang học / giao như BTVN; thống kê câu sai theo chủ đề / lớp | biết lớp hổng chỗ nào |

Mỗi giai đoạn: `tsc` + eslint + `npm test` + e2e, một commit; chỉ deploy khi được đồng ý.

### Trạng thái

- **GĐ 1 — xong (13/12/2026), chưa deploy.** Trang `/games/phao-dai` (ẩn header chung + nút Hỏi AI như `/world`).
  - Code: `lib/phao-dai/*` (engine, bản đồ, bot, câu hỏi, vé, dịch vụ), `components/phao-dai/*` (R3F + giao diện), API GET `/api/phao-dai/question`, `/api/phao-dai/answer`.
  - Test: `tests/phao-dai-sim.test.ts` (luật + cân bằng bằng bot), `tests/phao-dai-questions.test.ts` (17 chủ đề × 300 seed, vé), `tests/e2e/phao-dai.e2e.mjs` (bấm bệ trên canvas thật, câu hỏi, đợt, kết quả, điện thoại).
  - Cân bằng hiện tại (bot, 3 seed): Dễ thắng cả khi 0 câu; Vừa 0 câu thua ở đợt 9, đúng 50 % × 3 câu / đợt thì thắng; Khó đúng 50 % thua ở đợt 10, đúng 70 % thắng.
  - Lệch kế hoạch: API dùng GET vì middleware chặn tài khoản demo gửi POST tới `/api` (GĐ 1 không ghi DB). Bỏ câu hỏi giữa chừng = tính sai (chống đổi câu dễ).

### GĐ 2: chi tiết (14/12/2026)

Hải chốt: **tự vẽ asset bằng code** (chưa chờ ảnh Gemini) và **làm ngân hàng câu mẫu** (chưa có file 314 câu).

| Hạng mục | Cách làm |
|---|---|
| Đồ hoạ | Texture vẽ bằng canvas theo seed: cỏ, đường đá cuội, vách đá, gạch. Mô hình tháp / quái / lâu đài chi tiết hơn, có bóng mềm dưới chân. Nền trời gradient + dãy núi xa + mây; mỗi bản đồ một bảng màu. Ảnh Gemini (ASSETS.md) thay vào sau nếu có. |
| Hiệu ứng | Hạt (tia lửa nổ, mảnh băng, khói khi quái chết, xu bay), số sát thương nổi, rung màn hình khi trùm / mất mạng. |
| Âm thanh | WebAudio tổng hợp (không file): pháo, sét, băng, xu, quái lọt, bắt đầu đợt, đúng / sai, thắng / thua. Nút tắt tiếng, nhớ trên máy. |
| Kỹ năng | **Mưa Thiên Thạch** (3 Pha Lê): chọn chỗ, 3 thiên thạch rơi trong 1 s, mỗi viên 90 sát thương lan 1,6 ô (bỏ qua giáp một nửa), hồi 25 s. **Đóng Băng** (2 Pha Lê): đứng im mọi quái 3 s (trùm 1,5 s), hồi 30 s. Chạy trong engine (xác định, có test). |
| Bản đồ | Thêm **Đèo Sương Mù** (đường dài, 9 bệ) và **Cầu Dung Nham** (đường ngắn, quái trâu hơn, 9 bệ). Chọn bản đồ ở menu; kỷ lục theo bản đồ + độ khó. Test cân bằng bằng bot chạy trên cả 3 bản đồ. |
| Máy yếu | Chất lượng Cao / Thấp / Tự động: thấp = tắt bóng, DPR 1, bớt cây / hạt. Tự động hạ khi FPS thấp kéo dài. |
| Hướng dẫn | 5 bước lần đầu (xây tháp → bắt đầu đợt → trả lời lấy Pha Lê → nâng cấp → kỹ năng), bỏ qua được, xem lại từ menu. |
| Ngân hàng câu | Định dạng JSON ở máy chủ (`lib/phao-dai/bank/*.json`): `id, grade, topic, stem, options[4], answer, explain`. Mỗi chủ đề ngân hàng là một "bộ sinh" `bank-<nguồn>-<chủ đề>`: seed chọn câu + xáo phương án, vé / chấm giữ nguyên như câu sinh bằng code (đáp án không xuống máy). Câu mẫu viết tay (đánh dấu "mẫu"); script `scripts/phao-dai-import-bank.mjs` chuyển file của thầy sang định dạng này + kiểm tra (4 phương án khác nhau, đáp án hợp lệ, KaTeX dựng được). |

Chưa làm ở GĐ 2: lưu lượt chơi, xếp hạng, xu (GĐ 3).

#### Kết quả GĐ 2 (14/12/2026, chưa deploy)

- Engine: `SKILLS` (config), `castMeteor` / `castFreeze` / `skillWait` (sim), `MIST_PASS` / `LAVA_BRIDGE` + `hpMul` + `theme` (map). Kỹ năng chỉ dùng khi đợt đang chạy; thiên thạch còn rơi khi hết đợt thì huỷ.
- Cân bằng (bot, 3 seed): Thung Lũng như GĐ 1. Đèo Sương Mù (máu ×1,1): Vừa 0 câu thua đợt 10, đúng 70 % thắng; Khó đúng 70 % thắng. Cầu Dung Nham (máu ×0,8 vì đường ngắn): Vừa 0 câu thua đợt 9, đúng 70 % thắng; Khó đúng 100 % thắng, 70 % có lần thua đợt 10.
- Vẽ: `components/phao-dai/textures.ts` (nền cả bản đồ vẽ một lần: cỏ + hoa + đường đá cuội + sông; vách đá, gạch, ván, dung nham, mây), `models.ts` (quái chi tiết hơn, cây theo bản đồ, cây cháy, cụm pha lê, đuốc), `Scene.tsx` (đảo nổi có rễ đá, sông dung nham chảy + thác + cầu gỗ, sương = fog + mây trôi, đuốc, cờ, bóng tròn dưới quái, khối băng khi đóng băng, thiên thạch rơi, sóng nổ, hệ hạt, rung màn hình), `Overlay.tsx` (chữ sát thương / vàng bằng canvas 2D, bầu trời + núi SVG).
- Giao diện: chọn bản đồ có hình xem trước, mục "Ngân hàng câu hỏi (mẫu)" riêng, kỷ lục theo bản đồ + độ khó (`phao-dai:best2`, đọc được kỷ lục GĐ 1), cột kỹ năng (Thiên Thạch → bấm chỗ thả, Đóng Băng, Khiên), phím W / E, âm thanh WebAudio (`audio.ts`), cài đặt tắt tiếng + đồ hoạ Cao / Thấp / Tự động (tự hạ khi FPS < 32 hai lần đo liền), hướng dẫn 5 bước (`Tutorial.tsx`).
- Ngân hàng: `lib/phao-dai/bank/mau.json` (36 câu mẫu, 6 chủ đề lớp 10–12), `lib/phao-dai/bank.ts` (kiểm câu, bỏ câu lỗi có log), `scripts/phao-dai-import-bank.mjs` (JSON / JS chạy trong hộp cát, tên trường linh hoạt, đáp án chỉ số / chữ A–D / chữ phương án, báo cáo câu lỗi, kiểm KaTeX). Máy chủ nhớ 12 câu vừa hỏi mỗi người để không lặp câu ngân hàng.
- Test: sim 22 (thêm bản đồ + kỹ năng), câu hỏi 32 (thêm ngân hàng: hợp lệ, KaTeX, đáp án đúng sau xáo, bỏ câu lỗi, không lặp), e2e thêm hướng dẫn / kỹ năng / tắt tiếng / đồ hoạ thấp / Cầu Dung Nham + câu ngân hàng / thanh trên điện thoại.
- **Đồ hoạ đợt 2 (14/12, Hải chọn hướng "A + B": nâng code + bộ mô hình CC0):** dùng **KayKit Medieval Hexagon Pack**
  (Kay Lousberg, CC0 — `public/games/phao-dai/kaykit/LICENSE.txt`, ~1,4 MB, 28 mô hình + 1 ảnh texture, tải trước khi
  ở màn chọn): lâu đài, tháp (máy bắn đá = Pháo Đá, đầu quay theo mục tiêu + cánh tay bật khi bắn; tháp A = Sét;
  tháp B = Băng; to dần theo cấp, cờ từ cấp 2), rào đá dọc đường (đường như trên thành luỹ), tường thành quanh đảo,
  cây / đá / thùng. Bệ Pha Lê có 2 vòng vàng quay (như ảnh concept), lâu đài tự tìm chỗ sau bệ trong đảo. Cổng quái
  nghiêng về camera + xoáy tím trên đất. Đồ hoạ Cao thêm bloom + tăng bão hoà + vignette (`@react-three/postprocessing`
  có sẵn). Quái vẫn dựng bằng code (bộ KayKit không có quái). Muốn giống hẳn tranh concept phải dùng ảnh vẽ (hướng C,
  ASSETS.md).
- **Đồ hoạ đợt 3 (14/12, Hải: "tham khảo nhiều game khác, cải thiện đồ hoạ"):** học nét chung của thể loại thủ thành /
  sa bàn 3D (không chép game nào): đảo nổi mép bo cong gợn tự nhiên + vách đất – đá nhiều tầng + chóp đá treo
  (`Island.tsx`, `island-shape.ts`; nền vẽ rộng thêm `GROUND_PAD` để mép không bị kéo sọc); bỏ tường thành quanh mép;
  camera hạ góc (0,84 rad ngang / 0,98 dọc) để thấy vách; cỏ 3D mọc thành khóm, dày ven đường + hoa cụm 2–3 màu, đung
  đưa theo gió (shader dùng chung `WIND`); mảng màu lớn trên nền cỏ; hạt bay theo bản đồ (phấn hoa / bụi sương / tàn
  lửa), chim lượn, đá bay, đảo nhỏ xa xa nhạt dần về màu trời; nắng ấm + bóng ngả tím; N8AO (bóng khuất) khi đồ hoạ
  Cao; viền nét tối cho quái. Đồ hoạ Thấp trên điện thoại vẫn ~40 khung/giây (headless).
- Khi có file 314 câu: `node scripts/phao-dai-import-bank.mjs <file> <tên>` → thêm import vào `FILES` trong `lib/phao-dai/bank.ts` → bỏ `mau` nếu muốn.

## 5. Rủi ro

- **Hình ảnh**: ảnh concept là tranh vẽ 2D; bản dựng bằng khối sẽ "dễ thương" chứ chưa đẹp như tranh. Muốn giống tranh cần
  model GLB hoặc sprite vẽ — phần tốn công nhất, làm dần từ GĐ 2.
- **Cân bằng**: test bot chỉ bảo đảm không vô lý; phải cho học sinh chơi thật rồi chỉnh số (đều nằm trong `lib/phao-dai/config.ts`).
- **Hiệu năng điện thoại**: quái / đạn dùng instancing, giới hạn số lượng trên màn, tỉ lệ điểm ảnh ≤ 1,5.
- **Trùng việc**: agent ở máy thầy đang tự làm "bản game độc lập + server LAN". Cần thầy chọn một hướng để không làm hai lần.
