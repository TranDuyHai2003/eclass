# Cảm giác chơi, co-op, chat — kế hoạch

Ngày 29/11/2026. Yêu cầu:
- "Tăng cường mạnh gamefeel, coop."
- "Chuẩn bị trước tính năng chat kênh thế giới, chat hiển thị ngay trên đầu."
- "Khám phá các màn cùng nhau, kể cả thư viện bỏ hoang."
- "Game thú vị hơn, cần phối hợp, có chiều sâu."

Người chơi là học sinh (vị thành niên), nên chat phải an toàn ngay từ đầu.

## Hiện trạng
- Server realtime (`realtime/server.mjs`) đã có các tin sau:
  - vào/ra phòng theo realm, mỗi phòng tối đa 40 người;
  - ảnh chụp vị trí 10 Hz: tư thế, emote, biểu cảm, id khu;
  - đổi tên; đồng bộ boss (`bh`, `bfight`, `bstate`, `bhit`, `bend`);
  - cờ câu đố Mê cung (`zf`); sửa khối voxel; Lò Ma trận;
  - phòng Vault có mã.
- Chưa có chat, ping, tổ đội, hay câu đố bắt buộc phối hợp.
- Server không bao giờ cấp thưởng. Thưởng chỉ đi qua server action + DB của web.

## Giai đoạn

### 1. Giao tiếp an toàn
Làm trước, vì là nền cho mọi thứ khác.

**Ping**
- Giữ chuột giữa, hoặc trên điện thoại chạm giữ nút ping.
- Bánh xe chọn: "Ở đây", "Nguy hiểm", "Giúp với", "Đi thôi", "Đáp án ở đây?".
- Đánh dấu thế giới hiện 6 s, kèm mũi tên chỉ hướng ở mép màn hình.
- Giới hạn 1 ping / 1,5 s.

**Chat nhanh (mặc định)**
- Bánh xe khoảng 12 câu soạn sẵn, song ngữ, cộng emote.
- Không cần gõ phím, an toàn cho mọi lứa tuổi.

**Chat chữ**
Chỉ tài khoản đã đăng nhập (vé HMAC), không cho khách ẩn danh.
- **Kênh:**
  - Thế giới (mọi phòng, mọi realm; giới hạn chặt);
  - Gần (bán kính 20 m, cùng khu);
  - Tổ đội.
- **Bong bóng trên đầu:** tin gần nhất hiện 6 s, tối đa 2 dòng. Ẩn khi bật "Ẩn chữ trên đầu" hoặc chế độ chụp ảnh.
- **An toàn, kiểm phía server:**
  - tối đa 120 ký tự, 1 tin / 2 s mỗi người, kênh Thế giới 1 tin / 8 s;
  - lọc từ tục Việt/Anh, kể cả dạng không dấu và dạng lách ký tự;
  - chặn URL, số điện thoại, email;
  - cho tắt tiếng một người hoặc tắt hẳn chat;
  - báo cáo tin: ghi `data/chat-reports.jsonl` (thời gian, phòng, id người gửi, nội dung) để giáo viên xem;
  - công tắc toàn cục `CHAT_ENABLED` trong `.env` của server.
- **Lịch sử:** 30 tin gần nhất mỗi kênh, chỉ giữ trong RAM, gửi cho người mới vào.
- **Không** lưu chat thường vào DB, **không** gắn chat với thưởng.

**Giao diện**
- Ô chat thu gọn ở góc. Trên điện thoại mở bằng nút, bàn phím không che ô nhập.
- Không chiếm màn hình khi đóng (xem phần UX mobile).

### 2. Tổ đội và khám phá cùng nhau
- **Mời vào tổ:** chạm vào người chơi để mở thẻ, bấm "Mời vào tổ" (tối đa 4 người).
- **Hiển thị:** màu tổ trên bảng tên, trên minimap / la bàn, và mũi tên ở mép màn hình.
- **Đi cùng nhau:**
  - "Đi tới bạn" khi bạn ở realm khác: đi qua cổng, có xác nhận;
  - qua cổng thì hỏi cả tổ có đi theo không;
  - cửa giữa các khu Mê cung có đánh dấu "bạn đang ở bên kia".
- **Kéo bạn dậy:** bạn bị hạ gục thì đứng cạnh giữ F 2 s để kéo dậy, thay cho hồi sinh tự động khi có tổ.

