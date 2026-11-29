# Từ cách Endfield dựng hình đến mỹ thuật Quần đảo Mạch Nguồn

Bến Bình Lưu sẽ tiến gần chất lượng hình ảnh của *Arknights: Endfield* nhất bằng ba thay đổi có thể nhìn thấy ngay trong cùng một khung hình: **đưa bộ máy Blender vào cảnh thật, tạo tiếp xúc rõ giữa máy và mặt đất, và làm cho tuyến hàng được chọn nổi lên khỏi phần còn lại của xưởng**. Sau đó mới đáng chi ngân sách cho shadow map, AO màn hình và bloom. Điểm đáng học ở Endfield là cùng một công trình có thể đọc như một phần của cảnh quan khi đi ngang qua, rồi đọc như một sơ đồ sản xuất khi mở chế độ xây.

Bản thiết kế giữ hướng mỹ thuật đã chọn cho hai đảo: Bến Bình Lưu dùng gốm kem, thép sơn xanh ngọc, gỗ ngâm nước và địa hình cảng thấp. Eo Bậc Đá dùng các tầng basalt, cột sứ sáng và dòng nước sâu. Tất cả hình khối, ký hiệu, tên và UI đề xuất thuộc Quần đảo Mạch Nguồn. Tôi đã đọc mã, đặc tả, ảnh `desk-*` và `p1-render-*`, ảnh model 30 m, cùng mã shader của three r187 đã cài. Công việc ở chế độ chỉ đọc. Các ước lượng GPU bên dưới chưa được đo trên bản dựng mới, và số liệu điện thoại có sẵn là giả lập trên Iris Xe. [PLAN.md](docs/ai-reviews/factory-map/PLAN.md:108) · [Đặc tả mỹ thuật Phase 1](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:401)

## 1. Endfield tổ chức hình ảnh như thế nào

### AIC và chế độ xây

