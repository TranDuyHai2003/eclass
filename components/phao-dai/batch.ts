/**
 * Gộp mọi vật đứng yên của một bản đồ thành MỘT khối (GĐ 6a): cây, nhà, đá, bờ đường, bệ tháp, lâu đài, cổng, cầu, đuốc.
 * Trước đây mỗi loại một lệnh vẽ (hơn ba mươi lệnh), giờ là một lệnh cho thân và một lệnh cho viền tối.
 * Lá cây vẫn đung đưa: độ lắc của từng đỉnh được ghi sẵn vào lưới.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { glowPatch } from "./creatures";
import { outlineHull } from "./outline";
import { CLOUD, CLOUD_GLSL, ITEM_GLSL, turnUniforms } from "./turn";
import { WIND } from "./wind";

export interface Copy {
  x: number;
  y?: number;
  z: number;
  rot: number;
  s: number;
  /** 0…1: pha giữa `lo` và `hi` */
  tone?: number;
  /** Vật trong vùng chơi: những múi nhìn không che đường, cỡ còn lại khi phải co (decor.ts) */
  bits?: number;
  min?: number;
  /** Vật ngoài vùng chơi: độ cao đồi dưới chân (terrain.ts) */
  hill?: number;
}
export interface Item {
  geo: THREE.BufferGeometry;
  at: Copy[];
  lo?: string;
  hi?: string;
  /** Bề dày viền (đơn vị của hình), 0 = không viền */
  outline?: number;
  /** Lá: chiều cao bắt đầu tính độ lắc + độ mạnh */
  sway?: { height: number; k: number };
}

/** Bốn số 16 bit đi kèm mỗi đỉnh, ITEM_GLSL (turn.ts) đọc lại */
export function packItem(k: Copy): [number, number, number, number] {
  const kind = k.bits != null ? 1 : k.hill != null ? 2 : 0;
  const extra = Math.min(1, Math.max(0, kind === 1 ? (k.min ?? 0) : (k.hill ?? 0) / 4));
  return [Math.round((k.x + 128) * 256), Math.round((k.z + 128) * 256), k.bits ?? 0, kind * 16384 + Math.round(extra * 16383)];
}

/** Gộp các bản sao (`high` = viền đủ mặt). Màu ra có 4 kênh: alpha = 1 − độ tự phát sáng, như mô hình riêng */
export function bakeItems(items: Item[], high = true) {
  const live = items.filter((i) => i.at.length);
  const hulls = live.map((i) => (i.outline ? outlineHull(i.geo, high) : null));
  const size = (of: (i: Item, k: number) => THREE.BufferGeometry | null) => live.reduce((a, i, k) => a + i.at.length * (of(i, k)?.attributes.position.count ?? 0), 0);
  const tris = (of: (i: Item, k: number) => THREE.BufferGeometry | null) => live.reduce((a, i, k) => a + i.at.length * (of(i, k)?.index?.count ?? of(i, k)?.attributes.position.count ?? 0), 0);
  const out = (n: number, ni: number) => ({ pos: new Float32Array(n * 3), nrm: new Int8Array(n * 3), col: new Uint16Array(n * 4), sway: new Uint8Array(n), item: new Uint16Array(n * 4), index: new Uint32Array(ni), v: 0, i: 0 });
  const body = out(size((i) => i.geo), tris((i) => i.geo));
  const line = out(size((_, k) => hulls[k]), tris((_, k) => hulls[k]));
  const a = new THREE.Color();
  const b = new THREE.Color();
  const c = new THREE.Color();
  for (const [i, it] of live.entries()) {
    a.set(it.lo ?? "#ffffff");
    b.set(it.hi ?? "#ffffff");
    const hull = hulls[i];
    for (const k of it.at) {
      const cs = Math.cos(k.rot) * k.s;
      const sn = Math.sin(k.rot) * k.s;
      const y0 = k.y ?? 0;
      c.copy(a).lerp(b, k.tone ?? 0);
      const tag = packItem(k);
      const write = (o: typeof body, geo: THREE.BufferGeometry, grow: number) => {
        const p = geo.attributes.position;
        const nr = geo.attributes.normal;
        const col = geo.attributes.color as THREE.BufferAttribute | undefined;
        const ix = geo.index;
        const base = o.v;
        for (let v = 0; v < p.count; v++) {
          const q = o.v++;
          const nx = nr.getX(v);
          const ny = nr.getY(v);
          const nz = nr.getZ(v);
          const x = p.getX(v) + nx * grow;
          const y = p.getY(v) + ny * grow;
          const z = p.getZ(v) + nz * grow;
          o.pos[q * 3] = k.x + x * cs + z * sn;
          o.pos[q * 3 + 1] = y0 + y * k.s;
          o.pos[q * 3 + 2] = k.z - x * sn + z * cs;
          o.item.set(tag, q * 4);
          const l = 127 / (k.s * (Math.hypot(nx, ny, nz) || 1));
          o.nrm[q * 3] = Math.round((nx * cs + nz * sn) * l);
          o.nrm[q * 3 + 1] = Math.round(ny * k.s * l);
          o.nrm[q * 3 + 2] = Math.round((-nx * sn + nz * cs) * l);
          if (col) {
            o.col[q * 4] = Math.min(65535, col.getX(v) * c.r * 65535);
            o.col[q * 4 + 1] = Math.min(65535, col.getY(v) * c.g * 65535);
            o.col[q * 4 + 2] = Math.min(65535, col.getZ(v) * c.b * 65535);
            o.col[q * 4 + 3] = col.itemSize === 4 ? col.getW(v) * 65535 : 65535;
          } else {
            o.col[q * 4] = c.r * 65535;
            o.col[q * 4 + 1] = c.g * 65535;
            o.col[q * 4 + 2] = c.b * 65535;
            o.col[q * 4 + 3] = 65535;
          }
          if (it.sway) {
            const h = Math.min(1, Math.max(0, p.getY(v) / it.sway.height));
            o.sway[q] = Math.round(h * h * it.sway.k * 255);
          }
        }
        if (ix) for (let t = 0; t < ix.count; t++) o.index[o.i++] = base + ix.getX(t);
        else for (let t = 0; t < p.count; t++) o.index[o.i++] = base + t;
      };
      write(body, it.geo, 0);
      if (hull) write(line, hull, it.outline!);
    }
  }
  const geometry = (o: typeof body, color: boolean) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(o.pos, 3));
    g.setAttribute("aItem", new THREE.BufferAttribute(o.item, 4));
    if (color) {
      g.setAttribute("normal", new THREE.BufferAttribute(o.nrm, 3, true));
      g.setAttribute("color", new THREE.BufferAttribute(o.col, 4, true));
      g.setAttribute("aSway", new THREE.BufferAttribute(o.sway, 1, true));
    }
    g.setIndex(new THREE.BufferAttribute(o.index, 1));
    g.computeBoundingSphere();
    return g;
  };
  return { body: geometry(body, true), line: line.v ? geometry(line, false) : null };
}

