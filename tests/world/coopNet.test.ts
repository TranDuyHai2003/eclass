import { test } from "node:test";
import assert from "node:assert/strict";
import { COOP, FACE_CODES, FACE_FRAMES, FACE_LOOKS, FACE_SPOT_IDS, coopTake, faceCode, faceDecode, grNear, newYank, parseGrRelay, validFace, validGr, validYank, yankAt, yankCancel, yankCheck, yankPlan, type YankCase } from "@/lib/world/coopNet";
import { faceFrameOf, faceLookOf, myFaceCode, remoteFace, remoteFaceConfig } from "@/lib/world/faceWire";
import { PRESETS, presetIndexOf } from "@/lib/game/presets";
import { ITEMS } from "@/lib/game/items";
import { defaultAvatar } from "@/lib/game/avatar";
import { FACE_SPOTS } from "@/lib/world/prefs";

// ───────────── Dây ("gr") ─────────────
test("validGr: điểm bám hợp lệ làm tròn 2 số; m = id; trống / a null = thả; rác → null", () => {
  assert.deepEqual(validGr({ a: [1.234, 5.678, -9.999] }), { a: [1.23, 5.68, -10] });
  assert.deepEqual(validGr({ m: "ab12cd34" }), { m: "ab12cd34" });
  assert.deepEqual(validGr({}), { off: true });
  assert.deepEqual(validGr({ a: null }), { off: true });
  for (const bad of [null, 1, "x", { a: [1, 2] }, { a: [1, 2, 3, 4] }, { a: [1, "2", 3] }, { a: [1, Infinity, 3] }, { a: [NaN, 0, 0] }, { a: [2e5, 0, 0] }, { a: [0, 600, 0] }, { a: "1,2,3" }, { m: "<b>" }, { m: "x".repeat(17) }, { m: 5 }, { a: [1, 2, 3], m: "ab" }])
    assert.equal(validGr(bad), null, JSON.stringify(bad));
});

test("grNear: trong GR_MAX quanh vị trí server biết; chưa có vị trí → không", () => {
  assert.equal(grNear([0, 0, 0], [0, 59, 0]), true);
  assert.equal(grNear([0, 0, 0], [0, 61, 0]), false);
  assert.equal(grNear([10, 2, 10], [10 + 30, 2 + 30, 10 + 30]), true);
  assert.equal(grNear(null, [0, 0, 0]), false);
  assert.equal(grNear([0, 0, 0], [45, 0, 0], 40), false);
});

test("parseGrRelay: id hợp lệ + thân tin hợp lệ", () => {
  assert.deepEqual(parseGrRelay({ t: "gr", id: "a1", a: [1, 2, 3] }), { id: "a1", g: { a: [1, 2, 3] } });
  assert.deepEqual(parseGrRelay({ t: "gr", id: "a1" }), { id: "a1", g: { off: true } });
  assert.deepEqual(parseGrRelay({ t: "gr", id: "a1", m: "b2" }), { id: "a1", g: { m: "b2" } });
  for (const bad of [null, { t: "gr" }, { t: "gr", id: "<x>" }, { t: "gr", id: "a1", a: [1] }]) assert.equal(parseGrRelay(bad), null, JSON.stringify(bad));
});

test("coopTake: token bucket — dồn burst, hồi theo rate", () => {
  const b = { tokens: COOP.GR_BURST, at: 0 };
  let ok = 0;
  for (let i = 0; i < 30; i++) if (coopTake(b, 0, COOP.GR_RATE, COOP.GR_BURST)) ok++;
  assert.equal(ok, COOP.GR_BURST);
  assert.equal(coopTake(b, 200, COOP.GR_RATE, COOP.GR_BURST), false);
  assert.equal(coopTake(b, 250, COOP.GR_RATE, COOP.GR_BURST), true);
  // không dồn quá burst sau khi nghỉ lâu
  assert.equal(coopTake(b, 1e9, COOP.GR_RATE, COOP.GR_BURST), true);
  assert.equal(b.tokens, COOP.GR_BURST - 1);
});

// ───────────── Thẻ mặt ─────────────
test("faceCode / faceDecode: song ánh trên [0, FACE_CODES); tham số sai → −1 / null", () => {
  const seen = new Set<number>();
  for (let s = 0; s < FACE_SPOT_IDS.length; s++)
    for (let l = 0; l < FACE_LOOKS; l++)
      for (let f = 0; f <= FACE_FRAMES.length; f++) {
        const c = faceCode(s, l, f);
        assert.ok(c >= 0 && c < FACE_CODES);
        assert.ok(!seen.has(c));
        seen.add(c);
        assert.deepEqual(faceDecode(c), { spot: s, look: l, frame: f });
      }
  assert.equal(seen.size, FACE_CODES);
  for (const [s, l, f] of [[-1, 0, 0], [3, 0, 0], [0, 8, 0], [0, 0, FACE_FRAMES.length + 1], [0.5, 0, 0]]) assert.equal(faceCode(s, l, f), -1);
  for (const bad of [-1, FACE_CODES, 1.5, "3", null, NaN, {}]) assert.equal(faceDecode(bad), null, String(bad));
});

