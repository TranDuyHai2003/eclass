# Kế hoạch: Trợ lý AI định vị video giảng bài — "câu này thầy giảng ở video nào, phút mấy?"

> Claude Code · 10/12/2026 · Trạng thái: **thầy chốt 10/12 (Gemini 2.5 Flash, làm GĐ 1→3); GĐ 1 + 2 + 3 xong 10/12 (chưa deploy; cần `GEMINI_API_KEY` trên Heroku)** — mục 8 lấy mặc định như đề nghị (hạn mức chỉ tính lượt gọi AI; AI chỉ gợi ý hướng; chấp nhận iframe như trước; local đổi image `pgvector/pgvector:pg15` giữ nguyên volume, không cần restore; `difficulty` chuỗi tự do)
>
> Thay cho bản nháp đầu (cùng ngày) vốn định lập kho bằng cách OCR PDF đề. Bản này dùng dữ liệu phân đoạn video do công cụ `tdk.py` ở máy thầy bơm lên qua API v1.

## 0. Mục tiêu

Học sinh không biết làm một câu Toán (bấm nút ngay cạnh câu trong đề / BTVN, hoặc gõ chữ / gửi ảnh vào ô Hỏi AI) → hệ thống:
1. **Hướng dẫn ngắn gọn** cách giải (công thức hiện bằng KaTeX đã có sẵn).
2. **Chỉ đúng video và đoạn** thầy giảng dạng đó (từ `startSec` đến `endSec`), bấm là phát đúng đoạn trên web. Không in link YouTube ra giao diện.

AI chỉ *tìm trong video của thầy* và gợi ý hướng; không chấm bài, không trò chuyện tự do.

## 1. Phân chia việc

| Bên | Việc |
|---|---|
| **Máy thầy (`tdk.py`)** | Bóc phụ đề, cắt mỗi video thành 20–35 phân đoạn `{ videoSource, startSec, endSec, title, exampleLatex, summary, tags, difficulty }`, bắn lên qua API v1 (mã `tdk_` hiện có). Gắn sẵn câu BTVN/đề ↔ đoạn video. |
| **Repo eclass (Hải)** | Bảng + API nhận dữ liệu, tạo embedding, API hỏi AI, player tua giây, nút cạnh câu, ô Hỏi AI, thống kê cho thầy. |

## 2. Hiện trạng đã kiểm tra (10/12/2026)

- **Postgres Heroku 17.10 (essential-0)** có sẵn extension `vector 0.8.2`, `pg_trgm`, `unaccent` (chưa bật). **Local** đang chạy `postgres:15-alpine` **không có `vector`** → phải đổi image trong `docker-compose.yml` sang `pgvector/pgvector:pg17` (tiện thể đồng bộ bản PG với Heroku; cần dump/restore DB local một lần).
- **Player YouTube** ([VideoPlayer.tsx](../../../components/player/VideoPlayer.tsx)) là `<iframe>` embed thường, chưa có YouTube IFrame API → chưa tua được bằng code. Phát từ giây N chỉ cần thêm `start=N` vào URL embed; nhưng "bấm thẻ khác → tua ngay không tải lại" và Mini-Player cần nạp IFrame API (`player.seekTo`).
- **Về "không lộ link YouTube":** iframe embed hiện tại đã để lộ mã video trong HTML trang (ai mở DevTools đều thấy) — đây là tình trạng từ trước, không phải do tính năng này. Tính năng mới chỉ cam kết: API trả về `lessonId` + giây, **không bao giờ trả `videoUrl`**; giao diện không in link. Muốn giấu hẳn phải đổi cách phát video (ngoài phạm vi).
- Trang watch đã có `?v=homework` để chọn video chữa BTVN → tham số mới `?t=` dùng chung: `/watch/{lessonId}?t=1393` (bài giảng) và `/watch/{lessonId}?v=homework&t=1393`.
- API v1 (`lib/lesson-api.ts`): đã có `GET/PUT /lessons/{id}/test`; `GET` trả `questions[].id` theo thứ tự → `tdk.py` lấy được `questionId`. Khuyến nghị cho `test-video-map` nhận **cả** `questionId` lẫn `{ section, index }` (số thứ tự) để công cụ không phải tra id.
- KaTeX đã có (`katex` ^0.19). Nén ảnh + tải lên đã có (`/api/upload/image`, dùng cho BTVN).
- Giới hạn tần suất theo phiên/IP đã có ở `/api/m/v1` → tái dùng cho `/api/ai/ask`.
- Chưa có tích hợp LLM nào trong repo; `GEMINI.md` chỉ là quy trình review.

## 3. Dữ liệu (Prisma, migration `…_video_segments`)

```prisma
enum VideoSource { LECTURE HOMEWORK }   // bài giảng chính / video chữa BTVN

model VideoSegment {
  id           String      @id @default(cuid())
  lessonId     String
  videoSource  VideoSource
  startSec     Int
  endSec       Int
  title        String                  // "VD3: Xét tính đơn điệu bằng đạo hàm"
  exampleLatex String?                 // đề ví dụ, LaTeX
  summary      String?                 // tóm tắt cách giải
  tags         String[]
  difficulty   String?                 // dễ / vừa / khó
  position     Int         @default(0)
  /// gemini-embedding, 768 chiều — Prisma chưa hỗ trợ kiểu vector, khai báo Unsupported
  embedding    Unsupported("vector(768)")?
  embedModel   String?                 // model + phiên bản đã dùng
  textHash     String?                 // hash(title+exampleLatex+summary+tags) → chỉ embed lại khi đổi
  createdAt / updatedAt
  lesson       Lesson @relation(onDelete: Cascade)
  questionMaps QuestionVideoMap[]
  @@index([lessonId, videoSource])
}

model QuestionVideoMap {           // 0 đ tiền AI: câu có sẵn trên web → đoạn video
  questionId String
  segmentId  String
  note       String?
  @@id([questionId, segmentId])
  question Question    @relation(onDelete: Cascade)
  segment  VideoSegment @relation(onDelete: Cascade)
}

model AiChatLog {
  id          String   @id @default(cuid())
  userId      String
  source      String   // "button" | "chat"
  questionId  String?
  inputText   String?  // chữ học sinh gõ hoặc chữ AI đọc từ ảnh
  imageUrl    String?
  answer      String?  // hướng dẫn (markdown + LaTeX)
  segmentIds  String[] // đoạn đã gợi ý
  clickedId   String?  // đoạn học sinh bấm xem (cho thống kê)
  tokens      Int?
  ok          Boolean  @default(true)
  createdAt   DateTime @default(now())
  @@index([userId, createdAt])
  @@index([createdAt])
}
```

- Migration SQL tay: `CREATE EXTENSION IF NOT EXISTS vector; … unaccent; … pg_trgm;` + cột vector + index `hnsw (embedding vector_cosine_ops)` + index GIN trigram trên `unaccent(title || exampleLatex || summary)`. Chạy được cả local (sau khi đổi image) và Heroku (`release: prisma migrate deploy` đã có).
- `tdk.py` gửi lại đề → `questionId` giữ nguyên theo thứ tự (quy tắc `applyTestMatrix` hiện có) nên map không gãy; câu bị xoá → map tự xoá (Cascade).

## 4. API v1 cho `tdk.py` (Bearer `tdk_…`, cùng quyền khoá như bài giảng)

| | |
|---|---|
| `GET /api/v1/lessons/{id}/segments` | `{ segments: [{ id, videoSource, startSec, endSec, title, … , mapped: [questionId] }] }` |
| `PUT /api/v1/lessons/{id}/segments` | Body `{ videoSource: "LECTURE"\|"HOMEWORK", segments: [...] }` → **thay toàn bộ** đoạn của nguồn đó (như `sections` của put-test). Kiểm tra: `0 ≤ startSec < endSec`, ≤ 200 đoạn, chuỗi ≤ 2000 ký tự, bài phải có video tương ứng. Đoạn cũ có `textHash` trùng giữ nguyên id + embedding (map không mất); đoạn mới → xếp hàng embed. |
| `PUT /api/v1/lessons/{id}/test-video-map` | Body `{ map: [{ questionId?, section?, index?, segmentIndex | segmentId }] }` → thay toàn bộ map của đề bài này. `segmentIndex` = vị trí đoạn trong lần PUT segments gần nhất (0-based). |
| `DELETE …/segments?videoSource=` | xoá đoạn một nguồn. |

