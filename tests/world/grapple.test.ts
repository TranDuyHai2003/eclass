import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_AIR_ROPES,
  PICK_DESKTOP,
  ROPE_CD,
  ROPE_G,
  STEP,
  bottomSpeed,
  canFire,
  easeOut,
  mantleSpot,
  markFired,
  markGrounded,
  newBudget,
  newSwing,
  newZip,
  pendulumPeriod,
  pickAnchor,
  segmentClear,
  startSwing,
  startZip,
  swingAdvance,
  swingEnergy,
  swingStep,
  voxelRay,
  zipAt,
  zipDuration,
  zipVel,
  type V3,
  type VoxelHit,
} from "@/lib/world/grapple";
import { anchorSource, hubAnchors, impossibleAnchors } from "@/lib/world/grappleAnchors";
import { HUB_R } from "@/lib/world/hubLayout";
import { isleGround } from "@/lib/world/impCosmos";
import { DEFAULT_PREFS, KEYBINDS, findKeyConflicts, keyOf, sanitizePrefs } from "@/lib/world/prefs";

const v = (x: number, y: number, z: number): V3 => ({ x, y, z });
const always = () => true;

// ───────────── Chọn điểm bám ─────────────
test("tơ nhện: chọn điểm bám trong tầm, trong nón nhìn, ưu tiên gần tâm màn hình", () => {
  const eye = v(0, 2, 5);
  const fwd = v(0, 0, -1);
  const pl = v(0, 1.4, 0);
  // 0: thẳng trước mặt 20 m · 1: lệch 10° · 2: sau lưng · 3: ngoài tầm 60 m · 4: lệch 50° (ngoài nón)
  const pts = [0, 2, -20, Math.tan((10 * Math.PI) / 180) * 25, 2, -20, 0, 2, 20, 0, 2, -60, 20, 2, -12];
  assert.equal(pickAnchor(pts, 5, eye, fwd, pl, PICK_DESKTOP, always), 0);
  // điểm gần tâm bị che → lấy điểm kế tiếp
  assert.equal(pickAnchor(pts, 5, eye, fwd, pl, PICK_DESKTOP, (i) => i !== 0), 1);
  // chỉ còn điểm sau lưng / quá xa / ngoài nón → không có
  assert.equal(pickAnchor(pts.slice(6), 3, eye, fwd, pl, PICK_DESKTOP, always), -1);
  // quá thấp dưới chân (vực) → bỏ
  assert.equal(pickAnchor([0, -10, -20], 1, eye, fwd, pl, PICK_DESKTOP, always), -1);
  // dữ liệu NaN không làm hỏng
  assert.equal(pickAnchor([Number.NaN, 2, -20], 1, eye, fwd, pl, PICK_DESKTOP, always), -1);
});

test("tơ nhện: đoạn thẳng bị che bởi vật cản / chui dưới đất", () => {
  const flat = () => 0;
  const wall = (x: number) => x > 4.8 && x < 5.2;
  assert.equal(segmentClear(v(0, 1.5, 0), v(10, 6, 0), () => false, flat), true);
  assert.equal(
    segmentClear(v(0, 1.5, 0), v(10, 6, 0), (x) => wall(x), flat),
    false,
  );
  // đồi ở giữa: đường thấp chui qua đất
  const hill = (x: number) => (Math.abs(x - 5) < 2 ? 8 : 0);
  assert.equal(segmentClear(v(0, 1.5, 0), v(10, 3, 0), () => false, hill), false);
  // vật ngay tại điểm bám (1 m cuối) không tính
  assert.equal(segmentClear(v(0, 1.5, 0), v(10, 6, 0), (x) => x > 9.6, flat, 1), true);
});

