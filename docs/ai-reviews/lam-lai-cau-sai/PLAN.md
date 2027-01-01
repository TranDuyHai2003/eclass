# Làm lại câu sai sau ba ngày

Trạng thái: lên web 29/12/2026 cho lớp 12B, mở cho mọi lớp từ chiều 30/12/2026.

## Câu sai không tự vào sổ (thầy chốt 01/01/2027)
- Em bấm "Lưu vào sổ" dưới câu sai ở màn chữa bài, hoặc ghi lý do sai, thì câu mới vào sổ. Ngày hẹn làm lại tính ba ngày từ lúc lưu.
- `RedoItem` vẫn ghi mọi câu sai lúc nộp bài, vì màn chữa bài và bảng "Nên chữa trước" của thầy cần. Câu đã lưu là câu có `notedAt` (điều kiện `inBook` ở `lib/redo/book.ts`). Câu chưa lưu không hiện trong sổ, không đếm, không hẹn, không nhắc, không vào bảng "Từng em" và số em làm lại trong tuần.
- Không thêm cột, không sửa dữ liệu cũ. Câu đã tự vào từ trước mà em chưa từng ghi lý do thì ẩn khỏi sổ, kể cả câu em đã làm lại hoặc đã cất; dữ liệu còn nguyên, em lưu là hiện lại.
- Nộp lại bài mà vẫn sai: câu đã lưu còn trong sổ (bỏ lý do cũ), câu đã cất thì không tự quay lại.
- Các mục bên dưới viết trước ngày này: chỗ nào nói câu sai tự vào sổ thì theo mục này.

## Mục tiêu
- Em nộp bài có câu sai (hoặc bỏ trống): ba ngày sau web nhắc "Thử lại 1 câu cũ". Xong một câu là dừng được.
- Trang `/lam-lai` chỉ hiện các câu đó, từng câu một, không kèm đáp án. Đúng thì gạch, sai thì ba ngày sau quay lại.
- Không đổi điểm bài cũ, không cộng xu.
- Thầy xem `/teacher/redo`: em nào đã làm lại, câu nào nhiều em vẫn sai, lọc theo lớp.

## Dữ liệu (chỉ thêm, migration `20261228100000_redo_wrong`)
- `RedoItem`: một dòng cho mỗi (học sinh, câu): `dueAt`, `tries`, `doneAt`, `remindedAt`, lượt làm gốc.
- `RedoTry`: nhật ký từng lần làm lại (câu trả lời, đúng / sai).
- Không ghi vào `StudentAttempt`, `StudentAnswer`, `PointLedger`.

## Luồng
1. `submitTestAttempt` → `syncRedoForAttempt`: ghi câu sai máy chấm được, có tính điểm. Bỏ câu tự luận, tài khoản demo, thầy làm thử.
2. Tới 0:00 giờ Việt Nam ngày thứ ba câu hiện ra; sau 18:00 `runDailyReminders` → `sendRedoReminders` gửi một thông báo gộp.
3. Trả lời → `submitRedo` → `answerRedo` chấm ở máy chủ bằng `lib/answer-match.ts`. Điều kiện "chưa gạch và đã tới ngày" nằm trong câu UPDATE nên bấm hai lần chỉ tính một và không dò đáp án được.
4. Thầy sửa đáp án hoặc điểm rồi chấm lại (`regradeAllAttempts` → `syncRedoForTest`): câu hoá ra đúng hoặc không còn tính điểm thì bỏ, câu hoá ra sai thì thêm. Bài nộp trước khi bật tính năng thì không thêm.
5. Thầy mở lại bài cho em làm tiếp: lúc làm dở, mọi thứ của lượt đó ẩn hết (`visible` ở `lib/redo/book.ts`), tránh lộ đúng / sai. Nộp lại thì theo bài mới, câu vẫn sai tính như câu mới sai.
6. Lúc nộp mà ghi câu sai bị lỗi: bài vẫn nộp được, `healRedo` dò bù các bài hai ngày qua trong lượt nhắc buổi tối. Mọi mốc tính từ giờ nộp nên ghi bù vẫn đúng ngày hẹn.

