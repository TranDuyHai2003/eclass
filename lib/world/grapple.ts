/**
 * Tơ nhện (đu / kéo) — logic thuần, không three.js, không cấp phát trong vòng lặp nóng (chạy được trong test).
 * Kế hoạch: docs/ai-reviews/face-grapple/PLAN.md (mục B). Phần chạy trong game: components/world/grapple/.
 *
 *  • Chọn điểm bám: trong tầm 45 m tính từ người chơi, trong nón nhìn của máy quay, không bị che, ưu tiên gần tâm màn hình.
 *  • Kéo (chạm nhanh): bay theo đường cong ease-out tới điểm bám; tới nơi thì trèo lên mép (nếu có chỗ đứng) hoặc bật lên.
 *  • Đu (giữ): con lắc dây bước cố định 1/120 s — dây không giãn (chùng được), năng lượng KHÔNG tăng khi người chơi không đạp,
 *    không NaN; thả ra thì giữ nguyên vận tốc để bay tiếp, nối nhiều cú đu.
 *  • Hồi chiêu 0,6 s; tối đa 2 dây bắn trên không, chạm đất thì nạp lại.
 */

export interface V3 {
  x: number;
  y: number;
  z: number;
}

export const ROPE_RANGE = 45;
export const ROPE_CD = 0.6;
export const MAX_AIR_ROPES = 2;
/** giữ phím lâu hơn mức này sau khi bắn → đu; nhả sớm hơn → kéo */
export const HOLD_S = 0.18;
/** tốc độ đầu dây bay (m/s) */
export const SHOT_SPEED = 170;
/** trọng lực của thế giới (giống nhảy / rơi của Player) */
export const ROPE_G = 22;
export const STEP = 1 / 120;
/** gia tốc người chơi "đạp" theo tiếp tuyến khi đu (m/s²) */
export const PUMP = 9;
/** tốc độ tối đa khi đu (m/s) */
export const MAX_SWING_V = 36;
/** tốc độ thu dây khi vừa móc (m/s) */
export const REEL = 30;
/** cơ thể cao ~1,3 m dưới dây khi đu ngang mặt đất */
export const SWING_CLEAR = 1.3;

// ───────────── Hồi chiêu / số dây ─────────────
export interface RopeBudget {
  /** lúc bắn gần nhất (s) */
  lastAt: number;
  /** số dây đã bắn khi đang ở trên không (chạm đất = 0) */
  air: number;
}
export const newBudget = (): RopeBudget => ({ lastAt: -1e9, air: 0 });

export type RopeMode = "full" | "pull" | "off";

export function canFire(b: RopeBudget, now: number, grounded: boolean, mode: RopeMode): boolean {
  if (mode === "off") return false;
  if (now - b.lastAt < ROPE_CD) return false;
  if (!grounded && b.air >= MAX_AIR_ROPES) return false;
  return true;
}
export function markFired(b: RopeBudget, now: number, grounded: boolean) {
  b.lastAt = now;
  if (!grounded) b.air++;
}
export function markGrounded(b: RopeBudget) {
  b.air = 0;
}

// ───────────── Chọn điểm bám ─────────────
export interface PickOpts {
  range: number;
  /** cos nửa góc nón nhìn */
  cosCone: number;
  /** bỏ điểm bám thấp hơn chân người chơi quá mức này */
  maxBelow: number;
}
export const PICK_DESKTOP: PickOpts = { range: ROPE_RANGE, cosCone: Math.cos((30 * Math.PI) / 180), maxBelow: 4 };
/** điện thoại: nón rộng hơn (tự ngắm điểm gần tâm nhất) */
export const PICK_TOUCH: PickOpts = { range: ROPE_RANGE, cosCone: Math.cos((40 * Math.PI) / 180), maxBelow: 4 };

const SCORE = new Float32Array(512);
/**
 * Điểm bám tốt nhất trong danh sách phẳng [x, y, z, x, y, z, …] (count điểm): trong tầm (tính từ người chơi), trong nón nhìn
 * từ mắt máy quay theo hướng fwd (đơn vị), ưu tiên gần tâm màn hình (góc lệch nhỏ) rồi tới gần. `visible` kiểm bị che —
 * chỉ gọi cho tối đa 4 ứng viên tốt nhất. Trả về chỉ số điểm (−1 = không có).
 */
