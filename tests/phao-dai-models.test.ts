/** Mô hình cảnh vật, tháp dựng bằng Blender (PLAN-do-hoa-moi mục 8): đủ file, gọn, khớp số đo trong code */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { propFiles } from "@/components/phao-dai/props";
import { TOWER_TOP, towerFile, towerFiles } from "@/components/phao-dai/Towers";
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
  test("ba loại tháp, ba cấp: cấp cao nhiều chi tiết hơn, độ cao sàn khớp script Blender", () => {
    for (const kind of ["cannon", "tesla", "frost"] as const) {
      const lv = [0, 1, 2].map((l) => read(towerFile(kind, l)));
      lv.forEach((m, l) => assert.equal(m.extras.top, TOWER_TOP[kind][l]));
      assert.ok(lv[0].tris < lv[1].tris && lv[1].tris < lv[2].tris);
    }
    for (const f of towerFiles()) assert.ok(read(f).tris < 4000, f);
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
