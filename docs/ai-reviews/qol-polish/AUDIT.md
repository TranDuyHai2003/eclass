# Kiểm toán phiên chơi đầu + phản hồi tức thời (29/11/2026)

Chơi thử như học sinh mới trên `/world/preview` (Chrome headless, GPU thật), hai cỡ: **1280×720** (chuột) và **390×844** (điện thoại dọc, cảm ứng, DPR 2).
Kịch bản: màn bắt đầu → "Vào thế giới" → màn chờ → Quảng trường (thẻ chương, thẻ hướng dẫn) → bấm `L` 6 lần → mở Túi + Menu rồi Esc → bay sang Phòng học / Babel
(`window.__go`) → tắt máy chủ realtime cục bộ rồi bật lại → chuyến đi khi bật "Giảm chuyển động". Mỗi 120–250 ms ghi trạng thái DOM (màn chờ, đường hầm, thẻ, thông báo, phần tử nhận chạm ở góc trên phải).

Ảnh: `shots/before-*.jpg`, `shots/after-*.jpg`.

## Đã có sẵn (giữ nguyên)

- Màn chờ trung thực theo giai đoạn (tệp → dựng → shader → khung hình), đồ chơi toán chạm được, thẻ "Bạn có biết?", tên điểm đến, "Vào luôn" sau 12 s.
- Lỗ sâu → màn chờ → thẻ chương nối liền một chuyển cảnh; tên điểm đến giữa đường hầm.
- Âm thanh tự tạm dừng khi ẩn tab; phím đang giữ được nhả khi mất focus; `dt` khung hình bị kẹp (quay lại tab không "nhảy").
- Tiếng hover / nhấn chung cho mọi nút trong `.w-root` (`audio/worldEvents.ts`), tiếng mở / đóng bảng.
- "Tiếp tục ở <khu lần trước>" trên màn bắt đầu.
- Bảng trống: Túi luôn hiện đủ ô (ô khoá), "Quanh đây" có câu rủ bạn khi chưa ai.

## Vấn đề (xếp theo mức ảnh hưởng)

| # | Vấn đề | Thấy ở đâu | Mức |
|---|---|---|---|
| 1 | **Không khoá thao tác khi chuyển cảnh**: lớp đường hầm `pointer-events: none` → bấm xuyên qua vẫn mở Menu / Túi, phím F / E / Q / chuột vẫn tương tác, đánh, nhảy ở thế giới cũ đang bị che; giữ W thì nhân vật vẫn đi. | `elementFromPoint` góc trên phải giữa chuyến đi = nút "Menu" | Cao |
| 2 | **Thông báo chồng đống**: 6 lần `L` → 3 dòng gần giống nhau + 3 dòng đang mờ ra; nằm đè thẻ hướng dẫn (máy tính) và đè tên khu + nhiệm vụ (điện thoại dọc). Không gộp trùng, không ưu tiên, không đợi màn chờ. | `before-desk-toasts.jpg`, `before-port-toasts.jpg` | Cao |
| 3 | **Thông báo đầu phiên chạy hết giờ sau màn chờ**: dải "2 sinh vật hoang dã" (6 s) và gợi ý phím (9 s) bật ngay lúc bấm "Vào thế giới", hết giờ khi màn chờ (~9 s) còn che → người mới không bao giờ thấy. | dòng thời gian: banner 453 → 5030 ms, màn chờ tới 10 784 ms | Cao |
| 4 | **Rớt máy chủ realtime = mất huy hiệu**: giữa các lần thử lại trạng thái là `off` → huy hiệu số người biến mất, không báo "đang kết nối lại", không thử ngay khi mạng có lại / quay lại tab. | tắt máy chủ cục bộ | Trung bình |
| 5 | **Esc đóng tất cả cùng lúc**: mỗi bảng tự nghe Esc → Túi + Menu mở chồng, một lần Esc đóng cả hai. | Túi + Menu → Esc | Trung bình |
| 6 | **Lời nhắc "F …" nhấp nháy ở mép vùng**: mục tiêu mất một khung là tắt / bật lại; đổi mục tiêu = hai khung chồng nhau (một trôi ra, một trôi vào). | đọc code + đo | Trung bình |
| 7 | **Một lỗi giao diện phụ làm sập cả game** (màn trắng): chỉ tổ đội có hàng rào lỗi; chat, nhãn, bảng riêng khu, bảng phủ, hội thoại, nhạc khu thì không; trang lỗi chung là trang web trắng có stack trace. | đọc code | Trung bình |
| 8 | **Giảm chuyển động không áp cho lỗ sâu**: vệt sao lao vào tâm + miệng trắng loé cuối chuyến vẫn chạy. | đọc code | Trung bình |
| 9 | Thẻ hướng dẫn đang mở dở hiện chồng lên thẻ chương của khu vừa tới (sau chuyến đi). | dòng thời gian Babel 5 388 ms | Thấp |
| 10 | Nhãn màn chờ "nhảy lùi": Sẵn sàng → Ổn định khung hình 0/4 → Sẵn sàng. | dòng thời gian 8 804 → 9 980 ms | Thấp |
| 11 | Vòng focus bàn phím dùng màu web (`--primary` pha trắng), khó thấy trên kính tối; hover "dính" trên nút tròn sau khi chạm (điện thoại). | Tab qua nút | Thấp |
| 12 | Nhiều kiểu thông báo riêng: `bx-toast` (boss), `PickupFeed`, `.w-toast`, `.w-banner` — vị trí / thời gian khác nhau. | đọc code | Thấp (để sau) |
| 13 | "Tiếp tục" chỉ nhớ khu, chưa nhớ chỗ đứng. | màn bắt đầu | Thấp (để sau) |

