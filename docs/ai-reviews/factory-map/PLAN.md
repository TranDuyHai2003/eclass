# Quần đảo Mạch Nguồn — Bến Bình Lưu (bản đồ nhà máy) · PLAN (29/11/2026)

Nghiên cứu nền: `RESEARCH_CODEX.md`. Ảnh: `shots/`. Mã: `lib/world/factory/` (lõi), `components/world/factory/` (cảnh + HUD + Worker).

## 1. Tầm nhìn

Một quần đảo công nghiệp chơi được hàng trăm giờ, **cửa vào là một tuyến băng tải bị đứt**: 30 giây đầu người chơi nối tuyến và thấy kiện hàng đầu tiên tới bến. Về sau: điều hành mạng sản xuất liên vùng, chứng minh công suất tối đa (min-cut), lập trình điều khiển, so sánh thuật toán trên cùng thế giới.

- **Một hệ, ba tầng người chơi**: học sinh *xây → đo → giải thích*; sinh viên *mô hình hoá rồi đối chiếu* (LP, hàng đợi, Markov, PID); kỹ sư / nhà nghiên cứu *thiết kế thí nghiệm* (seed, replay, xuất dữ liệu, bot).
- **Điểm riêng**: mọi thứ đo được và **tái lập được** (cùng nhật ký lệnh → cùng băm trạng thái). Vòng học: **dự đoán → chạy → đo → giải thích**, có câu chuyển giao.
- **Độ sâu kiểu Factorio, cửa vào kiểu Endfield**: công cụ xây đơn giản trên mọi thiết bị, luật rõ (cổng vào / ra, áp lực ngược), ràng buộc thay theo vùng.
- Tên, hình, giao diện, âm thanh **tự tạo** — chỉ học nguyên lý.

## 2. Kiến trúc

### 2.1 Lõi mô phỏng (`lib/world/factory/sim.ts`, TypeScript thuần — chạy được ở Worker, luồng chính, test, và sau này máy chủ phòng)

- **Hướng dữ liệu (SoA)**: mảng kiểu số theo thực thể (`kind, dir, x, y, p0, p1, locked, bufA/bufB, outN, finish, rr, held, crafts`) + lưới ô → id. Id tất định (ngăn xếp id trống).
- **20 tick/s cố định**, mọi đại lượng nguyên (ô = 120 đơn vị con, khoảng cách món 30 → 4 món/ô, băng 6/tick = 1 ô/s = 240 món/phút; nguồn lưu món/**giờ** để 9/phút = 133⅓ tick vẫn không trôi).
- **Băng = đoạn vận chuyển (transport line), không phải từng món**: ô băng nối liền gộp thành đoạn; đoạn giữ hàng đợi vòng các món theo **khoảng cách tới món trước**. Dòng tự do: sửa 1 số / tick (món nào đi đủ tốc độ thì mọi món sau cũng vậy → dừng duyệt). Hàng dồn: "tiền tố nén" không duyệt lại. Ô có đầu vào phụ (nạp cạnh, máy đổ ra băng) tách thành đầu đoạn mới; cua; vòng kín. **Chỗ gộp luân phiên kiểu khoá kéo** (không đói, đọc trạng thái nên tất định).
- **Áp lực ngược / FIFO** đúng luật: món đầu chỉ giao khi ô trước nhận; máy không nhận món sai công thức / từ phía đầu ra; bộ chia luân phiên trái → trước → phải, bỏ ngả không nhận.
- **Ngủ / đánh thức**: thực thể không làm được gì thì ngủ và **đăng ký chờ ô đích**; ô có chỗ thì đánh thức. Máy đang chạy ngủ tới tick xong (đống hẹn giờ `tick·2²¹ + id`). Đoạn đã nén + đầu bị chặn thì ngủ.
- **Thứ tự tick**: lệnh → dựng lại cấu trúc (nếu đổi) → hẹn giờ → pha THỰC THỂ (id tăng) → pha ĐOẠN (id tăng). Đánh thức id lớn hơn id đang xử lý → chạy ngay trong tick; còn lại → tick sau. Nhờ đó **chế độ `noSleep` (xử lý mọi thứ mỗi tick) cho cùng băm ở mọi tick** — ngủ chỉ là tối ưu, không đổi luật (test fuzz).
- **Tái lập**: nhật ký lệnh theo tick, ảnh chụp JSON (`snapshot / fromSnapshot`, gồm con trỏ khoá kéo), băm FNV-1a toàn trạng thái. Phát lại = cùng băm; khôi phục ảnh chụp giữa chừng = chạy tiếp y hệt.
- Dựng lại cấu trúc hiện là toàn cục khi có lệnh xây (giữ món theo ô + vị trí; ~5 ms với 6 000 ô băng). Giai đoạn 1: dựng lại theo vùng / chunk.

### 2.2 Vỏ chạy + Worker (`lib/world/factory/host.ts`, `components/world/factory/simWorker.ts`, `simLink.ts`)

- `SimHost` bơm tick theo đồng hồ thật (bộ tích luỹ, ≤ 40 tick / lần bơm, chặn bùng khi tab ngủ), áp tốc độ (dừng / ×1 / ×10 khi đo).
- Luồng chính ↔ Worker: **khung** (vị trí món hiện tại + tick trước để nội suy, trạng thái máy) qua **ArrayBuffer chuyển nhượng** có bể quay vòng (luồng chính trả bộ đệm cũ); **bố cục** chỉ khi cấu trúc đổi; **số liệu** ≤ 4 lần/s, cửa sổ 60 s mô phỏng (bến, đoạn, % bận máy).
- **Dự phòng**: không có Worker / Worker lỗi khi nạp → cùng `SimHost` chạy trên luồng chính (`?factoryMain=1` để thử).
- Đo theo cửa sổ (`Measurer`: khởi động + đo, tính bằng tick) ngay trên mô phỏng đang chạy; `check` phát lại nhật ký trong Worker và so băm.

### 2.3 Hiển thị (`components/world/factory/FactoryScene.tsx`, `factoryGeo.ts`)

- **InstancedMesh theo họ hình / vật liệu**: ô đất, bờ cát, băng thẳng / cua trái / cua phải, 7 họ công trình, đèn trạng thái, 4 loại món, bóng ma, vòng nối. React chỉ dựng lại khi bố cục đổi; mỗi khung chỉ ghi ma trận (món: chỉ 3 số tịnh tiến).
- **Băng**: toon + vạch chữ V **cuộn UV theo đồng hồ mô phỏng** (đứng khi tạm dừng); món **nội suy** giữa hai tick (cung phần tư ở ô cua).
- Cel-shaded thống nhất với game: `MeshToonMaterial` + dải `GRADIENT`, viền mực (Ink), sương + chỉnh màu riêng (`fx/sceneLook.ts`), trời / biển shader. Hình thủ tục (không thêm asset nhị phân — CDN đang tắt).
- Máy quay nhìn chéo 56°, **xoay 90° khi màn dọc** để trục dài của đảo nằm dọc; vừa khung chừa chỗ HUD; kéo / chụm / con lăn (quanh điểm dưới con trỏ) / WASD / cần trái.
- Giai đoạn 1 (đã làm — xem "Giai đoạn 1 — hiển thị"): lô theo chunk + cắt khung nhìn + LOD, số lệnh vẽ không phụ thuộc cỡ bản đồ (`factoryRender.ts`).

### 2.4 Co-op (giai đoạn 1+, chưa làm)

Máy chủ phòng **authoritative** chạy **cùng lõi** (Node): client gửi ý định (lệnh + id + revision), máy chủ kiểm quyền / vùng / vật tư rồi xác nhận kèm tick; client chỉ dự đoán bóng ma; vào giữa chừng = ảnh chụp + lệnh từ tick đó. Cùng băm → chấm sao / phần thưởng trên máy chủ bằng cách phát lại nhật ký (chống gian lận). Hoàn tác = lệnh bù có kiểm tra revision.

## 3. Trải nghiệm xây + HUD

- **Chuột**: kéo để rải băng (đường chữ L theo trục dài, hướng tự theo bước, băng đè băng = đổi hướng); nhấp đặt máy / bộ chia / kho; **R** xoay hướng đặt (công cụ Xem: xoay công trình đang chọn / đang trỏ); **chuột phải** gỡ; kéo phải / giữa = di chuyển; 1–6 công cụ, X gỡ, V lớp Quan sát, Space dừng, Enter đo, **Ctrl+Z / Ctrl+Y** (lớp phím có Ctrl mới trong `input/keyRemap.ts`).
- **Cảm ứng**: một ngón kéo = rải băng / gỡ; **chạm–chạm** (ô đầu → ô cuối) cho băng; hai ngón = di chuyển + chụm; công cụ Xem: chạm công trình → thẻ có nút Xoay / Gỡ to; nút ≥ 44 px.
- **Tay cầm (cơ bản)**: con trỏ = tâm màn; cần trái di chuyển; Ⓐ đặt ở tâm, Ⓧ xoay, D↑ / D→ đổi công cụ (qua phím mặc định do `input/gamepad.ts` phát). Chưa thử trên tay cầm thật.
- **Bóng ma**: mũi tên xanh / đỏ từng ô; **vòng xanh ở chỗ sẽ nối** (đầu ra vào máy / bến, nguồn đang đổ vào ô đầu), vòng đỏ nếu đích không nhận hướng đó.
- **Quan sát dòng hàng**: băng xanh = chạy, đỏ = dồn, xám = rỗng; nhãn món/phút trên mỗi đoạn, % bận trên mỗi máy; đèn máy xanh / vàng (chờ nguyên liệu) / đỏ nhấp nháy (đầu ra đầy). Bến luôn có nhãn "Bến A · 8/ph · tổng".
- **HUD gọn** (theo `ui/valley.css`): chip màn + một dòng mục tiêu (trên trái); thẻ Dự đoán; thanh công cụ + thao tác (dưới); thẻ Kết quả (số đo, sao, giải thích một dòng + công thức, câu chuyển giao / biến thể); không bảng nào phải cuộn.
- Sao / tiến độ: **lưu cục bộ** (`localStorage world.factory.v1`). Phần thưởng thật (năng lực, xu) sẽ do máy chủ phát lại nhật ký để chấm — giai đoạn 1.

## 4. Lộ trình nội dung (không thu hẹp tầm)

| Giai đoạn | Phạm vi | Điều kiện đạt |
|---|---|---|
| **0. Lát cắt kiểm chứng** (đã làm — §5) | Bến Bình Lưu nhỏ: băng, bộ chia, nguồn, 2 máy, kho, bến; 3 thử thách đầu; Worker; replay; thử tải | Người mới nối tuyến + giải thích một nút thắt; replay đúng băm; số đo CPU / GPU / truyền trên điện thoại + iGPU |
| **1. MVP học & chơi** | Bến Bình Lưu đầy đủ + Eo Bậc Đá; 8–10 bài (Bể đầy lúc nào, Cầu sáu kiện / min-cut, Cổng an toàn / Boolean, Chia hàng công bằng, Hai cảng cùng trung bình…); tay gắp, cầu / băng ngầm, điện cơ bản; blueprint cá nhân; lưu IndexedDB + xuất; co-op nhỏ (máy chủ phòng dùng lõi); chấm sao trên máy chủ; lô chunk + LOD; tay cầm đầy đủ | Một ca học 25 phút trọn vẹn; co-op qua thử đặt trùng / mất mạng / nối lại |
| **2. Mở rộng hệ thống** | Đầm Vọng Triều (thời điểm, hàng đợi), Cao nguyên Gốm (mẻ, nhiệt), Bãi Dấu Tích (đồng sản phẩm); ống / lưu chất, tàu / sà lan + tín hiệu, mạch logic, solver LP / min-cost flow đối chiếu, bảng giáo viên, module có test hồi quy; bài đại học 11–20 | Mỗi vùng đảo thứ tự ưu tiên thiết kế; thế giới lớn gấp nhiều lần MVP vẫn chẩn đoán được từ xa |
| **3. Endgame liên vùng** | Trạm Kinh Tuyến, Nguyệt trạm Viễn Tiêu; mạng trao đổi liên vùng, lịch vận tải, thư viện sơ đồ có phiên bản, đủ 24 bài, thử thách Pareto, megabase, kịch bản cộng đồng | Công cụ quy hoạch / đo / xây từ xa làm người chơi nhanh hơn; save lớn + migration đạt mốc |
| **4. Nền tảng nghiên cứu** | API headless `reset / observe / apply / step`, chạy lô, notebook, benchmark seed kín, bot (heuristic / solver / RL) cùng ngân sách hành động | Bên thứ hai tái lập kết quả từ gói chạy (engine build + luật + seed + nhật ký) |

## 5. Giai đoạn 0 — phạm vi chính xác

**Lõi**: lưới; băng (thẳng / cua / nạp cạnh / gộp khoá kéo / vòng kín); bộ chia 3 ngả; nguồn (Kho hàng → Kiện hàng, Mỏ cát → Cát thạch anh); Lò ép lõi (1 cát → 1 lõi, 4 s), Máy lắp bộ lọc (1 lõi → 1 bộ lọc, 6 s); kho đệm; bến (lọc theo món); giới hạn công cụ theo màn; ngủ / đánh thức; tick tất định; ảnh chụp / phát lại / băm. Không có điện (giai đoạn 1).

**Ba thử thách** (`lib/world/factory/levels.ts`):

| # | Tên | Dự đoán → đo → giải thích | Sao |
|---|---|---|---|
| 1 | Kiện hàng đầu tiên (Tiểu học) | 3 kiện kẹt sau một ô quay ngược, tuyến thiếu 2 ô. Đoán: nối xong bến nhận mấy kiện/phút (6 / 12 / 240)? Đo 60 s → 12. "Băng chỉ chở hàng có sẵn" — `min(12, 240) = 12` | đạt · đoán đúng · sửa bằng ≤ 2 ô mới |
| 2 | Hai bến, ba phần (TH–THCS) | 1 bộ chia, bến A cần 8, B cần 4. Đoán mỗi ngả (3 / 4 / 6)? 2 ngả → A, 1 ngả → B. Biến thể: nguồn 9/phút → đoán A (5 / 6 / 8) → đo 6 : 3 | đạt · đoán đúng · biến thể đúng 2 : 1 |
| 3 | Hai nhịp máy (THCS) | 2 lò ép (4 s) dựng sẵn; đoán cần mấy máy lắp (6 s) (2 / 3 / 4)? 2 máy → 20/phút, thẻ kết quả: "lò ép làm 30 · máy lắp dùng 20" → thêm máy thứ 3 → 30/phút. BCNN(4; 6) = 12 s; chuyển giao ƯCLN(18; 24) = 6 | đạt · đoán đúng · đúng 3 máy lắp, mọi máy bận ≥ 90 % |

Thêm **Xưởng tự do** (mọi công cụ, 2 nguồn, 2 bến) và bố cục **thử tải** (dev: `__factory.loadLevel("stress", {})`).

**Tiêu chí nghiệm thu**
1. Test đơn vị: thông lượng (12/phút, 240/phút qua cua + nhiều đoạn), áp lực ngược (đầy đúng sức chứa, nguồn dừng, không mất món, cả tuyến ngủ), bộ chia (⅓ / ½ / ngả bị chặn), gộp, tỉ lệ BCNN (2 : 3 → 30/phút, mọi máy ≥ 95 %; 2 : 2 → 20/phút, máy lắp là nút thắt, hai lò ép chia đều phần chờ), nguồn 9/phút không trôi, vị trí món liên tục, giữ món khi dựng lại, lệnh sai; **ngủ = không ngủ** (5 hạt giống, mọi 20 tick), **phát lại + ảnh chụp** (3 hạt giống), bảo toàn món; **thử tải 10k thực thể** dưới ngân sách; 3 màn: trạng thái đầu không đạt, lời giải mẫu đạt đúng số + sao; cổng ở Quảng trường.
2. Trình duyệt: hoàn thành 3 thử thách trên máy tính (chuột + phím thật) và điện thoại (chạm thật cho màn 1); không lỗi JS; không cuộn; phát lại trong Worker cho cùng băm.
3. Hiệu năng: **điện thoại ≥ 30 FPS** (p95 khung ≤ 33 ms, ≤ 80 lệnh vẽ), **laptop iGPU 45–60 FPS** (≤ 150 lệnh vẽ) ở cảnh thử tải ~5 000 ô băng / 500 máy / ≥ 3 000 món; tick lõi ≤ 5 ms (ngân sách máy chủ p95 ≤ 25 ms / tick 50 ms).

## 6. Kết quả giai đoạn 0 (29/11/2026)

**Test**: `tests/world/factorySim.test.ts` 15 + `tests/world/factoryLevels.test.ts` 8 = **23 test, đạt hết**. Thử tải trong Node: 5 930 ô băng, 500 máy, 790 đoạn, 9 220 món trên băng → **0,10 ms / tick**, dựng 4–7 ms; ngủ / đánh thức: 40 thực thể + 540 đoạn được xử lý mỗi tick (trên ~6 700).

**Trình duyệt** — một Chrome headless, GPU thật (ANGLE D3D11, Intel Iris Xe), `/world/preview?p=b1`, `__perf`:

| Cảnh | Cỡ | FPS | GPU ms | CPU ms (p95) | Lệnh vẽ | Tam giác | Tick lõi (Worker) |
|---|---|---|---|---|---|---|---|
| Thử thách 3 (đã xây, Quan sát bật) | 1280×720 | **60** | 6,8 | 1,5 (2,2) | 36 | 11 k | 0,04 ms |
| Thử tải toàn cảnh: 5 930 băng, 500 máy, 4 450 món đang chạy | 1280×720 | **52,8** | 10,8 | 2,9 (4,6) | 36 | 1,08 M | 0,24 ms |
| Thử tải, phóng gần | 1280×720 | 54,2 | 11,5 | 3,5 (5,7) | 36 | 1,10 M | — |
| Thử thách 3 | 390×844 DPR 2, cảm ứng | **60** | 6,8 | 1,4 (2,3) | 36 | 11 k | 0,05 ms |
| Thử tải toàn cảnh | 390×844 DPR 2, cảm ứng | **57** | 12,6 | 2,1 (3,6) | 36 | 1,07 M | 0,27 ms |
| Thử tải, dự phòng luồng chính (`?factoryMain=1`) | 1280×720 | 59,8 | — | 2,3 (3,9) | — | — | 0,42 ms |

(Điện thoại là giả lập kích thước + cảm ứng trên cùng laptop, **chưa đo máy thật** — việc tiếp theo.) 36 lệnh vẽ gồm cả hậu kỳ, trời, biển. Thử tải vẽ toàn bộ 1 M tam giác vì chưa cắt khung nhìn / LOD — vẫn đạt mục tiêu iGPU.

**Chơi thử tự động** (chuột / phím / chạm thật qua CDP):
- Máy tính: Màn 1 — chọn dự đoán 12, chọn ô ngược, R ×2, kéo 2 ô băng, Enter → **12/phút ★★★**. Màn 2 — đặt bộ chia (thấy bóng ma + vòng nối), 6 lần kéo băng → **8 : 4 ★★**, biến thể 9/phút đoán 6 → **6 : 3 ★★★**. Màn 3 — 2 máy lắp → **20/phút, chưa đạt** (gợi ý + "lò ép làm 30 · máy lắp dùng 20"), thêm máy thứ 3 → **30/phút ★★★**, câu ƯCLN đúng. Phát lại trong Worker: **cùng băm** (tick 4 555, 14 lệnh). Hoàn tác / làm lại bằng Ctrl+Z / Ctrl+Y (8 → 0 → 8 ô), chuột phải gỡ, R xoay bóng ma. Không lỗi JS.
- Điện thoại: chọn màn bằng bảng chọn, Màn 1 hoàn toàn bằng chạm (chạm ô → thẻ → Xoay ×2, chạm–chạm 2 ô, Đo) **★★★**; Màn 2 + biến thể, Màn 3 + câu chuyển giao (xây bằng móc dev, đo / trả lời bằng chạm) đều đạt; chụm hai ngón phóng 28 → 10 m. **Không cuộn** (trang và mọi thẻ: 0 px). UI che (lưới 8 px): đang xây 23 %, thẻ dự đoán / công trình 36–38 %, thẻ kết quả 47–64 % (chỉ lúc xem kết quả, đóng được).

Ảnh: `shots/desk-*.jpg` (01–16, 19–21), `shots/phone-*.jpg` (01–10, 19–21).

### Giai đoạn 1 — hiển thị (29/11/2026)

`components/world/factory/factoryRender.ts` (mới) + `factoryGeo.ts` + `FactoryScene.tsx`; test `tests/world/factoryRender.test.ts` (5 test).

- **Lô theo chunk, số lệnh vẽ cố định**: mỗi họ (3 kiểu băng, 7 họ công trình, đèn) có đúng 2 InstancedMesh (gần / xa). Ma trận giữ theo chunk 16×16 ô; mỗi khung chỉ thử khung nhìn + đo px / ô cho từng chunk, khi tập chunk thấy được / mức LOD đổi mới **dồn** ma trận của chunk thấy được vào đầu bộ đệm (chỉ họ có bản sao ở chunk vừa đổi, chỉ tải phần dùng). Lệnh vẽ của khu ≈ 32–40 ở mọi cỡ (1× → 16×).
- **LOD** theo px CSS mỗi ô, trễ 11 ↔ 8 px: băng xa = dải phẳng + 2 ray (6 tam giác thay 50; cua 30 thay 180), công trình xa = vài hộp cùng màu chủ đạo (20–50 thay 56–384), đèn xa = bát diện to 1,6× (vẫn đọc được trạng thái), món xa = ô vuông màu 2 tam giác (một lô cho mọi loại). Dưới 3 px **thiết bị** / ô thì không vẽ món (món < 1 px).
- **Mỗi khung chỉ phần động của chunk thấy được**: món = độ dời 3 số (thuộc tính `aOff`, không còn ma trận 64 byte), vẫn nội suy giữa hai tick; đèn chỉ ghi khi đổi trạng thái / đang nhấp nháy; máy nhún chỉ ở bản gần; giảm chuyển động như cũ.
- **Đất gộp**: hình chữ nhật tham lam + vách chỉ ở mép đất / nước (đảo chữ nhật = 10 tam giác), ô cờ tính trong shader → giống hệt. Vẽ công trình → đất → biển (bỏ sớm mảnh bị che). Dựng lại theo chunk: xây 1 ô chỉ dựng lại chunk đó.
- Chọn cỡ chunk bằng đo (desk, thử tải): 8 / 16 / 32 cho GPU như nhau (±0,5 ms); 32 vẽ gấp ~1,8 tam giác khi phóng gần (điện thoại 3,5 vs 3,0 ms GPU), 8 giật hơn khi phóng liên tục (CPU p95 9,1 vs 7,3 ms ở ×4) → **16**.

Đo: Chrome headless, GPU thật (ANGLE D3D11, Intel Iris Xe), `__perf`; trước = mã giai đoạn 0 đo lại cùng phiên. Thử tải ×4 = 28 k thực thể / 19 k món, ×16 = 112 k thực thể / 91 k món (`__factoryRender.stress(k)`).

| Cảnh | Cỡ | Trước: FPS · GPU ms · CPU ms (p95) · lệnh vẽ · tam giác | Sau |
|---|---|---|---|
| Thử thách 3 (Quan sát bật) | 1280×720 | 59,8 · 8,4 · 1,3 (2,4) · 36 · 11 k | 60 · 8,1 · 1,6 (2,9) · 36 · 9 k |
| Thử tải toàn cảnh | 1280×720 | 54,8 · 13,4 · 2,9 (4,7) · 36 · 1,07 M | **60 · 9,3 · 2,1 (3,0) · 34 · 115 k** |
| Thử tải phóng 0,4 | 1280×720 | 56,9 · 13,1 · 3,3 (4,9) · 36 · 1,11 M | 60 · 9,7 · 2,2 (3,5) · 40 · 191 k |
| Thử tải phóng 0,15 | 1280×720 | 60 · 13,2 · 4,2 (5,3) · 36 · 1,13 M | 60 · 9,1 · 2,5 (3,1) · 33 · 140 k |
| Thử tải, phóng liên tục | 1280×720 | 60 · 13,3 · 3,7 (5,7) · 36 · 1,16 M | 60 · 8,3 · 2,6 (4,3) · 37 · 185 k |
| ×4 toàn cảnh | 1280×720 | **31 · 26,9** · 4,2 (6,2) · 36 · 4,29 M | **60 · 9,0** · 3,1 (3,9) · 33 · 380 k |
| ×4 phóng 0,25 | 1280×720 | 33 · 26,6 · 4,6 (6,7) · 36 · 4,43 M | 60 · 9,1 · 2,9 (3,6) · 32 · 123 k |
| ×4 phóng liên tục | 1280×720 | — | 60 · 10,3 · 4,1 (6,9) · 34 · 322 k |
| ×16 toàn cảnh | 1280×720 | (không đo, ~17 M tam giác) | 60 · 15,1 · 5,9 (9,3) · 33 · 1,43 M |
| ×16 phóng 0,15 | 1280×720 | — | 60 · 9,4 · 4,8 (7,0) · 32 · 208 k |
| Thử thách 3 | 390×844 DPR 2 | 59,7 · 1,9 · 2,0 (2,4) · 18 · 11 k | 60 · 1,8 · 1,5 (2,1) · 18 · 9 k |
| Thử tải toàn cảnh | 390×844 DPR 2 | 60 · 10,7 · 1,5 (2,3) · 18 · 1,07 M | **60 · 2,8 · 1,2 (1,6) · 15 · 107 k** |
| Thử tải phóng 0,4 | 390×844 DPR 2 | 60 · 11,2 · 2,1 (2,8) · 18 · 1,11 M | 60 · 2,3 · 1,3 (1,8) · 16 · 69 k |
| ×4 toàn cảnh | 390×844 DPR 2 | 36,8 · 24,4 · 3,8 (5,3) · 18 · 4,29 M | 60 · 5,5 · 2,3 (2,8) · 15 · 380 k |

(Điện thoại giả lập trên cùng laptop, bậc chất lượng không hậu kỳ → 18 lệnh vẽ. Hàng điện thoại "sau" đo trước khi đổi ngưỡng bỏ món sang px thiết bị — nay thử tải toàn cảnh DPR 2 vẫn vẽ món; chưa đo lại vì lõi đang được sửa song song.) Ảnh: `shots/p1-render-*.jpg`.

**Khác biệt hình**: ở cỡ thường (thử thách 1–3, ≥ 11 px / ô) giống hệt (so ảnh). Khi xa: vạch chữ V thành dải phẳng, công trình thành khối đơn giản, đèn to hơn; có đường nối giữa chunk gần / xa khi phóng ở tầm giữa. Bản đồ rất lớn: trời theo máy quay, biển giãn theo cỡ đảo.

**Rủi ro còn lại**: mỗi lần đổi bố cục vẫn O(N) phía hiển thị (băm + phân loại lại, 11–70 ms ở 112 k thực thể) và phía gương `factoryState` / tin `layout` của lõi (gửi cả bố cục); khi nhìn toàn cảnh bản đồ ×16, mỗi lần dồn chép ~125 k ma trận (≈ 8–26 ms) — lúc phóng liên tục ở tầm giữa có thể giật. Hướng tiếp: tin bố cục theo vùng từ lõi, dồn từng phần, LOD "rất xa" (ảnh chụp chunk). Mặt phẳng xa của máy quay (1000 m) sát giới hạn ở ×16.

## 7. Việc tiếp theo

1. Đo trên **điện thoại thật** (Android tầm trung, iPhone) + tay cầm thật; chạy 20 phút để xem nhiệt / bộ nhớ.
2. ~~Lô theo chunk + cắt khung nhìn + LOD~~ (xong, xem trên); dựng lại cấu trúc + tin bố cục theo vùng (cho 100 k thực thể).
3. Model Blender (kho, mỏ, lò ép, máy lắp, bến, giàn cổng) khi CDN chạy lại; âm thanh chu kỳ máy, cạch khi nối đúng cổng.
4. Máy chủ chấm sao bằng phát lại nhật ký; lưu IndexedDB + xuất; blueprint.
5. Nội dung giai đoạn 1 (§4): tay gắp, cầu / băng ngầm, điện; bài 4–10; Eo Bậc Đá.
6. Rà chữ với giáo viên; trợ năng: thêm biểu tượng cho trạng thái máy (không chỉ màu).

## Giai đoạn 1 — model (29/11/2026)

Bộ 18 mẫu công trình theo "Danh mục Blender" (RESEARCH_PHASE1_CODEX.md §3) + biến thể tay lọc, dựng **hoàn toàn bằng bpy / bmesh** (không asset ngoài, không công cụ sinh 3D), thiết kế gốc — không lấy hình / tên / logo của Endfield hay Factorio. Phong cách: kim loại sơn lì, tấm kem ấm, vỏ xanh ngọc, dải vàng an toàn chỉ ở nơi tay quét / miệng cầu, đèn trạng thái nhỏ `glow_status` trên mỗi máy; mép vát 1 đoạn có màu sáng hơn (bắt viền sáng toon), AO tiếp xúc nướng vào màu đỉnh.

| Mẫu (`id`) | Tên | LOD0 / ngân sách | LOD1 / ngân sách | Bộ phận động (pivot) · neo |
|---|---|---:|---:|---|
| `crateSrc` | Kho phát Kiện Mộc | 633 / 640 | 207 / 210 | `doorRoll`, `feedPusher`, `lamp` · `port_out` |
| `sandSrc` | Miệng mỏ Rây Cát | 769 / 820 | 256 / 260 | `sieve`, `spoutGate` · `port_out` |
| `press` | Lò ép Vòm U | 881 / 940 | 281 / 300 | `diePlate`, `ram`, `outShutter` · `port_in`, `port_out` |
| `assembler` | Máy lắp Kẹp Đôi | 1015 / 1050 | 325 / 330 | `clampL`, `clampR`, `carriage` · `port_in`, `port_out` |
| `fuser` | Máy ghép Màng Hai Cổ | 1143 / 1180 | 360 / 360 | `pressDisc`, `inValveCore`, `inValveShell` · `port_in_core`, `port_in_shell`, `port_out` |
| `inserter` | Tay Gắp Bản Lề | 574 / 640 | 192 / 200 | `yawPivot`, `elbow`, `jawL`, `jawR` · `handAnchor` |
| `longInserter` | Tay Tầm Xa | 578 / 760 | 212 / 220 | `yawPivot`, `boomSlide`, `jawL`, `jawR` · `handAnchor` |
| `filterInserter` | Tay gắp lọc (phủ lên mẫu 6) | 56 / 80 | 13 / 30 | `yawPivot` · — |
| `splitter` | Chia Ba Guồng | 511 / 540 | 177 / 180 | `selector` · `port_in`, `port_L`, `port_F`, `port_R` |
| `chest` | Kho Đệm Vành Thấp | 549 / 580 | 187 / 190 | `fillGauge`, `outFlap` · `port_in`, `port_out` |
| `sink` | Bến Nhận Khung Đứng | 734 / 900 | 277 / 280 | `acceptLamp`, `flag`, `scanBlade` · `port_in_w`, `port_in_e`, `port_in_n`, `port_in_s` |
| `tunnel` | Miệng Hầm Đá | 584 / 620 | 176 / 180 | `shutter` · `port_in`, `port_out` |
| `bridgeHead` | Đầu Cầu Guồng | 618 / 660 | 190 / 200 | `entryRoller` · `port_in`, `port_out`, `deckAnchor` |
| `bridgeSpan` | Nhịp Cầu Guồng | 166 / 300 | 80 / 80 | — · — |
| `windStation` | Trạm Gió Vòm | 1128 / 1360 | 394 / 400 | `rotor`, `governor` · `powerAnchor` |
| `waterWheel` | Guồng Máng | 894 / 900 | 268 / 270 | `wheel`, `sluiceGate` · `powerAnchor` |
| `pole` | Cột Sứ | 336 / 340 | 81 / 100 | — · `wireAnchorA`, `wireAnchorB` |
| `terraceWall` | Kè Vai Đá · thẳng | 210 / 240 | 70 / 72 | — · — |
| `terraceWallOuter` | Kè Vai Đá · góc lồi | 220 / 240 | 70 / 72 | — · — |
| `terraceWallInner` | Kè Vai Đá · góc lõm | 232 / 240 | 72 / 72 | — · — |
| `mooringReeds` | Cọc Neo và Cỏ Mép Nước | 260 / 260 | 64 / 70 | `leafCluster` · — |
| **Tổng** | 21 mục | **12091** | **3952** | |

Mọi mẫu **dưới ngân sách** tam giác LOD0 / LOD1 (đếm sau khi bỏ mặt úp xuống — camera xây luôn nhìn từ trên 56°–85°). Kè có 3 biến thể (thẳng / góc lồi / góc lõm). Tay lọc = lớp phủ lên tay gắp (decal phễu trên đế + mũ phễu đỏ gắn vào `yawPivot`). LOD1 = **một lưới tĩnh** (tư thế nghỉ, một vật liệu, đèn thành vai trò màu `status`), tự rút gọn: không vát, nửa số cạnh trụ, bỏ chi tiết `detail`, rồi bỏ dần khối nhỏ nhất theo diện tích bao × độ quan trọng (mũi tên / đèn / dải vàng giữ lâu nhất) — không dùng decimate (làm hỏng pháp tuyến).

**File** (tổng nén ≈ **0,70 MiB**, ngân sách 4 MiB):
- `public/world/factory/factory_machines.glb` (340 KiB: mẫu 1–10 + tay lọc) · `factory_infra.glb` (211 KiB: mẫu 11–18) — meshopt + lượng tử (`node scripts/glb-meshopt.mjs <glb> --lit`: cờ mới, pháp tuyến nhân trước hệ số giải lượng tử rồi đóng BYTE; không cờ thì hành vi cũ giữ nguyên).
- `public/world/factory/models.json` — cho renderer: từng mẫu → tên node (gốc, lá lưới, pivot, LOD1), vị trí cổng `port_*` / neo (toạ độ three, đơn vị ô, so với pivot gốc) + hướng cổng, số tam giác, kênh animation (node, trục three, khoảng, key pose theo trạng thái `idle / working (theo tiến độ t) / blocked / noPower`), bảng vai trò màu + màu hai đảo, ô atlas decal / lá.
- `public/world/factory/tex/*.webp` (9 ảnh, 169 KiB, tạo thủ tục `scripts/factory-textures.py`): `paint_grain` 256², `belt_rubber` 256², `terrace_basalt` 512², `sand_gravel` 256², `factory_floor` 256², `water_foam` 256² (R gợn, G bọt, B gợn lệch pha), `leaf_atlas` 256² (2×2, alpha cắt, loang màu viền), `decal_atlas` 512² (4×4: mũi tên ra, chữ V vào, dải cảnh báo, phích / phích gạch, ngả T/F/P, vòng đếm, phễu, dấu hầm, tam giác cảnh báo, tia điện, số 1–3), `fx_steam_dust` 256² (4×4).
- Nguồn: `scripts/factory-models.py` (dựng + xuất + manifest + ảnh), `blender-src/factory/factory_p1.blend` (git-ignored).

**Quy ước cho renderer** (chi tiết trong `models.json.conventions`):
- Pivot gốc ở tâm ô trên mặt đặt, local +X = đầu ra, cổng băng ở y = 0,10; bộ phận động là empty `<id>_<node>`, hình của nó là lá `<id>_<node>_m`.
- Lá lưới mang translation + scale giải lượng tử: khi trích geometry phải đổi POSITION (SHORT) / NORMAL (BYTE) sang Float32 **trước** `applyMatrix4` (áp trên mảng nguyên sẽ làm tròn về 0) — hoặc giữ lượng tử và dùng `leaf.matrix` làm ma trận con.
- COLOR_0: RGB = màu Bến Bình Lưu (đã gồm mép sáng + AO), A = mã vai trò (`housing` 0,875 · `panel` 0,75 · `wood` 0,625 · `stone` 0,5 · `status` 0,375 · `fixed` 1) → đổi đảo Eo Bậc Đá bằng nhân tỉ lệ màu theo vai trò; giữ `transparent = false`.
- Vật liệu: `fac_paint` (thay toon chung), `glow_status` (màu HDR theo trạng thái), `decal_atlas` / `leaf_atlas` (alpha cắt; lá DoubleSide + uốn gió theo độ cao).

**Kiểm tra**: nạp lại hai GLB bằng GLTFLoader + MeshoptDecoder (node): 100 lưới / 16 k tam giác, mọi lưới (cả LOD1) có pháp tuyến khớp hướng mặt sau giải lượng tử; `press_port_out` = (0,5; 0,1; 0). Ở camera game (FOV 45°, chúc 56°, cách 30 m, 1280×720) mỗi mẫu rộng ~25 px (≥ 18 px) và silhouette phân biệt được (ô phóng ×3 trong ảnh).

Ảnh (EEVEE, toon 3 nấc + viền mực đảo hull, 56°): `shots/p1-models-lod0.jpg` (toàn bộ LOD0, tư thế rảnh), `shots/p1-models-lod1.jpg`, `shots/p1-models-poses.jpg` (lò ép / máy lắp / tay gắp / trạm gió — 4 key pose mỗi máy), `shots/p1-models-30m.jpg` (đúng camera game + ô phóng ×3).

**Dựng lại** (từ gốc repo):
```
python scripts/factory-textures.py
blender -b --factory-startup -P scripts/factory-models.py -- --export --meshopt --render --save
```
(`--only press,inserter` để dựng vài mẫu; trong Blender đang mở: đặt `FP1_ARGS` rồi exec file — chỉ dùng scene `factory_p1`.) Sau đó tải `public/world/factory/` lên CDN theo quy trình `worldAsset()`.

**Chưa làm / giới hạn**: chưa nối vào `FactoryScene` / `factoryGeo` (agent renderer); băng, món hàng và địa hình vẫn thủ tục; chưa có biến thể màu riêng cho Eo Bậc Đá trong GLB (dùng tỉ lệ vai trò); texture chưa chuyển KTX2; LOD1 của guồng là trống gỗ đơn giản.

## Giai đoạn 1 — lõi mô phỏng (29/11/2026)

Đặc tả: `RESEARCH_PHASE1_CODEX.md` §1 (+ dữ liệu màn §2, kiến trúc §5). Mã: `lib/world/factory/` — `sim.ts` (lõi, một API `FactorySim`), `topo.ts` (đoạn tăng dần), `inserter.ts`, `power.ts`, `crossing.ts`, `ports.ts`, `grading.ts`, `golden.ts`; `defs.ts` (hằng số, món, công thức, giá `C`).

### Bộ luật và tương thích
- `ruleset` trong `SimOptions` / `LevelSpec`: **1** = giai đoạn 0 (mặc định, màn 1–3), chạy đúng nhánh mã cũ (máy, bộ chia, cổng gộp theo hướng); **2** = giai đoạn 1. Lệnh / loại mới ở bộ luật 1 → lỗi `ruleset`.
- **Fixture vàng** `tests/world/fixtures/factory/`: `rs1-*` ghi MỘT LẦN từ lõi giai đoạn 0 trước khi sửa (3 màn + 4 fuzz + thử tải, băm mỗi 20–50 tick); `*.v1.json` = ảnh chụp v1 giữa chừng. `rs2-*` (3 fuzz + tay gắp, điện, hầm/cầu, lịch) sinh bằng `tests/world/factoryGoldenGen.ts --write` — ghi đè = đổi hợp đồng. Định dạng (`golden.ts`): bố cục đầu (địa hình → lịch → kịch bản → setup → seed → giới hạn) + nhật ký lệnh + băm ở mốc. Bản Rust / WASM sau này phải tái tạo đúng.
- Ảnh chụp **v2** (JSON, mảng số): thực thể 26 trường, địa hình, lịch, kịch bản còn lại, năng lượng, bộ đếm lý do, tick xuất phát, bộ đếm dòng; vẫn nạp **v1** (→ bộ luật 1, cùng băm). Băm bộ luật 1 giữ nguyên từng bit (5 ô `got`, không ép dựng lại ở tick 0); bộ luật 2 trộn thêm trường mới + địa hình + năng lượng. Truy dấu (`trace`) không đổi băm.

### Dữ liệu
- SoA theo thực thể (thêm `p2, outB, iSt, insValid, wRem/wLast/wRate, comp, cnt2, tkPrev/tkLast, heldBorn, firstAt, reason/since/racc, mBorn`); kho = vòng `Uint8Array` riêng; chờ theo ô = danh sách liên kết trong `Int32Array` (khử trùng lặp, không cấp phát mỗi lần chờ); hẹn giờ = đống `Float64Array`.
- Địa hình theo ô: `height`, `tflags` (nước, cấm khoan), `ramp` (bit cạnh) → `edge` (món qua cạnh khi cùng cao độ hoặc dốc chênh 1); `under` (trục hầm), `deck` (mặt cầu giữ chỗ).
- **Đoạn**: id cấp từ ngăn xếp trống, nhưng **khoá chính tắc** = ô đầu (vòng kín: N + ô nhỏ nhất) quyết định thứ tự pha đoạn, đánh thức cùng tick / tick sau và băm — trùng thứ tự id của giai đoạn 0. Bể ô / bể hàng đợi cấp ở cuối, dồn khi rác ≥ phần đang dùng. Ô ẩn của cặp mã hoá `−(ô+1)`; món trong lòng cặp neo vào miệng vào (quãng âm).

### Thứ tự tick
việc dồn → lệnh kịch bản (lịch màn, không vào nhật ký) → lệnh người chơi → **dựng lại tăng dần** → **điện + epoch** → noSleep: đánh thức hết → hẹn giờ (bến theo vé: chốt vé trước + đánh thức kẻ chờ NGAY đầu tick; tay về tới hạn: đánh thức bộ chia chờ ở ô tay) → pha thực thể (id) → pha đoạn (khoá). Nguyên tắc: trạng thái chỉ đổi trong lượt của chủ (trừ giao dịch bộ chia → tay); ai đổi điều kiện của X thì đánh thức X → noSleep = ngủ ở từng tick.

### Luật từng cơ chế (đã cài)
- **Tay gắp** (thường / lọc 10+10 tick, dài 12+12): READY → lấy → OUT → thả (thất bại → HOLD chờ "ô thả có chỗ") → BACK → READY và lấy ngay ⇒ 60 / 60 / 50 món/phút. Lấy ở pha thực thể, trước khi đoạn tiến. Ô lấy trên băng bị **ép làm đuôi đoạn** → món trong ô là đầu hàng đợi, gỡ O(≤ 4). Tay thường chỉ xét món đầu ô, tay lọc xét lần lượt; chỉ lấy món mà đích nhận về LOẠI. Máy: thành phẩm ở mặt ra (chính trước, phụ phải); kho: đầu FIFO ở mặt xuất (sai loại → chặn đầu hàng); nguồn đều: món tới hạn ở cửa (khởi động lần phát sau). Thả = `offer` như nạp cạnh; ô thả thành đầu đoạn; cổng gộp bộ luật 2 = `hướng·2 + tay dài` (8 cổng, luân phiên như khoá kéo; cổng tay "sẵn" = HOLD hoặc OUT tới hạn). Tay dài: ô trung gian trống / băng; ba ô cùng cao độ (kiểm khi đặt). Gỡ tay đang mang → `lost`.
- **Hầm / Cầu**: lệnh `pair` nguyên tử, 2 ≤ d ≤ 6; quãng d+1 ô logic (d = 5 → 120 tick, 24 chỗ nén, 240/phút); miệng vào chỉ nhận từ sau, miệng ra chỉ xuất trước. Hầm: cùng cao độ, ô giữa không nước / cấm khoan, cao ≥ miệng, cùng trục không chung ô ngầm (khác trục giao được). Cầu: chênh ≤ 1, mặt = miệng cao hơn, ô giữa ≤ mặt, ít nhất một ô nước / thấp hơn, ô cao bằng mặt phải trống và bị giữ chỗ, không hai cầu giao. Gỡ một miệng = gỡ cặp, món trong lòng tính thu hồi (`lost`). `pairTargets` cho bóng ma (ô ra + lý do `range`, `height`, `terrain`, `clearance`, `cross`…). Món trong lòng hầm không vẽ, trên cầu vẫn vẽ.
- **Điện**: cột nối Manhattan ≤ 6 (chênh ≤ 1); máy / nguồn bám cột gần nhất ≤ 2 cùng cao độ (hoà → ô nhỏ hơn); s = min(Q, ⌊Q·S/D⌋), Q = 1200; máy tích s đơn vị / tick, mẻ = ticks·Q, mẻ bắt đầu ở t tích từ t+1. Epoch: công tới t−1 theo tỷ lệ cũ, hẹn `t−1+⌈còn/s⌉`; s = 0 → dừng, giữ công dở. Năng lượng Σ D·s/(Q·20) J cộng theo epoch. `gridPower = false` = cấp sẵn theo kịch bản (màn 4–8, nhịp đúng như giai đoạn 0). Phụ tải: ép 60, lắp 40, dán 60, tách 60 W.
- **Bộ chia** (p0): luân phiên / ưu tiên (thử ngả chọn, rồi luân phiên 2 ngả còn lại; con trỏ chỉ tiến khi fallback thành công) / lọc (món khớp CHỈ ngả chỉ định, chặn đầu hàng; món khác luân phiên 2 ngả kia). Người chơi đổi bằng `config`.
- **Nguồn xung / bến theo vé**: lịch tuyệt đối `{period, phases}` (p2 = chỉ số + 1). Xung: mỗi sự kiện thử giao đúng một lần, tắc → `cnt2` (missedRelease), món không sinh. Vé: tối đa 1 món / tick vé, vé không dùng → `cnt2`.
- **SEAL** 2 lõi + 1 vỏ → 1 màng (60 tick): trừ nguyên tử, kho 4 / 2. **Đồng sản phẩm** (`CRACK` 2 vỏ → tấm trước + mảnh phải, 80 tick): kiểm chỗ cả hai đầu ra trước mỗi mẻ, mặt phụ không nhận nhập. **Băng nhanh** p0 = 1 (10 đơn vị/tick, 400/phút); đổi tốc độ = ranh giới đoạn, khoảng hở theo băng nhận.
- **Cổng** (`ports.ts`): `describePorts` thuần (bóng ma) + `sim.ports(e)` sống (tay hợp lệ, thành phần, s, đầu kia); `sim.check(cmd)` = kiểm mà không áp dụng.
- **Chấm** (`grading.ts`): C, F (+ ô ngầm, nhịp cầu, hình bao), thông lượng `n·1200/N` từng cửa sổ (lấy thấp nhất, từng bến), T_first, P50 / P95 của nhóm xuất phát trong cửa sổ (tick xuất phát qua tay / kho / chia / máy — mẻ lấy tick sớm nhất của nguyên liệu), J, W bình quân, J/món, công suất lắp, s thấp nhất, rảnh theo lý do + % công chuẩn, bảng tay; `layoutCommands` + `coldRun` = giao thức chạy lạnh.
- **Số liệu UI** (`host.ts`, trường tuỳ chọn): bố cục `ext` (p2, tay hợp lệ / đầu kia cặp, thành phần, s) + địa hình; số liệu `ins` (sẵn / quay / giữ / chờ), `power` (S, D, s, số cột / máy / nguồn), `mach` (lý do + tỷ lệ 60 s + % công chuẩn), `sinkx` (tick nhận đầu, vé trống, P50 / P95), `energyJ / powerW`. Bộ đếm theo sự kiện (không duyệt mỗi tick).

### Test — 66 test `tests/world/factory*.test.ts`, 65 đạt
Ca lỗi duy nhất là `factoryRender.test.ts` (tệp chưa commit của agent hiển thị; chỉ dùng hằng số không đổi của lõi).
- `factorySim2` 25: mỗi luật bằng số của đặc tả — 60/60/50, nhịp 10/20, lọc món thứ hai, tranh món, lấy giữa tuyến, HOLD, giao dịch bộ chia, gộp tay + băng; điện s = 800 → 20/phút, 4 800 J/phút, nối / bám / hoà, mất điện 40 tick → trễ đúng 40, brownout theo epoch; hầm 120 tick / 240 / 24 chỗ; cầu + luật lỗi; dốc; ưu tiên 15/27 + con trỏ; lọc; màn 7 (24/chu kỳ, tồn giữa chu kỳ 12); vé đúng tick + hồi quy vé trống; SEAL 12 và 11; đồng sản phẩm bị chặn; băng nhanh 400 / ranh giới 240; cổng.
- `factoryGrading` 5: màn 8 (C = 36, F = 18, 180/phút, T_first ≈ 22 s, cấm khoan → từ chối); màn 10 (240 J/lõi); P95 = 199 tick; chạy lạnh; nhiều bến.
- `factoryDeterminism` 6: fixture vàng rs1 + rs2 (cả noSleep); ảnh chụp v1; fuzz 6 hạt dùng mọi công trình mới — ngủ = không ngủ **từng tick** + số liệu; ảnh chụp giữa chừng (tay đang quay, mẻ dở do thiếu điện, món trong lòng cặp) tiếp tục y hệt; phát lại; trace không đổi băm; bảo toàn món; tăng dần = toàn bộ sau **mỗi** lần dựng.
- `factoryPerf` 2; 23 test cũ giữ nguyên, đạt.

### Hiệu năng (Node 24, laptop này)
| Bố cục | Thực thể | Tick trung vị / p95 |
|---|---|---|
| Thử tải giai đoạn 0 (ngân sách ≤ 2 ms) | 7 010 | 0,08–0,11 / 0,19–0,27 ms |
| Bộ luật 2: 150 / 300 / 600 / 1 200 mô-đun | 5 100 / 10 200 / 20 400 / 40 800 | 0,03 / 0,04 / 0,11 / 0,27–0,33 ms (p95 0,13 → 0,9) |

Dựng toàn bộ 20 k thực thể: 30–40 ms. Dựng lại tăng dần một nét 16 ô: 0,14–0,66 ms (31 ô đi lại). Tính lại lưới điện (≈ 2 400 cột): trung vị 1,6 ms (lần đầu, còn JIT, ~14 ms).

### Lệch so với đặc tả (và lý do)
1. Dựng lại **theo đoạn bị ảnh hưởng** (tập đóng: mọi chuỗi mới chạm vùng nằm trọn trong vùng), không theo chunk 16×16 — mịn hơn, cùng kết quả; cờ `checkTopo` đối chiếu với dựng toàn bộ.
2. Ô lấy của tay = **đuôi đoạn** (tách đoạn) thay cho chỉ mục tổng khoảng cách theo page — đơn giản, O(1), giống luật "ô thả thành đầu đoạn". Hệ quả: thêm một ranh giới đoạn (giao nhận giữa hai đoạn như giai đoạn 0).
3. Điện tính lại **toàn bộ** đồ thị cột khi có lệnh điện (không BFS cục bộ); chỉ máy có s đổi mới tạo epoch nên kết quả trùng cách cục bộ; 1,6 ms ở 20 k.
4. Bộ chia không bị kéo: bộ chia giao cho tay READY (hoặc về tới hạn đúng tick). **Tay dài không lấy từ bộ chia**, **tay không lấy từ nguồn xung** (sự kiện một lần), tay không lấy / thả ở miệng cặp.
5. Tay chỉ lấy món đích nhận về loại ("hai đầu đã có loại cổng hợp lệ"); tay thường vẫn chỉ xét món đầu ô.
6. Máy thiếu điện vẫn BẮT ĐẦU mẻ (trừ nguyên liệu) rồi đứng ở s = 0 → lý do "mất điện"; máy rảnh vì thiếu nguyên liệu tính "chờ nguyên liệu" dù không có điện.
7. Gỡ máy đang chạy (bộ luật 2): nguyên liệu mẻ dở tính thu hồi vào `lost`. `config` của người chơi chỉ đổi bộ lọc tay và chế độ bộ chia.
8. P95: nhóm = món xuất phát trong các cửa sổ đo, theo dõi thêm một cửa sổ; chưa có cờ "P95 chưa đạt trong hạn" theo 95 % số món của nhóm (mẻ ghép làm số món vào ≠ ra) — để luật chấm của từng màn quyết.
9. Chênh cao độ áp cho MỌI chuyển hàng mặt đất (máy → băng cũng cần cùng cao độ / dốc); mặt cầu = miệng cao hơn; ô giữa hầm phải cao ≥ miệng.
10. Bến theo vé chốt vé ở pha hẹn giờ đầu tick (lỗi tìm ra khi viết fixture: chốt trong lượt bến làm vé đã dùng bị tính trống nếu kẻ đưa hàng có id nhỏ hơn; đã có test hồi quy).

### Chưa làm / câu hỏi mở
- Dữ liệu + chấm sao màn 4–12 và công cụ UI mới (`ToolId` / `FactoryUi` chưa đổi; cảnh chưa đọc `ext` / cổng — chờ agent hiển thị).
- Lệnh nguyên tử tổng quát cho blueprint (`batch` vẫn có thể áp dụng một phần); digest mạnh hơn FNV cho máy chủ; IndexedDB / ảnh chụp nhị phân.
- `handMax = 2`, xếp chồng, làn thứ hai: chưa (định dạng còn chỗ).

## Giai đoạn 1 — lắp model (29/11/2026)

Mã: `components/world/factory/factoryModels.ts` (mới: tải + trích hình + vật liệu), `factoryRender.ts` (họ dùng mẫu, kênh animation, đèn, huy hiệu), `factoryGeo.ts` (hình thay thế cho họ giai đoạn 1), `FactoryScene.tsx` (tải nền, bóng ma = LOD1, móc dev); `lib/world/assetVersions.json` thêm 12 dấu `factory/*`. Test `tests/world/factoryRender.test.ts` 9 test (thêm 4).

- **Một họ = một mẫu = 2 lệnh vẽ (gần / xa), kể cả bộ phận động.** LOD0 gộp thân + mọi bộ phận + đèn glow + decal thành MỘT hình; mỗi đỉnh mang `aMeta = (bộ phận, cờ)`. Shader dựng lại chuỗi pivot (vị trí + quaternion nghỉ, cha, kiểu kênh pos / rot / scale, trục — uniform riêng từng mẫu) với `aAnim` (vec4 theo bản sao, ≤ 4 kênh) → lò ép hạ búa, máy lắp kẹp, tay gắp quay / gập / kẹp, rây cát lắc, cửa cuốn, bến kéo cờ + lưỡi quét khi nhận hàng, thước đầy của kho, trạm gió / guồng quay… mà không thêm lệnh vẽ. Bản CPU `partXf` khớp từng bước với GLSL (test so với cây Object3D thật đang chuyển động, có quaternion nghỉ khác đơn vị).
- **Trích GLB**: đọc POSITION / NORMAL qua `getX` (số thực) rồi mới nhân ma trận lá (gồm hệ số giải lượng tử) — test với lá Int16 + ma trận 1/4096. Màu đỉnh RGB giữ, A = vai trò (không phải độ trong; `transparent = false`); Eo Bậc Đá = nhân tỉ lệ màu tuyến tính theo vai trò (`__factoryRender.island("eoBacDa")`, ảnh `shots/p1-glb-desk-c3-near-eobacda.jpg`). Decal (mũi tên ra, ngả bộ chia…) cùng vật liệu thân: alpha cắt từ `decal_atlas`, đẩy 0,004 ô theo pháp tuyến thay polygonOffset; lá cỏ hai mặt bằng chép tam giác lật. Tay lọc = tay gắp + lớp phủ (pivot ghép theo hậu tố).
- **Kênh theo trạng thái** (models.json): `idle / working (key pose theo tiến độ, nội suy giữa hai tick) / blocked / noPower` (`freeze` = giữ), `fill`, `lane` (bộ chia ưu tiên / lọc chỉ ngả cấu hình), `spin`. Chỉ chunk GẦN; bản sao chỉ tính lại khi trạng thái đổi hoặc tư thế động → máy rảnh không tốn. **Giảm chuyển động**: tư thế cố định theo trạng thái (đang chạy = khung giữa chu kỳ), không quay, đèn không nhấp nháy.
- **Đèn trạng thái** = đỉnh glow của chính mẫu (`instanceColor` → phát sáng HDR), bỏ quả cầu đèn bay. LOD1 phần lớn không giữ đỉnh `status` → thêm bát diện 8 tam giác ở chỗ đèn LOD0. Màu giữ ý cũ (vàng rảnh · xanh chạy · đỏ tắc) + xám xanh mất điện + ngọc trung tính (cột, hầm, kho…). Nhấp nháy chỉ khi tắc: **1 Hz, sáng 0,65 ↔ 1** (≪ 3 Hz, tương phản thấp).
- **Không chỉ dựa vào màu**: huy hiệu nổi trên máy (chunk gần, một lệnh vẽ): đĩa tối + vành màu trạng thái + **hình** từ `decal_atlas` — tam giác "!" (tắc đầu ra), phích gạch (mất điện: máy BLOCKED với tiến độ < 1 của bộ luật 2), chữ V vào (máy chờ nguyên liệu).
- **Vật liệu**: toon + dải `GRADIENT` chung (viền mực Ink tính từ độ sâu nên bộ phận động cũng có viền); hạt sơn `paint_grain` chiếu theo trục pháp tuyến trội, 14 % — chỉ thấy khi phóng gần, chi phí đo được ≈ 0 (thử tải phóng 0,15: 8,92 vs 8,97 ms GPU).
- **Loại thực thể giai đoạn 1 đã nối** (`famOf`): tay gắp / tay lọc / tay dài, hầm (miệng ra quay ngược), cầu (+ nhịp cầu sinh cho các ô giữa hai miệng), cột sứ, nguồn điện (> 40 W → Trạm Gió Vòm, còn lại Guồng Máng), máy dán màng → Máy ghép Màng Hai Cổ. **TODO**: CRACK chưa có mẫu riêng (tạm lò ép); kè ba kiểu + cỏ mép nước đã có họ, chờ lõi xuất địa hình dạng thực thể; công trình chưa nâng theo cao độ địa hình (`layout.height`) vì đất vẫn phẳng.
- **Dự phòng**: GLB / manifest lỗi hoặc chưa lên CDN → giữ hình thủ tục (cả bóng ma); họ nào trích lỗi thì riêng họ đó dùng thủ tục. Đã thử: đổi tên `factory_machines.glb` (404) → màn 3 chạy bình thường bằng hình thủ tục, không lỗi JS (`shots/p1-glb-desk-c3-fallback404.jpg`); trả lại tên file.
- Kiểm tra mẫu thật trong test: 21 họ trích được; tam giác LOD0 / LOD1 khớp manifest; mọi công trình (trừ tay gắp với sang ô bên, lòng hầm) nằm gọn trong ô; cổng ra ở (+0,5; 0,1; 0) khớp băng. Trong trình duyệt (màn 1–3, thử tải, bộ luật 2): mặt ra của nguồn / lò ép / máy lắp / bộ chia / tay gắp liền với băng phía +x; công trình xoay theo hướng bằng đúng ma trận yaw của hình thủ tục; miệng hầm vào / ra quay đúng phía.

**Đo** (Chrome headless, Intel Iris Xe, `__perf`; "thủ tục" = `__factoryRender.useModels(false)` cùng phiên). FPS · GPU ms · CPU ms (p95) · lệnh vẽ · tam giác:

| Cảnh | Cỡ | Thủ tục | Model Blender |
|---|---|---|---|
| Màn 1 | 1280×720 | 60 · 8,1 · 2,0 (2,7) · 30 · 4 k | 60 · 8,0 · 1,9 (2,4) · 29 · 5 k |
| Màn 2 | 1280×720 | 60 · 7,8 · 1,5 (2,2) · 30 · 4 k | 60 · 7,9 · 1,4 (2,3) · 29 · 6 k |
| Màn 3 (đã xây) | 1280×720 | 60 · 7,9 · 2,0 (2,8) · 36 · 9 k | 60 · 8,0 · 1,6 (2,5) · 36 · 14 k |
| Thử tải toàn cảnh (7 k thực thể) | 1280×720 | 60 · 9,0 · 2,1 (2,8) · 34 · 113 k | 60 · 9,1 · 2,9 (4,1) · 33 · 377 k |
| Thử tải phóng 0,4 | 1280×720 | 60 · 10,1 · 2,1 (2,8) · 40 · 223 k | 60 · 10,3 · 2,8 (4,1) · 39 · 473 k |
| Thử tải phóng 0,15 | 1280×720 | 60 · 9,2 · 2,3 (3,8) · 33 · 139 k | 60 · 9,7 · 1,9 (3,0) · 32 · 230 k |
| Bộ luật 2, 4 mô-đun (gần) | 1280×720 | 60 · 8,0 · 2,0 (2,7) · 42 · 14 k | 60 · 8,2 · 2,5 (3,1) · 42 · 33 k |
| Bộ luật 2, 96 mô-đun toàn cảnh | 1280×720 | 60 · 9,4 · 2,4 (2,9) · 58 · 135 k | 60 · 11,2 · 3,6 (5,8) · 57 · 608 k |
| Màn 1 | 390×844 DPR 2 | 60 · 1,7 · 1,2 (1,7) · 12 · 4 k | 60 · 1,8 · 1,6 (2,1) · 11 · 5 k |
| Màn 3 | 390×844 DPR 2 | 60 · 1,8 · 1,2 (1,7) · 18 · 9 k | 60 · 1,9 · 1,7 (2,2) · 18 · 14 k |
| Thử tải toàn cảnh | 390×844 DPR 2 | 60 · 2,8 · 1,3 (1,7) · 16 · 108 k | 60 · 4,5 · 1,5 (2,1) · 15 · 372 k |
| Thử tải phóng 0,4 | 390×844 DPR 2 | 60 · 2,4 · 1,3 (1,7) · 16 · 70 k | 60 · 3,3 · 1,7 (2,1) · 15 · 231 k |
| Bộ luật 2, 96 mô-đun | 390×844 DPR 2 | 58 · 2,2 · 1,6 (2,2) · 23 · 61 k | 60 · 4,5 · 1,4 (2,0) · 22 · 404 k |

Lệnh vẽ **không tăng** (cao nhất 57 máy tính / 24 điện thoại, mục tiêu ≤ 150 / ≤ 80): bộ phận động + đèn nằm trong lô của họ, huy hiệu một lô. Tam giác tăng 2–4,5× ở toàn cảnh thử tải vì LOD1 (180–400 tam giác) thay hộp 20–50 tam giác → GPU +0–2 ms (máy tính), +1,7 ms (điện thoại, vẫn ≪ 16 ms). Nếu cần: thêm mức "rất xa" (< 6 px / ô) dùng lại hộp thủ tục.

Ảnh `shots/p1-glb-{desk,phone}-*-{proc,glb}.jpg` (màn 1–3, thử tải toàn cảnh / gần / sát, bộ luật 2 nhỏ `r2s-a/b` + lớn `r2`), `p1-glb-desk-c3-near*.jpg` (gần, hai đảo), `p1-glb-desk-c3-fallback404.jpg`.

**Còn lại**: đèn glow của mẫu nhỏ (≈ 0,1 ô) — ở camera mặc định trạng thái "đang chạy" chủ yếu đọc qua chuyển động; trạng thái xấu có huy hiệu. Kênh "spin theo tải" (trạm gió / guồng) dùng tốc độ nhỏ nhất vì khung chưa gửi mức tải; bộ chia luân phiên không biết ngả vừa chia (khung không gửi) → kim chỉ ở "trước". Khi mẫu GLB đổi phải chạy lại phần `factory/*` của `assetVersions.json` trước khi tải lên CDN.

## Giai đoạn 1 — màn 4–12 + giao diện (29/11/2026)

Đặc tả: `RESEARCH_PHASE1_CODEX.md` §2 (màn), §1.6 (chấm nhiều trục), §3 (UX xây / HUD), §6 (chơi thử mù — thiết kế để qua). Mã: `lib/world/factory/levels2.ts` (9 màn, thuần dữ liệu + hàm thuần), `layoutKit.ts` (dựng bố cục bằng lệnh công khai), `host.ts` (chấm lạnh / bàn thử / biến thể sâu trong Worker), `components/world/factory/FactoryUi.tsx` + `factoryState.ts` + `factory.css` (HUD), `components/world/factory/overlays/` (lớp phủ cảnh + lưới địa hình). Test: `tests/world/factoryLevels2.test.ts` (20 test).

### Nguyên tắc chung (mọi màn 4–12)
- **Ba sao độc lập**, giữ qua các lượt: ★1 qua hợp đồng (chạy LẠNH, cửa sổ thấp nhất) · ★2 tối ưu (ngưỡng của màn, thường "hoặc" hai đầu Pareto) · ★3 hiểu cơ chế (chạy **biến thể** với dự đoán cho CHÍNH bố cục của mình — đáp án do mô phỏng tính — rồi trả lời đúng câu "vì sao"; dự đoán sai vẫn lấy được sao sau khi sửa mô hình, như §1.6). Dự đoán / dự đoán biến thể ĐẦU TIÊN được lưu để tự đối chiếu.
- **Dự đoán có bàn thử**: đáp án mỗi câu dự đoán = số đo của một bàn thử trên lõi thật (`bench.run`), test khẳng định khớp. Trong game: chọn đáp án → "Chạy bàn thử" (Worker) → "Bàn thử đo: 60 kiện/phút · đúng dự đoán".
- **Chấm hợp đồng = chạy lạnh** (`runContract`): bản đồ khoá (+ biến thể) + bố cục chỉ gồm công trình (`layoutCommands`, thứ tự ô) → khởi động cố định → các cửa sổ liên tiếp → chỉ tiêu = cửa sổ THẤP NHẤT; ca kịch bản (mất một cột, đóng một hành lang) chạy kèm. Trước khi chạy: `validateLayout` (chỉ lệnh place / pair, đúng công cụ của màn, kho đúng 24, nguồn điện đúng 40 / 80 W, bộ chia đúng chế độ đã mở, không khoá, không p2) + giới hạn số lượng của lõi.
- **"Vì sao" trích số đo của người chơi** (`why(ctx)`): vd. màn 6 "Đo: lõi 15, cát dư 27 (= 42 − 15), máy bận 100%". Mỗi màn có công thức một dòng (trung lập ngôn ngữ), câu chuyển giao, gợi ý sau 2 lượt chưa đạt.
- **Biến thể sâu (đại học)** có mục tiêu ĐO ĐƯỢC: "play" (chơi bản đồ biến thể rồi kiểm), "quiz" (trả lời, mô phỏng kiểm chứng), "bests" (dựa trên kỷ lục từng trục).

### Thay đổi lõi (giữ nguyên bộ luật 1, fixture vàng)
- `TER.SLOT` (cờ địa hình mới, bit 4 của `tflags` — đã nằm trong băm / ảnh chụp, không đổi định dạng): "ổ chỉ nhận tay" — `validate` từ chối mọi loại khác tay gắp (`err "slot"`), cặp vượt không đặt miệng lên ổ. `TerrainRect.slot`.
- `grading.ts`: vé trống tính TRONG cửa sổ đo (trước: cộng cả lúc khởi động); `sampleStock` → `inventory.peak / avg` (màn 7); số lần thả của từng tay theo từng cửa sổ (`perWindow`, màn 4 sâu).
- `levels.ts`: `ToolId` + `toolCmd` thêm tay thường / lọc / tầm xa, hầm, cầu, cột, Gió 80 W, Guồng 40 W, máy dán.
- `host.ts`: tin `grade` / `bench` / `deep` (chấm trong Worker, trả `graded / benched / deeped`), `init` có `mode` (hợp đồng / biến thể / sâu) + `keep` (giữ bố cục, báo số lệnh bị bỏ ở bản đồ mới); phát lại kiểm băm áp cả bố cục giữ lại.

### Bảng màn

| # | Màn · cỡ | Ý chính (insight) | Ba kiến trúc tham chiếu (số đo chạy lạnh) | Sao ★1 / ★2 / ★3 | Lách đã chặn | Biến thể sâu (đại học) |
|---|---|---|---|---|---|---|
| 4 | **Nhịp Qua Khe** · 24×17, Bến Bình Lưu | Thiết bị chuyển giao có công suất riêng: một tay 60/phút (10 + 10 tick) → cần ≥ 2 ổ cho 120; cộng song song, hướng gắp | Chia 2 ngả: 120 · C 44 · F 33 · P95 25,5 s · Tuyến nối tiếp dọc 2 ổ: 120 · **C 37** · F 29 · Ba ngả đều tới 3 ổ: 120 · C 61 · F 46 (dư 60/phút công suất — chỉ bố cục này nhận đủ 150 ở biến thể) | ≥ 110 cả 2 phút / ≥ 118 và C ≤ 40 / biến thể nguồn 150 (2 tay → 120, 3 tay → 150) + "30/phút dư ở đâu?" | Băng qua vách (ổ chỉ nhận tay — lõi), tay dài (không có trong màn), tay đặt trên vách (ô không xây), 2 tay một ổ, tay thứ 4 (giới hạn) | Nguồn 150, 3 tay: ≥ 148 và chênh số lần chuyển giữa ba tay ≤ 1 mỗi phút (chia đều đạt; nối tiếp 60/60/30 trượt) |
| 5 | **Màu Đi, Màu Ở** · 26×17 | Lọc = thao tác LẤY; tuyến chính vẫn chạy; tay THƯỜNG lấy món đầu bất kể loại → trộn lại → kẹt | Một tay lọc cát cạnh tuyến: 30/30 · C 37 · F 32 · Ngõ cụt hai tay lọc đối diện: C 39 · **F 29** · Lọc KIỆN ra, cát đi thẳng: C 37 · F 32 | mỗi bến ≥ 29 / cả hai 30 với ≤ 1 tay lọc / biến thể cát 40 (cả ba theo kịp: trần tay 60 > 40) | Khu nguồn khoá (không lấy trước điểm trộn), bến chỉ nhận qua băng dẫn (không đặt tay thẳng vào bến — kẽ "tay chỉ lấy món đích nhận"), tay thường thay tay lọc (test: kẹt, 0/phút) | Logic Boolean: 4 ca (khớp × đích còn chỗ) chạy trên lõi: lấy-thả / lấy-giữ / đi qua / đi qua; đạt 4/4 + bảo toàn món |
| 6 | **Phần Nước Giữ Lại** · 24×15 | Ưu tiên ngả ra: cấp nhu cầu ưu tiên trước rồi mới dư; kho vào 2 chỗ | Bộ chia ưu tiên sát máy: 15/27 · C 40 · Tay gắp lấy cát từ tuyến: 15/27 · C 41 · Chia đều 3 ngả: 14/28 · C 66 | lõi ≥ 14 & cát ≥ 26 / 15 & 27 với ≤ 1 thiết bị phân phối / biến thể nguồn 24: **ưu tiên → 15/9, luân phiên 2 ngả → 12/12, 3 ngả → 8/16** (ở nguồn 42 ưu tiên và luân phiên 2 ngả CÙNG 15/27 — chỉ biến thể tách được) | Bộ chia lọc chưa mở (kiểm bố cục), kho sức chứa lạ, kho có hàng sẵn (chạy lạnh bắt đầu rỗng) | TOC: nguồn 60 + thêm MỘT lò ép: ≥ 29 lõi và ≥ 29 cát dư (ưu tiên → máy 1, dư luân phiên máy 2 / bến) |
| 7 | **Mẻ Hàng Đêm** · 24×15 | Đệm cần = chênh LŨY KẾ lớn nhất giữa phát và nhận (24 − 12 = 12), cộng hàng đang đi trên băng | Kho gọn: 24/24 · F 2 · tồn đỉnh 13 · Băng vòng 4 ô: F 4 · tồn đỉnh 16 · Hai hàng chờ qua bộ chia: F 12 · tồn 15 (hai ô băng thẳng: 19/chu kỳ + 5 phát hụt/chu kỳ) | ≥ 23/24 mỗi chu kỳ (5 chu kỳ, 0 phát hụt) / 24/24 với F ≤ 4 / biến thể 18 kiện trong 6 s: tồn đỉnh vẫn ≈ 12 (+ hàng trên băng: kho 12, vòng 18) | Cửa sổ khớp đầu chu kỳ (test), tồn có sẵn (đo "nóng" ≠ chạy lạnh), vé trống chỉ tính trong cửa sổ | M/D/1 + Little: 8 hạt giả Poisson (36/phút, ρ = 0,6), tay phục vụ 20 tick; dự đoán Wq (0,75 s) + mô phỏng kiểm |Lq − λWq| ≤ 0,05 |
| 8 | **Qua Vai Đá** · 28×15, Eo Bậc Đá | Địa hình đổi đường + tồn trên đường, không đổi dòng: min(180, 240); cặp tâm d = d + 1 ô logic | Hầm: 180 · **T₁ 22 s** · C 36 · F 18 · Cầu hàng 3: T₁ 30 s · C 40 · F 26 (bị trội) · Dốc hàng 12: T₁ 32 s · **C 32** · F 32 | ≥ 179 / T₁ ≤ 24 s HOẶC C ≤ 32 / biến thể cấm khoan (hầm bị từ chối, cầu / dốc vẫn 180) | Luật cặp của lõi (cầu trên đất liền → "terrain", hầm qua cấm khoan → "terrain"), cạnh chênh cao chỉ qua dốc tác giả đặt | Pareto: có CẢ hai chứng chỉ C ≤ 32 và T₁ ≤ 24 s từ kỷ lục (không bố cục nào có cả hai: Dijkstra theo chi phí ≠ theo độ dài) |
| 9 | **Đường Dây Qua Mù** · 27×15 | Vùng cấp cục bộ phải LIÊN THÔNG tới nguồn: vùng cấp → liên thông → đủ watt | Dây thẳng qua nước: 4 cột (tối thiểu) · mỗi cột là điểm khớp · Vòng vai Bắc: 5 cột · Hai nhánh dự phòng: 9 cột · mất bất kỳ cột vẫn 15 | ≥ 15 / ≤ 4 cột HOẶC chịu mất bất kỳ một cột / biến thể: cột gần trạm nhất đổ (dây thẳng → 0, dự phòng → 15) | Tự đặt nguồn điện (không có trong màn), cột trên nước (lõi), băng không dẫn điện | Lưới chịu lỗi đơn: ≥ 15 ở MỌI lượt chạy lạnh xoá một cột; tối thiểu số cột (2-liên thông đỉnh) |
| 10 | **Chia Một Luồng Gió** · 28×17 | Thiếu điện làm chậm TỶ LỆ trong một mạng: s = min(1, S/D); 80/120 → 20 lõi | Một mạng + Guồng 40 W: 30 · W mới 40 · Hai mạng 80 + 40: 25 · Hai mạng 80 + 80: 30 · W mới 80 | ≥ 25 / 30 với nguồn MỚI ≤ 40 W / biến thể trạm còn 40 W (một mạng → 20, 80/40 → 20, 80/80 → 25) | Nguồn điện watt lạ (kiểm bố cục), máy khoá | Lịch gió 80 → 40 → 80 W (kịch bản theo tick) + một Guồng: ≥ 19 ở phút gió yếu, ≥ 29 sau 30 s hồi phục |
| 11 | **Màng Hai Dòng** · 32×16 | Giới hạn công thức = min(lõi ÷ 2, vỏ ÷ 1, máy) = 12; máy chờ VỎ, 6 lõi/phút dư | Hai tuyến riêng một máy: 12 · tải 60 W · C 66 · Tuyến trộn + 2 tay lọc, lõi dư về bến thu hồi: 12 · 60 W · C 77 · Hai máy + hầm cắt chéo: 12 · 120 W · C 139 | ≥ 12 / 12 với tải lắp ≤ 60 W / biến thể 22 lõi + 18 vỏ (một máy → 11; hai máy chia lượt → 10: lệch cặp 2:1 từng máy) | Máy thừa không nối điện vẫn tính tải lắp, bến thu hồi không cộng hợp đồng | LP + thiết bị nguyên: 54 lõi + 24 vỏ, 2 máy trên 80 W (s = 800, trần 26⅔) → ≥ 24/phút |
| 12 | **Ba Lối Ra Biển** · 40×20 | Một lát cắt giới hạn cả mạng: gộp một lối = 240; hai luồng độc lập = 360 | Bắc + giữa: 360 · **F 77** · C 91 · Giữa + Nam: F 73 · C 105 · Ba hành lang: F 125 · C 163 · đóng từng hành lang 330 / 360 / 330 | ≥ 358 / F ≤ 77 HOẶC ≥ 328 khi đóng bất kỳ hành lang / biến thể đóng hành lang giữa (2 lối → 180, 3 lối → 360) | Chỉ 3 hàng vượt được (bờ cách 7 > tầm 6), đếm đúng bến sau lát cắt | Max-flow / min-cut + sự cố: min(Q đóng Bắc, giữa, Nam) ≥ 328 |

Cả ba kiến trúc / màn dựng bằng lệnh công khai (`layoutKit`), đều qua hợp đồng; ≥ 2 điểm (C, F) khác nhau / màn; sao tối ưu đạt được nhưng loại ít nhất một kiến trúc ở màn 4–11 (màn 12: hai đường khác nhau tới cùng sao — F nhỏ hoặc độ bền).

**Thiết kế lại so với Codex (và lý do)**
- Màn 4: "ổ chỉ nhận tay" cần luật lõi → thêm `TER.SLOT` (vách 1 ô + ổ; không có cờ thì băng xuyên ổ 240/phút, mất bài).
- Màn 5: lõi cho tay (kể cả tay thường) chỉ lấy món mà ĐÍCH nhận về loại → tay thường đặt thẳng vào bến một loại thành bộ lọc miễn phí, tay lọc vô nghĩa. Bến được đặt sau **băng dẫn khoá** (ô quanh bến không xây) + khoá khu nguồn (không lấy trước điểm trộn). Kiến trúc "hai mô-đun sau bộ chia" của Codex bất khả trên mặt phẳng (hai luồng ra phải cắt nhau, chưa có hầm) và pha luân phiên tách loại "may rủi" (kẹt ở biến thể 40) → thay bằng "lọc KIỆN ra, cát đi thẳng" (quyết định loại nào đi / loại nào ở — đúng tên màn).
- Màn 6: ở nguồn 42 luân phiên 2 ngả cũng ra 15/27 (máy đầy → luân phiên tự dồn sang ngả kia) → ★2 không phân biệt được; sự khác biệt ưu tiên / luân phiên chỉ lộ ở nguồn 24 → đặt làm biến thể ★3 (đáp án tính theo bố cục người chơi).
- Màn 7: bàn thử đặt kho SÁT bến (như đặc tả "bỏ qua chiều dài băng"); trong bãi thật tồn đỉnh = 12 + hàng trên băng → câu biến thể dùng tồn đỉnh ĐO được của bố cục người chơi.
- Màn 9: chỉ tiêu ≥ 15 với số đo 15,0 (ngưỡng 14,9 tránh làm tròn).
- Màn 10: dây ra bến dựng sẵn (khoá) để bài tập trung vào điện; thêm biến thể "trạm còn 40 W".
- Màn 11: kiến trúc trộn dùng hai tay lọc + bến thu hồi lõi (đúng đặc tả mục "cấu hình trộn bền vững"); hai máy cần hầm cắt chéo (lõi xuống / vỏ lên).

### Giao diện
- **Thanh công cụ theo nhóm** (Xem · Băng · Chia · Tay ▸ thường / lọc / tầm xa · Vượt ▸ hầm / cầu · Cột · Nguồn ▸ Gió 80 W / Guồng 40 W · máy · Gỡ): nhóm nhiều loại mở **dải biến thể** phía trên thanh (chạm lại nút nhóm); tay lọc có chip **món lọc**. Phím 1–9 = nhóm (bấm lại = đổi loại), E / Q xoay vòng mọi công cụ (tay cầm D↑ / D→), **C** đổi cấu hình (bộ chia đang chọn: luân phiên → ưu tiên trái / trước / phải; tay lọc: món; công cụ tay lọc: món sẽ đặt) — không cần chuột.
- **Hầm / cầu hai đầu**: chạm miệng vào → cảnh tô xanh mọi ô ra hợp lệ theo 4 hướng (đỏ mờ = không hợp lệ), trỏ vào ô ra hiện **lý do của lõi** ("✕ Nền giữa không hợp…", "✓ tâm cách 5 · 6 ô logic = 6 s") — dùng chính `checkPair` của lõi qua bộ chuyển gương lưới; chạm ô ra (cùng hàng / cột) → lệnh `pair` nguyên tử; chạm lại miệng vào / Esc = huỷ. Hoàn tác gỡ / đặt lại cả cặp.
- **Thẻ cấu hình** ngay trên thẻ công trình: bộ chia (Luân phiên / ★Trái / ★Trước / ★Phải — chỉ chế độ màn đã mở), tay lọc (chip món).
- **Quan sát**: nút / phím V xoay vòng tắt → Dòng hàng → Điện (màn có lưới). Lớp Điện: dây theo mạng (màu), hình thoi vùng cấp (Manhattan ≤ 2), nhãn "80 / 120 W · 66,7%" mỗi mạng, "⚡✕ chưa nối" ở máy ngoài vùng; HUD góc phải tóm tắt mạng (xanh đủ / vàng thiếu / đỏ không nguồn).
- **Thẻ công trình (thanh tra)**: máy — công thức, `S/D W · 4,0 s → 6,0 s/mẻ`, trạng thái (Chạy / Chạy chậm / Mất điện / Đầu ra đầy / Chờ), thanh lý do rảnh 60 s (chạy · chờ hàng · đầy · mất điện); tay — trạng thái (Sẵn sàng / Đang quay / Giữ hàng · chờ đích / Chờ món), tầm, nhịp, số lần chuyển, quét bị chặn; cặp vượt — vai, d + 1 ô logic; cột / nguồn — mạng S / D; bến — vé trống.
- **Thẻ dự đoán** + chip **bàn thử** (đáp án đo trên lõi).
- **Thẻ kết quả nhiều trục**: ★ ba sao độc lập, 2 trục ghim của màn (vd. màn 8: Món đầu tới bến + Vật tư C) kèm "kỷ lục mới / kỷ lục …", dòng số đo + đối chiếu dự đoán, "vì sao" trích số đo + công thức; tab **So sánh** mở mọi trục áp dụng (thông lượng, ca xấu nhất, C, F, T₁, P95, tồn đỉnh, phát hụt, số tay, số cột, nguồn mới, tải lắp, J/món, máy rảnh) với kỷ lục cá nhân + dải mốc (● bạn · ◆ ba lời giải kiểm chứng) — chỗ cho histogram máy chủ (mở khi ≥ 30 kết quả); tab **Tiếp**: câu chuyển giao + mô tả ★2 / ★3. Nút ★3 (biến thể: hỏi dự đoán cho bố cục của bạn → đổi chế độ, giữ bố cục → chấm → câu "vì sao"), **Sâu** (biến thể sâu), Màn tiếp.
- **Chọn màn** 1–12 theo đảo (Bến Bình Lưu 1–7, Eo Bậc Đá 8–12) + Xưởng tự do; mở khoá theo màn trước.
- Lưu cục bộ `world.factory.v1` thêm `p2`: cờ qua / tối ưu / hiểu / sâu, kỷ lục từng trục (chỉ lượt đạt), dự đoán đầu tiên.

### Lớp phủ cảnh (không sửa FactoryScene / factoryRender / factoryGeo)
- `overlays/terrainMesh.ts`: `buildTerrainChunks(src, { elevate, step = 0,65, base, chunk = 16 })` → một BufferGeometry gộp / chunk 16×16, màu đỉnh toon (một lệnh vẽ / chunk, dựng lại theo tập chunk). `elevate: true` = bậc thật (mặt trên (h − base)·0,65, vách đứng, dốc); `elevate: false` (đang dùng trước tích hợp) = phủ màu ô thấp + gờ sơn ở mép đổi bậc, khối nhô cho đá / vách, dải sáng ở cạnh dốc, khung vàng ở ổ chỉ nhận tay, vạch chéo ở đá cấm khoan.
- `overlays/FactoryOverlays.tsx`: `TerrainLayer`, `FallbackEnts` (tự tắt cho loại mà `factoryRender.famOf` đã có họ — hiện agent hiển thị đã có họ GLB cho tay / hầm / cầu / cột / nguồn nên phần này không vẽ gì), `PowerLayer`, `PlacementGhost` (ô ra hầm / cầu + lý do, ô lấy / thả của tay), `HoverTracker`.

### Kiểm thử
- `tests/world/factoryLevels2.test.ts` — **20 test**: danh mục đủ dữ liệu song ngữ; bố cục rỗng không đạt ở cả 9 màn; đáp án dự đoán = bàn thử; 27 lời giải tham chiếu đúng số kỳ vọng + đều qua + ≥ 2 điểm (C, F) / màn; sao tối ưu đạt được nhưng không tầm thường; một test riêng / màn (luật then chốt + biến thể + biến thể sâu); 6 test chống lách: **tồn có sẵn** (đo "nóng" có hàng sẵn ≠ chạy lạnh), **kho làm nguồn vô hạn** (sức chứa lạ bị chặn, kho chuẩn chạy lạnh bắt đầu rỗng), **công cụ / lệnh ngoài màn** (nguồn, bến, máy, băng nhanh, khoá, p2, lệnh param, vượt giới hạn), **lạm dụng cửa sổ / đổi bố cục giữa lúc đo** (bố cục đóng băng, khởi động cố định, phút thấp nhất, cửa sổ màn 7 khớp chu kỳ), **rảnh giả / máy thừa** (tải lắp tính mọi máy), **tay gắp lách vách** (tay trên vách, hai tay một ổ, tay dài / băng qua ổ, lấy trước điểm trộn, tay thả thẳng vào bến).
- Toàn bộ `tests/world/factory*.test.ts`: **90 / 90 đạt** (fixture vàng rs1 + rs2, ngủ = không ngủ, ảnh chụp, phát lại không đổi — cờ SLOT chỉ ở màn mới).

### Trình duyệt (`/world/preview?p=b1`, Chrome headless GPU thật, đầu vào THẬT qua CDP)
Mỗi màn: chọn màn bằng bảng chọn → chạm đáp án dự đoán → "Chạy bàn thử" (đúng số) → xây trọn một lời giải tham chiếu bằng chuột / phím (kéo băng theo đoạn, phím số / dải loại để chọn công cụ, R xoay, nhấp đặt, hầm / cầu chạm hai đầu, chạm bộ chia → chip ★Trước, chip món lọc) → Enter chấm → So sánh → (máy tính) ★3 biến thể → câu "vì sao". **Cả 9 màn đạt + tối ưu trên máy tính; màn 4 và 8 đạt trên 390×844 bằng chạm** (chạm–chạm băng, chạm hai đầu hầm). Không lỗi JS, không cuộn (trang, thẻ, tràn khung = 0).

| HUD phủ (lưới 8 px) | Dự đoán | Đang xây | Kết quả | So sánh | Biến thể |
|---|---|---|---|---|---|
| 1280×720 (9 màn) | 14–18% | **9–14%** | **25–30%** | 25–28% | 30–34% |
| 390×844 màn 4 / 8 | 32 / 34% | **23,3 / 21,7%** | **32,3 / 32,1%** | 34,1 / 33,9% | — |

(Điện thoại: thẻ kết quả ẩn hàng công cụ + dòng mục tiêu, "Vì sao" thành tab riêng, So sánh 4 trục; thẻ dự đoán là bước trước khi xây — vẫn ~1/3 màn như giai đoạn 0.)

Ảnh: `shots/p1-lv{4…12}-desk-{a-predict,b-built,c-result,d-compare,e-variant}.jpg`, `shots/p1-lv{4,8}-phone-{a…d}.jpg`.

### Tích hợp FactoryScene (chờ agent GLB xong — không sửa trong lượt này)
Hiện lớp phủ được gắn TẠM là anh em của cảnh trong `components/world/WorldClient.tsx` (`<FactoryScene /><FactoryOverlays />`). Khi tích hợp:
1. `FactoryScene.tsx`: thêm `import { FactoryOverlays } from "./overlays/FactoryOverlays";` và dòng `<FactoryOverlays />` ngay sau `<Batches />` trong nhóm gốc của `FactoryScene()`; bỏ hai dòng tạm trong WorldClient (import + fragment).
2. **Cao độ thật**: ở bản đồ bộ luật 2 thay đất phẳng (`landMergedGeo` trong `Island`) bằng `buildTerrainChunks(src, { elevate: true })` (mỗi chunk một mesh, `terrainMaterial()`), rồi trong `TerrainLayer` đổi `elevate: false → true` (hoặc bỏ TerrainLayer). Nâng mọi công trình / món / bóng ma theo `y = (height[ô] − terrainBase(src)) · 0,65` (`factoryRender` ma trận + `aOff` món; ô dốc nội suy). Tia chọn ô: giao y = 0 → tra cao độ ô → giao lại ở y của ô đó (InputController và `HoverTracker` trong overlays).
3. `BuildCursor`: công cụ mới đang rơi vào bóng ma "assemble" — thêm họ bóng ma cho tay (cần + ô lấy / thả đã có trong `PlacementGhost`), cột (hình thoi vùng cấp), nguồn điện, máy dán; khi công cụ là hầm / cầu thì không vẽ bóng ma khối (PlacementGhost vẽ ô ra).
4. Cần tay theo tiến độ lõi: frame `ents[ix+1]` (0 rảnh / 1 quay / 2 giữ) + `ents[ix+2]` (0 → 0,5 quay ra, 0,5 → 1 quay về; giữ = 0,5) + `ents[ix+3]` (món trên tay) — mẫu ánh xạ trong `FallbackEnts/Inserter`.
5. Lớp Điện đọc `useFactory.power` (không dùng chung cờ `overlay` dòng hàng — `overlay` vẫn là boolean cho cảnh).

### Còn mở
- Histogram phân bố người chơi cần máy chủ (đang là chỗ giữ: kỷ lục cá nhân + mốc 3 lời giải kiểm chứng); chấm sao vẫn cục bộ.
- Tay cầm: chọn công cụ / đổi loại (E / Q, số), cấu hình (C), đặt (Ⓐ) đủ; nút trong thẻ kết quả vẫn cần con trỏ / chạm (chưa có điều hướng tiêu điểm bằng D-pad). Chưa thử tay cầm thật.
- Bàn thử chạy headless trong Worker (hiện số) — chưa có cảnh bàn thử dựng riêng cạnh bãi như §2 mô tả.
- Màn 7 biến thể sâu (M/D/1) chạy 8 × 35 phút mô phỏng trong Worker (~1 s) — nên báo tiến độ. Màn 5 sâu chạy 4 bàn vi mô.
- Chơi thử mù §6 chưa chạy (thiết kế để qua: mỗi màn ≥ 3 kiến trúc đạt bằng UI công khai, lý do lỗi hiện tại điểm lỗi).


## Giai đoạn 1 — model lượt 2 (29/11/2026)

Lượt đánh bóng thứ hai cho bộ model Bến Bình Lưu, vẫn **hoàn toàn bpy / bmesh** (không asset ngoài, không công cụ sinh 3D), thiết kế gốc. Hợp đồng với renderer giữ nguyên: cùng cách đặt tên node (`<id>`, `<id>_<pivot>`, `<id>_<pivot>_m`, `<id>_glow`, `<id>_decal`, `<id>_LOD1`), cùng lược đồ `models.json` (thêm khoá `revision: 2`, `conventions.normals`, `conventions.statusLamp`), cổng ở vị trí cũ, +X là đầu ra, pivot ở tâm ô trên mặt đất.

**Toàn bộ mẫu** (theo RESEARCH_RENDER_CODEX.md §5):
- **Pháp tuyến kiểu Weighted Normal + Face Strength** (tự tính trong script, ghi bằng `normals_split_custom_set`): mặt lớn giữ phẳng, mặt vát là "mặt yếu" nên nội suy giữa hai mặt kề, toon bắt một vệt sáng mềm ở cạnh; trụ / tiện / ống ≥ 6 cạnh liền mặt; khối phẳng chỉ liền khi gãy < 31°. Mép vát thân máy tăng lên 26–34 mm (cạnh tạo silhouette), chi tiết giữ 3–8 mm.
- **AO đỉnh nướng theo phần**: thân tĩnh chỉ bị che bởi thân tĩnh; mỗi bộ phận động nướng riêng (che = thân + chính nó), nên vùng tối không dính sai khi kẹp mở hay búa hạ. Bán kính 0,26 ô, sức 0,5, 24 tia.
- **Đèn trạng thái mới** (`status_lamp`): chụp phát sáng Ø 0,16–0,18 ô nằm trong vỏ đèn (chân tối + vành thép), có đế (`pod`) khi đặt trên mép hay mặt cong. Lượt 1 chỉ Ø ≈ 0,07 ô. Đặt ở điểm cao hoặc góc trước: "vương miện" trên xi lanh lò ép và trên mũ máy ghép; nóc mái kho phát (lượt 1 đèn nằm khuất dưới mái); cột tín hiệu ở máy lắp, cao hơn mái kẹp; tủ điều khiển ở góc trước của mỏ cát và máy tách. Đo trên GLB đã trích: lò ép 0,184 · máy tách 0,180 · tay gắp 0,164 · vòng đèn bến 0,32 ô. Ở camera 30 m giờ thấy rõ chấm sáng trên từng máy (`p1-models2-30m.jpg`).
- **Chi tiết phụ** có tiết chế: bu lông ở góc đế, lưới thông gió (lòng tối và nan nghiêng), ống dầu / cáp, đường ghép tấm. Mặt khuất của khối ốp bị bỏ (`box(drop=…)`) để không tốn tam giác.

**Mẫu làm lại / mới**:
- **Miệng Hầm Đá** (`tunnel`, mới `tunnelExit`): cổng vòm đá xếp sâu 0,2 ô gồm 5 viên nêm, đá khoá kem mang đèn và hai chân đá. Lòng hầm tối (màu `void`, LOD1 giữ lâu), viền vàng an toàn chạy theo cung miệng, tường cánh có mũ vàng và dải cảnh báo, băng dốc xuống. Lưng là ba tầng đá xếp lùi bậc, mạch đứng so le, rêu mỏng trên mặt bậc (lượt 1 là gò rêu xanh khó đọc). **Vào**: hai chữ V vàng chỉ VÀO miệng. **Ra**: chữ V sáng chỉ RA. Hai mẫu cùng khung (miệng ở −X), renderer vẫn quay miệng ra 180° như cũ. LOD1: cả vòng đá thành 2 khối nửa vòng, bỏ rèm (tư thế rảnh = rèm cuộn).
- **Kè Vai Đá** ×3: 4 vỉa basalt dày mỏng xen kẽ, lồi lõm so le, có mạch đứng thưa; đá mũ vát mép 34 mm (bắt highlight ở mép bậc); dải sơn vàng trên mặt đá mũ (mốc đổi bậc); thước mực vàng / tối trên kè thẳng.
- **Bến Nhận Cổng Cẩu** (`sink`): bệ vuông viền vàng, phễu nhận vuông lòng tối ở giữa (miệng nhận nhìn rõ từ trên), bốn chữ V trỏ vào từ bốn mặt. Cổng cẩu chéo hai chân ôm phễu; đầu đếm trên dầm mang **vòng đèn nhận** quanh thân và mặt số `counter` trên nóc. Tay quét ngang dưới đầu đếm (kênh `scanBlade` đổi sang quay trục đứng ±0,6 rad), cột cờ ở góc. Cổng / pivot / kênh giữ tên.
- **Cọc Neo và Cỏ Mép Nước**: 6 thẻ lá to hơn, xoè (3 cụm lá + 3 bụi cỏ). Thêm 4 bông hương bồ (cuống mảnh, bông nâu), cuộn thừng trên cọc cao, dây chùng nối hai cọc, đốm hoa đỏ / kem. Lá vẫn ≤ 6 thẻ, vì renderer nhân đôi mặt lá và test cho phép +12 tam giác.
- **Cầu**: nhịp có hai dầm hộp xanh với mũ kem và giằng chéo sơn, lan can cột hộp, tay vịn ống vàng liền qua mép ±0,5 (bỏ mặt đầu để ghép nhịp không lộ mạch). Đầu cầu có trụ đầu cầu vuông mang đèn, cột hộp, tay vịn ống, thanh giữa.
- **Máy Tách Vỏ Bánh Đà** (`cracker`, mới, công thức `CRACK`: 2 vỏ → tấm + mảnh): phễu chữ V mở trên nóc, gân răng dọc ở hàm tĩnh, hàm động treo trục ở mép, vỏ chờ nghiền ở đáy. Bánh đà lớn bên trái (+Y) nối mô-tơ bằng dây đai. Đầu ra chính phía trước (mũi tên vàng + số 1); đầu ra phụ bên phải (máng dốc, cửa lật, mũi tên nhỏ + số 2); vào ở sau. Cổng: `port_in` (−0,5; 0,1; 0), `port_out` (0,5; 0,1; 0), `port_out2` (0; 0,1; 0,5) hướng +z (three) = mặt phải. Kênh: `jaw` (rot x, 3 nhịp nghiền mỗi mẻ, `noPower` freeze), `flywheel` (`spin 1,2 vòng/s` khi chạy, `stop` khi tắc), `sideGate` (mở ra ngoài ở 86–98 % mẻ).

| Mẫu | LOD0 lượt 1 → 2 / ngân sách | LOD1 lượt 1 → 2 / ngân sách |
|---|---:|---:|
| `crateSrc` | 633 → 781 / 800 | 207 → 202 / 210 |
| `sandSrc` | 769 → 979 / 1000 | 256 → 246 / 260 |
| `press` | 881 → 1085 / 1150 | 281 → 293 / 300 |
| `assembler` | 1015 → 1271 / 1300 | 325 → 312 / 330 |
| `fuser` | 1143 → 1343 / 1400 | 360 → 324 / 360 |
| `cracker` (mới) | — → 1274 / 1300 | — → 313 / 330 |
| `inserter` (+ lọc 56 / 13) | 574 → 702 / 760 | 192 → 192 / 200 |
| `longInserter` | 578 → 776 / 900 | 212 → 219 / 220 |
| `splitter` | 511 → 623 / 680 | 177 → 162 / 180 |
| `chest` | 549 → 691 / 720 | 187 → 172 / 190 |
| `sink` | 734 → 942 / 1000 | 277 → 276 / 280 |
| `tunnel` | 584 → 684 / 700 | 176 → 171 / 180 |
| `tunnelExit` (mới) | — → 684 / 700 | — → 173 / 180 |
| `bridgeHead` | 618 → 782 / 825 | 190 → 198 / 200 |
| `bridgeSpan` | 166 → 322 / 330 | 80 → 78 / 80 |
| `windStation` | 1128 → 1270 / 1520 | 394 → 393 / 400 |
| `waterWheel` | 894 → 954 / 1000 | 268 → 257 / 270 |
| `pole` | 336 → 414 / 425 | 81 → 96 / 100 |
| `terraceWall` / `Outer` / `Inner` | 210 / 220 / 232 → 226 / 240 / 224 / 300 | 70 / 70 / 72 → 70 / 72 / 68 / 72 |
| `mooringReeds` | 260 → 324 / 325 | 64 → 70 / 70 |
| **Tổng 21 mục cũ** | **12 091 → 14 689** (+21 %) | **3 952 → 3 884** |
| **Tổng cả 23 mục** | **16 647** | **4 370** |

Ngân sách LOD0 nâng tối đa +25 % so với danh mục (§3). LOD1 giữ ngân sách cũ; hai mẫu mới có ngân sách riêng. File sau meshopt: `factory_machines.glb` 421 KiB (lượt 1: 340), `factory_infra.glb` 250 KiB (lượt 1: 211); cộng texture ≈ 0,84 MiB, dưới ngân sách 4 MiB. `lib/world/assetVersions.json`: chỉ 3 dấu `factory/*` đổi.

**Ảnh** (EEVEE, toon 3 nấc, viền mực, 56°; lượt 1 giữ ở `p1-models-*.jpg` để so): `shots/p1-models2-lod0.jpg`, `shots/p1-models2-lod1.jpg`, `shots/p1-models2-poses.jpg` (thêm hàng máy tách và bến nhận), `shots/p1-models2-30m.jpg`.

**So với lượt 1**: hầm đọc ra là cổng vòm có miệng tối thay vì gò xanh, phân biệt được vào / ra. Kè có vỉa, mũ vát và mốc sơn thay vì hộp trơn. Bến nhận có miệng nhận và bộ đếm rõ. Đèn trạng thái thấy được ở camera mặc định. Cạnh thân máy có vệt sáng mềm thay vì vát phẳng một màu.

**Kiểm tra**: `tests/world/factoryRender.test.ts` 9/9 đạt trên GLB mới (mọi họ trích được, tam giác khớp manifest, nằm gọn trong ô, cổng ra ở +x). Đã thử trích riêng `cracker` / `tunnelExit` bằng `extractModel` (bản test tạm, đã xoá): tam giác khớp manifest, LOD1 có đèn (miệng hầm ra dùng bát diện thay), pháp tuyến đơn vị.

**Renderer cần nối** (chưa sửa `components/world/factory/*`, agent hiển thị đang làm):
- Máy tách: `MODEL_OF` thêm `crack: ["cracker"],`. `famOf` sửa nhánh máy thành `return e.p0 === 1 ? "assemble" : e.p0 === 2 ? "fuser" : e.p0 === 3 ? "crack" : "press";`. Thêm `"crack"` vào `FAMS`.
- Miệng hầm ra: `MODEL_OF` thêm `tunnelExit: ["tunnelExit"],`. `famOf`: `case KIND.TUNNEL: return e.p0 === 1 ? "tunnelExit" : "tunnel";`. Giữ nguyên `yawEnt`, vì mẫu ra dựng cùng khung (miệng ở −X). Thêm `"tunnelExit"` vào `FAMS`.

**Còn lại**: chưa chụp lại trong game (chờ agent hiển thị nối họ mới); chưa tải `public/world/factory/` lên CDN. LOD1 dựng ở tư thế nghỉ của mô hình, nên kẹp máy lắp ở xa vẫn khép (như lượt 1). LOD1 miệng hầm ra bỏ chữ V khi rút gọn, chỉ còn lòng tối và hai chân vàng. Lớp phủ tay lọc chưa đổi.

**Dựng lại**: như lượt 1. Biến môi trường `FP1_NODE` chọn Node cho bước `--meshopt` (mặc định `node`).

## Giai đoạn 1 — hình ảnh (29/11/2026)

Theo `RESEARCH_RENDER_CODEX.md` §3 (20 khoảng cách) + §4 (kế hoạch R3F) + `RESEARCH_PHASE1_CODEX.md` §3–4 (bảng màu hai đảo, trật tự thị giác). Mã: `components/world/factory/factoryLook.ts` (mới — bảng màu theo đảo, toon lai, sàn, bãi cát, biển, trời, cỏ, texture chiếm chỗ, tuyến tiêu điểm, cao độ bậc, chọn ô theo bậc), `FactoryScene.tsx` (đèn + shadow map theo bậc, driver look, cổng tiêu điểm, đảo, tích hợp lớp phủ / địa hình), `factoryRender.ts` (quầng đèn, bóng, cao độ, món trên tay gắp, họ mới), `factoryGeo.ts` (băng), `factoryModels.ts` (toon lai cho mẫu, vật liệu độ sâu, vai trò đỉnh), `fx/SceneAtmos.tsx` + `fx/sceneLook.ts` (look ghi đè lúc chạy, kẹp sương trên sân), `fx/PerfProbe.tsx` (GPU p95). Không thêm texture / asset mới (mọi thứ thủ tục trong shader). Test mới `tests/world/factoryLook.test.ts` (5); toàn bộ `tests/world/factory*.test.ts` 121 / 121 đạt.

### Đã làm (theo thứ tự khoảng cách của nghiên cứu)
- **#1 Sương làm nhạt tuyến — tìm ra lỗi thật**: `SceneAtmos` chưa bao giờ nhận máy quay (EffectPass của postprocessing không gọi setter `mainCamera` của hiệu ứng) → sương tính như máy quay ở gốc toạ độ, tan = 1: nhìn từ 100–200 m (thử tải) nửa dưới khung bị phủ trắng, có vạch ngang. Sửa: hiệu ứng lấy máy quay từ `useThree`; **hiện chỉ áp khi có look ghi đè (nhà máy)** để không đổi khung hình các map khác chưa kiểm lại — *cần một lượt riêng bật cho mọi map rồi chỉnh lại sương từng map*. Thêm `yard` trong look: sương trong sân xây kẹp ≤ 0,1, ngoài sân (biển, bờ xa) tới 0,5.
- **#3 Tiếp xúc + bóng**: texture chiếm chỗ (W+2)×(H+2) RGBA8 (R chiếm chỗ, G tiêu điểm, B chiều cao, A đất / đá) → sàn có bóng tiếp xúc mềm quanh máy / băng / khối đá (lọc song tuyến). Laptop (`mid`) shadow map 1024² PCF, `high` 2048²: khung bóng ôm vùng đang nhìn (nửa cạnh 7–24 m), khoá theo texel trong hệ toạ độ đèn (không "bò" khi kéo), chỉ bản GẦN của công trình đổ bóng, mẫu có bộ phận động dùng vật liệu độ sâu dựng lại chuỗi pivot (bóng búa ép / kẹp / rô-to đúng tư thế). Nhìn xa (khoảng cách máy quay 30 → 44 m) bóng thật mờ dần về 0 và **ngừng cập nhật** (0 lượt vẽ bóng ở thử tải toàn cảnh), sàn chuyển sang **bóng giả theo hướng nắng** đọc từ texture chiếm chỗ (4 mẫu) — điện thoại (`low`) luôn dùng bóng giả, không shadow map.
- **#4 Sàn**: bỏ ô cờ. Sàn sage `#AAB59A` (Bến Bình Lưu) / basalt `#8C99A3` + hạt đá (Eo Bậc Đá): tấm 2×2 ô, mạch mảnh tương phản thấp, loang thấp tần, mờ chi tiết theo `fwidth`; **lưới ô chỉ hiện khi đang cầm công cụ xây**; mép kè gốm sáng theo mặt nạ đất; bậc cao sáng hơn chút. Bãi cát thành **một vành dốc bo góc** (đồng mức khoảng cách tới hình chữ nhật lưới — khớp đúng đường bọt của biển), gờ kè, cát ướt sát nước, cỏ thành khóm trên bãi (một lệnh vẽ, uốn gió, giảm chuyển động → đứng).
- **#5 Băng**: một chữ V mỗi ô (thay ba), nét mảnh màu đồng xám, tương phản dưới mọi món; gân cao su ngang trôi theo đồng hồ mô phỏng; mờ theo `fwidth` khi xa; cua ít xiên; ray thép trung tính, khung tối, bỏ vạch vàng mỗi ô.
- **#6 / #7 Ánh sáng + vật liệu**: nắng theo đảo (Bình Lưu: sáng từ Tây hơi về phía máy quay → bóng sang phải, mặt trước vẫn sáng; Bậc Đá: chiều từ Đông, ấm), một vector nắng cho đèn, trời, nước, sương; hemi + ambient cân lại. **Toon lai** (`hybridToon`): giữ dải `GRADIENT` chung của game cho khuếch tán, thêm dải specular (bề rộng theo độ nhám, khử răng cưa `fwidth`) + viền sáng phía nắng, tắt theo bóng; độ nhám / độ bóng theo **vai trò đỉnh** của GLB (sơn lì, gốm bóng, gỗ / đá nhám, đèn không nhận) — áp cho mẫu Blender, băng, món, hình thủ tục.
- **#12 Biển**: nông → sâu theo khoảng cách bờ, gợn dài trôi chậm làm pháp tuyến giả, Fresnel ánh trời, vệt nắng, bọt viền chân kè + một vệt sóng đứt đoạn; vịnh / kênh trong lưới dùng mặt nạ đất; chi tiết mảnh + gợn tắt theo cỡ điểm ảnh (hết vệt trắng lặp đều). Trời: chân trời ấm, tán xạ quanh mặt trời, mây tầng thấp mỏng.
- **#19 Chỉnh màu theo đảo**: tách tông / tương phản / vibrance + màu sương theo đảo qua `ATMOS` (đổi đảo = đổi uniform, không biên dịch lại).
- **Trật tự thị giác** (§1, Phase 1 §3): chọn công trình (hoặc rê chuột 150 ms trên công trình ở công cụ Xem) → **tuyến hàng trực tiếp** (băng tới công trình / bộ chia kế tiếp, hai chiều, nhảy qua hầm / cầu) giữ nguyên, phần còn lại lùi (×0,64, nhạt màu 50 %), sàn ngoài tuyến tối 16 %, công trình chọn có viền màu chọn mảnh; **cổng**: đầu ra = mũi tên nổi hổ phách, đầu vào đã nối = khe chữ V ngọc (khác hình → đọc được cả ảnh xám).
- **Đèn trạng thái**: quầng mềm cộng sáng quanh vòm đèn (dưới ngưỡng bloom, nhấp nháy đúng nhịp 1 Hz 0,65 ↔ 1 của đèn tắc, giảm chuyển động → đứng); `uGlow` 2,4 → 1,25 vì vòm đèn lượt 2 to hơn (không chồng thành "kẹo mút"); huy hiệu hình 0,46 → 0,38 ô.
- **Trang trí**: đá chắn sóng chìm nửa trong nước (thay chấm đá lơ lửng), cây tán bè thấp gom khóm.

### Tích hợp (theo điều phối)
- `<FactoryOverlays />` gắn trong `FactoryScene` sau `Batches`; bỏ hai dòng tạm ở `WorldClient.tsx`.
- **Bậc thật** (bộ luật 2): `Island` dựng `buildTerrainChunks(…, { elevate: true })` với **vật liệu sàn của cảnh** (thuộc tính mới `aSpec` trong `terrainMesh`: mặt sàn thường tô tấm sàn, dấu ổ / cấm khoan / dốc / đá giữ màu đỉnh); khối đá / vách = **đỉnh cột basalt lục giác** + vân tầng ở vách, đổ bóng; cạnh dốc thành **nêm** chìa 0,6 ô sang ô thấp. Cao độ một nguồn `factoryLook.TERRAIN`: công trình / đèn / huy hiệu / quầng nâng `(h − nền)·0,65`, nhịp cầu theo miệng cao hơn, món trượt theo nêm (`pointElev`), bóng ma / con trỏ / cổng / nhãn / lớp Điện / ô lấy–thả theo cao độ; **chọn ô** thử từng mặt bậc từ cao xuống (`pickGround`) ở cả `InputController` lẫn `HoverTracker`. `TerrainLayer` (phủ phẳng) không gắn nữa.
- **Bóng ma** cho mọi công cụ có họ hình (tay thường / lọc / tầm xa, cột, Trạm Gió, Guồng, máy dán) qua `toolCmd` + `famOf` (một ánh xạ với lô vẽ); hầm / cầu không có khối bóng ma (PlacementGhost vẽ ô ra).
- **Tay gắp**: cần chạy theo trạng thái + tiến độ lõi qua kênh manifest (rảnh = phía lấy, quay ra 0 → 0,5, về 0,5 → 1, giữ = phía thả); thêm **món đang cầm** vẽ ở điểm kẹp (`handAnchor` đảo về hệ khuỷu, theo tư thế cần thật của bản sao).
- Lớp Điện vẫn đọc `useFactory.power`; `overlay` giữ cho dòng hàng.
- **Model lượt 2**: họ `crack` (máy tách vỏ, `RECIPE.CRACK = 3`) và `tunnelExit` (miệng ra `p0 = 1`, vẫn quay 180°) thêm CUỐI `FAMS`; kênh `scanBlade` trục y đọc thẳng từ manifest. Test renderer chấp nhận cổng ra của `tunnelExit` ở −x.

### Bậc chất lượng
| Bậc | Shadow map | Bóng sàn | Hậu kỳ (sẵn có) | Lệnh vẽ đo |
|---|---|---|---|---|
| `low` (điện thoại) | không | giả (texture chiếm chỗ) + tiếp xúc | Ink + SceneAtmos + tone map | 16–20 (≤ 80) |
| `mid` (laptop, mặc định) | 1024² PCF, vùng nhìn, tắt dần khi xa | thật + tiếp xúc; xa → giả | + bloom, SMAA… | 34–48 (≤ 150) |
| `high` | 2048² PCF | như `mid` | như `mid` | chưa đo riêng |

### Đo (Chrome headless, GPU thật Intel Iris Xe, `__perf` 4 s)
6 khung cố định: cùng bố cục, máy quay đặt tay, sim dừng ở tick ≥ 420 (màn 3) / 300 (thử tải) khi chụp, chạy lại khi đo. FPS · GPU ms trung vị (p95) · CPU ms (p95) · lệnh vẽ · tam giác:

| Khung | Cỡ | Trước | Sau |
|---|---|---|---|
| Màn 3 gần (có chọn) | 1280×720 | 60 · 7,9 (8,7) · 2,3 (3,2) · 37 · 14 k | 60 · 10,3 (10,7) · 1,7 (3,6) · 47 · 26 k |
| Màn 3 mặc định | 1280×720 | 60 · 7,8 (8,3) · 2,2 (2,8) · 36 · 14 k | 60 · 10,1 (10,8) · 2,6 (3,3) · 44 · 26 k |
| Màn 3 gần, bảng màu Eo Bậc Đá | 1280×720 | 60 · 7,7 (8,4) · 2,2 (2,8) · 36 · 14 k | 60 · 10,2 (10,9) · 2,8 (3,7) · 44 · 26 k |
| Thử tải toàn cảnh (7 k thực thể) | 1280×720 | 60 · 10,7 (11,4) · 2,6 (3,3) · 33 · 380 k | 60 · 10,3 (11,0) · 3,2 (3,8) · 34 · 362 k |
| Màn 3 | 390×844 DPR 2 | 60 · 1,8 (1,9) · 1,7 (2,0) · 18 · 14 k | 60 · 2,6 (2,7) · 1,9 (2,3) · 20 · 16 k |
| Thử tải toàn cảnh | 390×844 DPR 2 | 60 · 4,5 (4,6) · 1,4 (1,8) · 15 · 373 k | 60 · 5,1 (5,2) · 1,5 (2,0) · 16 · 355 k |

Màn gần: +2,3 ms GPU / +8–11 lệnh vẽ (lượt shadow map + quầng + cỏ + cổng) — vẫn trong ngân sách Iris Xe (p95 ≤ 11 < 12 ms, ≤ 150 lệnh). Thử tải toàn cảnh không tăng (bóng thật tắt khi xa). Điện thoại giả lập trên cùng laptop: +0,6–0,8 ms, ≤ 20 lệnh. Tam giác màn 3 14 k → 26 k là do lượt bóng vẽ lại bản gần của công trình.

Ảnh (trái trước / phải sau): `shots/p1-look-desk-{near,c3,c3-hud,bacda,stress}.jpg`, `shots/p1-look-phone-{c3,stress}.jpg`; chỉ "sau": `p1-look-focus.jpg` (chọn lò ép: tuyến + cổng), `p1-look-build.jpg` (lưới khi xây), `p1-look-lv8.jpg`, `p1-look-lv8-near.jpg` (màn 8, khối Vai Đá cột basalt), `p1-look-lv10-power.jpg` (màn 10 + lớp Điện), `p1-look-lv11-crack.jpg` (máy tách vỏ mới). Móc dev cho kịch bản chụp / đo: `__factoryRender.ref(id, i)` (dựng lời giải tham chiếu), `__factoryLook()`.

### Tự đánh giá theo checklist §6 + khoảng cách còn lại
- ✓ Máy đứng trên sàn (bóng tiếp xúc + bóng đổ cùng hướng nắng với trời / nước / sương); sàn nhường chỗ cho sơ đồ; chữ V không còn lấn món; hai đảo có nhiệt độ màu + hướng nắng riêng, cùng ngữ pháp tín hiệu; tuyến + cổng của mục tiêu chọn nổi lên; ngân sách Iris Xe / điện thoại đạt; không thêm nhấp nháy (chỉ đèn tắc 1 Hz tương phản thấp), giảm chuyển động dừng nước / mây / cỏ.
- ✗ **Chưa tới mức Endfield**: chưa có AO màn hình (N8AO chỉ ở mức Siêu), chưa LUT 3D (chỉnh màu tham số), chưa god rays, chưa decal sàn (vạch sơn lối đi, mã tuyến) — sàn vẫn đơn điệu ở khoảng trống lớn (màn 10 / 12); cây / đá trang trí vẫn là khối thủ tục đơn giản, chưa có cụm cây alpha-cut như §4.4; biển điện thoại còn vệt sáng mờ sát chân trời.
- ✗ Bóng thật chỉ cho bản gần trong ≤ 48 m quanh tâm nhìn; khi kéo tới mép vùng bóng có thể thấy ranh (mờ dần theo khoảng cách máy quay, chưa theo khoảng cách điểm ảnh). Shadow map cập nhật mỗi khung khi bật (chưa cache khi máy quay + bố cục đứng yên).
- ✗ Bậc thật mới thấy rõ ở khối đá / vách (màn 8–12 hiện chủ yếu một bậc nền + vai đá); nêm dốc là hình nêm đơn giản, chưa có lan can / sơn mép bậc theo đặc tả.
- ✗ Chưa đo GPU riêng bậc `high`, chưa đo điện thoại thật; chưa chạy `npm run test:e2e`.
- Lưu ý chéo map: lỗi máy quay của `SceneAtmos` ảnh hưởng mọi map có look (Vùng Kỳ quan, Bờ Sóng, Chợ, Xuyến, Bất Khả, Hư Không, Thung lũng, Phòng học) — sửa toàn cục cần chụp lại từng map vì sương sẽ mỏng đi rõ.

## Giai đoạn 1 — co-op, lưu, blueprint (30/11/2026)

Theo `RESEARCH_ARCH_CODEX.md` §1–§3, §5, §7, §8 (tiền đề pha 0 + pha 1). Giữ TypeScript; **cùng một lõi** chạy ở Worker (solo), ở máy chủ phòng (authoritative) và trong test. Mã: `lib/world/factory/{canon,room,blueprint,save}.ts` (thuần, sinh sang `realtime/factory.mjs`), `host.ts` (bố cục theo vùng, AOI, bản sao), `sim.ts` (batch nguyên tử, `layoutProbe`, `writeItems` theo khung); máy chủ `realtime/factoryhost.mjs` + `factorygrade.mjs` (worker chấm) + một khối nối trong `server.mjs`; client `components/world/factory/{coop.ts,CoopLayer.tsx,factorySave.ts}` + `factoryState.ts` / `FactoryUi.tsx` / `simLink.ts`, `components/world/net.ts` (đăng ký `setNetFactory`).

### Tiền đề kernel / vỏ chạy (pha 0)
- **Bố cục theo vùng**: `SimHost` so bố cục đã gửi (14 số / thực thể + đoạn) → tin `layoutDelta` chỉ gồm thực thể thêm / đổi / gỡ, đoạn đổi, chunk 16×16 bị chạm. Gửi đầy đủ chỉ khi mới vào, đổi kích thước, luồng chính xin `layoutFull` (lệch revision) hoặc đổi quá ½. Luồng chính vá `live.grid` / `byId` / mảng đoạn tại chỗ. E2E: một nét băng 20 ô ≈ **216 B** bố cục thay vì cả bản đồ. Lệnh lạc quan bị lõi từ chối → xin bố cục đầy đủ (gương không giữ công trình "ma").
- **AOI**: `CoopLayer` cắt 4 tia góc màn hình với mặt đất → khung ô + lề 3 → `simLink.setView` (làm tròn bội 4, chỉ gửi khi đổi) → `writeItems(out, view, segBox)` bỏ nguyên đoạn ngoài khung (hộp bao từng đoạn tính lại khi bố cục đổi) rồi lọc từng món. Test: kết quả = lọc tay từ toàn bộ.
- **Số đo từng khâu**: `frame.perf = {step, layout, frame, stats, itemsAll, itemsOut, layoutBytes, layoutFull}` (EMA, ms). E2E sandbox: step 0,08 · layout 0,58 · frame 0,29 · stats 0,10 ms.
- **Biểu diễn chính tắc + digest 64 bit** (`canon.ts`): mã hoá nhị phân tất định của `sim.snapshot()` (khoá xếp, số nguyên zigzag-varint, float64 LE, NaN chính tắc, mảng số nguyên không thẻ từng phần tử; giải mã có giới hạn, từ chối khoá sai thứ tự / byte thừa) → **FNV-1a 64** (hai nửa 32 bit, không BigInt). `sim.hash()` (FNV 32) giữ nguyên → fixture vàng bộ luật 1 không đổi. Test hồi quy: hai trạng thái chỉ khác `locked` → cùng băm cũ, khác digest, và diễn tiến khác (gỡ được / không). Gói ảnh chụp `MNS` (magic, phiên bản, meta, CRC32).
- **Batch NGUYÊN TỬ** (`{k: "batch", atomic: true}`): chạy thử trên `layoutProbe()` (bản sao chỉ-bố-cục: địa hình, lịch, giới hạn, thực thể cùng id, dải ngầm / mặt cầu — không món, không đoạn; O(thực thể)); hỏng lệnh con i → `{ok: false, applied: 0, at: i}`, trạng thái thật không bị chạm. Batch thường giữ nguyên hành vi cũ (áp một phần).

### Phòng authoritative (`room.ts` + `factoryhost.mjs`) — giao thức
- Feature **`factory`** trong `welcome.features` (`FACTORY_ENABLED=0` tắt). Client cũ không gửi tin `f*`; client mới gặp máy chủ cũ → bảng Co-op báo "chưa hỗ trợ", chơi một mình như cũ. Phòng = (màn, mã): mã 4 ký tự (bảng chữ bỏ I / O / 0 / 1) hoặc `p-<pid>` của tổ đội (máy chủ tự suy từ sổ tổ đội). Tối đa **6** người; ghế (màu) theo người, rớt mạng giữ ghế **120 s**. Không có chữ tự do: chỉ mã phòng + tên đã lọc của thế giới.
- Client → máy chủ: `fj {lv, room: "new" | "party" | MÃ, rk?, ep?, T?, name}` · `fc {cs, b, c, u?}` (ý định; `c` = lệnh hoặc `{k: "bp", s, x, y, r}`) · `fp {x, y}` con trỏ (≤ 5/s) · `fr` xin ảnh chụp · `fg {id, mode}` chấm phòng · `fgs {id, lv, mode, bp, x, y}` chấm bố cục solo · `fl` rời.
- Máy chủ → client: `fjd {key, code, slot, rk, epoch, T, rev, st | since}` · `fst {T, r, c?: [[T, [[q, ghế, cs, lệnh, ok, n, rev, lỗi?, at?]…]]…], d?: [T, digest], p?: [[ghế, x, y]…]}` · `frj {cs, ok, e, …}` (từ chối ở vỏ / biên nhận cũ khi gửi lại) · `fmem` · `fsn` · `fgr` · `fer`.
- **Luồng lệnh**: vỏ kiểm hình thức theo màn (`sanitizeCmd`: chỉ place / remove / rotate / config / pair / batch, số nguyên trong bản đồ, đúng công cụ + tham số chuẩn như `validateLayout`, không `locked` / `p2` / `param`; batch ≤ 128 lệnh con, dán ≤ 2 000), token bucket **20 ý định/s** (dồn 40) và **120 ô/s** (dồn 2 400; blueprint tính theo số ô), hàng đợi ≤ 64 / người, ≤ 256 / phòng → xếp vào tick kế **luân phiên theo ghế** (≤ 2 048 ô / tick) → lõi áp ở tick T → bản ghi `{T, recs}` **ghi nhật ký + fsync gộp** rồi mới phát. Lệnh không có hiệu lực (vd. `occupied`) vẫn vào nhật ký (bản sao áp y hệt), không tăng revision.
- **Khử trùng lặp**: khoá = FNV-64 của lệnh chính tắc theo (người, cs) — gửi lại cùng nội dung → đúng biên nhận cũ (kể cả sau khi máy chủ sập: dựng lại từ nhật ký); khác nội dung → `dup`.
- **Revision theo ô** (`cellRev`): hoàn tác / làm lại = lệnh bù nguyên tử gửi **nghiêm** (`u: 1`, `b` = revision sau biên nhận của bước gốc) → bị từ chối `stale` nếu bạn cùng phòng đã chạm các ô đó (kể cả lệnh nghiêm trước trong cùng tick); sửa chỗ khác không ảnh hưởng.
- **Client = bản sao tất định**: Worker chuyển chế độ `replica` (nạp ảnh chụp, chỉ áp lệnh máy chủ ở đúng tick, **không chạy vượt mốc** T máy chủ đã chốt, trễ ~3 tick, tụt xa thì đuổi ≤ 40 tick / lần bơm) → cảnh vẽ trạng thái đã xác nhận; ý định của mình chỉ là **bóng ma** màu ghế tới khi có biên nhận; viền màu ghế dưới công trình mỗi người đặt; con trỏ bạn (vòng + tên). Phòng chạy liên tục (không tạm dừng / ×10); biến thể chấm trên máy chủ, bản đồ phòng không đổi.
- **Lệch**: so kết quả từng lệnh (`rres`) + digest 64 bit mỗi **40 tick (2 s)**; khác / lệnh tới muộn (`rdesync`) → `fr` → ảnh chụp mới (≤ 1 lần / 2 s).
- **Vào giữa chừng / nối lại**: `fjd.st` = gói MNS base64 (≤ **7,4 KB** ở màn lớn nhất 40×20, ≪ 192 KiB); nối lại cùng `rk` + `epoch` + `T` còn trong 60 s lịch sử → chỉ các tick đã lỡ (`since`); khác epoch (máy chủ đã phục hồi) → ảnh chụp. Ý định chưa có biên nhận được gửi lại cùng cs.
- **Chấm chính thức**: `gradeLayout` (cùng `runContract` / `measureNow` + `judge` của client, chạy LẠNH) trong `worker_threads` (hàng đợi ≤ 8; ≤ 1 lần / 3 s mỗi kết nối). Co-op: kết quả duy nhất, nhãn "Chính thức · cả phòng". Solo: kết quả trên máy gắn nhãn **"Tạm tính"**, đồng thời gửi bố cục (chuỗi MN1 + gốc) → nhãn "Chính thức" / "Chính thức · chưa đạt" khi máy chủ trả. Màn 1–3: băng MỚI đếm từ ô trống (không tính băng dựng sẵn được xoay).

### Lưu bền (máy chủ) — vì sao không SQLite
Mỗi phòng một thư mục `DATA/factory/<màn>_<mã>/`: `snap-<gen>.bin` (gói `MNR1`: meta phòng + revision theo ô + bảng khử trùng lặp + ảnh chụp lõi MNS, CRC32 — ghi tạm → fsync → đổi tên), `log-<gen>.jsonl` (mỗi dòng `crc32 \t json`: tick có lệnh / mốc `{W: T}` mỗi 20 tick), `head.json` {gen, prev} (đổi tên nguyên tử). **fsync gộp** một lần / phòng / vòng 10 ms, TRƯỚC khi phát → RPO 0 cho lệnh đã báo. Ảnh chụp mỗi 60 s mô phỏng, khi nhật ký > 4 MiB, khi phòng trống bị dỡ (60 s) và khi SIGTERM; giữ 2 thế hệ. Sập: mở thế hệ hiện hành (hỏng → thế hệ trước + cả hai nhật ký), phát lại tới mốc đã chốt (kiểm kết quả từng lệnh khớp nhật ký), bỏ đuôi cắt ngang, `epoch + 1`, chốt ngay thế hệ mới. RAM có hạn: lịch sử 1 200 tick, 256 biên nhận / người, ≤ 64 phòng (`FACTORY_MAX_ROOMS`); xoá phòng không ai vào sau 14 ngày.
Lý do: phòng 2–6 người, lệnh thưa, một box — tệp nối thêm + fsync gộp đủ bền, **không thêm phụ thuộc native** (`better-sqlite3` cần build trong Docker; `node:sqlite` vẫn "experimental" ở Node 22 của image). Khi nhiều host / cần truy vấn: chuyển directory + nhật ký sang Postgres như §3 (định dạng dòng giữ nguyên).

### Lưu cục bộ + bản thiết kế
- **IndexedDB** `world-factory/saves`, khoá `màn:chế độ` = byte của `save.ts` (chính tắc + CRC; `migrateSave` nâng v0 JSON thô → v1). Lưu BỐ CỤC (không món) → nạp lại = dựng màn hiện hành + áp bố cục (lệnh không còn hợp lệ bị bỏ + báo) — bền với thay đổi nội dung màn. Tự lưu 2,5 s sau thao tác của người chơi (bố cục dựng sẵn chưa đụng tới không lưu); vào màn → tự khôi phục. Xuất / nhập tệp `MNSV1.<base64url>` (.mnsave), "Bố cục trống". Co-op: máy chủ lưu.
- **Bản thiết kế** `MN1.<base64url(payload ‖ CRC32)>`: u8 phiên bản · u8 bộ luật · uv W, H, số bản ghi · mỗi bản ghi theo ô (chênh chỉ số ô, loại, hướng | cờ, p0?, p1?, độ dài cặp?) — **~4 byte / công trình**, tất định, ≤ 10 000 bản ghi / khung 512² / chuỗi 512 KiB, FNV-64 của payload = danh tính. Không deflate (lệch §7: giữ bộ mã đồng bộ, không thư viện ở cả 4 nơi chạy). Xoay 90° (cặp hầm / cầu theo miệng vào; cấu hình bộ chia / tay lọc tương đối nên giữ nguyên). Giao diện: nút ▤ → "Chọn vùng" (kéo) → "Lưu vùng" → dán (bóng ma xanh / đỏ từng ô do lõi kiểm trên `layoutProbe` qua tin `probe`, R xoay, chạm để dán) — một lệnh nguyên tử; co-op gửi gọn chuỗi + gốc + số lần xoay, máy chủ khai triển. Thư viện cá nhân (localStorage, ≤ 40), chép / nhập chuỗi.

### Số đo
| Hạng mục | Kết quả |
|---|---|
| Tick lõi trên máy chủ (bundle Node, laptop này) | màn 12 (40×20): p50 0,002 ms · p95 0,008 · p99 0,93 (tick có digest) · digest 0,5–1,1 ms / 2 s · ảnh chụp phòng 9 KB, 1–6 ms |
| `/health` sau e2e (2 người, xưởng tự do) | tick TB **0,10–0,14 ms**, max 1,6–7,2 ms (JIT / ghi ảnh chụp) |
| Băng thông xuống / người lúc phòng chạy yên | **125–154 B/s** (e2e), 139 B/s (selftest) — mốc 5 Hz + digest 2 s; lên ≈ 0 B/s (ngân sách §1: 8 KB/s) |
| Nét băng 20 ô | ý định ≈ 0,9 KB lên; bản ghi ≈ 0,9 KB xuống mỗi người |
| RTT ý định → biên nhận (localhost) | **37 ms** (≤ 1 tick + vòng 10 ms) |
| Vào giữa chừng | ảnh chụp ≤ 7,4 KB base64 (màn lớn nhất) |
| Phục hồi sau khi giết máy chủ (e2e) | **2,7 s** từ lúc máy chủ chạy lại tới khi 2 tab đồng bộ (epoch 1 → 2, đủ 49 công trình, 0 lệch) |

### Test
- `tests/world/factoryCanon.test.ts` (9): vector FNV-64 / CRC-32, base64url; mã hoá chính tắc (khứ hồi, thứ tự khoá, NaN / −0, từ chối byte thừa / khoá sai thứ tự / số phần tử khai man); digest phân biệt `locked`; digest ổn định khi nạp lại ở MỌI màn + chạy tiếp; gói MNS (CRC, magic, phiên bản); batch nguyên tử (hỏng → không đổi gì, `at`, phụ thuộc lệnh con, giới hạn công cụ trong batch; batch thường vẫn áp một phần); bố cục theo vùng (delta = đầy đủ, bộ luật 1 + 2, không gửi lại đầy đủ khi sửa); AOI (chỉ món trong khung, bằng lọc tay).
- `tests/world/factoryCoop.test.ts` (13): thứ tự luân phiên + seq / revision; hai người CÙNG ô; gửi lại trước / sau biên nhận, `dup`; revision theo ô (`stale`, cùng tick); kiểm hình thức theo màn; tần suất / hàng đợi / `view`; ghế (6, giữ 120 s); vào giữa chừng = digest ở mọi mốc; nối lại (`since` / quá xa); phát hiện lệch + ảnh chụp lại; **phục hồi sau sập** (dòng cắt ngang, epoch + 1, revision theo ô + khử trùng lặp còn; ảnh chụp hỏng / nhật ký bị sửa bị bắt); bản sao trong `SimHost` (không vượt mốc, kết quả + digest trùng, `rdesync`, replay check); chấm chính thức = client; **bundle `realtime/factory.mjs` = lõi TS** (cùng digest + băm).
- `tests/world/factoryBlueprint.test.ts` (5): chụp → MN1 → giải → dán = cùng bố cục (cả hầm / cầu); xoay; dán nguyên tử (cả qua phòng); chuỗi hỏng; bản lưu (khứ hồi, tệp, v0, CRC).
- `realtime/selftest.mjs` +22 kiểm (154 tổng): như trên qua WebSocket thật + **kill -9 giữa phiên → khởi động lại cùng DATA**. `node scripts/gen-realtime.mjs --check` có thêm `realtime/factory.mjs` (script giờ chỉ ghi file đổi; bỏ `export {…}` tái xuất và khai báo một dòng trùng hệt giữa levels / levels2).
- E2E (Chrome headless GPU, 2 tab = 2 khách, chuột / bàn phím thật qua CDP): A lập phòng, B gõ mã → cùng kéo băng → đồng bộ 44 công trình; con trỏ B hiện trên A; bản thiết kế chọn 5 ô → dán (B thấy 5/5); giết máy chủ → "Mất kết nối — đang nối lại" → khởi động lại → hai tab tự vào lại, đồng bộ, xây tiếp vẫn đồng bộ; 0 lỗi JS. Ảnh `shots/p1-coop-{a-together,b-teammate,c-blueprint-ghost,d-server-down,e-recovered,f-after-recover-b}.jpg`.

### Triển khai máy realtime (chưa deploy — chờ đồng ý)
- Chép lên box rồi build lại image: `server.mjs`, `factoryhost.mjs`, `factorygrade.mjs`, `factory.mjs` (Dockerfile đã chép `*.mjs`): `scp *.mjs package.json Dockerfile docker-compose.yml <user>@<host>:<install-dir>/` → `docker compose … up -d --build`. Không thêm gói npm.
- Dữ liệu phòng nằm trong volume `./data` sẵn có (`data/factory/`), cần SSD bền. `docker stop` gửi SIGTERM → chốt ảnh chụp mọi phòng (đặt `stop_grace_period` ≥ 10 s nếu nhiều phòng).
- Biến môi trường (`.env`, tuỳ chọn): `FACTORY_ENABLED` (mặc định 1), `FACTORY_FSYNC` (1; chỉ đặt 0 ở máy thử), `FACTORY_TTL_DAYS` (14), `FACTORY_MAX_ROOMS` (64). `WORLD_RT_SECRET` đã có — còn làm muối băm khoá người chơi trong nhật ký (đổi secret → phòng cũ không nhận lại ghế / biên nhận cũ; nội dung phòng vẫn còn).
- Web app (push master = deploy): client mới tự ẩn co-op khi máy chủ chưa có feature; máy chủ mới không đổi gì cho client cũ → deploy realtime trước hay sau đều an toàn.

### Còn mở / rủi ro
- Bản sao nguyên đảo trên mọi client (hợp với bản đồ pha 1: ≤ 40×20 + xưởng 24×16). Bản đồ 2048² / điện thoại yếu cần chế độ **projection theo AOI từ máy chủ** (pha 2) — giao thức đã tách sẵn mốc / digest / ảnh chụp để thêm.
- Quyền chỉ có "người xây" (chưa có giáo viên / người xem / khoá vùng); phòng mã 4 ký tự (vào phòng ≤ 1 lần / 2 s mỗi kết nối) — lớp học cần vé ký từ web app.
- `layoutProbe` của batch nguyên tử là O(thực thể) mỗi lần dán; ổn ở pha 1, megabase cần kiểm trên lớp phủ chiếm chỗ.
- Tick + digest + ghi ảnh chụp chạy trên luồng chính của máy chủ realtime (chung vòng 10 Hz thế giới) — rẻ ở pha 1 (≤ 0,15 ms / tick / phòng); phòng nặng nên tách tiến trình authority như §3.
- fsync trên Windows đắt hơn Linux; chưa đo fsync trên SSD của box, chưa thử mạng trường (RTT 100–250 ms, mất gói), chưa thử 6 người / điện thoại thật.
- `CoopLayer` đang gắn tạm ở `WorldClient.tsx` (dòng `{scene === "factory" && <CoopLayer />}` ngay sau dòng chọn cảnh); chỗ đúng là trong `FactoryScene()` ngay sau `<FactoryOverlays />`: `<CoopLayer />` (import `./CoopLayer`).


## Giai đoạn 1 — cảnh quan (30/11/2026)

Mục tiêu: mỗi màn đọc như một **nơi chốn** (bến cảng / eo đá) chứ không phải một tấm sàn trơn — theo `RESEARCH_RENDER_CODEX.md` §1 (khoảng trống có nhiệm vụ, cây / đá / kiến trúc lớn bao quanh khu sản xuất), §3 (#11 biên đảo, #18 cây), §4.4 (sương / nước / cây), §4.5 (decal) và `RESEARCH_PHASE1_CODEX.md` §3 (bảng màu hai đảo) + §2 (bối cảnh từng màn). **Không đổi ô / luật của lõi**: mọi thứ đọc `layout` (đất, bậc, cờ địa hình, dốc) + công trình KHOÁ; trong lưới chỉ trang trí ô KHÔNG xây được (đá, nước) hoặc là sơn phẳng; đạo cụ chỉ nằm trên bãi cát / mặt nước quanh lưới hoặc trên khối chắn.

Mã: `components/world/factory/dressPlan.ts` (mới, thuần — kế hoạch kè / cột / dốc / sơn / đạo cụ + hình, vật liệu rẻ), `FactoryDress.tsx` (mới — lớp cảnh, nạp đạo cụ GLB, instancing), `factoryLook.ts` (sàn theo đảo + lớp sơn, cửa eo của bãi cát / biển, uniform mới), `overlays/terrainMesh.ts` (bậc nền, mã bề mặt, vách lùi, bảng màu theo đảo), `FactoryScene.tsx` (gắn lớp, đảo theo màn cho địa hình, cây cũ chỉ còn làm dự phòng). Blender: `scripts/factory-props.py` (mới) → `public/world/factory/factory_props.glb` + mục `props` trong `models.json`. Test mới `tests/world/factoryDress.test.ts` (6).

### Sửa lỗi tìm ra khi dựng cảnh
- **Bậc thấp chìm dưới biển**: bậc nền cũ = bậc PHỔ BIẾN nhất → bãi thấp màn 8 và nửa bờ Tây màn 9 nằm ở −0,65 m, bị mặt biển (−0,32) phủ kín — người chơi thấy "nước" ở chỗ xây được. Nay bậc nền = bậc THẤP NHẤT của đất (`terrainBase`): mọi mặt đất ≥ 0; bậc cao hơn nhô lên, mép đảo thành kè thật.
- **Eo / vịnh bị bãi cát chặn**: vành cát kín cắt ngang kênh màn 12 (và vịnh Bắc màn 8). Bản đồ có địa hình: ô mép lưới là nước → bãi cát mở (shader bỏ mảnh theo mặt nạ đất, kẹp vào tâm ô mép), biển nối liền nước trong lưới, bọt chạy dọc hai bờ cửa; cỏ không mọc ở cửa. Bản đồ phẳng (màn 1–3, thử tải) giữ vành cát kín.

### Đã làm
1. **Kè bậc + vách (Eo Bậc Đá)** — `planWalls`: mọi cạnh tụt bậc của ô ĐẤT (kề ô thấp hơn, kề nước, kề bãi cát khi mặt ô cao hơn bãi) được phủ mẫu Blender `terraceWall` (thẳng) / `terraceWallOuter` (hai cạnh kề cùng tụt → góc lồi), quay theo hướng, kéo theo chiều cao thật (chân kè giáp nước xuống −0,7). Mẫu nằm TRONG ô cao (là thân bậc); bỏ tấm rêu phủ mặt trên của mẫu (giữ chung thuộc tính đỉnh → đổi đảo vẫn đúng), mũ kè vát nhô 5 mm thành gờ đá sáng + dải sơn vàng ở mép bậc. Vách lưới của ô đất lùi 4 cm (`wallInset`) làm nền sau kè (thiếu GLB → vẫn có vách thủ tục). Cạnh dốc không có kè. Hai lệnh vẽ instancing.
2. **Cột basalt** — `planColumns`: lưới lục giác theo toạ độ thế giới (liền qua các ô), chỉ giữ cột NẰM TRỌN trong ô đá, cao thấp theo nhiễu + thấp dần về mép khối → khối Vai Đá / đá chắn màn 10–12 thành bãi cột so le; thêm **cụm cột trên bờ đá** quanh đảo (ngoài lưới, chân chìm ở mép nước, tránh cửa eo). Một lệnh vẽ (≈ 180 cột ở màn 8), đổ bóng.
3. **Dốc** — gờ bê tông kem theo mặt nêm + hai cột thép + tay vịn vàng ở hai mép NGOÀI của dải dốc (dốc kề nhau thì bỏ gờ giữa); mặt nêm: gờ chống trượt ngang dốc + vạch chéo vàng / tối ở hai mép bên; dải mép bậc cao = vạch chéo (sơn mép bậc). Một hình gộp.
4. **Chân kè giáp nước** — dải rêu tối lởm chởm sát mặt nước dọc mọi kè giáp nước + vài dòng nước rỉ mảnh trôi xuống (~0,25 m/s, không nhấp nháy; giảm chuyển động → đứng yên); bọt chân kè do shader biển sẵn có. Một lệnh vẽ trong suốt.
5. **Ngôn ngữ sàn** — bản đồ sơn một texel / ô (`planPaint`, `DataTexture` (W+2)×(H+2), đọc `texelFetch`, hình vẽ giải tích trong ô → nét sắc ở mọi mức phóng, KHÔNG thêm lệnh vẽ — vẽ ngay trong shader sàn):
   - vạch biên sân màu kem lùi 0,12 ô quanh vùng xây được (khép góc lồi / lõm), vạch vàng đứt lùi 0,24 ô ở mép bậc cao (mép tụt);
   - **ô nền gợi ý**: tối đa 3 hình chữ nhật trống lớn nhất (cùng bậc, cách công trình dựng sẵn ≥ 1 ô), thu 1 ô — chỉ vạch góc chữ L mờ + tấm sáng 3 % (chỗ cho các kiến trúc khác nhau, không phải ô luật);
   - **biển mã tuyến**: tấm tối + ký hiệu từ `decal_atlas` trên ô trống sau lưng nguồn (số 1 / 2 / 3 theo hàng) và cạnh bến (chữ V trỏ vào bến);
   - khối chắn Bến Bình Lưu: kè gốm kem lát gạch nửa ô + dải gạch chéo vàng / tối "cấm xây" dọc mép kề sân;
   - hoa văn theo đảo: Bình Lưu giữ tấm 2×2 + **vũng nước đọng** nhỏ thưa (ánh trời lạnh, mép ướt sẫm); Eo Bậc Đá **đá lát basalt không đều** (Voronoi ~0,9 ô, mạch mảnh);
   - độ đậm × `uDecalK`: lớp Quan sát dòng hàng → 0,3, lớp Điện → 0,7; sơn luôn tương phản thấp hơn băng / món.
6. **Đạo cụ kể chuyện** — 13 mẫu Blender gốc trong `factory_props.glb` (197 KiB sau meshopt, LOD0 30–878 tam giác, LOD1 riêng), `planProps` đặt quanh đảo theo đảo + màn, tất định:
   - Bến Bình Lưu: **cẩu cổng** trên bệ cọc ngoài nước bờ Bắc (cần dọc bờ, không vươn vào sân; chỉ bản đồ rộng ≥ 16), **thuyền đánh cá** đậu bờ Đông, **giàn phơi lưới** (sợi thưa nhìn xuyên được, phao cam) bờ Tây, **đèn bến**, **cọc bích** có thừng dọc mép nước, **chồng kiện** (gỗ ngấm nước, két gốm đai xanh, khối phủ bạt) ở góc; trên khối chắn ≥ 2 ô: chồng kiện / cọc bích (chỉ ô có ô Bắc cũng là đá → không che sân).
   - Eo Bậc Đá: **lán trực** (chân basalt, vách ván kem, mái đá phiến, ống khói, đèn cửa ấm), **cờ đo gió** (đuôi nheo lay theo gió), **ru-lô cáp**, **kiện sứ cách điện**, **chân máy trắc địa**, cụm cột basalt bờ.
   - Chung: **cây tán gió** (thân ngả + cụm thẻ lá alpha-cut từ `leaf_atlas`) và **bụi lá**, lay gió ở đỉnh theo pha vị trí; Bậc Đá nhuộm rêu (`leafTint`). Cây thủ tục cũ chỉ còn khi GLB thiếu / lỗi.
   - Theo màn (§2): màn 4 cọc bích trên vách; 5 / 6 thêm chồng kiện; 7 "Mẻ Hàng Đêm" thêm đèn bến; 8 thêm chân máy trắc địa (khảo sát vai đá); 9 "Đường Dây Qua Mù" thêm kiện sứ + ru-lô; 10 "Chia Một Luồng Gió" thêm cờ gió; 11 thêm kiện sứ.
   - Bố cục khung: khối cao (cẩu, cây, lán, cờ) ở bờ Bắc — phía xa máy quay, làm nền; bờ Nam (gần máy quay) chỉ vật thấp; cạnh Đông / Tây vật trung bình — sân xây đọc trước, đạo cụ ôm viền.
   - Mỗi loại đạo cụ = một lệnh vẽ instancing (bản gần + bản xa, đổi LOD1 khi máy quay > 52 m), vật liệu mẫu nhà máy (toon lai, đổi đảo theo vai trò, viền mực), bóng đổ bằng vật liệu độ sâu (lá không đổ bóng ô vuông).
7. **An toàn / trợ năng**: không có gì nhấp nháy (đèn đạo cụ đứng yên); lá / cờ / nước rỉ / vũng không chuyển động khi giảm chuyển động (`uMotion`).

### Blender (`scripts/factory-props.py`)
Nạp bộ dựng `scripts/factory-models.py` qua `runpy` (không chạy `main` gốc; biến toàn cục gán qua `manifest.__globals__`), đăng ký 13 mẫu bằng `@model`, dựng LOD0 / LOD1 + AO đỉnh + pháp tuyến như bộ máy, xuất RIÊNG `factory_props.glb`, gộp mục `props` (family `props`) vào `models.json` (mục cũ giữ nguyên byte), nén `glb-meshopt.mjs --lit`. Chạy: `blender -b --factory-startup -P scripts/factory-props.py -- --export --meshopt`. Bộ phận lay gió: pivot `sway` (renderer: lá uốn theo độ cao, cờ sóng dọc chiều dài).

| Mẫu | LOD0 / LOD1 | Mẫu | LOD0 / LOD1 |
|---|---:|---|---:|
| `harbourCrane` | 878 / 411 | `cableReel` | 460 / 120 |
| `bollard` | 318 / 88 | `surveyTripod` | 158 / 73 |
| `crateStack` | 260 / 80 | `windFlag` | 76 / 42 |
| `netRack` | 319 / 147 | `insulatorStack` | 754 / 125 |
| `harbourLamp` | 220 / 61 | `hut` | 448 / 180 |
| `fishBoat` | 453 / 216 | `treeA` / `shrub` | 100 / 67 · 30 / 28 |

Tải thêm: `factory_props.glb` 197 KiB (≤ 400 KiB), `models.json` +57 KiB (thô, gzip nhỏ hơn nhiều). `lib/world/assetVersions.json`: chỉ thêm khoá `factory/*`. Nguồn gốc ghi ở `public/world/CREDITS.md`.

### Đo (Chrome headless, GPU thật Intel Iris Xe, `__perf` 3 s; "trước" = móc dev `__factoryDress.setState({ legacy: true })` tái hiện bậc nền / sàn / bãi cát cũ, không cảnh quan, cùng khung máy quay; điện thoại "trước" là ảnh chụp trước khi sửa)

FPS · GPU ms trung vị (p95) · lệnh vẽ · tam giác — trước → sau:

| Khung | Cỡ | Trước | Sau |
|---|---|---|---|
| Màn 3 mặc định | 1280×720 | 60 · 9,3 (10,0) · 46 · 26 k | 60 · 10,5 (10,9) · 60 · 38 k |
| Màn 8 mặc định | 1280×720 | 60 · 10,5 (11,0) · 41 · 14 k | 60 · 8,9 (11,2) · 58 · 51 k |
| Màn 8 gần (dốc + vai đá) | 1280×720 | 60 · 9,4 (10,6) · 41 · 14 k | 60 · 9,7 (10,4) · 56 · 50 k |
| Màn 10 mặc định (lớp Điện bật) | 1280×720 | 60 · 9,9 (10,6) · 54 · 30 k | 60 · 9,9 (10,7) · 68 · 49 k |
| Màn 12 mặc định | 1280×720 | 60 · 9,8 (10,4) · 53 · 27 k | 60 · 8,9 (9,7) · 68 · 50 k |
| Thử tải toàn cảnh (7 k thực thể) | 1280×720 | 60 · 9,5 (10,6) · 35 · 358 k | 60 · 9,7 (10,8) · 42 · 359 k |
| Màn 3 | 390×844 DPR 2 | 60 · 2,7 (2,9) · 20 · 15 k | 60 · 2,9 (3,0) · 28 · 21 k |
| Màn 8 | 390×844 DPR 2 | 60 · 2,6 (2,8) · 16 · 9 k | 60 · 3,2 (3,3) · 27 · 37 k |
| Màn 12 | 390×844 DPR 2 | 60 · 2,7 (2,9) · 22 · 18 k | 60 · 3,1 (3,2) · 32 · 33 k |
| Thử tải toàn cảnh | 390×844 DPR 2 | 60 · 5,2 (5,6) · 16 · 354 k | 60 · 5,4 (5,5) · 24 · 355 k |

Ngân sách: máy tính GPU p95 ≤ 12 ms và ≤ 150 lệnh vẽ; điện thoại ≤ 80 lệnh vẽ — đạt. Thêm +12–17 lệnh vẽ (kè 2, cột 1, gờ dốc 1, rêu 1, đạo cụ ≤ 13 loại + lượt bóng); GPU trong nhiễu đo (±0,6 ms). Bật / tắt riêng lớp cảnh quan ở màn 3 (cùng phiên): CPU 1,1 → 1,3 ms, GPU 9,4–10,0 ms cả hai. Thử tải toàn cảnh: +7 lệnh vẽ, GPU không đổi.

Ảnh (trái trước / phải sau): `shots/p1-dress-desk-{lv1,lv3,lv6,lv8,lv8n,lv10,lv12,lv12n,stress}.jpg`, `shots/p1-dress-phone-{lv3,lv8,lv12,stress}.jpg` (390×844); chỉ "sau": `shots/p1-dress-{lv10hut,lv6crane,lv3o,lv6o}.jpg` (lán + cờ + cây Bậc Đá; cẩu + thuyền Bình Lưu; lớp Quan sát — sơn sàn nhạt đi). Móc dev: `__factoryDress.setState({ off | legacy })`.

### Ghép nối
- `CoopLayer` chuyển từ `WorldClient.tsx` vào `FactoryScene()` ngay sau `<FactoryOverlays />` (theo điều phối); món vẫn vẽ đủ ở mọi ảnh.
- Kế hoạch dựng lại khi đổi màn / đảo / địa hình / công trình KHOÁ — không theo từng lệnh xây của người chơi.

### Còn thiếu / tự đánh giá
- ✓ Hai đảo có nhận diện riêng (bến cảng gốm kem – xanh sơn với cẩu, thuyền, lưới, cọc bích; eo basalt với cột lục giác, lán, cờ gió, cáp, sứ), bậc thật có kè, eo / vịnh nối biển, sân có ngôn ngữ sơn mà không lấn băng / món, ngân sách giữ nguyên.
- ✗ Mặt sân lớn (màn 10 / 12) vẫn chủ yếu là sàn — không được đặt gì lên ô xây được; mới có sơn + ô nền gợi ý. Chưa có chim / khói / sương thấp ở eo (§4.4) — chọn bỏ vì cần thêm lượt vẽ trong suốt; chưa có god rays.
- ✗ Kè giáp nước nhìn từ góc 56° chủ yếu thấy mũ kè; mặt kè + rêu + nước rỉ chỉ rõ khi xoay / phóng gần. Mặt cắt bãi cát ở cửa eo là mép mỏng (không có vách cát).
- ✗ Đạo cụ đặt theo luật chu vi + bảng theo màn, chưa có công cụ đặt tay cho người thiết kế màn; LOD đạo cụ đổi theo khoảng cách máy quay toàn cục (chưa theo chunk) — bản đồ thử tải vẫn chỉ ~1 lệnh vẽ / loại.
- ✗ Vách lưới lùi 4 cm để kè phủ mép: khi thiếu GLB, mép bậc có gờ treo 4 cm (khó thấy). Hai mẫu `terraceWallInner` / `mooringReeds` chưa dùng (góc lõm do hai đoạn thẳng gặp nhau; cọc neo thay bằng cọc bích + giàn lưới).
- ✗ Chưa đo điện thoại thật; chưa chạy `npm run test:e2e`. Chưa tải `public/world/factory/` lên CDN (xem quy trình tài sản trước khi đẩy).

## Giai đoạn 1 — sửa theo chơi thử mù A · B · C (30/11/2026)

Báo cáo: `playtest/{A-lop7-desktop,B-lop10-phone,C-sinhvien-desktop}/REPORT.md`, tổng hợp `playtest/SUMMARY.md`. Bộ chấm không bị lừa ở cả ba lượt; vấn đề chính là giao diện (hướng, cổng, cơ chế ẩn, chẩn đoán), bảng kết quả mâu thuẫn và cảm ứng điện thoại.

### Lõi
- Miệng vào hầm / cầu nhận hàng nạp cạnh (sau + hai bên, không nhận phía trước) như ô băng; cổng tay gắp không vào mặt nạ gộp của miệng. Fixture vàng không đổi (không fixture nào nạp cạnh).
- Kho C 4 → 10 (đánh đổi thật với băng vòng ở màn 7).
- `lib/world/factory/diag.ts` (thuần): `deadEnds` / `outIssue` (đầu ra đổ vào ô trống / mép / vách bậc / công trình không nhận), `connectLast` (ô cuối nét kéo giữ băng tuyến chính, tự rẽ vào cổng nhận duy nhất kề bên), `fedFrom`.
- Nhãn sống của bến (`host.liveRate`): cần ≥ 10 s mẫu, chặn trên bởi tổng tốc độ nguồn.

### Màn
- `JudgeCtx.mode`: chấm theo bản đồ đã chấm (màn 7 biến thể ≥ 17/18); `variant2.formula`; `nearestWithin` + `variantViable` (số đo xa mọi lựa chọn → không hỏi "vì sao"); `hintOf` (gợi ý theo bố cục thật, màn 7: kho xoay sai); `predictGate: "pairTime"` (màn 8 giấu số giây qua cặp tới khi đã dự đoán); `SpecMod.ban`; `LevelSpec.quizExplain` (màn 3).
- Màn 4 sâu: thêm C ≤ 55 (bộ chia sát vách); lời giải "ba ngả" 61 không tự đạt.
- Màn 7: ★2 = 24/24 và (F ≤ 2 hoặc C ≤ 4) — kho (F 2, C 11) và băng vòng 4 ô (C 4, F 4) là hai đầu Pareto, hai hàng chờ (C 15, F 12) trượt. Biến thể sâu = thiết kế đệm theo P95: kho bảo trì, 48 kiện / 12 s, bến 2 kiện/s, đủ 48/chu kỳ, 0 phát hụt, P95 ≤ 15 s (một vòng băng 12 ô: 0 hụt nhưng P95 23,4 s; vòng ngắn hơn hụt; hai làn song song qua bộ chia: P95 13,9 s).
- Màn 10 sâu: lặng gió 0 W 60 s, chỉ Guồng (tối đa 2): một guồng (lời giải chính) → 10 lõi, hai guồng cùng mạng → 20 / 30.
- Màn 5: mục tiêu chỉ chỗ tay lọc. Màn 11 sâu: s = Q·S/D = 800 (⅔).

### Giao diện
- Thẻ dự đoán: Esc chỉ thu gọn thành chip (mở lại được; đổi dự đoán được tới khi chạy bàn thử); Esc đóng ĐÚNG một lớp.
- Thẻ kết quả: Esc đóng, nút X cố định góc, hoàn tác / làm lại đóng kết quả cũ; biến thể: tiêu đề nói về dự đoán, không "Chưa đạt" theo hợp đồng chính.
- Bảng phím riêng nhà máy (`?` / F1 / nút bàn phím); F = lật 180°; T / nút ⏲ = chạy lại giữ bố cục (dọn hàng kẹt, kể cả trên băng khoá); dải loại công cụ hiện ngay khi chọn nhóm nhiều loại.
- Hướng đặt: chip "Hướng: →" + mũi tên nổi trên bóng ma; mũi tên bóng ma vẽ đè lên hàng; nét kéo xem trước đúng thứ sẽ đặt (`connectLast`).
- `overlays/DiagLayer.tsx`: dấu cổng (▲ trắng = xuất, chấm ngọc = nhận) trên máy / kho / bộ chia / nguồn / miệng vượt và trên bóng ma; thanh đỏ nhấp nháy ở đầu ra cụt.
- Chẩn đoán: công cụ Xem trỏ vào ô → một dòng lý do; thẻ công trình thêm dòng lý do (chưa nối, đầu ra tắc, chờ nguyên liệu, mất điện, tay giữ hàng / chờ món, chưa nối mạng…).
- Màn khoá: ổ khoá + lý do khi bấm; "Bố cục trống" bấm hai lần; vùng cấp cột vẽ đúng tập ô (bậc thang, cùng bậc) thay hình thoi 2,5.

### Test
`tests/world/factoryFix.test.ts` (hồi quy B1–B5, B7–B9, chẩn đoán, nối ô cuối) + `factoryLevels2` (Pareto màn 7, biến thể sâu 4 / 7 / 10 không tự đạt bằng lời giải chính).

### Thêm theo lượt A (lớp 7) và B (điện thoại)
- Màn 6: công cụ đổi màn không giữ tay lọc của màn trước; câu báo lỗi dùng tên công cụ hiển thị, không lộ id nội bộ; bộ chia có dải chế độ (luân phiên / ưu tiên) khi đặt; biến thể 15/9 có lời giải tham chiếu.
- `insightEarned`: ★3 cần biến thể chạy ổn + dự đoán khớp + "vì sao" đúng. "Kỷ lục mới" chỉ ở lượt đạt; ngưỡng / giải thích / công thức lấy theo tham số biến thể ở mọi màn (test quét màn × biến thể).
- `diag.protectGates` (nét kéo không ghi đè ô cửa bến), `layoutIssue` (đầu cụt / vòng kín / tay thả vào ô trống / máy không ai cấp / cuống bến chưa nối) cho gợi ý theo bố cục thật.
- Đo màn 1–3 nhanh (~2–4 s ước tính); câu chuyển giao trả lời một lần; vào Sâu cần xác nhận; tên trục dễ hiểu, thuật ngữ vào chú thích; đặt công trình lên băng thì thay băng (một bước hoàn tác).
- Điện thoại: ẩn cụm nút chat / biểu cảm / ghim khi ở nhà máy (`SocialLayer`); cử chỉ từng có ≥ 2 ngón không đặt gì; khi cầm công cụ, thu phóng kẹp để ô ≥ 32 px + nút Toàn cảnh; nhãn LẤY / THẢ trên tay gắp; nút "Xoay" có chữ, tách khỏi Hoàn tác, hướng nhớ giữ qua đổi công cụ; gợi ý không dùng Đông/Tây; thẻ kết quả vừa 390 px, "Sửa tiếp" cố định bên trái, "Màn tiếp" chỉ ở thẻ đạt; nhãn bến "đang chờ món đầu…" và số nguyên; câu dự đoán màn 4/6/7/8/10/12 ghi đủ số; đặt hầm / cầu lên đầu băng của mình.
- Kiểm chứng: tsc, eslint, 1008/1008 test thế giới (trừ `service.test` cần Postgres), `gen-realtime --check`, selftest realtime 154 PASS. Lượt chơi thử mù thứ hai (D, lớp 9, điện thoại + máy tính) kiểm lại trên trình duyệt.

### Còn mở
- Nét kéo lệch một cột do phối cảnh khi ô nhỏ (C #9); Xưởng tự do còn nghèo (chưa có tay gắp, chưa có mục tiêu) — chuyển sang giai đoạn sandbox.
- Quảng trường (đợt riêng): quái đánh trong hub, không có bản đồ lớn (M / chạm minimap), vùng kích hoạt cổng nhỏ và lệch về cột trái, nhãn cổng bị thanh nút che và chưa ghi rõ "Nhà máy", nhiệm vụ không dẫn tới nhà máy, thanh máu ghi "Lữ Khách", kẹt ở cột Bảo tàng.

## Giai đoạn 1 — sửa theo chơi thử mù vòng 2 (D) (30/11/2026)

Báo cáo: `playtest/D-lop9-round2/REPORT.md`. Ảnh kiểm chứng: `shots/p1-fix2-*.jpg` (Chrome headless, `/world/preview`).

### Nguyên nhân thật & sửa
- **Bug 1 (Đạt! cạnh "CHÍNH THỨC · CHƯA ĐẠT")**: máy chủ realtime đang chạy (khởi động trước lượt sửa A·B·C) còn lõi CŨ — cầu nạp cạnh bị chấm 0/phút; client lấy `pass` của máy chủ làm nhãn thứ hai. Nay một nguồn đạt / chưa đạt duy nhất = kết quả chạy lạnh của lượt (tiêu đề); nhãn máy chủ chỉ còn *xác nhận*: `grading.gradeKey` (dấu vân tay số đo) + `officialStatus` → "Chính thức ✓" (cùng số) / "Tạm tính · máy chủ đo khác" / đang chấm / lỗi; chỉ nhận trả lời của yêu cầu MỚI NHẤT (`officialId`). Sao cạnh tiêu đề ghi rõ "kỷ lục". Test: mọi lời giải tham chiếu × hợp đồng / biến thể, chấm qua bản thiết kế phía máy chủ cùng dấu với máy.
- **Bug 2 (màn 7 ★3 "mô phỏng: 18")**: câu hỏi lấy tồn đỉnh GỒM hàng đang chạy (tuyến 4 ô → 16). Lõi chấm thêm `inventory.queuePeak = max_t(A(t − τ) − D(t))`, τ = chuyến nhanh nhất — đúng đại lượng của công thức 18 − 6 = 12; câu hỏi / mô tả / dòng chấm nói rõ "kiện đứng chờ" và vì sao bến 45/phút (24 vé, 18 kiện). Cả ba lời giải + băng chữ U 4 ô → 12.
- **Bug 3 (màn 11 Sâu "Bến 0")**: chấm đúng (cùng bản đồ, cùng bố cục, từ trống như cảnh) — bố cục tắc dần sau vài màng đầu; nhãn bến ~7/phút lúc mới chạy là ước lượng sớm. Sửa lời: kết quả Sâu ghi từng phút đo, số màng trong 2 phút khởi động ("rồi dừng hẳn"), lý do rảnh từng máy dán (đầu ra bị chặn / thiếu nguyên liệu / mất điện); đề không in sẵn s = 800 / 26⅔ — lời giải mẫu (`deep.solution`) chỉ hiện sau khi kiểm chứng, thẻ kết quả không lặp đề.
- **Bug 4 / 9 (chữ "Hướng" lệch 90°, chạm 1 ô ↓ ra ô quay trái)**: điện thoại dọc quay máy quay 90° (`cam.yaw = π/2`) nhưng chip in mũi tên theo lưới. `lib/world/factory/facing.ts`: mũi tên theo MÀN HÌNH (`viewQ`) và nói đúng thứ đi theo hướng đó: băng "chạy ↓", tay "lấy ↑ · thả ↓", máy "nhận →←↑ · ra ↓", kho, bộ chia. Test quét loại × hướng × góc máy quay đối chiếu ô cổng thật bằng hình học máy quay.
- **Bug 5**: thẻ cuộn được, `max-height` = màn − thanh trên − thanh nút; đầu thẻ (tiêu đề + tab + X) dính; điện thoại dọc thẻ kết quả cao cố định (hàng tab không nhảy).
- **Bug 6**: `specText(spec, variant)` + chữ riêng của biến thể màn 2 (6 / 3, 9 ÷ 3) cho bảng mục tiêu, giải thích, công thức, gợi ý; test quét màn 1–3 và mô tả biến thể màn 4–12 phải nêu tốc độ nguồn mới.
- **Bug 7**: `diag.orientToFeed` — bộ chia / máy / kho đặt lên ô có đúng một dòng đổ vào mà hướng chọn không nhận → tự quay đón dòng (báo bằng toast). Gợi ý không còn toạ độ lưới: `landmarkOf` ("cạnh bến A", "cách nguồn 3 ô") + ô được tô vòng vàng nhấp nháy (`hintText.at`); màn 5 có gợi ý riêng cho tay lọc chọn nhầm món.
- **Bug 8**: thẻ Xem của máy / kho / bộ chia ghi mặt nhận / xuất theo màn hình + chú thích ▲ trắng / chấm xanh (cả điện thoại); chip khi cầm công cụ cũng ghi.
- **Bug 10**: bảng mục tiêu thu gọn một dòng (tự thu khi cầm công cụ trên điện thoại, chạm để mở); ⤢ giữ công cụ (bỏ kẹp thu phóng tới khi chụm / đổi công cụ); bấm sát mép bản đồ khi cầm công cụ bắt đầu nét ở ô mép thay vì kéo máy quay, nét đang kéo thì máy quay không trượt theo phím; đổi biến thể giữ lịch sử hoàn tác (chỉ xoá — có báo — khi bản đồ mới bỏ công trình); gợi ý tính lại khi bố cục đổi; trục "Hàng tới bến" thành "Bến thấp nhất" ở màn nhiều bến, kỷ lục ghi "(lượt đạt)" / "hợp đồng chính"; sửa trong lúc chấm có toast; nhãn nút Chấm / Đo ngắn trên điện thoại; toast nhà máy xuống trên thanh nút (ngang thấp: mép phải); ẩn dòng phím chat của thế giới trong nhà máy; vòng chỉ dẫn dùng vật liệu trắng (màu vòng đúng).
- **Bug 11**: câu dự đoán màn 8 nêu quy tắc "tâm cách d ô = d + 1 ô logic"; chú thích "… = 6 s" giấu tới khi dự đoán đã KHOÁ (đã chạy bàn thử hoặc đã chấm), không chỉ tới lúc chọn đáp án.

### Test
`tests/world/factoryFix2.test.ts` (10 test hồi quy); sửa kỳ vọng cũ đã mã hoá lỗi (`factoryLevels2` băng vòng "18" → "12"; `factoryFix` B7 / B8 theo chữ mới).

### Còn mở
- Máy chủ realtime cục bộ đang chạy bản cũ → nhãn "máy chủ đo khác" cho bố cục dùng luật mới (nạp cạnh, chỗ chờ). Cần khởi động lại máy chủ realtime (và khi triển khai: web + realtime cùng phiên bản lõi).
- Bố cục màn 1–3 gỡ băng dựng sẵn không biểu diễn được trong bản thiết kế gửi máy chủ → máy chủ đo khác (nhãn đã nói đúng là "đo khác", không còn mâu thuẫn).
- Overlay dev "No link element found for chunk …css" của Turbopack (HMR CSS) — không do mã nhà máy.

## Quảng trường — sửa theo chơi thử mù (A · B · C · D)
- **Bản đồ lớn** (phím M · chạm bản đồ nhỏ, `ui/BigMap.tsx`, dữ liệu `lib/world/hubMap.ts`): mọi cổng / cửa / địa điểm / người,
  hướng 8 phương + khoảng cách từ chỗ đứng, "Mới" cho Nhà máy; nhãn khu đặt tham lam không đè chữ. **Dẫn đường**: cột sáng +
  viên kim cương trên đỉnh cổng (vẽ xuyên cây), sao + vạch trên bản đồ nhỏ, chip "Nhà máy ×" để thôi; tới nơi tự tắt.
  Bản đồ nhỏ ghim mọi cổng ở mép theo màu; chạm bản đồ nhỏ không còn tính là đòn đánh.
- **Nhiệm vụ dẫn tới Nhà máy**: "q2f — Bến của những dòng chảy" sau q2 (Sương: cổng đông bắc, M mở bản đồ). Bản lưu giữ CHỈ SỐ
  nên có `QUEST_VER` + `migrateQuestIndex` (v1 → v2: qi ≥ 2 dời +1). Lời dẫn nhiệm vụ kế chỉ mở ở Quảng trường (đang ở cảnh khác
  thì để dành tới khi về). Thẻ nhiệm vụ có nút "Dẫn đường" khi mục tiêu ở Quảng trường.
- **Cổng**: vùng bấm F các cửa ở mép vòng dạo 2 → 2,8 m (`DOOR_TRIGGER_R`) — phủ cả dải đứng được trước khung tới mép sân (test
  quét lưới); vòng phép Nhà máy to theo; nhãn "Nhà máy · Bến Bình Lưu".
- **Quái bãi tập**: `aggro 0` + `leash 7` — chỉ đánh trả khi bị đánh, không đuổi ra khỏi bãi tập (Quảng trường là chỗ an toàn).
- **Thanh máu** hiện tên đã gõ (trước: tên nhân vật "Lữ Khách").
- **Bảo tàng**: bịt khe ~1 m giữa các cột (chen vào được nhưng khó ra → kẹt); chỉ vào / ra bằng lối đông (test BFS tới điểm F).
- Kiểm trên Chrome (headless, GPU): M / chạm bản đồ nhỏ mở bản đồ; "Dẫn đường" → kim cương thấy qua tán cây; đứng 7 vị trí
  trước cổng đều hiện "F Vào Nhà máy"; đứng sát slime 6 s HP 100/100; điện thoại 390×844 bản đồ trên, thẻ + danh sách dưới.

## Cổng Nhà máy ở Quảng trường — model Blender (30/11)
- `scripts/hub-factory-gate.py` (bmesh, chạy trên Blender của server 99 qua MCP — Blender chạy nền + đường hầm SSH): node
  `hx_factory_gate` → `public/world/props/hub_factory_gate.glb` (14 008 tam giác, 18 vật liệu màu phẳng, AO nướng Cycles vào
  COLOR_0, meshopt `--lit` 1 033 → 318 KB). Hướng mỹ thuật kiểu Endfield, cùng bảng màu đảo Bến Bình Lưu của
  `factory-models.py`: thân tháp ốp tấm kem có rãnh ghép + dải đèn bạc hà, phần trên lộ khung giàn xanh ngọc, bệ bê tông viền
  sọc vàng / đen, dầm giàn Warren xanh ngọc đậm có tấm ốp kem mặt trước, sọc vàng chỉ ở hai đầu dầm, huy hiệu bánh răng + mũi
  tên dòng chảy, băng tải trên đỉnh dầm (kiện hàng do code chạy ở `CRATE_Y`), xe con + móc cẩu, hai đèn pha, cáp võng, đèn hiệu
  hổ phách, thang, ống + van, tủ điều khiển, thùng gỗ / phuy / công-te-nơ.
- `FactoryDoor.tsx`: `useGLTF` + `toonize`, khung thủ tục cũ chỉ còn là dự phòng khi thiếu node. Ảnh: `shots/hub-gate-*.jpg`.

## Giai đoạn 2 — lộ trình thực thi toàn bộ nghiên cứu (30/11, người dùng: "làm tiếp tất cả plan đã nghiên cứu … rồi push một thế")
Nguồn: RESEARCH_CODEX (tầm nhìn, 24 bài), RESEARCH_PHASE1 (còn mở), RESEARCH_RENDER (20 khoảng cách Endfield), RESEARCH_SANDBOX
(thế giới mở, Bầy Vân Rỗng, AI, thiên tai, kinh tế), RESEARCH_SCIENCE (hộp đen → hộp kính, cây công nghệ, 52 máy),
RESEARCH_ARCH (netcode, ECS 10×, API nghiên cứu). Làm theo đợt, mỗi đợt tối đa 3 nhánh song song (worktree riêng, khoá việc nặng),
gộp + kiểm + chơi thử mù rồi mới sang đợt sau; đẩy một lần khi xong đợt cuối của lượt này.

| Đợt | Nhánh | Phạm vi (tối thiểu phải đạt) |
|---|---|---|
| **A** | A1 · Mỹ thuật Endfield | decal sàn (vạch lối đi, mã tuyến, ô nền), god rays, LUT 3D, AO màn hình bậc cao, cụm cây / đá Blender (alpha-cut), lan can + sơn mép bậc, cache shadow khi đứng yên |
| | A2 · Sandbox nền | Xưởng tự do → đảo sinh theo seed ≥ 2 048² theo chunk (tất định), mỏ hữu hạn + khảo sát, hợp đồng trong thế giới, đủ công cụ (tay gắp, hầm / cầu, điện), chế độ Hoà bình, lưu / tải |
| | A3 · Hộp kính khoa học | 4 lớp mở máy (hộp đen → đồng hồ → sơ đồ → mô hình), cây công nghệ dữ liệu, đợt đầu máy Toán + Vật lý, nhiệm vụ "mở hộp" đầu tiên, kiểm máy chạy đúng mô hình |
| **B** | B1 · Thế giới phản ứng | Bầy Vân Rỗng (trường khuếch tán + đợt, tắt được = Hoà bình), triều + bão có dự báo / cảnh báo trước, AI kinh tế một phe, thị trường vùng |
| | B2 · Kiến trúc | API headless `reset / observe / apply / step` + bot chạy lô, AOI cho phòng lớn, ngân sách 10× thực thể — **xong** (mục "Giai đoạn 2 — B2 kiến trúc") |
| | B3 · Màn mới | Đầm Vọng Triều / Cao nguyên Gốm / Bãi Dấu Tích, ống lưu chất, sà lan, mạch logic, đối chiếu LP / min-cost, bài 13–24, bảng giáo viên — **màn 13–21 xong; sà lan + tín hiệu + màn 22–24 xong** (mục "Giai đoạn 2 — B3 màn mới", "B4 — sà lan + tín hiệu + bài 22–24") |
| **D** (chờ B3 xong) | D1 · UX/UI kiểu game | người dùng 30/11: "tối ưu UX/UI trong map đó để chuẩn game, dễ thao tác, dễ hiểu, không cognitive load, đẹp chuẩn game, layout game, cấm giống web" — HUD theo bố cục game (thanh công cụ dưới kiểu hotbar, thẻ ngữ cảnh nổi cạnh vật, mục tiêu gọn góc trên, không bảng / form kiểu web), phím số + bánh xe chọn, phản hồi âm / hình khi đặt, hướng dẫn trong cảnh thay chữ dài; điện thoại / tay cầm — **xong** (mục "Giai đoạn 2 — D1") |
| | D2 · Cổng Nhà máy lượt 2 | **xong** (mục "Cổng Nhà máy lượt 2") — dựng lại cổng ở Quảng trường: hình bóng công nghiệp cơ giới đọc được từ xa, bánh răng / pít-tông / xe con chuyển động, cửa sổ nhìn vào xưởng có chiều sâu |
| **C** | sửa nhỏ còn mở | nét kéo lệch một cột (C #9), D-pad tay cầm trong thẻ kết quả, báo tiến độ bài Sâu màn 7, `CoopLayer` về đúng chỗ, sương `SceneAtmos` |
## Giai đoạn 2 — A1 mỹ thuật Endfield (30/11/2026)

Theo `RESEARCH_RENDER_CODEX.md` §3 (#11, #17, #18, #19), §4.3–4.7, §6 và các mục ✗ của "Giai đoạn 1 — hình ảnh / cảnh quan". Chỉ sửa
nhóm hiển thị: `factoryLook.ts`, `dressPlan.ts`, `FactoryDress.tsx` (1 dòng), `FactoryScene.tsx`, `factoryLut.ts` (mới),
`FactoryShafts.tsx` (mới), `fx/SceneAtmos.tsx` + `fx/sceneLook.ts` (LUT, dùng chung — không đổi hành vi map khác vì chỉ bật khi
look có `lut`), `scripts/factory-props.py`, `public/world/factory/{factory_props.glb, models.json}`. Không đụng lõi
`lib/world/factory/*`, `FactoryUi.tsx`, `WorldClient.tsx`. Test mới `tests/world/factoryA1.test.ts` (7).

### Đã làm
1. **Decal sàn "sơ đồ xưởng"** (`dressPlan.planPaint` + shader sàn `PAINT`, 0 lệnh vẽ thêm):
   - **lối đi vành sân**: vạch lối trong đứt mảnh ở 0,86 ô song song vạch biên (thành làn đi bộ / xe nâng quanh sân) + **mũi tên đôi
     `>>`** theo chiều kim đồng hồ mỗi 5 ô trên đoạn biên thẳng (bản đồ ≥ 120 ô; bỏ dải hẹp, góc, ô có công trình dựng sẵn);
   - **mã khoang**: ô nền gợi ý (sân ≥ 300 ô: tới 4 khoang) có chữ stencil 7 đoạn **A1…A4** (thứ tự đọc) ở hàng đầu — vẽ giải tích
     trong ô, nét sắc mọi mức phóng; chỉ chữ A (b / d 7 đoạn dễ nhầm 6 / 0 khi nhìn xiên);
   - **không lấn băng / món**: mọi sơn phụ (lối đi, mũi tên, khoang, mã, biển mã) lùi 85 % trên ô đang có công trình / băng (đọc
     texture chiếm chỗ — tự cập nhật khi người chơi xây), lớp Quan sát vẫn nhạt (×0,3);
   - giữ nguyên: vạch biên, vạch vàng mép bậc, biển mã tuyến cạnh nguồn / bến.
2. **LUT 3D theo đảo** (`factoryLut.ts`): 32³ half-float, **miền log2 HDR trước tone map** (−10…+5 stop) trong CHÍNH pass SceneAtmos
   (một lần đọc texture 3D, 0 lượt mới, không sửa chuỗi hậu kỳ chung). LUT nướng toàn bộ chỉnh màu của đảo: chỉnh tham số cũ (cùng
   công thức shader) + **chỉnh chọn dải màu** mà tham số không làm được — Bình Lưu: lục vàng sàn / cỏ → lục ngọc bớt gắt, nước lam
   ngọc sâu hơn, cam tín hiệu giữ; Bậc Đá: lục → rêu xám, lam → thép lạnh, cam nắng chiều ấm thêm; màu gần xám gần như không đổi.
   Bậc ≥ mid; điện thoại (`low`) giữ chỉnh tham số. Móc dev `__factoryLut(false)`.
3. **Tia nắng** (`FactoryShafts.tsx`, chỉ bậc `high`): god rays màn hình không dùng được ở góc xây 56° (mặt trời không bao giờ trong
   khung, không có vật che để cắt tia) → **14 bó tia thế giới**: quad quay mặt máy quay quanh trục hướng nắng, mỗi bó 3–5 sợi sắc
   dọc trục, cộng sáng ≤ 0,3 đỉnh / ~0,05 trung bình, mờ hai đầu, bụi trôi rất chậm (giảm chuyển động → đứng), trên sân lùi còn 30 %,
   tắt dần khi máy quay < 18 m. **1 lệnh vẽ**, không đọc depth, không nhấp nháy (cường độ không đổi theo thời gian).
4. **AO màn hình bậc cao — cân nhắc, KHÔNG bật**: đo N8AO (`performance`, half-res) ở bậc `high` (DPR 1,5) màn 12: GPU 11,4 (p95 14,2)
   → **24,6 (28,5) ms**, +16 lệnh vẽ — gấp đôi khung, vượt mọi ngân sách Iris Xe. Giữ N8AO ở Siêu / Đỉnh cao; factory dựa vào AO
   đỉnh nướng trong mẫu + bóng tiếp xúc từ texture chiếm chỗ. Không sửa `WorldClient` / `gfxPresets`.
5. **Cây / bụi / đá Blender + lan can** (`scripts/factory-props.py`, 16 mẫu trong `factory_props.glb`):
   - `treeA` (Bình Lưu, 540 / 102 tam giác): thân cong ngả gió + rễ loe, **tán lưới 6 bông** icosphere dẹt đáy, lồi lõm, màu đỉnh tối
     dưới → sáng trên (+ mặt hướng lên), AO đỉnh làm tối khe — kiểu tán "bông" anime thay thẻ lá alpha khổng lồ;
   - `pineB` (mới, Eo Bậc Đá, 593 / 108): thông dáng gió, 4 tầng tán so le 2–3 cụm, kéo theo gió — thay cây lá rộng ở đảo đá;
   - `shrub` (239 / 50): bụi tròn 3 bông trên gò; `rockSet` (mới, 168 / 30): cụm 3–4 tảng đá vát mặt (vai trò "stone" → đổi màu
     theo đảo), đặt chìm nửa nước ở mép Đông / Tây — **thay đá đa diện thủ tục** (`decoGeo` chỉ còn làm dự phòng khi thiếu GLB);
   - tán lá dùng vai trò "stone" (nhám 0,92) → không loé dải specular của toon lai (lượt đầu vai trò "fixed" bóng → vệt vàng trên tán);
   - `railing` (mới, 168 / 58): **lan can mép bậc** theo đặc tả lan can cầu (cột hộp thép tối mỗi 0,5 ô, tay vịn ống vàng an toàn,
     thanh giữa, tấm chắn chân) — `planRails`: mọi cạnh tụt ≥ 1 bậc giữa hai ô đất (không ở dốc) + cạnh giáp nước của ô ở bậc ≥ 1;
     chỉ hình, không chiếm ô. Sơn mép bậc (vạch vàng đứt 0,24 ô + dải vàng trên mũ kè) giữ như cảnh quan.
   - Dựng: `blender -b --factory-startup -P scripts/factory-props.py -- --root <thư mục> --export` trên máy chủ LAN (Blender 5.2.1),
     nén `node scripts/glb-meshopt.mjs public/world/factory/factory_props.glb --lit` → **255 KiB** (trước 197 KiB); `models.json` chỉ
     đổi mục `treeA` / `shrub` + thêm `pineB`, `rockSet`, `railing` (mục cũ giữ nguyên byte).
6. **Shadow map: cache + mờ theo điểm ảnh** (`FactoryScene.FactoryLights`, `factoryLook.shadowFade`):
   - `autoUpdate = false`; chỉ vẽ lại khi khung bóng (đã khoá texel) / đảo / mẫu GLB đã nạp đổi, 90 khung sau khi đổi bố cục, hoặc khi
     mô phỏng đang chạy (bộ phận động: búa ép, kẹp, tay gắp) ở **30 Hz**. Máy quay + bố cục đứng yên, sim dừng → **0 lượt vẽ bóng**.
     Móc dev `__factoryShadow(always?)` trả { khung, lần vẽ lại }.
   - **Mờ bóng theo điểm ảnh**: vá `lights_fragment_begin` của mọi vật liệu nhà máy (toon lai, sàn, bãi cát, cỏ) — hệ số bóng của đèn
     hướng nội suy về 1 khi toạ độ bóng của điểm ảnh ra 70 → 96 % nửa cạnh vùng shadow map (thay ranh cứng ở mép vùng); sàn dùng
     CÙNG trọng số để chuyển mềm sang **bóng giả** (texture chiếm chỗ) ngoài vùng — ma trận bóng của map đang dùng (`uShMat`, khớp
     cả khi cache). Mờ theo khoảng cách máy quay (30 → 44 m) giữ cho nhìn toàn cảnh.

### Đo (Chrome headless, GPU thật Intel Iris Xe, `__perf` 3 s; cùng khung máy quay, sim dừng khi chụp, chạy khi đo)
Lưu ý: lúc đo "sau" máy có thêm nhiều tiến trình Chrome của nhánh khác (61 tiến trình) → FPS / CPU p95 dao động mạnh (CPU p95
17–29 ms cả khi tắt hiệu ứng mới); GPU trung vị đáng tin hơn. FPS · GPU ms trung vị (p95) · lệnh vẽ · tam giác:

| Khung | Bậc | Trước | Sau |
|---|---|---|---|
| Màn 3 | mid 1280×720 | 59 · 9,2 (11,8) · 62 · 38 k | 60 · 9,2 (10,3) · 56 · 35 k |
| Màn 8 gần (vai đá, lan can) | mid | 60 · 8,8 (11,5) · 57 · 50 k | 58 · 9,5 (11,0) · 54 · 56 k |
| Màn 10 | mid | 60 · 9,2 (10,5) · 70 · 49 k | 56 · 9,6 (12,4) · 62 · 50 k |
| Màn 12 | mid | 60 · 9,3 (10,3) · 70 · 50 k | 60 · 9,5 (10,9) · 64 · 55 k |
| Màn 12 gần | mid | 60 · 9,1 (10,2) · 66 · 49 k | 60 · 9,2 (10,7) · 59 · 53 k |
| Thử tải toàn cảnh | mid | 60 · 9,5 (11,4) · 42 · 359 k | 60 · 10,2 (11,2) · 43 · 355 k |
| Màn 3 | high (DPR 1,5) | 56 · 13,2 (14,5) · 62 · 38 k | 49 · 13,7 (15,0) · 58 · 35 k |
| Màn 12 | high | 56 · 13,6 (14,8) · 70 · 50 k | 43 · 13,8 (15,3) · 65 · 55 k |
| Màn 12 gần | high | 58 · 13,4 (14,5) · 66 · 49 k | 44 · 13,8 (15,5) · 60 · 53 k |
| Thử tải toàn cảnh | high | 60 · 12,5 (13,9) · 42 · 359 k | 55 · 13,3 (15,3) · 44 · 355 k |
| Màn 3 | low 390×844 DPR 2 | 60 · 2,2 (2,7) · 30 · 22 k | 60 · 3,1 (3,3) · 31 · 25 k |
| Màn 12 | low 390×844 DPR 2 | 60 · 3,3 (4,2) · 31 · 34 k | 60 · 3,4 (3,6) · 31 · 41 k |

A/B riêng từng hạng mục (màn 12, mid, cùng phiên, `__perf` 4 s):
- **Cache bóng** — sim dừng, máy quay đứng: vẽ lại mỗi khung 8,0 (9,0) ms · 74 lệnh · 65 k → cache **7,0 (8,1) ms · 54 lệnh · 43 k**,
  0 / 241 khung vẽ bóng, CPU 5,5 → 3,4 ms. Sim chạy: 8,0 (9,0) · 74 → 7,4 (9,5) · 64 (120 / 240 khung vẽ bóng).
- **LUT 3D**: tắt 7,5 (8,9) · bật 7,55 (9,1) ms — trong nhiễu đo (một lần đọc texture 3D).
- **Tia nắng** (high): tắt 10,8 · bật 11,5 ms trung vị (p95 như nhau 13,3), +1 lệnh vẽ.
- **N8AO** (high): +13 ms → không bật (mục 4).
Ngân sách: mid GPU p95 ≤ 12 ms (màn 10 12,4 một lần đo — trước 10,5; các khung khác ≤ 11,2) và ≤ 150 lệnh; điện thoại ≤ 80 lệnh — đạt.
Điện thoại màn 3 +0,9 ms GPU (sàn: đọc thêm texture chiếm chỗ + nhánh lối đi / chữ; tán lưới) — vẫn ~3 ms, xa ngân sách 14 ms.
Lệnh vẽ giảm 4–8 ở mọi màn nhờ cache bóng (đo khi sim chạy; đứng yên giảm ~20). Bậc `high` (thiết kế cho GPU rời, ≤ 16 ms) trên Iris Xe
13,7–13,8 ms.

Ảnh (trái trước / phải sau): `shots/a1-desk-{lv3,lv8n,lv10,lv12,lv12n,lv10hut,stress}.jpg` (mid), `shots/a1-high-{lv3,lv12,lv12n,stress}.jpg`
(LUT + tia nắng), `shots/a1-phone-{lv3,lv12}.jpg`, `shots/a1-lut-ab.jpg` (nửa trái LUT tắt / nửa phải LUT bật, Eo Bậc Đá); chỉ "sau":
`shots/a1-lv6crane.jpg` (cây tán bông Bình Lưu), `shots/a1-lv10hut.jpg` (thông gió + bụi Bậc Đá).

### Còn thiếu / tự đánh giá
- ✓ Sân lớn (màn 10 / 12) đọc như sơ đồ xưởng: làn vành + mũi tên luồng, khoang mã A1…A4, biển mã tuyến; sơn tự lùi dưới công trình.
- ✓ Cây / bụi / đá có hình anime riêng theo đảo, không còn khối thủ tục (trừ hải đăng / tháp nước — chưa thay); lan can mép bậc.
- ✓ Shadow map không vẽ lại khi đứng yên; mép vùng bóng không còn ranh cứng.
- ✗ Tia nắng nhìn từ góc xây chỉ là vệt sáng mảnh trên mặt biển — đúng "rẻ" nhưng chưa phải khoảnh khắc "wow"; cần góc khám phá
  (máy quay thấp) mới có giá trị thật — chờ chế độ máy quay đó.
- ✗ AO màn hình: N8AO quá đắt trên Iris Xe; phương án rẻ hơn (AO từ depth gộp vào pass SceneAtmos, ~8–12 mẫu, bậc high) chưa làm.
- ✗ LUT được nướng thủ tục từ bảng dải sắc (chưa author trong phần mềm màu); chưa có chart kiểm (xám / gốm / màu cổng / emissive)
  đo ΔY theo §6; điện thoại chưa có LUT.
- ✗ Lan can đặt theo bậc KHOÁ của bản đồ — cầu người chơi tự xây từ ô bậc ≥ 1 qua nước sẽ xuyên lan can (hình, không chặn luật).
- ✗ `rockSet` / cây chưa có LOD riêng theo chunk (đổi LOD toàn cục > 52 m như đạo cụ khác); hải đăng / tháp nước / phao vẫn thủ tục.
- ✗ Chưa đo điện thoại thật; chưa chạy `npm run test:e2e`. File public/world mới cần tải CDN: `factory/factory_props.glb`, `factory/models.json`.

## Giai đoạn 2 — A2 sandbox nền (30/11/2026)
"Xưởng tự do" cũ (24 × 16, bộ luật 1) GIỮ NGUYÊN (test co-op / blueprint / phòng realtime dùng id `sandbox`); thêm chế độ mới
**Thế giới mở** (id `world`) theo RESEARCH_SANDBOX_CODEX §1, §2, §7.2, §9, §11 và RESEARCH_ARCH §4, §7. Vào: chip màn → mục "Tự do" →
nút 🌐 "thế giới" → bảng thiết lập (seed gõ / ngẫu nhiên, preset, cỡ 2 048² / 4 096²; tiếp tục bản lưu; xuất / nhập tệp `MNW1.`).

### Thiết kế
- **Bộ sinh** `lib/world/factory/world/gen.ts` (thuần, số nguyên, `WORLD_GEN_VERSION = 1`): thế giới `size²` (≥ 2 048²), vùng 256² (đồ thị đảo:
  mật độ 55–75 % theo seed, tâm lệch ±48, bán kính 48–108; vùng xuất phát 1 trong 4 vùng giữa, r = 104), chunk 32². Value noise 4 octave
  (128/64/32/16, trọng số 8/4/2/1, smoothstep Q12) + nón đảo `1024 − ⌊1024·d/r⌋ + ⌊N/4⌋` (d = căn nguyên) → biển / bãi / 3 bậc xây;
  vách giữa bậc, dốc theo "khối dốc" 8 × 8 chọn bằng băm (¼); mỏm đá (vật cản) trên bậc ≥ 2; dải đá cứng cấm khoan (`TER.NOBORE`).
  Băm `lowbias32` (`world/hash.ts`), không Math.random / lượng giác (bảng cos/sin 64 hướng nguyên). `infoBlock` tính cả khối (lưới góc
  noise dùng chung) — cùng kết quả từng ô, ~2,6 ms / chunk; cache LRU 512 chunk.
- **Không bế tắc khởi đầu**: bến A trên nền phẳng 7 × 7 bậc ≥ 1 gần tâm đảo; mỏ cát đầu cách 16–34 ô, BFS theo đúng luật cạnh của lõi
  (cùng bậc / qua dốc) ≤ 96 ô — không có thì khoét dốc bắt buộc dọc đường lệch ≤ 1 bậc (vẫn tất định, nằm trong hàm dốc); mỏ vỏ đầu; bến B
  cách 28–48 ô có đường đi; khung đầu 128² (bội chunk) bao trọn bến A/B + 2 mỏ đầu.
- **Lõi lưới đặc → vùng xây là KHUNG trong thế giới** (`world/frame.ts`): lõi `sim.ts` cấp ~57 byte/ô cho mọi ô (2 048² = 240 MB) nên sandbox
  chạy khung W × H (128² đầu, mở rộng từng dải chunk 32 ô, trần 384² ≈ 8 MB lõi). Ngoài khung: chỉ là hàm của seed (bản đồ khảo sát lấy
  mẫu thưa). Mở rộng = dời khung qua ảnh chụp lõi (đổi chỉ số ô của món trên băng, đầu kia cặp vượt, con trỏ gộp); thứ tự hàng-cột giữ
  nguyên khi dịch → mô phỏng **bất biến tịnh tiến** (test: cùng bố cục chạy trên khung cũ / khung mở rộng Tây + Bắc → mọi bến cùng số món).
  Lý do không đụng lõi: giữ fixture vàng + bộ luật 1/2; trang thưa (sparse pages) để đợt B2 (ECS 10×).
- **Mỏ hữu hạn** (`world/runtime.ts`): cờ quặng = bit 8 / 16 chưa dùng của `tflags` (lõi không đọc, chỉ băm + ảnh chụp mang theo). Công cụ
  **Máy khoan** đặt nguồn (SOURCE) trên ô quặng; Worker VIẾT LẠI lệnh (món + tốc độ từ ẩn số của mỏ — luồng chính không biết). Mỗi mỏ:
  R0 (2 400–48 000 log-đều × preset), tốc độ / máy khoan 12–48/phút, tinh khiết 55–100 %. Món khoan rời cửa (bộ đếm `crafts` của lõi) trừ
  trữ lượng CHUNG của mỏ; 16 bậc suy giảm r = r0·(350 + 650·R/R0)/1000 (§2.2); cạn → nguồn chuyển sang lịch rỗng (`p2` = lịch "cạn").
  Mọi thay đổi đi qua lệnh `param` của lõi (ghi nhật ký) → phát lại / băm đúng (test). Không đổi `sim.ts`.
- **Khảo sát** (`world/survey.ts`): vùng chưa khảo sát = sương kín trên bản đồ; gửi đội khảo sát vùng ((40 + 15·d) xu × preset, (20 + 10·d) s,
  d = khoảng cách vùng tới vùng xuất phát) → lộ địa hình + vị trí / loại mỏ + 1 mẫu; lấy mẫu mỏ (25 xu, 30 s, +4 mẫu, tối đa 64): tinh khiết
  ± 8 điểm %, trữ lượng log-chuẩn σ 0,35, tốc độ ± 15 % → trung bình ± khoảng tin cậy t 95 % (1 mẫu: chưa có khoảng). Tối đa 2 đội cùng lúc.
- **Hợp đồng trong thế giới** (`world/contracts.ts`): bảng 3 đơn / 5 phút mô phỏng (hàm thuần của seed + kỳ + bậc), 4 bậc mở theo số đơn
  xong (cát / vỏ → lõi / tấm → bộ lọc / mảnh → màng). "Giao lượng" (Δ bộ đếm nhận của bến từ lúc nhận) và "Giữ nhịp" (2 cửa 60 s liên tiếp,
  xét cửa yếu hơn — như bàn đo §1.1). Tối đa 3 đơn; thưởng = giá chuẩn × lượng × 2 + 20; quá hạn: Chuẩn / Khắc nghiệt trừ 10 %. Xu = khởi đầu
  + bán lẻ mọi món tới bến (giá chuẩn) + thưởng − chi (khảo sát, mở rộng). Nhiều lối giải: số máy khoan / mỏ nào / chuỗi máy / đệm.
- **Preset** (§1.2): Hoà bình (mặc định: mỏ ×1,4, hạn ×1,25, 120 xu), Lớp học, Chuẩn, Khắc nghiệt. Bầy Vân Rỗng / thiên tai / AI = đợt B
  (cờ `swarm` đã có, đang tắt ở mọi preset).
- **Công cụ phase 1 đầy đủ** trong thế giới: băng + **băng nhanh** (mới là công cụ người chơi; kéo đè = nâng cấp), bộ chia luân phiên /
  ưu tiên / **lọc** (chip mới trong dải), tay gắp thường / lọc / dài, hầm / cầu, cột + gió 80 W + guồng 40 W (lưới điện bật), máy ép / lắp /
  dán / **tách vỏ** (mới là công cụ), kho, máy khoan. Thanh công cụ: desktop 11 nhóm; điện thoại 7 nút (Băng · Tay · Điện · Khoan · Máy
  gộp), nút ≥ 44 px; máy quay khi xây trên cảm ứng vẫn kẹp ô ≥ 32 px (FactoryScene có sẵn).
- **Lưu** (`worldSaveBytes`, canon + CRC32, khoá IndexedDB `world:v1` cùng CSDL `world-factory`): seed, preset, khung, trạng thái mỏ /
  khảo sát / hợp đồng / máy khoan + ảnh chụp lõi BỎ địa hình (địa hình sinh lại từ seed) + danh sách chunk đã chạm. Tự lưu 20 s + khi rời
  thế giới / đóng khu (giữ cầu nối Worker tới khi nhận bản lưu cuối, ≤ 1,5 s). Bản lưu thử: 822 byte (3 chunk), 1,2 KB sau 4:39 phút chơi.
- **Giao diện** (`components/world/factory/sandbox/`): thanh xu + khảo sát đang chạy + Bản đồ / Hợp đồng; bản đồ khảo sát 2 048² (ảnh
  256² từ bộ sinh, sương, vùng xây, bến, mỏ; thẻ vùng / thẻ mỏ có ước lượng + khoảng tin cậy; "Tới mỏ + máy khoan"; mở rộng 4 hướng có giá);
  bảng hợp đồng (đang làm: thanh tiến độ, cửa đo, còn lại; bảng đơn; đã kết thúc); lớp cảnh vệt quặng (đá quặng instanced — hình tạm, chờ
  model A1). Vi + En.

### Số đo (Node 24, laptop này)
- Sinh: điểm xuất phát 12–74 ms / seed; chunk 2,6 ms (64 chunk 169 ms); đường bến A → mỏ cát trên 40 seed × 4 preset: trung vị 34 ô,
  dài nhất 65 ô; mọi seed ≥ 1 500 ô xây liên thông với bến A trong khung đầu.
- Khung tối đa 384² san phẳng + thử tải bộ luật 2 (600 mô-đun) + 101 máy khoan trên mỏ: **20 503 thực thể, 10 217 món — tick trung vị
  0,32 ms, p95 1,0 ms; riêng vỏ sandbox 3,7 µs/tick**; số liệu thế giới (gửi 4 lần/s) 1,5–4,8 ms.
- Trình duyệt (Chrome headless, `/world/preview?p=b1`, cổng 3132): vào thế giới seed 4242 → máy quay ở bến A; máy khoan + 16 băng → bến A
  nhận cát 30/phút, xu tăng; gửi đội khảo sát vùng kề, lấy 4 mẫu mỏ (trữ lượng ≈ 5 845 (3 528–9 683), tinh khiết ≈ 95 %, tốc độ ≈ 33/phút);
  nhận hợp đồng; mở rộng Tây (khung 128 → 160, máy quay giữ chỗ, món giữ nguyên); rời sang màn 1 rồi "Tiếp tục" → khôi phục đúng khung, máy
  khoan, băng, hợp đồng, vùng đã khảo sát; điện thoại 390 × 844: thanh xu (biểu tượng), bản đồ dạng tấm dưới.

### Test — `tests/world/factorySandbox.test.ts` 11/11; cả bộ `tests/world/factory*.test.ts` 166/166 (fixture vàng giữ nguyên)
Tất định + độc lập thứ tự chunk + mép chunk khớp + `infoBlock` = từng ô + vân tay seed 1; không bế tắc (40 seed × 4 preset, cả 4 096²);
chỉ dựng chunk đã chạm (≤ 16 chunk cho khung đầu ở thế giới 4 096²); máy khoan chỉ trên quặng, bến / `param` / batch nguyên tử bị chặn;
mỏ hữu hạn (cạn đúng R0 + ≤ số máy − 1, bảo toàn món, tốc độ giảm đơn điệu, cạn rồi không khoan thêm); phát lại nhật ký khớp băm;
bất biến tịnh tiến khi mở rộng + trần 384²; khảo sát (tất định, khoảng hẹp dần, phủ ≥ 85 % trên 8 mẫu, tốn xu + thời gian, vùng chưa
khảo sát không lộ mỏ); hợp đồng (bảng tất định, giao lượng, giữ nhịp 2 cửa, vòng đời trong vỏ); lưu / tải (không lưu địa hình, < 64 KB,
chạy tiếp cùng băm / xu / hợp đồng, hỏng 1 byte → từ chối); hiệu năng.

### File dùng chung đã sửa (tối thiểu)
`lib/world/factory/host.ts` (init `world` / `worldSave`, tin `world` / `worldSave`, lọc lệnh, `afterStep`, số liệu, phát lại từ ảnh chụp gốc),
`lib/world/factory/levels.ts` (ToolId `fastBelt` / `crack` / `drill` + `toolCmd`, `isBeltTool`), `components/world/factory/factoryState.ts`
(specOf, init / tự lưu thế giới, tin Worker, băng nhanh), `FactoryUi.tsx` (công cụ mới, nhóm thế giới, `toolCfgOf` thay `isLevel2` ở chỗ
cấu hình công cụ, bộ chia lọc, thẻ máy khoan, gắn thanh / bảng sandbox, nút vào thế giới), `FactoryScene.tsx` (băng nhanh khi kéo, máy quay
theo `camFocus`, gắn `SandboxLayer`), `overlays/DiagLayer.tsx` (isBeltTool), `realtime/factory.mjs` (sinh lại). KHÔNG sửa `sim.ts`, `defs.ts`,
`levels2.ts`, file hiển thị của A1.

### Còn thiếu / để đợt sau
- Trang thưa trong lõi (B2) để bỏ trần khung 384² và chạy nhiều tiền đồn xa nhau; hiện mở rộng là một hộp bao.
- Bản đồ khảo sát chưa có thu phóng quanh vùng xây (mỏ trong cùng vùng chụm sát nhau ở tỉ lệ 1 : 4); chưa có bến ở đảo khác / sà lan
  (B3) nên mỏ xa chỉ dùng được bằng mở rộng khung.
- Hình vệt quặng là khối tạm (cần model của A1); chưa có máy khoan riêng (dùng hình nguồn).
- Bầy Vân Rỗng / thiên tai / AI / thị trường vùng (đợt B); co-op cho thế giới mở (phòng hiện chỉ nhận màn có sẵn).
- Kiểm trên Android thật; chơi thử mù cho thế giới mở.
- Môi trường: lần cuối `npx tsc` báo lỗi `@prisma/client` / `@aws-sdk/client-s3` ở file ngoài nhà máy (node_modules dùng chung đang bị
  cài lại giữa chừng?) — lần chạy trước đó trong cùng phiên tsc sạch; không có lỗi ở file của A2.
## Giai đoạn 2 — A1b mỹ thuật Endfield lượt 2 (30/11/2026)

Lý do: sau A1, góc xây 56° vẫn là "sân đá xám phẳng + băng". Lượt này nhắm thẳng vào mảng lớn nhất của khung hình — **mặt sân** — rồi
tới khung cảnh quanh sân, AO rẻ, ánh sáng. Theo `RESEARCH_RENDER_CODEX.md` §1 (AIC: sàn tấm sáng, bệ tối, tín hiệu bão hoà chỉ ở chỗ
cần đọc), §3 #3 / #4 / #6 / #11, §4.3 (AO), §4.6 (ngân sách). Chỉ sửa nhóm hiển thị: `factoryLook.ts`, `dressPlan.ts`,
`FactoryDress.tsx`, `FactoryScene.tsx`, `factoryLut.ts` (khoá cache), `fx/SceneAtmos.tsx` + `fx/sceneLook.ts` (**dùng chung** — nhánh AO
chỉ chạy khi look có `ao`, map khác không đổi), `scripts/factory-props.py`, `public/world/factory/{factory_props.glb, models.json}`.
Không đụng `lib/world/factory/*`, `FactoryUi.tsx`. Test mới `tests/world/factoryA1b.test.ts` (5).

### Đã làm
1. **Sàn xưởng kiểu AIC** (`factoryLook.DECK`, thay sàn sage / đá lát Voronoi ở cả hai đảo; 0 texture, 0 lệnh vẽ):
   - **mỗi ô là một tấm** composite sáng (Bình Lưu `#c4c8bb` ấm, Bậc Đá `#b3bdc6` lạnh) có **mạch ghép + vát mép sáng phía nắng / tối
     phía khuất** → lưới xây luôn đọc được như lưới AIC mà tương phản thấp; bu lông 4 góc; vân sợi mịn; **viền thép mô-đun 4×4**;
     tấm thép chống trượt (6 %) / nắp kỹ thuật (5 %) / **lưới thoát nước** theo nhịp mô-đun (thưa). Mọi hoạ tiết giải tích + mờ theo
     footprint điểm ảnh → không lấp lánh khi xa; viền mô-đun nhạt dần khi xa (toàn cảnh không thành lưới ô cờ);
   - **vùng sơn chức năng**: khoang (ô nền gợi ý A1…A4) sơn epoxy màu vùng (xanh ngọc nhạt, 30 %); **làn vành sân sơn tối** (vạch kem
     + mũi tên `>>` nổi trên nền tối như đường nội bộ AIC);
   - **mép sân**: mũ gờ thép tối + **dải LED bạc hà liền** (phát sáng cố định, không nhấp nháy) + vạch kem trong; **gờ nổi** thật
     (`dressPlan.planKerbs` / `kerbGeo`: mọi cạnh ô đất kề nước / ngoài lưới, cao theo bậc, 1 lệnh vẽ);
   - khi cầm công cụ xây: mạch tấm đậm thêm + ánh xanh mảnh (thay lưới vẽ đè).
2. **Khung cảnh công nghiệp Blender** (`scripts/factory-props.py`, 9 mẫu mới, AO đỉnh nướng COLOR_0, meshopt `--lit`; ảnh
   `shots/a1b-props-blender.jpg` — hàng trước LOD0, hàng sau LOD1):
   `lightMast` cột đèn pha (566 / 136 tam giác: móng + vòng chắn va vàng, thân thép tối thuôn, hộp đấu điện, hai đèn pha LED chiếu vào
   sân), `cableTray` máng cáp 2 ô (650 / 100), `powerCabinet` tủ điện (480 / 123: hai cánh, khe gió, dải LED dưới mái, biển cảnh báo
   decal), `pipeRun` giá ống 2 ô (768 / 146: ống bọc gốm đai xanh, ống nhỏ, mặt bích, van đỏ), `antennaMast` giàn ăng-ten ba chân
   (1 306 / 319), `containerStack` ba container gân vách (1 110 / 260), và **làm lại** `lighthouse` (844 / 380), `waterTower`
   (1 132 / 412), `navBuoy` (380 / 102) thay khối thủ tục của `FactoryScene.decoGeo` (giữ làm dự phòng khi GLB thiếu mẫu).
   Đặt theo luật chu vi hiện có (`planProps.industry` + `planLandmarks`): vật cao (container) chỉ bờ Bắc; cột đèn pha + tủ điện + máng
   cáp / giá ống dọc Đông / Tây nửa phía Bắc; bờ Nam (gần máy quay) không thêm gì; hải đăng góc Tây Bắc, tháp nước (Bình Lưu) / giàn
   ăng-ten (Bậc Đá) góc Đông Bắc, 2 phao ngoài nước. Mỗi loại một lệnh vẽ instancing (đổi LOD1 > 52 m). `factory_props.glb`
   255 → **492 KiB** (meshopt); `models.json` chỉ THÊM 9 mục (mục cũ giữ nguyên byte).
3. **AO rẻ trong SceneAtmos** (bậc `high`): pháp tuyến dựng lại từ 4 depth kề (chọn phía gần hơn — không chảy qua mép vật), 8 mẫu
   xoắn ốc vàng trong bán kính thế giới 0,55 m, xoay theo ô 4×4 **cố định** (không nhiễu theo thời gian), chặn khoảng cách, tắt dần
   sau 60 m; nhân vào màu trước sương. Cùng pass (0 lượt mới). Móc dev `__factoryAo(false)`.
4. **Ánh sáng / màu** (`ISLANDS`): nắng trắng ấm hơn + key 2,2, ambient đều 0,1 → 0,08 (mặt khuất có khối), trời lam trong hơn
   (Bình Lưu zenith `#5ea8d6`), nước ngọc bão hoà / sâu hơn, sương xa sáng hơn; **viền sáng máy ×1,45** (`uRimK`). LUT nướng lại theo
   grade mới (cache khoá theo đảo + grade).
5. **Móc so sánh**: `__factoryDress.setState({ a1b: false })` trả về khung hình A1 (sàn, gờ, đạo cụ mới, mốc thủ tục, bảng sáng, AO)
   — mọi ảnh / số đo dưới đây là A/B cùng phiên, cùng khung máy quay. `__factoryLookU` (uniform look) để đo riêng từng phần.

### Đo (Chrome headless, Iris Xe; máy đang có nhiều tiến trình của nhánh khác → đo XEN KẼ A/B trong cùng phiên mới đáng tin)
GPU ms trung vị (p95) · lệnh vẽ; sim chạy, `__perf` 3 s, mỗi cặp lặp 2–3 lần (A1 = móc `a1b: false`):

| Khung | Bậc | A1 | A1b |
|---|---|---|---|
| Màn 3 | mid 1280×720 | 8,8 / 7,4 (9,8 / 9,0) · 57 | 9,0 / 9,4 (10,2 / 10,4) · 70 |
| Màn 8 gần | mid | 9,9 / 7,9 (11,1 / 9,2) · 54 | 9,0 / 8,0 (10,0 / 9,0) · 63 |
| Màn 10 | mid | 9,1 / 9,0 (10,4 / 9,9) · 63 | 8,8 / 8,1 (10,0 / 9,2) · 75 |
| Màn 12 | mid | 9,1 / 8,6 / 8,4 (10,5 / 9,4 / 9,6) · 64 | 8,4 / 8,6 / 8,6 (9,5 / 9,5 / 9,8) · 76 |
| Thử tải toàn cảnh | mid | 8,2 / 10,7 (9,2 / 11,3) · 43 | 9,3 / 9,2 (10,4 / 10,2) · 52 |
| Màn 12 — chỉ AO tắt ↔ bật | high (DPR 1,5) | 11,3 / 11,7 / 11,4 (13,2 / 16,1 / 13,8) | 11,2 / 11,5 / 11,7 (14,7 / 15,6 / 13,8) |
| Màn 3 | low 390×844 DPR 2 | 3,5 (3,7) · 31 | 3,6 (3,8) · 39 |
| Màn 12 | low 390×844 DPR 2 | 3,9 (4,1) · 31 | 4,1 (4,2) · 36 |

- Riêng **sàn AIC** (màn 12 mid, `uDeck` 0 ↔ 1): 9,3 / 8,9 ↔ 9,0 / 8,6 ms — trong nhiễu. AO (12 lần đọc depth / điểm ảnh) trong nhiễu.
- Lần đo nối tiếp (không xen kẽ, nhạy với tải máy) cho mid: GPU p95 10,3–13,5 ms ở CẢ A1 lẫn A1b (A1 màn 3 p95 12,1; A1b màn 8 gần
  13,5) — dao động giữa hai lần đo cùng biến thể lớn hơn chênh A1 ↔ A1b; xen kẽ thì mid p95 ≤ 10,4 ms.
- Ngân sách: mid ≤ 12 ms p95 / ≤ 150 lệnh — đạt (≤ 76 lệnh, +9…+13 cho đạo cụ mới + gờ); điện thoại ≤ 80 lệnh — đạt (≤ 39), GPU
  ~4 ms. Bậc `high` trên Iris Xe 11–14 ms trung vị (mốc thiết kế của `high` là GPU rời ≤ 16 ms).
- Không nhấp nháy: LED / đèn đạo cụ cường độ cố định; AO xoay mẫu theo vị trí điểm ảnh (không theo thời gian).

Ảnh (trái A1 / phải A1b, cùng khung): `shots/a1b-desk-{lv3,lv8n,lv10,lv12,lv12n,lv10hut,stress}.jpg` (mid),
`shots/a1b-high-{lv3,lv12n,lv10hut,lv6crane,stress}.jpg` (AO + LUT + tia nắng), `shots/a1b-phone-{lv3,lv12}.jpg`,
`shots/a1b-props-blender.jpg` (9 mẫu mới, Cycles).

### Tự đánh giá / còn lại
- ✓ Từ góc xây, sân giờ đọc là **sàn công nghiệp tấm ghép** có mô-đun, nắp, lưới thoát nước, làn nội bộ tối, khoang sơn màu, gờ + LED
  mép sân — không còn "đá lát xám". Băng / máy vẫn nổi rõ (sàn sáng hơn, băng tối hơn).
- ✓ Chu vi có ngôn ngữ cảng công nghiệp (cột đèn pha, tủ điện, máng cáp, giá ống, container, ăng-ten); mốc ven bờ không còn khối thủ tục.
- ~ Mới khoảng **một nửa đường tới cảm giác Endfield**: còn thiếu (a) **bãi cát vàng** quanh sân — AIC là bê tông / đất đá có cấu
  trúc, cát kiểu "bãi biển" kéo về phong cách đồ chơi → thay bằng sân đỗ bê tông + kè đá (§3 #11); (b) máy vẫn là bộ mẫu Giai đoạn 1
  — chưa có bệ tối / panel sáng / một điểm nhận diện màu ở mức chi tiết của cổng `hx_factory_gate`; (c) không có kiến trúc lớn hậu
  cảnh (vách núi, tháp trung tâm) tạo chiều sâu như Valley IV; (d) đạo cụ mới chưa có biến thể (một mẫu container / tủ cho cả đảo).
- ~ AO rẻ: thấy ở chân máy / khe kè khi gần, gần như vô hình ở toàn cảnh; chưa làm mờ hai phía (hạt 4×4 rất nhẹ ở gần).
- ✗ Gờ mép sân theo đất KHOÁ — cầu người chơi tự xây ra nước vẫn đi qua gờ 4,5 cm (chỉ hình).
- ✗ Chưa đo điện thoại thật; chưa chạy `npm run test:e2e`. File public/world cần tải CDN: `factory/factory_props.glb`, `factory/models.json`.
- Môi trường: lúc làm, `node_modules/@prisma/client` và `node_modules/@aws-sdk/client-s3` của repo chính bị RỖNG (thư mục sửa lúc 11:14
  ngày 30/11, không phải nhánh này) → dev server 500. Nhánh này dùng `node_modules` phủ riêng trong worktree (junction từng gói + bản
  giải nén hai gói thiếu); repo chính cần cài lại hai gói đó.
## Giai đoạn 2 — A3 hộp kính khoa học (30/11/2026)
Theo `RESEARCH_SCIENCE_CODEX.md` §3, §4, §5.1–5.2, §6, §8, §9.1, §10, §11. Code mới gần như toàn bộ trong `lib/world/factory/science/`
và `components/world/factory/science/`; file dùng chung chỉ có móc tối thiểu (bảng cuối mục).

### Thiết kế
- **Một mô hình thực thi, bốn lớp trình bày** (`science/model.ts`). `ModelDef` = id@phiên bản + nút cây + biến (số nguyên theo thang
  khai báo: mK, mJ, µV, nL, µm, Pa, mmol…; vai trò param / state / out / carry; quyền chỉnh player / fixture / const) + `Kernel`
  (init / step / resync, bộ nhớ phụ) + L1 kênh đo + L2 bộ phận ↔ biến + L3 phương trình ba mức (lời → số thay vào → đầy đủ) kèm
  "Áp dụng khi…", giả định, bất biến, nguồn, ứng dụng liên ngành. **Định mức L0 SINH từ ca chuẩn bằng chính kernel** (`rated`), không
  gõ tay. `checkDef` kiểm khoá / kênh / bộ phận / nguồn.
- **Đơn vị nguyên** (`science/units.ts`): `floorDiv` (về −∞, quy ước công bố), `mulDiv` + `carryDiv` (BigInt khi tích > 2^53, phần dư mang
  sang tick sau → cộng dồn không trôi), `isqrt`, π = 355/113, R = 8,314 (CODATA 8,314462618), gₙ = 9,807.
- **Chạy trong lõi**: `ScienceLab` (`science/lab.ts`) là `SimExt` của `FactorySim` — chạy CUỐI mỗi tick (sau pha đoạn băng), áp lệnh
  đổi tham số ở biên tick (epoch), bước thiết bị theo id, ghi kênh (trình bày, không băm). Băm lõi trộn băm phòng thí nghiệm khi gắn;
  ảnh chụp mang `sci`. **Không gắn = lõi y hệt bộ luật 1 / 2** (fixture vàng không đổi; test đối chứng). Công cụ đo chỉ ĐỌC lõi.
- **Máy đợt đầu** — Toán (6, §5.1): M1b Thước băng (q = ρv, trần 20·v/g, đếm giao dịch đoạn băng), M2a Bàn ghép nhịp (60·y/τ, lcm,
  tỉ lệ 2 ép : 3 lắp — `rhythmPlan`), M2b Đồng hồ tồn (N = N₀ + (a−b)t, dự báo tick đầy bằng khớp đường 60 mẫu), M3b Máy quét lát
  cắt (luồng cực đại = lát cắt cực tiểu trên đồ thị xưởng THẬT từ `ports.ts`, Edmonds–Karp nguyên, chỉ ra nút thắt), M4c Bàn khớp
  đường (bình phương tối thiểu BigInt — dùng ngay trong đồ thị L1), M6 Bàn thí nghiệm (so cặp cùng điều kiện, khoảng t-Student — dùng
  khi "so lượt trước"). Vật lý (9/10, §5.2): P2a Palăng (F = mg/nη, η đo = E_thế/E_vào), P2b Guồng Máng (P = ηρgqH, đường hiệu suất có
  miền → giải thích nhãn 40 W), P2c Tủ chia watt (đọc lưới điện THẬT: s = min(Q, ⌊QS/D⌋), ⌈W/s⌉ so thời gian mẻ đo), P3a Áo nhiệt
  (hai nút, sổ mJ kín, tự thêm bước con khi h·G/C > 1), P3b Bầu khí (pV = nRT, nén đoạn nhiệt rồi ổn nhiệt), P3c Bơm và ống trở
  (Poiseuille + Reynolds kiểm dòng tầng + sổ thể tích hai bể), P4a Mạch RC (Euler h/k, sai số bước so nghiệm giải tích), P4b Kính
  Tiêu Tuyến (thấu kính mỏng, vệt nhoè theo tam giác đồng dạng, ảnh ảo được báo), P4c Hộp cộng hưởng (fₙ = n√(T/µ)/2L + đường đáp ứng
  cưỡng bức Q = 30 khi quét). Kèm C2b Cổng mảnh (đồng sản phẩm của máy tách vỏ, đọc lõi).
- **Cây công nghệ dữ liệu** (`science/tree.ts`): đủ 144 nút = 6 kỷ × 8 nhánh (Toán, Vật lý, Hoá, Sinh, Trái Đất, Thiên văn & không
  gian, Tin học, Kinh tế & vận trù) × a → b → c, cạnh kỷ trước + toàn bộ cạnh bổ sung bảng §4, cửa kỷ bằng Hồ sơ A–E (II: 12 A …
  VI: 64 D + 48 E). Mở nút bằng **nhiệm vụ** (bằng chứng đo) hoặc **nghiên cứu**: tốn điểm nghiên cứu + **thời gian xưởng chạy** +
  **kiện giao tới bến** (một hàng đợi; huỷ hoàn nửa). Hồ sơ A/B cộng thêm từ sao hợp đồng màn 4–12 / biến thể sâu (tiến trình).
- **Công cụ giảm tải nhận thức có giá** (`science/progress.ts`, hàm thuần): Sổ ghi (tự chép số đo + dự đoán + điều kiện; 3 trang miễn
  phí rồi 1 điểm/trang; I1c → 12 trang), Nhắc nhở (canh kênh sống như kho sắp đầy / máy bận thấp; đặt 1 điểm + giữ 1 điểm mỗi 10
  phút xưởng chạy, tối đa 2 — I2b → 4; hết điểm tự gỡ), Đồ thị ghim (chiếm một đầu đo; 1 cho mượn + M1b / P1c / M2c), Xem trước mô
  hình (mở L3 trước khi dự đoán → nhiệm vụ chỉ còn nửa điểm, không Hồ sơ), Khảo sát bản mẫu (mở L2 bằng 1 Hồ sơ A khi chưa có nút).
  Lặp lại cùng lượt không tạo thêm bằng chứng (§3).
- **Nhiệm vụ "mở hộp"** (`science/quests.ts`, 9 bài §6: 01–09), mỗi bài hai lượt (chính + chuyển giao đổi đúng một điều kiện). Mỗi lượt
  dựng bàn thử (FactorySim bộ luật 2 + ScienceLab), chạy đúng số tick, đọc kênh đo → chấm: máy đúng mô hình (số đo trong dung sai đáp
  số thiết kế) + dự đoán khớp lựa chọn gần số đo. Bài 01–04 dùng xưởng thật (băng, 2 ép + 3 lắp + bộ chia, lưới gió 80 W, máy tách
  vỏ), 05–09 dùng máy bàn thử. Bài 03, 05–09 cần nút kỷ I (P1a / P1b / P1c) → phải nghiên cứu trước (vòng đánh đổi).
- **Giao diện "mở máy trong cảnh"** (§9.1): thẻ công trình có nút "Mở hộp kính" (băng → Thước băng; máy → Bàn ghép nhịp / Tủ chia watt
  (màn có lưới) / Cổng mảnh (máy tách); kho → Đồng hồ tồn; bộ chia → Máy quét lát cắt; Guồng → máy bàn thử P2b). Hộp kính 4 tab
  L0–L3 (khoá theo tiến trình, có đường mở ghi rõ); L1 "Đo" chép đúng bố cục đang chơi sang bàn thử, chạy 2 phút xưởng (lõi thật, tăng
  tốc, đồ thị hiện dần), đồ thị một trục thời gian, ≤ 2 đường cùng đơn vị mỗi hàng, rút gọn min/max theo cột điểm ảnh, bảng số thay
  đồ thị, đường mờ lượt trước + M4c / M6 ngay dưới; L2 sơ đồ bộ phận (viền vàng = bộ phận đang có dòng; thấu kính có sơ đồ tia thật);
  L3 ba mức phương trình + Thiết kế (thanh trượt tham số → chạy A/B). Nút bình thí nghiệm (hàng trên) mở bảng Khoa học: Điều tra ·
  Bàn thử · Cây công nghệ · Sổ & nhắc. Tiếng Việt + Anh; nút ≥ 44 px; điện thoại dọc = tấm dưới; không hoạt hình chớp.
- **An toàn & chính xác** (§10): hoá chỉ có đồng sản phẩm cơ học (vỏ → tấm + mảnh), không hoá chất thật; mỗi máy có "Áp dụng khi…",
  giả định, nguồn (OpenStax, NIST/CODATA, BIPM, Ford–Fulkerson 1956, Lighthill–Whitham 1955, Müller & Kauppert 2004, NIST e-Handbook);
  luật chia watt ghi rõ là LUẬT GAMEPLAY; không bạo lực; không chớp (SVG tĩnh, dữ liệu chỉ tăng dần).

### Test — `tests/world/factoryScience.test.ts`
26 test, đều đạt (cùng 155 test nhà máy cũ: tổng 181/181 `tests/world/factory*.test.ts`, gồm fixture vàng bộ luật 1/2).
- **Mã ↔ phương trình** (đáp số §6, số nguyên đúng từng đơn vị): áo nhiệt 100 J → 20,1 / 39,9 °C → 99 J → cân bằng 30 °C, G = 50 → 50 J,
  so nghiệm giải tích ΔT₀e^(−2Gt/C) < 1 %; bầu khí 249 420 → 124 710 Pa (và 149 652 Pa ở 360 K), nén nóng lên / giãn nguội đi; ống
  0,062832 → 1,00531 mL/s (±1 % so Hagen–Poiseuille số thực), tỉ số 16, Re kiểm dòng tầng / rối; RC 2 · 3,5 · 4,625 · 5,46875 V, nghiệm
  liên tục 5,056964 V, sai số Euler giảm ~4 lần khi k × 4; thấu kính dᵢ = 15 cm, m = −0,5, ảnh −2 cm, dò cực tiểu vệt nhoè ±1 mm, ảnh
  ảo ở dₒ < f; palăng 1 nhánh kẹt (204 N > 150 N), η đo = 0,921 ± 0,002; guồng P = ηρgqH ± 2 mW; dây f₁ = 243,25 Hz, đỉnh quét đúng fₙ.
- **Bất biến ↔ giao dịch**: năng lượng áo nhiệt kín tới từng mJ (có rò + bếp), thể tích hai bể kín, bể cạn không âm, ổn định khi h·G/C > 1.
- **Định mức L0 sinh từ ca chuẩn** bằng chính kernel (không gõ tay); mọi `ModelDef` qua `checkDef`, nguồn https.
- **Lõi**: gắn phòng thí nghiệm đổi băm; noSleep = ngủ từng tick trong 900 tick (có lệnh đổi tham số giữa chừng, áp đúng biên tick
  301); ảnh chụp giữa chừng + nạp lại tiếp tục cùng băm (bộ đếm trình bày `segOutCnt` không nằm trong ảnh chụp → vai `sync`, không băm);
  gắn công cụ đo KHÔNG đổi băm lõi / số món giao (so từng tick 2 400 tick).
- **Nhiệm vụ**: 9 bài × 2 lượt chạy bàn thử thật, số đo khớp đáp số thiết kế, lựa chọn gần nhất = đáp án; bài 01 trần q_max = 400 và
  ρv khớp số đo; bài 02 luồng cực đại 1 800 / 1 200 món/giờ, lát cắt đúng hai máy lắp, `rhythmPlan(80, 120)` = 2 : 3, nhịp 240 tick;
  bài 03 s = 800, ⌈W/s⌉ = 120 tick = số đo. M2b dự báo tick đầy ±12 tick (khớp 24 mẫu ≥ một chu kỳ ép — cửa sổ 12 mẫu bị nhịp ép làm
  lệch 40+ tick: chính là bài học "chọn cửa sổ đo"). M4c / M6 đúng số.
- **Cây + tiến trình**: 144 nút, cạnh hướng về trước, cửa kỷ; nghiên cứu cần đủ cả thời gian lẫn kiện; huỷ hoàn nửa; sổ / nhắc nhở /
  ghim có giá, phí giữ hết điểm → tự gỡ; xem trước mô hình → nửa điểm, không Hồ sơ; lặp lượt không thêm bằng chứng.

### Số đo
- Cả tệp test khoa học ~6,6 s (Node 24, laptop i5-1135G7); 9 bài × 2 lượt chạy lõi thật ≈ 1,5 s; bài 02 (3 601 tick + luồng cực đại
  mỗi 1 200 tick) < 0,2 s.
- Trình duyệt (Chrome headless, `/world/preview?p=b1`, cổng 3133): nút bình thí nghiệm → bảng Khoa học; bài 01 chọn "200 kiện" → đo
  bàn thử ~1 s → "Đo được 200 kiện · khớp ✓ · +4 điểm · +1 Hồ sơ A · mở nút M1b"; cây kỷ I hiện M1b đã có; Áo nhiệt L1 đồ thị T₁/T₂
  hội tụ 30 °C + q giảm mũ + "Khớp đường (M4c)"; L2 / L3 khoá với hai đường mở; chế độ giáo viên mở sơ đồ tia thấu kính thật (dᵢ = 15 cm);
  thẻ băng của màn 1 → "Thước băng" (đoạn băng quay ngược → cờ kẹt, q = ρ·0). Điện thoại 390×844: tấm dưới 366 px, tab 44 px, cuộn
  trong bảng, bài 05 chạy và chấm đúng. Không lỗi console mới (chỉ cảnh báo VRM / KTX2 có sẵn của môi trường dev).

### File
| File | Ghi chú |
|---|---|
| `lib/world/factory/science/{units,model,lab,catalog,tree,progress,quests}.ts`, `science/models/{physics,instruments,math}.ts` | mới |
| `components/world/factory/science/{ScienceHud,ScienceHub,GlassBox,Chart,Diagram}.tsx`, `benchRun.ts`, `scienceStore.ts`, `science.css` | mới |
| `tests/world/factoryScience.test.ts` | mới |
| **`lib/world/factory/sim.ts`** (dùng chung) | + `interface SimExt`, trường `ext` (mặc định null), gọi `ext.afterTick` cuối `step()`, trộn `ext.hash()` vào băm, `sci` trong ảnh chụp v2 khi gắn — 18 dòng, không đổi hành vi khi không gắn |
| **`components/world/factory/FactoryUi.tsx`** (dùng chung) | + 1 import, `<ScienceButton/>` (hàng trên), `<SciencePanels/>`, `<GlassOpenButton/>` trong thẻ công trình — 4 dòng |
| **`components/world/factory/factoryState.ts`** (dùng chung) | `mirrorLayout` thêm `export` (bàn thử chép bố cục đang chơi) |
| `docs/ai-reviews/factory-map/PLAN.md` | mục này |
`realtime/factory.mjs` chưa sinh lại (người điều phối chạy `node scripts/gen-realtime.mjs` khi gộp — sim.ts đổi 18 dòng, không import science).

### Còn thiếu / việc sau
- Máy chủ phòng (co-op) chưa chạy phòng thí nghiệm: hộp kính hiện là bàn thử cục bộ (bản sao bố cục) + kênh sống từ số liệu Worker.
  Khi cần chứng cứ nộp được: gắn `ScienceLab` vào phòng authoritative + lệnh `InstallVariant / SetParam` có revision (§8.3 mục 4).
- Mới 9/10 máy vật lý (thiếu P5a Servo, P5b–c Bình chuyển pha); Hoá / Sinh / Trái Đất / Thiên văn / Tin / Kinh tế: cây đủ nút nhưng
  chưa có máy — đợt sau theo §5.3–5.8 (C2a, C3a–b, B3b, B4b, E3b, A4b–c, I4a, O4a …) và bài 10–20 §6.
- Máy bàn thử chưa có model 3D trong cảnh (đang là bảng + sơ đồ SVG); A1 (Blender) có thể làm mặt cắt §9.2 ưu tiên 2.
- Chơi thử mù §11 (12 lượt agent / cơ chế, tiêu chí 10/12 · 9/12 · 8/12) chưa chạy — cần sau khi gộp.
- Đầu đo / nhắc nhở đọc kênh sống của Worker (≤ 4 Hz); chưa có ghim cho máy bàn thử.
- Hàng nút trên trái chật trên điện thoại 390 px (thêm nút bình thí nghiệm → chip màn chỉ còn "1/12"); nên gom co-op / bản thiết kế /
  phím tắt vào một menu khi gộp với A2.
- Hộp kính của công trình hiện số 0 trước khi bấm Đo (chưa có kênh sống cho mọi biến); mở L1 → Đo là có số.

## Giai đoạn 2 — A1c mỹ thuật Endfield lượt 3 (30/11/2026)

Lý do: tự đánh giá A1b "một nửa đường tới Endfield" — bốn khoảng cách theo ảnh hưởng tới khung hình: (1) bộ máy vẫn là mẫu Giai
đoạn 1, (2) bãi cát vàng quanh sân kéo về "bãi biển đồ chơi", (3) không có kiến trúc lớn hậu cảnh, (4) đạo cụ mới chưa có biến thể.
Theo `RESEARCH_RENDER_CODEX.md` §1 / §4.2 / §5 và `RESEARCH_PHASE1_CODEX.md` §3 (máy đọc được chức năng, cổng vào / ra rõ). Thiết kế
gốc, không lấy hình / logo / tên Endfield. Chỉ sửa nhóm hiển thị + script Blender: `scripts/factory-models.py`, `scripts/factory-props.py`,
`factoryLook.ts`, `dressPlan.ts`, `FactoryDress.tsx`, `factoryModels.ts` (1 chỗ), `public/world/factory/{factory_machines, factory_infra,
factory_props}.glb + models.json`. Không đụng `lib/world/factory/*`, `FactoryUi.tsx`, `sandbox/*`, `science/*`. Test mới
`tests/world/factoryA1c.test.ts` (6). Cả bộ `tests/world/factory*.test.ts` 184/184.

### Đã làm
1. **Bộ máy lượt 3** (`factory-models.py`, ngôn ngữ chung với cổng `hx_factory_gate`): bộ chi tiết dùng chung
   - `base_deck` thay `plinth` ở mọi máy / hạ tầng có đế: **bệ thép tối hai tầng** (khối tối + tấm mặt thép lùi vào), **dải cảnh báo
     vàng / đen hai bên miệng băng** (decal, ô con giữ đúng tỉ lệ nên vạch không méo — `decal_uv_sub`), **dải LED bạc hà** trên mặt
     đứng ±Y của bệ + **vạch LED nằm trên mặt bệ** (đọc được từ camera xây nhìn xuống);
   - `posts` (khung góc xanh ngọc ôm tấm ốp), `band` / `seam` (rãnh ghép ngang / đứng), `code_plate` (**nhãn mã máy**: tấm tối + vạch
     kem kiểu mã vạch + mấu vàng — không dùng số để khỏi lẫn với số đầu ra 1 / 2 của máy tách), `led` / `led_v` / `led_h`;
   - phối màu theo AIC: thân lớn chuyển sang **tấm ốp kem** có rãnh ghép, xanh ngọc lùi về **khung / gờ mái** (máy lắp, máy tách, máy
     ghép, bộ chia, kho đệm, tay tầm xa); mái kho phát thành tấm kem + nẹp nóc / mép mái xanh ngọc + **hai ô cửa trời tối**; vòng LED
     ở cổ phễu mỏ cát, chân thân máy ghép, vành kho đệm, chân cột tay gắp, thân đế trạm gió, mũ cột sứ; LED đứng ở chân vòm lò ép,
     mặt trước kho phát, chân vòm miệng hầm; LED dọc dầm dốc đầu cầu và liền nhịp dọc dầm nhịp cầu; tay gắp có dải cảnh báo vùng tay
     quét; mép vát sáng hơn (`HL` 0,16 → 0,2);
   - **dải LED ở lá riêng `<id>_led`** (vật liệu glow → đổi màu theo trạng thái máy như đèn; cường độ không đổi theo thời gian, nhấp
     nháy khi tắc vẫn theo `blinkK` ≤ 3 Hz). `factoryModels.extractModel`: bát diện "đèn xa" (khi LOD1 không giữ đèn) chỉ tính theo
     đỉnh đèn trạng thái, bỏ lá `*_led` — nếu không bát diện phình theo dải LED (đầu cầu: ra ngoài ô, test bắt được).
   - Hợp đồng giữ nguyên: tên node, pivot, `_port_*`, kênh, LOD1 một lưới, COLOR_0 vai trò, ô 1 m, nằm gọn trong ô (test GLB thật đạt).
2. **Sân đỗ bê tông + kè khối đá thay bãi cát** (`factoryLook.shoreY` / `shoreRingGeo` / `shoreMaterial`, 0 lệnh vẽ thêm):
   - hình vành: **sân đỗ gần phẳng** 1,0 m (dốc thoát nước 2 cm) → **mũ kè phẳng** 0,12 m → **kè dốc ~30°** cắt mặt biển đúng
     `WATERLINE` (bọt bờ của biển khớp như cũ) → chân kè sâu;
   - shader (nhánh `uA1c`): tấm bê tông 2 × 0,5 m (mạch cắt, đổi tông theo tấm, vết ố, vệt bánh xe nâng mờ), **vạch vàng an toàn liền**
     trước mũ kè, mũ kè sáng có mép trước tối, **kè khối đá xếp so le** (đổi màu theo khối, mạch tối, mép trên bắt nắng), ướt + rêu sát
     đường nước; màu theo đảo (`apron` / `revet` / `paintY` trong `ISLANDS`);
   - cỏ ven bờ chỉ còn mọc ở khe giữa mũ kè và kè khối đá (thưa hơn).
3. **Khối chắn sóng bốn chân** (`tetrapod`, 85 / 42 tam giác; `dressPlan.planArmor`): hai hàng so le quanh đường nước, gom cụm có khoảng
   trống, bờ Nam thưa hơn; tránh cửa eo và cụm đá A1. Một lệnh vẽ instancing.
4. **Kiến trúc lớn hậu cảnh** (`dressPlan.planSkyline`, mẫu Blender trên trụ bê tông nổi): `warehouseHall` (nhà xưởng cảng: tường ốp tấm
   mạch dọc, cột khung xanh ngọc, mái thép tối có giếng trời, cửa cuốn + dải cảnh báo, dải cửa sổ, quạt hút, biển mã lớn — 1 642 / 410),
   `gantryCraneXL` (cẩu giàn bờ: chân xanh ngọc, cần hộp kem có LED, khung chữ A + dây giằng, buồng máy, xe con + cabin — 1 254 / 495),
   `siloCluster` (4 si-lô kem đai xanh ngọc, hành lang băng tải + nhà tháp đầu — 1 668 / 414), `coolingTower` (hyperboloid bê tông hai
   đai — 730 / 244), `centralTower` (tháp điều phối, mốc chân trời — 792 / 348). Chỉ phía Bắc (xa máy quay — ở góc 56° không bao giờ
   che sân), mép gần nhất cách lưới ≥ 6 m; Eo Bậc Đá đặt gương + thêm tháp làm mát. Lô riêng, **không đổ / nhận bóng**, LOD1 sớm hơn
   (34 m), điện thoại luôn LOD1.
5. **Biến thể đạo cụ**: `containerStackB` (hai container chồng thẳng + một container cam nằm cạnh), `powerCabinetB` (trạm biến áp nhỏ: cánh
   tản nhiệt, ba sứ xuyên, rào chắn vàng). THÊM (không thay) trên bản đồ vừa / lớn; `box20` tách ra dùng chung.
6. **Móc so sánh**: `__factoryDress.setState({ a1c: false })` trả lại bãi cát A1b, ẩn khối chắn sóng / hậu cảnh / biến thể (mẫu máy
   không đổi được bằng móc — so máy bằng ảnh trước / sau và cận cảnh Blender).

### Đo (Chrome headless, Iris Xe, `__perf` 3 s, sim chạy). GPU ms trung vị (p95) · lệnh vẽ · tam giác
"Trước" = đầu phiên, GLB + cảnh A1b (đo nối tiếp). "A1c tắt / bật" = cùng phiên, GLB lượt 3, móc `a1c`.

| Khung | Bậc | Trước (A1b) | A1c tắt (máy mới) | A1c bật |
|---|---|---|---|---|
| Màn 3 | mid 1280×720 | 9,1 (11,8) · 66 · 43 k | 10,3 (11,6) · 66 · 45 k | 10,1 (11,1) · 73 · 57 k |
| Màn 8 gần | mid | 9,1 (9,9) · 59 · 61 k | 9,9 (10,8) · 58 · 60 k | 10,2 (11,3) · 63 · 73 k |
| Màn 10 | mid | 9,0 (10,7) · 74 · 60 k | 10,1 (11,7) · 74 · 59 k | 10,8 (11,8) · 83 · 77 k |
| Màn 12 | mid | 9,1 (10,6) · 76 · 67 k | 11,1 (12,3) · 76 · 67 k | 10,4 (12,5) · 84 · 88 k |
| Màn 12 gần | mid | 9,3 (13,2) · 66 · 59 k | 9,7 (11,5) · 66 · 60 k | 10,6 (11,9) · 71 · 75 k |
| Thử tải | mid | 9,3 (13,8) · 52 · 362 k | 10,0 (10,8) · 52 · 366 k | 10,5 (13,9) · 60 · 386 k |
| Màn 3 | high (DPR 1,5) | 13,5 (16,6) · 67 | 12,9 (14,6) · 67 | 12,9 (14,6) · 75 |
| Màn 12 | high | 13,9 (16,8) · 76 | 13,8 (15,7) · 77 | 13,6 (15,3) · 85 |
| Thử tải | high | 16,0 (18,7) · 53 | 11,5 (12,5) · 53 | 11,7 (12,5) · 61 |
| Màn 3 | low 390×844 DPR 2 | 2,2 (2,6) · 37 · 29 k | 3,5 (3,6) · 37 · 30 k | 3,6 (3,9) · 39 · 35 k |
| Màn 12 | low | 2,7 (4,0) · 36 · 46 k | 4,0 (4,1) · 36 · 46 k | 4,1 (4,3) · 39 · 55 k |

- Đo nối tiếp dao động ±1–2 ms p95 giữa hai lần cùng biến thể (máy có tiến trình của nhánh khác; cột "Trước" đo ở đầu phiên lúc máy
  nhẹ hơn — chênh "Trước" ↔ "A1c tắt" ở điện thoại / mid phần lớn là tải nền, không phải mẫu máy: tam giác chỉ +1…+2 k). **A/B xen kẽ 3
  lần** (trung vị, A1c tắt → bật): thử tải 10,0 (10,9) → 9,8 (10,8); màn 12 9,1 (10,8) → 9,7 (10,9); màn 10 9,4 (10,4) → 10,1 (11,4) ms.
  Ngân sách mid p95 ≤ 12 ms — đạt khi xen kẽ (≤ 11,4); hai lần đo nối tiếp chạm 12,5 (màn 12) / 13,9 (thử tải) trong cùng dải nhiễu
  với "trước" (13,8). Lệnh vẽ ≤ 85 (≤ 150); điện thoại ≤ 39 (≤ 80), GPU ~4 ms.
- Chi phí: tam giác LOD0 bộ máy 16 647 → 18 509 (+11 %), LOD1 4 370 → 4 420; hậu cảnh + khối chắn sóng +12…+21 k tam giác / khung,
  +5…+9 lệnh vẽ (mỗi loại một lô). Shader vành: vài phép tính / điểm ảnh, không texture.
- File (meshopt `--lit`): `factory_machines.glb` 431 → 495 KiB, `factory_infra.glb` 256 → 273 KiB, `factory_props.glb` 504 → 780 KiB.
- Giảm chuyển động / chớp: không thêm gì chuyển động; LED cường độ cố định, đổi màu theo trạng thái như đèn (nhấp nháy khi tắc ≤ 3 Hz).

Ảnh (trái trước / phải sau, cùng khung): `shots/a1c-desk-{lv3,lv8n,lv10,lv12,lv12n,lv10hut,stress}.jpg` (mid), cận cảnh trong game
`shots/a1c-desk-{lv3c,lv8c,lv10c,stressc}.jpg`, nhìn xa về phía Bắc (trái = móc `a1c: false`) `shots/a1c-desk-{lv3far,lv10far}.jpg`,
`shots/a1c-high-{lv3,lv12n,stress,lv3c}.jpg`, `shots/a1c-phone-{lv3,lv12}.jpg`; **cận cảnh từng mẫu** (Blender, cùng camera — trái
lượt 2 / phải lượt 3) `shots/a1c-closeup-{machines,infra}.jpg`; tờ mẫu lượt 3 `shots/p1-models3-{lod0,lod1,30m}.jpg`; đạo cụ mới
`shots/a1c-props-blender.jpg`.

### Tự đánh giá / còn lại
- ✓ Mảng lớn nhất quanh sân không còn "bãi biển": sân đỗ bê tông + vạch vàng + mũ kè + kè khối đá + khối chắn sóng đọc như bến cảng
  công nghiệp; nhìn xa có chiều sâu (nhà xưởng, cẩu giàn, si-lô, tháp làm mát, tháp điều phối).
- ~ Bộ máy: ở cận cảnh đã có bệ tối hai tầng, LED, dải cảnh báo, khung xanh ngọc, nhãn mã; ở camera xây mặc định (máy ~25–40 px) khác
  biệt còn nhỏ — chủ yếu đọc được vạch LED trạng thái quanh bệ + dải cảnh báo miệng băng. Silhouette vẫn là mẫu Giai đoạn 1; muốn
  "ra chất AIC" ở tầm xa cần làm lại khối lớn (mái phẳng sáng + hộp máy tối lộ cơ cấu, tỉ lệ kem / tối / màu nhấn rõ hơn) — chưa làm.
- ~ Hậu cảnh: đúng vai trò chiều sâu nhưng trụ bê tông nổi trên mặt biển chưa có bọt / vệt ướt quanh chân (biển chỉ tính bọt theo mép
  lưới) và chưa có sương xa riêng — nhìn hơi "đồ chơi đặt trên nước"; ở khung xây mặc định chỉ thấy phần đáy ở mép trên màn hình.
- ✗ Góc bo của vành: toạ độ dọc cạnh đổi trục ở đường chéo → mạch tấm bê tông / khối đá gãy ở 4 góc (mốc ven bờ che phần lớn).
- ✗ Chưa đo điện thoại thật; chưa chạy `npm run test:e2e`. File public/world cần tải CDN + cập nhật dấu `lib/world/assetVersions.json`:
  `factory/factory_machines.glb`, `factory/factory_infra.glb`, `factory/factory_props.glb`, `factory/models.json`.

**Dựng lại**: `blender -b --factory-startup -P scripts/factory-models.py -- --root <repo> --export --render` rồi
`blender -b --factory-startup -P scripts/factory-props.py -- --root <repo> --export` (props GỘP vào models.json → chạy sau), nén
`node scripts/glb-meshopt.mjs public/world/factory/<file>.glb --lit` cho ba GLB.
## Giai đoạn 2 — B1 thế giới phản ứng (30/11/2026)
Theo RESEARCH_SANDBOX_CODEX §4 (Bầy Vân Rỗng), §5 (đối thủ AI — một phe kinh tế), §6 (thiên tai, dự báo, dự trữ), §7 (thị trường vùng,
gói thầu, công bằng), §9 (authority, ngân sách), §10 Phase 2, §11 (biến số, bất định). Chạy CẠNH lõi như A2: `SandboxRuntime.afterStep()`
gọi `WorldB1.afterStep()` sau mỗi tick; mọi tác động lên công trình đi qua LỆNH lõi (`param` p0 / p1 / p2, `remove` / `place` cột) → vào
nhật ký lõi, phát lại / băm đúng; lệnh B1 phát ở tick t áp ở pha lệnh tick t + 1 (§9.1). **Không sửa `sim.ts` / `topo.ts`**, không dùng
`SimExt` (A3 giữ chỗ đó) — không cần móc mới.

### Thiết kế
- **Thông số** (`world/b1cfg.ts`): bảng preset §1.2 (ân hạn 20 / 12 / 8 phút, phát thải ×0,65 / 1 / 1,25, trần đợt 36 / 96 / 144, dãn đợt
  12 / 8 / 5 phút, hazard ×0,45 / 1 / 1,35, cảnh báo tối thiểu 120 / 60 / 45 s, trần áp lực 2 / 3 / 4, chu kỳ AI 400 / 200 / 120 tick, nút
  planner 128 / 256 / 512). **Hoà bình**: tắt bầy, tắt mọi tác động thời tiết (chỉ QUAN SÁT — cảnh báo gắn nhãn), vẫn có thị trường + đối
  thủ. Biến seed §11.1: #24 phát thải thiết bị, #25–26 biên độ / chu kỳ triều, nước dâng, #27–28 hệ số vào Bão / Nóng, #33 khí chất bầy,
  #34 mật độ tổ, #35–36 độ nhạy / chu kỳ mùa cầu, #42–43 khẩu vị rủi ro / độ kiên định của phe, #51 độ khuất gió bến A / B. "Hồ sơ seed"
  trong bảng Thời tiết: biến lộ (hải đồ) hiện số, biến ẩn hiện "? suy từ quan sát". Ghi đè `b1o` (manifest / test) lưu theo bản lưu.
- **Trường nhiễu** (`world/noise.ts`, §4.1): lưới chunk 32² phủ cả thế giới (64² / 128² ô lưới, mảng đặc nhỏ), chỉ cập nhật tập hoạt động
  + láng giềng mỗi 40 tick, luồng cạnh `sign·⌊D·|ΔC|/256⌋` từ ảnh cũ, tiêu tán `⌈k·C/256⌉`, chặn 0–65 535. D theo địa hình (biển 48, bãi /
  bậc 1 = 40, bậc 2 / 3 giảm 8, vách trừ 8 mỗi bậc chênh, [8, 48]); k 4–12 theo vùng + seed (biển 5) → 4·Dmax + kmax ≤ 256. Sổ nguồn / tiêu
  tán / hút / tràn giải thích ĐÚNG từng đơn vị chênh tổng (test). Nguồn = phần công đã làm (bộ đếm `crafts` của lõi): lò ép / tách 48, máy
  lắp 36, máy dán 18 mỗi mẻ (= 24 / 12 mỗi 40 tick ở công danh định), máy khoan 4 / món; giữ dư phần nghìn. Đối thủ phát nhiễu ở đảo nhà
  (nhiễu lan qua biển — ngoại tác thật).
- **Bầy Vân Rỗng** (`world/swarm.ts`, §4.2–4.3, KHÔNG bạo lực: mây hình học làm nhiễu / ăn mòn "ổn định"): tổ sinh theo seed 3–6 chunk quanh
  bến A (ngoài bảo hộ 2 chunk, tổ đầu bắt buộc có đường), ngân sách B ∈ [0, 300] tích `max(0, C − 16)/32` mỗi epoch (phần dư nghìn — ngưỡng
  chỉnh theo đo: tổ cách 3 chunk chỉ thấy ~2–5 % nhiễu nguồn), tiến hoá Evo mỗi 1 200 tick (u = 1 + min(10, ⌊C̄/128⌋) + 3·tổ bị dẹp), 256
  mở Lăng Trụ, 640 mở Diều Vệt (bay). Đợt: B ≥ 24 + hết ân hạn + có đường + director (dãn đợt, trần áp lực: đợt 2, bến đóng 2, bão 1, ngập 1)
  → khoá điểm, CẢNH BÁO ngay (thành phần, điểm mục tiêu, vùng 12 ô), xuất phát sau `⌈minWarn/20⌉·20 + 20` tick. Mục tiêu theo khí chất:
  chunk ồn nhất (máy khoan trước) / cột điện / gần tổ nhất theo đường. Đường đi: flow field Dijkstra ngược theo chunk (8 hướng, cửa sổ khung
  ± 8 chunk, Thoi / Lăng Trụ đi đất + nước ven bờ ×3, Diều Vệt bay), trong chunk đích đi thẳng + lệch đội hình 1–3 nhóm. Bám: Thoi 6 / 20 tick,
  Lăng Trụ 12 / 40, Diều Vệt 8 / 30 (tầm 3 ô); đổi mục tiêu trong 8 ô quanh điểm mục tiêu (luôn trong vùng cảnh báo); bám tối đa 1 200 tick
  rồi rút về tổ (trả nửa điểm). Công trình: máy khoan 60, cột 40, tháp 120 ổn định; về 0 → máy khoan NGỪNG (p2 lịch rỗng) / cột ĐỔ (lệnh
  `remove`, ghi chỗ để dựng lại); hồi 1 / 40 tick khi không có mây trong 8 ô. **Phòng thủ**: Tháp ổn định (cột p0 = 1, 30 xu) — mỗi 20 tick
  trừ 10 × tỉ lệ điện của lưới cho mây gần nhất trong 6 ô; Bộ lọc nhiễu (cột p0 = 2, 20 xu) — hút ≤ 24 nhiễu / chunk / epoch × tỉ lệ điện;
  tháo hoàn 50 %; "Sửa tất cả" (máy khoan 4, cột 2, tháp 15 xu; chỗ bị chiếm thì bỏ); "Đội ổn định" 60 xu / 60 s dẹp một tổ (tăng tiến hoá).
  Mở tổ mới theo lịch preset (tổ ≥ 40 điểm, 2–5 chunk, ưu tiên nhiễu 80–240, dựng 600 tick, tối đa 8).
- **Thời tiết + triều** (`world/weather.ts`, §6.1): chuỗi Markov 4 trạng thái mỗi 600 tick theo vùng, ma trận §6.1 với cột Bão / Nóng × hazard
  × seed, bốc bằng băm (seed, vùng, epoch) — hàm thuần, camera không tham gia. Triều LUT 1 024 pha (nội suy bảng cos nguyên), chu kỳ 8 / 12 /
  16 phút, biên độ 2–4; nước dâng khi Bão (2–4) / Gió (1). Tác động (không Hoà bình): mực ≥ 4 → bãi thấp (bậc 0) ngập — máy khoan trên bãi
  ngừng; mực ≥ 5 + độ khuất → bến ĐÓNG (p2 lịch rỗng: hàng dồn trên băng, không mất); Bão: trạm gió 60 %, Gió 125 % (p0 watt, giữ > 40 để
  hình trạm gió đúng); Nóng: máy khoan 75 %. **Lịch cảnh báo**: mỗi 20 tick nhìn trước H = lead tick (trạng thái tới đó đã XÁC NHẬN), phát
  cảnh báo cho mọi khởi phát tổn thất (ngập, đóng bến A / B, gió giảm, nóng) + "hết" khi tan; tác động chỉ bắt đầu từ H + 20 nên không gì
  xảy ra trước khi kịp báo. **Dự báo**: luỹ thừa ma trận từ trạng thái đã xác nhận (hiệu chuẩn — test tần suất + Brier < khí hậu học),
  miễn phí 1 bước; tin cấp 1 (6 xu / 10′) 4 chân trời, cấp 2 (15 xu) 6 chân trời tới 15 phút + xác suất đóng bến; điểm Brier của dự báo Bão
  hiện trong bảng. **Bảo hiểm đóng bến** (§6.2): phí = ⌈p·50 xu·1,25⌉ + 1 xu, p = xác suất CÓ ít nhất một lần đóng trong 10 phút (quy hoạch
  động có hấp thụ, cùng mô hình bến công); bồi thường = giây đóng × giá trị giao trung bình 2 400 tick trước, ≤ trần. Gói thầu có force
  majeure: hạn lùi theo thời gian bến đóng.
- **Thị trường vùng** (`world/market.ts`, §7.1): khớp lệnh GỌI mỗi 120 tick từng món (7 món): giá làm khối lượng khớp lớn nhất → lệch cung
  cầu nhỏ nhất → gần tham chiếu → thấp hơn; mép cùng giá chia tỷ lệ + dư lớn nhất, hoà luân phiên ghế; phí 1 % (tối thiểu 0,1 xu); giá theo
  HÀO (0,1 xu) để cát 1 xu vẫn có bước giá. Bến công: thang cầu 150 % → 50 % giá gốc × mùa (± độ nhạy seed), thang cung nhập 160 % / 220 %.
  Hàng giao tới bến → (gói thầu đã trúng của bến đó) → KHO BẾN → bán theo giá sàn / giữ hàng của người chơi. Tham chiếu = trung vị 15 phiên
  có giao. Bán lẻ cố định của A2 được thay bằng thị trường (bản lưu A2 chuyển: thu nhập cũ giữ thành "legacy", hàng đã giao không bán lại).
  **Gói thầu** (§7.2): mỗi 3 phút một gói (món theo bậc, lượng, giá trần 130–160 %, hạn), nộp giá KÍN trong 60 s, ký quỹ 10 % giá trị trần;
  giá thấp nhất thắng (hoà: sớm hơn → ghế luân phiên); giao đủ → giá × lượng + hoàn ký quỹ; trễ → trả phần đã giao, phạt ≤ 25 % phần thiếu
  (từ ký quỹ).
- **Đối thủ AI** (`world/rival.ts`, §5.1, §7.3): một phe (triết lý theo seed: Hiệp Xưởng Vòm / Liên Bến Cánh Buồm / Hội Gốm Cố Kết / Viện Đo
  Lạch), đảo nhà = vùng có đảo gần vùng xuất phát nhất. Kinh tế trừu tượng nhưng trên MỎ THẬT (trữ lượng chung, khai thác qua cùng sổ mỏ,
  suy giảm / cạn như người chơi), máy (lò ép / máy lắp / máy tách), trạm gió chịu thời tiết vùng nhà, tháp, kho; xây miễn xu như người chơi
  nhưng mất thời gian (một công trình một lúc); khảo sát / lấy mẫu / tháp / ký quỹ / tin dự báo tốn xu như người chơi; bến nhà đóng khi bão.
  Quyết định: `RivalObs` (chỉ công khai + của phe: thị trường đã khớp, gói thầu không kèm giá kín, dự báo theo cấp tin đã mua từ trạng thái đã
  xác nhận, cảnh báo bầy của phe, nhiễu đo ở nhà, ước lượng mỏ từ MẪU của phe) → utility 5 trục §5.1 (−80 khi đổi kế hoạch trước bàn giao
  trong cửa kiên định) → HTN (điện trước máy, mỏ đã biết trước máy khoan, khảo sát khi chưa biết) → ý định (≤ 8 / 100 tick, áp ở tick sau,
  kiểm như thao tác người chơi, có nhật ký). Biên lợi nhuận × mức đủ đầu vào (dư của chính phe + suất nhập 4 / phút khi còn lãi) × độ bão hoà
  tồn → không xây tràn. Đe doạ bầy ở đảo nhà trừu tượng (cùng luật cảnh báo trước; tháp giảm thiệt hại). Lý do quyết định giải mật sau
  6 000 tick; người chơi thấy sổ bến công (lượng phe đã bán, gói đã trúng), công trình chỉ khi đã khảo sát vùng nhà của phe.
- **Tất định / lưu**: mọi ngẫu nhiên là băm theo seed; thao tác người chơi + lệnh xây vào `journal` của vỏ (phát lại cả thế giới từ đầu →
  cùng `worldHash()` = băm lõi ⊕ băm B1). Bản lưu `world:v1` (cùng khoá IndexedDB / tiền tố MNW1.) lên **v2**: thêm `b1` (nhiễu thưa, bầy,
  đối thủ, thị trường, gói thầu, bảo hiểm, cảnh báo gần đây…) + `b1o`; đọc được v1 (chuyển sang, không mất xu). Bản lưu giữa chừng ~7,7 KB.
- **Giao diện** (vi + en): thanh sandbox thêm chip thời tiết (trạng thái + mực nước; ẩn trên điện thoại dọc) + nút "Tình hình" (huy hiệu =
  cảnh báo sắp tới). Dải cảnh báo TĨNH (tối đa 3, đếm ngược, ẩn được; điện thoại: phía dưới) — không chớp, không trượt. Bảng "Tình hình":
  Cảnh báo (danh sách + Sửa tất cả), Thời tiết (đang áp, đã xác nhận tới bao lâu, bảng xác suất + thanh, Brier, mua tin, đồ thị mực nước
  10 phút với ngưỡng ngập / bến, bảo hiểm, hồ sơ seed), Thị trường (giá khớp + khối lượng, 15 phiên, kho bến, giá sàn ± / giữ–bán, gói thầu
  nộp giá kín ±, gói đã trúng + tiến độ + force majeure), Nhiễu · bầy (bản đồ nhiệt chunk trên nền địa hình, khung, tổ, mây, tháp; sổ bảo
  toàn; tiến hoá; đơn vị; Đội ổn định; bật nhiễu trên mặt đất), Đối thủ. Công cụ mới trong nhóm "Phòng hộ" (điện thoại: trong nhóm Điện):
  Tháp ổn định 30 xu, Lọc nhiễu 20 xu. Cảnh 3D (`B1Layer`, instancing, không Blender): mây bát diện / lăng trụ / tứ diện màu chàm–tím–lam
  + bóng tròn dưới đất, nội suy 4 Hz; tan rã = mảnh mờ dần (giảm chuyển động: vòng tĩnh, không xoay / nhấp nhô); tinh thể tháp + vòng tầm
  6 ô khi có điện, đĩa bộ lọc; cọc gãy ở cột đổ, vòng tím trên máy khoan bị nhiễu; tấm nước trên bãi khi ngập; mưa khi Bão (tắt khi giảm
  chuyển động); nhiễu theo chunk trên mặt đất (tuỳ chọn). Móc dev `__sandbox.setWorldInit({ …, b1o })` cho QA / giáo viên thử manifest.

### Số đo (Node 24, laptop i5-1135G7)
- Tải thử khung 384² san phẳng + thử tải bộ luật 2 (600 mô-đun) + ~21 000 cột làm mục tiêu, Khắc nghiệt ân hạn 0 (bầy đang tấn công, thị
  trường, đối thủ): **38 484 thực thể, 21 668 công trình theo dõi, tối đa 24 mây, 869 chunk nhiễu — tick trung vị 0,175 ms, p95 1,23 ms;
  riêng vỏ A2 + B1 trung vị 9,4 µs, p95 0,50 ms**; số liệu thế giới gửi luồng chính 4,4 ms (4 lần / s). Tải A2 cũ (Hoà bình): tick trung vị
  0,26 ms, vỏ 6,1 µs.
- Cảnh báo trước: 6 seed × 3 preset (ân hạn 0, hazard ×3, 15 phút): **1 140 tổn thất, 100 % có cảnh báo phát trước ≥ ngưỡng preset** (loại:
  máy khoan bị nhiễu, cột đổ, đóng bến, gió giảm, nóng, đảo đối thủ), tổn thất của bầy nằm trong vùng cảnh báo.
- Đối thủ Hoà bình 40 phút (seed 4242): 58 công trình, bán 1 592 món, doanh thu ~9 000 xu, mục tiêu đổi giữa gia công / khảo sát / mỏ / thầu.
- Trình duyệt (Chrome headless, `/world/preview?p=b1`, cổng 3136): vào thế giới Chuẩn seed 4242 → chip "Êm ≈2" + "Tình hình"; năm tab hiện
  đúng (1366 × 768); Khắc nghiệt ân hạn 0 + phát thải ×40 (b1o): cảnh báo "Bầy Vân Rỗng đang tập hợp (7 thể: Thoi Rỗng) — xuất phát sau
  46 s" đếm ngược trên dải cảnh báo → mây bay tới cụm máy khoan, máy khoan bị nhiễu có vòng tím, cột đổ thành cọc gãy, tháp có vòng tầm;
  Bão có mưa. Điện thoại 390 × 844: bảng thành tấm dưới 366 px, không cuộn ngang, mọi nút ≥ 36 px (nút chính 44 px), chip thời tiết ẩn để
  thanh không đè chip trạng thái điện. Không lỗi console mới (chỉ cảnh báo THREE.Clock có sẵn).

### Test — `tests/world/factoryB1.test.ts` 13/13; cả bộ `tests/world/factory*.test.ts` 217/217 (fixture vàng giữ nguyên)
Bảo toàn chính xác trường nhiễu (sổ = tổng, không âm, lan sang chunk kề, tắt nguồn về 0, hệ số trong miền); thời tiết (ma trận hàng 1 000,
hazard chỉ cột Bão / Nóng, chuỗi tất định, tần suất 60 000 epoch khớp ma trận ±25 ‰, Brier < khí hậu học, xác suất đóng bến ∈ [0, 1] tăng
theo cửa sổ, triều đủ biên độ); khớp lệnh (ví dụ sổ giá §7.1 = 50 @ 8, đường bậc §7.1 cân bằng 50, phân bổ mép, phí, gói thầu thắng);
**cảnh báo trước mọi tổn thất** (6 seed × 3 preset); **Hoà bình không tổn thất** (nhiễu lớn + bão 30 phút: không bầy, bến / trạm gió / máy
khoan không bị chỉnh, có cảnh báo quan sát); **tất định + phát lại** (hai lượt cùng băm mỗi phút; phát lại nhật ký từ đầu = cùng băm; lưu /
tải giữa chừng → cùng băm + xu); chuyển bản lưu v1 → v2; **đối thủ không đọc thông tin ẩn** (quan sát y hệt sau khi đổi giá thầu kín của
người chơi, ngân sách tổ, thời tiết chưa xác nhận, ẩn số mỏ chưa lấy mẫu; quyết định = hàm của quan sát); vòng đời đối thủ; thị trường phản
ứng cung cầu + giữ hàng + giá sàn + gói thầu thắng → giao → trả; tháp / bộ lọc / sửa; bảo hiểm; hiệu năng.

### File
| File | Ghi chú |
|---|---|
| `lib/world/factory/world/{b1cfg,noise,swarm,weather,market,rival,reactive}.ts` | mới |
| `components/world/factory/sandbox/{B1Hud,B1Layer}.tsx`, `b1.css` | mới |
| `tests/world/factoryB1.test.ts` | mới |
| `lib/world/factory/world/runtime.ts` | gắn `WorldB1`: lọc lệnh (tháp tốn xu, trạm gió theo thời tiết, máy khoan ngập / nóng), `cmd()` + `journal`, thao tác B1, xu = sổ B1, `worldHash()`, bản lưu v2 + chuyển v1, `docks` / `updateDeposit` công khai, tốc độ / ngừng máy khoan qua `b1.syncDrill` |
| `lib/world/factory/world/{gen,spec}.ts` | preset bật bầy + mô tả (không đổi bộ sinh / WORLD_GEN_VERSION); công cụ stab / silencer |
| **`lib/world/factory/host.ts`** (dùng chung) | lệnh xây của thế giới đi qua `world.cmd()` (lọc + nhật ký) — 1 chỗ |
| **`lib/world/factory/levels.ts`** (dùng chung) | ToolId `stab` / `silencer` + `toolCmd` (cột p0 = 1 / 2) |
| **`components/world/factory/FactoryUi.tsx`** (dùng chung) | 2 icon + TOOL_META + nhóm "Phòng hộ" (điện thoại: nhóm Điện) — 7 dòng |
| `components/world/factory/sandbox/{SandboxHud,SandboxLayer,sandboxState}.tsx/ts` | gắn chip / dải cảnh báo / bảng B1, `B1Layer`, panel "b1", móc dev `__sandbox` |
| `realtime/factory.mjs` | sinh lại (levels.ts đổi) — `--check` khớp |
Không sửa `sim.ts`, `topo.ts`, `defs.ts`, `factoryRender.ts`, `FactoryDress.tsx`, `factoryLook.ts`, `dressPlan.ts`, `factoryModels.ts`,
`scripts/factory-*.py`. **Móc lõi cần thêm: không** (tháp ổn định chưa tiêu điện vì cột của lõi không có tải — nếu muốn tháp "20 W" thật
cần lõi cho cột mang tải p0; hiện tháp chỉ cần lưới có trạm phát và bắn theo tỉ lệ cấp điện).

### Còn thiếu / việc sau
- Cân bằng: đối thủ Hoà bình kiếm ~9 000 xu / 40 phút (mạnh so với người mới) — cần chơi thử mù + chỉnh giá nhập / bão hoà / chu kỳ quyết
  định; ngưỡng tổ (16 / 32) chỉnh theo đo trên tải thử, cần kiểm với xưởng thật nhiều máy.
- Tháp ổn định không tiêu điện (giới hạn lõi, xem trên); chưa có Màn khiên / Trạm sửa / Vách gốm §4.2; mây không bị vách chặn (đường đi
  theo chunk, không theo ô); Diều Vệt chưa có lưới khiên.
- Động đất / xung lưới / sự kiện đuôi §6.1, §11.5 chưa làm; cửa hồi phục §11.5 chưa làm (chỉ có trần áp lực + dãn đợt).
- Thị trường: người chơi chỉ BÁN (chưa mua hàng nhập về bến — cần cổng nhập có lệnh lõi); chưa có sổ lệnh nhiều cảng / chênh giá vận tải.
- Đối thủ: một phe trừu tượng (không xây công trình thật trong khung); chưa có ngoại giao / claim đất §5.2; giao gói thầu của phe là trừu tượng.
- Co-op: phòng realtime chưa chạy thế giới mở (B1 chỉ ở Worker solo).
- Chơi thử mù cho B1; kiểm Android thật.

## Giai đoạn 2 — C sửa nhỏ (30/11/2026)

Đợt C của lộ trình (bảng "Giai đoạn 2 — lộ trình"). Không đụng luật chơi / chấm (fixture vàng giữ nguyên), không sửa file của
B1 (`lib/world/factory/world/*`, `sandbox/*`) và B2 (`sim / topo / host / room / save / stress`, Worker, realtime). Sửa:
`FactoryScene.tsx`, `FactoryUi.tsx`, `factoryState.ts`, `factoryLook.ts` (`pickGround` thêm `lift`), `factory.css`,
`components/world/input/gamepad.ts` (thẻ `data-padnav`), `components/world/fx/SceneAtmos.tsx`; mới `lib/world/factory/gesture.ts`,
test `tests/world/factoryFixC.test.ts` (3 test). Kiểm trên Chrome headless (GPU thật, đầu vào CDP thật: chuột, chạm, tay cầm giả qua
`navigator.getGamepads`).

| # | Mục | Tái hiện? | Kết luận / đã làm |
|---|---|---|---|
| 1 | Nét kéo băng lệch một cột (C #9, D #9 / d) | **Có** — 1280 × 720, Xưởng tự do: kéo thẳng dọc màn 5 ô ở cột 1 (rìa trái) → `(1,13…9)` rồi **rẽ sang (0,8)**: cột lưới hội tụ về điểm tụ nên nét thẳng trên màn trôi ~1 ô | **Đã sửa.** Ô cuối tính theo điểm chạm LIÊN TỤC so với TÂM ô đầu (`gesture.dragEnd`): trục phụ giữ thẳng tới khi lệch ≥ ¼ chiều dài trục chính (kẹp 1…2 ô); rẽ có chủ ý vẫn ra chữ L. Tia chọn ô của nét kéo giao **mặt băng** (`pickGround(…, BELT_LIFT = 0,1)`) trên đúng mặt bậc (chọn theo bậc đã có từ Giai đoạn 1). Chưa rời ngưỡng chạm (10 px chạm / 5 px chuột) = đúng MỘT ô ở ô đầu với hướng đang chọn (trước: rung ngón qua mép ô → nét 2 ô, ô đầu quay theo hướng rung — "chạm–chạm 1 ô ↓ ra ô quay ngang"). Sau sửa: cùng nét → `(1,13…8)` thẳng; 390 × 844 chạm–chạm 1 ô hướng ↓ có rung 8 px → 1 ô đúng hướng. Hồi quy: máy quay nhà máy thật (PITCH 0,98, FOV 45°) — nét thẳng dọc ở rìa khung `floor` ra cột khác, `dragEnd` giữ cột; mặt băng vs mặt sàn sát mép ô |
| 2 | Tay cầm: D-pad trong thẻ kết quả / bảng | **Có** (thẻ kết quả `role="status"`, thẻ dự đoán / công trình `data-nonmodal`, danh sách màn `listbox` — tay cầm không tới được) | **Đã sửa.** `gamepad.ts`: phần tử `data-padnav` thành "bảng" khi tiêu điểm đang ở trong nó (D-pad / cần trái chuyển nút, Ⓐ bấm, Ⓑ = Esc + trả tiêu điểm về cảnh). Nhà máy gắn `data-padnav` cho thẻ kết quả (4 dạng), thẻ dự đoán / Sâu, thẻ công trình và khối trên trái (hàng nút + danh sách màn + mục tiêu). Kết quả tới khi đang dùng tay cầm → tiêu điểm tự vào "Sửa tiếp" (`data-padfirst`); **D↓** (khi NHẢ nút — vào lúc nhấn thì D↓ còn giữ bị tính là "đi xuống") vào thẻ đang mở trên cùng: kết quả > dự đoán / Sâu > công trình > chip màn. Kiểm bằng tay cầm giả: kết quả → "Sửa tiếp", D→ / D← chuyển nút, Ⓐ đóng thẻ; D↓ → chip màn, Ⓐ mở danh sách, D↓ / D→ chọn màn, Ⓑ đóng; thẻ công trình D↓ → "Đóng", Ⓑ bỏ chọn. Chưa thử tay cầm thật |
| 3 | Tiến độ bài Sâu màn 7 / màn 5, huỷ được | **Một phần.** Bài M/D/1 8 × 35 phút **không còn** (màn 7 sâu đã đổi thành thiết kế đệm theo P95 ở lượt sửa A·B·C). Đo trên trình duyệt: chấm / kiểm chứng màn 4–11 ≈ 0,1 s, **màn 12 ≈ 0,9 s (hợp đồng) / 1,1 s (Sâu)**. Lỗi thật: bấm ✕ huỷ rồi kết quả **vẫn bật ra** khi Worker trả lời (`graded` / `deeped` không kiểm lượt) | **Đã sửa.** Mỗi yêu cầu chấm / kiểm chứng có id (`sendGrade` / `sendDeep`); huỷ / đổi màn → bỏ trả lời của id cũ (co-op: bỏ kết quả máy chủ của lượt đã huỷ). Nút Chấm khi đang chạy hiện % **ước tính** theo thời gian thật của lượt trước cùng màn / chế độ (chặn 95 %, lượt đầu 0,6 s; điện thoại chỉ "× 41%"), tooltip nói rõ là ước tính. Kiểm: màn 4 / 7 / 12 huỷ ngay → về Xây, không có kết quả. % thật cần lõi báo tiến độ giữa chừng (`host.ts` của B2 chấm một mạch trong Worker) → đề xuất cho B2: tin tiến độ mỗi cửa sổ đo |
| 4 | `CoopLayer` về đúng chỗ | **Không** — đã chuyển ở "Giai đoạn 1 — cảnh quan" (`FactoryScene()` sau `<FactoryOverlays />`; A2 chèn `<SandboxLayer />` giữa hai dòng, thứ tự anh em không ảnh hưởng); `WorldClient.tsx` không còn dòng tạm | Không cần sửa |
| 5 | Hàng nút trên trái chật ở 390 px | **Có** — chip màn 390 px: "4/12 N… ☆☆☆" (tên rộng 27 / 88 px) | **Đã sửa.** Màn hẹp (≤ 900 px / ngang thấp — `useCompact`): co-op · bản thiết kế · phím tắt gom vào menu **⋯** (mục có chữ, viền xanh khi đang bật; chạm ngoài / Esc đóng); ≤ 480 px (điện thoại dọc) nút Khoa học cũng vào menu và chip bỏ sao (sao vẫn ở danh sách màn). Đo: 390 × 844 chip "4/12 Nhịp Qua Khe" đủ tên (88 / 88), 844 × 390 đủ tên + sao + nút Khoa học, máy tính giữ hàng nút cũ |
| 6a | Bảng mục tiêu điện thoại che nguồn | Không còn (vòng 2: tự thu một dòng khi cầm công cụ) — kiểm 390 × 844 | — |
| 6b | ⤢ tự đổi công cụ sang Xem | Không còn (vòng 2) — bấm ⤢ khi cầm Băng: vẫn Băng | — |
| 6c | Camera trượt khi kéo băng gần mép | Không còn (vòng 2: bấm sát mép bắt đầu nét ở ô mép; đang kéo nét thì phím di chuyển không trượt máy quay) — kiểm theo mã | — |
| 6d | Hoàn tác sau khi vào biến thể không báo | Không còn (vòng 2: đổi biến thể giữ lịch sử; chỉ xoá — có toast — khi bản đồ mới bỏ công trình) — kiểm màn 4: vào biến thể rồi Hoàn tác gỡ đúng công trình | — |
| 6e | Chỉ số đầu bảng lệch | Không còn (vòng 2: "Bến thấp nhất", kỷ lục ghi "(lượt đạt)" / "hợp đồng chính") — kiểm theo mã | — |
| 6f | Sửa trong lúc đo bị bỏ qua lặng lẽ | **Một phần** — chuột / chạm đã có toast (vòng 2) nhưng phím **R** (xoay công trình dưới con trỏ), **Ctrl+Z / Ctrl+Y**, nút Hoàn tác, Ⓐ tay cầm, dán bản thiết kế vẫn im lặng | **Đã sửa.** `measureLocked()` chặn + báo ở `issue` / `undo` / `redo` (mọi đường sửa đi qua đây): "Đang chấm — bố cục đang khoá. Đợi kết quả … hoặc bấm ✕ để huỷ rồi sửa." Kiểm: Hoàn tác + R khi đang chấm → toast, bố cục không đổi |
| 6g | Nhãn "Đang đo" / "Chấm" bị cắt ở 390 px | Không còn (vòng 2: nhãn ngắn); nhãn % mới vừa khít (29 / 29 px ở 390 và 844) | Nhãn điện thoại khi chạy = "× 41%" |
| 6h | Toast / tooltip đè chữ | Không còn (vòng 2) — 390 × 844 toast nằm giữa, trên thanh nút, không đè bảng mục tiêu / thanh nút | — |
| 7 | Sương `SceneAtmos` không nhận máy quay ở map khác | **Có** (mã: `cam` null → máy quay gốc toạ độ, tan = 1 ở mọi map trừ nhà máy) | **Đã sửa** (máy quay thật cho mọi map). Chụp trước / sau cùng khung ở điểm xuất hiện của 8 map (Bờ Sóng, Thung lũng, Vùng Kỳ quan, Chợ, Xuyến, Bất Khả, Hư Không, Phòng học — đổi qua `__atmos.cam` trong cùng phiên): chênh trung bình 0,6–4 / 255 (Hư Không 8,3 nhưng sương TẮT ở đó — chỉ là hạt bay), độ sáng trung bình lệch ≤ 0,7, ảnh hiệu chỉ có mép vật (chuyển động nhàn rỗi) — mức sương không đổi vì ở góc nhìn người thứ ba hầu hết điểm ảnh gần hơn `start` (16–30 m) và trời bị loại. Không cần chỉnh lại tham số. Khác biệt chỉ lộ khi máy quay cao / xa gốc toạ độ (bay, ống nhòm) — nay đúng như thiết kế. Ảnh ở thư mục nháp của lượt (không đưa vào repo) |

### Kiểm chứng
`npx tsc --noEmit -p .` sạch; eslint các file sửa sạch; `tests/world/factory*.test.ts` + `tests/world/hub*.test.ts` **231 / 231**;
`gamepad.test` + `factoryLook.test` + `inputBuffer.test` 15 / 15. `npm run test:e2e` không chạy (bốn kịch bản e2e là trang điểm số /
soạn neo / bài học / trang chủ cần DB — không phủ thế giới).

### Còn lại
- % chấm thật (không ước tính) cần lõi báo tiến độ (B2 / `host.ts`).
- Tay cầm thật chưa thử; menu ⋯ chưa có nút tắt riêng trên tay cầm (vào bằng D↓ → chip màn → D→).
- Vùng chết nét kéo (¼ chiều dài, ≤ 2 ô) làm khó rẽ 1 ô ở cuối nét dài trong MỘT nét — rẽ bằng nét thứ hai.
## Giai đoạn 2 — B2 kiến trúc (30/11/2026)

Theo `RESEARCH_ARCH_CODEX.md` §1, §2 (AOI), §4 (layout / lập lịch), §5 (giữ TypeScript), §7 (API nghiên cứu) và `RESEARCH_SANDBOX_CODEX.md` §9.
Code mới: `lib/world/factory/{paged,aoi}.ts`, `lib/world/factory/api/{env,bot}.ts`, `scripts/factory-run.mjs`, `scripts/factory-bench.ts`;
test mới `tests/world/factory{Paged,Api,Aoi}.test.ts`.

### Quyết định
- **Giữ TypeScript** (§5 phương án A). Lõi theo trang + bỏ đống ở pha đoạn đưa 100 k thực thể vào ngân sách → chưa có hệ nào chạm cổng
  mở prototype WASM (p95 `step()` > 8 ms, một hệ ≥ 30 % đường nóng sau tối ưu). Đo lại khi có tải megabase (2 triệu món, 2 000 đơn vị).
- **Lưới theo trang thay vì đổi chỉ số ô**: chỉ số ô LOGIC giữ nguyên `c = y·W + x` (khoá đoạn, thứ tự pha đoạn, băm, ảnh chụp, lệnh,
  `p1` của cặp, `tileList` — KHÔNG đổi); chỉ chỗ cất mảng theo ô là thưa: `sim.at(c)` → chỉ số lưu `khe · 1024 + (y mod 32) · 32 + x mod 32`.
  Lưới đặc: `at(c) = c` (đường cũ nguyên vẹn). Khe 0 = trang rỗng chỉ đọc (không công trình, không đất). Nhờ giữ chỉ số logic, mọi
  fixture vàng + fuzz chạy được ở lưới theo trang và phải cho CÙNG băm từng tick — một chỗ quên đổi `at()` lộ ra ngay ở test.
- **Trang là bộ đệm**: địa hình của trang = nguồn địa hình (hàm của toạ độ — bộ sinh theo seed; mặc định phẳng) + sổ sửa địa hình
  (`terr`, ghi mọi `setTerrain / setRamp / setCellTerrain`, vào ảnh chụp + băm). Trang cấp khi đặt / kiểm lệnh / đọc `terrainAt`, kèm
  **lề 8 ô** quanh mỗi công trình (≥ tầm xa nhất của luật: cặp 6, cột 6, tay dài 2 + ô kề) → mọi phép đọc địa hình / ghi của luật nằm
  trong trang thật. Băm / digest / ảnh chụp không phụ thuộc trang nào đã cấp (test: bóng ma rải rác cấp thêm trang → cùng băm, cùng
  digest; bản nạp lại cấp ít trang hơn → chạy tiếp y hệt). Lỗi tìm ra nhờ API: vỏ sandbox đọc `tflags` ở trang chưa cấp → máy khoan bị từ
  chối khi phát lại (không có bóng ma cấp trang) → thêm `sim.terrainAt(c)` cho mã ngoài lõi + test hồi quy.
- Băm bộ luật 2 ở lưới theo trang: phần địa hình = sổ sửa (phần còn lại là hàm của nguồn nằm ngoài lõi — seed của thế giới). `hash(false)`
  bỏ phần địa hình để đối chiếu hai lưới. Bộ luật 1 (fixture vàng) không băm địa hình → lưới theo trang cho đúng băm vàng.
- **Pha đoạn gom-sắp**: khoá đoạn được đánh thức trước pha đoạn (việc dồn, hẹn giờ, pha thực thể) gom vào mảng rồi sắp MỘT lần (sắp mảng
  kiểu số), trộn với đống chỉ chứa khoá đánh thức trong pha (> khoá đang chạy) → cùng thứ tự khoá, bỏ ~5 500 lần đẩy / rút đống mỗi tick.
  Chỉ số lưu của đoạn (ô đầu, ô cuối, ô đích, khoá) tính sẵn khi dựng đoạn → vòng nóng không dịch toạ độ.
- **Thế giới mở**: khung > 384² (`frame.ts` `framePaged`) chạy lõi theo trang, nguồn = bộ sinh (khối có lề 1 ô để gỡ dốc đúng mép khung);
  mở rộng qua ngưỡng giữ nguyên trạng thái (bất biến tịnh tiến, test). Vỏ chạy có `RuntimeOpts { frameMax, fullFrame }`: headless (API, bot)
  dùng khung = cả thế giới (2 048² / 4 096², tiền đồn ở mỏ xa, không cần mở rộng). **Giao diện vẫn trần 384²** (`FRAME_MAX`): gương luồng
  chính + lưới địa hình / trang trí còn dựng mảng W × H (terrainMesh, dressPlan, factoryLook) — cần cửa sổ hiển thị theo chunk (nhánh hiển
  thị) trước khi mở trần ở trình duyệt; lõi + Worker đã sẵn (host xuất địa hình đặc từ nguồn cho khung cỡ giao diện).

### Số đo (Node 24, i5-1135G7, máy có 2–3 agent khác chạy song song — nhiễu ±30 %; `scripts/factory-bench.ts`)
Thử tải bộ luật 2, 3 000 mô-đun = **102 000 thực thể**, 51 000 món, 1 200 tick đo sau 60 s làm nóng:

| | Tick trung vị / p95 / p99 | Việc / tick | writeItems (cả bản đồ) | Băm | Dựng lại nét 16 ô | ArrayBuffer |
|---|---|---|---|---|---|---|
| Trước (lưới đặc 448 × 564) | 1,41 / 4,07 / 5,92 ms | 478 thực thể + 5 530 đoạn | 3,0 ms | 72 ms | 0,3–2,2 ms | 58 MB |
| Lưới theo trang 4 096², trước tối ưu pha đoạn | 3,59 / 9,98 / 17,0 ms | như trên | 5,3 ms | 87 ms | 0,5–5,4 ms | 86 MB |
| **Sau — lưới đặc** | **1,00 / 3,87 / 6,7 ms** | như trên | 2,5–5 ms | 66–81 ms | 0,2–1,2 ms | 58 MB |
| **Sau — lưới theo trang 4 096²** | **1,42 / 4,9 / 7,1 ms** | như trên | 4–6 ms | 76–88 ms | 0,3–1,3 ms | 86 MB (278 trang; lưới đặc 4 096² sẽ là ~1 GB) |

→ Đạt ngân sách 10× (trung vị ≤ 2 ms, p95 ≤ 8 ms) ở cả hai lưới. p95 cao hơn trung vị ~3× vì 3 000 mô-đun giống hệt nhau xong mẻ cùng
tick (đỉnh đồng bộ). Bộ nhớ lõi theo trang ≈ 61 B / ô đã cấp (mảng nới gấp đôi theo số trang). 5 tiền đồn trên 4 096²: 58 trang
(0,35 % thế giới), mảng theo ô 3,8 MB thay vì 976 MB.
Còn lại / đề xuất (chưa cần ở mức này): băm 70–90 ms ở 100 k thực thể (digest phòng mỗi 2 s → nên băm theo chunk bẩn tăng dần §2);
`writeItems` cả bản đồ 3–6 ms (AOI chỉ xuất khung nhìn); nếu megabase trượt: tách băng theo nhóm độc lập sang 2–4 Worker
(SharedArrayBuffer, §4) trước, WASM chỉ cho hệ chiếm ≥ 30 %.

### API nghiên cứu (`lib/world/factory/api/env.ts`)
- `FactoryEnv.reset(seed, spec)` với `spec` = `{kind: "world", size, preset, fullFrame}` | `{kind: "level", level, mode}` | `{kind: "stress"}`;
  `observe({rect, entities, terrain})` thuần (tổng giao theo món, mất, món trên băng, năng lượng; thế giới: xu, bến, mỏ đã biết + ước lượng,
  bảng đơn, đơn đang làm; khung: thực thể + địa hình ≤ 128² gồm `edge` = luật cạnh của lõi); `apply(actions)` (lệnh xây hoặc thao tác
  thế giới — kiểm trước, có hiệu lực ở ĐẦU tick kế); `step(n)`. Ngân sách tách: quan sát (1 + ô/1 024 + thực thể/256), hành động, tick.
- Gói chạy `mn-run/1`: API + `ENGINE_VERSION` + `RULES_HASH` (FNV-64 bảng luật dữ liệu) + `WORLD_GEN_VERSION` + kịch bản + seed + nhật ký
  `[tick biên, hành động]` + số tick + digest (lõi + thế giới, bỏ thời gian thật). `replayBundle` từ chối khác phiên bản, phát lại → so digest.
- Bot mẫu `api/bot.ts` (`contract-greedy/1`): BFS ngược từ bến theo luật cạnh trên địa hình quan sát → máy khoan ở ô quặng gần nhất + băng,
  nạp cạnh thêm máy khoan; nhận đơn khớp (món, bến) mỗi 20 s. Seed 7 (2 048², Hoà bình, 8 phút): 4 tuyến (24–50 ô băng), giao 418 cát + 434
  vỏ, 2 đơn xong / 0 quá hạn, 155 hành động. Thế giới 4 096² khung cả thế giới chạy được, phát lại khớp.
- CLI `node scripts/factory-run.mjs --seeds 1-8 --ticks 12000 --workers 2 --out runs.jsonl --bundles runs/` (worker_threads, JSONL; tự chạy
  lại với `--no-experimental-strip-types`, ts-node transpile — cùng mã TS với Worker); `--replay runs/run-7.json` → thoát 1 nếu lệch.

### AOI phòng co-op (`lib/world/factory/aoi.ts` + `realtime/factoryhost.mjs`)
Giao thức (chế độ CHIẾU — bên cạnh chế độ bản sao cũ, không đổi tin cũ):
- `fj {…, pm: 1}` → `fjd {…, pm: 1, W, H, chunk: 32}` (không ảnh chụp lõi). Client gửi khung nhìn `fv {x0, y0, x1, y1}` (ô; `{v: null}` = ẩn;
  ≤ 5 / s; cạnh ≤ 256 ô).
- Máy chủ đăng ký chunk 32² giao khung (lề trễ 1 chunk khi HUỶ — rung máy quay không đăng ký / huỷ liên tục; ≤ 64 chunk / client,
  ≤ 12 chunk mới / lượt — giới hạn tải đồng thời), giữ `client → chunk` + `chunk → số người đăng ký`.
- Mỗi 4 tick (5 Hz): gói mỗi chunk có người đăng ký dựng MỘT lần (bố cục: id, loại, hướng | khoá, toạ độ, p0–p2; động: món lượng tử 1/8 ô +
  trạng thái / tiến độ thực thể không phải băng) + FNV-32 của byte; mỗi client chỉ nhận phần ĐÃ ĐỔI so với lần gửi trước cho chính nó:
  `fpc {ep, T, se, a: [[chunk, bố cục b64 | null, động b64 | null, băm bố cục, băm động]…], u: [chunk huỷ]}`. Băng dồn / máy đứng = 0 byte.
- `ep` = epoch phòng (phục hồi sau sập → epoch mới), `se` = lượt khung nhìn (client bỏ gói của khung cũ). Nối lại = vào lại + gửi khung →
  mốc mới. Lệnh, biên nhận, thành viên, con trỏ, digest phòng đi qua giao thức cũ (`fc` / `fst` / `frj`).
- Revision theo ô của phòng chuyển sang Map thưa (bản đồ lớn không cấp `Int32Array(W·H)`).

Băng thông (`tests/world/factoryAoi.test.ts`; 4 tiền đồn thử tải × 1 360 thực thể trên 2 048², khung nhìn 64 × 40 ô quanh một tiền đồn, JSON trên dây):

| | Mốc khi vào | Ổn định (10 s) |
|---|---|---|
| Bản sao đầy đủ (giao thức cũ: ảnh chụp lõi base64) | 250,7 KB | lệnh + digest (~0,15 KB/s) nhưng client chạy CẢ lõi |
| Chiếu cả bản đồ (không AOI) | 269,7 KB | 91,6 KB/s ở 5 Hz → 18,3 KB/s với khung khoá 1 Hz |
| **Chiếu AOI** | **17,6 KB** | 21,4 KB/s ở 5 Hz → **4,3 KB/s** với khung khoá 1 Hz + bit "đang chạy" (≤ 8 KB/s ngân sách Wi-Fi §1) |

Vùng tĩnh (không công trình / băng dồn): 0 tin sau mốc. Lõi theo trang không cấp trang cho chunk trống khi chiếu.

### Test
- `factoryPaged` (10): fixture vàng bộ luật 1 ở lưới theo trang (trang 8², cấp NGƯỢC) đúng băm vàng; mọi fixture + 6 hạt fuzz: lưới theo trang
  (cấp sẵn / cấp dần, trang 8² / 32², noSleep, checkTopo) = lưới đặc từng tick; ảnh chụp giữa chừng nạp lại; trang là bộ đệm (băm, digest,
  ảnh chụp không đổi); trang rỗng không bị ghi; 4 096² 5 tiền đồn (bộ nhớ, = tiền đồn trên lưới đặc, nạp lại); nguồn địa hình + cạnh mép
  trang + sổ sửa; Thế giới mở mở rộng qua 384² (bất biến tịnh tiến); headless khung cả thế giới, mỏ xa > 800 ô, lưu / tải, máy khoan ở trang
  chưa cấp (hồi quy).
- `factoryApi` (5), `factoryAoi` (3), `realtime/selftest.mjs` thêm 6 kiểm chế độ chiếu.

### API công khai đã đổi (nhánh B1 / hiển thị lưu ý)
- `FactorySim`: mảng theo ô (`land, height, tflags, ramp, edge, cell, segOf…`) đánh chỉ số bằng **`sim.at(c)`** (lưới đặc = c, mã cũ chạy
  nguyên) và có thể được cấp lại khi cấp trang — đừng giữ tham chiếu mảng qua lệnh / tick. Đọc địa hình từ ngoài lõi: `sim.terrainAt(c)`;
  ghi: `setTerrain / setCellTerrain`. Mới: `pg`, `ensureAround`, `pagedCells`, `denseTerrain`, `liveKeys`, `rrCells`, `pagedLike`,
  `hash(withTerrain = true)`. `SimOptions.paged`, `Snapshot.paged`. `SimExt` / `afterTick` không đổi.
- `world/frame.ts`: API cũ giữ nguyên; thêm `DENSE_FRAME_MAX`, `framePaged`, `frameTerrain`. `world/runtime.ts`: `new SandboxRuntime(init,
  opts?: RuntimeOpts)`, `frameMax`, `worldSaveFromBytes(b, frameMax = FRAME_MAX)`; dòng kiểm quặng của máy khoan dùng `terrainAt`.
- `FactoryRoom.cellRev`: `Int32Array` → `Map<number, number>`.
- `scripts/gen-realtime.mjs`: gói `realtime/factory.mjs` thêm `paged`, `aoi`.

### Còn lại
- Client chiếu trong trình duyệt (vẽ từ `fpc` thay vì bản sao) + cửa sổ hiển thị theo chunk để mở trần khung 384² ở giao diện.
- Hướng / tốc độ tuyến thay cho vị trí từng món ở phần động (đường cong §2 — giảm thêm băng thông khi băng chạy tự do); quyền xem / fog-of-war
  theo chunk; nhiều Worker cho băng; băm tăng dần theo chunk; GC trang trống lâu không dùng (hiện trang chỉ cấp, không thu hồi).

## Cổng Nhà máy lượt 2 — lầu cổng xưởng cơ giới (D2, 30/11/2026)

Người dùng: "modeling lại cổng đến factorio cho thật đẹp, bắt mắt, đúng chuẩn dẫn đến công nghiệp cơ giới". Thiết kế gốc theo tinh
thần Arknights: Endfield (công nghiệp sạch, anime) — không dùng hình / logo / tên Endfield hay Factorio.

### Thiết kế (scripts/hub-factory-gate.py → `hx_factory_gate`)
- **Lầu cổng 6,9 × 8,4 m**: hai trụ ốp kem (vát góc ngoài, rãnh ghép) trên bệ thép tối có nẹp LED bạc hà; đầu cổng vát hai góc
  trên, gờ thép tối; **hộp đèn huy hiệu** (bánh răng + ba chữ V dòng chảy phát sáng, mã khoang "MN-01" chữ stencil); **mái hắt**
  thép trên cửa với dải LED + hai đèn pha chúc xuống sân trước; sân trước thép tối có vệt đèn dẫn + chữ V sơn chỉ vào cửa.
- **Cụm bánh răng thật** trên mặt đầu cổng: A 20 răng (Ø ~2,9 m, nhô khỏi mép phải), B 10 răng nhô khỏi nóc (hình bóng răng
  từ xa), C 8 răng — cùng mô-đun 0,13, pha răng tính để ăn khớp (`mesh_phase`). Chốt trên bánh A kéo **thanh truyền + con trượt
  + cần pít-tông** chạy trong ray dẫn / xi-lanh dọc trụ phải (cơ cấu tay quay – con trượt đúng hình học).
- **Cửa cuốn** 3,6 × 3,95 m (nan kem xen kẽ, thanh đáy xanh ngọc + sọc vàng / đen — chỗ cơ khí nguy hiểm duy nhất ở mặt trước
  cùng mép lanh tô và ray ngưỡng), quạt thông gió tròn ở trụ trái, đèn xoay hổ phách trên nóc, ăng-ten + lan can thao tác.
- **Sau mép đảo**: nhà xưởng 6,6 × 6,4 m trên sàn công-xôn (dầm chéo cắm vào vách đá), dải cửa sổ mái sáng ấm, mái chồng
  thông gió, quạt mái + ra-đa quay; **ống khói 18 m** (đai xanh ngọc, hai vòng LED, sàn thao tác, thang, sọc đỉnh, đèn báo
  hàng không) và **cẩu tháp 13,4 m** (thân giàn, cabin, cần 7,8 m + đối trọng, xe con + móc treo công-te-nơ) nối nhau bằng
  **cầu băng tải trên cao** (kiện hàng chạy) → hình bóng "cổng chữ H" + ống khói / cẩu nhô khỏi tán cây.
- **Xưởng bên trong** (chỉ thấy qua ô cửa): sàn kẻ làn vàng, băng tải chạy sâu vào trong, máy dập (búa), tay gắp, cẩu trục vàng
  chạy dọc xưởng, máy lắp có màn hình, bồn + ống, bàn điều khiển, pallet kiện; trần có giàn + tấm đèn; cuối xưởng là cửa lớn
  nhìn ra biển / trời (màu đỉnh chuyển sắc: biển – chân trời – trời). Ánh sáng **nướng bằng Cycles** (đèn trần, đèn vùng mềm,
  cửa sổ mái, cửa cuối, trời lọt qua cửa) vào COLOR_0 (÷ 2) → MeshBasic trong game (không chiếu sáng lại, đêm vẫn sáng đèn).
- Màu: một vật liệu sơn trắng + màu đỉnh = màu bảng × AO nướng (Cycles GPU, tầm 1,2 m) → toonize như các model khác; phần
  sáng dùng `glow_*`. Mặt nằm trong vỏ xưởng kín, mặt đáy chạm đất, mặt xưởng trong quay ra sau (+Y) bị bỏ khi xuất.

### Chuyển động (components/world/factory/FactoryDoor.tsx + factoryGateRig.ts — số học thuần, có test)
- Bánh A 0,55 rad/s; B, C quay ngược chiều theo tỉ số số răng (vận tốc dài trên vòng lăn bằng nhau); con trượt / thanh truyền
  tính từ góc tay quay mỗi khung. Quạt, đèn xoay, ra-đa, quạt mái quay.
- Cẩu tháp: cần quay chậm 0 … 63° (chỉ ra phía sau mép đảo — test: mút cần / móc luôn ngoài HUB_WALK_R + 1), xe con chạy qua
  lại dọc cần. Kiện hàng chạy trên cầu băng tải (InstancedMesh, mọc / chìm ở hai đầu).
- Xưởng trong: **băng bước** (chu kỳ 3,2 s: tiến một bước 2 s rồi đứng) — mỗi lần đứng đúng một kiện dưới búa, búa dập xuống,
  kiện lún nhẹ; tay gắp quay qua lại; cẩu trục trôi dọc xưởng; kiện chìm vào ánh sáng cửa cuối.
- Hơi nước đỉnh ống khói: 26 hạt `Points`, vị trí tính trong vertex shader (một lệnh vẽ, không cập nhật CPU).
- Đèn báo hàng không (ống khói, đỉnh cẩu): sáng 0,3 s mỗi 1,5 s (≤ 1 lần / giây). **Giảm chuyển động**: mọi chuyển động đứng
  yên, đèn sáng đều, cửa cuốn tới vị trí đích ngay.
- **Cửa cuốn mở dần khi người chơi lại gần** điểm F: bắt đầu ở 30 m, mở hết ở 17 m, tốc độ ~0,6 m/s.
- **Cổng stencil** (cùng kỹ thuật bốt Hyperkiosk ở Sảnh Bất Khả): mặt nạ ô cửa ghi stencil = 1 rồi đặt độ sâu về xa nhất trong ô
  → xưởng trong (renderOrder 3, vật liệu kiểm stencil) vẽ đè lên lan can / mặt sân Quảng trường vốn xuyên qua chỗ nhà xưởng
  (lan can `hp_rim` liền vòng ở r 35,2 … 36,2 — không sửa được GLB Quảng trường). Cửa đóng / ở xa: tắt hẳn xưởng trong + mặt nạ.
- **LOD**: máy quay xa > 42 m (về < 38 m, có trễ) → `hfg_lod1` một lưới 1,4 nghìn tam giác, tắt chuyển động (trừ hơi nước).

### Số đo
- GLB sau meshopt `--lit`: **476 KB** (trước 318 KB; mục tiêu ~450 — vượt ~6 %, phần lớn là màu đỉnh ushort của xưởng trong).
- Tam giác: LOD0 **19,8 nghìn** (ngoài tĩnh 10,3 k · xưởng trong 4,6 k · bộ phận động 5 k), LOD1 **1,4 nghìn**.
- Lệnh vẽ cả cổng (bật / tắt nhóm `perf:factoryGate` cùng chỗ): +27 khi đứng giữa sân (cửa hé), ≤ 19 khi cửa đóng, ~3 khi LOD1.
  So với cổng cũ (tổng cảnh, cùng vị trí máy quay): **+2 lệnh** giữa sân (171 → 173), **−1** gần cổng (157 → 156).
- `__perf` (dev, Chrome headless GPU thật trên laptop, 5 s mỗi điểm; số dao động ±15 % giữa các lần đo cùng chỗ):

| Điểm | Trước: fps · GPU ms (p95) · CPU ms · lệnh vẽ · tam giác | Sau |
|---|---|---|
| mid, giữa sân (r 9) | 49,1 · 8,97 (12,1) · 17,5 · 171 · 595 k | 48,0 · 9,70 (13,9) · 18,5 · 173 · 603 k |
| mid, gần cổng (r 26) | 51,8 · 7,83 (12,8) · 16,8 · 157 · 575 k | 46,7 · 7,60 (13,8) · 19,2 · 156 · 582 k |
| low, giữa sân | 49,7 · 8,17 (11,0) · 17,5 · 171 · 595 k | 47,1 · 10,04 (12,2) · 18,7 · 173 · 603 k |
| low, gần cổng | 53,0 · 6,93 (10,2) · 16,3 · 157 · 575 k | 50,2 · 7,58 (13,2) · 17,5 · 155 · 582 k |

### Vị trí / va chạm
- Không đổi `FACTORY_DOOR`, `DOOR_TRIGGER_R`, điểm F. Thêm `factoryLocal()` + `FACTORY_COLLIDERS` (hai trụ ±2,7 m, đống kiện gỗ
  trái) vào `COLLIDERS` — nhân vật không lún vào bệ / trụ nhô sát mép vòng dạo; ô cửa ±1,8 m để trống (test quét vùng F + BFS
  vẫn qua). Nhãn "Nhà máy · Bến Bình Lưu" hạ xuống 5 m trước mái hắt (dưới hộp đèn — không bị nút HUD góc trên che ở tầm gần).
  Kim cương dẫn đường của Nhà máy nâng lên `GATE_TOP + 1,4` (10,7 m) cho khỏi chìm vào đầu cổng.

### Ảnh (`shots/gate2-*.jpg`)
- Trước: `gate2-before-desk-{center,near,close}.jpg`, `gate2-before-phone.jpg`.
- Sau: `gate2-after-desk-{center,mid320,mid350,spawn-lod1,near,q34,oblique,close}.jpg`, `gate2-after-phone.jpg`.
- Blender (Cycles, bối cảnh GLB Quảng trường, không cây): `gate2-blender-{center,aerial,near,inside}.jpg`.

### Test
`tests/world/hubFactoryGate.test.ts` (9): ăn khớp bánh răng (khoảng tâm, vận tốc vòng lăn, ngược chiều), tay quay – con trượt
(chiều dài thanh, hành trình trong ray), cửa cuốn (ngưỡng, đơn điệu, tốc độ, giảm chuyển động), đèn chớp ≤ 1 lần / giây, cẩu không
quét qua sân, băng bước (đúng một kiện dưới búa khi dập), cầu băng tải, GLB (node pivot đúng vị trí / không quay, ngân sách tam
giác, vật liệu, dung lượng), vật cản trụ (chừa ô cửa, không phủ điểm F). `hub*.test.ts` 27 / 27 qua.

### Còn mở / tự đánh giá
- Từ đúng tâm hồ nhìn thẳng về cổng, **cây hoa anh đào ở 334° r 17,5 (ngay trên đường ngắm) che gần hết khối** — chỉ thấy nhãn;
  lệch sang hai bên (320° / 350°) hoặc từ điểm vào thì ống khói + hơi nước / cẩu nhô khỏi tán và đọc ngay là "xưởng". Không
  dời cây (ngoài phạm vi). Muốn thấy từ đúng tâm cần cao ~22 m hoặc dời cây.
- GLB 476 KB (> 450 mục tiêu ~6 %); có thể giảm bằng màu đỉnh 8 bit (sửa `glb-meshopt.mjs`, chưa làm vì dùng chung).
- Xưởng trong nướng ánh sáng vào màu đỉnh: mặt lớn đã chia lưới ≤ ~1 m nhưng vẫn có vệt loang nhẹ ở góc tối; không có bóng của
  kiện / búa động (chúng không có trong lúc nướng).
- Hình học góc nhìn từ phía SAU mép đảo (máy quay văng ra ngoài khi đứng sát lan can quay lưng) thấy vỏ xưởng rỗng bên trong
  (mặt trong đã bỏ) — hiếm gặp.
- Tấm biển phụ "chữ in nhỏ", nhãn cảnh báo, mã "B-2" trên cầu là khối hình học (chưa dùng atlas decal như màn nhà máy).
## Giai đoạn 2 — B3 màn mới (30/11/2026)

Nguồn: RESEARCH_CODEX §3 (vùng), §4 (24 bài), RESEARCH_PHASE1 (khuôn màn: dự đoán → đo → giải thích, ≥ 3 lời giải, ★3 biến thể,
bài Sâu). Code mới: `lib/world/factory/{rs3,levels3,solver,teacher}.ts`, `components/world/factory/TeacherPanel.tsx`; test mới
`tests/world/factory{Rs3,Levels3,Solver,Teacher}.test.ts`.

### Bộ luật 3 (`rs3` — cờ trên bộ luật 2; bộ luật 1 / 2 + fixture vàng KHÔNG đổi)
- `SimOptions.rs3` / `LevelSpec.rs3` → `sim.x3` (rs3.ts). Không cờ: loại 12–17, công thức 4–8, bến lưu chất → `ruleset` / `param`.
  Băm / ảnh chụp bộ luật 2 vẫn trộn đúng 9 ô `got` (`ITEM_COUNT_V2`) dù sải `got` nay là 13; hàng tick xuất phát thành phẩm kẹp 2 ô
  (`Math.min(2, …)` — bộ luật 2 luôn ≤ 2 nên không đổi). Pha rs3 chạy CUỐI tick (sau pha đoạn, trước phần mở rộng khoa học).
- **Lưu chất** — MẠNG = thành phần liên thông của ống (50) + bể (p0) = MỘT bể chung, mức = V / Σ (kiểu Factorio 2.0, đọc được bằng
  một số). Bơm 5 / tick (6 000 / phút) sau → trước; van tràn chỉ cho phần vượt p1 % (≤ 10 / tick); cửa lấy = bơm có ô sau là nước, hút
  khi mực triều > đáy ô (`tide {period, levels}`); bến lưu chất (SINK p0 = nước / khí nóng, p2 = nhu cầu / tick).
  Chia THEO TỶ LỆ (Jacobi trên thể tích đầu pha): mạng nguồn thiếu → các bơm chia theo công suất; mạng đích thiếu chỗ → chia chỗ;
  nhiều bến một mạng → theo nhu cầu; `shareFair` mang phần lẻ 1/65 536 sang tick sau (5 / tick chia 2 : 5 → đúng 1 714 / phút, không
  1 200). Bảo toàn kiểm MỖI tick: `fIn = Σ mạng + fOut + fLost + fVent`. Gỡ ô → lưu chất trong ô mất; nối hai lưu chất khác → loại
  nhiều hơn thắng.
- **Máy mẻ / nhiệt** — `Recipe.{cap, fin, fout, preheat, preheatFin, cool, rs3}`: lò nung (4 phôi → 4 vỏ, 12 s, 240 khí nóng; rảnh > 6 s
  → nguội: +12 s, +240), giàn phơi gió, buồng sấy nhiệt (60 / phôi), lò đốt mảnh (1 mảnh → 120; có ĐIỀU NHIỆT: chỉ đốt khi mạng xả
  < ½ — nửa trên dành khói thu hồi), máy tái chế (3 mảnh + 40 L nước → vỏ). Lưu chất vào trừ NGUYÊN TỬ cùng nguyên liệu; khói ra cổng
  xả MẶT TRÁI (thu hồi = nối ống cổng xả vào mạng có nơi dùng).
- **Mạch logic** — cảm biến (đọc ô SAU, xuất ô TRƯỚC: mức %, tồn, món trên đoạn băng, triều, GOM MẺ có trễ = bật ≥ ngưỡng, giữ tới
  rỗng), cổng AND / OR / NOT / XOR / CHỐT SR (trái / sau = đặt, phải = xoá, xoá thắng) / ĐẾM (chia tần). Đồng bộ: đầu ra mới từ đầu ra
  cũ → mỗi cổng trễ 1 tick, vòng phản hồi tất định. Ô trước của mạch là bơm / van (bật / tắt), bộ chia (GHI ĐƯỜNG: 1 trái, 0 phải), tay
  gắp (tắt = không lấy). Đổi điều khiển → đánh thức → ngủ = không ngủ từng tick (test).
- Chấm: `GradeOpts.probe` (đại lượng của màn đo mỗi tick → `g.probe`), `Grade.fluid {stored0, stored1, vent, toggles}`,
  `MachineIdle.crafts`. Số liệu UI: `stats.rs3 {tide, ent[id, a, b, c]}`.

### Bảng màn 13–21 (≥ 3 lời giải khác cấu trúc / màn, số đo chạy lạnh có test; ★2 đạt được nhưng loại ít nhất một lời giải)

| # | Màn · đảo | Ý chính | Ba lời giải (số đo) | ★1 / ★2 / ★3 biến thể | Bài Sâu |
|---|---|---|---|---|---|
| 13 | **Bể Đầy Lúc Nào?** · Đầm Vọng Triều | S(t) = S₀ + (vào − ra)t; dung tích = thiếu lũy kế lúc cạn | ống dài ra lạch sâu C 34 · F 29 · 0 bể; cầu tàu giữa + 2 bể C 46 · F 23; ba cửa bãi cạn + 5 bể C 86 | làng ≥ 3 600 mọi phút / C ≤ 36 HOẶC F ≤ 24 / triều ròng 2 phút (3 600 · 1 200 · 3 600 theo bố cục) | lạch bồi, triều 8 bước, ≤ 2 bể (5 400 L) |
| 14 | **Bệnh Xá Trước** | ưu tiên khi thiếu: chia tỷ lệ 2 : 5 → cần dự trữ riêng | van tràn 85 %; cửa lấy riêng; cảm biến mức cắt bơm làng | bệnh xá ≥ 2 400 mọi phút / làng TB ≥ 5 000 / triều ròng 2 phút | 1 bể: bệnh xá đủ + làng ≥ 3 000 |
| 15 | **Khói Lò Sấy Phôi** · Cao nguyên Gốm | cân bằng năng lượng 240 + 240 − 120 | 4 giàn phơi 0,5 mảnh/vỏ C 126; buồng sấy, xả khói 1,0 C 65; + thu hồi khói 0,75 C 71 | 20 vỏ/phút / ≤ 0,8 mảnh/vỏ VÀ C ≤ 90 / đất sét 10/phút (lò nguội) | ba câu cân bằng + số đo bố cục |
| 16 | **Mẻ Đầy, Lò Ấm** | kích thước lô ↔ nhiên liệu ↔ chờ | băng thẳng 120 khí/vỏ; kho + gom mẻ 8: 90; băng làm kho + gom 12: 78 | 6 vỏ/phút / ≤ 96 khí/vỏ / phôi 16/phút (gom mẻ hết lợi) | lô kinh tế: khí + 0,5·P95 ≤ 148 (lô 8 đạt, 4 và 12 trượt) |
| 17 | **Mảnh Không Bỏ Đi** · Bãi Dấu Tích | đồng sản phẩm, C = 0,6S | đổ mảnh 10 tấm; vòng về máy tách 12; máy tách thứ hai 12 | ≥ 10 / ≥ 12 và 0 đổ bỏ / vỏ 30 (15 · 15 · 18) | C = S/(2 − 1/k) + bố cục ≥ 0,59 |
| 18 | **Lô Hàng Lẫn** | phân loại lô biến thiên; dài hạn theo trung bình | bộ chia lọc + đổ mảnh 6; bộ chia lọc + tái chế 8,5; tay lọc + tái chế 8,5 | ≥ 6, 0 phát hụt / ≥ 8,2, 0 đổ / lô vụn dày (4 · 7,2) | xích Markov π = 0,8, chuỗi 2,5 lô, mẫu 20 phút không tắc |
| 19 | **Giếng Không Được Cạn** · Đầm Vọng Triều (logic) | ngưỡng / trễ; dài hạn ra = vào | van 25 % (0 ô mạch); cảm biến → bơm (2); chốt SR 25–60 % (10) | giếng ≥ 20 %, làng ≥ 1 000 / giếng ≥ 25 % / mạch nước yếu (600) | van hỏng: chỉ mạch, ≤ 12 lần bật tắt |
| 20 | **Lát Cắt Qua Vách** · Trạm Kinh Tuyến | max-flow = min-cut 420 (bộ giải) | khe Bắc + giữa 350; mỗi bãi riêng 340; đủ ba 410 (98 %) | ≥ 330 / ≥ 405 / bãi Nam 120 (240 · 340) | chỉ lát cắt + luồng ≥ 405 |
| 21 | **Giá Bóng Của Vỏ** | LP 4M + F, giá bóng (1, 2) | luân phiên 18 (90 %); ưu tiên máy dán 20; tay gắp cấp máy dán 20 | ≥ 17 / ≥ 19,8 / vỏ 6 (18 · 24) | giá bóng + đạt 22 ở vỏ 5 trên lõi thật |

Mọi màn: đáp án dự đoán = bàn thử trên lõi; chữ hai thứ tiếng; kiểm bố cục chặn bể sức chứa lạ, tham số cảm biến / cổng / van ngoài
miền, p2, công cụ ngoài màn; máy chủ realtime chấm giống hệt Worker (test). Đánh số lệch so với đề: sà lan + tín hiệu chưa làm →
bộ giải lên 20–21 (thay 23–24) để thứ tự mở màn liền mạch.

### Bộ giải đối chiếu (`solver.ts`, TS thuần)
`minCostFlow` (đường tăng ngắn nhất Bellman–Ford, chi phí âm được, trả lát cắt cực tiểu = chứng chỉ) và `simplex` (max cᵀx, Ax ≤ b,
quy tắc Bland, giá bóng). Test: bài 13 (luồng 5 = lát cắt 5), bài 14 vận tải (so vét cạn), bài 12 (4, 4) = 20, y = (4/3, 1/3), đối
ngẫu mạnh, b tăng 1 → tối ưu tăng đúng y. Màn 20 / 21 in "đạt x % tối ưu lý thuyết" + lát cắt / giá bóng cạnh số đo; nhãn ghi rõ mô hình
dòng ỔN ĐỊNH (lõi thật mất vài % ở chỗ gộp — ★2 đặt 405 / 420).

### Bảng giáo viên tối thiểu (không DB)
`teacher.ts` + `TeacherPanel.tsx` (nút "Lớp" trong bộ chọn màn): học sinh tạo MÃ tiến độ (`MNR1.` base64url JSON có phiên bản, kiểm
hợp lệ, ≤ 60 KB); giáo viên dán nhiều mã → bảng theo màn (thử / đạt / ★0–3 / số lời giải khác nhau theo cặp kỷ lục C · F / C · F tốt
nhất) + tải CSV; giáo viên tạo MÃ kế hoạch (`MNP1.`: màn giao / khoá / mở tất cả) → học sinh áp dụng (localStorage), bộ chọn màn dùng
`levelGate` (khoá thắng sao; được giao → mở + chấm xanh).
**Đề xuất DB** (khi cần tự đồng bộ): `factory_progress(user_id, level_id, stars, flags, best jsonb, runs, updated_at)` ghi khi chấm
(máy chủ chấm lại bằng `runContract`), `class_factory_plan(class_id, assigned text[], locked text[], open_all)` gắn lớp học sẵn có;
bảng lớp đọc qua API lớp (giáo viên của lớp).

### Giao diện (tối thiểu, hình thủ tục)
Nhóm công cụ Lưu chất (ống / bơm / bể / van) · Mạch (cảm biến / cổng) · Lò & sấy; kéo ống như băng; thẻ công trình: mức mạng, bơm
(L/phút, bật / tắt bởi mạch), van (ngưỡng 20 / 50 / 80 / 90 %), cảm biến (đại lượng + ngưỡng), cổng (phép, C đổi); máy rs3 in lưu chất
vào / ra / làm nóng lại. Hình: ống (nút + nhánh theo ô kề, cột lưu chất màu theo loại), bể trong suốt có mực, bơm / van có mũi tên + đèn
(xanh chảy, đỏ bị mạch tắt), tấm mạch + đèn 0/1 (đèn đứng, không nháy). Máy rs3 mượn mẫu gần nhất (lò nung ← máy dán, giàn phơi ← máy
lắp, buồng sấy ← lò ép, lò đốt / tái chế ← máy tách). Đảo mới mượn bộ nhìn (Đầm ← Bình Lưu; Gốm, Dấu Tích ← Bậc Đá).
Chrome headless (Node 24 next dev, `/world/preview?p=b1` → nhà máy → màn 13): đặt bơm + ống bằng nhấp thật, không lỗi runtime.

### Model cần làm (đợt mỹ thuật, KHÔNG Blender lượt này)
ống thẳng / góc / chữ T / chữ thập (khớp nối theo ô kề), bể chứa (thân + vạch mực), bơm cửa lấy nước (có ống hút xuống nước), van tràn
(tay quay + vạch %), cảm biến (cột + đèn + mũi tên), cổng logic (6 mặt chữ AND / OR / NOT / XOR / CHỐT / ĐẾM), lò nung mẻ (cửa lò,
ống khói = cổng xả trái), giàn phơi gió, buồng sấy nhiệt, lò đốt mảnh, máy tái chế; bộ nhìn riêng cho Đầm Vọng Triều (bãi bồi, triều
lên xuống), Cao nguyên Gốm, Bãi Dấu Tích, Trạm Kinh Tuyến.

### Test
`factoryRs3` 15 (bảo toàn mỗi tick, công suất bơm, triều, tỷ lệ, van, cắt mạng, lò nguội / ấm + nhiên liệu, buồng sấy + lò đốt,
logic: chốt theo triều, NOT cắt bơm, ghi đường bộ chia; ngủ = không ngủ + ảnh chụp giữa chừng), `factoryLevels3` 9 (danh mục, đầu
không đạt, bàn thử = đáp án, 27 lời giải đúng số đo, ★2 loại ≥ 1, biến thể viable + khác nhau, bài Sâu đạt / trượt, lách, máy chủ =
Worker, ngủ = không ngủ), `factorySolver` 4, `factoryTeacher` 3. Cả bộ `tests/world/factory*.test.ts` xanh; tsc 0; selftest ALL PASS.

### Còn lại
- **Sà lan + khối tín hiệu** (màn 22–23 dự kiến): luồng nước một làn + bến bốc / dỡ (kho), sà lan K món, tín hiệu chia khối (một sà lan
  / khối), chỗ tránh; bài Petri / deadlock (đề 19). Cần mô-đun xe riêng (đi theo ô, đặt chỗ khối nguyên tử) + giao diện vẽ luồng.
- Màn 24 (bot / API so heuristic – solver – RL, đề 24) dùng `api/env.ts` của B2.
- Mạch logic: dây tín hiệu có tầm (hiện nối kề + cổng OR làm dây), bảng chân trị trực quan, hiển thị tín hiệu trên cảnh khi bật lớp Xem.
- Bơm tiêu thụ điện (hiện không); lưu chất trong khung chiếu AOI (`aoi.ts` chưa gửi mức mạng); blueprint cho loại rs3 (`BP_KINDS`).
- Chơi thử mù màn 13–21 (lớp 7 / lớp 10 điện thoại / SV) — chưa làm; e2e trình duyệt mới ở mức khói.
## Giai đoạn 2 — A1d art + animation (30/11/2026)

Lý do: tự đánh giá A1c "~60–65 % Endfield — khoảng cách lớn nhất: dáng khối máy vẫn mẫu Giai đoạn 1 (ở góc xây chỉ thấy thêm LED +
sọc)"; B3 thêm 11 loại thực thể (lưu chất / mạch / lò mẻ / tái chế) đang mượn mẫu gần nhất hoặc vẽ thủ tục (`FactoryOverlays.Rs3Body` —
mỗi ống / bể là vài mesh React riêng); A2 máy khoan + vệt quặng là hình tạm. Theo `RESEARCH_RENDER_CODEX.md` §1 (mảng sáng / tối / tín
hiệu), §5 (AO, mép vát), `RESEARCH_PHASE1_CODEX.md` §3 (máy đọc được chức năng, cổng hiển nhiên). Thiết kế gốc, không lấy hình / tên
Endfield. Chỉ sửa nhóm hiển thị + script Blender: `scripts/factory-models.py`, `factoryModels.ts`, `factoryRender.ts`, `factoryFx.ts`
(mới), `overlays/FactoryOverlays.tsx` (lọc lớp dự phòng), `FactoryScene.tsx` (bóng ma công cụ), `public/world/factory/{factory_machines,
factory_infra}.glb + models.json`; test `tests/world/factoryA1d.test.ts` (mới, 6) + 1 dòng lọc trong `factoryRender.test.ts`. Không đụng
`lib/world/factory/*`, `FactoryUi.tsx`, `factoryState.ts`, `sandbox/*`, `science/*`, `DiagLayer.tsx`.

### Đã làm
1. **Ngôn ngữ khối lượt 4** (`roof_slab`, `gear`, bảng màu `roof / bay / ac*`): ở 25–40 px chỉ đọc được MẢNG → mỗi máy = **mái phẳng sáng**
   (kem trắng `#F2EEE4`, có khe bóng tối dưới mái) nổi trên **lõi máy tối** (`#262B33`), khoảng hở lộ **cơ cấu** (bánh răng thép / màu
   nhấn trên mặt trước, piston, phễu, con lăn) và **một màu chức năng** (dải mép mái 0,075 ô + vấu góc): nguồn lục chanh, ép hổ phách, lắp
   lam ngọc, ghép tím, tách san hô, nhiệt đỏ cam, lưu chất lam, mạch hồng tím, tái chế lục, giàn phơi lam trời, khoan vàng an toàn.
   - **Lò ép** dựng lại: khung bốn cột kem đỡ xà đầu = mái phẳng (dải hổ phách), mặt trước **hở** → búa ép + khuôn thấy được từ camera
     xây, xi-lanh thủy lực thép + hai bình tích áp trên mái, rèm an toàn hai cột vàng, cặp bánh răng ở bàn ép;
   - **Kho phát kiện** dựng lại: mái gập → lõi kho tối + mái phẳng (lục chanh) + **cẩu dầm** trên mái vươn ra bãi kiện có kiện treo,
     ô cửa sổ lộ kiện bên trong, khung cửa cuốn kem;
   - mỏ cát (phễu tối, vành sáng, cabin mái phẳng thay hộp đèn), máy lắp (thân tối, vỏ kẹp sáng, gân giữa lam ngọc, bánh răng mặt trước),
     máy ghép (trụ tối + mâm sáng + vòng tím), máy tách (lõi tối, phễu V sáng, bánh đà sọc san hô, bánh răng) — **giữ silhouette nhận diện
     cũ**, đảo tương phản sáng / tối.
   - Hợp đồng giữ nguyên: tên node + pivot + kênh của máy cũ (test kiểm), `_port_*` (cổng ra `[0.5, 0.1, 0]`), LOD1 một lưới, COLOR_0 vai
     trò, nằm gọn trong ô; ngân sách tăng vừa phải (lò ép 1 450 → 2 000, máy lắp 1 650 → 2 300, máy tách 1 650 → 2 000, kho 1 100 → 1 300).
2. **19 mẫu mới** (cùng ngôn ngữ, `factory_infra.glb` / `factory_machines.glb`):
   - **ống** `pipeO / pipeI / pipeL / pipeT / pipeX` (thép sáng Ø 0,17, mặt bích + bu lông ở mép ô, hộp nối giữa có ô kính glow, giá đỡ
     chữ U, **dải chỉ thị lưu chất** glow trên đỉnh mỗi nhánh) — renderer **tự nối theo hàng xóm** như băng: mặt nạ 4 bit (`pipeMask`:
     ống / bể 4 phía, bơm / van chỉ theo trục, máy chỉ khi có lưu chất vào / ra, bến chỉ bến lưu chất) → `pipeShape` = (hình, hướng);
   - **bể** (trụ kem, khe kính phía trước luôn quay về máy quay, **cột lưu chất glow co theo mức**, mái vòm, thang, 4 cổng ống);
     **bơm** (thân xoắn tối, mô-tơ kem cánh tản nhiệt, **piston** đứng, **bánh đà** mặt trước); **cửa lấy nước** (bơm + ống hút cong
     thả xuống nước + rọ lọc — tự chọn khi ô sau là nước); **van tràn** (thân cầu tối, **vô lăng đỏ** quay mở / đóng, **đồng hồ ngưỡng
     có kim** theo p1 %);
   - **cảm biến** (đầu dò kính hướng ô sau, cột + đèn, **cờ hiệu** giơ khi tín hiệu 1, dây tín hiệu sáng trên nền tới mũi tên ra);
     **cổng logic** (bàn điều khiển tối khung kem + **trống sáu mặt** in biểu tượng AND / OR / NOT / XOR / CHỐT / ĐẾM, quay tới mặt
     của phép p0, ổ vào sau + hai bên, dây glow);
   - **lò nung mẻ** (buồng gạch + đai, mái phẳng đỏ cam, **ống khói gạch cao** góc sau — hình bóng nhận diện, cửa vòm + lỗ nhìn **lửa
     phát sáng**, **cửa lò nâng** khi chờ nạp, ống xả khói ra cổng mặt trái + mặt bích), **giàn phơi gió** (khung hở, giá nan có phôi,
     mái che nửa sau, **tua-bin gió** trục đứng, khay trượt theo mẻ), **buồng sấy nhiệt** (buồng cách nhiệt kem, cuộn ống đồng trên mái,
     **quạt tuần hoàn**, **cửa kính nóng** phát sáng), **lò đốt mảnh** (buồng trụ tối, phễu nạp, **lửa** cửa trước, ống khói thép mảnh,
     ống khí nóng ra mặt trái), **máy tái chế** (lõi tối + mái chữ U quanh phễu lớn, **hai con lăn nghiền** quay ngược nhau thấy từ trên,
     bình nước lam), **máy khoan** (tháp giàn thuôn chân vàng, **đầu khoan nhún** + **mũi khoan xoắn quay**, miệng giếng có vụn quặng,
     băng xả ngắn), **vệt quặng** `oreSand / oreShell` (cụm đá vát + tinh thể quặng vàng / đất nung).
   - **Lá EMIT** mới (`*_fx`, vật liệu `emit_fire`, cờ `FLAG.EMIT = 4` trong `factoryModels`): tự phát sáng theo màu đỉnh (lửa, kính
     nóng), không theo trạng thái, ẩn / hiện bằng kênh `scale` của pivot (than → cháy).
3. **Lắp vào lô vẽ** (`factoryRender`): 19 họ mới nối cuối `FAMS` (giữ chỉ số họ cũ), mỗi họ vẫn ≤ 2 lệnh vẽ instancing (gần / xa) cho
   mọi bản sao; `famOf(e, ctx)` nhận ngữ cảnh lưới (hàng xóm ống, đất cho cửa lấy nước, cờ quặng cho máy khoan); **vệt quặng = "thực thể
   ảo"** (như nhịp cầu) cho mọi ô quặng trống — ô có máy khoan không vẽ quặng chồng. CDN chưa có GLB mới → `resolve` **mượn họ cũ có mẫu**
   như B3 (lò nung ← máy ghép…), họ lưu chất / mạch → lớp dự phòng thủ tục (`FallbackEnts` chỉ vẽ khi họ chưa có mẫu — `rs3HasModel`).
   Bóng ma công cụ dùng LOD1 của mẫu mới (ống / bơm / cổng… trước đây không có bóng ma).
4. **Animation theo trạng thái** (kênh trong GLB → `aAnim` theo bản sao, không thêm lệnh vẽ):
   - máy bộ luật 3 (khung Worker): lò nung cửa nâng / hạ + lửa thở chậm theo mẻ; lò đốt lửa + ghi lò; buồng sấy quạt + kính nóng; giàn phơi
     tua-bin (luôn quay chậm theo gió, nhanh khi phơi) + khay trượt; máy tái chế hai con lăn; máy khoan mũi xoắn quay + đầu nhún;
   - lưu chất / mạch (`stats.rs3`, ~4 lần/s, `animateRs3`): **ống / bể** màu lưu chất (nước lam, khí nóng cam) × độ sáng theo mức, cột trong
     bể **dâng / hạ mềm** (lọc mũ 5/s); **bơm** chạy = piston + bánh đà, mạch tắt = đỏ; **van** vô lăng vặn mở khi tràn (mềm), kim theo p1;
     **cảm biến** cờ giơ + hồng sáng khi 1; **cổng** trống quay tới mặt phép. Không có nhấp nháy ở nhánh này (màu đổi theo số liệu).
5. **VFX + phản hồi** (`factoryFx.ts`, mỗi loại MỘT lệnh vẽ, chỉ khi có):
   - **khói** (lò nung / lò đốt, xám ấm, bốc 1,5 m, nở to), **hơi** (buồng sấy, trắng, tan nhanh), **bụi** (máy khoan / tái chế, vàng đất,
     thấp, toả ngang): 5 hạt / máy đang chạy, vị trí + cỡ + độ mờ tính trong vertex shader (CPU chỉ ghi neo từ `smokeAnchor` /
     `dustAnchor` của manifest), mép bông giải tích, mờ hai đầu đời;
   - **bật nhẹ khi đặt**: công trình vừa đặt (≤ 6 cái / lần, không tính lúc nạp màn) co 0,85 → vượt 1,05 → 1 trong 0,4 s;
   - **tia nối đúng**: đặt ống / bể / bơm / van có hàng xóm lưu chất → đốm sáng chạy lần lượt dọc mạng (BFS ≤ 24 ô, gần trước); đặt băng →
     chạy xuôi tới công trình đầu tiên. Mỗi ô sáng 0,32 s, trễ 0,05 s / ô — một vệt đi qua, không chớp toàn vùng (≤ 1 lần / lần đặt);
   - **giảm chuyển động**: không khói / tia / bật; kênh quay / theo đồng hồ đứng yên (như các máy cũ), mức bể nhảy thẳng.
6. **Texture vẽ tay (Codex, theo yêu cầu bổ sung "không chỉ màu phẳng")**: `tex/panel_detail.webp` (512², 5,4 KB, nguồn 1024² ở
   `blender-src/factory/tex_src/panel_detail.png`): tấm ốp kim loại sơn 4 × 4 lát liền — đường ghép tấm, đinh tán góc, nắp kỹ thuật,
   mép sơn mòn, vết xước nhẹ, xám trung tính (90–170, trung vị 128). Chiếu phẳng theo pháp tuyến như hạt sơn (ô 1,1 m), điều biến màu sơn
   `× (1 + (t − 0,5) · 0,55)` → **0 lệnh vẽ, 0 UV mới**, xa thì mipmap về xám 50 % = không đổi màu (`modelU.uPanel / uPanelK`).

### Số đo
- Tam giác LOD0 (LOD1): kho phát 1 061 → 1 165 (186 → 256), mỏ cát 1 149 → 1 205, lò ép 1 299 → 1 621 (293 → 335), máy lắp 1 487 → 1 885,
  máy ghép 1 525 → 1 557, máy tách 1 482 → 1 726. Mẫu mới: ống 364–646 (106–124), bể 948 (320), bơm 1 153 / cửa lấy nước 1 303, van 987,
  cảm biến 559, cổng 791, lò nung 1 415 (360), giàn phơi 1 391, buồng sấy 977, lò đốt 974, tái chế 1 571, máy khoan 979, vệt quặng 462 (72).
  Mọi mẫu ≤ ngân sách (bảng `budget` trong models.json).
- File (meshopt `--lit`): `factory_machines.glb` 495 → **813 KB**, `factory_infra.glb` 273 → **619 KB** (19 mẫu mới × 2 LOD), `models.json`
  84 → ~100 KB, `tex/panel_detail.webp` +5,4 KB.
- Lệnh vẽ (theo thiết kế, CHƯA đo trong trình duyệt): mỗi họ mới ≤ 2 (gần / xa) chỉ khi có bản sao; khói / bụi +1, tia nối +1 chỉ khi đang
  có. Màn 13–19 trước đây vẽ mỗi ống / bể / bơm bằng 2–4 mesh React riêng → nay instancing (giảm lệnh vẽ ở màn lưu chất).
- **CHƯA ĐO `__perf`** (người dùng: "tăng tốc, bỏ chụp ảnh / đo / chơi thử, sẽ tự kiểm") — bảng trước / sau desktop mid / high / điện thoại
  cho màn 3, 8, 12, 13, 16, 19, thử tải, sandbox để lượt sau. Kịch bản đo sẵn: scratchpad `a1d/cap.mjs` (cùng khung với A1c).

### Ảnh
`shots/a1d-closeup-machines.jpg` (trên lượt 3 / dưới lượt 4, Blender cùng camera), `shots/a1d-cam-machines.jpg` (camera game 13 m, trái
trước / phải sau), `shots/a1d-blender-new.jpg` (19 mẫu mới), tờ mẫu `shots/p1-models4-{lod0,lod1,poses,30m}.jpg` (poses: lò nung, bơm,
máy khoan, lò đốt), một ảnh trong game `shots/a1d-desk-lv16c.jpg` (màn 16: lò nung + bể khí nóng + ống + cổng — GLB lượt 4, không lỗi
console), `shots/a1d-desk-lv3-before.jpg` (màn 3 trước khi đổi mẫu).

### Test
`tests/world/factoryA1d.test.ts` (6): ống tự nối đủ 15 mặt nạ + luật nối (bơm / van theo trục, máy / bến lưu chất); họ hình (máy bộ luật 3,
cửa lấy nước, máy khoan trên quặng); tia nối (băng xuôi, ống BFS, không nối → không tia); bật khi đặt (0,85 → ≤ 1,08 → 1, liên tục);
models.json lượt 4 (đủ mẫu, ngân sách, ≤ 7 pivot / 4 kênh, cổng ra, lá emit, neo khói, kênh máy cũ giữ nguyên); lô GLB thật (bbox trong ô,
trống cổng = XOR, mực bể 50 %, màu nước / bơm chạy / mạch tắt, không nhấp nháy, quặng ảo + máy khoan). `factoryRender.test.ts`: phép so
LOD thủ tục bỏ qua họ A1d. Lần chạy cuối trước bước texture: `tests/world/factory*.test.ts` + `hubFactoryGate` **288 / 288**; sau bước
texture + quặng chỉ chạy `tsc` (yêu cầu tăng tốc).

### Tự đánh giá thẳng thắn (Endfield ~70 %?)
- ✓ Ở góc xây, máy giờ là **mảng sáng trên nền tối** + một màu chức năng → phân biệt loại máy bằng màu / dáng ở 30 px (lò ép đọc là khung ép
  thấy búa, kho phát có cẩu dầm, lò nung có ống khói gạch, máy khoan là tháp giàn); lưu chất / mạch / lò mẻ không còn mượn hình.
- ✓ Lưu chất đọc được bằng mắt: ống tự nối, dải chỉ thị màu lưu chất, bể có cột dâng / hạ; mạch có cờ hiệu + dây sáng + trống phép.
- ~ Vẫn là màu đỉnh + một texture chi tiết chung; chưa có atlas vật liệu riêng (kim loại mòn mép theo cạnh, lưới thép, cao su) như AIC —
  bước tiếp: atlas trim 4 ô (Codex) + UV hộp cho mặt lớn.
- ~ Kho / bộ chia / bến / tay gắp chỉ đổi màu, chưa dựng lại dáng; cổng Nhà máy giữ nguyên (đã làm ở D2).
- ✗ Chưa kiểm trong trình duyệt ngoài một ảnh màn 16: khói / tia / bật chưa nhìn tận mắt, chưa đo GPU / lệnh vẽ, chưa kiểm điện thoại.
- ✗ Lớp sandbox (`sandbox/SandboxLayer.OrePatches`, của D1) vẫn vẽ đá tạm dưới cụm quặng mới → **đề xuất** D1 bỏ `rocks` (giữ viền ô).
- ✗ GLB tăng ~660 KB; có thể giảm bằng LOD0 ít mặt bích / bu lông hơn ở ống hoặc tách `factory_rs3.glb` nạp lười.

### File public/world đổi (người điều phối tải CDN + cập nhật `lib/world/assetVersions.json`)
`factory/factory_machines.glb`, `factory/factory_infra.glb`, `factory/models.json`, `factory/tex/panel_detail.webp` (mới).

**Dựng lại**: `blender -b --factory-startup -P scripts/factory-models.py -- --root <repo> --export --render` → gộp lại mục đạo cụ
(family `props`, `files.props`) từ models.json cũ (hoặc chạy `factory-props.py --export` sau) → `node scripts/glb-meshopt.mjs
public/world/factory/<file>.glb --lit`.



## Giai đoạn 2 — D1 UX/UI kiểu game + tutorial (30/11/2026)

Người dùng: "tối ưu UX/UI trong map đó để chuẩn game, dễ thao tác, dễ hiểu, không cognitive load, đẹp chuẩn game, layout game, cấm
giống web" + tutorial cho mọi hệ thống mới + chữ tiếng Việt "dịch rất máy". Luật chơi / chấm / fixture vàng KHÔNG đổi.

### Bố cục (desktop 1366×768 · điện thoại dọc 390×844 · ngang 844×390 · tay cầm)
| Vùng | Trước | Sau |
|---|---|---|
| trên trái | ← · chip màn viên thuốc · bảng mục tiêu + co-op / bản thiết kế / phím tắt / khoa học xếp hàng | ← · thẻ màn (ô số vàng `01` + tên + sao) · MỘT dòng mục tiêu có vạch nhấn (gợi ý = vạch ngọc) |
| trên phải | lưới điện (che cột mép phải) | Khoa học · Trạm điều hành (≡, phím B) → thanh thế giới mở (xu, khảo sát, bản đồ, hợp đồng, thời tiết, tình hình) → lưới điện |
| dưới giữa | dải nút viên thuốc công cụ + dải biến thể chữ | **hotbar** ô vuông cố định, số phím 1–9 trên góc, ô đang cầm nổi lên + gạch vàng, nhãn "MỚI" cho công cụ chưa dùng; nhóm nhiều loại mở **bánh xe** hình cung (chạm lại ô / giữ ⅓ s rồi trượt, thả = chọn); dải cấu hình (chế độ bộ chia, món tay lọc) chỉ hiện khi đang cầm công cụ đó |
| dưới phải | (chung dải với công cụ) | cụm thao tác 4 × 2 (hoàn tác, làm lại, xoay, toàn cảnh, lớp quan sát, chạy lại, dừng) + nút **CHẤM** lớn vạch công nghiệp, thanh tiến độ khi chấm; ngang: cột 2 × 4; dọc: một hàng trên hotbar |
| thẻ công trình | góc phải cố định | **nổi cạnh vật** (bám toạ độ màn hình của ô, đổi bên khi chật, mũi nhọn chỉ vào vật); điện thoại dọc: tấm dưới |
| bảng phụ | 7 bảng nổi rời rạc, mỗi bảng một kiểu (khoa học phải, bản đồ / hợp đồng / tình hình giữa, co-op / bản thiết kế dưới hàng nút, giáo viên trong bảng chọn màn, phím tắt) | **Trạm điều hành**: MỘT tấm phủ, cột tab biểu tượng (Khoa học · Bản đồ · Hợp đồng · Tình hình · Cùng xây · Bản thiết kế · Phím tắt · Hướng dẫn · Lớp học), đóng bằng Esc / Ⓑ / B / vuốt xuống / ✕; điện thoại dọc: tấm dưới toàn màn, hàng tab trên |

Ngôn ngữ thiết kế (Endfield): tấm than chì gần đen, đường kẻ mảnh, góc vát (clip-path), một màu nhấn vàng công nghiệp `#ffd84a` cho
"đang chọn / việc chính", ngọc = thông tin / nối đúng, đỏ = lỗi, xanh lá = ổn; bỏ toàn bộ nút viên thuốc. Biến CSS trên `.w-fc`
(`--ef-*`) đè `--fc-gold/--fc-bg/--fc-ring` nên bảng cũ (sandbox, B1, khoa học, giáo viên) đổi cùng một kiểu.

### Phản hồi (âm + hình, bám cảnh — `ui/WorldMarks.tsx`, `ui/feedback.ts`, `ui/anchor.ts`)
Đặt → vòng thoi vàng lan ra ở từng ô mới; băng đổ vào cổng nhận của máy / bến / kho → vòng ngọc + tiếng "ting"; bị từ chối (lỗi lõi /
hết giới hạn / ô nước…) → dấu ✕ đỏ rung ở ô đang trỏ (factoryState `errToast` → `emitFx("bad")`). Chiếu ô → màn hình bằng `cam.obj`
(chỉ đọc), KHÔNG sửa FactoryScene.

### Hướng dẫn trong cảnh (`lib/world/factory/tutorial.ts` thuần + `ui/Coach.tsx`)
Thẻ nhiệm vụ nhỏ (tiêu đề · bước n/N · một câu ≤ 110 ký tự · Bỏ qua / Tiếp) + vòng sáng quanh nút HUD đích hoặc mũi tên + ô sáng /
**bóng ma bố cục mẫu** (ô nét đứt có mũi tên hướng) trong cảnh; làm được thì tự qua bước; xong / bỏ qua thì lưu (`world.factory.tut.v1`);
tab Hướng dẫn: xem lại từng bài, tắt / bật, xem lại tất cả.
| Bài | Khi chạy | Bước |
|---|---|---|
| Kiện hàng đầu tiên | màn 1 lần đầu (chưa có sao) | đoán trước → chạm ô băng ngược + Xoay → chọn Băng → kéo qua 2 ô bóng ma → Chấm |
| Bộ chia / Máy chế biến / Kho đệm / Tay gắp / Tay lọc / Hầm và cầu / Điện / Băng nhanh / Lưu chất / Mạch logic / Lò và sấy | lần đầu màn có công cụ đó (Thế giới mở: lần đầu CẦM nó) | chọn ở hotbar (vòng sáng ô) → đặt một cái (đếm so với lúc bắt đầu) → bước riêng: chạm máy xem vì sao đứng / R xoay tay gắp / V xem lưới điện / chạm cổng + C |
| Thế giới mở | vào thế giới lần đầu | mở Bản đồ → khảo sát vùng sương → đặt Máy khoan lên mỏ → mở Hợp đồng → nhận đơn → (đọc) mở rộng khung |
| Thế giới phản ứng | cảnh báo đầu tiên / mở Tình hình | mở Tình hình → dựng Tháp ổn định (bỏ khi Hoà bình) → tab Thị trường |
| Hộp kính | mở hộp kính lần đầu | (đọc) hộp đen → lớp Đồng hồ → Sơ đồ → Mô hình |

### Tiếng Việt (Codex chuốt, Claude kiểm diff)
Hai lượt `codex exec` (không lướt web): (1) `levels.ts / levels2.ts / levels3.ts` — 313 chuỗi; (2) chữ giao diện (FactoryUi,
factoryState, TeacherPanel, sandbox, science, ui/*, tutorial.ts) — 289 chuỗi. Kiểm bằng script so cặp dòng: mã ngoài chuỗi, chuỗi
tiếng Anh, `${…}`, chữ số giữ nguyên (0 chỗ lệch); các cụm test kiểm tra giữ nguyên; `realtime/factory.mjs` sinh lại (dòng chấm có chữ).
Bảng thuật ngữ:
| Khái niệm (EN) | Tiếng Việt chuẩn | Ghi chú / tránh |
|---|---|---|
| belt | băng tải (nút / nhãn ngắn: "Băng") | không "dây chuyền" |
| fast belt | băng nhanh | |
| splitter | bộ chia | |
| round-robin / priority | luân phiên / ưu tiên | |
| inserter / filter / long inserter | tay gắp / tay lọc / tay xa | không "cánh tay robot" |
| tunnel / bridge / mouth | hầm / cầu / miệng (miệng vào, miệng ra) | |
| pole / grid / generator | cột điện / lưới điện / máy phát | "Cột sứ", "Trạm Gió Vòm", "Guồng Máng" là TÊN RIÊNG, giữ |
| brownout / load | sụt áp / phụ tải | |
| source / sink, dock | nguồn / bến | |
| buffer chest | kho đệm (ngắn: "Kho") | |
| press / assembler / sealer / cracker / kiln | lò ép / máy lắp / máy dán / máy tách / lò nung | |
| pipe / pump / tank / valve | ống / bơm / bể / van tràn | |
| sensor / logic gate | cảm biến / cổng logic | |
| item (đơn vị hàng) | món (chung) · kiện (thùng hàng) · cát | GIỮ đúng từ đơn vị đang có trong câu |
| throughput / rate | thông lượng / tốc độ (món/phút) | |
| latency | độ trễ | |
| utilisation | độ bận | |
| layout | bố cục | |
| blueprint | bản thiết kế | |
| grade / measure | chấm / đo | |
| cold run | chạy lại từ đầu (chạy sạch) | không "chạy lạnh" trong chữ người chơi thấy |
| prediction / bench | dự đoán / bàn thử | |
| variant / deep task | biến thể / bài Sâu | |
| contract (main) | hợp đồng (chính) | |
| best / record | kỷ lục | |
| jammed / backed up | tắc / dồn ứ | |
| starved | thiếu nguyên liệu / chờ hàng | |
| output blocked | đầu ra bị chặn | |
| survey / deposit / drill / credits | khảo sát / mỏ / máy khoan / xu | |
| glass box / layer | hộp kính / lớp | |
| research / tech tree | nghiên cứu / cây công nghệ | |
| warning / defense / market / rival | cảnh báo / phòng hộ / thị trường / đối thủ | |
| undo / redo / rotate / remove | hoàn tác / làm lại / xoay / gỡ | |
| tutorial / skip / replay | hướng dẫn / bỏ qua / xem lại | |

### Đo — % màn hình bị HUD che (ô 4 px, phần tử có nền / chữ / biểu tượng, không tính canvas; trạng thái xây, không thẻ mở)
| Cảnh | 1366×768 trước → sau | 390×844 trước → sau | 844×390 trước → sau |
|---|---|---|---|
| Màn 1 | 24,5 % → **9,9 %** ¹ | 21,5 % → **18,9 %** | 21,3 % → **20,2 %** |
| Màn 8 | 10,1 % → **9,9 %** | 20,2 % → **18,4 %** | 22,4 % → **20,5 %** |
| Màn 13 | 11,8 % → **11,4 %** | 20,7 % → **17,9 %** | 22,1 % → **20,3 %** |
| Hộp kính mở (màn 1) | 22,7 % → **21 %** | 57,8 % → **55,2 %** | 56 % → **53,1 %** |
| Thế giới mở | 14,4 % → **15,3 %** | 25,8 % → **29,7 %** | 32,5 % → **31 %** |

¹ ảnh "trước" màn 1 máy tính dính băng rôn tên đảo (lần vào đầu tiên) — so sánh công bằng là màn 8 / 13.
Đọc số: máy tính ngang bằng / giảm nhẹ dù HUD giờ có số phím, nhãn, nút CHẤM lớn; điện thoại dọc giảm ~2–3 điểm (hotbar ôm nội dung); ngang giảm ~1–2 điểm (cụm thao tác thành cột phải); hộp kính giảm ở desk / ngang; thế giới mở trên điện thoại dọc tăng (thanh xu / bản đồ / hợp đồng thành một hàng riêng dưới thẻ màn thay vì chen dòng mục tiêu).
Ảnh: `shots/d1-before-*.jpg`, `shots/d1-after-*.jpg` (màn 1 / 8 / 13, hộp kính, thế giới mở × desk / phone / land) + `shots/d1-ux-*.jpg`
(hướng dẫn, bánh xe, Trạm điều hành, thẻ ngữ cảnh).

### Test
`tests/world/factoryTutorial.test.ts` 8 (màn 1 từng bước + bóng ma, đếm theo mốc bắt đầu, xoay / lưới điện, thứ tự ưu tiên +
tắt, Thế giới mở không xả bài, hộp kính 4 lớp, mọi công cụ của mọi màn có bài, bản lưu an toàn). Cả bộ `tests/world/factory*.test.ts`
+ `hubFactoryGate`: 290/290; tsc 0; eslint sạch các file sửa.

### Móc cần gộp / còn lại
- KHÔNG sửa FactoryScene / overlays của A1d. Thẻ ngữ cảnh và dấu hướng dẫn chiếu bằng `cam.obj` đọc từ ngoài.
- Bánh xe chọn loại chưa có điều khiển cần phải tay cầm (dùng E / Q như cũ); hướng dẫn chưa có lồng tiếng.
- Chơi thử mù lại với giao diện mới (lớp 7 máy tính, lớp 10 điện thoại) — chưa làm.


## Lượt Vui — cảm giác chơi + VFX (30/11/2026)

Người dùng: "factorio của ta còn đơn sơ, chưa thú vị … để ý kỹ UI/UX/Animation/Art/vfx game". Chơi thử (Chrome headless, GPU thật Iris Xe)
màn 1 → 8 → 10 → 13 → thế giới mở rồi ghi chỗ nhàm, làm theo tác động. Luật chơi / chấm / fixture vàng KHÔNG đổi (không sửa `sim.ts`,
`topo.ts`, `levels*.ts`); KHÔNG sửa `ui/*`, `FactoryUi.tsx`, `factory.css`, HUD sandbox / khoa học — chỉ phát sự kiện.

### Chơi thử trước — chỗ nhàm / thiếu phản hồi
| # | Quan sát | Tác động |
|---|---|---|
| 1 | Nối xong màn 1: kiện tới bến chỉ đổi số trên nhãn "Bến A · 12/ph · 4" — không có khoảnh khắc "chạy rồi!" | rất cao |
| 2 | Lượt chấm ĐẠT: chỉ có thẻ kết quả + tiếng; cảnh đứng im | cao |
| 3 | Máy ra món: không thấy gì ngoài món mới trên băng; nhịp máy không đọc được ở góc xây | cao |
| 4 | Món trôi trên băng như dán (không nảy, không quán tính) | vừa |
| 5 | Máy tắc / đói: huy hiệu nhỏ trên nóc, nhìn toàn cảnh khó thấy chỗ nghẽn | cao |
| 6 | Không có mục tiêu dài hạn ngoài sao từng màn; không có "sản lượng xưởng" | vừa |
| 7 | Đảo tĩnh: không gì chuyển động ngoài băng + khói | vừa |

### Đã làm
1. **"Mạch thông"** (`factoryJuice.upstreamCells` + `waveSchedule`, `FactoryRender.tickSinks / lineOnline`): món ĐẦU TIÊN tới một bến
   trong lượt chơi màn → loang NGƯỢC từ bến qua băng / máy / bộ chia / kho / nguồn, tay gắp → ô nó nhặt, miệng ra hầm / cầu → miệng
   vào; đốm vàng + tia nhỏ chạy từ đầu nguồn dọc cả tuyến về bến (≤ 1,6 s), tới bến thì vòng sóng vàng + ngọc + một chùm pháo sáng,
   kèm hợp âm rải đi lên + tiếng ù máy mở (`factoryAudio.lineOnline`). Một lần / bến / lượt màn; bản lưu / chạy lại có sẵn hàng → không
   phát. Sự kiện `line-online`.
2. **Bến nhận món**: dồn món rồi hiện **"+N" bay lên** (atlas chữ dựng một lần bằng canvas, viền tối, luôn đọc được — đặt trên nhãn DOM
   của bến), 6 hạt ngọc **hút vào** miệng bến + vòng sóng; ≤ 2 lần / s / bến; tiếng "ting" cao dần theo chuỗi (≤ 3 / s). Tua nhanh khi
   chấm (×40): không hiệu ứng.
3. **Máy ra món** (tiến độ vòng về 0 ở khung mới, chỉ bản gần, tốc độ thường): **tia lửa** bắn từ cổng ra theo màu chức năng của máy
   (ép hổ phách, lắp ngọc, ghép tím, tách san hô, lò cam…) rơi theo trọng lực + đốm sáng + **"dập"** thân máy (nén dọc 7,5 % rồi bật lại
   0,32 s, ghi đè ma trận bản gần như "bật khi đặt") + tiếng "cạch" kim loại (≤ 4 / s, cao độ theo loại máy).
4. **Món nảy trên băng** (`itemMaterial` bản gần): nảy 2 nhịp / ô + nén / giãn nhẹ, tính theo VỊ TRÍ → món tắc đứng yên không nảy
   (đọc được hàng dồn). 0 CPU.
5. **Vòng cảnh báo nút thắt** (`WarnBatch`, mọi bản gần + xa): vòng nét đứt trên mặt đất quanh máy / nguồn **TẮC đầu ra** (đỏ, xoay chậm +
   sóng lan 1 Hz biên độ thấp) và máy **ĐÓI liên tục ≥ 4 s** (hổ phách, mờ hơn) — nhìn toàn cảnh thấy ngay chỗ nghẽn. Giảm chuyển động: đứng yên.
6. **Cinematic hoàn thành màn** (`factoryCine.ts`, ≈ 2,8 s, phát khi lượt chấm ĐẠT ở chế độ chính): máy **tăng tốc** (đồng hồ hoạt ảnh
   ×2,2 → đèn tắc 1 Hz vẫn ≤ 2,2 Hz), đốm sáng chạy dọc MỌI tuyến, tiếng máy vút lên; **máy quay lướt** dọc tuyến dài nhất (nguồn → bến),
   lại gần + xoay nhẹ rồi về chỗ cũ; **pháo sáng** 0,9 / 1,45 / 2,0 s (≤ 2 chùm / s, không loé toàn khung); **sao bật từng ngôi** trên bến
   chính (0,4 s / ngôi, sao pha trộn thường có viền tối — đọc được trên nền sáng, xếp ngang theo trục màn hình). Chạm / phím / lăn chuột
   = bỏ qua ngay. Giảm chuyển động: không lướt / pháo / đốm, sao vẫn hiện.
7. **Sản lượng tổng + mốc** (`lib/world/factory/milestones.ts` thuần + `factoryEvents.ts`): đếm món giao tới bến ở tốc độ thường (mọi màn +
   thế giới mở, lưu `world.factory.output.v1`), 13 mốc 1 → 100 000 (tên Codex chuốt: "Xưởng mở hàng", "Trăm kiện về bến", "Nghìn kiện xuôi
   dòng", "Kỳ tích Mạch Nguồn"…), vượt mốc → pháo sáng ở bến (bậc 0 vòng sóng, 1 một chùm, 2 ba chùm) + sự kiện `milestone`. Không ngẫu
   nhiên, không cờ bạc, không tiền thật.
8. **Công cụ lần đầu gặp** → sự kiện `unlock` (lưu danh sách đã gặp) — móc cho khoảnh khắc trao công cụ của UI.
9. **Thế giới sống** (`FactoryLife.tsx` + mẫu Blender mới `factory_life.glb` từ `scripts/factory-life.py`): **drone chở kiện** (thân lõi
   tối + mái kem + dải ngọc, 4 tay + vòng bảo vệ vàng, kiện gỗ treo) bay vòng cung giữa kho phát / bến, nghiêng theo tốc độ, cánh quạt quay
   (mẫu riêng, 4 / drone), bóng đổ trên sàn; thu nhỏ rồi ẩn khi sát máy quay (xem cận cảnh không bị che). **Chim biển** lượn vòng quanh
   đảo, vỗ cánh trong vertex shader (có pha lượn). Thấp: 2 drone LOD1, không chim; vừa: 3 drone + 3 chim; cao: 4 + 5.

### Móc cho agent UI (`components/world/factory/factoryEvents.ts`, KHÔNG sửa UI trong lượt này)
`onFactoryEvent(fn)`: `line-online {sink,x,y,cells}` · `cine-start {stars,dur,level}` · `cine-star {i,of}` (bật sao i trên thẻ kết quả
cùng nhịp) · `cine-end {aborted}` (nên hoãn / làm mờ thẻ kết quả tới đây — hiện thẻ đang bật ngay và che giữa màn khi cinematic chạy) ·
`milestone {m,total}` (thẻ "Danh hiệu xưởng" + thanh tới mốc sau: `nextMilestone / milestoneProgress`) · `unlock {tools,level}`.
Hook `useFactoryOutput` (zustand): `total`, `last`, `lastAt`, `tools`, `cine`. Dev: `__factoryOut()`, `__factoryRender.juice("fire" | "cine" | "online")`,
`__factoryRender.info()` có `crafts / onlines / plus / warns`.

### Ngân sách vẽ
Lô mới: hạt cộng sáng (1), sao (1, chỉ khi cinematic), số bay (1, chỉ khi có), vòng cảnh báo (1, chỉ khi có), drone + cánh quạt + chim
(3; thấp 2). Mọi lô instancing, mọi chuyển động hạt tính trong vertex shader (CPU chỉ ghi khi SINH hạt — bể vòng 512). Nặng nhất là
cinematic (≤ 3 chùm × 36 hạt).

### Đo (Chrome headless, GPU thật Iris Xe, `__perf` 3 s, máy có 2 agent khác chạy song song — nhiễu ±20 %)
| Cảnh | Bậc | FPS | GPU ms trung vị (p95) | CPU ms | lệnh vẽ | tam giác |
|---|---|---|---|---|---|---|
| Màn 8 (lời giải tham chiếu, toàn cảnh) | medium | 52,5 | 12,4 (13,7) | 4,9 | 78 | 89,7 k |
| Màn 8 | low | 60 | 5,6 (5,8) | 1,9 | 46 | 61,3 k |
| Thế giới mở (vừa vào) | medium | 45,8 | 12,4 (14,6) | 5,1 | 128 | 332 k |
| Thế giới mở | low | 55 | 7,4 (9,0) | 3,4 | 109 | 328 k |

Không có cặp A/B sạch trong cùng phiên (lượt đo "trước" bị kẹt ở màn chờ vào thế giới): lượt hỏng đó ở màn 8 cho 66 lệnh vẽ / 73,8 k tam
giác / GPU 10 ms nhưng KHÁC trạng thái (có tấm phủ, chưa nạp lời giải). Theo thiết kế, phần thêm: 3 lệnh vẽ drone / cánh quạt / chim
(+ bóng đổ drone ở bậc có bóng), juice ≤ 4 lô chỉ khi đang có hạt. **Cần đo A/B lại** khi máy rảnh.

### Kiểm
- Trình duyệt (cổng 3151): màn 1 nối tuyến → mạch thông (`onlines` 1), "+1" hiện trên nhãn bến, sản lượng tổng → mốc "Xưởng mở hàng"
  (pháo); chấm ĐẠT → cinematic (máy quay lướt dọc tuyến, khoảng cách 14,3 → 7,9 → 14,3, về đúng chỗ cũ sau 2,9 s — đo bằng rAF), 3 sao bật
  lần lượt; điện thoại dọc 390 × 844: sao xếp ngang màn (theo trục máy quay); màn 10: 4 lần ra món / 10 s → tia lửa hổ phách ở cổng ra;
  vòng đỏ ở kho phát bị tắc (màn 8). Không lỗi console mới.
- `tests/world/factoryFun.test.ts` (7): mốc + cộng món (lần đầu chỉ ghi, chạy lại không trừ, tua nhanh không tính), tuyến mạch thông
  (băng / máy / bộ chia / tay gắp / kho / hầm; nhánh lạc bị loại), lịch đốm sáng, "dập" liên tục, cinematic (đường lướt, pháo ≤ 2 chùm / s,
  đèn tắc ≤ 3 Hz khi tăng tốc), FactoryRender: mạch thông đúng một lần + "+N" dồn + sản lượng + tua nhanh. Cả bộ `tests/world/factory*.test.ts`
  **294 / 294**; tsc 0; eslint sạch các file sửa.
- Ảnh: `shots/fun-line-online.jpg`, `fun-firework.jpg`, `fun-cine-camera.jpg`, `fun-cine-stars.jpg`, `fun-phone-cine.jpg`, `fun-craft-sparks.jpg`,
  `fun-warn-ring.jpg`, `fun-plus-drones.jpg`, `fun-world.jpg`.

### Asset mới (tải CDN + dấu `lib/world/assetVersions.json` trước khi push)
`factory/factory_life.glb` (52 KB, meshopt `--lit`; lifeDrone LOD0 1 170 / LOD1 224 tam giác, lifeRotor 62 / 20, lifeGull 151 / 106).
CDN chưa có → FactoryLife không vẽ gì (cảnh chạy bình thường). Dựng lại: `blender -b --factory-startup -P scripts/factory-life.py -- --root
<repo> --export --meshopt` (≈ 5 s trên laptop).

### Còn lại / tự đánh giá thẳng thắn
- ✓ Vòng lặp "nối → thấy chạy" giờ có khoảnh khắc rõ (mạch thông + pháo + hợp âm); máy ra món đọc được; nút thắt thấy từ toàn cảnh; hoàn
  thành màn có cao trào ngắn; đảo có thứ chuyển động.
- ~ Tia lửa ra món nhỏ ở góc xây mặc định (máy 25–40 px) — rõ khi lại gần; có thể thêm "phụt hơi" trắng ở bậc cao.
- ~ Thẻ kết quả (agent UI) hiện NGAY và che giữa màn trong lúc cinematic → cần UI nối `cine-start / cine-end` (hoãn ~2,8 s hoặc thu nhỏ).
- ✗ Chưa làm (lượt sau): dựng lại dáng **kho / bộ chia / bến / tay gắp** + **atlas trim** (kim loại mòn mép, lưới thép, cao su, decal số hiệu)
  theo A1d; công nhân robot nhỏ; ánh đèn ca đêm; cờ gió trên bến; sản lượng tổng + mốc chưa có chỗ hiện trên HUD (chờ UI); khoảnh khắc trao
  công cụ mới mới chỉ có sự kiện `unlock`.
- ✗ Chưa kiểm: điện thoại thật / tay cầm; ngang 844 × 390 mới chụp, chưa soát kỹ; âm thanh (headless không nghe — chỉ kiểm không lỗi);
  chơi thử mù.


## UI lượt 2 — tràn viền, điện thoại ngang, chọn màn (30/11/2026)

Người dùng: "nhiều chỗ UI/UX có chữ tràn viền, phần chọn màn cũng tràn viền… ngay khi vô màn factorio đã thấy scroll chọn 1 trong 4 đáp án
rồi, rất xấu không giống UI game". Phạm vi: chỉ phần trình bày (`components/world/factory/ui/*`, `FactoryUi.tsx`, CSS, `science/*` phần
`data-scroll-ok`). KHÔNG sửa sim / levels / FactoryScene / render / fx.

### Công cụ dò tràn — `scripts/ui-overflow-audit.mjs` (dùng lại cho map khác: `--preset none --url … --root …`)
Chrome headless (CDP cổng 9561), mỗi (ngôn ngữ × khổ × trạng thái) duyệt DOM trong vùng gốc, báo `clip-x/clip-y` (overflow hidden mà
nội dung lớn hơn khung), `scroll-x/y` (khung đang phải cuộn — chỉ chấp nhận khi có `[data-scroll-ok]` = cuộn có chủ ý và có thanh cuộn
thấy được), `spill` (chữ tràn ra ngoài hộp chứa), `offscreen` (phần nhìn thấy vượt viewport, chỉ xét tổ tiên TRONG vùng gốc); liệt kê riêng
`ellipsis` / `clamp` (rút gọn có chủ ý). Preset `factory`: vào nhà máy qua màn mở đầu, 25 trạng thái (màn 1 / 8 / 13 / 19, chọn màn,
thẻ công trình, hộp kính, kết quả màn 1 + màn 8 chấm thật bằng lời giải tham chiếu, cinematic, công cụ mới, danh hiệu, thế giới mở,
bánh xe chọn loại, Trạm điều hành 9 tab). Thoát mã 1 khi còn lỗi. Chạy bằng Node ≥ 22 khi dev server đang chạy.

### Tràn trước → sau (vi + en cộng lại; "trước" = 12 trạng thái, "sau" = 23–25 trạng thái)
| Khổ | Trước | Sau lượt 1 | Sau cùng (kiểm lại các trạng thái từng lỗi + ảnh chính) |
|---|---|---|---|
| 1366 × 768 | 106 | 29 | 0 |
| 1920 × 1080 | 106 | 29 | 0 |
| 390 × 844 | 30 | 2 | 0 |
| 844 × 390 | 118 | 0 (+2 hộp kính) | 0 |
| 667 × 375 | 120 | 0 (+2 hộp kính) | 0 |

Lỗi trước chủ yếu: tên ô hotbar `line-height: 1` cắt dấu tiếng Việt (Gỡ, Ống…) ở mọi khổ; thẻ dự đoán CUỘN 12–71 px ở ngang; cột tab Trạm
điều hành cuộn 172–187 px ở ngang (thanh cuộn ẩn); thân Trạm cuộn không dấu hiệu; tab Khoa học / Tình hình cuộn ngang ẩn trên dọc; nhãn
"MỚI" bị clip-path của hotbar cắt (script không đo được — thấy trên ảnh); danh sách chọn màn rơi khỏi đáy màn ngang (ảnh).
Còn lại có chủ ý: dòng mục tiêu thu gọn (clamp), thân Trạm / bảng Khoa học / hộp kính / thẻ kết quả cuộn (`data-scroll-ok`, thanh cuộn
vàng mảnh luôn thấy), dải đảo của bản đồ chọn màn (vuốt ngang + mũi tên + bóng mờ mép), "MÀN 08 · TRƯỚC KHI CHẤM" rút "…" ở 667 px.

### Đã làm
1. **Thẻ dự đoán** (`ui/QuestCard.tsx` + `ui/fitText.ts`): hộp thoại kiểu game, KHÔNG BAO GIỜ cuộn. Máy tính: dưới giữa trên hotbar, đề trái
   + ô đáp án phải; điện thoại ngang: dải sát đáy (hotbar / cụm thao tác / dòng mục tiêu tạm ẩn, cảnh 3D phía trên vẫn thấy); dọc: tấm dưới.
   Đề co cỡ chữ theo khung (tìm nhị phân 12,5–18 px), nhỏ nhất vẫn dài → line-clamp + nút "Xem đề đầy đủ ▸" (đề chiếm cả thẻ, "◂ Chọn đáp
   án" quay lại). Ô đáp án A/B/C/D lớn (≥ 52 px), rê sáng viền + nhô, nhấn lún, đang chọn có dấu, chốt = ô loé vàng + 2 vòng toả + âm
   (`sfx.press` + `chime`) rồi thẻ trượt xuống; vào: trượt lên + ô bật lần lượt. Câu đố kết quả: sai rung, đúng nảy sáng.
2. **Chọn màn** (`ui/LevelMap.tsx`): tấm phủ "Hải trình hợp đồng" — các đảo là thẻ nối bằng nét đứt trên một dải ngang (vuốt / mũi tên /
   bắt dính, bóng mờ mép), chặng là nút lục giác 52 px nối nhau, sao dưới mỗi chặng, khoá, chấm "được giao", chặng đang chơi phát sáng.
   Tên màn ở dải chi tiết dưới (xuống dòng, không cắt) + nút VÀO / CHƠI TIẾP lớn (vệt sáng chạy). Chặng khoá: rung + âm + lý do.
3. **Rà tràn** (`ui/ui2.css`): tên ô hotbar, nhãn MỚI (góc vát vẽ ở `::before`), tên màn trên thẻ màn 2 dòng, chip dự đoán xuống dòng,
   tab Trạm điều hành: ngang thấp = một hàng dưới đầu tấm, dọc = 2 hàng, máy tính 54 px; tab Khoa học / Tình hình xuống hàng; nút đóng / nút
   phụ ≥ 44 px trên màn cảm ứng; toast ngang thấp dời sang trái cụm thao tác; thẻ kết quả ngang thấp rộng ra, trục số một hàng, ẩn hotbar.
4. **Hướng dẫn (Coach)**: không còn đè thẻ dự đoán / bản đồ chọn màn / Trạm / thẻ kết quả / hộp kính / thẻ công cụ mới; đích HUD đang ẩn → ẩn;
   đích lớn ở màn thấp → đặt cạnh bên hoặc ẩn.
5. **Juice**: nút nhấn lún (mọi nút HUD), thẻ kết quả phóng vào, số trục đếm tăng dần (`ui/juice.tsx`), sao bật từng ngôi + chuông, "kỷ
   lục mới!" loé. Mọi chuyển động tắt ở `prefers-reduced-motion`.
6. **Móc Lượt Vui** (`ui/FunHud.tsx`, `factoryEvents.ts`): thẻ kết quả THU thành dải "ĐẠT! ★★★ · chạm để bỏ qua" trong lúc cinematic,
   sao bật theo `cine-star`, thẻ đầy đủ hiện sau `cine-end` (sao không bật lại); bộ đếm sản lượng (số chạy dần + vạch tới mốc kế) dưới nút
   hệ thống (ghim khoa học / cảnh báo B1 / hộp kính dời xuống theo); `milestone` → băng rôn "Danh hiệu xưởng" (bậc 2 to + sáng hơn,
   `sfx.levelUp`); `unlock` → thẻ "Công cụ mới" trượt lên trên hotbar (nút "cầm thử" 48 px) + ô hotbar loé ngọc 5 nhịp (1 Hz).

### Ảnh (`shots/ui2-before-*` / `ui2-after-*`)
Dự đoán ngang: `ui2-before-vi-844x390-l8` → `ui2-after-vi-844x390-l8`, `ui2-after-vi-667x375-l8`; chọn màn: `ui2-before-vi-844x390-picker`
→ `ui2-after-vi-844x390-picker`, `-390x844-picker`, `-1366x768-picker`; kết quả `ui2-after-vi-844x390-res8`; cinematic
`ui2-after-vi-667x375-cine`; công cụ mới `ui2-after-vi-844x390-unlock`; danh hiệu `ui2-after-vi-667x375-milestone`.

### Kiểm
tsc 0; eslint sạch các file sửa; `factoryTutorial / Fun / Teacher / Levels2 / Science` 66/66. Móc dev mới trong `window.__factory`:
`sci, useSandbox, emit, out, specOf, ORDER, WORLD_ID, setLang` (chỉ khi không phải production).

### Chưa kiểm / còn mở
- Điện thoại thật (notch / safe-area thật, cuộn quán tính của dải đảo), tay cầm trên bản đồ chọn màn, âm thanh (headless không nghe).
- Sau lần sửa cuối chỉ chạy lại các trạng thái từng lỗi + ảnh chính (không chạy lại đủ 25 trạng thái × 5 khổ × 2 ngôn ngữ).
- Script không bắt được chồng lớp giữa hai phần tử (vd. băng rôn danh hiệu đè dòng mục tiêu ở 667 px trong 3,4 s) và chữ bị clip-path cắt.
- Nhãn bến trong cảnh ("Bến A · đang chờ…") bị mép phải cắt — thuộc lớp nhãn của cảnh, không sửa trong lượt này.
- Thẻ "Sâu" (DeepCard) vẫn dùng kiểu thẻ cũ (cuộn được, chưa có trạng thái riêng trong script); chưa có test hồi quy tự động cho UI
  (script dò tràn là công cụ chạy tay, cần dev server).

## Art lượt 2 — kho / bộ chia / bến / tay gắp + atlas trim (30/11/2026)

Người dùng: "factorio của ta còn đơn sơ, chưa thú vị … để ý kỹ UI/UX/Animation/Art/vfx game". Làm phần "Chưa làm" của A1d và Lượt Vui
(dáng kho / bộ chia / bến / tay gắp / băng, atlas trim, công nhân robot, cờ gió + đèn hiệu, tia lửa ra món). Chỉ sửa nhóm hiển thị +
script Blender; KHÔNG sửa `ui/*`, `FactoryUi.tsx`, `factory.css`, sandbox / science HUD, `lib/world/factory/*`, fixture vàng.

### Đã làm
1. **Dựng lại dáng theo ngôn ngữ A1d** (`scripts/factory-models.py`; mái phẳng sáng + lõi tối lộ cơ cấu + MỘT màu chức năng, màu nhóm
   hậu cần mới `acLogi` vàng tín hiệu / `acTeal` ngọc lục / `acRose` hồng san hô):
   - **Tay gắp / tay tầm xa / tay lọc**: robot công nghiệp — đế tối + mâm xoay KEM vành vàng, cẳng tay hộp VÀNG trên khớp tối, xi-lanh
     thủy lực lộ ở mặt trước (phía máy quay), cổ tay mô-tơ, **kẹp hai ngón to + đệm cao su** (mở / đóng đọc được ở camera xây — kênh
     `jawL / jawR` có sẵn: nghỉ mở 0,025, đang mang món đóng, bị chặn giữ đóng). Tay tầm xa: tháp lõi tối khung kem + ống bao cần vàng.
     Tay lọc: phễu đỏ đặt lại trên tấm kem của đối trọng.
   - **Bộ chia**: lõi bát giác đều tối thấp + **mái vành kem**, lỗ giữa lộ **mâm gạt thép + lá gạt vàng** (kênh `selector` cũ); ba cửa
     ra có **guồng con lăn thép lộ dưới nắp kem** — 3 kênh mới `rollL / rollF / rollR` quay 1,2 vòng/s khi đang chia (tổng 4 kênh).
   - **Kho đệm**: lõi tối + mái phẳng kem (dải ngọc lục), mặt trước là **khoang kệ mở** (hai cột kem, giá thép hai tầng chất kiện gỗ),
     nắp hầm + quạt trên mái, **cột thước tồn** ở góc trước (kênh `fillGauge` cũ, cùng biên độ 0,62), nắp lật cửa ra (`outFlap`).
   - **Bến nhận**: phễu lòng tối lộ **bàn con lăn thép**, cổng cẩu chân kem má tối, **dầm mái phẳng** có dải hồng san hô, đầu đếm vành
     hồng, chụp đèn hiệu + neo `beaconAnchor` trên chân (+,+) cho cờ gió / đèn hiệu của FactoryLife.
   - **Băng tải Blender** (`beltStraight` 212 / `beltCurve` 300 tam giác, `factory_infra.glb`): khung chữ C tối hai bên + **mép trùm thép
     sáng** phủ mép cao su, **nắp trục con lăn** trên vách, **con lăn hồi** lộ dưới khung, chân đỡ. Lá `<id>_belt` (trắng) là mặt cao
     su — `factoryModels.extractBelts` tính `aBelt` từ vị trí y hệt `factoryGeo`, cua trái = `mirrorZ` của cua phải;
     `FactoryRender.setBelts` thay BẢN GẦN của 3 họ băng (bản xa giữ dải phẳng), bỏ mẫu → quay về thủ tục. Mặt cao su vẫn ở y = 0,1,
     rộng 0,76 → món không đổi chỗ.
   - Hợp đồng giữ: tên node / pivot / kênh cũ, `_port_*`, `handAnchor`, LOD1 một lưới, COLOR_0 vai trò, lá `*_led`, meshopt `--lit`.
     `manifest()` giờ GIỮ mục đạo cụ của models.json cũ (không phải chạy lại `factory-props.py`).
2. **Atlas trim vẽ tay** `tex/trim_atlas.webp` (1024², 4×4 ô 256², 172 KB; Codex sinh 7 ảnh nguồn ở `blender-src/factory/tex_src/trim/`
   theo `BRIEF.md`; ghép bằng `scripts/factory-trim-atlas.py`; ảnh `shots/art2-trim-atlas.jpg`):
   - hàng 0–1 (ô vân lát liền, xám chuẩn hoá trung bình TUYẾN TÍNH 0,5 — mã hoá sRGB vì atlas nạp sRGB): kim loại sơn mòn mép, thép chải,
     lưới thép sàn, thép chống trượt, cao su băng, sọc cảnh báo;
   - hàng 2–3 (alpha): số hiệu stencil 01–04 + 4 ký hiệu nguyên bản (kho, chia luồng, tay gắp, bến nhận) — lá `*_tdecal`, vật liệu
     `decal_trim`, cờ mới `FLAG.TRIM = 5` (UV như decal cũ). Đặt trên tay gắp / tay xa / bộ chia / kho (02 + ký hiệu) / bến.
   - Áp lên mặt lớn KHÔNG cần UV: `TRIM_GLSL.facTrim` chiếu phẳng theo pháp tuyến (như `panel_detail`), chọn ô theo vai trò + màu đỉnh
     (vỏ / tấm ốp / màu nhấn → sơn mòn; thép xám → thép chải; thép tối mặt ngửa → lưới thép; tối mặt đứng → thép chải nhạt),
     `textureGrad` theo toạ độ chưa fract (mipmap đúng, không đường nối), mờ về 1 khi ô < ~24 px. Tấm ốp A1d giảm 0,55 → 0,2 khi có trim.
     Băng: ô cao su vẽ tay cuộn theo `beltClock` thay gân thủ tục. **0 lệnh vẽ thêm, 1 texture** dùng chung máy + băng.
3. **Thế giới sống bổ sung** (`FactoryLife.tsx` + logic thuần `factoryCrew.ts`, mẫu mới trong `factory_life.glb`):
   - **robot công nhân** `lifeWorker` (500 / 155 tam giác: xích, thân tối vỏ kem dải vàng, đầu cảm biến, cờ lê vàng): đi BFS qua ô
     TRỐNG (không giẫm băng / máy / nước, không leo bậc) tới cạnh một máy gần điểm nhìn (ưu tiên phía Nam = phía máy quay), dừng "sửa"
     2,4–4,2 s (cúi nhún + tia hàn mềm ≤ 2,5 Hz), rồi đi tiếp; ô phía trước bị xây đè → tìm đường khác; ẩn khi sát máy quay;
   - **cờ gió** `lifePennant` (đuôi nheo hồng dải kem, vẫy trong vertex shader, sóng chạy ra đuôi + gió giật) + **đèn hiệu** `lifeBeacon`
     (hổ phách HDR, sin 0,8 Hz) trên chân cổng mỗi bến (neo xoay theo hướng bến);
   - bậc: thấp 2 robot LOD1, ≤ 4 cờ KHÔNG vẫy; vừa 4 / 10; cao 6 / 16. Giảm chuyển động: robot đứng, cờ không vẫy, đèn sáng đứng, không
     tia hàn. +3 lệnh vẽ (robot, cờ, đèn + tia hàn chung một lô).
   - **Đèn ca đêm: KHÔNG làm** — cảnh nhà máy không có chu kỳ ngày đêm (màn "Mẻ Hàng Đêm" vẫn chiếu sáng ban ngày); thêm khi có chu kỳ.
4. **Tia lửa ra món** (`factoryRender.onCraft` + shader `factoryJuice`): 7 hạt (thấp 4) to hơn (0,09 → 0,14), **giữ cỡ trên màn hình khi
   máy quay lùi** (× khoảng cách / 12 m, ≤ 2,6), **vệt kéo theo vận tốc màn hình**, lõi nóng trắng (đọc được trên mái kem), chớp tròn to hơn
   (0,55 → 0,85) + **vòng sóng mỏng** sát cổng ra. Không loé toàn khung; nhịp ≤ 4 / s / máy như cũ.

### Số đo (Chrome headless, GPU thật Iris Xe, `__perf` 3 s, sim chạy; "trước" = GLB / models.json cũ + không atlas, CÙNG mã mới)
Desktop 1366×768 bậc vừa — FPS · GPU ms trung vị (p95) · lệnh vẽ · tam giác:

| Cảnh | Trước | Sau |
|---|---|---|
| Màn 3 (lời giải mẫu) | 59,3 · 11,0 (12,3) · 78 · 67 k | 59,5 · 11,0 (12,8) · 82 · 76 k |
| Màn 8 | 56,6 · 11,1 (12,2) · 76 · 89 k | 52,9 · 11,9 (12,9) · 79 · 98 k |
| Màn 13 | 58,1 · 10,8 (12,4) · 76 · 72 k | 55,3 · 11,9 (13,2) · 79 · 75 k |
| Thế giới mở | 49,8 · 12,5 (17,6) · 77 · 554 k | 50,3 · 13,0 (15,0) · 80 · 559 k |

Điện thoại ngang 844×390 DPR 2 bậc thấp: màn 8 60 · 4,23 (4,39) · 41 · 59 k → 60 · 4,29 (4,42) · 44 · 65 k; thế giới mở 55 · 7,47 (8,03)
· 47 · 441 k → 54 · 7,07 (7,84) · 50 · 444 k.
- Đo NỐI TIẾP (không xen kẽ), máy có agent khác chạy: chênh GPU +0,0…+1,0 ms trung vị, p95 +0,4…+0,8 (thế giới mở p95 lại thấp hơn) —
  cùng dải nhiễu ±1 ms của các lượt trước. +3 lệnh vẽ (robot / cờ / đèn) ở mọi cảnh; tam giác +3…+9 k (băng Blender + máy dày hơn).
  Ngân sách mid p95 ≤ 12 ms đã bị chạm ở CẢ hai cột (máy bận) — cần đo A/B xen kẽ lúc máy rảnh.
- Tam giác LOD0 (LOD1): tay gắp 726 → 1 186 (192 → 215), tay xa 882 → 1 138 (219 → 233), bộ chia 745 → 1 329 (172 → 237), kho 741 → 1 249
  (182 → 260), bến 958 → 1 258 (276 → 296); băng thẳng thủ tục ~50 → 212, cua ~180 → 300 (bản xa giữ 6 / 36).
- File: `factory_machines.glb` 812 → 886 KB, `factory_infra.glb` 619 → 642 KB, `models.json` 127 → 132 KB, `factory_life.glb` 53 → 84 KB,
  `tex/trim_atlas.webp` +172 KB.

### Ảnh (`shots/`, trái trước / phải sau)
`art2-desk-{lv3,lv3c,lv8,lv13,world,worldc,lv10spark}.jpg`, `art2-land-low-{lv8,world}.jpg` (điện thoại ngang, bậc thấp), tờ mẫu Blender
`art2-blender-{lod0,close,close-working}.jpg` (close-working: tay gắp đang mang món = kẹp đóng, guồng bộ chia quay), atlas
`art2-trim-atlas.jpg`, `art2-spark-zoom.jpg` (hai lúc ra món, CẢ HAI là mã mới — không có A/B tia lửa).

### Test — `tests/world/factoryArt2.test.ts` (5) + cả bộ `tests/world/factory*.test.ts` + `hubFactoryGate` 308 / 308; tsc 0; eslint sạch
Robot: BFS chỉ qua ô trống / không leo bậc / chỗ sửa phía Nam; neo cờ / đèn theo hướng bến; nhịp đèn ≤ 1 Hz, tia hàn ≤ 2,5 Hz, đổi mềm,
giảm chuyển động đứng; bậc thấp giảm. `aBelt` thẳng / cua + `mirrorZ`. models.json lượt 5 (kênh cũ giữ, guồng, decal trim, neo đèn, giữ đạo
cụ). GLB thật: băng Blender nằm gọn ô, mặt cao su y = 0,1; decal trim cờ TRIM; kẹp mở / đóng theo trạng thái; FactoryRender đổi / trả bản
gần của họ băng.

### Asset mới (tải CDN + dấu `lib/world/assetVersions.json` trước khi push)
`factory/factory_machines.glb`, `factory/factory_infra.glb`, `factory/models.json`, `factory/factory_life.glb`, `factory/tex/trim_atlas.webp` (mới).
CDN chưa có `trim_atlas` → máy / băng vẫn vẽ như A1d (cờ `uTrimOn` = 0); chưa có GLB mới → băng thủ tục, không robot / cờ.

**Dựng lại**: `blender -b --factory-startup -P scripts/factory-models.py -- --root <repo> --export --meshopt` (≈ 7 s laptop, giữ đạo cụ),
`blender -b --factory-startup -P scripts/factory-life.py -- --root <repo> --export --meshopt`, `python scripts/factory-trim-atlas.py`.

### Tự đánh giá / còn lại
- ✓ Ở cận cảnh, năm loại công trình hậu cần giờ cùng ngôn ngữ với máy A1d (mái sáng, lõi tối, cơ cấu lộ, một màu chức năng); kho đọc là
  kho (kệ kiện), bộ chia có guồng quay, tay gắp là robot vàng có kẹp to; băng có khung / mép / con lăn thật.
- ✓ Một atlas vẽ tay cho cả máy + băng, 0 lệnh vẽ thêm; số hiệu / ký hiệu nguyên bản.
- ~ Ở góc xây MẶC ĐỊNH (toàn đảo, máy 25–40 px) khác biệt nhỏ: vân trim mờ dần theo thiết kế, robot ~8 px. Tia lửa to hơn nhưng vẫn là đốm
  nhỏ ở khoảng cách đó — chưa có A/B sạch (đo "trước" đã chạy mã mới).
- ~ Ô "sọc cảnh báo" của atlas chưa dùng tự động (dải cảnh báo vẫn là decal cũ); ô "chống trượt" chưa gán.
- ✗ Đèn ca đêm: không có chu kỳ ngày đêm. ✗ Chưa chụp điện thoại dọc, chưa đo bậc cao, chưa thấy tận mắt kẹp tay gắp trong game (màn
  chụp không có tay gắp — chỉ tờ mẫu Blender + test), chưa chơi thử mù, chưa `npm run test:e2e`.

## B4 — sà lan + tín hiệu + bài 22–24 (30/11/2026)

Người dùng: "tiếp tục làm tiếp plan … factorio lên đỉnh cao theo đúng kế hoạch … factorio của ta còn đơn sơ, chưa thú vị". Làm phần
"Còn lại" của B3: sà lan + khối tín hiệu (đề 19) và bài 22–24 (đề 15 hàng đợi, đề 19 Petri / kẹt, đề 23–24 điều độ heuristic ↔ bộ giải).
Code mới: `lib/world/factory/{rs4,levels4}.ts`, `components/world/factory/{FactoryWater.tsx,factoryBargeRig.ts}`, `scripts/factory-water.py`;
test mới `tests/world/factory{Rs4,Levels4,Barge}.test.ts`.

### Bộ luật 4 (`rs4` — cờ trên bộ luật 2; bộ luật 1 / 2 / 3 + fixture vàng KHÔNG đổi)
- `SimOptions.rs4` / `LevelSpec.rs4` → `sim.x4` (rs4.ts). Không cờ: loại 18–21 → `ruleset`. Pha rs4 chạy CUỐI tick (sau pha đoạn + rs3).
- **Loại**: LUỒNG 18 (p0 = 0 hai chiều / 1 một chiều theo dir — như băng: ra chỉ theo dir, không vào ngược đầu), BẾN 19 (dir chỉ vào ô
  đất; p0 = 0 bốc từ KHO / 1 dỡ bằng `sim.offer` vào bến nhận / kho / máy; p1 = rời bến: 0 khi đầy, k = sau k giây), ĐÈN 20 (p0 = 0 khối,
  1 xích; có hướng), Ô SÀ LAN 21 (một ô luồng + một sà lan xuất phát ở đó; gỡ ô = gỡ sà lan, hàng vào `lost`). Mọi loại chỉ đặt trên ô
  NƯỚC (`dry`); không gỡ ô có sà lan khác đang đứng / đi vào (`busy`). Vật tư: luồng 1, bến 6, đèn 3 / xích 4, sà lan 10.
- **Sà lan**: chở 12, đi 1 ô / 10 tick (2 ô/s — gấp đôi băng nhưng theo chuyến), bốc / dỡ 1 món / 5 tick. Muốn sang ô kế phải GIỮ ô đó
  trước (đang đi = giữ hai ô) → không bao giờ chồng nhau; hai sà lan đối đầu trên một làn thì kẹt vĩnh viễn.
- **Khối + đèn có hướng**: khối = thành phần liên thông của ô luồng không phải đèn. Sà lan đi CÙNG hướng đèn chỉ vào ô đèn khi khối đầu
  tiên sau đèn trống và chưa ai giữ (đèn khối), hoặc MỌI khối còn lại tới bến đích (đèn xích = đặt chỗ nguyên tuyến); giữ NGUYÊN TỬ rồi
  mới vào; nhả khi rời khối. Đi ngược hướng đèn = rời khối, qua tự do; quay đầu qua ô đèn vào lại chính khối đang đứng không phải giành.
- **Điều độ có sẵn (heuristic tham lam)**: bốc ↔ dỡ luân phiên; chọn bến đúng vai có (đường ngắn nhất + 10 × số sà lan khác đang nhắm bến
  đó) nhỏ nhất; Dijkstra trên ô luồng (tôn trọng một chiều); chờ quá 40 tick thì chọn lại bến + đường có phạt ô / khối bận; đổi đường thì
  nhả khoá khối không còn trên đường.
- **KẸT** = vòng trong đồ thị chờ (A chờ ô / khối của B, B chờ A…) mà mọi sà lan trên vòng đứng ≥ 200 tick → `x4.stuck`, đếm tick kẹt.
- Băm + ảnh chụp mang toàn bộ trạng thái sà lan (đường, khoá, hàng, tick xuất phát từng món cho P95), kể cả ảnh chụp ngay sau lệnh đổi
  luồng (chưa dựng lại khối). Hàng trên sà lan tính trong `itemsInside` → kiểm được bảo toàn.
- Khung Worker có `barges` (Float32Array: [số sà lan, kẹt, …mỗi sà lan id / ô đi / ô tới / t0 / số món / trạng thái / vai / tick chờ,
  …mỗi đèn id / đỏ]); số liệu `stats.rs4` (chuyến, đã chở, đã dỡ, kẹt). `realtime/factory.mjs` sinh lại (`gen-realtime --check` khớp).

### Bảng màn 22–24 (đảo mới "Vịnh Thuỷ Lộ"; chấm 1 cửa sổ 4 phút vì sà lan giao theo chuyến 12 kiện — cửa sổ 1 phút nhảy 24 ↔ 36)

| # | Màn | Ý chính · khoảnh khắc "à ra thế" | Ba lời giải (số đo chạy lạnh, có test) | ★1 / ★2 / ★3 biến thể | Bài Sâu |
|---|---|---|---|---|---|
| 22 | **Chờ Đầy Hay Chạy Đúng Giờ?** | thông lượng = 12 ÷ chu kỳ (dự đoán 31/phút = bàn thử); **chờ đầy KHÔNG tăng thông lượng khi mỏ chậm, chỉ làm hàng nằm chờ** (Little L = λW) | thẳng + 1 sà lan rời sau 3 s: 24,3/phút · P95 32,5 s · C 51; vòng một chiều + 2 sà lan chờ đầy: 24 · 39,2 s · C 81; băng dọc mũi đất + 1 sà lan rời sau 5 s: 25 · 38,3 s · C 59 (băng 1 ô/s chậm hơn sà lan) | ≥ 22/phút / P95 ≤ 35 s (chỉ lời giải 1) / mỏ 48: 33 · 48 · 45 | mỏ 36: ≥ 35/phút và P95 ≤ 32 s với ≤ 2 sà lan (vòng 2 sà lan: 36 · 30 s) |
| 23 | **Một Luồng, Hai Chiều** | dự đoán "hai sà lan, một làn, không đèn": **0 kiện/phút** (kẹt vòng chờ); đèn đặt đúng mà chỗ chờ nằm trên đường ra vẫn kẹt | đèn khối có hướng hai miệng eo + tách làn ở vịnh, 2 sà lan: 57,8 · C 77; vòng một chiều qua lối Bắc, 3 sà lan, không đèn: 60 · C 99; hai tuyến riêng (eo + lối Bắc), mỗi tuyến 1 sà lan: 57 · C 124 | ≥ 45 / ≥ 55 với C ≤ 90 (chỉ lời giải 1) / mỏ 90: 55 · 76 · 55 | bốn điều kiện Coffman: máy đọc bố cục phá điều kiện nào (đèn → giữ-và-chờ, một chiều → vòng chờ, tuyến riêng → dùng chung) + ≥ 45 |
| 24 | **Đội Sà Lan Ba Đảo** | dự đoán "vòng chung A → chợ → B, 3 sà lan, điều độ tham lam": **24/phút** — heuristic dồn cả đội về mỏ gần, bến bốc trên luồng chính chặn đường; LP (simplex) cho trần 60 | hai tuyến hai chiều riêng 1 + 1: 51 · C 117; vòng một chiều riêng cho A (2 sà lan) + tuyến B: 60 · C 147; vòng A (1) + tuyến B (1): 51 · C 137 | ≥ 45 / ≥ 57 (chỉ lời giải 2) / mỏ B 48: 72 · 81 · 72 | giá bóng của sà lan ở n = 1 (bộ giải: 26,7 = một sà lan trên tuyến A vì B đã bão hoà) + bố cục 3 sà lan ≥ 58 |

Mọi màn: đáp án dự đoán = bàn thử trên lõi; trạng thái đầu không đạt; chữ hai thứ tiếng (Codex chuốt tiếng Việt, Claude kiểm diff);
kiểm bố cục chặn công cụ ngoài màn / sà lan có tham số / luật rời bến ngoài [0, 600] / lệnh khoá; ngủ = không ngủ trên lời giải.
Thứ tự mở màn: 22 → 23 → 24 nối sau 21 (`ORDER`), bộ chọn màn thêm đảo "Vịnh Thuỷ Lộ · sà lan".

### Độ thú vị / phản hồi
- 22: hai lựa chọn rời bến cùng thông lượng nhưng P95 khác nhau thấy được (hàng chất trong kho bến lúc chờ đầy). Biến thể mùa cao điểm lật
  ngược: lúc đó chỉ đội đông / vòng một chiều mới theo kịp.
- 23: cú "à ra thế" là CẢNH KẸT — hai sà lan mũi chạm mũi, vòng đỏ nhịp 1,2 Hz dưới thân, đèn sà lan đỏ nhịp 1 Hz, tiếng "cộc" một lần;
  thẻ công trình hiện "Kẹt!". Đèn có hướng sáng đỏ / xanh theo khối phía trước (đứng, không nháy).
- 24: số "đạt x % trần LP" + nA / nB phân số in cạnh số đo; câu "vì sao" nói rõ heuristic dồn đội về mỏ gần.
- Sự kiện / hiệu ứng dùng lại: `line-online` (lô hàng đầu tiên tới chợ qua bến dỡ), `milestone` (cộng sản lượng), `unlock` (công cụ
  luồng / bến / đèn / sà lan lần đầu), âm `craftThunk` (cập bến nhẹ, kẹt mạnh).

### Hiển thị (`FactoryWater.tsx`, chỉ dựng khi bản đồ có ô luồng; ~14 lệnh vẽ instancing)
- Mặt luồng: dải nước sáng viền mép; luồng một chiều có chữ V cuộn theo hướng (2 ô/s như sà lan), hai chiều có vạch giữa đứt + gợn.
- Phao viền luồng (thưa một ô một, nhấp nhô), bến (bảng vai vàng = bốc / ngọc = dỡ, cẩu chĩa về bờ), đèn khối / đèn xích (vành + chóp tím),
  bến đậu sà lan.
- Sà lan: nội suy theo tick (khung Worker), quay mũi êm, nhấp nhô / lắc nhẹ (biên nhỏ, giảm chuyển động → đứng yên), xếp tới 12 kiện trên
  khoang theo số món, vệt sóng chữ V sau đuôi khi chạy, đèn ca-bin (đi = ngọc, đậu = vàng, chờ / kẹt = đỏ nhịp 1 Hz). Mọi nhịp ≤ 1,2 Hz.
- Mẫu Blender `factory_water.glb` (`scripts/factory-water.py`, dựng bằng bộ dựng của factory-models.py — chạy nền, KHÔNG Blender MCP):
  waterBarge, waterCrate, waterDock, waterSignal, waterChain, waterBuoy, waterMoor (+ LOD1). Chưa có GLB → hình thủ tục dự phòng.

### Giao diện (tối thiểu — agent UI gộp)
- `ui/toolMeta.ts`: 7 công cụ (Luồng, Luồng 1 chiều, Bến bốc, Bến dỡ, Đèn khối, Đèn xích, Sà lan).
- `FactoryUi.tsx`: 2 nhóm hotbar ("Sà lan", "Tín hiệu"); thẻ công trình cho bến / đèn / sà lan / luồng (bến bốc có 4 chip luật rời bến:
  Đầy · 3 s · 5 s · 10 s); phím C trên bến bốc đổi luật. `factoryState.ts`: tên giới hạn + lỗi `dry` / `busy`.
- `FactoryScene.tsx`: chỉ thêm `<FactoryWater />` sau `<FactoryLife />` (không đụng phần nhãn).
- Hướng dẫn (`tutorial.ts`): `t-water` (chọn nhóm → đặt luồng / bến → đặt sà lan → C đổi luật rời bến), `t-signal` (đèn có hướng →
  đèn xích giữ cả tuyến).
- Bến tự quay mặt vào kho / bến nhận trên bờ khi hướng đang chọn không trúng (`factoryState.placeAt`, báo một dòng).
- `scripts/ui-overflow-audit.mjs`: thêm trạng thái `l22 l23 l24 dock signal barge water unlock4`.

### Test
- `factoryRs4` 9 (cờ luật / `dry`, chu kỳ = công thức, luật rời bến, kẹt đối đầu, đèn có hướng + tách làn không kẹt / bỏ đèn kẹt, đèn xích
  giữ ≥ 2 khối, ngủ = không ngủ + ảnh chụp giữa chừng kể cả lúc lớp luồng bẩn, bảo toàn + gỡ ô sà lan, `busy`), `factoryLevels4` 8 (danh
  mục, đầu không đạt, bàn thử = đáp án, 9 lời giải đúng số đo, ★2 loại ≥ 1, biến thể viable + khác nhau, bài Sâu đạt / trượt, chặn lách,
  ngủ = không ngủ), `factoryBarge` 5 (khung thật từ lõi, nội suy, hướng mũi, nhịp đèn ≤ 1 Hz + giảm chuyển động, kiện / phao / đèn).
- Cả bộ `tests/world/factory*.test.ts` + `hubFactoryGate` 330 / 330 (fixture vàng rs1–rs3 giữ nguyên; sửa 2 test danh mục cũ vì ORDER dài
  thêm 3 màn); tsc 0; eslint sạch; `gen-realtime --check` khớp (gói realtime thêm `rs4`, `levels4`).
- Dò tràn (`ui-overflow-audit`, vi + en × 1366×768 · 1920×1080 · 390×844 · 844×390 × 8 trạng thái mới): **0 lỗi**; "có chủ ý" là mục tiêu
  rút gọn (clamp) + nhãn hotbar tiếng Anh dài → đã rút ("Load", "Unload", "Signal", "Chain").

### Ảnh (`shots/b4-*.jpg`, Chrome headless GPU thật, bố cục dựng bằng lệnh `issue` của chính game)
`b4-22-desk` / `b4-22-close` (sà lan rẽ vào bến dỡ, vệt sóng, phao, cẩu bến) · `b4-22-phone` (844×390) · `b4-23-jam` / `b4-23-jam-close`
(hai sà lan mũi chạm mũi giữa eo, vòng đỏ) · `b4-23-signals-close` (đèn hai miệng eo đỏ khi eo có sà lan) · `b4-23-phone-signal` (thẻ đèn
khối, 844×390) · `b4-24-desk` (vòng A + tuyến B + đảo nhỏ) · `b4-24-portrait` (390×844) · `b4-24-phone-en` · `b4-dock-card` · `b4-map-desk`
(bộ chọn màn: đảo "Vịnh Thuỷ Lộ", 3 màn khoá tới khi qua 21).

### Asset mới (tải CDN + dấu `lib/world/assetVersions.json` trước khi push)
`factory/factory_water.glb` (122 KiB sau meshopt; 7 mẫu + LOD1: sà lan 747 / 1 700 tam giác, bến 944, đèn 414, đèn xích 444, kiện 72,
phao 73, bến đậu 240). Chưa có trên CDN → cảnh dùng hình thủ tục dự phòng (vẫn chơi được).
**Dựng lại**: `blender -b --factory-startup -P scripts/factory-water.py -- --root <repo> --export --meshopt` (≈ 5 s laptop).

### Tự đánh giá / còn lại
- ✓ Lõi đường thuỷ tất định, có băm / ảnh chụp / ngủ = không ngủ; ba màn có cú "à ra thế" đo được trên lõi thật (chờ đầy không tăng thông
  lượng; hai sà lan một làn = 0; ba sà lan điều độ tham lam = 24 / 60).
- ✓ Kẹt nhìn thấy được ngay trong cảnh (mũi chạm mũi + vòng đỏ); đèn đọc được từ máy quay cao (quả đèn trên đỉnh cột).
- ~ Vách đá ở màn 23 hiện là bệ đất thấp có đạo cụ (bộ vẽ địa hình coi ô "đá" như bệ) — đọc được là chướng ngại nhưng chưa ra "vách".
- ~ Tờ mẫu Blender (`--render`) lỗi ở bước ghép ô ảnh (Blender 5.2) và xếp các mẫu chồng nhau — mẫu mới chỉ kiểm trong game.
- ~ Thẻ hướng dẫn (Coach) che thẻ công trình ở điện thoại ngang; chip "Dự đoán trước khi chấm" bị chip "Hướng: …" đè ở bảng mục tiêu —
  phần của agent UI (có ở mọi màn, không do B4).
- ✗ Chưa chơi thử mù (lớp 10 / SV), chưa chơi tay bằng chuột / chạm (ảnh dựng bằng lệnh `issue`), chưa đo GPU (`__perf`) với nhiều sà lan,
  chưa `npm run test:e2e`. Bài Sâu màn 24 chưa có "seed kín" (đề 24 gốc: bot / RL trên seed giữ kín — đợt sau, dùng `api/env.ts`).
- Việc sau: đèn xích kiểu Factorio (giữ tới khối sau đèn khối kế tiếp), bến ngoài luồng chính (nhánh tránh), thời khoá biểu tuyệt đối,
  sà lan trong AOI co-op + blueprint `BP_KINDS`, nhiều loại hàng / sà lan chở lưu chất.

## UI lượt 3 — chồng lấn, nhãn cảnh, DeepCard, tay cầm (30/11–01/12/2026)

Phạm vi: `components/world/factory/ui/*`, `FactoryUi.tsx`, `ui/Labels.tsx` (tuỳ chọn `fit`, mặc định giữ hành vi cũ), `input/gamepad.ts`
(2 chỗ nhỏ), và PHẦN NHÃN của `FactoryScene.tsx` (WorldLabels: nhãn bến + nhãn dòng hàng), `CoopLayer.tsx` (tên bạn cùng phòng:
drei `<Html>` → `Label3D fit`), `overlays/FactoryOverlays.tsx` (nhãn lưới điện). `factoryState.ts` không sửa. Luật chấm / fixture / levels*
không đổi.

### Script dò — `scripts/ui-overflow-audit.mjs` (mở rộng)
- `overlap`: hai "lớp" HUD hiển thị (có nền / chữ / là nút) đè nhau; lớp = tổ tiên gần nhất position absolute|fixed, lớp lồng nhau
  không tính. `[data-overlay-ok]` (bản đồ chọn màn, Trạm điều hành) = cố ý che HUD phía sau; nhưng phần tử HUD nằm TRÊN tấm phủ
  (kiểm `elementFromPoint`) vẫn là lỗi. Nhãn cảnh (`.w-labels`) chỉ so với nhau.
- `clip-cut` (dòng chữ bị clip-path polygon / inset cắt, chỉ tính phần chữ còn thấy sau khung cuộn), `mask-cut` (mask linear-gradient
  < 50 %), `notch` (chữ / nút lấn vùng an toàn — CDP `Emulation.setSafeAreaInsetsOverride`: ngang trái/phải 47 + đáy 21, dọc
  trên 47 + đáy 34). `Emulation.setFocusEmulationEnabled` để `:focus-visible` khớp trong headless.
- Gốc dò thêm `.w-labels` (nhãn cảnh) và `.w-hud` (nút hệ thống của thế giới). Trạng thái mới: `drag` (đang kéo băng), `coop`,
  `teach-class` / `teach-plan`, `b1` / `b1-mkt` (thời tiết bão + bầy + lũ tiêm vào số liệu), `world-long` / `world-board` (3 hợp
  đồng đang chạy), `toasts` (5 toast), `deep-quiz` / `deep-bests`, tay cầm giả `pad-picker` / `pad-picker-b` / `pad-quest` /
  `pad-quest-a` / `pad-deep` (qua `navigator.getGamepads`), cộng các trạng thái B4 (l22–24, dock, signal, barge, water, unlock4).
  Gom trạng thái theo màn (`order`), reset đóng bánh xe / gỡ tay cầm giả / huỷ nét kéo.

### Trước → sau (vi; trạng thái: trước 40, sau 48 = thêm 8 trạng thái B4)
| Khổ | Tràn trước → sau | Chồng / cắt / notch trước → sau |
|---|---|---|
| 1366 × 768 | 1 → 0 | 203 → 1 |
| 1920 × 1080 | 1 → 0 | 15 → 1 |
| 390 × 844 | 2 → 0 | 298 → 1 |
| 844 × 390 | 28 → 3 | 559 → 9 |
| 667 × 375 | 7 → 2 | 622 → 44 |
"Trước" đã tính cả che-bởi-tấm-phủ (Trạm / bản đồ) vì lúc đó chưa có `data-overlay-ok` — phần lớn số 200–600 là thế; lỗi thật trước:
băng rôn danh hiệu đè dòng mục tiêu (667 / 844), dải ĐẠT đè thẻ màn (667), thẻ kết quả đè dòng mục tiêu (1366), hai ô bánh xe chọn
loại đè nhau 54 px (mọi khổ), cảnh báo B1 đè bảng lưới điện / hotbar, thẻ hướng dẫn đè hotbar / cụm thao tác / toast / thẻ công
trình / cảnh báo, toast đè bộ đếm sản lượng, Trạm điều hành lấn tai thỏ, nút ≡ … của thế giới nằm ĐÈ nút đóng của Trạm, nhãn
"Bến A · đang chờ…" bị khung nhãn cắt ở mép phải + lấn tai thỏ, hộp kính đè hotbar. en (chạy tới 390×844 trước khi trả khoá):
1366 0 tràn / 2, 1920 0 / 1, 390 0 / 1.

### Đã làm
1. **Nhãn cảnh kiểu thẻ** (`Label3D fit` + `lib/world/labelFit.ts` thuần + `tests/world/factoryUi3.test.ts`): thẻ than chì vạch nhấn
   trái, mũi nhọn trỏ neo; kẹp vào màn trừ vùng an toàn (đo `env(safe-area-inset-*)`), mũi nhọn trượt theo neo; sát mép trên lật xuống;
   neo ra khỏi màn → chữ gọn (`Bến A · chờ…`, `⚡✕ chưa nối`, `#2`) + mũi tên chỉ hướng (trễ 14 px chống nhấp nháy); nhãn trùng nhau
   / đè HUD (`[data-label-avoid]`, nút thế giới) → giữ ưu tiên cao rồi gần hơn, phần còn lại mờ đi (trễ 6 px).
2. **Thẻ Bài Sâu** (`ui/DeepCard.tsx`) cùng khung thẻ dự đoán: đề co chữ + "Xem đề đầy đủ", vạch tiến độ tím, từng câu (◂ ▸, câu trượt
   vào theo hướng), chọn → ô loé + vòng toả + tự sang câu chưa trả lời, đủ câu → nút KIỂM CHỨNG bừng sáng (nảy + vệt sáng); bài kỷ lục
   hiện kỷ lục từng trục; nút thu gọn (Esc) → chip "Bài Sâu 2/4 · mở" trên dòng mục tiêu để xây tiếp. Không cuộn; điện thoại ngang dải
   đáy (hotbar / cụm thao tác / bộ đếm tạm ẩn), dọc tấm dưới. Thẻ "Công cụ mới" chờ khi thẻ Sâu mở.
3. **Chồng lấn**: băng rôn danh hiệu + dải ĐẠT trên điện thoại thế CHỖ dòng mục tiêu (dòng mục tiêu mờ đi rồi hiện lại); thẻ kết quả
   máy tính → dòng mục tiêu co lại; điện thoại ngang: thẻ kết quả giấu dòng mục tiêu + cột phải, hộp kính giấu hotbar (thân hộp kính co
   được), lưới điện trống ẩn / chỉ dòng đầu; cảnh báo B1 vào cột phải (máy tính) / cột trái dưới mục tiêu (ngang); bánh xe chọn loại đo
   bề ngang thật (máy tính: cung nới bán kính; điện thoại: một hàng trên hotbar, quá rộng thì 2 hàng, nâng lên trên cụm thao tác ở
   màn dọc; cả cụm dời vào màn); thẻ hướng dẫn tránh khối HUD (chỗ trống gần nhất, không có thì chỗ đè ít nhất, vẫn đè toast / thẻ
   công trình thì tạm ẩn — sửa luôn lỗi B4 báo) + chừa vùng an toàn; thẻ công trình chừa vùng an toàn; toast máy tính góc dưới trái
   (đối xứng cụm thao tác), ngang giữa trên hotbar tối đa 2, dọc dưới cột phải khi có thẻ; Trạm điều hành chừa tai thỏ / thanh home;
   nút ≡ … của thế giới trong nhà máy thành tấm than chì góc vát, ẩn khi tấm phủ của nhà máy mở; dòng mục tiêu xếp chip thành hàng
   riêng có khe (lỗi B4: chip "Hướng: …" đè chip "Dự đoán trước khi chấm").
4. **Tay cầm**: vòng tiêu điểm vẽ TRONG khung (outline âm — clip-path góc vát không cắt), nút nền vàng vòng trắng; nút lục giác chặng:
   vòng lục giác trắng + con trỏ vàng nhún; `<html data-input="pad">` (FactoryUi) để tiêu điểm bằng mã cũng có vòng; bản đồ chọn màn mở
   bằng tay cầm thì tiêu điểm thấy ngay; `gamepad.ts`: nút `tabindex=-1` (mũi tên cuộn dải đảo) ra khỏi điều hướng, D↑/D↓ không có ô
   trong nón hướng thì lấy ô gần nhất theo chiều dọc; thẻ Sâu giữ tiêu điểm khi sang câu.
5. **Chuyển động**: token `--ui-dur-1..4` (80 / 140 / 220 / 380 ms) + `--ui-ease-out/pop/in/std` trên `.w-root`, về 0 ms khi giảm
   chuyển động; hover / nhấn / tiêu điểm của mọi nút ui/* dùng token; bản đồ chọn màn + Trạm điều hành có hoạt ảnh RA (mở lại giữa
   chừng = huỷ); đổi tab Trạm trượt vào; dải chi tiết chặng đổi có nhịp; toast trong nhà máy thành tấm Endfield.

### Ảnh (`shots/ui3-before-*` → `ui3-after-*`)
Danh hiệu 667: `ui3-before-vi-667x375-milestone` → `ui3-after-vi-667x375-milestone`; co-op + nhãn bến 844: `…-844x390-coop`; thẻ Sâu:
`…-1366x768-deep-quiz`, `…-844x390-deep-quiz`; tay cầm: `ui3-before-vi-1366x768-pad-picker` → `ui3-after-vi-1366x768-pad-picker`,
`ui3-after-vi-844x390-pad-quest`; B1: `…-844x390-b1`, `ui3-after-vi-390x844-b1`; bánh xe: `ui3-after-vi-1366x768-wheel`,
`ui3-after-vi-390x844-wheel`; `ui3-after-vi-844x390-build`, `ui3-after-en-1366x768-l8`; trước: `ui3-before-vi-390x844-world-long`.

### Kiểm
tsc 0, eslint sạch các file sửa, `tests/world/factory*.test.ts` 327/327 (sau khi gộp B4). Tay cầm giả: dự đoán (D↓ vào thẻ, D→ đổi,
Ⓐ chốt, vòng thấy), thẻ Sâu (Ⓐ chọn → tiêu điểm sang câu kế, vòng thấy), bản đồ (D→ đổi chặng có vòng, Ⓑ đóng).

### Chưa kiểm / còn mở
- Lần chạy cuối (vi + en) bị dừng giữa chừng để trả khoá: vi đủ 5 khổ, en mới tới 390×844 (844 / 667 en chưa chạy sau lần sửa cuối).
  Hai sửa nhỏ SAU lần chạy đó chưa chạy lại: nhãn cảnh tránh nút ≡ … của thế giới; test tay cầm bản đồ quay về chặng đang chơi trước khi
  xuống nút VÀO (chặng khoá thì VÀO tắt — đúng luật, test cũ hiểu nhầm là lỗi).
- Còn lại ở 667×375 (44) / 844×390 (9): thẻ hướng dẫn bước "Thế giới mở 1/6" vẫn đè hotbar (màn quá chật, không còn chỗ trống),
  cảnh báo B1 ngang đè thanh thế giới mở / hotbar, hàng bánh xe chọn loại đè cụm thao tác ở 667, chip hộp kính lệch 15 px khỏi đáy,
  thẻ công trình B4 (bến dỡ / đèn khối) sát cụm thao tác / bộ đếm, thẻ "Công cụ mới" B4 (7 công cụ) đè cụm thao tác.
- Điện thoại thật (tai thỏ thật, cuộn quán tính), tay cầm thật, âm thanh (headless không nghe), `npm run test:e2e`.

## UI lượt 4 — điện thoại NGANG là bố cục riêng (01/12/2026)

Người dùng: "để ý kỹ UI/UX trên mobile màn ngang, ngay khi vô màn factorio đã thấy scroll chọn 1 trong 4 đáp án rồi, rất xấu không
giống UI game". Phạm vi: `components/world/factory/ui/*`, `FactoryUi.tsx`, CSS, `scripts/ui-overflow-audit.mjs`, thêm một chỗ nhỏ ở
`sandbox/B1Hud.tsx` (dải cảnh báo dùng khe). Không đụng sim / levels / cảnh 3D / farm / GLB.

### Nguyên tắc bố cục ngang (375–390 px cao)
- Mép trái = thẻ màn + dòng mục tiêu + **khe thông tin**; mép phải = nút hệ thống + bộ đếm + thanh thế giới mở + cụm thao tác; đáy giữa =
  hotbar. Giữa màn để trống cho cảnh.
- **Một lớp thông tin chính mỗi lúc** (`ui/Lane.tsx`, logic thuần `ui/laneLogic.ts`): thẻ công trình > cảnh báo B1 > công cụ mới > hướng
  dẫn dùng chung MỘT khe ở cột trái (dưới dòng mục tiêu / băng rôn danh hiệu, trên hotbar, đo theo khung thật → `--lane-t/-h/-w`). Lớp
  chờ thành tab 44 px (biểu tượng + chấm màu) cạnh trái hotbar — bấm tab = đưa lớp đó lên khe; lớp mới xin chỗ thì bỏ ghim. Khe quá thấp
  (< 96 px) → tắt, các lớp hiện như cũ. Khe nhường khi thẻ dự đoán / Bài Sâu / kết quả / bản đồ chọn màn / bánh xe đang mở.
- Máy tính / điện thoại dọc: khe tắt, giữ bố cục lượt 3.

### Đã làm
1. **Khe thông tin** (`Lane.tsx`: `useLaneSlot` / `useLaneHost` / `LaneTabs`): vào bằng trượt từ trái (token `--ui-dur-3`), tab bật lần
   lượt, giảm chuyển động = tức thời. Toast dời sang phải khe khi khe có thẻ. Thẻ trong khe có `data-label-avoid` (nhãn cảnh nhường).
2. **Thẻ hướng dẫn** trong khe: "Bỏ qua" lên góc trên phải (trước: một hàng 44 px riêng → nửa dưới thẻ rỗng), không mũi nhọn, vòng sáng vẫn
   chỉ đích; khe nhường tấm lớn thì tắt cả vòng. Đợi băng rôn chương của thế giới tắt.
3. **Cảnh báo B1** trong khe: MỘT thẻ (gấp nhất trước) — đầu thẻ "⚠ CẢNH BÁO · 0:30 · 1/3 ▸ · ✕", thân là câu cảnh báo (trước: 3 dải chồng
   lên thanh thế giới mở + hotbar).
4. **Thẻ "Công cụ mới"** trong khe: lưới 3 ô (biểu tượng trên, tên dưới) + chip "+N" cạnh nút đóng (bản máy tính cũng có "+N" — trước 7
   công cụ chỉ thấy 3, không báo còn).
5. **Thẻ công trình** trong khe: KHÔNG cuộn (trước `overflow-y: auto`); mô tả 3 dòng, có dấu ▾ khi bị rút → chạm mở đủ (dòng phụ ẩn tạm);
   Xoay / Gỡ thành 2 nút biểu tượng 44 px trên đầu thẻ cạnh nút đóng; chip cấu hình một hàng. Máy tính: thẻ nổi cạnh vật không chui xuống
   cụm thao tác (nâng lên / dời trái).
6. **Thẻ dự đoán ngang**: cao theo nội dung (trước luôn 218 px, nửa dưới trống, đáp án lơ lửng); đề trái co chữ trong giới hạn riêng, đáp
   án phải, "Xem đề đầy đủ" dưới đáp án; nhãn phụ chỉ "MÀN 01" (trước "MÀN 08 · TRƯỚC …" bị rút). Thẻ đợi băng rôn chương "Bến Bình Lưu"
   tắt mới trượt vào (trước: hai tấm lớn chồng nhau ngay khi vào màn, "Chạm để bỏ qua" đè đầu thẻ); trong lúc băng rôn hiện, dòng mục
   tiêu + nhãn cảnh mờ đi nhường nó.
7. **Bánh xe chọn loại** (điện thoại): hàng ô kẹp giữa mép an toàn trái và cụm thao tác (`wheelRows`, có test; trước ô "Kho" đè cụm thao
   tác 54 px ở 667).
8. **Thanh thế giới mở** ở cột phải: chỉ biểu tượng 44 px (trước 5 nút có chữ trải gần hết giữa màn ở 667). Nút CHẤM / ĐO: bỏ giãn chữ
   (trước "MEASU…"). Hộp kính trừ chiều cao bộ đếm (trước đáy tràn khỏi màn 15 px ở 844).
9. **Bản đồ chọn màn + tay cầm**: nút VÀO của chặng khoá dùng `aria-disabled` thay `disabled` — trông tắt nhưng tay cầm tới được, bấm thì
   rung chặng + báo lý do (trước: chặng khoá ở hàng dưới làm D↓ kẹt, script báo "tới VÀO=false" ở cả 2 khổ ngang).
10. **Script dò**: trạng thái `lane-q` (cảnh báo + hướng dẫn + thẻ công trình cùng lúc) và `lane-pin` (bấm tab Cảnh báo); mọi trạng thái
    đợi băng rôn chương tắt (trước trạng thái `drag` bị bỏ qua ở 844, `l1` chụp phải băng rôn).

### Trước → sau (script dò, trạng thái: trước 49, sau 51)
| Khổ · ngôn ngữ | Tràn trước → sau | Chồng / cắt / notch trước → sau |
|---|---|---|
| 667 × 375 · vi | 1 → 0 | 57 → 0 |
| 667 × 375 · en | 1 → 0 | 60 → 0 |
| 844 × 390 · vi | 4 → 0 | 3 → 0 |
| 844 × 390 · en | 4 → 0 | 22 → 0 |
| 390 × 844 · vi + en | — → 0 | (giữa chừng 19) → 0 |
| 1366 × 768 · vi + en | — → 0 | — → 0 |
| 1920 × 1080 · vi + en | — → 0 | — → 0 |
"Trước" = lần chạy đầu lượt này (cùng script, cùng 49 trạng thái). "Tràn" trước gồm 1 lỗi tay cầm (`pad-picker` "tới VÀO=false") + hộp kính
844 tràn đáy 15 px / lấn thanh home. Số 44 / 9 trong ghi chú lượt 3 khác số đo ở đây vì lần đó chưa gộp đủ trạng thái B4. Dọc 390: sau khi
có khe ngang, lần chạy giữa chừng thấy 19 chồng (thẻ "Công cụ mới" / cảnh báo đè thẻ công trình, lưới điện trống bản en đè dòng mục tiêu —
phần lớn có từ trước) → sửa bằng chế độ xếp hàng cho dọc. Còn lại "có chủ ý": dòng mục tiêu thu gọn (clamp), mô tả thẻ công trình rút 3
dòng (clamp, chạm mở), thân Trạm / bảng / hộp kính cuộn có thanh cuộn (`scroll-ok`). Không dùng `data-overlay-ok` mới.

### Ảnh (`shots/ui4-before-*` → `ui4-after-*`, tự xem từng ảnh)
- Vào màn 1 (667): `ui4-before-vi-667x375-l1` (băng rôn chương + thẻ dự đoán 218 px chồng nhau) → `ui4-after-vi-667x375-l1` (thẻ gọn
  theo nội dung, vào sau băng rôn). Đề dài: `ui4-before-vi-844x390-l8` → `ui4-after-vi-844x390-l8`.
- Thế giới mở: `ui4-before-vi-844x390-world` / `ui4-before-en-667x375-world` → `ui4-after-vi-844x390-world`, `ui4-after-en-667x375-world`;
  B1: `ui4-before-vi-667x375-b1` → `ui4-after-vi-667x375-b1`; khe + tab: `ui4-after-vi-667x375-lane-q`, `-lane-pin`,
  `ui4-after-en-844x390-lane-pin`.
- Bánh xe: `ui4-before-vi-667x375-wheel` → `ui4-after-vi-667x375-wheel`. B4: `ui4-before-vi-667x375-dock` / `-signal` →
  `ui4-after-vi-667x375-dock` / `-signal` / `-unlock4`, `ui4-after-vi-844x390-dock`. Danh hiệu: `ui4-after-vi-667x375-milestone`.
- Hộp kính: `ui4-before-vi-844x390-glass` → `ui4-after-vi-844x390-glass`. Nút MEASURE (biểu tượng trên chữ): `ui4-after-en-667x375-drag`.
  Dọc: `ui4-after-vi-390x844-dock`.

Tự chấm (như người chơi): ngang giờ đọc ra hai cột rõ ràng, giữa màn thoáng; thẻ trong khe cùng một kiểu (than chì, vạch nhấn màu theo
loại), không còn hộp trôi giữa cảnh. Chưa ưng: tab chờ chỉ có biểu tượng (cần học một lần), ô bánh xe chọn loại vẫn to so với hotbar ở 667,
thẻ "Công cụ mới" chiếm gần hết khe ở 667 (ô 64 px), khi khe có thẻ thì toast ở 667 chỉ rộng ~170 px (xuống 2–3 dòng).

### Kiểm
- tsc 0; eslint sạch các file sửa (script dò bị eslint bỏ qua theo cấu hình); `tests/world/factory*.test.ts` 333 / 333 (có
  `factoryUi4.test.ts` 6 test mới: ưu tiên / ghim / đếm tham chiếu của khe, hình học khe 667 / 844, hàng bánh xe kẹp trong [lo, hi]).
- Script dò (Chrome headless, cổng 9595 / 9596): ngang 667 + 844 × vi + en lần cuối đủ 51 trạng thái; 390 × 844 vi + en; 1366 / 1920 vi + en.

### Chưa kiểm / còn mở
- Lần chạy 1366 / 1920 bị ngắt 3 trạng thái cuối (en 1920 `term-map/board/b1`) vì giới hạn thời gian giữ khoá → chạy bù riêng 3 trạng
  thái đó: 0 lỗi. Sau sửa "thẻ nổi né cụm thao tác" chỉ chạy lại 1366 en các trạng thái thẻ công trình (barge / info / dock / signal) + dọc.
- Sửa cuối (nút CHẤM / ĐO xếp biểu tượng trên chữ) chỉ chạy lại 667 / 844 en `l1 / res1 / build / drag / glass` (+ vi 667) — 0 lỗi; ảnh
  ngang khác trong `ui4-after-*` chụp trước sửa này (nút còn một hàng).
- Băng rôn chương (`components/world/ui/AreaTitle.tsx`) không sửa (ngoài phạm vi) — chỉ cho dòng mục tiêu / nhãn cảnh mờ đi và thẻ dự
  đoán đợi nó tắt.
- Điện thoại thật (tai thỏ thật, chạm thật lên tab chờ), tay cầm thật trên tab chờ / khe, âm thanh, `npm run test:e2e`.

## UI lượt 5 + bến có nhịp + vách đá Thuỷ Lộ (01/12/2026)

Người dùng: "tiếp tục làm tiếp plan … factorio lên đỉnh cao … nhiều chỗ UI/UX có chữ tràn viền … để ý kỹ UI/UX trên mobile màn ngang".
Server 99 tắt: không deploy / push / CDN. Phạm vi: `components/world/factory/ui/*` + `FactoryUi.tsx` (import CSS), `FactoryWater.tsx`,
`factoryBargeRig.ts`, `dressPlan.ts` / `FactoryDress.tsx` / `FactoryScene.tsx` (một chỗ: bảng màu đá) / `factoryLook.ts` / `overlays/terrainMesh.ts`,
`scripts/factory-water.py`, `scripts/ui-overflow-audit.mjs`. Không sửa lõi (`lib/world/factory/*`), fixture vàng, farm.

### Việc 1 — các điểm lượt 4 tự chấm "chưa ưng"
| Điểm | Trước | Sau |
|---|---|---|
| Tab chờ chỉ có biểu tượng | người chơi phải đoán | nhãn ngắn ("Cảnh báo", "Hướng dẫn", "Công cụ", "Công trình" / en) khi đủ chỗ cạnh hotbar (844); LẦN ĐẦU gặp một loại tab trên máy: tab hiện CÓ NHÃN ở hàng cuối khe 4,5 s, viền nháy 2 nhịp, rồi trượt về cạnh hotbar (`laneTabsPlan`, `laneHintIds`, lưu `world.factory.laneSeen.v1`); 667: về chỉ biểu tượng (2 × 44 vừa, nhãn không vừa) |
| Ô bánh xe chọn loại to (667) | 54 px, icon trên chữ, chữ **14 px** | 44 px một hàng (icon trái + chữ 12 px); hàng cách nhau theo cao đo thật |
| Thẻ "Công cụ mới" gần hết khe (667) | 135 px, ô 82 px, chữ 14 px; khi khe chừa hàng tab thì đáy thẻ BỊ CẮT | 97 px (ô 61 px, chữ 11,5 px), nút đóng thành cột phải, "+N" trên dòng nhãn |
| Toast khi khe có thẻ (667) | ~170 px giữa khe và cụm thao tác, 3 dòng | thế CHỖ dòng mục tiêu ở dải trên (như băng rôn danh hiệu) — 1 dòng ~440 px; khe có thẻ → 1 toast mới nhất, khe trống → 2; tấm lớn / băng rôn đang mở → giữ chỗ cũ |
| (mới thấy) thế giới mở ngang, đang cầm công cụ | hàng chip "Hướng" của dòng mục tiêu đè thanh thế giới mở 17 px (khi bộ đếm chưa hiện) | dòng mục tiêu + toast chừa bề ngang thanh (đo `--fc-trw`) |
| (mới thấy) "Bỏ qua" của thẻ hướng dẫn trong khe | 14 px, nặng hơn tiêu đề | 11,5 px |

**Nguyên nhân gốc chữ to**: preflight Tailwind (`button { font-size: 100%; line-height: inherit }`) thắng mọi `font-size` KHÔNG `!important`
đặt trên `<button>` → ô bánh xe, ô "Công cụ mới", "Bỏ qua" đều lấy 14 px của `.w-fc` (lượt 2–4 tưởng đã đặt 10,5–11,5 px). Đã thêm
`!important` cho các nút trong khe / bánh xe ngang; CÒN các nút khác cùng lỗi trên máy tính (ô bánh xe máy tính, CHẤM / ĐO) — trông vẫn ổn, chưa đổi.

Script dò: trạng thái mới `lane-toast` (khe có thẻ + 2 toast dài).

### Việc 2 — chọn gì và vì sao
Bốn mục để ngỏ của PLAN: chơi thử mù, đo GPU nhiều sà lan, vách đá màn 23, "seed kín" Bài Sâu màn 24.
1. **"Seed kín" màn 24 — đã THỬ trên lõi thật rồi KHÔNG làm** (thử tạm, không commit): sinh "mùa" cho hai mỏ bằng lịch nguồn xung (nguồn
   p2 = lịch, có sẵn trong lõi — không đổi luật): khe 20 / 40 s, hệ số theo cặp cân bằng (0, 2) / (0,5, 1,5) / (1, 1), 6 seed. Kết quả (kiện/phút
   · món mất ở mỏ), khe 20 s gắt: `loop2` 60 / 60 / 60 / 60,5 / 57 / 62,5 / 62,5 · 0 mất; `shuttles` 51 / 51 / 49,5 / 51,5 / 46,8 / 53,5 / 52,3 · 31–47
   mất; `loop1` như `shuttles`; đổi luật rời bến (đầy / 3 / 5 / 10 s) chênh ≤ ±3. **Xếp hạng bố cục không đổi theo seed**, chênh giữa seed
   (±4) đến từ lượng cung trong cửa sổ 4 phút chứ không từ thiết kế → không có khoảnh khắc "à ra thế" kiểu "học thuộc seed công khai". Cần biến
   ẩn tác động lên thiết kế (sà lan hỏng, đóng luồng theo bão) = luật mới → đợt sau.
2. **Chọn: "bến có nhịp" (juice + art) + vách đá** — vì chơi thử thấy lỗi hình thật ở CẢ BA màn sà lan: sàn bến phủ kín ô nên **sà lan đậu
   bến bị sàn che mất** (chỉ thấy kiện lòi lên), kiện "nhảy" lên khoang không có chuyển động, rời bến không có phản hồi. Khoảnh khắc "à ra thế"
   của màn 22 (chờ đầy hay chạy theo giờ) giờ NHÌN thấy được: kiện bay lên từng kiện, rời bến hiện "+N" — rời theo giờ "+3 / +8", chờ đầy "+12".
3. Đo GPU nhiều sà lan (bên dưới). 4. Chơi thử mù: CHƯA (không có người chơi / agent rảnh — giới hạn 3 agent).

### Đã làm (Việc 2)
- **Bến cập mạn** (`scripts/factory-water.py` → `factory_water.glb`, Blender NỀN `blender -b`): cầu tàu thép lưới dọc mép bờ (+X), khoang
  nước trống x ∈ [−0,47; 0,2], lốp chắn va, trụ neo ngoài khoang, cần cẩu vươn ra trên khoang. Renderer: sà lan đậu quay NGANG cầu tàu
  (chọn hướng vuông góc gần mũi nhất, không quay đầu) + dạt vào tâm khoang, vào / rời êm (`berthYaw`, `berthOffset`). Hình dự phòng cùng dáng.
- **Kiện bay** bờ ↔ khoang theo cung (đỉnh +0,42, nén khi chạm), lệch nhịp khi khung nhảy nhiều kiện; kiện đang bay tới chưa vẽ trên khoang
  (`bargeEvents`, `crateArc`). **"+N" vàng** khi rời bến có hàng; **cập bến**: vòng nước + 5 giọt bắn. Bể hạt / số riêng, chỉ vẽ khi có
  (+0–3 lệnh vẽ). Tua nhanh / giảm chuyển động: không bay, không hạt (kiện hiện thẳng như trước).
- **Vách đá Vịnh Thuỷ Lộ** (màn 22–24, `cliffRocks(spec)`): ô đá dùng cột basalt lục giác CAO (lõi khối nhô 0,6–1,3 ô, mép giáp eo thấp để
  không che sà lan), đỉnh basalt (mã mặt mới `SPEC.CLIFF`: không dải LED, không vạch "cấm xây"), vách màu basalt Bậc Đá, không kiện / cọc
  trên khối. Trước: kè gốm kem lát tấm + kiện + vạch chéo vàng → đọc như bệ đất.
- **Xuất water**: lượng tử hoá meshopt làm lộ lại 46 cặp mặt đồng phẳng cùng chiều (đèn khối / xích LOD1, kiện) dù đã gỡ trước khi nén →
  thêm lượt `glb-zfight-fix` sau meshopt rồi nén lại (giữ nguyên các bước cũ). `factoryZfight.test` đạt.

### Số đo
DOM thật (Chrome headless, 667×375, tai thỏ giả 47 px): thẻ "Công cụ mới" 7 công cụ cao 135 → 97 px, ô 82 → 61 px, chữ 14 → 11,5 px;
ô bánh xe 54 → 44 px.

GPU (Chrome headless, Iris Xe, bậc vừa, `__perf` 3 s, màn 24) — FPS · GPU ms trung vị (p95) · lệnh vẽ · tam giác:
| Cảnh | 1366×768 | 844×390 DPR 2 |
|---|---|---|
| 3 sà lan (lời giải `loop2`, Worker) | 53,6 · 10,9 (13,7) · 87 · 85 k | — |
| 3 sà lan (luồng chính `?factoryMain=1`) | 49,2 · 12,4 (13,1) · 87 · 85 k | — |
| 15 sà lan (nới giới hạn trong trang, luồng chính) | 50,1 · 12,5 (13,3) · 87 · 100 k | 55,5 · 5,2 (12,7) · 87 · 100 k |
Số lệnh vẽ không đổi theo số sà lan (instancing); +12 sà lan ≈ +15 k tam giác, GPU trong dải nhiễu (máy có agent khác). Tick lõi không đo riêng.

### Dò tràn (script dò, đủ trạng thái 52)
Lần chạy đầu lượt này (667 vi, 7 trạng thái khe): 0 tràn / 1 chồng (`wheel`: dòng mục tiêu đè thanh thế giới mở 17 px). Lần cuối, SAU
mọi sửa, đủ trạng thái của script (51 dòng kết quả mỗi khổ × ngôn ngữ, gồm `lane-toast` mới):

| Khổ | vi: tràn · chồng/cắt/notch · có chủ ý | en |
|---|---|---|
| 667 × 375 | 0 · 0 · 44 | 0 · 0 · 50 |
| 844 × 390 | 0 · 0 · 44 | 0 · 0 · 50 |
| 390 × 844 | 0 · 0 · 39 | 0 · 0 · 47 |
| 1366 × 768 | 0 · 0 · 5 | 0 · 0 · 5 |
| 1920 × 1080 | 0 · 0 · 5 | 0 · 0 · 5 |

Giữa chừng 390 × 844 vi bắt được 1 lỗi mới nhờ trạng thái `lane-toast`: toast "Đang chấm…" đè thẻ "Công cụ mới" 52 px ở điện thoại dọc →
toast lên dưới cụm trên khi thẻ đó mở (như thẻ dự đoán); chạy lại đủ 390 vi + en: 0 / 0. "Có chủ ý" = dòng mục tiêu rút gọn (clamp), mô tả
thẻ công trình 3 dòng (chạm mở), thân Trạm / bảng / hộp kính cuộn có thanh cuộn.

### Ảnh
- `shots/ui5-after-{vi,en}-{667x375,844x390}-*` (19 trạng thái ngang mỗi khổ: l1, l8, res1, drag, build, glass, unlock, milestone, toasts,
  lane-toast, dock, signal, unlock4, barge, world, wheel, b1, lane-q, lane-pin) — chụp lại SAU sửa nút CHẤM / ĐO lượt 4 và sau lượt này.
- `shots/l5-dock-load-seq.jpg` (6 khung lúc bốc: sà lan đậu ngang cầu tàu, kiện bay, vòng nước khi cập), `l5-dock-load.jpg`,
  `l5-dock-depart.jpg` ("+8" khi rời bến theo giờ 3 s), `l5-dock-unload.jpg` (dỡ vào chợ), `l5-cliff-23-desk.jpg` / `l5-cliff-23-close.jpg` /
  `l5-cliff-23-844.jpg` (trước: `b4-23-jam.jpg`), `l5-perf-15-barges.jpg`. KHÔNG có ảnh "trước" của sà lan bị sàn bến che (ảnh lần chạy
  đầu bị ghi đè) — thấy lại được bằng `factory_water.glb` cũ.

### Test — `tests/world/factoryUi5.test.ts` (6)
Tab chờ (667 chỉ biểu tượng, 844 có nhãn, gợi ý → khe có nhãn, chỉ gợi ý tab chưa gặp); cung bay; sự kiện bốc / dỡ / rời bến / cập bến từ
khung Worker THẬT của lõi màn 22 (≥ 24 kiện bốc, ≥ 12 dỡ, mỗi khung đổi đúng 1 kiện); khung thưa nhảy nhiều kiện; bến cập mạn (4 hướng: ngang
cầu tàu, dời ra phía biển, quay ≤ 90°); vách đá màn 23 (cột chỉ trên ô đá, trung vị nhô ≥ 0,45, cao nhất ≥ 0,9, mép eo thấp hơn lõi, không đạo
cụ; màn khác không bật). Cả bộ `tests/world/factory*` + `hubFactoryGate`: 350 / 350 (lần đầu 349 / 350: `factoryZfight` bắt 46 cặp mặt đồng phẳng của GLB water mới → sửa pipeline, chạy lại đạt); tsc 0; eslint sạch các file sửa. Lõi không đổi →
không cần `gen-realtime --check`.

### Asset mới (tải CDN + dấu `lib/world/assetVersions.json` trước khi push)
`factory/factory_water.glb` (122 → 127,6 KB; bến cập mạn). Chưa có trên CDN → production vẫn dùng bến cũ (sàn kín) — renderer vẫn cho sà
lan đậu ngang + dạt 0,13 ô, nên với GLB cũ sà lan vẫn bị sàn che một phần cho tới khi tải bản mới.
**Dựng lại**: `blender -b --factory-startup -P scripts/factory-water.py -- --root <repo> --export --meshopt` (≈ 5 s laptop).

### Chưa kiểm / còn mở
- Chơi thử mù (lớp 10 / SV) cho màn 22–24 + khe ngang; điện thoại thật (tai thỏ, chạm lên tab chờ), tay cầm thật trên tab, âm thanh,
  `npm run test:e2e`.
- Nút khác vẫn dính lỗi preflight cỡ chữ (máy tính: ô bánh xe 14 px, CHẤM / ĐO) — không tràn, chưa đổi.
- Gợi ý nhãn khi có 3 tab chờ cùng lúc: hàng cuối khe 280 px không đủ → chỉ biểu tượng (+ `title`).
- Vách đá: vách đứng vẫn thẳng (khối), chưa có bọt sóng vỗ chân vách / chim; chưa xem ở bậc cao.
- "Seed kín" màn 24: cần biến ẩn ảnh hưởng thiết kế (sà lan hỏng / đóng luồng) — luật mới, đợt sau.

## B5 — Trạm Kinh Tuyến, bài 25–27 (01/12/2026) · mở đầu Giai đoạn 3

Người dùng: "tiếp tục hoàn thiện nhà máy" (trước đó: "factorio của ta còn đơn sơ, chưa thú vị … lên đỉnh cao theo đúng kế hoạch").
Phạm vi: vùng mới của RESEARCH_CODEX §3 "Trạm Kinh Tuyến" (cửa sổ vận chuyển, dung lượng tải, mạng có dự phòng) + giai đoạn 3 "Endgame liên
vùng" (thử thách Pareto, lịch vận tải). Code mới: `lib/world/factory/{rs5,levels5}.ts`, `components/world/factory/{FactoryOrbit.tsx,
factoryOrbitRig.ts}`, `scripts/factory-orbit.py`; test mới `tests/world/factory{Rs5,Levels5,Orbit}.test.ts`.

### Bộ luật 5 (`rs5` — cờ trên bộ luật 2; bộ luật 1 / 2 / 3 / 4 + fixture vàng KHÔNG đổi)
- `SimOptions.rs5` / `LevelSpec.rs5` (`true` hoặc `{ faults, cool }`) → `sim.x5` (rs5.ts). Không cờ: loại 22–23 → `ruleset`. Pha rs5 chạy
  CUỐI tick (sau rs3, rs4): khoang tới hạn đáp → bệ đón xuất (≤ 1 kiện / tick qua `sim.offer`) → cửa sổ phóng (id tăng).
- **CỬA PHÓNG 22** (đất; dir = hướng phóng; p0 = cỡ, p1 = pha giây): phễu = một khoang (nhận từ sau / hai bên qua `offer`, như kho);
  cửa sổ theo lịch TUYỆT ĐỐI t ≡ pha (mod chu kỳ) — thường 6 kiện / 6 s = 60 / phút, tầm 10 ô, C 12; lớn 15 kiện / 10 s = 90 / phút, tầm 16 ô,
  C 26. Ngắm bệ đón ĐẦU TIÊN trên đường bay (cách 2…tầm ô, bay qua mọi thứ). Khoang bay 2 s.
- **BỆ ĐÓN 23** (đất; xuất ra phía trước như kho; C 8): chứa 24 (gồm khoang đang bay tới — phóng chỉ lượng còn chỗ); cần 1 s DỌN SÀN: khoang
  đáp cách khoang khác < 1 s thì cửa sau HOÃN (mất trọn lượt — dung lượng không bù lại được).
- **Bão từ** (`rs5.faults` của màn = vùng ô + [from, to) tick): khoang có đường bay cắt vùng đang bão thì hoãn. Bão nằm trong băm + ảnh chụp.
- Lý do bỏ lỡ cửa sổ (`MISS`: rỗng / chưa ngắm / tranh sàn / bão / bệ đầy) đếm theo cửa → thẻ công trình + chấm (`probe` = số lần tranh).
- Băm + ảnh chụp mang phễu, hàng đợi bệ đón, khoang đang bay (tick xuất phát từng kiện cho P95), số liệu từng cửa, tuỳ chọn bão. Hàng trong
  phễu / bệ / khoang tính trong `itemsInside` → bảo toàn kiểm được. Gỡ bệ khi có khoang đang bay tới → hàng mất (`lost`) đúng số.
- Khung Worker `launch` (Float32Array: [số cửa, số khoang, số vùng bão, …mỗi cửa 11 số, …mỗi khoang 7 số, …mỗi vùng bão đang / sắp (≤ 5 s)
  hoạt động 4 số]); số liệu `stats.rs5`. `realtime/factory.mjs` sinh lại (gói thêm `rs5`, `levels5`).
- Kịch bản chấm theo bản đồ riêng: `Scenario.mod` (B5) — ca kịch bản chạy trên bản đồ khác (seed bão kín) mà không đổi bố cục.

### Bảng màn 25–27 (đảo mới "Trạm Kinh Tuyến · cửa phóng"; số đo chạy lạnh trên lõi thật, có test)
| # | Màn | Khoảnh khắc "à ra thế" (dự đoán = bàn thử trên lõi) | Lời giải tham chiếu (kiện/phút · vật tư C; chạy lạnh, có test) | ★1 / ★2 / ★3 biến thể | Bài Sâu |
|---|---|---|---|---|---|
| 25 | **Rẻ Hay Nhiều?** (Pareto) | cửa lớn chở gấp 2,5 lần mỗi lượt nhưng chỉ giao **1,5 lần** (thông lượng = N ÷ P); không có thiết kế "tốt nhất", chỉ có thiết kế **không bị trội** | 1 cửa thường 60 · C 33; 1 cửa lớn 90 · C 47; 2 cửa thường hai hàng 120 · C 76; cửa lớn + cửa thường 120 · C 90 (**bị trội** bởi "2 cửa thường") | ≥ 58 / không lời giải mẫu nào trội hơn (thẻ kết quả nêu tên lời giải trội) / bãi 180: 60 · 90 · 120 · 150 | bãi 150: ≥ 140 với C ≤ 100 (chỉ cửa lớn + cửa thường: 142 · C 90; hai cửa lớn C 104 quá giá, hai cửa thường 120) |
| 26 | **Hai Nhịp Phóng** (BCNN / ƯCLN) | hai cửa 6 s và 10 s chung một bệ đón, cùng pha 0: tranh chỗ đáp **mỗi 30 s = BCNN(6, 10)**; độ lệch pha LẺ thì **không bao giờ** (trùng ⇔ độ lệch chia hết cho ƯCLN = 2) | mỗi cửa một bệ 150 · C 66 (★2 ✗: hai bệ); chung bệ lệch 1 s 150 · C 56 · 0 lần tranh; hai cửa lớn lệch 5 s 150 · C 70 | ≥ 130 / ≥ 148 + 0 lần tranh + MỘT bệ đón / bệ cần 2 s dọn sàn: 108 · 150 · 150 (khoảng cách gần nhất chỉ 0 hoặc 1 s) | chu kỳ 6 và 9, dọn sàn 1 s: mấy độ lệch 0–8 không bao giờ tranh? (6 — kiểm bằng `clashFreeGaps`) + dựng ≥ 148, 0 tranh, 1 bệ |
| 27 | **Bão Từ Không Báo Trước** (seed kín, n − 1) | bố cục rẻ nhất né đúng cơn bão đã thấy đạt bản đồ công khai nhưng chỉ **4/6 seed kín**; hai tuyến chung hành lang vẫn rớt (hỏng chung); tuyến nhỏ 60 không phải dự phòng cho 88 | 1 cửa lớn Nam: công khai 90 · seed kín 4/6, phút tệ nhất 28 · C 54; mỗi mỏ một cửa lớn Bắc + Nam: 105 · 6/6, 105 · C 107; cửa lớn Nam + chuỗi trung chuyển nhỏ Bắc: 102 · 5/6, 83 · C 113; hai cửa lớn chung hành lang Giữa: 180 · 4/6, 59 · C 107 | công khai ≥ 88 mọi phút / cả 6 seed kín ≥ 88 / Bắc + Nam cùng bão 70 s: chỉ bố cục chung hành lang Giữa còn đủ (đáp án "trụ / rớt") | xác suất hai tuyến khác hành lang cùng hỏng (10 % × 10 % = 1 %) + mạng đạt 6/6 seed kín với C ≤ 120 |

Mọi màn: trạng thái đầu không đạt; chữ hai thứ tiếng (Codex chuốt tiếng Việt, Claude kiểm diff — giữ nguyên `${…}`); `formula` song ngữ
`{ vi, en }`; kiểm bố cục chặn công cụ ngoài màn / pha ngoài chu kỳ / cửa phóng có p2 / lệnh khoá; ngủ = không ngủ trên lời giải. Thứ tự mở
màn: 25 → 26 → 27 nối sau 24 (`ORDER`); bộ chọn màn thêm đảo "Trạm Kinh Tuyến · cửa phóng" (`kinhphong`, khác `kinhtuyen` của màn 20–21).

### Màn 27 — "seed kín" (khoản PLAN còn nợ từ màn 24) và bài học từ lần thử thất bại
- Lần thử màn 24 thất bại vì biến ẩn (mùa cung theo seed) chỉ đổi LƯỢNG cung, không đổi XẾP HẠNG thiết kế. Ở đây biến ẩn là CHỖ hỏng (hành
  lang nào bão, lúc nào, bao lâu) → tác động trực tiếp lên tô-pô: bố cục rẻ nhất trên seed công khai ("south", C 54) đạt ★1 nhưng chỉ 4/6 seed
  kín; dự phòng n − 1 ("twobig", C 107) 6/6. Test khẳng định xếp hạng ĐẢO giữa seed công khai và seed kín.
- Seed kín: 6 cơn bão sinh tất định (mulberry32) từ hạt giống của bộ chấm, mỗi hành lang đúng hai lần, 40–60 s, nằm trọn trong cửa sổ đo.
  Người chơi chỉ thấy "k/6 seed đạt · phút tệ nhất", không thấy hành lang / thời điểm. (Hạt giống nằm trong mã nguồn — "kín" với người chơi,
  không kín với người đọc mã; máy chủ có thể đổi hạt giống mà không đổi luật.)
- Thử nghiệm trên lõi thật trước khi chốt: phiên bản đầu (một mỏ + bộ chia luân phiên tách 2–3 hành lang) KHÔNG cho thấy n − 1 rõ: bộ chia
  vẫn đổ nửa dòng vào nhánh đang bão tới khi nhánh đầy (~50 kiện ≈ 68 s với băng 9 ô) → hai cửa lớn chỉ còn 60–73 / phút ở phút bão, ba chuỗi
  nhỏ cũng rớt ngay bản đồ công khai (66). Đổi sang HAI MỎ độc lập (dự phòng không qua bộ chia) → n − 1 sạch: tuyến còn lại gánh trọn.
  Hiện tượng "nhánh tắc nuốt hàng" ghi lại cho một bài sau (vị trí bộ chia, kho đệm chết).

### Hiển thị (`FactoryOrbit.tsx`, chỉ dựng khi bản đồ có bộ luật 5; ~9 lệnh vẽ instancing)
- Mẫu Blender `factory_orbit.glb` (`scripts/factory-orbit.py`, bộ dựng của factory-models.py, chạy NỀN `blender -b` — KHÔNG Blender MCP):
  orbitLauncher (bệ tối + phễu kem + ray dốc ba vòng cuộn từ phát sáng), orbitLauncherBig (ray dài, năm vòng, hai tủ tụ điện), orbitCatch
  (sàn tròn vòng đồng tâm, chữ V hướng xuất, bốn cột đèn), orbitCapsule (thân thoi, vạch ngọc, cánh tím) + LOD1; 3 845 tam giác. Pipeline xuất
  như factory-water.py: `glb-zfight-fix` → meshopt → gỡ lần hai → nén lại (0 cặp mặt đồng phẳng; `factoryZfight.test` thêm GLB này).
- Texture VẼ TAY `tex/orbit_plates.webp` (512², 13 KB; nguồn 1024² do Codex sinh, tileable, mép khớp 0 lệch — `blender-src/factory-orbit/`):
  tấm thép sơn kem mòn, đinh tán, vệt gỉ — phủ theo chiếu hộp (UV tính khi gộp lưới) nhân với bảng màu × AO trong màu đỉnh, toon chung.
- Vòng cuộn sáng dần theo độ đầy phễu, chớp trắng ngọc một lần khi phóng (< 0,45 s), cam ĐỨNG khi vừa bị hoãn (bão / tranh sàn), xám khi chưa
  ngắm bệ. Khoang bay theo cung parabol từ mặt bệ phóng tới mặt bệ đón (đỉnh 0,9 + 0,12 × quãng), chúc theo tiếp tuyến; vòng sóng trên bệ lúc
  sắp đáp; đèn bệ cam trong 1 s dọn sàn. Vùng bão: mặt sương tím có vân xoáy + viền, hiện trước 5 s (báo trước), chớp ≤ 1,5 lần / s; giảm
  chuyển động → không chớp, không xoáy.
- Gắn cảnh: chỉ một dòng `<FactoryOrbit />` trong FactoryScene (như FactoryWater của B4). Chưa có GLB / texture → hình dự phòng cùng dáng.

### Giao diện (tối thiểu — agent UI gộp)
- Nhóm hotbar "Cửa phóng / Launch" (cửa phóng, cửa phóng lớn, bệ đón); `toolMeta` (Rocket / Target), `toolNames`, tên giới hạn.
- Thẻ công trình: cửa phóng — "N kiện mỗi P s = …/phút · tầm · pha · phễu x/N · mở sau k s", nhãn trạng thái (Sẵn sàng / Chưa ngắm / Hoãn:
  bão / Hoãn: tranh sàn), số lần hoãn; nút pha −1 s / +1 s (C cũng đổi pha). Bệ đón: luật dọn sàn + số kiện đã đáp / lần tranh. Có bão → "Bão từ!".
- `ports.ts`: bóng ma nối cửa phóng (nhận từ sau / hai bên) và bệ đón (xuất trước).
- `scripts/ui-overflow-audit.mjs`: thêm trạng thái `l25 launch catch orbit l26 unlock5 l27 storm`.

### Test
- `factoryRs5` 8 (cờ luật / đất / pha, N ÷ P = 60 · 90, lịch tuyệt đối + bay 2 s, tầm, tranh sàn mỗi 30 s / lệch lẻ 0 / dọn sàn 2 s, bão theo
  vùng + thời gian, ngủ = không ngủ + ảnh chụp lúc có khoang bay + bão, bảo toàn + gỡ bệ khi khoang đang bay), `factoryLevels5` 10 (danh mục,
  id đảo không trùng, đầu không đạt, bàn thử = đáp án, lời giải đúng số đo + ★2 loại ≥ 1, biến thể phân biệt, bài Sâu đạt / trượt, Pareto,
  seed kín đảo xếp hạng, chặn lách, ngủ = không ngủ), `factoryOrbit` 4 (khung THẬT từ lõi, cung bay, màu vòng cuộn, chớp bão ≤ 3 / s).
- Cả bộ `tests/world/factory*` + `hubFactoryGate` (Node 24): 373 test — lần đầu 371 đạt; 2 trượt: hướng dẫn chưa có bài cho công cụ mới (thêm
  `t-launch`, rút chữ ≤ 110 ký tự) và thử tải bộ luật 2 (p95 nhiễu do máy có agent khác — chạy lại đạt; đường nóng rs2 không đổi). Sau sửa chạy
  lại các tệp bị ảnh hưởng (Tutorial, Perf, Levels5, Zfight, Orbit, Ui5): đạt. Sửa test cũ: `factoryLevels2` (độ dài ORDER), `factoryLevels4`
  (lát ORDER của màn 22–24). Fixture vàng rs1–rs4 giữ nguyên.
- tsc 0; eslint sạch các tệp sửa; `gen-realtime` sinh lại + `--check` khớp (gói thêm `rs5`, `levels5`; đổi tên hai trợ hàm trùng tên cấp cao
  nhất với levels4 vì bộ gộp không cho trùng).
- Dò tràn (`ui-overflow-audit`, vi + en × 1366×768 · 1920×1080 · 390×844 · 844×390 · 667×375 × 8 trạng thái B5): **0 tràn, 0 chồng / cắt /
  notch**. Lần đầu bắt được tên hotbar bị cắt ("Cửa phóng lớn" 24 px, "Cửa phóng" 4 px, "Launcher" 2 px) và nhãn "Sẵn sàng" xuống hai dòng ở
  điện thoại → đổi tên ngắn (Cửa nhỏ / Cửa lớn / Bệ đón · Launch / Big gate / Catch pad; tên đầy đủ trong thẻ), nhóm "Phóng"; chạy lại: hết.
  "Có chủ ý" còn lại = dòng mục tiêu rút gọn + mô tả thẻ 1 dòng ở khe ngang (chạm mở).

### Ảnh
`shots/b5-26-desk.jpg` (màn 26: cửa thường đảo tây, cửa lớn đảo bắc, bệ đón chung trên trạm) · `b5-26-mid.jpg` / `b5-26-close.jpg` (khoang đang
bay, vòng cuộn ngọc, bệ đón) · `b5-26-card-vi.jpg` (thẻ cửa phóng lớn + nút pha) · `b5-26-card-844-vi.jpg` (thẻ trong khe ngang, trước khi rút
tên) · `b5-27-storm-desk.jpg` (bão từ phủ hành lang Bắc, tuyến Nam vẫn bay) · `b5-audit-{vi,en}-*` (bộ dò tràn: thẻ cửa phóng ở 390×844,
844×390, 667×375 lúc bão…). Chrome headless GPU thật, bố cục dựng bằng lệnh `issue` của chính game.

### Asset mới (tải CDN + dấu `lib/world/assetVersions.json` trước khi push)
- `factory/factory_orbit.glb` (97 KB sau meshopt; 4 mẫu + LOD1).
- `factory/tex/orbit_plates.webp` (13 KB).
**Dựng lại**: `blender -b --factory-startup -P scripts/factory-orbit.py -- --root <repo> --export --meshopt` (≈ 30 s laptop).
Chưa có trên CDN → production dùng hình dự phòng (vẫn chơi được).

### Chưa kiểm / còn mở
- Chơi thử mù (lớp 7 cho màn 25–26, SV cho 27); chưa đặt cửa phóng bằng chuột / chạm thật (ảnh dựng bằng `issue`); chưa `npm run test:e2e`.
- Tay cầm, âm thanh (không thêm âm — phần của agent âm thanh), `__perf` GPU với nhiều khoang bay.
- Thẻ ở khe ngang (667 / 844) chỉ hiện mô tả 1 dòng; nút pha hiện khi mở thẻ (theo khuôn chung của agent UI) — chưa chơi thử xem có đủ rõ.
- Hạt giống "kín" nằm trong mã nguồn (kín với người chơi, không kín với người đọc mã); máy chủ realtime có thể đổi hạt giống — chưa làm.
- Hiện tượng "nhánh tắc nuốt hàng" của bộ chia luân phiên (đo ở trên) chưa thành bài; cửa phóng chưa có trong blueprint (`BP_KINDS`) / AOI co-op.
- Giữ khoá việc nặng 23 phút một lần (vượt mục tiêu 10 phút) vì phải dựng lại `.next` (worker PostCSS chạy nhầm Node 20).

## Sống động: ngày đêm + âm thanh + VFX (01/12/2026)

Người dùng: "tiếp tục hoàn thiện nhà máy" (+ "để ý kỹ UI/UX/Animation/Art/vfx game", "factorio của ta còn đơn sơ, chưa thú vị"). Mục tiêu:
nhà máy SỐNG ĐỘNG ở **góc xây mặc định** (toàn đảo, máy 25–40 px) — đúng chỗ các lượt A1c / Art lượt 2 tự chấm còn thiếu. Chỉ sửa
cảnh / ánh sáng / VFX / âm thanh trong `components/world/factory/*` + 2 hàng trong Cài đặt có sẵn (`components/world/ui/Settings.tsx`).
KHÔNG đổi `lib/world/factory/*`, levels, `FactoryUi.tsx`, CSS. Không thêm asset (thuyền dùng lại mẫu `fishBoat` có sẵn). Test mới
`tests/world/factoryLive.test.ts` (9).

### Đã làm
1. **Ngày – đêm nhẹ** (`factoryDay.ts` thuần + `FactoryDayNight.tsx`, 0 lệnh vẽ, 0 đèn thật mới):
   - chế độ (Cài đặt › Hiệu ứng, chỉ hiện ở nhà máy): **Chu kỳ** (mặc định — vào cảnh lúc 9:30; ngày 6–18 h chạy 60 s / giờ, đêm 30 s / giờ →
     trọn vòng 18 phút, đêm ≈ 1/3) · **Giờ thật** (đồng hồ máy) · **Tắt** (= ban ngày nguyên bản, từng byte như trước lượt này);
   - bảng màu sống = bảng ĐẢO → nắng vàng hoàng hôn → đêm trăng lam (nước / sương trộn từ màu đảo — hai đảo vẫn khác màu lúc đêm); trời có
     trăng + sao (lưới chiếu nổi, lấp lánh ≤ 0,15 Hz, giảm chuyển động → đứng), mây tối đi;
   - hướng sáng GIỮ phương vị nắng của đảo (bóng đổ cùng hướng đã dàn cảnh), chỉ hạ độ cao sáng sớm / chiều (bóng dài lúc hoàng hôn); đêm =
     trăng 52°, đổi hướng ở lúc sáng yếu nhất. Độ cao **lượng tử hoá 1,5°** → shadow map (cache A1) chỉ vẽ lại ≤ 60 lần / 18 phút (test);
   - **đèn ca đêm** bằng emissive + bloom có sẵn: đèn trạng thái / LED máy ×1,9, lá EMIT ×1,5, dải LED mép sân ×2,2, **cửa sổ kính sáng ấm**
     (nhận theo màu đỉnh kính `#8ECFC8` / `#24323D` của mẫu Blender — cabin cẩu, phòng đèn hải đăng, dải cửa sổ nhà xưởng; ô sáng / tắt theo
     hạt giống, không nhấp nháy), **vệt đèn pha hắt xuống sàn** dưới mỗi cột đèn (`lookU.uPools`, ≤ 12 vệt, phát xạ theo albedo sàn / sân đỗ),
     ánh đèn bờ in xuống nước sát kè (vệt ấm đứt đoạn theo gợn), khói / hơi tối + ấm đi (không thành đốm trắng);
   - **trạng thái xanh / vàng / đỏ đọc rõ ở mọi giờ**: màu đèn không đổi tông theo giờ; test so tương phản đèn ↔ sàn mỗi 30 phút game ≥ ban
     ngày (đêm gấp > 2,5 lần). Luồng nước (B4) tối theo mặt nước, mũi tên chảy giữ sáng.
2. **Âm thanh** (WebAudio thủ tục, không file / không âm có bản quyền; `factoryAudio.ts`, trộn thuần `factoryAmbMix.ts`, `FactorySound.tsx`):
   - **nền liên tục**: biển (thông thấp + nhịp thở sóng 0,09 Hz), sóng vỗ, gió có cơn, **tiếng máy theo MẬT ĐỘ máy đang chạy** (ù 55 / 82,5 /
     110 Hz qua thông thấp, bão hoà 1 − e^(−n/6), nhịp đập theo tốc độ mô phỏng), lạch cạch băng theo số ô băng có hàng chạy, chim biển ban
     ngày + chuông phao (thưa). Tạm dừng → máy / băng lặng; đêm gió dịu, không chim; cinematic hạ nền ½; mọi lớp ≤ trần 0,12 + thông thấp;
   - **sự kiện**: đặt (cộp + chốt thép, trầm theo loại — máy / nguồn / kho / bến nặng), **kéo băng** (chuỗi tách tách cao dần, trước đây IM
     LẶNG), gỡ (nhả chốt), xoay (bánh cóc hai nấc), **kẹt** (hai nốt trầm, chỉ khi số công trình bị chặn TĂNG, ≥ 3 s), máy xong mẻ / bến
     nhận / mạch thông / pháo sáng / sao (Lượt Vui, giờ qua âm lượng nhà máy). Dò bằng so bố cục trước – sau mỗi `rev` → thay `sfx.block` /
     `sfx.click` chung (3 chỗ trong `factoryState.ts`); nạp màn / dán > 40 ô im;
   - **UI**: tiếng lướt (hover) cho mọi nút HUD nhà máy chưa có tiếng riêng (một bộ nghe uỷ quyền, ≤ 1 / 60 ms; chạm không kêu); mở thẻ / bấm
     giữ tiếng có sẵn;
   - **hai thanh âm lượng riêng** (Cài đặt › Âm thanh, chỉ ở nhà máy): "Nhà máy" (sự kiện) + "Tiếng nền"; 0 % = tắt (nền giải phóng nút);
     công tắc âm thanh chung + ẩn tab (lõi tạm dừng AudioContext) vẫn áp dụng. Nhật ký âm `__factorySfx.log()` / `.counts()` / `.mix()`.
3. **VFX đọc được ở góc xa**:
   - **nhịp sáng chạy dọc băng có hàng**: đốm ngọc bạc hà dài ~0,6 ô chạy cùng tốc độ băng, mỗi 3 ô (toạ độ dọc băng liên tục qua các ô thẳng),
     đậm hơn khi xa, đêm sáng hơn; chỉ đoạn ĐANG CHẠY (đoạn dồn / rỗng không) — cờ mã hoá trong `instanceColor.r + 2` (shader giải mã trả màu
     gốc) → 0 thuộc tính / lệnh vẽ mới; giảm chuyển động → dải sáng đứng mờ;
   - **khói / hơi máy đang chạy** giữ cỡ trên màn khi máy quay lùi (× khoảng cách / 14 m, ≤ 1,7) + đậm hơn chút ở xa;
   - **sóng bọt vỗ chân vách đá** (màn có vách — Vịnh Thuỷ Lộ 22–24): bụi nước bông mềm bắn lên rồi rơi ở mỗi cạnh ô đá giáp ô nước trong lưới,
     nhịp 2,6–4,2 s lệch pha (không đồng loạt, không chớp), ≤ 72 chỗ (thấp 28), 1 lệnh vẽ; giảm chuyển động → tắt;
   - **thuyền ngoài khơi**: 3 thuyền đánh cá (mẫu `fishBoat` có sẵn; thấp 2) chạy chậm trên luồng Đông / Tây cách lưới ≥ 9 m, ngoài kiến trúc hậu
     cảnh, hai đầu luồng ngoài khung; bồng bềnh + **vệt sóng đuôi chữ V** bọt đứt đoạn; giảm chuyển động → neo đứng, không vệt. Chim biển có sẵn
     (Lượt Vui);
   - **đạt sao**: pháo sáng của cinematic (Lượt Vui) đã đạt yêu cầu (≤ 2 chùm / s, không loé toàn khung, giảm chuyển động → tắt) — giữ nguyên.
4. **Atlas trim — hai ô còn trống** (`factoryModels.TRIM_GLSL`, móc `modelU.uTrim2`): ô 5 **sọc cảnh báo** vẽ tay thay ảnh dải cảnh báo cũ
   (ô 2 của `decal_atlas`) — sọc lát theo chiều dài dải (miệng băng, vùng tay quét, tường cánh hầm); ô 3 **chống trượt** cho mặt NGỬA thép tối
   vừa (tấm mặt bệ `darkLt`, sàn cầu), thép rất tối giữ lưới thép. 0 texture / lệnh vẽ mới.
5. **Móc so sánh**: `__factoryLive(false)` tắt cả lượt (ban ngày nguyên bản, không nhịp băng / biển sống / ô trim mới / âm nền);
   `__factoryDay(h)` ép giờ; `__factoryRender.pulse(on)`.

### Đo (Chrome headless, GPU thật Iris Xe, 1366×768 bậc vừa, `__perf` 3 s, sim chạy; A/B XEN KẼ cùng phiên, cùng khung máy quay mặc định)
FPS · GPU ms trung vị (p95) · lệnh vẽ · tam giác; "tắt" = `__factoryLive(false)` (≈ trước lượt). Máy có 2 agent khác chạy song song →
FPS < 60 ở CẢ hai cột.

| Cảnh | Tắt (lần 1 / 2) | Bật, ban ngày 11 h | Bật, đêm 0:30 |
|---|---|---|---|
| Màn 3 (lời giải mẫu) | 54,6 / 55,2 · 11,0 / 11,3 (14,9 / 15,1) · 82 · 76 k | 55,3 / 53,9 · 11,4 / 11,4 (15,1 / 15,7) · 83–84 · 78 k | 51,5 / 53,2 · 11,7 / 11,1 (15,6 / 15,5) · 83 · 78 k |
| Màn 23 (vách đá, sà lan) | 53,6 / 56,0 · 10,9 / 10,7 (15,9 / 12,2) · 90–91 · 85 k | 53,5 / 52,0 · 10,9 / 11,4 (15,3 / 15,2) · 94–95 · 87 k | 55,3 / 53,5 · 10,9 / 10,7 (14,4 / 14,3) · 93 · 87 k |

- Lệnh vẽ +1…+4 (≤ 4,4 %; ngân sách ≤ +10 %): thuyền 1 + vệt sóng 1 (+ bụi nước 1 ở màn vách). Ngày – đêm, nhịp băng, ô trim: 0.
- FPS: chênh −3,1 … +1,7 giữa các lần — trong dải nhiễu của máy bận (hai lần "tắt" lệch nhau 0,6 / 2,4 fps); trung bình bật − tắt:
  màn 3 −1,6 fps, màn 23 −1,0 fps (ngân sách ≤ 3). GPU trung vị +0,0…+0,4 ms.
- Shadow map: hướng sáng đứng yên 10–14 h, đổi ≤ 60 lần / vòng 18 phút (test) → cache bóng gần như giữ nguyên lợi ích A1.
- Điện thoại ngang 844×390 DPR 2 bậc thấp, màn 3 ĐÊM: 59,3 fps · GPU 4,14 (4,27) ms · 52 lệnh vẽ (≤ 80).

### Ảnh (`shots/live-*.jpg`, góc xây MẶC ĐỊNH trừ `close-*`; "before" = `__factoryLive(false)` cùng khung — tự xem từng ảnh)
`live-lv3-{before,day,dusk,night,close-day,close-night}`, `live-lv23-{before,day,dusk,night,close-day,close-night}` (vách đá + sóng vỗ),
`live-lv13-{before,day,dusk,night}` (Eo Bậc Đá), `live-phone-land-{night,dusk}`, `live-settings-{audio,fx,fx-phone}` (hai thanh âm lượng +
nút Ngày – đêm, không tràn chữ ở 1366×768 và 844×390).
Đã sửa sau khi xem ảnh: phản chiếu đèn bờ quá rộng / loang (thu hẹp 1,5 m, nhạt), nước trong lưới + mặt luồng còn sáng lúc đêm (trộn sâu hơn),
vệt sóng đuôi thành hai vạch thẳng (đứt đoạn theo nhiễu), bụi nước vỡ ô vuông khi nhìn gần (bông mềm hai lớp nhiễu), bụi nước bắn lên sân
đỗ bê tông ở mép lưới (chỉ cạnh giáp ô nước TRONG lưới).

### Âm thanh — kiểm (Chrome headless, AudioContext chạy thật sau thao tác CDP; **chưa nghe thật bằng tai**)
Nhật ký `__factorySfx`: đặt bộ chia → `place`, xoay → `rotate`, gỡ → `remove`, kéo 3 ô băng → `belt-lay` (lần chạy 1), máy xong mẻ → `craft`
(gain 0,64 = 0,8² × giọng); âm lượng "Nhà máy" 0 → `craft:0 (muted)`, "Tiếng nền" 0 → nền tắt (`amb:false`). Bảng trộn nền: chạy (3 máy, 8 ô
băng) hum 0,017 · belt 0,007 · sea 0,064; **tạm dừng → hum 0, belt 0**; đêm → gió 0,023 → 0,014, không chim. Lần chạy 2 không thấy `belt-lay`
(3 ô băng trong kịch bản trùng ô đã có của màn — chưa điều tra thêm). Test logic trộn / luật kẹt / so bố cục trong `factoryLive.test.ts`.

### Test — `tests/world/factoryLive.test.ts` (9) + cả bộ `tests/world/factory*.test.ts` + `hubFactoryGate` 360 / 360; tsc 0; eslint sạch
Chu kỳ (giờ, 1/3 đêm, đơn điệu) · trọng số + "tắt" trả đúng bảng đảo · hướng sáng lượng tử hoá / phương vị / ≤ 60 lần đổi · tương phản đèn
trạng thái mọi giờ · trộn nền (bão hoà, trần, tạm dừng, đêm, cinematic) · luật kẹt + so bố cục · luồng thuyền · chỗ sóng vỗ · cờ nhịp sáng băng
trong instanceColor (FactoryRender thật).

### Asset mới
KHÔNG có (thuyền dùng `fishBoat` trong `factory_props.glb` đã có; mọi hiệu ứng là shader / WebAudio thủ tục). Không cần tải CDN cho lượt này.

### Chưa kiểm / còn mở
- **Chưa nghe thật** (máy headless) — độ to tương đối giữa lớp nền / sự kiện, cảm giác "không chói" mới dựa vào trần gain + lọc + log.
- Đo FPS trên máy bận (2 agent khác) — FPS < 60 ở cả cột tắt; chưa đo bậc cao, chưa đo điện thoại thật.
- Thuyền: một mẫu duy nhất (fishBoat) cho cả 3 luồng; chưa có tàu kéo / thuyền buồm riêng (cần Blender lượt sau). Bụi nước nhìn gần vẫn giống
  "bông" hơn là tia nước.
- Đêm: biển ngoài có vệt gợn sáng (Fresnel trời) khá rõ — chủ ý "ánh trăng", chưa hỏi người chơi. Ô chống trượt / sọc cảnh báo chỉ thấy ở
  cận cảnh (góc xây mặc định mờ theo thiết kế của trim).
- Chưa chơi thử mù, chưa `npm run test:e2e`.
