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
- Hiện là một lô mỗi họ (`frustumCulled = false`). Giai đoạn 1: lô theo chunk + cắt khung nhìn + LOD (món xa → điểm, băng xa → dải màu).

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

## 7. Việc tiếp theo

1. Đo trên **điện thoại thật** (Android tầm trung, iPhone) + tay cầm thật; chạy 20 phút để xem nhiệt / bộ nhớ.
2. Lô theo chunk + cắt khung nhìn + LOD; dựng lại cấu trúc theo vùng (cho 100 k thực thể).
3. Model Blender (kho, mỏ, lò ép, máy lắp, bến, giàn cổng) khi CDN chạy lại; âm thanh chu kỳ máy, cạch khi nối đúng cổng.
4. Máy chủ chấm sao bằng phát lại nhật ký; lưu IndexedDB + xuất; blueprint.
5. Nội dung giai đoạn 1 (§4): tay gắp, cầu / băng ngầm, điện; bài 4–10; Eo Bậc Đá.
6. Rà chữ với giáo viên; trợ năng: thêm biểu tượng cho trạng thái máy (không chỉ màu).
