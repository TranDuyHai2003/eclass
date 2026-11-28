# Kiểm toán giao diện điện thoại (29/11/2026)

Đo tự động bằng Chrome headless trên **GPU thật** (`--use-angle=d3d11 --enable-gpu`, Intel Iris Xe), trang `/world/preview`, ba cỡ:
**844×390** (điện thoại ngang, DPR 2, cảm ứng), **390×844** (điện thoại dọc, DPR 2, cảm ứng), **1366×768** (laptop, chuột).
Script đo (CDP, không commit vì chứa đường dẫn máy): mở từng HUD / bảng qua `window.__world`, `__prefs`, `__quest`, `__babel` (móc DEV của `/world/preview`), đổi cỡ màn rồi đo. Mỗi trạng thái đo:

- **cuộn**: phần tử `overflow: auto|scroll` có `scrollHeight > clientHeight` (hoặc ngang) — chính là chỗ người chơi phải cuộn;
- **chồng**: cặp chữ / nút / khối HUD giao nhau > 3×3 px (không tính cha–con, chỉ xét trong lớp phủ trên cùng nếu có);
- **tràn**: chữ / nút ra ngoài màn.

Ảnh: `shots/before/<cỡ>-<trạng thái>.jpg`, `shots/after/<cỡ>-<trạng thái>.jpg` (`land` = 844×390, `port` = 390×844, `desk` = 1366×768).

## Vấn đề tìm thấy (trước)

- **HUD dọc**: 8 nút tròn trên phải đè lên bản đồ nhỏ; dải "N sinh vật hoang dã" đè thanh nút + bản đồ; khung nhiệm vụ 3 dòng to; thanh máu nằm sau nút Tấn công.
- **Tên vũ khí** ("Vector Blade") đè nút Phép vẽ (cả ngang lẫn dọc); kim cương đổi vũ khí chạm nút Né / Kỹ năng.
- **Thẻ Thế võ** tràn khỏi mép trên màn ngang (7 phần tử ngoài màn), đè thanh nút.
- **Cuộn dài**: Thư khố (mục lục 2 358 px trong khung 313), Gương Hoá Thân (1 646 / 667), Bảo tàng (1 068 / 667), Sổ tay (502 / 250), Kỳ quan, Động tác, Lò rèn (1 305 / 715), Phòng Trung Hoa (911 / 523), Quỷ Maxwell, Phòng Nghịch lý, Thung lũng, Khách sạn Hilbert (cuộn ngang 750 / 354).
- **Cần điều khiển** vẽ đè lên Hành trang / bảng (cùng z-index, đứng sau trong DOM).
- **Phép vẽ (dọc)**: gợi ý đè thanh nút, 5 mẫu phép tràn ngang, cần điều khiển đè mẫu.
- **UI riêng các khu** đặt theo hằng số `--u * 54/58/64px` → đè thanh nút khi nút cảm ứng 44 px; thẻ số liệu + danh sách mục tiêu của Bờ Sóng / Quần đảo Xuyến đè cụm nhiệm vụ ở màn dọc; gợi ý khu đè bản đồ.
- **Gợi ý không tắt được**: dòng gợi ý bay, gợi ý ống nhòm, gợi ý trong bảng Thung lũng / Động tác / Bảo tàng / Phòng học, gợi ý đòn của phù thuỷ.
- **Bảng điều khiển Siêu khối** (ngang): nhãn các vũ trụ đè nhau.

