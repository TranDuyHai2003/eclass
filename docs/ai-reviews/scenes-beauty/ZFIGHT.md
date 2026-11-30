# Z-fighting trong GLB (01/12/2026)

Yêu cầu người dùng: "nhiều model bị z fighting".

Dò bằng `scripts/glb-zfight-audit.mjs --kit`: cặp tam giác đồng phẳng (±2 mm, lệch < 1°) chồng lên nhau.
**Cùng chiều** = chắc chắn nhấp nháy. **2 mặt** (ngược chiều) chỉ lỗi khi vật liệu lúc chạy là DoubleSide; đã rà code: mọi
model trong bảng đều đổi sang vật liệu FrontSide khi chạy (`toonize`, `bakedMaterial`, MeshBasic của phòng Học / Babel,
MeshStandard của Thư khố). Riêng `glow_*` của Hư Không Nghịch Lý là DoubleSide nhưng không có cặp ngược chiều đáng kể.
Vì vậy cặp "2 mặt" (chủ yếu mặt tiếp xúc bên trong hai khối ghép) được để nguyên.

## Công cụ sửa: `scripts/glb-zfight-fix.mjs` (Node, không qua Blender)

Brief gợi ý viết `glb-zfight-fix.py` chạy Blender nền. Đã chọn sửa thẳng trên dữ liệu GLB bằng Node vì khứ hồi
nhập / xuất Blender làm đổi định dạng thuộc tính, vật liệu, extension và thứ tự đỉnh. Cách này:

- **Giữ nguyên** tên / cây node, extras, animation, vật liệu + extension, ảnh, UV0 / UV1, COLOR_0, pháp tuyến.
  Đã kiểm 41 file: chữ ký JSON (node, mesh, primitive, vật liệu, scene, extension) trùng khít trước / sau.
- **Không cần khoá laptop lâu**: mỗi file mất vài giây, `paradox_void` 134 k tam giác khoảng 1 phút.

Quy trình mỗi lượt (tối đa 6 lượt, giữ lại trạng thái có ít cặp nhất):

1. **Xoá mặt khuất**: tam giác cùng vật liệu, cùng chiều, bị mặt khác phủ kín (kiểm bằng 28 điểm mẫu, chỉ tính mặt phủ chưa
   bị xoá). Gồm cả mặt trùng khít.
2. **Đùn mảng phẳng**. Mảng = các tam giác liền cạnh (đỉnh hàn 0,1 mm, mọi vật liệu) cùng mặt phẳng.
   - Mảng lớn nhất giữ nguyên. Mảng nhỏ được gán một mức dời ±d / ±2d.
   - Giữ đúng thứ tự trước / sau vốn có khi lệch > 0,15 mm. Trùng hẳn thì tách ít nhất d.
   - Đỉnh hàn dời chung, nên mặt kề chỉ giãn theo, không nứt mép. Mọi mặt khác đứng yên.
   - d = 3–6 mm theo cỡ khối gốc.
3. **Bỏ qua cặp cùng MỘT vật liệu `glow_*`**: game đổi các vật liệu này thành MeshBasic một màu, tranh độ sâu vẫn ra cùng màu.
   Audit đếm riêng nhóm này, ghi "(N trong số đó cùng một vật liệu glow_*)".
4. **GLB đã nén meshopt** (`hub_factory_gate`, `study`): công cụ giải nén về float rồi chạy lại `glb-meshopt.mjs` với cờ cũ
   (`--lit` nếu pháp tuyến là BYTE).

Gốc tái phát: `scripts/hub-factory-gate.py` và `scripts/study-room.py` đã ghi thêm bước `glb-zfight-fix.mjs` trước meshopt.
Không chạy lại được hai script này vì cần nướng Cycles, mà server 99 đang tắt. Các GLB dựng từ script trong scratchpad
(`void_build.py`, `escher_build.py`…) không nằm trong repo: lần xuất sau cần chạy lại công cụ.

