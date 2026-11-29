# Phòng Học cùng nhau — làm lại thành thư viện + góc thiền "như tranh vẽ"

Yêu cầu người dùng (29/11/2026): "cải tiến mạnh phòng study with me, rộng hơn, đẹp hơn, như thư viện, phòng thiền,... bỏ đám
danh ngôn *ta vì chân lý mà đấu tranh*... thay bằng cái khác, sửa lại để thật đẹp như tranh vẽ".
Nghiên cứu nền: [RESEARCH_CODEX.md](RESEARCH_CODEX.md).

## 1. Hướng mỹ thuật

- **Một bức tranh chiều muộn sau mưa**: thư viện gỗ ấm, ánh nắng vàng mật ong xiên qua **cửa sổ vòm lớn** (điểm hút mắt
  khi bước vào), tia sáng mềm + bụi lơ lửng chậm; bóng mang sắc tím nâu chứ không xám; ngoài cửa sổ là trời hoàng hôn.
- Bảng màu (Codex §1, "hoàng hôn ấm"): bóng `#382D3B`, gỗ `#79513F`, tường `#C8AC8B`, ngoài cửa `#8492AE`,
  đèn `#FFC789`, cây `#59664F`. Bậc sáng 3–4 mảng lớn, chi tiết ít ở mảng nền, sắc nét quanh điểm nhìn.
- **Thư viện hai tầng giá**: giá sách cao tới trần dọc tường tây / nam / bắc, ban công gỗ ở 3,6 m + thang lăn,
  hai dãy giá đứng tạo lối đi giữa các kệ; góc đọc sách bên lò sưởi với hai ghế bành.
- **Góc thiền** (đông bắc): sàn chiếu tatami nâng 12 cm, vách shoji, bồ đoàn, cửa sổ tròn (ánh lạnh hơn → tương phản
  ấm / mát), hốc tokonoma treo "Tĩnh" + cành hoa, chậu nước đá (gợn nước chậm), đèn giấy andon.
- **Vườn trong nhà** (đông nam): bồn tròn với cây phong nhỏ, rêu, đá, dưới giếng trời.
- Đèn lồng giấy treo trên các bàn (vũng sáng ấm), đèn bàn.
- Chuyển động: chỉ chậm và êm (bụi, mây, lửa, gợn nước) — không nhấp nháy nhanh; chế độ tập trung / giảm chuyển động
  thì gần như đứng yên.

## 2. Bố cục (22 × 18 m, trần 8 m — gấp ~2,2 lần phòng cũ) — `lib/world/studyRoom.ts`

| Khu | Nội dung |
|---|---|
| Giữa | 8 bàn dài × 2 ghế = **16 chỗ**, quay về cửa sổ vòm; lối giữa 3 m trải thảm; đèn lồng treo |
| Bắc | Cửa sổ vòm (rộng 4,8 m, đỉnh vòm 7,6 m), ghế bậu cửa, **giá vẽ** = bảng đồng hồ chung + một danh ngôn |
| Tây | Giá hai tầng + ban công + thang, 2 dãy giá đứng, lò sưởi + 2 ghế bành + bàn trà |
| Đông bắc | Góc thiền (tatami, shoji, bồ đoàn, cửa sổ tròn, tokonoma, chậu nước đá, andon) |
| Đông nam | Vườn trong nhà dưới giếng trời |
| Nam | Cửa ra Quảng trường; bục đọc (cuốn sách mở hiện một danh ngôn) cạnh lối vào |

Va chạm, chỗ ngồi, độ cao sàn (tatami) đều là hàm thuần trong `studyRoom.ts` + test BFS "tới được mọi ghế / cửa ra".
Bản vẽ Blender đọc CHÍNH các hằng số này (xuất JSON) → mô hình luôn khớp va chạm.

## 3. Chữ trên tường — thay thế

- **Bỏ hoàn toàn** `OATH` ("Lời thề") và `CREED` ("Ta sẽ vì chân lý mà đấu tranh!") cùng 6 tấm bảng của chúng.
- Thay bằng ít thứ, mang tính trang trí:
  - 4 cuộn **thư pháp chữ Quốc ngữ** một chữ: **Học** · **Hỏi** (hai cột cạnh cửa sổ vòm), **Tĩnh** (tokonoma),
    **Tâm** (tường góc thiền) — mực nâu đen trên giấy ngà, lề rộng.
  - 3 **tranh toán / khoa học** đóng khung: bản đồ sao (trên lò sưởi), đẳng thức Euler e^{iπ} + 1 = 0 (trên cửa ra),
    đường xoắn vàng (đầu dãy giá).
  - Danh ngôn: chỉ còn **2 chỗ** (giá vẽ + bục đọc), đổi theo giờ thực như cũ. Bỏ các câu của chính khách (giữ phòng
    phi chính trị); thêm Poincaré, Feynman — vẫn quy tắc "chỉ câu đã kiểm chứng nguồn" (`src`).
