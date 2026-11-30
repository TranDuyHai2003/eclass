# Lượt texture vẽ tay (30/11/2026)

Yêu cầu người dùng: "dùng codex gen texture khi cần để art đẹp nhất có thể, không cần lúc nào cũng dùng màu phẳng rất xấu và rẻ tiền"
và "xem còn chỗ nào thiếu texture anime trông rẻ tiền thì sửa lại".

Rà GLB (63 file không nhúng texture): mọi GLB của Quảng trường + các map chính **không có UV**, màu = hệ số vật liệu × màu đỉnh
(GI / AO nướng) → mảng màu phẳng. Mở lại Blender để trải UV + nướng atlas cho ~60 file là quá đắt, nên chọn cách (a) của brief.

## Cách làm: chi tiết vẽ tay chiếu ba mặt (`components/world/fx/paintDetail.ts`)

- **8 ảnh chi tiết dùng chung cho mọi map**, Codex vẽ (image_gen, kiểu tô tay Genshin / Star Rail, lặp liền, không chữ):
  `marble · wood · rock · metal · plaster · cloth · tile (ngói) · panel (tấm máy)`.
  Nguồn màu 1024² trong `blender-src/tex-detail/{a,b}/` (gitignore, brief `BRIEF.md` cùng thư mục) →
  `scripts/world-paint-detail.py`: lấy độ sáng, bỏ dải sáng tối thấp tần (ánh sáng lỡ vẽ vào), (nếu mép chưa liền: trộn 4 bản dịch
  nửa ô giữ phương sai), chuẩn hoá trung bình 0,5 → `public/world/fx/tex/paint/<loại>.webp` (xám 1024²).
- Shader nhân `(1 + (d − 0,5)·2·amp)` lên `diffuseColor` (sau `color_fragment`, mốc `alphamap_fragment`) + sáng ấm / tối lạnh rất nhẹ.
  Trung bình ảnh = 0,5 → ở xa (mipmap) tự về trung tính: không đổi tông map, không nhấp nháy.
- Không UV: **triplanar theo toạ độ thế giới** (lưới tĩnh đã gộp toạ độ thế giới; hỗ trợ InstancedMesh); trục V ảnh = trục Y thế giới
  trên mặt đứng → vân gỗ dọc thân cây / cột. Lưới nướng không có pháp tuyến → pháp tuyến mặt từ đạo hàm màn hình.
- **Bậc thấp (điện thoại)**: chỉ đọc mặt chiếu trội (1 lần đọc texture thay vì 3).
- **0 lệnh vẽ thêm**: chỉ vá shader của vật liệu sẵn có; mọi loại dùng chung một chương trình (loại chỉ khác uniform).
- Giữ toon / cel (`glbToon.ts`), `glow_*` không đụng; Realify (toon → PBR, nướng → PBR) chép chi tiết sang vật liệu mới (`copyPaint`).
- Phân loại theo tên vật liệu: `lib/world/paintKind.ts` (thuần, test `tests/world/paintKind.test.ts`).

## Bảng đã làm

| Map | Bề mặt (vật liệu) | Texture | Cách áp |
|---|---|---|---|
| **Đợt 1 — Quảng trường** | đá cẩm thạch công trình / đài phun / lan can (`hm_marble`, `hm_marble2`, `hm_inlay`) | marble | `HubPlaza.tsx` `HUB_PAINT` trên `bakedPBR` |
| | vàng trang trí, vòng tượng đài (`hg_gold`) | metal | như trên |
| | thân cây (`h_bark`, tỉ lệ 1,6 m), ghế / gỗ (`h_wood`) | wood | như trên (cả cây / ghế / đèn instanced) |
| | vách đá đảo nổi (`h_rock`, `h_rock2`), đất (`h_earth`) | rock | như trên |
| | mái (`hm_roof`) | tile | như trên |
| | đáy hồ (`hm_pool`) | plaster (nhẹ) | như trên |
| | cổng Xuyến / Chợ / Bờ Sóng (`hub_gates.glb`: gỗ, đá, vải đỏ, vàng, đồng) | wood / marble / cloth / metal | `toonize(…, { paint: true })` |
| **Đợt 2 — map chính** | mọi vật liệu nướng (`fx/baked.ts` `bakedMaterial`): Babel, Phòng Trung Hoa, Hang Plato, Phòng Siêu khối, Monty, Thiên văn nghi, Cầu thang Escher, Khách sạn Hilbert, Mandelbrot, con lắc, Thế giới Bất Khả / Paradox (chế độ hoạt hình) | theo tên | tự động trong `bakedMaterial` (bỏ qua vật liệu đã có `map`) |
| | Thế giới Bất Khả / Hư Không chế độ siêu thực (`hybridMaterial`): đá, đất, vàng, ô lát | rock / metal / marble, biên độ × 0,7 | `VoidHybrid.tsx` |
| | đạo cụ toon: Bờ Sóng (`GlbOr`), Chợ (`bazaarProps`), Hầm (`vaultProps`), Maxwell, bến Theseus, đạo cụ Paradox, bốt Kiosk | theo tên | `toonize(…, { paint: true })` |

Sửa kèm (do vá shader mới lộ ra):
- `EscherStair.tsx` `fadeMaterial`: khoá chương trình gồm cả khoá của vật liệu gốc (trước đây cố định → vật liệu có / không chi tiết dùng nhầm chương trình).
- `Impossible.tsx` (stencil): `clone()` không chép `customProgramCacheKey` → chép lại.

Ngân sách texture: 8 ảnh WebP xám ≈ 1,5 MB tổng, dùng chung mọi map (Quảng trường dùng 6 ảnh ≈ 1,1 MB). Không thêm lệnh vẽ.

## Chưa kiểm (người dùng yêu cầu tăng tốc: không chụp ảnh / không đo `__perf` / không chạy test)

- Ảnh trước / sau, `window.__perf` (lệnh vẽ, GPU ms) ở bậc thấp — **chưa đo**. Dự kiến: lệnh vẽ không đổi; GPU +3 lần đọc texture
  mỗi điểm ảnh trên bề mặt có chi tiết (bậc thấp +1).
- Biên độ / tỉ lệ từng loại (`KIND` trong `paintDetail.ts`, `HUB_PAINT`) mới chọn theo ảnh texture, chưa chỉnh trong game.
- `npm test` chưa chạy (có test mới `tests/world/paintKind.test.ts`).

## Còn lại (theo ưu tiên)

1. Nhìn trong game + chỉnh biên độ (đặc biệt vàng / đá cẩm thạch Quảng trường, vách đá đảo).
2. `torus_props` (Xuyến): đạo cụ gộp một vật liệu màu đỉnh (`paintTerrain`) → không phân loại theo tên được; cần mặt nạ theo màu hoặc tách vật liệu.
3. `prism_hall` (gộp `uberMaterial`, albedo trong thuộc tính đỉnh) — tương tự.
4. Quái / boss / vũ khí (`monsters*`, `boss/*`, `weapons*`, `rule_monsters`): giữ mảng màu cel sạch (đánh giá: chi tiết vật liệu làm
   nhân vật nhỏ rối mắt, nhất là khi tan biến / nháy trắng); nếu cần, thêm đường mép vẽ tay thay vì texture.
5. `hub_factory_gate.glb`, `factory/*`, `farm/*`, cổng farm, Thư khố: không thuộc phạm vi (agent khác).
