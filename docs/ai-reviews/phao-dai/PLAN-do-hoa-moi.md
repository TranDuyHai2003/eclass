# Pháo Đài Pha Lê: đồ hoạ mới kiểu game chiến thuật hoạt hình

> 14/12/2026 · Hải muốn game thủ thành "đồ hoạ na ná Clash of Clans", thể loại vẫn là tower defense.
> Chốt hướng **B**: giữ phần lõi, làm lại phần hình bằng bộ mô hình miễn phí bản quyền (CC0).
> Hướng C, mô hình riêng tạo bằng AI, để sau.

## 0. Nguyên tắc

- **Không chép Clash of Clans.** Không dùng tên, nhân vật, trang phục đặc trưng, biểu tượng hay giao diện của game đó, vì đó là
  tài sản của Supercell. Chỉ lấy cảm giác chung của thể loại:
  - nhân vật mũm mĩm, màu rực;
  - nhìn chéo từ trên xuống, bóng mềm;
  - nút to có viền.
- **Giữ nguyên phần lõi:** `lib/phao-dai/` (engine, cân bằng, câu hỏi, vé, API, test). Chỉ thay `components/phao-dai/` và
  `public/games/phao-dai/`.
- **Một nguồn mô hình đồng bộ:** bộ KayKit của Kay Lousberg, CC0, cùng tác giả với bộ Medieval Hexagon đang dùng.

## 1. Giai đoạn

| GĐ | Việc | Trạng thái |
|---|---|---|
| 1 | Nhân vật: quân địch bộ xương có động tác đi và ngã, người canh trên tháp có động tác nghỉ, bắn và mừng | **xong 14/12** |
| 2 | Camera gần hơn, kéo và phóng to thu nhỏ được; mặt đất vẽ màu như tranh; ánh sáng ấm, bóng mềm | **xong 14/12** |
| 3 | Giao diện: nút to có viền, chữ đậm viền tối, bảng xây tháp dạng thẻ, số vàng nảy | **xong 14/12** |
| 3b | Đợt làm đẹp sau khi Hải thử trên điện thoại 15/12: menu có cảnh 3D, cảnh trận đông đúc và tươi hơn, đồ hoạ Thấp hết mờ | xong 15/12 |
| 3c | Chuyển động và độ "đã": hiệu ứng đánh, tháp lên cấp khác hẳn, trùm riêng, cảnh mở màn và ăn mừng | xong 15/12 |
| 4 | Tuỳ chọn hướng C: thay dần nhân vật chính bằng mô hình riêng | trùm golem xong 15/12, các con khác chờ thầy |

## 2. GĐ 1: nhân vật (đã làm)

**Nguồn:** hai kho GitHub của KayKit, tải với sự đồng ý của Hải ngày 14/12.
- `KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0`
- `KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0`

**Đóng gói:** script `scripts/phao-dai-pack-characters.mjs` chỉ giữ vài động tác và vũ khí cần dùng. Mỗi file gốc 3,5–4,7 MB
còn 350–460 KB, tổng 2,4 MB. File nằm ở `public/games/phao-dai/chars/`, kèm giấy phép.

| Loại trong engine | Nhân vật | Động tác |
|---|---|---|
| wolf (nhanh) | bộ xương lính nhỏ | chạy, ngã |
| golem (trâu, giáp) | bộ xương chiến binh đội mũ sắt | đi lắc lư, ngã |
| bat (bay) | bộ xương pháp sư lơ lửng | nhún trên không, ngã |
| boss | bộ xương chiến binh to gấp đôi, nhuộm đỏ dung nham | đi chậm, ngã |
| Tháp Pháo | chiến binh cầm rìu, đứng trên bệ cạnh tháp | thủ thế, bổ rìu khi bắn, mừng khi thắng |
| Tháp Sét | pháp sư mũ tím, quả cầu sét bay trên đầu | nghỉ, phóng phép khi bắn, mừng |
| Tháp Băng | sát thủ mũ trùm cầm nỏ, pha lê băng trên đầu | ngắm, bắn, mừng |

**Cách vẽ:**
- Quân địch có thể đông tới 60 con trở lên. Động tác được tính sẵn thành 10 khung, 6 khung ở đồ hoạ Thấp. Mỗi khung là một
  InstancedMesh, nên không cần chạy khung xương cho từng con.
  - Con trúng đòn loé trắng.
  - Con bị hạ để lại xác ngã, nằm một lúc rồi lún xuống đất.
- Người canh tháp có tối đa 8, nên dùng khung xương thật và đổi động tác theo sự kiện bắn của engine.
- Tháp Sét và tháp Băng bỏ mái nhọn để người canh đứng trên sàn.
- Đo trên Chrome headless vẽ bằng phần mềm: lúc vào trận chậm thêm khoảng 0,45 giây do tính khung hình. Mỗi khung hình
  không chậm hơn bản cũ.

**Kiểm tra:**
- `tsc`, eslint.
- e2e `tests/e2e/phao-dai.e2e.mjs` 17/17, có thêm bước kiểm 6 file nhân vật và giấy phép.
- Soát ảnh chụp: tháp, đợt quái, Đóng Băng, điện thoại.

## 3. GĐ 2: camera, mặt đất, ánh sáng (đã làm)

