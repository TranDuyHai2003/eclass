# API đăng bài giảng — teacherduc.me

Dùng để công cụ của giảng viên tự đăng **chương** và **bài học** (video YouTube) lên teacherduc.me.

## 1. Mã API

- Mã do quản trị web cấp, dạng `tdk_` + 40 ký tự.
- Mỗi yêu cầu gửi kèm header:

  ```
  Authorization: Bearer tdk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
  ```

- Mã chỉ đăng / sửa được bài giảng ở các khoá được cho phép. Không xem hay sửa được học sinh, điểm, xu.
- **Giữ mã bí mật.** Lộ mã thì báo quản trị web thu hồi và cấp mã mới.
- Mã giáo viên: tối đa 120 yêu cầu mỗi phút, link video chỉ YouTube.
- **Mã quản trị (chủ web)**: không giới hạn số yêu cầu, nhận mọi link video http(s), được sửa / xoá chương và xoá bài (mục 2b).

Địa chỉ gốc: `https://teacherduc.me/api/v1`

## 2. Các yêu cầu

### Xem khoá học và chương được phép

```
GET /api/v1/courses
```

Trả về:

```json
{
  "courses": [
    {
      "id": "cm…",
      "title": "LỚP 11 - XPS 2K10",
      "chapters": [
        {
          "id": "cm…",
          "title": "Chương 1",
          "position": 0,
          "hidden": false,
          "lessonCount": 12
        }
      ]
    }
  ]
}
```

### Tạo chương (thêm vào cuối khoá)

```
POST /api/v1/chapters
{ "courseId": "cm…", "title": "Chương 3: Hàm số", "hidden": false }
```

`hidden: true` thì học sinh chưa thấy chương (quản trị web bật lại trong trang quản lý khoá).

### Xem bài học trong chương

```
GET /api/v1/chapters/{chapterId}/lessons
```

### Tạo bài học

```
POST /api/v1/lessons
```

| Trường             | Bắt buộc | Ghi chú                                                                                                                          |
| ------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `chapterId`        | có       | id chương (lấy từ `GET /courses`)                                                                                                |
| `title`            | có       | tối đa 200 ký tự                                                                                                                 |
| `videoUrl`         | không    | link video. Mã giáo viên: chỉ YouTube (`https://www.youtube.com/watch?v=…`, `https://youtu.be/…`); mã quản trị: mọi link http(s) |
| `description`      | không    | mô tả bài, tối đa 5000 ký tự                                                                                                     |
| `isFree`           | không    | `true` = cho học thử miễn phí (mặc định `false`)                                                                                 |
| `hasHomework`      | không    | `true` = bài có bài tập về nhà nộp ảnh (mặc định `false`)                                                                        |
| `homeworkVideoUrl` | không    | link YouTube video chữa BTVN                                                                                                     |
| `position`         | không    | vị trí trong chương (0 = đầu). Bỏ trống = thêm vào cuối                                                                          |

Trả về `201` với `{ "lesson": { "id": "…", … }, "url": "/watch/…" }`.

### Sửa bài học

```
PATCH /api/v1/lessons/{lessonId}
{ "title": "Bài 2: Cực trị (bản mới)", "videoUrl": "https://youtu.be/…" }
```

Chỉ gửi các trường cần sửa. `"videoUrl": ""` = bỏ video.

> Mã giáo viên không xoá được. Mã quản trị xoá được — xem mục 2b.

## 2b. Chỉ mã quản trị (chủ web)

### Sửa chương: đổi tên, ẩn / hiện, đổi vị trí

```
PATCH /api/v1/chapters/{chapterId}
{ "title": "Chương 3 (mới)", "hidden": false, "position": 0 }
```

`position`: vị trí chương trong khoá (0 = đầu), các chương khác tự đánh số lại.

### Xoá bài học / chương

```
DELETE /api/v1/lessons/{lessonId}
DELETE /api/v1/chapters/{chapterId}        (xoá cả các bài trong chương)
```

