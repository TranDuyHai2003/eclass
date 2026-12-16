# Pháo Đài Pha Lê: danh sách asset + prompt vẽ bằng Gemini

Mục tiêu: đồ hoạ trong game gần với ảnh concept (tranh vẽ tay kiểu fantasy, đá xanh lam viền vàng, Pha Lê phát sáng).

## 0. Cách làm (đọc trước)

**Vì sao vẽ từng món, không vẽ cả bản đồ một lần.**
Ảnh concept là một bức tranh. Game thì cần từng món riêng để đặt lên bản đồ, cho quái đi, cho tháp bắn. Gemini không vẽ được bản đồ khớp đúng đường đi trong code, nên ta vẽ từng món rồi ráp lại.

**Kiểu ráp: 2.5D.** Camera của game đứng yên, nhìn chéo từ trên xuống, nên tháp, quái và đồ trang trí là ảnh 2D dựng đứng trong cảnh 3D (sprite). Nền đất và đường đá là ảnh texture trải phẳng. Hướng này giữ được nét vẽ tay giống tranh. Model 3D tự dựng thì chỉ ra kiểu khối "dễ thương" như bản hiện tại.

**Ba quy tắc để các ảnh cùng một phong cách:**

1. Mỗi nhóm (bản đồ, tháp, quái, hiệu ứng, giao diện) làm trong **một cuộc trò chuyện Gemini riêng**. Tin nhắn đầu tiên gồm:
   - **đính kèm ảnh concept**;
   - dán khối **STYLE** (mục 1).

   Sau đó mỗi tin nhắn là một món: dán khối **FORMAT** + phần mô tả của món đó.
2. Món có nhiều cấp hoặc nhiều khung hình (tháp cấp 2, 3; quái bước chân 2): **sửa từ ảnh trước**. Dán ảnh cấp 1 rồi gõ prompt "edit this image…" ở dưới, để giữ nguyên hình dáng nhân vật. Không vẽ mới từ đầu.
3. Vẽ được ảnh ưng ý thì **tải về ngay, đặt đúng tên file** ở cột "File", gom vào một thư mục. Em sẽ:
   - tách nền, cắt sát, nén `.webp`;
   - đưa vào `public/games/phao-dai/`.

**Khi chọn ảnh, kiểm tra:**
- Đủ cả món, không bị cắt mép.
- Góc nhìn giống nhau giữa các món.
- **Không có chữ** trong ảnh. Gemini viết tiếng Việt có dấu hay sai, nên chữ do web tự hiện.
- Nền một màu trơn.

Không ghi tên game khác trong prompt ("giống game X"); chỉ dùng ảnh concept của mình làm mẫu.

## 1. Khối dán chung

**STYLE** (tin nhắn đầu mỗi cuộc trò chuyện, kèm ảnh concept):

```
You are my game artist. Every image in this chat must match the art style of the attached concept image:
hand-painted stylized fantasy game art, high-detail digital painting, chunky slightly-cartoon proportions,
isometric 3/4 top-down view (camera about 40° above the ground, looking from the front-left),
warm golden-hour light from the top-left, soft ambient occlusion, crisp readable silhouettes.
Palette: blue-slate stone with polished gold trim, glowing cyan-to-violet crystals, mossy green grass,
warm torch light; enemies use dark purple-grey, brown stone and molten orange lava.
Reply to each request with ONE image only.
```

**FORMAT** (đầu mỗi yêu cầu sprite):

```
FORMAT: one single isolated object, centered, the whole object visible with about 10% empty margin,
on a flat plain solid WHITE background, no ground, no floor, no cast shadow, no scenery,
no text, no letters, no watermark, no frame, square 1:1, 1024x1024.
```

- Vật màu trắng hoặc băng (tháp Băng, hiệu ứng băng, tia sét) thì thay `WHITE` bằng `DARK NAVY (#101828)`.
- Texture nền (mục 2a) **không** dùng khối FORMAT này, vì đã có cách viết riêng.

## 2. Danh sách asset

Ưu tiên:
- **P1** = cần để thay bản khối hiện tại (GĐ 2 làm trước);
- **P2** = làm đẹp thêm;
- **P3** = cho giai đoạn sau.

### 2a. Texture nền (trải phẳng, không dùng FORMAT)

Mỗi prompt dưới đây đứng riêng, dán thẳng (vẫn trong cuộc trò chuyện đã có STYLE).

