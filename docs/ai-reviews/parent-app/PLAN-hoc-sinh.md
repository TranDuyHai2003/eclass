# App "Thật dễ học Toán": học sinh đăng nhập vào thẳng web (WebView)

Thầy chốt 11/12/2026: "phụ huynh đăng nhập nick phụ huynh thì vào thẳng giao diện phụ huynh, còn học sinh đăng nhập (tài khoản đồng bộ với tài khoản web) vừa vào sẽ vào thẳng webview". Thay cho mục 7 của PLAN-ui2 (trang chỉ đọc cho phụ huynh).

## 1. Luồng
- Màn Chào mừng có hai lối: phần phụ huynh giữ nguyên (phiếu mã / đã có tài khoản), thêm thẻ "Tôi là học sinh, vào học bằng tài khoản web". Màn Đăng nhập phụ huynh có dòng "Bạn là học sinh?" dẫn sang cùng chỗ.
- Học sinh bấm vào → app nhớ "chế độ học sinh" trên máy → mở toàn màn hình teacherduc.me trong WebView. Chưa đăng nhập thì web tự chuyển sang trang đăng nhập của web (email + mật khẩu, đúng tài khoản đang dùng trên web).
- Lần sau mở app: vào thẳng WebView, phiên đăng nhập web giữ trong WebView (cookie NextAuth 30 ngày, WebView lưu cookie như trình duyệt).
- Đăng xuất trên web → về trang đăng nhập web. Ở trang đăng nhập / đăng ký, app hiện dải dưới "Bạn là phụ huynh? Mở phần dành cho phụ huynh" để bỏ chế độ học sinh.
- Phụ huynh đã đăng nhập thì luôn vào giao diện phụ huynh, không bị chế độ học sinh chặn.

## 2. Vì sao dùng chính trang đăng nhập của web (không làm form đăng nhập riêng trong app)
- Web chỉ có đăng nhập email + mật khẩu (không có Google / Facebook), chạy tốt trong WebView.
- Không phải sao chép cách NextAuth tạo cookie phiên, không thêm API đăng nhập mới phải chống dò mật khẩu. Tài khoản, mật khẩu, duyệt tài khoản, xu… giữ đúng một nơi là web.
- Nếu sau này muốn form đăng nhập chung một ô (số điện thoại là phụ huynh, email là học sinh) thì làm thêm API đổi mã một lần sang phiên web; không cần đổi phần còn lại.

## 3. WebView (app)
- Thư viện `react-native-webview` (thư viện native: cần build bản app mới; Expo Go cũng có sẵn).
- User-Agent có thêm `ThatDeHocToanApp/<phiên bản>` để web biết đang chạy trong app.
- Chỉ mở trong app các trang cùng tên miền với API (teacherduc.me); liên kết ngoài, `tel:`, `mailto:`, Zalo mở bằng ứng dụng của máy. Khung nhúng (video YouTube trong bài giảng) vẫn chạy trong trang.
- Thanh tiến trình mỏng khi tải; mất mạng / lỗi máy chủ → màn báo lỗi của app có nút Thử lại; nút Back của Android lùi trang web trước, hết trang mới thoát app.
- Video phát ngay trong trang, cho phép toàn màn hình; chọn ảnh / chụp ảnh nộp bài tập dùng ô chọn tệp của web (WebView hỗ trợ sẵn).
- Cổng cập nhật / bảo trì của app vẫn áp dụng; cổng bật thông báo chỉ dành cho phụ huynh.

## 4. Web
- `middleware.ts`: yêu cầu từ app (User-Agent có `ThatDeHocToanApp`) mà chưa đăng nhập vào trang chủ `/` → chuyển sang `/login` (khỏi qua trang giới thiệu cho khách).
- Quy định cửa hàng (Apple 3.1.1 / 3.1.3, Google Play thanh toán): trong app không hiện giá khoá học và lời mời mua. Trang khoá học và ô tìm kiếm thay giá bằng "Thầy mở khoá cho học sinh của lớp".
- Apple 5.1.1(v): app cho tạo tài khoản thì phải cho xoá tài khoản trong app. Web chưa có xoá tài khoản học sinh → trong app ẩn lối "Đăng ký ngay", thay bằng câu hướng dẫn đăng ký trên web hoặc hỏi thầy.

## 5. Test
- Jest (app): điểm vào theo chế độ (phụ huynh có phiên thắng chế độ học sinh), thẻ học sinh ở Chào mừng, dòng "Bạn là học sinh?" ở Đăng nhập, lọc liên kết trong / ngoài, dải "Bạn là phụ huynh?" chỉ hiện ở trang đăng nhập / đăng ký và bấm thì về Chào mừng, lỗi mạng có Thử lại.
- Web (node test): nhận diện User-Agent của app.
- Chạy thật: bản web export của app (WebView thay bằng iframe) + web local, chụp màn.

## 6. Chưa làm / cần thầy
- Thử trên điện thoại thật (đăng nhập, video, nộp ảnh bài tập, giữ phiên sau khi tắt app).
- Đẩy thông báo cho học sinh (bài mới, điểm) là việc riêng, chưa làm.
