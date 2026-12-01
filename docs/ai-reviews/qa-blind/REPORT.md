# QA chơi thử mù: Nhà máy + Làng Bến Mây, điện thoại ngang có chạm (1/12/2026)

## Cách làm

- **Môi trường:** Chrome headless (GPU thật) điều khiển qua CDP, khổ 844×390, mobile, DPR 2. Có giả lập chạm và tai thỏ. Dev server chạy Node 24.
- **Thao tác:** chỉ chạm, kéo, cần ảo và chụm ngón vào toạ độ đọc từ ảnh chụp. JS trong trang chỉ dùng để đo.
- **Thiết lập ngoài lúc chơi:** có đúng một lần, ghi 1 sao màn 21 để mở màn 22.
- **Ảnh:** trong `shots/`. Các file `f*` là nhà máy, `g*` là farm.
- **Commit:** `e73c4fe`, `fe449f9`.

## `npm run test:e2e`

Bỏ cả 4 spec: `points`, `anchor-editor`, `lesson-page`, `landing`.

- Cả 4 cần DB local và đọc `.env`. Máy không có `.env`, nên script tự chặn: "DB không phải local".
- Không spec nào kiểm game.
- `cdp.mjs` chỉ tự dò Chrome trên Linux. Trên Windows phải đặt `CHROME_PATH`.

## Lỗi

| # | Lỗi | Mức | Trạng thái |
|---|---|---|---|
| F1 | Màn 22–24: công cụ Luồng không đặt được gì và không báo gì. `commitBelt` gửi lệnh băng, còn `cellOk` đòi ô đất. | chặn | **Đã sửa.** Chơi trọn màn 22 bằng chạm, đạt ★. |
| F2 | Màn 1 lần đầu: hướng dẫn bảo "chạm băng → Xoay" nhưng đang cầm công cụ Băng, nên chạm lại thành nối băng. | chặn (người mới) | **Đã sửa.** Lần đầu cầm Xem; chữ gọi đúng nút "Đo". |
| G1 | Farm: kẹt cứng trong hốc giữa đá và bờ ao (−22,2; 11,3). | chặn | **Đã sửa.** `slideStep` trong `lib/world/collide.ts`, dùng cho mọi cảnh. |
| F3 | Chọn màn: chạm một lần là vào màn ngay. Cú chạm "Vào" tiếp theo rơi trúng đáp án D của thẻ dự đoán. | khó chịu | **Đã sửa.** Chạm lần 1 chỉ chọn; chạm lại hoặc bấm "Vào" mới chơi. |
| F5 | Công thức màn 2 bị gộp dấu cách, đọc thành một chuỗi nhân. | khó chịu | **Đã sửa.** `A = … ; B = …` |
| F6 | Điện thoại ngang: các nút ‹ ⚗ ⊞ và cụm thao tác chỉ 40 px; nút ▾ 28×24. | khó chịu | **Đã sửa.** Lên 44 px. |
| G2 | Farm không chỉ đường tới ruộng (lối lên là bậc đá hẹp). | khó chịu | **Đã sửa.** Gợi ý có hướng, ví dụ "Bậc đá ↑ 8 m". |
| G3 | Farm: nút đang tắt trông vẫn như bật (preflight Tailwind ép opacity 1). | khó chịu | **Đã sửa.** Dùng `!important`. |
| F7 | Thẻ hướng dẫn và mục tiêu che 40–60 % nửa trái màn; nét kéo bắt đầu dưới thẻ bị nuốt; "Bỏ qua" xong lại hiện ngay hướng dẫn khác. | khó chịu | **Đã sửa** (xem "Đợt sửa F7 / F8 / F11"). Kéo băng bắt đầu dưới thẻ đặt được 7 ô. |
| G4 | Hướng dẫn trong farm là hướng dẫn chung của thế giới, không dạy cuốc / tưới / gieo. | khó chịu | **Đã sửa** (`75a46be`): thẻ 5 bước ra ruộng → cuốc → gieo → tưới → đợi lớn, mũi tên chỉ ô / lối lên, bỏ qua được. |
| G5 | Chip "2 ô đang héo" hiện ngay ngày 1; chạm vào không có tác dụng. | khó chịu | **Đã sửa:** chỉ tính cây của người chơi; chạm dải → máy quay về ô khát gần nhất + cầm bình tưới. |
| G6 | Hai biểu tượng ✋ trùng nghĩa. | khó chịu | **Đã sửa:** công cụ "Thu hoạch" có biểu tượng riêng. |
| G7 | Máy quay bị nhà / bảng / cây che khuất. | khó chịu | **Đã sửa:** bảng tự mờ; nhà / kho / sạp kéo máy quay vào hoặc nâng lên; tán và thân cây đục lỗ mờ (Đợt sửa 2). |
| F8 | Màn 22: đặt sà lan lên luồng chỉ báo "Ô đã có công trình", không gợi ý đặt vào ô nước trống cạnh luồng. | khó chịu | **Đã sửa.** Cầm Sà lan thì ô đặt được viền ngọc; chạm lên luồng báo đúng chỗ. Chạm ô viền đặt được sà lan. |
| F11 | Màn 3, bài áp dụng: lời giải và nút "Màn tiếp" bị đẩy khuất, phải cuộn mà không có dấu hiệu cuộn. | khó chịu | **Đã sửa.** Điện thoại ngang: thẻ hai cột, không phải cuộn (844 và 667, vi + en). Thẻ nào buộc phải cuộn có dấu "▾ Còn nữa". |

**Lỗi nhỏ:**
- Chữ hotbar 9 px; tăng lên 10 px thì "Đèn khối" bị cắt. **Đã sửa:** 10 px, tên dài xuống 2 dòng theo từ ("Đèn / khối").
- Nhãn "(R)" và "Esc" vẫn hiện trên điện thoại. **Đã sửa:** ẩn khi `pointer: coarse`; hướng dẫn có câu riêng cho màn cảm ứng.
- Tên công cụ trên thẻ khác tên trên thanh dưới. **Đã sửa:** một nguồn tên `lib/world/factory/toolNames.ts`.
- Máy quay tự nhảy khung. Chưa sửa (ngoài phạm vi đợt này).
- Nút ✕ đè lên ô "Vật liệu". **Đã sửa:** ✕ nằm trong hàng tiêu đề.
- Bong bóng lời NPC bị mép màn hoặc nút che. **Đã sửa:** kẹp vào vùng an toàn, né HUD. Cụm vòng công cụ farm 7 → 0 chỗ chồng.
- Bố cục nhảy khi tải xong. **Không tái hiện được trong nhà máy:** đo vị trí HUD mỗi 0,5 s trong 6 s sau khi vào, không khối nào xê dịch. Ghi chép QA (g11 / g18) cho thấy chỗ nhảy là màn mở đầu của thế giới (nút "Vào thế giới" tụt khi tải xong), nằm ngoài phạm vi nhà máy. Đo lại màn mở đầu (đã có tên lưu sẵn) cũng không thấy nhảy.

## Đợt sửa F7 / F8 / F11 (1/12/2026, chạm giả lập 844×390)