## Đã sửa

| # | Cách sửa | File |
|---|---|---|
| 1 | `.w-root.is-travel` khi lỗ sâu bay / màn chờ hiện: mọi phần tử trừ màn chờ không nhận chạm; phím F/E/Q/R/X/Z/Space/G và chuột bị bỏ qua; vào chuyến đi thì dừng bước + nhả đòn / ngắm; cần điều khiển cảm ứng không đẩy nhân vật. Phím giữ qua cổng tự lặp lại → đi tiếp ngay khi tới nơi. Đo lại: góc trên phải giữa chuyến đi = `.w-root` (không nút nào nhận). | `WorldClient.tsx`, `ui/transit.ts`, `ui/hud.css` |
| 2 | Hàng đợi thông báo thuần `lib/world/notify.ts`: gộp theo khoá (bật / tắt chữ trên đầu chỉ còn MỘT dòng, trùng chữ → `×N`), tối đa 3 dòng, thừa xếp hàng theo ưu tiên (cảnh báo đẩy dòng thường), giữ lại khi đang chuyển cảnh, thời gian theo độ dài chữ (1,8–5 s), màu viền theo loại (thường / tốt / cảnh báo), giảm chuyển động = chỉ mờ. Vị trí tự né thanh nút, cụm trên trái (điện thoại dọc) và thẻ hướng dẫn. `qolToast(text, { key, kind, prio, ms })` tương thích ngược. | `lib/world/notify.ts`, `ui/Qol.tsx`, `ui/hud.css` |
| 3 | Dải sinh vật hoang dã và gợi ý phím chỉ hiện / đếm giờ khi thế giới đã hiện rõ (`worldVisible`: đã vào game, không đường hầm, không màn chờ); bấm "Vào thế giới" thì màn chờ lên dây ngay (không khe hở). Đo lại: dải hiện 4 884 → 11 208 ms, sau màn chờ. | `ui/Hud.tsx`, `ui/transit.ts`, `WorldClient.tsx` |
| 4 | `net.ts` nhớ "đã từng online" + giờ thử lại; huy hiệu mới `NetPill`: "Đang kết nối lại… N s" (viền cam, xoay — tắt xoay khi giảm chuyển động), chạm = thử ngay, mạng có lại / quay lại tab = thử ngay, nối lại → thông báo "Đã kết nối lại". Không có máy chủ (chơi một mình) → không hiện gì. Không hộp thoại chặn. | `net.ts`, `ui/NetPill.tsx`, `ui/Hud.tsx`, `ui/hud.css` |
| 5 | Ngăn xếp Esc `ui/escStack.ts`: bảng đăng ký `useEscLayer(mở, đóng)`; Esc gọi lớp mở sau cùng rồi chặn (pha capture). Đã đăng ký: mọi `GamePanel` (Túi, Thư khố, Bảo tàng, Kỳ quan, Động tác, Gương Hoá Thân, Lò rèn, Chế tạo…), Phép vẽ, Cài đặt, bảng phím, chế độ ảnh. Không có lớp nào → Esc chạy như cũ. Ô nhập đang gõ / phần tử `data-esc-own` tự xử lý Esc. Đo lại: Túi + Menu → Esc #1 đóng Menu, Esc #2 đóng Túi. | `ui/escStack.ts`, `ui/Paged.tsx`, `ui/Hud.tsx`, `ui/Qol.tsx` |
| 6 | Lời nhắc giữ thêm 0,16 s khi mất mục tiêu (`stepPrompt`), đổi mục tiêu thì đổi chữ tại chỗ trong cùng một khung. | `lib/world/notify.ts`, `ui/Hud.tsx` |
| 7 | `UiGuard` (hàng rào lỗi có `resetKey`) quanh nhãn, chat, UI riêng khu, bảng phủ (lỗi → đóng bảng), hội thoại / hoàn thành nhiệm vụ, nhạc khu, thẻ chương, UI Vùng Kỳ quan; báo ngắn "Một phần giao diện gặp lỗi — đã tạm ẩn". Trang lỗi riêng `app/world/error.tsx` kiểu game (Thử lại / Tải lại trang / Về trang chủ). | `ui/UiGuard.tsx`, `WorldClient.tsx`, `app/world/error.tsx` |
| 8 | Giảm chuyển động: chuyến đi là màn mờ dần sang màu thế giới đích + tên điểm đến (không đường hầm, không loé trắng), đổi thế giới khi màn đã kín. | `ui/WormholeTravel.tsx` |
| 9 | Thẻ chương báo `useTransit.chap`; thẻ hướng dẫn tạm ẩn tới khi thẻ chương mờ hẳn. | `ui/AreaTitle.tsx`, `ui/Qol.tsx` |
| 10 | Nhãn màn chờ chỉ ghi "Sẵn sàng" khi đã chốt mở thế giới; trước đó giữ "Ổn định khung hình 4/4". | `ui/LoadingScreen.tsx` |
| 11 | Vòng focus vàng 2 px trên mọi nút trong game (chỉ khi dùng bàn phím), nút lún sáng khi nhấn, bỏ hover dính trên thiết bị cảm ứng. | `ui/hud.css` |