Embedding tạo **sau khi trả lời** (`after()`), theo lô 50, bằng Gemini Embedding; thiếu khoá API hoặc lỗi → đoạn vẫn lưu, cột `embedding` null, cron `/api/cron/embed-segments` bù (mẫu cron push phụ huynh). Tài liệu bổ sung vào `docs/api/dang-bai-giang.md` + mẫu Python `docs/api/cong-cu-mau-segments.py`.

## 5. Hỏi AI — `POST /api/ai/ask` (học sinh đăng nhập)

Vào: `{ questionId? , text?, imageUrl? }` (ít nhất một), nguồn `button | chat`.

1. **Quyền & hạn mức:** tài khoản đã duyệt; hạn mức 15 lượt/ngày (cấu hình ở Cài đặt admin, như app phụ huynh), giới hạn IP; ảnh ≤ 1 MB đã nén. Tập bài được tìm = bài trong khoá học sinh được xem (cùng luật với trang watch: đã duyệt → mọi khoá đã công bố; cộng bài `isFree`).
2. **Đường tắt 0 đ:** có `questionId` và `QuestionVideoMap` có dòng → trả ngay thẻ video, không gọi AI (vẫn ghi log, không trừ lượt). Chỉ khi học sinh bấm thêm "Hướng dẫn cách giải" mới gọi AI.
3. **Đọc đề:** Gemini (Flash, có ảnh) → `{ latex, topic, keywords }` (JSON schema). Có `questionId` nhưng chưa map → gửi kèm ảnh câu cắt từ PDF đề (mốc cắt câu đã có) để AI đọc.
4. **Tìm ứng viên:** embed chữ đã đọc → `ORDER BY embedding <=> $1` top 8, hợp với top 8 trigram/full-text (unaccent) → gộp ≤ 12, **lọc theo lessonId được phép** ngay trong SQL.
5. **Chọn + hướng dẫn:** Gemini (chữ) nhận đề + ≤ 12 đoạn (title, exampleLatex, summary) → JSON `{ picks: [{ segmentId, why }] (0–2), guide: "markdown+LaTeX" }`. Không khớp → `picks: []`, `guide` vẫn gợi hướng và nói rõ "chưa thấy video thầy giảng đúng dạng này".
6. Trả `{ guide, videos: [{ lessonId, lessonTitle, videoSource, startSec, endSec, title }], remaining }` — **không có URL video**. Ghi `AiChatLog`.
7. `POST /api/ai/ask/{logId}/click` ghi `clickedId` khi học sinh bấm thẻ (cho thống kê).

**Model:** theo thầy chọn Gemini Flash qua `@google/genai` (SDK chính thức), khoá `GEMINI_API_KEY` trên Heroku; không có khoá → nút ẩn, API trả 503 "AI chưa bật". Tên model để trong biến môi trường `GEMINI_MODEL` (mặc định bản Flash mới nhất tại thời điểm làm — em sẽ kiểm tra lại danh sách model lúc code, "2.5 Flash" có thể đã có bản mới hơn). Embedding: `gemini-embedding-001` (768 chiều, cắt bớt từ 3072 để index nhẹ). Prompt hệ thống cố định; mọi lỗi/refusal → "AI đang bận", không trừ lượt.

Chi phí: thầy ước 150–350k VND/tháng; em sẽ ghi `tokens` vào log để sau 1 tuần có số thật.

## 6. Giao diện

### 6.1. Player tua giây (`/watch/[lessonId]?t=&v=`)
- Đổi `VideoPlayer` YouTube sang **YouTube IFrame API** (script `https://www.youtube.com/iframe_api`, `new YT.Player`), giữ giao diện cũ; prop `startSec`; hàm `seekTo` qua ref. Drive/CDN giữ nguyên.
- `?t=` đọc ở server, truyền xuống player. Thẻ video trong cùng bài → `seekTo`, khác bài → chuyển trang với `?t=`.
- **Mini-Player** (giai đoạn 3): hộp nhỏ góc phải dưới ở trang làm BTVN/đề (`TestTakerClient`), cùng component player, có nút phóng to / đóng; chỉ hiện khi học sinh bấm thẻ video.

### 6.2. Nút cạnh từng câu
- Trong `TestTakerClient` (đề/BTVN online) và màn kết quả `ResultReview`: nút nhỏ "🎬 Xem thầy giảng" nếu câu có map (lấy map theo `testId` một lần khi tải trang), nếu không thì "💡 Hỏi AI" → gọi `/api/ai/ask` với `questionId`.
- Chỗ hiện kết quả: panel trượt bên phải (desktop) / bottom sheet (mobile): hướng dẫn (KaTeX) + thẻ video.

### 6.3. Ô Hỏi AI nổi
- Nút tròn góc phải dưới ở mọi trang học sinh (trừ trang world/game); mở hộp chat: ô chữ + dán/tải ảnh (crop sẵn có) + lịch sử 20 lượt gần nhất + số lượt còn lại. Trả lời hiện dần (stream) nếu SDK hỗ trợ, không thì khung xương 5–15 giây.
- Ghi rõ: "AI chỉ gợi ý và tìm video thầy đã giảng; lời giải chuẩn là của thầy."

### 6.4. Trang giáo viên `/teacher/ai-stats`
- 7 ngày / 30 ngày: top câu (đề + số câu) được hỏi nhiều, top đoạn video được bấm, số lượt không tìm thấy (để thầy biết dạng nào thiếu video), bảng log gần nhất (lọc theo lớp). Nút đánh dấu "gợi ý sai" để em chỉnh prompt.
- Thêm cột "đoạn video" vào trang quản lý bài học để thầy thấy bài nào đã có phân đoạn.

### 6.5. Trang "Mục lục video" cho thầy duyệt / sửa (12/12/2026)
Vì sao: mục lục lập tự động (`scripts/segment-video.mjs`, mục 8.2) là **bản nháp** — thầy phải duyệt; sửa file JSON không hợp với thầy.
- Đường dẫn `/teacher/lessons/[lessonId]/video-index` (quyền thầy / admin như mọi trang `/teacher`); mở từ huy hiệu "N đoạn AI" ở trình dựng khoá học, và nút "Mục lục video" khi bài có video mà chưa có đoạn.
- Hai thẻ: **Video bài giảng** / **Video chữa BTVN**. Trái: player YouTube (component `VideoPlayer` có sẵn, `ref.seekTo`). Phải: danh sách đoạn theo thời gian.
- Mỗi đoạn: từ – đến (mm:ss, nút "lấy giây đang phát"), tên, đề ví dụ (ô chữ + xem trước KaTeX), tóm tắt, từ khoá, độ khó; bấm mốc → player tua tới đó; xoá; thêm đoạn mới.
- Nối câu BTVN online (thẻ chữa BTVN): mỗi câu chọn đoạn (danh sách thả xuống).
- Lưu = server action gọi đúng `replaceSegments` / `replaceTestVideoMap` của `lib/segment-api.ts` (cùng kiểm tra dữ liệu, cùng cơ chế giữ id + embedding + map khi chữ không đổi), ngữ cảnh `ApiCtx` dựng từ phiên đăng nhập của thầy (mọi khoá). Lưu đoạn trước rồi lưu map (map dùng vị trí đoạn vừa lưu).
- Không thêm bảng / migration. Test: logic lưu qua `tests/segment-api.test.ts` (ngữ cảnh web), e2e mở trang + sửa + lưu.

## 7. Giai đoạn (mỗi giai đoạn một commit, `npm test` + `tsc` + eslint; có UI thì `test:e2e`)

