# App phụ huynh — Đợt 2 + Đợt 3 (bản 5, 10/12/2026)

> **Trạng thái:** đã code + kiểm thử xong (10/12/2026), chưa push / chưa deploy, chờ thầy duyệt. Mục 7 ghi bộ test; mục 8 là việc cần tài khoản. Đợt 1 đã xong (PLAN.md). Bản này gom Đợt 2 (push, xin nghỉ, biểu đồ, nhận xét, thông báo của thầy)
> và Đợt 3 (nghỉ lễ / học bù, học phí, nhắn tin) thành một đợt "bản đầy đủ" theo yêu cầu 10/12. Mọi quy tắc của PLAN.md (chữ to, câu
> ngắn, không suy ra "vắng", API chỉ thêm trường, bảng riêng không đụng User/NextAuth) vẫn áp dụng.

## 1. Đã chốt ngày 10/12 (thầy / anh Hải)

| Việc | Chốt | Hệ quả trong code |
|---|---|---|
| Đối tượng | **Chỉ học sinh học tại lớp (OFFLINE)** | Không tạo được mã cho học sinh online; trang Phụ huynh của thầy chỉ liệt kê học sinh offline. App giữ nhánh ONLINE để không hỏng nếu đã liên kết từ trước, nhưng không có luồng mới. |
| Ai tạo mã | **Chỉ thầy** | Bỏ thẻ "Mã cho phụ huynh" ở Hồ sơ học sinh và 2 action của học sinh. |
| Tên app | **Thật dễ học Toán** (`thatdehoctoan`) | `app.json`: name, slug, scheme, gói `me.teacherduc.thatdehoctoan`. |
| Icon | Lấy logo web (`public/logo.png`) | Sinh icon 1024, Android adaptive (nền `#EBF3FF`), splash. |
| Nền tảng | Cả Android + iOS, tài khoản store tạo sau | Không chặn việc code; mục 8 ghi việc cần tài khoản. |
| Phạm vi | **Làm hết Đợt 2 + Đợt 3** | Bản này. |

Google Play với tài khoản **cá nhân** tạo sau 11/2023 bắt buộc có đợt thử kín (closed testing) đủ số người thử trong 14 ngày liên tục rồi mới được xin lên bản chính thức (20 người; Google có thông báo hạ xuống 12 trong năm 2025 — kiểm tra lại con số trên Play Console lúc đăng ký). Tài khoản **tổ chức** (cần mã D-U-N-S, miễn phí) không phải qua bước này. Người thử có thể là phụ huynh lớp thử nghiệm + người nhà; đây cũng chính là 2 tuần thử của giai đoạn 6.

## 2. Tham khảo nghiệp vụ (để chọn cách làm)

| App | Lấy gì |
|---|---|
| ClassDojo | Nhắn tin 1-1 giữa phụ huynh và giáo viên, **giờ yên lặng** (không đẩy thông báo đêm), thông báo chung của lớp có "đã xem", phụ huynh tự báo nghỉ |
| vnEdu Connect / eNetViet / SMAS | Xin nghỉ trong app → giáo viên duyệt, nhận xét định kỳ theo tháng, thông báo đẩy khi có điểm / điểm danh |
| Easy Klass / EDU Member (lớp dạy thêm) | Học phí theo tháng: số tiền, đã đóng/chưa, nhắc trước hạn; lịch nghỉ lễ / học bù |
| Bloomz / Remind | Trung tâm thông báo trong app (đọc lại được khi lỡ tắt), số chưa đọc trên tab |

Quyết định từ đó: (1) mọi push đều **có bản ghi trong app** (màn "Thông báo") để không mất; (2) **giờ yên lặng 21:30–06:30**: thông báo sinh ra trong giờ này được gửi lúc 06:30; (3) nhắn tin là **một luồng cho mỗi phụ huynh** (như Zalo), không phải mỗi con một luồng — thầy thấy tên các con ngay trong luồng; (4) xin nghỉ là **đơn**, thầy duyệt, ngày duyệt được điền sẵn "Nghỉ có phép" khi điểm danh; (5) học phí chỉ **ghi nhận và nhắc**, không thanh toán trong app.

