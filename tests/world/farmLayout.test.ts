/** Làng Bến Mây · F0 — bố cục, va chạm, máy quay 2.5D, bảng màu / LUT theo mùa (lib/world/farm/*, components/world/scene/farm/farmLut.ts) */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BOUNDS,
  CROPS,
  CROP_STATES,
  GATE,
  HOUSE,
  LV,
  SPAWN,
  STAIRS,
  STAIR_RUN,
  W1,
  W2,
  WALL_HALF,
  farmBlocked,
  farmGround,
  farmPlaces,
  showcaseTiles,
  surfaceAt,
  waterAt,
  wetFor,
  zoneAt,
} from "@/lib/world/farm/farmLayout";
import { ZONE_PITCH, farmView, groundWidth, stepYaw, yawToward } from "@/lib/world/farm/farmCamera";
import { SEASONS, SEASON_LOOK, hexLin } from "@/lib/world/farm/farmSeasons";
import { seasonGrade, seasonLutData } from "@/components/world/scene/farm/farmLut";

test("ba bậc ruộng đúng cao độ, tường đá chặn trừ chỗ bậc đá", () => {
  assert.equal(farmGround(0, 10), LV.low);
  assert.equal(farmGround(-6, -6), LV.mid);
  assert.equal(farmGround(-2, -15), LV.top);
  for (const w of [W1, W2]) {
    assert.equal(farmBlocked(-10, w), true, `tường ở z=${w} phải chặn`);
    assert.equal(farmBlocked(STAIRS[0].x, w), false, "chỗ bậc đá phải đi qua được");
  }
});

test("bậc đá: mặt đất liên tục (không bước hụt > 0,25 m / 0,25 m)", () => {
  for (const s of STAIRS) {
    let prev = farmGround(s.x, s.wall + WALL_HALF + STAIR_RUN + 0.6);
    for (let z = s.wall + WALL_HALF + STAIR_RUN + 0.6; z > s.wall - WALL_HALF - 0.6; z -= 0.25) {
      const y = farmGround(s.x, z);
      assert.ok(Math.abs(y - prev) <= 0.25 + 1e-9, `bậc ở z=${z.toFixed(2)}: ${prev.toFixed(2)} → ${y.toFixed(2)}`);
      prev = y;
    }
    assert.ok(Math.abs(prev - s.y1) < 1e-6);
  }
});

test("đi bộ được từ chỗ xuất hiện tới nhà, ruộng, cổng làng (BFS lưới 0,5 m, không lội nước / trèo tường)", () => {
  const step = 0.5;
  const key = (x: number, z: number) => `${x},${z}`;
  const start = [Math.round(SPAWN.x / step) * step, Math.round(SPAWN.z / step) * step];
  assert.equal(farmBlocked(start[0], start[1]), false);
  const seen = new Set([key(start[0], start[1])]);
  const q = [start];
  while (q.length) {
    const [x, z] = q.shift()!;
    for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const nx = +(x + dx).toFixed(2);
      const nz = +(z + dz).toFixed(2);
      if (seen.has(key(nx, nz)) || farmBlocked(nx, nz)) continue;
      if (Math.abs(farmGround(nx, nz) - farmGround(x, z)) > 0.3) continue;
      seen.add(key(nx, nz));
      q.push([nx, nz]);
    }
  }
  const reach = (x: number, z: number) => seen.has(key(Math.round(x / step) * step, Math.round(z / step) * step));
  assert.ok(reach(HOUSE.x + 0.5, HOUSE.z + 4.5), "trước hiên nhà (bậc trên)");
  assert.ok(reach(-12, -6.5), "giữa luống (bậc giữa)");
  assert.ok(reach(GATE.x, GATE.z + 1.5), "cổng làng");
  assert.ok(reach(-20, 0.5) || reach(-21, 2), "bờ kênh / ao");
});

test("ô trưng bày: 3 luống × đủ 7 trạng thái (5 giai đoạn + héo + chết), đất ẩm chỉ ở giai đoạn 2–5", () => {
  const tiles = showcaseTiles();
  for (const c of CROPS) for (const s of CROP_STATES) assert.ok(tiles.some((t) => t.crop === c && t.state === s), `${c} ${s}`);
  for (const t of tiles) {
    assert.equal(t.wet, wetFor(t.state!));
    assert.equal(surfaceAt(t.x, t.z), "field");
    assert.equal(farmBlocked(t.x, t.z), false, "ô luống đi lại được");
  }
  assert.equal(wetFor("wilt"), false);
  assert.equal(wetFor("dead"), false);
});

