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
| G7 | Máy quay bị nhà / bảng che khuất. | khó chịu | **Đã sửa** trừ tán cây: bảng tự mờ, nhà / kho / sạp kéo máy quay vào hoặc nâng lên. |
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
