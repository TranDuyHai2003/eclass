import { test } from "node:test";
import assert from "node:assert/strict";
import { CELL, DIR_X, DIR_Z, edgeKind, HALF } from "../../lib/world/archiveLayout";
import { checkKeypad, doorKey, FAMILIES, isKeypadDoor, keypadHint, keypadPuzzle, nearSealedDoor, solvedKey, type KeypadPuzzle } from "../../lib/world/archiveKeypad";

/** tính lại đáp số độc lập từ số liệu của bài */
function solve(p: KeypadPuzzle): number {
  const n = p.n;
  switch (p.family) {
    case "arith":
      return n[0] + (n[2] - 1) * n[1];
    case "mod":
      return (n[1] % n[0]) + 1;
    case "pow":
      return n[1];
    case "vec":
      return (n[0] + n[2]) * 10 + (n[1] + n[3]);
    case "comb": {
      let c = 0;
      for (let a = 1; a <= n[0]; a++) for (let b = a + 1; b <= n[0]; b++) c++;
      return c;
    }
    case "lcm": {
      for (let t = 1; ; t++) if (t % n[0] === 0 && t % n[1] === 0) return t;
    }
  }
}

const doors: [number, number, number][] = [];
for (let j = -25; j <= 25; j++) for (let i = -25; i <= 25; i++) for (let d = 0; d < 4; d++) if (edgeKind(i, j, d) === 2) doors.push([i, j, d]);

test("archive bàn phím: có cửa bàn phím, chỉ trên Cửa bàn giao niêm phong, tất định theo cạnh + tầng", () => {
  assert.ok(doors.length > 20, `ít cửa: ${doors.length}`);
  let kp = 0;
  for (const [i, j, d] of doors) {
    const a = isKeypadDoor(i, j, d, 0);
    assert.equal(a, isKeypadDoor(i, j, d, 0));
    if (a) kp++;
  }
  assert.ok(kp > 5 && kp < doors.length, `cửa bàn phím: ${kp}/${doors.length}`);
  // cạnh không phải cửa → không bao giờ có bàn phím
  for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) for (let d = 0; d < 4; d++) if (edgeKind(i, j, d) !== 2) assert.equal(isKeypadDoor(i, j, d, 0), false);
});

test("archive bàn phím: mọi bài có đáp số nguyên dương ≤ 4 chữ số, khớp lời giải độc lập, đủ các họ câu đố", () => {
  const seen = new Set<string>();
  for (const f of [0, 1, 3, 6, 9])
    for (const [i, j, d] of doors) {
      const [ex, ez] = doorKey(i, j, d);
      const p = keypadPuzzle(ex, ez, f);
      assert.deepEqual(p, keypadPuzzle(ex, ez, f), "tất định");
      assert.ok(Number.isInteger(p.answer) && p.answer > 0 && p.answer < 10000, `${p.family}: ${p.answer}`);
      assert.equal(p.answer, solve(p), `${p.family} ${JSON.stringify(p.n)}`);
      for (const lang of ["vi", "en"] as const) {
        assert.ok(p.text[lang].length > 20 && p.hint1[lang].length > 10 && p.hint2[lang].length > 10);
        assert.ok(!p.text[lang].includes("undefined") && !p.text[lang].includes("NaN"));
      }
      if (p.family === "vec") {
        assert.ok(p.answer >= 11 && p.answer <= 99 && p.answer % 10 !== 0, "mã vectơ: hai chữ số 1…9");
      }
      if (p.family === "lcm") assert.ok(p.n[1] % p.n[0] !== 0 && p.n[0] !== p.n[1], "BCNN không tầm thường");
      if (f <= 1) assert.ok(["arith", "mod", "pow", "vec"].includes(p.family), "tầng đầu chỉ các họ dễ");
      seen.add(p.family);
    }
  for (const fam of FAMILIES) assert.ok(seen.has(fam), `thiếu họ ${fam}`);
});

test("archive bàn phím: kiểm mã — đúng / sai / số 0 đầu / ký tự lạ; gợi ý theo số lần sai", () => {
  const [i, j, d] = doors[0];
  const [ex, ez] = doorKey(i, j, d);
  const p = keypadPuzzle(ex, ez, 0);
  assert.ok(checkKeypad(p, String(p.answer)));
  assert.ok(checkKeypad(p, "0" + p.answer));
  assert.ok(checkKeypad(p, ` ${p.answer} `));
  assert.ok(!checkKeypad(p, String(p.answer + 1)));
  assert.ok(!checkKeypad(p, ""));
  assert.ok(!checkKeypad(p, `${p.answer}a`));
  assert.ok(!checkKeypad(p, "-" + p.answer));
  assert.equal(keypadHint(p, 0, "vi"), null);
  assert.equal(keypadHint(p, 1, "vi"), null);
  assert.equal(keypadHint(p, 2, "vi"), p.hint1.vi);
  assert.equal(keypadHint(p, 3, "en"), p.hint1.en);
  assert.equal(keypadHint(p, 4, "vi"), p.hint2.vi);
  assert.equal(solvedKey(2, ex, ez), `2:${ex}:${ez}`);
});

test("archive bàn phím: tìm cửa gần — đứng trước mặt cửa thì thấy, giữa ô xa thì không", () => {
  for (const [i, j, d] of doors.slice(0, 30)) {
    const ex = i * CELL + DIR_X[d] * HALF;
    const ez = j * CELL + DIR_Z[d] * HALF;
    // đứng lùi 0,9 m vào ô mở, trước mặt cửa
    const px = ex - DIR_X[d] * 0.9;
    const pz = ez - DIR_Z[d] * 0.9;
    const r = nearSealedDoor(px, pz);
    assert.ok(r, `không thấy cửa (${i},${j},${d})`);
    assert.equal(edgeKind(r!.i, r!.j, r!.d), 2);
    assert.ok(Math.hypot(r!.x - px, r!.z - pz) < 1.6);
  }
  // tâm ô cách mặt cửa 2 m → ngoài tầm
  const [i, j] = doors[0];
  const near = nearSealedDoor(i * CELL, j * CELL);
  assert.ok(!near || Math.hypot(near.x - i * CELL, near.z - j * CELL) < 1.6);
});