## Kết quả (audit `--kit`, trước → sau)

| File | Cùng chiều trước → sau | (sau: cùng vật liệu glow_*) | Tổng cặp trước → sau | Tam giác | KB | Xoá | Dời xa nhất | Cấu trúc |
|---|---|---|---|---|---|---|---|---|
| props/paradox_void.glb | 3162 → **522** | 522 | 3742 → 1102 | 134646 → 134646 | 3795 → 3795 (0.0 %) | 0 | 6.0 mm | giữ nguyên |
| props/hub_factory_gate.glb | 1067 → **38** | 30 | 2711 → 1388 | 21321 → 21150 | 465 → 464 (-0.1 %) | 171 | 13.4 mm | giữ nguyên |
| props/escher_stair.glb | 842 → **0** |  | 2932 → 1534 | 21458 → 21351 | 343 → 343 (-0.2 %) | 107 | 4.2 mm | giữ nguyên |
| props/babel.glb | 796 → **0** |  | 808 → 12 | 8148 → 7860 | 218 → 217 (-0.8 %) | 288 | 5.6 mm | giữ nguyên |
| study/study.glb | 775 → **0** |  | 2340 → 1273 | 74798 → 74612 | 1640 → 1640 (-0.0 %) | 186 | 8.5 mm | giữ nguyên |
| torus/torus_props.glb | 615 → **5** |  | 647 → 24 | 17158 → 17126 | 686 → 686 (-0.0 %) | 32 | 9.0 mm | giữ nguyên |
| props/tess_room.glb | 586 → **0** |  | 1178 → 592 | 110663 → 110531 | 3125 → 3125 (-0.0 %) | 132 | 6.0 mm | giữ nguyên |
| archive/archive.glb | 562 → **7** |  | 1678 → 864 | 13580 → 13551 | 1169 → 1169 (-0.0 %) | 29 | 10.8 mm | giữ nguyên |
| coast/coast_props.glb | 477 → **12** | 12 | 599 → 147 | 22540 → 22540 | 1065 → 1065 (-0.0 %) | 0 | 6.0 mm | giữ nguyên |
| props/prism_hall.glb | 475 → **10** | 10 | 2984 → 1199 | 21258 → 21186 | 508 → 508 (-0.1 %) | 72 | 6.5 mm | giữ nguyên |
| bazaar/bazaar_props.glb | 449 → **0** |  | 557 → 100 | 30624 → 30560 | 1843 → 1842 (-0.0 %) | 64 | 3.0 mm | giữ nguyên |
| boss/surveyor.glb | 372 → **0** |  | 402 → 70 | 5301 → 5297 | 219 → 219 (-0.0 %) | 4 | 6.0 mm | giữ nguyên |
| props/hub_gates.glb | 367 → **12** | 12 | 383 → 41 | 10984 → 10980 | 450 → 450 (-0.0 %) | 4 | 6.0 mm | giữ nguyên |
| props/chinese_room.glb | 356 → **0** |  | 1197 → 841 | 14512 → 14440 | 359 → 358 (-0.1 %) | 72 | 4.2 mm | giữ nguyên |
| props/monty.glb | 267 → **0** |  | 478 → 211 | 40964 → 40920 | 788 → 787 (-0.0 %) | 44 | 5.2 mm | giữ nguyên |
| props/orrery_room.glb | 248 → **0** |  | 1395 → 1131 | 35222 → 35201 | 544 → 544 (-0.0 %) | 21 | 6.5 mm | giữ nguyên |
| props/hotel.glb | 201 → **0** |  | 201 → 0 | 4560 → 4560 | 117 → 117 (0.0 %) | 0 | 4.5 mm | giữ nguyên |
| vault/vault_props.glb | 124 → **4** | 4 | 262 → 142 | 24350 → 24330 | 1073 → 1073 (-0.0 %) | 20 | 6.0 mm | giữ nguyên |
| props/kiosk.glb | 96 → **0** |  | 407 → 311 | 25603 → 25571 | 1030 → 1029 (-0.0 %) | 32 | 3.0 mm | giữ nguyên |
| props/penrose.glb | 90 → **0** |  | 90 → 0 | 612 → 556 | 35 → 35 (-0.9 %) | 56 | 18.0 mm | giữ nguyên |
| props/double_slit.glb | 64 → **0** |  | 120 → 56 | 2032 → 2004 | 73 → 72 (-0.2 %) | 28 | 6.1 mm | giữ nguyên |
| props/lissajous_harp.glb | 56 → **0** |  | 140 → 84 | 2644 → 2620 | 86 → 86 (-0.2 %) | 24 | 6.1 mm | giữ nguyên |
| props/paradox_props.glb | 44 → **0** |  | 148 → 138 | 19604 → 19604 | 572 → 572 (0.0 %) | 0 | 3.0 mm | giữ nguyên |
| props/maxwell.glb | 40 → **0** |  | 404 → 360 | 17580 → 17572 | 750 → 750 (-0.0 %) | 8 | 5.2 mm | giữ nguyên |
| archive/archive_x.glb | 39 → **0** |  | 389 → 344 | 1104 → 1066 | 101 → 101 (-0.2 %) | 38 | 0.0 mm | giữ nguyên |
| bazaar/bazaar_inst.glb | 28 → **0** |  | 30 → 2 | 1378 → 1370 | 47 → 47 (-0.1 %) | 8 | 3.0 mm | giữ nguyên |
| props/court_rail.glb | 26 → **0** |  | 284 → 260 | 3788 → 3788 | 85 → 85 (0.2 %) | 0 | 3.0 mm | giữ nguyên |
| props/hub_plaza.glb | 22 → **0** |  | 577 → 555 | 158446 → 158446 | 7504 → 7504 (0.0 %) | 0 | 6.0 mm | giữ nguyên |
| boss/ledger.glb | 17 → **0** |  | 492 → 475 | 10876 → 10876 | 422 → 422 (0.0 %) | 0 | 3.0 mm | giữ nguyên |
| monsters/rule_monsters.glb | 6 → **0** |  | 18 → 12 | 17604 → 17604 | 419 → 419 (0.0 %) | 0 | 3.0 mm | giữ nguyên |
| props/galton_board.glb | 4 → **0** |  | 110 → 106 | 3896 → 3896 | 172 → 172 (0.0 %) | 0 | 3.0 mm | giữ nguyên |
| props/cave.glb | 2 → **0** |  | 3 → 1 | 4798 → 4798 | 169 → 169 (0.0 %) | 0 | 3.9 mm | giữ nguyên |
| siren/vinyl_sun.glb | 2 → **0** |  | 50 → 48 | 2514 → 2514 | 72 → 72 (0.0 %) | 0 | 3.0 mm | giữ nguyên |
| siren/zone_kit.glb | 2 → **0** |  | 2 → 0 | 3744 → 3742 | 139 → 138 (-0.0 %) | 2 | 0.0 mm | giữ nguyên |

