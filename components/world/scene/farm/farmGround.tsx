"use client";
/**
 * Đất + cỏ của Làng Bến Mây (F0.1 — art bible §5):
 *  • một hàm `farmMeadow(xz)` dùng CHUNG cho địa hình và lá cỏ → cỏ mọc ra từ đất, không lệch màu: mảng lớn 10–30 m (bảng màu mùa),
 *    mảng đồng cỏ 2–8 m ngả Ô LIU (dốc khô) / LỤC LAM (gần nước, theo khoảng cách tới ao / kênh / ruộng nước), vệt cọ 0,3–2 m;
 *  • LỐI ĐẤT mép mềm bằng MẶT NẠ (DataTexture 0,1 m / điểm ảnh, nướng từ pathK) + ngưỡng nhiễu → mép lượn kiểu cọ vẽ, có búi cỏ lấn
 *    vào lối, giữa lối sáng mòn + vệt bánh xe — thay màu đỉnh nội suy theo lưới 0,5 m (mép răng cưa của F0);
 *  • đất ruộng bỏ hoang (lòng ruộng rào) + texture chi tiết đất vẽ tay;
 *  • FarmGrass: lá cỏ riêng của làng (chép từ fx/FieldGrass, thêm NHẬN BÓNG — bóng trên cỏ ngả lam tím, không còn lục sẫm — và
 *    nắng / trời đổi theo giờ qua uniform, không dựng lại vật liệu).
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useWorld } from "../../store";
import { useGfx } from "../../gfx";
import { WIND, tickWind } from "../../fx/water";
import { FIELD_STRIDE, seedField } from "../../fx/FieldGrass";
import { BOUNDS, CHANNEL, FIELD, PADDY, POND, TERRAIN, W1, W2, WALL_HALF, farmBlocked, farmGround, matK, pathK, smooth, surfaceAt, waterAt } from "@/lib/world/farm/farmLayout";
import type { SeasonLook } from "@/lib/world/farm/farmSeasons";
import { DETAIL_GLSL } from "./farmDetail";
import { FU, lilacShadow } from "./farmFx";
import { LOOK } from "./farmState";

const V = (hex: string) => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

const NOISE = /* glsl */ `
float tH(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float tN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tH(i), tH(i + vec2(1.0, 0.0)), f.x), mix(tH(i + vec2(0.0, 1.0)), tH(i + vec2(1.0, 1.0)), f.x), f.y); }
float tF(vec2 p){ return tN(p) * 0.55 + tN(p * 2.13 + 7.3) * 0.3 + tN(p * 4.7 - 3.1) * 0.15; }
`;

/** ẩm 0…1 theo khoảng cách tới nước (ao, kênh, ruộng nước) — mặt cỏ gần nước ngả lục lam */
const WET_GLSL = /* glsl */ `
float farmWet(vec2 xz){
  float pe = length((xz - vec2(${POND.x.toFixed(2)}, ${POND.z.toFixed(2)})) / vec2(${POND.rx.toFixed(2)}, ${POND.rz.toFixed(2)}));
  float dp = max(0.0, pe - 1.0) * ${POND.rx.toFixed(2)};
  float dc = abs(xz.x - (${CHANNEL.x.toFixed(2)})) + max(0.0, xz.y - ${(CHANNEL.z1 + 1).toFixed(2)}) + max(0.0, ${CHANNEL.z0.toFixed(2)} - xz.y);
  vec2 q = max(vec2(${PADDY.x0.toFixed(2)}, ${PADDY.z0.toFixed(2)}) - xz, xz - vec2(${PADDY.x1.toFixed(2)}, ${PADDY.z1.toFixed(2)}));
  float dpad = length(max(q, 0.0));
  float d = min(dp, min(dc, dpad));
  return 1.0 - smoothstep(1.0, 9.0, d + (tN(xz * 0.3) - 0.5) * 3.0);
}`;

