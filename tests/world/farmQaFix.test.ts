/**
 * Hồi quy farm từ lượt CHƠI THỬ MÙ 1/12 (docs/ai-reviews/qa-blind/REPORT.md · G4–G7 + lỗi nhỏ, ảnh shots/fix-g*):
 * hướng dẫn trồng trọt, dải "ô đang héo", biểu tượng công cụ Thu hái, máy quay tránh vật che, bong bóng NPC, cụm vòng công cụ.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { COL0, ROWS, act, growTiles, newFarm, nearestThirsty, parseSave, serialize, tileAt, worstThirst, type FarmState } from "@/lib/world/farm/farmSim";
import { BARN, BOARD, FIELD, HOUSE, SPAWN, farmGround, frontOf, tillable, wayToField } from "@/lib/world/farm/farmLayout";
import { TUT_DONE, parseTut, tutAfterAct, tutAfterMove, tutStart, tutTarget } from "@/lib/world/farm/farmTut";
import { CAM_PULL, blocksView, boardOccluder, camAvoid, camPullK, farmOccluders, liftCam, occludeT, pullStep } from "@/lib/world/farm/farmCamera";
import { fitBand, placeBubble } from "@/lib/world/farm/farmBubble";

const ROOT = process.cwd();
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

// ───────── G5: dải "N ô đang héo" ─────────
test("G5: ngày 1 không báo héo cho cây sẵn của ruộng bỏ hoang (người chơi chưa từng gieo)", () => {
  const s = newFarm();
  // ruộng bỏ hoang vẫn có 2 bắp cải đang héo để cứu…
  assert.equal(s.tiles.filter((t) => t.crop?.wilt && !t.crop.dead).length, 2);
  // …nhưng dải HUD không báo
  assert.deepEqual(worstThirst(s), { level: 0, count: 0 });
  assert.equal(nearestThirsty(s, 0, 0), null);
  // cả khi để khô thêm một ngày (cây non sẵn có cũng héo) vẫn im
  growTiles(s, 30);
  assert.equal(worstThirst(s).count, 0);
});

test("G5: cây tự gieo khô lâu → dải báo; tưới cây sẵn = nhận chăm → từ đó cũng được báo", () => {
  const s = newFarm();
  const x = COL0 + 3;
  const z = ROWS[0];
  // ô xới sẵn trống → gieo + tưới
  assert.equal(act(s, "seed", x, z, true).ok, true);
  assert.equal(tileAt(s, x, z)!.crop!.mine, true);
  act(s, "can", x, z, true);
  // tưới cây bắp cải đang héo sẵn có → cứu + nhận chăm
  const r = act(s, "can", COL0, ROWS[1], true);
  assert.equal(r.saved, true);
  assert.equal(tileAt(s, COL0, ROWS[1])!.crop!.mine, true);
  growTiles(s, 24 + 14);
  const w = worstThirst(s);
  assert.equal(w.level, 2, "sắp héo");
  assert.equal(w.count, 2, "củ cải tự gieo + bắp cải đã nhận chăm; bắp cải sẵn còn lại không tính");
  growTiles(s, 12);
  assert.equal(worstThirst(s).level, 3, "héo → báo đỏ");
});

test("G5: chạm dải → ô khát gần nhất ưu tiên mức nặng (héo trước sắp héo), cùng mức thì gần hơn", () => {
  const s = newFarm();
  s.tiles = [];
  const crop = (x: number, z: number, dry: number, wilt: boolean) => s.tiles.push({ x, z, wet: 0, fert: false, crop: { id: "radish", g: 10, dry, wilt, dead: false, q: 1, mine: true } });
  crop(-6.5, -5.5, 14, false); // sắp héo, rất gần
  crop(-18.5, -7.5, 30, true); // héo, xa
  crop(-12.5, -7.5, 30, true); // héo, gần hơn
  const n = nearestThirsty(s, -5, -5.5)!;
  assert.deepEqual([n.x, n.z, n.level], [-12.5, -7.5, 3]);
});

test("G5: bản lưu cũ (chưa có cờ mine) — cây sẵn còn nguyên chỗ không bị báo, cây người chơi tự trồng vẫn báo; bản mới giữ cờ", () => {
  const s = newFarm();
  act(s, "seed", COL0 + 3, ROWS[0], true);
  const raw = JSON.parse(serialize(s));
  delete raw.mk;
  for (const t of raw.tiles) if (t.crop) delete t.crop.mine;
  const old = parseSave(JSON.stringify(raw))!;
  assert.equal(tileAt(old, COL0 + 3, ROWS[0])!.crop!.mine, true);
  assert.equal(tileAt(old, COL0, ROWS[1])!.crop!.mine, undefined);
  const again = parseSave(serialize(old))!;
  assert.equal(again.mk, 1);
  assert.equal(tileAt(again, COL0 + 3, ROWS[0])!.crop!.mine, true);
  assert.equal(tileAt(again, COL0, ROWS[1])!.crop!.mine, undefined);
});

// ───────── G4: hướng dẫn trồng trọt ─────────
test("G4: thứ tự ra ruộng → cuốc → gieo → tưới → đợi lớn; làm vượt bước thì nhảy theo, không lùi", () => {
  assert.equal(tutAfterMove(0, SPAWN.x, SPAWN.z), 0, "ở chỗ xuất hiện: chưa tới ruộng");
  assert.equal(tutAfterMove(0, -6.5, -5.5), 1, "vào trong rào → bước cuốc");
  assert.equal(tutAfterAct(1, "till", false), 2);
  assert.equal(tutAfterAct(2, "plant", true), 3);
  assert.equal(tutAfterAct(3, "water", true), 4);
  // gieo vào ô xới sẵn ngay ở bước cuốc → sang bước tưới
  assert.equal(tutAfterAct(1, "plant", true), 3);
  // múc nước / tưới đất trống không tính là "tưới cây"
  assert.equal(tutAfterAct(3, "refill", false), 3);
  assert.equal(tutAfterAct(3, "water", false), 3);
  // cuốc thêm khi đang ở bước tưới: không lùi
  assert.equal(tutAfterAct(3, "till", false), 3);
  assert.equal(tutAfterAct(TUT_DONE, "till", false), TUT_DONE);
});

test("G4: mũi tên chỉ đúng chỗ — lối lên ruộng, ô trống cuốc được, đúng ô vừa cuốc / vừa gieo", () => {
  const s = newFarm();
  const walk = tutTarget(0, s, SPAWN.x, SPAWN.z, null, {});
  assert.deepEqual(walk, (({ x, z }) => ({ x, z }))(wayToField(SPAWN.x, SPAWN.z)!));
  const till = tutTarget(1, s, -5, -5.5, null, {})!;
  assert.ok(tillable(till.x, till.z) && !tileAt(s, till.x, till.z), "ô trống trong rào");
  assert.ok(till.x > FIELD.x0 && till.x < FIELD.x1 && till.z > FIELD.z0 && till.z < FIELD.z1);
  // giữ nguyên chỗ cũ khi vẫn còn đúng (mũi tên không nhảy theo bước chân)
  assert.deepEqual(tutTarget(1, s, -9, -4, till, {}), till);
  act(s, "hoe", till.x, till.z, true);
  const mem: { tilled?: { x: number; z: number }; planted?: { x: number; z: number } } = { tilled: till };
  assert.deepEqual(tutTarget(2, s, -5, -5.5, null, mem), till, "bước gieo chỉ đúng ô vừa cuốc");
  act(s, "seed", till.x, till.z, true);
  mem.planted = till;
  assert.deepEqual(tutTarget(3, s, -5, -5.5, null, mem), till, "bước tưới chỉ đúng ô vừa gieo");
  act(s, "can", till.x, till.z, true);
  assert.equal(tutTarget(3, s, -5, -5.5, null, mem), null, "đã tưới → hết ô khô (HUD sang bước đợi lớn)");
});

test("G4: lần đầu → bước 0; người chơi cũ đã có cây tự trồng → không hiện; tiến độ lưu đọc lại được", () => {
  const fresh = newFarm();
  assert.equal(tutStart(null, fresh), 0);
  const vet: FarmState = newFarm();
  act(vet, "seed", COL0 + 3, ROWS[0], true);
  assert.equal(tutStart(null, vet), TUT_DONE);
  assert.equal(tutStart(2, vet), 2);
  assert.equal(parseTut("done"), TUT_DONE);
  assert.equal(parseTut("3"), 3);
  assert.equal(parseTut("9"), null);
  assert.equal(parseTut("x"), null);
});

test("G4: trong farm, thẻ hướng dẫn chung của thế giới nhường chỗ (CSS) và thẻ farm có nút Bỏ qua", () => {
  assert.match(read("components/world/scene/farm/farmui.css"), /body:has\(\.fm-root\) \.w-tut \{ display: none !important; \}/);
  const tut = read("components/world/scene/farm/farmTut.tsx");
  assert.match(tut, /"Bỏ qua"/);
  assert.match(tut, /tutSkip/);
});

// ───────── G6: hai ✋ trùng nghĩa ─────────
test("G6: công cụ 'hand' có biểu tượng + tên riêng (không còn bàn tay trùng bong bóng tương tác ✋ của thế giới)", () => {
  const icons = read("components/world/scene/farm/farmIcons.tsx");
  const toolIcon = icons.slice(icons.indexOf("export function ToolIcon"), icons.indexOf("export function ToolIcon") + 400);
  assert.match(toolIcon, /<HarvestIcon/);
  assert.doesNotMatch(toolIcon, /<HandIcon/);
  const text = read("components/world/scene/farm/farmText.ts");
  assert.doesNotMatch(text, /hand: \{ vi: "Tay không"/);
});

// ───────── G7: máy quay bị nhà / bảng che ─────────
const OCC = farmOccluders(farmGround);
test("G7: đứng sát trước Bảng Việc Làng, máy quay ở sau bảng → bảng bị nhận là vật chắn (làm mờ), máy quay KHÔNG bị kéo / nâng", () => {
  const f = frontOf(BOARD, 1.1);
  const head = { x: f.x, y: farmGround(f.x, f.z) + 1.3, z: f.z };
  // máy quay ở phía sau bảng (ngược hướng mặt bảng), cao hơn đầu 1,5 m, cách 5 m (như ảnh g08 / fix-g7-before)
  const back = { x: f.x - Math.sin(BOARD.r) * 5, y: head.y + 1.5, z: f.z - Math.cos(BOARD.r) * 5 };
  const board = boardOccluder(farmGround);
  assert.equal(blocksView(board, head.x, head.y, head.z, back.x, back.y, back.z), true);
  assert.deepEqual(camAvoid(head.x, head.y, head.z, back.x, back.y, back.z, OCC), { lift: 0, k: 1 });
  // máy quay lệch sang phía nam (khoảng trống giữa bảng và sạp Cô Lam): bảng không chắn
  const side = { x: f.x, y: head.y + 1.5, z: f.z + 5.2 };
  assert.equal(blocksView(board, head.x, head.y, head.z, side.x, side.y, side.z), false);
});

test("G7: vật che sát lưng (khối thấp 2,7 m) → NÂNG máy quay cho đường nhìn tới cả vai lẫn thân dưới vượt đỉnh vật", () => {
  const box = { x: 0, z: -1.2, hx: 1.5, hz: 0.4, r: 0, y0: 0, y1: 2.7 };
  const head = { x: 0, y: 1.3, z: 0 };
  const cam = { x: 0, y: 2.8, z: -5 };
  const a = camAvoid(head.x, head.y, head.z, cam.x, cam.y, cam.z, [box]);
  assert.ok(a.lift > 0 && a.k === 1, JSON.stringify(a));
  const [x, y, z] = liftCam(head.x, head.y, head.z, cam.x, cam.y, cam.z, a.lift);
  assert.equal(occludeT(head.x, head.y, head.z, x, y, z, [box]), 1, "đường nhìn tới vai sau khi nâng không vướng");
  assert.equal(occludeT(head.x, head.y - CAM_PULL.body, head.z, x, y, z, [box]), 1, "thân dưới cũng thấy (không chỉ nhô đỉnh đầu)");
  assert.ok(Math.abs(Math.hypot(x - head.x, y - head.y, z - head.z) - Math.hypot(cam.x, cam.y - head.y, cam.z)) < 1e-6, "giữ khoảng cách");
  // vật che cách xa (đứng cách kho thóc 3 m, máy quay ở sau kho): kéo máy quay vào trước vách kho thay vì nâng
  const h2 = { x: BARN.x, y: farmGround(BARN.x, BARN.z + 5.25) + 1.3, z: BARN.z + 5.25 };
  const c2 = { x: BARN.x, y: h2.y + 1.5, z: h2.z - 6 };
  const t2 = occludeT(h2.x, h2.y, h2.z, c2.x, c2.y, c2.z, OCC);
  const b2 = camAvoid(h2.x, h2.y, h2.z, c2.x, c2.y, c2.z, OCC);
  const len2 = Math.hypot(c2.x - h2.x, c2.y - h2.y, c2.z - h2.z);
  assert.ok(t2 < 1 && b2.lift === 0 && b2.k < t2 && b2.k * len2 >= CAM_PULL.comfy - 1e-6, JSON.stringify({ t2, b2 }));
});

test("G7: nhà nông che khi máy quay ở sau nhà; nhân vật đứng dưới hiên (trong khối) không kéo; khoảng trống thì không đổi", () => {
  const head = { x: HOUSE.x, y: farmGround(HOUSE.x, HOUSE.z + 4.3) + 1.3, z: HOUSE.z + 4.3 };
  const t = occludeT(head.x, head.y, head.z, HOUSE.x, head.y + 1.5, HOUSE.z - 1, OCC);
  assert.ok(t < 1);
  // giữa sân làng: không có gì che
  assert.equal(occludeT(SPAWN.x, 1.3, SPAWN.z, SPAWN.x, 2.8, SPAWN.z + 5.2, OCC), 1);
  // điểm nhìn nằm trong khối (vd. mép mái chìa) → bỏ khối đó
  const inside = OCC[0];
  assert.equal(occludeT(inside.x, inside.y0 + 1, inside.z, inside.x, inside.y0 + 2, inside.z + 30, [inside]), 1);
});

test("G7: mượt — vướng thì kéo vào ngay, hết vướng thì lùi ra từ từ (không bật qua lại)", () => {
  assert.equal(pullStep(1, 0.3, 1 / 60), 0.3);
  let k = 0.3;
  const seen: number[] = [];
  for (let i = 0; i < 60; i++) {
    k = pullStep(k, 1, 1 / 60);
    seen.push(k);
  }
  assert.ok(seen[0] < 0.4 && seen[3] < 0.6, "không nhảy ngay ra xa");
  assert.ok(seen.every((v, i) => i === 0 || v >= seen[i - 1]), "đi một chiều");
  assert.ok(k > 0.95, "≈ 1 s là ra hết");
  assert.equal(camPullK(5, 1), 1);
});

// ───────── lỗi nhỏ: bong bóng NPC bị mép màn / nút che ─────────
const SAFE = { l: 55, t: 8, r: 55, b: 29 };
test("bong bóng NPC: kẹp vào vùng an toàn (tai thỏ) và né nút HUD; hết chỗ thì ẩn chứ không nằm dưới nút", () => {
  // đầu NPC sát mép phải trên → bong bóng nằm trong màn, không lấn tai thỏ
  const a = placeBubble(830, 20, 200, 40, 1, 844, 390, SAFE, []);
  assert.ok(a.R <= 844 - SAFE.r + 0.01 && a.T >= SAFE.t - 0.01 && !a.hid);
  // nút ⊞ ở góc phải trên (như ảnh g05) → bong bóng né sang trái / xuống dưới, không đè
  const btn = { L: 755, T: 62, R: 799, B: 106 };
  const b = placeBubble(770, 130, 200, 40, 1, 844, 390, SAFE, [btn]);
  assert.ok(!b.hid);
  assert.ok(b.R <= btn.L || b.L >= btn.R || b.B <= btn.T || b.T >= btn.B, JSON.stringify(b));
  // mũi nhọn vẫn trỏ về phía đầu NPC
  assert.ok(Math.abs(b.x + b.tx - 770) < 100 + 1);
  // cả màn bị HUD phủ → ẩn
  const c = placeBubble(400, 200, 200, 40, 1, 844, 390, SAFE, [{ L: 0, T: 0, R: 844, B: 390 }]);
  assert.equal(c.hid, true);
});

// ───────── cụm vòng công cụ (điện thoại) ─────────
test("vòng công cụ: các ô không tì / đè nhau ở mọi --u (ô kẹp 44 px) — cả hộp chữ nhật, kể cả ô đang chọn phóng 1,08; số sức lực nằm dưới nút LÀM", () => {
  const css = read("components/world/scene/farm/farmui.css");
  const pos = (i: string) => {
    const m = css.match(new RegExp(`\\.fm-pslot--${i} \\{ left: calc\\(50% ([+-]) var\\(--ps\\) \\* ([\\d.]+)\\); top: calc\\(50% ([+-]) var\\(--ps\\) \\* ([\\d.]+)\\);`));
    assert.ok(m, `fm-pslot--${i}`);
    return [(m[1] === "-" ? -1 : 1) * Number(m[2]), (m[3] === "-" ? -1 : 1) * Number(m[4])];
  };
  const order = ["bag", "0", "1", "2", "3"].map(pos);
  for (const u of [0.6, 0.72, 0.8, 1, 1.2]) {
    const ps = Math.max(44, u * 54);
    const P = order.map(([a, b], i) => ({ x: a * ps, y: b * ps, h: (i === 0 ? 44 : ps * 1.08) / 2 }));
    for (let i = 0; i < P.length; i++)
      for (let j = i + 1; j < P.length; j++) {
        const a = P[i];
        const b = P[j];
        const apart = Math.abs(a.x - b.x) >= a.h + b.h + 2 || Math.abs(a.y - b.y) >= a.h + b.h + 2;
        assert.ok(apart, `u=${u} ô ${i}/${j}`);
      }
    // không đè nút LÀM + vòng sức (bán kính 46u + 7 px)
    for (const p of P.slice(1)) assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) - p.h >= u * 46 + 7, `u=${u} chạm nút LÀM`);
  }
  assert.match(css, /\.fm-use__st \{[^}]*top: calc\(100% \+ 9px\)/);
});

test("G4: thẻ hướng dẫn / cột thông báo xếp vào khe trống — không đè nhiệm vụ ghim, nút ⊞, nút góc phải (điện thoại dọc + ngang)", () => {
  const hit = (p: { x: number; w: number; top: number }, h: number, a: { L: number; T: number; R: number; B: number }[]) =>
    a.some((b) => p.x < b.R && b.L < p.x + p.w && p.top < b.B && b.T < p.top + h);
  // dọc 390×844 (ảnh shots/fix-g4-after-390x844): nhiệm vụ ghim trái + nút ⊞ phải ở ngay dưới bảng giờ
  const portrait = [
    { L: 12, T: 175, R: 220, B: 200 },
    { L: 334, T: 190, R: 378, B: 234 },
  ];
  const p = fitBand(390, 182, 56, portrait, 300, 480, 12);
  assert.ok(!hit(p, 56, portrait), JSON.stringify(p));
  assert.ok(p.w >= 300 && p.x >= 12 && p.x + p.w <= 378);
  // ngang 844×390: bản đồ nhỏ + nhiệm vụ ghim bên trái, nút góc phải: thẻ nằm giữa, không đè
  const land = [
    { L: 45, T: 5, R: 130, B: 115 },
    { L: 47, T: 125, R: 227, B: 152 },
    { L: 755, T: 62, R: 799, B: 106 },
  ];
  const q = fitBand(844, 50, 52, land, 300, 480, 59);
  assert.ok(!hit(q, 52, land) && q.top === 50, JSON.stringify(q));
  const t = fitBand(844, 108, 90, land, 260, 440, 59);
  assert.ok(!hit(t, 90, land), JSON.stringify(t));
});
