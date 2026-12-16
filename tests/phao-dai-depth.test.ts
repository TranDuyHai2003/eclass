/** Luật "chiều sâu" của Pháo Đài Pha Lê (docs/ai-reviews/phao-dai/PLAN-gameplay.md mục 2): cấp 4, Tinh Anh, chiêu trùm, Phước Lành, gọi sớm, Vô Tận. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { playBot } from "@/lib/phao-dai/bot";
import { BOSS_SKILLS, ELITE, endlessWave, ENEMIES, PERK_IDS, PERK_NEED, PERKS, TOWER_KINDS, TOWERS, WAVES, waveGroups, type EnemyKind, type PerkId, type TowerKind } from "@/lib/phao-dai/config";
import { MAPS } from "@/lib/phao-dai/map";
import {
  applyAnswer, build, callEarly, castFreeze, choosePerk, createGame, drainEvents, earlyBonus, goEndless, isStunned, perkNeed, rescue, setFocus, skillCooldown, skillCost, specialize, startWave, statsOf, step, upgrade,
  type Game, type GameEvent,
} from "@/lib/phao-dai/sim";

const map = (id: string) => MAPS.find((m) => m.id === id)!;
/** Trận có sẵn tháp cấp 4 ở các bệ, đang chạy đợt với đàn quái tự đặt */
function arena(kinds: [TowerKind, 0 | 1 | null][], foes: { kind: EnemyKind; at?: number; elite?: boolean }[], mapId = "valley") {
  const g = createGame("normal", map(mapId));
  g.gold = 9999;
  g.crystals = 99;
  kinds.forEach(([k, b], pad) => {
    assert.ok(build(g, pad, k).ok);
    const id = g.towers[pad].id;
    if (b == null) return;
    upgrade(g, id);
    upgrade(g, id);
    assert.ok(specialize(g, id, b).ok);
  });
  startWave(g);
  g.spawnQueue = foes.map((f) => ({ at: f.at ?? 0, kind: f.kind, lane: 0, elite: f.elite }));
  return g;
}
/** Chạy tối đa `sec` giây, gom sự kiện; dừng sớm khi `until` đúng */
function run(g: Game, sec: number, until?: (g: Game) => boolean) {
  const ev: GameEvent[] = [];
  for (let i = 0; i < sec * 30 && g.phase === "wave" && !until?.(g); i++) {
    step(g);
    ev.push(...drainEvents(g));
  }
  return ev;
}
const of = <T extends GameEvent["type"]>(ev: GameEvent[], type: T) => ev.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

describe("Bộ đợt", () => {
  test("mỗi bản đồ đủ 10 đợt, trùm chỉ ở đợt cuối, có Tinh Anh, ba bộ khác nhau", () => {
    const sets = MAPS.map((m) => Array.from({ length: WAVES.length }, (_, w) => waveGroups(m, w)));
    for (const [i, s] of sets.entries()) {
      assert.equal((MAPS[i].waves ?? WAVES).length, WAVES.length);
      s.forEach((w, n) => assert.equal(w.some((x) => ENEMIES[x.kind].role === "boss"), n === WAVES.length - 1, `${MAPS[i].id} đợt ${n + 1}`));
      assert.ok(s.flat().filter((x) => x.elite).length >= 2);
      // màn hình máy yếu: không đợt nào quá 50 con
      for (const w of s) assert.ok(w.reduce((k, x) => k + x.count, 0) <= 50);
    }
    assert.equal(new Set(sets.map((s) => JSON.stringify(s.map((w) => w.map((x) => [x.enemy, x.count]))))).size, MAPS.length);
  });
  test("Vô Tận: cứ 5 đợt một trùm, số quái có trần", () => {
    for (let w = WAVES.length; w < 90; w++) {
      const gs = endlessWave(w);
      assert.equal(gs.some((x) => x.enemy === "boss"), (w - WAVES.length) % 5 === 4);
      assert.ok(gs.reduce((k, x) => k + x.count, 0) <= 50, `đợt ${w + 1}`);
    }
  });
});