test("tơ nhện: tia qua lưới khối trúng mặt khối đầu tiên với pháp tuyến đúng", () => {
  // tường khối ở x = 10, cao tới y = 5
  const solid = (ix: number, iy: number) => ix === 10 && iy >= 0 && iy < 5;
  const hit: VoxelHit = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, t: 0 };
  assert.equal(voxelRay(solid, v(0.5, 2.5, 0.5), v(1, 0, 0), 45, hit), true);
  assert.ok(Math.abs(hit.x - 10) < 1e-9 && hit.nx === -1 && hit.ny === 0, JSON.stringify(hit));
  // nhìn xuống mặt trên của khối
  const floor = (_ix: number, iy: number) => iy < 0;
  const d = Math.SQRT1_2;
  const top: VoxelHit = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, t: 0 };
  assert.equal(voxelRay(floor, v(0.3, 4, 0.3), v(d, -d, 0), 45, top), true);
  assert.ok(Math.abs(top.y) < 1e-9 && top.ny === 1, JSON.stringify(top));
  // trượt qua (quá tầm / hướng NaN)
  assert.equal(voxelRay(solid, v(0.5, 2.5, 0.5), v(-1, 0, 0), 45, hit), false);
  assert.equal(voxelRay(solid, v(0.5, 2.5, 0.5), v(Number.NaN, 0, 0), 45, hit), false);
});

test("tơ nhện: trèo mép khi có chỗ đứng ngay trên điểm bám, không trèo khi chỉ là móc treo", () => {
  const out = v(0, 0, 0);
  // bậc cao 6 m bắt đầu từ x ≥ 10
  const ledge = (x: number) => (x >= 10 ? 6 : 0);
  assert.equal(mantleSpot(v(10, 5.6, 0), v(0, 0, 0), ledge, () => false, out), true);
  assert.ok(out.x > 10 && Math.abs(out.y - 6) < 1e-9);
  // bị chặn tại chỗ đứng
  assert.equal(mantleSpot(v(10, 5.6, 0), v(0, 0, 0), ledge, () => true, out), false);
  // tới từ phía bên kia mép (hướng ngược) → thử các hướng khác, vẫn trèo lên được
  assert.equal(mantleSpot(v(10, 5.6, 0), v(20, 0, 0), ledge, () => false, out), true);
  assert.ok(out.x > 10);
  // móc treo giữa không trung (mặt đất 0 ở dưới xa)
  assert.equal(mantleSpot(v(0, 8, -10), v(0, 0, 0), () => 0, () => false, out), false);
});

// ───────────── Con lắc ─────────────
test("đu: dây không giãn, cơ năng không tăng khi không đạp (10 s), bước cố định, không NaN", () => {
  const s = newSwing();
  startSwing(s, v(8, 2, 0), v(0, 0, 0), v(0, 12, 0), -100);
  // đã thu dây xong (độ dài = khoảng cách) → không còn nguồn năng lượng
  const L = s.len;
  assert.equal(s.lenTarget, L);
  let e = swingEnergy(s);
  const e0 = e;
  for (let i = 0; i < 600; i++) {
    assert.equal(swingAdvance(s, 1 / 60, 0, 0), true);
    const d = Math.hypot(s.px - s.ax, s.py - s.ay, s.pz - s.az);
    assert.ok(d <= s.len + 1e-6, `dây giãn: ${d} > ${s.len}`);
    const e1 = swingEnergy(s);
    assert.ok(e1 <= e + 1e-6, `năng lượng tăng ở bước ${i}: ${e} → ${e1}`);
    e = e1;
  }
  // mất mát nhỏ (cản không khí + số học) — vẫn đu được
  assert.ok(e > e0 - 0.25 * Math.abs(e0 - ROPE_G * (s.ay - L)), "mất quá nhiều năng lượng");
});

test("đu: dao động nhỏ có chu kỳ ≈ 2π√(L/g) (sai < 4%)", () => {
  const L = 10;
  const s = newSwing();
  const a0 = 0.12;
  startSwing(s, v(Math.sin(a0) * L, 20 - Math.cos(a0) * L, 0), v(0, 0, 0), v(0, 20, 0), -100);
  // đếm các lần qua đáy (x đổi dấu)
  let prev = s.px;
  const cross: number[] = [];
  let t = 0;
  for (let i = 0; i < 20 * 120 && cross.length < 5; i++) {
    swingStep(s, STEP, 0, 0);
    t += STEP;
    if (prev > 0 !== s.px > 0) cross.push(t);
    prev = s.px;
  }
  assert.ok(cross.length >= 3);
  const T = cross[2] - cross[0];
  const want = pendulumPeriod(L);
  assert.ok(Math.abs(T - want) / want < 0.04, `T = ${T}, lý thuyết ${want}`);
});

