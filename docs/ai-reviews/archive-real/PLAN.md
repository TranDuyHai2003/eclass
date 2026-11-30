# Thư khố bỏ hoang — cảnh tả thực mẫu trong Thế giới Bất Khả (hyper-real)

Ngày: 28/11/2026. Yêu cầu: "game nhựa nhựa rẻ tiền… astra (GPT) làm game kinh dị như thật bằng three.js + Blender MCP" →
"dựng cảnh mới trong thế giới bất khả, giống bot ấy", "áp dụng kỹ thuật state of the art của computer graphics, PBR…,
bật WebGPU nếu mạnh hơn và support". Tài sản CC0 Poly Haven tải qua API (người dùng đồng ý), nguồn ở `blender-src/real-src/`
(gitignore).

## Vì sao game hiện trông "nhựa" (tự đánh giá)
1. Bề mặt không có vật liệu thật: khối Blender tô màu đỉnh, không texture / normal / độ nhám biến thiên.
2. Ánh sáng: toon 2–3 dải + đèn chung; thiếu GI, bóng mềm, AO màn hình, thể tích.
3. Hậu kỳ: thiếu chỉnh màu (LUT), hạt phim, DOF, viền tối; viền mực hoạt hình làm mọi thứ thành đồ chơi.
4. Hình khối đơn giản (ít vát cạnh / chi tiết nhỏ / tỉ lệ thật).

## Kỹ thuật (state of the art khả thi trên web)
| Lớp | Kỹ thuật | Ghi chú |
|---|---|---|
| Vật liệu | PBR metal-roughness (MeshPhysical/Standard), texture quét 2K (albedo, normal GL, roughness, AO), texel density đồng đều (~512 px/m), UV mở đúng tỉ lệ | Chuẩn glTF → chạy được cả WebGL2 lẫn WebGPU |
| GI tĩnh | Nướng **path tracing Cycles** (ánh sáng gián tiếp, bóng mềm diện rộng, AO) vào lightmap UV2, khử nhiễu OIDN, HDR (RGBM / EXR→half) | "Lightmap + IBL" như game AAA nội thất |
| Phản xạ | Cubemap chụp trong phòng + **hiệu chỉnh hình hộp** (box-projected / parallax-corrected), che phản xạ theo lightmap (specular occlusion) | Sàn gỗ bóng, kính, kim loại phản chiếu đúng chỗ |
| Động | Đèn pin người chơi: SpotLight bóng **PCSS / VSM** mềm theo khoảng cách; đèn chập chờn (một đèn thật + emissive nướng) | Kinh dị = ánh sáng có hướng, phần lớn tối |
| Nhân vật trong cảnh nướng | **Light probe SH** (từ cubemap) cho nhân vật / vật động khớp ánh sáng nướng | Không "dán" lên cảnh |
| Không khí | Sương thể tích rẻ: cone đèn raymarch ít bước + nhiễu 3D, bụi lơ lửng (instanced, tán xạ theo đèn) | Vệt sáng xuyên cửa sổ |
| Màn hình | AO thời gian thực (GTAO/N8AO), tone map **AgX**, LUT điện ảnh, bloom vật lý (mip), DOF nhẹ, viền tối, hạt phim, quang sai nhẹ, **SMAA/TAA**; tắt viền mực trong cảnh này | Theo cấp chất lượng |
| WebGPU | three 0.187 có WebGPURenderer + TSL (GTAO, SSR, SSGI, TRAA node). Game có 92 file shader GLSL tự viết → KHÔNG đổi toàn cục. Thử riêng cảnh này: phát hiện `navigator.gpu`, đo so với WebGL2, báo người dùng | Vật liệu chuẩn nên không phải viết lại |

## Cảnh
Hành lang lưu trữ cũ (~6 × 22 × 5 m) gắn với Thế giới Bất Khả (mục chương "Hồi âm trong Thư khố"): sàn ván cũ, tường vữa bong,
chân tường bê tông nứt, kệ / tủ gỗ, sách, bàn đọc, ghế bành, đồng hồ quả lắc, gương chạm (kinh dị), đèn dầu / đèn tường,
đèn chùm; cửa sổ cao cuối hành lang hắt trăng lạnh, đèn vàng ấm chập chờn. Một nét "bất khả": hành lang lặp (đi tới cuối lại
về đầu, mỗi vòng đồ đạc lệch một chút).