- Tranh / thư pháp: ảnh vẽ (Codex sinh, kiểm chữ bằng mắt) — có bản vẽ canvas dự phòng nếu ảnh chưa có / tải hỏng.

## 4. Cách dựng "như tranh vẽ" (rẻ khi chạy)

1. `scripts/study-room.py` (Blender, chạy nền `blender -b -P`): dựng toàn bộ phòng từ JSON bố cục — khối có vát cạnh,
   vòm, kệ + sách, nội thất, góc thiền, cây (tán cụm kiểu Ghibli). Vật liệu: màu bảng màu + biến thiên "vết cọ" thủ tục
   (noise lớn, vân gỗ bản rộng).
2. **Bake Cycles** (máy chủ 99, CUDA): nắng chiều qua cửa sổ vòm + cửa sổ tròn + giếng trời, đèn lồng, đèn bàn, lò sưởi,
   ánh nảy → gộp màu + sáng:
   - kiến trúc + nội thất lớn → atlas `study_a.webp` / `study_b.webp` (2048², UV riêng, chừa lề);
   - sách + đồ nhỏ → màu đỉnh (`COLOR_0`).
   Lọc "vết cọ" (Kuwahara) **offline** lên atlas → chất tranh mà không tốn hậu kỳ.
3. Trong game: `MeshBasicMaterial` (không tính đèn) cho mọi thứ tĩnh → ~6–10 lệnh vẽ cả phòng; vật phát sáng
   (`glow_*`) đổi sang màu HDR; nhân vật vẫn nhận đèn bán cầu + nắng + vài đèn điểm như cũ.
4. Hiệu ứng động (code): trời ngoài cửa sổ (shader cũ, chỉnh màu), 2–3 tia sáng hình nón cụt cộng màu (gradient +
   noise chậm, tắt depth write), bụi `Points` (64 hạt laptop / 32 điện thoại), lửa lò sưởi, gợn nước chậu đá.
5. **Dự phòng**: GLB / atlas tải hỏng (chưa tải lên CDN, mạng lỗi) → `ErrorBoundary` hiện bản thủ tục (StudyDecor,
   đã chỉnh theo bố cục mới) — code ship được trước khi asset lên CDN.

## 5. Ngân sách hiệu năng

| Hạng mục | Mục tiêu |
|---|---|
| Asset mới | GLB ≤ 1,2 MB + 2 atlas WebP ≤ 1,4 MB + tranh ≤ 0,4 MB → **< 3 MB** |
| Lệnh vẽ (phòng, chưa tính người chơi) | ≤ 25 |
| Tam giác | ≤ 120k laptop |
| Đèn thời gian thực | hemisphere + 1 hướng + ≤ 2 điểm (chỉ để chiếu nhân vật) |
| Hậu kỳ | giữ `SceneAtmos` (chỉnh màu) sẵn có; không thêm pass mới |
| FPS | không thấp hơn phòng cũ trên cùng máy (đo `__perf`) |

## 6. Giữ nguyên tính năng

Ngồi (F), đồng hồ chung / riêng, chế độ tập trung, mục tiêu, thống kê, âm nền mưa / lửa, hiện diện nhiều người
(đếm theo động tác ngồi + `seatAt`), gợi ý chỗ ngồi — chỉ đổi toạ độ. Test `tests/world/study.test.ts` cập nhật
(16 ghế, bỏ test Lời thề, thêm test sàn tatami / tranh không chắn lối / không còn khẩu hiệu).

## 7. Kiểm tra

- `npx tsc --noEmit -p .`, eslint file đã sửa, test world.
- Trình duyệt (một phiên, khoá việc nặng): ảnh trước / sau desktop 1280×720 + điện thoại 390×844 vào
  `shots/`, `__perf` trước / sau, không lỗi console; thử chặn GLB → thấy bản dự phòng.

## 8. Kết quả (29/11/2026)

- Asset mới `public/world/study/`: `study.glb` 1,68 MB (hình học meshopt + lượng tử, 2 atlas WebP 2048² nhúng) + 7 tranh
  `art_*.webp` 175 KB → **1,85 MB**. ~73k tam giác phòng, phòng = 9 lệnh vẽ (2 atlas + màu đỉnh + 6 glow).
