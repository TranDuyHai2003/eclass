# Nội dung điền Google Play Console — app "Thật dễ học Toán"

Soạn 11/12/2026. Dán nguyên văn từng mục. Ảnh nằm cùng thư mục này.

## 1. Tạo ứng dụng (Tạo ứng dụng)
- Tên ứng dụng: **Thật dễ học Toán**
- Ngôn ngữ mặc định: **Tiếng Việt – vi-VN**
- Ứng dụng hay trò chơi: **Ứng dụng**
- Miễn phí hay có phí: **Miễn phí** (đã chọn Miễn phí thì không đổi sang có phí được)
- Tích hai ô cam kết (chính sách nhà phát triển, luật xuất khẩu Hoa Kỳ).
- Tên gói (package name, form mới hỏi ngay lúc tạo ứng dụng): **me.teacherduc.thatdehoctoan**. KHÔNG ĐỔI ĐƯỢC sau lần tải bản build đầu.

## 2. Trang thông tin chính (Bản trình bày trên Cửa hàng chính)
**Tên ứng dụng (≤ 30 ký tự)**
```
Thật dễ học Toán
```
**Mô tả ngắn (≤ 80 ký tự, đang 74)**
```
Phụ huynh xem lịch học, điểm danh, điểm số của con. Học sinh vào học ngay.
```
**Mô tả đầy đủ (≤ 4000 ký tự)**
```
Thật dễ học Toán là app của lớp toán THPT thầy Đức (teacherduc.me), dành cho phụ huynh và học sinh của lớp.

DÀNH CHO PHỤ HUYNH
• Lịch học: mở app là thấy hôm nay con có buổi học không, giờ học, lịch hằng tuần, các buổi lớp nghỉ và học bù.
• Điểm danh: thầy điểm danh xong là app báo ngay con có mặt, đi muộn hay nghỉ. Xem lại từng buổi trong tháng và 6 tháng gần đây.
• Điểm số: điểm trung bình, điểm từng bài, biểu đồ điểm, nhận xét hằng tháng của thầy.
• Bài tập: bài con chưa làm, sắp hết hạn, đang chờ chấm, đã chấm.
• Xin nghỉ cho con: chọn buổi, chọn lý do, thầy duyệt xong app báo lại.
• Nhắn tin với thầy, gọi thầy bằng một nút bấm.
• Học phí từng tháng: số tiền, hạn đóng, đã đóng hay chưa.
• Thông báo khi lớp về muộn, khi có điểm mới, khi thầy gửi thông báo chung.
• Chữ to, nút lớn, dễ dùng cho ông bà. Theo dõi được nhiều con trong một tài khoản.

DÀNH CHO HỌC SINH
• Đăng nhập bằng tài khoản học trên web teacherduc.me và học ngay trong app: bài giảng video, đề kiểm tra, lời giải, bài tập về nhà.
• Thông báo khi thầy chấm xong bài và khi bài sắp hết hạn.

CÁCH BẮT ĐẦU
• Một màn Đăng nhập cho cả nhà: phụ huynh nhập số điện thoại đã đăng ký với thầy, học sinh nhập email tài khoản web. App tự mở đúng phần của từng người.
• Phụ huynh không cần mật khẩu, đăng nhập một lần là app nhớ cho tới khi bấm Đăng xuất. Mỗi lần có máy mới vào, thầy nhận được thông báo.

App không có quảng cáo, không bán dữ liệu. Phụ huynh chỉ thấy thông tin của con mình.
Cần hỗ trợ: gọi hoặc nhắn Zalo cho thầy theo số trong app.
```
**Đồ hoạ**
- Biểu tượng 512×512: `icon-512.png` (xuất từ `mobile/assets/icon.png`).
- Hình ảnh nổi bật 1024×500: `feature-graphic-1024x500.png`.
- Ảnh chụp điện thoại (1080×1920, cần 2–8 ảnh): `1-lich-hoc.png`, `2-diem-danh.png`, `3-diem-so.png`, `4-bai-tap.png`, `5-them.png`, `6-thay-nhan.png`, `7-xin-nghi.png`. Ảnh dùng dữ liệu mẫu (tên giả), không có học sinh thật.