export function pickAnchor(pts: ArrayLike<number>, count: number, eye: V3, fwd: V3, player: V3, o: PickOpts, visible: (i: number) => boolean): number {
  const n = Math.min(count, SCORE.length);
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3];
    const y = pts[i * 3 + 1];
    const z = pts[i * 3 + 2];
    SCORE[i] = Infinity;
    const pd = Math.hypot(x - player.x, y - player.y, z - player.z);
    if (!(pd <= o.range) || pd < 1.5) continue;
    if (y < player.y - o.maxBelow) continue;
    const dx = x - eye.x;
    const dy = y - eye.y;
    const dz = z - eye.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-6) continue;
    const c = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / d;
    if (!(c >= o.cosCone)) continue;
    // góc lệch tâm là chính; khoảng cách phá thế hoà
    SCORE[i] = (1 - c) * 12 + (pd / o.range) * 0.35;
  }
  for (let tries = 0; tries < 4; tries++) {
    let best = -1;
    let bs = Infinity;
    for (let i = 0; i < n; i++)
      if (SCORE[i] < bs) {
        bs = SCORE[i];
        best = i;
      }
    if (best < 0) return -1;
    if (visible(best)) return best;
    SCORE[best] = Infinity;
  }
  return -1;
}

/**
 * Đoạn thẳng a → b không bị che: lấy mẫu mỗi ~0,7 m (bỏ `skipEnd` m cuối — điểm bám nằm trên vật), mẫu bị chặn khi
 * chui dưới mặt đất hoặc `solid(x, y, z)` (vật cản của cảnh).
 */
export function segmentClear(a: V3, b: V3, solid: (x: number, y: number, z: number) => boolean, ground: (x: number, z: number, y: number) => number, skipEnd = 1): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(len)) return false;
  const usable = len - skipEnd;
  if (usable <= 0) return true;
  const n = Math.max(1, Math.ceil(usable / 0.7));
  for (let i = 1; i <= n; i++) {
    const t = ((i / n) * usable) / len;
    const x = a.x + dx * t;
    const y = a.y + dy * t;
    const z = a.z + dz * t;
    if (y < ground(x, z, y + 0.3) - 0.15) return false;
    if (solid(x, y, z)) return false;
  }
  return true;
}

// ───────────── Tia qua lưới khối (Vùng Kỳ quan: bám vào mặt khối rắn bất kỳ) ─────────────
export interface VoxelHit extends V3 {
  /** pháp tuyến mặt bị trúng (một trục ±1) */
  nx: number;
  ny: number;
  nz: number;
  t: number;
}
/**
 * Duyệt ô theo tia (Amanatides–Woo) từ o theo hướng d (đơn vị) tới maxT; ô (ix, iy, iz) phủ [ix, ix+1)…
 * Trả về true + điểm trúng trên mặt khối đầu tiên solid. Không cấp phát.
 */