/** Tô một màu (kênh thứ tư = 1 − độ phát sáng) rồi gộp */
export function lump(parts: [THREE.BufferGeometry, string, number][]) {
  const g = mergeGeometries(
    parts.map(([p, color, glow]) => {
      const o = p.index ? p.toNonIndexed() : p;
      o.deleteAttribute("uv");
      o.computeVertexNormals();
      const c = new THREE.Color(color);
      const n = o.attributes.position.count;
      o.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => [c.r, c.g, c.b, 1 - glow][i % 4]), 4));
      return o;
    }),
  );
  g.computeBoundingSphere();
  return g;
}

const mats = new Map<boolean, THREE.Material>();

/** Vật liệu của khối gộp: màu theo đỉnh + tự phát sáng + lá đung đưa theo gió */
export function batchMaterial(high: boolean) {
  const hit = mats.get(high);
  if (hit) return hit;
  const m = high ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }) : new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    // độ cao tính theo lưới gộp (chưa cộng đồi): chân cây trên đồi cũng sẫm lại như dưới bằng
    glowPatch(s, "position.y", "smoothstep(0.0, 0.03, aSway)");
    s.uniforms.uWind = WIND;
    s.uniforms.uCloud = CLOUD;
    Object.assign(s.uniforms, turnUniforms());
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nuniform float uWind;\nattribute float aSway;\nvarying vec2 vSpot;\n${ITEM_GLSL}`).replace(
      "#include <begin_vertex>",
      `vec3 transformed = itemSpot(position);
      vSpot = transformed.xz;
      float gust = sin(uWind * 1.5 + position.x * 0.42 + position.z * 0.27) * 0.5 + 0.5;
      transformed += vec3(0.07 + 0.11 * gust, 0.0, 0.045 * sin(uWind * 2.6 + position.z * 1.3 + position.x)) * aSway;`,
    );
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 vSpot;\n${CLOUD_GLSL}`).replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= cloudShade(vSpot);");
  };
  m.customProgramCacheKey = () => `phao-dai-batch-${high}`;
  mats.set(high, m);
  return m;
}

/** Chỉ đặt lại chỗ theo góc nhìn (viền, bóng đổ) */
function follow<M extends THREE.Material>(m: M, key: string): M {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, turnUniforms());
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${ITEM_GLSL}`).replace("#include <begin_vertex>", "vec3 transformed = itemSpot(position);");
  };
  m.customProgramCacheKey = () => `phao-dai-follow-${key}`;
  return m;
}

let line: THREE.Material | null = null;
/** Viền đã phồng sẵn lúc gộp nên chỉ cần vẽ mặt sau một màu */
export const lineMaterial = () => (line ??= follow(new THREE.MeshBasicMaterial({ color: "#2b1a38", side: THREE.BackSide, toneMapped: false }), "line"));
let depth: THREE.Material | null = null;
/** Bóng đổ của khối gộp: cây đã co thì bóng cũng co */
export const depthMaterial = () => (depth ??= follow(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), "depth"));