Test mới: `tests/world/notify.test.ts` (7 test: gộp trùng, giới hạn + hàng đợi, ưu tiên, giữ khi chuyển cảnh, thời gian theo độ dài, lời nhắc không nhấp nháy, huy hiệu kết nối).

## Còn lại

- **#12** gom `bx-toast` (boss), `PickupFeed`, `.w-toast`, `.w-banner` về cùng hàng đợi — cần xem từng kiểu (nhặt đồ có ảnh, boss có màu riêng).
- **#13** "Tiếp tục" nhớ cả chỗ đứng: cần lọc chỗ an toàn theo từng khu (đảo bay, trọng lực kỳ dị, voxel chưa dựng) — dễ thả người chơi vào khoảng không.
- Bảng riêng của khu (Chợ, Bờ Sóng, Quần đảo Xuyến, Hầm, Phòng học) và các bảng không dùng `GamePanel` (Babel, Hilbert, Sổ tay, Hang, Monty, Theseus, Maxwell, Phòng Trung Hoa, Nghịch lý, Bảng điều khiển) vẫn tự nghe Esc — đúng khi chỉ một bảng mở; muốn chuẩn hơn thì thêm `useEscLayer`.
- Ô gán lại phím (agent khác đang làm) nên đánh dấu `data-esc-own="capture"` lúc đang chờ bấm phím để Esc huỷ gán thay vì đóng Cài đặt.
- Phím Enter / Space trên nút (bàn phím) chưa có tiếng nhấn (tiếng hiện chỉ theo `pointerdown`).

## Lượt 2 (29/11/2026)

Sửa các phần còn lại của lượt 1 + lỗi sau khi có đổi phím / tay cầm (commit d2be565).