Nếu bài / chương **đã có dữ liệu học sinh** (bài nộp, lượt làm đề, tiến độ học) thì bị chặn với mã `409` để tránh lỡ tay —
chắc chắn muốn xoá thì thêm `?force=1`, ví dụ `DELETE /api/v1/lessons/{lessonId}?force=1`. Dữ liệu học sinh của bài đó mất theo.

## 2c. Đề kiểm tra / BTVN online của bài học (07/12/2026)

Làm trọn gói một đề: tải PDF đề (và PDF lời giải) → tạo đề của bài + ma trận đáp án. Không cần mở trình duyệt.

### Tải file PDF

```
PUT /api/v1/files?fileName=De-Tinh-Hoa-So-08.pdf
Content-Type: application/pdf
<nội dung file PDF>
```

Trả về `201` với `{ "url": "https://cdn.teacherduc.me/documents/…pdf", "size": 123456 }`. Chỉ nhận PDF, tối đa 64MB.

### Xem đề của bài

```
GET /api/v1/lessons/{lessonId}/test
```

Trả về `{ "test": null }` nếu bài chưa có đề, hoặc thông tin đề + `sections` (ma trận đáp án) + `attemptCount` (số lượt học sinh đã làm).

### Tạo / sửa đề

```
PUT /api/v1/lessons/{lessonId}/test
```

| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| `pdfUrl` | có (đề mới) | link PDF đề, lấy từ `PUT /files` |
| `sections` | có (đề mới) | ma trận đáp án (xem dưới). Gửi khi sửa = **thay cả ma trận** |
| `title` | không | tên đề |
| `duration` | không | thời gian làm bài (phút), mặc định 45 |
| `type` | không | `HOMEWORK` (BTVN — có xu nộp đúng hạn, mặc định) hoặc `EXAM` (đề kiểm tra) |
| `showAnswers` | không | cho xem đáp án sau khi nộp (mặc định `true`) |
| `explanation` | không | link PDF lời giải (lấy từ `PUT /files`) |
| `dueDate` | không | hạn chung, `"2026-12-20T23:59"` = giờ Việt Nam; `null` = không hạn. Đề BTVN **mới** mà không gửi `dueDate` → web tự đặt hạn cho từng lớp theo lịch học (buổi cùng thứ tuần sau), xem `classDeadlines` trong kết quả. Đăng loạt đề luyện thì gửi `null` |

`sections`: mảng các phần, mỗi phần `{ "name": "...", "questions": [ ... ] }`. Mỗi câu:

| `type` | `correctAnswer` | Ghi chú |
|---|---|---|
| `MULTIPLE_CHOICE` | `"A"` … `"D"` (nhiều đáp án đúng: `"A,D"`) | |
| `TRUE_FALSE` | `"T"` / `"F"` | |
| `SHORT_ANSWER` | `"12,5"`; nhiều đáp án đúng ngăn bằng `/` có số thập phân hoặc `\|`: `"520/519,62"` | |
| `ESSAY` | bỏ trống | thầy chấm tay |
| `MULTIPLE_CHOICE_GROUP` | bỏ trống; `subQuestions: [{ "correctAnswer": "T" }, …]` (T = đúng, F = sai; nhận cả Đ / S) | câu đúng / sai 4 ý |

Mỗi câu có thể có `points` (mặc định 1). Điểm bài tự quy về thang 10.

Sửa ma trận khi học sinh đã làm: câu thứ i giữ nguyên câu cũ thứ i → bài làm cũ **không mất** và được **chấm lại** theo đáp án mới
(kết quả có `"regraded": true`).

Ví dụ: đề 22 câu (12 trắc nghiệm, 4 đúng sai, 6 trả lời ngắn) — xem `cong-cu-mau-de.py`.

### Gắn mức và đáp án bẫy (29/12/2026)

```
GET /api/v1/tests/{testId}/traps
PUT /api/v1/tests/{testId}/traps
```

GET trả về `questions` (số câu liền cả đề, đáp án đúng, mức, bẫy đang lưu) và `reasons` (danh mục mã lỗi để soạn). PUT nhận:

```json
{ "questions": [
  { "number": 3, "answer": "C", "level": "CB", "traps": { "A": { "reason": "OX12.DIR", "why": "đọc thẳng các mẫu số" } } },
  { "number": 19, "answer": "TTFT", "level": "TB+" },
  { "number": 27, "answer": "3", "level": "TB+", "traps": { "2,12": { "reason": "OX12.TIME", "why": "tính khoảng cách hai đường chéo nhau" } } }
] }
```

- `answer` phải khớp đáp án đang lưu trên web; lệch một câu là không lưu câu nào (`400`, ghi rõ câu sai).
- `level`: `CB`, `TB`, `TB+`, `NC`. Câu `NC` không bắt em làm lại.
- `traps`: khoá là đáp án sai (`A` … `D` hoặc đáp số sai). `why` nối sau "Có phải em …?", tối đa 160 chữ, học sinh đọc được. Câu đúng sai chỉ gửi mức: hai lựa chọn thì không đoán được em nhầm ở đâu, gửi bẫy là bị từ chối.
- GET còn trả `replies`: với từng đáp án, bao nhiêu em nhận đúng (`yes`), bao nhiêu em bảo sai chỗ khác (`no`), web đã thôi gợi ý chưa (`hidden`).
- Lưu ma trận của một đề khác (hơn một phần ba số đáp án đổi) thì mức và bẫy cũ bị bỏ hết, gửi lại bảng của đề mới. Thay file cho rõ hơn, sửa một đáp án thì vẫn giữ.
- Không đụng đáp án, điểm, bài đã nộp. Câu không gửi thì giữ nguyên.

## 2d. Phân đoạn video cho Trợ lý AI (12/12/2026)

Công cụ ở máy thầy cắt mỗi video thành các đoạn (ví dụ / dạng bài) và gửi lên; web dùng để học sinh bấm "Xem thầy giảng"
mở đúng phút, và để Trợ lý AI tìm đoạn khi học sinh hỏi. Kế hoạch: `docs/ai-reviews/ai-tim-bai/PLAN.md`. Mẫu Python: `cong-cu-mau-segments.py`.
**Cách lập mục lục cho tốt (chia đoạn, viết đề ví dụ, bẫy phụ đề tự động, bảng duyệt, prompt mẫu): [`huong-dan-ai-cat-doan-video.md`](huong-dan-ai-cat-doan-video.md).**

### Xem đoạn của bài

```
GET /api/v1/lessons/{lessonId}/segments
```

Trả về `{ "segments": [ { "id", "videoSource", "startSec", "endSec", "title", "exampleLatex", "summary", "tags", "difficulty", "position", "embedded", "mapped": ["questionId", …] } ] }`
(`embedded` = web đã tính xong vector tìm kiếm; `mapped` = các câu trong đề đã nối với đoạn).

### Gửi đoạn (thay toàn bộ đoạn của một video)

```
PUT /api/v1/lessons/{lessonId}/segments
{
  "videoSource": "LECTURE",
  "segments": [
    { "startSec": 1393, "endSec": 1710, "title": "VD3: Xét tính đơn điệu bằng đạo hàm",
      "exampleLatex": "Xét tính đơn điệu của hàm số $y = x^3 - 3x^2 + 2$.",
      "summary": "Tính y', xét dấu y' trên từng khoảng, kết luận đồng biến / nghịch biến.",
      "tags": ["đơn điệu", "đạo hàm", "hàm bậc ba"], "difficulty": "vừa" }
  ]
}
```

| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| `videoSource` | có | `LECTURE` = video bài giảng (`videoUrl`), `HOMEWORK` = video chữa BTVN (`homeworkVideoUrl`). Bài phải có video đó |
| `segments` | có | tối đa 200 đoạn, theo thứ tự thời gian; mảng rỗng = xoá hết đoạn của video đó |
| `startSec`, `endSec` | có | giây, số nguyên, `endSec` > `startSec` |
| `title` | có | tối đa 200 ký tự |
| `exampleLatex` | không | đề ví dụ thầy giảng trong đoạn, viết LaTeX trong `$…$` — **nên luôn điền**, AI tìm theo đây là chính |
| `summary` | không | tóm tắt cách giải, tối đa 2000 ký tự |
| `tags` | không | tối đa 20 từ khoá |
| `difficulty` | không | chuỗi tự do, vd `dễ` / `vừa` / `khó` |