## Ghi lý do sai và sổ lỗi (thầy yêu cầu 28/12/2026)
- Em chọn lỗi cho từng câu sai theo hai bước, ghi thêm một câu nếu muốn. Bước 1: sáu nhóm lớn. Bước 2: lỗi cụ thể, lỗi riêng của phần đang học xếp trên, lỗi chung xếp dưới, cuối cùng là ô tự ghi. Mỗi lỗi có một câu "Lần sau".
- Nhóm và lỗi chung ở `lib/redo/reasons.ts`, lỗi theo phần học ở `lib/redo/topics.ts`. DB lưu mã (vd `OX12.CROSS`), mã đã lưu thì không đổi, chỉ thêm.
- Phần học đoán từ tên bài, tên đề, tên chương, tên khoá (`areaOf`). Đề nhiều chương thì không đoán, em tự chọn phần. Đặt tên chương mới lạ thì thêm từ khoá vào `match`.
- Nhầm lẫn (nhóm Tính toán, Đọc đề, Ghi đáp án): ghi xong là gạch, không phải làm lại, không cần đợi ba ngày. Đã làm lại mà vẫn sai thì không gạch bằng cách này được. Lặp lại cùng một lỗi nhầm nhiều lần cũng không bắt làm lại (thầy chốt 28/12/2026).
- Chưa vững (nhóm Công thức, Cách làm, Thời gian): vẫn phải làm lại.
- Lưu ngay trên `RedoItem` (`reason`, `note`, `notedAt`, `selfClosed`), không cần bảng riêng cho từng em.
- Ghi được ở ba chỗ: dưới câu sai ở màn chữa bài, trong lượt làm lại, trong sổ lỗi `/lam-lai/so-loi`.
- Mỗi bài mời ghi hai câu (câu dễ, trung bình thì tới năm), câu chưa có bẫy thì mời em mở đáp án chi tiết ra so trước. Câu khác chỉ có nút nhỏ.
- "Em chưa biết vì sao" (`CHUA.UNSURE`) đếm riêng, vẫn phải làm lại.
- Sổ lỗi: xem mục "Đáp án bẫy và mức của câu". Chỉ em đó và thầy xem được (`/teacher/redo/[userId]`, chỉ đọc); tài khoản demo không thấy lời em tự ghi.
- Trước khi làm bài mới: nhắc một lỗi em bị từ hai lần trở lên trong 60 ngày (`lib/redo/reminder.ts`), không nhắc lỗi của chương khác.
- Bảng thầy: lọc theo lớp và theo bài; lý do các em đã ghi; câu nhiều em làm lại vẫn sai; số em có câu tới ngày đã thật sự làm lại trong 7 ngày qua và 7 ngày trước đó (`turnout`).
- Điện thoại: chạm vào đề hoặc lời giải để xem toàn màn hình nằm ngang (`tapToOpen` của `PdfRegionView`), ở màn chữa bài chỉ bật cho em đang có câu trong sổ.

