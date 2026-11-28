"use client";
/**
 * Địa hình "vẽ tay" cho các map dựng bằng lưới màu đỉnh + MeshToonMaterial (Bờ Sóng, Quần đảo Xuyến…): vá shader, 0 texture,
 * 0 lệnh vẽ. Màu đỉnh vẫn quyết định LOẠI bề mặt; shader vẽ lại theo toạ độ (không theo UV → không lộ ô lặp):
 *  • cỏ (màu lục trội, mặt gần nằm ngang): bảng màu Genshin lục lam sẫm ↔ lục ô-liu ↔ vàng rơm nắng, loang mảng 15–40 m
 *    + vệt cọ 4 m + hạt mịn — thay "xanh chanh" phẳng; giữ độ sáng tương đối của màu đỉnh (bóng nướng, vệt chuyển cát);
 *  • đá (xám ít sắc): phân tầng trầm tích uốn theo nhiễu, vệt nước chảy dọc, gờ nằm ngang sáng ngả cỏ khô, lam tím ↔ nâu ấm;
 *  • cát (vàng ấm, sáng): gợn gió + hạt, ẩm sẫm theo màu đỉnh;
 *  • còn lại (gỗ, đá dựng, cột…): giữ màu, chỉ loang nhẹ ±5%.
 * local = true: dùng toạ độ CỦA LƯỚI (trước ma trận vật thể) — Quần đảo Xuyến: các ô lặp giống hệt nhau (đúng ý "thấy chính mình").
 */
import * as THREE from "three";

export type TerrainPalette = {
  gDeep: string;
  gMid: string;
  gSun: string;
  gDry: string;
  rCool: string;
  rWarm: string;
  rDark: string;
  rTop: string;
  sand: string;
  sandWet: string;
};

export const COAST_PALETTE: TerrainPalette = {
  gDeep: "#5a9466",
  gMid: "#84b25e",
  gSun: "#b9c56e",
  gDry: "#cbbf83",
  rCool: "#7d7a92",
  rWarm: "#a39385",
  rDark: "#4f4b60",
  rTop: "#c8bfae",
  sand: "#e6d3a2",
  sandWet: "#b99f72",
};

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

/**
 * GLSL: nhiễu + `vec3 paintGrass(vec2 xz)` — màu cỏ vẽ tay theo toạ độ (dùng chung địa hình + lá cỏ fx/FieldGrass → cỏ mọc ra từ đất).
 * Nền lục ô-liu sáng; lục lam sẫm chỉ ở mảng trũng, nắng rơm ở mảng cao — chuyển rất rộng (không thành "đốm"); nét cọ dị hướng ±5%.
 */
export function grassGLSL(P: TerrainPalette) {
  return `${NOISE}
vec3 paintGrass(vec2 xz){
  float big = tF(xz * 0.035 + 5.0);
  float mid = tN(xz * 0.24);
  float fine = tN(xz * 1.9);
  vec3 g = mix(${V(P.gDeep)}, ${V(P.gMid)}, smoothstep(0.12, 0.48, big));
  g = mix(g, ${V(P.gSun)}, smoothstep(0.5, 0.95, big) * 0.55);
  g = mix(g, ${V(P.gDry)}, smoothstep(0.55, 0.95, mid) * 0.2);
  float stroke = tN(vec2(xz.x * 0.55 + xz.y * 0.35, xz.y * 2.4 - xz.x * 0.4));
  return g * (0.93 + 0.08 * mid + 0.1 * (stroke - 0.5) + 0.06 * (fine - 0.5));
}`;
}

