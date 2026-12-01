"use client";
/**
 * Hiệu ứng / vật liệu của Làng Bến Mây:
 *  • farmToon: MeshToonMaterial màu đỉnh + dải toon theo giờ + lay gió theo aSway / aBase (cùng gió WIND với cỏ) + texture CHI TIẾT
 *    vẽ tay theo loại bề mặt (farmDetail) + BÓNG ĐỔ NGẢ LAM TÍM (art bible §6: vùng bị che nắng chuyển cool → warm theo Gooch,
 *    không còn "lục sẫm") — một chương trình cho cả công trình / cây / cây trồng;
 *  • FarmSky: trời vẽ tay (shader, uniform theo giờ) — dải lam thiên đỉnh → chân trời sữa, vệt mây ti, dãy núi xa, biển mây, sao + trăng
 *    ban đêm. Mây tích là thẻ impostor nhiều tầng có relight (farmClouds.tsx);
 *  • FarmWater: MỘT lưới cho ao + kênh + thác + ruộng nước (màu theo giờ);
 *  • Petals: cánh anh đào bay quanh máy quay (1 lệnh vẽ, điểm).
 * Mọi màu theo giờ đọc từ LOOK (farmState) mỗi khung khi LOOK.rev đổi — không dựng lại vật liệu.
 */
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { WIND } from "../../fx/water";
import { useWorld } from "../../store";
import { gfxTier } from "../../gfx";
import { CHANNEL, POND, PADDY, W1, W2, WALL_HALF, rng, terraceLevel } from "@/lib/world/farm/farmLayout";
import type { SeasonLook } from "@/lib/world/farm/farmSeasons";
import { DETAIL_AMP, DETAIL_GLSL, DETAIL_SCALE, farmDetail } from "./farmDetail";
import { LOOK } from "./farmState";
import { CANOPY_DISCARD, CANOPY_GLSL } from "@/lib/world/farm/canopyFade";

const col = (h: string) => new THREE.Color(h);

/**
 * dải toon 3 bậc mềm (art bible §2): bóng lam tím → giữa → sáng, mép smoothstep rộng 0,08, "light-wrap" 0,15. Toạ độ dải của
 * MeshToonMaterial = dot(N, L) · 0,5 + 0,5. writeRamp ghi lại tại chỗ khi giờ đổi.
 */
export function writeRamp(t: THREE.DataTexture, ramp: SeasonLook["ramp"]) {
  const N = t.image.width;
  const d = t.image.data as Uint8Array;
  const ss = (a: number, b: number, x: number) => {
    const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  const wrap = 0.15 * 0.5;
  for (let i = 0; i < N; i++) {
    const x = i / (N - 1);
    const k1 = ss(0.5 - wrap - 0.04, 0.5 - wrap + 0.04, x);
    const k2 = ss(0.7 - wrap - 0.04, 0.7 - wrap + 0.04, x);
    const c = [0, 1, 2].map((j) => ramp[0][j] + (ramp[1][j] - ramp[0][j]) * k1 + (ramp[2][j] - ramp[1][j]) * k2);
    d.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], i * 4);
  }
  t.needsUpdate = true;
}
export function farmRamp(L: SeasonLook): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(64 * 4), 64, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  writeRamp(t, L.ramp);
  return t;
}

// ───────── uniform chung (đổi theo giờ / khi texture nạp xong) ─────────
const lilacOf = (hex: string) => {
  const c = col(hex);
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return new THREE.Vector3(c.r / l, c.g / l, c.b / l);
};
export const FU = {
  /** sắc lilac đã chuẩn hoá độ sáng (nhân với độ sáng điểm ảnh trong bóng → giữ độ sáng, đổi sắc) */
  uLilac: { value: lilacOf("#7a6aa8") },
  uLilacMix: { value: 0.5 },
  /** shadow-intensity của đèn nắng (bóng sâu nhất = 1 − giá trị này) */
  uShadowI: { value: 0.62 },
  uDetA: { value: null as THREE.Texture | null },
  uDetB: { value: null as THREE.Texture | null },
  uDetC: { value: null as THREE.Texture | null },
  uDetScale: { value: DETAIL_SCALE },
  uDetAmp: { value: DETAIL_AMP },
  uDetCheap: { value: 0 },
};
function detailReady() {
  if (FU.uDetA.value) return;
  const d = farmDetail();
  FU.uDetA.value = d.a;
  FU.uDetB.value = d.b;
  FU.uDetC.value = d.c;
  FU.uDetCheap.value = gfxTier() === "low" ? 1 : 0;
}

/** dòng chunk ánh sáng r187 nhân bóng đèn hướng — tách giá trị ra fSunVis để tô lilac vùng bóng đổ */
const DIR_SHADOW =
  "directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;";
let lightsChunk: string | null | undefined;
function lilacLights(): string | null {
  if (lightsChunk !== undefined) return lightsChunk;
  const src = THREE.ShaderChunk.lights_fragment_begin;
  lightsChunk = src.includes(DIR_SHADOW)
    ? "float fSunVis = 1.0;\n" + src.replace(DIR_SHADOW, `{ float fsv = ${DIR_SHADOW.replace("directLight.color *= ", "").replace(/;$/, "")}; directLight.color *= fsv; fSunVis = min(fSunVis, fsv); }`)
    : null;
  return lightsChunk;
}
/**
 * Vá shader (MeshToon / Lambert / Standard) cho bóng đổ ngả LAM TÍM: trong vùng bị che nắng, màu ra trộn về (độ sáng × sắc lilac)
 * — cool ở bóng, warm ở nắng (Gooch), giữ độ sáng nên chi tiết trong bóng vẫn đọc được. Không có shadow map (điện thoại) → bỏ qua.
 */
export function lilacShadow(sh: THREE.WebGLProgramParametersWithUniforms) {
  const ch = lilacLights();
  if (!ch || !sh.fragmentShader.includes("#include <lights_fragment_begin>")) return;
  Object.assign(sh.uniforms, { uLilac: FU.uLilac, uLilacMix: FU.uLilacMix, uShadowI: FU.uShadowI });
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform vec3 uLilac; uniform float uLilacMix; uniform float uShadowI;")
    .replace("#include <lights_fragment_begin>", ch)
    .replace(
      "#include <opaque_fragment>",
      `{
  float fsh = clamp((1.0 - fSunVis) / max(uShadowI, 0.05), 0.0, 1.0);
  float fl = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  outgoingLight = mix(outgoingLight, mix(outgoingLight, fl * uLilac, uLilacMix), fsh);
}
#include <opaque_fragment>`,
    );
}

/**
 * Tán / thân cây chắn giữa máy quay và nhân vật mờ đi (đục lỗ Bayer — công thức + GLSL ở lib/world/farm/canopyFade.ts).
 * FarmScene (CanopyFade) ghi uniform mỗi khung.
 */
export const OCC_U = {
  uOccCam: { value: new THREE.Vector3(0, -1e4, 0) },
  uOccEye: { value: new THREE.Vector3(0, -1e4, 0) },
  /** 0 = tắt, 1 = bật hẳn (nội suy khi vào cảnh) */
  uOccK: { value: 0 },
};