| GĐ | Việc | Thầy nhận được |
|---|---|---|
| **1** ✅ 10/12 | Image Postgres local `pgvector/pgvector:pg15`; migration `20261212000000_ai_video` (extension vector/pg_trgm/unaccent, hàm `immutable_unaccent` + `segment_search_text`, 3 bảng, index hnsw + gin trigram); `lib/segment-api.ts` + API v1 `segments` (GET/PUT/DELETE) + `test-video-map` (GET/PUT); `lib/ai/provider.ts` + `gemini.ts` + `embed-queue.ts` + cron `/api/cron/embed-segments`; `VideoPlayer` YouTube IFrame API (`startSec`, `ref.seekTo`, fallback iframe) + `?t=` trên `/watch`; tài liệu mục 2d + `cong-cu-mau-segments.py`; test `tests/segment-api.test.ts` (9) + e2e `video-seek.e2e.mjs` (4 bước, phát thật từ giây 30) | **bơm dữ liệu bài ôn HK1 10-11-12 lên được ngay**; mở `/watch/{id}?t=1393` là phát đúng giây |
| **2** ✅ 10/12 | `lib/ai/ask.ts` + `POST/GET /api/ai/ask` + `/api/ai/ask/[logId]/click` (đường tắt map không tốn AI/lượt → đọc đề (ảnh qua Gemini, chữ bỏ qua) → embedding + `lib/ai/search.ts` cosine ∪ trigram top 8 → AI chọn ≤2 + hướng 2–4 dòng), hạn mức theo ngày VN (`lib/ai/quota.ts`, mặc định 15, admin đổi ở `/admin/settings` → `aiAssistant` trong GameConfig, `lib/ai/config.ts`), giới hạn IP 60/15′, log `AiChatLog`; nhà cung cấp giả lập `AI_FAKE=1` (`lib/ai/fake.ts`, cho dev/e2e); ô Hỏi AI nổi `components/ai/AskAiFab` + `AskAiPanel` (chữ + ảnh nén qua `/api/upload/homework`, KaTeX, lịch sử 20 lượt, sự kiện `tdk:ask-ai` để GĐ 3 mở từ câu hỏi) + `VideoCard` (không lộ link YouTube) → `/watch?t=` tua trong trang; test `tests/ai-ask.test.ts` (9) + e2e `ask-ai.e2e.mjs` (6 bước, bấm chuột thật qua CDP để player tự phát sau chuyển trang). Chưa làm: bộ đo 30 câu thử (cần khoá Gemini thật + dữ liệu đoạn video của thầy) | học sinh hỏi được; tỉ lệ tìm đúng + token/lượt đo khi có khoá |
| **3** ✅ 10/12 | `lib/ai/lookup.ts` + `GET /api/ai/question-map?testId=` (câu đã nối + AI bật) và `GET /api/ai/video?lessonId=&source=` (link video cho Mini-Player, kiểm quyền khoá); `components/ai/AskQuestionButton` (hook `useQuestionMap` tải một lần theo đề; "Xem thầy giảng" nếu đã nối — chạy cả khi AI tắt, "Hỏi AI" nếu chưa nối và AI bật) gắn vào hàng câu ở `TestTakerClient` (đề/BTVN) và chi tiết câu ở `ResultReview` (màn kết quả, cạnh nút Xem đáp án); `components/ai/MiniPlayer` toàn cục (sự kiện `tdk:play-video`, góc trái dưới 400×225, cùng video → chỉ tua, nút phóng to sang `/watch?t=` từ giây đang xem) — `AskAiPanel` mở Mini-Player ở trang `/watch/*/quiz`, `/watch/*/results`, `/courses/*/final-test` trên màn ≥ 640 px (điện thoại vẫn sang trang bài học; YouTube không phát khi iframe < 200×200); `VideoPlayer`: tua khi video chưa bắt đầu dùng `loadVideoById({startSeconds})` thay seekTo (đệm nhẹ, phát được sau chuyển trang), thêm `data-start`/`data-state`; cột `AiChatLog.flagged` (migration `20261212000001_ai_flag`); `lib/ai/stats.ts` + `/teacher/ai-stats` (7/30 ngày, lọc lớp: lượt hỏi, gọi AI, nối sẵn, không tìm thấy, bấm xem, token; top 10 câu, top 10 đoạn (link mở đúng phút), 50 log gần nhất, nút "Đánh dấu sai" → `actions/ai-stats.ts`), mục "Trợ lý AI" ở menu thầy; test `tests/ai-ask.test.ts` +3 (12), e2e `ask-ai.e2e.mjs` +2 bước (8). Lưu ý e2e: YouTube trong Chrome headless lúc phát lúc không (kể cả player chính) → kiểm phát thật là "mềm" (ghi chú ⏭ khi không có tín hiệu), cấu trúc iframe/start= kiểm chặt — Mini-Player cần thầy bấm thử trên trình duyệt thật một lần | thầy xem tuần này lớp hổng chỗ nào |
| sau | Streaming trả lời; trang làm đề chưa có vùng cắt câu nên chưa tự đính kèm ảnh câu ở đó (màn kết quả đã có — mục 9 "Đợt hoàn thiện"); app phụ huynh không liên quan | |

GĐ 1 không cần khoá Gemini để nhận dữ liệu (chỉ embedding bị hoãn tới khi có khoá).

## 8. Cần thầy chốt

1. **Khoá Gemini API**: thầy tạo ở Google AI Studio rồi đặt `GEMINI_API_KEY` vào Heroku (em hướng dẫn), hay đưa em đặt? Gemini API có bậc miễn phí nhưng giới hạn lượt/phút, chắc đủ cho thử nghiệm; dùng thật nên bật trả phí.
2. **Hạn mức** 15 lượt/ngày: tính cả lượt "đường tắt" (có map, 0 đ) hay chỉ lượt gọi AI? Em đề nghị chỉ tính lượt gọi AI.
3. **Hướng dẫn cách giải**: chỉ gợi ý hướng (2–4 dòng) hay cho phép AI giải chi tiết? Em đề nghị chỉ hướng + công thức cần dùng, để học sinh vẫn phải xem video.
4. **Lộ mã video**: chấp nhận hiện trạng iframe (mã video có trong HTML) như trước, đúng không?
5. **Local DB**: em đổi `docker-compose.yml` sang `pgvector/pgvector:pg17` và restore lại DB local — thầy OK?
6. `difficulty` dùng giá trị gì: `de | vua | kho`?

7. ✅ **Thầy chốt 10/12/2026:** bài kiểm tra (EXAM) đang làm dở → ẩn nút cạnh câu, máy chủ từ chối hỏi theo câu; trong giờ làm bài (thời lượng đề + 10 phút) chặn cả ô chat tự do; BTVN vẫn vừa làm vừa xem video; thầy không bị chặn. Nút nổi "Hỏi AI" ẩn ở mọi trang làm đề và các trang `/teacher`.

8. **(11/12/2026) Model**: khoá mới không dùng được Gemini 2.5 Flash (mục 8.1) → đề xuất đổi mặc định sang `gemini-3.5-flash-lite` (Google gợi ý thay thế; giá theo trang tổng hợp $0,30 / $2,50 mỗi 1M token). Chờ thầy chốt.

### 8.1. Thử bằng khoá Gemini miễn phí trên máy local (chưa cần khoá trả phí)

Gemini API có bậc miễn phí: tạo khoá ở Google AI Studio (`https://aistudio.google.com/apikey`, đăng nhập Google, không cần thẻ). Giới hạn theo phút / theo ngày thấp (cỡ chục lượt / phút, vài trăm lượt / ngày với 2.5 Flash; con số Google đổi luôn — xem trong AI Studio) → đủ để thử tay và chạy bộ 30 câu, **không đủ cho 200 học sinh**. Bậc miễn phí Google được dùng nội dung gửi lên để cải thiện sản phẩm → chỉ dùng thử ở local với đề toán, không dùng cho production.

1. Thêm vào `.env` local (không commit): `GEMINI_API_KEY=<khoá>` và `CRON_SECRET=thu-local`.
2. Bật web **không** kèm `AI_FAKE=1`: `npm run dev`.
3. Tính lại embedding bằng model thật: mở `http://localhost:3000/api/cron/embed-segments?key=thu-local` (dữ liệu `scripts/ai-demo.ts` trước đó mang vector của AI giả lập; cron tự tính lại mọi đoạn lệch model, và tìm theo nghĩa chỉ so vector cùng model). Kết quả `pending: 0` là xong.
4. Đăng nhập `hs.ai.demo@test.local` / `demo1234` → hỏi thử bằng chữ và ảnh; hoặc đo cả bộ: `node --env-file=.env --no-experimental-strip-types -r ./tests/setup/register.cjs tests/tools/eval-ask.ts bo-cau.json` (khoá phải vào bằng `--env-file`: `tests/setup/register.cjs` bỏ khoá chỉ có trong `.env` để `npm test` không gọi Gemini thật).
5. Thử xong muốn quay lại AI giả lập: bỏ `GEMINI_API_KEY` khỏi `.env`, bật lại với `AI_FAKE=1` rồi gọi cron lần nữa. `npm test` không đụng tới vector thật (hàng đợi thường chỉ tính đoạn chưa có embedding).

