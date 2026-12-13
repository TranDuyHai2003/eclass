# Nội dung điền Google Play Console — app "Thật dễ học Toán"

Soạn 11/12/2026. Dán nguyên văn từng mục. Ảnh nằm cùng thư mục này.

## 1. Tạo ứng dụng (Tạo ứng dụng)
- Tên ứng dụng: **Thật dễ học Toán**
- Ngôn ngữ mặc định: **Tiếng Việt – vi-VN**
- Ứng dụng hay trò chơi: **Ứng dụng**
- Miễn phí hay có phí: **Miễn phí** (đã chọn Miễn phí thì không đổi sang có phí được)
- Tích hai ô cam kết (chính sách nhà phát triển, luật xuất khẩu Hoa Kỳ).
- Tên gói (package name, nhập khi tải bản build đầu tiên): **me.teacherduc.thatdehoctoan**. KHÔNG ĐỔI ĐƯỢC sau lần tải đầu.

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
• Học phí từng tháng, mã QR chuyển khoản và nút báo "Tôi vừa chuyển khoản".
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
| Phân loại nội dung | Email: email liên hệ. Danh mục: **Tất cả các loại khác** (không phải trò chơi). Bạo lực, tình dục, ngôn từ, chất cấm, cờ bạc: **Không** hết. Người dùng tương tác với nhau: **Có** (phụ huynh nhắn tin với thầy; không có trò chuyện công khai). Chia sẻ vị trí: **Không**. Mua hàng kỹ thuật số: **Không**. Kết quả dự kiến: 3+ / Mọi người (có thể kèm nhãn "Người dùng tương tác") |
| Đối tượng mục tiêu | Chọn **13–15, 16–17, 18 trở lên** (học sinh THPT và phụ huynh). KHÔNG chọn nhóm dưới 13. Hỏi "có hấp dẫn trẻ em không": **Không** |
| Ứng dụng tin tức | **Không** |
| Ứng dụng y tế / sức khoẻ | **Không** |
| Tính năng tài chính | **App không có tính năng tài chính** (chỉ hiện học phí lớp học và mã QR chuyển khoản của ngân hàng; không giữ tiền, không cho vay, không ví) |
| Ứng dụng chính phủ | **Không** |
| ID quảng cáo (Advertising ID) | **Không** dùng |
| An toàn dữ liệu | Xem mục 5 |

## 4. Tài khoản cho người duyệt của Google (Quyền truy cập ứng dụng)
Cần tạo trên **production** (cần thầy đồng ý vì ghi dữ liệu thật):
- Một lớp thử "Lớp thử Google" với 1 học sinh giả, vài buổi điểm danh, 2–3 bài có điểm.
- Một số điện thoại phụ huynh giả, thầy thêm cho học sinh giả đó ở trang Phụ huynh (phụ huynh không có mật khẩu).
- Một tài khoản học sinh web cho chế độ học sinh.
Hướng dẫn dán vào Play Console:
```
Phụ huynh: mở app → ô "Số điện thoại hoặc email": <SĐT thử> → Đăng nhập (không cần mật khẩu).
Lưu ý: dùng máy chưa từng đăng nhập tài khoản học sinh, vì máy đã vào tài khoản học sinh sẽ không vào được phần phụ huynh.
Học sinh: mở app → ô "Số điện thoại hoặc email": <email thử> · Mật khẩu: <mật khẩu thử>.
Dữ liệu là lớp thử, không phải học sinh thật.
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
