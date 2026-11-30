/**
 * UI lượt 3 nhà máy (docs/ai-reviews/factory-map/PLAN.md "UI lượt 3 — chồng lấn, nhãn cảnh, DeepCard, tay cầm"):
 * nhãn kiểu thẻ bám cảnh (lib/world/labelFit.ts) — lỗi cũ: "Bến A · đang chờ món đầu…" bị mép phải màn cắt mất chữ, nhãn đè nhau.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { TAG_GAP, declutter, overlaps, placeTag, wantShort, type Safe } from "../../lib/world/labelFit";

const W = 844;
const H = 390;
const SAFE: Safe = { l: 55, t: 8, r: 55, b: 29 }; // điện thoại ngang có tai thỏ: 47 + 8
const inside = (b: { L: number; T: number; R: number; B: number }) => b.L >= SAFE.l - 0.01 && b.R <= W - SAFE.r + 0.01 && b.T >= SAFE.t - 0.01 && b.B <= H - SAFE.b + 0.01;

test("nhãn giữa màn: nằm trên neo, mũi nhọn ở giữa, không đổi phía", () => {
  const p = placeTag(400, 200, 180, 22, 1, W, H, SAFE);
  assert.equal(p.x, 400);
  assert.equal(p.B, 200 - TAG_GAP);
  assert.equal(p.side, "");
  assert.equal(p.tx, 0);
  assert.ok(inside(p));
});

test("neo sát mép phải (lỗi 'Bến A · đang chờ…' bị cắt): thẻ bị kẹp vào trong vùng an toàn, mũi nhọn trượt về phía neo", () => {
  const ax = W - 70; // neo còn trong màn nhưng thẻ 220 px tràn mép
  const p = placeTag(ax, 200, 220, 22, 1, W, H, SAFE);
  assert.ok(inside(p), JSON.stringify(p));
  assert.equal(p.R, W - SAFE.r);
  assert.equal(p.side, "", "neo vẫn trong màn → chưa phải mũi tên mép");
  assert.ok(p.tx > 0 && p.tx <= 220 / 2 - 10, "mũi nhọn lệch phải, vẫn trong thân thẻ");
  assert.ok(Math.abs(p.x + p.tx - ax) < 0.01, "mũi nhọn chỉ đúng neo");
});

test("neo ra ngoài màn: thẻ vẫn trong màn + mũi tên chỉ hướng; về lại cần vào trong ≥ 14 px (trễ chống nhấp nháy)", () => {
  const r = placeTag(W + 40, 200, 120, 22, 1, W, H, SAFE);
  assert.ok(inside(r));
  assert.equal(r.side, "r");
  const l = placeTag(-30, 200, 120, 22, 1, W, H, SAFE);
  assert.ok(inside(l));
  assert.equal(l.side, "l");
  assert.equal(wantShort(W + 1, 200, W, H, SAFE, false), true);
  assert.equal(wantShort(W - SAFE.r - 5, 200, W, H, SAFE, true), true, "mới vào 5 px: vẫn gọn");
  assert.equal(wantShort(W - SAFE.r - 20, 200, W, H, SAFE, true), false);
});

test("sát mép trên: lật xuống dưới neo; sát đáy (thanh home): kẹp lên", () => {
  const t = placeTag(400, 12, 120, 22, 1, W, H, SAFE);
  assert.ok(inside(t));
  assert.ok(t.T > 12, "thẻ nằm dưới neo");
  assert.equal(t.side, "b");
  const d = placeTag(400, H + 30, 120, 22, 1, W, H, SAFE);
  assert.ok(inside(d));
  assert.equal(d.side, "d");
});

test("tỉ lệ thu nhỏ (xa máy quay): kẹp theo cỡ thật trên màn", () => {
  const p = placeTag(W - 60, 200, 240, 22, 0.6, W, H, SAFE);
  assert.ok(inside(p));
  assert.ok(Math.abs(p.R - p.L - 240 * 0.6) < 0.01);
});

test("nhãn trùng nhau: giữ ưu tiên cao rồi gần hơn, ẩn phần còn lại; tránh vùng HUD; trễ khi hiện lại", () => {
  const a = { L: 100, T: 100, R: 200, B: 120, prio: 2, d: 30, hid: false };
  const b = { L: 150, T: 110, R: 250, B: 130, prio: 0, d: 10, hid: false };
  const c = { L: 400, T: 100, R: 500, B: 120, prio: 0, d: 40, hid: false };
  assert.deepEqual(declutter([b, a, c], []), [true, false, false]);
  // cùng ưu tiên: gần hơn thắng
  assert.deepEqual(declutter([{ ...a, prio: 0 }, b], []), [true, false]);
  // đè HUD (vd. dòng mục tiêu) → ẩn
  assert.deepEqual(declutter([c], [{ L: 450, T: 0, R: 900, B: 110 }]), [true]);
  // đang ẩn: cách 3 px chưa đủ (cần > 6 px) — đang hiện: 3 px là đủ
  const near = { L: 203, T: 100, R: 300, B: 120, prio: 0, d: 50 };
  assert.deepEqual(declutter([a, { ...near, hid: true }], []), [false, true]);
  assert.deepEqual(declutter([a, { ...near, hid: false }], []), [false, false]);
  assert.equal(overlaps({ L: 0, T: 0, R: 10, B: 10 }, { L: 10, T: 0, R: 20, B: 10 }, 0), false);
});
