# Thật dễ học Toán — app phụ huynh (Android + iOS)

App cho phụ huynh xem điểm danh, lịch học, điểm và bài tập của con, lấy dữ liệu từ web qua `/api/m/v1` (kế hoạch: `docs/ai-reviews/parent-app/PLAN.md`, giao diện mục 8, trạng thái lỗi mục 9).

## Cấu trúc
```
app/                 màn hình (expo-router): welcome, code, scan, confirm, register, login, new-password, guide,
                     (tabs)/{index,attendance,work,account}, test/[id], homework/[id], activity, password, privacy, delete-account
src/api              client (header, quá giờ 10s, zod), endpoints, queries (TanStack Query, cache lưu máy, khoá theo childId)
src/state            prefs (cỡ chữ, đã xem hướng dẫn), config (/config), auth (token SecureStore), network, gate (426/503/401/404)
src/lib              format (8,5 · Thứ 4, 09/12 · hạn theo serverTime), validate, today (câu Hôm nay), work (gộp bài), calendar, schedule
src/ui               T (chữ có hệ số cỡ chữ), Button, Card, Screen, Field, Banner, Skeleton, Dialog, StatusBadge, Icon (SVG), CallTeacher
src/shared           BẢN CHÉP của ../shared (web) — không sửa ở đây, chạy `npm run sync-shared` sau khi sửa ở web
__tests__            Jest + React Native Testing Library (68 test)
maestro/             luồng tự động trên máy ảo (Maestro)
```

## Chạy
```bash
cd mobile
npm install --legacy-peer-deps
npm run sync-shared          # chép shared/*.ts của web vào src/shared (web có test kiểm tra khớp)
npm run typecheck && npm test
EXPO_PUBLIC_API_URL=http://192.168.1.10:3000 npx expo start   # thử trên máy thật với server local (cùng Wi-Fi)
```
Không đặt `EXPO_PUBLIC_API_URL` thì app gọi `https://teacherduc.me`.

Biến tuỳ chọn (dùng ở màn Cần cập nhật): `EXPO_PUBLIC_IOS_STORE_URL`, `EXPO_PUBLIC_ANDROID_STORE_URL`.

## Build và phát hành (EAS)
1. `npx eas login` → `npx eas init` (tạo projectId, tự ghi vào app.json).
2. Thử nội bộ: `npx eas build -p android --profile preview` (ra file .apk cài trực tiếp) · `npx eas build -p ios --profile preview` (cần tài khoản Apple Developer).
3. Lên store: `npx eas build -p all --profile production` rồi `npx eas submit`.
4. Vá nhanh phần JavaScript (chỉ sửa lỗi): bật `updates.enabled` trong app.json rồi `npx eas update --branch production`.

Trước khi phát hành: chạy `npm test`, thử Maestro (`maestro test maestro/`), thử trên máy thật theo bảng ở PLAN mục 11.3, và đặt **Phiên bản mới nhất** ở `/admin/settings` trên web bằng số trong `app.json`.

## Quy ước
- Mọi chữ qua `T` của `src/ui` để nhân hệ số Cỡ chữ (Vừa / Lớn / Rất lớn).
- Lời cho phụ huynh: "Có đi học / Đi muộn / Nghỉ có phép / Nghỉ không phép", điểm viết **8,5**, ngày "Thứ 4, 09/12", nút "‹ Quay lại" có chữ, nút huỷ "Không, giữ lại".
- Mọi màn có đủ: khung xương khi tải, lỗi nói phải làm gì + Thử lại, dải vàng khi mất mạng (dữ liệu cũ vẫn hiện), dải đỏ khi làm mới lỗi, câu trống cụ thể.
- Không dùng emoji trong giao diện (biểu tượng là SVG ở `src/ui/Icon.tsx`).
