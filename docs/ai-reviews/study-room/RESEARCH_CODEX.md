<!-- Nghiên cứu do Codex (gpt-6.2-sol, --search, sandbox read-only) thực hiện ngày 29/11/2026 theo yêu cầu của người dùng. Ghi chú kiểm chứng của Claude ở cuối file. -->

# Học cùng nhau — thư viện như tranh vẽ

## 1. Mỹ thuật và bố cục

**Dựng phòng 24 × 20 m, cao 9 m** để có diện tích khoảng 2,6 lần phòng hiện tại. Dùng bốn cụm bàn, mỗi cụm 3–4 ghế, quanh lối chính rộng 2 m. Cửa sổ vòm cao 6 m là điểm hút mắt từ cửa vào. Khung cửa và mép kệ tạo tiền cảnh, bàn và đèn tạo trung cảnh, cửa sổ cùng tán cây tạo hậu cảnh. Cho kệ cao 4–5 m lặp theo nhịp cột. Chừa hốc thiền 5 × 5 m ngoài luồng đi chính, với thảm thấp, một cây và một mảng tường trống.

| Bảng màu | Bóng sâu | Gỗ | Tường | Ngoài cửa | Ánh đèn | Cây |
|---|---|---|---|---|---|---|
| Hoàng hôn ấm | `#382D3B` | `#79513F` | `#C8AC8B` | `#8492AE` | `#FFC789` | `#59664F` |
| Sáng mưa mát | `#2C3D4B` | `#685750` | `#B9C4C2` | `#91B3C7` | `#EFC893` | `#59766A` |

- **Tham chiếu nội thất.** *Whisper of the Heart* gợi cách gom sách và đồ cổ thành cụm có câu chuyện. *Howl* cho ánh lửa hổ phách và bóng tím, *Kiki* cho gỗ và vải giản dị, *Arrietty* cho chi tiết thực vật ở tiền cảnh. Mượn nhịp vòm và tỉ lệ từ Sumeru/Akademiya, cách gom đồ thành góc ở Serenitea Pot, các lớp khung và đèn từ sảnh Reverie của *Honkai: Star Rail*.
- **Chất tranh.** Lấy cảnh cửa sổ và chuyển động chậm từ *Lofi Girl*, mảng màu lớn từ *Spiritfarer*, cụm đồ kể chuyện từ *Unpacking* và *Eastward*. *A Short Hike*, *Sky* và *Tunic* gợi cách đọc hình khối, dẫn mắt và để khoảng thở. Vẽ theo 3–4 bậc sáng, nét gỗ bản rộng, cạnh sắc quanh điểm nhìn và cạnh mềm ở xa. Giảm độ bóng và chi tiết ở mảng nền.
- **Ánh sáng.** Bake quầng đèn bàn và ánh nảy màu mật ong lên gỗ, giữ vùng cửa sổ xanh mát. Dùng 1–2 tia xiên có bụi nhẹ lúc hoàng hôn. Preset mưa dùng sáng tản, bóng mềm và đèn bàn ấm. Kiểm bố cục bằng ảnh xám từ cửa vào và từ ghế.

