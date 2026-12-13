# Kế hoạch: "Pháo Đài Pha Lê" — game thủ thành trả lời câu hỏi Toán trên teacherduc.me

> Claude Code · 13/12/2026 · Trạng thái: **GĐ 1 đang làm**. Ý tưởng + ảnh concept từ thầy Đức (agent của thầy đã soạn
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
  - *Tháp Băng* — sát thương nhỏ, làm chậm 35/45/55 %, bắn cả quái bay.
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

## 5. Rủi ro

- **Hình ảnh**: ảnh concept là tranh vẽ 2D; bản dựng bằng khối sẽ "dễ thương" chứ chưa đẹp như tranh. Muốn giống tranh cần
  model GLB hoặc sprite vẽ — phần tốn công nhất, làm dần từ GĐ 2.
- **Cân bằng**: test bot chỉ bảo đảm không vô lý; phải cho học sinh chơi thật rồi chỉnh số (đều nằm trong `lib/phao-dai/config.ts`).
- **Hiệu năng điện thoại**: quái / đạn dùng instancing, giới hạn số lượng trên màn, tỉ lệ điểm ảnh ≤ 1,5.
- **Trùng việc**: agent ở máy thầy đang tự làm "bản game độc lập + server LAN". Cần thầy chọn một hướng để không làm hai lần.
