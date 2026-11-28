# Thư khố bỏ hoang — Báo cáo nghiên cứu thiết kế cho Thế giới Toán

**Đề xuất trung tâm:** Biến Thư khố thành nơi lưu những khả năng bị loại khỏi hồ sơ chính thức. Một tổ 2–4 người bước qua cửa kho dụng cụ và thấy cả sân vận động. Bảng điện báo đã sơ tán đủ người. Máy kiểm vé vẫn ghi nhận một người bên trong. Tổ có thể trở về an toàn, hoặc chứng minh hồ sơ sai và mở một lối mà bản đồ chính thức đã xoá. Cả hai kết quả đều kết thúc chuyến đi. Chỉ kết quả thứ hai thay đổi số phận người bị bỏ sót.

**Quyết định sản xuất:** Dùng **Vụ ghế 24** làm lát cắt ba tuần. Vụ này có một sân vận động nhìn thấy được từ đường hầm, hai trạm với dữ liệu khác nhau, một quy luật lặp có thể thử và hai kết thúc. Dấu hiệu thành công là học sinh tự chỉ cho nhau thấy *vì sao* bảng điện sai, rồi dùng điều vừa hiểu để đổi đường đi.

**Căn cứ từ repo.** Hai kế hoạch và mã hiện hành cho thấy Thư khố đã có mô-đun 4 × 4 × 3,2 m, lưới hành lang bất biến, bố cục theo tầng B1–B10, lightmap, đèn pin, ô ngập và năm trang Hồi âm. `lib/world/archiveLayout.ts` lưu tầng hiện tại ở cấp mô-đun. `ArchiveScene.tsx` giữ epoch đổi ô cục bộ. `ArchiveExtras.tsx` lưu tiến độ trang trong `localStorage` và tính sự hiện diện của Người thủ thư từ camera máy đang chơi. `realtime/server.mjs` có phòng tối đa 40 người, snapshot vị trí 10 Hz và tiền lệ phiên Vault có trạng thái phía server. Tổ Thư khố, ping và chat nhanh vẫn là phạm vi cần làm theo kế hoạch co-op. Điều này quan trọng vì hai client có thể thấy cùng một lưới cơ sở mà vẫn có trạng thái phòng, chứng cứ và nhân vật khác nhau. `docs/ai-reviews/archive-real/PLAN.md` · `docs/ai-reviews/coop-chat/PLAN.md` · `lib/world/archiveLayout.ts` · `components/world/scene/archive/` · `realtime/server.mjs`

Tôi đã xem ảnh lưu của sảnh, hành lang tối, Người thủ thư và ô ngập. Trần thấp, cột lặp và vùng sáng đứt quãng đã tạo được cảm giác có một nơi rộng hơn tầm nhìn. Trong ảnh tối, lối đi và nền đen dễ nhập vào nhau. Vì vậy, mỗi khu mới cần **một mốc nhận đường dễ đọc và một chi tiết bất thường có thể kiểm chứng**. Các số hiệu năng dưới đây lấy từ những lần đo ghi trong repo. Các mục tiêu cho bản mở rộng là tiêu chí thử nghiệm, chưa phải kết quả chạy bản mới. `docs/ai-reviews/archive-real/shots/10-entrance.jpg` · `docs/ai-reviews/archive-real/shots/12-dark-torch.jpg` · `docs/ai-reviews/archive-real/shots/15-presence.jpg` · `docs/ai-reviews/archive-real/shots/19-flooded-corridor.jpg`

## 1. Phân tích nguồn và mẫu thiết kế chuyển giao

### SCP, Backrooms và Doctor Who

