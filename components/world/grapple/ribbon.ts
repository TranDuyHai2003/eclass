"use client";
/**
 * Dải dây tơ nhện (dùng chung cho dây của mình — Grapple.tsx — và dây của người khác — RemoteRope.tsx): dải quay mặt về máy quay,
 * chùng = võng xuống + gợn sóng tắt dần, căng = thẳng; dày ở tay, mảnh dần về đầu móc. Cùng mã shader → three.js dùng chung
 * một chương trình đã biên dịch (dây người khác hiện ra không khựng). Không cấp phát mỗi khung.
 */
import * as THREE from "three";

export const SEG = 24;

const ROPE_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const ROPE_FS = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uTime;
varying vec2 vUv;
void main() {
  float a = 1.0 - abs(vUv.y * 2.0 - 1.0);
  float core = smoothstep(0.45, 1.0, a);
  float edge = smoothstep(0.0, 0.55, a);
  // ánh tơ chạy dọc sợi
  float sh = 0.8 + 0.2 * sin(vUv.x * 70.0 - uTime * 24.0);
  vec3 c = mix(uColor, vec3(1.0), core) * (0.9 + core * 1.4) * sh;
  gl_FragColor = vec4(c, clamp(edge * uAlpha, 0.0, 1.0));
}`;

/** lưới dải dây (drawRange 0 = ẩn) */
export function makeRopeMesh(name: string, color = "#9fe8ff"): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array((SEG + 1) * 2 * 3);
  const uv = new Float32Array((SEG + 1) * 2 * 2);
  const idx: number[] = [];
  for (let i = 0; i <= SEG; i++) {
    uv[i * 4] = i / SEG;
    uv[i * 4 + 1] = 0;
    uv[i * 4 + 2] = i / SEG;
    uv[i * 4 + 3] = 1;
    if (i < SEG) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const pa = new THREE.BufferAttribute(pos, 3);
  pa.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("position", pa);
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.setDrawRange(0, 0);
  const m = new THREE.ShaderMaterial({
    vertexShader: ROPE_VS,
    fragmentShader: ROPE_FS,
    uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: 1 }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.name = name;
  mesh.userData.noReal = true;
  return mesh;
}

export function disposeRopeMesh(mesh: THREE.Mesh) {
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
}

const D = new THREE.Vector3();
const PT = new THREE.Vector3();
const PREV = new THREE.Vector3();
const TAN = new THREE.Vector3();
const TOC = new THREE.Vector3();
const SIDE = new THREE.Vector3();
const PERP = new THREE.Vector3();
const UPV = new THREE.Vector3(0, 1, 0);

/** dựng dải từ `hand` tới `tip`; slack 0 = căng … 1 = chùng; warm = dải nhỏ tại tay (biên dịch shader lúc nạp) */
export function drawRibbon(mesh: THREE.Mesh, cam: THREE.Camera, t: number, hand: THREE.Vector3, tip: THREE.Vector3, slack: number, alpha: number, warm = false) {
  const g = mesh.geometry;
  const mat = mesh.material as THREE.ShaderMaterial;
  mat.uniforms.uTime.value = t;
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  D.copy(warm ? hand : tip).sub(hand);
  const len = D.length();
  if (warm) D.set(0, 0.01, 0);
  // vuông góc để gợn sóng (ngang với dây, trong mặt phẳng nằm ngang nếu được)
  PERP.crossVectors(D, UPV);
  if (PERP.lengthSq() < 1e-6) PERP.set(1, 0, 0);
  PERP.normalize();
  const sag = slack * Math.min(2.2, len * 0.08);
  const wave = slack * Math.min(0.6, 0.08 + len * 0.02);
  cam.getWorldPosition(TOC);
  for (let i = 0; i <= SEG; i++) {
    const u = i / SEG;
    const bell = 4 * u * (1 - u);
    PT.copy(D).multiplyScalar(u).add(hand);
    PT.y -= sag * bell;
    PT.addScaledVector(PERP, Math.sin(u * Math.PI * 3 - t * 26) * wave * bell);
    // tiếp tuyến ~ (điểm này − điểm trước)
    if (i === 0) TAN.copy(D);
    else TAN.subVectors(PT, PREV);
    if (TAN.lengthSq() < 1e-8) TAN.set(0, 1, 0);
    SIDE.subVectors(TOC, PT).cross(TAN);
    if (SIDE.lengthSq() < 1e-8) SIDE.set(1, 0, 0);
    // dày ở tay, mảnh dần về đầu móc
    SIDE.normalize().multiplyScalar(0.032 - 0.014 * u);
    const o = i * 6;
    arr[o] = PT.x - SIDE.x;
    arr[o + 1] = PT.y - SIDE.y;
    arr[o + 2] = PT.z - SIDE.z;
    arr[o + 3] = PT.x + SIDE.x;
    arr[o + 4] = PT.y + SIDE.y;
    arr[o + 5] = PT.z + SIDE.z;
    PREV.copy(PT);
  }
  pos.needsUpdate = true;
  g.setDrawRange(0, SEG * 6);
  mat.uniforms.uAlpha.value = alpha;
}

/** ẩn dải (không vẽ) */
export function hideRibbon(mesh: THREE.Mesh) {
  mesh.geometry.setDrawRange(0, 0);
}