test("đặt model: công trình không đè nước / tường, cây cảnh trong lưới địa hình", () => {
  const places = farmPlaces();
  for (const p of places) {
    if (p.m === "fk_lily" || p.m === "fk_rice" || p.m === "fk_bridge" || p.m.startsWith("fk_rock")) continue;
    assert.equal(waterAt(p.x, p.z), null, `${p.m} @ ${p.x},${p.z} nằm trên nước`);
  }
  for (const m of ["fk_house", "fk_barn", "fk_windmill", "fk_gate", "fk_stall_a", "fk_stall_b", "fk_scarecrow", "fk_shipbox", "fk_basket"]) assert.ok(places.some((p) => p.m === m), m);
  // tường bậc: vừa vùng nhìn (giới hạn tam giác)
  assert.ok(places.filter((p) => p.m === "fk_wall").length <= 64);
});

test("máy quay 2.5D: góc chéo 45–55° mặc định theo khu, xoay nấc 90°, dọc điện thoại vẫn thấy một luống", () => {
  for (const z of ["field", "home", "village"] as const) {
    const v = farmView(z, 0.5, 16 / 9);
    const deg = (v.pitch * 180) / Math.PI;
    assert.ok(deg >= 43.9 && deg <= 55, `${z}: ${deg}`);
    assert.ok(Math.abs(deg - ZONE_PITCH[z]) < 1e-6);
  }
  for (const zoom of [0, 0.25, 0.5, 0.75, 1]) {
    const d = (farmView("field", zoom, 1.6).pitch * 180) / Math.PI;
    assert.ok(d >= 30 && d <= 58);
  }
  assert.ok(farmView("field", 0, 1.6).dist < farmView("field", 1, 1.6).dist);
  assert.ok(Math.abs(stepYaw(5) - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(stepYaw(-1) - (3 * Math.PI) / 2) < 1e-9);
  // 0 → 3π/2 đi đường ngắn (−π/2), không quay 270°
  assert.ok(yawToward(0, (3 * Math.PI) / 2, 0.5) < 0);
  const phone = 390 / 844;
  assert.ok(groundWidth(farmView("field", 0.5, phone), phone) >= 8, "điện thoại dọc thấy ≥ 8 m bề ngang (luống 11 ô × 1,25 m chia hai màn)");
  assert.equal(zoneAt(-12, -6), "field");
  assert.equal(zoneAt(HOUSE.x, HOUSE.z), "home");
  assert.equal(zoneAt(10, 8), "village");
});

test("bảng màu mùa: đủ 4 mùa, hex hợp lệ; LUT Xuân gần trung tính, LUT Thu đẩy lục sang cam", () => {
  const hex = /^#[0-9a-f]{6}$/i;
  for (const s of SEASONS) {
    const L = SEASON_LOOK[s];
    for (const v of [...Object.values(L.terrain), ...Object.values(L.sky), ...Object.values(L.water), ...Object.values(L.ground), L.sunCol, L.hemiSky, L.hemiGround]) assert.match(v, hex);
  }
  const green = hexLin("#6fb84d");
  const sp = seasonGrade(green, SEASON_LOOK.spring);
  const au = seasonGrade(green, SEASON_LOOK.autumn);
  assert.ok(sp[1] > sp[0], "Xuân: lá vẫn lục");
  assert.ok(au[0] > au[1] * 0.9, "Thu: lá ngả cam (đỏ ≈ / > lục)");
  // xám trung tính gần như giữ nguyên ở Xuân (không nhuộm vữa trắng / đá)
  const g = seasonGrade([0.18, 0.18, 0.18], SEASON_LOOK.spring);
  assert.ok(Math.max(...g) / Math.min(...g) < 1.25);
  const d = seasonLutData(SEASON_LOOK.spring, 8);
  assert.equal(d.length, 8 * 8 * 8 * 4);
  assert.ok(d.every((x) => Number.isFinite(x)));
  assert.ok(BOUNDS.x1 > BOUNDS.x0);
});