| # | File | Ưu tiên | Prompt |
|---|---|---|---|
| T1 | `tex-grass.png` | P1 | `Seamless tileable texture, viewed straight from above (orthographic, no perspective): lush hand-painted grass with small clovers, tiny flowers and a few pebbles, soft even lighting, no strong shadows, square 1024x1024. The left/right and top/bottom edges must tile perfectly.` |
| T2 | `tex-path.png` | P1 | `Seamless tileable texture, straight top-down orthographic: worn cobblestone road made of rounded blue-grey and beige flagstones with thin moss lines between stones, hand-painted, soft even lighting, square 1024x1024, edges tile perfectly.` |
| T3 | `tex-cliff.png` | P1 | `Seamless tileable texture, front view (no perspective): layered brown-grey rock cliff face with roots and small moss patches, hand-painted, square 1024x1024, left/right edges tile perfectly.` |
| T4 | `tex-path-edge.png` | P2 | `Seamless horizontal strip texture, top-down: a low stone curb with gold-capped posts every so often, running left to right, plain WHITE background above and below, 2048x512, left/right edges tile perfectly.` |

### 2b. Bản đồ và đồ trang trí (sprite, có FORMAT)

| # | File | Ưu tiên | Mô tả (dán sau FORMAT) |
|---|---|---|---|
| M1 | `castle.png` | P1 | `A compact fantasy castle keep made of blue-slate stone with gold trim and blue conical roofs on four small round towers, a circular golden altar on its roof terrace holding an EMPTY crystal socket (no crystal), lit torches, banners without symbols.` |
| M2 | `crystal.png` | P1 | `A large floating magic crystal, elongated octahedron shape, translucent glowing cyan core fading to violet edges, two thin golden rings orbiting it, sparkles, strong inner glow.` (nền DARK NAVY) |
| M3 | `pad.png` | P1 | `An empty octagonal stone tower foundation, blue-grey flagstones, polished gold rim with small glowing blue runes, a few steps, seen from the isometric angle, nothing built on it.` |
| M4 | `portal.png` | P1 | `A monster spawn gate: ruined dark stone archway with spikes and chains, cracked runes, NO vortex inside (empty opening).` |
| M5 | `portal-swirl.png` | P1 | `A swirling magic vortex disc, purple and magenta energy spiral with dark center, seen face-on, perfectly round.` (nền DARK NAVY) |
| M6 | `tree-pine.png` | P1 | `A stylized pine tree, layered dark green needles with light rim highlights, short brown trunk.` |
| M7 | `tree-round.png` | P1 | `A stylized round broadleaf tree, fluffy bright green crown, short trunk.` |
| M8 | `rock-1.png`, `rock-2.png` | P1 | `A cluster of mossy grey boulders` / `a single flat mossy rock with small grass tufts`. |
| M9 | `crystal-cluster.png` | P2 | `A small cluster of glowing blue ice-crystal shards growing from the ground.` (nền DARK NAVY) |
| M10 | `brazier.png` | P2 | `A stone pedestal brazier with a golden bowl and a warm orange flame.` |
| M11 | `bush.png`, `flowers.png` | P2 | `A round green bush with small berries` / `a patch of tiny yellow and white wildflowers`. |
| M12 | `wall-segment.png` | P2 | `A short straight segment of crenellated castle wall, blue-grey stone with gold caps, running diagonally from bottom-left to top-right.` |
| M13 | `backdrop.png` | P2 | Không dùng FORMAT: `Wide panoramic background, 21:9, no characters, no buildings in the foreground: misty fantasy mountains and cliffs with waterfalls, pine forests, golden sky with soft clouds, painted in the same style, the lower third fades into soft blue mist.` |

### 2c. Tháp (3 loại × 3 cấp)

Vẽ cấp 1 trước, đúng góc nhìn. Cấp 2 và 3: **dán ảnh cấp trước** rồi gõ prompt "edit".

| # | File | Ưu tiên | Mô tả |
|---|---|---|---|
| W1 | `tower-cannon-1.png` | P1 | `Tower "Stone Cannon", level 1: a short sturdy round stone turret on a small base, a dark iron cannon on top with its barrel pointing to the RIGHT and slightly down, simple gold band.` |
| W2 | `tower-cannon-2.png` | P1 | `Edit this image: same tower, upgraded to level 2: one stone tier taller, bigger brass-and-iron cannon, more gold trim, a blue banner.` |
| W3 | `tower-cannon-3.png` | P1 | `Edit this image: same tower, upgraded to level 3: tallest and most ornate, double-barrel golden cannon, glowing blue runes on the stone, golden crown battlements.` |
| W4 | `tower-tesla-1.png` | P1 | `Tower "Lightning Spire", level 1: a slender blue stone spire with two gold coils, a crackling yellow-violet energy orb floating on top, small electric sparks.` (nền DARK NAVY) |
| W5 | `tower-tesla-2.png` | P1 | `Edit this image: level 2: taller, three gold coils, bigger orb, more arcs of lightning.` |
| W6 | `tower-tesla-3.png` | P1 | `Edit this image: level 3: tallest, ornate gold cage around a large blazing orb, lightning arcing between golden prongs.` |
| W7 | `tower-frost-1.png` | P1 | `Tower "Frost Obelisk", level 1: a hexagonal pale-blue stone pillar with frost on it, a glowing ice crystal floating on top, cold mist at the base.` (nền DARK NAVY) |
| W8 | `tower-frost-2.png` | P1 | `Edit this image: level 2: taller, gold ring around the crystal, more ice shards on the pillar.` |
| W9 | `tower-frost-3.png` | P1 | `Edit this image: level 3: tallest, a crown of ice shards, large radiant crystal, swirling snowflakes.` |

