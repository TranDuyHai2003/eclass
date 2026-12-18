/**
 * Đọc mô hình dựng bằng Blender (scripts/phao_dai_blender.py, docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md mục 8).
 * File GLB chỉ có một lưới khối cứng, mỗi đỉnh thuộc đúng một khớp, kèm danh sách khớp và các tư thế mẫu trong extras.
 * Vật đứng yên dùng poseGeometry; nhân vật cử động dùng actors.ts.
 */
import * as THREE from "three";
import { createRng } from "@/lib/world/rng";
import { setOutlineHull } from "./outline";

/** Một tư thế: mỗi khớp [xoay x, y, z (rad), dời x, y, z] */
export type Pose = number[][];
export interface Clip {
  sec: number;
  keys: Pose[];
}
export interface Rig {
  /** Cha luôn đứng trước con; -1 = gốc */
  joints: { name: string; parent: number; at: [number, number, number] }[];
  clips: Record<string, Clip>;
  height: number;
  /** Hệ số giải nén vị trí */
  scale: number;
}

/** Tư thế tại k ∈ [0, 1]: `loop` thì tư thế cuối nối về tư thế đầu, không thì dừng ở tư thế cuối */
export function samplePose(clip: Clip, k: number, loop: boolean): Pose {
  const n = clip.keys.length;
  const x = loop ? (((k % 1) + 1) % 1) * n : Math.min(1, Math.max(0, k)) * (n - 1);
  const i = Math.min(n - 1, Math.floor(x));
  const j = loop ? (i + 1) % n : Math.min(n - 1, i + 1);
  const f = x - i;
  return clip.keys[i].map((a, q) => a.map((v, c) => v + (clip.keys[j][q][c] - v) * f));
}

/** Ma trận của từng khớp (đưa điểm ở tư thế gốc sang tư thế `pose`) */
export function jointMatrices(rig: Rig, pose: Pose): THREE.Matrix4[] {
  const out: THREE.Matrix4[] = [];
  const back = new THREE.Matrix4();
  const rot = new THREE.Euler();
  rig.joints.forEach((jt, i) => {
    const [rx, ry, rz, dx, dy, dz] = pose[i];
    const [x, y, z] = jt.at;
    // Blender "XYZ" = xoay quanh x trước, z sau cùng = three "ZYX"
    const m = new THREE.Matrix4().makeRotationFromEuler(rot.set(rx, ry, rz, "ZYX")).setPosition(x + dx, y + dy, z + dz).multiply(back.makeTranslation(-x, -y, -z));
    out.push(jt.parent < 0 ? m : m.premultiply(out[jt.parent]));
  });
  return out;
}

