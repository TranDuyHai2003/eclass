# Hướng dẫn cho lập trình viên: đọc code, sửa code, deploy

Web teacherduc.me ("Thật dễ học Toán"): học sinh học bài, làm đề, nộp bài tập về nhà, đổi quà bằng xu, chơi game học toán;
thầy giáo chấm bài, điểm danh, quản lý lớp; phụ huynh xem qua app Android/iOS.

> **Repo này công khai trên GitHub.** Không bao giờ commit giá trị thật của khoá, mật khẩu, chuỗi kết nối DB.
> File `.env` đã nằm trong `.gitignore`. Giá trị thật được chủ dự án gửi riêng (xem mục 4).

---

## 1. Công nghệ

| Phần | Dùng gì |
|---|---|
| Web | Next.js 16 (App Router, Server Actions), React 19, TypeScript, Tailwind CSS |
| Đăng nhập | NextAuth v5 (`auth.ts`, `auth.config.ts`): email + mật khẩu (bcrypt), Google, Facebook |
| Database | PostgreSQL (prod bản 17, có extension `vector`), Prisma 6 (`prisma/schema.prisma`) |
| Lưu file | Backblaze B2 (S3-compatible): ảnh bài nộp, PDF, video (`lib/b2.ts`, `lib/s3.ts`) |
| Game 3D | three 0.187 + React Three Fiber (`components/phao-dai`) |
| App phụ huynh | Expo / React Native (`mobile/`) |
| Hosting | Heroku, app `eclass-vps` (`Procfile`: `release` chạy migration, `web` chạy `npm start`) |
| CI/CD | GitHub Actions `.github/workflows/deploy.yml` |

Node **24.x** (theo `engines` trong `package.json`).

## 2. Đọc code: đi từ đâu

```
app/            các trang + API route (Next App Router). Mỗi thư mục = một đường dẫn:
                  home, courses, watch (xem bài giảng), tests, rewards (Tiệm quà), profile,
                  teacher/* (trang giáo viên), admin/*, games/* (game), api/*
actions/        Server Actions (ghi dữ liệu từ form / nút bấm): points.ts, user.ts, register.ts, parent-app.ts…
lib/            logic thuần + truy cập DB, chia theo mảng: points (xu, đổi quà), game (đồ trang trí, rương),
                  parent-app / parent-api (app phụ huynh), attendance, ai, ranking, phao-dai…
components/     giao diện React, chia theo mảng giống lib/ (shop, teacher, avatar, phao-dai…)
shared/         kiểu dữ liệu dùng chung web ↔ app phụ huynh (mobile/src/shared là bản chép: sửa ở shared/ rồi chạy `npm run sync-shared` trong mobile/)
prisma/         schema.prisma + migrations/ (mỗi thay đổi DB là một thư mục migration)
tests/          test logic (*.test.ts, node:test) + tests/e2e (trình duyệt thật qua Chrome DevTools)
scripts/        công cụ chạy tay (sinh ảnh nhân vật, đồng bộ asset, chấm thử AI…)
docs/ai-reviews/<tính-năng>/PLAN.md   kế hoạch + quyết định của từng tính năng lớn — đọc trước khi sửa tính năng đó
mobile/         app phụ huynh (README riêng)
```

Vài điểm vào hay dùng:
- `middleware.ts`: ép https, chặn trang theo vai trò (học sinh / giáo viên / admin).
- `lib/prisma.ts`: Prisma client dùng chung.
- `instrumentation.ts`: chạy một lần lúc server khởi động (nạp cấu hình game từ DB…).
- Vai trò người dùng: `User.role` = `STUDENT` · `TEACHER` · `ADMIN`.
- Tắt nhanh tính năng không cần deploy lại (đặt biến môi trường trên Heroku): `POINTS_ENABLED=off`, `GACHA_ENABLED=off`, `ASK_AI_PAUSED=1`.

## 3. Chạy ở máy

```bash
git clone https://github.com/TranDuyHai2003/eclass.git && cd eclass
cp .env.example .env            # rồi điền giá trị (mục 4)
docker compose up -d postgres   # Postgres + pgvector ở cổng 5433 (đọc DB_USER / DB_PASSWORD / DB_NAME trong .env)
npm ci
npx prisma migrate deploy       # tạo bảng theo prisma/migrations
npm run dev                     # http://localhost:3000
```