/** toon + lay gió (aSway = trọng số, aBase = gốc vật) + chi tiết vẽ tay (aKind) + bóng lilac + tán cây chắn máy quay mờ đi (OCC_U) */
export function farmToon(ramp: THREE.Texture, sway = true): THREE.MeshToonMaterial {
  detailReady();
  const m = new THREE.MeshToonMaterial({ color: "#ffffff", vertexColors: true, gradientMap: ramp });
  m.name = "farm-toon";
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uT: WIND.t, uWindDir: WIND.dir, uGust: WIND.gust, uDetA: FU.uDetA, uDetB: FU.uDetB, uDetC: FU.uDetC, uDetScale: FU.uDetScale, uDetAmp: FU.uDetAmp, uDetCheap: FU.uDetCheap, ...OCC_U });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aSway; attribute vec3 aBase; attribute float aKind; uniform float uT; uniform vec2 uWindDir; uniform float uGust; varying vec3 vFW; varying vec3 vFN; varying float vKind;")
      .replace(
        "#include <begin_vertex>",
        sway
          ? `#include <begin_vertex>
{
  float h = clamp(transformed.y - aBase.y, 0.0, 4.5);
  float ph = dot(aBase.xz, vec2(0.71, 0.53)) + uT * 1.6;
  float g = 0.55 + 0.7 * uGust;
  float a = aSway * g * (0.65 * sin(ph) + 0.3 * sin(ph * 2.3 + transformed.y * 1.7)) * 0.04 * h;
  transformed.xz += uWindDir * a;
  transformed.y -= abs(a) * 0.2;
}`
          : "#include <begin_vertex>",
      )
      .replace("#include <project_vertex>", "#include <project_vertex>\nvFW = (modelMatrix * vec4(transformed, 1.0)).xyz; vFN = normalize(mat3(modelMatrix) * objectNormal); vKind = aKind;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vFW; varying vec3 vFN; varying float vKind;\n${DETAIL_GLSL}\n${CANOPY_GLSL}`)
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>\n${CANOPY_DISCARD}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  float pk = farmDetailK(vFW, vFN, vKind);
  diffuseColor.rgb *= (1.0 + pk) * mix(vec3(0.965, 0.985, 1.045), vec3(1.035, 1.0, 0.955), smoothstep(-0.25, 0.25, pk));
}`,
      );
    lilacShadow(sh);
  };
  m.customProgramCacheKey = () => `farm-toon-v4-${sway ? "s" : "n"}`;
  return m;
}

/** đèn lồng / cửa sổ: sáng hơn về đêm (LOOK.L.glow) — không nhấp nháy */
export function farmGlow(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.35, 1.35), vertexColors: true, toneMapped: false });
  m.name = "glow_farm";
  return m;
}
export function glowLevel(m: THREE.MeshBasicMaterial, glow: number) {
  const k = 1.15 + 1.35 * glow;
  m.color.setRGB(k, k * 0.97, k * 0.9);
}

// ───────── trời vẽ tay (uniform theo giờ) ─────────
const SKY_U = () => ({
  uT: { value: 0 },
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color() },
  uZen: { value: new THREE.Color() },
  uMid: { value: new THREE.Color() },
  uHor: { value: new THREE.Color() },
  uHorSun: { value: new THREE.Color() },
  uCloud: { value: new THREE.Color() },
  uCloudShade: { value: new THREE.Color() },
  uHills: { value: new THREE.Color() },
  uStars: { value: 0 },
});
export function applySky(u: ReturnType<typeof SKY_U>, L: typeof LOOK.L) {
  const s = L.sky;
  u.uSun.value.set(...L.sun).normalize();
  u.uSunCol.value.set(L.sunCol);
  u.uZen.value.set(s.zen);
  u.uMid.value.set(s.mid);
  u.uHor.value.set(s.hor);
  u.uHorSun.value.set(s.horSun);
  u.uCloud.value.set(s.cloud);
  u.uCloudShade.value.set(s.cloudShade);
  u.uHills.value.set(s.hills);
  u.uStars.value = L.stars;
}
export function FarmSky() {
  const mat = useMemo(() => {
    const u = SKY_U();
    applySky(u, LOOK.L);
    return new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: /* glsl */ `uniform float uT; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uZen; uniform vec3 uMid; uniform vec3 uHor; uniform vec3 uHorSun;
  uniform vec3 uCloud; uniform vec3 uCloudShade; uniform vec3 uHills; uniform float uStars; varying vec3 vD;
  float h2(vec2 p){ p = fract(p * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float n2(vec2 p){ vec2 i = floor(p), q = fract(p); q = q*q*(3.0-2.0*q);
    return mix(mix(h2(i), h2(i+vec2(1.0,0.0)), q.x), mix(h2(i+vec2(0.0,1.0)), h2(i+vec2(1.0,1.0)), q.x), q.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.03 + 3.7; a *= 0.5; } return s; }
  void main(){
    vec3 d = normalize(vD);
    float y = d.y;
    float sd = max(dot(d, uSun), 0.0);
    float az = dot(normalize(d.xz + 1e-4), normalize(uSun.xz + 1e-4));
    if (y < -0.03) { gl_FragColor = vec4(uHor, 1.0); return; }
    vec3 c = mix(uMid, uZen, smoothstep(0.08, 0.75, y));
    vec3 hor = mix(uHor, uHorSun, smoothstep(0.0, 1.0, az) * 0.8 * step(0.0, uSun.y + 0.1));
    c = mix(c, hor, pow(1.0 - clamp(y, 0.0, 1.0), 5.0));
    // sao (đêm / giờ lam): lưới hướng nhìn, nhấp nháy rất chậm (≪ 3 lần / giây)
    if (uStars > 0.01 && y > 0.04) {
      vec2 sp = vec2(atan(d.z, d.x) * 60.0, asin(y) * 60.0);
      vec2 cell = floor(sp);
      float r = h2(cell);
      vec2 o = vec2(h2(cell + 17.0), h2(cell + 41.0)) - 0.5;
      float st = (1.0 - smoothstep(0.0, 0.32, length(fract(sp) - 0.5 - o * 0.6))) * step(0.93, r);
      st *= 0.6 + 0.4 * sin(uT * (0.4 + r) + r * 40.0);
      c += vec3(0.85, 0.9, 1.0) * st * uStars * smoothstep(0.04, 0.3, y) * 1.4;
    }
    // mặt trời ban ngày / trăng ban đêm: đĩa nhỏ + quầng
    float disc = smoothstep(0.9993, 0.9997, sd);
    c += uSunCol * (pow(sd, 8.0) * 0.32 * (1.0 - 0.7 * uStars) + pow(sd, 160.0) * 1.1 + disc * (1.6 - 0.6 * uStars));
    // vệt mây ti mỏng trên cao (fbm kéo dài theo gió)
    if (y > 0.12) {
      vec2 q = d.xz / (y + 0.3) * 0.9 + vec2(uT * 0.006, 0.0);
      float w = smoothstep(0.6, 0.78, fbm(q * vec2(0.6, 2.2))) * smoothstep(0.12, 0.35, y) * 0.5;
      vec3 wc = mix(uCloud, uCloudShade, 0.25) + uSunCol * 0.12 * pow(sd, 4.0);
      c = mix(c, wc, w);
    }
    // dãy núi xa (hai lớp, phối cảnh khí quyển)
    float a = atan(d.z, d.x);
    float r1 = 0.05 + 0.035 * fbm(vec2(a * 3.0, 1.0)) + 0.02 * sin(a * 5.0);
    float r2 = 0.025 + 0.03 * fbm(vec2(a * 6.0 + 4.0, 2.0));
    c = mix(c, mix(uHills, hor, 0.45), step(y, r1) * smoothstep(-0.05, 0.0, y));
    // biển mây: dải mây bông dưới chân dãy núi xa
    float sea = 0.022 + 0.014 * fbm(vec2(a * 9.0, uT * 0.01)) + 0.006 * sin(a * 23.0 + uT * 0.05);
    float seaLit = smoothstep(sea - 0.018, sea, y);
    c = mix(c, mix(uCloud, uCloudShade, 0.35 - 0.3 * seaLit), step(y, sea) * 0.92);
    c = mix(c, mix(uHills * 0.82, hor, 0.15), step(y, r2) * step(sea * 0.7, r2 - y + sea * 0.7) * step(0.03, r2));
    gl_FragColor = vec4(c, 1.0);
  }`,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
  }, []);
  const sky = useMemo(() => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), mat);
    // vẽ SAU vật đục (renderOrder 1, có kiểm tra độ sâu): shader trời chỉ chạy ở điểm ảnh trời thật sự lộ ra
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
  let seen = -1;
  useFrame(({ camera }, dt) => {
    mat.uniforms.uT.value += dt;
    if (seen !== LOOK.rev) {
      seen = LOOK.rev;
      applySky(mat.uniforms as ReturnType<typeof SKY_U>, LOOK.L);
    }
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
      I.push(a, a + seg, b, b, a + seg, b + seg);
    }
  for (let i = 0; i < seg; i++) I.push(ring0 + (rings.length - 1) * seg + i, c, ring0 + (rings.length - 1) * seg + ((i + 1) % seg));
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

export function FarmWater() {
  const geo = useMemo(() => buildWater(), []);
  const mat = useMemo(() => {
    const u = { uT: { value: 0 }, uSky: { value: col("#bfe3f5") }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: col("#ffffff") }, uDeep: { value: col("#3f8fa8") }, uShallow: { value: col("#8fd6c8") }, uFoam: { value: col("#f5fcff") }, uPaddy: { value: col("#94cdc4") }, uNight: { value: 0 } };
    return new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: /* glsl */ `attribute float aKind; attribute float aShore; attribute float aU;
        varying float vK; varying float vS; varying float vU; varying vec3 vW;
        void main(){ vK = aKind; vS = aShore; vU = aU; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `uniform float uT; uniform vec3 uSky; uniform vec3 uSun; uniform vec3 uSunCol;
        uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform vec3 uPaddy; uniform float uNight;
        varying float vK; varying float vS; varying float vU; varying vec3 vW;
        float h2(vec2 p){ p = fract(p * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float n2(vec2 p){ vec2 i = floor(p), q = fract(p); q = q*q*(3.0-2.0*q);
          return mix(mix(h2(i), h2(i+vec2(1.0,0.0)), q.x), mix(h2(i+vec2(0.0,1.0)), h2(i+vec2(1.0,1.0)), q.x), q.y); }
        void main(){
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0);
          vec3 c;
          float t = uT;
          vec3 foam = mix(uFoam, uFoam * vec3(0.55, 0.62, 0.85), uNight);
          if (vK > 2.5) {
            float n = n2(vW.xz * 2.2 + vec2(t * 0.15, 0.0)) * 0.6 + n2(vW.xz * 5.0 - t * 0.2) * 0.4;
            c = mix(uPaddy, uSky, 0.35 + 0.3 * fres);
            c += smoothstep(0.72, 0.78, n) * 0.12 * (1.0 - 0.6 * uNight);
            c = mix(c * 0.85, c, smoothstep(0.0, 0.6, vS));
          } else if (vK > 1.5) {
            float s = n2(vec2(vW.x * 7.0, vU * 3.0 - t * 4.0));
            c = mix(uShallow, foam, smoothstep(0.45, 0.7, s) * 0.85 + smoothstep(0.7, 1.0, vS) * 0.8);
          } else {
            float deep = smoothstep(0.0, 0.9, vS);
            c = mix(uShallow, uDeep, deep);
            c = mix(c, uSky, 0.25 * fres + 0.08);
            float flow = vK > 0.5 ? 1.0 : 0.0;
            vec2 q = flow > 0.5 ? vec2(vW.x * 1.6, vU * 0.9 - t * 1.3) : vW.xz * 0.9 + vec2(t * 0.08, t * 0.05);
            float n = n2(q * vec2(1.0, flow > 0.5 ? 2.5 : 1.0)) * 0.65 + n2(q * 2.7 + 5.0) * 0.35;
            float band = smoothstep(0.66, 0.7, n) - smoothstep(0.76, 0.82, n);
            c += mix(vec3(0.9, 0.97, 1.0), vec3(0.45, 0.55, 0.9), uNight) * band * (0.35 + 0.25 * flow);
            vec3 H = normalize(uSun + V);
            float sp = step(0.93, n2(vW.xz * 9.0 + t * 0.6)) * pow(max(dot(H, vec3(0.0, 1.0, 0.0)), 0.0), 40.0);
            c += uSunCol * sp * 1.2;
            float edge = 1.0 - smoothstep(0.02, 0.16 + 0.05 * sin(vW.x * 3.0 + vW.z * 2.0 + t * 1.5), vS);
            c = mix(c, foam, edge * 0.85);
          }
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  let seen = -1;
  useFrame((_, dt) => {
    const u = mat.uniforms;
    u.uT.value += dt;
    if (seen !== LOOK.rev) {
      seen = LOOK.rev;
      const L = LOOK.L;
      u.uSky.value.set(L.sky.hor);
      u.uSun.value.set(...L.sun).normalize();
      u.uSunCol.value.set(L.sunCol);
      u.uDeep.value.set(L.water.deep);
      u.uShallow.value.set(L.water.shallow);
      u.uFoam.value.set(L.water.foam);
      u.uPaddy.value.set(L.water.paddy);
      u.uNight.value = L.glow;
    }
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
      uniforms: { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uPx: { value: 1 }, uDim: { value: 1 } },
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
      fragmentShader: /* glsl */ `uniform float uDim; varying float vS; varying float vA;
        void main(){
          vec2 q = gl_PointCoord - 0.5;
          float a = vS * 6.28;
          q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
          float d = length(q * vec2(1.0, 1.9));
          if (d > 0.42) discard;
          gl_FragColor = vec4(mix(vec3(1.0, 0.8, 0.88), vec3(1.0, 0.93, 0.96), vS) * uDim, 0.9 * vA);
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
    mat.uniforms.uDim.value = 1 - 0.55 * LOOK.L.glow;
  });
  return <points name="perf:petals" geometry={geo} material={mat} frustumCulled={false} renderOrder={6} />;
}
