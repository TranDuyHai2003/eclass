"use client";
/**
 * Lượt Vui — "juice" trong cảnh nhà máy (docs/ai-reviews/factory-map/PLAN.md "Lượt Vui — cảm giác chơi + VFX").
 *
 * Ba lô vẽ (mỗi lô MỘT lệnh vẽ, chỉ khi đang có gì để vẽ):
 *  • HẠT (JuicePool): bể vòng cố định, mọi chuyển động tính trong vertex shader từ (gốc, vận tốc, lúc sinh, loại) — CPU chỉ ghi
 *    khi SINH hạt. Loại: tia lửa khi máy ra món (rơi theo trọng lực), hạt "hút" vào bến, pháo sáng (cản không khí), vòng sóng,
 *    ngôi sao (bật cỡ), đốm "mạch thông" chạy dọc tuyến.
 *  • SỐ BAY (GlyphPool): "+N" nổi lên trên bến khi nhận món (atlas chữ dựng một lần bằng canvas), luôn đọc được (không bị che).
 *  • VÒNG CẢNH BÁO (WarnBatch): vòng nét đứt trên mặt đất quanh máy TẮC đầu ra (đỏ) hoặc ĐÓI lâu (hổ phách) — đọc được từ xa.
 *
 * An toàn ánh sáng: không loé toàn khung; pháo sáng ≤ 2 chùm / s, vòng cảnh báo đập 1 Hz biên độ thấp (≪ 3 Hz).
 * Giảm chuyển động: không sinh hạt / số bay; vòng cảnh báo đứng yên.
 */
import * as THREE from "three";
import { DX, DY, KIND } from "@/lib/world/factory/defs";
import { cellElev } from "./factoryLook";

// ───────────── hạt ─────────────

export const JK = { SPARK: 0, SUCK: 1, FIRE: 2, RING: 3, STAR: 4, GLOW: 5 } as const;

const POOL_VS = /* glsl */ `
attribute vec3 aOff;
attribute vec3 aVel;
attribute vec4 aPar;   // lúc sinh, loại, đời (s), cỡ
attribute vec3 aCol;
uniform float uT;
varying vec2 vUv;
varying float vA;
varying vec3 vCol;
varying float vShape;
void main() {
  float age = uT - aPar.x;
  float kind = aPar.y;
  float life = aPar.z;
  float u = age / life;
  vUv = uv;
  vCol = aCol;
  vShape = 0.0;
  if (u < 0.0 || u > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
  vec3 wp = aOff;
  float size = aPar.w;
  float a = 1.0;
  vec3 vel = vec3(0.0);
  if (kind < 0.5) {                      // tia lửa: bắn lên, rơi
    wp += aVel * age + vec3(0.0, -6.5, 0.0) * age * age * 0.5;
    vel = aVel + vec3(0.0, -6.5, 0.0) * age;
    size *= 1.0 - 0.5 * u;
    a = 1.0 - u * u;
  } else if (kind < 1.5) {               // hút vào bến: aVel = điểm đích
    float e = u * u * (3.0 - 2.0 * u);
    wp = mix(aOff, aVel, e) + vec3(0.0, sin(u * 3.14159) * 0.25, 0.0);
    size *= 1.0 - 0.7 * u;
    a = smoothstep(0.0, 0.15, u);
  } else if (kind < 2.5) {               // pháo sáng: cản không khí + trọng lực nhẹ
    float k = 2.4;
    wp += aVel * (1.0 - exp(-k * age)) / k + vec3(0.0, -0.9, 0.0) * age * age * 0.5;
    a = (1.0 - smoothstep(0.55, 1.0, u)) * smoothstep(0.0, 0.05, u);
    size *= 1.0 - 0.45 * u;
  } else if (kind < 3.5) {               // vòng sóng
    float e = 1.0 - (1.0 - u) * (1.0 - u);
    size *= 0.25 + 0.75 * e;
    a = 1.0 - u;
    vShape = 1.0;
  } else if (kind < 4.5) {               // ngôi sao: bật cỡ (0 → 1,25 → 1), nổi nhẹ, tắt cuối đời
    float p = min(1.0, age / 0.35);
    float s = p < 1.0 ? (1.0 - (1.0 - p) * (1.0 - p)) * (1.0 + 0.35 * sin(p * 3.14159)) : 1.0;
    size *= s;
    wp += vec3(0.0, 0.25 * u, 0.0);
    a = 1.0 - smoothstep(0.82, 1.0, u);
    vShape = 2.0;
  } else {                               // đốm sáng (mạch thông)
    size *= 0.6 + 0.4 * sin(u * 3.14159);
    a = smoothstep(0.0, 0.2, u) * (1.0 - smoothstep(0.4, 1.0, u));
  }
  vA = a;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  vec2 q = position.xy * size;
  if (kind < 0.5) {
    // art lượt 2: tia lửa giữ cỡ trên màn hình khi máy quay lùi xa (góc xây mặc định ~25–40 m) + VỆT kéo theo vận tốc màn hình
    float far = clamp(-mv.z / 12.0, 1.0, 2.6);
    vec2 sv = (viewMatrix * vec4(vel, 0.0)).xy;
    float sl = length(sv);
    vec2 d = sl > 1e-3 ? sv / sl : vec2(0.0, 1.0);
    vec2 nn = vec2(-d.y, d.x);
    float stretch = 1.0 + clamp(sl * 0.45, 0.0, 2.2);
    q = (d * position.y * stretch + nn * position.x) * size * far;
  }
  mv.xy += q;
  gl_Position = projectionMatrix * mv;
}`;

