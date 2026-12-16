/**
 * Kho hạt của hiệu ứng (Fx.tsx): tấm ảnh bay (khói, lửa, tia) và mảnh vỡ khối thật. Mọi hạt cấp phát một lần, hết thì dùng lại hạt cũ
 * nhất nên trận đông không phình bộ nhớ. Thuần số + SpriteLayer, không dính React.
 */
import * as THREE from "three";
import type { Rng } from "@/lib/world/rng";
import { CELL, type Cell, type SpriteLayer } from "./sprites";

const C = (h: string) => new THREE.Color(h);
export const COL = {
  white: C("#ffffff"),
  cream: C("#fff3c4"),
  yellow: C("#ffd84a"),
  orange: C("#ff8c1f"),
  fire: C("#ff4d12"),
  red: C("#ff2a40"),
  violet: C("#a24dff"),
  lilac: C("#dcb8ff"),
  deep: C("#6d28d9"),
  ice: C("#6fd6ff"),
  iceWhite: C("#e2f8ff"),
  gold: C("#ffc933"),
  dust: C("#e3c893"),
  dirt: C("#a87b4f"),
  wood: C("#c08a4e"),
  smoke: C("#e3e4ec"),
  soot: C("#7d6f6f"),
  scorch: C("#3a2418"),
  cyan: C("#4fdcff"),
};

/** Một tấm ảnh đang bay */
export interface Bit {
  live: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grav: number;
  drag: number;
  /** Âm = còn chờ bấy nhiêu giây mới hiện */
  age: number;
  life: number;
  from: number;
  to: number;
  alpha: number;
  rot: number;
  vr: number;
  add: number;
  cell: number;
  stretch: number;
  /** Nằm sát đất */
  flat: boolean;
  /** Xoay dọc theo hướng bay */
  aim: boolean;
  /** Đổi dần sang `col2` (lửa nguội thành khói) */
  fades: boolean;
  readonly col: THREE.Color;
  readonly col2: THREE.Color;
}

export type SolidKind = "rock" | "coin" | "ice";
export const SOLIDS: SolidKind[] = ["rock", "coin", "ice"];
export const MAX_SOLID = 90;
/** Mảnh vỡ là khối thật: nảy trên đất */
interface Solid {
  live: boolean;
  kind: SolidKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  spin: number;
  ax: number;
  readonly col: THREE.Color;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const TAU = Math.PI * 2;

export class FxPool {
  private readonly bits: Bit[];
  private readonly solids: Solid[];
  private next = 0;
  private nextSolid = 0;
  private readonly count: Record<SolidKind, number> = { rock: 0, coin: 0, ice: 0 };
  /** Mọi hạt thêm sau đó chờ bấy nhiêu giây mới hiện (nổ nhiều nhịp) */
  wait = 0;
  private glareUntil = 0;
  private glares = 0;

  /** `dense`: phần số hạt giữ lại ở máy yếu (không bớt loại hiệu ứng nào) */
  constructor(
    private readonly rng: Rng,
    readonly dense: number,
    size = 600,
  ) {
    const bit = (): Bit => ({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grav: 0, drag: 0, age: 0, life: 1, from: 0, to: 0, alpha: 1, rot: 0, vr: 0, add: 0, cell: 0, stretch: 1, flat: false, aim: false, fades: false, col: new THREE.Color(), col2: new THREE.Color() });
    this.bits = Array.from({ length: size }, bit);
    this.solids = Array.from({ length: MAX_SOLID }, () => ({ live: false, kind: "rock", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 0, spin: 0, ax: 0, col: new THREE.Color() }));
  }

  rnd() {
    return this.rng.next();
  }
  /** Số hạt thật cho mức máy này */
  n(k: number) {
    return Math.max(1, Math.round(k * this.dense));
  }

  /** Thêm một tấm; phần còn lại người gọi chỉnh thẳng trên hạt trả về */
  add(cell: Cell, x: number, y: number, z: number, col: THREE.Color, life: number, from: number, to: number): Bit {
    const b = this.bits[this.next];
    this.next = (this.next + 1) % this.bits.length;
    b.live = true;
    b.cell = CELL[cell];
    b.x = x;
    b.y = y;
    b.z = z;
    b.vx = b.vy = b.vz = b.grav = b.drag = b.rot = b.vr = b.add = 0;
    b.age = -this.wait;
    b.life = life;
    b.from = from;
    b.to = to;
    b.alpha = b.stretch = 1;
    b.flat = b.aim = b.fades = false;
    b.col.copy(col);
    return b;
  }

