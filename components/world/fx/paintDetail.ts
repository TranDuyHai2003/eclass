"use client";
/**
 * Texture CHI TIẾT vẽ tay (Codex sinh, scripts/world-paint-detail.py) nhân lên màu sẵn có của vật liệu — hết mảng màu phẳng
 * "rẻ tiền" mà không cần UV, không mở lại Blender, không thêm lệnh vẽ (docs/ai-reviews/scenes-beauty/TEXTURE_PASS.md).
 *  • 8 loại bề mặt, mỗi loại một ảnh xám 1024² (WebP), lưu 0,5 = không đổi; trung bình ảnh đã chuẩn hoá về 0,5 nên ở xa
 *    (mipmap) tự về trung tính — không đổi sắc độ tổng thể của map, không nhấp nháy.
 *  • Chiếu ba mặt (triplanar) theo toạ độ THẾ GIỚI (GLB không có UV; lưới tĩnh đã gộp sẵn toạ độ thế giới): trục V của ảnh
 *    = trục Y thế giới trên mặt đứng → vân gỗ dọc thân cây / cột đúng chiều.
 *  • Bậc thấp (điện thoại): chỉ lấy MẶT CHIẾU TRỘI (1 lần đọc texture thay vì 3).
 *  • Sáng trong ảnh → ấm nhẹ, tối → lạnh nhẹ (đúng lối tô Genshin: bóng lam, sáng kem) — vẫn giữ toon / GI nướng bên dưới.
 * Một chương trình shader cho mọi loại (loại chỉ khác uniform) → không bùng biến thể shader.
 */
import * as THREE from "three";
import { worldAsset } from "@/lib/world/avatars";
import { gfxTier } from "../gfx";

import type { PaintKind } from "@/lib/world/paintKind";
import { paintKindFor } from "@/lib/world/paintKind";

export type { PaintKind };
export { paintKindFor };

/** số lần lặp ảnh trên 1 m (1 / kích thước ô) và độ mạnh mặc định (biên độ ± quanh 1) */
const KIND: Record<PaintKind, { scale: number; amp: number }> = {
  marble: { scale: 1 / 2.6, amp: 0.2 },
  wood: { scale: 1 / 1.3, amp: 0.3 },
  rock: { scale: 1 / 4.5, amp: 0.34 },
  metal: { scale: 1 / 1.1, amp: 0.2 },
  plaster: { scale: 1 / 3.2, amp: 0.2 },
  cloth: { scale: 1 / 0.9, amp: 0.2 },
  tile: { scale: 1 / 2.2, amp: 0.3 },
  panel: { scale: 1 / 3.0, amp: 0.26 },
};

/** độ mạnh mặc định theo loại (để nơi gọi chỉnh tương đối) */
export const PAINT_AMP = Object.fromEntries(Object.entries(KIND).map(([k, v]) => [k, v.amp])) as Record<PaintKind, number>;

const texCache = new Map<PaintKind, THREE.Texture>();
export function paintTex(kind: PaintKind): THREE.Texture {
  let t = texCache.get(kind);
  if (t) return t;
  t = new THREE.TextureLoader().load(worldAsset(`fx/tex/paint/${kind}.webp`));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.colorSpace = THREE.NoColorSpace;
  texCache.set(kind, t);
  return t;
}