- "Dời xa nhất" là độ dời lớn nhất của một đỉnh. Phần lớn ≤ 6 mm. Một số chỗ lớn hơn vì xếp tầng 2–3 mức:
  `penrose` 18 mm (tượng nhiều mét), `hub_factory_gate` 13,4 mm, `archive` 10,8 mm.
- Kích thước file đổi trong khoảng −0,9 % … +0,2 %.

**Còn lại sau sửa (cùng chiều, không phải glow):**

| File | Còn | Lý do |
|---|---|---|
| `hub_factory_gate` | 8 | `hfg_static` / `hfg_shutter_m` tự gấp chồng trong cùng một mảng phẳng (cùng vật liệu `hfg_paint`), không tách bằng dời mảng được |
| `torus_props` | 5 | `tw_bellbox`: mặt `t_stone` và `t_stone_d` liền cạnh trong một mảng, chồng 1,6 mm |
| `archive` | 7 | xấp giấy dày 1,5 mm trên bàn / tủ (`m_desk`, `m_cabinet`): các tờ cách nhau < 2 mm theo thiết kế, quá mỏng để lùi |

### Lượt 2: GLB nhà máy (theo yêu cầu người điều phối)

`tests/world/factoryRender.test.ts` đối chiếu số tam giác từng họ với `models.json`. Vì vậy sau khi sửa GLB phải đồng bộ
lại manifest. Công cụ mới `scripts/factory-tris-sync.mjs [thư mục] [--check]`:

- đếm tam giác cây node `root` (trừ nhánh LOD1) và cây `lod1` của từng mẫu;
- vá đúng hai con số `tris.lod0` / `tris.lod1` tại chỗ, không serialize lại, nên giữ định dạng `json.dump` của Python;
- trên bản gốc chạy `--check` ra "khớp", tức cách đếm trùng với Blender.

Pipeline xuất đã gắn bước gỡ z-fighting, nên lần xuất sau không tái phát:

- `factory-models.py --export`: `export_glb` → `manifest` → `glb-zfight-fix` từng GLB → `factory-tris-sync` → (meshopt).
- `factory-props.py --export`: `export_props` → `merge_manifest` → fix → sync → (meshopt).
- `factory-life.py`, `factory-water.py`: fix trước meshopt. Hai file này không có mục trong manifest.

| File | Cùng chiều trước → sau | Tam giác | KB | Dời xa nhất |
|---|---|---|---|---|
| `factory/factory_props.glb` | 428 → **0** | 27508 → 27487 | 762 → 762 | 6,7 mm |
| `factory/factory_machines.glb` | 288 → **2** | 27794 → 27749 | 865 → 865 | 6,7 mm |
| `factory/factory_infra.glb` | 152 → **0** | 19898 → 19889 | 627 → 627 | 4,2 mm |
| `factory/factory_life.glb` | 4 → **0** | 2649 → 2649 | 82 → 82 | 3,0 mm |
| `factory/factory_water.glb` | 100 → **0** | 3896 → 3874 | 119 → 119 | 5,2 mm |

`models.json` có 15 mẫu đổi số tam giác (vd. `crateSrc` 1165 → 1161, `fuser` LOD1 350 → 334). Mọi mẫu vẫn dưới ngân sách.

Test hồi quy `tests/world/factoryZfight.test.ts` kiểm hai việc:
- manifest khớp GLB (`factory-tris-sync --check`);
- 5 GLB không còn quá 2 cặp cùng chiều, không tính glow.

Ảnh: `shots/zfight-factory-0.jpg` (trước | sau, màn nhà máy, góc mặc định).

**Không áp (cố ý):**

- `farm/farm_kit.glb`, `props/hub_farm_gate.glb`: agent farm đang làm.
- `mandel_portal`, `imp_cosmos`, `booth`: chỉ còn cặp cùng vật liệu glow, không đổi file.

### Lượt 3: sửa báo nhầm của audit

**Lỗi:** audit gom mặt phẳng theo khoảng cách tại gốc toạ độ, rồi coi hai mặt là trùng khi |d₁ − d₂| ≤ 2 mm.
Hai mặt lệch vài phần độ, nằm cách gốc 4–6 m, vẫn có thể có d gần nhau dù thực tế cách nhau nhiều cm.
Agent Nhà Vá Gió gặp đúng trường hợp này ở `fk_windhouse` của `farm_kit.glb`: các mặt bị báo trùng thật ra cách nhau ≥ 2,9 mm.

**Sửa:** sau khi cắt đa giác giao, đưa từng đỉnh về 3D trên mặt phẳng thứ nhất và đo khoảng cách thật tới mặt phẳng thứ hai.
Chỉ tính là trùng khi mọi đỉnh nằm trong `eps`. Cột Δ trong báo cáo giờ cũng là khoảng cách thật này.
`glb-zfight-fix.mjs` dùng cùng phép kiểm, nên không đi dời những mặt không thật sự chồng lên nhau.