#### Kết quả chạy thử bằng khoá miễn phí thật (11/12/2026)

- **Khoá mới không gọi được `gemini-2.5-flash` / `gemini-2.5-flash-lite`** (404 "no longer available to new users", Google gợi ý `gemini-3.5-flash-lite`). Khoá trả phí tạo mới chắc cũng vậy → **cần thầy chốt lại model** (mục 8 điểm 8). Tạm chạy bằng `GEMINI_MODEL=gemini-3.5-flash-lite` (đặt ở lệnh chạy / biến môi trường, code chưa đổi mặc định). `gemini-embedding-001` dùng được bình thường.
- Dòng 3.x trả 400 khi `thinkingBudget: 0` (bước đọc ảnh) → `thinkingConfigFor()` trong `lib/ai/gemini.ts`: 2.x giữ số 0, 3.x dùng `thinkingLevel: MINIMAL` (đo: 0 token suy nghĩ ở 3.5-flash-lite / 3.5-flash / 3.1-flash-lite).
- Google hay trả 503 "high demand" (6/11 câu ở một lượt chạy) → `retryOnce()` thử lại đúng 1 lần sau 1,5 s khi 500/503; lượt sau 11/11 không lỗi.
- Gợi ý ở đề tiệm cận thay số ra luôn đáp án (x = −3, y = 2 = phương án A) → siết `ANSWER_PROMPT`: công thức dạng tổng quát, không thay số của đề, không nêu kết quả bước nào; chạy lại không còn lộ.
- `npm test` dính khoá thật trong `.env` (11 test AI trượt, có test gọi Gemini thật) → `register.cjs` đặt `GEMINI_API_KEY=""` trừ khi khoá truyền từ dòng lệnh (Prisma tự đọc lại `.env` nên phải đặt rỗng, không xoá được).
- Kết quả với `gemini-3.5-flash-lite` trên dữ liệu demo (9 đoạn): **11/11 câu chữ chọn đúng đoạn** (đề đổi số, viết tắt không dấu, câu ngoài chương trình → "chưa thấy video", nút cạnh câu nối sẵn 0 lượt, xin gợi ý, câu chưa nối + gõ đề); **3/3 câu ảnh** (đề in có phân số + 4 phương án, đề tích phân chữ nghiêng) đọc đúng, chọn đúng đoạn + giây. Chữ: 1,3–6 s, ~1.600–2.400 token/câu; ảnh: 2,4–4,9 s, ~3.100 token/câu. Dữ liệu demo nhỏ → chưa phải tỉ lệ thật; cần bộ 30 câu trên video thật.
- Giá `gemini-3.5-flash-lite` (trang tổng hợp, chưa đối chiếu trang Google): $0,30 / 1M token vào, $2,50 / 1M token ra.

### 8.2. Lập mục lục tự động (`scripts/segment-video.mjs`, 11–12/12/2026, khoá miễn phí, 4 bài 6.1 / 7.1 / 7.2 / 7.3)

Chạy ở máy (không phải trên web): `yt-dlp` lấy phụ đề tự động + link luồng → `ffmpeg` chụp khung hình mỗi 45 s (cắt khung chat livestream
bên phải) → Gemini đọc nhãn câu / trang / loại khung → Gemini chia đoạn (phụ đề mốc giây + dòng thời gian khung hình + PDF đề) →
chép đề từ PDF + đọc đề trên màn hình, đối chiếu → `LECTURE.json` / `HOMEWORK.json` / `map.json` / `review.md` → `send` qua API v1. Kết quả là **bản nháp**: thầy duyệt ở trang Mục lục video (6.5).

Những gì học được (đã thành code + test `tests/segment-video-tool.test.ts`):
- Chỉ phụ đề: chia đoạn kém. Thêm nhãn đọc từ khung hình ("TDHT n", "trang a/b") + suy nghĩ MEDIUM: bài giảng 7.3 đúng gần hết ranh giới.
- Mốc giờ đưa AI bằng giây (`[735s]`); viết m:ss thì AI bịa mốc vượt độ dài video.
- PDF đánh số theo **khối** (về 1 là khối mới); câu online = cộng dồn các phần. AI hay nhầm khối (video BTVN gán vào khối ví dụ trên lớp → bảng nối rỗng) → `fixBlock` so đề với đầu đề cùng số ở mọi khối, video BTVN ưu tiên khối ứng đề online.
- Thầy chiếu bản tài liệu **đầy đủ** (19–39 trang) trong khi PDF đề trên web 9–21 trang → đoán "tài liệu khác" theo số trang **sai** (7.2 bị gắn nhầm 12 đoạn) → bỏ; thay bằng đọc đề trên màn hình mọi đoạn, chỉ dùng đề PDF khi khớp (`pickProblem`). Video BTVN 7.3 mở đầu 14 phút chữa đề khác (logo cánh dơi) → nhận ra, không nối nhầm câu 3.
- Đoạn < 75 s hay là câu thầy chỉ nhắc rồi bỏ qua → bỏ (ghi chú), trừ khi dài ≥ 30 s và khung hình xác nhận đúng câu (7.3: TDHT 1–3 giảng nhanh; 7.1: chữa nhanh câu trắc nghiệm).
- Số "VDn" trong tên đoạn lấy theo nhãn màn hình (7.1: AI tự đánh VD1–VD15 liên tục, màn hình Ví dụ 1–21); gộp khung cùng nhãn thành quãng (`labelRuns`) đưa AI làm gợi ý ranh giới → bài giảng 7.1 ranh giới khớp nhãn.
- Câu hiện trên màn hình mà không đoạn nào ghi số đó → cảnh báo "có thể thiếu đoạn" (7.3: VD13 nuốt TDHT 14).
- Bước chia đoạn / chép đề **không** hạ xuống model dự phòng: 3.1-flash-lite chia bài 7.3 sai hẳn. 12/12 Google trả 503 hàng loạt cho 3.5-flash-lite (có lượt 50/52 lần gọi phải sang dự phòng) → bước quan trọng chờ / chạy lại sau.
- Gemini có lúc **từ chối chép nguyên văn** đề phổ biến (`finishReason: RECITATION`, trả rỗng) → chia lô nhỏ dần, đoạn vẫn bị từ chối thì để trống cho thầy điền.
- LaTeX một gạch chéo trong JSON (`\text` → tab + "ext") → `restoreLatexEscapes` (cả phía web, `lib/ai/gemini.ts`).
- Chi phí: video 2,5–3 giờ ≈ 20–25 lần gọi, ~300 nghìn token vào, 5–9 phút (đọc 200–250 khung hình chiếm phần lớn). Ước 189 bài × 2 video ≈ 110 triệu token vào + 7–8 triệu token ra ≈ 50–60 USD theo giá 3.5-flash-lite ($0,30 / $2,50 mỗi 1M) (khoá miễn phí không chạy nổi khối lượng này trong ngày).

Lỗi web tìm ra khi chạy thật: gửi video bài giảng rồi gửi ngay video BTVN → lượt embedding thứ hai bị gộp vào lượt đầu (chỉ chọn đoạn bài giảng), đoạn BTVN nằm chờ cron → `embedSoon` hẹn thêm một lượt (test hồi quy trong `tests/segment-api.test.ts`). Gemini 504 (hết giờ ~30 s) → gọi thẳng model dự phòng.

### 8.3. Đo Trợ lý AI trên mục lục thật (12/12/2026, `tests/tools/eval-ask.ts`, gemini-3.5-flash-lite)