- Nguồn tái tạo: `node scripts/study-layout-json.mjs > blender-src/study/layout.json` →
  `blender -b -P scripts/study-room.py -- blender-src/study/layout.json public/world/study --tmp blender-src/study` (≈ 2,5 phút CPU)
  → `node scripts/glb-meshopt.mjs public/world/study/study.glb`.
- Đo `__perf` (laptop Iris Xe, 1280×720, cùng góc nhìn phía đông): trước 59,2 fps · GPU 8,8 ms · CPU 11,7 ms · 100 lệnh vẽ ·
  134k tam giác; sau 60 fps · GPU 9,5 ms · CPU 8,8 ms · 77 lệnh vẽ · 184k tam giác (gồm nhân vật). Điện thoại 390×844:
  GPU 3,5 → 4,7 ms, CPU 7,1 → 6,5 ms.
- Dự phòng: chặn `study.glb` + `art_*` → phòng thủ tục cùng bố cục + tranh vẽ canvas, chỉ `console.warn` (ảnh
  `shots/fallback-desktop-*.jpg`).
- Còn có thể làm: preset "sáng mưa" (bake thứ hai), KTX2 cho atlas, tia nắng mạnh hơn (hằng số `k` trong `StudyFx.tsx`).

## 9. HUD gọn — "game, không phải web" (29/11/2026)

Ảnh `after-desktop-north/zen` cho thấy bảng học bên phải chiếm ~1/3 chiều cao, thêm dòng hướng dẫn chiến đấu dài giữa màn.
Đã sửa:

- **Chip đồng hồ** (`ui/StudyPanel.tsx`): mặc định chỉ một chip 40 px — vòng tiến độ + giờ còn lại + số người đang học;
  chạm để mở bảng (pha, Chung/Riêng, đồng hồ riêng, mục tiêu, gợi ý ghế, âm nền, thống kê). Trạng thái mở / thu nhớ
  trong `world.study.prefs` (`panel`, try/catch); vừa ngồi xuống thì tự thu. Đang ngồi: nút "Tập trung" cạnh chip.
- **Chế độ tập trung**: chỉ còn chip + nút "Thoát" (Esc vẫn thoát); ẩn HUD, cần điều khiển, chat / ping, tổ đội,
  thông báo, thẻ hướng dẫn, chữ trên đầu.
- **Gợi ý điều khiển** (`ui/Hud.tsx`, `controlsHint` trong `lib/world/i18n.ts`): chỉ ở cảnh có đánh nhau (Quảng trường,
  Vùng Vô tận, Nàng Tiên Cá), **một dòng phím + nhãn** (`WASD đi · LMB đánh · Shift né · E kỹ năng · Q tuyệt kỹ · F tương tác · ? mọi phím`,
  phím theo phím đã đổi / tay cầm), đợi thẻ tên khu tắt rồi mới hiện, tự ẩn sau 9 s, **× = không hiện lại** (`world.hintsOff`).
- **Theo dõi nhiệm vụ** (`ui/Story.tsx`): trong phòng Học luôn là chip một dòng nhỏ (không tự mở khi có nhiệm vụ mới); chạm để xem.
- Điện thoại: cột nút "⋯" mở ra thì chip nhường chỗ; mọi nút trong chip / bảng ≥ 40 px trên màn cảm ứng.

Đo (Chrome headless, GPU, `/world/preview?p=b1` → `__go('study')`, lưới 8 px như `function-valley/PLAN.md`; đã bỏ qua
phần tử nằm trong lớp cha `opacity: 0` — trước đây lưới vẫn đếm HUD đã ẩn ở chế độ tập trung; dải tên khu lúc mới vào không tính):

| Trạng thái | Trước | Sau |
|---|---|---|
| 1280×720, vừa vào phòng (đứng) | 23,6 % (bảng ~13 %, dòng gợi ý chiến đấu 5,6 %) | **3,7 %** |
| 1280×720, mở bảng chi tiết (tự chọn) | — | 13,0 % |
| 1280×720, đang ngồi | 11,1 % | **4,8 %** |
| 1280×720, tập trung | 4,3 % | **0,9 %** |
| 390×844 cảm ứng, vừa vào | 22,3 % | **13,2 %** (cần điều khiển 3,3 % + thanh nút 3,1 % + nhiệm vụ 2,4 % + chip 1,2 %) |
| 390×844, mở bảng chi tiết (tự chọn) | — | 41,7 % (không cuộn, không đè cần điều khiển) |
| 390×844, đang ngồi | 23,7 % | **15,8 %** |
| 390×844, tập trung | 12,1 % | **2,5 %** |

