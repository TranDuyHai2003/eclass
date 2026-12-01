/**
 * Bộ luật 5 (lib/world/factory/rs5.ts — B5 Trạm Kinh Tuyến): cờ luật, đặt trên đất, thông lượng = N ÷ P, cửa sổ theo lịch TUYỆT ĐỐI,
 * tranh sàn đáp theo BCNN / ƯCLN, bão từ hoãn khoang theo vùng + thời gian, tầm bay, ngủ = không ngủ, ảnh chụp giữa chừng (có khoang
 * đang bay + bão) chạy tiếp y hệt, bảo toàn món (phễu / bệ đón / khoang tính là "trong công trình").
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATCH_COOL, FLIGHT_TICKS, ITEM, KIND, LAUNCH_SPEC, TPS, launchRate, type Dir } from "@/lib/world/factory/defs";
import { FactorySim, type Command } from "@/lib/world/factory/sim";
import { place, route } from "@/lib/world/factory/layoutKit";
import { MISS, launchTarget, nextWindow, rs5Frame, windowOpen, type Rs5Opts } from "@/lib/world/factory/rs5";
import { clashFreeGaps, launch, catcher } from "@/lib/world/factory/levels5";

const lk = (c: Command): Command => ({ ...(c as object), locked: true }) as Command;
const src = (x: number, y: number, dir: Dir, perMin: number) => lk({ k: "place", x, y, kind: KIND.SOURCE, dir, p0: ITEM.CRATE, p1: perMin * 60 });
const sink = (x: number, y: number) => lk({ k: "place", x, y, kind: KIND.SINK, dir: 0, p0: ITEM.CRATE, p1: 0 });
const MIN = 60 * TPS;

/** vực x ∈ [10, 17] (nước), đất hai bên; nguồn (1,4) → băng → cửa (8,4) ⇢ bệ đón (18,4) → băng → cảng (22,4) */
function gorge(perMin: number, o: { noSleep?: boolean; rs5?: boolean | Rs5Opts } = {}) {
  const s = new FactorySim(30, 9, { ruleset: 2, rs5: o.rs5 ?? true, noSleep: o.noSleep });
  for (let y = 0; y < 9; y++) for (let x = 10; x <= 17; x++) s.setTerrain(x, y, { water: true, h: 0 });
  for (const c of [src(1, 4, 0, perMin), sink(22, 4)]) assert.ok(s.setup(c).ok);
  return s;
}
const line = (big = false, phase = 0): Command[] => [...route([[2, 4], [7, 4]]), launch(8, 4, 0, big, phase), catcher(18, 4, 0), ...route([[19, 4], [21, 4]])];
const setupAll = (s: FactorySim, cmds: Command[]) => {
  for (const c of cmds) {
    const r = s.setup(c);
    assert.ok(r.ok, `${JSON.stringify(c)} → ${r.err}`);
  }
};
const got = (s: FactorySim, x: number, y: number) => s.got[s.entAt(x, y) * 13 + ITEM.CRATE];
const perMinOf = (s: FactorySim, x: number, y: number, warm: number, win: number) => {
  s.run(warm);
  const a = got(s, x, y);
  s.run(win);
  return ((got(s, x, y) - a) / win) * MIN;
};

test("cờ luật: không rs5 → loại 22–23 bị từ chối; rs5: chỉ đặt trên đất, pha ngoài chu kỳ → 'param'", () => {
  const s0 = new FactorySim(30, 9, { ruleset: 2 });
  assert.equal(s0.setup(launch(3, 3, 0)).err, "ruleset");
  assert.equal(s0.x5, null);
  const s = gorge(60);
  assert.equal(s.setup(catcher(12, 2, 0)).err, "water");
  assert.equal(s.setup(launch(3, 2, 0, false, LAUNCH_SPEC[0].period)).err, "param");
  assert.ok(s.setup(launch(3, 2, 0, true, LAUNCH_SPEC[1].period - 1)).ok);
  // người chơi chỉnh pha (config p1), không đổi cỡ (p0)
  assert.ok(s.setup({ k: "config", x: 3, y: 2, p1: 3 }).ok);
  assert.equal(s.p1[s.entAt(3, 2)], 3);
  assert.equal(s.setup({ k: "config", x: 3, y: 2, p0: 0 }).err, "param");
});

