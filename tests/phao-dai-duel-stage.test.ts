/** Phần vẽ của "Đấu Pha Lê": cảnh diễn lại phải ra đúng kết quả máy chủ, và hai nhà đứng gọn trên bản đồ */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { DuelController } from "@/components/phao-dai/duel/DuelController";
import { curbStones, decorPlacements, gatesOf, homesOf, torchSpots } from "@/components/phao-dai/decor";
import { DUEL_MAP, PADS } from "@/lib/phao-dai/duel/field";
import { advise, autoOrders, createMatch, playRound } from "@/lib/phao-dai/duel/match";
import type { Home, MatchState } from "@/lib/phao-dai/duel/types";
import { VALLEY } from "@/lib/phao-dai/map";

const home = (castle: number, army: number, towers: Home["towers"]): Home => ({ castle, army, towers, defense: ["guard", "wolf", "archer"] });
const MINE = home(3, 2, [{ slot: 0, kind: "cannon", level: 1 }, { slot: 1, kind: "tesla", level: 0 }, { slot: 2, kind: "alchemy", level: 1 }]);
const FOE = home(3, 3, [{ slot: 0, kind: "frost", level: 1 }, { slot: 1, kind: "archer", level: 2 }]);

describe("cảnh đối kháng", () => {
  test("diễn lại từng hiệp ra đúng máu Pha Lê máy chủ tính, ở mọi tốc độ và nhịp khung hình", () => {
    for (const [speed, fps] of [[1, 60], [2, 24], [4, 37], [4, 11]] as [1 | 2 | 4, number][]) {
      const c = new DuelController();
      c.setHomes([MINE, FOE]);
      c.setSpeed(speed);
      let m: MatchState = createMatch(MINE, FOE, 4321 + fps, 0.7);
      while (m.winner === null) {
        m = { ...m, sides: [{ ...m.sides[0], crystals: m.sides[0].crystals + 2 }, m.sides[1]] };
        const orders = autoOrders(m.sides[0], advise(m), m.round);
        const real = playRound(m, orders);
        c.begin(m, orders);
        let ends = 0;
        for (let i = 0; i < 60 * fps && !ends; i++) {
          c.tick(1 / fps);
          if (c.finished()) ends++;
        }
        assert.equal(ends, 1, "báo hết hiệp");
        assert.equal(c.finished(), false, "chỉ báo một lần");
        assert.deepEqual(c.fight!.core, real.coreAfter);
        assert.ok(c.fx.length < 400);
        m = real.state;
      }
    }
  });

  test("lệnh bấm giữa lúc diễn: máy chủ đánh lại đúng kết quả đang thấy; bấm lúc chưa được thì không tính", () => {
    for (const fps of [60, 23]) {
      const c = new DuelController();
      c.setHomes([MINE, FOE]);
      let m: MatchState = createMatch(MINE, FOE, 77 + fps, 0.8);
      m = { ...m, round: 4, correct: 2, sides: [{ ...m.sides[0], gold: 150, crystals: 4 }, m.sides[1]] };
      const orders = { ...autoOrders(m.sides[0], advise(m), 3), gear: 0, spell: "meteor" as const, auto: false };
      c.begin(m, orders);
      let pressed = 0;
      let refused = 0;
      for (let i = 0; i < 90 * fps && !c.finished(); i++) {
        c.tick(1 / fps);
        const s = c.snapshot()!;
        if (!s.call.met) continue;
        if (i % 7 === 0) {
          if (c.command(pressed % 2 ? "guard" : "charge")) pressed++;
          else refused++;
        }
        if (pressed === 2 && s.call.spell) c.command("meteor");
      }
      assert.equal(pressed, 4, "hai lượt sẵn và hai câu đúng");
      assert.ok(refused > 0);
      assert.equal(c.snapshot()!.call.left, 0);
      const real = playRound(m, { ...orders, cmds: JSON.parse(JSON.stringify(c.commands)) });
      assert.deepEqual(c.fight!.core, real.coreAfter);
      assert.notDeepEqual(playRound(m, { ...orders, cmds: [] }).coreAfter, real.coreAfter, "lệnh có tác dụng thật");
    }
  });

  test("bỏ qua: phần còn lại giao phó tướng, máy chủ nhận được lệnh ấy", () => {
    const c = new DuelController();
    c.setHomes([MINE, FOE]);
    const m = createMatch(MINE, FOE, 5, 0.6);
    c.begin(m, { ...autoOrders(m.sides[0], advise(m), 1), auto: false });
    for (let i = 0; i < 60; i++) c.tick(1 / 60);
    assert.ok(c.command("auto"));
    assert.deepEqual(c.commands, [{ at: c.fight!.n + 1, kind: "auto" }]);
  });

  test("tạm dừng thì trận đứng yên", () => {
    const c = new DuelController();
    const m = createMatch(MINE, FOE, 9, 0.7);
    c.setHomes([MINE, FOE]);
    c.begin(m, autoOrders(m.sides[0], advise(m), 1));
    for (let i = 0; i < 30; i++) c.tick(1 / 60);
    const t = c.fight!.t;
    c.setPaused(true);
    for (let i = 0; i < 30; i++) c.tick(1 / 60);
    assert.equal(c.fight!.t, t);
  });

  test("đổi nhà: tháp cũ giữ nguyên, tháp mới nổi bụi, tháp lên cấp loé sáng", () => {
    const c = new DuelController();
    c.setHomes([MINE, null]);
    assert.equal(c.fx.length, 0, "lần đầu hiện ra không nổ hiệu ứng");
    c.setHomes([home(3, 2, [{ slot: 0, kind: "cannon", level: 2 }, MINE.towers[1], { slot: 2, kind: "frost", level: 0 }]), null]);
    assert.deepEqual(c.fx.map((f) => f.ev.type).sort(), ["build", "upgrade"]);
    assert.deepEqual(c.game.towers.map((t) => t.pad), [0, 1, 2]);
  });

  test("bản đồ hai nhà không có cổng quái, có hai lâu đài; bản đồ thủ thành giữ như cũ", () => {
    assert.equal(gatesOf(DUEL_MAP).length, 0);
    assert.equal(homesOf(DUEL_MAP).length, 2);
    assert.equal(gatesOf(VALLEY).length, 1);
    assert.equal(homesOf(VALLEY).length, 1);
    assert.equal(torchSpots(DUEL_MAP).length, 4);
    assert.ok(curbStones(DUEL_MAP).length > 60);
    for (const { castle } of homesOf(DUEL_MAP)) {
      assert.ok(Math.abs(castle.x) < DUEL_MAP.width / 2 && Math.abs(castle.z) < DUEL_MAP.depth / 2);
      for (const p of PADS) assert.ok(Math.hypot(p.x - castle.x, p.z - castle.z) > 1.9, "lâu đài không đè bệ tháp");
      for (const list of decorPlacements(DUEL_MAP).values()) for (const d of list) assert.ok(Math.hypot(d.x - castle.x, d.z - castle.z) > 2, "cây, nhà không mọc xuyên lâu đài");
    }
  });
});