**Camera** (`CameraRig` trong `components/phao-dai/Scene.tsx`):
- Mặc định khung vừa vùng chơi (đường + bệ + lâu đài), không phải cả đảo, nên gần hơn.
- Kéo một ngón hoặc chuột để dời. Chụm hai ngón hoặc lăn chuột để phóng to thu nhỏ quanh điểm chạm. Phạm vi từ thấy cả đảo
  tới 2,4 lần khung mặc định. Không kéo ra ngoài đảo được.
- Chạm đúp lên bản đồ để về khung mặc định. Bước 1 của phần hướng dẫn có nhắc cách dùng.
- Kéo quá 7 điểm ảnh thì không tính là bấm, để không chọn nhầm bệ hay thả nhầm thiên thạch (`ctrl.gestureMoved`).
- Hàm chiếu toạ độ ra màn hình đọc khung nhìn hiện tại, chưa tính rung, nên chữ sát thương và test bấm bệ vẫn đúng chỗ.

**Mặt đất** (`groundTexture` trong `textures.ts`):
- Nét cọ bầu dục nghiêng một hướng, sáng tối xen kẽ.
- Lớp nắng: phía đèn chính chiếu tới ấm sáng, phía kia ngả lam.
- Bóng mềm dọc hai bên đường.
- Viên đá cuội nổi: bóng đổ và vệt sáng theo hướng đèn chính.

**Ánh sáng:**
- Bóng mềm (`shadows="soft"`).
- Nắng ấm hơn, thấp hơn để bóng dài.
- Thêm đèn hắt lạnh phía đối diện để mặt khuất nắng ngả lam.
- Màu đậm hơn một chút.

**Kiểm tra:** e2e thêm bước camera: lăn chuột phóng to, kéo dời đúng khoảng cách, kéo không mở bảng bệ, chạm đúp về khung
cũ. Tổng 18/18.

## 4. GĐ 3: giao diện kiểu game hoạt hình (đã làm)

Bộ lớp dùng chung ở `components/phao-dai/ui.tsx`, chỉ CSS và SVG tự vẽ, tiền tố `pd-`:
- **Nút dày** `pd-btn` + màu (`pd-gold`, `pd-green`, `pd-red`, `pd-blue`, `pd-violet`, `pd-ice`, `pd-stone`, `pd-night`):
  viền tối, gờ sáng phía trên, gờ dưới. Bấm thì lún xuống. Không đủ tiền thì xám đi (`data-dim`).
- **Chữ trắng viền tối** `pd-ink`, `pd-ink-sm`.
- **Bảng** `pd-panel` nền xanh đêm viền vàng; **ruy băng tiêu đề** `pd-ribbon`; **viên thanh trạng thái** `pd-pill`.
- **Số nảy:** `Counter` nảy lên khi vàng, Pha Lê, mạng đổi, kèm "+N" hoặc "−N" bay lên.
- **Thẻ xây tháp** `pd-card`: tranh tháp tự vẽ (`TowerArt`), tên, mô tả, giá ở chân thẻ.
- **Bảng nâng cấp:** tranh tháp, sao cấp, chỉ số dạng viên.
- **Kỹ năng:** nút tròn góc, giá Pha Lê ở chân, vòng hồi chiêu quay.
- **Kết quả trận:** 0–3 sao theo số mạng còn lại khi thắng (từ 80% trở lên 3 sao, từ 40% 2 sao).
- Áp dụng cho: thanh trên, thanh dưới, bảng xây và nâng cấp, kỹ năng, lời mời, thông báo, Tạm dừng, kết quả, hộp câu
  hỏi, hướng dẫn, nút Vào trận và các khung ở màn chọn.

**Lưu ý kỹ thuật:** `postcss.config.mjs` dịch `@layer` cho Safari cũ bằng cách cộng `:not(#\#)` vào lớp base của
Tailwind, nên preflight xoá viền và bo góc của nút thường. Lớp `pd-` được cộng cùng mức để thắng preflight. Tiện ích
Tailwind vẫn ghi đè được.

**Kiểm tra:**
- e2e 18/18; điện thoại 390 px không tràn thanh trên.
- Bước Đóng Băng của e2e chỉ xét con còn băng ở lần đọc sau. Trận đang ×2 nên băng có thể tan giữa hai lần đọc, trước
  đây thỉnh thoảng báo sai.

## 5. GĐ 3b: làm đẹp thêm (Hải góp ý 15/12)

> Hải: "phần đồ hoạ vẫn chưa đủ đẹp, cần cải thiện thêm, màn menu ở ngoài thiếu hấp dẫn".

**Vì sao chưa đẹp:**
- Tháp, quái, cây quá nhỏ so với bãi cỏ trống. Cây xanh đen, rào xám, cỏ một màu, trời và mây bệt.
- Máy tự hạ xuống Thấp thì vẽ ở độ phân giải 1× nên mờ trên điện thoại, và mất hết bóng nên vật như lơ lửng.
- Menu là biểu mẫu chọn mục, không thấy nhân vật hay thế giới game.

**Làm gì:**
1. **Menu:** cả màn là cảnh 3D sống: ba người canh đứng trước lâu đài Pha Lê, quái tiến tới. Có ảnh chụp sẵn làm nền khi 3D
   chưa tải hoặc máy yếu. Logo chữ khối. Chọn bản đồ bằng ảnh chụp thật của từng đảo, có sao kỷ lục. Chủ đề câu hỏi chuyển
   vào bảng riêng để màn chính gọn.
