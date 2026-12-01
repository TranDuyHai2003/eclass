/**
 * Máy quay 2.5D của Làng Bến Mây (F0): góc chéo cố định theo khu, xoay theo nấc 90°, phóng / thu đổi cả khoảng cách lẫn góc
 * ngẩng (gần → thấp hơn, thấy trời; xa → cao hơn, đọc ô luống). Thuần — FarmScene áp lên store (camYaw / camPitch / camDist).
 */
import { BARN, BOARD, COTTAGES, GATE, SOLID_RECTS, WINDMILL, type FarmZone } from "./farmLayout";

const DEG = Math.PI / 180;
/** góc ngẩng mặc định theo khu (độ): ruộng nhìn cao để đọc ô luống, làng hạ thấp để thấy mặt tiền + mái */
export const ZONE_PITCH: Record<FarmZone, number> = { field: 50, home: 46, village: 44 };
/** zoom 0 (gần) … 1 (xa); mặc định */
export const ZOOM_DEFAULT = 0.5;
export const ZOOM_MIN = 0;
export const ZOOM_MAX = 1;

export type FarmView = { dist: number; pitch: number; fov: number };

/**
 * Góc nhìn theo khu + zoom + tỉ lệ khung (rộng / cao). Điện thoại dọc: FOV lớn hơn + lùi xa để bề ngang vẫn thấy ≈ 9–10 m (đủ một luống).
 * pitch (rad) luôn trong [30°, 58°].
 */
export function farmView(zone: FarmZone, zoom: number, aspect: number): FarmView {
  const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
  const base = ZONE_PITCH[zone];
  // zoom 0 → hạ 16°, zoom 1 → nâng 8° (quanh góc khu)
  const pitchDeg = Math.min(58, Math.max(30, base + (z - ZOOM_DEFAULT) * (z < ZOOM_DEFAULT ? 32 : 16)));
  const portrait = aspect < 0.9;
  const fov = portrait ? 52 : 32;
  const dist = (8.5 + z * 14) * (portrait ? 1.18 : 1);
  return { dist, pitch: pitchDeg * DEG, fov };
}

/** nấc xoay (0…3) → yaw máy quay (0 = máy quay ở phía nam nhìn bắc) */
export const stepYaw = (step: number) => (((step % 4) + 4) % 4) * (Math.PI / 2);

/** đi yaw ngắn nhất từ a tới b (để nội suy quay 270° thành −90°) */
export function yawToward(a: number, b: number, k: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, Math.max(0, k));
}

/** chiều rộng mặt đất thấy được (m) ở khoảng cách dist với FOV dọc fov (độ) và tỉ lệ khung — ước lượng cho test / HUD */
export function groundWidth(v: FarmView, aspect: number): number {
  const hf = Math.atan(Math.tan((v.fov * DEG) / 2) * aspect);
  return 2 * v.dist * Math.tan(hf);
}

// ───────── máy quay góc thứ ba không bị nhà / bảng che (chơi thử mù 1/12 · G7) ─────────
/**
 * Khối che (hộp xoay quanh trục đứng, cỡ theo farm_kit.json / farmNpcs): công trình đủ cao để che nhân vật khi máy quay lùi ra sau.
 * Không gồm cây (tán thưa, kéo máy quay vào vì lá thì giật), rào / tường bậc / thùng (thấp hơn máy quay).
 * r: góc xoay như `rotation-y` của model; y0 / y1 so với mặt đất ở tâm.
 */
