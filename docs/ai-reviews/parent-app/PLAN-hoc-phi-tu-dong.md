# Học phí: mã thanh toán 5 phút + tự xác nhận tiền về (15/12/2026)

Trạng thái: **Không làm. Ngày 15/12/2026 chốt bỏ phần thanh toán trong app, thầy ghi học phí thủ công trên web.** Mục 1–8 giữ lại để tham khảo nếu sau này
cần tự xác nhận tiền về.

## 0. Bản đang dùng: thầy ghi tay, app chỉ xem
- **App phụ huynh**: mỗi tháng có số tiền, hạn đóng, đã đóng / còn thiếu bao nhiêu, số buổi đã học, ghi chú của thầy, nút gọi thầy. Đã bỏ tài khoản nhận,
  mã VietQR, nội dung chuyển khoản, nút "Tôi vừa chuyển khoản" (Đợt 4).
- **Web của thầy** (`/teacher/fees`): ghi học phí cho cả lớp, **Đã đóng**, **Nhận một phần** (cộng dồn, đủ thì thành Đã đóng), **Bỏ đánh dấu** (đưa số đã đóng
  về 0), Xoá. Mỗi lần ghi nhận, phụ huynh thấy thông báo trong app. Ghi tiền có kiểm số đã đóng lúc mở trang nên bấm hai lần / hai thầy cùng ghi không bị cộng đôi.
- **Máy chủ**: bỏ `POST children/{id}/fees/{feeId}/claim`, bỏ ba ô tài khoản nhận ở Cài đặt app phụ huynh. Cột `TuitionFee.claimedAt` để lại, không dùng nữa.
- Bản app cài thử trước 15/12/2026 còn nút "Tôi vừa chuyển khoản", bấm vào sẽ báo lỗi → cài bản mới.
- Đã xem và không dùng: payOS, SePay (mục 3), Zypage (trang donate, phía sau vẫn cần SePay / payOS), MoMo (phải có tài khoản doanh nghiệp), đọc email báo số dư MB.

## 1. Yêu cầu
Phụ huynh vào phần học phí → app tạo mã thanh toán sống khoảng 5 phút → chuyển khoản → bấm "Kiểm tra" → chờ một chút → báo
thành công hay chưa.

## 2. Luồng trên app
1. Thẻ học phí tháng chưa đóng có nút **Đóng học phí** → mở màn `fees/pay`.
2. Máy chủ tạo mã riêng cho lần này, app hiện: mã QR, số tiền, số tài khoản, nội dung, đồng hồ 05:00.
   Phụ huynh thường mở app này và app ngân hàng **trên cùng một máy** nên không tự quét được màn hình → phải có
   **Lưu ảnh mã QR** (app ngân hàng chọn ảnh từ thư viện) và **Sao chép** số tài khoản / nội dung / số tiền.
3. Màn đang mở thì tự hỏi máy chủ mỗi 4 giây: tiền về là chuyển sang Thành công, không cần bấm gì.
4. Bấm **Tôi đã chuyển, kiểm tra** → quay vòng tối đa 20 giây (máy chủ hỏi thêm SePay một lần nếu có khoá API) → một trong các kết quả:

| Kết quả | App hiện |
|---|---|
| Đủ tiền | ✓ Đã nhận học phí tháng 12 của An: 1.500.000 đ |
| Thiếu tiền | Đã nhận 1.000.000 đ, còn thiếu 500.000 đ → [Đóng phần còn lại] |
| Chưa thấy tiền | **Chưa thấy tiền về. Nếu đã chuyển, đừng chuyển lại.** Tiền về là app tự báo. → [Kiểm tra lại] [Báo thầy] [Gọi thầy] |
| Lỗi mạng | Chưa kiểm tra được, thử lại |

5. Hết 5 phút: ẩn mã QR, hiện [Tạo mã mới] và [Tôi đã chuyển rồi].

**Không dùng chữ "Thất bại"** khi chưa thấy tiền: ngân hàng có lúc báo chậm vài phút, đọc "thất bại" phụ huynh sẽ chuyển lần hai.

**5 phút chỉ là hạn hiển thị.** Mã VietQR không tự hết hạn phía ngân hàng: ảnh đã lưu vẫn chuyển được sau đó. Máy chủ vẫn nhận và
khớp tiền về muộn, không bao giờ bỏ qua.

