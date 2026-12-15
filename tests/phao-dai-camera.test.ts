import assert from "node:assert/strict";
import { test } from "node:test";
import { fitView, type Lens, pose, toGround, toScreen } from "../components/phao-dai/camera";
import { shownDecor, viewAzimuth } from "../components/phao-dai/decor";
import { farTrees, GROUND, landHeight, rimOf, toView } from "../components/phao-dai/terrain";
import { ResGovernor } from "../components/phao-dai/resolution";
import { distanceToRoad, MAPS } from "../lib/phao-dai/map";

const lens = (width: number, height: number): Lens => ({ width, height, insetTop: 60, insetBottom: 80, insetRight: width > height ? 64 : 0, az: viewAzimuth(width, height), fov: pose(height > width).fov });
const SCREENS: [number, number][] = [[1568, 751], [1366, 768], [844, 390], [390, 844], [768, 1024]];

test("máy quay: điểm mặt đất đổi ra điểm ảnh rồi đổi ngược lại đúng chỗ cũ", () => {
  for (const [w, h] of SCREENS) {
    const l = lens(w, h);
    const v = { x: 1, y: 0, z: -0.5, zoom: 40, el: pose(h > w).el };
    for (const [x, z] of [[-9, -4], [0, 0], [8, 5]]) {
      const p = toScreen(l, v, x, 0, z);
      const g = toGround(l, v, p.x, p.y);
      assert.ok(Math.hypot(g.x - x, g.z - z) < 1e-3, `${w}x${h} (${x}, ${z}) → (${g.x}, ${g.z})`);
    }
  }
});

test("khung mặc định: mọi bệ và đường nằm trong vùng trống, không dưới cột kỹ năng ở màn ngang", () => {
  for (const m of MAPS)
    for (const [w, h] of SCREENS) {
      const l = lens(w, h);
      const pts = [...m.paths.flat(), ...m.pads, m.core].map((p) => ({ ...p, y: 0 }));
      const v = fitView(l, pose(h > w).el, pts);
      for (const p of pts) {
        const q = toScreen(l, v, p.x, 0, p.z);
        assert.ok(q.x > 0 && q.x < w - l.insetRight && q.y > l.insetTop && q.y < h - l.insetBottom + 1, `${m.id} ${w}x${h}: (${q.x.toFixed(0)}, ${q.y.toFixed(0)})`);
      }
    }
});

test("mặt đất: vùng chơi phẳng tuyệt đối, phía trước máy quay không có gò cao, ảnh vẽ tay phủ hết đường và bệ", () => {
  for (const m of MAPS)
    for (const az of [viewAzimuth(1600, 800), viewAzimuth(390, 844)]) {
      for (const p of [...m.paths.flat(), ...m.pads, m.core]) {
        assert.equal(landHeight(m, az, p.x, p.z), 0);
        assert.ok(Math.abs(p.x) < GROUND.width / 2 - 1.6 && Math.abs(p.z) < GROUND.depth / 2 - 1.6);
      }
      for (let side = -30; side <= 30; side += 3)
        for (let far = -24; far < -2; far += 2) {
          const x = -Math.sin(az) * far + Math.cos(az) * side;
          const z = -Math.cos(az) * far - Math.sin(az) * side;
          assert.ok(landHeight(m, az, x, z) < 0.6);
        }
    }
});

test("cây rừng ngoài vùng chơi không mọc trên đường, không vượt bìa rừng", () => {
  for (const m of MAPS)
    for (const az of [viewAzimuth(1600, 800), viewAzimuth(390, 844)]) {
      const list = farTrees(m, az, ["pine"], 150);
      assert.ok(list.length > 90, `${m.id}: chỉ có ${list.length} cây`);
      for (const t of list) {
        assert.ok(distanceToRoad(m, t) > 1.5);
        assert.ok(toView(az, t.x, t.z).far <= rimOf(az) + 1e-6);
      }
    }
});

test("bỏ vật che đường nhưng cảnh vẫn còn đủ dày", () => {
  for (const m of MAPS)
    for (const az of [viewAzimuth(1600, 800), viewAzimuth(390, 844)]) {
      const n = [...shownDecor(m, az).values()].reduce((a, l) => a + l.length, 0);
      assert.ok(n > 30, `${m.id}: còn ${n} vật`);
    }
});

test("độ nét tự chỉnh: chậm thì hạ, mượt thì giữ, nghẽn ở bộ xử lý thì trả lại", () => {
  const run = (g: ResGovernor, ms: (res: number) => number, frames: number) => {
    for (let i = 0; i < frames; i++) g.frame(ms(g.value));
    return g.value;
  };
  // máy khoẻ: giữ nguyên
  assert.equal(run(new ResGovernor(2, 1.5, 0.85), () => 16.7, 2000), 1.5);
  // nghẽn điểm ảnh: hạ tới khi mượt rồi đứng yên
  const gpu = new ResGovernor(2, 1.5, 0.85);
  const v = run(gpu, (r) => Math.max(16.7, 24 * r * r), 4000);
  assert.ok(v >= 0.85 && v < 1, `dừng ở ${v}`);
  // nghẽn bộ xử lý: hạ không ích gì → trả độ nét, báo đã hết cách
  const cpu = new ResGovernor(2, 1.5, 0.72);
  assert.ok(run(cpu, () => 40, 2000) >= 1.25);
  assert.ok(cpu.stuck);
  // khung khựng lẻ không làm giảm độ nét
  let k = 0;
  assert.equal(run(new ResGovernor(1, 1.5, 0.72), () => (++k % 15 ? 16.7 : 120), 2000), 1);
});