**F7 — hướng dẫn và mục tiêu:**
- Dòng mục tiêu điện thoại ngang chỉ còn MỘT hàng 40 px. Trước: 460 × 67 px, chip "Hướng" nằm hàng riêng.
- Thẻ hướng dẫn gọn (290 × 66 px). Thu được thành chip 44 px: biểu tượng, bước n/N, chữ bước ≤ 2 dòng.
- Thẻ tự thu khi người chơi chạm cảnh, hoặc sau 9 s. Chạm chip để mở lại.
- Thân thẻ hướng dẫn và thân thẻ "Công cụ mới" không bắt chạm; chỉ nút bấm được.
- Thẻ "Công cụ mới" ôm nội dung. Trước: luôn 300 px dù chỉ có 1 công cụ.
- Nhịp nghỉ: xong một bước, thẻ báo ✓ trong 0,9 s rồi mới sang bước kế. Xong một bài thì nghỉ 5 s.
- "Bỏ qua" nghỉ 25 s. Sau đó trong màn ấy, bài công cụ khác chỉ mở khi người chơi tự cầm công cụ đó.
- Hướng dẫn chỉ vào vật trong cảnh: ô băng (đặt bộ chia), máy (chạm xem), bến bốc, cổng logic, ô nước đặt sà lan.
- Phát hiện thêm: màn cảm ứng không đổi được phép cổng logic (chỉ có phím C). Đã thêm chip AND / OR / NOT / XOR / CHỐT / ĐẾM trên thẻ cổng.

**F8:** `lib/world/factory/placeHint.ts` (thuần) tìm ô nước trống kề luồng / bến / đèn. Chỉ để hiện, luật lõi không đổi.

**F11:** thẻ kết quả màn 1–3 trên điện thoại ngang chia hai cột:
- trái: số liệu và vì sao;
- phải: bài áp dụng (3 đáp án một hàng), lời giải, nút.

Trả lời xong, thẻ tự cuộn tới nút nếu cần.

**Ảnh** (`shots/fix-*`):
- trước: `fix-f7-before-load`, `-l2`, `-l22`, `fix-f8-before`, `fix-f11-before-a`, `-b`;
- sau: `fix-f7-after-l2-a` … `-e-step2` (thẻ gọn → kéo dưới thẻ → ✓ → bước 2), `fix-f8-after-a-spots`, `-b-onlane`, `-c-placed`, `fix-f11-after-a`, `-b`;
- script dò: `fix-audit-{vi,en}-{844x390,667x375}-{coach,coach-chip,res3-quiz,barge-hint,res8}`.

**Script dò** `ui-overflow-audit`: thêm trạng thái `coach`, `coach-chip`, `res3-quiz` (báo "Màn tiếp thấy / khuất"), `barge-hint`.

| Khổ | vi (tràn / chồng) | en (tràn / chồng) |
|---|---|---|
| 844 × 390 | 0 / 0 | 0 / 0 |
| 667 × 375 | 0 / 0 | 0 / 0 |
| 390 × 844 | 0 / 0 | 0 / 0 |
| 1366 × 768 | 0 / 0 | 0 / 0 |
| 1920 × 1080 | 0 / 0 | 0 / 0 |

Lần chạy đầu bắt được hai lỗi, đã sửa và chạy lại:
- `glass` 844 vi: dòng mục tiêu mở đè hộp kính 17 px. Lỗi có từ khi màn 1 lần đầu cầm Xem; giờ dòng mục tiêu nhường khi hộp kính mở.
- `res8` 667 en: toast đè thẻ kết quả 6 px, do hàng tiêu đề cao thêm. Đã hạ hàng tiêu đề về 44 px.

**Kiểm:**
- tsc 0 lỗi; eslint sạch các file đã sửa.
- Test `tests/world/factory*`, `qaBlind*`, `hubFactoryGate`: 364 / 364. Có `qaBlindFix.test.ts` mới, 7 test hồi quy.

**Còn mở / chưa kiểm:**
- Điện thoại thật.
- Chữ công thức màn 3 bản en vẫn là tiếng Việt ("BCNN… lõi"). Lỗi dữ liệu màn, ngoài phạm vi UI.
- Máy quay tự nhảy khung.

## Đợt sửa 2 (1/12/2026): tán cây, Bảng Việc Làng, HUD dọc, chơi tay bản tiếng Anh

Làm tiếp phần dở của agent trước (thay đổi chưa commit). Đã đọc lại từng phần trước khi áp:
- giữ: shader đục tán, ẩn HUD khi bảng farm mở, bảng 1 cột ở điện thoại dọc, hạ cụm bản đồ nhỏ khỏi tai thỏ, xu + dải khát xếp cột, hai preset `farm` / `hud` của script dò;
- sửa thêm: đục cả **thân** cây (thân chắn nhân vật ở góc thấp); dải khát giữ một dòng (bản cũ cho xuống 2 dòng → đè nút ⊞ 5 px ở vi 390×844); script dò đợi màn tải tắt hẳn (bản cũ chụp nhầm màn tải ở Quảng trường).

**1. Tán / thân cây chắn máy quay** (`lib/world/farm/canopyFade.ts`, `farmFx.farmToon`, `FarmScene.CanopyFade`):
- Mặt lá / vỏ cây (aKind 6–7) nằm trong "ống nhìn" từ máy quay tới ngực nhân vật bị đục lỗ Bayer 4×4. Mức đục tăng mượt theo khoảng cách tới trục, nên lỗ trượt theo khi người / máy quay di chuyển, không bật tắt.
- Trong ống giữ ~1/8 lá để vẫn thấy dáng tán. Lá sát ống kính (< 1,1 m) đục hết. Phần thấp hơn ngực − 0,6 m (luống rau, bụi) giữ nguyên. Bóng đổ không đổi.
- Vào cảnh thì bật dần trong 0,4 s.
- Ảnh: `fix2-tree-before-1366-a` / `-b` → `fix2-tree-after-1366-a` / `-b` (a: thân chắn; b: máy quay chui trong tán). Ảnh trước của agent cũ: `fix2-tree-before-844*`, `fix2-tree-before-1366`.

**Hiệu năng** (`__perf`, Iris Xe, 1366×768, trung vị 3 × 4 s; đo trước / sau trong CÙNG phiên, đổi shader bằng cách nạp lại):

| Góc | Trước | Sau |
|---|---|---|
| O: chỗ xuất phát, không có cây | 59,2 fps · GPU 15,6 ms | 59,0–59,9 fps · 15,4–15,7 ms |
| A: thân cây chắn | 51,0 fps · 16,4 ms (nhiễu) | 56,2–59,2 fps · 15,5–16,3 ms |
| B: máy quay trong tán, tán phủ kín màn | 56,4 fps · 16,2 ms | 46,5–51,2 fps · 18,1–19,8 ms |

- Góc thường: không đổi.
- Trường hợp xấu nhất (B): GPU +2…3,5 ms, vì cảnh phía sau tán giờ phải vẽ (trước đó tán che kín nên GPU bỏ qua). Mức này ngang chi phí nhìn cảnh đó bình thường. Vẫn ≥ 46 fps.
- Máy nhiễu nhiều giữa các phiên: cùng góc O, có phiên đo được 45–51 fps. Chưa đo trên điện thoại.

