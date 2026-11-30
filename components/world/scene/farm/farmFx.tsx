"use client";
/**
 * Hiệu ứng / vật liệu của Làng Bến Mây (F0):
 *  • farmToon: MeshToonMaterial màu đỉnh + dải toon theo mùa + lay gió theo aSway / aBase (cùng gió WIND với cỏ) — một chương trình
 *    cho cả công trình / cây / cây trồng; richToon (viền sáng trời, chân sẫm) vá chồng lên;
 *  • FarmSky: trời vẽ tay (shader) — dải lam thiên đỉnh → chân trời sữa, mây tích hai tông viền sắc, dãy núi xa phối cảnh khí quyển;
 *  • FarmWater: MỘT lưới cho ao + kênh + thác + ruộng nước — nông / sâu theo bờ, sọc sáng trôi theo dòng, bọt bờ, thác sọc dọc;
 *  • Petals: cánh anh đào bay quanh máy quay (1 lệnh vẽ, điểm).
 */
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { WIND } from "../../fx/water";
import { useWorld } from "../../store";
import { CHANNEL, POND, PADDY, W1, W2, WALL_HALF, rng, terraceLevel } from "@/lib/world/farm/farmLayout";
import type { SeasonLook } from "@/lib/world/farm/farmSeasons";

const col = (h: string) => new THREE.Color(h);
const V = (c: THREE.Color) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;

/**
 * dải toon 3 bậc mềm (art bible §2): bóng lam tím → giữa → sáng, mép smoothstep rộng 0,08, "light-wrap" 0,15 (ngưỡng lùi về phía
 * tối → đường phân sáng / tối mềm, không cắt cứng). Toạ độ dải của MeshToonMaterial = dot(N, L) · 0,5 + 0,5.
 */
export function farmRamp(L: SeasonLook): THREE.DataTexture {
  const N = 64;
  const d = new Uint8Array(N * 4);
  const ss = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const wrap = 0.15 * 0.5;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const k1 = ss(0.5 - wrap - 0.04, 0.5 - wrap + 0.04, t);
    const k2 = ss(0.7 - wrap - 0.04, 0.7 - wrap + 0.04, t);
    const c = [0, 1, 2].map((j) => L.ramp[0][j] + (L.ramp[1][j] - L.ramp[0][j]) * k1 + (L.ramp[2][j] - L.ramp[1][j]) * k2);
    d.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], i * 4);
  }
  const t = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** toon + lay gió (aSway = trọng số, aBase = gốc vật: pha + chiều cao uốn) */
