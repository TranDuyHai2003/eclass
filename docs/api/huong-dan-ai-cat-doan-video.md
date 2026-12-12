# Hướng dẫn cho AI: lập mục lục đoạn video bài giảng và gửi lên teacherduc.me

Tài liệu này dành cho **trợ lý AI chạy ở máy thầy Đức** (ví dụ công cụ `tdk.py` hoặc một trợ lý AI lập trình) và người vận hành nó.
Đọc hết trước khi làm. Cách gọi API chi tiết nằm ở [`dang-bai-giang.md`](dang-bai-giang.md) mục 2c–2d; tài liệu này nói **làm thế nào để mục lục tốt**.

## 1. Việc cần làm, và vì sao

Mỗi bài học trên teacherduc.me có một video YouTube bài giảng (`videoUrl`) và có thể có thêm một video chữa BTVN (`homeworkVideoUrl`).
Video **không được cắt hay tải lại**. Việc của bạn là lập một **mục lục có mốc giờ** cho video: mỗi mục ("đoạn") là một ví dụ, một câu chữa hoặc một phần lý thuyết,
kèm đề ví dụ, tóm tắt cách giải và từ khoá. Sau đó gửi mục lục lên web qua API.

Web dùng mục lục này để:
- khi học sinh gửi một đề bài (gõ chữ hoặc chụp ảnh), **Trợ lý AI tìm đoạn thầy đã giảng đúng dạng đó** rồi mở video tại đúng giây;
- khi học sinh bấm nút cạnh một câu trong đề BTVN đã được nối với đoạn, mở ngay đoạn thầy chữa câu đó.

Web tìm đoạn bằng chữ của 4 trường `title`, `exampleLatex`, `summary`, `tags` (tìm theo nghĩa và theo từ). Đoạn **không có đề ví dụ** hoặc **tên chung chung**
("Ví dụ 2") gần như không bao giờ được tìm thấy. Chất lượng mục lục quyết định chất lượng Trợ lý AI.

## 2. Đầu vào bạn có

| Thứ | Lấy ở đâu |
|---|---|
| Danh sách khoá, chương, bài; `lessonId`, `videoUrl`, `homeworkVideoUrl` | `GET /api/v1/courses`, `GET /api/v1/chapters/{chapterId}/lessons` |
| Đề BTVN của bài (PDF đề, PDF lời giải, ma trận câu) | `GET /api/v1/lessons/{lessonId}/test` → `pdfUrl`, `explanation`, `sections` |
| Phụ đề có mốc giờ | Phụ đề tiếng Việt **tự động** của YouTube (video của thầy đều có). Ví dụ: `yt-dlp --skip-download --write-auto-subs --sub-langs vi --sub-format vtt <link>` |
| Chữ trên bảng / slide | Chụp khung hình tại các mốc (ví dụ tải bản 360p bằng `yt-dlp -f "bv*[height<=360]"` rồi `ffmpeg -ss <giây> -i video.mp4 -frames:v 1 anh.jpg`) và đọc bằng AI đọc ảnh |

Video của thầy ở chế độ **không công khai** (unlisted), dài 1–2 giờ. Không đăng lại, không chia sẻ link video ra ngoài.

## 3. Quy trình cho một bài học

1. **Lấy thông tin bài**: `lessonId`, link video bài giảng, link video chữa BTVN (nếu có), đề BTVN của bài (nếu có).
2. **Lấy phụ đề** của từng video. Gộp các dòng phụ đề thành đoạn văn có mốc giây.
3. **Chia đoạn** theo mục 4, dựa vào lời thầy nói ("ví dụ 1", "câu 3", "bây giờ sang dạng…", "các em chép đề…").
4. **Đọc đề trên bảng**: với mỗi đoạn, chụp 1–3 khung hình trong khoảng 10–60 giây đầu đoạn (lúc đề vừa viết xong), đọc đề ra LaTeX.
   Có PDF đề BTVN thì đối chiếu: đề trên bảng thường chính là một câu trong PDF, nên chép theo PDF cho chính xác.
