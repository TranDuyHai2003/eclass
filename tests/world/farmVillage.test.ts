/** Làng Bến Mây · F1.5 — người làng (lib/world/farm/farmNpc.ts) + tình bạn / Bảng Việc Làng (lib/world/farm/farmVillage.ts) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { NODES, NPCS, NPC_IDS, giftPoints, giftTaste, hearts, npcPose, route, routeLength, schedOf } from "@/lib/world/farm/farmNpc";
import { MAX_TAKEN, activeQuests, completeQuest, countAct, ensureDay, giveGift, newVillage, parseVillage, questProgress, questsFor, rollBoard, takeQuest, talkTo } from "@/lib/world/farm/farmVillage";
import { LINES } from "@/lib/world/farm/farmLines";
import { GAME_MIN_PER_SEC, newFarm } from "@/lib/world/farm/farmSim";
import { farmBlocked } from "@/lib/world/farm/farmLayout";

test("mạng lối mòn: mọi điểm đi được, đường ngắn nhất nối liền, không xuyên vật chặn", () => {
  for (const [k, [x, z]] of Object.entries(NODES)) assert.equal(farmBlocked(x, z), false, `điểm ${k} bị chặn`);
  const ids = Object.keys(NODES) as (keyof typeof NODES)[];
  for (const a of ids)
    for (const b of ids) {
      const r = route(a, b);
      assert.equal(r[0], a);
      assert.equal(r[r.length - 1], b);
      // lấy mẫu dọc đường: không đi qua tường / nhà / ao (trừ đúng bậc đá)
      for (let i = 1; i < r.length; i++) {
        const [x0, z0] = NODES[r[i - 1]];
        const [x1, z1] = NODES[r[i]];
        const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25);
        for (let k = 0; k <= n; k++) assert.equal(farmBlocked(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n), false, `${r[i - 1]}→${r[i]} bị chặn ở mẫu ${k}`);
      }
    }
});

test("lịch NPC: đứng đúng điểm hẹn, đi dần trên đường, khuất khi về nhà; tất định", () => {
  for (const id of NPC_IDS) {
    const S = schedOf(id, 0);
    for (let i = 0; i < S.length; i++) {
      assert.ok(i === 0 || S[i].at > S[i - 1].at, `${id}: lịch phải tăng dần`);
      // đi kịp tới nơi trước mục kế (không "dịch chuyển")
      if (i > 0 && i < S.length) {
        const walk = (routeLength(route(S[i - 1].to, S[i].to)) / NPCS[id].speed) * GAME_MIN_PER_SEC;
        const next = S[i + 1]?.at ?? 26 * 60;
        assert.ok(S[i].at + walk < next, `${id}: chặng ${i} không kịp tới nơi`);
      }
    }
    const last = S[S.length - 1];
    assert.equal(last.away, true, `${id}: cuối ngày về nhà`);
    assert.equal(npcPose(id, 0, 25 * 60).visible, false);
  }
  // Cô Lam đứng sạp lúc 10:00, quay mặt ra phía khách (+z)
  const p = npcPose("lam", 0, 600);
  assert.deepEqual([p.x, p.z, p.moving, p.visible], [NODES.lamStall[0], NODES.lamStall[1], false, true]);
  // ngay sau 7:00 đang đi từ bến lên sạp
  const w = npcPose("lam", 0, 7 * 60 + 6);
  assert.equal(w.moving, true);
  assert.deepEqual(npcPose("lam", 0, 7 * 60 + 6), w);
  // ngày 7 dùng lịch phiên chợ
  assert.notDeepEqual(schedOf("lam", 6), schedOf("lam", 0));
});

test("quà: thích nhất / thích / ghét theo LORE; sao cao được thêm điểm", () => {
  assert.equal(giftTaste("lam", "tomato:1"), "love");
  assert.equal(giftTaste("gao", "cabbage:2"), "dislike");
  assert.equal(giftTaste("gio", "compost"), "love");
  assert.equal(giftTaste("thoc", "seed:radish"), "dislike");
  assert.ok(giftPoints("lam", "tomato:2") > giftPoints("lam", "tomato:0"));
  assert.ok(giftPoints("gao", "cabbage:1") < 0);
  assert.equal(hearts(399), 1);
  assert.equal(hearts(5000), 5);
});

test("tình bạn: nói chuyện +15 một lần / ngày, quà một lần / ngày, lên tim", () => {
  const v = newVillage();
  const s = newFarm();
  s.bag["tomato:2"] = 5;
  const t1 = talkTo(v, "lam", 0);
  assert.deepEqual([t1.gain, t1.first, t1.met], [15, true, false]);
  assert.equal(talkTo(v, "lam", 0).gain, 0);
  assert.equal(talkTo(v, "lam", 1).gain, 15);
  const g = giveGift(v, s, "lam", "tomato:2", 1);
  assert.equal(g.ok, true);
  assert.equal(g.taste, "love");
  assert.equal(s.bag["tomato:2"], 4);
  assert.equal(giveGift(v, s, "lam", "tomato:2", 1).why, "already");
  assert.equal(giveGift(v, s, "lam", "cabbage:1", 2).why, "none");
  v.fr.lam.p = 190;
  const up = giveGift(v, s, "lam", "tomato:2", 3);
  assert.equal(up.heartUp, true);
});

test("Bảng Việc Làng: 3 việc / ngày tất định, hợp mùa, nhận tối đa 2, bộ đếm tính từ lúc nhận", () => {
  const a = rollBoard(5, "spring");
  assert.deepEqual(a, rollBoard(5, "spring"));
  assert.equal(a.length, 3);
  assert.equal(a[0].kind, "deliver");
  assert.equal(new Set(a.map((q) => q.npc)).size, 3);
  for (let d = 0; d < 60; d++) for (const q of rollBoard(d, "summer")) if (q.kind === "deliver") assert.equal(q.crop, "tomato", "mùa hè chỉ nhờ cà chua");
  const v = newVillage();
  const s = newFarm();
  ensureDay(v, 0, "spring");
  countAct(v, "water", 5);
  const water = { id: "0-9", kind: "water" as const, npc: "thoc" as const, n: 3, reward: { coins: 30 } };
  v.board.q.push(water);
  assert.equal(takeQuest(v, water.id).ok, true);
  assert.equal(questProgress(v, s, water).have, 0, "việc làm trước khi nhận không tính");
  countAct(v, "water", 3);
  assert.equal(questProgress(v, s, water).ready, true);
  const coins = s.coins;
  assert.equal(completeQuest(v, s, water.id, "lam").ok, false, "báo nhầm người");
  const done = completeQuest(v, s, water.id, "thoc");
  assert.equal(done.ok, true);
  assert.equal(s.coins, coins + 30);
  assert.equal(v.fr.thoc.p, 40);
  assert.equal(completeQuest(v, s, water.id, "thoc").ok, false, "không nhận thưởng hai lần");
  // tối đa 2 việc đang làm
  const ids = v.board.q.filter((q) => q.id !== water.id).map((q) => q.id);
  assert.equal(takeQuest(v, ids[0]).ok, true);
  assert.equal(takeQuest(v, ids[1]).ok, true);
  assert.equal(activeQuests(v).length, MAX_TAKEN);
  assert.equal(takeQuest(v, ids[2]).why, "full");
  // sang ngày: việc đang dở hết hạn
  assert.equal(ensureDay(v, 1, "spring"), 2);
  assert.equal(v.board.taken.length, 0);
});

test("giao hàng: lấy món đạt chuẩn sao thấp trước, đúng người nhờ; việc gặp người hoàn thành khi nói với người đó", () => {
  const v = newVillage();
  const s = newFarm();
  ensureDay(v, 0, "spring");
  v.board.q = [
    { id: "0-0", kind: "deliver", npc: "lam", crop: "radish", q: 1, n: 3, reward: { coins: 100, seed: "cabbage", seeds: 2 } },
    { id: "0-1", kind: "talk", npc: "gao", to: "gio", n: 1, reward: { coins: 15 } },
  ];
  s.bag = { "radish:0": 5, "radish:1": 2, "radish:2": 4 };
  takeQuest(v, "0-0");
  takeQuest(v, "0-1");
  assert.deepEqual(questProgress(v, s, v.board.q[0]), { have: 3, need: 3, ready: true });
  assert.deepEqual(questsFor(v, s, "lam").map((x) => x.q.id), ["0-0"]);
  assert.deepEqual(questsFor(v, s, "gio").map((x) => x.q.id), ["0-1"]);
  const r = completeQuest(v, s, "0-0", "lam");
  assert.equal(r.ok, true);
  assert.deepEqual(s.bag, { "radish:0": 5, "radish:2": 3, "seed:cabbage": 2 });
  assert.equal(completeQuest(v, s, "0-1", "gao").ok, false);
  assert.equal(completeQuest(v, s, "0-1", "gio").ok, true);
  assert.equal(v.fr.gao.p, 40, "điểm cho người nhờ");
});

test("lưu / tải làng: kẹp số, bỏ dữ liệu lạ", () => {
  const v = newVillage();
  ensureDay(v, 2, "spring");
  talkTo(v, "tung", 2);
  takeQuest(v, v.board.q[0].id);
  const back = parseVillage(JSON.stringify(v));
  assert.deepEqual(back, v);
  assert.equal(parseVillage("{bad"), null);
  assert.equal(parseVillage(JSON.stringify({ v: 2 })), null);
  const hack = parseVillage(JSON.stringify({ v: 1, fr: { lam: { p: 1e9 } }, board: { q: [{ id: "x", kind: "nuke", npc: "lam" }], taken: ["x"] }, met: ["lam", "boss"] }));
  assert.ok(hack);
  assert.equal(hack!.fr.lam.p, 1000);
  assert.equal(hack!.board.q.length, 0);
  assert.deepEqual(hack!.board.taken, []);
  assert.deepEqual(hack!.met, ["lam"]);
});

test("lời thoại: đủ vai, đủ tầng, hai ngôn ngữ, không trống", () => {
  for (const id of NPC_IDS) {
    const L = LINES[id];
    const all = [L.intro, L.giftAgain, L.thanks, L.bye, ...Object.values(L.gift), ...L.greet.morning, ...L.greet.day, ...L.greet.evening, ...L.talk.flat(), ...L.topics.flatMap((t) => [t.ask, ...t.replies.flatMap((r) => [r.you, r.react])])];
    for (const line of all) {
      assert.ok(line.vi.trim().length > 0 && line.en.trim().length > 0, `${id}: câu trống`);
      assert.ok(line.vi.length <= 220, `${id}: câu quá dài cho hộp thoại: ${line.vi}`);
    }
    for (const tier of L.talk) assert.ok(tier.length >= 1);
  }
});