/** Nhân mọi vectơ với ma trận của khớp tương ứng (w = 1: điểm, w = 0: hướng) */
function skin(src: ArrayLike<number>, bone: Uint8Array, ms: THREE.Matrix4[], w: 0 | 1): Float32Array {
  const out = new Float32Array(src.length);
  for (let i = 0, n = bone.length; i < n; i++) {
    const e = ms[bone[i]].elements;
    const x = src[i * 3];
    const y = src[i * 3 + 1];
    const z = src[i * 3 + 2];
    out[i * 3] = e[0] * x + e[4] * y + e[8] * z + w * e[12];
    out[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + w * e[13];
    out[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + w * e[14];
  }
  return out;
}

/** Hướng phồng viền: trung bình pháp tuyến của các đỉnh trùng chỗ trong cùng khớp (cạnh sắc không bị hở) */
function hullNormals(pos: ArrayLike<number>, nrm: ArrayLike<number>, bone: Uint8Array): Float32Array {
  const sum = new Map<string, number[]>();
  const keys: string[] = [];
  for (let i = 0; i < bone.length; i++) {
    const k = `${bone[i]},${Math.round(pos[i * 3] * 500)},${Math.round(pos[i * 3 + 1] * 500)},${Math.round(pos[i * 3 + 2] * 500)}`;
    keys.push(k);
    const s = sum.get(k) ?? [0, 0, 0];
    for (let c = 0; c < 3; c++) s[c] += nrm[i * 3 + c];
    sum.set(k, s);
  }
  const out = new Float32Array(bone.length * 3);
  keys.forEach((k, i) => {
    const s = sum.get(k)!;
    const l = Math.hypot(s[0], s[1], s[2]) || 1;
    out.set([s[0] / l, s[1] / l, s[2] / l], i * 3);
  });
  return out;
}

export interface Model {
  index: THREE.BufferAttribute;
  position: Float32Array;
  normal: Float32Array;
  hull: Float32Array;
  color: THREE.BufferAttribute;
  bone: Uint8Array;
  /** Nhân vật phủ tranh (scripts/phao-dai-ve-tay.py): mỗi đỉnh u, v và độ phủ 0…1 của tranh */
  art?: Float32Array;
}

const models = new WeakMap<THREE.BufferGeometry, Model>();

/** Đọc lưới của scripts/phao_dai_blender.py: vị trí 16 bit nhân `scale`, màu lưu căn bậc hai, pháp tuyến 8 bit; thiếu _bone = một khớp */
export function readModel(g: THREE.BufferGeometry, scale: number): Model {
  const hit = models.get(g);
  if (hit) return hit;
  const n = g.attributes.position.count;
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const color = new Float32Array(n * 4);
  const bone = new Uint8Array(n);
  const { position: p, _nrm: q, color: c, _bone: b, uv } = g.attributes;
  const art = uv ? new Float32Array(n * 3) : undefined;
  for (let i = 0; i < n; i++) {
    position.set([p.getX(i) * scale, p.getY(i) * scale, p.getZ(i) * scale], i * 3);
    const l = Math.hypot(q.getX(i), q.getY(i), q.getZ(i)) || 1;
    normal.set([q.getX(i) / l, q.getY(i) / l, q.getZ(i) / l], i * 3);
    color.set([c.getX(i) ** 2, c.getY(i) ** 2, c.getZ(i) ** 2, c.getW(i)], i * 4);
    bone[i] = b ? b.getX(i) : 0;
    art?.set([uv.getX(i), uv.getY(i), b ? b.getY(i) / 255 : 1], i * 3);
  }
  const m: Model = { index: g.index as THREE.BufferAttribute, position, normal, hull: hullNormals(position, normal, bone), color: new THREE.BufferAttribute(color, 4), bone, art };
  models.set(g, m);
  return m;
}

/**
 * Lưới viền ít mặt cho máy yếu: các điểm cùng khớp nằm chung một ô vuông cạnh `cell` chập về giữa, mặt nào xẹp thì bỏ.
 * Chỉ dùng cho viền; gộp cả thân thì mắt mũi nhân vật dính vào nhau.
 */
export function thinHull(m: Model, cell: number): Pick<Model, "index" | "position" | "hull" | "bone"> {
  const p = m.position;
  const ids = new Map<string, number>();
  const sum: number[][] = [];
  const bone: number[] = [];
  const to = Array.from(m.bone, (b, i) => {
    const k = `${b},${Math.round(p[i * 3] / cell)},${Math.round(p[i * 3 + 1] / cell)},${Math.round(p[i * 3 + 2] / cell)}`;
    let id = ids.get(k);
    if (id === undefined) {
      ids.set(k, (id = sum.length));
      sum.push([0, 0, 0, 0, 0, 0, 0]);
      bone.push(b);
    }
    const s = sum[id];
    for (let c = 0; c < 3; c++) {
      s[c] += p[i * 3 + c];
      s[c + 3] += m.hull[i * 3 + c];
    }
    s[6]++;
    return id;
  });
  const index: number[] = [];
  for (let t = 0; t < m.index.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => to[m.index.getX(t + k)]);
    if (a !== b && b !== c && a !== c) index.push(a, b, c);
  }
  return {
    index: new THREE.BufferAttribute(new Uint16Array(index), 1),
    position: Float32Array.from(sum.flatMap((s) => [s[0] / s[6], s[1] / s[6], s[2] / s[6]])),
    hull: Float32Array.from(sum.flatMap((s) => {
      const l = Math.hypot(s[3], s[4], s[5]) || 1;
      return [s[3] / l, s[4] / l, s[5] / l];
    })),
    bone: Uint8Array.from(bone),
  };
}

/** Lưới tĩnh ở một tư thế (bỏ `pose` = tư thế gốc) kèm sẵn lưới viền */
export function poseGeometry(m: Model, ms?: THREE.Matrix4[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(ms ? skin(m.position, m.bone, ms, 1) : m.position, 3);
  g.setAttribute("position", pos);
  g.setAttribute("normal", new THREE.BufferAttribute(ms ? skin(m.normal, m.bone, ms, 0) : m.normal, 3));
  g.setAttribute("color", m.color);
  if (m.art) g.setAttribute("aArt", new THREE.BufferAttribute(m.art, 3));
  g.setIndex(m.index);
  g.computeBoundingSphere();
  const hull = new THREE.BufferGeometry();
  hull.setAttribute("position", pos);
  hull.setAttribute("normal", new THREE.BufferAttribute(ms ? skin(m.hull, m.bone, ms, 0) : m.hull, 3));
  hull.setIndex(m.index);
  hull.boundingSphere = g.boundingSphere;
  setOutlineHull(g, hull);
  return g;
}

const mats = new Map<boolean, THREE.Material>();

/**
 * Vật liệu chung: màu theo đỉnh, alpha của màu = 1 − độ tự phát sáng (mắt, vết nứt, pha lê).
 * Máy yếu dùng bản không có ánh bóng (Lambert): nhẹ hơn nhiều cho card hình, nhìn gần như nhau.
 */
export function glowMaterial(high = true) {
  const hit = mats.get(high);
  if (hit) return hit;
  const make = () => {
    const m = high ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }) : new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (s) => glowPatch(s);
    m.customProgramCacheKey = () => `phao-dai-glow-${high}`;
    // three không chép onBeforeCompile khi nhân bản: nhân vật (actors.ts) từng mất hết phần phát sáng, nét cọ, viền sáng
    m.clone = make as typeof m.clone;
    return m;
  };
  const m = make();
  mats.set(high, m);
  return m;
}