5. **Viết các trường** theo mục 5.
6. **Tự kiểm** theo mục 7. Sửa hết lỗi trước khi đi tiếp.
7. **Đưa thầy duyệt**: xuất bảng như mục 8 để thầy liếc và sửa. **Không gửi khi thầy chưa đồng ý.**
8. **Gửi lên**: `PUT /api/v1/lessons/{lessonId}/segments` — gửi riêng `videoSource: "LECTURE"` và `videoSource: "HOMEWORK"`.
9. **Nối câu BTVN** (video chữa BTVN): `PUT /api/v1/lessons/{lessonId}/test-video-map` — câu n nối với đoạn thầy chữa câu n.
10. **Kiểm lại**: `GET /api/v1/lessons/{lessonId}/segments` — đủ số đoạn; sau vài phút `embedded: true`. Mở thử `https://teacherduc.me/watch/{lessonId}?t=<startSec>`
    (video chữa BTVN: thêm `&v=homework`) xem có đúng chỗ.

## 4. Quy tắc chia đoạn (quan trọng nhất)

- **Một đoạn = một ví dụ / một câu chữa / một phần lý thuyết.** Không gộp hai ví dụ khác dạng vào một đoạn.
  Hai ví dụ cùng dạng giảng liền nhau vẫn tách thành hai đoạn, mỗi đoạn một đề.
- **Độ dài**: thường 2–10 phút. Dưới 45 giây chỉ khi là câu chữa rất ngắn. Trên 15 phút thì xem lại, có thể đang gộp nhiều ví dụ.
- **`startSec`** = lúc thầy **bắt đầu đọc hoặc viết đề** (lùi thêm 3–5 giây), không phải giữa lời giải. Học sinh bấm vào phải thấy đề ngay.
- **`endSec`** = lúc thầy giải xong ví dụ đó (trước khi sang ví dụ sau). Các đoạn **không chồng lên nhau**; có khoảng trống giữa hai đoạn là bình thường.
- **Bỏ qua**, không tạo đoạn: chào hỏi, điểm danh, chờ học sinh chép bài, nghỉ giữa giờ, chuyện ngoài lề, chữa bài kiểm tra không liên quan đến bài học.
- **Lý thuyết / công thức**: tạo đoạn `"Lý thuyết: …"`, `exampleLatex` là công thức hoặc định lý chính.
- **Video chữa BTVN**: mỗi câu một đoạn, `title` dạng `"Chữa câu 3: <dạng bài>"`. Thầy chữa gộp nhiều câu cùng dạng thì vẫn tách theo câu nếu nghe rõ mốc từng câu.
- Thứ tự đoạn trong mảng **theo thời gian tăng dần**. Một video tối đa 200 đoạn (thực tế 1–2 giờ thường 15–40 đoạn).

## 5. Cách viết từng trường

| Trường | Viết thế nào | Tốt | Không tốt |
|---|---|---|---|
| `title` (bắt buộc, ≤ 200 ký tự) | "VDn: " + **dạng bài cụ thể** | `VD2: Tìm m để hàm số bậc ba đồng biến trên R` | `Ví dụ 2`, `Bài tập`, `Phần 3` |
| `exampleLatex` (≤ 4000) | **Chép nguyên đề ví dụ** như trên bảng / PDF, công thức trong `$…$`. Trắc nghiệm thì chép cả 4 phương án | `Tìm $m$ để hàm số $y = x^3 + mx^2 + 3x + 1$ đồng biến trên $\mathbb{R}$.` | Để trống; chép lời giải; đề do bạn tự nghĩ ra |
| `summary` (≤ 2000) | 1–3 câu: **các bước giải chính** và công thức then chốt | `Đồng biến trên R ⇔ $y' \ge 0$ với mọi $x$: $a > 0$ và $\Delta' \le 0$.` | Chép cả lời giải dài; "Thầy giảng rất hay" |
| `tags` (≤ 20 từ, mỗi từ ≤ 50 ký tự) | 3–8 từ khoá **học sinh hay gõ**, có dấu: tên dạng, khái niệm, từ đồng nghĩa | `["đơn điệu", "đồng biến", "tham số m", "hàm bậc ba"]` | `["toán", "hay", "vd2"]` |
| `difficulty` (≤ 20) | `dễ` / `vừa` / `khó` | `vừa` | |

