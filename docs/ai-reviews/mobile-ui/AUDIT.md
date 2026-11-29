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

## Lượt 2 — 5 khu chưa đo + tổ đội trên điện thoại (29/11/2026)

Đo lại bằng Chrome headless GPU thật, giả lập cảm ứng (`pointer: coarse`) ở **844×390** và **390×844**, chuột ở **1280×720**; đi giữa các khu bằng `window.__go`, mở bảng bằng `__world` / `__prefs`, giả tổ đội bằng `__party` / `__net` (bạn ảo) và `__rope` (mới thêm vào `/world/preview`). Ngoài cuộn / chồng / tràn như lượt 1, lượt này đo thêm **vùng chạm < 40 px** (tính cả vùng nới bằng `::before`) và coi cần điều khiển + bản đồ giấc mơ là khối HUD. Bỏ qua HUD nằm dưới bảng phủ (`.w-gp-wrap`). Ảnh: `shots/sweep2/`.

| Khu / bảng | 844×390 trước → sau | 390×844 trước → sau | 1280×720 trước → sau | Đã sửa |
|---|---|---|---|---|
| Thẻ Phòng Nghịch lý (10 trạm, đo cả lúc mở lời giải + bấm thí nghiệm) | **cuộn +8 / +50 / +10 / +4 / +10 px** (Zeno, Ngày sinh, Bờ biển, Braess, Grandi) → 0 (cao nhất 326/378) | 0 → 0 (cao nhất 700/770) | **cuộn +19 / +5 px** (Ngày sinh, Bờ biển) → 0 | Màn rộng / ngang: chữ trái · thí nghiệm phải; mặt chữ Đề ↔ Lời giải (+ Thử nghĩ) thay chỗ nhau, nút "Xem lại đề"; nút 34 → 40 px khi chạm |
| Phòng Nghịch lý (cảnh) | nút < 40: 4 → 0 | **công tắc Siêu thực / Hoạt hình đè Túi + Menu (44×34)** → 0 | 0 → 0 | Dọc: công tắc xuống cột phải dưới thanh nút, chỉ hiện kiểu đang dùng; lời nhắc F cao ≥ 40 px, bỏ phím F trên cảm ứng |
| Sân Bất Khả | gợi ý bay đè nút Ping; nút < 40: 5 → 0 | **gợi ý bay đè nút Nhảy + Tơ nhện**, công tắc đè Túi → 0 | 0 → 0 | Gợi ý bay lên trên hàng nút đáy (dọc: trên thanh máu, xuống dòng); chữ cảm ứng khi đang bay; × tắt **nhớ luôn** (`world.hintsOff`: `fly-takeoff`, `fly-soar`) |
| Mê cung Hoạ âm (khu "Mê cung") | **bản đồ giấc mơ đè nhiệm vụ + cần điều khiển** → 0 | **thanh máu Nàng Tiên Cá đè Túi + bản đồ nhỏ; bản đồ giấc mơ đè tên thanh máu** → 0 | 0 → 0 | Thanh máu trùm (dọc): cột phải dưới thanh nút. Bản đồ giấc mơ: ngang → cột phải dưới thanh nút (gọn, bỏ dòng tầng), dọc → trên thanh máu ¹ |
| Vùng Kỳ quan (HUD) | thanh nhanh 9 ô đè Ping, ô 30 px; nút Đặt đè kim cương đổi vũ khí → 0 | **2 phần tử ra ngoài màn (ô 1 ở x = −39, nút Chế tạo x = 385–433), thanh nhanh đè 10 nút (Tấn công, Né, Lướt…), nút Tơ nhện nằm dưới cần điều khiển (54×54)** → 0 | chồng 1 → 0 | Điện thoại: thanh nhanh thu thành chip ô đang chọn + nút Chế tạo, chạm → lưới 3×3 (44 px); dọc ở cột phải trên tên vũ khí. Nút Đặt dời lên; nút Tơ nhện màn dọc lên cột phải |
| Túi đồ & Chế tạo (Vùng Kỳ quan) | **cuộn 1817/282**, ~50 nút < 40 → 0 | **cuộn 1926/691, các khối đè nhau** → 0 | **cuộn 1791/585** → 0 | Viết lại bằng `GamePanel`: thẻ Công thức (thẻ cao cố định, `PagedGrid` 2×3 / 5×1 / 3×3 mỗi trang) · Túi (ô ≥ 44 px, chi tiết + "Chuyển túi ↔ thanh nhanh" thay Shift-bấm) · Kho (chế độ sáng tạo); chế độ là một nút; gợi ý thành `Hint` |
| Thư khố bỏ hoang (cảnh) | 0 → 0 | 0 → 0 | 0 → 0 | — (không có UI riêng ngoài HUD chung) |
| Tổ đội: khung tổ dưới bản đồ nhỏ | **3 bạn → khung chạm cần điều khiển**; nút rời tổ 28 px, hàng 32 px | hàng 36–39 px | — | Màn thấp: thu thành chip "Tổ 3/4 ●●● ▾" (chấm đỏ nhấp nháy = bạn gục), chạm → danh sách nổi bên phải cụm bản đồ, tự thu sau 10 s; hàng / nút ≥ 40 px |
| Tổ đội: thẻ mời / "Đi theo?" | 0 → 0 | **3 thẻ đè tên khu, nhiệm vụ, khung tổ (7 chồng)** → 0 | 0 → 0 | Dọc: thẻ xuống giữa màn trên thanh máu; ≥ 3 thẻ thì tạm ẩn danh sách tổ + nhắc kéo bằng tơ |
| Tổ đội: bảng "Quanh đây" | nút 34 px → 40 | **đè cụm bản đồ / nhiệm vụ / khung tổ (7 chồng)** → 0 | 0 → 0 | Dọc: giữa màn, ẩn khung tổ khi mở; ngang: 4 người gần nhất, bỏ dòng hướng dẫn |
| Tơ nhện: nhắc "Giữ nút tơ: kéo …" + nút kéo dậy | **đè nhau (153×16)** → 0 | **đè nhau (153×14)** → 0 | 0 → 0 | Nút kéo dậy: ngang ngay trên thanh máu, dọc trên cụm chat; nhắc kéo (dọc) lên trên tâm ngắm, ẩn khi bảng "Quanh đây" mở |
| HUD chung (mọi khu) | nút < 40: Nhảy / Né / Phép vẽ 36 px, nhiệm vụ 32, số người online 17, thẻ hướng dẫn 26, × gợi ý 32, tab bảng 36–38 | — | — | Vùng chạm nới bằng `::before` (không đổi hình / bố cục) hoặc cao 40 px khi `pointer: coarse` |
| Màn mở đầu | **tiêu đề tràn mép trên (−31 px)**, nút ngôn ngữ 24 px, nút Vào bị ép còn 22 px | — | — | Màn thấp: gọn khoảng cách + tiêu đề 34 px; nút ngôn ngữ ≥ 40 px |

¹ `scene/siren/zones/ZoneHud.tsx` đang giữ lại (chưa commit) → phần đè vị trí `.zn-map` tạm nằm trong `hud.css` (`.w-root .zn-map`); khi gộp nhánh Mê cung nên chuyển vào CSS của ZoneHud.

Còn lại / giới hạn:
- Mới đo khu "Mê cung" của Mê cung Hoạ âm (Biển Phím, Phòng Chờ, Sa Mạc chỉ vào được qua cửa trong cảnh) và chưa đo bảng tính trùm của Vùng Kỳ quan (`bx-card`, chỉ hiện khi có trùm).
- Trường hợp dồn dập hiếm (≥ 3 thẻ tổ đội cùng lúc khi đang mở danh sách tổ ở màn ngang) — thẻ nổi trên danh sách (thẻ tự hết sau 20–30 s).
- Đo ở DPR 1 (bố cục theo px CSS giống DPR 2, nhẹ máy hơn).
