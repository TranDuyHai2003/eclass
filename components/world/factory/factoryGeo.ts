"use client";
/**
 * Hình khối thủ tục cho Bến Bình Lưu (giai đoạn 0 — chưa có model Blender, CDN đang tắt): mỗi họ công trình là MỘT hình gộp có
 * màu đỉnh → một InstancedMesh = một lệnh vẽ cho mọi bản sao. Tất cả dựng hướng Đông (+x, đầu ra ở mặt +x), quay theo hướng ô.
 * Vật liệu toon dùng chung dải sáng của game (fx/shaders GRADIENT) → hợp với viền mực (Ink) và chỉnh màu của các map khác.
 * Băng: mặt cao su có vạch chữ V cuộn theo thời gian MÔ PHỎNG (đứng khi tạm dừng), khung kim loại; ô thẳng + ô cua trái / phải.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GRADIENT } from "../fx/shaders";
import { hybridToon, lookU } from "./factoryLook";
import { modelU, trimTex } from "./factoryModels";

type Part = THREE.BufferGeometry;

/** tô một màu cho cả hình + đánh dấu "không phải mặt băng" (aBelt.x = −1) */
function paint(g: Part, color: THREE.ColorRepresentation, belt?: (x: number, y: number, z: number) => [number, number]): Part {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute("uv");
  const n = geo.attributes.position.count;
  const c = new THREE.Color(color);
  const col = new Float32Array(n * 3);
  const bu = new Float32Array(n * 2);
  const p = geo.attributes.position;
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
    const uv = belt ? belt(p.getX(i), p.getY(i), p.getZ(i)) : [-1, 0];
    bu[i * 2] = uv[0];
    bu[i * 2 + 1] = uv[1];
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aBelt", new THREE.BufferAttribute(bu, 2));
  return geo;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: THREE.ColorRepresentation) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, seg = 12) => paint(new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y, z), color);
function merge(parts: Part[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)!;
  g.computeBoundingSphere();
  parts.forEach((p) => p.dispose());
  return g;
}
/** mũi tên đầu ra (tam giác dẹt) trên mặt +x */
function outArrow(y: number, color = "#ffd27a", x = 0.3, s = 1): Part {
  const sh = new THREE.Shape();
  sh.moveTo(0.12 * s, 0);
  sh.lineTo(-0.06 * s, 0.1 * s);
  sh.lineTo(-0.06 * s, -0.1 * s);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false });
  g.rotateX(-Math.PI / 2).translate(x, y, 0);
  return paint(g, color);
}

// ───────────── băng ─────────────