## Bảng trước / sau
| Trạng thái | 844×390 trước | 844×390 sau | 390×844 trước | 390×844 sau | 1366×768 trước | 1366×768 sau |
|---|---|---|---|---|---|---|
| hud | (màn chờ) | không cuộn | (màn chờ) | không cuộn | (màn chờ) | không cuộn |
| hud-feral | không cuộn · chồng 4 | không cuộn | không cuộn · chồng 23 | không cuộn | không cuộn · chồng 3 | không cuộn |
| tutorial | không cuộn · chồng 3 | không cuộn · chồng 11 ⁴ | không cuộn · chồng 13 | không cuộn · chồng 4 ⁴ | không cuộn · chồng 3 | không cuộn · chồng 7 ⁴ |
| moveset | không cuộn · chồng 25 · tràn 7 | không cuộn | không cuộn · chồng 13 | không cuộn | không cuộn · chồng 3 | không cuộn |
| bag | không cuộn | không cuộn | không cuộn | không cuộn | không cuộn | không cuộn |
| archive-codex | **cuộn 2358/313** · tràn 117 | không cuộn | **cuộn 2285/503** · tràn 99 | không cuộn | **cuộn 2358/503** · tràn 102 | không cuộn |
| sigil | không cuộn · chồng 13 | không cuộn | không cuộn · chồng 32 · tràn 2 | không cuộn · chồng 2 | không cuộn · chồng 10 | không cuộn |
| dialogue | không cuộn | không cuộn | không cuộn | không cuộn | không cuộn | không cuộn |
| guide | **cuộn 502/250** · tràn 4 | không cuộn | **cuộn 454/374** · tràn 1 | không cuộn · tràn 3 | không cuộn | không cuộn |
| characters | **cuộn 953/267** · tràn 46 | không cuộn | **cuộn 1646/667** · tràn 34 | không cuộn | **cuộn 953/600** · tràn 22 | không cuộn |
| museum | **cuộn 638/267** · tràn 18 | không cuộn | **cuộn 1068/667** · tràn 16 | không cuộn | **cuộn 638/600** | không cuộn |
| emotes | **cuộn 302/267** | không cuộn | không cuộn | không cuộn | không cuộn | không cuộn |
| forge | **cuộn 578/287** · chồng 4 · tràn 24 | không cuộn | **cuộn 1305/715** · chồng 7 · tràn 32 | không cuộn | không cuộn | không cuộn |
| console | không cuộn · chồng 13 | không cuộn | không cuộn | không cuộn | không cuộn | không cuộn |
| cave | không cuộn · chồng 2 | không cuộn · chồng 3 | không cuộn · chồng 5 | không cuộn · chồng 4 | không cuộn | không cuộn |
| monty | không cuộn · chồng 3 | không cuộn · chồng 3 | không cuộn · chồng 6 | không cuộn · chồng 5 | không cuộn | không cuộn |
| theseus | không cuộn · chồng 3 | không cuộn · chồng 2 | không cuộn · chồng 3 | không cuộn · chồng 9 | không cuộn | không cuộn · chồng 1 |
| maxwell | **cuộn 325/226** · chồng 6 · tràn 4 | không cuộn · chồng 13 | không cuộn · chồng 4 | không cuộn | không cuộn | không cuộn |
| croom | **cuộn 478/242** · chồng 9 · tràn 26 | không cuộn · chồng 4 | **cuộn 911/523** · chồng 4 · tràn 18 | không cuộn | không cuộn | không cuộn |
| paradox | **cuộn 425/250** · chồng 12 · tràn 6 | **cuộn 386/378** | không cuộn · chồng 5 | không cuộn | không cuộn | không cuộn |
| hilbert | **cuộn 98/87** | không cuộn · chồng 32 | cuộn ngang 750/354 · tràn 34 | không cuộn | không cuộn | không cuộn |
| wonder | **cuộn 359/267** · tràn 2 | không cuộn | không cuộn | không cuộn | không cuộn | không cuộn |
| battle | không cuộn | không cuộn | không cuộn · chồng 1 | không cuộn | không cuộn | không cuộn |
| menu | không cuộn | không cuộn | không cuộn | không cuộn | không cuộn | không cuộn |
| scene-valley | **cuộn 353/263** · chồng 2 · tràn 2 | không cuộn ¹ | không cuộn · chồng 3 | không cuộn | không cuộn | không cuộn |
| scene-study | không cuộn · chồng 8 | không cuộn · chồng 5 ² | không cuộn · chồng 26 | không cuộn · chồng 4 ² | không cuộn | không cuộn |
| scene-vault | không cuộn · chồng 3 | không cuộn · chồng 2 ² | không cuộn · chồng 16 | không cuộn · chồng 8 ² | không cuộn | không cuộn |
| scene-torus | không cuộn · chồng 2 | không cuộn | không cuộn · chồng 6 | không cuộn | không cuộn | không cuộn |
| scene-coast | không cuộn · chồng 3 | không cuộn | không cuộn · chồng 42 | không cuộn · chồng 9 ² | không cuộn | không cuộn |
| scene-bazaar | không cuộn | không cuộn | không cuộn | không cuộn | không cuộn | không cuộn |
| scene-babel | (màn chờ) | không cuộn | (màn chờ) | không cuộn · chồng 2 ² | không cuộn | không cuộn |
| scene-impossible | (màn chờ) | chưa đo ³ | (màn chờ) | chưa đo ³ | (màn chờ) | chưa đo ³ |
| babel-shelf | — | không cuộn | — | không cuộn | — | không cuộn |
| babel-search | — | không cuộn | — | không cuộn | — | không cuộn |
| babel-stair | — | không cuộn | — | không cuộn | — | không cuộn |
| babel-desk | — | không cuộn | — | không cuộn | — | không cuộn |

