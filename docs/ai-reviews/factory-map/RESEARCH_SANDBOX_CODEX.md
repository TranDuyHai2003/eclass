# Quần đảo Mạch Nguồn — Đặc tả chế độ Sandbox mở

Sandbox là một thế giới công nghiệp tồn tại qua nhiều phiên. Người chơi có thể sống bằng một bến nhỏ, chuyên môn hóa một đảo, dựng mạng vận tải xuyên biển, cạnh tranh với các liên minh AI hoặc dùng cả quần đảo làm phòng thí nghiệm. **Nguồn lực, thông tin, thời gian và khả năng phối hợp tạo giới hạn cho thiết kế. Sandbox không đặt hạn ngạch số công cụ.** Hợp đồng nằm ngay trong thế giới và cho người chơi lý do để thử một cách xây, đo kết quả, rồi thay đổi kế hoạch.

Quyết định thiết kế quan trọng nhất là **mỗi seed phải làm thay đổi ít nhất một quyết định đáng giá**. Một mỏ giàu tạp chất có thể đáng mua vì phụ phẩm đang khan hiếm. Một đảo gió tốt có thể mất lợi thế khi cảng thường xuyên đóng. Một đối thủ mua nhiều thép có thể đang mở tuyến ray, dự trữ để phòng thủ hoặc đẩy giá lên trước kỳ giao hàng. Người chơi có thể tìm thêm bằng chứng, hành động với mức bất định hiện tại hoặc mua quyền trì hoãn quyết định. Cả ba đều có chi phí.

**Căn cứ trong workspace.** `PLAN.md` ghi nhận lát cắt đã chạy, gồm băng, bộ chia, kho, máy, bến, Worker và replay. `defs.ts` đã khai báo các loại Phase 1, nhưng đường thực thi đọc được trong `sim.ts` vẫn dùng lưới đặc, tốc độ băng cơ bản và snapshot v1. `levels.ts` có ba thử thách đầu và Xưởng tự do nhỏ. Đặc tả này dùng `RESEARCH_PHASE1_CODEX.md` làm chuẩn cho tay gắp, hầm/cầu, điện và chấm hợp đồng. Các con số mới là thông số thiết kế. Tôi đã đối chiếu số học của kích thước, vận tải, công thức và ví dụ xác suất. Các mục tiêu hiệu năng, cân bằng seed và kết quả học vẫn cần kiểm chứng bằng bản chạy. Workspace được giữ ở chế độ chỉ đọc. [PLAN.md](docs/ai-reviews/factory-map/PLAN.md) · [RESEARCH_CODEX.md](docs/ai-reviews/factory-map/RESEARCH_CODEX.md) · [RESEARCH_PHASE1_CODEX.md](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md) · [defs.ts](lib/world/factory/defs.ts) · [sim.ts](lib/world/factory/sim.ts:258) · [levels.ts](lib/world/factory/levels.ts:89)

## 1. Trụ cột, vòng chơi và độ khó

| Trụ cột | Hệ quả trong một phiên |
|---|---|
| Tự đặt mục tiêu | Người chơi ghim chỉ tiêu của mình, từ giữ một bến hoạt động khi mất điện đến đứng đầu về giá trị xuất khẩu. Có thể đổi mục tiêu, dời xưởng, bán sản lượng, từ chối hợp đồng hoặc rời thị trường. |
| Quyết định dưới bất định | Bản đồ cho biết thứ đã thấy, thời điểm thấy và mức tin cậy. Quyết định khảo sát, mua bảo hiểm, thử một tuyến nhỏ hoặc đặt hàng ngay đều có hệ quả kiểm được. |
| Thế giới có tác nhân | Bầy nhiễu phản ứng với phát thải. Đối thủ AI mở mỏ, đặt hàng, đổi đối tác và tranh cảng. Những tác nhân này tương tác qua cùng hàng hóa, điện và tuyến vận tải. |
| Kỹ thuật có thể quan sát | Cổng, hàng đợi, mẻ, watt, tuổi mẫu và dòng tiền đọc được ngay tại nơi phát sinh. Người chơi lần từ triệu chứng về nguyên nhân qua các lớp Quan sát. |
| Học bằng phép thử | Hợp đồng có giả định, dự đoán, cửa sổ đo và biến thể. Người chơi sửa mô hình của mình sau khi xem số đo, kể cả khi dự đoán đầu tiên sai. |
| Độ sâu tích lũy | Nút thắt chuyển từ một ô băng sang đầu ra phụ, cân bằng điện, lịch tàu, giá bóng và độ tin cậy của cả mạng. Các hệ thống dùng lại cùng ngữ pháp sản xuất. |

| Thang thời gian | Vòng lặp | Điểm dừng tự nhiên |
|---|---|---|
| **Phút** | Nối đoạn đứt ở Bến Bình Lưu, theo kiện hàng tới bến, nhìn một điểm dồn rồi sửa hoặc lấy số đo. Sau hành động đầu, người chơi được chọn một tuyến khác, mở bản đồ hoặc nhận việc. | Kiện đầu tới bến, mục tiêu **trong 30 giây** sau khi người chơi điều khiển được. |
| **Phiên 25–90 phút** | Chọn mục tiêu → dự đoán một nút thắt → xây hoặc thương lượng → đo → đổi một giả định → lưu sơ đồ và quyết định tiếp theo. | Một tuyến được bàn giao, một giả thuyết bị bác bỏ hoặc một hợp đồng được hoàn thành. |
| **Tuần, 3–8 giờ chơi** | Đọc nhu cầu vùng, chọn chuyên môn hóa, đặt lịch giao, chuẩn bị cho một mùa bất lợi, điều chỉnh theo đối thủ và chia phần đầu tư chung. | Chốt sổ thị trường, một công trình liên đảo hoặc một ca ứng phó có số đo trước–sau. |
| **Học kỳ, 8–16 tuần** | Nhóm lập giả thuyết, vận hành mạng, luân phiên vai trò, thử biến thể và mang kết luận sang seed lạ. Người chơi dài hạn có thể tiếp tục nhiều mùa, mở vùng xa và điều hành nhiều xưởng trong cùng thế giới. | Báo cáo kiểm được bằng replay. Thế giới tiếp tục sau mốc thắng hoặc cuối học kỳ. |

