# App phụ huynh (Android + iOS) — kế hoạch chi tiết (09/12/2026)

> **Trạng thái:** đã code xong giai đoạn 1–5 (09/12/2026); còn giai đoạn 6–7 cần thầy (máy thật, tài khoản store). Tiến độ ghi ở bảng mục 13.
> - Bản 1 (09/12): danh sách tính năng theo đợt. Thầy chốt theo toàn bộ đề xuất.
> - Bản 2 (09/12): viết lại chi tiết theo yêu cầu "app cho phụ huynh tuyệt đối không được lỗi" — luồng web ↔ app, quy tắc số liệu, giao diện từng màn, tình huống lỗi, kiểm thử, phát hành.
>
> - Bản 3 (09/12): thầy chốt toàn bộ mục 14. Thêm **lịch học cố định theo tuần** vào Đợt 1, số liên hệ và trang **Cài đặt app phụ huynh** trên web. Đồng ý dùng Sentry.
> - Bản 4 (09/12): làm lại giao diện cho **phụ huynh ít dùng công nghệ** theo yêu cầu của thầy: bắt đầu từ phiếu mã (quét QR), 4 mục thay cho 5 tab, Trang chính trả lời "hôm nay con thế nào, có gì cần chú ý", chỉnh cỡ chữ trong app, lời lẽ đời thường (mục 8, 14b). Chờ thầy xem bản mẫu rồi chốt.
>
> Bản mẫu giao diện (bấm thử được, chỉ chủ tài khoản mở được cho tới khi chia sẻ): https://claude.ai/artifact/FgJpfbqU6wNAifBC7Hxae8 — bên trái mô phỏng web của thầy (Các màn app, Điểm danh, Lịch học, Phụ huynh, Cài đặt app), bên phải là app (32 màn, bấm qua lại như app thật). Các thay đổi kỹ thuật so với bản 1 nằm ở mục 2.

---

## 1. Mục tiêu và nguyên tắc

Phụ huynh cài app trên điện thoại để biết **con có đi học không, con làm bài thế nào, con còn nợ bài gì**.
Mọi số liệu lấy thẳng từ web teacherduc.me. Không nhập lại, không có database thứ hai.

**Năm nguyên tắc "không lỗi"**

1. **Một nguồn sự thật.** App không tự tính điểm hay hạn nộp. Server tính bằng chính các hàm web đang dùng (mục 5), app chỉ hiển thị.
   Số trên app phải **khớp từng chữ số** với số thầy thấy trên web.
2. **Tách biệt với web hiện tại.** Phụ huynh là bảng riêng, đăng nhập riêng, API riêng (`/api/m/v1`).
   Nếu app hay API phụ huynh có lỗi thì web của học sinh và thầy không bị ảnh hưởng, và ngược lại.
3. **Chỉ đọc.** Ở Đợt 1, app không ghi gì vào dữ liệu học tập. Việc ghi duy nhất là tài khoản phụ huynh và liên kết con.
4. **Không bao giờ để màn hình trắng hay hiện số sai.** Mỗi màn có đủ trạng thái: đang tải, trống, lỗi mạng, hết phiên, liên kết bị gỡ, cần cập nhật, bảo trì (mục 9).
   Không chắc số đúng thì hiện "đang cập nhật" chứ không hiện số.
5. **Phát hành từ từ.** Trước khi lên store đại trà, chạy thử 2 tuần với 5–10 phụ huynh. Có cơ chế bắt cập nhật bản mới và vá lỗi nhanh (mục 12).

## 2. Thay đổi so với bản 1 (lý do kỹ thuật)

| Bản 1 | Bản 2 | Lý do |
|---|---|---|
| Thêm `PARENT` vào `Role` của `User` | **Bảng riêng `Parent`**, không đụng `User` | Code hiện có khoảng 98 chỗ `role !== "ADMIN"/"TEACHER"` ngầm hiểu "không phải giáo viên thì là học sinh", và nhiều truy vấn `prisma.user.findMany` không lọc role (trang quản lý người dùng, mã quà…). Dùng bảng riêng thì không thể làm vỡ web, và không cần sửa NextAuth. |
| "Thông báo của thầy" trong app | **"Hoạt động gần đây"** tự sinh từ dữ liệu (vắng học, có điểm, BTVN được chấm). Thông báo thầy tự soạn chuyển sang Đợt 2 | Đợt 1 không cần thêm màn soạn thông báo cho thầy. Dòng hoạt động luôn khớp dữ liệu vì nó *được tính từ* dữ liệu. |
| Lưu cache trên máy để Đợt 3 | **Đợt 1** đã giữ dữ liệu lần trước để xem khi mất mạng | Rẻ (thư viện có sẵn) mà tránh được màn trắng khi mạng yếu, đúng nguyên tắc 4. |
| (chưa có) | Cơ chế **bắt cập nhật app** và **chế độ bảo trì** | App đã cài trên máy phụ huynh không sửa được ngay. Cần nút "tắt khẩn cấp" và bắt cập nhật khi API đổi. |
| Lịch học để Đợt 3 | **Lịch cố định theo tuần lên Đợt 1** (bản 3). Nghỉ lễ, học bù, đổi một buổi lẻ vẫn để Đợt 3. | Nhỏ (1 bảng + 1 màn sửa), mà giúp phụ huynh biết buổi tới và giúp thầy không sót buổi điểm danh. |
| (chưa có) | **Web là CMS của app** — không làm CMS riêng. Thêm trang **Cài đặt app phụ huynh** (bản 3) | App không lưu dữ liệu riêng. Mọi thứ thầy chỉnh trên web, app thấy ở lần mở sau (mục 8.5). |

---

## 3. Bức tranh tổng thể

```
   THẦY (web)                         HỌC SINH (web)                    PHỤ HUYNH (app)
   ─────────                          ──────────────                    ───────────────
   Điểm danh buổi học  ─┐             Làm đề, nộp BTVN ảnh ─┐           Xem điểm danh, điểm,
   Chấm tự luận, BTVN  ─┤             Lấy mã cho phụ huynh ─┤           BTVN, hoạt động
   Đặt hạn nộp         ─┤                                   │                  ▲
   Tạo mã liên kết     ─┤                                   │                  │ HTTPS, chỉ đọc
                        ▼                                   ▼                  │ Bearer tdp_...
              ┌──────────────────────────────────────────────────┐   ┌───────────────────┐
              │        Next.js trên Heroku (teacherduc.me)        │◀──│  /api/m/v1/*      │
              │  trang web cũ (NextAuth)   │   API phụ huynh mới   │   │  (lib/parent-api) │
              └──────────────────────────────────────────────────┘   └───────────────────┘
                                      │ Prisma
                                      ▼
                         PostgreSQL (một database duy nhất)
          bảng cũ: User, StudyClass, Test, StudentAttempt, HomeworkSubmission, ...
          bảng mới: Parent, ParentLink, ParentLinkCode, ParentSession,
                    ClassSession, Attendance
```

- Web và app đọc chung một database. Thầy lưu điểm danh xong thì lần mở app tiếp theo phụ huynh thấy ngay (Đợt 2 có thêm push).
- App **không** kết nối thẳng database, **không** dùng cookie của web, **không** gọi các server action của web.

---

## 4. Dữ liệu mới (Prisma)

> Tất cả bảng đều mới, không đổi cột nào của bảng cũ, nên migration an toàn và gỡ được.
> Riêng `User` và `StudyClass` chỉ thêm quan hệ ngược (không thêm cột).

```prisma
/// Phụ huynh — tài khoản RIÊNG, không phải User, không đăng nhập web
model Parent {
  id            String          @id @default(cuid())
  name          String
  /// Số điện thoại chuẩn hoá "0912345678" (10 số, đầu 0), dùng để đăng nhập
  phone         String          @unique
  passwordHash  String          // bcrypt cost 10, giống actions/register.ts
  createdAt     DateTime        @default(now())
  updatedAt     DateTime        @updatedAt
  links         ParentLink[]
  sessions      ParentSession[]
}

/// Phụ huynh ↔ con. Một con tối đa 4 phụ huynh; một phụ huynh tối đa 6 con.
model ParentLink {
  id         String   @id @default(cuid())
  parentId   String
  studentId  String
  /// "Bố" | "Mẹ" | "Ông" | "Bà" | "Người giám hộ" — hiện cho thầy và con thấy
  relation   String
  createdAt  DateTime @default(now())
  parent     Parent   @relation(fields: [parentId], references: [id], onDelete: Cascade)
  student    User     @relation("ParentLinks", fields: [studentId], references: [id], onDelete: Cascade)
  @@unique([parentId, studentId])
  @@index([studentId])
}

/// Mã liên kết — chỉ lưu bản băm. Tạo mã mới thì mã cũ chưa dùng của học sinh đó hết hiệu lực.
model ParentLinkCode {
  id          String    @id @default(cuid())
  studentId   String
  codeHash    String    @unique   // SHA-256 của mã đã chuẩn hoá (bỏ gạch, viết hoa)
  createdById String              // thầy hoặc chính học sinh
  expiresAt   DateTime            // +7 ngày
  usedAt      DateTime?
  revokedAt   DateTime?
  createdAt   DateTime  @default(now())
  student     User      @relation("ParentLinkCodes", fields: [studentId], references: [id], onDelete: Cascade)
  @@index([studentId])
}

/// Phiên đăng nhập trên một máy (giống ApiKey của /api/v1: chỉ lưu SHA-256)
model ParentSession {
  id          String    @id @default(cuid())
  parentId    String
  tokenHash   String    @unique
  prefix      String              // 12 ký tự đầu "tdp_xxxxxxxx" để nhận diện
  deviceName  String?             // "iPhone 13", "Samsung A15"
  appVersion  String?
  lastUsedAt  DateTime  @default(now())
  expiresAt   DateTime            // 90 ngày, tự gia hạn khi còn < 60 ngày và có dùng
  revokedAt   DateTime?
  createdAt   DateTime  @default(now())
  parent      Parent    @relation(fields: [parentId], references: [id], onDelete: Cascade)
  @@index([parentId])
}

/// Một buổi học của một lớp (chỉ lớp có học sinh OFFLINE)
model ClassSession {
  id          String       @id @default(cuid())
  classId     String
  /// Ngày theo GIỜ VIỆT NAM dạng "YYYY-MM-DD" — dùng chuỗi để không bao giờ lệch múi giờ
  day         String
  /// Ca trong ngày, mặc định 1 (dự phòng lớp học 2 ca/ngày — mục 14)
  slot        Int          @default(1)
  note        String?
  createdById String
  updatedById String?
  createdAt   DateTime     @default(now())
  updatedAt   DateTime     @updatedAt
  studyClass  StudyClass   @relation(fields: [classId], references: [id], onDelete: Cascade)
  attendances Attendance[]
  @@unique([classId, day, slot])
  @@index([classId, day])
}

enum AttendanceStatus {
  PRESENT          // Có mặt
  LATE             // Đi muộn
  ABSENT_EXCUSED   // Vắng có phép
  ABSENT_UNEXCUSED // Vắng không phép
}

model Attendance {
  id          String           @id @default(cuid())
  sessionId   String
  studentId   String
  status      AttendanceStatus
  note        String?          // tối đa 200 ký tự, PHỤ HUYNH THẤY ĐƯỢC
  markedById  String
  createdAt   DateTime         @default(now())
  updatedAt   DateTime         @updatedAt
  session     ClassSession     @relation(fields: [sessionId], references: [id], onDelete: Cascade)
  student     User             @relation("Attendances", fields: [studentId], references: [id], onDelete: Cascade)
  @@unique([sessionId, studentId])
  @@index([studentId])
}

enum ClassMode {
  ONLINE
  OFFLINE
}

/// Lịch học cố định theo tuần của lớp (bản 3). Mỗi dòng là một buổi trong tuần.
/// Đợt 1 KHÔNG có ngoại lệ (nghỉ lễ, học bù, đổi buổi lẻ) — để Đợt 3.
model ClassSchedule {
  id          String     @id @default(cuid())
  classId     String
  /// 1 = Thứ 2 … 6 = Thứ 7, 7 = Chủ nhật (theo giờ VN)
  weekday     Int
  /// "HH:mm" giờ VN, ví dụ "19:00"; endTime > startTime, cùng ngày
  startTime   String
  endTime     String
  /// Buổi tại lớp (OFFLINE, có điểm danh) hay học online (không điểm danh ở Đợt 1)
  mode        ClassMode  @default(OFFLINE)
  updatedById String?
  createdAt   DateTime   @default(now())
  updatedAt   DateTime   @updatedAt
  studyClass  StudyClass @relation(fields: [classId], references: [id], onDelete: Cascade)
  @@unique([classId, weekday, startTime])
  @@index([classId])
}
```