/**
 * Nét cọ sơn phủ lên mọi mô hình (kênh đỏ, ảnh xám lặp lại) + lớp lá lốm đốm cho tán cây (kênh lục); chưa tải xong thì là một điểm xám
 * trung tính.
 */
const PAINT: { value: THREE.Texture } = { value: new THREE.DataTexture(new Uint8Array([153, 128, 153, 255]), 1, 1) };
PAINT.value.needsUpdate = true;
let asked = false;
export function loadPaint() {
  if (asked) return;
  asked = true;
  new THREE.ImageLoader().load("/games/phao-dai/nen/net-co.webp", (img) => {
    const t = new THREE.CanvasTexture(leafOver(img));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    PAINT.value = t;
  });
}

/** Ghép ảnh nét cọ với lớp lá tự vẽ vào chung một ảnh: vẫn chỉ một lượt đọc ảnh trên card hình */
function leafOver(img: HTMLImageElement) {
  const S = 512;
  const mk = () => {
    const c = document.createElement("canvas");
    c.width = c.height = S;
    return { c, g: c.getContext("2d", { willReadFrequently: true })! };
  };
  const a = mk();
  a.g.drawImage(img, 0, 0, S, S);
  const b = mk();
  b.g.fillStyle = "#4a4a4a";
  b.g.fillRect(0, 0, S, S);
  const r = createRng(88);
  const N = 620;
  for (let i = 0; i < N; i++) {
    // lớp dưới tối, lớp trên sáng dần; vẽ lặp qua mép cho liền hoa văn
    const v = Math.round(70 + (i / N) * 130 + r.next() * 45);
    const x = r.next() * S;
    const y = r.next() * S;
    const rot = r.next() * 6.283;
    const l = 17 + r.next() * 11;
    b.g.fillStyle = `rgb(${v},${v},${v})`;
    for (const ox of [-S, 0, S])
      for (const oy of [-S, 0, S]) {
        if (x + ox < -30 || x + ox > S + 30 || y + oy < -30 || y + oy > S + 30) continue;
        b.g.save();
        b.g.translate(x + ox, y + oy);
        b.g.rotate(rot);
        b.g.beginPath();
        b.g.moveTo(-l, 0);
        b.g.quadraticCurveTo(0, -l * 0.75, l, 0);
        b.g.quadraticCurveTo(0, l * 0.75, -l, 0);
        b.g.fill();
        b.g.restore();
      }
  }
  const p = a.g.getImageData(0, 0, S, S);
  const q = b.g.getImageData(0, 0, S, S).data;
  for (let i = 0; i < q.length; i += 4) p.data[i + 1] = q[i];
  a.g.putImageData(p, 0, 0);
  return a.c;
}

/**
 * Chất tranh chung của mọi mô hình, tất cả trong một lượt đọc hai điểm ảnh:
 * tự phát sáng theo alpha của màu; nét cọ; chân vật sẫm lại chỗ chạm đất; chỗ khuất ngả lam tím, chỗ giáp sáng tối ửng ấm (hết vẻ nhựa);
 * viền sáng phía trên cho tách khỏi nền. `high` = công thức độ cao so với mặt đất, `leaf` = độ lá (0…1) của đỉnh.
 */