### 2d. Quái

Mọi quái **quay mặt sang PHẢI**, đi về phía dưới bên phải (đi sang trái thì game tự lật ảnh).
- Tư thế đứng (P1) là đủ: game tự nhún, nghiêng, rung cho có chuyển động.
- Khung bước chân (P2): sửa từ ảnh tư thế đứng.

| # | File | Ưu tiên | Mô tả |
|---|---|---|---|
| E1 | `enemy-wolf.png` | P1 | `Enemy "Shadow Wolf": a lean dark purple-grey wolf with glowing yellow eyes and spiky fur, running pose, facing right.` |
| E2 | `enemy-golem.png` | P1 | `Enemy "Stone Golem": a bulky walking golem made of brown-grey boulders with moss, small glowing cyan eyes, heavy fists, facing right.` |
| E3 | `enemy-bat.png` | P1 | `Enemy "Demon Bat": a purple bat-like flying demon with big leathery wings spread UP, red eyes, small horns, flying, facing right.` |
| E4 | `enemy-boss.png` | P1 | `Boss "Lava Golem": a huge menacing golem of black volcanic rock with glowing orange lava cracks, horns of obsidian, molten fists, walking, facing right.` |
| E1b | `enemy-wolf-b.png` | P2 | `Edit this image: same wolf, next running frame: legs in the opposite position.` |
| E2b | `enemy-golem-b.png` | P2 | `Edit this image: same golem, next walking frame: other foot forward.` |
| E3b | `enemy-bat-b.png` | P2 | `Edit this image: same bat, wings flapped DOWN.` |
| E4b | `enemy-boss-b.png` | P2 | `Edit this image: same boss, next walking frame: other foot forward, lava glowing brighter.` |

### 2e. Đạn và hiệu ứng

Các món phát sáng dùng nền **DARK NAVY** (em tách nền và chuyển sang kiểu cộng sáng).

| # | File | Ưu tiên | Mô tả |
|---|---|---|---|
| F1 | `fx-cannonball.png` | P1 | `A glowing cannonball with a short fiery orange trail, moving to the right.` |
| F2 | `fx-explosion.png` | P1 | `A cartoon explosion burst: orange-yellow fireball with dark smoke puffs and rock debris, seen from above at the isometric angle.` |
| F3 | `fx-lightning.png` | P1 | Không dùng FORMAT: `A horizontal jagged lightning bolt, bright white core with yellow and violet glow, running straight from the left edge to the right edge, on a plain DARK NAVY background, 2048x256, left/right edges tile.` |
| F4 | `fx-frost-burst.png` | P1 | `An icy burst: ring of sharp blue ice shards and snowflakes exploding outward, seen from above.` |
| F5 | `fx-frozen-overlay.png` | P1 | `A thin layer of frost and small icicles shaped like a horizontal oval, meant to be overlaid on a slowed monster, semi-transparent look.` |
| F6 | `fx-coin.png` | P1 | `A single shiny gold coin with a simple engraved crystal emblem, slightly tilted.` |
| F7 | `fx-hit-spark.png` | P2 | `A small white-yellow impact spark star.` |
| F8 | `fx-meteor.png` | P3 | `A falling flaming meteor rock with a long fire trail, diagonal from top-left to bottom-right.` (kỹ năng GĐ 2) |
| F9 | `fx-freeze-field.png` | P3 | `A circular magic ice field on the ground: glowing blue rune circle with frost, seen from the isometric angle.` (kỹ năng GĐ 2) |

### 2f. Giao diện

Chữ trên nút, bảng và tiêu đề do web tự hiện (font tiếng Việt chuẩn). Ảnh chỉ vẽ khung và biểu tượng.