test("thông lượng = N ÷ P: cửa thường 60/phút, cửa lớn 90/phút (kho luôn đủ hàng)", () => {
  assert.equal(launchRate(0), 60);
  assert.equal(launchRate(1), 90);
  for (const big of [false, true]) {
    const s = gorge(240);
    setupAll(s, line(big));
    const r = perMinOf(s, 22, 4, 90 * TPS, 2 * MIN);
    assert.equal(r, launchRate(big ? 1 : 0), `big=${big}: đo ${r}`);
  }
});

test("cửa sổ theo lịch TUYỆT ĐỐI: mở ở t ≡ pha (mod chu kỳ), khoang đáp sau FLIGHT_TICKS", () => {
  const s = gorge(240);
  setupAll(s, line(false, 2));
  const e = s.entAt(8, 4);
  const P = LAUNCH_SPEC[0].period * TPS;
  for (const t of [2 * TPS, 2 * TPS + P, 2 * TPS + 5 * P]) assert.ok(windowOpen(s, e, t), `t=${t}`);
  for (const t of [0, 1, 2 * TPS + 1, P]) assert.ok(!windowOpen(s, e, t), `t=${t}`);
  assert.equal(nextWindow(s, e, 0), 2 * TPS);
  assert.equal(nextWindow(s, e, 2 * TPS), P);
  // chạy tới khi có khoang bay: tick đáp = tick phóng + FLIGHT_TICKS
  s.run(30 * TPS);
  const f = s.x5!.flights[0];
  if (f) assert.equal(f.land - f.t0, FLIGHT_TICKS);
  assert.ok(s.x5!.launches > 0 && s.x5!.landed > 0);
});

test("tầm bay: bệ đón ngoài tầm hoặc sát cửa (1 ô) không được ngắm → bỏ lỡ cửa sổ 'chưa ngắm'", () => {
  const s = gorge(60);
  setupAll(s, [...route([[2, 4], [7, 4]]), launch(8, 4, 0), catcher(9, 4, 0)]);
  assert.equal(launchTarget(s, s.entAt(8, 4)), -1);
  const far = gorge(60);
  setupAll(far, [...route([[2, 4], [5, 4]]), launch(6, 4, 0), catcher(18, 4, 0)]);
  assert.equal(launchTarget(far, far.entAt(6, 4)), -1, "12 ô > tầm 10 của cửa thường");
  far.run(20 * TPS);
  assert.ok(far.x5!.idle > 0 && far.x5!.launches === 0);
  assert.equal(far.x5!.info.get(far.entAt(6, 4))![3], MISS.NOTARGET);
  // cửa lớn tầm 16 thì tới
  const big = gorge(60);
  setupAll(big, [...route([[2, 4], [5, 4]]), launch(6, 4, 0, true), catcher(18, 4, 0)]);
  assert.equal(launchTarget(big, big.entAt(6, 4)), big.idx(18, 4));
});

/** hai cửa (Tây chu kỳ 6 s, Bắc chu kỳ 10 s) bắn vào MỘT bệ đón (14, 8) — bố cục màn 26 thu nhỏ */
function twoGates(phaseA: number, phaseB: number, cool?: number) {
  const s = new FactorySim(24, 16, { ruleset: 2, rs5: cool ? { cool } : true });
  setupAll(s, [src(1, 8, 0, 60), lk({ k: "place", x: 14, y: 0, kind: KIND.SOURCE, dir: 1, p0: ITEM.CRATE, p1: 90 * 60 }), sink(19, 8)]);
  setupAll(s, [...route([[2, 8], [5, 8]]), launch(6, 8, 0, false, phaseA), ...route([[14, 1], [14, 2]]), launch(14, 3, 1, true, phaseB), catcher(14, 8, 0), ...route([[15, 8], [18, 8]])]);
  return s;
}
test("tranh sàn đáp: chu kỳ 6 s và 10 s chung một bệ → trùng mỗi BCNN = 30 s khi độ lệch pha chẵn; lệch lẻ → không bao giờ", () => {
  const even = twoGates(0, 0);
  const at: number[] = [];
  let last = 0;
  for (let t = 0; t < 3 * MIN; t++) {
    even.step();
    if (even.x5!.collide > last) at.push(even.tick);
    last = even.x5!.collide;
  }
  assert.ok(at.length >= 4, `${at.length} lần`);
  for (let i = 1; i < at.length; i++) assert.equal(at[i] - at[i - 1], 30 * TPS);
  for (const d of [1, 3, 5]) {
    const odd = twoGates(0, d);
    odd.run(3 * MIN);
    assert.equal(odd.x5!.collide, 0, `lệch ${d} s`);
  }
  const two = twoGates(0, 2);
  two.run(3 * MIN);
  assert.ok(two.x5!.collide > 0, "lệch 2 s (chia hết cho ƯCLN 2) vẫn trùng");
  // dọn sàn 2 s: mọi độ lệch đều có lúc cách < 2 s
  const slow = twoGates(0, 1, 2 * CATCH_COOL);
  slow.run(3 * MIN);
  assert.ok(slow.x5!.collide > 0);
  // đối chiếu số học thuần (bài Sâu)
  assert.equal(clashFreeGaps(6, 10, 1), 5);
  assert.equal(clashFreeGaps(6, 9, 1), 6);
  assert.equal(clashFreeGaps(6, 10, 2), 0);
  assert.equal(clashFreeGaps(10, 10, 1), 9);
});

