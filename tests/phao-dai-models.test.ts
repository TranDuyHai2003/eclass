/** Mô hình cảnh vật, tháp dựng bằng Blender (PLAN-do-hoa-moi mục 8): đủ file, gọn, khớp số đo trong code */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { propFiles } from "@/components/phao-dai/props";
import { tierFiles, TOWER_TOP, towerFile } from "@/components/phao-dai/tower-spec";
import { towerFiles } from "@/components/phao-dai/Towers";
import { ENEMY_LOOK, mapChars, SOLDIER_FILES, teamChars } from "@/components/phao-dai/chars";
import { TOWER_KINDS } from "@/lib/phao-dai/config";
import { decorPlacements } from "@/components/phao-dai/decor";
import { PROPS } from "@/components/phao-dai/props";
import { MAPS } from "@/lib/phao-dai/map";

const DIR = path.join(process.cwd(), "public/games/phao-dai");
function read(file: string) {
  const b = fs.readFileSync(path.join(DIR, `${file}.glb`));
  const json = JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12)));
  return { size: b.length, tris: json.accessors[json.meshes[0].primitives[0].indices].count / 3, extras: json.scenes[0].extras };
}

describe("Pháo Đài Pha Lê: mô hình riêng", () => {
  test("sáu loại tháp, ba cấp: cấp cao nhiều chi tiết hơn, độ cao sàn khớp script Blender", () => {
    for (const kind of TOWER_KINDS) {
      const lv = [0, 1, 2].map((l) => read(towerFile(kind, l)));
      lv.forEach((m, l) => assert.equal(m.extras.top, TOWER_TOP[kind][l]));
      assert.ok(lv[0].tris < lv[1].tris && lv[1].tris < lv[2].tris);
    }
    for (const f of towerFiles()) assert.ok(read(f).tris < 4000, f);
    for (const kind of TOWER_KINDS) assert.ok(fs.statSync(path.join(DIR, `art/thap-${kind}.webp`)).size < 20_000, `ảnh thẻ ${kind}`);
  });

  test("cấp 4: mỗi tháp hai hướng, đủ thân, đầu, phần tự quay và ảnh thẻ; độ cao sàn khớp script, cả tháp dưới 4000 tam giác", () => {
    const names = TOWER_KINDS.flatMap((kind) => [3, 4].map((tier) => [kind, tier] as const));
    for (const [kind, tier] of names) {
      assert.equal(read(towerFile(kind, tier)).extras.top, TOWER_TOP[kind][tier], `${kind} bậc ${tier}`);
      const tris = tierFiles(kind, tier).reduce((s, f) => s + read(f).tris, 0);
      assert.ok(tris < 4000, `${kind} bậc ${tier}: ${tris} tam giác`);
      assert.ok(fs.statSync(path.join(DIR, `art/thap-${kind}-${tier === 3 ? "4a" : "4b"}.webp`)).size < 24_000, `ảnh thẻ ${kind} bậc ${tier}`);
    }
    assert.equal(new Set(names.flatMap(([k, t]) => tierFiles(k, t))).size, 12 + 4 + 5);
    const size = names.flatMap(([k, t]) => tierFiles(k, t)).reduce((s, f) => s + read(f).size, 0);
    // phủ tranh vẽ tay (17/12): nặng hơn; chỉ tải hai hướng của loại tháp vừa lên cấp 3
    assert.ok(size < 1_650_000, `${size} byte`);
  });

  test("lính: năm bậc trại năm mô hình cùng bộ khớp, cùng động tác", () => {
    const soldiers = SOLDIER_FILES.map((f) => read(`chars/${f}`));
    const names = (s: (typeof soldiers)[0]) => [s.extras.joints.map((j: { name: string }) => j.name), Object.keys(s.extras.clips)];
    assert.equal(soldiers.length, 5);
    for (const s of soldiers) {
      assert.deepEqual(names(s), names(soldiers[0]));
      assert.ok(s.tris < 3000, `${s.tris} tam giác`);
    }
  });

  test("máy yếu, mạng yếu: ba cấp đầu của mọi tháp (phủ tranh) dưới 2,2 MB; quái + lính + người canh của một bản đồ dưới 1,4 MB", () => {
    const size = (files: string[]) => files.reduce((s, f) => s + read(f).size, 0);
    assert.ok(size(towerFiles()) < 2_200_000, `${size(towerFiles())} byte`);
    const team = teamChars();
    for (const map of MAPS) {
      const total = size([...mapChars(map), ...team].map((f) => `chars/${f}`));
      assert.ok(total < 1_400_000, `${map.name}: ${total} byte`);
    }
  });

  test("ba bản đồ, mười hai con quái khác nhau, không con nào dùng chung mô hình", () => {
    const kinds = MAPS.flatMap((m) => Object.values(m.roster));
    assert.equal(new Set(kinds).size, 12);
    assert.equal(new Set(kinds.map((k) => ENEMY_LOOK[k].file)).size, 12);
  });

  for (const map of MAPS) {
    test(`${map.name}: đủ mô hình, tổng tải dưới 1,3 MB, mọi công trình đều có chỗ đặt`, () => {
      const total = propFiles(map.id).reduce((s, f) => s + read(f).size, 0);
      assert.ok(total < 1_300_000, `${total} byte`);
      const placed = decorPlacements(map);
      for (const kind of Object.keys(PROPS[map.id])) assert.ok((placed.get(kind as never)?.length ?? 0) > 0, `${kind} không có chỗ`);
    });
  }
});