**Cấu hình app** (bản 3) không cần bảng mới: lưu một dòng `GameConfig` khoá `parentApp`, giá trị JSON kiểm bằng zod khi lưu:
`{ contactPhone: "024 8999 8668", contactZalo: null, minVersion, latestVersion, maintenance: false, maintenanceMessage: null, scheduleNotice: null, attendanceOnline: false }`.
Không có dòng thì dùng giá trị mặc định trong code (app vẫn chạy).

**Vì sao thiết kế như vậy**
- `day` là chuỗi "YYYY-MM-DD" giờ Việt Nam. Dự án từng có nhiều lỗi lệch 7 tiếng (xem `lib/datetime-local.ts`, `lib/due-label.ts`). Với điểm danh, sai một ngày là phụ huynh thấy "vắng" vào hôm con có đi học, nên không dùng `DateTime`.
- Bản ghi điểm danh gắn với **học sinh**, không gắn với lớp hiện tại. Con chuyển lớp thì lịch sử điểm danh cũ vẫn còn đúng.
- Xoá học sinh thì liên kết, mã và điểm danh tự xoá theo (`onDelete: Cascade`). Xoá phụ huynh thì phiên và liên kết tự xoá.
- Giờ lịch học là chuỗi "HH:mm" giờ VN, cùng lý do với `day`. Lịch học gắn với **lớp**; phụ huynh thấy lịch của lớp hiện tại của con.

---

## 5. Quy tắc số liệu — "nguồn sự thật"

> Đây là phần quan trọng nhất. Mỗi con số trên app có **một định nghĩa duy nhất**, dùng lại hàm web đang có.
> Tất cả nằm trong `lib/parent-api/` (server), được test đối chiếu với web (mục 11).

| Con số / nhãn | Định nghĩa | Dùng lại |
|---|---|---|
| **Khoá của con** | Giống trang chủ học sinh: khoá của lớp con, cộng khoá không gắn lớp cùng trình độ. Bỏ chương ẩn (`isHidden`). Không lọc `isPublished` (trên web mọi khoá đều `false`). | `getVisibleCourseIds` trong `lib/home/student-home.ts`, `lib/course-visibility.ts` |
| **Đề được giao** | Đề của các bài học trong khoá của con, cộng đề cuối khoá nếu có. **Con chưa xếp lớp:** chỉ hiện đề đã làm, không đếm "chưa làm" (nếu không sẽ hiện hàng trăm đề của mọi khoá). | như trên |
| **Hạn nộp đề** | Hạn riêng của lớp con, nếu không có thì hạn chung, nếu không có nữa thì không có hạn. | `effectiveDueDate` trong `lib/deadline.ts` |
| **Nhãn hạn** | "hôm nay 19:00", "ngày mai 07:00", "còn 3 ngày", "Quá hạn" — theo **ngày lịch giờ VN**. | `dueLabel` trong `lib/due-label.ts` |
| **Điểm của một đề** | Thang 10. **Điểm chính = điểm cao nhất** trong các lượt đã nộp *có điểm*. Khớp ma trận của thầy và file Excel (`actions/analytics.ts`, `app/api/admin/export-offline/route.ts`). Kèm theo: điểm lần gần nhất và số lần làm (mục 14, câu 2). | logic chọn lượt cao nhất trong `actions/analytics.ts` |
| **Chờ chấm** | Lượt đã nộp (`completedAt ≠ null`) mà `score = null`, tức còn câu tự luận thầy chưa chấm. Hiện "Chờ thầy chấm". Nếu đã có lượt cũ có điểm thì vẫn hiện điểm cao nhất, kèm dòng "Lần nộp mới đang chờ chấm". | quy ước có sẵn: `components/shop/TasksModal.tsx`, `lib/essay-keep.ts` |
| **Thầy mở lại bài** | Lượt đó trở về chưa nộp (`completedAt = null`, `score = null`). App coi như lượt đó không tồn tại. Nếu không còn lượt nào thì hiện "Chưa làm". | `actions/test.ts` (mở lại bài) |
| **Thầy chấm lại toàn bộ** | Điểm đổi ngay trong database. App luôn đọc số mới, không lưu điểm riêng. | `lib/test-regrade.ts` |
| **Điểm trung bình** | Trung bình *điểm chính* của các đề **đã có điểm**. Không tính đề chờ chấm và đề chưa làm (giống xếp hạng, thầy chốt 01/12: tính 0 làm tụt oan). | quy tắc trong `actions/ranking.ts` |
| **Làm tròn** | Server trả số gốc. App hiển thị tối đa 2 chữ số thập phân và bỏ số 0 thừa: 8, 8.5, 8.25. | `roundScore` trong `lib/analytics-utils.ts` |
| **Đúng hạn / trễ (đề)** | "Nộp đúng hạn" nếu **có ít nhất một lượt** nộp trước hoặc đúng hạn. Ngược lại là "Nộp trễ". Không có hạn thì không gắn nhãn. | `dueStatus` trong `lib/deadline.ts` |
| **Quá hạn chưa làm** | Không có lượt nào đã nộp, và hạn hiệu lực đã qua. | |
| **Bài tập về nhà (nộp ảnh)** | Bài có `hasHomework`. Trạng thái: chưa nộp; `PENDING` là "Chờ chấm"; `SATISFACTORY` là "Đạt"; `UNSATISFACTORY` là "Chưa đạt". Kèm `feedback` của thầy. | `HomeworkSubmission` |
| **Hạn BTVN** | Hạn BTVN riêng của lớp, nếu không có thì hạn lớp của đề BTVN, nếu không có thì hạn chung của đề BTVN. Đề không phải BTVN thì không có hạn. | `lessonDue` trong `lib/points/homework.ts` |
| **Chữa bài trên lớp** | `HomeworkReview.level`: "Chưa chữa", "Có chữa", "Chữa đủ, tốt". | `HomeworkReview` |
| **Điểm danh — tỉ lệ đi học** | (Có mặt + Đi muộn) ÷ số buổi **đã điểm danh** của con trong tháng. Luôn hiện kèm số buổi từng loại để không ai hiểu nhầm. Chưa có buổi nào thì hiện "—", không hiện 0%. | mới |
| **Buổi chưa điểm danh** | Không có bản ghi nghĩa là **không hiện gì**. Tuyệt đối không suy ra "vắng". | mới |
| **Lịch học** | Các dòng `ClassSchedule` của lớp hiện tại của con, sắp theo thứ rồi giờ. Hiện gọn: "T2 · T4 · T6, 19:00–21:00 · tại lớp". Các buổi khác giờ thì hiện từng dòng. Con chưa xếp lớp hoặc lớp chưa có lịch thì hiện "Thầy chưa cập nhật lịch học". | mới |
| **Buổi tới** | Buổi gần nhất theo lịch tính từ `serverTime` (giờ VN), gồm cả hôm nay nếu chưa tới **giờ kết thúc**. Ví dụ đang 20:00 thứ Tư, buổi 19:00–21:00 thì "Đang học: Thứ 4, 10/12". Luôn kèm dòng nhỏ "theo lịch cố định hằng tuần". Nếu thầy có ghi `scheduleNotice` (ví dụ "Nghỉ Tết 25/01–02/02") thì hiện ngay trên dòng Buổi tới. | mới |
| **Gợi ý cho thầy** | "Hôm nay lớp 12A1 có buổi 19:00" khi lịch có thứ hôm nay. "Có lịch mà chưa điểm danh": ngày trong tháng, ≤ hôm nay, đúng thứ có lịch OFFLINE, mà chưa có `ClassSession`. **Chỉ thầy thấy**, tính theo lịch hiện tại. Phụ huynh không bao giờ thấy gợi ý này. | mới |

**Không bao giờ gửi cho app:** nội dung câu trả lời hay đáp án, xu, quà, ví, bảng xếp hạng, tên và điểm của học sinh khác, bình luận, email của con, dữ liệu tài khoản demo.

---

## 6. Luồng web ↔ app (từng tình huống)