## Đáp án bẫy và mức của câu (thầy yêu cầu 29/12/2026)
- Bảng riêng `QuestionHint` (migration `20261229100000_question_hint`): mức `CB`, `TB`, `TB+`, `NC` và bản đồ đáp án sai → `{ reason, why }`. Không để trên `Question` vì nhiều chỗ gửi nguyên câu hỏi về máy em đang làm bài.
- Gắn qua `PUT /api/v1/tests/{testId}/traps`, không đụng đáp án, không chấm lại. Phải gửi kèm đáp án đúng từng câu, lệch là từ chối cả bảng. Thầy sửa đáp án sau đó thì bẫy của câu ấy tự hết tác dụng.
- Trắc nghiệm: khoá là chữ em chọn. Trả lời ngắn: khoá là đáp số sai, so như lúc chấm. Đúng sai: không gắn, vì chỉ có hai lựa chọn, bấm bừa cũng trúng một nửa.
- Web hỏi, không khẳng định: "Em chọn A. Có phải em …?", ba nút ngang nhau (đúng chỗ này, sai chỗ khác, không nhớ). Chỉ hỏi ở màn đang thấy đề.
- Thống kê của em và của lớp chỉ tính lỗi em đã ghi hoặc đã nhận. Dưới 5 lỗi thì không kết luận "phần lớn".
- "4 trên 22 em sai": 22 là số bài nộp đã được ghi vào phần này (`StudentAttempt.redoAt`, kể cả bài đúng hết), không suy từ giờ nộp. Câu sai và dấu này ghi trong một giao dịch. Chấm lại thì đặt dấu "phải ghi lại" trước, hỏng giữa chừng thì lượt dò bù buổi tối làm lại. Em ghi lý do hoặc làm lại trên một câu mà bài chưa được ghi thì ghi bù ngay lúc đó. Bài nộp trong hai ngày trước lúc bật (hoặc lúc tạm tắt) cũng được dò bù ghi vào.
- Từ ba em bác một bẫy, và số bác không ít hơn số nhận, thì web tự thôi gợi ý bẫy đó. Chỉ đếm em thật sự bấm trả lời gợi ý (`RedoItem.asked`, migration `20261229200000_redo_asked`); em tự ghi lý do thì không tính. Câu trả lời chốt lúc em bấm: em sửa ghi chú về sau không làm bẫy đã ẩn hiện lại; em đã nhận rồi sửa sang lỗi khác thì tính là rút lại. Sửa mã lỗi của bẫy thì đếm lại từ đầu.
- Bảng thầy: đáp án các em chọn là số đếm thật; "có thể do" là gợi ý, kèm số em nhận đúng. "Nên chữa trước" chỉ lấy câu từ hai em sai.
- Lưu lại ma trận mà quá nửa số câu có gắn (ít nhất hai câu) khác đáp án lúc gắn bẫy thì coi là đề khác, bỏ mức và bẫy cũ (`dropHintsOfOldPaper`). Thay file cho rõ hơn đổi cách viết đáp án (0,5 thành 0.5), hoặc sửa vài đáp án thì giữ.
- Thầy sửa đáp án rồi chấm lại mà em hoá ra đúng: xoá câu đó khỏi sổ, kể cả đã làm lại, vì em chưa từng sai.
- Thử hai tuần: tỷ lệ "Đúng chỗ này" từ 60% thì giữ gợi ý, dưới thì bỏ, chưa đủ 30 lượt thì chưa kết luận. Các em phải trả lời ít nhất một nửa số câu trùng đáp án bẫy (tính cả bẫy đã ẩn, để tỷ lệ không tự đẹp lên), và thầy hỏi vở nháp vài em để đối chiếu, vì bấm đồng ý là cách nhanh nhất để xong. Ngưỡng tự đặt; chỉ đo em nhận gợi ý, không đo em tiến bộ.
- Lượt làm lại không gửi bẫy về máy em trước khi trả lời; trả lời sai rồi mới nói nhầm ở đâu.
- Câu `CB`, `TB` sai: đứng đầu sổ, đầu lượt làm lại, màn chữa bài mời sửa ngay tối đa năm câu; bảng thầy có khung "Nên chữa trước" kèm số em chọn từng đáp án.
- Câu `NC`: không đếm, không nhắc, không mời ghi lý do. Em xong các câu cần làm rồi mới thấy lối "Em muốn thử" (`/lam-lai?them=1`). Bảng thầy không tính là còn nợ.
- Bảng của thầy mở dần: nhóm lỗi → lỗi cụ thể → từng câu (`ReasonMap`), cho một em và cả lớp.

## Xem như học sinh (thầy yêu cầu 30/12/2026)
Nút ở màn kết quả của thầy (`?xem=hoc-sinh`): hiện đúng màn em thấy sau khi nộp, kể cả ô ghi lỗi và gợi ý bẫy, với lượt làm thử của thầy hoặc lượt của em bất kỳ, lớp nào cũng được. Dòng giả mã `xem-thu:` (`lib/redo/preview.ts`) nên bấm ghi không gửi lên máy chủ. Không áp dụng cho trang chủ, `/lam-lai`.