Dữ liệu: mục lục tự động 4 bài (6.1 / 7.1 / 7.2 / 7.3, 8 video, 129 đoạn, **55 câu BTVN nối với đoạn chữa**) gửi vào DB local qua API v1,
chưa qua thầy duyệt. Bộ 35 câu (scratchpad, không commit vì có ảnh đề): đề đổi số / diễn đạt lại ở bài giảng, đề BTVN thầy đã chữa (gõ lại, ảnh cắt từ PDF),
đề BTVN thầy **không** chữa nhưng cùng dạng, gõ không dấu / viết tắt, 4 câu ngoài phạm vi (Oxyz, xác suất, tiếng Anh, logarit), 2 câu bẫy cùng hai đường cong
nhưng hỏi diện tích (6.1) / thể tích (7.1).

| | Kết quả |
|---|---|
| Chọn đúng đoạn (thẻ đầu tiên) | **35/35** (một lượt dính 504 của Google, chạy lại đúng; sau đó sửa: 504 → gọi thẳng model dự phòng) |
| Câu ngoài phạm vi → "chưa thấy video" | 4/4 |
| Ảnh đề (6 ảnh) | 6/6 đọc đúng, chọn đúng |
| Thời gian | chữ 1,7–5 s; ảnh 3,5–6 s; có lượt 13–28 s khi model chính 503 phải thử lại / sang dự phòng |
| Token | ~3.500–5.000 / câu (ảnh ~5.000–7.000) → ước 1,2–2,4 USD / 1000 lượt hỏi |

Bấm thử giao diện học sinh (CDP, Gemini thật, bài 7.3): hỏi chữ → thẻ VD13 → `/watch?t=3770` phát đúng giây; trang làm đề có 4 nút "Xem thầy giảng"
(câu 3, 4, 6, 7) + 7 nút "Hỏi AI"; bấm câu 4 → Mini-Player video chữa BTVN `start=1378`. Trang Mục lục video của thầy hiển thị đúng dữ liệu thật.

Hạn chế của bộ đo: câu do em soạn từ chính PDF của 4 bài (dễ hơn câu học sinh gõ thật); mới 4 bài nên ít đoạn gây nhiễu. Đo lại khi có
nhiều bài + câu hỏi thật trong `AiChatLog` (trang `/teacher/ai-stats`, nút "Đánh dấu sai").

## 9. Test