## Mở rộng (người dùng: "thư khố to hơn, như các hầm SCP, Backrooms")
Không gian **vô tận kiểu liminal**: bộ **mô-đun 4 × 4 × 3,2 m**, mỗi ô có đèn huỳnh quang riêng → ánh sáng nướng **theo từng
mô-đun** vẫn liền mạch khi ghép (nướng mô-đun ở giữa 3 × 3 bản sao để biên khớp — như vòng cầu thang Penrose). Loại mô-đun:
sàn trống, tường (xoay 90°·k), lối kệ sách 2 dãy, cột bê tông, cửa hầm thép SCP (sọc cảnh báo, đèn đỏ), ô đèn hỏng (tối),
cầu thang xuống tầng sâu hơn. Ghép **tất định** theo băm toạ độ ô quanh người chơi (như thế giới voxel), mỗi loại mô-đun một
InstancedMesh dùng chung lightmap → vài lệnh vẽ cho hàng trăm ô; sương giới hạn tầm nhìn ~30 m. Nét "bất khả": phòng phía
sau đổi khi không nhìn, hành lang lặp, tầng sâu hơn tối và lạnh hơn. Hành lang cửa sổ đã dựng = sảnh vào.

## Ngân sách
Desktop 60 FPS; điện thoại 30 FPS (lightmap + 1 đèn bóng + AO nửa độ phân giải, tắt DOF / thể tích). ≤ 60 lệnh vẽ, ≤ 400k
tam giác desktop; texture KTX2 / WebP khi đóng gói.

## Kiểm
Ảnh so sánh trước / sau, `__perf`, test logic (hành lang lặp, va chạm), tsc / eslint / test world.

## Tiến độ
- 28/11: kế hoạch; tải tài sản Poly Haven (texture 2K, HDRI, mô hình 1K) vào `blender-src/real-src/` (script
  scratchpad `ph_dl.py`).
- 29/11 (dừng giữa chừng để tắt máy — làm tiếp từ đây):
  - File Blender riêng `blender-src/archive.blend` (đã lưu): collection ARCH (sảnh hành lang cửa sổ vòm — lỗ khoét cửa sổ
    còn 2 mặt chắn, cần sửa), LIGHTS, MODS (mô-đun 4 × 4 × 3,2 m: `mod_cell`, `mod_cell_dark`, `mod_wall`, `mod_pillar`,
    `mod_door` cửa hầm SCP, `mod_shelf` lối kệ thép + sách), PREVIEW (bản ghép thử ở x = 100), IMPORT (gốc Poly Haven).
  - Vật liệu PBR thật đã gắn (thảm bẩn, giấy dán tường bong, trần vữa, bê tông nứt, thép sơn gỉ, gỗ sẫm); UV hộp cục bộ
    theo mét. Sách: nướng từ bộ bách khoa 67k tam giác → hộp 12 tam giác (màu + normal, `real-src/_baked/books_*.png`).
  - UV lightmap `LM` đã mở cho cả 6 mô-đun; mặt không bao giờ thấy của ô đã xoá. Thử nướng `mod_cell` (CPU, 25 s @128).
  - Script nướng `scratchpad/archive_bake.py` (ngữ cảnh 3 × 3 ô sáng, thang phân vị 98 %, khử nhiễu theo đảo UV, ra
    `public/world/archive/lm_<mô-đun>.png` + `_scales.json`). Chạy: trong Blender đặt `NAMES = [...]; SAMPLES = 256` rồi exec.
  - Máy không có GPU rời (i5-1135G7 + Iris Xe) → Cycles nướng bằng CPU; ngân sách hiệu ứng thời gian thực phải theo máy này.
- Lightmap đã nướng (256 mẫu, CPU): `mod_cell` (thang 10,56), `mod_cell_dark` (1,03), `mod_wall` (2,35) → `public/world/archive/`. Nghiên cứu kỹ thuật (Codex, có nguồn): `RESEARCH_SOTA.md` — ưu tiên trên Iris Xe: lightmap + probe SH cho vật động + cubemap parallax cho thép + đèn pin cookie/PCF; WebGPU thử riêng (TRAA/TAAU, GTAO, SSR hoặc sương theo chùm đèn). Lưu ý: KHÔNG dùng nguyên `bakedPBR` của realify (tắt khuếch tán trực tiếp → đèn pin mất tác dụng).
- 28/11 chiều: nướng lại CẢ 6 mô-đun trên server LAN có GPU (RTX A4000, CUDA — OptiX lỗi với driver 535): 2048 mẫu, lightmap 1024–2048 px, tổng ~2,5 phút (laptop: ~25 s cho 128 mẫu / mô-đun). Kết quả trong `public/world/archive/` + `_scales.json`. Lưu ý: UV lightmap của `mod_shelf` xếp kém (nhiều đảo tí hon) → vòng sau xếp lại / nướng AO vật nhỏ vào màu đỉnh.
- Còn: → xuất GLB (texture WebP 1K, UV1 cho lightmap) → cảnh three.js (bộ sinh ô tất định + InstancedMesh
  mỗi mô-đun + lightMap channel 1, đèn pin có bóng mềm, sương, GTAO, AgX + LUT, hạt phim; tắt viền mực) → lối vào từ
  Thế giới Bất Khả → thử WebGPU riêng cảnh này + đo.