## 3. Tính năng và luồng

### 3.1 Thông báo đẩy (push) + trung tâm thông báo
- App đăng ký Expo push token khi đăng nhập xong (và mỗi lần mở app nếu token đổi): `POST /devices {expoToken, platform}`. Đăng xuất / xoá tài khoản → xoá token của máy đó.
- Mỗi sự kiện tạo **một dòng `ParentNotification`** cho từng phụ huynh liên quan (tiêu đề, nội dung, `data` để mở đúng màn, `readAt`), rồi gửi push qua Expo Push API. Dòng này là nguồn của màn "Thông báo" trong app (chuông ở Trang chính, số chưa đọc).
- Sự kiện: thầy lưu điểm danh (chỉ Đi muộn / Nghỉ có phép / Nghỉ không phép, và chỉ khi trạng thái **đổi**), con có điểm bài trên web, thầy chấm BTVN, thầy đăng thông báo, thầy viết nhận xét, thầy duyệt / từ chối đơn xin nghỉ, lịch thay đổi (nghỉ / học bù), học phí mới hoặc sắp tới hạn (3 ngày trước, 1 lần), thầy nhắn tin, sắp hết hạn bài (18:00 hôm trước, 1 lần / bài).
- Giờ yên lặng 21:30–06:30 (giờ VN): thông báo tạo trong giờ này có `sendAfter` = 06:30 hôm sau; **trừ** tin nhắn của thầy và đơn xin nghỉ (thầy chủ động, gửi ngay).
- Gửi: hàng đợi trong bảng (`sentAt` null) → `sweepPush()` gửi theo lô 100 tới `https://exp.host/--/api/v2/push/send`, token `DeviceNotRegistered` bị xoá. `sweepPush` chạy (a) ngay sau sự kiện (không chờ, `after()`), (b) tự động **tối đa 1 lần / 5 phút** nhân lúc có request API bất kỳ, (c) `GET /api/cron/parent-push?key=CRON_SECRET` cho Heroku Scheduler (10 phút) khi có tài khoản. Không có Scheduler thì (a)+(b) đã đủ cho lớp vài chục phụ huynh.
- Chưa có `projectId` EAS thì app không lấy được token: app bỏ qua, mọi thứ khác vẫn chạy.

### 3.2 Xin nghỉ (phụ huynh → thầy duyệt)
- Ở tab Đi học: nút **"Xin nghỉ cho con"** → chọn ngày (chỉ ngày **có buổi tại lớp** trong 30 ngày tới, không chọn quá khứ, không trùng ngày đã nghỉ lễ), lý do nhanh (Con ốm / Việc gia đình / Lý do khác + ô ghi thêm ≤ 200 ký tự) → gửi. Mỗi ngày một đơn. Đang chờ thì rút lại được.
- Thầy: trang Điểm danh hiện dải "N đơn xin nghỉ chờ duyệt" + bảng đơn (lớp, ngày, con, lý do) với nút Đồng ý / Không đồng ý (+ lời nhắn). Khi mở điểm danh ngày có đơn **đã duyệt**, học sinh đó được điền sẵn **Nghỉ có phép** và ghi chú "Xin nghỉ: …"; đơn chờ duyệt hiện nhãn vàng cạnh tên.
- Phụ huynh nhận push khi thầy quyết; đơn hiện ở tab Đi học (mục "Đơn xin nghỉ") và trên lịch tháng (ngày tương lai có đơn: viền xanh chữ "Xin nghỉ").

