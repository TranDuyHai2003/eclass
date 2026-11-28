# Độ mượt (thời gian khung) mọi cảnh — đo trên GPU thật

Ngày 29/11/2026. Máy đích: i5-1135G7 + Iris Xe, Chrome 158 headless với `--use-angle=d3d11 --enable-gpu` (đã xác nhận `ANGLE (Intel, Intel(R) Iris(R) Xe Graphics … Direct3D11)`), dev server `localhost:3123`, `/world/preview`, mức **Vừa**, cửa sổ 1366×768.

## Kết luận trước

**Nguồn khựng lớn nhất không nằm ở CPU mỗi khung mà ở biên dịch shader ĐỒNG BỘ.** Khi bộ đệm shader của trình duyệt còn trống (lần đầu vào game, hoặc sau mỗi lần deploy đổi shader), Iris Xe/D3D11 mất 0,1–0,9 s cho mỗi chương trình. Trước đây đường "biên dịch trước" (`PrewarmShaders`) dịch **sai biến thể**, nên biến thể thật vẫn phải dịch đồng bộ ngay lúc vẽ:

- Hub mất 16 s biên dịch đồng bộ khi vào, khung dài nhất 6,2 s.
- Siren mất 30,7 s, khung dài nhất 10,4 s.
- Impossible mất 4,8 s **sau khi** màn chờ đã tắt, khung dài nhất 11 s.
- Lia máy quay lần đầu ở Hub dịch thêm 15 chương trình và khựng 0,8 s.

Sau khi sửa (bảng dưới), biên dịch đồng bộ lúc chuyển cảnh giảm 3–90 lần: Siren 30,7 s → 1,8 s, Hub 16 s → 2 s. Khung dài nhất lúc chuyển cảnh giảm từ 3–15 s xuống còn 0,4–1,4 s (trừ Thư khố và Bờ Sóng). Không cảnh nào còn biên dịch đồng bộ đáng kể sau khi màn chờ tắt. NPC VRM tải muộn từng gây khựng 4–8 s, giờ còn ~0,1 s nhờ #7 + #7b.

## Cách đo

- **Script CDP riêng**: `h2.mjs`, nằm trong thư mục scratch, không commit. Mỗi lượt chạy dùng một hồ sơ Chrome mới, tức bộ đệm shader lạnh, giống người chơi lần đầu.
- **Ghi từ lúc trang mở** (`addScriptToEvaluateOnNewDocument`):
  - khoảng cách giữa hai khung rAF;
  - thời gian chặn của **mỗi** lần `getProgramInfoLog`. Đây là điểm three chờ shader dịch xong trong `WebGLProgram.onFirstUse`, nên tổng thời gian chặn = tổng "biên dịch đồng bộ".
- **Mỗi cảnh**:
  1. `__go(cảnh)`, chờ đường hầm và màn chờ tắt.
  2. Ghi tiếp 8 s.
  3. `__perf(4000)` khi đứng yên (sau `applyPreset("medium")` và `setPixelRatio(1)`).
  4. `__perf(5000)` khi lia máy quay ±1,6 rad, đếm chương trình mới và biên dịch đồng bộ trong lúc lia.
- **Rò rỉ**: đi Hub ↔ Valley 3 vòng, GC rồi đếm geometry/texture. Sau đó lia 30 s và đo heap tăng sau GC.
- **Nhiễu lớn**: máy chạy 100% CPU vì nhiều agent cùng lúc. fps, cpuMs, gpuMs dao động ±30–50% giữa các lần chạy. Vì vậy kết luận dựa trên **số đếm**: ms biên dịch đồng bộ, số chương trình mới, calls, tris, renders.
- **Trang sập ngẫu nhiên**: renderer đôi khi sập sau 5–8 cảnh liên tiếp trong bản dev, heap 450–540 MB. Việc này xảy ra cả **trước** khi sửa (Siren ở lượt "trước" đầu tiên). Script tự tải lại trang và đo tiếp. Cảnh nào bị đo lại sau sự cố thì có ghi chú.
- **Không đo bản production**: theo yêu cầu, không chạy `next build`. `/world/preview` cũng chỉ có trong bản dev.

## Trước / sau: chuyển cảnh và khựng (bộ đệm shader lạnh)

