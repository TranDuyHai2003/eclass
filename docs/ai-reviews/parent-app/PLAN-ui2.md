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
- Chưa làm: cập nhật bản mẫu HTML (Design canvas) theo giao diện 2.0; thử trên điện thoại thật.