Gửi lại cùng bài: đoạn có **nội dung chữ không đổi** (title + exampleLatex + summary + tags) giữ nguyên `id`, vector và các câu đã nối;
chỉ đổi mốc giây thì không phải tính lại gì. Đoạn không còn trong mảng mới bị xoá (câu nối với nó mất nối).
Trả về như `GET` kèm `"created"` = số đoạn mới. Vector tìm kiếm tính nền sau vài giây (cần web có khoá Gemini; chưa có thì tính sau).

Xoá đoạn một video: `DELETE /api/v1/lessons/{lessonId}/segments?videoSource=LECTURE`.

### Nối câu trong đề với đoạn video (học sinh bấm xem ngay, không tốn lượt AI)

```
PUT /api/v1/lessons/{lessonId}/test-video-map
{ "map": [
  { "question": 7, "segmentIndex": 2 },
  { "section": 2, "index": 1, "videoSource": "HOMEWORK", "segmentIndex": 0, "note": "chữa ở video BTVN" },
  { "questionId": "cm…", "segmentId": "cm…" }
] }
```

Chọn câu bằng một trong: `question` (số câu 1…n liên tục cả đề, như học sinh thấy), `section` + `index` (phần thứ mấy, câu thứ mấy trong phần, đếm từ 1),
hoặc `questionId` (từ `GET /lessons/{id}/test`). Chọn đoạn bằng `segmentIndex` (vị trí trong mảng `segments` đã gửi, **đếm từ 0**, kèm `videoSource`, mặc định `LECTURE`)
hoặc `segmentId`. Một câu nối được nhiều đoạn. Gửi là **thay toàn bộ** map của đề; `GET` cùng địa chỉ để xem. Bài phải có đề (mục 2c) và đoạn (ở trên) trước.

## 2e. Tài liệu đính kèm + mốc lời giải từng câu (13/12/2026)

Hai bước cuối của một bài, trước đây phải mở trình duyệt. Dùng chung mã `tdk_`, cùng quyền khoá học.

### Xem tài liệu đính kèm của bài

```
GET /api/v1/lessons/{lessonId}/attachments
```

Trả về `{ "attachments": [{ "id", "name", "url", "type", "createdAt" }] }` theo thứ tự gắn.

### Gắn tài liệu đính kèm (tab "Tài liệu đính kèm")

```
POST /api/v1/lessons/{lessonId}/attachments
{ "name": "De-Tinh-Hoa-So-08.pdf", "url": "https://cdn.teacherduc.me/documents/…pdf" }
```

- `url`: link https, thường lấy từ `PUT /api/v1/files`. `type` (không bắt buộc): kiểu file; bỏ trống thì tự đoán theo đuôi tên (`.pdf` → `application/pdf`).
- Link đã gắn vào bài này rồi → **không gắn trùng**, trả lại tài liệu cũ với `"created": false`. Gắn mới → `"created": true`. Chạy lại cả quy trình nhiều lần vẫn an toàn.
- Tối đa 50 tài liệu mỗi bài. Xoá tài liệu: vẫn làm trên web.

### Xem mốc lời giải đang lưu

```
GET /api/v1/tests/{testId}/solution-marks
```

`testId` lấy từ `GET /api/v1/lessons/{lessonId}/test` (trường `test.id`). Trả về:

```json
{
  "testId": "…", "lessonId": "…",
  "solutionPdfUrl": "https://cdn.teacherduc.me/documents/…LoiGiai.pdf",
  "questions": [{ "id": "cmx…", "number": 1 }, { "id": "cmx…", "number": 2 }],
  "marks": null
}
```

`questions`: các câu theo thứ tự, `number` = số câu trên web (đếm cộng dồn qua các phần). `marks`: mốc đang lưu (cùng cấu trúc như khi gửi), `null` nếu chưa có hoặc đã đổi file lời giải.

### Lưu mốc lời giải (như nút Lưu ở trang /teacher/tests/solutions/{testId})

```
PUT /api/v1/tests/{testId}/solution-marks
```