const RUBBER_W = 0.76;
/** khung / ray / mạch nối của băng (Giai đoạn 1 — hình ảnh: ray thép trung tính, không còn vạch vàng mỗi ô) */
const BELT_FRAME = "#2c3242";
const BELT_RAIL = "#8d9ba6";
const BELT_SEAM = "#232836";
/** ô băng thẳng (đi +x) */
export function beltStraightGeo() {
  const surf = new THREE.PlaneGeometry(1, RUBBER_W, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.1, 0);
  return merge([
    paint(surf, "#ffffff", (x, _y, z) => [x + 0.5, (z + RUBBER_W / 2) / RUBBER_W]),
    box(1, 0.08, 0.9, 0, 0.04, 0, BELT_FRAME),
    box(1, 0.13, 0.07, 0, 0.11, 0.43, BELT_RAIL),
    box(1, 0.13, 0.07, 0, 0.11, -0.43, BELT_RAIL),
    box(0.04, 0.05, 0.9, -0.48, 0.05, 0, BELT_SEAM),
  ]);
}
/** vành khuyên phần tư quanh góc Q = (−0,5; +0,5): r ∈ [r0, r1], y ∈ [y0, y1] (đi vào từ Tây, rẽ PHẢI ra Nam) */
function arc(r0: number, r1: number, y0: number, y1: number, color: THREE.ColorRepresentation, seg = 10, belt = false, sides = true): Part {
  const pos: number[] = [];
  const P = (r: number, th: number, y: number) => [-0.5 + r * Math.sin(th), y, 0.5 - r * Math.cos(th)];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * (Math.PI / 2);
    const a1 = ((i + 1) / seg) * (Math.PI / 2);
    quad(P(r0, a0, y1), P(r1, a0, y1), P(r1, a1, y1), P(r0, a1, y1));
    if (!belt && sides) {
      quad(P(r1, a0, y1), P(r1, a0, y0), P(r1, a1, y0), P(r1, a1, y1));
      quad(P(r0, a1, y1), P(r0, a1, y0), P(r0, a0, y0), P(r0, a0, y1));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // mặt trên quay lên: đảo thứ tự nếu pháp tuyến âm
  const n = g.attributes.normal;
  if (n.getY(0) < 0) {
    const p = g.attributes.position.array as Float32Array;
    for (let i = 0; i < p.length; i += 9)
      for (let k = 0; k < 3; k++) {
        const t = p[i + 3 + k];
        p[i + 3 + k] = p[i + 6 + k];
        p[i + 6 + k] = t;
      }
    g.computeVertexNormals();
  }
  return paint(g, color, belt ? (x, _y, z) => {
    const dx = x + 0.5;
    const dz = 0.5 - z;
    return [10 + Math.atan2(dx, dz) / (Math.PI / 2), (Math.hypot(dx, dz) - (0.5 - RUBBER_W / 2)) / RUBBER_W];
  } : undefined);
}
/** ô cua: đi vào +x, rẽ phải (ra +z) — `left` = rẽ trái (ra −z, lật trục z) */
export function beltCurveGeo(left: boolean) {
  const r0 = 0.5 - RUBBER_W / 2;
  const r1 = 0.5 + RUBBER_W / 2;
  const g = merge([
    arc(r0, r1, 0.1, 0.1, "#ffffff", 12, true),
    arc(0.06, 0.95, 0.0, 0.08, BELT_FRAME, 10),
    arc(0.9, 0.97, 0.04, 0.17, BELT_RAIL, 10),
    arc(0.04, 0.1, 0.04, 0.17, BELT_RAIL, 6),
  ]);
  return left ? flipZ(g) : g;
}
/** lật trục z (cua phải → cua trái), giữ mặt quay ra ngoài */
function flipZ(g: THREE.BufferGeometry) {
  g.scale(1, 1, -1);
  const p = g.attributes.position.array as Float32Array;
  const others = ["color", "aBelt"].map((k) => g.getAttribute(k) as THREE.BufferAttribute);
  for (let i = 0; i < p.length / 3; i += 3) {
    // đảo đỉnh 2 ↔ 3 của mỗi tam giác
    for (const a of [g.attributes.position as THREE.BufferAttribute, ...others]) {
      const s = a.itemSize;
      const arr = a.array as Float32Array;
      for (let k = 0; k < s; k++) {
        const t = arr[(i + 1) * s + k];
        arr[(i + 1) * s + k] = arr[(i + 2) * s + k];
        arr[(i + 2) * s + k] = t;
      }
    }
  }
  g.computeVertexNormals();
  return g;
}

/**
 * LOD xa của băng (giai đoạn 1): chỉ mặt trên — dải cao su phẳng, màu gần màu cảm nhận của bản gần từ xa (cao su + vạch V) để không
 * loé khi đổi LOD — + hai ray. 6 tam giác (thẳng) / 36 (cua) thay cho 50 / 180.
 */
const RUBBER_FAR = new THREE.Color().setRGB(0.15, 0.16, 0.21);
export function beltFarGeo(kind: "s" | "l" | "r") {
  if (kind === "s") {
    const flat = (w: number, d: number, y: number, z: number, c: THREE.ColorRepresentation) => paint(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(0, y, z), c);
    return merge([flat(1, RUBBER_W + 0.04, 0.1, 0, RUBBER_FAR), flat(1, 0.07, 0.175, 0.43, BELT_RAIL), flat(1, 0.07, 0.175, -0.43, BELT_RAIL)]);
  }
  const r0 = 0.5 - RUBBER_W / 2 - 0.02;
  const r1 = 0.5 + RUBBER_W / 2 + 0.02;
  const g = merge([arc(r0, r1, 0.1, 0.1, RUBBER_FAR, 6, false, false), arc(0.9, 0.97, 0.04, 0.175, BELT_RAIL, 6, false, false), arc(0.04, 0.1, 0.04, 0.175, BELT_RAIL, 3, false, false)]);
  return kind === "l" ? flipZ(g) : g;
}

/** đồng hồ cuộn băng (giây mô phỏng × tốc độ băng 1 ô / s) */
export const beltClock = { value: 0 };

/**
 * Vật liệu băng: toon lai (factoryLook.hybridToon) + mặt cao su có gân ngang mảnh và MỘT chữ V mỗi ô, tương phản thấp (sáng hơn
 * cao su, tối hơn mọi món hàng → món luôn nổi trên băng), cuộn theo đồng hồ mô phỏng beltClock (đứng khi tạm dừng). Xa (ô nhỏ trên
 * màn) thì gân + chữ V mờ dần theo fwidth (không răng cưa / nhấp nháy khi phóng).
 */
export function beltMaterial() {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBeltT = beltClock;
    // art lượt 2: ô cao su vẽ tay của atlas trim (ô 4: gân đúc + vệt mòn) thay gân thủ tục khi đã nạp
    sh.uniforms.uTrim = trimTex;
    sh.uniforms.uTrimOn = modelU.uTrimOn;
    // lượt "Sống động": nhịp sáng chạy dọc băng đang có hàng (cờ trong instanceColor.r, xem FactoryRender.setColors)
    sh.uniforms.uNight = lookU.uNight;
    sh.uniforms.uLedB = lookU.uLed;
    sh.uniforms.uMotion = lookU.uMotion;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aBelt; varying vec2 vBelt; varying float vFlow; varying float vAlong0;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBelt = aBelt;")
      .replace(
        "#include <color_vertex>",
        `#include <color_vertex>
vFlow = 0.0;
vAlong0 = 0.0;
#ifdef USE_INSTANCING_COLOR
// cờ "đoạn đang chạy" = instanceColor.r + 2 → giải mã, trả màu gốc
if (instanceColor.r > 1.5) { vFlow = 1.0; vColor.r *= (instanceColor.r - 2.0) / instanceColor.r; }
#endif
#ifdef USE_INSTANCING
{
  // toạ độ DỌC băng liên tục qua các ô thẳng cùng hàng: gốc bản sao chiếu lên hướng +x của bản sao
  vec3 io = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec2 dx = normalize((modelMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xz);
  vAlong0 = dot(io.xz, dx);
}
#endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uBeltT; uniform sampler2D uTrim; uniform float uTrimOn; uniform float uNight; uniform vec3 uLedB; uniform float uMotion; varying vec2 vBelt; varying float vFlow; varying float vAlong0;\nfloat flPulse = 0.0;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += uLedB * flPulse;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
if (vBelt.x >= 0.0) {
  if (vFlow > 0.5) {
    // nhịp sáng: một "đốm" ngọc bạc hà dài ~0,6 ô chạy cùng tốc độ băng, mỗi 3 ô — đọc được ở góc xây toàn đảo (ô ~25 px); gần thì
    // nhạt (đã thấy từng món); đêm sáng hơn (đèn băng ca đêm). Giảm chuyển động → dải sáng đứng, mờ.
    float vv = clamp(vBelt.y, 0.0, 1.0);
    float farK = smoothstep(0.03, 0.16, fwidth(vBelt.x));
    float along = vAlong0 + (vBelt.x > 9.5 ? fract(vBelt.x) : vBelt.x) - 0.5;
    float ph = fract((along - uBeltT) / 3.0);
    float head = smoothstep(0.0, 0.035, ph) * (1.0 - smoothstep(0.035, 0.22, ph));
    float lane = smoothstep(0.08, 0.3, vv) * smoothstep(0.08, 0.3, 1.0 - vv);
    float pk = uMotion > 0.5 ? head : 0.3;
    flPulse = pk * lane * (0.22 + 0.5 * farK) * (1.0 + 0.9 * uNight);
  }
  float v = clamp(vBelt.y, 0.0, 1.0);
  float pxu = fwidth(vBelt.x);
  float near = 1.0 - smoothstep(0.05, 0.22, pxu);
  float edge = smoothstep(0.0, 0.07, v) * smoothstep(0.0, 0.07, 1.0 - v);
  vec3 rubber = mix(vec3(0.07, 0.075, 0.1), vec3(0.15, 0.16, 0.21), edge);
  // gân ngang đúc trên cao su (8 / ô), trôi cùng băng — có atlas trim: ô cao su vẽ tay (gân + mòn), textureGrad theo toạ độ chưa fract
  vec2 rp = vec2(v * 0.76, vBelt.x - uBeltT);
  if (uTrimOn > 0.5) {
    vec2 f = clamp(fract(rp), 0.015, 0.985);
    float rt = dot(textureGrad(uTrim, (vec2(0.0, 1.0) + f) * 0.25, dFdx(rp) * 0.25, dFdy(rp) * 0.25).rgb, vec3(0.3333));
    rubber *= mix(1.0, 1.0 + (rt - 0.5) * 1.1, near);
  } else {
    float rib = abs(fract((vBelt.x - uBeltT) * 8.0) - 0.5);
    rubber *= 1.0 - 0.14 * (1.0 - smoothstep(0.12, 0.22, rib)) * near;
  }
  // một chữ V mỗi ô, nét mảnh, màu đồng xám (không còn vàng chói)
  // cua (vBelt.x ≥ 9,5): chữ V ít xiên + mờ hơn — tham số cung không đều theo bán kính
  bool curve = vBelt.x > 9.5;
  float k = fract(vBelt.x + abs(v - 0.5) * (curve ? 0.25 : 0.62) - uBeltT);
  float aa = max(pxu * 1.5, 0.012);
  float chev = smoothstep(0.0, aa, k) * (1.0 - smoothstep(0.1, 0.1 + aa, k));
  chev *= smoothstep(0.1, 0.22, v) * smoothstep(0.1, 0.22, 1.0 - v) * mix(0.35, 1.0, near) * (curve ? 0.6 : 1.0);
  diffuseColor.rgb = mix(rubber, vec3(0.5, 0.44, 0.33), chev * 0.75) * vColor.rgb;
}`,
      );
    // cao su nhám, ray / khung thép hơi bóng
    hybridToon(sh, { pbr: "vBelt.x >= 0.0 ? vec2(0.85, 0.18) : vec2(0.4, 0.6)", focus: "inst" });
  };
  m.customProgramCacheKey = () => "factory-belt-v4";
  return m;
}