### 3. Thư khố co-op
- **Bố cục:** một bản sao bố cục theo hạt giống của tổ (`seed = hash(partyId)`), mỗi tầng tất định. Thành viên cùng tổ thấy cùng hành lang, cùng trang Hồi âm.
- **Đèn pin của bạn:** hướng đèn đi kèm ảnh chụp vị trí. Đèn của bạn là SpotLight thứ 2 không đổ bóng, gần thì dùng nón sáng; tối đa 2 đèn bạn.
- **Người thủ thư:** chỉ di chuyển khi **không ai** trong tổ nhìn thấy. Phải đứng quay lưng vào nhau để giữ nó đứng yên.
- **Câu đố thông tin bất đối xứng — cửa SCP có bàn phím:**
  - một người đọc được đề (bảng ở phòng đọc);
  - người kia đứng ở bàn phím, cách xa vài ô;
  - phải dùng ping / chat nhanh để truyền và giải cùng.
- **Công tắc đôi:** hai tấm sàn phải giữ cùng lúc, cách nhau xa, để mở cầu thang tầng sâu.
- **Trang Hồi âm:** tính chung theo tổ. Mỗi người mở được Ghi chép riêng (thưởng vẫn đi qua server action).

### 4. Co-op trong Mê cung và Bất Khả
- **Khoảng Trừ chế độ đôi:** mỗi người điều khiển một nguồn (biên độ / pha). Phải phối hợp mới triệt tiêu được.
- **Thoi Lệch Phách (phù thủy sắp làm):** hai người chỉnh hai tần số cho tới khi hết phách.
- **Cờ câu đố:** dùng chung một cơ chế `flag` theo phòng / bản sao, mở rộng `zf` (đã có luật gộp và giới hạn).
- **Vai trò mềm** (không bắt buộc): Người dẫn đường giữ bản đồ, Người cầm đèn, Người giải mã đọc được ký hiệu toán.

### 5. Cảm giác chơi (game feel)
Làm song song được, chỉ sửa client.
- **Nhảy:** coyote time 100 ms, nhớ lệnh nhảy 120 ms.
- **Di chuyển:** đường cong gia tốc / hãm.
- **Va chạm và tiếp đất:**
  - hitstop 40–80 ms khi đòn trúng;
  - rung máy quay theo kiểu trauma, có thanh chỉnh cường độ;
  - FOV đẩy nhẹ khi lướt, co giãn nhân vật khi nhảy / tiếp đất;
  - bụi chân.
- **Phản hồi:**
  - số sát thương nổi;
  - rung điện thoại (`navigator.vibrate`, có công tắc);
  - mọi nút UI có âm và hiệu ứng nhấn;
  - tương tác có vòng giữ (hold ring) thay cho bấm mù.
- **Tôn trọng** "giảm chuyển động" và các thanh chỉnh hỗ trợ.

## Giao thức (dự kiến, tương thích ngược)
- Từ client lên server:
  - `say {ch:"w"|"l"|"p", text}`
  - `ping {k, x, y, z}`
  - `party {op:"invite"|"accept"|"leave"|"kick", id}`
  - `flag {k, v}`
- Từ server xuống client:
  - `said {id, name, ch, text, at}`
  - `pinged {id, k, x, y, z}`
  - `party {id, members, seed}`
  - `flags {...}`
  - `chatState {enabled}`
- Ảnh chụp vị trí thêm 2 trường tuỳ chọn ở cuối: hướng đèn pin `[yaw, pitch]` và `partyId`.
- Client cũ bỏ qua trường lạ. Server cũ bỏ qua tin lạ (đã kiểm với `zf`).

## Kiểm tra
- Logic thuần, có test:
  - bộ lọc chat (kèm danh sách mẫu có dấu / không dấu / lách ký tự);
  - giới hạn tần suất;
  - luật tổ đội; luật gộp cờ;
  - hạt giống bản sao theo tổ;
  - luật "không ai nhìn thấy" của Người thủ thư.
- `realtime/selftest.mjs`:
  - say / said theo kênh;
  - chặn spam, chặn khách ẩn danh gõ chữ;
  - công tắc tắt chat;
  - ping; mời / rời tổ; cờ theo bản sao.
- Trình duyệt: 2 cửa sổ (2 người chơi) đi cùng nhau vào Thư khố và giải cửa bàn phím.

## Thứ tự làm
1. Giai đoạn 1 + giai đoạn 5 (game feel), chạy song song được.
2. Giai đoạn 2.
3. Giai đoạn 3.
4. Giai đoạn 4.

Mỗi giai đoạn: tsc, eslint, test, selftest, ảnh / clip. Có sửa server thì phải deploy lại server realtime trên máy 99.

## Bạn bè · online · nhắn riêng (đã làm — không qua Heroku / Prisma)
Người dùng: "làm hết luôn cả 4 mục, không cần plan (làm chung trên server realtime, không dùng heroku)". Chi tiết giao thức + triển khai: `realtime/README.md` mục "Friends · who's online · direct messages".