| # | File | Ưu tiên | Mô tả |
|---|---|---|---|
| U1 | `icon-gold.png` | P1 | `Game UI icon: a small stack of gold coins, bold and readable at small size.` |
| U2 | `icon-crystal.png` | P1 | `Game UI icon: a glowing cyan-violet crystal gem.` |
| U3 | `icon-heart.png` | P1 | `Game UI icon: a red heart with a gold rim.` |
| U4 | `icon-shield.png` | P1 | `Game UI icon: a blue crystal shield with gold rim.` |
| U5 | `icon-wave.png` | P2 | `Game UI icon: a crossed sword and a small red flag.` |
| U6 | `panel-frame.png` | P2 | `An empty rectangular game UI panel: dark navy inner area, carved blue stone border with gold corner ornaments, the inside completely empty and plain, front view, no perspective.` |
| U7 | `button-gold.png` | P2 | `An empty rounded rectangular game button: polished gold and amber, front view, no text, no icon.` |
| U8 | `menu-keyart.png` | P1 | Không dùng FORMAT: `Wide 16:9 key art, no text: a crystal fortress on a cliff at sunset, a giant glowing crystal on top, towers firing lightning, cannon and frost at monsters (wolves, golems, bats, a lava golem) climbing a stone road, chibi heroes defending; leave the left third calm and darker for a title.` |
| U9 | `banner-victory.png` | P2 | `An empty victory ribbon banner: golden laurels, a shining crystal on top, blue ribbon, no text.` |
| U10 | `banner-defeat.png` | P2 | `An empty defeat banner: cracked dark crystal, broken grey ribbon, no text.` |
| U11 | `logo-emblem.png` | P2 | `A game logo emblem without any text: a shield-shaped crest with a glowing crystal in the center and a small castle silhouette, gold and blue.` |

### 2g. Anh hùng / vai trò (P3, cho GĐ 2–4)

| # | File | Mô tả |
|---|---|---|
| H1 | `hero-gunner.png` | `Chibi hero "Gunner": a young engineer with goggles and a big brass gatling cannon, confident pose, facing right.` |
| H2 | `hero-storm-mage.png` | `Chibi hero "Storm Mage": a young wizard in a purple robe and pointed hat, staff topped with a crackling orb.` |
| H3 | `hero-frost-mage.png` | `Chibi hero "Frost Mage": a young mage in a pale-blue hooded cloak, holding an ice crystal.` |
| H4 | `hero-smith.png` | `Chibi hero "Blacksmith": a stocky young smith with a leather apron and a glowing golden hammer.` |

## 3. Tổng số

| Nhóm | P1 | P2 | P3 |
|---|---|---|---|
| Texture nền | 3 | 1 | – |
| Bản đồ + trang trí | 8 món (9 file) | 6 món (7 file) | – |
| Tháp | 9 | – | – |
| Quái | 4 | 4 | – |
| Hiệu ứng | 6 | 1 | 2 |
| Giao diện | 5 | 6 | – |
| Anh hùng | – | – | 4 |
| **Cộng (số file)** | **36** | **19** | **6** |

Nên làm 36 file P1 trước, khoảng 1–2 buổi. Đủ P1 là em thay được toàn bộ khối hiện tại bằng tranh vẽ.

## 4. Phần em làm sau khi có ảnh

- Tách nền, cắt sát, đặt điểm chân (tháp và quái đứng đúng trên bệ / đường), nén `.webp` 256–512 px.
- Đổi phần vẽ trong `components/phao-dai/Scene.tsx`:
  - sprite dựng đứng thay khối;
  - texture cho cỏ, đường, vách đá;
  - bóng tròn mềm dưới chân;
  - nhún / lật / rung cho quái;
  - sáng nhấp nháy cho Pha Lê.
- Engine, luật chơi và câu hỏi giữ nguyên; e2e chạy lại như cũ.

## 5. Ảnh Gemini vẽ đang dùng trong game

Nằm ở `public/games/phao-dai/nen/`: `dat-*` (mặt đất), `co-*` (cỏ lặp), `troi-*` (chân trời), `net-co` (nét cọ), `hero-*` (ba anh hùng màn chọn).
Ảnh gốc cỡ lớn để ngoài repo, ở `~/workspace/eclass-game-ve/goc/`.

Chế độ đối kháng dùng thêm (vẽ 16/12): `nen/{dat,co,troi}-duel` và thư mục `doi-khang/`: thẻ quân `linh-*`, phép `phep-*`, `khi-gioi`, `tinh-thach`,
`ruong`, `khien`, huy hiệu nhà máy `nha-*`, `bia` (nút ở màn chọn), `thang`, `thua`. Ảnh gốc ở `goc/duel/`, script tách nền, ghép đất và chỉnh màu cỏ ở
`doi-khang/` của cùng thư mục ngoài repo. Đất Cầu Dung Nham ghép lại 16/12 cho đường dài hơn (`ghep-lava.py`, bản cũ là `goc/dat-lava-cu.png`).

Luật chiều sâu dùng thêm (vẽ 16/12): `the/` (14 lá Phước Lành, mặt sau `khoa`, nền `nen`, Gemini vẽ) và `quai/` (12 chân dung, chụp từ chính `.glb` bằng Blender).
Ảnh gốc và script ở `~/workspace/eclass-game-ve/tranh4/`: `cat-la.py`, `nen-la.py`, `chan-dung.py`, `cat-quai.py`.