// ───────────── công trình ─────────────

/** họ giai đoạn 0 (có hình thủ tục chi tiết) */
export type FamKey0 = "crateSrc" | "sandSrc" | "press" | "assemble" | "split" | "chest" | "sink";
/**
 * Họ giai đoạn 1: hình chính là model Blender (factoryModels.ts); ở đây chỉ có hình THAY THẾ đơn giản (khi GLB chưa tải / lỗi) để
 * cảnh không bao giờ thiếu công trình. Kè / cỏ mép nước chưa có loại thực thể trong lõi (chuẩn bị sẵn).
 */
export type FamKey1 =
  | "fuser"
  | "inserter"
  | "filterInserter"
  | "longInserter"
  | "tunnel"
  | "bridgeHead"
  | "bridgeSpan"
  | "windStation"
  | "waterWheel"
  | "pole"
  | "terraceWall"
  | "terraceWallOuter"
  | "terraceWallInner"
  | "mooringReeds"
  | "crack"
  | "tunnelExit";
export type FamKey = FamKey0 | FamKey1;

/** hình thay thế giai đoạn 1: [màu thân, cao, màu nhấn] */
const P1: Record<FamKey1, [string, number, string]> = {
  fuser: ["#6f8fb0", 0.7, "#e8ddc5"],
  inserter: ["#345e58", 0.5, "#ffd27a"],
  filterInserter: ["#345e58", 0.5, "#ff7a6b"],
  longInserter: ["#345e58", 0.6, "#ffd27a"],
  tunnel: ["#8d99a2", 0.4, "#2f3850"],
  bridgeHead: ["#80604a", 0.7, "#ffd27a"],
  bridgeSpan: ["#80604a", 0.74, "#80604a"],
  windStation: ["#e8ddc5", 1.6, "#345e58"],
  waterWheel: ["#80604a", 0.9, "#345e58"],
  pole: ["#8d99a2", 1.5, "#e8ddc5"],
  terraceWall: ["#8d99a2", 0.65, "#6e7a83"],
  terraceWallOuter: ["#8d99a2", 0.65, "#6e7a83"],
  terraceWallInner: ["#8d99a2", 0.65, "#6e7a83"],
  mooringReeds: ["#80604a", 0.8, "#7fae5a"],
  crack: ["#8fa6c9", 0.9, "#e9b85d"],
  tunnelExit: ["#8d99a2", 0.4, "#2f3850"],
};
function p1Geo(k: FamKey1): THREE.BufferGeometry {
  const [c, h, a] = P1[k];
  if (k === "pole") return merge([box(0.4, 0.08, 0.4, 0, 0.04, 0, "#5b6378"), cyl(0.06, 0.08, h, 0, h / 2, 0, c, 8), box(0.46, 0.06, 0.08, 0, h - 0.1, 0, a), outArrow(0.1, "#ffd27a", 0.42)]);
  if (k === "bridgeSpan") return merge([box(1, 0.08, 0.8, 0, h - 0.04, 0, c), box(1, 0.1, 0.05, 0, h + 0.05, 0.38, a), box(1, 0.1, 0.05, 0, h + 0.05, -0.38, a)]);
  return merge([
    box(0.9, 0.08, 0.9, 0, 0.04, 0, "#5b6378"),
    box(0.7, h - 0.1, 0.7, -0.04, 0.08 + (h - 0.1) / 2, 0, c),
    cyl(0.12, 0.12, 0.12, -0.04, h + 0.04, 0, a, 10),
    outArrow(0.1, "#ffd27a", 0.42),
  ]);
}
function p1FarGeo(k: FamKey1): THREE.BufferGeometry {
  const [c, h] = P1[k];
  if (k === "bridgeSpan") return merge([boxNB(1, 0.08, 0.8, 0, h - 0.04, 0, c)]);
  return merge([boxNB(0.7, h, 0.7, -0.04, h / 2, 0, c)]);
}

