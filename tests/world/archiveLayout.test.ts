import { test } from "node:test";
import assert from "node:assert/strict";
import {
  archiveBlocked,
  cameraReach,
  CELL,
  cellBits,
  DARK,
  edgeKind,
  EXIT,
  HALL,
  HALLCELL,
  inHall,
  isCorridor,
  isOpen,
  OPEN,
  pillarAt,
  SHELFC,
  shouldMutate,
  CABINET,
  DESK,
  DESK_R,
  floorLight,
  propLight,
  pillarLight,
  spillAt,
  lampOn,
  depthTint,
  PAGES,
  pagePos,
  pageNear,
  presenceCell,
  nextPage,
  guideTarget,
  guideSpot,
  guideAlpha,
  GUIDE,
  SPAWN,
  STAIRS,
  FLOOD,
  STAIR_HOLE,
  stairsSpot,
  stairsNear,
  stairsDir,
  isStairs,
  setArchiveFloor,
  archiveFloor,
  inHallCells,
  fillLightGrid,
  sampleLightGrid,
  DARK_FLOOR_CAL,
  DARK_LEAK,
  type EpochFn,
} from "../../lib/world/archiveLayout";
import * as Layout from "../../lib/world/archiveLayout";
import { maxFlashesPerSecond } from "../../lib/world/archiveFlicker";

const R = 0.3;

test("archive: bố cục tất định (cùng toạ độ ⇒ cùng ô, cạnh, cột)", () => {
  for (let j = -20; j <= 20; j++)
    for (let i = -20; i <= 20; i++) {
      assert.equal(cellBits(i, j), cellBits(i, j));
      for (let d = 0; d < 4; d++) assert.equal(edgeKind(i, j, d), edgeKind(i, j, d));
      assert.equal(pillarAt(i, j), pillarAt(i, j));
    }
});

test("archive: hành lang luôn mở, ô sảnh không phải ô mở, cửa sảnh không có tường", () => {
  for (let j = -30; j <= 30; j++)
    for (let i = -30; i <= 30; i++) {
      const b = cellBits(i, j);
      if (i >= HALL.i0 && i <= HALL.i1 && j >= HALL.j0 && j <= HALL.j1) {
        assert.equal(b, HALLCELL);
        continue;
      }
      if (isCorridor(i, j)) assert.ok(b & OPEN, `hành lang (${i},${j}) phải mở`);
      // kệ chỉ trong phòng
      if (b & SHELFC) assert.ok(!isCorridor(i, j));
    }
  assert.equal(edgeKind(0, 0, 0), 0);
  // hai ô cạnh cửa sảnh có tường quay vào lưới
  assert.equal(edgeKind(-1, 0, 0), 1);
  assert.equal(edgeKind(1, 0, 0), 1);
  // ô cửa sảnh luôn sáng (không hỏng đèn) — ấn tượng đầu
  assert.equal(cellBits(0, 0) & DARK, 0);
});

test("archive: càng sâu càng nhiều ô tối", () => {
  const ratio = (r0: number, r1: number) => {
    let n = 0;
    let dark = 0;
    for (let j = -r1; j <= r1; j++)
      for (let i = -r1; i <= r1; i++) {
        const d = Math.hypot(i, j);
        if (d < r0 || d > r1) continue;
        const b = cellBits(i, j);
        if (!(b & OPEN)) continue;
        n++;
        if (b & DARK) dark++;
      }
    return dark / n;
  };
  assert.ok(ratio(30, 40) > ratio(1, 8) + 0.15, `${ratio(1, 8)} → ${ratio(30, 40)}`);
});

/** loang trên lưới 0,2 m bằng chính hàm va chạm → tập ô tới được */
function flood(ep?: EpochFn, lim = 6) {
  const S = 0.2;
  const min = -lim * CELL - 1;
  const n = Math.ceil((2 * lim * CELL + 2) / S);
  const seen = new Uint8Array(n * n);
  const idx = (x: number, z: number) => Math.round((z - min) / S) * n + Math.round((x - min) / S);
  const q: number[] = [];
  const start = idx(SPAWN.x, SPAWN.z);
  assert.ok(!archiveBlocked(SPAWN.x, SPAWN.z, R, ep), "chỗ xuất hiện bị chặn");
  seen[start] = 1;
  q.push(start);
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
      if (seen[kk]) continue;
      if (archiveBlocked(min + nx * S, min + nz * S, R, ep)) continue;
      seen[kk] = 1;
      q.push(kk);
    }
  }
  return (x: number, z: number) => seen[idx(x, z)] === 1;
}