**2. Bảng Việc Làng (`board`)** (`farmui-village.css`):
- Bảng farm mở thì ẩn HUD bên dưới: bảng giờ, ⊞, cụm trên trái / phải. Bảng nào cần số xu (sạp, chợ, đèn trôi) tự hiện số xu trong bảng.
- Điện thoại dọc: một cột, bớt khoảng chừa của dòng việc → 3 tờ vừa 390×844, hết thanh cuộn 2 px.
- Thanh cuộn (nếu có) tô màu gỗ.
- Ảnh: `fix2-board-before-en-{844x390,390x844}` → `fix2-audit-after-{vi,en}-{5 khổ}-board`.

**3. HUD dọc** (`hud.css`, `farmui.css`, `Hud.tsx`):
- Cụm bản đồ nhỏ hạ 8 px khi có tai thỏ: chữ "N" không còn lấn vùng an toàn. Máy không tai thỏ giữ nguyên.
- Farm dọc: xu và dải "cần tưới" xếp thành cột bên phải, không dồn sang trái đè nhiệm vụ ghim. Dải khát giữ một dòng.
- Vệt máu (`w-hp__trail`) nằm chồng dưới thanh máu là cố ý → đánh dấu `data-audit-skip`. Script dò từng báo nhầm là chồng lấn ở Quảng trường.
- Kiểm lại ở 390×844 vi + en: Quảng trường, nhà máy, farm, Thung lũng Hàm số (`valley`) đều 0 / 0.
- Ảnh: `fix2-hud-before-en-390x844-{hub,farm,factory}` → `fix2-hud-after-{hub,factory,valley}-*`, `fix2-audit-after-*-390x844-{base,thirst}`.

**4. Chơi tay bản TIẾNG ANH** (chạm giả lập 844×390, mobile, DPR 2, tai thỏ):

Đã chơi bằng chạm:
- Farm: hướng dẫn 5 bước (ra ruộng → cuốc → gieo → tưới → đợi lớn), Chợ Trải Khăn, Cầu Gom Gỗ.
- Nhà máy: màn 1 (dự đoán, chạm băng ngược).
- Màn 2, 3 và 22: soát chữ qua script dò. Script đặt sẵn trạng thái (hướng dẫn, dự đoán, kết quả + bài áp dụng màn 3, gợi ý sà lan màn 22) rồi chụp; tôi tự đọc từng ảnh.

Mỗi màn đều quét DOM tìm chữ có dấu tiếng Việt. Chỉ còn tên riêng "Sương" trong nhiệm vụ cốt truyện.

| Lỗi | Sửa |
|---|---|
| Thanh máu ghi "Lữ Khách" khi chưa gõ tên. Màn chọn nhân vật hiện dòng giới thiệu tiếng Việt. | `avatarText()`: tên mang nghĩa có bản en ("Traveler", "Professor Lao", "Telly", "Kỳ · Astronaut"), tên riêng giữ nguyên; 21 dòng giới thiệu en. |
| Màn mở đầu trên cảm ứng bảo "press Esc to exit". | Câu riêng cho `pointer: coarse`: "The game opens in fullscreen." |
| Thẻ hướng dẫn farm bước 1 ghi "Field ← 8 m" trong khi chip cạnh nút ghi "↙ 3 m": thẻ chỉ vẽ lại theo phút game. | Bước 1 dò 250 ms, vẽ lại khi chữ đổi. |
| Cầu Gom Gỗ: "0/100 wood · next: 16" khó hiểu. | "16 more for the next stage" / "còn 16 tới mốc kế". |
| Nhà máy, thẻ công trình: dòng "vì sao tắc" bị cắt còn 1 dòng ("…doesn't accept from this…"). | Cho 2 dòng; câu en / vi ngắn lại ("the tile ahead won't take items from here (output face, belt front, splitter side)"). |
| Nhà máy: chip "Facing: runs →" đọc lủng củng. | "Direction: runs →". |

Chạy tốt, không phải sửa:
- Các thẻ dự đoán / kết quả / bài áp dụng màn 1–3 và 22.
- Bản đồ chọn màn ("Binh Luu Wharf").
- Thẻ Chợ Trải Khăn.
- Năm bước hướng dẫn farm bằng chạm. Chỉ chạy quá bậc đá một lần, vì cần ảo đẩy hết cỡ là chạy.

Ảnh: `fix2-en-before-*` → `fix2-en-after-*`, `fix2-en-farm-*`.

**Script dò** `ui-overflow-audit.mjs`:
- Preset `farm` (12 trạng thái) và `hud` (`--scene`).
- Chờ màn tải tắt yên 2,5 s mới đo.

| | farm vi | farm en | nhà máy (11 trạng thái liên quan) vi / en |
|---|---|---|---|
| 844 × 390 | 0 / 0 | 0 / 0 | 0 / 0 · 0 / 0 |
| 667 × 375 | 0 / 0 | 0 / 0 | 0 / 0 · 0 / 0 |
| 390 × 844 | 0 / 0 | 0 / 0 | |
| 1366 × 768 | 0 / 0 | 0 / 0 | |
| 1920 × 1080 | 0 / 0 | 0 / 0 | |

Nhà máy bản en 844×390 đủ 55 trạng thái: 0 / 0.

**Kiểm:**
- tsc 0 lỗi; eslint sạch các file đã sửa.
- Test `tests/world/{farm*, factory*, qaBlind*, collide*, hub*Gate}`: 449 / 449. Có `qaBlindFix2.test.ts` mới, 7 test hồi quy.

**Còn mở / chưa kiểm:**
- Điện thoại thật; hiệu năng đục tán trên điện thoại (mới đo laptop 1366).
- Nhà máy màn 2–3 và 22: chưa chơi trọn bằng tay ở bản en (QA trước đã chơi bản vi).
- Farm bản en: Đèn Trôi Bến, ngủ, thư, ghé vườn.
- Thẻ công trình lúc tab "Hướng dẫn" vừa hiện lần đầu (4,5 s): thẻ thu thấp lại, nút "Thước băng" tạm khuất. Đây là thiết kế cũ của khe, sau 4,5 s tự trở lại. *(Đợt 3: đã sửa.)*
- Không đổi luật lõi nhà máy, fixture vàng hay GLB. Không có asset mới.

## Đợt 3 — nhà máy màn 4–24 (1/12/2026)

**Cách chơi:**
- Máy tính 1366×768: chỉ chuột / phím, theo những gì thấy trên ảnh.
- Điện thoại ngang 844×390: chạm giả lập CDP (mobile, DPR 2, tai thỏ 47 px), không gọi hàm nội bộ. JS trong trang chỉ để đo.
- Thiết lập ngoài lúc chơi (một lần): ghi sao màn 1–23 để mở bản đồ; ẩn huy hiệu "Issues" của Next khi chụp điện thoại.
- Hai chỗ phải đọc mã màn để đi tiếp (ghi rõ trong bảng): vị trí cửa lấy nước màn 13, cách đặt bến màn 23. Đây chính là chỗ khựng của người chơi thật.

**Kết quả từng màn** (đại diện các cơ chế):