- Trong `.env`, `CUSTOM_DATABASE_URL` (Prisma đọc biến này) và `DATABASE_URL` trỏ cùng DB local, ví dụ
  `postgresql://<user>:<password>@localhost:5433/<db>?schema=public`.
- Tạo tài khoản quản trị ở máy: đăng ký ở `/register`, rồi mở `npx prisma studio` → bảng `User` → đổi `role` thành `ADMIN`.
- Muốn có dữ liệu giống thật: xin chủ dự án bản sao lưu đã ẩn thông tin cá nhân. **Không** trỏ máy dev vào DB production.

## 4. Biến môi trường (key)

Danh sách đầy đủ có chú thích ở `.env.example`. **Giá trị thật không nằm trong repo**:
- máy dev: chủ dự án gửi file `.env` qua kênh riêng (tin nhắn riêng, trình quản lý mật khẩu), không gửi qua nhóm chung / issue / PR;
- production: nằm ở Heroku → app `eclass-vps` → Settings → Config Vars (chỉ người được thêm vào app Heroku mới xem được).

Nên xin **khoá riêng cho dev** (tài khoản thử, bucket thử) thay vì dùng chung khoá production.

| Biến | Bắt buộc ở máy dev | Dùng để | Lấy ở đâu |
|---|---|---|---|
| `CUSTOM_DATABASE_URL`, `DATABASE_URL` | Có | Kết nối Postgres | Tự đặt theo DB local (mục 3) |
| `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Có (nếu dùng docker compose) | Tạo Postgres local | Tự đặt |
| `AUTH_SECRET` | Có | Ký phiên đăng nhập | Tự tạo: `openssl rand -base64 32` (máy dev dùng khoá riêng) |
| `AUTH_URL`, `AUTH_TRUST_HOST` | Có | Địa chỉ web cho NextAuth | Dev: `http://localhost:3000`, `true` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Không | Đăng nhập Google | Google Cloud Console (OAuth client, thêm redirect `http://localhost:3000/api/auth/callback/google`) |
| `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` | Không | Đăng nhập Facebook | Meta for Developers |
| `B2_KEY_ID`, `B2_APP_KEY`, `B2_REGION`, `B2_ENDPOINT`, `B2_BUCKET_NAME` | Khi thử tải file lên | Lưu ảnh bài nộp, PDF | Backblaze B2 → Application Keys (xin key chỉ của bucket thử) |
| `NEXT_PUBLIC_S3_DOMAIN`, `NEXT_PUBLIC_VIDEO_DOMAIN` | Khi thử tải file / video | Đường dẫn công khai của file / video | Chủ dự án |
| `GEMINI_API_KEY` (+ `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_EMBED_MODEL`) | Không | Trợ lý AI tìm đoạn video; không đặt → tính năng tự ẩn | Google AI Studio |
| `CRON_SECRET` | Không | Khoá các route `/api/cron/*`; không đặt → tắt cron | Tự tạo chuỗi ngẫu nhiên |
| `EXPO_ACCESS_TOKEN` | Không | Gửi thông báo đẩy tới app phụ huynh | Tài khoản Expo |
| `WORLD_HEAVY_ASSET_BASE`, `NEXT_PUBLIC_WORLD_ASSET_BASE` | Không | Tải ảnh tiệm quà / nhân vật (`public/world/studio`) từ kho CDN; không đặt → lấy từ chính web | Chủ dự án |

Secret của GitHub Actions (Settings → Secrets and variables → Actions): `HEROKU_API_KEY`, để CI đẩy code lên Heroku.
Chỉ chủ repo đặt / đổi được. Dev không cần biết giá trị này.

## 5. Sửa code

Quy ước:
- Viết `docs/ai-reviews/<tính-năng>/PLAN.md` trước khi làm tính năng lớn; đọc PLAN cũ trước khi sửa tính năng đã có.
- Giữ id ổn định: ví dụ id đồ trang trí trong `lib/game/items.ts` chỉ được **thêm**, không đổi / xoá (DB tham chiếu).
- Đổi DB: sửa `prisma/schema.prisma` → `npx prisma migrate dev --name <ten-ngan>` → commit cả thư mục migration mới.
  Production là Postgres 17: hàm SQL tự viết trong migration phải ghi rõ schema `public.`.