/** điểm đại diện của ô: tâm, hoặc (ô có bàn đọc chiếm giữa) hai điểm trên trục z cách tâm 1,45 m */
function cellReach(reach: (x: number, z: number) => boolean, i: number, j: number, ep?: EpochFn) {
  // giếng cầu thang: tâm là lỗ sàn → đứng ở chỗ tương tác đầu cầu thang
  if (cellBits(i, j, ep) & STAIRS) {
    const s = stairsSpot(i, j, false);
    return reach(s.x, s.z);
  }
  if (!(cellBits(i, j, ep) & DESK)) return reach(i * CELL, j * CELL);
  return reach(i * CELL, j * CELL + 1.45) || reach(i * CELL, j * CELL - 1.45) || reach(i * CELL + 1.45, j * CELL) || reach(i * CELL - 1.45, j * CELL);
}

test("archive: từ chỗ xuất hiện đi tới được mọi ô mở trong vùng 13 × 13 ô (không ô nào bị bịt kín)", () => {
  const reach = flood();
  assert.ok(reach(EXIT.x, EXIT.z), "tới được cửa sổ trăng (điểm về)");
  let open = 0;
  for (let j = -6; j <= 6; j++)
    for (let i = -6; i <= 6; i++) {
      if (!isOpen(i, j)) continue;
      open++;
      // tâm ô (ô kệ: tâm nằm giữa lối đi; ô bàn đọc: dải trống quanh bàn)
      assert.ok(cellReach(reach, i, j), `ô (${i},${j}) bị bịt kín`);
    }
  assert.ok(open > 90, `quá ít ô mở: ${open}`);
});

test("archive: phòng đổi dạng (epoch) vẫn giữ liên thông", () => {
  const ep: EpochFn = (i, j) => ((i * 7 + j * 13) & 3) + 1;
  const reach = flood(ep);
  for (let j = -6; j <= 6; j++)
    for (let i = -6; i <= 6; i++) if (isOpen(i, j, ep)) assert.ok(cellReach(reach, i, j, ep), `ô (${i},${j}) bị bịt kín (epoch)`);
  // hành lang không đổi theo epoch
  for (let k = -9; k <= 9; k++) assert.equal(cellBits(0, k, ep), cellBits(0, k));
});

test("archive: va chạm tường / cửa / cột / kệ / sảnh", () => {
  // tường sảnh và tường cuối
  assert.ok(archiveBlocked(HALL.innerX - 0.1, -10, R));
  assert.ok(archiveBlocked(0, HALL.end + 0.1, R));
  assert.ok(!archiveBlocked(0, -10, R));
  // đi qua cửa sảnh (giữa) được, mép tường đầu sảnh thì không
  assert.ok(!archiveBlocked(0, -2, R));
  assert.ok(!archiveBlocked(0, -1.5, R));
  assert.ok(archiveBlocked(2.6, -2.2, R));
  assert.ok(archiveBlocked(2.6, -1.8, R));
  assert.ok(!archiveBlocked(2.4, -3.0, R));
  assert.ok(inHall(0, -10) && !inHall(0, 1));
  // tìm một tường, một cửa, một cột, một kệ và kiểm chặn đúng chỗ
  let wall = false;
  let door = false;
  let shelf = false;
  let pillar = false;
  for (let j = -12; j <= 12; j++)
    for (let i = -12; i <= 12; i++) {
      if (!isOpen(i, j)) continue;
      const cx = i * CELL;
      const cz = j * CELL;
      for (let d = 0; d < 4; d++) {
        const k = edgeKind(i, j, d);
        const ex = cx + [0, 2, 0, -2][d];
        const ez = cz + [-2, 0, 2, 0][d];
        if (k) {
          // ngay sát mặt tường (phía ô mở) bị chặn
          const ix = cx + [0, 1.75, 0, -1.75][d];
          const iz = cz + [-1.75, 0, 1.75, 0][d];
          assert.ok(archiveBlocked(ix, iz, R), `cạnh (${i},${j},${d})`);
          if (k === 1) wall = true;
          if (k === 2) door = true;
        } else if (isOpen(i + [0, 1, 0, -1][d], j + [-1, 0, 1, 0][d]) && !(cellBits(i, j) & SHELFC)) {
          // cạnh trống giữa hai ô mở (không kệ): giữa cạnh đi qua được, trừ khi có cột / kệ ô bên kia
          const nb = cellBits(i + [0, 1, 0, -1][d], j + [-1, 0, 1, 0][d]);
          if (!(nb & SHELFC) && d % 2 === 1) assert.ok(!archiveBlocked(ex, ez, R), `cạnh trống (${i},${j},${d})`);
        }
      }
      if (cellBits(i, j) & SHELFC) {
        shelf = true;
        assert.ok(archiveBlocked(cx, cz + 1.2, R), "dãy kệ chặn");
        assert.ok(!archiveBlocked(cx, cz, R), "lối giữa kệ đi được");
      }
      if (pillarAt(i, j)) {
        pillar = true;
        assert.ok(archiveBlocked(i * CELL - 2 + 0.3, j * CELL - 2 + 0.3, R), "cột chặn");
      }
    }
  assert.ok(wall && door && shelf && pillar, `thiếu mẫu: tường ${wall} cửa ${door} kệ ${shelf} cột ${pillar}`);
  // ô đặc: chặn
  for (let j = -6; j <= 6; j++)
    for (let i = -6; i <= 6; i++) if (!isOpen(i, j) && !(cellBits(i, j) & HALLCELL)) assert.ok(archiveBlocked(i * CELL, j * CELL, R));
});