**Nguồn** · [Trailer Ghibli](https://gkids.com/studio-ghibli/trailers/) · [Sumeru](https://www.hoyoverse.com/en-us/news/102755) · [Serenitea Pot](https://genshin.hoyoverse.com/en/news/detail/12054) · [Reverie](https://hsr.hoyoverse.com/guidetopenacony) · [Lofi Girl](https://www.lofigirl.com/) · [Spiritfarer](https://thunderlotusgames.com/games/spiritfarer/) · [Unpacking](https://www.unpackinggame.com/) · [Eastward](https://eastwardgame.com/) · [A Short Hike](https://ashorthike.com/) · [Sky](https://thatgamecompany.com/sky/) · [Tunic](https://finji.co/games/tunic/)

## 2. Three.js/R3F trên GPU yếu

| Hạng mục | Mức khởi điểm |
|---|---|
| Laptop iGPU | ≤80 draw call, ≤120.000 tam giác, DPR 1–1,25 |
| Điện thoại tầm trung | ≤60 draw call, ≤80.000 tam giác, DPR 0,75–1 |
| Asset mới | GLB 0,75 MB + texture 0,90 + audio 0,65 + phụ trợ 0,15 + dự phòng 0,45 = **2,90 MB** |

- **Bake và UV.** Phương án nhẹ nhất là bake màu và ánh sáng kiến trúc vào atlas **1 × 1024²**, thêm **1 × 512²** cho props, chạy `MeshBasicMaterial`. Với props lặp, dùng AO vertex `COLOR_0` ở những mesh đủ đỉnh quanh chân và góc, hoặc vẽ AO vào atlas. Nếu cần giữ albedo riêng, thử **1 lightmap 1024²** cho kiến trúc, trong cùng hạn mức texture. Trong Blender, pack UV thứ hai không chồng, chừa khoảng 8–16 px giữa đảo ở 1K và bake diffuse Direct + Indirect, bỏ Color. Kiểm GLB có `TEXCOORD_1` → `uv1` trong r17x, gán `lightMap` lúc nạp với `channel = 1`. Albedo dùng sRGB, lightmap lưu tuyến tính dùng `LinearSRGBColorSpace`.
- **Texture và batching.** Dùng ảnh sinh làm chất liệu gốc, sửa tay nhịp vân và vết cọ, bỏ bóng đổ khỏi albedo nếu bake riêng. Thử KTX2 ETC1S cho albedo và UASTC cho gradient dễ lộ lỗi nén. WebP tiết kiệm tải nhưng thường giải nén thành texture GPU không nén. Gộp mesh tĩnh theo cụm kệ và vật liệu để còn culling. `InstancedMesh` cho bàn, ghế và cụm gáy sách. Sách xa dùng mặt kệ vẽ sẵn.
- **Shading và hiệu ứng.** Avatar dùng `MeshToonMaterial` với ramp 3–4 bậc, `NearestFilter`, một đèn chính và rim nhẹ tùy chọn. Dành `MeshStandardMaterial` cho vật cần phản xạ rõ. Tia sáng dùng 1–2 mesh hình nón cụt cộng sáng, gradient alpha và noise nhẹ, bật depth test, tắt depth write. Dùng `FogExp2` nhẹ theo chiều sâu. Nếu cần sương sát sàn, trộn theo độ cao world-space trong shader. Bụi dùng một batch `Points`, **32–64 hạt trên mobile, 64–128 trên laptop**. Bỏ Kuwahara trên mobile vì chi phí lấy mẫu lân cận toàn màn hình. Nếu thử trên desktop, chạy nửa độ phân giải.
- **Nghiệm thu.** Tắt bóng động. Đo `renderer.info` với **16 avatar**, góc thấy nhiều kệ nhất và sau 10 phút trên máy thật. Nhắm p95 ≤33 ms/frame. Nếu vượt, thử giảm DPR và tắt tia trước để kiểm chi phí pixel.

**Nguồn** · [Blender Cycles Bake](https://docs.blender.org/manual/en/5.0/render/cycles/baking.html) · [GLTFLoader r179](https://github.com/mrdoob/three.js/blob/r179/examples/jsm/loaders/GLTFLoader.js) · [Texture](https://threejs.org/docs/pages/Texture.html) · [KTX2](https://threejs.org/docs/pages/KTX2Loader.html) · [Toon](https://threejs.org/docs/pages/MeshToonMaterial.html) · [R3F Performance](https://r3f.docs.pmnd.rs/advanced/scaling-performance) · [Kuwahara](https://www.kyprianidis.com/p/tpcg2010/)

## 3. Thiết kế phiên học chung

Focusmate gợi nghi thức đầu/cuối, Study Together Discord và StudyStream gợi phòng im lặng. Forest cho tiến độ hữu hình, Flocus và lofi.co cho quyền chỉnh bầu không khí, *Animal Crossing* cho cảm giác ghé thăm. Nghiên cứu CHI về video YouTube *Study with me* ghi nhận người xem thích tự chọn ambience và mức hiện diện xã hội. Đây là giả thuyết thiết kế đáng thử với học sinh Việt Nam.

| Ưu tiên | Tính năng | Tác động / công |
|---|---|---|
| 1 | Đồng hồ **25/5** dùng mốc kết thúc từ server. Hiện “Đang học” hoặc “Nghỉ” và phút:giây trên HUD. Đồng bộ lại khi mở tab, cho vào giữa phiên. | Cao / vừa |
| 2 | Chạm ghế trống để ngồi, có nút “Ngồi ngay” trên điện thoại. Cho chọn cạnh cửa sổ, bàn chung hoặc góc yên. | Cao / vừa |
| 3 | Avatar ngồi học, thỉnh thoảng lật trang. Cái gật đầu khi vào hoặc lúc nghỉ. Ẩn tên từ xa, bỏ chat, mic, webcam và thông báo trong phiên. | Cao / vừa |
| 4 | Mục tiêu riêng tư, tùy chọn, nhập trong 10 giây. Gợi ý “Làm 3 câu tích phân”. Cuối phiên chọn “Xong” hoặc “Làm tiếp lần sau”. | Cao / thấp |
| 5 | Mưa, lò sưởi, lofi hoặc im lặng. Âm lượng cá nhân, nhớ lựa chọn, chuông đổi pha tùy chọn. | Cao / thấp |
| 6 | Khi nghỉ, mời uống nước, nhìn xa hoặc ngồi ở hốc thiền. Cho nghỉ ngay tại bàn. | Vừa / thấp |
| 7 | Thử giờ phòng đông **19:30–22:00**, nhãn “Ôn thi THPT” và “Học bài tối”. Cho rời sau một vòng, tránh đếm ngược tới kỳ thi. | Vừa / thấp |
| 8 | Ghi số vòng học riêng tư bằng dấu trang nhỏ. Tránh leaderboard, mất streak và phạt cả nhóm khi ai đó rời. | Vừa / thấp |

**Nguồn** · [Focusmate](https://support.focusmate.com/en/articles/4044432-what-happens-during-a-focusmate-session-do-s-don-ts) · [Study Together](https://www.studytogether.com/studystream) · [StudyStream](https://support.studystream.live/hc/help/en/categories/focus-rooms-studying) · [Forest](https://forestapp.cc/) · [Flocus](https://flocus.com/features/pomodoro-timer) · [lofi.co](https://lofi.co/) · [Nintendo](https://en-americas-support.nintendo.com/app/answers/detail/a_id/49136/p/897) · [Nghiên cứu CHI](https://doi.org/10.1145/3411764.3445222)

## 4. Ba khung thay cho bảng khẩu hiệu

**Một thư pháp, hai tranh toán.** Dành các câu dưới đây làm lựa chọn luân phiên cho một khung gần bàn đọc. Chỉ hiện bản tiếng Việt trên mặt khung, nguyên văn và nguồn khi xem gần.

| Tác phẩm và đoạn | Nguyên văn → bản dịch |
|---|---|
| *Luận Ngữ*, Vi Chính 2.15 | 學而不思則罔，思而不學則殆。 → Học mà không suy thì mờ mịt, suy mà không học thì dễ lầm. |
| Aristotle, *Metaphysics* A.1, 980a1 | πάντες ἄνθρωποι τοῦ εἰδέναι ὀρέγονται φύσει. → Con người vốn ham hiểu biết. |
| Plato, *Apology* 38a | ὁ δὲ ἀνεξέταστος βίος οὐ βιωτὸς ἀνθρώπῳ → Đời sống thiếu tự vấn thì không đáng sống. |
| Galileo, *Il Saggiatore* §6 | Egli è scritto in lingua matematica → Vũ trụ được viết bằng ngôn ngữ toán học. |
| Descartes, *Discours de la méthode*, phần I | ce n’est pas assez d’avoir l’esprit bon, mais le principal est de l’appliquer bien. → Có trí óc sáng suốt thôi chưa đủ, điều cốt yếu là biết dùng nó. |
| Poincaré, *Science et méthode*, I.1 | il l’étudie parce qu’il y prend plaisir → Nhà khoa học tìm hiểu thiên nhiên vì thấy vui khi làm vậy. |
| Feynman, *Lectures on Physics* I §1–1 | The test of all knowledge is experiment. → Thực nghiệm là phép thử của mọi tri thức. |

- **Chữ Quốc ngữ.** Chọn **Tĩnh** cho hốc thiền, hoặc **Tâm**, **Học**, **Hỏi**, **Nhẫn** khi đổi chủ đề. Mực nâu đen, giấy ngà, lề trống khoảng 30%, giữ dấu rõ, khung gỗ mờ. Tránh gán câu “ai cũng là thiên tài, cá leo cây” cho Einstein.
- **Tranh toán.** Ưu tiên \(e^{i\pi}+1=0\) và lát Penrose hai màu. Có thể xoay vòng bản đồ sao với 1–2 chòm nổi bật, xoắn ốc vàng, Fourier với ba đường sóng, hoa hình học Hồi giáo tám cánh hoặc xoắn Ulam dạng chấm. Khung rộng **60–90 cm**, mỗi tranh một hình chính, kiểm ở **3–5 m** trên điện thoại.

**Nguồn** · [Luận Ngữ](https://confucius-analects.org/zh-hant/books/02/15/) · [Aristotle](https://beta.perseus.tufts.edu/urn:cts:greekLit:tlg0086.tlg025.perseus-grc2/) · [Plato](https://beta.perseus.tufts.edu/urn:cts:greekLit:tlg0059.tlg002.perseus-grc2:38/) · [Galileo](https://it.wikisource.org/wiki/Il_Saggiatore/6) · [Descartes](https://fr.wikisource.org/wiki/Discours_de_la_m%C3%A9thode_%28%C3%A9d._Cousin%29/Texte_entier) · [Poincaré](https://fr.wikisource.org/wiki/Science_et_m%C3%A9thode/Livre_premier%2C_%C2%A7_I) · [Feynman](https://www.feynmanlectures.caltech.edu/I_01.html) · [Gán nhầm Einstein](https://quoteinvestigator.com/2013/04/06/fish-climb/) · [Thư pháp Văn Miếu](https://thanglong.chinhphu.vn/khai-mac-trien-lam-thu-phap-nghien-but-con-thom-103240831232531018.htm) · [Penrose, Oxford](https://www.maths.ox.ac.uk/outreach/oxford-mathematics-alphabet/aperiodic-tiles) · [Hình học, The Met](https://www.metmuseum.org/fr/essays/geometric-patterns-in-islamic-art)

## Tóm tắt khuyến nghị

1. Blockout 24 × 20 × 9 m, 12–16 ghế và hốc thiền ngoài luồng đi.
2. Chốt góc nhìn từ cửa và từ ghế, lấy cửa sổ vòm làm điểm hút mắt.
3. Duyệt preset hoàng hôn trước, sau đó làm preset sáng mưa.
4. Vẽ mảng màu lớn, bake ánh nảy và quầng đèn trong Blender.
5. Dùng atlas 1K + 512, gộp kệ và instance nội thất lặp.
6. Giữ asset mới dưới 3 MB và tắt Kuwahara trên mobile.
7. Kiểm 16 avatar trên máy thật, nhắm p95 ≤33 ms/frame.
8. Ưu tiên đồng hồ 25/5 đồng bộ, ghế một chạm và hiện diện im lặng.
9. Thử nghi thức đầu/cuối ngắn và giờ học tối với học sinh.
10. Treo ba khung nhỏ, dành phần lớn tường cho ánh sáng và khoảng trống.
---

## Claude kiểm chứng (29/11/2026)

| Điểm | Kết luận | Áp dụng |
|---|---|---|
| Aristotle *Metaphysics* "980a1" | Sai số Bekker: câu mở đầu là **980a21** (repo đã ghi đúng) | Giữ `980a21` |
| Bake lightmap riêng (TEXCOORD_1 + `lightMap.channel = 1`) vs bake gộp màu + sáng | Cả hai đúng. Gộp màu + sáng vào atlas chạy `MeshBasicMaterial` rẻ nhất, hợp chất "tranh" (màu vẽ + ánh sáng mềm in sẵn) | Kiến trúc + nội thất lớn: bake gộp vào atlas; sách / đồ nhỏ: bake gộp vào màu đỉnh (`COLOR_0`) |
| Kuwahara toàn màn hình | Đúng là đắt trên điện thoại | Không làm hậu kỳ; lọc "vết cọ" **offline** lên atlas đã bake (0 chi phí lúc chạy) |
| Phòng 24 × 20 × 9 m | Hợp lý; chọn 22 × 18 × 8 m để giữ đủ mật độ điểm ảnh atlas | `SR = { W: 11, D: 9, H: 8 }` |
| WebP giải nén thành texture không nén trên GPU | Đúng; 2 atlas 2048² ≈ 32 MB VRAM (có mip) — chấp nhận trên laptop; KTX2 để sau (pipeline `ktx2-convert.mjs` hiện chỉ nhận ảnh nhúng GLB) | Ghi vào kế hoạch |
| Câu Poincaré / Feynman | Nguồn gốc kiểm được (Science et méthode I.1; Feynman Lectures I, 1-1) | Thêm vào `QUOTES` |
