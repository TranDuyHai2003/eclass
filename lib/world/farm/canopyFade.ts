/**
 * Tán cây / thân cây chắn giữa máy quay và nhân vật (chơi thử mù · đợt sửa 2, G7 phần cây).
 *
 * Mặt LÁ / THÂN (aKind 6–7 của bộ kit farm) nằm trong "ống nhìn" từ máy quay tới ngực nhân vật bị đục lỗ theo lưới Bayer 4×4
 * (screen-door, không cần vẽ trong suốt / sắp thứ tự). Mức đục tăng mượt theo khoảng cách tới trục ống (smoothstep) nên khi người
 * hoặc máy quay di chuyển, lỗ trượt theo liên tục, không bật / tắt. Chỉ phần cao ngang ngực trở lên bị đục (luống rau, bụi thấp giữ
 * nguyên); lá sát máy quay (máy quay chui vào tán) bị đục hết.
 *
 * GLSL (farmFx.farmToon) và bản JS (canopyFadeK, dùng cho test) là MỘT công thức — sửa một bên thì sửa cả hai.
 */
export const CANOPY_FADE = {
  /** bán kính ống (m) sát máy quay → quanh nhân vật */
  r0: 0.7,
  r1: 1.75,
  /** mức đục tối đa trong ống: giữ lại ~1/8 lá → vẫn thấy dáng tán (lá sát máy quay thì đục hết, xem near0) */
  max: 0.875,
  /** đục từ (ngực − below) trở lên */
  below: 0.6,
  /** ngực = chân + chest */
  chest: 1.1,
  /** lá trong bán kính này quanh máy quay bị đục HẾT (nhả dần tới near1): lá sát ống kính phủ nửa màn hình, giữ 1/8 chỉ thêm vẽ chồng */
  near0: 1.1,
  near1: 2.2,
} as const;

/** loại bề mặt bị đục (farmDetail DETAIL_KINDS: 6 bark, 7 leaf) */
export const CANOPY_KINDS = [6, 7] as const;

type V3 = { x: number; y: number; z: number };
const ss = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** 0…1: tỉ lệ điểm ảnh bị đục tại wp (0 = giữ nguyên, 1 = đục hết) — bản JS của canopyFade() trong GLSL */
export function canopyFadeK(wp: V3, cam: V3, eye: V3, on = 1): number {
  const ab = { x: eye.x - cam.x, y: eye.y - cam.y, z: eye.z - cam.z };
  const L2 = Math.max(ab.x * ab.x + ab.y * ab.y + ab.z * ab.z, 1e-4);
  const t = Math.min(1, Math.max(0, ((wp.x - cam.x) * ab.x + (wp.y - cam.y) * ab.y + (wp.z - cam.z) * ab.z) / L2));
  const d = Math.hypot(wp.x - (cam.x + ab.x * t), wp.y - (cam.y + ab.y * t), wp.z - (cam.z + ab.z * t));
  const L = Math.sqrt(L2);
  const r = CANOPY_FADE.r0 + (CANOPY_FADE.r1 - CANOPY_FADE.r0) * t;
  let k = (1 - ss(r * 0.45, r, d)) * (1 - ss(L - 1, L - 0.3, t * L)) * CANOPY_FADE.max;
  k = Math.max(k, 1 - ss(CANOPY_FADE.near0, CANOPY_FADE.near1, Math.hypot(wp.x - cam.x, wp.y - cam.y, wp.z - cam.z)));
  return k * ss(eye.y - CANOPY_FADE.below, eye.y + 0.2, wp.y) * on;
}

const f = (n: number) => n.toFixed(3);
/** uniform + hàm GLSL (chèn vào #include <common> của fragment shader) */
export const CANOPY_GLSL = /* glsl */ `
uniform vec3 uOccCam; uniform vec3 uOccEye; uniform float uOccK;
float occBayer2(vec2 a) { a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
float occBayer4(vec2 a) { return occBayer2(0.5 * a) * 0.25 + occBayer2(a); }
float canopyFade(vec3 wp) {
  vec3 ab = uOccEye - uOccCam;
  float L2 = max(dot(ab, ab), 1e-4);
  float t = clamp(dot(wp - uOccCam, ab) / L2, 0.0, 1.0);
  float d = length(wp - (uOccCam + ab * t));
  float L = sqrt(L2);
  float r = mix(${f(CANOPY_FADE.r0)}, ${f(CANOPY_FADE.r1)}, t);
  // trong ống, phía TRƯỚC nhân vật (nhả dần 0,3–1 m cuối để tán ngay trên đầu nhân vật vẫn còn)
  float k = (1.0 - smoothstep(r * 0.45, r, d)) * (1.0 - smoothstep(L - 1.0, L - 0.3, t * L)) * ${f(CANOPY_FADE.max)};
  // lá sát máy quay (máy quay chui vào tán): đục hết
  k = max(k, 1.0 - smoothstep(${f(CANOPY_FADE.near0)}, ${f(CANOPY_FADE.near1)}, distance(wp, uOccCam)));
  // chỉ phần ngang ngực trở lên
  return k * smoothstep(uOccEye.y - ${f(CANOPY_FADE.below)}, uOccEye.y + 0.2, wp.y) * uOccK;
}`;

/** dòng discard chèn sau #include <clipping_planes_fragment> (vKind: loại bề mặt; vFW: toạ độ thế giới) */
export const CANOPY_DISCARD = `  if (uOccK > 0.001 && abs(vKind - 6.5) < 1.0 && canopyFade(vFW) > occBayer4(gl_FragCoord.xy) + 0.001) discard;`;