## 3. Thiết lập ứng dụng (Nội dung ứng dụng)
| Mục | Trả lời |
|---|---|
| Chính sách quyền riêng tư | `https://teacherduc.me/privacy` (bản mới cần deploy web trước khi gửi duyệt) |
| Quyền truy cập ứng dụng | **Một số hoặc tất cả chức năng bị hạn chế** → thêm hướng dẫn + tài khoản thử (mục 4) |
| Quảng cáo | **Không**, app không chứa quảng cáo |
| Phân loại nội dung | **Đã gửi 15/12/2026, kết quả 3+ / Mọi người, nhãn "Người dùng tương tác".** Loại: **Mọi loại ứng dụng khác**. Nội dung phải phân loại trong gói cài: **Không**. Người dùng tương tác: **Có** (bình luận bài giảng, chat trong game, nhắn thầy); là nguồn nội dung chính: **Không**; ảnh khoả thân, bạo lực thực tế: **Không**; chặn: **Không**; báo cáo: **Không** (lúc khai, bình luận bài giảng chưa có); kiểm duyệt trò chuyện: **Có**; chỉ bạn bè được mời: **Không**. Nội dung trực tuyến: **Có**. Sản phẩm giới hạn tuổi: **Không**. Vị trí, mua hàng số, tiền mặt / thẻ quà tặng / NFT, trình duyệt: **Không**. Sản phẩm giáo dục: **Có**. **Cần khai lại sau khi bản web có Báo cáo / Chặn bình luận lên chạy thật: đổi chặn → Có, báo cáo → Có, các câu khác giữ nguyên.** Cũng làm lại bảng này khi Tiệm quà có thẻ điện thoại, thẻ mua hàng, tiền mặt |
| Đối tượng mục tiêu | Chọn **13–15, 16–17, 18 trở lên** (học sinh THPT và phụ huynh). KHÔNG chọn nhóm dưới 13. Hỏi "có hấp dẫn trẻ em không": **Không** |
| Ứng dụng tin tức | **Không** |
| Ứng dụng y tế / sức khoẻ | **Không** |
| Tính năng tài chính | **App không có tính năng tài chính** (chỉ hiện học phí lớp học đã đóng hay chưa; không thanh toán trong app, không giữ tiền, không cho vay, không ví) |
| Ứng dụng chính phủ | **Không** |
| ID quảng cáo (Advertising ID) | **Không** dùng |
| An toàn dữ liệu | Xem mục 5 |

## 4. Tài khoản cho người duyệt của Google (Thông tin đăng nhập, tên cũ: Quyền truy cập ứng dụng)
Chọn **Có** (có phần bị hạn chế). Mục này phải xong mới mở được "Đối tượng mục tiêu".

Tạo bằng `scripts/store-review-account.mjs` (xem cách dùng ở đầu tệp; mặc định chỉ xem trước, `--apply` mới ghi, `--remove --apply` xoá sạch):
lớp "Lớp thử Google", một học sinh giả **chỉ xem** (không vào bảng xếp hạng) và một phụ huynh giả gắn với số điện thoại thử.
**Đã tạo trên web thật 15/12/2026** (khoá "LỚP 10 - XPS 2K11"). Trước khi gửi duyệt phải deploy bản có: tài khoản chỉ xem không làm
máy bị chặn phần phụ huynh, và ẩn thảo luận bài giảng trong app.

Khai báo 2 mục: `Parent account` (tên người dùng = số điện thoại thử, mật khẩu: `No password needed`) và `Student account` (email + mật khẩu
script in ra). KHÔNG ghi mật khẩu vào tệp này. Hướng dẫn dán vào Play Console:
```
Parent: enter the phone number in the single login field and tap "Đăng nhập" (Log in). No password or OTP is needed.
Student: enter the email in the same field, then the password. This account is read-only.
All data belongs to a demo class, not real students.
```