- 28/11 tối (đưa vào game, bản đầu — CHƯA kiểm bằng mắt xong):
  - Sửa cửa sổ vòm sảnh trong `archive.blend` (xoá 6 mặt chắn, thêm mặt dày ô cửa; bản trước khi sửa: `archive.before-window-fix.blend`).
  - Xuất GLB bằng Blender chạy nền (`blender -b … --python export.py`, script ở scratchpad): `public/world/archive/archive.glb` (~1,5 MB, mô-đun + sảnh, UV0 vật liệu + UV1 lightmap). Sảnh: bỏ tường đầu cũ (cửa đôi đóng) → tường mới có lối 4 m khớp một ô; mở UV lightmap, nướng lại trên server GPU (2048², 1024 mẫu, ~24 s) → `lm_arch_hall.webp`. Bản `.blend` phụ để nướng: `blender-src/archive_export.blend`.
  - Texture 1K WebP (`public/world/archive/tex/`, ~3,8 MB; phép Mix của Blender nướng sẵn vào ảnh màu) + lightmap WebP (~0,8 MB; PNG gốc chuyển sang `blender-src/archive-lm/`). Tổng `public/world/archive` ≈ 6 MB. Ghi công Poly Haven CC0 trong `public/world/CREDITS.md`.
  - Bố cục thuần + test: `lib/world/archiveLayout.ts`, `tests/world/archiveLayout.test.ts` (tất định, hành lang lưới i≡0/j≡0 mod 3 luôn mở, loang từ chỗ xuất hiện tới mọi ô mở 13 × 13 kể cả khi phòng đổi epoch, va chạm tường / cửa / cột / kệ / sảnh, máy quay dừng trước tường, chỉ đổi ô phòng xa sau lưng).
  - Cảnh `archive` (`components/world/scene/archive/ArchiveScene.tsx`): InstancedMesh mỗi (mô-đun × vật liệu), lightmap kênh 1 (`lightMapIntensity` = thang × π), bề mặt nướng bỏ ánh sáng môi trường thời gian thực (vá shader) → bán cầu chỉ chiếu nhân vật (probe theo ô đang đứng); đèn pin SpotLight bóng PCF + cookie; sương mũ ~0,065 dày / lạnh dần theo độ sâu; đèn huỳnh quang chập chờn theo màu instance; kim loại phản chiếu cubemap chụp một lần (PMREM). Hậu kỳ riêng `ArchivePost.tsx` (N8AO nửa độ phân giải, bloom, AgX, hạt phim, viền tối, SMAA; không viền mực).
  - Đăng ký: `SceneId` thêm `archive`, `WorldClient` (cảnh, chỗ xuất hiện, hậu kỳ riêng, bỏ Sky / Lights chung), i18n, thẻ chương, bảng màu lỗ sâu, tên HUD. Vào bằng `window.__go("archive")` (bản dev). Về: đứng dưới cửa sổ trăng cuối sảnh, bấm F.
  - Lỗi đã thấy và đã sửa (chưa kiểm lại bằng ảnh): tường đầu sảnh cũ có cửa đôi đóng kín che máy quay → màn đen ở chỗ xuất hiện.
- Còn:
  - Kiểm bằng mắt + chụp ảnh (sảnh, hành lang, lối kệ, cửa SCP, ô tối có đèn pin, so sánh với cảnh toon) và đo `__perf` trong cảnh (lần đo đầu: 160 lệnh vẽ, 640k tam giác, 32 lượt render mỗi khung — vượt ngân sách, cần tìm nguồn: bóng đèn pin vẽ lại kệ 12,4k tam giác, N8AO + bloom).
  - Cửa vào từ sân Bất Khả: đã có `ArchiveDoor.tsx` + `GATE` / `gateBlocked` trong `archiveLayout.ts` nhưng CHƯA gắn vào `Impossible.tsx` (gỡ ra vì chưa kiểm vị trí) — gắn lại: render `<ArchiveDoor />` trong Court, `gateBlocked` trong impBlocked, cổng `archive` trong impNearby (WorldClient đã có chỗ xuất hiện khi trở về).
  - Giảm tam giác kệ (decimate hoặc LOD), chỉ cho kệ gần đổ bóng; âm nền (tiếng ù huỳnh quang); thử WebGPU.