| Nguồn | Điều tạo sức hút | Quyết định cho Thư khố |
|---|---|---|
| **SCP Wiki — hồ sơ, quy trình, Object Classes** | Giọng hành chính bình tĩnh khiến điều bất khả có vẻ từng được quan sát và quản lý. Một phụ lục sửa quy trình có thể kể cả một sự cố. Các lớp như Safe, Euclid và Keter chủ yếu nói về độ khó quản thúc, nên một vật nguy hiểm vẫn có thể dễ quản thúc nếu quy tắc ổn định. | Mỗi biên bản có **dấu hiệu → phép thử → kết quả → giới hạn áp dụng**. Nhãn của Thư khố mô tả trạng thái kiểm chứng, như *Đã lặp lại*, *Còn tranh chấp*, *Chưa thử*. Vết sửa trên một sơ đồ đáng đọc hơn thanh độ nguy hiểm. [Hướng dẫn viết SCP](https://scpwiki.com/how-to-write-an-scp) · [Object Classes](https://scpwiki.com/object-classes) |
| **SCP-087; SCP: Containment Breach; SCP: Secret Laboratory** | SCP-087 tăng sức nặng bằng nhật ký đi xuống, khoảng cách và những điều người quan sát chưa giải thích được. *Containment Breach* biến quy tắc của dị thể thành thao tác sinh tồn. *Secret Laboratory* làm cùng một cơ sở có ý nghĩa khác nhau đối với từng vai, từ đó tạo chuyện khi người chơi gặp nhau. | Mỗi lần quay lại một nơi phải cho thêm phép đo hoặc thay một điều kiện. Chia **góc quan sát và dữ liệu** cho các thành viên. Vụ án tiến lên nhờ ghép phần việc, với mục tiêu chung cho cả tổ. [SCP-087](https://scpwiki.com/scp-087) · [Containment Breach](https://scpcbgame.com/info.html) · [Secret Laboratory](https://en.scpslgame.com/index.php?title=SCP%3A_Secret_Laboratory) |
| **Backrooms — Level 0 và hệ thống level** | Kiến trúc quen thuộc, lặp sai nhịp, kéo dài quá tầm nhìn. Việc tìm dấu hiệu phân biệt hai nơi trông gần như nhau trở thành một phần của khám phá. Các level tạo cảm giác bên ngoài bản đồ còn rất nhiều thứ. | Giữ một đường chuẩn và hai hoặc ba sai lệch có chủ đích. Mỗi khu lớn có một vật liệu, một âm nền và một mốc quay về riêng. Để người chơi nhận ra mình đã quay lại *cùng một chỗ* trước khi hỏi *cái gì đã đổi*. [Level 0](https://backrooms-wiki.wikidot.com/normal-levels-i/level-0) · [Danh mục level](https://backrooms-wiki.wikidot.com/normal-levels-i) |
| **Blink** | Một quy tắc ngắn có thể phát biểu, thử rồi dùng trong tình huống mới. Các thông điệp rời trở thành một cuộc đối thoại khi người xem hiểu cách chúng được tạo ra. | Cấu trúc ba nhịp **thấy dấu vết → dự đoán → thử an toàn**. Cho học sinh dùng kết quả dự đoán để đổi môi trường. Quy tắc nhìn/chớp mắt là điểm tương đồng cần xử lý ở Người thủ thư hiện tại. [Trang tập phim](https://www.doctorwho.tv/stories/blink) · [Weeping Angels](https://www.doctorwho.tv/characters/weeping-angels) |
| **Silence in the Library** | Một thư viện có quy mô phi lý và những giao diện tưởng như đáng tin khiến người xem nghi ngờ cả địa điểm lẫn lời giải thích của hệ thống. | Đặt câu hỏi ngay trong vật thể hữu dụng nhất. Bảng đếm vẫn giúp tìm chứng cứ, đồng thời đang trả lời một câu hỏi khác với câu người đọc tưởng. [Trang tập phim](https://www.doctorwho.tv/stories/silence-in-the-library) |
| **The God Complex** | Một khách sạn quen thuộc với hành lang tự đổi khiến người xem mất niềm tin vào sơ đồ. Nội dung từng phòng tạo cảm giác toàn bộ công trình đang phản ứng theo một nguyên tắc. | Dãy lớp học đổi theo **trạng thái của bài kiểm tra**. Dùng số phòng, tiếng chuông và bảng viết để suy ra quy tắc. Tạo cảm giác bị không gian quan sát qua hành động trong game. [Trang tập phim](https://www.doctorwho.tv/stories/the-god-complex) |
| **Heaven Sent; Outer Wilds** | Khi không gian và sự kiện lặp lại, người chơi hoặc người xem dần phân biệt được thứ nào đặt lại và thứ nào tích luỹ. Trong *Outer Wilds*, hiểu lịch sự kiện có thể mở lối ngay cả khi trang bị vẫn vậy. | Giới hạn vòng lặp ở một đoạn. Giữ lại mốc đánh dấu và chứng cứ đã ghim. Cho tổ dùng lần lặp sau để thử một biến khác, với lối tắt trở về khi đã hiểu. [Heaven Sent](https://www.doctorwho.tv/stories/heaven-sent) · [Mobius Digital — Outer Wilds](https://www.mobiusdigitalgames.com/outer-wilds.html) |
| **Midnight** | Việc lặp lời làm lung lay khả năng xác định ai phát ngôn trước, và nhóm bắt đầu nhầm giữa lời được nghe với bằng chứng. | Máy phát thanh có thể lặp **mã tín hiệu đã định sẵn**, dưới định danh hệ thống và trên kênh riêng. Tổ kiểm mốc giờ, nguồn và thứ tự. Giao tiếp thật của bạn chơi luôn có dấu nguồn rõ ràng. [Trang tập phim](https://www.doctorwho.tv/stories/midnight) |
| **TARDIS và không gian lớn hơn bên trong** | Một ngưỡng cửa đủ để thiết lập kỳ vọng kích thước, rồi một góc nhìn rõ ràng đủ để phá kỳ vọng đó. | Cho thấy tủ dụng cụ nông, có cửa hậu và vạch thước bên ngoài. Bước qua cửa, người chơi nghe âm vang trước khi nhìn thấy khán đài. Dùng một lần chuyển vùng sau góc khuất, với hình dáng và âm thanh riêng của Thư khố. [TARDIS](https://www.doctorwho.tv/characters/the-TARDIS) |

### Trò chơi tham chiếu

| Tác phẩm | Bài học thiết kế dùng được |
|---|---|
| **Control** | Biển chỉ dẫn và kiến trúc công sở giúp một nơi phi lý vẫn có trật tự. Cho mỗi cánh Thư khố một hệ biển, một kiểu bàn giao hồ sơ và một đường nhìn chính. [Remedy](https://www.remedygames.com/games/control) |
| **Return of the Obra Dinn; Her Story** | *Obra Dinn* bắt người chơi gắn định danh với sự kiện và số phận. *Her Story* biến từ khoá người chơi tự nghĩ ra thành cách tiếp cận chứng cứ. Dùng phiếu kết luận có nhiều trường và một danh mục nhỏ tra được theo số ghế, mốc giờ, nguồn. [Lucas Pope](https://obradinn.com/) · [Her Story](https://store.steampowered.com/app/368370/Her_Story/) |
| **Inscryption; The Exit 8** | *Inscryption* khiến căn phòng quanh bàn có thể trở thành một phần của câu đố. *The Exit 8* cho người chơi luyện so sánh với một đường chuẩn. Trong Thư khố, một mẩu giấy nằm sai ngăn cần dẫn đến phép thử có thể giải thích được. [Inscryption](https://store.steampowered.com/app/1092790/Inscryption/) · [The Exit 8](https://store.steampowered.com/app/2653790/The_Exit_8/) |
| **Lethal Company; Phasmophobia** | Phân việc ngoài hiện trường và ở trạm quan sát tạo ra hai trải nghiệm có giá trị cho cùng một vụ. Công cụ đo hữu ích khi mỗi dụng cụ chỉ trả lời một phần câu hỏi. Cho trạm quan sát có việc đo và đối soát, cùng quyền đổi vai giữa chuyến. [Lethal Company](https://store.steampowered.com/app/1966720/Lethal_Company/) · [Phasmophobia](https://store.steampowered.com/app/739630/Phasmophobia/) |
| **Escape Simulator; Myst** | Vật thể trong phòng vừa là trang trí, vừa cho biết thứ gì từng được vận hành ở đây. Một thiết bị dễ hiểu hơn khi người chơi thử được một bộ phận trước khi phải hiểu cả hệ. Đặt bản mẫu hoạt động ngay trong sảnh. [Pine Studio](https://store.steampowered.com/app/1435790/Escape_Simulator/) · [Cyan](https://cyan.com/games/myst/) |
| **Keep Talking and Nobody Explodes; We Were Here** | Thông tin bất đối xứng khiến người chơi phải thống nhất cách mô tả hình, hướng và số. Cho tổ gửi thẻ gồm biểu tượng, mã ngắn và giá trị, rồi dùng phản hồi “Đã đối chiếu” để xác nhận cùng hiểu một thứ. [Steel Crate Games](https://keeptalkinggame.com/) · [Total Mayhem Games](https://totalmayhemgames.com/games/we-were-here/) |
| **Portal 2 co-op** | Hai người cùng làm được một động tác mới nhờ vị trí và thời điểm khác nhau. Một lần thử nhanh giúp cả hai sửa mô hình trong đầu. Ưu tiên hai hành động bổ sung, như đổi tuyến ở trạm và xác nhận ngoài hiện trường, với tín hiệu rõ cho từng bên. [Valve](https://store.steampowered.com/app/620/Portal_2/) |
| **Professor Layton; Ace Attorney** | Layton cho từng bài có tình huống dễ kể lại và nấc gợi ý. *Ace Attorney* làm lời khai có nghĩa đến khi vật chứng được đặt đúng vào mâu thuẫn. Cho người chơi chọn **phát biểu cụ thể** cần phản bác rồi ghim chứng cứ. [LEVEL-5](https://www.laytonseries.com/curiousvillage/uk/) · [Capcom](https://news.capcomusa.com/2019/02/27/phoenix-wright-ace-attorney-trilogy-comes-to-your-favorite-platform-beginning-april-9th/) |
| **Kentucky Route Zero** | Công trình dịch vụ vắng người, lời kể vụn và dấu vết đời thường đủ tạo cảm giác một nơi từng có người sống. Dùng giấy trực, ghế nhựa và thông báo đổi ca để kể chuyện bằng vật dụng quen thuộc. [Cardboard Computer](https://kentuckyroutezero.com/) |

### Sở hữu trí tuệ và lựa chọn mỹ thuật

- **Nếu dùng nguyên văn bản SCP:** Xác minh trang, tác giả và giấy phép của từng thành phần. Khi phát hành, giữ thông báo bản quyền và giấy phép, ghi tên tác phẩm nếu có, tác giả hoặc bên được chỉ định, nguồn, và gắn liên kết CC BY-SA 3.0 theo cách hợp lý với bản phát hành. Dịch, sửa lời hoặc chuyển một bài thành nội dung chơi là các trường hợp cần xét như bản chuyển thể. Ghi rõ thay đổi và phát hành phần chuyển thể theo CC BY-SA 3.0 hoặc lựa chọn tương thích mà điều khoản cho phép. Giấy phép cho phép sử dụng thương mại và người nhận có quyền sao chép, sửa hoặc phân phối lại theo điều khoản. Tránh điều khoản bổ sung hoặc biện pháp kỹ thuật làm mất các quyền đó. Một tập hợp tác phẩm độc lập và một bản chuyển thể tích hợp có phạm vi ShareAlike khác nhau. Việc đặt một trích đoạn độc lập trong phần tư liệu tự nó chưa quyết định giấy phép toàn bộ game hay engine. Nếu dùng SCP làm cốt truyện, nhân vật hoặc thế giới của game, cần rà phạm vi tác phẩm phái sinh trước khi phát hành. [SCP Licensing Guide](https://scpwiki.com/licensing-guide) · [Toàn văn CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/legalcode)
- **Tên, định danh và tài sản:** Một ý tưởng, một cụm từ ngắn, một nhân vật có mô tả cụ thể, một logo và một ảnh có thể đặt ra các vấn đề quyền khác nhau. Đưa tên Foundation, số hiệu của một SCP cụ thể và tiểu sử của nó vào game là lựa chọn chuyển thể cần rà nguồn và quyền. Logo, dấu hiệu nhận diện và khả năng gây hiểu nhầm về liên kết cũng cần rà riêng. Ảnh cũ trên SCP-173 là ngoại lệ nổi tiếng. Wiki có quyền hạn chế đối với ảnh điêu khắc đó và không cấp quyền thương mại qua giấy phép của phần văn bản. Với Backrooms, kiểm tra riêng từng wiki và tài sản nếu có ý định tái sử dụng. [SCP Licensing Guide](https://scpwiki.com/licensing-guide) · [SCP Image Use Policy](https://scpwiki.com/image-use-policy) · [U.S. Copyright Office — ý tưởng và tên](https://www.copyright.gov/help/faq/faq-protect.html)
- **Doctor Who:** Dùng vòng lặp, không gian bất tương xứng và quy tắc quan sát ở cấp ý tưởng. Chọn tên, biểu tượng, hình dáng, hiệu ứng cửa, thoại và âm thanh mới. Người thủ thư hiện tại đã có điểm trùng dễ nhận ra với Weeping Angels và SCP-173 vì nhân vật chỉ di chuyển khi không bị nhìn. Kế hoạch yêu cầu cả tổ nhìn giữ nhân vật đứng yên sẽ làm điểm trùng nổi hơn. Đề xuất đổi điều kiện xuất hiện sang **khi một thay đổi hồ sơ được xác nhận**, đổi dáng thành người kiểm sổ đeo thẻ giấy, và để nhân vật chỉ nơi xuất xứ của một bằng chứng. Cửa hiện gọi là SCP trong repo nên xuất hiện với tên **Cửa bàn giao** và ký hiệu của cơ quan hư cấu. [BBC Studios — Copyright](https://www.bbcstudios.com/copyright) · [Weeping Angels](https://www.doctorwho.tv/characters/weeping-angels) · [SCP-173](https://scpwiki.com/scp-173)

## 2. Thế giới, lore và các kết thúc

### Vì sao Thư khố tồn tại

**Phòng Đối soát** từng nhận hồ sơ từ các nơi mà nhiều người nhớ cùng một sự kiện theo những cách không tương thích. Họ dựng phòng đọc, nhà ga, trường học và sân vận động *bên trong kho* để lưu cả hiện trường của những lời kể bị loại. Một cửa có thể dẫn tới một công trình vì kho lưu **quan hệ giữa các nơi**. Hai nơi được kẹp chung vào một hồ sơ có thể nằm cạnh nhau, dù kích thước và sơ đồ xây dựng bên ngoài không cho phép.

Sau một sự cố, quy trình mới chỉ giữ những gì biểu mẫu có thể xác nhận. Các trường hợp thiếu dữ liệu bị đóng dấu “đã xử lý”. Thư khố vẫn giữ được chúng, nhưng các tuyến đi tới đó biến mất dần khi báo cáo được đóng. Vết nứt của thế giới đến từ một thao tác hành chính rất quen: **một ô trống bị coi là số 0**.

| Phe hoặc NPC | Muốn gì | Cách người chơi gặp họ |
|---|---|---|
| **Phòng Đối soát** | Khép những hồ sơ quá tải và giữ lối công cộng an toàn. Quy trình cũ có ích trong nhiều tình huống, nhưng cách tổng hợp đã bỏ qua người không có lượt quét hợp lệ. | Thông báo đóng tuyến, sổ bảo trì, cửa có điều kiện mở rõ ràng. |
| **Tổ Ghi Biên** | Giữ cả những trường hợp chưa khớp để người đến sau còn kiểm tra được. | Năm trang Hồi âm, chú thích lề, máy ghi âm của nhân viên trực. Một vài chú thích là giả thuyết chưa được kiểm tra. |
| **Người thủ thư** | Lưu vết nguồn gốc của mỗi thay đổi. Khi một hồ sơ được đối soát, nhân vật mang phiếu về nơi nó được lập. | Dáng người đứng xa, thẻ giấy mới và một ngăn hồ sơ vừa mở. Nhân vật báo hệ thống đã ghi nhận việc tổ làm. |
| **Người giữ vé số 24** | Ra khỏi sân vận động với tên mình còn trong sổ. | Cuống vé, nhịp phản hồi ở trạm 12 và một câu cảm ơn ngắn sau khi tuyến mở. Dùng mã nhân vật hư cấu. |

### Cách kể và cú lật

Ba tầng thông tin phục vụ ba kiểu người chơi. **Nhìn từ xa** thấy bảng điện, ghế số 24 và một đèn gọi còn sáng. **Tương tác** cho thẻ hai dòng gồm giá trị, giờ và nguồn. **Mở hồ sơ** cho phép xem bản sửa, nghe khoảng 10–20 giây âm thanh có phụ đề, hoặc tra phép thử tương ứng. Thẻ quan trọng luôn có bản chữ thuần đọc được trên điện thoại. Mẩu lore tuỳ chọn có thể làm phong phú động cơ nhân vật, còn chứng cứ thiết yếu có đường tìm độc lập qua hiện trường.

> **Phiếu tổng hợp sân · 18:08**  
> Đã ghi nhận ra: 23/23.  
> Phạm vi: vé đọc được qua đầu quét.
>
> **Phiếu phát vé · 17:40**  
> Đã phát: 24 vé. Vé 24 nhận tại bàn tay. Chưa đồng bộ vào đầu quét.

Nhân vật ở ghế 24 vẫn gửi được tín hiệu **sau** khi tuyến công cộng bị đóng. Cú lật nằm ở mẫu số: bảng hiển thị đã hoàn thành trong tập vé đầu quét biết đến. Tổ sửa định nghĩa của tập cần sơ tán bằng dữ liệu phát vé và kiểm tra trạng thái người còn lại. Thao tác đó khôi phục quyền mở tuyến dịch vụ. Người chơi nhìn thấy thế giới đổi ngay khi bảng điện hiện “23/24”, rồi thấy dòng cuối được cập nhật khi ghế 24 thực sự qua cửa.

| Kết thúc | Điều kiện trong game | Hệ quả nhìn thấy |
|---|---|---|
| **Khép sổ** | Tổ chọn trở về qua tuyến an toàn trước khi hoàn tất đối soát. | Tổ giữ chứng cứ đã thu. Biển ở sảnh ghi “Còn một tín hiệu chưa xác minh”. Có thể mở lại vụ. |
| **Mở tuyến 24** | Chỉ ra mẫu số thiếu vé, xác thực tín hiệu sau giờ đóng và thử thành công tuyến dịch vụ. | Cửa mở, người giữ vé đi qua, bảng chuyển thành 24/24. Phiếu sửa xuất hiện ở quầy sảnh. Đây là kết thúc thứ hai của lát cắt. |
| **Giữ cả hai bản** | Trong bản mở rộng, chứng minh được báo cáo nào hợp lệ trong phạm vi nào và hai tuyến sơ tán đều cần cho các nhóm khác nhau. | Tổ lưu cả bảng gốc lẫn bản sửa với phạm vi ghi rõ. Lịch sử hai nhánh vẫn đọc được và cả hai đường được giữ mở. |

Về dài hạn, câu hỏi đạo đức là *ai được tính, và điều gì xảy ra khi một hệ thống thay đổi đơn vị đếm*. Các kết thúc mở bằng bằng chứng và hành động trong thế giới. Tổ có thể chọn dừng ở mức hiểu hiện tại, với kết thúc được báo rõ trước khi xác nhận rời đi.

## 3. Cấu trúc bản đồ lớn và cách dựng

### Sảnh, cánh và tầng sâu

```mermaid
flowchart TD
    X["Thế giới Bất Khả"] --> H["B1 · Sảnh và lưới hành lang"]
    H --> A["B2–B3 · Trường học và sân vận động"]
    H --> B["B4–B5 · Danh mục, phòng đọc và đài thiên văn"]
    H --> C["B6–B7 · Nhà ga, phòng quan sát và khu gương"]
    A <--> C
    B <--> C
    C --> D["B8–B10 · Kim Toà, sảnh cầu thang và kho hồ sơ gốc"]
    D --> H
```

**Sảnh là chỗ hẹn; cánh là nơi điều tra; tầng sâu là nơi thử kết luận.** Vụ đầu giữ nguyên cảm giác đi sâu bằng một hành lang và một ngưỡng cửa lớn. Toàn bộ bản mở rộng có thể dài hơn nhờ đường nối chéo, lối tắt đã khám phá và bản đồ riêng từng cánh. Trong một lượt chơi, tổ chỉ cần hiểu một phần. Bảng sơ đồ ghi được “đã đi qua”, “nghe kể” và “cạnh đổi theo pha”.

Lưới hiện tại có hàng hoặc cột chia hết cho 3 luôn mở, với phòng mở bám vào lưới. Tiếp tục dùng nó làm lớp dẫn đường. Với vùng soạn tay, kiểm khả năng về mốc an toàn từ mọi trạng thái có thể đạt tới, bao gồm cửa một chiều, đổi pha và mất thành viên. Mốc khoảng **0,593** nói về xác suất chiếm ô trong mô hình thấm điểm độc lập trên lưới vuông vô hạn. Nó hợp với thẻ đọc thêm hoặc một máy mô phỏng nhỏ. Tính liên thông của Thư khố đến từ lưới được bảo đảm mở và cách gắn các phòng. Đồ thị liên thông cũng chưa đủ bảo đảm một câu đố khả giải khi có điều kiện vật phẩm, hướng cửa và thời gian. [Newman & Ziff — nghiên cứu thấm điểm](https://arxiv.org/abs/cond-mat/0005264)

### Danh mục 18 khu

| Khu | Móc rờn rợn và quy luật | Việc làm cùng nhau và thứ tìm thấy | Dựng trong ngân sách |
|---|---|---|---|
| **1. Sảnh ô cửa trăng** | Đồng hồ đứng yên, sổ trực vẫn nhận phiếu. Chọn một mốc bất biến trên bản đồ. | Một người đặt mốc, người kia xác nhận đường trở lại. Nhận bộ ghi chép và thẻ tuyến. | Sảnh hiện có, thêm quầy và một atlas biển chỉ dẫn. |
| **2. Lưới kệ và giếng thang** | Hai kệ giống nhau đổi vị trí so với vạch phấn, hành lang chuẩn đứng yên. | Người dẫn tuyến kiểm giao điểm, người dò phòng mang Hồi âm. | Mô-đun 4 m hiện có. Cố định ô chứa chứng cứ của vụ. |
| **3. Sân vận động ghế 24** | Bảng hiện 23/23, một ô gọi còn sáng. Đối chiếu tập vé phát và tập vé quét. | Trạm nhìn toàn sân, hiện trường tới trạm 12. Tìm cuống vé 24 và bảng ghi giờ. | Sân chơi được khoảng 24 × 36 m trong đường bao **cảm nhận** khoảng 100 × 70 m. Dùng hai cung khán đài, dãy ghế instanced gần, silhoutte xa, mặt cỏ và sương. |
| **4. Dãy lớp học lặp** | Cửa 11A luôn trả về 11A, nhưng bảng và chuông tiến pha. Dùng chu kỳ và số dư. | Một người ghi chuỗi, người kia thử cửa đúng pha. Nhặt phấn và thời khoá biểu. | Một lớp và một hành lang, đổi bảng, decal và ánh sáng theo pha. |
| **5. Phòng thi bỏ trống** | Bảng thông báo tự thêm một dấu khi một nhóm ghế được đăng ký. | Kiểm thử trường hợp biên và thứ tự thao tác. Nhặt bảng trạng thái ghế. | Bàn ghế instanced, mỗi trạng thái hiển thị trên một bảng chung. |
| **6. Phòng đọc ngập** | Nước đứng yên nhưng dấu ướt chỉ đúng các bệ thuộc một tuyến. | Người đọc thang mực, người đặt dấu qua bệ. Nhặt thước và bản đồ mực nước. | Mặt nước phẳng, normal cuộn rất nhẹ hoặc tĩnh, hình phản chiếu nướng sẵn. |
| **7. Danh mục vô tận** | Hai ngăn trùng nhãn dẫn tới hai thời điểm khác nhau. | Ghép khoá *khu + mã + phiên bản* từ hai nửa mục lục. Tìm thẻ đục lỗ. | Một dãy tủ lặp, chỉ vài ngăn tương tác, phông tủ xa tĩnh. |
| **8. Đài thiên văn** | Bầu trời quay nhưng một điểm luôn giữ quan hệ với mốc dưới sàn. | Một bạn đọc hướng, bạn kia quay vòng chia độ. Tìm tấm hướng vectơ. | Vòm bán cầu, atlas sao và nét emissive; một thiết bị quay ở gần. |
| **9. Kim Toà** | Loa đọc hai lời khai trái nhau từ cùng một biểu mẫu. | Một người chọn phát biểu, người khác ghim chứng cứ phản bác. Nhận phiếu sửa. | Một trục nhìn từ bàn nhân chứng lên bục; ghế instanced, phụ đề DOM. |
| **10. Nhà ga dưới kho** | Bảng giờ liệt kê một chuyến đang “đến” ở hai sân ga. | Đối chiếu chu kỳ, tuyến và điều kiện đổi sân. Lấy bảng giờ và thẻ soát vé. | Một mép ke ga render đầy đủ; đường ray mất hút, đầu tàu tĩnh hoặc bóng chiếu xa. |
| **11. Phòng quan sát** | Giống một khu chăm sóc yên tĩnh, nhưng máy đang theo dõi vật thể vô tri. | Một người chọn mẫu trong tủ, người kia đọc bảng ngưỡng và độ tin cậy. Tìm máy đo sai lệch. | Rèm, kính mờ, đèn bàn và các hộp mẫu. Nội dung dùng dụng cụ, đồ vật và biểu đồ. |
| **12. Sảnh cầu thang Escher** | Thấy cầu thang “lên” trên bức tường, nhưng mỗi chiếu nghỉ có toạ độ riêng. | Hai người báo đầu–cuối cạnh, dựng đồ thị có hướng. Tìm bản in mặt cắt. | Cầu thang trưng bày gộp mesh. Cầu thang đi được nối bằng chiếu nghỉ khuất để chuyển vùng. |
| **13. Cánh gương** | Tấm phản chiếu ghi nhãn trái–phải sai ở đúng một vị trí. | Hai góc nhìn kiểm phép đối xứng qua mốc cố định. Nhặt tấm lưới trong. | Cửa kính mờ và bản sao tĩnh có vùng nhìn hẹp; vùng soi chỉ cần hai phiên bản đạo cụ. |
| **14. Kho dụng cụ lớn bên trong** | Vỏ ngoài sâu hai mét, vạch thước bên trong tiếp tục sang một quảng trường. | Một người đọc số đo ngoài, người kia ghim số đo trong. Tìm sơ đồ kho và cửa phụ. | Ngưỡng gấp góc, chuyển khu đã tải; một khung cửa chung nối hai vùng riêng. |
| **15. Hành lang trước tiếng chuông** | Mỗi lần quay lại, bảng vết đo cùng giờ, nhưng dấu người chơi đặt vẫn còn. | Dự đoán pha tái diễn, một bạn giữ mốc và một bạn thử nhánh. Tìm băng ghi một chu kỳ. | Một đoạn đi lặp, thay decal và trạng thái cửa, dùng lại toàn bộ hình học. |
| **16. Trạm phát thanh** | Loa đọc lại mã cũ khi máy gửi đang tắt. | Một người chọn tín hiệu, một người so dấu giờ nhận. Nhận máy ghi và bảng mã. | Một phòng nhỏ, bảng chữ và âm thanh ngắn; loa đặt theo vị trí. |
| **17. Kho mặt cắt** | Bản in của cùng căn phòng có hai cao độ sàn. | Ghép vectơ dịch chuyển hoặc chọn lát cắt đi qua các mốc. Tìm phiếu toạ độ. | Hình khối lớn, vật liệu ít, mặt cắt hiển thị trên bảng 2D. |
| **18. Kho hồ sơ gốc** | Hai bản ghi hợp lệ tồn tại song song, nhưng mỗi bản xoá một tuyến. | Tổ thử hai sơ đồ, phản biện rồi quyết định giữ tuyến nào hoặc giữ cả hai. Nhận biên bản vụ. | Dùng lại quầy, bảng và giếng thang. Chuyển đổi một vài biển và cửa để biểu hiện hậu quả. |

### Một sân vận động lớn có thể vừa ngân sách thế nào

Đặt khoảnh khắc mở cảnh ở đầu hầm cầu thủ. Bức tường sau khuất nốt sảnh nhỏ, âm vang mở rộng, rồi bảng điện và một góc khán đài xuất hiện trong cùng khung hình. Cho phép đi tới đường chạy, trạm 12 và một phần khán đài. Lưới, lan can, tường bê tông và độ cao tạo biên tự nhiên. Lớp ghế gần giúp đọc đúng tỉ lệ người. Ghế xa chỉ cần các dải hàng, khe tối và một vài đường cầu thang. **Giữ bảng điện, cầu thang thoát và vạch dẫn sáng lâu hơn phần nền** để người chơi vẫn suy luận được khi sương che xa.

| Khoản môi trường sân, tính theo khung xấu nhất | Trần đề xuất |
|---|---:|
| Hầm, sàn, kết cấu gần và mặt sân | 14 draw calls |
| Khán đài gần và ghế instanced | 12 |
| Lớp xa, đường bao và nền | 6 |
| Bảng điện, biển hướng, dấu vết nhìn được | 7 |
| Đạo cụ và chứng cứ tương tác | 5 |
| Lượt đổ bóng môi trường được giữ lại | 8 |
| Dự phòng tại ngưỡng chuyển vùng | 8 |
| **Tổng** | **60** |

Cách chia này là ngân sách thiết kế. Instancing tiết kiệm khi hình học và vật liệu dùng chung. Chia theo cụm không gian để cull tốt, bởi một cụm quá rộng vẫn có thể còn trong frustum khi phần lớn ghế ở ngoài tầm nhìn. Giữ lightmap cho kiến trúc, ánh sáng tĩnh giả lập cho đồ động, và tối đa một đèn pin có bóng gần ở cấu hình đủ sức. Đèn đồng đội dùng vệt nhẹ không bóng với số lượng giới hạn. Tải trước vùng kế bên, đổi vùng sau ngưỡng khuất, cắt cụm ngoài vùng quan sát và dùng collider hộp cho đồ nền. Sương hỗ trợ che đường biên hình ảnh, còn culling và việc tháo cảnh mới giảm phần phải gửi đi vẽ. [three.js — InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) · [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html)

Mốc đo đã lưu cho bản `mid` sau tối ưu là khoảng **51–54 FPS**, CPU **13–14 ms**, **80–102 draw calls toàn khung**, ở 1094 × 615 trên Iris Xe. Vòng phát triển sau có mẫu đo dính biên dịch shader, nên cần đo lại. Khi kiểm sân, ghi riêng môi trường, avatar, bóng và hậu kỳ, rồi đo tổng thời gian CPU/GPU ở khung nhìn xấu nhất. Tách lần vào lạnh khỏi lượt chạy đã làm nóng shader. Các bước giảm tải đầu tiên là giảm số VRM hiển thị gần, tắt AO động ở cấu hình cơ sở và thay bóng đèn pin bằng vùng chiếu giả ở điện thoại. `docs/ai-reviews/archive-real/PLAN.md` · `components/world/scene/archive/ArchivePost.tsx`

## 4. Vật phẩm, công cụ và loadout

Một công cụ mạnh cho học sinh **thêm phép quan sát**. Ví dụ, UV lộ dấu sửa, còn máy ảnh đóng băng con số tại một thời điểm. Chọn một công cụ có ích hơn tích luỹ cấp độ. Một số vật dưới đây là thiết bị mượn ngay tại phòng, giúp giữ kho đồ gọn.

| Công cụ | Cơ chế | Dùng cùng nhau và kiến thức |
|---|---|---|
| **1. Đèn pin chùm hẹp** | Soi chữ và dấu ở xa với vệt sáng nhỏ. | Bạn báo mốc, người soi gửi thẻ. Liên hệ hướng và góc nhìn. |
| **2. Tấm tán sáng** | Mở rộng vùng soi ở gần, cho thấy nhiều mốc cùng lúc. | So sánh phủ rộng với tầm xa, kiểm hướng cùng bạn. |
| **3. Đèn UV** | Lộ mực đánh dấu phiên bản và nét sửa trên vật thể có tương tác. | Một người soi, người kia đối chiếu bản in. Liên hệ dữ liệu chồng lớp. |
| **4. Máy ghi âm** | Ghim đoạn âm dựng sẵn kèm dấu giờ và phụ đề. | So pha tiếng chuông hoặc thứ tự tiếng báo; đo chu kỳ. |
| **5. La bàn sai lệch** | Chỉ hướng tăng của chỉ số sai lệch gần nhất. | Hai điểm lấy mẫu giúp suy ra vùng cần tìm. Liên hệ vectơ và hướng biến thiên. |
| **6. Thẻ truy cập theo dư** | Chọn đúng lớp dư để trạm đọc. | Một người đọc chu kỳ, một người đưa giá trị. Số học mô-đun. |
| **7. Mảnh sơ đồ** | Mở thêm điểm và cạnh đã được vẽ ở một thời điểm. | Ghép hai mảnh và phân biệt cạnh có hướng. Đồ thị. |
| **8. Phấn** | Đặt dấu chọn sẵn, số lượng ít, hiện cho tổ. | Kiểm vị trí có giữ nguyên qua vòng lặp. Bất biến. |
| **9. Máy ảnh chứng cứ** | Ghim cảnh dựng sẵn từ đối tượng hợp lệ, kèm mã và giờ. | So bảng trước/sau mà không cần đứng cùng chỗ. Nguồn và phiên bản dữ liệu. |
| **10. Máy đo sai lệch** | Trả chỉ số hoặc khoảng giá trị tại một mốc. | Hai bạn lấy mẫu cùng pha và so với mẫu đối chứng. Sai số và biến kiểm soát. |
| **11. Dây dẫn đường** | Nối hai beacon đã đặt thành đường về hiển thị trên sơ đồ. | Một người đặt mốc đầu, một người giữ hướng. Đường đi và khoảng cách. |
| **12. Thước tầm xa** | Đo giữa các điểm được xác định trên đạo cụ. | Đối chiếu kích thước trong/ngoài. Tỉ lệ và đơn vị đo. |
| **13. Đồng hồ bấm mốc** | Ghi giờ pha do phiên cung cấp. | Một bạn bắt đầu, một bạn xác nhận lúc chuông đổi. Dãy thời điểm và sai số. |
| **14. Vé giấy** | Chứng cứ có trường mã, nơi cấp và phiên bản. | Ghép vé với danh sách phát hoặc quét. Phép hiệu hai tập hợp. |
| **15. Tấm lưới trong** | Chồng hệ trục lên bảng hoặc bản vẽ. | Một bạn định gốc, một bạn đọc điểm và hướng. Toạ độ, vectơ. |
| **16. Bộ lọc ký hiệu** | Cho đọc từng lớp chữ hoặc hoa văn, đồng thời có bản văn bản. | Lấy giao hai tập ứng viên từ hai lớp. Mệnh đề và tập hợp. |
| **17. Gương tay** | Hiện ảnh đã dựng từ góc cố định sau một khe cửa. | Bạn giữ mốc trái–phải, người cầm gương mô tả ảnh. Đối xứng. |
| **18. Máy chép thẻ** | Tạo bản đọc chung của thẻ đã quét, kèm nguồn. | Ghim dữ kiện cho bạn im tiếng hoặc đang ở xa. Sao chép và truy vết dữ liệu. |
| **19. Bộ đếm tay** | Ghi danh sách các trạm đã kiểm tra, loại bản ghi trùng. | Đối chiếu tổng của hai nhóm. Phân hoạch và đếm phân biệt. |
| **20. Thẻ thử trắng** | Tạo mẫu thử an toàn có mã định danh biết trước. | Một người phát, một người nhận để xác minh kênh. Kiểm thử đối chứng. |
| **21. Máy đọc bảng giờ** | Tô những cửa sổ thời gian đáp ứng điều kiện. | Một bạn đưa chu kỳ, bạn kia xác nhận mốc đầu. Giao hai tập thời điểm. |
| **22. Kẹp đối soát** | Đặt hai bản của một trường cạnh nhau, cho chọn điểm khác. | Đối chiếu cùng vật, cùng giờ hoặc đúng phiên bản. Tư duy kiểm chứng. |
| **23. Đèn mốc** | Đặt một đèn tĩnh có số và biểu tượng. | Làm chuẩn khi tách tổ, thử cạnh vẫn mở sau đổi pha. Hệ quy chiếu. |
| **24. Chuông thử tuyến** | Gửi xung thử xuống cạnh đã chọn, hiện mã cạnh phản hồi. | Hai đầu cùng ghi để xác nhận đường thực sự thông. Kiểm thử giả thuyết. |

**Loadout đề xuất:** Mỗi người có đèn cơ bản, sổ chung và ping. Mỗi người mang một công cụ chính đổi được ở quầy hoặc trạm nghỉ. Vật chứng đi vào sổ tổ, có nguồn và người thu. Thiết bị bắt buộc của một phòng có điểm mượn tại chỗ. Khi một bạn rời phiên, tổ vẫn xem được điều bạn đã chia sẻ và có thể tiếp quản trạm của bạn. Lát cắt chỉ cần **đèn cơ bản, máy ảnh chứng cứ, phấn và bộ kiểm tuyến cố định**. Một công cụ có thao tác và phản hồi dễ hiểu đáng đầu tư hơn 24 biểu tượng kho đồ.

## 5. Điều tra, câu đố và trạng thái thất bại

### Sổ điều tra

Trên điện thoại, dùng ba thẻ **Dấu vết · Giả thuyết · Kết luận**. Một chứng cứ có mã, địa điểm, giờ, nguồn và giá trị. Mục “tổ đã biết” chứa bản ghi có thể tin là game đã ghi nhận. Mục “tổ đang nghĩ” chứa giả thuyết và ghim bàn luận. Một phép đo có thể xác thực mà cách diễn giải của nhân vật viết nó vẫn sai phạm vi.

Câu hỏi trong màn kết luận bám vụ án. **Ai còn bên trong?** → **Bảng đếm đã bỏ sót ở bước nào?** → **Cạnh nào vừa kiểm chứng có thể mở cho người đó?** Mỗi câu có vài ứng viên hợp lý. Tổ đính kèm chứng cứ liên quan và có thể chọn “Chưa đủ dữ kiện”. Khi gửi kết luận, hệ thống trả lời ở mức quy tắc, ví dụ *“Hai phiếu này dùng cùng một mẫu số chưa?”* hoặc *“Tuyến đã được kiểm ở pha hiện tại chưa?”*. Phản hồi giúp định hướng việc cần thử tiếp, trong khi xác nhận dứt điểm diễn ra khi một nhóm kết luận nhất quán đủ để thực hiện hành động.

### Vụ ghế 24 — quy trình có thể đem playtest

1. **Tạo mâu thuẫn.** Cả tổ qua hầm, thấy 23/23 và đèn gọi ghế 24. Đến đây họ có ba giả thuyết dễ hiểu: ghế đã trống và đèn lỗi; có người nhưng đồng hồ hiển thị phát lại tín hiệu cũ; có vé bị bỏ sót.
2. **Hai phía thu bằng chứng.** Trạm trên cao đọc được bộ lọc “vé đọc được” và mã thiết bị. Bên sân tìm phiếu phát 24 vé, cùng cuống mẫu do bàn tay cấp ghi mã 24. Một bạn ghim nguồn, bạn kia so lại mẫu số. Tổ thấy cách 23/23 được tạo ra.
3. **Bác bỏ bản phát lại.** Sau giờ đóng cổng công cộng, trạm 12 gửi một mã thử mới do trạm trên cao chọn trong các mã dựng sẵn. Ghế 24 trả đúng mã của phiên. Loa cũ chỉ phát lại mã đã ghi. Mã mới và giờ phản hồi cho nhóm một phép kiểm phân biệt hai hiện tượng. Bản dễ có ba lựa chọn rất rõ; bản sâu yêu cầu đổi mã lần hai để kiểm kết quả.
4. **Biến kết luận thành đường đi.** Sơ đồ có `Sảnh → Hầm → Sân` là tuyến công cộng đã đóng ở cổng sân, và `Sảnh ↔ Trạm 12 ↔ Sân` là tuyến dịch vụ. Cạnh từ Trạm 12 tới Sân chỉ được xác nhận sau khi trạm gửi xung và bạn ở đầu sân nhìn thấy mã cạnh đúng. Cả tổ ghim kết luận, khôi phục quyền mở tuyến và đi đón người giữ vé. Nếu cả hai đọc nhầm mã, tuyến chờ phép thử khác, còn cửa về sảnh vẫn sử dụng được.
5. **Cho thấy quan hệ nhân quả.** Bảng điện đổi mẫu số trước khi người được cứu đi qua. Bản tóm tắt cuối lượt hỏi tổ chỉ ra *họ đếm gì ban đầu, chứng cứ nào đổi cách đếm, cạnh nào đã được thử*. Một bài chuyển giao ngắn dùng bối cảnh thư viện với số khác để kiểm việc hiểu quy tắc.

### Họ câu đố cho các vụ sau

| Kiến thức | Đưa vào hành động | Ràng buộc để giải công bằng |
|---|---|---|
| **Dãy số và cấp số** | Nhận ra cửa sổ 10, 14, 18, 22 trên lịch vận hành để đặt mốc tiếp theo. | Nêu hoặc cho phép thử giả định bước tăng đều. Dãy hữu hạn tự nó có thể khớp nhiều quy tắc. |
| **Số học mô-đun** | Dãy lớp lặp bốn pha. Pha 0 ở chuông thứ 0, nên chuông 18 thuộc pha 2. | Đồ hình vòng bốn vị trí cho phép suy ra bằng tay. Dùng cả số và ký hiệu. |
| **Hàm mũ và logarit** | Máy đo ghi cường độ 1, 2, 4, 8. Hỏi tín hiệu 32 đã qua bao nhiêu lần nhân đôi. | Có mốc ban đầu, cơ số và đơn vị rõ. Cho phép đếm bước rồi mở cách viết \(\log_2 32=5\). |
| **Vectơ và toạ độ** | Từ mốc sân đến bệ là \((2,-1)\), từ bệ đến cửa là \((-1,3)\). Ghép được \((1,2)\). | Hai bảng dùng cùng hệ trục. Nếu khác, có điểm chuẩn để đổi trục trước. |
| **Tổ hợp và xác suất** | Chọn hai trong bốn trạm để kiểm tra, rồi so cách chọn khi có cặp trạm dùng chung cảm biến. | Phân biệt tổ hợp không thứ tự với đường đi có thứ tự. Ghi rõ khi giả định đồng khả năng. |
| **Xác suất có điều kiện** | Trong 12 báo động có 3 thật. Tại trạm 12, 2 trong 3 báo động là thật. Chọn nơi điều tra trước. | Có tổng và nhóm con rõ. Kết quả ưu tiên phép thử tiếp theo, còn kết luận cần chứng cứ trực tiếp. |
| **Đồ thị** | Đóng một cạnh, so sơ đồ lối đi và thử đường vòng có hướng. | Đặt tên cạnh nhất quán. Kiểm đường về với trạng thái cửa thực tế. |
| **Mật mã và tin học** | Chuyển mã ca bằng dịch vòng, đối chiếu kiểm tổng với phiếu gốc. | Có cặp mẫu biết trước và quy tắc đảo được. Cho sửa một ký tự rồi thấy lỗi kiểm tra đổi ra sao. |

**Bất đối xứng theo số người.** Hai người đủ giải tuyến chuẩn. Với ba người, người thứ ba kiểm chứng độc lập một dấu thời gian hoặc thử đường vòng. Với bốn người, tách hai cặp ở hai khu liền nhau và đổi chỗ ở nhịp giữa. Mỗi thành viên có ít nhất một bằng chứng hoặc phép thử có giá trị. Biểu mẫu và ping truyền được số, ký hiệu, giờ và nguồn. Câu đố giữ được thông tin bất đối xứng kể cả khi mọi người đều tắt chat.

**Thất bại làm lộ thêm dữ liệu.** Đọc sai pha khiến người chơi quay về một điểm quen, với nhãn pha hiện rõ. Ghép sai nguồn tạo một bản đối chiếu có chỗ mâu thuẫn đọc được. Chọn cạnh sai làm xung quay về cổng xuất phát và xác nhận một cạnh chưa thông. Tổ có thể rút lui với hồ sơ dở dang. Một lần thử sai tốn một thao tác hoặc một đường vòng ngắn; chứng cứ đã thu vẫn còn. Sau hai lần thử vô ích, gợi ý đầu tiên chỉ nêu **điều cần so**, gợi ý sau mới đưa hình biểu diễn hoặc ví dụ số nhỏ hơn.

## 6. Dị thể và hiểm hoạ nguyên bản

Mỗi dị thể theo nhịp **tín hiệu báo trước → lần thử an toàn → biến thể đã học đủ để xử lý**. Leo thang bằng việc thay một điều kiện hoặc kết hợp hai quy tắc đã biết. Dấu hiệu có ít nhất hai dạng, chẳng hạn biểu tượng và phụ đề, hoặc vạch và số. Những dị thể dưới đây có thể gây lạc tuyến hay làm sai số đo, trong một tông rờn rợn phù hợp học sinh.

| Dị thể | Quy tắc người chơi có thể học | Leo thang và cách đối phó | Co-op |
|---|---|---|---|
| **1. Người thủ thư** | Xuất hiện ở nơi xuất xứ của hồ sơ vừa được đối soát thành công. | Với nhiều hồ sơ, thẻ trên tay chỉ phiên bản nào đang được chuyển. Theo mã phiếu để tìm ngăn đúng. | Hữu ích |
| **2. Loa trả lời muộn** | Lặp mã tín hiệu dựng sẵn sau đúng một pha và gắn dấu “phát lại”. | Hai mã liền nhau có thể chồng thứ tự đến. Gửi mã mẫu với khoảng trống và so dấu giờ. | Hai trạm nhanh hơn |
| **3. Phòng đếm số nguyên tố** | Cửa dịch vụ mở khi số **thẻ hiện diện đã đăng ký** là số nguyên tố. | Bộ đếm có thể gồm thẻ mẫu. Kiểm xem đang đếm thẻ nào, rồi bật hoặc thu một thẻ. | Hữu ích; thẻ mẫu hỗ trợ hai người |
| **4. Tủ trả bản liền trước** | Gõ cùng mã hai lần trả phiên bản ngay trước bản đang xem. | Có hai hồ sơ trùng nhãn. Dùng cả mã kho và số bản. | Hữu ích |
| **5. Bước chân trên trần** | Vệt bước đi theo đúng cạnh mà tổ vừa kiểm ở pha trước. | Hai cạnh nghe giống nhau. So mã vệt hoặc bản ghi đường đi. | Hữu ích |
| **6. Bục đảo thứ tự** | Biển tuyến đổi hướng theo phép đối xứng qua vạch giữa bục. | Thêm tín hiệu đối xứng nhìn giống ở hai bên. Đặt mốc bất đối xứng để thử. | Hai góc nhìn nhanh hơn |
| **7. Nước giữ dấu mốc** | Chỉ dấu đặt trên ô khô còn thấy được sau một vòng. | Bản ghi cũ gồm cả mốc từng ngập. So mực nước rồi đánh dấu lại. | Tuỳ chọn |
| **8. Cửa tổng bằng nhau** | Mở khi tổng giá trị hai nhóm thẻ bằng nhau. | Hai cách chia cho cùng tổng, chỉ một cách giữ đủ nhóm tuyến. Kiểm điều kiện thứ hai. | Hai người chia thẻ; trạm chốt lệnh |
| **9. Sổ chép thiếu hàng** | Bản tóm tắt bỏ các hàng chưa có chữ ký, kể cả khi hàng có dữ liệu. | Bản tổng vẫn đúng với tập đã ký. Khôi phục nguồn, chỉ rõ phạm vi của kết luận. | Hai nguồn |
| **10. Ga một chiều** | Thứ tự số ga tăng theo hướng tuyến đang hoạt động. | Một nhánh khép vòng và số quay về đầu. Dùng mũi tên và điểm đổi pha để đọc cạnh. | Hữu ích |
| **11. Đèn dãy nhân đôi** | Mỗi trạm lặp số nhánh sáng gấp đôi, hiển thị bằng nhóm đèn tĩnh. | Che một phần nhóm xa. Suy số từ nhóm gần, kiểm bằng nhãn trạm. | Tuỳ chọn |
| **12. Vệt phấn đi lạc** | Bản sao vòng lặp nhân đôi cảnh nhưng chỉ một dấu có ID người đặt và còn đồng bộ. | Hai bản sao trông giống nhau. Mở chi tiết dấu và thử đi về giao điểm lưới. | Hữu ích |
| **13. Ghế chưa điểm danh** | Chỉ phản hồi mã thử mới gửi qua đúng trạm. | Loa có thể phát lại mã cũ gần đó. Dùng mã mới và đối chiếu nguồn trả lời. | **Hai trạm** trong vụ ghế 24 |
| **14. Kho giãn địa chỉ** | Hai cửa nhập chung mã chỉ dẫn tới cùng kho khi khớp cả phiên bản. | Mã kho hiện giống nhau trên hai tầng. Gửi thẻ phiên bản từ đầu đối diện rồi thử cạnh. | **Hai đầu** ở biến thể nâng cao |

**Giảm chớp và giảm chuyển động phải có trước khi vào vụ.** `ArchiveScene.tsx` có đèn huỳnh quang chập làm đổi sáng môi trường, và `ArchiveExtras.tsx` có đoạn dao động công suất đèn pin khi Người thủ thư biến mất. Đây là các chỗ cần thay bằng ánh sáng tĩnh, thay đổi độ sáng chậm và dấu hiệu khác khi bảo đảm cấu hình an toàn, rồi kiểm hình ảnh thực trên đường đi. Tránh chớp tương phản cao ngay ở cấu hình mặc định. Giảm chuyển động tắt nhịp đầu, nghiêng máy, méo hình khi chuyển khu và chuyển động nền không cần thiết. Các thông tin cần suy luận vẫn nhìn được khi tắt âm, giảm hiệu ứng hoặc tăng sáng. Có điều chỉnh âm lượng môi trường và nút rời vụ luôn truy cập được. [W3C — Three Flashes or Below Threshold](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html) · [W3C — Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)

## 7. Co-op, lớp học và an toàn xã hội

### Chơi cùng nhau

- **Phòng tối đa 40 là nơi gặp nhau.** Các tổ 2–4 vào phiên điều tra riêng. Hai tổ có thể chơi cùng một vụ với cùng biến thể nội dung, nhưng mỗi tổ có trạng thái, chứng cứ, vùng render và kết thúc riêng. Trong phiên điều tra, danh sách tổ đủ để giữ cảm giác đồng đội mà không cần render 40 avatar sau một cửa.
- **Vai mềm theo việc đang làm.** Người dẫn đường ghim mốc. Người quan sát đọc thiết bị. Người đối soát ghép nguồn. Người thử tuyến vận hành cửa. Đổi vai tại trạm nghỉ hoặc bất cứ khi nào việc cũ đã bàn giao. Bản hai người gộp vai theo trạm. Ai cũng có thao tác đưa một bằng chứng ra trước tổ.
- **Ping theo nghĩa, không chỉ theo tọa độ.** “Đến đây”, “Đã thấy”, “Gửi mã”, “Cần đối chiếu”, “Đợi một nhịp”, “Về mốc”, “Cần trợ giúp”. Gửi được đối tượng cùng thông tin đã đọc, ví dụ *Phiếu phát · 24 vé*. Nút chạm trực tiếp cho các hành động thường dùng. Ping về vật chứng sống lâu hơn ping chỉ đường và có đường mở trong sổ. Có giới hạn tần suất, tắt theo người và giảm phô bày nhãn ngay giữa khung hình.
- **Tách đội để làm song song, gặp lại để kiểm tra.** Đầu vụ đi cùng khoảng 3–5 phút. Đoạn tách có thời gian chủ động ngắn, thường 60–90 giây. Hai nhánh nhìn thấy trạng thái trạm của nhau và luôn biết mốc hẹn. Việc cầm máy ở trạm có thao tác thực, tránh biến một bạn thành người chờ.
- **Cứu bằng dẫn đường.** Khi lệch pha, bạn đứng ở một phiên bản an toàn của hành lang. Đồng đội đặt đèn mốc hoặc giữ nút ổn định ở trạm gần. Người bị lệch vẫn có thể đọc dữ kiện và tự trở về sau một nhịp. Tương tác có lựa chọn nhấn xác nhận thay cho giữ nút lâu. Khi mất kết nối, đặt lại chỗ ở mốc an toàn và khôi phục sổ tổ.
- **Một lượt đầy đủ 20–40 phút.** Mốc tham chiếu là 4 phút vào vụ, 8–12 phút khám phá, 7–12 phút thử mâu thuẫn, 4–7 phút kết luận và rời đi. Có điểm kết thúc giữa chặng để phù hợp giờ học. Vụ áp lực cao hơn có nhịp cửa sổ thời gian rõ, còn chế độ lớp cho giáo viên kéo dài thời gian hoặc bỏ giới hạn.

### Tính nhất quán của phiên

Server realtime quyết định `runId`, thành viên, vùng, tầng, phiên bản nội dung, biến thể, trạng thái cửa, chứng cứ đã xác nhận và kết thúc. Hạt giống cố định giúp tái dựng hình học. Sự kiện của phiên quyết định **trạng thái**. Cùng một hạt giống không tự đồng bộ epoch thay ô, tín hiệu nhận, người bị lệch pha hay phiếu đã ghim. Client trình bày phản hồi ngay khi nhấn, rồi hiển thị trạng thái xác nhận hoặc lý do cần thử lại từ server. Dữ liệu vị trí phục vụ hiện diện vẫn đi riêng khỏi thao tác điều tra.

Với lát cắt, dùng sự kiện theo vùng và đối tượng có mã, snapshot khi vào hoặc kết nối lại, phiên bản trạng thái cho nút đang bấm đồng thời, và xử lý lặp để hai lần gửi cùng thao tác chỉ có một hiệu lực. Khi học sinh đổi thiết bị hay cửa sổ tab treo, lượt đang chơi vẫn có đường hoàn tất. `realtime/server.mjs` có tiền lệ phiên Vault để tham khảo. Nếu bản công khai trao thưởng, web server kiểm kết quả theo phiên xác thực và ghi thưởng một lần theo người/vụ qua luồng DB hiện có. Bản thử ba tuần dùng kết thúc và hồ sơ để quan sát giá trị chơi trước khi nối thưởng.

### Lớp học, tiến triển và quản trị

| Nhu cầu | Thiết kế |
|---|---|
| **Một tiết 45 phút** | Gợi ý 5 phút chia tổ, 25 phút chơi, 10 phút đối chiếu bản kết luận, 5 phút bài chuyển giao. Giáo viên có mã phòng riêng và chọn cùng phiên bản vụ cho cả lớp. |
| **Giáo viên hỗ trợ mà vẫn giữ vai trò học sinh** | Xem tổ đang ở bước nào, phát nấc gợi ý hoặc gia hạn. Sau lượt có thể so hai lời giải, với dữ kiện đã được ẩn thông tin cá nhân. Chấm lý do và bằng chứng thay vì tốc độ. |
| **Tiến triển giữa các lượt** | Giữ bản đồ đã kiểm, kết thúc đã xem, trang ghi chép, chủ đề công cụ để thử. Mở tuyến mới bằng tri thức hoặc vụ mới. Trang bị cơ bản đủ học quy tắc ở mọi lượt. |
| **Giao tiếp phù hợp lứa tuổi** | Lát cắt dùng ping và câu dựng sẵn. Cấu hình lớp cho phép đóng liên lạc ngoài tổ. Có tắt tiếng, báo cáo và rời tổ ở nơi dễ tìm. Giới hạn gửi lời mời và ping lặp. Máy ảnh trong game chỉ ghi vật chứng dựng sẵn. |
| **Khi về sau có chat chữ** | Bật theo phạm vi cần thiết, ưu tiên tổ/lớp và cho người quản trị tắt. Lọc và giới hạn tần suất là các lớp hỗ trợ. Có quy trình người chịu trách nhiệm xem báo cáo, quyền hạn truy cập hẹp và thời hạn giữ dữ liệu. Danh xưng, vị trí, kênh liên lạc và đường báo cáo được kiểm riêng trước khi mở cho học sinh. |

Cả tổ nhìn thấy kết quả chung. Một bạn rời giữa chừng vẫn có đường nhận lại hồ sơ đã tham gia theo quy tắc công bố. Quyền mở hồ sơ và nộp bằng chứng tránh phụ thuộc riêng trưởng tổ. Dùng xác nhận của tổ cho lựa chọn kết thúc và có nút rời cá nhân. Cửa an toàn, dấu mốc và dụng cụ mượn giúp một bạn phá nhịp, tắt máy hoặc mất mạng ít ảnh hưởng đến ba người còn lại.

## 8. Gắn kết học sinh Việt Nam và liên hệ GDPT 2018

### Tò mò, năng lực và cảm giác thuộc về nhóm

- **Móc tò mò cần kể lại được bằng một câu.** “Có một sân bóng trong tủ dụng cụ.” “Sân ga số hai đến trước sân ga số một.” “Bảng nói đủ người, ghế cuối vẫn biết mình đang đứng ở đâu.” Cho thử một phép quan sát ngay trong vài phút đầu để tò mò chuyển thành chủ động.
- **Tạo ảnh có nội dung.** Khoảnh khắc cả tổ đứng trước khán đài và bảng chuyển từ 23/23 sang 23/24 kể lại được vụ án. Chế độ chụp ẩn tên người chơi và chat. Thẻ khoe kết thúc có thể che lời giải để bạn bè tự khám phá.
- **Tin đồn có điểm kiểm.** Bảng sảnh đăng chuyện “ghế 24 tự điểm danh” kèm mốc để thử. Một sự cố tuần thay chu kỳ, cách lấy mẫu hoặc đường mở trên khu đã có. Đưa sự cố cũ vào mục lưu để chơi lại, với cùng quyền tiếp cận. Ghi rõ thời lượng trước khi vào. Giá trị của lượt chơi đến từ phát hiện và câu chuyện của tổ, nên tránh chuỗi điểm danh, áp lực có mặt theo ngày, vật phẩm ngẫu nhiên trả tiền và gợi ý trả phí. [FTC — Bringing Dark Patterns to Light](https://search.ftc.gov/reports/bringing-dark-patterns-light)
- **Đưa bối cảnh Việt Nam vào vật dụng có chức năng.** Bảng trực lớp, sổ mượn thư viện, loa nhà thi đấu, hàng ghế nhựa và tem bàn giao giúp người chơi đoán cách vận hành. Văn bản tiếng Việt cần đọc rõ dấu trên nền tối, có một phiên bản gọn và nhất quán về cách ghi giờ, số thứ tự, dấu thập phân và ký hiệu toán. Thử trực tiếp với học sinh ở nhiều điều kiện chơi. Đây là giả thuyết tạo cảm giác quen thuộc, chưa phải kết luận về sở thích của học sinh Việt Nam.

**SDT** gợi ý ba câu hỏi đo được. *Tự chủ:* học sinh có chọn nơi kiểm tiếp hoặc đổi vai không? *Năng lực:* các em có dự đoán đúng một tình huống mới và giải thích được vì sao không? *Gắn kết:* cả hai bạn có dùng được dữ kiện của nhau và nhận ra phần đóng góp của nhau không? GameFlow gợi ý cân thử thách với năng lực, mục tiêu rõ và phản hồi đúng lúc. Đề xuất dạy một quy tắc bằng biến thể dễ đọc, cho thử cơ chế, rồi ghép nó với một quy tắc đã gặp. Nghiên cứu tích hợp nội tại của Habgood và Ainsworth củng cố lý do để **việc đếm và kiểm chứng chính là cách mở tuyến**. Nghiên cứu ấy dùng trò chơi và nhóm tuổi khác, nên tác động học tập ở THPT Việt Nam cần kiểm trực tiếp. [Ryan, Rigby & Przybylski — SDT](https://selfdeterminationtheory.org/SDT/documents/2006_RyanRigbyPrzybylski_MandE.pdf) · [Sweetser & Wyeth — GameFlow](https://doi.org/10.1145/1077246.1077253) · [Habgood & Ainsworth — tích hợp nội tại](https://tecfa.unige.ch/tecfa/teaching/BSEP/articles/Habgood_Ainsworth_2011.pdf)

### Liên hệ chương trình và cách kiểm việc học

| Mạch | Liên hệ trong game | Bài kiểm ngắn sau lượt |
|---|---|---|
| **Toán 10 — mệnh đề, tập hợp, vectơ phẳng, tổ hợp và xác suất** | Ghế đã phát vé so với ghế đã quét. Cộng dịch chuyển giữa hai mốc. Đếm các cặp thiết bị có thể thử. | Hai báo cáo lần lượt ghi 15/15 và 15/16. Nêu một cách cả hai đúng trong phạm vi riêng và một quan sát phân biệt. |
| **Toán 11 — dãy số, cấp số, hàm mũ và logarit, quy tắc xác suất** | Suy chu kỳ ở dãy lớp. Tìm số lần nhân đôi ở trạm đèn. So hai biến cố khi có điều kiện độc lập được công bố. | Cho một lịch mới và yêu cầu dự đoán pha, kèm cách kiểm một mốc sai. |
| **Toán 11 — chuyên đề lựa chọn về đồ thị** | Vẽ hành lang như đỉnh và cửa như cạnh. Chọn đường về khi một cạnh đổi hướng. | Cho sơ đồ mới với một cửa một chiều, yêu cầu vẽ tuyến và giải thích vì sao tuyến qua được. |
| **Toán 12 — xác suất có điều kiện, dữ liệu ghép nhóm, vectơ và toạ độ trong không gian** | So báo động theo phân nhóm. Đọc bảng phân bố thời gian chờ. Ghép các mốc khác cao độ trong sảnh cầu thang. | Đổi nhóm điều kiện, tính tỉ lệ phù hợp và giải thích vì sao tổng toàn ga có thể gây hiểu nhầm. |
| **Tin học THPT — biểu diễn, thuật toán, kiểm thử và quản lý dữ liệu** | Thẻ có khoá và phiên bản. Cửa chạy qua các trạng thái. Dùng mẫu biết trước để tìm lỗi nguồn, lỗi nhập hoặc lỗi thứ tự. | Viết một ca kiểm thử khiến bảng tổng hợp sai phạm vi lộ lỗi, rồi nêu kết quả mong đợi. |

Liên hệ trên bám các mạch kiến thức để giáo viên chọn hoạt động. **Số học mô-đun, mô hình thấm và một số bài đồ thị** nên có nhãn mở rộng hoặc chuyên đề phù hợp. Trước khi dùng cho một lớp cụ thể, giáo viên chọn phiên bản theo phần các em đã học. Trong game, dùng từ phổ thông như *đếm những vé nào?* trước khi hiện *tập hợp* hoặc *mẫu số*. Mỗi lần debrief lấy một bằng chứng thật của tổ, dựng lại phép suy luận, rồi đưa một tình huống khác để kiểm khả năng chuyển giao. [Thông tư 32/2018/TT-BGDĐT](https://tulieuvankien.dangcongsan.vn/he-thong-van-ban/van-ban-quy-pham-phap-luat/thong-tu-so-322018tt-bgddt-ngay-26122018-cua-bo-giao-duc-va-dao-tao-ban-hanh-chuong-trinh-giao-duc-pho-thong-5083) · [Văn bản hợp nhất của Bộ GD&ĐT](https://moet.gov.vn/content/vanban/Lists/VBPQ/Attachments/1483/vbhn-ttu-322018-202021-132022-ttbgddt.pdf) · [Phụ lục chương trình môn Toán](https://vmars.net/wp-content/uploads/2025/08/chuong-trinh-giao-duc-pho-thong-mon-toan.pdf) · [Sở GD&ĐT Đắk Lắk — chủ đề Tin học 10](https://gddt.daklak.gov.vn/wp-content/uploads/2023/10/1.1.-PL-NDTL-on-tap-GV-THPT.pdf)

## 9. Lát cắt ba tuần, phép đo và lộ trình

### Phạm vi chính xác của lát cắt

**Một vụ, một biến thể nội dung, một sân chơi được.** Dùng sảnh hiện hữu, một đoạn lưới, Cửa bàn giao, hầm cầu thủ, sân và hai trạm, rồi quay về quầy kết luận. Có sáu vật chứng thiết yếu: bảng 23/23, nhãn bộ lọc máy quét, phiếu phát 24 vé, cuống vé 24, phản hồi mã mới từ ghế 24, và phiếu kiểm tuyến dịch vụ. Ba bài là đối soát tập vé, phân biệt tín hiệu mới với phát lại và kiểm đường vòng. Hai dị thể bắt buộc là **Loa trả lời muộn** và **Ghế chưa điểm danh**. Hai kết thúc là **Khép sổ** và **Mở tuyến 24**. Tổ 2–4 dùng chung sổ, ping có cấu trúc và một lần chuyển vai có chủ đích. Bản chơi thử lý tưởng kéo dài 20–25 phút.

| Tuần | Nội dung chính | Điều kiện qua tuần |
|---|---|---|
| **1 — Chứng minh vụ án** | Chơi giấy với sáu thẻ, dựng sân khối thô, hai trạm, sơ đồ hai tuyến và hai kết thúc. Làm phiên tổ và trạng thái cửa tối thiểu. So hai góc mở sân: nhìn từ hầm thấp và từ một chiếu nghỉ cao. | Một đôi đi từ cửa đến kết thúc. Mỗi bạn dùng được dữ kiện của bạn kia. Tổ chỉ ra mẫu số sai trước khi mở đường. Máy đang mở ở hai vị trí hiển thị cùng trạng thái cửa. |
| **2 — Chứng minh trải nghiệm** | Thêm góc sân đẹp nhất, mốc sáng, vật liệu nướng, bảng điện và phụ đề. Làm ping, ghim chứng cứ, nấc gợi ý, nút rút lui và reconnect. Thêm cấu hình giảm chớp/chuyển động. | Hai đội hoàn thành chỉ bằng ping. Hai cấu hình hình ảnh đều đọc được bảng. Thử mất một người, gửi lại thao tác, rời phòng rồi vào lại và hai tổ vào cùng lúc. |
| **3 — Chứng minh vận hành và học** | Chạy playtest trên Iris Xe và điện thoại thật. Cắt thiết bị hoặc khu phụ gây chậm. Chạy một tiết học thử nhỏ nếu có người phụ trách. Đo CPU/GPU, tải lần đầu, phiên có nhiều tổ, và thu bài chuyển giao ngắn. | Có dữ liệu đủ cho quyết định giữ hoặc sửa vụ. Giáo viên có thể dẫn thảo luận 5–10 phút từ kết luận thật của các tổ. Chơi được đến kết thúc trên thiết bị mục tiêu với thiết lập đã công bố. |

**Phần nên dựng giả ngay:** khán đài xa bằng dải silhouette, sơ đồ quan sát bằng hình tĩnh có trạng thái, âm vang sân bằng mẫu âm dựng sẵn, cửa không gian bằng góc khuất chuyển vùng, người giữ vé bằng một bóng đứng xa và vài dòng xác nhận. Khi thử phương án bằng giấy hoặc cảnh khối thô, dùng chữ và hình đủ rõ để người chơi không phải đoán vì hình minh hoạ chưa hoàn chỉnh. Chi tiết cần chạy thật là sự nhất quán giữa các máy, nguồn chứng cứ, phản hồi kiểm tuyến và lựa chọn kết thúc.

### Playtest và tiêu chí ra quyết định

Bắt đầu với **3–4 đôi** để tìm chỗ bế tắc. Sau khi sửa, thử **6–8 tổ**, có tổ hai và bốn người, học sinh các khối khác nhau, bàn phím và điện thoại, có và không có âm, và ít nhất một lượt chỉ dùng ping. Với học sinh, làm qua người phụ trách lớp theo quy trình của đơn vị, dùng mã tổ và sự kiện cần cho nghiên cứu. Ghi các thời điểm cấu trúc thay cho nội dung trò chuyện. Ngay lúc học sinh chọn sai, hỏi *“Em đang tin bảng nào? Nếu em đúng thì trạm kia sẽ trả gì?”*. Câu trả lời chỉ ra thiết kế sai ở cách trình bày dữ liệu, quy tắc hay phản hồi.

| Đo | Mốc quyết định ban đầu |
|---|---|
| **Đến được bí ẩn** | Ít nhất 80% tổ phát hiện mâu thuẫn bảng/ghế trong 5 phút đầu vào sân. Nếu thấp, sửa đường nhìn, chữ và vị trí dấu gọi trước khi thêm thoại. |
| **Phối hợp thực** | Ít nhất 75% tổ có hành động hữu ích từ hai thành viên khác nhau. Với tổ bốn, quan sát thời gian thành viên ít việc nhất đứng chờ. Nếu một bạn luôn làm thay, chuyển một phép thử sang trạm còn lại. |
| **Hiểu lý do** | Ít nhất 70% người làm bài chuyển giao gọi tên đúng hai tập đang đếm và chọn được một cách kiểm. Ghi riêng khi có gợi ý. Các mốc này giúp ưu tiên sửa thiết kế với mẫu nhỏ. |
| **Kết thúc và nhịp** | Trung vị lượt đầu khoảng 20–25 phút. Ghi thời gian mắc kẹt liên tiếp và phân bố kết thúc theo lý do. Điều tra đoạn bế tắc trên 3 phút không tạo thêm giả thuyết. |
| **Trạng thái phiên** | Qua các ca rớt mạng ở mỗi trạm, nhận snapshot mới, hai bạn bấm cùng lúc và hai tổ đi qua cửa cùng giờ. Sổ, cửa và kết thúc nhất quán sau khôi phục. |
| **Môi trường** | ≤60 draw calls môi trường ở khung xấu nhất đã chọn, gồm lượt bóng do môi trường tạo. Báo riêng cảnh chính, lượt hậu kỳ và tổng khung. |
| **Khung hình và tải** | Mục tiêu Iris Xe hướng 60 FPS ở cấu hình cơ sở, p95 thời gian khung thử ≤20 ms sau làm nóng. Điện thoại mục tiêu 30 FPS, p95 thử khoảng ≤33,3 ms ở cấu hình thấp. Đo lúc chạy, mở sân, đọc bảng và quay lại sảnh sau phiên dài để thấy ảnh hưởng nhiệt. |
| **Cảm giác và khả năng tiếp cận** | Học sinh nhận ra lúc căng thẳng tăng và biết cách rút. Bảng và đường an toàn đọc được ở cấu hình giảm chuyển động/chớp, tắt tiếng và màn hình nhỏ. Kiểm chuyển vùng, lựa chọn sai, nút rời, và chữ tiếng Việt ở kích thước thật. |

**Rủi ro cần xử lý theo thứ tự.** Đầu tiên là chứng cứ thiếu nhất quán giữa máy, vì nó làm hỏng niềm tin của cả vụ. Tiếp đến là nhầm lẫn giữa khó suy luận và khó nhìn số. Sau đó là tải CPU do avatar, hậu kỳ và chuyển vùng. Cuối cùng là khối lượng soạn vụ. Một mẫu thẻ có nguồn, giờ, giá trị và quan hệ với một phát biểu giúp tác giả viết vụ mới có thể kiểm tra được. Giữ mỗi vụ con đủ nhỏ để dựng một bản giấy và giải hết các nhánh trước khi làm mỹ thuật.

### Ba đợt mở rộng

1. **Trường học sau giờ chuông.** Mở dãy lớp lặp, phòng thi và trạm phát thanh. Dùng lịch chu kỳ, kiểm thử trạng thái và lời ghi nguồn. Một vụ chính, hai biến thể hoán đổi điều kiện để kiểm chơi lại. Thêm chế độ lớp với mã phòng và gợi ý theo bước.
2. **Những nơi không vừa bản đồ.** Mở phòng đọc ngập, danh mục, đài thiên văn, kho dụng cụ và một cửa nối nhà ga. Dùng vectơ, tập hợp và kiểm sơ đồ theo pha. Thêm một sự cố tuần có thể lưu và chơi lại. Mỗi khu tung ra có một đường về đã được thử từ các góc chính.
3. **Phiên đối soát cuối.** Mở khu quan sát, cánh gương, sảnh cầu thang, Kim Toà và kho hồ sơ gốc. Tổ mang mốc đã hiểu từ các vụ trước để xác định báo cáo nào đúng trong phạm vi nào. Thêm kết thúc **Giữ cả hai bản** với một thay đổi nhìn thấy được ở sảnh.

**Bẫy “đừng xây” trong giai đoạn này:** bản đồ vô hạn chứa manh mối ngẫu nhiên, trận co-op điều tra 40 người chung mục tiêu, PvP hoặc vai phản bội, hội thoại giọng nói mở, săn đồ có độ hiếm, AI sinh lời khai sống, mô phỏng toàn sân vận động, gương phản chiếu trực tiếp toàn cảnh, cổng đệ quy, và chuyển renderer chỉ để cứu một cảnh. Từng hạng mục đều cần một vòng sản xuất riêng và làm khó việc xác định vì sao vụ đầu thành công hay thất bại. Ưu tiên một căn phòng khiến người chơi ngoái lại, một phép thử khiến họ gọi bạn tới, và một kết luận khiến họ thấy **hành động hiểu đúng đã mở đường cho ai đó**.

## Nguồn tham khảo

- **SCP và Backrooms:** [SCP Writing Guide](https://scpwiki.com/how-to-write-an-scp) · [Object Classes](https://scpwiki.com/object-classes) · [SCP-087](https://scpwiki.com/scp-087) · [SCP-173](https://scpwiki.com/scp-173) · [Containment Breach](https://scpcbgame.com/info.html) · [Secret Laboratory](https://en.scpslgame.com/index.php?title=SCP%3A_Secret_Laboratory) · [Backrooms Level 0](https://backrooms-wiki.wikidot.com/normal-levels-i/level-0) · [Backrooms level index](https://backrooms-wiki.wikidot.com/normal-levels-i)
- **Doctor Who:** [Blink](https://www.doctorwho.tv/stories/blink) · [Silence in the Library](https://www.doctorwho.tv/stories/silence-in-the-library) · [The God Complex](https://www.doctorwho.tv/stories/the-god-complex) · [Heaven Sent](https://www.doctorwho.tv/stories/heaven-sent) · [Midnight](https://www.doctorwho.tv/stories/midnight) · [TARDIS](https://www.doctorwho.tv/characters/the-TARDIS) · [Weeping Angels](https://www.doctorwho.tv/characters/weeping-angels)
- **Điều tra và không gian:** [Control](https://www.remedygames.com/games/control) · [Outer Wilds](https://www.mobiusdigitalgames.com/outer-wilds.html) · [Return of the Obra Dinn](https://obradinn.com/) · [Her Story](https://store.steampowered.com/app/368370/Her_Story/) · [Inscryption](https://store.steampowered.com/app/1092790/Inscryption/) · [The Exit 8](https://store.steampowered.com/app/2653790/The_Exit_8/) · [Professor Layton](https://www.laytonseries.com/curiousvillage/uk/) · [Ace Attorney](https://news.capcomusa.com/2019/02/27/phoenix-wright-ace-attorney-trilogy-comes-to-your-favorite-platform-beginning-april-9th/) · [Kentucky Route Zero](https://kentuckyroutezero.com/) · [Myst](https://cyan.com/games/myst/)
- **Co-op:** [Lethal Company](https://store.steampowered.com/app/1966720/Lethal_Company/) · [Phasmophobia](https://store.steampowered.com/app/739630/Phasmophobia/) · [Escape Simulator](https://store.steampowered.com/app/1435790/Escape_Simulator/) · [Keep Talking and Nobody Explodes](https://keeptalkinggame.com/) · [We Were Here](https://totalmayhemgames.com/games/we-were-here/) · [Portal 2](https://store.steampowered.com/app/620/Portal_2/)
- **Giấy phép:** [SCP Licensing Guide](https://scpwiki.com/licensing-guide) · [SCP Image Use Policy](https://scpwiki.com/image-use-policy) · [CC BY-SA 3.0 — Legal Code](https://creativecommons.org/licenses/by-sa/3.0/legalcode) · [BBC Studios — Copyright](https://www.bbcstudios.com/copyright)
- **Học tập và động lực:** [Ryan, Rigby & Przybylski, 2006](https://selfdeterminationtheory.org/SDT/documents/2006_RyanRigbyPrzybylski_MandE.pdf) · [Sweetser & Wyeth, 2005](https://doi.org/10.1145/1077246.1077253) · [Habgood & Ainsworth, 2011](https://tecfa.unige.ch/tecfa/teaching/BSEP/articles/Habgood_Ainsworth_2011.pdf) · [Chương trình GDPT — văn bản hợp nhất](https://moet.gov.vn/content/vanban/Lists/VBPQ/Attachments/1483/vbhn-ttu-322018-202021-132022-ttbgddt.pdf) · [Phụ lục môn Toán](https://vmars.net/wp-content/uploads/2025/08/chuong-trinh-giao-duc-pho-thong-mon-toan.pdf)
- **Kỹ thuật và khả năng tiếp cận:** [three.js — InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) · [three.js — WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html) · [Newman & Ziff — site percolation](https://arxiv.org/abs/cond-mat/0005264) · [W3C — chớp sáng](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html) · [W3C — chuyển động](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) · [FTC — Dark Patterns](https://search.ftc.gov/reports/bringing-dark-patterns-light)