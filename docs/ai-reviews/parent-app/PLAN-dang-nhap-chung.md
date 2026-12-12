# App Thật dễ học Toán — Một màn đăng nhập chung + thông báo đẩy cho học sinh (12/12/2026)

Thầy yêu cầu (12/12): "vừa vào màn chỉ hiện đăng nhập (không lộ rõ phụ huynh hay học sinh), việc hiển thị sau đó tuỳ thuộc vào tài khoản; hoàn thiện mọi tính năng; test và hoàn thiện toàn bộ app".
Thay cho màn Chào mừng hai lối (PLAN-hoc-sinh.md).

## 1. Luồng
- Mở app lần đầu (hoặc đã đăng xuất): **một màn Đăng nhập**: logo, ô "Số điện thoại hoặc email", ô mật khẩu, [Đăng nhập], "Quên mật khẩu? Gọi thầy". Dưới cùng một dòng nhỏ "Lần đầu dùng app? Tạo tài khoản bằng mã trên phiếu thầy phát" (phụ huynh mới cần lối này; học sinh không tạo tài khoản trong app — Apple 5.1.1(v)).
- App tự phân theo ô đầu: có `@` → tài khoản web (học sinh, cả thầy); 10 số bắt đầu 0 → phụ huynh; khác → "Hãy nhập số điện thoại hoặc email đã đăng ký."
- **Phụ huynh**: như cũ (`POST /auth/login`) → trang phụ huynh.
- **Tài khoản web**: `POST /api/m/v1/auth/web-login {email, password, deviceName}` → máy chủ kiểm mật khẩu như web (bcrypt), trả `handoff` (ký HMAC bằng AUTH_SECRET, hạn 2 phút, dùng 1 lần) + `studentKey` (khoá thiết bị, gắn với băm mật khẩu: đổi mật khẩu là khoá cũ hết hiệu lực). App bật chế độ học sinh, mở WebView bằng `POST /api/m/v1/auth/web-handoff` (thân `t=<handoff>`, không để token trong địa chỉ) → máy chủ đặt cookie phiên NextAuth (30 ngày, như đăng nhập web) → chuyển sang `/`.
- Sai mật khẩu: cùng câu báo, cùng giới hạn 5 lần / 15 phút theo tài khoản + 20 lần sai / IP như phụ huynh.
- **Đăng xuất / hết phiên** ở web: WebView tới trang `/login` của web → app gỡ máy khỏi danh sách nhận thông báo, tắt chế độ học sinh, về màn Đăng nhập chung (kèm câu "Bạn đã đăng xuất" hoặc "Phiên đăng nhập đã hết"). Bỏ dải "Bạn là phụ huynh?".
- Mở app lần sau: còn phiên phụ huynh → trang phụ huynh; chế độ học sinh → web (cookie còn hạn); còn lại → Đăng nhập.

## 2. Thông báo đẩy cho học sinh
- Bảng `StudentDevice(userId, expoToken unique, platform, appVersion)`. App đăng ký sau khi đăng nhập web (xin quyền một lần, không chặn như phụ huynh) bằng `studentKey`; gỡ khi về màn Đăng nhập.
- Hàng đợi: dùng chính bảng `Notification` (chuông web) + cột `pushAfter`, `pushedAt`, `dedupeKey` (unique theo người). Học sinh thấy cùng nội dung ở chuông web.
- Sự kiện (cùng điểm móc với phụ huynh):
  1. Bài có điểm (nộp xong đề không tự luận / thầy chấm xong tự luận): "Bài X: 8,5 điểm" → mở trang kết quả.
  2. Thầy chấm BTVN ảnh: "Bài tập X: Đạt / Chưa đạt" + nhận xét → mở bài học.
  3. Ngày mai hết hạn mà chưa làm / chưa nộp (chạy cùng nhắc hạn của phụ huynh) → mở bài.
- Giờ yên lặng 22:00–07:00 như phụ huynh (gửi 07:15). Không hạn mức tuần (học sinh tự bật app của mình, 3 loại trên đều là việc của chính các em).
- Gửi: `sweepStudentPush` chạy cùng `sweepPush`; ngoài request API app, layout web cũng gọi `maybeSweep`/`maybeRunDaily` (học sinh chỉ dùng web nên trước đây hàng đợi không chạy). Bấm thông báo → WebView mở đúng trang.

## 3. Dữ liệu — migration `20261212100000_student_push`
- `StudentDevice` mới; `Notification` thêm `pushAfter DateTime?`, `pushedAt DateTime?`, `dedupeKey String?`, unique (`userId`, `dedupeKey`), index (`pushedAt`, `pushAfter`). Chỉ thêm, bản cũ vẫn chạy.

## 4. Test
- Web: web-login (đúng / sai / khoá 5 lần / email hoa-thường), handoff (cookie đúng tên + giải mã ra đúng người, hết hạn, dùng lại lần 2 bị từ chối, sai chữ ký), studentKey hết hiệu lực khi đổi mật khẩu, đăng ký / gỡ máy, notifyStudent + giờ yên lặng + dedupe, sweep đẩy đúng máy, hook chấm bài / BTVN / nhắc hạn tạo thông báo cho học sinh.
- App: màn Đăng nhập chung phân đúng lối, lỗi ô trống / sai dạng, web-login → chế độ học sinh + nguồn POST handoff, về /login của web → màn Đăng nhập + gỡ máy, bấm thông báo học sinh → WebView mở trang, phụ huynh vẫn như cũ.
- Chạy thật: web local + bản web export của app; APK mới cài thử trên máy thật.