Test hồi quy `tests/world/zfightAudit.test.ts` dựng GLB tổng hợp:
- hai mặt song song cách 1 mm vẫn bị bắt;
- hai mặt lệch 0,5°, cùng đi qua gần gốc, nằm ở x = 5–6 m (thực tế cách 4–5 cm) không còn bị báo.

**Chạy lại audit toàn bộ `public/world` (65 file), so với bản audit cũ:** không file nào tăng.
- Số cặp cùng chiều giảm ở `farm_kit` (13 → 12), `torus_props` (6 → 5), `imp_cosmos` (5 → 0).
- Tổng số cặp giảm ở `archive`, `coast_props`, `factory_props`, `hub_factory_gate`, `hub_farm_gate`, `hub_gates`,
  `prism_hall`, `tess_room` và `vinyl_sun` (48 → 0).
- `fk_windhouse` trong `farm_kit` hiện chỉ còn 1 cặp thật (Δ 0,0 mm, 0,001 m²). Phần còn lại của `farm_kit` là `fk_cottage` 6 cặp
  (Δ 1 mm) và `fk_lily` 5 cặp: việc của agent farm, file chỉ được đọc.

## Lớp phẳng trong code

Rà mesh phẳng (`plane/circle/ringGeometry`) và mọi phép cộng `± 0.00x` vào vị trí (ngoài `components/world/factory/*`,
`components/world/scene/farm/*`):

| Chỗ | Trạng thái |
|---|---|
| `scene/archive/ArchiveKeypad.tsx`: đèn LED nổi 2 mm trước tấm phím | **đã sửa**: thêm `polygonOffset` (−1 / −2) |
| `fx/StrikeFx.tsx`: vệt cháy chồng nhau 2 mm | đã có `polygonOffset`, giữ nguyên |
| `scene/ParadoxHall.tsx:405` (5 mm), `HubWater` (12 mm), `Hub.tsx` / `HubNight` / `CastAura` / `Choir` (≥ 20 mm) | ≥ 3 mm, giữ nguyên |
| `bazaar/BazaarScene.tsx` (vòng 0 trên nền −10 mm, chỉ khi thiếu GLB) · `siren/zones/ZoneWait.tsx` (ô phách là hộp xuyên sàn) | không đồng phẳng, giữ nguyên |

Không rà phần nhà máy / farm theo brief. Không thấy chỗ nào khác < 3 mm thiếu `polygonOffset`.

## Ảnh trong game (trước | sau, cùng góc, camera game thấp + xa, có hậu kỳ)

- `shots/zfight-paradox_void-{0,1}.jpg`: đứng trên đĩa sáng có rune ở vùng 3.
- `shots/zfight-hub_factory_gate-{0,1}.jpg`: Quảng trường, nhìn thẳng / xiên vào cổng Nhà máy.
- `shots/zfight-babel-{0,1}.jpg`, `shots/zfight-study-{0,1}.jpg`, `shots/zfight-torus_props-{0,1}.jpg`: tại chỗ xuất hiện.

Ảnh tĩnh xác nhận **không vỡ hình**: không thủng mặt, không lệch khối, màu / bóng nướng giữ nguyên.

Ảnh tĩnh **không chứng minh được hết nhấp nháy**, vì z-fight lộ khi camera chuyển động. Điều đó dựa vào audit ở bảng trên.

`escher_stair` **chưa chụp được trong game**: cầu thang nằm trong không gian phòng Tess, phải đi qua cửa mới vào được.
Đã thử camera tự dựng nhưng ra ảnh đen / sai chỗ. Chỉ kiểm bằng audit (842 → 0) và chữ ký cấu trúc.

## Asset cần tải lên CDN (34 file, hash `?v=` do người điều phối cập nhật)