- **Nơi lưu**: máy chủ realtime, SQLite `<DATA>/social.db` qua `node:sqlite` có sẵn (không gói native), WAL, migration theo `user_version`.
  Mọi truy cập qua interface `SocialStore` (`lib/world/social/store.ts`): `SqliteSocialStore` (thật), `MemorySocialStore` (test / mẫu).
  Đổi sang Postgres sau: viết `PostgresSocialStore` cùng interface — bộ test hợp đồng chạy chung cho mọi bản.
- **Mã**: luật + lưu trữ + nghiệp vụ thuần ở `lib/world/social/{rules,store,sqlite,service}.ts` → sinh `realtime/social.mjs`;
  giao thức ở `realtime/friends.mjs` (server.mjs chỉ móc: hello, tin, đổi realm / tên, đóng kết nối, "đã gặp" qua tổ, `join.with`).
  Client: `lib/world/social/view.ts` (đọc tin), `components/world/friends/{friends.ts, FriendsLayer.tsx, friends.css}`.
- **1. Bạn bè lâu dài**: mời / nhận / từ chối / huỷ lời mời / huỷ kết bạn / chặn / bỏ chặn. Chỉ mời được người đã gặp
  (cùng phòng — chạm / nhìn vào rồi O, hoặc bảng "Quanh đây"; cùng tổ; hoặc vừa cùng tổ trong 24 giờ). Hai người mời nhau → thành bạn.
  Tối đa 100 bạn, 50 lời mời chờ mỗi chiều, 500 người bị chặn; lời mời ≤ 10 / giờ và ≤ 30 / ngày.
- **2. Bảng Bạn bè** (phím N, nút trên thanh trên phải có chấm đỏ): online trước, realm đang ở / "x phút trước",
  "Đi tới" (cùng chuyến đi lỗ sâu của tổ đội + server xếp chung kênh với bạn), "Mời vào tổ", "Nhắn tin"; thẻ Lời mời, Đang online, Đã chặn.
- **3. Đang online toàn thế giới**: số người theo realm + tổng, danh sách tên + realm 30 / trang (khách / demo chỉ được đếm),
  "Ẩn trạng thái online": không xuất hiện ở API nào, bạn bè thấy offline.
- **4. Nhắn riêng**: chỉ giữa hai người là bạn, tài khoản thật (không khách / demo); CHUNG bộ lọc chat (`filterChat` thêm tham số độ dài,
  300 ký tự), chat nhanh, chống lặp 15 s, ≤ 1 tin / s (dồn 5), ≤ 300 / ngày; lịch sử 200 tin / cặp, 30 ngày; báo cáo → `chat-reports.jsonl`
  kèm 10 tin ngữ cảnh. Chặn = không nhận lời mời / tin nhắn, không thấy nhau ở Đang online (kiểm ở server).
- **Bảo vệ máy chủ 99**: khung ≤ 2 KB, ≤ 10 tin xã hội / s mỗi kết nối, báo lỗi cũng bị giới hạn; truy vấn có chỉ mục + LIMIT, đo
  > 5 ms; presence gộp 1,5 s chỉ tới bạn đang online, bỏ tin với client chậm; DB > 200 MB → từ chối tin mới; DB lỗi / bị xoá / bị khoá
  → tự tắt (`socState`), realtime vẫn chạy, tự mở lại; công tắc `SOCIAL_ENABLED=0` / `data/social.off`. Đề xuất `mem_limit` / `cpus`
  cho service realtime ghi trong README (chưa áp lên production).
- **Kiểm**: `tests/world/social{Rules,Store,Service,View}.test.ts` (SQLite: migration, ràng buộc, chỉ mục, dọn tin, mở lại còn dữ liệu);
  `realtime/selftest-friends.mjs` (selftest.mjs gọi ở cuối) — kết bạn, presence, DM qua lọc, ẩn online, chặn, khởi động lại, flood
  1 000 tin (ping client khác), DB khoá / xoá / social.off. Trình duyệt: CHƯA chơi thử (người dùng tự kiểm; gợi ý: preview +
  realtime thử `ALLOW_ANON=1 ALLOW_ANON_SOCIAL=1 CHAT_TEXT_WITHOUT_WORDS=1` trên Node ≥ 22.5, mở 2 tab).
- **Còn lại**: realtime production chưa deploy (người điều phối làm); đổi phím "Bạn bè" qua bảng đổi phím dùng chung cơ chế keyRemap
  (handler đọc `e.key`); thông báo lời mời khi offline chỉ hiện ở lần mở bảng sau; giáo viên chưa có trang xem báo cáo nhắn riêng
  (đọc `chat-reports.jsonl` như chat).
