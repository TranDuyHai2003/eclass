# Ảnh đại diện trên nhân vật + Tơ nhện (đu / kéo) — kế hoạch

Ngày 29/11/2026. Người dùng yêu cầu hai việc:
- "Cho học sinh up avatar để thay vào mặt nhân vật, hoặc dựng ô vuông trước mặt nhân vật dán avatar."
- "Nút phóng tơ nhện để kéo người tới gần (tháp, đảo lơ lửng trong không gian…) như Spiderman."

## A. Ảnh đại diện trên nhân vật

### Hiện trạng
- Web đã có nhân vật chibi tự vẽ: model `UserAvatar.config`, component `components/studio/AvatarFace.tsx`, khung và hiệu ứng mua ở Tiệm quà. Chúng dùng ở hồ sơ và Bảng Vàng.
- `User.image` là ảnh tài khoản, ví dụ ảnh Google.
- Có lưu trữ B2 (`lib/b2.ts`). Route `app/api/upload/image` hiện chỉ cho giáo viên và quản trị.

### Thiết kế
Thêm **thẻ mặt**: một ô vuông bo góc, hoặc ô tròn có khung, gắn vào xương đầu của VRM. Có ba vị trí:
- che mặt (kiểu "mặt nạ giấy" hợp phong cách collage);
- lơ lửng trước ngực;
- trên đầu.

Chi tiết hiển thị:
- Khung lấy từ khung người chơi đã sở hữu ở Tiệm quà.
- Tôn trọng "Ẩn chữ trên đầu" và chế độ chụp ảnh. Chế độ chụp ảnh có tuỳ chọn giữ thẻ mặt.
- Mỗi người xem có tuỳ chọn "Ẩn ảnh của người khác".

Nguồn ảnh, theo thứ tự ưu tiên:
1. **Mặc định: nhân vật chibi đã có** (`UserAvatar`). Nhân vật này tự vẽ nên không có rủi ro ảnh thật. Vẽ ra canvas 256² một lần thành texture.
2. **Ảnh tự tải lên.** Ảnh thật của học sinh là **dữ liệu cá nhân của trẻ vị thành niên** (Nghị định 13/2023), nên phải đáp ứng:
   - học sinh tự bật và tự xác nhận đồng ý; có thể xoá bất kỳ lúc nào, xoá là xoá file;
   - server action riêng chỉ cho người đã đăng nhập: kiểm định dạng ảnh, tối đa 2 MB đầu vào, cắt vuông và nén còn 256² WebP, xoá EXIF/GPS;
   - lưu ở B2 tại `world-faces/<userId>/<hash>.webp`;
   - **chờ duyệt:** ảnh chỉ hiện với chính mình cho tới khi giáo viên hoặc quản trị duyệt. Có hàng duyệt trong khu quản trị, có nút báo cáo ảnh;
   - không bao giờ hiện với khách ẩn danh hay phòng có khách ẩn danh;
   - tối đa 1 lần đổi ảnh mỗi ngày.
3. Ảnh tài khoản `User.image` thì **không** tự dùng (cùng lý do riêng tư).

Mạng:
- Realtime chỉ gửi kèm **mã phiên bản ảnh** (hash ngắn) trong `join`/`name`, không gửi URL.
- Client hỏi web (server action, có kiểm quyền) để lấy URL ảnh **đã duyệt** của userId đó, rồi cache.
- Người chưa có ảnh duyệt thì hiện chibi.

Hiệu năng:
- Mỗi thẻ mặt là 1 mesh dùng chung geometry; ảnh gom vào atlas động 2048² (tối đa 64 người).
- Chỉ vẽ thẻ mặt cho 16 người gần nhất.

### Kiểm tra
- **Test:**
  - kiểm ảnh tải lên (sai kiểu, quá to, EXIF bị xoá);
  - luật hiển thị: chưa duyệt, ẩn với người khác, khách ẩn danh;
  - atlas: cấp và thu hồi ô.