## 3. Biết tiền về: SePay
- Tiền vào thẳng tài khoản thầy, SePay đọc biến động số dư rồi gọi web (webhook). SePay không giữ tiền.
- Kết nối trực tiếp với MB, tài khoản cá nhân được. Gói miễn phí 50 giao dịch / tháng, vượt thì tính phí (sepay.vn/bang-gia.html, xem 15/12/2026).
  Tính cả giao dịch không phải học phí → nên dùng tài khoản riêng.
- Webhook: `POST`, JSON `id, gateway, transactionDate, accountNumber, code, content, transferType ("in"/"out"), transferAmount, referenceCode…`;
  xác thực bằng HMAC-SHA256 hoặc `Authorization: Apikey …`; thành công = HTTP 200/201 và body `{"success": true}`; chờ tối đa 30 giây.
  Gửi lại tối đa 7 lần (1, 1, 2, 3, 5, 8, 13 phút) khi không tới được, hoặc khi máy chủ trả lỗi **nếu bật** "Tự động gửi lại khi server trả lỗi".
- API dự phòng: `GET https://my.sepay.vn/userapi/transactions/list` (2 lần / giây), dùng khi bấm Kiểm tra và quét bù.
- Có chế độ Test + "Mô phỏng giao dịch" → thử trọn luồng không cần tiền thật.
- Chưa xác minh (xem lúc đăng ký): cách tính chữ ký HMAC; tài khoản MB cá nhân có bắt dùng tài khoản ảo không.

### 3b. Phương án ưu tiên: payOS (so lại 15/12/2026)
- Miễn phí nhiều hơn, theo bài của chính payOS: tài khoản mới có 600 giao dịch (FREE-100 + PIONEER-500, mọi ngân hàng liên kết); cá nhân dùng
  **MSB hoặc KienlongBank** nhận gói 1.000 giao dịch, hết thì nhận lại, không giới hạn số lần. Hết miễn phí: gói PRO từ 350 đ / giao dịch, trả trước theo năm.
- Cá nhân đăng ký bằng CCCD, tài khoản ngân hàng chính chủ (MB, OCB, KienlongBank, ACB, BIDV, MSB). Tiền vào thẳng tài khoản thầy.
- Có sẵn mã QR theo từng đơn, webhook, API → hợp luồng "một mã cho một lần đóng" hơn SePay.
- Nếu chọn: lớp nhận tiền viết tách (`provider`), mục 4–7 giữ nguyên, chỉ đổi phần tạo mã và kiểm chữ ký webhook.
- **Phải thử trước khi code phần khớp tiền:** tiền về sau khi mã hết hạn, hoặc chuyển sai số tiền, thì payOS có báo không. Không báo → phần
  "tiền về muộn vẫn khớp" ở mục 2 không còn đúng, phải để hạn phía payOS dài hơn 5 phút hiển thị, hoặc thầy duyệt tay.
- Nguồn: payos.vn/bang-gia-payos-2026-goi-mien-phi-goi-pro-va-cach-tinh-phi-tung-giao-dich, payos.vn/cong-thanh-toan-cho-ca-nhan-khong-can-giay-phep-kinh-doanh-dang-ky-5-phut-bang-cccd

## 4. Dữ liệu (migration chỉ thêm)
- `FeePayment { id, feeId, parentId, code @unique, amount, expiresAt, createdAt, paidAt? }`: một lần tạo mã.
  `code` = `TDHT` + 8 ký tự dễ đọc (bỏ 0/O, 1/I/L), không chứa tên học sinh.
- `BankTransaction { id, provider, providerTxId, accountNumber, amount, content, occurredAt, status, feeId?, paymentId?, resolvedById?, createdAt }`,
  `@@unique([provider, providerTxId])`. `status`: MATCHED | UNMATCHED | DUPLICATE | OVERPAID.
- `TuitionFee` giữ nguyên `amount / paidAmount / paidAt`.

