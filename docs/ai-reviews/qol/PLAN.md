# QoL + cài đặt render — Thế giới Toán

Mục tiêu: người chơi (HS THPT, laptop Iris Xe + điện thoại) chỉnh được trải nghiệm mà không phải tải lại trang; mọi lựa chọn lưu `localStorage` (try/catch), song ngữ vi/en, có phím tắt hiện trên giao diện, dùng được bằng cảm ứng.

## Phạm vi (chỉ code, không đụng `public/world/`)

| # | Tính năng | Cách làm |
|---|---|---|
| 1 | **Ẩn chữ trên đầu** (phím `L`, nút trên thanh HUD + dòng trong menu) | Mọi nhãn thế giới đi qua một lớp DOM (`Labels.tsx`) → `LabelProjector` bỏ chiếu khi ẩn (đỡ CPU); số sát thương vẫn hiện. Lời nhắc "F …" là HUD, vẫn hiện khi đứng gần. Hook `useLabelsHidden()` / `labelsHidden()` cho UI riêng của cảnh khác. |
| 2 | **Chế độ chụp ảnh** (phím `P`, Esc / nút thoát) | Lớp CSS `is-photo` trên `.w-root` ẩn mọi lớp UI anh em của canvas; thanh ảnh: FOV, xoá phông (DOF lấy nét vào nhân vật), dừng hiệu ứng (FX_FREEZE), chụp PNG (`K`): `toBlob` ngay trong `useFrame` ưu tiên sau composer → không cần `preserveDrawingBuffer`. |
| 3 | **Hướng dẫn**: bật/tắt gợi ý (keycap, gợi ý bay / ống nhòm, mục tiêu nhiệm vụ chi tiết, toast điều khiển); "Xem lại hướng dẫn" (thẻ hướng dẫn 5 bước); bảng phím tắt & cử chỉ (`?` / F1) | Lớp CSS `no-guide`; bảng phím sinh từ một bảng phím duy nhất trong `lib/world/prefs.ts` (có test chống trùng phím). |
| 4 | **Đồ hoạ**: độ phân giải + trần DPR, bóng (tắt/thấp/cao), AO (+ chất lượng cao), bloom, khử răng cưa (tắt/SMAA/MSAA), DOF, viền mực, tầm nhìn, giới hạn FPS (30/60/không), tự chỉnh chất lượng bật/tắt, FPS + bảng hiệu năng; mức mới **Đỉnh cao (SOTA)**; nhãn chi phí GPU/CPU từng mục | `lib/world/gfxPresets.ts` (thuần, có test: mức sẵn, chuyển đổi dữ liệu lưu cũ); áp dụng trực tiếp qua zustand. Giới hạn FPS: `frameloop="demand"` + `invalidate()` theo nhịp (giữ đồng hồ R3F đúng); `PerformanceMonitor.bounds` theo trần FPS để không tự hạ nhầm. Không đổi `ArchivePost` (Thư khố vẫn đọc `aa/bloom/ao/grain`). |
| 5 | QoL khác | Độ nhạy chuột / cảm ứng, đảo trục Y, FOV, cường độ rung máy quay & chớp màn hình, cỡ giao diện (`--ui`), giảm chuyển động toàn cục, "Kẹt? Về điểm an toàn", "Tiếp tục ở <khu lần trước>" ở màn vào game. Âm thanh tự tắt khi ẩn tab: **đã có** (`audio/engine.ts`, một AudioContext chung). |
| 6 | **Bảng tạm dừng kiểu game** (theo phản hồi: điện thoại quá nhiều chữ, phải cuộn) | Menu ☰ + Cài đặt gộp thành MỘT khung: thanh biểu tượng trái (màn dọc: trên) 7 trang Menu / Hiển thị / Đồ hoạ / Hiệu ứng / Âm thanh / Điều khiển / Trợ năng; dòng gọn (nhãn ngắn + nút chọn / công tắc / thanh trượt), giải thích + chi phí GPU/CPU sau nút (i). Đã đo: **không trang nào cuộn / tràn** ở 1366×768, 844×390, 390×844. Bảng phím trên điện thoại chỉ hiện cử chỉ (phím bàn phím mở khi cần). |

## File