| # | Vấn đề | Cách sửa | File |
|---|---|---|---|
| 1 | Ctrl+F bấm "Tương tác", Ctrl+J mở Thư khố (bộ xử lý game bỏ qua phím bổ trợ) | Một chỗ chung: lớp chuyển phím (capture trên window, chạy trước mọi bộ xử lý) chặn keydown có Ctrl / ⌘ / Alt trước khi tới game — không `preventDefault` nên trình duyệt vẫn tìm / mở tải xuống. Cho qua: phím bổ trợ, Esc, mũi tên, phím đi / nhảy hiện tại (gán Ctrl cho "né" vẫn giữ + đi được). Áp cả ở Hầm. keyup luôn được chuyển phím (không kẹt phím khi nhả lúc đang giữ Ctrl). | `lib/world/keymap.ts` (`modBlocks`), `input/keyRemap.ts`, `input/useInputBridge.ts` |
| 2 | Lời thoại mở → F / Space / Enter bị nuốt cả trong ô gõ chữ | Lời thoại nhận phím qua lớp chặn trước của keyRemap, đặt SAU bước bỏ qua ô gõ chữ → ô gõ giữ phím của nó. | `ui/Story.tsx`, `input/keyRemap.ts` (`addKeyLayer`) |
| 3 | Đổi Space sang hành động khác → Space không sang câu nữa và mở hành động đó phía sau lời thoại | Lời thoại xét phím THẬT trước khi đổi phím: Enter / Space / phím Tương tác hiện tại → sang câu và dùng luôn phím đó (không tới game). Sự kiện phát lại (tay cầm Ⓐ / Ⓧ) vẫn dùng F / Space mặc định. | `lib/world/keymap.ts` (`advancesDialogue`), `ui/Story.tsx` |
| 4 | Tay cầm: thẻ hướng dẫn (`role="dialog"`) khoá cần trái; không phóng máy quay, không ngắm cung, không chọn ô bánh xe ping / chat nhanh | Thẻ không chặn đánh dấu `data-nonmodal` → không tính là menu (đi được, thẻ vẫn hiện). L3 bấm = ống nhòm (khi nhả) / giữ + cần phải dọc = gần / xa (ống nhòm bật: đổi độ phóng). LT khi cầm cung ở khu chiến đấu = ngắm (thả = bắn, giữ ≥ 1 s tụ lực), còn lại vẫn là tơ nhện. Ⓨ giữ = ping, ⧉ giữ = chat nhanh (bấm nhanh vẫn là bảng phím); cần phải chọn ô, thả = gửi. Nhả vì chuyển cảnh / rút tay cầm không tính là bấm. | `lib/world/gamepad.ts` (`stickZoom`, nhãn), `input/gamepad.ts`, `chat/wheelState.ts`, `chat/SocialLayer.tsx`, `ui/Qol.tsx` |
| 5 | Ba kiểu thông báo riêng: `bx-toast` (boss), `PickupFeed` (cột trái), `.w-banner--alert` (sinh vật hoang dã) | Cả ba vào hàng đợi chung `notify` (kho tách ra `ui/notes.ts`, nhẹ): boss thắng = viền xanh, cảnh báo = cam, ưu tiên cao; nhặt đồ có ảnh + viền màu độ hiếm, cùng món cộng dồn "×tổng", ưu tiên thấp (không đẩy báo quan trọng); sinh vật hoang dã báo khi số tăng, đợi hết màn chờ / bảng. Bỏ CSS cũ. | `lib/world/notify.ts` (`icon`, `accent`, `add`, `noteBadge`), `ui/notes.ts`, `ui/Qol.tsx`, `ui/Bag.tsx`, `ui/Hud.tsx`, `bosses/bossStore.ts`, `bosses/BossHud.tsx`, `ui/hud.css` |
| 6 | Bảng khu / bảng không dùng `GamePanel` tự nghe Esc | `useEscLayer`: Chợ, Bờ Sóng, Quần đảo Xuyến, Babel (Esc trong ô gõ vẫn chỉ bỏ chọn), Sổ tay, Bảng điều khiển, Cửa Hầm, chế độ tập trung Phòng học; WorldClient đăng ký một lớp chung cho mọi bảng khu theo `overlay` (Hilbert, Hang, Monty, Theseus, Maxwell, Phòng Trung Hoa, Nghịch lý…). | `scene/bazaar/BazaarUi.tsx`, `scene/coast/CoastUi.tsx`, `scene/torus/TorusUi.tsx`, `ui/BabelUI.tsx`, `ui/GuideBook.tsx`, `ui/HoloConsole.tsx`, `vault/VaultUi.tsx`, `ui/StudyPanel.tsx`, `WorldClient.tsx` |
| 7 | Enter / Space (bàn phím) / Ⓐ (tay cầm) bấm nút không có tiếng | Tiếng "tích" chung thêm theo sự kiện `click` có `detail = 0` (kích hoạt bằng phím / `el.click()`), chuột / chạm vẫn kêu ở `pointerdown` (không kêu hai lần). | `audio/worldEvents.ts` |
| 8 | Bảng phím `?` cuộn bên trong ở 1280×720 | Chia trang bằng `Pager` (thêm `minCol`: 2 cột / trang trên máy tính, 1 cột trên điện thoại), thẻ cao cố định `min(560px, 100%)`, bỏ `overflow-y: auto`. | `ui/Paged.tsx`, `ui/Qol.tsx`, `ui/hud.css` |
| 9 | Đếm ngược "Đang kết nối lại… N s" chậm 1–2 s so với lần thử thật | `setInterval` 1 s lệch pha với giờ thử → thay bằng hẹn nhịp kế tiếp đúng mốc giây của `retryAt` (`retryTickMs`). | `lib/world/notify.ts`, `ui/NetPill.tsx` |
| 10 | "Tiếp tục" chỉ nhớ khu | Mỗi 1,5 s ghi chỗ đứng an toàn vào `localStorage["world.spots"]`: chỉ khi đứng trên đất, không bơi / gục / chuyển cảnh / bảng / lời thoại / thử thách, trong vùng an toàn của khu (`SPOT_RULES`: khoảng cao + bán kính). Chỉ Phòng học, Chợ, Babel, Sân Bất Khả được nhớ; Vùng Kỳ quan (voxel chưa dựng), Quần đảo Xuyến (trọng lực), Bờ Sóng (thuỷ triều), Siren, Nghịch lý, Thư khố → điểm xuất phát. Chỗ quá 14 ngày / hỏng / sát điểm xuất phát → bỏ. | `lib/world/resumeSpot.ts`, `resumeSpot.ts`, `WorldClient.tsx` |

