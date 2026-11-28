# Giao diện kiểu game cho điện thoại (không cuộn) — Thế giới Toán

Phản hồi người dùng: "trên mobile chữ hiện rất nhiều trên màn, chỗ nào cũng phải scroll rất khó chịu, nhiều hướng dẫn không ẩn được,
làm nhiều dạng layout hơn giống game khác dùng, hạn chế scroll thôi, đây là game, không phải web".

Phạm vi: **chỉ code** (không đổi `public/world/`), bảng / HUD trong `components/world/ui/*`, `hud.css`, UI riêng của các khu
(Thung lũng, Phòng học, Hầm Bổ đề, Quần đảo Xuyến, Bờ Sóng, Chợ May Rủi, Babel, ZoneHud / WitchHud của Mê cung). Kiểm toán: `AUDIT.md`.

## Khối dựng dùng chung (`components/world/ui/Paged.tsx` + `paged.css`, logic thuần `lib/world/uiFit.ts` có test)

| Khối | Dùng cho | Cách làm |
|---|---|---|
| `GamePanel` | Hành trang, Thư khố, Gương Hoá Thân, Bảo tàng, Kỳ quan, Động tác, Lò rèn | Khung cao cố định (điện thoại ≈ toàn màn), tiêu đề + thẻ tab + nút đóng 44 px, Esc đóng. Nội dung phải vừa khung. |
| `Pager` | Sổ tay, trang Thư khố, Kỳ quan, chi tiết hiện vật, bia Bờ Sóng / Quần đảo Xuyến, phần kết Phòng Trung Hoa, ý tưởng vũ khí | Chữ dài dàn **trang** bằng CSS columns (mỗi cột = một trang), cuộn ngang bằng JS: chấm trang, ‹ ›, vuốt, phím ← →. `onEdge` → sang chương kế (sách lật). |
| `PagedGrid` | Lưới vũ khí / nguyên liệu, mục lục Thư khố, chân dung, hiện vật, sinh vật, động tác, thẻ ma trận, bàn đọc Babel | Đo khung → số cột × hàng vừa đúng (`gridFit`) → chia trang thay vì danh sách cuộn dài; mở đúng trang chứa mục đang chọn. |
| `Hint` | gợi ý trong bảng (Thung lũng, Động tác, Bảo tàng, Lò rèn) | Dòng gợi ý có ×, nhớ đã tắt (`localStorage world.hintsOff`), ẩn hết khi tắt "Hiện hướng dẫn". |
| `ZoneGoals` | mục tiêu Bờ Sóng / Quần đảo Xuyến | Điện thoại: một dòng "◆ Mục tiêu 2/5", chạm mở danh sách. |
| `useCompact` | HUD | `(max-width: 900px), (max-height: 500px)` → bố cục gọn. |

## HUD

- Thanh trên phải: điện thoại chỉ còn **Túi · Menu · ⋯**; ⋯ xổ cột (ngang thấp: lưới 3×2) Động tác / Ống nhòm / Ẩn chữ / Chụp ảnh / Toàn màn / Thoát. Máy tính giữ hàng đầy đủ. Nút ≥ 44 px trên màn cảm ứng.
- `--tb` (cao thanh nút) trên `.w-root` → UI riêng của khu (Phòng học, Hầm, thẻ số liệu các khu) đặt ngay dưới thanh nút thay vì hằng số.
- Dải "sinh vật hoang dã": toast ~6 s khi số tăng, chạm để tắt; số nằm thành chấm đỏ trên bản đồ nhỏ.
- Nhiệm vụ: gọn = một dòng (◆ tên · tiến độ ▾), chạm mở chương + mục tiêu; nhiệm vụ mới tự mở 6 s. Máy tính mặc định mở.
- Màn dọc: bản đồ nhỏ 84 px, cụm trên trái ≤ 48vw, thanh máu + thể lực lên trên cụm nút.
- Tên vũ khí: chip (📖 + tên) trên cùng cụm nút, không đè nút Phép vẽ; thẻ Thế võ ở bên trái cụm nút (dọc: phía trên), luật Nhịp sau (i).
- Hội thoại: thêm **Auto** (tự chạy theo độ dài câu) + **Bỏ qua** (chạy hết, vẫn gọi `onDone` của nhiệm vụ) + bộ đếm câu.
- Bảng / hội thoại / thẻ tư duy đang mở → cần điều khiển ẩn (`:has`), lớp HUD nổi trên nó; đang vẽ Phép vẽ → ẩn HUD phía sau.
- Gợi ý bay chạm để tắt; gợi ý ống nhòm tự mờ sau 6 s; gợi ý đòn của phù thuỷ theo "Hiện hướng dẫn".
- ZoneHud / WitchHud: chế độ ảnh ẩn hết; "ẩn chữ" (L) bỏ la bàn cửa / mốc và thẻ sơ đồ sóng.

## Rủi ro

- `:has()` cần Chrome 105+ / Safari 15.4+ (máy cũ: cần điều khiển vẫn hiện dưới bảng như trước, không hỏng chức năng).
- CSS columns + `scrollTo` trong khung `overflow: hidden`: nội dung đổi cỡ (ảnh tải xong) → đếm lại trang mỗi lần vẽ + khi `load`.
- Bảng Thử thách (`ChallengePanel`) vẫn giữ `overflow-y: auto` làm dự phòng cho câu hỏi rất dài.

## Kiểm tra

`tsc`, `eslint` file đã sửa, `tests/world/uiFit.test.ts` + toàn bộ test world; đo tự động (`AUDIT.md`) ở 844×390, 390×844, 1366×768 trên GPU thật.
