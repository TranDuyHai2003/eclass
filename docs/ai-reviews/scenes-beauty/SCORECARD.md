# Các map khác "đẹp hơn" — chấm điểm trước / sau (29/11/2026)

Người dùng: "cải tiến cả các map khác, mượt mà hơn, đẹp hơn"; trước đó: "game nhựa nhựa rẻ tiền".
Phạm vi: impossible, expanse, coast, bazaar, torus, vault, babel, valley, paradox, study (KHÔNG hub / siren / archive).
Ràng buộc: CDN tài sản đang tắt → **chỉ sửa code / shader, không thêm file nào dưới `public/world/`** (đẩy lên được ngay).

Cách đo: Chrome headless GPU thật (`--use-angle=d3d11`, Intel Iris Xe), mức Vừa, `window.__hour = 15`, 1536×864 + điện thoại 844×390.
Máy đang 100 % CPU (nhiều agent) → số tuyệt đối nhiễu ±30 %; so sánh hiệu năng làm **A/B trong cùng phiên, cùng khung hình**
(`window.__lookOff` tắt hiệu ứng khí quyển; `window.__toggle("fieldgrass")` tắt cỏ).

## 1. Thang điểm (skill threejs-aaa-graphics-builder, 0–3)

Cột: AD = định hướng mỹ thuật · Hero · LM = mốc định hướng · Int = vật tương tác · Env = thế giới · Mat = vật liệu · Light = ánh sáng / khí quyển ·
VFX = chuyển động môi trường · UI · Perf = bằng chứng hiệu năng.

| Map | AD | Hero | LM | Int | Env | Mat | Light | VFX | UI | Perf | **TB trước** | **TB sau** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| coast (Bờ Sóng) | 1 → 2 | 2 | 1 → 1,5 | 1,5 | 1 → 2 | 0,5 → 2 | 1 → 1,5 | 1,5 → 2 | 2 | 2 | **1,35** | **1,85** |
| valley (Thung lũng) | 1 → 2 | 2 | 1 → 2 | 2 | 1 → 2,5 | 1 → 2 | 1 → 1,5 | 1 → 1,5 | 2 | 2 | **1,40** | **1,95** |
| expanse (voxel) | 1,5 | 2 | 1 | 1,5 | 1 → 1,5 | 1 → 1,5 | 1 → 1,5 | 1,5 | 2 | 2 | **1,45** | **1,60** |
| vault (Hầm) | 1,5 | 2 | 1,5 | 2 | 1 | 1 → 1,5 | 1 | 1,5 | 2 | 2 | **1,55** | **1,60** |
| torus (Xuyến) | 1,5 → 2 | 2 | 2 | 2 | 1,5 → 2 | 1 → 2 | 1,5 → 2 | 1,5 → 2 | 2 | 2 | **1,70** | **2,00** |
| bazaar (Chợ) | 2 | 2 | 2 | 2 | 1,5 | 1 → 1,5 | 1,5 → 2 | 2 | 2 | 2 | **1,80** | **1,90** |
| babel | 2 | 2 | 2 | 2 | 2 | 1,5 | 1,5 → 2 | 1 | 2 | 2 | **1,80** | **1,85** |
| impossible (siêu thực) | 2 | 2 | 2 | 2 | 1,5 | 1,5 → 2 | 1,5 | 2 | 2 | 2 | **1,85** | **1,90** |
| study | 2 | 2 | 1,5 | 2 | 2 | 1,5 | 2 | 1,5 | 2 | 2 | **1,85** | **1,85** |
| paradox (siêu thực) | 2,5 | 2 | 2,5 | 2 | 2 | 2 | 2 | 2,5 | 2 | 2 | **2,15** | **2,15** |

Lỗi tự động trước: coast / torus / valley / expanse "mảng màu phẳng tuyệt đối" (cỏ xanh chanh một màu, vách đá xám phẳng); valley "hình học trẻ con"
(14 chóp nón 7 cạnh làm núi); impossible "mảng loá trắng" ở mép đông sân (xem §5).

## 2. Đã làm (toàn bộ là code / shader — 0 file tài sản mới)