export function famGeo(k: FamKey): THREE.BufferGeometry {
  switch (k) {
    case "crateSrc":
      // kho hàng: nhà mái dốc, cửa cuốn phía đầu ra, chồng kiện trên nóc
      return merge([
        box(0.9, 0.08, 0.9, 0, 0.04, 0, "#5b6378"),
        box(0.78, 0.5, 0.8, -0.02, 0.33, 0, "#e8d7b8"),
        paint(new THREE.CylinderGeometry(0.47, 0.47, 0.84, 3, 1).rotateX(-Math.PI / 2).scale(0.95, 0.5, 1).translate(-0.02, 0.66, 0), "#c8573f"),
        box(0.04, 0.32, 0.5, 0.38, 0.26, 0, "#4a5168"),
        box(0.18, 0.16, 0.18, -0.2, 0.9, 0.18, "#c98a4b"),
        box(0.16, 0.14, 0.16, -0.16, 0.9, -0.12, "#b5763d"),
        outArrow(0.1, "#ffd27a", 0.42),
      ]);
    case "sandSrc":
      // mỏ cát: phễu gốm trên chân cột, đống cát
      return merge([
        box(0.9, 0.08, 0.9, 0, 0.04, 0, "#5b6378"),
        cyl(0.36, 0.42, 0.18, -0.04, 0.17, 0, "#e9cf86", 14),
        cyl(0.08, 0.08, 0.5, -0.24, 0.4, -0.24, "#566079", 6),
        cyl(0.08, 0.08, 0.5, -0.24, 0.4, 0.24, "#566079", 6),
        cyl(0.4, 0.12, 0.42, -0.06, 0.82, 0, "#3fa7b5", 14),
        cyl(0.42, 0.4, 0.08, -0.06, 1.06, 0, "#2c7f8c", 14),
        paint(new THREE.ConeGeometry(0.3, 0.24, 10).translate(-0.06, 0.32, 0), "#f1d98a"),
        outArrow(0.1, "#ffd27a", 0.42),
      ]);
    case "press":
      // lò ép: thân hộp, pít-tông trên nóc, ống khói gốm
      return merge([
        box(0.9, 0.08, 0.9, 0, 0.04, 0, "#5b6378"),
        box(0.8, 0.46, 0.8, 0, 0.31, 0, "#8fa6c9"),
        box(0.82, 0.06, 0.82, 0, 0.56, 0, "#5f7296"),
        cyl(0.2, 0.2, 0.22, 0.04, 0.7, 0, "#d9dfe9", 14),
        cyl(0.11, 0.11, 0.1, 0.04, 0.86, 0, "#ff9f6e", 12),
        cyl(0.07, 0.09, 0.42, -0.26, 0.78, 0.26, "#c8573f", 8),
        box(0.04, 0.24, 0.36, 0.41, 0.28, 0, "#2f3850"),
        outArrow(0.1, "#ffd27a", 0.42),
      ]);
    case "assemble":
      // máy lắp: thân thấp, vòm gốm men ngọc, cánh tay nhỏ
      return merge([
        box(0.9, 0.08, 0.9, 0, 0.04, 0, "#5b6378"),
        box(0.82, 0.3, 0.82, 0, 0.23, 0, "#e6e1d3"),
        paint(new THREE.SphereGeometry(0.34, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(-0.04, 0.38, 0), "#4fc3a1"),
        cyl(0.05, 0.05, 0.34, 0.24, 0.55, -0.24, "#5f7296", 6),
        box(0.24, 0.05, 0.05, 0.16, 0.72, -0.24, "#5f7296"),
        box(0.04, 0.18, 0.36, 0.41, 0.2, 0, "#2f3850"),
        outArrow(0.1, "#ffd27a", 0.42),
      ]);
    case "split":
      // bộ chia: đế thấp + ba mũi tên (trái / trước / phải)
      return merge([
        box(0.9, 0.1, 0.9, 0, 0.05, 0, "#475066"),
        cyl(0.26, 0.3, 0.16, 0, 0.18, 0, "#ffb85c", 6),
        outArrow(0.27, "#fff2c8", 0.22, 1.1),
        paint(outArrow(0.27, "#fff2c8", 0.22, 1.1).rotateY(Math.PI / 2), "#fff2c8"),
        paint(outArrow(0.27, "#fff2c8", 0.22, 1.1).rotateY(-Math.PI / 2), "#fff2c8"),
        box(0.2, 0.08, 0.5, -0.36, 0.12, 0, "#ffcf6b"),
      ]);
    case "chest":
      return merge([
        box(0.9, 0.08, 0.9, 0, 0.04, 0, "#5b6378"),
        box(0.74, 0.44, 0.74, 0, 0.3, 0, "#b98552"),
        box(0.76, 0.05, 0.76, 0, 0.5, 0, "#7c5a3a"),
        box(0.76, 0.05, 0.76, 0, 0.18, 0, "#7c5a3a"),
        outArrow(0.1, "#ffd27a", 0.42),
      ]);
    case "sink":
      // bến: sàn gỗ, cột cẩu, cờ hiệu
      return merge([
        box(0.96, 0.12, 0.96, 0, 0.06, 0, "#a77a52"),
        box(0.96, 0.03, 0.08, 0, 0.13, -0.3, "#8a6040"),
        box(0.96, 0.03, 0.08, 0, 0.13, 0.3, "#8a6040"),
        cyl(0.05, 0.06, 1.1, 0.3, 0.66, 0.3, "#566079", 8),
        box(0.5, 0.05, 0.05, 0.1, 1.18, 0.3, "#566079"),
        box(0.02, 0.22, 0.02, -0.12, 1.06, 0.3, "#2f3850"),
        box(0.02, 0.22, 0.3, 0.3, 1.0, 0.46, "#ff7a6b"),
        cyl(0.07, 0.07, 0.36, -0.36, 0.3, -0.36, "#3b4258", 8),
        cyl(0.07, 0.07, 0.36, 0.36, 0.3, -0.36, "#3b4258", 8),
      ]);
    default:
      return p1Geo(k);
  }
}

/** hộp bỏ mặt đáy (LOD xa: không bao giờ thấy đáy) — 10 tam giác */
function boxNB(w: number, h: number, d: number, x: number, y: number, z: number, color: THREE.ColorRepresentation): Part {
  const src = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal"]) {
    const a = src.getAttribute(name) as THREE.BufferAttribute;
    const arr = a.array as Float32Array;
    // thứ tự mặt của BoxGeometry: +x, −x, +y, −y, +z, −z (6 đỉnh / mặt) → bỏ đỉnh 18…23
    const out = new Float32Array(arr.length - 6 * 3);
    out.set(arr.subarray(0, 18 * 3));
    out.set(arr.subarray(24 * 3), 18 * 3);
    g.setAttribute(name, new THREE.BufferAttribute(out, 3));
  }
  src.dispose();
  return paint(g, color);
}