- `public/world/archive/archive.glb`
- `public/world/archive/archive_x.glb`
- `public/world/bazaar/bazaar_inst.glb`
- `public/world/bazaar/bazaar_props.glb`
- `public/world/boss/ledger.glb`
- `public/world/boss/surveyor.glb`
- `public/world/coast/coast_props.glb`
- `public/world/monsters/rule_monsters.glb`
- `public/world/props/babel.glb`
- `public/world/props/cave.glb`
- `public/world/props/chinese_room.glb`
- `public/world/props/court_rail.glb`
- `public/world/props/double_slit.glb`
- `public/world/props/escher_stair.glb`
- `public/world/props/galton_board.glb`
- `public/world/props/hotel.glb`
- `public/world/props/hub_factory_gate.glb`
- `public/world/props/hub_gates.glb`
- `public/world/props/hub_plaza.glb`
- `public/world/props/kiosk.glb`
- `public/world/props/lissajous_harp.glb`
- `public/world/props/maxwell.glb`
- `public/world/props/monty.glb`
- `public/world/props/orrery_room.glb`
- `public/world/props/paradox_props.glb`
- `public/world/props/paradox_void.glb`
- `public/world/props/penrose.glb`
- `public/world/props/prism_hall.glb`
- `public/world/props/tess_room.glb`
- `public/world/siren/vinyl_sun.glb`
- `public/world/siren/zone_kit.glb`
- `public/world/study/study.glb`
- `public/world/torus/torus_props.glb`
- `public/world/vault/vault_props.glb`

**Lượt 2, thêm 6 file:**

- `public/world/factory/factory_props.glb`
- `public/world/factory/factory_machines.glb`
- `public/world/factory/factory_infra.glb`
- `public/world/factory/factory_life.glb`
- `public/world/factory/factory_water.glb`
- `public/world/factory/models.json` (đi kèm GLB)

## Lượt 4 — Cổng Mây (1/12/2026)
- `props/hub_farm_gate.glb`: 63 → 2 cặp cùng chiều (145 → 84 tổng), `glb-zfight-fix.mjs` rồi `glb-meshopt.mjs --lit`; 8 950 tam giác, 0 xoá, đỉnh dời xa nhất 6 mm; 252 188 → 252 196 byte.
- Còn 2 cặp tự chồng trong cùng một mảng của guồng (`hfm_wheel_m`), cần sửa ở nguồn `scripts/hub-farm-gate.py` khi có server 99 (texture nguồn ở đó).
- Test `hubFarmGate` + `farm*`: 48/48. Chưa chụp ảnh trong game.
- `farm/farm_kit.glb` còn 11 cặp cùng chiều (nhà chắp vá, lá súng); thử công cụ chỉ còn 5 và xoá 1 tam giác → không áp để khỏi lệch `farm_kit.json`; để lần dựng lại bằng `farm-kit.py`.

## Lượt 5 — `farm_kit.glb` về 0 (1/12/2026)
- 11 → **0** cặp cùng chiều, sửa ở nguồn `scripts/farm-kit.py` (không dùng `glb-zfight-fix.mjs` để `farm_kit.json` luôn khớp): `fk_cottage` — đáy vách vữa / đai gỗ cắm sâu vào nền đá ở hai độ sâu khác nhau (trước đây ba mặt đáy hướng xuống nằm trong 5 mm, `zfight_clean` đẩy 4 mm còn Δ 1 mm); `fk_lily` — ba lá nổi ba độ cao cách 7 mm. Dựng lại bằng `blender -b` + `glb-meshopt.mjs --lit`.
- 10 model cộng đồng mới thêm vào kit cũng 0 cặp (ván cầu tàu bỏ xoay lệch, chân cột buộc thuyền cắm xuống dầm).
- Test hồi quy `tests/world/farmZfight.test.ts`.
- Ảnh trong game: `shots/zfight-farm-gate-{low,far,near}.jpg` (Cổng Mây sau lượt 4: không vỡ hình ở góc thấp / xa / cận), `shots/zfight-farm-{morning,golden,night}.jpg` (làng sau khi dựng lại kit).