## 5. An toàn dữ liệu (Data safety)
- Thu thập hoặc chia sẻ dữ liệu người dùng: **Có**
- Mã hoá khi truyền: **Có** (HTTPS)
- Người dùng yêu cầu xoá dữ liệu được: **Có** — URL: `https://teacherduc.me/privacy#xoa-tai-khoan`
- Tài khoản: **Không tạo tài khoản trong app** (thầy thêm số phụ huynh trên web, học sinh dùng tài khoản web). Vẫn xoá được trong app: Thêm → Tài khoản và cài đặt → Xoá tài khoản

Dữ liệu **thu thập** (không chia sẻ với bên thứ ba; dịch vụ xử lý thay mình như máy chủ, thông báo đẩy, AI không tính là chia sẻ). Mục đích chung: **Chức năng ứng dụng, Quản lý tài khoản**. Tất cả **bắt buộc**, xử lý không tạm thời.

| Loại Google | Mục | Ghi chú |
|---|---|---|
| Thông tin cá nhân | Tên | phụ huynh, học sinh |
| Thông tin cá nhân | Địa chỉ email | học sinh (tài khoản web) |
| Thông tin cá nhân | Số điện thoại | phụ huynh |
| Thông tin cá nhân | Mã nhận dạng người dùng | id tài khoản |
| Tin nhắn | Tin nhắn khác trong ứng dụng | phụ huynh nhắn thầy |
| Ảnh và video | Ảnh | học sinh tự nộp ảnh bài tập trên web (tuỳ chọn) |
| Hoạt động trong ứng dụng | Nội dung khác do người dùng tạo | đơn xin nghỉ, lý do vắng, bài làm |
| Mã thiết bị hoặc mã khác | Mã thiết bị hoặc mã khác | mã nhận thông báo đẩy; mã máy (Android ID / iOS ID cho nhà phát triển) chỉ lưu dạng băm để chặn máy học sinh vào phần phụ huynh, mục đích **Bảo mật, chống gian lận** |

KHÔNG thu thập: vị trí, danh bạ, lịch sử duyệt web, thông tin tài chính (số thẻ, tài khoản ngân hàng), sức khoẻ, âm thanh, tệp, nhật ký lỗi gửi bên ngoài.

## 6. Phát hành
- Quốc gia: **chỉ Việt Nam**.
- Kiểm thử kín (Closed testing) → tạo danh sách email người thử (≥ 12 Gmail, dùng được Android) → gửi đường link tham gia. Giữ đủ 12 người trong 14 ngày liền, sau đó "Đăng ký quyền truy cập bản phát hành công khai".
- Ghi chú phát hành bản đầu:
```
Bản đầu tiên: lịch học, điểm danh, điểm số, bài tập, xin nghỉ, nhắn thầy, học phí, thông báo; học sinh đăng nhập tài khoản web để học trong app.
```

## 7. Việc cần trước khi tải bản build đầu tiên
1. Thầy đồng ý deploy web (API app Đợt 2–4, chế độ học sinh, trang quyền riêng tư mới).
2. ~~Tạo tài khoản Expo, chạy `eas init`~~ — xong 11/12/2026: dự án `@haiduytran2003/thatdehoctoan`, projectId trong app.json. Quyền Android chỉ còn Internet, rung (+ thông báo từ expo-notifications); từ 13/12 bỏ hẳn máy ảnh trên Android; đã chặn ghi âm và quyền bộ nhớ cũ.
3. Tạo dự án Firebase (miễn phí) → thêm app Android tên gói trên → tải `google-services.json`; tải khoá tài khoản dịch vụ FCM v1 lên Expo (để gửi thông báo đẩy).
4. `eas build -p android --profile production` → tệp .aab → tải lên Kiểm thử kín.
5. Thử trên điện thoại thật trước khi mời 12 người thử.