- 29/11 (nối vào game + kiểm bằng trình duyệt thật — Chrome headless qua CDP, GPU Iris Xe, ANGLE D3D11, 1094 × 615, mức "mid"):
  - Cửa hầm SCP (`ArchiveDoor.tsx`) đã gắn vào sân Thế giới Bất Khả ở mép đông (x 18,2; z −1,5; mặt quay về tâm sân), có va chạm (`gateBlocked`), nhắc "Mở cửa hầm (Thư khố bỏ hoang)" / "Open the vault door…", bấm F → lỗ sâu → Thư khố. Về: đứng dưới cửa sổ trăng cuối sảnh, F → xuất hiện trước cửa hầm ở sân (đã kiểm cả hai chiều).
  - Màn đen ở chỗ xuất hiện: ĐÃ HẾT (nguyên nhân: tường đầu sảnh cũ có cửa đôi đóng kín che máy quay; đã thay bằng tường có lối 4 m + nướng lại lightmap sảnh). Mép cửa sổ ô lộ nền xanh của trang → nền cảnh = màu sương (cùng một Color), sương dày hơn (0,085).
  - Hiệu năng: kệ thép giảm 12,4k → 3,7k tam giác (Decimate collapse giữ đường nối UV); chỉ kệ trong 3 × 3 ô quanh người chơi đổ bóng đèn pin (InstancedMesh riêng); cửa sổ ô 11 × 11 → 9 × 9; bloom mipmap 4 mức. 32 lượt render / khung KHÔNG phải probe hay cubemap (cubemap chụp đúng một lần khi gắn cảnh): mức "low" (không hậu kỳ) chỉ 2 lượt — phần còn lại là các lượt toàn màn hình của N8AO / bloom / SMAA; giờ còn 24.
  - Đo `window.__perf(4000)` khi đã ở hẳn trong cảnh (scene = archive, đứng trong hành lang / ô tối): ~41 FPS, CPU ~22 ms, GPU ~11 ms, 139–152 lệnh vẽ, ~305k tam giác. Riêng môi trường Thư khố ≈ 32 lệnh vẽ, ~93k tam giác (tắt hết nhóm perf:ar_* còn 115 lệnh / 219k tam giác — là nhân vật VRM, hiệu ứng chung và các lượt hậu kỳ, có ở mọi cảnh). Mức "low": 60 FPS, 77 lệnh vẽ, 175k tam giác, 2 lượt render. → Tam giác đạt ngân sách (≤ 400k); lệnh vẽ toàn khung vượt 60 do phần chung của game, không phải do Thư khố.
  - Ảnh: `shots/00-impossible-door.jpg`, `01-entrance.jpg`, `02-corridor.jpg`, `03-shelf-aisle.jpg`, `04-scp-door.jpg`, `05-dark-flashlight.jpg`.
- Còn:
  - Ô "tối" vẫn khá sáng (lightmap nướng với các ô hàng xóm sáng) và vệt đèn pin chưa nổi rõ → tăng cường độ đèn pin / giảm lightmap ô tối, thêm ảnh so trước / sau với cảnh hoạt hình.
  - CPU ~22 ms/khung ở mức mid (giới hạn FPS): cân nhắc tắt N8AO mặc định ở mức mid trên máy này, gộp vật liệu cửa hầm (6 lệnh vẽ).
  - Âm nền (ù huỳnh quang), thử WebGPU.