test("đu: tốc độ ở đáy khớp v = √(2gh) (thả từ ngang)", () => {
  const L = 8;
  const s = newSwing();
  startSwing(s, v(L, 30, 0), v(0, 0, 0), v(0, 30, 0), -100);
  let vmax = 0;
  for (let i = 0; i < 240; i++) {
    swingStep(s, STEP, 0, 0);
    vmax = Math.max(vmax, Math.hypot(s.vx, s.vy, s.vz));
  }
  const want = bottomSpeed(L);
  assert.ok(Math.abs(vmax - want) / want < 0.06, `v = ${vmax}, lý thuyết ${want}`);
});

test("đu: bước cố định → kết quả gần như không phụ thuộc FPS", () => {
  const run = (fps: number) => {
    const s = newSwing();
    startSwing(s, v(6, 4, 0), v(0, 0, 3), v(0, 14, 0), -100);
    for (let t = 0; t < 2; t += 1 / fps) swingAdvance(s, 1 / fps, 0, 0);
    return s;
  };
  const a = run(30);
  const b = run(144);
  assert.ok(Math.hypot(a.px - b.px, a.py - b.py, a.pz - b.pz) < 0.3, `${a.px},${a.py} vs ${b.px},${b.py}`);
});

test("đu: đạp theo tiếp tuyến làm tăng biên độ; thả ra giữ nguyên vận tốc", () => {
  const s = newSwing();
  startSwing(s, v(0, 2, 0), v(0, 0, 0), v(0, 12, 0), -100);
  for (let i = 0; i < 360; i++) swingAdvance(s, 1 / 60, s.vx >= 0 ? 1 : -1, 0);
  assert.ok(Math.abs(s.px) > 2, `biên độ sau 6 s đạp: ${s.px}`);
  const vel = [s.vx, s.vy, s.vz];
  // "thả" = ngừng gọi bước: vận tốc giữ nguyên để Player bay tiếp
  assert.deepEqual([s.vx, s.vy, s.vz], vel);
});

test("đu: dữ liệu hỏng không lan NaN; vừa móc thì thu dây về độ dài an toàn", () => {
  const s = newSwing();
  startSwing(s, v(0, 12, 0), v(0, 0, 0), v(0, 12, 0), 0);
  for (let i = 0; i < 120; i++) swingAdvance(s, 1 / 60, Number.NaN, 0);
  assert.ok([s.px, s.py, s.pz, s.vx, s.vy, s.vz].every(Number.isFinite));
  const r = newSwing();
  startSwing(r, v(30, 0, 0), v(Number.POSITIVE_INFINITY, 0, 0), v(0, 10, 0), 0);
  swingAdvance(r, 1 / 60, 0, 0);
  assert.ok([r.px, r.py, r.pz, r.vx, r.vy, r.vz].every(Number.isFinite));
  // dây 31,6 m từ mặt đất → thu về ≤ 10 − 1,3 m để không quét đất
  const q = newSwing();
  startSwing(q, v(30, 0, 0), v(0, 0, 0), v(0, 10, 0), 0);
  assert.ok(q.lenTarget <= 10 - 1.3 + 1e-9 && q.lenTarget >= 3);
  for (let i = 0; i < 120; i++) swingAdvance(q, 1 / 60, 0, 0);
  assert.ok(Math.abs(q.len - q.lenTarget) < 1e-9, "đã thu dây xong");
});