/**
 * LOD xa của công trình (giai đoạn 1): vài khối hộp cùng bố cục + màu chủ đạo của bản gần (≈ 30–40 tam giác thay cho 200–400).
 * Chỉ dùng khi một ô còn ≲ 10 px trên màn — ở cỡ đó chi tiết trụ / mũi tên không còn đọc được.
 */
export function famFarGeo(k: FamKey): THREE.BufferGeometry {
  const base = boxNB(0.9, 0.08, 0.9, 0, 0.04, 0, "#5b6378");
  switch (k) {
    case "crateSrc":
      return merge([base, boxNB(0.78, 0.5, 0.8, -0.02, 0.33, 0, "#e8d7b8"), boxNB(0.84, 0.16, 0.84, -0.02, 0.66, 0, "#c8573f"), boxNB(0.18, 0.16, 0.18, -0.2, 0.82, 0.18, "#c98a4b")]);
    case "sandSrc":
      return merge([base, boxNB(0.66, 0.18, 0.66, -0.04, 0.17, 0, "#e9cf86"), boxNB(0.56, 0.42, 0.56, -0.06, 0.82, 0, "#3fa7b5"), boxNB(0.7, 0.08, 0.7, -0.06, 1.06, 0, "#2c7f8c"), boxNB(0.12, 0.5, 0.6, -0.24, 0.4, 0, "#566079")]);
    case "press":
      return merge([base, boxNB(0.82, 0.52, 0.82, 0, 0.32, 0, "#8fa6c9"), boxNB(0.36, 0.22, 0.36, 0.04, 0.69, 0, "#d9dfe9"), boxNB(0.14, 0.42, 0.14, -0.26, 0.78, 0.26, "#c8573f")]);
    case "assemble":
      return merge([base, boxNB(0.82, 0.3, 0.82, 0, 0.23, 0, "#e6e1d3"), boxNB(0.56, 0.22, 0.56, -0.04, 0.49, 0, "#4fc3a1")]);
    case "split":
      return merge([boxNB(0.9, 0.1, 0.9, 0, 0.05, 0, "#475066"), boxNB(0.48, 0.16, 0.48, 0, 0.18, 0, "#ffb85c")]);
    case "chest":
      return merge([base, boxNB(0.76, 0.46, 0.76, 0, 0.3, 0, "#b98552")]);
    case "sink":
      return merge([boxNB(0.96, 0.12, 0.96, 0, 0.06, 0, "#a77a52"), boxNB(0.1, 1.1, 0.1, 0.3, 0.66, 0.3, "#566079"), boxNB(0.04, 0.22, 0.3, 0.3, 1.0, 0.46, "#ff7a6b")]);
    default:
      return p1FarGeo(k);
  }
}

