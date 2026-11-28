"use client";
/**
 * "Bề mặt giàu" cho các map dựng bằng MeshToonMaterial (Bờ Sóng, Chợ, Quần đảo Xuyến, Hầm, Phòng học…): vá shader của vật liệu toon
 * SẴN CÓ trong một nhánh cảnh — 0 lệnh vẽ, 0 texture, vài phép tính / điểm ảnh. Chữa cảm giác "nhựa rẻ tiền" (mảng màu phẳng tuyệt đối):
 *  1. biến thiên vĩ mô theo toạ độ thế giới: mảng 12–25 m ngả ấm ↔ lạnh + vệt 4 m ±7% độ sáng (như màu vẽ tay loang, không lặp UV);
 *  2. dải chuyển theo độ cao (ground-bounce kiểu Genshin): chân vật sẫm + ngả màu "bóng" của map, lên cao sáng dần → khối đứng trên nền;
 *  3. viền sáng bầu trời (rim) ở mép hướng lên — tách hình khỏi nền như ánh trời viền tóc / mái.
 * Vá chồng lên vá sẵn có (viền của toonMaterial); bỏ qua quái (tan biến), vật liệu đánh dấu noRich, trong suốt, lưới có xương.
 * Thông số theo map (RICH_U, đổi bằng useRichSurfaces) — một chương trình shader dùng chung cho mọi vật liệu đã vá.
 */
import { useEffect, type RefObject } from "react";
import * as THREE from "three";

export type RichLook = {
  /** độ mạnh biến thiên màu (0 = tắt) */
  k: number;
  /** màu ngả ấm / lạnh của biến thiên (nhân) */
  warm: readonly [number, number, number];
  cool: readonly [number, number, number];
  /** cao độ mặt đất và chiều cao dải chuyển (m) */
  ground: number;
  gradH: number;
  /** nhân màu ở chân vật (dải chuyển) */
  base: readonly [number, number, number];
  /** màu viền sáng trời (cộng, tuyến tính) */
  rim: readonly [number, number, number];
};

export const RICH_U = {
  uRichK: { value: 0 },
  uRichWarm: { value: new THREE.Vector3(1, 1, 1) },
  uRichCool: { value: new THREE.Vector3(1, 1, 1) },
  uRichGround: { value: 0 },
  uRichGradH: { value: 2 },
  uRichBase: { value: new THREE.Vector3(1, 1, 1) },
  uRichRim: { value: new THREE.Vector3(0, 0, 0) },
};

const VERT_PARS = "#include <common>\nvarying vec3 vRichW;";
const VERT = `#include <project_vertex>
{
  vec4 rw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    rw = instanceMatrix * rw;
  #endif
  vRichW = (modelMatrix * rw).xyz;
}`;
const FRAG_PARS = `#include <common>
varying vec3 vRichW;
uniform float uRichK; uniform vec3 uRichWarm; uniform vec3 uRichCool; uniform float uRichGround; uniform float uRichGradH;
uniform vec3 uRichBase; uniform vec3 uRichRim;
float richH(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float richN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(richH(i), richH(i + vec2(1.0, 0.0)), f.x), mix(richH(i + vec2(0.0, 1.0)), richH(i + vec2(1.0, 1.0)), f.x), f.y); }`;
const FRAG_COLOR = `#include <color_fragment>
{
  vec2 q = vRichW.xz + vRichW.y * vec2(0.37, -0.29);
  float big = richN(q * 0.06 + 11.0);
  float mid = richN(q * 0.25 - 3.0);
  vec3 hue = mix(uRichCool, uRichWarm, smoothstep(0.2, 0.8, big)) * (0.93 + 0.14 * mid);
  diffuseColor.rgb *= mix(vec3(1.0), hue, uRichK);
  float hg = smoothstep(uRichGround, uRichGround + uRichGradH, vRichW.y);
  diffuseColor.rgb *= mix(uRichBase, vec3(1.0), hg);
}`;
const FRAG_RIM = `{
  vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float rimF = 1.0 - clamp(dot(normalize(-vViewPosition), normal), 0.0, 1.0);
  float upw = clamp(dot(normal, upV) * 0.6 + 0.4, 0.0, 1.0);
  gl_FragColor.rgb += uRichRim * smoothstep(0.55, 0.9, rimF) * upw * (0.35 + 0.65 * diffuseColor.rgb);
}
#include <fog_fragment>`;