### L1. Thầy điểm danh → phụ huynh xem
```
Thầy mở /teacher/attendance → chọn lớp + ngày (mặc định hôm nay, giờ VN)
  → danh sách học sinh OFFLINE, đã duyệt của lớp; mọi bạn mặc định "Có mặt" (chưa lưu)
  → bấm đổi trạng thái những bạn vắng / muộn, ghi chú nếu cần → [Lưu điểm danh]
  → server: một giao dịch, upsert ClassSession + Attendance cho TOÀN BỘ danh sách gửi lên
  → màn hình hiện "Đã lưu lúc 18:05 bởi Thầy Đức"
Phụ huynh mở app (hoặc kéo để làm mới) → GET /children/{id}/attendance?month=2026-12
  → lịch tháng tô màu ngày 09/12
```
- **Trước khi thầy bấm Lưu, phụ huynh không thấy gì.** Không có trạng thái "nháp" lộ ra ngoài.
- Thầy sửa lại một buổi cũ thì ghi đè, `updatedById` ghi người sửa. Phụ huynh thấy trạng thái mới ở lần tải sau.
- Hai thầy cùng điểm danh một lớp một ngày: lưu sau thắng, theo từng học sinh. Màn hình báo "Buổi này đã được Thầy X lưu lúc HH:mm — tải lại trước khi sửa" nếu dữ liệu đã đổi kể từ lúc mở (so sánh `updatedAt`).
- Học sinh vào lớp sau buổi đó thì không có bản ghi cho buổi đó, đúng thực tế.
- Học sinh ONLINE không có trong danh sách điểm danh.

### L2. Học sinh làm đề → phụ huynh xem điểm
```
HS nộp đề trên web → StudentAttempt (tự chấm trắc nghiệm; còn tự luận → score = null)
  → app: đề hiện "Chờ thầy chấm"
Thầy chấm tự luận → score có giá trị
  → app: hiện điểm; "Hoạt động gần đây" có dòng "Con có điểm Đề 12: 8.5"
```
- Lượt đang làm dở (`completedAt = null`) thì app không hiện.
- Dòng thời gian của "Hoạt động" lấy theo `completedAt`. Thời điểm thầy chấm tự luận không có cột lưu, nên dòng hoạt động ghi "đã nộp lúc …", không ghi "được chấm lúc …".

### L3. BTVN nộp ảnh → thầy chấm → phụ huynh xem
```
HS nộp ảnh → HomeworkSubmission PENDING → app: "Chờ chấm"
Thầy chấm ở /teacher/homework → SATISFACTORY / UNSATISFACTORY + nhận xét → app: "Đạt" / "Chưa đạt" + nhận xét
Thầy duyệt chữa bài trên lớp → HomeworkReview → app: "Chữa đủ, tốt"
```
- **Nhận xét BTVN sẽ hiện cho phụ huynh.** Ở ô nhận xét trên web thêm dòng nhỏ "Phụ huynh cũng xem được nhận xét này" để thầy biết.
- App **không** hiện ảnh bài làm ở Đợt 1 (ảnh lớn, tốn dung lượng, và có thể chứa thông tin khác).

### L4. Liên kết phụ huynh với con
```
Cách A — thầy: /teacher/parents → chọn lớp → [Tạo mã] cho 1 bạn hoặc [In mã cả lớp] (phiếu A4 cắt nhỏ)
Cách B — học sinh: Hồ sơ → thẻ "Mã cho phụ huynh" → [Tạo mã]
  → mã 8 ký tự dạng K7MX-4P2Q (bỏ các ký tự dễ nhầm 0/O, 1/I/L), hết hạn sau 7 ngày, dùng một lần
Phụ huynh mới (bản 4 — bắt đầu từ phiếu, chưa cần tài khoản):
  app → [Bắt đầu] → quét QR trên phiếu hoặc gõ mã → POST /links/preview { code }
    ← { childFirstName, className, studentType }  (chỉ đủ để phụ huynh nhận ra con, không trả id)
  → "Đây có phải con của bạn?" + chọn quan hệ → [Đúng, tiếp tục]
  → Tạo tài khoản → POST /auth/register { name, phone, password, linkCode, relation }
    → tạo Parent + ParentLink + đánh dấu mã đã dùng TRONG MỘT GIAO DỊCH (mã hỏng giữa chừng thì không tạo tài khoản)
  Số đã có tài khoản → nút [Đăng nhập bằng số này] → đăng nhập xong app gọi POST /links với mã đang giữ
Phụ huynh đã có tài khoản: Tài khoản → [+ Thêm con khác] → quét / gõ mã → xác nhận → POST /links { code, relation }
  → server kiểm tra: mã đúng, chưa hết hạn, chưa dùng, chưa thu hồi; con là học sinh đã duyệt, không phải demo;
    con chưa đủ 4 phụ huynh; phụ huynh chưa đủ 6 con; chưa liên kết trước đó
  → tạo ParentLink + đánh dấu mã đã dùng, TRONG MỘT GIAO DỊCH (hai người nhập cùng một mã cùng lúc thì chỉ một người được)
  → app hiện "Đã thêm Nguyễn Văn An — lớp 12A1"
```
- Mã sai thì báo "Mã chưa đúng hoặc đã hết hạn. So lại từng chữ với dòng tô vàng trên phiếu. Đúng mà vẫn báo vậy thì gọi thầy xin phiếu mới" (không nói rõ là sai hay hết hạn, để tránh dò mã; câu nói rõ phải làm gì tiếp).
- `POST /links/preview` không cần đăng nhập nên giới hạn theo IP: 20 lần trong 15 phút, dùng chung bộ đếm nhập sai với `/links`. Mã 8 ký tự trong bảng 31 ký tự (khoảng 8,5 × 10¹¹ khả năng) nên không dò nổi trong giới hạn này. Xem trước **không** đánh dấu mã đã dùng.
- **QR trên phiếu** chứa đường dẫn `https://teacherduc.me/p/K7MX4P2Q`. Quét bằng app thì app đọc mã; quét bằng camera điện thoại khi chưa cài app thì trang đó chỉ cách tải app (không hiện thông tin học sinh).
- Mỗi tài khoản phụ huynh nhập sai tối đa 5 lần trong 15 phút, mỗi IP 20 lần trong 15 phút. Vượt quá thì báo "Thử lại sau 15 phút".
- Tạo mã mới cho một học sinh thì mọi mã cũ chưa dùng của bạn đó bị thu hồi. Thầy làm mất phiếu cứ tạo lại.

### L5. Gỡ liên kết
- Ai gỡ được: thầy (/teacher/parents), học sinh (Hồ sơ), hoặc phụ huynh tự gỡ (app → Tài khoản).
- Khi app gọi API của đứa con đã bị gỡ, server trả `404 CHILD_NOT_FOUND`. App xoá đứa con khỏi danh sách và cache, rồi báo
  "Thầy đã gỡ An khỏi tài khoản của bạn. Nếu cần xem lại, hãy gọi thầy." (phụ huynh tự bỏ theo dõi thì không hỏi lại lần nữa)
- Server luôn kiểm tra liên kết ở **mọi** yêu cầu, không tin danh sách con app đang giữ.

### L6. Học sinh thay đổi
| Thay đổi trên web | App |
|---|---|
| Chuyển lớp | Hạn nộp và danh sách đề theo lớp mới. Lịch sử điểm danh cũ vẫn còn. Đầu trang hiện tên lớp mới. |
| ONLINE → OFFLINE hoặc ngược lại | Mục Đi học hiện hoặc ẩn phần điểm danh theo loại hiện tại. Lịch sử cũ vẫn xem được nếu đã có. |
| Bị xoá tài khoản | Liên kết tự xoá. App nhận 404 và xử lý như L5. |
| Bị bỏ duyệt (`isApproved = false`) | Phụ huynh vẫn xem được dữ liệu cũ, và không tạo được mã mới cho bạn đó. |
| Đổi tên | App hiện tên mới. |

### L7. Tài khoản phụ huynh
- **Đăng ký** (bước 3 sau khi đã xác nhận con, bản 4): họ tên, số điện thoại, mật khẩu (ít nhất 8 ký tự). **Một ô mật khẩu, có nút "Hiện mật khẩu đang gõ"** thay cho ô nhập lại (ít gõ hơn mà vẫn tránh gõ nhầm). Có dòng nhắc "ghi mật khẩu vào sổ, quên thì gọi thầy". Số điện thoại chuẩn hoá: +84… hay 84… đổi về 0…, bỏ khoảng trắng và dấu chấm, bắt buộc 10 số.
  Đăng ký xong vào thẳng Trang chính của con vừa xác nhận, kèm **hướng dẫn nhanh 4 bước** (chỉ hiện lần đầu, xem lại ở Tài khoản). **Không có OTP SMS ở Đợt 1** (tốn phí). Vì vậy số điện thoại chỉ là tên đăng nhập, không chứng minh được là chính chủ. Bù lại, quyền xem dữ liệu đến từ **mã liên kết** chứ không từ số điện thoại.
- **Đăng nhập:** số điện thoại + mật khẩu. Sai 5 lần trong 15 phút thì khoá 15 phút. Nhận về token `tdp_…`, lưu trong Keychain (iOS) hoặc Keystore (Android) qua `expo-secure-store`.
- **Phiên:** 90 ngày, tự gia hạn khi đang dùng. Phụ huynh gần như không phải đăng nhập lại.
- **Quên mật khẩu:** web hiện không có gửi email hay SMS, nên phụ huynh liên hệ thầy. Thầy vào /teacher/parents → [Đặt lại mật khẩu] → web hiện mật khẩu tạm 8 ký tự (một lần), mọi phiên cũ bị đăng xuất.
  Đăng nhập bằng mật khẩu tạm thì app bắt đổi mật khẩu ngay.
- **Hết phiên / thầy đặt lại mật khẩu:** app về Đăng nhập với lời "Vì lý do an toàn, bạn cần đăng nhập lại".
- **Đổi mật khẩu:** cần mật khẩu cũ (hai ô: mật khẩu đang dùng, mật khẩu mới, có nút hiện mật khẩu). Đổi xong thì các máy khác bị đăng xuất, máy đang dùng giữ phiên.
- **Xoá tài khoản** (Apple bắt buộc): nhập lại mật khẩu → xoá hẳn phụ huynh, liên kết và phiên. Dữ liệu học tập của con không bị ảnh hưởng.

### L8. Phiên bản app ↔ API
```
App mở → GET /api/m/v1/config (không cần đăng nhập)
  ← { minVersion: "1.0.0", latestVersion: "1.0.2", maintenance: false, message: null }
  - app < minVersion   → màn "Cần cập nhật" (nút mở store), chặn dùng
  - app < latestVersion → dải nhắc nhẹ "Có bản mới", vẫn dùng được
  - maintenance = true  → màn "Đang bảo trì" + message, vẫn xem được dữ liệu đã lưu
```
- Mọi yêu cầu gửi kèm `X-App-Version` và `X-Platform`. Server có thể trả `426 UPDATE_REQUIRED`.
- **Quy tắc thay đổi API:** chỉ *thêm* trường, không đổi nghĩa hay xoá trường mà app đang chạy ngoài kia còn dùng. Muốn đổi lớn thì làm `/api/m/v2` và giữ v1 cho tới khi `minVersion` đã vượt qua.
- Cấu hình `minVersion` / `maintenance` để trong `GameConfig` (đã có bảng key-value), đổi được không cần deploy.