## 5. Máy chủ
- `POST children/{id}/fees/{feeId}/payment`: còn mã chưa hết hạn và đúng số tiền còn lại → trả lại mã đó; không thì tạo mới. Số tiền do máy chủ tính.
- `GET children/{id}/fees/{feeId}/payment/{paymentId}`: trạng thái; `?check=1` thì hỏi thêm SePay (tối đa 1 lần / 10 giây / phụ huynh).
- Cả hai đi qua `requireChild` + `canViewBilling` như route `claim`.
- `POST /api/webhooks/sepay`: sai khoá → 401; chưa đặt khoá → 503; lỗi DB → 500 (để SePay gửi lại); còn lại → 200 `{"success": true}`,
  kể cả khi không khớp.
- Khớp tiền (một hàm dùng chung cho webhook, nút Kiểm tra, quét bù), trong một giao dịch DB, khoá dòng học phí:
  1. `transferType` khác "in" hoặc sai số tài khoản → bỏ qua.
  2. `providerTxId` đã có → bỏ qua (webhook gửi lại, hoặc webhook và API cùng thấy).
  3. Tìm mã trong nội dung sau khi bỏ mọi ký tự ngoài A–Z, 0–9 (ngân hàng hay chèn thêm chữ). Không có → thử nội dung kiểu cũ
     `TDHT1226 AN K7MX`; ra đúng một học sinh mới nhận. Không chắc → UNMATCHED, **không đoán**.
  4. Đủ → `paidAmount`, `paidAt`, thông báo "Đã nhận học phí". Thiếu → cộng dồn. Thừa → ghi đóng đủ + OVERPAID. Đã đóng trước đó → DUPLICATE.
  5. UNMATCHED / OVERPAID / DUPLICATE → chuông cho thầy.
- Mã QR: tự tạo theo chuẩn VietQR bằng thư viện `qrcode` có sẵn, bỏ `img.vietqr.io` (hiện đang nhận số tài khoản và tên bé).
- Biến môi trường: `SEPAY_WEBHOOK_KEY`, `SEPAY_API_TOKEN`. Chưa đặt → app giữ nguyên như hiện nay (nội dung CK + "Tôi vừa chuyển khoản").

## 6. Web của thầy (`/teacher/fees`)
- Nhãn "Tự nhận qua ngân hàng" kèm giờ, số tiền. Vẫn tích tay được (tiền mặt).
- Mục **Tiền chưa rõ của ai**: thầy chọn học sinh + tháng, hoặc bấm "Không phải học phí".
- Bỏ đánh dấu "Đã đóng" của khoản ngân hàng đã nhận → hỏi lại trước.

## 7. App, kiểm thử, cửa hàng
- App cần thêm thư viện gốc để lưu ảnh và sao chép (`expo-media-library` hoặc `expo-sharing`, `expo-clipboard`) → **phải build bản mới**.
  Ưu tiên cách không xin thêm quyền Android.
- Test máy chủ: khớp đủ / thiếu / thừa / trùng; webhook gửi hai lần và gửi song song; sai khoá; tiền về sau khi hết 5 phút; nội dung bị ngân hàng
  thêm chữ; mã sai một ký tự; đổi học phí giữa chừng; phụ huynh khác không xem được mã; chuỗi VietQR đúng CRC.
- Test app: đếm ngược, tự chuyển Thành công, câu "đừng chuyển lại", hết hạn, mất mạng.
- Thử thật: SePay Test mode → rồi một lần chuyển 2.000 đ thật vào tài khoản thầy.
- Cửa hàng: chỉ dùng cho học phí **học tại lớp** (học sinh OFFLINE). Không bán khoá online qua QR trong app.
- Trang quyền riêng tư thêm một dòng: thầy nhận biến động số dư qua SePay để xác nhận học phí.

## 8. Cần chốt
1. Dùng payOS (đề xuất, miễn phí rộng hơn) hay SePay?
2. Tài khoản nhận: ngân hàng, số, tên chủ. Có mở tài khoản riêng cho học phí không?
3. Câu "Chưa thấy tiền về, đừng chuyển lại" thay cho "Thất bại"?
4. Chuyển thiếu: cộng dồn như trên?
5. Làm trước hay sau khi đưa app lên kiểm thử kín? Đề xuất: **sau**, để không chậm 14 ngày kiểm thử; cập nhật bản mới trong lúc kiểm thử vẫn được.
