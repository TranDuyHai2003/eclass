# Phòng thí nghiệm Vũ trụ · Báo cáo nghiên cứu thiết kế

**Đề xuất:** xây realm quanh một vòng chơi ngắn **tạo hệ → dự đoán → chạy thử → xuống hành tinh đo → sửa thiết kế**. Học sinh đặt sao và hai hành tinh trong Genesis, cứu một quỹ đạo bằng cách chỉnh vận tốc, rồi dùng chính hành tinh đã thiết kế để thực hiện cú nhảy 10 m. Khi đó công thức cho người chơi biết *nên đổi gì tiếp theo*, và kết quả hiện ra trong thế giới.

Bản thử 2–3 tuần nên dùng quỹ đạo Kepler, hai hành tinh đi bộ được, ba nhiệm vụ đơn và một nhiệm vụ hai người. Thử n-body với một hệ nhỏ trước khi đưa bài “ổn định 100 năm” vào game. Cho người chơi so sánh hai giá trị hấp dẫn trong một thí nghiệm kiểm soát, với nhãn **Hệ số hấp dẫn của mô hình**. Đây là cách giới thiệu câu hỏi *“điều gì xảy ra nếu quy luật mạnh lên?”* trong phạm vi mà game có thể giải thích và kiểm chứng.

Các ngưỡng hiệu năng, học tập và thời lượng dưới đây là mục tiêu cho bản thử. Chúng chưa được đo trên thiết bị hoặc học sinh của dự án.

## 1. Tiền lệ thiết kế · Học gì và tránh gì

Các nguồn mô tả tính năng và ý đồ của nhà phát triển. Nhận định về khả năng dạy học và quyết định áp dụng cho realm là phân tích thiết kế. Nghiên cứu lớp học được nêu riêng khi có.