### L9. Deploy
- Web có thay đổi API thì **deploy web trước**, rồi mới phát hành app dùng API đó.
- Deploy web theo quy trình hiện có (CI/CD, 19:00). Trong lúc Heroku khởi động lại, API có thể lỗi vài giây: app tự thử lại (mục 9).

### L10. Lịch học (bản 3)
```
Thầy mở /teacher/attendance → tab "Lịch học" → chọn lớp
  → thêm / sửa / xoá buổi: thứ, giờ bắt đầu, giờ kết thúc, Tại lớp / Online → [Lưu lịch]
  → server: kiểm tra (thứ 1–7, giờ hợp lệ, kết thúc sau bắt đầu, không trùng giờ cùng thứ), ghi trong một giao dịch
Phụ huynh mở app → summary trả về schedule + nextSession → "Lịch học: T2 · T4 · T6, 19:00" và "Buổi tới: Thứ 4, 10/12"
Trang điểm danh của thầy → dải "Hôm nay lớp 12A1 có buổi 19:00–21:00 — [Điểm danh ngay]"
  → lịch tháng tô viền cam những ngày có lịch mà chưa điểm danh
```
- Không cần cập nhật app khi đổi lịch: app chỉ hiển thị lịch server trả về.
- Buổi `ONLINE` có trên lịch nhưng không có điểm danh ở Đợt 1. Sau này bật `attendanceOnline` trong cấu hình thì trang điểm danh nhận cả buổi online (ngoài phạm vi Đợt 1).
- Thầy vẫn điểm danh được ngày **không có** trên lịch (học bù) — lịch chỉ để gợi ý, không chặn.

### L11. Cấu hình app (bản 3)
```
Thầy (admin) mở /admin/settings → "Cài đặt app phụ huynh"
  → số điện thoại liên hệ, Zalo, ghi chú lịch học, bảo trì (bật/tắt + lời nhắn), phiên bản tối thiểu / mới nhất → [Lưu]
App mỗi lần mở và mỗi lần quay lại màn hình chính → GET /config → hiện số mới, bật/tắt bảo trì, bắt cập nhật
```
- Lưu sai định dạng (số điện thoại sai, phiên bản không dạng 1.2.3) thì web báo lỗi, không lưu. App không bao giờ nhận cấu hình hỏng.
- Không đọc được `/config` (mất mạng) thì app dùng cấu hình lần trước đã lưu trên máy.

---

## 7. API cho app (`/api/m/v1`)

**Chung**
- `Authorization: Bearer tdp_…`, trừ `config`, `auth/register`, `auth/login`, `links/preview`.
- Lỗi luôn có dạng `{ "error": { "code": "CHILD_NOT_FOUND", "message": "…" } }`. App dựa vào `code` để xử lý, `message` (tiếng Việt) chỉ là dự phòng.
- Mã lỗi: `VALIDATION` 400 · `AUTH_INVALID` 401 (sai mật khẩu) · `SESSION_EXPIRED` 401 · `CHILD_NOT_FOUND` 404 · `LINK_CODE_INVALID` 400 · `LINK_LIMIT` 409 · `ALREADY_LINKED` 409 · `PHONE_TAKEN` 409 · `RATE_LIMITED` 429 · `UPDATE_REQUIRED` 426 · `MAINTENANCE` 503 · `SERVER` 500.
- Mọi thời điểm trả về dạng ISO-8601 UTC. Ngày điểm danh trả về "YYYY-MM-DD" (giờ VN). App hiển thị theo `Asia/Ho_Chi_Minh` bất kể máy đặt múi giờ nào.
- Mỗi phản hồi có `serverTime`, để app hiện "Cập nhật lúc …" và tính nhãn hạn đúng dù đồng hồ máy sai.
- Kiểu dữ liệu và schema zod dùng chung cho server và app: `shared/parent-api.ts` (TypeScript thuần, không phụ thuộc Next hay React Native).
- Logic nằm trong `lib/parent-api/*.ts`, route chỉ là lớp bọc mỏng (giống cách `lib/lesson-api-route.ts` bọc `lib/lesson-api.ts`), để test thẳng được.

| Endpoint | Vào | Ra (rút gọn) |
|---|---|---|
| `GET /config` | — | `{ minVersion, latestVersion, maintenance, maintenanceMessage, contact: { phone, zalo }, scheduleNotice }` |
| `POST /links/preview` | `{ code }` | `{ childFirstName, className, studentType }` (bản 4, không đăng nhập, giới hạn theo IP) |
| `POST /auth/register` | `{ name, phone, password, deviceName, linkCode, relation }` | `{ token, parent, child }` (tạo tài khoản + liên kết trong một giao dịch) |
| `POST /auth/login` | `{ phone, password, deviceName }` | `{ token, parent, mustChangePassword }` |
| `POST /auth/logout` | — | `{ ok }` (thu hồi phiên hiện tại) |
| `POST /auth/password` | `{ oldPassword, newPassword }` | `{ ok }` |
| `GET /me` · `DELETE /me` | `DELETE`: `{ password }` | `{ parent, children[] }` · `{ ok }` |
| `POST /links` | `{ code, relation }` | `{ child }` |
| `DELETE /links/{childId}` | — | `{ ok }` |
| `GET /children` | — | `[{ id, name, className, studentType, avatarUrl, relation }]` |
| `GET /children/{id}/summary` | — | `{ child, schedule: { items: [{ weekday, startTime, endTime, mode }], next: { date, weekday, startTime, endTime, mode, ongoing } \| null }, attendance: { month, counts, rate, last } \| null, grades: { average, gradedCount, pendingCount, latest[3] }, homework: { notSubmitted, overdue, dueSoon[3] }, activity[5] }` |
| `GET /children/{id}/attendance?month=YYYY-MM` | — | `{ month, schedule, days: [{ day, slot, status, note }], counts: { present, late, excused, unexcused }, rate }` |
| `GET /children/{id}/grades?courseId=` | — | `{ courses[], average, items: [{ testId, title, courseTitle, kind: "HOMEWORK"\|"EXAM", dueAt, state: "graded"\|"pending"\|"not_done"\|"overdue", bestScore, latestScore, attempts, firstSubmittedAt, onTime }] }` |
| `GET /children/{id}/homework?courseId=` | — | `{ items: [{ lessonId, title, courseTitle, dueAt, state: "not_submitted"\|"overdue"\|"pending"\|"passed"\|"failed", feedback, submittedAt, onTime, review: "NONE"\|"PARTIAL"\|"FULL"\|null }] }` |
| `GET /children/{id}/activity?before=` | — | `{ items: [{ at, type: "attendance"\|"graded"\|"pending"\|"homework_result"\|"overdue", title, detail }], nextBefore }` |

- **Kiểm tra quyền ở một chỗ duy nhất:** mọi route `children/{id}/*` đi qua `requireChild(parentId, childId)`. Hàm này trả 404 nếu không có `ParentLink`. Có test riêng cho từng route (mục 11).
- Giới hạn tốc độ: 60 yêu cầu mỗi phút mỗi phiên. Đăng nhập, đăng ký và liên kết có giới hạn riêng (mục 6).
  Bộ đếm trong bộ nhớ (giống `/api/v1`). Nếu Heroku chạy nhiều dyno thì giới hạn lỏng hơn, chấp nhận ở Đợt 1.
- Phản hồi có `Cache-Control: no-store` để không proxy nào giữ dữ liệu học sinh.

---

## 8. Giao diện app

### 8.1 Nguyên tắc thiết kế cho phụ huynh ít dùng công nghệ (bản 4)
Nhiều phụ huynh chỉ quen gọi điện và Zalo, mắt kém, ngại bấm sai. Mọi màn theo các quy tắc sau:

- **Mở app là có câu trả lời.** Trang chính nói bằng một câu "Hôm nay An đã có mặt ở lớp" / "Hôm nay An có buổi học lúc 19:00" và liệt kê **Cần chú ý** (nghỉ không phép, bài quá hạn, bài sắp hết hạn). Không có gì thì ghi "✓ Không có gì cần chú ý". Phụ huynh không phải đọc bảng hay đoán.
- **Ít mục.** 4 mục dưới cùng, chữ to kèm biểu tượng: **Trang chính · Đi học · Bài và điểm · Tài khoản**. Mục không áp dụng (con học online) vẫn hiện, kèm câu giải thích.
- **Chữ to:** chữ thường 17, tiêu đề 22–26, nút chính cao 56–62. Tôn trọng cỡ chữ của máy, **và** có chỉnh cỡ chữ ngay trong app (Tài khoản → Cỡ chữ: Vừa / Lớn / Rất lớn = ×1 / ×1,12 / ×1,25 nhân thêm vào cỡ chữ máy). Thử ở cỡ chữ máy lớn nhất + "Rất lớn" không vỡ bố cục.
- **Lời đời thường, không viết tắt:** "Có đi học / Đi muộn / Nghỉ có phép / Nghỉ không phép" (web của thầy vẫn dùng chữ ngắn), "Bài làm trên web", "Bài tập về nhà · nộp ảnh", "Chờ thầy chấm", "Bỏ theo dõi" (không dùng "Gỡ liên kết"), "Mới nhất lúc 17:30". Điểm viết dấu phẩy: **8,5**. Ngày ghi đủ thứ: "Thứ 4, 09/12".
- **Màu luôn đi kèm chữ và biểu tượng vẽ** (✓ có đi học, đồng hồ đi muộn, tờ giấy có phép, ✗ không phép). Biểu tượng là hình vẽ SVG, không dùng emoji (máy Android cũ hiện emoji khác nhau).
- **Nút "‹ Quay lại" có chữ**, không chỉ mũi tên. Mỗi màn con có tiêu đề.
- **Luôn có đường thoát:** nút xanh "Gọi thầy 024 8999 8668" ở Trang chính, Tài khoản, màn Đăng nhập (Quên mật khẩu?), màn Chào mừng (Chưa có phiếu?), màn Cần cập nhật (Không làm được?). Số lấy từ Cài đặt app trên web.
- **Lỗi nói phải làm gì:** "Số điện thoại cần đủ 10 số (bạn đã gõ 9 số)", "Còn 3 lần thử", "Hãy bật Wi-Fi hoặc 4G rồi bấm Thử lại". Hỏi lại trước mọi việc khó quay lại (bỏ theo dõi, đăng xuất, xoá tài khoản), nút huỷ ghi rõ "Không, giữ lại".
- **Không bấm hai lần:** nút gửi chuyển "Đang…" và bị khoá trong lúc chờ.
- Vùng bấm tối thiểu 48×48. Chỉ giao diện sáng và tiếng Việt ở Đợt 1. Màu chủ đạo theo web (nền `#EBF3FF`, xanh `#1D4ED8`).

