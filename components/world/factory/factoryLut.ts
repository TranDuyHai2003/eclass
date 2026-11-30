/**
 * LUT 3D chỉnh màu theo đảo (A1 · mỹ thuật Endfield; RESEARCH_RENDER_CODEX §3 #19, §4.6 "LUT theo đảo").
 *
 * Miền: ảnh HDR TUYẾN TÍNH trước tone map (SceneAtmos chạy trước ToneMapping), mã hoá log2 trong [LUT_LO, LUT_HI] stop →
 * tra 32³ (lọc ba tuyến, half-float — không dải bậc), giải mã exp2. Cách này giống LUT log của các engine (grade "scene-referred"),
 * KHÔNG phải LUT sau tone map: không cần sửa chuỗi hậu kỳ chung (WorldClient), vẫn MỘT lần đọc texture trong pass gộp sẵn của
 * SceneAtmos (0 lệnh vẽ, 0 lượt toàn màn hình mới).
 *
 * LUT nướng TOÀN BỘ chỉnh màu của đảo (thay bộ chỉnh tham số trong shader khi bật):
 *  1. chỉnh tham số y hệt shader (nâng điểm đen có màu, tách tông tối / sáng, tương phản quanh xám 18 %, vibrance) — `gradeParam`;
 *  2. chỉnh CHỌN DẢI MÀU (thứ shader tham số không làm được): mỗi đảo một bảng dải sắc — dịch sắc + nhân bão hoà, trọng số chuông
 *     theo khoảng cách sắc, giảm dần ở màu gần xám (không làm bẩn sàn / gốm kem) — `HUE_BANDS`;
 *  3. "giữ màu tín hiệu": vàng an toàn / bạc hà trạng thái giữ nguyên sắc (dải 0 dịch).
 * Thuần (không React); dựng một lần mỗi đảo, giữ trong bộ nhớ (2 × 32³ × 8 B = 512 KiB).
 */
import * as THREE from "three";
import type { IslandId, IslandLook } from "./factoryLook";

export const LUT_N = 32;
/** dải log2 mã hoá (stop): 2^−10 … 2^5 (đèn HDR tới 32 — bloom ngưỡng 1,05 vẫn đúng) */
export const LUT_LO = -10;
export const LUT_HI = 5;

type V3 = [number, number, number];
/** một dải sắc: tâm (độ), nửa rộng (độ), dịch sắc (độ), nhân bão hoà, nhân sáng */
type Band = { h: number; w: number; shift: number; sat: number; val?: number };

/**
 * Bến Bình Lưu (sáng sớm, cảng gốm kem): lục vàng của sàn sage / cỏ ngả về lục ngọc và bớt gắt (đất "sạch" kiểu xưởng),
 * nước lam ngọc sâu hơn một chút, cam / đỏ giữ (tín hiệu), da trời trong.
 * Eo Bậc Đá (chiều, basalt): lục → rêu xám, lam → thép lạnh hơn, cam nắng chiều ấm thêm ở vùng sáng.
 */
const HUE_BANDS: Record<IslandId, Band[]> = {
  binhLuu: [
    { h: 85, w: 45, shift: 9, sat: 0.86 },
    { h: 140, w: 40, shift: 6, sat: 0.92 },
    { h: 185, w: 35, shift: 4, sat: 1.08, val: 0.97 },
    { h: 215, w: 30, shift: -4, sat: 1.04 },
    { h: 35, w: 22, shift: 0, sat: 1.04 },
  ],
  eoBacDa: [
    { h: 85, w: 50, shift: -6, sat: 0.72 },
    { h: 140, w: 40, shift: 4, sat: 0.84 },
    { h: 200, w: 40, shift: 6, sat: 0.94, val: 0.97 },
    { h: 30, w: 24, shift: -3, sat: 1.1, val: 1.02 },
  ],
};