### 3.3 Thông báo của thầy (announcement)
- Thầy: trang **/teacher/announcements**: soạn tiêu đề (≤ 120) + nội dung (≤ 2000), gửi **tất cả lớp** hoặc **một lớp**, ghim (tối đa 1 ghim mỗi lớp hiện ở Trang chính của app). Sửa / xoá được; xoá thì app không hiện nữa. Thấy "đã xem x/y phụ huynh".
- App: Trang chính hiện thẻ thông báo ghim / mới nhất chưa đọc; tab **Thầy nhắn** → nút "Thông báo chung" → danh sách; mở là đánh dấu đã xem.

### 3.4 Nhận xét định kỳ
- Thầy: trang Phụ huynh (/teacher/parents) có nút **"Nhận xét"** ở mỗi học sinh → tháng (mặc định tháng này) + nội dung ≤ 1000; sửa được trong 7 ngày (sau đó tạo bản mới). Có "Nhận xét cả lớp tháng này" để đi lần lượt từng em.
- App: Trang chính thẻ "Thầy nhận xét tháng 12" (mới nhất, 3 dòng + Xem hết); màn danh sách nhận xét theo tháng; push khi có.

### 3.5 Biểu đồ (app)
- Bài và điểm: đường **điểm theo thời gian** (điểm cao nhất mỗi đề, theo ngày nộp, 10 đề gần nhất) + trung bình.
- Đi học: cột **6 tháng gần nhất** (có đi học / muộn / có phép / không phép). Dữ liệu từ `GET /children/{id}/attendance/history` (6 tháng đếm sẵn).
- Vẽ bằng `react-native-svg` (đã có), không thêm thư viện. Mỗi biểu đồ có câu chữ tóm tắt bên dưới (người không đọc biểu đồ vẫn hiểu).

### 3.6 Nghỉ lễ / học bù / đổi buổi (ngoại lệ lịch)
- Bảng `SessionOverride`: `classId, day, kind (CANCELLED | EXTRA), startTime?, endTime?, mode?, note`. "Đổi buổi" = CANCELLED ngày cũ + EXTRA ngày mới (thầy làm trong một form "Dời buổi").
- Thầy: tab Lịch học có mục **"Nghỉ / học bù"**: danh sách sắp tới + form (ngày, loại, giờ, ghi chú); xoá được. Áp dụng cho **mọi lớp** một lần (nghỉ lễ) hoặc một lớp.
- Ảnh hưởng: `nextSession`, `sessionsOnDay`, `unmarkedScheduledDays` đều nhận `overrides`; app lịch tháng tô ngày nghỉ ("Nghỉ") và ngày học bù ("Học bù"); câu "Hôm nay" nói "Hôm nay lớp nghỉ (lý do)"; push "Lịch thay đổi" cho phụ huynh lớp đó khi thầy thêm ngoại lệ ≤ 14 ngày tới.

### 3.7 Học phí
- Bảng `TuitionFee`: `studentId, month, amount, paidAmount, dueDay (YYYY-MM-DD), note, paidAt`. Trạng thái tính: `paid` (paidAmount ≥ amount) / `due_soon` (≤ 3 ngày) / `overdue` / `unpaid`.
- Thầy: trang **/teacher/fees**: chọn lớp + tháng → bảng học sinh (số tiền, hạn, đã đóng, ghi chú); "Áp dụng số tiền + hạn cho cả lớp"; đánh dấu đã đóng (một chạm, điền `paidAt`). Tổng đã thu / chưa thu.
- App: Tài khoản → "Học phí" (danh sách tháng, trạng thái, số tiền định dạng 1.500.000 ₫); Trang chính: dòng Cần chú ý màu vàng khi sắp hạn / đỏ khi quá hạn. Push khi thầy tạo phí và 3 ngày trước hạn. Không có thanh toán trong app; có câu "Đóng tiền trực tiếp cho thầy hoặc chuyển khoản theo hướng dẫn của thầy" + ghi chú của thầy.