function patch(sh: THREE.WebGLProgramParametersWithUniforms) {
  Object.assign(sh.uniforms, RICH_U);
  sh.vertexShader = sh.vertexShader.replace("#include <common>", VERT_PARS).replace("#include <project_vertex>", VERT);
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", FRAG_PARS).replace("#include <color_fragment>", FRAG_COLOR).replace("#include <fog_fragment>", FRAG_RIM);
}

/** vá một vật liệu (một lần); trả true nếu đã / vừa vá */
export function enrichToon(m: THREE.Material): boolean {
  if (m.userData.rich) return true;
  const t = m as THREE.MeshToonMaterial;
  // bỏ qua: không phải toon, trong suốt, quái có hiệu ứng tan biến, vật liệu tự vẽ màu riêng (địa hình vẽ tay — noRich)
  if (!t.isMeshToonMaterial || t.transparent || m.userData.dissolve || m.userData.noRich) return false;
  m.userData.rich = true;
  // vá chồng lên vá sẵn có (vd. viền sáng của toonMaterial): chạy vá cũ trước, rồi vá này (chèn ở các mốc khác)
  const prev = m.onBeforeCompile;
  const own = prev === THREE.Material.prototype.onBeforeCompile;
  // khoá chương trình chốt NGAY (theo vá cũ) — gọi lại sau khi đổi onBeforeCompile sẽ trùng khoá giữa các vá cũ khác nhau
  const key = m.customProgramCacheKey() + "|rich";
  m.onBeforeCompile = own
    ? patch
    : (sh, r) => {
        prev.call(m, sh, r);
        patch(sh);
      };
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
  return true;
}

/** duyệt nhánh cảnh, vá mọi vật liệu toon đủ điều kiện (lưới có xương / nhân vật bỏ qua) */
export function enrichTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.SkinnedMesh).isSkinnedMesh || o.userData.noRich) return;
    if (Array.isArray(m.material)) m.material.forEach(enrichToon);
    else enrichToon(m.material);
  });
}

const NEUTRAL: RichLook = { k: 0, warm: [1, 1, 1], cool: [1, 1, 1], ground: 0, gradH: 1, base: [1, 1, 1], rim: [0, 0, 0] };

function setLook(l: RichLook) {
  RICH_U.uRichK.value = l.k;
  RICH_U.uRichWarm.value.set(...l.warm);
  RICH_U.uRichCool.value.set(...l.cool);
  RICH_U.uRichGround.value = l.ground;
  RICH_U.uRichGradH.value = l.gradH;
  RICH_U.uRichBase.value.set(...l.base);
  RICH_U.uRichRim.value.set(...l.rim);
}

/**
 * Gắn ở gốc cảnh: đặt thông số map + vá vật liệu toon trong nhánh; quét lại vài lần trong 6 s đầu (GLB / Suspense gắn muộn).
 * look phải là hằng số module (đổi tham chiếu = quét lại); rescan đổi (vd. sang phòng khác của Hầm) → quét lại.
 */
export function useRichSurfaces(root: RefObject<THREE.Object3D | null>, look: RichLook, rescan?: string | number) {
  useEffect(() => {
    setLook(look);
    let n = 0;
    const scan = () => root.current && enrichTree(root.current);
    scan();
    const id = window.setInterval(() => {
      scan();
      if (++n >= 6) window.clearInterval(id);
    }, 1000);
    return () => {
      window.clearInterval(id);
      // rời map: vật liệu dùng chung (vũ khí, đạo cụ GLB) về như cũ ở cảnh khác
      setLook(NEUTRAL);
    };
  }, [root, look, rescan]);
}
