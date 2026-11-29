# “BLACK BOX → GLASS BOX” DEPTH + MULTI-SCIENCE TECH TREE
## Quần đảo Mạch Nguồn

**Quy tắc thiết kế.** Một máy có thể dùng ngay bằng cách đọc cổng, công suất và điều kiện vận hành. Khi mở máy, người chơi đo được các biến đã tạo ra kết quả đó, rồi dùng chúng để dự đoán và thay đổi dây chuyền. Mỗi lớp mở phải cho phép làm ít nhất một việc có ích trong xưởng. Chẳng hạn, mở Máy tách vỏ giúp phát hiện đầu mảnh đầy, tận dụng mảnh làm nguyên liệu, rồi thiết kế một cụm chuyển dòng để xưởng tiếp tục chạy khi bến phụ đóng.

Thiết kế gồm **144 nút trong tám nhánh, 52 máy hoặc quá trình mẫu, 20 nhiệm vụ điều tra có đáp số**, và một đường phát triển từ kiện hàng đầu tiên ở Bến Bình Lưu đến mạng công nghiệp mặt đất–quỹ đạo–Mặt Trăng. Lớp 6 có thể chơi bằng đếm, đo và so sánh. Người chơi chuyên sâu có thể dành hàng trăm giờ cho thiết kế quy trình, điều khiển, tối ưu liên vùng, nghiên cứu nhiều seed và kiểm chứng kết quả của người khác.

---

## 1. Điểm xuất phát trong dự án

| Đã đọc | Quyết định kế thừa |
|---|---|
| `PLAN.md` và `RESEARCH_CODEX.md` | Giữ kiện hàng đầu tiên ở Bình Lưu, vòng dự đoán–chạy–đo–giải thích, các vùng đã đặt tên, Worker và định hướng tái lập. Mở máy là một hành động ngay tại công trình, bên cạnh vòng xây và vận hành. [PLAN.md](docs/ai-reviews/factory-map/PLAN.md) · [RESEARCH_CODEX.md](docs/ai-reviews/factory-map/RESEARCH_CODEX.md) |
| `RESEARCH_PHASE1_CODEX.md` | Dùng tay gắp, bến theo vé, thiếu điện, máy hai đầu vào và đồng sản phẩm làm các hộp kính đầu. Giữ công suất, luật cổng và thứ tự tick đã đặc tả. [RESEARCH_PHASE1_CODEX.md](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md) |
| `RESEARCH_SANDBOX_CODEX.md` | Gắn cây vào sáu kỷ, Hồ sơ A–E, mỏ, thời tiết, thị trường, phe đối thủ và đích khoa học Gương Kinh Tuyến. Bản ghi phép thử có thể trao đổi theo quyền. Quyền làm một bài đánh giá dựa trên bằng chứng của người nộp. [RESEARCH_SANDBOX_CODEX.md](docs/ai-reviews/factory-map/RESEARCH_SANDBOX_CODEX.md:596) |
| `defs.ts` và `sim.ts` | Mã đã có `ruleset` 1/2, `TPS=20`, `SUB=120`, `GAP=30`, băng 6/10 đơn vị con mỗi tick, `POWER_Q=1200`, công thức ép/lắp/dán/tách, SoA, transport line, cập nhật topology tăng dần, `noSleep`, snapshot v1/v2 và băm FNV-1a. `runMachine2` giữ công mẻ và hai đầu ra. Đây là căn cứ mới hơn mô tả snapshot v1 trong tài liệu Sandbox. [defs.ts](lib/world/factory/defs.ts:11) · [FactorySim.step](lib/world/factory/sim.ts:1205) · [runMachine2](lib/world/factory/sim.ts:1388) · [hash](lib/world/factory/sim.ts:1980) |

Đọc workspace ở chế độ chỉ đọc, không mở `.env*`. Các số lấy từ mã và các giá trị tính cho bài mẫu được phân biệt bên dưới. Các hệ khoa học mới, giao diện, room server và chỉ tiêu chơi thử trong tài liệu là đặc tả thiết kế. Lượt này không chạy test suite hay benchmark thiết bị.

## 2. Nghiên cứu và quyết định thiết kế

### 2.1. Trò chơi tham chiếu

