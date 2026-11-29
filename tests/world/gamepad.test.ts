import { test } from "node:test";
import assert from "node:assert/strict";
import { BTN, BTN_NAMES, GLYPH, PAD_BINDS, RUN_AT, buttonEdges, hintFor, lookCurve, navDirOf, navSteps, padAction, padHint, radialDeadzone, rumbleOf, spatialPick, stepIndex, stickToLook, stickToMove, triggerHeld } from "@/lib/world/gamepad";

const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

test("tay cầm: bảng nút — mỗi nút một hành động mỗi khu, nhãn hai thứ tiếng, ký hiệu đủ", () => {
  for (const expanse of [false, true]) {
    const seen = new Set<string>();
    for (const b of PAD_BINDS.filter((p) => (expanse ? !p.noExpanse : !p.expanse))) {
      assert.ok(!seen.has(b.btn), `${b.btn} trùng (expanse=${expanse})`);
      seen.add(b.btn);
    }
  }
  for (const b of PAD_BINDS) assert.ok(b.label.en && b.label.vi, b.id);
  for (const n of BTN_NAMES) assert.ok(GLYPH[n], n);
  // bố cục yêu cầu
  assert.equal(padAction("A", false), "jump");
  assert.equal(padAction("B", false), "dodge");
  assert.equal(padAction("X", false), "interact");
  assert.equal(padAction("Y", false), "ping");
  assert.equal(padAction("LT", false), "grapple");
  assert.equal(padAction("RT", false), "attack");
  assert.equal(padAction("RT", true), "mine");
  assert.equal(padAction("RB", false), "weapon");
  assert.equal(padAction("RB", true), "hotbarNext");
  assert.equal(padAction("START", false), "menu");
  assert.equal(padAction("BACK", true), "help");
});

test("tay cầm: gợi ý theo thiết bị", () => {
  assert.equal(padHint("interact"), "Ⓧ");
  assert.equal(padHint("look"), "RS");
  assert.equal(padHint("labels"), null);
  assert.equal(padHint("craft", true), "D←");
  assert.equal(hintFor("interact", "pad", "F"), "Ⓧ");
  assert.equal(hintFor("interact", "kb", "F"), "F");
  assert.equal(hintFor("interact", "touch", "F"), "F");
  assert.equal(hintFor("labels", "pad", "L"), "L");
});

test("vùng chết tròn: trong vùng = 0, ngoài vùng co giãn liên tục 0…1, giữ hướng", () => {
  assert.deepEqual(radialDeadzone(0.1, 0.05, 0.15), [0, 0]);
  assert.deepEqual(radialDeadzone(Number.NaN, 0, 0.15), [0, 0]);
  const [x0] = radialDeadzone(0.1501, 0, 0.15);
  assert.ok(x0 > 0 && x0 < 0.001, "không nhảy ở mép vùng chết");
  const [x1, y1] = radialDeadzone(1, 0, 0.15);
  assert.ok(near(x1, 1) && y1 === 0);
  const [dx, dy] = radialDeadzone(0.6, 0.8, 0.2); // |v| = 1
  assert.ok(near(Math.hypot(dx, dy), 1));
  assert.ok(near(dy / dx, 0.8 / 0.6), "giữ hướng");
  // cần chéo vượt 1 (cần vuông) bị kẹp
  assert.ok(Math.hypot(...radialDeadzone(1, 1, 0.1)) <= 1 + 1e-9);
});

test("cần trái → đi: y đảo dấu (đẩy lên = đi tới), đẩy hết = chạy", () => {
  assert.deepEqual(stickToMove(0, 0.05, 0.15), { x: 0, y: 0, run: false });
  const f = stickToMove(0, -1, 0.15);
  assert.ok(near(f.y, 1) && f.x === 0 && f.run);
  const half = stickToMove(0.5, 0, 0.15);
  assert.ok(half.x > 0 && !half.run);
  assert.ok(stickToMove(RUN_AT + 0.05, 0, 0).run);
});

test("cần phải → xoay: đường cong giữ dấu, tỉ lệ theo dt, dt lớn bị kẹp", () => {
  assert.equal(lookCurve(-0.5), -0.25);
  assert.equal(lookCurve(1), 1);
  assert.equal(lookCurve(2), 1);
  const [a] = stickToLook(1, 0, 0.1, 1 / 60);
  const [b] = stickToLook(1, 0, 0.1, 1 / 30);
  assert.ok(a > 0 && near(b, 2 * a));
  const [c] = stickToLook(1, 0, 0.1, 5);
  assert.ok(near(c, stickToLook(1, 0, 0.1, 0.1)[0]), "khung giật dài không quay vọt");
  assert.deepEqual(stickToLook(0.05, 0.05, 0.1, 1 / 60), [0, 0]);
  const [, up] = stickToLook(0, -1, 0.1, 1 / 60);
  assert.ok(up < 0, "đẩy lên = như rê chuột lên");
});

test("cò có trễ + cạnh nút", () => {
  assert.equal(triggerHeld(false, 0.5), false);
  assert.equal(triggerHeld(false, 0.6), true);
  assert.equal(triggerHeld(true, 0.4), true, "trong vùng trễ vẫn giữ");
  assert.equal(triggerHeld(true, 0.3), false);
  const A = 1 << BTN.A;
  const B = 1 << BTN.B;
  assert.deepEqual(buttonEdges(0, A | B), { down: ["A", "B"], up: [] });
  assert.deepEqual(buttonEdges(A | B, B), { down: [], up: ["A"] });
  assert.deepEqual(buttonEdges(A, A), { down: [], up: [] });
});

test("điều hướng menu: lặp khi giữ, bước vòng, chọn ô theo hướng", () => {
  assert.equal(navSteps(0), 1);
  assert.equal(navSteps(379), 1);
  assert.equal(navSteps(380), 2);
  assert.equal(navSteps(380 + 110 * 3), 5);
  assert.equal(stepIndex(3, -1, 1), 0);
  assert.equal(stepIndex(3, -1, -1), 2);
  assert.equal(stepIndex(3, 2, 1), 0);
  assert.equal(stepIndex(0, 0, 1), -1);
  // lưới 2 cột: (0,0) (100,0) / (0,50) (100,50)
  const cells = [
    { x: 100, y: 0, w: 80, h: 40 },
    { x: 0, y: 50, w: 80, h: 40 },
    { x: 100, y: 50, w: 80, h: 40 },
  ];
  const from = { x: 0, y: 0, w: 80, h: 40 };
  assert.equal(spatialPick(from, cells, "right"), 0);
  assert.equal(spatialPick(from, cells, "down"), 1, "xuống: ô thẳng hàng thắng ô chéo");
  assert.equal(spatialPick(from, cells, "up"), -1);
  assert.equal(spatialPick(from, cells, "left"), -1);
  assert.equal(navDirOf(true, false, false, false, 0, 0), "up");
  assert.equal(navDirOf(false, false, false, false, 0.3, 0.2), null);
  assert.equal(navDirOf(false, false, false, false, -0.9, 0.2), "left");
  assert.equal(navDirOf(false, false, false, false, 0.1, 0.8), "down");
});

test("rung: mẫu navigator.vibrate → thời gian + cường độ hợp lệ", () => {
  assert.deepEqual(rumbleOf(0), { duration: 0, strong: 0, weak: 0.3 });
  const r = rumbleOf([30, 40, 30]);
  assert.equal(r.duration, 60);
  assert.ok(r.strong > 0 && r.strong <= 1 && r.weak > 0 && r.weak <= 1);
  assert.equal(rumbleOf(5000).duration, 400);
});
