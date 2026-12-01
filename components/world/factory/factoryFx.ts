"use client";
/**
 * Hiệu ứng nhẹ của nhà máy (Giai đoạn 2 — A1d, docs/ai-reviews/factory-map/PLAN.md "A1d art + animation"):
 *  • KHÓI / HƠI / BỤI: một lô InstancedBufferGeometry (quad hướng máy quay), mỗi máy đang chạy có FX_PER hạt lệch pha; vị trí, cỡ, độ mờ
 *    tính hoàn toàn trong vertex shader từ (neo, pha, loại, đồng hồ) — CPU chỉ ghi neo khi máy chạy. Một lệnh vẽ cho mọi máy.
 *    Khói lò nung / lò đốt: xám ấm, bốc chậm, nở to; hơi buồng sấy: trắng, nhanh tan; bụi khoan / tái chế: vàng đất, thấp, toả ngang.
 *    Mềm mép (đĩa nhiễu giải tích, không texture), tắt dần hai đầu đời — không có chớp sáng nào.
 *  • TIA NỐI: đốm sáng cộng (additive) chạy lần lượt dọc ống / băng vừa nối đúng (mỗi ô sáng lên rồi tắt trong 0,32 s, trễ 0,05 s / ô)
 *    — một "vệt" đi qua, không nháy cả vùng; một lệnh vẽ, chỉ khi có tia.
 *  • BẬT NHẸ khi đặt: popScale(u) — co 0,85 → vượt ~1,05 → 1 trong 0,4 s.
 * Giảm chuyển động: FactoryRender không phát khói / tia, không bật (công trình hiện ngay ở cỡ thật).
 */
import * as THREE from "three";
import { lookU } from "./factoryLook";

export const FX_KIND = { SMOKE: 0, STEAM: 1, DUST: 2 } as const;

export interface FxBatch {
  geo: THREE.InstancedBufferGeometry;
  mesh: THREE.Mesh;
  off: Float32Array;
  /** (pha / tiến độ, loại / cường độ, độ đậm, biến thể) */
  par: Float32Array | null;
  cap: number;
  n: number;
}

/** hệ số cỡ khi "bật" (u = thời gian / 0,4 s): 0,85 → vượt nhẹ → 1, liên tục, u ≥ 1 → đúng 1 */
export function popScale(u: number): number {
  if (u >= 1) return 1;
  const x = Math.max(0, u);
  return 1 - 0.15 * (1 - x) * (1 - x) + 0.1 * Math.sin(Math.PI * x) * (1 - x);
}

