"use client";
/**
 * Tia nắng (god rays) RẺ cho nhà máy — A1 · mỹ thuật Endfield (RESEARCH_RENDER_CODEX §4.4 "High thử god rays", §4.6 ngân sách).
 *
 * Vì sao không dùng god rays màn hình (GodRays / tán xạ hướng tâm): máy quay xây nhìn xuống ~56°, mặt trời gần như không bao giờ ở
 * trong khung → tia hướng tâm từ một điểm ngoài màn hình không có vật che để "cắt" thành tia. Thay bằng các DẢI SÁNG THẾ GIỚI:
 * mỗi tia là một quad bảng quảng cáo quanh trục hướng nắng (luôn quay mặt về máy quay), cộng sáng rất nhẹ (≤ 8 %), mờ ở hai đầu,
 * vân bụi trôi chậm dọc tia. Đặt chủ yếu trên bờ / mặt nước quanh sân (không phủ sơ đồ), vài tia rất nhạt cắt qua sân.
 *  • MỘT lệnh vẽ (InstancedMesh, 14 bó tia), không đọc depth, không lượt toàn màn hình. Chỉ bậc chất lượng "high".
 *  • An toàn: không nhấp nháy (cường độ không đổi theo thời gian, chỉ vân trôi < 0,05 đơn vị/s); giảm chuyển động → đứng yên.
 *  • Nhìn quá gần (máy quay < 9 m) tia tắt dần để không làm mờ chi tiết đang thao tác.
 */
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useWorld } from "../store";
import { ISLANDS, lookU, type IslandId } from "./factoryLook";

const N = 14;
/** cường độ cộng sáng đỉnh của một sợi tia (HDR tuyến tính) — sợi chiếm ~1/3 bề rộng bó → cộng trung bình ≈ 0,05 */
const GAIN = 0.3;

const VS = /* glsl */ `
attribute vec4 aBeam; // xyz = điểm chân tia, w = hạt giống
attribute vec3 aSize; // dài, rộng, cường độ
uniform vec3 uSunW;
varying vec2 vUv;
varying float vSeed;
varying float vK;
varying vec2 vW;
void main() {
  vec3 ax = normalize(uSunW);
  float v = uv.y;
  float u = uv.x * 2.0 - 1.0;
  vec3 P = aBeam.xyz + ax * aSize.x * v;
  vec3 toCam = normalize(cameraPosition - P);
  vec3 side = cross(ax, toCam);
  float sl = length(side);
  side = sl > 1e-4 ? side / sl : vec3(1.0, 0.0, 0.0);
  // tia nhìn dọc trục (máy quay gần như cùng hướng nắng) → bề rộng biểu kiến sụp: giảm cường độ thay vì loé
  vK = aSize.z * smoothstep(0.08, 0.35, sl);
  vec3 W = P + side * u * aSize.y * mix(0.7, 1.0, v);
  vUv = vec2(u, v);
  vSeed = aBeam.w;
  vW = W.xz;
  gl_Position = projectionMatrix * viewMatrix * vec4(W, 1.0);
}`;