### 3.8 Nhắn tin phụ huynh ↔ thầy
- `MessageThread` (một luồng / phụ huynh) + `Message` (`senderType PARENT | TEACHER`, text ≤ 2000, `readAt`). Chưa có ảnh (đợt sau).
- Thầy: trang **/teacher/messages**: danh sách luồng (tên phụ huynh, các con, lớp, tin cuối, số chưa đọc) + khung chat; trả lời; mẫu câu nhanh. Chuông web của thầy có thông báo "Tin nhắn mới".
- App: tab **Thầy nhắn** = khung chat (ô nhập + gửi, tin của thầy bên trái). Tải mới mỗi 15 giây khi đang mở, kéo để tải cũ hơn (phân trang `before`). Push khi thầy nhắn (gửi ngay, không chờ giờ yên lặng). Số chưa đọc trên tab.
- Giới hạn: 30 tin / 15 phút mỗi phụ huynh.

### 3.9 Điều chỉnh app (5 tab)
Trang chính · Đi học · Bài và điểm · **Thầy nhắn** · Tài khoản. Chuông Thông báo ở góc Trang chính (số chưa đọc). Hướng dẫn nhanh thêm 1 thẻ "Thầy nhắn và Xin nghỉ".

## 4. Dữ liệu mới (Prisma, migration tay `20261210000000_parent_app_v2`)

```
ParentDevice      id parentId expoToken@unique platform appVersion lastSeenAt createdAt
ParentNotification id parentId studentId? type title body data(Json) createdAt sendAfter sentAt? readAt? pushError?   @@index([parentId, createdAt]) @@index([sentAt, sendAfter])
Announcement      id title body classId? pinned createdById createdAt updatedAt deletedAt?   @@index([classId, createdAt])
AnnouncementRead  announcementId parentId readAt   @@id([announcementId, parentId])
LeaveRequest      id studentId parentId day reason note status(PENDING|APPROVED|REJECTED|CANCELLED) teacherNote decidedById decidedAt createdAt updatedAt   @@unique([studentId, day]) @@index([status, day])
StudentRemark     id studentId period(YYYY-MM) content createdById createdAt updatedAt   @@index([studentId, period])
SessionOverride   id classId day kind(CANCELLED|EXTRA) startTime? endTime? mode? note createdById createdAt   @@unique([classId, day, kind])
TuitionFee        id studentId month amount paidAmount dueDay? note paidAt? createdById updatedById createdAt updatedAt   @@unique([studentId, month]) @@index([month])
MessageThread     id parentId@unique lastMessageAt parentUnread teacherUnread createdAt
Message           id threadId senderType(PARENT|TEACHER) senderId text createdAt readAt?   @@index([threadId, createdAt])
```
`User` không đổi. `Parent` thêm quan hệ ngược. Xoá phụ huynh → cascade hết.

## 5. API mới (`/api/m/v1`, cùng quy tắc PLAN mục 7)

| Route | Việc |
|---|---|
| `POST /devices` · `DELETE /devices` | đăng ký / gỡ token push của máy |
| `GET /notifications?before=` · `POST /notifications/read {ids|all}` | trung tâm thông báo, số chưa đọc trong `/me` (`unread: {notifications, messages}`) |
| `GET /announcements` · `POST /announcements/{id}/read` | thông báo của thầy (lớp của các con + chung) |
| `GET /children/{id}/leaves` · `POST /children/{id}/leaves` · `DELETE /children/{id}/leaves/{leaveId}` | đơn xin nghỉ; `GET` kèm `allowedDays` (30 ngày tới có buổi tại lớp) |
| `GET /children/{id}/remarks` | nhận xét theo tháng |
| `GET /children/{id}/attendance/history` | 6 tháng đếm sẵn cho biểu đồ |
| `GET /children/{id}/fees` | học phí các tháng |
| `GET /messages?before=` · `POST /messages {text}` · `POST /messages/read` | nhắn tin |
| `GET /children/{id}/attendance` (có sẵn) | thêm `overrides` trong `schedule` và `leaves` của tháng |
| `GET /children/{id}/summary` (có sẵn) | thêm `remark` mới nhất, `announcement` ghim/chưa đọc, `fee` cần chú ý, `unread` |

