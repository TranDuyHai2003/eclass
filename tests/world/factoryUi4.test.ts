/**
 * UI lượt 4 nhà máy — điện thoại ngang (docs/ai-reviews/factory-map/PLAN.md "UI lượt 4"): khe thông tin dùng chung (ưu tiên + hàng đợi),
 * hình học khe, hàng ô bánh xe chọn loại kẹp giữa mép an toàn và cụm thao tác.
 * Lỗi cũ (script dò ui-overflow-audit, 667×375): thẻ hướng dẫn "Thế giới mở 1/6" đè hotbar; 3 cảnh báo B1 đè thanh thế giới mở + hotbar;
 * ô "Kho" của bánh xe đè cụm thao tác 54 px; thẻ công trình + thẻ "Công cụ mới" B4 đè nhau và đè cụm thao tác.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { LANE_ORDER, laneActive, laneAdd, laneBox, laneDrop, laneQueue, wheelRows, type LaneWant } from "../../components/world/factory/ui/laneLogic";

test("khe: một lớp một lúc theo ưu tiên — thẻ công trình > cảnh báo > công cụ mới > hướng dẫn", () => {
  assert.deepEqual(LANE_ORDER, ["info", "alert", "unlock", "coach"]);
  let w: LaneWant = {};
  assert.equal(laneActive(w, null), null);
  w = laneAdd(w, "coach");
  assert.equal(laneActive(w, null), "coach");
  w = laneAdd(w, "alert");
  assert.equal(laneActive(w, null), "alert");
  assert.deepEqual(laneQueue(w, null), ["coach"]);
  w = laneAdd(w, "info");
  w = laneAdd(w, "unlock");
  assert.equal(laneActive(w, null), "info");
  assert.deepEqual(laneQueue(w, null), ["alert", "unlock", "coach"]);
});

test("khe: ghim (bấm tab chờ) đưa lớp thấp lên; lớp ghim mất thì về theo ưu tiên", () => {
  let w: LaneWant = laneAdd(laneAdd({}, "alert"), "coach");
  assert.equal(laneActive(w, "coach"), "coach");
  assert.deepEqual(laneQueue(w, "coach"), ["alert"]);
  w = laneDrop(w, "coach");
  assert.equal(laneActive(w, "coach"), "alert");
  assert.deepEqual(laneQueue(w, "coach"), []);
});

test("khe: đếm tham chiếu — cảnh báo B1 vẽ ở hai nơi, một nơi thôi vẫn giữ chỗ", () => {
  let w: LaneWant = laneAdd(laneAdd({}, "alert"), "alert");
  w = laneDrop(w, "alert");
  assert.equal(laneActive(w, null), "alert");
  w = laneDrop(w, "alert");
  assert.equal(laneActive(w, null), null);
  assert.deepEqual(w, {});
  // trả chỗ thừa không âm
  assert.deepEqual(laneDrop(w, "info"), {});
});

const R = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

test("hình học khe 667×375 (tai thỏ 47): dưới dòng mục tiêu, trên hotbar, không chạm cụm thao tác", () => {
  const b = laneBox({ W: 667, H: 375, left: 47, bottomInset: 25, top: R(47, 10, 483, 94), hotbar: R(160, 298, 507, 354), acts: R(522, 168, 620, 354) });
  assert.ok(b);
  assert.equal(b.top, 102);
  assert.equal(b.top + b.height, 290); // hotbar.top − 8
  assert.equal(b.width, 280); // 42 % của 667
  assert.ok(b.left + b.width <= 522 - 8, "không chạm cụm thao tác");
});

test("hình học khe: hotbar không nằm dưới khe → khe xuống tới đáy an toàn; khe quá thấp → tắt (null)", () => {
  const b = laneBox({ W: 844, H: 390, left: 47, bottomInset: 25, top: R(47, 10, 560, 96), hotbar: R(400, 312, 600, 369), acts: R(699, 168, 797, 369) });
  assert.ok(b);
  assert.equal(b.top + b.height, 390 - 25);
  assert.equal(b.width, 300);
  // dòng mục tiêu mở rộng tới sát hotbar → không còn chỗ, khe tắt (các lớp hiện như cũ thay vì bị ép)
  assert.equal(laneBox({ W: 667, H: 375, left: 47, bottomInset: 25, top: R(47, 10, 483, 220), hotbar: R(160, 298, 507, 354), acts: null }), null);
});

test("bánh xe chọn loại: hàng kẹp trong [lo, hi] — không đè cụm thao tác bên phải (lỗi 667: ô 'Kho' đè 54 px)", () => {
  // 6 ô ~ 90 px, ô nhóm ở gần mép phải hotbar (cx = 470), cụm thao tác bắt đầu ở 522 → hi = 514
  const ws = [92, 88, 96, 84, 90, 70];
  const lo = 47;
  const hi = 514;
  const pts = wheelRows(ws, 470, lo, hi);
  pts.forEach((p, k) => {
    assert.ok(p.x - ws[k] / 2 >= lo - 0.01, `ô ${k} lấn mép trái`);
    assert.ok(p.x + ws[k] / 2 <= hi + 0.01, `ô ${k} đè cụm thao tác`);
  });
  // hai ô cùng hàng không chồng nhau
  for (let a = 0; a < ws.length; a++)
    for (let b = a + 1; b < ws.length; b++)
      if (pts[a].row === pts[b].row) assert.ok(Math.abs(pts[a].x - pts[b].x) >= (ws[a] + ws[b]) / 2 - 0.01, `ô ${a} và ${b} chồng nhau`);
  // vừa một hàng thì một hàng, căn theo ô nhóm
  const one = wheelRows([80, 80], 300, 47, 514);
  assert.deepEqual(one.map((p) => p.row), [0, 0]);
  assert.ok(Math.abs((one[0].x + one[1].x) / 2 - 300) < 0.01);
  // không vừa → thêm hàng, hàng đầu xa hotbar nhất
  const two = wheelRows([200, 200, 200], 300, 47, 514);
  assert.equal(Math.max(...two.map((p) => p.row)), 1);
  assert.equal(two[0].row, 1);
  assert.equal(two[2].row, 0);
});
