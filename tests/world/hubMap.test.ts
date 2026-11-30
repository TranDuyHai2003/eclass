import { test } from "node:test";
import assert from "node:assert/strict";
import { DOOR_TRIGGER_R, FACTORY_DOOR, GATES, HUB_WALK_R, INTERACT, hubBlocked } from "@/lib/world/hubLayout";
import { HUB_DESTS, HUB_DEST_BY_ID, bearing, compassWord, destCompass, destForScene } from "@/lib/world/hubMap";
import { allQuests, migrateQuestIndex, QUEST_VER } from "@/lib/world/story";

test("bản đồ Quảng trường: mọi điểm đến (trừ NPC đứng chặn) đứng được, nằm trong sân, id không trùng", () => {
  const ids = new Set<string>();
  for (const d of HUB_DESTS) {
    assert.ok(!ids.has(d.id), d.id);
    ids.add(d.id);
    assert.ok(Math.hypot(d.x, d.z) <= HUB_WALK_R, `${d.id} ngoài sân`);
    if (d.kind === "npc") continue;
    assert.ok(!hubBlocked(d.x, d.z), `${d.id}: điểm đứng bị chặn`);
  }
  // mọi khu mở từ Quảng trường đều có trên bản đồ
  for (const s of ["factory", "impossible", "expanse", "siren", "valley", "study", "vault", "torus", "coast", "bazaar"]) assert.equal(destForScene(s), s);
  assert.equal(destForScene("archive"), null);
});

test("cửa ở mép vòng dạo: vùng bấm F phủ cả dải đứng được trước khung cửa, không chồng lên cửa / cổng khác", () => {
  const doors = (["study", "vault", "torus", "coast", "bazaar", "factory"] as const).map((k) => ({ k, ...INTERACT[k] }));
  for (const a of doors) {
    for (const b of doors) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > DOOR_TRIGGER_R * 2, `${a.k} chồng ${b.k}`);
    for (const g of GATES) assert.ok(Math.hypot(a.x - g.x, a.z - g.z) > DOOR_TRIGGER_R + g.r, `${a.k} chồng cổng ${g.id}`);
  }
  // Nhà máy: mọi ô đứng được trong hình chữ nhật trước khung (ngang ±1,6 m, tới tận mép sân) đều trong vùng bấm F
  const ux = FACTORY_DOOR.dx / Math.hypot(FACTORY_DOOR.dx, FACTORY_DOOR.dz);
  const uz = FACTORY_DOOR.dz / Math.hypot(FACTORY_DOOR.dx, FACTORY_DOOR.dz);
  let n = 0;
  for (let r = 31; r <= HUB_WALK_R; r += 0.2) {
    for (let t = -1.6; t <= 1.6; t += 0.2) {
      const x = ux * r - uz * t;
      const z = uz * r + ux * t;
      if (hubBlocked(x, z)) continue;
      n++;
      assert.ok(Math.hypot(x - FACTORY_DOOR.x, z - FACTORY_DOOR.z) < DOOR_TRIGGER_R, `(${r.toFixed(1)}, ${t.toFixed(1)}) không bấm được F`);
    }
  }
  assert.ok(n > 100);
});

test("la bàn: bắc = −z, đông = +x; Nhà máy ở phía đông bắc", () => {
  assert.equal(compassWord(bearing(0, 0, 0, -10), "vi"), "bắc");
  assert.equal(compassWord(bearing(0, 0, 10, 0), "vi"), "đông");
  assert.equal(compassWord(bearing(0, 0, 0, 10), "en"), "south");
  assert.equal(compassWord(bearing(0, 0, -10, -10), "en"), "north-west");
  assert.equal(destCompass("factory", "vi"), "đông bắc");
  // lời nhiệm vụ / lời Sương nói đúng hướng
  const q = allQuests().find((x) => x.id === "q2f");
  assert.ok(q && q.goal.vi.includes("đông bắc") && q.obj.type === "enter" && q.obj.scene === "factory");
  assert.ok(HUB_DEST_BY_ID.factory.name.vi.startsWith("Nhà máy"));
});

test("nhiệm vụ: bản lưu cũ (v1) dời đúng sau khi chèn q2f — không làm lại, không bị lùi", () => {
  const qs = allQuests();
  const old = qs.filter((q) => q.id !== "q2f").map((q) => q.id); // thứ tự v1
  for (let i = 0; i <= old.length; i++) {
    const j = migrateQuestIndex(i, 1);
    if (i < old.length) assert.equal(qs[j].id, old[i], `v1 qi=${i}`);
    else assert.equal(j, qs.length);
  }
  // bản lưu đúng phiên bản: giữ nguyên
  for (let i = 0; i < qs.length; i++) assert.equal(migrateQuestIndex(i, QUEST_VER), i);
  assert.equal(migrateQuestIndex(-3, 1), 0);
  assert.equal(migrateQuestIndex(Number.NaN, 1), 0);
});

test("Bảo tàng: vòng cột kín (không chen qua khe giữa cột), chỉ vào / ra bằng lối phía đông; điểm bấm F bên trong tới được", async () => {
  const { MUSEUM, INTERACT: I } = await import("@/lib/world/hubLayout");
  // đi vòng quanh vòng cột ở bán kính cột: mọi điểm ngoài lối đông đều bị chặn (không có khe lọt qua)
  for (let deg = 0; deg < 360; deg += 1) {
    const a = (deg * Math.PI) / 180;
    const inEntrance = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.4; // lối đông ±23°
    const x = MUSEUM.x + Math.cos(a) * MUSEUM.colR;
    const z = MUSEUM.z + Math.sin(a) * MUSEUM.colR;
    if (!inEntrance) assert.ok(hubBlocked(x, z), `khe ở ${deg}°`);
  }
  // lối đông mở + BFS từ ngoài sân tới điểm bấm F trong bảo tàng
  const step = 0.25;
  const key = (x: number, z: number) => `${Math.round(x / step)},${Math.round(z / step)}`;
  const start: [number, number] = [MUSEUM.x + 9, MUSEUM.z];
  const seen = new Set([key(...start)]);
  const q: [number, number][] = [start];
  let found = false;
  while (q.length && !found) {
    const [x, z] = q.shift()!;
    if (Math.hypot(x - I.museum.x, z - I.museum.z) < 0.5) found = true;
    for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const nx = x + dx;
      const nz = z + dz;
      const k = key(nx, nz);
      if (seen.has(k) || Math.hypot(nx - MUSEUM.x, nz - MUSEUM.z) > 12 || hubBlocked(nx, nz)) continue;
      seen.add(k);
      q.push([nx, nz]);
    }
  }
  assert.ok(found, "không tới được điểm bấm F của bảo tàng");
});
