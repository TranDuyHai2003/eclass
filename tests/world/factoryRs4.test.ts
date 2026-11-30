/**
 * Bộ luật 4 (lib/world/factory/rs4.ts — B4 đường thuỷ): cờ luật, đặt trên nước, chu kỳ sà lan = công thức, luật rời bến, khoá khối
 * (đèn có hướng), kẹt đối đầu được phát hiện, đèn xích giữ cả tuyến, ngủ = không ngủ, ảnh chụp giữa chừng chạy tiếp y hệt, bảo toàn
 * món (hàng trên sà lan tính là "trong công trình"), không gỡ ô dưới sà lan.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { BARGE_CAP, BARGE_STEP, DOCK_TICKS, ITEM, KIND, type Dir } from "@/lib/world/factory/defs";
import { FactorySim, type Command } from "@/lib/world/factory/sim";
import { barge, dock, laneRoute, place, route, signal } from "@/lib/world/factory/layoutKit";
import { BST } from "@/lib/world/factory/rs4";

const lk = (c: Command): Command => ({ ...(c as object), locked: true }) as Command;
const src = (x: number, y: number, dir: Dir, perMin: number) => lk({ k: "place", x, y, kind: KIND.SOURCE, dir, p0: ITEM.CRATE, p1: perMin * 60 });
const sink = (x: number, y: number) => lk({ k: "place", x, y, kind: KIND.SINK, dir: 0, p0: ITEM.CRATE, p1: 0 });

/** biển x ∈ [6, 21], đất hai bên; nguồn (1,4) → kho (5,4) → bến bốc (6,4); bến dỡ (21,6) → bến nhận (22,6) */
function bay(perMin: number, o: { noSleep?: boolean; rs4?: boolean } = {}) {
  const s = new FactorySim(28, 13, { ruleset: 2, rs4: o.rs4 ?? true, noSleep: o.noSleep });
  for (let y = 0; y < 13; y++) for (let x = 6; x <= 21; x++) s.setTerrain(x, y, { water: true, h: 0 });
  for (const c of [src(1, 4, 0, perMin), sink(22, 6), ...route([[2, 4], [4, 4]]), place(5, 4, KIND.CHEST, 0, 24)]) assert.ok(s.setup(c).ok);
  return s;
}
const line = (secs = 0): Command[] => [dock(6, 4, 2, 0, secs), ...laneRoute([[7, 4], [20, 4], [20, 6]]), dock(21, 6, 0, 1)];
const setupAll = (s: FactorySim, cmds: Command[]) => {
  for (const c of cmds) {
    const r = s.setup(c);
    assert.ok(r.ok, `${JSON.stringify(c)} → ${r.err}`);
  }
};
const got = (s: FactorySim, x: number, y: number) => s.got[s.entAt(x, y) * 13 + ITEM.CRATE];

test("cờ luật: không rs4 → loại 18–21 bị từ chối; rs4: chỉ đặt trên nước, đất → 'dry'", () => {
  const s2 = bay(24, { rs4: false });
  assert.equal(s2.setup(laneRoute([[8, 2], [8, 2]], false, 0)[0]).err, "ruleset");
  assert.equal(s2.x4, null);
  const s = bay(24);
  assert.equal(s.setup({ k: "place", x: 3, y: 2, kind: KIND.LANE, dir: 0 }).err, "dry");
  assert.equal(s.setup({ k: "place", x: 9, y: 2, kind: KIND.BELT, dir: 0 }).err, "water");
  assert.ok(s.setup({ k: "place", x: 9, y: 2, kind: KIND.LANE, dir: 0 }).ok);
  // kéo luồng một chiều qua luồng cũ = đổi chiều (như băng)
  assert.ok(s.setup({ k: "place", x: 9, y: 2, kind: KIND.LANE, dir: 1, p0: 1 }).ok);
  assert.equal(s.p0[s.entAt(9, 2)], 1);
});

