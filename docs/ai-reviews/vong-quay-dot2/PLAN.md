# PLAN — Vòng quay đợt 2: trúng xu lớn, ngọc, quà hiện vật; sửa hình món trúng; 3 trang phục mới (22/12/2026)

Yêu cầu của Hải (22/12):
> cho quay được cả phần thưởng là kim cương hoặc là xu nữa, kiểu 1000 xu, 2000 xu, 5000 xu ·
> fix tỉ lệ quay ra quà hiện vật cao hơn · nhiều skin vẫn bị mất hình · thêm các skin J97, Đàm Vĩnh Hưng, skin avenger

Hải chốt (22/12): làm ở **Rương ở Tiệm quà eclass** (trang "Vòng quay nhân phẩm học đường" /rewards/gacha và mục Hộp bí ẩn);
skin mới **lấy cảm hứng**, tự thiết kế, không dùng tên / mặt / logo của người thật hay Marvel.

Quyết định cũ bị thay: 21/11 "rương chỉ đồ ảo" → nay rương có cả quà hiện vật.

## 1. Hiện trạng
- `lib/game/gacha-shared.ts`: mỗi bậc một bể đều nhau gồm đồ trang trí + vài gói tiền (150 / 300 / 600 / 1 500 xu, 1–2 ngọc).
  Bể đồ có ~15 món mỗi bậc nên gói tiền hầu như không ra (≈ 1/16 trong bậc).
- Không có quà hiện vật trong rương.
- "Mất hình": trang /rewards/gacha (`components/game/GachaScene.tsx`) vẽ món trúng bằng cách mặc lên nhân vật → trúng thú cưng,
  khung, nền, hiệu ứng, bảng tên, danh hiệu thì ô hình trống. Hộp bí ẩn trong tiệm (`GachaSection` → `ItemArt`) vẽ đúng.
  Đã kiểm: mọi tranh studio có đủ trên CDN `eclass-cdn` và Heroku, không thiếu file.

## 2. Thiết kế

### 2.1 Bể quà ba nhóm, chia theo trọng số trong từng bậc
Mỗi lượt: chọn bậc theo tỉ lệ cũ (giữ nguyên, có bảo hiểm) → chọn **nhóm** theo trọng số → chọn quà trong nhóm.
Nhóm trống (vd học sinh online không có quà hiện vật) thì trọng số dồn cho nhóm khác.

Gói tiền mới (`CURRENCY_PRIZES`):

| Bậc | Rương Xu (600 xu) | Rương Ngọc (3 ngọc) |
|---|---|---|
| Phổ thông | 150, 300 xu | — |
| Hiếm | 600, 1 000 xu | 1 000, 2 000 xu |
| Sử thi | 2 000 xu | 2 000, 5 000 xu · 2 ngọc |
| Huyền thoại | 5 000 xu · 1 ngọc | 5 000 xu · 3, 5 ngọc |

Trọng số nhóm (đồ trang trí / tiền / quà hiện vật), số liệu cuối nằm ở `GROUP_WEIGHTS` và được test giữ "không lãi":

| Bậc | Rương Xu | Rương Ngọc |
|---|---|---|
| Phổ thông | 92 / 8 / 0 | — |
| Hiếm | 90 / 8 / 2 | 60 / 25 / 15 |
| Sử thi | 89 / 8 / 3 | 50 / 25 / 25 |
| Huyền thoại | 84 / 10 / 6 | 35 / 25 / 40 |

Bản nháp đầu (tiền 30–35%) làm Rương Xu thành máy in xu (≈ 620 xu/lượt khi đã đủ đồ), nên hạ dần tới khi test qua.
Kết quả mô phỏng 200 000 lượt, đã có đủ đồ, quà hiện vật theo giá tiệm hiện có:

| | xu nhận/lượt | ra quà hiện vật | ra gói tiền | trúng ≥ 1 000 xu |
|---|---|---|---|---|
| Rương Xu, học sinh offline | 474 | 1,6% (≈ 1/62 lượt) | 8% | 3,1% |
| Rương Xu, học sinh online | 492 | 0 | 8,2% | 3,3% |
| Rương Ngọc | 854 | 22,7% | 25% | 19% |

Trước đợt này quà hiện vật không có trong rương (0%).

### 2.2 Quà hiện vật trong rương
- Lấy từ quà thầy tạo trong tiệm (`Reward`, kind PHYSICAL) mà học sinh **đang thấy được** (`visibleRewardWhere`: đang bán, đúng lớp,
  chỉ học sinh offline), còn hàng, chưa chạm giới hạn tháng. Bậc của quà = `rarityOf(price)` (cùng thang nhãn trong tiệm).
- Trúng → trừ kho (có điều kiện, chống tranh chấp), tạo `Redemption` PENDING **giá 0**, ghi chú "Trúng từ Rương …" → thầy trao
  tại lớp như quà đổi bình thường. Hết hàng giữa chừng → đổi sang gói tiền cùng bậc.
- Thầy huỷ / từ chối đơn giá 0: không hoàn xu (không ghi sổ 0 xu), vẫn hoàn kho.
- Đơn giá 0 **không tự hết hạn** sau 30 ngày (hết hạn là học sinh mất quà) và học sinh **không tự huỷ** được
  (`cancelRedemption` chặn; Túi đồ hiện "Thầy trao ở buổi tới" thay nút Huỷ).