## Cuốn sổ của riêng em (thầy yêu cầu 30/12/2026)
Thầy lo học sinh lười, nên sổ phải tiện, đẹp và riêng cho từng em.
- Bìa như nhãn vở: "Sổ lỗi của Bình", lớp, mục tiêu em tự ghi, tranh bìa (`RedoCover`). Dưới bìa là đúng một câu gợi ý hôm nay (`today.ts`), lý do gợi ý chỉ lấy từ điều em đã ghi.
- Mục lục đủ chương đánh số của khoá (`outline`, `chapterName`), chương trống in nhạt; vạch màu cho thấy em sai vì đâu nhiều nhất. Bấm chương thấy các ngăn (`SHELVES`): chưa ghi lý do, nhầm lẫn, quên cách làm, chưa biết làm, câu hay cần tự làm lại. Bấm ngăn thấy câu, bấm câu mới thấy đề. Không còn danh sách "Tất cả các câu".
- Bìa tranh mua bằng xu (`shop.ts`, `cover.ts`): tám bìa, mỗi bìa 100 xu, mua một lần dùng mãi, kèm màu giấy và nền trang. Dùng chung ví, sổ xu, túi đồ với Tiệm quà (`ITEM:so-bia-<mã>`), khoá ví trước khi kiểm tra. Em không dùng xu thì không thấy bìa bán. Tranh ở `public/so-loi`.
- Câu hay: trả lời ngay trong sổ (`trySaved`), đúng thì ghi ngày, sai không ghi gì; không tính vào số câu đã làm lại.
- Khi ghi lý do, em chọn một trong bốn: nhầm lẫn, quên cách làm (1–8 điểm), quên cách làm (9–10 điểm), chưa biết làm. Lỗi cụ thể em đã nhận được xếp vào bốn ô này (`category`): mức điểm lấy theo mức của câu hỏi, không suy từ điểm của em. Lỗi hết giờ nằm ở "Lỗi khác".
- Câu còn phải làm lại lên đầu, câu đã xong xuống cuối. Bấm câu là mở đề ngay trong sổ.
- Câu làm đúng cũng lưu được bằng một chạm (`SavedQuestion`), tối đa 300 câu. Nộp lại mà câu đó thành câu sai thì ghi chú đi theo, chỉ hiện và đếm một lần.
- Ghi xong ở màn kết quả thì được thử lại ngay: khoá đáp án cũ, trắc nghiệm một lượt, trả lời ngắn hai lượt, câu đúng sai không có. Chỉ tính trên máy em, không lưu.
- Thầy mở `/teacher/redo/<mã em>?xem=hoc-sinh` để xem sổ đúng như em thấy, bấm gì cũng không lưu.
- Lớp chưa mở thì đóng cả trang sổ, thẻ trang chủ và việc lưu bìa.
- Migration `20261230040000_redo_notebook` chỉ thêm hai bảng, `20261230120000_saved_question_done` chỉ thêm một cột trống.

## Quy tắc
- Đề đang giấu đáp án (`showAnswers = false`) thì chưa cho làm lại, vì báo đúng / sai cũng là lộ.
- Câu nhiều ý đúng / sai phải đúng cả các ý mới được gạch.
- Chỉ tính bài nộp từ lúc bật; không đổ dồn câu sai cũ.
- Ảnh câu cắt từ file đề. Chỉ dùng file lời giải khi có mốc "Lời giải" để cắt bỏ; không cắt được thì mở cả đề.
- `lib/pdf-question-anchors.ts` nhận thêm nhãn trong khung không có dấu chấm ("Câu 5  Hiểu | ..."), chỉ khi file không có nhãn kiểu cũ.
- Tắt nhanh: `REDO_ENABLED=off`.
- Chỉ mở cho vài lớp: `REDO_CLASSES` = tên lớp đúng như trên web, cách nhau dấu phẩy, không phân biệt hoa thường. Không đặt = `OPEN_CLASSES` trong `lib/redo/config.ts` (nay là mọi lớp); `*` = mọi lớp. Lớp ngoài danh sách không ghi câu sai nên không thấy gì mới. Em vẫn học lớp 12B nhưng tài khoản xếp lớp khác trên web thì tính theo lớp trên web.

## Chưa làm (chờ kết quả hai tuần thử)
Thưởng xu, chuỗi ngày, xếp hạng, cho phụ huynh xem, tự sinh câu tương tự.

## Kiểm thử
`tests/redo.test.ts`, `tests/redo-notebook.test.ts`, `tests/anchors/matching.test.ts`, `tests/e2e/redo.e2e.mjs`.
