# PLAN — Tài sản game qua CDN 99 + ảnh thẻ mặt tự tải (30/11/2026)

Yêu cầu người dùng: "asssets của game thì dùng hết sang cdn, cả lưu ảnh avatar tự up" → làm rõ: "ý tôi là avatar up riêng của
game để hiển thị trước mặt nhân vật mà" (ảnh trên THẺ MẶT nhân vật 3D, không phải ảnh đại diện trang hồ sơ).

## 1. Hiện trạng (trước nhánh này)
- `public/world/**` đã qua `worldAsset()` (`lib/world/avatars.ts`) → production `${WORLD_HEAVY_ASSET_BASE}/<path>?v=<md5-8>`;
  nhưng gốc CDN chỉ được đặt khi mở `/world` (WorldPage), nên mọi trang khác không dùng được CDN.
- Tranh game 2D `public/studio/**` (sprite nhân vật chibi, mặt, đồ vật, tiệm, bảng tên, khung / thú cưng / rương tách nền) tham chiếu
  thẳng `/studio/...` từ Heroku ở: `components/avatar/Chibi.tsx`, `FaceArt.tsx`, `components/studio/Sprite.tsx`, `Nameplate.tsx`,
  `CutArt.tsx`, `components/shop/ah/GachaSection.tsx`, và trong game: `components/world/player/faceTexture.ts` (vẽ thẻ mặt lên canvas).
- Thẻ mặt trong game chỉ có mẫu chibi; qua mạng chỉ một mã số nhỏ (không ảnh / URL).
- Ảnh đại diện hồ sơ: `ProfileClient.tsx` → `/api/upload/proxy` → B2 — **giữ nguyên** (không thuộc phạm vi).

## 2. Thiết kế

### 2.1 Tài sản game → CDN
- `git mv public/studio public/world/studio` → dùng chung quy trình tải lên (`tar … world`) + dấu `?v=` (`lib/world/assetVersions.json`).
- `worldAsset()` dùng `heavyAssetBase()`: trình duyệt = gốc đã đặt; server (SSR) = đọc thẳng `process.env.WORLD_HEAVY_ASSET_BASE`.
- `components/layout/GameAssetBase.tsx` trong layout gốc đặt gốc cho MỌI trang trước khi các thành phần con render (cùng URL giữa
  HTML server và lần hydrate đầu). Hằng số đường dẫn studio đổi thành đường dẫn tương đối (`"studio/items.webp"`), gọi `worldAsset()`
  lúc render (không lưu URL ở cấp module).
- Canvas: `faceTexture.ts` đặt `crossOrigin = "anonymous"` cho ảnh http(s) (nginx đã trả `Access-Control-Allow-Origin: *`),
  `fetch` có CORS để nhúng ảnh studio vào SVG dạng data URL → canvas không bị nhiễm bẩn (WebGL dùng được).
- Giữ trên Heroku (không phải tài sản game): logo / icon / `bg*.webp` / `landing/hero.webp` / `pdf.worker*` / `default.jpg`,
  các ảnh nền `dungeon-*`, `guild-leaderboard-bg`, `ranking-overall-bg` (không còn được tham chiếu trong mã — để nguyên, không xoá
  trong nhánh này). Font: `next/font` (đóng gói trong `_next`, cùng nguồn). Âm thanh UI (`lib/sound.ts`) tổng hợp bằng Web Audio,
  không có file. JS worker (`new URL(…, import.meta.url)`) là mã build, không phải tài sản.

### 2.2 Ảnh thẻ mặt tự tải
Luồng:
1. Cài đặt › Hiển thị: "Thẻ mặt hiện: Chibi | Ảnh của em", nút Chọn / Đổi / Gỡ ảnh (`components/world/ui/FacePhotoPanel.tsx`).
   Trình duyệt cắt vuông giữa + thu 256² WebP (Safari cũ: PNG).
2. `POST /api/world/face-photo` (`app/api/world/face-photo/route.ts`): đăng nhập, không phải demo, đủ env máy chủ 99, đọc thân có
   trần 512 KB, magic bytes WebP / PNG / JPEG, ≤ 6 lần / 24 giờ (đếm DB).
3. Web ký HMAC-SHA256(`WORLD_RT_SECRET`) và `PUT` máy chủ 99 `/upload/face` (`realtime/upload.mjs`, móc vào http server sẵn có của
   `realtime/server.mjs`). Máy chủ 99 kiểm lại mọi thứ, ghi `assets/u/faces/<16 byte ngẫu nhiên base64url>.<đuôi>` cờ `wx`.
4. DB: dòng `WorldFacePhoto` PENDING; ảnh cũ của người đó → REPLACED + xoá file (`DELETE` có ký).
5. Chính chủ thấy ảnh ngay (PENDING / APPROVED) trên thẻ mặt của mình.
6. Giáo viên / admin duyệt ở `/teacher/face-photos` (layout `/teacher` chặn ADMIN / TEACHER; server action kiểm lại quyền).
   Từ chối → REJECTED + xoá file; học sinh thấy "Chưa được duyệt" và về chibi.