const POOL_FS = /* glsl */ `
varying vec2 vUv;
varying float vA;
varying vec3 vCol;
varying float vShape;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float m;
  if (vShape < 0.5) {
    m = exp(-r * r * 7.0) + exp(-r * r * 2.2) * 0.25;
  } else if (vShape < 1.5) {
    m = smoothstep(0.62, 0.8, r) * (1.0 - smoothstep(0.86, 1.0, r));
  } else {
    // ngôi sao 5 cánh (khoảng cách tới đa giác sao, giải tích) + quầng mềm
    float a = atan(p.x, p.y);
    float seg = 6.2831853 / 5.0;
    float q = mod(a + seg * 0.5, seg) - seg * 0.5;
    float rad = mix(0.42, 0.95, pow(abs(cos(q * 2.5)), 6.0));
    float body = 1.0 - smoothstep(rad - 0.06, rad, r);
    // viền tối (đọc được trên nền sáng) + lõi sáng có vát
    float rim = smoothstep(rad - 0.2, rad - 0.1, r);
    float bevel = 0.75 + 0.45 * (1.0 - r / rad) + 0.25 * sign(sin(a * 5.0 + 1.5708)) * (1.0 - r / rad);
    vec3 c = mix(vCol * bevel, vCol * 0.32, rim);
    gl_FragColor = vec4(c, body * vA);
    if (gl_FragColor.a < 0.01) discard;
    return;
  }
  float al = m * vA;
  if (al < 0.006) discard;
  // cộng sáng: màu × alpha một lần (AdditiveBlending đã nhân alpha); lõi nóng hơi trắng → đọc được trên nền sáng (mái kem)
  vec3 hot = mix(vCol, vec3(1.0, 0.97, 0.9), exp(-r * r * 16.0) * 0.55);
  gl_FragColor = vec4(hot * 1.7, al);
}`;

