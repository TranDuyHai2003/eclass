import assert from "node:assert/strict";
import { test } from "node:test";
import { fitView, Homes, type Lens, nearAngle, outline, pose, toGround, toScreen, TURN_STEP } from "../components/phao-dai/camera";
import { castleSeen, castleSpot, decorSeen, seenSize, shownDecor, viewAzimuth } from "../components/phao-dai/decor";
import { blocksView, farTrees, GROUND, landHeight, outerShow, SECTORS, toView } from "../components/phao-dai/terrain";
import { packItem } from "../components/phao-dai/batch";
import { ResGovernor } from "../components/phao-dai/resolution";
import { distanceToRoad, MAPS } from "../lib/phao-dai/map";

const lens = (width: number, height: number): Lens => ({ width, height, insetTop: 60, insetBottom: 80, insetRight: width > height ? 64 : 0, fov: pose(height > width).fov });
const SCREENS: [number, number][] = [[1568, 751], [1366, 768], [844, 390], [390, 844], [768, 1024]];

test("máy quay: điểm mặt đất đổi ra điểm ảnh rồi đổi ngược lại đúng chỗ cũ", () => {
  for (const [w, h] of SCREENS) {
    const l = lens(w, h);
    const v = { x: 1, y: 0, z: -0.5, zoom: 40, el: pose(h > w).el, az: viewAzimuth(w, h) + 1 };
    for (const [x, z] of [[-9, -4], [0, 0], [8, 5]]) {
      const p = toScreen(l, v, x, 0, z);
      const g = toGround(l, v, p.x, p.y);
      assert.ok(Math.hypot(g.x - x, g.z - z) < 1e-3, `${w}x${h} (${x}, ${z}) → (${g.x}, ${g.z})`);
    }
  }
});

test("khung mặc định: xoay góc nào thì mọi bệ và đường cũng nằm trong màn hình; hướng gốc thì không dưới cột kỹ năng", () => {
  for (const m of MAPS)
    for (const [w, h] of SCREENS) {
      const l = lens(w, h);
      const pts = [...m.paths.flat(), ...m.pads, m.core].map((p) => ({ ...p, y: 0 }));
      for (let i = 0; i < 8; i++) {
        const v = fitView(l, pose(h > w).el, viewAzimuth(w, h) + i * TURN_STEP, pts);
        for (const p of pts) {
          const q = toScreen(l, v, p.x, 0, p.z);
          const right = i ? w : w - l.insetRight;
          const bottom = i ? h - l.insetBottom / 2 : h - l.insetBottom + 1;
          assert.ok(q.x > 0 && q.x < right && q.y > l.insetTop && q.y < bottom, `${m.id} ${w}x${h} nấc ${i}: (${q.x.toFixed(0)}, ${q.y.toFixed(0)})`);
        }
      }
    }
});

test("bao lồi: bỏ điểm bên trong, giữ đủ đỉnh từng tầng cao", () => {
  const box = [0, 2].flatMap((y) => [[0, 0], [4, 0], [4, 3], [0, 3], [2, 1], [1, 2]].map(([x, z]) => ({ x, y, z })));
  const o = outline(box);
  assert.equal(o.length, 8);
  assert.ok(o.every((p) => (p.x === 0 || p.x === 4) && (p.z === 0 || p.z === 3)));
});

test("xoay tay: khung ở góc giữa hai nấc chuyển đều, không nhảy; quay đủ vòng về đúng khung đầu", () => {
  const m = MAPS[0];
  const l = lens(1366, 768);
  const pts = [...m.paths.flat(), ...m.pads, m.core].map((p) => ({ ...p, y: 0 }));
  const homes = new Homes(l, 0.5, 0.2, pts);
  let last = homes.get(0.2);
  for (let az = 0.2; az <= 0.2 + Math.PI * 2 + 1e-9; az += Math.PI / 180) {
    const v = homes.get(az);
    assert.ok(Math.hypot(v.x - last.x, v.z - last.z) < 0.4 && Math.abs(v.zoom / last.zoom - 1) < 0.02, `khựng ở ${az}`);
    last = v;
  }
  const back = homes.get(0.2 - Math.PI * 2);
  assert.ok(Math.abs(back.x - homes.get(0.2).x) < 1e-6);
  assert.ok(Math.abs(nearAngle(6.5, 0.2) - (0.2 + Math.PI * 2)) < 1e-9);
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

test("cây rừng quanh vùng chơi: không mọc trên đường, hướng nào cũng có rừng phía xa và không có cây chắn trước máy quay", () => {
  for (const m of MAPS) {
    const list = farTrees(m, ["pine"], 400);
    assert.ok(list.length > 300, `${m.id}: chỉ có ${list.length} cây`);
    for (const t of list) assert.ok(distanceToRoad(m, t) > 1.5);
    for (let i = 0; i < 8; i++) {
      const az = 0.2 + i * TURN_STEP;
      assert.ok(list.filter((t) => outerShow(m, az, t.x, t.z) > 0.9 && landHeight(m, az, t.x, t.z) > -1).length > 60, `${m.id} nấc ${i}: rừng thưa`);
      for (const t of list) {
        const { far, side } = toView(az, t.x, t.z);
        if (far < -1 && Math.abs(side) < 7) assert.ok(outerShow(m, az, t.x, t.z) < 0.01, `${m.id} nấc ${i}: cây chắn trước mặt`);
      }
    }
  }
});

test("vật trong vùng chơi co lại đúng ở những hướng mà nó che đường", () => {
  for (const m of MAPS) {
    const { el } = pose(false);
    for (const p of decorSeen(m, 0.2).get("pine") ?? [])
      for (let i = 0; i < SECTORS; i++) {
        const az = 0.2 + (i / SECTORS) * Math.PI * 2;
        const size = seenSize(p, i);
        if (blocksView(m, az, el, p.x, p.z, 1.7 * p.s)) assert.ok(size < 0.5);
        else if (toView(az, p.x, p.z).far > -6) assert.equal(size, 1);
      }
    // hướng gốc luôn thấy lâu đài
    assert.equal(seenSize(castleSeen(m, 0.2), 0), 1);
    assert.deepEqual({ x: castleSeen(m, 0.2).x, z: castleSeen(m, 0.2).z }, castleSpot(m));
  }
});

test("gói số liệu theo vật: card hình giải ra đúng chỗ đứng, múi nhìn, độ cao đồi", () => {
  const open = ([x, z, bits, w]: number[]) => ({ x: x / 256 - 128, z: z / 256 - 128, bits, kind: Math.floor(w / 16384), extra: (w % 16384) / 16383 });
  const a = open(packItem({ x: -11.37, z: 7.02, rot: 0, s: 1, bits: 0xffff, min: 0.34 }));
  assert.ok(Math.abs(a.x + 11.37) < 0.004 && Math.abs(a.z - 7.02) < 0.004 && a.bits === 65535 && a.kind === 1 && Math.abs(a.extra - 0.34) < 1e-4);
  const b = open(packItem({ x: 33, z: -26, rot: 0, s: 1, hill: 1.5 }));
  assert.ok(b.kind === 2 && Math.abs(b.extra * 4 - 1.5) < 1e-3);
  assert.equal(open(packItem({ x: 0, z: 0, rot: 0, s: 1 })).kind, 0);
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
