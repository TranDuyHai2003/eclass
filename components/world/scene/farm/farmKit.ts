/**
 * Bộ model Làng Bến Mây (public/world/farm/farm_kit.glb — scripts/farm-kit.py) → hình học float thường + gộp theo ô.
 *  • mỗi node `fk_*` / `cr_*` = một model ở gốc toạ độ; vật liệu `fk_paint` (toon) / `glow_fk` (đèn lồng phát sáng);
 *  • COLOR_0.rgb = màu × AO nướng, COLOR_0.a = trọng số lay gió → tách thành `color` (3) + `aSway` (1);
 *  • TEXCOORD_0.x = (loại bề mặt + 0,5) / 16 (F0.1: texture chi tiết vẽ tay — farmDetail.ts) → `aKind` (1);
 *  • gộp: mọi vật đặt tĩnh của một ô 16 m → MỘT lưới toon + MỘT lưới phát sáng (thuộc tính `aBase` = gốc vật, cho pha gió /
 *    chiều cao uốn) — cả cảnh ≈ 15 lệnh vẽ cho công trình + cây + đạo cụ, vẫn cắt theo khung nhìn từng ô.
 */
import * as THREE from "three";

export type KitPart = { geo: THREE.BufferGeometry; glow: boolean };
export type Kit = Map<string, KitPart[]>;

/** đọc GLB đã nạp → hình học float (đã giải lượng tử meshopt / áp ma trận node) theo tên model */
export function extractKit(root: THREE.Object3D): Kit {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const kit: Kit = new Map();
  for (const node of root.children) {
    const parts: KitPart[] = [];
    node.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
      const N = new THREE.Matrix3().getNormalMatrix(M);
      const src = m.geometry as THREE.BufferGeometry;
      const P = src.getAttribute("position");
      const Nn = src.getAttribute("normal");
      const C = src.getAttribute("color");
      const UV = src.getAttribute("uv");
      const n = P.count;
      const pos = new Float32Array(n * 3);
      const nor = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const sw = new Float32Array(n);
      const kd = new Float32Array(n);
      const v = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(M);
        pos.set([v.x, v.y, v.z], i * 3);
        if (Nn) {
          v.fromBufferAttribute(Nn, i).applyMatrix3(N).normalize();
          nor.set([v.x, v.y, v.z], i * 3);
        }
        if (C) {
          col[i * 3] = C.getX(i);
          col[i * 3 + 1] = C.getY(i);
          col[i * 3 + 2] = C.getZ(i);
          sw[i] = C.itemSize > 3 ? C.getW(i) : 0;
        } else col.fill(1, i * 3, i * 3 + 3);
        if (UV) kd[i] = Math.floor(UV.getX(i) * 16 + 1e-3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.setAttribute("aSway", new THREE.BufferAttribute(sw, 1));
      g.setAttribute("aKind", new THREE.BufferAttribute(kd, 1));
      if (src.index) g.setIndex(Array.from(src.index.array as ArrayLike<number>));
      if (!Nn) g.computeVertexNormals();
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
      parts.push({ geo: g, glow: mat.name.startsWith("glow") });
    });
    if (parts.length) kit.set(node.name, parts);
  }
  return kit;
}

/** M (tuỳ chọn): ma trận đặt đầy đủ (nghiêng / cúi — vd. ván Cầu Gom Gỗ theo cung), thay cho x/y/z/r/s */
export type Placed = { m: string; x: number; y: number; z: number; r?: number; s?: number; M?: THREE.Matrix4 };

/** gộp các vật đặt (cùng loại vật liệu) thành một hình học: position / normal / color / aSway / aBase / index */
export function mergePlaced(kit: Kit, items: Placed[], glow: boolean): THREE.BufferGeometry | null {
  const parts: { g: THREE.BufferGeometry; M: THREE.Matrix4; base: THREE.Vector3 }[] = [];
  let nv = 0;
  let ni = 0;
  const q = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);
  for (const it of items) {
    const ps = kit.get(it.m);
    if (!ps) continue;
    const s = it.s ?? 1;
    const M = it.M ?? new THREE.Matrix4().compose(new THREE.Vector3(it.x, it.y, it.z), q.setFromAxisAngle(Y, it.r ?? 0).clone(), new THREE.Vector3(s, s, s));
    for (const p of ps) {
      if (p.glow !== glow) continue;
      parts.push({ g: p.geo, M, base: new THREE.Vector3(it.x, it.y, it.z) });
      nv += p.geo.getAttribute("position").count;
      ni += p.geo.index ? p.geo.index.count : p.geo.getAttribute("position").count;
    }
  }
  if (!nv) return null;
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const col = new Float32Array(nv * 3);
  const sw = new Float32Array(nv);
  const kd = new Float32Array(nv);
  const base = new Float32Array(nv * 3);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let ov = 0;
  let oi = 0;
  const v = new THREE.Vector3();
  const N = new THREE.Matrix3();
  for (const { g, M, base: b } of parts) {
    const P = g.getAttribute("position").array as Float32Array;
    const Nn = g.getAttribute("normal").array as Float32Array;
    const C = g.getAttribute("color").array as Float32Array;
    const S = g.getAttribute("aSway").array as Float32Array;
    const K = g.getAttribute("aKind").array as Float32Array;
    const n = P.length / 3;
    N.getNormalMatrix(M);
    for (let i = 0; i < n; i++) {
      v.fromArray(P, i * 3).applyMatrix4(M).toArray(pos, (ov + i) * 3);
      v.fromArray(Nn, i * 3).applyMatrix3(N).normalize().toArray(nor, (ov + i) * 3);
      b.toArray(base, (ov + i) * 3);
    }
    col.set(C, ov * 3);
    sw.set(S, ov);
    kd.set(K, ov);
    if (g.index) {
      const I = g.index.array;
      for (let k = 0; k < I.length; k++) idx[oi + k] = I[k] + ov;
      oi += I.length;
    } else {
      for (let k = 0; k < n; k++) idx[oi + k] = ov + k;
      oi += n;
    }
    ov += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  out.setAttribute("aSway", new THREE.BufferAttribute(sw, 1));
  out.setAttribute("aBase", new THREE.BufferAttribute(base, 3));
  out.setAttribute("aKind", new THREE.BufferAttribute(kd, 1));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** chia vật đặt theo ô cell × cell m (cắt khung nhìn theo cụm) */
export function byCell(items: Placed[], cell = 16): Placed[][] {
  const m = new Map<string, Placed[]>();
  for (const it of items) {
    const k = `${Math.floor(it.x / cell)},${Math.floor(it.z / cell)}`;
    const l = m.get(k);
    if (l) l.push(it);
    else m.set(k, [it]);
  }
  return [...m.values()];
}

/** số tam giác của một model (đo / báo cáo) */
export function kitTris(kit: Kit, name: string): number {
  return (kit.get(name) ?? []).reduce((a, p) => a + (p.geo.index ? p.geo.index.count : p.geo.getAttribute("position").count) / 3, 0);
}