/** đèn trạng thái: bản gần (cầu) và bản xa (bát diện, 8 tam giác) */
export const lampGeo = () => new THREE.SphereGeometry(0.09, 10, 8);
export const lampFarGeo = () => new THREE.OctahedronGeometry(0.09, 0);

// ───────────── món hàng ─────────────

/** hình món (đặt tâm ở y = 0, đáy ≈ −0,1) */
export function itemGeo(item: number): THREE.BufferGeometry {
  switch (item) {
    case 1:
      return merge([box(0.24, 0.2, 0.24, 0, 0, 0, "#c98a4b"), box(0.25, 0.04, 0.25, 0, 0.05, 0, "#e8b77b")]);
    case 2:
      return merge([paint(new THREE.IcosahedronGeometry(0.13, 0).scale(1, 0.6, 1), "#f1d98a")]);
    case 3:
      return merge([cyl(0.08, 0.08, 0.22, 0, 0, 0, "#7fd6ff", 10), cyl(0.085, 0.085, 0.04, 0, 0.09, 0, "#d8f4ff", 10)]);
    default:
      return merge([cyl(0.09, 0.09, 0.16, 0, 0, 0, "#5ce0a4", 12), cyl(0.1, 0.1, 0.05, 0, 0.09, 0, "#ffffff", 12), cyl(0.1, 0.1, 0.05, 0, -0.09, 0, "#ffffff", 12)]);
  }
}