- Logic: kiểm tra đầu vào segments (start<end, đoạn chồng lấn vẫn cho phép?), giữ id khi textHash trùng, map theo `{section,index}` ↔ `questionId`, lọc quyền khoá trong SQL, hạn mức ngày (giờ VN), đường tắt không trừ lượt, parse JSON AI thiếu trường, không có khoá → 503.
- Mock Gemini trong test (không gọi mạng); `tests/tools/eval-ask.ts` chạy bộ 30 câu thật khi có khoá, in bảng đúng/sai + token.
- e2e: `/watch/{id}?t=` phát đúng giây (kiểm tra `player.getCurrentTime()` ≥ t); ô Hỏi AI với API mock trả thẻ video → bấm → Mini-Player hiện.
- **Bộ test luồng nghiệp vụ GĐ 1–3 (10/12/2026)**: `tests/ai-flow.test.ts` (24 test, một bộ dữ liệu xuyên suốt: 2 lớp, khoá lớp A có chương ẩn, khoá lớp B, học sinh lớp A / lớp B / chưa xếp lớp / chưa duyệt, thầy, admin) đi theo thứ tự thầy đẩy đoạn → nối câu ↔ đoạn → học sinh bấm nút / gõ đề / gửi ảnh → thầy đẩy lại đoạn → thống kê. Kiểm: giữ id + embedding + map khi chữ không đổi, mất map khi đổi chữ, xoá đoạn HOMEWORK không ảnh hưởng LECTURE; quyền theo khoá + chương ẩn trong SQL; đường tắt map không trừ lượt; hạn mức theo ngày VN; giới hạn IP; ảnh ngoài CDN / 404 / sai loại / quá 2 MB → không trừ lượt; AI lỗi → UPSTREAM không trừ lượt; ghi click chỉ đoạn thuộc lượt của mình; thống kê đếm đúng theo lớp / 7 vs 30 ngày, nhãn câu theo số thứ tự học sinh thấy, cờ gợi ý sai; admin tắt AI / đổi hạn mức.
  - Hai lỗi tìm ra khi rà + viết test (đã sửa): thống kê đánh số câu theo `position + 1` (lệch khi position không liên tục) → đổi sang thứ tự trong phần như học sinh thấy; tìm đoạn không loại chương ẩn (`Chapter.isHidden`) → thêm điều kiện trong cả nhánh vector lẫn trigram.
  - **Rà lại lần 2 + reviewer độc lập (10/12/2026, tối)** — đã sửa kèm test:
    - Trang bài học đổi video không tải lại trang (bài giảng `?t=` → "Video chữa BTVN" ở sidebar): player mới mang `start`/`autoplay` của lần mở trước → `VideoPlayer` đọc giá trị hiện tại khi tạo player (e2e `video-seek` bước 4, đã thử ngược: bỏ sửa thì bước này đỏ).
    - Giới hạn IP tính cả lượt map 0 đ và lượt lỗi đầu vào, 60 lượt/15 phút → cả lớp chung Wi-Fi dễ bị chặn. Giờ chỉ lượt gọi AI mới tính, 200 lượt/15 phút/IP; bị chặn vẫn xem được đoạn nối sẵn.
    - Gemini 2.5 tính token "suy nghĩ" vào `maxOutputTokens` → lượt chọn đoạn (thinkingBudget 1024) có thể bị cắt JSON → `maxOutputTokens = 1500 + thinkingBudget`. **Cần xác nhận lại khi đo 30 câu thử với khoá thật.**
    - Tìm theo chữ: lấy chiều tốt hơn của `word_similarity` (đề dài AI đọc từ ảnh so với đoạn ngắn vẫn chấm được).
    - `questionMapStatus`: đề ngoài khoá được xem → `enabled=false` (trước đây vẫn hiện nút "Hỏi AI" rồi báo 403).
    - Bấm lại cùng thẻ video trên chính trang bài học → thêm `?n=` (`seekKey`) để tua lại.
    - Mini-Player: link phóng to lấy giây lúc bấm; đổi bài thì bỏ video cũ ngay; rời trang làm đề / kết quả thì tự đóng.
    - Ảnh: `content-length` > 2 MB → từ chối ngay, không tải thân.
    - Ba việc ghi nhận lúc đó (ảnh câu cắt từ PDF, PUT segments song song, nhãn câu thiếu tên phần) đã làm ở "Đợt hoàn thiện" bên dưới.
  - **Đợt hoàn thiện (10/12/2026, đêm)** — nghiệp vụ, giao diện, hiệu năng; mỗi mục có test:
    - *Nghiệp vụ*
      - **Gợi ý hướng giải ở câu đã nối**: ô hỏi có nút "Gợi ý hướng giải (1 lượt)" — không phải gõ gì, AI lấy đề ví dụ của đoạn nối đầu tiên làm đề (trước đây phải "gõ chữ bất kỳ"). Log lượt này để `inputText` rỗng (không ghi đề ví dụ của thầy thành đề học sinh hỏi); thống kê hiện "xin gợi ý hướng giải".
      - **Bài kiểm tra (`Test.type = EXAM`) đang làm dở**: `questionMapStatus` tắt hết nút và `ask()` từ chối mọi lượt hỏi theo câu (`FORBIDDEN` "nộp bài xong rồi hỏi nhé", không ghi log, không trừ lượt). Máy chủ tự kiểm lượt chưa nộp (`examInProgress`, cùng quy tắc "lượt thừa" với `startTestAttempt`), không tin cờ `taking=1` của trang; thầy không bị chặn; BTVN (`HOMEWORK`) vẫn vừa làm vừa xem. Thêm: **trong giờ làm một bài kiểm tra bất kỳ** (lượt chưa nộp, bắt đầu chưa quá thời lượng đề + 10 phút — `inLiveExam`) thì ô chat tự do và câu của đề khác cũng bị từ chối; quá giờ mà bỏ dở thì ô chat dùng lại được (không khoá AI mãi). **Thầy chốt 10/12/2026.**
      - **Ảnh câu cắt từ PDF (mục 5.3)**: màn kết quả có sẵn vùng cắt câu → bấm "Hỏi AI" ở câu chưa nối thì ô hỏi tự đính kèm ảnh phần đề của câu (`lib/pdf-region-image.ts`, JPEG rộng 1100 px, ~15–300 KB), học sinh chỉ bấm Gửi. Trang làm đề chưa có vùng cắt câu nên vẫn gõ / chụp.
      - Thẻ nối sẵn xếp: video bài giảng trước (theo thứ tự đoạn), video chữa BTVN sau — không theo thứ tự thầy gửi.
      - `PUT segments` khoá theo (bài, nguồn) bằng `pg_advisory_xact_lock` → tdk.py gửi dồn không sinh đoạn trùng (test 4 lượt cùng lúc; bỏ khoá thì test đỏ).
      - Nhãn câu trong ô hỏi có tên phần khi đề nhiều phần ("Phần 2 · Câu 1 · …").
      - **Gộp ứng viên theo thứ hạng** (`mergeRanked`): trước đây so thẳng điểm cosine với điểm chữ — đề là cụm từ ngắn thì 12 đoạn trùng chữ (điểm 1,0) đẩy đoạn gần nghĩa nhất ra ngoài. Giờ lấy xen kẽ hai danh sách (nghĩa trước), nửa đầu mỗi danh sách luôn có mặt.
      - Trang quản lý khoá: nhãn "N đoạn AI" ở từng bài đã có phân đoạn (mục 6.4).
      - **Đổi model embedding** (hay DB local chuyển từ AI giả lập sang khoá thật): tìm theo nghĩa chỉ so với đoạn embed bằng đúng model đang dùng (`findCandidates({ embedModel })`); cron `embed-segments` tính lại đoạn lệch model (`embedPending(…, { refresh: true })`), hàng đợi sau khi nhận đoạn vẫn chỉ tính đoạn chưa có. Trước đây vector hai model lẫn nhau cho điểm vô nghĩa và không bao giờ được tính lại.
      - `tests/tools/eval-ask.ts`: đo bộ câu thử (chữ / ảnh) — chỉ đọc DB, in bảng đúng/sai, tách "không lọt ứng viên" với "AI không chọn", token và ước phí. Chờ khoá Gemini thật.
    - *Giao diện*
      - Ô hỏi: tiêu đề gọn + nhãn câu một dòng; Esc đóng; dán ảnh (Ctrl+V) và kéo thả; bấm lượt cũ trong lịch sử để mở lại; hết lượt thì thay ô nhập bằng ghi chú (đoạn nối sẵn vẫn xem được); chữ chờ riêng cho từng bước (tìm đoạn nối / tải ảnh / AI đang đọc); không tự bật bàn phím trên điện thoại; ô nhập 16 px trên điện thoại (iOS không tự phóng to).
      - Nút nổi: điện thoại chỉ còn nút tròn 48 px, chừa vùng an toàn đáy; **ẩn ở trang làm đề** (mỗi câu đã có nút riêng, nút nổi che phiếu trả lời) và ở các trang `/teacher`. **Thầy chốt 10/12/2026.**
      - Mini-Player chạy cả trên điện thoại: thanh dính mép trên, rộng hết màn (trình phát ≥ 200 px để YouTube chịu phát), ô hỏi tự đóng → học sinh xem video mà không rời bài đang làm. Trước đây điện thoại bị chuyển sang trang bài học.
      - Nút cạnh câu trên điện thoại ≥ 36 px, có `aria-label`.
      - `/teacher/ai-stats` trên điện thoại: mỗi lượt là một thẻ dọc (bảng 5 cột trước đây vỡ chữ).
    - *Hiệu năng*
      - Ô hỏi (KaTeX, nén ảnh) và Mini-Player (trình phát) tải lười bằng `next/dynamic` — nút nổi nằm ở layout gốc nên trước đây mọi trang đều tải hai gói này. Đo trên bản build production (tests/tools/measure-js.mjs): JS tải lần đầu của mọi trang học sinh giảm khoảng 205 KB gzip (vd /courses 482 → 277 KB, trang chủ 538 → 334 KB; −717 KB chưa nén).
      - Tìm theo chữ: điểm tính một lần mỗi dòng, đề ≤ 150 ký tự chỉ so một chiều, cắt 400 ký tự đầu; chạy song song với tìm theo nghĩa. Đo 10 000 đoạn giả: nhánh chữ 2,2 s → ~0,5 s; nhánh nghĩa ~40 ms. Tìm theo nghĩa luôn quét chính xác (index HNSW chỉ trả ~40 đoạn gần nhất rồi mới lọc khoá / chương ẩn → thiếu ứng viên); kho vài nghìn đoạn nên không cần index gần đúng.
      - `ask()` / `askStatus()` / `questionMapStatus()`: các truy vấn không phụ thuộc nhau chạy song song.
    - *Test*: `tests/ai-flow.test.ts` 24 → 33 (gợi ý theo đoạn nối, EXAM đang làm / lượt thừa / thầy mở lại, chặn trong giờ kiểm tra, BTVN không chặn, thứ tự thẻ, PUT song song, tìm theo chữ, chương ẩn với người thấy mọi khoá, gộp theo thứ hạng); e2e `ask-ai` 8 → 13 bước (nút gợi ý + lịch sử + Esc, EXAM qua API thật, Mini-Player không tự bật lại sau khi qua trang khác, gói tải lười bị chặn → trang không sập, điện thoại 390 px: nút tròn, Mini-Player dính mép trên); thử thật trên trình duyệt ảnh câu cắt từ PDF với đề có vùng cắt câu (ảnh 1101×137 px, 14 KB, đúng phần đề); `tests/tools/ai-shots.mjs` chụp 16 màn hình máy tính + điện thoại để rà.
    - *Reviewer độc lập lần 2 (subagent chỉ đọc, soi diff đợt này)* — kiểm chứng từng điểm với code:

      | # | Điểm reviewer nêu | Kết luận | Đã làm |
      |---|---|---|---|
      | 1 | Mini-Player tự bật lại với video cũ sau khi đi qua trang ẩn nút nổi (`/rewards`…) | Đúng (hồi quy của việc tải lười) | `AskAiFab` bỏ thẻ đang giữ khi rời trang làm đề / kết quả, sang trang ẩn thì đóng luôn ô hỏi; e2e bước mới (gỡ bản vá thì đỏ) |
      | 2 | Gói tải lười không tải được (mất mạng, vừa deploy) làm sập cả trang vì nút nổi ở layout gốc | Đúng | `LazyBoundary` trong `AskAiFab`: bỏ phần lỗi, báo một dòng, nút nổi hiện lại; có khung chờ lúc gói đang tải; e2e chặn đúng các tệp JS của ô hỏi (gỡ bản vá thì đỏ) |
      | 3 | Bấm lại nút của cùng câu khi ô đang mở → tra cứu lại (ghi đè gợi ý vừa trả lượt, gỡ khoá nút Gửi, đính lại ảnh đã bỏ) | Đúng | `getImage` giữ qua ref, effect tra cứu chỉ phụ thuộc câu |
      | 4 | Ảnh câu dài bị nén lại (cạnh dài 1600 px) thành mờ chữ | Đúng | Ảnh cắt từ đề ≤ 1,5 MB gửi thẳng, không nén lại |
      | 5 | Đang thi vẫn hỏi được qua ô chat tự do / câu của đề khác | Đúng — là quyết định nghiệp vụ | Chặn mọi lượt hỏi trong giờ kiểm tra (`inLiveExam`, có giới hạn thời gian); test + e2e; thầy chốt 10/12 |
      | 6 | Hai file test chạy song song ghi chung dòng cấu hình AI → dễ nhiễu | Đúng | Mỗi tiến trình test một khoá cấu hình riêng (`AI_CONFIG_KEY_OVERRIDE` đặt ở `tests/setup/register.cjs`), không đụng dòng thật |
      | 7 | Vài khẳng định trong test tìm kiếm không kiểm đúng điều ghi ở tên test; nhánh không lọc khoá đi qua HNSW dễ chập chờn | Đúng | Đổi tên test theo đúng cái nó kiểm, bỏ khẳng định phụ thuộc HNSW, thêm kiểm chương ẩn với người thấy mọi khoá |
      | 8 | Thầy / học sinh chưa xếp lớp dùng HNSW rồi mới lọc chương ẩn → có thể thiếu ứng viên | Đúng | Tìm theo nghĩa luôn quét chính xác |
      | 9 | Ô hỏi: tra cứu lỗi vẫn ghi "thầy chưa nối video"; Esc đóng ô khi hộp thoại khác đang mở / đang gửi; thả tệp không phải ảnh làm trình duyệt mở tệp; GIF / SVG tải lên rồi mới bị từ chối | Đúng cả bốn | Hiện đúng lý do (`ai-notice`); Esc bỏ qua khi có hộp thoại khác hoặc đang gửi; luôn chặn hành vi mặc định khi thả tệp; chỉ nhận JPG / PNG / WEBP ngay lúc chọn |
      | + | (ngoài diff) Bấm lại đúng thẻ đang phát trong Mini-Player không tua lại | Đúng | `setCard({ ...v })` |

      Còn lại, chưa làm: câu dài hơn 3 đoạn / cao hơn 5 000 px thì ảnh cắt từ đề chỉ lấy phần đầu (hiếm, nhãn vẫn ghi "ảnh câu này cắt từ đề").
  - **Thử tay**: `scripts/ai-demo.ts` tạo lớp + học sinh/thầy có mật khẩu + khoá 3 bài có đoạn video + đề đã nối câu + mã API v1 trên DB local (in sẵn link và lệnh curl; `--xoa` để dọn).
  - Test này chạy song song với `tests/ai-ask.test.ts` trong `npm test`: học sinh chưa xếp lớp thấy mọi khoá (kể cả dữ liệu test khác) và hàng đợi embed là toàn cục → các kỳ vọng ở hai chỗ đó chỉ kiểm đoạn của chính mình.