| Màn | Cơ chế | Khổ | Sao | Ghi chú |
|---|---|---|---|---|
| 4 Nhịp Qua Khe | tay gắp, bộ chia | máy tính | ★ | |
| 5 Màu Đi, Màu Ở | tay lọc | máy tính | ★★ | |
| 7 Mẽ Hàng Đêm | kho đệm | máy tính | ★★ | lần đầu chưa đạt (hở 1 ô) |
| 8 Qua Vai Đá | hầm / cầu | máy tính | ★★ | lần đầu **sập thế giới** (F12) |
| 9 Đường Dây Qua Mù | điện (cột) | máy tính | ★★ | |
| 10 Chia Một Luồng Gió | điện (gió 80 W) | máy tính | ★ | |
| 13 Bể Đầy Lúc Nào? | ống, bơm (triều) | điện thoại | ★★ | lần đầu chưa đạt (bơm đặt ở bãi cạn) |
| 19 Giếng Không Được Cạn | van tràn / logic | điện thoại | ★★ | |
| 23 Một Luồng, Hai Chiều | luồng, bến, sà lan, đèn | máy tính + điện thoại | **chưa đạt** | 3 lần chấm 0 kiện/phút, xem F17–F19 |
| 24 Đội Sà Lan Ba Đảo | đội sà lan | điện thoại | chưa chơi trọn | chỉ xem đề, bánh xe Luồng, máy quay |

8 màn đạt ít nhất ★; màn 23 và 24 chưa đạt.

**Bảng lỗi:**

| # | Màn | Bước | Kỳ vọng | Thực tế | Mức | Đã sửa / chưa |
|---|---|---|---|---|---|---|
| F12 | 8 (và mọi màn có hầm / cầu: 8, 11, 12) | Chạm miệng vào của hầm | Miệng vào sáng, hiện ô ra xanh | **"Thế giới vừa bị gián đoạn"**, phải tải lại trang. `TypeError: sim.at is not a function`: lõi lưới theo trang (`015c46e`, 30/11) đọc mảng qua `sim.at()`, còn gương lưới của giao diện thiếu hàm này | **chặn** | **Đã sửa.** `pairMirror.ts` (thuần) có `at` / `ensureAround`. Chơi lại màn 8: đặt hầm qua vai đá, ★★ |
| F13 | 4 → 5 | Đặt 3 tay gắp đúng hướng ngay | Bài "Tay gắp" xong | Bước "Bấm Xoay (R)" treo suốt màn 4, theo sang màn 5, che bài "Tay lọc" | khó chịu | **Đã sửa.** Đặt thêm tay cũng tính xong; sang màn khác thì bài bắt đầu lại theo màn mới |
| F14 | 4, 5, 8, 9 (máy tính) | Mở tab "Tiếp" của thẻ kết quả | Tab và ✕ tách nhau | Hàng tiêu đề dài hơn 440 px, tab "Tiếp" nằm dưới ✕ (đè 21 px). Đệm phải 54 px của tiêu đề bị preflight ép về 0 | khó chịu | **Đã sửa.** Hàng tab xuống dòng, đệm phải `!important`. Script dò thêm kiểu lỗi "hai nút cùng lớp đè nhau" (trước không bắt được) |
| F15 | 5 → 8 | Bấm "‹" cạnh thẻ màn để về chọn màn | Mở bản đồ màn | Rời nhà máy về Quảng trường, tải lại ~30 s. Thẻ màn không có dấu gì cho biết chạm vào để chọn màn | khó chịu | **Đã sửa.** Nút rời dùng biểu tượng cửa ra; thẻ màn có dấu ▾ (xoay khi mở) |
| F16 | 13 | Đọc đề "lạch sâu Tây Bắc / cầu tàu giữa / bãi cạn" rồi tìm chỗ đặt bơm | Cảnh chỉ chỗ hút được nước | Không có dấu gì. Chạm vào cầu tàu (mô hình mảnh, lệch nửa ô) báo "Không xây trên nước" 3 lần | khó chịu | **Đã sửa (đợt 4).** Đợt 3: bài Lưu chất chỉ ô đất trống sát nước. Đợt 4: ô đất chìa ra nước một ô bề ngang (cầu tàu) phủ sàn gỗ kín đúng ô lưới + cọc, bỏ gờ thép sân (`dressPlan.planPiers` / `pierGeo`), ảnh `f4-m-51/52-l13-pier`. **Chưa:** chưa phân biệt sâu / cạn bằng hình |
| F17 | 23 | Đặt Bến bốc rồi đọc thẻ | Biết bến đang quay về đâu | Thẻ không nói hướng; mặc định quay ra nước. Lời bài "Xoay bến về phía kho" không đủ | khó chịu | **Đã sửa.** Thẻ bến: "Quay về bờ ← — kho / bến nhận phải ở ô phía đó"; thẻ luồng một chiều: "Chạy →" |
| F18 | 23 | Nhìn luồng một chiều vừa kéo | Thấy chiều chạy | Chevron "‹ ‹ ‹" trên luồng kéo từ tây sang đông; không rõ chevron chỉ chiều chạy hay ngược lại | khó chịu | **Đã sửa (đợt 4).** Shader mặt luồng vẽ đỉnh chữ V ở phía SAU (luồng chạy đông hiện "‹ ‹ ‹") → mũi ">" dày, đỉnh phía trước, một mũi mỗi ô (`factoryBargeRig.CHEV` / `laneChevron`, có test). Ảnh `f4-m-11-lane`, `f4-m-35-loop` |
| F19 | 23 | Chấm (bến quay về kho, 2 sà lan, vòng một chiều) | Có kiện tới chợ, hoặc lý do rõ | 0 kiện/phút. Lời giải thích chỉ nói "đầu ra cách nguồn 5 ô đâm vào vách bậc không dốc"; sà lan đứng yên, không báo vì sao | **chặn** (với người mới) | **Đã sửa (đợt 4).** Không phải lỗi lõi: bố cục người chơi (tái hiện từ ảnh) để bến bốc / bến dỡ TREO cạnh vòng một chiều — không ô luồng nào chạy VÀO bến → sà lan IDLE, không tìm được bến (luật đúng, fixture vàng không đổi). Gợi ý cũ "đầu ra đâm vách bậc" là chẩn đoán SAI (kho xuất về ô bến). Đã: `waterDiag.ts` chẩn đoán trên bố cục chạy lạnh cho thẻ kết quả + thẻ "Vì sao" màn 22–24; vòng vàng đúng ô; nhãn trong cảnh "Sà lan A · không có đường tới bến bốc" / "· kẹt" + vòng hổ phách / đỏ; thẻ bến / sà lan báo lỗi; đặt bến lệch kho báo ngay. Chơi lại bằng chạm 844×390: ★1 (60/phút) — xem mục Đợt 4 |
| F20 | 13 | Cầm Ống, chạm–chạm | Chữ nói "ống" | "Chạm ô cuối để nối **băng**" | nhỏ | **Đã sửa.** "nối ống" / "vạch luồng" theo công cụ |
| F21 | 13, 19, 23 (điện thoại) | Chạm "Toàn cảnh" rồi chọn công cụ | Máy quay giữ khung | Chọn công cụ / mở bánh xe là máy quay tự phóng to lại | khó chịu | **Đã sửa (đợt 4).** "Toàn cảnh" giữ tới khi người chơi tự chụm / cuộn (hoặc sang màn); đổi công cụ / mở bánh xe không phóng lại. Chưa bấm Toàn cảnh thì vẫn kẹp ô ≥ 32 px khi cầm công cụ (độ chính xác chạm) |
| F22 | 13 (điện thoại) | Nhìn nút CHẤM sau khi sửa preflight | "CHẤM" | "CHAM": line-height 1 làm mất dấu chữ HOA (lỗi do chính đợt này) | khó chịu | **Đã sửa** trước khi commit: line-height 1,25 |
| F23 | 22–24 (máy tính) | Đọc hotbar | "Luồng 1 chiều" | "Luồng …" (cắt 1 dòng) | nhỏ | **Đã sửa.** Tên hotbar xuống 2 dòng theo từ trên máy tính / dọc |
| F24 | 19 | Đọc đề | Biết mức đạt | Đề "Làng cần 3 600 L/phút", nhưng mạch chỉ bù 1 200 → tưởng không thể đạt. Hàm chấm cần ≥ 1 000 | khó chịu | **Đã sửa** (chỉ chữ): "Làng muốn 3 600 L/phút, nhưng giao trung bình ≥ 1 000 L/phút là đạt" |
| F25 | 7 | Thẻ kết quả khi chưa có hàng tới | Số đo hoặc "—" | "chờ nhiều nhất **?** kiện" | nhỏ | **Đã sửa:** "—" |
| F26 | 19 | Đọc nhãn bến khi nước tới | Cùng đơn vị với đề (L/phút) | Nhãn "Bến A · 36/ph" trong khi đề ghi 3 600 L/phút | nhỏ | **Đã sửa (đợt 4).** Nhãn bến theo loại hàng: nước "3.600 L/ph · 54.000 L", kiện "36 kiện/ph" (gọn: "/ph"); lưu chất không bị kẹp theo tốc độ nguồn kiện (`sinkLabel.ts`, `host.ts`) |
| F27 | 9, 23 | Tải lại trang giữa màn | Giữ câu dự đoán đã trả lời | Thẻ dự đoán hỏi lại; thẻ kết quả ghi "Chưa dự đoán (bàn thử: 0)" | nhỏ | **Đã sửa (đợt 4).** Dự đoán đã trả lời lưu theo màn (`predictMemo.ts`, localStorage), khôi phục khi vào lại màn (hoặc lấy dự đoán đầu đã ghi trong tiến độ); ảnh `f4-m-25-reload` |
| F28 | 5 | Kéo băng trước khi đặt tay lọc | Bến A nhận kiện | Cát đứng đầu băng chặn bến A ("0/ph"); nhãn bến không nói "món sai loại ở cửa bến". Chấm chạy lạnh nên vẫn đạt; sau khi chấm có toast "cảnh đang chạy còn hàng tắc cũ — bấm Chạy lại (T)" | nhỏ | **Chưa** (nhãn bến thuộc cảnh) |
| F29 | 5 (máy tính) | Bấm lại ô "Băng" đang chọn | Vẫn cầm Băng | Về "Xem"; nét kéo sau đó thành xoay máy quay | nhỏ | **Chưa** (hành vi bật / tắt có chủ ý) |
| F30 | 4 | Bài "Bộ chia" khi chưa có băng | Chỉ chỗ đặt | "Đặt lên ô băng" khi chưa có ô băng nào | nhỏ | **Chưa** (mũi tên hiện ngay khi có băng) |
| F31 | 8 | Đọc bài Hầm / Cầu | Đúng công dụng màn này | "cho băng vượt nhau" (màn 8 dùng để vượt vai đá) | nhỏ | **Đã sửa:** "đưa băng qua đá, qua nước hay qua băng khác" |