export function voxelRay(solid: (ix: number, iy: number, iz: number) => boolean, o: V3, d: V3, maxT: number, out: VoxelHit): boolean {
  if (![o.x, o.y, o.z, d.x, d.y, d.z, maxT].every(Number.isFinite)) return false;
  let ix = Math.floor(o.x);
  let iy = Math.floor(o.y);
  let iz = Math.floor(o.z);
  const sx = d.x > 0 ? 1 : d.x < 0 ? -1 : 0;
  const sy = d.y > 0 ? 1 : d.y < 0 ? -1 : 0;
  const sz = d.z > 0 ? 1 : d.z < 0 ? -1 : 0;
  const tdx = sx ? Math.abs(1 / d.x) : Infinity;
  const tdy = sy ? Math.abs(1 / d.y) : Infinity;
  const tdz = sz ? Math.abs(1 / d.z) : Infinity;
  let tmx = sx > 0 ? (ix + 1 - o.x) * tdx : sx < 0 ? (o.x - ix) * tdx : Infinity;
  let tmy = sy > 0 ? (iy + 1 - o.y) * tdy : sy < 0 ? (o.y - iy) * tdy : Infinity;
  let tmz = sz > 0 ? (iz + 1 - o.z) * tdz : sz < 0 ? (o.z - iz) * tdz : Infinity;
  let t = 0;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  // ô xuất phát nằm trong khối → không tính (mắt máy quay kẹt trong vách)
  for (let guard = 0; guard < 4096; guard++) {
    if (tmx < tmy && tmx < tmz) {
      ix += sx;
      t = tmx;
      tmx += tdx;
      nx = -sx;
      ny = 0;
      nz = 0;
    } else if (tmy < tmz) {
      iy += sy;
      t = tmy;
      tmy += tdy;
      nx = 0;
      ny = -sy;
      nz = 0;
    } else {
      iz += sz;
      t = tmz;
      tmz += tdz;
      nx = 0;
      ny = 0;
      nz = -sz;
    }
    if (t > maxT) return false;
    if (solid(ix, iy, iz)) {
      out.x = o.x + d.x * t;
      out.y = o.y + d.y * t;
      out.z = o.z + d.z * t;
      out.nx = nx;
      out.ny = ny;
      out.nz = nz;
      out.t = t;
      return true;
    }
  }
  return false;
}

// ───────────── Trèo mép ─────────────
/**
 * Chỗ đứng trên mép tại điểm bám: nhích 0,45 m vào trong theo hướng ngang từ người chơi tới điểm bám (không được thì thử 8
 * hướng quanh điểm), lấy mặt đất cao nhất ≤ điểm bám + 2,2 m; mép hợp lệ khi mặt đó cách điểm bám trong [−0,8; +2,2] m và
 * chỗ đứng không bị chặn.
 */
export function mantleSpot(anchor: V3, from: V3, ground: (x: number, z: number, y: number) => number, blocked: (x: number, z: number, y: number) => boolean, out: V3): boolean {
  let hx = anchor.x - from.x;
  let hz = anchor.z - from.z;
  const hl = Math.hypot(hx, hz);
  if (hl > 1e-4) {
    hx /= hl;
    hz /= hl;
  } else {
    hx = 0;
    hz = 0;
  }
  if (tryLedge(anchor, hx, hz, ground, blocked, out)) return true;
  // tới mép từ phía khác (vd. bay ngang qua đảo): thử 8 hướng quanh điểm bám
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    if (tryLedge(anchor, Math.cos(a), Math.sin(a), ground, blocked, out)) return true;
  }
  return false;
}
function tryLedge(anchor: V3, hx: number, hz: number, ground: (x: number, z: number, y: number) => number, blocked: (x: number, z: number, y: number) => boolean, out: V3): boolean {
  const px = anchor.x + hx * 0.45;
  const pz = anchor.z + hz * 0.45;
  const top = ground(px, pz, anchor.y + 2.2);
  if (!Number.isFinite(top)) return false;
  if (top < anchor.y - 0.8 || top > anchor.y + 2.2) return false;
  if (blocked(px, pz, top)) return false;
  out.x = px;
  out.y = top;
  out.z = pz;
  return true;
}

// ───────────── Kéo (zip) ─────────────
export interface Zip {
  sx: number;
  sy: number;
  sz: number;
  tx: number;
  ty: number;
  tz: number;
  t: number;
  dur: number;
}
export const newZip = (): Zip => ({ sx: 0, sy: 0, sz: 0, tx: 0, ty: 0, tz: 0, t: 0, dur: 1 });
/** thời gian bay tới điểm bám: xa hơn thì lâu hơn nhưng nhanh dần (0,35…1,1 s) */
export function zipDuration(dist: number): number {
  if (!Number.isFinite(dist) || dist <= 0) return 0.35;
  return Math.min(1.1, Math.max(0.35, 0.22 + dist / 40));
}
export function startZip(z: Zip, from: V3, to: V3) {
  z.sx = from.x;
  z.sy = from.y;
  z.sz = from.z;
  z.tx = to.x;
  z.ty = to.y;
  z.tz = to.z;
  z.t = 0;
  z.dur = zipDuration(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z));
}
/** ease-out bậc 3 (giật mạnh lúc đầu, chậm dần khi tới) */
export const easeOut = (u: number) => 1 - (1 - u) ** 3;
const easeOutD = (u: number) => 3 * (1 - u) ** 2;
/** vị trí ở thời điểm z.t; trả về tiến độ 0…1 */
export function zipAt(z: Zip, out: V3): number {
  const u = Math.min(1, Math.max(0, z.t / z.dur));
  const k = easeOut(u);
  out.x = z.sx + (z.tx - z.sx) * k;
  out.y = z.sy + (z.ty - z.sy) * k;
  out.z = z.sz + (z.tz - z.sz) * k;
  return u;
}
/** vận tốc (m/s) ở thời điểm z.t */
export function zipVel(z: Zip, out: V3) {
  const u = Math.min(1, Math.max(0, z.t / z.dur));
  const k = easeOutD(u) / z.dur;
  out.x = (z.tx - z.sx) * k;
  out.y = (z.ty - z.sy) * k;
  out.z = (z.tz - z.sz) * k;
}