¹ lần đo sau khi gọn thẻ Đồ thị (lần đo trung gian: 228 / 216).
² chỉ chồng với **thẻ tên khu khi vừa tới** ("Bờ Sóng · Lượng giác…", tự tắt sau vài giây / chạm để bỏ qua) — đo lúc thẻ còn hiện.
³ Sân Bất Khả: renderer Chrome headless treo / quá 120 s khi tải (máy đang ~100 % CPU vì agent khác) → chưa đo được; Mê cung Hoạ âm, Vùng Kỳ quan, Phòng Nghịch lý, Thư khố (cảnh) cùng lý do — kiểm tra tay khi máy rảnh.
⁴ script ép mở thẻ hướng dẫn đúng lúc thẻ tên khu đang hiện (bình thường hướng dẫn đợi thẻ tên khu tắt).

Còn lại: **Phòng Nghịch lý 844×390 cuộn 386 / 378** (thừa 8 px, đã giảm hình minh hoạ xuống 110 px sau lần đo). "chồng" ở Hang / Ba Cánh Cửa / Theseus là thẻ đáy nằm trên cụm HUD đã ẩn (`visibility: hidden` khi thẻ mở) hoặc toast điều khiển của máy tính.

## Cách sửa (xem `PLAN.md`)

| Khu vực | Trước | Sau |
|---|---|---|
| Thanh nút trên | 8 nút tròn, đè bản đồ (dọc) | Điện thoại: Túi · Menu · ⋯ (xổ cột / lưới 3×2), nút 44 px; máy tính giữ hàng đầy đủ |
| Dải sinh vật hoang dã | Nằm lì giữa trên, đè nút + bản đồ | Toast 6 s, chạm để tắt; chấm đỏ có số trên bản đồ nhỏ |
| Nhiệm vụ | 3 dòng (chương / tên / mục tiêu) | 1 dòng ◆ tên · k/n ▾, chạm mở; nhiệm vụ mới tự mở 6 s |
| Tên vũ khí / Thế võ | Đè nút Phép vẽ; thẻ tràn màn | Chip 📖 tên trên cụm nút; thẻ bên trái cụm nút (dọc: phía trên), luật Nhịp sau (i) |
| Hành trang | Lưới cuộn + chi tiết cuộn, cần điều khiển đè | Lưới chia trang + chi tiết chia trang; dọc: lưới trên / chi tiết dưới; tab có số mới |
| Thư khố | Danh sách 45 mục cuộn 2 358 px | Mục lục chia trang (9 trang), trang đọc chia trang; dọc: mục lục ↔ trang đọc (nút quay lại) |
| Sổ tay | Chữ cuộn | Sách lật: chữ chia trang, hết trang sang chương kế; dọc: tranh trên, chữ dưới |
| Gương Hoá Thân / Bảo tàng / Kỳ quan / Động tác / Lò rèn | Panel web cuộn dài | `GamePanel` + lưới chia trang / tab (Hiện vật · Sinh vật) / trang chi tiết |
| Hội thoại | Không bỏ qua được | Auto + Bỏ qua + bộ đếm câu |
| Thẻ tư duy (Trung Hoa, Maxwell, Nghịch lý, Theseus, Ba Cánh Cửa, Hang) | 62 % chiều cao, cuộn | Màn thấp / dọc: gần trọn màn, chữ gọn, HUD trên ẩn; phần kết Phòng Trung Hoa chia trang |
| Thung lũng | Thẻ chồng nhau, cuộn | Hai thẻ Đồ thị · Bí ẩn; gợi ý tắt được; dọc: trên cần điều khiển |
| Phòng học / Hầm / Bờ Sóng / Quần đảo Xuyến / Chợ | Hằng số vị trí, đè nút / nhiệm vụ | `--tb` (cao thanh nút) → ngay dưới thanh nút; mục tiêu gọn 1 dòng; gợi ý khu xuống đáy (dọc); bảng Phòng học mặc định gọn |
| Bia Bờ Sóng / Quần đảo Xuyến | Hộp 86vh cuộn | Thẻ cao cố định, chữ chia trang |
| Babel | Giá sách / bàn đọc cuộn | Bàn đọc: thẻ chia trang; giá / mục lục gọn màn thấp |
| Khách sạn Hilbert | Cuộn ngang | Dãy phòng co giãn |
| Phép vẽ | Gợi ý / mẫu đè HUD | HUD sau ẩn khi vẽ; gợi ý xuống dòng; mẫu vừa 390 px |
| Gợi ý | Nhiều dòng không tắt được | `Hint` (× nhớ đã tắt) + mọi gợi ý theo "Hiện hướng dẫn"; gợi ý bay chạm-tắt; gợi ý ống nhòm tự mờ |
| ZoneHud / WitchHud | Không theo "ẩn chữ" | Ẩn chữ: bỏ la bàn cửa / mốc + thẻ sơ đồ sóng; chụp ảnh: ẩn hết |
