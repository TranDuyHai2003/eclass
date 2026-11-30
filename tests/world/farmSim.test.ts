/** Làng Bến Mây · F1 — vòng chơi cốt lõi (lib/world/farm/farmSim.ts): cuốc → gieo → tưới → lớn → héo / chết → thu → bán → lưu / tải */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CAN_MAX,
  COST,
  CROP_DEFS,
  DAY_START,
  DEAD_AT,
  GAME_MIN_PER_SEC,
  MAX_STAMINA,
  PASS_OUT,
  SEASON_DAYS,
  WILT_AT,
  act,
  buy,
  clockText,
  daysLeft,
  eat,
  growHours,
  growTiles,
  mustFaint,
  newFarm,
  parseSave,
  planAction,
  seasonOf,
  sell,
  sellPrice,
  serialize,
  shopSeeds,
  sleep,
  stageOf,
  thirst,
  tick,
  tileAt,
  type FarmState,
} from "@/lib/world/farm/farmSim";

const X = -10.5;
const Z = -5.5;
function blank(): FarmState {
  const s = newFarm();
  s.tiles = [];
  s.bag = { "seed:radish": 5, "seed:cabbage": 2, "seed:tomato": 2 };
  return s;
}

test("một ngày = 12 phút chơi (6:00 → 24:00), thời gian chỉ trôi khi tick", () => {
  assert.equal(GAME_MIN_PER_SEC * 12 * 60, 18 * 60);
  const s = blank();
  for (let i = 0; i < 8; i++) tick(s, 5); // 40 s thật = 1 giờ game
  assert.equal(clockText(s.min), "07:00");
  // khung treo lâu (tab ẩn rồi hiện lại) không nhảy cả ngày: mỗi lần tối đa 5 s
  tick(s, 3600);
  assert.ok(s.min - DAY_START <= 60 + 7.5);
});

test("cuốc → gieo → tưới → lớn đủ 5 giai đoạn theo thời gian game → thu vào túi → bán lấy xu", () => {
  const s = blank();
  assert.equal(act(s, "hoe", X, Z, true).ok, true);
  assert.equal(s.stamina, MAX_STAMINA - COST.hoe);
  assert.equal(act(s, "hoe", X, Z, true).ok, false, "ô đã xới thì không cuốc lại");
  s.seed = "radish";
  assert.equal(act(s, "seed", X, Z, true).ok, true);
  assert.equal(s.bag["seed:radish"], 4);
  const t = tileAt(s, X, Z)!;
  assert.equal(stageOf(t.crop!), "1");
  assert.equal(act(s, "can", X, Z, true).ok, true);
  assert.equal(s.can, CAN_MAX - 1);
  const seen = new Set<string>();
  for (let d = 0; d < CROP_DEFS.radish.days; d++) {
    for (let h = 0; h < 24; h++) {
      growTiles(s, 1);
      seen.add(stageOf(t.crop!));
    }
    act(s, "can", X, Z, true);
  }
  assert.deepEqual([...seen].sort(), ["1", "2", "3", "4", "5"]);
  assert.equal(planAction(s, "hand", X, Z, true).kind, "harvest");
  const r = act(s, "hand", X, Z, true);
  assert.equal(r.ok, true);
  assert.equal(r.gained?.item, "radish:1");
  assert.equal(tileAt(s, X, Z)!.crop, null, "củ cải thu xong là hết cây, đất vẫn xới");
  const coins = s.coins;
  assert.equal(sell(s, "radish:1"), CROP_DEFS.radish.sell);
  assert.equal(s.coins, coins + CROP_DEFS.radish.sell);
  assert.equal(s.bag["radish:1"], undefined);
});

test("bỏ mặc: 1 ngày không lớn → đủ 1 ngày khô thì héo → đủ 2 ngày khô thì chết", () => {
  const s = blank();
  act(s, "hoe", X, Z, true);
  act(s, "seed", X, Z, true);
  act(s, "can", X, Z, true);
  const t = tileAt(s, X, Z)!;
  growTiles(s, 24); // đủ ẩm ngày đầu
  const g = t.crop!.g;
  assert.equal(thirst(t), 1, "đất vừa khô: cảnh báo nhẹ");
  growTiles(s, 12);
  assert.equal(t.crop!.g, g, "đất khô thì cây không lớn");
  assert.equal(thirst(t), 2, "khô ≥ 12 giờ: sắp héo");
  const ev = growTiles(s, WILT_AT - 12);
  assert.equal(t.crop!.wilt, true);
  assert.ok(ev.some((e) => e.k === "wilt"));
  assert.equal(stageOf(t.crop!), "wilt");
  growTiles(s, 12);
  assert.equal(thirst(t), 4, "héo lâu: sắp chết");
  const ev2 = growTiles(s, DEAD_AT - WILT_AT - 12);
  assert.equal(t.crop!.dead, true);
  assert.ok(ev2.some((e) => e.k === "die" && e.cause === "dry"));
});