export function glowPatch(s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }, high = "", leaf = "") {
  s.uniforms.uPaint = PAINT;
  s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSpotO;\nvarying vec3 vFace;\nvarying vec2 vTouch;").replace(
    "#include <project_vertex>",
    `#include <project_vertex>
    vSpotO = position * 0.42;
    vFace = normal;
    vec4 footing = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      footing = instanceMatrix * footing;
    #endif
    vTouch = vec2(${high || "(modelMatrix * footing).y"}, ${leaf || "0.0"});`,
  );
  s.fragmentShader = s.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform sampler2D uPaint;\nvarying vec3 vSpotO;\nvarying vec3 vFace;\nvarying vec2 vTouch;")
    .replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
    float glowK = 1.0 - vColor.a;
    totalEmissiveRadiance += vColor.rgb * glowK * 1.15;
    diffuseColor.rgb *= 1.0 - glowK * 0.85;
    diffuseColor.a = 1.0;
    // nét cọ: trộn hình chiếu từ trên xuống với hình chiếu ngang theo hướng mặt, khối tròn không còn vết nối chữ V
    vec3 pn = abs(vFace);
    vec2 stroke = mix(texture2D(uPaint, pn.x > pn.z ? vSpotO.zy : vSpotO.xy).rg, texture2D(uPaint, vSpotO.xz).rg, smoothstep(0.45, 0.75, pn.y / (length(pn) + 1e-4)));
    diffuseColor.rgb *= 1.0 + (stroke.r - 0.6) * mix(1.1, 0.5, vTouch.y);
    float leafK = (stroke.g - 0.5) * vTouch.y;
    diffuseColor.rgb *= 1.0 + leafK * vec3(0.95, 0.8, 0.5);
    // mặt ngửa lên trời (mặt bệ, đầu viên đá bờ đường) không bị sẫm theo
    float contact = max(smoothstep(-0.08, 0.6, vTouch.x), clamp(vFace.y / (length(pn) + 1e-4), 0.0, 1.0) * 0.9);
    diffuseColor.rgb *= mix(vec3(0.6, 0.6, 0.7), vec3(1.0), contact) * (1.0 + 0.1 * smoothstep(0.8, 3.2, vTouch.x));
    float rim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
    totalEmissiveRadiance += (diffuseColor.rgb * 0.7 + 0.06) * rim * rim * smoothstep(-0.2, 0.7, normal.y) * 0.85;`,
    )
    .replace(
      "#include <opaque_fragment>",
      `float sunK = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / (dot(diffuseColor.rgb, vec3(1.0)) * 0.74 + 0.001), 0.0, 1.0);
    outgoingLight *= mix(vec3(0.84, 0.9, 1.14), vec3(1.0), sunK);
    outgoingLight += diffuseColor.rgb * vec3(0.2, 0.075, 0.0) * sunK * (1.0 - sunK) * 2.0 * (1.0 - glowK);
    #include <opaque_fragment>`,
    );
}

/**
 * Vật liệu phủ tranh vẽ tay (scripts/phao-dai-ve-tay.py): màu lấy từ tranh thay cho màu đỉnh theo độ phủ của từng đỉnh (thuộc tính aArt),
 * vẫn nhân với màu riêng từng con (instanceColor) và màu của vật liệu (tháp cháy sạm). Tranh đã vẽ sẵn bóng nên tự sáng thêm một phần.
 */
export function paintedMaterial<M extends THREE.Material>(m: M, map: THREE.Texture): M {
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.uArt = { value: map };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aArt;\nvarying vec3 vArt;\nvarying vec3 vTint;")
      .replace("#include <color_vertex>", "#include <color_vertex>\nvArt = aArt;\nvTint = vec3(1.0);\n#ifdef USE_INSTANCING_COLOR\nvTint = instanceColor.rgb;\n#endif");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uArt;\nvarying vec3 vArt;\nvarying vec3 vTint;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uArt, vArt.xy, -0.6).rgb * vTint * diffuse, vArt.z);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.4 * vArt.z;");
  };
  m.customProgramCacheKey = () => `${key}-tranh`;
  return m;
}

const paintedCache = new WeakMap<THREE.Texture, Map<THREE.Material, THREE.Material>>();
/** Một vật liệu phủ tranh cho mỗi cặp (vật liệu gốc, tranh): nhiều tháp cùng mô hình dùng chung */
export function paintedOf(base: THREE.Material, map: THREE.Texture) {
  let m = paintedCache.get(map);
  if (!m) paintedCache.set(map, (m = new Map()));
  let hit = m.get(base);
  if (!hit) {
    const c = base.clone();
    if ((base as THREE.MeshLambertMaterial).color) (c as THREE.MeshLambertMaterial).color.copy((base as THREE.MeshLambertMaterial).color);
    map.anisotropy = 4;
    m.set(base, (hit = paintedMaterial(c, map)));
  }
  return hit;
}
