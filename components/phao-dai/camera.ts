/**
 * Toán máy quay phối cảnh của trận đấu (thuần số, test được): nhìn xuống chéo góc `el`, xoay quanh trục đứng `az`.
 * Khung nhìn = điểm ngắm trên mặt đất + độ phóng (điểm ảnh cho một đơn vị ở đúng điểm ngắm).
 * Vùng trống giữa thanh trên và thanh dưới của giao diện là chỗ điểm ngắm nằm giữa.
 */
import * as THREE from "three";

export interface View {
  x: number;
  y: number;
  z: number;
  zoom: number;
  /** Góc nhìn xuống (rad) */
  el: number;
  /** Góc xoay quanh trục đứng (rad) */
  az: number;
}

export interface Lens {
  width: number;
  height: number;
  insetTop: number;
  insetBottom: number;
  /** Cột nút kỹ năng bên phải (màn ngang) */
  insetRight: number;
  /** Góc mở dọc (rad) */
  fov: number;
  /** Vùng trống quá dẹt: chỉ cần chừng này phần chiều cao của khung bao lọt vào, hơn là thu cảnh nhỏ xíu. Bỏ trống = 1 */
  crop?: number;
}

export const isPortrait = (width: number, height: number) => height > width * 1.05;

/** Góc nhìn xuống và góc mở theo hướng màn hình: màn ngang thấp để thấy chân trời, màn dọc cao hơn cho đường khỏi chồng nhau */
export const pose = (portrait: boolean) => (portrait ? { el: 0.94, fov: 0.7 } : { el: 0.64, fov: 0.74 });

const UP = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();

/** Hướng từ điểm ngắm tới máy quay */
export const eyeDir = (az: number, el: number) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));

export const distanceOf = (l: Lens, zoom: number) => l.height / (2 * Math.tan(l.fov / 2) * zoom);

/** Trục phải, trục lên, vị trí máy quay */
function basis(l: Lens, v: View) {
  const dir = eyeDir(v.az, v.el);
  const right = new THREE.Vector3().crossVectors(UP, dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right);
  const eye = new THREE.Vector3(v.x, v.y, v.z).addScaledVector(dir, distanceOf(l, v.zoom));
  return { dir, right, up, eye };
}

const centerY = (l: Lens) => (l.insetTop + l.height - l.insetBottom) / 2;
const focal = (l: Lens) => l.height / (2 * Math.tan(l.fov / 2));

/** Điểm trong thế giới → điểm ảnh trong khung vẽ */
export function toScreen(l: Lens, v: View, x: number, y: number, z: number, b = basis(l, v)) {
  const d = _d.set(x, y, z).sub(b.eye);
  const depth = Math.max(0.01, -d.dot(b.dir));
  const f = focal(l);
  return { x: l.width / 2 + (d.dot(b.right) * f) / depth, y: centerY(l) - (d.dot(b.up) * f) / depth };
}

/** Điểm ảnh → điểm trên mặt đất (chỗ gần / trên chân trời thì lấy điểm rất xa, không vô hạn) */
export function toGround(l: Lens, v: View, sx: number, sy: number) {
  const b = basis(l, v);
  const f = focal(l);
  const ray = b.dir.clone().negate().addScaledVector(b.right, (sx - l.width / 2) / f).addScaledVector(b.up, (centerY(l) - sy) / f);
  const t = b.eye.y / Math.max(0.12, -ray.y);
  return { x: b.eye.x + ray.x * t, z: b.eye.z + ray.z * t };
}

interface P3 {
  x: number;
  y: number;
  z: number;
}

