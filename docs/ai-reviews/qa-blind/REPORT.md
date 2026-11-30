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
| F7 | Thẻ hướng dẫn và mục tiêu che 40–60 % nửa trái màn; nét kéo bắt đầu dưới thẻ bị nuốt; "Bỏ qua" xong lại hiện ngay hướng dẫn khác. | khó chịu | Chưa sửa (phải làm lại bố cục). |
| G4 | Hướng dẫn trong farm là hướng dẫn chung của thế giới, không dạy cuốc / tưới / gieo. | khó chịu | Chưa sửa. |
| G5 | Chip "2 ô đang héo" hiện ngay ngày 1; chạm vào không có tác dụng. | khó chịu | Chưa sửa. |
| G6 | Hai biểu tượng ✋ trùng nghĩa. | khó chịu | Chưa sửa. |
| G7 | Máy quay bị nhà / bảng che khuất. | khó chịu | Chưa sửa. |
| F8 | Màn 22: đặt sà lan lên luồng chỉ báo "Ô đã có công trình", không gợi ý đặt vào ô nước trống cạnh luồng. | khó chịu | Chưa sửa. |
| F11 | Màn 3, bài áp dụng: lời giải và nút "Màn tiếp" bị đẩy khuất, phải cuộn mà không có dấu hiệu cuộn. | khó chịu | Chưa sửa. |

**Lỗi nhỏ, chưa sửa:**
- Chữ hotbar 9 px; tăng lên 10 px thì "Đèn khối" bị cắt.
- Nhãn "(R)" và "Esc" vẫn hiện trên điện thoại.
- Tên công cụ trên thẻ khác tên trên thanh dưới.
- Máy quay tự nhảy khung.
- Nút ✕ đè lên ô "Vật liệu".
- Bong bóng lời NPC bị mép màn hoặc nút che.
- Bố cục nhảy khi tải xong.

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
