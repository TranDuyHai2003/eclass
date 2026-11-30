import { test } from "node:test";
import assert from "node:assert/strict";
import { DOOR_BY_ID, ZONE_DEFS, doorLanding } from "@/lib/world/zoneGraph";
import { FAR } from "@/lib/world/zones/farAtlas";
import { ENTRY_DOOR, HELIX, INVERTED, LAYER_R, LAYER_SIL, SET_PIECE, SKY_PLATE, VISTA, VK, VK_HZ, helixFreq, helixKey, type VistaZone } from "@/lib/world/zones/vista";
import { AMBIENT_PC, KEYS_HALF, ambientPcAt } from "@/lib/world/zones/keySea";

const ZONES: VistaZone[] = ["keys", "wait", "desert"];

test("phông xa: mọi hình có trong atlas Codex, ba lớp đủ mặt, lớp xa hoà màu bóng nhiều hơn", () => {
  for (const z of ZONES) {
    const items = VISTA[z];
    assert.ok(items.length >= 20, `${z}: quá ít hình phông (${items.length})`);
    for (const it of items) {
      assert.ok(FAR[it.cut], `${z}: thiếu hình ${it.cut}`);
      if (it.alt) assert.ok(FAR[it.alt], `${z}: thiếu khung B ${it.alt}`);
      assert.ok(it.w > 0 && Number.isFinite(it.at[0] + it.at[1] + it.at[2]));
    }
    for (const L of [0, 1, 2] as const) assert.ok(items.some((it) => it.layer === L), `${z}: thiếu lớp ${L}`);
  }
  assert.ok(LAYER_SIL[0] < LAYER_SIL[1] && LAYER_SIL[1] < LAYER_SIL[2]);
  assert.ok(LAYER_R[0][1] < LAYER_R[1][0] && LAYER_R[1][1] < LAYER_R[2][0]);
});

test("phông xa: neo (trừ chim / cá voi bay vòng) nằm NGOÀI vùng đi được của khu và đúng vành lớp", () => {
  for (const z of ZONES) {
    const [hx, hz] = ZONE_DEFS[z].half;
    for (const it of VISTA[z]) {
      if (it.kind === VK.orbit) continue;
      const out = Math.abs(it.at[0]) > hx + 20 || Math.abs(it.at[2]) > hz + 20;
      assert.ok(out, `${z}: ${it.cut} ở (${it.at[0].toFixed(0)}, ${it.at[2].toFixed(0)}) chen vào khu`);
      if (it.cut === "bow") continue;
      const r = Math.hypot(it.at[0], it.at[2]);
      const [r0, r1] = LAYER_R[it.layer];
      assert.ok(r >= r0 - 1 && r <= r1 + 1, `${z}: ${it.cut} r = ${r.toFixed(0)} ngoài vành lớp ${it.layer}`);
    }
  }
});

test("chuyển động cắt dán: đủ ba nhịp lượng tử 12 · 8 · 4 Hz ở mỗi khu", () => {
  for (const z of ZONES) {
    const hz = new Set(VISTA[z].map((it) => VK_HZ[it.kind ?? VK.still]));
    for (const h of [12, 8, 4]) assert.ok(hz.has(h), `${z}: thiếu nhịp ${h} Hz`);
  }
  // chim giấy: lật cánh giữa hai khung, bay vòng có bán kính
  const birds = VISTA.keys.filter((it) => it.cut === "bird_a");
  assert.ok(birds.length > 0 && birds.every((b) => b.alt === "bird_b" && (b.amp ?? 0) > 20 && b.bill));
});

test("màn trình diễn nhìn thấy ngay từ cửa vào: trong nón ±40° ngang, ngẩng 0…35°, xa 80…320 m", () => {
  for (const z of ZONES) {
    const d = DOOR_BY_ID[ENTRY_DOOR[z]];
    assert.equal(d.zone, z);
    const eye = doorLanding(d, 2);
    eye[1] += 1.7;
    const n = [Math.sin(d.yaw), Math.cos(d.yaw)];
    const p = SET_PIECE[z];
    const dx = p[0] - eye[0];
    const dz = p[2] - eye[2];
    const horiz = Math.hypot(dx, dz);
    const yawOff = (Math.acos((dx * n[0] + dz * n[1]) / horiz) * 180) / Math.PI;
    const elev = (Math.atan2(p[1] - eye[1], horiz) * 180) / Math.PI;
    assert.ok(yawOff <= 40, `${z}: lệch ${yawOff.toFixed(1)}°`);
    assert.ok(elev >= 0 && elev <= 35, `${z}: ngẩng ${elev.toFixed(1)}°`);
    assert.ok(horiz >= 80 && horiz <= 320, `${z}: xa ${horiz.toFixed(0)} m`);
  }
  // nón cửa vào để trống: không có hình phông lớp gần / giữa che màn trình diễn
  for (const z of ZONES) {
    const p = SET_PIECE[z];
    const a = Math.atan2(p[2], p[0]);
    for (const it of VISTA[z]) {
      if (it.layer === 2 || it.kind === VK.orbit || it.cut === "bow" || it.cut === "cloud") continue;
      const b = Math.atan2(it.at[2], it.at[0]);
      const diff = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
      assert.ok(diff > 0.3, `${z}: ${it.cut} chắn hướng màn trình diễn`);
    }
  }
});

test("xoắn ốc cao độ: cùng tên ⇒ cùng cột (quãng tám = một vòng = ×2 tần số); bán âm kề nhau quay 30°", () => {
  for (let k = 0; k + 12 < HELIX.n; k++) {
    const a = helixKey(k);
    const b = helixKey(k + 12);
    assert.ok(Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.z - b.z) < 1e-9, `phím ${k} và ${k + 12} không thẳng cột`);
    assert.ok(Math.abs(b.y - a.y - 12 * HELIX.dh) < 1e-9);
    assert.ok(Math.abs(helixFreq(k + 12) / helixFreq(k) - 2) < 1e-12);
    const c = helixKey(k + 1);
    const ang = Math.atan2(c.z - HELIX.cz, c.x - HELIX.cx) - Math.atan2(a.z - HELIX.cz, a.x - HELIX.cx);
    const d = Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang)));
    assert.ok(Math.abs(d - Math.PI / 6) < 1e-9);
    assert.equal(b.pc, a.pc);
  }
  // xoắn ốc đứng ngoài bàn phím / đồi phím (không chen lối đi)
  assert.ok(HELIX.cx - HELIX.R - 10 > KEYS_HALF.x + 40);
});

test("âm nền Biển Phím và cột sáng của xoắn ốc đọc cùng một nguồn", () => {
  for (let b = 0; b < 64; b++) {
    const pc = ambientPcAt(b);
    assert.equal(pc, AMBIENT_PC[Math.floor(b / 2) % AMBIENT_PC.length]);
    assert.equal(ambientPcAt(b + 0.7), pc);
  }
});

test("phòng úp ngược và tấm đồng trên trời ở trên đầu, ngoài vùng chơi", () => {
  assert.ok(INVERTED.y > 40);
  // đáy bản sao (bảng số treo ngược dài nhất ~ 16,5 m × 3) vẫn cao hơn mép rèm của sảnh thật
  assert.ok(INVERTED.y - 16.5 * INVERTED.scale > 9);
  assert.ok(SKY_PLATE.cy - SKY_PLATE.half > 15);
  assert.ok(SKY_PLATE.cx - ZONE_DEFS.desert.half[0] > 100);
});