test("hạt chưa từng tưới không héo (công bằng), cây héo tưới ngay thì sống lại nhưng mất 1 bậc chất lượng", () => {
  const s = blank();
  act(s, "hoe", X, Z, true);
  act(s, "seed", X, Z, true);
  growTiles(s, 24 * 5);
  const t = tileAt(s, X, Z)!;
  assert.equal(t.crop!.wilt, false);
  assert.equal(t.crop!.dead, false);
  act(s, "can", X, Z, true);
  growTiles(s, 24 + WILT_AT + 1);
  assert.equal(t.crop!.wilt, true);
  const q = t.crop!.q;
  const r = act(s, "can", X, Z, true);
  assert.equal(r.saved, true);
  assert.equal(t.crop!.wilt, false);
  assert.equal(t.crop!.q, Math.max(0, q - 1));
  assert.equal(s.today.saved, 1);
});

test("cây chết: nhổ bằng tay / cuốc → phân ủ; bón phân ủ lên ô trống → vụ sau chất lượng cao, lớn nhanh hơn", () => {
  const s = blank();
  act(s, "hoe", X, Z, true);
  act(s, "seed", X, Z, true);
  act(s, "can", X, Z, true);
  growTiles(s, 24 + DEAD_AT);
  assert.equal(planAction(s, "hand", X, Z, true).kind, "pull");
  const r = act(s, "hand", X, Z, true);
  assert.equal(r.gained?.item, "compost");
  assert.equal(act(s, "hand", X, Z, true).kind, "fert");
  assert.equal(tileAt(s, X, Z)!.fert, true);
  act(s, "seed", X, Z, true);
  assert.equal(tileAt(s, X, Z)!.crop!.q, 2);
});

test("cà chua ra lứa: thu xong quay lại giai đoạn 4, chín lại sau 2 ngày", () => {
  const s = blank();
  s.seed = "tomato";
  act(s, "hoe", X, Z, true);
  act(s, "seed", X, Z, true);
  const t = tileAt(s, X, Z)!;
  t.crop!.g = growHours("tomato");
  const r = act(s, "hand", X, Z, true);
  assert.equal(r.gained?.n, CROP_DEFS.tomato.yield);
  assert.equal(stageOf(t.crop!), "4");
  t.wet = 1;
  growTiles(s, 24);
  t.wet = 1;
  growTiles(s, 24);
  assert.equal(stageOf(t.crop!), "5");
});

test("sức lực: hết sức thì không cuốc / tưới / gieo được nhưng vẫn thu hoạch; ăn nông sản hồi sức; ngủ hồi đầy", () => {
  const s = blank();
  s.stamina = 2;
  assert.equal(planAction(s, "hoe", X, Z, true).why, "stamina");
  act(s, "hoe", X, Z, true);
  assert.equal(tileAt(s, X, Z), undefined);
  s.tiles.push({ x: X, z: Z, wet: 0, fert: false, crop: { id: "radish", g: growHours("radish"), dry: 0, wilt: false, dead: false, q: 2 } });
  assert.equal(act(s, "hand", X, Z, true).ok, true, "thu hoạch không tốn sức");
  const gain = eat(s, "radish:2");
  assert.ok(gain > CROP_DEFS.radish.eat);
  assert.equal(s.stamina, 2 + gain);
  sleep(s);
  assert.equal(s.stamina, MAX_STAMINA);
});

test("thức quá 2:00 → ngất, sáng sau chỉ còn 60 % sức; ngủ đêm vẫn cho cây lớn nếu đất ẩm", () => {
  const s = blank();
  act(s, "hoe", X, Z, true);
  act(s, "seed", X, Z, true);
  act(s, "can", X, Z, true);
  for (let i = 0; i < 2000 && !mustFaint(s); i++) tick(s, 5);
  assert.equal(s.min, PASS_OUT);
  const g = tileAt(s, X, Z)!.crop!.g;
  const rep = sleep(s, true);
  assert.equal(rep.fainted, true);
  assert.equal(s.day, 1);
  assert.equal(s.min, DAY_START);
  assert.equal(s.stamina, Math.round(MAX_STAMINA * 0.6));
  assert.ok(tileAt(s, X, Z)!.crop!.g >= g, "cây không lùi");
});