// ───────────── Đu (con lắc dây) ─────────────
export interface Swing {
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  ax: number;
  ay: number;
  az: number;
  /** độ dài dây hiện tại / mục tiêu (thu dây lúc vừa móc) */
  len: number;
  lenTarget: number;
  /** phần thời gian chưa bước (bước cố định) */
  acc: number;
}
export const newSwing = (): Swing => ({ px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0, len: 1, lenTarget: 1, acc: 0 });

/**
 * Bắt đầu đu: dây dài bằng khoảng cách hiện tại, thu dần về độ dài sao cho điểm thấp nhất của vòng đu còn cách mặt đất
 * ~SWING_CLEAR (groundY = mặt đất dưới người chơi), tối thiểu 3 m.
 */
export function startSwing(s: Swing, p: V3, v: V3, a: V3, groundY: number) {
  s.px = p.x;
  s.py = p.y;
  s.pz = p.z;
  s.vx = v.x;
  s.vy = v.y;
  s.vz = v.z;
  s.ax = a.x;
  s.ay = a.y;
  s.az = a.z;
  const d = Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z);
  s.len = Number.isFinite(d) ? Math.max(0.5, d) : 3;
  const clear = Number.isFinite(groundY) ? a.y - groundY - SWING_CLEAR : s.len;
  s.lenTarget = Math.max(3, Math.min(s.len, clear));
  s.acc = 0;
}

/** cơ năng riêng (trên 1 kg): ½v² + g·y */
export const swingEnergy = (s: Swing, g = ROPE_G) => 0.5 * (s.vx * s.vx + s.vy * s.vy + s.vz * s.vz) + g * s.py;

/**
 * Một bước cố định h. (ix, iz) = hướng người chơi muốn đạp (thế giới, độ dài ≤ 1) — chỉ phần tiếp tuyến với dây có tác dụng.
 * Dây không giãn: vượt quá len thì chiếu về mặt cầu và bỏ thành phần vận tốc hướng ra xa điểm bám (giữ tiếp tuyến).
 * Bảo toàn: không đạp + không thu dây ⇒ cơ năng sau bước ≤ trước bước (cắt bớt vận tốc nếu sai số số học làm tăng).
 * Trả về false nếu số liệu hỏng (NaN / ∞) — khi đó trạng thái được khôi phục và vận tốc về 0.
 */