**Các mục PLAN "UI lượt 5" còn mở:**

| Mục | Đã làm |
|---|---|
| Preflight cỡ chữ: ô bánh xe máy tính 14 px, nút CHẤM / ĐO | `ui7.css`: ô bánh xe 11 px `!important` (máy tính + dọc), CHẤM / ĐO 15 px máy tính, 12,5 px điện thoại ngang (line-height 1,25). Đo lại: CHẤM 15 px |
| 3 tab chờ: nhãn không đủ chỗ ở hàng cuối khe | `laneTabsFit`: nhãn ngang không vừa → nhãn 10 px **dưới** biểu tượng, vẫn không vừa mới chỉ biểu tượng. Chỉ áp ở hàng cuối khe; cạnh hotbar giữ như cũ (bản đầu áp cả cạnh hotbar → tab chạm ô "Xem" 14 px ở 667, script dò bắt được, đã lùi) |
| Thẻ công trình thu thấp, "Thước băng" khuất 4,5 s khi tab "Hướng dẫn" hiện lần đầu | `laneHintOn`: thẻ công trình đang hiện thì hoãn gợi ý nhãn (không đánh dấu đã gặp); gợi ý chạy lần sau khi khe không có thẻ công trình |

**Test hồi quy** `tests/world/qaBlindFix3.test.ts` (7 test):
- F12: gương lưới có `at`, `checkPair` không ném;
- F13: bước Xoay;
- F16: cửa lấy nước;
- tab xếp nhãn dưới biểu tượng;
- hoãn gợi ý nhãn khi có thẻ công trình;
- cỡ chữ `!important`, CHẤM không mất dấu, tên hotbar 2 dòng;
- tab thẻ kết quả xuống dòng, nút rời, chữ chạm–chạm, hướng bến.

**Ảnh** (`shots/f3-*`, đã lọc còn 52):
- `f3-d-*` máy tính, `f3-m-*` điện thoại;
- F12: `f3-d-36-l8` (trước khi sửa, sập) → `f3-d-43-l8`, `f3-d-45-l8-res`;
- F14: `f3-d-14-l4-tiep` → `f3-fix-res-tabs-1366`;
- F17: `f3-d-74-dockcard` → `f3-d-75-dockrot`;
- F16: `f3-m-15-l13` → `f3-m-20-l13` (ô sáng sát nước), `f3-m-36-l13`.

**Kiểm (đợt 3):**
- tsc 0 lỗi; eslint sạch các file đã sửa.
- Test `tests/world/{factory*, qaBlind*, hubFactoryGate*}`: 379 / 379.
- Script dò `ui-overflow-audit` (55 trạng thái mỗi khổ, có kiểu lỗi mới "hai nút cùng lớp đè nhau"):

| Khổ | vi (tràn / chồng) | en (tràn / chồng) |
|---|---|---|
| 844 × 390 | 0 / 0 | 0 / 0 |
| 667 × 375 | 0 / 0 | 0 / 0 |
| 390 × 844 | 0 / 0 | 0 / 0 |
| 1366 × 768 | 0 / 0 | 0 / 0 |
| 1920 × 1080 | 0 / 0 | 0 / 0 |

- Lần chạy giữa chừng bắt được 1 lỗi do chính đợt này: 667 vi `lane-q`, tab chờ xếp nhãn cạnh hotbar chạm ô "Xem" 14 px → bỏ xếp nhãn ở chỗ cạnh hotbar, chạy lại 0 / 0.
- Có chủ ý mới: tiêu đề phụ "KIỆN HÀNG ĐẦU TIÊN" của thẻ kết quả màn 1 bị rút 19–29 px ở điện thoại ngang, vì hàng tiêu đề giờ chừa chỗ cho ✕ (trước chữ chạy xuống dưới ✕).
- Ảnh script dò: `shots/f3-audit-{vi,en}-{667x375,844x390}-{lane-q,res8,wheel}`, `shots/f3-audit-en-{1366x768,1920x1080,390x844}-{res8,wheel}`.