Thân giống hệt dữ liệu trang web lưu:

| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| `numPages` | có | số trang PDF lời giải (1–2000) |
| `items` | có | mốc từng câu: `{ "<id câu hoặc số câu>": { "page": 3, "y": 41.5, "end": { "page": 4, "y": 12 }, "label": "Câu 5", "source": "auto" } }` |
| `layout` | không | vùng nội dung theo % trang `{ "top", "bottom", "left", "right" }`, mặc định cả trang |
| `boundaries` | không | mọi nhãn câu dò được `[{ "page", "y" }]` — dùng làm điểm kết thúc khi câu không có `end` |
| `solutionMarks` | không | các dòng tiêu đề "Lời giải" `[{ "page", "y" }]` |
| `version`, `algoVersion`, `method` | không | như trang web (`method`: `"text"` / `"ocr"`) |
| `pdfUrl` | không | nếu gửi thì phải **đúng** file lời giải hiện tại của đề, khác → `409` (mốc tính trên file khác sẽ lệch) |

- `page` đếm từ 1; `y` = % chiều cao trang tính từ trên xuống (0–100). `end` phải nằm sau điểm bắt đầu.
- Khoá của `items` là id câu (như trang web lưu) **hoặc** số câu `"1"`, `"2"`… (như `number` ở trên).
- Gửi lại = **thay toàn bộ** mốc của đề.
- Trả về `{ "success": true, "count": 22, "skipped": [] }`: `count` = số câu đã lưu mốc; `skipped` = khoá bị bỏ (câu không thuộc đề, số câu vượt quá, mốc ngoài số trang).
- Đề phải có PDF lời giải trước (`explanation` ở `PUT /api/v1/lessons/{lessonId}/test`), chưa có → `400`.

## 2f. Lịch học tuần của lớp (01/01/2027)

Chỉ mã không giới hạn khoá. `GET /api/v1/schedules` trả `{ classes: [{ id, name, schedules }] }`.

```
PUT /api/v1/classes/{classId}/schedule
{ "items": [{ "weekday": 5, "startTime": "18:00", "endTime": "20:00", "mode": "OFFLINE" }] }
```

`weekday`: 1 = Thứ 2 … 7 = Chủ nhật, giờ Việt Nam. Yêu cầu này **thay cả lịch tuần** của lớp, nên phải gửi đủ mọi buổi. Danh sách rỗng bị từ chối.

## 3. Lỗi

Mọi lỗi trả JSON `{ "error": "…" }` (tiếng Việt):

| Mã  | Nghĩa                                                           |
| --- | --------------------------------------------------------------- |
| 400 | dữ liệu sai (thiếu tên, link không phải YouTube…)               |
| 401 | thiếu mã / mã sai / mã đã thu hồi                               |
| 403 | mã không được đăng vào khoá đó                                  |
| 404 | không tìm thấy khoá / chương / bài                              |
| 409 | xoá bài / chương đã có dữ liệu học sinh mà chưa thêm `?force=1` |
| 429 | gửi quá nhanh                                                   |

## 4. Ví dụ (curl)

```bash
KEY="tdk_xxxxxxxx…"

# 1. Lấy khoá + chương
curl -s https://teacherduc.me/api/v1/courses -H "Authorization: Bearer $KEY"

# 2. Đăng bài học vào chương
curl -s -X POST https://teacherduc.me/api/v1/lessons \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"chapterId":"cm…","title":"Bài 5: Tiệm cận","videoUrl":"https://youtu.be/abc123","hasHomework":true}'
```

## 5. Ví dụ (Python)

```python
import requests

API = "https://teacherduc.me/api/v1"
HEADERS = {"Authorization": "Bearer tdk_xxxxxxxx…"}

courses = requests.get(f"{API}/courses", headers=HEADERS).json()["courses"]
chapter_id = courses[0]["chapters"][0]["id"]

r = requests.post(f"{API}/lessons", headers=HEADERS, json={
    "chapterId": chapter_id,
    "title": "Bài 5: Tiệm cận",
    "videoUrl": "https://youtu.be/abc123",
})
r.raise_for_status()
print(r.json()["lesson"]["id"])
```
