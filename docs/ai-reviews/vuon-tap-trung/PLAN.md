# Vườn Tập Trung (phòng Pomodoro 3D): bản demo

## Bản này gồm gì
- Chỉ có file tĩnh trong `public/games/vuon-tap-trung/` (khoảng 1,8 MB). Không đổi code Next.js, DB hay biến môi trường.
- Địa chỉ sau deploy: `/games/vuon-tap-trung/index.html`. Phải có `index.html` ở cuối, vì Next không tự mở `index.html` của thư mục trong `public/`.
- Trang mở được khi chưa đăng nhập (matcher của `middleware.ts` bỏ qua đường dẫn có đuôi file). Chưa gắn vào menu.
- Dùng three r128 riêng trong `libs/`, tách khỏi three 0.187 của web.

## Giới hạn của bản demo
- Xu, vườn cây và thống kê chỉ lưu trong trình duyệt của học sinh (`localStorage`), CHƯA cộng xu thật.
- `?tua=600` (tua nhanh) và `?moc=60` (xem trước mốc cây) chỉ để thử. Phải bỏ trước khi nối xu thật.
- Chỉ dùng nhân vật riêng của lớp. Không thêm nhân vật từ game khác.

## Bước sau, khi thầy Đức duyệt demo
1. Trang `app/games/vuon-tap-trung/page.tsx` có kiểm tra đăng nhập, giống `app/games/phao-dai/page.tsx`.
2. Ghi phiên học và cộng xu ở server; thời gian phải do server xác nhận.
3. Gắn vào menu.

## Đã kiểm
Chrome headless trên máy thầy Đức ở 1440x900, 375x812, 812x375: không lỗi JS. Chưa chạy trong repo (`tsc`, `npm test`, build) và chưa thử trên điện thoại thật.