**Còn mở / chưa kiểm (đợt 3):**
- Màn 23 chưa đạt (F19 — đợt 4: đã đạt ★1 bằng chạm), màn 24 chưa chơi trọn. Màn 6, 11, 12, 14–18, 20, 21 chưa chơi.
- Bản en: chỉ chạy script dò, chưa chơi tay màn 4–24.
- Điện thoại thật; tay cầm trên các màn mới; âm thanh.
- Gợi ý nhãn 3 tab ở hàng cuối khe: mới kiểm bằng test thuần và script dò, chưa chụp đúng lúc 3 tab cùng gợi ý lần đầu.
- Không đổi luật lõi, fixture vàng, GLB, cảnh / ánh sáng / âm thanh. Chữ trong `levels2/3.ts` chỉ đổi lời, không đổi số. Không có asset mới.
- `factoryState.ts` (F12) nằm ngoài danh sách file được sửa của đợt. Đã sửa vì lỗi chặn: tách phần thuần sang `pairMirror.ts`, không đổi hành vi khác.

## Đợt 4 — sửa các mục còn mở của đợt 3 (1/12/2026)

**F19 — vì sao màn 23 chấm 0.** Tái hiện đúng bố cục người chơi (ảnh `f3-d-58/59/78`: vòng một chiều hàng 7 → cột 22 → hàng 1 → cột 7, bến bốc (6, 7) và bến dỡ (23, 7) nằm CẠNH vòng) trên lõi: 0 kiện/phút, hai sà lan ở trạng thái IDLE, không kẹt. Nguyên nhân thật: không ô luồng nào chạy VÀO bến (luồng một chiều cạnh bến chỉ chạy ngang qua) → sà lan không tìm được bến. Đây là **luật đúng** (bến là một ô của tuyến), không sửa lõi, fixture vàng giữ nguyên. Lời gợi ý cũ "đầu ra đâm vào vách bậc không dốc" là **chẩn đoán sai**: kho xuất về ô bến (nước, thấp hơn bờ), trong khi bến tự lấy hàng khỏi kho.

Đã làm:
- `lib/world/factory/waterDiag.ts` (thuần): chẩn đoán trên bố cục chạy lạnh, theo thứ tự thiếu sà lan / bến → bến không quay vào kho / chợ → không luồng vào bến → sà lan / bến bốc / bến dỡ không có đường (chỉ đúng ô luồng một chiều CỤT nếu có) → KẸT (vòng chờ của lõi: tên sà lan theo ô nhà + chỗ "ở bến bốc / ngay trước bến / trong eo hẹp / cách bến N ô").
- Màn 22–24: `hintOf` + câu "Vì sao" dùng chẩn đoán này; màn 23 thôi nói "vòng đỏ" khi không kẹt (một sà lan: nói về sức chở ~31/phút).
- Trong cảnh: nhãn "Sà lan A · không có đường tới bến bốc" / "Sà lan A · kẹt — chờ nhau" + vòng hổ phách (không đường, sau 1,5 s) / đỏ (kẹt); vòng vàng gợi ý to hơn và nổi trên mặt biển (trước nằm dưới mặt nước ở ô nước — không thấy).
- Thẻ bến: "Không thấy kho" / "Không thấy chợ" / "Không luồng vào"; thẻ sà lan có tên + "Không có đường". Đặt bến không sát kho / chợ → báo ngay lúc đặt.
- `diag.ts`: kho có bến bốc quay vào thì không báo "đầu ra cụt".
- Lỗi phụ tìm thấy khi chơi lại: ↶ không hoàn tác được công trình trên ô nước (gương lưới bỏ qua ô không phải đất) → bấm ↶ lại gỡ băng / kho đặt trước đó. Đã sửa.

**Chơi lại màn 23 bằng chạm giả lập 844×390** (không gọi hàm game; JS chỉ để đo / đọc bản tự lưu):
1. Dựng sai do chạm lệch một hàng (ô nước sát bờ cao): bến bốc nằm cạnh luồng. Thẻ bến dỡ báo "Không thấy chợ"; chấm → "Bến bốc (vòng vàng) không quay vào kho đệm nào…" (`f4-m-16`, `f4-m-20-l23-res1`). Sà lan gắn nhãn "không có đường tới bến bốc" + vòng hổ phách (`f4-m-19-barges`).
2. Dựng lại vòng một chiều qua lối Bắc, bến nằm trên vòng; góc Đông Bắc lỡ quay ra bờ → chấm: "luồng một chiều CỤT ở ô vòng vàng" (`f4-m-37-res2`), vòng vàng đúng ô góc (`f4-m-40-deadend-ring`).
3. Gỡ ô cụt, kéo lại lên → 3 sà lan chạy vòng (`f4-m-42-running`) → **Đạt ★1, 60 kiện/phút** (`f4-m-43-l23-pass`).

**F18:** mũi tên luồng đổi thành ">" dày, đỉnh phía trước, một mũi mỗi ô (`f4-m-11-lane`, `f4-m-35-loop`). **F21:** đổi công cụ giữ "Toàn cảnh" (`f4-m-06-f21-tool`). **F26:** nhãn bến theo loại hàng ("3.600 L/ph", "36 kiện/ph"). **F27:** tải lại trang không hỏi lại dự đoán (`f4-m-25-reload`). **Cầu tàu màn 13:** sàn gỗ kín đúng ô + cọc, không gờ thép (`f4-m-51-l13-pier-zoom`, `f4-m-52-l13-pier-over`). Cùng luật áp cho 4 chỗ neo một ô giữa kênh của màn 12 (đúng là cầu tàu theo đề); mũi đất dài > 3 ô (màn 22) giữ là đất. Test gờ mép sân (`factoryA1b`) đếm trừ ô cầu tàu.

**Màn 22 / 24 với bố cục sai thường gặp** (test `qaBlindFix4`): chưa có sà lan, sà lan đặt ở vũng nước tách luồng, bến dỡ quay ra biển (24), hai sà lan một làn (kẹt ở bến), đèn hướng đúng nhưng không tách làn (vẫn kẹt), không có kho, luồng một chiều không khép vòng, luồng một chiều chạy ngang bến — mỗi ca một lời đúng nguyên nhân; 9 lời giải tham chiếu của màn 22–24 không bị báo nhầm.

**Kiểm (đợt 4):**
- tsc 0; eslint sạch các file sửa; `tests/world/{factory*, qaBlind*}` đạt hết (thêm `qaBlindFix4`, 12 test); `gen-realtime --check` khớp (đã sinh lại `realtime/factory.mjs`).
- `ui-overflow-audit` 13 trạng thái liên quan (l13, l19, l22, dock, water, barge-hint, l23, signal, l24, barge, res8, wheel, lane-q) × 5 khổ: vi 0 tràn / 0 chồng ở cả 5 khổ; en 0 / 0 ở 4 khổ, 390×844 lần đầu báo 2 "clip-x" (nhãn "Dock A · waiting for the first item…" ở l22 / dock), chạy lại riêng và theo chuỗi l13 → l19 → l22 → dock đều 0 — nghi đo lúc máy quay đang chuyển, chưa tìm ra nguyên nhân chắc chắn.