| Tiền lệ | Vòng chơi và sức hút | Bài học cho Phòng thí nghiệm Vũ trụ |
|---|---|---|
| **Universe Sandbox** | Đặt thiên thể, chỉnh thuộc tính, tua thời gian rồi quan sát quỹ đạo, va chạm hoặc khí hậu. Một thao tác có thể tạo hậu quả lớn và dễ nhìn. | Lấy thao tác đặt vật thể, quỹ đạo vẽ trước và hoàn tác. Mỗi nhiệm vụ khóa vài biến để người học truy được nguyên nhân. Mô phỏng khí hậu và phá hủy chi tiết sẽ tăng chi phí mà ít giúp bài quỹ đạo đầu tiên. [Universe Sandbox](https://universesandbox.com/presskit/) |
| **Outer Wilds** | Thấy hiện tượng lạ, tìm manh mối ở nơi khác rồi quay lại lúc thích hợp. Phát hiện cũ thay đổi cách người chơi đọc một địa điểm quen. | Thiết kế ba manh mối có thể gặp theo nhiều thứ tự và nối với nhau bằng sổ tay. Hiểu chu kỳ mở ra cửa sổ quan sát. Bỏ yêu cầu lặp cả chuyến bay khi đo sai một lần. [GDC, thiết kế khám phá bằng tò mò](https://www.gdcvault.com/play/1027368/Independent-Games-Summit-Sparking-Curiosity) |
| **Kerbal Space Program 1** | Lắp tàu, phóng, đọc bản đồ quỹ đạo, sửa rồi thử lại. Thất bại tạo ra vấn đề cụ thể để giải. | Lấy mũi tên vận tốc và đường dự báo quỹ đạo. Dụng cụ tốt cho thực hành đo $T$ và $a$, như ví dụ giảng dạy đại học của Kestin. Bản thử chỉ cần đầu dò và một lần chỉnh vận tốc, tránh để kỹ năng ráp tàu lấn át mục tiêu học. [KSP](https://kerbalspaceprogram.com/) · [Kestin](https://arxiv.org/abs/2508.13259) |
| **Kerbal Space Program 2** | Hướng dẫn hoạt hình đi cùng bài thao tác. Bản *For Science!* bổ sung nhiệm vụ, thí nghiệm và cây công nghệ. | Lấy bài tập tương tác ngắn ngay tại dụng cụ, chẳng hạn kéo mũi tên rồi chạy thử. Trả tiến bộ bằng khả năng đọc và dùng phép đo. Cây công nghệ, thuộc địa và liên sao đều mở thêm nhiều hệ thống phải vận hành. [Hướng dẫn chính thức](https://www.youtube.com/watch?v=rUiCqp4qQhU) · [For Science!](https://forum.kerbalspaceprogram.com/ksp2-release-notes/v0200-for-science-r12/) |
| **Spore · Space Stage** | Du hành, giao thương, làm nhiệm vụ và cải tạo hành tinh. Hệ do mình sửa tạo cảm giác sở hữu. | Cho mỗi hệ một thẻ có tên, ảnh và lịch sử thí nghiệm. Nén việc cải tạo thành một phép đo có giả thuyết. Chuỗi thu gom nguyên liệu và mở rộng đế chế sẽ kéo vòng chơi về kinh tế. [EA, trang phát hành](https://store.steampowered.com/app/17390/SPORE/) · [Sổ tay Spore](https://shared.steamstatic.com/store_item_assets/steam/apps/17390/manuals/manual.pdf?t=1642702281) |
| **No Man’s Sky** | Bay, đáp, quét, đặt tên và ghi lại những gì đã khám phá. Chân trời mới và ảnh chuyến đi tạo động lực. | Lấy nhịp “thấy từ xa → đặt chân → lưu ảnh”, dùng hai điểm đáp có dấu hiệu nhận biết mạnh. Hành tinh sinh vô hạn và bay liền mạch có giá trị thấp hơn hai nơi cho kết quả đo khác nhau rõ rệt. [Hello Games](https://www.nomanssky.com/about/) · [Photo Mode](https://www.nomanssky.com/pathfinder-update/) |
| **Super Mario Galaxy** | Chạy vòng quanh tiểu hành tinh và nhảy theo trọng lực đổi hướng. Người chơi cảm nhận “xuống” thay đổi qua chuyển động của chính mình. | Bắt đầu bằng một mốc dễ thấy ở đường chân trời và camera giữ ổn định khi đi vòng. Cho nhảy ở hai mức $g$ với cùng vận tốc ban đầu. Giữ vùng hút theo tâm dễ đọc, tránh các chỗ đổi tâm đột ngột trong lúc mới học điều khiển. [Nintendo, Benefits of a Spherical Field](https://www.nintendo.com/en-gb/Iwata-Asks/Iwata-Asks-Super-Mario-Galaxy/Volume-2-The-Developers/2-Benefits-of-a-Spherical-Field/2-Benefits-of-a-Spherical-Field-222607.html) |
| **Solar System Scope** | Chọn thiên thể, đổi góc nhìn và thời điểm, tra thông tin. Giá trị chính là định hướng và trực quan hóa. | Lấy bản đồ dễ đọc, nhãn đơn vị và thao tác chọn vật thể. Thêm một quyết định có hậu quả, như chọn khoảng cách để nhận đúng thông lượng. Danh mục thiên thể phù hợp làm phần tra cứu tùy chọn. [Solar System Scope](https://www.solarsystemscope.com/) |
| **PhET · Gravity and Orbits / My Solar System** | Mô phỏng thứ nhất làm rõ lực và quỹ đạo bằng các tình huống quen thuộc. Mô phỏng thứ hai cho tạo hệ, đổi khối lượng và vận tốc, bật vết quỹ đạo. | Lấy nút đặt lại, vector có thể bật tắt và phép so sánh trước/sau. Khởi đầu bằng một câu hỏi và một biến. Mở các biến khác sau khi học sinh thấy hiệu ứng đầu tiên. [Lực hấp dẫn và quỹ đạo](https://phet.colorado.edu/vi/simulations/gravity-and-orbits) · [Thái dương hệ](https://phet.colorado.edu/vi/simulations/my-solar-system) |
| **Gravity Simulator** | Chọn hệ dựng sẵn, sửa điều kiện đầu, quan sát lực Newton giữa các vật và chạy lại. Các kịch bản cho thấy khi nào tương tác giữa hành tinh đáng kể. | Lấy kịch bản ít vật thể có thể chia sẻ và tái lập. Dạy một cặp ca đối chiếu, chẳng hạn quỹ đạo Kepler trông yên ổn nhưng mô hình nhiều vật thể cho lần tiếp cận gần. Hiệu năng của ứng dụng tham chiếu cần được đo lại trong game có avatar và WebSocket. [Gravity Simulator](https://gravitysimulator.org/version-2/about/) |
| **Starfield** | Quét từ bản đồ sao, chọn điểm đáp, khảo sát rồi đi tiếp. Thông tin từ xa giúp hình thành ý định trước khi xuống mặt đất. | Mỗi điểm đáp cần hiện câu hỏi hoặc dụng cụ có thể dùng tại chỗ. Một hố va chạm có thước đo tạo giá trị cao hơn nhiều ô địa hình lặp lại. [Starmap](https://help.bethesda.net/app/answers/detail/a_id/61656/~/starmap---starfield) · [Procedural Content System](https://starfield.creationkit.bethesda.net/Procedural_Content_System) |
| **Townscaper** | Chạm để thêm hoặc bớt, xem hình dáng tự điều chỉnh, rồi tự đặt mục tiêu thẩm mỹ. Phản hồi ngay khuyến khích thử. | Cho hành tinh vừa thả có hình dáng đẹp, quỹ đạo gợi ý và nút hoàn tác ngay. Giữ lựa chọn tự do ở chế độ sáng tạo. Trong nhiệm vụ, hiển thị rõ khi bộ trợ giúp tự đặt vận tốc tròn để học sinh biết biến nào đã được quyết định hộ. [Townscaper](https://store.steampowered.com/app/1291340/Townscaper/) |
| **Minecraft Education · Artemis** | Nhóm nhận đề thiết kế, xây một sản phẩm, trình bày quyết định theo tiêu chí giáo viên. Sản phẩm chung tạo cơ hội phân vai. | Mượn mẫu bài giao có mục tiêu, thời lượng và sản phẩm nộp. Chấm cả thiết kế lẫn lý do chọn thông số. Một rubric dùng được trong lớp có giá trị hơn một trình soạn giáo án lớn ở bản thử. [Mission Control: Artemis](https://education.minecraft.net/en-us/blog/mission-control-artemis) |
| **A Slower Speed of Light / NASA Eyes on Exoplanets** | Trò chơi MIT cho người chơi trải nghiệm hậu quả khi tham số của mô hình đổi. NASA cho bật vùng sống được để so sánh các hệ đã quan sát. | Lấy kiểu so sánh hai lần chạy từ MIT và lớp phủ vùng sống được từ NASA. Giải thích biến nào được giữ cố định và điều kiện nào mô hình đang giả định. Bản thử chỉ cần một hệ số hấp dẫn và một dải thông lượng. [MIT Game Lab](https://gamelab.mit.edu/games/a-slower-speed-of-light/) · [NASA Eyes on Exoplanets](https://science.nasa.gov/exoplanets/eyes-on-exoplanets/) |

## 2. Vật lí và toán trở thành cách chơi

**Cho học sinh gặp một hiện tượng trước khi đưa công thức.** Ở bàn Genesis, một đầu dò được phóng về phía trước rồi lao xuống sao. Lần hai, học sinh xoay mũi tên vận tốc và nhìn đường dự báo đổi ngay. Khi đầu dò đã chuyển sang quỹ đạo phù hợp, học sinh dùng mũi tên lực để giải thích vì sao đầu dò vẫn liên tục bị kéo về tâm. Sau đó game trao một hệ mới với bán kính hoặc khối lượng sao khác. Áp dụng được điều vừa tìm ra ở hệ mới có giá trị hơn nhớ đúng thông số của hệ mẫu.

Vòng chơi mỗi nhiệm vụ gồm bốn bước:

1. **Dự đoán bằng thao tác.** Kéo mũi tên, đặt vòng quỹ đạo hoặc đánh dấu đỉnh cú nhảy trước khi chạy.
2. **Thử có kiểm soát.** Cho giữ nguyên các biến còn lại và tua đến lần tiếp cận, lúc bình minh hoặc đỉnh cú nhảy.
3. **Đọc bằng chứng.** Chồng đường dự báo lên đường đã đo. Khi hụt mục tiêu, chỉ điểm chênh lệch và gợi ý một thứ đáng kiểm tra.
4. **Dùng lại quy luật.** Mở biến thể có điều kiện khác, hoặc ghi thiết kế vào sổ tay kèm phép đo. Gợi ý có ba mức gồm hiện tượng, đại lượng cần xem và quan hệ định lượng.

Cách tổ chức này dựa trên bằng chứng về khám phá có hỗ trợ. Phân tích tổng hợp của Alfieri và cộng sự cho thấy khám phá tự do thiếu hỗ trợ thường kém hơn hướng dẫn tường minh, còn khám phá có phản hồi hoặc giàn giáo có kết quả thuận lợi hơn. Nghiên cứu PhET về cách học sinh tương tác cũng gợi ý rằng chỉ dẫn từng cú nhấp dễ thu hẹp việc tự khám phá. Vì vậy, khóa **biến chưa cần**, cho người chơi tự chọn **phép thử tiếp theo**. [Alfieri và cộng sự](https://doi.org/10.1037/a0021017) · [PhET, nghiên cứu về khám phá với mô phỏng](https://doi.org/10.1103/PhysRevSTPER.6.020117)

### Một bí ẩn đủ nhỏ cho bản thử

Một trạm mặt đất chỉ thu được tín hiệu vào một số thời điểm. Nhật ký cho biết khoảng cách từ đầu dò đến sao tại hai lần đo. Bản đồ cho thấy quỹ đạo đầu dò lệch tâm. Ăng-ten dưới mặt đất cho người chơi xem khoảng thời gian nó nhìn thấy đầu dò. Người chơi có thể gặp ba manh mối theo thứ tự bất kỳ. Khi hiểu quỹ đạo, họ tua tới lần tín hiệu trở lại và mở bản ghi. Sổ tay tự nối các phép đo đã gặp. Đồng đội đến muộn có thể đọc lại và kiểm chứng.

Ba tiêu chí nhiệm vụ nên được viết ngay trên dụng cụ:

- **Cứu quỹ đạo.** Đầu dò phải chuyển động trên quỹ đạo liên kết và điểm gần sao nhất phải ở ngoài bán kính an toàn. Cho tua nhanh vài vòng để thấy hệ quả. Phần kiểm tra dùng điều kiện quỹ đạo, vì hình vẽ có thể khiến một lần suýt va trông như an toàn.
- **Nhảy cao 10 m.** Giữ cùng vận tốc bật, chỉnh trường hấp dẫn và đo bằng cột mốc. Đạt khi đỉnh cú nhảy trong khoảng 9,5–10,5 m. Mục tiêu là chọn điều kiện vật lí, vì vậy nút bật chuẩn hóa bảo đảm kết quả độc lập với độ khéo tay.
- **Đặt hành tinh vào vùng sống được.** Trong bài nhập môn, dùng quỹ đạo tròn và một dải thông lượng theo mô hình. Khi độ sáng sao tăng bốn lần, cho học sinh thử dời hành tinh ra gấp đôi để giữ nguyên thông lượng. Gắn nhãn “giả định khí quyển kiểu Trái Đất” bên cạnh dải màu. [NASA, định luật Kepler](https://science.nasa.gov/solar-system/orbits-and-keplers-laws/) · [Kopparapu và cộng sự, giới hạn vùng sống được](https://arxiv.org/abs/1301.6674)

### Co-op và tiến bộ

Tổ đội hai người dùng chung một hệ. **Người quan sát** có số đo và dấu thời điểm, **người điều khiển** có thao tác thay đổi quỹ đạo. Muốn hoàn thành, người quan sát ghim số đo lên bản đồ chung, người điều khiển dùng nó để đặt lần thử, rồi cả hai xác nhận cùng một cấu hình. Đổi vai ở biến thể kế tiếp. Mỗi người có thao tác riêng và thông tin có thể truyền bằng nút ghim, nên không cần thoại hoặc gõ nhanh. Nghiên cứu của Smith và cộng sự cho thấy thảo luận bạn học có thể cải thiện kết quả ở câu hỏi khái niệm tương tự. Việc hai vai có thực sự tạo đối thoại trong game là giả thuyết cần quan sát. [Smith và cộng sự](https://pubmed.ncbi.nlm.nih.gov/19119232/)

Tiến bộ đến từ bài toán giàu biến hơn. Người mới căn bằng mũi tên, người đã hiểu nhận ba phép đo và phải tự đặt thông số, người chơi nâng cao giải thích vì sao mô hình hai vật thể và ba vật thể cho kết quả khác nhau. Dụng cụ được giới thiệu khi lần đầu có ích, còn chế độ sáng tạo cho dùng ngay. Điểm kết thúc đẹp của một phiên là một hệ có thể lưu, mở lại và đưa bạn xem.

## 3. Thiết kế cho học sinh THPT Việt Nam

| Khối | Liên hệ với GDPT 2018 | Cách dùng trong realm |
|---|---|---|
| **10** | Vật lí có chuyển động tròn, lực hướng tâm, công và năng lượng. Chuyên đề lựa chọn 10.2 có Trái Đất và bầu trời. Toán có hàm số, đồ thị, vectơ trong mặt phẳng và elip. | Căn vectơ vận tốc đầu dò, đo $v^2/r$, đọc đường cao độ của cú nhảy, tìm tiêu điểm quỹ đạo. Quan sát chuyển động biểu kiến của sao từ mặt đất là bài nối sang chuyên đề. |
| **11** | Định luật hấp dẫn Newton, $g=GM/r^2$ và thế hấp dẫn thuộc **chuyên đề lựa chọn Vật lí 11.1**. Toán có lũy thừa, hàm mũ và lôgarit. | Đo $g$ ở hai khoảng cách. Mở tùy chọn đồ thị log–log để tìm độ dốc $-2$ từ số đo. Giáo viên có thể chọn bản dùng tỉ số cho lớp chưa học lôgarit. |
| **12** | Toán có vectơ và tọa độ trong không gian, phương trình mặt cầu. Vật lí có vật lí nhiệt và khí lí tưởng. | Dùng tọa độ để đặt điểm đáp theo pháp tuyến và kiểm tra hướng chiếu sáng. Nhiệm vụ nhiệt có thể so công suất nhận với mức tăng nhiệt trong một mô hình giản lược. Tán xạ Rayleigh và vùng sống được là nội dung mở rộng liên môn. |

Đặt nhãn **cốt lõi**, **chuyên đề lựa chọn** hoặc **mở rộng** trên mỗi thẻ giáo viên. Kepler phù hợp để nối chuyển động tròn, lực hấp dẫn và elip. Báo cáo không giả định Kepler là yêu cầu cốt lõi riêng của Vật lí THPT. Với ôn thi, giá trị trực tiếp nằm ở đổi đơn vị, đọc đồ thị, suy luận tỉ lệ và chỉ ra giả thiết. Chẳng hạn cho học sinh đọc đồ thị $g(r)$ của hệ đã xây rồi giải thích vì sao tăng $r$ gấp đôi làm $g$ còn một phần tư. [Phụ lục Toán và Vật lí của GDPT 2018](https://thvanphuc.edu.vn/uploads/c1vanphuc/laws/thong-tu-32-2018-tt-bgddt-ban-hanh-chuong-trinh-giao-duc-pho-thong-moi.pdf) · [Cục Quản lý chất lượng, đề tham khảo tốt nghiệp THPT từ 2025](https://vqa.moet.gov.vn/vi/news/tin-tuc-su-kien/de-thi-tham-khao-ky-thi-tot-nghiep-thpt-tu-nam-2025-159.html)

**Động lực.** Theo lý thuyết tự quyết, cho học sinh chọn thứ tự trạm và cách thiết kế để hỗ trợ **tự chủ**, cho thấy dự đoán ngày càng chính xác để hỗ trợ **cảm nhận năng lực**, và giao một vai có đóng góp rõ để hỗ trợ **gắn kết**. Dùng nguyên lý flow để chỉnh độ khó theo việc học sinh đang làm được gì. Bản dễ giữ một biến, bản khó thêm một ràng buộc, cả hai đều phản hồi nhanh và có thể thử lại. Các nghiên cứu này định hướng thiết kế. Mức phù hợp với học sinh Việt Nam sẽ được kiểm tra qua playtest. [Ryan, Rigby và Przybylski](https://doi.org/10.1007/s11031-006-9051-8) · [Jenova Chen, Flow in Games](https://jenovachen.com/flowingames/thesis.htm)

**Phiên ngắn và chơi cùng lớp.** Nhắm 3–6 phút cho một nhiệm vụ và dưới một phút tới thao tác có hậu quả đầu tiên. Trên điện thoại, cho chọn điểm đáp và chỉnh thông số bằng nút nấc có số đọc được. Cảm ứng cần làm được toàn bộ nhiệm vụ, kể cả tạm dừng và trở về bàn Genesis. Lưu tại mốc thử để học sinh có thể tiếp tục sau khi đóng tab. Thi theo lớp dùng cùng cấu hình xuất phát và vinh danh nhiều hạng mục, như “lập luận rõ nhất”, “ít lần sửa nhất với bằng chứng đầy đủ” và “ảnh cho thấy hiện tượng rõ nhất”. Chia sẻ bằng ảnh kèm thẻ công thức hoặc bản sao hệ chỉ đọc trong lớp. Mặc định dùng bí danh khi trưng bày. Xu, nếu có, là mức cố định do server cấp một lần, với thông tin công khai và không kèm chuỗi ngày, rương ngẫu nhiên hay phần thưởng hết hạn.

**Giá trị cho giáo viên.** Một bài giao cần có mã hệ khởi đầu, khối và mục tiêu, thời lượng dự kiến, hai tiêu chí đạt, một ví dụ phản hồi. Phiếu kết quả cho thấy giá trị ban đầu, lần chỉnh cuối, số đo và một dòng giải thích do nhóm chọn. Giáo viên có thể phân biệt học sinh làm được nhờ hiểu quan hệ với học sinh dùng nhiều gợi ý. Bản thử chỉ cần phiếu có thể mở lại và bảng tổng hợp nhỏ theo lớp, với dữ liệu tối thiểu phục vụ bài giao.

## 4. Kỹ thuật web cho Iris Xe và điện thoại

### Hai hệ tọa độ, hai bộ đại lượng có nhãn rõ

Bàn Genesis tính quỹ đạo trong hệ tọa độ riêng, với đơn vị hiển thị phù hợp như AU và năm. Cảnh mặt đất dùng mét, gốc tọa độ gần hành tinh, bán kính chơi 50–300 m. Hai cảnh chia sẻ danh tính hành tinh và hướng chiếu sáng. Dụng cụ ghi rõ **mô hình quỹ đạo** hoặc **phòng đo mặt đất**. Gán riêng tham số hấp dẫn $\mu=GM$ cho phòng đo theo $g$ mục tiêu. Nếu lấy bán kính 100 m với mật độ đá thông thường, trọng lực sẽ quá thấp cho phần đi bộ dự kiến. Quyết định dùng hai mô hình giúp giữ cả phép đo $g(r)$ lẫn quỹ đạo dễ đọc mà không dùng chung một khối lượng sai tỉ lệ.

| Hạng mục | Quyết định bản thử | Điều kiện mở rộng |
|---|---|---|
| **Địa hình cầu** | Hai lưới cầu chuẩn bị trước, một vật liệu toon, các mốc đi bộ tạo bằng hình học thật. Shader thêm màu và chi tiết nhỏ. Collider lấy từ cùng mặt cầu hoặc trường cao độ với lưới, để thước nhảy và điểm chạm đất khớp hình. | Cube-sphere chia chunk có ích nếu sau này cần phủ bề mặt lớn với nhiều cấp chi tiết. Nó đòi hỏi xử lý mép nối, streaming và collider. SDF phù hợp một hiệu ứng hoặc hang đặc biệt sau khi đo chi phí. |
| **Controller** | Tính hướng lên $\hat n=(p-c)/\lVert p-c\rVert$. Chiếu hướng di chuyển của camera lên mặt phẳng tiếp tuyến. Tích phân trọng lực $-\mu\hat n/r^2$ bằng bước cố định. Dò sàn theo hướng về tâm và giữ đỉnh nhảy theo khoảng cách đến tâm. Làm mượt camera độc lập với phép đo. | Thử qua hai cực, qua đường nối lưới, khi hướng nhìn gần song song với pháp tuyến, khi nhảy và sau khi tab quay lại. Điểm đáp cho trước hướng tiếp tuyến để camera có hướng ổn định ngay. |
| **Bầu trời và ngày đêm** | Dùng gradient trời theo góc tới sao, màu hoàng hôn theo đường nhìn và một viền khí quyển từ xa. Trạm quang học minh họa $\sigma\propto\lambda^{-4}$ với cùng phổ sao. Quay hệ chiếu sáng quanh cảnh mặt đất để hiện ngày đêm mà collider đứng yên. | Khi dạy độ dài ngày, phân biệt chu kỳ tự quay với thời gian giữa hai lần sao qua kinh tuyến. Trong ca đồng phẳng, quay cùng chiều, $1/T_{\rm ngày}=\left|1/T_{\rm quay}-1/T_{\rm quỹ\ đạo}\right|$. Tại đồng bộ quay, sao đứng gần cố định trong mô hình này. [NASA, tán xạ Rayleigh](https://science.nasa.gov/resource/rayleigh-scattering-in-exoplanet-atmospheres/) |
| **Chuyển hành tinh** | Chọn điểm đáp trên bàn sao, xem cảnh tàu hoặc cổng ngắn, rồi gắn cảnh mặt đất. Dựng trước tài nguyên nhỏ cần cho điểm đáp. Khôi phục camera và tham số theo hành tinh đích, tách avatar theo địa điểm. | Chỉ giữ một bề mặt chi tiết hoạt động trên mỗi client. Dùng đĩa hoặc lưới đơn giản cho thiên thể xa. Tái sử dụng `components/world/ui/WormholeTravel.tsx` và trạng thái tải tại `components/world/ui/transit.ts`. |

### Kepler trước, n-body khi có câu hỏi cần n-body

**Genesis bản thử.** Dùng nghiệm hai vật thể cho từng hành tinh quanh sao chính. Học sinh đặt vị trí và chỉnh vectơ vận tốc. Từ đó tính quỹ đạo, năng lượng riêng $\epsilon=v^2/2-\mu/r$ và khoảng cách cận điểm. Hiển thị công cụ đặt vận tốc tròn $v_c=\sqrt{\mu/r}$ dưới dạng trợ giúp có nhãn. Tua thời gian bằng cách đánh giá nghiệm tại thời điểm cần xem, có tạm dừng và tua lại. Kiểm tra quỹ đạo liên kết và cận điểm an toàn theo từng vật thể. Những đường quỹ đạo vẽ chồng lên nhau chỉ là tín hiệu cần kiểm tra thêm. [NASA, quỹ đạo và các định luật Kepler](https://science.nasa.gov/solar-system/orbits-and-keplers-laws/)

**Bài “ổn định 100 năm”.** Bắt đầu với một sao và hai hành tinh đồng phẳng trong dải điều kiện đầu có giới hạn. Cộng lực từng cặp $O(N^2)$, dùng leapfrog bước cố định và chạy trong worker cho bản xem trước. Chọn bước từ ca quỹ đạo nhanh nhất rồi kiểm bằng cách giảm bước một nửa và đối chiếu với nghiệm tham chiếu. Tua nhanh bằng cách tính thêm bước hoặc phát lại mẫu đã tính. Công bố ba tiêu chí đạt gồm tránh ngưỡng tiếp cận gần, giữ các vật trong biên khảo sát và giữ biến thiên bán trục lớn trong dung sai ghi trên đề. Theo dõi sai số năng lượng và mômen động lượng như **kiểm tra chất lượng số**. Nếu bước nhỏ hơn đổi phán quyết hoặc có tiếp cận nằm ngoài miền đã kiểm, trả “chưa đủ độ tin cậy”. Kết quả được ghi là “qua lần thử 100 năm”. [REBOUND](https://rebound.hanno-rein.de/) · [REBOUND, xử lý tiếp cận gần](https://rebound.hanno-rein.de/ipython_examples/CloseEncounters/)

**Thí nghiệm hấp dẫn.** Cho so $G_{\rm mô\ hình}/G_{\rm chuẩn}=1$ và $2$, giữ nguyên vị trí, vận tốc ban đầu, khối lượng và độ sáng. Khi xuất phát từ quỹ đạo tròn ở ca chuẩn, nhân đôi $G$ mà giữ nguyên vận tốc sẽ tạo quỹ đạo elip đi vào gần sao hơn. Nếu dùng lại trợ giúp vận tốc tròn, phải hiển thị đó là **một thí nghiệm khác**. Hệ số này chỉ thay luật hấp dẫn Newton của hệ đang thử. Bài toán biến thiên hằng số vật lí của vũ trụ đòi hỏi xác định các đại lượng không thứ nguyên và những mô hình vật lí liên quan. [Duff, vai trò của hằng số không thứ nguyên](https://arxiv.org/abs/1412.2040)

### Đồng bộ, chấm và ngân sách

- **WebSocket.** Phòng 40 người là nơi tập hợp. Mỗi thí nghiệm có tối đa hai người sửa ở bản thử. Server giữ `revision`, quyền vai, cấu hình và mốc thời gian mô phỏng. Lệnh sửa có ID và phiên bản dự kiến. Khi mất kết nối, gửi lại trạng thái đầy đủ, phối hợp chạy từ phiên bản đã xác nhận. Client có thể vẽ preview mượt, nhưng không cần đồng nhất từng bit giữa các trình duyệt. Chuyển thời gian và sự kiện dựa vào trạng thái đã được server xác nhận. Tài liệu dự án có tiền lệ đồng bộ và chuyển tiếp boss, còn thí nghiệm nhận xu cần server tự chấm công thức hoặc đầu vào đã lưu. Giao dịch cấp xu dùng khóa cấp thưởng duy nhất theo người chơi và thử thách để lần gửi lại không cấp trùng. Tham chiếu `lib/world/bossNet.ts`, `lib/world/bossRelay.ts` và `docs/ai-reviews/game-3d/PLAN.md`.
- **Mức thấp ban đầu.** Nhắm 30 FPS, p95 thời gian giữa khung $\leq 40$ ms trong cảnh chơi ổn định, ngân sách JS của realm trên luồng chính p95 $\leq 8$ ms, tối đa khoảng 100 draw calls và 150 nghìn tam giác mỗi khung kể cả avatar. Khởi đầu với tối đa tám avatar chi tiết gần nhất, ưu tiên bạn cùng nhóm. Hiện người khác bằng dấu vị trí hoặc tên khi cần. DPR mức thấp 0,75–1,0, một lượt vẽ cảnh chính, vật trang trí lặp bằng instancing, hạn chế đổ bóng động. Đây là điểm xuất phát để đo, vì thời gian GPU còn phụ thuộc diện tích phủ màn hình và shader. [MDN, WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) · [Three.js, WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer)
- **Đo và giảm tải theo nguyên nhân.** `components/world/ui/RenderTools.tsx` đã có chụp PNG và bộ đếm FPS, draw calls, tam giác, thời gian JS trong vòng vẽ. Bổ sung ghi p95 xuyên qua cả tải cảnh, chỉnh thanh trượt và nhận gói mạng. Đo Android sau 10 phút để thấy ảnh hưởng nhiệt. Nếu nghẽn CPU, giảm số avatar cập nhật, số nhãn và cập nhật React mỗi khung. Nếu nghẽn GPU, giảm DPR, độ trong suốt và hậu kỳ. Hai nguồn nghẽn cần phép thử riêng. Tái sử dụng kinh nghiệm chuyển dữ liệu và loại kết quả worker lỗi thời từ `docs/ai-reviews/voxel-world/PLAN.md`. [MDN, WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)

## 5. Lát cắt 2–3 tuần, điều kiện đạt và lộ trình

### Nội dung bàn giao

| Mốc | Nội dung có thể chơi và kiểm chứng |
|---|---|
| **Tuần 1** | Một cổng từ hub, một bàn Genesis, một sao và tối đa hai hành tinh. Đặt vị trí, chỉnh hai thành phần vận tốc, xem đường dự báo, chạy, tạm dừng, tua và đặt lại. Nhiệm vụ **Cứu đầu dò** với hai cấu hình xuất phát. Một bản so sánh hệ số hấp dẫn $1\times/2\times$ trên cùng điều kiện đầu. |
| **Tuần 2** | Hai hành tinh dựng sẵn, bán kính 100 m và 150 m, mỗi nơi một điểm đáp. Hành tinh thứ nhất có đường chạy ngắn và thước nhảy, hành tinh thứ hai có đài quan sát ngày đêm và hai màu trời mẫu. Thêm **Cú nhảy 10 m** và **Dời nhà cho hành tinh**. Một thẻ kết quả có ảnh, thông số và phép đo. Điều khiển chuột, bàn phím và cảm ứng. |
| **Tuần 3** | Một nhiệm vụ hai người **Giải mã tín hiệu** với đổi vai, một cấu hình giao bài cho giáo viên và một phiếu kết quả. Chạy playtest, đo phòng 40 kết nối và sửa lỗi ưu tiên. Nếu chỉ có hai tuần, giữ nhiệm vụ hai người ở cùng bàn sao với dữ liệu và quyền thao tác riêng. Dùng chuyển cảnh sẵn và ảnh chụp thủ công để dành thời gian kiểm thử. |

Giả định lịch này có hai kỹ sư làm song song và một người phụ trách nội dung có thể chuẩn bị hai bề mặt đơn giản. Lát cắt nên dùng mẫu nhân vật, cổng và giao diện sẵn có. Phép thử n-body ngoại tuyến có thể thực hiện song song để quyết định phạm vi mở rộng.

### Playtest với học sinh

**Vòng 1:** sáu học sinh thuộc ba khối, thử cá nhân trên laptop tích hợp và điện thoại. Quan sát họ thao tác mà chưa được giảng bài. Ghi thời điểm thấy kết quả đầu tiên, chỗ hiểu nhầm đơn vị, lần nhờ trợ giúp và cảm giác camera. **Vòng 2:** 18–24 học sinh và hai giáo viên, thử theo cặp. Cho mỗi người tự dự đoán trước, thảo luận khi chơi và tự giải bài chuyển giao sau. Đổi vai giữa hai lượt. Dùng bài trước/sau tương đương với thông số khác và tráo thứ tự phiên bản. Xin phép thu thập dữ liệu theo quy trình của trường, dùng mã người tham gia và ghi nhận trên bài làm. Mẫu này giúp ra quyết định thiết kế, với khả năng khái quát còn hạn chế.

| Điều cần biết | Ngưỡng quyết định đề xuất |
|---|---|
| **Học sinh vào được vòng chơi** | Ít nhất 80% tạo được hiệu ứng đầu tiên trong 60 giây, ít nhất 75% hoàn thành nhiệm vụ đầu trong 6 phút mà không cần người hướng dẫn thao tác hộ. |
| **Học sinh chuyển giao được** | Ít nhất 70% dự đoán đúng chiều thay đổi trong một cấu hình mới và nêu được một lý do. Mục tiêu chênh ít nhất 20 điểm phần trăm so với đầu phiên. Chấm riêng dự đoán và giải thích, rồi xem lại các ca đoán đúng nhưng giải thích sai. |
| **Hai vai có ý nghĩa** | Ít nhất 75% cặp dùng thông tin từ cả hai vai trong lời giải. Quan sát xem có người chỉ đọc một con số rồi chờ hết lượt hay không. |
| **Máy mục tiêu chạy được** | Đạt ngân sách mục 4 trên Iris Xe và ít nhất hai điện thoại mục tiêu đã ghi rõ máy, hệ điều hành và trình duyệt. Chạy 40 kết nối với nhiều nhóm đồng thời, thử đổi cảnh, ngủ tab và nối lại. Cảnh tiếp tục từ đúng phiên bản và lần nộp lại không cấp thêm xu. |
| **Giáo viên đọc được bằng chứng** | Hai giáo viên có thể chọn bài phù hợp và giải thích bằng chứng đạt của một nhóm trong khoảng hai phút. Thu phản hồi về đại lượng và thuật ngữ cần đổi trước khi thêm báo cáo. |

**Giả định rủi ro nhất** là học sinh hiểu mối quan hệ giữa hai thang đo thay vì tưởng hành tinh đá 100 m có trọng lực như hành tinh thật. Kiểm tra ngay ở vòng đầu bằng cách hỏi hai số chỉ bán kính đang đo gì. Rủi ro thứ hai là camera cầu gây khó chịu, kiểm bằng hai phút đi vòng trên cảm ứng trước khi thêm địa hình. Thứ ba là chỉnh thanh trượt mò cũng qua bài, kiểm bằng bài chuyển giao và sửa cơ chế phản hồi trước khi thêm nhiệm vụ. Thứ tư là hai vai chỉ làm tăng thời gian chờ, kiểm bằng quan sát đóng góp riêng của từng người.

### Hai đợt mở rộng

1. **Động lực học hệ sao.** Thêm n-body có biên kiểm chứng, thử thách 100 năm, kịch bản tiếp cận gần và ảnh phát lại Kepler/n-body đặt cạnh nhau. Mỗi hệ có mã định danh, phiên bản mô hình và dấu thời điểm để nhóm khác chạy lại cùng điều kiện. Ưu tiên đợt này nếu học sinh chuyển giao được từ bàn quỹ đạo sang hệ mới và đòi hỏi thêm tương tác giữa các vật.
2. **Đài quan sát của lớp.** Thêm trạm quang học, thí nghiệm độ dài ngày, hai puzzle phân vai bằng dữ liệu từ nhiều điểm đáp, thư viện bản sao hệ trong lớp và phiếu giao bài mở rộng. Mở so sánh khí quyển theo thành phần hoặc mật độ sau khi học sinh đọc đúng dải thông lượng và giải thích được giả thiết.

**Các bẫy cần loại khỏi phạm vi:** bay liền mạch từ quỹ đạo xuống đất, thiên hà thủ tục vô hạn, ráp tàu theo linh kiện, voxel hóa bề mặt cầu, khí hậu hoặc sinh quyển hoàn chỉnh, nhiều hằng số vật lí điều chỉnh đồng thời, giao dịch tài nguyên, bốn mươi avatar chi tiết trong một cảnh và bảng xếp hạng theo thời gian online. Mỗi hạng mục này nên có bài toán học tập hoặc bằng chứng thử nghiệm đủ cụ thể trước khi chiếm lịch phát triển.

## 6. Danh mục nội dung cụ thể

### 10 nhiệm vụ

| Nhiệm vụ | Hành động và bằng chứng đạt | Công thức hoặc liên hệ lớp |
|---|---|---|
| **1. Cứu đầu dò** · Lát cắt | Xoay vectơ vận tốc và chỉnh độ lớn. Vượt bài khi quỹ đạo liên kết và cận điểm vượt ngưỡng an toàn. | $v_c=\sqrt{GM/r}$, $a_c=v^2/r$. Vật lí 10, Toán 10. Hấp dẫn là phần nối sang chuyên đề 11.1. |
| **2. Cú nhảy 10 m** · Lát cắt | Chọn $g$, bật chuẩn $v_0=6$ m/s trên hành tinh $R=100$ m. Thước xác nhận 9,5–10,5 m. $g(R)=1{,}98$ m/s² cho đỉnh đúng 10 m trong mô hình xuyên tâm. | $v_0^2/2=GM(1/R-1/(R+h))$. Vật lí 10 về năng lượng, chuyên đề 11.1 về thế hấp dẫn. |
| **3. Dời nhà cho hành tinh** · Lát cắt | Khi $L$ tăng bốn lần, đặt quỹ đạo tròn mới sao cho đồng hồ đo thông lượng trở về mức cũ. | $S=L/(4\pi r^2)$. Toán 10 về hàm số, Toán 11 về lũy thừa. Vùng sống được là mở rộng. |
| **4. Một năm dài bao nhiêu?** | Đo chu kỳ ở hai quỹ đạo cùng sao. Dùng hai số đo đặt vị trí thứ ba để có chu kỳ được giao. | $T^2\propto a^3$. Toán 11 về lũy thừa, Kepler là mở rộng từ Vật lí 10. |
| **5. Tìm tâm sai** | Đặt hai chốt tiêu điểm trên dấu quỹ đạo và dùng cận điểm, viễn điểm để chỉnh elip cho khớp. | $e=(r_a-r_p)/(r_a+r_p)$. Toán 10 về elip, mở rộng sang chuyên đề 10.3. |
| **6. Cân hành tinh từ xa** | Lấy hai phép đo gia tốc từ các bán kính khác nhau, dùng chúng để tìm khối lượng và kiểm tra chéo. | $M=gr^2/G$, độ dốc log–log của $g$ theo $r$ bằng $-2$. Chuyên đề Vật lí 11.1, Toán 11. |
| **7. Hẹn bình minh** | Chỉnh tốc độ tự quay để bình minh tới trong cửa sổ dự kiến, rồi giải thích vì sao đổi năm có thể đổi độ dài ngày Mặt Trời. | Tốc độ góc tương đối $\omega_{\rm quay}-\omega_{\rm quỹ\ đạo}$. Vật lí 10, nối chuyên đề 10.2. |
| **8. Màu của hoàng hôn** | So số đo tán xạ của hai bước sóng. Đổi độ dài đường qua khí quyển và chụp lại hai cảnh dưới cùng phổ sao. | $\sigma\propto \lambda^{-4}$. Toán 11 về lũy thừa. Tán xạ là mở rộng từ kiến thức sóng Vật lí 11. |
| **9. Trạm đúng hướng** | Đặt điểm đáp và xoay pin để nhận trên 90% công suất chiếu trực diện trong cùng thời điểm. | Mặt cầu $\lVert p-c\rVert=R$, công suất theo $\max(0,\hat n\cdot\hat s)$. Toán 12 về tọa độ và tích vô hướng. |
| **10. Một thế kỷ yên ổn** | Chỉnh khoảng cách hoặc khối lượng hai hành tinh trong biên đề bài. Chạy n-body 100 năm và đính kèm thời điểm hai vật đến gần nhau nhất. | Lực Newton và tổng vectơ gia tốc. Chuyên đề Vật lí 11.1, Toán 12. Kiểm tra ổn định hữu hạn là mở rộng. |

### 5 khoảnh khắc gây ấn tượng

| Cảnh | Hiện tượng học sinh nhìn thấy |
|---|---|
| **Đi xuống phía bên kia hành tinh** | Bạn đứng ở phía đối diện trông bị lộn ngược từ xa. Mũi tên của cả hai vẫn hướng về tâm. Pháp tuyến và vectơ trong không gian, **Toán 12**. |
| **Một cú nhảy qua cột mốc 10 m** | Hai hình bóng nhảy với cùng vận tốc đầu nhưng cao khác nhau. Đồ thị đổi ngay sau lần chạy. Bảo toàn cơ năng, **Vật lí 10**, nối chuyên đề **11.1**. |
| **Quỹ đạo đổi hình ngay trên bàn sao** | Chồng hai đường từ cùng trạng thái ban đầu với $G$ khác nhau. Người chơi thấy quỹ đạo ở ca $2\times$ đi sâu hơn về phía sao. Lực hấp dẫn Newton, **chuyên đề Vật lí 11.1**. |
| **Vành vùng sống được dịch ra** | Độ sáng tăng bốn lần, dải thông lượng mục tiêu dịch tới khoảng cách gấp đôi. $r\propto\sqrt L$, **Toán 11**, mở rộng thiên văn. |
| **Bầu trời vừa chuyển màu** | Cùng một sao, cảnh nhìn cao và cảnh sát chân trời cho màu khác nhau. Hiện hai kênh bước sóng ở trạm đo. Quan hệ $\lambda^{-4}$, **Toán 11**, mở rộng vật lí sóng. |

### 5 puzzle co-op

| Puzzle | Vì sao cần hai người | Liên hệ |
|---|---|---|
| **1. Giải mã tín hiệu** · Lát cắt | Người dưới đất ghim cửa sổ thu. Người ở bàn Genesis dùng chu kỳ dự đoán lần đi qua kế tiếp và chạy thử. Đổi vai với một cấu hình khác. | $T=2\pi/\omega$ ở ca tròn, **Vật lí 10**. |
| **2. Chỉ một lần chỉnh vận tốc** | Người quan sát thấy cận điểm và hướng chuyển động. Người điều khiển đặt vectơ hiệu chỉnh. Sau lần thử đầu, cả hai dùng cùng đồ thị để chọn lượt kế tiếp. | Cộng vectơ, thành phần tiếp tuyến và xuyên tâm, **Toán 10**. |
| **3. Hai cao độ, một khối lượng** | Mỗi người vận hành một trạm đo ở bán kính khác nhau. Nhóm phải ghép hai số đo để kiểm tra chúng có suy ra cùng $GM$ hay không. | $g_1r_1^2=g_2r_2^2$, **chuyên đề Vật lí 11.1**. |
| **4. Trạm pin song sinh** | Hai người đứng tại hai điểm đáp. Mỗi người chỉnh một tấm pin. Cả hai phải đạt ngưỡng trong cùng thời điểm, với mũi tên chỉ hướng sao được chia sẻ. | Tích vô hướng và pháp tuyến mặt cầu, **Toán 12**. |
| **5. Lịch gặp lại** | Mỗi người nắm thời điểm qua mốc và chu kỳ của một đầu dò. Họ cùng đặt thời điểm chụp hai đầu dò trong một cửa sổ quan sát chung. | Pha $\theta(t)=\theta_0+\omega t$ theo modulo $2\pi$, **Vật lí 10**, nối lượng giác **Toán 11**. |

## Nguồn

- **Chương trình và khảo thí.** [Thông tư 32/2018/TT-BGDĐT, văn bản gốc](https://vbpl.vn/FileData/TW/Lists/vbpq/Attachments/146721/VanBanGoc_32-2018-TT-BGDDT.pdf) · [Bản có phụ lục môn Toán và Vật lí](https://thvanphuc.edu.vn/uploads/c1vanphuc/laws/thong-tu-32-2018-tt-bgddt-ban-hanh-chuong-trinh-giao-duc-pho-thong-moi.pdf) · [Đề thi tham khảo tốt nghiệp THPT từ 2025](https://vqa.moet.gov.vn/vi/news/tin-tuc-su-kien/de-thi-tham-khao-ky-thi-tot-nghiep-thpt-tu-nam-2025-159.html)
- **Học tập và động lực.** [Alfieri và cộng sự, khám phá có hỗ trợ](https://doi.org/10.1037/a0021017) · [PhET, nghiên cứu thiết kế tương tác](https://doi.org/10.1103/PhysRevSTPER.6.020117) · [Smith và cộng sự, thảo luận bạn học](https://pubmed.ncbi.nlm.nih.gov/19119232/) · [Ryan, Rigby và Przybylski, lý thuyết tự quyết trong trò chơi](https://doi.org/10.1007/s11031-006-9051-8) · [Jenova Chen, flow](https://jenovachen.com/flowingames/thesis.htm)
- **Thiên văn và mô phỏng.** [NASA, định luật Kepler](https://science.nasa.gov/solar-system/orbits-and-keplers-laws/) · [NASA, tán xạ Rayleigh](https://science.nasa.gov/resource/rayleigh-scattering-in-exoplanet-atmospheres/) · [Kopparapu và cộng sự, vùng sống được](https://arxiv.org/abs/1301.6674) · [Duff, hằng số không thứ nguyên](https://arxiv.org/abs/1412.2040) · [REBOUND, tích phân n-body](https://rebound.hanno-rein.de/)
- **Thiết kế và triển khai.** Các nguồn sơ cấp của từng game nằm cạnh nhận định trong mục 1. [GDC, Outer Wilds](https://www.gdcvault.com/play/1027368/Independent-Games-Summit-Sparking-Curiosity) · [Kestin, dùng KSP để dạy Kepler](https://arxiv.org/abs/2508.13259) · [MDN, WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) · [Three.js, WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer)