"use client";
/**
 * Thư khố bỏ hoang — cảnh tả thực (không gian lưu trữ liminal) mở từ "Cửa bàn giao" của Phòng Đối soát (cơ quan hư cấu) ở sân
 * Thế giới Bất Khả.
 * Kế hoạch + tiến độ: docs/ai-reviews/archive-real/PLAN.md. Bố cục / va chạm thuần: lib/world/archiveLayout.ts (+ test).
 *
 *  • Mô-đun 4 × 4 × 3,2 m từ Blender (public/world/archive/archive.glb): UV0 vật liệu PBR (Poly Haven CC0, 1K WebP),
 *    UV1 lightmap Cycles nướng sẵn (path tracing, 2048 mẫu) — mỗi loại mô-đun một InstancedMesh / vật liệu, dùng chung lightmap.
 *  • Ô quanh người chơi (11 × 11) dựng lại khi đổi ô — không cấp phát mỗi khung (ma trận / mảng dựng sẵn).
 *  • Ánh sáng nướng theo ô: lightmap × lưới ánh sáng NỘI SUY theo vị trí thế giới (archiveLight.ts — texture nhỏ quanh người
 *    chơi, hết đường nối thẳng ở mép ô sáng / tối) × màu theo độ sâu / tầng → ô đèn hỏng tối thật, đèn chập chờn làm cả ô và mép
 *    ô kề chớp tắt (vũng sáng / bóng tối). AN TOÀN ÁNH SÁNG (lib/world/archiveFlicker.ts): mặc định đèn hỏng chỉ mờ dần chậm
 *    (≤ 3 lần chớp / giây theo WCAG 2.3.1, thực tế < 0,3) + tiếng rè / phụ đề; chớp nhanh chỉ khi bật "Ánh sáng chập chờn".
 *  • Tầng sâu hơn qua giếng cầu thang (mô-đun mod_stairs, archive_x.glb): mỗi tầng một bố cục tất định, tối / lạnh / sương dày hơn.
 *  • Ô ngập nước nông: mặt nước phản chiếu (cubemap hành lang + vệt đèn pin), gợn theo thời gian.
 *  • Đèn pin (ArchiveTorch.tsx): SpotLight bóng PCF + cookie + nón sáng thể tích + bụi; nhân vật (cel) nhận "probe" bán cầu theo ô;
 *    bề mặt nướng bỏ ánh sáng môi trường thời gian thực (chỉ lightmap + đèn pin) → không cộng sáng hai lần.
 *  • Bất khả: ô phòng sau lưng (ngoài tầm nhìn) đổi dạng mỗi lần dựng lại; càng sâu càng tối và lạnh (sương, lightmap).
 *  • Kim loại (cửa, khung kệ): phản chiếu cubemap chụp một lần trong hành lang (PMREM) — RT PMREM cấp sẵn lúc gắn (vật liệu
 *    biên dịch đúng biến thể có envMap trong PrewarmShaders), chụp SAU khi cảnh hiện (không dịch đồng bộ cả cảnh lúc vào).
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { useWorld } from "../../store";
import { AVATAR_BY_ID, worldAsset } from "@/lib/world/avatars";
import { t as tt } from "@/lib/world/i18n";
import { Player, type Nearby } from "../Hub";
import { RemotePlayers } from "../RemotePlayers";
import { ARCHIVE_MATS, LM_SCALE } from "./archiveMats";
import { registerAction } from "../../actions";
import { sfx, setHum, setStepAcoustics } from "@/lib/world/sfx";
import { ArchiveTorch } from "./ArchiveTorch";
import { ArchiveGuide, ArchivePages, useArchivePages } from "./ArchiveExtras";
import { archiveCue, archiveProfile, clearArchiveCues, flashPref } from "./archiveSafety";
import { plaqueGeometry, plaqueTexture } from "./archiveSigns";
import { flickerBurst, lampLevel, veilFadeMs } from "@/lib/world/archiveFlicker";
import { LG, LG_HALF, LG_N, makeLightGrid, patchLightGrid, type LightGrid } from "./archiveLight";
import { RENDER_STYLE } from "../../fx/renderStyle";
import { pageCount } from "@/lib/world/archivePages";
import { ArchiveEgress } from "./ArchiveEgress";
import { ArchiveKeypad, keypadMeshes, useArchiveKeys } from "./ArchiveKeypad";
import { doorKey, isKeypadDoor, nearSealedDoor, solvedKey } from "@/lib/world/archiveKeypad";
import { atExit, resetRouteCache } from "@/lib/world/archiveExit";
import {
  archiveBlocked,
  cameraReach,
  CELL,
  cellBits,
  ceilingAt,
  DARK,
  depth01,
  depthTint,
  floorLight,
  DIR_ROT,
  edgeKind,
  FLICKER,
  HALF,
  HALL,
  inHall,
  OPEN,
  pageNear,
  pillarAt,
  pillarLight,
  propLight,
  SHELFC,
  CABINET,
  DESK,
  spillAt,
  shouldMutate,
  STAIRS,
  FLOOD,
  stairsDir,
  stairsNear,
  stairsSpot,
  archiveFloor,
  setArchiveFloor,
  MAX_FLOOR,
  fillLightGrid,
  DARK_FLOOR_CAL,
  type EpochFn,
} from "@/lib/world/archiveLayout";

const BASE = "archive/";
/** bán kính cửa sổ ô quanh người chơi (ô) */
const WIN_R = 4;
const N_CELLS = (2 * WIN_R + 1) ** 2;
/** module GLB → khoá lightmap */
const MODS = ["cell", "cell_dark", "wall", "door", "pillar", "shelf", "shelf_near", "cabinet", "desk", "stairs"] as const;
/** kệ gần (≤ 1 ô quanh người chơi) đổ bóng đèn pin; kệ xa thì không (bóng chỉ thấy rõ ở gần) — cùng lưới GLB */
const NODE: Record<string, string> = { shelf_near: "shelf" };
type Mod = (typeof MODS)[number];
const CAP: Record<Mod, number> = { cell: N_CELLS, cell_dark: N_CELLS, wall: 4 * N_CELLS, door: N_CELLS, pillar: (2 * WIN_R + 2) ** 2, shelf: N_CELLS, shelf_near: 9, cabinet: N_CELLS, desk: N_CELLS, stairs: 16 };
/** vật thể đổ bóng đèn pin */
const CASTS: Record<Mod, boolean> = { cell: false, cell_dark: false, wall: true, door: true, pillar: true, shelf: false, shelf_near: true, cabinet: true, desk: true, stairs: true };
/** cách lấy mẫu lưới ánh sáng nội suy theo mô-đun (archiveLight.ts); bàn đọc giữ hệ số theo instance (đèn bàn của riêng nó) */
const LG_OF: Record<Mod, number> = { cell: LG.floor, cell_dark: LG.floor, stairs: LG.floor, wall: LG.wall, door: LG.wall, pillar: LG.prop, shelf: LG.prop, shelf_near: LG.prop, cabinet: LG.prop, desk: LG.off };
/** hệ số hằng theo instance (hiệu chỉnh lightmap mô-đun) — phần thay đổi theo ô nằm trong lưới ánh sáng */
const CAL: Record<Mod, number> = { cell: 1, cell_dark: DARK_FLOOR_CAL, stairs: DARK_FLOOR_CAL, wall: 1, door: 1, pillar: 0.6, shelf: 1, shelf_near: 1, cabinet: 1, desk: 1 };
/** mô-đun nằm trong GLB phụ (archive_x.glb) */
const EXTRA_GLB = new Set<string>(["stairs"]);