### 8.2 Sơ đồ màn hình
```
Mở app ──► (Đang mở…) ──► cần cập nhật? ──► (Cần cập nhật)      bảo trì? ──► (App đang được nâng cấp)
                 │
         có token hợp lệ? ── không ──► (Chào mừng)
                 │ có                    ├─ [Bắt đầu — tôi có phiếu mã thầy phát]
                 │                       │     (Bước 1: Nhập mã của con) ⇄ (Quét mã QR)
                 │                       │     (Bước 2: Đây có phải con của bạn? + Bạn là…)
                 │                       │     (Bước 3: Tạo tài khoản) ─ số đã có ─► (Đăng nhập) ─┐
                 │                       │            │                                         │
                 │                       │            ▼                                         │
                 │                       │     (Hướng dẫn nhanh 4 bước, chỉ lần đầu)             │
                 │                       └─ [Tôi đã có tài khoản] ─► (Đăng nhập) ───────────────┤
                 ▼                                                                             ▼
         có con nào chưa? ── chưa ──► (Nhập mã của con)                                 Trang chính
                 │ có
  ┌──────────────┬──────────────┬──────────────┬──────────────┐
  │ Trang chính  │   Đi học     │ Bài và điểm  │  Tài khoản   │   ← thanh dưới, 4 mục, chữ 14 + biểu tượng 26
  └──────────────┴──────────────┴──────────────┴──────────────┘
     ▲ đầu 3 mục đầu: [A  An · Lớp 12A1  Đổi con ▾]   [⟳ Mới nhất lúc 17:30]   (một con thì không có "Đổi con")
```

### 8.3 Từng màn hình
Bản mẫu có đủ 32 màn (danh sách bên trái); dưới đây là nội dung chốt cho bản thật.

**(Chào mừng)**: logo, "Theo dõi việc học của con", 3 dòng có dấu ✓ (con có đi học đầy đủ không · điểm từng bài, thầy nhận xét gì · bài nào con chưa làm). Nút chính **[Bắt đầu — Tôi có phiếu mã thầy phát]**, nút phụ [Tôi đã có tài khoản], dòng "Chưa có phiếu? Gọi thầy 024 8999 8668".

**(Bước 1 / 3 · Nhập mã của con)**
```
┌──────────────────────────────┐
│ ‹ Quay lại         Bước 1 / 3│
│ Nhập mã của con              │
│ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐│  ← hình phiếu thu nhỏ, mã tô vàng
│  PHIẾU THEO DÕI VIỆC HỌC     │
│  Mã của con: [XXXX-XXXX]     │
│ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘│
│ [ ▣  Quét mã QR trên phiếu ] │  ← nút chính
│      hoặc gõ mã 8 ký tự      │
│ [       K7MX-4P2Q          ] │  ← chữ 28, tự viết hoa, tự thêm gạch
│ [        Tiếp tục          ] │
└──────────────────────────────┘
```
- **(Quét mã QR)**: khung camera có 4 góc vàng, "Đưa mã QR trên phiếu vào giữa khung", tự nhận khi thấy. Lần đầu xin quyền camera, có câu "bấm Cho phép". Nút trắng to "Không quét được? Gõ mã". Từ chối quyền camera thì về màn gõ mã, không kẹt.
- Thêm con khi đã có tài khoản dùng lại màn này, không ghi "Bước".

**(Bước 2 / 3 · Đây có phải con của bạn?)**: chữ cái đầu trong vòng tròn, họ tên con, lớp, học tại lớp / online. "Bạn là … của An": 6 nút to Bố / Mẹ / Ông / Bà / Người giám hộ / Khác. [Đúng, tiếp tục] · [Không phải con tôi] (về nhập mã). Bước này chặn nhập nhầm mã của người khác.

**(Bước 3 / 3 · Tạo tài khoản)**: "Để lần sau mở app là xem được ngay việc học của An, không phải nhập mã lại." Họ tên · Số điện thoại · Đặt mật khẩu (ít nhất 8 ký tự) + [Hiện mật khẩu đang gõ] · ô vàng "Mẹo: ghi mật khẩu vào sổ. Nếu quên, gọi thầy để đặt lại." · ☑ đồng ý chính sách (đánh sẵn, có đường dẫn) · nút **[Xong — xem việc học của An]**. Lỗi ngay dưới từng ô. Số đã có tài khoản → hiện nút [Đăng nhập bằng số này], đăng nhập xong con được thêm luôn.

**(Hướng dẫn nhanh)**: 4 thẻ đè lên Trang chính, mỗi thẻ một biểu tượng + một câu: Trang chính · Đi học · Bài và điểm · "Cần hỏi gì? Bấm nút xanh Gọi thầy. Muốn chữ to hơn: Tài khoản → Cỡ chữ". [Tiếp] / [Bỏ qua hướng dẫn], thẻ cuối [Bắt đầu dùng]. Chỉ hiện sau lần tạo tài khoản đầu tiên (cờ lưu trên máy).

**(Đăng nhập)**: Số điện thoại của bạn · Mật khẩu + [Hiện mật khẩu đang gõ] · [Đăng nhập] · nút xanh lá "Quên mật khẩu? Gọi thầy 024 8999 8668". Sai thì "Số điện thoại hoặc mật khẩu chưa đúng. Còn 3 lần thử."; sai 5 lần: "Hãy đợi 15 phút rồi thử lại, hoặc gọi thầy để đặt lại mật khẩu." **(Đặt mật khẩu mới)** sau mật khẩu tạm: một ô + hiện mật khẩu, [Lưu và vào app].

**Trang chính**
```
┌──────────────────────────────┐
│ [A An · 12A1 Đổi con▾]  ⟳17:30│
├──────────────────────────────┤
│ ✓ HÔM NAY · THỨ 4, 09/12     │  ← nền theo trạng thái
│   An đã có mặt ở lớp         │
│   Thầy điểm danh lúc 17:32   │
├──────────────────────────────┤
│ CẦN CHÚ Ý                    │
│ ✗ Nghỉ không phép · T2 07/12 ›│  ← đỏ
│ ⚠ Chưa làm: Đề 10 – Cực trị ›│  ← đỏ, đã quá hạn
│ ⌛ Sắp hết hạn: Đề 14       › │  ← vàng
├──────────────────────────────┤
│ BÀI ĐÃ CHẤM GẦN ĐÂY  Xem hết›│
│ Đề 12 – Hàm số          8,5  │
│ Bài 12 – Hàm số         Đạt  │
│ Điểm trung bình: 8,1         │
├──────────────────────────────┤
│ ĐI HỌC THÁNG 12     Xem hết ›│
│ Đi học 3 / 4 buổi            │
│ ✓Có đi học 2  ⏱Đi muộn 1 ... │
├──────────────────────────────┤
│ [ Xem mọi thay đổi gần đây ›]│
│ Có thắc mắc về việc học?     │
│ [ 📞 Gọi thầy 024 8999 8668 ]│
└──────────────────────────────┘
│Trang chính│Đi học│Bài và điểm│Tài khoản│
```
- Thẻ **Hôm nay**, theo thứ tự ưu tiên: đã điểm danh hôm nay → "An: có đi học / đi muộn / …" + ghi chú của thầy; có buổi chưa kết thúc → "Hôm nay An có buổi học lúc 19:00 … thầy điểm danh xong, app sẽ báo ở đây"; không có buổi → "Hôm nay An không có buổi học · Buổi tới: Thứ 6, 11/12 lúc 19:00"; chưa có lịch → "Chưa có lịch học". Ghi chú lịch của thầy (vd "Nghỉ Tết…") hiện ngay dưới.
- **Cần chú ý** gồm: buổi nghỉ không phép trong tháng, đi muộn hôm nay, bài quá hạn chưa làm / chưa nộp (đỏ, lên đầu), bài còn hạn chưa làm (vàng). Mỗi dòng bấm vào mở đúng chi tiết; "‹ Quay lại" về Trang chính.
- Con học online: khối Đi học thay bằng một câu giải thích. Con mới chưa có gì: mỗi khối có câu trống cụ thể.

**Đi học**: thẻ **Lịch học hằng tuần** ghi đủ thứ ("Thứ 2, Thứ 4, Thứ 6 · 19:00 đến 21:00 · học tại lớp · Buổi tới: Ngày mai (T5 10/12) lúc 19:00"). Chuyển tháng bằng nút có chữ [‹ Tháng 11] [Tháng 12 ›], không cho sang tháng tương lai. Câu tóm tắt to "Đi học 3 / 4 buổi" (có đi học + đi muộn trên số buổi đã điểm danh) và 4 ô đếm có biểu tượng (ẩn khi chưa có buổi nào). Danh sách từng buổi mới nhất trước (trạng thái, thứ ngày, "Thầy ghi: …"), rồi lịch tháng mỗi ô là một nút có số ngày + biểu tượng. Bấm ngày nào cũng mở **bảng chi tiết ngày**: có điểm danh → trạng thái, giờ học, người điểm danh, ghi chú; không có → nói rõ "Hôm đó lớp không có buổi học" / "Buổi này chưa tới" / "Có buổi học nhưng thầy chưa điểm danh. Đây không phải là nghỉ học." Dòng giải thích dưới lịch: "Ngày trống **không phải** là nghỉ học." Học online: "An học online nên không có điểm danh tại lớp."

**Bài và điểm**: gộp đề làm trên web và bài tập về nhà nộp ảnh vào **một danh sách** (bỏ lọc theo khoá — phụ huynh không cần). Đầu trang: điểm trung bình (chữ 34) + "5 bài trên web có điểm". Ba nút to có đếm: **Chưa làm 4 bài · Chờ chấm 2 bài · Đã chấm 7 bài**. Mỗi bài: biểu tượng loại (màn hình = trên web, máy ảnh = nộp ảnh), tên, dòng loại ("Làm trên web · Toán 12" / "Bài tập về nhà · nộp ảnh"), dòng hạn ("Đã quá hạn từ 05/12" đỏ, "Hạn nộp: còn 3 ngày (đến 12/12)"), bên phải điểm (8,5), "Đạt", "Chưa đạt", "Chờ chấm", "Chưa làm". Thứ tự: quá hạn → còn hạn; chờ chấm và đã chấm mới nhất trước.
- **Chi tiết bài trên web:** trạng thái + điểm to, khoá, hạn, từng lần nộp (giờ, đúng hạn / trễ, điểm), "Con làm nhiều lần thì lấy điểm cao nhất, giống bảng điểm của thầy". **Không hiện câu hỏi hay đáp án.**
- **Chi tiết bài tập về nhà:** "Thầy chấm: Đạt / Chưa đạt", khoá, hạn, giờ nộp + đúng hạn, chữa bài trên lớp, khối **Thầy nhận xét**, "Con đã nộp 3 ảnh bài làm cho thầy" (Đợt 1 không hiện ảnh — L3).
- Điểm thấp không tô đỏ chói, chỉ màu trung tính.

