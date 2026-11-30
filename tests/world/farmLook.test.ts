/** Làng Bến Mây · F1 — ngày / đêm liên tục (lib/world/farm/farmSeasons.ts farmLook) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { SEASONS, SEASON_LOOK, farmLook, lerpHex, lookKeys, withTime } from "@/lib/world/farm/farmSeasons";

test("mốc giờ tăng dần, phủ 0:00 → 26:00 (ngất)", () => {
  const k = lookKeys(SEASON_LOOK.spring);
  for (let i = 1; i < k.length; i++) assert.ok(k[i].at > k[i - 1].at);
  assert.ok(k[k.length - 1].at >= 26 * 60);
});

test("15:30 = ảnh 'sáng' của F0, 17:30 = giờ vàng F0 (giữ ảnh khoá phong cách)", () => {
  const L = SEASON_LOOK.spring;
  assert.equal(farmLook(L, 930).sky.zen, L.sky.zen);
  assert.equal(farmLook(L, 1050).sky.hor, withTime(L, "golden").sky.hor);
});

test("nội suy mượt, nắng luôn chuẩn hoá, đêm có sao + đèn lồng sáng, trưa không sao", () => {
  for (const s of SEASONS)
    for (let m = 0; m <= 1600; m += 7) {
      const L = farmLook(SEASON_LOOK[s], m);
      assert.ok(Math.abs(Math.hypot(...L.sun) - 1) < 1e-6);
      assert.match(L.sky.hor, /^#[0-9a-f]{6}$/);
      assert.ok(L.glow >= 0 && L.glow <= 1);
    }
  const noon = farmLook(SEASON_LOOK.spring, 720);
  const night = farmLook(SEASON_LOOK.spring, 23 * 60);
  assert.equal(noon.stars, 0);
  assert.equal(night.stars, 1);
  assert.ok(night.glow > noon.glow);
  assert.ok(night.sunI < noon.sunI);
  // không nhảy màu giữa hai phút liền nhau (chuyển giờ không giật)
  const a = farmLook(SEASON_LOOK.spring, 1100);
  const b = farmLook(SEASON_LOOK.spring, 1101);
  assert.ok(Math.abs(a.sunI - b.sunI) < 0.05);
});

test("lerpHex", () => {
  assert.equal(lerpHex("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(lerpHex("#123456", "#123456", 0.3), "#123456");
});