/** bể hạt vòng: sinh = ghi một ô; ô cũ bị ghi đè khi đầy (đời ngắn nên không lộ) */
export class JuicePool {
  mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private off: Float32Array;
  private vel: Float32Array;
  private par: Float32Array;
  private col: Float32Array;
  private head = 0;
  private dirty = false;
  private until = -1;
  /** đồng hồ của bể (giây, cùng nguồn với update) */
  t = 0;
  readonly cap: number;
  constructor(cap = 512, additive = true) {
    this.cap = cap;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute("position", base.getAttribute("position"));
    g.setAttribute("uv", base.getAttribute("uv"));
    this.off = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.par = new Float32Array(cap * 4).fill(-1000);
    this.col = new Float32Array(cap * 3);
    for (const [k, a, n] of [
      ["aOff", this.off, 3],
      ["aVel", this.vel, 3],
      ["aPar", this.par, 4],
      ["aCol", this.col, 3],
    ] as const)
      g.setAttribute(k, new THREE.InstancedBufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = cap;
    this.geo = g;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 } },
      vertexShader: POOL_VS,
      fragmentShader: POOL_FS,
      transparent: true,
      depthWrite: false,
      // sao (bể thường) vẽ đè, không bị khuất bởi máy / mái
      depthTest: additive,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = additive ? 7 : 10;
    this.mesh.name = additive ? "perf:juice" : "perf:juiceStar";
  }
  /** sinh một hạt; `delay` (s) cho phép xếp lịch (đốm chạy dọc tuyến, sao bật lần lượt) */
  spawn(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, c: THREE.Color, delay = 0) {
    const i = this.head;
    this.head = (this.head + 1) % this.cap;
    this.off[i * 3] = x;
    this.off[i * 3 + 1] = y;
    this.off[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.par[i * 4] = this.t + delay;
    this.par[i * 4 + 1] = kind;
    this.par[i * 4 + 2] = life;
    this.par[i * 4 + 3] = size;
    this.col[i * 3] = c.r;
    this.col[i * 3 + 1] = c.g;
    this.col[i * 3 + 2] = c.b;
    this.dirty = true;
    this.until = Math.max(this.until, this.t + delay + life);
  }
  update(t: number) {
    this.t = t;
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uT.value = t;
    if (this.dirty) {
      for (const k of ["aOff", "aVel", "aPar", "aCol"]) (this.geo.getAttribute(k) as THREE.InstancedBufferAttribute).needsUpdate = true;
      this.dirty = false;
    }
    this.mesh.visible = t <= this.until;
  }
  /** đang có hạt sống (móc dev / test) */
  get busy() {
    return this.t <= this.until;
  }
  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

// ───────────── số bay "+N" ─────────────

const GLYPHS = "+0123456789x";
let glyphTex: THREE.Texture | null = null;
/** atlas 12 ô × 64 px: kênh R = thân chữ, kênh G = viền (shader tô vàng + viền tối) */
function glyphAtlas(): THREE.Texture {
  if (glyphTex) return glyphTex;
  // không có DOM (test / Worker): texture rỗng — số bay không hiện, logic vẫn chạy
  if (typeof document === "undefined") return (glyphTex = new THREE.Texture());
  const cv = document.createElement("canvas");
  cv.width = 64 * GLYPHS.length;
  cv.height = 64;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, cv.width, cv.height);
  g.font = "900 50px system-ui, 'Segoe UI', Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  for (let i = 0; i < GLYPHS.length; i++) {
    const cx = i * 64 + 32;
    g.lineWidth = 11;
    g.strokeStyle = "#00ff00";
    g.strokeText(GLYPHS[i], cx, 35);
    g.fillStyle = "#ff0000";
    g.fillText(GLYPHS[i], cx, 35);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  glyphTex = t;
  return t;
}

/** chuỗi "+N" → chỉ số ô atlas */
export function glyphCells(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const i = GLYPHS.indexOf(ch);
    if (i >= 0) out.push(i);
  }
  return out;
}