## 10. Rủi ro

- **Đọc ảnh sai công thức** → tìm sai đoạn. Giảm bằng: khi có `questionId`, ưu tiên ảnh cắt từ PDF đề (sạch) hơn ảnh học sinh chụp.
- **Phân đoạn thiếu `exampleLatex`** → embedding chỉ dựa title/summary, kém. Khuyến nghị `tdk.py` luôn điền exampleLatex.
- **IFrame API bị chặn** (học sinh dùng trình duyệt chặn script YouTube) → fallback iframe thường với `start=`.
- **Chi phí/lạm dụng**: hạn mức + IP + ảnh ≤ 1 MB; theo dõi `tokens` tuần đầu.

---

## 11. Nghiệp vụ 2: AI chấm nháp bài tự luận (giai đoạn 4, làm sau GĐ 3)

Nguyên tắc: **AI chấm nháp, thầy chốt.** Xu, điểm, xếp hạng chỉ thay đổi khi thầy bấm duyệt (luật xu hiện có giữ nguyên).

### 11.1. Áp dụng cho
- **BTVN nộp ảnh** (`HomeworkSubmission`, trạng thái PENDING → SATISFACTORY / UNSATISFACTORY, màn Duyệt bài của thầy).
- **Câu tự luận trong đề online** (`Question.type = ESSAY`, `StudentAnswer.isCorrect = null` chờ chấm; đáp án tự luận là chữ gõ hoặc ảnh tải lên).

### 11.2. Đáp án để AI so
Theo thứ tự ưu tiên: (1) đoạn video đã nối với câu (`QuestionVideoMap` → `summary`, `exampleLatex`); (2) vùng lời giải trong PDF lời giải đã cắt câu (`solutionAnchors`) → cắt ảnh gửi kèm; (3) `Question.explanation`/`correctAnswer`; (4) không có gì → AI chỉ chép lời giải của học sinh và đánh dấu "Cần thầy xem", không đề xuất mức.

### 11.3. Luồng
1. **Học sinh nộp** như hiện nay. Nộp xong, web xếp bài vào hàng đợi chấm nháp (`AiGradeJob`), trả lời ngay "Đã nộp, AI đang xem trước, thầy sẽ chốt".
2. **Chạy nền** (`after()` + cron bù `/api/cron/ai-grade`, tối đa N bài/phút):
   a. Tải ảnh (≤ 5 ảnh/bài, nén về ≤ 1 MB mỗi ảnh); ảnh BTVN nhiều câu thì gửi kèm danh sách câu của bài để AI tách theo câu.
   b. Gemini (vision) → JSON: `{ perQuestion: [{ label, transcript (LaTeX), steps: [{ text, ok: true|false|unsure, note }], verdict: "pass"|"fail"|"unsure", confidence 0–1 }], overall: { verdict, confidence, feedbackDraft, copiedSuspect: bool } }`.
   c. Lưu `AiGrade` (một dòng cho mỗi bài nộp / mỗi câu tự luận): JSON trên + model + token. Lỗi → `status = ERROR`, cron thử lại tối đa 3 lần, hết thì hiện "AI chưa xem được".
3. **Thầy duyệt** ở màn Duyệt bài (BTVN) và màn chấm đề (tự luận):
   - Mỗi bài có khối "AI chấm nháp": mức đề xuất, lời giải đã chép ra, bước sai tô đỏ, nhận xét nháp, cờ "nghi chép bài".
   - Ba tab lọc: **Chắc đạt** (pass, confidence ≥ 0,85) · **Chắc chưa đạt** · **Cần thầy xem** (unsure / confidence thấp / không có đáp án / lỗi).
   - Nút **Đồng ý** = ghi đúng mức AI đề xuất + nhận xét nháp (sửa được trước khi lưu) → chạy đúng hàm chấm hiện có (cộng xu như thầy chấm tay). Nút **Duyệt cả tab "Chắc đạt"** = đồng ý hàng loạt, có hộp xác nhận ghi rõ số bài và số xu sẽ cộng.
   - Thầy sửa khác AI → lưu `teacherVerdict` để đo độ khớp.
4. **Học sinh** thấy ngay sau khi AI chạy xong (chưa cần thầy): phản hồi nháp ghi rõ "AI xem trước, thầy sẽ chốt", bước sai + thẻ video đoạn thầy giảng bước đó (dùng cùng bộ tìm đoạn của nghiệp vụ 1, 0 đ nếu câu đã nối). Chưa cộng xu. Học sinh nộp lại → AI chấm nháp lại bản mới, bản cũ lưu lịch sử.
5. **Đo lường**: trang `/teacher/ai-stats` thêm bảng "AI vs thầy": tỉ lệ đồng ý theo tuần, theo lớp, theo mức. Dưới 90 % → em chỉnh prompt / đổi model cho bước chấm. Chỉ khi ≥ 95 % liên tục 4 tuần mới bàn tự động chốt cho tab "Chắc đạt" (vẫn có thời gian 24 giờ để thầy huỷ).

### 11.4. Quy tắc
- Không gửi tên/ảnh mặt học sinh cho AI; ảnh vở gửi nguyên (không cắt được tên viết trên vở, chấp nhận).
- Bài nộp quá hạn, bài của học sinh chưa duyệt: vẫn chấm nháp, luật xu như cũ.
- Thầy tắt/bật AI chấm nháp theo khoá học trong Cài đặt; tắt thì luồng y như hiện nay.
- Mọi quyết định cộng xu đi qua đúng hàm hiện có (`lib/points/homework.ts`, `hooks.ts`), không thêm đường cộng xu mới.

### 11.5. Dữ liệu
```prisma
model AiGrade {
  id              String   @id @default(cuid())
  submissionId    String?  // BTVN ảnh
  studentAnswerId String?  // câu tự luận trong đề
  status          String   // QUEUED | DONE | ERROR
  result          Json?    // JSON mục 11.3.2b
  verdict         String?  // pass | fail | unsure
  confidence      Float?
  teacherVerdict  String?  // mức thầy chốt, để đo khớp
  model           String?
  tokens          Int?
  attempts        Int      @default(0)
  createdAt / updatedAt
  @@index([status, createdAt])
  @@index([submissionId]) @@index([studentAnswerId])
}
```

### 11.5b. Thử chấm bài thầy đã chấm (11/12/2026, `tests/tools/eval-grade.ts`, khoá miễn phí — thầy cho phép)

77 bài BTVN ảnh đã chấm tay (toàn bộ 17 bài Chưa đạt có ảnh + 60 Đạt ngẫu nhiên), gửi đề PDF + lời giải PDF + ảnh vở, không tên học sinh, model `gemini-3.5-flash-lite`. 75 chấm được (2 bài ảnh `.heic` bị CDN trả 403).