/** Chỉ giữ đỉnh bao lồi của từng tầng cao: khung bao trên màn hình không đổi mà ít điểm hơn hẳn (máy yếu xoay không khựng) */
export function outline(pts: P3[]): P3[] {
  const cross = (o: P3, a: P3, b: P3) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const half = (list: P3[]) => {
    const h: P3[] = [];
    for (const p of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    return h;
  };
  return [...new Set(pts.map((p) => p.y))].flatMap((y) => {
    const list = pts.filter((p) => p.y === y).sort((a, b) => a.x - b.x || a.z - b.z);
    return [...new Set([...half(list), ...half(list.reverse())])];
  });
}

/** Vật gần nhất trong vùng chơi cách máy quay ít nhất chừng này (nhìn dọc bản đồ mà sát quá thì cổng, lâu đài choán hết màn hình) */
const NEAREST = 7.5;

/**
 * Khung nhìn gần nhất mà mọi điểm đều nằm gọn trong vùng trống (chừa `margin` điểm ảnh). Thừa chiều cao thì vùng chơi
 * nằm thấp xuống, nhường phía trên cho núi và trời.
 */
export function fitView(l: Lens, el: number, az: number, all: P3[], margin = 8): View {
  const pts = outline(all);
  const v: View = { x: 0, y: 0, z: 0, zoom: 1, el, az };
  const x0 = margin;
  const x1 = l.width - l.insetRight - margin;
  const y0 = l.insetTop + margin;
  const y1 = l.height - l.insetBottom - margin;
  const mean = (f: (p: { x: number; z: number }) => number) => (Math.min(...pts.map(f)) + Math.max(...pts.map(f))) / 2;
  const mid = { x: mean((p) => p.x), z: mean((p) => p.z) };
  /** Dời điểm ngắm cho khung bao nằm giữa; trả về tỉ lệ khung bao so với vùng trống */
  const settle = () => {
    let k = 0;
    // mỗi lần thử bắt đầu lại từ giữa các điểm: lần thử trước lệch xa không kéo theo lần sau
    v.x = mid.x;
    v.z = mid.z;
    for (let i = 0; i < 90; i++) {
      const b0 = basis(l, v);
      const q = pts.map((p) => toScreen(l, v, p.x, p.y, p.z, b0));
      const minX = Math.min(...q.map((p) => p.x));
      const maxX = Math.max(...q.map((p) => p.x));
      const minY = Math.min(...q.map((p) => p.y));
      const maxY = Math.max(...q.map((p) => p.y));
      const near = Math.min(...pts.map((p) => (b0.eye.x - p.x) * b0.dir.x + (b0.eye.y - p.y) * b0.dir.y + (b0.eye.z - p.z) * b0.dir.z));
      k = near > 0 ? Math.max((maxX - minX) / (x1 - x0), ((maxY - minY) * (l.crop ?? 1)) / (y1 - y0), NEAREST / near) : 99;
      if (k > 3) return k;
      const spare = Math.max(0, y1 - y0 - (maxY - minY)) * 0.38;
      const a = toGround(l, v, (minX + maxX) / 2, (minY + maxY) / 2);
      const b = toGround(l, v, (x0 + x1) / 2, (y0 + y1) / 2 + spare);
      // đi từng phần: nhìn gần thì phối cảnh mạnh, bước cả quãng sẽ vọt qua
      v.x += (a.x - b.x) * 0.6;
      v.z += (a.z - b.z) * 0.6;
      if (Math.hypot(a.x - b.x, a.z - b.z) < 0.01) break;
    }
    return k;
  };
  let lo = 4;
  let hi = 400;
  for (let i = 0; i < 24; i++) {
    v.zoom = Math.sqrt(lo * hi);
    if (settle() > 1) hi = v.zoom;
    else lo = v.zoom;
  }
  v.zoom = lo;
  settle();
  return v;
}

/** Mỗi nấc xoay bằng nút */
export const TURN_STEP = Math.PI / 4;
export const TILT = { min: 0.34, max: 1.2 };

/** Góc tương đương gần `to` nhất khi đi từ `from` (xoay theo đường ngắn) */
export const nearAngle = (from: number, to: number) => to + Math.round((from - to) / (Math.PI * 2)) * Math.PI * 2;

/**
 * Khung mặc định ở mọi góc xoay: tính đúng ở 8 hướng (khi cần tới), góc giữa thì pha hai hướng kề. Nhờ vậy xoay tay không phải
 * tính lại khung vừa màn hình ở từng khung hình.
 */
export class Homes {
  private readonly at: (View | undefined)[] = [];
  constructor(private readonly lens: Lens, private readonly el: number, private readonly base: number, private readonly pts: { x: number; y: number; z: number }[]) {}

  private side(i: number) {
    const n = ((i % 8) + 8) % 8;
    return (this.at[n] ??= fitView(this.lens, this.el, this.base + n * TURN_STEP, this.pts));
  }

  get(az: number): View {
    const k = (az - this.base) / TURN_STEP;
    const i = Math.floor(k + 1e-6);
    const t = Math.max(0, k - i);
    const a = this.side(i);
    if (t < 1e-5) return { ...a, az };
    const b = this.side(i + 1);
    const mix = (p: number, q: number) => p + (q - p) * t;
    return { x: mix(a.x, b.x), y: 0, z: mix(a.z, b.z), zoom: mix(a.zoom, b.zoom), el: this.el, az };
  }
}

/** Đặt máy quay three.js đúng theo khung nhìn */
export function placeCamera(c: THREE.PerspectiveCamera, l: Lens, v: View) {
  const b = basis(l, v);
  c.up.copy(UP);
  c.position.copy(b.eye);
  c.lookAt(v.x, v.y, v.z);
  c.fov = (l.fov * 180) / Math.PI;
  c.aspect = l.width / l.height;
  c.near = 0.5;
  c.far = 220;
  // dời tâm hình vào giữa vùng trống
  c.setViewOffset(l.width, l.height, 0, l.height / 2 - centerY(l), l.width, l.height);
  c.updateMatrixWorld();
}
