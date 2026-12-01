/**
 * Lượt "Sống động" của nhà máy (docs/ai-reviews/factory-map/PLAN.md "Sống động: ngày đêm + âm thanh + VFX"): chu kỳ ngày – đêm (giờ,
 * trọng số, bảng màu, hướng sáng lượng tử hoá → cache bóng), đèn trạng thái đọc rõ ở MỌI giờ, trộn âm nền (mật độ máy bão hoà, trần
 * gain, đêm / cinematic / tạm dừng), luật âm sự kiện (kẹt chỉ khi chuyển, so bố cục), tuyến thuyền / chỗ sóng vỗ vách đá, cờ nhịp sáng
 * băng trong instanceColor.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { KIND, TER } from "../../lib/world/factory/defs";
import { CYCLE, CYCLE_LEN, ELEV_STEP_DEG, blendLook, cycleHour, dayWeights, fmtHour, hourNow, lampContrast, lightDir, newLiveLook } from "../../components/world/factory/factoryDay";
import { ISLANDS } from "../../components/world/factory/factoryLook";
import { AMB_CAP, ambMix, jamRule, layoutDiff, volGain, SndLog, type AmbIn } from "../../components/world/factory/factoryAmbMix";
import { BOAT_CLEAR, boatLanes, boatPose, surfPeriod, surfSpots } from "../../components/world/factory/seaPlan";
import { FactoryRender, RCFG, type RenderSrc } from "../../components/world/factory/factoryRender";
import type { MirrorEnt } from "../../components/world/factory/factoryState";

test("chu kỳ: bắt đầu 9:30, trọn vòng 18 phút, đêm (18 h → 6 h) chiếm 1/3, giờ tăng đơn điệu trong vòng", () => {
  assert.equal(CYCLE_LEN, 1080);
  assert.ok(Math.abs(cycleHour(0) - CYCLE.startH) < 1e-9);
  assert.ok(Math.abs(cycleHour(CYCLE_LEN) - CYCLE.startH) < 1e-9);
  // 8,5 giờ game ban ngày (9:30 → 18:00) = 510 s; tiếp 12 giờ đêm = 360 s
  assert.ok(Math.abs(cycleHour(510) - 18) < 1e-9);
  assert.ok(Math.abs(cycleHour(510 + 360) - 6) < 1e-9);
  let night = 0;
  let prev = cycleHour(0);
  for (let s = 1; s <= CYCLE_LEN; s++) {
    const h = cycleHour(s);
    if (h >= 18 || h < 6) night++;
    const dh = (h - prev + 24) % 24;
    assert.ok(dh > 0 && dh < 0.04, `giờ tăng đều (${prev} → ${h})`);
    prev = h;
  }
  assert.equal(night, 360);
  assert.equal(fmtHour(9.5), "09:30");
  assert.equal(hourNow("off", 123), 12);
  assert.ok(Math.abs(hourNow("clock", 0, new Date(2026, 11, 1, 21, 15)) - 21.25) < 1e-9);
});

test("trọng số: trưa = ngày nguyên bản, nửa đêm = đêm, sát hoàng hôn = nắng vàng; 'tắt' trả đúng bảng màu đảo", () => {
  const noon = dayWeights(12);
  assert.equal(noon.n, 0);
  assert.equal(noon.g, 0);
  const mid = dayWeights(0);
  assert.equal(mid.n, 1);
  assert.equal(mid.g, 0);
  assert.ok(dayWeights(17.6).g > 0.8, "17:36 nắng vàng");
  assert.ok(dayWeights(6.3).g > 0.8, "6:18 bình minh vàng");
  for (const id of ["binhLuu", "eoBacDa"] as const) {
    const L = ISLANDS[id];
    const lk = blendLook(L, noon, newLiveLook());
    assert.ok(Math.abs(lk.key - L.key) < 1e-9);
    assert.equal(lk.sunCol.getHexString(), new THREE.Color(L.sunCol).getHexString());
    assert.equal(lk.shallow.getHexString(), new THREE.Color(L.shallow).getHexString());
    assert.equal(lk.skyZen.getHexString(), new THREE.Color(L.skyZen).getHexString());
    assert.equal(lk.glowK, 1);
    assert.equal(lk.night, 0);
    // đêm: tối hơn nhưng không tắt hẳn; đèn trạng thái mạnh hơn
    const nk = blendLook(L, mid, newLiveLook());
    assert.ok(nk.key < L.key * 0.4 && nk.key > 0.4);
    assert.ok(nk.hemi > 0.5);
    assert.ok(nk.glowK > 1.8);
    // nước giữ bản sắc đảo: hai đảo vẫn khác màu lúc đêm
  }
  const a = blendLook(ISLANDS.binhLuu, mid, newLiveLook()).shallow;
  const b = blendLook(ISLANDS.eoBacDa, mid, newLiveLook()).shallow;
  assert.notEqual(a.getHexString(), b.getHexString());
});

test("hướng sáng: giữ phương vị nắng đảo, độ cao lượng tử hoá 1,5° → shadow map chỉ vẽ lại ít lần trong cả vòng", () => {
  const L = ISLANDS.binhLuu;
  const az0 = Math.atan2(L.sun[2], L.sun[0]);
  const seen = new Set<string>();
  let changes = 0;
  let prev = "";
  // 60 khung / s trong cả vòng chu kỳ
  for (let f = 0; f < CYCLE_LEN * 60; f += 1) {
    const d = lightDir(L.sun, dayWeights(cycleHour(f / 60)));
    const k = d.toArray().map((v) => v.toFixed(5)).join(",");
    if (k !== prev) changes++;
    prev = k;
    seen.add(k);
    if (f % 600 === 0) {
      assert.ok(Math.abs(Math.atan2(d.z, d.x) - az0) < 1e-6, "phương vị không đổi");
      const e = (Math.asin(d.y) * 180) / Math.PI;
      assert.ok(Math.abs(e / ELEV_STEP_DEG - Math.round(e / ELEV_STEP_DEG)) < 1e-6, "độ cao là bội 1,5°");
    }
  }
  assert.ok(changes <= 60, `đổi hướng ${changes} lần / 18 phút`);
  // giữa trưa (10–14 h) hướng sáng đứng yên
  const a = lightDir(L.sun, dayWeights(10)).toArray().join();
  const b = lightDir(L.sun, dayWeights(14)).toArray().join();
  assert.equal(a, b);
});

test("đèn trạng thái xanh / vàng / đỏ đọc rõ ở MỌI giờ (tương phản với sàn không thấp hơn ban ngày), đêm nổi hơn", () => {
  const cols = ["#5cf08f", "#ffc857", "#ff5d5d"].map((c) => new THREE.Color(c));
  for (const id of ["binhLuu", "eoBacDa"] as const) {
    const L = ISLANDS[id];
    for (const c of cols) {
      const noon = lampContrast(L, 12, c);
      for (let h = 0; h < 24; h += 0.5) assert.ok(lampContrast(L, h, c) >= noon * 0.98, `${id} ${c.getHexString()} ${h}h`);
      assert.ok(lampContrast(L, 0, c) > noon * 2.5, "đêm nổi gấp nhiều lần");
    }
  }
});

const base: AmbIn = { working: 0, beltsMoving: 0, running: true, speed: 1, night: 0, dist: 20, cine: false };
test("âm nền: tiếng máy tăng theo mật độ nhưng bão hoà, im khi tạm dừng; mọi lớp ≤ trần; đêm không chim, gió dịu; cinematic hạ nền", () => {
  const h = (w: number) => ambMix({ ...base, working: w }).hum;
  assert.equal(h(0), 0);
  assert.ok(h(3) > 0 && h(6) > h(3) && h(18) > h(6));
  assert.ok(h(60) < h(18) * 1.1, "bão hoà");
  assert.equal(ambMix({ ...base, working: 20, running: false }).hum, 0);
  assert.equal(ambMix({ ...base, beltsMoving: 50, running: false }).belt, 0);
  assert.ok(ambMix({ ...base, beltsMoving: 50 }).belt > ambMix({ ...base, beltsMoving: 5 }).belt);
  for (const w of [0, 5, 50, 500])
    for (const n of [0, 1])
      for (const dist of [5, 20, 80]) {
        const m = ambMix({ ...base, working: w, beltsMoving: w * 3, night: n, dist });
        for (const k of ["sea", "surf", "wind", "hum", "belt"] as const) assert.ok(m[k] >= 0 && m[k] <= AMB_CAP, `${k} ${m[k]}`);
        assert.ok(m.humRate <= 8 && m.beltRate <= 12, "nhịp đập không quá nhanh");
      }
  assert.equal(ambMix({ ...base, night: 1 }).gullEvery, 0);
  assert.ok(ambMix({ ...base, night: 0 }).gullEvery > 10);
  assert.ok(ambMix({ ...base, night: 1 }).wind < ambMix(base).wind);
  assert.ok(Math.abs(ambMix({ ...base, cine: true }).sea - ambMix(base).sea * 0.5) < 1e-9);
  // tốc độ ×4 → nhịp đập nhanh hơn nhưng có trần
  assert.ok(ambMix({ ...base, speed: 4 }).humRate > ambMix(base).humRate);
  assert.equal(volGain(0), 0);
  assert.equal(volGain(1), 1);
  assert.equal(volGain(0.5), 0.25);
});

test("âm sự kiện: kẹt chỉ kêu khi số công trình bị chặn TĂNG và cách ≥ 3 s; so bố cục ra đặt / kéo băng / gỡ / xoay; dán lớn im", () => {
  let last = 0;
  const seq: [number, number, number, boolean][] = [
    [0, 1, 5000, true],
    [1, 1, 5300, false], // vẫn kẹt — không kêu lại
    [1, 2, 6000, false], // tăng nhưng < 3 s
    [2, 3, 8500, true],
    [3, 0, 9000, false],
  ];
  for (const [a, b, t, want] of seq) {
    const r = jamRule(a, b, t, last);
    assert.equal(r.play, want, `${a}→${b} @${t}`);
    last = r.last;
  }
  const M = (xs: [number, number, number][]) => new Map(xs.map(([k, kind, dir]) => [k, { kind, dir }]));
  const p0 = M([[1, KIND.BELT, 0]]);
  assert.deepEqual(layoutDiff(p0, M([[1, KIND.BELT, 0], [2, KIND.BELT, 0], [3, KIND.BELT, 0]])), { place: 2, remove: 0, rotate: 0, belts: 2, kind: 1 });
  assert.equal(layoutDiff(p0, M([[1, KIND.BELT, 0], [9, KIND.MACHINE, 0]]))!.kind, KIND.MACHINE);
  assert.deepEqual(layoutDiff(p0, M([])), { place: 0, remove: 1, rotate: 0, belts: 0, kind: -1 });
  assert.deepEqual(layoutDiff(p0, M([[1, KIND.BELT, 2]])), { place: 0, remove: 0, rotate: 1, belts: 0, kind: -1 });
  assert.equal(layoutDiff(p0, p0), null);
  const big = new Map(p0);
  for (let i = 10; i < 60; i++) big.set(i, { kind: KIND.BELT, dir: 0 });
  assert.equal(layoutDiff(p0, big), null, "nạp / dán lớn: im");
  const log = new SndLog(3);
  for (let i = 0; i < 5; i++) log.push({ t: i, k: i % 2 ? "a" : "b", g: 0.1 });
  assert.equal(log.items.length, 3);
  assert.equal(log.count("b"), 2);
});

test("thuyền: luồng ngoài khơi cách lưới ≥ 9 m và ngoài kiến trúc hậu cảnh, hai đầu ngoài khung; tư thế chạy đều trên luồng", () => {
  for (const [W, H] of [
    [12, 8],
    [24, 16],
    [40, 30],
  ]) {
    const lanes = boatLanes(W, H);
    assert.ok(lanes.length >= 2);
    for (const l of lanes) {
      assert.ok(Math.abs(l.x0) >= W / 2 + BOAT_CLEAR && Math.abs(l.x1) >= W / 2 + BOAT_CLEAR, "cách bờ Đông / Tây");
      assert.ok(Math.abs(l.x0) > W / 2 + 7.5, "ngoài si-lô / tháp làm mát (|x| ≤ W/2 + 7)");
      assert.ok(Math.min(l.z0, l.z1) <= -H / 2 - 30 && Math.max(l.z0, l.z1) >= H / 2 + 20, "hai đầu ngoài khung nhìn");
      const a = boatPose(l, 10);
      const b = boatPose(l, 11);
      assert.ok(Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - l.speed) < 1e-6, "tốc độ đều");
      // hướng mũi theo chiều luồng (mẫu đi +X): (cos yaw, −sin yaw) = hướng luồng
      const len = Math.hypot(l.x1 - l.x0, l.z1 - l.z0);
      assert.ok(Math.abs(Math.cos(a.yaw) - (l.x1 - l.x0) / len) < 1e-9 && Math.abs(-Math.sin(a.yaw) - (l.z1 - l.z0) / len) < 1e-9);
    }
  }
});

test("sóng vỗ: chỉ ở cạnh ô ĐÁ giáp nước / mép lưới, pháp tuyến ra nước, có giới hạn; bản đồ phẳng không có", () => {
  const W = 8;
  const H = 6;
  const land = new Uint8Array(W * H).fill(1);
  const tflags = new Uint8Array(W * H);
  const height = new Uint8Array(W * H);
  // cột x = 3 là nước; khối đá 2×2 ở (4..5, 2..3) (không đất, không nước)
  for (let y = 0; y < H; y++) {
    land[y * W + 3] = 0;
    tflags[y * W + 3] = TER.WATER;
  }
  for (const [x, y] of [
    [4, 2],
    [5, 2],
    [4, 3],
    [5, 3],
  ])
    land[y * W + x] = 0;
  const src = { W, H, land, height, tflags, ramp: null, ents: [], island: "binhLuu" as const, level: "t", cliff: true };
  const sp = surfSpots(src);
  assert.equal(sp.length, 2, "hai ô đá ở x = 4 giáp cột nước x = 3");
  for (const s of sp) {
    assert.equal(s.nx, -1);
    assert.ok(Math.abs(s.x - (4 + 0.5 - 0.56 - W / 2)) < 1e-9);
    assert.ok(s.size >= 0.75 && s.size <= 1.25);
    assert.ok(surfPeriod(s.phase) >= 2.6 && surfPeriod(s.phase) <= 4.2, "nhịp ≤ 0,4 Hz — không chớp");
  }
  assert.equal(surfSpots({ ...src, height: null, tflags: null }).length, 0);
  // ô đá ở mép lưới, kề ngoài lưới = vành bờ bê tông (không phải biển) → không vỗ
  const land2 = new Uint8Array(W * H).fill(1);
  land2[0] = 0;
  assert.equal(surfSpots({ ...src, land: land2, tflags: new Uint8Array(W * H) }).length, 0);
  // bàn cờ đá / nước → rất nhiều cạnh, bị giới hạn
  const tf3 = new Uint8Array(W * H);
  for (let c = 0; c < W * H; c++) if (((c % W) + Math.floor(c / W)) % 2) tf3[c] = TER.WATER;
  assert.ok(surfSpots({ ...src, land: new Uint8Array(W * H), tflags: tf3 }, 10).length === 10, "giới hạn số chỗ");
});

test("nhịp sáng băng: đoạn đang chạy → instanceColor.r + 2 (shader giải mã trả màu gốc); rỗng / dồn / tắt → màu gốc", () => {
  Object.assign(RCFG, { chunk: 16, near: 15, far: 11, cull: true, lod: true });
  const W = 8;
  const H = 8;
  const s: RenderSrc = { W, H, grid: new Map(), frame: null, frameAt: 0, tickDur: 50, entIx: new Map(), stats: null, layout: null };
  const mk = (id: number, x: number, seg: number): MirrorEnt => ({ id, kind: KIND.BELT, dir: 0, x, y: 3, p0: 0, p1: 0, locked: false, entry: 0, seg });
  s.grid.set(3 * W + 2, mk(1, 2, 0));
  s.grid.set(3 * W + 3, mk(2, 3, 1));
  const r = new FactoryRender(s);
  r.setLayout(true);
  const cols = () => {
    const ch = (r as unknown as { chunks: { col: (Float32Array | null)[]; ents: MirrorEnt[][] }[] }).chunks[0];
    return ch.ents[0].map((e, i) => [e.id, ch.col[0]![i * 3], ch.col[0]![i * 3 + 1]] as const).sort((a, b) => a[0] - b[0]);
  };
  // đoạn 0 chạy (1), đoạn 1 dồn (2)
  s.stats = { segs: new Float32Array([60, 1, 3, 0, 2, 4]) } as unknown as RenderSrc["stats"];
  r.setColors(false);
  assert.deepEqual(cols(), [
    [1, 3, 1],
    [2, 1, 1],
  ]);
  // giải mã như shader: vColor.r *= (r − 2) / r → màu gốc
  assert.equal((3 * (3 - 2)) / 3, 1);
  // lớp Quan sát bật: màu luồng + cờ
  r.setColors(true);
  const [[, r1], [, r2]] = cols();
  assert.ok(r1 > 2 && r1 < 3.01, "xanh chạy + cờ");
  assert.ok(r2 <= 1, "đỏ dồn, không cờ");
  r.setColors(false);
  r.pulse = false;
  r.setColors(false, true);
  assert.deepEqual(cols(), [
    [1, 1, 1],
    [2, 1, 1],
  ]);
  r.dispose();
});