- 28/11 tối (vòng 3 — ánh sáng kinh dị, hiệu năng, nội dung; đo trên GPU thật Iris Xe / ANGLE D3D11, 1094 × 615, mức "mid"):
  - **Ánh sáng nướng theo ô** (không cần nướng lại): mỗi instance nhân lightmap với hệ số đèn quanh nó (instanceColor dùng
    chung cho mọi vật liệu của một mô-đun, shader chỉ nhân vào lightmap, không vào albedo — lưu ý: shader mảnh chỉ có
    `USE_COLOR`, không có `USE_INSTANCING_COLOR`). Ô đèn hỏng: sàn × spill² (spill = tỉ lệ ô sáng trong 8 ô kề), tường / kệ /
    cửa × 0,06 · spill; cột × 0,6 · trung bình 4 ô. Màu theo độ sâu (`depthTint`: tối + lạnh dần). Tỉ lệ ô hỏng 10 % → 62 %
    theo độ sâu → vũng sáng huỳnh quang ngăn bởi bóng tối. Đèn chập chờn làm CẢ Ô (sàn, trần, tường, kệ, cửa) chớp tắt cùng
    bóng đèn (trước đây chỉ bóng đèn chớp và thực ra không chạy vì sai define) + tiếng tách điện; tiếng ù 100 Hz + rè chấn lưu
    theo đèn quanh chỗ đứng (`setHum`), tiếng động xa ngẫu nhiên (`sfx.distant`).
  - **Đèn pin là nguồn sáng chính** (`ArchiveTorch.tsx`): lỗi cũ — cookie vẽ bằng canvas sRGB + vệt bẩn nhân chồng làm tâm
    còn ~14 % → gần như tắt; giờ cookie tuyến tính, 600 cd, chúc ~10° và lệch phải 6° (vũng sáng không bị chính nhân vật che),
    lắc theo bước, thỉnh thoảng chập pin; bóng PCF 768 px (mid); nhân vật của người chơi không đổ bóng đèn pin (đèn ở vai bị
    tóc bao kín). Nón sáng thể tích giải tích (điểm gần nhất tia nhìn ↔ trục chùm, nhiễu bụi; đúng cả khi nhìn dọc chùm) cắt ở
    tường / sàn; 420 hạt bụi chỉ sáng trong nón (1 lệnh vẽ).
  - **Hiệu năng**: gộp primitive cùng vật liệu của VRM trong `Avatar.tsx` (không gộp lưới có morph target): cute-girl −104 lưới,
    school-girl −46 → Quảng trường 467 → 258 lệnh vẽ, CPU ~39 → ~21–23 ms (cùng tư thế). N8AO chỉ khi bật AO (mức Siêu, như
    các cảnh khác) → lượt render 24 → 12. Cửa hầm / tủ / bàn: chỉ thân đổ bóng; đèn tường sảnh thành 2 InstancedMesh.
    Thư khố: **41 → 51–54 FPS, CPU 22 → 13–14 ms, GPU 11–15 → 10–12 ms, 139–154 → 80–102 lệnh vẽ, 305k → 186–230k tam giác**.
    Riêng môi trường + hậu kỳ ≈ 44 + 11 = 55 lệnh (≤ 60); phần còn lại là nhân vật (20 lưới × 2 vì viền MToon).
  - **Nội dung mới** (Blender chạy nền trên `archive.blend`, bản trước: `archive.before-mods2.blend`; nướng GPU server CUDA
    1024 mẫu, 8–11 s/mô-đun): `mod_cabinet` (2 dãy tủ hồ sơ thép sơn, ngăn kéo hé, giấy — biến thể 30 % của ô kệ, cùng va
    chạm) và `mod_desk` (phòng đọc: bàn gỗ, ghế kéo lùi, đèn bàn chụp xanh, giấy rơi — 60 % ô phòng tối không kệ; lightmap
    nướng với đèn bàn sợi đốt + ô giữa tối; vũng sáng ấm trên sàn là decal cộng màu). Vật liệu dùng lại texture sẵn có.
  - **Móc truyện / toán**: 5 trang "Hồi âm" trên sàn hành lang (ô luôn mở) — ghép thành chứng minh Thư khố luôn liên thông
    (đồ thị, lưới hành lang, bất biến, ngưỡng thấm ≈ 0,593); nhặt đủ → Ghi chép thực địa `archivegraph`. "Người thủ thư":
    bóng người cao không mặt, chỉ di chuyển khi không bị nhìn (ngoài khung / bị tường che), không lại gần hơn 3 ô, rọi đèn thẳng
    ~1 s thì đèn chập và nó biến mất (an toàn cho học sinh, không tấn công). Logic thuần + test trong `archiveLayout.ts`.
  - Test mới (`archiveLayout.test.ts`): tủ / bàn, hệ số ánh sáng ô, trang đi tới được, hiện diện (đứng yên khi bị nhìn, ≤ 1 ô
    mỗi bước, không lại gần quá, xuất hiện lại sau lưng); liên thông vẫn giữ với bàn đọc giữa ô.
  - Ảnh: `shots/10-entrance.jpg` … `16-echo-page.jpg`, so sánh trước / sau / hoạt hình: `17-before-after-toon.jpg`.