Quy ước LaTeX: phân số `\dfrac{a}{b}`, căn `\sqrt{x}`, tập số `\mathbb{R}`, `\le` `\ge` `\ne`, tích phân `\int_0^1 f(x)\,dx`, giới hạn `\lim_{x \to +\infty}`.
Chỉ dùng `$…$` (không dùng `$$…$$`), không dùng Markdown (`**`, `#`) trong các trường.

**Không bịa.** Không đọc được đề (bảng mờ, khuất) và không có trong PDF thì để `exampleLatex` trống và ghi rõ trong bảng duyệt để thầy điền,
còn hơn điền đề sai. Đề sai làm Trợ lý AI chỉ học sinh tới nhầm đoạn.

## 6. Bẫy của phụ đề tự động

Phụ đề tự động **nghe** lời thầy, không thấy bảng, nên hay sai ở công thức:

| Phụ đề ghi | Thường là |
|---|---|
| "x bình", "x mũ hai" | $x^2$ |
| "x mũ ba trừ ba x bình" | $x^3 - 3x^2$ |
| "đen ta phẩy", "đen ta" | $\Delta'$, $\Delta$ |
| "y phẩy", "đạo hàm phẩy" | $y'$ |
| "căn x", "căn bậc hai của" | $\sqrt{x}$ |
| "trên", "phần" (trong phân số) | $\dfrac{\ldots}{\ldots}$ |
| "tích phân từ không đến một" | $\int_0^1$ |

Vì vậy: **mốc thời gian lấy từ phụ đề, còn đề lấy từ bảng / PDF.** Không chép công thức từ phụ đề vào `exampleLatex` nếu chưa đối chiếu được với hình hay PDF.

## 6b. Bài học từ lần chạy thử thật (12/12/2026, 4 bài 6.1 / 7.1 / 7.2 / 7.3)

Công cụ mẫu làm đúng các điều dưới đây: [`scripts/segment-video.mjs`](../../scripts/segment-video.mjs) (đầu file có cách chạy).

- **Mốc giờ trong phụ đề đưa cho AI viết bằng GIÂY** (`[735s] …`), không viết `12:15`: viết phút:giây thì AI hay bịa mốc vượt độ dài video.
- **Chỉ phụ đề thì chia đoạn kém** (lời thầy ít khi đọc to số câu). Chụp khung hình mỗi 45 giây, cho AI đọc **nhãn câu trên màn hình**
  ("TDHT 5", "Ví dụ 3"), **trang a/b** của tài liệu và loại khung (đề / lời giải / lý thuyết) rồi đưa dòng thời gian này kèm phụ đề:
  ranh giới đoạn khớp nhãn màn hình. Gộp sẵn các khung liên tiếp cùng nhãn thành **quãng** ("690–1005s: Ví dụ 1") đưa kèm — AI bám ranh giới
  tốt hơn hẳn so với chỉ có 200+ dòng khung rời (bài 7.1). Số "VDn" trong tên đoạn lấy theo **nhãn màn hình**, không theo số câu PDF.
  Video livestream có khung chat bên phải (tên học sinh) → cắt bỏ trước khi gửi ảnh.
- **PDF đánh số theo khối**: số câu quay về 1 là khối mới (khối ví dụ trên lớp rồi khối "BÀI TẬP VỀ NHÀ"; hoặc Phần 1/2/3 trắc nghiệm / đúng sai /
  trả lời ngắn). Câu online đánh số liên tục cả đề = cộng dồn các phần. Hai câu "TDHT 3" ở hai khối là hai câu khác nhau — AI hay nhầm khối,
  nhất là video chữa BTVN gán vào khối trên lớp → so đề đoạn với đầu đề cùng số ở mọi khối để chọn khối (code làm được, không cần AI).
- **Thầy có thể chiếu tài liệu KHÁC PDF** (bài 7.1: tài liệu giảng "Ví dụ n", PDF BTVN "TDHT n"): ví dụ trùng số vẫn là câu khác.
  **Không** nhận ra bằng số trang (thầy hay chiếu bản đầy đủ 19–39 trang trong khi PDF đề trên web 9–21 trang mà vẫn cùng câu):
  đọc đề trên màn hình cho mọi đoạn, chỉ dùng đề chép từ PDF khi khớp đề trên màn hình.
