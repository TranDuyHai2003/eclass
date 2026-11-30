/**
 * Lượt 5 nhà máy (docs/ai-reviews/factory-map/PLAN.md "UI lượt 5" + "Bến có nhịp + vách đá Thuỷ Lộ"):
 *  • tab chờ của khe CÓ NHÃN khi đủ chỗ; lần đầu gặp → hàng cuối khe có nhãn (gợi ý), rồi về cạnh hotbar (667: chỉ biểu tượng);
 *  • bốc / dỡ sà lan thấy được: sự kiện kiện bay / rời bến "+N" / cập bến đọc từ hai khung Worker THẬT của lõi (màn 22);
 *  • cung bay của kiện: qua hai đầu, đỉnh đúng, nén khi chạm;
 *  • vách đá Vịnh Thuỷ Lộ: ô đá màn 23 có cột basalt cao (không còn "bệ đất có kiện"), đảo khác không đổi.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { laneHintIds, laneTabsPlan } from "../../components/world/factory/ui/laneLogic";
import { BERTH_X, bargeEvents, berthOffset, berthYaw, crateArc, readWater, type BargePrev } from "../../components/world/factory/factoryBargeRig";
import { LEVEL2_BY_ID, buildSim } from "../../lib/world/factory/levels2";
import { BST, rs4Frame } from "../../lib/world/factory/rs4";
import { cellKit, planDress, type DressSrc } from "../../components/world/factory/dressPlan";
import { cliffRocks, islandOf } from "../../components/world/factory/factoryLook";

const R = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

test("tab chờ: 667 (hotbar từ x 160) → chỉ biểu tượng cạnh hotbar; 844 rộng → có nhãn; gợi ý lần đầu → hàng cuối khe có nhãn", () => {
  const full = [44 + 58 + 12, 44 + 62 + 12]; // "Cảnh báo", "Hướng dẫn"
  const p667 = laneTabsPlan(full, 47, R(160, 298, 507, 354), false);
  assert.deepEqual(p667, { at: "row", label: false, x: 47, y: 310 });
  const p844 = laneTabsPlan(full, 47, R(330, 312, 600, 369), false);
  assert.ok(p844 && p844.at === "row" && p844.label, "844: đủ chỗ cho nhãn");
  // đang gợi ý lần đầu: luôn vào khe, có nhãn (đọc được tab nào là gì) — kể cả khi cạnh hotbar vừa
  assert.deepEqual(laneTabsPlan(full, 47, R(330, 312, 600, 369), true), { at: "lane", label: true, x: 47, y: 0 });
  // không vừa cả biểu tượng (3 tab ở hotbar sát trái) → khe
  assert.equal(laneTabsPlan([100, 100, 100], 47, R(150, 298, 507, 354), false)?.at, "lane");
  assert.equal(laneTabsPlan([], 47, R(160, 298, 507, 354), false), null);
  // chỉ gợi ý tab chưa từng gặp
  assert.deepEqual(laneHintIds(["alert", "coach"], ["coach"]), ["alert"]);
  assert.deepEqual(laneHintIds(["alert"], ["alert", "coach"]), []);
});

test("cung bay của kiện: qua hai đầu, đỉnh = điểm cao hơn + h, nén khi chạm, ngoài [0, 1] → null", () => {
  const a: [number, number, number] = [0, 0.4, 0];
  const b: [number, number, number] = [1, -0.2, 0.5];
  assert.deepEqual(crateArc(0, a, b)!.p, a);
  const end = crateArc(1, a, b)!.p;
  assert.ok(Math.abs(end[0] - 1) < 1e-9 && Math.abs(end[1] + 0.2) < 1e-9 && Math.abs(end[2] - 0.5) < 1e-9);
  let peak = -Infinity;
  for (let i = 0; i <= 100; i++) peak = Math.max(peak, crateArc(i / 100, a, b, 0.42)!.p[1]);
  assert.ok(peak > 0.4 + 0.3 && peak < 0.4 + 0.42 + 0.15, `đỉnh ${peak}`);
  const land = crateArc(0.91, a, b)!;
  assert.ok(land.sy < 0.8 && land.sx > 1.1, "nén dẹt khi chạm");
  assert.equal(crateArc(-0.1, a, b), null);
  assert.equal(crateArc(1.1, a, b), null);
});

test("bốc / dỡ thấy được: sự kiện từ khung Worker THẬT của lõi (màn 22, lời giải 'straight')", () => {
  const spec = LEVEL2_BY_ID["bargeclock"];
  const sim = buildSim(spec);
  for (const c of spec.refs.find((r) => r.id === "straight")!.layout) assert.ok(sim.setup(c).ok);
  const prev = new Map<number, BargePrev>();
  let load = 0;
  let unload = 0;
  let departs = 0;
  let docks = 0;
  let maxStep = 0;
  for (let t = 0; t < 20 * 120; t++) {
    sim.step();
    const w = readWater(rs4Frame(sim));
    const ev = bargeEvents(prev, w.barges);
    for (const f of ev.flights) {
      if (f.dir > 0) load += f.count;
      else unload += f.count;
      maxStep = Math.max(maxStep, f.count);
      assert.ok(f.from >= 0 && f.from <= 12, "chỗ xếp trong khoang");
    }
    for (const d of ev.departs) {
      departs++;
      assert.ok(d.n > 0 && d.n <= 12);
    }
    docks += ev.docks.length;
    prev.clear();
    for (const b of w.barges) prev.set(b.id, { n: b.n, st: b.st });
  }
  assert.ok(load >= 24, `bốc ${load}`);
  assert.ok(unload >= 12, `dỡ ${unload}`);
  assert.ok(departs >= 2, `rời bến có hàng ${departs}`);
  assert.ok(docks >= 3, `cập bến ${docks}`);
  // khung mỗi tick: bốc / dỡ từng kiện (1 / 5 tick) → mỗi lần đổi đúng 1 kiện
  assert.equal(maxStep, 1);
});

test("bốc / dỡ: khung thưa nhảy nhiều kiện → một sự kiện count > 1; sà lan mới không sinh sự kiện; rời bến rỗng không '+N'", () => {
  const prev = new Map<number, BargePrev>([[7, { n: 2, st: BST.DOCK }]]);
  const b = (id: number, n: number, st: number) => ({ id, x0: 0, y0: 0, x1: 0, y1: 0, t0: -1, n, st, phase: 0, wait: 0 });
  const ev = bargeEvents(prev, [b(7, 6, BST.DOCK), b(9, 3, BST.DOCK)]);
  assert.deepEqual(ev.flights, [{ id: 7, dir: 1, count: 4, from: 2 }]);
  assert.deepEqual(bargeEvents(new Map([[7, { n: 0, st: BST.DOCK }]]), [b(7, 0, BST.MOVE)]).departs, []);
  assert.deepEqual(bargeEvents(new Map([[7, { n: 12, st: BST.DOCK }]]), [b(7, 12, BST.MOVE)]).departs, [{ id: 7, n: 12 }]);
  assert.deepEqual(bargeEvents(new Map([[7, { n: 12, st: BST.MOVE }]]), [b(7, 12, BST.DOCK)]).docks, [7]);
});

test("bến cập mạn: sà lan đậu NGANG cầu tàu, dạt về phía biển (xa bờ) đúng tâm khoang; không quay đầu 180°", () => {
  const ang = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  for (let dir = 0; dir < 4; dir++) {
    // bờ ở hướng dir (lưới: x phải, y xuống = thế giới +z); dời phải NGƯỢC phía bờ, dài |BERTH_X|
    const [ox, oz] = berthOffset(dir, 1);
    const land = [[1, 0], [0, 1], [-1, 0], [0, -1]][dir];
    assert.ok(Math.abs(Math.hypot(ox, oz) - Math.abs(BERTH_X)) < 1e-9);
    assert.ok(ox * land[0] + oz * land[1] < 0, `hướng ${dir}: dời về phía biển`);
    // mũi vuông góc với hướng bờ: three yaw θ → mũi (cos θ, −sin θ) trên (x, z)
    for (const cur of [0, 1, 2, 3].map((k) => (k * Math.PI) / 2 + 0.3)) {
      const y = berthYaw(dir, cur)!;
      assert.ok(Math.abs(Math.cos(y) * land[0] - Math.sin(y) * land[1]) < 1e-9, "ngang cầu tàu");
      assert.ok(Math.abs(ang(y - cur)) <= Math.PI / 2 + 1e-9, "quay ít nhất (≤ 90°)");
    }
  }
  assert.equal(berthYaw(-1, 0), null);
  assert.deepEqual(berthOffset(-1, 1), [0, 0]);
  assert.deepEqual(berthOffset(2, 0), [0, 0]);
});

function srcOf(id: string): DressSrc {
  const spec = LEVEL2_BY_ID[id];
  const sim = buildSim(spec);
  return {
    W: spec.W,
    H: spec.H,
    land: sim.land,
    height: sim.height,
    tflags: sim.tflags,
    ramp: sim.ramp,
    ents: spec.pre.filter((p) => p.locked).map((p) => ({ x: p.x, y: p.y, kind: p.kind, dir: p.dir, p1: p.p1 })),
    island: islandOf(spec),
    level: id,
    cliff: cliffRocks(spec),
  };
}

test("vách đá Vịnh Thuỷ Lộ: màn 23 có cột basalt cao trên ô đá, không đạo cụ trên khối; Bến Bình Lưu / Bậc Đá giữ nguyên", () => {
  assert.equal(cliffRocks(LEVEL2_BY_ID["onelane"]), true);
  assert.equal(cliffRocks(LEVEL2_BY_ID["shoulder"]), false);
  const s = srcOf("onelane");
  const plan = planDress(s);
  const k = cellKit(s);
  assert.ok(plan.cliff);
  assert.ok(plan.columns.length > 150, `cột ${plan.columns.length}`);
  assert.equal(plan.blockProps.length, 0, "không kiện / cọc trên vách đá");
  // mọi cột nằm trên ô đá (không chiếm ô luồng / ô xây được)
  for (const c of plan.columns) {
    const x = Math.floor(c.x + s.W / 2);
    const y = Math.floor(c.z + s.H / 2);
    assert.ok(k.isRock(y * s.W + x), `cột ngoài ô đá (${x}, ${y})`);
  }
  // cao: đỉnh cột nhô trung vị ≥ 0,45 ô trên mặt khối, cao nhất ≥ 0,9 (trước: khối phẳng)
  const tops = plan.columns.map((c) => c.y0 + c.h - k.top(Math.floor(c.z + s.H / 2) * s.W + Math.floor(c.x + s.W / 2))!).sort((a, b) => a - b);
  assert.ok(tops[tops.length >> 1] >= 0.45, `trung vị ${tops[tops.length >> 1]}`);
  assert.ok(tops[tops.length - 1] >= 0.9, `cao nhất ${tops[tops.length - 1]}`);
  // mép giáp eo (hàng 6 của khối Bắc, hàng 8 của khối Nam) thấp hơn lõi khối → không che sà lan trong eo
  const rowMax = (y: number) => Math.max(...plan.columns.filter((c) => Math.floor(c.z + s.H / 2) === y).map((c) => c.y0 + c.h));
  assert.ok(rowMax(8) < rowMax(11), `mép Nam ${rowMax(8)} < lõi ${rowMax(11)}`);
  // màn khác không bật vách đá
  assert.equal(planDress({ ...srcOf("bargeclock"), cliff: false }).cliff, false);
});
