import { test } from "node:test";
import assert from "node:assert/strict";
import { archiveBlocked, CELL, cellBits, DESK, DIR_X, DIR_Z, EXIT, HALF, inHall, isCorridor, isOpen, isStairs, setArchiveFloor, SPAWN, STAIRS, stairsNear, stairsSpot } from "../../lib/world/archiveLayout";
import { atExit, buildRoute, exitGuide, HALL_DOOR, resetRouteCache, routeDir, routeDist, routeEdge, routeFor, routeNode, STAIRS_SEARCH } from "../../lib/world/archiveExit";

const R = 0.3;

/** đi theo routeDir từ ô (i, j) tới đích; trả số bước hoặc −1 (kẹt / vòng lặp). Kiểm mỗi bước: vào ô mở, qua mép ô không bị chặn */
function follow(r: ReturnType<typeof buildRoute>, i: number, j: number): number {
  for (let s = 0; s < 400; s++) {
    const d = routeDir(r, i, j);
    if (d === -1) return s; // tầng sâu: tới giếng
    if (r.floor === 0 && routeDist(r, i, j) === 0) return s; // tầng 0: tới ô cửa sảnh
    if (d < 0) return -1;
    // điểm giữa mép chung của hai ô phải đi qua được
    const mx = i * CELL + DIR_X[d] * HALF;
    const mz = j * CELL + DIR_Z[d] * HALF;
    assert.ok(!archiveBlocked(mx, mz, R), `mép (${i},${j})→${d} bị chặn (tầng ${r.floor})`);
    i += DIR_X[d];
    j += DIR_Z[d];
    assert.ok(isOpen(i, j), `đường đi vào ô đặc (${i},${j})`);
  }
  return -1;
}

test("archive thoát: tầng 0 — từ mọi ô mở (31 × 31) có đường tới cửa sảnh, đường chỉ qua ô hành lang", () => {
  setArchiveFloor(0);
  for (let j = -15; j <= 15; j++)
    for (let i = -15; i <= 15; i++) {
      if (!isOpen(i, j)) continue;
      const r = buildRoute(i, j, 0);
      const n = follow(r, i, j);
      assert.ok(n >= 0, `ô (${i},${j}) không có đường về cửa sảnh`);
      // đường ngắn nhất trên lưới hành lang ≈ khoảng cách Manhattan (+ vòng qua sảnh nếu ở sau sảnh)
      assert.ok(n <= Math.abs(i) + Math.abs(j) + 14, `ô (${i},${j}): đường quá dài ${n}`);
    }
  // ô cửa sảnh: đi tiếp vào sảnh (hướng bắc)
  assert.equal(routeDir(buildRoute(0, 0, 0), 0, 0), 0);
});

test("archive thoát: tầng 0 — ô sau lưng sảnh vòng qua hành lang (không đâm vào tường sảnh)", () => {
  setArchiveFloor(0);
  for (const [i, j] of [
    [0, -9],
    [0, -7],
    [2, -3],
    [-2, -6],
  ] as const) {
    assert.ok(isOpen(i, j));
    const n = follow(buildRoute(i, j, 0), i, j);
    assert.ok(n > Math.abs(i) + Math.abs(j) - 1, `(${i},${j}) đi tắt qua sảnh?`);
  }
});

test("archive thoát: tầng sâu — từ mọi ô mở tới được một giếng cầu thang (điểm leo lên đứng được)", () => {
  try {
    for (const f of [1, 2, 5, 9]) {
      setArchiveFloor(f);
      for (let j = -14; j <= 14; j += 1)
        for (let i = -14; i <= 14; i += 1) {
          if (!isOpen(i, j)) continue;
          const r = buildRoute(i, j, f);
          assert.ok(r.goals.length > 0, `tầng ${f}: không có giếng quanh (${i},${j})`);
          const n = follow(r, i, j);
          assert.ok(n >= 0, `tầng ${f}: ô (${i},${j}) không có đường tới cầu thang lên`);
          const g = exitGuide(r, i * CELL, j * CELL);
          if (!(cellBits(i, j) & DESK)) assert.ok(g.kind === "stairs", `tầng ${f} (${i},${j}): ${g.kind}`);
        }
    }
  } finally {
    setArchiveFloor(0);
  }
});

test("archive thoát: giếng cầu thang đủ dày — từ mọi ô (vùng 81 × 81) có giếng trong bán kính tìm kiếm", () => {
  const stairs: [number, number][] = [];
  for (let j = -60; j <= 60; j++) for (let i = -60; i <= 60; i++) if (isStairs(i, j)) stairs.push([i, j]);
  let worst = 0;
  for (let j = -40; j <= 40; j++)
    for (let i = -40; i <= 40; i++) {
      let best = 1e9;
      for (const [a, b] of stairs) best = Math.min(best, Math.max(Math.abs(a - i), Math.abs(b - j)));
      worst = Math.max(worst, best);
    }
  assert.ok(worst <= STAIRS_SEARCH - 6, `ô xa giếng nhất: ${worst} ô`);
});