2. **Trận:** phóng to tháp, quái, lâu đài. Cỏ sáng hơn, cây tán tròn nhiều màu. Bờ đá ấm thay rào xám. Có ao, thác nước, cối
   xay gió. Viền tối quanh nhân vật và tháp. Trời và biển mây vẽ lại.
3. **Đồ hoạ theo máy:** thêm mức giữa, bỏ hiệu ứng hậu kỳ trước rồi mới bỏ bóng. Mức Thấp vẽ nét hơn, bóng cây và tháp vẽ sẵn
   vào mặt đất.

**Không đổi:** engine, cân bằng, vị trí đường và bệ. Không tải thêm bộ mô hình nào.

**Đã làm (khác kế hoạch ở đâu thì ghi rõ):**
- Menu: `HeroScene.tsx` dùng lại đúng thế giới của bản đồ đang chọn (`World`, `Fight` tách từ `Scene.tsx`), phía sau có trận
  đánh thử tự chạy. Không làm ảnh chụp sẵn toàn màn: khi 3D chưa tải thì thấy bầu trời vẽ bằng CSS. Máy dưới 24 hình/giây tự
  hạ cảnh nền xuống Thấp. Ảnh thẻ bản đồ chụp từ game: `public/games/phao-dai/art/*.webp`; đổi cảnh thì chụp lại.
- Mức vẽ (`Tier`): Cao (thêm hậu kỳ), Vừa (bóng thật, tới 2×), Thấp (bóng vẽ sẵn, tới 1,5×). Tự động đi theo nấc Vừa 2× →
  Vừa 1,25× → Thấp; không tự lên Cao vì hậu kỳ quá nặng với GPU tích hợp (đo 13 hình/giây ở Intel UHD).
- Cả ba mức tắt tone mapping (`flat`) nên màu giống nhau.
- Đá tháp đổi màu theo loại (Pháo vàng cát, Sét tím, Băng xanh) để phân biệt từ xa.
- Sửa lỗi cũ: ở Cầu Dung Nham lâu đài đè lên Pha Lê (không tìm được chỗ trống nên đặt ngay tâm). Có test hồi quy
  `tests/phao-dai-decor.test.ts`.

## 6. GĐ 3c: chuyển động và độ "đã" (Hải duyệt mục 1, 2, 3 ngày 15/12)

**1. Hiệu ứng đánh** (`Fx.tsx`, thay Shots / Meteors / Effects / Particles trong `Scene.tsx`):
- Một lớp "ảnh dán" vẽ trong một lệnh: khói bông, chớp, quầng sáng, lửa, lấp lánh; một lớp nằm sát đất cho vòng sóng, vết cháy,
  vết băng. Mảnh vỡ là khối thật: đá, xương, băng, đồng vàng.
- Pháo: đạn đá bay vòng cung, xoay, có vệt khói; nổ tung đất, để lại vết cháy. Sét: tia có lõi trắng, quầng tím, nhấp nháy.
  Băng: mũi băng phóng tới, gai băng mọc lên. Quái trúng đòn giật lùi, chết thì văng xương. Thiên thạch có đuôi lửa, để lại hố.

**2. Tháp lên cấp** (`tower-tiers.ts`): cấp 2 thêm đai vàng và hai tháp con mái nhọn; cấp 3 thêm bốn tháp con, pha lê quanh chân,
vòng phép trên bệ. Nâng cấp có cột sáng.

**3. Trùm, mở màn, ăn mừng:**
- `Boss.tsx`: bộ xương chiến binh có khung xương thật, thêm sừng, vương miện, rìu lớn, mắt rực, tàn lửa quanh người.
- Máy quay: vào trận bay từ trên mây xuống; trùm xuất hiện thì lia tới và gầm (trận tạm đứng khoảng 2,5 giây, bấm để bỏ qua).
- Thắng: pháo hoa trước khi hiện bảng kết quả. Thua: Pha Lê vỡ.

**Không đổi:** engine, cân bằng. Đoạn lia máy quay chỉ tạm dừng đồng hồ trận như nút Tạm dừng. Không tải thêm gì. Máy đặt "giảm chuyển
động" thì bỏ các đoạn máy quay bay.

**Kết quả (15/12):** test 2080/2080, e2e 20/20. FPS trên Intel UHD: điện thoại 390×844 Tự động 55, Thấp 60; laptop 1366×768 Tự động 48,
Vừa 27 (bằng GĐ 3b). Mỗi khung hình vẽ tối đa 30 sự kiện mới và 7 chớp sáng trong 0,15 giây để cộng sáng không thành trắng màn hình.

## 7. GĐ 4: trùm Golem Dung Nham, mô hình riêng đầu tiên (Hải duyệt 15/12)

- **Ảnh mẫu:** Gemini vẽ ba góc (trước, sau, trái) theo mô tả của mình, thiết kế gốc, không dựa vào nhân vật game nào.
- **Dựng bằng Blender, chạy lệnh:** `scripts/phao-dai-golem.py` sinh ra `public/games/phao-dai/chars/golem.glb` (9.856 tam giác, 448 KB).
  Đá là khối nhiều mặt phẳng vát cạnh, vết nứt là dải phát sáng áp sát mặt đá, bóng khuất tính sẵn vào màu đỉnh, không dùng ảnh texture.
  Muốn đổi dáng hay màu thì sửa số trong script rồi chạy lại, khoảng 10 giây. Không dùng Meshy nên không vướng bản quyền.