test("validFace: số hợp lệ → số; null / thiếu → null; rác (URL, chuỗi, ngoài khoảng) → undefined", () => {
  assert.equal(validFace(0), 0);
  assert.equal(validFace(FACE_CODES - 1), FACE_CODES - 1);
  assert.equal(validFace(null), null);
  assert.equal(validFace(undefined), null);
  for (const bad of [FACE_CODES, -1, 2.5, "https://x.example/a.png", "12", { f: 1 }, [1], true]) assert.equal(validFace(bad), undefined, JSON.stringify(bad));
});

test("danh sách thẻ mặt khớp dữ liệu game: FACE_LOOKS = số mẫu, mọi khung có thật + đủ (khung mới phải thêm vào cuối FACE_FRAMES)", () => {
  assert.equal(FACE_LOOKS, PRESETS.length);
  const frames = ITEMS.filter((i) => i.slot === "frame").map((i) => i.id);
  for (const f of FACE_FRAMES) assert.ok(frames.includes(f), `khung ${f} không còn trong items`);
  for (const f of frames) assert.ok((FACE_FRAMES as readonly string[]).includes(f), `khung mới ${f}: thêm vào CUỐI FACE_FRAMES (lib/world/coopNet.ts)`);
  assert.deepEqual([...FACE_SPOT_IDS], FACE_SPOTS.filter((s) => s !== "off"));
});

test("faceWire: mẫu trùng khớp → chỉ số mẫu; tự phối → mẫu cùng khuôn mặt; khung → chỉ số; tắt → null", () => {
  for (let i = 0; i < PRESETS.length; i++) assert.equal(faceLookOf({ ...PRESETS[i].items }), i);
  // mặc định (Học sinh nam) + khung vàng
  const d = { ...defaultAvatar("u1"), frame: "frame-gold" };
  assert.equal(faceLookOf(d), 0);
  assert.equal(faceFrameOf(d), FACE_FRAMES.indexOf("frame-gold") + 1);
  assert.equal(faceFrameOf({ frame: "frame-khong-co" }), 0);
  assert.equal(faceFrameOf({}), 0);
  // tự phối: khác mẫu nhưng chọn mặt "Cô gái kimono" → mẫu kimono
  const custom = { ...PRESETS[0].items, outfit: "outfit-gamer", face: "preset-kimono" };
  assert.equal(presetIndexOf(custom), -1);
  assert.equal(faceLookOf(custom), PRESETS.findIndex((p) => p.id === "preset-kimono"));
  assert.equal(myFaceCode("off", d), null);
  assert.equal(myFaceCode("mask", null), null);
  const c = myFaceCode("above", d);
  assert.ok(c !== null);
  const r = remoteFace(c);
  assert.deepEqual(r, { spot: "above", look: 0, frame: FACE_FRAMES.indexOf("frame-gold") + 1, key: `0:${FACE_FRAMES.indexOf("frame-gold") + 1}`, photo: null });
  // cấu hình vẽ cho người khác = đúng mẫu (cắt từ sprite) + khung
  const cfg = remoteFaceConfig(r!);
  assert.equal(presetIndexOf(cfg), 0);
  assert.equal(cfg.frame, "frame-gold");
  assert.equal(remoteFaceConfig({ look: 2, frame: 0 }).frame, null);
  assert.equal(remoteFace("x"), null);
  assert.equal(remoteFace(FACE_CODES), null);
});

// ───────────── Kéo bạn ─────────────
const OK: YankCase = { self: false, live: true, sameParty: true, sameRoom: true, sameZone: true, dist: 12, off: false, down: false, now: 100000, lastAt: -1e15, targetAt: -1e15 };