const LUM: V3 = [0.2126, 0.7152, 0.0722];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** chỉnh tham số — CÙNG công thức với SceneAtmos FRAG (giữ hai đường khớp nhau) */
export function gradeParam(c: V3, g: IslandLook["grade"]): V3 {
  let r = c.map((v, i) => Math.max(v + g.lift[i] * (1 - smooth(0, 0.12, v)), 0)) as V3;
  let l = dot(r, LUM);
  const k = smooth(0.03, 0.6, l);
  r = r.map((v, i) => v * (g.shadow[i] + (g.high[i] - g.shadow[i]) * k)) as V3;
  r = r.map((v) => 0.18 * Math.pow(Math.max(v, 1e-5) / 0.18, 1 + g.contrast)) as V3;
  l = dot(r, LUM);
  const mx = Math.max(...r);
  const mn = Math.min(...r);
  const sat = (mx - mn) / Math.max(mx, 1e-4);
  const s = 1 + g.vibrance * (1 - sat);
  return r.map((v) => Math.max(l + (v - l) * s, 0)) as V3;
}

function rgb2hsv([r, g, b]: V3): V3 {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d > 1e-9) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, mx > 0 ? d / mx : 0, mx];
}
function hsv2rgb([h, s, v]: V3): V3 {
  const c = v * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b]: V3 = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = v - c;
  return [r + m, g + m, b + m];
}

/** chỉnh chọn dải màu (độ bão hoà thấp → ít tác dụng: sàn xám / gốm kem không bị nhuộm) */
export function gradeBands(c: V3, bands: Band[]): V3 {
  const [h, s, v] = rgb2hsv(c);
  if (s < 1e-4 || v <= 0) return c;
  let shift = 0;
  let sat = 1;
  let val = 1;
  for (const b of bands) {
    let dh = Math.abs(h - b.h);
    if (dh > 180) dh = 360 - dh;
    const w = Math.max(0, 1 - (dh / b.w) ** 2);
    if (w <= 0) continue;
    shift += b.shift * w;
    sat *= 1 + (b.sat - 1) * w;
    val *= 1 + ((b.val ?? 1) - 1) * w;
  }
  // màu gần xám: tác dụng giảm dần (s < 0,08 → gần 0)
  const k = smooth(0.02, 0.2, s);
  return hsv2rgb([h + shift * k, Math.min(1, s * (1 + (sat - 1) * k)), v * (1 + (val - 1) * k)]);
}

/** biến đổi màu đầy đủ của đảo (miền tuyến tính HDR) — test + dựng LUT dùng chung */
export function islandGrade(c: V3, L: IslandLook, id: IslandId): V3 {
  return gradeBands(gradeParam(c, L.grade), HUE_BANDS[id]);
}

const enc = (v: number) => (Math.log2(Math.max(v, 2 ** LUT_LO)) - LUT_LO) / (LUT_HI - LUT_LO);
const dec = (t: number) => 2 ** (LUT_LO + t * (LUT_HI - LUT_LO));

/** dữ liệu LUT (RGBA, log-mã hoá đầu ra) — thuần, để test */
export function lutData(L: IslandLook, id: IslandId, n = LUT_N): Float32Array {
  const out = new Float32Array(n * n * n * 4);
  for (let b = 0; b < n; b++)
    for (let g = 0; g < n; g++)
      for (let r = 0; r < n; r++) {
        const c = islandGrade([dec(r / (n - 1)), dec(g / (n - 1)), dec(b / (n - 1))], L, id);
        const o = ((b * n + g) * n + r) * 4;
        out[o] = enc(c[0]);
        out[o + 1] = enc(c[1]);
        out[o + 2] = enc(c[2]);
        out[o + 3] = 1;
      }
  return out;
}

/** khoá = đảo + bộ chỉnh tham số (A1b đổi grade → nướng lại; bảng A1 vẫn giữ cho móc so sánh) */
const cache = new Map<string, THREE.Data3DTexture>();
/** texture LUT của đảo (half-float, lọc tuyến tính — WebGL2 lọc được half-float không cần extension) */
export function islandLut(id: IslandId, L: IslandLook): THREE.Data3DTexture {
  const key = `${id}:${JSON.stringify(L.grade)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const f = lutData(L, id);
  const h = new Uint16Array(f.length);
  for (let i = 0; i < f.length; i++) h[i] = THREE.DataUtils.toHalfFloat(f[i]);
  const t = new THREE.Data3DTexture(h, LUT_N, LUT_N, LUT_N);
  t.format = THREE.RGBAFormat;
  t.type = THREE.HalfFloatType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  cache.set(key, t);
  return t;
}
