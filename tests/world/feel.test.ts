import { test } from "node:test";
import assert from "node:assert/strict";
import { COYOTE_MS, JUMP_BUF_MS, bufferJump, coyoteOk, feelGrounded, feelJumped, fovPunch, hitstopMs, newJumpFeel, shakeAmp, shakeNoise, squashY, stepVel, takeBufferedJump, traumaDecay } from "@/lib/world/feel";

test("coyote time: rời mép ≤ 100 ms vẫn nhảy được, quá thì không, đã nhảy thì không nhảy lần nữa", () => {
  assert.equal(COYOTE_MS, 100);
  const j = newJumpFeel();
  feelGrounded(j, 1000);
  assert.ok(coyoteOk(j, 1050));
  assert.ok(coyoteOk(j, 1100));
  assert.ok(!coyoteOk(j, 1101));
  feelJumped(j, 1060);
  assert.ok(!coyoteOk(j, 1080), "đã nhảy kể từ lần chạm đất cuối");
  feelGrounded(j, 2000);
  assert.ok(coyoteOk(j, 2010), "chạm đất lại → có coyote mới");
});

test("nhớ lệnh nhảy: bấm ≤ 120 ms trước khi chạm đất → nhảy, sớm hơn thì bỏ, chỉ dùng một lần", () => {
  assert.equal(JUMP_BUF_MS, 120);
  const j = newJumpFeel();
  assert.ok(!takeBufferedJump(j, 500), "không bấm gì");
  bufferJump(j, 1000);
  assert.ok(takeBufferedJump(j, 1120));
  assert.ok(!takeBufferedJump(j, 1121), "đã dùng");
  bufferJump(j, 2000);
  assert.ok(!takeBufferedJump(j, 2121), "bấm quá sớm (121 ms)");
  bufferJump(j, 3000);
  feelJumped(j, 3010);
  assert.ok(!takeBufferedJump(j, 3050), "đã nhảy bằng cách khác → xoá lệnh nhớ");
});

test("gia tốc: đạt tốc độ đích nhanh, hãm nhanh hơn tăng tốc, không bao giờ vượt đích", () => {
  const o = { x: 0, z: 0 };
  let vx = 0;
  let t = 0;
  while (vx < 7 * 0.95 && t < 1) {
    stepVel(vx, 0, 7, 0, 1 / 60, o);
    assert.ok(o.x <= 7 + 1e-9, "không vượt");
    vx = o.x;
    t += 1 / 60;
  }
  assert.ok(t > 0.08 && t < 0.22, `tăng tốc lên 95 % trong ${t.toFixed(3)} s`);
  // tăng tốc "đạp" mạnh lúc đầu: bước đầu lớn hơn bước gần cuối
  const first = stepVel(0, 0, 7, 0, 1 / 60, o).x;
  const late = stepVel(6, 0, 7, 0, 1 / 60, o).x - 6;
  assert.ok(first > late);
  let s = 7;
  let td = 0;
  while (s > 0 && td < 1) {
    s = stepVel(s, 0, 0, 0, 1 / 60, o).x;
    assert.ok(s >= 0, "hãm không đảo chiều");
    td += 1 / 60;
  }
  assert.ok(td < t + 0.02 && td < 0.2, `dừng hẳn trong ${td.toFixed(3)} s`);
  // đổi hướng gấp: dùng gia tốc quay đầu (lớn nhất)
  const turn = stepVel(7, 0, -7, 0, 1 / 60, o).x;
  assert.ok(7 - turn > first, "quay đầu dứt khoát hơn tăng tốc từ đứng yên");
  assert.deepEqual(stepVel(1, 2, 1, 2, 0.016, o), { x: 1, z: 2 });
});

test("rung kiểu trauma: giảm tuyến tính, biên độ = trauma² × thanh chỉnh, giảm chuyển động còn 25 %", () => {
  assert.equal(traumaDecay(1, 0.25, 1.6), 0.6);
  assert.equal(traumaDecay(0.1, 1), 0);
  let t = 1;
  let n = 0;
  while (t > 0 && n < 200) {
    t = traumaDecay(t, 1 / 60);
    n++;
  }
  assert.ok(n > 30 && n < 45, `hết rung sau ${n} khung`);
  assert.equal(shakeAmp(0.5, 1, false), 0.25);
  assert.equal(shakeAmp(0.5, 0.5, false), 0.125);
  assert.equal(shakeAmp(1, 1, true), 0.25);
  assert.equal(shakeAmp(2, 3, false), 1, "kẹp");
  assert.equal(shakeAmp(1, 0, false), 0, "thanh chỉnh 0 = không rung");
  for (let k = 0; k < 100; k++) assert.ok(Math.abs(shakeNoise(k * 0.013, 2)) <= 1);
  assert.ok(Math.abs(shakeNoise(1, 1) - shakeNoise(1 + 1 / 240, 1)) < 0.25, "nhiễu mượt: khung kề nhau không nhảy vọt");
});

test("khựng hình 40–80 ms, đẩy FOV khi lướt, co giãn khi nhảy / tiếp đất", () => {
  assert.equal(hitstopMs(false), 40);
  assert.equal(hitstopMs(false, true), 55);
  assert.equal(hitstopMs(true), 80);
  assert.equal(fovPunch(-1, 5), 0);
  assert.equal(fovPunch(60, 5), 5);
  assert.ok(fovPunch(200, 5) > 0 && fovPunch(200, 5) < 5);
  assert.equal(fovPunch(320, 5), 0);
  assert.equal(squashY(1000, -1e9, -1e9, 1), 1, "không có gì");
  assert.ok(squashY(1010, 1000, -1e9, 0) > 1.1, "vừa nhảy → kéo dài");
  assert.equal(squashY(1200, 1000, -1e9, 0), 1, "hết 180 ms");
  assert.ok(Math.abs(squashY(2000, 1000, 2000, 1) - 0.8) < 1e-9, "tiếp đất mạnh → ép 20 %");
  assert.ok(squashY(2000 + 160, 1000, 2000, 1) > 1, "nảy lại vượt nhẹ");
  assert.equal(squashY(2240, 1000, 2000, 1), 1);
});
