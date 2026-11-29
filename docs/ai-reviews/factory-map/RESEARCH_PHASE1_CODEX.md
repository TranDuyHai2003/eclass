# Quần đảo Mạch Nguồn · Đặc tả Phase 1

Phase 1 mở rộng từ **nối được một dây chuyền** sang **giải thích được vì sao cả xưởng chạy ở nhịp đó**. Bến Bình Lưu dạy người chơi điều khiển dòng hàng bằng tay gắp, bộ chia và tồn kho. Eo Bậc Đá dùng địa hình, điện và nhiều hành lang vận tải để biến cùng hệ luật thành bài toán bố trí, dự phòng và tối ưu đa mục tiêu. Cả chín màn cho phép qua bằng nhiều cấu trúc. Mỗi màn có một bàn thử ngắn để dự đoán, một hợp đồng để tự xây và một biến thể sâu dùng chung lõi.

**Căn cứ và mức kiểm chứng.** Tôi đã đọc kế hoạch Phase 0, nghiên cứu trước, ba tệp lõi và hai tệp dựng cảnh. Tôi cũng xem ảnh desktop, ảnh giao diện dọc và ảnh thử tải có sẵn. Các phép thử Node chỉ đọc xác nhận hai nguồn 180 món/phút đạt **240** khi gộp vào một luồng và **360** khi đi độc lập. Hai phép thử thay thế trong bộ nhớ kiểm tra lịch xung của màn 7 và các tuyến logic của màn 12. Tay gắp, cặp vượt địa hình, điện và những luật chấm mới dưới đây là **đặc tả đề xuất**. Các số đo trên điện thoại thật, hình ảnh Phase 1 và nghiệm thu replay của cơ chế mới vẫn cần thực hiện. [PLAN.md](docs/ai-reviews/factory-map/PLAN.md) · [RESEARCH_CODEX.md](docs/ai-reviews/factory-map/RESEARCH_CODEX.md) · [defs.ts](lib/world/factory/defs.ts) · [sim.ts](lib/world/factory/sim.ts) · [levels.ts](lib/world/factory/levels.ts) · [FactoryScene.tsx](components/world/factory/FactoryScene.tsx) · [factoryGeo.ts](components/world/factory/factoryGeo.ts)

## 1. Đặc tả cơ chế

### 1.1. Hợp đồng với lõi mô phỏng

| Luật | Phase 1 |
|---|---|
| Thời gian | 20 tick/s. Một tick = 50 ms. Tốc độ trình bày, FPS và tốc độ bơm Worker độc lập với kết quả. |
| Khoảng cách và tải | `SUB=120`, `GAP=30`, `BELT_SPEED=6`. Băng cơ bản đi 1 ô/s và chở `6 × 20 × 60 / 30 = 240` món/phút trên **một luồng logic**. Mật độ nén là 4 món/ô. Khi debug ảnh chụp, phần tử đang ở đúng mép giao có thể hiện như một món ở ranh giới chung. Mép giao thuộc đúng một đoạn tại mỗi thời điểm. |
| Làn | `lane=0` trên mọi băng Phase 1. Hai ray bên ngoài là kết cấu đỡ. Hai đường băng song song là hai luồng độc lập, tổng lý thuyết 480 món/phút. Định dạng dữ liệu có chỗ cho `laneId` để mở rộng sau. |
| Hướng | `0=Đông`, `1=Nam`, `2=Tây`, `3=Bắc`. Tọa độ lưới `(x,y)` ánh xạ sang `(x,z)` trên cảnh 3D. |
| Công thức | `PRESS` `1 SAND → 1 CORE`, 80 tick, **15/phút**. `ASSEMBLE` `1 CORE → 1 FILTER`, 120 tick, **10/phút**. `SEAL` mới `2 CORE + 1 SHELL → 1 MEMBRANE`, 60 tick, **20/phút**. Giữ ID cũ, nối thêm ID mới. |
| Bộ đệm máy | `IN_MULT=2` theo lượng của **từng** nguyên liệu mỗi mẻ. `SEAL` giữ tối đa 4 lõi, 2 vỏ và 2 màng đã hoàn thành. Máy chỉ bắt đầu khi đủ cả hai đầu vào và đủ chỗ đầu ra cho mẻ. |
| Nguồn đều | Giữ `sourceGap` theo món/giờ và chỉ lập lịch lần sau khi giao được món hiện tại. Nguồn 180/phút có chuỗi chờ `6, 7, 7` tick. Nguồn 42/phút phát 7 món mỗi 200 tick trong điều kiện thoáng. Tắc đầu ra làm giảm lượng phát thực tế. |
| Thứ tự tick Phase 1 | Lệnh đã được server sắp thứ tự → cập nhật đồ thị và epoch điện → hẹn giờ → thực thể theo ID → đoạn vận chuyển theo khóa ổn định → chốt bộ đếm. Thực thể hoặc đoạn đã qua lượt thì nhận wake cho tick sau. Một đối tượng có tối đa một lượt thực thi mỗi pha. |
| Tương thích | Màn 1–3 và replay cũ dùng `ruleset=1`. Màn 4–12 dùng `ruleset=2`. Cảnh đọc cùng mô tả cổng, hướng và khả năng nối mà lõi dùng để xác nhận lệnh. Điều này thay cho việc để `feeds` và `accepts` trong cảnh tự suy đoán từng loại công trình. |