test("sang mùa mới: cây trái mùa chết (có báo nguyên nhân), sạp chỉ bán hạt hợp mùa; gieo muộn thì cảnh báo", () => {
  const s = blank();
  s.seed = "tomato";
  act(s, "hoe", X, Z, true);
  act(s, "seed", X, Z, true);
  assert.equal(seasonOf(0), "spring");
  assert.ok(shopSeeds(0).includes("tomato"));
  s.day = SEASON_DAYS * 2 - 1; // ngày cuối mùa Hạ
  const rep = sleep(s);
  assert.equal(rep.newSeason, "autumn");
  assert.equal(rep.seasonDeaths, 1);
  assert.equal(tileAt(s, X, Z)!.crop!.cause, "season");
  assert.equal(shopSeeds(s.day).includes("tomato"), false);
  assert.equal(buy(s, "tomato"), false);
  // gieo bắp cải (5 ngày) khi mùa chỉ còn 2 ngày → cảnh báo đỏ (vẫn cho gieo)
  const s2 = blank();
  s2.day = SEASON_DAYS - 2;
  assert.equal(daysLeft(s2.day), 2);
  s2.seed = "cabbage";
  act(s2, "hoe", X, Z, true);
  assert.equal(act(s2, "seed", X, Z, true).warn, "late-season");
});

test("bình tưới: hết nước thì không tưới được, đứng cạnh nước thì múc đầy", () => {
  const s = blank();
  act(s, "hoe", X, Z, true);
  s.can = 0;
  assert.equal(planAction(s, "can", X, Z, true).why, "empty-can");
  assert.equal(planAction(s, "can", 0, 0, false, true).kind, "refill");
  assert.equal(act(s, "can", 0, 0, false, true).ok, true);
  assert.equal(s.can, CAN_MAX);
  assert.equal(planAction(s, "can", 0, 0, false, true).why, "full-can");
});

test("chợ: giá theo sao, mua hạt trừ xu, không đủ xu thì không mua", () => {
  assert.ok(sellPrice("cabbage:2") > sellPrice("cabbage:1"));
  assert.ok(sellPrice("cabbage:1") > sellPrice("cabbage:0"));
  assert.equal(sellPrice("hack"), 0);
  const s = blank();
  s.coins = 25;
  assert.equal(buy(s, "radish", 2), true);
  assert.equal(s.coins, 5);
  assert.equal(buy(s, "cabbage"), false);
  assert.equal(sell(s, "radish:1", 3), 0, "không có thì không bán được");
});

test("lưu / tải: khứ hồi giữ nguyên, dữ liệu hỏng / lạ bị loại hoặc kẹp", () => {
  const s = newFarm();
  tick(s, 100);
  act(s, "hand", s.tiles[0].x, s.tiles[0].z, true);
  const back = parseSave(serialize(s));
  assert.deepEqual(back, s);
  assert.equal(parseSave("{oops"), null);
  assert.equal(parseSave(JSON.stringify({ v: 2, tiles: [] })), null);
  const bad = parseSave(JSON.stringify({ v: 1, tiles: [{ x: 1, z: 1, wet: 9, crop: { id: "durian" } }, { x: "a" }], coins: -50, stamina: 1e9, bag: { "radish:7": 3, compost: 2.7, gold: 5 } }))!;
  assert.equal(bad.tiles.length, 1);
  assert.equal(bad.tiles[0].wet, 1);
  assert.equal(bad.tiles[0].crop, null);
  assert.equal(bad.coins, 0);
  assert.equal(bad.stamina, MAX_STAMINA);
  assert.deepEqual(bad.bag, { compost: 2 });
});

test("ruộng bỏ hoang ban đầu dạy đủ vòng: có củ chín để thu, cây héo để cứu, cây chết để nhổ", () => {
  const s = newFarm();
  const st = s.tiles.map((t) => (t.crop ? stageOf(t.crop) : "soil"));
  assert.ok(st.includes("5"));
  assert.ok(st.includes("wilt"));
  assert.ok(st.includes("dead"));
  assert.ok(st.includes("soil"));
});