describe("Cấp 4", () => {
  test("phải lên cấp 3 trước, đủ vàng và Pha Lê; chọn rồi không đổi", () => {
    const g = createGame("normal");
    g.gold = 9999;
    build(g, 0, "cannon");
    const id = g.towers[0].id;
    assert.equal(specialize(g, id, 0).ok, false);
    g.crystals = 3;
    upgrade(g, id);
    upgrade(g, id);
    assert.match((upgrade(g, id) as { error: string }).error, /hướng/);
    assert.match((specialize(g, id, 1) as { error: string }).error, /Pha Lê/);
    g.crystals = 3;
    assert.ok(specialize(g, id, 1).ok);
    assert.deepEqual([g.towers[0].branch, g.towers[0].level, g.crystals], [1, 2, 0]);
    assert.equal(specialize(g, id, 0).ok, false);
  });
  test("Hoả Long để lại lửa; Mưa Tên bắn ba con; Bão Sấm giật hơn bốn con; Thiên Lôi làm choáng", () => {
    const pack = Array.from({ length: 12 }, (_, i) => ({ kind: "golem" as const, at: i * 0.25 }));
    assert.ok(of(run(arena([["cannon", 0]], pack), 60), "splat").some((e) => e.fire));
    const g = arena([["archer", 1]], pack);
    let most = 0;
    run(g, 60, (x) => ((most = Math.max(most, new Set(x.shots.map((s) => s.targetId)).size)), false));
    assert.ok(most >= 3, `${most} đích`);
    assert.ok(Math.max(...of(run(arena([["tesla", 0]], pack), 60), "zap").map((e) => e.points.length - 1)) > 4);
    assert.ok(of(run(arena([["tesla", 1]], pack), 60), "stun").length > 0);
  });
  test("Bão Tuyết chậm mọi con trong tầm; Tim Băng: phát thứ tư đóng băng", () => {
    const pack = Array.from({ length: 8 }, (_, i) => ({ kind: "golem" as const, at: i * 0.9 }));
    const g = arena([["frost", 0]], pack);
    run(g, 60, (x) => x.enemies.filter((e) => e.slowUntil > x.t).length >= 4);
    assert.ok(g.enemies.filter((e) => e.slowUntil > g.t).length >= 4);
    const h = arena([["frost", 1]], pack);
    run(h, 60, (x) => x.enemies.some((e) => e.frozenUntil > x.t));
    assert.equal(h.towers[0].shots, 4);
  });
  test("Axit làm mất giáp; Vạc Vàng rơi thêm vàng", () => {
    const g = arena([["alchemy", 0]], [{ kind: "golem" }]);
    run(g, 40, (x) => x.enemies.some((e) => e.weakUntil > x.t));
    assert.ok(g.enemies.some((e) => e.weakUntil > g.t));
    const h = arena([["alchemy", 1], ["alchemy", 1], ["alchemy", 1]], Array.from({ length: 6 }, (_, i) => ({ kind: "wolf" as const, at: i * 0.3 })));
    assert.ok(of(run(h, 40), "kill").some((e) => e.gold > ENEMIES.wolf.gold));
  });
  test("hai hướng không lệch nhau quá một phần tư quãng Vô Tận, và đều hơn hẳn không lên cấp 4", () => {
    const rest = (k: TowerKind) => TOWER_KINDS.filter((x) => x !== k);
    for (const k of TOWER_KINDS) {
      const far = (branch: "none" | Partial<Record<TowerKind, 0 | 1>>) => {
        const r = rest(k);
        const w = [1, 2, 3, 4].map((seed) => playBot({ difficulty: "easy", correctRate: 0.9, questionsPerWave: 5, seed, plan: [k, r[seed % 5], k, r[(seed + 1) % 5], k, r[(seed + 2) % 5], r[(seed + 3) % 5], r[(seed + 4) % 5]], branch, endlessTo: 60 }).wave);
        return w.reduce((a, b) => a + b, 0) / w.length;
      };
      const [a, b, none] = [far({ [k]: 0 }), far({ [k]: 1 }), far("none")];
      assert.ok(Math.min(a, b) > none + 2, `${k}: ${a} ${b} không lên ${none}`);
      assert.ok(Math.max(a, b) / Math.min(a, b) < 1.25, `${k}: ${TOWERS[k].branches[0].name} ${a}, ${TOWERS[k].branches[1].name} ${b}`);
    }
  });
  test("ưu tiên con nhiều máu: nỏ bỏ qua sói đi trước để bắn golem", () => {
    const target = (focus: "first" | "strong") => {
      const g = arena([["archer", null]], [{ kind: "golem" }, { kind: "wolf", at: 15 }]);
      setFocus(g, g.towers[0].id, focus);
      let kind = "";
      run(g, 60, (x) => {
        const s = x.shots[0];
        const inRange = new Set(x.enemies.filter((e) => Math.hypot(e.x - x.map.pads[0].x, e.z - x.map.pads[0].z) < 3).map((e) => e.kind)).size > 1;
        if (s && inRange) kind = x.enemies.find((e) => e.id === s.targetId)?.kind ?? kind;
        return !!kind;
      });
      return kind;
    };
    assert.equal(target("strong"), "golem");
  });
});

