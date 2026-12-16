/**
 * Viền tối quanh nhân vật / tháp / lâu đài (kiểu hoạt hình): vẽ thêm mặt sau của mô hình, phồng ra theo pháp tuyến đã làm
 * mịn. Dùng được cho lưới thường, InstancedMesh và SkinnedMesh (phồng trước khi tính xương).
 */
import * as THREE from "three";

const smoothCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** Hình đã có sẵn lưới viền (creatures.ts tính một lần ở tư thế gốc) → khỏi tính lại cho từng khung */
export const setOutlineHull = (g: THREE.BufferGeometry, hull: THREE.BufferGeometry) => void smoothCache.set(g, hull);

/** Bản sao hình với pháp tuyến trung bình theo vị trí (cạnh sắc không bị hở viền); dùng chung các thuộc tính khác */
export function smoothNormals(g: THREE.BufferGeometry) {
  const hit = smoothCache.get(g);
  if (hit) return hit;
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const sum = new Map<string, [number, number, number]>();
  const keys: string[] = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
    keys.push(k);
    const s = sum.get(k);
    if (s) {
      s[0] += n.getX(i);
      s[1] += n.getY(i);
      s[2] += n.getZ(i);
    } else sum.set(k, [n.getX(i), n.getY(i), n.getZ(i)]);
  }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const s = sum.get(keys[i])!;
    const l = Math.hypot(...s) || 1;
    out.set([s[0] / l, s[1] / l, s[2] / l], i * 3);
  }
  const o = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) if (k === "position" || k === "skinIndex" || k === "skinWeight") o.setAttribute(k, a);
  o.setAttribute("normal", new THREE.BufferAttribute(out, 3));
  if (g.index) o.setIndex(g.index);
  o.boundingSphere = g.boundingSphere;
  smoothCache.set(g, o);
  return o;
}

const thinCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** Ô vuông chập đỉnh của lưới viền máy yếu, tính theo đơn vị của hình */
const THIN = 0.09;

/** Lưới viền của hình đứng yên. Máy yếu: chập các đỉnh sát nhau, mặt nào xẹp thì bỏ; viền chỉ lộ ở mép nên nhìn gần như cũ */
export function outlineHull(g: THREE.BufferGeometry, high: boolean) {
  const full = smoothNormals(g);
  if (high) return full;
  const hit = thinCache.get(g);
  if (hit) return hit;
  const p = full.attributes.position;
  const n = full.attributes.normal;
  const ids = new Map<string, number>();
  const sum: number[][] = [];
  const to = Array.from({ length: p.count }, (_, i) => {
    const at = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = at.map((v) => Math.round(v / THIN)).join();
    let id = ids.get(k);
    if (id === undefined) {
      ids.set(k, (id = sum.length));
      sum.push([0, 0, 0, 0, 0, 0, 0]);
    }
    [...at, n.getX(i), n.getY(i), n.getZ(i), 1].forEach((v, c) => (sum[id][c] += v));
    return id;
  });
  const index: number[] = [];
  const seen = new Set<string>();
  const count = full.index?.count ?? p.count;
  for (let t = 0; t < count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => to[full.index ? full.index.getX(t + k) : t + k]);
    const key = [a, b, c].sort((x, y) => x - y).join();
    if (a === b || b === c || a === c || seen.has(key)) continue;
    seen.add(key);
    index.push(a, b, c);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute("position", new THREE.Float32BufferAttribute(sum.flatMap((s) => [s[0] / s[6], s[1] / s[6], s[2] / s[6]]), 3));
  o.setAttribute("normal", new THREE.Float32BufferAttribute(sum.flatMap((s) => {
    const l = Math.hypot(s[3], s[4], s[5]) || 1;
    return [s[3] / l, s[4] / l, s[5] / l];
  }), 3));
  o.setIndex(index);
  o.boundingSphere = full.boundingSphere;
  thinCache.set(g, o);
  return o;
}

const mats = new Map<string, THREE.MeshBasicMaterial>();

/** `width` tính theo đơn vị của hình (trước khi nhân tỉ lệ) */
export function outlineMaterial(width: number, color = "#2b1a38") {
  const key = `${width.toFixed(4)}:${color}`;
  const hit = mats.get(key);
  if (hit) return hit;
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, toneMapped: false });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\ntransformed += normal * ${width.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => `phao-dai-outline-${key}`;
  mats.set(key, m);
  return m;
}

/** Thêm viền cho mọi lưới trong cây đối tượng; `width` = bề dày mong muốn (đơn vị thế giới) khi cây được phóng `scale` lần */
export function addOutline(root: THREE.Object3D, width: number, scale: number) {
  const found: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.outline) found.push(o as THREE.Mesh);
  });
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  for (const m of found) {
    const own = m.getWorldScale(v).x / (root.getWorldScale(new THREE.Vector3()).x || 1);
    const mat = outlineMaterial(width / (scale * (own || 1)));
    const geo = smoothNormals(m.geometry);
    let o: THREE.Mesh;
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) {
      const s = new THREE.SkinnedMesh(geo, mat);
      s.bind((m as THREE.SkinnedMesh).skeleton, (m as THREE.SkinnedMesh).bindMatrix);
      o = s;
    } else o = new THREE.Mesh(geo, mat);
    o.userData.outline = true;
    o.frustumCulled = m.frustumCulled;
    o.raycast = () => {};
    m.add(o);
  }
}
