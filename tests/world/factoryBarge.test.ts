/**
 * Cảnh sà lan (components/world/factory/factoryBargeRig.ts — B4): giải mã khung Worker, nội suy theo tick, hướng mũi, nhấp nhô tắt khi
 * giảm chuyển động, đèn ≤ 1 Hz, chỗ xếp kiện, trục luồng, phao viền luồng, đèn tín hiệu quay mặt về phía sà lan tới; khung thật từ lõi.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { BARGE_STEP, ITEM, KIND } from "@/lib/world/factory/defs";
import { FactorySim } from "@/lib/world/factory/sim";
import { barge, dock, laneRoute, place, route } from "@/lib/world/factory/layoutKit";
import { BST, rs4Frame } from "@/lib/world/factory/rs4";
import { bargeAt, bargeLamp, bob, buoyEdges, crateSlots, headingOf, laneAxis, readWater, signalYaw, turnToward } from "@/components/world/factory/factoryBargeRig";

test("khung thật từ lõi: đọc đúng số sà lan, vị trí trong ô luồng, đèn có mặt", () => {
  const s = new FactorySim(28, 13, { ruleset: 2, rs4: true });
  for (let y = 0; y < 13; y++) for (let x = 6; x <= 21; x++) s.setTerrain(x, y, { water: true, h: 0 });
  for (const c of [
    { k: "place" as const, x: 1, y: 4, kind: KIND.SOURCE, dir: 0 as const, p0: ITEM.CRATE, p1: 3600, locked: true },
    { k: "place" as const, x: 22, y: 6, kind: KIND.SINK, dir: 0 as const, p0: ITEM.CRATE, p1: 0, locked: true },
    ...route([[2, 4], [4, 4]]),
    place(5, 4, KIND.CHEST, 0, 24),
    dock(6, 4, 2, 0),
    ...laneRoute([[7, 4], [20, 4], [20, 6]]),
    dock(21, 6, 0, 1),
    { k: "place" as const, x: 14, y: 5, kind: KIND.SIGNAL, dir: 0 as const, p0: 0 },
    barge(7, 3),
  ])
    assert.ok(s.setup(c).ok);
  s.run(500);
  const w = readWater(rs4Frame(s));
  assert.equal(w.barges.length, 1);
  const b = w.barges[0];
  assert.ok(b.x0 >= 6 && b.x0 <= 21 && b.y0 >= 3 && b.y0 <= 6);
  assert.ok(w.red.has(s.entAt(14, 5)));
  assert.equal(readWater(null).barges.length, 0);
});

test("nội suy: đứng yên giữ ô; đang đi tiến đều theo BARGE_STEP và kẹp [0, 1]", () => {
  const b = { id: 1, x0: 3, y0: 4, x1: 4, y1: 4, t0: 100, n: 5, st: BST.MOVE, phase: 1, wait: 0 };
  assert.deepEqual(bargeAt({ ...b, t0: -1 }, 120), { gx: 3, gy: 4, u: 0 });
  assert.equal(bargeAt(b, 100 + BARGE_STEP / 2).gx, 3.5);
  assert.equal(bargeAt(b, 1000).gx, 4);
  assert.equal(bargeAt(b, 50).gx, 3);
});

test("hướng mũi + quay êm theo đường ngắn trên vòng tròn", () => {
  assert.equal(headingOf(0, 0), null);
  assert.equal(headingOf(1, 0), 0);
  assert.ok(Math.abs(headingOf(0, 1)! + Math.PI / 2) < 1e-9, "Nam (lưới +y = thế giới +z) → −π/2");
  const t = turnToward(Math.PI - 0.1, -Math.PI + 0.1, 0.05);
  assert.ok(t > Math.PI - 0.1, "đi qua ±π chứ không quay ngược cả vòng");
});

test("nhấp nhô nhỏ, tắt khi giảm chuyển động; đèn chờ / kẹt nhịp ≤ 1 Hz, đèn đứng khi giảm chuyển động", () => {
  for (let t = 0; t < 10; t += 0.37) {
    const o = bob(t, 7, false, true);
    assert.ok(Math.abs(o.dy) < 0.05 && Math.abs(o.roll) < 0.06 && Math.abs(o.pitch) < 0.04);
  }
  assert.deepEqual(bob(3, 7, true), { dy: 0, roll: 0, pitch: 0 });
  // nhịp 1 Hz: giá trị lặp lại sau 1 s
  const a = bargeLamp(BST.SIGNAL, 0.3, false, false)[0];
  assert.ok(Math.abs(a - bargeLamp(BST.SIGNAL, 1.3, false, false)[0]) < 1e-9);
  assert.equal(bargeLamp(BST.BLOCKED, 0.1, true, true)[0], bargeLamp(BST.BLOCKED, 0.6, true, true)[0]);
  assert.notDeepEqual(bargeLamp(BST.MOVE, 0, false, false), bargeLamp(BST.DOCK, 0, false, false));
});

test("kiện trên khoang: đúng số (≤ 12), không trùng chỗ; trục luồng; phao chỉ ở mép ngoài, thưa; đèn quay về phía sà lan tới", () => {
  assert.equal(crateSlots(0).length, 0);
  assert.equal(crateSlots(12).length, 12);
  assert.equal(crateSlots(40).length, 12);
  assert.equal(new Set(crateSlots(12).map(([x, z]) => `${x},${z}`)).size, 12);
  assert.equal(laneAxis((dx) => dx !== 0), 0);
  assert.equal(laneAxis((dx, dy) => dy !== 0), 1);
  const lane = new Set(["4,2", "5,2", "6,2"]);
  const isLane = (x: number, y: number) => lane.has(`${x},${y}`);
  assert.deepEqual(buoyEdges(4, 2, isLane).sort(), [1, 2, 3], "đầu luồng: mép Bắc / Nam (x chẵn) + Tây");
  assert.deepEqual(buoyEdges(5, 2, isLane), [], "x lẻ ở giữa: thưa, không phao");
  // đèn hướng Đông chặn sà lan đi sang Đông → mặt đèn nhìn về Tây (yaw = −π)
  assert.ok(Math.abs(signalYaw(0) + Math.PI) < 1e-9);
  assert.ok(Math.abs(signalYaw(2)) < 1e-9);
});