/** LOD xa của món: một ô vuông nằm (2 tam giác) — màu theo loại món (thuộc tính aCol) */
export function itemFarGeo() {
  return merge([paint(new THREE.PlaneGeometry(0.32, 0.32).rotateX(-Math.PI / 2).translate(0, 0.1, 0), "#ffffff")]);
}
/** màu đại diện của từng loại món (bản xa) */
export const ITEM_FAR_COL = ["#c98a4b", "#f1d98a", "#7fd6ff", "#5ce0a4"].map((c) => new THREE.Color(c));

/**
 * Vật liệu món: thay vì ma trận 4×4 mỗi bản sao (64 byte / món / khung), chỉ đẩy độ dời (aOff, 12 byte) — món không xoay.
 * `far` = thêm màu theo bản sao (aCol) cho LOD xa (một lệnh vẽ cho mọi loại món).
 */
export function itemMaterial(far: boolean) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
attribute vec3 aOff;${far ? " attribute vec3 aCol;" : ""}`)
      .replace(
        "#include <begin_vertex>",
        far
          ? `#include <begin_vertex>
transformed += aOff;`
          : // Lượt Vui: món nảy nhẹ khi lăn qua con lăn (2 nhịp / ô, theo VỊ TRÍ → món đứng yên khi tắc thì không nảy) + nghiêng theo nhịp
            `#include <begin_vertex>
{
  float ph = (aOff.x + aOff.z) * 6.2831853;
  float hop = abs(sin(ph));
  transformed.y *= 1.0 - 0.06 * (1.0 - hop);
  transformed.xz *= 1.0 + 0.03 * (1.0 - hop);
  transformed.y += 0.022 * hop;
}
transformed += aOff;`,
      )
      .replace("#include <color_vertex>", far ? `#include <color_vertex>
