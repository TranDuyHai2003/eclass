/** Mô hình trùm golem (scripts/phao-dai-golem.py) phải khớp khung xương KayKit (PLAN-do-hoa-moi mục 7) */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(process.cwd(), "public/games/phao-dai/chars");
function glb(name: string) {
  const b = fs.readFileSync(path.join(DIR, `${name}.glb`));
  const n = b.readUInt32LE(12);
  return { size: b.length, json: JSON.parse(b.toString("utf8", 20, 20 + n)), bin: b.subarray(28 + n) };
}

describe("Pháo Đài Pha Lê: mô hình golem", () => {
  const g = glb("golem");
  const bones: string[] = g.json.scenes[0].extras.bones;

  test("mọi xương golem dùng đều có trong khung của warrior.glb", () => {
    const rig = glb("warrior").json;
    const names = new Set(rig.skins[0].joints.map((i: number) => rig.nodes[i].name));
    for (const b of bones) assert.ok(names.has(b), `thiếu xương ${b}`);
    for (const b of ["head", "chest", "hand.l", "hand.r", "foot.l", "foot.r", "handslot.r"]) assert.ok(bones.includes(b), `golem thiếu phần ${b}`);
  });

  test("có hai lưới đá / dung nham, số xương trong dữ liệu hợp lệ, file gọn", () => {
    assert.deepEqual(g.json.meshes.map((m: { name: string }) => m.name), ["stone", "lava"]);
    for (const m of g.json.meshes) {
      const a = g.json.accessors[m.primitives[0].attributes._BONE];
      const at = g.json.bufferViews[a.bufferView].byteOffset;
      for (let i = 0; i < a.count; i++) assert.ok(g.bin[at + i * 4] < bones.length);
      const p = g.json.accessors[m.primitives[0].attributes.POSITION];
      assert.ok([...p.min, ...p.max].every((v: number) => Number.isFinite(v) && Math.abs(v) < 4));
    }
    assert.ok(g.size < 600_000, `${g.size} byte`);
  });
});