  /** Chùm khói toả ra rồi chậm lại, tan thành mảng rách */
  puffs(x: number, y: number, z: number, n: number, col: THREE.Color, speed: number, size: number, life: number, up = 0.6) {
    for (let i = 0, c = this.n(n); i < c; i++) {
      const a = ((i + this.rnd() * 0.8) / c) * TAU;
      const v = speed * (0.5 + this.rnd() * 0.7);
      const b = this.add("puff", x + Math.cos(a) * 0.12, y, z + Math.sin(a) * 0.12, col, life * (0.7 + this.rnd() * 0.6), size * (0.4 + this.rnd() * 0.25), size * (0.95 + this.rnd() * 0.5));
      b.vx = Math.cos(a) * v;
      b.vz = Math.sin(a) * v;
      b.vy = up * (0.5 + this.rnd());
      b.drag = 3.4;
      b.alpha = 0.95;
      b.rot = (this.rnd() - 0.5) * 1.1;
      b.vr = (this.rnd() - 0.5) * 1.2;
    }
  }

  /** Cụm lửa phồng lên rồi nguội thành khói */
  fireball(x: number, y: number, z: number, n: number, size: number, speed: number, life: number, hot = COL.yellow, cold = COL.soot) {
    for (let i = 0, c = Math.max(2, this.n(n)); i < c; i++) {
      const a = ((i + this.rnd() * 0.7) / c) * TAU;
      const v = i ? speed * (0.5 + this.rnd() * 0.6) : 0;
      const b = this.add("ball", x, y, z, i % 3 ? hot : COL.orange, life * (0.75 + this.rnd() * 0.5), size * (i ? 0.45 : 0.7), size * (i ? 1 : 1.35) * (0.85 + this.rnd() * 0.3));
      b.vx = Math.cos(a) * v;
      b.vz = Math.sin(a) * v;
      b.vy = speed * (0.35 + this.rnd() * 0.5);
      b.drag = 4;
      b.rot = this.rnd() * TAU;
      b.vr = (this.rnd() - 0.5) * 2;
      b.add = 0.3;
      b.fades = true;
      b.col2.copy(cold);
    }
  }

  /** Tia lửa nhọn bay dọc theo hướng văng */
  streaks(x: number, y: number, z: number, n: number, col: THREE.Color, speed: number, size: number, life: number, grav = -9, up = 0.7) {
    for (let i = 0, c = this.n(n); i < c; i++) {
      const a = ((i + this.rnd()) / c) * TAU;
      const v = speed * (0.55 + this.rnd() * 0.6);
      const b = this.add("streak", x, y, z, i % 3 ? col : COL.cream, life * (0.6 + this.rnd() * 0.6), size * (0.8 + this.rnd() * 0.5), size * 0.25);
      b.vx = Math.cos(a) * v;
      b.vz = Math.sin(a) * v;
      b.vy = speed * up * (0.4 + this.rnd() * 0.9);
      b.grav = grav;
      b.add = 0.4;
      b.stretch = 2.6;
      b.aim = true;
    }
  }

  sparks(x: number, y: number, z: number, n: number, cols: THREE.Color[], speed: number, size: number, life: number, grav = -7) {
    for (let i = 0, c = this.n(n); i < c; i++) {
      const a = this.rnd() * TAU;
      const v = speed * (0.4 + this.rnd() * 0.8);
      const b = this.add("spark", x, y, z, cols[Math.floor(this.rnd() * cols.length)], life * (0.6 + this.rnd() * 0.6), size * (0.7 + this.rnd() * 0.6), 0);
      b.vx = Math.cos(a) * v;
      b.vz = Math.sin(a) * v;
      b.vy = speed * (0.4 + this.rnd() * 0.9);
      b.grav = grav;
      b.add = 0.5;
      b.rot = this.rnd() * 3;
      b.vr = (this.rnd() - 0.5) * 8;
    }
  }