- Mới: `lib/world/prefs.ts`, `lib/world/gfxPresets.ts`, `components/world/ui/prefs.ts`, `ui/Settings.tsx` (bảng tạm dừng), `ui/Qol.tsx` (phím tắt, chế độ ảnh, bảng phím, thẻ hướng dẫn, bảng hiệu năng), `ui/RenderTools.tsx`, `tests/world/prefs.test.ts`.
- Sửa có chọn lọc: `gfx.ts`, `Labels.tsx`, `Hud.tsx` (phần menu / thanh trên), `hud.css`, `WorldClient.tsx` (canvas, chuỗi hậu kỳ, lớp QoL), `scene/Hub.tsx` (độ nhạy / FOV), `fx/Effects.tsx` + `fx/Lensing.tsx` + `fx/fxClock.ts` (cường độ rung / chớp), `scene/VoidHybrid.tsx` (bóng thấp/cao), `scene/Expanse.tsx` (tầm nhìn).

## Rủi ro

- MSAA + N8AO / viền mực: kiểm trong trình duyệt; nếu lỗi thì chỉ để SMAA.
- `frameloop="demand"`: mọi thứ cập nhật bằng `useFrame` vẫn chạy (mỗi khung được `invalidate`); bỏ giới hạn → trả về `always`.
- Đổi `--u` sang `calc(var(--ui) * …)` — kiểm 844×390 và 390×844.

## Kiểm tra

`tsc`, `eslint` file đã sửa, test world (+ `tests/world/prefs.test.ts`), ảnh chụp desktop / 844×390 / 390×844 vào `shots/`, đo `__perf` ở Quảng trường với từng mức.

## Kết quả đo (29/11/2026)

Quảng trường, Chrome headless `--use-angle=d3d11 --enable-gpu` trên **Intel Iris Xe** thật (`ANGLE (Intel, Iris Xe … D3D11)`), cửa sổ 1366×768, DPR 1,
`window.__perf(6000)` sau 9 s ổn định, **tắt Tự chỉnh chất lượng** khi đo. Lưu ý: lúc đo máy đang ~100 % CPU vì các agent khác chạy song song
→ số CPU (JS) cao hơn thực tế; số GPU (timer query) đáng tin hơn.

| Mức | FPS | ms / khung | GPU ms | JS ms (p50 / p95) | lượt render / khung | lệnh vẽ | tam giác | canvas |
|---|---|---|---|---|---|---|---|---|
| Thấp | 28,6 | 34,9 | 7,5 | 29,2 / 39,9 | 5 | 196 | 667k | 1024×576 |
| Vừa | 17,8 | 56,2 | 16,6 | 49,7 / 59,4 | 25 | 259 | 916k | 1229×691 |
| Cao | 10,7 | 93,9 | 61,7 | 61,4 / 137,6 | 25 | 288 | 1,18M | 2049×1152 |
| Siêu | 5,2 | 193,8 | 153,3 | 139,8 / 262,2 | 48 | 451 | 1,48M | 2049×1152 |
| Đỉnh cao (SOTA) | 2,4 | 416 | 346,5 | 124,4 / 161,7 | 37 | 471 | 1,55M | 2049×1152 |

Nhận xét:
- Bước nhảy GPU lớn nhất Vừa → Cao là **siêu lấy mẫu 1,5×** của bậc cao (canvas 2049×1152 trên màn DPR 1 = 2,25× điểm ảnh). Trên GPU tích hợp
  muốn dùng Cao thì đặt **Trần DPR = 1×** (mục mới) — giữ phản chiếu / hiệu ứng mà không trả giá điểm ảnh.
- Siêu / Đỉnh cao chỉ dành cho card rời (AO + bóng + MSAA). MSAA 4× + N8AO + viền mực chạy không lỗi console.
- Giới hạn 30 FPS: máy lúc đo không đạt 30 FPS nên không kiểm được bằng đo; nhịp + ngưỡng tự chỉnh được kiểm bằng test (`capTick`, `fpsBounds`).
- Bảng hiệu năng trong game (mục mới) cho cùng số liệu: FPS, ms JS / khung, lệnh vẽ, tam giác, số lượt render, kích thước canvas × DPR, mức / bậc.

Ảnh: `shots/` (desktop, `phone-land-*` 844×390, `phone-port-*` 390×844; `*-panel-N-*` là 7 trang của bảng tạm dừng).