export function farmToon(ramp: THREE.Texture, sway = true): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color: "#ffffff", vertexColors: true, gradientMap: ramp });
  m.name = "farm-toon";
  if (!sway) return m;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = WIND.t;
    sh.uniforms.uWindDir = WIND.dir;
    sh.uniforms.uGust = WIND.gust;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aSway; attribute vec3 aBase; uniform float uT; uniform vec2 uWindDir; uniform float uGust;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
{
  float h = clamp(transformed.y - aBase.y, 0.0, 4.5);
  float ph = dot(aBase.xz, vec2(0.71, 0.53)) + uT * 1.6;
  float g = 0.55 + 0.7 * uGust;
  float a = aSway * g * (0.65 * sin(ph) + 0.3 * sin(ph * 2.3 + transformed.y * 1.7)) * 0.04 * h;
  transformed.xz += uWindDir * a;
  transformed.y -= abs(a) * 0.2;
}`,
      );
  };
  m.customProgramCacheKey = () => "farm-toon-sway-v1";
  return m;
}

export function farmGlow(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.35, 1.35), vertexColors: true, toneMapped: false });
  m.name = "glow_farm";
  return m;
}

// ───────── trời vẽ tay ─────────
export function FarmSky({ L }: { L: SeasonLook }) {
  const mat = useMemo(() => {
    const s = L.sky;
    return new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uSun: { value: new THREE.Vector3(...L.sun).normalize() } },
      vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: /* glsl */ `uniform float uT; uniform vec3 uSun; varying vec3 vD;
  float h2(vec2 p){ p = fract(p * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float n2(vec2 p){ vec2 i = floor(p), q = fract(p); q = q*q*(3.0-2.0*q);
    return mix(mix(h2(i), h2(i+vec2(1.0,0.0)), q.x), mix(h2(i+vec2(0.0,1.0)), h2(i+vec2(1.0,1.0)), q.x), q.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.03 + 3.7; a *= 0.5; } return s; }
  void main(){
    vec3 d = normalize(vD);
    float y = d.y;
    float sd = max(dot(d, uSun), 0.0);
    float az = dot(normalize(d.xz + 1e-4), normalize(uSun.xz));
    // dưới chân trời (bị địa hình che gần hết): màu chân trời, bỏ qua mây / núi
    if (y < -0.03) { gl_FragColor = vec4(${V(col(s.hor))}, 1.0); return; }
    vec3 c = mix(${V(col(s.mid))}, ${V(col(s.zen))}, smoothstep(0.08, 0.75, y));
    vec3 hor = mix(${V(col(s.hor))}, ${V(col(s.horSun))}, smoothstep(0.0, 1.0, az) * 0.8);
    c = mix(c, hor, pow(1.0 - clamp(y, 0.0, 1.0), 5.0));
    c += vec3(1.0, 0.82, 0.6) * pow(sd, 8.0) * 0.35 + vec3(1.0, 0.95, 0.85) * pow(sd, 160.0) * 1.2;
    // mây tích lớn kiểu tranh (Ghibli): 9 cụm tháp mây quanh chân trời, mỗi cụm = 6 khối tròn chồng (đáy phẳng) trong toạ độ
    // (phương vị, độ cao) → đỉnh trắng bồng, BỤNG lam tím, viền nắng vàng phía mặt trời, mép sắc; thêm vệt mây mỏng trên cao (fbm)
    float az0 = atan(d.z, d.x);
    float el = asin(clamp(y, -1.0, 1.0));
    float cd = 0.0, cyl = 0.0;
    vec2 lv = vec2(0.0);
    float sunAz = atan(uSun.z, uSun.x);
    float sx = 0.0;
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      float ca = fi * 0.698 + 0.35 * sin(fi * 3.7) + uT * 0.0015;
      float da = mod(az0 - ca + 3.14159, 6.28318) - 3.14159;
      float sc = 0.75 + 0.45 * fract(sin(fi * 12.9) * 43.7);
      float b0 = 0.07 + 0.06 * fract(sin(fi * 7.3) * 91.1);
      // ngoài phương vị của cụm: bỏ qua 6 khối (đa số điểm ảnh trời chỉ tốn 9 phép thử)
      if (abs(da) > 0.42 * sc) continue;
      for (int j = 0; j < 6; j++) {
        float fj = float(j);
        vec2 o = vec2((fract(sin(fi * 5.1 + fj * 3.3) * 77.0) - 0.5) * 0.36, 0.05 + fj * 0.028 + 0.06 * fract(sin(fi * 2.7 + fj) * 31.0)) * sc;
        float r = (0.1 - fj * 0.008) * sc;
        // đáy phẳng: cắt ngang chân cụm
        float k = (1.0 - length(vec2(da * cos(el) - o.x, el - b0 - o.y) / r)) * step(b0 + 0.012 * sc, el);
        if (k > cd) { cd = k; cyl = (el - b0) / (0.22 * sc); lv = vec2(da * cos(el) - o.x, el - b0 - o.y) / r; sx = sign(sin(sunAz - ca)); }
      }
    }
    if (cd > 0.0 && y > 0.0) {
      float cl = smoothstep(0.0, 0.04, cd);
      // bụng: phần dưới của cụm (cyl nhỏ) + lõi dày; viền: sát mép, phía mặt trời
      // mỗi khối như một quả cầu (pháp tuyến cục bộ) → sáng hai tông kiểu tranh: phía mặt trời / phía trên trắng, phía còn lại + đáy
      // lam tím (bụng mây)
      vec3 n = vec3(lv, sqrt(max(0.0, 1.0 - dot(lv, lv))));
      float lit = dot(n, normalize(vec3(-sx * 0.65, 0.75, 0.45)));
      float belly = max(1.0 - smoothstep(0.08, 0.38, lit), (1.0 - smoothstep(0.0, 0.35, cyl)) * 0.9);
      vec3 cc = mix(${V(col(s.cloud))}, ${V(col(s.cloudShade))}, clamp(belly, 0.0, 1.0) * 0.9);
      float edge = 1.0 - smoothstep(0.0, 0.16, cd);
      float sunSide = 0.35 + 0.65 * smoothstep(-0.2, 0.8, az);
      cc = mix(cc, ${V(col(s.cloudRim))}, edge * sunSide * smoothstep(0.3, 0.7, lit) * 0.85);
      c = mix(c, cc, cl);
    }
    if (y > 0.12) {
      vec2 q = d.xz / (y + 0.3) * 0.9 + vec2(uT * 0.006, 0.0);
      float w = smoothstep(0.6, 0.75, fbm(q * vec2(0.6, 2.2))) * smoothstep(0.12, 0.35, y) * 0.55;
      c = mix(c, ${V(col(s.cloud))}, w);
    }
    // dãy núi xa (hai lớp, phối cảnh khí quyển)
    float a = atan(d.z, d.x);
    float r1 = 0.05 + 0.035 * fbm(vec2(a * 3.0, 1.0)) + 0.02 * sin(a * 5.0);
    float r2 = 0.025 + 0.03 * fbm(vec2(a * 6.0 + 4.0, 2.0));
    vec3 hl = ${V(col(s.hills))};
    c = mix(c, mix(hl, hor, 0.45), step(y, r1) * smoothstep(-0.05, 0.0, y));
    // biển mây: dải mây bông dưới chân dãy núi xa (núi gần nhô lên khỏi biển mây)
    float sea = 0.022 + 0.014 * fbm(vec2(a * 9.0, uT * 0.01)) + 0.006 * sin(a * 23.0 + uT * 0.05);
    float seaLit = smoothstep(sea - 0.018, sea, y);
    c = mix(c, mix(${V(col(s.cloud))}, ${V(col(s.cloudShade))}, 0.35 - 0.3 * seaLit), step(y, sea) * 0.92);
    c = mix(c, mix(hl * 0.82, hor, 0.15), step(y, r2) * step(sea * 0.7, r2 - y + sea * 0.7) * step(0.03, r2));
    gl_FragColor = vec4(c, 1.0);
  }`,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
  }, [L]);
  const sky = useMemo(() => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), mat);
    // vẽ SAU vật đục (renderOrder 1, có kiểm tra độ sâu): shader trời đắt (mây tích 9 × 6 khối) chỉ chạy ở điểm ảnh trời
    // thật sự lộ ra — góc thứ ba nhìn xuống / quy hoạch gần như không tốn
    m.renderOrder = 1;
    m.frustumCulled = false;
    m.name = "perf:sky";
    return m;
  }, [mat]);
  useEffect(
    () => () => {
      mat.dispose();
      sky.geometry.dispose();
    },
    [mat, sky],
  );
  useFrame(({ camera }, dt) => {
    mat.uniforms.uT.value += dt;
    sky.position.copy(camera.position);
  });
  return <primitive object={sky} />;
}

// ───────── nước ─────────
/** kind: 0 ao · 1 kênh · 2 thác · 3 ruộng nước; shore 0 (bờ) → 1 (giữa); u = toạ độ dọc dòng (m) */
function buildWater(): THREE.BufferGeometry {
  const P: number[] = [];
  const K: number[] = [];
  const S: number[] = [];
  const U: number[] = [];
  const I: number[] = [];
  const vtx = (x: number, y: number, z: number, k: number, s: number, u: number) => {
    P.push(x, y, z);
    K.push(k);
    S.push(s);
    U.push(u);
    return P.length / 3 - 1;
  };
  // ao: vòng elip đồng tâm (bờ → giữa)
  const seg = 48;
  const rings = [1.04, 0.85, 0.6, 0.3];
  const ring0 = P.length / 3;
  for (let r = 0; r < rings.length; r++)
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      vtx(POND.x + Math.cos(a) * POND.rx * rings[r], POND.water, POND.z + Math.sin(a) * POND.rz * rings[r], 0, Math.min(1, (1.04 - rings[r]) * 1.6), 0);
    }
  const c = vtx(POND.x, POND.water, POND.z, 0, 1, 0);
  for (let r = 0; r < rings.length - 1; r++)
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      const a = ring0 + r * seg + i;
      const b = ring0 + r * seg + j;
      const a2 = a + seg;
      const b2 = b + seg;
      I.push(a, a2, b, b, a2, b2);
    }
  for (let i = 0; i < seg; i++) I.push(ring0 + (rings.length - 1) * seg + i, c, ring0 + (rings.length - 1) * seg + ((i + 1) % seg));
  // kênh: dải theo z (ba đoạn bậc) + thác ở hai khe tường
  const cx = CHANNEL.x;
  const hw = CHANNEL.half;
  const strip = (z0: number, z1: number, y: number, u0: number) => {
    const n = Math.max(2, Math.ceil((z1 - z0) / 1));
    const base = P.length / 3;
    for (let i = 0; i <= n; i++) {
      const z = z0 + ((z1 - z0) * i) / n;
      const u = u0 + (z - z0);
      vtx(cx - hw - 0.05, y, z, 1, 0, u);
      vtx(cx, y, z, 1, 1, u);
      vtx(cx + hw + 0.05, y, z, 1, 0, u);
    }
    for (let i = 0; i < n; i++) {
      const a = base + i * 3;
      I.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
    }
  };
  const fall = (wz: number, yTop: number, yBot: number, u0: number) => {
    const z = wz + WALL_HALF + 0.02;
    const base = P.length / 3;
    const n = 4;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      // mép trên cong ra một chút (nước tràn qua gờ)
      const zz = wz - WALL_HALF + (z - (wz - WALL_HALF)) * Math.min(1, t * 4) + 0.05 * Math.sin(Math.PI * t);
      const y = yTop + (yBot - yTop) * t;
      vtx(cx - hw, y, zz, 2, t, u0 + t * (yTop - yBot));
      vtx(cx + hw, y, zz, 2, t, u0 + t * (yTop - yBot));
    }
    for (let i = 0; i < n; i++) {
      const a = base + i * 2;
      I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  };
  const yTop = terraceLevel(W2 - 1) - CHANNEL.sink;
  const yMid = terraceLevel(W2 + 1) - CHANNEL.sink;
  const yLow = terraceLevel(W1 + 1) - CHANNEL.sink;
  strip(CHANNEL.z0, W2 - WALL_HALF, yTop, 0);
  fall(W2, yTop, yMid, W2 - CHANNEL.z0);
  strip(W2 + WALL_HALF, W1 - WALL_HALF, yMid, W2 - CHANNEL.z0 + 1);
  fall(W1, yMid, yLow, W1 - CHANNEL.z0 + 1);
  strip(W1 + WALL_HALF, CHANNEL.z1 + 1.4, yLow, W1 - CHANNEL.z0 + 2);
  // ruộng nước
  const pb = P.length / 3;
  const nx = 10;
  const nz = 6;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = PADDY.x0 + ((PADDY.x1 - PADDY.x0) * i) / nx;
      const z = PADDY.z0 + ((PADDY.z1 - PADDY.z0) * j) / nz;
      const e = Math.min(i, nx - i, j, nz - j);
      vtx(x, PADDY.water, z, 3, e === 0 ? 0 : 1, 0);
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = pb + j * (nx + 1) + i;
      I.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("aKind", new THREE.Float32BufferAttribute(K, 1));
  g.setAttribute("aShore", new THREE.Float32BufferAttribute(S, 1));
  g.setAttribute("aU", new THREE.Float32BufferAttribute(U, 1));
  g.setIndex(I);
  g.computeBoundingSphere();
  return g;
}

export function FarmWater({ L }: { L: SeasonLook }) {
  const geo = useMemo(() => buildWater(), []);
  const mat = useMemo(() => {
    const w = L.water;
    return new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uSky: { value: col(L.sky.hor) }, uSun: { value: new THREE.Vector3(...L.sun).normalize() } },
      vertexShader: /* glsl */ `attribute float aKind; attribute float aShore; attribute float aU;
        varying float vK; varying float vS; varying float vU; varying vec3 vW;
        void main(){ vK = aKind; vS = aShore; vU = aU; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `uniform float uT; uniform vec3 uSky; uniform vec3 uSun;
        varying float vK; varying float vS; varying float vU; varying vec3 vW;
        float h2(vec2 p){ p = fract(p * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float n2(vec2 p){ vec2 i = floor(p), q = fract(p); q = q*q*(3.0-2.0*q);
          return mix(mix(h2(i), h2(i+vec2(1.0,0.0)), q.x), mix(h2(i+vec2(0.0,1.0)), h2(i+vec2(1.0,1.0)), q.x), q.y); }
        void main(){
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0);
          vec3 c;
          float t = uT;
          if (vK > 2.5) {
            // ruộng nước: lam ngọc nhạt phản trời, gợn mảnh
            float n = n2(vW.xz * 2.2 + vec2(t * 0.15, 0.0)) * 0.6 + n2(vW.xz * 5.0 - t * 0.2) * 0.4;
            c = mix(${V(col(w.paddy))}, uSky, 0.35 + 0.3 * fres);
            c += smoothstep(0.72, 0.78, n) * 0.12;
            c = mix(c * 0.85, c, smoothstep(0.0, 0.6, vS));
          } else if (vK > 1.5) {
            // thác: sọc dọc chạy xuống, bọt trắng ở chân
            float s = n2(vec2(vW.x * 7.0, vU * 3.0 - t * 4.0));
            c = mix(${V(col(w.shallow))}, ${V(col(w.foam))}, smoothstep(0.45, 0.7, s) * 0.85 + smoothstep(0.7, 1.0, vS) * 0.8);
          } else {
            float deep = smoothstep(0.0, 0.9, vS);
            c = mix(${V(col(w.shallow))}, ${V(col(w.deep))}, deep);
            c = mix(c, uSky, 0.25 * fres + 0.08);
            // sọc sáng anime trôi theo dòng (kênh) / gợn tròn chậm (ao)
            float flow = vK > 0.5 ? 1.0 : 0.0;
            vec2 q = flow > 0.5 ? vec2(vW.x * 1.6, vU * 0.9 - t * 1.3) : vW.xz * 0.9 + vec2(t * 0.08, t * 0.05);
            float n = n2(q * vec2(1.0, flow > 0.5 ? 2.5 : 1.0)) * 0.65 + n2(q * 2.7 + 5.0) * 0.35;
            float band = smoothstep(0.66, 0.7, n) - smoothstep(0.76, 0.82, n);
            c += vec3(0.9, 0.97, 1.0) * band * (0.35 + 0.25 * flow);
            // lấp lánh nắng
            vec3 H = normalize(uSun + V);
            float sp = step(0.93, n2(vW.xz * 9.0 + t * 0.6)) * pow(max(H.y, 0.0), 40.0);
            c += sp * 1.2;
            // bọt bờ lượn
            float edge = 1.0 - smoothstep(0.02, 0.16 + 0.05 * sin(vW.x * 3.0 + vW.z * 2.0 + t * 1.5), vS);
            c = mix(c, ${V(col(w.foam))}, edge * 0.85);
          }
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }, [L]);
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((_, dt) => {
    mat.uniforms.uT.value += dt;
  });
  return <mesh name="perf:water" geometry={geo} material={mat} receiveShadow={false} />;
}

// ───────── cánh hoa anh đào ─────────
export function Petals({ count = 220 }: { count?: number }) {
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3);
    const s = new Float32Array(count);
    const r = rng(17);
    for (let i = 0; i < count; i++) {
      p.set([(r() - 0.5) * 30, r() * 8, (r() - 0.5) * 30], i * 3);
      s[i] = r();
    }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(s, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uPx: { value: 1 } },
      vertexShader: /* glsl */ `attribute float aSeed; uniform float uT; uniform vec3 uC; uniform float uPx; varying float vS; varying float vA;
        void main(){
          vec3 p = position;
          float t = uT * (0.35 + 0.25 * aSeed);
          p.y = mod(p.y - t * 1.2, 8.0);
          p.x += sin(t * 1.3 + aSeed * 30.0) * 1.2 + t * 0.9;
          p.z += cos(t * 1.1 + aSeed * 17.0) * 1.0 + t * 0.5;
          p.xz = mod(p.xz - uC.xz + 15.0, 30.0) - 15.0 + uC.xz;
          p.y += uC.y - 1.0;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uPx * (0.16 / -mv.z) * (0.8 + 0.4 * aSeed);
          vS = aSeed; vA = smoothstep(0.0, 1.0, p.y - uC.y + 1.0) * smoothstep(8.0, 6.5, p.y - uC.y + 1.0);
        }`,
      fragmentShader: /* glsl */ `varying float vS; varying float vA;
        void main(){
          vec2 q = gl_PointCoord - 0.5;
          float a = vS * 6.28;
          q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
          float d = length(q * vec2(1.0, 1.9));
          if (d > 0.42) discard;
          gl_FragColor = vec4(mix(vec3(1.0, 0.8, 0.88), vec3(1.0, 0.93, 0.96), vS), 0.9 * vA);
        }`,
      transparent: true,
      depthWrite: false,
    });
    return { geo: g, mat: m };
  }, [count]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useFrame(({ size, viewport }, dt) => {
    mat.uniforms.uT.value += dt;
    mat.uniforms.uC.value.copy(useWorld.getState().player);
    mat.uniforms.uPx.value = size.height * viewport.dpr;
  });
  return <points name="perf:petals" geometry={geo} material={mat} frustumCulled={false} renderOrder={6} />;
}