test("archive: máy quay dừng trước tường", () => {
  // trong sảnh: lùi máy về phía tường dọc → bị cắt trước tường
  const t = cameraReach(0, -10, 6, -10);
  assert.ok(t > 0.2 && t < 0.55, `t = ${t}`);
  assert.equal(cameraReach(0, -10, 0, -14), 1);
});

test("archive: chỉ đổi ô phòng ở xa, sau lưng", () => {
  // nhìn về −z; ô phía +z xa → có thể đổi; ô phía trước / gần / hành lang → không
  let some = false;
  for (let j = 3; j <= 8; j++)
    for (let i = -6; i <= 6; i++) {
      if (isCorridor(i, j)) assert.equal(shouldMutate(i, j, 0, 0, 0, -1, 5), false);
      if (shouldMutate(i, j, 0, 0, 0, -1, 5)) some = true;
    }
  assert.ok(some);
  for (let j = -8; j <= -3; j++) for (let i = -6; i <= 6; i++) assert.equal(shouldMutate(i, j, 0, 0, 0, -1, 5), false);
  assert.equal(shouldMutate(1, 1, 0, 0, 0, -1, 5), false);
});

test("archive: tủ hồ sơ / bàn đọc — chỉ trong phòng, bàn chặn giữa ô, có đủ mẫu", () => {
  let cab = 0;
  let desk = 0;
  let deskDark = 0;
  for (let j = -30; j <= 30; j++)
    for (let i = -30; i <= 30; i++) {
      const b = cellBits(i, j);
      if (b & CABINET) {
        cab++;
        assert.ok(b & SHELFC, "tủ hồ sơ là biến thể của ô kệ");
      }
      if (b & DESK) {
        desk++;
        if (b & DARK) deskDark++;
        assert.ok(!isCorridor(i, j) && !(b & SHELFC), `bàn chỉ trong phòng không kệ (${i},${j})`);
        assert.ok(archiveBlocked(i * CELL + DESK_R * 0.5, j * CELL, R), "bàn chặn");
        assert.ok(!archiveBlocked(i * CELL, j * CELL + DESK_R + R + 0.05, R) || archiveBlocked(i * CELL, j * CELL + 1.9, R), "quanh bàn đi được");
      }
    }
  assert.ok(cab > 20 && desk > 20, `thiếu mẫu: tủ ${cab}, bàn ${desk}`);
  assert.ok(deskDark / desk > 0.4, `bàn đọc chủ yếu trong ô tối: ${deskDark}/${desk}`);
});

