/**
 * Engine + cân bằng "Pháo Đài Pha Lê" (docs/ai-reviews/phao-dai/PLAN.md mục 2).
 * Cân bằng dùng bot (lib/phao-dai/bot.ts): câu hỏi phải thật sự quyết định thắng thua ở Vừa / Khó.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ECONOMY, ENEMIES, SKILLS, TOWER_KINDS, TOWERS, WAVES, DIFFICULTIES } from "@/lib/phao-dai/config";
import { MAPS, VALLEY, distanceToRoad, pathTable, pointAt } from "@/lib/phao-dai/map";
import { applyAnswer, build, castFreeze, castMeteor, createGame, drainEvents, sell, sellValue, skillWait, startWave, step, upgrade, raiseShield, type Game } from "@/lib/phao-dai/sim";
import { playBot } from "@/lib/phao-dai/bot";
import { createRng } from "@/lib/world/rng";

/** Chạy hết đợt hiện tại */
function runWave(g: Game, maxSec = 600) {
  for (let i = 0; i < maxSec * 30 && g.phase === "wave"; i++) step(g);
}

describe("Bản đồ", () => {
  for (const map of MAPS)
    test(`${map.name}: bệ cách đường 1,3–2,6 ô (trong tầm tháp), không chồng nhau, không rơi xuống sông; đường từ mép trái tới cạnh Pha Lê`, () => {
      assert.ok(map.pads.length >= 8);
      for (const p of map.pads) {
        const d = distanceToRoad(map, p);
        assert.ok(d >= 1.3, `bệ ${JSON.stringify(p)} sát đường (${d})`);
        assert.ok(d <= 2.6, `bệ ${JSON.stringify(p)} xa đường quá, tháp tầm 3 với không tới (${d})`);
        assert.ok(Math.abs(p.x) <= map.width / 2 - 0.9 && Math.abs(p.z) <= map.depth / 2 - 0.9, `bệ ra ngoài nền ${JSON.stringify(p)}`);
        if (map.theme.river) assert.ok(Math.abs(p.x - map.theme.river.x) >= map.theme.river.width / 2 + 0.85, `bệ ${JSON.stringify(p)} nằm trên sông`);
        assert.ok(Math.hypot(p.x - map.core.x, p.z - map.core.z) > 2.3, `bệ ${JSON.stringify(p)} đè lâu đài`);
      }
      map.pads.forEach((a, i) => map.pads.forEach((b, j) => i < j && assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2, `bệ ${i}, ${j} chồng nhau`)));
      for (const road of map.paths) {
        assert.ok(road[0].x <= -map.width / 2 + 1);
        const end = road[road.length - 1];
        assert.ok(Math.hypot(end.x - map.core.x, end.z - map.core.z) < 1.5);
        for (let i = 1; i < road.length; i++) assert.ok(Math.hypot(road[i].x - road[i - 1].x, road[i].z - road[i - 1].z) < 0.75, "đường gãy khúc");
      }
      assert.equal(new Set(MAPS.map((m) => m.id)).size, MAPS.length);
    });
  test("tra vị trí theo quãng đường: đầu, giữa đoạn, quá cuối", () => {
    const t = pathTable([{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 4 }]);
    const at = (d: number) => [pointAt(t, d).x, pointAt(t, d).z];
    assert.deepEqual(at(0), [0, 0]);
    assert.deepEqual(at(3), [3, 0]);
    assert.deepEqual(at(5), [3, 2]);
    assert.deepEqual(at(99), [3, 4]);
    assert.ok(Math.abs(pointAt(t, 5).angle) < 1e-9, "đi theo +z thì góc = 0");
  });
  test("mỗi bản đồ một kiểu đường riêng; Cầu Dung Nham có hai ngả, quái chia đều", () => {
    const len = MAPS.map((m) => pathTable(m.paths[0]).length);
    assert.equal(new Set(len.map((l) => Math.round(l))).size, MAPS.length);
    const lava = createGame("normal", MAPS.find((m) => m.id === "lava")!);
    assert.equal(lava.lanes.length, 2);
    startWave(lava);
    const n = [0, 1].map((k) => lava.spawnQueue.filter((q) => q.lane === k).length);
    assert.ok(Math.abs(n[0] - n[1]) <= 1 && n[0] > 0, n.join("/"));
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
  test("nâng cấp cần Pha Lê (chỉ có từ câu đúng) + vàng; hết cấp 3 thì phải chọn hướng; bán hoàn 60 % vàng đã bỏ", () => {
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

describe("Kỹ năng (GĐ 2)", () => {
  /** Đợt 1 đang chạy, có sẵn Pha Lê */
  const live = (crystals = 10) => {
    const g = createGame("normal");
    g.crystals = crystals;
    startWave(g);
    return g;
  };

  test("chỉ dùng khi đợt đang chạy; thiếu Pha Lê → báo; dùng xong thì hồi chiêu", () => {
    const g = createGame("normal");
    g.crystals = 10;
    assert.match((castFreeze(g) as { error: string }).error, /đợt quái đang diễn ra/);
    startWave(g);
    g.crystals = 1;
    assert.match((castFreeze(g) as { error: string }).error, /Pha Lê/);
    g.crystals = 10;
    assert.ok(castFreeze(g).ok);
    assert.equal(g.crystals, 10 - SKILLS.freeze.cost);
    assert.equal(skillWait(g, "freeze"), SKILLS.freeze.cooldown);
    assert.match((castFreeze(g) as { error: string }).error, /hồi chiêu/);
    for (let i = 0; i < 30 * SKILLS.freeze.cooldown + 5 && g.phase === "wave"; i++) step(g);
    if (g.phase === "wave") assert.ok(castFreeze(g).ok, "hết hồi chiêu mà vẫn không dùng được");
  });

  test("Đóng Băng: quái đứng im đúng 3 giây (trùm 1,5 giây) rồi đi tiếp", () => {
    const g = live();
    g.spawnQueue = [
      { at: 0, kind: "wolf", lane: 0 },
      { at: 0, kind: "lavaGolem", lane: 0 },
    ];
    for (let i = 0; i < 30; i++) step(g);
    const [wolf, boss] = g.enemies;
    assert.ok(castFreeze(g).ok);
    const w0 = wolf.dist;
    const b0 = boss.dist;
    for (let i = 0; i < 30 * 1.4; i++) step(g);
    assert.equal(wolf.dist, w0);
    assert.equal(boss.dist, b0);
    for (let i = 0; i < 30 * 1; i++) step(g);
    assert.equal(wolf.dist, w0, "sói còn phải đứng im");
    assert.ok(boss.dist > b0, "trùm chỉ bị đóng băng 1,5 giây");
    for (let i = 0; i < 30 * 1; i++) step(g);
    assert.ok(wolf.dist > w0, "sói phải đi tiếp sau 3 giây");
    assert.ok(drainEvents(g).some((e) => e.type === "freeze"));
  });

  test("Mưa Thiên Thạch: 3 viên rơi lần lượt, trúng cả quái bay, xuyên nửa giáp; ngoài vùng nổ không sao", () => {
    const g = live();
    // trùm (máu nhiều): không chết giữa chừng, cả 3 viên đều tính
    g.spawnQueue = [
      { at: 0, kind: "lavaGolem", lane: 0 },
      { at: 0, kind: "bat", lane: 0 },
    ];
    step(g);
    const [golem, bat] = g.enemies;
    castFreeze(g); // đứng im để cả 3 viên trúng
    g.crystals = 10;
    const hp = golem.hp;
    assert.ok(castMeteor(g, golem.x, golem.z).ok);
    const cast = drainEvents(g).find((e) => e.type === "meteorCast");
    assert.ok(cast && cast.type === "meteorCast" && cast.impacts.length === SKILLS.meteor.count);
    assert.ok(cast.impacts.every((p, i) => i === 0 || p.at > cast.impacts[i - 1].at), "các viên phải rơi lần lượt");
    for (let i = 0; i < 30 * 1.5; i++) step(g);
    const booms = drainEvents(g).filter((e) => e.type === "meteor").length;
    assert.equal(booms, SKILLS.meteor.count);
    const per = Math.round(SKILLS.meteor.damage - ENEMIES.lavaGolem.armor * (1 - SKILLS.meteor.pierce));
    // viên giữa chắc chắn trúng; 2 viên lệch 0,7 ô vẫn trong bán kính 1,6
    assert.equal(hp - Math.max(0, golem.hp), per * SKILLS.meteor.count);
    assert.ok(bat.hp < bat.maxHp || bat.hp <= 0, "dơi đứng cạnh phải trúng thiên thạch");
  });

  test("Mưa Thiên Thạch ở xa: không ai mất máu; chọn ngoài bản đồ thì kéo về mép", () => {
    const g = live();
    g.spawnQueue = [{ at: 0, kind: "golem", lane: 0 }];
    step(g);
    const golem = g.enemies[0];
    assert.ok(castMeteor(g, 50, 50).ok);
    const cast = drainEvents(g).find((e) => e.type === "meteorCast");
    assert.ok(cast && cast.type === "meteorCast" && Math.abs(cast.impacts[0].x) <= g.map.width / 2 && Math.abs(cast.impacts[0].z) <= g.map.depth / 2);
    const hp = golem.hp;
    for (let i = 0; i < 30 * 1.5; i++) step(g);
    assert.equal(golem.hp, hp);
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
      g.spawnQueue = Array.from({ length: 6 }, (_, i) => ({ at: i, kind: "bat" as const, lane: 0 }));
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
      g.spawnQueue = [{ at: 0, kind: "golem", lane: 0 }]; // golem trâu, không chết vì băng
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
    g.spawnQueue = [{ at: 0, kind: "lavaGolem", lane: 0 }];
    step(g);
    const boss = g.enemies[0];
    const hp = boss.hp;
    build(g, 2, "frost"); // 5 sát thương < giáp 6
    for (let i = 0; i < 30 * 40 && boss.hp === hp; i++) step(g);
    assert.equal(hp - boss.hp, 1);
  });
  test("Nỏ bắn trúng quái bay; mũi tên đuổi theo mục tiêu", () => {
    const g = createGame("easy");
    build(g, 2, "archer");
    startWave(g);
    g.spawnQueue = Array.from({ length: 4 }, (_, i) => ({ at: i, kind: "bat" as const, lane: 0 }));
    for (let i = 0; i < 30 * 20; i++) step(g);
    assert.ok(g.stats.kills > 0);
  });
  test("Vạc Độc: vũng độc ăn mòn xuyên giáp, không chạm quái bay, hết giờ thì tan", () => {
    const g = createGame("easy");
    build(g, 2, "alchemy");
    startWave(g);
    g.spawnQueue = [{ at: 0, kind: "beetle", lane: 0 }, { at: 0, kind: "bat", lane: 0 }];
    let poison = 0;
    let puddle = 0;
    let bat = 0;
    for (let i = 0; i < 30 * 12; i++) {
      step(g);
      puddle = Math.max(puddle, g.puddles.length);
      for (const e of drainEvents(g)) if (e.type === "hit" && e.poison) poison = Math.max(poison, e.dmg);
      bat = Math.max(bat, ...g.enemies.filter((e) => e.kind === "bat").map((e) => e.maxHp - e.hp));
    }
    assert.ok(puddle > 0, "không có vũng độc");
    // giáp bọ 8 > 7 sát thương mỗi nhịp: không xuyên giáp thì chỉ còn 1
    assert.equal(poison, TOWERS.alchemy.levels[0].poison! / 2);
    assert.equal(bat, 0);
    const p = g.puddles.length ? Math.max(...g.puddles.map((x) => x.until)) : 0;
    assert.ok(p <= g.t + TOWERS.alchemy.levels[0].poisonTime! + 0.01);
  });
  test("Cây Ma tự liền vết thương khi không bị đánh; Ma Trơi ít bị làm chậm hơn Dơi", () => {
    const g = createGame("easy");
    startWave(g);
    g.spawnQueue = [{ at: 0, kind: "treant", lane: 0 }, { at: 0, kind: "wisp", lane: 0 }, { at: 0, kind: "bat", lane: 0 }];
    step(g);
    const [tree, wisp, bat] = g.enemies;
    tree.hp = tree.maxHp / 2;
    const at = [wisp.dist, bat.dist];
    for (const e of [wisp, bat]) Object.assign(e, { slow: 0.5, slowUntil: 99 });
    for (let i = 0; i < 90; i++) step(g);
    assert.ok(tree.hp > tree.maxHp * 0.55, `${tree.hp}/${tree.maxHp}`);
    const kept = (e: typeof wisp, from: number) => (e.dist - from) / (ENEMIES[e.kind].speed * 3);
    assert.ok(kept(wisp, at[0]) > 0.78 && kept(bat, at[1]) < 0.52);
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

describe("Lính của Trại Lính", () => {
  const camp = (kind: "wolf" | "bat" | "boar" | "golem", n = 1) => {
    const g = createGame("easy");
    assert.ok(build(g, 2, "barracks").ok);
    for (let i = 0; i < 90; i++) step(g); // giữa hai đợt lính vẫn bước ra chỗ đứng
    startWave(g);
    g.spawnQueue = Array.from({ length: n }, (_, i) => ({ at: i * 0.4, kind, lane: 0 }));
    return g;
  };
  test("ba lính ra đứng trên đường trước khi đợt bắt đầu; bán trại thì lính đi theo", () => {
    const g = camp("wolf");
    assert.equal(g.soldiers.length, 3);
    for (const s of g.soldiers) assert.ok(distanceToRoad(VALLEY, s) < 0.6, "lính không đứng trên đường");
    sell(g, g.towers[0].id);
    assert.equal(g.soldiers.length, 0);
  });
  test("chặn quái dưới đất và hạ được nó, quái bay thì bay qua", () => {
    const g = camp("golem");
    let held = 0;
    for (let i = 0; i < 30 * 12; i++) {
      step(g);
      if (g.enemies[0]?.held) held++;
    }
    assert.ok(held > 60, `golem chỉ bị giữ ${held} bước`);
    const b = camp("bat");
    for (let i = 0; i < 30 * 12; i++) {
      step(b);
      assert.ok(!b.enemies.some((e) => e.held));
    }
    const w = camp("wolf", 2);
    for (let i = 0; i < 30 * 20; i++) step(w);
    assert.ok(w.stats.kills > 0);
  });
  test("trùm đánh ngã lính, trại cử lính mới ra thay; lính ngã không chặn đường", () => {
    const g = camp("boar");
    const down: number[] = [];
    let back = false;
    for (let i = 0; i < 30 * 40 && g.phase === "wave"; i++) {
      step(g);
      for (const e of drainEvents(g)) if (e.type === "soldierDown") down.push(e.id);
      if (down.length && g.soldiers.some((s) => s.id === down[0] && !s.respawnAt)) back = true;
    }
    assert.ok(down.length >= 3, `${down.length} lính ngã`);
    assert.ok(back, "không có lính mới");
    assert.ok(!g.enemies.length || g.enemies[0].dist > g.towers[0].rally!.dist + 0.5, "trùm bị kẹt mãi ở chỗ lính");
  });
});

describe("Cân bằng (bot chơi thường, 3 seed)", () => {
  const all = (o: Parameters<typeof playBot>[0]) => [1, 2, 3].map((seed) => playBot({ ...o, seed }));
  test("Thung Lũng — Dễ: thắng được dù không trả lời câu nào", () => {
    for (const r of all({ difficulty: "easy", correctRate: 0, questionsPerWave: 0 })) assert.ok(r.won, JSON.stringify(r));
  });
  test("Thung Lũng — Vừa: KHÔNG có Pha Lê thì thua; đúng ~50–70 % (3 câu / đợt) thì thắng", () => {
    for (const r of all({ difficulty: "normal", correctRate: 0, questionsPerWave: 0 })) assert.ok(!r.won && r.wave >= 6, `thua quá sớm / thắng: ${JSON.stringify(r)}`);
    for (const r of all({ difficulty: "normal", correctRate: 0.7, questionsPerWave: 3 })) assert.ok(r.won, JSON.stringify(r));
    assert.ok(all({ difficulty: "normal", correctRate: 0.5, questionsPerWave: 3 }).filter((r) => r.won).length >= 2, "đúng một nửa thì phần lớn số trận phải thắng");
  });
  test("không loại tháp nào là bẫy, không loại nào phải có: thêm một tháp bất kỳ vào đội hình ngẫu nhiên không làm điểm tụt rõ", () => {
    const rng = createRng(77);
    const rows = Array.from({ length: 90 }, (_, i) => {
      const plan = Array.from({ length: 8 }, () => rng.pick(TOWER_KINDS));
      const r = playBot({ difficulty: "normal", correctRate: 0.6, questionsPerWave: 3, seed: i + 1, plan });
      return { plan, score: r.won ? 10 + r.lives / 5 : r.wave };
    });
    const avg = (list: typeof rows) => list.reduce((n, r) => n + r.score, 0) / Math.max(1, list.length);
    for (const k of TOWER_KINDS) {
      const some = avg(rows.filter((r) => r.plan.includes(k)));
      const none = avg(rows.filter((r) => !r.plan.includes(k)));
      assert.ok(some > none - 1.1 && some < none + 2.6, `${k}: có ${some.toFixed(1)}, không ${none.toFixed(1)}`);
    }
  });
  test("Thung Lũng — Khó: đúng một nửa thì thường thua; đúng 70 % tới được trùm; đúng ≥ 90 % thì thắng", () => {
    for (const r of all({ difficulty: "hard", correctRate: 0.5, questionsPerWave: 2 })) assert.ok(!r.won, JSON.stringify(r));
    for (const r of all({ difficulty: "hard", correctRate: 0.7, questionsPerWave: 3 })) assert.ok(r.wave === WAVES.length, JSON.stringify(r));
    for (const r of all({ difficulty: "hard", correctRate: 0.9, questionsPerWave: 4 })) assert.ok(r.won, JSON.stringify(r));
    for (const r of all({ difficulty: "hard", correctRate: 1, questionsPerWave: 5 })) assert.ok(r.won, JSON.stringify(r));
  });
  for (const map of MAPS.filter((m) => m !== VALLEY))
    test(`${map.name}: Dễ thắng khi 0 câu; Vừa 0 câu thua, đúng 70 % thắng; Khó 0 câu thua, đúng hết thắng`, () => {
      for (const r of all({ map, difficulty: "easy", correctRate: 0, questionsPerWave: 0 })) assert.ok(r.won, `Dễ ${JSON.stringify(r)}`);
      for (const r of all({ map, difficulty: "normal", correctRate: 0, questionsPerWave: 0 })) assert.ok(!r.won && r.wave >= 6, `Vừa 0 câu ${JSON.stringify(r)}`);
      for (const r of all({ map, difficulty: "normal", correctRate: 0.7, questionsPerWave: 3 })) assert.ok(r.won, `Vừa 70 % ${JSON.stringify(r)}`);
      for (const r of all({ map, difficulty: "hard", correctRate: 0, questionsPerWave: 0 })) assert.ok(!r.won, `Khó 0 câu ${JSON.stringify(r)}`);
      for (const r of all({ map, difficulty: "hard", correctRate: 1, questionsPerWave: 5 })) assert.ok(r.won, `Khó đúng hết ${JSON.stringify(r)}`);
    });
});
