# Gỡ game Thế giới Toán 3D + dọn phần thừa (23/12/2026)

Yêu cầu của thầy Đức (qua Hải): "gỡ giúp a cái game thế giới toán với mấy cái thừa đi nhá cho gọn bớt".
Hải chốt phạm vi ngày 23/12:
- gỡ hết game, **giữ các bảng trong database**;
- gỡ 6 trang "Sắp ra mắt", link mạng xã hội giả, thư mục `_backup`, thư viện npm không còn dùng.

## 1. Giữ lại (chỗ khác đang dùng chung), chuyển ra khỏi thư mục game

| Cũ | Mới | Ai dùng |
|---|---|---|
| `lib/world/rng.ts` | `lib/rng.ts` | game Pháo Đài (cảnh, bot, câu hỏi, đấu) |
| `lib/world/avatars.ts`: `worldAsset`, `setHeavyAssetBase`, `heavyAssetBase` | `lib/game/asset-url.ts` | Chibi, FaceArt, Sprite, CutArt, Nameplate, GameAssetBase |
| `lib/world/assetVersions.json` | `lib/game/assetVersions.json`, chỉ còn mục `studio/` | dấu phiên bản ảnh trên CDN |
| `components/world/ui/MathText.tsx` | `components/ui/MathText.tsx` | Trợ lý AI, câu hỏi Pháo Đài, trình sửa mục lục video |
| `public/world/studio/` | giữ nguyên đường dẫn | ảnh tiệm quà / nhân vật; URL `/world/studio/...` đã nằm trên CDN và trong cache trình duyệt |
| `scripts/world-asset-versions.mjs` | giữ, chỉ quét `public/world/studio` | chạy lại khi đổi ảnh studio |

Test đi kèm chuyển sang `tests/game/` (phần asset) và `tests/` (rng).

## 2. Xoá

- Trang `/world`, `/world/preview`: `app/world`, `components/world`, `lib/world`, `lib/world-visibility.ts`.
- Ảnh thẻ mặt: `actions/world.ts`, `actions/worldFacePhoto.ts`, `app/api/world/face-photo`, `app/teacher/face-photos` + mục "Duyệt ảnh thẻ mặt" ở thanh bên.
- Máy chủ realtime: `realtime/` (chạy riêng trên VPS; tắt trên VPS là việc tay).
- Test: `tests/world`, bước CI chạy riêng test game.
- Script vẽ / dựng asset của game: `factory-*`, `farm-*`, `siren-*`, `voxel-*`, `hub-*`, `glb-*`, `ktx2-convert`, `world-*` (trừ `world-asset-versions`), `gen-realtime`, `study-*`, `spell-fx-art`, `audio-render`, `ui-overflow-audit`.
- `public/world/*` trừ `studio/` và `CREDITS.md` nếu còn nhắc tới ảnh studio.
- Skill dự án `.claude/skills/farm-ghibli-look` (chỉ cho bản đồ nông trại của game).
- Lối vào: thanh bên, nút "Vào Game" ở trang chủ, `middleware` (`/world`), `HideOnStandalone`, `AskAiFab`, cấu hình eslint, `.gitattributes`, `.gitignore`.
- Trang "Sắp ra mắt": `/live`, `/admin/live`, `/community`, `/library`, `/books`, `/news`, `/practice`, `ComingSoon`.
  - Nút "Làm bài tập ngay" ở bảng xếp hạng đổi sang `/courses`.
  - Các file trang chủ cũ không còn trang nào dùng (ModernDashboard và các khối con của nó) xoá luôn, vì chính chúng chứa link tới các trang này.
- Link Facebook / Messenger / Youtube ở thanh bên và trang khách đang trỏ trang chủ chung → bỏ. Discord **giữ**: bấm vào mở hộp có link mời thật.
- Thư viện npm chỉ game dùng (soát từng cái sau khi xoá code, kể cả import động, CSS, script).
- `_backup/` (không nằm trong git, chỉ trên máy Hải).

## 3. Không làm

- Không xoá bảng `World*` trong database, không sửa `prisma/schema.prisma` (dữ liệu cũ vẫn nằm đó, không ảnh hưởng).
- Không tắt máy chủ realtime / kho CDN trên VPS. Kho CDN vẫn phục vụ ảnh `/world/studio` cho tiệm quà, **không được tắt** khi prod còn đặt `WORLD_HEAVY_ASSET_BASE`.
- Không đổi biến môi trường trên Heroku (việc của chủ dự án).

## 3b. Bỏ lệ thuộc kho CDN trên VPS (phát hiện khi làm)

Trước đây `.slugignore` loại cả `/public/world` khỏi bản Heroku → trên web thật ảnh studio **chỉ** có ở kho CDN trên VPS,
mà cấu hình kho (docker-compose, nginx, tunnel) lại nằm trong `realtime/` vừa gỡ. Giờ chỉ còn `studio/` (2,8 MB) nên bỏ dòng
đó: Heroku tự phục vụ `/world/studio/...`.
- Sau khi deploy bản này, chủ dự án có thể xoá `WORLD_HEAVY_ASSET_BASE`, `WORLD_RT_URL`, `WORLD_RT_SECRET` trên Heroku
  (ảnh chuyển sang lấy từ chính Heroku), rồi mới tắt VPS.
- Còn đặt `WORLD_HEAVY_ASSET_BASE` thì vẫn lấy từ CDN như cũ, không có gì hỏng.
- Test hồi quy: `tests/game/asset-url.test.ts` kiểm `.slugignore` không loại `public/world`.

## 3c. Không làm (tiếp)

- Không sửa tài liệu cũ trong `docs/ai-reviews/*` của game (giữ làm lịch sử).

## 4. Kiểm tra

- `npx tsc --noEmit -p .`, `npx eslint` các file đã sửa, `npm test`, `npm run build`.
- e2e: `points`, `ask-ai`, `phao-dai`, `landing` (thanh bên, trang chủ, Pháo Đài vẫn chạy).
- Mở tay: `/`, `/rewards`, `/profile`, `/games/phao-dai`, `/world` (phải ra 404), `/ranking`.