/** GLSL: màu cỏ vẽ tay theo toạ độ — bảng mùa (mảng lớn) + ô liu / lục lam (mảng vừa) + vệt cọ (mảng nhỏ) */
export function meadowGLSL(P: SeasonLook["terrain"]) {
  return `${NOISE}${WET_GLSL}
vec3 farmMeadow(vec2 xz){
  float big = tF(xz * 0.04 + 5.0);
  float n = tF(xz / 6.5 + 11.0);
  float fine = tN(xz * 1.7);
  vec3 g = mix(${V(P.gDeep)}, ${V(P.gMid)}, smoothstep(0.12, 0.5, big));
  g = mix(g, ${V(P.gSun)}, smoothstep(0.52, 0.95, big) * 0.6);
  // mảng đồng cỏ 2–8 m: ô liu ở chỗ khô, lục lam gần nước (§5)
  float wet = farmWet(xz);
  vec3 patchCol = mix(${V("#8fa34a")}, ${V("#5fa88a")}, smoothstep(0.25, 0.75, wet + (n - 0.5) * 0.5));
  float pm = smoothstep(0.42, 0.72, n) * 0.5 + wet * 0.22;
  g = mix(g, patchCol * (0.92 + 0.16 * big), clamp(pm, 0.0, 0.62));
  g = mix(g, ${V(P.gDry)}, smoothstep(0.6, 0.95, tN(xz * 0.21 + 3.0)) * 0.18 * (1.0 - wet));
  // vệt cọ dị hướng (0,3–2 m)
  float stroke = tN(vec2(xz.x * 0.75 + xz.y * 0.45, xz.y * 3.2 - xz.x * 0.5));
  return g * (0.92 + 0.1 * (stroke - 0.5) + 0.08 * (fine - 0.5) + 0.06 * n);
}`;
}

// ───────── mặt nạ lối đất (0,1 m / điểm ảnh) ─────────
export const PATH_RECT = { x0: -31, z0: -26, x1: 31, z1: 24, res: 10 };
let pathTex: THREE.DataTexture | null = null;
export function pathMask(): THREE.DataTexture {
  if (pathTex) return pathTex;
  const R = PATH_RECT;
  const w = Math.round((R.x1 - R.x0) * R.res);
  const h = Math.round((R.z1 - R.z0) * R.res);
  const d = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = R.x0 + (i + 0.5) / R.res;
      const z = R.z0 + (j + 0.5) / R.res;
      const pk = Math.max(pathK(x, z), matK(x, z), 1 - smooth(0.85, 1.05, ((x - 11.5) / 5.2) ** 2 + ((z - 8.8) / 3.4) ** 2));
      d[j * w + i] = Math.round(pk * 255);
    }
  const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  pathTex = t;
  return t;
}

// ───────── địa hình ─────────
const TERRAIN_GREEN = new THREE.Color("#7fbf5a");
export function buildTerrain(step: number, L: SeasonLook): THREE.BufferGeometry {
  const G = L.ground;
  const cs: Record<string, THREE.Color> = { grass: TERRAIN_GREEN, path: TERRAIN_GREEN, plaza: TERRAIN_GREEN, field: new THREE.Color(G.path), mud: new THREE.Color(G.mud), bed: new THREE.Color(G.bed) };
  const xs: number[] = [];
  for (let x = TERRAIN.x0; x <= TERRAIN.x1 + 1e-6; x += x > BOUNDS.x0 - 2 && x < BOUNDS.x1 + 2 ? step : step * 2) xs.push(+x.toFixed(3));
  const zset = new Set<number>();
  for (let z = TERRAIN.z0; z <= TERRAIN.z1 + 1e-6; z += z > BOUNDS.z0 - 2 && z < BOUNDS.z1 + 2 ? step : step * 2) zset.add(+z.toFixed(3));
  for (const w of [W1, W2]) for (const dd of [-WALL_HALF, WALL_HALF]) zset.add(+(w + dd).toFixed(3));
  const zs = [...zset].sort((a, b) => a - b);
  const nx = xs.length;
  const nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const c = new THREE.Color();
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = xs[i];
      const z = zs[j];
      const o = (j * nx + i) * 3;
      pos[o] = x;
      pos[o + 1] = farmGround(x, z);
      pos[o + 2] = z;
      const sf = surfaceAt(x, z);
      c.copy(sf === "bed" || sf === "mud" || sf === "field" ? cs[sf] : cs.grass);
      // chân tường đá / mép nước sẫm nhẹ (AO giả trong màu đỉnh)
      const nearWall = Math.min(Math.abs(z - W1 - WALL_HALF), Math.abs(z - W2 - WALL_HALF));
      if (nearWall < 0.8 && z > W2) c.multiplyScalar(0.82 + 0.18 * (nearWall / 0.8));
      if (waterAt(x, z) !== null) c.multiplyScalar(0.8);
      col.set([c.r, c.g, c.b], o);
    }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** vật liệu địa hình: cỏ (farmMeadow) · đá (vách dốc) · lối đất (mặt nạ) · bùn / lòng ao / ruộng (màu đỉnh) + bóng lilac */