7. Vé realtime (`worldRealtimeToken`) mang claim `fp` = mã ảnh mới nhất **đã duyệt**. Client chỉ gửi cờ `ph: 1`; server chép
   `ws.user.fp` vào hồ sơ → `peer {…, face, fp}`. Client không bao giờ gửi mã / URL; người xem ghép URL từ gốc CDN + mã đúng mẫu
   `^[A-Za-z0-9_-]{22}\.(webp|png|jpg)$`.
8. Người xem: tắt được "Ảnh tự tải của người khác" (mặc định bật), danh sách "Ảnh của bạn khác" có nút báo cáo → ẩn ngay với người
   báo (nhớ trên máy), `WorldFacePhotoReport` (mỗi người một lần / ảnh, ≤ 20 / ngày), ảnh APPROVED → PENDING (về hàng đợi, bị báo cáo
   xếp trước) + `POST /upload/face/<id>/revoke` gỡ ngay khỏi mọi người đang chơi.

Nơi lưu trạng thái duyệt — DB (Prisma) hay máy chủ 99?
- Chọn **DB**: đã có danh tính, vai trò ADMIN / TEACHER, lớp học, trang quản trị; duyệt cần biết học sinh là ai. Máy chủ 99 giữ
  nguyên nguyên tắc "không đụng DB, chỉ kiểm chữ ký" và không cần lưu danh sách duyệt (chỉ tin claim trong vé).
- Đánh đổi: cần migration (`prisma/migrations/20261130000000_world_face_photo` — chỉ thêm enum + 2 bảng; Heroku release phase tự
  chạy `prisma migrate deploy` khi deploy). Duyệt có hiệu lực với người khác từ lần học sinh vào lại phòng (vé mới); thu hồi thì tức thì.
- Phương án máy chủ 99 (JSON trên đĩa) bị loại: phải tự làm xác thực giáo viên, sao lưu, và lộ thêm bề mặt HTTP.

## 3. Bảo mật / an toàn học sinh
- Người khác chỉ thấy ảnh ĐÃ DUYỆT; chưa duyệt → mẫu chibi như cũ.
- Mã mờ 128 bit ngẫu nhiên, không chứa id người dùng; nginx chỉ phục vụ đúng mẫu tên (không liệt kê thư mục), `nosniff`,
  `Content-Security-Policy: sandbox`. Ảnh chưa duyệt vẫn tải được nếu biết tên — tên chỉ phát cho chính chủ và giáo viên.
- Chữ ký: so sánh hằng thời gian, hạn ≤ 5 phút, nonce dùng một lần (chống phát lại), băm SHA-256 của thân nằm trong chữ ký.
- Kiểm loại bằng magic bytes ở cả web và máy chủ 99 (không GIF động / SVG / HTML); trần 512 KB ở cả hai đầu; giới hạn tần suất ở cả
  hai đầu; trần tổng dung lượng 2 GB; không ghi đè.
- Container realtime chỉ mount GHI `./assets/u/faces`; nginx vẫn mount `./assets` chỉ đọc.
- Thiếu env (`WORLD_RT_URL`, `WORLD_RT_SECRET`, `WORLD_HEAVY_ASSET_BASE`) → tính năng ẩn, route trả 503 "off", **không** rơi về B2.
- Tài khoản demo: không tải, không duyệt.

## 4. Triển khai (người điều phối làm — chưa làm gì trên máy chủ thật)
1. Máy chủ 99: `mkdir -p <install-dir>/assets/u/faces`; chép `realtime/*.mjs`, `docker-compose.yml`, `assets.nginx.conf`;
   `docker compose up -d --build realtime`; `docker compose up -d --force-recreate assets`.
2. Tải tài sản: `cd public && tar cf - world | ssh <user>@<host> 'tar xf - -C <install-dir>/assets'` (có `world/studio/` mới).
   Kiểm: `curl -I https://<cdn-host>/world/studio/items.webp?v=<dấu>` → 200 + `access-control-allow-origin: *`.
3. Kiểm upload: `curl -X PUT https://<rt-host>/upload/face` không chữ ký → 400/401 (không phải 404 / 503).
4. Heroku env (đã có từ trước, kiểm lại): `WORLD_HEAVY_ASSET_BASE=https://<cdn-host>/world`, `WORLD_RT_URL=wss://<rt-host>`,
   `WORLD_RT_SECRET=<cùng giá trị .env máy chủ 99>`. Không thêm biến mới.
5. Push master (= deploy, chỉ khi người dùng đồng ý) → release phase chạy migration.
6. Thử: học sinh A tải ảnh → A thấy ngay, B thấy chibi → giáo viên duyệt → A vào lại phòng → B thấy ảnh → B báo cáo → ảnh biến mất
   với mọi người, về hàng đợi.

## 5. Rollback
- Tài sản: bỏ `WORLD_HEAVY_ASSET_BASE` trên Heroku → mọi tranh / model quay về `/world` của app (`public/world/studio` vẫn nằm
  trong slug). Hoặc revert commit (đường dẫn `/studio` cũ).
- Ảnh thẻ mặt: tắt nhanh bằng cách bỏ `FACE_UPLOAD_DIR` trên máy chủ 99 (endpoint 503) — vé vẫn mang `fp` cho ảnh đã duyệt;
  muốn ẩn hết ảnh với người khác: `UPDATE "WorldFacePhoto" SET status='PENDING' WHERE status='APPROVED'` (cần người dùng đồng ý).
  Migration chỉ thêm bảng → để nguyên khi revert mã.