- **Gắn xương:** mỗi khối đá dính vào một khớp của khung KayKit (`warrior.glb`), nên dùng lại được động tác đi, gầm và ngã.
  `Boss.tsx` ghép lúc tải. Đầu ngửa lên một chút vì máy quay nhìn từ trên xuống. Bị hạ thì dung nham nguội dần.
- **Cần có:** Blender 4.0 trở lên và `numpy` cho Python của Blender.

**Lỗi tìm được khi làm:** ở mức đồ hoạ Cao, khoảng 3 đến 6 trên 100 khung hình của đợt trùm bị trắng xoá. Một điểm ảnh tính ra giá trị hỏng
hoặc sáng gần vô hạn, qua Bloom thì loang cả màn hình. Sửa trong `Scene.tsx`: kẹp màu đầu ra của shader; đồng thời đưa đèn của trùm lên
trên đầu. Đo lại 205 khung liên tục, không còn khung trắng. Lỗi có sẵn từ trước, không do golem. Tự động không chọn mức Cao nên ít người gặp.

## 8. GĐ 5: làm đẹp toàn bộ game (Hải yêu cầu 15/12)

**Vấn đề:** quái tên là sói, golem, dơi nhưng hình là ba bộ xương KayKit. Ba bản đồ dùng chung cây, nhà, lâu đài nên chỉ khác màu. Tháp là mô
hình KayKit gắn thêm chi tiết.

| Đợt | Việc | Trạng thái |
|---|---|---|
| 5a | Quái đúng tên: Sói Bóng Đêm (bốn chân, bờm tím), Golem Đá (đá xanh phủ rêu), Dơi Quỷ (cánh đập) | Xong 15/12 |
| 5b | Bản đồ: mỗi bản đồ một bộ công trình riêng (thung lũng, đèo sương, cầu dung nham), cổng quái riêng | Xong 15/12 |
| 5c | Tháp: ba mô hình riêng, ba cấp khác hẳn nhau | Xong 15/12 |
| 5d | Vẽ lại ảnh thẻ bản đồ, rà lại người canh tháp và màn chọn | Xong 15/12 (giữ người canh KayKit) |

**Nguyên tắc:**
- Chỉ đổi phần vẽ. Không đổi engine, cân bằng, đường đi, chỗ đặt tháp.
- Thiết kế gốc, dựng bằng script Blender trong `scripts/`, không tải mô hình ngoài.
- Không làm chậm máy yếu: FPS điện thoại mức Tự động và Thấp không thấp hơn GĐ 4. Dung lượng tải không tăng (bỏ file KayKit không còn dùng).
- Sáng tối, màu phải tách được quái khỏi nền ở cả ba bản đồ.

**Đã làm (15/12):**
- **Quái** (`scripts/phao-dai-quai.py`, `components/phao-dai/creatures.ts`): sói bốn chân bờm tím, golem đá phủ rêu mắt xanh, dơi tròn cánh đỏ.
  Mỗi con là các khối cứng gắn vào khớp; động tác đi và ngã tính sẵn thành tư thế mẫu trong file, game nội suy rồi nướng khung hình như cũ.
  Golem đá ngã thì vỡ thành từng tảng. Đợt đông quái đi so le hai hàng (chỉ phần vẽ) để không dính thành một dải.
- **Bản đồ** (`scripts/phao-dai-canh.py`, `props.tsx`): thung lũng có nhà trên cây, nhà mái ngói, giếng, ruộng rau; đèo sương có đầu tượng
  cổ, đền đổ, nấm khổng lồ phát sáng, đèn đá, cây cổ thụ; cầu dung nham có núi lửa bốc khói, cột đá lục giác, miệng phun, xương rồng,
  đất nứt đỏ. Lâu đài riêng ba sắc mái, cổng quái hình miệng quỷ riêng từng bản đồ, xoáy phép vẽ bằng shader. Quầng sáng của nấm, đèn,
  dung nham vẽ sẵn vào mặt đất nên không tốn đèn thật.
- **Tháp** (`scripts/phao-dai-thap.py`, `Towers.tsx`): Pháo là lô cốt đá vàng, nòng pháo và pháo thủ cùng xoay, nòng giật lùi khi bắn,
  cấp 3 nòng đầu rồng. Sét là tháp đá tím quấn dây đồng, 2, 3, 4 càng thu lôi theo cấp. Băng là tháp xanh phủ tuyết, tinh thể băng lớn dần.
- File mô hình chung một dạng gọn: vị trí 16 bit, pháp tuyến và màu 8 bit, không ảnh texture. Bỏ 2 bộ xương KayKit và 19 mô hình
  KayKit không còn dùng; tổng tải mỗi bản đồ khoảng 4,0 đến 4,1 MB, bản cũ 4,2 MB.

**Đo (Intel UHD, đợt 9, 7 tháp, cùng cảnh với bản cũ):** điện thoại 390×844 Tự động 48 đến 51 FPS (cũ 50 đến 53), Thấp 59 đến 63
(cũ 59 đến 62); laptop Tự động 45 (cũ 45,5); Cao 29 (cũ 30). Test 2098, e2e 20/20.

## 9. GĐ 6: nhẹ cho máy yếu, đường và quái riêng từng bản đồ, sáu loại tháp, lính dưới đất (Hải yêu cầu 15/12)