export function terrainMaterial(L: SeasonLook, ramp: THREE.Texture): THREE.MeshToonMaterial {
  const P = L.terrain;
  const G = L.ground;
  const m = new THREE.MeshToonMaterial({ color: "#ffffff", vertexColors: true, gradientMap: ramp });
  const R = PATH_RECT;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uPath: { value: pathMask() }, uDetA: FU.uDetA, uDetB: FU.uDetB, uDetC: FU.uDetC, uDetScale: FU.uDetScale, uDetAmp: FU.uDetAmp, uDetCheap: FU.uDetCheap });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTW; varying vec3 vTN;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vTN = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vTW; varying vec3 vTN; uniform sampler2D uPath;\n${meadowGLSL(P)}\n${DETAIL_GLSL}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec3 vc = diffuseColor.rgb;
  float vcL = dot(vc, vec3(0.3, 0.59, 0.11));
  float greenV = smoothstep(0.02, 0.09, vc.g - max(vc.r, vc.b));
  float up = smoothstep(0.45, 0.75, vTN.y);
  vec2 xz = vTW.xz;
  float ao = clamp(vcL / 0.36, 0.72, 1.08);
  // cỏ
  vec3 g = farmMeadow(xz) * ao;
  // đá vách dốc
  float warp = tF(xz * 0.18) * 3.0;
  float strata = 0.5 + 0.5 * sin(vTW.y * 4.2 + warp * 2.2);
  vec3 r = mix(${V(P.rCool)}, ${V(P.rWarm)}, smoothstep(0.3, 0.75, tF(xz * 0.07 + vTW.y * 0.05)));
  r *= (0.82 + 0.26 * smoothstep(0.2, 0.9, strata));
  r = mix(r, mix(${V(P.rTop)}, ${V(P.gDry)}, 0.5), smoothstep(0.65, 0.9, vTN.y) * 0.7) * ao;
  vec3 grassSide = mix(r, g, up);
  // lối đất: mặt nạ + ngưỡng nhiễu (mép lượn, búi cỏ lấn vào), giữa lối sáng mòn, vệt bánh xe / sỏi
  vec2 puv = (xz - vec2(${R.x0.toFixed(1)}, ${R.z0.toFixed(1)})) / vec2(${(R.x1 - R.x0).toFixed(1)}, ${(R.z1 - R.z0).toFixed(1)});
  float pm = texture2D(uPath, puv).r;
  float en = tN(xz * 2.3) * 0.65 + tN(xz * 6.1) * 0.35;
  float edge = smoothstep(0.38 + 0.3 * (en - 0.5), 0.52 + 0.3 * (en - 0.5), pm);
  float wear = smoothstep(0.75, 1.0, pm);
  vec3 dirt = mix(${V(G.path)} * 0.86, ${V(G.plaza)}, wear * 0.6);
  dirt *= 0.9 + 0.14 * tN(xz * 0.9) + 0.08 * (tN(xz * 9.0) - 0.5);
  float peb = smoothstep(0.82, 0.9, tN(xz * 13.0 + 4.0)) * edge;
  dirt = mix(dirt, ${V(P.rTop)}, peb * 0.6);
  // vành cỏ thưa sẫm ngay mép lối (cỏ bị giẫm)
  float rim = smoothstep(0.18, 0.4, pm) * (1.0 - edge);
  vec3 grass2 = mix(grassSide, grassSide * vec3(0.92, 0.9, 0.82) + ${V(G.path)} * 0.06, rim * up);
  vec3 col = mix(grass2, dirt * ao, edge * up);
  diffuseColor.rgb = mix(vc, col, greenV);
  // đất ruộng / bùn (màu đỉnh không lục) — chi tiết đất vẽ tay
  diffuseColor.rgb *= 1.0 + (1.0 - greenV) * farmDetailK(vTW, vTN, 5.0) * 0.8;
}`,
      );
    lilacShadow(sh);
  };
  m.customProgramCacheKey = () => `farm-terrain-v2-${Object.values(P).join("")}${G.path}`;
  m.userData.noRich = true;
  return m;
}

// ───────── đất ruộng bỏ hoang (lòng ruộng rào) ─────────
export function FieldSoil({ ramp }: { ramp: THREE.Texture }) {
  const { geo, mat } = useMemo(() => {
    const f = FIELD;
    const g = new THREE.PlaneGeometry(f.x1 - f.x0 - 0.5, f.z1 - f.z0 - 0.5, 1, 1).rotateX(-Math.PI / 2);
    g.translate((f.x0 + f.x1) / 2, farmGround((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2) + 0.012, (f.z0 + f.z1) / 2);
    // tấm đất ruộng nằm 12 mm trên địa hình (lưới 0,5 m): ở xa độ sâu không đủ phân giải → đẩy về phía máy quay (chống z-fighting)
    const m = new THREE.MeshToonMaterial({ color: "#ffffff", gradientMap: ramp, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uDetA: FU.uDetA, uDetB: FU.uDetB, uDetC: FU.uDetC, uDetScale: FU.uDetScale, uDetAmp: FU.uDetAmp, uDetCheap: FU.uDetCheap });
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSW;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvSW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vSW;\n${NOISE}\n${DETAIL_GLSL}`).replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // đất bỏ hoang: nâu nhạt khô, vệt rãnh cũ mờ, lấm tấm cỏ dại non
        float fur = 0.5 + 0.5 * sin(vSW.z * 6.2832 * 2.0 + tN(vSW.xz * 0.7) * 1.5);
        vec3 soil = mix(vec3(0.36, 0.22, 0.13), vec3(0.47, 0.31, 0.18), smoothstep(0.25, 0.75, fur) * 0.6 + 0.4 * tN(vSW.xz * 0.5));
        float weed = smoothstep(0.78, 0.86, tN(vSW.xz * 3.1)) * smoothstep(0.5, 0.8, tN(vSW.xz * 0.6 + 2.0));
        soil = mix(soil, vec3(0.26, 0.42, 0.16), weed * 0.7);
        diffuseColor.rgb = soil * (1.0 + farmDetailK(vSW, vec3(0.0, 1.0, 0.0), 5.0));`,
      );
      lilacShadow(sh);
    };
    m.customProgramCacheKey = () => "farm-fieldsoil-v2";
    m.userData.noRich = true;
    return { geo: g, mat: m };
  }, [ramp]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  return <mesh name="perf:soil" geometry={geo} material={mat} receiveShadow />;
}

// ───────── cỏ (một lệnh vẽ, cùng hàm màu với đất, NHẬN BÓNG lilac) ─────────
const VS = /* glsl */ `attribute float aY; attribute float aX; attribute vec4 aOff; attribute vec4 aB;
  uniform float uT; uniform vec3 uP; uniform vec2 uWindDir; uniform float uGust; uniform vec2 uFade;
  varying float vY; varying vec3 vLeaf; varying vec2 vCol; varying float vShade; varying float vFade;
  #include <common>
  #include <fog_pars_vertex>
  #include <shadowmap_pars_vertex>
  void main(){
    float t = aY, q = 1.0 - t, s = aX;
    float h = aB.x;
    vec3 base = aOff.xyz;
    vCol = base.xz;
    vec2 lean = vec2(cos(aOff.w), sin(aOff.w));
    vec3 side = vec3(-lean.y, 0.0, lean.x);
    float fade = smoothstep(uFade.x, uFade.y, length(base.xz - cameraPosition.xz));
    float x = dot(base.xz, uWindDir);
    // sóng gió lan theo hướng gió (art bible §5): bước sóng ≈ 8 m, đợt nhỏ chồng lên
    float gust = 0.07 + 0.05 * uGust + 0.06 * sin(0.78 * x - 1.7 * uT) + 0.022 * sin(2.85 * x - 2.6 * uT + aB.w * 30.0);
    vec2 wind = uWindDir * gust * (1.0 - 0.7 * fade);
    vec2 away = base.xz - uP.xz; float d = length(away);
    float press = (1.0 - smoothstep(0.15, 1.0, d)) * step(abs(uP.y - base.y), 1.2);
    vec2 bend = wind + 0.75 * press * away / max(d, 0.15);
    vec2 mid = 0.35 * bend + lean * (0.25 * aB.z);
    vec2 tip = bend + lean * aB.z;
    vec3 p1 = h * vec3(0.0, 0.31, 0.0);
    vec3 p2 = h * vec3(mid.x, 0.72 - 0.2 * press, mid.y);
    vec3 p3 = h * vec3(tip.x, 1.0 - 0.45 * press - 0.25 * dot(tip, tip), tip.y);
    vec3 center = 3.0 * q * q * t * p1 + 3.0 * q * t * t * p2 + t * t * t * p3;
    vec3 tangent = q * q * p1 + 2.0 * q * t * (p2 - p1) + t * t * (p3 - p2);
    float shrink = 1.0 - fade;
    vec3 w = base + (center + side * (0.5 * aB.y * s * q * (1.0 + t))) * shrink;
    vLeaf = normalize(cross(side, normalize(tangent + vec3(0.0, 1e-4, 0.0))) + 0.35 * s * side);
    vY = t; vShade = aB.w; vFade = fade;
    vec4 mvPosition = viewMatrix * vec4(w, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    // bóng lấy ở GỐC lá (cả lá một giá trị: không nhiễu răng cưa)
    vec4 worldPosition = vec4(base + vec3(0.0, 0.06, 0.0), 1.0);
    #include <shadowmap_vertex>
    #include <fog_vertex>
  }`;

function grassFrag(P: SeasonLook["terrain"]) {
  return /* glsl */ `uniform vec3 uSun; uniform vec3 uAmb; uniform vec3 uSunCol; uniform vec3 uLilac; uniform float uLilacMix;
  varying float vY; varying vec3 vLeaf; varying vec2 vCol; varying float vShade; varying float vFade;
  #include <common>
  #include <packing>
  #include <fog_pars_fragment>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  ${meadowGLSL(P)}
  void main(){
    vec3 up = vec3(0.0, 1.0, 0.0);
    vec3 leaf = normalize(vLeaf) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 n = normalize(mix(leaf, up, 0.82));
    float top = smoothstep(0.05, 1.0, vY);
    vec3 g = farmMeadow(vCol);
    vec3 albedo = g * mix(vec3(0.8), vec3(1.2, 1.16, 0.88), top) * (1.0 + vShade * (0.25 + 0.4 * top));
    float vis = 1.0;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow dls = directionalLightShadows[ 0 ];
      vis = getShadow( directionalShadowMap[ 0 ], dls.shadowMapSize, dls.shadowIntensity, dls.shadowBias, dls.shadowRadius, vDirectionalShadowCoord[ 0 ] );
    #endif
    float diffuse = smoothstep(-0.15, 0.85, dot(n, uSun));
    float trans = 0.22 * top * max(-dot(leaf, uSun), 0.0);
    vec3 lit = albedo * (uAmb + uSunCol * (diffuse + trans) * vis);
    vec3 ground = g * (uAmb + uSunCol * smoothstep(-0.15, 0.85, uSun.y) * vis);
    vec3 c = mix(lit, ground, vFade);
    // bóng đổ: cool lilac, giữ độ sáng (§6)
    float sh = clamp((1.0 - vis) / 0.62, 0.0, 1.0);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, mix(c, l * uLilac, uLilacMix), sh);
    gl_FragColor = vec4(c, 1.0);
    #include <fog_fragment>
  }`;
}

const grassCache = new Map<string, Float32Array>();
export function FarmGrass({ L }: { L: SeasonLook }) {
  const vfx = useGfx((s) => s.vfx);
  const blades = useMemo(() => {
    let b = grassCache.get("b");
    if (!b)
      grassCache.set(
        "b",
        (b = seedField({
          count: 32000,
          x0: BOUNDS.x0 - 4,
          x1: BOUNDS.x1 + 4,
          z0: BOUNDS.z0 - 3,
          z1: BOUNDS.z1 + 4,
          seed: 23,
          height: 1.25,
          ground: (x, z) => {
            if (surfaceAt(x, z) !== "grass" || waterAt(x, z) !== null) return null;
            // lối đất: chỉ còn búi lưa thưa sát mép
            if (pathK(x, z) > 0.42 || matK(x, z) > 0.3) return null;
            for (const w of [W1, W2]) if (Math.abs(z - w) < WALL_HALF + 0.05) return null;
            if (farmBlocked(x, z) && x > BOUNDS.x0 && x < BOUNDS.x1 && z > BOUNDS.z0 && z < BOUNDS.z1) return null;
            return farmGround(x, z);
          },
        })),
      );
    return b;
  }, []);
  const geo = useMemo(() => {
    const X: number[] = [];
    const Y: number[] = [];
    for (let i = 0; i < 4; i++) X.push(-1, 1), Y.push(i / 4, i / 4);
    X.push(0);
    Y.push(1);
    const idx: number[] = [];
    for (let i = 0; i < 3; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    idx.push(6, 7, 8);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(X.length * 3), 3));
    g.setAttribute("aY", new THREE.Float32BufferAttribute(Y, 1));
    g.setAttribute("aX", new THREE.Float32BufferAttribute(X, 1));
    g.setIndex(idx);
    const all = blades.length / FIELD_STRIDE;
    const keep = Math.max(1, Math.round(all * [0.35, 0.65, 1][vfx]));
    const step = all / keep;
    const off = new Float32Array(keep * 4);
    const bl = new Float32Array(keep * 4);
    for (let k = 0; k < keep; k++) {
      const i = Math.floor(k * step) * FIELD_STRIDE;
      off.set(blades.subarray(i, i + 4), k * 4);
      bl.set(blades.subarray(i + 4, i + 8), k * 4);
    }
    g.setAttribute("aOff", new THREE.InstancedBufferAttribute(off, 4));
    g.setAttribute("aB", new THREE.InstancedBufferAttribute(bl, 4));
    g.instanceCount = keep;
    return g;
  }, [blades, vfx]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          ...THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog]),
          uT: WIND.t,
          uWindDir: WIND.dir,
          uGust: WIND.gust,
          uP: { value: new THREE.Vector3() },
          uFade: { value: new THREE.Vector2(20, 34) },
          uSun: { value: new THREE.Vector3(0, 1, 0) },
          uSunCol: { value: new THREE.Color() },
          uAmb: { value: new THREE.Color() },
          uLilac: FU.uLilac,
          uLilacMix: FU.uLilacMix,
        },
        vertexShader: VS,
        fragmentShader: grassFrag(L.terrain),
        side: THREE.DoubleSide,
        fog: true,
        lights: true,
        depthWrite: false,
      }),
    [L.terrain],
  );
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  const seen = useRef(-1);
  useFrame(({ clock }) => {
    tickWind(clock.elapsedTime);
    mat.uniforms.uP.value.copy(useWorld.getState().player);
    if (seen.current !== LOOK.rev) {
      seen.current = LOOK.rev;
      const Lk = LOOK.L;
      mat.uniforms.uSun.value.set(...Lk.sun).normalize();
      mat.uniforms.uSunCol.value.set(Lk.sunCol).multiplyScalar(Lk.sunI / 2.55);
      mat.uniforms.uAmb.value.set(Lk.hemiSky).multiplyScalar(0.55 * (Lk.hemiI / 1.2));
    }
  });
  return <mesh name="perf:fieldgrass" geometry={geo} material={mat} frustumCulled={false} renderOrder={5} receiveShadow />;
}
