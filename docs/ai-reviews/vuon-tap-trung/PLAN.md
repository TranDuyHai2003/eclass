# Vườn Tập Trung (phòng tự học Pomodoro 3D)

## Bản V9 (23/12/2026)
- Trang tĩnh `public/games/vuon-tap-trung/index.html`, mở từ thanh bên. Dùng three r128 riêng trong `libs/goi-3d.js`.
- Hai cảnh chọn ở nút "Chỉnh": Hồ sen, Biển hoàng hôn. Nền là ảnh dựng sẵn (`nen/*.webp`), lá, nước, mây do shader `nen-song.js` làm động.
- Nhân vật riêng của lớp. Không thêm nhân vật từ game khác.
- Vườn cây và thống kê giờ học lưu trong trình duyệt của học sinh (`localStorage`). `?tua`, `?moc` chỉ chạy trên localhost.

## Xu (thầy Đức 23/12/2026: "học sinh đôi khi chỉ vào treo vì xu thôi, nên cho lượng xu vừa phải")
| Mức | Giá trị |
|---|---|
| Tổng 1 giờ trong ngày (giờ VN) | 30 xu |
| Tổng 2 giờ trong ngày | 50 xu |
| Tổng 3 giờ trở lên | 80 xu |

Thầy chốt 01/01/2027, thay mức 10 xu mỗi 25 phút. Không cộng dồn các mức: học tổng 3 giờ thì cả ngày được 80 xu. Phút từng phiên ghi ở bảng `FocusGardenRun`.

- So với làm bài: nộp BTVN 100 xu, có chữa 280, chữa đủ 400. Kịch trần cả tuần ở vườn là 560 xu.
- Nguồn sổ `FOCUS_GARDEN`: tiêu được, KHÔNG tính vào xu tích luỹ, danh hiệu, Bảng Vàng.
- Rời trang quá 10 giây hoặc hết giờ không bấm xác nhận trong 30 giây: cây héo, không gửi yêu cầu nhận xu.
- Admin sửa mức hoặc tắt (đặt 0) ở Tiệm quà → Quản lý → Hoạt động kiếm xu.

## Máy chủ kiểm giờ (`lib/points/focus-garden.ts`, `app/api/vuon-tap-trung/route.ts`)
1. Gieo hạt: `POST {action:"start"}` trả vé ký HMAC (người, giờ bắt đầu, mã phiên), hạn 12 giờ.
2. Kết thúc: `POST {action:"claim", token, minutes}`. Số khối tính theo số nhỏ hơn giữa phút trang báo và phút thật ở máy chủ.
3. Thời gian chỉ tính từ sau lần nhận xu gần nhất: mở nhiều tab cùng lúc không được thêm. Gửi lại cùng vé không cộng lần nữa.
4. Mất mạng lúc nhận: trang giữ vé, lần mở sau gửi tiếp.

Giới hạn đã biết: máy chủ xác nhận được thời gian, không xác nhận được học sinh có thật sự học. Vì vậy mức xu để thấp.

## Kiểm
- `tests/points/focus-garden.test.ts` (chạy trên CI, cần DB).
- Chrome headless: 1440x900, 375x812, 351x899, 812x375, không lỗi JS. Chưa thử điện thoại thật.