Điện thoại: không phần tử nào cuộn (kể cả bảng mở), không gì đè cần điều khiển; vùng chạm < 40 px: trước 4–5 nút
(nhiệm vụ 36, Chung/Riêng 30, Mở rộng / Tập trung 36) → sau **0**. Dòng gợi ý điều khiển ở Quảng trường: 614×36 px, một dòng;
bấm × → biến mất, `world.hintsOff = ["controls"]`. Không lỗi JS (chỉ cảnh báo `THREE.Clock` có sẵn).
Ảnh: `shots/hud-before-*.jpg`, `shots/hud-after-*.jpg` (`hud-after-hub-controls.jpg` = dòng gợi ý mới).

---

## Phụ lục — kế hoạch v1 (27/11/2026, giữ để tham khảo; phần "Lời thề" / khẩu hiệu đã bỏ ở v2)


### Nghiên cứu (Codex CLI có tìm web, 27/11/2026)
- Pomodoro / time-boxing: chưa có nhịp "tối ưu"; 25/5, Flowtime, nghỉ tự chọn cho kết quả tương đương (Biwer et al., BJEP doi:10.1111/bjep.12593; Smits et al. 2025, PubMed 40723645). → mặc định 25/5, thêm 15/3 (người mới) và 50/10 (học sâu).
- Mục tiêu cụ thể + tự kiểm cuối phiên có bằng chứng tốt nhất (meta-analysis theo dõi mục tiêu, PubMed 26479070; if–then planning ở trẻ em, doi:10.1111/BJOP.70065). → ô "mục tiêu phiên", hỏi "đã xong chưa?" khi hết khối học.
- Body doubling / co-presence: giúp bắt đầu, nhưng người thật ngồi cạnh có thể gây áp lực; video study-with-me ít áp lực hơn (Zajonc meta-analysis PubMed 6356198; CHI 2021 study-with-me). → hiện diện nhẹ: avatar ngồi + đếm người, không chat, không camera.
- Âm thanh: lời bài hát làm giảm đọc hiểu; nhiễu trắng/hồng chỉ giúp nhẹ nhóm khó tập trung (PMC11283987; doi:10.5334/joc.273). → âm nền mưa / lửa tự tạo, MẶC ĐỊNH TẮT, mức nhỏ.
- Nghỉ chủ động (vươn vai, đi lại), 20-20-20 chỉ nên là gợi ý (doi:10.1371/journal.pone.0272460). Ôn cách quãng 1·3·7 ngày.
- Sản phẩm: Focusmate (nói mục tiêu → làm → báo lại), Study Together/StudyStream (đồng hồ chung, phòng im lặng), Lofi Girl (cảnh ổn định), Forest (một hình ảnh tiến bộ yên tĩnh).
- Mobile: gộp hình theo vật liệu, instancing, CanvasTexture chỉ cập nhật khi đổi chữ, đóng băng chuyển động trang trí khi tập trung, âm thanh dùng bộ đệm lặp (không tổng hợp liên tục).

### Thiết kế
- Gác thư viện 14 × 13 m, hoàng hôn mưa ngoài hai cửa sổ cao; tường chính (bắc, đối diện cửa) có tấm "Lời thề" (bản đầy đủ người dùng gửi, nguyên văn); tường nam quanh cửa: 5 tấm "Ta sẽ vì chân lý mà đấu tranh!" (nguyên văn); tường đông / tây: 6 bảng danh ngôn (đã kiểm chứng nguồn) đổi theo giờ thực.
- 6 bàn × 2 ghế; F để ngồi (Sitting_Idle_Loop), bước đi / F để đứng.
- Đồng hồ chung theo giờ thực (25/5, mốc :00/:30) → đồng bộ cả phòng KHÔNG cần đổi giao thức; đồng hồ riêng tuỳ chọn.
- Chế độ tập trung: ẩn HUD, máy quay sát vai, mưa / lửa chậm lại, bảng danh ngôn đứng yên.
- Thống kê cục bộ (localStorage), gợi ý ôn lại.

### File
lib/world/studyRoom.ts · studyTimer.ts · studyStats.ts · studyQuotes.ts · tests/world/study.test.ts ·
components/world/scene/study/* · components/world/ui/StudyPanel.tsx
