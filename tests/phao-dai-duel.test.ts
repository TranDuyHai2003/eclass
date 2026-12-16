/** Luật "Đấu Pha Lê" (lib/phao-dai/duel): bản đồ đối xứng, giao tranh công bằng, lệnh ra quân, sao, nhà và kho. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { playDuel } from "@/lib/phao-dai/duel/bot";
import { CORES, DUEL_MAP, PADS, ROAD, ROAD_LENGTH, roadAt, SLOTS } from "@/lib/phao-dai/duel/field";
import { callsOf, canCall, createFight, runFight, stepFight, unitCount, type DuelEvent } from "@/lib/phao-dai/duel/fight";
import { actionCost, applyHome, botHome, HOME_RULES, homePower, lootOf, newHome, safeStone, storageCap } from "@/lib/phao-dai/duel/home";
import { advise, answer, autoOrders, checkOrders, createMatch, foeTurn, matchEnd, playRound, prepare, scout } from "@/lib/phao-dai/duel/match";
import { BEATS, CALLS, COUNTER, RULES, TROOPS, TROOP_KINDS } from "@/lib/phao-dai/duel/rules";
import { Narrator, tellRound } from "@/lib/phao-dai/duel/story";
import type { Command, Home, MatchState, Orders, TroopKind } from "@/lib/phao-dai/duel/types";
import { distanceToRoad } from "@/lib/phao-dai/map";

const bare = (): Home => ({ castle: 1, army: 1, towers: [], defense: ["guard", "wolf", "bat"] });
const only = (k: TroopKind, n: number): Orders => ({ squads: { [k]: n }, gear: 0, spell: null });
const NONE: Orders = { squads: {}, gear: 0, spell: null };
const clash = (a: Orders, b: Orders, mine = bare(), theirs = bare()) => {
  const p = prepare(createMatch(mine, theirs, 1, 0), NONE);
  return runFight(createFight(p.ready, [a, b]));
};

describe("bản đồ hai nhà", () => {
  test("đối xứng qua tâm: đường, ô tháp, Pha Lê", () => {
    ROAD.forEach((p, i) => {
      const q = ROAD[ROAD.length - 1 - i];
      assert.ok(Math.abs(p.x + q.x) < 1e-9 && Math.abs(p.z + q.z) < 1e-9, `điểm ${i}`);
    });
    for (let i = 0; i < SLOTS; i++) assert.ok(Math.abs(PADS[i].x + PADS[i + SLOTS].x) < 1e-9 && Math.abs(PADS[i].z + PADS[i + SLOTS].z) < 1e-9);
    assert.ok(Math.abs(CORES[0].x + CORES[1].x) < 1e-9 && Math.abs(CORES[0].z + CORES[1].z) < 1e-9);
  });
  test("ô tháp không đè lên đường, không chồng nhau, nằm trong sân", () => {
    PADS.forEach((p, i) => {
      assert.ok(distanceToRoad(DUEL_MAP, p) > 1.15, `ô ${i} cách đường ${distanceToRoad(DUEL_MAP, p)}`);
      assert.ok(Math.abs(p.x) < 11 && Math.abs(p.z) < 7);
      PADS.forEach((q, j) => i === j || assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 2, `ô ${i} sát ô ${j}`));
    });
    const mid = roadAt(ROAD_LENGTH / 2);
    assert.ok(Math.abs(mid.x) < 1e-6 && Math.abs(mid.z) < 1e-6);
  });
});

describe("giao tranh", () => {
  test("cùng một đạo quân gặp nhau: hai bên thiệt đúng bằng nhau", () => {
    for (const k of TROOP_KINDS) {
      const f = clash(only(k, 3), only(k, 3));
      assert.equal(f.kills[0], f.kills[1], k);
      assert.ok(Math.abs(f.core[0] - f.core[1]) < 1e-6, k);
    }
  });
  test("đổi phe thì kết quả cũng đổi phe", () => {
    const f = clash(only("golem", 4), only("wolf", 8));
    const g = clash(only("wolf", 8), only("golem", 4));
    assert.deepEqual([f.kills[0], f.kills[1]], [g.kills[1], g.kills[0]]);
    assert.ok(Math.abs(f.core[0] - g.core[1]) < 1e-6 && Math.abs(f.core[1] - g.core[0]) < 1e-6);
  });
  test("vòng khắc chế: cùng số vàng thì bên khắc chế hạ được phần vàng lớn hơn", () => {
    for (const k of TROOP_KINDS) {
      const prey = BEATS[k];
      assert.equal(COUNTER[prey], k);
      const a = only(k, Math.floor(240 / TROOPS[k].gold));
      const b = only(prey, Math.floor(240 / TROOPS[prey].gold));
      const f = clash(a, b);
      const worth = (n: number, t: TroopKind) => (n / TROOPS[t].count) * TROOPS[t].gold;
      assert.ok(worth(f.kills[0], prey) > worth(f.kills[1], k), `${k} gặp ${prey}: ${f.kills}`);
      assert.ok(f.core[1] <= f.core[0], `${k} gặp ${prey}: Pha Lê ${f.core}`);
    }
  });
  test("không quân nào cản: Pha Lê đối phương mất máu, từ hiệp cuối mất gấp đôi", () => {
    const hit = (round: number) => {
      const m = { ...createMatch(bare(), bare(), 1, 0), round };
      return RULES.core - runFight(createFight(m, [only("guard", 2), NONE])).core[1];
    };
    assert.ok(hit(1) > 5);
    assert.ok(Math.abs(hit(RULES.sudden) / hit(1) - 2) < 1e-6);
  });
  test("tháp nhà, thiên thạch, đóng băng đều có tác dụng", () => {
    const army = only("guard", 3);
    const plain = clash(army, NONE).core[1];
    const towers = clash(army, NONE, bare(), { ...bare(), towers: [0, 1, 2, 3].map((slot) => ({ slot, kind: "cannon" as const, level: 2 })) }).core[1];
    assert.ok(towers > plain, `${towers} ≤ ${plain}`);
    assert.ok(clash(army, { ...NONE, spell: "meteor" }).core[1] > plain);
    const frozen = clash({ ...army, spell: "freeze" }, army);
    assert.ok(frozen.kills[0] > frozen.kills[1], `đóng băng lúc giáp mặt: ${frozen.kills}`);
  });
  test("thắng trận giữa đường thì Golem chậm cũng kịp tới đập Pha Lê", () => {
    const f = clash(only("golem", 2), only("guard", 3));
    assert.ok(f.units.length > 0 && f.units.every((u) => u.side === 0), "Golem còn sống");
    assert.ok(f.core[1] < 240 && f.t < RULES.fightTime, `Pha Lê địch ${f.core[1]}, hết hiệp lúc ${f.t}`);
  });
  test("mọi lệnh đều kết thúc trong giờ, không quá số quân", () => {
    const f = clash(only("golem", 24), only("golem", 24));
    assert.ok(f.t <= RULES.fightTime + 0.05);
    assert.ok(unitCount({ guard: 8 }) === RULES.maxUnits);
  });
});

describe("Hiệu Lệnh giữa trận", () => {
  const fight = (mine: Partial<Orders>, correct = 0, theirs: Partial<Orders> = {}) => {
    const m = { ...createMatch(bare(), bare(), 1, 0), correct };
    return createFight(m, [{ ...only("guard", 4), auto: false, ...mine }, { ...only("guard", 4), auto: false, ...theirs }]);
  };
  const run = (f: ReturnType<typeof fight>) => {
    const log: (DuelEvent & { n: number })[] = [];
    while (!f.over) {
      stepFight(f);
      for (const e of f.events) log.push({ ...e, n: f.n });
      f.events.length = 0;
    }
    return log;
  };
  const calls = (log: ReturnType<typeof run>, side: number) => log.filter((e) => e.type === "call" && e.side === side);
  const meet = run(fight({})).find((e) => e.type === "strike")!.n;
  const at = (n: number, kind: Command["kind"]): Command => ({ at: n, kind });

  test("mỗi câu đúng thêm một lượt; hết lượt hoặc chưa hết giờ nghỉ thì lệnh bị bỏ qua", () => {
    assert.deepEqual(callsOf({ ...createMatch(bare(), bare(), 1, 0), correct: 2 }), [RULES.call.base + 2, RULES.call.base]);
    const spam = Array.from({ length: 900 }, (_, i) => at(i + 1, "charge"));
    for (const correct of [0, 1, 2]) {
      const log = calls(run(fight({ cmds: spam }, correct)), 0);
      assert.equal(log.length, RULES.call.base + correct);
      log.forEach((e, i) => i && assert.ok((e.n - log[i - 1].n) / 30 >= RULES.call.gap - 0.05));
    }
  });
  test("Xung Phong và Thủ Thế đúng lúc giáp mặt đều đổi được cục diện; Thủ Thế đỡ được Xung Phong", () => {
    const left = (a: Command[], b: Command[] = []) => {
      const f = fight({ cmds: a }, 0, { cmds: b.length ? b : [at(1, "manual")] });
      run(f);
      return f.kills[0] - f.kills[1];
    };
    const none = left([at(1, "manual")]);
    assert.equal(none, 0);
    const twice = (k: Command["kind"]) => [at(meet, k), at(meet + 150, k)];
    assert.ok(left(twice("charge")) > 0 && left(twice("guard")) > 0);
    assert.ok(left(twice("guard"), twice("charge")) >= left([at(1, "manual")], twice("charge")) + 1);
    assert.ok(left(twice("guard"), twice("charge")) > 0, "đỡ trúng lúc địch xông thì lãi");
    assert.ok(RULES.call.parry < CALLS.guard.mul && CALLS.charge.mul * RULES.call.parry > 0.6, "lãi vừa phải");
  });
  test("đối thủ và phó tướng giơ cờ trước khi hô; giao cho phó tướng giữa chừng thì từ đó mới hô", () => {
    const log = run(fight({}, 0, { auto: true }));
    const warn = log.filter((e) => e.type === "warn");
    assert.ok(calls(log, 1).length > 0 && warn.length >= calls(log, 1).length);
    assert.ok((calls(log, 1)[0].n - warn[0].n) / 30 >= RULES.call.lead - 0.05);
    const late = run(fight({ cmds: [at(5, "manual"), at(meet + 90, "auto")] }));
    assert.ok(calls(late, 0).length > 0 && calls(late, 0).every((e) => e.n > meet + 90));
  });
  test("ngồi xem không bấm gì thì phó tướng hô giúp sau một lúc; đã tự bấm thì thôi", () => {
    const idle = calls(run(fight({})), 0);
    assert.ok(idle.length > 0 && (idle[0].n - meet) / 30 >= RULES.call.idle);
    assert.equal(calls(run(fight({ cmds: [at(meet, "guard")] })), 0).length, 1);
  });
  test("phép đã mua: bấm lúc nào phát lúc đó, không mua thì bấm không ra; quên bấm thì vẫn phát khi địch tới cửa", () => {
    const cast = (o: Partial<Orders>, enemy = only("guard", 4)) => run(createFight(createMatch(bare(), bare(), 1, 0), [{ ...NONE, auto: false, ...o }, enemy])).filter((e) => e.type === "spell");
    assert.equal(cast({ spell: "meteor", cmds: [at(40, "meteor")] })[0].n, 40);
    assert.equal(cast({ spell: null, cmds: [at(40, "meteor")] }).length, 0);
    assert.equal(cast({ spell: "freeze", cmds: [at(40, "meteor")] }).length, 1);
  });
  test("canCall khớp với luật: nút sáng là bấm được", () => {
    const f = fight({});
    stepFight(f);
    assert.ok(canCall(f, 0));
    f.callers[0].cmds.push(at(f.n + 1, "guard"));
    stepFight(f);
    assert.equal(canCall(f, 0), false);
  });
  test("cả hai quân chạm trán gần như cùng lúc dù nhanh chậm khác nhau", () => {
    const first = TROOP_KINDS.map((k) => {
      const f = createFight(createMatch(bare(), bare(), 1, 0), [{ ...only(k, 3), auto: false }, { ...only(k, 3), auto: false }]);
      while (!f.units.some((u) => u.target)) stepFight(f);
      return f.t;
    });
    assert.ok(Math.max(...first) - Math.min(...first) < 3 && Math.max(...first) < 13, first.join());
  });
});

describe("trận tự kể chuyện", () => {
  test("tường thuật: nói chuyện khắc chế, hết quân, đập Pha Lê; không nói lại cùng một câu", () => {
    const f = createFight(createMatch(bare(), bare(), 1, 0), [only("wolf", 6), only("archer", 2)]);
    const n = new Narrator(f);
    const said: string[] = [];
    while (!f.over) {
      stepFight(f);
      const line = n.hear(f, f.events);
      if (line) said.push(line.text);
      f.events.length = 0;
    }
    assert.ok(said.some((s) => s.includes("Sói của em")) && said.some((s) => s.includes("hết quân")) && said.some((s) => s.includes("đập Pha Lê")), said.join(" | "));
    assert.equal(new Set(said).size, said.length);
  });
  test("hết hiệp: nói đúng vì sao thắng, vì sao thua", () => {
    const rich = { ...createMatch(bare(), { ...bare(), defense: ["archer", "archer", "archer"] }, 7, 0) };
    const good = tellRound({ ...rich, sides: [{ ...rich.sides[0], gold: 400 }, rich.sides[1]] }, only("wolf", 4));
    assert.equal(good.hero?.kind, "wolf");
    assert.match(good.why, /khắc chế/);
    const bad = tellRound(rich, only("bat", 2));
    assert.match(bad.why, /Xạ Thủ của địch khắc chế/);
    assert.ok(bad.next);
  });
});

describe("trận đấu", () => {
  test("diễn lại ở máy người chơi ra đúng kết quả máy chủ", () => {
    let m: MatchState = createMatch(newHome(), newHome(), 42, 0.6);
    for (let i = 0; i < 3 && m.winner === null; i++) {
      answer(m, true);
      const mine: Orders = { ...autoOrders(m.sides[0], advise(m), 9 + i), auto: false, cmds: [{ at: 330, kind: "guard" }, { at: 520, kind: "charge" }, { at: 600, kind: "auto" }] };
      const r = playRound(m, mine);
      const again = prepare(JSON.parse(JSON.stringify(m)), mine);
      assert.deepEqual(again.orders[1], r.foeOrders);
      assert.deepEqual([...runFight(createFight(again.ready, again.orders)).core], [...r.coreAfter]);
      m = r.state;
    }
  });
  test("trinh sát nói thật: quân chủ lực chiếm nhiều vàng nhất", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const m = createMatch(bare(), bare(), seed, 0.5);
      const o = foeTurn(m).orders.squads;
      const spent = TROOP_KINDS.map((k) => (o[k] ?? 0) * TROOPS[k].gold);
      assert.equal(spent[TROOP_KINDS.indexOf(scout(m))], Math.max(...spent), JSON.stringify(o));
    }
  });
  test("câu hỏi: tối đa mỗi hiệp, đúng mới có Pha Lê nhỏ; sang hiệp thì hỏi lại được", () => {
    const m = createMatch(bare(), bare(), 3, 0);
    assert.ok(answer(m, true));
    assert.ok(answer(m, false));
    assert.equal(answer(m, true), false);
    assert.equal(m.sides[0].crystals, 1);
    const r = playRound(m, NONE);
    assert.equal(r.state.asked, 0);
    assert.equal(r.state.totalAsked, 2);
    assert.equal(r.state.sides[0].crystals, 1);
  });
  test("lệnh sai bị từ chối: quá vàng, quá quân, số lẻ, số âm, thiếu Pha Lê, quá bậc khí giới", () => {
    const s = createMatch(bare(), bare(), 3, 0).sides[0];
    assert.equal(checkOrders(s, only("guard", 3)), null);
    assert.match(checkOrders(s, only("guard", 4))!, /vàng/);
    assert.match(checkOrders({ ...s, gold: 9999 }, only("guard", 9))!, /24 quân/);
    assert.ok(checkOrders(s, only("guard", 1.5)));
    assert.ok(checkOrders({ ...s, gold: 9999 }, only("guard", -1)));
    assert.match(checkOrders(s, { ...NONE, gear: 1 })!, /Pha Lê/);
    assert.match(checkOrders({ ...s, crystals: 99 }, { ...NONE, gear: 4 })!, /tối đa/);
    assert.match(checkOrders(s, { ...NONE, spell: "meteor" })!, /Pha Lê/);
    assert.equal(checkOrders({ ...s, crystals: 4 }, { ...NONE, gear: 1, spell: "freeze" }), null);
  });
  test("sao theo phần Pha Lê đã phá và phần nhà mình còn", () => {
    const m = createMatch(bare(), bare(), 3, 0);
    const end = (a: number, b: number) => {
      const s = JSON.parse(JSON.stringify(m)) as MatchState;
      s.sides[0].core = s.sides[0].coreMax * a;
      s.sides[1].core = s.sides[1].coreMax * b;
      s.winner = a > b ? 0 : 1;
      return matchEnd(s);
    };
    assert.deepEqual(end(0.2, 0.6), { won: false, stars: 0, damage: 40 });
    assert.equal(end(0.9, 0.5).stars, 1);
    assert.equal(end(0.3, 0).stars, 2);
    assert.equal(end(0.5, 0).stars, 3);
  });
});

describe("nhà và kho", () => {
  test("nâng cấp trừ đúng Tinh Thạch, thiếu thì từ chối, không sửa nhà cũ", () => {
    const h = newHome();
    const r = applyHome(h, 200, { type: "castle" });
    assert.ok(r.ok && r.home.castle === 2 && r.stone === 200 - HOME_RULES.castleCost[0]);
    assert.equal(h.castle, 1);
    assert.equal(applyHome(h, 10, { type: "army" }).ok, false);
    assert.equal(actionCost({ ...h, castle: 5 }, { type: "castle" }), null);
  });
  test("ô tháp theo cấp lâu đài; ô đã có tháp không xây chồng; phá được hoàn một nửa", () => {
    const h = newHome();
    assert.equal(actionCost(h, { type: "build", slot: 2, kind: "frost" }), null);
    const up = { ...h, castle: 2 };
    const r = applyHome(up, 500, { type: "build", slot: 2, kind: "frost" });
    assert.ok(r.ok && r.home.towers.length === 3);
    assert.equal(actionCost(up, { type: "build", slot: 0, kind: "frost" }), null);
    assert.equal(actionCost(up, { type: "build", slot: 2, kind: "barracks" as never }), null);
    assert.equal(actionCost(h, { type: "remove", slot: 0 }), -30);
    assert.equal(actionCost(h, { type: "defense", defense: ["guard", "x" as never, "wolf"] }), null);
  });
  test("cướp kho: không chạm phần bảo vệ, có trần, càng nhiều sao càng nhiều", () => {
    assert.equal(lootOf(safeStone(1), 1, 3), 0);
    assert.equal(lootOf(1000, 1, 0), 0);
    assert.ok(lootOf(600, 1, 3) > lootOf(600, 1, 1));
    assert.equal(lootOf(1e6, 1, 3), HOME_RULES.lootMax);
    assert.ok(storageCap(5) > storageCap(1));
  });
  test("nhà máy: hợp lệ ở mọi mức, khó hơn thì mạnh hơn", () => {
    for (const like of [newHome(), { castle: 5, army: 5, towers: [0, 1, 2, 3].map((slot) => ({ slot, kind: "tesla" as const, level: 2 })), defense: newHome().defense }])
      for (let seed = 1; seed < 40; seed += 7) {
        const [e, n, h] = (["easy", "normal", "hard"] as const).map((l) => botHome(l, like, seed * 7919));
        assert.ok(homePower(e) <= homePower(n) && homePower(n) <= homePower(h));
        for (const x of [e, n, h]) assert.ok(x.towers.every((t) => t.kind && t.level >= 0 && t.level <= 2) && x.defense.every((k) => TROOPS[k]));
      }
  });
});

describe("cân bằng (bot, PLAN mục 4)", () => {
  const rate = (math: number, wit: number, foe: number, n = 120) => {
    let w = 0;
    for (let i = 0; i < n; i++) {
      const mine: Home = { ...newHome(), defense: [TROOP_KINDS[i % 5], TROOP_KINDS[(i + 1) % 5], TROOP_KINDS[(i + 3) % 5]] };
      const theirs: Home = { ...newHome(), defense: [TROOP_KINDS[(i + 2) % 5], TROOP_KINDS[(i + 4) % 5], TROOP_KINDS[i % 5]] };
      if (playDuel(mine, theirs, { math, wit }, foe, i * 7919 + 5).won) w++;
    }
    return w / n;
  };
  test("ngang sức chọn bừa thì khoảng một nửa; đọc trinh sát thì hơn hẳn; giỏi Toán hơn thì lợi; không trả lời thì khó thắng", () => {
    const even = rate(0.7, 0, 0.7);
    assert.ok(even > 0.36 && even < 0.62, `ngang sức ${even}`);
    assert.ok(rate(0.7, 1, 0.7) > even + 0.12, "chọn quân khéo phải có lợi");
    assert.ok(rate(0.9, 0.4, 0.3) > 0.72);
    assert.ok(rate(0, 0.4, 0.7) < 0.4);
  });
});
