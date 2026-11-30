/**
 * Đợt C · sửa nhỏ (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 2 — C sửa nhỏ") — hồi quy phần thuần:
 *  • nét kéo băng lệch một cột do phối cảnh (chơi thử C #9): ô cuối tính theo tâm ô đầu (gesture.dragEnd);
 *  • chọn ô trên MẶT BĂNG (pickGround lift) thay mặt sàn.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { dragEnd } from "../../lib/world/factory/gesture";
import { BELT_LIFT, pickGround, setTerrain } from "../../components/world/factory/factoryLook";

const W = 40;
const H = 24;
/** máy quay nhà máy (FactoryScene: PITCH 0,98, FOV 45°) nhìn tâm bản đồ, ô ≈ 40 px trên màn 1280 × 720 */
function factoryCam() {
  const PITCH = 0.98;
  const dist = 720 / (2 * 40 * Math.tan(THREE.MathUtils.degToRad(22.5)));
  const c = new THREE.PerspectiveCamera(45, 1280 / 720, 0.1, 500);
  c.position.set(0, dist * Math.sin(PITCH), dist * Math.cos(PITCH));
  c.lookAt(0, 0, 0);
  c.updateMatrixWorld();
  c.updateProjectionMatrix();
  return c;
}
const ray = new THREE.Raycaster();
/** điểm màn (NDC) → điểm chạm liên tục (đơn vị ô) trên mặt sàn */
function groundAt(c: THREE.Camera, nx: number, ny: number, lift = 0) {
  ray.setFromCamera(new THREE.Vector2(nx, ny), c);
  const g = pickGround(ray.ray, W, H, lift);
  assert.ok(g);
  return { gx: g!.p.x + W / 2, gy: g!.p.z + H / 2, x: g!.x, y: g!.y };
}

test("nét kéo thẳng dọc màn hình ở rìa khung: phối cảnh trôi < 1 ô → giữ cột của ô đầu (trước: lệch một cột)", () => {
  setTerrain(null);
  const c = factoryCam();
  // ô đầu ở rìa trái khung nhìn
  const s = groundAt(c, -0.7, -0.4);
  const sx = s.x;
  const sy = s.y;
  // tâm ô đầu → NDC, rồi kéo THẲNG lên trên màn hình tới khi đi sâu 3 ô
  const p = new THREE.Vector3(sx + 0.5 - W / 2, 0, sy + 0.5 - H / 2).project(c);
  let ny = p.y;
  let e = groundAt(c, p.x, ny);
  while (sy - e.y < 3) {
    ny += 0.002;
    e = groundAt(c, p.x, ny);
  }
  // cột lưới hội tụ về điểm tụ → nét thẳng trên màn hình trôi sang cột kề: floor cho ra cột khác (lỗi cũ)
  assert.notEqual(e.x, sx, "kịch bản phải tái hiện được lỗi cũ (floor lệch cột)");
  assert.ok(Math.abs(e.gx - (sx + 0.5)) < 1, "độ trôi thật < 1 ô");
  const end = dragEnd(sx, sy, e.gx, e.gy);
  assert.equal(end.x, sx, "giữ cột ô đầu");
  assert.equal(end.y, e.y, "trục chính theo ô dưới con trỏ");
});

test("dragEnd: vùng chết = ¼ trục chính kẹp [1; 2] ô; rẽ có chủ ý vẫn ra chữ L; trục chính = trục lệch nhiều hơn; tại chỗ = ô đầu", () => {
  assert.deepEqual(dragEnd(5, 5, 5.5, 5.5), { x: 5, y: 5 });
  // ngang 3 ô (vùng chết 1): lệch dọc 0,9 → thẳng; 1,2 → rẽ xuống hàng kề
  assert.deepEqual(dragEnd(5, 5, 8.6, 6.4), { x: 8, y: 5 });
  assert.deepEqual(dragEnd(5, 5, 8.6, 6.7), { x: 8, y: 6 });
  // ngang 6 ô (vùng chết 1,5): lệch 1,3 vẫn thẳng (trôi phối cảnh của nét dài), 1,8 → rẽ
  assert.deepEqual(dragEnd(5, 5, 11.6, 6.8), { x: 11, y: 5 });
  assert.deepEqual(dragEnd(5, 5, 11.6, 7.3), { x: 11, y: 7 });
  // dọc 12 ô (vùng chết kẹp 2): lệch 1,9 thẳng, 2,2 rẽ
  assert.deepEqual(dragEnd(5, 20, 3.6, 8.2), { x: 5, y: 8 });
  assert.deepEqual(dragEnd(5, 20, 3.3, 8.2), { x: 3, y: 8 });
  // dọc 4 ô lên, lệch ngang −0,8 → thẳng; −1,3 → rẽ trái
  assert.deepEqual(dragEnd(5, 5, 4.7, 1.2), { x: 5, y: 1 });
  assert.deepEqual(dragEnd(5, 5, 4.2, 1.2), { x: 4, y: 1 });
  // ô kề chéo sát (0,6; 0,6 từ tâm): giữ thẳng theo trục chính — không nhảy chéo vì rung tay
  assert.deepEqual(dragEnd(5, 5, 6.1, 6.05), { x: 6, y: 5 });
});

test("chọn ô trên mặt băng (BELT_LIFT): điểm trên mặt băng sát mép xa của ô vẫn ra đúng ô (mặt sàn y = 0 ra ô phía sau)", () => {
  setTerrain(null);
  const c = factoryCam();
  // ô (12, 10): điểm trên mặt băng cách mép xa 0,02 ô
  const x = 12;
  const y = 10;
  const p = new THREE.Vector3(x + 0.5 - W / 2, BELT_LIFT, y + 0.02 - H / 2).project(c);
  const onFloor = groundAt(c, p.x, p.y, 0);
  const onBelt = groundAt(c, p.x, p.y, BELT_LIFT);
  assert.equal(onBelt.x, x);
  assert.equal(onBelt.y, y, "mặt băng: đúng ô");
  assert.equal(onFloor.y, y - 1, "mặt sàn: lệch sang ô phía sau (lỗi cũ)");
});