**Đo trước khi làm (bản dev, đợt 9, 7 tháp cấp 3, điện thoại 390×844):** mức Thấp 330 lệnh vẽ, 345 nghìn tam giác mỗi khung; CPU chậm 6 lần
thì còn 17 FPS, 52 ms tính toán mỗi khung. Nghẽn ở CPU: người canh tháp có khung xương thật (8 bộ động tác, mỗi người gần chục lưới), mỗi
khung hình của mỗi loại quái là một lệnh vẽ, cảnh vật vẽ từng loại.

| Đợt | Việc |
|---|---|
| 6a | Vẽ nhân vật kiểu mới: mỗi loại một lệnh vẽ, động tác tính trên card hình (bảng ma trận khớp trong texture). Dùng cho quái, trùm, lính, người canh. Gộp cảnh vật tĩnh thành một lưới. Bỏ hẳn nhân vật KayKit |
| 6b | Luật chơi: nhiều đường trên một bản đồ, đường cong, quái theo bản đồ, sáu loại tháp, lính chặn quái |
| 6c | Mô hình: 3 loại tháp mới và nâng cấp 3 loại cũ; 3 cấp lính; 5 người canh; 6 quái mới, 2 trùm mới |
| 6d | Cân bằng lại bằng bot, giao diện xây 6 tháp, ảnh thẻ, hướng dẫn, test |

**Bản đồ:**
- Thung Lũng Pha Lê: một đường cong mềm như dòng suối. Sói Bóng Đêm, Golem Đá, Dơi Quỷ, trùm Heo Rừng Chúa.
- Đèo Sương Mù: đường xoáy vào giữa đảo, lâu đài ở tâm. Nấm Độc, Cây Ma, Ma Trơi, trùm Hươu Sương.
- Cầu Dung Nham: hai cổng, hai đường qua hai cầu rồi nhập làm một. Quỷ Lửa, Bọ Giáp Dung Nham, Quạ Lửa, trùm Golem Dung Nham.

**Tháp mới:** Tháp Nỏ (bắn nhanh một mục tiêu, cả quái bay), Vạc Độc (vũng độc gây sát thương theo thời gian, bỏ qua giáp), Trại Lính (ba
lính ra đường chặn quái dưới đất; cấp 1 Dân Binh, cấp 2 Kiếm Sĩ, cấp 3 Hiệp Sĩ Pha Lê; ngã thì một lúc sau ra người mới).

**Đích hiệu năng (cùng phép đo):** mức Thấp tối đa 100 lệnh vẽ, CPU chậm 6 lần phải trên 35 FPS. Tải mỗi bản đồ không hơn 4,2 MB.

**Ảnh mẫu:** Gemini vẽ theo mô tả của mình (Hải cho phép 15/12). Thiết kế gốc, dựng lại bằng script Blender, không dùng ảnh làm texture.

### Kết quả GĐ 6 (15/12)

**Hiệu năng** (bản dev, đợt 9, 7 tháp cấp 3, mức Thấp):

| Phép đo | Trước | Sau |
|---|---|---|
| Điện thoại 390×844, CPU chậm 6 lần | 17 FPS, 52 ms script mỗi khung | 48–53 FPS, 11–12,5 ms |
| Số lệnh vẽ | 330 | 66–70 |
| Tam giác mỗi khung | 345 nghìn | 263–320 nghìn |

- Nhân vật: `components/phao-dai/actors.ts` (bảng tư thế trong texture, hai lệnh vẽ cho cả đàn), `Actors.tsx` (một vòng lặp cho quái, lính, người canh).
- Cảnh tĩnh gộp một lưới: `batch.ts`. Bóng đổ chỉ vẽ lại khi cảnh đổi: `shadows.ts`.
- Chế độ Tự động: máy ít bộ nhớ (≤ 4 GB), ít nhân (< 4) hoặc từng phải hạ mức thì vào thẳng mức Thấp (`weakDevice` ở `storage.ts`).
- Mức Cao nghẽn ở card hình (hiệu ứng hậu kỳ), chỉ khoảng 14–16 FPS trên card tích hợp khi vẽ 2732×1536; Tự động không bao giờ chọn mức này.

**Cân bằng:** máu quái mức Khó tăng dần từ ×1 tới ×1,15. Bot dùng kỹ năng khi quái sắp tới nơi. Khó: đúng một nửa thì thua, đúng 70 % tới được
trùm, đúng 90 % thì thắng. Dựng bảng: `tests/tools/phao-dai-balance.ts`.

**Bẫy đã gặp:** hiệu ứng (`useLayoutEffect`) của component con chạy trước khi `ref` của nhóm cha có giá trị, nên đàn quái tải sẵn không bao giờ được
gắn vào cảnh. Giờ gắn trong vòng lặp vẽ.

**Đã bỏ:** toàn bộ mô hình KayKit và script gói. Động tác của trùm Golem vẫn lấy mẫu từ KayKit (CC0), đã ghi sẵn trong `scripts/phao-dai-golem-dong-tac.json`.

## 10. GĐ 7: góc nhìn 3D phối cảnh, cảnh kín màn hình ngang, mặt đất và chân trời vẽ tay, tự giữ mượt (Hải yêu cầu 15/12)

**Yêu cầu:** chơi phải mượt; nhân vật, map, quái đẹp hơn; map trải hết màn hình ngang; tiếp tục nhờ Gemini vẽ; đồ hoạ kiểu 3D thay cho góc
nhìn từ trên xuống. Yêu cầu cuối loại bỏ phương án tranh nền phẳng (đã thử một bản đồ): giữ mô hình 3D, đổi máy quay.