## 6. Web thầy
- `/teacher/attendance`: dải + bảng đơn xin nghỉ; roster điền sẵn Nghỉ có phép; tab Lịch học thêm "Nghỉ / học bù".
- `/teacher/parents`: chỉ học sinh offline; nút Nhận xét; cột "App" (đã cài / chưa).
- `/teacher/announcements`, `/teacher/fees`, `/teacher/messages`: trang mới. Menu Quản lý của thầy thêm 3 mục.
- Chuông web của thầy: tin nhắn mới, đơn xin nghỉ mới (dùng bảng `Notification` sẵn có).

## 7. Kiểm thử
- Logic thuần: `tests/attendance-schedule.test.ts` (ngoại lệ), `tests/parent-app-v2.test.ts` (push: giờ yên lặng, dedupe, token hỏng; xin nghỉ: ngày hợp lệ, duyệt → điền sẵn; học phí: trạng thái; nhắn tin: phân trang, chưa đọc; thông báo: phạm vi lớp; quyền: phụ huynh khác không thấy).
- e2e web: `tests/e2e/parent-app-v2.e2e.mjs` (8 bước, trong `npm run test:e2e`): tab Xin nghỉ duyệt kèm lời nhắn → DB + hàng đợi push, ngày duyệt điền sẵn "Nghỉ có phép", ngoại lệ lịch (thêm → lịch tháng tô nghỉ → xoá), nhận xét, thông báo chung (gửi / sửa / xoá mềm, đếm đã xem), học phí (ghi → sắp hạn → đã đóng), tin nhắn (chưa đọc → trả lời), menu; mỗi trang kiểm lỗi JS + tràn khung máy tính / điện thoại.
- App: `mobile/__tests__/v2-pure.test.ts` (8: hrefOf, lịch ngày nghỉ / học bù, câu tóm tắt biểu đồ, nhóm tin theo ngày, học phí) + `v2-screens.test.tsx` (6: Thầy nhắn gửi + đã đọc, Thông báo đọc hết + mở đúng màn + đổi con, Đi học xin nghỉ + rút đơn + lịch nghỉ + biểu đồ, Trang chính thẻ mới + chuông, Học phí); tổng 86 test Jest. Maestro `maestro/04-messages-leave.yaml`.
- Kết quả 10/12: web `npm test` 1871 (2 lỗi do bộ v2 tạo bài không gắn lớp lọt sang bộ parent-api chạy song song → đã gắn lớp), tsc + eslint sạch; e2e attendance / parents / parent-app-v2 đều xanh trên `next dev -p 3061`; app tsc + eslint sạch, 86/86.
- Lỗi đáng nhớ: component "use client" import hằng số từ `lib/parent-app/leaves|overrides|remarks` (có `prisma`) → Prisma bị đóng gói vào trình duyệt, trang Điểm danh + Phụ huynh vỡ ("reading 'datamodel'") → hằng số dùng chung chuyển sang `lib/parent-app/shared.ts` (không import Prisma).
- Dữ liệu xem thử: `node --require ./tests/setup/register.cjs tests/e2e/seed-parent-demo.ts` tạo thêm phụ huynh mẫu 0912345678 / matkhau123 (mẹ của An + Bình) kèm đơn nghỉ, lịch nghỉ / học bù, nhận xét, thông báo, học phí, tin nhắn.

## 8. Việc cần tài khoản (làm sau, không chặn code)
`eas init` (projectId → push token thật), Apple Team ID + SHA-256 chứng chỉ cho deep link, Heroku Scheduler cho `cron/parent-push`, `CRON_SECRET` + `EXPO_ACCESS_TOKEN` (tuỳ chọn) trên Heroku.