**(Mọi thay đổi gần đây)**: danh sách theo ngày 30 ngày gần nhất (điểm danh, nộp bài, có điểm, BTVN được chấm, quá hạn), mở từ Trang chính.

**Tài khoản**: tên + số điện thoại che giữa · **Con bạn đang theo dõi** (tên, lớp, "bạn là Mẹ", nút [Bỏ theo dõi]) + [+ Thêm con khác] · **Cỡ chữ trong app** (3 nút "Aa" to dần: Vừa / Lớn / Rất lớn, đổi là thấy ngay) · **Liên hệ thầy** (nút xanh Gọi, nút Zalo nếu thầy điền) · Xem lại hướng dẫn · Đổi mật khẩu · Quyền riêng tư (viết bằng câu ngắn: app lưu gì, hiện gì, ai xem được, không quảng cáo) · Đăng xuất · "Xoá tài khoản" chữ đỏ ở cuối (màn riêng: liệt kê hậu quả, nhập mật khẩu, ☐ "Tôi hiểu…", [Xoá hẳn tài khoản] / [Không xoá nữa]) · phiên bản.

**(Cần cập nhật)** · **(App đang được nâng cấp)** · **(Điện thoại chưa có mạng)**: hình vẽ đơn giản, tiêu đề, một câu nói phải làm gì, một nút chính (Cập nhật ngay / Xem thông tin lần trước / Thử lại), kèm "Gọi thầy" khi phụ huynh có thể bị kẹt.

### 8.4 Màn hình web cho thầy và học sinh (Đợt 1)

**/teacher/attendance** (thêm mục "Điểm danh" vào thanh bên `components/home/HomeSidebar.tsx`)
```
Lớp [12A1 ▾]   Ngày [09/12/2026 📅]   (Ca 1)        Đã lưu 18:05 bởi Thầy Đức
──────────────────────────────────────────────────────────────────────────────
 #  Học sinh            Có mặt   Muộn   Có phép   Vắng    Ghi chú (phụ huynh thấy)
 1  Nguyễn Văn An        (•)      ( )     ( )      ( )    [                    ]
 2  Trần Thị Bình        ( )      ( )     ( )      (•)    [Không báo trước     ]
 ...
──────────────────────────────────────────────────────────────────────────────
 Có mặt 28 · Muộn 1 · Có phép 0 · Vắng 1             [Lưu điểm danh]
```
- Mở ngày đã điểm danh thì hiện đúng trạng thái đã lưu. Ngày chưa điểm danh thì mặc định "Có mặt" và có nhãn **"Chưa lưu"** rõ ràng.
- Rời trang khi chưa lưu thì trình duyệt hỏi xác nhận.
- Đầu trang: dải gợi ý "Hôm nay lớp 12A1 có buổi 19:00–21:00" (theo lịch học).
- Bên dưới có lịch tháng của lớp: ngày đã điểm danh tô xanh, **ngày có lịch mà chưa điểm danh viền cam**, để thầy không sót.
- Tab thứ hai **"Lịch học"**: bảng các buổi trong tuần của lớp (thứ, giờ bắt đầu, giờ kết thúc, Tại lớp / Online), thêm / sửa / xoá, [Lưu lịch].

**/admin/settings → Cài đặt app phụ huynh** (bản 3, trang này hiện đang là "Sắp ra mắt"): số điện thoại liên hệ, Zalo, ghi chú lịch học (vd "Nghỉ Tết 25/01–02/02"), bảo trì (bật/tắt + lời nhắn), phiên bản tối thiểu / mới nhất. Chỉ admin sửa được.

**/teacher/parents**: chọn lớp, rồi bảng học sinh với các cột: số phụ huynh đã liên kết (tên, quan hệ, SĐT che giữa), [Tạo mã], [Gỡ], [Đặt lại mật khẩu phụ huynh].
Nút [In phiếu cả lớp] tạo trang in A4 gồm các phiếu "PHIẾU THEO DÕI VIỆC HỌC": tên học sinh, lớp, **mã tô vàng chữ to**, hạn dùng, **mã QR chứa mã** (L4), 3 bước "① Tải app ② Mở app, bấm Bắt đầu ③ Quét mã QR (hoặc gõ mã), rồi tạo tài khoản", số gọi thầy. Bản mẫu có hình phiếu ở tab Phụ huynh.

**Hồ sơ học sinh** (`app/profile`): thẻ "Mã cho phụ huynh" với nút [Tạo mã] (hiện mã + hạn), danh sách phụ huynh đang theo dõi, nút [Gỡ].

**File Excel lớp offline:** ô "Điểm danh" lấy từ `Attendance` của đúng ngày đó: "Có mặt" / "Muộn" / "Có phép" / "Vắng". Không có bản ghi thì để trống. Bỏ chữ "ĐỦ" ghi cứng (`app/api/admin/export-offline/route.ts`).

### 8.5 Web là CMS của app (bản 3)
Không làm CMS riêng. App không tự lưu dữ liệu, mọi thứ lấy từ web qua API. Thầy chỉnh trên web, app thấy ở lần mở hoặc lần kéo làm mới sau:

| Chỉnh trên web | Ở đâu |
|---|---|
| Điểm, đề, BTVN, nhận xét | Như hiện nay |
| Điểm danh, lịch học | Trang **Điểm danh** (mới) |
| Mã liên kết, gỡ phụ huynh, đặt lại mật khẩu phụ huynh | Trang **Phụ huynh** (mới) |
| Số điện thoại / Zalo liên hệ, ghi chú lịch học, thông báo bảo trì, bắt cập nhật app | Trang **Cài đặt app phụ huynh** (mới, gom vào một chỗ) |

---

## 9. Trạng thái và lỗi trên app (bắt buộc cho mọi màn)

| Tình huống | App làm gì |
|---|---|
| Đang tải lần đầu | Khung xương (skeleton) đúng hình bố cục, không dùng vòng quay toàn màn hình |
| Đang tải lại, đã có dữ liệu cũ | Giữ dữ liệu cũ, vòng quay nhỏ ở đầu trang |
| Mất mạng | Hiện dữ liệu lần trước + dải vàng "Không có mạng · đang hiện thông tin lúc 18:05". Có mạng lại thì tự tải lại. Lần đầu mở app mà chưa có mạng: màn "Điện thoại chưa có mạng — Hãy bật Wi-Fi hoặc 4G rồi bấm Thử lại". |
| Server lỗi 5xx hoặc quá giờ (10 giây) | Tự thử lại 2 lần (sau 1 giây, rồi 3 giây). Vẫn lỗi thì hiện dải đỏ "Chưa lấy được thông tin mới." + nút [Thử lại], dữ liệu cũ vẫn hiện. |
| `SESSION_EXPIRED` | Xoá token và cache, về Đăng nhập, báo "Vì lý do an toàn, bạn cần đăng nhập lại." |
| `CHILD_NOT_FOUND` | Hộp báo "Thầy đã gỡ An khỏi tài khoản của bạn. Nếu cần xem lại, hãy gọi thầy." [Đã hiểu]. Còn con khác thì chuyển sang con khác, hết con thì về (Nhập mã của con). |
| `UPDATE_REQUIRED` | Màn (Cần cập nhật) |
| `MAINTENANCE` | Màn (Đang bảo trì), vẫn xem được dữ liệu lần trước |
| `RATE_LIMITED` | "Bạn thao tác hơi nhanh, thử lại sau ít phút" |
| Danh sách trống | Câu giải thích cụ thể: "Tháng này chưa có buổi nào được điểm danh", "Con chưa có bài nào. Khi thầy giao bài, bài sẽ hiện ở đây", "✓ Không có gì cần chú ý" |
| Phản hồi sai định dạng (zod không khớp) | Không hiện dữ liệu hỏng. Báo "Chưa tải được", ghi lỗi về Sentry (nếu thầy đồng ý — mục 14). |
| App bị đóng giữa chừng hoặc mở lại sau nhiều ngày | Tự tải lại khi app trở lại màn hình chính |
| Đồng hồ máy sai | Nhãn hạn tính theo `serverTime`, không theo giờ máy |
| Đổi con giữa chừng | Huỷ các yêu cầu cũ. Dữ liệu con A không bao giờ hiện dưới tên con B (cache khoá theo `childId`). |

**Đăng xuất hoặc xoá tài khoản:** xoá sạch token, cache và mọi dữ liệu học sinh trên máy.

---

## 10. Kỹ thuật app

| Phần | Chọn | Lý do |
|---|---|---|
| Khung | **Expo** (SDK mới nhất tại thời điểm làm) + React Native + TypeScript | Một bộ code cho Android và iOS, build trên cloud không cần máy Mac, cùng ngôn ngữ với web |
| Điều hướng | `expo-router` | chuẩn của Expo |
| Gọi API, cache | TanStack Query + lưu cache vào bộ nhớ máy | Tự thử lại, giữ dữ liệu cũ khi mất mạng, khoá cache theo con |
| Kiểm dữ liệu | zod, schema dùng chung `shared/parent-api.ts` | Server và app không thể hiểu lệch nhau |
| Lưu token | `expo-secure-store` | Keychain / Keystore |
| Quét QR trên phiếu | `expo-camera` (đọc mã vạch có sẵn) | Phụ huynh không phải gõ mã. iOS cần câu xin quyền camera bằng tiếng Việt; từ chối thì vẫn gõ mã được |
| Cỡ chữ trong app | Hệ số Vừa / Lớn / Rất lớn lưu trên máy, nhân vào cỡ chữ hệ thống qua một component `Text` dùng chung | Phụ huynh mắt kém không cần biết chỉnh trong cài đặt máy |
| Báo lỗi | Sentry (gói miễn phí) — **chỉ gửi lỗi kỹ thuật**, lọc bỏ tên, SĐT, điểm | Biết app lỗi trước khi phụ huynh gọi cho thầy |
| Vá nhanh | EAS Update (cập nhật phần JavaScript không qua duyệt store) — **chỉ dùng để vá lỗi** | Sửa lỗi trong vài giờ thay vì chờ Apple duyệt vài ngày |
| Máy hỗ trợ | Android 8.0+ (API 26), iOS 15.1+ (theo mức tối thiểu của Expo SDK khi làm) | Phụ huynh hay dùng máy cũ |