test("chu kỳ một sà lan = 2·quãng / tốc độ + bốc + dỡ → thông lượng 12 / chu kỳ (kho luôn đủ hàng)", () => {
  const s = bay(240);
  setupAll(s, [...line(), barge(7, 3)]);
  s.run(2400);
  const a = got(s, 22, 6);
  s.run(3600);
  const perMin = ((got(s, 22, 6) - a) / 3600) * 1200;
  // quãng bốc (6,4) → dỡ (21,6): 15 + 2 = 17 ô mỗi chiều; bốc / dỡ 12 món × DOCK_TICKS
  const cycle = 2 * 17 * BARGE_STEP + 2 * BARGE_CAP * DOCK_TICKS;
  const want = (BARGE_CAP / cycle) * 1200;
  assert.ok(Math.abs(perMin - want) < 1.5, `đo ${perMin.toFixed(2)} vs công thức ${want.toFixed(2)}`);
});

test("luật rời bến: chờ đầy giữ sà lan tới 12 kiện; theo giờ 5 s rời khi còn vơi", () => {
  const full = bay(24);
  setupAll(full, [...line(0), barge(7, 3)]);
  const timed = bay(24);
  setupAll(timed, [...line(5), barge(7, 3)]);
  full.run(4800);
  timed.run(4800);
  const fx = full.x4!;
  const tx = timed.x4!;
  assert.ok(fx.trips > 0 && tx.trips > 0);
  assert.equal(fx.shipped / fx.trips, BARGE_CAP, "chờ đầy → mọi chuyến 12 kiện");
  assert.ok(tx.shipped / tx.trips < BARGE_CAP, "theo giờ → chuyến vơi");
  assert.ok(tx.trips > fx.trips, "theo giờ → nhiều chuyến hơn");
});

test("hai sà lan đối đầu trên một làn → KẸT (vòng chờ) được phát hiện, giao về 0", () => {
  const s = bay(120);
  setupAll(s, [...line(), barge(7, 3), barge(19, 5)]);
  s.run(6000);
  const x = s.x4!;
  assert.ok(x.stuck, "đang kẹt");
  assert.ok(x.stuckAt > 0);
  const a = got(s, 22, 6);
  s.run(1200);
  assert.equal(got(s, 22, 6), a, "kẹt → không giao thêm");
  assert.ok(x.barges.every((b) => b.st === BST.BLOCKED || b.st === BST.SIGNAL));
});

/** eo một làn (x 12..17, y = 7) giữa hai vịnh; vịnh tách làn ra / vào một chiều; đèn có hướng ở hai miệng eo */
function strait(withSignals: boolean, chain = false, o: { noSleep?: boolean } = {}) {
  const s = new FactorySim(30, 15, { ruleset: 2, rs4: true, noSleep: o.noSleep });
  for (let y = 0; y < 15; y++) for (let x = 6; x <= 23; x++) s.setTerrain(x, y, { water: true, h: 0 });
  for (let y = 0; y < 15; y++) for (let x = 12; x <= 17; x++) if (y !== 7) s.setTerrain(x, y, { water: false, land: false, h: 3 });
  const sig = (x: number, y: number, d: Dir) => (withSignals ? signal(x, y, d, chain) : { k: "place" as const, x, y, kind: KIND.LANE as never, dir: d, p0: 0 });
  setupAll(s, [
    src(1, 7, 0, 60),
    sink(24, 7),
    ...route([[2, 7], [4, 7]]),
    place(5, 7, KIND.CHEST, 0, 24),
    dock(6, 7, 2, 0),
    ...laneRoute([[7, 7], [10, 7]], true, 0),
    sig(11, 7, 0),
    ...laneRoute([[12, 7], [17, 7]]),
    sig(18, 7, 2),
    ...laneRoute([[18, 8], [23, 8]], true, 3),
    dock(23, 7, 0, 1),
    ...laneRoute([[22, 7], [19, 7]], true, 2),
    ...laneRoute([[11, 6], [6, 6]], true, 1),
    barge(8, 8),
    barge(9, 8),
  ]);
  return s;
}

test("đèn khối có hướng + tách làn ở vịnh: không kẹt, hai sà lan thay nhau qua eo; bỏ đèn → kẹt trong eo", () => {
  const ok = strait(true);
  ok.run(9600);
  assert.equal(ok.x4!.stuckTicks, 0, "có đèn → không kẹt");
  assert.ok(ok.x4!.sigWait > 0, "có lúc chờ đèn đỏ");
  assert.ok(got(ok, 24, 7) > 200);
  const bad = strait(false);
  bad.run(9600);
  assert.ok(bad.x4!.stuckTicks > 0, "không đèn → kẹt");
});

