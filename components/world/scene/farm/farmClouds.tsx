"use client";
/**
 * Mây tích impostor nhiều tầng có relight (art bible §4) — thay mây "bông tròn phẳng" vẽ trong shader trời của F0.
 *  • Atlas dữ liệu 1024² nướng MỘT lần trên GPU lúc vào cảnh (không thêm file tải): 8 dáng mây tích nguyên bản, mỗi ô 512 × 256
 *    có lề trống; R/B = pháp tuyến (x, y) của khối mây suy từ gradient mật độ, G = độ dày, A = độ phủ. Dáng = hợp các múi elip
 *    (đáy phẳng, đỉnh bồng lệch một bên, khe hở giữa cụm) + fbm gặm mép → mép lởm chởm kiểu tranh, không phải hình tròn.
 *  • ~22 thẻ quay quanh trục đứng (yaw-only billboard) ở 3 tầng: thấp gần (360–520 m, cao 70–170 m), giữa, xa (650–820 m) —
 *    vẽ sau trời, có kiểm tra độ sâu (đồi che), không ghi độ sâu; sắp xếp xa → gần mỗi giây.
 *  • Relight theo nắng của giờ hiện tại: N = pháp tuyến atlas đưa ra thế giới; thân sáng ↔ bụng lam tím theo N·L có wrap; viền
 *    nắng ở mép mỏng phía mặt trời; thẻ xa hoà màu chân trời (sương). Đêm: bụng chàm, viền trăng lạnh.
 * Lệnh vẽ: 1 (InstancedBufferGeometry).
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { rng } from "@/lib/world/farm/farmLayout";
import { fxReducedMotion } from "../../fx/fxClock";
import { LOOK } from "./farmState";

const ATLAS_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p){ p = fract(p * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float n2(vec2 p){ vec2 i = floor(p), q = fract(p); q = q*q*(3.0-2.0*q);
  return mix(mix(h2(i), h2(i+vec2(1.0,0.0)), q.x), mix(h2(i+vec2(0.0,1.0)), h2(i+vec2(1.0,1.0)), q.x), q.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.07 + 5.3; a *= 0.5; } return s; }
// mật độ mây trong ô (p.x 0…2, p.y 0…1), seed = chỉ số dáng
float dens(vec2 p, float seed, float fine) {
  float base = 0.16 + 0.04 * h1(seed * 3.1);
  float d = -1.0;
  // tầng múi dưới (rộng, thấp) + tầng trên (ít, cao, lệch) → tháp mây có vai
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float x = 0.22 + fi * 0.26 + (h1(seed * 7.0 + fi) - 0.5) * 0.12;
    float r = 0.15 + 0.11 * h1(seed * 11.0 + fi * 1.7);
    float y = base + r * 0.55 + 0.04 * h1(seed * 5.0 + fi);
    d = max(d, 1.0 - length((p - vec2(x, y)) / vec2(r * 1.25, r)));
  }
  float tall = 0.45 + 0.55 * h1(seed * 2.3);
  float cx = 0.6 + 0.8 * h1(seed * 9.1);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float x = cx + (fi - 2.0) * 0.17 + (h1(seed * 13.0 + fi) - 0.5) * 0.1;
    float r = (0.12 + 0.1 * h1(seed * 17.0 + fi)) * (0.7 + 0.5 * tall);
    float y = base + 0.22 + fi * 0.035 * tall + 0.2 * tall * (1.0 - abs(fi - 2.0) / 2.0);
    d = max(d, 1.0 - length((p - vec2(x, y)) / vec2(r * 1.1, r)));
  }
  // gặm mép bằng fbm (mép tranh vẽ, có lỗ hở nhỏ), đáy phẳng
  d += (fbm(p * 7.0 + seed * 3.7) - 0.5) * mix(0.3, 0.42, fine) + (n2(p * 22.0 + seed) - 0.5) * 0.08 * fine;
  d *= smoothstep(base - 0.01, base + 0.05, p.y);
  // mép ô: tắt hẳn (lề cho mipmap / uốn UV)
  d *= smoothstep(0.03, 0.12, p.x) * (1.0 - smoothstep(1.88, 1.97, p.x)) * (1.0 - smoothstep(0.88, 0.97, p.y));
  return d;
}
void main(){
  vec2 cell = floor(vUv * vec2(2.0, 4.0));
  float seed = cell.y * 2.0 + cell.x + 1.0;
  vec2 f = fract(vUv * vec2(2.0, 4.0));
  vec2 p = vec2(f.x * 2.0, f.y);
  // pháp tuyến từ mật độ MƯỢT (bỏ nhiễu mịn, bước sai phân rộng) → khối mây tròn trịa, không vỡ mảng
  float e = 0.03;
  float d = dens(p, seed, 1.0);
  float gx = dens(p + vec2(e, 0.0), seed, 0.0) - dens(p - vec2(e, 0.0), seed, 0.0);
  float gy = dens(p + vec2(0.0, e), seed, 0.0) - dens(p - vec2(0.0, e), seed, 0.0);
  vec3 n = normalize(vec3(-gx / e * 0.07, -gy / e * 0.07, 1.0));
  // đáy phẳng: pháp tuyến cúi xuống
  float base = 0.16 + 0.04 * h1(seed * 3.1);
  n = normalize(mix(n, vec3(0.0, -0.8, 0.6), (1.0 - smoothstep(base, base + 0.07, p.y)) * 0.8));
  float a = smoothstep(0.0, 0.1, d);
  float thick = smoothstep(0.0, 0.55, d);
  gl_FragColor = vec4(n.x * 0.5 + 0.5, thick, n.y * 0.5 + 0.5, a);
}`;

function atlasTarget(): THREE.WebGLRenderTarget {
  const rt = new THREE.WebGLRenderTarget(1024, 1024, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  rt.texture.colorSpace = THREE.NoColorSpace;
  return rt;
}
/** nướng atlas vào rt (gọi trong effect: chế độ Strict gắn → gỡ (dispose) → gắn lại thì nướng lại, không mất nội dung) */
function bakeAtlas(gl: THREE.WebGLRenderer, rt: THREE.WebGLRenderTarget) {
  const mat = new THREE.ShaderMaterial({ vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: ATLAS_FRAG, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const sc = new THREE.Scene();
  sc.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prev = gl.getRenderTarget();
  const prevAuto = gl.autoClear;
  gl.autoClear = true;
  gl.setRenderTarget(rt);
  gl.render(sc, cam);
  gl.setRenderTarget(prev);
  gl.autoClear = prevAuto;
  mat.dispose();
  quad.geometry.dispose();
}

type Card = { x: number; y: number; z: number; w: number; h: number; tile: number; flip: number; far: number };
function layout(): Card[] {
  const r = rng(4242);
  const out: Card[] = [];
  // 3 tầng: gần thấp (che một phần đồi xa — chiều sâu), giữa, xa cao
  const tiers = [
    { n: 8, d0: 360, d1: 520, y0: 22, y1: 60, w0: 140, w1: 240, far: 0 },
    { n: 8, d0: 520, d1: 680, y0: 40, y1: 100, w0: 200, w1: 340, far: 0.45 },
    { n: 7, d0: 680, d1: 820, y0: 70, y1: 150, w0: 280, w1: 440, far: 0.8 },
  ];
  for (const t of tiers)
    for (let i = 0; i < t.n; i++) {
      const a = ((i + r() * 0.7) / t.n) * Math.PI * 2 + t.far * 1.3;
      const d = t.d0 + r() * (t.d1 - t.d0);
      const w = t.w0 + r() * (t.w1 - t.w0);
      out.push({ x: Math.cos(a) * d, y: t.y0 + r() * (t.y1 - t.y0), z: Math.sin(a) * d, w, h: w * 0.5 * (0.85 + r() * 0.3), tile: Math.floor(r() * 8), flip: r() < 0.5 ? -1 : 1, far: t.far });
    }
  return out;
}

export function FarmClouds() {
  const gl = useThree((s) => s.gl);
  const atlas = useMemo(() => atlasTarget(), []);
  useEffect(() => {
    bakeAtlas(gl, atlas);
    return () => atlas.dispose();
  }, [gl, atlas]);
  const cards = useMemo(() => layout(), []);
  const reduced = useMemo(() => fxReducedMotion(), []);
  const { geo, mat } = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const n = cards.length;
    g.setAttribute("aC", new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute("aS", new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    g.instanceCount = n;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: atlas.texture },
        uT: { value: 0 },
        uSun: { value: new THREE.Vector3(0, 1, 0) },
        uSunCol: { value: new THREE.Color() },
        uBody: { value: new THREE.Color() },
        uBelly: { value: new THREE.Color() },
        uRim: { value: new THREE.Color() },
        uHor: { value: new THREE.Color() },
        uNight: { value: 0 },
      },
      vertexShader: /* glsl */ `attribute vec4 aC; attribute vec4 aS; uniform float uT;
        varying vec2 vL; varying vec2 vA; varying vec3 vR; varying vec3 vF; varying vec3 vRay; varying float vFar;
        void main(){
          vec3 c = aC.xyz;
          // trôi chậm theo gió (0,6–1,4 m/s), quấn vòng quanh làng
          float drift = uT * (1.4 - 0.8 * aS.w);
          float ang = drift / max(length(c.xz), 1.0);
          float ca = cos(ang), sa = sin(ang);
          c.xz = mat2(ca, sa, -sa, ca) * c.xz;
          vec3 toCam = cameraPosition - c; toCam.y = 0.0; toCam = normalize(toCam);
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
          vec3 up = vec3(0.0, 1.0, 0.0);
          float tile = aS.z;
          float flip = aC.w;
          vec2 l = position.xy;
          vec3 p = c + right * ((l.x - 0.5) * aS.x) + up * (l.y * aS.y);
          vL = vec2(flip > 0.0 ? l.x : 1.0 - l.x, l.y);
          vec2 cell = vec2(mod(tile, 2.0), floor(tile / 2.0));
          vA = (cell + vL) / vec2(2.0, 4.0);
          vR = right * flip; vF = toCam;
          vRay = normalize(p - cameraPosition);
          vFar = aS.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `uniform sampler2D uAtlas; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uBody; uniform vec3 uBelly; uniform vec3 uRim; uniform vec3 uHor; uniform float uNight;
        varying vec2 vL; varying vec2 vA; varying vec3 vR; varying vec3 vF; varying vec3 vRay; varying float vFar;
        void main(){
          vec4 m = texture2D(uAtlas, vA);
          if (m.a < 0.01) discard;
          vec2 nxy = m.rb * 2.0 - 1.0;
          float nz = sqrt(max(0.0, 1.0 - dot(nxy, nxy)));
          vec3 N = normalize(vR * nxy.x + vec3(0.0, 1.0, 0.0) * nxy.y + vF * nz);
          float ndl = dot(N, uSun);
          float wrap = clamp((ndl + 0.45) / 1.45, 0.0, 1.0);
          // thân sáng ↔ bụng lam tím (theo N·L + đáy cụm), lõi dày hơi tối
          float lit = wrap * (0.75 + 0.25 * smoothstep(0.0, 0.45, vL.y));
          vec3 rgb = mix(uBelly, uBody, smoothstep(0.22, 0.78, lit));
          rgb *= 1.0 - 0.08 * m.g * (1.0 - wrap);
          // viền nắng: mép mỏng hướng về mặt trời, mạnh khi nhìn ngược nắng
          float edge = (1.0 - m.g) * (1.0 - m.g);
          float facing = max(smoothstep(0.0, 0.75, ndl), 0.7 * pow(max(dot(vRay, uSun), 0.0), 6.0));
          rgb = mix(rgb, uRim, clamp(edge * facing * 1.15, 0.0, 1.0));
          // tán sắc chân trời (xa và thấp → hoà sương)
          float low = 1.0 - smoothstep(0.02, 0.25, vRay.y);
          rgb = mix(rgb, uHor, clamp(0.12 + 0.3 * vFar + 0.3 * low, 0.0, 0.7));
          gl_FragColor = vec4(rgb, m.a * (0.97 - 0.12 * vFar));
        }`,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    return { geo: g, mat: m };
  }, [atlas, cards]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __farmClouds: { geo, mat, atlas, gl } });
  }, [geo, mat, atlas, gl]);
  const order = useRef({ at: -1e9, seen: -1 });
  useFrame(({ camera, clock }, dt) => {
    if (!reduced) mat.uniforms.uT.value += dt;
    const o = order.current;
    // xa → gần (alpha blend), cập nhật mỗi giây (máy quay đi vài mét so với 400–800 m: thứ tự gần như không đổi)
    if (clock.elapsedTime - o.at > 1) {
      o.at = clock.elapsedTime;
      const cp = camera.position;
      const idx = cards.map((_, i) => i).sort((a, b) => (cards[b].x - cp.x) ** 2 + (cards[b].z - cp.z) ** 2 - ((cards[a].x - cp.x) ** 2 + (cards[a].z - cp.z) ** 2));
      const C = geo.getAttribute("aC") as THREE.InstancedBufferAttribute;
      const S = geo.getAttribute("aS") as THREE.InstancedBufferAttribute;
      idx.forEach((ci, k) => {
        const c = cards[ci];
        C.setXYZW(k, c.x, c.y, c.z, c.flip);
        S.setXYZW(k, c.w, c.h, c.tile, c.far);
      });
      C.needsUpdate = true;
      S.needsUpdate = true;
    }
    if (o.seen !== LOOK.rev) {
      o.seen = LOOK.rev;
      const L = LOOK.L;
      const u = mat.uniforms;
      u.uSun.value.set(...L.sun).normalize();
      u.uSunCol.value.set(L.sunCol);
      u.uBody.value.set(L.sky.cloud);
      u.uBelly.value.set(L.sky.cloudShade);
      u.uRim.value.set(L.sky.cloudRim);
      u.uHor.value.set(L.sky.hor);
      u.uNight.value = L.glow;
    }
  });
  return <mesh name="perf:clouds" geometry={geo} material={mat} frustumCulled={false} renderOrder={2} />;
}