function batch(mat: THREE.ShaderMaterial, cap = 16): FxBatch {
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  geo.setAttribute("uv", base.getAttribute("uv"));
  const off = new Float32Array(cap * 3);
  const par = new Float32Array(cap * 4);
  geo.setAttribute("aOff", new THREE.InstancedBufferAttribute(off, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aPar", new THREE.InstancedBufferAttribute(par, 4).setUsage(THREE.DynamicDrawUsage));
  geo.instanceCount = 0;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 4;
  return { geo, mesh, off, par, cap, n: 0 };
}

const BILLBOARD = /* glsl */ `
vec4 fxBillboard(vec3 wp, vec2 corner, float size) {
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  mv.xy += corner * size;
  return projectionMatrix * mv;
}`;

/** khói / hơi / bụi — một lệnh vẽ (alpha thường, không ghi độ sâu) */
export function mkPuffBatch(): FxBatch {
  const mat = new THREE.ShaderMaterial({
    // lượt "Sống động": uNight — khói / hơi tối đi ban đêm (không thành đốm trắng phát sáng), giữ cỡ trên màn khi máy quay lùi
    uniforms: { uT: { value: 0 }, uNight: lookU.uNight },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
attribute vec3 aOff;
attribute vec4 aPar;
uniform float uT;
uniform float uNight;
varying vec2 vUv;
varying float vA;
varying vec3 vCol;
varying float vSeed;
${BILLBOARD}
void main() {
  float kind = aPar.y;
  // góc xây toàn đảo (máy quay ≥ 14 m): bông khói to dần theo khoảng cách (≤ ×1,7) + đậm hơn chút → vẫn đọc được "máy đang chạy"
  float dcam = length(cameraPosition - aOff);
  float farK = clamp(dcam / 14.0, 1.0, 1.7);
  // nhịp (vòng / s), độ bốc (m / đời), cỡ đầu → cuối, gió ngang
  float rate = kind < 0.5 ? 0.22 : kind < 1.5 ? 0.45 : 0.6;
  float rise = kind < 0.5 ? 1.5 : kind < 1.5 ? 0.9 : 0.18;
  vec2 sz = kind < 0.5 ? vec2(0.16, 0.62) : kind < 1.5 ? vec2(0.12, 0.42) : vec2(0.1, 0.34);
  float ph = fract(uT * rate + aPar.x);
  float sd = aPar.w * 6.2831 + aPar.x * 17.0;
  vec3 drift = kind < 1.5 ? vec3(0.35, 0.0, -0.18) * ph * ph : vec3(cos(sd), 0.0, sin(sd)) * 0.32 * ph;
  vec3 wp = aOff + vec3(0.0, rise * ph, 0.0) + drift + vec3(sin(sd + ph * 3.0), 0.0, cos(sd * 1.3)) * 0.04;
  float size = mix(sz.x, sz.y, sqrt(ph));
  vA = smoothstep(0.0, 0.12, ph) * (1.0 - smoothstep(0.55, 1.0, ph)) * aPar.z;
  vCol = kind < 0.5 ? vec3(0.62, 0.6, 0.58) : kind < 1.5 ? vec3(0.95, 0.97, 1.0) : vec3(0.85, 0.74, 0.52);
  vA *= kind < 0.5 ? 0.55 : kind < 1.5 ? 0.4 : 0.5;
  vA *= mix(1.0, 1.25, (farK - 1.0) / 0.7);
  // đêm: khói nhận ánh đèn ca đêm (tối + ấm), không thành đốm trắng sáng giữa nền tối
  vCol = vCol * mix(1.0, 0.36, uNight) + vec3(0.06, 0.04, 0.02) * uNight;
  vSeed = sd;
  vUv = uv;
  gl_Position = fxBillboard(wp, position.xy, size * farK);
}`,
    fragmentShader: /* glsl */ `
varying vec2 vUv;
varying float vA;
varying vec3 vCol;
varying float vSeed;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  // mép bông: bán kính dao động theo góc (giải tích, không texture)
  float a = atan(p.y, p.x);
  float edge = 0.78 + 0.12 * sin(a * 3.0 + vSeed) + 0.08 * sin(a * 5.0 - vSeed * 1.7);
  float m = 1.0 - smoothstep(edge * 0.55, edge, r);
  float shade = 0.82 + 0.18 * (1.0 - vUv.y);
  float al = m * vA;
  if (al < 0.01) discard;
  gl_FragColor = vec4(vCol * shade, al);
}`,
  });
  return batch(mat);
}

/** tia nối — đốm sáng cộng (additive, HDR nhẹ), một lệnh vẽ */
export function mkSparkBatch(): FxBatch {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 } },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
attribute vec3 aOff;
attribute vec4 aPar;
varying vec2 vUv;
varying float vA;
${BILLBOARD}
void main() {
  float u = aPar.x;
  // sáng lên nhanh, tắt mềm; ô đầu (vừa đặt) to hơn
  vA = smoothstep(0.0, 0.2, u) * (1.0 - smoothstep(0.35, 1.0, u)) * aPar.z;
  vUv = uv;
  gl_Position = fxBillboard(aOff, position.xy, (0.34 + 0.18 * (1.0 - u)) * aPar.y);
}`,
    fragmentShader: /* glsl */ `
varying vec2 vUv;
varying float vA;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float core = exp(-r * r * 9.0);
  float halo = exp(-r * r * 2.5) * 0.35;
  float al = (core + halo) * vA;
  if (al < 0.004) discard;
  gl_FragColor = vec4(vec3(0.55, 1.0, 0.92) * al * 1.6, al);
}`,
  });
  return batch(mat);
}