| Cảnh | Biên dịch đồng bộ lúc chuyển cảnh (ms) | Khung dài nhất lúc chuyển (ms) | Biên dịch đồng bộ SAU khi hiện cảnh (ms) | Khung dài nhất 8 s đầu sau khi hiện (ms) | Lia máy quay: chương trình mới / khung dài nhất (ms) |
|---|---|---|---|---|---|
| hub | 15990 → **1960** | 6234 → **1384** | 0 → **0** | 450 → **67** | 15/800 → **0/100** |
| valley | 5252 → **658** | 5350 → **866** | 11 → **17** | 83 → **133** | 0/34 → **0/34** |
| expanse | 2270 → **458** | 1433 → **417** | 17 → **35** | 83 → **267** | -54/333 → **1/50** |
| impossible | 691 → **1052** | 700 → **850** | 4840 → **0** | 11067 → **250** | 10/1083 → **-6/467** |
| siren | 30732 → **1761** | 10384 → **1300** | 0 → **98** | 50 → **100** | 10/450 → **9/483** |
| babel | 6685 → **658** | 7017 → **667** | 0 → **0** | 50 → **50** | 0/133 → **0/50** |
| paradox | 10950 → **1343** | 7400 → **949** | 0 → **0** | 217 → **34** | 6/367 → **0/34** |
| study | 5483 → **1404** | 5650 → **917** | 0 → **0** | 233 → **84** | -191/200 → **0/83** |
| vault | 6031 → **64** | 6317 → **583** | 0 → **0** | 50 → **83** | 0/83 → **0/67** |
| torus | 3605 → **111** | 3717 → **767** | 0 → **0** | 183 → **66** | 1/217 → **0/167** |
| bazaar | 2620 → **112** | 2800 → **450** | 4697 → **0** | 4467 → **117** | 6/2950 → **0/34** |
| coast | 5997 → **457** | 6050 → **2683** | 140 → **0** | 183 → **50** | 17/467 → **0/34** |
| archive | 13150 → **4738** | 15667 → **6234** | 0 → **0** | 867 → **150** | 0/35 → **0/67** |