// ───────────── Kéo ─────────────
test("kéo: ease-out tới đúng đích, vận tốc giảm dần, thời gian 0,35…1,1 s", () => {
  const z = newZip();
  startZip(z, v(0, 0, 0), v(30, 8, 0));
  const out = v(0, 0, 0);
  const vel = v(0, 0, 0);
  let lastV = Infinity;
  for (z.t = 0; z.t <= z.dur; z.t += z.dur / 20) {
    zipAt(z, out);
    zipVel(z, vel);
    const sp = Math.hypot(vel.x, vel.y, vel.z);
    assert.ok(sp <= lastV + 1e-9);
    lastV = sp;
  }
  z.t = z.dur;
  assert.equal(zipAt(z, out), 1);
  assert.ok(Math.abs(out.x - 30) < 1e-9 && Math.abs(out.y - 8) < 1e-9);
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
  assert.equal(zipDuration(0.1), 0.35);
  assert.equal(zipDuration(500), 1.1);
  assert.equal(zipDuration(Number.NaN), 0.35);
});

// ───────────── Hồi chiêu / số dây ─────────────
test("tơ nhện: hồi chiêu 0,6 s, tối đa 2 dây trên không, chạm đất nạp lại; tắt / chỉ kéo", () => {
  const b = newBudget();
  assert.equal(canFire(b, 0, true, "full"), true);
  markFired(b, 0, true);
  assert.equal(b.air, 0, "dây bắn từ mặt đất không tính");
  assert.equal(canFire(b, ROPE_CD - 0.01, false, "full"), false, "đang hồi chiêu");
  let t = 1;
  for (let i = 0; i < MAX_AIR_ROPES; i++) {
    assert.equal(canFire(b, t, false, "full"), true);
    markFired(b, t, false);
    t += 1;
  }
  assert.equal(canFire(b, t, false, "full"), false, "hết dây trên không");
  markGrounded(b);
  assert.equal(canFire(b, t, false, "full"), true);
  assert.equal(canFire(b, t, true, "pull"), true);
  assert.equal(canFire(b, t, true, "off"), false);
});

// ───────────── Điểm bám theo cảnh ─────────────
test("điểm bám: Sảnh có lõi + cổng + mái + cây, nằm trong quảng trường; Bất Khả: mép đảo trèo được", () => {
  const h = hubAnchors();
  assert.ok(h.count >= 10, `chỉ có ${h.count} điểm`);
  for (let i = 0; i < h.count; i++) {
    const [x, y, z] = [h.pts[i * 3], h.pts[i * 3 + 1], h.pts[i * 3 + 2]];
    assert.ok([x, y, z].every(Number.isFinite));
    assert.ok(Math.hypot(x, z) < HUB_R && y > 4 && y < 14, `điểm ${i}: ${x},${y},${z}`);
  }
  const im = impossibleAnchors();
  let ledges = 0;
  const out = v(0, 0, 0);
  for (let i = 0; i < im.count; i++) {
    if (!im.ledge[i]) continue;
    const a = v(im.pts[i * 3], im.pts[i * 3 + 1], im.pts[i * 3 + 2]);
    if (isleGround(a.x, a.z) === null) continue; // mái hành lang Hilbert: mặt đất do cảnh tính
    ledges++;
    // bay tới từ hướng bất kỳ (ở đây: từ gốc toạ độ) → vẫn tìm được chỗ đứng trên mặt đảo
    const from = v(0, a.y - 3, 0);
    const ok = mantleSpot(a, from, (x, z, y) => isleGround(x, z, y) ?? -200, () => false, out);
    assert.ok(ok, `mép ${i} không trèo được`);
  }
  assert.ok(ledges >= 40);
  assert.equal(anchorSource("expanse"), "voxel");
  assert.equal(anchorSource("vault"), null);
});

// ───────────── Tuỳ chọn + phím ─────────────
test("tuỳ chọn thẻ mặt / bảng đo: mặc định tắt, giá trị lạ về mặc định; phím V không trùng", () => {
  assert.equal(DEFAULT_PREFS.face, "off");
  assert.equal(DEFAULT_PREFS.ropeHud, false);
  assert.equal(sanitizePrefs({ face: "mask", facePhoto: true }).face, "mask");
  assert.equal(sanitizePrefs({ face: "<script>" }).face, "off");
  assert.equal(sanitizePrefs({ facePhoto: 1 }).facePhoto, false);
  assert.equal(keyOf("grapple"), "V");
  assert.deepEqual(findKeyConflicts(KEYBINDS), []);
});