describe("Tinh Anh", () => {
  test("Khiên Đá chặn đúng 10 phát đầu", () => {
    const g = arena([["archer", null]], [{ kind: "golem", elite: true }]);
    const ev = run(g, 60, (x) => x.enemies.some((e) => e.ward === 0 && e.hp < e.maxHp));
    assert.equal(of(ev, "block").length, ELITE.ward);
  });
  test("Thủ Lĩnh làm cả bầy chạy nhanh hơn; nhiều máu hơn con thường", () => {
    const dist = (elite: boolean) => {
      const g = arena([], [{ kind: "wolf", elite }, { kind: "wolf", at: 0.3 }]);
      run(g, 4);
      return { d: g.enemies[1].dist, hp: g.enemies[0].maxHp };
    };
    const [a, b] = [dist(true), dist(false)];
    assert.ok(a.d > b.d * 1.1);
    assert.ok(a.hp >= b.hp * (ELITE.hp - 0.1));
  });
  test("Tách Bầy: hạ xong thành ba con thường, đợt chưa kết thúc", () => {
    const g = arena([["archer", 0], ["archer", 0], ["archer", 0]], [{ kind: "bat", elite: true }]);
    const ev = run(g, 60, (x) => x.enemies.length > 1);
    assert.equal(of(ev, "split").length, 1);
    assert.equal(g.enemies.length, ELITE.split);
    assert.ok(g.enemies.every((e) => !e.elite) && g.phase === "wave");
  });
});

describe("Chiêu của trùm", () => {
  test("Heo Chúa húc ở 70 % và 35 % máu, chạy nhanh hơn hẳn; Đóng Băng lúc gồng thì hỏng", () => {
    const g = arena([], [{ kind: "boar" }]);
    run(g, 3);
    const e = g.enemies[0];
    e.hp = e.maxHp * 0.69;
    const cast = run(g, 0.2);
    assert.equal(of(cast, "bossCast").length, 1);
    const at = e.dist;
    const ev = run(g, BOSS_SKILLS.boar.windup);
    assert.ok(e.dist - at < 0.3, "lúc gồng phải đứng yên");
    assert.equal(of(ev, "bossCharge").length, 1);
    const from = e.dist;
    run(g, 1);
    assert.ok(e.dist - from > ENEMIES.boar.speed * 2.5);
    run(g, 3);
    e.hp = e.maxHp * 0.3;
    run(g, 0.2);
    assert.ok(castFreeze(g).ok);
    assert.equal(of(drainEvents(g), "bossBreak").length, 1);
    assert.equal(of(run(g, 5), "bossCharge").length, 0);
  });
  test("Hươu Sương hồi máu cho quái đứng quanh", () => {
    const g = arena([], [{ kind: "stag" }, { kind: "shroom", at: 4 }], "mist");
    run(g, 4.2);
    g.enemies[1].hp = 5;
    Object.assign(g.enemies[1], { dist: g.enemies[0].dist - 0.5, hurtAt: 99 });
    const ev = run(g, 4, (x) => x.enemies[1].hp > 5);
    assert.equal(of(ev, "bossHeal").length, 1);
  });
  test("Golem Dung Nham ném đá: tháp đắt nhất ngừng bắn; chạm vào thì bắn lại ngay", () => {
    const g = arena([["tesla", null], ["cannon", 0], ["tesla", null]], [{ kind: "lavaGolem" }], "lava");
    const ev = run(g, 60, (x) => x.towers.some((t) => isStunned(x, t)));
    const t = g.towers.find((x) => isStunned(g, x))!;
    assert.ok(t && of(ev, "hurl").length >= 1);
    assert.equal(of(run(g, 2), "fire").filter((e) => e.tower === t.id).length, 0);
    assert.ok(rescue(g, t.id).ok && !isStunned(g, t));
    assert.equal(rescue(g, t.id).ok, false);
  });
});