Móc thử (chỉ dev, `/world/preview`): `window.__prefs` (tuỳ chọn, đổi phím), `window.__quest` (mở lời thoại) — `preview/PreviewClient.tsx`.

Test mới: `tests/world/qolRound2.test.ts` (6 test: Ctrl/⌘/Alt, phím sang câu, phóng bằng cần, thông báo cộng dồn / ưu tiên, đếm ngược khớp, chỗ tiếp tục). Toàn bộ `tests/world`: 847/847 đạt. `tsc` + `eslint` các file sửa: sạch.

Kiểm tra trên trình duyệt (một Chrome headless, GPU thật — ~46 FPS ở Quảng trường, `/world/preview?p=b1`):

| Kiểm tra | Kết quả |
|---|---|
| Ctrl+J, Ctrl+F (phím thật qua CDP) | Không tới bộ xử lý game (trình nghe `document` capture không nhận), không mở bảng; J thường mở Thư khố, Esc đóng |
| Đổi Túi ↔ Space rồi mở lời thoại | Space #1 hiện hết câu, Space #2 sang câu 2; không mở Túi; ô gõ chữ nhận " f", lời thoại đứng yên; Enter đọc hết |
| Esc: bảng khu (Hilbert, Sổ tay, Bảng điều khiển, Monty) + Menu mở chồng | Esc #1 đóng Menu, Esc #2 đóng bảng khu |
| Bảng phím 1280×720 / 390×844 | Không phần tử nào cuộn; 2 trang / 3 trang; thẻ nằm trọn màn hình — `shots/r2-help-1280.jpg`, `shots/r2-help-390.jpg` |
| Tiếp tục đúng chỗ | Phòng học: chỗ (2,31; 0; 1,27), hướng 0,8 → tải lại → "Tiếp tục ở…" → đúng chỗ, đúng hướng — `shots/r2-resume-study.jpg` |

Chưa thử trên trình duyệt (có test logic): tay cầm (headless không có Gamepad API thật), đếm ngược kết nối lại (không tắt máy chủ realtime đang chạy), tiếng bấm bằng phím.

Còn lại: Ô gán lại phím đã tự nuốt Esc qua `keyRemap` (startKeyCapture) — không cần `data-esc-own`. Thẻ người chơi / "Quanh đây" của tổ đội vẫn là `role="dialog"` chặn cần trái (mở có chủ đích, có nút cần chọn) — để nguyên.