| Khía cạnh | Quan sát được trong tư liệu | Suy luận và cách áp dụng |
|---|---|---|
| Bố cục | Ở góc đi bộ hoặc nhìn từ cao, xưởng có ranh giới dễ thấy, các cụm máy tách bởi lối trống, đường băng nối những cụm đó. Cây, đá, vách và kiến trúc lớn nằm quanh khu sản xuất, tạo bối cảnh cho mặt bằng. [AIC Factory Intro](https://endfield.gryphline.com/en-us) · [Khung gameplay Beta Test II](https://shop.ldrescdn.com/rms/ld-space/process/img/5135b2e933b245ebbac8317e7733dffe1762513591.png?x-oss-process=image%2Fformat%2Cwebp) | Khoảng trống có nhiệm vụ thị giác. Dùng khoảng ngắt giữa các cụm, sân nhận hàng và mép kè để người chơi tìm phương hướng trước khi đọc từng ô. |
| Camera | Góc khám phá giữ chiều cao và khối tích của máy. `Top View` làm các tuyến và khoảng cách trên mặt bằng dễ so sánh. Nhà phát triển cũng mô tả tối ưu chế độ này trên thiết bị di động. [Ảnh tutorial Top View](https://endfieldtools.dev/assets/images/handbook/tutorials/wiki_pic_fac_caps_1.webp) · [DEV Comm bản phát hành](https://endfield.gryphline.com/en-us/news/4499) | Bến Bình Lưu cần hai cách đọc của cùng một bố cục. Góc 56° cho thấy mặt trước và mái, góc gần 85° phục vụ chọn cổng và rà tuyến. Giữ ô đang thao tác làm tâm khi đổi góc. |
| Sáng tối và bảng màu | Trong các ảnh AIC, nền đất và cây tạo mảng lớn dịu. Bệ, khe và mặt vận chuyển tối hơn tấm vỏ sáng. Tuyến logistics cam/vàng hiện rõ ở một số chế độ xây. Các khối công tác và chân máy tạo nhịp sáng tối dễ đọc từ trên. [Ảnh AIC trên trang chính thức](https://web-static.hg-cdn.com/endfield/official-v4/_next/static/media/01.aae95e75.png) · [Ảnh mặt bằng do người chơi chụp](https://endfieldtools.dev/community-factories/blueprints/canned-citrome-c/) | Cảm giác kỹ thuật đến từ trật tự sáng tối trước khi đến từ số lượng màu. Cho máy có bệ tối, panel sáng và một điểm nhận diện màu. Dành màu có độ bão hòa cao nhất cho tín hiệu đang cần đọc. |
| Vật liệu | Vỏ sơn có vùng sáng rộng. Mép, ray, khe và các bộ phận lộ ra có tương phản cục bộ mạnh hơn. Đá và thảm thực vật biến thiên trên mảng rộng hơn các chi tiết công nghiệp. [AIC Factory Intro](https://endfield.gryphline.com/en-us) · [Gameplay Demo 02](https://www.youtube.com/watch?v=JcsOm6WSBDA) | Dùng các phản ứng sáng khác nhau cho sơn, gốm, kim loại trần và cao su. Sự khác nhau về bề rộng và cường độ highlight có giá trị hơn thêm một lớp nhiễu lên toàn bộ asset. Nhìn ảnh chỉ đủ để mô tả phản ứng thấy được trên màn hình. |
| Key, fill, rim và khí quyển | Trong các khung trời sáng, bóng đổ nhất quán với một hướng nắng, mặt khuất còn màu và chi tiết, và địa hình xa có độ tương phản thấp hơn tiền cảnh. Một số cạnh máy sáng lên theo hướng nhìn. [Trang media chính thức](https://endfield.gryphline.com/en-us/video) · [Trailer phát hành](https://www.youtube.com/watch?v=oJ00ggFb8A0) | Một key có hướng rõ và fill bán cầu thấp là điểm xuất phát tốt. Cạnh sáng có thể đến từ bevel, specular hoặc ánh nền phía sau. Dùng chung hướng mặt trời cho sky, bóng, sương và nước. Mẫu hình ảnh công khai chưa đủ để xác định rig đèn hay cách triển khai chu kỳ ngày đêm của AIC. |
| Máy, băng và món hàng | Từ xa, có thể lần theo **tuyến liên tục**, chỗ đổi hướng và các cụm máy. Khi xây, tutorial dùng mũi tên dễ thấy tại cổng vào/ra, rồi dùng bảng logistics để đọc thông tin cụ thể. Ảnh gần cho thấy món tách khỏi ray và mặt băng. [Logistics Arrows](https://endfieldtools.dev/assets/images/handbook/tutorials/guide_pic_belt_e1m6_limit_3.webp) · [Tutorial băng tải](https://endfieldtools.dev/guides/tutorials/factory/#transport-belt) | Thứ tự cần bảo toàn qua LOD là tuyến → nút giao → loại máy → món riêng lẻ. Khi món nhỏ dưới một pixel, giữ hướng và dấu loại hàng ở các nút có ý nghĩa. |
| UI | Ảnh top view đặt công cụ cạnh dưới và hai bên, thông tin đối tượng hiện khi thao tác. Tutorial có hiển thị riêng cho lỗi logistics. DEV Comm xác nhận cải thiện phản hồi băng/ống có nối đúng cơ sở hay chưa. [Ảnh trạng thái lỗi băng](https://endfieldtools.dev/assets/images/handbook/tutorials/guide_pic_belt_e1m6_limit_5.webp) · [DEV Comm bản phát hành](https://endfield.gryphline.com/en-us/news/4499) | Chừa vùng giữa cho tuyến đang đọc. Cổng cần dấu hình học tại chỗ. Số liệu chính xác và giải thích cần đủ tương phản trong HUD. Ảnh UI chưa cho biết game dùng canvas, stencil hay thứ tự composite cụ thể cho từng chỉ báo AIC. |
| Chuyển động và VFX | Khung gameplay cho thấy vận chuyển, cơ cấu hoạt động và trạng thái kết nối là những lớp tín hiệu khác nhau. Hypergryph xác nhận đã chuyển tính toán animation factory lên GPU và dùng GPU instancing cho vật lặp. [Official Release Special Program, mục AIC](https://www.youtube.com/watch?v=dz2g_D52NR0&t=3762s) · [Phỏng vấn trực tiếp ba nhà phát triển trên GCORES](https://www.gcores.com/articles/207170) | Cho phần công tác chuyển động đúng nhịp lấy, xử lý, nhả. Giữ vỏ ổn định để bảo toàn silhouette và tạo cảm giác khối lượng. Chưa có dữ liệu công khai đủ để gán thông số emitter, timing riêng của từng máy hay kỹ thuật cụ thể cho mọi hiệu ứng AIC. |

### Cảnh khám phá Talos-II

- **Valley IV đọc theo chiều sâu.** Đường đi, lòng sông và kiến trúc công nghiệp dẫn mắt trong trung cảnh. Vách núi lớn và bầu trời tạo đường chân trời dễ định hướng. Các mặt dốc và khối xa có ít chi tiết tương phản hơn bề mặt sát camera. Ở góc thấp, mối quan hệ giữa khu sản xuất và địa hình lớn tạo ra cảm giác quy mô mà ảnh mặt bằng riêng lẻ khó truyền đạt. [Gameplay Demo 02, Technical Test](https://www.youtube.com/watch?v=JcsOm6WSBDA) · [Talos-II: Report 01](https://www.youtube.com/watch?v=mRKCK_LjPH8)
- **Wuling tổ chức cảnh bằng lớp địa hình và nước.** Bờ nước, tầng đá, đường đi và tán cây tạo các lớp chồng dễ phân biệt. Trong cảnh hồ, bờ gần có tương phản cao, các đảo đá và công trình phía xa nhạt dần, thác giữ một số điểm sáng theo chiều dọc. DEV Comm còn cho biết fluid là một đặc trưng gameplay của Wuling, gồm cơ sở sản xuất và cơ chế khám phá theo vùng. Đây là ví dụ về việc cho địa hình, hệ sản xuất và bảng màu cùng kể một câu chuyện. [Khung gameplay hồ Wuling](https://note.com/osama/n/n0372a67c5b92) · [Beta Test II PV](https://www.youtube.com/watch?v=1XpQz8k1NwE) · [DEV Comm về Wuling và fluid](https://endfield.gryphline.com/en-us/news/1340)
- **Nhân vật và môi trường chia sẻ điều kiện sáng, mỗi loại có cách tạo hình riêng.** Người phát triển mô tả mục tiêu kết hợp nhân vật cel-shaded với môi trường thiên về hiện thực, đồng thời giữ chất liệu trang phục và vũ khí có cảm giác vật lý. Trong mẫu rừng tre, shader nhân vật nhận ánh môi trường theo vị trí/hướng và nhận sương của cảnh. Với game mình, nguyên tắc tương đương là máy, avatar, đá và cây cùng chịu một hướng sáng và khoảng cách khí quyển, trong khi cách phân mảng sáng và độ sắc của highlight được chỉnh theo nhiệm vụ của từng asset. [Phỏng vấn Light Zhong và Yifeng Huang](https://www.gamespress.com/en-US/Arknights-Endfield-Reimagined-An-In-depth-Interview-with-Light-Zhong-a) · [Phân tích khung hình rừng tre](https://butteruni.github.io/2026/09/27/endfield-rendering-analysis/)

Tôi dùng trailer và ảnh công khai để đọc hình ảnh, tutorial để kiểm tra ý nghĩa của tín hiệu thao tác, và phân tích GPU để nhận diện pass. Những khung hình Technical Test, Beta II và bản phát hành thuộc các mốc phát triển khác nhau. Việc phân tích chuyển động ở đây dựa trên tư liệu công khai và lời nhà phát triển, chưa có kiểm tra từng frame video cho một chu kỳ máy AIC hoàn chỉnh. Nhà thiết kế màn chơi cũng mô tả game theo các khu khám phá được dàn dựng có chủ đích, nên phần tham chiếu cảnh quan tập trung vào cách tổ chức từng khu và hướng nhìn. [Phỏng vấn level designer trên Famitsu](https://www.famitsu.com/article/202512/58340) · [Giới thiệu gameplay của GRYPHLINE trên PlayStation Blog](https://blog.playstation.com/2026/01/16/arknights-endfield-hits-ps5-on-january-22-new-action-rpg-gameplay-details-revealed/)

## 2. Pipeline của Endfield theo mức bằng chứng

**Hypergryph xác nhận** đã thay đổi sâu Unity và viết lại render pipeline. Ở Unite Seoul 2026, Honghui Fei trình bày ECS hướng dữ liệu, xử lý visibility cho nhiều view, culling/sorting/batching, render graph C++ và lớp API đồ họa mức thấp. GCORES ghi nhận trực tiếp việc đưa animation của factory lên GPU và dùng instancing. Mức tải mà nhà phát triển nêu cho thành phố Wuling trên mobile, khoảng 1.500–3.000 draw calls, cho thấy dữ liệu hiệu năng native thuộc điều kiện rất khác ngân sách WebGL của mình. [Chương trình Unite Seoul 2026](https://www.unitysquare.co.kr/unityseoul/unityseoul2026/agenda) · [Bản tường thuật bài nói, Inven](https://www.invenglobal.com/articles/24006/the-know-how-behind-arknights-endfield-seamlessly-implementing-fields-and-factories-with-unity) · [Phỏng vấn kỹ thuật trực tiếp, GCORES](https://www.gcores.com/articles/207170)

### Hai mẫu Vulkan công khai

| Hệ thống | Bằng chứng trong mẫu | Mức có thể kết luận |
|---|---|---|
| Hình học và lighting | Mẫu rừng tre có early depth, đầu ra dữ liệu bề mặt gồm màu, normal mã hóa, tham số, motion và phân loại. Sau decal và chuẩn bị dữ liệu phụ là lighting toàn màn hình, rồi một số hình học nhân vật được vẽ lại để bổ sung shading. | Có phần **deferred lighting cho cảnh** và đường shading nhân vật riêng trong mẫu. Chưa xác minh cấu hình pass của AIC hoặc mọi quality tier. [Butteruni, trình tự pass](https://butteruni.github.io/2026/09/27/endfield-rendering-analysis/) |
| NPR nhân vật | Ở nhánh mặt được phân tích, hướng ánh sáng và texture điều khiển hướng shading, ngưỡng vùng và tra gradient. Roughness và highlight cũng có tham số riêng. | Bằng chứng trực tiếp cho shading có điều khiển nghệ thuật. **SDF mặt, dạng anisotropy của tóc, rim và kỹ thuật outline chính xác** vẫn cần shader hoặc capture phù hợp để xác nhận. Một số bài tái tạo dùng SDF, hair mask và hull, phù hợp làm bài thử kỹ thuật. [Capture rừng tre](https://butteruni.github.io/2026/09/27/endfield-rendering-analysis/) · [Bài tái tạo SDF của Merci](https://merci.wiki/2026/10/16/endfield-toon-07/) · [Bản tái tạo Unity URP](https://techartnomad.tistory.com/725?category=1210236) |
| GI và bóng | Capture cho thấy ba lớp dữ liệu không gian đọc theo vị trí và pháp tuyến để khôi phục ánh môi trường bậc thấp. Shadow depth được dùng trong lighting và thể tích. Phỏng vấn mô tả bóng động trên phạm vi rộng trong field. | Có dữ liệu chiếu sáng gián tiếp có hướng và bóng động. Nguồn tạo các volume, tỷ lệ bake/runtime, sự hiện diện của lightmap theo khu, số cascade và chính sách cập nhật cần thêm bằng chứng. [Mẫu rừng tre](https://butteruni.github.io/2026/09/27/endfield-rendering-analysis/) · [Phỏng vấn GCORES](https://www.gcores.com/articles/192321) |
| AO và phản chiếu | AO dò che khuất theo hướng màn hình, dùng lịch sử riêng và lọc bảo toàn mép. Phản chiếu dùng depth hiện tại, HDR từ khung trước và env probe bổ sung. Capture replay có đối chiếu khi gỡ đóng góp phản chiếu ở sàn. | AO kiểu tìm đường chân trời là cách giải thích phù hợp với dữ liệu. Tên triển khai cụ thể và shader nước ở bờ, sông hay thác vẫn chưa được xác minh. [Các mục AO, reflection của Butteruni](https://butteruni.github.io/2026/09/27/endfield-rendering-analysis/) |
| Sky và thể tích | Phân tích mu3657 thấy ba LUT liên tiếp **Transmittance → Multiple Scattering → Sky View**. Mẫu có xấp xỉ multiple scattering theo hai hướng lên/xuống, rồi tổng hợp thêm mây và thiên thể. Phân tích tiếp nối ghi nhận froxel tích lũy in-scattering và transmittance. | Có bằng chứng cho sky scattering và volume fog. Cách tổ chức gần họ kỹ thuật của Hillaire. Trong mẫu rừng tre, một nhánh radial rays chạy nhưng cho đầu ra bằng 0, nên vùng sáng trong sương cần được giải thích bằng dữ liệu thể tích của chính mẫu đó. [Capture khí quyển](https://mu3657.github.io/posts/endfield-atmosphere-rendering-part-1/) · [Hillaire, bài báo gốc](https://doi.org/10.1111/cgf.14050) · [Capture rừng tre](https://butteruni.github.io/2026/09/27/endfield-rendering-analysis/) |
| Foliage | Trong mẫu rừng tre, tán có alpha clip ở đường depth, lượt màu tái sử dụng coverage, và một số biến thể diễn giải normal khác nhau cho hai mặt. Có hình học lá chi tiết và tán ít mặt. | Xác minh được cách giữ hình tán và cách nhận sáng trong mẫu. Phương trình gió, cách cắt theo khoảng cách và đồng bộ với bóng cần capture động chuyên biệt. [Capture foliage](https://butteruni.github.io/2026/09/27/endfield-rendering-analysis/) |
| AA, hậu kỳ và UI | Capture thấy xác thực lịch sử bằng depth, motion và phân loại, rồi blend HDR. Tiếp đến là bloom nhiều tỉ lệ, sharpen, scale màu, vignette, LUT Log dạng strip **1024×32**, mã hóa hiển thị và dither. UI nằm trong vùng công việc ghép cuối. NVIDIA xác nhận DLSS 4 và Multi Frame Generation trên cấu hình hỗ trợ. | Có temporal resolve trong mẫu, và có nhánh DLSS trên phần cứng phù hợp. Tên AA mặc định theo platform, FSR hay upscaler theo từng tier, thuật toán DOF và chi tiết ghép UI AIC vẫn cần kiểm chứng. [Capture hậu kỳ](https://butteruni.github.io/2026/09/27/endfield-rendering-analysis/) · [NVIDIA, thông báo hỗ trợ](https://www.nvidia.com/en-sg/geforce/news/arknights-endfield-dlss-4-multi-frame-generation/) |

Theo thứ tự hữu ích cho việc học, mẫu rừng tre đọc như sau: **shadow/volume/depth → dữ liệu bề mặt → decal và dữ liệu phụ → AO/reflection → lighting cảnh → shading nhân vật/transparency → temporal HDR → bloom → look và hiển thị → UI**. Đây là cách đọc một khung Vulkan. Các ảnh AIC và bài nói về framework đủ để giải thích vì sao cùng engine chịu được nhiều máy động, nhưng chưa đủ để dựng một sơ đồ pass riêng cho AIC. [Phân tích đầy đủ mẫu rừng tre](https://butteruni.github.io/2026/09/27/endfield-rendering-analysis/)

### Đối chứng có thể chuyển thành quyết định kỹ thuật

- **Genshin Impact.** Trong mẫu thành tuyết của Butteruni, bộ phận nhân vật và cảnh dùng các đường shading khác nhau, bóng có đóng góp tĩnh/động, và có tái dựng theo thời gian. Bài học cho mình là dành tài nguyên riêng cho vật có nhiệm vụ đọc riêng, như cổng, tay gắp và avatar. [Capture Genshin Impact](https://butteruni.github.io/2026/09/27/genshin-rendering-analysis/)
- **Zenless Zone Zero.** Mẫu sảnh D3D11 cho thấy baked diffuse ở môi trường, tóc và mắt có shader riêng, nhân vật dùng hull outline, và HDR history dùng motion cùng thông tin nhận dạng. Đây là đối chứng tốt cho hướng **bake nền, giữ hình động và hiệu ứng viền ở đối tượng có giá trị**. [Capture Zenless Zone Zero](https://butteruni.github.io/2026/09/27/zzz-rendering-analysis/)
- **Wuthering Waves.** Kuro mô tả trực tiếp gradient trong base color và mask, ánh sáng nền ổn định theo cảnh, fake volume fog và LUT tùy cảnh. **Guilty Gear Xrd** có bài GDC từ chính đội phát triển về việc dùng hướng normal do artist kiểm soát để giữ mảng sáng. Hai nguồn này đặc biệt sát với việc làm chủ khối diện trên Blender và giữ màu theo từng đảo. [Phỏng vấn Kuro trên Unreal Engine](https://www.unrealengine.com/developer-interviews/exploring-the-post-apocalyptic-charm-of-asg-open-worlds-in-wuthering-waves) · [Arc System Works, GDC](https://www.arcsystemworks.com/guilty-gear-xrds-art-style-the-x-factor-between-2d-and-3d-talk-from-gdc-2015-is-now-available-online/)

## 3. Hai mươi khoảng cách lớn nhất của factory hiện tại

Factory có nền tảng hiệu năng tốt. `FactoryRender` gom các chunk nhìn thấy vào batch theo họ và LOD, dùng hysteresis **11/8 CSS px mỗi ô**, bỏ món rất xa dưới **3 device px mỗi ô**, và duy trì một lô món xa. `FactoryScene` dùng camera phối cảnh FOV 45°, góc chúc khoảng 56°, một directional, một hemisphere và ambient. Đèn factory hiện chưa phát shadow map. `Ink` là Laplacian năm mẫu trên **nghịch đảo view depth**. `SceneAtmos` đã có height fog và grade HDR. `WorldClient` có N8AO half-res, SMAA, bloom, DOF và tone mapping theo cờ chất lượng. [FactoryScene.tsx](components/world/factory/FactoryScene.tsx:74) · [factoryRender.ts](components/world/factory/factoryRender.ts:73) · [factoryGeo.ts](components/world/factory/factoryGeo.ts:156) · [Ink.tsx](components/world/fx/Ink.tsx:31) · [SceneAtmos.tsx](components/world/fx/SceneAtmos.tsx:23) · [WorldClient.tsx](components/world/WorldClient.tsx:515)

Một chi tiết quan trọng khi nối asset: `StudyGlb` chuyển phần đã bake sang `MeshBasicMaterial` và giữ `glow_*` HDR. Đường chuyển GLB sang toon dùng chung nằm ở `glbToon.ts`. Bộ factory GLB đã tồn tại, có `models.json` mô tả pose, anchor, palette và LOD. Nó chưa đi qua đường vẽ factory trong mã đã đọc. Ảnh model 30 m cho thấy hướng silhouette mới, còn ảnh `p1-render-*` thể hiện hình thủ tục đang chạy. [StudyGlb.tsx](components/world/scene/study/StudyGlb.tsx:44) · [glbToon.ts](components/world/fx/glbToon.ts:12) · [models.json](public/world/factory/models.json:1) · [Ảnh model 30 m](docs/ai-reviews/factory-map/shots/p1-models-30m.jpg)

Các số dưới đây là **ước lượng delta GPU ms / draw calls**, tính ở mức khoảng 0,67–0,92 MP trên Iris Xe và 0,50–0,65 MP trên phone. `+0` nghĩa là sửa bên trong draw hoặc pass hiện có. Chi phí dựa vào vùng nhìn thấy, số batch, tier, và các hiệu ứng có thể dùng chung pass. Dùng bảng để quyết định thứ tự đo. Mốc lịch sử Iris Xe của Phase 1 là **9,3 ms / 34 calls** toàn cảnh thử tải, **9,7 ms / 40** ở zoom 0,4 và **15,1 ms / 33** ở ×16 toàn cảnh. `gpuMs` ở probe hiện là median. [Số đo Phase 1](docs/ai-reviews/factory-map/PLAN.md:118) · [PerfProbe.tsx](components/world/fx/PerfProbe.tsx:35)

| Ưu tiên | Khoảng cách trong ảnh hoặc mã hiện tại | Sửa | Iris Xe ms / calls | Phone ms / calls | Lợi ích kỳ vọng |
|---:|---|---|---:|---:|---|
| 1 | Các tuyến ở `p1-render-desk-stress` và nửa dưới ảnh phone bị màn sương làm nhạt | Giới hạn haze ở sân xây, giữ sương mạnh cho bờ xa và đảo nền | 0,00–0,12 / +0 | 0,00–0,10 / +0 | Đọc được tuyến và cổng toàn cảnh |
| 2 | Hình máy procedural đọc chủ yếu qua màu và nắp tròn nhỏ | Nối GLB theo họ, bắt đầu `press`, `assemble`, `sink`, giữ LOD1 | 0,15–0,55 / +0–6 | 0,10–0,40 / +0–3 | Nhận dạng bằng silhouette thay vì chấm màu |
| 3 | Máy và băng ít dấu tiếp xúc với đất | AO trong model, bóng tiếp xúc mềm gộp theo footprint | 0,08–0,30 / +1–2 | 0,06–0,24 / +1–2 | Máy có sức nặng, thấy được băng đặt cao hay sát đất |
| 4 | Ô cờ xanh và đường lưới có tương phản ngay cả khi đọc kết quả | Sàn sage ít biến thiên, lưới lộ quanh vùng đang xây, giảm theo footprint pixel | 0,00–0,12 / +0 | 0,00–0,10 / +0 | Nền nhường chỗ cho sơ đồ |
| 5 | Chevron vàng dày hơn món trong `stress-close` | Giảm độ sáng và tần số chevron, để ray đỡ tối, tăng dấu hướng ở cua/cổng | 0,00–0,10 / +0 | 0,00–0,08 / +0 | Theo được chuyển động của món riêng lẻ |
| 6 | Thiếu ánh sáng xiên để đọc mặt chính và mép vát | Cân lại key/hemi, hạ ambient đều, đồng bộ sun với sky và water | 0,00–0,06 / +0 | 0,00–0,06 / +0 | Ngay cả vật một màu cũng có mặt sáng, mặt khuất rõ |
| 7 | Sơn, kim loại và cao su có phản ứng toon gần nhau | Ramp chung, mask roughness/metal, specular band chỉ ở vùng cần sáng | 0,08–0,35 / +0 | 0,06–0,25 / +0 | Phân biệt vật liệu từ gameplay camera |
| 8 | Món xa là chấm màu, khó đọc loại ở tuyến giao nhau | Món gần có hình riêng, món xa tương phản với mặt băng, dấu loại ở nút | 0,04–0,22 / +0–1 | 0,03–0,16 / +0–1 | Phân biệt hàng trên tuyến qua nhiều mức zoom |
| 9 | Nhãn trắng ở `desk-19` có trọng lượng gần như nhau | Chỉ ghim bến hợp đồng và mục tiêu chọn, gom hoặc hiện theo lớp Quan sát | 0,00 / +0 WebGL | 0,00 / +0 WebGL | Bớt che nút giao, giảm công việc DOM |
| 10 | Preview xanh nhạt ở `desk-06` chìm vào nền xanh vàng | Dấu cổng hình khuyết/mũi tên, đường xem trước có giá trị sáng riêng, lỗi dùng X | 0,00–0,12 / +0–1 | 0,00–0,10 / +0–1 | Đọc được đầu vào, đầu ra và lý do nối hụt |
| 11 | Biên đảo là dải cát sáng rộng, ít liên hệ với xưởng | Dùng kè thấp, sân bến, đường bảo trì, cọc neo theo cụm và giữ lối trống | 0,08–0,36 / +2–5 | 0,06–0,26 / +1–3 | Mặt bằng trở thành một cảng có cấu trúc |
| 12 | Biển cyan có nhiều vệt trắng lặp đều, đặc biệt rõ trên ảnh phone | Dải nông/sâu theo SDF bờ, gợn thưa, Fresnel trời nhẹ, bọt giới hạn gần bờ | 0,08–0,32 / +0 | 0,08–0,24 / +0 | Có chiều sâu, bờ đọc rõ hơn từ cao |
| 13 | Nét rất tối xuất hiện ở cả chi tiết phụ | Giảm `Ink` theo cự ly và ngữ cảnh, tô nét theo màu nền, viền chọn vẽ riêng | 0,00–0,18 / +0–1 | 0,00–0,16 / +0–1 | Giữ chất cel mà đường ray và tán cây bớt nhiễu |
| 14 | Cụm LOD gần/xa khác tần số chevron rõ ở ranh giới chunk | Đồng nhất silhouette và giá trị màu từ xa, làm mờ họa tiết theo footprint pixel | 0,00–0,12 / +0 | 0,00–0,10 / +0 | Giảm thấy ranh giới chunk khi pan/zoom |
| 15 | Lò ép và máy lắp nhún toàn thân khi chạy | Vẽ piston/kẹp theo một batch động mỗi họ, pose nội suy từ tick | 0,08–0,34 / +2–4 | 0,05–0,24 / +1–3 | Hiểu máy đang thực hiện công đoạn nào |
| 16 | Đèn tắc hàng phập phồng sáng và có thể lặp đồng loạt | Dấu chặn tĩnh, phát sáng nhỏ, gom cue theo vùng, giảm Halo | 0,00–0,12 / +0 | 0,00–0,08 / +0 | Trạng thái đọc lâu, cảnh ổn định hơn |
| 17 | Thiếu bóng đổ có hướng dưới máy và qua kè | Một PCF map giới hạn vùng đọc trên laptop, phone dùng tiếp xúc bake | 0,40–1,20 / +6–24 khi cập nhật | 0 / +0 | Chân đế, chiều cao và bậc địa hình rõ |
| 18 | Cây dạng que và đá rời có nhịp lặp đều | Cụm cây theo đất/bờ, alpha cutout, gió vertex và LOD tán đơn giản | 0,10–0,40 / +2–4 | 0,08–0,32 / +1–3 | Tạo tiền/trung cảnh, giữ sân xây sạch |
| 19 | Grade factory chung làm hai đảo khó có thời điểm trong ngày riêng | Grade nhẹ theo đảo, dùng LUT sau tone map ở tier đủ ngân sách | 0,06–0,28 / +0–1 | 0,00–0,09 / +0 | Mỗi đảo có nhiệt độ màu riêng, cổng giữ màu nhất quán |
| 20 | Phản hồi đặt, ép và đổi điện cần thể hiện thời điểm đã chốt | Pop nhỏ, hơi cạnh piston, tia khe lắp và nét điện ngắn theo event | 0,08–0,40 / +1–3 | 0,06–0,28 / +1–2 | Phân biệt ngay preview, đã đặt, đã giao và bị chặn |

Ảnh đối chiếu chính: [Cảnh đầu](docs/ai-reviews/factory-map/shots/desk-01-c1-start.jpg) · [Băng đang chạy](docs/ai-reviews/factory-map/shots/desk-03-c1-flowing.jpg) · [Preview kéo băng](docs/ai-reviews/factory-map/shots/desk-06-c2-drag-ghost.jpg) · [C3 Quan sát](docs/ai-reviews/factory-map/shots/desk-19-c3-overlay.jpg) · [Stress toàn cảnh](docs/ai-reviews/factory-map/shots/p1-render-desk-stress.jpg) · [Stress trung cảnh](docs/ai-reviews/factory-map/shots/p1-render-desk-stress-near.jpg) · [Stress gần](docs/ai-reviews/factory-map/shots/p1-render-desk-stress-close.jpg) · [Ảnh dọc](docs/ai-reviews/factory-map/shots/p1-render-phone-stress-near.jpg)

## 4. Kế hoạch triển khai trên React Three Fiber và WebGLRenderer

### 4.1. Chọn một cảnh mẫu đủ để ra quyết định

Dùng **một lò ép, một máy lắp, một bến, hai cua băng và một đoạn bờ nước**. Chụp góc xây 56°, mặt bằng 85° và một góc thấp 45–50° nhìn ra bờ. Thử hai giả thuyết trên cùng bố cục. Bản A dùng nền ít tương phản để thể hiện dây chuyền. Bản B tăng mảng tối/sáng ở mép kè và bờ sau, giữ giá trị màu của dây chuyền như A. Nếu B cho chiều sâu tốt hơn ở góc thấp và giữ nguyên tỷ lệ đọc cổng ở mặt bằng, dùng B làm preset khám phá. Nền A là chuẩn để đánh giá chế độ xây. [Camera và khung ảnh đã đề xuất trong Phase 1](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:460)

- **Bến Bình Lưu.** Nền `#AAB59A`, panel gốm `#E8DDC5`, vỏ `#345E58`, gỗ `#80604A`. Tập trung chi tiết lên mép gốm, cọc tròn và chân máy. Ánh sáng khoảng 9 giờ, sky fill mát, nước nông dịu quanh kè.
- **Eo Bậc Đá.** Sàn basalt `#84929E`, mặt vách `#414957`, vỏ máy `#526574`, gốm `#E8E0D2`. Dùng gờ sáng để đọc cạnh bậc, cột sứ đứng để đọc cao độ và nắng xiên khoảng 15 giờ.
- **Màu chung theo chức năng.** Giữ `#E9B85D` cho nguy cơ cơ khí và mép cầu cần nhìn. Cổng vào dùng khe lõm, cổng ra dùng mũi tên nổi. Mất điện dùng phích gạch, nghẽn dùng hai vạch chặn, lỗi đặt dùng X. Hình phải đọc được khi giảm bão hòa hoặc chuyển ảnh sang grayscale. [Bảng màu và silhouette trong Phase 1](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:409)

### 4.2. Toon-PBR hybrid cho máy

Dùng `MeshToonMaterial` cho máy và hàng. Mô hình gồm **ramp diffuse hai ngưỡng**, highlight có bề rộng theo roughness, rim có mask và hướng sáng, AO trong ánh gián tiếp, emissive HDR cho dấu trạng thái. Dùng `MeshStandardMaterial` có roughness ổn định cho các bề mặt lớn như vách basalt và đá bờ nếu thử nghiệm cho thấy highlight liên tục có ích. Một env map nhỏ hoặc matcap bám UV/view chỉ đáng thử ở vật trưng bày hay vật gần có kim loại lộ. Với máy xây, bevel và đèn có hướng đã cho đủ thông tin ở khoảng cách ưu tiên.

Sketch sau khớp các điểm chèn trong `ShaderLib.toon` của r187 cài trong repo. Nó sử dụng normal và hướng đèn trong view space mà three cung cấp. `directLight.color` đã nhận hệ số bóng trước khi vào `RE_Direct` trên đường Directional/Sun của r187, nên specular và rim ở đây cũng tắt theo bóng. Đây là material stylized với tham số gợi vật liệu, chưa phải BRDF PBR đầy đủ. Các điểm chèn đã được kiểm tra bằng mã nguồn cài sẵn, còn shader chưa được biên dịch trong trình duyệt. [Mã `RE_Direct_Toon` r187](https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/lights_toon_pars_fragment.glsl.js) · [MeshToonMaterial](https://threejs.org/docs/pages/MeshToonMaterial.html) · [Material và `onBeforeCompile`](https://threejs.org/docs/pages/Material.html)

```ts
import * as THREE from "three";

// aFactory = AO, roughness, metalness, emissive mask chung geometry.
// Fallback cho COLOR_0 đã bake AO: aFactory.x = 1.
export function factoryHybrid(glowColor: THREE.Color) {
  const material = new THREE.MeshToonMaterial({ vertexColors: true });

  const original = THREE.ShaderChunk.lights_toon_pars_fragment;
  const directLightBody =
    /vec3 irradiance = [^;]+;\s*reflectedLight\.directDiffuse \+= [^;]+;/;

  const patched = original.replace(directLightBody, /* glsl */ `
    float rough = clamp(vFactory.y, 0.05, 1.0);
    float metal = clamp(vFactory.z, 0.0, 1.0);
    vec3 base = material.diffuseColor;
    vec3 N = geometryNormal;
    vec3 L = directLight.direction;
    vec3 V = geometryViewDir;

    float nl = dot(N, L);
    float w = max(fwidth(nl), 0.025);
    float bands = 0.13
      + 0.40 * smoothstep(0.08 - w, 0.08 + w, nl)
      + 0.47 * smoothstep(0.52 - w, 0.52 + w, nl);
    reflectedLight.directDiffuse += directLight.color * bands
      * BRDF_Lambert(base * (1.0 - 0.65 * metal));

    vec3 halfVector = L + V;
    vec3 H = halfVector * inversesqrt(max(dot(halfVector, halfVector), 1e-5));
    float nh = clamp(dot(N, H), 0.0, 1.0);
    float cut = mix(0.98, 0.72, rough);
    float sw = max(fwidth(nh), mix(0.018, 0.08, rough));
    float specBand = smoothstep(cut - sw, cut + sw, nh)
      * smoothstep(0.0, 0.2, nl) * (1.0 - 0.65 * rough);
    vec3 tint = mix(vec3(0.04), base, metal);

    float rim = smoothstep(0.72, 0.95, 1.0 - clamp(dot(N, V), 0.0, 1.0))
      * smoothstep(0.05, 0.45, nl);
    reflectedLight.directSpecular += directLight.color
      * (specBand * tint * 0.7 + rim * tint * 0.12);
  `);

  if (patched === original) throw new Error("Unexpected three.js toon chunk");

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFactoryGlow = { value: glowColor }; // linear HDR
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `
        #include <common>
        attribute vec4 aFactory;
        varying vec4 vFactory;
      `)
      .replace("#include <begin_vertex>", `
        #include <begin_vertex>
        vFactory = aFactory;
      `);

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `
        #include <common>
        varying vec4 vFactory;
        uniform vec3 uFactoryGlow;
      `)
      .replace("#include <lights_toon_pars_fragment>", patched)
      .replace("#include <aomap_fragment>", `
        #include <aomap_fragment>
        reflectedLight.indirectDiffuse *= clamp(vFactory.x, 0.0, 1.0);
        totalEmissiveRadiance += uFactoryGlow * clamp(vFactory.w, 0.0, 1.0);
      `)
      .replace(
        "reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance",
        "reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + " +
          "reflectedLight.directSpecular + totalEmissiveRadiance",
      );
  };

  material.customProgramCacheKey = () => "factory-hybrid-r187-v1";
  return material;
}
```

- **Dùng với asset hiện có.** `COLOR_0.rgb` của bộ GLB đã chứa màu, AO và mép vát sáng. Ở lượt đầu, giữ `aFactory.x = 1` và set mã vật liệu theo vùng geometry. Lượt asset sau mới tách AO riêng để có thể chỉnh lượng gián tiếp độc lập. `COLOR_0.a` là `role`, nên khi làm lô render hãy tách role sang thuộc tính điều khiển và xuất màu render RGB hoặc alpha 1. Đèn đổi theo từng máy dùng batch trạng thái hiện có hoặc thêm thuộc tính instance, vì một uniform là chung cho cả draw. [models.json](public/world/factory/models.json:9) · [Batch đèn và trạng thái](components/world/factory/factoryRender.ts:570)
- **Giữ một đường vẽ theo họ.** Đọc GLB một lần, nhóm phần cứng tĩnh theo họ hình, giữ bộ phận động thành batch riêng theo pivot, rồi đổ lại vào cơ chế compaction. `factoryGeo.beltMaterial()` và item shader đã có hook `aBelt`/offset. Nếu dùng chung phần lighting, phối hợp hook và cache key, đồng thời prewarm các variant gần/xa, instanced, shadow và alpha clip. `richToon.ts` có sẵn ví dụ phối hợp hook cũ với hook mới. [factoryGeo.ts](components/world/factory/factoryGeo.ts:156) · [richToon.ts](components/world/fx/richToon.ts:80) · [PrewarmShaders.tsx](components/world/fx/PrewarmShaders.tsx)
- **TSL là đường phát triển khi đổi renderer.** `onBeforeCompile` ở đây giữ tương thích với `WebGLRenderer` và shader chunk hiện có. Nếu dự án chuyển sang `WebGPURenderer`, port các hàm ramp, specular và AO thành Node Material/TSL rồi so ảnh cùng đầu vào. [Tài liệu Material](https://threejs.org/docs/pages/Material.html) · [Tài liệu WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer)

### 4.3. Viền, shadow và AO

| Kỹ thuật | Lựa chọn |
|---|---|
| **Depth ink hiện tại** | Dùng cho môi trường gần, giảm `strength`, tăng `tone` để nét mang màu bề mặt, và kết thúc fade sớm hơn ở xưởng. Thử khoảng 0,7–1,25 CSS px và quy đổi theo độ phân giải RT. Preview và selection dùng marker/batch riêng, nền suy giảm theo distance. Đây là lượt đầu có rủi ro thấp vì đã có depth và shader. |
| **Normal/depth Sobel** | Dùng khi test chứng minh creases quan trọng biến mất ở chỗ gần đồng depth. Sobel trên view normal phát hiện thay đổi hướng mặt, depth chuẩn hóa phát hiện silhouette. Xuất normal hoặc mask chọn ở half-res với depth guard khi upsample. Render normal riêng toàn xưởng có thể lặp nhiều draw và cần tái hiện cutout, animation, LOD. Chỉ thử ở High cho phạm vi cần. |
| **Inverted hull** | Hợp cho avatar hoặc một số mục tiêu chọn gần. Extrude theo normal đã làm mượt, vẽ back faces với depth test, kiểm tra khe hở và độ rộng khi zoom. Mỗi lô hull là thêm lượt hình học. Depth ink phù hợp hơn cho hàng nghìn đối tượng lặp. |
| **Bóng laptop** | Một `DirectionalLight` và `PCFShadowMap` cỡ 1024–1536, chỉnh frustum ortho vừa vùng thao tác khoảng 20–35 m rồi kiểm ảnh. Chọn caster là vỏ máy, kè và vài cây lớn. Cache shadow khi key và phần tĩnh ổn định, cập nhật khi layout hoặc vùng shadow thay đổi. Khi shadow cull, tính thêm caster ngoài view chính có thể đổ bóng vào sân. Bộ phận động nhỏ có bóng tiếp xúc hoặc bóng đơn giản. |
| **Bóng cảnh quan High** | Thử `SunLight` từ `three/addons/lights/SunLight.js` của r187. `SunLightShadow` có hai cascade, blend giữa chúng và tự fit camera. Hợp với góc thấp có trường sâu khi cần bóng cả gần lẫn trung cảnh. Giới hạn shadow distance thử khoảng 45–65 m, đo lại chi phí cả hai cascade. |
| **AO** | Mọi tier dùng AO bake trong prop và contact stamp dưới vật đặt. Laptop hoặc High thử `N8AO` half-res, depth-aware upsample, bán kính **0,35–0,65 m**, khởi điểm `performance`, giảm intensity khi thấy quầng ở mép đảo. `GTAOPass` là đối chứng thuật toán cho harness tương thích composer, ưu tiên khi có thể chia sẻ depth/normal. AO ước lượng che khuất ánh gián tiếp, vì vậy tránh làm tối thêm vùng đã bake mạnh hoặc làm đục màu emissive. |

r187 dùng `PCFShadowMap` cho trường hợp này. `PCFSoftShadowMap` cũ được chuyển sang `PCFShadowMap` trong mã renderer đã cài. Khi benchmark, đo riêng frame bóng cập nhật và frame dùng cache. AO và outline dùng depth chính, nên tất cả buffer tham chiếu phải nhất quán với camera và DRS của frame. [Ink.tsx](components/world/fx/Ink.tsx:31) · [Outlines.tsx](components/world/fx/Outlines.tsx) · [SunLightShadow r187](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lights/SunLightShadow.js) · [N8AO, tài liệu tác giả](https://n8programs.com/n8ao/) · [GTAOPass](https://threejs.org/docs/pages/GTAOPass.html) · [Bài gốc GTAO](https://research.activision.com/publications/archives/atvi-tr-16-01practical-realtime-strategies-for-accurate-indirect-occlusion)

### 4.4. Sương, trời, nước và cây

**Sương.** Giữ phép tích phân height fog giải tích của `SceneAtmos`. Bây giờ factory đặt `start: 34`, `density: 0.008`, `max: 0.6`, áp theo độ dài ray và cao độ. Một camera cao nhìn xuống sân lớn vẫn có thể làm nhạt tuyến đang thao tác. Dựa vào world position từ depth, cho mặt sân hợp lệ và vùng chọn có trần haze khoảng **0,08–0,12** trong preset xây, rồi blend sang **0,25–0,45** cho nước xa, vách hậu cảnh và khoảng không ngoài vùng xây. Cần kiểm biên blend khi kéo camera qua kè. Theo góc khám phá, tăng lớp haze ở trung/hậu cảnh để mở chiều sâu. [sceneLook.ts](components/world/fx/sceneLook.ts:91) · [SceneAtmos.tsx](components/world/fx/SceneAtmos.tsx:23)

**Trời.** Tận dụng `FactorySky`, dùng cùng một vector hướng mặt trời cho cả hemisphere tint, highlight nước và hướng màu fog. Phone dùng sky gradient với vùng chân trời rộng. Laptop có thể lấy sky từ panorama hoặc sky-view LUT bake sẵn, giữ HDR đầu vào nếu cần dùng làm ánh phản ở vài vật liệu. High thử god rays quarter-res, khoảng 16–24 mẫu, chỉ ở góc khám phá có mặt trời hiện qua vật che. Đo thử với ảnh phối cảnh khí quyển đơn giản trước khi thêm pass này. [FactorySky](components/world/factory/FactoryScene.tsx:100) · [Hillaire, sky/atmosphere](https://doi.org/10.1111/cgf.14050)

**Nước.** Tiếp tục một mặt nước opaque, dùng khoảng cách bờ có sẵn từ mask địa hình hoặc SDF bake. SDF box hiện tại phù hợp mẫu đảo chữ nhật. Khi có bờ cắt khúc, dùng trường khoảng cách thấp phân giải với UV theo map. Kết hợp màu nông/sâu, normal từ hai gợn dài, Fresnel màu trời thủ tục, bọt mảnh ở chân đá. Gợn nhỏ giảm theo `fwidth` và theo khoảng cách. Tận dụng `water.ts` ở tier cao nếu interaction cần ripple cục bộ. Chi phí và độ ổn định của mặt nước trong góc xây được hưởng lợi từ một draw và không phải dựng view phản chiếu thứ hai. [Ocean hiện tại](components/world/factory/FactoryScene.tsx:136) · [water.ts](components/world/fx/water.ts:205)

```glsl
// Shore distance d có dấu, d > 0 về phía nước.
float shore = max(d, 0.0);
float shallow = 1.0 - smoothstep(0.0, 5.0, shore);
vec3 water = mix(uDeepWater, uShallowWater, shallow);
float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
water = mix(water, uSkyTint, 0.30 * fresnel);

float aa = max(fwidth(d), 0.015);
float crest = abs(d - 0.20 - 0.05 * sin(phase));
float foam = 1.0 - smoothstep(0.04, 0.10 + aa, crest);
water = mix(water, uFoamTint, foam * shoreMask * 0.35);
```

**Cây.** Dùng tán theo cụm với khoảng hở, alpha cutout, ghi depth, gió vertex dùng pha mỗi instance và trọng số theo độ cao. Đặt gốc đứng yên, uốn phần trên. Dùng cùng hàm biến dạng cho color, depth và shadow nếu cây được chọn làm caster. Phone dùng ít cụm lá hơn với mảng tán lớn hơn, tránh alpha overdraw trong góc nhìn sát. Đã có tham chiếu triển khai trong `foliage.ts` và `FieldGrass.tsx`. [foliage.ts](components/world/fx/foliage.ts) · [FieldGrass.tsx](components/world/fx/FieldGrass.tsx) · [GPU Gems, procedural wind](https://developer.nvidia.com/gpugems/gpugems3/part-i-geometry/chapter-6-gpu-generated-procedural-wind-animations-trees)

### 4.5. Băng, decals, LOD và UI

- **Mặt băng.** Chỉ scroll UV trên cao su, giữ ray tĩnh. Đồng bộ phase với thời gian trình bày mô phỏng để pause đứng đúng khung. Chevron chỉ còn một dấu hướng lớn ở đoạn cần và có độ tương phản dưới vật phẩm. Khi tắc, dấu chặn đứng yên ở đầu nghẽn, item giữ vị trí logic. Giữ băng là đường liền liên tục ở LOD xa.
- **Decal.** Dùng atlas đã có cho cổng, mã tuyến, stencil và vạch mép. Với máy, gộp UV decal vào bề mặt hoặc gom lô alpha-test theo atlas. Với sàn, dùng một lớp chọn vùng và decal thưa. Bật stencil số ở tầm đủ lớn để đọc. Kiểm `polygonOffset`, mip padding và branch alpha clip ở góc rất xiên. [Atlas decal hiện có](public/world/factory/tex/decal_atlas.webp)
- **LOD.** Giữ hysteresis 11/8 px lúc đầu. Trước khi cross-fade, cân giá trị màu trung bình và độ rộng đường băng trong cả hai LOD. High chỉ thử dither bù nhau trên các lô đang chuyển tiếp, dùng cùng ngưỡng Bayer cố định, thời gian khoảng 100–160 ms, áp coverage nhất quán ở color/depth. Dither screen-door có thể lộ chấm khi đổi DRS hoặc chạy với `Ink`, nên ưu tiên nghiệm thu chuyển LOD cứng với hai silhouette khớp nhau trên phone. Với ×16, thử LOD dạng sơ đồ tuyến theo chunk, giữ topology qua các chunk, bỏ chi tiết nhỏ hơn 1 px. [Culling và chọn LOD](components/world/factory/factoryRender.ts:436) · [Wyman và McGuire, Hashed Alpha Testing](https://research.nvidia.com/labs/rtr/publication/wyman2017hashed/)
- **UI.** Giữ canvas cho marker hình học, DOM cho chữ/số, badge và hành động. Ưu tiên mục tiêu chọn → cổng lỗi → bến hợp đồng → số liệu phụ. Nhãn anchor bị che cần ẩn hoặc chuyển sang thẻ chọn, và khi hai cổng đè nhau trên phone thì cho đổi ứng viên. Giữ tên Việt, kiểu số tabular, nút chạm tối thiểu 44 CSS px và chữ quan trọng khoảng 16 CSS px. Khi xây, mục tiêu HUD chiếm ≤25% viewport 390×844. Thẻ kết quả gọn ≤35%. Giữ vòng **Dự đoán → xây → đo → giải thích**, với hai số chính đặt sát phần mạch mà chúng giải thích. [WorldLabels](components/world/factory/FactoryScene.tsx:503) · [FactoryUi.tsx](components/world/factory/FactoryUi.tsx:217) · [Đặc tả HUD Phase 1](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:460)

### 4.6. Chuỗi hậu kỳ và ngân sách

Thứ tự đề xuất cho factory là **opaque HDR + depth → contact AO tùy tier → ink chọn lọc và fog → VFX HDR → bloom → tone map → LUT → SMAA → mã hóa đầu ra → DOM UI**. Đây là thứ tự dữ liệu. Với composer hiện tại, cách đơn giản để đưa VFX cùng vào scene render là render VFX transparent có depth test, cho shader VFX tính fog ở vị trí hạt, và xác minh cách unified fog/bloom tác động lên pixel đã blend. Chỉ thêm lượt composite sau fog nếu capture A/B cho thấy vấn đề rõ. Kiểm pass thực tế bằng frame capture, vì `EffectComposer` có thể gộp một số `Effect`, còn AO, bloom và SMAA có các lượt nội bộ. Dùng một lần tone map và một lần mã hóa sRGB. Composer trong repo dùng `HalfFloatType` mặc định và đặt renderer về `NoToneMapping` trong thời gian hoạt động. [WorldClient.tsx](components/world/WorldClient.tsx:517) · [Mã `EffectComposer` của React Postprocessing](https://github.com/pmndrs/react-postprocessing/blob/master/src/EffectComposer.tsx) · [SMAA, bài gốc](https://www.iryoku.com/smaa/)

**LUT theo đảo.** Khóa exposure của chế độ xây và bắt đầu với `Neutral`. Tạo một identity LUT để kiểm đầu vào trước. Dùng LUT 16³ hoặc 32³, định nghĩa đầu vào và đầu ra là **display-linear trong [0,1]** sau tone map. Khi author grade trong phần mềm dùng sRGB hoặc Log, bake sang đúng domain trước khi đưa vào game. Bến Bình Lưu ấm nhẹ ở panel và sáng trung tính ở nước, Eo Bậc Đá lạnh hơn trong midtone và giữ mép nắng ấm. Chart kiểm gồm xám, panel gốm, màu cổng, màu vật phẩm và emissive. Phone dùng thông số grade nhẹ có sẵn, laptop dùng LUT nếu pass gộp hoặc đo đủ ngân sách. Giảm chỉnh màu HDR trong `SceneAtmos` khi bật LUT để giữ một look có thể lặp lại. [LUT3DEffect](https://pmndrs.github.io/postprocessing/public/docs/class/src/effects/LUT3DEffect.js~LUT3DEffect.html) · [Color management trong three.js](https://threejs.org/manual/#en/color-management)

| Tier | Độ phân giải nội bộ và cấu hình | Mục tiêu nghiệm thu |
|---|---|---|
| **Phone** | Với 390×844 CSS, DPR hiệu dụng khoảng 1,25–1,4, DRS có trễ. AO và tiếp xúc bake, sky/fog đơn giản, viền chọn, grade tham số. Thử AA theo ảnh thực, ưu tiên làm mềm chi tiết trong shader trước. Emissive nhỏ vẫn đọc được khi tắt bloom. | **≤80 calls** cả frame. Mục tiêu đề xuất **GPU p95 ≤14 ms**, frame p95 ≤33 ms trên phone thật sau khi nóng. |
| **Laptop Iris Xe** | 1280×720, scale 0,85–1. PCF map giới hạn vùng, contact bake, depth ink đã giảm, SMAA nếu lọt ngân sách. Bloom bắt đầu từ buffer nhỏ, cường độ thấp, chỉ cho các vùng emissive đủ tách; thử N8AO như một lựa chọn A/B có thể tắt. | **≤150 calls**, **GPU p95 ≤12 ms** trên các camera và workload đã chốt. |
| **High** | Mốc thiết kế thử 1920×1080 trên GPU rời. Hai cascade ở góc cảnh quan, AO half-res nếu có lợi, LUT 32³, bloom đa tỉ lệ nhỏ, SMAA chuẩn. DOF dành cho chế độ ảnh. TAA thử sau khi có motion vectors và test ghosting. | Mục tiêu đề xuất **≤150 calls, GPU p95 ≤16 ms** trên GPU tham chiếu được ghi rõ trong báo cáo đo. |

Phân bổ trần ban đầu, mỗi ô là **GPU ms / draw calls**. Sky/water tính draw trong nhóm opaque. Haze tính riêng thời gian để biết hiệu quả của việc giảm fog, còn draw gộp với post.

| Nhóm | Phone | Iris Xe | High |
|---|---:|---:|---:|
| Opaque, instancing và avatar | 8,80 / 44 | 7,10 / 68 | 8,70 / 67 |
| Sky, water và haze | 0,60 / đã gộp | 0,55 / đã gộp | 0,80 / đã gộp |
| Shadow map | 0 / 0 | 0,75 / 24 | 1,60 / 25 |
| Contact, decal, VFX và marker | 0,65 / 12 | 0,50 / 12 | 0,90 / 15 |
| Hậu kỳ còn lại | 1,10 / 10 | 1,45 / 15 | 3,00 / 25 |
| Dự phòng | 2,85 / 14 | 1,65 / 31 | 1,00 / 18 |
| **Tổng** | **14,00 / 80** | **12,00 / 150** | **16,00 / 150** |

Ở Iris Xe, số đo lịch sử đã dùng 9,3–9,7 ms median ở góc stress thông thường. Vì vậy cần lấy lại ngân sách bằng **giảm phủ pixel, giảm các pass chung ít ích cho factory, và giữ LOD/batch** trước khi bật thêm các hiệu ứng đắt. Nếu vượt mục tiêu, giảm DOF/god rays và AO trước, tiếp theo bloom, vùng cập nhật bóng và DRS. Đo xưởng ×16 riêng, vì hình học nhiều và các đợt compaction có thể gây giật CPU cùng lúc với GPU. [PLAN.md, số đo và rủi ro compaction](docs/ai-reviews/factory-map/PLAN.md:118) · [DPR động hiện tại](components/world/WorldClient.tsx:443)

**TAA và upscaling.** SMAA xử lý răng cưa không gian, nên điểm khởi đầu vẫn là giảm tần số của chevron, dấu decal và lá xa. Nếu High còn shimmer, TAA cần jitter có kiểm soát, motion vectors cho món, băng đổi phase, piston và camera, rồi depth rejection, neighborhood clamp và giảm trọng số lịch sử tại pixel mới lộ hoặc emissive thay đổi. Reset lịch sử khi cắt camera, đổi độ phân giải nội bộ hoặc đổi projection. Picking và DOM anchor dùng camera không jitter. Chỉ chấp nhận temporal AA khi pan, zoom và chạy ×10 vẫn nhìn thấy món và cổng, với ảnh động A/B song song. [Bài SMAA](https://www.iryoku.com/smaa/) · [Đối chứng temporal từ mẫu Endfield](https://butteruni.github.io/2026/09/27/endfield-rendering-analysis/)

### 4.7. Animation, VFX và trợ năng

| Sự kiện | Phản hồi đề xuất | Chế độ giảm chuyển động |
|---|---|---|
| Preview / snap | Dấu hợp lệ đứng yên. Khi đổi sang cổng khớp, vòng mảnh co trong khoảng 90 ms quanh anchor. | Dấu cổng và trạng thái tĩnh tức thì. |
| Đã đặt | Hạ thân 0,08 ô trong 110 ms, hồi 0,02 ô trong 80 ms. 2–4 hạt bụi thấp cho cả lệnh xây đã gộp. | Asset ở pose cuối ngay khi commit, thêm dấu xác nhận tĩnh ngắn. |
| Ép / lắp | Ram hoặc kẹp đi theo progress, giữ một nhịp ở pose tác động, hồi khi công đoạn đã chốt. Một cụm hơi nhỏ 180–350 ms sau nhả, tối đa hai tia vàng dịu ở khe lắp. | Giữ các pose rời có ý nghĩa và một vạch tiến độ. Bỏ hạt và tia. |
| Nối điện / brownout | Một nét điện ngắn chạy qua phần nối vừa xác nhận, thời lượng khoảng 120–180 ms. Mạng lỗi dùng ký hiệu tĩnh và số watt. | Đường nối đậm lên một lần, giữ ký hiệu phích và thông số. |
| Hàng nhả / tắc | Món vào băng theo tick, nhún nhẹ ở điểm giao nếu gần. Khi tắc, giữ món và hiện hai vạch chặn. | Bỏ squash và scroll trang trí. Món vẫn diễn đạt tiến độ, kèm dấu hướng tĩnh và số đo. |

Dùng `simTick` và event đã xác nhận làm gốc pose. Khi chạy ×10, gom sự kiện theo vùng và hiển thị số đếm. Pool vẽ chung theo atlas, mức đầu để thử là **64 quad phone / 128 laptop**, tối đa hai cụm VFX đáng thấy trên cùng một vùng cổng. Giữ giới hạn cường độ theo tổng khung hình, bao gồm UI, bloom và mọi emitters. Mặc định đặt **0 strobe lặp, 0 chớp toàn màn và 0 chớp đỏ bão hòa**. Kiểm video liên tục khi nhiều máy đồng bộ, nối hàng loạt và đặt liên tiếp. WCAG 2.3.1 đánh giá chớp trong bất kỳ khoảng một giây nào và có ngưỡng theo diện tích/cường độ. Khống chế riêng tần suất từng emitter chưa đủ để xác nhận an toàn của ảnh ghép. Kết nối cả tùy chọn game và `prefers-reduced-motion`. [Đặc tả animation Phase 1](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:476) · [fxClock.ts](components/world/fx/fxClock.ts:30) · [W3C, Three Flashes or Below Threshold](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html) · [MDN, `prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)

## 5. Quy cách Blender cho bộ máy và môi trường

Giữ asset gốc đang có. Dùng **Lò ép Vòm U** làm chuẩn đầu tiên cho silhouette, bevel, chuyển động và bóng tiếp xúc. Dưới camera xây, miệng chữ U và piston phải dễ nhận hơn khe ốc hay cảnh báo nhỏ. Máy lắp có mái kẹp đôi, bến có khung đứng, kho có vành thấp. Thử silhouette ở grayscale, bốn hướng xoay và cả khi sát một công trình khác. [Danh mục mẫu gốc và ngân sách tam giác](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:421)

| Hạng mục | Quy cách đề xuất |
|---|---|
| Scale, pivot, anchor | `1 ô ≈ 1 m` hiển thị. Pivot ở tâm ô trên mặt đặt, `+X` là đầu ra. Giữ `port_*`, `handAnchor`, `deckAnchor`, `powerAnchor` và rest pose. Test băng–cổng ở cả bốn hướng. Với Eo Bậc Đá, mỗi tầng 0,65 m cần đồng nhất giữa hình vẽ, anchor, chọn bằng raycast và preview. |
| Bevel | Khởi điểm **12–25 mm** cho thân máy rộng gần 1 m, **25–45 mm** cho cạnh tạo silhouette, **3–8 mm** cho chi tiết chỉ thấy ở gần. Một segment thường đủ cho cạnh phẳng, hai segment ở đường bo thật sự cần highlight mềm. Ở 30 m, bevel 20 mm dưới một pixel ở preset đọc chuẩn, nên dùng cả tương phản của mặt kề để giữ cạnh. |
| Normal | Kiểm mặt phẳng lớn dưới ramp bằng ánh xiên. Dùng cạnh sắc cho gãy khối chủ ý, weighted normals/Face Strength cho panel, giữ smooth trên piston và ống. Áp scale và kiểm lại normal sau triangulate + export. Mặt panel phải giữ một mảng sáng ổn định khi quay asset. |
| Vertex AO | Bake self-occlusion ở chân, khe, mặt trong vòm, vùng tiếp giáp. Khởi điểm radius **0,15–0,30 m**, sức mạnh khoảng **0,35–0,5** và chỉnh bằng ảnh. Asset chuyển động bake theo phần để vùng tối ở sau piston không bị dán trên pose khác. Giữ AO sát mặt đất của vật đã đặt trong contact stamp. Thêm vertex ở chỗ cần chuyển màu mượt. |
| Mã màu và vật liệu | Giữ role palette của manifest. Nhóm `housing`, `panel`, `wood`, `rubber`, `status` và các màu cố định. Shader mask là dữ liệu tuyến tính. Một mảng dùng `metalness` thấp khi là lớp sơn hoặc gốm, kim loại lộ tập trung ở ray, mép chịu mài mòn và phần công tác. Matte sơn thử roughness 0,55–0,7, cao su 0,8–0,95, ray lộ 0,3–0,5. |
| Mật độ texel | **128–256 px/m** cho mặt máy phổ thông và địa hình tileable, tới **512 px/m** cho cổng/marking gần. Atlas decal 512² hiện có là điểm xuất phát, với gutter khoảng **8–16 px** theo mip được giữ, và color bleed ra ngoài alpha để tránh viền bẩn. Gộp bề mặt bằng vật liệu chung và dùng UV/role để phân biệt. |
| KTX2 và bộ nhớ | Giữ `Meshopt` cho hình học. Thử ETC1S/Basis cho albedo ít chi tiết và UASTC cho normal, alpha cutout hay mask cần giữ ngưỡng. Đánh dấu albedo/emissive màu là sRGB, normal/roughness/AO/mask là dữ liệu tuyến tính. Tái dùng `installKtx2`; xác nhận format transcode, dung lượng GPU thực và mip trên thiết bị. Mục tiêu tải ban đầu theo Phase 1 là GLB chính ≤4 MiB nén, texture ≤2 MiB nén. |
| LOD | Giữ mái, khối công tác và chiều rộng cổng trong silhouette LOD1. Cắt ốc, dây con, stencil nhỏ và khe hẹp trước. Một vệt tối có thể thay nhiều nan ở khoảng cách xa. So ảnh không zoom tay giữa LOD0 và LOD1. |
| Nhập lưới lượng tử | Khi bake ma trận `leaf.matrix` vào geometry, chuyển `POSITION` và `NORMAL` lượng tử về float trước. Có thể giữ nguyên lượng tử và nhân ma trận con vào transform instance. Kiểm anchor ở world space và bounding box sau từng đường nhập. |

[Manifest và quy ước export](public/world/factory/models.json:9) · [Script bake AO](scripts/factory-models.py:434) · [Script lượng tử hóa](scripts/glb-meshopt.mjs:105) · [Blender Weighted Normal](https://docs.blender.org/manual/en/latest/modeling/modifiers/modify/weighted_normal.html) · [Khronos `KHR_texture_basisu`](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_texture_basisu/README.md) · [KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html)

## 6. Giao thức kiểm chứng trước và sau

### Khóa tình huống trước khi so ảnh

Dùng cùng replay, layout seed, tick mô phỏng, tốc độ, canvas CSS, kích thước RT, hướng nắng, `camera.position`, `target`, `fov`, góc chúc, yaw và trạng thái HUD. Khóa DRS và exposure cho lượt A/B. Sau đó chạy lại riêng với DRS và các preset vận hành thực. Với mỗi ảnh lấy một bản HUD bật và một bản sạch. Với mỗi clip lưu đầu/cuối camera và tick. Dùng PNG cho phép đo pixel.

| Cảnh cố định | Cần quan sát |
|---|---|
| C1 băng ngược, đã nối, đang giao | Xác định chiều băng, loại món và cổng nhận trong 2–3 giây đầu. |
| C2 đang kéo preview, nối hợp lệ, nối lỗi | Đọc điểm vào/ra và lý do lỗi ở cả góc 56° và 85°, view ngang và 390×844 dọc. |
| C3 Quan sát, một lò ép và hai máy lắp | Theo dõi tuyến chính, giải thích nút thắt và đọc số ở đúng máy. |
| Cảnh mẫu ở **30 m**, bốn hướng xoay, một ảnh không HUD | Phân biệt `press`, `assemble`, `sink`, kiểm hình LOD1 và riêng cổng được chọn. |
| Bến Bình Lưu 45–50° và Eo Bậc Đá gần mặt đất | Ba lớp địa hình đọc được, nước bám chân bờ, bóng và haze cùng hướng với trời. |
| Stress toàn cảnh, zoom gần, pan qua ranh chunk, ×4 và ×16 | Sương, LOD pop, alias, ghosting, draw call và compaction. Xây liên tiếp và chạy ×10 để kiểm VFX tổng hợp. |

### Đo và ra quyết định

- **Sáng tối và khả năng đọc.** Giải mã ảnh sRGB sang linear, lấy luminance `Y = 0,2126R + 0,7152G + 0,0722B`. Đặt ROI có lưu tọa độ cho mặt cổng, nền ngay cạnh, mặt băng và món. Ghi median `Y` và chênh lệch từng cặp. Ngưỡng thử ban đầu là `|ΔY| ≥0,12` cho cổng chọn và món đang đọc ở tầm thao tác, rồi xác nhận bằng ảnh grayscale và thử người thật. Chữ chính trong HUD nhắm tương phản ít nhất 4,5:1. Đo ngay tại nền composited sau grade.
- **Silhouette 30 m.** Ở FOV dọc 45° và 720 px chiều cao, một vật rộng 1 m ở tâm ảnh và view depth 30 m chiếm xấp xỉ **29 px** trước khi chiếu nghiêng. Vì hình khối thực hẹp hơn và góc nhìn làm co một số trục, dùng ảnh raster thật để xác nhận nét nhận dạng chính **≥18 px** như đặc tả. Cho người review gọi tên máy và chỉ đúng cổng với ảnh xáo trộn, không nhãn. Mốc đề xuất **≥90%** đoán đúng loại máy và hướng cổng trong nhóm ảnh chuẩn. [Quy ước 30 m của Phase 1](docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md:415)
- **Hiệu năng.** Warm up ít nhất 20 giây, lấy ba lượt 30 giây mỗi tình huống, kiểm phone lại sau khoảng 10 phút tải liên tục. Ghi GPU p50/p95, frame p95, CPU JS p95, frame có số calls tối đa, triangles theo pass, resolution thực và `compactMs`/`layoutMs`. `__perf` hiện trả GPU median và calls trung bình, nên bổ sung thống kê p95/max vào harness nghiệm thu. Dùng `EXT_disjoint_timer_query_webgl2` bất đồng bộ, loại mẫu disjoint, ghi số mẫu hợp lệ. Nếu extension không có, báo GPU ms là chưa đo và dùng trace GPU theo thiết bị để xác minh. Đếm cả shadow, post, offscreen pass và main scene. Đo frame cập nhật bóng riêng. [PerfProbe.tsx](components/world/fx/PerfProbe.tsx:74) · [Timer query WebGL2](https://developer.mozilla.org/en-US/docs/Web/API/EXT_disjoint_timer_query_webgl2)
- **Đọc nguyên nhân bằng A/B.** Lưu `baseline`, `geometry + light`, `+ contact`, `+ fog/grade`, `+ VFX/post`. Nếu thấy sương đẹp hơn nhưng mất dấu cổng, sửa giới hạn sương trên sân. Nếu nhìn đẹp khi dừng nhưng còn nhấp nháy khi pan, kiểm alpha/mip, chevron và ranh LOD trước khi tăng AA. Giữ clip trước/sau chạy cùng đường camera để thấy băng, món và biểu tượng có đứng đúng quan hệ qua thời gian.

### Checklist nghiệm thu

- [ ] Phân biệt được các họ máy và hai loại cổng trong ảnh 30 m, grayscale và bốn hướng xoay.
- [ ] Theo được tuyến chính và tìm được nút tắc ở cả góc xây và mặt bằng. Nhãn không che cổng đang thao tác.
- [ ] Đặt, xoay, nối và giao hàng giữ đúng footprint, anchor và tick. Preview, trạng thái đã chốt và lỗi phân biệt được.
- [ ] Pan qua đường biên chunk và đổi DRS không làm tuyến đứt, viền lóe hoặc dấu hàng kéo đuôi. Cây và bóng đồng bộ khi có gió.
- [ ] Hai đảo có bảng màu và chiều sâu riêng, cùng quy ước tín hiệu. Skin, decal, silhouette và HUD là thiết kế gốc của dự án.
- [ ] Giảm chuyển động giữ nguyên thông tin thao tác. Clip xây liên tiếp, ×10 và máy đồng bộ đạt tiêu chí chớp trên ảnh ghép cuối.
- [ ] Iris Xe qua **≤12 ms GPU p95 và ≤150 calls**, phone thật qua **≤80 calls** và **≤33 ms frame p95** ở workload chuẩn. Kết quả ×16 và ngân sách GPU phone được ghi kèm cấu hình và resolution thật.

**Checkpoint đầu tiên:** tự tay đặt một Lò ép Vòm U vào cảnh mẫu, khóa camera ở 30 m và chụp hai khung chỉ khác nhau ở ánh sáng và bóng tiếp xúc. Trước khi bật bóng, dự đoán cạnh nào giúp đọc chữ U và vùng nào cần tối để máy đứng trên sàn. Nếu hai khung đã cho thấy sự khác biệt ở đúng các vị trí đó, bạn có một chuẩn để duyệt các máy còn lại và một mốc rõ để quyết định hiệu ứng nào đáng thêm.