describe("Phước Lành", () => {
  const offered = () => {
    const g = createGame("easy", map("valley"), 3);
    g.wave = 2;
    startWave(g);
    g.spawnQueue = [{ at: 0, kind: "wolf", lane: 0 }];
    run(g, 60);
    return g;
  };
  test("hiện sau đợt 3; lá thứ ba phải đúng thêm 2 câu; mỗi lượt một lá", () => {
    const g = offered();
    assert.equal(g.offer?.length, 3);
    const [a, , c] = g.offer!;
    assert.equal(perkNeed(g), PERK_NEED);
    assert.equal(choosePerk(g, c).ok, false);
    applyAnswer(g, true);
    applyAnswer(g, true);
    assert.ok(choosePerk(g, c).ok);
    assert.deepEqual(g.perks, [c]);
    assert.equal(choosePerk(g, a).ok, false);
    assert.equal(perkNeed(g), PERK_NEED, "lần sau đếm lại từ đầu");
  });
  test("cùng seed ra cùng ba lá, khác seed thì khác; không đưa lá vô dụng khi chưa có tháp", () => {
    assert.deepEqual(offered().offer, offered().offer);
    const none = new Set<PerkId>(["powder", "sight", "chill", "steel"]);
    for (let seed = 1; seed < 40; seed++) {
      const g = createGame("easy", map("valley"), seed);
      g.wave = 2;
      startWave(g);
      g.spawnQueue = [];
      run(g, 1);
      assert.ok(g.offer!.every((id) => !none.has(id)));
    }
  });
  test("lá nào cũng có tác dụng thật", () => {
    const g = createGame("normal");
    g.gold = 999;
    build(g, 0, "cannon");
    build(g, 1, "archer");
    build(g, 2, "barracks");
    const take = (id: PerkId) => {
      g.offer = [id];
      assert.ok(choosePerk(g, id).ok, id);
    };
    const before = g.towers.map((t) => ({ ...statsOf(g, t) }));
    const [gold, lives] = [g.gold, g.maxLives];
    for (const id of PERK_IDS) take(id);
    const after = g.towers.map((t) => statsOf(g, t));
    assert.ok(after[0].damage > before[0].damage && after[0].range > before[0].range && after[0].rate > before[0].rate);
    assert.ok(after[1].damage > before[1].damage && after[2].soldierHp! > before[2].soldierHp!);
    assert.equal(g.gold, gold + PERKS.gold.v);
    assert.equal(g.maxLives, lives + PERKS.heart.v);
    assert.ok(skillCooldown(g, "meteor") < 25 && skillCost(g, "freeze") === 1);
    assert.equal(applyAnswer(g, true) + applyAnswer(g, true), 3, "Trí Tuệ: câu thứ hai liền đã có thưởng");
  });
});

describe("Gọi sớm và Vô Tận", () => {
  test("gọi được khi quái ra hết; nhận vàng; không gọi được trước Phước Lành và trùm cuối", () => {
    const g = createGame("easy");
    startWave(g);
    assert.equal(earlyBonus(g), null, "còn quái chưa ra");
    run(g, 60, (x) => !x.spawnQueue.length);
    const gold = g.gold;
    const n = g.enemies.length;
    assert.ok(n > 0 && callEarly(g).ok);
    assert.ok(g.gold > gold && g.wave === 2 && g.phase === "wave" && g.enemies.length === n);
    for (const w of [3, 6, 9]) {
      const h = createGame("easy");
      h.wave = w - 1;
      startWave(h);
      run(h, 60, (x) => !x.spawnQueue.length && x.enemies.length > 0);
      assert.equal(earlyBonus(h), null, `đợt ${w}`);
    }
  });
  test("thắng xong đánh tiếp: đợt 11 trở đi khó dần, có lúc phải thua", () => {
    const g = createGame("easy");
    assert.equal(goEndless(g).ok, false);
    g.phase = "won";
    g.wave = WAVES.length;
    assert.ok(goEndless(g).ok && startWave(g).ok);
    assert.equal(g.wave, WAVES.length + 1);
    const r = playBot({ difficulty: "easy", correctRate: 1, questionsPerWave: 6, endlessTo: 200 });
    assert.ok(r.wave > 20 && r.wave < 80, `tới đợt ${r.wave}`);
  });
});