function paint(P: TerrainPalette) {
  return /* glsl */ `#include <color_fragment>
{
  vec3 vc = diffuseColor.rgb;
  float mx = max(vc.r, max(vc.g, vc.b)), mn = min(vc.r, min(vc.g, vc.b));
  float sat = (mx - mn) / max(mx, 1e-4);
  float vcL = dot(vc, vec3(0.3, 0.59, 0.11));
  float up = smoothstep(0.35, 0.7, vTN.y);
  float grassM = smoothstep(0.02, 0.09, vc.g - max(vc.r, vc.b)) * up;
  // đá: màu xám ít sắc, HOẶC mặt dốc của vùng cỏ (vách giữa hai bậc cỏ không còn là "tường xanh")
  float greenV = smoothstep(0.02, 0.09, vc.g - max(vc.r, vc.b));
  float rockM = (1.0 - smoothstep(0.1, 0.22, sat)) * step(vc.b, vc.r + 0.08);
  #ifdef GREEN_CLIFFS
    rockM = max(rockM, greenV * (1.0 - smoothstep(0.45, 0.75, vTN.y)));
  #endif
  rockM *= 1.0 - grassM;
  float sandM = smoothstep(0.02, 0.06, vc.r - vc.b) * step(vc.b, vc.g) * smoothstep(0.3, 0.42, vcL) * (1.0 - grassM) * (1.0 - rockM);
  float otherM = clamp(1.0 - grassM - rockM - sandM, 0.0, 1.0);
  vec2 xz = vTW.xz;
  float mid = tN(xz * 0.24 + vec2(vTW.y * 0.3));
  float fine = tN(xz * 1.9);
  // cỏ (cùng hàm với lá cỏ FieldGrass) — giữ độ sáng tương đối của màu đỉnh (bóng nướng, vệt chuyển cát)
  vec3 g = paintGrass(xz) * clamp(vcL / 0.36, 0.75, 1.1);
  // đá
  float warp = tF(xz * 0.18) * 3.0;
  float strata = 0.5 + 0.5 * sin(vTW.y * 4.2 + warp * 2.2);
  float streak = tN(vec2(dot(xz, vec2(0.7, 0.7)) * 1.6, vTW.y * 0.12));
  vec3 r = mix(${V(P.rCool)}, ${V(P.rWarm)}, smoothstep(0.3, 0.75, tF(xz * 0.07 + vTW.y * 0.05)));
  r *= (0.82 + 0.26 * smoothstep(0.2, 0.9, strata)) * (0.86 + 0.2 * streak);
  r = mix(r, ${V(P.rDark)}, smoothstep(0.75, 0.95, strata) * 0.35);
  float ledge = smoothstep(0.65, 0.9, vTN.y);
  r = mix(r, mix(${V(P.rTop)}, ${V(P.gDry)}, mid * 0.6), ledge * 0.7);
  r *= clamp(vcL / 0.3, 0.75, 1.1);
  // cát
  float ripple = 0.5 + 0.5 * sin(dot(xz, vec2(1.9, 0.7)) * 3.0 + tN(xz * 0.5) * 6.0);
  vec3 s = mix(${V(P.sand)}, ${V(P.sandWet)}, 1.0 - smoothstep(0.42, 0.62, vcL));
  s = mix(s * (0.95 + 0.06 * ripple + 0.05 * (fine - 0.5)), vc, 0.35);
  // khác: giữ màu, loang nhẹ
  vec3 o = vc * (0.95 + 0.1 * mid);
  diffuseColor.rgb = g * grassM + r * rockM + s * sandM + o * otherM;
}`;
}

/** vá MeshToonMaterial (màu đỉnh) thành địa hình vẽ tay; gọi trước lần vẽ đầu */
export function paintTerrain(m: THREE.MeshToonMaterial, P: TerrainPalette, opts: { local?: boolean; greenCliffs?: boolean } = {}) {
  const frag = (opts.greenCliffs ? "#define GREEN_CLIFFS\n" : "") + paint(P);
  const local = !!opts.local;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTW; varying vec3 vTN;")
      .replace(
        "#include <project_vertex>",
        local
          ? "#include <project_vertex>\nvTW = transformed;\nvTN = normalize(objectNormal);"
          : `#include <project_vertex>
{
  vec4 tw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    tw = instanceMatrix * tw;
  #endif
  vTW = (modelMatrix * tw).xyz;
  vTN = normalize(mat3(modelMatrix) * objectNormal);
}`,
      );
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vTW; varying vec3 vTN;\n${grassGLSL(P)}`).replace("#include <color_fragment>", frag);
  };
  m.userData.noRich = true;
  const key = `paint-terrain-${local ? "l" : "w"}${opts.greenCliffs ? "c" : ""}-${Object.values(P).join("")}`;
  m.customProgramCacheKey = () => key;
  return m;
}
