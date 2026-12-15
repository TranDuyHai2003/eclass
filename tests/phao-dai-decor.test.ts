/** Chỗ đặt cảnh vật "Pháo Đài Pha Lê" (PLAN-do-hoa-moi GĐ 3b): không che đường, bệ, Pha Lê */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { castleSpot, curbStones, decorPlacements, gateYaw, viewAzimuth } from "@/components/phao-dai/decor";
import { distanceToRoad, MAPS } from "@/lib/phao-dai/map";

describe("Pháo Đài Pha Lê: chỗ đặt cảnh vật", () => {
  test("mọi cổng quái luôn hướng mặt về máy quay, cả màn ngang lẫn màn dọc", () => {
    for (const map of MAPS)
      for (const road of map.paths)
        for (const [w, h] of [[1366, 768], [390, 844]]) {
          const d = gateYaw(road, viewAzimuth(w, h)) - viewAzimuth(w, h);
          assert.ok(Math.cos(d) > 0.8, `${map.name} ${w}×${h}: lệch ${d.toFixed(2)} rad`);
        }
  });
  for (const map of MAPS) {
    test(`${map.name}: lâu đài không đè Pha Lê, bệ tháp, đường`, () => {
      const c = castleSpot(map);
      assert.ok(Math.hypot(c.x - map.core.x, c.z - map.core.z) > 2, "đè Pha Lê");
      for (const p of map.pads) assert.ok(Math.hypot(c.x - p.x, c.z - p.z) > 1.55, "đè bệ");
      assert.ok(distanceToRoad(map, c) > 1.8, "đè đường");
    });
    test(`${map.name}: cây, nhà, đá không nằm trên đường hay bệ; lần nào cũng đặt giống nhau`, () => {
      const all = [...decorPlacements(map).values()].flat();
      assert.ok(all.length > 40);
      for (const d of all) {
        assert.ok(distanceToRoad(map, d) > 1.2);
        for (const p of map.pads) assert.ok(Math.hypot(d.x - p.x, d.z - p.z) > 1.15);
      }
      assert.deepEqual(curbStones(map), curbStones(map));
    });
  }
});