| Thầy \ AI | Đạt | Chưa đạt | Cần thầy xem |
|---|---|---|---|
| Đạt (58) | 51 | 6 | 1 |
| Chưa đạt (17) | 8 | 9 | 0 |

- Khớp 81 % (60/74 bài AI kết luận); bắt được 9/17 bài Chưa đạt; đánh oan 6/58 bài Đạt. Độ chắc chắn không đáng tin: 59 bài AI cho Đạt với ≥ 0,85 thì 8 bài thầy cho Chưa đạt → **chưa thể có tab "Chắc đạt" duyệt hàng loạt**.
- AI giỏi: nộp nhầm bài (3/3 bài thầy ghi "nhầm bài"), chụp thiếu ít trang (6 bài).
- AI trượt: 6 bài thầy ghi "Fail" không lý do mà AI thấy làm đúng (chưa biết lý do của thầy); chuẩn "trình bày phải nói rõ lý do" của thầy chặt hơn AI; đề ôn tập dài làm một phần thầy vẫn cho Đạt nhưng AI đánh "thiếu"; có bài AI ghi incomplete = true mà vẫn cho Đạt (lời dặn chưa ép nhất quán).
- Token: TB 35.500 / bài (phần lớn là 2 PDF đề + lời giải), 25–60 s / bài; 2,66 triệu token cho 75 bài.
- Bước tiếp: thầy xem 15 bài lệch, cho biết lý do "Fail" và chuẩn "đủ bài" → chỉnh lời dặn, chạy lại cùng bộ (results.jsonl ở scratchpad, không commit vì có dữ liệu học sinh).

### 11.6. Chi phí & rủi ro
- 100 bài/ngày × 3 ảnh: Gemini Flash ≈ vài trăm nghìn đến 1 triệu đồng/tháng; ghi `tokens` để có số thật sau tuần đầu.
- Chữ xấu / ảnh mờ → "Cần thầy xem", không đoán. Lời giải đúng nhưng khác cách thầy → prompt yêu cầu chấm theo đúng/sai toán học, đáp án của thầy chỉ là tham chiếu; vẫn dễ sai nên mức tin cậy phải thấp hơn khi khác cách.
- Học sinh biết AI xem trước có thể "thử" nộp bừa để xem nhận xét → nộp lại tính là lượt mới, giới hạn 3 lần chấm nháp/bài/ngày.

### 11.7. Test
- Mock Gemini; test: xếp hàng khi nộp, thử lại 3 lần, "Đồng ý" gọi đúng hàm chấm hiện có và cộng xu đúng một lần, duyệt hàng loạt không cộng trùng, tắt theo khoá thì không xếp hàng, nộp lại tạo bản mới, giới hạn 3 lần/ngày.
- Bộ 30 bài nộp thật (thầy đã chấm) → so AI với thầy trước khi bật.

---

## 12. Cách code, API dùng, chi phí cho 200 học sinh (10/12/2026)

### 12.1. Thư viện & cấu hình
- `@google/genai` (SDK chính thức của Gemini API, Node). Biến môi trường: `GEMINI_API_KEY`, `GEMINI_MODEL` (mặc định bản Flash mới nhất), `GEMINI_EMBED_MODEL` (`gemini-embedding-001`, 768 chiều).
- `lib/ai/provider.ts`: giao diện `readProblem`, `pickSegments`, `gradeDraft`, `embed` → `lib/ai/gemini.ts` hiện thực. Đổi nhà cung cấp = viết file hiện thực khác.
- Mọi lời gọi: `responseMimeType: "application/json"` + `responseSchema` (JSON có cấu trúc), `maxOutputTokens` thấp (≤ 1 500), timeout 30 giây, thử lại 1 lần khi 429/5xx. Prompt hệ thống cố định trong `lib/ai/prompts.ts`.
- Test: `lib/ai/provider.ts` được mock trong `tests/`; không test nào gọi mạng.

### 12.2. File sẽ thêm / sửa
| Việc | File |
|---|---|
| Schema + migration (extension vector/pg_trgm/unaccent, 4 bảng) | `prisma/schema.prisma`, `prisma/migrations/…_ai_video/migration.sql` |
| DB local có pgvector | `docker-compose.yml` → `pgvector/pgvector:pg17` |
| API v1 nhận đoạn + map | `app/api/v1/lessons/[lessonId]/segments/route.ts`, `…/test-video-map/route.ts`, logic trong `lib/segment-api.ts` |
| Embedding nền + cron bù | `lib/ai/embed-queue.ts`, `app/api/cron/embed-segments/route.ts` |
| Tìm kiếm (vector + trigram, lọc quyền) | `lib/ai/search.ts` (SQL thô qua `prisma.$queryRaw`) |
| Hỏi AI | `app/api/ai/ask/route.ts`, `app/api/ai/ask/[logId]/click/route.ts`, hạn mức `lib/ai/quota.ts` |
| Player tua giây | `components/player/VideoPlayer.tsx` (YouTube IFrame API, prop `startSec`, ref `seekTo`), `app/watch/[lessonId]/page.tsx` đọc `?t=` |
| Mini-Player + ô Hỏi AI + nút cạnh câu | `components/ai/AskAiFab.tsx`, `components/ai/AskAiPanel.tsx`, `components/ai/MiniPlayer.tsx`, sửa `TestTakerClient.tsx`, `ResultReview.tsx` |
| Thống kê thầy | `app/teacher/ai-stats/page.tsx`, `actions/ai-stats.ts` |
| Chấm nháp (GĐ 4) | `lib/ai/grade-queue.ts`, `app/api/cron/ai-grade/route.ts`, sửa màn Duyệt bài + chấm đề |
| Tài liệu cho tdk.py | `docs/api/dang-bai-giang.md` (mục mới), `docs/api/cong-cu-mau-segments.py` |

### 12.3. Chi phí Gemini (giá chính thức 12/2026)
| Model | Vào $/1M | Ra $/1M | Ghi chú |
|---|---|---|---|
| Gemini 3.8 Flash (mới nhất) | 0,75 | 3,75 | giá giới thiệu đến 31/12/2026; **từ 01/01/2027: 1,5 / 7,5** |
| Gemini 2.5 Flash | 0,30 | 2,50 | ổn định, vẫn dùng được |
| Gemini 2.5 Flash-Lite | 0,10 | 0,40 | rẻ nhất, đọc công thức kém hơn |
| gemini-embedding-001 | 0,15 | — | kho 1 500 đoạn ≈ 0,07 $ một lần |

Token mỗi lượt (ước): hỏi AI ≈ 5 500 vào + 600 ra (ảnh 1 MB ≈ 1 500 token; 12 đoạn ứng viên ≈ 3 000); chấm nháp một bài 3 ảnh ≈ 6 500 vào + 1 200 ra.

| Kịch bản 200 HS | Lượt/tháng | 2.5 Flash | 3.8 Flash (2026) | 3.8 Flash (2027) |
|---|---|---|---|---|
| Hỏi AI, 30 % HS hỏi 1 lượt/ngày | 1 800 | ≈ 6 $ | ≈ 12 $ | ≈ 23 $ |
| Hỏi AI, dùng nhiều (150 lượt/ngày) | 4 500 | ≈ 14 $ | ≈ 29 $ | ≈ 58 $ |
| Chấm nháp, 2 BTVN/tuần/HS + nộp lại ×1,5 | 2 700 bài | ≈ 14 $ | ≈ 25 $ | ≈ 51 $ |
| **Cả hai, mức thường** | | **≈ 20 $ (≈ 0,5 triệu)** | **≈ 37 $ (≈ 1 triệu)** | **≈ 74 $ (≈ 1,9 triệu)** |

Trần tuyệt đối do hạn mức 15 lượt/ngày: 200 × 15 × 30 = 90 000 lượt ≈ 290 $ (2.5 Flash) — không xảy ra thực tế nhưng là mức lỗ tối đa; đặt thêm trần chi tiêu trong Google AI Studio.
Heroku: pgvector trên essential-0 không tốn thêm; ảnh lưu B2 như BTVN.