**Còn mở / chưa kiểm (đợt 4):**
- Ô nước sát bờ cao dễ chạm lệch một hàng trên điện thoại (thị sai giữa mặt đất và mặt biển). Đã có báo ngay khi đặt bến lệch + chẩn đoán, chưa sửa cách chọn ô.
- Gợi ý (vòng vàng) có thể nằm dưới thẻ mục tiêu mở rộng ở điện thoại ngang; máy quay không tự đưa vòng vào khung.
- Chưa chơi tay màn 22 / 24 trên trình duyệt (chỉ test lõi + script dò). Bản en chưa chơi tay. Điện thoại thật, âm thanh chưa kiểm. *(Đợt 5: đã chơi.)*
- Không asset mới, không đổi luật lõi / fixture vàng.

## Đợt 5 — màn 22, 24–27 bằng chạm, bản tiếng Anh trên máy tính (1/12/2026)

**Cách chơi:**
- Điện thoại ngang 844×390: chạm giả lập CDP (mobile, DPR 2, tai thỏ 47 px), chỉ theo ảnh chụp. JS trong trang chỉ để đo (vị trí nút trong bánh xe, nội dung dòng mục tiêu).
- Máy tính 1366×768 bản tiếng Anh: chỉ chuột / phím.
- Thiết lập ngoài lúc chơi: ghi 1 sao màn 1–21 (và 23, 24 khi cần mở màn sau) + đánh dấu "đã xem" các bài hướng dẫn của màn 1–21, như người chơi thật đã đi qua. Bản en: xoá tiến độ để chơi màn 1 từ đầu, rồi ghi sao như trên.
- Lưu ý công cụ: sửa mã khi trang đang mở → HMR của Next nạp lại store nhà máy về trạng thái đầu (màn 1, 0 sao) — không phải lỗi game; sau mỗi lần sửa đều tải lại trang.

**Kết quả:**

| Màn | Khổ | Sao | Ghi chú |
|---|---|---|---|
| 22 Chờ Đầy Hay Chạy Đúng Giờ? | điện thoại | **★★** (P95 24 s, C 37) | 1 sà lan, rời bến sau 3 s |
| 23 | điện thoại | — | chỉ kiểm hai lỗi đã biết (thẻ hướng dẫn, câu ngắn) |
| 24 Đội Sà Lan Ba Đảo | điện thoại | chưa đạt (24/phút) | tuyến B đứt một ô trước bến dỡ chung — thẻ kết quả chỉ lặp gợi ý chung (F36) |
| 25 Rẻ Hay Nhiều? | điện thoại | **★★** (60/phút, C 33) | 1 cửa thường |
| 26 Hai Nhịp Phóng | điện thoại | **★★** (150/phút, C 58) | một bệ đón chung, cửa lớn lệch pha +1 s, 0 lần tranh |
| 27 Bão Từ Không Báo Trước | điện thoại | **★** (công khai 90, phút tệ nhất 28) | 1 cửa lớn Nam; lần đầu 0/phút vì băng hụt cảng 2 ô |
| 1 The First Crate (en) | 1366 | **★★★** | hướng dẫn 5 bước bằng chuột + phím R |
| 22 (en) | 1366 | **★★** | |
| 25 (en) | 1366 | **★★** | |

**Bảng lỗi:**

| # | Màn | Thấy gì | Mức | Đã sửa / chưa |
|---|---|---|---|---|
| F32 | 23 (điện thoại ngang) | Lời chẩn đoán dài ở dòng mục tiêu thu một hàng bị cắt "…" (`f4-m-40`) | khó chịu | **Đã sửa.** Lời chẩn đoán đường thuỷ có câu NGẮN (`short`, ≤ 62 ký tự): dòng thu hiện câu ngắn, ▾ / thẻ kết quả hiện đủ lời. Dòng thu đang có gợi ý thì nhường chỗ của chip "Hướng"; điện thoại dọc cho câu ngắn 2 dòng. Ảnh `f5-m-07`, `f5-audit2-*-hint-short` |
| F33 | 23, 25 | Thẻ "Chọn Bộ chia mới ở thanh dưới" ở màn sà lan (23) và chiếm khe suốt màn ra mắt cửa phóng (25) — bài Cửa phóng tới màn 26 mới hiện | khó chịu | **Đã sửa.** `focusOf` (bài công cụ chỉ tự mở khi ≥ một nửa lời giải tham chiếu dùng công cụ đó, đếm theo bài) + `debutOf` (màn ra mắt luôn giới thiệu) + bài của công cụ ra mắt chạy trước. Còn lại chỉ mở khi người chơi tự cầm. Ảnh `f5-m-05` (23: "Đèn khối mới"), `f5-m-11` (25, trước khi sửa thứ tự) |
| F34 | 22 | Bước "Chạm bến bốc…" — mũi tên và vòng sáng chỉ vào bến DỠ cạnh chợ; bến bốc thật nằm dưới thẻ | khó chịu | **Đã sửa.** Đích chỉ bến có p0 = 0 |
| F35 | 23 | Chấm bố cục trống: "…nhưng 0 sà lan chỉ chở được ~31 kiện/phút" (`f5-m-06`) | nhỏ | **Đã sửa:** "Chưa có sà lan…" |
| F36 | 24 | Tuyến A chạy, tuyến B dừng một ô trước bến dỡ chung → 24/phút; thẻ kết quả và tab "Vì sao" chỉ lặp gợi ý chung "làm mạng luồng riêng" (`f5-m-08`, `-09`). `waterIssue` chỉ báo khi KHÔNG tuyến nào chạy | **chặn** | **Đã sửa.** `waterPartial` (levels4): bến bốc không tới được bến dỡ nào / sà lan không tới được bến bốc nào → lời của waterDiag + vòng vàng đúng bến (màn 22–24) |
| F37 | 24 | Hai tuyến chạm nhau (chung bến dỡ) thành một mạng → điều độ dồn về mỏ B; không lời nào nói vì sao | khó chịu | **Đã sửa.** `l24Herd`: "Hai tuyến của bạn chạm nhau ở bến dỡ chung (vòng vàng)… Chợ chỉ giáp nước một mặt: đặt kho đệm ở ô bờ ngay trên / dưới chợ…" |
| F38 | 26 | Cửa lớn đặt cạnh mỏ nhưng mỏ xuất xuống ô trống → phễu 0/15, thẻ vẫn "Sẵn sàng" xanh (`f5-m-14`) | khó chịu | **Đã sửa.** Nhãn "Phễu rỗng" + "⚠ Cửa sổ mở mà phễu rỗng: chưa có hàng vào…"; thêm "Hoãn: bệ đầy" |
| F39 | 27 (điện thoại) | Lời chẩn đoán "Xoay (R) hoặc nối băng…" trên màn cảm ứng (`f5-m-17`) | nhỏ | **Đã sửa:** "Chạm ô đó rồi bấm Xoay ↻" |
| F40 | 27 | Sửa xong lỗi → dòng mục tiêu tự bung khối gợi ý chung 5–6 dòng che nửa cảnh; đóng thẻ kết quả vẫn mở (`f5-m-18`, `f5-m-20`) | khó chịu | **Đã sửa.** Chỉ mở khi có gợi ý / chẩn đoán MỚI; điện thoại đang cầm công cụ + có câu ngắn thì giữ một hàng; về pha xây thì thu lại |
| F41 | 25 (en) | Đáp án "1,5" / "2,5" (dấu phẩy thập phân tiếng Việt) (`f5-d-04`) | khó chịu | **Đã sửa:** `optNum` → "1.5", "Prediction 1.5 — right" (`f5-d-06`) |
| F42 | 22 (en) | "· 1 barges ·" | nhỏ | **Đã sửa:** "1 barge" |
| F43 | 22 (en, 1366) | Công thức dài trong thẻ kết quả nowrap → thẻ cuộn ngang, công thức bị cắt (`f5-d-03`) | khó chịu | **Đã sửa:** công thức xuống dòng trong thẻ (`f5-d-06`) |
| F44 | 25 (en) | "Pick the Launch; place it…" | nhỏ | **Đã sửa:** "Pick Launch on the bar below; …" |