- Code để trong `mobile/`, thêm `/mobile` vào `.slugignore` để không ảnh hưởng bản build Heroku. `shared/` được cả web và app dùng.
- `npm test` của web không chạy test của app. App có lệnh test riêng trong `mobile/`.

---

## 11. Kiểm thử

### 11.1 Server (`npm test`, DB local) — viết cùng code, mỗi giai đoạn
| Nhóm | Ca kiểm thử |
|---|---|
| **Phân quyền** (quan trọng nhất) | Với **từng** route `children/{id}/*`: phụ huynh A gọi id con của B được 404; id không tồn tại được 404 (cùng thông báo); token thu hồi hoặc hết hạn được 401; phiên của phụ huynh đã xoá được 401. |
| Mã liên kết | đúng · sai · hết hạn · đã dùng · bị thu hồi khi tạo mã mới · học sinh demo · học sinh chưa duyệt · quá 4 phụ huynh · quá 6 con · đã liên kết rồi · **hai yêu cầu cùng lúc với một mã** (chỉ một thành công) · giới hạn nhập sai 5 lần |
| Tài khoản | đăng ký trùng SĐT · chuẩn hoá SĐT (+84, 84, có dấu cách) · sai mật khẩu 5 lần thì khoá · đổi mật khẩu thì máy khác bị đăng xuất · thầy đặt lại thì mọi phiên bị đăng xuất và bắt đổi · xoá tài khoản thì liên kết và phiên mất, dữ liệu con còn nguyên |
| Điểm danh | lưu mới · sửa · không trùng (lớp, ngày, ca) · chỉ học sinh OFFLINE của lớp · học sinh lớp khác gửi kèm bị từ chối · **ngày theo giờ VN** (lưu lúc 23:30 và 00:30 giờ VN ra đúng ngày) · tỉ lệ tháng · không có buổi thì "—" · chuyển lớp vẫn giữ lịch sử |
| **Đối chiếu số liệu với web** | Dựng dữ liệu mẫu (nhiều lượt, chờ chấm, mở lại bài, hạn lớp và hạn chung, quá hạn, chuyển lớp) rồi so: điểm chính bằng điểm trong ma trận của thầy (`actions/analytics.ts`); hạn bằng `effectiveDueDate`; hạn BTVN bằng `lessonDue`; danh sách đề bằng danh sách trang chủ học sinh; trung bình không tính chờ chấm. |
| Định dạng | Mọi phản hồi qua `schema.parse` của `shared/parent-api.ts`. Không phản hồi nào chứa các trường cấm (đáp án, xu, email con…). |
| Excel | ô điểm danh đúng theo `Attendance`, không còn "ĐỦ" |
| Lịch học | thứ / giờ sai bị từ chối · kết thúc trước bắt đầu bị từ chối · trùng giờ cùng thứ bị từ chối · **buổi tới**: trước giờ học, đang học, sau giờ kết thúc, tối Chủ nhật sang Thứ 2, cuối tháng / cuối năm · lịch rỗng · gợi ý "chưa điểm danh" chỉ ngày ≤ hôm nay và chỉ buổi OFFLINE |
| Cấu hình | lưu sai định dạng bị từ chối · không có dòng `GameConfig` thì trả mặc định · `/config` không cần đăng nhập và không lộ gì ngoài các trường trên |

### 11.2 Web
- `npm run test:e2e`: thêm luồng điểm danh của thầy (chọn lớp, đổi trạng thái, lưu, tải lại thấy đúng) và tạo mã liên kết.

### 11.3 App (`mobile/`)
- **Test màn hình** (Jest + React Native Testing Library): mỗi màn × mỗi trạng thái ở mục 9, với API giả.
- **Test luồng tự động** (Maestro, chạy trên máy ảo Android): Bắt đầu → gõ mã → xác nhận → tạo tài khoản → hướng dẫn → xem đủ 4 mục → thêm con → đổi con → đăng xuất; số đã có tài khoản → đăng nhập bằng số này; liên kết bị gỡ; mất mạng rồi có mạng lại; bắt cập nhật; cỡ chữ "Rất lớn" không vỡ màn nào. (Bản mẫu đã có kịch bản tương tự 100 bước chạy trên Chrome.)
- **Thử trên máy thật** trước mỗi lần phát hành, theo danh sách kiểm tra:
  | Máy | Vì sao |
  |---|---|
  | Android cũ và yếu (Android 8–9, RAM 2–3GB) | phụ huynh hay dùng máy cũ |
  | Android mới (14–15), có Samsung | phổ biến nhất |
  | iPhone màn nhỏ (SE) | bố cục chật |
  | iPhone mới | |
  | Cỡ chữ hệ thống lớn nhất, mạng 3G chậm, chế độ máy bay | |

### 11.4 Thử nghiệm với phụ huynh thật
- 2 tuần với 5–10 phụ huynh (qua TestFlight và Google Play thử nghiệm nội bộ), có nhóm Zalo để báo lỗi.
- Trong nhóm thử có **ít nhất 3 phụ huynh lớn tuổi hoặc ít dùng điện thoại**. Đưa phiếu giấy và điện thoại, không giải thích gì, xem họ tự làm; ghi lại chỗ họ dừng lại hay hỏi.
- Tiêu chí lên store: không có lỗi làm sai số liệu, không crash (Sentry), mọi phụ huynh thử tự đi từ phiếu mã tới Trang chính được mà không cần hỏi, và tự trả lời được "hôm nay con có đi học không, con còn bài nào chưa làm".

---

## 12. Phát hành và vận hành

1. **Chuẩn bị** (thầy làm): tài khoản Apple Developer (99 USD/năm), Google Play Console (25 USD), tên app, biểu tượng.
   Mình làm: trang `/privacy` trên web, ảnh chụp màn hình cho store, tài khoản phụ huynh thử cho Apple duyệt.
2. **Google Play:** thử nghiệm nội bộ → thử nghiệm kín → phát hành dần 20% → 100% (dừng được nếu có lỗi).
3. **App Store:** TestFlight → nộp duyệt (dự trù 1–2 tuần nếu bị từ chối lần đầu) → phát hành dần (phased release).
4. **Khi có lỗi sau phát hành:**
   - Lỗi giao diện hay logic phía app: vá bằng EAS Update.
   - Lỗi số liệu: sửa server (deploy gấp theo quy trình CI/CD).
   - Lỗi nghiêm trọng: bật `maintenance` trong `GameConfig` để chặn ngay mà vẫn cho xem dữ liệu cũ.
5. **Theo dõi:** Sentry (crash app), log `[api m]` trên Heroku, số phiên hoạt động.

---

## 13. Các giai đoạn làm

> Mỗi giai đoạn một commit, có test, chạy `npx tsc --noEmit -p .`, `npx eslint`, `npm test` (và `npm run test:e2e` khi có giao diện web).
> Giai đoạn 2 và 3 đụng **phân quyền và số liệu**, nên đề xuất review hai lần theo `docs/ai-reviews/README.md` (khi thầy yêu cầu).