| Phần | Cách làm | File |
|---|---|---|
| Máy quay | Phối cảnh, màn ngang nhìn xuống khoảng 29°, màn dọc 49°; khung tự vừa mọi bệ và đường; kéo, chụm, lăn bám đúng điểm mặt đất dưới tay | `camera.ts`, `CameraRig` trong `Scene.tsx` |
| Mặt đất | Bỏ đảo nổi. Đất trải tới bìa rừng; vùng chơi là ảnh Gemini vẽ nhìn thẳng từ trên, đúng bản phác 34 × 19,125 đơn vị; ngoài đó là ảnh cỏ lặp lại | `terrain.ts`, `Land.tsx`, `nen/dat-*`, `nen/co-*` |
| Chân trời | Tranh 21:9 uốn cong phía xa, luôn ló ngay trên bìa rừng ở mọi độ cao máy quay | `Land.tsx`, `nen/troi-*` |
| Rừng xa, vật che | Cây ít mặt gộp chung một lưới; tự bỏ vật che đường, che bệ theo góc máy | `farTrees`, `blocksView`, `shownDecor` |
| Chất tranh | Ảnh nét cọ xám nhân lên mọi mô hình, thêm viền sáng; mỗi con trong đàn một sắc | `glowPatch` trong `creatures.ts`, `nen/net-co.webp` |
| Mượt | Tự chỉnh độ nét theo thời gian khung hình; mức Vừa bỏ ánh bóng và đèn điểm; canvas đục, bỏ lớp trời CSS; cảnh 3D không dựng lại khi số vàng đổi; chuẩn bị sẵn lưới tháp | `resolution.ts`, `Battlefield` trong `GameView.tsx`, `TowerWarmup` |
| Màn dọc | Ba nút kỹ năng xếp hàng ngang trên thanh dưới, không che bệ | `GameView.tsx` |

**Vẽ lại ảnh nền:** bản phác, ảnh gốc và script xử lý ở `~/workspace/eclass-game-ve` (ngoài repo): `dat.py` sinh bản phác từ toạ độ đường, `nen.py`
nối mép ảnh cỏ và nén WebP. Đổi đường đi trong `map.ts` thì phải vẽ lại `dat-*`.

**Đo (bản dev, Intel UHD, đợt 6, 8 tháp, 20 giây giao tranh):**

| Phép đo | FPS | Khung chậm nhất trong 99 % |
|---|---|---|
| Vừa 1568×751, màn hình nét 1,5 lần | 60 | 19 ms |
| Thấp 844×390, CPU chậm 6 lần | 58 | 47 ms |
| Thấp 390×844, CPU chậm 4 lần | 60 | 31 ms |

**Bẫy đã gặp:** `useFrame` có số ưu tiên dương làm React Three Fiber thôi tự vẽ (màn hình trống); công cụ đo phải đóng trình duyệt ẩn, nếu không
số đo sau chậm dần.

## 11. GĐ 8: nhân vật màn chọn vẽ tay, toàn màn hình, xoay góc nhìn (Hải yêu cầu 15/12, xong 16/12)

| Phần | Cách làm | File |
|---|---|---|
| Nhân vật màn chọn | Ba anh hùng Gemini vẽ, tách nền, đứng trong cảnh 3D: thở, áo choàng lay, nhún khi đổi bản đồ / độ khó | `Hero.tsx`, `HeroScene.tsx`, `nen/hero-*.webp` |
| Toàn màn hình | Nút ở màn chọn và trong trận, phím F; tự ẩn ở máy không hỗ trợ (iPhone) | `fullscreen.tsx` |
| Xoay góc nhìn | Hai nút xoay 45°, kéo chuột phải, vặn hai ngón, phím mũi tên; đất, rừng và vật che đổi theo góc ngay trên card hình | `turn.ts`, `camera.ts`, `terrain.ts`, `decor.ts`, `CameraRig` |
| Cảnh | Trời kín 360°, bóng mây trôi, hai lớp cỏ trộn, nước mới, thêm cụm vật mốc | `Land.tsx`, `Scenery.tsx`, `batch.ts` |
| Sông, suối | Ra ngoài vùng chơi thì uốn lượn tới chân trời; trong vùng chơi vẫn thẳng đúng như tranh | `meander` trong `decor.ts` |

**Đã kiểm tra (16/12):** e2e có thêm hai bước (xoay 45° / 180° / đủ vòng, toàn màn hình bằng nút và phím F). Chụp ba bản đồ ở bốn góc, màn dọc
và màn ngang, mức Vừa, đều 60 FPS khi chưa có quái. Chưa đo trên điện thoại thật.

**Vẽ lại nhân vật:** ảnh gốc `~/workspace/eclass-game-ve/goc/hero-*.png`, tách nền bằng `tach-nen.mjs` cùng thư mục.

## 12. Đợt 16/12: mô hình mới bằng Blender và cảnh Đấu Pha Lê

Luật và máy chủ của chế độ đối kháng nằm ở `docs/ai-reviews/phao-dai-doi-khang/PLAN.md`, mục 0. Ở đây chỉ ghi phần hình.