export type Occluder = { x: number; z: number; hx: number; hz: number; r: number; y0: number; y1: number };
export function farmOccluders(ground: (x: number, z: number) => number): Occluder[] {
  const out: Occluder[] = [];
  const add = (x: number, z: number, hx: number, hz: number, h0: number, h1: number, r = 0) => {
    const g = ground(x, z);
    out.push({ x, z, hx, hz, r, y0: g + h0, y1: g + h1 });
  };
  // nhà nông: theo hộp va chạm + 0,45 m mái chìa
  const h = SOLID_RECTS[0];
  add((h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2, (h.x1 - h.x0) / 2 + 0.45, (h.z1 - h.z0) / 2 + 0.45, 0, 5.75);
  add(BARN.x, BARN.z, 2.95, 2.25, 0, 4.75);
  add(WINDMILL.x, WINDMILL.z, 1.35, 1.35, 0, 5.4);
  add(9.4, 7.2, 1.55, 0.82, 0, 2.7, 0.12);
  add(14.6, 6.8, 1.55, 0.85, 0, 2.7, -0.28);
  // cổng làng: hai cột + mái (đi qua được bên dưới)
  for (const s of [-1, 1]) add(GATE.x + s * 1.9, GATE.z, 0.38, 0.38, 0, 4.4);
  add(GATE.x, GATE.z, 2.85, 1.1, 3.2, 4.45);
  for (const c of COTTAGES) add(c.x, c.z, 2.1, 1.67, 0, 5.1, c.r);
  // Bảng Việc Làng KHÔNG ở đây: bảng thấp, người chơi hay đứng sát trước bảng → nâng máy quay thành nhìn thẳng từ trên xuống;
  // thay vào đó bảng tự mờ đi khi chắn (boardOccluder + farmNpcs.tsx)
  return out;
}
/** khối Bảng Việc Làng (mặt bảng + mái nhỏ hai mái chìa ±0,4 m; mặt 1,72 × 1,5 m, cột 2,05 m) — để làm mờ bảng khi chắn nhân vật */
export function boardOccluder(ground: (x: number, z: number) => number): Occluder {
  const g = ground(BOARD.x, BOARD.z);
  return { x: BOARD.x, z: BOARD.z, hx: 1.1, hz: 0.42, r: BOARD.r, y0: g + 0.7, y1: g + 2.25 };
}
/** vật che mỏng (bảng) có chắn đường nhìn từ máy quay tới vai HOẶC thân dưới nhân vật không */
export function blocksView(o: Occluder, hx: number, hy: number, hz: number, cx: number, cy: number, cz: number): boolean {
  return occludeT(hx, hy, hz, cx, cy, cz, [o]) < 1 || occludeT(hx, hy - CAM_PULL.body, hz, cx, cy, cz, [o]) < 1;
}

/**
 * Đoạn A → B (A = điểm nhìn trên đầu nhân vật, B = chỗ máy quay muốn đặt) cắt khối che đầu tiên ở phần nào (0…1); 1 = không vướng.
 * Khối đang chứa A (nhân vật đứng dưới mái hiên) bỏ qua — kéo máy quay vào cũng không thấy gì hơn.
 */
export function occludeT(ax: number, ay: number, az: number, bx: number, by: number, bz: number, occ: Occluder[]): number {
  let best = 1;
  for (const o of occ) {
    const c = Math.cos(o.r);
    const s = Math.sin(o.r);
    const a0 = ax - o.x;
    const a2 = az - o.z;
    const b0 = bx - o.x;
    const b2 = bz - o.z;
    // về hệ toạ độ của khối (nghịch đảo rotation-y)
    const alx = a0 * c - a2 * s;
    const alz = a0 * s + a2 * c;
    const blx = b0 * c - b2 * s;
    const blz = b0 * s + b2 * c;
    if (Math.abs(alx) < o.hx && Math.abs(alz) < o.hz && ay > o.y0 && ay < o.y1) continue;
    let t0 = 0;
    let t1 = 1;
    const slab = (p: number, q: number, lo: number, hi: number) => {
      const d = q - p;
      if (Math.abs(d) < 1e-9) return p >= lo && p <= hi;
      let ta = (lo - p) / d;
      let tb = (hi - p) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      return t0 <= t1;
    };
    if (slab(alx, blx, -o.hx, o.hx) && slab(ay, by, o.y0, o.y1) && slab(alz, blz, -o.hz, o.hz) && t0 < best) best = t0;
  }
  return best;
}

/**
 * comfy: kéo vào mà máy quay còn cách nhân vật ≥ comfy (m) thì chỉ kéo; gần hơn (vật che sát lưng, vd. đứng ngay trước Bảng Việc Làng)
 * thì NÂNG máy quay lên cho đường nhìn vượt qua đỉnh vật (tối đa maxPitch); vẫn không được mới kéo sát (≥ min).
 * pad: khoảng chừa trước mặt vật che. body: thân dưới thấp hơn điểm nhìn bao nhiêu (m) — cũng phải nhìn thấy.
 */
export const CAM_PULL = { comfy: 2.2, min: 0.75, pad: 0.3, maxPitch: 1.25, body: 0.85 } as const;
/** tỉ lệ khoảng cách máy quay nên giữ (0…1 của khoảng đầy đủ `len`) khi đoạn nhìn vướng vật ở phần `t` */
export function camPullK(len: number, t: number): number {
  if (t >= 1 || len <= 0) return 1;
  return Math.min(1, Math.max(CAM_PULL.min, t * len - CAM_PULL.pad) / len);
}
/** điểm máy quay khi nâng góc ngẩng thêm `lift` (rad) quanh điểm nhìn, giữ nguyên hướng ngang + khoảng cách */
export function liftCam(hx: number, hy: number, hz: number, cx: number, cy: number, cz: number, lift: number): [number, number, number] {
  const dx = cx - hx;
  const dy = cy - hy;
  const dz = cz - hz;
  const h = Math.hypot(dx, dz);
  const len = Math.hypot(h, dy);
  if (len < 1e-6 || lift <= 0) return [cx, cy, cz];
  const p = Math.min(CAM_PULL.maxPitch, Math.atan2(dy, h) + lift);
  const k = h > 1e-6 ? (Math.cos(p) * len) / h : 0;
  return [hx + dx * k, hy + Math.sin(p) * len, hz + dz * k];
}
/**
 * Cách tránh vật che cho máy quay muốn đặt ở C (nhìn về H): `lift` (rad, nâng góc ngẩng) rồi `k` (tỉ lệ khoảng cách sau khi nâng).
 * Không vướng → { lift: 0, k: 1 }.
 */
export function camAvoid(hx: number, hy: number, hz: number, cx: number, cy: number, cz: number, occ: Occluder[]): { lift: number; k: number } {
  const len = Math.hypot(cx - hx, cy - hy, cz - hz);
  // nhìn thấy cả người: đường nhìn tới điểm nhìn (ngang vai) VÀ tới thân dưới (thấp hơn CAM_PULL.body) — chỉ thấy đỉnh đầu nhô
  // trên mép bảng vẫn là bị che (ảnh fix-g7: nâng vừa đủ cho đầu thì thân vẫn khuất sau Bảng Việc Làng)
  const ly = hy - CAM_PULL.body;
  const seen = (x: number, y: number, z: number) => Math.min(occludeT(hx, hy, hz, x, y, z, occ), occludeT(hx, ly, hz, x, y, z, occ));
  const t = seen(cx, cy, cz);
  if (t >= 1) return { lift: 0, k: 1 };
  if (t * len - CAM_PULL.pad >= CAM_PULL.comfy) return { lift: 0, k: camPullK(len, t) };
  // vật che sát: thử nâng dần (mỗi nấc ~6°) tới khi đường nhìn trống
  const p0 = Math.atan2(cy - hy, Math.hypot(cx - hx, cz - hz));
  for (let lift = 0.1; p0 + lift <= CAM_PULL.maxPitch + 1e-6; lift += 0.1) {
    const [x, y, z] = liftCam(hx, hy, hz, cx, cy, cz, lift);
    if (seen(x, y, z) >= 1) return { lift, k: 1 };
  }
  // nâng hết cỡ vẫn vướng (vd. đứng sát sau lưng nhà cao): nâng hết cỡ rồi kéo vào trước vật
  const lift = Math.max(0, CAM_PULL.maxPitch - p0);
  const [x, y, z] = liftCam(hx, hy, hz, cx, cy, cz, lift);
  return { lift, k: camPullK(len, seen(x, y, z)) };
}
/**
 * Làm mượt một đại lượng "tránh che" (k: 1 = không kéo, nhỏ hơn = kéo vào; dùng -lift cho góc nâng):
 * cần tránh thêm → theo NGAY (không cho thấy ruột tường; máy quay của Player còn tự nội suy ~0,15 s),
 * hết vướng → nhả ra từ từ (≈ 0,7 s, không giật / không bật qua lại ở mép vật).
 */
export function pullStep(cur: number, want: number, dt: number): number {
  if (want <= cur) return want;
  return Math.min(want, cur + (want - cur) * Math.min(1, dt * 4) + dt * 0.05);
}