- **Đoạn dưới ~75 giây** hay là câu thầy chỉ nhắc rồi bỏ qua → chỉ giữ (từ 30 giây) khi khung hình xác nhận đúng câu đó
  (thầy giảng nhanh ví dụ cơ bản, chữa nhanh câu trắc nghiệm); còn lại bỏ và ghi chú cho thầy (thầy thêm lại nếu cần).
- Câu hiện trên màn hình mà không đoạn nào mang số đó → báo thầy "có thể thiếu đoạn" (AI hay gộp hai ví dụ liền nhau).
- Gemini có lúc **từ chối chép nguyên văn** đề phổ biến (`finishReason: RECITATION`) → chia lô nhỏ, câu vẫn bị từ chối thì để trống cho thầy điền.
- LaTeX trong JSON hay mất gạch chéo (`\text` thành tab + "ext") → sửa lại trước khi gửi.
- **Chia đoạn và chép đề phải dùng model tốt**: model dự phòng rẻ hơn (3.1-flash-lite) chia sai hẳn (đặt tên "VD4–VD13", nhầm khối).
  Model chính quá tải (503) thì chờ / chạy lại sau, đừng âm thầm hạ model. Đọc khung hình thì model dự phòng vẫn đủ.
- Chi phí đo được: video 2,5–3 giờ ≈ 20 lần gọi, ~300 nghìn token vào, ~5–9 phút (đọc 200–250 khung hình chiếm phần lớn).
- **Thầy duyệt trên web**: bấm nhãn "N đoạn AI" (hoặc "Mục lục") cạnh bài trong trang soạn khoá → trang **Mục lục video**
  (`/teacher/lessons/{lessonId}/video-index`): xem video, sửa giờ bằng nút "lấy giây đang xem", sửa đề (xem trước công thức), nối câu BTVN, lưu.

## 7. Tự kiểm trước khi đưa thầy duyệt

- [ ] Mỗi đoạn có `title` theo dạng bài cụ thể, không trùng nhau trong cùng video.
- [ ] Hầu hết đoạn có `exampleLatex` là **đề**, không phải lời giải; công thức nằm trong `$…$`, đóng mở đủ cặp.
- [ ] `startSec < endSec`, số nguyên giây; các đoạn theo thứ tự thời gian và không chồng nhau; `endSec` không vượt độ dài video.
- [ ] Không có đoạn chào hỏi / nghỉ / ngoài lề.
- [ ] `tags` có từ khoá học sinh hay gõ (thử tự hỏi: "học sinh gặp đề này sẽ gõ gì?").
- [ ] Video chữa BTVN: số đoạn "Chữa câu …" khớp số câu thầy chữa; số câu khớp với đề (`GET …/test`).
- [ ] Mở thử vài mốc trên YouTube (`&t=<giây>s`): vào đúng lúc đề hiện trên bảng.

## 8. Bảng đưa thầy duyệt

Xuất một bảng (Markdown hoặc CSV) cho mỗi video, ví dụ:

| # | Từ – đến | Tên đoạn | Đề ví dụ | Tóm tắt | Ghi chú cho thầy |
|---|---|---|---|---|---|
| 0 | 12:05 – 18:40 | VD1: Xét tính đơn điệu của hàm bậc ba | Xét tính đơn điệu của $y = x^3 - 3x^2 + 2$ | Tính $y'$, giải $y'=0$, lập bảng xét dấu | |
| 1 | 18:40 – 26:10 | VD2: Tìm m để hàm số đồng biến trên R | (bảng mờ, chưa đọc được) | $y' \ge 0\ \forall x$: $a>0$, $\Delta' \le 0$ | **Thầy điền đề giúp** |

Cột `#` là vị trí đoạn trong mảng (đếm từ 0), dùng làm `segmentIndex` khi nối câu. Thầy sửa xong thì gửi đúng bản đã sửa.

## 9. Gửi lên và nối câu

Ví dụ thân yêu cầu gửi đoạn (đầy đủ trường):

