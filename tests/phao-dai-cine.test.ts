/** Đoạn máy quay và hình dáng tháp theo cấp của "Pháo Đài Pha Lê" (PLAN-do-hoa-moi GĐ 3c) */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { Controller } from "@/components/phao-dai/controller";
import { tierGeometry } from "@/components/phao-dai/tower-tiers";
import { WAVES } from "@/lib/phao-dai/config";
import { startWave } from "@/lib/phao-dai/sim";

/** Chạy tới lúc trùm ra khỏi cổng */
function bossWave(cinematic: boolean) {
  const c = new Controller("normal");
  c.cinematic = cinematic;
  c.game.wave = WAVES.length - 1;
  startWave(c.game);
  const boss = () => c.game.enemies.find((e) => e.kind === "boss");
  for (let i = 0; i < 4000 && !(boss() && boss()!.dist > 1.2) && !c.cine; i++) c.tick(1 / 30);
  return { c, boss };
}

describe("Pháo Đài Pha Lê: đoạn máy quay", () => {
  test("trùm ra khỏi cổng: trận đứng lại, hết đoạn thì đi tiếp, không lặp lại", () => {
    const { c, boss } = bossWave(true);
    assert.equal(c.cine?.kind, "boss");
    assert.equal(c.running, false);
    const at = boss()!.dist;
    for (let i = 0; i < 30; i++) c.tick(1 / 30);
    assert.equal(boss()!.dist, at, "trùm vẫn đi khi máy quay đang lia");
    for (let i = 0; i < 90; i++) c.tick(1 / 30);
    assert.equal(c.cine, null);
    assert.ok(boss()!.dist > at);
    assert.equal(c.hud().boss, 100);
  });
  test("bấm bỏ qua thì trận chạy ngay", () => {
    const { c } = bossWave(true);
    c.skipCine();
    assert.equal(c.running, true);
    c.tick(1 / 30);
    assert.equal(c.cine, null);
  });
  test("máy đặt giảm chuyển động: không có đoạn máy quay nào", () => {
    const { c } = bossWave(false);
    assert.equal(c.cine, null);
    assert.equal(c.running, true);
  });
});

describe("Pháo Đài Pha Lê: tháp theo cấp", () => {
  for (const kind of ["cannon", "tesla", "frost"] as const) {
    test(`${kind}: cấp 1 giữ nguyên, cấp 2 có thêm phần mới, cấp 3 nhiều hơn cấp 2`, () => {
      assert.equal(tierGeometry(kind, 0), null);
      const n = (l: number) => tierGeometry(kind, l)!.body.attributes.position.count;
      assert.ok(n(1) > 0);
      assert.ok(n(2) > n(1));
    });
  }
});