| Nguồn gốc | Điều áp dụng cho Mạch Nguồn |
|---|---|
| **Oxygen Not Included** cho người chơi quan sát khí, điều tiết hệ thống ống và ứng phó với nhiệt. Việc theo dõi tích tụ tại chỗ khiến tác động chậm trở thành vấn đề vận hành. | Một máy chạy đủ định mức vẫn có thể làm nóng cả vòng tuần hoàn, hoặc ngừng vì bộ chứa đầu ra. Cho xem riêng môi trường, mạng ống và đường truyền nhiệt. Dùng khoang khí trộn đều, ống dòng khối và nhiệt theo nút cho xưởng chính. Công bố giả định từng mô hình và chỉ chạy lưới bảo toàn ở bàn thử hoặc khu vực có câu hỏi cần nó. [Klei, giới thiệu ONI](https://www.klei.com/games/oxygen-not-included) · [Mô tả chính thức về nhiệt, ống và lớp quan sát khí](https://store.steampowered.com/app/457140/Oxygen_Not_Included/) |
| **Kerbal Space Program** khiến người chơi liên tục dùng các quan hệ về khối lượng, xung vận tốc và quỹ đạo để hoàn thành nhiệm vụ. Nghiên cứu của tác giả ghi nhận tăng điểm trước–sau ở 11 người chơi mới. So sánh với cách học trên giấy ở pha lớp học không tìm thấy khác biệt có ý nghĩa thống kê. | Cho đặt hai xung lên bản đồ, chạy nhanh đến điểm gặp, rồi làm biến thể đổi bán kính, khối lượng hay thời điểm. Ưu tiên đọc quỹ đạo và gặp đích trước thao tác lái. Tách hoàn thành chuyến bay, giải thích nguyên nhân và chuyển giao sang quỹ đạo mới khi đánh giá. [Nghiên cứu KSP, bản tác giả](https://downloads.hci.informatik.uni-wuerzburg.de/2019-entertainmentcomputing-ksp-preprint.pdf) · [NASA, quỹ đạo và định luật Kepler](https://science.nasa.gov/solar-system/orbits-and-keplers-laws/) |
| **Dyson Sphere Program** nối chuỗi sản xuất tại chỗ với logistics liên hành tinh và công trình điện ở quy mô sao. Traffic Monitor đặt phép đo ngay trên tuyến đang vận hành. | Từ đo cạnh băng tiến đến đo theo cảng, tuyến và cửa sổ quỹ đạo. Mạng tiếp tế Nguyệt trạm buộc người chơi phối hợp năng lượng, thông lượng và thời điểm giao. Mỗi số sản lượng có vị trí đo và kỳ đo rõ. [Youthcat, mô tả DSP](https://store.steampowered.com/app/1366540/Dyson_Sphere_Program/) · [Youthcat, thông báo về Traffic Monitor](https://store.steampowered.com/news/app/1366540/view/529869613052199063) |
| **Factorio: Space Age** cho mỗi hành tinh một ràng buộc chi phối khác nhau, như sản phẩm dễ hỏng ở Gleba, tái chế ở Fulgora và nhiệt ở Aquilo. Wube cũng mô tả cách họ đổi mô hình lưu chất để dễ dự đoán hơn ở quy mô lớn. **Shapez** rèn một tập nhỏ phép biến đổi trước khi ghép thành dây chuyền. | Bình Lưu dạy dòng hàng, Vọng Triều dạy thời điểm, Cao nguyên Gốm dạy mẻ và nhiệt, Bãi Dấu Tích dạy đồng sản phẩm. Mỗi vùng cho một lý do mới để dùng thiết bị đã biết. Dạy từng phép biến đổi bằng bài nhỏ trước khi yêu cầu triển khai trên cả đảo. [Wube, nội dung Space Age](https://www.factorio.com/space-age/content) · [Wube, Fluids 2.0](https://www.factorio.com/blog/post/fff-416) · [tobspr, shapez.io](https://github.com/tobspr-games/shapez.io) |
| **Opus Magnum** và **SpaceChem** dùng thao tác lắp ghép, biến đổi và lập lịch để tạo bài toán có thể thử nhiều phương án. Tài liệu của Zachtronics xác định mức trừu tượng của SpaceChem khi dùng để dạy. | Dùng cấu tử hư cấu có sổ bảo toàn, đồ thị biến đổi và nhịp cấp. So phương án theo sản lượng, diện tích, điện, phụ phẩm và độ ổn định. Tách luật biến đổi cấu tử khỏi mô hình tốc độ phản ứng. [Zachtronics, Opus Magnum](https://zachtronics.com/opus-magnum/) · [SpaceChem](https://www.zachtronics.com/spacechem/) · [Hướng dẫn SpaceChem cho giáo viên](https://www.zachtronics.com/images/SpaceChem%20-%20A%20Guide%20for%20Educators.pdf) |
| **Spore** tổ chức trải nghiệm theo nhiều quy mô, từ sinh vật đến cộng đồng và không gian. **Equilinox** khiến điều kiện sinh cảnh, các loài cùng tồn tại và lựa chọn tính trạng thành đối tượng thao tác. | Dùng Spore làm tham chiếu cho việc đổi quy mô quan sát. Dùng Equilinox làm tham chiếu cho nhiệm vụ phục hồi sinh cảnh. Toán di truyền của Mạch Nguồn dùng phân li và xác suất trên sinh vật hư cấu. Sinh thái dùng mô hình quần thể và quy tắc cá thể với giả định công khai. [EA, Spore](https://www.ea.com/games/spore/spore?steps=buy) · [ThinMatrix, Equilinox](https://www.equilinox.com/about/) |

### 2.2. Thiết kế học tập

| Nghiên cứu | Quyết định có thể kiểm bằng chơi thử |
|---|---|
| **Resnick**, bộ công cụ kiến tạo và thử sửa. Thiết bị lập trình được biến hành vi thành thứ người học có thể xây, quan sát và thay đổi. **diSessa**, năng lực dùng biểu diễn tính toán để suy nghĩ và trao đổi. | Cho tải một biến thể hoạt động sẵn, thay một quy tắc, quan sát hiệu ứng và chia sẻ biến thể có bản ghi. Một điều kiện viết bằng khối lệnh, bảng trạng thái và vết thực thi phải cùng chỉ đến một hành vi. [Programmable Bricks](https://www.media.mit.edu/~mres/papers/Programmable-Bricks-published-version.pdf) · [Designing for Tinkerability](https://www.media.mit.edu/publications/designing-for-tinkerability/) · [diSessa, Changing Minds](https://mitpress.mit.edu/9780262541329/changing-minds/) |
| **Wilensky–Resnick**, suy luận qua các cấp độ. **Wilensky–Papert**, *restructurations* qua biểu diễn tính toán. Đổi cách biểu diễn có thể đổi phép suy luận mà người học làm được. | Cho chuyển giữa luật cá thể, bản đồ vùng và đường quần thể. Hỏi cùng số sâu ban đầu nhưng phân bố khác nhau sẽ cho kết quả gì. Thước băng cũng dùng nguyên tắc này qua ba biểu diễn là kiện rời, khoảng cách và thông lượng của tuyến. [Thinking in Levels](https://ccl.northwestern.edu/1999/Wilensky%26Resnick_ThinkingLevels.pdf) · [Restructurations](https://ccl.northwestern.edu/2010/wilensky_restructurations_Constructionism%202010-latest.pdf) · [NetLogo, Wolf Sheep Predation](https://ccl.northwestern.edu/netlogo/models/WolfSheepPredation) |
| **PhET**, gợi ý qua khả năng thao tác, ràng buộc, tín hiệu và phản hồi. Các nghiên cứu phỏng vấn cho thấy thiết kế giao diện có thể định hướng khám phá. | Khi người chơi chạm cổng nóng, đồ thị ghim đúng biến nhiệt ở cổng đó. Vùng tham số hợp lệ hiện ngay trên thanh trượt. Bắt đầu với một câu hỏi và một biến điều khiển. Thêm đồ thị khi người học cần phân biệt hai giả thuyết. [PhET, nghiên cứu giao diện](https://phet.colorado.edu/publications/PhET_Interviews_II.pdf) · [Podolefsky, Moore và Perkins, implicit scaffolding](https://arxiv.org/abs/1306.6544) |
| **White–Frederiksen**, tiến trình mô hình nhân quả. **Schwarz và cộng sự**, mô hình hóa như xây, dùng, đánh giá và sửa mô hình. **Windschitl và cộng sự**, điều tra xoay quanh mô hình giải thích có thể kiểm được. | Cho người học dự đoán bằng mô hình đơn giản trước. Khi dữ liệu lệch, ghi điều kiện mô hình cũ vẫn dùng được, thêm đúng biến cần thiết, rồi kiểm trên dữ liệu giữ lại. Ví dụ, công suất theo chu kỳ mẻ đủ tốt ở điện ổn định. Khi cắt điện hai giây, phải thêm trạng thái công dở để dự báo thời điểm hoàn tất. [Causal model progressions](https://www.sciencedirect.com/science/article/pii/000437029090095H) · [ThinkerTools Inquiry Project](https://www.ets.org/research/policy_research_reports/publications/report/1997/cpws.html) · [Schwarz và cộng sự](https://doi.org/10.1002/tea.20311) · [Model-based inquiry](https://faculty.washington.edu/mwind/MWHome/downloads/MBI.pdf) |
| **Loewenstein**, tò mò khi nhận ra một khoảng trống thông tin. **Kapur**, giải vấn đề trước hướng dẫn có thể tạo tiền đề học khi tiếp theo có đối chiếu và củng cố. | Đưa ra hai xưởng cùng công suất ghi trên nhãn nhưng một xưởng ra ít hàng. Cho dự đoán và thử một thay đổi có thể hoàn tác tại bàn thử. Sau đó đối chiếu hai lời giải, mở biến phân biệt chúng và cho một ca chuyển giao. Đo xem người chơi tự đặt được câu hỏi gì, ngoài việc họ có bấm mở máy hay không. [Loewenstein, The Psychology of Curiosity](https://www.cmu.edu/dietrich/sds/docs/loewenstein/PsychofCuriosity.pdf) · [Kapur, Productive Failure](https://doi.org/10.1080/07370000802212669) · [Kapur, Productive Failure in Learning Math](https://doi.org/10.1111/cogs.12107) |

## 3. Bốn lớp mở của một thiết bị

| Lớp | Người chơi thấy và làm | Việc mở ra | Chi phí và rủi ro |
|---|---|---|---|
| **L0 · Vận hành** | Cổng vào/ra, hàng nào hợp lệ, công suất định mức, điện, trạng thái hiện tại và một nguyên nhân dừng dễ đọc. Đặt máy, nối cổng, chọn cấu hình đã chứng nhận. | Sản xuất cơ bản, thu nhập, thay thế linh kiện và khả năng chơi hết một nghề bằng thiết bị tiêu chuẩn hoặc mua dịch vụ của người khác. | Vật tư, chỗ đặt, tiêu thụ và bảo trì bình thường. |
| **L1 · Đo** | Gắn đầu đo hoặc dùng đầu đo có sẵn. Xem I/O theo thời gian, đường đáp ứng khi đổi tải, khoảng đo và cờ chờ hàng, thiếu điện, chặn đầu ra. So hai lần chạy. | Xác định nút thắt, chọn kích cỡ đệm, khai thác lịch chạy, lấy chứng cứ đầu tiên. Định mức có điều kiện đo và số đo thực tế đặt cạnh nhau. | Đầu đo đầu tiên ở Bình Lưu được cho mượn. Ca mẫu thường 20–60 giây mô phỏng. Đo thường diễn ra khi máy đang chạy. |
| **L2 · Giải cấu tạo** | Xem mặt cắt, nối bộ phận với trạng thái và phương trình. Sửa tham số trong giới hạn đã biết, chẳng hạn độ dẫn nhiệt, bán kính ống, ngưỡng van hoặc nhịp cấp. | Điều chỉnh hiệu suất, mở công thức mới đã kiểm, dẫn đồng sản phẩm, chuyển thiết bị sang môi trường mới. Tích điểm nghiên cứu từ dự đoán, phép thử có đối chứng và ứng dụng chuyển giao. | Đọc hồ sơ công khai hoặc khảo sát một bản mẫu. Mở vật lý tại xưởng thường tốn 1 Hồ sơ đúng bậc và 15–60 giây mô phỏng ngừng máy. Bài lớp học có bản mẫu cấp sẵn. |
| **L3 · Thiết kế lại** | Thay lõi có cổng tiêu chuẩn, ghép mô-đun, thiết kế mạng phản ứng hư cấu, viết bộ điều khiển, hoặc kiểm định một biến thể có mô hình khác. | Bản thiết kế riêng, tái sử dụng phụ phẩm liên xưởng, điều độ tự động, bài toán kỹ thuật mới và hồ sơ nghiên cứu tái lập được. | Vật tư nguyên mẫu, kỳ thử và kiểm định. Lắp tại hiện trường thường tốn 60–180 giây mô phỏng. Sai cấu hình gây hậu quả trong thế giới như giảm cấp nước, hụt sản lượng hoặc trễ chuyến. |

Các mức giá và thời gian trên là điểm cân bằng ban đầu. **Hồ sơ A–E** là vật phẩm vật lý theo Sandbox. **Điểm nghiên cứu** ghi nhận bằng chứng đã nộp, có thể chấm lại từ replay. Một phép thử có thể bác bỏ dự đoán ban đầu và vẫn đạt điểm tối đa nếu người chơi giải thích được sai lệch và kiểm lại bằng một biến thể. Lặp cùng cấu hình hoặc mua hồ sơ thiết bị không tự tạo thêm bằng chứng cá nhân.

Trình tự mở tại xưởng là `Đang chạy → Ngừng nạp → Cô lập → Mở → Lắp lại → Kiểm tra → Chạy`. Khi ngừng nạp, máy có thể hoàn thành mẻ an toàn trước khi tách. Chế độ dừng ngay giữ công dở, tồn và nhiệt theo luật của máy. Cổng vật lý ngừng nhận khi đã cô lập, hàng phía trước dồn theo luật băng. Các biến còn tương tác vật lý, chẳng hạn nhiệt truyền qua vỏ, tiếp tục tiến theo tick. Màn xác nhận hiện dự báo tồn đệm và hợp đồng có thể trễ. Đội có quyền làm trên một máy dự phòng, hoặc dùng snapshot bàn thử ở cùng điều kiện để giữ xưởng hoạt động.

**Cùng một cấu hình cho cùng một kết quả ở mọi lớp xem.** Một bể tiêu chuẩn đã dùng cân bằng vật chất và luật tăng trưởng nội bộ trước khi người chơi thấy phương trình. Hành động đặt cảm biến, thay lõi hay cô lập bể là lệnh mô phỏng có hệ quả. Phóng to mặt cắt và đổi cách trình bày phương trình chỉ thay giao diện.

### Tự phát hiện máy có thể mở

1. **Kiện đầu tiên.** Nối tuyến ở Bình Lưu. Khi kiện tới bến, đồng hồ bến cho ghim đường đếm lên cạnh băng. Lần đầu chỉ có một câu hỏi về sản lượng.
2. **Ngoại lệ nhìn thấy được.** Hai máy tách vỏ cùng nhãn 15 tấm/phút. Một máy đứng sau hai mẻ dù đầu tấm trống. Mũi tên ở cổng mảnh dẫn đến câu hỏi *“Hai mảnh đang ở đâu?”*. Đồ thị `mảnh trong máy` chạm 2 trước khi `tấm/phút` giảm. Nút **Xem cấu tạo** nằm ngay cạnh hai kênh đo.
3. **Nhân vật làm mẫu.** Nhóm **Người Giữ Mực** dự báo phút cổng lấy nước phải đóng. Xưởng **Gốm Đổi Mẻ** vẫn giao hàng khi phụ phẩm dồn vì có đường thu hồi. Họ công bố một dự đoán và để lại bản ghi đủ để người chơi làm phép đo riêng. Ở seed khác, lịch hoặc cấu hình của họ có thể hết hiệu lực.
4. **Thử trước, củng cố sau.** Cho thử tăng tốc, mở cổng phụ hoặc đặt kho trong bản sao. Hết một lượt ngắn, so hai vết chạy và làm rõ biến nhân quả. Gợi ý lần lượt nêu hiện tượng, đề xuất kênh đo, rồi đưa một ví dụ có cấu trúc. Người chơi được quay lại ca thật với một thay đổi nhỏ đã kiểm.
5. **Tìm lại được.** Mục *Điều tra được* trong thẻ công trình liệt kê các câu hỏi theo máy và vùng. Điều hướng hỗ trợ cả người chơi bỏ qua sự kiện đầu, dùng cảm ứng, hoặc tắt chuyển động.

## 4. Cây công nghệ đầy đủ

`M` Toán · `P` Vật lý · `C` Hóa học · `B` Sinh học · `E` Khoa học Trái Đất · `A` Thiên văn và không gian · `I` Tin học · `O` Kinh tế và vận trù.

**Cách đọc đồ thị.** Mỗi hàng có ba nút `a → b → c`. Nút `a` từ kỷ II trở đi nhận cạnh từ nút `b` cùng nhánh của kỷ ngay trước đó. Ví dụ `P2b → P3a`. Các cạnh bổ sung nằm ngay sau sơ đồ. Tiên quyết cùng đích được ghép **AND** khi cấp chứng nhận tự thiết kế. Người chơi có thể mua hoặc thuê dịch vụ đã chứng nhận và dùng ở L0. Giáo viên có thể cấp fixture và quyền mở bất kỳ nút nào theo mục tiêu buổi học.

```text
I · NỐI MẠCH                           Bình Lưu, làm quen với đo và vận hành
M1a Đổi đơn vị       -> M1b Thước băng       -> M1c Nhịp mẻ
P1a Đo chuyển động   -> P1b Công cơ          -> P1c Nhiệt kế
C1a Thẻ cấu tử       -> C1b Cân mẻ           -> C1c Kính nồng độ
B1a Ô sinh cảnh      -> B1b Đếm quần thể     -> B1c Nhật ký mẻ sống
E1a Bản đồ cao độ    -> E1b Cọc nước         -> E1c Nhật ký gió
A1a Đồng hồ trời     -> A1b Bản đồ thiên cầu -> A1c Trạm đo bóng
I1a Cờ nhị phân      -> I1b Bộ lọc mã        -> I1c Vết sự kiện
O1a Sổ giá           -> O1b Kho FIFO         -> O1c Thẻ giao hàng

II · PHÂN DÒNG                         Cửa vào · 12 Hồ sơ A
M2a Bội nhịp         -> M2b Đồ thị tích lũy  -> M2c Sai số cảm biến
P2a Palăng           -> P2b Guồng            -> P2c Chia watt
C2a Phối liệu giới hạn -> C2b Tách đồng phẩm -> C2c Tái chế mảnh
B2a Mẻ lên men       -> B2b Lai một locus    -> B2c Chuỗi thức ăn
E2a Lõi khoan        -> E2b Đo phẩm cấp      -> E2c Lịch cảng
A2a Đĩa định hướng   -> A2b Trạm bức xạ      -> A2c Lịch chiếu sáng
I2a Cổng logic       -> I2b Timer            -> I2c Bộ đếm
O2a Giá vốn          -> O2b Lô đặt hàng      -> O2c Vé bến

III · LIÊN KẾT                         Cửa vào · 24 A + 16 B
M3a Đồ thị mạng      -> M3b Lát cắt          -> M3c Dư lượng khớp mô hình
P3a Áo nhiệt         -> P3b Bầu khí          -> P3c Ống trở
C3a Phản ứng thuận   -> C3b Cân bằng động    -> C3c Xúc tác
B3a Bể tăng trưởng   -> B3b Cột enzyme      -> B3c Mạng sinh cảnh
E3a Pha triều        -> E3b Tuyển quặng      -> E3c Bản đồ độ tin cậy
A3a Vòng tròn Kepler -> A3b Xung quỹ đạo     -> A3c Đo phổ và công suất
I3a Máy trạng thái   -> I3b Liên động        -> I3c Khóa đường ray
O3a Tồn và độ trễ    -> O3b Giá biên         -> O3c Đồ thị vận tải

IV · DỰ PHÒNG                          Cửa vào · 32 B + 24 C
M4a Sai phân         -> M4b Sai số bước      -> M4c Ước lượng tham số
P4a Mạch RC          -> P4b Thấu kính        -> P4c Cộng hưởng
C4a Ô điện hóa       -> C4b Dây polymer      -> C4c Nhiệt phản ứng
B4a Bioreactor       -> B4b Dịch sâu hư cấu  -> B4c Quần xã theo ô
E4a Khí tượng ô      -> E4b Hiệu chuẩn dự báo -> E4c Cửa ngập
A4a Ngân sách delta-v -> A4b Hohmann         -> A4c Cửa sổ pha
I4a DSL điều khiển   -> I4b PID              -> I4c Lập lịch tác vụ
O4a Quy hoạch tuyến tính -> O4b Dòng chi phí nhỏ -> O4c Chứng nhận cận

V · ĐIỀU PHỐI                          Cửa vào · 48 C + 32 D
M5a Cân bằng ma trận -> M5b Xác suất có điều kiện -> M5c Nhận dạng mô hình
P5a Động cơ từ       -> P5b Đổi pha          -> P5c Mạng áp suất–nhiệt
C5a Mạng phản ứng    -> C5b Cân bằng nhiều pha -> C5c Vật liệu vòng kín
B5a Chemostat        -> B5b Di truyền nhiều locus -> B5c Phân mảnh sinh cảnh
E5a Dòng lưu vực     -> E5b Điều độ bão      -> E5c Dự trữ mỏ
A5a Ghép tầng        -> A5b Gặp và ghép trạm -> A5c Trạm Kinh Tuyến
I5a Mạng thông điệp  -> I5b Điều độ liên vùng -> I5c Kiểm chứng bất biến
O5a Quy hoạch nguyên -> O5b Giá ngoại tác    -> O5c Biên Pareto

VI · KIỂM CHỨNG                        Cửa vào · 64 D + 48 E
M6a Thiết kế thí nghiệm -> M6b Độ nhạy       -> M6c Lượng hóa bất định
P6a Hiệu chuẩn liên miền -> P6b Bảo toàn lưới -> P6c Mô hình tín hiệu ghép
C6a Suy tham số động học -> C6b Điều khiển phản ứng -> C6c Thiết kế quy trình
B6a Cá thể ↔ ODE     -> B6b Sinh cảnh khép vòng -> B6c Đánh giá độ bền
E6a Kịch bản khí hậu -> E6b Giá trị thông tin -> E6c Phục hồi lưu vực
A6a Nguyệt trạm Viễn Tiêu -> A6b Vận tải cận nguyệt -> A6c Đài khảo sát
I6a Bộ kiểm vết chạy -> I6b Tác nhân headless -> I6c Kiểm chứng bộ điều khiển
O6a Tối ưu vững      -> O6b Hợp đồng mạng    -> O6c Đánh giá ngoài mẫu
```

**Cạnh bổ sung.** Mỗi nhóm trong cột giữa là một tập cạnh đầy đủ và chỉ trỏ tới kỷ sau. Tách bản đồ trong game theo kỷ và ghim đúng cạnh đang cản tiến độ.

| Đích | Điều kiện bổ sung | Năng lực được ghép |
|---|---|---|
| II | `M2a ← O1b` · `P2c ← M1b` · `C2a ← M1a` · `B2a ← C1b,P1c` · `E2c ← E1b,O1c` · `A2b ← P1b` · `I2a ← M1a` · `O2c ← I1c` | Đếm theo biên, đổi đơn vị, đối chiếu nhật ký và vận hành theo thời điểm. |
| III | `M3b ← O2c` · `P3a ← P2c` · `P3b ← C2a` · `C3b ← M2b` · `B3a ← B2a,M2b` · `E3a ← A2c,E2c` · `E3b ← C2b` · `A3a ← A2b,M2a` · `I3a ← O2c` · `O3c ← E2c` | Thêm giới hạn phục vụ, cân vật chất, đồ thị thời gian, lịch thiên văn và thời lượng chiếm cổng. |
| IV | `P4a ← I2c,M3c` · `P4c ← I2b,M3c` · `C4a ← P2c,C3a` · `C4b ← C3a` · `B4a ← P3a,C3a,B3b` · `B4b ← B3c,M3c` · `E4a ← P3b,P3c` · `E4c ← E3a,P3c` · `A4a ← C2a,P2b` · `A4b ← A3a,A3b` · `I4a ← I3b` · `I4b ← P3a` · `O4a ← M3b` · `O4b ← O3c,M3b` | Bioreactor ghép nhiệt với động học và enzyme. Xưởng đẩy quỹ đạo nhận tài nguyên từ hóa học hư cấu và dùng cân bằng năng lượng. Đê lấy dữ liệu triều và thủy lực. |
| V | `P5c ← E4c,C4c` · `C5b ← P3a,C4c` · `B5a ← I4b,P3c` · `E5b ← O4b,E4b` · `A5b ← I4c,A4c` · `A5c ← P4b,A4c,O4b` · `I5b ← A4c,O4a` · `O5a ← I4c` | Điều độ theo cửa sổ, ổn định dòng nuôi, liên lạc quang và vận tải có công suất hữu hạn. |
| VI | `P6b ← C5a,E5a` · `C6c ← O5c,P5c` · `B6b ← P5c,C5c` · `E6c ← B5c,O5b` · `A6a ← A5c,P5c,B5a,I5b,O5a` · `A6b ← A5b,E5b` · `I6b ← M5b,I5c` · `O6a ← M5b,O5a` | Từ xưởng đơn sang mạng ghép mô hình, điều phối tài nguyên dùng chung và kiểm ngoài điều kiện đã luyện. |

Các nút `c` mở chuyên môn và công cụ kiểm tra, vì vậy một người có thể đi lên theo trục `a/b` rồi quay lại. Điểm gặp của các nhánh cũng là **hợp đồng có người dùng thật trong thế giới**. Cao nguyên Gốm cần bộ trao đổi nhiệt và đầu ra mảnh. Vọng Triều cần dự báo, bể đệm và vận tải theo lịch. Trạm Kinh Tuyến cần giao hàng đúng pha, theo dõi điện, truyền tin và ghép trạm. Viễn Tiêu thêm chu kỳ chiếu sáng, vật liệu địa phương, kho nước, hồi nhiệt và vận hành qua gián đoạn tiếp tế.

## 5. Danh mục 52 máy và quá trình

**Cách đọc.** Cột hộp đen ghi hành vi ở cấu hình chuẩn, với tốc độ cụ thể khi mã hiện tại hoặc bài mẫu đã định nghĩa. Máy mới có thẻ định mức sinh từ một cấu hình chuẩn, kèm tải, nguồn, nhiệt độ và điều kiện thử tương ứng. Cột mô hình có hai mức biểu diễn. Mức đầu dùng đếm, tỉ số, đồ thị hoặc mô hình vật lý tối giản. Mức sau nêu phương trình hoặc bài toán thực thi. Khi dùng số liệu cho một nút, catalog phải chỉ rõ trạng thái, đơn vị và biên đo.

**Cách lưu số.** `Đếm` là lượng hoặc tick nguyên. `Tỉ lệ` là số hữu tỉ hoặc fixed-point có thang khai báo. `Bảng` là lookup table nguyên có miền và sai số. `Dòng` là chuyển lượng giữa các kho với phần dư và sổ biên. `Bước` là cập nhật khác biệt theo tick hoặc epoch. Các ký hiệu \(h,Q,C,S\) mang nghĩa trong từng hàng.

### 5.1. Toán học · 6 thiết bị

| Hộp đen | Mô hình từ phổ thông đến đại học | Mở ra, liên ngành và kernel |
|---|---|---|
| **M1b · Thước băng.** Đếm kiện/mét và kiện/phút. | Cơ bản \(v=d/t,\ q=v/g\) khi khoảng kiện đều \(g\). Sâu hơn \(q=\rho v\) qua tiết diện, \(N_{k+1}=N_k+a_k-b_k\) trên đoạn. Tách công suất nén khỏi lưu lượng đo. | Đo băng 240/400 và phát hiện nguyên liệu thưa. P, O. Đếm giao dịch, khoảng cách của transport line. |
| **M2a · Bàn ghép nhịp.** Gợi ý số máy ép và lắp. | \(q=60n/\tau_s\), nhịp chung \(\operatorname{lcm}(4,6)=12\) s. Sâu hơn \(Sx+b=0\) là cân bằng dòng ổn định, \(x\) là vector mẻ/đơn vị thời gian. | Thiết kế 2 ép : 3 lắp và dự đoán dòng dư. C, O. Đếm tick/mẻ, ma trận hệ số nguyên. |
| **M2b · Đồng hồ tồn.** Hiện lúc kho đầy. | \(N=N_0+(a-b)t\) với hai suất không đổi và kho chưa chạm biên. Sâu hơn \(N(t)=N_0+\int_0^t(q_{\rm in}-q_{\rm out})\,ds\), tích phân trong game là tổng giao dịch. | Đặt kho theo biên độ xung, phân biệt tốc độ và lượng tích lũy. O, E. Đếm theo cạnh, thời điểm chặn chính xác. |
| **M3b · Máy quét lát cắt.** Ước tính trần đưa hàng sang bờ. | Tuyến nối tiếp lấy \(\min c_e\), tuyến song song độc lập cộng công suất. Sâu hơn, với dòng một loại và đồ thị tĩnh, \(0\le f_e\le c_e,\ Bf=b\), `max flow = min cut`. | Hiện cạnh cắt và cận để chọn nơi nâng cấp. O, I. Dòng nguyên, thứ tự cạnh ổn định. Hẹn giờ và nhiều loại hàng cần mô hình mở rộng. [Ford–Fulkerson](https://www.cs.yale.edu/homes/lans/readings/routing/ford-max_flow-1956.pdf) |
| **M4c · Bàn khớp đường cong.** Ước lượng hệ số từ số đo. | Cơ bản hệ số dốc \(\Delta y/\Delta x\), độ lệch \(e_i=y_i-\hat y_i\). Sâu hơn khớp \(\arg\min_\theta\sum_i w_i e_i^2\), kiểm phần dư và tính nhận dạng. | Phân biệt rò nhiệt, sai hiệu chuẩn và biến còn thiếu. P, B, E. Lưới tham số nguyên có điểm hòa ổn định, giữ riêng tập kiểm. |
| **M6a–c · Bàn thiết kế thí nghiệm.** So biến thể qua seed. | Cơ bản \(\bar d=\sum d_i/n\) với \(d_i\) là chênh lệch của cặp cùng seed. Sâu hơn dùng sai phân \(\bigl(f(\theta+h)-f(\theta-h)\bigr)/(2h)\), lấy mẫu theo khối và khoảng bất định. | Khảo sát độ nhạy, nhiễu và độ bền của cả mạng. Mọi nhánh. Seed cố định, đếm/sắp mẫu nguyên, báo bất định ngoài kernel nếu chỉ phục vụ trình bày. |

### 5.2. Vật lý · 10 thiết bị

| Hộp đen | Mô hình từ phổ thông đến đại học | Mở ra, liên ngành và kernel |
|---|---|---|
| **P2a · Palăng.** Nâng kiện đến một cao độ. | Cân bằng mômen \(F_1l_1=F_2l_2\) cho đòn lý tưởng. Công nâng \(mgh\), \(P_{\rm in}=mgv/\eta\) khi nâng đều. Bàn thử sâu có \(\tau_{\rm net}=J\dot\omega\). | Đổi tỉ số truyền để cân lực, tốc độ và watt. E, I. Tỉ số răng nguyên, tích lũy công và chuyển trạng thái khi đến hành trình. |
| **P2b · Guồng Máng.** Cấp điện từ nước chảy. | \(P=\eta\rho g qH\) với \(q\) thể tích/giây và \(H\) cột áp hữu ích. Đường hiệu suất \(\eta(q,\omega)\) có miền hiệu lực. | Chọn tải và bể đệm theo lưu lượng. E, O. Bảng hiệu suất, sổ lượng nước và năng lượng. |
| **P2c, P4a · Tủ cấp điện và mạch RC.** Tủ chia watt. Bản RC giữ hoặc làm chậm tín hiệu. | Lưới cơ bản \(s=\min(1200,\lfloor1200S/D\rfloor)\), công mẻ tăng theo \(s\). Bản DC sâu dùng \(V=IR,\ \sum I=0,\ C\dot V=(V_s-V)/R\). RC dùng cập nhật rời rạc công bố ở từng cấu hình. | Phân biệt thiếu công suất, sụt áp và đáp ứng quá độ. I, C. Epoch công cho lưới cơ bản, fixed-point volt/ampere cho bàn DC. Ghép qua cổng watt có định mức và sổ năng lượng. |
| **P3a · Áo nhiệt Hạ Lò.** Hạ hoặc giữ nhiệt mẻ. | \(Q=C\Delta T\), \(C=mc_p\). Mô hình nút \(C_i\dot T_i=\sum_j G_{ij}(T_j-T_i)+P_i\), với \(G\) tính bằng W/K. | Tái dùng nhiệt thải, tăng cách nhiệt, tìm cảm biến có giá trị. C, B. Chuyển năng lượng đối xứng, bảng \(c_p\) khi dải nhiệt rộng. |
| **P3b · Bầu khí.** Cấp khí và báo áp suất. | Ở \(n,T\) cố định, \(pV\) không đổi. Sâu hơn \(pV=nRT\), \(p_i=x_i p\) cho hỗn hợp khí lý tưởng trộn đều. Nén nhanh cần sổ công và năng lượng để cập nhật \(T\). | Tách thiếu lượng khí khỏi đổi áp do thể tích/nhiệt, dự trữ khí cho trạm. E, A. Mol, thể tích, mK và năng lượng fixed-point. |
| **P3c · Bơm và ống trở.** Chuyển lưu chất giữa hai bể. | Cân bể \(dV/dt=q_{\rm in}-q_{\rm out}\). Với ống tròn, dòng tầng phát triển đầy đủ, \(q=\pi r^4\Delta p/(8\mu L)\). Bản mạng dùng đặc tuyến bơm, cột áp và trở theo miền dòng. | Chọn bán kính, phân áp và chống cạn. B, E. Bảng dẫn suất, chuyển lượng bảo toàn, epoch áp suất. |
| **P4b · Cụm kính Tiêu Tuyến.** Hội tụ ảnh lên đầu đo. | Dựng tia qua quang tâm và tiêu điểm. Thấu kính mỏng cận trục \(1/f=1/d_o+1/d_i,\ m=-d_i/d_o\). Bản sâu ghép ma trận truyền tia với quy ước trục thống nhất. | Căn cảm biến tuyển quặng và kính trạm, khai báo trường hợp ảnh ảo. E, A. Tọa độ fixed-point, phân loại khoảng gần tiêu điểm thay phép chia gần suy biến. |
| **P4c · Hộp cộng hưởng.** Lọc hoặc khuếch đại dao động đo được. | \(v=f\lambda\). Dây hai đầu cố định \(f_n=nv/(2L)\). Mô hình cưỡng bức \(m\ddot x+b\dot x+kx=F_0\cos\omega t\). | Tách tín hiệu và nhiễu, nhận bí danh lấy mẫu, chọn dải lọc. I, M. Pha nguyên và bảng sin, dùng nghiệm/đường đáp ứng đã kiểm khi vượt băng thông bước tích phân. |
| **P5a · Servo cảm ứng.** Biến điện thành mômen. | Công trục \(P=\tau\omega\). Mô hình động cơ DC tương đương \(L\dot i=V-Ri-k_e\omega,\ J\dot\omega=k_ti-\tau_L-b\omega\). Khái niệm máy phát nối với \(\mathcal E=-d\Phi/dt\). | Thiết kế kéo nặng, vết dòng khi kẹt và thu hồi năng lượng với mô-đun có cổng nhận. I, A. Fixed-point, bước nội bộ ổn định, sổ hao hụt điện–cơ. |
| **P5b–c · Bình chuyển pha.** Hấp thụ nhiệt và tạo dòng ngưng tụ. | \(Q=mL\) trong khoảng đổi pha ở áp suất tham chiếu. Mô hình enthalpy \(H=m h(T,p,\text{pha})\); trong vùng hai pha, \(x=(h-h_f)/(h_g-h_f)\) cho phần khối lượng hơi. | Lưu trữ nhiệt, thu nước, ghép nhiệt–áp tại Nguyệt trạm. C, B, A. Bảng enthalpy theo miền, cân khối lượng và năng lượng. [NIST, dữ liệu nhiệt vật lý lưu chất](https://webbook.nist.gov/chemistry/fluid/) |

### 5.3. Hóa học · 6 thiết bị

`A`, `B` và các phân tử ghép trong nhánh này là cấu tử hư cấu. Công thức dùng để học đại lượng bảo toàn, động học và thiết kế hệ thống.

| Hộp đen | Mô hình từ phổ thông đến đại học | Mở ra, liên ngành và kernel |
|---|---|---|
| **C2a · Bàn phối liệu.** Đổi cấu tử thành vật liệu ghép. | \(2A+B\rightarrow A_2B\), số mẻ \(m=\min(\lfloor n_A/2\rfloor,n_B)\). Dạng chung \(n'=n+S\xi,\ AS=0\) với \(A\) là ma trận thành phần. | Định cỡ hai nguồn, thu phần dư, kiểm biến thể cân bằng. M, O. Lượng nguyên, giữ chỗ đầu vào và đầu ra nguyên tử theo mẻ. |
| **C2b–c · Máy tách vỏ.** Hai vỏ → một tấm và một mảnh trong 80 tick đủ điện. | Cơ bản sau \(k\) mẻ có \(k\) tấm và \(k\) mảnh. Sâu hơn \(b_{i,k+1}=b_{i,k}+y_i m_k-d_{i,k}\), mẻ mới cần \(b_i+y_i\le B_i\) cho mỗi cổng đã xét lưu kho. | Biến mảnh thành đầu vào, tìm hiệu suất thu hồi thực. E, O. Hai buffer độc lập, giao dịch mẻ. Vỏ → tấm/mảnh là tách cơ học, dùng để dạy cân bằng dòng và đồng sản phẩm. |
| **C3a–b · Bình thuận nghịch.** Chuyển A qua lại B. | Tốc độ trung bình \(\Delta[B]/\Delta t\). Mô hình bậc nhất trộn đều \(\dot b=k_f a-k_r b,\ a+b=N\). Ở cân bằng chi tiết của mô hình, \(b/a=k_f/k_r\). | Chọn thời gian lưu hoặc rút sản phẩm. B, P. Hai tốc độ không âm và một biến chuyển ròng bảo toàn, tích phân có miền ổn định. |
| **C3c, C4c · Lõi xúc tác Gốm.** Rút thời gian đạt thành phần đích. | So thời gian tới cùng mức chuyển hóa. Sâu hơn \(k=A_0e^{-E_a/(RT)}\) trong dải hiệu chuẩn. Ở fixture thuận nghịch, xúc tác nhân cả \(k_f,k_r\) với cùng hệ số để giữ cân bằng ở cùng \(T\). | Phân biệt tăng tốc và tăng hiệu suất cân bằng. Ghép với áo nhiệt và hiệu ứng nhiệt của mẻ. P, B. Bảng \(k(T)\), phiên bản hệ số và sổ năng lượng. |
| **C4a · Ô điện hóa Phiến.** Nhận tải và cấp điện từ hai kho trạng thái. | \(Q=It\), năng lượng tại cổng \(E=\int VI\,dt\). Sâu hơn \(E_{\rm oc}=E^\circ-\frac{RT}{zF}\ln Q_r,\ V=E_{\rm oc}-IR_{\rm int}\) khi xả trong mô hình một điện trở. Liên hệ lượng chuyển với điện tích qua \(zF\). | Tính dung lượng khả dụng và sụt áp theo tải, ghép mạng trạm. P, A. Đếm điện tích, bảng điện thế mạch hở trong miền hoạt độ hợp lệ. |
| **C4b, C5c · Kéo Dây Màng.** Nhận cấu tử hai đầu chức năng và cho lô polymer. | Đếm phần liên kết đã hình thành \(p\). Với trùng ngưng bậc, hệ hai chức cân bằng nhóm chức, không vòng và giả định phản ứng đồng đều, \(\bar X_n=1/(1-p)\). | Chọn cấp độ chuyển hóa để đạt chiều dài trung bình, tách lô ngoài chuẩn, thiết kế tái chế. P, O. Tỉ số nguyên và giới hạn miền \(p<1\). |

### 5.4. Sinh học · 6 thiết bị

Các mô hình dưới đây vận hành trên quần thể và cấu tử hư cấu. Đơn vị chuẩn hóa ở bàn thử dùng để đọc đồ thị và kiểm phương trình. Chúng không gắn với chủng thực, trình tự gen hay quy trình nuôi cấy ngoài đời.

| Hộp đen | Mô hình từ phổ thông đến đại học | Mở ra, liên ngành và kernel |
|---|---|---|
| **B2a · Vại lên men Xơ.** Biến cơ chất ảo thành lô xơ và dòng phụ. | Đọc đồ thị bắt đầu chậm, tăng và chững. \(X_{k+1}=X_k(1+\mu h)\) mô tả một khoảng tăng gần hàm mũ. Dạng mẻ \(\dot X=\mu(S,T)X,\ \dot S=-\dot X/Y\) áp dụng khi bỏ qua duy trì và chết. | Phân biệt tuổi mẻ, lượng cơ chất và tác động của nhiệt. C, P. Dòng cơ chất–sinh khối, đồng sản phẩm theo sổ cấu tử của game. |
| **B4a, B5a · Bioreactor và chemostat.** Cấp xơ liên tục. | Người mới so dòng cấp, dòng lấy và đồ thị \(X,S\). Bản trộn đều \(\dot X=(\mu-D)X,\ \dot S=D(S_{\rm in}-S)-\mu X/Y\), \(D=q/V,\ \mu=\mu_{\max} S/(K_s+S)f_T\). | Chọn khoảng lưu, thấy washout khi không giữ được tăng trưởng bù pha loãng, ghép PID và vòng nhiệt. P, C, I. Bước chậm có chuyển lượng bảo toàn, giới hạn trạng thái không âm. |
| **B3b · Cột enzyme.** Tăng tốc chuyển cơ chất ảo. | Tăng cơ chất làm tốc độ tăng rồi bão hòa. Tốc độ đầu \(v=V_{\max}[S]/(K_m+[S])\), trong miền giả thiết Michaelis–Menten. | Ước lượng \(K_m,V_{\max}\) từ nhiều tải, chọn số cột và lượng nạp. C, M. Tỉ lệ fixed-point, giới hạn chuyển bởi tồn. [Michaelis–Menten, bản dịch và phân tích bài gốc](https://pmc.ncbi.nlm.nih.gov/articles/PMC3381512/) |
| **B3c, B4c · Ô phục hồi sinh cảnh.** Tăng số cá thể hữu ích và cải thiện chất lượng vùng. | Tăng trưởng logistic \(\dot N=rN(1-N/K)\) cho một quần thể trong điều kiện cố định. Bản sâu dùng cặp tương tác \(\dot X=rX(1-X/K)-aXY,\ \dot Y=eaXY-mY\) hoặc chạy cá thể theo ô. | So tăng sức chứa, nối hành lang và tạo điểm trú. E, M. Bước quần thể hoặc sự kiện cá thể theo seed, biểu đồ cho thấy giả định trộn đều hoặc không gian. |
| **B2b, B5b · Vườn lai Hạt Đèn.** Cho các kiểu hình lá ảo. | `Aa × Aa` cho kỳ vọng kiểu gen \(1:2:1\); trội hoàn toàn cho kiểu hình \(3:1\). Với locus phân li độc lập, nhân xác suất; khi xét liên kết, dùng xác suất giao tử từ mô hình riêng. | Dự đoán phân bố lô và độ dao động mẫu. M, I. Bảng tổ hợp nguyên và PRNG theo phép lai, kiểu gen là token hư cấu. |
| **B4b, B6a · Trạm giám sát sâu bệnh.** Chỉ nơi cần giảm giao nối giữa luống. | Đếm \(S,I,R\). Mô hình SIR kín, trộn đều \(\dot S=-\beta SI/N,\ \dot I=\beta SI/N-\gamma I,\ \dot R=\gamma I\); đầu đợt giảm nếu \(\beta S/(\gamma N)<1\). Bản ô so kết quả khi các cụm tiếp xúc khác nhau. | Phân biệt mức lan và số đã mất, thử ngăn lây giữa luống và kiểm hiệu quả qua seed. E, M, I. Chuyển người đếm theo khoang chuẩn hóa hoặc cá thể hư cấu. [Kermack–McKendrick, mô hình dịch gốc](https://pubmed.ncbi.nlm.nih.gov/2059741/) |

### 5.5. Khoa học Trái Đất · 6 thiết bị

| Hộp đen | Mô hình từ phổ thông đến đại học | Mở ra, liên ngành và kernel |
|---|---|---|
| **E1a, E2a · Lõi khoan.** Hiện lớp đá và ước lượng quặng. | Đọc độ dày và phẩm cấp từng lớp. \(\bar g=\sum_i m_i g_i/\sum_i m_i\), với \(m_i=\rho_iV_i\). Bản sâu so sai số chọn mẫu và tự tương quan không gian. | Chọn giếng và lấy mẫu thứ hai ở vùng bất định. C, M. Chunk theo seed, khối lượng và phẩm cấp fixed-point. |
| **E3b · Máy tuyển.** Chia quặng thành tinh và đuôi. | \(m_f=m_c+m_t,\ m_fg_f=m_cg_c+m_tg_t\), thu hồi \(R=m_cg_c/(m_fg_f)\). Sâu hơn dùng đường thu hồi–phẩm cấp và kiểm tính khả thi của cả hai dòng. | Quyết định thu hồi thêm hay tăng phẩm cấp, dùng đuôi làm cốt liệu phù hợp. C, O. Giải cặp dòng nguyên có phần dư, bảo toàn từng cấu tử. |
| **E3a · Cọc triều Vọng.** Báo mực nước và giờ mở cảng. | Đọc biên độ, chu kỳ và mốc vượt ngưỡng. \(\zeta=\zeta_0+\sum_j A_j\cos(\omega_jt+\phi_j)\) với các thành phần đã hiệu chuẩn cho địa điểm. | Tách ngày cao và thấp, hẹn bơm và sà lan. A, P, O. Pha nguyên, bảng cos và quét ngưỡng theo lịch. [NOAA, các thành phần điều hòa của triều](https://tidesandcurrents.noaa.gov/about_harmonic_constituents) |
| **E4a, E4b · Đài gió mưa.** Phát bản tin xác suất theo vùng. | Đọc gió, ẩm, áp và xác suất mưa. Bản game dùng trạng thái thời tiết \(p_{t+1}=p_tT\) theo mùa, cùng chuyển ẩm giữa ô. Chấm bản tin nhị phân bằng Brier \((p-y)^2\). | Phân biệt dự báo đã hiệu chuẩn và đoán đúng một lần, định lịch sản xuất. M, O, P. Ma trận xác suất nguyên tổng đúng thang, RNG theo vùng/epoch. Đây là mô hình thống kê vùng hư cấu. [NOAA, đọc bản đồ thời tiết](https://www.noaa.gov/jetstream/wxmaps) |
| **E4c, E5a · Đập giữ nước.** Giảm đỉnh dòng vào bến. | \(\Delta V=V_{\rm mưa}+V_{\rm vào}-V_{\rm thấm}-V_{\rm ra}\). Bản sâu chia lưu vực thành thể tích kiểm soát, \(V_i'=V_i+h(\sum_j q_{ji}-\sum_j q_{ij}+s_i)\). | So bề mặt thấm, cửa tràn, bể trước bão, và ảnh hưởng hạ lưu. P, B. Dòng theo cạnh ghép cặp, địa hình và mưa là điều kiện biên. |
| **E5c, E6b · Trạm khảo sát dự trữ.** Dự báo sản lượng mỏ còn lại. | \(R_{t+1}=R_t-x_t\). Dùng phân bố phẩm cấp từ mẫu, \(E[V]=\sum_s p_s V_s\). Giá trị thông tin là mức cải thiện quyết định kỳ vọng sau quan sát, trừ chi phí lấy mẫu nếu tính lợi ích ròng. | Chọn khoan, tái chế, mua ngoài hoặc bảo tồn vùng. M, O. Seed địa chất cố định, quan sát có quyền, sổ khai thác nguyên. |

### 5.6. Thiên văn và không gian · 6 thiết bị

| Hộp đen | Mô hình từ phổ thông đến đại học | Mở ra, liên ngành và kernel |
|---|---|---|
| **A2b, A3c · Tấm thu Dòng Phổ.** Cấp watt theo độ sáng và hướng. | \(F=L_\star/(4\pi r^2)\), \(P=\eta AF\max(0,\cos\theta)\) khi được chiếu trực tiếp. Bản sâu tích hợp phổ theo đáp ứng tấm và cắt nguồn qua bóng che hình học. | Chọn hướng, diện tích và sức chứa pin. Đưa tấm ra xa gấp đôi cho \(1/4\) thông lượng với cùng sao. P, E, O. Tỉ lệ, cos bảng, cửa sổ bóng nguyên. |
| **A3a–b · Đài quỹ đạo.** Hiện vòng đi và thời gian qua mốc. | Quỹ đạo tròn \(v=\sqrt{\mu/r},\ T=2\pi r/v\). Bản hai vật \(T=2\pi\sqrt{a^3/\mu},\ v^2=\mu(2/r-1/a)\) cho quỹ đạo Kepler. | Đổi chu kỳ, phân biệt cao độ và bán kính, đặt xung tiếp tuyến. M, P. Phần tử quỹ đạo lượng tử hóa, tiến pha theo thời gian. [NASA, Gravity & Mechanics](https://science.nasa.gov/learn/basics-of-space-flight/chapter3-2/) |
| **A4a, A5a · Khoang đẩy Lam.** Cho ngân sách \(\Delta v\) từ hộp chất đẩy hư cấu. | \(\Delta v=v_e\ln(m_0/m_f)\) với \(v_e\) không đổi và bỏ tổn thất ngoài. Tổng \(\Delta v\) qua tầng tính theo khối lượng còn gắn trước và sau mỗi lần đốt, bỏ tầng ở sự kiện riêng. | Chọn tải, tầng và dự phòng. Công thức sản xuất trong game chỉ cho vật phẩm hư cấu. C, M, O. Khối lượng nguyên, `ln` bảng, giao dịch tách tầng. [NASA Glenn, phương trình tên lửa lý tưởng](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/ideal-rocket-equation/) |
| **A4b–c · Bàn cửa sổ.** Cho giờ đi và hai xung của chuyến hàng. | Với hai quỹ đạo tròn đồng phẳng, \(a_H=(r_1+r_2)/2,\ t_H=\pi\sqrt{a_H^3/\mu}\). Pha đích trước nguồn lúc rời đi \(\phi_0=\pi-n_2t_H\pmod{2\pi}\), \(n_2=\sqrt{\mu/r_2^3}\). Hai xung lấy chênh lệch vận tốc vis-viva với vận tốc tròn ở mỗi đầu. | Phân biệt đủ \(\Delta v\), đúng pha và gặp đúng đích. I, O. Bảng số nguyên, quét epoch cửa sổ, kiểm trạng thái đến. [NASA, Trajectories](https://science.nasa.gov/learn/basics-of-space-flight/chapter4-1/) |
| **A5b–c · Cổng ghép Trạm Kinh Tuyến.** Nhận hàng khi tàu tới đủ điều kiện. | Đọc khoảng cách và chênh vận tốc. Dạng mô hình quỹ đạo kiểm \(\|\Delta\mathbf r\|\le r_{\rm lim},\ \|\Delta\mathbf v\|\le v_{\rm lim}\) và cửa rảnh. Mô hình tương đối tuyến tính gần quỹ đạo tròn có thể mở ở bàn sâu. | Ghép trạm, đặt chỗ hữu hạn, làm logistics dài hạn. P, I, O. So bình phương chuẩn ở số nguyên rộng, đặt chỗ và chuyển hàng nguyên tử. |
| **A6a–c · Nguyệt trạm Viễn Tiêu.** Duy trì điện, nước, nhiệt và liên lạc qua chu kỳ tối. | \(E'=E+h(P_{\rm vào}-P_{\rm tải})\) ở mức nhập môn, mở rộng hiệu suất nạp/xả, giới hạn pin và sổ thiếu tải. Tản nhiệt gần đúng \(P_{\rm rad}=\epsilon\sigma A(T^4-T_{\rm sink}^4)\) trong hình học trao đổi đơn giản đã khai báo. | Trữ nước và điện, điều độ tải, thiết kế hai tuyến tiếp tế và hai đường truyền. P, B, I, O. Epoch bóng, sổ năng lượng và luồng hàng, bảng \(T^4\). |

Trạm Kinh Tuyến có thể bắt đầu bằng lịch tàu và điện mua sẵn. Gương Kinh Tuyến dùng các chỉ tiêu Sandbox đã có, gồm 600 W được cấp, hai uplink khác tuyến trong 12.000 tick và hai thử nghiệm khác seed. Viễn Tiêu thêm một kỳ vận hành có mất tuyến, một kỳ tối và bài toán đủ tải thiết yếu sau mỗi kỳ. Mỗi đội có thể chuyên một ngành và bán năng lực cho đội khác. Sau mốc này, quỹ đạo nghiêng, rendezvous nhiều xung, quản lý tản nhiệt dài hạn và các mùa thay điều kiện cung ứng tạo đề tài mới trên cùng thế giới. [Đích khoa học trong Sandbox](docs/ai-reviews/factory-map/RESEARCH_SANDBOX_CODEX.md:356)

### 5.7. Tin học · 6 thiết bị

| Hộp đen | Mô hình từ phổ thông đến đại học | Mở ra, liên ngành và kernel |
|---|---|---|
| **I2a · Cổng liên động.** Chỉ mở khi đủ hai điều kiện. | \(y=a\land b\), bảng chân trị. Bản sâu đồ thị logic tổ hợp được sắp topo, chu trình phản hồi qua thanh ghi tick. | Ghép báo đầy, xác nhận điện và quyền cổng. P, O. Bit và integer, đọc mẫu có tick rõ. |
| **I2b–c · Bộ định giờ và đếm.** Phát xung theo chu kỳ. | \(y(t)=[t\bmod T\in\Phi]\), \(c'=c+[e]\) cho sự kiện hợp lệ. Bản sâu xét alias, pha, độ trễ và sự kiện biên. | Khớp mẻ với vé bến hoặc chọn tần số lấy mẫu. M, P, O. Tick nguyên, pha chính tắc, không phụ thuộc FPS. |
| **I3a · Tay Gắp và máy trạng thái.** Lấy, quay, giữ, thả. | Sơ đồ `Ready → Out → Hold/Back → Ready`. \((s',y)=\delta(s,x)\) trên trạng thái, cảm biến và hạn timer. | Chẩn đoán chặn đích, tự thiết kế bộ liên động có trạng thái. O. Enum, timer và generation. Máy thật trong bộ luật 2 là nguồn dữ liệu bài đầu. |
| **I3c, I4c · Bộ đặt chỗ.** Cấp lượt cho ray, máy chung hoặc cảng. | Ưu tiên theo hạn hoặc theo lượt. Mô hình khoảng \([s_i,s_i+p_i)\) với điều kiện không chồng trên tài nguyên độc quyền. Bản sâu dùng đồ thị đợi và kiểm deadlock. | So thông lượng, công bằng và trễ hạn, đặt chỗ nhiều chặng. O, A. Thứ tự hòa tường minh, giải tỏa giữ chỗ bằng sự kiện. |
| **I4a–b · Bộ điều khiển Khối.** Giữ nhiệt, mức bể hoặc dòng. | Relay có hai ngưỡng để tránh đảo liên tục. PID rời rạc \(u_k=\operatorname{sat}(K_pe_k+K_i h\sum e_i+K_d(e_k-e_{k-1})/h)\), có luật chống windup và lọc theo cấu hình. | Viết chính sách, kiểm ổn định qua đổi tải, khai thác công dở và độ trễ. P, B. DSL hữu hạn, fixed-point và giới hạn actuator. |
| **I5b, I6b–c · Trạm điều độ và kiểm vết.** Phân công lô và báo vi phạm. | Quy tắc `khi–thì`. Bản sâu chính sách \(\pi(o_t)\to a_t\) và bất biến, ví dụ \(\sum_j\text{reserved}_j\le C\) tại mọi tick. | Kiểm agent trên seed kín, chứng minh thuộc tính trên mô hình hữu hạn nhỏ và replay phản ví dụ. O, A, M. Quan sát theo quyền, hành động theo ngân sách, cùng lệnh kernel. |

### 5.8. Kinh tế và vận trù · 6 thiết bị

| Hộp đen | Mô hình từ phổ thông đến đại học | Mở ra, liên ngành và kernel |
|---|---|---|
| **O2a · Sổ vốn Bến.** Báo lãi mỗi lô. | \(\pi=\text{thu}-\text{chi}\). Bản sâu \(NPV=\sum_t CF_t/(1+r)^t\) với nhịp tính và \(r\) nhất quán. | So tự sản xuất, thuê năng lực, dự trữ hay đầu tư mới. P, C. Đồng tiền đơn vị nhỏ nhất nguyên, bảng chiết khấu có phiên bản. |
| **O3a · Kho đo vòng quay.** Báo tồn và thời gian qua hệ. | Tồn trung bình là diện tích dưới đồ thị tồn chia thời gian. Định luật Little \(L=\lambda W\) với cùng biên và phép đo dài hạn phù hợp. Dùng cohort và ghi hàng dở ở hai đầu cửa sổ khi phân tích ngắn. | Quyết định tăng đệm, tăng phục vụ hay dàn nguồn xung. M, I. Tổng `tồn × tick`, đếm ra và latency histogram. [Little, chứng minh \(L=\lambda W\)](https://doi.org/10.1287/opre.9.3.383) |
| **O3b, O5b · Sổ lệnh vùng.** Ghép mua và bán theo kỳ. | Ghép chào mua đủ giá với chào bán theo luật công bố, \(\pi_i=(p-c_i)q_i\). Bản sâu đo co giãn \(\varepsilon=(\Delta Q/Q)/(\Delta P/P)\) gần điểm tham chiếu và lợi ích xã hội khi thêm chi phí ngoại tác. | Phân biệt giá, chi phí và giá trị ngưng máy. E, B. Giá/lượng nguyên, thứ tự ưu tiên giá–tick–seq, escrow và sổ giao dịch. |
| **O4a, O5a · Bàn phối hợp sản lượng.** Đề nghị số mẻ theo điện, nguyên liệu và cổng. | Tính từng phương án nhỏ. Bản sâu \(\max c^\top x\) với \(Ax\le b,\ x\ge0\), thêm \(x\in\mathbb Z\) cho bài mẻ rời. | Đọc giá bóng của LP, cận và gap của MILP. M, P, C. Plan lượng nguyên được kiểm trong sim, solver chỉ có quyền đề xuất. |
| **O4b, O6b · Điều độ sà lan.** Cho lịch giao có phí và số chuyến. | Phí lô bằng tổng các chặng. Mạng mở theo thời gian giải \(\min\sum_e c_ef_e\) với cân bằng tại nút–thời điểm và sức chứa cạnh, gồm cạnh chờ. | Chọn tuyến chậm nhưng đáng tin, hẹn kho cùng triều, ghép tàu và quỹ đạo. E, A, I. Cạnh, giá, sức chứa và thời gian nguyên. |
| **O5c, O6a · Bàn dự phòng.** So chính sách qua kịch bản. | Cơ bản \(E[C]=\sum_s p_s C_s\). Bản sâu giữ biên Pareto theo chi phí, tải trễ và điện. Dùng \(\min_x\max_{s\in\mathcal S} C(x,s)\) cho bài tối ưu vững nhỏ. | Thiết kế dự trữ có chứng cứ, định giá bảo hiểm và so phương án qua mùa. M, E, A. Scenario manifest, sweep nguyên và chấm qua replay. |

## 6. Hai mươi nhiệm vụ “mở hộp”

Mỗi nhiệm vụ có hai lượt được ghi riêng. Lượt đầu lưu dự đoán và cửa sổ đo. Lượt chuyển giao đổi một điều kiện trước khi cho xem đáp số mới. Các kết quả dưới đây là **đáp số thiết kế**. Số nguyên được kiểm đúng giá trị. Các giá trị xấp xỉ có dung sai ghi ở fixture. Bài đo thông lượng dùng biên `(startTick, endTick]` với trạng thái ấm đã chỉ định, hoặc đo trực tiếp công suất tại máy để loại bỏ thời gian đi tới bến.

| # · Thiết bị | Câu hỏi và phép đo | Mô hình và kết quả kỳ vọng | Mở khóa |
|---|---|---|---|
| **01 · M1b · Nhịp kiện** | “Nếu băng đầy được thay bằng băng nhanh, trong 600 tick có thêm bao nhiêu kiện qua vạch?” Giữ nguồn dư và đích thoáng, đếm trên băng đã ổn định. | \(q=20v/g\). Băng thường 6/30 mỗi tick → **120 kiện/30 s**. Băng nhanh 10/30 → **200 kiện/30 s**. Biến thể giới hạn nguồn 120/phút: cả hai cho **60 kiện/30 s** sau ổn định. | Thước băng L1, phân biệt tốc độ băng và tốc độ cấp. |
| **02 · M2a · Hai nhịp máy** | “Hai lò ép có cần máy lắp thứ ba?” Cấp đều, đủ điện, đo mẻ hoàn tất và bận/chờ qua 1.200 tick đã ấm. | `PRESS` 80 tick → **15/phút** mỗi máy. `ASSEMBLE` 120 tick → **10/phút** mỗi máy. Hai lắp → **20 bộ/phút**. Ba lắp → **30**, với cấp lõi và đường dẫn đủ. Trong 12 giây, 2 ép sinh **6 lõi**, 3 lắp có thể dùng **6**. | Blueprint theo tỉ lệ và phép phân tích nút thắt khi đổi chu kỳ. |
| **03 · P2c · Chia một luồng gió** | “Hai lò ép trên 80 W hoàn thành mẻ khi nào?” Bắt đầu đủ tồn, cùng một mạng, ghi công dở, watt cấp và tick hoàn tất. | \(D=120\) W, \(s=800\), công chuẩn \(80\times1200=96.000\) mỗi lò. **120 tick/mẻ**, **20 lõi/phút tổng**. Trong đúng sáu giây cấp không đổi, tổng **480 J**. Ngắt đủ 40 tick giữa mẻ thì thời điểm đích lùi **40 tick**. | L2 epoch công và phương án cấp tải/dự phòng. |
| **04 · C2b · Cổng mảnh** | “Đầu tấm thông, vì sao máy tách chỉ chạy hai mẻ?” Chặn ngay cổng phụ, đo tại máy từ mẻ đầu, cấp vỏ đủ và đầy điện. | \(b'_{\rm mảnh}=b_{\rm mảnh}+1-d\), sức chứa **2**. Mẻ xong ở **+80, +160 tick**. Kho phụ có 2 mảnh, đã tạo **2 tấm** tới +400. Với cả hai cổng thông, fixture cho **5 tấm và 5 mảnh** được tạo tới +400. | Mở cổng thu hồi mảnh và công thức tái chế đã chứng nhận. |
| **05 · P3a · Hai bình một áo** | “Áo nối 20°C và 40°C chuyển bao nhiêu nhiệt ở tick đầu?” Hai bình cách ly ngoài, \(C_1=C_2=1000\) J/K, \(G=100\) W/K. Đọc cả hai bình và sổ nhiệt. | \(q=Gh\Delta T=100\) J ở \(h=0,05\) s. Sau tick: **20,1°C và 39,9°C**. Tick sau **99 J**. Cân bằng **30°C**. Thay \(G=50\) cho **50 J** ở tick đầu. | Chọn áo, cách nhiệt và đo kiểm bảo toàn nhiệt. |
| **06 · P3b · Bầu khí đổi cỡ** | “Giữ cùng lượng khí và nhiệt độ, gấp đôi thể tích có làm áp suất giảm một nửa?” Đọc sau khi ổn nhiệt, \(n=10\) mol mô hình, \(T=300\) K. | Với \(R=8,314\), \(V=0,1\) rồi \(0,2\) m³ cho **249.420** rồi **124.710 Pa tuyệt đối**. Đây là hai điểm cân bằng đẳng nhiệt. | Mở khoang đệm và chẩn đoán lệch áp do nhiệt/thể tích. |
| **07 · P3c · Bán kính đường ống** | “Ống tăng bán kính từ 2 lên 4 mm tăng lưu lượng mấy lần?” Xưởng ảo giữ \(L=1\) m, \(\mu=0,01\) Pa·s và \(\Delta p=100\) Pa, đo ở chế độ dòng tầng. | Poiseuille cho **0,062832 → 1,00531 mL/s**, tỷ số **16**. Chấp nhận ±1% so giá trị giải tích và đối chiếu sổ thể tích theo fixed-point. | Chọn cỡ ống, đọc miền hiệu lực trước khi áp dụng đường cong. |
| **08 · P4a · Xung qua RC** | “Sau bốn tick, tín hiệu bước 8 V đã lên bao nhiêu?” \(V_0=0,\ h=0,05\) s, \(RC=0,20\) s. Đọc từng bước. | Fixture dùng Euler \(V'=V+(8-V)/4\). Đọc **2, 3,5, 4,625, 5,46875 V**. Nghiệm liên tục tại 0,20 s là **5,056964 V**. Giảm bước để đo sai số mô hình số. | Mô-đun làm trễ tín hiệu và bảng kiểm hội tụ. |
| **09 · P4b · Kính đọc vân** | “Đặt cảm biến ở đâu để thấy ảnh rõ của vạch cao 4 cm?” \(f=10\) cm, \(d_o=30\) cm. Chạy sơ đồ tia và dò vị trí cực đại độ nét. | \(d_i=15\) cm, \(m=-0,5\), ảnh cao **2 cm và đảo chiều**. Chấp nhận sai lệch vị trí ≤1 mm trong rig. | Căn cổng quang tuyển quặng và trạm thu. |
| **10 · C2a · Ai hết trước?** | “7 token A và 3 B làm được bao nhiêu sản phẩm?” Đếm từng kho trước/sau khi nạp hết mẻ hợp lệ. | \(2A+B\rightarrow A_2B\) cho **3 sản phẩm, dư 1 A**, kiểm tổng vector cấu tử. Biến thể 7 A + 2 B cho **2 sản phẩm, dư 3 A**. | Định cỡ hai nguồn và chuyển phần dư qua kho trung gian. |
| **11 · C3b–c · Nhanh hay nhiều?** | “Nhân đôi tốc độ thuận và nghịch có đổi thành phần cân bằng?” Bình kín 90 đơn vị A, \(a+b=90\), bước 1 s, \(k_f=0,2,\ k_r=0,1\ {\rm s}^{-1}\). | Euler cho \(b_1=18,b_2=30,6\). Hệ số gấp hai cho **36, 50,4**. Cả hai tiến tới **60 B, 30 A**. Chạy đủ lâu và đo tới dung sai fixture. | Xúc tác ảo và tách hai chỉ tiêu thời gian–chuyển hóa. |
| **12 · B4a · Mẻ ấm, mẻ mát** | “Cùng X và S, đổi hệ số ảnh hưởng nhiệt từ 1 xuống 0,5 làm đổi mức tăng thế nào?” Bàn sinh học ảo có \(X=2,S=6,K_s=2,\mu_{\max}=0,4\) mỗi giờ mô hình, \(Y=0,5\), \(D=0\), bước **0,1 giờ mô hình**. | Monod có \(S/(K_s+S)=0,75\). Ở \(f_T=1\), \(\Delta X=\mathbf{0,06}\), \(\Delta S=-0,12\). Ở \(f_T=0,5\), **0,03** và **−0,06**. Hai bình bắt đầu từ cùng snapshot. | Chọn áo nhiệt và theo dõi cơ chất qua cả mẻ. |
| **13 · B3b · Cột enzyme bão hòa** | “Tăng cơ chất bốn lần có cho tốc độ đầu gấp bốn?” Giữ \(V_{\max}=12\) lượng/phút, \(K_m=2\). Đo dòng đầu với nguồn kẹp nồng độ. | \(S=2\) → **6/phút**. \(S=8\) → **9,6/phút**, gấp **1,6**. Có thể thêm điểm \(S=6\) → **9** để kiểm đường cong. | Chọn số cột hoặc mở một cột song song sau khi đối chiếu tốc độ đo. |
| **14 · B2b · Vườn Hạt Đèn** | “Một lô 80 hạt từ `Aa × Aa` có chắc đúng 60 lá sáng?” Đếm bảng tổ hợp, chạy nhiều lô độc lập, ghi kiểu gen và kiểu hình. | Kỳ vọng **20 AA, 40 Aa, 20 aa**, **60 sáng** với trội hoàn toàn. Nếu 80 phép lai độc lập, độ lệch chuẩn số sáng \(\sqrt{80(3/4)(1/4)}\approx\mathbf{3,87}\). Chấm đúng kỳ vọng và test thống kê qua seed. | Lai nhiều locus và thẻ dự báo phân bố lô. |
| **15 · B4b · Vạch ngăn luống** | “Giảm kết nối luống trong mô hình giúp số cây đang bị ảnh hưởng tăng hay giảm ở bước đầu?” \(S=900,I=100,R=0\), \(\gamma=0,1\), bước một ngày mô hình, thử \(\beta=0,4\) và \(0,1\). | Chuyển \(\beta SI/N\) và \(\gamma I\) từ trạng thái đầu. Ca 1 thêm 36, ra 10 → **864/126/10**. Ca 2 thêm 9, ra 10 → **891/99/10**. Tổng **1.000** ở cả hai. | Thử các cụm không gian và can thiệp bảo vệ luống tại vùng giữ kín. |
| **16 · E3a · Cổng triều** | “Trong vòng triều 12 giờ hư cấu, cổng lấy được nước giờ nào?” Tác giả đặt \(\zeta=2+\cos(2\pi t/12)\) m; mức mở \(\ge2,5\) m. Kiểm từng giờ và đúng biên. | Mở trong \([0,2]\) và \([10,12)\) giờ theo pha của một chu kỳ \([0,12)\). Mẫu giờ **0, 1, 2, 10, 11** mở. Giờ 3 đóng. Tổng chiều dài cửa sổ liên tục **4 giờ/chu kỳ**. | Lập lịch bơm và dùng đệm qua kỳ đóng. |
| **17 · E3b · Đuôi mỏ còn gì?** | “100 kg quặng 20%, thu hồi 80% và tinh 40%, còn bao nhiêu thành phần có ích trong đuôi?” Cân ba dòng và đo phẩm cấp. | Có **20 kg** cấu tử có ích. Tinh thu **16 kg** trong **40 kg** lô. Đuôi **60 kg**, giữ **4 kg**, phẩm cấp **6,667%**. Biến thể tinh 50% với cùng thu hồi cho **32 kg tinh**, **68 kg đuôi**. | Xem đánh đổi thu hồi–phẩm cấp, nối mỏ với tái chế. |
| **18 · A4b–c · Hẹn trên quỹ đạo** | “Chuyến đi từ vòng 7.000 lên 14.000 km có gặp trạm không, và tỉ số khối lượng 2 có đủ không?” \(\mu=398.600\ \mathrm{km^3/s^2}\), hai vòng tròn đồng phẳng, \(v_e=3\) km/s, xuất phát đã ở quỹ đạo. Đo pha, thời gian và hai xung. | \(a_H=10.500\) km, \(t_H\approx\mathbf{5.353,84}\) s, pha đích đi trước **63,087°**. Hai xung **1,167** và **0,979** km/s, tổng **2,147**. Tỉ số 2 cho **2,079 km/s**, thiếu khoảng **0,067**. Tỉ số lý tưởng tối thiểu khoảng **2,04523**. Fixture cho dung sai ±1 s, ±0,1° và ±0,002 km/s. | Cửa sổ chuyển, bộ kiểm ngân sách \(\Delta v\), tải trọng theo hợp đồng. |
| **19 · I4a · Van nhớ trạng thái** | “Với các mức bể 4, 5, 6, 7, 6, 5, 4, bơm xả bật ở mẫu nào?” Khởi đầu tắt, bật ở \(\ge7\), tắt ở \(\le4\); ghi mẫu, thanh ghi và tick hiệu lực. | Quyết định sau mỗi mẫu **0,0,0,1,1,1,0**. Tác động tới actuator ở tick sau mỗi quyết định. Chạy lại với giá trị 6 khi khởi đầu bật và khi khởi đầu tắt để kiểm trí nhớ. | Blueprint hysteresis và trình gỡ lỗi trạng thái. |
| **20 · O4a · Hai nút thắt** | “Nên làm bao nhiêu lô x, y? Thêm một suất điện có giá trị bao nhiêu trong ca này?” Hai cổng ràng buộc \(x+y\le4,\ 2x+y\le6\), giá trị \(3x+2y\). Liệt kê mẻ nguyên, rồi phát lệnh trong cửa sổ đủ thời gian. | Cả LP và bài nguyên ở fixture cho **(2,2)**, giá trị **10**. Tăng vế phải thứ hai lên 7 cho **(3,1)**, giá trị **11**. Giá bóng của mỗi ràng buộc LP tại ca gốc là **1**. | Ước lượng lợi ích nâng công suất, kiểm nghiệm solver bằng lô đã giao. |

## 7. Dùng trong lớp học và đại học

Các đối chiếu dưới đây dùng mạch nội dung và yêu cầu cần đạt của GDPT 2018. Nhãn trong thư viện bài phải lưu nguồn chương trình, khối lớp, môn, biên độ trợ giúp và sản phẩm cần nộp. Chủ đề phần mở rộng được ghi riêng trong manifest bài, đặc biệt với quỹ đạo chuyển tiếp, SIR, động học enzyme và tối ưu. Giáo viên chọn yêu cầu theo kế hoạch của trường và phiên bản chương trình áp dụng. [Thông tư 32/2018/TT-BGDĐT](https://tulieuvankien.dangcongsan.vn/he-thong-van-ban/van-ban-quy-pham-phap-luat/thong-tu-so-322018tt-bgddt-ngay-26122018-cua-bo-giao-duc-va-dao-tao-ban-hanh-chuong-trinh-giao-duc-pho-thong-5083) · [Thông tư sửa đổi 17/2025](https://chinhphu.vn/?classid=1&docid=215347&pageid=27160&typegroupid=6)

| Mạch học | Bài giao và bằng chứng cần nộp |
|---|---|
| **Lớp 6 · Toán, KHTN, Lịch sử và Địa lí** | Nối băng, đếm và ghi đơn vị ở 01. Đọc chu kỳ, đỉnh và khoảng thời gian ở 16 bằng bảng giờ và đồ thị. Nộp thẻ số đếm và giải thích mực nước nào quyết định cửa mở. Tổng các thành phần điều hòa dành cho bài nâng cao. [Toán](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/3-CT-Toan.pdf) · [Lịch sử và Địa lí THCS](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/7-CT-Lich-su-va-Dia-li-THCS.pdf) |
| **Lớp 7 · KHTN, Toán** | Bài 01 đo độ dốc quãng đường–thời gian của một kiện rồi đếm số kiện qua vạch, phân biệt hai đơn vị. Bài 02 dùng bảng nhịp và tỉ lệ. [Khoa học tự nhiên](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/11-CT-Khoa-hoc-tu-nhien.pdf) |
| **Lớp 8 · KHTN, Toán** | Bài 04 và 10 luyện bảo toàn, phương trình và chất giới hạn trên token. Bài 05 dùng đo truyền nhiệt. Bài 06–07 mở bằng quan sát áp suất và dòng chảy, phần khí lý tưởng và Poiseuille dành cho lớp sâu. Có thể giao 15 ở mức so hai luống và đọc ảnh hưởng sinh thái. [Khoa học tự nhiên](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/11-CT-Khoa-hoc-tu-nhien.pdf) |
| **Lớp 9 · KHTN, Toán, Tin học** | Bài 09 vẽ tia, đo tiêu cự và kiểm ảnh. Bài 14 dùng sơ đồ phân li. Bài 19 mô tả một luật điều khiển bằng bảng mẫu, rồi kiểm một trường hợp. Chọn vai trò cho bài điện theo mô hình điện thích hợp của môn học. [Khoa học tự nhiên](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/11-CT-Khoa-hoc-tu-nhien.pdf) · [Tin học](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/16-CT-Tin-hoc.pdf) |
| **Lớp 10 · Vật lí, Hóa học, Sinh học, Tin học** | Palăng và guồng cho bài công, công suất và hiệu suất. Bài 11 đo tốc độ thay đổi, bài 12 đọc đường vận hành mẻ lên men ảo. Nộp hai vết chỉ đổi một biến và giải thích giới hạn kết luận. [Vật lí](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/12-CT-Vat-li.pdf) · [Hóa học](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/13-CT-Hoa-hoc.pdf) · [Sinh học](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/14-CT-Sinh-hoc.pdf) |
| **Lớp 11 · Toán, Vật lí, Hóa học, Tin học** | So tốc độ tức thời từ đồ thị, mạch DC và sóng trong các thiết bị P. Bài 11 tách tốc độ và cân bằng. Bài 19 nộp vết debug có trường hợp tái hiện. Kỳ thi có thể cấp một module rồi yêu cầu dự đoán một biến thể. [Toán](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/3-CT-Toan.pdf) · [Vật lí](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/12-CT-Vat-li.pdf) · [Hóa học](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/13-CT-Hoa-hoc.pdf) · [Tin học](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/16-CT-Tin-hoc.pdf) |
| **Lớp 12 · Vật lí, Hóa học, Sinh học, Toán** | Bài 05–06 cho nhiệt và khí. Ô điện hóa và dây polymer làm bài đối chiếu mô hình. Bài 14–15 cho di truyền và biến động quần thể, với SIR là bài mở rộng. Bài 20 có thể luyện đọc nghiệm tối ưu trên miền đa giác. [Vật lí](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/12-CT-Vat-li.pdf) · [Hóa học](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/13-CT-Hoa-hoc.pdf) · [Sinh học](https://boiduonghanoi.edu.vn/pluginfile.php/45/mod_folder/content/0/14-CT-Sinh-hoc.pdf) |
| **Đại học STEM** | Giải tích số dùng 05, 08, 11 để đo hội tụ và độ ổn định. Kỹ thuật nhiệt–lưu chất ghép 05–07. Kỹ thuật phản ứng và quá trình sinh học dùng 11–13 và 17. Cơ học quỹ đạo dùng 18. Hệ thống nhúng/điều khiển dùng 19 và một bài PID qua bão hòa. Vận trù so cận của 20 với dữ liệu \(L,\lambda,W\) ở bến thực. |
| **Sau đại học, kỹ sư, nhà nghiên cứu** | Tiền đăng ký giả thuyết, hiệu chuẩn riêng với dữ liệu giữ lại, chạy nhiều seed có ghép cặp, báo mức sai lệch và chi phí tính toán. Gói nộp gồm mô hình, dữ liệu, notebook hoặc chương trình điều khiển, replay và điều kiện tái lập. Đề tài mẫu so mô hình SIR ô với trộn đều, kiểm thiết kế bền trước sai số dự báo, hoặc so lịch trạm từ LP, MILP và luật trực tuyến. |

**Ca 25 phút.** Dự đoán cá nhân 3 phút. Làm phép đo theo cặp 8 phút. Mở mô hình và đối chiếu 6 phút. Đổi một điều kiện 5 phút. Nộp lời giải cá nhân 3 phút. Đổi vai người vận hành và người kiểm chứng giữa hai lượt. Rubric 0–2 cho mỗi mặt gồm **dự đoán có đơn vị, thiết kế phép thử, giải thích cơ chế và chuyển giao**. Điểm sản xuất nằm cạnh rubric. Câu chuyển giao cá nhân có biến thể khác với ca cả đội đã làm.

Manifest giáo viên chọn snapshot, bài, seed, biến được chỉnh, quyền xem L1–L3, ngân sách và gợi ý. Ví dụ bài 11 mở đồ thị ở lượt đầu, mở phương trình sau khi nhóm nộp dự đoán, rồi chạy một mẻ ở trạng thái đầu khác. Bài khảo sát khả năng tự khám phá bắt đầu với preset sandbox thông thường. Bài ôn cách lập mô hình có thể đưa người học thẳng tới bàn thử cần thiết.

## 8. Dữ liệu và kernel

### 8.1. Một mô hình thực thi, nhiều cách trình bày

| Thành phần | Hợp đồng đề xuất |
|---|---|
| **`ModelDef`** | ID và phiên bản ổn định, kèm khai báo biến, đơn vị, thang nguyên, miền, các cổng, nhịp cập nhật, loại trạng thái và bất biến. Chứa ID phương trình, giả định, sai số, nguồn và thông tin trình bày từng bậc. Ví dụ `heat.twoWellMixedNodes@1`. |
| **`KernelModel`** | Hàm bước tất định nhận trạng thái đã chốt và cấu hình nguyên, sinh yêu cầu chuyển lượng, trạng thái mới, thời điểm hoàn tất hoặc cạnh phải đánh thức. Máy L0 và máy L3 dùng chung hàm nếu cùng `ModelDef`, phiên bản và cấu hình. |
| **`DeviceDef` và `Variant`** | Vỏ, cổng, định mức từ ca chuẩn, `modelRef`, tham số mặc định, cờ áp dụng lên xưởng thật. Tham số phân thành quan sát, hiệu chuẩn, người chơi điều chỉnh và hằng số của mô hình. Bản chia sẻ mang digest cấu hình và fixture kiểm định. |
| **Trạng thái SoA** | Giữ SoA và transport line hiện có. Thiết bị mới tham chiếu trang thưa theo họ như nhiệt, bể, khí, điều khiển và quỹ đạo. Dữ liệu theo thực thể gồm `id`, `generation`, `modelId`, `configRev`, `stateSlot`, `nextDue`, trạng thái hiệu chuẩn, tồn, phần dư và sổ chuyển lượng. |
| **Telemetrie** | Các kênh mẫu đọc direct từ biến đã chốt hoặc từ bộ đếm giao dịch. Khi mở phương trình, mỗi biến dẫn tới mẫu, đơn vị và điều kiện biên. Đồ thị dự báo được tính từ fork cùng kernel và có dấu mốc dự báo. |
| **`ExperimentManifest`** | Khóa `engineBuild`, `ruleset`, digest bảng, `scenarioClock`, seed hoặc cam kết seed, snapshot, phép can thiệp, đối chứng, cửa sổ lấy mẫu, rubric, dung sai và quyền xem. Kết quả mang `startTick`, `endTick`, revision, sai số và provenance. |

Ví dụ, Áo nhiệt xem hai kho năng lượng và hai đầu đo \(T\). Khi người chơi sửa \(G\), một lệnh cấu hình được xác thực rồi áp ở biên epoch. Hàm chuyển nhiệt dùng chính \(G\) lượng tử hóa. Đồ thị hiển thị \(q\) đã chuyển và đường nhiệt đọc từ kho. Mặt cắt làm sáng đường dẫn nhiệt tương ứng với cạnh vừa có giao dịch. Định mức L0 đến từ một fixture chuẩn trong catalog.

Ba cách mở rộng mô hình có ngữ nghĩa riêng. **Đổi biểu diễn** giữ nguyên trạng thái và kết quả. **Đổi tham số hay lõi thiết bị** tạo một revision cấu hình có hiệu lực tại tick đã xác định. **So hai mô hình khoa học**, chẳng hạn logistic với cá thể theo ô, tạo hai cấu hình độc lập trong bàn thử, cùng điều kiện đầu có ý nghĩa tương đương. Lắp mô hình đã kiểm vào thế giới là bước riêng với cổng và ràng buộc tương thích.

### 8.2. Đơn vị nguyên, bảng tra và sai số

- **Tick và epoch.** Authority giữ 20 tick/s trong mọi giai đoạn. Động lực nhanh có thể dùng bước nội bộ cố định. Sinh học, thị trường và khí tượng có thể bước sau một số tick cố định. Fixture có thể ánh xạ tick sang giờ hoặc ngày mô hình bằng tỉ số khai báo. Tăng tốc phát lại chỉ đổi tốc độ bơm tick theo thời gian thật. Trục giờ mô hình và tick cùng xuất trong trace.
- **Đơn vị.** Giữ `SUB=120`, `GAP=30` và thang công điện cũ. Họ mới khai báo thang theo miền, chẳng hạn mK, mJ, µL, µV hoặc phần triệu, thay vì áp một Q cho tất cả. Lưu góc theo số phần của một vòng, có quy tắc modulo số nguyên. Tách tick dài và tích lũy rộng khỏi trường `Int32` cần giới hạn.
- **Phép toán.** Mọi đường số nóng chứng minh trước tích trung gian nằm trong miền nguyên an toàn của `Number`. Phép nhân và chia vượt biên dùng cặp từ 32 bit hoặc `BigInt` ở tuyến thích hợp. Chia số âm theo một quy ước công bố, so ngưỡng trên số đã lượng tử hóa, kiểm biên trước khi ép kiểu. Kiểm cả số dư, quy tắc hòa và hành vi khi kết quả ngoài miền. [ECMAScript, kiểu Number và các hàm số](https://tc39.es/ecma262/multipage/numbers-and-dates.html)
- **Bảng tra.** Sinh bảng nguyên có phiên bản cho `sin`, `cos`, `exp`, `ln`, các đường hiệu suất và thuộc tính vật liệu. Mỗi bảng có miền, bước, quy tắc nội suy nguyên và chặn sai số. Khai báo hữu tỉ cho các hằng số quan trọng. Authority dùng căn nguyên hoặc bảng đã khóa phiên bản. Các hàm bậc cao của runtime dùng được cho trình vẽ và tham chiếu ngoại tuyến.
- **Cộng dồn.** Tốc độ phân số giữ phần dư, như nguồn hiện tại lưu suất theo món/giờ để tránh trôi. Nguồn dài hạn dùng accumulator thay tích tăng theo tổng số món. Cạnh chuyển nhiệt hay vật chất sinh một giao dịch ghi có và ghi nợ từ cùng lượng nguyên. Nếu nhiều cạnh tranh một kho, phân bổ theo trạng thái đầu pha, chặn tổng theo lượng khả dụng và chia phần dư theo thứ tự chính tắc.
- **Ổn định.** Với khuếch tán tuyến tính theo nút dùng Euler, kiểm \(h\sum_jG_{ij}/C_i\le1\) để cập nhật nút là tổ hợp không âm trong trường hợp không có nguồn. Cho phép bước nội bộ hoặc mô hình tích phân đã kiểm khi vượt biên. Kiểm điều kiện tương tự theo từng mô hình. Khi tốc độ quá cao, công bố giới hạn cấu hình hoặc dùng bước thích hợp trước khi phát hành catalog.
- **Quỹ đạo.** Chuyến trên quỹ đạo hai vật dùng phần tử và epoch, tiến pha rồi giải Kepler với thuật toán nguyên có miền hội tụ hợp lệ và số lượt cố định. Chỉ các sự kiện cần tương tác mới cập nhật vị trí tương đối chi tiết. Các thay đổi mô hình như nhiễu loạn hoặc chuyển vùng hấp dẫn có phiên bản riêng, điều kiện biên và sai số kiểm được.

**Ví dụ kiểm số.** Với bài 05, giữ \(G=100.000\) mW/K và \(\Delta T=20.000\) mK. Một tick chuyển \(100.000\times20.000/(1000\times20)=100.000\) mJ. Một kho mất đúng lượng kho kia nhận. Với \(C=1000\) J/K, biến thiên hiển thị là 100 mK. Khi kết quả chia có phần dư, lưu phần dư trên cạnh ổn định và cho nó tham gia lần tính kế tiếp. Audit tổng năng lượng trên kho, đầu vào và đầu ra đã hạch toán.

### 8.3. Thứ tự, ngủ và co-op

1. **Giữ đường cũ.** Bộ luật 1/2 dùng executor và schema băm phù hợp dữ liệu cũ. Mở các họ khoa học mới bằng phiên bản bộ luật mới. Các lượt hẹn giờ, khóa đoạn, round-robin và chuyển cổng phải qua golden replay trước khi nhập thay đổi.
2. **Chốt pha.** Đầu tick áp lịch đã định và lệnh authority theo `seq`, xác thực revision, quyền, vật tư và điều kiện giao dịch. Sau topology và epoch đến hạn, chạy timer, thực thể và đoạn theo thứ tự hiện có. Với nhóm mô hình ghép, chụp đầu pha, tính chuyển lượng, rồi commit. Cảm biến đọc trạng thái đã chốt. Bộ điều khiển đưa lệnh vào biên tick sau, như bài 19. Tác động ngược lên lưới hoặc logistics đi qua cổng/epoch xác định.
3. **Chỉ ngủ khi có bằng chứng.** Máy chờ hàng đăng ký cổng, máy gia công có công suất không đổi hẹn hạn mẻ. Khoang cân bằng có thể ngủ nếu mọi flux bằng 0 theo đúng luật bước và không có phần dư sẽ tạo chuyển lượng. Trường, lịch khí tượng và quá trình sinh học tự tiến dùng epoch hoặc cohort hoạt động. Tối ưu gộp nhiều bước phải cho trạng thái và sự kiện biên đúng như thực thi từng bước. Hai chế độ so băm theo tick và có trace tìm điểm lệch đầu.
4. **Giao dịch công trình.** `BeginIsolation`, `InstallVariant`, `SetParam`, `CommitProgram` dùng `entityId/generation`, `expectedRevision`, quyền cổng và biên hiệu lực. Khi mở máy, revision bảo trì ngăn người khác ghi đè cấu hình. Nếu tải lại giữa quá trình lắp, snapshot phục hồi trạng thái cô lập, thời hạn và số vật tư đã giữ. DSL kiểm kiểu, đơn vị, phạm vi ghi, kích thước, ngân sách thao tác và trạng thái an toàn. Mốc đầu giữ giới hạn Sandbox là tối thiểu 20 tick/lượt, tối đa 128 thao tác và 4 lệnh thiết bị mỗi lượt. [Sandbox, công cụ điều khiển](docs/ai-reviews/factory-map/RESEARCH_SANDBOX_CODEX.md:570)
5. **Xác nhận room.** Server Node chạy cùng gói TypeScript với Worker và headless. Client gửi ý định có ID chống lặp. Server xác nhận tick, số thứ tự và kết quả. Khi reconnect, gửi snapshot tại biên đã chốt cùng log từ biên đó, lọc theo quyền. Phòng có fog nhận delta và checksum của dữ liệu được phép thấy. Chấm điểm và artifact điều tra xác minh từ replay authority đầy đủ.
6. **Băm và dữ liệu dài hạn.** Giữ FNV cũ cho replay cũ. Phiên bản mới định nghĩa byte chính tắc, thứ tự ổn định, đầy đủ từ cao/thấp, phiên bản bảng, tham số, phần dư, RNG và mọi trường có thể đổi tương lai. Cache, đồ thị trình bày và chi tiết nội suy nằm ngoài trạng thái trò chơi. Dùng digest mạnh cho artifact đã nộp và manifest. Migration lưu điểm đầu mới và provenance; replay lịch sử đọc đúng executor đã tạo ra nó.

### 8.4. Kiểm xem máy có thực sự chạy mô hình

| Mức | Phép kiểm bắt buộc |
|---|---|
| **Mã ↔ phương trình** | Mỗi `ModelDef` có fixture trạng thái đầu, tham số, đầu vào và đầu ra ở từng bước. So trực tiếp trạng thái kernel với nghiệm giải tích khi có, hoặc tham chiếu độ chính xác cao độc lập, rồi so với số nguyên đã lượng tử hóa. Bài 05, 08, 11, 12 kiểm nhiều bước. Bài 18 kiểm thời gian và điều kiện gặp. |
| **Bất biến ↔ giao dịch** | Kiểm lượng cấu tử, khối lượng, năng lượng, tổng quần thể kín, cổng hữu hạn và đặt chỗ. Thử hết kho, tắc sản phẩm phụ, mất điện giữa mẻ, sample đúng biên tick, đổi pha, tháo máy và nối lại. Sổ lượng phải giải thích cả đầu vào, đầu ra và thất thoát theo mô hình. |
| **Tham số ↔ tác động** | Đổi từng núm ở miền hợp lệ và kiểm bề mặt đáp ứng. Với bệnh hư cấu, hạ hệ số lây phải đổi đúng chuyển `S → I` của fixture. Với xúc tác, cả hai tốc độ đổi nhưng thành phần cân bằng của ca giữ nhiệt giữ nguyên. Với áo nhiệt, sửa \(G\) đổi lượng thực qua cạnh. |
| **UI ↔ kernel** | So điểm đồ thị, dấu hiệu trên mặt cắt, nhãn định mức và giám sát với biến/transaction ID trong trace. Đóng mở bảng, bật lớp quan sát, đổi FPS, thay chọn máy, so bóng mờ dự báo và xưởng hiện tại. Hash authority giống nhau với cùng lệnh. |
| **Tối ưu ↔ tham chiếu** | `noSleep` và sleep, dựng lại cục bộ và toàn bộ, Worker và Node, snapshot giữa mẻ/epoch và replay từ đầu. Mở rộng trên Node, Chromium, Firefox và WebKit trước khóa phát hành. Với solver ngoài authority, kiểm tính khả thi, đối chiếu cận trên mô hình hoạch định và đo tác động qua lệnh thật. |
| **Khoa học ↔ miền hiệu lực** | Tách ba nguồn sai lệch trong báo cáo gồm đơn giản hóa vật lý, xấp xỉ tích phân và lượng tử hóa. Kiểm dưới, tại và ngoài biên công bố. Ví dụ bài 08 cho thấy sai số Euler ngay cả khi số học fixed-point biểu diễn đúng từng tick. Mỗi mô hình có người duyệt chuyên ngành và bộ đối chứng trước khi đưa vào lớp. |

## 9. Giao diện, trải nghiệm điện thoại và mỹ thuật

### 9.1. Mở máy trong cảnh

```text
Chọn công trình
   |
   +-- VẬN HÀNH       [cổng] [định mức] [nguyên nhân dừng]
   |
   +-- ĐO             [dự đoán] [ghi mẫu] [đường I/O] [so hai lượt]
   |
   +-- CẤU TẠO        [mặt cắt] <-> [biến đã đo] <-> [luật và miền hiệu lực]
   |
   +-- THIẾT KẾ       [tham số] [khối lệnh] [kiểm định] [lắp]
   |
   +-- BÀN THỬ        [chụp ca] -> [đối chứng A | can thiệp B] -> [xuất chứng cứ]
```

- **Tại máy.** Một câu trạng thái có hành động kế tiếp. Ví dụ *“Mảnh 2/2. Chạm cổng mảnh để xem đường ra.”* Dùng họa tiết và biểu tượng cạnh màu. Nhãn định mức mở được điều kiện đo. Bảng áp dụng hiển thị thay đổi, thời điểm hiệu lực và kho/việc giao có thể bị ảnh hưởng.
- **Đồ thị.** Mặc định một trục thời gian và tối đa hai đường cùng đơn vị. Hai đơn vị khác đặt trên hai hàng có con trỏ thời gian chung. Ghim mốc trước/sau, có thẻ `chưa ổn định`, `mẫu cũ`, `ngoài miền`. Rút gọn bằng min/max theo cột pixel để giữ đỉnh, mở bảng dữ liệu và tổng tick gốc để chấm hoặc điều tra.
- **Phương trình.** Cùng một phép chuyển có ba cách đọc. Mức đầu nói *“Nhiệt đi nhanh hơn khi hai bình chênh nhiệt nhiều hơn.”* Mức kế có \(Q=G\Delta T\Delta t\) với số thay vào. Mức sâu có phương trình nút, điều kiện biên và tích phân. Chạm một biến để nối sang cổng hoặc bộ phận và mẫu tương ứng. Các mức xem có thể đổi theo nhu cầu.
- **Tham số.** Thanh trượt có bước và đơn vị. Có nút tăng/giảm và ô nhập chính xác. Ban đầu thay một biến. Khi làm nghiên cứu, bảng mở nhiều biến và hiển thị giá trị theo snapshot đối chứng. Kéo thanh chỉ sửa bản nháp. Nút chạy A/B áp thay đổi lên bàn thử. Nút lắp riêng tạo lệnh room đã xác nhận.
- **Điện thoại.** Tấm dưới có điểm dừng thấp khi đo, chế độ toàn màn khi đọc đồ thị hoặc sửa chương trình. Một cử chỉ cuộn trong bảng giữ nguyên camera. Các thao tác thiết yếu có vùng chạm ít nhất 44 px, hỗ trợ một tay, bàn phím, nhãn đọc màn hình, bảng số thay đồ thị và giảm chuyển động. Có nút đặt lại góc máy và khôi phục phép đo đang dở.
- **Bàn thử.** Chụp snapshot theo quyền tại tick đã chốt. Thử A/B cùng trạng thái đầu, chọn có giữ seed hay tách nhiều seed. Cho dừng, chạy một bước, tua, ghi giả thuyết và export. Gói dự báo trong room cạnh tranh chỉ chứa dữ liệu được phép biết. Hàng hóa và điểm thành tích sản xuất của nhánh thử nằm trong nhánh thử.

### 9.2. Danh mục Blender cho mặt cắt

Cel-shaded anime của Mạch Nguồn dùng vỏ men, khung sứ, vật liệu đánh dấu cổng, đường ống có nhịp và silhouette riêng theo vùng. Mặt cắt dùng nắp tháo thành phần riêng và mesh đã cắt sẵn. Trên điện thoại, bản 2D dùng cùng hình linh kiện và cùng số đo khi cần. Các tên, art, UI và hình khối được thiết kế riêng cho thế giới này.

| Ưu tiên | Model Blender | Bộ phận phải đọc được và biến điều khiển chuyển động |
|---|---|---|
| 1 | **Băng, bộ chia, tay gắp** | Hai đầu tuyến, bánh truyền, tay quay, kiện và điểm đợi. Trục quay tay từ trạng thái và tick; con trỏ bộ chia theo ngả vừa phục vụ. |
| 1 | **Lò ép, máy lắp, máy dán màng** | Kho đầu vào, buồng mẻ, đầu nạp và thanh tiến độ công. Cử động pít-tông từ công tích lũy, đứng khi mất cấp. |
| 1 | **Máy tách vỏ** | Hai máng có silhouette khác, mặt cắt thấy cả hai buffer hai vị trí. Đèn riêng theo lý do chặn. |
| 1 | **Cột Sứ, tủ chia điện** | Dây thuộc thành phần, watt cấp/tải và cổng bị hở. Dùng biểu đồ công cạnh đường dây để thể hiện thiếu cấp. |
| 2 | **Áo Hạ Lò, bầu khí, bình chuyển pha** | Hai kho nhiệt, cạnh trao đổi, pít-tông thể tích, lớp pha. Mực, màu và đồng hồ theo nhiệt/áp/enthalpy đã chốt. |
| 2 | **Bơm, van, ống trở, cửa triều** | Cánh bơm, cổng trước/sau, đĩa van, vạch mực. Mũi tên theo dấu và lượng flux, phần lưu chất ghi đơn vị rõ. |
| 2 | **Bình phản ứng, lõi xúc tác, ô điện hóa, đầu kéo dây** | Cấu tử hư cấu, giỏ lõi, cổng tải, trục căn chiều dài. Mẻ, dòng và nhiệt theo trạng thái, biểu diễn cấu tử mang tính sơ đồ. |
| 2 | **Vại Xơ, bioreactor, cột enzyme, vườn lai** | Đường cấp/thoát, kho mẻ, áo nhiệt, vùng đo cơ chất, khay token kiểu gen. Mật độ và dòng phụ từ telemetry. |
| 2 | **Lõi khoan, máy tuyển, đài thời tiết** | Các lớp, mẫu, máng tinh/đuôi, hướng gió. Hình cắt mỏ chỉ lộ phần đã khảo sát theo quyền. |
| 3 | **Servo từ, kính Tiêu Tuyến, ống cộng hưởng** | Rotor/stator, tia cận trục, điểm đo, nút sóng. Cung lực, tia và dao động bám kênh đo hoặc mô hình minh họa có nhãn. |
| 3 | **Tấm Dòng Phổ, khoang Lam, cảng ghép, kho Viễn Tiêu** | Diện tích thu, bản lề, khối tải và chất đẩy ảo, vòng đặt chỗ, kho nước và radiator. Bóng che, sự kiện đẩy, ghép cổng và số kho lấy từ room. |
| 3 | **Rack điều khiển và trạm điều độ** | Cổng sensor, thanh ghi, hàng lệnh, relay, bản đồ slot. Highlight đường quyết định dùng vết thực thi DSL. |

Next.js giữ khung app, HUD và đồ thị. R3F/three.js r187 dựng cảnh. Dùng instancing theo họ, chunk/LOD và buffer tái sử dụng của renderer hiện tại. Mỗi client chỉ có một cutaway đầy đủ ở tiêu điểm theo mặc định. Các máy đang mở trong cùng khung vẫn đọc được qua biểu tượng và trạng thái. Lấy mẫu theo subscription và dùng nội suy/thay thuộc tính phía render. Camera, renderer, đồng hồ UI và mức chi tiết hình ảnh độc lập với tiến triển authority. [R3F, Performance pitfalls](https://r3f.docs.pmnd.rs/advanced/pitfalls) · [Kế hoạch render theo chunk](docs/ai-reviews/factory-map/PLAN.md:108)

## 10. An toàn và độ chính xác khoa học

- **Hóa học.** Nội dung thực hành dùng vật liệu quen thuộc an toàn hoặc chất hoàn toàn hư cấu có sổ cấu tử. Công thức nạp, hệ số và tài liệu chia sẻ của vật phẩm hư cấu không ánh xạ sang tiền chất, điều kiện sản xuất hay quy trình điều chế chất nổ, chất độc, vũ khí hoặc ma túy. Người học có thể giải bài cân bằng, xúc tác, điện hóa và polymer bằng các đại lượng chuẩn hóa.
- **Sinh học.** Chọn mô hình quần thể, enzyme và di truyền kinh điển trên sinh vật hư cấu. Hệ gen là token của bài tổ hợp. Các nhiệm vụ SIR nhắm tới phân tích và hạn chế lây trên luống ảo. Bộ biên tập nội dung chỉ cho nối cấu tử, loài và luật thuộc catalog đã duyệt.
- **Không gian.** Bài quỹ đạo cho phép tính \(\Delta v\), pha, khối lượng và năng lượng. Khoang đẩy nhận vật phẩm hư cấu và đặc tuyến mô hình. Điểm kỹ thuật đến từ đổi quỹ đạo, chở hàng và ghép trạm.
- **Nhãn khoa học.** Mỗi thiết bị có dòng *“Áp dụng khi…”* cạnh phương trình và nút xem giả định. `Khí lý tưởng`, `ống chảy tầng`, `thấu kính mỏng`, `trộn đều`, `hai vật`, `Euler bước h`, và `luật gameplay chia watt` là các nhãn khác nhau. Ca ngoài miền hiện lỗi hoặc chuyển sang cấu hình đã xác nhận cùng provenance.
- **Rủi ro trong sandbox.** Hậu quả học tập là hụt sản lượng, tổn hao vật tư, giảm chất lượng vùng, trễ hợp đồng và mất dịch vụ. Preset lớp học tập trung vào phòng hộ và phục hồi. Nhánh thử có quyền đặt lại. Dữ liệu lớp cấp theo vai trò, bài chia sẻ mặc định mang mã ẩn danh và số liệu cần cho nhiệm vụ.

## 11. Lộ trình và tiêu chí nghiệm thu

| Pha | Bàn giao | Cổng qua |
|---|---|---|
| **0 · Giữ nền** | Xác nhận bộ luật 1/2, quy trình đo hiện tại và lô render. Hoàn thiện manifest và fixture đầu cho băng, công mẻ và đồng sản phẩm. | Golden replay cũ đúng. Đối chiếu mã với số quan sát, ghi rõ fixture nào cần chức năng mới. |
| **1 · Hộp mở đầu** | Bình Lưu và Eo Bậc Đá. Bài 01–04, 10, 19 với L0/L1 và vài mặt cắt L2. Bàn thử sao chép, kịch bản giáo viên và room nhỏ. | Người chơi giao kiện, tự phát hiện một máy mở được, dự đoán qua biến thể và lắp một sửa đổi trên điện thoại. Reconnect giữ mẻ dở, quyền bảo trì và bằng chứng. |
| **2 · Xưởng khoa học** | Thêm Cao nguyên Gốm, Vọng Triều, Bãi Dấu Tích. Nhiệt, ống, khí, quá trình hóa và sinh an toàn, khảo sát mỏ và thị trường. Phát hành lớp tham số L2 và L3 điều khiển có giới hạn. | Trọn nhóm bài đất–xưởng. Test bảo toàn liên miền và đổi tick/epoch. Chơi liên vùng với nhiều kiểu bố trí đạt yêu cầu hơn một lời giải mẫu. |
| **3 · Mạng mặt đất–quỹ đạo** | Chuỗi `Đài quỹ đạo → Cửa sổ → Trạm Kinh Tuyến → Viễn Tiêu`, hợp đồng mạng, nhiều vùng và điều độ liên môn. Chạy đầy đủ 20 nhiệm vụ. | Qua mất điện, mất một uplink, lỡ cửa sổ và phục hồi bằng replay. Đạt tải hỗn hợp trên iGPU, điện thoại thật và Node room. |
| **4 · Phòng nghiên cứu mở rộng** | Toàn cây 144 nút, mô hình theo cá thể và quần thể, bài đa mô hình, xuất notebook/trace, tác nhân headless và bộ seed giữ kín. Thêm đề tài và mùa chơi trên schema mô hình, nhiệm vụ và catalog có phiên bản. | Nhóm độc lập tái lập từ artifact. Kết quả chuyển giao được chấm theo phép thử và giải thích. Kiểm tải theo frontier vật lý, số người, lịch, và số biến thể mô hình đang hoạt động. |

Phạm vi hàng trăm giờ đến từ các xưởng có ràng buộc khác nhau, vận hành qua mùa, chuyên môn hóa và đề tài thiết kế mở. Một kỷ có các xưởng giới thiệu, hợp đồng tích hợp và biến thể seed. Bài sau đại học còn thay miền vận hành, chức năng mục tiêu, chất lượng quan sát và quy mô. Bài tập 25 phút, chiến dịch và sandbox dài hạn dùng cùng thiết bị.

Ngân sách nghiệm thu ban đầu kế thừa mục tiêu dự án. Đo tải đồ họa **45–60 FPS trên iGPU** và **30 FPS trên điện thoại thật sau 20 phút** với p95 khung ≤33 ms trên điện thoại. Dùng mục tiêu p95 tick Worker ≤8 ms trên iGPU và ≤15 ms trên điện thoại cho fixture hỗn hợp, Node room ≤25 ms trong nhịp tick 50 ms ở tải đã khai báo. Giữ **hai fixture 100.000 thực thể**. Một fixture nhấn vào tay gắp và tuyến theo tài liệu Phase 1. Fixture còn lại nhấn vào máy, môi trường và 2.000 đơn vị theo Sandbox. Đo thêm một cảnh mở cutaway, bốn đồ thị được ghim theo đội, reconnect đồng thời và vùng đang đổi cấu hình. Đây là mục tiêu cần đo, với cấu hình máy, nhiệt độ tải, số room và phiên bản được lưu trong báo cáo. [Phase 1, ngân sách tải](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:505) · [Sandbox, tải tham chiếu](docs/ai-reviews/factory-map/RESEARCH_SANDBOX_CODEX.md:401)

### Chơi thử mù và kiểm chứng học

**1. Agent chỉ thấy giao diện người chơi.** Mỗi lượt nhận mục tiêu của thế giới như *“Giữ bến giao tấm đều qua hai kỳ”*, khung hình, chữ và sự kiện được phép xem. Agent dùng chuột, bàn phím hoặc chạm. Các lượt khám phá dùng phiên mới và seed kín. Công cụ QA ghi log bên ngoài tầm nhìn của agent, gồm `firstAnomalySeen`, `openL1`, `predictionCommitted`, `probeChanged`, `openL2`, `variantTested`, `variantInstalled`, `effectVerified` và yêu cầu gợi ý.

**2. Chấm chuỗi hành vi.** Một lượt thành công khi tác nhân thấy dấu hiệu, mở phép đo, thay đúng một yếu tố, dùng kết quả để đổi thiết kế, rồi kiểm ở biến thể mới. Đo riêng thời gian từ xem dấu hiệu đến mở, lần sửa sai, phần thử có xác định được nguyên nhân, và lần lắp thực sự cải thiện chỉ tiêu đã đo. Lượt nhận ra chặn đầu phụ rồi tăng tốc máy được ghi là đã phát hiện nhưng chưa áp dụng quan hệ nhân quả.

**3. Chỉ tiêu phát hành.** Cho mỗi cơ chế đầu kỷ, chạy ít nhất 12 lượt agent độc lập qua desktop và phone, gồm một seed mở đầu, một biến thể và một seed giữ kín. Mốc ban đầu là **10/12** tìm được thao tác đo hữu ích trong hai phút đầu sau dấu hiệu, **9/12** mở đúng mô hình mà cần tối đa một gợi ý định vị, **8/12** dùng mô hình cho thiết kế có hiệu quả ở biến thể. Chạy các nhóm đối chứng giao diện với dấu hiệu tại máy, gợi ý văn bản rõ và mức mặc định để tìm nguyên nhân khi lượt thất bại. Giữ chỉ số kiện đầu tiên, lỗi cảm ứng và FPS để truy ra trở ngại thao tác.

**4. Học sinh và sinh viên thật làm bài chuyển giao.** Agent kiểm khả năng khám phá và lỗi đường dẫn. Nghiên cứu lớp học đo trước buổi, sau buổi và một tuần sau, có bài cùng cấu trúc với số mới và ca có hình thức khác. So nhóm hộp đen kèm đồ thị với nhóm mở mô hình có cùng thời gian và lượng trợ giúp. Chấm mù câu giải thích, ghi tỷ lệ bỏ cuộc, số gợi ý, khoảng bất định và khác biệt theo kiến thức ban đầu. Mục tiêu thử nghiệm là tăng trung vị **20 điểm phần trăm** trên rubric chuyển giao với kết quả còn cao hơn baseline ở lượt trễ. Đây là tiêu chí cần kiểm chứng bằng người học thật.

**5. Điều kiện công nhận một nút sâu.** Người chơi có thể tìm thấy cách mở từ hiện tượng trong xưởng, nhìn được biến đã tạo ra hiện tượng, dùng mô hình để dự đoán một trường hợp chưa gặp, rồi tạo một thay đổi có hiệu quả đo được. Lượt chạy tương ứng phải tái lập từ trạng thái đầu, bộ luật, tham số và nhật ký. Một thiết bị đạt đủ năm điều kiện có thể đưa vào hợp đồng lớp học, sandbox dài hạn và bộ bài nghiên cứu.