| # | Thay đổi | Map | File |
|---|---|---|---|
| 1 | **Khí quyển + chỉnh màu riêng từng map** — 1 hiệu ứng gộp vào EffectPass có sẵn (dùng chung depth với Ink): sương theo độ cao (tích phân giải tích), phối cảnh khí quyển ấm phía nguồn sáng / lạnh ngược sáng, split-tone, tương phản log quanh xám 18 %, vibrance, điểm đen có màu; expanse lấy màu sương + hướng nắng theo chu kỳ ngày đêm (DAY). Siêu thực (impossible / paradox) chỉ tách tông nhẹ (đã có HeightFog + AgX). Thông số một chỗ. | mọi map trong phạm vi | `fx/SceneAtmos.tsx` (mới), `fx/sceneLook.ts` (mới), `WorldClient.tsx` (+3 dòng: import + 2 chỗ gắn) |
| 2 | **Địa hình vẽ tay** (vá MeshToonMaterial màu đỉnh): cỏ bảng màu Genshin loang mảng 15–40 m + nét cọ dị hướng; vách đá phân tầng trầm tích + vệt nước + gờ sáng; cát gợn gió; Xuyến dùng toạ độ của ô (các ô lặp giống hệt — đúng ý "thấy chính mình") | coast, torus, valley | `fx/paintTerrain.ts` (mới), `coast/CoastScene.tsx`, `torus/TorusScene.tsx`, `Valley.tsx` |
| 3 | **Cỏ cánh đồng** (rút gọn từ cỏ Quảng trường): lá Bézier 9 đỉnh, gió 2 lớp, rạp quanh người chơi, màu gốc = đúng màu đất vẽ tay, xa thì thu thấp + hoà nền; 1 lệnh vẽ; không ghi độ sâu (viền mực không kẻ từng lá); Xuyến: lá hiện ở bản lặp gần người chơi nhất (mod chu kỳ) → cỏ vô hạn chỉ gieo một ô; mật độ theo cài đặt hiệu ứng (35 / 65 / 100 %) | coast, torus, valley | `fx/FieldGrass.tsx` (mới), `coast/coastTerrain.ts` (`coastGrassY`) |
| 4 | **Núi thật thay chóp nón**: 2 dãy núi lưới độ cao "ridged noise" (đỉnh sắc), chân lạnh → đỉnh ấm, sườn dốc thành đá, tuyết trên dãy xa, phối cảnh khí quyển theo lớp; nền cỏ gợn đồi. 14 lệnh vẽ → 2 | valley | `Valley.tsx` |
| 5 | **Bề mặt giàu cho đạo cụ toon** (vá chồng, kể cả toonMaterial có viền): loang màu theo toạ độ thế giới, chân vật sẫm ngả màu bóng của map (ground-bounce), viền sáng ánh trời ở mép hướng lên; tự quét lại khi GLB tải muộn / đổi phòng Hầm; rời map trả uniform về trung tính | coast, torus, bazaar, vault | `fx/richToon.ts` (mới), `bazaar/BazaarScene.tsx`, `vault/VaultScene.tsx` |
| 6 | **Voxel**: biến thiên vĩ mô theo thế giới (mảng 25 m ấm ↔ lạnh + vệt 7 m), cùng hàm cho địa hình gần + xa (không lộ đường nối LOD) | expanse | `voxel/voxelMaterial.ts` |
| 7 | **Sàn Bất Khả siêu thực**: vân đá mài theo toạ độ (±6 %), độ nhám loang; kẹp phản xạ IBL (đĩa mặt trời HDR ×6 trong bản đồ môi trường) + giảm phản xạ nắng trực tiếp trên đá (ron vàng giữ lấp lánh); HeightFog bớt tán xạ Mie (mũ 6 → 8, hệ số 0,6 → 0,3). Mảng loá ở mép đông KHÔNG hết (xem §5) | impossible | `fx/realify.tsx`, `fx/HeightFog.tsx` |

## 3. Hiệu năng (Iris Xe, mức Vừa; A/B cùng phiên)

| Map | Thành phần | gpuMs có | gpuMs không | Lệnh vẽ | Tam giác |
|---|---|---|---|---|---|
| coast | cỏ cánh đồng | 14,17 | 13,56 | +1 (95 → 96) | +73k |
| torus | cỏ cánh đồng | 13,58 | 15,09 (nhiễu) | +1 | +64k |
| valley | cỏ cánh đồng | 13,65 | 13,70 | +1 | +91k |
| valley | núi lưới thay 14 chóp nón | — | — | **−12** (87 → 75 trước cỏ) | +7k |
| coast / torus / valley / vault / impossible | SceneAtmos (khí quyển + màu) | 14,2 / 13,6 / 13,7 / 15,3 / 15,3 | 14,4 / 14,1 / 14,0 / 15,3 / 18,7 | 0 | 0 |

→ khí quyển: trong nhiễu (≤ ±0,5 ms, cùng lượt toàn màn hình với Ink); cỏ: ≈ +0,6 ms GPU, +1 lệnh vẽ; valley tổng **−11 lệnh vẽ**.
Vật liệu vá (địa hình vẽ tay, bề mặt giàu, voxel): chỉ thêm phép tính điểm ảnh (2–10 lần nhiễu giá trị, không texture), không lệnh vẽ.
Không cấp phát mỗi khung (uniform dùng chung, vector tạm cố định). Mọi hình học / vật liệu tự tạo được dispose khi rời cảnh.

## 4. Ảnh (`shots/`)

- Trước: `before-<map>-a|b.jpg`, `before-phone-<map>.jpg`.
- Sau: `after-<map>-a|b.jpg`, `after-phone-<map>.jpg`.

## 5. Chưa làm / đề xuất tiếp

- **Bất Khả: mảng sáng loá ở mép đông sân** (thấy cả trong ảnh trước) KHÔNG phải nắng phản chiếu (đã giảm phản xạ trực tiếp + kẹp IBL mà vẫn còn)
  → là vật phát sáng HDR + bloom ở mép đông (nghi cửa hầm Thư khố `archive/ArchiveDoor.tsx` — vùng của agent Thư khố). Cần soi bằng `__toggle` từng nhóm.

- **Hầm (vault)** vẫn là khối tạm (trụ 10 cạnh, sàn phẳng) — cần mô hình Blender (phòng đá, cột có đế / đầu cột) + nướng GI; shader không cứu được hình khối.
- **Chợ (bazaar)**: thêm "vũng sáng" ấm của dây đèn lồng trên sàn (giải tích theo bán kính vòng cột, như bóng tán của hub) — chưa làm.
- **Expanse**: cột nước "tường xanh" dựng đứng (dòng chảy voxel) và hố xuất phát hẹp — thuộc worldgen, không sửa ở lượt này.
- Bờ Sóng: vách bắc vẫn là lưới tạm trơn (phân tầng chỉ là màu) — mô hình đá Blender (`rockSpots` đã có chỗ đặt).
- Cỏ: có thể thêm khóm hoa / cánh hoa bay của hub (`HubFlora`) cho coast / torus khi CDN chạy lại (atlas Codex là file mới).
