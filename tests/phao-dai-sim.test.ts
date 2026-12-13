/**
 * Engine + cân bằng "Pháo Đài Pha Lê" (docs/ai-reviews/phao-dai/PLAN.md mục 2).
 * Cân bằng dùng bot (lib/phao-dai/bot.ts): câu hỏi phải thật sự quyết định thắng thua ở Vừa / Khó.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ECONOMY, ENEMIES, TOWERS, WAVES, DIFFICULTIES } from "@/lib/phao-dai/config";
import { VALLEY, distanceToPath, pathTable, pointAt } from "@/lib/phao-dai/map";
import { applyAnswer, build, createGame, drainEvents, sell, sellValue, startWave, step, upgrade, raiseShield, type Game } from "@/lib/phao-dai/sim";
import { playBot } from "@/lib/phao-dai/bot";

/** Chạy hết đợt hiện tại */
function runWave(g: Game, maxSec = 600) {
  for (let i = 0; i < maxSec * 30 && g.phase === "wave"; i++) step(g);
}

describe("Bản đồ", () => {
  test("bệ không nằm trên đường (≥ 1,3 ô), không chồng nhau; đường bắt đầu ngoài mép trái, kết thúc cạnh Pha Lê", () => {
    for (const p of VALLEY.pads) assert.ok(distanceToPath(VALLEY.path, p) >= 1.3, `bệ ${JSON.stringify(p)} sát đường`);
    VALLEY.pads.forEach((a, i) => VALLEY.pads.forEach((b, j) => i < j && assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2)));
    assert.ok(VALLEY.path[0].x <= -VALLEY.width / 2 + 1);
    const end = VALLEY.path[VALLEY.path.length - 1];
    assert.ok(Math.hypot(end.x - VALLEY.core.x, end.z - VALLEY.core.z) < 1.5);
  });
  test("tra vị trí theo quãng đường: đầu, giữa đoạn, quá cuối", () => {
    const t = pathTable(VALLEY.path);
    assert.deepEqual([pointAt(t, 0).x, pointAt(t, 0).z], [-11, -4]);
    assert.deepEqual([pointAt(t, 3).x, pointAt(t, 3).z], [-8, -4]);
    const end = pointAt(t, t.length + 50);
    assert.deepEqual([end.x, end.z], [8.6, 2]);
  });
});

describe("Hành động", () => {
  test("xây tốn vàng; bệ đã có tháp / thiếu vàng → từ chối", () => {
    const g = createGame("normal");
    assert.ok(build(g, 0, "cannon").ok);
    assert.equal(g.gold, ECONOMY.startGold - TOWERS.cannon.levels[0].gold);
    assert.equal(build(g, 0, "frost").ok, false);
    g.gold = 10;
    assert.equal(build(g, 1, "cannon").ok, false);
  });
  test("nâng cấp cần Pha Lê (chỉ có từ câu đúng) + vàng; tối đa cấp 3; bán hoàn 60 % vàng đã bỏ", () => {
    const g = createGame("normal");
    build(g, 0, "tesla");
    const id = g.towers[0].id;
    g.gold = 1000;
    const r = upgrade(g, id);
    assert.equal(r.ok, false);
    assert.match(!r.ok ? r.error : "", /Pha Lê/);
    applyAnswer(g, true);
    assert.equal(g.crystals, 1);
    assert.ok(upgrade(g, id).ok);
    applyAnswer(g, true);
    applyAnswer(g, true); // câu thứ 3 liền: +1 thưởng
    assert.equal(g.crystals, 3);
    assert.ok(upgrade(g, id).ok);
    assert.equal(g.towers[0].level, 2);
    assert.equal(upgrade(g, id).ok, false);
    const invested = TOWERS.tesla.levels.reduce((s, l) => s + l.gold, 0);
    assert.equal(sellValue(g.towers[0]), Math.floor(invested * 0.6));
    const before = g.gold;
    assert.ok(sell(g, id).ok);
    assert.equal(g.gold, before + Math.floor(invested * 0.6));
    assert.equal(g.towers.length, 0);
  });
  test("câu sai: không Pha Lê, mất chuỗi đúng liền", () => {
    const g = createGame("easy");
    applyAnswer(g, true);
    applyAnswer(g, true);
    applyAnswer(g, false);
    applyAnswer(g, true);
    assert.equal(g.crystals, 3);
    assert.deepEqual([g.stats.correct, g.stats.wrong], [3, 1]);
  });
  test("Khiên Pha Lê: +3 mạng, không vượt mạng gốc, mỗi đợt một lần", () => {
    const g = createGame("normal");
    g.crystals = 10;
    assert.equal(raiseShield(g).ok, false); // còn đủ mạng
    g.lives = 5;
    assert.ok(raiseShield(g).ok);
    assert.equal(g.lives, 8);
    assert.equal(raiseShield(g).ok, false);
    startWave(g);
    assert.ok(raiseShield(g).ok);
    assert.equal(g.crystals, 10 - 2 * ECONOMY.shieldCost);
  });
});