test("yankCheck: được khi cùng tổ, cùng phòng + khu, gần, cho phép, không gục, hết hồi chiêu", () => {
  assert.equal(yankCheck(OK), null);
  assert.equal(yankCheck({ ...OK, self: true }), "self");
  assert.equal(yankCheck({ ...OK, live: false }), "gone");
  assert.equal(yankCheck({ ...OK, sameParty: false }), "party");
  assert.equal(yankCheck({ ...OK, sameRoom: false }), "room");
  assert.equal(yankCheck({ ...OK, sameZone: false }), "room");
  assert.equal(yankCheck({ ...OK, off: true }), "off");
  assert.equal(yankCheck({ ...OK, down: true }), "down");
  assert.equal(yankCheck({ ...OK, dist: COOP.YANK_R_SERVER + 0.1 }), "far");
  assert.equal(yankCheck({ ...OK, dist: NaN }), "far");
  assert.equal(yankCheck({ ...OK, dist: COOP.YANK_R_SERVER }), null);
  assert.equal(yankCheck({ ...OK, lastAt: OK.now - COOP.YANK_CD_MS + 1 }), "cd");
  assert.equal(yankCheck({ ...OK, lastAt: OK.now - COOP.YANK_CD_MS }), null);
  assert.equal(yankCheck({ ...OK, targetAt: OK.now - 1000 }), "busy");
  // người ngoài tổ bị từ chối trước mọi điều kiện khác (không lộ khoảng cách / trạng thái của người lạ)
  assert.equal(yankCheck({ ...OK, sameParty: false, sameRoom: false, dist: 999, down: true }), "party");
});

test("validYank: id hợp lệ, rác → null", () => {
  assert.deepEqual(validYank({ t: "yank", id: "ab12" }), { id: "ab12" });
  for (const bad of [null, {}, { id: "" }, { id: "a b" }, { id: 3 }, { id: "x".repeat(17) }]) assert.equal(validYank(bad), null, JSON.stringify(bad));
});

test("yankPlan / yankAt: dừng cách người kéo YANK_STOP, êm (bắt đầu / kết thúc vận tốc 0), không NaN, thời gian kẹp", () => {
  const p = newYank();
  assert.equal(yankPlan({ x: 0, y: 0, z: 0 }, { x: 20, y: 2, z: 0 }, false, p), true);
  assert.ok(Math.abs(p.tx - (20 - COOP.YANK_STOP)) < 1e-9 && p.tz === 0 && p.ty === 2);
  assert.ok(p.dur >= COOP.YANK_MIN_S && p.dur <= COOP.YANK_MAX_S);
  assert.ok(p.hop > 0 && p.hop <= COOP.YANK_HOP);
  const o = { x: 0, y: 0, z: 0 };
  assert.equal(yankAt(p, 0, o), 0);
  assert.deepEqual(o, { x: 0, y: 0, z: 0 });
  assert.equal(yankAt(p, p.dur, o), 1);
  assert.ok(Math.abs(o.x - p.tx) < 1e-9 && Math.abs(o.y - p.ty) < 1e-9);
  // vận tốc đầu / cuối ~0 (êm), lớn nhất giữa đường
  const step = (t: number) => {
    const a = { x: 0, y: 0, z: 0 };
    const b = { x: 0, y: 0, z: 0 };
    yankAt(p, t, a);
    yankAt(p, t + 0.001, b);
    return Math.hypot(b.x - a.x, b.z - a.z) / 0.001;
  };
  assert.ok(step(0) < 0.5 && step(p.dur - 0.001) < 0.5 && step(p.dur / 2) > 5);
  // giữa đường nảy lên (không cắm đất)
  yankAt(p, p.dur / 2, o);
  assert.ok(o.y > 1);
  // không quá thời gian
  yankAt(p, p.dur * 3, o);
  assert.ok(Math.abs(o.x - p.tx) < 1e-9);
  // giảm chuyển động: nảy thấp hơn
  const q = newYank();
  yankPlan({ x: 0, y: 0, z: 0 }, { x: 20, y: 2, z: 0 }, true, q);
  assert.ok(q.hop < p.hop);
  // rất xa → kẹp thời gian
  const far = newYank();
  yankPlan({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 400 }, false, far);
  assert.equal(far.dur, COOP.YANK_MAX_S);
  // đã ở gần / rác → không kéo
  assert.equal(yankPlan({ x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, false, newYank()), false);
  assert.equal(yankPlan({ x: 0, y: 0, z: 0 }, { x: NaN, y: 0, z: 0 }, false, newYank()), false);
  // đứng ngay dưới (khác độ cao nhiều) → vẫn kéo lên, không chia cho 0
  const up = newYank();
  assert.equal(yankPlan({ x: 1, y: 0, z: 1 }, { x: 1, y: 6, z: 1 }, false, up), true);
  yankAt(up, up.dur * 0.5, o);
  assert.ok([o.x, o.y, o.z].every(Number.isFinite));
});

test("yankCancel: đi / nhảy sau ân hạn huỷ; phím giữ sẵn trong 0,2 s đầu không huỷ", () => {
  assert.equal(yankCancel(0.1, 1, true), false);
  assert.equal(yankCancel(0.3, 1, false), true);
  assert.equal(yankCancel(0.3, 0.2, false), false);
  assert.equal(yankCancel(0.3, 0, true), true);
  assert.equal(yankCancel(NaN, 1, true), false);
});