Cửa vào giữ một việc dễ đọc trên màn hình nhỏ. Sau chuyến đầu, lớp giao diện lần lượt mở Kho, Quan sát và Bản đồ khi có thao tác liên quan. Mọi lớp đã có đều gọi lại được. Dải điều hướng dựa trên cách Endfield nối hướng dẫn công nghiệp với phát triển địa phương và thám hiểm. Quy mô phía sau học từ Factorio và các game có quy hoạch liên vùng. Toàn bộ tên, dấu hiệu, hình khối, bố cục giao diện, nhân vật và âm thanh được thiết kế riêng. [Hypergryph, Endfield DEV Comm](https://endfield.gryphline.com/en-us/news/7014) · [Wube, First Steps](https://www.factorio.com/blog/post/fff-342) · [GDC, George Fan về dạy người mới](https://media.gdcvault.com/gdc2012/slides/Design%20Track/Fan_George_How%20I%20Got.pdf)

### 1.1. Hợp đồng trong thế giới

- **Bến địa phương** đăng việc có ích cho hệ sinh thái. Giao đủ bộ lọc sẽ tăng dịch vụ của bến và mở nhu cầu mới. Hàng mất trên đường vẫn được trừ khỏi kho.
- **Cùng một địa điểm có khóa thử.** Người chơi chốt một revision bố cục vào bàn đo của bến. Runner dùng trạng thái lạnh, lịch và fixture cố định. Bản chấm mặc định dùng hai cửa sổ liên tiếp, mỗi cửa sổ 1.200 tick, xét cửa sổ yếu hơn. Bài xung giữ cửa sổ theo chu kỳ riêng. Bản đo tự do vẫn đọc bố cục sống.
- **Ba sao giữ ý nghĩa Phase 1.** Qua hợp đồng, đạt chỉ tiêu tối ưu và hiểu cơ chế là ba đánh giá độc lập. Vật tư `C`, mặt bằng `F`, thông lượng, độ trễ, điện và thời gian rảnh được báo theo từng trục. Phần hiểu cơ chế dùng dữ kiện mới hoặc biến thể, cho sửa dự đoán dựa trên phép đo.
- **Hợp đồng học và cam kết thương mại có hậu quả riêng.** Bài học có thể thử lại. Đơn thương mại đã nhận giữ hàng ký quỹ, lịch và trách nhiệm giao. Một bài học có thể mô phỏng chính đơn hàng ấy trong bàn thử.
- **Xưởng nghiên cứu** cho chọn bộ công nghệ và tài nguyên ban đầu, kể cả mở sẵn toàn bộ. Quyền vào bài sâu phụ thuộc sự lựa chọn của người học hoặc giáo viên. Mốc công nghệ trong thế giới sinh tồn phản ánh năng lực sản xuất của thế giới đó. [Đặc tả chấm Phase 1](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:102)

### 1.2. Preset

Mọi thời lượng dùng thời gian mô phỏng ở tốc độ ×1. `×` là hệ số áp vào thông số tham chiếu, làm tròn xuống sau khi nhân trừ khi có ghi chú. Hệ số seed ở §11 áp sau preset. Ngân sách đợt, sát thương và giới hạn director luôn được chặn tại trần đã công bố.

| Tham số | Hòa bình | Lớp học | Chuẩn | Khắc nghiệt | Nghiên cứu mặc định |
|---|---:|---:|---:|---:|---:|
| Bầy nhiễu có thực thể | Tắt | Bật | Bật | Bật | Bật |
| Chiến tranh phe trên bản đồ chính | Tắt | Tắt | AI sau tuyên chiến, PvP opt-in | AI sau tuyên chiến, PvP opt-in | Theo manifest, mặc định bật AI |
| Ân hạn bầy từ tick 0 | Vô hạn | 20 phút | 12 phút | 8 phút | 12 phút |
| Hệ số phát thải, dùng cho cả sổ đo | 1,00 | 0,65 | 1,00 | 1,25 | 1,00 |
| Ngân sách tối đa mỗi đợt, điểm | 0 | 36 | 96 | 144 | 96 |
| Dãn tối thiểu giữa hai đợt cùng căn cứ | — | 12 phút | 8 phút | 5 phút | 8 phút |
| Hệ số ngân sách đợt từ tổ | 0 | 0,50 | 1,00 | 1,30 | 1,00 |
| Khoảng giữa các lần xét mở tổ trên một vùng | — | 30 phút | 16 phút | 10 phút | 16 phút |
| Hệ số hazard phá hoại | 0 | 0,45 | 1,00 | 1,35 | 1,00 |
| Cảnh báo tối thiểu trước tổn thất, giây | — | 120 | 60 | 45 | 60 |
| Cửa hồi phục tối thiểu sau sự cố nặng | — | 12 phút | 8 phút | 5 phút | 8 phút |
| Trần áp lực đồng thời tại một căn cứ | 0 | 2 | 3 | 4 | 3 |
| Tồn lượng mỏ đầu, × | 1,40 | 1,30 | 1,00 | 0,80 | 1,00 |
| Deadline đơn hàng, × | 1,25 | 1,50 | 1,00 | 0,80 | 1,00 |
| Độ lệch nhu cầu bến tối đa quanh xu thế theo mùa | ±10% | ±12% | ±25% | ±35% | ±25% |
| Phe AI mặc định, 0–4 khi cấu hình | 3 | 3 | 4 | 4 | 4 |
| Chu kỳ xét mục tiêu mỗi phe | 400 tick | 400 tick | 200 tick | 120 tick | 200 tick |
| Nút mở rộng của planner mỗi chu kỳ | 128 | 128 | 256 | 512 | 256 |
| Hạn mức ý định mỗi phe mỗi 100 tick | 8 | 8 | 8 | 8 | 8 |
| Fog | Có, bản đồ cơ sở rõ | Có, mẫu bài được chú giải | Có | Có | Theo manifest |
| Điều chỉnh director theo hồi phục | Tắt | Có | Có trong world thường | Có trong world thường | Tắt mặc định |

**Hòa bình** có kinh tế, khảo sát, nghiên cứu và xây dựng đầy đủ. Không đẻ bầy, triển khai lực lượng thù địch, phá công trình, đóng tuyến vì thiên tai hay mất vật phẩm vì hazard. Thời tiết và triều hiện theo dạng quan sát. Hợp đồng diễn tập có thể dùng bảng mô hình và các hiệu ứng dự báo. Giáo viên có thể tắt riêng bầy, thiên tai, cạnh tranh, market debt hoặc công cụ trợ giúp. Lớp học dùng các nút này, lịch ca, tập hợp đồng và quyền nhóm trong một manifest do giáo viên kiểm soát. Đổi thiết lập giữa phiên tạo mốc luật và lượt xếp hạng mới. Phân biệt hòa bình kinh tế với một bài tập luyện áp lực là một quyết định của thiết kế này. [Wube, thiết lập sinh bản đồ và chế độ hòa bình](https://wiki.factorio.com/Map_generator)

## 2. Thế giới, sinh địa hình và vận tải

### 2.1. Quy mô bắt buộc

Ô nhà máy là đơn vị xây, đường đi và công suất. So với mốc **240 × 240 ô** của AoE II Giant trong đề bài, bản solo tối thiểu có khoảng **72,8 lần số ô**. Tỷ số diện tích lưới dùng để định cỡ; thời gian di chuyển bên dưới quyết định cảm nhận về khoảng cách.

| Cấu hình | Kích thước, ô | Chunk 32 × 32 | Đảo chính mục tiêu | Bố trí |
|---|---:|---:|---:|---|
| Solo/co-op nhỏ | **2.048 × 2.048** | 4.096 | 32–64 | 1–4 người, 0–4 phe AI. Tâm khởi đầu khác phe cách ≥600 ô theo đường biển khả thi. |
| Lớp 40 | **8.192 × 8.192** | 65.536 | 320–900 | 8 đội × 5. Cụm khởi đầu khác đội cách ≥640 ô theo đường biển khả thi, phe AI cách cụm học sinh gần nhất ≥900 ô. Năm bến cùng đội cách nhau 192–480 ô. |
| Nghiên cứu cố định | **16.384 × 16.384** | 262.144 | 1.024–3.600 | 1–40 người/bot, 0–4 phe AI, ghế thi đấu cách nhau ≥768 ô. Manifest cho phép cụm thử cân xứng. |
| Nghiên cứu mở rộng | Sinh tiếp từ vùng xuất phát 16.384² | Cấp theo nhu cầu | Phát sinh theo tọa độ vùng | Biên kỹ thuật ở tọa độ ô tuyệt đối \(2^{30}-1\). Mục tiêu lưu trữ và mô phỏng theo vùng hoạt động. |

### 2.2. Sinh địa hình tất định

1. **Sinh đồ thị vùng.** Chia thế giới thành vùng sinh 256 × 256. Theo `worldSeed`, dành trước cụm khởi đầu, đảo trung lập, cặp cảng thương mại và hành lang biển. Mỗi vùng thường có xác suất 65% chứa một tâm đảo. Tâm lệch tối đa 48 ô trên mỗi trục so với tâm vùng. Bán kính 48–108 ô. Vùng giáp biên cố định cắt theo mask biển của manifest.
2. **Sinh trong tọa độ tuyệt đối.** Dùng value noise từ hàm băm tọa độ đã định phiên bản, dải \([-1024,1024]\). Bốn octave bước lưới **128, 64, 32, 16 ô** với trọng số **8, 4, 2, 1**. Nội suy `smoothstep` fixed-point Q12. Tính \(N=\lfloor(8N_{128}+4N_{64}+2N_{32}+N_{16})/15\rfloor\). Với mỗi tâm lân cận có bán kính \(r\), tính \(h_i=1024-\lfloor1024d_i/r\rfloor+\lfloor N/8\rfloor\), dùng căn nguyên cho \(d_i\). Lấy \(h=\max h_i\), rồi áp mask hành lang và bờ cảng đã định ở bước 1.
3. **Lượng tử hóa địa hình.** `h < 0` là biển. `0–95` là bãi triều. `96–319`, `320–639` và `≥640` là ba bậc xây. Mép lệch bậc thành vách, trừ cạnh dốc được sinh theo đồ thị kết nối. Mask `noBore` dùng dải đá cứng. Bậc địa hình giữ trong save theo delta của người chơi. Chu kỳ triều đổi trạng thái tiếp cận, giữ nguyên ô và ID công trình.
4. **Sinh tài nguyên thành cụm.** Noise thưa ở bước 64 ô xác định sống quặng. Lõi cụm có nồng độ cao hơn và độ vừa vặn theo địa hình. Mỗi mỏ lưu `R0`, `R`, độ tinh khiết, tạp chất theo phân vị và số lần giao thành công. \(r_{\mathrm{mỏ}}=\lfloor r_0(350+\lfloor650R/R_0\rfloor)/1000\rfloor\) khi \(R>0\); \(r_{\mathrm{mỏ}}=0\) khi cạn. Tốc độ tính theo món/giờ và chạy qua lịch nguyên như `sourceGap`. Chỉ hạ `R` khi giao thành công. Phụ phẩm có bộ đếm cân bằng lô, không biến mất khi máng phụ đầy.
5. **Kiểm trước khi nhận seed.** Mỗi ghế có ≥1.500 ô xây liên thông trên cao, ≥384 ô trong cụm đầu, mỏ cát tối thiểu 2.400 món sau điều chỉnh, hai lối ra bến và hai chỗ cấp điện khởi đầu. Lối đi từ bến tới nguồn cát đầu ≤96 ô. Cấp đủ nguồn để chạy cụm 2 ép + 3 lắp bằng ba trạm 80 W, qua kết quả nghiệm thu của bot chuẩn. Bến hướng dẫn có nguồn dẫn đường khóa theo fixture. Seed vượt kiểm tĩnh mới chạy bot ở §11. So ghế theo chi phí tới mục tiêu, năng lực mở rộng và rủi ro cộng gộp. Xoay vòng ghế và profile AI trong nhiều ván cùng seed.

Sinh theo tọa độ cho phép hai máy dựng cùng một mép chunk độc lập với thứ tự khám phá. Công thức địa hình, sprite và camera là ba lớp riêng. Wube công bố cách biểu diễn noise và dùng điều kiện địa phương để tạo khác biệt có hậu quả giữa các hành tinh. Bài GDC của Innes McKendrick là tiền lệ về thế giới sinh liên tục cần xử lý ranh giới và khối lượng nội dung theo vùng. [Wube, Noise expressions 2.0](https://www.factorio.com/blog/post/fff-390) · [Wube, Fulgora](https://www.factorio.com/blog/post/fff-399) · [Wube, Gleba](https://www.factorio.com/blog/post/fff-414) · [Wube, Aquilo](https://www.factorio.com/blog/post/fff-432) · [GDC, Continuous World Generation in No Man’s Sky](https://www.gdcvault.com/play/1024265/Continuous_World_Generation_in__No_Man_s_Sky_)

| Vùng | Một giả định chính bị thay đổi | Quyết định nó buộc người chơi cân nhắc |
|---|---|---|
| Bến Bình Lưu | Dòng vào ổn định đủ lâu để dùng mô hình trung bình | Ghép nhịp, chia dòng, đo điểm nghẽn. |
| Eo Bậc Đá | Hai ô gần về tọa độ có thể xa về đường đi | Mặt cắt, dốc, hầm/cầu và hành lang song song. |
| Đầm Vọng Triều | Điểm lấy hàng và tuyến thấp chỉ mở theo pha | Lịch bơm, buffer và giao trước cửa sổ đóng. |
| Cao nguyên Gốm | Nhiệt và phí đổi chế độ phụ thuộc mẻ trước | Lập lịch dài hơn một mẻ và thu hồi nhiệt. |
| Bãi Dấu Tích | Cùng một lô đầu vào có nhiều dòng ra | Định giá đồng sản phẩm, lọc và tránh nghẽn đầu ra phụ. |
| Vành Dông Xa | Một cơn bão có thể đóng nhiều cảng cùng lúc | Chọn hai tuyến thực sự độc lập và đặt hàng từ vùng khác. |
| Trạm Kinh Tuyến | Lịch chuyến giới hạn dung lượng qua nhiều vùng | Đặt tải trước, gom lô và định giá trễ. |
| Nguyệt trạm Viễn Tiêu | Điện và dữ liệu về nhà máy đều bị giới hạn theo thời gian | Ưu tiên đo, lưu điện và điều khiển cục bộ khi mất tín hiệu. |

### 2.3. Vận tải đủ lớn để có ý nghĩa

`SUB=120`, 20 tick/s. Ví dụ dưới đây dùng tuyến **1.024 ô một chiều**, một phương tiện, hai đầu thông và thời gian phục vụ tính cho cả vòng khứ hồi. Mỗi đơn đi chậm theo lịch thật của tuyến. Camera và nhảy tới điểm quan sát không chuyển hàng.

| Phương thức | Tốc độ | Tải | Chi phí/điều kiện | Thời gian tới khi chạy, công suất đường mẫu |
|---|---:|---:|---|---|
| Băng thường | 6 đơn vị con/tick | 4 món/ô | 1 điểm `C`/ô trong bài Phase 1. Đất, hầm/cầu hoặc hành lang phù hợp. | **1.024 s** dẫn đầu, **240 món/phút** sau khi đầy dòng. Tồn trên tuyến dài đến khoảng 4.096 món. |
| Tàu ray | 72/tick | 480 món | Mỗi chiều dùng `4 + ceil(L/128)` đơn vị pin kéo đã nạp. Mỗi vòng có 600 tick phục vụ. Ray, ga, đặt chỗ đoạn. | **85,35 s** một chiều. Vòng 4.014 tick, **143,50 món/phút** với một đoàn. |
| Sà lan | 48/tick | 240 món | Mỗi chiều dùng `4 + ceil(L/256)` nhiên liệu. Mỗi vòng có 400 tick phục vụ. Hai bến và luồng đủ sâu. | **128 s** một chiều. Vòng 5.520 tick, **52,17 món/phút** với một sà lan. |
| Drone hàng | 96/tick | 20 món | `2 + ceil(L/256)` nhiên liệu mỗi chiều. Mỗi vòng có 160 tick phục vụ. Điểm cất/hạ có chỗ. | **64 s** một chiều. Vòng 2.720 tick, **8,82 món/phút** với một drone. |
| Cổng dịch chuyển | 20 tick giữa hai trạm đã ghép | 20 món/lượt | Hai trạm đồng thuận. Mỗi lượt rút `2.000 + 4L` J từ pin cục bộ, cộng 1 xúc tác. Chu kỳ 1.200 tick/cặp. | **1 s** sau khi có suất. **20 món/phút**, **6.096 J/lượt** ở 1.024 ô. Dùng cho hàng khẩn, giá trị cao. |

Các đơn vị pin kéo là bộ đếm năng lượng của phương tiện. Sạc một đơn vị cần 120 J, pin đủ chỗ và watt cấp. Công suất thực của nhiều tàu cùng tuyến bị chặn bởi đoạn ray, lịch cảng, băng nhập/xuất và số cổng. Một hầm/cầu Phase 1 vẫn chỉ nối hai tâm cách 2–6 ô, có chiều dài logic `d+1`, giữ mật độ và áp lực ngược. Hầm cùng cao độ. Cầu vượt tối đa một bậc. Ga liên đảo là lớp vận tải riêng. [Luật cặp vượt Phase 1](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:57)

### 2.4. Streaming và lưu

- Lưới hiện tại có khoảng **16 byte/ô** cho bảy mảng ô cơ sở. Cấp đặc tốn **64 MiB** ở solo, **1 GiB** ở lớp và **4 GiB** ở nghiên cứu, trước hàng và thực thể. Sandbox cấp trang theo sử dụng. Trang có công trình dùng mục tiêu khoảng **10 KiB/chunk** cho địa hình, chiếm chỗ và liên kết cục bộ. Vùng chỉ để đọc bản đồ có hình giảm mẫu. Ô biển chưa sửa suy ra từ seed. [Cấp mảng hiện tại](lib/world/factory/sim.ts:258)
- Client giữ tối đa **64 chunk gần + 192 chunk trung** ở iGPU, **36 + 108** ở điện thoại. Lô đồ họa, fog và cache map có ngân sách riêng. Server giữ trang tham gia mô phỏng, gặp và sửa được bằng chỉ mục. Hàng, tàu và AI vẫn có trạng thái khi mọi camera đi nơi khác.
- Chunk chưa có tác động lưu bằng seed và phiên bản sinh. Chunk đã sửa lưu delta, quyền sở hữu, kho, lô hàng, bộ đếm, epoch và sự kiện đang hẹn. Địa hình xem xa có thể dựng lại ngoài kernel. Tầng authority giữ thông tin ẩn theo quyền quan sát.
- Mốc kiểm chứng là **8–32 MiB checkpoint nén** ở tải tham chiếu 100.000 thực thể, mục tiêu **≤64 MiB** cho hai checkpoint gần nhất cộng đoạn log nóng trong local save. Lịch sử dài được phân đoạn và có thể xuất. Mốc này cần đo với bản xưởng dày và nhiều kho. Bản sao thế giới, log dài và nhánh thí nghiệm có chỉ báo dung lượng trước khi ghi.

## 3. Tiến trình, 48 vật phẩm và tỷ lệ

Nghiên cứu tiêu thụ **hồ sơ vật lý** tại trạm. Các hồ sơ có thể sản xuất, vận chuyển và mua bán. Công nghệ mở cả họ công cụ và khả năng quan sát tương ứng. Bản thiết kế thí nghiệm cho đặt công nghệ ban đầu. Hợp đồng mở chứng nhận, quyền nhận đơn chuyên môn, quyền dùng bến hoặc phòng đo của nơi đó. Giấy phép PvP, quyền xây đất chung và xác nhận bài đánh giá là điều kiện của phòng hoặc hợp đồng.

| Kỷ | Chi phí để vào, tổng một lần | Mở công cụ và khái niệm |
|---|---|---|
| **I · Nối Mạch** | Có sẵn | Băng, bộ chia, kho FIFO, nguồn đầu, ép/lắp, điện nhập môn và hồ sơ A. Dạy thứ tự, tỉ lệ, cân bằng vào–ra và watt. |
| **II · Phân Dòng** | 12 A | Tay gắp, lọc/ưu tiên, hầm/cầu, đồng sản phẩm, xưởng sửa, trụ xung, sà lan, hồ sơ B. Dạy sức chứa, nhịp phục vụ, phân luồng và chi phí cơ hội. |
| **III · Liên Kết** | 24 A + 16 B | Băng nhanh, ray và tín hiệu, sensor, điều khiển ngưỡng, thị trường vùng, hồ sơ C. Dạy đồ thị, deadlock, đo có trễ và giá biên. |
| **IV · Dự Phòng** | 32 B + 24 C | Pin, khiên, làm mát, drone, điều khiển theo lịch, bảo hiểm, hồ sơ D. Dạy độ tin cậy, tương quan, kỳ vọng và phản hồi. |
| **V · Điều Phối** | 48 C + 32 D | Trạm xa, cổng dịch chuyển, nhật ký lưu trữ, điều độ lập trình, hồ sơ E. Dạy ràng buộc liên vùng, đối ngẫu, đồng bộ và chi phí thông tin. |
| **VI · Kiểm Chứng** | 64 D + 48 E | Chốt Gương Kinh Tuyến, nhánh thí nghiệm tương đương, plug-in bài nghiên cứu, xuất trace. Dạy đối chứng, tái lập và độ bền ngoài seed đã luyện. |

### 3.1. Danh mục và đồ thị công thức

Các ID 1–8 giữ tên và ý nghĩa Phase 1. Mỗi bản ghi dưới đây là lượng **mỗi mẻ**. `t` là tick ở đủ điện. Công suất cực đại của một đầu ra là \(1200n/t\) món/phút. `OUT_CAP=2` cho từng đầu ra, `IN_MULT=2` cho lượng từng nguyên liệu. Cả hai đầu ra của một mẻ phải có chỗ. Mỗi công thức dùng tối đa hai loại đầu vào. Nước và nước mặn trong bảng là **canister tính theo món**. Mạng ống riêng ở giai đoạn mở rộng có định lượng thể tích và cổng đóng can quy đổi tường minh.

| ID | Món | Kỳ | Nguồn hoặc mẻ tạo | Tick | W | Món/phút |
|---:|---|---|---|---:|---:|---:|
| 1 | Kiện hàng `CRATE` | I | Nguồn hướng dẫn 12/phút, hoặc 2 Xơ → 1 | 60 | 40 | 20 |
| 2 | Cát thạch anh `SAND` | I | Mỏ cát | — | — | Theo mỏ |
| 3 | Lõi lọc `CORE` | I | 1 Cát → 1 | 80 | 60 | 15 |
| 4 | Bộ lọc `FILTER` | I | 1 Lõi → 1 | 120 | 40 | 10 |
| 5 | Vỏ gốm `SHELL` | I | Bãi vỏ hữu hạn | — | — | Theo bãi |
| 6 | Màng lọc `MEMBRANE` | II | 2 Lõi + 1 Vỏ → 1 | 60 | 60 | 20 |
| 7–8 | Tấm vỏ `PLATE`, Mảnh vỏ `SHARD` | II | 2 Vỏ → 1 Tấm trước + 1 Mảnh bên phải | 80 | 60 | 15 mỗi loại |
| 9 | Can nước mặn | I | Cửa lấy nước có lịch và công suất | — | — | 30–120 khi mở |
| 10 | Can nước sạch | I | 2 Nước mặn + 1 Bộ lọc → 2 | 120 | 40 | 20 |
| 11 | Quặng sắt gốm | II | Mỏ sắt gốm | — | — | Theo mỏ |
| 12–13 | Thỏi sắt gốm, Xỉ | II | 2 Quặng sắt gốm → 1 Thỏi + 1 Xỉ | 80 | 80 | 15 mỗi loại |
| 14 | Bột silica | II | 2 Mảnh → 1, hoặc 2 Cát → 1 | 120 | 60 | 10 |
| 15 | Kính đo | III | 2 Bột silica → 1 | 120 | 60 | 10 |
| 16 | Quặng đồng | II | Mỏ đồng | — | — | Theo mỏ |
| 17 | Đồng tinh | II | 2 Quặng đồng → 1 | 80 | 60 | 15 |
| 18 | Dây đồng | II | 1 Đồng → 2 | 60 | 40 | 40 |
| 19 | Rong nhựa thô | II | Bãi rong có hạn mức tái sinh | — | — | 15–60 |
| 20 | Nhựa kết | II | 2 Rong nhựa → 1 | 80 | 40 | 15 |
| 21 | Polyme | III | 1 Nhựa + 1 Silica → 1 | 120 | 60 | 10 |
| 22 | Xơ bờ | I | Ruộng xơ có hạn mức tái sinh | — | — | 15–60 |
| 23 | Viên năng lượng | II | 1 Xơ + 1 Nhựa → 2 | 60 | 40 | 40 |
| 24 | Tế bào điện | III | 1 Đồng + 1 Polyme → 1 | 120 | 60 | 10 |
| 25 | Bo mạch | III | 1 Dây + 1 Tấm → 1 | 120 | 60 | 10 |
| 26 | Đầu đo | III | 1 Bo + 1 Kính → 1 | 120 | 60 | 10 |
| 27 | Khối logic | III | 1 Bo + 1 Màng → 1 | 120 | 60 | 10 |
| 28 | Ray ghép | III | 1 Thỏi + 1 Tấm → 2 | 80 | 60 | 30 |
| 29 | Gói sửa | II | 1 Tấm + 1 Nhựa → 2 | 80 | 40 | 30 |
| 30 | Hộp xung | II | 1 Viên + 1 Dây → 2 | 60 | 40 | 40 |
| 31 | Lưới khiên | IV | 1 Màng + 1 Dây → 1 | 120 | 60 | 10 |
| 32 | Cụm bơm | III | 1 Thỏi + 1 Màng → 1 | 120 | 60 | 10 |
| 33 | Rotor | III | 1 Thỏi + 1 Dây → 1 | 120 | 60 | 10 |
| 34 | Pin trạm | IV | 2 Tế bào + 1 Dây → 1 | 240 | 80 | 5 |
| 35 | Nhiên liệu vận tải | II | 2 Viên + 1 Nhựa → 2 | 120 | 60 | 20 |
| 36 | Xúc tác gốm | III | 1 Mảnh + 1 Nước mặn → 1 | 120 | 40 | 10 |
| 37 | Cốt liệu | II | 2 Xỉ → 2 | 80 | 40 | 30 |
| 38 | Phiến lưu trữ | V | 1 Kính + 1 Logic → 1 | 120 | 60 | 10 |
| 39 | Hồ sơ A · Quan sát | I | 1 Lõi + 1 Bộ lọc → 1 | 120 | 40 | 10 |
| 40 | Hồ sơ B · Cân bằng | II | 1 Bộ lọc + 1 Tấm → 1 | 120 | 40 | 10 |
| 41 | Hồ sơ C · Liên kết | III | 1 Bo + 1 Rotor → 1 | 160 | 60 | 7,5 |
| 42 | Hồ sơ D · Dự phòng | IV | 1 Lưới khiên + 1 Gói sửa → 1 | 160 | 60 | 7,5 |
| 43 | Hồ sơ E · Kiểm chứng | V | 1 Phiến + 1 Đầu đo → 1 | 240 | 80 | 5 |
| 44 | Đèn mốc | V | 1 Logic + 1 Pin → 1 | 240 | 80 | 5 |
| 45 | Gel mát | IV | 1 Nước sạch + 1 Xúc tác → 1 | 120 | 40 | 10 |
| 46 | Thùng ghép | III | 1 Kiện + 1 Tấm → 1 | 80 | 40 | 15 |
| 47 | Servo | IV | 1 Rotor + 1 Logic → 1 | 160 | 60 | 7,5 |
| 48 | Khung chịu lực | IV | 1 Thỏi + 1 Cốt liệu → 1 | 120 | 60 | 10 |

Mỏ khảo sát có thể cấp **30–180 món/phút ban đầu** trước hệ số chất lượng và suy kiệt. Các mức tinh khiết ảnh hưởng số mẻ nào ra quặng lành hoặc lẫn dòng tạp. Ví dụ, stream cấp 60 lô/phút với độ tinh khiết 75% giao trung bình 45 quặng và 15 lô tạp/phút qua bộ tích lũy nguyên. Tạp sắt tái sử dụng ID Xỉ, tạp bãi vỏ dùng Mảnh. Độ tinh khiết ở bảng biến số là tham số địa chất trước chọn mỏ và phương pháp tách. Khu mở đầu có fixture ổn định để học tỷ lệ danh định trước.

**Ba mốc để người chơi tính rồi kiểm trên xưởng:**

- **30 bộ lọc/phút.** Hai lò ép cấp \(2×15=30\) lõi. Ba máy lắp tiêu thụ \(3×10=30\). Tổng tải \(2×60+3×40=240\) W. Ba Trạm Gió Vòm 80 W đáp ứng ở đủ gió và cùng mạng. Một tay thường 60/phút đủ đưa lượng này qua một cổng nếu nhánh sau nhận kịp. Băng cơ bản còn dư tới 210 món/phút.
- **60 màng/phút.** Ba máy dán dùng 120 lõi và 60 vỏ/phút. Tám lò ép cấp đúng 120 lõi. Nếu hai hàng dùng chung băng, lưu lượng tổng 180/phút và cần cổng phân loại phù hợp. Một tay thường 60/phút là lát cắt quá nhỏ cho toàn tuyến. Hai tay 60 chỉ đủ tuyến lõi ở trần, nên thiết kế còn phải đo độ rỗi, dồn và sai pha.
- **30 hộp sửa/phút và xử lý phụ phẩm.** Một máy tách cho 15 Tấm + 15 Mảnh/phút từ 30 Vỏ. Một máy gói dùng đủ 15 Tấm và 15 Nhựa để ra 30 Gói sửa. Một máy nghiền dùng tối đa 20 Mảnh/phút, nên chạy 75% theo vật liệu và ra 7,5 Silica/phút dài hạn. Bịt đầu Mảnh làm chính dòng Gói sửa dừng sau khi bộ đệm đầy.

Băng nhanh giữ 400/phút, tay thường/lọc 60/phút, tay dài 50/phút, kho chuẩn 24. Điện giữ `Q=1200`, cột nối Manhattan ≤6, cấp cùng cao độ ≤2, generator 80/40 W. Với `S=80`, `D=120`, tỷ lệ công `s=800`. Hai lò ép mất 120 tick/mẻ và cùng cho 20 lõi/phút. Lịch bảo trì và thời tiết đưa thay đổi vào epoch điện hoặc epoch công, giữ mẻ dở để chạy tiếp. [Đặc tả Phase 1](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:9) · [Định nghĩa recipe và điện](lib/world/factory/defs.ts:106)

## 4. Bầy Vân Rỗng, từ khuếch tán đến phòng thủ

Bầy Vân Rỗng là sinh thể hình học từ một trường dao động công nghiệp ảo. Chúng ép mạng sản xuất chọn giữa vận hành ồn, đầu tư cách ly, phòng thủ, di dời hoặc mua sản phẩm từ nơi làm tốt hơn. Người chơi thấy trường nhiễu, vết do thám và hướng di chuyển ở nhiều thang bản đồ. Mỗi bước tăng áp lực có dấu hiệu quan sát được.

Factorio tách phát thải phục vụ đợt tấn công khỏi các yếu tố tiến hóa, dựa vào nhóm đơn vị để mở tổ và dùng phân cấp trong pathfinding. Mindustry đặt đạn, sản xuất và bố trí trên cùng một bài toán giữ tuyến qua đợt. They Are Billions cho thấy bố trí chu vi và dự phòng quan trọng khi một khu vực chịu nhiều đơn vị đồng thời. Ở Mạch Nguồn, tuyến phòng thủ hiện lý do bị chọn, đường đến và yêu cầu tiếp tế. [Wube, Pollution](https://wiki.factorio.com/Pollution) · [Wube, hệ số tiến hóa](https://lua-api.factorio.com/latest/concepts/EnemyEvolutionMapSettings.html) · [Wube, mở tổ](https://www.factorio.com/blog/post/fff-445) · [Wube, pathfinding](https://www.factorio.com/blog/post/fff-317) · [Wube, đường đi và mục tiêu bầy Space Age](https://www.factorio.com/blog/post/fff-425) · [Mindustry, định nghĩa đợt](https://github.com/Anuken/Mindustry/blob/master/core/src/mindustry/game/Waves.java) · [Numantian, Survival Mode](https://numantiangames.com/News/2017-12-12-they-are-billions-update-survival-mode-available-now/)

### 4.1. Trường nhiễu

Mỗi **40 tick**, cập nhật đồng thời các chunk có nhiễu hoặc kề vùng có nhiễu. Mô hình liên tục để đọc ý nghĩa là \(\partial_t C=D\nabla^2C-\kappa C+E\). Mô hình nguyên dùng lượng trao đổi qua từng cạnh vô hướng, lấy từ cùng ảnh trạng thái cũ:

```text
F(i → j) = sign(Ci − Cj) × floor(Dij × |Ci − Cj| / 256)
Ci'      = clamp(Ci + nguồn_i − tiêu_tán_i − Σj F(i → j), 0, 65535)

Dij = Dji, mặc định 16, trong [8, 48] ở cạnh thông
tiêu_tán_i = ceil(k × Ci / 256), k trong [4, 16]
cạnh chặn hoàn toàn có Dij = 0
```

Với bốn cạnh, \(4D_{\max}+k_{\max}=208≤256\). Luồng và tiêu tán vì vậy không rút quá khối lượng cũ ở một ô, kể cả khi làm tròn. Cộng hai đầu mỗi cạnh đối dấu. Bộ đếm nguồn, tiêu tán và tràn trần giải thích chênh lệch tổng. Xưởng ở trạng thái làm việc danh định phát **24 đơn vị mỗi 40 tick** cho một lò ép, hoặc **12** cho một máy lắp. Tính theo phần công đã làm, nhân preset và tham số máy, giữ dư số nguyên giữa epoch. Một bộ tiêu âm tiêu thêm tối đa 24 đơn vị/chunk/epoch khi có 20 W đủ tải và tiêu thụ 1 can nước sạch mỗi 1.200 tick hoạt động.

**Bài đo.** Đặt một xưởng gần vách, dự đoán hướng lan và ghi tổng nhiễu. Sau đó mở một lối hoặc dời bộ tiêu âm, so đỉnh tại tổ với tổng vùng. Người học phổ thông đọc bản đồ nhiệt và thấy nhiễu có thể đến chậm. Người học sâu xuất trace cân bằng, kiểm residual biên và so sai khác khi đổi kích thước bước thời gian trong phòng nghiên cứu.

### 4.2. Tiến hóa, đợt và mở tổ

- **Tiến hóa vùng `Evo∈[0,1024]`.** Mỗi 1.200 tick sau ân hạn, tính \(u=1+\min(10,\lfloor\bar C/128\rfloor)+3n_{\text{tổ bị dẹp}}\), lấy số tổ bị dẹp trong phút vừa qua, chặn `u≤24`. Tăng `ceil((1024−Evo)×u/1024)`, chặn 1.024. \(\bar C\) là trung bình của chunk có công nghiệp hoặc tổ trong vùng đã kích hoạt trong phút trước, với mẫu số cố định trong cửa sổ. Ngưỡng 256 mở Lăng Trụ, 640 mở Diều Vệt. Người chơi giảm áp lực đợt bằng phát thải thấp dù các dạng sinh thể vẫn có thể tiến hóa.
- **Ngân sách tổ `B∈[0,300]`.** Mỗi 40 tick, cộng `max(0,floor((C−160)/16))`. Khi có `B≥24`, đường khả thi, hết ân hạn và director còn suất, lập đợt với `min(trần preset, floor(B×hệ số preset))` điểm. Nếu dưới 24 thì tích tiếp. Khóa điểm tại lịch và trừ điểm thực đã triển khai. Đợt có 1–3 nhóm đi từ tổ, xuất hiện với tuyến ước lượng sau mốc cảnh báo. Đường bị cắt thì chuyển mục tiêu hợp lệ hoặc trả phần điểm chưa dùng về tổ.
- **Mở tổ.** Mỗi vùng xét theo lịch preset. Tổ cần 40 điểm, một nhóm 4 Thoi Rỗng, ô đích cách tổ nguồn 64–192 ô theo đường khả thi, ngoài vùng bảo hộ đầu, cách tổ khác ít nhất 64 ô. Ưu tiên nơi nhiễu trung bình 80–240 và có đường lui. Qua đường tới đích, nhóm dựng tổ trong 600 tick. Người chơi có thể đánh dấu vùng, thay đường hoặc đến trước.
- **Nhịp tấn công.** Do thám → tập hợp → cảnh báo → tiếp cận → gây gián đoạn → rút hoặc tan. Mục tiêu thường là bộ phát nhiễu, cổng ngoài, relay và điện vùng. Với một căn cứ, hai điểm phát thải đồng cấp phân xử theo đường khả thi và ID. Công trình học cốt lõi ở bến xuất phát có hành lang phục hồi.

| Đơn vị | Điểm | Ổn định | Tốc độ đơn vị con/tick | Tác động |
|---|---:|---:|---:|---|
| Thoi Rỗng | 4 | 30 | 15 | 6 sát thương ổn định mỗi 20 tick khi áp sát. |
| Lăng Trụ | 8 | 60 | 9 | 12 mỗi 40 tick lên cấu kiện chắn đường. |
| Diều Vệt | 12 | 44 | 12 | 8 mỗi 30 tick ở tầm 3 ô. Đi qua nước nông, cần lối phù hợp qua vách và chịu lưới khiên. |

| Phòng thủ | Vật tư xây | Luật |
|---|---|---|
| Vách gốm | 2 Tấm/ô | 120 ổn định. Ưu tiên đóng hướng đến nút quan trọng. Cửa mở có revision và chi phí quyết định đường. |
| Trụ xung | 2 Thỏi + 2 Dây | 20 W, tầm 6 ô, 10 ổn định mỗi 20 tick đủ điện, 1 Hộp xung/lượt. Brownout tích công cho nhịp phát. Kho 24 hộp. |
| Trạm sửa | 2 Tấm + 1 Rotor | 20 W, 1 Gói sửa/40 tick, phục hồi 20 ổn định cho một cấu kiện trong tầm 3 ô. Công trình ưu tiên và đường cung ứng có thể ghim. |
| Màn khiên | 1 Lưới khiên + 1 Pin | 40 W, dung lượng 80, bán kính 4 ô. Hồi 4 mỗi 20 tick đủ điện sau 60 tick không nhận tác động. Lưới là chi phí xây. |

Hai trụ xung chạy liên tục cần **120 hộp/phút**, vừa sản lượng ba máy 40/phút, chưa tính phân phối và dồn. Mỗi trụ cần điện ổn định. Một dự trữ 30 hộp bảo đảm **15 giây** cho hai trụ nếu dây chuyền mới dừng, trong điều kiện cả hai cổng đều được cấp kịp. Một tổ hợp 24 điểm gồm sáu Thoi có 180 ổn định. Hai trụ cần ít nhất chín giây ở DPS danh định để xử lý tổng đó, trước giãn mục tiêu và thời gian vào tầm. Bài mở đầu cho thấy vì sao nhìn mỗi ô “có đạn” chưa đủ để bảo đảm cả chu vi đứng vững.

### 4.3. Pathfinding và thể hiện

Đồ thị cấp cao dùng **các thành phần đi được trong chunk** và cổng nối ở mép. Dijkstra ngược tạo flow field theo nhóm đích, lớp di chuyển và revision đường. Đoạn cục bộ tìm luồng chi tiết, dùng spatial hash ô 4 × 4 để tra vật cản và láng giềng. Mỗi đơn vị xét tối đa tám láng giềng theo khoảng cách rời rạc, phá hòa bằng ID. Điều hướng nhóm có mặt dàn đơn giản, tách pha điều hướng khỏi va chạm, đồng hồ phát xung và trừ ổn định. Truy vấn cổng thay đổi làm xếp lại công việc theo ngân sách cố định. Khi đường chưa tính xong, nhóm giữ đường còn hợp lệ hoặc đợi. Các thuật toán flow field qua tile và cổng phân cấp đã được mô tả bởi kỹ sư Supreme Commander 2 và Factorio. [Elijah Emerson, Crowd Pathfinding and Steering Using Flow Field Tiles](https://www.gameaipro.com/GameAIPro/GameAIPro_Chapter23_Crowd_Pathfinding_and_Steering_Using_Flow_Field_Tiles.pdf) · [Wube, thành phần theo chunk](https://www.factorio.com/blog/post/fff-317)

Đơn vị, công trình và đạo cụ chiến đấu đều là mô hình cách điệu. Ở 0 ổn định, đơn vị tan thành mảnh hình học mờ dần hoặc biến thành biểu tượng tĩnh trong reduced motion. Công trình ngừng hoạt động và có đường sửa hoặc tháo thu hồi. Không có người làm mục tiêu, vũ khí thực tế chống người, máu hay gore. Âm báo theo khu, có chữ và biểu tượng, giới hạn lặp, không đòi nghe âm thanh để chơi. Bản đồ không đổi màu chớp khi nhiều vùng cùng báo động.

## 5. Đối thủ AI, lãnh thổ và ngoại giao

Bốn phe bắt đầu bằng cùng quyền xây, tư cách mua hàng và bảo hộ như một ghế người chơi. Chính sách ưu tiên, sơ đồ sở trường và lựa chọn rủi ro tạo bất đối xứng. Ở phòng đối kháng cân ghế, người hoặc bot có thể chọn cùng một gói triết lý.

| Phe | Triết lý, cách mở đầu | Lợi thế khi bước tiếp theo hợp hoàn cảnh | Điểm yếu và thứ có thể học |
|---|---|---|---|
| **Hiệp Xưởng Vòm** | Đẩy công suất: mỏ → ép/lắp cân nhịp → cụm công suất lặp → ray nặng | Nguồn đều, điện dư, hàng tiêu chuẩn có cầu dài | Chậm đổi sản phẩm và chịu chi phí tài sản cố định. Hiện tại sao cụm 2:3 chọn ba nguồn 80 W. |
| **Liên Bến Cánh Buồm** | Gom tuyến: mở hai bến → thu gom sản phẩm → mua thiếu, bán dư → đặt trước sức chở | Đảo chuyên môn, nhu cầu lệch thời điểm, có nhiều đối tác | Phơi nhiễm cảng đóng và biến động giá. Xem báo cáo vòng tàu và giá giao tận nơi. |
| **Hội Gốm Cố Kết** | Giữ dịch vụ: tồn dự phòng → điện tách mạng → vành sửa chữa → mở mỏ chắc chắn | Thiên tai nối tiếp, công việc cần độ tin cậy, hành lang tranh chấp | Vốn lưu động và vật liệu ban đầu cao. Thấy chi phí biên của tăng mức phục vụ. |
| **Viện Đo Lạch** | Thu hẹp bất định: lấy mẫu → lab nhỏ → nhiều nhánh vật liệu → điều độ theo dữ liệu | Tạp chất biến đổi, giá khó dự báo, bài khoa học | Ít hàng tiêu chuẩn lúc đầu, dễ bỏ lỡ thời điểm thị trường. Xem quyết định trước và sau khảo sát. |

AoE II cho phép viết luật và điều kiện AI qua bộ hướng dẫn Computer Player Strategy Builder, cùng XS dùng cho các chức năng kịch bản. AoE IV công bố giao diện script điều khiển hành vi trong Crafted Maps và các thay đổi ưu tiên kinh tế của từng nền văn minh. Việc chia lao động cho tài nguyên, đổi quỹ dự trữ để lên đời, chở hàng và cống nạp là nguyên lý tham chiếu. Kiến trúc dưới đây là thiết kế cho nhà máy này, dựa trên những giao diện và ví dụ được công bố. [Ensemble Studios, Computer Player Strategy Builder Guide](https://userpatch.aiscripters.net/CPSB.pdf) · [Forgotten Empires, XS](https://www.forgottenempires.net/age-of-empires-ii-definitive-edition/xs-scripting-in-age-of-empires-ii-definitive-edition) · [World’s Edge, economy](https://www.ageofempires.com/learn-to-play/military-and-economy-aoe2/) · [Ensemble Studios, sổ tay AoE II về trade và tribute](https://manuals.plus/m/bede02f48ca7b2aae252168379555520636b871dcd6c6fdba8ba2766ea0186e2.pdf) · [World’s Edge, mô tả nền văn minh](https://www.ageofempires.com/civilizations/) · [AoE IV Crafted Maps](https://support.ageofempires.com/hc/en-us/articles/4437502402068-Scripting-for-Crafted-Maps) · [AoE IV, ưu tiên AI và lựa chọn lên đời](https://www.ageofempires.com/news/ageiv_seasonfour_update_60878/)

### 5.1. Kiến trúc quyết định

```text
Quan sát theo quyền + tuổi mẫu
          ↓
Ước lượng cầu, tồn, tuyến, khả năng cạnh tranh
          ↓
Utility chọn mục tiêu → HTN phân rã → tìm bố cục / điều độ
          ↑                               ↓
Bản đồ ảnh hưởng ← kết quả         Ý định như người chơi
```

1. **Utility.** Đưa năm trục về 0–1.000. Điểm mặc định là `(300×thiếu_hàng + 250×lợi_ích + 200×độ_tin_cậy + 150×mục_tiêu_phe + 100×giá_trị_thông_tin)/1000`, trừ chi phí cơ hội quy đổi tối đa 300 và trừ 80 nếu đổi kế hoạch chưa tới điểm bàn giao. Đối thủ xét sản xuất, khảo sát, dự trữ, mua, mở lãnh thổ, sửa, bảo vệ và đàm phán. Phe ưu tiên `mục_tiêu_phe` theo bảng trên.
2. **HTN và build order.** `Giao30BộLọc → có cát, có điện, ép 30, lắp 30, vận tải đủ, chạy thử`. Chọn mẫu cụm có cổng hợp lệ, đặt vật tư, giữ ô và đường nối. Khi mỏ hụt hoặc lệnh thua một lần đặt trùng, kế hoạch thử đường khác hoặc thương lượng đơn hàng. Planner lưu frontier và tiếp tục theo số nút quy định, nên kết quả độc lập tải CPU.
3. **Phân bổ kinh tế.** Dự báo chân trời 5 phút. Với món \(i\), `deficit_i = max(0, đơn_đã_hứa + tồn_mục_tiêu − tồn_khả_dụng − hàng_đang_đến_đúng_hạn)`. Chọn số máy, kíp bảo trì và lượt ga bằng hệ số công suất/điện/đất chuẩn. Biến liên tục trong LP nội bộ cung cấp cận và giá bóng. Lệnh thực dùng số máy nguyên, chạy kiểm khả thi và cân cả đồng sản phẩm. Kế hoạch mở đầu tham chiếu cho Hiệp Xưởng chia đầu tư **35% khai thác, 25% gia công, 20% điện, 10% logistics, 10% dự trữ**, rồi tái phân bổ khi tỷ lệ sử dụng và tồn dự báo thay đổi.
4. **Bản đồ ảnh hưởng.** Mỗi 100 tick ở vùng đang xét, cập nhật độ dễ tiếp tế, nguy cơ, giá trị dịch vụ và quyền tiếp cận. Giá trị cuộc chạm trán giảm khi thông tin cũ và khoảng cách đường đi tăng. Phe dùng mốc đã quan sát, bộ đếm chuyến và cảm biến mua được. Khó hơn có plan horizon tốt hơn, nhiều nút hơn và biết đầu tư trạm quan sát. Công suất máy, tiền và luật fog giống người chơi.
5. **Tất định.** Khóa thứ tự `(tick, phe, mục_tiêu, ứng_viên)`. Tie-break dùng khóa nguyên và dòng random riêng nếu luật yêu cầu bốc thăm. Chọn kịch bản `ruleset` và chính sách trước khi chạy. Lưu trạng thái ràng buộc, quan sát trễ, lựa chọn đang treo và khóa RNG.

Utility curve cho chọn mục tiêu, HTN cho tiền điều kiện và flow field cho nhiều đơn vị là ba tầng riêng. Dùng những mô hình nhỏ giúp bot tự giải thích được, chẳng hạn “đổi sang mua Vỏ vì giá giao tận nơi thấp hơn chi phí tự khai thác trong cửa sổ 5 phút.” [GDC, Mark và Dill về utility](https://media.gdcvault.com/gdc10/slides/MarkDill_ImprovingAIUtilityTheory.pdf) · [Guerrilla Games, hạ tầng AI phân cấp](https://www.guerrilla-games.com/read/killzone-2-multiplayer-bots) · [Guerrilla Games, HTN và ảnh hưởng chiến thuật](https://www.gameaipro.com/GameAIPro/GameAIPro_Chapter29_Hierarchical_AI_for_Multiplayer_Bots_in_Killzone_3.pdf)

### 5.2. Quyền đất, quan hệ và thắng lợi

- **Claim.** Trạm cắm mốc giá 6 Khung hoặc gói trạm đầu tương đương, claim một chunk 32 × 32 nối mạng tiếp tế. Cần 1.200 tick duy trì beacon với đủ quyền và vật tư trước khi xác lập. Các claim đồng thời được xếp theo đặt chỗ công khai, tick và thứ tự vòng ghế. Đất công, hành lang bến chung và vùng bảo hộ có template riêng. Phí duy trì vượt quota đất cơ bản công bố trước theo diện tích ngoài mạng dịch vụ.
- **Quan hệ.** Trung lập cho buôn bán theo tuyến được cấp. Liên minh cho quyền tiếp cận chia theo hợp đồng và quyền chia sẻ dữ liệu đã đồng ý. Chiến tranh bắt đầu sau **6.000 tick** báo trước trong phòng cho phép, áp vào hạ tầng tranh chấp. Thỏa thuận ngừng bắn kéo dài ít nhất **12.000 tick**. Lịch lệnh ghi toàn bộ thay đổi quyền. Chuyển quan hệ khi hàng đang đi dùng điều khoản đường về, hàng trong escrow và quyền qua đã ký.
- **Trade và cống nạp.** Phe mở chuyến chở hàng thật. Giá chào gồm giá xuất bến, giá chỗ, phí và thời gian. Cống nạp là chuyển một chiều theo cam kết, có thể dùng hàng hoặc xu. Phí xử lý chuẩn 2% giá trị quy ước, mức tối thiểu 1 xu khi có giao dịch trả phí. Cống nạp tiền ghi hai sổ. Cống nạp vật tư được ghi giao khi hàng tới.
- **Quân sự.** Hộ tống drone, phong tỏa cổng tranh chấp, bảo vệ đường sửa và giành nút tiếp tế là những lựa chọn chính. Mua quyền qua, bảo lãnh trung lập hoặc vượt đối thủ về độ đúng hạn đều có thể giành phần thưởng vùng. Doanh nghiệp AI có thể phá sản và mất quyền mở rộng từ cạnh tranh kinh tế. Bến công bảo đảm nguồn phục hồi theo giá cao và hạn mức thấp.
- **Đối thủ như lời giải mẫu.** Scout xem được vật thể và đầu mối đang quan sát. Đối tác có thể cấp quyền xem tại một xưởng mẫu. Một bản kế hoạch đã kết thúc có thể được công bố dưới dạng blueprint + số đo + lý do lựa chọn. Màn so sánh đánh dấu điều kiện mà lời giải AI dựa vào, rồi mời thử nó dưới 80 W thay cho 240 W. Dữ liệu chiến thuật đang hoạt động thuộc quyền quan sát tương ứng.

## 6. Thiên tai, dự báo và dự trữ

### 6.1. Mô hình

Mỗi vùng hoạt động có một trạng thái `Êm/Gió/Bão/Nóng`, cập nhật mỗi **600 tick**. Dòng cơ sở trên mẫu số 1.000:

| Hiện tại → kế tiếp | Êm | Gió | Bão | Nóng |
|---|---:|---:|---:|---:|
| Êm | 920 | 50 | 20 | 10 |
| Gió | 250 | 670 | 70 | 10 |
| Bão | 100 | 250 | 650 | 0 |
| Nóng | 80 | 10 | 0 | 910 |

Với **chuyển vào** Bão/Nóng từ trạng thái khác, nhân xác suất theo hệ số hazard preset và hệ số seed của thời tiết, rồi điều chỉnh phần tự lưu của hàng để tổng giữ 1.000. Cửa sổ báo trước phụ thuộc tick dự kiến gây tác động. Mô hình dùng LUT ngưỡng nguyên, dòng random theo `(seed, vùng, epoch, biến cố)`. Triều dùng LUT 1.024 pha, chu kỳ **8/12/16 phút** và sai khác pha theo bờ. Nước dâng do bão cộng với triều, vì vậy rủi ro ngập và đóng luồng có tương quan.

Động đất dùng nhịp nguy cơ Poisson tại vùng vách. Trên khoảng \(\Delta t\) phút, \(P(\text{ít nhất một ứng viên})=1-e^{-\lambda\Delta t}\). \(\lambda\) chuẩn **0,015/phút/vùng** ở vùng có đứt gãy. Trong kernel, mã hóa ngưỡng bằng bảng cho \(\Delta t=0,5\) phút. Mức xiêu, quá tải và tác động cộng dồn chọn theo trạng thái quan sát. Director duyệt ứng viên trước khi lên lịch ảnh hưởng. Dự báo công khai dùng cùng mô hình đã tính cửa hồi phục, để xác suất hiển thị có thể kiểm bằng tần suất.

| Biến cố | Luật tác động thử nghiệm | Giảm thiệt hại |
|---|---|---|
| Bão | Biên gió chuẩn −40% điện gió vùng, cộng 1–3 bậc nước theo seed. Đóng bến có ngưỡng phơi nhiễm vượt mức khi tới lịch. Chuyến đang trên biển chuyển sang neo an toàn đã định. | Bến khuất gió, pin, hợp đồng tuyến thay, kho trên cao. |
| Triều và ngập | Khi mực nước vượt cốt ô, tuyến thấp được báo giờ đóng. Ngập gây dừng thiết bị mặt nước và giảm công suất ga có thiết bị nổi ở trần 50%. | Đê mô-đun, bơm 20 W và 1 Cụm bơm, đường cao hoặc bến thích nghi. |
| Rung bậc đá | Tối đa 20% ổn định mỗi cấu kiện bị đánh dấu trong footprint của một lần. Cầu yếu hoặc thiết bị đã hư có thể dừng sau hạn cảnh báo. | Gia cố bằng Khung, cảm biến rung, ngắt tải trước hạn, tuyến dự phòng. |
| Nắng nóng | Công gia công của máy nóng chưa làm mát nhân `0,75`; dùng tích lũy công nguyên từ cùng epoch. Wear tăng 2× trong cùng trạng thái. | Mỗi máy làm mát cụm giá 1 Cụm bơm + 1 Khung, 20 W, 1 Gel mỗi phút hoạt động. |
| Xung lưới | Khi thay đổi cấp >30% trong 100 tick, một lưới phơi nhiễm có hazard chuẩn 0,02 mỗi lần đủ điều kiện, có hồi chiêu 6.000 tick. Trip một nhánh 200–600 tick theo cấu hình. | Bộ ngắt, chia mạng bảo vệ, pin và chuyển tải theo mức ưu tiên. |

Giá trị dự báo ghi **sự kiện, vùng, chân trời và thời điểm cập nhật**, ví dụ “Xác suất bến Đông đóng trong 10 phút là 35%. Hai tuyến phụ có chung đoạn cửa biển.” Người chơi xem biểu đồ tần suất thực theo nhóm dự báo, chấm \( (p-y)^2 \) qua nhiều dự báo và thấy lúc cảm biến sai. UI có đường đồng mức tĩnh, hình họa nước mờ, số tick tới hạn, biểu tượng có nhãn và chế độ giảm chuyển động. Sét dùng hình báo trước và âm thanh hoặc chữ tùy chọn. Mục tiêu nội bộ là **không có chớp do hiệu ứng**, kiểm cả tổng khung hình trong tình huống đồng thời, trên mọi mức chất lượng. [NOAA, hướng dẫn kiểm chứng dự báo xác suất](https://www.weather.gov/media/owp/oh/rfcdev/docs/EVS_MANUAL_V1.0.pdf) · [W3C, WCAG 2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html) · [W3C, hoạt ảnh do tương tác](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)

### 6.2. Kinh tế phòng hộ

Bến bảo hiểm niêm yết mức khấu trừ, nguyên nhân được bảo hiểm, trần chi và quỹ. Ví dụ, với xác suất 5% mỗi cửa sổ và mức bồi thường 50 xu, giá trị bồi thường kỳ vọng là 2,5 xu. Hợp đồng giá 3 xu có thể hợp lý với đội chỉ còn 45 xu dự trữ. Quỹ bị giới hạn tổng bồi thường có thể thanh toán trong cùng vùng. Phần đã bán khóa tiền bảo đảm theo stress test tương quan. Kho dự phòng, tuyến thay và bảo hiểm là ba khoản đầu tư có thể phối hợp. Bảo hiểm là hợp đồng bù tổn thất có chứng từ, tối đa bằng thiệt hại đã xác minh. Không có cá cược, loot box, mua tiền thật để tăng sức mạnh hoặc phần thưởng bằng tiền thật.

## 7. Kinh tế, cạnh tranh và công bằng

### 7.1. Thị trường định kỳ

- Bến phân phối đặt nhu cầu cho nước, vật liệu sửa, linh kiện, dữ liệu và công suất giao. Nhu cầu cơ sở tùy vùng, dịch vụ người chơi đã xây và lịch bến. Sản phẩm thiết yếu vẫn có đơn nhỏ ổn định, sản phẩm ít thiết yếu có nhiều mùa. Tiền bến có ngân sách trong manifest theo kỳ. Hợp đồng lớn cần đối tác hoặc quỹ có thu.
- Mỗi thị trường khu vực khớp lệnh **120 tick/lần**. Lệnh mua có giới hạn giá và tiền ký quỹ. Lệnh bán có giá sàn và hàng đã giữ. Chọn mức giá tối đa khối lượng khớp. Trong khoảng hòa, tối thiểu lệch cung–cầu chưa khớp, rồi chọn gần giá tham chiếu nhất, sau đó chọn giá thấp hơn. Ưu tiên giá tốt hơn. Cùng giá tại mép thiếu cung/cầu chia phần nguyên theo tỷ lệ và phần dư lớn nhất, hòa luân phiên ghế.
- Đường cầu bậc đi xuống và đường cung bậc đi lên hình thành từ chào giá. Đơn giản cho phòng lab, \(P_d(q)=\max(2,12-\lfloor q/10\rfloor)\) và \(P_s(q)=4+\lfloor q/10\rfloor\), với `q` là chỉ số đơn vị đếm từ 0. Thỏa \(P_d≥P_s\) cho các đơn vị 0–49. Đơn vị 50 thấy giá mua 7 và giá bán 9, nên lượng cân bằng là **50** theo bước giá này. Người học dịch đường cung xuống một bậc và kiểm thanh khoản thay đổi.
- Phòng mở dùng sổ giá theo thị trường. Ví dụ, chào bán 40 ở 5 xu và 20 ở 8, chào mua 30 ở 11 và 20 ở 9. Có **50** giao dịch và cận giá từ 8 đến 9. Giá tham chiếu 8 cho giá thanh toán 8 xu. Kho đóng dấu quyền sở hữu và hàng chỉ tính giao dịch hoàn tất khi tới bến đã thỏa thuận. Phí venue chuẩn 1%, mức tối thiểu 1 xu trên giao dịch có phí, hiển thị trước.
- Giá tham chiếu dùng trung vị của 15 phiên có giao thực, sau đó điều chỉnh theo mùa đã niêm yết. Cầu, tồn và giá ở các cảng khác nhau. Thời gian chuyển tải và chi phí tuyến tạo cơ hội chênh giá có thật. Ràng buộc escrow, hàng đã có, chân trời giao và chi phí vận tải chặn cung ảo. Đối với hợp đồng vận tải, hạn được tính từ dự báo công suất và khoảng cách, có buffer rồi nhân hệ số preset.

Anno đặt nhu cầu dân cư, AI và thương mại giữa các vùng vào cùng hệ sản xuất. Thí nghiệm thị trường của Holt cho một mẫu bài học về khám phá giá. Thí nghiệm của Sterman cho thấy người chơi có thể đánh giá sai đường phản hồi và hàng đang đi. Vì vậy UI tách tồn tại kho, tồn trên đường, lượng đã cam kết và chính sách đặt hàng. [Ubisoft, Anno 1800](https://www.ubisoft.com/en-us/game/anno/1800) · [Anno Union, cách đáp ứng nhu cầu](https://www.anno-union.com/devblog-fulfil-needs-your-way/) · [Holt, Trading in a Pit Market](https://www.aeaweb.org/articles?id=10.1257/jep.10.1.193) · [Sterman, Misperceptions of Feedback in Dynamic Decision Making](https://www.sciencedirect.com/science/article/pii/0749597889900411)

### 7.2. Hợp đồng và chấm

Hợp đồng ghi món, lượng, deadline, cổng nhận, dải chất lượng, giá, phí trễ, cửa sổ đo và quyền force majeure. Ví dụ, 120 Bộ lọc, giao trong 12 phút, 8 xu/món, trần trễ 25% giá trị phần chưa giao. Có thể giao từng phần. Delay được báo bằng lịch và bảng hàng đang trên đường. Bài kỹ thuật đã khóa layout giữ `C`, `F`, thông lượng, `T_first`, `P95`, J/món và trạng thái máy Phase 1.

Điểm cạnh tranh đo theo cửa sổ 60 phút hoạt động, dùng giá quy ước `p*` cố định cho cohort, chuẩn hóa mỗi chỉ số 0–100 theo manifest:

| Trục | Chỉ số kiểm được |
|---|---|
| **`G` · Giá trị đầu ra** | Tổng `p* × lượng dịch vụ hoặc hàng cuối đã xác minh`, trừ giá chuẩn đầu vào trung gian nhập từ ngoài ranh giới khi chấm gia tăng. Với điểm cả phòng hợp nhất sổ, giao nội bộ và cùng một lô bán vòng bị triệt tiêu. Phần giá trị dùng cho đích thắng chịu quota cầu công bố. |
| **`E` · Hiệu suất** | J, vật tư xây phân bổ và tỷ lệ phục vụ cùng mục tiêu. Điểm hiệu suất chỉ có giá trị xếp hạng khi đạt ≥80% nhu cầu đích. |
| **`N` · Phát thải** | Nhiễu tạo trên mỗi đơn vị giá trị thực giao, xác định nguồn phát và quyền ghi giảm nhờ xử lý. Mức phát thải tuyệt đối vẫn hiện trên sổ vùng. |
| **`R` · Chống gián đoạn** | Phần dịch vụ giao đúng hạn trên các cửa stress công bố, kèm thời gian hồi phục và mức tồn khi chạm đáy. |
| **`K` · Cộng tác** | Tỷ lệ đúng hạn có xác nhận từ đối tác, đóng góp có ích vào công trình chung, nghiệm thu vai trò ở lớp. Bồi thường và chuyển xu nội bộ không tạo điểm. |

Mùa xếp hạng dùng điểm tổng `0,35G + 0,20E + 0,15N + 0,20R + 0,10K`, đi kèm bảng Pareto từng trục. Mốc lớp lọc theo `class / seed / ruleset / preset / trợ giúp / ghế hoặc vòng đổi ghế`. Mặc định học sinh thấy tiến bộ của bản thân, mốc đội và lời giải ẩn danh. Phân vị công khai cần ≥30 người có kết quả hợp lệ như đặc tả Phase 1. Người học có thể cạnh tranh với bản thân, đội khác hoặc AI theo chính sách của giáo viên.

### 7.3. Công bằng và xác minh

- Phòng lớp ưu tiên hợp tác trong đội, mục tiêu lớp chung, tự nguyện vào giải đấu kinh tế ngắn. Hỗ trợ khai cuộc có thể cấp **150% thời hạn**, thêm một kho 24 và một lần đặt lại bố cục trong bài tập. Kết quả có khóa chính sách hỗ trợ. Ghép đội theo kinh nghiệm với luân phiên người điều khiển và người kiểm chứng. Khung tham chiếu đo khả năng chuyển giao của từng cá nhân bằng bài ngắn sau buổi.
- Phòng cạnh tranh dùng cùng tuổi trận, seed đã cam kết, quyền quan sát và ngân sách hành động. Xoay ghế trong loạt. Quyền PvP ghi từ lúc vào, phạm vi tranh chấp có thể xem. Thắng bằng kinh tế giữ giá trị ngay cả khi bật quân sự.
- Room Node là authority. Client gửi ý định. Server xác thực quyền, chi phí, revision và khóa escrow, rồi ghi `(tick, seq, clientCmdId)`. Replay trên runner đúng phiên bản để xác minh trường hợp nộp điểm, hàng giao, hạn và mục tiêu. Từ chối điểm khai báo từ client. FNV dùng gỡ lệch, digest mạnh dùng xác minh artifact. Bản solo chỉnh sửa, seed công khai với toàn terrain hoặc nhánh what-if có quyền đọc rộng dùng bảng riêng. Fog của phòng phụ thuộc dữ liệu server cấp, gồm dữ liệu trong gói kết nối lại.
- Nghiên cứu hợp tác ở nhóm tuổi đầu vị thành niên ủng hộ mục tiêu liên đới và quan hệ bạn học tốt hơn trong nhiều bối cảnh. Dùng kết quả đó để chọn mặc định hợp tác và kiểm lại bằng nghiên cứu tại lớp. Meta-analysis về serious games cũng hỗ trợ đo kèm hoạt động hướng dẫn và luyện tập lặp. Điểm chơi, cảm giác hứng thú và điểm bài chuyển giao được ghi riêng. [Roseth, Johnson và Johnson, meta-analysis](https://pubmed.ncbi.nlm.nih.gov/18298270/) · [Wouters và cộng sự, serious games](https://research-portal.uu.nl/en/publications/a-meta-analysis-of-the-cognitive-and-motivational-effects-of-seri/)

## 8. Đích thắng và endgame

Sandbox có thể theo nhiều đích thắng cùng lúc. Người chơi chốt manifest mục tiêu khi bắt đầu giải đấu hoặc chọn cột mốc trong thế giới mở. Hoàn thành cột mốc lưu một bản chứng nhận có thể replay và công trình tiếp tục hoạt động.

| Đích | Điều kiện gốc đề xuất | Con đường |
|---|---|---|
| **Kinh tế · Mạng Bến Tin Cậy** | `G≥80`, `R≥85`, cung cấp ≥80% nhu cầu của 3 bến độc lập, qua **3 cửa 20 phút liên tiếp**. | Tự sản xuất, trading, chuyên môn hóa hoặc consortium có hợp đồng dài. |
| **Lãnh thổ · Vành Đai Tiếp Tế** | Duy trì quyền và dịch vụ ở **5/8** nút chiến lược trong **18.000 tick**, ít nhất hai đường tiếp tế độc lập. | Claim, mua quyền phục vụ, liên minh hoặc kiểm soát bằng drone tại vùng đã opt-in. Hòa bình có route thắng ủy quyền dân sự. |
| **Khoa học · Gương Kinh Tuyến** | Tích 240 Khung + 120 Pin + 120 Đèn mốc + 60 Hồ sơ E. Duy trì 600 W được cấp tại trạm và hai uplink khác tuyến trong 12.000 tick. Chạy hai thử nghiệm khác seed và khai báo một dự đoán có số đo kiểm. | Tối ưu module, mua vật liệu, tự động hóa, khảo sát hoặc chia công đoạn liên đảo. |
| **Cộng tác · Lưới Phục Hồi** | Mặc định lớp 8 đội, giao 800 Can nước + 400 Gói sửa + 240 Khung ở bốn bến trong 60 phút hoạt động, mỗi bến đạt ≥80% phần phân bổ. Mỗi đội có ít nhất một đóng góp được nghiệm thu. | Sản xuất, điều phối tồn kho, bảo trì, dự báo, vận tải, mentoring hoặc kiểm chứng. Phân loại nhiệm vụ để giáo viên ôn kỹ năng riêng. |

Một pin trạm sản xuất 5/phút mỗi máy. Hai máy làm 120 pin trong 12 phút sau khi đầu vào ổn định. Một máy Hồ sơ E cần 12 phút cho 60 hồ sơ. Điều kiện công suất megaproject đòi ít nhất tám nguồn 80 W danh định nếu dùng toàn Trạm Gió Vòm, và thêm dự phòng gió nếu có thời tiết. Tốc độ tích hàng, lắp trạm và chạy thử là ba phần độc lập theo log.

**Prestige và New Game+.** Mang theo dấu mốc, cách trình bày, sơ đồ, notebook và thống kê năng lực. Quỹ sản xuất, kho và đất khởi đầu theo seed mới. Mùa mới đổi địa lý, điều kiện bảo hiểm, cơ cấu cầu hoặc ràng buộc hoàn thành. Thế giới cũ giữ được để quay lại. Người chơi dài hạn có thể lập nhiều mạng độc lập, đo lại qua mùa, thương lượng liên vùng và thi theo từng mục tiêu Pareto.

**Nghiên cứu.** API headless `reset(manifest)`, `observe(actor, scope)`, `apply(intents)`, `step(n)`, `checkpoint()` và `exportTrace()` dùng cùng validation, tick và hiệu ứng. Bot thi nhận schema observation có fog, ngân sách input mỗi 100 tick, cùng seed phân thành tập luyện và tập giữ kín. Mỗi run kèm digest engine, ruleset, generator, policy, seed cam kết, ghế, phiên bản observation, action log và bản ghi đo. Thử cùng chính sách trên ≥2 máy, công bố khoảng tin cậy theo seed, win matrix và thất bại. Quyền đọc trạng thái thật và phân nhánh tương lai cấp cho công việc nghiên cứu được gắn cờ qua manifest.

## 9. Kernel, dữ liệu và ngân sách

### 9.1. Quy ước authority

| Pha tick | Hành động tất định |
|---|---|
| 1. Lệnh | Áp lệnh người/AI đã chốt theo seq. Đặt cả cặp, đường nhập có tiền và giao dịch song phương dùng validate → giữ chỗ → commit nguyên tử. |
| 2. Epoch | Chốt terrain, quyền, cổng, revision mạng điện và quy tắc mùa đến hạn. Dựng lại vùng dirty, cập nhật công máy theo epoch cũ tới đúng biên. |
| 3. Lịch | Bật timer, vé bến, ETA, wake và thay đổi công đã đến hạn theo `(tick, phase, id, generation)`. |
| 4. Xưởng | Thực thể theo thứ tự ổn định rồi transport line theo khóa ổn định. Giữ quy tắc đánh thức cùng tick/tick sau của Phase 1. |
| 5. Di chuyển và tác động | Tàu/drone, nhóm, phát xung, trừ ổn định, sửa, nhận/trả hàng theo thứ tự ổn định. Tác động đổi cổng đưa vào epoch kế tiếp. |
| 6. Vùng và quyết định | Cộng vận hành, đến nhịp thì cập nhật trường nhiễu, khí tượng, thị trường, ảnh hưởng và planner. AI đưa ý định vào pha lệnh sau. |
| 7. Chốt | Cập nhật đồng hồ, cursor phân xử, bộ đếm đo và delta quan sát. Hash theo mốc. Snapshot chỉ lấy tại điểm đã chốt. |

ID ổn định gồm `id` và `generation`. Tick dài dùng số nguyên an toàn hoặc cặp từ 32 bit, tránh phép bitwise trên tick dài. `sourceGap` vùng dài dùng accumulator phần dư để tránh tích `n×72.000` tăng vô hạn. RNG chia dòng theo domain và khóa địa lý. Mọi giá trị authority dùng nguyên, gồm vận tốc, lô hàng, phân bổ tiền và trạng thái thời tiết. Lượng tam giác, nội suy góc và shader có thể dùng số thực ở trình vẽ.

| Hệ | SoA và lane công việc |
|---|---|
| Chunk và lãnh thổ | Sparse pages theo tọa độ. `cellEnt`, `height`, `terrainFlags`, `claimId`, bitset `seen/current`, đê/cạnh dốc. Đồ thị đảo và metadata cảng riêng. |
| Logistics | Ring/paged deque khoảng cách, chỉ mục tap, span qua chunk, kho theo loại, cursor phân xử và reserved cargo. Mốc chunk không thêm tick cho món. |
| Điện và hao mòn | Component `S,D,s` và cờ load, timer công còn lại, lịch pin, wear trên công tích lũy và xác suất kiểm theo mẻ. Ngắt cạnh rebuild phần đồ thị liên quan. |
| Đơn vị và xung | `owner, groupId, pos, vel, stability, nextAction, target, generation`. Xung có timer tác động hoặc projectile SoA cho hiệu ứng có đường bay. Render không quyết định trúng. |
| Môi trường | `C`, delta, nguồn, tiêu tán, epoch khí hậu, trạng thái bến và lịch biến cố. Frontier active do trạng thái vật lý, không do camera. |
| AI, giá, ngoại giao | Quan sát theo phe, frontier planner, job intent, lệnh giá, escrow, chuyến, treaty và sổ cái. Sparse set theo loại, pool riêng cho sổ thị trường và các bến. |
| Đo và học | Counters theo biên và thời gian, life cycle sự kiện, lịch hợp đồng, dấu dữ liệu, sample đã cho xem. Truy dấu full item bật theo phạm vi bài hoặc run thí nghiệm. |

**Chạy xa vẫn đúng luật.** Công trình đứng yên ngủ và có wake. Chuyến biển đi xa lưu ETA và lô đang chở. Điểm lên tàu, ra cảng, qua vùng khóa, gặp đối thủ và sự cố vẫn có sự kiện lịch; nếu có tương tác, tính vị trí nguyên từ hành trình hiện tại và chuyển sang xử lý theo tick. Vùng sơ khai chỉ sinh terrain khi cần. Hành động đầu tiên có hiệu ứng vật lý kích hoạt vùng theo tick authority. Khí hậu vùng theo seed và epoch đã định, thời điểm camera thấy vùng không tham gia bốc thăm. Khi biên nhiễu tới chunk mới, lập trang môi trường và lịch cập nhật. Các tối ưu phải qua phép so với executor tham chiếu, gồm trường hợp cầu đổi revision giữa chặng.

### 9.2. Tải tham chiếu và tiêu chí

Fixture bắt buộc có **100.000 thực thể**, gồm **70.000 ô băng**, **20.000 máy**, **10.000 loại khác**, băng chứa đến **280.000 món**, **2.000 đơn vị** và các thao tác gây dirty topology ở cạnh chunk. Thử cả phân bố bình thường, 2.000 đơn vị tập trung và tải đi qua đồng thời các biên điện/thị trường/bão. `PLAN.md` ghi số đo cũ khoảng 0,24 ms/tick trên Worker ở thử tải nhỏ hơn trên Iris Xe, và kết quả điện thoại khi giả lập kích thước trên laptop. Mốc dưới đây là tiêu chí nghiệm thu mới. [Kết quả Phase 0](docs/ai-reviews/factory-map/PLAN.md:85) · [Ngân sách Phase 1](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:505)

| Hạng mục p95 | iGPU, Worker solo | Điện thoại tầm trung, Worker solo | Room Node, 1 phòng tải chuẩn |
|---|---:|---:|---:|
| Lệnh, topology, điện | 2,5 ms | 4 ms | 6 ms |
| Xưởng, băng và vận tải | 3,5 ms | 5 ms | 6 ms |
| Nhóm, pathfinding, tác động | 2 ms | 3 ms | 3 ms |
| AI và ảnh hưởng | 1,5 ms | 2 ms | 3 ms |
| Vùng, thị trường, director | 1 ms | 2 ms | 2 ms |
| Delta, journal và số đo | 1 ms | 2 ms | 2 ms |
| Dư | 3,5 ms | 4 ms | 3 ms |
| **Tổng mục tiêu tick** | **15 ms** | **22 ms** | **25 ms** |
| Cổng p99 trong stress kéo dài | <45 ms | <49 ms | <49 ms |
| Bộ nhớ kernel + cache chạy, đỉnh | ≤128 MiB | ≤96 MiB | ≤256 MiB/phòng |
| Đồ họa riêng, ngân sách tăng thêm | ≤192 MiB | ≤96 MiB | — |
| Mục tiêu khung trình bày | p95 ≤22,2 ms, ≥45 FPS | p95 ≤33,3 ms, ≥30 FPS | — |
| Ngân sách lệnh vẽ toàn khung | ≤150 | ≤80 | — |

Bản đồ lớp có 40 người kết nối. Kích cỡ tối đa phòng phụ thuộc đo tải đồng thời và bandwidth. Dùng Worker/thread phòng riêng theo benchmark và ghi CPU thực tế. Gần camera, desktop tối đa **3.000 món** chi tiết, điện thoại **1.000**, với 16 byte/món và tối đa 20 Hz nội bộ tương ứng **0,96** và **0,32 MB/s** riêng cho mặt hàng. Đơn vị chi tiết tối đa 256/96, ngoài vùng gần gộp biểu tượng nhóm. Qua mạng, gửi delta theo scope 5–10 Hz, mục tiêu **≤64 KiB/s trung bình mỗi client, p95 cửa 5 s ≤128 KiB/s**, không tính tải lần đầu. Thông tin pháp lý của lệnh, quyền và giao nhận có revision, sắp đúng thứ tự và được truyền đầy đủ.

Client Next.js dựng HUD và R3F/three.js r187 dựng cảnh cel-shaded theo lô. Worker chạy kernel solo hoặc phục vụ view model co-op. GPU chỉ nhận instance gần, hình dải ở xa và hình quần đảo giản lược trên bản đồ. React cập nhật revision bố cục và UI, `useFrame` nội suy các record đã nhận. Họ hình, màu và biểu tượng biến trạng thái điện, tồn kho, dữ liệu cũ và cảnh báo thành thông tin đọc được. Đo kéo liên tục 20 phút trên Android thật và iGPU, thử nhiều DPR, mở đồ thị và quay camera cùng lúc. Hạ render LOD và tần số telemetry trước khi tác động tới lịch authority. Pacing server có thể chậm theo đồng hồ thật và hiện chỉ báo khi quá tải. Không bỏ tick hoặc cắt đợt theo tốc độ máy của người đang chơi. [three.js, InstancedMesh](https://threejs.org/docs/#InstancedMesh) · [MDN, transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects)

### 9.3. Replay, hồi phục và migration

- Dùng FNV 32 bit để debug parity theo vùng và toàn phòng. Bản hiện tại gọi `ITEM_COUNT` trong `hash()` mặc dù đã có `ITEM_COUNT_V1`. Fixture tương thích phải đóng băng runner hoặc giữ chính xác manifest, kích thước bảng item và cách băm của bản gốc. Ảnh chụp authority mới gồm terrain delta, quyền, free stack, epoch, RNG cursor, lô hàng, thị trường đang mở, timer, planner frontier và trạng thái director. Mọi phần có thể ảnh hưởng tương lai phải ở dạng chính tắc hoặc dựng lại bằng quy tắc phát lại.
- `batch` hiện có thể áp dụng một phần, nên đặt cả cặp, nhập blueprint có tính tiền và chuyển hàng giữa đội cần transaction riêng của sandbox. Checkpoint binary lưu hai đầu revision và journal nối; một thao tác nối lại cùng `clientCmdId` không thu tiền lần hai. Undo thông qua lệnh bù, so revision của vật thể và cổng. Bản sau migrate qua bản sao và thử đọc trước khi chuyển con trỏ chính.
- Mỗi block hard checkpoint có `engineBuild`, `ruleset`, `generator`, `schema`, `seedCommitment`, tick, digest log và digest trạng thái chính tắc. Client local dùng IndexedDB, server lưu snapshot định kỳ và journal được xác nhận. Một replay v1 chạy runner v1. Sơ đồ cũ có thể mở thành thế giới mới bằng chuyển các loại/cổng đã biết, với report những motif không còn hợp lệ. Điều này giữ tính tái lập của điểm cũ và khả năng mang sơ đồ đi tiếp. [Snapshot và hash hiện tại](lib/world/factory/sim.ts:1074) · [Luật batch hiện tại](lib/world/factory/sim.ts:322) · [Lưu và replay Phase 1](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:550)

## 10. Lộ trình Phase 1 → 4 và chơi thử mù

| Phase | Bàn giao | Dùng lại | Rủi ro chính và cổng qua |
|---|---|---|---|
| **1 · Bến và hợp đồng** | Hoàn tất tay gắp, hầm/cầu, điện, nguồn xung, đồng sản phẩm, băng nhanh và Màn 4–12 theo Phase 1. Thế giới solo ≥2.048² có chunk, bàn thử tại bến, blueprint cá nhân, IndexedDB, room nhỏ. | 20 TPS, transport line, `Measurer`, wake, Worker transfer, HUD xây và fixture ba màn đầu. | Chạy golden v1, parity giữa noSleep/sleep và full/incremental rebuild, fixture khôi phục giữa lần gắp, no-loss tại biên. 9 bài Phase 1 mỗi bài có ≥3 lời giải khác cấu trúc, bàn đo phòng và solo cùng kết quả. |
| **2 · Thế giới phản ứng** | Sinh đảo theo seed, Bầy Vân Rỗng, một vùng triều, một vùng bão, một AI kinh tế đủ vòng đời, thị trường vùng, Hòa bình và Lớp học. Sà lan, mỏ hữu hạn và khảo sát. | Cổng Phase 1, epoch điện, bến có vé, blueprint, replay và quyền đồng xây. | Đi từ hợp đồng đầu tới nhiều chiến lược trong world. Kiểm seed không có bế tắc khởi đầu, lịch cảnh báo chính xác, ba nhánh mỏ–trade–tái chế có thể sống. Thiết bị thật đạt mốc của tải phase. |
| **3 · Mạng cạnh tranh** | Bốn phe, đầy đủ ngoại giao, ray, drone, hiểm họa còn lại, xã hội an toàn, 40 người, 8.192², endgame liên vùng, lớp học đủ vai trò. | Thị trường vùng, hợp đồng chấm, dấu vết nguồn hàng, phân quyền, planner, director và UI Quan sát. | 40 client reconnect, tranh đất, ký quỹ, thị trường màu mỡ và cạn, team merge, mất cảng, chiến tranh opt-in. Đạt mốc 100.000 + 2.000 trên iGPU, điện thoại và room. |
| **4 · Nghiên cứu mở** | Thế giới 16.384² và streaming mở rộng, headless API, bot đấu seed giữ kín, xuất trace, nhánh giả định, giáo viên phát manifest, nghiên cứu 24 bài và mở thêm. | Cùng kernel và điều lệ, chạy nhánh, dữ liệu debrief, registry công nghệ và migration. | Một nhóm độc lập tái lập artifact. Benchmark đa seed có dải tin cậy, repeatability và kiểm ngoài mẫu. Xử lý CPU, lưu trữ và quyền đọc dữ liệu tách khỏi logic cuộc thi. |

**Giao thức tác nhân mù.** Mỗi agent chỉ nhận hình, chữ và sự kiện mà người chơi có quyền thấy. Agent dùng chuột, bàn phím hoặc chạm. Đánh dấu lượt mới sau khi xóa kiến thức run cũ. Tách góc nhìn người chơi, log QA và câu trả lời thật. Kịch bản gồm người mới nhút nhát, người tối ưu, thương nhân, người phòng thủ, đội lệch kinh nghiệm và nhà nghiên cứu. Dùng cùng seed để so phiên bản UI, seed giữ kín để thử khả năng chuyển giao. Tác nhân mù giúp phát hiện đường cụt UX và bất thường giao diện. Số học sinh tham gia, cảm nhận và chuyển giao phải đo trong đợt người thật với giáo viên.

| Mục tiêu | Chỉ số mở cổng đề xuất |
|---|---|
| **Dễ vào** | ≥85% lượt mù giao kiện đầu trong 60 giây, trung vị ≤30 giây. ≥80% chỉ đúng cổng bị chặn hoặc không có điện trước lần sửa thứ hai. |
| **Tự do** | ≥3 cấu trúc qua mỗi hợp đồng. Tối thiểu 4/6 lối chơi có mục tiêu khả thi ở ≥90% seed chuẩn chấp nhận. Mỗi archetype đạt ≥10% tỷ lệ thắng trên ít nhất một nhóm seed trong bộ đánh giá đã xoay ghế. |
| **Thú vị** | Trong thử người thật, ≥70% chọn một mục tiêu tự đặt sau hợp đồng đầu, ≥60% tình nguyện chơi thêm một phiên ngắn. Phỏng vấn lý do chọn và lý do thoát. |
| **Học** | Cải thiện trung vị ≥20 điểm phần trăm giữa bài trước và bài chuyển giao tương đương, sau 7 ngày vẫn cao hơn baseline. Chấm giải thích nguyên nhân, phép thử và đơn vị, song song với kết quả. Dùng nhóm so sánh khi kết luận về hiệu quả. |
| **Công bằng** | Với cùng bot hoặc nhóm năng lực, lệch thắng do ghế ≤5 điểm phần trăm trên tập hoán vị đủ lớn, kèm khoảng tin cậy. So với chơi không hỗ trợ bằng khóa riêng. |
| **An toàn và sức bền** | 100% biến cố mất mát có lead time hợp lệ; các biểu đồ/hiệu ứng đồng thời qua kiểm chớp và reduced motion. Kiểm desktop, Android thật và lớp 40 client. |
| **Tái lập** | 0 lệch semantic digest trên bộ hồi quy Web/Node, tick biên, khôi phục, đổi camera và mất kết nối. Sửa sai lệch đầu tiên bằng trace, ghi cả các lượt thất bại. |

## 11. Nhiều biến có ý nghĩa, bất định và tương tác xã hội

### 11.1. Danh mục biến

`×` nhân giá trị cơ sở. `Mẫu` là tham số chưa biết được suy bằng khảo sát, lịch sử hoặc quan sát. `Công bố` hiển thị trước khi hành động chịu ràng buộc. Các khoảng sau áp sau preset trừ khi hàng chỉ rõ. Biến theo người chơi như mức wear thực phụ thuộc cách vận hành, còn độ nhạy wear và phân bố nền được bốc theo seed hoặc lô.

| # | Biến | Khoảng hoặc phân bố | Cách lộ | Kỹ năng buộc dùng |
|---:|---|---|---|---|
| 1 | Bán kính đảo | 48–108 ô | Đi bản đồ hoặc dữ liệu hải đồ | Đọc quy mô và quy hoạch mặt bằng. |
| 2 | Mật độ tâm đảo | 65% vùng cơ sở, profile 55–75% | Bản đồ vùng | Dự báo độ dài mạng và thời gian mở rộng. |
| 3 | Chênh bậc địa hình | 0–3 bậc kể cả bãi thấp | Đường đồng mức khi lộ | Chi phí theo đường đi và mặt cắt. |
| 4 | Hành lang đủ rộng | 2–8 ô trên các tuyến hẹp được chọn | Scout | Luồng song song, dành đất dự phòng. |
| 5 | Tỷ lệ nền cấm đào | 0–30% diện tích đá | Khảo sát dốc và mặt cắt | Giá trị của cầu, hầm và tuyến vòng. |
| 6 | Khoảng cách mỏ thứ hai | 64–320 ô trong cụm khả thi | Mẫu địa lý | Vốn cải thiện tại chỗ so với mở mỏ. |
| 7 | Chỗ đỗ hợp lệ của bến | 1–4 | Khảo sát bờ | Công suất phục vụ và hàng đợi. |
| 8 | Dịch ranh gió ven đảo | 0–48 ô lệch từ tâm dông | Mẫu thời tiết | Tương quan rủi ro theo không gian. |
| 9 | Tồn lượng cụm mỏ | 2.400–48.000 món danh định, ghế đầu có sàn riêng | Ước lượng, sau đó đo sản lượng | Lập kế hoạch suy kiệt. |
| 10 | Tốc độ khai thác mới | 30–180 món/phút | Đo dòng đầu | Phân biệt tốc độ với trữ lượng. |
| 11 | Độ tinh khiết | 55–100% | Ảnh mẫu, kiểm assay | Lấy mẫu, bias chọn vị trí. |
| 12 | Tương quan chất lượng trong cụm | 4–32 ô theo lớp | Mẫu nhiều vị trí | Mẫu độc lập hiệu dụng. |
| 13 | Tỷ lệ tạp tái dùng được | 0–80% lượng tạp | Tách lô và cân | Đồng sản phẩm và cân bằng vật chất. |
| 14 | Trữ lượng vỏ tái chế | 1.200–24.000 món/bãi | Cân lô và bản đồ | So nguồn thứ cấp với mỏ thường. |
| 15 | Tái sinh xơ/rong | 15–60/phút trong quota sinh khối | Quan sát theo ca | Sản lượng bền vững. |
| 16 | Trần rút nước | 30–120/phút khi mở | Đồng hồ và lịch triều | Dự trữ thời điểm. |
| 17 | Tuổi thọ lô máy | 600–2.400 mẻ công chuẩn trước vùng wear cao | Hồ sơ máy, đo theo mẻ | Bảo trì dự báo. |
| 18 | Hazard hỏng khi wear cao | 2–20 trên 10.000 mẻ | Ước lượng từ log và thiết bị | Mẫu sự kiện hiếm. |
| 19 | Thời gian sửa | 200–1.200 tick theo loại và lô | Báo giá và tài liệu | MTTR, dự trữ gói sửa. |
| 20 | Giá trị tài sản thu hồi | 40–80% vật tư quy ước khi tháo | Công bố trước xây | Quyết định nâng cấp/thay thế. |
| 21 | Chất lượng băng trong biến thể | `speed=4/5/6` thường, `8/9/10` nhanh | Coefficient công bố của biến thể | Tách mật độ và tốc độ; 160/200/240 hoặc 320/360/400/phút. |
| 22 | Chất lượng điện gió | 60–120% của 80 W ở đảo, giới hạn theo công trình lắp | Anemometer và mẫu công suất | Định cỡ nguồn, năng lượng và đầu tư ổn định. |
| 23 | Phí điện của bến công | 1–4 xu/kJ | Bảng giá trước đặt mua | Chi phí biên và dùng giờ rẻ. |
| 24 | Phát thải thiết bị | 0,65–1,50× sau preset, cùng công hữu ích | Đo ở máy/chunk | Ngoại tác và tách năng suất khỏi phát thải. |
| 25 | Biên độ triều | 1–3 mức cao nhỏ | Hải đồ rồi đo cọc nước | Chu kỳ, pha và ngưỡng. |
| 26 | Chu kỳ triều | 8/12/16 phút | Hải đồ chính xác | Đặt lịch cam kết. |
| 27 | Hệ số vào Bão | 0,5–1,5× hàng Markov | Ước lượng và forecast | Chuỗi Markov, xác suất có điều kiện. |
| 28 | Hệ số vào Nóng | 0,5–1,5× | Cảm biến, chuỗi quan sát | Lập kế hoạch với gián đoạn dồn cụm. |
| 29 | Rung nền | 0,005–0,03 sự kiện ứng viên/phút ở vách, mốc 0,015 | Bản đứt gãy và dữ liệu vùng | Poisson và rủi ro đuôi. |
| 30 | Thời gian mất một nhánh điện | 200–600 tick | Hai trạm báo cùng revision | MTTR, mạch dự phòng và ưu tiên tải. |
| 31 | Hệ số khuếch tán cạnh | 8–48/256 hoặc 0 ở cạnh chặn | Bản đồ địa hình và thử xung | Độ dốc, bảo toàn và PDE. |
| 32 | Tiêu tán tại vùng | 4–16/256 mỗi epoch | Đo tốc độ suy giảm | Ước lượng hệ số ODE. |
| 33 | Khí chất bầy | Ưu tiên nguồn nhiễu, nguồn điện, hoặc hành lang | Dấu scout và lịch mục tiêu | Giả thuyết hành vi cạnh tranh. |
| 34 | Mật độ tổ ngoài bảo hộ | 0–3 trên mỗi vùng 256² phù hợp | Khảo sát và tín hiệu xa | Mở rộng theo chi phí bảo vệ. |
| 35 | Độ nhạy mặt hàng của bến | ±10/12/25/35% theo preset, riêng seed chọn pha và mức | Bảng đơn và lịch sử | Dịch cung/cầu qua thời gian. |
| 36 | Mùa cầu công nghiệp | 20–60 phút | Các mốc trước đó, bảng dự báo | Chọn đầu tư linh hoạt. |
| 37 | Mix hợp đồng | 20–60% phục vụ, còn lại chuyên môn hoặc vận tải | Bảng kỳ tới | Giá trị danh mục đa dạng. |
| 38 | Phí giữ hàng ngoài bến | 0–2 xu/24 món/10 phút | Điều khoản trước nhận | Chi phí tồn và tồn trên đường. |
| 39 | Chi phí nhiên liệu vùng | 0,75–1,50× dạng giá mua, số đơn vị nhiên liệu vẫn theo tuyến | Giá giao | Tổng chi phí sở hữu tuyến. |
| 40 | Lượt ưu tiên qua eo | 1–3 phương tiện/phút ở các bến hạn chế | Lịch cảng | Lập lịch, đặt chỗ và trễ. |
| 41 | Hồ sơ nghiên cứu cần | 0,75–1,50×, làm tròn lên từng loại | Công bố từng run | Hoàn vốn tự động hóa. |
| 42 | Khả năng chấp nhận rủi ro của phe | Trọng số rủi ro 100–300/1.000 trong profile | Suy từ đề nghị, công bố hậu kiểm | Mô hình hóa hành vi và thương lượng. |
| 43 | Độ kiên định đối tác AI | 3–12 phút rà lại tuyến | Lịch cam kết và quan sát | Giá trị uy tín và ràng buộc. |
| 44 | Giá máy đo | 0,75–1,50× xu dịch vụ, vật tư xây theo schema | Báo giá | Giá trị thông tin. |
| 45 | Nhiễu hàm lượng mẫu | \(\sigma\) 2–12 điểm phần trăm theo sensor/lô | Datasheet và hiệu chuẩn | Khoảng tin cậy, bias và variance. |
| 46 | Độ trễ telemetry | 20–200 tick khi tải chuẩn vùng | Dấu thời gian | Freshness và hệ điều khiển trễ. |
| 47 | Mất mẫu | 0–10% theo tải và môi trường | Cờ stale/omission và log | Phân tích missingness. |
| 48 | Dung lượng relay | 4–16 bản ghi/s | Đồng hồ utilization | Bandwidth, bỏ mẫu hợp lý. |
| 49 | Hỗ trợ dự báo | Mua feed vùng 0–3 mức | Điều khoản và lịch mẫu | Chọn độ phân giải, đánh giá xác suất. |
| 50 | Dự trữ tối thiểu hợp đồng bảo hiểm | 10–25% giá trị tài sản khai báo | Hợp đồng | Khấu trừ, moral hazard và vốn. |
| 51 | Vùng có rủi ro chung | 1–4 cảng trong một footprint | Dấu thời tiết và báo cáo sự cố | Đa dạng hóa đúng nguyên nhân. |
| 52 | Ưu đãi dịch vụ công | 0–20% giá trị niêm yết, theo mùa | Công bố một kỳ trước | Độ co giãn và chạy theo trợ cấp. |
| 53 | Giờ bến ngoại giao mở tiếp cận | 50–100% thời gian hoạt động | Lịch trong hiệp định | Độ tin cậy đối tác. |
| 54 | Băng thông điều độ từ xa | 1–8 ý định/100 tick theo cấp relay | Công bố trên tuyến | Phân bổ quyền ra quyết định tới xưởng. |

### 11.2. Ghép biến và đánh giá seed

Bốc theo sáu nhóm ràng buộc gồm **đất, nguồn, điện, vận tải, hiểm họa và giá**. Chuẩn hóa mức bất lợi mỗi nhóm `a∈[0,1]` so với sàn khả thi. Cụm đầu Chuẩn có \(\sum a_i≤2,0\), tối đa **một** nhóm `a≥0,75`. Lớp học dùng trần **1,5**, Khắc nghiệt **3,0** với tối đa hai nhóm cao. Cụm xa cho phép các đuôi giàu cơ hội đã báo. Thuật toán xét chi phí đầu cuối, nên hai tham số có cùng hậu quả đếm chung. Mỏ nghèo và tạp cao cùng hạ năng lực phát hàng. Cảng đóng và đường dài cùng hạ mức phục vụ khi chọn vị trí.

Ngoài kiểm tĩnh ở §2, seed được xếp hạng qua quy trình sau:

1. **Kiểm chứng khả năng vận hành.** Chạy bot mở đầu từ đúng fog với ngân sách thao tác, cần luồng ổn định, bến phục hồi và tuyến di chuyển hợp lệ. Fixture chỉ có lời giải khi biết toàn bản đồ không được tính qua.
2. **Chạy sáu archetype với 32 lượt cho mỗi cấu hình ghế–seed đưa vào vòng thẩm định**, hoán vị ghế và dòng sự kiện đã định. Sàng nhanh trước khi dùng ngân sách thẩm định đầy đủ. Đo thời gian mục tiêu đầu, xác suất sống vận hành, vốn tối thiểu, phục hồi ra sao và `G/R/K`.
3. Dùng rating `100 × (0,35p_dead + 0,25 min(1,T50/30 phút) + 0,20p_recovery + 0,20 min(1,Δghế/0,20))`. `p_dead` là phần lượt bot khởi đầu hụt khả năng tự nuôi và hết đường phục hồi trong chân trời thử. `p_recovery` là phần không hồi được trong 10 phút sau stress test quy định. `Δghế` là chênh lệch tỷ lệ đạt mục tiêu đầu khi xoay ghế. Gắn khoảng bất định. Phòng Chuẩn đề xuất rating 20–55, gắn cờ khi chưa đủ mẫu. Tiêu chí phát hành lớp là mọi ghế có fixture khả thi, và nhóm năng lực cơ sở đạt ≥80% tỷ lệ qua cửa theo batch mẫu.
4. Đọc win matrix và độ nhạy. Nếu một archetype thắng >55% trong tập sáu lối chơi qua nhiều họ seed đồng thời trội trên mọi trục, dựng lại cơ hội cạnh tranh trước khi dùng seed xếp hạng. Test seed giữ kín dùng để tìm chiến lược thống trị mới. Điểm trên màn hình báo trở ngại đã biết, chưa lộ nguyên nhân ẩn của từng địa điểm.

**Ví dụ tổ hợp.** Bãi Dấu Tích 60% tinh khiết sinh nhiều Mảnh, giá Kính ở đảo khác tăng vì cảng đóng. Người xây tối ưu thiết kế nhánh nghiền, thương nhân gom Mảnh và mở bến thứ hai, người nghiên cứu mua một mẫu xác minh tỷ lệ tạp, phe AI có thể giành suất ga. Nếu bỏ đầu ra Mảnh, xưởng vừa mất công suất Tấm vừa bỏ lỡ thị trường. Trong seed khác, cảng ổn định và giá Silica thấp, đầu tư vào nghiền có thể lỗ. Bài học phát sinh từ hai hệ cắt nhau. [GDC, A Course About Game Balance](https://gdcvault.com/play/1023032/A-Course-About-Game) · [GDC, Balancing the Unbalanceable](https://www.gdcvault.com/play/1018235/Balancing-the-Unbalanceable-An-Approach)

### 11.3. Fog, ước lượng và giá trị thông tin

- **Bốn lớp trạng thái.** Chưa biết → biết địa hình → dấu hoạt động từng thấy → quan sát hiện tại. Mỗi phép đo có tick, vị trí, độ tin cậy, hiệu chuẩn và chủ sở hữu. Scout lộ địa hình theo tầm và tầm nhìn. Giải đo công suất chính xác cần quyền đọc cổng hoặc đo tại tuyến chung. Ảnh khu công nghiệp cũ tiếp tục hiện với dấu “lần cuối thấy”.
- **Lấy mẫu mỏ.** Khi 9 mẫu độc lập có trung bình 51% và \(s=9\) điểm phần trăm, khoảng t 95% xấp xỉ **51 ± 6,9 điểm phần trăm**. Với 36 mẫu và độ lệch mẫu tương tự, khoảng xấp xỉ **51 ± 3,0**. Lấy 36 mẫu ở một mép dễ tiếp cận vẫn có thể bỏ qua độ lệch vị trí. UI hiện lưới strata, đề nghị lấy ở các sống quặng khác nhau và hiển thị độ nhạy theo \(n_\mathrm{eff}\). Người học thấy khoảng ước lượng trung bình và khoảng dự đoán lô tới là hai đại lượng khác nhau. [NIST, Confidence Limits for the Mean](https://www.itl.nist.gov/div898/handbook/eda/section3/eda352.htm)
- **Bayes với dự báo.** Prior ngập 20%. Báo động có độ nhạy 80% và báo giả 20%. Khi có báo, \(P(\text{ngập}\mid\text{báo})=0,16/(0,16+0,16)=50\%\). Khi không báo, xác suất khoảng 5,9%. Nếu ngập mất 100 xu và đổi tuyến hết 25, không có tin thì chịu tổn thất kỳ vọng 20. Có tin và đổi tuyến chỉ khi báo, chi phí kỳ vọng \(0,32×25+0,04×100=12\). Feed đáng tối đa **8 xu** trong ví dụ này. Giá 6 cho lợi ích kỳ vọng ròng 2 xu, với các giả định chi phí và tính chính xác đã nêu.
- **Ý định của phe.** Bến bán nhiều Dây và nhập Pin là bằng chứng. Dựng tuyến, phòng thủ và giao công trình đều là giả thuyết. Sổ pin có thể ghi lựa chọn, xác suất và bằng chứng kế tiếp mong đợi. Hệ thống chỉ mở lời giải nội bộ sau giai đoạn bảo mật hoặc khi phe chia sẻ. Debrief phân biệt thứ người chơi trực tiếp thấy, suy luận từ tín hiệu và dữ liệu giải mật.

### 11.4. Khan hiếm và lối chơi

Mỏ cạn, tài nguyên tốt gần bến bị chia claim, ray chiếm nhiều đất, công suất dự phòng chiếm vốn, tuyến nhanh tốn nhiên liệu và thời hạn khóa cơ hội. Người chơi có thể thêm máy để giảm giá thành chỉ tới khi máy kế tiếp thiếu điện, thiếu đầu vào hoặc vướng ga. Từ đó giá bóng của watt, đất và thời gian chuyển qua màn hình quyết định. Chi phí cơ hội 60 W dành cho một lò ép có thể là lượng Xỉ còn dồn ở một công đoạn khác. Một xưởng lớn chịu chi phí giữ nhịp, sản lượng dư bị giảm giá và rủi ro cùng mạng điện. Xưởng phân tán chịu vận tải, điều phối và kiểm chất lượng.

Chu kỳ đối trọng để kiểm thử là **cụm công suất lớn** thắng ở hàng chuẩn ổn định → **mạng thương nhân linh hoạt** khai thác nhu cầu thay đổi mà cụm lớn đổi chậm → **xưởng dự phòng đa tuyến** giảm thiệt hại khi mạng một cửa gặp gián đoạn → **cụm công suất lớn** thắng giá trong mùa êm. Khảo sát, ngoại giao và lập trình thay đổi cạnh của chu kỳ. Từng phe cũng có thể học cách phối hợp những nguyên lý này.

| Archetype | Đường thắng có thể kiểm | Phần thưởng và biểu hiện thành thạo |
|---|---|---|
| Người xây tối ưu | Đích kinh tế bằng mô-đun năng suất, ít J và nhiều đơn đúng hạn. | Sơ đồ có đường đặc tính công suất, chứng nhận lát cắt và bộ thông số. |
| Thương nhân | Đích kinh tế bằng tuyến ghép, arbitrage sau phí, bảo lãnh kỳ giao. | Sổ lãi sau vận tải, vòng quay tồn và thỏa thuận lâu dài. |
| Khảo sát viên | Tìm các lô giá rẻ, định giá sai lệch, dùng ba dịch vụ địa lý để tài trợ Gương Kinh Tuyến. | Hải đồ mẫu, khoảng tin cậy hẹp và số quyết định hỏng được tránh, có phản thực kiểm. |
| Kỹ sư phòng thủ | Đích lãnh thổ bằng giữ dịch vụ và hành lang chung. Ở Hòa bình, trọng tâm là chuẩn dịch vụ và mạng tiếp tế. | Bản ghi độ ổn định, thời gian hồi phục, lượng dịch vụ giữ được. |
| Nhà ngoại giao | Đích lãnh thổ qua liên minh và ủy quyền, hoặc thắng mục tiêu lớp bằng liên kết bến. | Điều khoản thực thi được, lịch phân bổ và tỷ lệ bên cùng đạt. |
| Nhà nghiên cứu/lập trình | Gương Kinh Tuyến hoặc benchmark bằng controller, thí nghiệm và tối ưu lịch. | Artifact tái lập, chương trình kiểm thử và kết quả ngoài tập luyện. |

### 11.5. Bất ngờ có thể chuẩn bị

Lấy nhịp kể chuyện từ RimWorld và cách director của Left 4 Dead tạo đỉnh và thung lũng áp lực. Mạch Nguồn công bố **luật điều tiết**, lịch cảnh báo và khả năng hồi phục. Phe đang dẫn không bị đổi giá, hazard nền hoặc công suất trong bí mật. Lượt xếp hạng khóa director theo seed và manifest, áp các điều kiện xác định về mặt bằng phục hồi với mọi ghế. [Ludeon, RimWorld và các storyteller](https://rimworldgame.com/) · [Mike Booth, The AI Systems of Left 4 Dead](https://valvearchive.com/Presentations/AIIDE%202009/ai_systems_of_l4d_mike_booth.pdf) · [Hunicke, Dynamic Difficulty Adjustment](https://rogel.io/content/projects/hunicke2004dda.pdf)

- Tính **điểm áp lực cục bộ** `1` cho biến cố nhỏ có tác động, `2` cho đợt bầy hoặc cảng chính đóng, `3` cho biến cố đuôi diện rộng. Xét trước khi chốt thời điểm ảnh hưởng. Nếu vượt trần preset, ứng viên đợi tối đa 6.000 tick hoặc đổi mục tiêu hợp lệ theo seed. Giữ nguyên khoảng cảnh báo người chơi đã nhận khi có thể, công bố dời lịch.
- Tài khoản Lớp học và world thường có cửa hồi phục công bố. Khi sản lượng dịch vụ thiết yếu giảm dưới 25% mốc trước đó trong 60 giây do sự cố nặng, mở hồi phục theo bảng preset. Trong cửa này, không lịch biến cố mới làm mất thêm lối phục hồi đã công bố. Bến phục hồi cho mua 24 hàng cứu trợ mỗi 5 phút hoặc nhận một hợp đồng dịch vụ nhỏ. Cải thiện vẫn đến từ chuẩn bị, vận tải và lựa chọn của người chơi.
- **Biến luật giữa run.** Ví dụ, công bố trước 12.000 tick rằng trong kỳ kế tiếp, băng thường đi 5 đơn vị con/tick, tức 200/phút, và điện bến công giảm từ 2 xuống 1 xu/kJ. Khi epoch đổi, hàng trên băng giữ thứ tự, khoảng hở và vị trí logic. Hệ thống rebuild khóa tốc độ liên quan theo revision. Người chơi có thể tăng tồn sớm, chia hai luồng, đổi danh mục hoặc chờ qua kỳ. Mùa xếp hạng phát cùng lịch cho mọi ghế trước mốc cam kết.
- **Sự kiện đuôi.** Hiếm, mặc định tối đa một lần/120 phút/vùng, hazard ứng viên 0,002/phút. Ví dụ nước dâng trùng mất relay và bến neo. Hệ thống đã công bố nhóm rủi ro khả dĩ, báo vùng và lead time trước khi tác động. Một biến cố điểm 3 trong Lớp học được hiển thị như bài diễn tập điểm 2 hoặc giữ ngoài lịch. Scenario nghiên cứu có thể bật đồng thời để kiểm độ bền theo manifest. Bảo hiểm theo điều khoản, kho độc lập và quyền dùng bến thay tạo phương án trước khi biết ngày xảy ra.

### 11.6. Xã hội, hợp tác và debrief

**Lợi thế so sánh đọc được trong thế giới.** Đội A cần 2 phút cho một lô lọc và 6 phút cho một lô bo. Đội B cần 8 và 12 phút. A có chi phí cơ hội một lô lọc bằng 1/3 lô bo, B bằng 2/3. Đổi hai lô lọc lấy một lô bo đem lợi ích hai bên trước phí. A làm hai lô trong 4 phút thay cho 6 phút làm bo. B làm bo trong 12 phút thay cho 16 phút làm hai lô lọc. Nếu phí và trễ đủ lớn, tự cung một phần lại có ích. Hợp đồng đội cho xem phép tính đó bằng số liệu thực.

- **Vai trò liên đới.** Năm vị trí trong đội có thể chọn khai thác, sản xuất, vận tải, quan sát–dự báo và vận hành–đối tác. Luân phiên, cho thành viên làm ở vị trí khác khi muốn học. Công trình chung có quỹ, nhu cầu thật, sự kiện bàn giao và mốc theo ca. Người làm dịch vụ phụ trợ có thể được ghi công bằng metric phù hợp.
- **Nhà, guild và mentoring.** Tên từ danh mục, logo từ bộ hình duyệt. Nhà là nhóm tự nguyện của trường/lớp. Mentor lớn tuổi thấy snapshot được chia, có thể ghim một câu hỏi, đánh dấu cổng và gửi blueprint xem trước. Mentee giữ quyền đặt quyết định cuối. Nhà có công trình hợp tác, nhiệm vụ đổi vai, giải đầu tư và drill thiên tai có mục tiêu chung.
- **Giao tiếp cấu trúc.** Emote, ping vị trí, câu có tham số điền từ danh mục, phiếu yêu cầu hàng, biểu tượng cảnh báo và blueprint đã kiểm schema. Không chat tự do, voice, DM mở, tên do học sinh nhập hay metadata tùy ý trong blueprint chia sẻ. Rate limit ping, mute cục bộ, log sự cố cho giáo viên và quyền ẩn blueprint.
- **Anti-grief.** ACL vùng và thực thể theo vai. Xây, thay lịch, rút kho chung và thu hồi có quyền riêng. Tài sản chung nhạy cảm cần xác nhận hai người. Khóa mềm tác vụ, xem lịch sửa, undo bằng lệnh bù và revision. Giao thành phẩm qua escrow kiểm nhận để tránh hứa hàng ảo. Matchmaking lớp ưu tiên đội cân theo kinh nghiệm, rồi xoay vai và ghế.
- **Async.** Tủ gửi hàng, hòm blueprint và hợp đồng ca sau có thời gian sống theo tick. Lớp mặc định chạy theo cửa sổ mở do giáo viên đặt, offline đóng tick khi hết giờ. Các cam kết vẫn giữ escrow qua lần lưu. Phòng persistent mở ngoài giờ theo điều lệ được chọn, hiển thị phần nào sẽ chạy và lịch bảo hộ tài sản offline. Người đi sau đọc bàn giao và nhận hàng theo vai, không bị buộc online để tránh mất điểm lớp.
- **Debrief.** Sau mỗi phiên, chọn 3–5 biến có tác động từ log. Hiện ba cột `dữ kiện lúc quyết định / dự đoán của người chơi / kết quả đã đo`. Nối 1–2 biến với hành động thay được. Chẳng hạn, “Đánh giá tồn 60, thực tế 24 ở kho và 36 đang đi, cửa triều đóng trước khi 36 tới.” Tách chỗ còn ẩn. So lời giải khác bằng cohort cùng điều kiện, ẩn danh và theo quyền. Kết thúc bằng một câu chuyển giao với biến mới và dự đoán độ tự tin thay đổi. Với nhóm, có thêm vòng từng thành viên giải thích một quyết định của vai khác.

## 12. Công cụ giảm tải nhận thức có chi phí

Quyền đọc trạng thái cơ bản, điều khiển tiếp cận, phụ đề, cảnh báo nguy hiểm bắt buộc, font, pair tương phản, reduced motion, lịch hạn hợp đồng đã ký và sổ tay cá nhân tối thiểu luôn sẵn. Chi phí áp vào dịch vụ **tăng lượng thông tin, giảm công tổng hợp, mở rộng tầm hoặc tự động hóa vận hành**. Chi phí tính bằng vật phẩm, watt, băng thông, thời gian mô phỏng, xu trong game hoặc tín nhiệm nghiệp vụ. Solo và lớp có thể chọn quỹ hỗ trợ. Competitive ghi chính sách công cụ trong manifest.

Cognitive-load theory cho lý do giảm việc tìm nút giao diện và ghi chép lặp. Expertise reversal và thử nghiệm về fading giải thích vì sao ví dụ thao tác từng bước có thể nên rút dần khi người chơi đã hình thành sơ đồ suy luận. Desirable difficulties phù hợp với thử dự đoán, nhớ lại và chuyển giao có phản hồi. Offloading là một chiến lược quản lý chú ý, nên công cụ cung cấp bằng chứng về lúc và cách nó được dùng. [Sweller, Cognitive Load During Problem Solving](https://onlinelibrary.wiley.com/doi/10.1207/s15516709cog1202_4) · [Kalyuga và cộng sự, Expertise Reversal Effect](https://doi.org/10.1207/S15326985EP3801_4) · [Atkinson, Renkl và Merrill, worked-step fading](https://experts.azregents.edu/en/publications/transitioning-from-studying-examples-to-solving-problems-effects-/) · [Bjork Learning and Forgetting Lab, desirable difficulties](https://bjorklab.psych.ucla.edu/research/) · [Risko và Gilbert, Cognitive Offloading](https://doi.org/10.1016/j.tics.2016.07.002)

| Công cụ, lối mở | Chi phí và lựa chọn | Dạy gì, có thể gây đọc sai thế nào | Quy mô và kiểm soát |
|---|---|---|---|
| **Sổ thực địa**, Kỷ I | Ghi tay và ghim 3 mốc cá nhân có sẵn. Bút đo tự thu 1 ngày mẫu loại dự án dùng 1 Hồ sơ A mỗi 6.000 tick, phải chọn 8 kênh. | Định đơn vị, lịch lấy mẫu, provenance. Một trace đậm màu dễ khiến người chơi thiên về kênh đã đo. | Mốc đầu auto đề xuất kênh; nâng cấp cần khai báo mục tiêu đo và phạm vi. Note riêng. Bảng chia chỉ dùng trường có cấu trúc. |
| **Máy tính tỷ lệ ghim**, Kỷ II | 1 Hồ sơ A mở thẻ tính cá nhân cho một ca. Ghim kết quả sống chiếm 1 slot relay và 5 W tại bàn tính. | Đơn vị, lượng nguyên và mix mẻ. Tỷ lệ lý thuyết dễ che thời gian khởi động hoặc chặn đầu ra. | Cho xem công thức và căn cứ; có cột so với số đo. Bài đánh giá có thể khóa tính tự động theo manifest. |
| **Máy tính hàng đợi và LP**, Kỷ III–IV | Mỗi query hàng đợi 1 Hồ sơ B. Mỗi lần tối ưu LP 2 Hồ sơ C và 200 tick ở 20 W, tải bị cắt khi hủy. | Phân biệt dòng ổn định, công suất, giá bóng và nghiệm nguyên. M/M/1 thiếu ý nghĩa nếu mẫu là lô có lịch. LP có thể “chạy đẹp” khi quên đồng sản phẩm hoặc thời gian vận chuyển. | Thẻ mở mô hình, residual, ràng buộc đang chặt và khoảng cách cận. Nghiệm audit dùng dữ liệu quan sát đã chọn, đưa vào bàn thử trước khi apply. |
| **Dashboard, đồ thị, cảnh báo**, Kỷ III | Mỗi sensor cần 1 Đầu đo + 1 Dây, 5 W, 1 bản ghi/s mặc định. Relay 15 W, chuẩn 8 bản ghi/s. Mỗi 600 bản ghi cảm biến drift cần 1 Gói sửa hoặc một ca hiệu chuẩn bằng mẫu chuẩn. | Tần số lấy mẫu, noise, hysteresis, bỏ mẫu và alert fatigue. Nhiều camera/sensor cùng vùng gây tranh bandwidth và tạo chuỗi có tương quan. | Cảnh báo dùng ngưỡng xuống/lên và thời gian giữ, hiển thị `stale`. Gom nhóm, tổng hợp cục bộ và phân tầng quyền xem. |
| **Hẹn giờ, to-do, lịch hợp đồng**, Kỷ I–III | Hạn đã ký và ping cá nhân cơ bản có sẵn. Một lịch tự điều chỉnh theo ETA cần 1 Hồ sơ A cho ca 6.000 tick và 5 W. Mỗi 4 cảnh báo team giữ một suất relay. | Khác biệt giữa deadline, mốc khởi hành và độ trễ. Timer dựa trên ETA cũ dễ báo sai lúc cảng đóng. | Mỗi reminder hiện nguồn ETA, tuổi và điều kiện hủy. Thẻ khẩn chen theo quyền lớp, cho phép giảm thông báo. |
| **Thư viện blueprint**, Kỷ II | Lưu layout cá nhân tại chỗ. Xuất bản module đã xác minh hoặc port sang biome mới cần 1 Hồ sơ B và một lượt QA tối thiểu 1.200 tick. Thi công vẫn trả vật tư và thời gian. | Giao diện module, thiết kế tham số và thử hồi quy. Sao chép tỷ lệ 2:3 qua lưới yếu có thể thiếu điện. | Metadata revision, nguồn gốc, cổng và định mức. Phiên bản nâng cao ghi test, vai trò, miền hoạt động. Bản chia không mang kho và kết quả chấm. |
| **Bộ điều khiển lập trình**, Kỷ IV–V | 1 Khối logic + 1 Servo, 20 W. Chu kỳ tối thiểu 20 tick, tối đa 128 thao tác DSL/lượt, 4 lệnh công trình/lượt. Có thời gian viết, thử và gỡ lỗi. | Phản hồi, trạng thái, logic an toàn, reset và deadband. Lỗi điều khiển có thể làm mất nhịp giao hoặc lặp xung. | DSL tất định, quyền theo actuator, đặt được fail-safe và chạy ở sandbox cục bộ. Chương trình chia sẻ sau kiểm schema và phiên bản. Không dùng mạng hay IO tùy ý trong kernel. |
| **Chú thích bản đồ và bảng đội**, Kỷ I–III | Pin cá nhân cơ bản có sẵn. Một bảng đội tự kéo dữ liệu cần 1 Đầu đo + 1 Bo, 10 W, 2 bản ghi/s. Dữ liệu lịch sử cần 1 Phiến lưu trữ mỗi kỳ xuất dài. | Duy trì shared mental model, phân công và bàn giao. Pin quá nhiều hoặc để lâu làm người chơi lầm tưởng đường còn mở. | TTL, owner, trạng thái xác nhận, preset phrase và quyền theo vùng. Giáo viên có thể bỏ phí trong ca đầu. |
| **Drone khảo sát**, Kỷ IV | 1 Servo + 1 Đầu đo + 1 Khung, suất bay dùng `2+ceil(L/256)` nhiên liệu một chiều. Một drone chiếm 2 bản ghi/s khi live. | Giá trị thông tin, chọn mẫu và rủi ro mất tín hiệu. Bay tuyến ngắn nhất có thể bỏ qua strata hoặc thời tiết. | Bay theo waypoint có xem trước footprint. Khi link yếu, quay về theo cấu hình hoặc lưu cục bộ. Mất tác vụ cho tín hiệu thu hồi. |
| **Dịch vụ dự báo mua ngoài**, Kỷ II–IV | Niêm yết chuẩn 6 xu/vùng/cửa 10 phút, vùng hiếm 3–12 xu theo cung. Feed chi tiết dùng thêm một suất relay. | Xác suất, hiệu chuẩn Brier, tính giá trị tin. Một lần đoán đúng dễ tạo niềm tin quá mức. | Hiện lớp brier, dải bất định, độ cũ và provenance, cho so hai feed có thể dùng cùng nguồn. |
| **Cố vấn tại bến**, Kỷ I | Ba gợi ý làm quen do bến tài trợ. Gợi ý bậc tiếp theo chi 1 tín nhiệm tư vấn hoặc 1 Hồ sơ A, ghi vào `assistPolicy`. Tín nhiệm kiếm qua kiểm nghiệm và phản hồi. | Cho người mới một điểm bắt đầu. Câu trả lời quá đầy đủ làm giảm cơ hội hình thành mô hình. | Bậc 1 nêu hiện tượng, bậc 2 chỉ dữ liệu cần đo, bậc 3 đưa ví dụ cấu trúc. Trợ lực chấm học có thể mở/sửa theo giáo viên. Không trừ điểm học vì dùng trợ năng. |
| **Nhánh what-if**, Kỷ V hoặc bàn lab | Mỗi fork 2 Hồ sơ D, ngân sách 12.000 tick mặc định, giữ tối đa ba nhánh tạm trước khi xuất. Người chơi đầu tư cả thời gian thiết kế thử. | Đối chứng, confounding và kiểm giả định. Một nhánh dùng số đo cũ có thể tạo kết luận cực kỳ chính xác cho mô hình sai. | Bản cạnh tranh nhận snapshot đã lọc theo quyền và random thử riêng, có watermark về dữ liệu ước lượng. Bản nghiên cứu điều khiển nhiều seed và có nhãn full-state. Hàng và quyền của nhánh thử không nhập về world. |
| **Điều độ logistics tự động**, Kỷ IV | 1 Bo + 1 Khối logic cho mỗi đầu điều độ, 25 W. Bộ chọn heuristic duy trì 20% slot phục vụ làm đệm và xét mỗi 100 tick. Người chơi trả nhiên liệu, vận tải và chờ thực. | Tiện lợi, độ khỏe và chi phí của dự trữ. Dễ thấy nó an toàn ở một workload rồi giao quá nhiều điều kiện mới. | Thẻ chỉ ra slot dự trữ, lý do chọn tuyến, hàng trễ và cơ hội cải thiện. Lịch thủ công có quyền dùng slot đó nếu đáp ứng độ tin cậy. |

**Scaffolding có thể rút đi mà vẫn giữ quyền sử dụng công cụ.** Mức khởi đầu cho một worked example và thẻ đơn vị. Sau hai bài biến thể đạt, UI để trống một bước tính trước khi hiện kiểm tra. Sau một bài chuyển giao đạt, máy tính ghim yêu cầu người chơi chọn mô hình và nhập giả định trước, còn lời gợi ý đầy đủ dùng suất tư vấn. Giá công cụ cơ bản và quyền tiếp cận giữ cùng điều lệ cho mọi người trong cohort thi. Giáo viên có thể giữ scaffolding theo nhu cầu, tắt solver ở bài đang đo đúng kỹ năng tự tính, cho chạy với máy tính ở bài đo khả năng thiết kế, hoặc bật cả hai và so kết quả.

**Debrief công cụ.** Ghi thời điểm, chi phí, độ cũ dữ liệu, phần dự đoán trước khi dùng, hành động sau khi dùng và kết quả. Ví dụ, một dashboard đã hạ thời gian nhận biết tắc từ 90 xuống 20 giây, nhưng một cảm biến cũ khiến đội đổi bến sai. Một fork đối chứng kiểm mức tổn thất nếu đợi thêm dữ liệu. Nhãn “quan sát có công cụ”, “bài chuyển giao tự làm” và “thí nghiệm phản thực” giúp đọc đúng từng số. Đo lại ở ngày khác để phân biệt hiệu suất trong buổi với khả năng học bền. [Soderstrom và Bjork, Learning Versus Performance](https://doi.org/10.1177/1745691615569000)

## 13. Điểm nối cho cây khoa học hộp đen → hộp kính

Cây khoa học liên ngành nằm ở tài liệu riêng. Sandbox cung cấp những giao điểm ổn định để tài liệu đó có thể gắn thiết bị học, quyền truy cập và chứng cứ mà không đổi công suất, bước thời gian hoặc ý nghĩa của sáu kỷ.

| Giao điểm | Quan sát trực tiếp | Dữ liệu và hành động dành cho nhánh khoa học |
|---|---|---|
| Recipe, tồn và cổng | Món đi vào, mẻ hoàn tất, đầu ra phụ bị đầy | Ma trận \(S\), cân đối theo biên, sự kiện tiêu thụ và thiếu buffer. Hẹn chạy cùng bố cục với một đổi hệ số được khai báo. |
| Điện và nhiệt | Watt cấp/tải, mẻ chậm, nhiệt và nhịp làm mát | Epoch, công dở, J tích lũy, đường đo nhiệt và kết nối tải. |
| Trường nhiễu | Màu/chỉ số theo chunk, tổ và mức phát | Hệ số cạnh, ma trận chuyển, flux, residual và bài thử điều kiện biên. |
| Thiên tai và dự báo | Tần suất đóng bến, lịch triều, mẫu gió | Seed, chuỗi trạng thái, dự báo trước biến cố, calibration và danh mục sự cố. |
| Vận tải | Chuyến, slot và hàng đến muộn | Đồ thị, công suất, occupancy, ETA thực và phương tiện đang chờ. |
| Thị trường và hợp đồng | Giá, giao dịch thực, hàng đã hứa | Cung/cầu theo bước giá, giả định nhu cầu, sổ hợp nhất, thay đổi phí, elasticity và ngoại tác. |
| Điều khiển và AI | Quyết định, trạng thái đã thấy, phản ứng theo tick | Observation, policy revision, lựa chọn đã log, trace kiểm thử và các hành động có quyền. |
| Đánh giá | Mục tiêu, dữ kiện, dự đoán, số đo | `ruleset`, seed, manifest thí nghiệm, cửa sổ đo, đơn vị, nguồn gốc và quyền xem dữ liệu. |

Mỗi giao điểm hỗ trợ ba thao tác chung: đọc trạng thái đã quan sát, chạy một phép can thiệp có điều kiện được công bố và xuất chứng cứ có phiên bản. Một học sinh có thể nối được mạch rồi dự đoán vị trí hàng sẽ dồn. Một nhóm nghiên cứu có thể lấy cùng vận hành, định nghĩa biến đo, chạy các seed độc lập và kiểm chứng lời giải của mình trong cả một quần đảo còn đối thủ, thiên tai, chi phí và người cùng chơi.