/**
 * Phần thêm của tháp theo cấp (PLAN-do-hoa-moi GĐ 3c), kích thước theo mô hình tháp KayKit (thân bán kính ~0,46; mặt trên ở 1,5):
 * cấp 2 = đai vàng + hai tháp con mái nhọn; cấp 3 = bốn tháp con, huy hiệu, pha lê quanh chân.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { TowerKind } from "@/lib/phao-dai/config";

/** Màu chủ của mỗi loại tháp: mái tháp con, pha lê, vòng phép */
export const KIND_COLOR: Record<TowerKind, { roof: string; roofTop: string; stone: string; gem: string }> = {
  cannon: { roof: "#c8412b", roofTop: "#ff9a5c", stone: "#f0d8ae", gem: "#ffb03a" },
  tesla: { roof: "#6a35c9", roofTop: "#b98cff", stone: "#d6c8f5", gem: "#c77dff" },
  frost: { roof: "#1f7fb8", roofTop: "#7fe0ff", stone: "#cdeaf5", gem: "#6fe6ff" },
};
const GOLD = "#ffcf4a";
const GOLD_DARK = "#d98a1c";

function tint(g0: THREE.BufferGeometry, bottom: string, top: string, x = 0, y = 0, z = 0, ry = 0) {
  const g = (g0.index ? g0.toNonIndexed() : g0).rotateY(ry).translate(x, y, z);
  g.deleteAttribute("uv");
  g.computeVertexNormals();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const a = new THREE.Color(bottom);
  const b = new THREE.Color(top);
  const c = new THREE.Color();
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    c.copy(a).lerp(b, (p.getY(i) - min.y) / Math.max(0.001, max.y - min.y));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

const cache = new Map<string, { body: THREE.BufferGeometry; gems: THREE.BufferGeometry | null } | null>();

/** `level` 0, 1, 2. Cấp 1 không thêm gì */
export function tierGeometry(kind: TowerKind, level: number) {
  const key = `${kind}:${level}`;
  if (cache.has(key)) return cache.get(key)!;
  if (level < 1) {
    cache.set(key, null);
    return null;
  }
  const c = KIND_COLOR[kind];
  const parts: THREE.BufferGeometry[] = [];
  // đai vàng quanh thân (thân sáu cạnh)
  for (const y of level > 1 ? [0.34, 1.2] : [0.34]) parts.push(tint(new THREE.CylinderGeometry(0.56, 0.56, 0.08, 6), GOLD_DARK, GOLD, 0, y, 0, 0));
  // tháp con bám ở góc thân
  const corners = level > 1 ? [0.55, 2.1, 3.7, 5.25] : [0.55, 5.25];
  for (const a of corners) {
    const x = Math.sin(a) * 0.53;
    const z = Math.cos(a) * 0.53;
    const h = level > 1 ? 0.1 : 0;
    parts.push(tint(new THREE.ConeGeometry(0.15, 0.24, 8).rotateX(Math.PI), c.stone, c.stone, x, 0.66 + h, z));
    parts.push(tint(new THREE.CylinderGeometry(0.16, 0.15, 0.34, 8), c.stone, "#ffffff", x, 0.94 + h, z));
    parts.push(tint(new THREE.CylinderGeometry(0.185, 0.185, 0.05, 8), GOLD_DARK, GOLD, x, 1.12 + h, z));
    parts.push(tint(new THREE.ConeGeometry(0.21, 0.4, 8), c.roof, c.roofTop, x, 1.34 + h, z));
    parts.push(tint(new THREE.OctahedronGeometry(0.055, 0), GOLD, "#fff3b0", x, 1.58 + h, z));
  }
  let gems: THREE.BufferGeometry | null = null;
  if (level > 1) {
    // khiên vàng mặt trước + bậc đá viền vàng dưới chân
    parts.push(tint(new THREE.CylinderGeometry(0.19, 0.19, 0.07, 6).rotateX(Math.PI / 2), GOLD_DARK, GOLD, 0, 0.86, 0.6));
    parts.push(tint(new THREE.CylinderGeometry(0.66, 0.72, 0.1, 6), c.stone, "#ffffff", 0, 0.05, 0));
    parts.push(tint(new THREE.CylinderGeometry(0.675, 0.675, 0.035, 6), GOLD_DARK, GOLD, 0, 0.115, 0));
    const g: THREE.BufferGeometry[] = [tint(new THREE.OctahedronGeometry(0.1, 0).scale(1, 1, 0.5), c.gem, "#ffffff", 0, 0.86, 0.65)];
    for (const a of [1.6, 2.75, 3.75, 4.85]) {
      const x = Math.sin(a) * 0.72;
      const z = Math.cos(a) * 0.72;
      g.push(tint(new THREE.OctahedronGeometry(0.11, 0).scale(0.75, 2, 0.75).rotateZ(-Math.sin(a) * 0.3), c.gem, "#ffffff", x, 0.2, z));
      g.push(tint(new THREE.OctahedronGeometry(0.07, 0).scale(0.75, 2, 0.75), c.gem, "#ffffff", x * 1.02 + 0.12, 0.12, z));
    }
    gems = mergeGeometries(g);
  }
  const out = { body: mergeGeometries(parts)!, gems };
  cache.set(key, out);
  return out;
}