export function swingStep(s: Swing, h: number, ix: number, iz: number, g = ROPE_G): boolean {
  const ox = s.px;
  const oy = s.py;
  const oz = s.pz;
  const e0 = swingEnergy(s, g);
  const reeling = s.len > s.lenTarget + 1e-6;
  const im = Math.hypot(ix, iz);
  const pumping = im > 0.05;
  // trọng lực
  s.vy -= g * h;
  // đạp: phần tiếp tuyến của hướng điều khiển
  if (pumping) {
    let rx = s.px - s.ax;
    let ry = s.py - s.ay;
    let rz = s.pz - s.az;
    const rl = Math.hypot(rx, ry, rz);
    if (rl > 1e-6) {
      rx /= rl;
      ry /= rl;
      rz /= rl;
      const k = Math.min(1, im) / im;
      const fx = ix * k;
      const fz = iz * k;
      const dot = fx * rx + fz * rz;
      s.vx += (fx - dot * rx) * PUMP * h;
      s.vy += -dot * ry * PUMP * h;
      s.vz += (fz - dot * rz) * PUMP * h;
    }
  }
  // lực cản không khí rất nhẹ
  const drag = 1 - 0.008 * h;
  s.vx *= drag;
  s.vy *= drag;
  s.vz *= drag;
  s.px += s.vx * h;
  s.py += s.vy * h;
  s.pz += s.vz * h;
  if (reeling) s.len = Math.max(s.lenTarget, s.len - REEL * h);
  // ràng buộc dây
  const dx = s.px - s.ax;
  const dy = s.py - s.ay;
  const dz = s.pz - s.az;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > s.len && dist > 1e-6) {
    const k = s.len / dist;
    s.px = s.ax + dx * k;
    s.py = s.ay + dy * k;
    s.pz = s.az + dz * k;
    // dây căng (kể cả lúc đang thu): bỏ thành phần vận tốc hướng ra xa điểm bám, giữ nguyên tiếp tuyến — thu dây chỉ dời vị trí,
    // không biến quãng thu thành vận tốc (tránh văng 30 m/s); ít hao năng lượng hơn PBD
    const nx = dx / dist;
    const ny = dy / dist;
    const nz = dz / dist;
    const vr = s.vx * nx + s.vy * ny + s.vz * nz;
    if (vr > 0) {
      s.vx -= vr * nx;
      s.vy -= vr * ny;
      s.vz -= vr * nz;
    }
  }
  // trần tốc độ
  const sp = Math.hypot(s.vx, s.vy, s.vz);
  if (sp > MAX_SWING_V) {
    const k = MAX_SWING_V / sp;
    s.vx *= k;
    s.vy *= k;
    s.vz *= k;
  }
  // bảo toàn: không có nguồn năng lượng ngoài → không cho tăng
  if (!pumping && !reeling) {
    const e1 = swingEnergy(s, g);
    if (e1 > e0) {
      const ke = e0 - g * s.py;
      const v2 = s.vx * s.vx + s.vy * s.vy + s.vz * s.vz;
      const k = ke > 0 && v2 > 0 ? Math.sqrt((2 * ke) / v2) : 0;
      s.vx *= k;
      s.vy *= k;
      s.vz *= k;
    }
  }
  if (![s.px, s.py, s.pz, s.vx, s.vy, s.vz, s.len].every(Number.isFinite)) {
    s.px = ox;
    s.py = oy;
    s.pz = oz;
    s.vx = 0;
    s.vy = 0;
    s.vz = 0;
    if (!Number.isFinite(s.len)) s.len = s.lenTarget = 3;
    return false;
  }
  return true;
}

/**
 * Chạy đủ số bước cố định cho dt (tối đa 12 bước / khung — máy lag không "nổ"). Gọi collide sau mỗi bước để cảnh chặn
 * tường / mặt đất (sửa trực tiếp s). Trả về false nếu hỏng số liệu.
 */
export function swingAdvance(s: Swing, dt: number, ix: number, iz: number, collide?: (s: Swing) => void, g = ROPE_G): boolean {
  if (!Number.isFinite(dt) || dt <= 0) return true;
  s.acc = Math.min(s.acc + dt, STEP * 12);
  while (s.acc >= STEP) {
    s.acc -= STEP;
    if (!swingStep(s, STEP, ix, iz, g)) return false;
    collide?.(s);
  }
  return true;
}

// ───────────── Bảng đo (học) ─────────────
/** chu kỳ con lắc đơn dao động nhỏ T = 2π√(L/g) */
export const pendulumPeriod = (L: number, g = ROPE_G) => (L > 0 && g > 0 ? 2 * Math.PI * Math.sqrt(L / g) : 0);
/** vận tốc ở đáy khi thả từ độ cao h so với đáy: v = √(2gh) */
export const bottomSpeed = (h: number, g = ROPE_G) => (h > 0 && g > 0 ? Math.sqrt(2 * g * h) : 0);