test("archive: ánh sáng nướng theo ô — ô tối tối thật, càng nhiều đèn hỏng quanh càng tối", () => {
  let darkSeen = 0;
  for (let j = -20; j <= 20; j++)
    for (let i = -20; i <= 20; i++) {
      const b = cellBits(i, j);
      if (!(b & OPEN)) {
        assert.equal(floorLight(i, j), 0);
        continue;
      }
      if (lampOn(i, j)) {
        assert.equal(floorLight(i, j), 1);
        assert.equal(propLight(i, j), 1);
        continue;
      }
      darkSeen++;
      const sp = spillAt(i, j);
      assert.ok(sp >= 0 && sp <= 1);
      assert.ok(Math.abs(floorLight(i, j) - sp * sp) < 1e-9);
      assert.ok(propLight(i, j) <= 0.06 + 1e-9, "tường / kệ ô tối chỉ còn ánh sáng tràn");
    }
  assert.ok(darkSeen > 50);
  for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) assert.ok(pillarLight(i, j) >= 0 && pillarLight(i, j) <= 1);
  // độ sâu: tối + lạnh dần (xanh giữ nhiều hơn đỏ)
  const a = depthTint(0, [0, 0, 0]);
  const b = depthTint(1, [0, 0, 0]);
  assert.deepEqual(a, [1, 1, 1]);
  assert.ok(b[2] < 1 && b[0] < b[1] && b[1] < b[2]);
});

test("archive: 5 trang Hồi âm nằm trên sàn đi tới được, nhặt theo khoảng cách", () => {
  const reach = flood(undefined, 16);
  PAGES.forEach((pg, k) => {
    assert.ok(isCorridor(pg.i, pg.j), `trang ${k} trên hành lang (luôn mở)`);
    const { x, z } = pagePos(k);
    assert.ok(!archiveBlocked(x, z, R), `trang ${k} không nằm trong vật cản`);
    assert.ok(reach(x, z), `trang ${k} đi tới được`);
    assert.equal(pageNear(x + 0.5, z, 0), k);
    assert.equal(pageNear(x + 0.5, z, 1 << k), -1, "đã nhặt thì không nhặt lại");
  });
  assert.equal(pageNear(0, -10, 0), -1);
});

test("archive: Người thủ thư — hiện ở nơi hồ sơ vừa đối soát, đứng yên, chỉ về trang kế tiếp, tan dần chậm", () => {
  // bỏ hẳn quy tắc "chỉ di chuyển khi không bị nhìn" (trùng Weeping Angels / SCP-173): không còn API di chuyển / xuất hiện sau lưng
  const L = Layout as unknown as Record<string, unknown>;
  assert.equal(L.presenceStep, undefined);
  assert.equal(L.presenceRespawn, undefined);
  // trang kế tiếp theo thứ tự (sâu dần); đủ trang → chỉ về ô cửa trăng
  assert.equal(nextPage(0), 0);
  assert.equal(nextPage(0b00001), 1);
  assert.equal(nextPage(0b11011), 2);
  assert.equal(nextPage(0b11111), -1);
  assert.deepEqual(guideTarget(0b00001), pagePos(1));
  assert.deepEqual(guideTarget(0b11111), { x: EXIT.x, z: EXIT.z });
  // vừa nhặt trang k (theo thứ tự) → đứng gần chỗ trang đó, nhìn thấy được, ưu tiên phía trang kế tiếp
  let found = 0;
  let toward = 0;
  PAGES.forEach((_, k) => {
    const got = (1 << (k + 1)) - 1;
    const src = pagePos(k);
    const tgt = guideTarget(got);
    const r = guideSpot(src.x, src.z, tgt.x, tgt.z);
    assert.deepEqual(guideSpot(src.x, src.z, tgt.x, tgt.z), r, "tất định");
    if (!r) return;
    found++;
    if ((r[0] * CELL - src.x) * (tgt.x - src.x) + (r[1] * CELL - src.z) * (tgt.z - src.z) > 0) toward++;
  });
  assert.ok(found >= 4, `ít chỗ đứng: ${found}`);
  assert.ok(toward >= found - 1, `không chỉ về phía đích: ${toward}/${found}`);
  // mọi nơi đối soát: chỗ đứng là ô đứng được, cách 1–2 ô (không bao giờ là ô người chơi đứng), không bị tường che
  let n = 0;
  for (let t = 0; t < 300; t++) {
    const sx = (((t * 37) % 41) - 20) * 1.3;
    const sz = (((t * 23) % 37) - 4) * 1.4;
    if (archiveBlocked(sx, sz, R) || inHall(sx, sz)) continue;
    const r = guideSpot(sx, sz, sx + 10, sz - 7);
    if (!r) continue;
    n++;
    const ch = Math.max(Math.abs(r[0] - Math.round(sx / CELL)), Math.abs(r[1] - Math.round(sz / CELL)));
    assert.ok(ch >= 1 && ch <= 2, `xa / gần quá: ${ch}`);
    assert.ok(presenceCell(r[0], r[1]));
    assert.ok(cameraReach(sx, sz, r[0] * CELL, r[1] * CELL, undefined, 0.05) >= 0.97, "nhìn thấy được từ chỗ đối soát");
  }
  assert.ok(n > 100, `ít mẫu: ${n}`);
  // hiện dần → đứng → tan dần → hết; đổi chậm (không chớp)
  assert.equal(guideAlpha(-1), 0);
  assert.equal(guideAlpha(0), 0);
  assert.equal(guideAlpha(GUIDE.in + 1), 1);
  assert.equal(guideAlpha(GUIDE.in + GUIDE.hold + GUIDE.out + 0.01), 0);
  let prev = 0;
  for (let a = 0; a < 15; a += 0.01) {
    const v = guideAlpha(a);
    assert.ok(Math.abs(v - prev) <= 0.01 / Math.min(GUIDE.in, GUIDE.out) + 1e-9, "đổi độ hiện chậm");
    prev = v;
  }
  assert.ok(maxFlashesPerSecond(guideAlpha, -1, 15) <= 1);
});