  /** Chớp: quầng giữ nguyên sắc (không cộng hết cỡ nên nền sáng không cháy trắng) + sao nhọn chớp một nhịp */
  flash(now: number, x: number, y: number, z: number, size: number, col: THREE.Color, life = 0.2) {
    // nhiều chớp chồng nhau (trận đông, ×2) vẫn loá: chỉ giữ vài chớp cùng lúc
    if (now > this.glareUntil) {
      this.glareUntil = now + 0.15;
      this.glares = 0;
    }
    if (++this.glares > 7) return;
    const g = this.add("glow", x, y, z, col, life, size * 1.1, size * 1.7);
    g.add = 0.5;
    g.alpha = 0.9;
    const s = this.add("star", x, y, z, COL.cream, life * 0.6, size * 0.55, size * 1.1);
    s.add = 0.35;
    s.rot = this.rnd() * 3;
  }

  ring(x: number, z: number, r: number, col: THREE.Color, life = 0.35, add = 0.35) {
    const b = this.add("ring", x, 0.09, z, col, life, r * 0.5, r * 2.3);
    b.flat = true;
    b.add = add;
    return b;
  }

  /** Sóng đất: vòng bụi lăn ra ngoài */
  wave(x: number, z: number, r: number, col: THREE.Color, life = 0.5) {
    const b = this.add("dust", x, 0.12, z, col, life, r * 0.7, r * 3);
    b.flat = true;
    b.rot = this.rnd() * TAU;
    return b;
  }

  /** Vết nằm lại trên đất */
  mark(cell: Cell, x: number, z: number, size: number, col: THREE.Color, life: number, alpha: number, add = 0) {
    const b = this.add(cell, x, 0.045 + this.rnd() * 0.02, z, col, life, size, size);
    b.flat = true;
    b.alpha = alpha;
    b.rot = this.rnd() * TAU;
    b.add = add;
    return b;
  }

  solid(kind: SolidKind, x: number, y: number, z: number, n: number, speed: number, size: number, col: THREE.Color, life = 0.9) {
    for (let i = 0, c = Math.max(1, Math.round(n * (this.dense < 1 ? 0.6 : 1))); i < c; i++) {
      const o = this.solids[this.nextSolid];
      this.nextSolid = (this.nextSolid + 1) % MAX_SOLID;
      const a = this.rnd() * TAU;
      const v = speed * (0.35 + this.rnd() * 0.8);
      o.live = true;
      o.kind = kind;
      o.x = x;
      o.y = y;
      o.z = z;
      o.vx = Math.cos(a) * v;
      o.vz = Math.sin(a) * v;
      o.vy = speed * (0.8 + this.rnd() * 0.8);
      o.age = -this.wait;
      o.life = life * (0.8 + this.rnd() * 0.5);
      o.size = size * (0.65 + this.rnd() * 0.7);
      o.spin = (this.rnd() - 0.5) * 18;
      o.ax = this.rnd() * TAU;
      o.col.copy(col).multiplyScalar(0.85 + this.rnd() * 0.3);
    }
  }

  /** Nổ trọn bộ: chớp, quả lửa nguội thành khói, sóng đất, đất nứt, tia lửa, đá văng */
  blast(now: number, x: number, z: number, r: number, power = 1) {
    this.flash(now, x, 0.5, z, r * 1.7, COL.orange, 0.2);
    this.fireball(x, 0.4, z, 5 * power, r * 1.05, 2.1 * r, 0.6);
    this.wave(x, z, r, COL.dust, 0.5);
    this.puffs(x, 0.2, z, 5 * power, COL.dust, 2.6 * r, 0.8 * r, 0.6, 0.6);
    this.streaks(x, 0.4, z, 7 * power, COL.orange, 5 * Math.sqrt(r), 0.3, 0.4);
    this.solid("rock", x, 0.3, z, 6 * power, 3.4, 0.1, COL.dirt);
    this.mark("scorch", x, z, r * 1.8, COL.scorch, 3.2, 0.5);
    this.mark("cracks", x, z, r * 2.1, COL.scorch, 2.4, 0.75);
  }