- Còn:
  - Đường nối sáng / tối ở mép ô (hệ số theo instance là hằng trong ô) → nội suy theo lưới đèn (texture nhỏ lấy mẫu theo vị trí
    thế giới) hoặc nướng thêm biến thể "cạnh ô tối".
  - Cầu thang xuống tầng sâu hơn, kệ đổ, phòng ngập nước, cửa SCP có bàn phím; hành lang lặp thật (vòng Penrose).
  - Viền MToon của nhân vật trong cảnh tả thực (20 lệnh vẽ) — cân nhắc tắt riêng ở Thư khố.
  - Thử WebGPU riêng cảnh này (chưa làm).

- 29/11 (vòng 4, dừng sớm vì máy quá tải CPU — tsc sạch, test archiveLayout 17/17): lưới ánh sáng nội suy (`archiveLight.ts`, DataTexture 13 × 13 lấy mẫu theo vị trí thế giới, smoothstep; hết đường nối hằng theo ô; chập chờn ghi vào texel), tầng sâu B1…B10 (bố cục tất định theo tầng, tối / lạnh / sương dày dần) qua mô-đun giếng cầu thang `mod_stairs` (Blender nền, nướng CPU 1024² / 192 mẫu ~9 phút → `archive_x.glb` + `lm_mod_stairs.webp`), ô ngập nước, âm thanh (vang / vọng bước chân theo độ rộng, nước nhỏ giọt, giấy sột soạt, cửa sập xa), nhịp bước / thở của máy quay (tôn trọng giảm chuyển động), dáng người thủ thư mới + "thoáng thấy" cuối hành lang, tắt viền MToon trong cảnh. Ảnh `shots/18–20`.
- Còn: giếng cầu thang dưới mặt sàn quá sáng → tối dần theo độ sâu y trong shader (vd. × exp(0,9·y)); nước đọc như vết bẩn tối → tăng phản chiếu (envMapIntensity, độ nhám ~0,08, gợn mạnh hơn); ẩn thẻ hướng dẫn khi chụp; đo `__perf` sạch (lần đo đầu 35 FPS / CPU 25 ms đo ngay khi đang biên dịch shader — chưa tin được); cửa SCP bàn phím, hành lang lặp; `ktx2.test.ts` lệch chỉ vì CRLF trong `public/world/basis/basis_transcoder.js` (wasm trùng khớp) → so sánh bỏ `\r` hoặc `.gitattributes -text`.

