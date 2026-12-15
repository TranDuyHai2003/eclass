"use client";
/**
 * Bộ mô hình KayKit Medieval Hexagon (CC0, Kay Lousberg — public/games/phao-dai/kaykit/LICENSE.txt): lâu đài, tháp,
 * tường / rào đá, cây, đá, núi. Mỗi file một mô hình, dùng chung ảnh `hexagons_medieval.png`.
 * - Vật nhiều bản sao (cây, đá, rào): gộp lưới của mô hình thành một BufferGeometry rồi vẽ bằng InstancedMesh.
 * - Vật ít (lâu đài, tháp): <Clone> của drei (dùng chung lưới, mỗi bản một cây đối tượng để xoay phần đầu tháp).
 */
import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const BASE = "/games/phao-dai/kaykit/";

export const KIT = {
  castle: "building_castle_blue",
  towerBase: "building_tower_base_blue",
  towerA: "building_tower_A_blue",
  towerB: "building_tower_B_blue",
  catapult: "building_tower_catapult_blue",
  ball: "projectile_catapult",
  wall: "wall_straight",
  wallCorner: "wall_corner_A_outside",
  fence: "fence_stone_straight",
  mountainA: "mountain_A_grass_trees",
  mountainB: "mountain_B_grass_trees",
  mountainC: "mountain_C",
  hills: "hills_A_trees",
  treesA: "trees_A_medium",
  treesB: "trees_B_medium",
  treesLarge: "trees_A_large",
  treeA: "tree_single_A",
  treeB: "tree_single_B",
  rockA: "rock_single_A",
  rockB: "rock_single_B",
  rockC: "rock_single_C",
  flagBlue: "flag_blue",
  flagRed: "flag_red",
  barrel: "barrel",
  crate: "crate_A_big",
  stones: "resource_stone",
} as const;

export type KitName = keyof typeof KIT;

export const kitUrl = (n: KitName) => `${BASE}${KIT[n]}.gltf`;

/** Tải trước khi vào trận (gọi khi màn chọn hiện) */
export function preloadKit() {
  for (const n of Object.keys(KIT) as KitName[]) useGLTF.preload(kitUrl(n));
}

/** Cây đối tượng của mô hình (dùng với <Clone object=…>) */
export function useKitScene(n: KitName) {
  return useGLTF(kitUrl(n)).scene;
}

const merged = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material }>();

/** Gộp mọi lưới của mô hình (đã nhân ma trận) thành một hình + một vật liệu — cho InstancedMesh */
export function useKitGeometry(n: KitName) {
  const scene = useKitScene(n);
  return useMemo(() => {
    const hit = merged.get(n);
    if (hit) return hit;
    scene.updateMatrixWorld(true);
    const parts: THREE.BufferGeometry[] = [];
    let material: THREE.Material | null = null;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
      parts.push(g.index ? g.toNonIndexed() : g);
      material ??= m.material as THREE.Material;
    });
    const geometry = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    if (!geometry || !material) throw new Error(`KayKit: không gộp được ${n}`);
    geometry.computeBoundingSphere();
    const out = { geometry, material };
    merged.set(n, out);
    return out;
  }, [n, scene]);
}

const stones = new Map<string, THREE.Material>();

/** Vật liệu KayKit với phần đá xám đổi sang màu `tint` và sáng lên (mái, gỗ, cờ giữ nguyên màu gốc) */
export function stoneMaterial(src: THREE.Material, tint: string) {
  const key = `${src.uuid}:${tint}`;
  const hit = stones.get(key);
  if (hit) return hit;
  const m = src.clone();
  const c = new THREE.Color(tint);
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
      {
        float hi = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
        float lo = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
        float gray = 1.0 - smoothstep(0.30, 0.50, (hi - lo) / max(hi, 0.001));
        vec3 lit = vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)}) * clamp(pow(hi, 0.62) * 1.75, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb * 1.12, lit, gray);
      }`,
    );
  };
  m.customProgramCacheKey = () => `phao-dai-stone-${tint}`;
  stones.set(key, m);
  return m;
}