**Ghi lại, chưa sửa (lớn / cần bàn):**
- Điện thoại: chọn công cụ là máy quay tự phóng to (F21: giữ ô ≥ 32 px) — khung người chơi vừa chụm / kéo bị mất; chỉ "Toàn cảnh" giữ khung. Khựng nhiều lần ở 22, 24.
- Thẻ hướng dẫn ở khe trái (điện thoại ngang) có lúc không tự thu thành chip, che bến bốc ở mép trái (22); chữ thẻ rút 2 dòng cắt "…" ("Sà lan tự ch…", "mỗi lầ…").
- Nhãn trong cảnh "Bến A · đang chờ món đầu…" nằm đè đầu luồng / ô cần chạm (22, 24).
- Đặt cửa phóng / công trình có hướng trên điện thoại: không xoay trước khi đặt được, phải đặt rồi chạm → Xoay.
- Màn 24: chợ chỉ giáp nước một mặt nên hai tuyến riêng cần kho đệm ở bờ — giờ chỉ biết qua lời chẩn đoán, cảnh không gợi ý.
- Máy tính: chữ hướng dẫn vẫn nói "Chạm" / "Tap" khi dùng chuột. Thẻ băng màn 1 (en): "Backed up: the tile ahead is full or refuses (filtered dock…)" khi thật ra cuối đoạn băng đổ vào ô trống.
- Tên gọi lệch: thẻ mỏ ghi "Kho hàng"; cảng ghi "Bến A" trong nhãn / lời chẩn đoán, đề gọi "cảng / Meridian Port". "seed kín" (27) là thuật ngữ khó với học sinh.
- Chưa thấy cảnh bão từ khi chơi (tuyến Nam không qua bão); chưa chơi ★2 / ★3 của 24, 27.

**Test hồi quy** `tests/world/qaBlindFix5.test.ts` (12 test): lọc bài công cụ (23, 24, 25, màn ra mắt, màn lớp 1), thứ tự bài ra mắt, câu ngắn của mọi lời chẩn đoán (≤ 62 ký tự), dòng mục tiêu, bố cục trống màn 23, bến bốc đúng, màn 24 tuyến đứt một phần + mạng chung (9 lời giải tham chiếu không bị báo nhầm), nhãn "Phễu rỗng", dòng mục tiêu không bung lại / chữ cảm ứng, bản en (dấu thập phân, "1 barge", công thức xuống dòng).

**Script dò** `ui-overflow-audit` (64 trạng thái mỗi khổ × vi + en; thêm trạng thái `hint-short`: dòng mục tiêu thu một hàng phải hiện trọn câu ngắn ở điện thoại ngang; bước reset xoá gợi ý cũ):

| Khổ | vi (tràn / chồng) | en (tràn / chồng) |
|---|---|---|
| 844 × 390 | 0 / 0 | 0 / 0 |
| 667 × 375 | 0 / 0 | 0 / 0 |
| 390 × 844 | 0 / 0 | 0 / 0 |
| 1366 × 768 | 0 / 0 | 0 / 0 |
| 1920 × 1080 | 0 / 0 | 0 / 0 |

- Lần chạy 844 đầu tiên bắt được đúng lỗi của đợt này: `hint-short` câu ngắn bị chip "Hướng" đẩy cắt 56 px (vi) / 80 px (en) → dòng thu có gợi ý nhường chỗ chip hướng; chạy lại `hint-short` ở 844 và 390: 0 / 0.
- Điện thoại dọc: câu ngắn được 2 dòng (dòng mục tiêu chỉ ~240 px), câu dài nhất vẫn rút "…" ở cuối (tính là "có chủ ý").
- Ảnh: `shots/f5-audit-*` (res8, l23, l25, hint-short), `f5-audit2-*-844x390-hint-short`.

**Kiểm:** tsc 0; eslint sạch các file sửa; `tests/world/{factory*, qaBlind*}` 425 / 425; `gen-realtime` sinh lại, `--check` khớp (levels4 đổi chữ / chẩn đoán).

**Phạm vi đã đụng:** `components/world/factory/**`, `lib/world/factory/{tutorial, waterDiag}.ts` (waterDiag chỉ thêm câu ngắn), chuỗi + chẩn đoán hiển thị trong `levels4.ts` (`waterPartial`, `l24Herd`, câu "chưa có sà lan", "1 barge"), kiểu `HintL2` trong `levels2.ts` (thêm trường tuỳ chọn `short`), `scripts/ui-overflow-audit.mjs`. Không đổi luật lõi, số đo, fixture vàng; không asset mới.

**Chưa kiểm:** điện thoại thật, âm thanh, tay cầm; ★2 / ★3 / bài Sâu của 23, 24, 27; cảnh bão từ lúc chơi.

## Chạy tốt

- **Nhà máy:** kéo băng chữ L, chạm–chạm, chụm ngón để thu phóng. Màn 1–3 đạt ★★★.
- **Farm:** cuốc → gieo → tưới; nhận việc trên bảng; nói chuyện với Cô Lam; Chợ Trải Khăn; nhặt cành rồi góp vào Cầu Gom Gỗ.

## Kiểm

- tsc 0 lỗi; eslint sạch.
- Test `tests/world/{factory*, farm*, hub*Gate, qaBlind, collide}`: 418/418 đạt.
- Script dò tràn:
  - Nhà máy, 844 và 667 (vi + en): 0 / 0.
  - Farm: 0 tràn. Còn 7 chỗ chồng có từ trước ở cụm vòng công cụ.
- Tay cầm: mới giả lập (`pad-picker`, `pad-quest`).

## Chưa kiểm

- Điện thoại thật, tay cầm thật, âm thanh.
- Màn 22 mới đạt ★ (chưa thử ★2 / ★3). Màn 23–24 chưa chơi.
- Farm: Đèn Trôi Bến, thu hoạch / bán, ngủ, quà, thư, đổi đồ, ghé vườn (cần realtime), chơi điện thoại dọc bằng chạm.

## Nhiễu do môi trường (không phải lỗi game)

- Huy hiệu "Issues" của Next dev.
- VRM trả lỗi 500 vì asset nằm trên CDN, nên nhân vật hiện thành hình nộm.
- `[auth] MissingSecret`.
- Ping realtime chưa khả dụng.