- 29/11 (vòng 5 — rủi ro từ nghiên cứu Codex: an toàn ánh sáng + khoảng cách sở hữu trí tuệ; xây trên vòng 4 chưa đẩy):
  - **An toàn ánh sáng (WCAG 2.3.1)**: logic thuần `lib/world/archiveFlicker.ts` (+ `tests/world/archiveFlicker.test.ts`). Cấu hình
    **an toàn là MẶC ĐỊNH**: đèn huỳnh quang hỏng chỉ mờ dần chậm xuống 55 % (bao trơn theo hai sóng 0,53 / 0,21 rad/s), đèn pin
    chùng một nhịp nửa sin 1,6 s, màn đen chuyển tầng mờ 900 ms; thay chớp bằng tiếng rè thưa + phụ đề có biểu tượng
    (`archiveSafety.ts`, aria-live, ẩn khi chụp ảnh). Chớp nhanh như cũ chỉ khi bật **Cài đặt › Trợ năng › Ánh sáng chập chờn**
    (pref mới `flicker`, mặc định tắt) VÀ "Chớp màn hình" > 0 VÀ không giảm chuyển động; biên độ nhân theo "Chớp màn hình".
    Test đếm cặp thay đổi ngược chiều ≥ 10 % trong mọi cửa sổ 1 s: an toàn ≤ 1 lần / giây (147 hạt giống × 120 s), cấu hình đầy đủ
    > 3 (bộ đếm bắt được). Đo trong trình duyệt (mặc định, 8 s, mọi ô chập chờn): tối đa 1 lần / giây, mức thấp nhất 0,55.
    "Zap" khi Người thủ thư biến mất: bỏ hẳn (nhân vật mới tan dần 2,2 s, không đụng đèn).
  - **Khoảng cách IP**: cửa vào = **"Cửa bàn giao"** của cơ quan hư cấu **"Phòng Đối soát"** (nhắc F, nhãn cửa niêm phong trong
    Thư khố, chú thích mã); biển men vẽ canvas (`archiveSigns.ts`: biểu tượng vòng tròn + hai dòng sổ + dấu tích, "BG-07") trên
    cửa ngoài sân và mọi cửa niêm phong (InstancedMesh cùng ma trận cửa); sọc khung đổi từ vàng / đen cảnh báo sang ngà / mực xanh,
    đèn đỏ → hổ phách. Không có chữ "SCP" / lớp đối tượng nào hiện cho người chơi (định danh nội bộ giữ nguyên).
  - **Người thủ thư mới** (bỏ quy tắc "chỉ di chuyển khi không bị nhìn" — trùng Weeping Angels / SCP-173): `presenceStep` /
    `presenceRespawn` / `PRESENCE_MIN` đã XOÁ (test kiểm không còn). Chỉ hiện ngay sau khi một hồ sơ được đối soát (nhặt trang
    Hồi âm → `recordReconciled`; chờ gấp trang lại), đứng yên 1–2 ô cạnh chỗ đó (thấy được, ưu tiên phía đích — `guideSpot`),
    dáng người kiểm sổ (mũ lưỡi trai, thẻ tên giấy, thẻ sổ trên tay), tay phải chỉ về trang kế tiếp (đủ trang: ô cửa trăng),
    hiện dần 1,2 s → đứng 7 s → tan 2,2 s (`guideAlpha`); người chơi lại gần thì tan sớm; không bao giờ tiến lại gần. Phụ đề
    "Người thủ thư giơ thẻ sổ, chỉ về nơi trang kế tiếp được lưu". Chỗ móc "giải cửa" để dành cho cửa bàn phím sau này.
  - **Mượt**: RT PMREM (`fromCubemap`) giờ được giữ và dispose khi rời cảnh (trước chỉ dispose texture → rò RT mỗi lần vào).
    Hết chụp cubemap đồng bộ lúc gắn (nguyên nhân chính của 3,8 s biên dịch đồng bộ: vẽ cả cảnh vào cubemap khi chưa có đèn pin
    → dịch mọi vật liệu `ar_*` với biến thể không dùng, rồi gắn envMap lại dịch lần nữa): cấp RT PMREM rỗng + gắn envMap ngay
    để PrewarmShaders biên dịch song song đúng biến thể, rồi chụp vào CÙNG RT sau khi cảnh hiện (tắt tạm đèn pin bằng cường độ để
    giữ số đèn). Người thủ thư gắn sẵn (ẩn) từ đầu → cũng được biên dịch trước. (Chưa đo lại thời gian vào cảnh bằng `__perf`.)
  - Kiểm bằng trình duyệt (Chrome headless, Iris Xe): nhắc "Mở Cửa bàn giao (Thư khố bỏ hoang)" → F → vào Thư khố; nhặt trang 1
    → Người thủ thư hiện ở (−4,2; 11,6) chỉ về trang 2; không lỗi console. Ảnh: `shots/21-handover-door.jpg`,
    `22-librarian-guide.jpg`, `23-sealed-door-plaque.jpg`.
- Còn: đo lại `__perf` + thời gian biên dịch khi vào cảnh; biển trên cửa trong Thư khố hơi cháy sáng khi rọi đèn pin sát (giảm
  độ sáng map / nhám hơn); cửa bàn phím = sự kiện "giải cửa" thứ hai gọi `recordReconciled`.

