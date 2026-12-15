import { test } from "node:test";
import assert from "node:assert/strict";
import { MAPS } from "../lib/phao-dai/map";
import { insideIsland } from "../components/phao-dai/island-shape";

test("vùng chơi bo góc: mọi bệ, điểm đường đi, Pha Lê nằm bên trong, cách mép ≥ 1", () => {
  for (const m of MAPS) {
    const pts = [...m.pads, ...m.paths.flat(), m.core];
    for (const p of pts) assert.ok(insideIsland(m, p.x, p.z, 1), `${m.id}: (${p.x}, ${p.z}) sát / ngoài mép đảo`);
  }
});