- **E2E:** tải ảnh, chờ duyệt, giáo viên duyệt, người khác thấy ảnh.

## B. Tơ nhện (đu / kéo)

### Lối chơi
- **Chọn điểm bám:** giữ phím `Q`, hoặc chuột phải nếu chưa dùng (cần kiểm xung đột với ngắm bắn). Trên điện thoại có nút riêng, tự ngắm **điểm bám** gần tâm màn hình nhất.
- **Điểm bám:**
  - mép tháp, đảo nổi, cây lớn, cột, móc kim loại trong Thư khố;
  - mỗi cảnh khai báo danh sách điểm (InstancedMesh vòng sáng nhỏ khi ở trong tầm 45 m);
  - Expanse dùng mặt khối rắn bất kỳ.
- **Hai kiểu:**
  - **Kéo:** chạm nhanh để bay thẳng tới điểm, đường cong ease-out, tới nơi thì bám mép rồi trèo lên.
  - **Đu:** giữ để thành con lắc dây. Độ dài dây L cố định; trọng lực cộng lực người chơi theo tiếp tuyến; thả ra thì giữ vận tốc để bay tiếp và nối nhiều cú đu.
- **Giới hạn:** hồi chiêu 0,6 s, tối đa 2 dây liên tiếp trên không rồi phải chạm đất (hoặc thanh "tơ" hồi dần). Tắt trong trận boss có luật riêng, hoặc chỉ cho kéo.
- **Co-op:** kéo bạn về phía mình, có giới hạn tần suất. Bạn phải chấp nhận trong cài đặt ("Cho phép bạn kéo tôi"), mặc định chỉ bạn cùng tổ.
- **Học:** bảng đo nhỏ bật được hiện L, chu kỳ T = 2π√(L/g), vận tốc ở đáy v = √(2gh). Có thử thách: "Đu qua khe 30 m với đúng 1 cú", "Chọn L để tới đảo trong 1 chu kỳ".

### Cảm giác chơi và hình ảnh
- **Lúc bắn:** tiếng bật, FOV kéo giãn nhẹ, dây vẽ bằng ribbon có độ chùng khi bắn, căng khi kéo.
- **Lúc tới nơi:** rung nhẹ và bụi.
- **Tư thế:** tay vươn (IK đơn giản hoặc clip với), xoay thân theo dây.
- **Hỗ trợ:** tôn trọng "giảm chuyển động" (bớt FOV, bớt rung).

### Mạng
- Ảnh chụp vị trí thêm trường tuỳ chọn `rope: [x, y, z] | null` (điểm bám) để người khác thấy dây.
- Vị trí vẫn do client tự mô phỏng như hiện nay.
- Kéo bạn: tin `yank {id}` qua server, server kiểm cùng tổ, khoảng cách ≤ 30 m và giới hạn tần suất. Người bị kéo tự áp dụng chuyển động.

### Kiểm tra
- **Test logic thuần:**
  - chọn điểm bám (tầm, góc nhìn, bị che);
  - con lắc: năng lượng không tăng khi không có lực người chơi, bước cố định, không NaN;
  - va chạm khi kéo; hồi chiêu.
- **Selftest server:** `yank` (đúng tổ, quá xa, spam).
- **Trình duyệt:** đu nối 3 cú ở quảng trường và Bất Khả, kéo lên đảo nổi; trên điện thoại dùng nút.

## Thứ tự
1. **B. Tơ nhện, phần chơi đơn.** Chỉ sửa code game, push được ngay.
2. **A1. Thẻ mặt bằng chibi.** Chỉ sửa code, dữ liệu đã có.
3. **A2. Ảnh tải lên có duyệt.** Cần DB/B2, server action, trang duyệt, nên cần người dùng đồng ý trước khi bật trên production.
4. **B co-op `yank`.** Đi cùng đợt tổ đội trong `docs/ai-reviews/coop-chat/PLAN.md`.