test("archive: tầng sâu — tất định theo tầng, tầng 0 giữ bố cục gốc, càng sâu càng nhiều đèn hỏng, không có sảnh", () => {
  const snap = () => {
    const a: number[] = [];
    for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) a.push(cellBits(i, j));
    return a.join(",");
  };
  const darkRatio = () => {
    let n = 0;
    let d = 0;
    for (let j = -15; j <= 15; j++)
      for (let i = -15; i <= 15; i++) {
        const b = cellBits(i, j);
        if (!(b & OPEN)) continue;
        n++;
        if (b & DARK) d++;
      }
    return d / n;
  };
  try {
    const f0 = snap();
    const r0 = darkRatio();
    setArchiveFloor(2);
    assert.equal(archiveFloor(), 2);
    const f2 = snap();
    assert.notEqual(f2, f0, "tầng 2 phải khác tầng 0");
    assert.equal(snap(), f2, "tất định");
    assert.ok(darkRatio() > r0 + 0.1, `tầng 2 phải tối hơn: ${r0} → ${darkRatio()}`);
    // không còn sảnh (ô sảnh thành ô thường), hành lang vẫn luôn mở
    assert.ok(!inHallCells(0, -3));
    assert.ok(!inHall(0, -10));
    for (let k = -9; k <= 9; k++) assert.ok(cellBits(0, k) & OPEN);
    setArchiveFloor(99);
    assert.equal(archiveFloor(), 9, "kẹp tầng sâu nhất");
    setArchiveFloor(0);
    assert.equal(snap(), f0, "về tầng 0 → đúng bố cục gốc");
  } finally {
    setArchiveFloor(0);
  }
});

test("archive: giếng cầu thang — cùng vị trí ở mọi tầng, ô phòng mở kề hành lang, lỗ sàn chặn, chỗ tương tác đứng được", () => {
  const stairs: [number, number][] = [];
  for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) if (isStairs(i, j)) stairs.push([i, j]);
  assert.ok(stairs.length >= 8, `quá ít giếng: ${stairs.length}`);
  try {
    for (const f of [0, 1, 3, 9]) {
      setArchiveFloor(f);
      for (const [i, j] of stairs) {
        const b = cellBits(i, j);
        assert.ok(b & OPEN && b & STAIRS, `giếng (${i},${j}) tầng ${f}`);
        assert.equal(b & (SHELFC | DESK | FLOOD), 0);
        assert.ok(!isCorridor(i, j));
        // ô hành lang kề phía lối vào (không có tường giữa)
        const w = stairsDir(i);
        assert.ok(isCorridor(i + (w === 1 ? 1 : -1), j));
        assert.equal(edgeKind(i, j, w), 0);
        // tâm lỗ bị chặn; hai chỗ tương tác (xuống / lên) đứng được
        assert.ok(archiveBlocked(i * CELL, j * CELL, R), "lỗ sàn phải chặn");
        for (const up of [false, true]) {
          const s = stairsSpot(i, j, up);
          assert.ok(!archiveBlocked(s.x, s.z, R), `chỗ ${up ? "lên" : "xuống"} của (${i},${j}) bị chặn`);
          assert.deepEqual(stairsNear(s.x, s.z), [i, j]);
        }
      }
    }
  } finally {
    setArchiveFloor(0);
  }
  // không có giếng sát cửa
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) assert.ok(!isStairs(i, j));
  assert.ok(STAIR_HOLE.near + 0.9 <= CELL / 2 + 0.001);
});