"Trước" là HEAD, chỉ thêm sửa ParadoxHall (#9). "Sau" là toàn bộ thay đổi trong tài liệu này (lượt đo cuối `after7`, 20:38–20:45). Hai lượt "trước": Hub → Impossible, rồi Siren → Thư khố; lượt đầu bị treo ở Siren.

- "Biên dịch đồng bộ lúc chuyển cảnh" gồm cả `EffectMaterial` của chuỗi hậu kỳ (0,3–1,4 s mỗi cảnh, xem "Còn lại"). Thời gian này nằm sau màn chờ / đường hầm nhưng vẫn làm hoạt ảnh của chúng đứng hình.
- Hub là cảnh đầu tiên, nên số liệu tính cả lúc tải trang.
- Số âm ở cột "chương trình mới" là chương trình bị giải phóng trong lúc đo.
- Thư khố vẫn còn 4,7 s: cảnh này dùng chuỗi hậu kỳ riêng (`ArchivePost`: N8AO + AgX), và agent Archive đang đổi cảnh liên tục.

## Trước / sau: tải duy trì (mức Vừa, DPR 1)

| Cảnh | fps đứng yên | cpuMs / cpuP95 đứng yên | fps lia | cpuMs / cpuP95 lia | gapP95 lia | gpuMs | calls | tris | renders |
|---|---|---|---|---|---|---|---|---|---|
| hub | 26.6 → **32.5** | 33.1/38.8 → **20/26** | 20.7 → **31.5** | 25/102.4 → **19.9/27.9** | 111.9 → **47.9** | 18.34 → **20.15** | 239 → **248** | 797001 → **806200** | 24.19 |
| valley | 52 → **39.3** | 16.4/20.5 → **12.1/15.5** | 45.2 → **40** | 18.3/22.3 → **12.9/16.1** | 26 → **30.3** | 13.08 → **13.92** | 87 → **76** | 131815 → **229321** | 20 |
| expanse | 40 → **43.7** | 22.9/26.2 → **19.3/24.5** | 20.7 → **42.6** | 19.3/28.9 → **18.4/24.3** | 43.4 → **36.6** | 14.71 → **14.8** | 144 → **159** | 210638 → **222603** | 20 |
| impossible | 8.9 → **16.1** | 43.9/193.7 → **49.8/99.8** | 6.6 → **22.7** | 56.7/684.1 → **31/50.5** | 696.6 → **80.3** | 20.4 → **12.83** | 434 → **297** | 501105 → **460045** | 9.74 |
| siren | 33.5 → **28.9** | 20.2/24.9 → **24.3/29.7** | 20.8 → **15.9** | 20.5/95 → **25.4/256.3** | 250.3 → **301.6** | 14.58 → **15.09** | 118 → **119** | 148507 → **147663** | 20 |
| babel | 44.7 → **50.9** | 20.3/25.8 → **16.9/23** | 42 → **56.4** | 19.5/25 → **13.6/21** | 32.6 → **23.6** | 14.47 → **14.13** | 115 → **117** | 440240 → **442791** | 20 |
| paradox | 30.1 → **39.8** | 22.9/28.7 → **17.2/20.7** | 26.3 → **39.6** | 24.2/33.9 → **17.2/21.8** | 47.2 → **29.8** | 18.07 → **15.85** | 223 → **221** | 208574 → **202622** | 20 |
| study | 0.5 → **57.8** | 16.5/16.5 → **10.3/16.6** | 41.7 → **57** | 17.4/21.2 → **9.8/13.7** | 47.6 → **19.1** | 11 → **6.8** | 101 → **102** | 134325 → **134327** | 20 |
| vault | 39.5 → **58** | 18/23 → **10/16.1** | 40.3 → **58.6** | 17.4/21.2 → **10.2/14.6** | 45.7 → **26.8** | 14.27 → **10.67** | 71 → **73** | 111459 → **111466** | 20 |
| torus | 28.7 → **40.6** | 23.4/30 → **16.5/23.6** | 22.5 → **39.7** | 24.3/32.4 → **17.6/25.7** | 100.1 → **44.7** | 17.03 → **11.38** | 145 → **153** | 493189 → **565202** | 20 |
| bazaar | 13.9 → **38.8** | 46/73.9 → **21.3/29.6** | 19.6 → **42.1** | 16.2/26.3 → **19.3/27.5** | 31.9 → **32.2** | 6.73 → **13.72** | 110 → **149** | 200230 → **214941** | 20 |
| coast | 38.4 → **41.3** | 20/23.2 → **19.3/24.2** | 35.7 → **41.1** | 19.9/23.8 → **18.9/23.5** | 38.7 → **33.7** | 14.59 → **14.96** | 90 → **93** | 258737 → **332338** | 20 |
| archive | 37.9 → **35.4** | 22.2/28.2 → **14.5/20.8** | 39.3 → **41.3** | 22.7/29 → **10.8/18.8** | 32.2 → **47.8** | 19.34 → **8.09** | 83 → **84** | 144041 → **144045** | 12 |

**Các số fps / cpuMs / gpuMs ở bảng này nhiễu ±30–50%** vì máy chạy 100% CPU do nhiều agent cùng lúc. Chỉ nên đọc các chênh lệch có số đếm đi kèm:
- Impossible: khi lia máy quay, cpuP95 giảm 684 → 50 ms và gapP95 697 → 80 ms, vì hết biên dịch đồng bộ sau màn chờ.
- Study: lúc đứng yên, fps 0,5 → 58, vì NPC VRM hết khựng 8 s.
- Chợ: lúc đứng yên, fps 13,9 → 38,8; khi lia, khung dài nhất 2,95 s → 34 ms.
- Hub: khi lia, cpuP95 102 → 28 ms; trước đây có 15 chương trình mới.
- Calls / tris / renders gần như không đổi. Valley, Bờ Sóng, Xuyến có tris tăng do agent beauty thêm chi tiết trong lúc đo, không phải do các sửa ở đây.

**Siren khi lia máy quay**: cpuP95 256 ms, gapP95 302 ms, trong khi biên dịch đồng bộ chỉ 103 ms. Đây là khựng định kỳ khác (GC hoặc cổng/khu vực), cần agent Siren lấy hồ sơ CPU.

**Rò rỉ khi đi Hub ↔ Valley** (sau GC, mỗi vòng):
- Trước: +5 geometry, +3 texture. Sau: **+12 geometry**, +3 texture.
- Heap ổn định: +0,4–0,5 MB sau 30 s lia máy quay.
- Tổng geometry trên GPU sau khi đi hết 13 cảnh: 236 (trước, 9 cảnh) → 1540 (sau). Lý do là `warmDraw` đẩy lên GPU **mọi** lưới, kể cả lưới ẩn và lưới GLB mà drei giữ trong cache. Trước đây chỉ lưới từng lọt vào khung mới được đẩy lên.
- Phần tăng thêm mỗi vòng cho thấy **mỗi lần gắn Hub/Valley lại tạo geometry mới mà không dispose**. Lỗi rò này có từ trước, nhưng giờ nó chiếm cả bộ nhớ GPU vì lưới được vẽ khởi động. Cần truy tiếp (xem "Còn lại").

## Đã sửa

| # | Vấn đề (bằng chứng) | Sửa | File |
|---|---|---|---|
| 1 | **Biên dịch trước sai biến thể.** `PrewarmShaders` gọi `compileAsync` khi chưa gắn render target, nên three chọn biến thể ghi thẳng ra canvas (sRGB). Cảnh thật vẽ qua EffectComposer vào RT HalfFloat, dùng biến thể tuyến tính. Ở Hub có 88 chương trình sRGB, nhưng chỉ `EffectMaterial` cuối chuỗi cần biến thể này. Biến thể thật vẫn dịch đồng bộ ở khung đầu tiên. | `fx/warmCompile.compileForComposer`: gắn tạm RT 1×1 HalfFloat trong phần đồng bộ của `compileAsync`. Sau sửa, Hub còn 131 chương trình tuyến tính và 1 sRGB. | `fx/warmCompile.ts` (mới), `fx/PrewarmShaders.tsx` |
| 2 | **Vẽ khi shader chưa xong thì chặn luồng chính.** `onFirstUse` → `getProgramInfoLog` chờ trình điều khiển. Valley có một khung 11,5 s ngay trong đường hầm, khiến đường hầm và màn chờ đứng hình. | Ẩn gốc cảnh (`scene.visible = false`) tới khi biên dịch xong và texture đã lên GPU. Màn chờ vốn đợi cờ `prewarm.done`, còn có chốt an toàn 20 s. | `fx/PrewarmShaders.tsx` |
| 3 | **Biên dịch quá sớm.** Biên dịch ngay trong layout effect thì sương mù và đèn mà cảnh gắn trong `useEffect` chưa có, nên biến thể sai và Valley/Hub vẫn dịch lại đồng bộ. Bật tạm nhánh ẩn cũng làm đếm thừa đèn ẩn. | Đợi 2 khung rồi mới biên dịch. Bỏ việc bật tạm nhánh ẩn, vì `compile()` của three r187 vẫn duyệt mọi vật liệu kể cả vật ẩn. | `fx/PrewarmShaders.tsx` |
| 4 | **Texture của vật đang hiện dồn vào khung đầu.** Trước đây chỉ đẩy texture nhánh ẩn, cố định 3 cái mỗi khung. | Đẩy **mọi** texture của cảnh, theo ngân sách 6 ms mỗi khung (`perfGate.drainWithin`, có test). | `lib/world/perfGate.ts`, `fx/warmCompile.ts` |
| 5 | **Lần vẽ đầu của mỗi vật vẫn tốn**, dù chương trình đã dịch: tải buffer hình học, và D3D11 dựng shader theo bố cục đỉnh thật. Ở Chợ, lia máy quay lần đầu khựng 1,1 s. | `warmDraw`: vẽ khởi động mọi vật một lần vào RT 1×1, chia lô theo ngân sách 8 ms mỗi khung. Dùng layer tạm 31, tắt cắt frustum, bật tạm nhánh ẩn không chứa đèn. Bỏ qua vật có `onBeforeRender` riêng (gương, cổng) và không vẽ lại shadow map. | `fx/warmCompile.ts`, `fx/PrewarmShaders.tsx` |
| 6 | **Impossible chặn trong layout effect.** `gl.compile` + `gl.render` đồng bộ (tắt culling) chặn tới khi **mọi** shader dịch xong: 4,8 s sau màn chờ, khung dài nhất 11 s. | Bỏ khối này: PrewarmShaders đã làm việc tương đương (biên dịch song song + `warmDraw` gồm cả nhánh phòng đang ẩn). | `scene/Impossible.tsx` (chỉ phần khởi động) |
| 7 | **VRM tải sau màn chờ** (NPC, người chơi khác) dịch MToon đồng bộ khi xuất hiện. Study/Hub mất ~8 s đứng hình, mỗi chương trình 0,3–0,9 s. | `Avatar`: sau khi tải xong, `warmObject` biên dịch song song với đèn của cảnh, đẩy texture, rồi mới gắn. Trong lúc đó vẫn hiện hình chibi. | `player/Avatar.tsx`, `fx/warmCompile.ts` |
| 7b | **Khựng ở lần vẽ đầu của VRM vẫn còn sau #7**: 0,1–0,4 s mỗi chương trình, ~3,9 s cho 56 chương trình khi vào Hub. Chỉ số xương `skinIndex` là Uint16, nhưng ANGLE/D3D11 chỉ biên dịch sẵn shader đỉnh cho thuộc tính float, nên lúc vẽ lần đầu trình điều khiển phải dựng **thêm** một shader cho mỗi chương trình, chặn luồng. | Lúc nạp VRM, đổi `skinIndex` sang Float32. Chỉ số nguyên nên giá trị giữ chính xác tuyệt đối; tốn thêm ~0,2–0,4 MB mỗi VRM. **Đo khi vào Hub: VRM chặn đồng bộ 3,9 s (56 lần) → 0,10 s (4 lần).** Lia máy quay ở Chợ: 2,8 s → 0,07 s. Study sau màn chờ: 4,0 s → 0. | `player/Avatar.tsx` |
| 8 | **Đường hầm lỗ sâu** gọi `getAttribLocation` ngay sau `linkProgram`, chặn ~200 ms đúng lúc bước vào cổng. Mỗi chuyến đi tạo thêm một ngữ cảnh WebGL không giải phóng. Chrome giới hạn ~16 ngữ cảnh; khi vượt, nó làm mất ngữ cảnh **cũ nhất**, tức canvas thế giới 3D. | Chờ `COMPLETION_STATUS_KHR` (tối đa 0,5 s) rồi mới thiết lập. `WEBGL_lose_context().loseContext()` khi đóng. | `ui/WormholeTravel.tsx` |
| 9 | **Paradox: lịch ngày sinh dựng lại mỗi khung.** Mỗi khung dựng 365 ma trận + màu, phân tích chuỗi màu 365 lần, tạo 365 `Vector3`, rồi upload. Dữ liệu chỉ đổi ~6 lần/giây. | Chỉ dựng lại khi (lớp, số người) đổi. Màu và trục quay tạo sẵn. Hình giữ nguyên. | `scene/ParadoxHall.tsx` |

## Mức Vừa mới và mặc định lần đầu (kiểm tra theo yêu cầu điều phối)

Agent QoL vừa thêm `lib/world/gfxPresets.ts`, `prefs.ts` và `ui/Settings.tsx`. Kết quả đo cùng phiên trình duyệt, hồ sơ trống:

| | Cũ (HEAD) | Mới |
|---|---|---|
| Mặc định lần đầu, laptop (localStorage trống) | preset `medium`, bậc `mid` | preset `medium`, bậc `mid` (đo: `{"preset":"medium","scale":0.9,"dprCap":0,"msaa":false,"aa":true,"ao":false,"shadows":false,"reflections":false,"bloom":true,"vfx":1,"quality":"mid"}`) |
| Mức Vừa: các cờ | scale 0,9 · SMAA · bloom · hạt phim · vfx 1 · không AO / bóng / phản chiếu / DOF / tia | **giống hệt**. Mục mới: `msaa:false`, `dprCap:0` (theo bậc), `ink:true` (cũ luôn bật), `tone:neutral`, `view:0` (theo bậc → Ink far 75 như cũ) |
| DPR thực khi chạy ở mức Vừa | `renderDpr(1, [1.25,1.75], 0.9, drs)` = 0,9 × drs | đo: 0,9 khi drs = 1, xuống 0,585–0,855 khi độ phân giải động hạ. Vẫn cùng công thức |
| MSAA | không (`multisampling={0}`) | không (`msaa:false` → 0) |
| Lượt hậu kỳ (`renders`/khung) | Hub 24,8 · cảnh khác 20 | Hub 23,9–25 · cảnh khác 20 (Archive 11–12, chuỗi riêng) |
| Lệnh vẽ (`calls`) mức Vừa | Hub 259 | Hub 258–260 |
| Điện thoại (pointer: coarse) | preset **`medium`** (lỗi cũ: `initial()` đọc `useWorld.quality` lúc nạp module, khi đó luôn là `mid`) + bậc `low` | preset **`low`** (scale 0,75, vfx 0) + bậc `low` → **nhẹ hơn** cũ |

**Kết luận: mức Vừa mới không nặng hơn cũ.** Cờ, DPR, MSAA, số lượt hậu kỳ và số lệnh vẽ đều như cũ. Mặc định lần đầu trên laptop giữ nguyên, trên điện thoại nhẹ hơn. Con số 17,8 FPS mà agent QoL đo là do nhiễu: trong cùng đợt, Hub ở mức Vừa đo được 12,8–37,6 FPS tuỳ thời điểm, cùng cấu hình. Ngoài ra lần chạy đầu bị khựng biên dịch (xem bảng trên). **Không sửa bảng preset.**

Lưu ý cho agent QoL: sửa lỗi "chọn Cao, tải lại thành Vừa" khiến người đã chọn **Cao** giờ thật sự chạy bậc `high`. Ở bậc này DPR nằm trong khoảng [1,5; 2] và có siêu lấy mẫu, nên trên laptop màn DPR 1 sẽ vẽ 1,5×, tức **2,25× số điểm ảnh**. Trên Iris Xe, mức này nặng hơn hẳn so với trước (trước đây Cao bị lỗi nên chạy bậc `mid`). Nếu muốn Cao dùng được trên máy tích hợp, nên cho Cao `dprCap: 1` khi `devicePixelRatio ≤ 1`, hoặc bỏ siêu lấy mẫu ở mức Cao và chỉ giữ cho Siêu / Đỉnh cao.

## Còn lại / đề xuất cho agent khác (không sửa vì không thuộc phạm vi)

- **Cùng nguyên nhân với #7b cho lưới khác**: thuộc tính đỉnh số nguyên hoặc lượng tử hoá (`KHR_mesh_quantization`, màu đỉnh Uint8 normalized…) cũng buộc D3D11 dựng thêm shader ở lần vẽ đầu. `warmDraw` đã dời việc này vào lúc màn chờ còn che cho mọi vật có sẵn trong cảnh. Vật gắn muộn thì vẫn khựng; xem mục Thư khố và quái bên dưới.
- **Mỗi VRM vẫn có 15–20 chương trình MToon**: mặt có ~8 vật liệu riêng, mỗi cái thêm một bản viền. Nếu cần giảm thời gian tải lần đầu, có hai cách: gộp vật liệu MToon giống nhau, hoặc tắt viền MToon của NPC và dùng viền mực Ink (có đổi hình).
- **`EffectMaterial` của chuỗi hậu kỳ** dịch lại đồng bộ mỗi lần đổi cảnh, mất 0,3–1,3 s, vì mỗi cảnh có tổ hợp hiệu ứng khác nhau (Ink tone/dedither, HubAtmos, SceneAtmos…). Việc này xảy ra khi màn chờ đang che, nhưng làm hoạt ảnh màn chờ đứng 1 s. Đề xuất cho người giữ chuỗi hậu kỳ (`WorldClient.tsx`, agent QoL / beauty): đưa tham số khác nhau giữa các cảnh thành **uniform** thay vì define hoặc bật/tắt effect, để mọi cảnh dùng chung một chương trình.
- **Thư khố (agent Archive)**: lần đo cuối, lia máy quay ~10 s sau khi vào cảnh dịch đồng bộ **25 chương trình mới (9,9 s, một khung 10 s)**. Đây là nội dung gắn muộn, không có lúc PrewarmShaders chạy (có thể là Người thủ thư hoặc trang Hồi âm). Cách sửa: trước khi gắn, gọi `warmObject(gl, obj, camera, scene)` trong `fx/warmCompile.ts` (biên dịch song song + đẩy texture). Hoặc gắn sẵn ở trạng thái ẩn ngay từ đầu, vì PrewarmShaders và `warmDraw` lo cả nhánh ẩn.
- **Siren / quái (combat)**: `slime_body`, `wisp_body` và các quái sinh giữa trận cũng là nội dung gắn muộn (2–6 chương trình). Có thể dùng cùng cách `warmObject`, hoặc tạo sẵn mẫu quái ẩn trong cảnh.
- **Hub ↔ Valley vẫn rò geometry / texture mỗi vòng**: trước +5 geometry / +3 texture; sau +12 geometry / +3 texture, vì `warmDraw` đẩy lên GPU cả các lưới được tạo mới mỗi lần gắn cảnh mà không dispose. Heap ổn định: +0,2–0,5 MB sau 30 s, không thấy rò JS. Cần truy tiếp trong `HubWater` / `GatePortals` / `CosmicBeast` (đã ghi ở `CODEX_PERF_REVIEW_RESPONSE.md`).
- **Tải duy trì nặng nhất** là Impossible (calls ~500, cpuMs 28–57), Hub (calls ~260, tris 0,9 M) và Chợ (calls 270, cpuMs 38–46). Những số này dao động theo nhiễu máy. Lần sau cần đo riêng hồ sơ CPU từng cảnh khi máy rảnh.
- Các mục hoãn từ lần trước (Lensing 24 mẫu, Ink/InkMask ở mức thấp, sky/fractal Impossible, shadow 2048²) chưa đo lại vì máy đang nghẽn CPU. Riêng shadow 2048² chỉ có ở mức Siêu.

## Rủi ro

- **Ẩn gốc cảnh tới khi shader xong**: nếu màn chờ quyết định không hiện (cảnh đã sẵn trong bộ nhớ đệm), người chơi thấy nền trời trống vài khung trong lúc biên dịch. Thực tế màn chờ chỉ coi là "sẵn sàng" khi `prewarm.done`, nên vẫn được che. Chốt an toàn: tự hiện sau 20 s.
- **`warmDraw` bật tạm nhánh ẩn** (không chứa đèn) trong lúc vẽ khởi động rồi trả lại ngay trong cùng lời gọi đồng bộ. Component nào đọc `visible` ngay trong `onBeforeRender` của vật khác có thể thấy giá trị tạm; hiện chưa thấy chỗ nào như vậy.
- **NPC VRM hiện muộn hơn** khoảng thời gian biên dịch + đẩy texture (bộ đệm lạnh ~0,5–1 s, bộ đệm ấm ~0). Trong lúc đó vẫn hiện chibi.


---

# Đợt 2 (29/11/2026, trước khi push): rò bộ nhớ GPU, mức Cao, quái gắn muộn, chuỗi hậu kỳ

Đo trên cùng máy, chạy cùng cách với đợt 1: Chrome headless với `--use-angle=d3d11 --enable-gpu`, mỗi lượt một hồ sơ mới (bộ đệm shader lạnh), trang `/world/preview`, mức Vừa. Hai script đo nằm trong scratchpad, không commit:
- `leak.mjs`: vá `EventDispatcher.addEventListener` để ghi lại MỌI geometry / texture / render target mà three đẩy lên GPU. Vá thêm `BufferGeometry.setAttribute` để lấy ngăn xếp lúc tạo. Sau mỗi vòng, script gọi GC rồi liệt kê các vật **bị thu gom rác mà chưa dispose**: đó là chỗ rò, kèm tên component.
- `post.mjs`: vá `linkProgram` để lấy `SHADER_NAME`, rồi cộng thời gian chờ biên dịch đồng bộ (`getProgramInfoLog`) theo tên chương trình, cho từng lần đổi cảnh.

## 1. Rò bộ nhớ GPU

**Đây là rò thật, không chỉ là bộ đếm lệch.**
- three r187 có `FinalizationRegistry` cho geometry nhưng **không** trừ `info.memory.geometries` khi vật bị thu gom.
- `WebGLBindingStates` giữ VAO và tham chiếu tới thuộc tính, theo `geometry.id`. Vì vậy bộ đệm đỉnh của một geometry đã bị thu gom mà chưa dispose vẫn nằm trên GPU.

**Nguồn rò tìm được** (mỗi lần gắn cảnh; ngăn xếp lấy từ `leak.mjs`):

| Cảnh | Nguồn | Sửa |
|---|---|---|
| Hub | `VoidEnvironment`: `pm.fromCubemap(...).texture` chỉ dispose texture. **Render target PMREM** (khung + bộ đệm) không được dispose | Giữ RT, dispose RT (`scene/VoidHybrid.tsx`) |
| Hub | `RippleSim` / `FoamSim` (`HubWater`): lưới phủ màn `PlaneGeometry(2,2)` không được dispose | Dispose trong `dispose()` (`fx/water.ts`) |
| Hub | `useFxKit()` (CombatFx, DropsView, OrbitersView, Bursts): mỗi lần gắn clone lại 10 lưới GLB | Hình học dùng chung cả module, theo GLB (`fx/FxKit.ts`) |
| Valley | `Sky`: ảnh panorama 2048×1024; khi gỡ chỉ dispose vật liệu | Dispose cả `pano.map` (`scene/Environment.tsx`) |
| Valley | Ống đồ thị `TubeGeometry` (useMemo), rò cả khi đổi hàm | Dispose khi đổi / gỡ (`scene/Valley.tsx`) |
| Mọi chỗ có viền | `<Outlines>` của drei 10.7 tạo bản sao hình "nếp gấp" (`toCreasedNormals`) và vật liệu riêng. Hàm dọn của drei đọc `ref.current` lúc React đã gỡ ref, nên không dọn được gì | `fx/Outlines.tsx` bọc drei và tự dọn khi gỡ; đổi import ở Avatar, Architecture, Environment, Impossible, MathCreatures, Valley |
| Siren | `Telegraphs`: `lineGeo` không được dispose | Thêm vào danh sách dispose (`scene/Siren.tsx`) |
| Expanse, Impossible, Vault | `Wonders` (Tesseract, KleinBottle, Lorenz), `CosmosLab` (Lorenz / Hopf / Knot), `HilbertHotel.clampSeam`, `PlatoCave.useCarried`, `MontyStage`, cột của `Threshold`, texture `tex_impossible_f` | Bộ dọn theo cảnh bên dưới xử lý hết; không sửa từng file |

**Bộ dọn GPU theo cảnh** (`lib/world/gpuSweep.ts`, nối vào `fx/PrewarmShaders.tsx`):
1. Ngay khi store đổi `scene`, cây cảnh cũ vẫn còn nguyên. Bộ dọn ghi lại mọi geometry / texture mà cây đó dùng.
2. Khi cảnh mới đã hiện được 1,5 s, dispose những thứ của cảnh cũ mà cảnh mới không dùng. Chờ 1,5 s để vật gắn muộn của cảnh mới kịp vào cây (ví dụ VRM người chơi trong cache đang chạy `warmObject`).
3. Không đụng texture của render target và vật có `userData.keepGpu`. Đổi cảnh liên tiếp thì danh sách được gộp lại.

Vài điểm cần biết:
- `dispose()` chỉ trả bộ nhớ GPU. Quay lại cảnh thì three tự đẩy lại; PrewarmShaders làm việc đó sau màn chờ.
- Bộ dọn gỡ cả GLB mà drei giữ trong cache. Trước đây đi qua 13 cảnh thì có ≈ 1900 geometry nằm trên GPU; đây là tác dụng phụ của `warmDraw`.
- `warmDraw` chỉ duyệt cảnh đang gắn và dừng ngay (`alive()`) khi PrewarmShaders bị gỡ, nên không đẩy đồ của cảnh đã rời.
- Test: 4 test gpuSweep trong `tests/world/smoothness.test.ts`.
- Hook bản dev: `window.__mem()` trả về `{ geometries, textures, programs, swept }`.

**Hub ↔ Valley, đo ở Valley sau GC** (geometry / texture theo `renderer.info.memory`):

| Vòng | Trước | Chỉ sửa từng nguồn | Sửa nguồn + bộ dọn |
|---|---|---|---|
| 0 | 217 / 142 | 209 / 141 | **46 / 75** |
| 1 | 231 / 148 | 211 / 143 | **46 / 76** |
| 2 | 243 / 151 | 211 / 143 | **46 / 76** |
| 3 | 255 / 154 (mỗi vòng +12 / +3) | 211 / 143 | **46 / 76** |

Vật bị thu gom mà chưa dispose: trước đây mỗi lần vào Hub có 10 geometry + 2 RT, mỗi lần vào Valley có 2 geometry + 1 texture. Sau khi sửa: **0**.

**Đi qua mọi cảnh, mỗi cảnh 2 vòng X ↔ Hub, đo ở Hub:**
- Trước: số geometry tăng dần, 484 sau Expanse → 1132 sau Siren → 1584 sau Vault; 1882 vật còn sống trên GPU.
- Sau: Hub luôn quay về **410–411 geometry, 152–160 texture**; còn ~540 vật sống, gồm cả RT của chuỗi hậu kỳ.
- Không lỗi, không mất ngữ cảnh. Ảnh chụp lúc quay lại (Hub, Impossible, Paradox) đủ texture và lưới.
- Cái giá: quay lại cảnh cũ phải đẩy lại texture và lưới. Việc này làm sau màn chờ, theo ngân sách 6 ms mỗi khung.

Lưu ý khi đo: hai lượt quét bị kẹt ở Torus / Bazaar, trang đứng hẳn hơn 7 phút. `Debugger.pause` không dừng được, nên không phải vòng lặp JS mà là GPU hoặc trình điều khiển treo. Lỗi xảy ra cả ở lượt chưa có bộ dọn (sweep1), giống hiện tượng "trang sập ngẫu nhiên" ở đợt 1. Đo lại Bazaar / Coast / Archive thì chạy bình thường.

## 2. Mức "Cao" không còn siêu lấy mẫu trên màn DPR 1

Hàm `gfxPresets.superSample(g, tier)` chỉ bật siêu lấy mẫu cho **Siêu / Đỉnh cao**, hoặc khi người dùng tự đặt trần DPR > 1. Ngoài ra bậc phải là "high", nên khi máy đã tự hạ bậc thì siêu lấy mẫu tắt.
- Màn DPR 1: mức Cao vẽ **1,0×**. Trước đây là 1,5×, tức 2,25× số điểm ảnh. Siêu / Đỉnh cao giữ 1,5×.
- Màn DPR 2: mức Cao vẫn 2×.
- Mô tả mức trong Settings đã sửa theo.
- Test: "mức Cao không siêu lấy mẫu…" trong `tests/world/prefs.test.ts`.

## 3. Quái gắn muộn

Đo trên GPU thật ở Hub:
- Đánh rồi giết cả 3 quái bãi tập bằng `damageEnemy` (gồm trúng đòn, tan biến, rơi đồ, CombatFx): **0 ms biên dịch đồng bộ**, khung dài nhất 50–84 ms.
- Lia máy quay 6 s: 0 ms.

`<Enemies>` sinh danh sách quái ngay khi gắn cảnh, nên PrewarmShaders và `warmDraw` đã xử lý. `slime_body` / `wisp_body` có biên dịch 14–40 ms, nhưng **trong lúc màn chờ còn che**, không phải giữa trận. Vì vậy **không sửa code**.

Có thể vẫn còn nội dung gắn muộn thật, chưa đo được vì cần kịch bản riêng:
- Quái do module boss sinh ra khi sự kiện bắt đầu: moth của `LanternNight`, `RainLedger`, `Surveyor`.
- Quái mê cung Siren.

Nếu thấy khựng ở những chỗ này, gọi `warmObject()` (fx/warmCompile) cho mẫu quái lúc module gắn.

**Gợi ý cho Thư khố** (không sửa vì còn việc chưa push):
- `ArchiveScene.tsx:625` rò RT PMREM giống `VoidEnvironment`: `pm.fromCubemap(cubeRT.texture).texture`. Cần giữ RT trả về và dispose RT.
- Vào Thư khố vẫn biên dịch đồng bộ 3,8–3,9 s, khung dài nhất 3,9–7,4 s. Mỗi vật liệu `ar_*` tốn 200–350 ms; `ArchivePost` tốn 140–200 ms.
- Khi `scene === "archive"`, EffectComposer chính bị gỡ hẳn, nên lúc quay ra phải dựng lại chuỗi (EffectMaterial 32–39 ms).

## 4. Chuỗi hậu kỳ không còn dựng lại / biên dịch lại khi đổi cảnh

**Nguyên nhân** (đọc mã `@react-three/postprocessing` 3.2): chỉ cần danh sách hiệu ứng con thay đổi (thêm, bớt, hoặc tạo lại một hiệu ứng) là EffectComposer gỡ và dispose **mọi** EffectPass rồi dựng lại. Vật liệu cũ bị dispose trước nên chương trình còn 0 người dùng và bị xoá; chương trình mới phải biên dịch lại từ đầu. Những thứ đổi theo cảnh:
- `HubAtmos` chỉ có ở Hub.
- `SceneAtmos` chỉ có khi cảnh có look.
- `Ink` bị tạo lại khi `tone` / `strength` / `dedither` đổi.
- `Bloom` bị tạo lại vì `luminanceThreshold` là đối số khởi tạo, đổi giữa 1,2 và 1,05.

**Sửa** (hình giữ nguyên: khi tắt, hiệu ứng trả `outputColor = inputColor`; các tham số khác vẫn là uniform như cũ):
- `HubAtmos` luôn gắn; `on={scene === "hub"}` điều khiển `uOff`.
- `SceneAtmos` luôn gắn; `look = null` thì bật `uOff`.
- `Ink`: chỉ một bản, tham số đặt qua uniform.
- `SceneBloom`: một BloomEffect duy nhất, ngưỡng đặt vào `luminanceMaterial.threshold`. Define `THRESHOLD` không đổi vì ngưỡng luôn > 0.

Chế độ siêu thực (Paradox / Impossible khi `real`) vẫn có bộ hiệu ứng riêng (HeightFog, GodRays, AgX…), nên chuyển vào / ra chế độ này vẫn dựng lại chuỗi.

**Biên dịch đồng bộ theo từng lần đổi cảnh, ms** (bộ đệm lạnh, cùng chuỗi đổi cảnh; A = đã sửa mục 1–3, B = sửa thêm mục 4):

| Đổi cảnh | EffectMaterial A → B | LuminanceMaterial A → B | Tổng biên dịch đồng bộ A → B |
|---|---|---|---|
| Hub → Valley | **719 → 0** | 0 → 0 | 775 → **66** |
| Valley → Hub | 14 → 0 | 11 → 0 | 398 → 402 |
| Hub → Expanse | **93 → 0** | – | 496 → **334** |
| Hub → Coast | 13 → 0 | **568 → 0** | 798 → **252** |
| Hub → Bazaar | 24 → 0 | – | 194 → 162 |
| Hub → Siren | **264 → 0** | – | 1276 → **932** |
| Coast → Torus | 0 → 0 | – | 105 → 103 |
| Hub → Archive (chuỗi riêng) | 140 → 199 | – | 3763 → 3882 |

- Phần còn lại của cột "tổng" chủ yếu là chương trình không tên (`?`, ~200–300 ms mỗi lần). Đó là canvas WebGL riêng của đường hầm lỗ sâu / màn chờ, cộng với việc `VoidEnvironment` tạo lại PMREM khi vào Hub.
- Ảnh chụp A và B ở Hub, Valley, Coast, Siren, Expanse, Torus giống nhau. Chỗ khác chỉ do thời điểm chụp (đòn boss Siren, mực thuỷ triều).