// ───────────── epoch "bất khả" (ô phòng đổi dạng sau lưng) ─────────────
const EPOCH = new Map<number, number>();
const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
const epochOf: EpochFn = (i, j) => EPOCH.get(key(i, j)) ?? 0;
const STATE = { ci: 1e9, cj: 1e9, tick: 0, dirty: true };
export const archiveBlockedNow = (x: number, z: number) => archiveBlocked(x, z, 0.3, epochOf);

// ───────────── vật liệu ─────────────
/**
 * lightmap × hệ số ánh sáng của ô (instanceColor) — lúc onBeforeCompile #include chưa được mở → chèn đoạn chunk đã sửa.
 * Shader mảnh chỉ có USE_COLOR (USE_INSTANCING_COLOR chỉ định nghĩa ở shader đỉnh); GLB xuất không có màu đỉnh.
 */
const LFM = THREE.ShaderChunk.lights_fragment_maps.replace(
  "vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;",
  "vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;\n#ifdef USE_COLOR\n lightMapIrradiance *= vColor.rgb;\n#endif",
);
/** bề mặt nướng: bỏ ánh sáng môi trường thời gian thực (bán cầu cho nhân vật) — chỉ lightmap + đèn pin */
function bakedOnly(sh: THREE.WebGLProgramParametersWithUniforms) {
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <lights_fragment_maps>", "#if defined( RE_IndirectDiffuse )\n irradiance = vec3( 0.0 );\n#endif\n" + LFM)
    // instanceColor = hệ số ánh sáng nướng của ô (không phải màu bề mặt): bỏ khỏi albedo
    .replace("#include <color_fragment>", "");
}
/** đèn huỳnh quang: độ sáng phát xạ theo màu instance (+ texel lưới ánh sáng của ô — chập chờn) */
function lampFlicker(sh: THREE.WebGLProgramParametersWithUniforms) {
  bakedOnly(sh);
  sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor.rgb;\n#endif");
}

/** màu ánh sáng theo tầng: tầng sâu hơn tối hơn + lạnh hơn (nhân vào lưới ánh sáng; CPU dùng cho bàn đọc) */
function floorTint(f: number, out: THREE.Vector3) {
  const k = Math.pow(0.86, f);
  const c = Math.min(f, 6);
  return out.set(k * (1 - 0.05 * c), k * (1 - 0.02 * c), k);
}

type Tex = Record<string, THREE.Texture>;
function texList() {
  const s = new Set<string>();
  for (const m of Object.values(ARCHIVE_MATS)) for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap"] as const) if (m[k]) s.add(m[k]!);
  return [...s];
}
const TEX_FILES = texList();
const LM_KEYS = ["mod_cell", "mod_cell_dark", "mod_wall", "mod_door", "mod_pillar", "mod_shelf", "mod_cabinet", "mod_desk", "mod_stairs", "arch_hall"] as const;

/** vật liệu PBR cho (mô-đun, tên vật liệu Blender) — lightmap riêng mỗi mô-đun */
function makeMat(name: string, tex: Tex, lm: THREE.Texture | null, lmScale: number, grid?: LightGrid, lgMode = 0): THREE.MeshStandardMaterial {
  const d = ARCHIVE_MATS[name] ?? {};
  const m = new THREE.MeshStandardMaterial({
    name: `ar_${name}`,
    color: new THREE.Color().setRGB(...(d.color ?? [1, 1, 1]), THREE.LinearSRGBColorSpace),
    roughness: d.rough ?? 0.8,
    metalness: d.metal ?? 0,
  });
  if (d.map) m.map = tex[d.map];
  if (d.normalMap) {
    m.normalMap = tex[d.normalMap];
    m.normalScale.setScalar(d.normalScale ?? 1);
  }
  if (d.roughnessMap) m.roughnessMap = tex[d.roughnessMap];
  if (d.metalnessMap) m.metalnessMap = tex[d.metalnessMap];
  if (d.emissive) {
    m.emissive.setRGB(...d.emissive, THREE.LinearSRGBColorSpace);
    m.emissiveIntensity = (d.emissiveIntensity ?? 1) * 0.55;
  }
  const metal = (d.metal ?? 0) > 0.5;
  if (lm && !d.emissive) {
    m.lightMap = lm;
    // lightmap Cycles = bức xạ / albedo (pass khuếch tán, không màu) → three nhân albedo / π → bù π
    m.lightMapIntensity = lmScale * Math.PI;
    m.userData.lmBase = m.lightMapIntensity;
  }
  // kim loại: không có khuếch tán (lightmap = 0 ở đó) → phản chiếu cubemap hành lang (gắn sau khi chụp, xem Archive)
  m.userData.metal = metal;
  if (name === "glass") {
    m.transparent = true;
    m.opacity = 0.14;
    m.depthWrite = false;
    m.roughness = 0.05;
  }
  const base = d.emissive ? lampFlicker : bakedOnly;
  // lưới ánh sáng nội suy: bề mặt có lightmap, hoặc bóng đèn huỳnh quang của ô (phát xạ theo texel của ô — chập chờn)
  const mode = !grid ? 0 : d.emissive ? (lgMode === LG.floor && name === "emit_fluoro" ? LG.lamp : 0) : lm ? lgMode : 0;
  if (mode && grid) {
    m.defines = { LG_MODE: mode };
    m.onBeforeCompile = (sh) => {
      base(sh);
      patchLightGrid(sh, grid, mode);
    };
  } else m.onBeforeCompile = base;
  return m;
}