- Học sinh online: không có quà "chỉ trao tại lớp" (offlineOnly); quà gửi được cho học sinh online thì vẫn vào bể.

### 2.3 Hình món trúng
- /rewards/gacha dùng chung `ItemArt` với Hộp bí ẩn; tiền: túi xu / ngọc; quà hiện vật: ảnh quà (`imageUrl` hoặc tranh tiệm).
- Bảng tỉ lệ ghi rõ nhóm: "Sử thi 13%: đồ 55% · xu 35% · quà hiện vật 10%".

### 2.4 Ba trang phục mới (lấy cảm hứng, tự thiết kế)
- `outfit-idol` "Ngôi sao nhạc trẻ": áo khoác bomber lấp lánh, áo thun in hình, dây chuyền, giày sneaker.
- `outfit-diva` "Danh ca sân khấu": vest kim tuyến ánh bạc, khăn lụa, nơ, giày bóng.
- `outfit-hero` "Siêu anh hùng lớp học": bộ áo bó xanh đỏ, áo choàng, khiên tròn hình ngôi sao bút chì (không logo thật).
- Tranh vẽ tay bằng Gemini: đưa tranh cả nhân vật ô 0 (đồng phục) và chỉ đổi quần áo → tách nền magenta, canh đầu trùng ô 0
  (dò tỉ lệ + dịch theo độ sáng vùng đầu) → `scripts/studio/outfit-src/<id>.png`.
- **Không** ghép vào `char-bodies.webp`: file đó nằm ở kho CDN, phải tải tay; quên tải là thân trống (đúng kiểu lỗi "mất hình").
  Thân mới để riêng `public/outfits/<id>.webp` + `<id>-skin.webp` (Heroku phục vụ cùng bản deploy), sinh bằng
  `scripts/studio/gen-outfit-bodies.py`; mốc ở `lib/game/outfit-art.ts` (`OUTFIT_BODIES`, `bodyIndexOf`, `bodyAt`).
  Ghép được với mọi kiểu đầu vẽ tay (đầu nữ, đầu tóc dựng…) và màu da.
- Bậc / giá: idol Sử thi · Rương; diva Huyền thoại · Rương; hero Huyền thoại · 10 ngọc. Đều vào bể rương (thêm hứng thú quay).

## 3. Kiểm tra
- `tests/game/gacha.test.ts`: tổng trọng số; mô phỏng 100 000 lượt Rương Xu khi đã có đủ đồ, **tính cả quà hiện vật theo giá**,
  trung bình < 500 xu (giá thấp nhất thầy được đặt); học sinh online không bao giờ trúng quà hiện vật; trúng quà hiện vật ở DB
  tạo đơn giá 0, trừ kho; hết hàng → gói tiền; huỷ đơn giá 0 không ghi sổ.
- E2E `tests/e2e/points.e2e.mjs` (rương) + chụp thẻ kết quả từng loại.
- tsc, eslint, `npm test`.

## 4. Không làm
- Không đổi tỉ lệ bậc, giá rương, trần 3 lượt/ngày.
- Không dùng tên / hình người thật, không logo / nhân vật Marvel.

## 5. Đợt 2 (22/12 tối): vẽ lại trang phục cũ + 6 bộ siêu anh hùng
Thầy báo nhiều bộ "khuyết vai, mất chân". Soi 17 trang phục × 27 kiểu đầu (ghép như `Chibi.tsx`, dò mảnh rời / hở cổ / chạm đáy)
và mọi thẻ đồ trong tiệm (ảnh lỗi): chỉ trang phục lỗi, các mục khác đủ hình.
- Lỗi: 11 thân trong `char-bodies.webp` cắt từ tranh mẫu vốn cụt ở mép dưới → không có chân / giày; Kimono hoa và Váy hoa
  (tô lại từ kimono) mất hai vai vì tóc cô gái kimono che vai, tách tóc là mất vai, còn mảnh trắng lơ lửng; Áo phù thuỷ,
  Hoàng bào có mảnh tím lơ lửng (ánh quả cầu).
- Sửa: vẽ lại cả 11 bộ bằng Gemini như 3 bộ trước (giữ màu và kiểu cũ, đủ vai, có chân và giày) → `public/outfits`.
  `bodyIndexOf` ưu tiên `OUTFIT_BODIES` hơn ô cũ; `paintedLook` không dùng tranh nguyên mẫu khi trang phục đã có thân vẽ lại
  (Học sinh nam mặc đồng phục giờ là đầu tranh + thân mới, có giày). Đồ liền mũ (hoodie tai mèo, giáp, phi hành gia) giữ tranh nguyên.
  Áo phông vẽ thành áo phông thật (ô cũ là hoodie xanh), Ninja thành đồ ninja, Váy hoa thành váy hoa, Hoàng bào thêm áo choàng lông.
- 6 bộ siêu anh hùng thiết kế riêng: nam Siêu nhân Sấm Sét (Sử thi, 4 500 xu), Vệ binh Rừng Xanh (Sử thi, rương),
  Chiến binh Lửa Đỏ (Huyền thoại, rương); nữ Nữ hiệp Hoa Anh Đào (Sử thi, 4 500 xu), Nữ hiệp Băng Tuyết (Sử thi, rương),
  Nữ hiệp Ánh Trăng (Huyền thoại, 10 ngọc).
- Test: `tests/game/painted-look.test.ts` (mọi thân rời dùng thân vẽ lại, kimono mẫu không còn tranh nguyên, 6 bộ có thân).
