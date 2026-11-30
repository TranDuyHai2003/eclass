/** Làng Bến Mây · F2 — luật cộng đồng dùng chung client / máy chủ (lib/world/farm/farmNet.ts) + cầu nối vòng chơi (farmVisit.ts).
 * realtime/farmnet.mjs khớp nguồn: tests/world/vaultSync.test.ts (gen-realtime --check mọi đích). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEAD, FN, WILT, applyHelp, gardenStats, newTrade, take, tradeAct, tradeView, validGarden, validItem, validLetter, validOffer } from "@/lib/world/farm/farmNet";
import { applyHelpWater, gardenView, packGarden } from "@/lib/world/farm/farmVisit";
import { growHours, newFarm, tileAt } from "@/lib/world/farm/farmSim";

test("món hợp lệ: chỉ đồ trong game", () => {
  for (const k of ["radish:0", "tomato:2", "seed:cabbage", "compost"]) assert.equal(validItem(k), true, k);
  for (const k of ["radish:3", "gold", "seed:", "seed:gold", "__proto__", 5, null, "x".repeat(40)]) assert.equal(validItem(k), false, String(k));
});

test("gói vườn: đóng gói vườn thật → kiểm → dựng lại ô để vẽ", () => {
  const s = newFarm();
  const g = packGarden(s);
  const ok = validGarden(JSON.parse(JSON.stringify(g)));
  assert.ok(ok);
  assert.equal(ok!.t.length, s.tiles.length);
  assert.ok(JSON.stringify(g).length < FN.GARDEN_BYTES);
  const view = gardenView(ok!);
  for (const t of s.tiles) {
    const v = view.find((x) => x.x === t.x && x.z === t.z)!;
    assert.ok(v, `thiếu ô ${t.x},${t.z}`);
    if (!t.crop) assert.equal(v.crop, null);
    else if (t.crop.dead) assert.equal(v.state, "dead");
    else if (t.crop.wilt) assert.equal(v.state, "wilt");
    else assert.equal(v.state, t.crop.g >= growHours(t.crop.id) ? "5" : v.state);
  }
  // sai schema
  assert.equal(validGarden(null), null);
  assert.equal(validGarden({ ...g, t: [[0, 0, 0, 1, 0, 0, 0]] }), null, "có cây mà giai đoạn 0");
  assert.equal(validGarden({ ...g, t: [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]] }), null, "trùng ô");
  assert.equal(validGarden({ ...g, t: Array.from({ length: 200 }, (_, i) => [i, 0, 0, 0, 0, 0, 0]) }), null, "quá nhiều ô");
  assert.equal(validGarden({ ...g, t: [[0.5, 0, 0, 0, 0, 0, 0]] }), null, "số lẻ");
  assert.equal(validGarden({ ...g, day: -1 }), null);
});

test("tưới hộ: chỉ ô cây sống đang khô, mỗi ô 1 lần, hạn mức ngày; cứu cây héo (−1 sao)", () => {
  const g = validGarden({
    day: 1,
    min: 400,
    season: 0,
    t: [
      [0, 0, 0, 1, 3, 1, 0],
      [2, 0, 90, 1, 3, 1, 0],
      [4, 0, 0, 1, 3, 1, DEAD],
      [6, 0, 0, 2, 2, 2, WILT],
      [8, 0, 0, 0, 0, 0, 0],
    ],
  })!;
  const log: string[] = [];
  assert.deepEqual(applyHelp(g, 0, 0, log), { ok: true });
  assert.equal(g.t[0][2], 100);
  assert.equal(applyHelp(g, 0, 0, log).why, "again");
  assert.equal(applyHelp(g, 2, 0, log).why, "tile", "đất đang ẩm");
  assert.equal(applyHelp(g, 4, 0, log).why, "tile", "cây chết");
  assert.equal(applyHelp(g, 8, 0, log).why, "tile", "ô trống");
  assert.equal(applyHelp(g, 6, 0, log).ok, true);
  assert.equal(g.t[3][6] & WILT, 0);
  assert.equal(g.t[3][5], 1);
  assert.deepEqual(gardenStats(g), { crops: 3, ripe: 0, thirsty: 0 });
  const full = Array.from({ length: FN.HELP_DAY }, (_, i) => `x${i}`);
  assert.equal(applyHelp(g, 0, 0, full).why, "limit");
});

test("chủ áp lượt tưới hộ vào vườn thật đúng luật farmSim (không tốn bình / sức)", () => {
  const s = newFarm();
  const wilted = s.tiles.find((t) => t.crop?.wilt && !t.crop.dead)!;
  const can = s.can;
  const st = s.stamina;
  const r = applyHelpWater(s, wilted.x, wilted.z);
  assert.deepEqual(r, { ok: true, saved: true });
  const t = tileAt(s, wilted.x, wilted.z)!;
  assert.equal(t.wet, 1);
  assert.equal(t.crop!.wilt, false);
  assert.equal(t.crop!.q, 0);
  assert.equal(s.can, can);
  assert.equal(s.stamina, st);
  const dead = s.tiles.find((x) => x.crop?.dead)!;
  assert.equal(applyHelpWater(s, dead.x, dead.z).ok, false);
});

test("thư lá: câu mẫu trong danh sách, chữ cắt ngắn + bỏ ký tự điều khiển, quà ≤ 5 món trong game", () => {
  assert.deepEqual(validLetter({ p: 2 }), { p: 2, x: "", g: null });
  assert.deepEqual(validLetter({ p: 0, x: " hi\u0007\nthere ", g: { k: "tomato:1", n: 3 } }), { p: 0, x: "hi  there", g: { k: "tomato:1", n: 3 } });
  assert.equal(validLetter({ p: FN.PHRASES }), null);
  assert.equal(validLetter({ p: 1, g: { k: "tomato:1", n: 6 } }), null);
  assert.equal(validLetter({ p: 1, g: { k: "coins", n: 1 } }), null);
  assert.equal(validLetter({ p: 1, x: "a".repeat(500) })!.x.length, FN.MAIL_TEXT);
});

test("đổi 1–1: sửa đồ mất khoá, hai bên khoá → xem lại → hai bên đồng ý → xong; huỷ lúc nào cũng được", () => {
  const t = newTrade("t1", "A", "B", 0);
  assert.equal(tradeAct(t, "A", { op: "lock" }, 1).why, "empty");
  assert.equal(tradeAct(t, "C", { op: "set", items: {} }, 1).why, "who");
  assert.equal(tradeAct(t, "A", { op: "set", items: { "radish:1": 2 } }, 1).ok, true);
  assert.equal(tradeAct(t, "A", { op: "set", items: { "radish:1": 99 } }, 1).why, "bad");
  assert.equal(tradeAct(t, "A", { op: "set", items: { a: 1, b: 1, c: 1, d: 1, e: 1 } }, 1).why, "bad");
  tradeAct(t, "A", { op: "lock" }, 2);
  tradeAct(t, "B", { op: "set", items: { compost: 1 } }, 3);
  assert.equal(t.a.lock, false, "bên kia đổi đồ → mình mất khoá");
  assert.equal(tradeAct(t, "A", { op: "ok" }, 4).why, "stage");
  tradeAct(t, "A", { op: "lock" }, 5);
  tradeAct(t, "B", { op: "lock" }, 5);
  assert.equal(t.stage, "review");
  assert.equal(tradeAct(t, "B", { op: "set", items: {} }, 6).why, "stage", "đang xem lại thì không sửa được");
  tradeAct(t, "A", { op: "ok" }, 7);
  assert.equal(t.stage, "review");
  tradeAct(t, "B", { op: "ok" }, 8);
  assert.equal(t.stage, "done");
  assert.equal(tradeAct(t, "A", { op: "cancel" }, 9).why, "closed");
  const v = tradeView(t, "B");
  assert.deepEqual([v.me.items, v.them.items], [{ compost: 1 }, { "radish:1": 2 }]);
  const t2 = newTrade("t2", "A", "B", 0);
  tradeAct(t2, "B", { op: "cancel" }, 1);
  assert.equal(t2.stage, "cancel");
  assert.equal(validOffer([1]), null);
  assert.deepEqual(validOffer({}), {});
});

test("xô token: giới hạn tần suất", () => {
  const b = { tokens: 2, at: 0 };
  assert.equal(take(b, 0, 1, 2), true);
  assert.equal(take(b, 0, 1, 2), true);
  assert.equal(take(b, 0, 1, 2), false);
  assert.equal(take(b, 1000, 1, 2), true);
});