| Phần | Cách làm | File |
|---|---|---|
| Lâu đài hai phe, ba cấp; sói, golem, dơi, lính, xạ thủ | Dựng bằng Blender chạy script không cần mở cửa sổ, không dùng MCP | `scripts/phao-dai-*`, `public/games/phao-dai/` |
| Cảnh trận | Bản đồ hai nhà (`core2`, `castles`), dùng chung đất, rừng, trời với chế độ thủ thành | `duel/DuelStage.tsx`, `decor.ts`, `map.ts` |
| Máy quay | Màn dọc xoay để nhà mình luôn ở dưới; bám chỗ đang đánh; bảng che nhiều thì lại gần (`crop`) thay vì thu nhỏ cảnh | `camera.ts`, `CameraRig` |
| Hai đạo quân | Dùng lại hệ vẽ cả đàn, nhuộm màu phe nhẹ | `duel/DuelActors.tsx` |

**Vẽ lại đất của trận:** `ghep-dat.mjs` ghép từ các mảnh Gemini vẽ theo toạ độ đường, `tuoi-co.py` chỉnh màu cỏ. Cả hai ở `~/workspace/eclass-game-ve/doi-khang`.

**Hiệu ứng và mặt đất:** kho hạt dùng lại (`fx-pool.ts`), mọi hiệu ứng bắn, nổ, sét, băng, hạ quái, nâng cấp vẽ lại; Pha Lê cắt mặt và nứt dần; cỏ cong nhiều lá;
tán cây có vân lá. Nhiều nhất thêm một lệnh vẽ so với trước.

**Máy yếu:** lưới viền của nhân vật gộp bớt điểm lúc nạp (`thinHull` trong `creatures.ts`), cảnh xa bớt hai phần ba. Sân đấu đông quân (43 con) ở mức Thấp từ 425 nghìn
xuống 365 nghìn tam giác, 60 FPS trên máy phát triển. Đã thử gộp cả thân: hỏng mặt nhân vật nên bỏ. **Chưa đo trên điện thoại thật.**

## 13. Đợt 16/12 (tối): vẽ lại toàn bộ tháp, quái, cảnh; cân bằng lại; nhẹ hơn

**Vẽ lại bằng Blender** (cùng chất "khối liền mềm, chuyển màu, cạnh sáng" với lính và sói):

| Nhóm | Đổi gì | Script |
|---|---|---|
| Người canh tháp | Thủ Pháo, Pháp Sư Sét, Pháp Sư Băng, Giả Kim | `scripts/phao-dai-linh.py` |
| Quái Sương Mù | Nấm Độc, Cây Ma, Ma Trơi, Hươu Sương | `scripts/phao-dai-quai-suong.py` |
| Quái Dung Nham, hai trùm | Quỷ Lửa, Bọ Giáp, Quạ Lửa, Heo Chúa, Golem | `phao-dai-quai-lua.py`, `phao-dai-golem.py` |
| Sáu loại tháp, ba cấp | mỗi cấp một dáng; Giả Kim đứng trên nắp vạc; Trại Lính có mái | `scripts/phao-dai-thap.py` |
| Cảnh vật ba bản đồ | cổng quái mỗi nơi một con (heo, hươu, quỷ đá), ba lâu đài ba dáng, nhà, cây, đá, nấm, núi lửa | `scripts/phao-dai-canh.py` |
| Cây gần, cây xa, bụi | dựng tay từng tam giác, nhiều cụm lá, kẽ tối sẵn | `scenery-models.ts` (`farTree`) |

Cầu Dung Nham có đường dài hơn: hai ngả khoảng 28 ô, trước là 21,8. Đất ghép lại bằng `~/workspace/eclass-game-ve/ghep-lava.py`.

**Cân bằng thủ thành** (`tests/tools/phao-dai-gia-tri.ts`: 200 đội hình tháp ngẫu nhiên mỗi bản đồ, độ khó Vừa, đúng 60 %). Trước khi sửa, càng xây Tháp Băng và Trại Lính
càng dễ thua (Thung Lũng: không xây Băng thắng 50 %, xây hai cái 7 %), Tháp Sét trội hẳn. Đã sửa: Băng chậm cả tốp, lính nhiều máu hơn và đâm xuyên nửa giáp, Sét giảm nhẹ,
máu quái Thung Lũng và Đèo Sương Mù nhân thêm 1,12. Sau khi sửa, xây một cái của bất kỳ loại nào cũng không làm giảm tỉ lệ thắng quá vài điểm. Có test giữ.
Độ khó theo tỉ lệ trả lời đúng giữ như cũ: Vừa không trả lời thì thua ở đợt 7–9, đúng 50 % trở lên thì thắng; Khó cần khoảng 70–90 %.

**Máy yếu:** lưới viền của tháp, nhà, cảnh vật cũng gộp điểm (`outlineHull` trong `outline.ts`), cây gần từ 400 đến 1.600 tam giác còn khoảng 130 đến 330.
Đo ở mức Thấp 844×390, CPU chậm 4 lần, đợt 8, 20 giây giao tranh, bản dev:

| Sân | Tam giác | FPS | Khung chậm nhất trong 99 % |
|---|---|---|---|
| Thung Lũng | 243 nghìn | 60 | 27 ms |
| Đèo Sương Mù | 277 nghìn | 60 | 25 ms |
| Cầu Dung Nham | 207 nghìn | 59 | 29 ms |
| Đấu Pha Lê (23 quân, CPU thường) | 298 nghìn | 60 | chưa đo |