test("archive: tầng sâu vẫn liên thông từ giếng cầu thang (không bị nhốt khi xuống)", () => {
  try {
    for (const f of [1, 4]) {
      setArchiveFloor(f);
      const s0 = stairsSpot(-2, -4, false);
      assert.ok(isStairs(-2, -4));
      // loang từ chỗ đứng ở đầu cầu thang
      const S = 0.2;
      const lim = 6;
      const min = -lim * CELL - 1;
      const n = Math.ceil((2 * lim * CELL + 2) / S);
      const seen = new Uint8Array(n * n);
      const idx = (x: number, z: number) => Math.round((z - min) / S) * n + Math.round((x - min) / S);
      const q = [idx(s0.x, s0.z)];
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
      const reach = (x: number, z: number) => seen[idx(x, z)] === 1;
      for (let j = -5; j <= 5; j++)
        for (let i = -5; i <= 5; i++) if (isOpen(i, j)) assert.ok(cellReach(reach, i, j), `tầng ${f}: ô (${i},${j}) bị bịt kín`);
    }
  } finally {
    setArchiveFloor(0);
  }
});

test("archive: lưới ánh sáng nội suy — liền mạch ở mép ô, đúng giá trị ở tâm ô, ô đặc lấp bằng ô mở kề", () => {
  const n = 13;
  const i0 = -6;
  const j0 = -6;
  const g = new Float32Array(n * n * 4);
  fillLightGrid(g, i0, j0, n);
  for (let j = j0 + 1; j < j0 + n - 1; j++)
    for (let i = i0 + 1; i < i0 + n - 1; i++) {
      const b = cellBits(i, j);
      const atC = sampleLightGrid(g, i0, j0, n, i * CELL, j * CELL, 0);
      if (b & OPEN) {
        // tâm ô: đúng hệ số của ô (sáng 1; tối spill² / hiệu chỉnh)
        const want = b & DARK ? spillAt(i, j) ** 2 / DARK_FLOOR_CAL : 1;
        assert.ok(Math.abs(atC - want) < 1e-4, `tâm (${i},${j}) ${atC} ≠ ${want}`);
        const atG = sampleLightGrid(g, i0, j0, n, i * CELL, j * CELL, 1);
        assert.ok(Math.abs(atG - (b & DARK ? DARK_LEAK * spillAt(i, j) : 1)) < 1e-4);
      } else {
        // ô đặc: không tối đen giữa hai ô sáng (tường không bị kéo tối)
        let c = 0;
        for (let d = 0; d < 4; d++) if (lampOn(i + DIR4[d][0], j + DIR4[d][1])) c++;
        if (c === 4) assert.ok(atC > 0.99);
      }
      // liền mạch: hai phía sát mép ô (±1 mm) gần như bằng nhau
      for (const [dx, dz] of [
        [CELL / 2, 0],
        [0, CELL / 2],
      ]) {
        const a = sampleLightGrid(g, i0, j0, n, i * CELL + dx - 0.001, j * CELL + dz - 0.001, 0);
        const c2 = sampleLightGrid(g, i0, j0, n, i * CELL + dx + 0.001, j * CELL + dz + 0.001, 0);
        assert.ok(Math.abs(a - c2) < 0.01, `đường nối ở mép ô (${i},${j}): ${a} / ${c2}`);
      }
    }
});
const DIR4 = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

test("archive: vũng nước ngập — chỉ ô mở không đồ đạc, nhiều hơn ở tầng sâu", () => {
  const count = () => {
    let c = 0;
    for (let j = -20; j <= 20; j++)
      for (let i = -20; i <= 20; i++) {
        const b = cellBits(i, j);
        if (b & FLOOD) {
          c++;
          assert.ok(b & OPEN);
          assert.equal(b & (SHELFC | DESK | STAIRS | HALLCELL), 0);
        }
      }
    return c;
  };
  try {
    const c0 = count();
    setArchiveFloor(3);
    const c3 = count();
    assert.ok(c0 > 5 && c3 > c0 * 2, `${c0} → ${c3}`);
  } finally {
    setArchiveFloor(0);
  }
});
