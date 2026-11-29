# Kiến trúc Quần đảo Mạch Nguồn

**Giữ TypeScript, giữ tick 20 Hz, và đặt quyền quyết định trạng thái ở máy chủ.** Trong co-op, mỗi phòng có một tiến trình sở hữu mô phỏng. Client nhận dữ liệu theo vùng quan tâm, phản hồi thao tác ngay bằng bóng ma xây dựng, và nội suy chuyển động. Client mạnh có thể chạy bản sao tất định của một đảo hoặc một cụm đủ dữ liệu, đồng bộ bằng nhật ký lệnh và hash. Điện thoại 3 GB có thể tham gia cùng phòng bằng chế độ nhận trạng thái gọn. Cùng một kernel chạy solo, co-op, replay chấm điểm và thí nghiệm headless.

**Hai việc có bằng chứng mạnh nhất để làm trước là dựng lại topology cục bộ và giới hạn dữ liệu xuất theo góc nhìn.** Trong phép thử của lượt rà soát này, cùng một nhà máy khi đặt trên lưới 2048² có tick thường gần như giữ nguyên, nhưng tick sửa một ô có trung vị tăng từ **5,1 lên 56,7 ms**. Với tải nhân 10, xuất vị trí vật phẩm có p95 **9,52 ms**, trong khi `step()` có p95 **1,80 ms**. Đổi ngôn ngữ trước sẽ giữ nguyên cả hai đường xử lý tốn kém đó.

## 1. Hiện trạng, yêu cầu và ngân sách

### Những gì mã nguồn và số đo hiện tại xác nhận

| Thành phần | Hiện trạng và hệ quả |
|---|---|
| Kernel | `FactorySim` dùng lưới dày, SoA theo ID, hàng đợi vòng lưu khoảng cách giữa vật phẩm, danh sách đánh thức và timer heap. Một tick có thứ tự thực thể và đoạn băng xác định. `rebuild()` quét toàn lưới và gom lại vật phẩm khi đổi topology. Đây là nút thắt khi bản đồ rộng và lớp học xây cùng lúc. [sim.ts](lib/world/factory/sim.ts:165) · [rebuild()](lib/world/factory/sim.ts:890) |
| Worker | `SimHost` xuất vị trí mọi vật phẩm lên băng và quét thực thể để tạo frame. Bộ đệm vật phẩm có cơ chế trả lại để tái sử dụng. Chỉ số `tickMsEma` được tính trước `sendLayout`, `sendFrame` và `sendStats`. `SimLink` có đường chạy trên main thread, và khi Worker lỗi, đường đó khởi tạo lại từ `lastInit`. Với co-op, phục hồi cần baseline từ server. [host.ts](lib/world/factory/host.ts:166) · [simWorker.ts](components/world/factory/simWorker.ts:9) · [simLink.ts](components/world/factory/simLink.ts:34) |
| Renderer | `FactoryRender` đã có chunk 16×16, frustum culling, LOD có hysteresis và gộp lô theo họ. Các unit test của lớp này chạy được. Trong bản làm việc đã đọc, `FactoryScene` vẫn gắn `Island`, `BeltLayer`, `MachineLayer`, `ItemLayer` riêng và nhiều lô đặt `frustumCulled={false}`. Việc nối đường render mới vào cảnh thực tế là một mốc riêng. [FactoryScene.tsx](components/world/factory/FactoryScene.tsx:86) · [factoryRender.ts](components/world/factory/factoryRender.ts:138) · [factoryRender.test.ts](tests/world/factoryRender.test.ts:128) |
| Replay và chấm | Kernel có `Snapshot.v1`, nhật ký trong RAM và FNV-1a 32-bit. `levels.ts` đã tách được bài, cửa sổ đo và rubric. UI hiện lưu sao địa phương. Phép thử đọc mã đã tái hiện hai bố cục có cùng hash khi chỉ khác `locked`, nhưng kết quả `remove` khác nhau. Hash hiện chưa bao phủ toàn bộ trạng thái ảnh hưởng đến lệnh tương lai. [sim.ts](lib/world/factory/sim.ts:1074) · [levels.ts](lib/world/factory/levels.ts:363) · [factoryState.ts](components/world/factory/factoryState.ts:87) |
| Realtime | `realtime/server.mjs` dùng `ws`, xác thực qua `hello`, quảng bá `welcome.features`, xếp phòng theo `realm#channel`, tối đa 40 kết nối, và phát snapshot avatar JSON ở 10 Hz. Voxel `expanse` đã có `sub/chunks` theo cột. Chat, party, grapple, face, yank, boss và Vault có luật, vòng đời và kiểm thử riêng. Factory hiện chưa đi qua giao thức này. [server.mjs](realtime/server.mjs:200) · [chat.mjs](realtime/chat.mjs:217) · [party.mjs](realtime/party.mjs:183) · [coopnet.mjs](realtime/coopnet.mjs:149) · [selftest.mjs](realtime/selftest.mjs:1) |

**Số đo đã có trong dự án.** `PLAN.md` ghi Chrome headless trên Intel Iris Xe, cảnh 5.930 ô băng, 500 máy và 4.450 món đang chuyển động, với 0,24 ms/tick theo chỉ số Worker, 52,8 FPS và 10,8 ms GPU ở 1280×720. Kết quả kích thước màn dọc trong cùng tài liệu dùng giả lập trên laptop. `RESEARCH_PHASE1_CODEX.md` đặt mẫu 100.000 thực thể gồm 70.000 ô băng hoặc miệng vượt, 10.000 tay gắp, 10.000 máy và 10.000 thiết bị khác. Với băng mặt đất ở mật độ hiện tại, 70.000 ô chứa khoảng 280.000 món. Mốc hai triệu món cần fixture riêng, chẳng hạn ít nhất 500.000 ô băng tương đương ở bốn món/ô, hoặc sức chứa từ nhiều làn, tầng hay đoạn vượt. Benchmark phải ghi cả số công trình, số ô vận tải tương đương, số tuyến đang thức và số món thực sự chuyển động. [PLAN.md](docs/ai-reviews/factory-map/PLAN.md:85) · [RESEARCH_CODEX.md](docs/ai-reviews/factory-map/RESEARCH_CODEX.md:236) · [RESEARCH_PHASE1_CODEX.md](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:505)

**Phép đo bổ sung trong lượt này.** Node 20.10 trên i5‑1135G7, 1.600–1.800 tick làm nóng, 1.200–1.400 tick lấy mẫu. Đo `step()` và `writeItems()` với buffer cấp sẵn. Cột chỉnh sửa dùng mười tick, mỗi tick đặt một ô băng. Thời gian này chỉ mô tả fixture tổng hợp chạy headless.

| Fixture | Món trên băng cuối mẫu, gồm món dồn | `step()` p95 | `writeItems()` p95 | Tick chỉnh một ô, trung vị |
|---|---:|---:|---:|---:|
| Stress mặc định, 144×149 | 15.720 | 0,17 ms | 1,03 ms | 5,13 ms |
| Cùng nhà máy trên 2048² | 15.720 | 0,15 ms | 0,92 ms | 56,67 ms |
| Stress lặp ×10, khoảng 70.000 thực thể đã cấp ID | 147.200 | 1,80 ms | 9,52 ms | 41,41 ms |

Chạy lại **23 test kernel và bài học**, **5 test renderer** và kiểm `gen-realtime.mjs --check` cho **6 module sinh mã**, đều đạt. Test TypeScript chạy bằng harness trong bộ nhớ để tránh bootstrap có bước đọc cấu hình môi trường. Phạm vi xác minh là các test đó và phép đo Node ở trên. Suite toàn dự án, WebSocket selftest có ghi thư mục tạm, điện thoại thật, GPU A/B và tải qua tunnel vẫn cần chạy ở môi trường benchmark phù hợp. Rà soát này không mở tệp `.env*`.

### Ngân sách nghiệm thu đề xuất

`KB` và `Mbit` dưới đây dùng đơn vị thập phân. `KiB` và `MiB` dùng đơn vị nhị phân. Các mốc mạng là cấu hình kiểm thử và mục tiêu sản phẩm. Đo thực địa sẽ xác định trường nào đáp ứng được từng cấu hình.

| Hạng mục | Mục tiêu ban đầu | Cách nghiệm thu |
|---|---|---|
| Mô phỏng | **20 Hz**, 50 ms/tick. Đo và chấm theo tick. Avatar, camera, animation chạy theo nhịp trình bày. | Tick authority đúng thứ tự. Theo dõi riêng CPU tick, trễ so với lịch và thời gian công bố tick. Cảnh quá tải phải báo chậm hoặc giới hạn lệnh theo chính sách đã công bố. |
| Phòng 40 người điển hình | **5 ms CPU trung bình/tick**, kernel p95 ≤ **10 ms**, p99 ≤ **20 ms**. Khoảng **25 core-ms/s/phòng** bổ sung cho encode, fan-out và lưu. | 40 client thật hoặc giả lập có thao tác, cùng xây, đi ra vào AOI, lưu nền và ít nhất một lượt reconnect đồng loạt. |
| Megabase | **12 ms CPU trung bình/tick**, kernel p95 ≤ **20 ms**, p99 ≤ **35 ms**. Chi phí bổ sung dự trù **50 core-ms/s/phòng**. | 100.000+ công trình, 2 triệu món, 2.000+ unit, AI, thị trường, một sự cố làm nhiều hệ thức cùng lúc. Đo cả trường hợp graph phân mảnh và người chơi tản khắp bản đồ. |
| Wi-Fi trường | Down ≤ **8 KB/s**, up ≤ **2 KB/s/người**, p95 trên cửa sổ 10 s khi đã vào phòng. Bóng ma đặt máy p95 ≤ **50 ms**, xác nhận p95 ≤ **220 ms**. | Profile thử RTT 100 ms, jitter 30 ms, loss 1%. Một lớp 40 người tải ổn định tối đa khoảng **2,56 Mbit/s down** theo ngân sách ứng dụng, cộng lưu lượng nền và retransmission. |
| 3G hoặc Wi-Fi suy giảm | Down ≤ **4 KB/s**, up ≤ **1,5 KB/s/người**. Xác nhận p95 ≤ **550 ms**. | Profile thử RTT 250 ms, jitter 80 ms, loss 3%, thêm burst loss và ngắt 5–15 s. Hạ tần số và độ chi tiết hình ảnh. Giữ độ tin cậy của lệnh và biên nhận. |
| Vào giữa chừng | Phần dữ liệu động để bắt đầu chơi ≤ **192 KiB** cho Wi-Fi và ≤ **96 KiB** cho preset mạng yếu, sau khi shell và asset chung đã có. p95 ≤ **6 s** ở 512 kbit/s và ≤ **10 s** ở 160 kbit/s. | 40 học sinh vào trong 10 s. Đo riêng tải app lạnh, tải vùng xuất phát và thời điểm được phép xây. |
| Điện thoại 3 GB | **30 FPS**, frame p95 ≤ **33,3 ms** sau 20 phút. Worker factory ≤ **64 MiB**, tài nguyên đồ họa factory ước lượng ≤ **64 MiB**, phần tăng bộ nhớ toàn tab do vào factory ≤ **160 MiB** trên thiết bị đo được. | Android 3 GB thật, Safari iPhone và thử chuyển vùng liên tiếp. Ghi JS heap, `ArrayBuffer`, ước lượng GPU và xu hướng bộ nhớ sau khi rời vùng. |
| Laptop iGPU | Preset tải **45 FPS**, p95 ≤ **22,2 ms**. Mục tiêu 60 FPS khi p95 ≤ **16,7 ms**. Bản sao đầy đủ nếu bật có p95 `step()` ≤ **8 ms** trên fixture 100k. | Đo ở 720p và độ phân giải chơi thật. Giữ camera, mức chi tiết và nội dung như nhau khi A/B. |
| Một workstation | **Nghiệm thu 4 phòng lớp đồng thời**, sau đó tăng theo CPU, RSS, uplink và p99 đã đo. Kịch bản sizing ở §3 cho **7 phòng × 40** khi uplink ổn định 30 Mbit/s và dành 60% cho game. | Chạy thử ít nhất 60 phút, có vào lớp đồng thời, lưu, reconnect, và tải asset. Số lõi CPU, RAM và uplink thực tế của box cần đo. |

