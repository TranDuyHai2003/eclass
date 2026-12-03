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
      "chapters": [{ "id": "cm…", "title": "Chương 1", "position": 0, "hidden": false, "lessonCount": 12 }]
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

| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| `chapterId` | có | id chương (lấy từ `GET /courses`) |
| `title` | có | tối đa 200 ký tự |
| `videoUrl` | không | link video. Mã giáo viên: chỉ YouTube (`https://www.youtube.com/watch?v=…`, `https://youtu.be/…`); mã quản trị: mọi link http(s) |
| `description` | không | mô tả bài, tối đa 5000 ký tự |
| `isFree` | không | `true` = cho học thử miễn phí (mặc định `false`) |
| `hasHomework` | không | `true` = bài có bài tập về nhà nộp ảnh (mặc định `false`) |
| `homeworkVideoUrl` | không | link YouTube video chữa BTVN |
| `position` | không | vị trí trong chương (0 = đầu). Bỏ trống = thêm vào cuối |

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

## 3. Lỗi

Mọi lỗi trả JSON `{ "error": "…" }` (tiếng Việt):

| Mã | Nghĩa |
|---|---|
| 400 | dữ liệu sai (thiếu tên, link không phải YouTube…) |
| 401 | thiếu mã / mã sai / mã đã thu hồi |
| 403 | mã không được đăng vào khoá đó |
| 404 | không tìm thấy khoá / chương / bài |
| 409 | xoá bài / chương đã có dữ liệu học sinh mà chưa thêm `?force=1` |
| 429 | gửi quá nhanh |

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
