# App phụ huynh — Giao diện 2.0 (10/12/2026)

Yêu cầu: đẹp hơn, hiện đại hơn, trình bày thoáng, **chia từng mục** (thời khoá biểu một chỗ, điểm một chỗ…), tối ưu hiệu năng, UI/UX thân thiện người low-tech, test kỹ.

## 1. Kiến trúc màn (chia mục)
Thanh dưới giữ 5 tab quen thuộc. Mỗi tab có **thanh chọn mục** (segmented) ở trên, mỗi mục là một chỗ riêng:

| Tab | Mục (segment) | Nội dung | Đường dẫn |
|---|---|---|---|
| Trang chính | — | Lời chào theo xưng hô + câu Hôm nay · **lưới 6 ô mục** (Lịch học, Điểm danh, Điểm số, Bài tập, Học phí, Thông báo chung) mỗi ô có dòng tóm tắt (thay thẻ 3 dòng Đợt 4) · Lớp về muộn · Cần chú ý · Thông báo mới · Nhận xét · Mới chấm gần đây · Mọi thay đổi · Gọi thầy | `/` |
| Đi học | Lịch học · Điểm danh · Xin nghỉ | Lịch tuần theo thứ, buổi tới, lớp nghỉ / học bù / Lịch tháng, số buổi, từng buổi, 6 tháng / Đơn xin nghỉ + tấm gửi đơn | `/attendance?tab=schedule|attendance|leave` (`?day=` → Điểm danh, `?leaves=1` → Xin nghỉ) |
| Bài và điểm | Điểm số · Bài tập | Điểm TB, biểu đồ, danh sách bài đã chấm / 3 bộ lọc Chưa làm · Chờ chấm · Đã chấm + danh sách gộp | `/work?tab=grades|homework` |
| Thầy nhắn | — | Khung chat (giữ) | `/messages` |
| Tài khoản | — | Nhóm dòng có biểu tượng: Con · Cỡ chữ · Liên hệ · Xem thêm · Cài đặt | `/account` |

## 2. Hệ hình ảnh
- Nền `#F4F7FC`, thẻ trắng viền mờ `#E4EAF4` + bóng nhẹ, bo 18–24. Tiêu đề khối chữ thường đậm 18 (bỏ VIẾT HOA khó đọc với người lớn tuổi).
- Ô mục: biểu tượng trong vòng màu riêng (xanh, lục, tím, cam, lam ngọc, hồng), tên to, dòng tóm tắt đổi màu theo tình trạng; cỡ chữ Lớn / Rất lớn → 1 cột.
- Thanh chọn mục: viên thuốc 48 px, mục đang chọn nền xanh chữ trắng.
- Giữ: nút ≥ 56, chữ ≥ 17, biểu tượng vẽ SVG, mọi chữ qua `T`.

## 3. Hiệu năng
- Trang chính tải xong → `prefetchChild` nạp sẵn Đi học, Bài và điểm, Xin nghỉ (chuyển tab là có ngay).
- `React.memo` cho dòng danh sách (bài, ô lịch, tin nhắn, thông báo); `useMemo` cho dữ liệu dẫn xuất; FlatList tin nhắn giới hạn `windowSize`/`initialNumToRender`.
- Tab: `lazy` + `freezeOnBlur` (tab không mở không render lại).

## 4. Test
- Jest: sửa test cũ theo cấu trúc mới (testID giữ tối đa: `today-card`, `schedule-card`, `filter-*`, `average`, `attended`, `calendar`, `leave-*`, `bell`…), thêm `__tests__/ui2.test.tsx`: lưới mục mở đúng đường dẫn, segment theo `?tab=`/`?day=`/`?leaves=`, Điểm số chỉ bài đã chấm, prefetch.
- Maestro: cập nhật flow 01/04 (chạm segment trước khi tìm `schedule-card` / `leave-open`).
- Web Expo (react-native-web) chạy thật với API local để nhìn giao diện.