## 2. Netcode cho nhà máy, đơn vị và lớp học

### Quyết định giao thức

| Mô hình | Dữ liệu gửi | Phù hợp với Mạch Nguồn |
|---|---|---|
| **Deterministic lockstep toàn phòng** | Baseline đầy đủ, lệnh đã sắp thứ tự và hash. Mỗi người chạy toàn bộ thế giới. | Tiết kiệm băng thông khi lệnh thưa, phù hợp replay hoặc phòng lab có máy tương đương. Chi phí vào giữa chừng, chạy AI và catch-up dồn lên từng thiết bị. Một server điều phối có thể cho client chậm bắt kịp độc lập, nhưng điện thoại đó vẫn phải chạy đủ nhanh để chơi. |
| **Server-authoritative, state streaming** | Client gửi ý định. Server gửi kết quả, snapshot vùng quan tâm và delta đã lượng tử hóa. | Là chế độ nền cho trường học, điện thoại và spectator. Có thể gửi tiến độ máy, trạng thái tuyến và mật độ hàng rất gọn. Nếu serialize mỗi món như một entity động, băng thông và CPU encode sẽ vượt ngân sách. |
| **Hybrid được chọn** | Authority chạy kernel. Stream projection cho mọi client. Client đủ điều kiện có thể nhận snapshot và log tất định của đảo hoặc miền đã định nghĩa, kèm hash. | Cùng phòng phục vụ điện thoại yếu, người phân tích cần replay và desktop mạnh. Phản hồi xây dựng có ngay. Giao dịch, AI, điểm và mọi sửa đổi có hiệu lực đi qua authority. Chế độ nhận projection phải đạt các mốc 40 người độc lập với bản sao client. |

**Các tiền lệ giải thích quyết định.**

