/**
 * B5 · cảnh cửa phóng (components/world/factory/factoryOrbitRig.ts — số học thuần của FactoryOrbit.tsx): giải mã khung `launch` THẬT
 * từ lõi, cung bay của khoang, màu vòng cuộn (nạp / chớp khi phóng / hoãn), chớp bão ≤ 3 lần / s + giảm chuyển động.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ITEM, KIND, LAUNCH_SPEC, TPS } from "@/lib/world/factory/defs";
import { FactorySim, type Command } from "@/lib/world/factory/sim";
import { route } from "@/lib/world/factory/layoutKit";
import { MISS, rs5Frame } from "@/lib/world/factory/rs5";
import { catcher, launch } from "@/lib/world/factory/levels5";
import { capsuleAt, coilCharge, coilColor, readOrbit, stormFlash, yawOfDir, type LauncherView } from "@/components/world/factory/factoryOrbitRig";

const lk = (c: Command): Command => ({ ...(c as object), locked: true }) as Command;

function sim() {
  const s = new FactorySim(30, 9, { ruleset: 2, rs5: { faults: [{ x0: 10, y0: 0, x1: 17, y1: 8, from: 200 * TPS, to: 220 * TPS }] } });
  for (let y = 0; y < 9; y++) for (let x = 10; x <= 17; x++) s.setTerrain(x, y, { water: true, h: 0 });
  for (const c of [lk({ k: "place", x: 1, y: 4, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: 120 * 60 }), lk({ k: "place", x: 22, y: 4, kind: KIND.SINK, dir: 0, p0: ITEM.CRATE, p1: 0 }), ...route([[2, 4], [7, 4]]), launch(8, 4, 0, true), catcher(18, 4, 0), ...route([[19, 4], [21, 4]])])
    assert.ok(s.setup(c).ok);
  return s;
}

test("khung thật: cửa phóng ngắm đúng bệ đón, phễu ≤ sức chứa, khoang bay từ cửa tới bệ; vùng bão hiện trước 5 s và khi đang bão", () => {
  const s = sim();
  let seenFlight = false;
  for (let k = 0; k < 400 && !seenFlight; k++) {
    s.step();
    const o = readOrbit(rs5Frame(s));
    assert.equal(o.launchers.length, 1);
    const l = o.launchers[0];
    assert.deepEqual([l.x, l.y, l.tx, l.ty, l.cap], [8, 4, 18, 4, LAUNCH_SPEC[1].n]);
    assert.ok(l.hop >= 0 && l.hop <= l.cap);
    if (o.flights.length) {
      seenFlight = true;
      const f = o.flights[0];
      assert.deepEqual([f.x0, f.y0, f.x1, f.y1], [8, 4, 18, 4]);
      assert.ok(f.n > 0 && f.land > f.t0);
    }
  }
  assert.ok(seenFlight);
  s.run(196 * TPS - s.tick);
  assert.equal(readOrbit(rs5Frame(s)).storms.length, 1, "báo trước 5 s");
  s.run(10 * TPS);
  assert.equal(readOrbit(rs5Frame(s)).storms.length, 1, "đang bão");
  s.run(30 * TPS);
  assert.equal(readOrbit(rs5Frame(s)).storms.length, 0, "bão tan");
  assert.equal(readOrbit(null).launchers.length, 0);
});

test("cung bay: đi từ cửa tới bệ, cao nhất giữa đường, góc chúc đổi dấu", () => {
  const f = { x0: 8, y0: 4, x1: 18, y1: 4, t0: 100, land: 140, n: 15 };
  const a = capsuleAt(f, 100);
  const m = capsuleAt(f, 120);
  const b = capsuleAt(f, 140);
  assert.deepEqual([a.gx, b.gx], [8, 18]);
  assert.ok(m.h > a.h && m.h > b.h);
  assert.ok(a.pitch > 0 && b.pitch < 0 && Math.abs(m.pitch) < 1e-9);
  assert.equal(capsuleAt(f, 9999).u, 1);
});

test("vòng cuộn: sáng theo phễu, chớp ngắn khi phóng, cam khi bị hoãn (không nhấp nháy), xám khi chưa ngắm", () => {
  const base: LauncherView = { id: 1, x: 0, y: 0, tx: 5, ty: 0, hop: 3, cap: 6, next: 10, fired: -1, missed: -1, why: MISS.NONE };
  assert.equal(coilCharge(base), 0.5);
  const lo = coilColor({ ...base, hop: 0 }, 1000, 120);
  const hi = coilColor({ ...base, hop: 6 }, 1000, 120);
  assert.ok(hi[1] > lo[1] && hi[2] > lo[2]);
  const flash = coilColor({ ...base, fired: 998 }, 1000, 120);
  assert.ok(flash[0] > 2, "chớp trắng ngọc");
  assert.deepEqual(coilColor({ ...base, fired: 980 }, 1000, 120), coilColor(base, 1000, 120), "chớp chỉ một lần (< 0,45 s)");
  const held = coilColor({ ...base, missed: 990, why: MISS.STORM }, 1000, 120);
  assert.ok(held[0] > held[1] && held[0] > held[2]);
  assert.deepEqual(coilColor({ ...base, missed: 990, why: MISS.STORM }, 1050, 120), held, "đứng, không nháy");
  assert.deepEqual(coilColor({ ...base, tx: -1 }, 1000, 120), [0.25, 0.27, 0.3]);
});

test("chớp bão ≤ 3 lần / s, giảm chuyển động = 0; hướng mẫu theo dir", () => {
  let flashes = 0;
  let prev = 0;
  for (let i = 0; i <= 1000; i++) {
    const v = stormFlash(i / 100, 0, false);
    if (v > 0 && prev === 0) flashes++;
    prev = v;
  }
  assert.ok(flashes <= 30 && flashes >= 10, `${flashes} lần / 10 s`);
  for (let i = 0; i < 100; i++) assert.equal(stormFlash(i / 7, 2, true), 0);
  assert.equal(yawOfDir(0), 0);
  assert.ok(Math.abs(yawOfDir(1) + Math.PI / 2) < 1e-9);
});