**Bấm bệ:** tháp cao đứng trước từng che mất vùng bấm của bệ phía sau; giờ chọn bệ nằm gần tia bấm nhất (`nearest` trong `Scene.tsx`). Đổi chỗ bệ hoặc chiều cao tháp thì chạy
`cong-cu/bam-be.mjs <bản đồ> <cỡ>` để thử bấm đủ mọi bệ.

**Bẫy đã gặp:** mặt dựng ngược chiều trong Blender vẫn hiện bình thường nhưng vào game thì bị ẩn, lộ mảng đen (mái nhà tranh). Dựng mô hình mới thì chạy
`~/workspace/eclass-game-ve/cong-cu/mat-lat.py` trên tệp glb: trên khoảng 15 % điểm ảnh là hỏng. **Chưa đo trên điện thoại thật.**

## 14. Đợt 16–17/12: tháp cấp 4, bản đồ có sự sống, quái cử động thật hơn

- **Tháp cấp 4:** 12 mô hình (`thap/<tháp>-4a|4b.glb`), chỉ tải khi có tháp lên cấp 3. Hai lính mới `chars/linh-4a|4b.glb`. Ảnh thẻ `art/thap-<tháp>-4a|4b.webp`.
- **Bản đồ** (`Life.tsx`, `Land.tsx`): vân đất, kẽ nứt, mây trôi, sương chân núi, cừu, ốc nấm, thằn lằn lửa, cá nhảy, khinh khí cầu, cá voi sương, núi lửa phun.
- **Quái:** nhịp chân khớp tốc độ đi, trúng đòn giật ngửa, chết văng ra sau, mỗi con một cỡ và một sắc.
- **Chữ bay:** số sát thương to nhỏ theo đòn, tự thu lại trên màn hẹp. Tên chiêu trùm chỉ hiện ở dải báo phía trên; trên đầu trùm là dấu chấm than.
- Số đo và chỗ còn để ý: `PLAN-gameplay.md` mục 6.

## 15. Đợt 17/12: nhân vật trong trận đẹp như ngoài menu (Hải yêu cầu)

Trước đó ba anh hùng ngoài menu là tranh vẽ tay, còn trong trận chỉ có mô hình tô màu theo đỉnh. Nay cả 22 nhân vật (5 người canh, 5 lính, 12 quái) được **phủ tranh vẽ tay**.

1. `phao-dai-linh.py` dựng người, hàm `slim` kéo dài chân và thân, thu đầu cho giống tỉ lệ ba anh hùng. Quái giữ nguyên dáng.
2. `phao-dai-ve-tay.py mau` xuất tấm mẫu nền hồng: mỗi nhân vật hai ô (trước, sau; thú bốn chân là ngang, trước).
3. Gửi tấm mẫu kèm tranh ba anh hùng cho Gemini, yêu cầu vẽ đè đúng khuôn.
4. `phao-dai-ve-tay.py phu` căn tranh trùng bóng mẫu, chiếu ngược lên mô hình, ghi UV, độ phủ và ảnh webp vào chính file glb. Mặt không thấy trong tranh thì mượn màu của chỗ gần nhất cùng món đồ.
5. `actors.ts` đọc tranh (`painted`), viền mực lùi ra sau (`behind`) để không lấp tóc, tự sáng thêm vì tranh đã có bóng sẵn.

Dựng lại dáng một con thì phải xuất mẫu và vẽ lại con đó. Bản chưa phủ, tấm mẫu, tranh gốc và lệnh làm lại cả bộ ở `~/workspace/eclass-game-ve/ve-tay/` (`lam-lai.sh`; chân dung bảng "Đợt tới": `chan-dung.py`).
Nhân vật tải cho một bản đồ tăng từ dưới 1,3 MB lên tối đa 1,36 MB.

## 16. Đợt 18/12: vuốt xoay góc nhìn, góc mặc định cao hơn, tháp phủ tranh

- **Vuốt để xoay** (`Scene.tsx`): chưa phóng to thì vuốt một ngón / kéo chuột là xoay tự do (vuốt hết bề ngang = nửa vòng, kéo dọc = nghiêng), vuốt nhanh thì lướt thêm; đã phóng to thì kéo để dời. Chuột phải và vặn hai ngón vẫn xoay như cũ.
- **Góc nhìn mặc định cao hơn** (`camera.ts` `pose`): màn ngang 0,5 → 0,64 rad, màn dọc 0,86 → 0,94; Đấu Pha Lê 0,56/0,64 → 0,64/0,72.
- **30 thân tháp phủ tranh** theo cách ở mục 15 (`phao-dai-ve-tay.py`, góc nhìn TOWER: trước và sau, chếch 0,62). Vật đứng yên dùng `paintedOf` trong `creatures.ts`; `props.tsx` giữ tranh ở `geometry.userData.art`. Đầu pháo, đầu nỏ, phần tự quay chưa phủ.
- Dung lượng: ba cấp đầu của mọi tháp 1,8 → 2,14 MB (tải sẵn ở màn chọn); bộ cấp 4 0,95 → 1,58 MB (chỉ tải hướng của loại vừa lên cấp 3). Tranh tháp nhỏ hơn tranh nhân vật (×0,8, webp 74).
- Tranh gốc, mẫu, bản chưa phủ và lệnh làm lại: `~/workspace/eclass-game-ve/ve-tay/` (`lam-lai-thap.sh`, `lay.sh`).