export class GlyphPool {
  mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private off: Float32Array;
  private par: Float32Array;
  private col: Float32Array;
  private head = 0;
  private dirty = false;
  private until = -1;
  t = 0;
  readonly cap: number;
  constructor(cap = 96) {
    this.cap = cap;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute("position", base.getAttribute("position"));
    g.setAttribute("uv", base.getAttribute("uv"));
    this.off = new Float32Array(cap * 3);
    this.par = new Float32Array(cap * 4).fill(-1000);
    this.col = new Float32Array(cap * 3);
    g.setAttribute("aOff", new THREE.InstancedBufferAttribute(this.off, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aPar", new THREE.InstancedBufferAttribute(this.par, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aCol", new THREE.InstancedBufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = cap;
    this.geo = g;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uMap: { value: null as THREE.Texture | null }, uN: { value: GLYPHS.length } },
      vertexShader: /* glsl */ `
attribute vec3 aOff;
attribute vec4 aPar;   // lúc sinh, ô atlas, vị trí chữ (tính từ tâm, theo bề rộng chữ), cỡ
attribute vec3 aCol;
uniform float uT;
varying vec2 vUv;
varying float vA;
varying vec3 vCol;
varying float vCell;
void main() {
  float age = uT - aPar.x;
  float u = age / 1.25;
  vUv = uv;
  vCol = aCol;
  vCell = aPar.y;
  if (u < 0.0 || u > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
  // bật (0,25 s) rồi nổi lên chậm dần, mờ ở 35 % cuối
  float p = min(1.0, age / 0.22);
  float s = aPar.w * (p < 1.0 ? (1.0 - (1.0 - p) * (1.0 - p)) * (1.0 + 0.3 * sin(p * 3.14159)) : 1.0);
  vec3 wp = aOff + vec3(0.0, 0.85 * (1.0 - (1.0 - u) * (1.0 - u)), 0.0);
  vA = 1.0 - smoothstep(0.65, 1.0, u);
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  mv.xy += (position.xy + vec2(aPar.z * 0.58, 0.0)) * s;
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uMap;
uniform float uN;
varying vec2 vUv;
varying float vA;
varying vec3 vCol;
varying float vCell;
void main() {
  vec2 t = texture2D(uMap, vec2((vCell + vUv.x) / uN, vUv.y)).rg;
  float a = max(t.r, t.g) * vA;
  if (a < 0.02) discard;
  vec3 c = mix(vec3(0.07, 0.06, 0.1), vCol, t.r);
  gl_FragColor = vec4(c, a);
}`,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 9;
    this.mesh.name = "perf:juiceNum";
  }
  /** chuỗi chữ (chỉ "+0-9x") nổi lên ở (x, y, z) */
  text(s: string, x: number, y: number, z: number, size: number, c: THREE.Color) {
    const cells = glyphCells(s);
    const mat = this.mesh.material as THREE.ShaderMaterial;
    if (!mat.uniforms.uMap.value) mat.uniforms.uMap.value = glyphAtlas();
    for (let k = 0; k < cells.length; k++) {
      const i = this.head;
      this.head = (this.head + 1) % this.cap;
      this.off[i * 3] = x;
      this.off[i * 3 + 1] = y;
      this.off[i * 3 + 2] = z;
      this.par[i * 4] = this.t;
      this.par[i * 4 + 1] = cells[k];
      this.par[i * 4 + 2] = k - (cells.length - 1) / 2;
      this.par[i * 4 + 3] = size;
      this.col[i * 3] = c.r;
      this.col[i * 3 + 1] = c.g;
      this.col[i * 3 + 2] = c.b;
    }
    this.dirty = true;
    this.until = this.t + 1.3;
  }
  update(t: number) {
    this.t = t;
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uT.value = t;
    if (this.dirty) {
      for (const k of ["aOff", "aPar", "aCol"]) (this.geo.getAttribute(k) as THREE.InstancedBufferAttribute).needsUpdate = true;
      this.dirty = false;
    }
    this.mesh.visible = t <= this.until;
  }
  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

// ───────────── vòng cảnh báo trên mặt đất ─────────────

export class WarnBatch {
  mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  off: Float32Array;
  par: Float32Array;
  cap = 0;
  n = 0;
  constructor() {
    this.geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.geo.index = base.index;
    this.geo.setAttribute("position", base.getAttribute("position"));
    this.geo.setAttribute("uv", base.getAttribute("uv"));
    this.off = new Float32Array(0);
    this.par = new Float32Array(0);
    this.grow(16);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uCalm: { value: 0 } },
      vertexShader: /* glsl */ `
attribute vec3 aOff;
attribute vec4 aPar;   // loại (0 tắc đỏ, 1 đói hổ phách), pha, cỡ, cường độ
varying vec2 vUv;
varying vec4 vPar;
void main() {
  vUv = uv;
  vPar = aPar;
  vec3 wp = aOff + position * aPar.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform float uT;
uniform float uCalm;
varying vec2 vUv;
varying vec4 vPar;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float red = 1.0 - step(0.5, vPar.x);
  vec3 col = mix(vec3(1.0, 0.72, 0.22), vec3(1.0, 0.27, 0.22), red);
  // vòng nét đứt xoay chậm (đọc như "băng cảnh báo"), đứng yên khi giảm chuyển động
  float a = atan(p.y, p.x);
  float spin = uCalm > 0.5 ? 0.0 : uT * (red > 0.5 ? 0.6 : 0.3);
  float dash = step(0.0, sin((a + spin) * 8.0));
  float ring = smoothstep(0.74, 0.8, r) * (1.0 - smoothstep(0.9, 0.96, r)) * mix(0.35, 1.0, dash);
  // nhịp 1 Hz lan ra (chỉ tắc) — biên độ thấp
  float ph = uCalm > 0.5 ? 0.5 : fract(uT + vPar.y);
  float wave = red * smoothstep(0.0, 0.05, r - ph * 0.75) * (1.0 - smoothstep(0.05, 0.16, r - ph * 0.75)) * (1.0 - ph) * 0.6;
  float fill = (1.0 - smoothstep(0.7, 0.8, r)) * 0.08 * red;
  float al = (ring + wave + fill) * vPar.w;
  if (al < 0.01) discard;
  gl_FragColor = vec4(col * 1.25, al);
}`,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = "perf:warn";
  }
  grow(need: number) {
    if (need <= this.cap) return;
    const cap = Math.max(16, 1 << Math.ceil(Math.log2(need)));
    const off = new Float32Array(cap * 3);
    const par = new Float32Array(cap * 4);
    off.set(this.off.subarray(0, Math.min(this.off.length, off.length)));
    par.set(this.par.subarray(0, Math.min(this.par.length, par.length)));
    this.off = off;
    this.par = par;
    this.geo.setAttribute("aOff", new THREE.InstancedBufferAttribute(off, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aPar", new THREE.InstancedBufferAttribute(par, 4).setUsage(THREE.DynamicDrawUsage));
    this.cap = cap;
  }
  push(x: number, y: number, z: number, red: boolean, seed: number, size: number, k: number) {
    if (this.n >= this.cap) this.grow(this.n + 1);
    const i = this.n++;
    this.off[i * 3] = x;
    this.off[i * 3 + 1] = y;
    this.off[i * 3 + 2] = z;
    this.par[i * 4] = red ? 0 : 1;
    this.par[i * 4 + 1] = seed;
    this.par[i * 4 + 2] = size;
    this.par[i * 4 + 3] = k;
  }
  commit(t: number, calm: boolean) {
    const u = (this.mesh.material as THREE.ShaderMaterial).uniforms;
    u.uT.value = t;
    u.uCalm.value = calm ? 1 : 0;
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const [k, s] of [
      ["aOff", 3],
      ["aPar", 4],
    ] as const) {
      const at = this.geo.getAttribute(k) as THREE.InstancedBufferAttribute;
      at.clearUpdateRanges();
      at.addUpdateRange(0, this.n * s);
      at.needsUpdate = true;
    }
  }
  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

// ───────────── đường "mạch thông" (thuần, test được) ─────────────

export interface GridEnt {
  id: number;
  kind: number;
  dir: number;
  x: number;
  y: number;
  p0: number;
  aux?: number;
}

/** các ô mà thực thể n đẩy hàng ra (cùng luật hiển thị với con trỏ xây) */
function outCells(n: GridEnt, W: number): number[] {
  const at = (d: number, k = 1) => (n.y + DY[d] * k) * W + (n.x + DX[d] * k);
  switch (n.kind) {
    case KIND.SPLIT:
      return [at((n.dir + 3) & 3), at(n.dir), at((n.dir + 1) & 3)];
    case KIND.SINK:
      return [];
    case KIND.INSERTER:
      return [at(n.dir, n.p0 === 2 ? 2 : 1)];
    default:
      return [at(n.dir)];
  }
}

/**
 * Tuyến cấp hàng cho bến: loang NGƯỢC từ bến qua mọi thực thể đẩy hàng vào ô đang xét (băng, máy, bộ chia, kho, nguồn),
 * tay gắp → ô nó nhặt, miệng ra hầm / cầu → miệng vào. Trả danh sách ô theo độ sâu (0 = bến), tối đa `max` ô.
 */
export function upstreamCells(sink: GridEnt, grid: Map<number, GridEnt>, W: number, H: number, max = 220): { x: number; y: number; d: number; kind: number }[] {
  const c0 = sink.y * W + sink.x;
  const seen = new Set<number>([c0]);
  const out: { x: number; y: number; d: number; kind: number }[] = [{ x: sink.x, y: sink.y, d: 0, kind: sink.kind }];
  for (let h = 0; h < out.length && out.length < max; h++) {
    const c = out[h];
    const here = grid.get(c.y * W + c.x);
    const add = (cell: number) => {
      if (seen.has(cell) || out.length >= max) return;
      const n = grid.get(cell);
      if (!n) return;
      seen.add(cell);
      out.push({ x: n.x, y: n.y, d: c.d + 1, kind: n.kind });
    };
    // tay gắp: nguồn hàng là ô nó nhặt (phía sau)
    if (here && here.kind === KIND.INSERTER) {
      const b = (here.dir + 2) & 3;
      const k = here.p0 === 2 ? 2 : 1;
      const x = here.x + DX[b] * k;
      const y = here.y + DY[b] * k;
      if (x >= 0 && y >= 0 && x < W && y < H) add(y * W + x);
    }
    // miệng ra hầm / cầu ← miệng vào
    if (here && (here.kind === KIND.TUNNEL || here.kind === KIND.BRIDGE) && here.p0 === 1 && here.aux !== undefined && here.aux >= 0) add(here.aux);
    const me = c.y * W + c.x;
    for (let d = 0; d < 4; d++) {
      const x = c.x - DX[d];
      const y = c.y - DY[d];
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const cell = y * W + x;
      if (seen.has(cell)) continue;
      const n = grid.get(cell);
      if (!n || n.kind === KIND.SINK) continue;
      if (outCells(n, W).includes(me)) add(cell);
    }
    // tay gắp ở cạnh thả vào ô này (ô bản lề không kề trực tiếp khi là tay xa)
    for (let d = 0; d < 4; d++) {
      const x = c.x - DX[d] * 2;
      const y = c.y - DY[d] * 2;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const n = grid.get(y * W + x);
      if (n && n.kind === KIND.INSERTER && n.p0 === 2 && outCells(n, W).includes(me)) add(y * W + x);
    }
  }
  return out;
}

/** điểm thế giới + độ trễ cho đốm "mạch thông": chạy từ đầu nguồn (sâu nhất) về bến, tổng ≤ `dur` s */
export function waveSchedule(cells: { x: number; y: number; d: number; kind: number }[], W: number, H: number, dur = 1.5) {
  let maxD = 0;
  for (const c of cells) maxD = Math.max(maxD, c.d);
  const step = maxD > 0 ? Math.min(0.07, dur / maxD) : 0;
  return cells.map((c) => ({
    x: c.x + 0.5 - W / 2,
    y: cellElev(c.x, c.y) + (c.kind === KIND.BELT ? 0.22 : 0.55),
    z: c.y + 0.5 - H / 2,
    delay: (maxD - c.d) * step,
    end: c.d === 0,
  }));
}

/** "dập" của máy khi ra món: nén dọc rồi bật lại trong 0,3 s; trả [sxz, sy] (u ≥ 1 → [1, 1]) */
export function kickScale(u: number): [number, number] {
  if (u >= 1 || u < 0) return [1, 1];
  const sy = 1 - 0.075 * Math.sin(Math.PI * Math.min(1, u / 0.45)) * (u < 0.45 ? 1 : 0) + (u >= 0.45 ? 0.035 * Math.sin((Math.PI * (u - 0.45)) / 0.55) : 0);
  const sxz = 1 + (1 - sy) * 0.45;
  return [sxz, sy];
}