- 30/11 (vòng 6 — phản hồi người chơi: "không thấy chỗ thoát"; chế độ tăng tốc: chỉ tsc + vào cảnh không lỗi, CHƯA chạy test / chơi
  thử / chụp ảnh / đo perf):
  - **Lối thoát rõ ràng** (nguyên nhân: chỗ xuất hiện quay mặt vào lưới, ô cửa trăng ở SAU LƯNG 17 m, không có chỉ dẫn; tầng sâu không
    có gì chỉ về cầu thang). Đường thoát tất định `lib/world/archiveExit.ts`: BFS nhiều nguồn chỉ trên ô hành lang (luôn mở, không đổi
    theo epoch) + ô giếng (chỉ nối phía lối vào); tầng 0 → cửa sảnh → ô cửa trăng, tầng sâu → giếng cầu thang gần nhất theo đường đi
    (điểm "Leo lên lại"). Trong cảnh (`ArchiveEgress.tsx`): mũi tên sơn dạ quang trên sàn mọi ô hành lang quanh người chơi (phát lục
    nhạt, thấy cả trong ô tối), hộp đèn "LỐI RA" bốn mặt treo ở ngã tư + 2 hộp trong sảnh (mỗi mặt vẽ đi thẳng / rẽ trái / rẽ phải /
    quay lại theo hướng người nhìn, quầng lục hắt xuống sàn, chữ theo ngôn ngữ), vệt trăng in khung cửa vòm trên sàn sảnh, bầu trời sau
    ô cửa sáng hơn (× 2,1). Không thêm đèn thật (giữ biến thể shader).
  - HUD (`ArchiveHud.tsx`, gắn tối thiểu trong `ui/Hud.tsx`): la bàn giữa trên (góc rẽ kế tiếp + quãng đường: "Ô cửa trăng 17 m" /
    "Lối ra · cửa sảnh" / "Cầu thang lên · B3"), nút "Rời Thư khố" (bấm hai lần) → cổng chung `world:portal` về sân Bất Khả từ MỌI
    tầng, gợi ý lần đầu vào (localStorage); bản đồ nhỏ vẽ ô mở quanh, sảnh, giếng, đường tới điểm kế tiếp + sao lối ra ghim mép.
    "Kẹt? Về chỗ an toàn" ở tầng sâu giờ đưa về tầng 0 (trước: đặt vào toạ độ sảnh của tầng sâu = giữa khối đặc). BigMap chỉ có ở
    Quảng trường → không gắn.
  - **Cửa bàn phím** (`lib/world/archiveKeypad.ts`, `ArchiveKeypad.tsx`): ~45 % Cửa bàn giao niêm phong có bàn phím thép + đèn LED
    (hổ phách → lục). Bảng nhập mã: phiếu đối soát in đề, 6 họ câu đố theo RESEARCH_EXPANSION §5 (dãy cách đều, vòng pha mô-đun, luỹ
    thừa, vectơ cộng, tổ hợp chọn 2, BCNN; tầng 0–1 chỉ 4 họ dễ, sâu hơn khó dần), sai 2 lần → gợi ý "điều cần so", sai 4 lần → ví dụ
    nhỏ, không khoá. Đúng → khe bàn giao nhả phiếu, đèn xanh, `recordReconciled` (Người thủ thư hiện ra chỉ đường).
  - Biển men cửa: albedo × 0,62, nhám 0,45 → 0,82 (giảm cháy sáng khi rọi đèn pin sát — chưa kiểm bằng ảnh).
  - Test mới (viết đủ, CHƯA chạy): `tests/world/archiveExit.test.ts` (tầng 0 / tầng sâu: đi theo đường từ mọi ô mở tới đích, mỗi
    bước qua mép không bị chặn; ô sau lưng sảnh đi vòng; giếng đủ dày; loang va chạm 0,2 m từ ô cửa trăng / điểm leo lên; chỉ dẫn +
    prompt thoát), `tests/world/archiveKeypad.test.ts` (đáp số khớp lời giải độc lập, ≤ 4 chữ số, đủ họ, kiểm mã, gợi ý, tìm cửa gần).
  - Đã kiểm: tsc sạch (server 99); Chrome headless vào `/world/preview#go-archive` không lỗi console: 43 mũi tên, 10 hộp đèn, la bàn
    "Moonlit window 17 m"; `setFloor(3)` → "Stairs up · B3 20 m"; `world:unstuck` → về tầng 0, sảnh hiện lại.
- Còn:
  - CHẠY test archive*; chơi thử như người mới (tìm lối ra, xuống tầng sâu rồi về, giải cửa bàn phím); chụp ảnh vào `shots/`; chỉnh
    độ sáng mũi tên / hộp đèn / vệt trăng bằng mắt; kiểm HUD ở màn điện thoại.
  - Đo lại `__perf` + thời gian biên dịch khi vào cảnh (thêm ~11 lệnh vẽ: mũi tên 1, mặt biển 4, hộp 1, thanh treo 1, quầng 1, vệt
    trăng 1, bàn phím 2).
  - Chuốt chữ Việt mới (i18n archive*, đề bàn phím) qua Codex; texture Codex (bẩn mica / sơn mòn / mặt bàn phím) — brief sẵn ở
    `blender-src/archive-egress/BRIEF.md` (worktree), chưa sinh; hiện vẽ canvas.
  - Mục cũ: giếng cầu thang dưới sàn quá sáng, nước phản chiếu yếu, hành lang lặp (Penrose), kệ đổ, WebGPU, `ktx2.test.ts` CRLF.