test("đèn xích: giữ MỌI khối tới bến đích (đặt chỗ nguyên tuyến) — trước khi vào eo đã giữ cả vịnh bên kia", () => {
  const s = strait(true, true);
  let seen = false;
  for (let t = 0; t < 6000 && !seen; t++) {
    s.step();
    for (const b of s.x4!.barges) if (b.held.length >= 2) seen = true;
  }
  assert.ok(seen, "có lúc một sà lan giữ ≥ 2 khối");
});

test("ngủ = không ngủ (băm từng 100 tick) + ảnh chụp giữa chừng chạy tiếp y hệt (cả lúc lớp luồng vừa đổi)", () => {
  const a = strait(true);
  const b = strait(true, false, { noSleep: true });
  for (let k = 0; k < 40; k++) {
    a.run(100);
    b.run(100);
    assert.equal(a.hash(), b.hash(), `lệch ở tick ${a.tick}`);
  }
  const snap = JSON.parse(JSON.stringify(a.snapshot()));
  const c = FactorySim.fromSnapshot(snap);
  assert.equal(c.hash(), a.hash());
  a.run(1500);
  c.run(1500);
  assert.equal(c.hash(), a.hash(), "chạy tiếp từ ảnh chụp");
  // lệnh đổi luồng ngay trước khi chụp (chưa dựng lại khối)
  setupAll(a, [laneRoute([[20, 12], [21, 12]])[0]]);
  const d = FactorySim.fromSnapshot(JSON.parse(JSON.stringify(a.snapshot())));
  a.run(800);
  d.run(800);
  assert.equal(d.hash(), a.hash(), "ảnh chụp lúc lớp luồng bẩn");
});

test("bảo toàn: đã phát = đã giao + trên băng + trong công trình (gồm hàng trên sà lan) + mất; gỡ ô sà lan mất đúng số hàng", () => {
  const s = bay(60);
  setupAll(s, [...line(), barge(7, 3)]);
  const check = () => {
    let created = 0;
    for (let e = 0; e < s.maxId; e++) if (s.kind[e] === KIND.SOURCE) created += s.crafts[e];
    const delivered = got(s, 22, 6);
    assert.equal(created, delivered + s.itemsOnBelts() + s.itemsInside() + s.lost, `tick ${s.tick}`);
  };
  for (let k = 0; k < 30; k++) {
    s.run(97);
    check();
  }
  // chờ tới lúc sà lan đang chở hàng rồi gỡ ô sà lan (sà lan ở xa ô gốc)
  for (let t = 0; t < 4000 && !(s.x4!.barges[0].n > 0 && s.x4!.barges[0].cur !== 3 * 28 + 7); t++) s.step();
  const n = s.x4!.barges[0].n;
  assert.ok(n > 0);
  const lost0 = s.lost;
  assert.ok(s.setup({ k: "remove", x: 7, y: 3 }).ok);
  assert.equal(s.lost - lost0, n);
  assert.equal(s.x4!.barges.length, 0);
  check();
});

test("không gỡ ô luồng đang có sà lan khác đứng / đi vào ('busy')", () => {
  const s = bay(60);
  setupAll(s, [...line(), barge(7, 3)]);
  for (let t = 0; t < 3000; t++) {
    s.step();
    const b = s.x4!.barges[0];
    // sà lan đứng hoặc đang đi vào ô luồng thường (không phải ô sà lan của nó)
    const c = b.nxt >= 0 ? b.nxt : b.cur;
    if (c !== 3 * 28 + 7 && s.kind[s.cell[c]] === KIND.LANE) {
      assert.equal(s.setup({ k: "remove", x: c % 28, y: Math.floor(c / 28) }).err, "busy");
      assert.ok(s.setup({ k: "remove", x: 12, y: 4 }).ok || b.cur === 4 * 28 + 12 || b.nxt === 4 * 28 + 12, "ô luồng trống vẫn gỡ được");
      return;
    }
    if (false) {
      assert.equal(s.setup({ k: "remove", x: b.cur % 28, y: Math.floor(b.cur / 28) }).err, "busy");
      return;
    }
  }
  assert.fail("không thấy sà lan đứng trên ô luồng thường");
});
