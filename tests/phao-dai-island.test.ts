import { test } from "node:test";
import assert from "node:assert/strict";
import { MAPS } from "../lib/phao-dai/map";
import { insideIsland, islandOutline, islandShape, roundedRectSdf } from "../components/phao-dai/island-shape";

test("đảo bo góc: mọi bệ, điểm đường đi, lâu đài nằm trong đảo, cách mép ≥ 1", () => {
  for (const m of MAPS) {
    const pts = [...m.pads, ...m.paths.flat(), m.core];
    for (const p of pts) assert.ok(insideIsland(m, p.x, p.z, 1), `${m.id}: (${p.x}, ${p.z}) sát / ngoài mép đảo`);
  }
});

test("viền đảo chỉ gợn lồi ra ngoài, không thụt vào vùng chơi", () => {
  for (const m of MAPS) {
    const s = islandShape(m);
    const out = islandOutline(s, 220, 777, 0.4);
    assert.equal(out.length, 220);
    for (const p of out) {
      const d = roundedRectSdf(p.x, p.z, s.hw, s.hd, s.r);
      assert.ok(d > -0.01 && d < 0.41, `${m.id}: điểm viền lệch ${d}`);
      assert.ok(Math.abs(Math.hypot(p.nx, p.nz) - 1) < 1e-6);
      // vùng chơi W × D nằm trọn trong viền
      assert.ok(Math.abs(p.x) >= m.width / 2 - 2.5 || Math.abs(p.z) >= m.depth / 2 - 2.5);
    }
  }
});

test("viền đảo: chỗ 'calm' (thác dung nham) giữ mép phẳng", () => {
  const lava = MAPS.find((m) => m.theme.river)!;
  const rv = lava.theme.river!;
  const s = islandShape(lava);
  const out = islandOutline(s, 220, 777, 0.4, (x) => Math.abs(x - rv.x) < rv.width + 0.6);
  for (const p of out) if (Math.abs(p.x - rv.x) < rv.width) assert.ok(Math.abs(roundedRectSdf(p.x, p.z, s.hw, s.hd, s.r)) < 0.01);
});
