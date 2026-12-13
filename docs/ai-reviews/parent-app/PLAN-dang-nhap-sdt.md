# Phụ huynh đăng nhập chỉ bằng số điện thoại (13/12/2026)

## 1. Yêu cầu và quyết định của thầy
Thầy viết: "phụ huynh chỉ cần đăng nhập bằng số điện thoại là vào được (lưu vĩnh viễn đăng nhập luôn trừ khi đăng xuất), vì nhiều
phụ huynh lowtech nên cần học sinh đăng nhập hộ … có thể lọc cho thiết bị nào từng đăng nhập vào nick học sinh thì sẽ ko vào đc phần
của phụ huynh ko".

Thầy chốt (13/12, trả lời câu hỏi):
- Máy mới: **chỉ số điện thoại, báo thầy sau** (không chờ duyệt, không OTP).
- Tạo tài khoản: **thầy nhập số phụ huynh trên web** (không cần phiếu mã).

Rủi ro thầy đã được báo và chấp nhận: ai biết số điện thoại phụ huynh đều vào được phần phụ huynh; học sinh lách bộ lọc máy bằng
cách học trên trình duyệt hoặc dùng máy khác. Bù lại: thầy nhận chuông mỗi khi một máy mới vào tài khoản phụ huynh và đăng xuất
được máy đó.

## 2. Dữ liệu (migration `20261213000000_parent_phone_login`, chỉ thêm / nới)
- `Parent.passwordHash` → `String?` (tài khoản thầy tạo không có mật khẩu; tài khoản cũ giữ nguyên, không dùng nữa).
- `ParentSession.deviceHash String?` + index: máy của phiên.
- Bảng mới `StudentDeviceMark { deviceHash @id, userId, createdAt, lastSeenAt }`: máy từng đăng nhập tài khoản học sinh trong app.
- Mã máy: app gửi header `X-Device-Id` (Android ID / iOS identifierForVendor qua expo-application; không có thì UUID ngẫu nhiên
  lưu SecureStore). Máy chủ chỉ lưu `sha256("device:" + AUTH_SECRET + ":" + id)`.

## 3. Máy chủ
- `POST /auth/login {phone}`: bỏ mật khẩu (bản app cũ gửi kèm thì bỏ qua).
  - Số chưa có → `AUTH_INVALID` "Số này chưa có trong danh sách phụ huynh của thầy. Hãy gọi thầy để thêm số." (đếm lỗi theo IP).
  - Máy có trong `StudentDeviceMark` → `DEVICE_BLOCKED` "Máy này đã dùng để học bằng tài khoản học sinh nên không mở được
    phần phụ huynh. Hãy đăng nhập trên điện thoại của bố mẹ."
  - Đúng → phiên gắn `deviceHash`, hạn 10 năm (tự gia hạn như cũ) = giữ đăng nhập tới khi đăng xuất.
  - Máy chưa từng vào tài khoản này → chuông cho thầy: tên phụ huynh, quan hệ, con, số che giữa, tên máy; link trang Phụ huynh.
  - Lần đăng nhập đầu: +xu "Bố mẹ cài app phụ huynh" cho từng con (awardOnce theo học sinh, như cũ).
- `POST /auth/web-login` (học sinh): có `X-Device-Id` → ghi `StudentDeviceMark` và thu hồi mọi phiên phụ huynh trên máy đó.
- `DELETE /me`: không cần mật khẩu.
- Thầy (server action, trang Phụ huynh):
  - `addParentByPhone(studentId, {phone, relation, name?})`: số đã có tài khoản → chỉ liên kết thêm con (giữ tên cũ); chưa có →
    tạo phụ huynh không mật khẩu, tên mặc định "<quan hệ> <tên con>". Giới hạn 4 phụ huynh / con, 6 con / phụ huynh như cũ.
  - `logoutParentDevices(parentId)`: thu hồi mọi phiên.
  - Danh sách phụ huynh kèm số máy đang đăng nhập và lần dùng gần nhất.
- Giữ nguyên (không còn đường vào, dọn sau): mã liên kết, `/auth/register`, `/auth/password`, đặt lại mật khẩu.

## 4. Web của thầy (`/teacher/parents`)
- Mỗi học sinh: nút **Thêm phụ huynh** mở hộp nhập SĐT + quan hệ + tên (không bắt buộc).
- Mỗi phụ huynh: "Chưa đăng nhập app" hoặc "Đang dùng trên N máy"; nút **Đăng xuất các máy** thay cho Đặt lại mật khẩu.
- Bỏ: Tạo mã, In phiếu cả lớp, hộp phiếu, hộp mật khẩu tạm.

## 5. App
- Màn Đăng nhập: một ô "Số điện thoại hoặc email". Ô mật khẩu chỉ hiện khi gõ email (học sinh). Bỏ mục "Tạo tài khoản bằng mã";
  thay bằng dòng "Phụ huynh: nhập số điện thoại đã báo thầy. Chưa vào được thì gọi thầy."
- Bỏ màn: code, register, confirm, scan (và expo-camera), password, new-password; `/p/[code]` → về Đăng nhập.
- Không có con nào → màn "Chưa có con nào gắn với số này" + Gọi thầy + Đăng xuất.
- Cài đặt: bỏ Đổi mật khẩu, bỏ Thêm con khác (thầy thêm trên web). Xoá tài khoản: bấm xác nhận, không mật khẩu.
- Hướng dẫn nhanh 5 thẻ: hiện sau lần đăng nhập phụ huynh đầu tiên trên máy.

## 6. Kiểm tra
- Test máy chủ: đăng nhập chỉ SĐT, số lạ, máy bị chặn, phiên học sinh thu hồi phiên phụ huynh cùng máy, chuông máy mới chỉ một lần,
  thầy thêm phụ huynh (mới / số đã có / quá giới hạn), xoá tài khoản không mật khẩu.
- Test app: màn Đăng nhập (ẩn / hiện mật khẩu), header X-Device-Id, màn chưa có con, xoá tài khoản.
- e2e trang Phụ huynh của thầy.