- **Factorio** cho thấy vì sao gửi lệnh có lợi khi nhiều vật phẩm đổi vị trí liên tục. Wube dùng trạng thái phụ cho thao tác cục bộ để che latency, tải map nền rồi bắt kịp qua input log, và dùng save hai phía khi điều tra desync. Sự cố “megapacket” của Wube cũng cho thấy một burst thao tác nhỏ về mặt gameplay có thể bão hòa uplink khi nhân theo số người nhận. [FFF #76](https://www.factorio.com/blog/post/fff-76) · [FFF #83](https://www.factorio.com/blog/post/fff-83) · [FFF #147](https://www.factorio.com/blog/post/fff-147) · [FFF #149](https://www.factorio.com/blog/post/fff-149) · [FFF #302](https://www.factorio.com/blog/post/fff-302) · [Desynchronization](https://wiki.factorio.com/Desynchronization)
- **Age of Empires** là bằng chứng gốc cho đồng bộ lệnh RTS trên modem 28,8 kbit/s và điều tiết turn theo khả năng máy, mạng. **StarCraft** cung cấp tiền lệ cho replay theo hành động và nghiên cứu bot. STARDATA tái chạy replay để trích trạng thái, còn API chính thức StarCraft II cho thấy cách tách `action`, `step`, `observation` và replay. API SC2 chỉ là bằng chứng về bề mặt điều khiển và nghiên cứu. **Supreme Commander** cho thấy cần đo nhịp simulation riêng với nhịp render. Kỹ sư Planetary Annihilation ghi cả hai game chạy sim 10 Hz, còn Planetary Annihilation chọn server-client và dùng keyframe/curve để truyền tiến độ và chuyển động. Áp dụng trực tiếp cho `startTick`, `finishTick`, `rateEpoch` và `blocked` của nhà máy. [Bettner và Terrano, 1500 Archers](https://web.cs.wpi.edu/~claypool/courses/4513-B03/papers/games/aoe.pdf) · [STARDATA](https://cdn.aaai.org/ojs/12929/12929-52-16446-1-2-20201228.pdf) · [Blizzard, SC2 protocol](https://github.com/Blizzard/s2client-proto/blob/master/docs/protocol.md) · [Gas Powered Games, threading case study](https://doczz.net/doc/8500716/gdc-tutorial---gpg-supreme-commander-threading-case-study) · [Forrest Smith, ChronoCam](https://www.forrestthewoods.com/blog/tech_of_planetary_annihilation_chrono_cam/)
- **Overwatch và Rocket League** là tiền lệ cho dự đoán, đối chiếu và replay trong miền tương tác tốc độ cao. **Photon Quantum** phân biệt frame dự đoán và đã xác nhận, hỗ trợ khởi động từ snapshot và kiểm tra replay. **GGPO và Bevy+GGRS** cho thấy chi phí cơ bản của rollback là lưu, nạp và chạy lại trạng thái. Mạch Nguồn chỉ áp dụng phần đó cho đối tượng cục bộ có lịch sử nhỏ. Nhà máy, ví tiền và thị trường tiến theo tick authority. [Overwatch GDC](https://www.gdcvault.com/play/1024001/-0verwatch-Gameplay-Architecture-and) · [Rocket League GDC](https://media.gdcvault.com/gdc2018/presentations/Cone_Jared_It_Is_Rocket.pdf) · [Quantum Frames](https://doc.photonengine.com/quantum/v3/manual/frames) · [Quantum Starting From Snapshot](https://doc.photonengine.com/quantum/v3/manual/game-session/starting-from-snapshot) · [GGPO](https://github.com/pond3r/ggpo/blob/master/doc/DeveloperGuide.md) · [Bevy GGRS](https://github.com/gschup/bevy_ggrs/blob/main/docs/architecture.md)
- **Các factory và sandbox khác** cung cấp đối chứng về cách đặt ranh giới sản phẩm. Mindustry có dedicated server và mã NetServer để kiểm chứng hành vi. Satisfactory công bố cách vận hành dedicated server. Screeps đặt engine tick và môi trường chạy code ở trung tâm trải nghiệm. Tài liệu công khai của các game, kể cả nhật ký tối ưu của Dyson Sphere Program và Oxygen Not Included, không cung cấp một benchmark tương đương về CPU, browser, AOI và 40 điện thoại để lấy làm hệ số sizing. [Mindustry NetServer](https://github.com/Anuken/Mindustry/blob/master/core/src/mindustry/core/NetServer.java) · [Satisfactory Dedicated Servers](https://satisfactory.wiki.gg/wiki/Server) · [Screeps engine](https://github.com/screeps/engine) · [Youthcat, nhật ký DSP](https://store.steampowered.com/news/app/1366540) · [Klei, nhật ký ONI](https://store.steampowered.com/news/app/457140)

### Luồng lệnh và phạm vi dự đoán

```mermaid
flowchart LR
    U["Client R3F"] -->|"Intent + command ID"| G["Factory gateway"]
    G -->|"Intent đã kiểm tra envelope"| A["Room authority 20 Hz"]
    A -->|"Tick, kết quả, log"| L["Nhật ký bền vững"]
    A -->|"Projection theo AOI"| G
    G -->|"Baseline, delta, biên nhận"| U
    A -->|"Snapshot, log, digest"| R["Replay / headless"]
```

1. Client gửi `Intent { clientCmdId, baseRev, op, payload }`. Server xác định actor từ phiên, giữ `requestedTick` nếu cần cho telemetry, và tự quyết định tick thực thi. Giữ phiên bản theo ô, công trình hoặc vùng liên quan để tránh từ chối vì một thay đổi ở đầu kia bản đồ.
2. Authority dành hàng đợi có giới hạn cho từng actor, phân lượt khi có burst, rồi ghi `tick, seq` và kết quả thực tế theo thứ tự đó. Hai học sinh đặt cùng ô sẽ thấy ngay bóng ma của mình. Người có lệnh hợp lệ trước được đặt, người kia nhận `occupied` hoặc `staleRevision`. Blueprint lớn được chuẩn bị trước, kiểm lại revision và vật tư tại commit, rồi áp nguyên tử.
3. Client vẽ camera, chọn ô, đường kéo và bóng ma ngay. Thao tác xây chỉ cần hòa giải overlay với các lệnh còn chờ. Nếu factory có avatar do server sở hữu, có thể dự đoán di chuyển của avatar mình bằng vòng 8–12 tick, tương đương 400–600 ms. Khi nhận correction hợp lệ, nạp pose đã xác nhận, áp lại input chưa ACK. Khi vượt cửa sổ, đặt lại pose và làm mượt phần trình bày.
4. Unit từ xa nhận snapshot hoặc đoạn chuyển động ở 5–10 Hz, nội suy với buffer khoảng **100–150 ms** trên Wi-Fi và **200–300 ms** trên mạng yếu. Giới hạn ngoại suy, chẳng hạn 100 ms, rồi giữ pose hoặc giảm độ tin cậy của biểu diễn. Lệnh điều unit có đường chỉ hướng và marker xác nhận tức thời. Va chạm, sát thương, tồn kho, quyền truy cập và điểm do authority quyết định. [Gaffer, Snapshot Interpolation](https://gafferongames.com/post/snapshot_interpolation/) · [Snapshot Compression](https://gafferongames.com/post/snapshot_compression/) · [State Synchronization](https://gafferongames.com/post/state_synchronization/)
5. Desk­top có thể chạy bản sao cùng kernel khi có cả miền khép kín hoặc stream đầy đủ sự kiện biên. Với một đoạn băng đi qua mép AOI, bản sao cần biết nhận/từ chối chuyển hàng và credit/backpressure có hiệu lực ở **đúng pha** của tick. Lọc input log theo tọa độ chỉ mô tả lệnh xây, chưa đủ để mô phỏng. Triển khai bản sao **nguyên đảo nhỏ** trước. Bản sao từng vùng là tính năng sau khi chứng minh được hợp đồng biên ở §4.

### AOI, vào giữa chừng và reconnect

Dùng chunk dữ liệu **32×32**, cho **4.096 chunk** trên bản đồ 2048². Mỗi client bắt đầu với tối đa **25 chunk** chi tiết, ưu tiên cụm đang thao tác và lân cận. Geometry có chunk 16×16. Bản đồ xa dùng tổng hợp 64×64 hoặc lớn hơn, có cập nhật khi zoom hoặc chọn vùng. Server giữ cả `client → chunks` và `chunk → subscribers`, tạo gói chung cho người có cùng quyền, baseline và mức chi tiết. Thêm hysteresis, quota đổi subscription và giới hạn tải đồng thời. Danh sách gửi đi còn chịu fog-of-war, quyền lớp và quyền xem tồn kho. Một client tự đăng ký camera ở xa chỉ nhận dữ liệu được phép quan sát. Đây là ứng dụng của spatial AOI. Hiệu quả cần đo dưới phân bố người chơi thực, đặc biệt khi mọi người tản ra. [Boulanger, Kienzle và Verbrugge, so sánh interest management](https://doi.org/10.1145/1230040.1230069)

- `JoinManifest` ghi `roomEpoch, rulesetHash, generatorVersion, baselineTick, subscriptionEpoch` và các chunk cần trước. Tải địa hình bất biến theo hash qua HTTPS/CDN, hoặc sinh từ seed và generator đã pin nếu phù hợp với luật khám phá. Dữ liệu phòng riêng tải qua endpoint đã xác thực. Chunk ngoài vùng xuất phát tải sau, cùng bản đồ tổng quan.
- Chốt snapshot AOI ở cuối tick `T`. Gateway giữ delta sau `T` trong lúc client tải. Client cài các chunk thuộc cùng lát cắt, ACK baseline rồi nhận delta `T+1…`, mỗi gói mang `baseRev/newRev` và số thứ tự stream riêng cho subscription. Khi nguồn hoặc đích chuyển quyền giữa hai chunk đang xem, frame biểu diễn một lần chuyển đồng bộ. Gói từ subscription cũ được bỏ theo epoch. Khi tail quá dài, cấp baseline mới cho vùng cần chơi.
- Reconnect gửi `roomEpoch`, revision/baseline đã ACK và danh sách `clientCmdId` còn chờ. Nếu epoch và lịch sử còn hiệu lực thì gửi phần thiếu. Nếu phòng đã restore hoặc client mất quá nhiều dữ liệu, cấp baseline mới và trả kết quả lệnh từ bảng dedupe. Một lần gửi lại `clientCmdId` có cùng payload trả lại cùng biên nhận. Cùng ID nhưng payload khác bị từ chối.
- Client mất mạng vẫn xem được trạng thái cuối, với chỉ báo thời điểm mất đồng bộ. Cho phép giữ bản nháp xây dựng cục bộ. Khi nối lại, đưa các bản nháp về preview để kiểm quyền, vật tư và xung đột trước khi gửi. Tab ngủ lâu quay về bằng baseline mới khi vượt đuôi lịch sử. Phòng vẫn chạy theo chính sách của kịch bản.

### Hash, desync và phục hồi

Dùng hash khác nhau cho **trạng thái mô phỏng** và **projection**. Bản sao đầy đủ so hash theo `(rulesetHash, domain, tick, appliedSeq)`. Projection kiểm checksum của dữ liệu đã giải mã ở cùng revision và subscription. Client state-streaming có thể kiểm tính nhất quán của replica hiển thị bằng cách này.

- Thay hash 32-bit trong giao thức bằng hash chẩn đoán 64-bit trên byte chuẩn hóa với thứ tự và chiều dài rõ ràng. Bao phủ địa hình biến đổi, `locked`, `limits`, ID allocator/generation, thứ tự hàng, phần dư sản xuất, timer có ý nghĩa, RNG, quyền, escrow và các event tương lai. Cache dựng lại được có thể bỏ sau khi test phục hồi chứng minh tương đương. SHA‑256 dùng cho artifact, manifest và chuỗi log phục vụ kiểm chứng. Điểm do server tính lại.
- Gửi hash ngân sách thấp mỗi **2 s** cho scope đang theo dõi. Cập nhật digest chunk bằng dirty tracking, trải việc quét kiểm tra đầy đủ qua nhiều tick. Với bản sao tất định, khi lệch hash tại tick đã xác nhận, xác định miền sai bằng hash chunk hoặc subsystem rồi cấp baseline đúng. Giữ log và mốc hash để tái hiện trong CI. Khi liên tiếp mất đồng bộ, chuyển client sang projection để tiếp tục buổi học, đồng thời lấy cặp snapshot và trace có giới hạn, đã loại định danh cá nhân.
- Có fixture bắt buộc cho khác biệt `locked`, `free`, `limits`, thứ tự merge, RNG, timer và snapshot lúc có hàng đi qua mép. Quy tắc nghiệm thu là hai trạng thái có khả năng diễn tiến khác nhau phải được phân biệt bởi biểu diễn canonical và so sánh theo cùng phiên bản luật. [sim.ts](lib/world/factory/sim.ts:1074) · [Photon, replays và desync](https://doc.photonengine.com/quantum/v3/manual/testing)

### Phép tính băng thông

| Luồng cho một người trong AOI điển hình | Giả định | Down |
|---|---:|---:|
| Thay đổi xây dựng có hiệu lực | 20 thao tác/s × 24 B | 480 B/s |
| Trạng thái tuyến | 20 record × 12 B × 4 Hz | 960 B/s |
| Unit đang đổi | 15 record × 16 B × 5 Hz | 1.200 B/s |
| Avatar gần | 6 record × 12 B × 10 Hz | 720 B/s |
| Hash AOI, header ứng dụng, clock và baseline ACK phía server | Dự trù | 400 B/s |
| Biên nhận lệnh và số liệu UI | Dự trù | 240 B/s |
| **Tổng payload** | | **4.000 B/s** |

Dự phòng thêm **20–35%** cho framing, TLS/TCP/IP và retransmission trong mô hình ban đầu, rồi đo trên thiết bị thật. Preset mạng yếu giảm unit xuống 3 Hz, avatar xuống 5 Hz và bớt khoảng 25% lưu lượng trạng thái tuyến. Riêng ba thay đổi đó hạ payload xuống khoảng **2,92 KB/s**, trước overhead. Upload giả định hai ý định/s × 32 B, cộng khoảng 10 bản tin di chuyển/s × 16 B và ACK. Phần còn lại của ngân sách upload dành cho kéo băng, burst thao tác và reconnect. Nếu 40 người cùng gửi 2 lệnh/s và tất cả đều cần nhận bản ghi 24 B, riêng broadcast lệnh là **1,92 KB/s/người**. Dùng opcode nét băng hoặc blueprint có hash, chi phí rate limit tính theo số ô ảnh hưởng, và đo burst riêng.

Gửi 2 triệu tọa độ item, chỉ 8 B/item ở 20 Hz, đã là **320 MB/s cho một client**. Định dạng hiện tại của Worker dùng 20 B/item, tức **40 MB/frame** ở 2 triệu món. Dữ liệu qua mạng cần đi theo **tuyến, trạng thái và thay đổi ở cổng**. Một tuyến dễ dự đoán có thể gửi `phaseAtTick`, tốc độ, cờ dồn và phiên bản topology. Vùng trung và xa chỉ cần mật độ, công suất và cảnh báo. Công cụ STEM truy vấn bộ đếm chính xác theo bến hoặc tuyến được chọn. [host.ts](lib/world/factory/host.ts:215) · [ChronoCam, truyền theo curve](https://www.forrestthewoods.com/blog/tech_of_planetary_annihilation_chrono_cam/)

192 KiB ở 512 kbit/s cần tối thiểu khoảng **3,1 s** cho payload. 96 KiB ở 160 kbit/s cần khoảng **4,9 s**. 40 lượt vào với 192 KiB/lượt là **7,5 MiB**, tương đương **6,3 Mbit/s** nếu phân đều trong 10 s. Đây là lý do tách preload asset khỏi buổi vào lớp, dùng cùng một baseline được cấp quyền khi có thể và giới hạn song song phía server.

### Transport

| Transport | Quyết định |
|---|---|
| **WebSocket nhị phân + HTTPS cho baseline** | Dùng đầu tiên trên HTTPS/WSS 443. Lệnh, ACK và delta baseline có sequence riêng. Gộp updates thay thế được *trước* khi đưa vào socket. TCP vẫn phát theo thứ tự đối với byte đã vào hàng. Dùng `bufferedAmount`, tuổi gói và độ trễ ACK để giảm tần suất. Khởi điểm thử nghiệm là ngưỡng mềm 32 KiB, ngưỡng cứng 128 KiB hoặc gói động chờ quá 1 s. Khi mất baseline, gửi lại lớp cần thiết. Giá trị cuối phụ thuộc dữ liệu đo và tốc độ client. [RFC 6455](https://www.rfc-editor.org/rfc/rfc6455.html) · [MDN, WebSockets](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API) |
| **WebTransport** | Dùng reliable streams cho lệnh, datagram cho pose/visual thích hợp để bỏ, và stream riêng cho dữ liệu cần tránh chặn lẫn nhau. Thử khi trace chứng minh TCP head-of-line làm trượt SLO. Đo đường end-to-end trên mạng trường, xác nhận HTTP/3/QUIC tới origin phù hợp, và giữ WSS fallback. HTTP/3 ở edge chưa xác nhận đường WebTransport từ browser đến tiến trình game. [MDN, WebTransport](https://developer.mozilla.org/en-US/docs/Web/API/WebTransport_API) · [Cloudflare Tunnel protocols](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/routing-to-tunnel/protocols/) |
| **WebRTC DataChannel** | Có ordered/unordered và giới hạn retransmit, đổi lại cần signaling, ICE và có thể cần TURN. Nếu thử, tổ chức client↔server cho pose. Mesh 40 người có tới 780 cặp, vượt độ phức tạp cần thiết cho lớp học. [RFC 8831](https://www.rfc-editor.org/rfc/rfc8831.html) · [MDN, RTCDataChannel](https://developer.mozilla.org/en-US/docs/Web/API/RTCDataChannel) |

## 3. Thiết kế lại `realtime/`

### Triển khai ban đầu và cách mở rộng

Giữ `realtime/server.mjs` làm relay thế giới hiện hữu. Thêm endpoint `/factory/v1` hoặc hostname factory riêng với gateway Node + `ws`. Dùng một gói build từ `lib/world/factory/` cho Next.js/Worker, tiến trình authority và runner headless. `SimHost` hiện chứa wall clock, tốc độ đo và frame UI. Tách các việc đó khỏi interface authority. Đường sinh mã của vault, forge, boss relay, chat, party và coop tiếp tục có `--check`. CI build package factory theo đồ thị module bình thường, kiểm kiểu, và kiểm bản build Node của package khớp các golden replay của Worker. [gen-realtime.mjs](scripts/gen-realtime.mjs:20) · [Dockerfile](realtime/Dockerfile:1) · [Node worker threads](https://nodejs.org/api/worker_threads.html)

- **Gateway** xử lý handshake, room directory, kết nối, validation envelope, AOI, fan-out và backpressure. Dùng hàng đợi hữu hạn cho cả hai chiều IPC. Ghép gói theo baseline/quyền và encode một lần khi có thể. Presence bên factory lấy từ factory hoặc qua bridge có định nghĩa, để tránh gửi hai luồng avatar 10 Hz vào cùng view.
- **Authority** có đúng một owner cho mỗi `roomId`. Dùng pool tiến trình cố định, ghép nhiều phòng nhẹ trên một tiến trình và cho phòng nặng slot riêng. Mỗi phòng có scheduler dùng monotonic clock. Chia đều phase giờ khởi động giữa các phòng để tránh mọi tick hoặc checkpoint rơi cùng lúc. Đo số tick chậm và hàng đợi riêng từng phòng. Khi quá tải, giảm xuất visual, giới hạn admission, hoãn công việc nền rồi mới báo mô phỏng chậm. Mô phỏng được replay theo số tick, kể cả khi tốc độ wall clock đổi.
- **Lưu và xuất snapshot** chạy ngoài luồng tick. Tick tạo dirty pages và journal batch. Tiến trình lưu nhận buffer sở hữu rõ ràng. Việc chụp và publish một snapshot nhất quán vẫn có ngân sách p95, kể cả khi encode/nén ở luồng khác.
- **Sharding** đi theo `room → island → vùng sở hữu`. Chunk 32×32 ban đầu chỉ là đơn vị dữ liệu, AOI và snapshot. Giữ cả đảo trong một authority cho tới khi một đảo thực sự chạm trần một lõi. Khi cần chia, ưu tiên đảo có cảng và lịch giao nhận đã tồn tại trong gameplay. Chia một lưới băng, điện hoặc ống liên thông thành nhiều authority đòi hỏi giao thức biên đắt hơn nhiều so với chia các đảo.
- **Qua biên đảo**, dùng chuyến hàng có `transferId`, số lượng escrow và tick đến. Hàng đang đi có đúng một bản ghi sở hữu, đích nhận idempotent, nguồn chỉ giải phóng escrow theo biên nhận đã chốt. Dùng giao dịch cùng DB khi còn chung cụm lưu trữ. Khi tách store, dùng outbox/inbox bền vững, fencing epoch và quy tắc bù khi giao thất bại. Chuyển unit qua biên có cùng quy tắc một owner và thêm tick chuyển quyền để tránh mô phỏng hai lần. Giữ các giao dịch tức thời, chẳng hạn cùng một order book, ở một owner. Case study SpatialOS của Scavengers cho thấy chia authority là một thiết kế chuyên biệt cần đo. Thông báo đóng Worlds Adrift xác nhận kết cục sản phẩm, chưa xác lập nguyên nhân kỹ thuật. [Scavengers và SpatialOS](https://assets.ctfassets.net/3cz6r51edyqi/62L7QAc2FfmDo1QEnLBXAh/c120b2d417174445e1c8e82d4beab3ef/Case-Study-Scavengers-and-SpatialOS.pdf) · [Bossa, thông báo Worlds Adrift](https://store.steampowered.com/oldnews/?appgroupname=Worlds+Adrift&appids=322780&feed=steam_community_announcements)

### Durability, khôi phục và triển khai phiên bản

**Một box dùng SQLite WAL trên volume SSD/NVMe bền vững.** Khởi đầu với một writer chuyên trách, giao dịch batch và `synchronous=FULL` cho journal cần cam kết bền vững. Mỗi commit chứa token owner/epoch, khoảng tick đã hoàn thành kể cả tick rỗng, lệnh có hiệu lực, kết quả cần dedupe, và `lastCommittedSeq`. Tick có thể chuẩn bị trong RAM. Kết quả có hiệu lực chỉ được công bố sau durable commit. Nếu cần phản hồi nhanh, `queued` là trạng thái riêng. Nhờ vậy, khi kill ngay sau commit nhưng trước khi gửi ACK, reconnect vẫn nhận đúng kết quả mà không áp lại lệnh. Quan sát `fsync`, thời gian writer queue và độ dài WAL trước khi quyết định chia DB theo nhóm phòng. [SQLite WAL](https://sqlite.org/wal.html) · [SQLite synchronous](https://sqlite.org/pragma.html#pragma_synchronous)

- Chụp checkpoint mỗi **60–120 s**, hoặc sớm hơn khi tail vượt **4–8 MiB** hay thời gian replay vượt mục tiêu khôi phục. Chụp ở tick đã commit, ghi và xác minh các blob trước khi cập nhật manifest trong một transaction, giữ checkpoint gần nhất và một checkpoint hợp lệ trước đó. Ghi blob ngoài DB cần publish file/object bền vững trước khi commit con trỏ. Dọn orphan sau.
- Khi chết giữa tick, owner mới mở checkpoint cuối, replay đến watermark đã commit, dựng lại projection và tăng `roomEpoch`. Giữ ghế reconnect khoảng **120 s** cho lớp học. Phòng lớp có thể ngủ khi cả lớp rời nếu kịch bản quy định. Sandbox có đồng hồ riêng theo chế độ. Ranked dùng chính sách đã pin trong manifest. Với lỗi một tiến trình, đặt mục tiêu **RPO 0 cho lệnh đã ACK** và **RTO p95 ≤ 15 s**. Với mất cả box, đặt mốc ban đầu **RPO ≤ 5 phút** nếu sao lưu ngoài box chạy đúng SLA, và **RTO ≤ 30 phút** theo bài thử restore. Hai cam kết này cần được kiểm thử bằng cách ngắt tiến trình và khôi phục từ máy khác.
- Fencing trên một box dùng lock sở hữu và kiểm epoch tại commit. Khi nhiều host, chuyển room directory, lease và journal cần transaction sang **Postgres**, đặt snapshot bất biến ở object storage. Owner cũ bị từ chối ghi bằng fencing token trong transaction, kể cả khi nó hồi phục sau khi lease đã bị thay thế. Một kết quả chấm hay phần thưởng dùng cùng `submissionId` ở outbox và ở nơi nhận để retry an toàn.
- Khi deploy, đánh dấu tiến trình đang drain, ngừng nhận phòng mới, chốt checkpoint, rồi handoff hoặc để phòng chạy đến hết ca. Pin `engineBuild`, `rulesetHash`, protocol major và manifest cho từng phiên. Giữ artifact runner cũ cho replay. Trình duyệt cũ gặp phiên bản mới nhận thông báo nâng app hoặc chế độ tương thích đã kiểm thử.
- `welcome.features` có thể thêm `factory.v1` sau khi gateway sẵn sàng, hoặc cấp URL qua API cấp vé. `party`, `chat`, `grapple`, `face`, `yank`, voxel `sub/chunks`, boss và Vault giữ nguyên giao thức legacy. Chạy `selftest.mjs` trong CI có thư mục tạm hợp lệ, cộng test đi từ hub vào factory rồi trở lại, test reconnect hai socket, party tồn tại qua chuyển cảnh, và kiểm fan-out chat thế giới khi gateway factory bận. [server.mjs](realtime/server.mjs:564) · [selftest.mjs](realtime/selftest.mjs:580)

### Quy mô box và lựa chọn hạ tầng

**RTX A4000 hữu ích cho render QA và benchmark có GPU.** Sizing authority phụ thuộc lõi CPU vật lý, băng thông bộ nhớ, RAM, SSD và uplink. Ví dụ sau là kịch bản tính, với **8 lõi vật lý, 64 GiB RAM, uplink ổn định 30 Mbit/s**, dành 2 lõi cho OS, gateway, lưu và dư tải, và dùng 65% sáu lõi còn lại cho budget phòng. CPU headroom khả dụng là `6 × 0,65 × 1.000 = 3.900 core-ms/s`.

| Giới hạn | Phòng lớp | Megabase |
|---|---:|---:|
| CPU trung bình dự trù/phòng | `20 × 5 + 25 = 125 core-ms/s` | `20 × 12 + 50 = 290 core-ms/s` |
| Trần CPU theo giả định | **31 phòng** | **13 phòng** |
| RAM dự trù/phòng | 256 MiB | 512 MiB |
| Trần RAM nếu còn 52 GiB | **208 phòng** | **104 phòng** |
| Egress với 40 người/phòng và 8 KB/s/người | 2,56 Mbit/s | 2,56 Mbit/s |
| Trần egress nếu dành 18 Mbit/s cho game | **7 phòng** | **7 phòng** |

Các trần là phép chia tài nguyên. Một megabase vẫn phải đạt deadline trên owner của nó. Nhiều phòng cùng wake, commit WAL hoặc reconnect có thể giảm sức chứa thực. Khởi động với **4 phòng** là mục tiêu nghiệm thu. Tăng lên 7 sau soak test đồng thời qua tunnel. Nếu uplink thực còn 10 Mbit/s và vẫn dành 60%, cùng phép tính chỉ cho **2 phòng 40 người** ở mức 8 KB/s. Bản dành cho trường đo RTT từ trường thật, bằng cả Wi-Fi và mạng di động, vào đúng giờ học.

| Lựa chọn | Vai trò phù hợp |
|---|---|
| **Heroku + box + Cloudflare Tunnel** | Heroku phục vụ Next.js, tài khoản, lớp học và cấp vé. Box chạy Docker gateway/authority, SSD volume và tài sản được phép cache. Origin game ở gần nhóm người dùng theo RTT đo được. WebSocket qua Cloudflare cần heartbeat và reconnect vì edge có thể đóng kết nối. Dyno filesystem Heroku dùng cho dữ liệu tạm. [Heroku, HTTP Routing](https://devcenter.heroku.com/articles/http-routing) · [Heroku, dyno isolation](https://devcenter.heroku.com/articles/dyno-isolation) · [Cloudflare WebSockets](https://developers.cloudflare.com/network/websockets/) |
| **Colyseus** | Có room lifecycle, reconnect, schema patch và state view. Là ứng viên cho lớp room hoặc lobby nếu giảm công vận hành. Kernel SoA vẫn dùng codec projection riêng. Đo CPU encode, allocation và bytes trên cùng trace trước khi đưa schema patch vào đường dữ liệu nóng. [Colyseus Rooms](https://docs.colyseus.io/room) · [State Synchronization](https://docs.colyseus.io/state) |
| **Nakama** | Có auth, matchmaker và tick handler authoritative. Hợp nếu cần các dịch vụ cộng đồng ở quy mô lớn hơn. Có thể dùng cho lobby và kết quả, còn tiến trình factory nhận vé và sở hữu kernel. Benchmarks nhà cung cấp dùng workload của họ. [Nakama authoritative multiplayer](https://heroiclabs.com/docs/gameplay-multiplayer-server-multiplayer/) · [Nakama benchmarks](https://heroiclabs.com/docs/nakama/getting-started/benchmarks/) |
| **SpacetimeDB / BitCraft** | BitCraft là tiền lệ cho reducer, trạng thái bền vững và subscription gắn với simulation. Có thể thử cho catalog, thị trường hoặc state có tốc độ thấp. Với đường nóng, cần so layout, allocation, write amplification, tính xác định và phục hồi khi mỗi tick sửa buffer tuyến. [BitCraft và SpacetimeDB](https://bitcraftonline.com/news/spacetimedb-and-bitcraft) · [SpacetimeDB architecture](https://spacetimedb.com/docs/intro/key-architecture/) |
| **Cloudflare Durable Objects** | Phù hợp với directory, rendezvous, admission và WebSocket có thể hibernate ở control plane. Tick 20 Hz liên tục cần đánh giá lịch thực thi, CPU, quota và giá của nền tảng. Giữ hot authority trong tiến trình dài hạn ở giai đoạn đầu. [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/) · [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) |
| **Fly.io** | Machines là phương án chạy tiến trình dài hạn hoặc thêm capacity gần người chơi. Fly Volumes gắn theo vùng và máy chủ vật lý, cần phương án replication hoặc restore riêng. Dùng external journal và snapshot nếu yêu cầu failover sang host khác. [Fly Machines](https://docs.fly.io/machines/) · [Fly Volumes](https://docs.fly.io/volumes/overview/) |
| **Hathora / GameFabric** | Dùng để đánh giá orchestration container theo phiên khi cần vài vùng và có tải cao điểm. Nhà cung cấp đã có tài liệu chuyển từ Hathora sang GameFabric. Trước khi chọn, kiểm khả năng cấp phát tiến trình, drain, địa điểm, uplink và quyền sở hữu dữ liệu của dịch vụ hiện hành. [GameFabric, Hathora](https://gamefabric.com/hathora) · [Hathora Migration Guide](https://docs.gamefabric.com/multiplayer-servers/hathora/index) |

**Giữ Node cho gateway và room host.** Benchmark của Daniel Lemire trên loopback với hai client đo lượt đi-về tuần tự. Trong bản cập nhật trên Xeon, cùng Node client, `ws` trên Node đạt khoảng **21k lượt/s**, `ws` trên Bun khoảng **33k**, Bun WebSocket riêng khoảng **36k**. Đây là latency microbenchmark, mỗi lượt chờ lượt trước. Bộ `bench-ws` có harness Node, Bun, Deno, Go và Rust để khảo sát chi phí framework, với khả năng publish/fan-out và số kết nối tùy cấu hình. Các kết quả loại này chưa cho ra phòng/box với kernel, TLS, AOI và WAL của dự án. [Lemire, mã và phép đo](https://lemire.me/blog/2023/11/25/a-simple-websocket-benchmark-in-javascript-node-js-versus-bun/) · [bench-ws](https://github.com/andrehrferreira/bench-ws)

Để so runtime, dùng cùng client tải ở máy khác, codec, kích cỡ gói, AOI, lịch fan-out và tunnel. Vòng đầu dùng chung trace đã capture để đo transport, với Node `ws`, Bun WebSocket, Deno `upgradeWebSocket`, Go Gorilla và Rust Tokio/Tungstenite. Vòng sau gắn cùng authority qua IPC, thay duy nhất gateway. Đo **số phòng đạt SLO**, CPU/core, event-loop delay, RSS, byte/giây, p99 ACK, chậm tiêu thụ, reconnect storm và p99 commit. Xem xét đổi gateway nếu gateway chiếm **trên 30% CPU box** ở tải mục tiêu, hệ thống trượt SLO, và thử nghiệm end-to-end cho **≥25% sức chứa tăng thêm** ở cùng p99 và RSS. Nếu nút thắt nằm ở tick, WAL hoặc uplink, các phép đo sẽ chỉ ra công việc tương ứng. [Bun WebSockets](https://bun.com/docs/runtime/http/websockets) · [Deno WebSockets](https://docs.deno.com/api/deno/websockets/) · [Gorilla WebSocket](https://github.com/gorilla/websocket) · [Tokio Tungstenite](https://github.com/snapview/tokio-tungstenite)

### Quyền, giới hạn tài nguyên và observability

- API web cấp vé ký ngắn hạn **1–5 phút**, có `iss`, `aud`, `sub`, `exp`, room và role, hỗ trợ xoay khóa. Gateway xác minh WSS `Origin` theo allowlist, khóa identity mỗi connection và giới hạn số handshake chưa xác thực. Guest muốn vào lớp nhận danh tính do server cấp. `anon:` chọn bởi client của relay legacy và lệnh kernel `param`, `locked`, `setup` nằm ngoài giao thức học sinh. [rt-token.ts](lib/world/rt-token.ts:7) · [verify() của relay](realtime/server.mjs:111) · [apply() của kernel](lib/world/factory/sim.ts:322)
- Kiểm opcode, chiều dài và integer range trước khi cấp bộ nhớ. Bắt đầu với envelope lệnh cỡ **16 KiB** và tối đa **128 ô chỉnh sửa tức thời/batch**. Blueprint lớn dùng payload được kiểm tra với quota riêng. Token bucket tính cả số ô, fan-out, dung lượng sau giải nén và chi phí topology dự kiến. Dùng quota theo account, phòng và trường, thêm giới hạn IP mềm vì cả lớp có thể chung NAT. Giới hạn số intent đang chờ và từ chối sớm khi phòng bão hòa.
- Quyền `owner/teacher/editor/operator/viewer` kết hợp với quyền theo vùng, revision và quyền đối với tài sản. Giáo viên có khóa vùng, quyền dừng có audit và khôi phục sang bản sao hoặc dùng lệnh bù. Kiểm chi phí, footprint, tồn kho và ownership trong cùng tick theo thứ tự authority. Undo kiểm entity generation và revision, để khỏi ghi đè thay đổi mới của bạn học. Chấm điểm lấy từ log và đo lại trên server. Audit giữ `actorId` nội bộ, `commandId`, `tick`, vùng và kết quả. Dữ liệu xuất nghiên cứu dùng định danh giả và scope riêng.
- Thêm readiness/liveness riêng. Metrics cần `tick_cpu_ms{system,tier}`, `tick_lag_ms`, số tuyến thức, chi phí `topology_rebuild`, `projection_encode_ms`, số chunk/subscription, `socket_queue_bytes`, `snapshot_bytes`, `wal_commit_ms`, `checkpoint_age_ticks`, `resume_success` và `hash_mismatch`. Không gắn `roomId` vào nhãn metrics cardinality cao. Dùng log/trace lấy mẫu để tìm phòng bằng `roomId`, `epoch`, tick và command ID. Cảnh báo ban đầu khi hơn **1% tick lỡ deadline trong 5 phút**, hàng đợi outbound tăng liên tục, hoặc checkpoint quá hai chu kỳ.

## 4. ECS, layout và lập lịch

### SoA hiện tại đã đi đúng hướng

`FactorySim` là kernel hướng dữ liệu có nhiều đặc điểm ECS. ID định danh thực thể, dữ liệu nằm trong các cột, và logic theo hệ xử lý tập hàng tương ứng. ECS tổng quát thường thêm thành phần ghép động và bộ truy vấn theo tập component. Ở đây `kind` định hình phần lớn behavior, giới hạn công cụ và topology. Giữ SoA viết tay cho factory. Thêm dense table theo loại hoạt động và sparse set cho các component tùy chọn của unit. Đo nhu cầu archetype khi số tổ hợp component và chi phí query thực sự tăng.

| Layout hoặc thư viện | Dùng ở đâu |
|---|---|
| **SoA chuyên biệt** | Băng dùng transport line và vòng `gap/itemKind`. Máy có cột `recipe`, `finishTick`, buffer đầu vào và đầu ra. Kho dùng pool FIFO. Điện, ống và tín hiệu có graph và state riêng. Cách biểu diễn băng của Wube cho thấy lợi ích đến từ cập nhật khoảng trống và biên tuyến, bỏ công việc theo từng món trong nhiều tick. [Factorio FFF #176](https://www.factorio.com/blog/post/fff-176) |
| **Sparse set** | Hợp cho component thêm/bớt thường xuyên như `Stunned`, `Cargo`, `Target`, `InFormation`. Dùng `sparse[id] → denseIndex`, dense IDs và cột dữ liệu. Khi swap-remove, thứ tự dense thay đổi. Các hệ có cạnh tranh tài nguyên cần thứ tự commit theo key chuẩn, độc lập thứ tự lưu. EnTT là tiền lệ rõ cho layout này. [EnTT ECS](https://github.com/skypjack/entt/wiki/Entity-Component-System) |
| **Archetype** | Hợp khi nhiều hệ duyệt cùng bộ cột qua rất nhiều unit có composition ổn định. Đổi composition thường dời hàng và có thể phân mảnh nhóm. Flecs dùng table archetype. Bevy có `Table` và `SparseSet`. Unity DOTS nhóm thực thể cùng archetype trong chunk và có enableable components cho trạng thái thay đổi thường xuyên. Một nghiên cứu CGVC thấy trường hợp 50k thực thể có lợi gần 2× cho iteration của archetype trong harness của họ. Cần đo lại với tỷ lệ thêm/bớt và độ chọn lọc truy vấn của game. [Flecs FAQ](https://www.flecs.dev/flecs/FAQ.html) · [Bevy StorageType](https://docs.rs/bevy_ecs/latest/bevy_ecs/component/enum.StorageType.html) · [Unity Entities archetypes](https://docs.unity3d.com/Packages/com.unity.entities@1.3/manual/concepts-archetypes.html) · [CGVC 2025](https://diglib.eg.org/items/6e291ae6-e32c-4c21-a89b-021fd9986ede) |
| **Thư viện TS** | `bitECS` đáng thử cho query trên typed arrays do dự án sở hữu. `becsy` đáng tham khảo cho access declaration và scheduling. `miniplex` có API đối tượng thuận tiện cho tooling nhỏ. `koota` là lựa chọn khảo sát cho state realtime tích hợp React. Chọn tối đa một ứng viên cho prototype unit, chạy cạnh dense table viết tay và giữ DSL/codec authority độc lập thư viện. [bitECS](https://bitecs.dev/docs/introduction) · [becsy](https://github.com/LastOliveGames/becsy) · [miniplex](https://github.com/hmans/miniplex) · [koota](https://github.com/pmndrs/koota) |

### Layout TypeScript cho mốc 10×

```ts
interface ChunkData {
  terrain: Uint8Array;      // 1024 cells, allocated on demand
  occupant: Uint32Array;    // 0 = empty, other values index the entity registry
  portMask: Uint8Array;
  layoutRev: number;
  simulationRev: number;
}

interface EntityRegistry {
  generation: Uint32Array;
  table: Uint8Array;
  row: Uint32Array;
  chunkId: Uint32Array;
}

interface MachineTable {
  entityId: Uint32Array;
  recipeId: Uint16Array;
  inputA: Uint32Array;
  inputB: Uint32Array;
  output: Uint32Array;
  finishTick: Uint32Array;
  flags: Uint8Array;
}

interface BeltLineTable {
  lineKey: Uint32Array;
  firstSpan: Uint32Array;
  ringOffset: Uint32Array;
  ringCapacity: Uint32Array;
  ringHead: Uint32Array;
  itemCount: Uint32Array;
  leadingGap: Uint32Array;
  nextPort: Uint32Array;
}

interface BeltItemPool {
  gap: Uint32Array;
  kind: Uint16Array;
}
```

Kiểu trên minh họa layout RAM. ABI snapshot quy định byte và độ rộng độc lập với layout RAM. Dùng `Array<ChunkData | undefined>` hoặc directory phân trang trên 4.096 vị trí hiện tại, chỉ cấp trang hoạt động hay có thay đổi. Lưới dày hiện cấp **16 B/ô**, tương đương **64 MiB** ở 2048² từ bảy mảng đầu, trước entity, graph và scratch của rebuild. ID đưa qua mạng mang `index + generation` hoặc ID đơn điệu đã đặc tả. Tránh nhét ID lớn vào cột `Float32`. Giữ `Map` cho tra cứu lạnh và danh mục. Vòng lặp nóng duyệt dense rows, các chunk đã sắp xếp hoặc hàng đợi định kiểu. [sim.ts](lib/world/factory/sim.ts:258) · [host.ts](lib/world/factory/host.ts:215)

**Dựng topology theo vùng.** Sửa ô tạo dirty set cho ô đó, các cổng lân cận, phạm vi tay gắp và reverse index của cầu/băng ngầm/điện. Dựng lại span trong chunk và nối chúng bằng predecessor/successor. Một transport line logic có thể sở hữu nhiều span. Mép chunk lưu trữ giữ nguyên thứ tự, vận tốc và thời điểm chuyển hàng. Khi cắt/nối, giữ vật phẩm theo vị trí nguyên và thứ tự đã định, giữ con trỏ fairness, và định nghĩa rõ xử lý món bị xóa khỏi băng. Với đường vòng, chọn mốc canonical, ví dụ cổng/cell key nhỏ nhất. Benchmark đường dài xuyên nhiều chunk để biết edit có thể lan bao xa. Một lần import lớn chuẩn bị graph trên trạng thái cố định, kiểm revision khi commit và phát một layout delta. [RESEARCH_PHASE1_CODEX.md](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:530)

**Lập lịch theo luật.** `FactorySim.step()` hiện áp lệnh, rebuild, xử lý timer rồi chạy pha entity và belt. Giữ thứ tự có ý nghĩa của ruleset cũ. Khi thêm cơ chế mới, ghi thứ tự phiên bản trong package luật, với một lịch ban đầu như sau. [sim.ts](lib/world/factory/sim.ts:508)

1. Commit lệnh đã sắp thứ tự và thay đổi topology. Tạo `layoutRev` một lần cho mỗi vùng đổi.
2. Đánh thức từ timer và nguồn sự kiện có quyền. Đọc trạng thái điện/tín hiệu tại mốc quy định. Chốt output mạch ở tick kế tiếp để vòng phản hồi có hành vi dễ giải thích.
3. Chạy nguồn, máy và giấy phép chuyển hàng theo ưu tiên đã định. Phân xử merge bằng con trỏ luân phiên. Event có khóa `(tick, phase, targetId, sourceId, ordinal)` hoặc key tương đương. Timer mang generation/state version để bỏ wake cũ sau khi xóa hoặc tái dùng ID.
4. Cập nhật unit ở 20 Hz với spatial grid buckets. Lập đường theo cụm ở **2–5 Hz** hoặc khi nav revision đổi. Dùng flow field dùng chung cho nhiều unit cùng mục tiêu và cache theo `(target, navRevision, movementClass)`. Chọn tie-break cố định theo cell key, định giới hạn số node mở rộng/tick, và commit collision/conflict theo thứ tự ổn định.
5. Chạy planner phe đối thủ ở khoảng **1–2 Hz**, theo ngân sách node/operation mỗi tick. Worker planner đọc snapshot bất biến, trả kế hoạch có revision. Authority kiểm lại quyền, vật tư, and geometry rồi phát lệnh canonical. Disasters có tick, seed và ordinal đã xác định. Thị trường có tick clearing, giá nguyên, quy tắc ưu tiên và ledger. Với ranked, deadline tính bằng số bước công việc xác định hoặc kết quả planner được ghi như input ngoại sinh có nguồn. Cùng seed và log mới tái tạo đúng lịch.
6. Cuối tick chốt dirty bitset theo `layout`, `status`, `motion`, `stats`. Dùng bitset/page revision cho replication, cùng một danh sách thay đổi để render đọc. Stats đo theo sự kiện hoặc sample cho vùng được chọn, có đơn vị và cửa sổ đo. Ép camera rộng hơn chỉ tăng nhu cầu hiển thị trong budget.

**Điện và lưu chất.** Mạng điện cơ bản có tổng cung/cầu theo thành phần liên thông, giữ epoch và phần dư phân phối nếu chúng ảnh hưởng sản lượng. Mạng ống gameplay có thể giữ tồn chứa, lưu lượng biên, capacity và valve theo graph tổng hợp. Nếu bài đại học cần solver phương trình, pin solver, bước tích phân, đơn vị và dung sai vào scenario. Chỉ số có quyền quyết định trong replay cạnh tranh dùng mô hình số đã kiểm parity. Factorio 2.0 đổi mô hình lưu chất sang hệ thống đoạn nối và dùng layout/thuật toán để đạt hành vi dễ dự đoán. FFF #271 ghi tối ưu của hệ lưu chất đời trước. FFF #421 cho thấy việc chạy điện song song tăng CPU rõ rệt nhưng cải thiện thời gian tổng rất ít vì băng thông bộ nhớ. Đây là lý do benchmark lưu chất, điện và băng như ba workload khác nhau. [FFF #271](https://www.factorio.com/blog/post/fff-271) · [FFF #416, Fluids 2.0](https://www.factorio.com/blog/post/fff-416) · [FFF #421](https://www.factorio.com/blog/post/fff-421)

### Đa luồng và triển khai `SharedArrayBuffer`

**Thứ tự triển khai là song song giữa phòng, rồi song song giữa tác vụ nền, sau đó mới song song trong một tick.** Đầu tiên tách nén, ghi lưu, xây tile đồ họa và flow field khỏi thread authority. Trong một đảo, chạy song song các nhóm tuyến độc lập hoặc các job chỉ đọc. Worker ghi kết quả vào vùng riêng, barrier chờ hoàn tất, owner merge theo key canonical. Một tuyến đang chạm tuyến khác hoặc dùng chung tay gắp cần cùng miền ghi hoặc cần pha nhận đề xuất và pha phân xử. Nếu sửa topology nối hai nhóm, hợp nhất dependency trước tick tiếp theo. Wube dùng đúng kiểu trì hoãn wake và merge theo thứ tự cho băng. Họ ghi **4 xuống 1,6 ms** cho cập nhật băng trên các megabase thử nghiệm, cùng lợi ích tổng thể **20–40%** tùy save. Đó là phép đo các nhóm độc lập trong game của họ. [FFF #364, Multithreaded Belts](https://www.factorio.com/blog/post/fff-364) · [FFF #215, Multithreading Issues](https://www.factorio.com/blog/post/fff-215) · [Core ECS, deterministic concurrency](https://arxiv.org/abs/2508.15264)

`SharedArrayBuffer` chỉ đáng thử khi phép đo sau tối ưu AOI còn cho thấy encode/transfer copy, đồng bộ worker hoặc upload staging là nút thắt. Dùng hai hoặc ba slot, một writer cho mỗi slot, `Atomics` phát số sequence và ownership. Reader chỉ đọc slot đã publish. Main thread kiểm slot ở frame, worker có thể chờ khi phù hợp. Cho phép bỏ frame visual cũ, giữ journal và revision theo hàng đợi tin cậy. Benchmark từ 1 đến 2, 4 worker với cùng hash. Chấp nhận nếu thời gian wall p95 giảm **≥20%**, chi phí hợp nhất và barrier còn đủ thấp, và 20 phút chạy điện thoại giữ được nhiệt cùng bộ nhớ mục tiêu. [MDN, SharedArrayBuffer](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer)

Trên web, bật SAB bằng một document factory được cô lập và tải qua HTTPS. `next.config.ts` hiện chưa đặt các header này. Dùng `headers()` ở Next hoặc cấu hình response cho host factory với `Cross-Origin-Opener-Policy: same-origin` và `Cross-Origin-Embedder-Policy: require-corp`. Phải kiểm trên response thực qua Heroku và Cloudflare, gồm Worker, JS, font, ảnh, texture, CDN, CORS/CORP, flow đăng nhập và iframe nếu có. Nếu factory nằm trong shell `/world`, điều hướng SPA đơn thuần giữ document cũ. Dùng full navigation đến route/host đã cô lập khi cần bật tính năng. Runtime kiểm `crossOriginIsolated` và khả năng dùng SAB. Giữ transferable-buffer path làm mặc định hoặc fallback để buổi học chạy được với cấu hình asset phổ thông. [next.config.ts](next.config.ts:1) · [Next.js `headers()`](https://nextjs.org/docs/app/api-reference/config/next-config-js/headers) · [MDN COOP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Opener-Policy) · [MDN COEP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Embedder-Policy)

## 5. Rust, WASM và determinism

**Chưa chuyển sang Rust.** TypeScript hiện đã có nền tảng tốt cho dữ liệu phẳng, replay và đội nhỏ. Khoản đầu tư dễ thu hồi nhất là ổn định semantics, bỏ graph rebuild toàn bản đồ và đưa `writeItems` xuống số món thấy được. Khi đã có trace sản xuất, thử chuyển từng hệ có giới hạn rõ. Một hệ đầu tiên phù hợp là flow field hoặc cập nhật grid dày. Băng tải chỉ là ứng viên đầu nếu trace của megabase cho thấy băng đang chiếm tick sau khi đã gom tuyến và tối ưu export.

### Bằng chứng về tốc độ và bốn lựa chọn

Trong SPEC CPU, Jangda và cộng sự ghi Wasm nhanh hơn JavaScript trung bình khoảng **1,3×**, và thời gian Wasm gấp native **1,55× trên Chrome**, **1,45× trên Firefox** ở cấu hình nghiên cứu năm 2019. IMC 2021 đo cả chương trình sinh từ C và JavaScript viết tay, ghi mức chênh thay đổi theo compiler, input, engine và thiết bị. Thí nghiệm blur của Surma có phiên bản AssemblyScript/Wasm tối ưu mất **298 ms**, JavaScript tối ưu mất **104 ms** trên M1 với cùng thí nghiệm. V8 có benchmark và hướng dẫn SIMD 128-bit cho workload đều theo dữ liệu. Những phép đo này giúp chọn giả thuyết cho phép thử. Chưa có hệ số TS→Rust/Wasm/native đáng tin cậy cho vòng `gap` phân nhánh, hàng đợi đánh thức, topo edit và AOI của Mạch Nguồn. [Jangda et al., USENIX ATC](https://www.usenix.org/system/files/atc19-jangda.pdf) · [Yan et al., IMC](https://weihang-wang.github.io/papers/imc21.pdf) · [Surma, benchmark JS/Wasm](https://surma.dev/things/js-to-asc/) · [V8 Wasm SIMD](https://v8.dev/features/simd)

| Phương án | Hiệu năng và kích thước | Chi phí kỹ thuật và quyết định |
|---|---|---|
| **A. TS ở mọi nơi** | Baseline hiện được tái đo trong §1. Không thêm bundle Wasm. Dùng typed arrays, ít allocation, build Node và JS Worker từ cùng source. | Một semantics và một bộ debugger/source map. Đội TS hiện hữu có thể sửa client, server và replay. AI hỗ trợ phát triển nhưng CI vẫn phải chứng minh parity. **Chọn hiện tại.** |
| **B. Rust kernel, WASM client + native server** | Có tiềm năng tốt khi nhiều hot loop hưởng SIMD/native và tiết kiệm allocation. Mốc thử nghiệm cold bundle **≤350 KiB Brotli** gồm Wasm và glue; đo thêm thời gian khởi tạo và peak RAM. | Chung source Rust vẫn có hai target và hai pipeline. Cần quy định overflow, kiến trúc số và semantic của từng platform, DWARF/source map hoặc trace binary, cùng người chịu trách nhiệm Rust ở đội. Dùng khi nhiều hệ thắng benchmark sau cả interop, đường tải lạnh và nhiều nền tảng. |
| **C. Rust chỉ trên server** | Tiềm năng tăng mật độ phòng và giảm heap/GC. Client projection thêm **0 KiB Wasm**. Đo native service ở cùng protocol, lưu, tick và AOI. | Client projection có thể giữ TS nhẹ. Nếu vẫn cần replica TS đầy đủ, có hai implementation cần golden suite theo tick và lịch tương thích. Có ý nghĩa nếu bottleneck đã tập trung ở CPU room, lợi ích mật độ phòng đủ lớn và browser dùng projection hoặc một Wasm build ở giai đoạn sau. |
| **D. Chỉ hệ nóng bằng Rust/WASM** | Cơ hội tốt với flow field, toán grid đều và một số pass planner. Mốc thử **≤120 KiB Brotli** cả glue của module. Phép đo gồm copy vào/ra và thời gian batch. | `stepSystem` nhận table/buffer và xử lý cả batch. Tránh gọi qua biên JS↔Wasm theo món, ô hoặc unit. Bản TS tham chiếu tiếp tục chạy đối chứng. Đây là prototype đầu tiên khi có profile phù hợp. |

### Đặc tả số học

- Dùng `i32/u32` khi đủ, tọa độ fixed-point theo `SUB`, số tiền nguyên theo đơn vị nhỏ nhất, tick và counters lớn theo `u64` trong ABI. Bên TS dùng `Number` trong khoảng nguyên an toàn đã chứng minh, hoặc hai từ `u32`/`BigInt` ở biên khi cần toàn miền. Quy định rõ tràn là reject, saturate hay wrap cho từng trường. Nhân bình phương khoảng cách hoặc fixed-point trong trung gian đủ rộng. `Math.imul` hữu ích cho thuật toán modulo 32 bit, còn phép tính cần kết quả rộng phải đi qua đường khác. `sourceGap` có thể dùng accumulator phần dư để tránh nhân số lượt với số tick một giờ ngày càng lớn. Rà `finish`, `crafts`, counter sản lượng dài hạn và khóa timer ghép `tick × 2²¹ + id`. [defs.ts](lib/world/factory/defs.ts:103) · [sim.ts](lib/world/factory/sim.ts:78) · [ECMAScript, Numbers and Dates](https://tc39.es/ecma262/multipage/numbers-and-dates.html)
- JS `number` có quy tắc IEEE, song nhiều hàm `Math` là *implementation-approximated*. Float có thể tất định nếu đặc tả phép toán, làm tròn, thứ tự reduction và phạm vi runtime. Với state authoritative, tránh phụ thuộc vào `Math.sin/cos` hoặc các hàm tương tự, `NaN` payload, `-0`, native fast-math/FMA ngoài luật, hoặc relaxed SIMD có kết quả được phép khác nhau. Wasm quy định cả canonical NaN và arithmetic NaN. Do đó hash bit float phát sinh từ phép tính có thể lệch trong các trường hợp spec cho phép. Dùng số thực tự do ở geometry và nội suy. Với solver STEM dùng float, pin thuật toán, công bố tolerance và phân biệt kết quả khoa học với hash điểm cạnh tranh. [ECMAScript](https://tc39.es/ecma262/multipage/numbers-and-dates.html) · [WebAssembly numerics](https://webassembly.github.io/spec/core/exec/numerics.html) · [Gaffer, Floating Point Determinism](https://github.com/mas-bandwidth/gafferongames/blob/main/content/post/floating_point_determinism.md)
- Khóa thứ tự duyệt và mọi tie-break có ảnh hưởng, gồm priority queue, lựa chọn đường đi, thứ tự tập hợp event và round-robin. RNG có thuật toán và test vector, seed theo subsystem/entity hoặc counter. Kết quả job và timer đi qua commit có order chuẩn. Số thread, timing I/O và tốc độ Worker chỉ thay thời điểm kết quả sẵn sàng. Kịch bản phải quy định cùng một tập hiệu ứng có quyền trở thành input replay.

### Làm kernel TS hôm nay để sau này port được

Tách `WorldState` và hàm chuyển trạng thái xác định khỏi `SimHost`. Hàm có thể mutate buffer được sở hữu, với input duy nhất là state, lệnh canonical và số tick. API nhỏ nên gồm `applyCommands`, `step`, `encodeSnapshot`, `restoreSnapshot`, `canonicalDigest`, `observe`. Tách adapter encode projection khỏi state ngày càng lớn. Dùng ABI little-endian có magic, version, fixed-width fields, bảng offset và giới hạn kích thước. `snapshot()` mới chỉ chụp ở tick barrier. Các khâu rebuild có hiệu ứng gameplay được thực thi rõ ràng trước checkpoint. Đưa version parser, snapshot schema và luật mô phỏng vào test.

Khi thử Wasm, để Rust sở hữu linear memory của hot table. JS tạo `TypedArray` view trên memory khi cần và tạo lại view sau `memory.grow` theo contract. Với memory thường, view cũ có thể detached. Với shared memory, view cũ giữ phạm vi cũ. Kiểm glue vì nhiều kiểu slice hoặc vector sang biên có copy. Dùng `ptr/len` hoặc một descriptor offset rõ lifetime cho batch, reserve dung lượng và tách staging buffer dành cho postMessage/GPU. `wasm-bindgen` lo glue, `wasm-opt` tối ưu artifact nếu benchmark có lợi. Nhánh SIMD phải feature-detect và có scalar. Threads qua Rayon là một artifact riêng có SAB và isolation. [wasm-bindgen slices](https://wasm-bindgen.github.io/wasm-bindgen/reference/attributes/on-js-imports/slice.html) · [WebAssembly.Memory.grow](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Memory/grow) · [wasm-bindgen-rayon](https://github.com/GoogleChromeLabs/wasm-bindgen-rayon)

Trong Next, lazy-load Wasm từ Worker đã chọn sau feature detection. Phục vụ artifact content-hashed với `application/wasm`, kiểm build standalone copy đúng asset, MIME qua CDN, đường import Worker, và CSP nếu có. CI pin Node, browser, Rust toolchain và codec build. Chạy fixtures trên Node Linux x86‑64 và ARM64, Chromium, Firefox, WebKit, và Android thật ở đợt release. Khi có Rust, thêm native, Wasm scalar và SIMD cùng canonical bytes. Jobs song song chạy lại với nhiều kích cỡ pool và thứ tự hoàn thành để phát hiện race logic.

### Cổng chuyển ngôn ngữ

1. **Đo sau tối ưu §4 và §6.** Dùng fixture 100k gồm hỗn hợp máy và 280k món; megabase gồm 2 triệu món, 2.000 unit; một scene băng nén ngủ; một scene nhiều splitter và cổng thức; một scene mass edit/rebuild. Chạy cold start, làm nóng, 10.000 tick steady, rồi soak 20 phút/thiết bị. Ghi p50/p95/p99 của tick, edit, encode, hash, snapshot restore, số byte qua biên, RAM, thermal và input-to-visible.
2. **Mở prototype khi** iGPU 100k có `step()` p95 **>8 ms**, Android nếu chạy replica thử nghiệm **>15 ms**, hoặc authority megabase có p95 **>20 ms**/p99 **>35 ms** sau tối ưu. Profile phải chỉ ra một hệ chiếm **≥30%** chi phí đường nóng. Nếu export hoặc edit vẫn thống trị, sửa đường xuất hoặc graph trước.
3. **Chấp nhận port một hệ** khi cùng output và golden hash, hot system nhanh **≥1,7×**, và p95 end-to-end của đường bị nghẽn giảm **≥15%**, tính cả glue. Ví dụ hệ chiếm 30% tick, nhanh 2× chỉ giảm khoảng 15% tổng CPU tick trước interop. Port toàn kernel chỉ khi nhiều hệ cùng hưởng lợi, native mang lại **≥30% phòng đạt SLO** hoặc đưa megabase từ trượt sang đạt deadline một cách ổn định, và client vẫn đạt cold-load/memory gate.
4. **Golden suite** lưu manifest, seed, log, snapshot lúc đang hoạt động, digest từng mốc và các invariant bảo toàn hàng, công bằng merge, tồn kho và số dư. So mỗi tick cho ca nhỏ. So theo checkpoint cho ca dài, tự truy ngược tick lệch đầu tiên và in diff trường. Có test cold-restored, `sleep/noSleep`, `incremental/full`, overflow, reordering job và replay từ phiên bản cũ. [factorySim.test.ts](tests/world/factorySim.test.ts:307)

## 6. Hiển thị quy mô lớn

**Đưa `FactoryRender` vào đường cảnh chạy thật, rồi giới hạn export ở đầu Worker.** `FactoryRender` hiện có thể bỏ món ngoài chunk khi render, nhưng `SimHost` đã xuất từng món trước đó. Thêm `viewSubscription(cameraSeq, nearChunks, midChunks, selectedIds, maxItems)` ở Worker. Cấu trúc frame phải có `tick0/tick1`, `layoutRev`, `cameraSeq`; `layoutDelta` có revision nền, gồm dirty chunks và range changed. `stats` cập nhật khoảng 2–4 Hz cho vật đang xem hoặc summary. Các frame thay thế có thể bỏ khi main thread chậm, còn bố cục và biên nhận lệnh có semantics riêng. Ví dụ 1.000 món gần × 16 B × 20 Hz = **320 KB/s** dữ liệu nội bộ, chừa phần còn lại trong mục tiêu **0,5 MiB/s** cho máy và metadata. Mục tiêu laptop **≤1 MiB/s**. Giữ 2–3 buffer tái dùng theo lớp. [FactoryScene.tsx](components/world/factory/FactoryScene.tsx:86) · [factoryRender.ts](components/world/factory/factoryRender.ts:270) · [host.ts](lib/world/factory/host.ts:215)

| Khoảng nhìn | Trình bày |
|---|---|
| **Gần** | Geometry đủ cổng, hướng, bộ phận chuyển động, item riêng và animation unit có ý nghĩa. Culling theo AABB chunk, ưu tiên tuyến hoặc unit được chọn trong giới hạn budget. Picking qua lưới/cổng và ID, có spatial buckets cho unit. |
| **Trung** | Belt strip gộp, máy LOD thấp, item thành điểm hoặc mẫu có seed. Dùng unit VAT hoặc bone texture đã bake khi có nhiều unit cùng rig. Một số clip dùng `clipId`, phase, heading và state trên instance. |
| **Xa** | Impostor theo cụm hoặc bản đồ mật độ, hướng luồng, cảnh báo thiếu điện, icon cảng và đội hình unit. Texture atlas có ngân sách và cập nhật theo `layoutRev`. Các bộ đếm chính xác đến từ query authority khi người học chọn một vùng. |

Giữ batch theo họ geometry/material với danh sách chunks nhìn thấy. Nếu mỗi chunk có một lô cho mỗi họ, draw call tăng theo cả hai chiều. Có thể giữ phong cách compaction của `FactoryRender`, chỉ copy range đổi và phân lô có giới hạn để giữ locality. Dùng trường per-instance cho phase, hướng và trạng thái máy. Cuộn UV băng theo tick-time. Mipmap, DPR thích ứng và giới hạn bóng/outline theo khu vực giúp giảm fill rate. Với 2.000 unit, dùng `SkinnedMesh` độc lập cho ít unit rất gần, GPU instanced skeletal cho nhóm cần blend nhiều, VAT cho quân cùng clip, và sprite/impostor ở xa. Một VAT vị trí RGBA16F cho 1.000 vertex × 60 frame là khoảng **480 KB/clip**, trước normal texture và padding. Rig 32 xương × 48 B × 60 frame khoảng **92 KB/clip** trước overhead, với chi phí skin ở vertex shader. Chọn theo benchmark asset và số instance thấy thực tế. [R3F performance pitfalls](https://r3f.docs.pmnd.rs/advanced/pitfalls) · [three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) · [SideFX Vertex Animation Textures](https://www.sidefx.com/docs/houdini/nodes/out/labs--vertex_animation_textures-3.0.html)

### WebGL2 và WebGPU trên three.js r187

**WebGL2 là đường chạy bắt buộc cho lớp.** Bản mã hiện dùng `Canvas` với thiết lập GL và có `ShaderMaterial` GLSL cho cảnh factory. Kiểm tương đương hình ảnh và hiệu ứng trước khi đưa bộ renderer khác vào toàn world. Với thử nghiệm WebGPU, khởi tạo `WebGPURenderer` bất đồng bộ qua R3F, chuyển các material cần thiết sang node material/TSL, và feature-detect backend thực tế. Đường WebGL fallback của `WebGPURenderer` không cung cấp cùng khả năng storage buffer, compute và indirect của backend WebGPU. [WorldClient.tsx](components/world/WorldClient.tsx:451) · [FactoryScene.tsx](components/world/factory/FactoryScene.tsx:111) · [R3F Canvas](https://r3f.docs.pmnd.rs/api/canvas) · [three.js WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer) · [TSL](https://threejs.org/docs/pages/TSL.html)

Prototype WebGPU nên bắt đầu ở lô item và unit opaque. Sau khi CPU bỏ chunk xa, upload descriptor gọn của chunk và instance ứng viên. Compute frustum/LOD ghi danh sách chỉ số visible và số lượng cho từng bucket. Dùng indirect draw với storage buffer và tránh readback đồng bộ. Animation, nội suy item theo tuyến và instance transforms có thể chạy ở GPU. Culling opaque không cần thứ tự append ổn định theo frame. Transparency, pick và HUD có đường riêng. r187 có các drawing pipeline mới gồm meshlet và visibility buffer, thích hợp đánh giá sau khi baseline instancing + compute đã đo. `MeshletDrawingPipeline` không tự làm cho projection qua Worker hay upload state trở nên rẻ hơn. [three.js r187 release](https://github.com/mrdoob/three.js/releases/tag/r187) · [IndirectStorageBufferAttribute](https://threejs.org/docs/pages/IndirectStorageBufferAttribute.html)

| Cảnh nghiệm thu | Điện thoại 3 GB | Iris Xe |
|---|---:|---:|
| Frame p95 | ≤33,3 ms | ≤22,2 ms, preset 60 FPS ≤16,7 ms |
| Factory CPU main-thread p95 | ≤6 ms | ≤4 ms |
| Tổng draw calls kể cả phụ cảnh | ≤80 | ≤150 |
| Tam giác mục tiêu ở góc nhìn nặng | ≤120k | ≤350k |
| Món chi tiết có thể thấy, điểm khởi đầu | ≤1.000 | ≤3.000 |
| GPU time p95, ngân sách thử | ≤20 ms | ≤13 ms ở preset 45 FPS |
| DPR điểm khởi đầu | 0,8–1,25 | 1–1,5 |

Chạy A/B ba đường **renderer hiện tại**, **WebGL2 có AOI + chunk renderer nối thật**, **WebGPU/TSL có compute**. Dùng cùng camera path, pixel count, vật liệu, đèn và mục tiêu đọc được. Đo CPU frame, GPU pass time, GPU buffer upload, bộ nhớ, shader warmup, lỗi adapter/device lost và fallback. WebGL2 dùng `EXT_disjoint_timer_query_webgl2` nếu có, bỏ mẫu disjoint. WebGPU kiểm timestamp query nếu adapter hỗ trợ. Số 10,8 ms hiện có là mốc GPU WebGL trên một cảnh lịch sử. Chưa có phép A/B r187 của dự án. Bật WebGPU theo thiết bị nếu cải thiện **≥20% frame p95** ở góc nhìn nặng hoặc tăng **≥1,5×** số instance thấy được với cùng frame budget, và vẫn đạt kiểm thử hiệu ứng, cold load và device loss. [WebGL timer query](https://developer.mozilla.org/en-US/docs/Web/API/EXT_disjoint_timer_query) · [WebGPU timestamp query](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/createQuerySet)

## 7. Save, blueprint và API nghiên cứu

### Định dạng lưu

**Snapshot nhị phân theo chunk, journal theo thứ tự authority, manifest chốt tại một tick.** Header có `magic, schemaVersion, rulesetHash, engineBuild, generatorVersion, seed, endian, checkpointTick, committedSeq`, bảng section/chunk, độ dài sau giải nén và digest. Section ghi trạng thái chuẩn hóa: entity registry và generation, địa hình thay đổi, cột máy, tuyến và vòng gap, unit, scheduler state có ý nghĩa, số liệu có quyền, RNG, giao dịch và hàng đang vận chuyển. Có section global cho ruleset và đối tượng qua biên. Tái dựng cache dẫn xuất rồi kiểm digest khi mở.

Dùng Zstd theo block cho server và lưu lớn, với mức nén thấp để hạn chế CPU, pin codec và dictionary version nếu dùng. Hỗ trợ codec đơn giản cho client nhỏ nếu số liệu cold-load cho thấy Zstd decoder quá tốn. Digest tính trên byte canonical chưa nén để kết quả độc lập compressor. Quy định giới hạn section, số record, tỷ lệ sau giải nén và tổng RAM decode trước khi cấp phát. Journal lưu tick deltas, thứ tự, actor nội bộ và lệnh hiệu lực. Ở **5 lệnh/s × 32 B**, riêng payload khoảng **13,8 MB/ngày** nếu chạy liên tục. **80 lệnh/s × 24 B** là khoảng **166 MB/ngày**, trước header, receipt và index. Lịch checkpoint và lưu trữ replay cần phân biệt journal nóng, replay đã xuất và dữ liệu nghiên cứu. [RFC 8878, Zstandard](https://www.rfc-editor.org/rfc/rfc8878.html)

| Thành phần thế giới 2048² với 100k công trình và 2 triệu món | Giả định | Dung lượng chưa nén |
|---|---:|---:|
| Địa hình | Seed cộng patch, hoặc một lớp 1 B/ô | Gần 0 đến **4,19 MB**, tùy thay đổi |
| Công trình | 32–48 B/record | **3,2–4,8 MB** |
| Vật phẩm băng | 4–8 B/món trong page packed theo gap và loại | **8–16 MB** |
| Tuyến và unit | 10k tuyến × 32 B, 2k unit × 64–96 B | Khoảng **0,45–0,51 MB** |
| Kho, topology phụ, quyền, AI, thị trường, event | Dự trù | **2–8 MB** |
| **Snapshot** | Tùy mật độ và cấu trúc | **Khoảng 14–34 MB thô**. Dự trù **6–24 MB nén** cho sizing ban đầu, cần benchmark bằng save thật. |

Số trên chưa cộng các cấu trúc slot thưa trong RAM, history, bản sao nén trong lúc checkpoint và asset 3D. Nếu fixture có 500k ô băng ngoài 100k công trình, đo chi phí riêng của layout băng và dùng mã hóa span/chunk cho phần này. Dạng khởi tạo 192 KiB là projection spawn, lưu trữ và quyền truy cập của nó khác full save.

### Migration và blueprint

- Tách `schemaVersion` khỏi `rulesetVersion`. Migration schema đọc save cũ, chuyển sang file/manifest mới và kiểm số lượng, tham chiếu, invariant. Khi đổi luật, giữ replay lịch sử ở engine cũ. Cho người dùng mở bản save cũ như một nhánh đã migrate sang luật mới nếu có thay đổi hành vi. Migration có fixtures, giữ nguồn trước khi commit và dùng schema mới sau khi phục hồi thử thành công. Nhập `Snapshot.v1` từ JSON theo importer có giới hạn. Sao trong `world.factory.v1` nhập thành tiến độ địa phương.
- Solo dùng **IndexedDB** cho manifest, snapshot, journal và blueprint. Publish con trỏ `head` cùng giao dịch với tham chiếu snapshot hợp lệ, giữ một bản trước. Khi browser thu hồi quota hoặc ghi lỗi, ưu tiên giữ snapshot cũ và cho xuất file. Trình duyệt có chính sách quota và eviction khác nhau. [factoryState.ts](components/world/factory/factoryState.ts:87) · [MDN, Storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)
- Blueprint giữ layout và cấu hình. Bắt đầu từ đề xuất `MN1.<base64url(raw-deflate(payload))>` của Phase 1. Payload little-endian có schema, `rulesetCompat`, kích thước, tọa độ delta theo `(y,x,layer)`, `kind`, `dir`, tham số recipe/filter, link nội bộ và cổng công bố. Gắn CRC để phát hiện lỗi nhập, digest canonical cho identity. Không cần đưa tồn kho, RNG, chủ sở hữu hoặc công việc đang chạy vào blueprint. Giới hạn ban đầu **10.000 record**, **512 KiB chuỗi**, **2 MiB sau giải nén**. Kiểm rotate/flip theo loại thiết bị. Preview mô tả từng xung đột. Authority dùng lệnh `PlaceBlueprint` nguyên tử đã kiểm revision, quyền, tài nguyên và footprint. `batch` hiện có thể áp một phần khi một lệnh con lỗi, nên cần thao tác riêng có semantics giao dịch. [RESEARCH_PHASE1_CODEX.md](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:550) · [sim.ts](lib/world/factory/sim.ts:322) · [Factorio FFF #392, blueprint parameters](https://www.factorio.com/blog/post/fff-392)

### Runner, chấm và thi bot

```ts
reset(manifest: ScenarioManifest): ResetResult
observe(request: ObservationRequest): Observation
apply(actions: BotActionBatch): ApplyResult
step(ticks: number): StepResult
checkpoint(): SnapshotRef
```

- **Runner Node là bản phát hành đầu tiên.** CLI nhận manifest và log, chạy theo tick không phụ thuộc thời gian thật, trả summary, digest và trace có giới hạn. Cung cấp JSONL cho notebook/bot ban đầu, CSV có đơn vị cho lớp học và Parquet cho telemetry lô lớn. Khi có Rust, cùng ABI và output fixtures cho runner native. Tách cost budget của `observe`, `apply` và `step`, để bot không dùng query không giới hạn như một kênh lấy thêm tài nguyên mô phỏng.
- **Chấm lớp học:** server dựng từ `scenarioId`, revision, variant và seed do server cấp, áp danh sách lệnh đã kiểm, rồi chạy cửa sổ `Measurer` theo số tick cố định. Lưu rubric version, `submissionId`, log digest, kết quả và các chỉ số có thể giải thích được như thông lượng, mức bận, diện tích, năng lượng và số thao tác. Bài dự đoán và phần giải thích giữ dữ liệu riêng theo rubric. Một lần submit chỉ phát điểm/phần thưởng một lần.
- **Thi bot:** chạy bot trong tiến trình hoặc sandbox cách ly, giao tiếp qua API của runner. Hạn CPU, RAM, số observation, kích thước message, số action và thời gian. Phòng thi khóa network và filesystem của bot theo cấu hình sandbox. Observation có scope được công bố. Seed xếp hạng kín trong vòng thi, gói tái lập ghi `engineBuild`, ruleset, scenario digest, bot artifact digest, seed hoặc commitment, action log, simulator tick count, instrumentation và điểm. Dùng ngân sách work units hoặc nhịp cố định để giảm phụ thuộc vào máy chạy. Dùng queue nghiên cứu/bot tách tài nguyên khỏi giờ học. [Blizzard SC2 protocol](https://github.com/Blizzard/s2client-proto/blob/master/docs/protocol.md) · [Screeps engine](https://github.com/screeps/engine) · [Factorio Learning Environment](https://papers.neurips.cc/paper_files/paper/2025/hash/75f3a62e55187bc3e5e5961fa2a46bcf-Abstract-Datasets_and_Benchmarks_Track.html)

## 8. Lộ trình và cổng nghiệm thu

| Pha | Mốc bàn giao | Benchmark, rủi ro và điều kiện qua pha |
|---|---|---|
| **0. Đo đúng đường đang chạy** | Vạch thời gian riêng cho `step`, topology, frame export, transfer, render CPU/GPU và thao tác. Nối `FactoryRender` vào scene thật. Tạo fixture 2048² có mật độ cũ và fixture 100k. Canonical serializer, hash mới và bộ golden ban đầu. | Reproduce ảnh/điều khiển của ba bài hiện có. Chạy Android 3 GB và Iris Xe, 20 phút. Reproduce hash `locked` và kiểm hash mới. Phân biệt test lớp renderer với đo GPU qua entry point. |
| **1. Authoritative co-op 2–6 và chấm bài** | Gateway factory, room kernel TS, phiên bản lệnh, projected baseline/delta, SQLite WAL, reconnect, IndexedDB, blueprint cá nhân và chấm server. | Hai người sửa cùng ô, retry trước/sau durable ACK, crash giữa checkpoint, owner cũ tìm cách commit bằng epoch cũ, import nguyên tử, replay từ checkpoint. Regression chat, party, grapple, face, yank, voxel, Vault và boss qua giao thức cũ. |
| **2. 2048², 100k và 40 người** | Directory chunk, topology incremental, frame theo AOI, ngân sách projection theo tier mạng, công cụ teacher/observer. Có luồng vào bài ngay sau spawn baseline. | Giữ parity giữa rebuild đầy đủ và incremental, `sleep/noSleep`, và snapshot ở tick có chuyển hàng. Mốc rebuild p95 **≤8 ms laptop** với nét 16 ô. Chạy bốn lớp đồng thời, 40 người vào chung, mất mạng và pan ra nhiều AOI. Đo egress box, commit p99, idle và memory eviction. Qua pha khi điện thoại thật đạt 30 FPS và profile Wi-Fi/3G đạt SLO §1. |
| **3. Megabase, AI và liên đảo** | 100k+ công trình, hạ tầng 2 triệu món, 2k+ unit, planner theo quota, disasters, ledger thị trường, vận chuyển liên đảo. Mở replica nguyên đảo desktop khi giao thức đã ổn. | Lưới tải: một mạng lớn, nhiều mạng nhỏ, toàn tuyến dồn, toàn tuyến thức, cắt điện đồng loạt, 2.000 unit đổi mục tiêu, hai đảo cùng giao hàng và crash ngay khi handoff. Kiểm bảo toàn tiền/hàng, một owner, exact replay/restore và p99 tick. Nếu profile trượt, dùng prototype Rust và job system theo các ngưỡng §5. |
| **4. Nghiên cứu, bot và mở rộng hạ tầng** | Runner công bố ABI, replay lịch sử, seed kín, leaderboard tái kiểm, policy cho sandbox bot, xuất dữ liệu. Thử cloud overflow theo phòng và WebGPU theo tập thiết bị đã đo. | Tái tạo kết quả ở máy thứ hai từ gói đã xuất, đối chiếu JS/Wasm/native nếu có, chạy bot xấu về tài nguyên trong quota, restore từ backup ngoài box, và chạy benchmark vùng phục vụ từ trường thật. Chỉ mở capacity mới khi đạt SLO và đo được chi phí/phòng. |

**Mốc kiến trúc cần chốt trước khi mở rộng nội dung là một phòng TypeScript authoritative có thể khôi phục từ log, vào giữa chừng bằng projection và chạy được trên điện thoại 3 GB.** Khi bản đồ tăng, ngân sách client đi theo vùng đang xem, ngân sách máy chủ đi theo lượng công việc đang hoạt động, và kết quả học tập vẫn tái lập được từ cùng seed, luật và nhật ký.