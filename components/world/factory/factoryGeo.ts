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
/** ô băng thẳng (đi +x) */
export function beltStraightGeo() {
  const surf = new THREE.PlaneGeometry(1, RUBBER_W, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.1, 0);
  return merge([
    paint(surf, "#ffffff", (x, _y, z) => [x + 0.5, (z + RUBBER_W / 2) / RUBBER_W]),
    box(1, 0.08, 0.9, 0, 0.04, 0, "#3b4258"),
    box(1, 0.13, 0.07, 0, 0.11, 0.43, "#7fa7b8"),
    box(1, 0.13, 0.07, 0, 0.11, -0.43, "#7fa7b8"),
    box(0.06, 0.05, 0.9, -0.47, 0.05, 0, "#ffcf6b"),
  ]);
}
/** vành khuyên phần tư quanh góc Q = (−0,5; +0,5): r ∈ [r0, r1], y ∈ [y0, y1] (đi vào từ Tây, rẽ PHẢI ra Nam) */
function arc(r0: number, r1: number, y0: number, y1: number, color: string, seg = 10, belt = false): Part {
  const pos: number[] = [];
  const P = (r: number, th: number, y: number) => [-0.5 + r * Math.sin(th), y, 0.5 - r * Math.cos(th)];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * (Math.PI / 2);
    const a1 = ((i + 1) / seg) * (Math.PI / 2);
    quad(P(r0, a0, y1), P(r1, a0, y1), P(r1, a1, y1), P(r0, a1, y1));
    if (!belt) {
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
    return [Math.atan2(dx, dz) / (Math.PI / 2), (Math.hypot(dx, dz) - (0.5 - RUBBER_W / 2)) / RUBBER_W];
  } : undefined);
}
/** ô cua: đi vào +x, rẽ phải (ra +z) — `left` = rẽ trái (ra −z, lật trục z) */
export function beltCurveGeo(left: boolean) {
  const r0 = 0.5 - RUBBER_W / 2;
  const r1 = 0.5 + RUBBER_W / 2;
  const g = merge([
    arc(r0, r1, 0.1, 0.1, "#ffffff", 12, true),
    arc(0.06, 0.95, 0.0, 0.08, "#3b4258", 10),
    arc(0.9, 0.97, 0.04, 0.17, "#7fa7b8", 10),
    arc(0.04, 0.1, 0.04, 0.17, "#7fa7b8", 6),
  ]);
  if (left) {
    g.scale(1, 1, -1);
    const p = g.attributes.position.array as Float32Array;
    const others = ["color", "aBelt"].map((k) => g.getAttribute(k) as THREE.BufferAttribute);
    for (let i = 0; i < p.length / 3; i += 3) {
      // đảo đỉnh 2 ↔ 3 của mỗi tam giác (giữ mặt quay ra ngoài)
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
  }
  return g;
}

/** đồng hồ cuộn băng (giây mô phỏng × tốc độ băng 1 ô / s) */
export const beltClock = { value: 0 };

/** vật liệu băng: toon + vạch chữ V cuộn theo beltClock (aBelt.x ≥ 0 = mặt cao su) */
export function beltMaterial() {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBeltT = beltClock;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aBelt; varying vec2 vBelt;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBelt = aBelt;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uBeltT; varying vec2 vBelt;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
if (vBelt.x >= 0.0) {
  float v = clamp(vBelt.y, 0.0, 1.0);
  float k = fract(vBelt.x * 3.0 + abs(v - 0.5) * 1.3 - uBeltT * 3.0);
  float chev = smoothstep(0.0, 0.05, k) * (1.0 - smoothstep(0.26, 0.31, k));
  float edge = smoothstep(0.0, 0.08, v) * smoothstep(0.0, 0.08, 1.0 - v);
  vec3 rubber = mix(vec3(0.10, 0.11, 0.16), vec3(0.20, 0.22, 0.30), edge);
  diffuseColor.rgb = mix(rubber, vec3(1.0, 0.80, 0.36), chev * 0.9 * edge) * vColor.rgb;
}`,
      );
  };
  m.customProgramCacheKey = () => "factory-belt";
  return m;
}

// ───────────── công trình ─────────────

export type FamKey = "crateSrc" | "sandSrc" | "press" | "assemble" | "split" | "chest" | "sink";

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
  }
}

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

export function toonVC() {
  return new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT });
}

// ───────────── đảo ─────────────

/** ô đất: mặt trên cỏ cát, hông đất đá (top y = 0) */
export function landTileGeo(top: string, side: string) {
  const g = new THREE.BoxGeometry(1, 0.7, 1).translate(0, -0.35, 0).toNonIndexed();
  g.deleteAttribute("uv");
  const n = g.attributes.normal;
  const col = new Float32Array(n.count * 3);
  const t = new THREE.Color(top);
  const s = new THREE.Color(side);
  for (let i = 0; i < n.count; i++) {
    const c = n.getY(i) > 0.5 ? t : s;
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

/** lưới ô trên mặt đất (bật khi xây) — tô thêm vào vật liệu toon của ô đất */
export const gridFade = { value: 1 };
export function landMaterial() {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGrid = gridFade;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLW; varying float vUp;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
#ifdef USE_INSTANCING
vLW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
#else
vLW = (modelMatrix * vec4(position, 1.0)).xyz;
#endif
vUp = normal.y;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uGrid; varying vec3 vLW; varying float vUp;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
if (vUp > 0.5) {
  vec2 f = abs(fract(vLW.xz + 0.5) - 0.5);
  float d = 0.5 - max(f.x, f.y);
  float line = 1.0 - smoothstep(0.012, 0.03, d);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.78, line * uGrid);
}`,
      );
  };
  m.customProgramCacheKey = () => "factory-land";
  return m;
}