## 5. Tiến độ (10/12/2026, tối)
- Xong: hệ màu / bóng / bo góc mới (`src/ui/theme.ts`), `T` thêm biến thể `section`, `Card.SectionTitle` chữ thường đậm + biểu tượng, `Row` có ô biểu tượng, `Segmented`, `Tile`/`TileGrid`, 11 biểu tượng mới; Trang chính lưới 6 ô + lời chào theo xưng hô + nạp sẵn (`prefetchChild`); Đi học 3 mục (`src/components/attendance/*`); Bài và điểm 2 mục (Điểm số gom theo khoá học); Tài khoản nhóm dòng có biểu tượng; thanh tab nhãn tự vẽ 2 dòng; tin nhắn `memo` + FlatList giới hạn; `freezeOnBlur`.
- Lỗi tìm thấy khi test thật (bản web export + API local, chụp 16 màn, cỡ chữ Vừa và Rất lớn): (1) biểu đồ điểm / 6 tháng không vẽ cột, điểm, nhãn vì bọc phần tử SVG bằng `<View>` thay vì `<G>` (lỗi cũ từ đợt 2, đã sửa `Charts.tsx`); (2) tên con + lớp dài bị cắt ở đầu màn → dòng 2 "Đổi con ▾ · Lớp …"; (3) nhãn thanh chọn mục 3 mục bị cắt → bỏ biểu tượng khi ≥ 3 mục; (4) nhãn tab "Trang chí…", "Bài và đi…" bị cắt ở màn 390 → nhãn tự vẽ 12 px, 2 dòng.
- Test: Jest 15 bộ / 115 test xanh (thêm `__tests__/ui2.test.tsx` 10 test), `tsc`, `expo lint` sạch; Maestro 01 / 04 đã cập nhật (chạm `seg-*`). Chưa chạy Maestro trên máy thật.
- Bản mẫu HTML (Design canvas, https://claude.ai/artifact/FgJpfbqU6wNAifBC7Hxae8) đã theo giao diện 2.0 (10/12/2026): Trang chính lưới 6 ô mục + lời chào theo xưng hô, Đi học 3 mục (Lịch học có dải 7 ngày + thẻ "Lớp nghỉ · học bù sắp tới", Điểm danh có vòng tỉ lệ, Xin nghỉ có "Đơn sắp tới" / "Đơn đã qua"), Bài và điểm 2 mục (Điểm số gom theo khoá, Bài tập 3 ô lọc), Tài khoản gom nhóm "Xem thêm" / "Cài đặt" có biểu tượng, nhãn mục viết thường, nền `#F4F7FC`; danh sách màn 46 → 49 (thêm Lịch học, Xin nghỉ, Điểm số); thông báo đổi lịch / duyệt đơn mở đúng mục. Kiểm tra: bộ smoke chạy mọi màn + 67 phép kiểm luồng 2.0 (mọi `{{ }}` và mọi trường trong vòng lặp phải có), dựng tĩnh 28 màn chụp ảnh ở cỡ chữ Vừa / Lớn / Rất lớn (không tràn ngang, không cắt chữ), mở thật ở chế độ Play. Lỗi tìm ra: tên `noDone` bị Trang chính và trang web "đơn đã duyệt" dùng trùng từ Đợt 2–3 (Trang chính hiện sai dòng "Chưa có bài nào được chấm") → Trang chính dùng `noRecent`; cỡ chữ Rất lớn: dòng lớp bị chuông đè, nhãn thanh mục dưới chồng nhau, hàng đổi tháng tràn → đã sửa.
- Bản mẫu HTML lên giao diện 3.0 (10/12/2026, tối) theo góp ý của thầy sau khi xem bản 2.0: "phần lướt của trang chính quá dài, không cần trang chính, cần rõ tên trang, tên mục, giao diện đang cơ bản quá, cần đẹp hơn".
  - Bỏ hẳn Trang chính. Thanh dưới còn 5 trang ngang hàng: Lịch học (mở app là vào đây) · Điểm danh · Điểm số · Bài tập · Thêm. Không còn thanh chọn mục con (Segmented) trong trang.
  - Mỗi trang một màu nhận diện (xanh dương · xanh lá · tím · cam · chàm). Đầu trang là dải màu bo góc có biểu tượng, tên trang chữ lớn 26px, một dòng giải thích, chuông thông báo, hàng dưới là ô đổi con + nút tải lại. Mục đang xem ở thanh dưới tô màu của chính trang đó.
  - Mỗi mục trong trang có tên mục kèm ô biểu tượng màu (Lịch hằng tuần, Lớp nghỉ · học bù sắp tới, Lịch tháng 12, Từng buổi trong tháng, 6 tháng qua, Điểm các bài gần đây, tên khoá, Bài chưa làm…).
  - Nội dung Trang chính cũ chia lại: thẻ "Hôm nay", nút báo lý do vắng, thẻ đón con → đầu trang Lịch học; nhận xét của thầy → cuối trang Điểm số; "Cần chú ý" bỏ, thay bằng số đỏ ở thanh dưới và chuông; Thầy nhắn, Xin nghỉ cho con, Thông báo chung, Nhận xét, Học phí, Thông báo đã nhận, Thay đổi gần đây, Gọi thầy → trang Thêm (mỗi dòng có một câu tình trạng + số đỏ). Thầy nhắn và Xin nghỉ là trang con có nút "‹ Quay lại"; Xin nghỉ mở được từ cả Lịch học lẫn Thêm và quay về đúng nơi đã mở. Tài khoản (con đang theo dõi, cỡ chữ, cài đặt, đăng xuất) thành trang con "Tài khoản và cài đặt" mở từ thẻ hồ sơ ở Thêm.
  - Vẫn 49 màn (bỏ "Trang chính", thêm "Tài khoản và cài đặt"). Kiểm: script mô phỏng chạy mọi màn + 54 phép thử luồng 3.0 + chuỗi Đợt 2–4 cũ; dựng tĩnh 33 màn chụp ảnh ở 3 cỡ chữ; mở bản thật trên trình duyệt bấm thử 5 trang + Thầy nhắn, không lỗi console. Lỗi tìm ra và đã sửa: cỡ chữ Rất lớn làm giờ học trong dải tuần bị cắt, dòng giải thích ở trang con quá dài.
- Bản mẫu HTML lên giao diện 3.1 (10/12/2026, tối) theo yêu cầu "cải thiện cho đẹp hơn nữa, tối ưu ui ux": thẻ Hôm nay có giờ học chữ lớn + đếm ngược tới giờ học, ba nút tắt Xin nghỉ · Nhắn thầy · Gọi thầy ngay dưới, nền trang nhuộm nhẹ màu của trang, nút "Tải lại" có chữ, Điểm số có ô Cao nhất / Thấp nhất / Chờ chấm, dòng bài có nhãn tình trạng màu, thanh dưới bo góc. Phiên bản artifact `1796899835-86f8`.
- Giao diện 3.1 đã vào app thật, xem mục 6. Chưa làm: thử trên điện thoại thật; chạy Maestro.

## 6. Giao diện 3.x trong app thật (`mobile/`, 10/12/2026 tối)
Làm theo bản mẫu 3.1. Thầy chưa duyệt riêng bản mẫu 3.1, nên phần này mới commit cục bộ, chưa push.

### 6.1 Kiến trúc màn
- Thanh dưới 5 trang (`app/(tabs)/_layout.tsx`, hằng `TABS`): `index` Lịch học · `attendance` Điểm danh · `work` Điểm số · `tasks` Bài tập · `account` Thêm. Mỗi trang một màu (`pages` trong `src/ui/theme.ts`), mục đang xem tô màu trang đó. Số đỏ: Bài tập = bài chưa làm + bài chưa nộp, Thêm = tin thầy chưa đọc + thông báo chung chưa xem (lấy từ cache `/summary` và `/me`, không gọi thêm API).
- `PageHeader` (`src/components/PageHeader.tsx`): dải màu chuyển sắc vẽ bằng `react-native-svg` (không thêm thư viện native), tên trang chữ lớn, dòng giải thích, chuông, ô đổi con, nút "Tải lại". Nằm ngoài vùng cuộn nên cuộn tới đâu cũng thấy đang ở trang nào. Trang con dùng cùng thành phần với nút "Quay lại".
- Lịch học (`app/(tabs)/index.tsx`): thẻ Hôm nay (`TodayHero`, giờ học chữ lớn + đếm ngược theo giờ máy chủ, nút báo lý do khi vắng) · thẻ lớp về muộn · `QuickActions` · lịch hằng tuần · lớp nghỉ, học bù. Lời thầy nhắn về lịch chỉ hiện một lần ở thẻ Hôm nay.
- Điểm danh: chỉ còn lịch tháng, từng buổi, 6 tháng gần đây; `?day=` vẫn mở bảng ngày.
- Điểm số (`work.tsx`): nhận xét mới nhất của thầy, điểm trung bình, ba ô Cao nhất / Thấp nhất / Chờ chấm (`gradeStats`), biểu đồ, bài đã chấm gom theo khoá.
- Bài tập (`tasks.tsx`): ba ô lọc có đếm, mở trang là thấy "Chưa làm".
- Thêm (`account.tsx`): thẻ hồ sơ mở `app/settings.tsx`, nhóm "Liên lạc với thầy" và "Học phí và thông báo", mỗi dòng có câu tình trạng + số đỏ.
- Trang con mới: `app/messages.tsx` (Thầy nhắn, rời thanh dưới), `app/leave.tsx` (Xin nghỉ cho con), `app/settings.tsx` (Tài khoản và cài đặt).
- Bỏ: Trang chính, lưới 6 ô (`Tile`), thanh chọn mục (`Segmented`), danh sách "Cần chú ý" (`AttentionList`), tham số `?tab=` và `?leaves=`. Đường dẫn từ thông báo đẩy: đơn nghỉ mở `/leave`, bài tập mở `/tasks` (`src/lib/links.ts`, `src/lib/push.ts`).

### 6.2 Hiệu năng
- Trang mở đầu chỉ cần một lần gọi `/summary` (trong đó đã có lịch tuần, lớp nghỉ, học bù); trước đây mục Lịch học phải chờ thêm `/attendance`.
- Tải xong trang mở đầu thì nạp sẵn Điểm danh, Điểm số, Bài tập, Xin nghỉ (`prefetchChild`), chuyển trang là có dữ liệu ngay. Mất mạng thì không nạp.
- Điểm số, Bài tập, Thêm dùng chung cache với trang khác (`useGrades`, `useHomework`, `useSummary`, `useUnread`), không gọi trùng.
- Danh sách bài dài chỉ vẽ một đợt đầu (5 bài mỗi khoá ở Điểm số, 10 bài ở Bài tập), bấm "Xem thêm" mới vẽ tiếp (`WorkList`).
- Giữ `lazy` + `freezeOnBlur` ở thanh dưới: trang chưa mở thì chưa dựng, trang không xem thì không vẽ lại. Các khối nặng bọc `memo`.

### 6.3 Kiểm tra
- Jest 15 bộ / 123 test xanh (`ui2.test.tsx` thay bằng `ui3.test.tsx`; sửa `tabs`, `home`, `today`, `v2-screens`, `v4`), `tsc`, `eslint app src __tests__` sạch.
- Chạy thật bằng bản web export + API local + tài khoản mẫu: chụp 12 màn (5 trang, Thầy nhắn, Xin nghỉ, Tài khoản, đổi con, cỡ chữ Rất lớn), không lỗi JS. Lỗi tìm ra và đã sửa: lời thầy nhắn lặp hai lần trên trang Lịch học; nhãn điểm đầu tiên của biểu đồ đè lên số "10" ở trục.
- Maestro 01 / 02 / 04 đã sửa theo trang mới nhưng chưa chạy trên máy thật.

## 7. Gắn web teacherduc.me vào app bằng WebView (thầy hỏi 10/12/2026, chưa làm)
> 11/12/2026: thầy chốt cách khác: học sinh đăng nhập tài khoản web thì vào thẳng WebView, phụ huynh vào giao diện phụ huynh. Kế hoạch mới ở `PLAN-hoc-sinh.md`; phần dưới đây chỉ còn để tham khảo.

Làm được. Đây là kế hoạch để thầy duyệt trước khi code.
- Kỹ thuật: thêm `react-native-webview` (thư viện native, phải build bản app mới, không cập nhật nóng được). Một màn `app/web.tsx` nhận đường dẫn, có thanh tên trang + nút Quay lại + thanh tải, mất mạng thì hiện màn báo lỗi của app. Chỉ cho mở tên miền teacherduc.me, liên kết ngoài mở bằng trình duyệt.
- Việc chính là đăng nhập: app phụ huynh dùng mã `tdp_…`, web dùng phiên NextAuth của học sinh / giáo viên. Phụ huynh không có tài khoản web. Hai cách:
  1. Trang web riêng cho phụ huynh, chỉ đọc (ví dụ `/parent-view/…`: bài làm chi tiết của con, lời giải, video chữa bài), xác thực bằng mã đổi một lần lấy từ API của app. Nên làm cách này.
  2. Cho phụ huynh vào thẳng phiên học sinh của con. Không nên: phụ huynh sẽ làm được việc thay con (nộp bài, tiêu xu).
- Nên gắn gì: các trang mà viết lại bằng native tốn công và ít dùng, ví dụ xem lại bài làm từng câu, video chữa bài, bảng xếp hạng. Năm trang chính vẫn native để nhanh và dùng được khi mạng yếu.
- Web cần thêm chế độ `?app=1`: ẩn đầu trang, chân trang, nút đăng nhập; chữ to theo cỡ chữ của app.
- Duyệt cửa hàng: app đã có chức năng native nên không vướng quy định "app chỉ là web bọc lại" (Apple 4.2). Nếu trang gắn vào có bán khoá học hay vật phẩm số thì trên iOS phải ẩn phần mua hoặc dùng thanh toán của Apple (3.1.1); Google Play cũng có quy định tương tự.
- Ước lượng: API đổi mã + trang chỉ đọc đầu tiên + màn WebView + test khoảng 2 đến 3 ngày làm việc; mỗi trang thêm sau khoảng nửa ngày.