const FS = /* glsl */ `
uniform vec3 uSunCol;
uniform float uTime;
uniform float uMotion;
uniform float uK;
uniform vec2 uYard;
varying vec2 vUv;
varying float vSeed;
varying float vK;
varying vec2 vW;
float h1(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float n1(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  float u = vUv.x;
  float v = vUv.y;
  // bó tia: bao ngang mềm + 3–5 SỢI sắc dọc trục (nhiễu biến thiên nhanh theo bề ngang, rất chậm theo chiều dài → sợi dài thẳng)
  float across = pow(max(1.0 - u * u, 0.0), 1.2);
  float fib = smoothstep(0.5, 0.82, n1(vec2(u * 4.5 + vSeed * 23.0, v * 0.45 + vSeed * 7.0)));
  fib = max(fib, 0.18);
  // chân tia mờ (không "cắm" xuống đất), đỉnh tan vào trời
  float along = smoothstep(0.0, 0.28, v) * (1.0 - smoothstep(0.45, 1.0, v));
  float t = uTime * uMotion;
  // bụi trôi chậm dọc trục (biên độ thấp, không nhấp nháy)
  float dust = 0.82 + 0.18 * n1(vec2(u * 9.0 + vSeed * 5.0, v * 12.0 - t * 0.045));
  // trên sân xây: lùi còn 30 % (sơ đồ đọc trước)
  vec2 q = abs(vW) - uYard;
  float yard = mix(0.3, 1.0, smoothstep(0.0, 3.0, max(q.x, q.y)));
  float a = across * fib * along * dust * yard * vK * uK;
  gl_FragColor = vec4(uSunCol * a, 1.0);
}`;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** vị trí chân bó tia: phần lớn trên bờ / nước quanh sân, 3 bó cắt qua sân (shader lùi còn 30 % trên sân) — tất định theo cỡ bản đồ */
export function shaftPlan(W: number, H: number) {
  const r = rng(W * 977 + H * 131 + 7);
  const out: { x: number; y: number; z: number; seed: number; len: number; wid: number; k: number }[] = [];
  const hw = W / 2;
  const hh = H / 2;
  for (let i = 0; i < N; i++) {
    const yard = i < 3;
    let x: number;
    let z: number;
    if (yard) {
      x = (r() - 0.5) * W * 0.8;
      z = (r() - 0.5) * H * 0.8;
    } else {
      // dọc chu vi, cách mép lưới 1,5–7 m (bãi cát / nước)
      const side = Math.floor(r() * 4);
      const off = 1.5 + r() * 5.5;
      const t = (r() - 0.5) * 2;
      if (side === 0) [x, z] = [t * (hw + 2), -hh - off];
      else if (side === 2) [x, z] = [t * (hw + 2), hh + off];
      else if (side === 1) [x, z] = [hw + off, t * (hh + 2)];
      else [x, z] = [-hw - off, t * (hh + 2)];
    }
    const big = Math.max(W, H);
    out.push({ x, y: yard ? 0.2 : -0.3, z, seed: r(), len: Math.min(60, 14 + big * 0.35) * (0.7 + r() * 0.5), wid: (1.6 + r() * 2.6) * (yard ? 0.8 : 1), k: yard ? 0.6 : 0.8 + r() * 0.4 });
  }
  return out;
}

export function FactoryShafts({ island, W, H }: { island: IslandId; W: number; H: number }) {
  const quality = useWorld((s) => s.quality);
  const on = quality === "high";
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VS,
        fragmentShader: FS,
        uniforms: { uSunW: lookU.uSunW, uSunCol: { value: new THREE.Color() }, uTime: lookU.uTime, uMotion: lookU.uMotion, uK: { value: 0 }, uYard: { value: new THREE.Vector2(6, 4) } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [],
  );
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") (window as unknown as { __factoryShafts: unknown }).__factoryShafts = { mat, gain: 1 };
    return () => mat.dispose();
  }, [mat]);
  useEffect(() => {
    (mat.uniforms.uSunCol.value as THREE.Color).set(ISLANDS[island].sunCol);
  }, [mat, island]);
  useEffect(() => {
    (mat.uniforms.uYard.value as THREE.Vector2).set(W / 2 + 1, H / 2 + 1);
  }, [mat, W, H]);
  const mesh = useMemo(() => {
    const geo = new THREE.PlaneGeometry(1, 1, 1, 6);
    // uv.y = 0 ở chân → 1 ở đỉnh; đỉnh quad đã có uv
    const plan = shaftPlan(W, H);
    const beam = new Float32Array(N * 4);
    const size = new Float32Array(N * 3);
    plan.forEach((p, i) => {
      beam.set([p.x, p.y, p.z, p.seed], i * 4);
      size.set([p.len, p.wid, p.k], i * 3);
    });
    const g = new THREE.InstancedBufferGeometry().copy(geo as unknown as THREE.InstancedBufferGeometry);
    g.setAttribute("aBeam", new THREE.InstancedBufferAttribute(beam, 4));
    g.setAttribute("aSize", new THREE.InstancedBufferAttribute(size, 3));
    g.instanceCount = N;
    geo.dispose();
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    m.renderOrder = 5;
    return m;
  }, [W, H, mat]);
  useEffect(() => () => mesh.geometry.dispose(), [mesh]);
  useFrame(({ camera }) => {
    // máy quay rất gần → tắt dần; xa vẫn giữ (tia làm nền cho toàn cảnh)
    const d = camera.position.y;
    const dev = process.env.NODE_ENV !== "production" ? ((window as unknown as { __factoryShafts?: { gain: number } }).__factoryShafts?.gain ?? 1) : 1;
    mat.uniforms.uK.value = on ? GAIN * dev * THREE.MathUtils.smoothstep(d, 7, 18) : 0;
  });
  if (!on) return null;
  return <primitive object={mesh} />;
}