test("bão từ: khoang có đường bay cắt vùng bão bị hoãn trong [from, to), hết bão chạy lại; đường bay ngoài vùng không bị", () => {
  const storm = { x0: 10, y0: 3, x1: 17, y1: 5, from: 60 * TPS, to: 100 * TPS };
  const s = gorge(60, { rs5: { faults: [storm] } });
  setupAll(s, line());
  s.run(60 * TPS);
  const before = s.x5!.launches;
  s.run(40 * TPS);
  assert.equal(s.x5!.launches, before, "không phóng được trong bão");
  assert.ok(s.x5!.storm >= 6, `hoãn ${s.x5!.storm}`);
  assert.equal(rs5Frame(s)[2], 0, "bão đã tan (khung không còn vùng bão)");
  s.run(20 * TPS);
  assert.ok(s.x5!.launches > before, "hết bão phóng lại");
  // vùng bão ở hàng khác: không ảnh hưởng
  const off = gorge(60, { rs5: { faults: [{ ...storm, y0: 6, y1: 8 }] } });
  setupAll(off, line());
  off.run(120 * TPS);
  assert.equal(off.x5!.storm, 0);
});

test("ngủ = không ngủ (băm mỗi 97 tick) + ảnh chụp giữa chừng có khoang đang bay + bão chạy tiếp y hệt", () => {
  const opts: Rs5Opts = { faults: [{ x0: 10, y0: 0, x1: 17, y1: 8, from: 50 * TPS, to: 70 * TPS }] };
  const a = gorge(120, { rs5: opts });
  const b = gorge(120, { rs5: opts, noSleep: true });
  const cmds = line(true, 3);
  setupAll(a, cmds);
  setupAll(b, cmds);
  let snapped = false;
  for (let k = 0; k < 60; k++) {
    a.run(97);
    b.run(97);
    assert.equal(a.hash(), b.hash(), `tick ${a.tick}`);
    if (!snapped && a.x5!.flights.length) {
      snapped = true;
      const c = FactorySim.fromSnapshot(JSON.parse(JSON.stringify(a.snapshot())));
      assert.equal(c.hash(), a.hash());
      assert.equal(c.x5!.faults.length, 1);
      for (let j = 0; j < 20; j++) {
        a.run(53);
        c.run(53);
        b.run(53);
        assert.equal(c.hash(), a.hash(), `khôi phục, tick ${a.tick}`);
      }
    }
  }
  assert.ok(snapped, "đã chụp lúc có khoang đang bay");
});

test("bảo toàn: đã phát = đã giao + trên băng + trong công trình (phễu, bệ đón, khoang bay) + mất; gỡ bệ đón khi khoang đang bay → mất đúng số hàng", () => {
  const s = gorge(120);
  setupAll(s, line(true));
  const check = () => {
    let created = 0;
    for (let e = 0; e < s.maxId; e++) if (s.kind[e] === KIND.SOURCE) created += s.crafts[e];
    assert.equal(created, got(s, 22, 4) + s.itemsOnBelts() + s.itemsInside() + s.lost, `tick ${s.tick}`);
  };
  for (let k = 0; k < 30; k++) {
    s.run(61);
    check();
  }
  while (!s.x5!.flights.length) s.step();
  const inAir = s.x5!.flights.reduce((a, f) => a + f.it.length, 0);
  const q = s.x5!.q.get(s.entAt(18, 4))?.it.length ?? 0;
  const lost0 = s.lost;
  assert.ok(s.setup({ k: "remove", x: 18, y: 4 }).ok);
  s.run(FLIGHT_TICKS + 1);
  assert.equal(s.lost - lost0, inAir + q);
  check();
});