- Chữ trên giao diện bằng tiếng Việt.

Trước khi push, chạy đủ:

```bash
npx tsc --noEmit -p .
npx eslint <các file đã sửa>
npm test                        # test logic; tự chặn nếu DB trong .env không phải localhost (test ghi / xoá dữ liệu)
BASE_URL=http://localhost:3000 npm run test:e2e   # khi sửa giao diện, cần server đang chạy + Chrome
```

Làm theo nhánh + pull request vào `master`: CI chỉ **kiểm tra** pull request, không deploy.

## 6. Deploy

**Push / merge vào `master` = deploy production.** Workflow `CI & Deploy`:
1. Kiểm tra: typecheck, test logic (Postgres riêng của CI), build production. Bước nào lỗi thì **không** deploy.
2. Giờ deploy (giờ Việt Nam):
   - push trong 06:00–18:00: chỉ kiểm tra, **19:00** tự deploy bản master mới nhất (tránh làm hỏng trang đang mở giữa giờ học);
   - push sau 18:00 hoặc trước 06:00: deploy ngay sau khi kiểm tra xong;
   - cần deploy gấp ban ngày: GitHub → tab Actions → CI & Deploy → Run workflow → tick **Deploy ngay**.
3. Heroku tự build, chạy `npx prisma migrate deploy` (bước `release`), rồi workflow mở thử web sau deploy.

Theo dõi ở tab Actions của repo. Mất khoảng 15 phút từ lúc push.

Lưu ý:
- Chỉ push `master` khi chủ dự án đồng ý deploy. Không `push --force` lên `master`.
- Migration lỗi trên production: Heroku giữ bản cũ; người có quyền Heroku chạy
  `heroku run -a eclass-vps npx prisma migrate resolve --rolled-back <tên-migration>` rồi sửa và deploy lại.
- Quay về bản trước: Heroku → app `eclass-vps` → Activity → Roll back (hoặc `heroku rollback -a eclass-vps`).
- DB production: chỉ chạy truy vấn **đọc**; sửa dữ liệu phải được chủ dự án đồng ý.
- Deploy tay (dự phòng khi CI hỏng, cần quyền Heroku): `git push heroku master`.

### Ảnh và file tĩnh: cái nào đi theo deploy, cái nào không
- `public/` đi theo bản deploy Heroku. Ví dụ thân trang phục ở `public/outfits/`.
- `public/world/studio/` (ảnh tiệm quà, nhân vật; tên thư mục là di sản game Thế giới Toán đã gỡ 23/12/2026): sửa ảnh trong đó thì chạy
  `node scripts/world-asset-versions.mjs` rồi commit `lib/game/assetVersions.json`. Nếu production còn đặt `WORLD_HEAVY_ASSET_BASE`
  thì ảnh lấy từ kho CDN: nhờ chủ dự án tải ảnh mới lên kho **trước** khi push master, quên thì web thật vẫn hiện ảnh cũ.
- Ảnh do người dùng tải lên nằm ở B2, không nằm trong repo.

### App phụ huynh
- `mobile/`: build bằng EAS (`mobile/eas.json`), phát hành qua Google Play / App Store (xem `mobile/README.md`, `docs/store/`).

## 7. Quyền cần xin khi bắt đầu

| Việc | Cần |
|---|---|
| Đọc code | Không cần gì (repo công khai) |
| Chạy ở máy | File `.env` cho dev (hoặc tự tạo theo mục 4), bản sao lưu DB đã ẩn thông tin (nếu cần dữ liệu) |
| Gửi pull request | Tài khoản GitHub; muốn push nhánh thẳng vào repo thì xin quyền collaborator |
| Deploy | Được merge vào `master` (chủ repo cấp); xem log / config production thì xin được thêm vào app Heroku `eclass-vps` |
| Thử tải file, AI, đăng nhập Google | Khoá riêng cho dev của B2 / Gemini / Google OAuth |