  /** Pháo hoa khi thắng */
  burst(now: number, x: number, y: number, z: number, n: number, col: THREE.Color) {
    for (let i = 0, c = Math.round(n * this.dense); i < c; i++) {
      const u = this.rnd() * 2 - 1;
      const a = this.rnd() * TAU;
      const k = Math.sqrt(1 - u * u);
      const v = 6.4 * (i % 3 ? 0.9 + this.rnd() * 0.2 : 0.5);
      const b = this.add(i % 2 ? "streak" : "spark", x, y, z, this.rnd() < 0.2 ? COL.white : col, 1.2 + this.rnd() * 0.6, i % 2 ? 0.42 : 0.8, 0.2);
      b.vx = Math.cos(a) * k * v;
      b.vy = u * v + 0.6;
      b.vz = Math.sin(a) * k * v;
      b.drag = 2;
      b.grav = -2.2;
      b.add = 0.5;
      if (i % 2) {
        b.aim = true;
        b.stretch = 2.4;
      } else b.vr = 3;
    }
    this.flash(now, x, y, z, 2.4, col, 0.22);
    const g = this.add("glow", x, y, z, col, 0.8, 2, 6.5);
    g.alpha = 0.5;
    g.add = 0.6;
  }

  /** Chạy các tấm ảnh rồi xếp vào hai lớp vẽ; `view` = ma trận máy quay (để xoay tia theo hướng bay trên màn hình) */
  runBits(dt: number, sky: SpriteLayer, floor: SpriteLayer, view: THREE.Matrix4) {
    const e = view.elements;
    for (const b of this.bits) {
      if (!b.live) continue;
      b.age += dt;
      if (b.age < 0) continue;
      if (b.age >= b.life) {
        b.live = false;
        continue;
      }
      const k = b.age / b.life;
      const slow = Math.exp(-b.drag * dt);
      b.vx *= slow;
      b.vz *= slow;
      b.vy = b.vy * slow + b.grav * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.rot += b.vr * dt;
      if (!b.flat && b.y < 0.08) b.y = 0.08;
      const ease = 1 - (1 - k) * (1 - k);
      const still = b.flat && b.from === b.to;
      const fade = still ? Math.min(1, (1 - k) * 2.2) : b.cell <= CELL.dust ? 1 - k ** 1.6 : 1 - k * k;
      const rot = b.aim ? Math.atan2(b.vx * e[4] + b.vy * e[5] + b.vz * e[6], b.vx * e[0] + b.vy * e[1] + b.vz * e[2]) - Math.PI / 2 : b.rot;
      // lửa: vàng → cam đỏ → khói, không đi thẳng sang xám (ra màu hồng)
      const col = b.fades ? (k < 0.22 ? _c.copy(b.col).lerp(COL.fire, k * 3.6) : _c.copy(b.col).lerp(COL.fire, 0.8).lerp(b.col2, Math.min(1, (k - 0.22) * 2.6))) : b.col;
      (b.flat ? floor : sky).put(b.x, b.y, b.z, b.from + (b.to - b.from) * ease, col, b.alpha * fade, b.cell, rot, b.fades ? b.add * Math.max(0, 1 - k * 1.9) : b.add, b.stretch);
    }
  }

  runSolids(dt: number, meshes: Partial<Record<SolidKind, THREE.InstancedMesh | null>>) {
    const { count } = this;
    count.rock = count.coin = count.ice = 0;
    for (const o of this.solids) {
      if (!o.live) continue;
      o.age += dt;
      if (o.age < 0) continue;
      if (o.age >= o.life) {
        o.live = false;
        continue;
      }
      o.vy -= 13 * dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.z += o.vz * dt;
      if (o.y < o.size * 0.6) {
        o.y = o.size * 0.6;
        o.vy = Math.abs(o.vy) > 0.8 ? o.vy * -0.42 : 0;
        o.vx *= 0.62;
        o.vz *= 0.62;
        o.spin *= 0.6;
      }
      const m = meshes[o.kind];
      if (!m) continue;
      o.ax += o.spin * dt;
      const k = o.age / o.life;
      const s = o.size * (k > 0.75 ? (1 - k) * 4 : 1);
      const i = count[o.kind]++;
      m.setMatrixAt(i, _m.compose(_p.set(o.x, o.y, o.z), _q.setFromEuler(_e.set(o.ax, o.ax * 0.7, 0, "XYZ")), _s.setScalar(Math.max(0.001, s))));
      m.setColorAt(i, o.col);
    }
    for (const k of SOLIDS) {
      const m = meshes[k];
      if (!m) continue;
      m.count = count[k];
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
