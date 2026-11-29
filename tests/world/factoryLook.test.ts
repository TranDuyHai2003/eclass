/**
 * Giai đoạn 1 — hình ảnh (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 1 — hình ảnh"): tuyến tiêu điểm, cao độ bậc, chọn ô theo
 * bậc, texture chiếm chỗ, bãi cát khớp đường nước, đảo theo màn, bóng ma theo công cụ. Thuần (three không cần WebGL).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { KIND, TER } from "../../lib/world/factory/defs";
import { ISLANDS, OccMap, RAMP_RUN, SHORE_OUT, TERRAIN, WATERLINE, cellElev, islandOf, outsOf, pickGround, pointElev, routeCells, setTerrain, shoreRingGeo, shoreY } from "../../components/world/factory/factoryLook";
import { FAMS, famOf } from "../../components/world/factory/factoryRender";
import { MODEL_OF } from "../../components/world/factory/factoryModels";
import type { MirrorEnt } from "../../components/world/factory/factoryState";

let nid = 1;
const ent = (kind: number, x: number, y: number, dir = 0, p0 = 0, p1 = 0): MirrorEnt => ({ id: nid++, kind, dir, x, y, p0, p1, locked: false, entry: dir, seg: -1 });
const gridOf = (W: number, es: MirrorEnt[]) => new Map(es.map((e) => [e.y * W + e.x, e]));

test("tuyến tiêu điểm: xuôi tới công trình kế tiếp, ngược tới công trình phía trước; dừng ở bộ chia; không lan sang tuyến khác", () => {
  const W = 12;
  // nguồn(0,1) → băng 1..3 → máy(4,1) → băng 5..6 → bến(7,1); tuyến khác: băng (1..5, 3) không nối
  const src = ent(KIND.SOURCE, 0, 1);
  const m = ent(KIND.MACHINE, 4, 1, 0, 1);
  const sink = ent(KIND.SINK, 7, 1);
  const es = [src, ent(KIND.BELT, 1, 1), ent(KIND.BELT, 2, 1), ent(KIND.BELT, 3, 1), m, ent(KIND.BELT, 5, 1), ent(KIND.BELT, 6, 1), sink];
  for (let x = 1; x <= 5; x++) es.push(ent(KIND.BELT, x, 3));
  const r = routeCells(W, 5, gridOf(W, es), m);
  assert.equal(r.get(1 * W + 4), 255, "công trình chọn = 255");
  for (const x of [0, 1, 2, 3, 5, 6, 7]) assert.equal(r.get(1 * W + x), 180, `ô (${x},1) thuộc tuyến`);
  for (let x = 1; x <= 5; x++) assert.equal(r.has(3 * W + x), false, "tuyến khác không sáng");
  // bộ chia giữa đường: tuyến dừng ở bộ chia (gồm nó), không lan qua các ngả của nó
  const split = ent(KIND.SPLIT, 2, 1);
  const es2 = es.filter((e) => !(e.x === 2 && e.y === 1)).concat(split, ent(KIND.BELT, 2, 0, 3), ent(KIND.BELT, 2, 2, 1));
  const r2 = routeCells(W, 5, gridOf(W, es2), m);
  assert.equal(r2.get(1 * W + 2), 180);
  assert.equal(r2.has(1 * W + 1), false, "không đi ngược qua bộ chia");
  assert.equal(r2.has(0 * W + 2), false);
  // bộ chia ra 3 ngả, bến không ra
  assert.deepEqual(outsOf(split).sort(), [0, 1, 3]);
  assert.deepEqual(outsOf(sink), []);
});

test("cao độ bậc: (h − nền) × 0,65; nêm dốc nội suy ở ô thấp; chọn ô ưu tiên mặt bậc cao", () => {
  const W = 4;
  const H = 1;
  // ô 0–1 cao 1, ô 2–3 cao 0; cạnh (1 → 2) là dốc (bit hướng Đông của ô 1)
  const height = Uint8Array.from([1, 1, 0, 0]);
  const ramp = Uint8Array.from([0, 1, 0, 0]);
  setTerrain({ W, H, height, ramp }, 0);
  assert.equal(TERRAIN.on, true);
  assert.ok(Math.abs(cellElev(0, 0) - 0.65) < 1e-9);
  assert.equal(cellElev(3, 0), 0);
  assert.equal(cellElev(-1, 0), 0, "ngoài lưới = 0");
  // ô thấp sát cạnh dốc: gần cạnh ≈ cao, ngoài RAMP_RUN = thấp
  assert.ok(Math.abs(pointElev(2.001, 0.5) - 0.65) < 0.01);
  assert.ok(Math.abs(pointElev(2 + RAMP_RUN / 2, 0.5) - 0.325) < 0.01);
  assert.equal(pointElev(2 + RAMP_RUN + 0.05, 0.5), 0);
  // không có dốc: nhảy bậc (không nội suy)
  setTerrain({ W, H, height, ramp: new Uint8Array(4) }, 0);
  assert.equal(pointElev(2.05, 0.5), 0);
  // tia nhìn xuống chéo trúng mặt bậc cao (ô 1) trước khi tới mặt y = 0 phía sau
  const ray = new THREE.Ray(new THREE.Vector3(-0.5, 5, 0), new THREE.Vector3(0, -5, 0).add(new THREE.Vector3(0.5, 0, 0)).normalize());
  const g = pickGround(ray, W, H);
  assert.ok(g);
  assert.equal(g!.x, 1);
  assert.ok(Math.abs(g!.p.y - 0.65) < 1e-6);
  setTerrain(null);
  assert.equal(TERRAIN.on, false);
  assert.equal(cellElev(0, 0), 0);
});

test("texture chiếm chỗ: viền nước 1 ô, đất / đá là bờ, chiếm chỗ + cao độ, tiêu điểm bật / tắt", () => {
  setTerrain(null);
  const W = 3;
  const H = 2;
  const land = Uint8Array.from([1, 1, 0, 1, 0, 1]);
  const tflags = Uint8Array.from([0, 0, TER.WATER, 0, 0, 0]); // ô (1,1) không đất, không nước = đá
  const m = ent(KIND.MACHINE, 0, 0);
  const b = ent(KIND.BELT, 1, 0);
  const occ = new OccMap();
  occ.build(W, H, land, gridOf(W, [m, b]), tflags, TER.WATER);
  const t = occ.tex!;
  assert.equal(t.image.width, W + 2);
  assert.equal(t.image.height, H + 2);
  const px = (x: number, y: number) => Array.from((t.image.data as Uint8Array).subarray(((y + 1) * (W + 2) + x + 1) * 4, ((y + 1) * (W + 2) + x + 1) * 4 + 4));
  assert.equal(px(-1, -1)[3], 0, "viền = nước");
  assert.equal(px(0, 0)[0], 255);
  assert.equal(px(1, 0)[0], 140, "băng chiếm chỗ thấp hơn");
  assert.ok(px(0, 0)[2] > px(1, 0)[2], "máy cao hơn băng");
  assert.equal(px(2, 0)[3], 0, "ô nước");
  assert.equal(px(1, 1)[3], 255, "ô đá là bờ (không bọt / mép kè)");
  assert.equal(px(1, 1)[0], 255, "đá đổ bóng tiếp xúc");
  occ.setFocus(new Map([[0, 255]]));
  assert.equal(px(0, 0)[1], 255);
  occ.build(W, H, land, gridOf(W, [m, b]), tflags, TER.WATER);
  assert.equal(px(0, 0)[1], 255, "dựng lại giữ tiêu điểm");
  occ.setFocus(new Map());
  assert.equal(px(0, 0)[1], 0);
  occ.dispose();
});

test("bãi cát: cao độ giảm dần, cắt mặt biển (−0,32) đúng ở WATERLINE; vành bao kín, mặt quay lên", () => {
  for (let s = 0; s < SHORE_OUT; s += 0.1) assert.ok(shoreY(s + 0.1) <= shoreY(s) + 1e-9);
  assert.ok(Math.abs(shoreY(WATERLINE) + 0.32) < 0.02);
  const g = shoreRingGeo(10, 6);
  const n = g.attributes.normal;
  let up = 0;
  for (let i = 0; i < n.count; i++) if (n.getY(i) > 0.5) up++;
  assert.ok(up / n.count > 0.95, "mặt trên quay lên");
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  assert.ok(Math.abs(bb.max.x - (5 + SHORE_OUT)) < 1e-6 && Math.abs(bb.min.z + (3 + SHORE_OUT)) < 1e-6);
  g.dispose();
});

test("đảo theo màn + bảng màu hai đảo; họ mới (máy tách vỏ, miệng ra hầm) có mẫu", () => {
  assert.equal(islandOf({ island: "bacda" }), "eoBacDa");
  assert.equal(islandOf({ island: "binhluu" }), "binhLuu");
  assert.equal(islandOf(undefined), "binhLuu");
  assert.notEqual(ISLANDS.binhLuu.ground, ISLANDS.eoBacDa.ground);
  // nắng hai đảo ngược phía (sáng từ Tây / chiều từ Đông) — bóng đổ đọc được hai hướng
  assert.ok(ISLANDS.binhLuu.sun[0] < 0 && ISLANDS.eoBacDa.sun[0] > 0);
  assert.equal(famOf(ent(KIND.MACHINE, 0, 0, 0, 3)), "crack");
  assert.equal(famOf(ent(KIND.TUNNEL, 0, 0, 0, 1)), "tunnelExit");
  assert.equal(famOf(ent(KIND.TUNNEL, 0, 0, 0, 0)), "tunnel");
  for (const k of ["crack", "tunnelExit"] as const) {
    assert.ok(FAMS.includes(k));
    assert.ok(MODEL_OF[k]);
  }
});
