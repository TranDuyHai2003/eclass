/** Làng Bến Mây · Nhà Vá Gió v2 (scripts/farm-windhouse.py → farm_kit.glb): hợp đồng model ↔ code + ngân sách + texture chi tiết */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { KIT_ANCHOR } from "@/lib/world/farm/farmLayout";
import { DETAIL_AMP, DETAIL_KINDS, DETAIL_SCALE } from "@/components/world/scene/farm/farmDetail";

const ROOT = path.resolve(__dirname, "../..");
const kit = JSON.parse(fs.readFileSync(path.join(ROOT, "public/world/farm/farm_kit.json"), "utf8")) as {
  models: Record<string, { tris: number; size: number[] }>;
  anchors: Record<string, number[]>;
};

test("mốc trong code khớp farm_kit.json (khói ống đồng / chồng đá, trục guồng, khói nhà chắp vá)", () => {
  const pairs: [keyof typeof KIT_ANCHOR, string][] = [
    ["whSmoke", "windhouse_smoke"],
    ["whSmoke2", "windhouse_smoke2"],
    ["whWheel", "windhouse_wheel"],
    ["cotSmoke", "cottage_smoke"],
  ];
  for (const [k, j] of pairs) {
    const a = kit.anchors[j];
    assert.ok(a, `thiếu mốc ${j} trong farm_kit.json`);
    KIT_ANCHOR[k].forEach((v, i) => assert.ok(Math.abs(v - a[i]) < 0.02, `${k}[${i}] = ${v} ≠ ${j}[${i}] = ${a[i]}`));
  }
});

test("Nhà Vá Gió v2: đủ node, trong ngân sách tam giác, đủ lớn để làm điểm nhấn", () => {
  const m = kit.models;
  for (const n of ["fk_windhouse", "fk_windhouse_l1", "fk_windhouse_wheel"]) assert.ok(m[n], `thiếu node ${n}`);
  assert.ok(m.fk_windhouse.tris <= 12000, `nhà ${m.fk_windhouse.tris} tam giác > 12 k`);
  assert.ok(m.fk_windhouse_l1.tris <= 1500, `LOD1 ${m.fk_windhouse_l1.tris} tam giác > 1,5 k`);
  assert.ok(m.fk_windhouse_wheel.tris <= 600, `guồng ${m.fk_windhouse_wheel.tris} tam giác`);
  // size = [rộng X, cao Y, sâu Z] (three): cao ≥ 10 m để nhô khỏi tán cây đồi khi nhìn từ ruộng
  assert.ok(m.fk_windhouse.size[1] >= 10, `cao ${m.fk_windhouse.size[1]} m`);
  // LOD1 giữ bóng dáng: cao xấp xỉ bản đủ
  assert.ok(Math.abs(m.fk_windhouse_l1.size[1] - m.fk_windhouse.size[1]) < 1.6, "LOD1 lệch chiều cao");
});

test("texture chi tiết: 13 loại (khớp PAINT_KIND trong farm-kit.py), ảnh ván ghép đinh có trong farm/tex", () => {
  assert.equal(DETAIL_KINDS.length, 13);
  assert.equal(DETAIL_SCALE.length, DETAIL_KINDS.length);
  assert.equal(DETAIL_AMP.length, DETAIL_KINDS.length);
  const py = fs.readFileSync(path.join(ROOT, "scripts/farm-kit.py"), "utf8");
  for (const [k, i] of [["plank", 12], ["cloth", 11], ["shingle", 10], ["panel", 9]] as const) {
    assert.equal(DETAIL_KINDS[i], k);
    assert.match(py, new RegExp(`PAINT_KIND\\[_k\\] = ${i}\\b`), `farm-kit.py thiếu loại ${i}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, "public/world/farm/tex/plank.webp")), "thiếu farm/tex/plank.webp");
  // GLSL khai báo đúng độ dài mảng
  const glsl = fs.readFileSync(path.join(ROOT, "components/world/scene/farm/farmDetail.ts"), "utf8");
  assert.match(glsl, /uDetScale\[13\]/);
});