/** bầu trời đêm sau ô cửa sổ vòm: dải chân trời lạnh, trăng mờ sau mây, sao lấm tấm (shader, không ảnh) */
function moonSkyMaterial() {
  return new THREE.ShaderMaterial({
    fog: false,
    uniforms: { uT: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `varying vec2 vUv; uniform float uT;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        vec2 p = vUv;
        vec3 col = mix(vec3(0.05,0.08,0.16), vec3(0.006,0.01,0.03), smoothstep(0.1, 0.95, p.y));
        // trăng (góc trên phải), quầng
        vec2 m = vec2(0.66, 0.72);
        float d = length((p - m) * vec2(1.25, 1.0));
        col += vec3(0.75,0.82,1.0) * (smoothstep(0.075, 0.065, d) * 3.0 + exp(-d * 9.0) * 0.55);
        // mây trôi chậm che trăng
        float c = n(p * vec2(5.0, 9.0) + vec2(uT * 0.01, 0.0)) * 0.6 + n(p * vec2(11.0, 19.0) - vec2(uT * 0.006, 0.0)) * 0.4;
        col = mix(col, vec3(0.04,0.05,0.08) + exp(-d * 5.0) * vec3(0.18,0.2,0.26), smoothstep(0.55, 0.85, c) * 0.85);
        // sao
        vec2 g = floor(p * 180.0);
        float s = step(0.996, h(g)) * (0.6 + 0.4 * sin(uT * 2.0 + h(g + 3.0) * 40.0));
        col += vec3(s) * 0.9 * (1.0 - smoothstep(0.5, 0.9, c));
        // sáng hơn một chút: ô cửa trăng là lối ra — đọc được từ xa (bloom quầng nhẹ)
        gl_FragColor = vec4(col * 2.1, 1.0);
      }`,
  });
}

const POOL_CAP = 24;
/** vũng sáng đèn bàn trên sàn: quầng ấm cộng màu (decal) — sàn là lưới mô-đun ô tối, không nướng đèn bàn */
function poolMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uC: { value: new THREE.Color("#ffb066") } }]),
    vertexShader: `varying vec2 vUv;
      #include <common>
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `varying vec2 vUv; uniform vec3 uC;
      #include <common>
      #include <fog_pars_fragment>
      void main(){ float r = length(vUv - 0.5) * 2.0; float a = exp(-r * r * 5.0) * (1.0 - smoothstep(0.8, 1.0, r));
        gl_FragColor = vec4(uC * a * 0.22, 1.0);
        #include <fog_fragment>
      }`,
  });
}

type Inst = { im: THREE.InstancedMesh; mod: Mod; lamp: boolean };
/** hệ số hằng của từng instance (rgb, dùng chung cho mọi vật liệu của một mô-đun) — hiệu chỉnh lightmap / bàn đọc */
type Light = { attr: THREE.InstancedBufferAttribute };
const MOD_I = Object.fromEntries(MODS.map((m, i) => [m, i])) as Record<Mod, number>;
const TINT: [number, number, number] = [1, 1, 1];
const FT = new THREE.Vector3(1, 1, 1);
// giá trị chập chờn của đèn huỳnh quang: lampLevel (lib/world/archiveFlicker.ts) theo cấu hình an toàn / đầy đủ

const WATER_CAP = 40;
/**
 * Nước ngập nông: mặt gần như gương (độ nhám 0,05) — phản chiếu cubemap hành lang (tối theo lưới ánh sáng của ô) + vệt sáng
 * gắt của đèn pin (đèn thật → phản xạ gương đúng chỗ). Hình vũng bất định theo nhiễu thế giới, mép ô mờ dần; gợn nước =
 * normal map trượt chậm.
 */
function waterMaterial(normal: THREE.Texture | undefined, grid: LightGrid) {
  const m = new THREE.MeshStandardMaterial({ name: "ar_water", color: "#06080a", roughness: 0.05, metalness: 0, transparent: true, depthWrite: false });
  if (normal) {
    m.normalMap = normal;
    m.normalScale.setScalar(0.12);
  }
  m.defines = { LG_MODE: LG.water };
  m.onBeforeCompile = (sh) => {
    bakedOnly(sh);
    patchLightGrid(sh, grid, LG.water);
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <alphamap_fragment>",
      `#include <alphamap_fragment>
      {
        vec2 q = vLgW.xz;
        float pz = lgN2( q * 0.55 ) * 0.65 + lgN2( q * 1.7 + 7.3 ) * 0.35;
        vec2 e = abs( fract( q / 4.0 + 0.5 ) - 0.5 ) * 4.0; // 0 ở tâm ô … 2 ở mép
        float edge = 1.0 - smoothstep( 1.55, 1.95, max( e.x, e.y ) );
        diffuseColor.a *= smoothstep( 0.4, 0.52, pz ) * edge * 0.92;
      }`,
    );
  };
  return m;
}

/** biển số tầng trong giếng cầu thang (canvas, vẽ lại khi đổi tầng): chữ sơn trắng ngà, vết bẩn, viền */
function drawFloorSign(c: HTMLCanvasElement, floor: number) {
  const g = c.getContext("2d");
  if (!g) return;
  const W = c.width;
  const H = c.height;
  g.fillStyle = "#cfcabb";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "#2a2722";
  g.lineWidth = 10;
  g.strokeRect(10, 10, W - 20, H - 20);
  g.fillStyle = "#1d1b18";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "bold 150px 'Arial Narrow', Arial, sans-serif";
  g.fillText(`B${floor + 1}`, W / 2, H * 0.46);
  g.font = "bold 34px Arial, sans-serif";
  g.fillText(floor >= MAX_FLOOR ? "— — —" : `↓ B${floor + 2}`, W / 2, H * 0.84);
  // vết ố / trầy (tất định theo tầng)
  let s = 31 + floor * 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 26; k++) {
    g.fillStyle = `rgba(${60 + rnd() * 40},${50 + rnd() * 30},${30},${0.05 + rnd() * 0.12})`;
    const r = 6 + rnd() * 40;
    g.beginPath();
    g.ellipse(rnd() * W, rnd() * H, r, r * (0.3 + rnd()), rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
}

export function Archive() {
  const avatar = useWorld((s) => s.avatar);
  const quality = useWorld((s) => s.quality);
  const { gl, scene, camera } = useThree();
  const gltf = useGLTF(worldAsset(BASE + "archive.glb"));
  const gx = useGLTF(worldAsset(BASE + "archive_x.glb"));
  const texArr = useTexture(TEX_FILES.map((f) => worldAsset(BASE + "tex/" + f)));
  const lmArr = useTexture(LM_KEYS.map((k) => worldAsset(BASE + `lm_${k}.webp`)));
  const envRef = useRef<THREE.Texture | null>(null);
  const grid = useMemo(() => makeLightGrid(), []);
  useEffect(() => () => grid.tex.dispose(), [grid]);

  // texture: UV kiểu glTF (không lật), lặp, sRGB cho màu / lightmap
  const { tex, lms } = useMemo(() => {
    const tex: Tex = {};
    TEX_FILES.forEach((f, i) => {
      const t = texArr[i];
      t.flipY = false;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      t.colorSpace = f.endsWith("_d.webp") ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.needsUpdate = true;
      tex[f] = t;
    });
    const lms: Record<string, THREE.Texture> = {};
    LM_KEYS.forEach((k, i) => {
      const t = lmArr[i];
      t.flipY = false;
      t.channel = 1;
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      lms[k] = t;
    });
    return { tex, lms };
  }, [texArr, lmArr]);

  // InstancedMesh cho mỗi (mô-đun × vật liệu)
  const { insts, mats, hall, sky, lights, sign, plaque, keypads } = useMemo(() => {
    const mats: THREE.MeshStandardMaterial[] = [];
    const insts: Inst[] = [];
    const lights = MODS.map((mod) => ({ attr: new THREE.InstancedBufferAttribute(new Float32Array(CAP[mod] * 3).fill(1), 3) }) as Light);
    // biển số tầng (canvas → texture trên mặt bk_sign của giếng cầu thang; UV0 = hộp theo mét → kéo về 0…1)
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 368;
    drawFloorSign(cv, archiveFloor());
    const signTex = new THREE.CanvasTexture(cv);
    signTex.colorSpace = THREE.SRGBColorSpace;
    signTex.flipY = false;
    signTex.wrapS = signTex.wrapT = THREE.ClampToEdgeWrapping;
    // mặt biển (Blender x ∈ [−0,97; −0,47], z ∈ [0,37; 0,73]) → glTF uv = (x, 1 − z)
    signTex.repeat.set(1 / 0.5, 1 / 0.36);
    signTex.offset.set(0.97 / 0.5, -0.27 / 0.36);
    for (const mod of MODS) {
      const base = NODE[mod] ?? mod;
      const node = (EXTRA_GLB.has(base) ? gx.scene : gltf.scene).getObjectByName("m_" + base);
      if (!node) continue;
      const meshes: THREE.Mesh[] = [];
      node.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh));
      for (const me of meshes) {
        const src = me.material as THREE.Material;
        const mat = makeMat(src.name, tex, lms["mod_" + base], LM_SCALE["mod_" + base] ?? 1, grid, LG_OF[mod]);
        if (src.name === "bk_sign") {
          mat.map = signTex;
          mat.color.setRGB(1, 1, 1);
        }
        mats.push(mat);
        const im = new THREE.InstancedMesh(me.geometry, mat, CAP[mod]);
        im.count = 0;
        im.frustumCulled = false;
        // cửa hầm 6 vật liệu: chỉ khung bê tông + cánh thép đổ bóng (sọc cảnh báo / đèn đỏ / chốt nhỏ không cần) → bớt 4 lượt bóng
        // tủ / bàn: chỉ thân (thép sơn / gỗ) đổ bóng, bỏ tay nắm, giấy, chụp đèn; cầu thang: bê tông + lan can
        im.castShadow =
          CASTS[mod] &&
          (mod !== "door" || src.name === "bk_concrete" || src.name === "bk_door") &&
          (mod !== "cabinet" || src.name === "bk_cabinet") &&
          (mod !== "desk" || src.name === "bk_trim") &&
          (mod !== "stairs" || src.name === "bk_concrete" || src.name === "pbr_metal");
        im.receiveShadow = true;
        im.name = `perf:ar_${mod}`;
        const lamp = !!ARCHIVE_MATS[src.name]?.emissive && mod === "cell";
        im.instanceColor = lights[MOD_I[mod]].attr;
        insts.push({ im, mod, lamp });
      }
    }
    // sảnh vào: lưới tĩnh, lightmap riêng
    const hall = new THREE.Group();
    hall.name = "perf:ar_hall";
    hall.position.z = HALL.dz;
    for (const nm of ["arch_hall", "x_glass", "x_moonsky"]) {
      const node = gltf.scene.getObjectByName(nm);
      if (!node) continue;
      node.traverse((o) => {
        const me = o as THREE.Mesh;
        if (!me.isMesh) return;
        const src = me.material as THREE.Material;
        const mat = nm === "x_moonsky" ? moonSkyMaterial() : makeMat(src.name, tex, nm === "arch_hall" ? lms.arch_hall : null, LM_SCALE.arch_hall ?? 1);
        if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) mats.push(mat as THREE.MeshStandardMaterial);
        const m = new THREE.Mesh(me.geometry, mat);
        me.updateWorldMatrix(true, false);
        m.applyMatrix4(me.matrixWorld);
        m.receiveShadow = nm === "arch_hall";
        m.renderOrder = nm === "x_glass" ? 2 : 0;
        hall.add(m);
      });
    }
    // biển "Phòng Đối soát · Cửa bàn giao" trên mỗi cửa niêm phong (cùng ma trận instance với mô-đun cửa)
    // men cũ, nhám (trước: nhám 0,45 + albedo trắng → cháy sáng khi rọi đèn pin sát) — albedo ×0,62, nhám 0,82
    const plaque = new THREE.InstancedMesh(plaqueGeometry(), new THREE.MeshStandardMaterial({ name: "ar_plaque", map: plaqueTexture(), color: new THREE.Color(0.62, 0.61, 0.58), roughness: 0.82 }), CAP.door);
    plaque.count = 0;
    plaque.frustumCulled = false;
    plaque.name = "perf:ar_plaque";
    const sky = hall.children.find((o) => (o as THREE.Mesh).material instanceof THREE.ShaderMaterial) as THREE.Mesh | undefined;
    const keypads = keypadMeshes(CAP.door);
    return { insts, mats, hall, sky: sky ? (sky.material as THREE.ShaderMaterial) : null, lights, sign: { cv, tex: signTex, floor: archiveFloor() }, plaque, keypads };
  }, [gltf, gx, tex, lms, grid]);
  useEffect(
    () => () => {
      insts.forEach((x) => x.im.dispose());
      mats.forEach((m) => m.dispose());
      sign.tex.dispose();
      const pm = plaque.material as THREE.MeshStandardMaterial;
      pm.map?.dispose();
      pm.dispose();
      plaque.geometry.dispose();
      plaque.dispose();
      keypads.dispose();
    },
    [insts, mats, sign, plaque, keypads],
  );
  // cửa bàn phím vừa được đối soát → đèn LED chuyển xanh ngay
  useEffect(() => useArchiveKeys.subscribe((s, prev) => s.solved !== prev.solved && keypads.recolor(s.solved)), [keypads]);

  // ───────────── dựng lại ô quanh người chơi (khi đổi ô / đổi tầng) ─────────────
  // ô chập chờn: hạt giống + vị trí + texel trong lưới ánh sáng (−1 = ngoài lưới)
  const flick = useMemo(() => ({ n: 0, seed: new Float32Array(N_CELLS), x: new Float32Array(N_CELLS), z: new Float32Array(N_CELLS), texel: new Int32Array(N_CELLS), last: new Float32Array(N_CELLS), burst: new Uint8Array(N_CELLS) }), []);
  const M = useMemo(() => new THREE.Matrix4(), []);
  const pools = useMemo(() => {
    const g = new THREE.PlaneGeometry(3.2, 3.2);
    g.rotateX(-Math.PI / 2);
    const im = new THREE.InstancedMesh(g, poolMaterial(), POOL_CAP);
    im.count = 0;
    im.frustumCulled = false;
    im.renderOrder = 1;
    im.name = "perf:ar_pool";
    return { im, n: 0 };
  }, []);
  useEffect(
    () => () => {
      pools.im.geometry.dispose();
      (pools.im.material as THREE.Material).dispose();
      pools.im.dispose();
    },
    [pools],
  );
  // nước ngập (ô FLOOD): một InstancedMesh mặt phẳng 4 × 4 m
  const water = useMemo(() => {
    const g = new THREE.PlaneGeometry(CELL, CELL);
    g.rotateX(-Math.PI / 2);
    const nt = tex["painted_plaster_wall_nor_gl_n.webp"]?.clone();
    if (nt) {
      nt.repeat.set(1.5, 1.5);
      nt.needsUpdate = true;
    }
    const mat = waterMaterial(nt, grid);
    const im = new THREE.InstancedMesh(g, mat, WATER_CAP);
    im.count = 0;
    im.frustumCulled = false;
    im.renderOrder = 1;
    im.receiveShadow = true;
    im.name = "perf:ar_water";
    return { im, mat, nt, n: 0, near: 99 };
  }, [tex, grid]);
  useEffect(
    () => () => {
      water.im.geometry.dispose();
      water.mat.dispose();
      water.nt?.dispose();
      water.im.dispose();
    },
    [water],
  );
  const byMod = useMemo(() => {
    const r = {} as Record<Mod, Inst[]>;
    for (const m of MODS) r[m] = insts.filter((x) => x.mod === m);
    return r;
  }, [insts]);
  const counts = useMemo(() => Object.fromEntries(MODS.map((m) => [m, 0])) as Record<Mod, number>, []);
  const FWD = useMemo(() => new THREE.Vector3(), []);

  /** đặt một instance; l = hệ số hằng của instance (hiệu chỉnh mô-đun; bàn đọc: × màu độ sâu / tầng) */
  function put(mod: Mod, x: number, z: number, rot: number, l: number) {
    const n = counts[mod];
    if (n >= CAP[mod]) return -1;
    M.makeRotationY(rot).setPosition(x, 0, z);
    for (const it of byMod[mod]) it.im.setMatrixAt(n, M);
    const a = lights[MOD_I[mod]].attr.array as Float32Array;
    a[n * 3] = l;
    a[n * 3 + 1] = l;
    a[n * 3 + 2] = l;
    counts[mod] = n + 1;
    return n;
  }
  function rebuild(ci: number, cj: number) {
    STATE.tick++;
    // ô phòng sau lưng đổi dạng (không thấy) — trước khi dựng
    camera.getWorldDirection(FWD);
    const fl = Math.hypot(FWD.x, FWD.z) || 1;
    const p = useWorld.getState().player;
    for (let j = cj - WIN_R; j <= cj + WIN_R; j++)
      for (let i = ci - WIN_R; i <= ci + WIN_R; i++) if (shouldMutate(i, j, p.x, p.z, FWD.x / fl, FWD.z / fl, STATE.tick)) EPOCH.set(key(i, j), STATE.tick);
    for (const m of MODS) counts[m] = 0;
    keypads.begin();
    const fl0 = archiveFloor();
    const solved = useArchiveKeys.getState().solved;
    flick.n = 0;
    pools.n = 0;
    water.n = 0;
    // lưới ánh sáng nội suy quanh ô đang đứng
    const i0 = ci - LG_HALF;
    const j0 = cj - LG_HALF;
    fillLightGrid(grid.data, i0, j0, LG_N, epochOf);
    grid.base.set(grid.data);
    grid.u.uLGo.value.set(i0, j0);
    grid.tex.needsUpdate = true;
    floorTint(archiveFloor(), FT);
    grid.u.uLGf.value.copy(FT);
    for (let j = cj - WIN_R; j <= cj + WIN_R; j++)
      for (let i = ci - WIN_R; i <= ci + WIN_R; i++) {
        const b = cellBits(i, j, epochOf);
        if (!(b & OPEN)) continue;
        const x = i * CELL;
        const z = j * CELL;
        if ((b & FLICKER) !== 0 && !(b & DARK)) {
          flick.seed[flick.n] = ((i * 92821) ^ (j * 68917)) & 1023;
          flick.x[flick.n] = x;
          flick.z[flick.n] = z;
          flick.last[flick.n] = 1;
          flick.burst[flick.n] = 0;
          flick.texel[flick.n++] = ((j - j0) * LG_N + (i - i0)) * 4;
        }
        if (b & STAIRS) put("stairs", x, z, DIR_ROT[(stairsDir(i) + 2) % 4], CAL.stairs);
        else put(b & DARK ? "cell_dark" : "cell", x, z, 0, b & DARK ? CAL.cell_dark : CAL.cell);
        if (b & SHELFC) {
          const m: Mod = b & CABINET ? "cabinet" : Math.abs(i - ci) <= 1 && Math.abs(j - cj) <= 1 ? "shelf_near" : "shelf";
          put(m, x, z, Math.PI / 2, CAL[m]);
        }
        if (b & DESK) {
          // đèn bàn luôn sáng (nướng sẵn) + chút ánh sáng tràn từ ô kề; hướng bàn tất định theo ô; màu độ sâu / tầng trên CPU
          const rot = (((i * 7 + j * 13) % 4) + 4) % 4;
          depthTint(depth01(x, z), TINT);
          const n = put("desk", x, z, (rot * Math.PI) / 2, (b & DARK ? 0.75 + 0.25 * spillAt(i, j, epochOf) : 1) * TINT[1] * FT.y);
          if (n >= 0 && pools.n < POOL_CAP) {
            const a = (rot * Math.PI) / 2;
            // vũng sáng ấm dưới đèn bàn (đèn ở (0,42; 0,16) cục bộ Blender → three: (x, −y))
            M.makeRotationY(a).setPosition(x + Math.cos(a) * 0.42 + Math.sin(a) * -0.16, 0.012, z - Math.sin(a) * 0.42 + Math.cos(a) * -0.16);
            pools.im.setMatrixAt(pools.n++, M);
          }
        }
        if (b & FLOOD && water.n < WATER_CAP) {
          M.makeTranslation(x, 0.014, z);
          water.im.setMatrixAt(water.n++, M);
        }
        for (let d = 0; d < 4; d++) {
          const k = edgeKind(i, j, d, epochOf);
          if (!k) continue;
          const n = put(k === 2 ? "door" : "wall", x, z, DIR_ROT[d], 1);
          if (k === 2 && n >= 0) {
            plaque.setMatrixAt(n, M);
            if (isKeypadDoor(i, j, d, fl0, epochOf)) {
              const [ex, ez] = doorKey(i, j, d);
              keypads.add(M, solvedKey(fl0, ex, ez), solved.has(solvedKey(fl0, ex, ez)));
            }
          }
        }
      }
    for (let j = cj - WIN_R; j <= cj + WIN_R + 1; j++)
      for (let i = ci - WIN_R; i <= ci + WIN_R + 1; i++)
        // cột: lightmap nướng sát đèn (thang 31) → hằng 0,6 cho khỏi "phát sáng" trong vùng tối; phần theo ô từ lưới (G)
        if (pillarAt(i, j, epochOf)) put("pillar", i * CELL - HALF, j * CELL - HALF, 0, CAL.pillar);
    for (const it of insts) {
      it.im.count = counts[it.mod];
      it.im.instanceMatrix.needsUpdate = true;
    }
    plaque.count = counts.door;
    keypads.end();
    plaque.instanceMatrix.needsUpdate = true;
    pools.im.count = pools.n;
    pools.im.instanceMatrix.needsUpdate = true;
    water.im.count = water.n;
    water.im.instanceMatrix.needsUpdate = true;
    for (const L of lights) L.attr.needsUpdate = true;
    STATE.ci = ci;
    STATE.cj = cj;
  }
  // biển số tầng: vẽ lại khi đổi tầng
  function refreshSign() {
    const f = archiveFloor();
    if (sign.floor === f) return;
    sign.floor = f;
    drawFloorSign(sign.cv, f);
    sign.tex.needsUpdate = true;
  }

  // gắn cảnh: bóng đổ (PCF), dựng ô đầu tiên, chụp cubemap phản chiếu cho kim loại / nước
  useLayoutEffect(() => {
    setArchiveFloor(0);
    resetRouteCache();
    useArchivePages.setState({ floor: 0, rec: null });
    refreshSign();
    hall.visible = true;
    EPOCH.clear();
    STATE.ci = STATE.cj = 1e9;
    const p = useWorld.getState().player;
    rebuild(Math.round(p.x / CELL), Math.round(p.z / CELL));
    const prevEn = gl.shadowMap.enabled;
    const prevType = gl.shadowMap.type;
    gl.shadowMap.enabled = quality !== "low";
    gl.shadowMap.type = THREE.PCFShadowMap;
    // nhân vật trong cảnh tả thực: không viền MToon (bớt một lượt vẽ mỗi lưới da)
    RENDER_STYLE.noOutline = true;
    // cubemap hành lang (một lần) → PMREM cho kim loại / kính / nước.
    // Trước: chụp NGAY khi gắn → vẽ cả cảnh đồng bộ vào cubemap lúc chưa có đèn pin = biên dịch đồng bộ mọi vật liệu ar_* với
    // biến thể không bao giờ dùng (3,8 s đứng hình, SMOOTHNESS.md), rồi gắn envMap (needsUpdate) lại dịch lần nữa.
    // Giờ: cấp RT PMREM (rỗng) và gắn envMap NGAY → PrewarmShaders biên dịch song song đúng biến thể; chụp thật vào CÙNG RT sau
    // khi cảnh đã hiện (cùng chương trình, không dịch thêm). RT PMREM được dispose khi rời cảnh (trước đây chỉ dispose texture →
    // rò khung / bộ đệm RT mỗi lần vào, như VoidEnvironment).
    const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    gl.initRenderTarget(cubeRT);
    const pm = new THREE.PMREMGenerator(gl);
    const envRT = pm.fromCubemap(cubeRT.texture);
    const env = envRT.texture;
    envRef.current = env;
    for (const m of mats) {
      if (m.userData.metal || m.name === "ar_glass") {
        m.envMap = env;
        m.envMapIntensity = m.name === "ar_glass" ? 1.4 : 0.9;
        m.needsUpdate = true;
      }
    }
    water.mat.envMap = env;
    water.mat.envMapIntensity = 1.1;
    water.mat.needsUpdate = true;
    let raf = 0;
    let shot = false;
    let frames = 0;
    const t0 = performance.now();
    const capture = () => {
      // chờ PrewarmShaders hiện cảnh (scene.visible) + vài khung; an toàn: tối đa 25 s
      if (!scene.visible || ++frames < 4) {
        if (performance.now() - t0 < 25000) {
          raf = requestAnimationFrame(capture);
          return;
        }
      }
      shot = true;
      const cam = new THREE.CubeCamera(0.1, 40, cubeRT);
      cam.position.set(0, 1.6, 4);
      scene.add(cam);
      // không chụp nhân vật, nón sáng / bụi đèn pin, Người thủ thư; đèn pin tắt tạm bằng cường độ (giữ số đèn → cùng biến thể shader)
      const hidden: THREE.Object3D[] = [];
      scene.traverse((o) => {
        if (o.visible && ((o as THREE.SkinnedMesh).isSkinnedMesh || o.name === "perf:ar_beam" || o.name === "perf:ar_dust" || o.name === "perf:ar_guide")) {
          o.visible = false;
          hidden.push(o);
        }
      });
      const torch = scene.getObjectByName("ar_torch") as THREE.SpotLight | undefined;
      const ti = torch?.intensity ?? 0;
      if (torch) torch.intensity = 0;
      cam.update(gl, scene);
      if (torch) torch.intensity = ti;
      hidden.forEach((o) => (o.visible = true));
      scene.remove(cam);
      pm.fromCubemap(cubeRT.texture, envRT);
      cubeRT.dispose();
      pm.dispose();
    };
    raf = requestAnimationFrame(capture);
    if (process.env.NODE_ENV !== "production")
      Object.assign(window, { __archive: { EPOCH, STATE, insts, rebuild, cellBits, edgeKind, pillarAt, epochOf, mats, camera, hall, lights, flick, grid, water, THREE, floor: archiveFloor, setFloor: (f: number) => goFloor(f) } });
    return () => {
      gl.shadowMap.enabled = prevEn;
      gl.shadowMap.type = prevType;
      RENDER_STYLE.noOutline = false;
      setArchiveFloor(0);
      cancelAnimationFrame(raf);
      if (!shot) {
        cubeRT.dispose();
        pm.dispose();
      }
      envRT.dispose();
      envRef.current = null;
      clearArchiveCues();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dựng một lần khi gắn cảnh
  }, [gl, scene, insts, mats]);

  // rời cảnh: tắt tiếng ù, trả âm vang bước chân về mặc định
  useEffect(
    () => () => {
      setHum(0);
      setStepAcoustics(0, 0, 0);
    },
    [],
  );

  // "Kẹt? Về chỗ an toàn" (Cài đặt): WorldClient đưa người chơi về chỗ xuất hiện ở sảnh → về tầng 0 (sảnh chỉ có ở tầng 0;
  // trước đây ở tầng sâu bị đặt vào toạ độ sảnh của tầng sâu = giữa khối đặc)
  useEffect(() => {
    const h = () => {
      if (archiveFloor() === 0) return;
      setArchiveFloor(0);
      hall.visible = true;
      EPOCH.clear();
      STATE.ci = STATE.cj = 1e9;
      refreshSign();
      useArchivePages.setState({ open: -1, floor: 0 });
    };
    window.addEventListener("world:unstuck", h);
    return () => window.removeEventListener("world:unstuck", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- đối tượng cảnh ổn định
  }, [hall]);

  // cửa hầm niêm phong: gõ (âm thanh + rung nhẹ)
  useEffect(
    () =>
      registerAction("archive-door", () => {
        sfx.knock();
        useWorld.getState().addShake(0.12);
      }),
    [],
  );

  // ───────────── đổi tầng qua giếng cầu thang (màn đen + tiếng bước xuống / lên thang) ─────────────
  /** chuyển ngay sang tầng f (đứng ở đầu cầu thang của cùng giếng); dùng cả cho bản dev (__archive.setFloor) */
  function goFloor(f: number, from?: [number, number], down = true) {
    const p = useWorld.getState().player;
    const st = from ?? stairsNear(p.x, p.z, 2);
    setArchiveFloor(f);
    hall.visible = archiveFloor() === 0;
    EPOCH.clear();
    if (st) {
      // xuống: tới chỗ "lên" (bên đợt thang đi lên của tầng dưới) — lên: tới chỗ "xuống"
      const s = stairsSpot(st[0], st[1], down);
      p.x = s.x;
      p.z = s.z;
    }
    STATE.ci = STATE.cj = 1e9;
    refreshSign();
    useArchivePages.setState({ open: -1, floor: archiveFloor() });
  }
  useEffect(() => {
    const busy = { on: false };
    const go = (dir: 1 | -1) => {
      if (busy.on) return;
      const p = useWorld.getState().player;
      const st = stairsNear(p.x, p.z, 1);
      const to = archiveFloor() + dir;
      if (!st || to < 0 || to > MAX_FLOOR) return;
      busy.on = true;
      const lang = useWorld.getState().lang;
      // màn đen toàn màn hình: cấu hình an toàn mờ chậm hơn (một lần tối / sáng, không chớp)
      const F = veilFadeMs(archiveProfile());
      const veil = document.createElement("div");
      Object.assign(veil.style, { position: "fixed", inset: "0", zIndex: "55", background: "#000", opacity: "0", transition: `opacity ${F}ms ease`, pointerEvents: "none", display: "grid", placeItems: "center" });
      const card = document.createElement("div");
      Object.assign(card.style, { color: "#d8d2c2", fontFamily: "'Noto Serif', 'Times New Roman', serif", fontSize: "22px", letterSpacing: "0.32em", textTransform: "uppercase", opacity: "0", transition: "opacity 600ms ease" });
      card.textContent = tt(lang, "archiveFloorCard", { n: to + 1 });
      veil.append(card);
      document.body.append(veil);
      requestAnimationFrame(() => (veil.style.opacity = "1"));
      // bước chân trên bậc bê tông (vang trong giếng)
      const timers = [
        setTimeout(() => {
          goFloor(to, st, dir > 0);
          card.style.opacity = "1";
          if (dir > 0) sfx.distant(0, 0.35 + 0.05 * to);
        }, F + 100),
        setTimeout(() => {
          card.style.opacity = "0";
          veil.style.opacity = "0";
        }, F + 2180),
        setTimeout(() => {
          veil.remove();
          busy.on = false;
        }, 2 * F + 2260),
      ];
      for (let k = 0; k < 9; k++) timers.push(setTimeout(() => sfx.footstep("stone", 2.2), 150 + k * 270));
      cleanup.push(() => {
        timers.forEach(clearTimeout);
        veil.remove();
      });
    };
    const cleanup: (() => void)[] = [];
    const offD = registerAction("archive-down", () => go(1));
    const offU = registerAction("archive-up", () => go(-1));
    return () => {
      offD();
      offU();
      cleanup.forEach((f) => f());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- goFloor dùng các đối tượng ổn định của cảnh
  }, []);

  // ───────────── đèn pin (ArchiveTorch) + probe nhân vật + sương theo độ sâu ─────────────
  const torchPower = useMemo(() => ({ v: 1 }), []);
  const reach = useMemo(() => (x: number, z: number, dx: number, dz: number, max: number) => cameraReach(x, z, x + dx * max, z + dz * max, epochOf, 0.05) * max, []);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const fog = useMemo(() => new THREE.FogExp2("#15130f", 0.085), []);
  const C = useMemo(
    () => ({
      litSky: new THREE.Color("#fff0dc"),
      litGnd: new THREE.Color("#4a3c2c"),
      darkSky: new THREE.Color("#4a5468"),
      darkGnd: new THREE.Color("#120f0c"),
      hallSky: new THREE.Color("#9fb6ff"),
      hallGnd: new THREE.Color("#3a2c22"),
      fogNear: new THREE.Color("#17140f"),
      fogDeep: new THREE.Color("#0b1016"),
      fogFloor: new THREE.Color("#060a0e"),
      probe: { k: 1 },
      zapAt: 0,
      hum: 0,
      // nhịp bước / thở của máy quay (giảm chuyển động: tắt)
      bob: 0,
      bobAmp: 0,
      lx: NaN,
      lz: NaN,
      calm: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
      // âm thanh môi trường
      acT: 0,
      dripAt: 8,
      rustleAt: 0,
      slamAt: 40,
    }),
    [],
  );
  useEffect(() => {
    // nền = màu sương (cùng một Color, đổi theo độ sâu) → mép cửa sổ ô (≈ 16 m) tan vào sương, không lộ khoảng trống
    const prevBg = scene.background;
    scene.fog = fog;
    scene.background = fog.color;
    return () => {
      if (scene.fog === fog) scene.fog = null;
      if (scene.background === fog.color) scene.background = prevBg;
    };
  }, [scene, fog]);

  useFrame((st, dt) => {
    const s = useWorld.getState();
    const p = s.player;
    const ci = Math.round(p.x / CELL);
    const cj = Math.round(p.z / CELL);
    if (ci !== STATE.ci || cj !== STATE.cj) rebuild(ci, cj);
    const time = st.clock.elapsedTime;
    const fl = archiveFloor();
    // độ sâu + tầng: sương dày + lạnh hơn (ánh sáng nướng tối / lạnh dần — lgTint trong shader, FT theo tầng)
    const depth = depth01(p.x, p.z);
    const lk = (1 - 0.5 * depth) * FT.y;
    fog.density = 0.085 + 0.035 * depth + 0.012 * fl;
    fog.color.lerpColors(C.fogNear, C.fogDeep, depth).lerp(C.fogFloor, Math.min(1, fl / 6));
    // đèn huỳnh quang chập chờn: texel của ô trong lưới ánh sáng (sàn, trần, tường, kệ, cửa của ô + mép ô kề) đổi cùng bóng
    // đèn. Cấu hình an toàn (mặc định): chỉ mờ dần chậm + tiếng rè và phụ đề khi một đợt hỏng bắt đầu gần người chơi; cấu hình
    // đầy đủ (bật "Ánh sáng chập chờn"): chớp tắt nhanh + tiếng tách khi bật lại.
    const prof = archiveProfile();
    const fp = flashPref();
    let here = 1;
    let zapD = 99;
    let buzzD = 99;
    let dirty = false;
    for (let k = 0; k < flick.n; k++) {
      const sd = flick.seed[k];
      const v = lampLevel(time, sd, prof, fp);
      const d = Math.hypot(flick.x[k] - p.x, flick.z[k] - p.z);
      if (d < HALF * 1.2) here = v;
      const bu = flickerBurst(time, sd) ? 1 : 0;
      if (bu && d < buzzD) buzzD = d;
      if (bu && !flick.burst[k] && prof === "safe" && d < 10) archiveCue("lamp", "\u26A1", tt(s.lang, "archiveCueLamp"), 15000);
      flick.burst[k] = bu;
      if (Math.abs(v - flick.last[k]) < 0.004) continue;
      if (prof === "full" && v > flick.last[k] + 0.3 && d < zapD) zapD = d;
      flick.last[k] = v;
      const o = flick.texel[k];
      grid.data[o] = grid.base[o] * v;
      grid.data[o + 1] = grid.base[o + 1] * v;
      dirty = true;
    }
    if (dirty) grid.tex.needsUpdate = true;
    if (zapD < 14 && time - C.zapAt > 0.09) {
      C.zapAt = time;
      sfx.zap(Math.max(0.15, 1 - zapD / 14));
    }
    // an toàn: đợt hỏng gần → tiếng rè thưa (≈ 1 lần / giây) thay cho chớp — tín hiệu không bằng hình
    if (prof === "safe" && buzzD < 12 && time - C.zapAt > 0.85 + Math.random() * 0.6) {
      C.zapAt = time;
      sfx.zap(0.12 + 0.3 * Math.max(0, 1 - buzzD / 12));
    }
    // probe nhân vật: khớp ô đang đứng (sáng / đèn hỏng / sảnh trăng)
    const h = hemi.current;
    const b = cellBits(ci, cj, epochOf);
    const hallNow = inHall(p.x, p.z);
    if (h) {
      const target = hallNow ? 0.9 : b & DARK ? 0.06 + 0.3 * floorLight(ci, cj, epochOf) : 1.2 * here;
      C.probe.k += (target - C.probe.k) * Math.min(1, dt * 3);
      h.intensity = C.probe.k * lk;
      // tiếng ù huỳnh quang 100 Hz theo đèn quanh chỗ đứng (ô tối: xa xăm)
      C.hum += ((hallNow ? 0.05 : b & DARK ? 0.25 * floorLight(ci, cj, epochOf) : here > 0.5 ? 0.85 : 0.1) * lk - C.hum) * Math.min(1, dt * 2);
      setHum(C.hum);
      h.color.lerp(hallNow ? C.hallSky : b & DARK ? C.darkSky : C.litSky, Math.min(1, dt * 3));
      h.groundColor.lerp(hallNow ? C.hallGnd : b & DARK ? C.darkGnd : C.litGnd, Math.min(1, dt * 3));
    }
    if (sky) sky.uniforms.uT.value = time;
    // gợn nước trôi chậm
    if (water.nt) water.nt.offset.set(time * 0.011, time * 0.007);

    // ── máy quay: nhịp bước (lắc dọc + nghiêng rất nhẹ) + thở khi đứng yên; tôn trọng "giảm chuyển động" ──
    const moved = Number.isFinite(C.lx) ? Math.hypot(p.x - C.lx, p.z - C.lz) : 0;
    C.lx = p.x;
    C.lz = p.z;
    if (!C.calm && moved < 1) {
      const sp = dt > 0 ? moved / dt : 0;
      C.bobAmp += ((sp > 0.4 ? Math.min(1, sp / 4) : 0) - C.bobAmp) * Math.min(1, dt * 6);
      C.bob += moved * 2.1; // ≈ một chu kỳ / 3 m (2 bước)
      const breathe = Math.sin(time * 1.6) * 0.012 * (1 - C.bobAmp);
      camera.position.y += Math.abs(Math.sin(C.bob)) * 0.045 * C.bobAmp - 0.02 * C.bobAmp + breathe;
      camera.rotateZ(Math.sin(C.bob) * 0.0055 * C.bobAmp);
    }

    // ── âm thanh môi trường (mỗi 0,25 s): vang bước chân theo độ rộng chỗ đứng, nước nhỏ giọt, giấy sột soạt, cửa sập xa ──
    C.acT -= dt;
    if (C.acT <= 0) {
      C.acT = 0.25;
      // độ mở: số ô mở trong 5 × 5 quanh chỗ đứng; tiếng vọng: quãng trống phía trước (hành lang dài → vọng trễ)
      let open = 0;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (cellBits(ci + di, cj + dj, epochOf) & OPEN) open++;
      const fx = -Math.sin(s.camYaw);
      const fz = -Math.cos(s.camYaw);
      const far = reach(p.x, p.z, fx, fz, 24);
      const big = hallNow ? 1 : open / 25;
      setStepAcoustics(0.06 + 0.22 * big + 0.04 * Math.min(fl, 5), far > 6 ? Math.min(0.14, (2 * far) / 343) : 0, far > 6 ? (0.1 + 0.2 * (far / 24)) * (0.6 + 0.4 * big) : 0);
      // nước nhỏ giọt quanh ô ngập
      let wet = 99;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (cellBits(ci + di, cj + dj, epochOf) & FLOOD) wet = Math.min(wet, Math.hypot(di, dj));
      if (wet < 3 && time > C.dripAt) {
        C.dripAt = time + 0.9 + Math.random() * 2.6;
        sfx.drip(Math.max(0.15, 1 - wet / 3) * (0.5 + Math.random() * 0.5));
      }
      // trang giấy gần: gió lùa làm giấy sột soạt (gợi ý có trang để nhặt)
      if (fl === 0 && time > C.rustleAt && pageNear(p.x, p.z, useArchivePages.getState().got, 5) >= 0) {
        C.rustleAt = time + 3 + Math.random() * 4;
        sfx.rustle(0.6);
      }
      // cửa thép sập ở đâu đó (thưa; tầng sâu dày hơn)
      if (time > C.slamAt) {
        C.slamAt = time + Math.max(25, 70 - fl * 8) + Math.random() * 40;
        if (time > 30) sfx.slam(0.35 + 0.08 * Math.min(fl, 5));
      }
    }
  });

  return (
    <group>
      <hemisphereLight ref={hemi} args={["#fff0dc", "#4a3c2c", 1.2]} />
      {insts.map((x, i) => (
        <primitive key={i} object={x.im} />
      ))}
      <primitive object={hall} />
      <primitive object={pools.im} />
      <primitive object={water.im} />
      <HallSconces hall={hall} />
      <ArchiveTorch quality={quality} reach={reach} power={torchPower} />
      <ArchivePages />
      <ArchiveGuide epochOf={epochOf} />
      <primitive object={plaque} />
      <primitive object={keypads.plate} />
      <primitive object={keypads.led} />
      <ArchiveEgress />
      <ArchiveKeypad epochOf={epochOf} />
      <RemotePlayers />
      <Player avatarFile={AVATAR_BY_ID[avatar]?.file} blocked={archiveBlockedNow} findNearby={archiveNearby} camClamp={clampCam} />
    </group>
  );
}

/** đèn tường sảnh (khớp vị trí đèn nướng L_sconce0..2 trong archive.blend): bóng đèn sợi đốt ấm + đế đồng */
const SCONCES: [number, number][] = [
  [1, 4.2],
  [-1, 11.4],
  [1, 18.6],
];
function HallSconces({ hall }: { hall: THREE.Object3D }) {
  const { bulb, base, geoB, geoP } = useMemo(
    () => ({
      bulb: new THREE.MeshStandardMaterial({ color: "#ffd9a8", emissive: new THREE.Color("#ffb46a"), emissiveIntensity: 6, roughness: 0.3 }),
      base: new THREE.MeshStandardMaterial({ color: "#3a2a18", metalness: 1, roughness: 0.35 }),
      geoB: new THREE.SphereGeometry(0.07, 16, 12),
      geoP: new THREE.CylinderGeometry(0.09, 0.11, 0.05, 20),
    }),
    [],
  );
  useEffect(
    () => () => {
      bulb.dispose();
      base.dispose();
      geoB.dispose();
      geoP.dispose();
    },
    [bulb, base, geoB, geoP],
  );
  // 3 đèn × (đế + bóng) = 2 InstancedMesh (2 lệnh vẽ thay vì 6)
  const { ims } = useMemo(() => {
    const a = new THREE.InstancedMesh(geoP, base, SCONCES.length);
    const b = new THREE.InstancedMesh(geoB, bulb, SCONCES.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
    const one = new THREE.Vector3(1, 1, 1);
    const pos = new THREE.Vector3();
    SCONCES.forEach(([sx, y], k) => {
      pos.set(sx * 2.97, 2.35, -y + HALL.dz);
      a.setMatrixAt(k, m.compose(pos, q, one));
      pos.x += -sx * 0.12;
      b.setMatrixAt(k, m.identity().setPosition(pos));
    });
    return { ims: [a, b] };
  }, [geoP, geoB, base, bulb]);
  // tầng sâu không có sảnh → ẩn theo sảnh
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (g.current) g.current.visible = hall.visible;
  });
  return (
    <group ref={g} name="perf:ar_sconce">
      {ims.map((o, k) => (
        <primitive key={k} object={o} />
      ))}
    </group>
  );
}

function clampCam(pos: THREE.Vector3, target: THREE.Vector3) {
  const t = cameraReach(target.x, target.z, pos.x, pos.z, epochOf);
  if (t < 1) {
    pos.x = target.x + (pos.x - target.x) * t;
    pos.z = target.z + (pos.z - target.z) * t;
  }
  pos.y = Math.min(pos.y, ceilingAt(pos.x, pos.z) - 0.3);
}

function archiveNearby(p: THREE.Vector3): Nearby | null {
  const lang = useWorld.getState().lang;
  const fl = archiveFloor();
  if (atExit(p.x, p.z, fl)) return { kind: "portal", id: "impossible", label: tt(lang, "archiveExit") };
  // giếng cầu thang: nửa phải (đầu đợt thang) xuống, nửa trái lên (tầng sâu)
  const stw = stairsNear(p.x, p.z, 1);
  if (stw) {
    const dn = stairsSpot(stw[0], stw[1], false);
    const up = stairsSpot(stw[0], stw[1], true);
    const dD = Math.hypot(p.x - dn.x, p.z - dn.z);
    const dU = Math.hypot(p.x - up.x, p.z - up.z);
    if (fl > 0 && dU < 0.9 && dU < dD) return { kind: "action", id: "archive-up", label: tt(lang, "archiveUp", { n: fl }) };
    if (fl < MAX_FLOOR && dD < 1.1) return { kind: "action", id: "archive-down", label: tt(lang, "archiveDown", { n: fl + 2 }) };
  }
  // trang "Hồi âm" trên sàn (chỉ tầng đầu)
  const got = useArchivePages.getState().got;
  if (fl === 0 && pageNear(p.x, p.z, got) >= 0) return { kind: "action", id: "archive-page", label: tt(lang, "archivePage", { n: pageCount(got) + 1 }) };
  // cửa niêm phong gần nhất: có bàn phím (chưa đối soát) → nhập mã; còn lại → gõ cửa
  const dr = nearSealedDoor(p.x, p.z, epochOf);
  if (dr) {
    if (isKeypadDoor(dr.i, dr.j, dr.d, fl, epochOf)) {
      const [ex, ez] = doorKey(dr.i, dr.j, dr.d);
      if (!useArchiveKeys.getState().solved.has(solvedKey(fl, ex, ez))) return { kind: "action", id: "archive-keypad", label: tt(lang, "archiveKeypad") };
    }
    return { kind: "action", id: "archive-door", label: tt(lang, "archiveSealed") };
  }
  return null;
}

useGLTF.preload(worldAsset(BASE + "archive.glb"));
useGLTF.preload(worldAsset(BASE + "archive_x.glb"));