test("archive thoát: đồ thị đường — nút là hành lang (không sảnh) hoặc giếng ở tầng sâu; giếng chỉ nối phía lối vào", () => {
  for (let j = -10; j <= 10; j++)
    for (let i = -10; i <= 10; i++) {
      if (routeNode(i, j, 0)) assert.ok(isCorridor(i, j) && !(i >= -1 && i <= 1 && j >= -6 && j <= -1));
      if (isStairs(i, j)) {
        assert.equal(routeNode(i, j, 0), false);
        assert.equal(routeNode(i, j, 3), true);
        let deg = 0;
        for (let d = 0; d < 4; d++) if (routeEdge(i, j, d, 3)) deg++;
        assert.equal(deg, 1, `giếng (${i},${j}) nối ${deg} cạnh`);
      }
    }
});

test("archive thoát: loang thật (va chạm 0,2 m) từ ô cửa trăng / điểm leo lên tới mọi ô mở — mọi tầng có đường về", () => {
  const flood = (sx: number, sz: number, lim = 6) => {
    const S = 0.2;
    const min = -lim * CELL - 1;
    const n = Math.ceil((2 * lim * CELL + 2) / S);
    const seen = new Uint8Array(n * n);
    const idx = (x: number, z: number) => Math.round((z - min) / S) * n + Math.round((x - min) / S);
    const q = [idx(sx, sz)];
    assert.ok(!archiveBlocked(sx, sz, R), "điểm loang bị chặn");
    seen[q[0]] = 1;
    while (q.length) {
      const k = q.pop()!;
      const gx = k % n;
      const gz = (k - gx) / n;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = gx + dx;
        const nz = gz + dz;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const kk = nz * n + nx;
        if (seen[kk] || archiveBlocked(min + nx * S, min + nz * S, R)) continue;
        seen[kk] = 1;
        q.push(kk);
      }
    }
    return (x: number, z: number) => seen[idx(x, z)] === 1;
  };
  const cellOk = (reach: (x: number, z: number) => boolean, i: number, j: number) => {
    const b = cellBits(i, j);
    if (b & STAIRS) return reach(stairsSpot(i, j, false).x, stairsSpot(i, j, false).z) || reach(stairsSpot(i, j, true).x, stairsSpot(i, j, true).z);
    if (!(b & DESK)) return reach(i * CELL, j * CELL);
    return reach(i * CELL, j * CELL + 1.45) || reach(i * CELL, j * CELL - 1.45) || reach(i * CELL + 1.45, j * CELL) || reach(i * CELL - 1.45, j * CELL);
  };
  try {
    setArchiveFloor(0);
    const r0 = flood(EXIT.x, EXIT.z);
    assert.ok(r0(SPAWN.x, SPAWN.z));
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (isOpen(i, j)) assert.ok(cellOk(r0, i, j), `tầng 0: (${i},${j}) không về được ô cửa trăng`);
    for (const f of [1, 6]) {
      setArchiveFloor(f);
      // giếng gần gốc toạ độ
      const st = stairsNear(0, 0, 6);
      assert.ok(st, "không có giếng quanh gốc");
      const up = stairsSpot(st![0], st![1], true);
      const rf = flood(up.x, up.z);
      for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (isOpen(i, j)) assert.ok(cellOk(rf, i, j), `tầng ${f}: (${i},${j}) không về được cầu thang lên`);
    }
  } finally {
    setArchiveFloor(0);
  }
});

test("archive thoát: chỉ dẫn — trong sảnh chỉ ô cửa trăng, ngoài lưới chỉ cửa sảnh, prompt thoát chỉ ở tầng 0 dưới cửa sổ", () => {
  setArchiveFloor(0);
  resetRouteCache();
  const g0 = exitGuide(routeFor(0, -2, 0), SPAWN.x, SPAWN.z);
  assert.equal(g0.kind, "window");
  assert.ok(inHall(SPAWN.x, SPAWN.z));
  assert.ok(Math.abs(g0.meters - Math.hypot(EXIT.x - SPAWN.x, EXIT.z - SPAWN.z)) < 1e-6);
  const g1 = exitGuide(routeFor(0, 1, 0), 0, 4);
  assert.equal(g1.kind, "door");
  assert.equal(g1.wx, HALL_DOOR.x);
  assert.equal(g1.wz, HALL_DOOR.z);
  // xa: góc rẽ đầu tiên nằm trên hành lang, đích cuối là ô cửa trăng
  const g2 = exitGuide(routeFor(6, 9, 0), 6 * CELL, 9 * CELL);
  assert.equal(g2.kind, "door");
  assert.equal(g2.tz, EXIT.z);
  assert.ok(isCorridor(Math.round(g2.wx / CELL), Math.round(g2.wz / CELL)));
  assert.ok(g2.meters > (6 + 9) * CELL);
  // prompt thoát
  assert.ok(atExit(EXIT.x, EXIT.z, 0));
  assert.ok(!atExit(EXIT.x, EXIT.z, 2), "tầng sâu không có ô cửa trăng");
  assert.ok(!atExit(SPAWN.x, SPAWN.z, 0));
  assert.ok(!archiveBlocked(EXIT.x, EXIT.z, R), "chỗ đứng dưới cửa sổ đi tới được");
  // bộ đệm: cùng ô → cùng bản đồ; đổi tầng → dựng lại
  const a = routeFor(3, 3, 0);
  assert.equal(routeFor(3, 4, 0), a);
  assert.notEqual(routeFor(3, 4, 1), a);
  resetRouteCache();
});