| GĐ | Nội dung | Thầy dùng được gì |
|---|---|---|
| 0 | ✅ Thầy chốt mục 14 · bản mẫu bấm thử được (https://claude.ai/artifact/FgJpfbqU6wNAifBC7Hxae8) để duyệt giao diện trước khi code | duyệt giao diện |
| 1 | ✅ (09/12) Bảng `ClassSession` / `Attendance` / `ClassSchedule`, trang **/teacher/attendance** (điểm danh + lịch học + gợi ý buổi sót), sửa file Excel. Logic thuần ở `shared/vn-date.ts`, `lib/attendance/schedule.ts`; ghi ở `lib/attendance/save.ts`; test `tests/attendance*.test.ts`, `tests/vn-date.test.ts`, e2e `tests/e2e/attendance.e2e.mjs` | điểm danh và lịch học trên web ngay, chưa cần app |
| 2 | ✅ (09/12) Bảng `Parent*`, trang **/teacher/parents** (in phiếu có QR), thẻ mã trong Hồ sơ học sinh (tab Cài đặt tài khoản), đặt lại mật khẩu phụ huynh, trang **Cài đặt app phụ huynh** (`/admin/settings`), trang `/p/{mã}` chỉ cách tải app, `/privacy`. Logic ở `lib/parent/*`; action `actions/parent.ts`; test `tests/parent-links.test.ts`, e2e `tests/e2e/parents.e2e.mjs` | phát phiếu cho phụ huynh trước |
| 3 | ✅ (09/12) `shared/parent-api.ts` (hợp đồng zod dùng chung web + app), `lib/parent-api/*` (phiên, giới hạn tần suất, điểm, BTVN, điểm danh, tổng quan), các route `/api/m/v1/*`, test `tests/parent-api.test.ts` | — |
| 4 | ✅ (09/12) App `mobile/` (Expo SDK 58, expo-router): cổng cập nhật / bảo trì / hết phiên / thầy gỡ con (`src/state/gate.tsx`), Chào mừng → Bước 1 nhập mã (quét QR `expo-camera` / gõ) → Bước 2 xác nhận con + quan hệ → Bước 3 tạo tài khoản (số đã có → Đăng nhập bằng số này, con được thêm sau), Đăng nhập, Đặt mật khẩu mới, Hướng dẫn nhanh, Tài khoản (cỡ chữ ×1/1,12/1,25 qua `src/ui/Text.tsx`, gọi thầy, Zalo, đổi mật khẩu, quyền riêng tư, đăng xuất, xoá tài khoản) | — |
| 5 | ✅ (09/12) Trang chính (câu Hôm nay `src/lib/today.ts`, Cần chú ý, bài đã chấm, đi học tháng), Đi học (lịch tuần, chuyển tháng, từng buổi, lịch tháng + bảng chi tiết ngày `src/lib/calendar.ts`), Bài và điểm (gộp đề web + BTVN `src/lib/work.ts`, 3 nút đếm), chi tiết bài web / BTVN, Mọi thay đổi gần đây; trạng thái mục 9 qua `src/components/DataState.tsx` (khung xương, lỗi + Thử lại, dải vàng mất mạng giữ dữ liệu cũ, dải đỏ làm mới lỗi, câu trống). Test: 68 Jest + RNTL (`mobile/__tests__`), Maestro (`mobile/maestro`), `tests/shared-sync.test.ts` giữ `mobile/src/shared` khớp `shared/`. Đã export bundle Android bằng Metro (1473 module) | — |
| 5b | ✅ (tối 09/12) Rà soát sau khi code xong (2 lượt review nội bộ web + app, kiểm chứng từng finding với code thật): **web** — cửa sổ in phiếu không mở được (`window.open` có `noopener` trả `null`; nay bỏ, phiếu cả lớp bị chặn thì có nút in lại), `getMyParentCard` là action không kiểm quyền (nay chỉ chính học sinh / thầy), lưu lại điểm danh y nguyên không làm `updatedAt` nhảy (phụ huynh không thấy "thầy điểm danh lúc" đổi), giới hạn theo IP chỉ đếm lần **sai** (họp phụ huynh chung Wi-Fi không bị khoá), lấy IP ở **cuối** `x-forwarded-for` (Heroku), phân trang hoạt động bằng con trỏ `ISO\|kind:id` (không sót mục cùng mốc), Trang chính lấy cả điểm danh tháng trước, "bài đã chấm" theo thời điểm nộp, con chưa xếp lớp chỉ hiện khoá đã làm, cache cấu hình 15 giây trong tiến trình, dọn phiên / mã chết quá 30 ngày khi đăng nhập / tạo mã, hỏi trước khi rời bảng điểm danh chưa lưu, `/p/%25` không 500, hộp mã / mật khẩu tạm không đóng khi lỡ bấm nền, `?month=` rỗng → tháng này; **app** — token có ngay cho API client sau đăng nhập (trước đây `/me` ngay sau đăng nhập bị 401 → tự đăng xuất), lịch tháng mỗi tuần một hàng (máy 360 dp không tràn 7 cột), mất mạng lần đầu báo "chưa có mạng" thay vì khung xương mãi, deep link `app/p/[code].tsx` + `+not-found.tsx`, Tài khoản không ghi đè danh sách con bằng cache cũ, đăng nhập: vẫn thêm con khi phải đổi mật khẩu / lỗi thêm con hiện ở màn nhập mã / không tải được `/me` thì huỷ phiên và báo thử lại, bấm lại cùng ngày ở Cần chú ý vẫn mở (`&t=`), quét lại cùng mã vẫn điền, giữ `first=1` qua màn quét, chặn bấm đôi từ bàn phím, nhiều 401 song song chỉ đăng xuất một lần, thời gian chờ 10 giây tính cả phần thân, đổi tháng giữ dữ liệu cũ, hướng dẫn đè lên Trang chính, ô đếm 2×2 khi chữ lớn, cấu hình tải lại khi app quay lại sau 5 phút. Test mới: `tests/attendance.test.ts` (updatedAt), `tests/parent-api.test.ts` (IP, cache, con trỏ, `?month=`), `mobile/__tests__/auth-token.test.tsx`, `endpoints.test.ts`, test mất mạng với QueryClient thật. **Biết mà chưa làm** (ghi để giai đoạn 6–7): xem trước mã trả cả họ tên con (màn xác nhận cần, mã là bí mật — chấp nhận, khác PLAN §7); kiểm tra xung đột điểm danh là đọc-rồi-ghi (hai lần lưu cách nhau vài ms có thể đè — hiếm); `mustChangePassword` chỉ app chặn, API không chặn; BTVN nộp lại giữ `createdAt` nên "nộp lúc / đúng hạn" là lần đầu; lớp có 2 ca một ngày chỉ điểm danh được ca 1; deep link `https://teacherduc.me/p/…` cần `public/.well-known/assetlinks.json` (SHA-256 chứng chỉ ký) và `apple-app-site-association` (Team ID) sau khi có build EAS. | — |
| 6 | Test máy thật + 2 tuần thử với phụ huynh, sửa lỗi | — |
| 7 | Trang `/privacy` ✅ (web + màn trong app); còn: `eas init`, build preview, ảnh chụp màn hình, nộp store, phát hành dần; điền `NEXT_PUBLIC_PARENT_APP_IOS_URL` / `NEXT_PUBLIC_PARENT_APP_ANDROID_URL` trên Heroku để trang `/p/{mã}` có link tải | phụ huynh tải app |

Đợt 2 (push, xin nghỉ, biểu đồ, nhận xét định kỳ, thông báo của thầy) và Đợt 3 (nghỉ lễ / học bù / đổi buổi lẻ, học phí, nhắn tin…) giữ như bản 1, sẽ viết kế hoạch riêng sau khi Đợt 1 chạy ổn.

---

## 14. Đã chốt ở bản 2–3 (09/12/2026)

| # | Câu hỏi | Thầy chốt |
|---|---|---|
| 1 | Phụ huynh đăng nhập bằng gì? | Số điện thoại + mật khẩu, không OTP ở Đợt 1. Quên mật khẩu thì thầy đặt lại trên web. |
| 2 | Điểm chính khi làm nhiều lần? | Điểm cao nhất (khớp ma trận và Excel của thầy), kèm số lần làm và điểm lần gần nhất. |
| 3 | Lịch học / 2 ca một ngày | **Thêm lịch cố định theo tuần vào Đợt 1** (mỗi buổi ghi rõ tại lớp hay online; thầy sửa lúc nào cũng được; app thấy ngay). Điểm danh vẫn chỉ buổi tại lớp; sau này bật được cho online. Nghỉ lễ, học bù, đổi buổi lẻ để Đợt 3. Hai ca/ngày: thiết kế đã hỗ trợ, chỉnh sau được. |
| 4 | Sentry | Đồng ý. Chỉ gửi lỗi kỹ thuật, lọc tên, SĐT, điểm. |
| 5 | Liên hệ thầy | Tạm dùng **024 8999 8668**. Số và Zalo lưu ở trang Cài đặt app phụ huynh trên web; đổi trên web là app hiện số mới, không cần cập nhật app. |
| 6 | Ghi chú điểm danh, nhận xét BTVN hiện cho phụ huynh | Có, trên web ghi rõ "Phụ huynh xem được" cạnh ô nhập. |
| 7 | Bản mẫu HTML | Có — https://claude.ai/artifact/FgJpfbqU6wNAifBC7Hxae8 |
| — | CMS riêng cho app | Không làm. Trang quản trị web hiện tại là CMS (mục 8.5). |

## 14b. Bản 4 — giao diện cho phụ huynh ít dùng công nghệ (09/12/2026, chờ thầy duyệt bản mẫu)

| Trước (bản 3) | Bản 4 | Vì sao |
|---|---|---|
| Đăng ký tài khoản trước, rồi mới nhập mã | **Bắt đầu từ phiếu mã**: quét QR / gõ mã → "Đây có phải con của bạn?" → tạo tài khoản (Bước 1/2/3) | Phụ huynh cầm phiếu thầy phát, làm theo đúng thứ tự trên phiếu; thấy tên con ngay nên yên tâm điền tiếp |
| Gõ mã bằng tay | **Quét mã QR trên phiếu** (vẫn gõ được) | Không gõ nhầm 8 ký tự |
| 5 tab: Tổng quan · Điểm danh · Bảng điểm · Bài tập · Tài khoản | **4 mục: Trang chính · Đi học · Bài và điểm · Tài khoản** | Ít lựa chọn hơn; "đề" và "bài tập về nhà" với phụ huynh đều là "bài của con" |
| Tổng quan là các khối số liệu | Trang chính có câu **Hôm nay** và danh sách **Cần chú ý** | Trả lời ngay câu phụ huynh hỏi nhiều nhất |
| Lọc theo khoá, nhiều nút lọc | Ba nút **Chưa làm / Chờ chấm / Đã chấm** có đếm | Bớt một tầng chọn |
| Mật khẩu + nhập lại mật khẩu | **Một ô + nút Hiện mật khẩu**, nhắc ghi vào sổ | Ít gõ, vẫn thấy mình gõ gì |
| Chỉ theo cỡ chữ máy | **Thêm Cỡ chữ trong app** (Vừa / Lớn / Rất lớn) | Nhiều người không biết chỉnh cỡ chữ máy |
| Có mặt / Muộn / Có phép / Vắng · 8.5 · ← | Có đi học / Đi muộn / Nghỉ có phép / Nghỉ không phép · **8,5** · "‹ Quay lại" | Lời đời thường, đúng cách viết số của người Việt |
| "Gỡ liên kết" | "Bỏ theo dõi" | Dễ hiểu |
| (không có) | Hướng dẫn nhanh 4 bước lần đầu; nút "Gọi thầy" ở mọi chỗ có thể bị kẹt | Có đường thoát khi không biết làm |

API đổi theo: thêm `POST /links/preview`, `POST /auth/register` nhận kèm `linkCode` + `relation` (mục 7, L4). Không đổi bảng dữ liệu.

## 15. Các quyết định đã chốt (bản 1, 09/12/2026)
1. Phụ huynh tự đăng ký trong app, rồi nhập mã liên kết do thầy hoặc con đưa. *(Bản 4 đổi thứ tự: nhập mã trước, tạo tài khoản sau — mục 14b.)*
2. Điểm danh chỉ áp dụng cho lớp OFFLINE. Phụ huynh của học sinh online chỉ xem điểm và BTVN.
3. Đợt 1 bảng điểm chỉ có điểm của con, không so sánh với lớp.
4. Tên app và tài khoản store chốt trước giai đoạn 7. Tạm đặt tên "Teacher Đức – Phụ huynh", tài khoản đứng tên cá nhân thầy.

## 16. Tham khảo app tương tự
| App | Học được gì |
|---|---|
| vnEdu Connect (VNPT) | Điểm danh dạng lịch, xin nghỉ trong app |
| SMAS (Viettel), eNetViet | Điểm theo môn kèm nhận xét; tài khoản phụ huynh do trường kích hoạt (mình dùng mã liên kết) |
| Easy Klass, Quản Lý & Điểm Danh, EDU Member | Lớp dạy thêm: điểm danh, nhận xét, học phí |
| ClassDojo | Tự báo vắng hoặc muộn (Đợt 2 của mình), nhắn tin hai chiều |

Nguồn: [vnEdu Connect](https://apps.apple.com/app/id1448464007), [vnEdu – Tuổi Trẻ](https://tuoitre.vn/vnedu-connect-cau-noi-giup-gia-dinh-va-nha-truong-gan-ket-chat-che-20250422164445035.htm),
[SMAS](https://apps.apple.com/vn/app/smas/id1434178665?l=vi), [eNetViet](https://fptshop.com.vn/tin-tuc/giai-tri/enetviet-la-gi-171809),
[Easy Klass](https://mwm.ai/apps/easy-klass/1450778064), [Quản Lý & Điểm Danh](https://apps.apple.com/app/id6448912318),
[EDU Member](https://apps.apple.com/kz/app/edu-member/id6480515128), [ClassDojo](https://www.classdojo.com/districts/solutions/family-engagement).