```json
{
  "videoSource": "LECTURE",
  "segments": [
    {
      "startSec": 725, "endSec": 1120,
      "title": "VD1: Xét tính đơn điệu của hàm bậc ba",
      "exampleLatex": "Xét tính đơn điệu của hàm số $y = x^3 - 3x^2 + 2$.",
      "summary": "Tính $y' = 3x^2 - 6x$, giải $y' = 0$, lập bảng xét dấu $y'$, kết luận khoảng đồng biến / nghịch biến.",
      "tags": ["đơn điệu", "đồng biến", "nghịch biến", "đạo hàm", "hàm bậc ba"],
      "difficulty": "dễ"
    }
  ]
}
```

Ví dụ nối câu với đoạn (video chữa BTVN, câu 1 → đoạn 0, câu 3 → đoạn 2):

```json
{ "map": [
  { "question": 1, "videoSource": "HOMEWORK", "segmentIndex": 0 },
  { "question": 3, "videoSource": "HOMEWORK", "segmentIndex": 2 }
] }
```

Lưu ý khi gửi:
- Mỗi lần `PUT …/segments` là **thay toàn bộ** đoạn của video đó. Đoạn giữ nguyên chữ (`title` + `exampleLatex` + `summary` + `tags`) thì giữ được các câu đã nối;
  **đổi chữ của một đoạn là mất nối** của đoạn đó → sửa xong phải gửi lại map.
- `PUT …/test-video-map` cũng **thay toàn bộ** map của đề: gửi đủ mọi câu cần nối trong một lần.
- `segmentIndex` đếm **từ 0** theo mảng `segments` vừa gửi; `question` đếm **từ 1** liên tục cả đề như học sinh thấy.
- Mã giáo viên tối đa 120 yêu cầu mỗi phút; gặp `429` thì chờ rồi gửi lại.
- Gửi xong, web tự tính dữ liệu tìm kiếm cho đoạn mới (vài phút). Chưa xong thì đoạn vẫn tìm được theo chữ.

## 10. Câu lệnh mẫu (prompt) để chia đoạn từ phụ đề

Nếu bạn dùng một mô hình ngôn ngữ để chia đoạn, có thể dùng lời dặn sau (thay phần trong `<…>`):

```text
Bạn lập mục lục cho một video bài giảng Toán THPT của thầy giáo, từ phụ đề tự động tiếng Việt (có mốc giây).
Bài học: <tên bài>. Đề BTVN của bài (nếu có): <danh sách câu hoặc "không có">.
Chia video thành các đoạn: mỗi đoạn là MỘT ví dụ, MỘT câu chữa hoặc MỘT phần lý thuyết. Bỏ qua chào hỏi, điểm danh, nghỉ, chuyện ngoài lề.
startSec = lúc thầy bắt đầu đọc/viết đề (lùi 3–5 giây); endSec = lúc giải xong ví dụ đó. Các đoạn không chồng nhau, theo thứ tự thời gian.
Mỗi đoạn trả: startSec, endSec, title ("VDn: <dạng bài cụ thể>" hoặc "Chữa câu n: <dạng bài>" hoặc "Lý thuyết: …"),
summary (1–3 câu các bước giải chính), tags (3–8 từ khoá học sinh hay gõ, có dấu), difficulty (dễ/vừa/khó),
exampleGuess (đề ví dụ đoán từ lời thầy, LaTeX trong $…$), exampleConfidence (cao/thấp).
Phụ đề tự động hay nghe sai công thức: KHÔNG coi exampleGuess là chắc chắn; đề thật sẽ được đọc lại từ bảng / PDF.
Trả về JSON: { "segments": [ … ] }.
Phụ đề:
<[mm:ss] lời thầy …>
```

Sau bước này vẫn phải **đọc đề trên bảng / PDF** (mục 3 bước 4) để điền `exampleLatex`, rồi bỏ `exampleGuess` / `exampleConfidence` trước khi gửi.

## 11. Bảo mật

- **Mã API `tdk_…` chỉ để trong biến môi trường** (`TDK_API_KEY`). Không đưa vào lời dặn gửi cho dịch vụ AI, không commit vào kho mã, không dán vào chat.
- Không cần và không được lấy dữ liệu học sinh cho việc này.
- Không chia sẻ link video không công khai ra ngoài.

Mẫu Python gửi đoạn + map: [`cong-cu-mau-segments.py`](cong-cu-mau-segments.py).