Factorio cho thấy hai chi tiết đáng giữ khi xây lõi riêng. Dòng nén được quyết định bởi khoảng cách giữa món và tốc độ, còn thao tác lấy ở giữa tuyến đòi hỏi biết vị trí cục bộ. Space Age còn phân biệt **số món tay mang** với **số món xếp tại một vị trí trên băng**. Hai đại lượng này có hệ quả khác nhau đối với công suất và cần hai luật riêng. [FFF #176, tối ưu transport line](https://www.factorio.com/blog/post/fff-176) · [FFF #276, khoảng cách món](https://www.factorio.com/blog/post/fff-276) · [Transport belt physics](https://wiki.factorio.com/Transport_belts/Physics) · [FFF #393, xếp chồng trong Space Age](https://www.factorio.com/blog/post/fff-393)

### 1.2. Tay gắp

Ô tay gắp là bản lề. `dir` chỉ từ bản lề về **đích thả**. Tay thường và tay lọc lấy ở `c−dir`, thả ở `c+dir`. Tay tầm xa lấy ở `c−2dir`, thả ở `c+2dir`. Tay tầm xa vượt qua một ô băng hoặc khoảng trống cùng cao độ ở mỗi phía. Chân tay và hai đầu làm việc phải cùng cao độ, với khoảng quét trống theo mask địa hình. Ô trung gian có băng được phép. Vách đứng hoặc công trình cao chặn quét.

| Biến thể | Đi và về | Tay mang | Trần với nguồn đầy, đích thoáng | Giá xây |
|---|---:|---:|---:|---:|
| Tay gắp | 10 + 10 tick | 1 | 60/phút | 5 |
| Tay gắp lọc | 10 + 10 tick | 1 | 60/phút | 6 |
| Tay gắp tầm xa | 12 + 12 tick | 1 | 50/phút | 8 |

**Máy trạng thái.** `Ready` lấy đúng một món vào tick `t`. `SwingOut` hẹn thả tại `t+10` hoặc `t+12`. Nếu đích từ chối, `Holding` giữ món ở đầu thả tới lần wake tiếp theo. Sau lần thả thành công ở `u`, `SwingBack` hẹn quay lại `u+10` hoặc `u+12`. Tay có thể lấy ngay ở lượt đầu tiên đến hạn. Tay rảnh chỉ lấy khi hai đầu đã có loại cổng hợp lệ. Đầu ra đầy tạm thời vẫn cho phép lấy. Món trên tay là tồn kho hữu hạn có thể quan sát.

| Đối tượng | Tay lấy | Tay thả |
|---|---|---|
| **Băng** | Đọc đúng ô lấy trên `lane=0` ở pha thực thể, trước khi đoạn tiến trong tick đó. Chọn món hợp bộ lọc gần mép ra nhất trong ô. Tay thường chọn món đầu. Tay lọc có thể lấy món thứ hai trong ô nếu món đầu khác loại. Các món còn lại giữ thứ tự tương đối. | Thả vào đầu nhận của đoạn tại ô đích, qua cùng kiểm tra khoảng hở tối thiểu và chiều đi như nạp cạnh. Băng tại ô thả trở thành đầu đoạn như một điểm nạp cạnh hiện có. Hướng đến đối diện với hướng băng bị từ chối. Tay dài cung cấp ID cổng nguồn trực tiếp vì chân tay nằm cách hai ô. |
| **Máy** | Chỉ lấy sản phẩm đã hoàn thành ở mặt đầu ra. Có thể đặt tay ngay sau cửa ra rồi đưa hàng qua ô tay. Mẻ đang gia công và kho đầu vào vẫn thuộc máy. | Qua mặt sau hoặc hai bên, theo nguyên liệu được công thức chấp nhận và dung lượng từng kho. Mặt đầu ra từ chối nhập. |
| **Kho** | Lấy món đầu FIFO từ mặt xuất. Tay lọc chỉ lấy nếu **đầu FIFO** đúng loại. Kho trộn có thể nghẽn ở đầu hàng. | Qua mặt sau hoặc hai bên nếu còn chỗ. Kho tự đẩy qua mặt xuất nếu nối được. Đặt tay ngay ở mặt xuất để tay kiểm soát nhịp lấy. |
| **Bộ chia** | Chỉ thao tác với ô ra đã chọn. Khi lắp tay vào một ngả, ngả đó trở thành cổng kéo. Bộ chia chuyển món đang xét vào ngả bằng một giao dịch với tay `Ready`; một ngả chờ sẽ tuân luật fallback của bộ chia. | Vào đúng cổng sau, đúng chiều, nếu thanh ghi `held` trống. |
| **Nguồn và bến** | Nguồn có đúng một món ở cửa xuất khi đến hạn. Tay tại cửa xuất lấy qua cùng giao dịch và khởi động đồng hồ lần phát sau. Bến chỉ nhận. | Tay đưa vào bến phải qua kiểm tra loại hàng, cổng hợp đồng và suất nhận. Nguồn từ chối nhập. |
| **Miệng hầm/cầu** | Điểm lấy là ô băng lộ thiên kế bên. | Tay thả lên một ô băng tiếp cận. Miệng cặp giữ cổng thẳng riêng. |

**Thực thi tất định.**

- Giữ ring buffer khoảng cách của transport line. Ưu tiên tối ưu cho đoạn không có tay gắp. Đoạn có điểm lấy dùng chỉ mục tổng khoảng cách theo page. Tìm page và ô bằng tổng tiền tố rồi xem các vị trí trong ô. Xóa giữa hàng cộng khoảng cách của món bị lấy vào khoảng cách của món sau, giảm `segSum` nếu lấy đuôi và vô hiệu hóa phần tiền tố nén bị ảnh hưởng. Phase 1 không cần quét mọi món trên tuyến mỗi lần gắp.
- Hai tay cùng muốn một món thì tay có lượt trước lấy trước. Tay thứ hai đọc trạng thái đã cập nhật và chỉ có thể lấy món còn lại. Khi nhiều nguồn muốn **thả vào cùng đầu băng**, dùng round-robin trên `InputPortKey` ổn định, gồm hướng đến, loại cổng và ID nguồn. Chỉ ứng viên đã thực sự sẵn sàng tại thời điểm phân xử mới giữ lượt. `inputReady` của cổng tay đọc trạng thái `Holding/đến hạn`, thay vì suy ra từ ô kề. Tách phép phân xử lấy và phép phân xử nhập để giải thích được cả hai bằng công cụ Quan sát.
- Tay `Ready` ngủ khi ô lấy thiếu món phù hợp. Thêm watcher ở ô hoặc cổng xuất. Đoạn đang chuyển động đánh thức tay khi một món hợp lệ bắt đầu khả dụng. Đoạn đã nén và ngủ chỉ phát wake khi có đổi món, đổi kết nối hoặc chuyển động trở lại. Tay `Holding` đăng ký chờ chỗ ở **đích thả**. Khi kho có chỗ, đầu băng mở khoảng hở, bến tới tick nhận hoặc cấu hình cổng đổi, wake đúng người chờ. Hai pha quay dùng timer. Thế hệ của entity và timer ngăn wake cũ tác động vào ID đã tái sử dụng.
- Ưu tiên làm đúng `noSleep` trước tối ưu sự kiện. So băm ở **từng tick** trong fixture tay tranh món, tay lọc ở ô cua, tay đợi đích đầy, xóa tay đang mang và hồi phục snapshot giữa cú quay. Các chỉnh sửa lúc chạy ghi nhận món bị thu hồi hoặc loại bỏ theo một giao dịch có đếm. Hợp đồng xếp hạng chạy với bố cục đóng băng.

**Chiều sâu.** Một tay 60/phút cấp được bốn lò ép 15/phút trong điều kiện cấp đều, nhưng khiến băng 240/phút chỉ dùng 25% công suất nếu tay là lối duy nhất. Đặt tay trước điểm chia tạo quyền lấy tại chỗ. Đặt tay sau chia cho phép quan sát và bảo đảm tỷ phần tốt hơn. Một tay đang giữ hàng bị chặn cũng dịch pha của các lần lấy sau. Những khác biệt này xuất hiện trong đồ thị đường đi, sự kiện lấy/thả và bộ đếm bận, chờ hàng, chờ đích.

**Nâng cấp sau.** `handMax=2` có thể mang hai món cùng loại bằng một lượt và thả theo từng chỗ hợp lệ. Công suất trên kho thoáng tối đa 120 món/phút cho tay thường. Khi thả lên băng, mỗi món chiếm một vị trí cách nhau `GAP`. Xếp chồng trên một vị trí băng là một luật nâng cấp riêng. [Factorio Wiki, inserter và tương tác làn](https://wiki.factorio.com/Inserters) · [Factorio Wiki, belt transport system](https://wiki.factorio.com/Belt_transport_system)

### 1.3. Đoạn vượt địa hình

Dùng chung thao tác đặt **hai đầu** cho **Hầm đá** và **Cầu guồng**. Khi chọn đầu vào, bóng ma hiển thị những ô đầu ra hợp lệ cùng lý do cho đầu ra đang trỏ.

- **Ghép cặp.** Hai đầu thẳng hàng theo `dir`, `exit = entry + d·dir`, `2 ≤ d ≤ 6`. Tức tối đa **5 ô ở giữa**. Một đầu chỉ thuộc một cặp. Lệnh đặt cả cặp nguyên tử. Đầu chưa chốt chỉ là bóng ma. Các cặp song song gần nhau lưu quan hệ đầu–cuối tường minh, ghi trong snapshot và blueprint. Hủy hoặc dịch cặp yêu cầu xử lý tồn trong cặp trước khi commit, hoặc ghi lượng thu hồi trong chế độ tự do.
- **Hầm đá.** Hai miệng cùng cao độ. Mọi ô giữa có nền đặc và cho phép đào. Hầm đi dưới nền xưởng hoặc dải đá được đánh dấu có thể đào. Nước và nền `noBore` từ chối. Trục Đông–Tây và Bắc–Nam dùng hai độ sâu thể hiện riêng để giao chéo hầm ở ô giữa. Hai hầm cùng trục dùng chung dải chiếm chỗ ngầm thì từ chối.
- **Cầu guồng.** Chênh cao độ hai đầu tối đa một bậc. Tối thiểu một ô giữa là nước hoặc thấp hơn mặt cầu. Dải cầu cần khoảng trống theo mask; hai cầu giao nhau cùng lớp từ chối. Hai đầu chiếm ô xây. Đường trên bờ kề nhau khác cao độ chỉ được nối qua cạnh dốc do tác giả màn đặt sẵn.
- **Cổng và luồng.** Miệng vào chỉ nhận từ sau, miệng ra chỉ xuất tới trước. Cặp có `d+1` ô chiều dài logic, gồm hai miệng. Cặp cách tâm 5 ô có chiều dài `6 × 120`, mất **120 lần tiến tick**, tức 6 giây từ biên vào đến biên ra khi thoáng. Tốc độ, mật độ và làn xuyên qua cặp giữ nguyên. Cặp tích được 24 vị trí nén theo chiều dài danh định và vẫn chỉ cho tối đa 240 món/phút. Hàng trong hầm tiếp tục chiếm chỗ dù camera ẩn.
- **Segment graph.** Coi cặp là một `span` trên tuyến, chứa hai đầu vật lý và các ô logic ở giữa. Ghép thẳng với tuyến trước/sau nếu điều kiện nối bình thường thỏa mãn. Tra cứu vị trí qua khoảng cách tích lũy; trình vẽ bỏ qua phần lòng hầm khi lớp Quan sát tắt. Đích phía cuối đầy gây áp lực ngược xuyên cả cặp. Wake từ đích lan về đoạn như băng hiện có.
- **Lỗi có giá trị dạy.** Mũi tên ngược, quá tầm, lệch trục, cửa ra bị chắn, sai loại nền, băng mặt đất thiếu dốc, cửa ra quay vào máy từ mặt sai. Hiện một nguyên nhân ngay tại điểm lỗi kèm ô hợp lệ gần nhất. Ví dụ `7 ô giữa hai tâm · tối đa 6` và `Cửa ra thông · đích sau cửa đang đầy` là hai chẩn đoán khác nhau.

Chỉ báo tầm trước khi đặt có tiền lệ rõ trong FFF #388. Shapez 2 cũng công bố các công cụ giúp đọc tầm kết nối theo lớp. Áp dụng vào Eo Bậc Đá bằng một lớp xem dọc theo mặt cắt, đoạn dự kiến và lý do từ chối có thể đọc trên cảm ứng. [FFF #388, chỉ báo tầm nối](https://www.factorio.com/blog/post/fff-388) · [Factorio Wiki, băng ngầm và làn](https://wiki.factorio.com/Belt_transport_system#Underground_belts) · [tobspr, Shapez 2 Dimension Update](https://steamcommunity.com/games/2162800/announcements/detail/526464187502690557)

### 1.4. Điện cơ bản

| Phần tử | Luật |
|---|---|
| **Trạm Gió Vòm** | Cấp tối đa 80 W. Giá 20. Điện cấp trong Phase 1 theo cấu hình hợp đồng, với cơ chế gió theo lịch chỉ dùng ở biến thể sâu. |
| **Guồng Máng** | Cấp tối đa 40 W. Giá 12. Cùng giao diện kết nối và cùng đơn vị. |
| **Cột Sứ** | Liên kết tự động hai cột có khoảng cách Manhattan `≤6` và chênh cao độ `≤1`. Dây vượt nước được. Đồ họa cáp có độ võng và đủ khoảng trống với đường đi đã xác nhận. Giá 3. |
| **Vùng cấp** | Cột ghép máy hoặc máy phát trong khoảng cách Manhattan `≤2` và cùng cao độ. Chọn cột gần nhất, hòa thì chọn ô có `cellKey` nhỏ hơn. Thiết bị bám đúng một cột. Cột nối cột mới hợp nhất hai mạng. |
| **Phụ tải** | `PRESS=60 W`, `ASSEMBLE=40 W`, `SEAL=60 W`. Bật công trình thì giữ phụ tải định mức kể cả khi thiếu hàng hoặc đầy đầu ra. Đây là tải dự trữ do mô hình quy định và được ghi rõ trên thẻ máy. Băng, tay gắp Phase 1, bến và kho chạy cơ khí. Màn 1–8 được cấp sẵn điện theo luật kịch bản. |

**Tính brownout.** Với mỗi thành phần dây, tính `S` tổng watt nguồn và `D` tổng watt tải bật. Dùng `Q=1200`. Với `D>0`, `s=min(Q, floor(Q*S/D))`. Máy không nối cột hoặc mạng không có nguồn có `s=0`. Mạng không có tải hiển thị `0 W tải` và công suất dự trữ, không hiện tỷ lệ phần trăm vô nghĩa. Máy đang gia công tích `s` đơn vị công mỗi tick, cần `recipeTicks × Q`. Năng lượng phân bổ của mô hình là `Σ D*s / (Q×20)` joule trong khoảng lấy mẫu. Tổng số nguyên `D*s` được cộng theo epoch điện.

Ví dụ, hai máy ép cần 120 W. Một trạm 80 W cho `s=800`. Mỗi mẻ cần `80×1200=96.000` đơn vị công, hoàn thành sau 120 tick, tức 6 giây. Hai máy cho **20 lõi/phút**. Ngắt hết điện trong 40 tick giữ nguyên mẻ dở, rồi chạy tiếp từ mức cũ. Việc trả thành phẩm ra băng và nhận nguyên liệu thực hiện theo trạng thái cổng hiện tại.

**Epoch và timer.** Thành phần ổn định giữ `s` cố định. Mẻ lưu `remainingWork`, `lastWorkTick` và tỷ lệ cũ. Tại tick đổi tỷ lệ, hạch toán công của khoảng vừa kết thúc bằng tỷ lệ cũ. Nếu đến hạn thì hoàn tất mẻ ở pha thực thể. Tỷ lệ mới áp dụng cho các khoảng sau mốc đó. Nếu còn công và `s>0`, đặt `due=t+ceil(remainingWork/s)`. Nếu `s=0`, gỡ hẹn giờ hợp lệ và giữ công còn lại. Mẻ mới bắt đầu ở tick `t` tích đơn vị công đầu tiên vào tick `t+1`. Chỉ dựng lại thành phần điện bị ảnh hưởng khi có lệnh hoặc lịch kịch bản thay đổi. Khi cắt một cạnh, tìm lại thành phần bằng BFS/DFS trên mạng liên quan.

**Tín hiệu cho người chơi.** Bật Quan sát điện thấy hình thoi vùng cấp, đường dây thuộc thành phần, nhãn `80 / 120 W · 66,7%` và `4,0 s → 6,0 s/mẻ` tại máy được chọn. Cột không tới nguồn hiện biểu tượng mạch hở. Máy mất điện hiện phích cắm gạch chéo. Máy brownout giữ tiến độ di chuyển chậm và có vạch phụ tải cố định. Thứ tự tra cứu là **máy có nằm trong vùng cấp → thành phần có nguồn → nguồn có đủ watt**. Các bước tương ứng với hình học, liên thông và tỷ lệ. [Factorio Wiki, electric system](https://wiki.factorio.com/Electric_system) · [FFF #209, tập hợp và phân phối điện](https://www.factorio.com/blog/post/fff-209) · [FFF #379, dây khi thay cấu trúc](https://www.factorio.com/blog/post/fff-379) · [FFF #421, chi phí và phụ thuộc khi song song hóa](https://www.factorio.com/blog/post/fff-421)

### 1.5. Cơ chế bổ sung

| Cơ chế | Luật cụ thể | Khái niệm mở ra |
|---|---|---|
| **Ưu tiên ngả ra** | `SPLIT` vẫn nhận sau, chứa một món, có ba ngả trái/trước/phải. Thử ngả được chọn trước. Nếu từ chối, round-robin trên hai ngả còn lại. Con trỏ fallback chỉ tiến khi fallback thành công. Mở ở màn 6. | Ưu tiên không đặt tỷ lệ. Công suất tiêu thụ nhánh ưu tiên và độ đầy quyết định phần dư. |
| **Bộ chia theo loại** | Tùy chọn sau màn 11. Món khớp chỉ đi qua ngả được chỉ định. Món khác thử các ngả còn lại theo lượt. Khóa ưu tiên và lọc cùng một bộ chia ở Phase 1 để UI và nguyên nhân nghẽn rõ ràng. | Phân tuyến theo thuộc tính, chặn đầu hàng, đánh đổi cho phép trộn. |
| **Kho 24 món** | FIFO hữu hạn, một ngả xuất, mỗi lượt thực thể thử xuất một món. Hợp đồng dùng đúng dung lượng 24. HUD tồn kho hiển thị cả đường tích lũy và thời gian chờ. | Khác biệt giữa tích trữ và năng lực phục vụ. Đường băng cũng giữ tồn kho. |
| **Lịch nguồn/bến của hợp đồng** | Nguồn thường giữ `sourceGap`. Riêng nguồn xung có thời điểm phát tuyệt đối theo tick, mỗi sự kiện thử giao một lần và ghi `missedRelease` nếu tắc. Bến theo vé nhận tối đa một món tại mỗi tick định trước, ghi vé trống nếu hết tick chưa nhận. | Duty cycle, thiết bị phục vụ theo lịch, so mẫu hình theo thời gian. Màn 7 dùng lịch cố định do tác giả lập. |
| **Công thức hai đầu vào** | `SEAL` dùng hai buffer đã có trong SoA. Cổng hiển thị mức `CORE 0…4`, `SHELL 0…2`. Trừ hai đầu vào nguyên tử khi bắt đầu. | Hệ số sử dụng, tài nguyên giới hạn, lượng dư và ràng buộc đồng thời. |
| **Đồng sản phẩm** | Mở trong Xưởng nghiên cứu sau 12. Ví dụ nguyên bản `2 SHELL → 1 TẤM_VỎ + 1 MẢNH_VỎ`, 80 tick, 60 W. Hai bộ đệm đầu ra riêng sức chứa 2 mỗi loại, xuất chính phía trước, phụ bên phải. Kiểm đủ chỗ cho cả hai trước từng mẻ. | Một đầu ra phụ bị đầy có thể dừng toàn xưởng. Cho phép vẽ luồng, kiểm cân bằng và thử chiến lược thu hồi. |
| **Băng nhanh** | Mở trong Xưởng nghiên cứu sau 12. `speed=10`, `SUB=120`, `GAP=30`. Qua một ô trong 12 tick, 400 món/phút khi đầy, vẫn 4 món/ô. Điểm đổi tốc độ tạo ranh giới đoạn, tính khoảng hở theo băng nhận. Giá 2/ô. | So tốc độ, mật độ và số luồng song song. Cho bài tăng năng lực mép cắt mà vẫn giữ bài 12 có chuẩn 240. |

Nguyên tắc xuyên suốt là **cổng, luồng và phép đo dùng chung ngữ nghĩa**. Đọc hoạt động bằng đồng hồ tại một cạnh như Dyson Sphere Program hoặc Satisfactory, nhưng phép chấm dùng giao dịch đến đúng bến. Mindustry cung cấp đối chứng mã nguồn công khai về mật độ, giới hạn sức chứa và ghép hình băng theo láng giềng. Shapez đời đầu là đối chứng cho việc luyện một phép biến đổi trước khi tăng quy mô. [Dyson Sphere Program, Traffic Monitor](https://store.steampowered.com/news/posts/?enddate=1637247725&feed=steam_community_announcements) · [Coffee Stain, đo thông lượng và kết nối theo chiều đứng](https://store.steampowered.com/news/posts/?appids=526870&enddate=1743757905&feed=steam_community_announcements) · [Anuken, Conveyor.java](https://github.com/Anuken/Mindustry/blob/master/core/src/mindustry/world/blocks/distribution/Conveyor.java) · [tobspr, shapez.io](https://github.com/tobspr-games/shapez.io)

### 1.6. Chấm nhiều trục

Chấm độc lập ba sao. **Qua hợp đồng** mở màn tiếp theo. **Tối ưu** đạt ngưỡng thiết kế của màn. **Hiểu cơ chế** yêu cầu dự đoán trong một biến thể và giải thích dựa trên số đo. Dự đoán lần đầu được lưu để tự đối chiếu. Người chơi dự đoán sai vẫn lấy được sao hiểu cơ chế sau khi sửa mô hình của mình.

| Trục | Tính và hiển thị |
|---|---|
| **Vật tư `C`**, càng thấp càng tốt | Băng thường 1, chia cơ bản 4, chia ưu tiên hoặc lọc 5, kho 4, tay 5/6/8, miệng hầm 10 mỗi đầu, miệng cầu 8 mỗi đầu, cột 3, nguồn điện 12/20, máy do người chơi đặt 12. Công trình khóa xuất hiện trong danh mục của màn và không cộng vào `C`. |
| **Mặt bằng `F`**, càng thấp càng tốt | Số ô bề mặt người chơi chiếm theo hợp bố cục cuối. Cặp vượt chiếm hai ô. Báo thêm số vị trí ngầm, chiều dài không gian và diện tích bao chữ nhật như số liệu chẩn đoán. |
| **Thông lượng**, càng cao càng tốt | Tính đúng bến, đúng mặt hàng và đúng cửa sổ. `n×1200/N`, với `n` là số giao hợp lệ, `N` là số tick. Hợp đồng nhiều bến hiện từng kết quả. Điều kiện qua kiểm từng cửa sổ, chứ không cộng bù giữa các bến. |
| **Thời gian**, càng thấp càng tốt | `T_first` từ tick nguồn đầu tiên theo hợp đồng tới lần giao đầu. `P95` thời gian đầu-cuối theo nhóm xuất phát định trước. Dấu thời gian truyền qua gắp, kho và chia. Mẻ ghép lấy tick xuất phát sớm nhất của nguyên liệu tiêu thụ. Nếu giao xong dưới 95% nhóm đến khi hết hạn theo dõi thì hiện `P95 chưa đạt trong hạn`. Bật truy dấu đầy đủ ở bản chấm, không cần trong mọi bản chơi tự do. |
| **Điện**, nhiều cách đọc | Công suất lắp, W cấp bình quân, J trên mỗi món hợp lệ, tỷ lệ cấp điện thấp nhất của nhóm sản xuất. Trình xếp hạng theo J/món chỉ mở khi hợp đồng đặt phụ tải. |
| **Thời gian rảnh**, càng thấp càng tốt khi so cùng dịch vụ | Mẫu số là toàn bộ machine-tick của thiết bị sản xuất đã lắp trong phạm vi hợp đồng, gồm máy mất điện và máy thừa. Tách `chờ nguyên liệu`, `đầu ra đầy`, `mất điện`, `đang chạy`. Hiện thêm `% công chuẩn` từ lượng công tích lũy để phân biệt chạy chậm với chạy đủ tải. Tay gắp có bảng riêng. |

**Giao thức đo.** `Đo thử` giữ vòng lặp nhanh trên trạng thái hiện tại. `Chấm hợp đồng` tạo lượt chạy lạnh từ bản đồ khóa, cấu hình hợp lệ và bố cục chỉ gồm công trình. Dựng bố cục theo thứ tự ô, ghi phiên bản luật và nguồn. Xóa tồn thử, hàng trên tay, tiến độ mẻ và hội lượt của lượt trước. Chạy khởi động rồi đo các cửa sổ liên tiếp đã định. Mặc định **2 × 60 giây**, mỗi cửa sổ 1200 tick, dùng kết quả cửa sổ thấp nhất để xét chỉ tiêu thông lượng. Màn 7 dùng chu kỳ 480 tick. Chấm riêng bộ đếm tồn đầu/cuối, mất hàng, loại hàng và lần giao trên cùng ranh giới. Đo thử ở ×10 và chấm headless dùng cùng tick.

**Histogram.** Mỗi trục có histogram riêng, bắt đầu từ cohort cùng `levelRevision`, `ruleset`, biến thể và lịch. Giữ điểm tốt nhất trên **từng trục** của mỗi tài khoản, cộng mốc bản bố cục đang xem để người chơi thấy sự đánh đổi của một bản cụ thể. Chỉ mở phân vị công khai từ 30 người có kết quả hợp lệ. Mốc trước đó hiển thị kỷ lục cá nhân và ba lời giải kiểm chứng nếu có. Một thẻ kết quả chỉ chọn hai trục liên quan trực tiếp tới bài. Phần còn lại mở trong So sánh. Đồ thị dẫn tới câu hỏi như “Nếu bỏ kho, giờ giao có nhanh hơn trong mỗi chu kỳ không?”. Các giải tối ưu vượt xa mẫu vẫn được chấp nhận khi qua kiểm luật. [Opus Magnum](https://www.zachtronics.com/opus-magnum/) · [Infinifactory](https://www.zachtronics.com/infinifactory/) · [SpaceChem](https://www.zachtronics.com/spacechem/) · [GDC, Open-Ended Puzzle Design at Zachtronics](https://www.youtube.com/watch?v=U4uH1ynH3Rs) · [GDC, SpaceChem postmortem](https://www.gdcvault.com/play/1018235/Balancing-the-Unbalanceable-An-Approach)

## 2. Màn 4–12

### Quy ước và nhịp học

ASCII dưới đây là **bản đồ thưa có tọa độ**. Ô không liệt kê là ô đất xây được. Các khoảng đều tính cả hai đầu. `#` là vật cản, `~` là nước, `:` là ổ chỉ nhận tay, `S` là nguồn, `T` là bến, `P` là máy ép, `G` là nguồn điện. `>` là hướng Đông, `v` là Nam. Tất cả công trình có trên sơ đồ đều khóa. Giá, danh sách công cụ và phạm vi lệnh xuất hiện trước khi xây. Tọa độ đường giải là đường tham chiếu cho tác giả và QA.

Mỗi bài bắt đầu với **một quyết định có thể kiểm tra trong 10–25 giây thật**. Bàn thử phục vụ câu dự đoán và có thể chạy lại độc lập. Bố cục mở rộng mới là bài chính. Màn 4 cho một ví dụ hoàn chỉnh về hướng gắp. Màn 5 để người chơi hoàn tất phần còn khuyết. Màn 6–12 ưu tiên một lần tự thử trước khi mở gợi ý chỉ đúng biến liên quan. POE thu thập dự đoán và lý do trước khi hiện số đo. Giải thích sau đó yêu cầu đối chiếu dự đoán với một dấu hiệu trên dây chuyền. Biến thể chuyển giao đổi ít nhất một điều kiện có ý nghĩa. Cửa sổ học 25 phút theo `4–6`, `7–9` và `10–12` là ba lựa chọn, với đường vào thẳng biến thể sâu cho người đã nắm căn bản. Đây là thiết kế dựa trên nghiên cứu, cần đánh giá bằng người học thực tế. [Sweller và Cooper, worked examples](https://doi.org/10.1207/s1532690xci0201_3) · [Renkl và Atkinson, fading](https://doi.org/10.1023/B:TRUC.0000021815.74806.f6) · [Sinha và Kapur, productive failure](https://doi.org/10.3102/00346543211019105) · [Kearney, predict–observe–explain](https://opus.lib.uts.edu.au/handle/10453/5052) · [Barnett và Ceci, transfer](https://doi.org/10.1037/0033-2909.128.4.612)

Cách triển khai tutorial học từ ba quyết định của Wube. FFF #327/#342 ghi lại việc xem lại phạm vi và mục đích của tutorial mở đầu. FFF #361 dùng các tình huống mô phỏng thật cho Tips & Tricks. Factoriopedia của 2.0 đưa kiến thức tới đồ vật cụ thể khi cần. Ở đây, bàn thử nằm cạnh bãi xây, có thể gọi lại từ cổng hoặc máy đang chọn. Chín màn lấy một tương tác có thể nhìn thấy làm trọng tâm, theo cách Traynor mô tả việc tìm và cô lập tương tác trong hệ luật. [FFF #327](https://www.factorio.com/blog/post/fff-327) · [FFF #342](https://www.factorio.com/blog/post/fff-342) · [FFF #361](https://www.factorio.com/blog/post/fff-361) · [FFF #397, Factoriopedia](https://www.factorio.com/blog/post/fff-397) · [GDC, System-Centric Puzzle Design](https://www.gdcvault.com/play/1034415/System-Centric-Puzzle-Design-in)

### 4. Nhịp Qua Khe · Bến Bình Lưu

**Lớp 6–7.** Công cụ băng, bộ chia thường, tay thường. Tối đa ba tay. Khởi động 90 giây. **Ý chính** là thiết bị chuyển giao có công suất riêng. Ý phụ gồm cộng công suất song song, hướng gắp và chờ đích.

```text
24 × 17                    Tọa độ x, y
S> (1,8)     x=9            T (22,8)
             # y=0..16, trừ các ổ :
             : (9,4)
             : (9,8)
             : (9,12)
                          # x=13..15 ở y=6 và y=10
```

Nguồn 120 kiện/phút, bến chỉ nhận kiện. Ba ổ ở ba cao trình **trên bản đồ phẳng** theo trục `y`, có khoảng bốn ô để quay băng và bãi hai bên rộng 9 và 14 ô. Có thể chia từ sớm, lấy dọc một tuyến chung hoặc dùng cả ba ổ. Ổ chỉ có tay, nên băng vòng quanh mép tường không tạo đường thứ tư.

**Dự đoán.** Với một tay thường, nguồn luôn cấp đủ, bến thoáng, giao **60 / 120 / 240** kiện/phút? Đáp án **60**. Cứ 20 tick lấy được một lần, `1200/20=60`. Bật tay thứ hai, có đủ đường cấp, trần của cặp lên 120. Bảng đo hiện một đồng hồ trước tay và một đồng hồ trên bến.

| Lời giải | Đánh đổi và điều nhận ra |
|---|---|
| Chia hai ngả tới hai ổ | Đặt chia quanh `(4,8)`, đưa mỗi ngả đến một ổ. Hai tay có thể chạy đủ nhịp. Tốn đường cấp riêng, dễ quan sát vì mỗi nhánh mang khoảng 60/phút. |
| Một tuyến cấp dọc `x=8` | Cho băng chạy qua hai điểm lấy kế tiếp, tay đầu lấy tối đa 60, tay sau lấy phần đi tiếp. Ít thiết bị chia, thời gian tới tay sau dài hơn. Lấy bên cạnh băng tạo ưu tiên do vị trí. |
| Ba ngả đều tới ba ổ | Mỗi tay nhận 40/phút trong cân bằng. Dư một phần công suất, nhiều vật tư và thêm ô. Nếu một nhánh đứng, hai nhánh còn lại vẫn có tổng trần 120 sau khi áp lực ngược tới bộ chia. |

**Sao.** Qua khi bến `≥110/phút` trong cả hai phút đo. Tối ưu khi `≥118/phút` với tối đa hai tay. Sao hiểu khi dự đoán và đo được trần 120 với nguồn biến thể 150/phút, rồi chỉ ra chỗ 30/phút dư bị giữ. **Chuyển giao:** một tuyến đóng gói đến 75/phút, một cửa đưa được 50/phút. Cần mấy cửa và điều kiện nào ở đường gom để đạt 75?

**Chống lách và giữ nhịp.** Màn khóa nền, loại nguồn, hướng tường và mọi ổ. Kho, hầm, cầu và tay dài chưa cấp. Đếm giao tại bến sau hai cửa sổ, không đếm món vừa qua tay. Bàn thử làm nổi bật đúng một thao tác xoay, sau đó trả camera về bãi để người chơi tự chọn ổ.

**Biến thể sâu · điều độ và fairness.** Cấp nguồn 150/phút, chọn ba tay. Đạt `≥148/phút`; trong cấu hình chia ba cân bằng, chênh lớn nhất giữa ba bộ đếm tay `≤1` trên cửa sổ 60 giây khi cả ba nhánh thoáng. Dùng nhật ký tick để giải thích chênh lệch so với gắp nối tiếp.

### 5. Màu Đi, Màu Ở · Bến Bình Lưu

**Lớp 6–8.** Thêm tay lọc. Công cụ băng, chia thường, tay thường/lọc, tối đa bốn tay lọc. Khởi động 90 giây. **Ý chính** là lọc một dòng trộn cần cả đường lấy lẫn đường đi tiếp. Ý phụ gồm chặn đầu FIFO, đọc bộ đếm theo loại và vị trí lấy.

```text
26 × 17
 y=4                                  T_A KIỆN (23,4)
 y=5  S_C> (1,5) ---> (4,5)
                      |  băng khóa đi xuống
 y=8                 (4,8)=====>(7,8)   bãi tách hàng
                      |  băng khóa đi lên
 y=11 S_S> (1,11) --> (4,11)
 y=12                                 T_B CÁT (23,12)
 # x=14..16,y=1..2 và x=14..16,y=14..15
```

Hai nguồn 30 món/phút mỗi loại. Tuyến khóa `x=4..7,y=8` buộc cả hai loại xuất hiện tại cùng cửa vào bãi. Từ `x=8..22` có đủ chỗ cho hai điểm lấy cách nhau, hai dây chuyền con, hoặc một tuyến chính có nhánh tách.

**Dự đoán.** Dòng trộn tổng 60/phút. Tay đặt lọc cát ở cạnh băng, kiện có lối đi thẳng và cả hai cửa thoáng. Bến cát nhận **0 / 30 / 60**? Đáp án **30**. Cát đến 30/phút, tay có trần 60 và băng có trần 240. Trên bàn thử đo hai loại tại cửa vào rồi xem chính món kiện đi qua ô lấy.

| Lời giải | Đánh đổi và điều nhận ra |
|---|---|
| Một tay tách cát, kiện đi thẳng | Tay tại `(9,9)` hướng Nam lấy từ `(9,8)` và thả tại `(9,10)`. Ít tay nhất, đường kiện nhanh nhất. Lọc là thao tác lấy, tuyến chính vẫn hoạt động. |
| Hai điểm lấy đối diện | Tay kiện tại `(8,7)` hướng Bắc, tay cát tại `(11,9)` hướng Nam. Hai nhánh ra dễ quan sát và có thống kê riêng. Tốn thêm vật tư, cho thấy mỗi loại có thể mang năng lực phục vụ riêng. |
| Hai mô-đun phân loại | Chia sau tuyến khóa, mỗi mô-đun có tay lọc cát và đường kiện đi tiếp. Gộp lại theo loại hoặc giao từ hai cạnh bến. Tốn mặt bằng. Có thể kiểm một mô-đun trước, rồi lặp bố cục khi mở rộng. Quan sát bộ chia có thể đưa hai loại theo pha rất không đều giữa các mô-đun. |

**Sao.** Qua với `A≥29` kiện/phút và `B≥29` cát/phút. Tối ưu với hai bến `≥30/phút` và tối đa một tay lọc. Sao hiểu khi biến thể đổi cát lên 40/phút, dự đoán rồi đo `B≥39`, `A≥29` và chỉ ra đường đi của kiện qua ô lấy. **Chuyển giao:** một kho FIFO chứa kiện ở đầu, cát ở sau. Chỉ lắp tay lọc cát vào mặt xuất. Khi nào cát ra được? Nêu một thay đổi ở đường đi để xử lý cả hai loại.

**Chống lách và giữ nhịp.** Bến chỉ đếm loại được giao, khu nguồn khóa, không tính hàng giữ trong kho hoặc rẽ khỏi tuyến. Tạo cảnh thử tắc bằng một đầu bến đang đóng trong bàn thử. Người chơi thấy nút thắt lan ngược, sau đó tự chọn điểm tách an toàn.

**Biến thể sâu · logic Boolean và kiểm chứng.** Mở bốn ca replay `match × destinationReady`, có `itemPresent=true`. Ghi điều kiện lấy, điều kiện giao và trạng thái giữ tay. Đạt 4/4 dự đoán đúng, bảo toàn món qua cả bốn ca. Ca khớp loại nhưng đích đầy phải chuyển sang giữ, ca không khớp phải để món đi qua tuyến chính.

### 6. Phần Nước Giữ Lại · Bến Bình Lưu

**Lớp 7–9.** Thêm chế độ ưu tiên ngả ra. Ô `P` là máy ép 15 lõi/phút được cấp sẵn điện. Công cụ băng, chia, tay và kho. Khởi động 120 giây. **Ý chính** là cấp cho nhu cầu ưu tiên rồi dùng phần dư. Ý phụ gồm độ trễ lấp nhánh, round-robin và năng lực tiêu thụ hữu ích.

```text
24 × 15
 y=2..3                # x=12..15
 y=4                                   T_A LÕI (22,4)
 y=6  S> CÁT (1,6)     P> (11,6)
 y=8        bãi cấp phía Nam
 y=10                                  T_B CÁT (22,10)
 y=12..13              # x=12..15
```

Nguồn 42 cát/phút. Xưởng ở khoảng giữa bản đồ, có thể cấp từ Tây, Bắc hoặc Nam. Hai bến khác hàng và khác hàng ngang. Có một bãi riêng để đưa cát đi vòng qua máy.

**Dự đoán.** Đặt chia áp sát máy, ngả thẳng ưu tiên máy, một ngả khác tới bến cát. Sau khi ổn định, cặp lõi/cát là **14/28 · 15/27 · 21/21**? Đáp án **15/27**. Kho vào máy có sức chứa 2 cát. Sau khi kho này lấp, bình quân máy nhả chỗ 15 lần/phút, còn 27 cát/phút sang nhánh phụ. Lúc vừa chạy, nhánh cát có thể thấp hơn do kho đang lấp.

| Lời giải | Đánh đổi và điều nhận ra |
|---|---|
| Chia ưu tiên ngay trước máy | Bộ chia tại `(10,6)` hướng Đông, ngả thẳng vào `P`, ngả Nam sang `T_B`. Máy đạt 15. Nhánh ưu tiên ngắn giúp phần dư ổn định sớm. |
| Tay lấy cát từ tuyến chính | Tuyến cát ngang qua `(11,8)`, tay tại `(11,7)` hướng Bắc vào máy. Cát còn lại đi tiếp. Tay giữ được một món rất hữu ích để thấy ưu tiên xuất phát ở điểm lấy. Độ trễ và pha có thể khác cách chia. |
| Chia đều ba ngả | Một ngả tới máy, hai ngả tới bến cát. Cho `14/28` khi đủ chỗ. Có thể giảm chờ ở nhánh cát, đánh đổi một lõi/phút với nhiều ô đường hơn. Hai đường cát vào hai phía bến hoặc gộp về một tuyến. |

**Sao.** Qua khi `A≥14` và `B≥26` mỗi phút. Tối ưu khi `A≥15`, `B≥27` và dùng tối đa một thiết bị phân phối chủ động trong thiết kế, tính tay hoặc bộ chia. Sao hiểu khi đổi nguồn còn 24/phút, dự đoán `15/9` trên bàn ưu tiên và giải thích vì sao tỷ lệ thay đổi. **Chuyển giao:** nếu thay nhánh ưu tiên bằng hai máy tiêu thụ tổng 30/phút trong khi nguồn chỉ có 24, phần dư về bến là bao nhiêu, và thay cỡ kho ảnh hưởng phần nào của quá trình?

**Chống lách và giữ nhịp.** Bến cát và bến lõi khóa loại. Nguồn và máy khóa thông số. Chia đều qua bài là thiết kế hợp lệ. Vệt hai màu trong biểu đồ cho thấy ưu tiên và chia đều làm ổn định theo hai cách.

**Biến thể sâu · Theory of Constraints.** Ba ca nguồn 24, 42, 60/phút. Người chơi đề xuất thay **một** trong ba thứ: công suất ép, số ngả cấp hoặc kích cỡ kho. Ở ca 60, mở thêm một máy ép, đạt `≥29` lõi/phút và `≥29` cát dư/phút. Dùng hai biểu đồ để dự báo vị trí ràng buộc chuyển tới sau thay đổi.

### 7. Mẻ Hàng Đêm · Bến Bình Lưu

**Lớp 7–10.** Ôn kho, chia và áp lực ngược. Điểm mới duy nhất là hợp đồng có nhịp. Công cụ băng, kho, chia thường. **Ý chính** là tồn kho cần bao nhiêu phụ thuộc vào chênh lũy kế giữa phát và nhận. Ý phụ gồm cùng trung bình khác dịch vụ, chỗ chứa trên băng và vé nhận bị bỏ lỡ.

```text
24 × 15
 y=3     # x=3..6                       # x=18..21
 y=4..5               hành lang Bắc
 y=6              S> (10,6) .. .. T (13,6)
 y=7..8               hành lang Nam
 y=11    # x=3..6                       # x=18..21
```

Mỗi chu kỳ 480 tick, nguồn phát vào tick pha `1, 11, …, 231`, tức 24 kiện trong 12 giây, rồi nghỉ 12 giây. Bến có một vé mỗi 20 tick, ở pha `5,25,…,465`. Nguồn và bến nằm gần nhau để người chơi thấy rõ đường thẳng quá ngắn. Bãi rộng hai bên và trên/dưới cho vòng băng hoặc hai hàng chờ.

**Dự đoán.** Trên bàn thử kho sát nguồn và bến, bỏ qua chiều dài băng. Tồn kho ở giữa chu kỳ là **8 / 12 / 24**? Đáp án **12**. Trong 240 tick đầu có 24 kiện đến và 12 vé nhận được phục vụ. Trong 240 tick sau thêm 12 vé và không có kiện mới. Trong bãi chính phải cộng tồn đang di chuyển trên băng.

| Lời giải | Bố cục và đánh đổi |
|---|---|
| Kho gọn | `(11,6)` là kho hướng Đông, `(12,6)` là băng. `C=5`, `F=2`. Đệm giữ chỗ tập trung, đọc tồn dễ. |
| Tích trên băng | Đi `11,6 → 11,5 → 12,5 → 13,5 → T`. Bốn ô cho 16 vị trí nén danh định. `C=4`, `F=4`. Rẻ vật tư, hàng nằm trên đường và lấp lâu hơn. |
| Hai hàng chờ | Chia tại `(11,6)`. Hai tuyến qua `y=4` và `y=8`, vào bến từ Bắc/Nam. `C=14`, `F=11`. Quan sát hai nhịp và lựa chọn phục vụ tại bến. Tốn vật tư, đổi được cấu trúc bảo trì và giới hạn độ đầy từng tuyến. |

Phép thử trong bộ nhớ dùng lõi băng/kho hiện tại và ghép riêng lịch phát/nhận. Sau khởi động, cả ba mẫu giao **24/chu kỳ**, mất phát 0. Tồn đỉnh lần lượt **13, 16, 17**. Hai ô băng thẳng mẫu giao **19/chu kỳ** và bỏ lỡ **5 lần phát**. Các mẫu này cho điểm đối chiếu khi tích hợp `sleep/wake` cho lịch.

**Sao.** Khởi động 2 chu kỳ, đo 5 chu kỳ. Qua nếu mỗi chu kỳ giao `≥23/24`, `missedRelease=0`. Tối ưu nếu mỗi chu kỳ `24/24`, `F≤4`. Sao hiểu khi dự đoán một lịch mới phát 18 món trong 6 giây, bến nhận 6 món trong 6 giây đầu. Đáp án đệm lý tưởng cần 12 chỗ trước khi xét thời gian đi. **Chuyển giao:** cùng 24 kiện/chu kỳ, gộp cả 24 món vào thời gian ngắn hơn mà vẫn giữ lịch bến. Đường tích lũy nào đổi, và cần kiểm gì trước khi chọn kho?

**Chống lách và giữ nhịp.** Bắt đầu rỗng. Đo đủ cả năm chu kỳ có pha khóa. Đếm riêng phát thất bại và vé trống. Mỗi chu kỳ hiện biểu đồ bậc thang có thể kéo xem từng mốc; người chơi có thể bỏ qua chờ bằng chạy nhanh.

**Biến thể sâu · M/D/1 và Little.** Dùng bàn độc lập với bộ phục vụ luôn nhận việc khi rảnh, phục vụ đúng 20 tick, hàng đợi ghi thời điểm đến/bắt đầu phục vụ. Dòng đến giả Poisson được lượng tử hóa vào tick bằng seed cố định, kỳ vọng 36/phút. Mô hình liên tục có `ρ=0,6`, `Wq=0,75 s`, `Lq=0,45`. Chạy 8 seed, mỗi seed khởi động 5 phút và đo 30 phút mô phỏng. Đạt khi sai số `|Lq−λWq|≤0,05` món trên dữ liệu với cùng ranh giới và giải thích độ lệch của `Wq` so với 0,75 s bằng lượng tử hóa, mẫu hữu hạn hoặc cắt đuôi. Khi so mô hình M/D/1, ghi rõ tỷ lệ tràn hàng đợi và dùng ca không tràn cho so sánh chính. [Little, chứng minh \(L=\lambda W\)](https://pubsonline.informs.org/doi/10.1287/opre.9.3.383)

### 8. Qua Vai Đá · Eo Bậc Đá

**Lớp 6–9.** Thêm công cụ Đoạn vượt với hai profile địa hình. Ôn hướng, tốc độ và đường vòng. Khởi động 90 giây. **Ý chính** là địa hình đổi đường đi và tồn kho trên đường, trong khi một luồng cơ bản giữ công suất. Ý phụ gồm tầm giữa tâm, mặt cắt và thời gian tới bến.

```text
28 × 15      x=0..11             x=12..15               x=16..27
 y=0..3     bờ H1               ~~~~                   bờ H1
 y=4..10    bờ H1               #### H2, đào được      bờ H1
 y=7          S> (2,7)         miệng 11→16              T (25,7)
 y=11..14   bờ H1               H0 xây được             bờ H1
 y=12                          dốc ở cạnh 11|12 và 15|16
```

Nguồn 180 kiện/phút. Vùng đá và vịnh tạo ba hành lang khác nhau về kỹ thuật. Bãi hai bờ có đủ biên để vào cầu theo `y=3`, vào hầm theo `y=7` hoặc xuống dốc theo `y=12`. Ngoài hai cạnh dốc ở hàng 12, các cạnh chênh cao độ của băng mặt đất bị khóa.

**Dự đoán.** Cặp từ `(11,7)` đến `(16,7)`, băng thoáng, nguồn 180. Thời gian qua cặp và thông lượng cuối là **5 s/180 · 6 s/180 · 6 s/240**? Đáp án **6 s/180**. Cặp dài sáu ô logic, 20 lần tiến mỗi ô. `min(180,240)=180`. Dùng một món truy dấu và đồng hồ từ biên vào tới biên ra.

| Lời giải | Đánh đổi và điều nhận ra |
|---|---|
| Hầm thẳng qua vai đá | Tuyến dài 22 ô logic, gồm 16 băng thường và hai miệng thay sáu vị trí. `C=36`, `F=18`. Đến sớm nhất, ít bề mặt, cần nền đào được. |
| Cầu qua vịnh hàng 3 | Quãng logic 30 ô, `C=40`, `F=26`. Hàng trên cầu vẫn nhìn được. Dùng được khi đá đặc bị cấm khoan, đổi lại tốn miệng và nhiều đường dẫn. |
| Đường dốc hàng 12 | Quãng logic 32 ô, `C=32`, `F=32`. Rẻ vật tư, dễ sửa trực tiếp, thêm thời gian và tồn trên đường. |

**Sao.** Qua với `≥179/phút`. Tối ưu nếu `T_first≤24 s` **hoặc** `C≤32`. Sao hiểu khi biến thể đánh dấu dải đá `noBore`, dự đoán công suất giữ 180 trên tuyến cầu hoặc dốc và giải thích chênh thời gian hành trình. **Chuyển giao:** nếu bến xa hơn sáu ô qua một vạt nước rộng, cần đổi vị trí mố, thêm chỗ neo, hay tăng tốc băng? Giải thích tiêu chí để lựa chọn.

**Chống lách và giữ nhịp.** Mặt cắt và footprint được lõi xác nhận nguyên tử. Xem cổng và địa hình để phát hiện một cửa không hợp lệ trước khi mua. Hầm hoặc cầu thay đổi chiều dài tuyến, không dịch món sang đầu kia ngay lập tức. Bố cục mở màn nhìn thấy cả ba hành lang, camera mời phóng gần một đầu nối để học mà không che đường vòng.

**Biến thể sâu · đường đi và Pareto.** Xuất ít nhất hai bố cục chứng minh đổi chác `C/T_first/F`. Đạt cả hai chứng chỉ `C≤32` và `T_first≤24 s` ở hai lượt riêng, hoặc tìm một thiết kế đạt cả hai. Trình bày đồ thị cạnh và điều kiện để Dijkstra theo chi phí cho kết quả khác Dijkstra theo độ dài.

### 9. Đường Dây Qua Mù · Eo Bậc Đá

**Lớp 7–10.** Thêm cột điện, chỉ có một nguồn 80 W cố định. Khởi động 90 giây. **Ý chính** là vùng phủ cục bộ cần nối tới nguồn. Ý phụ gồm bán kính, thành phần liên thông và dự phòng.

```text
27 × 15     x=0..9 H0        x=10..12                 x=13..26 H1
 y=0..2                      đất H0                    bờ cao
 y=3..9                      ~~~
 y=3                                                    S_v (18,3) CÁT
 y=6        G (2,6)                                    P> (18,6) → T (24,6)
 y=10..14                    đất H0
```

Nguồn cát 30/phút. Cát có thể vào máy trực tiếp từ băng ở `(18,4)` và `(18,5)`. Phía Bắc, phía Nam và khoảng nước ngang đều có đất trước/sau để đặt cột. Đường hàng được đặt trên bờ cao, người học có thể thao tác điện mà vẫn thấy ngay máy hoạt động.

**Dự đoán.** Cột gần máy phủ máy, mạng của cột đó chưa nối tới bờ có trạm 80 W. Bến nhận **0 / 10 / 15** lõi/phút? Đáp án **0**. Tải của thành phần là 60 W, nguồn thành phần là 0. Sau khi nối thành phần, `min(80,60)/60=1`, một mẻ 4 giây và đạt 15/phút.

| Lời giải | Tọa độ tham chiếu và đánh đổi |
|---|---|
| Dây thẳng qua nước | `(4,6),(9,6),(15,6),(17,6)`. Chiều dài dây lớn nhất 6, cột cuối cùng cao độ với máy. Bốn cột, chiếm ít ô, có điểm hỏng đơn. |
| Tuyến qua vai Bắc | `(3,5),(6,2),(12,2),(16,4),(17,5)`. Năm cột, phần lớn nằm dọc rìa bãi, giải phóng các ô ngang gần tuyến vận tải. |
| Hai nhánh dự phòng | Tuyến thẳng và tuyến Nam `(3,7),(6,10),(12,10),(16,8),(18,7)`. Có hai cột phủ ở mỗi đầu và hai lối. Tốn chín cột, chịu được mất một cột ở một nhánh. |

**Sao.** Qua với `≥15/phút`. Tối ưu nếu dùng `≤4` cột **hoặc** vượt ca kiểm mất bất kỳ một cột. Sao hiểu khi xác định đúng một liên kết đứt trên bàn thử từ dấu `0/60 W`, nối lại và thấy một mẻ dở tiếp tục. **Chuyển giao:** hai nhóm đèn cùng nằm trong vùng của hai cột khác nhau, nhưng một nhóm tắt. Dùng thông tin nào để phân biệt cột lỗi với tải quá cao?

**Chống lách và giữ nhịp.** Chỉ một nguồn có sẵn. Băng không dẫn điện. Lớp phủ được tính theo tọa độ, cao độ, tập cột và revision của lõi. Bật Quan sát điện chỉ nhấn mạng đang chọn; ẩn cáp trang trí để đường vật liệu và đường điện dễ phân biệt.

**Biến thể sâu · liên thông và điểm khớp.** Nêu các điểm khớp của lời giải, sau đó sửa thành bố cục có `≥15/phút` ở tất cả replay cold-start xóa đúng một cột do người chơi đặt. Máy và nguồn bị khóa. Mục tiêu phụ là tối thiểu số cột qua đủ các ca.

### 10. Chia Một Luồng Gió · Eo Bậc Đá

**Lớp 8–THPT.** Mở hai loại nguồn điện và brownout. Khởi động 120 giây. **Ý chính** là thiếu nguồn làm chậm tỷ lệ thuận trong một mạng. Ý phụ gồm phân mạng, phụ tải đặt chỗ và chi phí dự trữ.

```text
28 × 17   toàn bãi cùng cao độ
 y=4   S_1> (3,4)  CÁT      P_1> (13,4)
 y=7..9             # x=8..10
 y=8   G80 (3,8)                              T LÕI (25,8)
 y=6..10                             # x=19..21
 y=12  S_2> (3,12) CÁT      P_2> (13,12)
```

Mỗi nguồn cát 30/phút. Mỗi máy có sức sản xuất 15/phút ở 60 W. Đưa hai đường ra dọc `y=4` và `y=12` rồi vào bến từ Bắc/Nam, để bãi giữa trống cho mạng chung hoặc hai mạng cục bộ.

**Dự đoán.** Hai máy đều nối một nguồn 80 W, đủ quặng, đích thoáng. Tổng ra **15 / 20 / 30** lõi/phút? Đáp án **20**. `80/120=2/3`, mỗi máy cần 120 tick/mẻ thay vì 80. Đồng hồ chỉ 10/phút trên từng đầu ra.

| Lời giải | Đánh đổi và điều nhận ra |
|---|---|
| Một mạng, thêm 40 W | Ví dụ cột `(4,8),(7,5),(12,5),(13,7),(13,11)`, guồng tại `(14,7)`. Tổng cấp 120 W, đủ cho 30/phút. Dùng hết công suất lắp nguồn. |
| Hai mạng, 80 W và 40 W | Giữ mạng trên qua `(4,8),(7,5),(12,5)`. Mạng dưới dùng cột `(13,13)` và guồng `(13,14)`. Ra `15+10=25`. Mạng cục bộ dùng ít cột, còn công suất dư mắc tại mạng trên. |
| Hai mạng, 80 W và 80 W | Đặt trạm 80 W thay guồng ở mạng dưới. Đạt 30/phút và có 20 W dự trữ ở mỗi mạng. Giá nguồn cao hơn, ít phụ thuộc một mạng chung. |

**Sao.** Qua với `≥25/phút`. Tối ưu khi đạt 30/phút, công suất mới lắp `≤40 W`. Sao hiểu khi đổi bàn thử thành hai mạng 80/60 và 40/60, dự đoán `25`, nối mạng và giải thích số `30`. **Chuyển giao:** xưởng A dư 20 W, xưởng B thiếu 20 W. Cần xác nhận những điều kiện nào trước khi đầu tư nguồn mới?

**Chống lách và giữ nhịp.** Khóa hai máy, không đổi công thức hoặc tắt tải trong lượt chấm chính. Điện, số máy và đầu ra lấy từ cùng lượt replay. Trace thể hiện công suất dự trữ và tỷ lệ cấp thay đổi cạnh nhau. Cùng một tốc độ ra có thể đến từ nhiều sơ đồ điện.

**Biến thể sâu · điều khiển dưới lịch nguồn.** Lịch đổi công suất nguồn 80→40→80 W, mỗi pha 60 giây. Cho đặt đúng một guồng 40 W và chọn mạng. Với hai máy chung mạng, ca giảm gió cấp `80/120`, cho **20/phút**. Mục tiêu `≥19` ở phút giảm và phục hồi `≥29/phút` sau đoạn ổn định 30 giây. Đo riêng lượng vật liệu đệm cần để giao theo hạn bến trong đoạn giảm. So cấu hình chung và cấu hình xưởng tách mạng, có thể dùng bảng lịch trước khi chạy.

### 11. Màng Hai Dòng · Eo Bậc Đá

**Lớp 8–THPT, bài sâu đại học.** Thêm công thức hai nguyên liệu. Công cụ băng, chia, tay lọc, đoạn vượt, cột, `SEAL`. Tối đa hai máy. Khởi động 120 giây. **Ý chính** là giới hạn của công thức phụ thuộc lượng cấp chia cho hệ số. Ý phụ gồm đồng thời đủ nguyên liệu, tắc khi trộn và công suất máy.

```text
32 × 16   bãi chính H1
 y=4   S_K> (2,4) LÕI             bãi Bắc
 y=6..8            # x=8..10    G80 (14,7)               T MÀNG (29,7)
 y=10  S_V> (2,10) VỎ             bãi Nam
 y=12..14                              # x=23..25
```

Nguồn 30 lõi/phút và 12 vỏ/phút. Khu `x=16..27` cho một máy giữa hoặc hai máy cách nhau sáu hàng. Các lối qua trên và dưới dải đá cho đường riêng. Có thể gom sớm rồi lọc muộn nếu bãi muốn dành chỗ cho mẫu khác.

**Dự đoán.** Một máy có đầy điện, công thức `2 lõi + 1 vỏ → 1 màng` trong 60 tick. Giao **12 / 15 / 20** màng/phút? Đáp án **12**. Các giới hạn lần lượt là `30/2=15`, `12/1=12`, `1200/60=20`. Dây chuyền dùng 24 lõi và 12 vỏ/phút. Phần năng lực cấp lõi dư làm kho hoặc băng lõi lấp dần rồi nguồn chịu áp lực ngược.

| Lời giải | Đánh đổi và điều nhận ra |
|---|---|
| Hai tuyến riêng, một máy | Máy tại `(20,7)` hướng Đông, cấp lõi và vỏ từ hai mặt. Cột `(15,8),(19,8)` đủ nối và phủ. Ít thiết bị, hai nguyên liệu nhìn rất rõ. |
| Tuyến trộn, tách hai cửa gần máy | Dòng vỏ được lấy bằng tay lọc, lõi đi tiếp. Cần một tuyến nhận lõi có chỗ xả hoặc giải tỏa áp lực ngược để vỏ luôn qua được điểm lấy. Thiết kế tham chiếu có đường lõi dư đi tiếp vào một kho **tùy chọn chỉ ở đo thử**, vì kho sẽ đầy. Để qua hợp đồng lâu dài, dùng tuyến hoàn lưu **có đường ra cho phần dư trong biến thể có bến lõi**, hoặc dùng hai **lượt cấp có van chặn nguồn theo buffer** trong biến thể sâu. Trong hợp đồng chính, nghiệm trộn bền vững là **trộn sau khi đã định nhịp lõi**, mô tả ngay dưới bảng. |
| Hai máy nhỏ, chia hai đầu vào | Ví dụ máy `(19,4)` và `(19,10)`, cột `(15,7),(18,5),(18,9)`. Mỗi đường lõi cấp tối đa 15 và mỗi đường vỏ 6. Mỗi máy chạy ở 2/3 điện, năng lực `13⅓/phút` vẫn lớn hơn 6. Đạt tổng 12, tốn điện và đặt thêm máy, có thể mở rộng khi nhu cầu đổi. |

**Cấu hình trộn bền vững cho hợp đồng chính.** Tách lõi ở nguồn bằng hai ngả round-robin hoặc lấy một phần tại tuyến riêng, nhưng **chỉ trộn đoạn đủ ngắn có kiểm soát đầu ra**. Một nghiệm cụ thể dùng bộ chia thường ngay trước miệng trộn, một ngả sang tuyến lõi riêng đến mặt sau của máy, ngả còn lại đi vào tuyến xen với vỏ. Tay lọc lấy vỏ bên cạnh trước điểm giao lõi ở cuối, phần lõi từ tuyến trộn cũng đưa vào máy từ mặt bên. Khi kho lõi của máy đầy, ngả lõi riêng và cuối tuyến trộn có thể cùng nghẽn. Để nghiệm này có đảm bảo cho mọi pha và từ trạng thái rỗng, **bãi chính đặt thêm bến phụ thu hồi lõi** khóa loại tại `(29,11)`, nối tuyến trộn đi tiếp tới bến phụ sau ô lấy vỏ. Nghiệm dùng một bộ chia ba ngả trước khi trộn với hai ngả cấp lõi trực tiếp và một ngả đưa lõi lên tuyến trộn. Bến phụ cần nhận **phần lõi dư**, trong khi các máy cần đủ 24 lõi/phút, nên cấu hình có thể kiểm chứng là **ngả ưu tiên** cấp thẳng vào đầu vào lõi của máy, **ngả dư** tới tuyến trộn với vỏ, tay lọc đưa vỏ vào máy và phần lõi dư đi tới bến phụ. Ở ổn định, 24 lõi đi máy, 6 lõi dư đi tuyến trộn và 12 vỏ được gắp. Hai lời giải còn lại có thể dẫn lõi dư về bến phụ hoặc để nguồn tự giảm vì hợp đồng chính chỉ yêu cầu bến màng. Bản đồ dữ liệu chính thêm dòng `y=11 T_phụ LÕI (29,11)`.

**Sao.** Qua với `≥12 màng/phút` mỗi cửa sổ. Tối ưu đạt đủ 12 với tổng tải lắp `≤60 W`. Sao hiểu khi biến thể đổi nguồn thành 22 lõi và 18 vỏ/phút, dự đoán rồi đo **11 màng/phút**, chỉ ra kho nào dễ đầy. **Chuyển giao:** một trạm dùng 3 lõi và 2 vỏ mỗi mẻ. Với nguồn 30 lõi, 12 vỏ/phút, đầu vào nào giới hạn và thêm nguồn kia giúp được bao nhiêu?

**Chống lách và giữ nhịp.** Bến chính chỉ nhận `MEMBRANE`. Bến thu hồi đếm riêng `CORE`, không cộng vào hợp đồng màng hay hiệu suất năng lượng. `SEAL` trừ hai buffer cùng lúc. Để phát hiện giải pháp trộn bị nghẽn muộn, đọc số giao và chặn theo loại trên hai cửa sổ, trong đó bến thu hồi luôn thoáng. UI cho người chơi nhìn mẻ mẫu với hai mức kho trước khi mở đồ thị toàn xưởng.

**Biến thể sâu · LP và thiết bị nguyên.** Nâng nguồn thành 54 lõi và 24 vỏ/phút. Cho chọn công suất điện chung 80 W hoặc 120 W. Ràng buộc `2x≤54`, `x≤24`, `x≤20n·s/Q` với `n∈{1,2}`. Với hai máy trên 80 W, giới hạn máy là `26⅔`, nên đạt **24/phút** nếu chia đủ hai nguyên liệu. Nộp một bố cục 80 W đạt `≥24/phút` và giải thích vì sao việc nâng 120 W giữ nguyên trần ở ca này. Bản nghiên cứu đổi tỷ lệ nguồn qua nhiều seed pha để soi chênh giữa cận LP và phân phối rời rạc.

### 12. Ba Lối Ra Biển · Eo Bậc Đá

**THCS–đại học, có nhánh nghiên cứu.** Ôn đoạn vượt, gộp, chia, tích tụ và nguồn. Công cụ băng cơ bản, chia, tay, hầm và cầu. Khởi động 120 giây. **Ý chính** là một lát cắt giới hạn cả mạng. Ý phụ gồm hai đường thật sự độc lập, chi phí với mặt bằng, và dự phòng khi một hành lang đóng.

```text
40 × 20     Bờ Tây H1 x=0..15   Dải x=16..21             Bờ Đông H1 x=22..39
 y=3                            ......  N: nền nổi
 y=4  S_1> (2,4) KIỆN
 y=10                           .~~~~.  M: cầu           T (37,10)
 y=15 S_2> (2,15) KIỆN
 y=16                           .####.  S: hầm
 mọi y khác                     ~~~~~~
```

Mỗi nguồn 180 kiện/phút. Cả dải mặc định rộng sáu ô nước. Từ bờ `x=15` đến bờ `x=22` là 7 ô giữa tâm, quá tầm. Chỉ ba hàng được chỉ ra có hành lang xuyên dải. Hàng 3 cho băng mặt đất, hàng 10 có hai mố cầu, hàng 16 có nền đặc giữa hai miệng. Để giữ đúng đồ thị lát cắt, hành lang xếp hạng khai báo mask vượt ngang tại các hàng 10 và 16, còn hàng 3 dành cho luồng mặt đất. Ba cửa tiếp cận Bắc, Tây và Nam của bến về cùng hợp đồng. Bãi mỗi bên rộng đủ để chia, nhập và đổi bến tiếp cận.

**Dự đoán.** Hai nguồn gộp trước rồi đi qua đúng một luồng. Cửa thoáng. Bến nhận **180 / 240 / 360**? Đáp án **240**, từ `min(180+180,240)`. Mở hai luồng thật sự độc lập tới bến thì trần nguồn là **360**. Bàn thử hiện 360 năng lực phát, 240 ở lát cắt và tích tụ trước lát cắt.

| Lời giải | Tuyến tham chiếu và đánh đổi |
|---|---|
| Bắc + giữa | Tuyến Bắc từ `S_1` qua `(8,4),(8,3),(33,3),(33,9),(37,9)` vào bến. Tuyến giữa từ `S_2` qua `(10,15),(10,10)` và cầu `(16,10)→(21,10)` tới bến. 360/phút, `F=77`, `C=91` theo đường minh họa. Phần lớn kết cấu lộ thiên, giá thấp hơn phương án hai cặp. |
| Giữa + Nam | `S_1` qua `(8,4),(8,10)` vào cầu. `S_2` qua `(8,15),(8,16),(33,16),(33,11),(37,11)` với hầm `(16,16)→(21,16)`. 360/phút, `F=73`, `C=105`. Hai cặp giúp tiết kiệm bề mặt, đổi lại chi phí đầu mút. |
| Cả ba hành lang | Bộ chia tại `(5,4)` cấp Bắc và giữa. Bộ chia tại `(5,15)` cấp Nam và giữa. Hai nhánh giữa đi vào điểm gộp `(14,10)` từ Bắc/Nam, rồi vào cầu. Nhánh ngoài tiếp cận bến từ hai hướng khác. Ở trạng thái thoáng, phân bổ `90/180/90`, tổng 360. Tốn nhiều ô và cần đợi áp lực ngược lan khi một nhánh đóng. |

Phép thử dùng **băng logic thay cho span** với các tuyến trên cho `360/360/360` trong ba cửa sổ 60 giây đối với mỗi bố cục. Với mẫu ba hành lang, chạy lạnh khi đóng riêng Bắc/giữa/Nam cho **330/360/330** món/phút sau khởi động. Các số này là mốc hồi quy cho bản cặp vượt và trọng tài gộp mới.

**Sao.** Qua `≥358/phút` ở cả hai cửa sổ. Tối ưu nếu `F≤77` **hoặc** đạt `≥328/phút` trong từng ca đóng một hành lang ở vị trí lát cắt. Sao hiểu khi chỉ đúng ba cạnh có thể vượt qua dải, dự đoán giới hạn của cấu hình một tuyến, rồi đo một cấu hình hai tuyến độc lập. **Chuyển giao:** ba hành lang vào cùng một cổng cuối chỉ nhận 300/phút. Nâng mỗi hành lang lên 400/phút giúp tăng sản lượng đến mức nào, và cạnh nào phải đo tiếp?

**Chống lách và giữ nhịp.** Chỉ đếm kiện tới bến sau lát cắt. Kiểm luật địa hình ở cả đường mặt đất, cặp vượt và cổng tay. Cửa nhận, lượng nguồn, mặt hàng và số luồng được định theo revision. Ba ca đóng tuyến là lịch server, chạy lại từ rỗng. Mỗi lần đóng chỉ làm mất thông qua một cạnh, hàng vẫn có thể dồn lại upstream. Nhịp xây có ba chương ngắn: mở tuyến đầu, nhìn nút thắt, chọn mở đường mới hoặc đầu tư đường dự phòng.

**Biến thể sâu · max-flow/min-cut và kịch bản sự cố.** Chứng minh cận 240 trên đồ thị một hành lang. Với hai hành lang, đưa nguồn vào qua hai cạnh trần 180, chỉ ra lát cắt tại nguồn có tải 360, rồi nộp replay `≥358/phút` để đối chiếu với cận liên tục. Với ba hành lang, mục tiêu thực nghiệm `min(Q_Bắc,Q_Giữa,Q_Nam)≥328`. Báo cả trường hợp khác giữa khả năng tồn tại luồng tĩnh và luồng phát sinh từ round-robin, quyền rẽ và áp lực ngược.

## 3. Mỹ thuật và trình bày

### Trật tự thị giác

Ảnh Phase 0 thể hiện hướng băng rõ ở cự ly gần. Trong ảnh có lớp Quan sát, nhiều nhãn trắng có cùng trọng lượng thị giác. Trong ảnh thử tải, các nhãn bến lặp lại lấn át đường băng. Thẻ kết quả dọc cũng chiếm phần lớn vùng xưởng ngay khi người chơi cần đối chiếu. Phase 1 ưu tiên **đích đang thao tác, cổng liên quan và đường hàng đến đích**, sau đó mới đến số liệu phụ và địa hình. Kiểm bằng cùng góc chụp trước/sau trong bản vá hình ảnh đầu tiên. [Cảnh Quan sát Phase 0](docs/ai-reviews/factory-map/shots/desk-11-c3-two-assemblers-flow.jpg) · [Kết quả dọc Phase 0](docs/ai-reviews/factory-map/shots/phone-10-c3-result-quiz.jpg) · [Thử tải Phase 0](docs/ai-reviews/factory-map/shots/desk-21-stress-near.jpg)

Nguồn tham chiếu từ Endfield có hai lớp. Trang giới thiệu và chương trình phát hành cho thấy factory nằm trong một cảnh công nghiệp có địa hình và công trình đọc được theo tầm. Bản DEV Comm xác nhận ưu tiên cải thiện phản hồi khi nối băng/ống, thao tác top view trên điện thoại và chọn giữa các mục tiêu chồng nhau. Áp dụng vào Mạch Nguồn bằng hai góc đọc của cùng xưởng, một thẻ lỗi ngay tại cổng, chi tiết chuyển động tập trung vào bộ phận công tác và một nút chuyển ứng viên khi chạm trúng nhiều thiết bị. Các key pose, ngưỡng thời gian, bảng màu và bố cục UI dưới đây được thiết kế cho hai đảo. [GRYPHLINE, AIC Factory Intro](https://endfield.gryphline.com/en-us) · [Official Release Special Program, mục AIC](https://www.youtube.com/watch?v=dz2g_D52NR0&t=3762s) · [DEV Comm, xây dựng và top view trên điện thoại](https://endfield.gryphline.com/en-us/news/4499) · [DEV Comm, chọn đối tượng chồng nhau](https://endfield.gryphline.com/en-us/news/7017)

| Thành phần | Bến Bình Lưu | Eo Bậc Đá |
|---|---|---|
| Đất và công trình | Đất xưởng `#AAB59A`, bờ cát `#DFC898`, sơn máy `#E8DDC5`, gỗ ngâm nước `#80604A`, vỏ xanh `#345E58`. Chia mặt bằng bằng dải sàn xưởng thưa, bờ kè thấp, bệ neo hình tròn. | Basalt sáng `#84929E`, mặt vách `#414957`, gờ đá `#ABB5B6`, thân máy xanh đá `#526574` và gốm `#E8E0D2`. Khối vách bậc có mặt gãy lớn, vài rãnh xói chéo. |
| Nước, cây, bầu trời | Nước `#418C92` chuyển sang `#77B4AC` ven bờ. Cây tán bè thấp, cỏ mọc thành cụm ngoài đường đặt. Trời ngọc nhạt, nắng sáng 9 giờ, bóng mềm về Đông Nam theo bố cục. | Nước sâu `#335463`, bọt chỉ ở chân đá. Bụi cây lùn màu rêu `#6D7B55`, tán thoát khỏi vùng tương tác. Trời xanh xám, ánh xiên 15 giờ có viền ấm trên mép vách. |
| Tín hiệu chung | Vật liệu sơn lì 3 nấc toon, vết xước chỉ ở mép tiếp xúc, chữ stencil và ký hiệu gắn với cổng. Dải an toàn vàng `#E9B85D` ở nơi tay quét và miệng cầu. | Giữ cùng ngữ pháp ký hiệu. Dải sơn tại điểm đổi bậc và cột sứ sáng giúp đọc cao độ. Dây điện tím mực nhạt ở trạng thái chọn; hàng hóa dùng hình và màu riêng. |

**Silhouette và địa hình.** Quy ước 1 ô ≈ 1 m hiển thị. Cách camera 30 m, nhắm hình đặc trưng còn ít nhất 18 px trên preset đọc chuẩn, kiểm bằng ảnh raster thật. Mỗi họ có một khối trội: lò ép là chữ U, máy lắp là mái kẹp đôi, máy ghép là hai cổ vào ôm một đĩa, máy phát là vòng hở cao, kho là vành thấp có gân dọc, bến là cửa khung cao. Mỗi silhouette có mẫu LOD lấp được hình đặc trưng. Cổng vào có dấu khuyết, cửa ra có mũi tên nổi. Giữ mặt phẳng liên kết của cổng bằng hệ anchor, bất kể thân GLB có kích cỡ mỹ thuật khác. Hình terrain hiển thị dịch cao `0,65 m` mỗi bậc. Cạnh dốc có một mảng dẫn hướng sáng. Raycast tại `y=0` hiện có cần thay bằng raycast mặt top/dốc trong chunk rồi snap về ô và cao độ logic. Khi chọn trúng hai bậc, hiện hai mục tiêu với độ cao và hướng; người chơi chạm để đổi.

**Băng và vật phẩm.** Giữ ý tưởng cuộn UV của `factoryGeo.ts`, tăng khoảng trống giữa các mũi tên, đưa glow xuống mức dấu chỉ. Băng đứng do tạm dừng ngừng cuộn. Băng vẫn có động cơ quay khi món đứng do bị chặn, nhưng chỉ báo trạng thái thêm vạch dồn ở đầu. Món có bốn dấu hình gốc và hai dấu mới: kiện hình thang có quai, cát là túi tam giác, lõi là trụ thắt eo, bộ lọc là khối có nan, vỏ là chữ C, màng là phiến bo có một góc khuyết. Mỗi vật phẩm có một mặt sáng định hướng. Trạng thái nhóm từ xa vẽ vạch dòng và icon loại ở nút giao thay sprite ở từng ô.

**Vật liệu và ánh sáng.** Một bảng vật liệu toon chia chung trên GLB, vermilion và vàng dùng tiết chế cho cảnh báo. Tách texture màu sơn và mask gộp decal/cạnh bẩn để dùng `vertexColor` đổi đảo. Viền mực đậm ưu tiên silhouette gần, cổng đã chọn và đồ vật ở trước vách. Trên điện thoại dùng ít lớp viền và có giới hạn lô. Mặt nước dùng một shader mặt phẳng theo bờ được tính sẵn, ripple chậm, không phản chiếu cảnh thời gian thực. Bóng tiếp xúc bake vào decal/vertex AO; một ánh chính và môi trường theo đảo. Preset xây giữ ánh sáng ổn định. Giờ khác dùng cho ảnh và chế độ xem xưởng.

### Danh mục Blender

Kích thước sau là **rộng × sâu × cao** theo ô. Ngân sách là số tam giác **LOD0 / LOD1** trên một mẫu, gồm phần chuyển động. Pivot gốc ở tâm ô trên mặt đặt, local `+X` là đầu ra. `port_*` là empty, khi nhập dùng để kiểm đo model và gắn marker. Chi tiết mặt đã tách node chỉ được mở thành lô chuyển động trong vùng gần.

| # | Mẫu gốc | Cỡ ô | Tam giác | Hình và node |
|---|---|---:|---:|---|
| 1 | **Kho phát Kiện Mộc** | .90 × .86 × 1.05 | 640 / 210 | Mái gập, cửa cuốn. `doorRoll`, `feedPusher`, `lamp`, `port_out`. |
| 2 | **Miệng mỏ Rây Cát** | .90 × .90 × 1.20 | 820 / 260 | Phễu giọt nước, đá cắt phẳng. `sieve`, `spoutGate`, `port_out`. |
| 3 | **Lò ép Vòm U** | .90 × .82 × 1.30 | 940 / 300 | Hai chân đứng, piston trội. `ram`, `diePlate`, `outShutter`, `port_out`. |
| 4 | **Máy lắp Kẹp Đôi** | .88 × .88 × 1.05 | 1.050 / 330 | Nắp mái đôi, rãnh đầu ra. `clampL`, `clampR`, `carriage`, `port_out`. |
| 5 | **Máy ghép Màng Hai Cổ** | .94 × .94 × 1.25 | 1.180 / 360 | Hai cổ vào và bàn tròn. `inValveCore`, `inValveShell`, `pressDisc`, `port_out`. |
| 6 | **Tay Gắp Bản Lề** | .72 × .72 × .86 | 640 / 200 | Chân hẹp, một cần và kẹp hai ngón. `yawPivot`, `elbow`, `jawL`, `jawR`, `handAnchor`. |
| 7 | **Tay Tầm Xa** | .76 × .76 × .94 | 760 / 220 | Bình đối trọng chữ D, cần lồng. `yawPivot`, `boomSlide`, `jawL`, `jawR`, `handAnchor`. Tay lọc tái dùng mẫu 6 và thêm decal phễu. |
| 8 | **Chia Ba Guồng** | .95 × .92 × .52 | 540 / 180 | Thân tam hướng, mặt có ba rãnh. `selector`, `port_L`, `port_F`, `port_R`. |
| 9 | **Kho Đệm Vành Thấp** | .90 × .90 × .80 | 580 / 190 | Gân dọc, thước nổi. `fillGauge`, `outFlap`, `port_out`. |
| 10 | **Bến Nhận Khung Đứng** | .94 × .94 × 1.55 | 900 / 280 | Khung tròn dẹt, mắt đếm. `scanBlade`, `flag`, `acceptLamp`. |
| 11 | **Miệng Hầm Đá** | .90 × .92 × .65 | 620 / 180 | Vòm ép thấp, đá chìm, phễu hướng. `shutter`, `port_in`, `port_out`. Biến thể vào/ra dùng chung thân. |
| 12 | **Đầu Cầu Guồng** | .92 × .92 × .74 | 660 / 200 | Bệ quặp, lan can hở. `entryRoller`, `port_in`, `port_out`, `deckAnchor`. |
| 13 | **Nhịp Cầu Guồng** | 1.00 × .82 × .38 | 300 / 80 | Giằng một chéo, sàn hẹp; mesh tĩnh lặp theo span. |
| 14 | **Trạm Gió Vòm** | .94 × .94 × 2.20 | 1.360 / 400 | Vòng hở và rotor ba bản cong. `rotor`, `governor`, `powerAnchor`. |
| 15 | **Guồng Máng** | .92 × .92 × 1.20 | 900 / 270 | Hai má dẫn cong, guồng nan. `wheel`, `sluiceGate`, `powerAnchor`. |
| 16 | **Cột Sứ** | .52 × .52 × 1.80 | 340 / 100 | Tán vòm hẹp, hai sứ cách điện sáng. `wireAnchorA`, `wireAnchorB`. |
| 17 | **Kè Vai Đá** | 1.00 × 1.00 × .65 | 240 / 72 | Bộ mô-đun góc lồi/lõm và đoạn thẳng, gờ ngang làm mốc tầng. |
| 18 | **Cọc Neo và Cỏ Mép Nước** | .75 × .65 × 1.10 | 260 / 70 | Mấu gỗ, lá cụm 3–5 mặt, `leafCluster` cho biến dạng gió vertex tùy preset. |

**Quy cách bàn giao art.** Đề xuất lưu nguồn `.blend` và bảng provenance ở `art/factory/`, xuất theo họ và LOD tới vùng static được pipeline dự án chọn. Giữ bản procedural tương đương để xem gameplay khi CDN hoặc GLB lỗi. R3F nạp một lần theo đảo, GLB tái dùng geometry/material. Bỏ hierarchy GLB khỏi từng instance sau khi trích mesh, rest pose và anchor. Giữ mục tiêu riêng cho đợt vào cảnh là tổng bản tải máy/địa hình chính `≤4 MiB` nén, texture `≤2 MiB` nén, đo lại bộ nhớ sau giải mã trên thiết bị. [Khronos glTF](https://www.khronos.org/gltf/) · [three.js KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html)

| Texture tạo mới | Cỡ | Nội dung |
|---|---:|---|
| Sơn kim loại | 256² liền biên | Sần rất nhẹ, biến thiên thưa, chất sơn lì. |
| Cao su băng | 256² liền biên | Sọc đúc nhỏ, giúp đọc trượt dọc. Mũi tên hướng tạo shader. |
| Đá tầng | 512² liền biên | Vân tầng basalt ở hai tần số, đứt đoạn quanh mép. |
| Cát và sỏi bờ | 256² liền biên | Sỏi rời thưa, nền sáng tương phản nhẹ. |
| Sàn xưởng | 256² liền biên | Mảng vá thấp tần, lưới xây là lớp riêng bật khi cần. |
| Nước và bọt | 256² liền biên | Mask gợn xám và vệt bọt; lặp chậm, ít tương phản dưới camera xây. |
| Lá bản rộng | 256² atlas | Ba cụm lá vẽ riêng, alpha cutout, viền sáng mềm. |
| Decal công nghiệp | 512² atlas | Mũi tên, dấu vào/ra, dải cảnh báo, số ngả, ký hiệu phích và vòng đếm gốc. |
| Hơi bụi | 256² atlas | 4×4 mask hơi và bụi mềm để phát theo sự kiện. |

### UX xây, camera và ảnh

- **Camera thao tác.** Mặc định nhìn chéo khoảng 56° như scene hiện tại. Nút Mặt bằng chuyển sang góc khoảng 85° và giữ tâm ô đang chọn. Chế độ dọc giữ lựa chọn xoay bản đồ 90°, có nút về Bắc và chế độ khóa hướng. Hai kiểu nhập băng là kéo hoặc chạm hai đầu, có preview cua, độ dài và điểm xung đột. Với hầm/cầu, chạm đầu đầu tiên rồi chọn đầu còn lại trong những vị trí hợp lệ. Một nút hoàn tác nhìn thấy ngay sau xác nhận. Blueprint áp trên preview đã chỉ rõ tổng ô và lỗi cổng.
- **HUD.** Dáng nhãn tàu men lì, nền tối đục đủ tương phản, chữ Việt Noto Sans hoặc Be Vietnam Pro với số tabular. Cỡ chữ thông tin chính 16 CSS px, nút chạm 44×44 CSS px trở lên. Thanh xây chỉ hiện công cụ của bài và công cụ vừa chọn; cấu hình lọc, ưu tiên, tầm với đặt ở thẻ ngắn cạnh công trình. Nhãn mặc định chỉ cho bến hợp đồng và đối tượng đang chọn. Nút Quan sát có `Dòng hàng` và `Điện`; đặt tooltip một dòng ngắn rồi cho mở số liệu sâu.
- **Thẻ đo và kết quả.** Trong lúc xem xưởng, thẻ gọn có `Chỉ tiêu · Số đo · Vì sao`, ghim tối đa hai số liên quan trực tiếp. Nút mở đồ thị có trang riêng trên điện thoại để người dùng cỡ chữ lớn vẫn đọc đủ và quay lại đúng vị trí camera. Mục tiêu phủ màn lúc xây `≤25%` trên 390×844; thẻ gọn sau đo `≤35%`, đo theo vùng chiếm của HUD. Cách trình bày đồ thị đi cùng nhãn đơn vị và bảng số có thể đọc bằng trình đọc màn hình.
- **Hoàn thành.** Sau xác nhận kết quả, làm nổi đường chính tới bến. Nếu người chơi đang nhìn gần, đẩy camera nhẹ ra để thấy bến và một mắt xích quan trọng, tối đa 10% khoảng cách và xoay tối đa 6° trong 700 ms, chỉ khi chưa kéo/chụm. Chạm hoặc di chuyển hủy ngay. Toàn cảnh đảo dùng nút `Xem xưởng` riêng.

| Ảnh quảng bá | Khung và khoảnh khắc |
|---|---|
| **Cảng sớm** | 16:9, góc 45–50°, hàng cong dẫn mắt từ mỏ tới bến Bình Lưu. Chụp lúc bến nhận và piston vào pha hồi. |
| **Một tay, hai lối** | 4:5, đủ thấy ô lấy và thả, bắt đúng khung tay giữ cát và kiện đi tiếp. |
| **Mặt cắt Vai Đá** | 16:9, cùng khung có cầu nhìn thấy, lối dốc và nét hầm trong lớp Quan sát. Giữ đỉnh đá ở nửa trên để đọc bối cảnh. |
| **Xưởng được cấp điện** | 16:9, góc chéo thấp vừa đủ đọc cột qua eo, `80/120 W` ở một trạm và hai máy hoạt động bên kia. |
| **Ba lối ra biển** | 16:9, camera gần top view, ba hành lang đi tới bến từ ba phía. Hai nhãn chính `240` tại bàn đối chứng và `360` tại kết quả xưởng trong bộ ảnh cặp. |
| **Đọc được trên điện thoại** | 9:16, bản chụp gameplay thật với bóng ma cầu hoặc thẻ đo gọn. Giữ toàn bộ cổng đang tương tác trong vùng ngón tay không che. |

## 4. Animation, phản hồi xây và âm thanh

Mỗi chuyển động bám một mốc mô phỏng. Khi tăng tốc để đo, gộp các sự kiện nhanh và hiện số đếm. Khi giảm FPS, pose bắt kịp `simTick` nội suy. Tất cả gia công dùng transform hoặc biến dạng vertex đơn giản.

| Họ công trình | Rảnh | Chạy | Bị chặn | Mất điện / thiếu điện |
|---|---|---|---|---|
| Kho phát, mỏ | Cửa đóng, phễu đứng | `feedPusher` hoặc `sieve` dịch 0,08 ô theo nhịp nhả, quay về sau giao | Cửa mở nửa hành trình, kiện chờ ở mép | Nguồn cơ khí giữ biểu hiện hiện tại; nguồn kịch bản bị ngừng hiện biểu tượng lịch. |
| Lò ép | Ram nâng, cửa chờ | Hạ dự ứng 12% đầu mẻ, ép ở giữa, giữ ngắn, hồi về khi craft được chốt. Overshoot hồi 0,03 ô. | Ram ở vị trí an toàn, `outShutter` giữ và hiện hai vạch tồn | Đóng băng progress pose của mẻ, phích gạch. Brownout kéo dài nhịp theo dữ liệu công. |
| Máy lắp | Hai kẹp mở | Kẹp khép lệch nhau nhẹ, `carriage` chạy một lần, đầu ra chuyển khi mẻ xong | Kẹp mở, cửa xả dừng | Cùng ngữ nghĩa công dở như lò ép. |
| Máy ghép màng | Hai cổ vào đứng, icon chỉ nguyên liệu thiếu | Hai van khép, đĩa ép hạ, thấy màng ở cửa ra sau commit | Đèn vuông trạng thái và vật liệu chờ ngay mép cửa | Tiến độ dừng tại pose, hai vạch công biểu diễn nominal/effective. |
| Tay gắp, tay xa | Đậu ở phía lấy | Hàm khép ngay tại pickup, pose đạt điểm thả đúng tick, hàm mở sau commit. Cần xa trượt theo góc. | Hàm đóng giữ món tại đích, hình dấu chặn ổn định | Tay cơ khí vẫn báo `chờ hàng` hoặc `chờ chỗ` theo trạng thái riêng. |
| Bộ chia | `selector` về pose hiện tại | Gạt về ngả đã nhận, ngả có icon cố định | Thanh ghi hiển thị món giữ, đường lỗi ở cổng liên quan | Cơ khí. |
| Kho và bến | Thước tồn hoặc lá cờ đứng | Thước trượt theo tồn. Bến nhấn lá cờ hoặc scan một lần khi nhận đúng món | Kho đầy có vạch ngang; bến chưa tới vé hiện đồng hồ | Hiện trạng thái nguồn phục vụ theo kịch bản nếu có. |
| Trạm gió, guồng và cột | Trạm có nguồn quay chậm; cột đứng | Tốc độ rotor sáng tỏ theo mức hoạt động trong khoảng animation đã định | Tải vượt hiện ký hiệu ở mạng, rotor không dùng để giả thông báo lỗi | Rotor hạ tốc khi nguồn kịch bản về 0, cáp cảnh báo đứng, không nhấp nháy. |

| Mốc | Chuyển động/VFX | Âm thanh gốc để thu hoặc tổng hợp |
|---|---|---|
| Preview hợp lệ, snap cổng | Vòng mảnh co về anchor trong 90 ms, mũi tên đứng yên sau khi đã nối. | Một tiếng chốt gỗ/gốm 40–70 ms, phát khi đổi trạng thái snap. |
| Đặt đã xác nhận | Hạ 0,08 ô trong 110 ms, nảy 0,02 ô trong 80 ms, 2–4 hạt bụi thấp. Công trình logic có hiệu lực ở tick đã chốt. | Tiếng đặt thân kim loại có đệm, gộp thành một cue cho cả nét băng. |
| Từ chối đặt | Dấu gạch và nguyên nhân hiện tại cổng, bóng ma giữ nguyên để sửa. | Tiếng gõ đục ngắn, âm lượng nhỏ. |
| Lấy/thả, đi qua mép | Khi thả thành công, squash trục cao tới 0,88, nở ngang nhẹ rồi hồi trong 90 ms. Nội suy giữa điểm lấy/thả; món mới vẫn ở đúng vị trí logic. | Tiếng kẹp nhỏ khi pickup, tiếng chạm cao su hoặc gỗ theo loại đích. |
| Ép, lắp, giao | Ép có một cụm hơi cạnh piston lúc nhả. Lắp có hai tia ma sát ngắn màu vàng dịu tại khe kín. Bến vẫy cờ một lần theo lô giao. | Piston nén, hai tiếng kẹp, âm giấy/gỗ cho kiện, âm gốm nhẹ cho lõi. |
| Nối hoặc đổi mạng | Nét dây hiện theo đầu cột, một cung điện chiều dài ngắn và độ sáng thấp chạy một lần ở cổng mới. Trạng thái lỗi dùng icon tĩnh. | Một âm sứ ngắn khi nối. Brownout báo một lần khi bước vào trạng thái, âm khác lỗi xây. |
| Qua hợp đồng | Quét nét đồ họa theo tuyến được chọn, lá cờ bến nâng, kết quả xuất hiện khi đã có số chốt. | Fanfare ba nốt tự sáng tác từ gõ gỗ, kim loại và một âm ấm có đuôi ngắn, tổng dưới 1 giây. |

**Giới hạn phát.** Tối đa 8 voice liên tục desktop, 5 phone, thêm tối đa 4 one-shot quan trọng. Nhịp lặp cùng họ trong 100 ms và cùng vùng được gom. Tắt các cue gắp cá thể ở ×10. Desktop tối đa 192 quad VFX đồng thời, phone 96. Dùng pool, khoảng cách camera và mức quan trọng. Bất kỳ hiệu ứng đẹp nào che port hoặc làm lẫn “đang dự kiến” với “đã giao” phải giảm cường độ trước.

**Trợ năng.** Mặc định bỏ đèn đỏ nhấp nháy đang có trong thiết kế Phase 0, dùng nền đỏ trầm kèm hình X. Mục tiêu là ảnh gameplay không có nhấp sáng toàn khung, không đèn strobe theo nhịp máy, không tia đỏ bão hòa đổi sáng nhanh. Kiểm tổng hợp khi xây liên tiếp, khi dây nối đồng loạt, ở ×10 và khi chạy ảnh động lặp. WCAG 2.3.1 quy định không quá ba chớp chung/đỏ trong bất kỳ giây nào hoặc phải nằm dưới ngưỡng flash áp dụng. Đánh giá cảnh hoàn chỉnh trên thiết bị, gồm UI, trời và VFX. `prefers-reduced-motion` và nút trong game bỏ camera tự chạy, nảy vật đặt, bụi, squash và vệt chạy; giữ hình tĩnh trước/sau, mốc giao, biểu tượng và số liệu. Có thanh riêng cho máy, phản hồi UI, môi trường và fanfare. [W3C WCAG 2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold) · [W3C WCAG 2.3.3, Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions)

## 5. Kiến trúc hiệu năng ở 100.000 thực thể

### Chốt tải cần phục vụ

Mẫu tải gồm **70.000 ô băng/miệng vượt, 10.000 tay, 10.000 máy và 10.000 nguồn, kho, chia, bến, cột**. Riêng băng mặt đất nén cỡ 280.000 món; fixture tải phải ghi thêm độ dài ảo của các span và số món thực tế. Dùng ba trạng thái tải khác nhau: dòng chạy tự do, xưởng nén ngủ, và xưởng nhiều rẽ/nhiều cổng đang thức. Màn 4–12 rất nhỏ hơn mẫu tải này. Các ngân sách 100.000 dưới đây là cổng nghiệm thu cần đo. Phase 0 ghi kết quả Iris Xe ở khoảng 5.930 ô băng và 500 máy; cấu hình dọc trong bảng đó là giả lập trên laptop. [Kết quả Phase 0](docs/ai-reviews/factory-map/PLAN.md)

| Hạng mục | Laptop Intel iGPU | Điện thoại tầm trung |
|---|---:|---:|
| Tổng draw call có hậu kỳ và phụ cảnh | Mục tiêu 142, trần 150 | Mục tiêu 78, trần 80 |
| Góc nhìn nhiều công trình | 45–60 FPS, p95 khung ≤22 ms ở preset tải | 30 FPS, p95 ≤33 ms sau 20 phút |
| GPU tam giác hiện diện mục tiêu | ≤350k mỗi khung | ≤120k mỗi khung |
| CPU main thread cho cập nhật factory | p95 ≤4 ms/khung | p95 ≤6 ms/khung |
| Worker cho tick hỗn hợp 100k | p95 ≤8 ms/tick | p95 ≤15 ms/tick |
| Dựng graph cho chỉnh một vùng | p95 ≤8 ms với nét 16 ô | p95 ≤15 ms với nét 16 ô |
| Bố cục lớn, import ở giữa lượt | Validate và lập graph ngoài tiến trình hiển thị, báo tiến độ; commit nguyên tử tại một tick | Cùng quy tắc, mục tiêu UI đáp ứng trong 100 ms |
| Bộ nhớ | Worker mục tiêu ≤96 MiB, tài nguyên render factory ≤96 MiB | Worker mục tiêu ≤64 MiB, tài nguyên render factory ≤64 MiB |
| Khối lượng frame qua Worker | Mục tiêu ≤1 MiB/s chuyển giao ở ×1 | Mục tiêu ≤0,5 MiB/s ở ×1 |

### Render và camera

- **Chunk chuẩn 16×16**, nhóm hiển thị xa 64×64. Liên kết `chunkKey → terrain mesh, belt batches, machine batches, lamp/state batches, item batch, AABB`. AABB tính cả bậc cao, projection tay tầm xa và dây ngoài ô. Recompute bounds khi thay layout. Dùng frustum từ camera và view ring có hysteresis. Khi over budget, xuống LOD theo kích cỡ chiếu và độ quan trọng trước khi cắt cụm. `InstancedMesh` có AABB cấp lô, vì vậy chia nhỏ cấp cụm có chủ đích. Batch xa dùng mesh hợp nhất và vạch dòng theo nhóm. Chỉ dùng `BatchedMesh` cho nhóm nhiều hình chung vật liệu sau khi kiểm gọi vẽ trên iGPU và phone. [three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) · [three.js BatchedMesh](https://threejs.org/docs/pages/BatchedMesh.html)
- **Các lớp theo kích thước chiếu.** Gần, trên khoảng 24 px/ô: máy LOD0 có phần động, băng đầy hình, item 3D. Trung, 8–24 px/ô: máy LOD1 với phần động chủ đạo, item thành hình đơn giản hoặc điểm. Xa, dưới 8 px/ô: kéo dải băng hợp nhất theo chunk, item thành mật độ, icon đặt tại cổng hoặc nút cần đọc. Chọn một đoạn buộc nâng độ chi tiết logic ở đoạn đó dù camera ở xa. Hai ngưỡng có hysteresis khoảng 15% để bớt nhấp LOD.
- **Ngân sách gọi vẽ mỗi lớp** desktop/phone. Địa hình 20/12, băng 22/12, máy 38/18, món 12/8, điện và dấu cổng 12/8, viền 16/6, trời/nước/VFX 14/8, phần còn lại 8/6. Tổng **142/78**. Tính `renderer.info.render.calls` qua toàn khung, gồm lượt viền và hậu kỳ. Giới hạn DPR động desktop khoảng 1–1,5, phone khoảng 0,85–1,25 theo GPU timings và kích cỡ. Dấu UI DOM không tính draw call WebGL nhưng có ngân sách CPU riêng.
- **R3F.** Cập nhật React theo revision/diff và công cụ chọn. `useFrame` chỉ nội suy và ghi vùng buffer mới. Dùng compact matrix hoặc attribute vị trí, góc và progress tùy lô. Độ đầy băng xa đến từ tile histogram. Mục tiêu không quá 16 nhãn ngoài thế giới desktop và 8 phone ở lớp thông thường. Cảnh thử tải cần đo pan/zoom, resize dọc, mở lớp điện và hoàn tác nhanh cùng tác vụ render.

### Dữ liệu lõi và topology tăng dần

| Thành phần | Cấu trúc |
|---|---|
| Ô và entity | Chunk trang dữ liệu mở khi có đất/thiết bị. `cellEnt:Int32Array`, `height:Uint8Array`, `terrainFlags:Uint8Array`, map cạnh dốc. Giữ stable entity ID và `generation`. `kind`, `dir`, khóa, cờ trạng thái và tọa độ như SoA hiện có. |
| Cột dữ liệu chuyên biệt | Cụm mảng dày theo loại cho tiến độ máy, kho đầu vào, tay và chest ring. `entityId→denseIndex`, `denseIndex→entityId` theo sparse set. Giữ thứ tự thực thi qua hàng đợi có khóa ổn định. Một tay không cần cột `got` của bến. Bộ đếm theo loại chỉ cấp cho bến và các điểm đo. |
| Đoạn vận chuyển | Giữ khoảng cách, item type và ring/paged deque. Span có độ dài logic, vị trí vật lý đầu/cuối và khóa thứ tự. Cụm chưa có tap có thể dùng lối nhanh kiểu Phase 0. Mảng đủ nguyên để cộng khoảng cách tới giới hạn world. Dùng không gian riêng cho cursor phân xử tại các đầu vào. |
| Công việc theo sự kiện | Wake queue dựa trên ID, bitmap dedupe theo pha, timer có token thế hệ. Dùng `Uint32` hoặc hai trường so sánh tick/ID/epoch; tránh ép kiểu bitwise vào tick dài trong JS. Hàng đợi wake thống kê độ dài đỉnh, số đánh thức thừa và sự kiện chết. |
| Điện | Lân cận cột tra qua chunk với halo bán kính 6. Maintained pool tổng `S`, `D`, `s`, danh sách thiết bị. Chèn cạnh hợp nhất hai component; cắt cạnh tìm đường thay thế rồi BFS phần bị tách. Dồn thay đổi cấp điện trong cùng batch thành một epoch. |

**Rebuild theo vùng.**

1. Khi chỉnh, đánh dirty ô, lân cận hướng vào/ra, phạm vi tay dài, cặp vượt tham chiếu ô đó và vùng điện liên quan. Cặp vượt có reverse index từ ô tới cặp, kể cả phần giữa. Hai chunk không tiếp giáp trực tiếp vẫn có thể cùng dirty khi chứa hai đầu của cặp.
2. Dựng lại **các span trong chunk**, rồi cắt/nối chuỗi span qua mép bằng metadata predecessor/successor. Chuỗi vật lý có thể phân trang qua nhiều chunk; pha di chuyển vẫn coi chuỗi thẳng liên tục là một tuyến logic. Mép chunk render không thành bộ chuyển hàng hay cộng thêm một tick.
3. Trích các khoảng tồn đúng phạm vi thay đổi theo vị trí logic, splice hoặc remap theo `(cell/lane/offset)` và khóa span. Các page ở xa không sửa giữ được bộ đệm. Rebuild toàn cục tham chiếu chạy cùng canonical rule để đối chiếu.
4. Hủy wake/timer phụ thuộc topology cũ bằng generation. Khôi phục hàng chờ hợp lệ tại cổng mới và đánh thức đích bị tác động. Commit revision một lần. Nếu thay cả dải nối dài hoặc đứt một mạng điện lớn, cho phép chi phí tỷ lệ theo phần thực sự đổi. Import lớn chuẩn bị trước trên bản staging hoặc theo budget có chỉ báo, rồi swap nguyên tử trước khi tiến tick.
5. Kiểm đường vòng đi qua bốn chunk, gộp ngay mép, belt quay lại cùng ô, xóa span đang có hàng, đặt tay làm đầu nạp mới, cắt liên kết điện khi máy sắp đến hạn. So `incremental/full rebuild`, `sleep/noSleep`, `snapshot/replay` từng tick trên golden fixtures.

Không cần thay toàn bộ project bằng ECS mới. **SoA hiện tại + sparse set chuyên loại** thấp rủi ro vì tập loại ít, đồ thị băng có lõi riêng và trang dữ liệu tốt hơn cho replay. Archetype có lợi nếu hệ thống tương lai thường xuyên query tổ hợp component và đổi hàng loạt hành vi, đổi lại di chuyển dữ liệu và có thêm bước ánh xạ khi lưu. Có thể lấy bitECS làm mốc benchmark cho tập thành phần nhỏ và phép query. Chọn theo trace của project và độ đơn giản của thứ tự tick, không theo benchmark danh nghĩa của thư viện. Báo cáo tối ưu điện 2.0 của Wube ghi rõ một lần song song hóa gặp nút thắt đọc bộ nhớ. Mốc đầu tiên của Phase 1 nên là **một Worker logic**, dữ liệu gọn và làm ít việc qua tick. [bitECS](https://github.com/NateTheGreatt/bitECS) · [FFF #421](https://www.factorio.com/blog/post/fff-421)

### Worker, lưu và replay

**Giao thức Worker.** Mở rộng các frame `ArrayBuffer` chuyển quyền sở hữu đã có. Hiện `sendFrame` có thể duyệt mọi entity và ghi mọi món, mỗi món hiện chiếm 5 float. Với 280.000 món, riêng số liệu món kiểu cũ là **5,6 MB/frame**. Phase 1 nhận `viewSubscription(rev, nearChunks, midChunks, selectedIds)`, chỉ trích món hiện diện hoặc mẫu tổng hợp, tách layout delta khỏi frame và stats. Frame mang `tick0,tick1,layoutRev,cameraSeq`, bố cục delta mang `baseRev,newRev`. Gộp frame nếu bên nhận chậm, dùng 2–3 buffer quay vòng trên mỗi lớp, bỏ frame cũ nếu thiếu revision. Delta bố cục và xác nhận lệnh phải tới đủ. Có thể dành 16 byte cho bản ghi món gần gồm vị trí trước/sau đã lượng tử, kiểu, cờ và ID theo nhu cầu. 3.000 món gần × 16 byte × 20 Hz = **0,96 MB/s** trước các bản ghi khác, nên budget phone chọn khoảng 1.000 món chi tiết tối đa và gửi tổng hợp 4–10 Hz ở lớp giữa. `SharedArrayBuffer` là một thí nghiệm sau benchmark. Worker tiếp tục mô phỏng toàn world theo tick dù camera chỉ nhận vài chunk. [host.ts](lib/world/factory/host.ts:208) · [MDN, transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects)

**IndexedDB.**

| Store | Dữ liệu |
|---|---|
| `worlds` | `worldId`, `schemaVersion`, `ruleset`, `levelRevision`, `seed`, đầu revision đang trỏ, trạng thái database. |
| `snapshots` | Header `magic/version/length/checksum`, mảng typed-array nén theo phần; tick, terrain, registry entity, generation, free stack, buffer máy/kho/tay, món và khoảng cách, `headRr`, điện và epoch dùng cho phần công dở, trạng thái kịch bản và bộ đếm. Có thể dựng lại cache và waiter từ trạng thái có nghĩa. |
| `journals` | Batch lệnh đã xác nhận, thứ tự server và khoảng tick, nối vào snapshot. Chốt sequence và digest cho từng block. |
| `blueprints` và `progress` | Sơ đồ cá nhân, metadata riêng của người chơi, sao địa phương và tham chiếu tới kết quả replay đã chấm. |

Ghi snapshot mới và con trỏ `head` trong cùng giao dịch IndexedDB, giữ một revision hợp lệ trước đó. Autosave khi có edit mới, debounce khoảng 5 giây và chốt snapshot định kỳ khi nhật ký lớn. Nếu gặp quota, lưu snapshot cuối còn đọc được, hiện lỗi và cho xuất. Verify checksum trước import. Migration `v1→v2` đọc trường `localStorage world.factory.v1` để nhập sao địa phương. JSON snapshot `Snapshot.v1` đi qua importer riêng giữ `ruleset=1` và trạng thái cũ; khi tạo bản Phase 1 từ bố cục cũ, hiện chính xác những phần được nhập. Replay lịch sử giữ runner tương ứng. Cùng snapshot và log phải lên cùng băm sau khi mở lại. [factoryState.ts](components/world/factory/factoryState.ts:87) · [MDN, quota và eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

**Blueprint string.** Dạng `MN1.<base64url(raw-deflate(binary))>`. Payload nhị phân little-endian có `magic`, `schema`, `rulesetCompat`, cờ, `W/H`, số bản ghi, rồi records. Sắp theo `(y,x)`, dùng varint chênh chỉ số ô, ghi `kind`, `dir`, params theo từng kind, thiết lập filter/priority, ID cặp span bằng ordinal record đầu kia. Kèm CRC32 của payload. Các record khai báo đủ hai đầu span trong cùng blueprint. Tọa độ là tương đối với góc min, có thể xoay theo bốn góc và tính lại hướng/cổng/xuôi. Phiên bản đầu giữ rõ layout cơ sở và danh sách tham số mẫu như recipe/filter cho biến thể sau. Blueprint chỉ chứa hình học và cấu hình. Đề xuất giới hạn 10.000 record, 512 KiB chuỗi, 2 MiB payload giải nén, giới hạn kích thước và kiểm hợp đồng trước commit. Byte payload chính tắc dùng để dedupe, vì các bộ nén khác nhau có thể tạo chuỗi khác cho cùng payload. Dùng lệnh đặt nguyên tử riêng; `batch` Phase 0 có thể áp dụng một phần khi gặp lỗi. [FFF #392, blueprint tham số hóa](https://www.factorio.com/blog/post/fff-392) · [Blueprint behavior, Factorio Wiki](https://wiki.factorio.com/Blueprint) · [sim.ts, lệnh và batch hiện có](lib/world/factory/sim.ts:322)

**Chấm trên server.** Client gửi revision, seed/variant và danh sách đề xuất lệnh hoặc ID của log đã xác nhận, cùng kết quả hiển thị để đối chiếu. Server chọn manifest cố định của màn, xác nhận từng kind, tham số, quyền sửa, giới hạn số lượng và cặp vượt. Server tự sinh layout cold-start theo thứ tự chuẩn rồi tự đo từ tick đã định. Server lưu băm trạng thái tại mốc, kết quả, digest nhật ký và bản engine. `hash()` Phase 0 là FNV-1a 32 bit tiện để debug parity. Bằng chứng lưu server dùng digest mạnh hơn trên trạng thái chính tắc và log. Giới hạn công việc theo số entity, tick và kích thước lệnh. Kết quả có `submissionId` và chốt một lần, leaderboard lấy từ kết quả đã xác nhận.

**Đồng xây quy mô nhỏ.** Máy chủ là nguồn thứ tự `tick, seq`. Intent có `clientCmdId`, base revision và khóa ô/nhóm ô. Hai người đặt trùng: lệnh đến lượt sau nhận lỗi vị trí và bóng ma trả về màu báo sửa. Reconnect nhận snapshot tại mốc đã chốt rồi bù log; gửi lại cùng ID không tính hai lần. Hoàn tác dùng lệnh bù kèm revision liên quan. Hợp đồng xếp hạng chốt chung một revision và luôn chạy lạnh, cùng giao thức solo.

**Xuất cho bài sâu.** Một lần đo cho tải CSV/JSON gồm manifest, đơn vị, seed, `ruleset`, summary, trace theo tick hoặc bucket và checksum. Mỗi bảng có định nghĩa ranh giới đo. Truy dấu toàn bộ item chỉ bật cho một thí nghiệm có giới hạn mẫu; thống kê toàn xưởng dùng bộ đếm dòng và tích phân theo sự kiện.

## 6. Giao thức chơi thử mù

### Thiết lập

Tác nhân mù nhận **khung hình và chữ người chơi đọc được**, rồi thao tác bằng chuột, phím hoặc chạm như người dùng. Chuẩn bị session mới cho lượt khám phá. Lượt chơi dọc dùng kích thước 390×844 làm một preset; thử thiết bị thật là một cổng riêng. Thu log trong công cụ QA ở ngoài tầm quan sát của tác nhân. Người chấm sau buổi xem replay, ảnh hoặc video, lời mô tả của tác nhân và bố cục chuẩn hóa. Các lượt mù dùng snapshot kiến thức phù hợp mỗi bài, ví dụ đã hoàn thành Phase 0 và các bài trước, với một nhánh chơi nối tiếp để phát hiện lỗi do bài trước dạy sai mô hình.

### Checklist mỗi màn

1. **Đọc mục tiêu.** Tóm tắt đầu vào, đầu ra, việc đầu tiên định làm và số đo cần đạt từ màn hình. Bắt đầu chấm thời gian khi cảnh và điều khiển sẵn sàng.
2. **Đưa dự đoán và lý do ngắn.** Lưu lựa chọn, độ tự tin 1–5 và dự đoán thiết bị sẽ đứng hoặc đầy tại điểm nào. Chạy bàn thử, đọc đúng đơn vị và nói số đo xác nhận hoặc phủ định điều gì.
3. **Xây từ ý định của mình.** Dùng thao tác thường. Ghi lần đầu thử đặt, lần đầu đặt hợp lệ, lần đầu món đến đúng bến và lần đầu đo. Nếu kẹt, ghi dấu thấy được, hành động đã thử và Vì sao. Dùng gợi ý theo thứ tự có sẵn trong UI.
4. **Chạy hợp đồng.** Nêu chỗ nghẽn trước khi sửa. Đọc hai cửa sổ hoặc năm chu kỳ nếu màn 7. Tự sửa và đo lại nếu cần. Ghi liệu con số đổi đúng theo dự đoán sau khi sửa.
5. **Tìm lời giải thứ hai.** Bắt đầu bằng bố cục rỗng hoặc nhánh lưu riêng. Mục tiêu là đổi quyết định cấu trúc, chẳng hạn số nhánh độc lập, phương thức qua địa hình, phương thức tồn kho hoặc số thành phần điện. Chỉ chuyển vị trí băng một hàng vẫn được ghi như tinh chỉnh.
6. **Thử thay đổi bất lợi.** Dùng UI có sẵn để gây một lỗi hợp lệ về cơ chế và một lỗi về phép đo. Ví dụ xoay miệng hoặc che cửa ra, đóng nhánh, cố đo ngay sau khi chất hàng, thao tác trong lúc đang chấm, xóa rồi hoàn tác khi tay giữ hàng. Ghi rõ có thu được kết quả, biểu cảm gì trên UI, số nào trên hợp đồng đổi.
7. **Giải thích và chuyển giao.** Trả lời tình huống mới với nguyên nhân, ít nhất một số hoặc quan hệ, và điều kiện áp dụng. Lưu phiên bản trả lời trước khi tác nhân đọc lời giải. Chạy biến thể sâu ở cohort có kinh nghiệm.

### Log và chỉ số

```text
runId, scenario, ruleset, viewport, inputMode, seed
t_ready, t_firstIntent, t_firstValidBuild, t_firstCorrectDelivery
prediction, rationale, confidence, measureWindows, dataReadBack
timestamp, screenRegion, observedCue, intendedAction, action, result
confusionCode, timeUntilRecovery, hintIndex, failedAttempt
layoutA_digest, layoutB_digest, topologyDifference, metricsA, metricsB
exploitAttempt, expectedToPassIllegitimately, authoritativeResult, evidence
boredomSignals, explanationScore, transferScore
```

Chỉ số boredom là hành vi có thể quan sát như kéo các thao tác lặp quá nhiều, đứng chờ lúc mô phỏng hoàn toàn có thể chạy nhanh, lặp ba phép đo mà không đổi giả thuyết, hoặc bỏ cuộc trước khi thấy quan hệ nhân quả. Báo dấu hiệu riêng với lần lỗi UI hoặc FPS thấp. Với người chơi thật, thêm câu phỏng vấn ngắn “Khoảnh khắc nào bạn muốn dừng, và điều gì đang chờ ở đó?”. Tác nhân mù cho tín hiệu về khả năng đọc và thao tác, còn độ hứng thú và chuyển giao cần dữ liệu người học.

| Màn | Probe chính cần thấy trên màn hình | Mốc thời gian tìm ra bố cục đạt trong lượt mù |
|---|---|---:|
| 4 | Hiểu mũi tên, đặt đúng hướng, phân biệt gắp và băng | ≤4 phút |
| 5 | Nhận biết loại trên tay và hàng tiếp tục trên băng | ≤5 phút |
| 6 | Thấy ưu tiên đã chọn, phần dư xuất hiện sau khi nhánh lấp | ≤6 phút |
| 7 | Xem chu kỳ đủ dài, chỉ đúng lúc vé trống hoặc nguồn hụt | ≤6 phút |
| 8 | Đọc được `d≤6`, profile hầm/cầu và dốc trên cùng camera | ≤7 phút |
| 9 | Chỉ đúng vùng phủ và đoạn mạch đứt, kể cả ở bậc cao | ≤7 phút |
| 10 | Tìm được `80/120 W`, phân biệt mất điện và chậm | ≤8 phút |
| 11 | Thấy máy thiếu đúng một nguyên liệu và đọc hệ số `2:1` | ≤8 phút |
| 12 | Đặt thước đo tại lát cắt, giữ hai tuyến độc lập đến bến | ≤10 phút |

**Ngưỡng nghiệm thu vòng đầu.**

- Chạy tối thiểu 12 lượt mù độc lập mỗi màn, chia desktop và phone. Ít nhất **10/12** đặt được công trình hữu ích đầu tiên trong **45 giây**, với mục tiêu trung vị **25 giây**. Ít nhất **9/12** qua trong mốc của bảng, tối đa một gợi ý định vị trước lần đạt.
- Ít nhất **9/12** sau khi đo có giải thích đạt **2/3** theo rubric: một điểm nêu đúng nguyên nhân, một điểm dùng số đo, một điểm dự đoán được hướng thay đổi ở tình huống mới. Ít nhất **8/12** đạt từ 2/3 ở câu chuyển giao. Lưu tỷ lệ đoán lần đầu như dữ liệu chẩn đoán, không dùng nó làm điều kiện loại người chơi.
- Ít nhất **8/12** tìm được hai kiến trúc đạt trong hai lượt bằng UI công khai. Bộ fixture thiết kế phải có ba archetype nghiệm thu được cho mỗi màn, gồm trường hợp cạnh tranh cùng tài nguyên. Nếu tác nhân chỉ tìm ra một, xem lại camera, bố cục và affordance trước khi giảm độ khó.
- Mọi ca kiểm thử sai cổng, sai loại, tồn trước chấm, đổi cấu hình lúc chấm và dữ liệu server/client lệch revision đều phải cho verdict đúng. Không có softlock khi di chuyển, đóng thẻ, hoàn tác hoặc chuyển bài. Ít nhất **10/12** nhận ra nguyên nhân của lỗi đặt trong hai lần thao tác. Sau thao tác lỗi, UI phải giữ được cách quay lại công việc.
- Không quá **2/12** lượt mỗi màn có cùng một hành vi chán do UI lặp hoặc chờ không cần thiết. Kiểm nhóm lớp 6–8 trên thiết bị thật với rubric giải thích, nhóm đại học với biến thể sâu và nhóm chuyên gia với lối giải thứ hai. Đối chiếu kết quả học qua bài chuyển giao ngắn mới sau buổi, tách khỏi độ thành thạo thao tác.

**Thứ tự nghiệm thu có tác dụng nhất.** Khóa luật lõi và fixture của màn 4, 7, 8, 10, 12 trước khi sản xuất toàn bộ GLB. Dựng một cảnh Bình Lưu và một cảnh Eo Bậc Đá ở kích thước thật để duyệt silhouette, vùng phủ và thẻ kết quả. Sau đó nghiệm thu ba lời giải của từng màn bằng cùng runner chấm, chạy lượt mù, và cuối cùng đo bản tải 100.000 thực thể trên iGPU cùng điện thoại thật. Mốc phát hành là **cơ chế giải thích được trên màn hình, kết quả phát lại được và ba bố cục thật sự qua mỗi hợp đồng**.