vColor.rgb *= aCol;` : "#include <color_vertex>");
    hybridToon(sh, { pbr: "vec2(0.45, 0.55)", focus: "off" });
  };
  m.customProgramCacheKey = () => (far ? "factory-item-far-v2" : "factory-item-v3");
  return m;
}

export function toonVC(focus = false) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT });
  m.onBeforeCompile = (sh) => hybridToon(sh, { pbr: "vec2(0.55, 0.45)", focus: focus ? "inst" : "none" });
  m.customProgramCacheKey = () => (focus ? "factory-vc-focus" : "factory-vc");
  return m;
}

// ───────────── đảo ─────────────

/**
 * Đất GỘP (giai đoạn 1): thay ~W×H hộp (12 tam giác / ô) bằng hình chữ nhật tham lam cho mặt trên + vách chỉ ở mép đất / nước.
 * Đảo chữ nhật = 10 tam giác bất kể cỡ. Mặt sàn (tấm, mạch, mép kè, lưới khi xây, bóng tiếp xúc) vẽ trong factoryLook.floorMaterial.
 * Toạ độ: ô (x, y) chiếm [x − W/2, x + 1 − W/2] × [y − H/2, …]; mặt trên y = 0, vách xuống −0,7.
 */
export function landMergedGeo(W: number, H: number, land: Uint8Array, top: string, side: string) {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const ct = new THREE.Color(top);
  const cs = new THREE.Color(side);
  const hw = W / 2;
  const hh = H / 2;
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], cc: THREE.Color) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) {
      nor.push(n[0], n[1], n[2]);
      col.push(cc.r, cc.g, cc.b);
    }
  };
  const isLand = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && land[y * W + x] !== 0;
  // mặt trên: hình chữ nhật tham lam
  const used = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!isLand(x, y) || used[y * W + x]) continue;
      let x1 = x;
      while (x1 + 1 < W && isLand(x1 + 1, y) && !used[y * W + x1 + 1]) x1++;
      let y1 = y;
      for (;;) {
        if (y1 + 1 >= H) break;
        let ok = true;
        for (let k = x; k <= x1 && ok; k++) if (!isLand(k, y1 + 1) || used[(y1 + 1) * W + k]) ok = false;
        if (!ok) break;
        y1++;
      }
      for (let yy = y; yy <= y1; yy++) for (let k = x; k <= x1; k++) used[yy * W + k] = 1;
      const X0 = x - hw;
      const X1 = x1 + 1 - hw;
      const Z0 = y - hh;
      const Z1 = y1 + 1 - hh;
      quad([X0, 0, Z0], [X0, 0, Z1], [X1, 0, Z1], [X1, 0, Z0], [0, 1, 0], ct);
    }
  // vách: chỉ cạnh giáp nước / mép lưới, gộp theo đoạn liền
  const B = -0.7;
  for (let y = 0; y < H; y++) {
    // bắc (−z) và nam (+z)
    for (const s of [-1, 1]) {
      let x = 0;
      while (x < W) {
        if (!isLand(x, y) || isLand(x, y + s)) {
          x++;
          continue;
        }
        let x1 = x;
        while (x1 + 1 < W && isLand(x1 + 1, y) && !isLand(x1 + 1, y + s)) x1++;
        const z = (s < 0 ? y : y + 1) - hh;
        const X0 = x - hw;
        const X1 = x1 + 1 - hw;
        if (s < 0) quad([X1, 0, z], [X1, B, z], [X0, B, z], [X0, 0, z], [0, 0, -1], cs);
        else quad([X0, 0, z], [X0, B, z], [X1, B, z], [X1, 0, z], [0, 0, 1], cs);
        x = x1 + 1;
      }
    }
  }
  for (let x = 0; x < W; x++) {
    // tây (−x) và đông (+x)
    for (const s of [-1, 1]) {
      let y = 0;
      while (y < H) {
        if (!isLand(x, y) || isLand(x + s, y)) {
          y++;
          continue;
        }
        let y1 = y;
        while (y1 + 1 < H && isLand(x, y1 + 1) && !isLand(x + s, y1 + 1)) y1++;
        const X = (s < 0 ? x : x + 1) - hw;
        const Z0 = y - hh;
        const Z1 = y1 + 1 - hh;
        if (s < 0) quad([X, 0, Z0], [X, B, Z0], [X, B, Z1], [X, 0, Z1], [-1, 0, 0], cs);
        else quad([X, 0, Z1], [X, B, Z1], [X, B, Z0], [X, 0, Z0], [1, 0, 0], cs);
        y = y1 + 1;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