describe("Mô phỏng", () => {
  test("không tháp: quái lọt hết, mất đúng số mạng; qua đợt được thưởng vàng", () => {
    const g = createGame("easy");
    startWave(g);
    runWave(g);
    const n = WAVES[0].reduce((s, gr) => s + gr.count, 0);
    assert.equal(g.stats.leaked, n);
    assert.equal(g.lives, DIFFICULTIES.easy.lives - n * ENEMIES.wolf.leak);
    assert.equal(g.phase, "build");
    assert.equal(g.gold, ECONOMY.startGold + ECONOMY.waveBonusBase);
    const ev = drainEvents(g);
    assert.ok(ev.some((e) => e.type === "waveStart") && ev.some((e) => e.type === "waveClear"));
  });
  test("Pháo không bắn quái bay; Sét bắn được", () => {
    const fly = (kind: "cannon" | "tesla") => {
      const g = createGame("easy");
      build(g, 0, kind);
      startWave(g);
      g.spawnQueue = Array.from({ length: 6 }, (_, i) => ({ at: i, kind: "bat" as const }));
      for (let i = 0; i < 30 * 25; i++) step(g);
      return g.stats.kills;
    };
    assert.equal(fly("cannon"), 0);
    assert.ok(fly("tesla") > 0);
  });
  test("Băng làm chậm: sói đi qua tháp băng tới đích chậm hơn", () => {
    const time = (withFrost: boolean) => {
      const g = createGame("easy");
      if (withFrost) build(g, 2, "frost");
      g.towers.forEach((t) => (t.level = 0));
      startWave(g);
      g.spawnQueue = [{ at: 0, kind: "golem" }]; // golem trâu, không chết vì băng
      let t = 0;
      while (g.phase === "wave" && t < 120) {
        step(g);
        t += 1 / 30;
      }
      return t;
    };
    assert.ok(time(true) > time(false) + 1);
  });
  test("giáp Golem: phát yếu vẫn trừ tối thiểu 1", () => {
    const g = createGame("easy");
    startWave(g);
    g.spawnQueue = [{ at: 0, kind: "boss" }];
    step(g);
    const boss = g.enemies[0];
    const hp = boss.hp;
    build(g, 0, "frost"); // 5 sát thương < giáp 6
    for (let i = 0; i < 30 * 40 && boss.hp === hp; i++) step(g);
    assert.equal(hp - boss.hp, 1);
  });
  test("hết mạng → thua, có sự kiện lost; xác định (cùng thao tác ⇒ cùng kết quả)", () => {
    const run = () => {
      const g = createGame("hard");
      for (let w = 0; w < WAVES.length && g.phase === "build"; w++) {
        startWave(g);
        runWave(g);
      }
      return g;
    };
    const a = run();
    assert.equal(a.phase, "lost");
    assert.ok(drainEvents(a).some((e) => e.type === "lost"));
    const b = run();
    assert.deepEqual([a.wave, a.t, a.stats], [b.wave, b.t, b.stats]);
  });
});

describe("Cân bằng (bot chơi thường, 3 seed)", () => {
  const all = (o: Parameters<typeof playBot>[0]) => [1, 2, 3].map((seed) => playBot({ ...o, seed }));
  test("Dễ: thắng được dù không trả lời câu nào", () => {
    for (const r of all({ difficulty: "easy", correctRate: 0, questionsPerWave: 0 })) assert.ok(r.won, JSON.stringify(r));
  });
  test("Vừa: KHÔNG có Pha Lê thì thua; đúng ~50–70 % (3 câu / đợt) thì thắng", () => {
    for (const r of all({ difficulty: "normal", correctRate: 0, questionsPerWave: 0 })) assert.ok(!r.won && r.wave >= 6, `thua quá sớm / thắng: ${JSON.stringify(r)}`);
    for (const r of all({ difficulty: "normal", correctRate: 0.7, questionsPerWave: 3 })) assert.ok(r.won, JSON.stringify(r));
    for (const r of all({ difficulty: "normal", correctRate: 0.5, questionsPerWave: 3 })) assert.ok(r.won, JSON.stringify(r));
  });
  test("Khó: đúng một nửa thì thua; đúng ≥ 70 % thì thắng", () => {
    for (const r of all({ difficulty: "hard", correctRate: 0.5, questionsPerWave: 3 })) assert.ok(!r.won, JSON.stringify(r));
    for (const r of all({ difficulty: "hard", correctRate: 0.7, questionsPerWave: 3 })) assert.ok(r.won, JSON.stringify(r));
    for (const r of all({ difficulty: "hard", correctRate: 1, questionsPerWave: 5 })) assert.ok(r.won, JSON.stringify(r));
  });
});