const VERT_PARS = /* glsl */ `
varying vec3 vPdW;
varying vec3 vPdN;`;
const VERT = /* glsl */ `{
  vec4 pdw = vec4(transformed, 1.0);
  vec3 pdn = vec3(normal);
  #ifdef USE_INSTANCING
    pdw = instanceMatrix * pdw;
    pdn = mat3(instanceMatrix) * pdn;
  #endif
  vPdW = (modelMatrix * pdw).xyz;
  vPdN = mat3(modelMatrix) * pdn;
}
#include <fog_vertex>`;
const FRAG_PARS = /* glsl */ `
uniform sampler2D uPaint; uniform float uPaintScale; uniform float uPaintAmp;
varying vec3 vPdW;
varying vec3 vPdN;`;
const FRAG = /* glsl */ `{
  // lưới nướng không có pháp tuyến (thuộc tính 0) → pháp tuyến mặt từ đạo hàm màn hình
  // (đạo hàm tính ngoài nhánh: dFdx trong luồng điều khiển không đồng nhất là không xác định)
  vec3 pfn = cross(dFdx(vPdW), dFdy(vPdW));
  vec3 pn = normalize(dot(vPdN, vPdN) > 1e-4 ? vPdN : pfn);
  vec3 pp = vPdW * uPaintScale;
  vec3 pa = abs(pn);
  #ifdef PAINT_CHEAP
    float pd = pa.y > max(pa.x, pa.z) ? texture2D(uPaint, pp.xz).r : (pa.x > pa.z ? texture2D(uPaint, pp.zy).r : texture2D(uPaint, pp.xy).r);
  #else
    vec3 pw = pa * pa; pw *= pw; pw /= (pw.x + pw.y + pw.z + 1e-5);
    float pd = texture2D(uPaint, pp.zy).r * pw.x + texture2D(uPaint, pp.xz).r * pw.y + texture2D(uPaint, pp.xy).r * pw.z;
  #endif
  float pk = (pd - 0.5) * 2.0 * uPaintAmp;
  diffuseColor.rgb *= (1.0 + pk) * mix(vec3(0.965, 0.985, 1.045), vec3(1.035, 1.0, 0.955), smoothstep(-0.25, 0.25, pk));
}
#include <alphamap_fragment>`;

/**
 * Gắn chi tiết vẽ tay vào vật liệu (nối thêm sau các vá onBeforeCompile sẵn có — chạy vá cũ trước).
 * amp / scale: ghi đè mặc định của loại. Gọi lại trên cùng vật liệu: bỏ qua.
 */
export function withPaint<M extends THREE.Material>(m: M, kind: PaintKind, opt: { amp?: number; scale?: number } = {}): M {
  if (m.userData.paint) return m;
  const k = KIND[kind];
  const U = { uPaint: { value: paintTex(kind) }, uPaintScale: { value: opt.scale ?? k.scale }, uPaintAmp: { value: opt.amp ?? k.amp } };
  m.userData.paint = { kind, amp: U.uPaintAmp.value, scale: U.uPaintScale.value };
  const cheap = gfxTier() === "low";
  const prev = m.onBeforeCompile;
  const own = prev === THREE.Material.prototype.onBeforeCompile;
  const key = (own ? "" : m.customProgramCacheKey()) + `|paint${cheap ? "1" : "3"}`;
  m.onBeforeCompile = (sh, r) => {
    if (!own) prev.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    if (cheap) sh.fragmentShader = "#define PAINT_CHEAP\n" + sh.fragmentShader;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>${VERT_PARS}`).replace("#include <fog_vertex>", VERT);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>${FRAG_PARS}`).replace("#include <alphamap_fragment>", FRAG);
  };
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
  return m;
}

/** chép chi tiết vẽ tay từ vật liệu gốc sang vật liệu dựng lại (vd. Realify: toon → PBR) */
export function copyPaint(src: THREE.Material, dst: THREE.Material) {
  const p = src.userData.paint as { kind: PaintKind; amp: number; scale: number } | undefined;
  if (p) withPaint(dst, p.kind, { amp: p.amp, scale: p.scale });
}

/** gắn theo tên vật liệu cho cả nhánh cảnh (bỏ qua lưới có xương, vật liệu phát sáng / trong suốt / quái) */
export function paintTree(root: THREE.Object3D, map: (name: string) => PaintKind | null = paintKindFor) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.SkinnedMesh).isSkinnedMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if (mat.userData.paint || mat.userData.dissolve || mat.transparent || (mat as THREE.MeshBasicMaterial).toneMapped === false) continue;
      const kind = map(mat.name);
      if (kind) withPaint(mat, kind);
    }
  });
}
